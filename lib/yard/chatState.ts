import { db } from '@/lib/db';
import {
  currentMonthKey,
  type DmQuotaRecord,
  type DmRequestStatus,
  type DmScope,
  type DmStateRecord,
  recordTargetInQuota,
} from '@/lib/yard/dmRules';
import { LAST_SEEN_THROTTLE_MS, shouldTouchLastSeen } from '@/lib/yard/presence';

export const CHAT_MUTED_PREFIX = 'chat_muted:';
export const CHAT_HIDDEN_PREFIX = 'chat_hidden:';
export const CHAT_IMAGE_MARKER_PREFIX = 'chat_image:';
const TYPING_TTL_MS = 5000;
const MAX_HIDDEN_IDS_PER_THREAD = 500;

const globalForPresence = globalThis as unknown as {
  jottaLastSeenWriteMap?: Map<string, number>;
};

function getLastSeenWriteMap(): Map<string, number> {
  if (!globalForPresence.jottaLastSeenWriteMap) {
    globalForPresence.jottaLastSeenWriteMap = new Map();
  }
  return globalForPresence.jottaLastSeenWriteMap;
}

/**
 * Updates Profile.lastSeenAt at most once per LAST_SEEN_THROTTLE_MS per user.
 * Awaited by callers so serverless runtimes (Vercel) commit the write before exiting.
 */
export async function touchUserLastSeen(
  userId: string,
  knownLastSeenAt?: Date | string | null
): Promise<void> {
  if (!userId) return;
  const nowMs = Date.now();
  const cache = getLastSeenWriteMap();
  const cachedWriteMs = cache.get(userId);
  if (cachedWriteMs !== undefined && nowMs - cachedWriteMs < LAST_SEEN_THROTTLE_MS) {
    return;
  }
  if (knownLastSeenAt !== undefined && !shouldTouchLastSeen(knownLastSeenAt, nowMs)) {
    cache.set(userId, nowMs);
    return;
  }
  cache.set(userId, nowMs);
  if (cache.size > 2000) {
    const cutoff = nowMs - LAST_SEEN_THROTTLE_MS * 2;
    for (const [uid, ts] of Array.from(cache.entries())) {
      if (ts < cutoff) cache.delete(uid);
    }
  }
  try {
    await db.profile.updateMany({
      where: {
        userId,
        OR: [
          { lastSeenAt: null },
          { lastSeenAt: { lt: new Date(nowMs - LAST_SEEN_THROTTLE_MS) } },
        ],
      },
      data: { lastSeenAt: new Date(nowMs) },
    });
  } catch {
    // Non-fatal: presence heartbeat should never break chat requests
  }
}

interface TypingEntry {
  nickname: string;
  expiresAt: number;
}

const globalForTyping = globalThis as unknown as {
  jottaTypingMap?: Map<string, Map<string, TypingEntry>>;
};

function getTypingStore(): Map<string, Map<string, TypingEntry>> {
  if (!globalForTyping.jottaTypingMap) {
    globalForTyping.jottaTypingMap = new Map();
  }
  return globalForTyping.jottaTypingMap;
}

export function setUserTyping(
  conversationId: string,
  userId: string,
  nickname: string,
  nowMs = Date.now()
): void {
  const store = getTypingStore();
  let room = store.get(conversationId);
  if (!room) {
    room = new Map();
    store.set(conversationId, room);
  }
  room.set(userId, {
    nickname: nickname.trim().slice(0, 32) || 'Student',
    expiresAt: nowMs + TYPING_TTL_MS,
  });
}

export function clearUserTyping(conversationId: string, userId: string): void {
  const room = getTypingStore().get(conversationId);
  if (!room) return;
  room.delete(userId);
  if (room.size === 0) getTypingStore().delete(conversationId);
}

export function getActiveTypers(
  conversationId: string,
  excludeUserId: string,
  nowMs = Date.now()
): string[] {
  const store = getTypingStore();
  const room = store.get(conversationId);
  if (!room) return [];

  const active: string[] = [];
  for (const [uid, entry] of Array.from(room.entries())) {
    if (entry.expiresAt <= nowMs) {
      room.delete(uid);
      continue;
    }
    if (uid !== excludeUserId) {
      active.push(entry.nickname);
    }
  }
  if (room.size === 0) {
    store.delete(conversationId);
  }
  return active;
}

function parseIdList(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const ids = (raw as Record<string, unknown>).ids;
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(ids.filter((item): item is string => typeof item === 'string' && item.trim().length > 0))
  ).slice(-MAX_HIDDEN_IDS_PER_THREAD);
}

