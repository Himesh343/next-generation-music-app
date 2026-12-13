import { create } from 'zustand';

/**
 * Pure player state/logic. No audio is played here.
 * Phase 7: react-native-track-player (requires a dev build, not Expo Go) will be wired in
 * to drive background and lock-screen playback from this store.
 */
export interface Track {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  durationMs?: number;
}
export type RepeatMode = 'OFF' | 'ALL' | 'ONE';

interface PlayerState {
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  setQueue: (tracks: Track[], startIndex?: number) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  clear: () => void;
}

export const usePlayer = create<PlayerState>((set, get) => ({
  queue: [],
  currentIndex: -1,
  isPlaying: false,
  shuffle: false,
  repeat: 'OFF',
  setQueue: (tracks, startIndex = 0) =>
    set({ queue: tracks, currentIndex: tracks.length ? startIndex : -1, isPlaying: tracks.length > 0 }),
  toggle: () => {
    if (get().currentIndex >= 0) set((s) => ({ isPlaying: !s.isPlaying }));
  },
  next: () => {
    const { queue, currentIndex, shuffle, repeat } = get();
    if (!queue.length) return;
    if (repeat === 'ONE') return set({ isPlaying: true });
    if (shuffle && queue.length > 1) {
      let i = currentIndex;
      while (i === currentIndex) i = Math.floor(Math.random() * queue.length);
      return set({ currentIndex: i, isPlaying: true });
    }
    if (currentIndex + 1 < queue.length) return set({ currentIndex: currentIndex + 1, isPlaying: true });
    if (repeat === 'ALL') return set({ currentIndex: 0, isPlaying: true });
    set({ isPlaying: false });
  },
  prev: () => {
    const { queue, currentIndex, repeat } = get();
    if (!queue.length) return;
    if (currentIndex > 0) return set({ currentIndex: currentIndex - 1, isPlaying: true });
    if (repeat === 'ALL') return set({ currentIndex: queue.length - 1, isPlaying: true });
    set({ currentIndex: 0 });
  },
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'OFF' ? 'ALL' : s.repeat === 'ALL' ? 'ONE' : 'OFF' })),
  clear: () => set({ queue: [], currentIndex: -1, isPlaying: false }),
}));

export const selectCurrentTrack = (s: PlayerState): Track | null => s.queue[s.currentIndex] ?? null;

// When react-native-track-player lands (dev build), subscribe to currentIndex changes and
// resolve the audio source with getStreamUrl(track.id) from src/lib/media.ts, feeding
// info.url / info.mimeType into TrackPlayer.add(). Nothing plays audio until then.
