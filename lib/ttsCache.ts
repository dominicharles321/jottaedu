import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { readStoredMediaBytes, resolveStorageBackend, uploadObjectBytes } from '@/lib/objectStorage';
import type { TtsSettings } from '@/lib/ttsConfig';

export const TTS_CACHE_PREFIX = 'tts_cache:';
export const NON_PASS_DAILY_TTS_LIMIT = 15;
const MEMORY_LRU_MAX = 40;
const DB_CACHE_MAX_ENTRIES = 160;

export interface CachedTtsClip {
  audioBase64: string;
  mimeType: string;
  voice: string;
  model: string;
}

interface StoredTtsMeta {
  voice: string;
  model: string;
  mimeType: string;
  pointerOrBase64: string;
  createdAt: number;
}

const memoryCache = new Map<string, CachedTtsClip>();

export function normalizeSpeechTextForCache(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function buildTtsCacheKey(
  text: string,
  settings: Pick<TtsSettings, 'voice' | 'model' | 'style'>
): string {
  const canonical = [
    normalizeSpeechTextForCache(text),
    settings.voice.trim(),
    settings.model.trim(),
    settings.style.trim(),
  ].join('|');
  return createHash('sha256').update(canonical).digest('hex').slice(0, 32);
}

function setMemoryCache(cacheKey: string, clip: CachedTtsClip): void {
  if (memoryCache.has(cacheKey)) {
    memoryCache.delete(cacheKey);
  }
  memoryCache.set(cacheKey, clip);
  while (memoryCache.size > MEMORY_LRU_MAX) {
    const oldest = memoryCache.keys().next().value;
    if (!oldest) break;
    memoryCache.delete(oldest);
  }
}

export async function hasCachedTtsClip(cacheKey: string): Promise<boolean> {
  if (memoryCache.has(cacheKey)) {
    return true;
  }
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${TTS_CACHE_PREFIX}${cacheKey}` },
      select: { key: true },
    });
    return Boolean(row?.key);
  } catch {
    return false;
  }
}

export async function getCachedTtsClip(cacheKey: string): Promise<CachedTtsClip | null> {
  const inMem = memoryCache.get(cacheKey);
  if (inMem) {
    // refresh LRU position
    memoryCache.delete(cacheKey);
    memoryCache.set(cacheKey, inMem);
    return inMem;
  }

  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${TTS_CACHE_PREFIX}${cacheKey}` },
      select: { value: true },
    });
    if (!row?.value || typeof row.value !== 'object' || Array.isArray(row.value)) {
      return null;
    }
    const meta = row.value as Partial<StoredTtsMeta>;
    if (typeof meta.pointerOrBase64 !== 'string' || !meta.pointerOrBase64) return null;

    const bytes = await readStoredMediaBytes(meta.pointerOrBase64);
    if (!bytes || bytes.length === 0) return null;

    const clip: CachedTtsClip = {
      audioBase64: bytes.toString('base64'),
      mimeType: typeof meta.mimeType === 'string' && meta.mimeType ? meta.mimeType : 'audio/wav',
      voice: typeof meta.voice === 'string' ? meta.voice : 'Kore',
      model: typeof meta.model === 'string' ? meta.model : 'gemini-3.8-flash-lite-tts',
    };
    setMemoryCache(cacheKey, clip);
    return clip;
  } catch {
    return null;
  }
}

export async function setCachedTtsClip(cacheKey: string, clip: CachedTtsClip): Promise<void> {
  setMemoryCache(cacheKey, clip);

  try {
    const bytes = Buffer.from(clip.audioBase64, 'base64');
    // Only persist inline to Postgres when reasonably sized (< 1.2 MB) or when external object storage is active
    const backend = resolveStorageBackend('audio');
    if (backend === 'inline' && bytes.length > 1200 * 1024) {
      return;
    }

    const uploaded = await uploadObjectBytes({
      folder: 'tts-audio',
      filename: `${cacheKey}.wav`,
      mimeType: clip.mimeType,
      bytes,
    });

    const meta: StoredTtsMeta = {
      voice: clip.voice,
      model: clip.model,
      mimeType: clip.mimeType,
      pointerOrBase64: uploaded.storedValue,
      createdAt: Date.now(),
    };

    await db.systemSetting.upsert({
      where: { key: `${TTS_CACHE_PREFIX}${cacheKey}` },
      create: {
        key: `${TTS_CACHE_PREFIX}${cacheKey}`,
        value: meta as unknown as Prisma.InputJsonValue,
      },
      update: {
        value: meta as unknown as Prisma.InputJsonValue,
      },
    });

    // Opportunistically prune oldest cached TTS entries (~10% of writes)
    if (Math.random() < 0.1) {
      void pruneOldTtsCacheEntries().catch(() => null);
    }
  } catch {
    // Non-fatal: RAM cache already succeeded
  }
}

async function pruneOldTtsCacheEntries(): Promise<void> {
  const rows = await db.systemSetting.findMany({
    where: { key: { contains: TTS_CACHE_PREFIX } },
    orderBy: { updatedAt: 'desc' },
    select: { key: true },
  });
  const ttsKeys = rows.filter((r) => r.key.startsWith(TTS_CACHE_PREFIX));
  if (ttsKeys.length <= DB_CACHE_MAX_ENTRIES) return;
  const toDelete = ttsKeys.slice(DB_CACHE_MAX_ENTRIES).map((r) => r.key);
  if (toDelete.length > 0) {
    await db.systemSetting.deleteMany({ where: { key: { in: toDelete } } });
  }
}

export function checkNonPassDailyQuota(params: {
  isAdmin: boolean;
  hasActivePass: boolean;
  usedToday: number;
  limit?: number;
}): { allowed: boolean; remaining: number } {
  if (params.isAdmin || params.hasActivePass) {
    return { allowed: true, remaining: Number.POSITIVE_INFINITY };
  }
  const limit = params.limit ?? NON_PASS_DAILY_TTS_LIMIT;
  const remaining = Math.max(0, limit - Math.max(0, params.usedToday));
  return {
    allowed: params.usedToday < limit,
    remaining,
  };
}