export async function readMutedConversationIds(userId: string): Promise<Set<string>> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${CHAT_MUTED_PREFIX}${userId}` },
      select: { value: true },
    });
    return new Set(parseIdList(row?.value));
  } catch {
    return new Set();
  }
}

export async function setConversationMuted(
  userId: string,
  conversationId: string,
  muted: boolean
): Promise<boolean> {
  const key = `${CHAT_MUTED_PREFIX}${userId}`;
  const current = await readMutedConversationIds(userId);
  if (muted) {
    current.add(conversationId);
  } else {
    current.delete(conversationId);
  }
  const nextIds = Array.from(current).slice(-MAX_HIDDEN_IDS_PER_THREAD);
  await db.systemSetting.upsert({
    where: { key },
    create: { key, value: { ids: nextIds } },
    update: { value: { ids: nextIds } },
  });
  return muted;
}

export async function isConversationMutedForUser(
  userId: string,
  conversationId: string
): Promise<boolean> {
  const muted = await readMutedConversationIds(userId);
  return muted.has(conversationId);
}

export function makeHiddenMessagesKey(userId: string, conversationId: string): string {
  return `${CHAT_HIDDEN_PREFIX}${userId}:${conversationId}`;
}

export async function readHiddenMessageIds(
  userId: string,
  conversationId: string
): Promise<Set<string>> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: makeHiddenMessagesKey(userId, conversationId) },
      select: { value: true },
    });
    return new Set(parseIdList(row?.value));
  } catch {
    return new Set();
  }
}

export async function readHiddenMessagesByConversation(
  userId: string,
  conversationIds: string[]
): Promise<Map<string, Set<string>>> {
  const result = new Map<string, Set<string>>();
  if (conversationIds.length === 0) return result;
  const keys = conversationIds.map((cid) => makeHiddenMessagesKey(userId, cid));
  const prefix = `${CHAT_HIDDEN_PREFIX}${userId}:`;
  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      if (!row.key.startsWith(prefix)) continue;
      const cid = row.key.slice(prefix.length);
      result.set(cid, new Set(parseIdList(row.value)));
    }
  } catch {
    // Non-fatal fallback
  }
  return result;
}

export async function addHiddenMessageId(
  userId: string,
  conversationId: string,
  messageId: string
): Promise<void> {
  const key = makeHiddenMessagesKey(userId, conversationId);
  const current = await readHiddenMessageIds(userId, conversationId);
  current.add(messageId);
  const nextIds = Array.from(current).slice(-MAX_HIDDEN_IDS_PER_THREAD);
  await db.systemSetting.upsert({
    where: { key },
    create: { key, value: { ids: nextIds } },
    update: { value: { ids: nextIds } },
  });
}

export const DM_STATE_PREFIX = 'dm_state:';
export const DM_QUOTA_PREFIX = 'dm_quota:';
export const DM_CLEARED_PREFIX = 'dm_cleared:';

function parseDmState(raw: unknown): DmStateRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const status = r.status;
  if (status !== 'PENDING' && status !== 'ACCEPTED' && status !== 'REJECTED') return null;
  if (typeof r.requestedById !== 'string' || typeof r.recipientId !== 'string') return null;
  return {
    status: status as DmRequestStatus,
    requestedById: r.requestedById,
    recipientId: r.recipientId,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
  };
}

export async function readDmState(conversationId: string): Promise<DmStateRecord | null> {
  if (!conversationId) return null;
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${DM_STATE_PREFIX}${conversationId}` },
      select: { value: true },
    });
    return parseDmState(row?.value);
  } catch {
    return null;
  }
}

export async function readDmStatesByConversation(
  conversationIds: string[]
): Promise<Map<string, DmStateRecord>> {
  const result = new Map<string, DmStateRecord>();
  const uniqueIds = Array.from(new Set(conversationIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;
  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: uniqueIds.map((id) => `${DM_STATE_PREFIX}${id}`) } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      if (!row.key.startsWith(DM_STATE_PREFIX)) continue;
      const cid = row.key.slice(DM_STATE_PREFIX.length);
      const parsed = parseDmState(row.value);
      if (parsed) result.set(cid, parsed);
    }
  } catch {
    // Non-fatal fallback
  }
  return result;
}

export async function writeDmState(
  conversationId: string,
  state: Omit<DmStateRecord, 'updatedAt'>
): Promise<DmStateRecord> {
  const record: DmStateRecord = {
    status: state.status,
    requestedById: state.requestedById,
    recipientId: state.recipientId,
    updatedAt: new Date().toISOString(),
  };
  const jsonValue = {
    status: record.status,
    requestedById: record.requestedById,
    recipientId: record.recipientId,
    updatedAt: record.updatedAt,
  };
  await db.systemSetting.upsert({
    where: { key: `${DM_STATE_PREFIX}${conversationId}` },
    create: { key: `${DM_STATE_PREFIX}${conversationId}`, value: jsonValue },
    update: { value: jsonValue },
  });
  return record;
}

