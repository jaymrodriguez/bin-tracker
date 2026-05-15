import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Image, Switch,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';
import { RootStackParamList } from '../navigation';
import { supabase } from '../lib/supabase';
import { Location, Bin, FillLevel, BinItem } from '../types';
import { useAuth } from '../lib/AuthContext';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateBin' | 'EditBin'>;

const FILL_OPTIONS: { value: FillLevel; label: string }[] = [
  { value: 'empty', label: 'Empty' },
  { value: 'partial', label: 'Partial' },
  { value: 'full', label: 'Full' },
];

export default function CreateEditBinScreen({ route, navigation }: Props) {
  const isEdit = route.name === 'EditBin';
  const binId = isEdit ? (route.params as { binId: string }).binId : undefined;
  const defaultLocationId = !isEdit ? (route.params as { locationId?: string }).locationId : undefined;
  const { user } = useAuth();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fillLevel, setFillLevel] = useState<FillLevel>('empty');
  const [isHeavy, setIsHeavy] = useState(false);
  const [locationId, setLocationId] = useState<string | null>(defaultLocationId ?? null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [items, setItems] = useState<{ name: string; quantity: string }[]>([{ name: '', quantity: '1' }]);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(isEdit);

  useEffect(() => {
    supabase.from('locations').select('*').order('name').then(({ data }) => {
      if (data) setLocations(data as Location[]);
    });

    if (isEdit && binId) {
      supabase
        .from('bins')
        .select('*, bin_items(id, name, quantity)')
        .eq('id', binId)
        .single()
        .then(({ data }) => {
          if (data) {
            const bin = data as Bin & { bin_items: BinItem[] };
            setName(bin.name);
            setDescription(bin.description ?? '');
            setFillLevel(bin.fill_level);
            setIsHeavy(bin.is_heavy);
            setLocationId(bin.location_id);
            setExistingImageUrl(bin.image_url);
            if (bin.bin_items?.length > 0) {
              setItems(bin.bin_items.map((i) => ({ name: i.name, quantity: String(i.quantity) })));
            }
          }
          setInitialLoading(false);
        });
    }
  }, []);

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  };

  const uploadImage = async (uri: string): Promise<string | null> => {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      const reader = new FileReader();
      return new Promise((resolve) => {
        reader.onload = async () => {
          const base64 = (reader.result as string).split(',')[1];
          const fileName = `${user!.id}/${Date.now()}.jpg`;
          const { data, error } = await supabase.storage
            .from('bin-images')
            .upload(fileName, decode(base64), { contentType: 'image/jpeg' });
          if (error) { resolve(null); return; }
          const { data: { publicUrl } } = supabase.storage.from('bin-images').getPublicUrl(data.path);
          resolve(publicUrl);
        };
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Error', 'Bin name is required.');
      return;
    }
    setLoading(true);

    let imageUrl = existingImageUrl;
    if (imageUri) {
      imageUrl = await uploadImage(imageUri);
    }

    const binData = {
      name: name.trim(),
      description: description.trim() || null,
      fill_level: fillLevel,
      is_heavy: isHeavy,
      location_id: locationId,
      image_url: imageUrl,
      created_by: user!.id,
    };

    let savedBinId = binId;

    if (isEdit && binId) {
      const { error } = await supabase.from('bins').update(binData).eq('id', binId);
      if (error) { Alert.alert('Error', error.message); setLoading(false); return; }
    } else {
      const { data, error } = await supabase.from('bins').insert(binData).select().single();
      if (error || !data) { Alert.alert('Error', error?.message ?? 'Failed to create bin.'); setLoading(false); return; }
      savedBinId = data.id;
    }

    // Sync items
    if (isEdit && binId) {
      await supabase.from('bin_items').delete().eq('bin_id', binId);
    }
    const validItems = items.filter((i) => i.name.trim());
    if (validItems.length > 0 && savedBinId) {
      await supabase.from('bin_items').insert(
        validItems.map((i) => ({
          bin_id: savedBinId,
          name: i.name.trim(),
          quantity: parseInt(i.quantity) || 1,
        }))
      );
    }

    setLoading(false);
    if (isEdit) {
      navigation.goBack();
    } else {
      navigation.replace('BinDetail', { binId: savedBinId! });
    }
  };

  const updateItem = (index: number, field: 'name' | 'quantity', value: string) => {
    setItems((prev) => prev.map((item, i) => i === index ? { ...item, [field]: value } : item));
  };

  const addItem = () => setItems((prev) => [...prev, { name: '', quantity: '1' }]);

  const removeItem = (index: number) => setItems((prev) => prev.filter((_, i) => i !== index));

  if (initialLoading) return <View style={styles.center}><ActivityIndicator size="large" color="#2563EB" /></View>;

  const displayImage = imageUri ?? existingImageUrl;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {/* Image */}
      <TouchableOpacity style={styles.imagePicker} onPress={pickImage} activeOpacity={0.8}>
        {displayImage ? (
          <Image source={{ uri: displayImage }} style={styles.imagePreview} />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Text style={{ fontSize: 40 }}>📷</Text>
            <Text style={styles.imageHint}>Tap to add photo</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Basic info */}
      <View style={styles.section}>
        <Text style={styles.label}>Bin Name *</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Christmas Decorations" placeholderTextColor="#9CA3AF" />

        <Text style={styles.label}>Description</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={setDescription}
          placeholder="What's in here, any notes..."
          placeholderTextColor="#9CA3AF"
          multiline
          numberOfLines={3}
        />
      </View>

      {/* Fill level */}
      <View style={styles.section}>
        <Text style={styles.label}>Fill Level</Text>
        <View style={styles.segmented}>
          {FILL_OPTIONS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              style={[styles.segmentBtn, fillLevel === opt.value && styles.segmentBtnActive]}
              onPress={() => setFillLevel(opt.value)}
            >
              <Text style={[styles.segmentText, fillLevel === opt.value && styles.segmentTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Heavy toggle */}
      <View style={styles.section}>
        <View style={styles.row}>
          <View>
            <Text style={styles.label}>Heavy bin</Text>
            <Text style={styles.hint}>Warn others this bin is heavy</Text>
          </View>
          <Switch value={isHeavy} onValueChange={setIsHeavy} trackColor={{ true: '#2563EB' }} />
        </View>
      </View>

      {/* Location */}
      <View style={styles.section}>
        <Text style={styles.label}>Location</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
          <TouchableOpacity
            style={[styles.locationChip, !locationId && styles.locationChipActive]}
            onPress={() => setLocationId(null)}
          >
            <Text style={[styles.locationChipText, !locationId && styles.locationChipTextActive]}>None</Text>
          </TouchableOpacity>
          {locations.map((loc) => (
            <TouchableOpacity
              key={loc.id}
              style={[styles.locationChip, locationId === loc.id && styles.locationChipActive]}
              onPress={() => setLocationId(loc.id)}
            >
              <Text style={[styles.locationChipText, locationId === loc.id && styles.locationChipTextActive]}>
                {loc.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Items */}
      <View style={styles.section}>
        <Text style={styles.label}>Contents</Text>
        {items.map((item, index) => (
          <View key={index} style={styles.itemRow}>
            <TextInput
              style={[styles.input, styles.itemInput]}
              value={item.name}
              onChangeText={(v) => updateItem(index, 'name', v)}
              placeholder={`Item ${index + 1}`}
              placeholderTextColor="#9CA3AF"
            />
            <TextInput
              style={[styles.input, styles.qtyInput]}
              value={item.quantity}
              onChangeText={(v) => updateItem(index, 'quantity', v)}
              keyboardType="numeric"
              placeholder="1"
              placeholderTextColor="#9CA3AF"
            />
            {items.length > 1 && (
              <TouchableOpacity onPress={() => removeItem(index)} style={styles.removeBtn}>
                <Text style={{ color: '#DC2626', fontSize: 18 }}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
        <TouchableOpacity onPress={addItem} style={styles.addItemBtn}>
          <Text style={styles.addItemText}>+ Add item</Text>
        </TouchableOpacity>
      </View>

      {/* Save */}
      <View style={styles.section}>
        <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>{isEdit ? 'Save Changes' : 'Create Bin'}</Text>}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  content: { paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  imagePicker: { height: 180, backgroundColor: '#F3F4F6' },
  imagePreview: { width: '100%', height: '100%' },
  imagePlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
  imageHint: { fontSize: 13, color: '#6B7280' },
  section: { backgroundColor: '#fff', marginTop: 12, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#F3F4F6' },
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  hint: { fontSize: 12, color: '#9CA3AF' },
  input: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, padding: 12, fontSize: 15, color: '#1F2937', backgroundColor: '#fff' },
  textArea: { height: 80, textAlignVertical: 'top' },
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, overflow: 'hidden' },
  segmentBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: '#F9FAFB' },
  segmentBtnActive: { backgroundColor: '#2563EB' },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#6B7280' },
  segmentTextActive: { color: '#fff' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  locationChip: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8, backgroundColor: '#F9FAFB' },
  locationChipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  locationChipText: { fontSize: 14, color: '#4B5563', fontWeight: '600' },
  locationChipTextActive: { color: '#fff' },
  itemRow: { flexDirection: 'row', gap: 8, marginBottom: 8, alignItems: 'center' },
  itemInput: { flex: 1 },
  qtyInput: { width: 60, textAlign: 'center' },
  removeBtn: { padding: 8 },
  addItemBtn: { paddingVertical: 8 },
  addItemText: { color: '#2563EB', fontSize: 14, fontWeight: '600' },
  saveButton: { backgroundColor: '#2563EB', borderRadius: 10, padding: 16, alignItems: 'center' },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
