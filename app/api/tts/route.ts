import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { AiServiceError, generateTtsAudio } from '@/lib/ai/aiService';
import { checkUserAccessAndDevice } from '@/lib/deviceLock';
import { checkAndRecordRateLimit } from '@/lib/security';
import {
  buildTtsCacheKey,
  checkNonPassDailyQuota,
  getCachedTtsClip,
  NON_PASS_DAILY_TTS_LIMIT,
  setCachedTtsClip,
} from '@/lib/ttsCache';
import {
  DEFAULT_TTS_SETTINGS,
  sanitizeTtsSettings,
  TTS_SETTING_KEY,
} from '@/lib/ttsConfig';

export const maxDuration = 45;
export const dynamic = 'force-dynamic';

const MAX_TTS_CHARS = 2200;

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    const email = session?.user?.email?.trim().toLowerCase() ?? '';
    if (!userId && !email) {
      return NextResponse.json(
        { error: 'Sign in to use the natural Jotta voice.' },
        { status: 401 }
      );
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

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      return NextResponse.json({ error: 'No text provided to read aloud.' }, { status: 400 });
    }
    const text =
      rawText.length > MAX_TTS_CHARS ? `${rawText.slice(0, MAX_TTS_CHARS).trim()}...` : rawText;
    const cacheOnly = body.cacheOnly === true;

    const isAdmin = Boolean(email && (await resolveIsAdminEmail(email)));

    let saved = DEFAULT_TTS_SETTINGS;
    try {
      const row = await db.systemSetting.findUnique({ where: { key: TTS_SETTING_KEY } });
      saved = sanitizeTtsSettings(row?.value);
    } catch {
      saved = DEFAULT_TTS_SETTINGS;
    }

    // Only admins can preview override voice/model/style before saving site-wide
    const effective = isAdmin
      ? sanitizeTtsSettings({
          voice: body.voice ?? saved.voice,
          model: body.model ?? saved.model,
          style: body.style ?? saved.style,
        })
      : saved;

    const cacheKey = buildTtsCacheKey(text, effective);
    const cached = await getCachedTtsClip(cacheKey);
    if (cached) {
      return NextResponse.json({
        cached: true,
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        voice: cached.voice,
        model: cached.model,
      });
    }

    if (cacheOnly) {
      return NextResponse.json({
        cached: false,
        voice: effective.voice,
        model: effective.model,
      });
    }

    // Rate limit & Pass vs free-tier guardrails apply only on fresh Gemini synthesis (cache hits are free & instant)
    if (userId && !isAdmin) {
      const accessCheck = await checkUserAccessAndDevice(userId).catch(() => ({
        hasActivePass: false as const,
      }));
      const hasActivePass = accessCheck.hasActivePass;

      try {
        const since24h = new Date(Date.now() - 86_400_000);
        const usedToday = await db.rateLimitEvent.count({
          where: { userId, action: 'tts_synth_daily', createdAt: { gte: since24h } },
        });
        const quota = checkNonPassDailyQuota({
          isAdmin,
          hasActivePass,
          usedToday,
          limit: NON_PASS_DAILY_TTS_LIMIT,
        });
        if (!quota.allowed) {
          return NextResponse.json(
            {
              error: `Free daily Studio Voice limit (${NON_PASS_DAILY_TTS_LIMIT} new pages) reached. Unlock a Semester Pass for unlimited Studio Voice or switch to device voice.`,
              code: 'DAILY_TTS_LIMIT',
            },
            { status: 429 }
          );
        }

        const burstLimit = hasActivePass ? 45 : 20;
        const rate = await checkAndRecordRateLimit(userId, 'reader_tts', burstLimit, 60_000 * 10);
        if (!rate.allowed) {
          return NextResponse.json(
            { error: 'Voice playback limit reached for now. Please try again shortly.' },
            { status: 429 }
          );
        }
      } catch (rateErr) {
        console.warn('TTS rate limit skipped:', rateErr);
      }
    }

    const audio = await generateTtsAudio(text, {
      voice: effective.voice,
      model: effective.model,
      style: effective.style,
    });

    const clip = {
      audioBase64: audio.audioBase64,
      mimeType: audio.mimeType,
      voice: effective.voice,
      model: effective.model,
    };

    // Record daily synthesis usage + persist to shared cache without blocking playback response
    if (userId && !isAdmin) {
      void db.rateLimitEvent
        .create({ data: { userId, action: 'tts_synth_daily' } })
        .catch(() => null);
    }
    void setCachedTtsClip(cacheKey, clip);

    return NextResponse.json({
      cached: false,
      audioBase64: audio.audioBase64,
      mimeType: audio.mimeType,
      voice: effective.voice,
      model: effective.model,
    });
  } catch (error) {
    if (error instanceof AiServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('TTS generation error:', error);
    return NextResponse.json(
      { error: 'Could not generate natural voice audio right now.' },
      { status: 502 }
    );
  }
}
