import { db } from '@/lib/db';

export const MAX_LEVEL_CHANGES_PER_MONTH = 0;

export const ALLOWED_LEVELS = ['L100', 'L200', 'L300', 'L400'] as const;
export type AcademicLevelCode = (typeof ALLOWED_LEVELS)[number];

const LINK_OR_PHONE_PATTERN =
  /(https?:\/\/|www\.|\.com\b|\.ng\b|\.net\b|\.org\b|\.xyz\b|t\.me\/|wa\.me\/|bit\.ly\/|\b(?:\+?234|0)[789]\d{9}\b|\b\d{10,11}\b)/i;

export function hasDisallowedLinkOrPhone(text: string): boolean {
  return LINK_OR_PHONE_PATTERN.test(text);
}

export function sanitizePlainText(text: string, maxLength: number): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function getCurrentMonthPeriodKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function computeLevelChangesRemaining(
  _levelChangePeriodKey?: string | null,
  _levelChangeCount?: number | null,
  _now: Date = new Date()
): number {
  return 0;
}

export function formatLevelLabel(level: string): string {
  if (level.startsWith('L')) return `${level.slice(1)}L`;
  return level.endsWith('L') ? level : `${level}L`;
}

export function isMissingSchemaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  return code === 'P2021' || code === 'P2022';
}

export function formatRelativeTime(value: Date | string): string {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'now';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return 'now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return new Intl.DateTimeFormat('en-NG', { month: 'short', day: 'numeric' }).format(new Date(timestamp));
}

export async function checkAndRecordRateLimit(
  userId: string,
  action: string,
  maxAllowed: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number }> {
  try {
    const since = new Date(Date.now() - windowMs);
    const recentCount = await db.rateLimitEvent.count({
      where: {
        userId,
        action,
        createdAt: { gte: since },
      },
    });
    if (recentCount >= maxAllowed) {
      return { allowed: false, remaining: 0 };
    }
    await db.rateLimitEvent.create({
      data: { userId, action },
    });
    // Opportunistically prune stale rate-limit records (~5% of writes) to prevent unbounded table growth.
    if (Math.random() < 0.05) {
      const pruneBefore = new Date(Date.now() - Math.max(windowMs * 2, 2 * 60 * 60 * 1000));
      void db.rateLimitEvent
        .deleteMany({ where: { createdAt: { lt: pruneBefore } } })
        .catch(() => null);
    }
    return { allowed: true, remaining: Math.max(0, maxAllowed - recentCount - 1) };
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return { allowed: true, remaining: maxAllowed };
    }
    throw error;
  }
}
