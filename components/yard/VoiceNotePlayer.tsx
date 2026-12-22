'use client';

import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Pause, Play } from 'lucide-react';
import { formatDuration } from '@/lib/yard/chatFormat';

const VOICE_WAVE = [8, 16, 10, 22, 14, 24, 18, 12, 24, 20, 14, 18, 10, 16, 8];

interface VoiceNotePlayerProps {
  id: string;
  url: string;
  durationSeconds: number;
  isMe: boolean;
  activeId: string | null;
  onActiveChange: (id: string | null) => void;
}

export function VoiceNotePlayer({
  id,
  url,
  durationSeconds,
  isMe,
  activeId,
  onActiveChange,
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [errorText, setErrorText] = useState('');

  const isPlaying = activeId === id;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isPlaying && !audio.paused) {
      audio.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const togglePlay = async () => {
    setErrorText('');
    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio(url);
      audio.preload = 'metadata';
      audio.ontimeupdate = () => {
        if (!audio) return;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationSeconds;
        setElapsed(audio.currentTime);
        setProgress(Math.min(1, audio.currentTime / Math.max(1, dur)));
      };
      audio.onended = () => {
        setProgress(0);
        setElapsed(0);
        onActiveChange(null);
      };
      audio.onerror = () => {
        setLoading(false);
        onActiveChange(null);
        setErrorText('Audio unavailable');
      };
      audioRef.current = audio;
    }

    if (isPlaying) {
      audio.pause();
      onActiveChange(null);
      return;
    }

    setLoading(true);
    try {
      await audio.play();
      onActiveChange(id);
    } catch {
      setErrorText('Tap to retry');
      onActiveChange(null);
    } finally {
      setLoading(false);
    }
  };

  const filledBars = Math.round(progress * VOICE_WAVE.length);
  const displayTime = isPlaying && elapsed > 0 ? formatDuration(elapsed) : formatDuration(durationSeconds);

  return (
    <div className="min-w-[200px]">
      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
        className="flex w-full items-center gap-3 py-0.5"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            isMe
              ? 'bg-black/20 text-[var(--accent-cyan-fg)]'
              : 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
          }`}
        >
          {loading ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </span>
        <span className="flex flex-1 items-center gap-[3px]">
          {VOICE_WAVE.map((h, i) => {
            const lit = i < filledBars;
            return (
              <span
                key={i}
                style={{ height: `${h}px` }}
                className={`w-[3px] rounded-full transition-colors ${
                  isMe
                    ? lit
                      ? 'bg-[var(--accent-cyan-fg)]'
                      : 'bg-[var(--accent-cyan-fg)]/45'
                    : lit
                      ? 'bg-[var(--accent-cyan)]'
                      : 'bg-[var(--accent-violet)]/55'
                }`}
              />
            );
          })}
        </span>
        <span
          className={`text-[12px] font-semibold tabular-nums ${
            isMe ? 'opacity-90' : 'text-[var(--text-secondary)]'
          }`}
        >
          {displayTime}
        </span>
      </button>
      {errorText && (
        <p className={`mt-1 text-[10.5px] font-semibold ${isMe ? 'opacity-90' : 'text-rose-500'}`}>
          {errorText}
        </p>
      )}
    </div>
  );
}
