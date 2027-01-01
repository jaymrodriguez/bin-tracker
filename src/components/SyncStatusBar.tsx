import { useStatus } from '@powersync/react';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { pendingPhotoUploads, photoUploadProblem } from '../photos/photos';
import { powersync } from '../powersync/db';
import { clearUploadError, getUploadError, subscribeUploadErrors, UploadError } from '../powersync/uploadErrors';
import { colors } from './ui';

// How many local changes are still waiting to upload. Polled, since the queue is internal.
function usePendingUploads() {
  const [count, setCount] = useState(0);
  const [photoCount, setPhotoCount] = useState(0);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const stats = await powersync.getUploadQueueStats();
        const photos = await pendingPhotoUploads();
        const problem = photos > 0 ? await photoUploadProblem() : null;
        if (alive) {
          setCount(stats.count);
          setPhotoCount(photos);
          setPhotoProblem(problem);
        }
      } catch {
        // Database not ready yet.
      }
    };
    tick();
    const timer = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return { count, photoCount, photoProblem };
}

// Changes plus photos waiting to upload (used to warn before signing out).
export function usePendingUploadCount() {
  const { count, photoCount } = usePendingUploads();
  return count + photoCount;
}

export function SyncStatusBar() {
  const status = useStatus();
  const { count: pending, photoCount, photoProblem } = usePendingUploads();
  const photoNote = photoCount > 0 ? ` · ${photoCount} photo${photoCount === 1 ? '' : 's'} to upload` : '';
  const [error, setError] = useState<UploadError | null>(getUploadError());
  useEffect(() => subscribeUploadErrors(setError), []);

  let text: string;
  let bg: string = '#DCFCE7';
  let fg: string = '#166534';
  if (!status.connected) {
    text =
      (pending > 0 ? `Offline · ${pending} change${pending === 1 ? '' : 's'} waiting to sync` : 'Offline · changes save on this phone') +
      photoNote;
    bg = colors.warnBg;
    fg = colors.warnText;
  } else if (pending > 0 || photoCount > 0 || status.dataFlowStatus.uploading) {
    text = (pending > 0 ? `Syncing ${pending} change${pending === 1 ? '' : 's'}…` : 'Syncing…') + photoNote;
    bg = '#DBEAFE';
    fg = '#1E40AF';
  } else if (!status.hasSynced) {
    text = 'Downloading your bins…';
    bg = '#DBEAFE';
    fg = '#1E40AF';
  } else {
    text = 'All changes synced';
  }

  return (
    <View>
      <View style={{ backgroundColor: bg, paddingVertical: 6, paddingHorizontal: 16 }}>
        <Text style={{ color: fg, fontSize: 13, fontWeight: '600' }}>{text}</Text>
      </View>
      {photoProblem && status.connected ? (
        <View style={{ backgroundColor: colors.errorBg, padding: 12 }}>
          <Text style={{ color: colors.danger, fontWeight: '600' }}>Photos aren't uploading</Text>
          <Text style={{ color: colors.danger, fontSize: 13, marginTop: 2 }}>
            {photoProblem}. They're saved on this phone and will keep retrying.
          </Text>
        </View>
      ) : null}
      {error ? (
        <Pressable onPress={clearUploadError} style={{ backgroundColor: colors.errorBg, padding: 12 }}>
          <Text style={{ color: colors.danger, fontWeight: '600' }}>A change couldn't be saved</Text>
          <Text style={{ color: colors.danger, fontSize: 13, marginTop: 2 }}>
            The server refused a change to {error.table.replace('_', ' ')} ({error.message}). It was dropped so your other
            changes keep syncing. Tap to dismiss.
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
