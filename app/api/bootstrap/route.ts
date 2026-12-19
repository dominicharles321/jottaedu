import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions, isAuthorizedAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { getJottaDayKey, getNextJottaResetIso } from '@/lib/jottaDay';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const dayKey = getJottaDayKey();
    const cookieStore = cookies();
    const voterKey = cookieStore.get('jotta_voter')?.value;
    let blitzState = { playedIds: [] as string[], correctIds: [] as string[] };
    const blitzCookie = cookieStore.get('jotta_blitz')?.value;
    if (blitzCookie) {
      try {
        const parsed: unknown = JSON.parse(blitzCookie);
        if (
          parsed &&
          typeof parsed === 'object' &&
          'dayKey' in parsed &&
          parsed.dayKey === dayKey &&
          'playedIds' in parsed &&
          Array.isArray(parsed.playedIds) &&
          parsed.playedIds.every((id) => typeof id === 'string')
        ) {
          blitzState = {
            playedIds: parsed.playedIds,
            correctIds:
              'correctIds' in parsed &&
              Array.isArray(parsed.correctIds) &&
              parsed.correctIds.every((id) => typeof id === 'string')
                ? parsed.correctIds
                : [],
          };
        }
      } catch {
        // Ignore malformed cookie data and report no plays for today.
      }
    }

    const [
      schools,
      courses,
      messages,
      blitzCards,
      confirmedSeats,
      poll,
      signedInUser,
      passCheck,
    ] = await Promise.all([
      db.school.findMany({ where: { isActive: true }, orderBy: { points: 'desc' } }),
      db.course.findMany({
        orderBy: { code: 'asc' },
        include: {
          _count: { select: { topics: { where: { status: 'PUBLISHED' } } } },
          topics: {
            where: { status: 'PUBLISHED' },
            select: { isFreePreview: true },
          },
        },
      }),
      db.yardMessage.findMany({
        where: { isDeleted: false, topicId: null, parentId: null },
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          replies: {
            where: { isDeleted: false },
            orderBy: { createdAt: 'asc' },
            include: {
              replies: {
                where: { isDeleted: false },
                orderBy: { createdAt: 'asc' },
              },
            },
          },
        },
      }),
      db.blitzCard.findMany({ where: { isActive: true }, take: 10 }),
      db.foundingOfferSeat.count({
        where: { OR: [{ confirmed: true }, { expiresAt: { gt: new Date() } }] },
      }),
      db.campusPoll.findUnique({ where: { jottaDayKey: dayKey } }).then(async (p) => {
        if (p) return p;
        return db.campusPoll.findFirst({ orderBy: { createdAt: 'desc' } });
      }),
      session?.user?.id
        ? db.user.findUnique({
            where: { id: session.user.id },
            select: {
              id: true,
              email: true,
              role: true,
              profile: {
                select: {
                  nickname: true,
                  schoolId: true,
                  school: { select: { shortName: true } },
                  department: true,
                  level: true,
                  isFoundingMember: true,
                  streakDays: true,
                  carryoverShield: true,
                  totalPoints: true,
                },
              },
            },
          })
        : Promise.resolve(null),
      session?.user?.id
        ? checkUserAccessAndDevice(session.user.id)
        : Promise.resolve({ hasActivePass: false as const, status: 'NO_PASS' as const }),
    ]);

    const viewerKey = voterKey && voterKey.length <= 128 ? voterKey : null;
    let pollWithVotes = null;
    if (poll) {
      const [realVotes, userVoteRecord] = await Promise.all([
        db.pollVote.groupBy({
          by: ['optionIndex'],
          where: { pollId: poll.id },
          _count: { optionIndex: true },
        }),
        voterKey
          ? db.pollVote.findUnique({
              where: { pollId_voterKey: { pollId: poll.id, voterKey } },
              select: { optionIndex: true },
            })
          : Promise.resolve(null),
      ]);
      const rawOptions = poll.options as Array<{ label: string; baseVotes?: number }>;
      const mergedOptions = rawOptions.map((opt, idx) => {
        const extra = realVotes.find((v) => v.optionIndex === idx)?._count.optionIndex ?? 0;
        return { label: opt.label, votes: (opt.baseVotes ?? 0) + extra };
      });
      pollWithVotes = {
        id: poll.id,
        question: poll.question,
        options: mergedOptions,
        userVote: userVoteRecord?.optionIndex ?? null,
      };
    }

    const response = NextResponse.json({
      schools,
      courses: courses.map(({ _count, ...course }) => ({
        ...course,
        topicCount: _count.topics,
      })),
      messages: messages.map((message) => {
        const { likedBy, replies, ...messageData } = message;
        return {
          ...messageData,
          hasLiked: viewerKey && Array.isArray(likedBy) ? likedBy.includes(viewerKey) : false,
          replies: replies.map((reply) => {
            const { likedBy: replyLikedBy, replies: nestedReplies, ...replyData } = reply;
            return {
              ...replyData,
              hasLiked:
                viewerKey && Array.isArray(replyLikedBy)
                  ? replyLikedBy.includes(viewerKey)
                  : false,
              replies: nestedReplies.map((nestedReply) => {
                const { likedBy: nestedLikedBy, ...nestedReplyData } = nestedReply;
                return {
                  ...nestedReplyData,
                  hasLiked:
                    viewerKey && Array.isArray(nestedLikedBy)
                      ? nestedLikedBy.includes(viewerKey)
                      : false,
                  replies: [],
                };
              }),
            };
          }),
        };
      }),
      blitzCards,
      poll: pollWithVotes,
      foundingSeatsLeft: Math.max(0, 100 - confirmedSeats),
      blitzState,
      nextResetIso: getNextJottaResetIso(),
      currentUser: signedInUser
        ? {
            id: signedInUser.id,
            email: signedInUser.email,
            role: isAuthorizedAdminEmail(signedInUser.email) ? 'ADMIN' : 'STUDENT',
            hasProfile: Boolean(signedInUser.profile),
            passStatus: {
              hasActivePass: passCheck.hasActivePass,
              plan: passCheck.status === 'NO_PASS' ? null : passCheck.access.plan,
              until: passCheck.status === 'NO_PASS' ? null : passCheck.access.until,
              deviceLocked: passCheck.status === 'DEVICE_LOCKED',
              movesUsed:
                passCheck.status === 'NO_PASS'
                  ? null
                  : passCheck.status === 'DEVICE_LOCKED'
                    ? passCheck.movesUsed
                    : passCheck.access.movesUsed,
              movesRemaining:
                passCheck.status === 'NO_PASS'
                  ? null
                  : passCheck.status === 'DEVICE_LOCKED'
                    ? passCheck.movesRemaining
                    : Math.max(0, 2 - passCheck.access.movesUsed),
            },
            profile: signedInUser.profile
              ? {
                  nickname: signedInUser.profile.nickname,
                  schoolId: signedInUser.profile.schoolId,
                  schoolShort: signedInUser.profile.school.shortName,
                  department: signedInUser.profile.department,
                  level: signedInUser.profile.level,
                  isFoundingMember: signedInUser.profile.isFoundingMember,
                  streakDays: signedInUser.profile.streakDays,
                  carryoverShield: signedInUser.profile.carryoverShield,
                  totalPoints: signedInUser.profile.totalPoints,
                }
              : null,
          }
        : null,
    });
    if (passCheck.status === 'OK' && passCheck.setDeviceId) {
      setDeviceCookie(response, passCheck.setDeviceId);
    }
    return response;
  } catch (error) {
    console.error('Bootstrap error:', error);
    return NextResponse.json({ error: 'Database unavailable' }, { status: 500 });
  }
}
