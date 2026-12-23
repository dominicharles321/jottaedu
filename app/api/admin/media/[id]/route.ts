import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getPublicMediaRedirectUrl, readStoredMediaBytes } from '@/lib/objectStorage';

export const dynamic = 'force-dynamic';

const ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const ALLOWED_SERVE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !ID_PATTERN.test(id)) {
    return NextResponse.json({ error: 'Invalid diagram ID.' }, { status: 400 });
  }

  try {
    const marker = await db.systemSetting.findUnique({
      where: { key: `admin_diagram:${id}` },
      select: { key: true },
    });
    if (!marker) {
      return NextResponse.json({ error: 'Diagram not found.' }, { status: 404 });
    }

    const media = await db.yardMedia.findUnique({
      where: { id },
      select: { mimeType: true, dataBase64: true },
    });
    if (!media || !ALLOWED_SERVE_TYPES.has(media.mimeType)) {
      return NextResponse.json({ error: 'Diagram not found.' }, { status: 404 });
    }

    const redirectUrl = getPublicMediaRedirectUrl(media.dataBase64, 'image');
    if (redirectUrl) {
      return NextResponse.redirect(redirectUrl, {
        status: 302,
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=31536000',
        },
      });
    }

    const bytes = await readStoredMediaBytes(media.dataBase64);
    if (!bytes) {
      return NextResponse.json({ error: 'Diagram not found in storage.' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': media.mimeType,
        'Content-Length': String(bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    console.error('Admin diagram serve failed:', error);
    return NextResponse.json({ error: 'Could not load diagram.' }, { status: 500 });
  }
}
