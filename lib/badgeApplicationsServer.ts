import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  type BadgeApplicationEntry,
  type BadgeApplicationStatus,
  sanitizeBadgeApplications,
} from '@/lib/badgeApplications';
import type { AssignableCampusRole } from '@/lib/roles';

export const CAMPUS_BADGE_APPLICATIONS_KEY = 'campus_badge_applications';

export async function listBadgeApplications(): Promise<BadgeApplicationEntry[]> {
  const row = await db.systemSetting
    .findUnique({
      where: { key: CAMPUS_BADGE_APPLICATIONS_KEY },
      select: { value: true },
    })
    .catch(() => null);

  return sanitizeBadgeApplications(row?.value).sort((a, b) => {
    const aPend = a.status === 'PENDING' ? 0 : 1;
    const bPend = b.status === 'PENDING' ? 0 : 1;
    if (aPend !== bPend) return aPend - bPend;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function saveBadgeApplications(
  entries: BadgeApplicationEntry[]
): Promise<BadgeApplicationEntry[]> {
  const clean = sanitizeBadgeApplications(entries);
  await db.systemSetting.upsert({
    where: { key: CAMPUS_BADGE_APPLICATIONS_KEY },
    create: {
      key: CAMPUS_BADGE_APPLICATIONS_KEY,
      value: clean as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: clean as unknown as Prisma.InputJsonValue,
    },
  });
  return clean;
}

export async function createBadgeApplication(input: {
  userId: string;
  nickname: string;
  schoolShort: string;
  department: string;
  level: string;
  roles: AssignableCampusRole[];
  classSize: string;
  proof: string;
  coverageFocus: string;
}): Promise<
  | { duplicate: true; existing: BadgeApplicationEntry }
  | { duplicate: false; application: BadgeApplicationEntry }
> {
  const current = await listBadgeApplications();
  const pending = current.find(
    (entry) => entry.userId === input.userId && entry.status === 'PENDING'
  );
  if (pending) {
    return { duplicate: true, existing: pending };
  }

  const application: BadgeApplicationEntry = {
    id: randomUUID(),
    userId: input.userId,
    nickname: input.nickname,
    schoolShort: input.schoolShort.toUpperCase(),
    department: input.department,
    level: input.level,
    roles: input.roles,
    classSize: input.classSize,
    proof: input.proof,
    coverageFocus: input.coverageFocus,
    status: 'PENDING',
    adminNote: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: new Date().toISOString(),
  };

  await saveBadgeApplications([application, ...current].slice(0, 400));
  return { duplicate: false, application };
}

export async function updateBadgeApplicationDecision(input: {
  id: string;
  status: BadgeApplicationStatus;
  reviewedBy: string;
  adminNote: string | null;
}): Promise<BadgeApplicationEntry | null> {
  const current = await listBadgeApplications();
  const found = current.find((entry) => entry.id === input.id);
  if (!found) return null;

  const updated: BadgeApplicationEntry = {
    ...found,
    status: input.status,
    adminNote: input.adminNote,
    reviewedBy: input.reviewedBy,
    reviewedAt: new Date().toISOString(),
  };

  await saveBadgeApplications(
    current.map((entry) => (entry.id === input.id ? updated : entry))
  );
  return updated;
}
