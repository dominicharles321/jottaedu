import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import {
  listBadgeApplications,
  updateBadgeApplicationDecision,
} from '@/lib/badgeApplicationsServer';
import {
  buildRoleSourceLabel,
  getAssignmentRoles,
  normalizeAssignableRoles,
} from '@/lib/roles';
import {
  readCampusRoleMap,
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
    const applications = await listBadgeApplications();
    return NextResponse.json({
      applications,
      counts: {
        pending: applications.filter((a) => a.status === 'PENDING').length,
        approved: applications.filter((a) => a.status === 'APPROVED').length,
        rejected: applications.filter((a) => a.status === 'REJECTED').length,
        total: applications.length,
      },
    });
  } catch (error) {
    console.error('Admin badge applications GET error:', error);
    return NextResponse.json({ error: 'Could not load badge applications.' }, { status: 500 });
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
  const decision = input.decision === 'APPROVE' || input.decision === 'REJECT' ? input.decision : null;
  const adminNote =
    typeof input.adminNote === 'string' && input.adminNote.trim()
      ? sanitizePlainText(input.adminNote, 240)
      : null;

  if (!id || !decision) {
    return NextResponse.json({ error: 'Provide a valid application ID and decision.' }, { status: 400 });
  }

  try {
    const all = await listBadgeApplications();
    const target = all.find((item) => item.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Badge application not found.' }, { status: 404 });
    }

    if (decision === 'APPROVE') {
      const roleMap = await readCampusRoleMap();
      const existing = roleMap.get(target.userId);
      const mergedRoles = normalizeAssignableRoles([
        ...(existing ? getAssignmentRoles(existing) : []),
        ...target.roles,
      ]);

      const assignment = {
        userId: target.userId,
        nickname: target.nickname,
        role: mergedRoles[0],
        roles: mergedRoles,
        schoolShort: target.schoolShort,
        department: target.department || existing?.department || '',
        level: target.level || existing?.level || '',
        label: buildRoleSourceLabel({
          role: mergedRoles[0],
          roles: mergedRoles,
          schoolShort: target.schoolShort,
          department: target.department || existing?.department || '',
          level: target.level || existing?.level || '',
        }),
        assignedBy: admin.email,
        assignedAt: new Date().toISOString(),
      };

      const assignments = await upsertCampusRoleAssignment(assignment);
      const application = await updateBadgeApplicationDecision({
        id,
        status: 'APPROVED',
        reviewedBy: admin.email,
        adminNote,
      });

      await logAdminAction(admin.email, 'BADGE_APPLICATION_APPROVED', target.userId, {
        applicationId: id,
        nickname: target.nickname,
        roles: mergedRoles,
      });

      return NextResponse.json({ ok: true, application, assignment, assignments });
    }

    const application = await updateBadgeApplicationDecision({
      id,
      status: 'REJECTED',
      reviewedBy: admin.email,
      adminNote,
    });

    await logAdminAction(admin.email, 'BADGE_APPLICATION_REJECTED', target.userId, {
      applicationId: id,
      nickname: target.nickname,
      adminNote,
    });

    return NextResponse.json({ ok: true, application });
  } catch (error) {
    console.error('Admin badge applications PATCH error:', error);
    return NextResponse.json({ error: 'Could not update badge application.' }, { status: 500 });
  }
}
