'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Pause, Play } from 'lucide-react';
import { formatDuration, MAX_VOICE_SECONDS } from '@/lib/yard/chatFormat';

const BAR_COUNT = 26;
const MIN_BAR_PX = 4;
const MAX_BAR_PX = 26;

// Shown briefly only before the real audio finishes decoding
const PLACEHOLDER_WAVE = [
  6, 10, 8, 13, 9, 15, 11, 8, 14, 12, 9, 13, 7, 11, 6, 10, 8, 14, 9, 7, 11, 8, 12, 9, 7, 6,
];

interface WaveMeta {
  peaks: number[];
  duration: number;
}

const waveMetaCache = new Map<string, WaveMeta>();

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function decodeAudioBytes(ctx: AudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const copy = bytes.slice(0);
    const maybePromise = ctx.decodeAudioData(
      copy,
      (buf) => resolve(buf),
      (err) => reject(err ?? new Error('decode failed'))
    );
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve).catch(reject);
    }
  });
}

function extractWaveformPeaks(buffer: AudioBuffer, bars = BAR_COUNT): number[] {
  const channel = buffer.getChannelData(0);
  const totalSamples = channel.length;
  if (totalSamples === 0) return PLACEHOLDER_WAVE.slice(0, bars);

  const blockSize = Math.max(1, Math.floor(totalSamples / bars));
  const rawRms: number[] = [];
  let maxRms = 0;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = i === bars - 1 ? totalSamples : Math.min(totalSamples, start + blockSize);
    let sumSq = 0;
    let count = 0;
    // Sample every nth value on very long clips so extraction stays <1ms
    const stride = Math.max(1, Math.floor((end - start) / 400));
    for (let j = start; j < end; j += stride) {
      const sample = channel[j];
      sumSq += sample * sample;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawRms.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  if (maxRms <= 0.0001) {
    return Array.from({ length: bars }, () => MIN_BAR_PX);
  }

  return rawRms.map((rms) => {
    const normalized = Math.min(1, rms / maxRms);
    const curved = Math.pow(normalized, 0.72);
    return Math.round(MIN_BAR_PX + curved * (MAX_BAR_PX - MIN_BAR_PX));
  });
}

function isSaneFallbackDuration(candidate: number, hintSeconds: number): boolean {
  if (!Number.isFinite(candidate) || candidate <= 0.2) return false;
  const maxAllowed = Math.min(MAX_VOICE_SECONDS + 2, Math.max(hintSeconds * 1.75, hintSeconds + 4));
  return candidate <= maxAllowed;
}

interface VoiceNotePlayerProps {
  id: string;
  url: string;
  durationSeconds: number;
  isMe: boolean;
  tone?: 'cyan' | 'violet';
  activeId: string | null;
  onActiveChange: (id: string | null) => void;
}

export function VoiceNotePlayer({
  id,
  url,
  durationSeconds,
  isMe,
  tone = 'cyan',
  activeId,
  onActiveChange,
}: VoiceNotePlayerProps) {
  const safeHint = Math.max(1, Math.min(MAX_VOICE_SECONDS, Math.round(durationSeconds || 1)));
  const cached = waveMetaCache.get(url);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackBlobUrlRef = useRef<string | null>(null);
  const decodePromiseRef = useRef<Promise<AudioBuffer | null> | null>(null);
  const rafRef = useRef<number | null>(null);
  const playGenRef = useRef(0);
  const offsetRef = useRef(0);
  const ctxStartRef = useRef(0);
  const durationRef = useRef(cached?.duration ?? safeHint);

  const [peaks, setPeaks] = useState<number[]>(cached?.peaks ?? PLACEHOLDER_WAVE);
  const [totalDuration, setTotalDuration] = useState<number>(cached?.duration ?? safeHint);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [hasOffset, setHasOffset] = useState(false);
  const [errorText, setErrorText] = useState('');

  const isPlaying = activeId === id;

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopActivePlayback = useCallback(
    (preserveOffset: boolean) => {
      playGenRef.current += 1;
      stopLoop();

      if (sourceNodeRef.current) {
        const node = sourceNodeRef.current;
        sourceNodeRef.current = null;
        const ctx = getSharedAudioContext();
        if (preserveOffset && ctx) {
          const played = offsetRef.current + Math.max(0, ctx.currentTime - ctxStartRef.current);
          offsetRef.current = Math.min(durationRef.current, played);
          setHasOffset(offsetRef.current > 0.05);
        }
        node.onended = null;
        try {
          node.stop();
          node.disconnect();
        } catch {
          // Ignore already stopped nodes
        }
      }

      if (fallbackAudioRef.current) {
        const audio = fallbackAudioRef.current;
        if (preserveOffset) {
          offsetRef.current = Math.min(durationRef.current, Math.max(0, audio.currentTime));
          setHasOffset(offsetRef.current > 0.05);
        }
        audio.pause();
      }
    },
    [stopLoop]
  );

  // Fetch & decode audio bytes once to get sample-accurate duration AND real waveform peaks
  const loadAndDecode = useCallback(async (): Promise<AudioBuffer | null> => {
    if (decodedBufferRef.current) return decodedBufferRef.current;
    if (decodePromiseRef.current) return decodePromiseRef.current;

    const task = (async () => {
      try {
        const res = await fetch(url, { cache: 'default' });
        if (!res.ok) throw new Error('fetch failed');
        const mime = res.headers.get('Content-Type') || 'audio/webm';
        const arrayBuffer = await res.arrayBuffer();

        if (!fallbackBlobUrlRef.current) {
          fallbackBlobUrlRef.current = URL.createObjectURL(new Blob([arrayBuffer], { type: mime }));
        }

        const ctx = getSharedAudioContext();
        if (!ctx) return null;

        const buffer = await decodeAudioBytes(ctx, arrayBuffer);
        if (Number.isFinite(buffer.duration) && buffer.duration > 0.1 && buffer.duration <= 120) {
          const realPeaks = extractWaveformPeaks(buffer, BAR_COUNT);
          decodedBufferRef.current = buffer;
          durationRef.current = buffer.duration;
          waveMetaCache.set(url, { peaks: realPeaks, duration: buffer.duration });
          setPeaks(realPeaks);
          setTotalDuration(buffer.duration);
          return buffer;
        }
        return null;
      } catch {
        return null;
      } finally {
        decodePromiseRef.current = null;
      }
    })();

    decodePromiseRef.current = task;
    return task;
  }, [url]);

  // Lazily decode waveform as soon as the bubble comes into view (tiny clips, private-cached)
  useEffect(() => {
    let cancelled = false;
    const el = containerRef.current;
    if (!el || decodedBufferRef.current) return;

    const startDecode = () => {
      if (!cancelled) void loadAndDecode();
    };

    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            startDecode();
          }
        },
        { rootMargin: '180px' }
      );
      observer.observe(el);
      return () => {
        cancelled = true;
        observer.disconnect();
      };
    }

    startDecode();
    return () => {
      cancelled = true;
    };
  }, [loadAndDecode]);

  // Pause when another voice note becomes active
  useEffect(() => {
    if (!isPlaying && (sourceNodeRef.current || (fallbackAudioRef.current && !fallbackAudioRef.current.paused))) {
      stopActivePlayback(true);
    }
  }, [isPlaying, stopActivePlayback]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopActivePlayback(false);
      decodedBufferRef.current = null;
      if (fallbackBlobUrlRef.current) {
        URL.revokeObjectURL(fallbackBlobUrlRef.current);
        fallbackBlobUrlRef.current = null;
      }
    };
  }, [stopActivePlayback]);

  const startWebAudioAt = useCallback(
    async (buffer: AudioBuffer, startOffset: number) => {
      const ctx = getSharedAudioContext();
      if (!ctx) throw new Error('AudioContext unavailable');
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      stopActivePlayback(false);
      const safeStart = Math.max(0, Math.min(Math.max(0, buffer.duration - 0.05), startOffset));
      const gen = playGenRef.current;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      offsetRef.current = safeStart;
      ctxStartRef.current = ctx.currentTime;
      durationRef.current = buffer.duration;
      sourceNodeRef.current = source;

      source.onended = () => {
        if (playGenRef.current !== gen) return;
        stopLoop();
        sourceNodeRef.current = null;
        offsetRef.current = 0;
        setHasOffset(false);
        setElapsed(0);
        setProgress(0);
        onActiveChange(null);
      };

      source.start(0, safeStart);
      onActiveChange(id);
      setHasOffset(safeStart > 0.05);

      const tick = () => {
        if (playGenRef.current !== gen) return;
        const current = Math.min(
          buffer.duration,
          safeStart + Math.max(0, ctx.currentTime - ctxStartRef.current)
        );
        setElapsed(current);
        setProgress(buffer.duration > 0 ? Math.min(1, current / buffer.duration) : 0);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [id, onActiveChange, stopActivePlayback, stopLoop]
  );

  const startFallbackAudioAt = useCallback(
    async (startOffset: number) => {
      stopActivePlayback(false);
      let audio = fallbackAudioRef.current;
      if (!audio) {
        audio = new Audio(fallbackBlobUrlRef.current ?? url);
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
          if (audio && isSaneFallbackDuration(audio.duration, safeHint)) {
            durationRef.current = audio.duration;
            setTotalDuration(audio.duration);
          }
        };
        audio.onerror = () => {
          stopLoop();
          setLoading(false);
          onActiveChange(null);
          setErrorText('Audio unavailable');
        };
        fallbackAudioRef.current = audio;
      }

      const gen = playGenRef.current;
      audio.onended = () => {
        if (playGenRef.current !== gen) return;
        stopLoop();
        offsetRef.current = 0;
        setHasOffset(false);
        setElapsed(0);
        setProgress(0);
        onActiveChange(null);
      };

      try {
        if (startOffset > 0) audio.currentTime = startOffset;
      } catch {
        // Ignore seek errors before buffering
      }
      await audio.play();
      onActiveChange(id);
      setHasOffset(startOffset > 0.05);

      const tick = () => {
        if (playGenRef.current !== gen || !audio || audio.paused) return;
        const dur = isSaneFallbackDuration(audio.duration, safeHint)
          ? audio.duration
          : durationRef.current;
        const current = Math.min(dur, Math.max(0, audio.currentTime));
        setElapsed(current);
        setProgress(dur > 0 ? Math.min(1, current / dur) : 0);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [id, onActiveChange, safeHint, stopActivePlayback, stopLoop, url]
  );

  const togglePlay = async () => {
    setErrorText('');

    if (isPlaying) {
      stopActivePlayback(true);
      onActiveChange(null);
      return;
    }

    setLoading(true);
    try {
      // Resume AudioContext synchronously within the tap gesture for mobile Safari/Chrome
      const ctx = getSharedAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => null);
      }

      const buffer = decodedBufferRef.current ?? (await loadAndDecode());
      const startAt =
        offsetRef.current >= durationRef.current - 0.12 ? 0 : Math.max(0, offsetRef.current);

      if (buffer) {
        await startWebAudioAt(buffer, startAt);
      } else {
        await startFallbackAudioAt(startAt);
      }
    } catch {
      setErrorText('Tap to retry');
      onActiveChange(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const rect = waveRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;

    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const dur = durationRef.current;
    const nextOffset = ratio * dur;
    offsetRef.current = nextOffset;
    setElapsed(nextOffset);
    setProgress(ratio);
    setHasOffset(nextOffset > 0.05);

    if (isPlaying) {
      if (decodedBufferRef.current) {
        void startWebAudioAt(decodedBufferRef.current, nextOffset);
      } else if (fallbackAudioRef.current) {
        try {
          fallbackAudioRef.current.currentTime = nextOffset;
        } catch {
          // Ignore seek errors on unbuffered fallback stream
        }
      }
    }
  };

  const accentVar = tone === 'violet' ? 'var(--accent-violet)' : 'var(--accent-cyan)';
  const accentTint = tone === 'violet' ? 'var(--accent-violet-tint)' : 'var(--accent-cyan-tint)';
  const displayTime =
    isPlaying || hasOffset
      ? formatDuration(Math.floor(Math.min(elapsed, totalDuration)))
      : formatDuration(Math.max(1, Math.round(totalDuration)));

  return (
    <div ref={containerRef} className="min-w-[228px]">
      <div className="flex w-full items-center gap-3 py-0.5">
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
          style={
            isMe
              ? { backgroundColor: 'rgba(0, 0, 0, 0.2)', color: 'var(--accent-cyan-fg)' }
              : { backgroundColor: accentTint, color: accentVar }
          }
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
        >
          {loading ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        {/* Real decoded audio waveform synced sample-for-sample with playback */}
        <div
          ref={waveRef}
          onClick={handleSeek}
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.max(1, Math.round(totalDuration))}
          aria-valuenow={Math.round(elapsed)}
          tabIndex={0}
          className="flex flex-1 cursor-pointer items-center justify-between gap-[2.5px] py-1"
        >
          {peaks.map((h, i) => {
            const barPos = progress * peaks.length - i;
            const fill = Math.max(0, Math.min(1, barPos));
            const baseOpacity = isMe ? 0.36 : 0.32;
            const opacity = baseOpacity + fill * (1 - baseOpacity);
            return (
              <span
                key={i}
                style={{
                  height: `${h}px`,
                  width: '2.5px',
                  backgroundColor: isMe ? 'var(--accent-cyan-fg)' : accentVar,
                  opacity,
                }}
                className="block rounded-full"
              />
            );
          })}
        </div>

        <span
          className={`shrink-0 text-[12px] font-semibold tabular-nums ${
            isMe ? 'opacity-90' : 'text-[var(--text-secondary)]'
          }`}
        >
          {displayTime}
        </span>
      </div>

      {errorText && (
        <p className={`mt-1 text-[10.5px] font-semibold ${isMe ? 'opacity-90' : 'text-rose-500'}`}>
          {errorText}
        </p>
      )}
    </div>
  );
}
