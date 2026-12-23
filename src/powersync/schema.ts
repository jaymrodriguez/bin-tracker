import { column, Schema, Table } from '@powersync/react-native';

// Local (on-phone) schema. Mirrors the Postgres tables that the Sync Streams send down.
// PowerSync adds the `id` column to every table itself.

const audit = {
  created_at: column.text,
  created_by: column.text,
  updated_at: column.text,
  updated_by: column.text,
  deleted_at: column.text,
};

const users = new Table({
  email: column.text,
  display_name: column.text,
  avatar_url: column.text,
  last_login_at: column.text,
  created_at: column.text,
  updated_at: column.text,
});

const households = new Table({
  name: column.text,
  ...audit,
});

const household_members = new Table(
  {
    household_id: column.text,
    user_id: column.text,
    role: column.text,
    display_name: column.text,
    joined_at: column.text,
  },
  { indexes: { by_household: ['household_id'], by_user: ['user_id'] } },
);

const locations = new Table(
  {
    household_id: column.text,
    parent_id: column.text,
    name: column.text,
    sort_order: column.integer,
    ...audit,
  },
  { indexes: { by_household: ['household_id'], by_parent: ['parent_id'] } },
);

const categories = new Table(
  {
    household_id: column.text,
    name: column.text,
    ...audit,
  },
  { indexes: { by_household: ['household_id'] } },
);

const bins = new Table(
  {
    household_id: column.text,
    bin_number: column.integer, // null until the server assigns it on first sync
    name: column.text,
    notes: column.text,
    location_id: column.text,
    weight: column.text, // light | medium | heavy | null
    fullness: column.integer, // 0 | 25 | 50 | 75 | 100
    ...audit,
  },
  { indexes: { by_household: ['household_id'], by_location: ['location_id'] } },
);

const items = new Table(
  {
    household_id: column.text,
    bin_id: column.text,
    name: column.text,
    description: column.text,
    quantity: column.integer,
    category_id: column.text,
    ...audit,
  },
  { indexes: { by_household: ['household_id'], by_bin: ['bin_id'], by_name: ['name'] } },
);

// Photo metadata (synced). The image file lives in Supabase Storage at storage_path
// and is cached on the phone. A bin's main photo is the one with the lowest sort_order.
const photos = new Table(
  {
    household_id: column.text,
    bin_id: column.text,
    item_id: column.text,
    storage_path: column.text,
    sort_order: column.integer,
    width: column.integer,
    height: column.integer,
    ...audit,
  },
  { indexes: { by_bin: ['bin_id'], by_item: ['item_id'] } },
);

// On this phone only: photos taken here whose file hasn't been uploaded yet.
const photo_uploads = new Table(
  {
    storage_path: column.text,
    local_uri: column.text,
    attempts: column.integer,
    last_error: column.text,
  },
  { localOnly: true },
);

export const AppSchema = new Schema({
  users,
  households,
  household_members,
  locations,
  categories,
  bins,
  items,
  photos,
  photo_uploads,
});

export type Database = (typeof AppSchema)['types'];
export type UserRecord = Database['users'];
export type HouseholdRecord = Database['households'];
export type MemberRecord = Database['household_members'];
export type LocationRecord = Database['locations'];
export type CategoryRecord = Database['categories'];
export type BinRecord = Database['bins'];
export type ItemRecord = Database['items'];
export type PhotoRecord = Database['photos'];
