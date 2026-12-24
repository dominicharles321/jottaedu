import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { awaitNotificationSafely, notifyClassmateDm } from '@/lib/notify';
import { uploadObjectBytes } from '@/lib/objectStorage';
import { checkAndRecordRateLimit } from '@/lib/security';
import {
  ALLOWED_AUDIO_BASE_TYPES,
  encodeVoiceContent,
  formatChatTimestamp,
  formatReplyPreview,
  MAX_VOICE_BYTES,
  MAX_VOICE_SECONDS,
  normalizeAudioMime,
} from '@/lib/yard/chatFormat';
import { decryptChatContent } from '@/lib/yard/chatCrypto';
import { readDmState } from '@/lib/yard/chatState';
import { canSendInDmState } from '@/lib/yard/dmRules';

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
        { error: 'Sign in with Google to send voice notes.' },
        { status: 401 }
      );
    }

    const conversationId = (params.id ?? '').trim();
    if (!conversationId) {
      return NextResponse.json({ error: 'Invalid conversation ID.' }, { status: 400 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_voice_upload', 10, 5 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Voice note limit reached. Wait a moment before recording another.' },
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
        kind: 'voice',
      });
      if (!sendCheck.allowed) {
        return NextResponse.json(
          { error: sendCheck.reason || 'Wait until this request is accepted before sending voice notes.' },
          { status: 403 }
        );
      }
    }

    const formData = await request.formData();
    const audioEntry = formData.get('audio');
    if (!(audioEntry instanceof File) || audioEntry.size === 0) {
      return NextResponse.json({ error: 'No audio recording was received.' }, { status: 400 });
    }
    if (audioEntry.size > MAX_VOICE_BYTES) {
      return NextResponse.json(
        { error: 'Voice note is too large (max 750 KB). Keep recordings under 60 seconds.' },
        { status: 413 }
      );
    }

    const baseMime = normalizeAudioMime(audioEntry.type);
    if (!ALLOWED_AUDIO_BASE_TYPES.has(baseMime)) {
      return NextResponse.json(
        { error: 'Unsupported audio format. Record with WebM, MP4, OGG, WAV, or AAC.' },
        { status: 400 }
      );
    }

    const rawSeconds = Number(formData.get('durationSeconds'));
    const seconds = Number.isFinite(rawSeconds)
      ? Math.max(1, Math.min(MAX_VOICE_SECONDS, Math.round(rawSeconds)))
      : 1;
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

    const buffer = Buffer.from(await audioEntry.arrayBuffer());
    const storedMime = baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a' ? 'audio/mp4' : baseMime;

    const uploaded = await uploadObjectBytes({
      folder: 'yard-voice',
      mimeType: storedMime,
      bytes: buffer,
    });

    const media = await db.yardMedia.create({
      data: {
        userId,
        mimeType: storedMime,
        dataBase64: uploaded.storedValue,
        sizeBytes: buffer.length,
        width: seconds,
        height: null,
      },
      select: { id: true },
    });

    const content = encodeVoiceContent(media.id, seconds);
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
          preview: `Voice note (${seconds}s)`,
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
          const replyIsMe = created.replyTo.senderId === userId;
          return {
            id: created.replyTo.id,
            author: replyIsMe ? 'You' : created.replyTo.sender.profile?.nickname ?? 'Student',
            text: preview.text,
            isVoice: preview.isVoice,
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
          text: 'Voice note',
          time: formatChatTimestamp(createdIso),
          createdAt: createdIso,
          read: false,
          isVoice: true,
          voiceSeconds: seconds,
          voiceUrl: `/api/yard/conversations/${conversationId}/voice/${media.id}`,
          replyTo,
          reactions: [],
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Yard voice note POST error:', error);
    return NextResponse.json({ error: 'Could not send voice note.' }, { status: 500 });
  }
}
