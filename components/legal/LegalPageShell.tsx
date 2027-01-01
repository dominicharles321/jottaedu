import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

type LegalSlug = 'terms' | 'privacy' | 'rules';

interface LegalPageShellProps {
  active: LegalSlug;
  title: string;
  subtitle: string;
  lastUpdated?: string;
  children: ReactNode;
}

const LEGAL_TABS: Array<{ slug: LegalSlug; href: string; label: string }> = [
  { slug: 'terms', href: '/terms', label: 'Terms' },
  { slug: 'privacy', href: '/privacy', label: 'Privacy' },
  { slug: 'rules', href: '/rules', label: 'Rules' },
];

export function LegalPageShell({
  active,
  title,
  subtitle,
  lastUpdated = 'January 2027',
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[720px] items-center justify-between gap-3 px-4">
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full pr-2 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>Back to Jotta</span>
          </Link>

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

        <nav
          aria-label="Legal and community policies"
          className="mx-auto flex w-full max-w-[720px] gap-1 px-4 pb-2"
        >
          {LEGAL_TABS.map((tab) => {
            const isActive = tab.slug === active;
            return (
              <Link
                key={tab.slug}
                href={tab.href}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex min-h-[34px] items-center rounded-full px-3.5 text-xs font-bold transition-colors ${
                  isActive
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[720px] px-4 py-8">
        <div className="border-b border-[var(--border-hairline)] pb-6">
          <h1 className="font-heading text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{subtitle}</p>
          <p className="mt-3 text-xs font-medium text-[var(--text-muted)]">
            Last updated: {lastUpdated}
          </p>
        </div>

        <article className="mt-7 space-y-7 text-[15px] leading-relaxed text-[var(--text-secondary)]">
          {children}
        </article>

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-6 text-xs text-[var(--text-muted)]">
          <span>Jotta — Study. Connect. Compete. Belong.</span>
          <div className="flex items-center gap-4">
            {LEGAL_TABS.map((tab) => (
              <Link
                key={tab.slug}
                href={tab.href}
                className="font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
              >
                {tab.label}
              </Link>
            ))}
          </div>
        </footer>
      </main>
    </div>
  );
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <h2 className="font-heading text-lg font-extrabold tracking-[-0.015em] text-[var(--text-primary)]">
        {heading}
      </h2>
      {children}
    </section>
  );
}
