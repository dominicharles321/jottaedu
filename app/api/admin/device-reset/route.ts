import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const userId =
    input && typeof input === 'object' && !Array.isArray(input) && 'userId' in input &&
    typeof input.userId === 'string'
      ? input.userId.trim()
      : '';
  if (!userId) return NextResponse.json({ error: 'Provide a user ID to reset.' }, { status: 400 });

  try {
    const access = await db.access.update({
      where: { userId },
      data: { deviceId: null, movesUsed: 0 },
      select: { userId: true },
    }).catch((error: unknown) => {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2025'
      ) return null;
      throw error;
    });
    if (!access) return NextResponse.json({ error: 'No pass record found for that user.' }, { status: 404 });

    await logAdminAction(admin.email, 'DEVICE_LOCK_RESET', userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Admin device reset failed:', error);
    return NextResponse.json({ error: 'Could not reset the device lock.' }, { status: 500 });
  }
}
