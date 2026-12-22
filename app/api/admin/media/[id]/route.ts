import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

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
    // Only serve media explicitly tagged as an uploaded admin diagram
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

    const bytes = Buffer.from(media.dataBase64, 'base64');
    return new NextResponse(bytes, {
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
