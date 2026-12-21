-- Behaviour checks for 0001_bintrack_v1.sql. Run against a scratch database
-- after _stub_supabase.sql and the migration. Raises on the first failure.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- Helpers to act as a user
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;
set client_min_messages = notice;

-- 1. Sign-up: Jason gets his own household as owner
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'Jason@Example.com', '{"full_name":"Jason"}');
select pg_temp.check((select count(*) = 1 from household_members
  where user_id = '00000000-0000-0000-0000-00000000000a' and role = 'owner'), 'new user owns a household');
select pg_temp.check((select email = 'jason@example.com' from users
  where id = '00000000-0000-0000-0000-00000000000a'), 'email stored lowercase');

-- 2. Owner invites a family member, who joins on first sign-in
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into household_invites (household_id, email, invited_by)
select household_id, 'kid@example.com', '00000000-0000-0000-0000-00000000000a'
  from household_members where user_id = '00000000-0000-0000-0000-00000000000a';
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'kid@example.com');
select pg_temp.check((select count(*) = 1 from household_members
  where user_id = '00000000-0000-0000-0000-00000000000b' and role = 'member'), 'invitee joins as member');
select pg_temp.check((select count(*) = 1 from households), 'invitee gets no household of their own');

-- An outsider with their own household
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'stranger@example.com');

-- 3. Member creates locations and bins; server assigns numbers
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into locations (id, household_id, name)
select '10000000-0000-0000-0000-000000000001', household_id, 'Basement'
  from household_members where user_id = '00000000-0000-0000-0000-00000000000b';
insert into locations (id, household_id, parent_id, name)
select '10000000-0000-0000-0000-000000000002', household_id, '10000000-0000-0000-0000-000000000001', 'Shelf B'
  from household_members where user_id = '00000000-0000-0000-0000-00000000000b';
insert into bins (id, household_id, bin_number, name, location_id, weight, fullness, created_by)
select ('20000000-0000-0000-0000-00000000000' || n)::uuid, household_id, 999, 'Bin ' || n,
       '10000000-0000-0000-0000-000000000002', 'heavy', 50, '00000000-0000-0000-0000-00000000000c'
  from household_members, generate_series(1, 3) n
 where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select array_agg(bin_number order by bin_number) = '{1,2,3}' from bins),
  'bin numbers assigned 1..3, phone value ignored');
select pg_temp.check((select bool_and(created_by = '00000000-0000-0000-0000-00000000000b') from bins),
  'created_by comes from the login, not the phone');

update bins set bin_number = 42 where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select bin_number = 1 from bins where id = '20000000-0000-0000-0000-000000000001'),
  'bin number cannot be edited');

-- 4. Items: one bin each; household must match
insert into items (id, household_id, bin_id, name)
select '30000000-0000-0000-0000-000000000001', household_id, '20000000-0000-0000-0000-000000000001', 'Christmas lights'
  from bins where id = '20000000-0000-0000-0000-000000000001';
insert into items (id, household_id, bin_id, name, quantity)
select '30000000-0000-0000-0000-000000000002', household_id, '20000000-0000-0000-0000-000000000001', 'Tree stand', 2
  from bins where id = '20000000-0000-0000-0000-000000000001';

-- 5. Outsider can't see or write this household
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) = 0 from bins), 'outsider sees no bins');
do $$ begin
  insert into items (id, household_id, bin_id, name)
  select '30000000-0000-0000-0000-000000000099', household_id, '20000000-0000-0000-0000-000000000001', 'x'
    from household_members where user_id = auth.uid();
  raise exception 'FAIL: cross-household item insert allowed';
exception when foreign_key_violation or insufficient_privilege then
  raise notice 'ok: cross-household item rejected';
end $$;

-- 6. No hard deletes; members can't edit bin counter or membership
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  delete from bins where id = '20000000-0000-0000-0000-000000000003';
  raise exception 'FAIL: hard delete allowed';
exception when insufficient_privilege then raise notice 'ok: hard delete blocked'; end $$;
do $$ begin
  update households set next_bin_number = 1;
  raise exception 'FAIL: counter editable';
exception when insufficient_privilege then raise notice 'ok: bin counter not editable'; end $$;

-- 7. Location rules
do $$ begin
  update locations set parent_id = '10000000-0000-0000-0000-000000000002'
   where id = '10000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: cycle allowed';
exception when check_violation then raise notice 'ok: location cycle blocked'; end $$;
do $$ begin
  update locations set deleted_at = now() where id = '10000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: deleted location with bins';
exception when check_violation then raise notice 'ok: location with bins cannot be deleted'; end $$;

-- 8. Deleting a bin soft-deletes its items
update bins set deleted_at = now() where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select bool_and(deleted_at is not null) from items
  where bin_id = '20000000-0000-0000-0000-000000000001'), 'bin delete cascades to items');

-- 9. Offline edit after delete brings the bin back
update items set name = 'Christmas lights (LED)', deleted_at = null
 where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.check((select deleted_at is null from bins where id = '20000000-0000-0000-0000-000000000001'),
  'saving a live item restores its deleted bin');

-- 10. Deleting a category clears it from items
insert into categories (id, household_id, name)
select '40000000-0000-0000-0000-000000000001', household_id, 'Holiday'
  from bins where id = '20000000-0000-0000-0000-000000000001';
update items set category_id = '40000000-0000-0000-0000-000000000001'
 where id = '30000000-0000-0000-0000-000000000001';
update categories set deleted_at = now() where id = '40000000-0000-0000-0000-000000000001';
select pg_temp.check((select category_id is null from items where id = '30000000-0000-0000-0000-000000000001'),
  'category delete clears items');

-- 11. Numbers are never reused
reset role;
insert into bins (id, household_id, name)
select '20000000-0000-0000-0000-000000000009', household_id, 'Later bin'
  from bins where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select bin_number = 4 from bins where id = '20000000-0000-0000-0000-000000000009'),
  'next bin gets 4 even after deletes');

\echo ALL TESTS PASSED
