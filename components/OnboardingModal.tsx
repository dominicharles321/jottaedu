'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';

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

export function OnboardingModal({ schools, isDarkMode, onComplete }: OnboardingModalProps) {
  const [schoolId, setSchoolId] = useState('');
  const [department, setDepartment] = useState('');
  const [level, setLevel] = useState<(typeof levels)[number]['value']>('L100');
  const [nickname, setNickname] = useState('');
  const [nicknameState, setNicknameState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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

  const fieldClass = `mt-1.5 w-full rounded-xl border px-3.5 py-3 text-sm outline-none transition focus:ring-2 ${
    isDarkMode
      ? 'border-[#1E2534] bg-[#19202E] text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#38BDF8] focus:ring-[#38BDF8]/20'
      : 'border-[#E2E8F0] bg-white text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0284C7] focus:ring-[#0284C7]/20'
  }`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolId, department, level, nickname }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not save your profile.');
      onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
      <section
        aria-labelledby="onboarding-title"
        aria-modal="true"
        className={`max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border p-6 shadow-2xl ${
          isDarkMode
            ? 'border-[#1E2534] bg-[#121722] text-[#F8FAFC]'
            : 'border-[#E2E8F0] bg-[#F4F6F9] text-[#0F172A]'
        }`}
        role="dialog"
      >
        <p className={`text-xs font-bold uppercase tracking-[0.16em] ${isDarkMode ? 'text-[#38BDF8]' : 'text-[#0284C7]'}`}>
          Your student profile
        </p>
        <h1 id="onboarding-title" className="mt-2 font-heading text-2xl font-extrabold tracking-tight">
          Get started with Jotta
        </h1>
        <p className={`mt-2 text-sm leading-6 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
          Add your campus and course details to join your student community.
        </p>

        <form className="mt-5 space-y-4" onSubmit={submit}>
          <label className="block text-xs font-semibold">
            School
            <select className={fieldClass} value={schoolId} onChange={(event) => setSchoolId(event.target.value)} required>
              <option value="">Choose your school</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>{school.name} ({school.short})</option>
              ))}
            </select>
            <span className={`mt-1 block text-[11px] font-normal ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
              Cannot be changed after sign-up to keep campus spaces verified.
            </span>
          </label>

          <label className="block text-xs font-semibold">
            Department
            <input
              className={fieldClass}
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              minLength={2}
              maxLength={80}
              placeholder="e.g. Public Health"
              required
            />
          </label>

          <label className="block text-xs font-semibold">
            Academic level
            <select className={fieldClass} value={level} onChange={(event) => setLevel(event.target.value as (typeof levels)[number]['value'])} required>
              {levels.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <span className={`mt-1 block text-[11px] font-normal ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
              You can update your level up to twice per month.
            </span>
          </label>

          <label className="block text-xs font-semibold">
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
              className={`mt-1.5 block text-xs ${
                nicknameState === 'available'
                  ? 'text-sky-500'
                  : nicknameState === 'taken'
                    ? 'text-rose-500'
                    : isDarkMode
                      ? 'text-[#A1A8B3]'
                      : 'text-[#475569]'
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

          {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-500" role="alert">{error}</p>}

          <button
            className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-opacity disabled:cursor-not-allowed disabled:opacity-50 ${
              isDarkMode ? 'bg-[#38BDF8] text-[#04131E]' : 'bg-[#0284C7] text-white'
            }`}
            disabled={submitting || !schoolId || nicknameState === 'taken'}
            type="submit"
          >
            {submitting && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
            {submitting ? 'Saving profile…' : 'Continue'}
          </button>
        </form>
      </section>
    </div>
  );
}
