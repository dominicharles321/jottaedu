import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';
import {
  parseStoredPoll,
  pollSettingKey,
  serializePollForViewer,
} from '@/lib/yard/postMeta';

export const dynamic = 'force-dynamic';

function isVoteBody(value: unknown): value is { messageId: string; optionIndex: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'messageId' in value &&
    typeof value.messageId === 'string' &&
    value.messageId.trim().length > 0 &&
    value.messageId.length <= 64 &&
    'optionIndex' in value &&
    typeof value.optionIndex === 'number' &&
    Number.isInteger(value.optionIndex)
  );
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to vote on campus polls.' },
        { status: 401 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_poll_vote', 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many votes. Please wait a moment.' },
        { status: 429 }
      );
    }

    const body: unknown = await req.json();
    if (!isVoteBody(body)) {
      return NextResponse.json({ error: 'Invalid poll vote.' }, { status: 400 });
    }

    const messageId = body.messageId.trim();
    const key = pollSettingKey(messageId);

    const outcome = await db.$transaction(
      async (tx) => {
        const message = await tx.yardMessage.findFirst({
          where: { id: messageId, isDeleted: false, topicId: null, parentId: null },
          select: { id: true },
        });
        if (!message) return { status: 404 as const, error: 'Poll post not found.' };

        const existing = await tx.systemSetting.findUnique({
          where: { key },
          select: { value: true },
        });
        const stored = parseStoredPoll(existing?.value);
        if (!stored) return { status: 404 as const, error: 'Poll options not found.' };
        if (body.optionIndex < 0 || body.optionIndex >= stored.options.length) {
          return { status: 400 as const, error: 'Poll option out of range.' };
        }

        const nextVotes = { ...stored.votes, [userId]: body.optionIndex };
        const nextStored = { options: stored.options, votes: nextVotes };
        await tx.systemSetting.update({
          where: { key },
          data: { value: nextStored as Prisma.InputJsonValue },
        });

        return {
          status: 200 as const,
          poll: serializePollForViewer(nextStored, userId),
        };
      },
      { isolationLevel: 'Serializable' }
    );

    if (outcome.status !== 200) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({ poll: outcome.poll });
  } catch (error) {
    console.error('Yard post poll vote error:', error);
    return NextResponse.json({ error: 'Could not save vote.' }, { status: 500 });
  }
}
