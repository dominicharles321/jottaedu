'use client';

import { useState } from 'react';
import { LoaderCircle, Smartphone } from 'lucide-react';

interface DeviceLockCardProps {
  movesUsed: number;
  movesRemaining: number;
  isDarkMode?: boolean;
  onMoved: () => void;
}

export function DeviceLockCard({
  movesUsed,
  movesRemaining,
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
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
          <Smartphone className="h-5 w-5" strokeWidth={2} />
        </span>
        <div>
          <h2 id="device-lock-title" className="font-heading text-base font-bold text-[var(--text-primary)]">
            Your pass is active on another phone
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Device moves remaining: <span className="font-bold tabular-nums text-[var(--text-primary)]">{movesRemaining} of 2</span>
            <span className="sr-only">. {movesUsed} moves used.</span>
          </p>
        </div>
      </div>

      {movesRemaining > 0 ? (
        <button
          type="button"
          onClick={movePass}
          disabled={moving}
          className="jotta-btn-cyan mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold disabled:cursor-wait disabled:opacity-60"
        >
          {moving && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
          {moving ? 'Moving pass…' : 'Move my pass to this phone'}
        </button>
      ) : (
        <p className="mt-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3 text-sm text-[var(--text-secondary)]">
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
