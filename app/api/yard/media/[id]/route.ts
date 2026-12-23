import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getPublicMediaRedirectUrl, readStoredMediaBytes } from '@/lib/objectStorage';
import { isMissingSchemaError } from '@/lib/security';
import { ALLOWED_YARD_IMAGE_TYPES } from '@/lib/yardMedia';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const id = (params.id ?? '').trim();
  if (!id || id.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid media ID.' }, { status: 400 });
  }

  try {
    const media = await db.yardMedia.findUnique({
      where: { id },
      select: { id: true, mimeType: true, dataBase64: true },
    });
    if (!media || !ALLOWED_YARD_IMAGE_TYPES.has(media.mimeType)) {
      return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
    }

    // Hide private payment receipt proofs, private DM/group photos, and moderation-removed posts
    const [deletedLink, receiptMarker, chatImageMarker] = await Promise.all([
      db.yardMessage
        .findFirst({
          where: { mediaId: id, isDeleted: true },
          select: { id: true },
        })
        .catch(() => null),
      db.systemSetting
        .findUnique({
          where: { key: `payment_receipt:${id}` },
          select: { key: true },
        })
        .catch(() => null),
      db.systemSetting
        .findUnique({
          where: { key: `chat_image:${id}` },
          select: { key: true },
        })
        .catch(() => null),
    ]);
    if (deletedLink || receiptMarker || chatImageMarker) {
      return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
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
      return NextResponse.json({ error: 'Image not found in storage.' }, { status: 404 });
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
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ error: 'Media table not ready.' }, { status: 503 });
    }
    console.error('Yard media GET error:', error);
    return NextResponse.json({ error: 'Could not load image.' }, { status: 500 });
  }
}
