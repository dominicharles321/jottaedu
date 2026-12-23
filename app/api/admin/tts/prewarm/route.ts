import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { AiServiceError, generateTtsAudio } from '@/lib/ai/aiService';
import { db } from '@/lib/db';
import { buildTopicSpeechChunks } from '@/lib/reader/speechPages';
import {
  buildTtsCacheKey,
  getCachedTtsClip,
  hasCachedTtsClip,
  setCachedTtsClip,
} from '@/lib/ttsCache';
import {
  DEFAULT_TTS_SETTINGS,
  sanitizeTtsSettings,
  TTS_SETTING_KEY,
} from '@/lib/ttsConfig';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_TTS_CHARS = 2200;

async function getSavedTtsSettings() {
  try {
    const row = await db.systemSetting.findUnique({ where: { key: TTS_SETTING_KEY } });
    return sanitizeTtsSettings(row?.value);
  } catch {
    return DEFAULT_TTS_SETTINGS;
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const settings = await getSavedTtsSettings();
  const action = typeof body.action === 'string' ? body.action.toLowerCase() : 'warm';

  // Inspect returns the exact speech chunks a topic will produce and whether each is already cached
  if (action === 'inspect') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const content = typeof body.content === 'string' ? body.content : '';
    const gistSummary = typeof body.gistSummary === 'string' ? body.gistSummary : null;
    if (!title || !content.trim()) {
      return NextResponse.json({ chunks: [], cachedCount: 0, totalCount: 0, settings });
    }
    const rawChunks = buildTopicSpeechChunks({ title, content, gistSummary });
    const chunks = await Promise.all(
      rawChunks.map(async (chunk) => {
        const cacheKey = buildTtsCacheKey(chunk.text, settings);
        const alreadyCached = await hasCachedTtsClip(cacheKey);
        return { ...chunk, alreadyCached };
      })
    );
    return NextResponse.json({
      chunks,
      cachedCount: chunks.filter((c) => c.alreadyCached).length,
      totalCount: chunks.length,
      settings,
    });
  }

  // Warm a single page chunk into the shared server cache (RAM + DB/object storage)
  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    return NextResponse.json({ error: 'No speech text provided.' }, { status: 400 });
  }
  const text =
    rawText.length > MAX_TTS_CHARS ? `${rawText.slice(0, MAX_TTS_CHARS).trim()}...` : rawText;

  const cacheKey = buildTtsCacheKey(text, settings);
  const existing = await getCachedTtsClip(cacheKey);
  if (existing) {
    return NextResponse.json({
      ready: true,
      alreadyCached: true,
      voice: existing.voice,
      model: existing.model,
    });
  }

  try {
    const audio = await generateTtsAudio(text, {
      voice: settings.voice,
      model: settings.model,
      style: settings.style,
    });
    await setCachedTtsClip(cacheKey, {
      audioBase64: audio.audioBase64,
      mimeType: audio.mimeType,
      voice: settings.voice,
      model: settings.model,
    });
    return NextResponse.json({
      ready: true,
      alreadyCached: false,
      voice: settings.voice,
      model: settings.model,
    });
  } catch (error) {
    if (error instanceof AiServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Admin TTS prewarm error:', error);
    return NextResponse.json(
      { error: 'Could not pre-generate voice audio for this page.' },
      { status: 502 }
    );
  }
}
