import { db } from '@/lib/db';

export const CHAT_MUTED_PREFIX = 'chat_muted:';
export const CHAT_IMAGE_MARKER_PREFIX = 'chat_image:';
const TYPING_TTL_MS = 5000;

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

function parseMutedIds(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const ids = (raw as Record<string, unknown>).ids;
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(ids.filter((item): item is string => typeof item === 'string' && item.trim().length > 0))
  ).slice(0, 500);
}

export async function readMutedConversationIds(userId: string): Promise<Set<string>> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${CHAT_MUTED_PREFIX}${userId}` },
      select: { value: true },
    });
    return new Set(parseMutedIds(row?.value));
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
  const nextIds = Array.from(current).slice(-500);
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
