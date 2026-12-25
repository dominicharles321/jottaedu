import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkTextModeration } from '@/lib/moderation';
import { awaitNotificationSafely, notifyClassmateDm } from '@/lib/notify';
import { checkAndRecordRateLimit, sanitizePlainText } from '@/lib/security';
import {
  formatChatTimestamp,
  formatReplyPreview,
  isReservedMediaToken,
  normalizeReactions,
  parseImageContent,
  parseVoiceContent,
} from '@/lib/yard/chatFormat';
import { decryptChatContent, encryptChatContent } from '@/lib/yard/chatCrypto';
import { readAvatarUrl } from '@/lib/profileAvatar';
import {
  clearUserTyping,
  getActiveTypers,
  readDmClearedAt,
  readDmState,
  readHiddenMessageIds,
  touchUserLastSeen,
} from '@/lib/yard/chatState';
import { canSendInDmState } from '@/lib/yard/dmRules';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 40;

const MESSAGE_SELECT = {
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
} as const;

type SerializedSourceMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  clientMessageId: string | null;
  content: string;
  reactions: unknown;
  createdAt: Date;
  sender: { profile: { nickname: string } | null };
  replyTo?: {
    id: string;
    senderId: string;
    content: string;
    isDeleted: boolean;
    sender: { profile: { nickname: string } | null };
  } | null;
};

function serializeMessage(
  msg: SerializedSourceMessage,
  viewerUserId: string,
  peerMaxLastReadAt: Date | null,
  editedIds: ReadonlySet<string>
) {
  const decryptedContent = decryptChatContent(msg.conversationId, msg.content);
  const voice = parseVoiceContent(decryptedContent);
  const image = !voice ? parseImageContent(decryptedContent) : null;
  const createdIso = msg.createdAt.toISOString();
  const isMe = msg.senderId === viewerUserId;
  const replyTo = msg.replyTo
    ? (() => {
        const decryptedReply = msg.replyTo.isDeleted
          ? ''
          : decryptChatContent(msg.conversationId, msg.replyTo.content);
        const preview = formatReplyPreview(decryptedReply, msg.replyTo.isDeleted);
        const replyIsMe = msg.replyTo.senderId === viewerUserId;
        return {
          id: msg.replyTo.id,
          author: replyIsMe ? 'You' : msg.replyTo.sender.profile?.nickname ?? 'Student',
          text: preview.text,
          isVoice: preview.isVoice,
          isImage: preview.isImage,
          isDeleted: preview.isDeleted,
        };
      })()
    : null;
  return {
    id: msg.id,
    clientMessageId: msg.clientMessageId,
    sender: isMe ? ('me' as const) : ('them' as const),
    author: isMe ? 'You' : msg.sender.profile?.nickname ?? 'Student',
    text: voice ? 'Voice note' : image ? 'Photo' : decryptedContent,
    time: formatChatTimestamp(createdIso),
    createdAt: createdIso,
    read: isMe && peerMaxLastReadAt ? peerMaxLastReadAt >= msg.createdAt : false,
    edited: !voice && !image && editedIds.has(msg.id),
    isVoice: Boolean(voice),
    voiceSeconds: voice?.seconds,
    voiceUrl: voice
      ? `/api/yard/conversations/${msg.conversationId}/voice/${voice.mediaId}`
      : undefined,
    isImage: Boolean(image),
    imageUrl: image
      ? `/api/yard/conversations/${msg.conversationId}/image/${image.mediaId}`
      : undefined,
    replyTo,
    reactions: normalizeReactions(msg.reactions, viewerUserId),
  };
}

