import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

interface PollOption {
  label: string;
  baseVotes: number;
}

function getPollOptions(value: unknown): PollOption[] | null {
  if (!Array.isArray(value)) return null;

  const options: PollOption[] = [];
  for (const option of value) {
    if (
      !option ||
      typeof option !== 'object' ||
      !('label' in option) ||
      typeof option.label !== 'string'
    ) {
      return null;
    }
    const baseVotes =
      'baseVotes' in option && typeof option.baseVotes === 'number' && Number.isFinite(option.baseVotes)
        ? Math.max(0, Math.floor(option.baseVotes))
        : 0;
    options.push({ label: option.label, baseVotes });
  }

  return options;
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const voterKey = session?.user?.id;
    if (!voterKey) {
      return NextResponse.json({ error: 'Sign in with Google to vote in the daily poll.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(voterKey, 'poll_vote', 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many votes. Please wait a moment.' }, { status: 429 });
    }

    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid vote.' }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const pollId = input.pollId;
    const optionIndex = input.optionIndex;
    if (
      typeof pollId !== 'string' ||
      pollId.length > 64 ||
      !Number.isInteger(optionIndex) ||
      typeof optionIndex !== 'number'
    ) {
      return NextResponse.json({ error: 'Invalid vote.' }, { status: 400 });
    }

    const poll = await db.campusPoll.findUnique({ where: { id: pollId } });
    const options = poll ? getPollOptions(poll.options) : null;
    if (!poll || !options || optionIndex < 0 || optionIndex >= options.length) {
      return NextResponse.json({ error: 'Poll option not found.' }, { status: 404 });
    }

    await db.pollVote.upsert({
      where: { pollId_voterKey: { pollId, voterKey } },
      create: { pollId, voterKey, optionIndex },
      update: { optionIndex },
    });

    const realVotes = await db.pollVote.groupBy({
      by: ['optionIndex'],
      where: { pollId },
      _count: { optionIndex: true },
    });
    const optionsWithVotes = options.map((option, idx) => {
      const extra = realVotes.find((vote) => vote.optionIndex === idx)?._count.optionIndex ?? 0;
      return { label: option.label, votes: (option.baseVotes ?? 0) + extra };
    });

    return NextResponse.json({
      success: true,
      userVote: optionIndex,
      options: optionsWithVotes,
    });
  } catch (error) {
    console.error('Poll vote error:', error);
    return NextResponse.json({ error: 'Vote failed' }, { status: 500 });
  }
}
