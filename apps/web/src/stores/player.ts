import { create } from 'zustand';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';

export interface Track {
  id: string;
  title: string;
  artist: string | null;
  /** Optional direct URL; otherwise resolved via the stream API. */
  src?: string;
  durationMs?: number;
}

export interface PlayerState {
  queue: Track[];
  currentIndex: number; // -1 when nothing is loaded
  isPlaying: boolean;
  volume: number; // 0..1
  shuffle: boolean;
  repeat: RepeatMode;
  /** Bumped when the same track must restart (repeat ONE / single-track loop). */
  restartToken: number;
  /** Playback position (seconds) and duration of the current track, reported by AudioEngine. */
  position: number;
  duration: number;
  /** A pending seek request (seconds); consumed by AudioEngine. */
  seekTarget: number | null;
  setProgress: (position: number, duration: number) => void;
  seek: (seconds: number) => void;
  clearSeek: () => void;
  /** Restore a persisted session (paused). */
  hydrate: (p: PersistedPlayer) => void;
  setQueue: (tracks: Track[], startIndex?: number) => void;
  enqueue: (track: Track) => void;
  playIndex: (index: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  prev: () => void;
  /** Called when the audio element ends naturally. */
  onEnded: () => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
}

export interface PersistedPlayer {
  queue: Track[];
  currentIndex: number;
  position: number;
  volume?: number;
  shuffle?: boolean;
  repeat?: RepeatMode;
}

export const PLAYER_STORAGE_KEY = 'resonate.player';

export function serializePlayer(s: Pick<PlayerState, 'queue' | 'currentIndex' | 'position' | 'volume' | 'shuffle' | 'repeat'>): string {
  const p: PersistedPlayer = {
    queue: s.queue.map(({ id, title, artist, durationMs }) => ({ id, title, artist, durationMs })),
    currentIndex: s.currentIndex,
    position: Math.floor(s.position),
    volume: s.volume,
    shuffle: s.shuffle,
    repeat: s.repeat,
  };
  return JSON.stringify(p);
}

export function parsePersistedPlayer(raw: string | null): PersistedPlayer | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PersistedPlayer>;
    if (!Array.isArray(p.queue) || typeof p.currentIndex !== 'number') return null;
    const queue = p.queue.filter((t): t is Track => !!t && typeof t.id === 'string' && typeof t.title === 'string');
    if (queue.length === 0) return null;
    const currentIndex = Math.min(Math.max(p.currentIndex, 0), queue.length - 1);
    return {
      queue,
      currentIndex,
      position: typeof p.position === 'number' && p.position > 0 ? p.position : 0,
      volume: typeof p.volume === 'number' ? p.volume : undefined,
      shuffle: typeof p.shuffle === 'boolean' ? p.shuffle : undefined,
      repeat: p.repeat === 'OFF' || p.repeat === 'ALL' || p.repeat === 'ONE' ? p.repeat : undefined,
    };
  } catch {
    return null;
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function randomOther(length: number, current: number, rand: () => number = Math.random): number {
  if (length <= 1) return current;
  let i = Math.floor(rand() * (length - 1));
  if (i >= current) i += 1;
  return i;
}

export const usePlayer = create<PlayerState>((set, get) => ({
  queue: [],
  currentIndex: -1,
  isPlaying: false,
  volume: 0.8,
  shuffle: false,
  repeat: 'OFF',
  restartToken: 0,
  position: 0,
  duration: 0,
  seekTarget: null,
  setProgress: (position, duration) => set({ position, duration }),
  seek: (seconds) => get().currentIndex !== -1 && set({ seekTarget: Math.max(0, seconds), position: Math.max(0, seconds) }),
  clearSeek: () => set({ seekTarget: null }),
  hydrate: (p) =>
    set((s) => ({
      queue: p.queue,
      currentIndex: p.currentIndex,
      isPlaying: false,
      position: p.position,
      seekTarget: p.position > 0 ? p.position : null,
      volume: p.volume ?? s.volume,
      shuffle: p.shuffle ?? s.shuffle,
      repeat: p.repeat ?? s.repeat,
    })),

  setQueue: (tracks, startIndex = 0) =>
    set({
      queue: tracks,
      currentIndex: tracks.length === 0 ? -1 : Math.min(Math.max(startIndex, 0), tracks.length - 1),
      isPlaying: tracks.length > 0,
      position: 0,
      seekTarget: null,
    }),
  enqueue: (track) =>
    set((s) => ({ queue: [...s.queue, track], currentIndex: s.currentIndex === -1 ? 0 : s.currentIndex })),
  playIndex: (index) => {
    const { queue } = get();
    if (index < 0 || index >= queue.length) return;
    set({ currentIndex: index, isPlaying: true });
  },
  toggle: () => {
    const { currentIndex, isPlaying } = get();
    if (currentIndex === -1) return;
    set({ isPlaying: !isPlaying });
  },
  play: () => get().currentIndex !== -1 && set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),

  next: () => {
    const { queue, currentIndex, shuffle, repeat, restartToken } = get();
    if (queue.length === 0) return;
    if (shuffle) {
      const i = randomOther(queue.length, currentIndex);
      set(i === currentIndex ? { restartToken: restartToken + 1, isPlaying: true } : { currentIndex: i, isPlaying: true });
      return;
    }
    if (currentIndex + 1 < queue.length) {
      set({ currentIndex: currentIndex + 1, isPlaying: true });
    } else if (repeat === 'ALL') {
      set(queue.length === 1 ? { restartToken: restartToken + 1, isPlaying: true } : { currentIndex: 0, isPlaying: true });
    } else {
      // End of queue with repeat OFF: stop on the last track.
      set({ isPlaying: false });
    }
  },

  prev: () => {
    const { queue, currentIndex, repeat, restartToken } = get();
    if (queue.length === 0) return;
    if (currentIndex > 0) set({ currentIndex: currentIndex - 1, isPlaying: true });
    else if (repeat === 'ALL' && queue.length > 1) set({ currentIndex: queue.length - 1, isPlaying: true });
    else set({ restartToken: restartToken + 1 });
  },

  onEnded: () => {
    const { repeat, restartToken, queue, currentIndex, shuffle } = get();
    if (repeat === 'ONE') {
      set({ restartToken: restartToken + 1, isPlaying: true });
      return;
    }
    if (!shuffle && repeat === 'OFF' && currentIndex === queue.length - 1) {
      set({ isPlaying: false });
      return;
    }
    get().next();
  },

  setVolume: (v) => set({ volume: clamp01(v) }),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'OFF' ? 'ALL' : s.repeat === 'ALL' ? 'ONE' : 'OFF' })),
}));