function parseDmQuota(raw: unknown): DmQuotaRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { sameSchoolTargetIds: [], interSchoolTargetIds: [] };
  }
  const r = raw as Record<string, unknown>;
  const cleanIds = (val: unknown) =>
    Array.isArray(val)
      ? Array.from(
          new Set(val.filter((item): item is string => typeof item === 'string' && item.trim().length > 0))
        ).slice(-100)
      : [];
  return {
    sameSchoolTargetIds: cleanIds(r.sameSchoolTargetIds),
    interSchoolTargetIds: cleanIds(r.interSchoolTargetIds),
  };
}

export async function readMonthlyDmQuota(
  userId: string,
  monthKey = currentMonthKey()
): Promise<DmQuotaRecord> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${DM_QUOTA_PREFIX}${userId}:${monthKey}` },
      select: { value: true },
    });
    return parseDmQuota(row?.value);
  } catch {
    return { sameSchoolTargetIds: [], interSchoolTargetIds: [] };
  }
}

export async function consumeMonthlyDmQuota(
  userId: string,
  scope: DmScope,
  targetUserId: string,
  monthKey = currentMonthKey()
): Promise<DmQuotaRecord> {
  const current = await readMonthlyDmQuota(userId, monthKey);
  if (scope === 'same_department') return current;
  const next = recordTargetInQuota(scope, current, targetUserId);
  const jsonValue = {
    sameSchoolTargetIds: next.sameSchoolTargetIds,
    interSchoolTargetIds: next.interSchoolTargetIds,
  };
  await db.systemSetting.upsert({
    where: { key: `${DM_QUOTA_PREFIX}${userId}:${monthKey}` },
    create: { key: `${DM_QUOTA_PREFIX}${userId}:${monthKey}`, value: jsonValue },
    update: { value: jsonValue },
  });
  return next;
}

export function makeDmClearedKey(userId: string, conversationId: string): string {
  return `${DM_CLEARED_PREFIX}${userId}:${conversationId}`;
}

function parseClearedAt(raw: unknown): Date | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const val = (raw as Record<string, unknown>).clearedAt;
  if (typeof val !== 'string') return null;
  const date = new Date(val);
  return Number.isFinite(date.getTime()) ? date : null;
}

export async function readDmClearedAt(
  userId: string,
  conversationId: string
): Promise<Date | null> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: makeDmClearedKey(userId, conversationId) },
      select: { value: true },
    });
    return parseClearedAt(row?.value);
  } catch {
    return null;
  }
}

export async function readDmClearedByConversation(
  userId: string,
  conversationIds: string[]
): Promise<Map<string, Date>> {
  const result = new Map<string, Date>();
  const uniqueIds = Array.from(new Set(conversationIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;
  const prefix = `${DM_CLEARED_PREFIX}${userId}:`;
  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: uniqueIds.map((cid) => makeDmClearedKey(userId, cid)) } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      if (!row.key.startsWith(prefix)) continue;
      const cid = row.key.slice(prefix.length);
      const dt = parseClearedAt(row.value);
      if (dt) result.set(cid, dt);
    }
  } catch {
    // Non-fatal fallback
  }
  return result;
}

export async function setDmClearedNow(
  userId: string,
  conversationId: string
): Promise<Date> {
  const now = new Date();
  const key = makeDmClearedKey(userId, conversationId);
  await db.systemSetting.upsert({
    where: { key },
    create: { key, value: { clearedAt: now.toISOString() } },
    update: { value: { clearedAt: now.toISOString() } },
  });
  return now;
}

export async function readBlockRelations(userId: string): Promise<{
  blockedByMe: Set<string>;
  blockedMe: Set<string>;
  anyBlocked: Set<string>;
}> {
  const blockedByMe = new Set<string>();
  const blockedMe = new Set<string>();
  const anyBlocked = new Set<string>();
  try {
    const rows = await db.userBlock.findMany({
      where: {
        OR: [{ blockerId: userId }, { blockedId: userId }],
      },
      select: { blockerId: true, blockedId: true },
    });
    for (const row of rows) {
      if (row.blockerId === userId) {
        blockedByMe.add(row.blockedId);
        anyBlocked.add(row.blockedId);
      } else {
        blockedMe.add(row.blockerId);
        anyBlocked.add(row.blockerId);
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return { blockedByMe, blockedMe, anyBlocked };
}

