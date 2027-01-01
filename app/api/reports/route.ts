import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { isReportTargetType, shouldAutoHideByReports } from '@/lib/moderation';
import { createNoticeReport } from '@/lib/reportsServer';
import { checkAndRecordRateLimit, isMissingSchemaError, sanitizePlainText } from '@/lib/security';

export const dynamic = 'force-dynamic';

type DbReportTargetType = 'YARD_MESSAGE' | 'CHAT_MESSAGE' | 'USER';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to submit a report.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const targetType = input.targetType;
  const targetId = typeof input.targetId === 'string' ? input.targetId.trim() : '';
  const reason = typeof input.reason === 'string' ? sanitizePlainText(input.reason, 80) : '';
  const details = typeof input.details === 'string' ? sanitizePlainText(input.details, 300) : null;

  if (!isReportTargetType(targetType)) {
    return NextResponse.json({ error: 'Invalid report target.' }, { status: 400 });
  }
  if (!targetId || targetId.length > 64) {
    return NextResponse.json({ error: 'Invalid report item.' }, { status: 400 });
  }
  if (reason.length < 3) {
    return NextResponse.json({ error: 'Please select or enter a short reason.' }, { status: 400 });
  }
  if (targetType === 'USER' && targetId === userId) {
    return NextResponse.json({ error: 'You cannot report your own account.' }, { status: 400 });
  }

  try {
    const rate = await checkAndRecordRateLimit(userId, 'submit_report', 8, 60_000 * 10);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'You have submitted too many reports recently.' },
        { status: 429 }
      );
    }

    if (targetType === 'CAMPUS_UPDATE') {
      const notice = await db.campusUpdate
        .findUnique({
          where: { id: targetId },
          select: { id: true, isPublished: true },
        })
        .catch(() => null);
      if (!notice) {
        return NextResponse.json({ error: 'This campus notice was not found.' }, { status: 404 });
      }

      const saved = await createNoticeReport({
        reporterId: userId,
        targetId,
        reason,
        details: details || null,
      });

      if (saved.duplicate) {
        return NextResponse.json(
          { error: 'You have already reported this notice.', report: { id: saved.existing.id, status: saved.existing.status } },
          { status: 409 }
        );
      }

      let autoHidden = false;
      if (shouldAutoHideByReports(saved.distinctOpenReporters)) {
        await db.campusUpdate
          .updateMany({ where: { id: targetId }, data: { isPublished: false } })
          .catch(() => null);
        autoHidden = true;
      }

      return NextResponse.json(
        {
          report: { id: saved.report.id, status: saved.report.status },
          autoHidden,
          distinctReporters: saved.distinctOpenReporters,
        },
        { status: 201 }
      );
    }

    const dbTargetType = targetType as DbReportTargetType;

    const existing = await db.contentReport.findFirst({
      where: {
        reporterId: userId,
        targetType: dbTargetType,
        targetId,
      },
      select: { id: true, status: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'You have already reported this content.', report: existing },
        { status: 409 }
      );
    }

    const report = await db.contentReport.create({
      data: {
        reporterId: userId,
        targetType: dbTargetType,
        targetId,
        reason,
        details: details || null,
      },
      select: { id: true, status: true },
    });

    const openReports = await db.contentReport.findMany({
      where: {
        targetType: dbTargetType,
        targetId,
        status: 'OPEN',
      },
      select: { reporterId: true },
    });
    const distinctReporters = new Set(openReports.map((r) => r.reporterId)).size;
    let autoHidden = false;

    if (shouldAutoHideByReports(distinctReporters)) {
      if (dbTargetType === 'YARD_MESSAGE') {
        await db.yardMessage
          .updateMany({ where: { id: targetId }, data: { isDeleted: true } })
          .catch(() => null);
        autoHidden = true;
      } else if (dbTargetType === 'CHAT_MESSAGE') {
        await db.chatMessage
          .updateMany({
            where: { id: targetId },
            data: { isDeleted: true, deletedBy: 'AUTO_MODERATION' },
          })
          .catch(() => null);
        autoHidden = true;
      }
    }

    return NextResponse.json({ report, autoHidden, distinctReporters }, { status: 201 });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration required.' }, { status: 503 });
    }
    console.error('Content report POST error:', error);
    return NextResponse.json({ error: 'Could not submit report.' }, { status: 500 });
  }
}
