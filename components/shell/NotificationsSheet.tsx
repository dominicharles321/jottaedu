'use client';

import Link from 'next/link';
import { LogOut, Shield, UserRound, X } from 'lucide-react';
import type { CampusUpdate } from '@/components/feed/CampusUpdates';

interface NotificationsSheetProps {
  open: boolean;
  updates: CampusUpdate[];
  email: string | null;
  nickname: string | null;
  isAdmin: boolean;
  isSignedIn: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function NotificationsSheet({
  open,
  updates,
  email,
  nickname,
  isAdmin,
  isSignedIn,
  onClose,
  onSignIn,
  onSignOut,
}: NotificationsSheetProps) {
  if (!open) return null;

  return (
    <div className="anim-fade fixed inset-0 z-50 flex justify-center bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Notifications and account"
        onClick={(event) => event.stopPropagation()}
        className="anim-sheet mt-auto max-h-[80vh] w-full max-w-app overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-surface"
      >
        <div className="flex h-12 items-center justify-between border-b border-line px-4">
          <h2 className="font-heading text-sm font-extrabold text-fg">Notifications</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="press p-2 text-fg-2">
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        <ul className="divide-y divide-line">
          {updates.slice(0, 4).map((update) => (
            <li key={update.id} className="px-4 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-fg-3">
                <span className="rounded-full bg-violet-tint px-2 py-0.5 text-violet">{update.schoolShort}</span>
                {update.source} · {update.time}
              </p>
              <p className="mt-1 text-sm font-semibold leading-snug text-fg">{update.title}</p>
            </li>
          ))}
          {updates.length === 0 && <li className="px-4 py-6 text-center text-sm text-fg-2">You&apos;re all caught up.</li>}
        </ul>

        <div className="space-y-2 border-t border-line p-4">
          {isSignedIn ? (
            <>
              <p className="truncate text-xs text-fg-2">
                Signed in as <span className="font-semibold text-fg">{nickname ? `@${nickname}` : email}</span>
              </p>
              {isAdmin && (
                <Link
                  href="/admin"
                  onClick={onClose}
                  className="flex h-11 items-center gap-2 rounded-xl border border-line bg-sub px-3 text-sm font-semibold text-fg"
                >
                  <Shield className="h-4 w-4" strokeWidth={2} /> Admin Dashboard
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="flex h-11 w-full items-center gap-2 rounded-xl border border-line bg-sub px-3 text-sm font-semibold text-fg"
              >
                <LogOut className="h-4 w-4" strokeWidth={2} /> Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="press flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-neon text-sm font-bold text-neon-fg"
            >
              <UserRound className="h-4 w-4" strokeWidth={2.2} /> Sign in with Google
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
