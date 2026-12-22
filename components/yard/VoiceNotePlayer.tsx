'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, Pause, Play } from 'lucide-react';
import { formatDuration } from '@/lib/yard/chatFormat';

const VOICE_WAVE = [8, 16, 11, 23, 14, 26, 18, 12, 25, 20, 14, 19, 10, 17, 9, 15, 11, 21, 13, 8];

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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [knownDuration, setKnownDuration] = useState(Math.max(1, durationSeconds));
  const [errorText, setErrorText] = useState('');

  const isPlaying = activeId === id;

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const audio = audioRef.current;
      if (!audio || audio.paused) {
        stopLoop();
        return;
      }
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : knownDuration;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setKnownDuration(audio.duration);
      }
      const current = Math.max(0, audio.currentTime);
      setElapsed(current);
      setProgress(Math.min(1, current / Math.max(0.5, dur)));
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [knownDuration, stopLoop]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isPlaying && !audio.paused) {
      audio.pause();
      stopLoop();
    }
  }, [isPlaying, stopLoop]);

  useEffect(() => {
    return () => {
      stopLoop();
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [stopLoop]);

  const ensureAudio = () => {
    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio(url);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          setKnownDuration(audio.duration);
        }
      };
      audio.onended = () => {
        stopLoop();
        setProgress(0);
        setElapsed(0);
        onActiveChange(null);
      };
      audio.onpause = () => {
        stopLoop();
      };
      audio.onerror = () => {
        stopLoop();
        setLoading(false);
        onActiveChange(null);
        setErrorText('Audio unavailable');
      };
      audioRef.current = audio;
    }
    return audio;
  };

  const togglePlay = async () => {
    setErrorText('');
    const audio = ensureAudio();

    if (isPlaying) {
      audio.pause();
      stopLoop();
      onActiveChange(null);
      return;
    }

    setLoading(true);
    try {
      await audio.play();
      onActiveChange(id);
      startLoop();
    } catch {
      setErrorText('Tap to retry');
      onActiveChange(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSeek = (event: React.MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const audio = ensureAudio();
    const rect = waveRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const dur =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : knownDuration;
    if (Number.isFinite(dur) && dur > 0) {
      try {
        audio.currentTime = ratio * dur;
      } catch {
        // Ignore seek errors on unbuffered streams
      }
      setElapsed(ratio * dur);
      setProgress(ratio);
    }
  };

  const accentVar = tone === 'violet' ? 'var(--accent-violet)' : 'var(--accent-cyan)';
  const accentTint = tone === 'violet' ? 'var(--accent-violet-tint)' : 'var(--accent-cyan-tint)';
  const displayTime =
    isPlaying || elapsed > 0 ? formatDuration(elapsed) : formatDuration(knownDuration);

  return (
    <div className="min-w-[216px]">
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

        {/* Crisp visible waveform bars (solid inline styles avoid Tailwind v3 CSS-var opacity bug) */}
        <div
          ref={waveRef}
          onClick={handleSeek}
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(knownDuration)}
          aria-valuenow={Math.round(elapsed)}
          tabIndex={0}
          className="flex flex-1 cursor-pointer items-center justify-between gap-[2.5px] py-1"
        >
          {VOICE_WAVE.map((h, i) => {
            const barRatio = (i + 0.5) / VOICE_WAVE.length;
            const played = barRatio <= progress;
            return (
              <span
                key={i}
                style={{
                  height: `${h}px`,
                  width: '3px',
                  backgroundColor: isMe ? 'var(--accent-cyan-fg)' : accentVar,
                  opacity: played ? 1 : isMe ? 0.38 : 0.34,
                }}
                className="block rounded-full transition-opacity duration-100"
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
