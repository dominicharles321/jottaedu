import { NextResponse } from 'next/server';
import { AcademicLevel, ContentStatus, Prisma, SubjectType } from '@prisma/client';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { mapAdminCourseError } from '@/lib/admin/courseErrors';
import { db } from '@/lib/db';
import { isMissingSchemaError } from '@/lib/security';
import { getSchemaCapabilities, invalidateSchemaCapabilitiesCache } from '@/lib/schemaReady';

export const dynamic = 'force-dynamic';

const LEVELS = Object.values(AcademicLevel);
const SUBJECT_TYPES = Object.values(SubjectType);
const CONTENT_STATUSES = Object.values(ContentStatus);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function optionalString(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length <= maximum ? trimmed : null;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const caps = await getSchemaCapabilities();
    const [courses, schools] = await Promise.all([
      db.course.findMany({
        orderBy: [{ code: 'asc' }],
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          level: true,
          subjectType: true,
          isNational: true,
          schoolId: true,
          specialInstructions: true,
          ...(caps.hasCourseDepartmentColumn ? { department: true } : {}),
          createdAt: true,
          updatedAt: true,
          school: { select: { id: true, shortName: true, fullName: true } },
          topics: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        },
      }),
      db.school.findMany({
        where: { isActive: true },
        orderBy: [{ shortName: 'asc' }],
        select: { id: true, shortName: true, fullName: true },
      }),
    ]);

    const metaKeys = courses.map((c) => `course_meta:${c.id}`);
    const metaRows = metaKeys.length
      ? await db.systemSetting.findMany({ where: { key: { in: metaKeys } } })
      : [];
    const metaMap = new Map<string, { department?: string }>();
    for (const row of metaRows) {
      const id = row.key.replace(/^course_meta:/, '');
      if (row.value && typeof row.value === 'object' && !Array.isArray(row.value)) {
        const val = row.value as Record<string, unknown>;
        metaMap.set(id, {
          department: typeof val.department === 'string' ? val.department : '',
        });
      }
    }

    const confusionKeys = courses.flatMap((c) => c.topics.map((t) => `confusion:${t.id}`));
    const confusionRows = confusionKeys.length
      ? await db.systemSetting.findMany({ where: { key: { in: confusionKeys } } })
      : [];
    const confusionMap = new Map<string, number>();
    for (const row of confusionRows) {
      const id = row.key.replace(/^confusion:/, '');
      if (row.value && typeof row.value === 'object' && !Array.isArray(row.value)) {
        const val = row.value as Record<string, unknown>;
        confusionMap.set(id, typeof val.total === 'number' ? val.total : 0);
      }
    }

    return NextResponse.json({
      schools: schools.map((s) => ({ id: s.id, shortName: s.shortName, name: s.fullName })),
      courses: courses.map((course) => {
        const directDept =
          'department' in course && typeof course.department === 'string' ? course.department : '';
        return {
          ...course,
          school: course.school
            ? { id: course.school.id, shortName: course.school.shortName, name: course.school.fullName }
            : null,
          department: directDept || metaMap.get(course.id)?.department || '',
          topics: course.topics.map((t) => ({
            ...t,
            confusionCount: confusionMap.get(t.id) ?? 0,
          })),
        };
      }),
    });
  } catch (error) {
    console.error('Admin content lookup failed:', error);
    return NextResponse.json({ error: 'Could not load course content.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(input)) return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });

  if (input.type === 'COURSE') {
    const code = optionalString(input.code, 40)?.toUpperCase() ?? null;
    const title = optionalString(input.title, 200);
    const description = optionalString(input.description ?? '', 2000);
    const specialInstructions = optionalString(input.specialInstructions ?? '', 5000);
    const level = input.level ?? 'L100';
    const subjectType = input.subjectType ?? 'THEORY';
    const rawSchoolId =
      typeof input.schoolId === 'string' && input.schoolId.trim() ? input.schoolId.trim() : null;
    if (!code || !title || description === null || specialInstructions === null) {
      return NextResponse.json({ error: 'Provide a course code and title within the allowed lengths.' }, { status: 400 });
    }
    if (!LEVELS.includes(level as AcademicLevel) || !SUBJECT_TYPES.includes(subjectType as SubjectType)) {
      return NextResponse.json({ error: 'Choose a valid academic level and subject type.' }, { status: 400 });
    }
    if (typeof input.isNational !== 'undefined' && typeof input.isNational !== 'boolean') {
      return NextResponse.json({ error: 'isNational must be true or false.' }, { status: 400 });
    }

    const department = optionalString(input.department ?? '', 120) ?? '';
    const isNational = typeof input.isNational === 'boolean' ? input.isNational : !rawSchoolId;
    const resolvedSchoolId = isNational ? null : rawSchoolId;

    try {
      if (resolvedSchoolId) {
        const schoolExists = await db.school.findUnique({
          where: { id: resolvedSchoolId },
          select: { id: true },
        });
        if (!schoolExists) {
          return NextResponse.json(
            { error: 'Selected school was not found. Refresh the page and choose a school again.' },
            { status: 400 }
          );
        }
      }

      const caps = await getSchemaCapabilities();
      const baseCourseData: Prisma.CourseUncheckedCreateInput = {
        code,
        title,
        description,
        specialInstructions,
        level: level as AcademicLevel,
        subjectType: subjectType as SubjectType,
        isNational,
        schoolId: resolvedSchoolId,
      };
      const courseSelect = {
        id: true,
        code: true,
        title: true,
        description: true,
        level: true,
        subjectType: true,
        isNational: true,
        schoolId: true,
        specialInstructions: true,
        createdAt: true,
        updatedAt: true,
        school: { select: { id: true, shortName: true, fullName: true } },
      } as const;

      let course;
      try {
        course = await db.course.create({
          data: {
            ...baseCourseData,
            ...(caps.hasCourseDepartmentColumn ? { department } : {}),
          },
          select: courseSelect,
        });
      } catch (createError) {
        if (!isMissingSchemaError(createError)) throw createError;
        invalidateSchemaCapabilitiesCache();
        course = await db.course.create({
          data: baseCourseData,
          select: courseSelect,
        });
      }

      if (department) {
        await db.systemSetting
          .upsert({
            where: { key: `course_meta:${course.id}` },
            update: { value: { department } },
            create: { key: `course_meta:${course.id}`, value: { department } },
          })
          .catch((metaError) => {
            console.warn('Non-fatal course_meta upsert failed:', metaError);
          });
      }
      await logAdminAction(admin.email, 'COURSE_CREATED', course.id, {
        code: course.code,
        title: course.title,
        schoolId: course.schoolId,
        department,
      }).catch((logError) => {
        console.warn('Non-fatal admin log failed on course create:', logError);
      });

      return NextResponse.json(
        {
          course: {
            ...course,
            school: course.school
              ? { id: course.school.id, shortName: course.school.shortName, name: course.school.fullName }
              : null,
            department,
            topics: [],
          },
        },
        { status: 201 }
      );
    } catch (error) {
      console.error('Admin course creation failed:', error);
      const mapped = mapAdminCourseError(error, 'Could not create the course.');
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
  }

  if (input.type !== 'TOPIC') {
    return NextResponse.json({ error: 'Choose COURSE or TOPIC as the content type.' }, { status: 400 });
  }
  const courseId = typeof input.courseId === 'string' ? input.courseId.trim() : '';
  const title = optionalString(input.title, 200);
  const chapter = optionalString(input.chapter, 200);
  if (typeof input.content !== 'undefined' && typeof input.content !== 'string') {
    return NextResponse.json({ error: 'Topic content must be text.' }, { status: 400 });
  }
  const content = typeof input.content === 'string' ? input.content : '';
  if ('gistSummary' in input && input.gistSummary !== null && typeof input.gistSummary !== 'string') {
    return NextResponse.json({ error: 'Gist summary must be text or null.' }, { status: 400 });
  }
  const gistSummary = typeof input.gistSummary === 'string' ? input.gistSummary : null;
  if (
    typeof input.order !== 'undefined' &&
    (typeof input.order !== 'number' || !Number.isInteger(input.order) || input.order < 0)
  ) {
    return NextResponse.json({ error: 'Order must be a non-negative integer.' }, { status: 400 });
  }
  const order = typeof input.order === 'number' ? input.order : 0;
  if (typeof input.verifiedBy !== 'undefined' && input.verifiedBy !== null && typeof input.verifiedBy !== 'string') {
    return NextResponse.json({ error: 'verifiedBy must be text or null.' }, { status: 400 });
  }
  if (
    !courseId ||
    !title ||
    !chapter ||
    Buffer.byteLength(content, 'utf8') > 500_000 ||
    (gistSummary?.length ?? 0) > 10_000
  ) {
    return NextResponse.json({ error: 'Provide a course, chapter, title, and valid note content.' }, { status: 400 });
  }
  if (typeof input.isFreePreview !== 'undefined' && typeof input.isFreePreview !== 'boolean') {
    return NextResponse.json({ error: 'isFreePreview must be true or false.' }, { status: 400 });
  }
  const status = input.status ?? 'DRAFT';
  if (!CONTENT_STATUSES.includes(status as ContentStatus)) {
    return NextResponse.json({ error: 'Choose a valid topic status.' }, { status: 400 });
  }
  const verifiedBy = typeof input.verifiedBy === 'string' ? input.verifiedBy.trim().slice(0, 120) : null;

  try {
    const topic = await db.$transaction(async (transaction) => {
      const created = await transaction.topic.create({
        data: {
          courseId,
          chapter,
          title,
          order,
          content,
          gistSummary,
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          status: status as ContentStatus,
          isFreePreview: input.isFreePreview === true,
          verifiedBy,
          verifiedAt: verifiedBy ? new Date() : null,
        },
      });
      await transaction.topicVersion.create({
        data: { topicId: created.id, version: 1, content, changedBy: admin.email },
      });
      return created;
    });
    await logAdminAction(admin.email, 'TOPIC_CREATED', topic.id, {
      courseId,
      title: topic.title,
      status: topic.status,
    });
    return NextResponse.json({ topic }, { status: 201 });
  } catch (error) {
    console.error('Admin topic creation failed:', error);
    return NextResponse.json({ error: 'Could not create the topic.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(input)) return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });

  // Allow reassigning an existing course to a specific School, Department, and Level
  if (input.type === 'COURSE') {
    const courseId = typeof input.courseId === 'string' ? input.courseId.trim() : '';
    if (!courseId) return NextResponse.json({ error: 'Provide a course ID.' }, { status: 400 });

    const isNational = typeof input.isNational === 'boolean' ? input.isNational : true;
    const rawSchoolId = typeof input.schoolId === 'string' && input.schoolId.trim() ? input.schoolId.trim() : null;
    const level = input.level;
    const department = optionalString(input.department ?? '', 120) ?? '';
    const description =
      'description' in input ? optionalString(input.description ?? '', 2000) : undefined;
    const specialInstructions =
      'specialInstructions' in input ? optionalString(input.specialInstructions ?? '', 5000) : undefined;

    if (typeof level !== 'undefined' && !LEVELS.includes(level as AcademicLevel)) {
      return NextResponse.json({ error: 'Choose a valid academic level.' }, { status: 400 });
    }

    try {
      if (!isNational && rawSchoolId) {
        const schoolExists = await db.school.findUnique({
          where: { id: rawSchoolId },
          select: { id: true },
        });
        if (!schoolExists) {
          return NextResponse.json(
            { error: 'Selected school was not found. Refresh the page and choose a school again.' },
            { status: 400 }
          );
        }
      }

      const caps = await getSchemaCapabilities();
      const baseCourseData: Prisma.CourseUpdateInput = {
        isNational,
        school: isNational || !rawSchoolId ? { disconnect: true } : { connect: { id: rawSchoolId } },
      };
      if (typeof level !== 'undefined') baseCourseData.level = level as AcademicLevel;
      if (typeof description === 'string') baseCourseData.description = description;
      if (typeof specialInstructions === 'string') baseCourseData.specialInstructions = specialInstructions;

      const courseUpdateSelect = {
        id: true,
        code: true,
        title: true,
        description: true,
        level: true,
        subjectType: true,
        isNational: true,
        schoolId: true,
        specialInstructions: true,
        createdAt: true,
        updatedAt: true,
        school: { select: { id: true, shortName: true, fullName: true } },
      } as const;

      let updated;
      try {
        updated = await db.course.update({
          where: { id: courseId },
          data: {
            ...baseCourseData,
            ...(caps.hasCourseDepartmentColumn ? { department } : {}),
          },
          select: courseUpdateSelect,
        });
      } catch (updateError) {
        if (!isMissingSchemaError(updateError)) throw updateError;
        invalidateSchemaCapabilitiesCache();
        updated = await db.course.update({
          where: { id: courseId },
          data: baseCourseData,
          select: courseUpdateSelect,
        });
      }
      await db.systemSetting
        .upsert({
          where: { key: `course_meta:${courseId}` },
          update: { value: { department } },
          create: { key: `course_meta:${courseId}`, value: { department } },
        })
        .catch((metaError) => {
          console.warn('Non-fatal course_meta upsert failed on update:', metaError);
        });
      await logAdminAction(admin.email, 'COURSE_UPDATED', courseId, {
        isNational,
        schoolId: updated.schoolId,
        department,
        level: updated.level,
      }).catch((logError) => {
        console.warn('Non-fatal admin log failed on course update:', logError);
      });
      return NextResponse.json({
        course: {
          ...updated,
          school: updated.school
            ? { id: updated.school.id, shortName: updated.school.shortName, name: updated.school.fullName }
            : null,
          department,
        },
      });
    } catch (error) {
      console.error('Admin course update failed:', error);
      const mapped = mapAdminCourseError(error, 'Could not update course assignment.');
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
  }

  const topicId = typeof input.topicId === 'string' ? input.topicId.trim() : '';
  if (!topicId) return NextResponse.json({ error: 'Provide a topic ID.' }, { status: 400 });

  const data: Prisma.TopicUpdateInput = {};
  const changedFields: string[] = [];
  if ('title' in input) {
    const title = optionalString(input.title, 200);
    if (!title) return NextResponse.json({ error: 'Topic title is required and must be 200 characters or fewer.' }, { status: 400 });
    data.title = title;
    changedFields.push('title');
  }
  if ('chapter' in input) {
    const chapter = optionalString(input.chapter, 200);
    if (!chapter) return NextResponse.json({ error: 'Chapter is required and must be 200 characters or fewer.' }, { status: 400 });
    data.chapter = chapter;
    changedFields.push('chapter');
  }
  if ('order' in input) {
    if (typeof input.order !== 'number' || !Number.isInteger(input.order) || input.order < 0) {
      return NextResponse.json({ error: 'Order must be a non-negative integer.' }, { status: 400 });
    }
    data.order = input.order;
    changedFields.push('order');
  }
  if ('content' in input) {
    if (typeof input.content !== 'string' || Buffer.byteLength(input.content, 'utf8') > 500_000) {
      return NextResponse.json({ error: 'Content must be text no longer than 500 KB.' }, { status: 400 });
    }
    data.content = input.content;
    data.sizeBytes = Buffer.byteLength(input.content, 'utf8');
    changedFields.push('content');
  }
  if ('gistSummary' in input) {
    if (input.gistSummary !== null && (typeof input.gistSummary !== 'string' || input.gistSummary.length > 10_000)) {
      return NextResponse.json({ error: 'Gist summary must be text no longer than 10 KB.' }, { status: 400 });
    }
    data.gistSummary = input.gistSummary as string | null;
    changedFields.push('gistSummary');
  }
  if ('isFreePreview' in input) {
    if (typeof input.isFreePreview !== 'boolean') {
      return NextResponse.json({ error: 'isFreePreview must be true or false.' }, { status: 400 });
    }
    data.isFreePreview = input.isFreePreview;
    changedFields.push('isFreePreview');
  }
  if ('status' in input) {
    if (!CONTENT_STATUSES.includes(input.status as ContentStatus)) {
      return NextResponse.json({ error: 'Choose a valid topic status.' }, { status: 400 });
    }
    data.status = input.status as ContentStatus;
    changedFields.push('status');
  }
  if ('verifiedBy' in input) {
    if (input.verifiedBy !== null && typeof input.verifiedBy !== 'string') {
      return NextResponse.json({ error: 'verifiedBy must be text or null.' }, { status: 400 });
    }
    const verifiedBy = typeof input.verifiedBy === 'string' ? input.verifiedBy.trim().slice(0, 120) : '';
    data.verifiedBy = verifiedBy || null;
    data.verifiedAt = verifiedBy ? new Date() : null;
    changedFields.push('verifiedBy');
  }
  if (changedFields.length === 0) {
    return NextResponse.json({ error: 'No topic fields were provided to update.' }, { status: 400 });
  }

  try {
    const topic = await db.$transaction(async (transaction) => {
      const existing = await transaction.topic.findUnique({ where: { id: topicId } });
      if (!existing) return null;
      const contentChanged = typeof input.content === 'string' && input.content !== existing.content;
      if (contentChanged) data.version = { increment: 1 };
      const updated = await transaction.topic.update({ where: { id: topicId }, data });
      if (contentChanged) {
        await transaction.topicVersion.create({
          data: {
            topicId,
            version: updated.version,
            content: updated.content,
            changedBy: admin.email,
          },
        });
      }
      return updated;
    });
    if (!topic) return NextResponse.json({ error: 'Topic not found.' }, { status: 404 });

    await logAdminAction(admin.email, 'TOPIC_UPDATED', topic.id, {
      changedFields,
      status: topic.status,
      version: topic.version,
    });
    return NextResponse.json({ topic });
  } catch (error) {
    console.error('Admin topic update failed:', error);
    return NextResponse.json({ error: 'Could not update the topic.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  let input: unknown = null;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!isRecord(input)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  try {
    if (input.mode === 'DELETE_ALL_COURSES') {
      const summary = await db.$transaction(async (transaction) => {
        const deletedScores = await transaction.quizScore.deleteMany({});
        const deletedReports = await transaction.mistakeReport.deleteMany({});
        const deletedVersions = await transaction.topicVersion.deleteMany({});
        const deletedYardTopicNotes = await transaction.yardMessage.deleteMany({
          where: { topicId: { not: null } },
        });
        const deletedTopics = await transaction.topic.deleteMany({});
        const deletedCourses = await transaction.course.deleteMany({});
        await transaction.systemSetting.deleteMany({
          where: {
            OR: [
              { key: { startsWith: 'course_meta:' } },
              { key: { startsWith: 'confusion:' } },
            ],
          },
        });
        return {
          coursesDeleted: deletedCourses.count,
          topicsDeleted: deletedTopics.count,
          versionsDeleted: deletedVersions.count,
          scoresDeleted: deletedScores.count,
          reportsDeleted: deletedReports.count,
          yardCommentsDeleted: deletedYardTopicNotes.count,
        };
      });

      await logAdminAction(admin.email, 'ALL_COURSES_DELETED', undefined, summary);
      return NextResponse.json({
        ok: true,
        ...summary,
        summary: `Deleted ${summary.coursesDeleted} course${summary.coursesDeleted === 1 ? '' : 's'} and ${summary.topicsDeleted} topic${summary.topicsDeleted === 1 ? '' : 's'}.`,
      });
    }

    const courseId = typeof input.courseId === 'string' ? input.courseId.trim() : '';
    const chapter = typeof input.chapter === 'string' ? input.chapter.trim() : '';

    // Delete a single chapter (all topics under that chapter inside a course)
    if (courseId && chapter) {
      const existingTopics = await db.topic.findMany({
        where: { courseId, chapter },
        select: { id: true },
      });
      if (existingTopics.length === 0) {
        return NextResponse.json({ error: 'No topics found in that chapter.' }, { status: 404 });
      }
      const topicIds = existingTopics.map((t) => t.id);
      await db.$transaction(async (transaction) => {
        await transaction.quizScore.deleteMany({ where: { topicId: { in: topicIds } } });
        await transaction.mistakeReport.deleteMany({ where: { topicId: { in: topicIds } } });
        await transaction.topicVersion.deleteMany({ where: { topicId: { in: topicIds } } });
        await transaction.yardMessage.deleteMany({ where: { topicId: { in: topicIds } } });
        await transaction.topic.deleteMany({ where: { id: { in: topicIds } } });
        await transaction.systemSetting.deleteMany({
          where: { key: { in: topicIds.map((id) => `confusion:${id}`) } },
        });
      });

      await logAdminAction(admin.email, 'CHAPTER_DELETED', courseId, {
        chapter,
        topicsDeleted: topicIds.length,
      }).catch((logError) => {
        console.warn('Non-fatal admin log failed on chapter delete:', logError);
      });
      return NextResponse.json({
        ok: true,
        chapter,
        topicsDeleted: topicIds.length,
        topicIds,
      });
    }

    if (courseId) {
      const existing = await db.course.findUnique({
        where: { id: courseId },
        select: { id: true, code: true, title: true, topics: { select: { id: true } } },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
      }
      const topicIds = existing.topics.map((t) => t.id);
      await db.$transaction(async (transaction) => {
        if (topicIds.length > 0) {
          await transaction.quizScore.deleteMany({ where: { topicId: { in: topicIds } } });
          await transaction.mistakeReport.deleteMany({ where: { topicId: { in: topicIds } } });
          await transaction.topicVersion.deleteMany({ where: { topicId: { in: topicIds } } });
          await transaction.yardMessage.deleteMany({ where: { topicId: { in: topicIds } } });
          await transaction.topic.deleteMany({ where: { courseId } });
          await transaction.systemSetting.deleteMany({
            where: { key: { in: topicIds.map((id) => `confusion:${id}`) } },
          });
        }
        await transaction.course.delete({ where: { id: courseId } });
        await transaction.systemSetting.deleteMany({
          where: { key: `course_meta:${courseId}` },
        });
      });

      await logAdminAction(admin.email, 'COURSE_DELETED', courseId, {
        code: existing.code,
        topicsDeleted: topicIds.length,
      }).catch((logError) => {
        console.warn('Non-fatal admin log failed on course delete:', logError);
      });
      return NextResponse.json({ ok: true, coursesDeleted: 1, topicsDeleted: topicIds.length });
    }

    const topicId = typeof input.topicId === 'string' ? input.topicId.trim() : '';
    if (topicId) {
      const existing = await db.topic.findUnique({
        where: { id: topicId },
        select: { id: true, title: true, courseId: true },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Topic not found.' }, { status: 404 });
      }
      await db.$transaction(async (transaction) => {
        await transaction.quizScore.deleteMany({ where: { topicId } });
        await transaction.mistakeReport.deleteMany({ where: { topicId } });
        await transaction.topicVersion.deleteMany({ where: { topicId } });
        await transaction.yardMessage.deleteMany({ where: { topicId } });
        await transaction.topic.delete({ where: { id: topicId } });
        await transaction.systemSetting.deleteMany({ where: { key: `confusion:${topicId}` } });
      });

      await logAdminAction(admin.email, 'TOPIC_DELETED', topicId, {
        title: existing.title,
        courseId: existing.courseId,
      }).catch((logError) => {
        console.warn('Non-fatal admin log failed on topic delete:', logError);
      });
      return NextResponse.json({ ok: true, topicsDeleted: 1 });
    }

    return NextResponse.json({ error: 'Specify mode, courseId, chapter, or topicId to delete.' }, { status: 400 });
  } catch (error) {
    console.error('Admin content deletion failed:', error);
    const mapped = mapAdminCourseError(error, 'Could not delete course content.');
    return NextResponse.json({ error: mapped.error }, { status: mapped.status });
  }
}
