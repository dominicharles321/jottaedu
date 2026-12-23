import { db } from '@/lib/db';

export const CHAT_MUTED_PREFIX = 'chat_muted:';
export const CHAT_HIDDEN_PREFIX = 'chat_hidden:';
export const CHAT_IMAGE_MARKER_PREFIX = 'chat_image:';
const TYPING_TTL_MS = 5000;
const MAX_HIDDEN_IDS_PER_THREAD = 500;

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
