export const ONLINE_WINDOW_MS = 3 * 60_000;
export const LAST_SEEN_THROTTLE_MS = 45_000;

export function parseLastSeenMs(value: Date | string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isUserOnline(
  lastSeenAt: Date | string | number | null | undefined,
  nowMs = Date.now(),
  windowMs = ONLINE_WINDOW_MS
): boolean {
  const seenMs = parseLastSeenMs(lastSeenAt);
  if (seenMs === null) return false;
  return nowMs - seenMs <= windowMs && seenMs <= nowMs + 60_000;
}

export function shouldTouchLastSeen(
  lastSeenAt: Date | string | number | null | undefined,
  nowMs = Date.now(),
  throttleMs = LAST_SEEN_THROTTLE_MS
): boolean {
  const seenMs = parseLastSeenMs(lastSeenAt);
  if (seenMs === null) return true;
  return nowMs - seenMs >= throttleMs;
}

export function formatPresenceLabel(
  lastSeenAt: Date | string | number | null | undefined,
  online?: boolean,
  nowMs = Date.now()
): string | null {
  if (online === true || isUserOnline(lastSeenAt, nowMs)) {
    return 'Active now';
  }
  const seenMs = parseLastSeenMs(lastSeenAt);
  if (seenMs === null) return null;
  const diffMs = Math.max(0, nowMs - seenMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Active just now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Active ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days <= 7) return `Active ${days}d ago`;
  return null;
}

export interface UnreadCountItem {
  unread: number;
  muted?: boolean;
  dmStatus?: 'accepted' | 'pending_incoming' | 'pending_outgoing';
}

/**
 * Single source of truth for the Yard unread badge across summary polling,
 * full inbox responses, local cache hydration, and thread read actions.
 *
 * Counts unread messages across all visible unmuted conversations plus
 * pending incoming DM requests (which each count as at least 1 so the badge
 * on the Yard tab always matches what appears inside the inbox).
 */
export function countInboxUnread(items: ReadonlyArray<UnreadCountItem>): number {
  let total = 0;
  for (const item of items) {
    if (item.muted) continue;
    const count = Number.isFinite(item.unread) ? Math.max(0, Math.floor(item.unread)) : 0;
    if (item.dmStatus === 'pending_incoming') {
      total += Math.max(1, count);
    } else {
      total += count;
    }
  }
  return total;
}
