'use client';
import { useEffect, useRef } from 'react';
import { PLAYER_STORAGE_KEY, parsePersistedPlayer, serializePlayer, usePlayer } from '@/stores/player';
import { createStreamCache, mediaApi, shouldReportHistory } from '@/lib/media';

const streamCache = createStreamCache((id) => mediaApi.stream(id));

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
  const seekTarget = usePlayer((s) => s.seekTarget);
  const trackId = track?.id;
  const loadedId = useRef<string | null>(null);
  const play = useRef({ playedMs: 0, lastTime: 0, reported: false });

  // Restore persisted session (paused) and persist on change.
  useEffect(() => {
    const restored = parsePersistedPlayer(window.localStorage.getItem(PLAYER_STORAGE_KEY));
    if (restored && usePlayer.getState().currentIndex === -1) usePlayer.getState().hydrate(restored);
    const save = () => {
      try {
        window.localStorage.setItem(PLAYER_STORAGE_KEY, serializePlayer(usePlayer.getState()));
      } catch {
        /* quota / private mode */
      }
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = usePlayer.subscribe(() => {
      timer ??= setTimeout(() => {
        timer = null;
        save();
      }, 1000);
    });
    window.addEventListener('pagehide', save);
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  const report = (ended: boolean) => {
    const p = play.current;
    const id = loadedId.current;
    if (!id || !shouldReportHistory({ reported: p.reported, playedMs: p.playedMs, ended })) return;
    p.reported = true;
    mediaApi.history(id, p.playedMs, ended).catch(() => undefined);
  };

  const startPlayback = async () => {
    const a = ref.current;
    const t = usePlayer.getState().queue[usePlayer.getState().currentIndex];
    if (!a || !t) return;
    try {
      if (loadedId.current !== t.id || !a.getAttribute('src')) {
        const url = t.src ?? (await streamCache.resolve(t.id));
        // Track may have changed while resolving.
        if (usePlayer.getState().queue[usePlayer.getState().currentIndex]?.id !== t.id) return;
        loadedId.current = t.id;
        play.current = { playedMs: 0, lastTime: 0, reported: false };
        a.src = url;
        const target = usePlayer.getState().seekTarget;
        if (target) {
          a.currentTime = target;
          usePlayer.getState().clearSeek();
        }
      }
      if (usePlayer.getState().isPlaying) await a.play();
    } catch {
      usePlayer.getState().pause();
    }
  };

  // Track change: reset element so the next play resolves a fresh signed URL.
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    if (loadedId.current && loadedId.current !== trackId) {
      a.pause();
      a.removeAttribute('src');
      a.load();
      loadedId.current = null;
    }
    if (trackId && usePlayer.getState().isPlaying) void startPlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId]);

  useEffect(() => {
    const a = ref.current;
    if (!a || !trackId) return;
    if (isPlaying) void startPlayback();
    else a.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    const a = ref.current;
    if (seekTarget === null || !a || !a.getAttribute('src')) return;
    a.currentTime = seekTarget;
    play.current.lastTime = seekTarget;
    usePlayer.getState().clearSeek();
  }, [seekTarget]);

  useEffect(() => {
    const a = ref.current;
    if (!a || restartToken === 0) return;
    report(false);
    play.current = { playedMs: 0, lastTime: 0, reported: false };
    a.currentTime = 0;
    if (usePlayer.getState().isPlaying) void startPlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartToken]);

  // Media Session metadata + handlers.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.metadata = track ? new MediaMetadata({ title: track.title, artist: track.artist ?? 'Unknown artist' }) : null;
  }, [track]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const s = () => usePlayer.getState();
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => s().play()],
      ['pause', () => s().pause()],
      ['nexttrack', () => s().next()],
      ['previoustrack', () => s().prev()],
      ['seekto', (d) => d.seekTime !== undefined && s().seek(d.seekTime)],
    ];
    for (const [action, h] of handlers) {
      try {
        ms.setActionHandler(action, h);
      } catch {
        /* unsupported action */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }
  }, [isPlaying]);

  return (
    <audio
      ref={ref}
      preload="metadata"
      onTimeUpdate={(e) => {
        const a = e.currentTarget;
        const p = play.current;
        const delta = a.currentTime - p.lastTime;
        if (delta > 0 && delta < 2) p.playedMs += delta * 1000;
        p.lastTime = a.currentTime;
        usePlayer.getState().setProgress(a.currentTime, Number.isFinite(a.duration) ? a.duration : 0);
        report(false);
      }}
      onLoadedMetadata={(e) => usePlayer.getState().setProgress(e.currentTarget.currentTime, e.currentTarget.duration || 0)}
      onEnded={() => {
        report(true);
        play.current = { playedMs: 0, lastTime: 0, reported: false };
        usePlayer.getState().onEnded();
      }}
    />
  );
}
