import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';
import { ALLOWED_REACTION_SET, normalizeReactions } from '@/lib/yard/chatFormat';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to react to messages.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    const messageId = (params.messageId ?? '').trim();
    if (!conversationId || !messageId) {
      return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_chat_react', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many reactions right now.' }, { status: 429 });
    }

    const member = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true },
    });
    if (!member) {
      return NextResponse.json({ error: 'You do not have access to this chat.' }, { status: 403 });
    }

    let emoji = '';
    try {
      const body = (await request.json()) as { emoji?: unknown };
      if (typeof body.emoji === 'string') emoji = body.emoji.trim();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    if (!ALLOWED_REACTION_SET.has(emoji)) {
      return NextResponse.json({ error: 'Unsupported reaction.' }, { status: 400 });
    }

    const message = await db.chatMessage.findFirst({
      where: { id: messageId, conversationId, isDeleted: false },
      select: { id: true, reactions: true },
    });
    if (!message) {
      return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
    }

    const currentRaw =
      message.reactions && typeof message.reactions === 'object' && !Array.isArray(message.reactions)
        ? ({ ...(message.reactions as Record<string, unknown>) } as Record<string, string[]>)
        : {};

    const existingList = Array.isArray(currentRaw[emoji])
      ? currentRaw[emoji].filter((id): id is string => typeof id === 'string')
      : [];
    const nextList = existingList.includes(userId)
      ? existingList.filter((id) => id !== userId)
      : [...existingList, userId];

    if (nextList.length === 0) {
      delete currentRaw[emoji];
    } else {
      currentRaw[emoji] = nextList;
    }

    const updated = await db.chatMessage.update({
      where: { id: message.id },
      data: { reactions: currentRaw },
      select: { reactions: true },
    });

    return NextResponse.json({
      reactions: normalizeReactions(updated.reactions, userId),
    });
  } catch (error) {
    console.error('Yard chat react error:', error);
    return NextResponse.json({ error: 'Could not update reaction.' }, { status: 500 });
  }
}
