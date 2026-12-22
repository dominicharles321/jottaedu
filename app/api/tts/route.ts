import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { AiServiceError, generateTtsAudio } from '@/lib/ai/aiService';
import { checkAndRecordRateLimit } from '@/lib/security';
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

    const isAdmin = Boolean(email && (await resolveIsAdminEmail(email)));

    if (userId && !isAdmin) {
      try {
        const rate = await checkAndRecordRateLimit(userId, 'reader_tts', 30, 60_000 * 10);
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
    const text = rawText.length > MAX_TTS_CHARS ? `${rawText.slice(0, MAX_TTS_CHARS).trim()}...` : rawText;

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

    const audio = await generateTtsAudio(text, {
      voice: effective.voice,
      model: effective.model,
      style: effective.style,
    });

    return NextResponse.json({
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
