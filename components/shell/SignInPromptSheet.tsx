'use client';

import Link from 'next/link';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { signIn } from 'next-auth/react';

interface SignInPromptSheetProps {
  open: boolean;
  isDarkMode?: boolean;
  reason: string;
  onClose: () => void;
}

export function SignInPromptSheet({ open, reason, onClose }: SignInPromptSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signin-prompt-title"
      onClick={onClose}
    >
      <div
        className="jotta-slide-up w-full max-w-[400px] rounded-t-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] sm:rounded-[22px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
            <Lock className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in prompt"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
          >
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        <h2 id="signin-prompt-title" className="mt-3 font-heading text-lg font-extrabold">
          Sign in or sign up
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
          {reason ||
            'Guests can browse public campus discussions read-only. Sign in or create your Jotta account with Google to post, reply, vote, or access your courses.'}
        </p>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-violet)]" strokeWidth={2} />
          <span>
            Choose carefully at sign-up: both your <strong className="text-[var(--text-primary)]">school</strong> and{' '}
            <strong className="text-[var(--text-primary)]">academic level</strong> are permanently locked and cannot be changed anywhere in Jotta.
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void signIn('google')}
            className="jotta-btn-cyan min-h-[48px] w-full rounded-xl font-heading text-sm font-extrabold"
          >
            Continue with Google
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
          >
            Keep browsing read-only
          </button>
        </div>

        <p className="mt-3 text-center text-[11.5px] leading-relaxed text-[var(--text-muted)]">
          By continuing, you agree to our{' '}
          <Link href="/terms" onClick={onClose} className="font-semibold text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--accent-cyan)]">
            Terms
          </Link>
          ,{' '}
          <Link href="/privacy" onClick={onClose} className="font-semibold text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--accent-cyan)]">
            Privacy Policy
          </Link>
          , and{' '}
          <Link href="/rules" onClick={onClose} className="font-semibold text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--accent-cyan)]">
            Community Rules
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
