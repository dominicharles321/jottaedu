import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { ALLOWED_AUDIO_BASE_TYPES } from '@/lib/yard/chatFormat';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: { id: string; mediaId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to listen to voice notes.' }, { status: 401 });
    }

    const conversationId = (params.id ?? '').trim();
    const mediaId = (params.mediaId ?? '').trim();
    if (!conversationId || !mediaId || !/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
      return NextResponse.json({ error: 'Invalid voice note ID.' }, { status: 400 });
    }

    // Verify viewer belongs to this exact conversation
    const member = await db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true },
    });
    if (!member) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    // Verify this mediaId actually belongs to a non-deleted message in this conversation
    const linked = await db.chatMessage.findFirst({
      where: {
        conversationId,
        isDeleted: false,
        content: { startsWith: `[[voice:${mediaId}:` },
      },
      select: { id: true },
    });
    if (!linked) {
      return NextResponse.json({ error: 'Voice note not found.' }, { status: 404 });
    }

    const media = await db.yardMedia.findUnique({
      where: { id: mediaId },
      select: { mimeType: true, dataBase64: true },
    });
    if (!media || !ALLOWED_AUDIO_BASE_TYPES.has(media.mimeType)) {
      return NextResponse.json({ error: 'Voice note not found.' }, { status: 404 });
    }

    const bytes = Buffer.from(media.dataBase64, 'base64');
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': media.mimeType,
        'Content-Length': String(bytes.length),
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (error) {
    console.error('Yard voice note GET error:', error);
    return NextResponse.json({ error: 'Could not load voice note.' }, { status: 500 });
  }
}
