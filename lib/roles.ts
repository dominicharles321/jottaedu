export type CampusBadgeRole = 'OFFICIAL' | 'COURSE_REP' | 'REPORTER';
export type AssignableCampusRole = 'COURSE_REP' | 'REPORTER';

export const FOR_YOU_SUBTAB_TAGS = ['next_lecture', 'test_deadline'] as const;
export const TRENDING_SUBTAB_TAGS = ['gist', 'events', 'strike_portal'] as const;
export const RESTRICTED_HOME_SUBTAB_TAGS = new Set<string>([
  ...FOR_YOU_SUBTAB_TAGS,
  ...TRENDING_SUBTAB_TAGS,
]);

export interface CampusRoleAssignment {
  userId: string;
  nickname: string;
  /** Primary badge (first in `roles`) kept for backward compatibility */
  role: AssignableCampusRole;
  /** All assigned badges for this user (supports holding both Course Rep & Reporter) */
  roles: AssignableCampusRole[];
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
    description: 'Verified department rep for Notices, Next Lecture, and Test / Deadline updates',
    tone: 'positive',
  },
  REPORTER: {
    role: 'REPORTER',
    label: 'Campus Reporter',
    shortLabel: 'Reporter',
    description: 'Verified contributor for Gist, Events, and Breaking campus updates',
    tone: 'violet',
  },
};

const ROLE_ORDER: Record<AssignableCampusRole, number> = {
  COURSE_REP: 0,
  REPORTER: 1,
};

export function normalizeCampusBadgeRole(value: unknown): CampusBadgeRole | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'OFFICIAL' || upper === 'COURSE_REP' || upper === 'REPORTER') {
    return upper;
  }
  return null;
}

export function normalizeAssignableRole(value: unknown): AssignableCampusRole | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'COURSE_REP' || upper === 'REPORTER') return upper;
  return null;
}

export function normalizeAssignableRoles(value: unknown): AssignableCampusRole[] {
  const rawList = Array.isArray(value) ? value : value ? [value] : [];
  const seen = new Set<AssignableCampusRole>();
  for (const item of rawList) {
    const clean = normalizeAssignableRole(item);
    if (clean) seen.add(clean);
  }
  return Array.from(seen).sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);
}

export function getAssignmentRoles(
  assignment: Pick<CampusRoleAssignment, 'role' | 'roles'> | null | undefined
): AssignableCampusRole[] {
  if (!assignment) return [];
  const fromArray = normalizeAssignableRoles(assignment.roles);
  if (fromArray.length > 0) return fromArray;
  return normalizeAssignableRoles(assignment.role);
}

export function resolveBadgeRolesList(params: {
  isAdmin: boolean;
  assignment: Pick<CampusRoleAssignment, 'role' | 'roles'> | null | undefined;
}): CampusBadgeRole[] {
  const assigned = getAssignmentRoles(params.assignment);
  if (params.isAdmin) {
    return ['OFFICIAL', ...assigned];
  }
  return assigned;
}

export function getAllowedSubtabTags(params: {
  isAdmin: boolean;
  badgeRoles: ReadonlyArray<CampusBadgeRole>;
}): string[] {
  if (params.isAdmin || params.badgeRoles.includes('OFFICIAL')) {
    return [...FOR_YOU_SUBTAB_TAGS, ...TRENDING_SUBTAB_TAGS];
  }
  const allowed: string[] = [];
  if (params.badgeRoles.includes('COURSE_REP')) {
    allowed.push(...FOR_YOU_SUBTAB_TAGS);
  }
  if (params.badgeRoles.includes('REPORTER')) {
    allowed.push(...TRENDING_SUBTAB_TAGS);
  }
  return allowed;
}

