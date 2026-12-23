import { useQuery } from '@powersync/react';
import * as Print from 'expo-print';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Switch, Text, View } from 'react-native';
import { Button, colors, Empty, LinkText, Row, SectionHeader, styles } from '../components/ui';
import { binLabel } from '../lib/format';
import { useHousehold } from '../lib/household';
import { LABELS_PER_SHEET, labelSheetsHtml, SHEET } from '../lib/labels';
import { useLocations } from '../lib/locations';
import type { RootScreenProps } from '../navigation';
import type { BinRecord } from '../powersync/schema';

const POINTS_PER_INCH = 72;

export default function PrintLabelsScreen({ route, navigation }: RootScreenProps<'PrintLabels'>) {
  const { householdId } = useHousehold();
  const { pathOf } = useLocations(householdId);
  const [selected, setSelected] = useState<Set<string>>(new Set(route.params?.binIds ?? []));
  const [start, setStart] = useState(1);
  const [outlines, setOutlines] = useState(false);
  const [printing, setPrinting] = useState(false);

  const { data: bins } = useQuery<BinRecord>(
    `SELECT * FROM bins WHERE household_id = ? AND deleted_at IS NULL ORDER BY bin_number`,
    [householdId ?? ''],
  );
  // A label needs the bin number, which the server assigns on first sync.
  const numbered = useMemo(() => bins.filter((b) => b.bin_number != null), [bins]);
  const unsyncedCount = bins.length - numbered.length;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Print labels',
      headerLeft: () => <LinkText title="Close" onPress={() => navigation.goBack()} />,
      headerRight: () => (
        <LinkText
          title={selected.size === numbered.length && numbered.length > 0 ? 'Select none' : 'Select all'}
          onPress={() =>
            setSelected(selected.size === numbered.length ? new Set() : new Set(numbered.map((b) => b.id)))
          }
        />
      ),
    });
  }, [navigation, selected, numbered]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const print = async () => {
    const chosen = numbered
      .filter((b) => selected.has(b.id))
      .map((b) => ({ id: b.id, bin_number: b.bin_number!, name: b.name, locationPath: pathOf(b.location_id) }));
    if (chosen.length === 0) return;
    setPrinting(true);
    try {
      // Render an exact US Letter PDF first, so the label positions don't depend on the printer's defaults.
      const { uri } = await Print.printToFileAsync({
        html: labelSheetsHtml(chosen, start, outlines),
        width: SHEET.pageWidth * POINTS_PER_INCH,
        height: SHEET.pageHeight * POINTS_PER_INCH,
        margins: { left: 0, top: 0, right: 0, bottom: 0 },
      });
      await Print.printAsync({ uri });
    } catch (e) {
      Alert.alert("Couldn't print", e instanceof Error ? e.message : String(e));
    } finally {
      setPrinting(false);
    }
  };

  const sheets = Math.ceil((start - 1 + selected.size) / LABELS_PER_SHEET) || 1;

  return (
    <View style={styles.screen}>
      <FlatList
        data={numbered}
        keyExtractor={(b) => b.id}
        ListHeaderComponent={
          <View>
            <SectionHeader title="Start at sticker" />
            <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 16, marginBottom: 8 }}>
              Tap the first unused sticker on your sheet. {SHEET.name}.
            </Text>
            <StartPicker value={start} onChange={setStart} />
            <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 }}>
              <Switch value={outlines} onValueChange={setOutlines} />
              <Text style={{ flex: 1, color: colors.text }}>Show label outlines (for a test print on plain paper)</Text>
            </View>
            <SectionHeader title={`Bins (${selected.size} selected)`} />
            {unsyncedCount > 0 ? (
              <Text style={{ color: colors.muted, fontSize: 13, paddingHorizontal: 16, marginBottom: 8 }}>
                {unsyncedCount} new bin{unsyncedCount === 1 ? " isn't" : "s aren't"} listed until{' '}
                {unsyncedCount === 1 ? 'it syncs and gets its' : 'they sync and get their'} number.
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={<Empty text="No numbered bins yet." />}
        renderItem={({ item: b }) => (
          <Row
            title={binLabel(b)}
            subtitle={pathOf(b.location_id)}
            onPress={() => toggle(b.id)}
            right={<Text style={{ fontSize: 22 }}>{selected.has(b.id) ? '☑︎' : '☐'}</Text>}
          />
        )}
      />
      <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card }}>
        <Button
          title={
            printing
              ? 'Preparing…'
              : selected.size === 0
                ? 'Choose bins to print'
                : `Print ${selected.size} label${selected.size === 1 ? '' : 's'} (${sheets} sheet${sheets === 1 ? '' : 's'})`
          }
          disabled={selected.size === 0 || printing}
          onPress={print}
        />
      </View>
    </View>
  );
}

// A small picture of the sticker sheet; stickers before the start are shown as used.
function StartPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const cells = Array.from({ length: LABELS_PER_SHEET }, (_, i) => i + 1);
  return (
    <View
      style={{
        alignSelf: 'center',
        width: 200,
        padding: 8,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
      }}
    >
      {cells.map((n) => {
        const used = n < value;
        const isStart = n === value;
        return (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            accessibilityLabel={`Start at sticker ${n}`}
            style={{
              width: (200 - 16 - 6) / SHEET.columns,
              height: 32,
              borderRadius: 4,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: isStart ? colors.primary : used ? colors.border : colors.bg,
              borderWidth: 1,
              borderColor: isStart ? colors.primary : colors.border,
            }}
          >
            <Text style={{ color: isStart ? '#fff' : colors.muted, fontWeight: isStart ? '700' : '400' }}>
              {used ? 'used' : n}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
