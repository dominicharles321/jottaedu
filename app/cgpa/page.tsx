'use client';

import Link from 'next/link';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { CgpaCalculator } from '@/components/cgpa/CgpaCalculator';
import { useAppTheme } from '@/components/ThemeProvider';

export default function CgpaPage() {
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto min-h-screen w-full max-w-[430px] border-x border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
            Home
          </Link>
          <span className="font-heading text-sm font-extrabold">CGPA Planner</span>
          <button
            type="button"
            onClick={() => setIsDarkMode((prev) => !prev)}
            aria-label="Toggle theme"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
          >
            {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>
        <main className="p-3">
          <CgpaCalculator />
        </main>
      </div>
    </div>
  );
}
