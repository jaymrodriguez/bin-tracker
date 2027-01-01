import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Keyboard, ScrollView, Text, View } from 'react-native';
import { Button, colors, Field, LinkText, PickerField, Segmented, styles } from '../components/ui';
import { FULLNESS, Weight, WEIGHTS, capitalize } from '../lib/format';
import { useHousehold } from '../lib/household';
import { useLocations } from '../lib/locations';
import type { RootScreenProps } from '../navigation';
import { newId, nowIso, powersync } from '../powersync/db';
import type { BinRecord } from '../powersync/schema';

const NO_WEIGHT = 'none';

export default function BinEditScreen({ route, navigation }: RootScreenProps<'BinEdit'>) {
  const binId = route.params?.binId;
  const isNew = !binId;
  const { householdId } = useHousehold();
  const { locations } = useLocations(householdId);

  const [loaded, setLoaded] = useState(isNew);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [locationId, setLocationId] = useState<string | null>(null);
  const [weight, setWeight] = useState<Weight | typeof NO_WEIGHT>(NO_WEIGHT);
  const [fullness, setFullness] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  // The header's Save button calls the latest save() without rebuilding the header on every keystroke.
  const saveRef = useRef<() => void>(() => {});

  // Load the bin once when editing; later sync changes don't overwrite what the user is typing.
  useEffect(() => {
    if (!binId) return;
    powersync.getOptional<BinRecord>(`SELECT * FROM bins WHERE id = ?`, [binId]).then((bin) => {
      if (bin) {
        setName(bin.name ?? '');
        setNotes(bin.notes ?? '');
        setLocationId(bin.location_id);
        setWeight((bin.weight as Weight | null) ?? NO_WEIGHT);
        setFullness(bin.fullness ?? 0);
      }
      setLoaded(true);
    });
  }, [binId]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isNew ? 'New bin' : 'Edit bin',
      headerLeft: () => <LinkText title="Cancel" onPress={() => navigation.goBack()} />,
      // Always reachable, even with the keyboard up.
      headerRight: () => <LinkText title="Save" onPress={() => saveRef.current()} />,
    });
  }, [navigation, isNew]);

  const save = async () => {
    Keyboard.dismiss();
    if (!householdId) return;
    if (!locationId) {
      Alert.alert('Choose a location', 'Every bin needs a location so you can find it.');
      return;
    }
    setSaving(true);
    try {
      const now = nowIso();
      const values = [name.trim() || null, notes.trim() || null, locationId, weight === NO_WEIGHT ? null : weight, fullness];
      if (isNew) {
        const id = await newId();
        // bin_number stays empty: the server assigns it when this bin first syncs.
        await powersync.execute(
          `INSERT INTO bins (id, household_id, name, notes, location_id, weight, fullness, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, householdId, ...values, now, now],
        );
        // Close this sheet, then open the new bin as a normal screen. Replacing a sheet with a
        // regular screen can leave the header's back button unresponsive on iOS.
        navigation.goBack();
        navigation.navigate('BinDetail', { binId: id });
      } else {
        await powersync.execute(
          `UPDATE bins SET name = ?, notes = ?, location_id = ?, weight = ?, fullness = ?, updated_at = ? WHERE id = ?`,
          [...values, now, binId],
        );
        navigation.goBack();
      }
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  saveRef.current = () => {
    if (!saving) save();
  };

  if (!loaded) return null;

  if (locations.length === 0) {
    return (
      <View style={[styles.screen, { padding: 24, justifyContent: 'center' }]}>
        <Text style={{ fontSize: 16, color: colors.text, textAlign: 'center', marginBottom: 16 }}>
          Every bin needs a location. Add one first, such as "Basement".
        </Text>
        <Button
          title="Go to Locations"
          onPress={() => navigation.navigate('Tabs', { screen: 'Locations' })}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
    >
      <PickerField
        label="Location (required)"
        value={locationId}
        onChange={setLocationId}
        options={locations.map((l) => ({ id: l.id, label: l.name ?? '', indent: l.depth }))}
      />
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Christmas decorations" />
      <Field label="Notes" value={notes} onChangeText={setNotes} multiline />
      <Segmented
        label="Weight"
        value={weight}
        onChange={setWeight}
        options={[{ label: 'Not set', value: NO_WEIGHT }, ...WEIGHTS.map((w) => ({ label: capitalize(w), value: w }))]}
      />
      <Segmented
        label="How full"
        value={fullness}
        onChange={setFullness}
        options={FULLNESS.map((f) => ({ label: `${f}%`, value: f }))}
      />
      {isNew ? (
        <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 12 }}>
          The bin number is assigned when the bin first syncs. Write it on the bin once it appears.
        </Text>
      ) : null}
      <Button title={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} />
    </ScrollView>
  );
}
