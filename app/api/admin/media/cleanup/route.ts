import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { cleanupOrphanedMedia } from '@/lib/mediaCleanup';
import { getActiveStorageBackend, getStorageRoutingSummary } from '@/lib/objectStorage';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let minAgeHours = 24;
  try {
    const body = (await request.json().catch(() => null)) as { minAgeHours?: unknown } | null;
    if (body && typeof body.minAgeHours === 'number' && Number.isFinite(body.minAgeHours)) {
      minAgeHours = Math.max(1, Math.min(720, Math.floor(body.minAgeHours)));
    }
  } catch {
    // default 24h
  }

  try {
    const result = await cleanupOrphanedMedia(minAgeHours);
    const storageRouting = getStorageRoutingSummary();
    await logAdminAction(admin.email, 'CLEANUP_ORPHANED_MEDIA', undefined, {
      ...result,
      storageBackend: getActiveStorageBackend(),
      storageRouting,
    });
    return NextResponse.json({
      ...result,
      storageBackend: getActiveStorageBackend(),
      storageRouting,
    });
  } catch (error) {
    console.error('Orphaned media cleanup error:', error);
    return NextResponse.json({ error: 'Could not clean up orphaned media.' }, { status: 500 });
  }
}
