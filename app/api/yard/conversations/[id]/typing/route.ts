import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { setUserTyping, touchUserLastSeen } from '@/lib/yard/chatState';

export const dynamic = 'force-dynamic';

export async function POST(
  _request: Request,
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

    const member = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: {
        id: true,
        user: { select: { profile: { select: { nickname: true } } } },
      },
    });
    if (!member) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const nickname = member.user?.profile?.nickname || 'Student';
    setUserTyping(conversationId, userId, nickname);
    await touchUserLastSeen(userId);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Yard typing POST error:', error);
    return NextResponse.json({ error: 'Could not update typing state.' }, { status: 500 });
  }
}
