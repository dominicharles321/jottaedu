import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  buildDepartmentList,
  DEPARTMENTS_SETTING_KEY,
  resolveCuratedDepartment,
} from '@/lib/departments';
import { getSchemaCapabilities, invalidateSchemaCapabilitiesCache } from '@/lib/schemaReady';
import { isMissingSchemaError, sanitizePlainText } from '@/lib/security';

const ACADEMIC_LEVELS = ['L100', 'L200', 'L300', 'L400'] as const;
const NICKNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return true;
    if (error.code === 'P2010' && String((error.meta as { code?: unknown } | undefined)?.code ?? '') === '23505') {
      return true;
    }
  }
  const msg = error instanceof Error ? error.message : '';
  return msg.includes('23505') || msg.toLowerCase().includes('unique constraint');
}

function isForeignKeyUserError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2003') return true;
    if (error.code === 'P2010' && String((error.meta as { code?: unknown } | undefined)?.code ?? '') === '23503') {
      return true;
    }
  }
  return false;
}

async function createProfileBaseColumns(params: {
  userId: string;
  schoolId: string;
  department: string;
  level: (typeof ACADEMIC_LEVELS)[number];
  nickname: string;
  nicknameLower: string;
}): Promise<{ id: string; nickname: string }> {
  const id = randomUUID();
  const now = new Date();
  await db.$executeRaw`
    INSERT INTO "Profile" (
      "id",
      "userId",
      "schoolId",
      "department",
      "level",
      "nickname",
      "nicknameLower",
      "createdAt",
      "updatedAt"
    ) VALUES (
      ${id},
      ${params.userId},
      ${params.schoolId},
      ${params.department},
      CAST(${params.level} AS "AcademicLevel"),
      ${params.nickname},
      ${params.nicknameLower},
      ${now},
      ${now}
    )
  `;
  return { id, nickname: params.nickname };
}

export async function GET(request: Request) {
  try {
    const nickname = new URL(request.url).searchParams.get('nickname')?.trim() ?? '';
    if (!NICKNAME_PATTERN.test(nickname)) return NextResponse.json({ available: false });

    const profile = await db.profile.findUnique({
      where: { nicknameLower: nickname.toLowerCase() },
      select: { id: true },
    });
    return NextResponse.json({ available: !profile });
  } catch (error) {
    console.error('Onboarding nickname check failed:', error);
    return NextResponse.json({ available: false, error: 'Could not check nickname.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sign in to complete your profile.' }, { status: 401 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const body = input as Record<string, unknown>;
  const schoolId = typeof body.schoolId === 'string' ? body.schoolId.trim() : '';
  const rawDepartment = typeof body.department === 'string' ? sanitizePlainText(body.department, 80) : '';
  const level = typeof body.level === 'string' ? body.level : '';
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';
  const rawReferralCode = typeof body.referralCode === 'string' ? body.referralCode.trim().toLowerCase() : '';

  if (!schoolId) return NextResponse.json({ error: 'Choose your school.' }, { status: 400 });
  if (rawDepartment.length < 2 || rawDepartment.length > 80) {
    return NextResponse.json({ error: 'Choose a valid department from the list.' }, { status: 400 });
  }
  if (!ACADEMIC_LEVELS.some((value) => value === level)) {
    return NextResponse.json({ error: 'Choose a valid academic level.' }, { status: 400 });
  }
  if (!NICKNAME_PATTERN.test(nickname)) {
    return NextResponse.json(
      { error: 'Nickname must be 3–20 characters using only letters, numbers, and underscores.' },
      { status: 400 }
    );
  }

  try {
    const [school, profileForNickname, userProfile, caps, deptSetting, inviterProfile] =
      await Promise.all([
        db.school.findFirst({ where: { id: schoolId, isActive: true }, select: { id: true } }),
        db.profile.findUnique({
          where: { nicknameLower: nickname.toLowerCase() },
          select: { id: true },
        }),
        db.profile.findUnique({
          where: { userId: session.user.id },
          select: { id: true },
        }),
        getSchemaCapabilities(),
        db.systemSetting.findUnique({ where: { key: DEPARTMENTS_SETTING_KEY } }).catch(() => null),
        NICKNAME_PATTERN.test(rawReferralCode) && rawReferralCode !== nickname.toLowerCase()
          ? db.profile
              .findUnique({
                where: { nicknameLower: rawReferralCode },
                select: { userId: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

    const curatedDepartments = buildDepartmentList(deptSetting?.value);
    const canonicalDepartment = resolveCuratedDepartment(rawDepartment, curatedDepartments);
    if (!canonicalDepartment) {
      return NextResponse.json(
        { error: 'Select your department from the curated dropdown list.' },
        { status: 400 }
      );
    }

    if (!school) return NextResponse.json({ error: 'Choose an active school.' }, { status: 400 });
    if (profileForNickname) {
      return NextResponse.json({ error: 'That nickname is already taken. Choose another.' }, { status: 409 });
    }
    if (userProfile) {
      return NextResponse.json({ error: 'Your student profile is already set up.' }, { status: 409 });
    }

    const levelValue = level as (typeof ACADEMIC_LEVELS)[number];
    const nicknameLower = nickname.toLowerCase();

    let profile: { id: string; nickname: string };
    if (!caps.hasProfileExtendedColumns) {
      profile = await createProfileBaseColumns({
        userId: session.user.id,
        schoolId,
        department: canonicalDepartment,
        level: levelValue,
        nickname,
        nicknameLower,
      });
    } else {
      try {
        profile = await db.profile.create({
          data: {
            userId: session.user.id,
            schoolId,
            department: canonicalDepartment,
            level: levelValue,
            nickname,
            nicknameLower,
          },
          select: { id: true, nickname: true },
        });
      } catch (createError) {
        if (!isMissingSchemaError(createError)) throw createError;
        invalidateSchemaCapabilitiesCache();
        profile = await createProfileBaseColumns({
          userId: session.user.id,
          schoolId,
          department: canonicalDepartment,
          level: levelValue,
          nickname,
          nicknameLower,
        });
      }
    }

    // Record valid referral without blocking onboarding if already referred or DB constrained
    if (inviterProfile && inviterProfile.userId !== session.user.id) {
      await db.referral
        .create({
          data: {
            inviterId: inviterProfile.userId,
            friendId: session.user.id,
          },
        })
        .catch(() => null);
    }

    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const taken = await db.profile
        .findUnique({
          where: { nicknameLower: nickname.toLowerCase() },
          select: { id: true },
        })
        .catch(() => null);
      return NextResponse.json(
        {
          error: taken
            ? 'That nickname is already taken. Choose another.'
            : 'Your student profile is already set up.',
        },
        { status: 409 }
      );
    }
    if (isForeignKeyUserError(error)) {
      return NextResponse.json(
        { error: 'Your sign-in session expired. Please sign out and sign in again.' },
        { status: 401 }
      );
    }
    console.error('Onboarding profile creation failed:', error);
    return NextResponse.json({ error: 'Could not save your student profile. Please try again.' }, { status: 500 });
  }
}
