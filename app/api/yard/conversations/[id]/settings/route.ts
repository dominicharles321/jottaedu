import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { setConversationMuted, setDmClearedNow } from '@/lib/yard/chatState';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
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

    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
    if (action !== 'mute' && action !== 'unmute' && action !== 'leave' && action !== 'delete_dm') {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }

    const member = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: {
        id: true,
        conversation: { select: { id: true, type: true, isActive: true } },
      },
    });
    if (!member || !member.conversation.isActive) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }

    if (action === 'mute' || action === 'unmute') {
      const muted = action === 'mute';
      await setConversationMuted(userId, conversationId, muted);
      return NextResponse.json({ ok: true, muted });
    }

    if (action === 'delete_dm') {
      if (member.conversation.type !== 'DM') {
        return NextResponse.json(
          { error: 'Use Leave room for group study rooms.' },
          { status: 400 }
        );
      }
      await Promise.all([
        setDmClearedNow(userId, conversationId),
        setConversationMuted(userId, conversationId, false).catch(() => null),
        db.conversationMember
          .update({
            where: { conversationId_userId: { conversationId, userId } },
            data: { lastReadAt: new Date() },
          })
          .catch(() => null),
      ]);
      return NextResponse.json({ ok: true, deleted: true });
    }

    if (member.conversation.type === 'DM') {
      return NextResponse.json(
        { error: 'Direct messages cannot be left — mute, delete chat, or block instead.' },
        { status: 400 }
      );
    }

    await db.conversationMember.delete({
      where: { conversationId_userId: { conversationId, userId } },
    });
    await setConversationMuted(userId, conversationId, false).catch(() => null);

    return NextResponse.json({ ok: true, left: true });
  } catch (error) {
    console.error('Yard conversation settings POST error:', error);
    return NextResponse.json({ error: 'Could not update chat settings.' }, { status: 500 });
  }
}
