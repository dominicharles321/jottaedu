import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { readAvatarUrlMap } from '@/lib/profileAvatar';
import { checkAndRecordRateLimit, formatLevelLabel } from '@/lib/security';
import { readBlockRelations, readMonthlyDmQuota } from '@/lib/yard/chatState';
import {
  classifyDmScope,
  normalizeDept,
  sortPeopleByProximity,
  summarizeDmQuota,
} from '@/lib/yard/dmRules';
import { isUserOnline } from '@/lib/yard/presence';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in to find classmates on Jotta.' },
        { status: 401 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_people_search', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many searches. Wait a moment and try again.' },
        { status: 429 }
      );
    }

    const url = new URL(request.url);
    const rawQ = (url.searchParams.get('q') ?? '').trim().slice(0, 40);
    const cleanQ = rawQ.replace(/^@/, '').toLowerCase();
    const rawSchool = (url.searchParams.get('school') ?? '').trim().toUpperCase().slice(0, 16);
    const rawScope = (url.searchParams.get('scope') ?? '').trim().toLowerCase();

    const [viewerProfile, blockRelations, monthlyQuota] = await Promise.all([
      db.profile.findUnique({
        where: { userId },
        select: {
          schoolId: true,
          department: true,
          school: { select: { shortName: true } },
        },
      }),
      readBlockRelations(userId),
      readMonthlyDmQuota(userId),
    ]);

    const viewerDept = normalizeDept(viewerProfile?.department);
    const effectiveScope =
      rawScope === 'dept' || rawScope === 'school' || rawScope === 'other' || rawScope === 'all'
        ? rawScope
        : viewerDept && !cleanQ
          ? 'dept'
          : 'all';

    const excludedUserIds = [userId, ...Array.from(blockRelations.anyBlocked)];

    const scopeWhere: Record<string, unknown> = {};
    if (viewerProfile) {
      if (effectiveScope === 'dept' && viewerProfile.department.trim()) {
        scopeWhere.schoolId = viewerProfile.schoolId;
        scopeWhere.department = {
          equals: viewerProfile.department.trim(),
          mode: 'insensitive',
        };
      } else if (effectiveScope === 'school') {
        scopeWhere.schoolId = viewerProfile.schoolId;
      } else if (effectiveScope === 'other') {
        scopeWhere.schoolId = { not: viewerProfile.schoolId };
      }
    }

    const rows = await db.profile.findMany({
      where: {
        userId: { notIn: excludedUserIds },
        ...scopeWhere,
        ...(rawSchool && rawSchool !== 'ALL'
          ? { school: { shortName: rawSchool } }
          : {}),
        ...(cleanQ
          ? {
              OR: [
                { nicknameLower: { contains: cleanQ } },
                { department: { contains: cleanQ, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ isFoundingMember: 'desc' }, { createdAt: 'desc' }],
      take: 40,
      select: {
        id: true,
        userId: true,
        nickname: true,
        department: true,
        level: true,
        schoolId: true,
        isFoundingMember: true,
        lastSeenAt: true,
        school: {
          select: {
            shortName: true,
            fullName: true,
          },
        },
      },
    });

    const filteredRows =
      effectiveScope === 'school' && viewerDept
        ? rows.filter((r) => normalizeDept(r.department) !== viewerDept)
        : rows;

    const sorted = viewerProfile
      ? sortPeopleByProximity(filteredRows, viewerProfile)
      : filteredRows.map((row) => ({
          ...row,
          dmScope: 'inter_school' as const,
        }));

    const avatarMap = await readAvatarUrlMap(sorted.map((r) => r.userId));
    const nowMs = Date.now();

    return NextResponse.json({
      scope: effectiveScope,
      viewerSchoolShort: viewerProfile?.school.shortName ?? null,
      viewerDepartment: viewerProfile?.department ?? '',
      quota: summarizeDmQuota(monthlyQuota),
      people: sorted.slice(0, 30).map((row) => ({
        id: row.id,
        userId: row.userId,
        nickname: row.nickname,
        avatarUrl: avatarMap.get(row.userId) ?? null,
        department: row.department,
        level: formatLevelLabel(row.level),
        schoolShort: row.school.shortName,
        schoolName: row.school.fullName,
        isFoundingMember: row.isFoundingMember,
        online: isUserOnline(row.lastSeenAt, nowMs),
        lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
        dmScope: viewerProfile ? classifyDmScope(viewerProfile, row) : row.dmScope,
      })),
    });
  } catch (error) {
    console.error('Yard classmate search error:', error);
    return NextResponse.json(
      { error: 'Could not search classmates right now.' },
      { status: 500 }
    );
  }
}