export function buildRoleSourceLabel(assignment: {
  role: AssignableCampusRole;
  roles?: AssignableCampusRole[];
  schoolShort: string;
  department?: string;
  level?: string;
  label?: string;
}): string {
  const custom = assignment.label?.trim();
  if (custom) return custom.slice(0, 48);
  const roles = normalizeAssignableRoles(
    assignment.roles && assignment.roles.length > 0 ? assignment.roles : assignment.role
  );
  const hasRep = roles.includes('COURSE_REP');
  const hasReporter = roles.includes('REPORTER');
  if (hasRep && hasReporter) {
    const dept = assignment.department?.trim();
    const parts = ['Course Rep'];
    if (dept) parts.push(dept.length > 14 ? dept.slice(0, 14).trim() : dept);
    parts.push('Reporter');
    return parts.join(' · ').slice(0, 48);
  }
  if (hasRep) {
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
  const byUser = new Map<string, CampusRoleAssignment>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const userId = typeof rec.userId === 'string' ? rec.userId.trim() : '';
    const nickname = typeof rec.nickname === 'string' ? rec.nickname.trim() : '';
    const rolesFromField = normalizeAssignableRoles(rec.roles);
    const roleFromLegacy = normalizeAssignableRole(rec.role);
    const roles = normalizeAssignableRoles([
      ...rolesFromField,
      ...(roleFromLegacy ? [roleFromLegacy] : []),
    ]);
    const schoolShort =
      typeof rec.schoolShort === 'string' ? rec.schoolShort.trim().toUpperCase() : '';
    if (!userId || !nickname || roles.length === 0 || !schoolShort || schoolShort.length > 16) {
      continue;
    }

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

    const existing = byUser.get(userId);
    if (existing) {
      // Merge multiple badges cleanly for the same student
      const mergedRoles = normalizeAssignableRoles([...existing.roles, ...roles]);
      byUser.set(userId, {
        ...existing,
        role: mergedRoles[0],
        roles: mergedRoles,
        department: existing.department || department,
        level: existing.level || level,
      });
      continue;
    }

    byUser.set(userId, {
      userId,
      nickname,
      role: roles[0],
      roles,
      schoolShort,
      department,
      level,
      label,
      assignedBy,
      assignedAt,
    });
  }

  return Array.from(byUser.values());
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
 * Users holding both Course Rep and Campus Reporter badges get both permissions.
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
  const roles = getAssignmentRoles(assignment);
  if (!assignment || roles.length === 0) {
    return {
      allowed: false,
      reason: 'Only verified Course Reps or Jotta admins can publish notices.',
    };
  }

  if (targetSchool !== assignment.schoolShort) {
    return {
      allowed: false,
      reason: `Your badge only allows posting notices for ${assignment.schoolShort}.`,
    };
  }

  if (!roles.includes('COURSE_REP')) {
    return {
      allowed: false,
      reason: 'Notices are reserved for verified Course Reps. Campus Reporters post under Gist, Events, and Breaking.',
    };
  }

  return {
    allowed: true,
    forcedSchoolShort: assignment.schoolShort,
    forcedSource: buildRoleSourceLabel({
      ...assignment,
      role: 'COURSE_REP',
      roles: ['COURSE_REP'],
    }),
  };
}

/**
 * Strict server-side check for Home feed subtab tags inside POST /api/yard.
 * - For You subtabs (next_lecture, test_deadline): COURSE_REP or OFFICIAL/Admin only.
 * - Trending subtabs (gist, events, strike_portal): REPORTER or OFFICIAL/Admin only.
 * - General posts (no tag), questions, and polls remain open to all students.
 */
export function evaluateYardTagPermission(params: {
  isAdmin: boolean;
  assignment: CampusRoleAssignment | null;
  tag: string | null | undefined;
}): { allowed: boolean; reason?: string } {
  const cleanTag = typeof params.tag === 'string' ? params.tag.trim().toLowerCase() : '';
  if (!cleanTag || !RESTRICTED_HOME_SUBTAB_TAGS.has(cleanTag)) {
    return { allowed: true };
  }
  if (params.isAdmin) {
    return { allowed: true };
  }
  const roles = getAssignmentRoles(params.assignment);
  if ((FOR_YOU_SUBTAB_TAGS as ReadonlyArray<string>).includes(cleanTag)) {
    if (roles.includes('COURSE_REP')) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Only verified Course Reps can post under Next Lecture or Test / Deadline.',
    };
  }
  if ((TRENDING_SUBTAB_TAGS as ReadonlyArray<string>).includes(cleanTag)) {
    if (roles.includes('REPORTER')) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Only verified Campus Reporters can post under Gist, Events, or Breaking.',
    };
  }
  return { allowed: true };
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
  badgeRoles?: ReadonlyArray<CampusBadgeRole>;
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

  const roles =
    input.badgeRoles && input.badgeRoles.length > 0
      ? input.badgeRoles
      : input.badgeRole
        ? [input.badgeRole]
        : [];
  const badgeBoost = roles.includes('OFFICIAL')
    ? 2.2
    : roles.includes('COURSE_REP')
      ? 1.6
      : roles.includes('REPORTER')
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
