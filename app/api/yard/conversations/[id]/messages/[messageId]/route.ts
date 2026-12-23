import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkTextModeration } from '@/lib/moderation';
import { sanitizePlainText } from '@/lib/security';
import {
  formatChatTimestamp,
  formatReplyPreview,
  isReservedMediaToken,
  normalizeReactions,
  parseImageContent,
  parseVoiceContent,
} from '@/lib/yard/chatFormat';
import { decryptChatContent, encryptChatContent } from '@/lib/yard/chatCrypto';
import { addHiddenMessageId } from '@/lib/yard/chatState';

export const dynamic = 'force-dynamic';

async function recordEditedMessageId(conversationId: string, messageId: string): Promise<void> {
  const key = `chat_edited:${conversationId}`;
  try {
    const existing = await db.systemSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    const rawIds =
      existing?.value && typeof existing.value === 'object' && !Array.isArray(existing.value)
        ? (existing.value as Record<string, unknown>).ids
        : null;
    const set = new Set<string>(
      Array.isArray(rawIds) ? rawIds.filter((v): v is string => typeof v === 'string') : []
    );
    set.add(messageId);
    const nextIds = Array.from(set).slice(-300);
    await db.systemSetting.upsert({
      where: { key },
      create: { key, value: { ids: nextIds } },
      update: { value: { ids: nextIds } },
    });
  } catch {
    // Non-fatal UI marker
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to edit messages.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    const messageId = (params.messageId ?? '').trim();
    if (!conversationId || !messageId) {
      return NextResponse.json({ error: 'Invalid message ID.' }, { status: 400 });
    }

    const existing = await db.chatMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        content: true,
        isDeleted: true,
      },
    });
    if (!existing || existing.conversationId !== conversationId || existing.isDeleted) {
      return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
    }
    if (existing.senderId !== userId) {
      return NextResponse.json({ error: 'You can only edit your own messages.' }, { status: 403 });
    }
    if (parseVoiceContent(existing.content) || parseImageContent(existing.content)) {
      return NextResponse.json(
        { error: 'Voice notes and photos cannot be edited. Delete and resend instead.' },
        { status: 400 }
      );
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

    const rawContent = typeof body.content === 'string' ? body.content : '';
    const content = sanitizePlainText(rawContent, 1500);
    if (!content) {
      return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });
    }
    if (isReservedMediaToken(content)) {
      return NextResponse.json({ error: 'Invalid message format.' }, { status: 400 });
    }

    const moderation = checkTextModeration(content);
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          error:
            moderation.reason ||
            'Links and phone numbers are blocked to keep scammers out of Yard chats.',
        },
        { status: 400 }
      );
    }

    const updated = await db.chatMessage.update({
      where: { id: messageId },
      data: { content: encryptChatContent(conversationId, content) },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        clientMessageId: true,
        content: true,
        reactions: true,
        createdAt: true,
        sender: { select: { profile: { select: { nickname: true } } } },
        replyTo: {
          select: {
            id: true,
            senderId: true,
            content: true,
            isDeleted: true,
            sender: { select: { profile: { select: { nickname: true } } } },
          },
        },
      },
    });

    await recordEditedMessageId(conversationId, messageId);

    const createdIso = updated.createdAt.toISOString();
    const replyTo = updated.replyTo
      ? (() => {
          const decryptedReply = updated.replyTo.isDeleted
            ? ''
            : decryptChatContent(conversationId, updated.replyTo.content);
          const preview = formatReplyPreview(decryptedReply, updated.replyTo.isDeleted);
          return {
            id: updated.replyTo.id,
            author:
              updated.replyTo.senderId === userId
                ? 'You'
                : updated.replyTo.sender.profile?.nickname ?? 'Student',
            text: preview.text,
            isVoice: preview.isVoice,
            isImage: preview.isImage,
            isDeleted: preview.isDeleted,
          };
        })()
      : null;

    return NextResponse.json({
      message: {
        id: updated.id,
        clientMessageId: updated.clientMessageId,
        sender: 'me' as const,
        author: 'You',
        text: decryptChatContent(conversationId, updated.content),
        time: formatChatTimestamp(createdIso),
        createdAt: createdIso,
        read: false,
        edited: true,
        isVoice: false,
        isImage: false,
        replyTo,
        reactions: normalizeReactions(updated.reactions, userId),
      },
    });
  } catch (error) {
    console.error('Yard message PATCH error:', error);
    return NextResponse.json({ error: 'Could not edit message.' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string; messageId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to delete messages.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    const messageId = (params.messageId ?? '').trim();
    if (!conversationId || !messageId) {
      return NextResponse.json({ error: 'Invalid message ID.' }, { status: 400 });
    }

    const [existing, membership, isAdmin] = await Promise.all([
      db.chatMessage.findUnique({
        where: { id: messageId },
        select: {
          id: true,
          conversationId: true,
          senderId: true,
          isDeleted: true,
        },
      }),
      db.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
        select: { id: true },
      }),
      session?.user?.email ? resolveIsAdminEmail(session.user.email) : Promise.resolve(false),
    ]);

    if (!existing || existing.conversationId !== conversationId || existing.isDeleted) {
      return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
    }

    if (!membership && !isAdmin) {
      return NextResponse.json({ error: 'You do not have access to this chat.' }, { status: 403 });
    }

    const url = new URL(request.url);
    let rawScope = url.searchParams.get('scope');
    if (!rawScope) {
      try {
        const parsed: unknown = await request.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const bodyScope = (parsed as Record<string, unknown>).scope;
          if (typeof bodyScope === 'string') rawScope = bodyScope;
        }
      } catch {
        // DELETE requests without body are fine
      }
    }

    const scope: 'me' | 'everyone' =
      rawScope === 'me'
        ? 'me'
        : rawScope === 'everyone'
          ? 'everyone'
          : existing.senderId === userId
            ? 'everyone'
            : 'me';

    if (scope === 'me') {
      await addHiddenMessageId(userId, conversationId, messageId);
      return NextResponse.json({ ok: true, id: messageId, scope: 'me' });
    }

    if (existing.senderId !== userId && !isAdmin) {
      return NextResponse.json(
        { error: 'You can only delete your own messages for everyone.' },
        { status: 403 }
      );
    }

    await db.chatMessage.update({
      where: { id: messageId },
      data: {
        isDeleted: true,
        deletedBy: userId,
      },
    });

    return NextResponse.json({ ok: true, id: messageId, scope: 'everyone' });
  } catch (error) {
    console.error('Yard message DELETE error:', error);
    return NextResponse.json({ error: 'Could not delete message.' }, { status: 500 });
  }
}
