import { normalizeAssignableRoles, type AssignableCampusRole } from '@/lib/roles';

export const BADGE_APPLICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type BadgeApplicationStatus = (typeof BADGE_APPLICATION_STATUSES)[number];

export interface BadgeApplicationEntry {
  id: string;
  userId: string;
  nickname: string;
  schoolShort: string;
  department: string;
  level: string;
  roles: AssignableCampusRole[];
  classSize: string;
  proof: string;
  coverageFocus: string;
  status: BadgeApplicationStatus;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export function isBadgeApplicationStatus(value: unknown): value is BadgeApplicationStatus {
  return value === 'PENDING' || value === 'APPROVED' || value === 'REJECTED';
}

export function sanitizeBadgeApplications(raw: unknown): BadgeApplicationEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean: BadgeApplicationEntry[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const userId = typeof row.userId === 'string' ? row.userId.trim() : '';
    const nickname = typeof row.nickname === 'string' ? row.nickname.trim() : '';
    const schoolShort = typeof row.schoolShort === 'string' ? row.schoolShort.trim().toUpperCase() : '';
    const roles = normalizeAssignableRoles(row.roles ?? row.role);

    if (!id || !userId || !nickname || !schoolShort || roles.length === 0) continue;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    clean.push({
      id,
      userId,
      nickname,
      schoolShort,
      department: typeof row.department === 'string' ? row.department.trim().slice(0, 80) : '',
      level: typeof row.level === 'string' ? row.level.trim().slice(0, 16) : '',
      roles,
      classSize: typeof row.classSize === 'string' ? row.classSize.trim().slice(0, 80) : '',
      proof: typeof row.proof === 'string' ? row.proof.trim().slice(0, 400) : '',
      coverageFocus:
        typeof row.coverageFocus === 'string' ? row.coverageFocus.trim().slice(0, 200) : '',
      status: isBadgeApplicationStatus(row.status) ? row.status : 'PENDING',
      adminNote:
        typeof row.adminNote === 'string' && row.adminNote.trim()
          ? row.adminNote.trim().slice(0, 240)
          : null,
      reviewedBy:
        typeof row.reviewedBy === 'string' && row.reviewedBy.trim() ? row.reviewedBy.trim() : null,
      reviewedAt:
        typeof row.reviewedAt === 'string' && row.reviewedAt.trim() ? row.reviewedAt.trim() : null,
      createdAt:
        typeof row.createdAt === 'string' && row.createdAt.trim()
          ? row.createdAt.trim()
          : new Date().toISOString(),
    });
  }

  return clean;
}

export function validateBadgeApplicationInput(input: {
  roles: unknown;
  classSize?: unknown;
  proof?: unknown;
  coverageFocus?: unknown;
  existingAssignedRoles?: AssignableCampusRole[];
}):
  | { ok: false; error: string }
  | {
      ok: true;
      roles: AssignableCampusRole[];
      classSize: string;
      proof: string;
      coverageFocus: string;
    } {
  const roles = normalizeAssignableRoles(input.roles);
  if (roles.length === 0) {
    return { ok: false, error: 'Pick at least one badge to apply for.' };
  }

  const already = new Set(input.existingAssignedRoles ?? []);
  const newRoles = roles.filter((role) => !already.has(role));
  if (newRoles.length === 0) {
    return { ok: false, error: 'You already hold the selected badge(s).' };
  }

  const classSize = typeof input.classSize === 'string' ? input.classSize.trim().slice(0, 80) : '';
  const proof = typeof input.proof === 'string' ? input.proof.trim().slice(0, 400) : '';
  const coverageFocus =
    typeof input.coverageFocus === 'string' ? input.coverageFocus.trim().slice(0, 200) : '';

  if (proof.length < 15) {
    return {
      ok: false,
      error: 'Please share at least a short verification note (15+ characters).',
    };
  }

  if (newRoles.includes('COURSE_REP') && classSize.length < 2) {
    return {
      ok: false,
      error: 'Add your class size or section so Admin can verify Course Rep applications.',
    };
  }

  if (newRoles.includes('REPORTER') && coverageFocus.length < 6) {
    return {
      ok: false,
      error: 'Tell us what kind of campus updates you plan to cover.',
    };
  }

  return {
    ok: true,
    roles: newRoles,
    classSize,
    proof,
    coverageFocus,
  };
}
