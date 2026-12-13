import type { ApiErrorBody, ApiResponse, AuthResult, AuthTokens, UserDto } from '@resonate/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const REFRESH_KEY = 'resonate.refreshToken';

// Access token lives in memory only.
let accessToken: string | null = null;
// TODO: move the refresh token to an httpOnly, SameSite cookie set by the API; localStorage is XSS-exposed.
export const tokenStore = {
  getAccess: () => accessToken,
  getRefresh: (): string | null => (typeof window === 'undefined' ? null : window.localStorage.getItem(REFRESH_KEY)),
  set(tokens: AuthTokens) {
    accessToken = tokens.accessToken;
    if (typeof window !== 'undefined') window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  },
  clear() {
    accessToken = null;
    if (typeof window !== 'undefined') window.localStorage.removeItem(REFRESH_KEY);
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        tokenStore.clear();
        return false;
      }
      const body = (await res.json()) as ApiResponse<{ tokens: AuthTokens } | AuthTokens>;
      const d = body.data;
      tokenStore.set('tokens' in d ? d.tokens : d);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await apiEnvelope<T>(path, opts)).data;
}

export interface Envelope<T> {
  data: T;
  meta?: { nextCursor?: string | null; limit?: number };
}

export async function apiEnvelope<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<Envelope<T>> {
  const { method = 'GET', body, auth = true } = opts;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Please try again.');
  }

  if (res.status === 401 && auth && !retried && (await refreshTokens())) {
    return apiEnvelope<T>(path, opts, true);
  }

  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return (json ?? { data: undefined }) as Envelope<T>;
}

export const authApi = {
  async register(input: { email: string; password: string; displayName: string }): Promise<AuthResult> {
    const r = await apiRequest<AuthResult>('/auth/register', { method: 'POST', body: input, auth: false });
    tokenStore.set(r.tokens);
    return r;
  },
  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const r = await apiRequest<AuthResult>('/auth/login', { method: 'POST', body: input, auth: false });
    tokenStore.set(r.tokens);
    return r;
  },
  me: () => apiRequest<UserDto>('/users/me'),
  logout: () => tokenStore.clear(),
};
