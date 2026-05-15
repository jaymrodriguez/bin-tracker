import React, { useState, useCallback } from 'react';
import {
  View, Text, TextInput, FlatList, TouchableOpacity,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import { CompositeScreenProps } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, TabParamList } from '../navigation';
import { supabase } from '../lib/supabase';
import { Bin } from '../types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Search'>,
  NativeStackScreenProps<RootStackParamList>
>;

export default function SearchScreen({ navigation }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Bin[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const search = useCallback(async (q: string) => {
    if (!q.trim()) { setResults([]); setSearched(false); return; }
    setLoading(true);
    setSearched(true);

    // Search bins by name/description, and bins that contain matching items
    const [binRes, itemRes] = await Promise.all([
      supabase
        .from('bins')
        .select('*, location:locations(id, name), bin_items(id, name, quantity)')
        .or(`name.ilike.%${q}%,description.ilike.%${q}%`)
        .order('updated_at', { ascending: false }),
      supabase
        .from('bin_items')
        .select('bin_id')
        .ilike('name', `%${q}%`),
    ]);

    const binIds = new Set<string>((binRes.data ?? []).map((b: any) => b.id));
    const extraBinIds = (itemRes.data ?? []).map((r: any) => r.bin_id).filter((id: string) => !binIds.has(id));

    let extraBins: Bin[] = [];
    if (extraBinIds.length > 0) {
      const { data } = await supabase
        .from('bins')
        .select('*, location:locations(id, name), bin_items(id, name, quantity)')
        .in('id', extraBinIds);
      extraBins = (data ?? []) as Bin[];
    }

    setResults([...(binRes.data ?? []) as Bin[], ...extraBins]);
    setLoading(false);
  }, []);

  const FILL_COLORS: Record<string, string> = { empty: '#D1FAE5', partial: '#FEF3C7', full: '#DBEAFE' };
  const FILL_LABELS: Record<string, string> = { empty: 'Empty', partial: 'Partial', full: 'Full' };

  return (
    <View style={styles.container}>
      <View style={styles.searchBar}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.input}
          placeholder="Search bins or items..."
          placeholderTextColor="#9CA3AF"
          value={query}
          onChangeText={(q) => { setQuery(q); search(q); }}
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>

      {loading && <ActivityIndicator style={{ marginTop: 40 }} color="#2563EB" />}

      {!loading && searched && results.length === 0 && (
        <View style={styles.empty}>
          <Text style={{ fontSize: 48 }}>🔍</Text>
          <Text style={styles.emptyTitle}>No results for "{query}"</Text>
          <Text style={styles.emptySubtitle}>Try searching for an item name, bin name, or description</Text>
        </View>
      )}

      {!loading && !searched && (
        <View style={styles.empty}>
          <Text style={{ fontSize: 48 }}>📦</Text>
          <Text style={styles.emptyTitle}>Find anything</Text>
          <Text style={styles.emptySubtitle}>Search across all bin names, descriptions, and item contents</Text>
        </View>
      )}

      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        renderItem={({ item }) => {
          const matchingItems = item.bin_items?.filter((i) =>
            i.name.toLowerCase().includes(query.toLowerCase())
          ) ?? [];
          return (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('BinDetail', { binId: item.id })}
              activeOpacity={0.8}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>{item.name}</Text>
                <View style={[styles.tag, { backgroundColor: FILL_COLORS[item.fill_level] }]}>
                  <Text style={styles.tagText}>{FILL_LABELS[item.fill_level]}</Text>
                </View>
              </View>
              {item.location && <Text style={styles.location}>📍 {item.location.name}</Text>}
              {matchingItems.length > 0 && (
                <Text style={styles.matchHint}>
                  Contains: {matchingItems.map((i) => i.name).join(', ')}
                </Text>
              )}
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    margin: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB',
    paddingHorizontal: 12, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 4, shadowOffset: { width: 0, height: 2 },
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  input: { flex: 1, fontSize: 16, paddingVertical: 14, color: '#1F2937' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, marginTop: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#1F2937', marginTop: 12, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: '#6B7280', textAlign: 'center', marginTop: 8, lineHeight: 20 },
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 16,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1F2937', flex: 1, marginRight: 8 },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600', color: '#374151' },
  location: { fontSize: 12, color: '#6B7280', marginBottom: 6 },
  matchHint: { fontSize: 12, color: '#2563EB', fontWeight: '500', marginTop: 4 },
});
