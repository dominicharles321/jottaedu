import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';
import { parseUserIdList, repostSettingKey } from '@/lib/yard/postMeta';

export const dynamic = 'force-dynamic';

function isRepostBody(value: unknown): value is { messageId: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'messageId' in value &&
    typeof value.messageId === 'string' &&
    value.messageId.trim().length > 0 &&
    value.messageId.length <= 64
  );
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in with Google to repost.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_repost', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Slow down a moment before reposting again.' },
        { status: 429 }
      );
    }

    const body: unknown = await req.json();
    if (!isRepostBody(body)) {
      return NextResponse.json({ error: 'Invalid repost request.' }, { status: 400 });
    }

    const messageId = body.messageId.trim();
    const key = repostSettingKey(messageId);

    const result = await db.$transaction(
      async (tx) => {
        const message = await tx.yardMessage.findFirst({
          where: { id: messageId, isDeleted: false, topicId: null, parentId: null },
          select: { id: true },
        });
        if (!message) return null;

        const existing = await tx.systemSetting.findUnique({
          where: { key },
          select: { value: true },
        });
        const userIds = parseUserIdList(existing?.value);
        const already = userIds.includes(userId);
        const nextUserIds = already
          ? userIds.filter((id) => id !== userId)
          : [...userIds, userId];

        const jsonValue = { userIds: nextUserIds } as Prisma.InputJsonValue;
        await tx.systemSetting.upsert({
          where: { key },
          create: { key, value: jsonValue },
          update: { value: jsonValue },
        });

        return {
          reposts: nextUserIds.length,
          hasReposted: !already,
        };
      },
      { isolationLevel: 'Serializable' }
    );

    if (!result) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('Yard repost error:', error);
    return NextResponse.json({ error: 'Could not update repost.' }, { status: 500 });
  }
}
