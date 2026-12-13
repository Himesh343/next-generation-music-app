import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayer, type Track } from './player';

const t = (id: string): Track => ({ id, title: id, artist: null, src: `/${id}.mp3` });
const tracks = [t('a'), t('b'), t('c')];
const s = () => usePlayer.getState();

beforeEach(() => {
  usePlayer.setState({ queue: [], currentIndex: -1, isPlaying: false, shuffle: false, repeat: 'OFF', restartToken: 0 });
});

describe('player store', () => {
  it('setQueue starts playback at the index', () => {
    s().setQueue(tracks, 1);
    expect(s().currentIndex).toBe(1);
    expect(s().isPlaying).toBe(true);
  });

  it('toggle does nothing without a track', () => {
    s().toggle();
    expect(s().isPlaying).toBe(false);
  });

  it('next/prev move through the queue', () => {
    s().setQueue(tracks, 0);
    s().next();
    expect(s().currentIndex).toBe(1);
    s().prev();
    expect(s().currentIndex).toBe(0);
  });

  it('next at the end stops with repeat OFF, wraps with ALL', () => {
    s().setQueue(tracks, 2);
    s().next();
    expect(s().currentIndex).toBe(2);
    expect(s().isPlaying).toBe(false);
    usePlayer.setState({ repeat: 'ALL', isPlaying: true });
    s().next();
    expect(s().currentIndex).toBe(0);
  });

  it('prev at start restarts (OFF) or wraps (ALL)', () => {
    s().setQueue(tracks, 0);
    s().prev();
    expect(s().currentIndex).toBe(0);
    expect(s().restartToken).toBe(1);
    usePlayer.setState({ repeat: 'ALL' });
    s().prev();
    expect(s().currentIndex).toBe(2);
  });

  it('repeat ONE restarts the same track on end', () => {
    s().setQueue(tracks, 1);
    usePlayer.setState({ repeat: 'ONE' });
    s().onEnded();
    expect(s().currentIndex).toBe(1);
    expect(s().restartToken).toBe(1);
  });

  it('onEnded stops at last track with repeat OFF', () => {
    s().setQueue(tracks, 2);
    s().onEnded();
    expect(s().isPlaying).toBe(false);
  });

  it('cycleRepeat cycles OFF -> ALL -> ONE -> OFF', () => {
    s().cycleRepeat();
    expect(s().repeat).toBe('ALL');
    s().cycleRepeat();
    expect(s().repeat).toBe('ONE');
    s().cycleRepeat();
    expect(s().repeat).toBe('OFF');
  });

  it('shuffle never picks the current track when others exist', () => {
    s().setQueue(tracks, 0);
    s().toggleShuffle();
    expect(s().shuffle).toBe(true);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    s().next();
    expect(s().currentIndex).toBe(1);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    s().next();
    expect(s().currentIndex).not.toBe(1);
    vi.restoreAllMocks();
  });

  it('clamps volume', () => {
    s().setVolume(5);
    expect(s().volume).toBe(1);
    s().setVolume(-1);
    expect(s().volume).toBe(0);
  });
});

import { parsePersistedPlayer, serializePlayer } from './player';

describe('player persistence', () => {
  it('round-trips queue, index and position, and rejects garbage', () => {
    const raw = serializePlayer({ queue: [t('a'), t('b')], currentIndex: 1, position: 42.7, volume: 0.5, shuffle: true, repeat: 'ALL' });
    const p = parsePersistedPlayer(raw)!;
    expect(p.queue.map((x) => x.id)).toEqual(['a', 'b']);
    expect(p.currentIndex).toBe(1);
    expect(p.position).toBe(42);
    expect(p.repeat).toBe('ALL');
    expect(parsePersistedPlayer('not json')).toBeNull();
    expect(parsePersistedPlayer(JSON.stringify({ queue: [], currentIndex: 0 }))).toBeNull();
  });
});
