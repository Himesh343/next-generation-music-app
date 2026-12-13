import * as SecureStore from 'expo-secure-store';
import type { AuthTokens } from '@resonate/shared';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const ACCESS_KEY = 'resonate.accessToken';
const REFRESH_KEY = 'resonate.refreshToken';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  storage?: { usedBytes: string; quotaBytes: string; audioCount?: number; videoCount?: number };
  [key: string]: unknown;
}
export interface AuthResult {
  user: User;
  tokens: AuthTokens;
}

export async function saveTokens(t: Pick<AuthTokens, 'accessToken' | 'refreshToken'>) {
  await SecureStore.setItemAsync(ACCESS_KEY, t.accessToken);
  await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
}
export async function clearTokens() {
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}
export const getAccessToken = () => SecureStore.getItemAsync(ACCESS_KEY);
export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH_KEY);

async function parse<T>(res: Response, whole = false): Promise<T> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok || body?.error) {
    const e = body?.error ?? {};
    throw new ApiError(e.message ?? `Request failed (${res.status})`, res.status, e.code);
  }
  return (whole ? body : body?.data) as T;
}

async function raw(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as object) } });
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return false;
      const res = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null);
      if (!res.ok) {
        await clearTokens();
        return false;
      }
      const body = await res.json();
      const tokens = (body?.data?.tokens ?? body?.data) as AuthTokens | undefined;
      if (!tokens?.accessToken) return false;
      await saveTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken ?? refreshToken });
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  let res = await raw(path, init, auth ? await getAccessToken() : null);
  if (res.status === 401 && auth && (await refresh())) {
    res = await raw(path, init, await getAccessToken());
  }
  return parse<T>(res);
}

/** Like request(), but returns the whole `{ data, meta }` envelope (for cursor pagination). */
export async function requestEnvelope<T, M = unknown>(path: string, init: RequestInit = {}): Promise<{ data: T; meta?: M }> {
  let res = await raw(path, init, await getAccessToken());
  if (res.status === 401 && (await refresh())) res = await raw(path, init, await getAccessToken());
  return parse<{ data: T; meta?: M }>(res, true);
}

export const api = {
  async register(input: { email: string; password: string; displayName: string }) {
    const r = await request<AuthResult>('/auth/register', { method: 'POST', body: JSON.stringify(input) }, false);
    if (r?.tokens) await saveTokens(r.tokens);
    return r;
  },
  async login(input: { email: string; password: string }) {
    const r = await request<AuthResult>('/auth/login', { method: 'POST', body: JSON.stringify(input) }, false);
    await saveTokens(r.tokens);
    return r;
  },
  me: () => request<User>('/users/me'),
  logout: clearTokens,
};
