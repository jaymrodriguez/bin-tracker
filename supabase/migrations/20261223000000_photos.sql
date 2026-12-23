-- =============================================================================
-- BinTrack V2: photos of bins and items.
--
-- A photo belongs to exactly one bin or one item. Bins can have several photos;
-- the main photo is the one with the lowest sort_order. Items have at most one
-- (the app enforces that). Image files live in the private Storage bucket
-- "photos" at <household_id>/<photo_id>.jpg; this table holds their metadata
-- and syncs to phones like every other table.
-- =============================================================================

begin;

-- Lets photos point to an item in the same household (composite foreign key).
alter table public.items add constraint items_id_household_key unique (id, household_id);

create table public.photos (
  id           uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  bin_id       uuid,
  item_id      uuid,
  storage_path text not null,
  sort_order   integer not null default 0,
  width        integer,
  height       integer,
  created_at   timestamptz not null default now(),
  created_by   uuid not null references public.users (id),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.users (id),
  deleted_at   timestamptz,
  -- Exactly one owner: a bin or an item.
  check ((bin_id is null) <> (item_id is null)),
  -- The file must sit in this household's folder, named after the photo.
  check (storage_path = household_id::text || '/' || id::text || '.jpg'),
  foreign key (bin_id, household_id) references public.bins (id, household_id),
  foreign key (item_id, household_id) references public.items (id, household_id)
);
create index photos_household_idx on public.photos (household_id);
create index photos_bin_idx on public.photos (bin_id);
create index photos_item_idx on public.photos (item_id);

create trigger a_stamp_audit before insert or update on public.photos
  for each row execute function public.stamp_audit();
create trigger b_lock_household before update of household_id on public.photos
  for each row execute function public.lock_household_id();

-- Soft-deleting a bin also soft-deletes its photos (its items' photos follow
-- through the item trigger below, because the bin delete soft-deletes the items).
create or replace function public.cascade_bin_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.items set deleted_at = new.deleted_at
     where bin_id = new.id and deleted_at is null;
    update public.photos set deleted_at = new.deleted_at
     where bin_id = new.id and deleted_at is null;
  end if;
  return new;
end;
$$;

-- Soft-deleting an item soft-deletes its photo.
create function public.cascade_item_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.photos set deleted_at = new.deleted_at
     where item_id = new.id and deleted_at is null;
  end if;
  return new;
end;
$$;

create trigger f_cascade_item_delete after update of deleted_at on public.items
  for each row execute function public.cascade_item_delete();

-- Row-level security: members of the household read and write; no hard deletes.
alter table public.photos enable row level security;

create policy photos_select on public.photos for select to authenticated
  using (public.is_member(household_id));
create policy photos_insert on public.photos for insert to authenticated
  with check (public.is_member(household_id));
create policy photos_update on public.photos for update to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

grant select, insert, update on public.photos to authenticated;
revoke delete on public.photos from authenticated, anon;

-- PowerSync replicates the photo metadata.
alter publication powersync add table public.photos;

-- -----------------------------------------------------------------------------
-- Storage: a private bucket, one folder per household.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 15728640, array['image/jpeg'])
on conflict (id) do nothing;

-- The first folder of the object name is the household id; only its members get access.
create function public.photo_object_household(object_name text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(object_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
grant execute on function public.photo_object_household(text) to authenticated;

create policy "photos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member(public.photo_object_household(name)));
create policy "photos: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_member(public.photo_object_household(name)));
create policy "photos: members replace" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and public.is_member(public.photo_object_household(name)))
  with check (bucket_id = 'photos' and public.is_member(public.photo_object_household(name)));
create policy "photos: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_member(public.photo_object_household(name)));

commit;
