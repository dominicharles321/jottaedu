import { db } from '@/lib/db';
import { deleteStoredMediaObject } from '@/lib/objectStorage';

export interface CleanupMediaResult {
  scanned: number;
  orphanedCount: number;
  deletedCount: number;
  freedBytes: number;
  externalDeletedCount: number;
}

/**
 * Finds YardMedia records older than `minAgeHours` (default 24h) that are no longer
 * referenced by any active YardMessage, ChatMessage voice token, Admin diagram tag,
 * or Topic content URL, deletes external objects (S3/R2/Blob/Cloudinary) if any,
 * and removes the database rows.
 */
export async function cleanupOrphanedMedia(minAgeHours = 24): Promise<CleanupMediaResult> {
  const cutoff = new Date(Date.now() - Math.max(1, minAgeHours) * 3_600_000);
  const candidates = await db.yardMedia.findMany({
    where: { createdAt: { lt: cutoff } },
    orderBy: { createdAt: 'asc' },
    take: 250,
    select: {
      id: true,
      dataBase64: true,
      sizeBytes: true,
    },
  });

  if (candidates.length === 0) {
    return {
      scanned: 0,
      orphanedCount: 0,
      deletedCount: 0,
      freedBytes: 0,
      externalDeletedCount: 0,
    };
  }

  const candidateIds = candidates.map((m) => m.id);
  const adminKeys = candidateIds.map((id) => `admin_diagram:${id}`);
  const receiptKeys = candidateIds.map((id) => `payment_receipt:${id}`);

  const [yardMessages, markerRows, voiceMessages, imageMessages, topicMatches] = await Promise.all([
    db.yardMessage
      .findMany({
        where: { mediaId: { in: candidateIds }, isDeleted: false },
        select: { mediaId: true },
      })
      .catch(() => []),
    db.systemSetting
      .findMany({
        where: { key: { in: [...adminKeys, ...receiptKeys] } },
        select: { key: true },
      })
      .catch(() => []),
    db.chatMessage
      .findMany({
        where: { isDeleted: false, content: { contains: '[[voice:' } },
        select: { content: true },
        take: 1000,
      })
      .catch(() => []),
    db.chatMessage
      .findMany({
        where: { isDeleted: false, content: { contains: '[[image:' } },
        select: { content: true },
        take: 1000,
      })
      .catch(() => []),
    db.topic
      .findMany({
        where: { content: { contains: '/api/admin/media/' } },
        select: { content: true },
        take: 500,
      })
      .catch(() => []),
  ]);

  const activeIds = new Set<string>();
  for (const row of yardMessages) {
    if (typeof row.mediaId === 'string') activeIds.add(row.mediaId);
  }
  for (const marker of markerRows) {
    const id = marker.key.replace(/^(admin_diagram|payment_receipt):/, '');
    if (id) activeIds.add(id);
  }
  for (const msg of voiceMessages) {
    const matches = msg.content.match(/\[\[voice:([a-zA-Z0-9_-]+):/g);
    if (matches) {
      for (const token of matches) {
        const id = token.slice(8, -1);
        if (id) activeIds.add(id);
      }
    }
  }
  for (const msg of imageMessages) {
    const matches = msg.content.match(/\[\[image:([a-zA-Z0-9_-]+)\]\]/g);
    if (matches) {
      for (const token of matches) {
        const id = token.slice(8, -2);
        if (id) activeIds.add(id);
      }
    }
  }
  for (const topic of topicMatches) {
    const matches = topic.content.match(/\/api\/admin\/media\/([a-zA-Z0-9_-]+)/g);
    if (matches) {
      for (const url of matches) {
        const id = url.replace('/api/admin/media/', '');
        if (id) activeIds.add(id);
      }
    }
  }

  const orphans = candidates.filter((m) => !activeIds.has(m.id));
  if (orphans.length === 0) {
    return {
      scanned: candidates.length,
      orphanedCount: 0,
      deletedCount: 0,
      freedBytes: 0,
      externalDeletedCount: 0,
    };
  }

  let externalDeletedCount = 0;
  let freedBytes = 0;
  const deletedIds: string[] = [];

  for (const orphan of orphans) {
    const extRemoved = await deleteStoredMediaObject(orphan.dataBase64);
    if (extRemoved) externalDeletedCount += 1;
    deletedIds.push(orphan.id);
    freedBytes += orphan.sizeBytes || 0;
  }

  const dbDelete = await db.yardMedia.deleteMany({
    where: { id: { in: deletedIds } },
  });

  return {
    scanned: candidates.length,
    orphanedCount: orphans.length,
    deletedCount: dbDelete.count,
    freedBytes,
    externalDeletedCount,
  };
}
