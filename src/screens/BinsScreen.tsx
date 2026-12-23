import { useQuery } from '@powersync/react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { Empty, LinkText, PickerField, Row, Segmented, styles } from '../components/ui';
import { binLabel, capitalize, fullnessLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootStackParamList } from '../navigation';
import type { BinRecord } from '../powersync/schema';

type BinRow = BinRecord & { item_count: number };
type Sort = 'number' | 'recent';
const ALL = '__all__';

export default function BinsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { householdId } = useHousehold();
  const { locations, pathOf, descendantsOf } = useLocations(householdId);
  const [locationFilter, setLocationFilter] = useState<string>(ALL);
  const [sort, setSort] = useState<Sort>('number');

  const { data: bins } = useQuery<BinRow>(
    `SELECT b.*,
            (SELECT count(*) FROM items i WHERE i.bin_id = b.id AND i.deleted_at IS NULL) AS item_count
       FROM bins b
      WHERE b.household_id = ? AND b.deleted_at IS NULL`,
    [householdId ?? ''],
  );

  const shown = useMemo(() => {
    const inLocation = locationFilter === ALL ? null : descendantsOf(locationFilter);
    const filtered = inLocation ? bins.filter((b) => b.location_id && inLocation.has(b.location_id)) : bins;
    return [...filtered].sort((a, b) =>
      sort === 'number'
        ? // Unsynced bins (no number yet) go first, newest first.
          (a.bin_number ?? -1) - (b.bin_number ?? -1) || (b.created_at ?? '').localeCompare(a.created_at ?? '')
        : (b.updated_at ?? '').localeCompare(a.updated_at ?? ''),
    );
  }, [bins, locationFilter, sort, descendantsOf]);

  const filterOptions = [
    { id: ALL, label: 'All locations' },
    ...locations.map((l) => ({ id: l.id, label: l.name ?? '', indent: l.depth })),
  ];

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <FlatList
        data={shown}
        keyExtractor={(b) => b.id}
        ListHeaderComponent={
          <View style={{ padding: 16, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <LinkText title="Print labels" onPress={() => navigation.navigate('PrintLabels')} />
              <LinkText title="+ New bin" onPress={() => navigation.navigate('BinEdit', {})} />
            </View>
            <PickerField label="Location" value={locationFilter} options={filterOptions} onChange={setLocationFilter} />
            <Segmented
              label="Sort by"
              value={sort}
              onChange={setSort}
              options={[
                { label: 'Bin number', value: 'number' },
                { label: 'Recently changed', value: 'recent' },
              ]}
            />
          </View>
        }
        ListEmptyComponent={
          <Empty
            text={
              bins.length === 0
                ? 'No bins yet. Add a location first, then tap "+ New bin".'
                : 'No bins in this location.'
            }
          />
        }
        renderItem={({ item: b }) => {
          const details = [
            pathOf(b.location_id),
            b.item_count ? `${b.item_count} item${b.item_count === 1 ? '' : 's'}` : 'Empty',
            b.weight ? capitalize(b.weight) : null,
            b.item_count ? fullnessLabel(b.fullness) : null,
          ].filter(Boolean);
          return (
            <Row
              title={binLabel(b)}
              subtitle={details.join(' · ')}
              onPress={() => navigation.navigate('BinDetail', { binId: b.id })}
            />
          );
        }}
      />
    </View>
  );
}
