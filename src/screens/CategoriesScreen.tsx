import { useQuery } from '@powersync/react';
import React, { useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { Empty, LinkText, PromptModal, Row, ScreenHeader, styles } from '../components/ui';
import { useHousehold } from '../lib/household';
import type { RootScreenProps } from '../navigation';
import { newId, nowIso, powersync } from '../powersync/db';
import type { CategoryRecord } from '../powersync/schema';

export default function CategoriesScreen({ navigation }: RootScreenProps<'Categories'>) {
  const { householdId } = useHousehold();
  const [prompt, setPrompt] = useState<{ id: string | null; current: string } | null>(null);
  const { data: categories } = useQuery<CategoryRecord & { item_count: number }>(
    `SELECT c.*, (SELECT count(*) FROM items i WHERE i.category_id = c.id AND i.deleted_at IS NULL) AS item_count
       FROM categories c
      WHERE c.household_id = ? AND c.deleted_at IS NULL
      ORDER BY c.name COLLATE NOCASE`,
    [householdId ?? ''],
  );



  const save = async (id: string | null, name: string) => {
    const now = nowIso();
    if (id) {
      await powersync.execute(`UPDATE categories SET name = ?, updated_at = ? WHERE id = ?`, [name, now, id]);
    } else if (householdId) {
      await powersync.execute(
        `INSERT INTO categories (id, household_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
        [await newId(), householdId, name, now, now],
      );
    }
  };

  const remove = (c: CategoryRecord & { item_count: number }) => {
    Alert.alert(
      `Delete "${c.name}"?`,
      c.item_count ? `${c.item_count} item${c.item_count === 1 ? '' : 's'} will have no category.` : undefined,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const now = nowIso();
            // The server clears it from items too; doing it here keeps the phone consistent offline.
            await powersync.writeTransaction(async (tx) => {
              await tx.execute(`UPDATE items SET category_id = NULL, updated_at = ? WHERE category_id = ?`, [now, c.id]);
              await tx.execute(`UPDATE categories SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, c.id]);
            });
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Categories"
        left={<LinkText title="‹ Back" onPress={() => navigation.goBack()} />}
        right={<LinkText title="+ Add" onPress={() => setPrompt({ id: null, current: '' })} />}
      />
      <FlatList
        data={categories}
        keyExtractor={(c) => c.id}
        ListEmptyComponent={<Empty text={'No categories yet. Tap "+ Add" to create one, like "Holiday".'} />}
        renderItem={({ item: c }) => (
          <Row
            title={c.name ?? ''}
            subtitle={`${c.item_count} item${c.item_count === 1 ? '' : 's'}`}
            onPress={() => setPrompt({ id: c.id, current: c.name ?? '' })}
            right={<LinkText title="Delete" danger onPress={() => remove(c)} />}
          />
        )}
      />
      <PromptModal
        visible={prompt !== null}
        title={prompt?.id ? 'Rename category' : 'New category'}
        initialValue={prompt?.current ?? ''}
        onClose={() => setPrompt(null)}
        onSubmit={(value) => {
          const p = prompt;
          setPrompt(null);
          if (p) save(p.id, value);
        }}
      />
    </View>
  );
}
