-- =============================================================================
-- BinTrack V1, part 2: make household members syncable to phones.
--
-- PowerSync needs an `id` column on every synced row, and its data queries
-- can't join tables. So each membership row gets its own id and a copy of the
-- member's display name, which lets the app show "changed by <name>" offline.
-- =============================================================================

begin;

alter table public.household_members
  add column id uuid not null default gen_random_uuid() unique,
  add column display_name text;

update public.household_members m
   set display_name = u.display_name
  from public.users u
 where u.id = m.user_id;

-- New membership: copy the member's current name.
create function public.copy_member_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select display_name into new.display_name from public.users where id = new.user_id;
  return new;
end;
$$;

create trigger a_copy_member_name before insert on public.household_members
  for each row execute function public.copy_member_name();

-- Name change: update every membership row for that user.
create function public.sync_member_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.household_members
     set display_name = new.display_name
   where user_id = new.id;
  return new;
end;
$$;

create trigger b_sync_member_name after update of display_name on public.users
  for each row when (new.display_name is distinct from old.display_name)
  execute function public.sync_member_name();

commit;
