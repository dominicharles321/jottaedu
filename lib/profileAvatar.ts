import { db } from '@/lib/db';

export const PROFILE_AVATAR_PREFIX = 'profile_avatar:';

function parseMediaId(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const mediaId = (raw as Record<string, unknown>).mediaId;
  if (typeof mediaId !== 'string') return null;
  const trimmed = mediaId.trim();
  if (!trimmed || trimmed.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function avatarUrlFromMediaId(mediaId: string | null): string | null {
  return mediaId ? `/api/yard/media/${mediaId}` : null;
}

export async function readAvatarUrl(userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${PROFILE_AVATAR_PREFIX}${userId}` },
      select: { value: true },
    });
    return avatarUrlFromMediaId(parseMediaId(row?.value));
  } catch {
    return null;
  }
}

export async function readAvatarUrlMap(userIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return result;
  try {
    const rows = await db.systemSetting.findMany({
      where: {
        key: { in: uniqueIds.map((id) => `${PROFILE_AVATAR_PREFIX}${id}`) },
      },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      if (!row.key.startsWith(PROFILE_AVATAR_PREFIX)) continue;
      const uid = row.key.slice(PROFILE_AVATAR_PREFIX.length);
      const url = avatarUrlFromMediaId(parseMediaId(row.value));
      if (url) result.set(uid, url);
    }
  } catch {
    // Non-fatal fallback
  }
  return result;
}

export async function setProfileAvatar(userId: string, mediaId: string): Promise<string> {
  const updatedAt = new Date().toISOString();
  await db.systemSetting.upsert({
    where: { key: `${PROFILE_AVATAR_PREFIX}${userId}` },
    create: {
      key: `${PROFILE_AVATAR_PREFIX}${userId}`,
      value: { mediaId, updatedAt },
    },
    update: {
      value: { mediaId, updatedAt },
    },
  });
  return `/api/yard/media/${mediaId}`;
}

export async function clearProfileAvatar(userId: string): Promise<void> {
  await db.systemSetting
    .deleteMany({
      where: { key: `${PROFILE_AVATAR_PREFIX}${userId}` },
    })
    .catch(() => null);
}
