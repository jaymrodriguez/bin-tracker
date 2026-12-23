import { useQuery } from '@powersync/react';
import React, { useLayoutEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { Button, colors, Empty, LinkText, PickerModal, Row, SectionHeader, styles } from '../components/ui';
import { binLabel, capitalize, fullnessLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootScreenProps } from '../navigation';
import { nowIso, powersync } from '../powersync/db';
import type { BinRecord, ItemRecord } from '../powersync/schema';

type ItemRow = ItemRecord & { category_name: string | null };

export default function BinDetailScreen({ route, navigation }: RootScreenProps<'BinDetail'>) {
  const { binId } = route.params;
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);
  const [movingItems, setMovingItems] = useState(false);

  const { data: binRows, isLoading: binLoading } = useQuery<BinRecord>(`SELECT * FROM bins WHERE id = ?`, [binId]);
  const bin = binRows[0];

  const { data: items } = useQuery<ItemRow>(
    `SELECT i.*, c.name AS category_name
       FROM items i LEFT JOIN categories c ON c.id = i.category_id AND c.deleted_at IS NULL
      WHERE i.bin_id = ? AND i.deleted_at IS NULL
      ORDER BY i.name COLLATE NOCASE`,
    [binId],
  );

  const { data: otherBins } = useQuery<BinRecord>(
    `SELECT * FROM bins WHERE household_id = ? AND id != ? AND deleted_at IS NULL ORDER BY bin_number`,
    [householdId ?? '', binId],
  );

  // Depend only on the title text: rebuilding the header on every sync update
  // could swallow taps on the back button.
  const title = bin ? binLabel(bin) : 'Bin';
  useLayoutEffect(() => {
    navigation.setOptions({
      title,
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
