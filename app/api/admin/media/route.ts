import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { uploadObjectBytes } from '@/lib/objectStorage';
import { checkAndRecordRateLimit, isMissingSchemaError } from '@/lib/security';
import { detectImageMimeFromBytes } from '@/lib/yardMedia';

export const dynamic = 'force-dynamic';

const ALLOWED_ADMIN_DIAGRAM_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_ADMIN_DIAGRAM_BYTES = 1500 * 1024; // 1.5 MB

function detectDiagramMimeFromBytes(bytes: Uint8Array): string | null {
  const detected = detectImageMimeFromBytes(bytes);
  if (detected) return detected;
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }
  return null;
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const rate = await checkAndRecordRateLimit(
    admin.userId || admin.email,
    'admin_media_upload',
    20,
    60_000 * 10
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Upload limit reached. Please wait a few minutes before uploading more diagrams.' },
      { status: 429 }
    );
  }

  try {
    const formData = await request.formData();
    const imageEntry = formData.get('image');
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json(
        { error: 'Choose a JPEG, PNG, WebP, or GIF diagram image.' },
        { status: 400 }
      );
    }
    if (!ALLOWED_ADMIN_DIAGRAM_TYPES.has(imageEntry.type)) {
      return NextResponse.json(
        { error: 'Only JPEG, PNG, WebP, and GIF images are supported.' },
        { status: 400 }
      );
    }
    if (imageEntry.size > MAX_ADMIN_DIAGRAM_BYTES) {
      return NextResponse.json(
        { error: 'Diagram image is too large. Please keep it under 1.5 MB.' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await imageEntry.arrayBuffer());
    const detectedMime = detectDiagramMimeFromBytes(new Uint8Array(buffer));
    if (!detectedMime || !ALLOWED_ADMIN_DIAGRAM_TYPES.has(detectedMime)) {
      return NextResponse.json(
        { error: 'Invalid image file. Upload a genuine JPEG, PNG, WebP, or GIF diagram.' },
        { status: 400 }
      );
    }

    const rawWidth = Number(formData.get('width'));
    const rawHeight = Number(formData.get('height'));
    const width = Number.isInteger(rawWidth) && rawWidth > 0 && rawWidth <= 4096 ? rawWidth : null;
    const height = Number.isInteger(rawHeight) && rawHeight > 0 && rawHeight <= 4096 ? rawHeight : null;

    let ownerUserId = admin.userId;
    if (!ownerUserId) {
      const user = await db.user.findUnique({
        where: { email: admin.email },
        select: { id: true },
      });
      ownerUserId = user?.id ?? '';
    }
    if (!ownerUserId) {
      return NextResponse.json(
        { error: 'Admin user record not found. Sign out and sign in again.' },
        { status: 403 }
      );
    }

    const uploaded = await uploadObjectBytes({
      folder: 'admin-diagrams',
      mimeType: detectedMime,
      bytes: buffer,
    });

    const media = await db.$transaction(async (tx) => {
      const created = await tx.yardMedia.create({
        data: {
          userId: ownerUserId,
          mimeType: detectedMime,
          dataBase64: uploaded.storedValue,
          sizeBytes: buffer.length,
          width,
          height,
        },
        select: { id: true, mimeType: true, sizeBytes: true },
      });

      await tx.systemSetting.create({
        data: {
          key: `admin_diagram:${created.id}`,
          value: {
            uploadedBy: admin.email,
            mimeType: created.mimeType,
            sizeBytes: created.sizeBytes,
            storageBackend: uploaded.backend,
            createdAt: new Date().toISOString(),
          },
        },
      });

      return created;
    });

    await logAdminAction(admin.email, 'ADMIN_DIAGRAM_UPLOADED', media.id, {
      mimeType: media.mimeType,
      sizeBytes: media.sizeBytes,
      storageBackend: uploaded.backend,
    });

    return NextResponse.json(
      {
        id: media.id,
        url: `/api/admin/media/${media.id}`,
        mimeType: media.mimeType,
        sizeBytes: media.sizeBytes,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: 'Media storage is not ready yet. Run the latest database migrations first.' },
        { status: 503 }
      );
    }
    console.error('Admin diagram upload failed:', error);
    return NextResponse.json({ error: 'Could not upload diagram image.' }, { status: 500 });
  }
}
