import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { readAvatarUrl } from '@/lib/profileAvatar';
import { getSchemaCapabilities } from '@/lib/schemaReady';
import {
  checkAndRecordRateLimit,
  hasDisallowedLinkOrPhone,
  sanitizePlainText,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to view your profile.' }, { status: 401 });
  }

  try {
    const caps = await getSchemaCapabilities();

    if (!caps.hasProfileExtendedColumns) {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          profile: {
            select: {
              nickname: true,
              department: true,
              level: true,
              schoolId: true,
              school: { select: { shortName: true, fullName: true } },
              isFoundingMember: true,
              streakDays: true,
              carryoverShield: true,
              totalPoints: true,
            },
          },
        },
      });
      if (!user?.profile) {
        return NextResponse.json({ error: 'Complete your student profile first.' }, { status: 404 });
      }
      return NextResponse.json({
        profile: {
          nickname: user.profile.nickname,
          bio: '',
          avatarUrl: await readAvatarUrl(userId),
          department: user.profile.department,
          level: user.profile.level,
          schoolId: user.profile.schoolId,
          schoolShort: user.profile.school.shortName,
          schoolFullName: user.profile.school.fullName,
          schoolLocked: true,
          levelLocked: true,
          isFoundingMember: user.profile.isFoundingMember,
          streakDays: user.profile.streakDays,
          carryoverShield: user.profile.carryoverShield,
          totalPoints: user.profile.totalPoints,
          levelChangesRemaining: 0,
          lastSeenAt: null,
          isAdmin: await resolveIsAdminEmail(user.email),
        },
      });
    }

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
        select: { id: true },
      })
      .catch(() => {});

    return NextResponse.json({
      profile: {
        nickname: user.profile.nickname,
        bio: user.profile.bio ?? '',
        avatarUrl: await readAvatarUrl(userId),
        department: user.profile.department,
        level: user.profile.level,
        schoolId: user.profile.schoolId,
        schoolShort: user.profile.school.shortName,
        schoolFullName: user.profile.school.fullName,
        schoolLocked: true,
        levelLocked: true,
        isFoundingMember: user.profile.isFoundingMember,
        streakDays: user.profile.streakDays,
        carryoverShield: user.profile.carryoverShield,
        totalPoints: user.profile.totalPoints,
        levelChangesRemaining: 0,
        lastSeenAt: now.toISOString(),
        isAdmin: await resolveIsAdminEmail(user.email),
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
    const caps = await getSchemaCapabilities();
    const existing = await db.profile.findUnique({
      where: { userId },
      select: {
        id: true,
        nickname: true,
        department: true,
        level: true,
        schoolId: true,
        isFoundingMember: true,
        streakDays: true,
        carryoverShield: true,
        totalPoints: true,
        school: { select: { shortName: true, fullName: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Complete your student profile first.' }, { status: 404 });
    }

    // Explicitly block any attempt to change school after sign-up
    if ('schoolId' in input && input.schoolId !== existing.schoolId) {
      return NextResponse.json(
        { error: 'Your university is permanently locked after sign-up and cannot be changed.' },
        { status: 403 }
      );
    }

    // Explicitly block any attempt to change academic level after sign-up
    if ('level' in input && input.level !== existing.level) {
      return NextResponse.json(
        { error: 'Your academic level is permanently locked after sign-up and cannot be changed.' },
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

    let cleanBio = '';
    if ('bio' in input) {
      if (typeof input.bio !== 'string') {
        return NextResponse.json({ error: 'Bio must be text.' }, { status: 400 });
      }
      cleanBio = sanitizePlainText(input.bio, 160);
      if (hasDisallowedLinkOrPhone(cleanBio)) {
        return NextResponse.json(
          { error: 'Links and phone numbers are not allowed in your bio.' },
          { status: 400 }
        );
      }
    }

    if (!caps.hasProfileExtendedColumns) {
      return NextResponse.json({
        profile: {
          nickname: existing.nickname,
          bio: cleanBio,
          avatarUrl: await readAvatarUrl(userId),
          department: existing.department,
          level: existing.level,
          schoolId: existing.schoolId,
          schoolShort: existing.school.shortName,
          schoolFullName: existing.school.fullName,
          schoolLocked: true,
          levelLocked: true,
          isFoundingMember: existing.isFoundingMember,
          streakDays: existing.streakDays,
          carryoverShield: existing.carryoverShield,
          totalPoints: existing.totalPoints,
          levelChangesRemaining: 0,
          isAdmin: await resolveIsAdminEmail(session?.user?.email),
        },
        note: 'Bio editing will be persisted once the latest database migration is applied.',
      });
    }

    const updated = await db.profile.update({
      where: { userId },
      data: {
        lastSeenAt: new Date(),
        ...('bio' in input ? { bio: cleanBio } : {}),
      },
      select: {
        nickname: true,
        bio: true,
        department: true,
        level: true,
        schoolId: true,
        isFoundingMember: true,
        streakDays: true,
        carryoverShield: true,
        totalPoints: true,
        school: { select: { shortName: true, fullName: true } },
      },
    });

    return NextResponse.json({
      profile: {
        nickname: updated.nickname,
        bio: updated.bio ?? '',
        avatarUrl: await readAvatarUrl(userId),
        department: updated.department,
        level: updated.level,
        schoolId: updated.schoolId,
        schoolShort: updated.school.shortName,
        schoolFullName: updated.school.fullName,
        schoolLocked: true,
        levelLocked: true,
        isFoundingMember: updated.isFoundingMember,
        streakDays: updated.streakDays,
        carryoverShield: updated.carryoverShield,
        totalPoints: updated.totalPoints,
        levelChangesRemaining: 0,
        isAdmin: await resolveIsAdminEmail(session?.user?.email),
      },
    });
  } catch (error) {
    console.error('Profile PATCH error:', error);
    return NextResponse.json({ error: 'Could not update profile.' }, { status: 500 });
  }
}
