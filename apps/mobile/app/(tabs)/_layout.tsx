import { Tabs } from 'expo-router';
import { BottomTabBar } from '@react-navigation/bottom-tabs';
import { Text, View } from 'react-native';
import { MiniPlayer } from '../../src/components/MiniPlayer';
import { colors } from '../../src/theme/tokens';

const icon = (glyph: string) => ({ color }: { color: string }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs
      // MiniPlayer renders above the tab bar only when a track is loaded (it returns null otherwise).
      tabBar={(props) => {
        return (
          <View style={{ backgroundColor: colors.surface }}>
            <MiniPlayer />
            <BottomTabBar {...props} />
          </View>
        );
      }}
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('⌂') }} />
      <Tabs.Screen name="search" options={{ title: 'Search', tabBarIcon: icon('⌕') }} />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: icon('≣') }} />
      <Tabs.Screen name="videos" options={{ title: 'Videos', tabBarIcon: icon('▶') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('●') }} />
    </Tabs>
  );
}
