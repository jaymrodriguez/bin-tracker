import { useQuery } from '@powersync/react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { Button, Field, LinkText, PickerField, styles } from '../components/ui';
import { binLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootScreenProps } from '../navigation';
import { newId, nowIso, powersync } from '../powersync/db';
import type { BinRecord, CategoryRecord, ItemRecord } from '../powersync/schema';

const NO_CATEGORY = '__none__';

export default function ItemEditScreen({ route, navigation }: RootScreenProps<'ItemEdit'>) {
  const { itemId } = route.params;
  const isNew = !itemId;
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);

  const [loaded, setLoaded] = useState(isNew);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [categoryId, setCategoryId] = useState<string>(NO_CATEGORY);
  const [binId, setBinId] = useState(route.params.binId);
  const [saving, setSaving] = useState(false);
  // The header's Save button calls the latest save() without rebuilding the header on every keystroke.
  const saveRef = useRef<() => void>(() => {});

  const { data: categories } = useQuery<CategoryRecord>(
    `SELECT * FROM categories WHERE household_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
    [householdId ?? ''],
  );
  const { data: bins } = useQuery<BinRecord>(
    `SELECT * FROM bins WHERE household_id = ? AND deleted_at IS NULL ORDER BY bin_number`,
    [householdId ?? ''],
  );

  useEffect(() => {
    if (!itemId) return;
    powersync.getOptional<ItemRecord>(`SELECT * FROM items WHERE id = ?`, [itemId]).then((item) => {
      if (item) {
        setName(item.name ?? '');
        setDescription(item.description ?? '');
        setQuantity(String(item.quantity ?? 1));
        setCategoryId(item.category_id ?? NO_CATEGORY);
        if (item.bin_id) setBinId(item.bin_id);
      }
      setLoaded(true);
    });
  }, [itemId]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isNew ? 'Add item' : 'Edit item',
      headerLeft: () => <LinkText title="Cancel" onPress={() => navigation.goBack()} />,
      // Always reachable, even with the keyboard up.
      headerRight: () => <LinkText title="Save" onPress={() => saveRef.current()} />,
    });
  }, [navigation, isNew]);

  const save = async () => {
    Keyboard.dismiss();
    if (!householdId) return;
    if (!name.trim()) {
      Alert.alert('Name the item', 'An item needs a name so you can search for it.');
      return;
    }
    const qty = Math.max(1, parseInt(quantity, 10) || 1);
    const category = categoryId === NO_CATEGORY ? null : categoryId;
    setSaving(true);
    try {
      const now = nowIso();
      if (isNew) {
        await powersync.execute(
          `INSERT INTO items (id, household_id, bin_id, name, description, quantity, category_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [await newId(), householdId, binId, name.trim(), description.trim() || null, qty, category, now, now],
        );
      } else {
        await powersync.execute(
          `UPDATE items SET bin_id = ?, name = ?, description = ?, quantity = ?, category_id = ?, updated_at = ? WHERE id = ?`,
          [binId, name.trim(), description.trim() || null, qty, category, now, itemId],
        );
      }
      navigation.goBack();
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const remove = () => {
    Alert.alert('Delete this item?', name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const now = nowIso();
          await powersync.execute(`UPDATE items SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, itemId]);
          navigation.goBack();
        },
      },
    ]);
  };

  saveRef.current = () => {
    if (!saving) save();
  };

  if (!loaded) return null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
    >
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Christmas lights" autoFocus={isNew} />
      <Field label="Description" value={description} onChangeText={setDescription} multiline />
      <Field label="Quantity" value={quantity} onChangeText={setQuantity} keyboardType="number-pad" />
      <PickerField
        label="Category (optional)"
        value={categoryId}
        onChange={setCategoryId}
        options={[{ id: NO_CATEGORY, label: 'No category' }, ...categories.map((c) => ({ id: c.id, label: c.name ?? '' }))]}
      />
      {!isNew ? (
        <PickerField
          label="Bin"
          value={binId}
          onChange={setBinId}
          options={bins.map((b) => ({ id: b.id, label: `${binLabel(b)} — ${pathOf(b.location_id)}` }))}
        />
      ) : null}
      <Button title={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} />
      {!isNew ? (
        <View style={{ marginTop: 24 }}>
          <Button title="Delete item" variant="danger" onPress={remove} />
        </View>
      ) : null}
    </ScrollView>
  );
}
