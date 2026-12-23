import { useQuery } from '@powersync/react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { SectionList, TextInput, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { colors, Empty, Row, SectionHeader, styles } from '../components/ui';
import { binLabel, fullnessLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootStackParamList } from '../navigation';
import type { BinRecord } from '../powersync/schema';

type ItemResult = {
  id: string;
  name: string | null;
  quantity: number | null;
  bin_id: string;
  bin_number: number | null;
  bin_name: string | null;
  location_id: string | null;
};

type BinResult = BinRecord & { item_count: number };

type Entry = { kind: 'bin'; bin: BinResult } | { kind: 'item'; item: ItemResult };

// Searches the phone's local database, so it works with no signal.
// Finds bins (by name, notes or location) and items (by name or description).
// A case-insensitive "contains" match: "chri" finds "Christmas Decorations".
export default function SearchScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);
  const [text, setText] = useState('');
  const term = text.trim();
  const needle = term.toLowerCase();

  const { data: items } = useQuery<ItemResult>(
    `SELECT i.id, i.name, i.quantity,
            b.id AS bin_id, b.bin_number, b.name AS bin_name, b.location_id
       FROM items i JOIN bins b ON b.id = i.bin_id
      WHERE i.household_id = ?1
        AND length(?2) > 0
        AND i.deleted_at IS NULL AND b.deleted_at IS NULL
        AND (instr(lower(coalesce(i.name, '')), lower(?2)) > 0
             OR instr(lower(coalesce(i.description, '')), lower(?2)) > 0)
      ORDER BY i.name COLLATE NOCASE
      LIMIT 100`,
    [householdId ?? '', term],
  );

  // A household has at most a few hundred bins, so they're filtered here,
  // which also lets a search match the location path (e.g. "attic").
  const { data: allBins } = useQuery<BinResult>(
    `SELECT b.*,
            (SELECT count(*) FROM items i WHERE i.bin_id = b.id AND i.deleted_at IS NULL) AS item_count
       FROM bins b
      WHERE b.household_id = ? AND b.deleted_at IS NULL
      ORDER BY b.bin_number`,
    [householdId ?? ''],
  );

  const bins = useMemo(() => {
    if (!needle) return [];
    return allBins.filter((b) =>
      [b.name, b.notes, pathOf(b.location_id), b.bin_number != null ? `bin ${b.bin_number}` : null].some(
        (field) => field?.toLowerCase().includes(needle),
      ),
    );
  }, [allBins, needle, pathOf]);

  const sections = [
    ...(bins.length ? [{ title: `Bins (${bins.length})`, data: bins.map((bin): Entry => ({ kind: 'bin', bin })) }] : []),
    ...(items.length
      ? [{ title: `Items (${items.length})`, data: items.map((item): Entry => ({ kind: 'item', item })) }]
      : []),
  ];

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <View style={{ padding: 16 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search bins, items or places, e.g. christmas"
          placeholderTextColor={colors.muted}
          autoFocus
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={styles.input}
        />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(e) => (e.kind === 'bin' ? `bin-${e.bin.id}` : `item-${e.item.id}`)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => <SectionHeader title={section.title} />}
        ListEmptyComponent={term ? <Empty text={`Nothing matches "${term}".`} /> : null}
        renderItem={({ item: e }) =>
          e.kind === 'bin' ? (
            <Row
              title={binLabel(e.bin)}
              subtitle={[
                pathOf(e.bin.location_id),
                e.bin.item_count ? `${e.bin.item_count} item${e.bin.item_count === 1 ? '' : 's'}` : 'Empty',
                e.bin.item_count ? fullnessLabel(e.bin.fullness) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => navigation.navigate('BinDetail', { binId: e.bin.id })}
            />
          ) : (
            <Row
              title={e.item.quantity && e.item.quantity > 1 ? `${e.item.name} ×${e.item.quantity}` : (e.item.name ?? '')}
              subtitle={`${binLabel({ bin_number: e.item.bin_number, name: e.item.bin_name })} · ${pathOf(e.item.location_id)}`}
              onPress={() => navigation.navigate('BinDetail', { binId: e.item.bin_id })}
            />
          )
        }
      />
    </View>
  );
}
