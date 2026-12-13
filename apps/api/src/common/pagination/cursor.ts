import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@resonate/shared';
import { Paginated } from '../interceptors/envelope.interceptor';

export class PageQuery {
  @IsOptional() @IsString() @MaxLength(512) cursor?: string;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) @Max(MAX_PAGE_SIZE) limit: number = DEFAULT_PAGE_SIZE;
}

/** Opaque cursor encoding (base64url JSON) so clients never depend on its shape. */
export const encodeCursor = (v: Record<string, string | number | null>): string =>
  Buffer.from(JSON.stringify(v)).toString('base64url');

export function decodeCursor<T>(cursor: string | undefined): T | null {
  if (!cursor) return null;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

/** Fetch limit+1 rows, then call this: trims the extra row and builds the next cursor. */
export function toPage<R, T>(rows: R[], limit: number, map: (r: R) => T, cursorOf: (r: R) => Record<string, string | number | null>): Paginated<T> {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return new Paginated(page.map(map), { nextCursor: hasMore && last ? encodeCursor(cursorOf(last)) : null, limit });
}
