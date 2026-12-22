import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const [topic, session] = await Promise.all([
      db.topic.findFirst({
        where: { id: params.id, status: 'PUBLISHED' },
        select: {
          id: true,
          title: true,
          chapter: true,
          order: true,
          isFreePreview: true,
          verifiedBy: true,
          sizeBytes: true,
          content: true,
          gistSummary: true,
          sources: true,
          course: { select: { code: true, title: true } },
        },
      }),
      getServerSession(authOptions),
    ]);

    if (!topic) {
      return NextResponse.json({ error: 'Topic not found.' }, { status: 404 });
    }

    if (topic.isFreePreview) {
      return NextResponse.json({ locked: false, ...topic });
    }

    const metadata = {
      id: topic.id,
      title: topic.title,
      chapter: topic.chapter,
      isFreePreview: false,
      verifiedBy: topic.verifiedBy,
      course: topic.course,
    };
    const accessCheck = session?.user?.id
      ? await checkUserAccessAndDevice(session.user.id)
      : { hasActivePass: false as const, status: 'NO_PASS' as const };

    if (accessCheck.status === 'OK') {
      const response = NextResponse.json({ locked: false, ...topic });
      if (accessCheck.setDeviceId) setDeviceCookie(response, accessCheck.setDeviceId);
      return response;
    }

    if (accessCheck.status === 'DEVICE_LOCKED') {
      return NextResponse.json({
        locked: true,
        lockReason: 'DEVICE_LOCKED',
        movesUsed: accessCheck.movesUsed,
        movesRemaining: accessCheck.movesRemaining,
        ...metadata,
      });
    }

    return NextResponse.json({ locked: true, lockReason: 'PASS_REQUIRED', ...metadata });
  } catch (error) {
    console.error('Topic lookup error:', error);
    return NextResponse.json({ error: 'Could not load topic.' }, { status: 500 });
  }
}
