import { useQuery } from '@powersync/react';
import React, { useLayoutEffect, useState } from 'react';
import { Alert, Dimensions, Pressable, ScrollView, Text, View } from 'react-native';
import { choosePhoto, PhotoImage, PhotoViewer } from '../components/Photos';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { Button, colors, Empty, LinkText, PickerModal, Row, SectionHeader, styles } from '../components/ui';
import { binLabel, capitalize, fullnessLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootScreenProps } from '../navigation';
import { nowIso, powersync } from '../powersync/db';
import { addPhoto, deletePhoto } from '../photos/photos';
import type { BinRecord, ItemRecord, PhotoRecord } from '../powersync/schema';

type ItemRow = ItemRecord & { category_name: string | null; photo_id: string | null };

const HERO_HEIGHT = Math.round(Dimensions.get('window').width * 0.75);

export default function BinDetailScreen({ route, navigation }: RootScreenProps<'BinDetail'>) {
  const { binId } = route.params;
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);
  const [movingItems, setMovingItems] = useState(false);

  const { data: binRows, isLoading: binLoading } = useQuery<BinRecord>(`SELECT * FROM bins WHERE id = ?`, [binId]);
  const bin = binRows[0];

  const { data: items } = useQuery<ItemRow>(
    `SELECT i.*, c.name AS category_name,
            (SELECT p.id FROM photos p WHERE p.item_id = i.id AND p.deleted_at IS NULL
              ORDER BY p.created_at DESC LIMIT 1) AS photo_id
       FROM items i LEFT JOIN categories c ON c.id = i.category_id AND c.deleted_at IS NULL
      WHERE i.bin_id = ? AND i.deleted_at IS NULL
      ORDER BY i.name COLLATE NOCASE`,
    [binId],
  );

  const { data: otherBins } = useQuery<BinRecord>(
    `SELECT * FROM bins WHERE household_id = ? AND id != ? AND deleted_at IS NULL ORDER BY bin_number`,
    [householdId ?? '', binId],
  );

  // The main photo is the one with the lowest sort_order.
  const { data: photos } = useQuery<PhotoRecord>(
    `SELECT * FROM photos WHERE bin_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at`,
    [binId],
  );
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Depend only on the title text: rebuilding the header on every sync update
  // could swallow taps on the back button.
  const title = bin ? binLabel(bin) : 'Bin';
  useLayoutEffect(() => {
    navigation.setOptions({
      title,
      // Our own Back button: the system one sometimes stopped responding on this screen.
      // Swiping from the left edge still goes back too.
      headerBackVisible: false,
      headerLeft: () => (
        <LinkText
          title="‹ Back"
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs'))}
        />
      ),
      headerRight: () => <LinkText title="Edit" onPress={() => navigation.navigate('BinEdit', { binId })} />,
    });
  }, [navigation, title, binId]);

  if (!bin) {
    // Opened from a QR label for a bin this phone doesn't have.
    return <Empty text={binLoading ? 'Loading…' : "This bin isn't in your household, or hasn't synced to this phone yet."} />;
  }

  if (bin.deleted_at) {
    return <Empty text="This bin was deleted." />;
  }

  const deleteBin = async (alsoItems: boolean) => {
    const now = nowIso();
    await powersync.writeTransaction(async (tx) => {
      if (alsoItems) {
        await tx.execute(
          `UPDATE items SET deleted_at = ?, updated_at = ? WHERE bin_id = ? AND deleted_at IS NULL`,
          [now, now, binId],
        );
      }
      await tx.execute(`UPDATE bins SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, binId]);
    });
    navigation.goBack();
  };

  const moveItemsAndDelete = async (targetBinId: string) => {
    const now = nowIso();
    await powersync.writeTransaction(async (tx) => {
      await tx.execute(
        `UPDATE items SET bin_id = ?, updated_at = ? WHERE bin_id = ? AND deleted_at IS NULL`,
        [targetBinId, now, binId],
      );
      await tx.execute(`UPDATE bins SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, binId]);
    });
    setMovingItems(false);
    navigation.goBack();
  };

  const confirmDelete = () => {
    if (items.length === 0) {
      Alert.alert('Delete this bin?', binLabel(bin), [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteBin(false) },
      ]);
      return;
    }
    Alert.alert(
      'This bin still has items',
      `${items.length} item${items.length === 1 ? '' : 's'} inside. Move them to another bin first, or delete them with the bin?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move items first', onPress: () => setMovingItems(true) },
        { text: 'Delete bin and items', style: 'destructive', onPress: () => deleteBin(true) },
      ],
    );
  };

  const addBinPhoto = () =>
    choosePhoto(photos.length ? 'Add a photo' : 'Add a photo of what’s inside', async (picked) => {
      if (!householdId) return;
      const nextOrder = photos.reduce((max, p) => Math.max(max, (p.sort_order ?? 0) + 1), 0);
      await addPhoto(householdId, { binId }, picked, nextOrder);
    });

  const photoMenu = (photo: PhotoRecord, index: number) => {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (index > 0) {
      buttons.push({
        text: 'Make main photo',
        onPress: () => {
          const minOrder = Math.min(...photos.map((p) => p.sort_order ?? 0));
          powersync.execute(`UPDATE photos SET sort_order = ?, updated_at = ? WHERE id = ?`, [
            minOrder - 1,
            nowIso(),
            photo.id,
          ]);
        },
      });
    }
    buttons.push({ text: 'Delete photo', style: 'destructive', onPress: () => deletePhoto(photo.id) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(index === 0 ? 'Main photo' : 'Photo', undefined, buttons);
  };

  const facts = [
    ['Location', pathOf(bin.location_id)],
    ['Status', items.length ? 'Active' : 'Empty'],
    ['Fullness', fullnessLabel(bin.fullness)],
    ['Weight', bin.weight ? capitalize(bin.weight) : 'Not set'],
  ];

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <ScrollView>
        {photos.length ? (
          <Pressable onPress={() => setViewerIndex(0)} onLongPress={() => photoMenu(photos[0], 0)}>
            <PhotoImage photoId={photos[0].id} style={{ width: '100%', height: HERO_HEIGHT }} />
          </Pressable>
        ) : (
          <Pressable
            onPress={addBinPhoto}
            style={{
              margin: 16,
              marginBottom: 0,
              height: 140,
              borderRadius: 12,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: colors.border,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.card,
            }}
          >
            <Text style={{ fontSize: 28 }}>📷</Text>
            <Text style={{ color: colors.primary, fontWeight: '600', marginTop: 6 }}>Add a photo of what’s inside</Text>
          </Pressable>
        )}
        {photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 8 }}>
            {photos.map((p, i) => (
              <Pressable key={p.id} onPress={() => setViewerIndex(i)} onLongPress={() => photoMenu(p, i)}>
                <PhotoImage
                  photoId={p.id}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 8,
                    borderWidth: i === 0 ? 2 : 0,
                    borderColor: colors.primary,
                  }}
                />
              </Pressable>
            ))}
            <Pressable
              onPress={addBinPhoto}
              style={{
                width: 64,
                height: 64,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.card,
              }}
            >
              <Text style={{ fontSize: 24, color: colors.primary }}>+</Text>
            </Pressable>
          </ScrollView>
        ) : null}
        {photos.length ? (
          <Text style={{ color: colors.muted, fontSize: 12, paddingHorizontal: 16 }}>
            Tap a photo to view it. Press and hold to make it the main photo or delete it.
          </Text>
        ) : null}
        <View style={{ padding: 16, gap: 6 }}>
          {facts.map(([label, value]) => (
            <Text key={label} style={{ fontSize: 15, color: colors.text }}>
              <Text style={{ color: colors.muted }}>{label}: </Text>
              {value}
            </Text>
          ))}
          {bin.notes ? <Text style={{ fontSize: 15, color: colors.text, marginTop: 6 }}>{bin.notes}</Text> : null}
        </View>

        <SectionHeader
          title={`Items (${items.length})`}
          right={<LinkText title="+ Add item" onPress={() => navigation.navigate('ItemEdit', { binId })} />}
        />
        {items.length === 0 ? <Empty text="Nothing in this bin yet." /> : null}
        {items.map((item) => (
          <Row
            key={item.id}
            title={item.quantity && item.quantity > 1 ? `${item.name} ×${item.quantity}` : (item.name ?? '')}
            subtitle={[item.category_name, item.description].filter(Boolean).join(' · ') || undefined}
            left={
              item.photo_id ? (
                <PhotoImage photoId={item.photo_id} style={{ width: 44, height: 44, borderRadius: 6 }} />
              ) : undefined
            }
            onPress={() => navigation.navigate('ItemEdit', { binId, itemId: item.id })}
          />
        ))}

        <View style={{ padding: 16, marginTop: 24, gap: 12 }}>
          <Button
            title={bin.bin_number != null ? 'Print label' : 'Print label (after this bin syncs)'}
            variant="secondary"
            disabled={bin.bin_number == null}
            onPress={() => navigation.navigate('PrintLabels', { binIds: [binId] })}
          />
          <Button title="Delete bin" variant="danger" onPress={confirmDelete} />
          <Text selectable style={{ color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 8 }}>
            Bin ID: {binId}
          </Text>
        </View>
      </ScrollView>

      <PhotoViewer
        photoIds={photos.map((p) => p.id)}
        startIndex={viewerIndex ?? 0}
        visible={viewerIndex !== null}
        onClose={() => setViewerIndex(null)}
      />

      <PickerModal
        visible={movingItems}
        title="Move items to…"
        options={otherBins.map((b) => ({ id: b.id, label: `${binLabel(b)} — ${pathOf(b.location_id)}` }))}
        onPick={moveItemsAndDelete}
        onClose={() => setMovingItems(false)}
      />
    </View>
  );
}
