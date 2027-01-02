import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Page Not Found — Jotta',
  description: 'This page could not be found on Jotta.',
};

export default function NotFound() {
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
          <Compass className="h-7 w-7" strokeWidth={2} aria-hidden="true" />
        </div>

        <p className="mt-5 font-heading text-xs font-extrabold uppercase tracking-[0.12em] text-[var(--text-muted)]">
          Error 404
        </p>
        <h1 className="mt-2 font-heading text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">
          This page isn&apos;t here
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          The link may be broken, outdated, or moved. Head back to Jotta to keep studying.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[var(--accent-cyan)] px-5 text-sm font-bold text-[var(--accent-cyan-fg)] transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>Back to Jotta</span>
          </Link>
          <Link
            href="/cgpa"
            className="inline-flex min-h-[42px] items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-sub)]"
          >
            Open CGPA Tool
          </Link>
        </div>
      </main>
    </div>
  );
}
