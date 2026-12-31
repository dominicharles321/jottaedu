import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  type CampusBadgeRole,
  type CampusRoleAssignment,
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
    if (a.role !== b.role) return a.role.localeCompare(b.role);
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

export async function removeCampusRoleAssignment(userId: string): Promise<{
  removed: CampusRoleAssignment | null;
  assignments: CampusRoleAssignment[];
}> {
  const current = await listCampusRoleAssignments();
  const removed = current.find((item) => item.userId === userId) ?? null;
  if (!removed) {
    return { removed: null, assignments: current };
  }
  const next = await saveCampusRoleAssignments(current.filter((item) => item.userId !== userId));
  return { removed, assignments: next };
}

export function resolveAuthorBadgeRole(
  userId: string | null | undefined,
  roleMap: ReadonlyMap<string, CampusRoleAssignment>,
  adminUserIds?: ReadonlySet<string>
): CampusBadgeRole | null {
  if (!userId) return null;
  if (adminUserIds?.has(userId)) return 'OFFICIAL';
  return roleMap.get(userId)?.role ?? null;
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
