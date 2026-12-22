import { useQuery } from '@powersync/react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { colors, Empty, Row, styles } from '../components/ui';
import { binLabel, likePattern } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootStackParamList } from '../navigation';

type Result = {
  id: string;
  name: string | null;
  description: string | null;
  quantity: number | null;
  bin_id: string;
  bin_number: number | null;
  bin_name: string | null;
  location_id: string | null;
};

// Searches the phone's local database, so it works with no signal.
// A substring match ("chri" finds "Christmas lights") is instant for a household-sized inventory.
export default function SearchScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);
  const [text, setText] = useState('');
  const term = text.trim();
  const pattern = likePattern(term);

  const { data: results } = useQuery<Result>(
    `SELECT i.id, i.name, i.description, i.quantity,
            b.id AS bin_id, b.bin_number, b.name AS bin_name, b.location_id
       FROM items i JOIN bins b ON b.id = i.bin_id
      WHERE i.household_id = ? AND ? != ''
        AND i.deleted_at IS NULL AND b.deleted_at IS NULL
        AND (i.name LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\')
      ORDER BY i.name COLLATE NOCASE
      LIMIT 100`,
    [householdId ?? '', term, pattern, pattern],
  );

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <View style={{ padding: 16 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search items, e.g. lights"
          placeholderTextColor={colors.muted}
          autoFocus
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={styles.input}
        />
      </View>
      <FlatList
        data={results}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={term ? <Empty text={`Nothing matches "${term}".`} /> : null}
        renderItem={({ item: r }) => (
          <Row
            title={r.quantity && r.quantity > 1 ? `${r.name} ×${r.quantity}` : (r.name ?? '')}
            subtitle={`${binLabel({ bin_number: r.bin_number, name: r.bin_name })} · ${pathOf(r.location_id)}`}
            onPress={() => navigation.navigate('BinDetail', { binId: r.bin_id })}
          />
        )}
      />
    </View>
  );
}
