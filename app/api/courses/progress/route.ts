import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  computeQuizAward,
  computeShieldDelta,
  computeStreakUpdate,
  XP_REWARDS,
} from '@/lib/gamification';
import { getJottaDayKey } from '@/lib/jottaDay';

export const dynamic = 'force-dynamic';

export interface WeakSpotItem {
  id: string;
  courseCode: string;
  topicId: string;
  topicTitle: string;
  question: string;
  options: string[];
  answer: number;
  why: string;
  misses: number;
  streak: number;
  nextReviewAt: string;
}

export interface LastReadRecord {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  topicId: string;
  topicTitle: string;
  pageIndex: number;
  totalPages: number;
  updatedAt: string;
}

export interface StudyState {
  lastRead: LastReadRecord | null;
  bookmarkedCourses: string[];
  completedTopics: string[];
  weakSpots: WeakSpotItem[];
}

const EMPTY_STATE: StudyState = {
  lastRead: null,
  bookmarkedCourses: [],
  completedTopics: [],
  weakSpots: [],
};

function sanitizeState(raw: unknown): StudyState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_STATE };
  const r = raw as Record<string, unknown>;
  const lastReadRaw = r.lastRead && typeof r.lastRead === 'object' ? (r.lastRead as Record<string, unknown>) : null;
  const lastRead: LastReadRecord | null =
    lastReadRaw &&
    typeof lastReadRaw.courseId === 'string' &&
    typeof lastReadRaw.topicId === 'string' &&
    typeof lastReadRaw.topicTitle === 'string'
      ? {
          courseId: lastReadRaw.courseId,
          courseCode: typeof lastReadRaw.courseCode === 'string' ? lastReadRaw.courseCode : '',
          courseTitle: typeof lastReadRaw.courseTitle === 'string' ? lastReadRaw.courseTitle : '',
          topicId: lastReadRaw.topicId,
          topicTitle: lastReadRaw.topicTitle,
          pageIndex: typeof lastReadRaw.pageIndex === 'number' ? Math.max(0, lastReadRaw.pageIndex) : 0,
          totalPages: typeof lastReadRaw.totalPages === 'number' ? Math.max(1, lastReadRaw.totalPages) : 1,
          updatedAt: typeof lastReadRaw.updatedAt === 'string' ? lastReadRaw.updatedAt : new Date().toISOString(),
        }
      : null;

  const bookmarkedCourses = Array.isArray(r.bookmarkedCourses)
    ? r.bookmarkedCourses.filter((x): x is string => typeof x === 'string').slice(0, 60)
    : [];
  const completedTopics = Array.isArray(r.completedTopics)
    ? r.completedTopics.filter((x): x is string => typeof x === 'string').slice(0, 300)
    : [];
  const weakSpots: WeakSpotItem[] = Array.isArray(r.weakSpots)
    ? r.weakSpots
        .filter((item): item is WeakSpotItem => {
          if (!item || typeof item !== 'object') return false;
          const obj = item as Record<string, unknown>;
          return (
            typeof obj.id === 'string' &&
            typeof obj.question === 'string' &&
            Array.isArray(obj.options) &&
            typeof obj.answer === 'number'
          );
        })
        .slice(0, 40)
    : [];

  return { lastRead, bookmarkedCourses, completedTopics, weakSpots };
}

function nextIntervalMs(streak: number): number {
  if (streak <= 0) return 24 * 60 * 60 * 1000;
  if (streak === 1) return 3 * 24 * 60 * 60 * 1000;
  return 7 * 24 * 60 * 60 * 1000;
}

