import { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { EmptyState } from '../../src/components/EmptyState';
import { useDebouncedValue } from '../../src/hooks/useDebouncedValue';
import { colors, radii, spacing } from '../../src/theme/tokens';

export default function Search() {
  const [text, setText] = useState('');
  const query = useDebouncedValue(text.trim(), 300);
  // Results will come from the search endpoint once it is wired; no fake data in the meantime.
  const results: unknown[] = [];

  return (
    <View style={styles.root}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Search songs, artists, videos"
        placeholderTextColor={colors.muted}
        style={styles.input}
        autoCapitalize="none"
        returnKeyType="search"
      />
      <FlatList
        data={results}
        keyExtractor={(_, i) => String(i)}
        renderItem={() => null}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState
            title={query ? `No results for "${query}"` : 'Search your library'}
            body={query ? 'Search is not connected yet.' : 'Find tracks, artists and videos you have added.'}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  input: { backgroundColor: colors.surface, color: colors.text, margin: spacing.md, padding: spacing.md, borderRadius: radii.md, fontSize: 16 },
});
