import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePlayer, selectCurrentTrack } from '../stores/player';
import { colors, radii, spacing, typography } from '../theme/tokens';

export function MiniPlayer() {
  const track = usePlayer(selectCurrentTrack);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  if (!track) return null;
  return (
    <View style={styles.bar}>
      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>{track.title}</Text>
        <Text style={typography.caption} numberOfLines={1}>{track.artist}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? 'Pause' : 'Play'} onPress={toggle} style={styles.btn}>
        <Text style={styles.btnText}>{isPlaying ? 'Pause' : 'Play'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={next} style={styles.btn}>
        <Text style={styles.btnText}>Next</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.elevated,
    marginHorizontal: spacing.sm, marginBottom: spacing.xs, padding: spacing.sm,
    borderRadius: radii.md, gap: spacing.sm,
  },
  meta: { flex: 1 },
  title: { ...typography.body, fontWeight: '600' },
  btn: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.primary },
  btnText: { color: colors.text, fontWeight: '600' },
});
