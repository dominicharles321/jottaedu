import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { validateBadgeApplicationInput } from '@/lib/badgeApplications';
import {
  createBadgeApplication,
  listBadgeApplications,
} from '@/lib/badgeApplicationsServer';
import { getAssignmentRoles } from '@/lib/roles';
import { readCampusRoleMap } from '@/lib/rolesServer';
import { checkAndRecordRateLimit, sanitizePlainText } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to check your badge status.' }, { status: 401 });
  }

  const all = await listBadgeApplications();
  const latest =
    all
      .filter((item) => item.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

  return NextResponse.json({ application: latest });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in with Google to apply for a badge.' }, { status: 401 });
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

  try {
    const rate = await checkAndRecordRateLimit(userId, 'badge_apply', 3, 86_400_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'You have reached the daily badge application limit.' },
        { status: 429 }
      );
    }

    const profile = await db.profile.findUnique({
      where: { userId },
      select: {
        nickname: true,
        department: true,
        level: true,
        school: { select: { shortName: true } },
      },
    });

    if (!profile) {
      return NextResponse.json(
        { error: 'Complete your student profile before applying for a badge.' },
        { status: 400 }
      );
    }

    const roleMap = await readCampusRoleMap();
    const existingAssignment = roleMap.get(userId);
    const existingAssignedRoles = existingAssignment
      ? getAssignmentRoles(existingAssignment)
      : [];

    const input = body as Record<string, unknown>;
    const sanitizedClassSize =
      typeof input.classSize === 'string' ? sanitizePlainText(input.classSize, 80) : '';
    const sanitizedProof =
      typeof input.proof === 'string' ? sanitizePlainText(input.proof, 400) : '';
    const sanitizedCoverage =
      typeof input.coverageFocus === 'string' ? sanitizePlainText(input.coverageFocus, 200) : '';

    const checked = validateBadgeApplicationInput({
      roles: input.roles ?? input.role,
      classSize: sanitizedClassSize,
      proof: sanitizedProof,
      coverageFocus: sanitizedCoverage,
      existingAssignedRoles,
    });

    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }

    const saved = await createBadgeApplication({
      userId,
      nickname: profile.nickname,
      schoolShort: profile.school?.shortName ?? 'ALL',
      department: profile.department,
      level: profile.level.replace(/^L/, '') + 'L',
      roles: checked.roles,
      classSize: checked.classSize,
      proof: checked.proof,
      coverageFocus: checked.coverageFocus,
    });

    if (saved.duplicate) {
      return NextResponse.json(
        {
          error: 'You already have a pending badge request awaiting review.',
          application: saved.existing,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ application: saved.application }, { status: 201 });
  } catch (error) {
    console.error('Badge application POST error:', error);
    return NextResponse.json({ error: 'Could not submit badge application.' }, { status: 500 });
  }
}
