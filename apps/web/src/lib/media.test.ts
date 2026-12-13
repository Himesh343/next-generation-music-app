import { describe, expect, it, vi } from 'vitest';
import { createStreamCache, formatDuration, shouldReportHistory } from './media';

describe('createStreamCache', () => {
  it('caches until expiresAt minus 60s, then refetches', async () => {
    let t = 0;
    const fetcher = vi.fn(async (id: string) => ({ url: `u-${id}-${t}`, mimeType: 'audio/mpeg', expiresAt: new Date(900_000).toISOString() }));
    const c = createStreamCache(fetcher, () => t);
    expect(await c.resolve('a')).toBe('u-a-0');
    t = 839_999;
    expect(await c.resolve('a')).toBe('u-a-0');
    expect(fetcher).toHaveBeenCalledTimes(1);
    t = 840_000;
    expect(c.peek('a')).toBeNull();
    expect(await c.resolve('a')).toBe('u-a-840000');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('shouldReportHistory', () => {
  it('reports at 30s or on end, only once', () => {
    expect(shouldReportHistory({ reported: false, playedMs: 29_999, ended: false })).toBe(false);
    expect(shouldReportHistory({ reported: false, playedMs: 30_000, ended: false })).toBe(true);
    expect(shouldReportHistory({ reported: false, playedMs: 5_000, ended: true })).toBe(true);
    expect(shouldReportHistory({ reported: true, playedMs: 60_000, ended: true })).toBe(false);
  });
});

describe('formatDuration', () => {
  it('formats m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_400)).toBe('1:05');
  });
});
