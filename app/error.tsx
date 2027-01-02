'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error('[Jotta Error Boundary]', error?.digest || error?.message || 'Unexpected error');
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[720px] items-center justify-between px-4">
          <Link
            href="/"
            aria-label="Jotta Home"
            className="inline-flex items-center gap-1.5 font-heading text-base font-extrabold tracking-[-0.02em] text-[var(--text-primary)]"
          >
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[11px] font-extrabold text-[var(--accent-cyan-fg)]"
              aria-hidden="true"
            >
              J
            </span>
            <span>Jotta</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-cyan)]">
          <AlertCircle className="h-7 w-7" strokeWidth={2} aria-hidden="true" />
        </div>

        <h1 className="mt-5 font-heading text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">
          Something went wrong
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          We hit an unexpected snag loading this page. Try again or return to the home screen.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[var(--accent-cyan)] px-5 text-sm font-bold text-[var(--accent-cyan-fg)] transition-opacity hover:opacity-90"
          >
            <RotateCcw className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>Try again</span>
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-sub)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>Back to Jotta</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
