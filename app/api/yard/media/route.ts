import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkImageForBannedContactInfo } from '@/lib/imageModeration';
import { uploadObjectBytes } from '@/lib/objectStorage';
import { checkAndRecordRateLimit, isMissingSchemaError } from '@/lib/security';
import {
  ALLOWED_YARD_IMAGE_TYPES,
  detectImageMimeFromBytes,
  MAX_YARD_IMAGE_BYTES,
} from '@/lib/yardMedia';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to upload campus photos.' },
        { status: 401 }
      );
    }

    const profile = await db.profile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      return NextResponse.json(
        { error: 'Complete your student profile before uploading photos.' },
        { status: 403 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_media_upload', 8, 60_000 * 10);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Upload limit reached. Please wait a few minutes before uploading more photos.' },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const imageEntry = formData.get('image');
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json({ error: 'Attach a JPEG, PNG, or WebP image.' }, { status: 400 });
    }
    if (!ALLOWED_YARD_IMAGE_TYPES.has(imageEntry.type)) {
      return NextResponse.json(
        { error: 'Only JPEG, PNG, and WebP photos are allowed.' },
        { status: 400 }
      );
    }
    if (imageEntry.size > MAX_YARD_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Photo is too large after compression. Please choose a smaller image (max 750 KB).' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await imageEntry.arrayBuffer());
    const detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));
    if (!detectedMime || !ALLOWED_YARD_IMAGE_TYPES.has(detectedMime)) {
      return NextResponse.json(
        { error: 'Invalid image file. Upload a genuine JPEG, PNG, or WebP photo.' },
        { status: 400 }
      );
    }

    const imageModeration = await checkImageForBannedContactInfo({
      base64: buffer.toString('base64'),
      mimeType: detectedMime,
    });
    if (!imageModeration.allowed) {
      return NextResponse.json(
        {
          error:
            imageModeration.reason ||
            'Links, phone numbers, and QR codes are blocked in Yard photos.',
        },
        { status: 400 }
      );
    }

    const rawWidth = Number(formData.get('width'));
    const rawHeight = Number(formData.get('height'));
    const width = Number.isInteger(rawWidth) && rawWidth > 0 && rawWidth <= 4096 ? rawWidth : null;
    const height = Number.isInteger(rawHeight) && rawHeight > 0 && rawHeight <= 4096 ? rawHeight : null;

    const uploaded = await uploadObjectBytes({
      folder: 'yard-images',
      mimeType: detectedMime,
      bytes: buffer,
    });

    const media = await db.yardMedia.create({
      data: {
        userId,
        mimeType: detectedMime,
        dataBase64: uploaded.storedValue,
        sizeBytes: buffer.length,
        width,
        height,
      },
      select: { id: true, mimeType: true, sizeBytes: true },
    });

    return NextResponse.json(
      {
        id: media.id,
        imageUrl: `/api/yard/media/${media.id}`,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
        storageBackend: uploaded.backend,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: 'Photo uploads require applying the latest database migration first.' },
        { status: 503 }
      );
    }
    console.error('Yard media upload error:', error);
    return NextResponse.json({ error: 'Could not upload photo.' }, { status: 500 });
  }
}
