import { db } from '@/lib/db';

export type AiFeatureTag =
  | 'vision_mod'
  | 'profile_photo'
  | 'coach'
  | 'tts'
  | 'study_ai'
  | 'admin_ai'
  | 'other';

export interface AiKeyCandidate {
  name: string;
  value: string;
}

export interface KeyCooldownState {
  untilMs: number;
  reason: 'quota' | 'auth';
}

export interface DailyQuotaStats {
  dayKey: string;
  totalRequests: number;
  totalQuotaHits: number;
  totalAuthErrors: number;
  byKey: Record<string, { requests: number; quotaHits: number; authErrors: number }>;
  byFeature: Record<string, { requests: number; quotaHits: number }>;
  updatedAt: string;
}

export interface AiQuotaSnapshot {
  dayKey: string;
  totalRequests: number;
  totalQuotaHits: number;
  totalAuthErrors: number;
  configuredGeminiKeys: string[];
  groqConfigured: boolean;
  keys: Array<{
    name: string;
    requests: number;
    quotaHits: number;
    authErrors: number;
    cooldownSecondsRemaining: number;
    cooldownReason: 'quota' | 'auth' | null;
  }>;
  features: Array<{
    feature: string;
    requests: number;
    quotaHits: number;
  }>;
  updatedAt: string | null;
}

export const QUOTA_COOLDOWN_MS = 60_000;
export const AUTH_COOLDOWN_MS = 10 * 60_000;
const STATS_KEY_PREFIX = 'ai_quota_stats:';
const FLUSH_INTERVAL_MS = 15_000;
const FLUSH_EVENT_THRESHOLD = 10;

let roundRobinCursor = 0;
const cooldownByKey = new Map<string, KeyCooldownState>();

// Lightweight in-memory delta buffer so student requests never wait on telemetry writes.
let activeDayKey = getUtcDayKey();
let pendingFlushEvents = 0;
let lastFlushAt = 0;
let flushInFlight: Promise<void> | null = null;
const pendingStats: DailyQuotaStats = createEmptyDailyStats(activeDayKey);

