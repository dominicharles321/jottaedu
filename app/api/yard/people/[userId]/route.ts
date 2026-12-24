import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { readAvatarUrl } from '@/lib/profileAvatar';
import { checkAndRecordRateLimit, formatLevelLabel } from '@/lib/security';
import { classifyDmScope } from '@/lib/yard/dmRules';

export const dynamic = 'force-dynamic';

const ONLINE_WINDOW_MS = 5 * 60_000;

export async function GET(
  _req: Request,
  { params }: { params: { userId: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const viewerId = session?.user?.id;
    if (!viewerId) {
      return NextResponse.json({ error: 'Sign in to view student profiles.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(viewerId, 'yard_profile_view', 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many profile requests. Wait a moment.' }, { status: 429 });
    }

    const targetUserId = (params.userId ?? '').trim();
    if (!targetUserId || targetUserId.length > 64) {
      return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
    }

    const [profile, viewerProfile, avatarUrl, blockRow] = await Promise.all([
      db.profile.findUnique({
        where: { userId: targetUserId },
        select: {
          userId: true,
          nickname: true,
          bio: true,
          department: true,
          level: true,
          schoolId: true,
          isFoundingMember: true,
          streakDays: true,
          totalPoints: true,
          lastSeenAt: true,
          createdAt: true,
          school: {
            select: {
              shortName: true,
              fullName: true,
            },
          },
        },
      }),
      db.profile.findUnique({
        where: { userId: viewerId },
        select: { schoolId: true, department: true },
      }),
      readAvatarUrl(targetUserId),
      viewerId !== targetUserId
        ? db.userBlock.findFirst({
            where: {
              OR: [
                { blockerId: viewerId, blockedId: targetUserId },
                { blockerId: targetUserId, blockedId: viewerId },
              ],
            },
            select: { blockerId: true },
          })
        : Promise.resolve(null),
    ]);

    if (!profile) {
      return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
    }

    const online = Boolean(
      profile.lastSeenAt && profile.lastSeenAt.getTime() >= Date.now() - ONLINE_WINDOW_MS
    );
    const blockedByMe = Boolean(blockRow && blockRow.blockerId === viewerId);
    const blockedByPeer = Boolean(blockRow && blockRow.blockerId !== viewerId);

    return NextResponse.json({
      profile: {
        userId: profile.userId,
        nickname: profile.nickname,
        avatarUrl,
        bio: profile.bio || '',
        department: profile.department,
        level: formatLevelLabel(profile.level),
        schoolShort: profile.school.shortName,
        schoolName: profile.school.fullName,
        isFoundingMember: profile.isFoundingMember,
        streakDays: profile.streakDays,
        totalPoints: profile.totalPoints,
        online,
        lastSeenAt: profile.lastSeenAt?.toISOString() ?? null,
        joinedAt: profile.createdAt.toISOString(),
        blockedByMe,
        blockedByPeer,
        dmScope: viewerProfile ? classifyDmScope(viewerProfile, profile) : null,
      },
    });
  } catch (error) {
    console.error('Yard public profile GET error:', error);
    return NextResponse.json({ error: 'Could not load student profile.' }, { status: 500 });
  }
}
