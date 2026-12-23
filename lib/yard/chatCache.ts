import { makeSlugPart, type NormalizedReaction } from './chatFormat';

export interface CampusRoomSpec {
  slug: string;
  type: 'UNIVERSITY' | 'DEPARTMENT' | 'STUDY_GROUP';
  title: string;
  description: string;
  schoolId: string | null;
  schoolShort: string | null;
  department: string | null;
}

export interface ReplyPreview {
  id: string;
  author: string;
  text: string;
  isVoice?: boolean;
  isImage?: boolean;
  isDeleted?: boolean;
}

export interface CacheableThreadBubble {
  id: string;
  clientMessageId?: string | null;
  sender: 'me' | 'them';
  author: string;
  text: string;
  time: string;
  createdAt: string;
  read?: boolean;
  edited?: boolean;
  isVoice?: boolean;
  voiceSeconds?: number;
  voiceUrl?: string;
  isImage?: boolean;
  imageUrl?: string;
  replyTo?: ReplyPreview | null;
  reactions: NormalizedReaction[];
  pending?: boolean;
  failed?: boolean;
}

export function buildDefaultCampusRoomSpecs(
  schoolId: string,
  schoolShort: string,
  department: string
): CampusRoomSpec[] {
  const schoolPart = makeSlugPart(schoolShort);
  const deptPart = makeSlugPart(department || 'general');

  const specs: CampusRoomSpec[] = [
    {
      slug: `uni-${schoolPart}`,
      type: 'UNIVERSITY',
      title: `${schoolShort} Campus Lounge`,
      description: `Live campus room for verified ${schoolShort} students.`,
      schoolId,
      schoolShort,
      department: null,
    },
  ];

  if (deptPart) {
    specs.push({
      slug: `dept-${schoolPart}-${deptPart}`,
      type: 'DEPARTMENT',
      title: `${schoolShort} · ${department}`,
      description: `Study notes, timetable updates & Q&A for ${department}.`,
      schoolId,
      schoolShort,
      department,
    });
  }

  specs.push({
    slug: 'campus-national-commons',
    type: 'STUDY_GROUP',
    title: 'All-Campus Study Commons',
    description: 'Cross-university exam prep, past questions & study tips.',
    schoolId: null,
    schoolShort: 'ALL',
    department: null,
  });

  return specs;
}

export function findMissingCampusRoomSpecs(
  specs: CampusRoomSpec[],
  existingSlugs: ReadonlyArray<string | null | undefined>
): CampusRoomSpec[] {
  const slugSet = new Set<string>();
  for (let i = 0; i < existingSlugs.length; i++) {
    const slug = existingSlugs[i];
    if (typeof slug === 'string' && slug.length > 0) {
      slugSet.add(slug);
    }
  }
  return specs.filter((spec) => !slugSet.has(spec.slug));
}

export function mergeThreadMessages(
  prev: CacheableThreadBubble[],
  incoming: CacheableThreadBubble[],
  options: { delta: boolean; peerReadAtMs: number; deletedIds?: ReadonlyArray<string> }
): { messages: CacheableThreadBubble[]; latestSettledCreatedAt: string | null } {
  const { delta, peerReadAtMs, deletedIds } = options;
  const deletedSet =
    Array.isArray(deletedIds) && deletedIds.length > 0 ? new Set(deletedIds) : null;

  let merged: CacheableThreadBubble[];
  if (delta) {
    merged = deletedSet ? prev.filter((m) => !deletedSet.has(m.id)) : [...prev];
    const indexById = new Map<string, number>();
    const indexByClientId = new Map<string, number>();
    merged.forEach((m, idx) => {
      indexById.set(m.id, idx);
      if (m.clientMessageId) indexByClientId.set(m.clientMessageId, idx);
    });

    for (const msg of incoming) {
      if (deletedSet?.has(msg.id)) continue;
      const existingById = indexById.get(msg.id);
      if (existingById !== undefined) {
        merged[existingById] = msg;
        continue;
      }
      if (msg.clientMessageId) {
        const existingByClientId = indexByClientId.get(msg.clientMessageId);
        if (existingByClientId !== undefined) {
          merged[existingByClientId] = msg;
          indexById.set(msg.id, existingByClientId);
          continue;
        }
      }
      const nextIndex = merged.length;
      merged.push(msg);
      indexById.set(msg.id, nextIndex);
      if (msg.clientMessageId) indexByClientId.set(msg.clientMessageId, nextIndex);
    }
  } else {
    const incomingClientIds = new Set(
      incoming.map((m) => m.clientMessageId).filter((id): id is string => Boolean(id))
    );
    const pendingExtras = prev.filter(
      (m) => m.pending && (!m.clientMessageId || !incomingClientIds.has(m.clientMessageId))
    );
    merged = [...incoming, ...pendingExtras];
  }

  const reconciled =
    peerReadAtMs > 0
      ? merged.map((m) =>
          m.sender === 'me' && !m.pending && Date.parse(m.createdAt) <= peerReadAtMs
            ? { ...m, read: true }
            : m
        )
      : merged;

  let latestSettledCreatedAt: string | null = null;
  for (let i = reconciled.length - 1; i >= 0; i--) {
    const item = reconciled[i];
    if (!item.pending && item.createdAt) {
      latestSettledCreatedAt = item.createdAt;
      break;
    }
  }

  return { messages: reconciled, latestSettledCreatedAt };
}

export function trimCachedMessages(
  messages: CacheableThreadBubble[],
  limit = 40
): CacheableThreadBubble[] {
  const settled = messages.filter((m) => !m.pending && !m.failed);
  if (settled.length <= limit) return settled;
  return settled.slice(-limit);
}
