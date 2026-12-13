import { create } from 'zustand';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';

export interface Track {
  id: string;
  title: string;
  artist: string | null;
  src: string;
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

  setQueue: (tracks, startIndex = 0) =>
    set({
      queue: tracks,
      currentIndex: tracks.length === 0 ? -1 : Math.min(Math.max(startIndex, 0), tracks.length - 1),
      isPlaying: tracks.length > 0,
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
