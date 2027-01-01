import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  type AssignableCampusRole,
  type CampusBadgeRole,
  type CampusRoleAssignment,
  buildRoleSourceLabel,
  getAssignmentRoles,
  normalizeAssignableRoles,
  resolveBadgeRolesList,
  sanitizeRoleAssignments,
} from '@/lib/roles';

export const CAMPUS_ROLES_SETTING_KEY = 'campus_role_assignments';

export async function listCampusRoleAssignments(): Promise<CampusRoleAssignment[]> {
  const row = await db.systemSetting
    .findUnique({
      where: { key: CAMPUS_ROLES_SETTING_KEY },
      select: { value: true },
    })
    .catch(() => null);

  return sanitizeRoleAssignments(row?.value).sort((a, b) => {
    const aRep = a.roles.includes('COURSE_REP') ? 0 : 1;
    const bRep = b.roles.includes('COURSE_REP') ? 0 : 1;
    if (aRep !== bRep) return aRep - bRep;
    return b.assignedAt.localeCompare(a.assignedAt);
  });
}

export async function readCampusRoleMap(): Promise<Map<string, CampusRoleAssignment>> {
  const list = await listCampusRoleAssignments();
  const map = new Map<string, CampusRoleAssignment>();
  for (const item of list) {
    map.set(item.userId, item);
  }
  return map;
}

export async function saveCampusRoleAssignments(
  assignments: CampusRoleAssignment[]
): Promise<CampusRoleAssignment[]> {
  const clean = sanitizeRoleAssignments(assignments);
  await db.systemSetting.upsert({
    where: { key: CAMPUS_ROLES_SETTING_KEY },
    create: {
      key: CAMPUS_ROLES_SETTING_KEY,
      value: clean as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: clean as unknown as Prisma.InputJsonValue,
    },
  });
  return clean;
}

export async function upsertCampusRoleAssignment(
  entry: CampusRoleAssignment
): Promise<CampusRoleAssignment[]> {
  const current = await listCampusRoleAssignments();
  const filtered = current.filter((item) => item.userId !== entry.userId);
  return saveCampusRoleAssignments([entry, ...filtered]);
}

export async function removeCampusRoleAssignment(
  userId: string,
  roleToRemove?: AssignableCampusRole | null
): Promise<{
  removed: CampusRoleAssignment | null;
  assignments: CampusRoleAssignment[];
}> {
  const current = await listCampusRoleAssignments();
  const existing = current.find((item) => item.userId === userId) ?? null;
  if (!existing) {
    return { removed: null, assignments: current };
  }

  if (roleToRemove) {
    const remainingRoles = normalizeAssignableRoles(
      getAssignmentRoles(existing).filter((r) => r !== roleToRemove)
    );
    if (remainingRoles.length > 0) {
      const updatedEntry: CampusRoleAssignment = {
        ...existing,
        role: remainingRoles[0],
        roles: remainingRoles,
        label: buildRoleSourceLabel({
          role: remainingRoles[0],
          roles: remainingRoles,
          schoolShort: existing.schoolShort,
          department: existing.department,
          level: existing.level,
        }),
      };
      const next = await saveCampusRoleAssignments(
        current.map((item) => (item.userId === userId ? updatedEntry : item))
      );
      return { removed: existing, assignments: next };
    }
  }

  const next = await saveCampusRoleAssignments(current.filter((item) => item.userId !== userId));
  return { removed: existing, assignments: next };
}

export function resolveAuthorBadgeRoles(
  userId: string | null | undefined,
  roleMap: ReadonlyMap<string, CampusRoleAssignment>,
  adminUserIds?: ReadonlySet<string>
): CampusBadgeRole[] {
  if (!userId) return [];
  return resolveBadgeRolesList({
    isAdmin: Boolean(adminUserIds?.has(userId)),
    assignment: roleMap.get(userId) ?? null,
  });
}

export function resolveAuthorBadgeRole(
  userId: string | null | undefined,
  roleMap: ReadonlyMap<string, CampusRoleAssignment>,
  adminUserIds?: ReadonlySet<string>
): CampusBadgeRole | null {
  return resolveAuthorBadgeRoles(userId, roleMap, adminUserIds)[0] ?? null;
}

/**
 * Loads all admin User IDs from the DB allowlist so OFFICIAL badges appear
 * accurately on Jotta team posts/replies without exposing admin emails publicly.
 */
export async function readAdminUserIdSet(): Promise<Set<string>> {
  const configured = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length === 0) return new Set();

  const users = await db.user
    .findMany({
      where: {
        email: { in: configured },
      },
      select: { id: true },
    })
    .catch(() => []);

  return new Set(users.map((u) => u.id));
}
