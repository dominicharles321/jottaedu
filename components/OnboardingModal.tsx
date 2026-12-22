'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { signOut } from 'next-auth/react';
import { LoaderCircle, Lock, LogOut } from 'lucide-react';

interface OnboardingSchool {
  id: string;
  short: string;
  name: string;
}

interface OnboardingModalProps {
  schools: OnboardingSchool[];
  isDarkMode: boolean;
  onComplete: () => void;
}

const levels = [
  { value: 'L100', label: '100L' },
  { value: 'L200', label: '200L' },
  { value: 'L300', label: '300L' },
  { value: 'L400', label: '400L' },
] as const;

type LevelValue = (typeof levels)[number]['value'];

export function OnboardingModal({ schools, onComplete }: OnboardingModalProps) {
  const [schoolId, setSchoolId] = useState('');
  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [level, setLevel] = useState<LevelValue | ''>('');
  const [nickname, setNickname] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [confirmedPermanent, setConfirmedPermanent] = useState(false);
  const [nicknameState, setNicknameState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      const savedRef = window.localStorage.getItem('jotta-referral-code')?.trim().replace(/^@/, '') ?? '';
      if (/^[a-zA-Z0-9_]{3,20}$/.test(savedRef)) {
        setReferralCode(savedRef);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/departments', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { departments?: string[] }) => {
        if (active && Array.isArray(data.departments)) {
          setDepartments(data.departments);
        }
      })
      .catch(() => {
        // Fallback options stay empty until retry; user can still refresh
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const value = nickname.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(value)) {
      setNicknameState('idle');
      return;
    }

    let active = true;
    setNicknameState('checking');
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/onboarding?nickname=${encodeURIComponent(value)}`, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Could not check nickname availability.');
        const result = (await response.json()) as { available: boolean };
        if (active) setNicknameState(result.available ? 'available' : 'taken');
      } catch {
        if (active) setNicknameState('idle');
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [nickname]);

  const fieldClass =
    'mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent-cyan)]';

  const selectedSchoolObj = schools.find((s) => s.id === schoolId) ?? null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!schoolId) {
      setError('Choose your university first.');
      return;
    }
    if (!level) {
      setError('Select your academic level first.');
      return;
    }
    if (!confirmedPermanent) {
      setError('Please confirm that your school and academic level are permanent.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const cleanReferral = referralCode.trim().replace(/^@/, '');
      const response = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId,
          department: department.trim(),
          level,
          nickname: nickname.trim(),
          ...(cleanReferral ? { referralCode: cleanReferral } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not save your profile.');
      try {
        window.localStorage.removeItem('jotta-referral-code');
      } catch {
        // ignore storage errors
      }
      onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/85 p-3.5 py-6 sm:items-center"
      style={{ overscrollBehaviorY: 'contain' }}
    >
      <section
        aria-labelledby="onboarding-title"
        aria-modal="true"
        className="jotta-slide-up jotta-sheen-surface my-auto w-full max-w-[400px] rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-cyan)]">
              Your student profile
            </p>
            <h1 id="onboarding-title" className="mt-1 font-heading text-[21px] font-extrabold leading-tight tracking-tight">
              Get started with Jotta
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="jotta-press inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            aria-label="Sign out and switch Google account"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={2} />
            Switch
          </button>
        </div>

        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Set your university and level once to unlock your campus spaces and courses.
        </p>

        <form className="mt-4 space-y-3.5" onSubmit={submit}>
          <label className="block text-xs font-semibold text-[var(--text-primary)]">
            <span className="inline-flex items-center gap-1.5">
              School
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-violet)]">
                <Lock className="h-2.5 w-2.5" strokeWidth={2.4} />
                Permanent
              </span>
            </span>
            <select
              className={`${fieldClass} pr-8`}
              value={schoolId}
              onChange={(event) => setSchoolId(event.target.value)}
              required
            >
              <option value="">Choose your school</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name} ({school.short})
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] font-normal text-[var(--text-secondary)]">
              Locked permanently once you finish sign-up.
            </span>
          </label>

          <label className="block text-xs font-semibold text-[var(--text-primary)]">
            Department
            <select
              className={`${fieldClass} pr-8`}
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              required
            >
              <option value="">Choose your department</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] font-normal text-[var(--text-secondary)]">
              Curated list managed by Jotta so everyone matches the right courses.
            </span>
          </label>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
              <span className="inline-flex items-center gap-1.5">
                Academic level
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-violet)]">
                  <Lock className="h-2.5 w-2.5" strokeWidth={2.4} />
                  Permanent
                </span>
              </span>
              {level && (
                <span className="font-bold tabular-nums text-[var(--accent-cyan)]">
                  {level.replace(/^L/, '')}L selected
                </span>
              )}
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Academic level">
              {levels.map((item) => {
                const active = level === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setLevel(item.value)}
                    className={`jotta-press min-h-[42px] rounded-xl border text-xs font-extrabold tabular-nums transition-colors ${
                      active
                        ? 'jotta-btn-cyan border-transparent'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)] hover:border-[var(--accent-cyan)]/50'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <span className="mt-1 block text-[11px] font-normal text-[var(--text-secondary)]">
              Cannot be changed after sign-up — not in your profile or courses.
            </span>
          </div>

          <label className="block text-xs font-semibold text-[var(--text-primary)]">
            Nickname
            <input
              className={fieldClass}
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              minLength={3}
              maxLength={20}
              pattern="[a-zA-Z0-9_]{3,20}"
              autoComplete="nickname"
              placeholder="Choose a nickname"
              required
            />
            <span
              aria-live="polite"
              className={`mt-1 block text-[11.5px] font-medium ${
                nicknameState === 'available'
                  ? 'text-[var(--accent-cyan)]'
                  : nicknameState === 'taken'
                    ? 'text-rose-400'
                    : 'text-[var(--text-secondary)]'
              }`}
            >
              {nicknameState === 'checking'
                ? 'Checking availability…'
                : nicknameState === 'available'
                  ? 'Nickname is available.'
                  : nicknameState === 'taken'
                    ? 'That nickname is already taken.'
                    : '3–20 letters, numbers, or underscores.'}
            </span>
          </label>

          <label className="block text-xs font-semibold text-[var(--text-primary)]">
            Friend referral nickname <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            <input
              className={fieldClass}
              value={referralCode}
              onChange={(event) => setReferralCode(event.target.value)}
              maxLength={21}
              placeholder="e.g. tobi_greatife"
            />
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={confirmedPermanent}
              onChange={(event) => setConfirmedPermanent(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-cyan)]"
              required
            />
            <span>
              I confirm <strong>{selectedSchoolObj ? selectedSchoolObj.short : 'my school'}</strong> and{' '}
              <strong>{level ? `${level.replace(/^L/, '')}L` : 'my academic level'}</strong> are correct.
              Neither can be changed anywhere in Jotta after sign-up.
            </span>
          </label>

          {error && (
            <p
              className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2.5 text-xs font-semibold text-rose-400"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            className="jotta-btn-cyan flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl py-3 font-heading text-sm font-extrabold disabled:cursor-not-allowed disabled:opacity-50"
            disabled={submitting || !schoolId || !level || !confirmedPermanent || nicknameState === 'taken'}
            type="submit"
          >
            {submitting && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
            {submitting ? 'Saving & locking profile…' : 'Confirm & Continue'}
          </button>
        </form>
      </section>
    </div>
  );
}
