import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '../../src/components/EmptyState';
import { SongRow } from '../../src/components/SongRow';
import { useDebouncedValue } from '../../src/hooks/useDebouncedValue';
import { search, searchSongToTrack, type SearchSong } from '../../src/lib/media';
import { usePlayer } from '../../src/stores/player';
import { colors, radii, spacing, typography } from '../../src/theme/tokens';

type Item =
  | { kind: 'song'; key: string; song: SearchSong; index: number }
  | { kind: 'artist'; key: string; title: string }
  | { kind: 'album'; key: string; title: string; subtitle: string };

export default function Search() {
  const [text, setText] = useState('');
  const query = useDebouncedValue(text.trim(), 300);
  const setQueue = usePlayer((s) => s.setQueue);

  const { data, isFetching, error } = useQuery({
    queryKey: ['search', query],
    queryFn: () => search(query),
    enabled: query.length > 0,
    staleTime: 30_000,
  });

  const sections = useMemo(() => {
    if (!data || !query) return [];
    const out: { title: string; data: Item[] }[] = [];
    if (data.songs.length) out.push({ title: 'Songs', data: data.songs.map((song, index) => ({ kind: 'song', key: `s-${song.id}`, song, index })) });
    if (data.artists.length) out.push({ title: 'Artists', data: data.artists.map((a) => ({ kind: 'artist', key: `ar-${a.id}`, title: a.name })) });
    if (data.albums.length) out.push({ title: 'Albums', data: data.albums.map((a) => ({ kind: 'album', key: `al-${a.id}`, title: a.title, subtitle: a.artist ?? '' })) });
    return out;
  }, [data, query]);

  const playSong = useCallback(
    (index: number) => { if (data) setQueue(data.songs.map(searchSongToTrack), index); },
    [data, setQueue],
  );

  const renderItem = useCallback(
    ({ item }: { item: Item }) => {
      if (item.kind === 'song') {
        const s = item.song;
        return <SongRow id={s.id} index={item.index} title={s.title} subtitle={[s.artist, s.album].filter(Boolean).join(' · ') || 'Unknown artist'} durationMs={s.durationMs} onPress={playSong} />;
      }
      return (
        <View style={styles.row}>
          <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
          {item.kind === 'album' && item.subtitle ? <Text style={typography.caption}>{item.subtitle}</Text> : null}
        </View>
      );
    },
    [playSong],
  );

  return (
    <View style={styles.root}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Search songs, artists, albums"
        placeholderTextColor={colors.muted}
        style={styles.input}
        autoCapitalize="none"
        returnKeyType="search"
      />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => <Text style={styles.header}>{section.title}</Text>}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          isFetching ? (
            <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary} />
          ) : error ? (
            <EmptyState title="Search failed" body={error instanceof Error ? error.message : 'Please try again.'} />
          ) : (
            <EmptyState
              title={query ? `No results for "${query}"` : 'Search your library'}
              body={query ? 'Try a different spelling or a shorter query.' : 'Find songs, artists and albums you have added.'}
            />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  input: { backgroundColor: colors.surface, color: colors.text, margin: spacing.md, padding: spacing.md, borderRadius: radii.md, fontSize: 16 },
  header: { ...typography.heading, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm, backgroundColor: colors.bg },
  row: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rowTitle: { ...typography.body, fontWeight: '600' },
});
