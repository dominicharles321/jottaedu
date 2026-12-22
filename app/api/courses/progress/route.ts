import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';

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
  if (streak <= 0) return 24 * 60 * 60 * 1000; // 1 day
  if (streak === 1) return 3 * 24 * 60 * 60 * 1000; // 3 days
  return 7 * 24 * 60 * 60 * 1000; // 7 days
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
            nextReviewAt: new Date(Date.now() + 1000 * 60 * 60 * 4).toISOString(), // due soon (4h) or shown in queue
          };
          if (idx >= 0) {
            state.weakSpots[idx] = entry;
          } else {
            state.weakSpots = [entry, ...state.weakSpots].slice(0, 40);
          }
        }
      }
    } else {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }

    await db.systemSetting.upsert({
      where: { key },
      update: { value: JSON.parse(JSON.stringify(state)) },
      create: { key, value: JSON.parse(JSON.stringify(state)) },
    });

    return NextResponse.json({ ok: true, state });
  } catch (error) {
    console.error('Study progress POST error:', error);
    return NextResponse.json({ error: 'Could not save study progress.' }, { status: 500 });
  }
}
