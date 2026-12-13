import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../theme/tokens';
import { formatDuration } from '../lib/media';

export const SONG_ROW_HEIGHT = 64;

interface Props {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  durationMs: number;
  isFavorite?: boolean;
  onPress: (index: number) => void;
  onToggleFavorite?: (id: string, next: boolean) => void;
}

function SongRowImpl({ id, index, title, subtitle, durationMs, isFavorite, onPress, onToggleFavorite }: Props) {
  return (
    <Pressable accessibilityRole="button" onPress={() => onPress(index)} style={styles.row}>
      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={typography.caption} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Text style={typography.caption}>{formatDuration(durationMs)}</Text>
      {onToggleFavorite ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          hitSlop={8}
          onPress={() => onToggleFavorite(id, !isFavorite)}
          style={styles.fav}
        >
          <Text style={{ color: isFavorite ? colors.primary : colors.muted, fontSize: 18 }}>{isFavorite ? '♥' : '♡'}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export const SongRow = memo(SongRowImpl);

const styles = StyleSheet.create({
  row: { height: SONG_ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  meta: { flex: 1 },
  title: { ...typography.body, fontWeight: '600' },
  fav: { paddingLeft: spacing.sm },
});
