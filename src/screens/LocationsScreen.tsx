import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  Alert, TextInput, Modal, ActivityIndicator, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CompositeScreenProps } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, TabParamList } from '../navigation';
import { supabase } from '../lib/supabase';
import { Location } from '../types';
import { useAuth } from '../lib/AuthContext';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Locations'>,
  NativeStackScreenProps<RootStackParamList>
>;

interface LocationWithCount extends Location {
  bin_count: number;
}

export default function LocationsScreen({ navigation }: Props) {
  const { user } = useAuth();
  const [locations, setLocations] = useState<LocationWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [modalName, setModalName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchLocations = async () => {
    const { data: locs } = await supabase.from('locations').select('*').order('name');
    if (!locs) { setLoading(false); setRefreshing(false); return; }

    const { data: bins } = await supabase.from('bins').select('location_id').not('location_id', 'is', null);
    const countMap: Record<string, number> = {};
    (bins ?? []).forEach((b: any) => {
      countMap[b.location_id] = (countMap[b.location_id] ?? 0) + 1;
    });

    setLocations(locs.map((l: Location) => ({ ...l, bin_count: countMap[l.id] ?? 0 })));
    setLoading(false);
    setRefreshing(false);
  };

  useFocusEffect(useCallback(() => { fetchLocations(); }, []));

  const openCreate = () => { setEditingId(null); setModalName(''); setShowModal(true); };
  const openEdit = (loc: LocationWithCount) => { setEditingId(loc.id); setModalName(loc.name); setShowModal(true); };

  const handleSave = async () => {
    if (!modalName.trim()) { Alert.alert('Error', 'Location name is required.'); return; }
    setSaving(true);
    if (editingId) {
      await supabase.from('locations').update({ name: modalName.trim() }).eq('id', editingId);
    } else {
      await supabase.from('locations').insert({ name: modalName.trim(), created_by: user!.id });
    }
    setSaving(false);
    setShowModal(false);
    fetchLocations();
  };

  const handleDelete = (loc: LocationWithCount) => {
    const msg = loc.bin_count > 0
      ? `This will remove the location from ${loc.bin_count} bin${loc.bin_count > 1 ? 's' : ''}. Continue?`
      : 'Delete this location?';
    Alert.alert('Delete Location', msg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          await supabase.from('locations').delete().eq('id', loc.id);
          fetchLocations();
        },
      },
    ]);
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View>;

  return (
    <View style={styles.container}>
      <FlatList
        data={locations}
        keyExtractor={(item) => item.id}
        contentContainerStyle={locations.length === 0 ? styles.emptyContainer : styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchLocations(); }} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('Home')}
            onLongPress={() => {
              if (item.created_by === user?.id) openEdit(item);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardLeft}>
              <Text style={styles.cardIcon}>📍</Text>
              <View>
                <Text style={styles.cardName}>{item.name}</Text>
                <Text style={styles.cardCount}>
                  {item.bin_count} bin{item.bin_count !== 1 ? 's' : ''}
                </Text>
              </View>
            </View>
            {item.created_by === user?.id && (
              <View style={styles.cardActions}>
                <TouchableOpacity onPress={() => openEdit(item)} style={styles.actionBtn}>
                  <Text style={styles.editText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDelete(item)} style={styles.actionBtn}>
                  <Text style={styles.deleteText}>Delete</Text>
                </TouchableOpacity>
              </View>
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ fontSize: 64 }}>📍</Text>
            <Text style={styles.emptyTitle}>No locations yet</Text>
            <Text style={styles.emptySubtitle}>Add locations like "Garage", "Attic", or "Shelf A3" to organize your bins</Text>
          </View>
        }
      />

      <TouchableOpacity style={styles.fab} onPress={openCreate} activeOpacity={0.8}>
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal visible={showModal} transparent animationType="slide">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowModal(false)} activeOpacity={1}>
          <TouchableOpacity style={styles.modalCard} activeOpacity={1}>
            <Text style={styles.modalTitle}>{editingId ? 'Edit Location' : 'New Location'}</Text>
            <TextInput
              style={styles.modalInput}
              value={modalName}
              onChangeText={setModalName}
              placeholder="e.g. Garage, Attic, Shelf A3"
              placeholderTextColor="#9CA3AF"
              autoFocus
              onSubmitEditing={handleSave}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowModal(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save</Text>}
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: 16, gap: 10 },
  emptyContainer: { flex: 1 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 120, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#1F2937', marginTop: 16 },
  emptySubtitle: { fontSize: 14, color: '#6B7280', marginTop: 8, textAlign: 'center', lineHeight: 20 },
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 16,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardIcon: { fontSize: 28 },
  cardName: { fontSize: 16, fontWeight: '700', color: '#1F2937' },
  cardCount: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  cardActions: { flexDirection: 'row', gap: 12 },
  actionBtn: { padding: 4 },
  editText: { color: '#2563EB', fontSize: 14, fontWeight: '600' },
  deleteText: { color: '#DC2626', fontSize: 14, fontWeight: '600' },
  fab: {
    position: 'absolute', bottom: 24, right: 24,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#2563EB', justifyContent: 'center', alignItems: 'center',
    shadowColor: '#2563EB', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  fabText: { color: '#fff', fontSize: 28, lineHeight: 32 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#1F2937', marginBottom: 20 },
  modalInput: {
    borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10,
    padding: 14, fontSize: 16, color: '#1F2937', marginBottom: 20,
  },
  modalButtons: { flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, padding: 14, alignItems: 'center' },
  cancelText: { fontSize: 16, color: '#6B7280', fontWeight: '600' },
  saveBtn: { flex: 1, backgroundColor: '#2563EB', borderRadius: 10, padding: 14, alignItems: 'center' },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
