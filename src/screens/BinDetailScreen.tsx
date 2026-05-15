import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Image, TouchableOpacity,
  Alert, ActivityIndicator, Modal, Share,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import { RootStackParamList } from '../navigation';
import { supabase } from '../lib/supabase';
import { Bin } from '../types';
import { useAuth } from '../lib/AuthContext';

type Props = NativeStackScreenProps<RootStackParamList, 'BinDetail'>;

const FILL_COLORS: Record<string, string> = { empty: '#D1FAE5', partial: '#FEF3C7', full: '#DBEAFE' };
const FILL_LABELS: Record<string, string> = { empty: 'Empty', partial: 'Partial', full: 'Full' };

export default function BinDetailScreen({ route, navigation }: Props) {
  const { binId } = route.params;
  const { user } = useAuth();
  const [bin, setBin] = useState<Bin | null>(null);
  const [loading, setLoading] = useState(true);
  const [showQR, setShowQR] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchBin = async () => {
    const { data, error } = await supabase
      .from('bins')
      .select('*, location:locations(id, name), bin_items(id, name, quantity)')
      .eq('id', binId)
      .single();
    if (!error && data) setBin(data as Bin);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { fetchBin(); }, [binId]));

  React.useLayoutEffect(() => {
    if (!bin || bin.created_by !== user?.id) return;
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={() => navigation.navigate('EditBin', { binId })} style={{ marginRight: 8 }}>
          <Text style={{ color: '#fff', fontSize: 14 }}>Edit</Text>
        </TouchableOpacity>
      ),
    });
  }, [bin, navigation, binId, user]);

  const handleDelete = () => {
    Alert.alert('Delete Bin', 'This cannot be undone. Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          setDeleting(true);
          await supabase.from('bins').delete().eq('id', binId);
          navigation.goBack();
        },
      },
    ]);
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View>;
  if (!bin) return <View style={styles.center}><Text>Bin not found.</Text></View>;

  const qrValue = `bintracker://bin/${bin.id}`;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {bin.image_url ? (
        <Image source={{ uri: bin.image_url }} style={styles.image} />
      ) : (
        <View style={styles.imagePlaceholder}><Text style={{ fontSize: 64 }}>📦</Text></View>
      )}

      <View style={styles.section}>
        <Text style={styles.name}>{bin.name}</Text>
        {bin.location && <Text style={styles.location}>📍 {bin.location.name}</Text>}

        <View style={styles.tags}>
          <View style={[styles.tag, { backgroundColor: FILL_COLORS[bin.fill_level] }]}>
            <Text style={styles.tagText}>{FILL_LABELS[bin.fill_level]}</Text>
          </View>
          {bin.is_heavy && (
            <View style={[styles.tag, { backgroundColor: '#FEE2E2' }]}>
              <Text style={styles.tagText}>⚠️ Heavy</Text>
            </View>
          )}
        </View>

        {bin.description ? (
          <Text style={styles.description}>{bin.description}</Text>
        ) : null}
      </View>

      {bin.bin_items && bin.bin_items.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contents</Text>
          {bin.bin_items.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemName}>{item.name}</Text>
              {item.quantity > 1 && <Text style={styles.itemQty}>×{item.quantity}</Text>}
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <TouchableOpacity style={styles.qrButton} onPress={() => setShowQR(true)} activeOpacity={0.8}>
          <Text style={styles.qrButtonText}>📷  Show QR Code</Text>
        </TouchableOpacity>
      </View>

      {bin.created_by === user?.id && (
        <View style={styles.section}>
          <TouchableOpacity style={styles.deleteButton} onPress={handleDelete} disabled={deleting}>
            {deleting ? <ActivityIndicator color="#DC2626" /> : <Text style={styles.deleteText}>Delete Bin</Text>}
          </TouchableOpacity>
        </View>
      )}

      <Modal visible={showQR} transparent animationType="fade">
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowQR(false)} activeOpacity={1}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{bin.name}</Text>
            <Text style={styles.modalSubtitle}>Scan to open this bin</Text>
            <View style={styles.qrContainer}>
              <QRCode value={qrValue} size={220} />
            </View>
            <Text style={styles.modalHint}>Tap anywhere to close</Text>
          </View>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  image: { width: '100%', height: 220 },
  imagePlaceholder: { width: '100%', height: 220, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' },
  section: { backgroundColor: '#fff', marginTop: 12, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#F3F4F6' },
  name: { fontSize: 24, fontWeight: '800', color: '#1F2937', marginBottom: 4 },
  location: { fontSize: 14, color: '#6B7280', marginBottom: 12 },
  tags: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tag: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  tagText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  description: { fontSize: 15, color: '#4B5563', lineHeight: 22 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#1F2937', marginBottom: 12 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderColor: '#F9FAFB' },
  itemName: { fontSize: 15, color: '#374151' },
  itemQty: { fontSize: 15, color: '#6B7280', fontWeight: '600' },
  qrButton: { backgroundColor: '#2563EB', borderRadius: 10, padding: 14, alignItems: 'center' },
  qrButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  deleteButton: { borderWidth: 1, borderColor: '#DC2626', borderRadius: 10, padding: 14, alignItems: 'center' },
  deleteText: { color: '#DC2626', fontSize: 16, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center' },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 32, alignItems: 'center', margin: 24 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#1F2937', marginBottom: 4 },
  modalSubtitle: { fontSize: 14, color: '#6B7280', marginBottom: 24 },
  qrContainer: { padding: 16, backgroundColor: '#fff', borderRadius: 12 },
  modalHint: { marginTop: 20, fontSize: 12, color: '#9CA3AF' },
});
