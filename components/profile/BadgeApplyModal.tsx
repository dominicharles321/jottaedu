'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  LoaderCircle,
  X,
} from 'lucide-react';
import type { CurrentUser } from '@/components/shell/types';
import type { BadgeApplicationEntry } from '@/lib/badgeApplications';
import type { AssignableCampusRole } from '@/lib/roles';

interface BadgeApplyModalProps {
  open: boolean;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onRequireAuth?: (reason: string) => void;
}

export function BadgeApplyModal({
  open,
  currentUser,
  onClose,
  onRequireAuth,
}: BadgeApplyModalProps) {
  const [selectedRoles, setSelectedRoles] = useState<AssignableCampusRole[]>(['COURSE_REP']);
  const [classSize, setClassSize] = useState('');
  const [coverageFocus, setCoverageFocus] = useState('');
  const [proof, setProof] = useState('');
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [latestApp, setLatestApp] = useState<BadgeApplicationEntry | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedNow, setSubmittedNow] = useState(false);

  const existingAssignedRoles: AssignableCampusRole[] = (
    currentUser?.badgeRoles && currentUser.badgeRoles.length > 0
      ? currentUser.badgeRoles
      : currentUser?.badgeRole
        ? [currentUser.badgeRole]
        : []
  ).filter((r): r is AssignableCampusRole => r === 'COURSE_REP' || r === 'REPORTER');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSubmittedNow(false);

    if (!currentUser) {
      return;
    }

    const defaultRole: AssignableCampusRole = !existingAssignedRoles.includes('COURSE_REP')
      ? 'COURSE_REP'
      : 'REPORTER';
    setSelectedRoles([defaultRole]);

    setLoadingStatus(true);
    fetch('/api/badges/apply', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { application?: BadgeApplicationEntry | null } | null) => {
        setLatestApp(json?.application ?? null);
      })
      .catch(() => null)
      .finally(() => setLoadingStatus(false));

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUser?.id]);

  if (!open) return null;

  const toggleRole = (role: AssignableCampusRole) => {
    if (existingAssignedRoles.includes(role)) return;
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]
    );
  };

  const hasBothBadges =
    existingAssignedRoles.includes('COURSE_REP') &&
    existingAssignedRoles.includes('REPORTER');

  const needsRep = selectedRoles.includes('COURSE_REP');
  const needsReporter = selectedRoles.includes('REPORTER');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || selectedRoles.length === 0) return;
    setSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/badges/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roles: selectedRoles,
          classSize: classSize.trim(),
          coverageFocus: coverageFocus.trim(),
          proof: proof.trim(),
        }),
      });
      if (res.status === 401) {
        onClose();
        onRequireAuth?.('Sign in with Google to apply for a campus verification badge.');
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        application?: BadgeApplicationEntry;
        error?: string;
      } | null;
      if (!res.ok) {
        if (data?.application) setLatestApp(data.application);
        throw new Error(data?.error ?? 'Could not submit application.');
      }
      if (data?.application) {
        setLatestApp(data.application);
      }
      setSubmittedNow(true);
      setClassSize('');
      setCoverageFocus('');
      setProof('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="badge-apply-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 px-3 pb-4 pt-10 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="jotta-slide-up max-h-[90vh] w-full max-w-[440px] overflow-y-auto rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="badge-apply-title"
              className="font-heading text-base font-extrabold text-[var(--text-primary)]"
            >
              Apply for a Badge
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Get verified to post department alerts or trending campus updates.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close badge application"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        {!currentUser?.profile ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-center">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Sign in and complete your student profile so we can attach your school, department, and level.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth?.('Sign in with Google to apply for a Course Rep or Campus Reporter badge.');
              }}
              className="jotta-btn-cyan inline-flex min-h-[42px] w-full items-center justify-center rounded-full font-heading text-xs font-extrabold"
            >
              Sign in to Apply
            </button>
          </div>
        ) : hasBothBadges ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-[var(--accent-cyan)]" aria-hidden="true" />
            <p className="font-heading text-sm font-bold">You already hold both badges</p>
            <p className="text-xs text-[var(--text-secondary)]">
              You&apos;re verified as both Course Rep and Campus Reporter for {currentUser.profile.schoolShort}.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="jotta-btn-cyan inline-flex min-h-[40px] w-full items-center justify-center rounded-full font-heading text-xs font-extrabold"
            >
              Done
            </button>
          </div>
        ) : loadingStatus ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--text-secondary)]">
            <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" aria-hidden="true" />
            Checking your status…
          </div>
        ) : latestApp?.status === 'PENDING' || submittedNow ? (
          <div className="mt-5 space-y-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <Clock className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
                Application under review
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Requested:{' '}
                <strong className="text-[var(--text-primary)]">
                  {(latestApp?.roles ?? selectedRoles)
                    .map((r) => (r === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter'))
                    .join(' + ')}
                </strong>
                . Admin reviews proof manually before granting badges.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="jotta-btn-cyan inline-flex min-h-[42px] w-full items-center justify-center rounded-full font-heading text-xs font-extrabold"
            >
              Got it
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            {latestApp?.status === 'REJECTED' && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-500">
                <p className="font-bold">Previous request not approved</p>
                {latestApp.adminNote && (
                  <p className="mt-0.5 leading-relaxed">{latestApp.adminNote}</p>
                )}
              </div>
            )}

            <div className="border-b border-[var(--border-hairline)] pb-3 text-xs text-[var(--text-secondary)]">
              Applying as{' '}
              <span className="font-bold text-[var(--text-primary)]">
                @{currentUser.profile.nickname}
              </span>{' '}
              · {currentUser.profile.schoolShort} · {currentUser.profile.department} ·{' '}
              {currentUser.profile.level.replace(/^L/, '')}L
            </div>

            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Choose badge(s)
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={existingAssignedRoles.includes('COURSE_REP')}
                  aria-pressed={selectedRoles.includes('COURSE_REP')}
                  onClick={() => toggleRole('COURSE_REP')}
                  className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors disabled:opacity-45 ${
                    selectedRoles.includes('COURSE_REP')
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]'
                  }`}
                >
                  <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Course Rep
                    <span className="block text-[10.5px] font-normal opacity-80">
                      {existingAssignedRoles.includes('COURSE_REP')
                        ? 'Already active'
                        : 'Notices & lectures'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  disabled={existingAssignedRoles.includes('REPORTER')}
                  aria-pressed={selectedRoles.includes('REPORTER')}
                  onClick={() => toggleRole('REPORTER')}
                  className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors disabled:opacity-45 ${
                    selectedRoles.includes('REPORTER')
                      ? 'border-violet-500 bg-violet-500/15 text-violet-400'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]'
                  }`}
                >
                  <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Campus Reporter
                    <span className="block text-[10.5px] font-normal opacity-80">
                      {existingAssignedRoles.includes('REPORTER')
                        ? 'Already active'
                        : 'Gist, events & breaking'}
                    </span>
                  </span>
                </button>
              </div>
            </fieldset>

            {needsRep && (
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Class size / section
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={classSize}
                  onChange={(e) => setClassSize(e.target.value)}
                  placeholder="e.g. ~180 students · Group A"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs font-normal normal-case tracking-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </label>
            )}

            {needsReporter && (
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                What will you cover?
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={coverageFocus}
                  onChange={(e) => setCoverageFocus(e.target.value)}
                  placeholder="e.g. Campus events, hostel gist, sports & breaking news"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs font-normal normal-case tracking-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </label>
            )}

            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Verification proof
              <textarea
                required
                minLength={15}
                maxLength={400}
                rows={3}
                value={proof}
                onChange={(e) => setProof(e.target.value)}
                placeholder={
                  needsRep
                    ? 'How can we verify you? e.g. faculty/dept group admin name, coursemate @handle who can vouch, or student office.'
                    : 'Share sample campus stories, your active @handle, or how you verify news before posting.'
                }
                className="mt-1.5 w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs font-normal normal-case tracking-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </label>

            {error && (
              <p role="alert" className="flex items-start gap-1.5 text-xs font-semibold text-rose-500">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 text-xs font-bold text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || selectedRoles.length === 0}
                className="jotta-btn-cyan inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full px-4 font-heading text-xs font-extrabold disabled:opacity-55"
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Sending…
                  </>
                ) : (
                  'Submit Request'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
