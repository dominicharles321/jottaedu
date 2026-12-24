import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { readDmState, setDmClearedNow, writeDmState } from '@/lib/yard/chatState';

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
    if (action !== 'accept' && action !== 'reject') {
      return NextResponse.json({ error: 'Action must be accept or reject.' }, { status: 400 });
    }

    const member = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: {
        id: true,
        conversation: { select: { id: true, type: true, isActive: true } },
      },
    });
    if (!member || !member.conversation.isActive || member.conversation.type !== 'DM') {
      return NextResponse.json({ error: 'Message request not found.' }, { status: 404 });
    }

    const state = await readDmState(conversationId);
    if (!state || state.status !== 'PENDING') {
      return NextResponse.json(
        { error: 'This message request has already been handled.' },
        { status: 409 }
      );
    }

    if (state.recipientId !== userId) {
      return NextResponse.json(
        { error: 'Only the recipient can accept or reject this request.' },
        { status: 403 }
      );
    }

    const nextStatus = action === 'accept' ? 'ACCEPTED' : 'REJECTED';
    const updated = await writeDmState(conversationId, {
      status: nextStatus,
      requestedById: state.requestedById,
      recipientId: state.recipientId,
    });

    if (nextStatus === 'REJECTED') {
      await setDmClearedNow(userId, conversationId).catch(() => null);
    } else {
      await db.conversationMember
        .update({
          where: { conversationId_userId: { conversationId, userId } },
          data: { lastReadAt: new Date() },
        })
        .catch(() => null);
    }

    return NextResponse.json({
      ok: true,
      dmState: {
        status: updated.status,
        requestedById: updated.requestedById,
        recipientId: updated.recipientId,
      },
    });
  } catch (error) {
    console.error('Yard DM request POST error:', error);
    return NextResponse.json({ error: 'Could not update message request.' }, { status: 500 });
  }
}
