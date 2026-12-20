import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, isAuthorizedAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  ALLOWED_LEVELS,
  MAX_LEVEL_CHANGES_PER_MONTH,
  checkAndRecordRateLimit,
  computeLevelChangesRemaining,
  getCurrentMonthPeriodKey,
  hasDisallowedLinkOrPhone,
  sanitizePlainText,
  type AcademicLevelCode,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to view your profile.' }, { status: 401 });
  }

  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        profile: {
          select: {
            nickname: true,
            bio: true,
            department: true,
            level: true,
            schoolId: true,
            school: { select: { shortName: true, fullName: true } },
            isFoundingMember: true,
            streakDays: true,
            carryoverShield: true,
            totalPoints: true,
            lastLevelChangeAt: true,
            levelChangePeriodKey: true,
            levelChangeCount: true,
            lastSeenAt: true,
          },
        },
      },
    });

    if (!user?.profile) {
      return NextResponse.json({ error: 'Complete your student profile first.' }, { status: 404 });
    }

    const now = new Date();
    void db.profile
      .update({
        where: { userId },
        data: { lastSeenAt: now },
      })
      .catch(() => {});

    return NextResponse.json({
      profile: {
        nickname: user.profile.nickname,
        bio: user.profile.bio ?? '',
        department: user.profile.department,
        level: user.profile.level,
        schoolId: user.profile.schoolId,
        schoolShort: user.profile.school.shortName,
        schoolFullName: user.profile.school.fullName,
        schoolLocked: true,
        isFoundingMember: user.profile.isFoundingMember,
        streakDays: user.profile.streakDays,
        carryoverShield: user.profile.carryoverShield,
        totalPoints: user.profile.totalPoints,
        levelChangesRemaining: computeLevelChangesRemaining(
          user.profile.levelChangePeriodKey,
          user.profile.levelChangeCount,
          now
        ),
        maxLevelChangesPerMonth: MAX_LEVEL_CHANGES_PER_MONTH,
        lastLevelChangeAt: user.profile.lastLevelChangeAt,
        lastSeenAt: now.toISOString(),
        isAdmin: isAuthorizedAdminEmail(user.email),
      },
    });
  } catch (error) {
    console.error('Profile GET error:', error);
    return NextResponse.json({ error: 'Could not load profile.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to update your profile.' }, { status: 401 });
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

  try {
    const existing = await db.profile.findUnique({
      where: { userId },
      include: { school: { select: { shortName: true, fullName: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Complete your student profile first.' }, { status: 404 });
    }

    // Explicitly block any attempt to change school after sign-up
    if ('schoolId' in input && input.schoolId !== existing.schoolId) {
      return NextResponse.json(
        { error: 'Your university is locked after sign-up and cannot be changed.' },
        { status: 403 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'profile_update', 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many profile updates. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const patchData: Record<string, unknown> = {
      lastSeenAt: new Date(),
    };

    if ('bio' in input) {
      if (typeof input.bio !== 'string') {
        return NextResponse.json({ error: 'Bio must be text.' }, { status: 400 });
      }
      const cleanBio = sanitizePlainText(input.bio, 160);
      if (hasDisallowedLinkOrPhone(cleanBio)) {
        return NextResponse.json(
          { error: 'Links and phone numbers are not allowed in your bio.' },
          { status: 400 }
        );
      }
      patchData.bio = cleanBio;
    }

    if ('level' in input && input.level !== existing.level) {
      const requestedLevel = typeof input.level === 'string' ? input.level : '';
      if (!ALLOWED_LEVELS.some((lv) => lv === requestedLevel)) {
        return NextResponse.json({ error: 'Choose a valid academic level.' }, { status: 400 });
      }

      const now = new Date();
      const currentPeriod = getCurrentMonthPeriodKey(now);
      const isSamePeriod = existing.levelChangePeriodKey === currentPeriod;
      const usedCount = isSamePeriod ? existing.levelChangeCount : 0;

      if (usedCount >= MAX_LEVEL_CHANGES_PER_MONTH) {
        return NextResponse.json(
          {
            error: `You can only update your level ${MAX_LEVEL_CHANGES_PER_MONTH} times per month. Try again next month.`,
          },
          { status: 429 }
        );
      }

      patchData.level = requestedLevel as AcademicLevelCode;
      patchData.levelChangePeriodKey = currentPeriod;
      patchData.levelChangeCount = usedCount + 1;
      patchData.lastLevelChangeAt = now;
    }

    const updated = await db.profile.update({
      where: { userId },
      data: patchData,
      include: { school: { select: { shortName: true, fullName: true } } },
    });

    return NextResponse.json({
      profile: {
        nickname: updated.nickname,
        bio: updated.bio ?? '',
        department: updated.department,
        level: updated.level,
        schoolId: updated.schoolId,
        schoolShort: updated.school.shortName,
        schoolFullName: updated.school.fullName,
        schoolLocked: true,
        isFoundingMember: updated.isFoundingMember,
        streakDays: updated.streakDays,
        carryoverShield: updated.carryoverShield,
        totalPoints: updated.totalPoints,
        levelChangesRemaining: computeLevelChangesRemaining(
          updated.levelChangePeriodKey,
          updated.levelChangeCount
        ),
        maxLevelChangesPerMonth: MAX_LEVEL_CHANGES_PER_MONTH,
        lastLevelChangeAt: updated.lastLevelChangeAt,
        isAdmin: isAuthorizedAdminEmail(session?.user?.email),
      },
    });
  } catch (error) {
    console.error('Profile PATCH error:', error);
    return NextResponse.json({ error: 'Could not update profile.' }, { status: 500 });
  }
}
