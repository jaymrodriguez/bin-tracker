import React, { useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Platform, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { Empty, LinkText, PromptModal, Row, styles } from '../components/ui';
import { useHousehold } from '../lib/household';
import { LocationNode, useLocations } from '../lib/locations';
import { newId, nowIso, powersync } from '../powersync/db';

type Prompt =
  | { kind: 'add'; parentId: string | null; title: string }
  | { kind: 'rename'; id: string; current: string }
  | null;

export default function LocationsScreen() {
  const { householdId } = useHousehold();
  const { locations, siblingsOf, childrenOf } = useLocations(householdId);
  const [prompt, setPrompt] = useState<Prompt>(null);

  const add = async (parentId: string | null, name: string) => {
    if (!householdId) return;
    const now = nowIso();
    const nextOrder = siblingsOf(parentId).reduce((max, l) => Math.max(max, (l.sort_order ?? 0) + 1), 0);
    await powersync.execute(
      `INSERT INTO locations (id, household_id, parent_id, name, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [await newId(), householdId, parentId, name, nextOrder, now, now],
    );
  };

  const rename = async (id: string, name: string) => {
    await powersync.execute(`UPDATE locations SET name = ?, updated_at = ? WHERE id = ?`, [name, nowIso(), id]);
  };

  // Move up or down among siblings, renumbering them so the order is explicit.
  const move = async (loc: LocationNode, direction: -1 | 1) => {
    const siblings = [...siblingsOf(loc.parent_id ?? null)];
    const index = siblings.findIndex((s) => s.id === loc.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    const now = nowIso();
    await powersync.writeTransaction(async (tx) => {
      for (let i = 0; i < siblings.length; i++) {
        if (siblings[i].sort_order !== i) {
          await tx.execute(`UPDATE locations SET sort_order = ?, updated_at = ? WHERE id = ?`, [i, now, siblings[i].id]);
        }
      }
    });
  };

  const remove = async (loc: LocationNode) => {
    const { n } = await powersync.get<{ n: number }>(
      `SELECT count(*) AS n FROM bins WHERE location_id = ? AND deleted_at IS NULL`,
      [loc.id],
    );
    if (n > 0 || childrenOf(loc.id).length > 0) {
      Alert.alert(
        "Can't delete this location",
        `${loc.path} still has ${n > 0 ? `${n} bin${n === 1 ? '' : 's'}` : 'locations inside it'}. Move or delete those first.`,
      );
      return;
    }
    Alert.alert('Delete location?', loc.path, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          const now = nowIso();
          powersync.execute(`UPDATE locations SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, loc.id]);
        },
      },
    ]);
  };

  const openActions = (loc: LocationNode) => {
    const actions: [string, () => void][] = [
      [`Add a location inside ${loc.name}`, () => setPrompt({ kind: 'add', parentId: loc.id, title: `New location inside ${loc.name}` })],
      ['Rename', () => setPrompt({ kind: 'rename', id: loc.id, current: loc.name ?? '' })],
      ['Move up', () => move(loc, -1)],
      ['Move down', () => move(loc, 1)],
      ['Delete', () => remove(loc)],
    ];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: loc.path, options: [...actions.map(([label]) => label), 'Cancel'], destructiveButtonIndex: 4, cancelButtonIndex: 5 },
        (i) => actions[i]?.[1](),
      );
    } else {
      Alert.alert(loc.path, undefined, [
        ...actions.map(([text, onPress]) => ({ text, onPress })),
        { text: 'Cancel', style: 'cancel' as const },
      ]);
    }
  };

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <FlatList
        data={locations}
        keyExtractor={(l) => l.id}
        ListHeaderComponent={
          <View style={{ padding: 16, alignItems: 'flex-end' }}>
            <LinkText
              title="+ New location"
              onPress={() => setPrompt({ kind: 'add', parentId: null, title: 'New location' })}
            />
          </View>
        }
        ListEmptyComponent={<Empty text={'No locations yet. Start with a room, like "Basement".'} />}
        renderItem={({ item }) => (
          <Row
            title={item.name ?? ''}
            indent={item.depth}
            onPress={() => openActions(item)}
            right={<LinkText title="•••" onPress={() => openActions(item)} />}
          />
        )}
      />
      <PromptModal
        visible={prompt !== null}
        title={prompt?.kind === 'rename' ? 'Rename location' : (prompt?.title ?? '')}
        initialValue={prompt?.kind === 'rename' ? prompt.current : ''}
        placeholder="e.g. Shelf B"
        onClose={() => setPrompt(null)}
        onSubmit={(value) => {
          const p = prompt;
          setPrompt(null);
          if (p?.kind === 'add') add(p.parentId, value);
          if (p?.kind === 'rename') rename(p.id, value);
        }}
      />
    </View>
  );
}
