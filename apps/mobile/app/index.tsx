import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { getAccessToken } from '../src/lib/api';
import { colors } from '../src/theme/tokens';

export default function Index() {
  const [state, setState] = useState<'loading' | 'in' | 'out'>('loading');
  useEffect(() => {
    getAccessToken().then((t) => setState(t ? 'in' : 'out')).catch(() => setState('out'));
  }, []);
  if (state === 'loading') {
    return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>;
  }
  return <Redirect href={state === 'in' ? '/(tabs)' : '/(auth)/login'} />;
}
