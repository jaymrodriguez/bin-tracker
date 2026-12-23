-- Behaviour checks for 20261223000000_photos.sql. Run after v1_behaviour_test.sql,
-- which leaves a household with bins, items and an outsider user behind.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'ok: %', msg; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');

-- A bin photo stored at <household>/<photo>.jpg
insert into photos (id, household_id, bin_id, storage_path, sort_order)
select '50000000-0000-0000-0000-000000000001', household_id, '20000000-0000-0000-0000-000000000002',
       household_id::text || '/50000000-0000-0000-0000-000000000001.jpg', 0
  from bins where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.check((select created_by = '00000000-0000-0000-0000-00000000000b' from photos
  where id = '50000000-0000-0000-0000-000000000001'), 'member adds a bin photo; audit stamped');

-- An item photo
insert into items (id, household_id, bin_id, name)
select '30000000-0000-0000-0000-000000000005', household_id, '20000000-0000-0000-0000-000000000002', 'Tent'
  from bins where id = '20000000-0000-0000-0000-000000000002';
insert into photos (id, household_id, item_id, storage_path)
select '50000000-0000-0000-0000-000000000002', household_id, '30000000-0000-0000-0000-000000000005',
       household_id::text || '/50000000-0000-0000-0000-000000000002.jpg'
  from items where id = '30000000-0000-0000-0000-000000000005';

do $$ begin
  insert into photos (id, household_id, bin_id, storage_path)
  select '50000000-0000-0000-0000-000000000003', household_id, '20000000-0000-0000-0000-000000000002', 'elsewhere/x.jpg'
    from bins where id = '20000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: photo path outside household folder allowed';
exception when check_violation then raise notice 'ok: photo path must be in the household folder'; end $$;

do $$ begin
  insert into photos (id, household_id, bin_id, item_id, storage_path)
  select '50000000-0000-0000-0000-000000000004', household_id, '20000000-0000-0000-0000-000000000002',
         '30000000-0000-0000-0000-000000000005', household_id::text || '/50000000-0000-0000-0000-000000000004.jpg'
    from bins where id = '20000000-0000-0000-0000-000000000002';
  raise exception 'FAIL: photo with both bin and item allowed';
exception when check_violation then raise notice 'ok: photo belongs to a bin or an item, not both'; end $$;

-- Storage: members can upload into their household folder
insert into storage.objects (bucket_id, name)
select 'photos', household_id::text || '/50000000-0000-0000-0000-000000000001.jpg'
  from bins where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.check((select count(*) = 1 from storage.objects), 'member uploads into household folder');

-- Outsider: sees no photos, can't upload into the household's folder
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) = 0 from photos), 'outsider sees no photos');
select pg_temp.check((select count(*) = 0 from storage.objects), 'outsider sees no photo files');
do $$ declare hid text; begin
  reset role;
  select household_id::text into hid from bins where id = '20000000-0000-0000-0000-000000000002';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
  execute 'set role authenticated';
  insert into storage.objects (bucket_id, name) values ('photos', hid || '/stolen.jpg');
  raise exception 'FAIL: outsider uploaded into another household';
exception when insufficient_privilege then raise notice 'ok: outsider cannot upload into another household'; end $$;

-- Cascades: deleting an item deletes its photo; deleting a bin deletes its photos
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update items set deleted_at = now() where id = '30000000-0000-0000-0000-000000000005';
select pg_temp.check((select deleted_at is not null from photos where id = '50000000-0000-0000-0000-000000000002'),
  'item delete deletes its photo');
update bins set deleted_at = now() where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.check((select deleted_at is not null from photos where id = '50000000-0000-0000-0000-000000000001'),
  'bin delete deletes its photos');

do $$ begin
  delete from photos where id = '50000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: hard delete of photo allowed';
exception when insufficient_privilege then raise notice 'ok: photos cannot be hard-deleted'; end $$;

reset role;
\echo ALL PHOTO TESTS PASSED
