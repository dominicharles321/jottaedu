import { db } from '@/lib/db';

export interface PostPollOption {
  label: string;
  votes: number;
}

export interface PostPollData {
  options: PostPollOption[];
  totalVotes: number;
  userVote: number | null;
}

export interface StoredPostPoll {
  options: string[];
  votes: Record<string, number>;
}

export interface PostMeta {
  reposts: number;
  hasReposted: boolean;
  poll: PostPollData | null;
}

export const REPOST_KEY_PREFIX = 'yard_repost:';
export const POLL_KEY_PREFIX = 'yard_poll:';
export const NOTIF_READ_KEY_PREFIX = 'notif_read:';

export function repostSettingKey(messageId: string): string {
  return `${REPOST_KEY_PREFIX}${messageId}`;
}

export function pollSettingKey(messageId: string): string {
  return `${POLL_KEY_PREFIX}${messageId}`;
}

export function notifReadSettingKey(userId: string): string {
  return `${NOTIF_READ_KEY_PREFIX}${userId}`;
}

export function parseUserIdList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.filter((item): item is string => typeof item === 'string' && item.length > 0)));
  }
  if (raw && typeof raw === 'object' && 'userIds' in raw) {
    const list = (raw as { userIds?: unknown }).userIds;
    if (Array.isArray(list)) {
      return Array.from(
        new Set(list.filter((item): item is string => typeof item === 'string' && item.length > 0))
      );
    }
  }
  return [];
}

export function parseStoredPoll(raw: unknown): StoredPostPoll | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.options)) return null;
  const options = obj.options
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (options.length < 2) return null;

  const votes: Record<string, number> = {};
  if (obj.votes && typeof obj.votes === 'object' && !Array.isArray(obj.votes)) {
    for (const [uid, idx] of Object.entries(obj.votes as Record<string, unknown>)) {
      if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < options.length) {
        votes[uid] = idx;
      }
    }
  }
  return { options, votes };
}

export function serializePollForViewer(
  stored: StoredPostPoll | null,
  viewerKey: string | null
): PostPollData | null {
  if (!stored) return null;
  const counts = new Array<number>(stored.options.length).fill(0);
  let totalVotes = 0;
  for (const idx of Object.values(stored.votes)) {
    if (idx >= 0 && idx < counts.length) {
      counts[idx] += 1;
      totalVotes += 1;
    }
  }
  const userVote =
    viewerKey && Object.prototype.hasOwnProperty.call(stored.votes, viewerKey)
      ? stored.votes[viewerKey]
      : null;

  return {
    options: stored.options.map((label, idx) => ({ label, votes: counts[idx] })),
    totalVotes,
    userVote,
  };
}

export async function loadPostMetaMap(
  messageIds: string[],
  viewerKey: string | null
): Promise<Map<string, PostMeta>> {
  const result = new Map<string, PostMeta>();
  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;

  const keys: string[] = [];
  for (const id of uniqueIds) {
    keys.push(repostSettingKey(id));
    keys.push(pollSettingKey(id));
    result.set(id, { reposts: 0, hasReposted: false, poll: null });
  }

  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true },
    });

    for (const row of rows) {
      if (row.key.startsWith(REPOST_KEY_PREFIX)) {
        const messageId = row.key.slice(REPOST_KEY_PREFIX.length);
        const existing = result.get(messageId);
        if (!existing) continue;
        const userIds = parseUserIdList(row.value);
        existing.reposts = userIds.length;
        existing.hasReposted = Boolean(viewerKey && userIds.includes(viewerKey));
      } else if (row.key.startsWith(POLL_KEY_PREFIX)) {
        const messageId = row.key.slice(POLL_KEY_PREFIX.length);
        const existing = result.get(messageId);
        if (!existing) continue;
        const stored = parseStoredPoll(row.value);
        existing.poll = serializePollForViewer(stored, viewerKey);
      }
    }
  } catch (error) {
    console.error('loadPostMetaMap error:', error);
  }

  return result;
}
