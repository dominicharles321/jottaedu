import { db } from '@/lib/db';

export const MAX_LEVEL_CHANGES_PER_MONTH = 0;

export const ALLOWED_LEVELS = ['L100', 'L200', 'L300', 'L400'] as const;
export type AcademicLevelCode = (typeof ALLOWED_LEVELS)[number];

const LINK_PATTERN =
  /(https?:\/\/|www\.|\b(?:t|wa|bit|lnkd|is|cutt|rb)\s*\.\s*(?:me|ly|in|gd|gy)\b|\b(?:linktr\.ee|tinyurl\.com|tiny\.cc|shorturl\.at|whatsapp\.com|telegram\.me|chat\.whatsapp)\b|\b[a-z0-9-]+\s*\.\s*(?:com|ng|net|org|xyz|io|ly|gg)\b|\b[a-z0-9-]+\.(?:co|app|me|edu|gov|info|biz)(?:\/|\b))/i;

const CONTIGUOUS_PHONE_PATTERN = /\b(?:\+?234|0)[789]\d{9}\b|\b\d{10,11}\b/;

// Matches spaced/dashed/dotted/parenthesized phone numbers like "080 3123 4567", "0803-123-4567", "+234 803 123 4567"
const FORMATTED_PHONE_PATTERN =
  /(?:\+?\s*234[\s.\-()]*[789]\d(?:[\s.\-()]*\d){7,8}|\b0[\s.\-()]*[789][01](?:[\s.\-()]*\d){8}\b|\b\d{3,4}[\s.\-]+\d{3,4}[\s.\-]+\d{3,4}\b)/;

export function hasDisallowedLinkOrPhone(text: string): boolean {
  if (!text) return false;
  if (LINK_PATTERN.test(text)) return true;
  if (CONTIGUOUS_PHONE_PATTERN.test(text)) return true;
  if (FORMATTED_PHONE_PATTERN.test(text)) return true;
  return false;
}

const EXACT_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
]);

const SUFFIX_PUSH_HOSTS = [
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 512) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost') return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return false;

  if (EXACT_PUSH_HOSTS.has(host)) return true;
  return SUFFIX_PUSH_HOSTS.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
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
