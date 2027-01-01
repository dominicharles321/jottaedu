'use client';

import { BadgeCheck, Flame, GraduationCap, ShieldCheck } from 'lucide-react';
import { ROLE_BADGE_META, type CampusBadgeRole } from '@/lib/roles';

interface VerificationBadgeProps {
  role: CampusBadgeRole | null | undefined;
  /** Shows the short text pill alongside the icon (e.g., "Course Rep") */
  showLabel?: boolean;
  /** Optional custom scope text (e.g., "CSC 100L") */
  customLabel?: string | null;
  size?: 'sm' | 'md';
}

export function VerificationBadge({
  role,
  showLabel = false,
  customLabel,
  size = 'sm',
}: VerificationBadgeProps) {
  if (!role) return null;
  const meta = ROLE_BADGE_META[role];
  const iconSize = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  if (!showLabel) {
    if (role === 'OFFICIAL') {
      return (
        <ShieldCheck
          className={`${iconSize} shrink-0 fill-[var(--accent-cyan)] text-[var(--bg-surface)]`}
          strokeWidth={2.2}
          aria-label={meta.label}
        />
      );
    }
    if (role === 'COURSE_REP') {
      return (
        <BadgeCheck
          className={`${iconSize} shrink-0 fill-[var(--accent-positive)] text-[var(--bg-surface)]`}
          strokeWidth={2.2}
          aria-label={meta.label}
        />
      );
    }
    return (
      <BadgeCheck
        className={`${iconSize} shrink-0 fill-[var(--accent-violet)] text-[var(--bg-surface)]`}
        strokeWidth={2.2}
        aria-label={meta.label}
      />
    );
  }

  const toneClass =
    role === 'OFFICIAL'
      ? 'border-[var(--accent-cyan)]/45 bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
      : role === 'COURSE_REP'
        ? 'border-[var(--accent-positive)]/45 bg-[var(--accent-positive-tint)] text-[var(--accent-positive)]'
        : 'border-[var(--accent-violet)]/45 bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]';

  const Icon =
    role === 'OFFICIAL' ? ShieldCheck : role === 'COURSE_REP' ? GraduationCap : Flame;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none whitespace-nowrap ${toneClass}`}
      title={meta.description}
    >
      <Icon className="h-3 w-3 shrink-0" strokeWidth={2.4} />
      <span>{customLabel?.trim() || meta.shortLabel}</span>
    </span>
  );
}

interface VerificationBadgesProps {
  roles?: ReadonlyArray<CampusBadgeRole> | null;
  fallbackRole?: CampusBadgeRole | null;
  showLabel?: boolean;
  size?: 'sm' | 'md';
}

export function VerificationBadges({
  roles,
  fallbackRole,
  showLabel = false,
  size = 'sm',
}: VerificationBadgesProps) {
  const list =
    roles && roles.length > 0
      ? Array.from(new Set(roles))
      : fallbackRole
        ? [fallbackRole]
        : [];
  if (list.length === 0) return null;

  return (
    <span className="inline-flex shrink-0 flex-wrap items-center gap-1">
      {list.map((role) => (
        <VerificationBadge key={role} role={role} showLabel={showLabel} size={size} />
      ))}
    </span>
  );
}
