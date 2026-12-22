import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { ReportReason } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

const VALID_REASONS = new Set<ReportReason>([
  'WRONG_FACT',
  'TYPO',
  'CONFUSING',
  'WRONG_QUIZ',
  'OTHER',
]);

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to report a mistake in a lesson.' },
        { status: 401 }
      );
    }

    try {
      const rate = await checkAndRecordRateLimit(userId, 'mistake_report', 8, 600_000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'You have submitted several reports recently. Please try again shortly.' },
          { status: 429 }
        );
      }
    } catch (rateErr) {
      console.warn('Mistake report rate-limit skipped:', rateErr);
    }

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

    const topicId = typeof body.topicId === 'string' ? body.topicId.trim().slice(0, 80) : '';
    const pageIndexRaw = Number(body.pageIndex);
    const pageIndex =
      Number.isFinite(pageIndexRaw) && pageIndexRaw >= 0
        ? Math.min(200, Math.floor(pageIndexRaw))
        : 0;
    const reasonRaw = typeof body.reason === 'string' ? body.reason.trim().toUpperCase() : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';

    if (!topicId) {
      return NextResponse.json({ error: 'Missing topic ID.' }, { status: 400 });
    }
    if (!VALID_REASONS.has(reasonRaw as ReportReason)) {
      return NextResponse.json({ error: 'Select a valid report reason.' }, { status: 400 });
    }

    const topic = await db.topic.findUnique({
      where: { id: topicId },
      select: { id: true },
    });
    if (!topic) {
      return NextResponse.json({ error: 'Lesson topic not found.' }, { status: 404 });
    }

    const report = await db.mistakeReport.create({
      data: {
        topicId: topic.id,
        pageIndex,
        reason: reasonRaw as ReportReason,
        note: note || null,
        reportedBy: userId,
      },
      select: {
        id: true,
        topicId: true,
        pageIndex: true,
        reason: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ ok: true, report }, { status: 201 });
  } catch (error) {
    console.error('Mistake report POST error:', error);
    return NextResponse.json(
      { error: 'Could not submit your report right now. Please try again.' },
      { status: 500 }
    );
  }
}
