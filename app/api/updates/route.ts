import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { isMissingSchemaError, sanitizePlainText } from '@/lib/security';
import { getSchemaCapabilities } from '@/lib/schemaReady';
import { awaitNotificationSafely, notifyPinnedAcademicNotice } from '@/lib/notify';
import {
  evaluateCampusUpdatePermission,
  getAssignmentRoles,
  inferBadgeRoleFromNoticeSource,
} from '@/lib/roles';
import { readCampusRoleMap } from '@/lib/rolesServer';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = ['EXAM', 'DEADLINE', 'CAMPUS', 'LIBRARY'] as const;
type UpdateCategoryCode = (typeof VALID_CATEGORIES)[number];

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const viewerId = session?.user?.id ?? null;
  const schoolParam = new URL(request.url).searchParams.get('school')?.trim().toUpperCase() ?? '';
  const includeAll = new URL(request.url).searchParams.get('all') === '1';

  try {
    const caps = await getSchemaCapabilities();
    if (!caps.hasCampusUpdateTable) {
      return NextResponse.json({ updates: [], dbReady: false });
    }
    const whereClause =
      includeAll || !schoolParam
        ? { isPublished: true }
        : {
            isPublished: true,
            OR: [{ schoolShort: schoolParam }, { schoolShort: 'ALL' }],
          };

    const rows = await db.campusUpdate.findMany({
      where: whereClause,
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      take: 40,
    });

    const updates = rows.map((row) => {
      const likedBy = Array.isArray(row.likedBy) ? row.likedBy : [];
      const bookmarkedBy = Array.isArray(row.bookmarkedBy) ? row.bookmarkedBy : [];
      return {
        id: row.id,
        schoolShort: row.schoolShort,
        source: row.source,
        badgeRole: inferBadgeRoleFromNoticeSource(row.source),
        category: row.category,
        title: row.title,
        summary: row.summary,
        isPinned: row.isPinned,
        likes: row.likes,
        hasLiked: Boolean(viewerId && likedBy.includes(viewerId)),
        hasBookmarked: Boolean(viewerId && bookmarkedBy.includes(viewerId)),
        createdAt: row.createdAt,
      };
    });

    return NextResponse.json({ updates, dbReady: true });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ updates: [], dbReady: false });
    }
    console.error('Campus updates GET error:', error);
    return NextResponse.json({ error: 'Could not load campus updates.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id ?? null;
  const userEmail = session?.user?.email?.trim().toLowerCase() ?? null;
  if (!userId || !userEmail) {
    return NextResponse.json(
      { error: 'Sign in to publish a campus update.' },
      { status: 401 }
    );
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
  const requestedSchool =
    typeof input.schoolShort === 'string' ? input.schoolShort.trim().toUpperCase() : '';
  const requestedSource =
    typeof input.source === 'string' ? sanitizePlainText(input.source, 48) : 'Academic Notice';
  const category =
    typeof input.category === 'string' ? input.category.trim().toUpperCase() : 'CAMPUS';
  const title = typeof input.title === 'string' ? sanitizePlainText(input.title, 120) : '';
  const summary = typeof input.summary === 'string' ? sanitizePlainText(input.summary, 420) : '';

  if (!VALID_CATEGORIES.some((item) => item === category)) {
    return NextResponse.json({ error: 'Choose a valid category.' }, { status: 400 });
  }

  const isAdmin = await resolveIsAdminEmail(userEmail);
  const roleMap = isAdmin ? null : await readCampusRoleMap();
  const assignment = roleMap?.get(userId) ?? null;

  const rawSchool = requestedSchool || assignment?.schoolShort || '';
  if (!rawSchool || rawSchool.length > 16 || !/^[A-Z0-9 ._-]+$/.test(rawSchool)) {
    return NextResponse.json({ error: 'Enter a valid school code or ALL.' }, { status: 400 });
  }

  const permission = evaluateCampusUpdatePermission({
    isAdmin,
    assignment,
    targetSchoolShort: rawSchool,
    category,
  });
  if (!permission.allowed) {
    return NextResponse.json({ error: permission.reason ?? 'Forbidden.' }, { status: 403 });
  }

  const effectiveSchool = permission.forcedSchoolShort ?? rawSchool;
  const effectiveSource = permission.forcedSource ?? (requestedSource || 'Jotta Official');
  const isPinned = isAdmin
    ? Boolean(input.isPinned)
    : Boolean(input.isPinned) &&
      getAssignmentRoles(assignment).includes('COURSE_REP') &&
      (category === 'EXAM' || category === 'DEADLINE');

  if (title.length < 4) {
    return NextResponse.json({ error: 'Headline must be at least 4 characters.' }, { status: 400 });
  }
  if (summary.length < 8) {
    return NextResponse.json({ error: 'Summary must be at least 8 characters.' }, { status: 400 });
  }

  try {
    let schoolId: string | null = null;
    if (effectiveSchool !== 'ALL') {
      const school = await db.school.findUnique({
        where: { shortName: effectiveSchool },
        select: { id: true },
      });
      if (!school) {
        return NextResponse.json(
          { error: `School "${effectiveSchool}" was not found.` },
          { status: 404 }
        );
      }
      schoolId = school.id;
    }

    if (isPinned) {
      await db.campusUpdate.updateMany({
        where: { schoolShort: effectiveSchool, isPinned: true },
        data: { isPinned: false },
      });
    }

    const created = await db.campusUpdate.create({
      data: {
        schoolId,
        schoolShort: effectiveSchool,
        source: effectiveSource,
        category: category as UpdateCategoryCode,
        title,
        summary,
        isPinned,
        isPublished: true,
        authorId: userId,
      },
    });

    if (isAdmin) {
      await logAdminAction(userEmail, 'CREATE_CAMPUS_UPDATE', created.id, {
        schoolShort: effectiveSchool,
        category,
        isPinned,
      });
    }

    if (isPinned && (category === 'EXAM' || category === 'DEADLINE')) {
      await awaitNotificationSafely(
        notifyPinnedAcademicNotice({
          schoolShort: effectiveSchool,
          category,
          title,
          summary,
        }),
        4000
      );
    }

    return NextResponse.json(
      {
        update: {
          ...created,
          badgeRole: inferBadgeRoleFromNoticeSource(created.source),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: 'Database migration required. Apply Phase 1 migration before publishing updates.' },
        { status: 503 }
      );
    }
    console.error('Campus update POST error:', error);
    return NextResponse.json({ error: 'Could not publish campus update.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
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
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  if (!id || id.length > 64) {
    return NextResponse.json({ error: 'Invalid update id.' }, { status: 400 });
  }

  try {
    const previous = await db.campusUpdate.findUnique({
      where: { id },
      select: { isPinned: true, schoolShort: true },
    });
    if (!previous) {
      return NextResponse.json({ error: 'Notice not found.' }, { status: 404 });
    }
    if (input.isPinned === true) {
      await db.campusUpdate.updateMany({
        where: {
          schoolShort: previous.schoolShort,
          isPinned: true,
          id: { not: id },
        },
        data: { isPinned: false },
      });
    }
    const updated = await db.campusUpdate.update({
      where: { id },
      data: {
        ...(typeof input.isPinned === 'boolean' ? { isPinned: input.isPinned } : {}),
        ...(typeof input.isPublished === 'boolean' ? { isPublished: input.isPublished } : {}),
      },
    });
    await logAdminAction(admin.email, 'UPDATE_CAMPUS_UPDATE', id, {
      isPinned: updated.isPinned,
      isPublished: updated.isPublished,
    });
    if (
      !previous?.isPinned &&
      updated.isPinned &&
      updated.isPublished &&
      (updated.category === 'EXAM' || updated.category === 'DEADLINE')
    ) {
      await awaitNotificationSafely(
        notifyPinnedAcademicNotice({
          schoolShort: updated.schoolShort,
          category: updated.category,
          title: updated.title,
          summary: updated.summary,
        }),
        4000
      );
    }
    return NextResponse.json({ update: updated });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration required.' }, { status: 503 });
    }
    console.error('Campus update PATCH error:', error);
    return NextResponse.json({ error: 'Could not update notice.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
  if (!id || id.length > 64) {
    return NextResponse.json({ error: 'Invalid update id.' }, { status: 400 });
  }

  try {
    await db.campusUpdate.delete({ where: { id } });
    await logAdminAction(admin.email, 'DELETE_CAMPUS_UPDATE', id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ error: 'Database migration required.' }, { status: 503 });
    }
    console.error('Campus update DELETE error:', error);
    return NextResponse.json({ error: 'Could not delete notice.' }, { status: 500 });
  }
}
