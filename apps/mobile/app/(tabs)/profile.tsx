import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../src/lib/api';
import { formatBytes } from '../../src/lib/media';
import { usePlayer } from '../../src/stores/player';
import { EmptyState } from '../../src/components/EmptyState';
import { colors, radii, spacing, typography } from '../../src/theme/tokens';

export default function Profile() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['me'], queryFn: api.me });

  async function logout() {
    await api.logout(); // clears secure-store tokens
    usePlayer.getState().clear();
    qc.clear();
    router.replace('/(auth)/login');
  }

  if (isLoading) return <EmptyState title="Loading" body="Fetching your profile..." />;
  if (error || !data) {
    return (
      <View style={{ flex: 1 }}>
        <EmptyState title="Could not load profile" body={error instanceof Error ? error.message : 'Please sign in again.'} />
        <Pressable onPress={logout} style={[styles.btn, { margin: spacing.lg }]}><Text style={styles.btnText}>Back to login</Text></Pressable>
      </View>
    );
  }
  const storage = data.storage;
  return (
    <View style={styles.root}>
      <Text style={typography.title}>{data.displayName}</Text>
      <Text style={[typography.caption, { marginBottom: spacing.lg }]}>{data.email}</Text>
      {storage ? (
        <Text style={[typography.body, { marginBottom: spacing.lg }]}>
          Storage used: {formatBytes(storage.usedBytes)}
          {Number(storage.quotaBytes) > 0 ? ` of ${formatBytes(storage.quotaBytes)}` : ''}
        </Text>
      ) : null}
      <Pressable accessibilityRole="button" onPress={logout} style={styles.btn}><Text style={styles.btnText}>Sign out</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  btn: { backgroundColor: colors.elevated, borderRadius: radii.pill, padding: spacing.md, alignItems: 'center' },
  btnText: { color: colors.text, fontWeight: '600' },
});
