'use client';

import { useState } from 'react';
import { LoaderCircle, Smartphone } from 'lucide-react';

interface DeviceLockCardProps {
  movesUsed: number;
  movesRemaining: number;
  isDarkMode: boolean;
  onMoved: () => void;
}

export function DeviceLockCard({
  movesUsed,
  movesRemaining,
  isDarkMode,
  onMoved,
}: DeviceLockCardProps) {
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState('');

  const movePass = async () => {
    if (moving || movesRemaining <= 0) return;
    setMoving(true);
    setError('');
    try {
      const response = await fetch('/api/device/move', { method: 'POST' });
      const result = (await response.json()) as { success?: boolean; error?: string };
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Could not move your pass to this phone.');
      }
      onMoved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not move your pass to this phone.');
    } finally {
      setMoving(false);
    }
  };

  return (
    <section
      aria-labelledby="device-lock-title"
      className={`rounded-2xl border p-5 ${
        isDarkMode
          ? 'border-[#1E2534] bg-[#121722] text-[#F8FAFC]'
          : 'border-[#E2E8F0] bg-white text-[#0F172A]'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isDarkMode ? 'bg-[rgba(56,189,248,0.14)] text-[#38BDF8]' : 'bg-[rgba(2,132,199,0.10)] text-[#0284C7]'
          }`}
        >
          <Smartphone className="h-5 w-5" strokeWidth={2} />
        </span>
        <div>
          <h2 id="device-lock-title" className="font-heading text-base font-bold">
            Your pass is active on another phone
          </h2>
          <p className={`mt-1 text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
            Device moves remaining: <span className="font-bold tabular-nums">{movesRemaining} of 2</span>
            <span className="sr-only">. {movesUsed} moves used.</span>
          </p>
        </div>
      </div>

      {movesRemaining > 0 ? (
        <button
          type="button"
          onClick={movePass}
          disabled={moving}
          className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-opacity disabled:cursor-wait disabled:opacity-60 ${
            isDarkMode ? 'bg-[#38BDF8] text-[#04131E]' : 'bg-[#0284C7] text-white'
          }`}
        >
          {moving && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
          {moving ? 'Moving pass…' : 'Move my pass to this phone'}
        </button>
      ) : (
        <p className={`mt-4 rounded-xl px-3.5 py-3 text-sm ${
          isDarkMode ? 'bg-[#19202E] text-[#94A3B8]' : 'bg-[#E9EEF5] text-[#64748B]'
        }`}>
          Maximum device moves reached. Contact an admin for a reset.
        </p>
      )}

      {error && (
        <p className="mt-3 text-sm text-rose-500" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
