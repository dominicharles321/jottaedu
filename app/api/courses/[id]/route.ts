import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { buildCourseAssessments } from '@/lib/reader/assessments';
import { getSchemaCapabilities } from '@/lib/schemaReady';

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
