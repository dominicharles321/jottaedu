import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { getJottaDayKey } from '@/lib/jottaDay';
import { BLITZ_POINTS_PER_CORRECT } from '@/lib/blitzConstants';

export const dynamic = 'force-dynamic';

interface BlitzCookieState {
  dayKey: string;
  playedIds: string[];
  correctIds: string[];
}

export async function POST(req: Request) {
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid answer.' }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const { cardId, pickedFact, schoolShort } = input;
    if (
      typeof cardId !== 'string' ||
      cardId.length > 64 ||
      typeof pickedFact !== 'boolean' ||
      typeof schoolShort !== 'string' ||
      schoolShort.length > 16
    ) {
      return NextResponse.json({ error: 'Invalid answer.' }, { status: 400 });
    }

    const card = await db.blitzCard.findUnique({ where: { id: cardId } });
    if (!card || !card.isActive) {
      return NextResponse.json({ error: 'Card not found' }, { status: 404 });
    }

    const dayKey = getJottaDayKey();
    const cookieStore = cookies();
    let state: BlitzCookieState = { dayKey, playedIds: [], correctIds: [] };
    const existingCookie = cookieStore.get('jotta_blitz')?.value;
    if (existingCookie) {
      try {
        const parsed: unknown = JSON.parse(existingCookie);
        if (
          parsed &&
          typeof parsed === 'object' &&
          'dayKey' in parsed &&
          parsed.dayKey === dayKey &&
          'playedIds' in parsed &&
          Array.isArray(parsed.playedIds) &&
          parsed.playedIds.every((id) => typeof id === 'string')
        ) {
          const correctIds =
            'correctIds' in parsed &&
            Array.isArray(parsed.correctIds) &&
            parsed.correctIds.every((id) => typeof id === 'string')
              ? parsed.correctIds
              : [];
          state = {
            dayKey,
            playedIds: parsed.playedIds,
            correctIds,
          };
        }
      } catch {
        // Ignore malformed cookie data and start a fresh daily state.
      }
    }

    const isCorrect = pickedFact === card.isFact;
    let pointsAwarded = 0;
    const alreadyPlayed = state.playedIds.includes(cardId);
    if (!alreadyPlayed) {
      state.playedIds.push(cardId);
    }
    if (!alreadyPlayed && isCorrect) {
      state.correctIds.push(cardId);
      const session = await getServerSession(authOptions);
      let targetSchoolShort = schoolShort;
      if (session?.user?.id) {
        const profile = await db.profile.findUnique({
          where: { userId: session.user.id },
          select: { school: { select: { shortName: true } } },
        });
        if (profile?.school?.shortName) {
          targetSchoolShort = profile.school.shortName;
        }
      }
      const schoolUpdate = await db.school.updateMany({
        where: { shortName: targetSchoolShort, isActive: true },
        data: { points: { increment: BLITZ_POINTS_PER_CORRECT } },
      });
      if (schoolUpdate.count > 0) pointsAwarded = BLITZ_POINTS_PER_CORRECT;
    }

    const res = NextResponse.json({
      correct: isCorrect,
      msg: isCorrect ? card.rightMsg : card.wrongMsg,
      pointsAwarded,
      alreadyPlayed,
      playedIds: state.playedIds,
      correctIds: state.correctIds,
    });
    res.cookies.set('jotta_blitz', JSON.stringify(state), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 2,
      secure: process.env.NODE_ENV === 'production',
    });
    return res;
  } catch (error) {
    console.error('Blitz error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
