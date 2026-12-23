import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { readStoredMediaBytes } from '@/lib/objectStorage';
import { ALLOWED_RECEIPT_TYPES, PAYMENT_RECEIPT_PREFIX } from '@/lib/paymentProof';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid receipt ID.' }, { status: 400 });
  }

  try {
    const marker = await db.systemSetting.findUnique({
      where: { key: `${PAYMENT_RECEIPT_PREFIX}${id}` },
      select: { key: true },
    });
    if (!marker) {
      return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 });
    }

    const media = await db.yardMedia.findUnique({
      where: { id },
      select: { mimeType: true, dataBase64: true },
    });
    if (!media || !ALLOWED_RECEIPT_TYPES.has(media.mimeType)) {
      return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 });
    }

    const bytes = await readStoredMediaBytes(media.dataBase64);
    if (!bytes) {
      return NextResponse.json({ error: 'Receipt image not found in storage.' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': media.mimeType,
        'Content-Length': String(bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('Admin receipt fetch error:', error);
    return NextResponse.json({ error: 'Could not load receipt screenshot.' }, { status: 500 });
  }
}
