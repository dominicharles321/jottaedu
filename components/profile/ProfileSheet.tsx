'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import {
  AlertCircle,
  BadgeCheck,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  LoaderCircle,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sun,
  Ticket,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { CurrentUser } from '@/components/shell/types';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { compressYardImage, validateYardImageFile } from '@/components/yard/imageUtils';

interface ProfileSheetProps {
  open: boolean;
  isDarkMode: boolean;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onToggleTheme: () => void;
  onProfileUpdated: () => void;
  onGoToPass: () => void;
  onApplyBadge?: () => void;
}

export function ProfileSheet({
  open,
  isDarkMode,
  currentUser,
  onClose,
  onToggleTheme,
  onProfileUpdated,
  onGoToPass,
  onApplyBadge,
}: ProfileSheetProps) {
  const profile = currentUser?.profile ?? null;
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatarUrl ?? null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarNote, setAvatarNote] = useState('');
  const [avatarImgBroken, setAvatarImgBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setBio(profile.bio ?? '');
    setAvatarUrl(profile.avatarUrl ?? null);
    setAvatarImgBroken(false);
    setError('');
    setSavedMsg('');
    setAvatarError('');
    setAvatarNote('');
    setCopiedRef(false);
  }, [open, profile]);

  if (!open || !currentUser || !profile) return null;

  const initials = profile.nickname.slice(0, 2).toUpperCase();
  const hasChanges = bio.trim() !== (profile.bio ?? '').trim();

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
        body: JSON.stringify({ bio }),
      });
      const result = (await response.json()) as {
        profile?: { bio: string };
        error?: string;
      };
      if (!response.ok || !result.profile) {
        throw new Error(result.error ?? 'Could not save profile changes.');
      }
      setBio(result.profile.bio);
      setSavedMsg('Profile updated.');
      onProfileUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || avatarBusy) return;

    setAvatarBusy(true);
    setAvatarError('');
    setAvatarNote('');
    let tempPreviewUrl: string | null = null;
    try {
      validateYardImageFile(file);
      const compressed = await compressYardImage(file);
      tempPreviewUrl = compressed.previewUrl;
      const formData = new FormData();
      formData.append('image', compressed.file);
      formData.append('width', String(compressed.width));
      formData.append('height', String(compressed.height));

      const response = await fetch('/api/profile/avatar', {
        method: 'POST',
        body: formData,
      });
      const result = (await response.json()) as {
        ok?: boolean;
        avatarUrl?: string;
        error?: string;
      };
      if (!response.ok || !result.avatarUrl) {
        throw new Error(result.error ?? 'Could not upload profile photo.');
      }
      setAvatarUrl(result.avatarUrl);
      setAvatarImgBroken(false);
      setAvatarNote('Profile photo updated.');
      onProfileUpdated();
    } catch (cause) {
      setAvatarError(cause instanceof Error ? cause.message : 'Could not upload profile photo.');
    } finally {
      if (tempPreviewUrl) URL.revokeObjectURL(tempPreviewUrl);
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (avatarBusy || !avatarUrl) return;
    setAvatarBusy(true);
    setAvatarError('');
    setAvatarNote('');
    try {
      const response = await fetch('/api/profile/avatar', { method: 'DELETE' });
      const result = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not remove profile photo.');
      }
      setAvatarUrl(null);
      setAvatarNote('Profile photo removed.');
      onProfileUpdated();
    } catch (cause) {
      setAvatarError(cause instanceof Error ? cause.message : 'Could not remove profile photo.');
    } finally {
      setAvatarBusy(false);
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
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Upload profile photo"
                    className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--accent-cyan)] font-heading text-lg font-extrabold text-[var(--accent-cyan-fg)] transition-opacity hover:opacity-90 disabled:opacity-65"
                  >
                    {avatarUrl && !avatarImgBroken ? (
                      <img
                        src={avatarUrl}
                        alt={`@${profile.nickname}`}
                        onError={() => setAvatarImgBroken(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                    {avatarBusy && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-white">
                        <LoaderCircle className="h-5 w-5 animate-spin" />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Change photo"
                    className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]"
                  >
                    <Camera className="h-3 w-3" strokeWidth={2.4} />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleAvatarPick(e)}
                    className="hidden"
                  />
                </div>
                <div className="min-w-0">
                  <h2 id="profile-sheet-title" className="truncate font-heading text-lg font-extrabold">
                    @{profile.nickname}
                  </h2>
                  <p className="truncate text-xs text-[var(--text-secondary)]">
                    {profile.department} · {profile.level.replace(/^L/, '')}L
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-bold text-[var(--accent-cyan)] hover:underline disabled:opacity-50"
                    >
                      {avatarBusy ? 'Uploading…' : avatarUrl ? 'Change photo' : 'Add photo'}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => void handleAvatarRemove()}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--text-muted)] hover:text-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-violet)]">
                <Lock className="h-3 w-3" strokeWidth={2.2} />
                {profile.schoolShort}
              </span>
            </div>

            {avatarError && (
              <p className="flex items-start gap-1.5 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {avatarError}
              </p>
            )}
            {avatarNote && (
              <p className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-cyan-tint)] px-3 py-2 text-xs font-bold text-[var(--accent-cyan)]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {avatarNote}
              </p>
            )}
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
                <span className="font-semibold text-[var(--text-secondary)]">School &amp; Level</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-violet)]">
                  <Lock className="h-3 w-3" strokeWidth={2.2} />
                  Locked after sign-up
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <div className="flex min-h-[46px] items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-medium text-[var(--text-muted)]">University</span>
                    <span className="block truncate font-heading text-xs font-extrabold text-[var(--text-primary)]">
                      {profile.schoolShort}
                    </span>
                  </div>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={2} />
                </div>
                <div className="flex min-h-[46px] items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-medium text-[var(--text-muted)]">Level</span>
                    <span className="block truncate font-heading text-xs font-extrabold tabular-nums text-[var(--text-primary)]">
                      {profile.level.replace(/^L/, '')}L
                    </span>
                  </div>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={2} />
                </div>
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

          <div className="rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-violet)]">
                  <Gift className="h-3.5 w-3.5" strokeWidth={2.2} />
                  Invite &amp; Earn +7 Free Days
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Share your code <strong className="text-[var(--text-primary)]">@{profile.nickname}</strong>. When a friend joins &amp; unlocks their first Pass, you get +7 days &amp; +100 XP.
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-[11.5px] font-semibold text-[var(--text-primary)]">
                {typeof window !== 'undefined' ? `${window.location.origin}/?ref=${profile.nickname}` : `/?ref=${profile.nickname}`}
              </code>
              <button
                type="button"
                onClick={() => {
                  const link =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/?ref=${encodeURIComponent(profile.nickname)}`
                      : `/?ref=${encodeURIComponent(profile.nickname)}`;
                  void navigator.clipboard?.writeText(link).then(() => {
                    setCopiedRef(true);
                    window.setTimeout(() => setCopiedRef(false), 2000);
                  }).catch(() => null);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold text-[var(--accent-cyan)] border border-[var(--border-hairline)]"
              >
                {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedRef ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="space-y-1 border-t border-[var(--border-hairline)] pt-3">
            {onApplyBadge && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onApplyBadge();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
              >
                <BadgeCheck className="h-4 w-4 text-emerald-500" strokeWidth={2.2} aria-hidden="true" />
                Apply for Course Rep / Reporter Badge
              </button>
            )}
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
                try {
                  window.localStorage.removeItem('jotta-bootstrap-cache-v1');
                } catch {
                  // ignore
                }
                onClose();
                void signOut();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--accent-violet)] hover:bg-[var(--accent-violet-tint)]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>

            <PWAInstallButton variant="row" onAction={onClose} />

            <div className="flex items-center justify-center gap-4 pt-2 text-[11.5px] font-medium text-[var(--text-muted)]">
              <Link href="/terms" onClick={onClose} className="hover:text-[var(--accent-cyan)]">
                Terms
              </Link>
              <Link href="/privacy" onClick={onClose} className="hover:text-[var(--accent-cyan)]">
                Privacy
              </Link>
              <Link href="/rules" onClick={onClose} className="hover:text-[var(--accent-cyan)]">
                Rules
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
