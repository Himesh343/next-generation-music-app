import { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={[styles.input, error ? { borderColor: colors.danger } : null]} {...props} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>Resonate</Text>
        <Text style={[typography.title, { marginBottom: spacing.lg }]}>{title}</Text>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function PrimaryButton({ label, onPress, loading }: { label: string; onPress: () => void; loading?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={loading} style={[styles.btn, loading && { opacity: 0.6 }]}>
      {loading ? <ActivityIndicator color={colors.text} /> : <Text style={styles.btnText}>{label}</Text>}
    </Pressable>
  );
}

export const formError = (msg?: string) => (msg ? <Text style={[styles.error, { marginBottom: spacing.md }]}>{msg}</Text> : null);

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  brand: { color: colors.primary, fontSize: 16, fontWeight: '700', letterSpacing: 2, marginBottom: spacing.sm, textTransform: 'uppercase' },
  label: { ...typography.caption, marginBottom: spacing.xs },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: radii.md, padding: spacing.md, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  error: { color: colors.danger, fontSize: 13, marginTop: spacing.xs },
  btn: { backgroundColor: colors.primary, borderRadius: radii.pill, padding: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  btnText: { color: colors.text, fontWeight: '700', fontSize: 16 },
});
