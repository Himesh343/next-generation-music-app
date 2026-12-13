/** Success envelope returned by every API endpoint. */
export interface ApiResponse<T> {
  data: T;
  meta?: PageMeta;
}

/** Cursor pagination metadata. */
export interface PageMeta {
  nextCursor: string | null;
  limit: number;
}

/** Error envelope returned by every failing API endpoint. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export const API_PREFIX = '/api/v1';
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;
