import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkProfilePhotoSafety } from '@/lib/imageModeration';
import { uploadObjectBytes } from '@/lib/objectStorage';
import { clearProfileAvatar, setProfileAvatar } from '@/lib/profileAvatar';
import { checkAndRecordRateLimit } from '@/lib/security';
import {
  ALLOWED_YARD_IMAGE_TYPES,
  detectImageMimeFromBytes,
  MAX_YARD_IMAGE_BYTES,
} from '@/lib/yardMedia';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to upload a profile photo.' },
        { status: 401 }
      );
    }

    const profile = await db.profile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!profile) {
      return NextResponse.json(
        { error: 'Complete your student profile first.' },
        { status: 404 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'profile_avatar_upload', 8, 10 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many photo uploads. Wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const imageEntry = formData.get('image');
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json(
        { error: 'Choose a JPEG, PNG, or WebP photo.' },
        { status: 400 }
      );
    }
    if (!ALLOWED_YARD_IMAGE_TYPES.has(imageEntry.type)) {
      return NextResponse.json(
        { error: 'Only JPEG, PNG, and WebP photos are allowed.' },
        { status: 400 }
      );
    }
    if (imageEntry.size > MAX_YARD_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Photo is too large after compression (max 750 KB).' },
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

    const moderation = await checkProfilePhotoSafety({
      base64: buffer.toString('base64'),
      mimeType: detectedMime,
    });
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          error:
            moderation.reason ||
            'Profile photo cannot be used. Gore, violence, and sexual content are not allowed.',
        },
        { status: moderation.serviceUnavailable ? 503 : 400 }
      );
    }

    const rawWidth = Number(formData.get('width'));
    const rawHeight = Number(formData.get('height'));
    const width = Number.isInteger(rawWidth) && rawWidth > 0 && rawWidth <= 2048 ? rawWidth : null;
    const height = Number.isInteger(rawHeight) && rawHeight > 0 && rawHeight <= 2048 ? rawHeight : null;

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
      select: { id: true },
    });

    const avatarUrl = await setProfileAvatar(userId, media.id);

    return NextResponse.json({ ok: true, avatarUrl }, { status: 201 });
  } catch (error) {
    console.error('Profile avatar POST error:', error);
    return NextResponse.json({ error: 'Could not upload profile photo.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to update your profile photo.' },
        { status: 401 }
      );
    }

    await clearProfileAvatar(userId);
    return NextResponse.json({ ok: true, avatarUrl: null });
  } catch (error) {
    console.error('Profile avatar DELETE error:', error);
    return NextResponse.json({ error: 'Could not remove profile photo.' }, { status: 500 });
  }
}
