import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkImageForBannedContactInfo } from '@/lib/imageModeration';
import { awaitNotificationSafely, notifyClassmateDm } from '@/lib/notify';
import { uploadObjectBytes } from '@/lib/objectStorage';
import { checkAndRecordRateLimit } from '@/lib/security';
import {
  encodeImageContent,
  formatChatTimestamp,
  formatReplyPreview,
} from '@/lib/yard/chatFormat';
import { decryptChatContent } from '@/lib/yard/chatCrypto';
import { CHAT_IMAGE_MARKER_PREFIX, clearUserTyping, readDmState } from '@/lib/yard/chatState';
import { canSendInDmState } from '@/lib/yard/dmRules';
import {
  ALLOWED_YARD_IMAGE_TYPES,
  detectImageMimeFromBytes,
  MAX_YARD_IMAGE_BYTES,
} from '@/lib/yardMedia';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to share photos.' },
        { status: 401 }
      );
    }

    const conversationId = (params.id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'Invalid conversation ID.' }, { status: 400 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_chat_image_upload', 10, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Photo upload limit reached. Wait a few minutes before sharing another.' },
        { status: 429 }
      );
    }

    const member = await db.conversationMember.findUnique({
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
              select: { userId: true },
            },
          },
        },
      },
    });
    if (!member || !member.conversation.isActive) {
      return NextResponse.json({ error: 'You cannot post in this conversation.' }, { status: 403 });
    }

    if (member.conversation.type === 'DM' && member.conversation.members[0]) {
      const peerId = member.conversation.members[0].userId;
      const [blocked, dmState] = await Promise.all([
        db.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: userId, blockedId: peerId },
              { blockerId: peerId, blockedId: userId },
            ],
          },
          select: { id: true },
        }),
        readDmState(conversationId),
      ]);
      if (blocked) {
        return NextResponse.json({ error: 'You cannot message this student.' }, { status: 403 });
      }
      const sendCheck = canSendInDmState({
        state: dmState,
        senderId: userId,
        senderMessageCount: 0,
        kind: 'image',
      });
      if (!sendCheck.allowed) {
        return NextResponse.json(
          { error: sendCheck.reason || 'Wait until this request is accepted before sending photos.' },
          { status: 403 }
        );
      }
    }

    const formData = await request.formData();
    const imageEntry = formData.get('image');
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json({ error: 'Attach a JPEG, PNG, or WebP photo.' }, { status: 400 });
    }
    if (!ALLOWED_YARD_IMAGE_TYPES.has(imageEntry.type)) {
      return NextResponse.json(
        { error: 'Only JPEG, PNG, and WebP photos are allowed.' },
        { status: 400 }
      );
    }
    if (imageEntry.size > MAX_YARD_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Photo is too large after compression (max 750 KB).' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await imageEntry.arrayBuffer());
    const detectedMime = detectImageMimeFromBytes(new Uint8Array(buffer));
    if (!detectedMime || !ALLOWED_YARD_IMAGE_TYPES.has(detectedMime)) {
      return NextResponse.json(
        { error: 'Invalid image file. Upload a genuine JPEG, PNG, or WebP photo.' },
        { status: 400 }
      );
    }

    // Strict no-link / no-phone-number / QR / runs moderation inside chat photos too
    const moderation = await checkImageForBannedContactInfo({
      base64: buffer.toString('base64'),
      mimeType: detectedMime,
    });
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          error:
            moderation.reason ||
            'Links, phone numbers, and QR codes are blocked in Yard chat photos.',
        },
        { status: 400 }
      );
    }

    const rawClientId = formData.get('clientMessageId');
    const clientMessageId =
      typeof rawClientId === 'string' && rawClientId.trim()
        ? rawClientId.trim().slice(0, 64)
        : null;
    const rawReplyToId = formData.get('replyToId');
    const candidateReplyToId =
      typeof rawReplyToId === 'string' && rawReplyToId.trim()
        ? rawReplyToId.trim().slice(0, 64)
        : '';
    let verifiedReplyToId: string | null = null;
    if (candidateReplyToId) {
      const target = await db.chatMessage.findUnique({
        where: { id: candidateReplyToId },
        select: { id: true, conversationId: true, isDeleted: true },
      });
      if (target && target.conversationId === conversationId && !target.isDeleted) {
        verifiedReplyToId = target.id;
      }
    }

    const rawWidth = Number(formData.get('width'));
    const rawHeight = Number(formData.get('height'));
    const width = Number.isInteger(rawWidth) && rawWidth > 0 && rawWidth <= 4096 ? rawWidth : null;
    const height = Number.isInteger(rawHeight) && rawHeight > 0 && rawHeight <= 4096 ? rawHeight : null;

    const uploaded = await uploadObjectBytes({
      folder: 'yard-images',
      mimeType: detectedMime,
      bytes: buffer,
    });

    const media = await db.yardMedia.create({
      data: {
        userId,
        mimeType: detectedMime,
        dataBase64: uploaded.storedValue,
        sizeBytes: buffer.length,
        width,
        height,
      },
      select: { id: true },
    });

    // Mark as private chat media so public /api/yard/media/[id] refuses to serve it
    await db.systemSetting
      .upsert({
        where: { key: `${CHAT_IMAGE_MARKER_PREFIX}${media.id}` },
        create: {
          key: `${CHAT_IMAGE_MARKER_PREFIX}${media.id}`,
          value: { conversationId, userId },
        },
        update: {
          value: { conversationId, userId },
        },
      })
      .catch(() => null);

    const content = encodeImageContent(media.id);
    const created = await db.chatMessage.create({
      data: {
        conversationId,
        senderId: userId,
        clientMessageId,
        replyToId: verifiedReplyToId,
        content,
      },
      select: {
        id: true,
        conversationId: true,
        clientMessageId: true,
        createdAt: true,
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
    ]);

    if (member.conversation.type === 'DM' && member.conversation.members.length > 0) {
      const senderName = member.user?.profile?.nickname || 'Classmate';
      await awaitNotificationSafely(
        notifyClassmateDm({
          recipientUserIds: member.conversation.members.map((m) => m.userId),
          senderName,
          preview: 'Sent a photo',
          conversationId,
        }),
        2500
      );
    }

    const createdIso = created.createdAt.toISOString();
    const replyTo = created.replyTo
      ? (() => {
          const decryptedReply = created.replyTo.isDeleted
            ? ''
            : decryptChatContent(conversationId, created.replyTo.content);
          const preview = formatReplyPreview(decryptedReply, created.replyTo.isDeleted);
          return {
            id: created.replyTo.id,
            author:
              created.replyTo.senderId === userId
                ? 'You'
                : created.replyTo.sender.profile?.nickname ?? 'Student',
            text: preview.text,
            isVoice: preview.isVoice,
            isImage: preview.isImage,
            isDeleted: preview.isDeleted,
          };
        })()
      : null;

    return NextResponse.json(
      {
        message: {
          id: created.id,
          clientMessageId: created.clientMessageId,
          sender: 'me' as const,
          author: 'You',
          text: 'Photo',
          time: formatChatTimestamp(createdIso),
          createdAt: createdIso,
          read: false,
          edited: false,
          isVoice: false,
          isImage: true,
          imageUrl: `/api/yard/conversations/${conversationId}/image/${media.id}`,
          replyTo,
          reactions: [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Yard chat image POST error:', error);
    return NextResponse.json({ error: 'Could not send photo.' }, { status: 500 });
  }
}
