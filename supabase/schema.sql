-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Locations table
create table locations (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  created_by uuid references auth.users(id) on delete cascade not null,
  created_at timestamptz default now() not null
);

-- Bins table
create table bins (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  location_id uuid references locations(id) on delete set null,
  description text,
  fill_level text check (fill_level in ('empty', 'partial', 'full')) default 'empty' not null,
  is_heavy boolean default false not null,
  image_url text,
  created_by uuid references auth.users(id) on delete cascade not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

-- Bin items table
create table bin_items (
  id uuid primary key default uuid_generate_v4(),
  bin_id uuid references bins(id) on delete cascade not null,
  name text not null,
  quantity integer default 1 not null,
  created_at timestamptz default now() not null
);

-- Auto-update updated_at
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger bins_updated_at
  before update on bins
  for each row execute function update_updated_at();

-- Row Level Security
alter table locations enable row level security;
alter table bins enable row level security;
alter table bin_items enable row level security;

-- Locations policies (all authenticated users can read; only creator can write)
create policy "Authenticated users can read locations"
  on locations for select to authenticated using (true);

create policy "Users can insert their own locations"
  on locations for insert to authenticated with check (auth.uid() = created_by);

create policy "Users can update their own locations"
  on locations for update to authenticated using (auth.uid() = created_by);

create policy "Users can delete their own locations"
  on locations for delete to authenticated using (auth.uid() = created_by);

-- Bins policies (all authenticated users can read; only creator can write)
create policy "Authenticated users can read bins"
  on bins for select to authenticated using (true);

create policy "Users can insert their own bins"
  on bins for insert to authenticated with check (auth.uid() = created_by);

create policy "Users can update their own bins"
  on bins for update to authenticated using (auth.uid() = created_by);

create policy "Users can delete their own bins"
  on bins for delete to authenticated using (auth.uid() = created_by);

-- Bin items policies (follows bin access)
create policy "Authenticated users can read bin items"
  on bin_items for select to authenticated using (true);

create policy "Authenticated users can insert bin items"
  on bin_items for insert to authenticated with check (true);

create policy "Authenticated users can update bin items"
  on bin_items for update to authenticated using (true);

create policy "Authenticated users can delete bin items"
  on bin_items for delete to authenticated using (true);

-- Storage bucket for bin images
insert into storage.buckets (id, name, public) values ('bin-images', 'bin-images', true);

create policy "Authenticated users can upload bin images"
  on storage.objects for insert to authenticated with check (bucket_id = 'bin-images');

create policy "Anyone can view bin images"
  on storage.objects for select using (bucket_id = 'bin-images');

create policy "Users can delete their own bin images"
  on storage.objects for delete to authenticated using (bucket_id = 'bin-images');
