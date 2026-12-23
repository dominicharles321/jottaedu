import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to redeem an access code.' }, { status: 401 });
  }

  const rate = await checkAndRecordRateLimit(userId, 'pass_redeem', 8, 10 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many code attempts. Wait a few minutes before trying again.' },
      { status: 429 }
    );
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const code =
    'code' in input && typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
  if (!code || code.length > 100) {
    return NextResponse.json({ error: 'Enter a valid access code.' }, { status: 400 });
  }

  const now = new Date();
  try {
    const result = await db.$transaction(async (transaction) => {
      const accessCode = await transaction.accessCode.findUnique({ where: { code } });
      if (!accessCode || accessCode.used) return { status: 'INVALID' as const };

      const claimed = await transaction.accessCode.updateMany({
        where: { id: accessCode.id, used: false },
        data: { used: true, usedBy: userId, usedAt: now },
      });
      if (claimed.count === 0) return { status: 'INVALID' as const };

      const existingAccess = await transaction.access.findUnique({ where: { userId } });
      const untilBase =
        existingAccess && existingAccess.until > now ? existingAccess.until : now;
      const until = new Date(untilBase.getTime() + accessCode.days * 24 * 60 * 60 * 1000);
      const plan = accessCode.isGroupCode ? 'STUDY_GROUP' : 'SEMESTER';
      const access = await transaction.access.upsert({
        where: { userId },
        create: { userId, until, plan },
        update: { until, plan },
        select: { until: true, plan: true },
      });

      return { status: 'OK' as const, access };
    });

    if (result.status === 'INVALID') {
      return NextResponse.json({ error: 'Invalid or already used access code.' }, { status: 400 });
    }
    return NextResponse.json({
      success: true,
      until: result.access.until,
      plan: result.access.plan,
    });
  } catch (error) {
    console.error('Access code redemption failed:', error);
    return NextResponse.json({ error: 'Could not redeem this access code.' }, { status: 500 });
  }
}
