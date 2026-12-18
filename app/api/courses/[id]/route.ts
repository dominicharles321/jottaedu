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
    const course = await db.course.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        code: true,
        title: true,
        topics: {
          where: { status: 'PUBLISHED' },
          orderBy: { order: 'asc' },
          select: {
            id: true,
            chapter: true,
            title: true,
            order: true,
            isFreePreview: true,
            verifiedBy: true,
            sizeBytes: true,
          },
        },
      },
    });

    if (!course) {
      return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
    }

    const session = await getServerSession(authOptions);
    const accessCheck = session?.user?.id
      ? await checkUserAccessAndDevice(session.user.id)
      : { hasActivePass: false as const, status: 'NO_PASS' as const };
    const response = NextResponse.json({
      ...course,
      hasActivePass: accessCheck.hasActivePass,
      deviceLocked:
        accessCheck.status === 'DEVICE_LOCKED'
          ? {
              movesUsed: accessCheck.movesUsed,
              movesRemaining: accessCheck.movesRemaining,
            }
          : null,
    });
    if (accessCheck.status === 'OK' && accessCheck.setDeviceId) {
      setDeviceCookie(response, accessCheck.setDeviceId);
    }
    return response;
  } catch (error) {
    console.error('Course lookup error:', error);
    return NextResponse.json({ error: 'Could not load course.' }, { status: 500 });
  }
}
