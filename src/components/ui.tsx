import React, { useEffect, useState } from 'react';
import {
  FlatList,
  KeyboardTypeOptions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

export const colors = {
  primary: '#2563EB',
  danger: '#DC2626',
  text: '#111827',
  muted: '#6B7280',
  border: '#E5E7EB',
  bg: '#F9FAFB',
  card: '#FFFFFF',
  warnBg: '#FEF3C7',
  warnText: '#92400E',
  errorBg: '#FEE2E2',
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : colors.card;
  const fg = variant === 'secondary' ? colors.primary : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant === 'secondary' && styles.buttonSecondary,
        style,
      ]}
    >
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoFocus,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        keyboardType={keyboardType}
        autoFocus={autoFocus}
        // Single-line fields close the keyboard on Return.
        returnKeyType={multiline ? 'default' : 'done'}
        submitBehavior={multiline ? 'newline' : 'blurAndSubmit'}
        style={[styles.input, multiline && { minHeight: 80, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.segmented}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              style={[styles.segment, selected && styles.segmentSelected]}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export type Option = { id: string; label: string; indent?: number };

// A field that opens a full-screen list to pick one option.
export function PickerField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose…',
}: {
  label: string;
  value: string | null;
  options: Option[];
  onChange: (id: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.input} onPress={() => setOpen(true)}>
        <Text style={{ color: current ? colors.text : colors.muted }}>{current?.label ?? placeholder}</Text>
      </Pressable>
      <PickerModal
        visible={open}
        title={label}
        options={options}
        onPick={(id) => {
          setOpen(false);
          onChange(id);
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

export function PickerModal({
  visible,
  title,
  options,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: Option[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{title}</Text>
          <Pressable onPress={onClose}>
            <Text style={styles.link}>Cancel</Text>
          </Pressable>
        </View>
        <FlatList
          data={options}
          keyExtractor={(o) => o.id}
          ListEmptyComponent={<Empty text="Nothing to choose from yet." />}
          renderItem={({ item }) => (
            <Pressable style={[styles.row, { paddingLeft: 16 + (item.indent ?? 0) * 20 }]} onPress={() => onPick(item.id)}>
              <Text style={styles.rowTitle}>{item.label}</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

// Cross-platform text prompt (Alert.prompt is iOS-only).
export function PromptModal({
  visible,
  title,
  initialValue = '',
  placeholder,
  confirmLabel = 'Save',
  keyboardType,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  title: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  keyboardType?: KeyboardTypeOptions;
  onSubmit: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  useEffect(() => {
    if (visible) setValue(initialValue);
  }, [visible, initialValue]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.promptBackdrop}>
        <View style={styles.promptCard}>
          <Text style={styles.modalTitle}>{title}</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            autoFocus
            autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
            keyboardType={keyboardType}
            style={[styles.input, { marginVertical: 12 }]}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              title={confirmLabel}
              disabled={!value.trim()}
              onPress={() => onSubmit(value.trim())}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// The app draws its own header on pushed and sheet screens instead of using the native
// one: on iOS the native header's buttons stopped responding after a screen was opened
// a second time. `sheet` screens sit below the status bar already, so skip the top inset.
export function ScreenHeader({
  title,
  left,
  right,
  sheet,
}: {
  title: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  sheet?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: sheet ? 0 : insets.top,
        backgroundColor: colors.card,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      }}
    >
      <View style={{ height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
        <View style={{ width: 96, alignItems: 'flex-start' }}>{left}</View>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: colors.text }}>
          {title}
        </Text>
        <View style={{ width: 96, alignItems: 'flex-end' }}>{right}</View>
      </View>
    </View>
  );
}

export function Row({
  title,
  subtitle,
  onPress,
  left,
  right,
  indent = 0,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  left?: React.ReactNode;
  right?: React.ReactNode;
  indent?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { paddingLeft: 16 + indent * 20 }, pressed && onPress && { opacity: 0.6 }]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function SectionHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {right}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

export function LinkText({ title, onPress, danger }: { title: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={8}>
      <Text style={[styles.link, danger && { color: colors.danger }]}>{title}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 4 },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center' },
  buttonSecondary: { borderWidth: 1, borderColor: colors.primary },
  buttonText: { fontWeight: '600', fontSize: 16 },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' },
  segment: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: colors.card },
  segmentSelected: { backgroundColor: colors.primary },
  segmentText: { color: colors.text, fontSize: 14 },
  segmentTextSelected: { color: '#fff', fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 16,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 12,
  },
  rowTitle: { fontSize: 16, color: colors.text },
  rowSubtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  empty: { color: colors.muted, textAlign: 'center', padding: 24 },
  link: { color: colors.primary, fontSize: 16, fontWeight: '500' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  promptBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  promptCard: { backgroundColor: colors.card, borderRadius: 14, padding: 20 },
});
