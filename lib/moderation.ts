import { hasDisallowedLinkOrPhone } from '@/lib/security';
import {
  ADMIN_REPORT_ACTIONS,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  type AdminReportAction,
  type ModerationReportStatusValue,
  type ReportTargetType,
} from '@/lib/reportConstants';

export const AUTO_HIDE_REPORT_THRESHOLD = 3;

export { ADMIN_REPORT_ACTIONS, REPORT_REASONS, REPORT_TARGET_TYPES };
export type { AdminReportAction, ModerationReportStatusValue, ReportTargetType };

export interface NoticeReportEntry {
  id: string;
  reporterId: string;
  targetId: string;
  reason: string;
  details: string | null;
  status: ModerationReportStatusValue;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface RawModerationReportRecord {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details: string | null;
  status: ModerationReportStatusValue;
  createdAt: string;
}

export interface GroupedModerationReport {
  groupKey: string;
  targetType: ReportTargetType;
  targetId: string;
  status: ModerationReportStatusValue;
  reportCount: number;
  distinctReporterCount: number;
  openCount: number;
  latestCreatedAt: string;
  entries: RawModerationReportRecord[];
}

const SCAM_OR_SPAM_PATTERNS: RegExp[] = [
  /\b(?:dm\s+for\s+(?:leaked|runs|expo|upgrades?|result\s+change|hack))\b/i,
  /\b(?:pay\s+to\s+upgrade|score\s+upgrade|jamb\s+runs|waec\s+runs|buy\s+exam\s+questions)\b/i,
  /\b(?:crypto\s+doubler|investment\s+flip|cash\s+flip|send\s+\d+\s+get\s+\d+)\b/i,
  /\b(?:whatsapp\s+me\s+on|call\s+me\s+on|telegram\s+me)\b/i,
];

const SEVERE_ABUSE_PATTERNS: RegExp[] = [
  /\b(?:kill\s+yourself|kys\b|commit\s+suicide)\b/i,
];

export interface ModerationCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkTextModeration(text: string): ModerationCheckResult {
  const clean = text.trim();
  if (!clean) return { allowed: true };

  if (hasDisallowedLinkOrPhone(clean)) {
    return {
      allowed: false,
      reason: 'Links and phone numbers are blocked to keep scammers out of The Yard.',
    };
  }

  for (const pattern of SCAM_OR_SPAM_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'This post looks like exam fraud, runs, or spam and cannot be published.',
      };
    }
  }

  for (const pattern of SEVERE_ABUSE_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'This message violates campus safety rules and cannot be sent.',
      };
    }
  }

  // Excessive repeated-character spam (e.g. "aaaaaaaaaaaaaaa")
  if (/(.)\1{14,}/.test(clean)) {
    return {
      allowed: false,
      reason: 'Please avoid repeated spam characters.',
    };
  }

  return { allowed: true };
}

export function shouldAutoHideByReports(distinctReporterCount: number): boolean {
  return distinctReporterCount >= AUTO_HIDE_REPORT_THRESHOLD;
}

export function isReportTargetType(value: unknown): value is ReportTargetType {
  return typeof value === 'string' && REPORT_TARGET_TYPES.some((item) => item === value);
}

export function isAdminReportAction(value: unknown): value is AdminReportAction {
  return typeof value === 'string' && ADMIN_REPORT_ACTIONS.some((item) => item === value);
}

export function isModerationReportStatus(value: unknown): value is ModerationReportStatusValue {
  return value === 'OPEN' || value === 'REVIEWED' || value === 'DISMISSED';
}

export function sanitizeNoticeReports(raw: unknown): NoticeReportEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean: NoticeReportEntry[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const reporterId = typeof row.reporterId === 'string' ? row.reporterId.trim() : '';
    const targetId = typeof row.targetId === 'string' ? row.targetId.trim() : '';
    const reason = typeof row.reason === 'string' ? row.reason.trim().slice(0, 80) : '';
    if (!id || !reporterId || !targetId || reason.length < 3) continue;

    const dedupeKey = `${reporterId}::${targetId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const status: ModerationReportStatusValue = isModerationReportStatus(row.status)
      ? row.status
      : 'OPEN';

    clean.push({
      id,
      reporterId,
      targetId,
      reason,
      details:
        typeof row.details === 'string' && row.details.trim()
          ? row.details.trim().slice(0, 300)
          : null,
      status,
      resolvedBy:
        typeof row.resolvedBy === 'string' && row.resolvedBy.trim() ? row.resolvedBy.trim() : null,
      resolvedAt:
        typeof row.resolvedAt === 'string' && row.resolvedAt.trim() ? row.resolvedAt.trim() : null,
      createdAt:
        typeof row.createdAt === 'string' && row.createdAt.trim()
          ? row.createdAt.trim()
          : new Date().toISOString(),
    });
  }

  return clean;
}

export function countDistinctOpenReporters(
  entries: Array<{ reporterId: string; status: string }>
): number {
  const unique = new Set<string>();
  for (const entry of entries) {
    if (entry.status === 'OPEN' && entry.reporterId) {
      unique.add(entry.reporterId);
    }
  }
  return unique.size;
}

export function groupModerationReports(
  records: RawModerationReportRecord[]
): GroupedModerationReport[] {
  const groups = new Map<string, RawModerationReportRecord[]>();

  for (const record of records) {
    const key = `${record.targetType}::${record.targetId}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(record);
    } else {
      groups.set(key, [record]);
    }
  }

  const output: GroupedModerationReport[] = [];

  for (const [groupKey, entries] of Array.from(groups.entries())) {
    const sorted = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const openCount = sorted.filter((entry) => entry.status === 'OPEN').length;
    const reviewedCount = sorted.filter((entry) => entry.status === 'REVIEWED').length;
    const status: ModerationReportStatusValue =
      openCount > 0 ? 'OPEN' : reviewedCount > 0 ? 'REVIEWED' : 'DISMISSED';
    const distinctReporterCount = new Set(sorted.map((entry) => entry.reporterId)).size;

    output.push({
      groupKey,
      targetType: sorted[0].targetType,
      targetId: sorted[0].targetId,
      status,
      reportCount: sorted.length,
      distinctReporterCount,
      openCount,
      latestCreatedAt: sorted[0].createdAt,
      entries: sorted,
    });
  }

  return output.sort((a, b) => {
    const aOpen = a.status === 'OPEN' ? 0 : 1;
    const bOpen = b.status === 'OPEN' ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    if (b.distinctReporterCount !== a.distinctReporterCount) {
      return b.distinctReporterCount - a.distinctReporterCount;
    }
    return b.latestCreatedAt.localeCompare(a.latestCreatedAt);
  });
}
