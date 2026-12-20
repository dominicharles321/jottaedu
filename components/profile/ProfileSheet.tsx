'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  LoaderCircle,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sun,
  Ticket,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { CurrentUser } from '@/components/shell/types';

interface ProfileSheetProps {
  open: boolean;
  isDarkMode: boolean;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onToggleTheme: () => void;
  onProfileUpdated: () => void;
  onGoToPass: () => void;
}

const LEVELS = [
  { value: 'L100', label: '100L' },
  { value: 'L200', label: '200L' },
  { value: 'L300', label: '300L' },
  { value: 'L400', label: '400L' },
] as const;

export function ProfileSheet({
  open,
  isDarkMode,
  currentUser,
  onClose,
  onToggleTheme,
  onProfileUpdated,
  onGoToPass,
}: ProfileSheetProps) {
  const profile = currentUser?.profile ?? null;
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [level, setLevel] = useState<'L100' | 'L200' | 'L300' | 'L400'>(profile?.level ?? 'L100');
  const [levelChangesRemaining, setLevelChangesRemaining] = useState<number>(
    profile?.levelChangesRemaining ?? 2
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!open || !profile) return;
    setBio(profile.bio ?? '');
    setLevel(profile.level);
    setLevelChangesRemaining(profile.levelChangesRemaining ?? 2);
    setError('');
    setSavedMsg('');
  }, [open, profile]);

  if (!open || !currentUser || !profile) return null;

  const initials = profile.nickname.slice(0, 2).toUpperCase();
  const hasLevelChange = level !== profile.level;
  const hasChanges = bio.trim() !== (profile.bio ?? '').trim() || hasLevelChange;

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasChanges || saving) return;
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bio, level }),
      });
      const result = (await response.json()) as {
        profile?: { bio: string; level: 'L100' | 'L200' | 'L300' | 'L400'; levelChangesRemaining: number };
        error?: string;
      };
      if (!response.ok || !result.profile) {
        throw new Error(result.error ?? 'Could not save profile changes.');
      }
      setBio(result.profile.bio);
      setLevel(result.profile.level);
      setLevelChangesRemaining(result.profile.levelChangesRemaining);
      setSavedMsg('Profile updated.');
      onProfileUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-sheet-title"
      onClick={onClose}
    >
      <div
        className="jotta-slide-up max-h-[90vh] w-full max-w-[420px] overflow-y-auto rounded-t-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] sm:rounded-[22px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
            Student Profile
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
          >
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        <div className="space-y-4 p-4 pb-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] font-heading text-lg font-extrabold text-[var(--accent-cyan-fg)]">
                {initials}
              </div>
              <div className="min-w-0">
                <h2 id="profile-sheet-title" className="truncate font-heading text-lg font-extrabold">
                  @{profile.nickname}
                </h2>
                <p className="truncate text-xs text-[var(--text-secondary)]">
                  {profile.department} · {profile.level.replace(/^L/, '')}L
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-violet)]">
              <Lock className="h-3 w-3" strokeWidth={2.2} />
              {profile.schoolShort}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Points', value: String(profile.totalPoints), icon: Trophy, tone: 'text-[var(--accent-violet)]' },
              { label: 'Streak', value: `${profile.streakDays}d`, icon: Zap, tone: 'text-[var(--accent-cyan)]' },
              { label: 'Pass', value: currentUser.passStatus.hasActivePass ? 'Active' : 'Free', icon: Ticket, tone: 'text-[var(--accent-cyan)]' },
            ].map(({ label, value, icon: Icon, tone }) => (
              <div
                key={label}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-center"
              >
                <Icon className={`mx-auto h-4 w-4 ${tone}`} strokeWidth={2.2} />
                <p className="mt-1 font-heading text-sm font-extrabold tabular-nums">{value}</p>
                <p className="text-[10px] font-medium text-[var(--text-secondary)]">{label}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleSave} className="space-y-3">
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Bio
              <textarea
                rows={2}
                maxLength={160}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                placeholder="Short campus bio"
                className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </label>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">Academic Level</span>
                <span className="font-semibold tabular-nums text-[var(--accent-violet)]">
                  {levelChangesRemaining} of 2 edits left this month
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {LEVELS.map((item) => {
                  const active = level === item.value;
                  const disabled = levelChangesRemaining <= 0 && item.value !== profile.level;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      disabled={disabled}
                      onClick={() => setLevel(item.value)}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold tabular-nums transition-colors disabled:opacity-45 ${
                        active
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className="flex items-start gap-1.5 rounded-xl bg-[var(--accent-violet-tint)] px-3 py-2 text-xs font-semibold text-[var(--accent-violet)]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </p>
            )}
            {savedMsg && (
              <p className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-cyan-tint)] px-3 py-2 text-xs font-bold text-[var(--accent-cyan)]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {savedMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={!hasChanges || saving}
              className="jotta-btn-cyan flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-heading text-sm font-extrabold disabled:opacity-45"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Save Changes
            </button>
          </form>

          <div className="space-y-1 border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold hover:bg-[var(--bg-surface-sub)]"
            >
              {isDarkMode ? <Sun className="h-4 w-4 text-[var(--accent-cyan)]" /> : <Moon className="h-4 w-4 text-[var(--accent-violet)]" />}
              {isDarkMode ? 'Switch to Daylight Mode' : 'Switch to Midnight Mode'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToPass();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold hover:bg-[var(--bg-surface-sub)]"
            >
              <Ticket className="h-4 w-4" />
              Manage Pass &amp; Receipts
            </button>
            <Link
              href="/cgpa"
              onClick={onClose}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold hover:bg-[var(--bg-surface-sub)]"
            >
              <Calculator className="h-4 w-4" />
              CGPA Calculator
            </Link>
            {currentUser.role === 'ADMIN' && (
              <Link
                href="/admin"
                onClick={onClose}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-bold text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan-tint)]"
              >
                <Shield className="h-4 w-4" />
                Admin Command Center
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                void signOut();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--accent-violet)] hover:bg-[var(--accent-violet-tint)]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
