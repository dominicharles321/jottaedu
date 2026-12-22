import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { getJottaDayKey } from '@/lib/jottaDay';
import { BLITZ_POINTS_PER_CORRECT } from '@/lib/blitzConstants';
import { computeShieldDelta, computeStreakUpdate, XP_REWARDS } from '@/lib/gamification';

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

    const [card, session] = await Promise.all([
      db.blitzCard.findUnique({ where: { id: cardId } }),
      getServerSession(authOptions),
    ]);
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

    const userId = session?.user?.id ?? null;
    let alreadyPlayedInDb = false;
    if (userId) {
      const existingAttempt = await db.blitzAttempt
        .findUnique({
          where: { userId_cardId_dayKey: { userId, cardId, dayKey } },
          select: { id: true },
        })
        .catch(() => null);
      alreadyPlayedInDb = Boolean(existingAttempt);
    }

    const isCorrect = pickedFact === card.isFact;
    const alreadyPlayed = alreadyPlayedInDb || state.playedIds.includes(cardId);
    let pointsAwarded = 0;
    let userStats: { totalPoints: number; streakDays: number; carryoverShield: number } | null = null;

    if (!state.playedIds.includes(cardId)) {
      state.playedIds.push(cardId);
    }
    if (isCorrect && !state.correctIds.includes(cardId)) {
      state.correctIds.push(cardId);
    }

    if (!alreadyPlayed) {
      const profile = userId
        ? await db.profile.findUnique({
            where: { userId },
            select: {
              school: { select: { shortName: true } },
              totalPoints: true,
              streakDays: true,
              carryoverShield: true,
              lastActiveDayKey: true,
            },
          })
        : null;

      if (isCorrect) {
        const targetSchoolShort = profile?.school?.shortName || schoolShort;
        const schoolUpdate = await db.school.updateMany({
          where: { shortName: targetSchoolShort, isActive: true },
          data: { points: { increment: BLITZ_POINTS_PER_CORRECT } },
        });
        if (schoolUpdate.count > 0) pointsAwarded = BLITZ_POINTS_PER_CORRECT;
      }

      if (userId) {
        const userPointsDelta = isCorrect
          ? XP_REWARDS.BLITZ_CORRECT
          : XP_REWARDS.BLITZ_PARTICIPATION;
        await db.blitzAttempt
          .create({
            data: {
              userId,
              cardId,
              dayKey,
              pickedFact,
              isCorrect,
              pointsAwarded: userPointsDelta,
            },
          })
          .catch(() => null);

        if (profile) {
          const streak = computeStreakUpdate({
            lastActiveDayKey: profile.lastActiveDayKey,
            currentStreakDays: profile.streakDays,
            todayDayKey: dayKey,
          });
          const nextShield = isCorrect
            ? computeShieldDelta(profile.carryoverShield, 2)
            : profile.carryoverShield;

          const updated = await db.profile
            .update({
              where: { userId },
              data: {
                totalPoints: { increment: userPointsDelta },
                ...(streak.changed
                  ? { streakDays: streak.streakDays, lastActiveDayKey: streak.lastActiveDayKey }
                  : {}),
                ...(nextShield !== profile.carryoverShield ? { carryoverShield: nextShield } : {}),
              },
              select: { totalPoints: true, streakDays: true, carryoverShield: true },
            })
            .catch(() => null);

          userStats = updated ?? {
            totalPoints: profile.totalPoints + userPointsDelta,
            streakDays: streak.streakDays,
            carryoverShield: nextShield,
          };
        }
      }
    }

    const res = NextResponse.json({
      correct: isCorrect,
      msg: isCorrect ? card.rightMsg : card.wrongMsg,
      pointsAwarded,
      alreadyPlayed,
      playedIds: state.playedIds,
      correctIds: state.correctIds,
      userStats,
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
