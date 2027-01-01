import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { buildCourseAssessments } from '@/lib/reader/assessments';
import { getSchemaCapabilities } from '@/lib/schemaReady';
import { isCourseVisibleToStudent } from '@/lib/courseFilter';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const caps = await getSchemaCapabilities();
    const [course, metaRow, session] = await Promise.all([
      db.course.findUnique({
        where: { id: params.id },
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          level: true,
          isNational: true,
          ...(caps.hasCourseDepartmentColumn ? { department: true } : {}),
          school: { select: { id: true, shortName: true, fullName: true } },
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
              content: true,
              gistSummary: true,
            },
          },
        },
      }),
      db.systemSetting.findUnique({
        where: { key: `course_meta:${params.id}` },
      }),
      getServerSession(authOptions),
    ]);

    if (!course) {
      return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
    }

    const directDept =
      'department' in course && typeof course.department === 'string' ? course.department : '';
    const metaDept =
      metaRow?.value && typeof metaRow.value === 'object' && !Array.isArray(metaRow.value)
        ? typeof (metaRow.value as Record<string, unknown>).department === 'string'
          ? ((metaRow.value as Record<string, unknown>).department as string)
          : ''
        : '';
    const department = directDept || metaDept;

    const isAdminViewer = Boolean(
      session?.user?.email && (await resolveIsAdminEmail(session.user.email))
    );
    if (!isAdminViewer) {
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
          id: course.id,
          code: course.code,
          title: course.title,
          description: course.description,
          level: course.level,
          isNational: course.isNational,
          schoolShort: course.school?.shortName ?? null,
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
          { error: 'This course is only available to its assigned university, department, and level.' },
          { status: 403 }
        );
      }
    }

    const accessCheck = session?.user?.id
      ? await checkUserAccessAndDevice(session.user.id)
      : { hasActivePass: false as const, status: 'NO_PASS' as const };

    const unlockedTopics = course.topics.filter(
      (topic) => topic.isFreePreview || accessCheck.hasActivePass
    );
    const assessments = buildCourseAssessments(unlockedTopics);
    const sanitizedTopics = course.topics.map(
      ({ content: _omitContent, gistSummary: _omitGist, ...topic }) => topic
    );

    const response = NextResponse.json({
      ...course,
      topics: sanitizedTopics,
      assessments,
      school: course.school
        ? { id: course.school.id, shortName: course.school.shortName, name: course.school.fullName }
        : null,
      department,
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