async function applyStudentReward(
  userId: string,
  pointsDelta: number,
  shieldDelta: number
): Promise<{ totalPoints: number; streakDays: number; carryoverShield: number } | null> {
  const profile = await db.profile
    .findUnique({
      where: { userId },
      select: {
        totalPoints: true,
        streakDays: true,
        carryoverShield: true,
        lastActiveDayKey: true,
      },
    })
    .catch(() => null);
  if (!profile) return null;

  const todayKey = getJottaDayKey();
  const streak = computeStreakUpdate({
    lastActiveDayKey: profile.lastActiveDayKey,
    currentStreakDays: profile.streakDays,
    todayDayKey: todayKey,
  });
  const nextShield = computeShieldDelta(profile.carryoverShield, shieldDelta);
  const safePoints = Math.max(0, Math.floor(pointsDelta));

  if (safePoints === 0 && !streak.changed && nextShield === profile.carryoverShield) {
    return {
      totalPoints: profile.totalPoints,
      streakDays: profile.streakDays,
      carryoverShield: profile.carryoverShield,
    };
  }

  const updated = await db.profile
    .update({
      where: { userId },
      data: {
        ...(safePoints > 0 ? { totalPoints: { increment: safePoints } } : {}),
        ...(streak.changed
          ? { streakDays: streak.streakDays, lastActiveDayKey: streak.lastActiveDayKey }
          : {}),
        ...(nextShield !== profile.carryoverShield ? { carryoverShield: nextShield } : {}),
      },
      select: { totalPoints: true, streakDays: true, carryoverShield: true },
    })
    .catch(() => null);

  return (
    updated ?? {
      totalPoints: profile.totalPoints + safePoints,
      streakDays: streak.streakDays,
      carryoverShield: nextShield,
    }
  );
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ authenticated: false, state: EMPTY_STATE });
  }

  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `study_state:${userId}` },
    });
    return NextResponse.json({
      authenticated: true,
      state: sanitizeState(row?.value),
    });
  } catch (error) {
    console.error('Study progress GET error:', error);
    return NextResponse.json({ error: 'Could not load study progress.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  // Anonymous Confusion Radar signal (no PII stored)
  if (body.action === 'confusion') {
    const topicId = typeof body.topicId === 'string' ? body.topicId.trim().slice(0, 80) : '';
    if (!topicId) return NextResponse.json({ ok: false }, { status: 400 });
    try {
      const key = `confusion:${topicId}`;
      const existing = await db.systemSetting.findUnique({ where: { key } });
      const current =
        existing?.value && typeof existing.value === 'object' && !Array.isArray(existing.value)
          ? (existing.value as Record<string, unknown>)
          : {};
      const total = (typeof current.total === 'number' ? current.total : 0) + 1;
      await db.systemSetting.upsert({
        where: { key },
        update: { value: { total, updatedAt: new Date().toISOString() } },
        create: { key, value: { total, updatedAt: new Date().toISOString() } },
      });
      return NextResponse.json({ ok: true });
    } catch {
      return NextResponse.json({ ok: false }, { status: 500 });
    }
  }

  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to sync study progress.' }, { status: 401 });
  }

  try {
    const key = `study_state:${userId}`;
    const existing = await db.systemSetting.findUnique({ where: { key } });
    const state = sanitizeState(existing?.value);
    const action = typeof body.action === 'string' ? body.action : '';

    let pointsAwarded = 0;
    let shieldDelta = 0;

    if (action === 'reading' && body.lastRead && typeof body.lastRead === 'object') {
      const lr = body.lastRead as Record<string, unknown>;
      if (typeof lr.courseId === 'string' && typeof lr.topicId === 'string') {
        const totalPages = Math.max(1, Math.min(200, Number(lr.totalPages) || 1));
        const pageIndex = Math.max(0, Math.min(totalPages - 1, Number(lr.pageIndex) || 0));
        state.lastRead = {
          courseId: lr.courseId.slice(0, 80),
          courseCode: typeof lr.courseCode === 'string' ? lr.courseCode.slice(0, 40) : '',
          courseTitle: typeof lr.courseTitle === 'string' ? lr.courseTitle.slice(0, 160) : '',
          topicId: lr.topicId.slice(0, 80),
          topicTitle: typeof lr.topicTitle === 'string' ? lr.topicTitle.slice(0, 160) : '',
          pageIndex,
          totalPages,
          updatedAt: new Date().toISOString(),
        };
        if (lr.completed === true && !state.completedTopics.includes(state.lastRead.topicId)) {
          state.completedTopics = [...state.completedTopics, state.lastRead.topicId].slice(-300);
          pointsAwarded = XP_REWARDS.TOPIC_COMPLETE;
          shieldDelta = 2;
        }
      }
    } else if (action === 'bookmark') {
      const code = typeof body.courseCode === 'string' ? body.courseCode.trim().slice(0, 40) : '';
      if (code) {
        state.bookmarkedCourses = state.bookmarkedCourses.includes(code)
          ? state.bookmarkedCourses.filter((c) => c !== code)
          : [...state.bookmarkedCourses, code].slice(0, 60);
      }
    } else if (action === 'weakSpot') {
      const id = typeof body.id === 'string' ? body.id.trim().slice(0, 120) : '';
      const isCorrect = body.correct === true;
      if (!id) return NextResponse.json({ error: 'Missing question ID.' }, { status: 400 });

      const idx = state.weakSpots.findIndex((item) => item.id === id);
      if (isCorrect) {
        if (idx >= 0) {
          const nextStreak = state.weakSpots[idx].streak + 1;
          pointsAwarded = 5;
          shieldDelta = 1;
          if (nextStreak >= 3) {
            state.weakSpots.splice(idx, 1);
          } else {
            state.weakSpots[idx] = {
              ...state.weakSpots[idx],
              streak: nextStreak,
              nextReviewAt: new Date(Date.now() + nextIntervalMs(nextStreak)).toISOString(),
            };
          }
        }
      } else {
        const question = typeof body.question === 'string' ? body.question.trim().slice(0, 320) : '';
        const options = Array.isArray(body.options)
          ? body.options.filter((o): o is string => typeof o === 'string').slice(0, 4).map((o) => o.slice(0, 180))
          : [];
        const answer = Number.isInteger(body.answer) ? Number(body.answer) : -1;
        if (question && options.length >= 2 && answer >= 0 && answer < options.length) {
          const entry: WeakSpotItem = {
            id,
            courseCode: typeof body.courseCode === 'string' ? body.courseCode.slice(0, 40) : '',
            topicId: typeof body.topicId === 'string' ? body.topicId.slice(0, 80) : '',
            topicTitle: typeof body.topicTitle === 'string' ? body.topicTitle.slice(0, 160) : '',
            question,
            options,
            answer,
            why: typeof body.why === 'string' ? body.why.slice(0, 360) : '',
            misses: idx >= 0 ? state.weakSpots[idx].misses + 1 : 1,
            streak: 0,
            nextReviewAt: new Date(Date.now() + 1000 * 60 * 60 * 4).toISOString(),
          };
          if (idx >= 0) {
            state.weakSpots[idx] = entry;
          } else {
            state.weakSpots = [entry, ...state.weakSpots].slice(0, 40);
          }
        }
      }
    } else if (action === 'quizScore') {
      const topicId = typeof body.topicId === 'string' ? body.topicId.trim().slice(0, 80) : '';
      const rawScore = Number(body.score);
      const rawTotal = Number(body.totalItems);
      if (!topicId || !Number.isFinite(rawScore) || !Number.isFinite(rawTotal) || rawTotal <= 0) {
        return NextResponse.json({ error: 'Invalid quiz score payload.' }, { status: 400 });
      }
      const totalItems = Math.max(1, Math.min(100, Math.floor(rawTotal)));
      const score = Math.max(0, Math.min(totalItems, Math.floor(rawScore)));

      const existingScore = await db.quizScore
        .findUnique({ where: { userId_topicId: { userId, topicId } } })
        .catch(() => null);

      const award = computeQuizAward({
        previousBestScore: existingScore?.totalScore ?? 0,
        newScore: score,
        totalItems,
      });

      await db.quizScore
        .upsert({
          where: { userId_topicId: { userId, topicId } },
          create: {
            userId,
            topicId,
            lastScore: score,
            totalScore: award.nextBestScore,
            totalItems,
            tries: 1,
          },
          update: {
            lastScore: score,
            totalScore: award.nextBestScore,
            totalItems,
            tries: { increment: 1 },
          },
        })
        .catch(() => null);

      pointsAwarded = award.pointsToAward;
      shieldDelta = award.shieldDelta;
    } else {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }

    await db.systemSetting.upsert({
      where: { key },
      update: { value: JSON.parse(JSON.stringify(state)) },
      create: { key, value: JSON.parse(JSON.stringify(state)) },
    });

    const userStats = await applyStudentReward(
      userId,
      pointsAwarded,
      shieldDelta
    );

    return NextResponse.json({ ok: true, state, pointsAwarded, userStats });
  } catch (error) {
    console.error('Study progress POST error:', error);
    return NextResponse.json({ error: 'Could not save study progress.' }, { status: 500 });
  }
}
