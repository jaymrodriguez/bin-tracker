# BinTrack

Find anything in a stack of identical storage bins in under 30 seconds.

BinTrack is a family inventory app for opaque storage bins. Each bin has a number, a location (Basement › Shelf B › Top) and a list of what's inside. Search for an item to find its bin and where that bin sits. The app works fully offline, so it works in a basement with no signal.

**V1 scope:** bins, items, nested locations, categories, item search, Google sign-in, family sharing and offline sync. Photos (V2) and QR labels (V3) come later. The full spec is in [`docs/v1-spec.md`](docs/v1-spec.md).

The earlier prototype, with email sign-in, a QR scanner and photos, is kept at the `v0-prototype` tag.

## How it fits together

| Part | What it does |
| --- | --- |
| **Expo (React Native)** | The app. Reads and writes a local SQLite database, so it works offline. |
| **PowerSync** | Keeps the phone's SQLite database in sync with Postgres, in both directions. |
| **Supabase** | Postgres database, Google sign-in and row-level security. |

Every change is written to the phone first. PowerSync uploads it when the phone is online, and Postgres triggers stamp the audit columns and assign bin numbers.
   
## Repo layout

```
supabase/
  config.toml                 Supabase CLI config
  migrations/                 Schema, applied in filename order
powersync/
  sync-rules.yaml             Which rows each phone receives
tests/db/
  v1_behaviour_test.sql       Behaviour checks for the schema
  _stub_supabase.sql          Local stand-in for Supabase auth (plain Postgres only)
docs/
  v1-spec.md                  V1 product and technical spec
```

## Setup

You need accounts for Supabase, PowerSync and Google Cloud, all on free tiers. To put the app on family phones through TestFlight, you also need the Apple Developer Program.

### 1. Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Apply the schema from this repo:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote
   ```
3. Turn on Google sign-in under **Authentication → Sign In / Providers → Google**, using OAuth client IDs from Google Cloud Console (one Web, one iOS).

Free Supabase projects pause after about a week of inactivity. Resume a paused project from the dashboard; no data is lost.

### 2. PowerSync

1. Create a PowerSync Cloud instance and connect it to the Supabase database by following PowerSync's [Supabase guide](https://docs.powersync.com/integration-guides/supabase). The migration already creates the `powersync` publication.
2. Turn on Supabase authentication for the instance, so phones connect with their Supabase login.
3. Paste [`powersync/sync-rules.yaml`](powersync/sync-rules.yaml) into the instance's Sync Rules and deploy.

### 3. App

You need a Mac with Xcode and an iOS simulator. PowerSync's SQLite library is native code, so the app **doesn't run in Expo Go**; it runs as a development build.

```bash
cp .env.example .env        # fill in Supabase, PowerSync and Google client IDs
npm install --legacy-peer-deps   # installs Expo and the existing packages
npm run install:v1-deps     # once: adds PowerSync, Google Sign-In and expo-dev-client at versions matching Expo 54
npm run typecheck
npm run ios                 # builds the development build and opens the simulator
```

Commit the `package.json` and `package-lock.json` changes from `install:v1-deps`. After changing `.env`, rebuild with `npm run ios`: the Google URL scheme is baked into the native build.

### App layout

```
App.tsx                     Providers: PowerSync, auth, navigation
app.config.js               Adds the Google Sign-In plugin, using EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
src/
  lib/                      Supabase client, Google sign-in, current household, location tree
  powersync/                Local schema, upload connector, database
  components/               UI building blocks and the sync status bar
  navigation/               Tabs (Bins, Search, Locations, Household) and pushed screens
  screens/                  One file per screen
```

## Photos (V2)

Bins can have several photos; the one with the lowest `sort_order` is the main photo, shown at the top of the bin (including when it's opened from a QR label). Items can have one optional photo.

- Photo metadata is the `photos` table, synced like everything else. Files live in the private Storage bucket `photos` at `<household_id>/<photo_id>.jpg`; only household members can read or write their folder.
- New photos are saved on the phone first and uploaded in the background when online (`src/photos/photos.ts`). Photos from other phones are downloaded and kept on the phone, so they're viewable offline.
- Setup once: `npm run install:v2-deps`, then `npx expo prebuild -p ios --clean` (camera and photo library are native). Apply the migration with `npx supabase db push --remote`, and add the `photos` query to the PowerSync Sync Streams (`powersync/sync-rules.yaml`).

## QR labels (V3)

Each bin can get a printed sticker label with its number, name, location and a QR code. The QR code contains `bintrack://bin/<bin id>`; scanning it with the iPhone Camera app opens that bin in BinTrack.

- Print from **Bins → Print labels** (pick bins and the first unused sticker), or **Print label** on a bin.
- Layout: Avery 5163 / 8163 sheets (4 × 2 in, 10 per sheet), set in `src/lib/labels.ts`. Turn on "Show label outlines" for a plain-paper test print.
- Test a scan without a camera: `xcrun simctl openurl booted bintrack://bin/<bin id>` (the ID is at the bottom of each bin's screen).

Setup once: `npm run install:v3-deps`, then `npx expo prebuild -p ios --clean` and rebuild, because `expo-print` is native code.

## Releasing to TestFlight

Builds run in the cloud on EAS Build, using Xcode 26 (`macos-sequoia-15.6-xcode-26.0`, the Expo SDK 54 image). Apps built with the iOS 27 SDK crash at launch on iOS 27 unless they adopt the scene life cycle, which Expo supports from SDK 58. Keep this image until that upgrade.

One-time setup:

```bash
npm install -g eas-cli
eas login
eas init                 # links this repo to your Expo project
```

Add the five `EXPO_PUBLIC_*` values from `.env` to the project's **production** environment on expo.dev (Project → Environment variables), or with `eas env:create`. The cloud build can't read your local `.env`.

Each release:

```bash
eas build -p ios --profile production   # build number increases automatically
eas submit -p ios --latest              # uploads to App Store Connect / TestFlight
```

Then add the build to the "Family" internal testing group in TestFlight.

## Database rules

- The phone generates every record ID (UUID), so records can be created offline.
- The server assigns bin numbers when a new bin first syncs. Numbers are never reused.
- Each item is in exactly one bin, and every bin has a location.
- Rows are soft-deleted with `deleted_at`, never removed. Deleting a bin deletes its items too.
- An offline edit wins over a delete: saving an item into a deleted bin brings the bin back.
- Each household has one owner. The owner invites family members by email, and an invite is accepted on that person's first Google sign-in.
- If two people edit the same record, the last change the server receives wins.

## Testing the schema

On any Postgres 15+ database (not a Supabase project), run:

```bash
createdb bintrack_test
psql -d bintrack_test -v ON_ERROR_STOP=1 -f tests/db/_stub_supabase.sql \
  $(ls supabase/migrations/*.sql | sed 's/^/-f /') \
  -f tests/db/v1_behaviour_test.sql -f tests/db/v2_photos_test.sql
```

It prints `ALL TESTS PASSED` and `ALL PHOTO TESTS PASSED`. Never run `_stub_supabase.sql` against Supabase, local or hosted.
