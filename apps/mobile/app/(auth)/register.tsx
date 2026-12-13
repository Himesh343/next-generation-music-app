import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { Text } from 'react-native';
import { registerSchema } from '@resonate/shared';
import { api } from '../../src/lib/api';
import { AuthLayout, Field, PrimaryButton, formError } from '../../src/components/AuthForm';
import { colors, spacing } from '../../src/theme/tokens';

export default function Register() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string>();
  const [loading, setLoading] = useState(false);

  async function submit() {
    setServerError(undefined);
    const parsed = registerSchema.safeParse({ email, password, displayName });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      return setErrors(next);
    }
    setErrors({});
    setLoading(true);
    try {
      await api.register(parsed.data);
      router.replace('/(tabs)');
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Create your account">
      <Field label="Display name" value={displayName} onChangeText={setDisplayName} error={errors.displayName} />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" error={errors.email} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" error={errors.password} />
      {formError(serverError)}
      <PrimaryButton label="Sign up" onPress={submit} loading={loading} />
      <Link href="/(auth)/login" style={{ color: colors.secondary, marginTop: spacing.lg, textAlign: 'center' }}>
        <Text>Already have an account? Log in</Text>
      </Link>
    </AuthLayout>
  );
}
