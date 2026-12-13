import { useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { SongDto } from '@resonate/shared';
import { EmptyState } from '../../src/components/EmptyState';
import { fetchRecentSongs, songToTrack } from '../../src/lib/media';
import { usePlayer } from '../../src/stores/player';
import { colors, radii, spacing, typography } from '../../src/theme/tokens';

export default function Home() {
  const setQueue = usePlayer((s) => s.setQueue);
  const { data = [], isLoading, error } = useQuery({ queryKey: ['history', 'recent-songs'], queryFn: fetchRecentSongs });

  const play = useCallback((index: number) => setQueue(data.map(songToTrack), index), [data, setQueue]);

  return (
    <View style={styles.root}>
      <Text style={styles.heading}>Recently played</Text>
      {isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ margin: spacing.lg }} />
      ) : error ? (
        <Text style={[typography.caption, styles.pad]}>{error instanceof Error ? error.message : 'Could not load history.'}</Text>
      ) : data.length === 0 ? (
        <EmptyState title="Nothing played yet" body="Songs you play will show up here. Head to your Library to start listening." />
      ) : (
        <FlatList
          horizontal
          data={data}
          keyExtractor={(s: SongDto) => s.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing.md, gap: spacing.sm }}
          renderItem={({ item, index }) => (
            <Pressable accessibilityRole="button" onPress={() => play(index)} style={styles.card}>
              <View style={styles.art}><Text style={styles.artText}>{item.title.slice(0, 1).toUpperCase()}</Text></View>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={typography.caption} numberOfLines={1}>{item.artist?.name ?? 'Unknown artist'}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: spacing.md },
  heading: { ...typography.heading, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  pad: { paddingHorizontal: spacing.md },
  card: { width: 140 },
  art: { width: 140, height: 140, borderRadius: radii.md, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  artText: { ...typography.title, color: colors.primary },
  cardTitle: { ...typography.body, fontWeight: '600' },
});
