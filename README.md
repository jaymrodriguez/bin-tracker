# BinTracker

A React Native (Expo) app for tracking storage bins — what's in them, where they are, and scanning QR codes to look them up instantly.

## Features

- **Bin management** — create bins with name, location, description, fill level, weight flag, photo, and item list
- **QR codes** — each bin gets a unique QR code; tap "Show QR Code" to display it for printing
- **Scanner** — scan any bin's QR code with your phone camera to open it instantly
- **Search** — full-text search across bin names, descriptions, and item contents
- **Locations** — organize bins by room/area (Garage, Attic, Shelf A3, etc.)
- **Multi-user** — sign up with email; all authenticated users share the same bin database

---

## Setup

### 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and create a free project
2. In the SQL Editor, paste and run the contents of [`supabase/schema.sql`](supabase/schema.sql)
3. Copy your **Project URL** and **anon public key** from Project Settings → API

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in your Supabase credentials:

```
EXPO_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
```

### 3. Install dependencies

```bash
npm install --legacy-peer-deps
```

### 4. Run the app

```bash
npx expo start
```

Then:
- Press `i` for iOS Simulator
- Press `a` for Android Emulator
- Scan the QR code with **Expo Go** on your physical device (recommended for camera features)

---

## Project Structure

```
bin-tracker/
├── src/
│   ├── lib/
│   │   ├── supabase.ts        # Supabase client
│   │   └── AuthContext.tsx    # Auth state provider
│   ├── navigation/
│   │   └── index.tsx          # Tab + stack navigator
│   ├── screens/
│   │   ├── LoginScreen.tsx
│   │   ├── SignUpScreen.tsx
│   │   ├── HomeScreen.tsx       # Bin list
│   │   ├── BinDetailScreen.tsx  # Bin details + QR code
│   │   ├── CreateEditBinScreen.tsx
│   │   ├── ScannerScreen.tsx    # QR code scanner
│   │   ├── SearchScreen.tsx     # Full-text search
│   │   └── LocationsScreen.tsx  # Location management
│   └── types/
│       └── index.ts             # TypeScript types
├── supabase/
│   └── schema.sql               # Run this in Supabase SQL editor
├── App.tsx
└── app.json
```

## Printing QR Codes

1. Open any bin → tap **Show QR Code**
2. Take a screenshot
3. Print and attach to the outside of the bin

When you scan the QR code, the app opens directly to that bin's detail page.

## Supabase Auth Setup

To invite team members:
1. In Supabase → Authentication → Users, you can invite users
2. Or share the app and have them sign up with their own email

All signed-in users can view and search all bins. Only the bin creator can edit or delete their bins.
