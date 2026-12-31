export type CampusBadgeRole = 'OFFICIAL' | 'COURSE_REP' | 'REPORTER';

export interface CampusRoleAssignment {
  userId: string;
  nickname: string;
  role: 'COURSE_REP' | 'REPORTER';
  schoolShort: string;
  department: string;
  level: string;
  label: string;
  assignedBy: string;
  assignedAt: string;
}

export interface RoleBadgeMeta {
  role: CampusBadgeRole;
  label: string;
  shortLabel: string;
  description: string;
  tone: 'cyan' | 'positive' | 'violet';
}

export const ROLE_BADGE_META: Record<CampusBadgeRole, RoleBadgeMeta> = {
  OFFICIAL: {
    role: 'OFFICIAL',
    label: 'Jotta Official',
    shortLabel: 'Official',
    description: 'Verified Jotta team and platform notices',
    tone: 'cyan',
  },
  COURSE_REP: {
    role: 'COURSE_REP',
    label: 'Course Rep',
    shortLabel: 'Course Rep',
    description: 'Verified department rep for lectures, venues, tests, and deadlines',
    tone: 'positive',
  },
  REPORTER: {
    role: 'REPORTER',
    label: 'Campus Reporter',
    shortLabel: 'Reporter',
    description: 'Verified contributor for real campus updates, events, and trends',
    tone: 'violet',
  },
};

export function normalizeCampusBadgeRole(value: unknown): CampusBadgeRole | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'OFFICIAL' || upper === 'COURSE_REP' || upper === 'REPORTER') {
    return upper;
  }
  return null;
}

export function normalizeAssignableRole(value: unknown): 'COURSE_REP' | 'REPORTER' | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'COURSE_REP' || upper === 'REPORTER') return upper;
  return null;
}

export function buildRoleSourceLabel(assignment: {
  role: 'COURSE_REP' | 'REPORTER';
  schoolShort: string;
  department?: string;
  level?: string;
  label?: string;
}): string {
  const custom = assignment.label?.trim();
  if (custom) return custom.slice(0, 48);
  if (assignment.role === 'COURSE_REP') {
    const dept = assignment.department?.trim();
    const level = assignment.level?.trim();
    const parts = ['Course Rep'];
    if (dept) parts.push(dept.length > 18 ? dept.slice(0, 18).trim() : dept);
    if (level) parts.push(level.replace(/^L/, '') + 'L');
    return parts.join(' · ').slice(0, 48);
  }
  return `${assignment.schoolShort} Campus Pulse`.slice(0, 48);
}

export function sanitizeRoleAssignments(raw: unknown): CampusRoleAssignment[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CampusRoleAssignment[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const userId = typeof rec.userId === 'string' ? rec.userId.trim() : '';
    const nickname = typeof rec.nickname === 'string' ? rec.nickname.trim() : '';
    const role = normalizeAssignableRole(rec.role);
    const schoolShort =
      typeof rec.schoolShort === 'string' ? rec.schoolShort.trim().toUpperCase() : '';
    if (!userId || !nickname || !role || !schoolShort || schoolShort.length > 16) continue;
    if (seen.has(userId)) continue;
    seen.add(userId);

    const department =
      typeof rec.department === 'string' ? rec.department.trim().slice(0, 48) : '';
    const level = typeof rec.level === 'string' ? rec.level.trim().slice(0, 12) : '';
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 48) : '';
    const assignedBy =
      typeof rec.assignedBy === 'string' ? rec.assignedBy.trim().slice(0, 120) : '';
    const assignedAt =
      typeof rec.assignedAt === 'string' && !Number.isNaN(Date.parse(rec.assignedAt))
        ? rec.assignedAt
        : new Date(0).toISOString();

    out.push({
      userId,
      nickname,
      role,
      schoolShort,
      department,
      level,
      label,
      assignedBy,
      assignedAt,
    });
  }

  return out;
}

export interface UpdatePostPermission {
  allowed: boolean;
  reason?: string;
  forcedSource?: string;
  forcedSchoolShort?: string;
}

/**
 * Pure server-side permission check for posting to /api/updates.
 * Admins can post for any school (including ALL) and any category.
 * Course Reps can post EXAM, DEADLINE, or CAMPUS strictly for their assigned school.
 * Campus Reporters can post CAMPUS notices strictly for their assigned school.
 */
export function evaluateCampusUpdatePermission(params: {
  isAdmin: boolean;
  assignment: CampusRoleAssignment | null;
  targetSchoolShort: string;
  category: string;
}): UpdatePostPermission {
  const targetSchool = params.targetSchoolShort.trim().toUpperCase();
  const category = params.category.trim().toUpperCase();

  if (params.isAdmin) {
    return { allowed: true };
  }

  const assignment = params.assignment;
  if (!assignment) {
    return {
      allowed: false,
      reason: 'Only Jotta admins, verified Course Reps, or Campus Reporters can post notices.',
    };
  }

  if (targetSchool !== assignment.schoolShort) {
    return {
      allowed: false,
      reason: `Your badge only allows posting notices for ${assignment.schoolShort}.`,
    };
  }

  if (assignment.role === 'REPORTER' && (category === 'EXAM' || category === 'DEADLINE')) {
    return {
      allowed: false,
      reason: 'Only verified Course Reps or admins can post Exam or Deadline alerts.',
    };
  }

  return {
    allowed: true,
    forcedSchoolShort: assignment.schoolShort,
    forcedSource: buildRoleSourceLabel(assignment),
  };
}

/**
 * Ranks cross-campus posts for the X-style Trending tab using real engagement,
 * recency decay, media bonus, and a light trust boost for verified badges.
 */
export function computeCampusPulseScore(input: {
  likes: number;
  replyCount: number;
  reposts?: number;
  hasImage?: boolean;
  badgeRole?: CampusBadgeRole | null;
  createdAt?: string | Date;
  nowMs?: number;
}): number {
  const now = input.nowMs ?? Date.now();
  const rawTime =
    input.createdAt instanceof Date
      ? input.createdAt.getTime()
      : typeof input.createdAt === 'string'
        ? Date.parse(input.createdAt)
        : NaN;
  const hoursAge = Number.isFinite(rawTime) ? Math.max(0, (now - rawTime) / 3_600_000) : 24;

  const badgeBoost =
    input.badgeRole === 'OFFICIAL'
      ? 2.2
      : input.badgeRole === 'COURSE_REP'
        ? 1.6
        : input.badgeRole === 'REPORTER'
          ? 1.5
          : 0;

  const engagement =
    Math.max(0, input.likes) * 2 +
    Math.max(0, input.replyCount) * 3 +
    Math.max(0, input.reposts ?? 0) * 2.5 +
    (input.hasImage ? 1.5 : 0) +
    badgeBoost +
    1;

  return Number((engagement / Math.pow(hoursAge + 3, 0.95)).toFixed(4));
}

export function inferBadgeRoleFromNoticeSource(source: string): CampusBadgeRole {
  const lower = source.toLowerCase();
  if (lower.includes('course rep')) return 'COURSE_REP';
  if (lower.includes('campus pulse') || lower.includes('reporter')) return 'REPORTER';
  return 'OFFICIAL';
}
