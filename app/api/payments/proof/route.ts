import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { Prisma } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { uploadObjectBytes } from '@/lib/objectStorage';
import {
  ALLOWED_RECEIPT_TYPES,
  MAX_RECEIPT_BYTES,
  PAYMENT_RECEIPT_PREFIX,
} from '@/lib/paymentProof';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to upload a payment receipt.' }, { status: 401 });
  }

  const rate = await checkAndRecordRateLimit(userId, 'payment_proof_upload', 8, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many receipt uploads. Wait a few minutes and try again.' },
      { status: 429 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('receipt');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Select a receipt image to upload.' }, { status: 400 });
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: 'Receipt image is too large (max 3 MB).' },
        { status: 413 }
      );
    }
    const mimeType = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!ALLOWED_RECEIPT_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: 'Upload a JPEG, PNG, or WebP screenshot.' },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadObjectBytes({
      folder: 'yard-images',
      mimeType,
      bytes,
    });

    const media = await db.yardMedia.create({
      data: {
        userId,
        mimeType,
        dataBase64: uploaded.storedValue,
        sizeBytes: bytes.length,
        width: null,
        height: null,
      },
      select: { id: true },
    });

    // Mark privately so public /api/yard/media/[id] refuses to serve bank transfer screenshots
    await db.systemSetting.upsert({
      where: { key: `${PAYMENT_RECEIPT_PREFIX}${media.id}` },
      create: {
        key: `${PAYMENT_RECEIPT_PREFIX}${media.id}`,
        value: {
          userId,
          uploadedAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
      },
      update: {
        value: {
          userId,
          uploadedAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({ mediaId: media.id }, { status: 201 });
  } catch (error) {
    console.error('Payment receipt upload error:', error);
    return NextResponse.json({ error: 'Could not upload receipt screenshot.' }, { status: 500 });
  }
}