export function getUtcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function createEmptyDailyStats(dayKey: string): DailyQuotaStats {
  return {
    dayKey,
    totalRequests: 0,
    totalQuotaHits: 0,
    totalAuthErrors: 0,
    byKey: {},
    byFeature: {},
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Pure helper: orders configured keys starting from a round-robin offset while
 * moving keys currently in cooldown behind healthy keys. If every key is cooling
 * down, returns them ordered by soonest cooldown expiry so callers still have a
 * deterministic last-resort order.
 */
export function orderKeysWithCooldown(
  keys: readonly AiKeyCandidate[],
  cursor: number,
  cooldowns: ReadonlyMap<string, KeyCooldownState>,
  nowMs: number = Date.now()
): AiKeyCandidate[] {
  if (keys.length <= 1) return [...keys];
  const offset = ((cursor % keys.length) + keys.length) % keys.length;
  const rotated = [...keys.slice(offset), ...keys.slice(0, offset)];

  const healthy: AiKeyCandidate[] = [];
  const cooling: Array<{ candidate: AiKeyCandidate; untilMs: number }> = [];

  for (const candidate of rotated) {
    const state = cooldowns.get(candidate.name);
    if (state && state.untilMs > nowMs) {
      cooling.push({ candidate, untilMs: state.untilMs });
    } else {
      healthy.push(candidate);
    }
  }

  cooling.sort((a, b) => a.untilMs - b.untilMs);
  return [...healthy, ...cooling.map((item) => item.candidate)];
}

export function pickOrderedGeminiKeys(keys: readonly AiKeyCandidate[]): AiKeyCandidate[] {
  const ordered = orderKeysWithCooldown(keys, roundRobinCursor, cooldownByKey, Date.now());
  roundRobinCursor = (roundRobinCursor + 1) % Math.max(1, keys.length);
  return ordered;
}

export function markKeyCooldown(
  keyName: string,
  reason: 'quota' | 'auth',
  nowMs: number = Date.now()
): void {
  const duration = reason === 'auth' ? AUTH_COOLDOWN_MS : QUOTA_COOLDOWN_MS;
  cooldownByKey.set(keyName, {
    untilMs: nowMs + duration,
    reason,
  });
}

export function clearKeyCooldown(keyName: string): void {
  cooldownByKey.delete(keyName);
}

function rotateBufferIfNewDay(): void {
  const today = getUtcDayKey();
  if (today !== activeDayKey) {
    activeDayKey = today;
    pendingStats.dayKey = today;
    pendingStats.totalRequests = 0;
    pendingStats.totalQuotaHits = 0;
    pendingStats.totalAuthErrors = 0;
    pendingStats.byKey = {};
    pendingStats.byFeature = {};
    pendingStats.updatedAt = new Date().toISOString();
    pendingFlushEvents = 0;
  }
}

function ensureKeyBucket(stats: DailyQuotaStats, keyName: string) {
  if (!stats.byKey[keyName]) {
    stats.byKey[keyName] = { requests: 0, quotaHits: 0, authErrors: 0 };
  }
  return stats.byKey[keyName];
}

function ensureFeatureBucket(stats: DailyQuotaStats, feature: string) {
  if (!stats.byFeature[feature]) {
    stats.byFeature[feature] = { requests: 0, quotaHits: 0 };
  }
  return stats.byFeature[feature];
}

export function mergeQuotaStats(base: DailyQuotaStats, delta: DailyQuotaStats): DailyQuotaStats {
  const merged: DailyQuotaStats = {
    dayKey: delta.dayKey,
    totalRequests: base.totalRequests + delta.totalRequests,
    totalQuotaHits: base.totalQuotaHits + delta.totalQuotaHits,
    totalAuthErrors: base.totalAuthErrors + delta.totalAuthErrors,
    byKey: { ...base.byKey },
    byFeature: { ...base.byFeature },
    updatedAt: new Date().toISOString(),
  };

  for (const [k, v] of Object.entries(delta.byKey)) {
    const existing = merged.byKey[k] ?? { requests: 0, quotaHits: 0, authErrors: 0 };
    merged.byKey[k] = {
      requests: existing.requests + v.requests,
      quotaHits: existing.quotaHits + v.quotaHits,
      authErrors: existing.authErrors + v.authErrors,
    };
  }

  for (const [f, v] of Object.entries(delta.byFeature)) {
    const existing = merged.byFeature[f] ?? { requests: 0, quotaHits: 0 };
    merged.byFeature[f] = {
      requests: existing.requests + v.requests,
      quotaHits: existing.quotaHits + v.quotaHits,
    };
  }

  return merged;
}

function parseStoredStats(raw: unknown, dayKey: string): DailyQuotaStats {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyDailyStats(dayKey);
  }
  const rec = raw as Record<string, unknown>;
  const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const byKey: DailyQuotaStats['byKey'] = {};
  if (rec.byKey && typeof rec.byKey === 'object' && !Array.isArray(rec.byKey)) {
    for (const [k, v] of Object.entries(rec.byKey as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const entry = v as Record<string, unknown>;
        byKey[k] = {
          requests: safeNum(entry.requests),
          quotaHits: safeNum(entry.quotaHits),
          authErrors: safeNum(entry.authErrors),
        };
      }
    }
  }
  const byFeature: DailyQuotaStats['byFeature'] = {};
  if (rec.byFeature && typeof rec.byFeature === 'object' && !Array.isArray(rec.byFeature)) {
    for (const [f, v] of Object.entries(rec.byFeature as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const entry = v as Record<string, unknown>;
        byFeature[f] = {
          requests: safeNum(entry.requests),
          quotaHits: safeNum(entry.quotaHits),
        };
      }
    }
  }
  return {
    dayKey: typeof rec.dayKey === 'string' ? rec.dayKey : dayKey,
    totalRequests: safeNum(rec.totalRequests),
    totalQuotaHits: safeNum(rec.totalQuotaHits),
    totalAuthErrors: safeNum(rec.totalAuthErrors),
    byKey,
    byFeature,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
  };
}

function drainPendingStats(): DailyQuotaStats | null {
  if (pendingFlushEvents === 0) return null;
  const snapshot: DailyQuotaStats = {
    dayKey: pendingStats.dayKey,
    totalRequests: pendingStats.totalRequests,
    totalQuotaHits: pendingStats.totalQuotaHits,
    totalAuthErrors: pendingStats.totalAuthErrors,
    byKey: pendingStats.byKey,
    byFeature: pendingStats.byFeature,
    updatedAt: new Date().toISOString(),
  };
  pendingStats.totalRequests = 0;
  pendingStats.totalQuotaHits = 0;
  pendingStats.totalAuthErrors = 0;
  pendingStats.byKey = {};
  pendingStats.byFeature = {};
  pendingFlushEvents = 0;
  lastFlushAt = Date.now();
  return snapshot;
}

function scheduleFlush(force: boolean = false): void {
  if (pendingFlushEvents === 0 || flushInFlight) return;
  const elapsed = Date.now() - lastFlushAt;
  if (!force && pendingFlushEvents < FLUSH_EVENT_THRESHOLD && elapsed < FLUSH_INTERVAL_MS) {
    return;
  }
  const delta = drainPendingStats();
  if (!delta) return;

  flushInFlight = (async () => {
    try {
      const storageKey = `${STATS_KEY_PREFIX}${delta.dayKey}`;
      const existing = await db.systemSetting.findUnique({
        where: { key: storageKey },
        select: { value: true },
      });
      const merged = mergeQuotaStats(parseStoredStats(existing?.value, delta.dayKey), delta);
      await db.systemSetting.upsert({
        where: { key: storageKey },
        create: { key: storageKey, value: merged as unknown as object },
        update: { value: merged as unknown as object },
      });
    } catch {
      // Never impact student requests if telemetry persistence fails.
    } finally {
      flushInFlight = null;
    }
  })();
}

export function recordAiCallOutcome(params: {
  keyName: string;
  feature: AiFeatureTag;
  outcome: 'ok' | 'quota' | 'auth' | 'error';
}): void {
  rotateBufferIfNewDay();
  pendingStats.totalRequests += 1;
  const keyBucket = ensureKeyBucket(pendingStats, params.keyName);
  keyBucket.requests += 1;
  const featureBucket = ensureFeatureBucket(pendingStats, params.feature);
  featureBucket.requests += 1;

  if (params.outcome === 'quota') {
    pendingStats.totalQuotaHits += 1;
    keyBucket.quotaHits += 1;
    featureBucket.quotaHits += 1;
    markKeyCooldown(params.keyName, 'quota');
    pendingFlushEvents += 1;
    scheduleFlush(true);
    return;
  }

  if (params.outcome === 'auth') {
    pendingStats.totalAuthErrors += 1;
    keyBucket.authErrors += 1;
    markKeyCooldown(params.keyName, 'auth');
    pendingFlushEvents += 1;
    scheduleFlush(true);
    return;
  }

  if (params.outcome === 'ok') {
    clearKeyCooldown(params.keyName);
  }
  pendingFlushEvents += 1;
  scheduleFlush(false);
}

export async function getAiQuotaSnapshot(params: {
  configuredGeminiKeys: string[];
  groqConfigured: boolean;
}): Promise<AiQuotaSnapshot> {
  rotateBufferIfNewDay();
  const dayKey = getUtcDayKey();
  const storageKey = `${STATS_KEY_PREFIX}${dayKey}`;
  const storedRow = await db.systemSetting
    .findUnique({ where: { key: storageKey }, select: { value: true } })
    .catch(() => null);

  const stored = parseStoredStats(storedRow?.value, dayKey);
  const combined =
    pendingFlushEvents > 0
      ? mergeQuotaStats(stored, {
          ...pendingStats,
          byKey: { ...pendingStats.byKey },
          byFeature: { ...pendingStats.byFeature },
        })
      : stored;

  const nowMs = Date.now();
  const allKeyNames = Array.from(
    new Set([
      ...params.configuredGeminiKeys,
      ...(params.groqConfigured ? ['GROQ_API_KEY'] : []),
      ...Object.keys(combined.byKey),
    ])
  );

  const keys = allKeyNames.map((name) => {
    const bucket = combined.byKey[name] ?? { requests: 0, quotaHits: 0, authErrors: 0 };
    const cooldown = cooldownByKey.get(name);
    const activeCooldown = cooldown && cooldown.untilMs > nowMs ? cooldown : null;
    return {
      name,
      requests: bucket.requests,
      quotaHits: bucket.quotaHits,
      authErrors: bucket.authErrors,
      cooldownSecondsRemaining: activeCooldown
        ? Math.ceil((activeCooldown.untilMs - nowMs) / 1000)
        : 0,
      cooldownReason: activeCooldown ? activeCooldown.reason : null,
    };
  });

  const features = Object.entries(combined.byFeature)
    .map(([feature, counts]) => ({
      feature,
      requests: counts.requests,
      quotaHits: counts.quotaHits,
    }))
    .sort((a, b) => b.quotaHits - a.quotaHits || b.requests - a.requests);

  return {
    dayKey,
    totalRequests: combined.totalRequests,
    totalQuotaHits: combined.totalQuotaHits,
    totalAuthErrors: combined.totalAuthErrors,
    configuredGeminiKeys: params.configuredGeminiKeys,
    groqConfigured: params.groqConfigured,
    keys,
    features,
    updatedAt: storedRow ? combined.updatedAt : pendingFlushEvents > 0 ? pendingStats.updatedAt : null,
  };
}