function parseEditedIds(raw: unknown): Set<string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return new Set();
  const ids = (raw as Record<string, unknown>).ids;
  if (!Array.isArray(ids)) return new Set();
  return new Set(ids.filter((item): item is string => typeof item === 'string'));
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to view messages.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'Invalid conversation ID.' }, { status: 400 });
    }

    const existingMember = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: {
        id: true,
        lastReadAt: true,
        conversation: {
          select: { id: true, type: true, isPublic: true, isActive: true },
        },
      },
    });

    let lastReadAt = existingMember?.lastReadAt ?? null;
    if (existingMember) {
      if (!existingMember.conversation.isActive) {
        return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
      }
    } else {
      const conversation = await db.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, type: true, isPublic: true, isActive: true },
      });
      if (!conversation || !conversation.isActive) {
        return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
      }
      if (!conversation.isPublic) {
        return NextResponse.json({ error: 'You do not have access to this chat.' }, { status: 403 });
      }
      const createdMember = await db.conversationMember.create({
        data: { conversationId, userId, role: 'MEMBER' },
        select: { lastReadAt: true },
      });
      lastReadAt = createdMember.lastReadAt;
    }

    const url = new URL(request.url);
    const afterParam = url.searchParams.get('after');
    const beforeParam = url.searchParams.get('before');
    let afterDate: Date | null = null;
    let beforeDate: Date | null = null;
    if (afterParam) {
      const parsed = new Date(afterParam);
      if (Number.isFinite(parsed.getTime())) afterDate = parsed;
    }
    if (!afterDate && beforeParam) {
      const parsed = new Date(beforeParam);
      if (Number.isFinite(parsed.getTime())) beforeDate = parsed;
    }

    const isDmConversation = existingMember?.conversation.type === 'DM';
    const [hiddenIds, clearedAt, dmState] = await Promise.all([
      readHiddenMessageIds(userId, conversationId),
      isDmConversation ? readDmClearedAt(userId, conversationId) : Promise.resolve(null),
      isDmConversation ? readDmState(conversationId) : Promise.resolve(null),
    ]);

    const [peerMembers, rawMessages, editedSetting, deletedRows] = await Promise.all([
      db.conversationMember.findMany({
        where: { conversationId, userId: { not: userId } },
        select: {
          userId: true,
          lastReadAt: true,
          user: {
            select: {
              profile: {
                select: { nickname: true },
              },
            },
          },
        },
      }),
      db.chatMessage.findMany({
        where: {
          conversationId,
          isDeleted: false,
          ...(afterDate
            ? { createdAt: { gt: afterDate } }
            : beforeDate
              ? { createdAt: { lt: beforeDate } }
              : {}),
        },
        orderBy: { createdAt: afterDate ? 'asc' : 'desc' },
        take: afterDate ? 60 : PAGE_SIZE + 1 + Math.min(hiddenIds.size, 60),
        select: MESSAGE_SELECT,
      }),
      db.systemSetting
        .findUnique({
          where: { key: `chat_edited:${conversationId}` },
          select: { value: true },
        })
        .catch(() => null),
      afterDate
        ? db.chatMessage.findMany({
            where: { conversationId, isDeleted: true },
            orderBy: { createdAt: 'desc' },
            take: 40,
            select: { id: true },
          })
        : Promise.resolve([] as Array<{ id: string }>),
    ]);

    const visibleMessages = rawMessages.filter((msg) => {
      if (hiddenIds.size > 0 && hiddenIds.has(msg.id)) return false;
      if (clearedAt && msg.createdAt <= clearedAt) return false;
      return true;
    });
    const hasMore = !afterDate && visibleMessages.length > PAGE_SIZE;
    const sliced = hasMore ? visibleMessages.slice(0, PAGE_SIZE) : visibleMessages;
    const ordered = afterDate ? sliced : [...sliced].reverse();
    const oldestCursor = ordered.length > 0 ? ordered[0].createdAt.toISOString() : null;
    const editedIds = parseEditedIds(editedSetting?.value);

    const peerMaxLastReadAt = peerMembers.reduce<Date | null>(
      (max, row) => (!max || row.lastReadAt > max ? row.lastReadAt : max),
      null
    );
    const peerReaders = peerMembers.map((row) => {
      const nick = row.user.profile?.nickname?.trim() || 'Student';
      return {
        nickname: nick,
        initial: nick.slice(0, 1).toUpperCase(),
        lastReadAt: row.lastReadAt.toISOString(),
      };
    });

    // Only write lastReadAt when not paginating backward and there are unread incoming messages
    const hasUnreadIncoming =
      !beforeDate &&
      (!lastReadAt ||
        ordered.some((msg) => msg.senderId !== userId && msg.createdAt > lastReadAt));
    await Promise.all([
      hasUnreadIncoming
        ? db.conversationMember
            .update({
              where: { conversationId_userId: { conversationId, userId } },
              data: { lastReadAt: new Date() },
            })
            .catch(() => null)
        : Promise.resolve(null),
      touchUserLastSeen(userId),
    ]);

    const typingUsers = getActiveTypers(conversationId, userId);

    let dmMeta: {
      status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
      isRequester: boolean;
      isRecipient: boolean;
      blockedByMe: boolean;
      blockedByPeer: boolean;
      peerUserId: string | null;
      peerAvatarUrl: string | null;
      myMessageCount: number;
    } | null = null;

    if (isDmConversation && peerMembers[0]) {
      const peerUserId = peerMembers[0].userId;
      const [blockRow, peerAvatarUrl, myMessageCount] = await Promise.all([
        db.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: userId, blockedId: peerUserId },
              { blockerId: peerUserId, blockedId: userId },
            ],
          },
          select: { blockerId: true },
        }),
        readAvatarUrl(peerUserId),
        dmState?.status === 'PENDING'
          ? db.chatMessage.count({
              where: { conversationId, senderId: userId, isDeleted: false },
            })
          : Promise.resolve(0),
      ]);
      dmMeta = {
        status: dmState?.status ?? 'ACCEPTED',
        isRequester: dmState ? dmState.requestedById === userId : false,
        isRecipient: dmState ? dmState.recipientId === userId : false,
        blockedByMe: Boolean(blockRow && blockRow.blockerId === userId),
        blockedByPeer: Boolean(blockRow && blockRow.blockerId !== userId),
        peerUserId,
        peerAvatarUrl,
        myMessageCount,
      };
    }

    return NextResponse.json({
      messages: ordered.map((msg) => serializeMessage(msg, userId, peerMaxLastReadAt, editedIds)),
      peerReadAt: peerMaxLastReadAt?.toISOString() ?? null,
      peerReaders,
      typingUsers,
      ...(dmMeta ? { dmMeta } : {}),
      ...(afterDate ? { deletedIds: deletedRows.map((row) => row.id) } : { hasMore, oldestCursor }),
    });
  } catch (error) {
    console.error('Yard messages GET error:', error);
    return NextResponse.json({ error: 'Could not load messages.' }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to send messages.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'Invalid conversation ID.' }, { status: 400 });
    }

    const [rate, member, parsedBody] = await Promise.all([
      checkAndRecordRateLimit(userId, 'yard_chat_send', 30, 60_000),
      db.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
        select: {
          id: true,
          user: { select: { profile: { select: { nickname: true } } } },
          conversation: {
            select: {
              id: true,
              type: true,
              isActive: true,
              members: {
                where: { userId: { not: userId } },
                select: { userId: true, lastReadAt: true },
              },
            },
          },
        },
      }),
      request.json().catch(() => null),
    ]);

    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Sending too fast — wait a moment and try again.' },
        { status: 429 }
      );
    }

    if (!member || !member.conversation.isActive) {
      return NextResponse.json({ error: 'You cannot post in this conversation.' }, { status: 403 });
    }

    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: 'Invalid message body.' }, { status: 400 });
    }
    const body = parsedBody as Record<string, unknown>;

    const rawContent = typeof body.content === 'string' ? body.content : '';
    const content = sanitizePlainText(rawContent, 1500);
    if (!content) {
      return NextResponse.json({ error: 'Write a message before sending.' }, { status: 400 });
    }
    // Block spoofing raw voice/image note tokens from plain text sends
    if (isReservedMediaToken(content)) {
      return NextResponse.json({ error: 'Invalid message format.' }, { status: 400 });
    }

    // Enforce strict no-link, no-phone-number, anti-scam moderation inside DMs and group chats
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

    const rawClientId =
      typeof body.clientMessageId === 'string' ? body.clientMessageId.trim().slice(0, 64) : '';
    const clientMessageId = rawClientId || null;
    const rawReplyToId =
      typeof body.replyToId === 'string' ? body.replyToId.trim().slice(0, 64) : '';

    // Run DM safety checks, dedup check, and reply target verification in parallel.
    const isDmWithPeer = member.conversation.type === 'DM' && Boolean(member.conversation.members[0]);
    const peerId = isDmWithPeer ? member.conversation.members[0].userId : null;

    const [blocked, dmState, existingByClientId, replyTarget] = await Promise.all([
      peerId
        ? db.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: userId, blockedId: peerId },
                { blockerId: peerId, blockedId: userId },
              ],
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      isDmWithPeer ? readDmState(conversationId) : Promise.resolve(null),
      clientMessageId
        ? db.chatMessage.findUnique({
            where: {
              conversationId_clientMessageId: { conversationId, clientMessageId },
            },
            select: MESSAGE_SELECT,
          })
        : Promise.resolve(null),
      rawReplyToId
        ? db.chatMessage.findUnique({
            where: { id: rawReplyToId },
            select: { id: true, conversationId: true, isDeleted: true },
          })
        : Promise.resolve(null),
    ]);

    if (isDmWithPeer) {
      if (blocked) {
        return NextResponse.json({ error: 'You cannot message this student.' }, { status: 403 });
      }
      const myMsgCount =
        dmState?.status === 'PENDING'
          ? await db.chatMessage.count({
              where: { conversationId, senderId: userId, isDeleted: false },
            })
          : 0;
      const sendCheck = canSendInDmState({
        state: dmState,
        senderId: userId,
        senderMessageCount: myMsgCount,
        kind: 'text',
      });
      if (!sendCheck.allowed) {
        return NextResponse.json(
          { error: sendCheck.reason || 'Cannot send message right now.' },
          { status: 403 }
        );
      }
    }

    if (existingByClientId) {
      return NextResponse.json({
        message: serializeMessage(existingByClientId, userId, null, new Set()),
      });
    }

    const verifiedReplyToId =
      replyTarget && replyTarget.conversationId === conversationId && !replyTarget.isDeleted
        ? replyTarget.id
        : null;

    const created = await db.chatMessage.create({
      data: {
        conversationId,
        senderId: userId,
        clientMessageId,
        replyToId: verifiedReplyToId,
        content: encryptChatContent(conversationId, content),
      },
      select: MESSAGE_SELECT,
    });

    clearUserTyping(conversationId, userId);

    await Promise.all([
      db.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
      db.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadAt: new Date() },
      }),
      touchUserLastSeen(userId),
    ]);

    if (member.conversation.type === 'DM' && member.conversation.members.length > 0) {
      const senderName = member.user?.profile?.nickname ?? 'Classmate';
      await awaitNotificationSafely(
        notifyClassmateDm({
          recipientUserIds: member.conversation.members.map((m) => m.userId),
          senderName,
          preview: content,
          conversationId,
        }),
        2500
      );
    }

    return NextResponse.json(
      { message: serializeMessage(created, userId, null, new Set()) },
      { status: 201 }
    );
  } catch (error) {
    console.error('Yard messages POST error:', error);
    return NextResponse.json({ error: 'Could not send message.' }, { status: 500 });
  }
}
