import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkAndRecordRateLimit, formatLevelLabel } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Sign in to find classmates on Jotta.' },
        { status: 401 }
      );
    }

    const rate = await checkAndRecordRateLimit(session.user.id, 'yard_people_search', 30, 60_000);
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

    const rows = await db.profile.findMany({
      where: {
        userId: { not: session.user.id },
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
      take: 25,
      select: {
        id: true,
        userId: true,
        nickname: true,
        department: true,
        level: true,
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

    const onlineThreshold = Date.now() - 5 * 60_000;
    return NextResponse.json({
      people: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        nickname: row.nickname,
        department: row.department,
        level: formatLevelLabel(row.level),
        schoolShort: row.school.shortName,
        schoolName: row.school.fullName,
        isFoundingMember: row.isFoundingMember,
        online: Boolean(row.lastSeenAt && row.lastSeenAt.getTime() >= onlineThreshold),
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
