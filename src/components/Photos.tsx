import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Dimensions,
  FlatList,
  Image,
  ImageStyle,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { getPhotoFilesVersion, localPhotoUri, PickedPhoto, pickPhoto, runPhotoSync, subscribePhotoFiles } from '../photos/photos';
import { colors } from './ui';

function usePhotoFilesVersion() {
  return useSyncExternalStore(subscribePhotoFiles, getPhotoFilesVersion);
}

// Shows a photo from the phone's copy. If it isn't downloaded yet, shows a
// placeholder and asks the photo sync to fetch it.
export function PhotoImage({
  photoId,
  style,
  contain,
}: {
  photoId: string;
  style: StyleProp<ImageStyle>;
  contain?: boolean;
}) {
  const uri = localPhotoUri(photoId);
  const version = usePhotoFilesVersion();
  const [exists, setExists] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    FileSystem.getInfoAsync(uri).then((info) => {
      if (!alive) return;
      setExists(info.exists);
      if (!info.exists) runPhotoSync();
    });
    return () => {
      alive = false;
    };
  }, [uri, version]);

  if (exists) {
    return <Image source={{ uri }} style={style} resizeMode={contain ? 'contain' : 'cover'} />;
  }
  return (
    <View style={[style as object, { backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }]}>
      {exists === false ? <Text style={{ color: colors.muted, fontSize: 12 }}>Downloading…</Text> : null}
    </View>
  );
}

// Asks "Take photo" or "Choose from library", then returns the picked photo.
export function choosePhoto(title: string, onPicked: (photo: PickedPhoto) => void | Promise<void>) {
  const run = async (source: 'camera' | 'library') => {
    let picked: PickedPhoto | null;
    try {
      picked = await pickPhoto(source);
    } catch (e) {
      Alert.alert("Couldn't get the photo", e instanceof Error ? e.message : String(e));
      return;
    }
    if (!picked) return;
    try {
      // Saving can fail too (e.g. storage full); show it instead of failing silently.
      await onPicked(picked);
    } catch (e) {
      Alert.alert("Couldn't save the photo", e instanceof Error ? e.message : String(e));
    }
  };
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: ['Take photo', 'Choose from library', 'Cancel'], cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) run('camera');
        if (i === 1) run('library');
      },
    );
  } else {
    Alert.alert(title, undefined, [
      { text: 'Take photo', onPress: () => run('camera') },
      { text: 'Choose from library', onPress: () => run('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
}

// Full-screen photos; swipe sideways between them. Tap a photo or "Done" to close.
export function PhotoViewer({
  photoIds,
  startIndex,
  visible,
  onClose,
}: {
  photoIds: string[];
  startIndex: number;
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* A Modal is a separate screen, so it needs its own safe-area measurements. Without
          them the Done button sat under the status bar, where taps don't reach it. */}
      <SafeAreaProvider>
        <ViewerContent photoIds={photoIds} startIndex={startIndex} onClose={onClose} />
      </SafeAreaProvider>
    </Modal>
  );
}

function ViewerContent({ photoIds, startIndex, onClose }: { photoIds: string[]; startIndex: number; onClose: () => void }) {
  const { width, height } = Dimensions.get('window');
  const insets = useSafeAreaInsets();
  const photoHeight = height - insets.top - insets.bottom - 72;
  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingVertical: 12 }}>
        <Pressable
          onPress={onClose}
          hitSlop={16}
          accessibilityRole="button"
          accessibilityLabel="Close photo"
          style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 }}
        >
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '600' }}>Done</Text>
        </Pressable>
      </View>
      <FlatList
        data={photoIds}
        keyExtractor={(id) => id}
        horizontal
        pagingEnabled
        initialScrollIndex={Math.min(startIndex, Math.max(photoIds.length - 1, 0))}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => (
          <Pressable onPress={onClose} accessibilityLabel="Close photo">
            <PhotoImage photoId={item} contain style={{ width, height: photoHeight, backgroundColor: '#000' }} />
          </Pressable>
        )}
      />
    </View>
  );
}
