import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

function isLikeRequestBody(value: unknown): value is { messageId: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'messageId' in value &&
    typeof value.messageId === 'string' &&
    value.messageId.length > 0 &&
    value.messageId.length <= 64
  );
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const viewerKey = session?.user?.id;
    if (!viewerKey) {
      return NextResponse.json({ error: 'Sign in to like posts.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(viewerKey, 'yard_like', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Slow down a moment before reacting again.' }, { status: 429 });
    }

    const body: unknown = await req.json();
    if (!isLikeRequestBody(body)) {
      return NextResponse.json({ error: 'Invalid like payload.' }, { status: 400 });
    }

    const result = await db.$transaction(
      async (tx) => {
        const message = await tx.yardMessage.findFirst({
          where: { id: body.messageId, isDeleted: false, topicId: null },
          select: { id: true, likes: true, likedBy: true },
        });
        if (!message) return null;

        const previousLikedBy = Array.isArray(message.likedBy)
          ? Array.from(
              new Set(
                message.likedBy.filter((value): value is string => typeof value === 'string')
              )
            )
          : [];
        const hasLiked = previousLikedBy.includes(viewerKey);
        const likedBy = hasLiked
          ? previousLikedBy.filter((key) => key !== viewerKey)
          : [...previousLikedBy, viewerKey];
        const likes = Math.max(0, message.likes + (hasLiked ? -1 : 1));

        await tx.yardMessage.update({
          where: { id: message.id },
          data: { likedBy, likes },
        });
        return { likes, hasLiked: !hasLiked };
      },
      { isolationLevel: 'Serializable' }
    );

    if (!result) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('Yard like error:', error);
    return NextResponse.json({ error: 'Could not update like.' }, { status: 500 });
  }
}
