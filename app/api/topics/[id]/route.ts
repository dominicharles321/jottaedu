import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { isCourseVisibleToStudent } from '@/lib/courseFilter';
import { getSchemaCapabilities } from '@/lib/schemaReady';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const caps = await getSchemaCapabilities();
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
          course: {
            select: {
              id: true,
              code: true,
              title: true,
              description: true,
              level: true,
              isNational: true,
              ...(caps.hasCourseDepartmentColumn ? { department: true } : {}),
              school: { select: { shortName: true } },
            },
          },
        },
      }),
      getServerSession(authOptions),
    ]);

    if (!topic) {
      return NextResponse.json({ error: 'Topic not found.' }, { status: 404 });
    }

    const isAdminViewer = Boolean(
      session?.user?.email && (await resolveIsAdminEmail(session.user.email))
    );
    if (!isAdminViewer) {
      const directDept =
        'department' in topic.course && typeof topic.course.department === 'string'
          ? topic.course.department
          : '';
      let department = directDept;
      if (!department) {
        const metaRow = await db.systemSetting.findUnique({
          where: { key: `course_meta:${topic.course.id}` },
          select: { value: true },
        });
        if (
          metaRow?.value &&
          typeof metaRow.value === 'object' &&
          !Array.isArray(metaRow.value) &&
          typeof (metaRow.value as Record<string, unknown>).department === 'string'
        ) {
          department = (metaRow.value as Record<string, unknown>).department as string;
        }
      }

      const viewerProfile = session?.user?.id
        ? await db.profile.findUnique({
            where: { userId: session.user.id },
            select: {
              level: true,
              department: true,
              school: { select: { shortName: true } },
            },
          })
        : null;

      const allowed = isCourseVisibleToStudent(
        {
          id: topic.course.id,
          code: topic.course.code,
          title: topic.course.title,
          description: topic.course.description,
          level: topic.course.level,
          isNational: topic.course.isNational,
          schoolShort: topic.course.school?.shortName ?? null,
          department,
        },
        viewerProfile
          ? {
              level: viewerProfile.level,
              schoolShort: viewerProfile.school.shortName,
              department: viewerProfile.department,
            }
          : {
              level: null,
              schoolShort: null,
              department: null,
            }
      );

      if (!allowed) {
        return NextResponse.json(
          { error: 'This topic is only available to its assigned university, department, and level.' },
          { status: 403 }
        );
      }
    }

    const publicCourse = { code: topic.course.code, title: topic.course.title };

    if (topic.isFreePreview) {
      return NextResponse.json({
        locked: false,
        id: topic.id,
        title: topic.title,
        chapter: topic.chapter,
        order: topic.order,
        isFreePreview: topic.isFreePreview,
        verifiedBy: topic.verifiedBy,
        sizeBytes: topic.sizeBytes,
        content: topic.content,
        gistSummary: topic.gistSummary,
        sources: topic.sources,
        course: publicCourse,
      });
    }

    const metadata = {
      id: topic.id,
      title: topic.title,
      chapter: topic.chapter,
      isFreePreview: false,
      verifiedBy: topic.verifiedBy,
      course: publicCourse,
    };
    const accessCheck = session?.user?.id
      ? await checkUserAccessAndDevice(session.user.id)
      : { hasActivePass: false as const, status: 'NO_PASS' as const };

    if (accessCheck.status === 'OK') {
      const response = NextResponse.json({
        locked: false,
        id: topic.id,
        title: topic.title,
        chapter: topic.chapter,
        order: topic.order,
        isFreePreview: topic.isFreePreview,
        verifiedBy: topic.verifiedBy,
        sizeBytes: topic.sizeBytes,
        content: topic.content,
        gistSummary: topic.gistSummary,
        sources: topic.sources,
        course: publicCourse,
      });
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
