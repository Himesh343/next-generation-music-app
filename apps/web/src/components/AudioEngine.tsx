'use client';
import { useEffect, useRef } from 'react';
import { usePlayer } from '@/stores/player';

/**
 * Owns the single HTMLAudioElement. Mounted in the (app) layout, which persists
 * across client-side navigations, so playback is never interrupted.
 */
export function AudioEngine() {
  const ref = useRef<HTMLAudioElement>(null);
  const track = usePlayer((s) => s.queue[s.currentIndex]);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const volume = usePlayer((s) => s.volume);
  const restartToken = usePlayer((s) => s.restartToken);
  const src = track?.src;

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    if (src && a.getAttribute('src') !== src) a.src = src;
    if (!src) {
      a.removeAttribute('src');
      a.load();
    }
  }, [src]);

  useEffect(() => {
    const a = ref.current;
    if (!a || !src) return;
    if (isPlaying) a.play().catch(() => usePlayer.getState().pause());
    else a.pause();
  }, [isPlaying, src]);

  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    const a = ref.current;
    if (!a || restartToken === 0) return;
    a.currentTime = 0;
    if (usePlayer.getState().isPlaying) a.play().catch(() => usePlayer.getState().pause());
  }, [restartToken]);

  return <audio ref={ref} preload="metadata" onEnded={() => usePlayer.getState().onEnded()} />;
}
