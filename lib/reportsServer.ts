import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import {
  type ModerationReportStatusValue,
  type NoticeReportEntry,
  countDistinctOpenReporters,
  sanitizeNoticeReports,
} from '@/lib/moderation';

export const CAMPUS_NOTICE_REPORTS_KEY = 'campus_notice_reports';

export async function listNoticeReports(): Promise<NoticeReportEntry[]> {
  const row = await db.systemSetting
    .findUnique({
      where: { key: CAMPUS_NOTICE_REPORTS_KEY },
      select: { value: true },
    })
    .catch(() => null);

  return sanitizeNoticeReports(row?.value).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function saveNoticeReports(
  entries: NoticeReportEntry[]
): Promise<NoticeReportEntry[]> {
  const clean = sanitizeNoticeReports(entries);
  await db.systemSetting.upsert({
    where: { key: CAMPUS_NOTICE_REPORTS_KEY },
    create: {
      key: CAMPUS_NOTICE_REPORTS_KEY,
      value: clean as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: clean as unknown as Prisma.InputJsonValue,
    },
  });
  return clean;
}

export async function createNoticeReport(input: {
  reporterId: string;
  targetId: string;
  reason: string;
  details: string | null;
}): Promise<
  | { duplicate: true; existing: NoticeReportEntry }
  | { duplicate: false; report: NoticeReportEntry; distinctOpenReporters: number }
> {
  const current = await listNoticeReports();
  const existing = current.find(
    (item) => item.reporterId === input.reporterId && item.targetId === input.targetId
  );
  if (existing) {
    return { duplicate: true, existing };
  }

  const entry: NoticeReportEntry = {
    id: randomUUID(),
    reporterId: input.reporterId,
    targetId: input.targetId,
    reason: input.reason,
    details: input.details,
    status: 'OPEN',
    resolvedBy: null,
    resolvedAt: null,
    createdAt: new Date().toISOString(),
  };

  const next = await saveNoticeReports([entry, ...current].slice(0, 500));
  const targetEntries = next.filter((item) => item.targetId === input.targetId);
  return {
    duplicate: false,
    report: entry,
    distinctOpenReporters: countDistinctOpenReporters(targetEntries),
  };
}

export async function updateNoticeReportsStatus(input: {
  targetId: string;
  nextStatus: ModerationReportStatusValue;
  resolvedBy: string;
}): Promise<number> {
  const current = await listNoticeReports();
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  const next = current.map((entry) => {
    if (entry.targetId === input.targetId && entry.status === 'OPEN') {
      updatedCount += 1;
      return {
        ...entry,
        status: input.nextStatus,
        resolvedBy: input.resolvedBy,
        resolvedAt: nowIso,
      };
    }
    return entry;
  });

  if (updatedCount > 0) {
    await saveNoticeReports(next);
  }
  return updatedCount;
}
