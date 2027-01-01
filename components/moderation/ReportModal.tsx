'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flag, LoaderCircle, X } from 'lucide-react';
import { REPORT_REASONS, type ReportTargetInput } from '@/lib/reportConstants';

interface ReportModalProps {
  target: ReportTargetInput | null;
  onClose: () => void;
  onSubmitted?: (result: { target: ReportTargetInput; autoHidden: boolean }) => void;
  onRequireAuth?: (reason: string) => void;
}

export function ReportModal({
  target,
  onClose,
  onSubmitted,
  onRequireAuth,
}: ReportModalProps) {
  const [selectedReason, setSelectedReason] = useState<string>(REPORT_REASONS[0].label);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ autoHidden: boolean } | null>(null);

  useEffect(() => {
    if (!target) return;
    setSelectedReason(
      target.targetType === 'CAMPUS_UPDATE'
        ? 'Wrong info / inaccurate'
        : target.targetType === 'USER'
          ? 'Impersonating Course Rep'
          : REPORT_REASONS[0].label
    );
    setDetails('');
    setError('');
    setDone(null);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || done) return;
    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: target.targetType,
          targetId: target.targetId,
          reason: selectedReason,
          details: details.trim() || undefined,
        }),
      });

      if (response.status === 401) {
        onClose();
        onRequireAuth?.('Sign in with Google to report inaccurate or abusive content.');
        return;
      }

      const data = (await response.json().catch(() => null)) as {
        error?: string;
        autoHidden?: boolean;
      } | null;

      if (!response.ok) {
        throw new Error(data?.error ?? 'Could not submit report.');
      }

      const autoHidden = Boolean(data?.autoHidden);
      setDone({ autoHidden });
      onSubmitted?.({ target, autoHidden });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="jotta-report-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 px-3 pb-4 pt-12 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="jotta-slide-up w-full max-w-[420px] overflow-hidden rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="jotta-report-title"
              className="flex items-center gap-2 font-heading text-base font-extrabold text-[var(--text-primary)]"
            >
              <Flag className="h-4 w-4 text-rose-500" strokeWidth={2.2} aria-hidden="true" />
              Report {target.label}
            </h3>
            {target.preview && (
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                {target.preview}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close report dialog"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="mt-5 space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <CheckCircle2 className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
                Report sent for review
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {done.autoHidden
                  ? 'Multiple students flagged this item, so it has been hidden automatically until Admin reviews it.'
                  : 'Thank you for keeping campus updates accurate. Admin can review this and revoke badges if needed.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="jotta-btn-cyan inline-flex min-h-[42px] w-full items-center justify-center rounded-full font-heading text-xs font-extrabold"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                What&apos;s wrong?
              </legend>
              <div className="space-y-1.5">
                {REPORT_REASONS.map((reason) => {
                  const active = selectedReason === reason.label;
                  return (
                    <button
                      key={reason.id}
                      type="button"
                      onClick={() => setSelectedReason(reason.label)}
                      aria-pressed={active}
                      className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)] hover:border-[var(--accent-cyan)]/40'
                      }`}
                    >
                      <span>{reason.label}</span>
                      <span
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 rounded-full border ${
                          active
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan)]'
                            : 'border-[var(--text-muted)]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Extra context (optional)
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder="e.g. Correct venue is LT2, or this account is not our 200L Course Rep."
                className="mt-1.5 w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs font-normal normal-case tracking-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </label>

            {error && (
              <p role="alert" className="text-xs font-semibold text-rose-500">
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
                disabled={submitting}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 px-4 font-heading text-xs font-extrabold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Submitting…
                  </>
                ) : (
                  'Submit Report'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
