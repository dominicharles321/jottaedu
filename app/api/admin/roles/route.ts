import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import {
  buildRoleSourceLabel,
  normalizeAssignableRole,
  normalizeAssignableRoles,
  type CampusRoleAssignment,
} from '@/lib/roles';
import {
  listCampusRoleAssignments,
  removeCampusRoleAssignment,
  upsertCampusRoleAssignment,
} from '@/lib/rolesServer';
import { sanitizePlainText } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const [assignments, schools] = await Promise.all([
      listCampusRoleAssignments(),
      db.school.findMany({
        orderBy: { shortName: 'asc' },
        select: { shortName: true, fullName: true },
      }),
    ]);

    return NextResponse.json({ assignments, schools });
  } catch (error) {
    console.error('Admin roles GET error:', error);
    return NextResponse.json({ error: 'Could not load roles and badges.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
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
  const rawNickname =
    typeof input.nickname === 'string' ? input.nickname.trim().replace(/^@+/, '') : '';
  const roles = normalizeAssignableRoles([
    ...(Array.isArray(input.roles) ? input.roles : []),
    ...(input.role ? [input.role] : []),
  ]);
  const rawSchool =
    typeof input.schoolShort === 'string' ? input.schoolShort.trim().toUpperCase() : '';
  const department =
    typeof input.department === 'string' ? sanitizePlainText(input.department, 48) : '';
  const level = typeof input.level === 'string' ? sanitizePlainText(input.level, 12) : '';
  const customLabel =
    typeof input.label === 'string' ? sanitizePlainText(input.label, 48) : '';

  if (!rawNickname || rawNickname.length > 40) {
    return NextResponse.json({ error: 'Enter a valid student @nickname.' }, { status: 400 });
  }
  if (roles.length === 0) {
    return NextResponse.json(
      { error: 'Select Course Rep, Campus Reporter, or both.' },
      { status: 400 }
    );
  }

  try {
    const profile = await db.profile.findFirst({
      where: {
        nickname: {
          equals: rawNickname,
          mode: 'insensitive',
        },
      },
      select: {
        userId: true,
        nickname: true,
        department: true,
        level: true,
        school: { select: { shortName: true } },
      },
    });

    if (!profile) {
      return NextResponse.json(
        { error: `No student found with handle @${rawNickname}.` },
        { status: 404 }
      );
    }

    let resolvedSchoolShort = profile.school.shortName;
    if (rawSchool) {
      const school = await db.school.findUnique({
        where: { shortName: rawSchool },
        select: { shortName: true },
      });
      if (!school) {
        return NextResponse.json(
          { error: `School "${rawSchool}" was not found.` },
          { status: 404 }
        );
      }
      resolvedSchoolShort = school.shortName;
    }

    const existingList = await listCampusRoleAssignments();
    const existing = existingList.find((item) => item.userId === profile.userId) ?? null;
    const mergedRoles = normalizeAssignableRoles([
      ...(existing?.roles ?? []),
      ...roles,
    ]);
    const hasCourseRep = mergedRoles.includes('COURSE_REP');
    const resolvedDepartment = hasCourseRep
      ? department || existing?.department || profile.department
      : department || existing?.department || '';
    const resolvedLevel = hasCourseRep
      ? level || existing?.level || profile.level.replace(/^L/, '') + 'L'
      : level || existing?.level || '';

    const entry: CampusRoleAssignment = {
      userId: profile.userId,
      nickname: profile.nickname,
      role: mergedRoles[0],
      roles: mergedRoles,
      schoolShort: resolvedSchoolShort,
      department: resolvedDepartment,
      level: resolvedLevel,
      label: buildRoleSourceLabel({
        role: mergedRoles[0],
        roles: mergedRoles,
        schoolShort: resolvedSchoolShort,
        department: resolvedDepartment,
        level: resolvedLevel,
        label: customLabel,
      }),
      assignedBy: admin.email,
      assignedAt: new Date().toISOString(),
    };

    const assignments = await upsertCampusRoleAssignment(entry);

    await logAdminAction(admin.email, 'ASSIGN_CAMPUS_ROLE', profile.userId, {
      nickname: profile.nickname,
      roles: mergedRoles,
      schoolShort: resolvedSchoolShort,
      department: resolvedDepartment,
      level: resolvedLevel,
    });

    return NextResponse.json({ assignment: entry, assignments }, { status: 201 });
  } catch (error) {
    console.error('Admin roles POST error:', error);
    return NextResponse.json({ error: 'Could not assign role badge.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const url = new URL(request.url);
  const userId = url.searchParams.get('userId')?.trim() ?? '';
  const roleParam = url.searchParams.get('role');
  const roleToRemove = roleParam ? normalizeAssignableRole(roleParam) : null;

  if (!userId || userId.length > 80) {
    return NextResponse.json({ error: 'Valid userId is required.' }, { status: 400 });
  }
  if (roleParam && !roleToRemove) {
    return NextResponse.json({ error: 'Invalid badge role.' }, { status: 400 });
  }

  try {
    const { removed, assignments } = await removeCampusRoleAssignment(userId, roleToRemove);
    if (!removed) {
      return NextResponse.json({ error: 'Role assignment not found.' }, { status: 404 });
    }

    await logAdminAction(admin.email, 'REVOKE_CAMPUS_ROLE', userId, {
      nickname: removed.nickname,
      roleRemoved: roleToRemove ?? 'ALL',
      schoolShort: removed.schoolShort,
    });

    return NextResponse.json({ removed, assignments });
  } catch (error) {
    console.error('Admin roles DELETE error:', error);
    return NextResponse.json({ error: 'Could not revoke role badge.' }, { status: 500 });
  }
}
