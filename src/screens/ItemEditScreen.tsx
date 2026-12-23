import { useQuery } from '@powersync/react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Image, Keyboard, ScrollView, Text, View } from 'react-native';
import { choosePhoto, PhotoImage } from '../components/Photos';
import { Button, Field, LinkText, PickerField, styles } from '../components/ui';
import { addPhoto, deletePhoto, PickedPhoto } from '../photos/photos';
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
  // Photo changes are applied when the item is saved.
  const [pickedPhoto, setPickedPhoto] = useState<PickedPhoto | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  // The header's Save button calls the latest save() without rebuilding the header on every keystroke.
  const saveRef = useRef<() => void>(() => {});

  const { data: categories } = useQuery<CategoryRecord>(
    `SELECT * FROM categories WHERE household_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
    [householdId ?? ''],
  );
  const { data: itemPhotos } = useQuery<{ id: string }>(
    `SELECT id FROM photos WHERE item_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [itemId ?? ''],
  );
  const existingPhotoId = itemPhotos[0]?.id ?? null;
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
      const id = itemId ?? (await newId());
      if (isNew) {
        await powersync.execute(
          `INSERT INTO items (id, household_id, bin_id, name, description, quantity, category_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, householdId, binId, name.trim(), description.trim() || null, qty, category, now, now],
        );
      } else {
        await powersync.execute(
          `UPDATE items SET bin_id = ?, name = ?, description = ?, quantity = ?, category_id = ?, updated_at = ? WHERE id = ?`,
          [binId, name.trim(), description.trim() || null, qty, category, now, itemId],
        );
      }
      // An item has at most one photo: a new one replaces the old.
      if (existingPhotoId && (removePhoto || pickedPhoto)) await deletePhoto(existingPhotoId);
      if (pickedPhoto) await addPhoto(householdId, { itemId: id }, pickedPhoto);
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
      <View style={styles.field}>
        <Text style={styles.label}>Photo (optional)</Text>
        {pickedPhoto ? (
          <Image source={{ uri: pickedPhoto.uri }} style={{ width: '100%', height: 200, borderRadius: 10, marginBottom: 8 }} />
        ) : existingPhotoId && !removePhoto ? (
          <PhotoImage photoId={existingPhotoId} style={{ width: '100%', height: 200, borderRadius: 10, marginBottom: 8 }} />
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title={pickedPhoto || (existingPhotoId && !removePhoto) ? 'Replace photo' : 'Add photo'}
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() =>
              choosePhoto('Photo of this item', (picked) => {
                setPickedPhoto(picked);
                setRemovePhoto(false);
              })
            }
          />
          {pickedPhoto || (existingPhotoId && !removePhoto) ? (
            <Button
              title="Remove"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => {
                setPickedPhoto(null);
                setRemovePhoto(true);
              }}
            />
          ) : null}
        </View>
      </View>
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
