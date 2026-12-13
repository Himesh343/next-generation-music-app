import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { SongDto } from '@resonate/shared';
import { EmptyState } from '../../src/components/EmptyState';
import { SongRow, SONG_ROW_HEIGHT } from '../../src/components/SongRow';
import { fetchSongsPage, setFavorite, songToTrack, type SongSort, type SongsPage } from '../../src/lib/media';
import { usePlayer } from '../../src/stores/player';
import { colors, radii, spacing } from '../../src/theme/tokens';

const SORTS: { key: SongSort; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'title', label: 'Title' },
  { key: 'played', label: 'Most played' },
];

export default function Library() {
  const [sort, setSort] = useState<SongSort>('recent');
  const qc = useQueryClient();
  const setQueue = usePlayer((s) => s.setQueue);
  const queryKey = useMemo(() => ['songs', sort] as const, [sort]);

  const q = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchSongsPage({ sort, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SongsPage) => last.nextCursor ?? undefined,
  });

  const songs = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);

  const fav = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) => setFavorite(id, next),
    onMutate: async ({ id, next }) => {
      await qc.cancelQueries({ queryKey: ['songs'] });
      const prev = qc.getQueriesData<InfiniteData<SongsPage>>({ queryKey: ['songs'] });
      qc.setQueriesData<InfiniteData<SongsPage>>({ queryKey: ['songs'] }, (old) =>
        old && {
          ...old,
          pages: old.pages.map((p) => ({ ...p, items: p.items.map((s) => (s.id === id ? { ...s, isFavorite: next } : s)) })),
        },
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['songs'] }),
  });

  const onPress = useCallback((index: number) => setQueue(songs.map(songToTrack), index), [songs, setQueue]);
  const onToggleFavorite = useCallback((id: string, next: boolean) => fav.mutate({ id, next }), [fav.mutate]);
  const onEndReached = useCallback(() => {
    if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
  }, [q.hasNextPage, q.isFetchingNextPage, q.fetchNextPage]);

  const renderItem = useCallback(
    ({ item, index }: { item: SongDto; index: number }) => (
      <SongRow
        id={item.id}
        index={index}
        title={item.title}
        subtitle={[item.artist?.name, item.album?.title].filter(Boolean).join(' · ') || 'Unknown artist'}
        durationMs={item.durationMs}
        isFavorite={item.isFavorite}
        onPress={onPress}
        onToggleFavorite={onToggleFavorite}
      />
    ),
    [onPress, onToggleFavorite],
  );

  return (
    <View style={styles.root}>
      <View style={styles.chips}>
        {SORTS.map((s) => (
          <Pressable key={s.key} accessibilityRole="button" onPress={() => setSort(s.key)} style={[styles.chip, sort === s.key && styles.chipActive]}>
            <Text style={styles.chipText}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      {q.isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      ) : q.isError ? (
        <View style={{ flex: 1 }}>
          <EmptyState title="Could not load your library" body={q.error instanceof Error ? q.error.message : 'Something went wrong.'} />
          <Pressable onPress={() => q.refetch()} style={[styles.chip, styles.retry]}><Text style={styles.chipText}>Retry</Text></Pressable>
        </View>
      ) : (
        <FlatList
          data={songs}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          getItemLayout={getItemLayout}
          initialNumToRender={20}
          windowSize={7}
          removeClippedSubviews
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => q.refetch()} tintColor={colors.primary} />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing.md }} color={colors.primary} /> : null}
          ListEmptyComponent={<EmptyState title="Your library is empty" body="Upload music from the web app and it will show up here." />}
        />
      )}
    </View>
  );
}

const keyExtractor = (s: SongDto) => s.id;
const getItemLayout = (_: ArrayLike<SongDto> | null | undefined, index: number) => ({
  length: SONG_ROW_HEIGHT,
  offset: SONG_ROW_HEIGHT * index,
  index,
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.primary },
  chipText: { color: colors.text, fontWeight: '600' },
  retry: { alignSelf: 'center', marginBottom: spacing.xl },
});
