-- =============================================================================
-- BinTrack V1 schema
-- Target: Supabase Postgres (15+), synced to iOS via PowerSync.
--
-- Conventions
--   * Every id is a UUID generated on the phone, so records can be created offline.
--   * Synced tables carry created_at/created_by/updated_at/updated_by/deleted_at.
--     The server stamps them with triggers and ignores what the phone sends.
--   * The app never hard-deletes synced rows; it sets deleted_at.
--   * Conflicts: last write received by the server wins, row by row.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Users (one row per Supabase Auth user)
-- -----------------------------------------------------------------------------
create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null unique check (email = lower(email)),
  display_name  text,
  avatar_url    text,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Households and membership
-- -----------------------------------------------------------------------------
create table public.households (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (length(trim(name)) > 0),
  next_bin_number integer not null default 1 check (next_bin_number > 0),
  created_at      timestamptz not null default now(),
  created_by      uuid not null references public.users (id),
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.users (id),
  deleted_at      timestamptz
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references public.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

create table public.household_invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email        text not null check (email = lower(email)),
  invited_by   uuid not null references public.users (id),
  status       text not null default 'pending'
               check (status in ('pending', 'accepted', 'revoked')),
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz
);
-- At most one open invite per email per household.
create unique index household_invites_one_pending
  on public.household_invites (household_id, email) where status = 'pending';
create index household_invites_email_idx on public.household_invites (email) where status = 'pending';

