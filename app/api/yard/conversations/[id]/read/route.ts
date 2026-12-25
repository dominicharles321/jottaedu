import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { touchUserLastSeen } from '@/lib/yard/chatState';

export const dynamic = 'force-dynamic';

export async function PATCH(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'Invalid conversation ID.' }, { status: 400 });
    }

    const [updated] = await Promise.all([
      db.conversationMember.updateMany({
        where: { conversationId, userId },
        data: { lastReadAt: new Date() },
      }),
      touchUserLastSeen(userId),
    ]);
    if (updated.count === 0) {
      return NextResponse.json({ error: 'Not a member of this conversation.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Yard mark read error:', error);
    return NextResponse.json({ error: 'Could not update read state.' }, { status: 500 });
  }
}
