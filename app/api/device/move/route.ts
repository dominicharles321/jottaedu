import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { setDeviceCookie, signDeviceId } from '@/lib/deviceLock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to move your pass.' }, { status: 401 });
  }

  const result = await db.$transaction(async (transaction) => {
    const access = await transaction.access.findUnique({ where: { userId } });
    if (!access || access.until <= new Date()) {
      return { status: 'NO_PASS' as const };
    }
    if (access.movesUsed >= 2) {
      return { status: 'MOVES_EXHAUSTED' as const };
    }

    const deviceId = randomUUID();
    signDeviceId(deviceId);
    const update = await transaction.access.updateMany({
      where: { userId, movesUsed: { lt: 2 }, until: { gt: new Date() } },
      data: { deviceId, movesUsed: { increment: 1 } },
    });
    if (update.count === 0) {
      return { status: 'MOVES_EXHAUSTED' as const };
    }

    const updatedAccess = await transaction.access.findUnique({ where: { userId } });
    if (!updatedAccess) return { status: 'NO_PASS' as const };
    return {
      status: 'OK' as const,
      deviceId,
      movesUsed: updatedAccess.movesUsed,
      movesRemaining: Math.max(0, 2 - updatedAccess.movesUsed),
    };
  });

  if (result.status === 'NO_PASS') {
    return NextResponse.json({ error: 'An active pass is required to move a device.' }, { status: 403 });
  }
  if (result.status === 'MOVES_EXHAUSTED') {
    return NextResponse.json(
      { error: 'Maximum device moves (2/2) reached. Contact admin for a reset.' },
      { status: 403 }
    );
  }

  const response = NextResponse.json({
    success: true,
    movesUsed: result.movesUsed,
    movesRemaining: result.movesRemaining,
  });
  setDeviceCookie(response, result.deviceId);
  return response;
}
