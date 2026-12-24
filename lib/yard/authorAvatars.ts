import { db } from '@/lib/db';
import { readAvatarUrlMap } from '@/lib/profileAvatar';

export interface AuthorAvatarLookup {
  resolveUserId: (rawUserId: string | null | undefined, nickname: string) => string | null;
  resolveAvatarUrl: (rawUserId: string | null | undefined, nickname: string) => string | null;
}

export interface AuthorRefInput {
  userId?: string | null;
  nickname: string;
}

/**
 * Resolves author userId and avatarUrl for a list of Yard posts/replies in 2
 * batched queries max (plus nickname fallback for legacy rows with null userId).
 */
export async function resolveAuthorAvatarLookup(
  refs: AuthorRefInput[]
): Promise<AuthorAvatarLookup> {
  const userIds = new Set<string>();
  const missingNicknames = new Set<string>();

  for (const ref of refs) {
    if (ref.userId && ref.userId.trim()) {
      userIds.add(ref.userId.trim());
    } else if (ref.nickname && ref.nickname.trim()) {
      missingNicknames.add(ref.nickname.trim().toLowerCase());
    }
  }

  const nickToUserId = new Map<string, string>();
  if (missingNicknames.size > 0) {
    try {
      const profiles = await db.profile.findMany({
        where: { nicknameLower: { in: Array.from(missingNicknames) } },
        select: { userId: true, nicknameLower: true },
      });
      for (const p of profiles) {
        if (p.nicknameLower && p.userId) {
          nickToUserId.set(p.nicknameLower, p.userId);
          userIds.add(p.userId);
        }
      }
    } catch {
      // Non-fatal fallback: posts still render with initials
    }
  }

  const avatarMap = await readAvatarUrlMap(Array.from(userIds));

  const resolveUserId = (rawUserId: string | null | undefined, nickname: string): string | null => {
    const direct = rawUserId?.trim();
    if (direct) return direct;
    const key = nickname?.trim().toLowerCase();
    return (key && nickToUserId.get(key)) || null;
  };

  const resolveAvatarUrl = (rawUserId: string | null | undefined, nickname: string): string | null => {
    const uid = resolveUserId(rawUserId, nickname);
    return (uid && avatarMap.get(uid)) || null;
  };

  return { resolveUserId, resolveAvatarUrl };
}

/**
 * Pure helper to flatten nested Yard messages/replies into author refs.
 */
export function collectYardAuthorRefs(
  items: Array<{
    userId?: string | null;
    nickname: string;
    replies?: Array<{
      userId?: string | null;
      nickname: string;
      replies?: Array<{ userId?: string | null; nickname: string }>;
    }>;
  }>
): AuthorRefInput[] {
  const refs: AuthorRefInput[] = [];
  for (const item of items) {
    refs.push({ userId: item.userId, nickname: item.nickname });
    for (const reply of item.replies ?? []) {
      refs.push({ userId: reply.userId, nickname: reply.nickname });
      for (const nested of reply.replies ?? []) {
        refs.push({ userId: nested.userId, nickname: nested.nickname });
      }
    }
  }
  return refs;
}
