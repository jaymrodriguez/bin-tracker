import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  Image, RefreshControl, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CompositeScreenProps } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { RootStackParamList, TabParamList } from '../navigation';
import { supabase } from '../lib/supabase';
import { Bin } from '../types';
import { useAuth } from '../lib/AuthContext';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Home'>,
  NativeStackScreenProps<RootStackParamList>
>;

const FILL_COLORS: Record<string, string> = {
  empty: '#D1FAE5',
  partial: '#FEF3C7',
  full: '#DBEAFE',
};

const FILL_LABELS: Record<string, string> = {
  empty: 'Empty',
  partial: 'Partial',
  full: 'Full',
};

function BinCard({ bin, onPress }: { bin: Bin; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      {bin.image_url ? (
        <Image source={{ uri: bin.image_url }} style={styles.cardImage} />
      ) : (
        <View style={styles.cardImagePlaceholder}>
          <Text style={{ fontSize: 32 }}>📦</Text>
        </View>
      )}
      <View style={styles.cardContent}>
        <Text style={styles.cardTitle} numberOfLines={1}>{bin.name}</Text>
        {bin.location && <Text style={styles.cardLocation}>📍 {bin.location.name}</Text>}
        <View style={styles.cardTags}>
          <View style={[styles.tag, { backgroundColor: FILL_COLORS[bin.fill_level] }]}>
            <Text style={styles.tagText}>{FILL_LABELS[bin.fill_level]}</Text>
          </View>
          {bin.is_heavy && (
            <View style={[styles.tag, { backgroundColor: '#FEE2E2' }]}>
              <Text style={styles.tagText}>Heavy</Text>
            </View>
          )}
        </View>
        {bin.description ? (
          <Text style={styles.cardDesc} numberOfLines={2}>{bin.description}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function HomeScreen({ navigation }: Props) {
  const { signOut } = useAuth();
  const [bins, setBins] = useState<Bin[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchBins = async () => {
    const { data, error } = await supabase
      .from('bins')
      .select('*, location:locations(id, name), bin_items(id, name, quantity)')
      .order('updated_at', { ascending: false });
    if (!error && data) setBins(data as Bin[]);
    setLoading(false);
    setRefreshing(false);
  };

  useFocusEffect(useCallback(() => { fetchBins(); }, []));

  React.useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={signOut} style={{ marginRight: 8 }}>
          <Text style={{ color: '#fff', fontSize: 14 }}>Sign out</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, signOut]);

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View>;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={bins}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <BinCard
            bin={item}
            onPress={() => navigation.navigate('BinDetail', { binId: item.id })}
          />
        )}
        contentContainerStyle={bins.length === 0 ? styles.emptyContainer : styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchBins(); }} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ fontSize: 64 }}>📦</Text>
            <Text style={styles.emptyTitle}>No bins yet</Text>
            <Text style={styles.emptySubtitle}>Tap the + button to add your first bin</Text>
          </View>
        }
      />
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('CreateBin', {})}
        activeOpacity={0.8}
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: 16, gap: 12 },
  emptyContainer: { flex: 1 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 120 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#1F2937', marginTop: 16 },
  emptySubtitle: { fontSize: 14, color: '#6B7280', marginTop: 8, textAlign: 'center' },
  card: {
    backgroundColor: '#fff', borderRadius: 12,
    flexDirection: 'row', overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardImage: { width: 90, height: 90 },
  cardImagePlaceholder: {
    width: 90, height: 90, backgroundColor: '#F3F4F6',
    justifyContent: 'center', alignItems: 'center',
  },
  cardContent: { flex: 1, padding: 12 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1F2937', marginBottom: 2 },
  cardLocation: { fontSize: 12, color: '#6B7280', marginBottom: 6 },
  cardTags: { flexDirection: 'row', gap: 6, marginBottom: 4 },
  tag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '600', color: '#374151' },
  cardDesc: { fontSize: 12, color: '#6B7280', lineHeight: 16 },
  fab: {
    position: 'absolute', bottom: 24, right: 24,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#2563EB', justifyContent: 'center', alignItems: 'center',
    shadowColor: '#2563EB', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  fabText: { color: '#fff', fontSize: 28, lineHeight: 32 },
});
