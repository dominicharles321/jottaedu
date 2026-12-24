import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_block_toggle', 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests. Wait a moment.' }, { status: 429 });
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('bad body');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const targetUserId =
      typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : 'block';

    if (!targetUserId || targetUserId.length > 64) {
      return NextResponse.json({ error: 'Invalid student ID.' }, { status: 400 });
    }
    if (targetUserId === userId) {
      return NextResponse.json({ error: 'You cannot block yourself.' }, { status: 400 });
    }
    if (action !== 'block' && action !== 'unblock') {
      return NextResponse.json({ error: 'Action must be block or unblock.' }, { status: 400 });
    }

    if (action === 'unblock') {
      await db.userBlock.deleteMany({
        where: { blockerId: userId, blockedId: targetUserId },
      });
      return NextResponse.json({ ok: true, blocked: false });
    }

    const targetExists = await db.user.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });
    if (!targetExists) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    await db.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetUserId } },
      create: { blockerId: userId, blockedId: targetUserId },
      update: {},
    });

    return NextResponse.json({ ok: true, blocked: true });
  } catch (error) {
    console.error('Yard blocks POST error:', error);
    return NextResponse.json({ error: 'Could not update block status.' }, { status: 500 });
  }
}
