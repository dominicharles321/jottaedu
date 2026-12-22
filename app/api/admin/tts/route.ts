import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import {
  DEFAULT_TTS_SETTINGS,
  sanitizeTtsSettings,
  TTS_MODELS,
  TTS_SETTING_KEY,
  TTS_STYLE_PRESETS,
  TTS_VOICES,
} from '@/lib/ttsConfig';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const row = await db.systemSetting.findUnique({ where: { key: TTS_SETTING_KEY } });
    const settings = sanitizeTtsSettings(row?.value);
    return NextResponse.json({
      settings,
      voices: TTS_VOICES,
      models: TTS_MODELS,
      presets: TTS_STYLE_PRESETS,
    });
  } catch (error) {
    console.warn('TTS settings fetch fell back to defaults:', error);
    return NextResponse.json({
      settings: DEFAULT_TTS_SETTINGS,
      voices: TTS_VOICES,
      models: TTS_MODELS,
      presets: TTS_STYLE_PRESETS,
    });
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const next = sanitizeTtsSettings(body);

  try {
    await db.systemSetting.upsert({
      where: { key: TTS_SETTING_KEY },
      create: { key: TTS_SETTING_KEY, value: { ...next } },
      update: { value: { ...next } },
    });

    try {
      await logAdminAction(admin.email, 'TTS_SETTINGS_UPDATED', TTS_SETTING_KEY, next);
    } catch {
      // Non-fatal audit log failure
    }

    return NextResponse.json({ success: true, settings: next });
  } catch (error) {
    console.error('Failed to save TTS settings:', error);
    return NextResponse.json({ error: 'Could not save site voice settings.' }, { status: 500 });
  }
}