-- -----------------------------------------------------------------------------
-- Inventory tables
-- -----------------------------------------------------------------------------
create table public.locations (
  id           uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  parent_id    uuid,
  name         text not null check (length(trim(name)) > 0),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  created_by   uuid not null references public.users (id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.users (id),
  deleted_at   timestamptz,
  unique (id, household_id),
  -- A parent must be in the same household.
  foreign key (parent_id, household_id) references public.locations (id, household_id),
  check (parent_id is null or parent_id <> id)
);
create index locations_household_idx on public.locations (household_id);
create index locations_parent_idx on public.locations (parent_id);

create table public.categories (
  id           uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (length(trim(name)) > 0),
  created_at   timestamptz not null default now(),
  created_by   uuid not null references public.users (id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.users (id),
  deleted_at   timestamptz,
  unique (id, household_id)
);
create index categories_household_idx on public.categories (household_id);

create table public.bins (
  id           uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  bin_number   integer not null,          -- assigned by trigger; phone sends null
  name         text,
  notes        text,
  location_id  uuid,                      -- null = not placed yet
  weight       text check (weight in ('light', 'medium', 'heavy')),
  fullness     smallint not null default 0 check (fullness in (0, 25, 50, 75, 100)),
  created_at   timestamptz not null default now(),
  created_by   uuid not null references public.users (id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.users (id),
  deleted_at   timestamptz,
  unique (id, household_id),
  unique (household_id, bin_number),
  foreign key (location_id, household_id) references public.locations (id, household_id)
);
create index bins_household_idx on public.bins (household_id);
create index bins_location_idx on public.bins (location_id);

-- One item lives in exactly one bin; a bin holds many items.
create table public.items (
  id           uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  bin_id       uuid not null,
  name         text not null check (length(trim(name)) > 0),
  description  text,
  quantity     integer not null default 1 check (quantity >= 1),
  category_id  uuid,
  created_at   timestamptz not null default now(),
  created_by   uuid not null references public.users (id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.users (id),
  deleted_at   timestamptz,
  -- Bin and category must be in the item's household.
  foreign key (bin_id, household_id) references public.bins (id, household_id),
  foreign key (category_id, household_id) references public.categories (id, household_id)
);
create index items_household_idx on public.items (household_id);
create index items_bin_idx on public.items (bin_id);
create index items_category_idx on public.items (category_id);

-- -----------------------------------------------------------------------------
-- Helper functions
-- -----------------------------------------------------------------------------
create function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

create function public.is_owner(hid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid() and role = 'owner'
  );
$$;

-- -----------------------------------------------------------------------------
-- Audit stamping: server time and the signed-in user, never the phone's values
-- -----------------------------------------------------------------------------
create function public.stamp_audit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by, new.created_by);
  return new;
end;
$$;

create trigger a_stamp_audit before insert or update on public.households
  for each row execute function public.stamp_audit();
create trigger a_stamp_audit before insert or update on public.locations
  for each row execute function public.stamp_audit();
create trigger a_stamp_audit before insert or update on public.categories
  for each row execute function public.stamp_audit();
create trigger a_stamp_audit before insert or update on public.bins
  for each row execute function public.stamp_audit();
create trigger a_stamp_audit before insert or update on public.items
  for each row execute function public.stamp_audit();

create function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger a_touch before update on public.users
  for each row execute function public.touch_updated_at();

-- A record never moves to another household.
create function public.lock_household_id()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.household_id <> old.household_id then
    raise exception 'household_id cannot change' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger b_lock_household before update of household_id on public.locations
  for each row execute function public.lock_household_id();
create trigger b_lock_household before update of household_id on public.categories
  for each row execute function public.lock_household_id();
create trigger b_lock_household before update of household_id on public.bins
  for each row execute function public.lock_household_id();
create trigger b_lock_household before update of household_id on public.items
  for each row execute function public.lock_household_id();

-- -----------------------------------------------------------------------------
-- Bin numbers: assigned by the server on first sync, never reused, never edited
-- -----------------------------------------------------------------------------
create function public.assign_bin_number()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.households
       set next_bin_number = next_bin_number + 1
     where id = new.household_id
     returning next_bin_number - 1 into new.bin_number;
    if new.bin_number is null then
      raise exception 'household % not found', new.household_id
        using errcode = 'foreign_key_violation';
    end if;
  else
    new.bin_number := old.bin_number;
  end if;
  return new;
end;
$$;

create trigger c_bin_number before insert or update on public.bins
  for each row execute function public.assign_bin_number();

-- -----------------------------------------------------------------------------
-- Location rules: no cycles; can't delete while it holds live bins or children
-- -----------------------------------------------------------------------------
create function public.check_location()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Cycle check: walk up from the new parent; we must never reach this row.
  if new.parent_id is not null and exists (
    with recursive up as (
      select id, parent_id from public.locations where id = new.parent_id
      union
      select l.id, l.parent_id from public.locations l join up on l.id = up.parent_id
    )
    select 1 from up where id = new.id
  ) then
    raise exception 'location cannot be inside itself' using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null then
    if exists (select 1 from public.bins where location_id = new.id and deleted_at is null)
       or exists (select 1 from public.locations where parent_id = new.id and deleted_at is null) then
      raise exception 'location still holds bins or child locations'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger d_check_location before insert or update on public.locations
  for each row execute function public.check_location();

-- -----------------------------------------------------------------------------
-- Offline edit vs. delete: an edit never loses data.
-- Saving a live row into a deleted parent brings the parent back.
-- -----------------------------------------------------------------------------
create function public.restore_parent_location()
returns trigger language plpgsql set search_path = '' as $$
declare
  -- TG_ARGV[0] names the column holding the parent location id.
  target uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if new.deleted_at is null and target is not null then
    update public.locations set deleted_at = null
     where id = target and deleted_at is not null;
  end if;
  return new;
end;
$$;

create trigger e_restore_location after insert or update on public.bins
  for each row execute function public.restore_parent_location('location_id');
create trigger e_restore_parent after insert or update on public.locations
  for each row execute function public.restore_parent_location('parent_id');

create function public.restore_parent_bin()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is null then
    update public.bins set deleted_at = null
     where id = new.bin_id and deleted_at is not null;
  end if;
  return new;
end;
$$;

create trigger e_restore_bin after insert or update on public.items
  for each row execute function public.restore_parent_bin();

-- Soft-deleting a bin soft-deletes the items still in it.
create function public.cascade_bin_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.items set deleted_at = new.deleted_at
     where bin_id = new.id and deleted_at is null;
  end if;
  return new;
end;
$$;

create trigger f_cascade_bin_delete after update of deleted_at on public.bins
  for each row execute function public.cascade_bin_delete();

-- Soft-deleting a category clears it from its items.
create function public.clear_deleted_category()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.items set category_id = null where category_id = new.id;
  end if;
  return new;
end;
$$;

create trigger f_clear_category after update of deleted_at on public.categories
  for each row execute function public.clear_deleted_category();

-- -----------------------------------------------------------------------------
-- Sign-up, invites and login tracking
-- -----------------------------------------------------------------------------
create function public.accept_invites_for(p_user uuid, p_email text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  accepted integer;
begin
  with inv as (
    update public.household_invites
       set status = 'accepted', accepted_at = now()
     where email = lower(p_email) and status = 'pending'
     returning household_id
  )
  insert into public.household_members (household_id, user_id, role)
  select household_id, p_user, 'member' from inv
  on conflict do nothing;
  get diagnostics accepted = row_count;
  return accepted;
end;
$$;
revoke all on function public.accept_invites_for(uuid, text) from public;

-- Callable from the app when an existing user is invited to another household.
create function public.accept_my_invites()
returns integer language sql security definer set search_path = '' as $$
  select public.accept_invites_for(u.id, u.email)
    from public.users u where u.id = auth.uid();
$$;

create function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  new_household uuid;
  display text := coalesce(new.raw_user_meta_data ->> 'full_name',
                           new.raw_user_meta_data ->> 'name',
                           split_part(new.email, '@', 1));
begin
  insert into public.users (id, email, display_name, avatar_url, last_login_at)
  values (new.id, lower(new.email), display,
          new.raw_user_meta_data ->> 'avatar_url', new.last_sign_in_at);

  if public.accept_invites_for(new.id, new.email) = 0 then
    insert into public.households (name, created_by)
    values (display || '''s household', new.id)
    returning id into new_household;
    insert into public.household_members (household_id, user_id, role)
    values (new_household, new.id, 'owner');
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create function public.handle_auth_user_login()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.users set last_login_at = new.last_sign_in_at where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_login after update of last_sign_in_at on auth.users
  for each row execute function public.handle_auth_user_login();

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------
alter table public.users             enable row level security;
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.locations         enable row level security;
alter table public.categories        enable row level security;
alter table public.bins              enable row level security;
alter table public.items             enable row level security;

-- Users: see yourself and people you share a household with; edit your own profile.
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or exists (
    select 1 from public.household_members mine
    join public.household_members theirs using (household_id)
    where mine.user_id = auth.uid() and theirs.user_id = users.id));
create policy users_update on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Households: members read; owners rename. Created only by the sign-up trigger.
create policy households_select on public.households for select to authenticated
  using (public.is_member(id));
create policy households_update on public.households for update to authenticated
  using (public.is_owner(id)) with check (public.is_owner(id));

-- Members: members see each other; owners remove others.
create policy members_select on public.household_members for select to authenticated
  using (public.is_member(household_id));
create policy members_delete on public.household_members for delete to authenticated
  using (public.is_owner(household_id) and user_id <> auth.uid());

-- Invites: owners manage; invitees can see invites addressed to them.
create policy invites_select on public.household_invites for select to authenticated
  using (public.is_member(household_id)
         or email = (select email from public.users where id = auth.uid()));
create policy invites_insert on public.household_invites for insert to authenticated
  with check (public.is_owner(household_id) and invited_by = auth.uid() and status = 'pending');
create policy invites_update on public.household_invites for update to authenticated
  using (public.is_owner(household_id)) with check (public.is_owner(household_id));

-- Inventory: any member reads and writes; no hard deletes (no delete policy).
create policy locations_select on public.locations for select to authenticated
  using (public.is_member(household_id));
create policy locations_insert on public.locations for insert to authenticated
  with check (public.is_member(household_id));
create policy locations_update on public.locations for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

create policy categories_select on public.categories for select to authenticated
  using (public.is_member(household_id));
create policy categories_insert on public.categories for insert to authenticated
  with check (public.is_member(household_id));
create policy categories_update on public.categories for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

create policy bins_select on public.bins for select to authenticated
  using (public.is_member(household_id));
create policy bins_insert on public.bins for insert to authenticated
  with check (public.is_member(household_id));
create policy bins_update on public.bins for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

create policy items_select on public.items for select to authenticated
  using (public.is_member(household_id));
create policy items_insert on public.items for insert to authenticated
  with check (public.is_member(household_id));
create policy items_update on public.items for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

-- Column-level limits on top of RLS.
revoke insert, update, delete on public.users from authenticated, anon;
grant update (display_name, avatar_url) on public.users to authenticated;

revoke insert, update, delete on public.households from authenticated, anon;
grant update (name) on public.households to authenticated;

revoke insert, update on public.household_members from authenticated, anon;

revoke update on public.household_invites from authenticated, anon;
grant update (status) on public.household_invites to authenticated;

revoke delete on public.locations, public.categories, public.bins, public.items
  from authenticated, anon;

revoke all on all tables in schema public from anon;

-- -----------------------------------------------------------------------------
-- PowerSync replicates these tables (requires logical replication, on by default
-- in Supabase). Sync rules that bucket rows by household live in PowerSync.
-- -----------------------------------------------------------------------------
create publication powersync for table
  public.users, public.households, public.household_members,
  public.locations, public.categories, public.bins, public.items;

commit;
