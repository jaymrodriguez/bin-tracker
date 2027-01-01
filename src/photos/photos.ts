import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../lib/supabase';
import { newId, nowIso, powersync } from '../powersync/db';

// Photos work offline the same way as everything else:
//  1. A new photo is copied into the app's own folder and its metadata row is
//     written to the local database right away, so it shows immediately.
//  2. PowerSync syncs the metadata row. This module uploads the image file to
//     the private Supabase Storage bucket "photos" when the phone is online.
//  3. Photos added on other phones are downloaded into the same folder, so
//     they can be viewed offline afterwards.

const BUCKET = 'photos';
const DIR = `${FileSystem.documentDirectory}photos/`;
const MAX_DOWNLOADS_PER_RUN = 25;

export type PickedPhoto = { uri: string; width: number; height: number };
export type PhotoOwner = { binId: string } | { itemId: string };

export function localPhotoUri(photoId: string) {
  return `${DIR}${photoId}.jpg`;
}

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

// ---------------------------------------------------------------------------
// Change notifications, so photos on screen appear as soon as they download.
// ---------------------------------------------------------------------------
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
function notify() {
  version++;
  listeners.forEach((l) => l());
}
export function getPhotoFilesVersion() {
  return version;
}
export function subscribePhotoFiles(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Taking and choosing photos
// ---------------------------------------------------------------------------
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedPhoto | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.5, // JPEG, small enough to upload quickly from the basement later
    exif: false,
  };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Camera access is off. Turn it on in Settings › BinTrack › Camera.');
    }
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, width: asset.width, height: asset.height };
}

// Saves the picked image on the phone and records the photo. Works offline.
export async function addPhoto(householdId: string, owner: PhotoOwner, picked: PickedPhoto, sortOrder = 0) {
  const id = await newId();
  await ensureDir();
  const local = localPhotoUri(id);
  await FileSystem.copyAsync({ from: picked.uri, to: local });
  const storagePath = `${householdId}/${id}.jpg`;
  const now = nowIso();
  await powersync.writeTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO photos (id, household_id, bin_id, item_id, storage_path, sort_order, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        householdId,
        'binId' in owner ? owner.binId : null,
        'itemId' in owner ? owner.itemId : null,
        storagePath,
        sortOrder,
        picked.width,
        picked.height,
        now,
        now,
      ],
    );
    await tx.execute(`INSERT INTO photo_uploads (id, storage_path, local_uri, attempts) VALUES (?, ?, ?, 0)`, [
      id,
      storagePath,
      local,
    ]);
  });
  notify();
  runPhotoSync();
  return id;
}

export async function deletePhoto(photoId: string) {
  const row = await powersync.getOptional<{ storage_path: string }>(`SELECT storage_path FROM photos WHERE id = ?`, [
    photoId,
  ]);
  const now = nowIso();
  await powersync.execute(`UPDATE photos SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, photoId]);
  await FileSystem.deleteAsync(localPhotoUri(photoId), { idempotent: true });
  notify();
  // Remove the stored file too when online. If offline, the file is left in storage
  // unused; the photo is already gone from every phone.
  if (row?.storage_path) {
    supabase.storage
      .from(BUCKET)
      .remove([row.storage_path])
      .catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Background upload and download
// ---------------------------------------------------------------------------
let running = false;
let rerun = false;
let timer: ReturnType<typeof setInterval> | undefined;

export function startPhotoSync() {
  if (timer) return;
  timer = setInterval(runPhotoSync, 20_000);
  runPhotoSync();
}

export function stopPhotoSync() {
  if (timer) clearInterval(timer);
  timer = undefined;
}

export async function runPhotoSync() {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  try {
    do {
      rerun = false;
      await uploadPending();
      await downloadMissing();
      await removeDeletedLocalFiles();
    } while (rerun);
  } catch (e) {
    console.log('Photo sync paused:', e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

async function uploadPending() {
  const pending = await powersync.getAll<{ id: string; storage_path: string; local_uri: string }>(
    `SELECT id, storage_path, local_uri FROM photo_uploads ORDER BY attempts, id`,
  );
  for (const upload of pending) {
    const photo = await powersync.getOptional<{ deleted_at: string | null }>(`SELECT deleted_at FROM photos WHERE id = ?`, [
      upload.id,
    ]);
    const file = await FileSystem.getInfoAsync(upload.local_uri);
    if (!photo || photo.deleted_at || !file.exists) {
      await powersync.execute(`DELETE FROM photo_uploads WHERE id = ?`, [upload.id]);
      continue;
    }
    try {
      const base64 = await FileSystem.readAsStringAsync(upload.local_uri, { encoding: FileSystem.EncodingType.Base64 });
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(upload.storage_path, decode(base64), { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      await powersync.execute(`DELETE FROM photo_uploads WHERE id = ?`, [upload.id]);
      notify();
    } catch (e) {
      await powersync.execute(`UPDATE photo_uploads SET attempts = attempts + 1, last_error = ? WHERE id = ?`, [
        e instanceof Error ? e.message : String(e),
        upload.id,
      ]);
      return; // most likely offline; try again on the next run
    }
  }
}

async function downloadMissing() {
  const photos = await powersync.getAll<{ id: string; storage_path: string }>(
    `SELECT id, storage_path FROM photos
      WHERE deleted_at IS NULL AND id NOT IN (SELECT id FROM photo_uploads)
      ORDER BY updated_at DESC`,
  );
  let downloads = 0;
  for (const photo of photos) {
    const local = localPhotoUri(photo.id);
    if ((await FileSystem.getInfoAsync(local)).exists) continue;
    if (downloads >= MAX_DOWNLOADS_PER_RUN) {
      rerun = true;
      return;
    }
    downloads++;
    // A photo taken on another phone may not be uploaded yet; skip it until it is.
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(photo.storage_path, 600);
    if (error || !data?.signedUrl) continue;
    await ensureDir();
    const result = await FileSystem.downloadAsync(data.signedUrl, local);
    if (result.status !== 200) {
      await FileSystem.deleteAsync(local, { idempotent: true });
      continue;
    }
    notify();
  }
}

async function removeDeletedLocalFiles() {
  const deleted = await powersync.getAll<{ id: string }>(`SELECT id FROM photos WHERE deleted_at IS NOT NULL`);
  for (const { id } of deleted) {
    await FileSystem.deleteAsync(localPhotoUri(id), { idempotent: true });
  }
}

// Signing out removes this phone's copy of the photos, like the rest of the data.
export async function clearLocalPhotos() {
  stopPhotoSync();
  await FileSystem.deleteAsync(DIR, { idempotent: true });
  notify();
}

// The latest upload error, once a photo has failed several times (shown in the sync bar).
export async function photoUploadProblem(): Promise<string | null> {
  const row = await powersync.getOptional<{ last_error: string | null }>(
    `SELECT last_error FROM photo_uploads WHERE attempts >= 3 AND last_error IS NOT NULL ORDER BY attempts DESC LIMIT 1`,
  );
  return row?.last_error ?? null;
}

export async function pendingPhotoUploads() {
  const row = await powersync.get<{ n: number }>(`SELECT count(*) AS n FROM photo_uploads`);
  return row.n;
}
