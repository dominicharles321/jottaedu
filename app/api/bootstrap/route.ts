import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { getJottaDayKey, getNextJottaResetIso } from '@/lib/jottaDay';
import { readAvatarUrl } from '@/lib/profileAvatar';
import { isMissingSchemaError } from '@/lib/security';
import { getSchemaCapabilities } from '@/lib/schemaReady';
import { collectYardAuthorRefs, resolveAuthorAvatarLookup } from '@/lib/yard/authorAvatars';
import { loadPostMetaMap } from '@/lib/yard/postMeta';
import {
  getAssignmentRoles,
  inferBadgeRoleFromNoticeSource,
  resolveBadgeRolesList,
} from '@/lib/roles';
import {
  readAdminUserIdSet,
  readCampusRoleMap,
  resolveAuthorBadgeRole,
  resolveAuthorBadgeRoles,
} from '@/lib/rolesServer';
import { filterCoursesForStudent } from '@/lib/courseFilter';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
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

    const [session, caps] = await Promise.all([
      getServerSession(authOptions),
      getSchemaCapabilities(),
    ]);

    const [
      schools,
      courses,
      messages,
      blitzCards,
      confirmedSeats,
      poll,
      signedInUser,
      passCheck,
      campusUpdateRows,
      communityRows,
      dbBlitzAttempts,
    ] = await Promise.all([
      db.school.findMany({ where: { isActive: true }, orderBy: { points: 'desc' } }),
      db.course.findMany({
        orderBy: { code: 'asc' },
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          level: true,
          subjectType: true,
          isNational: true,
          schoolId: true,
          ...(caps.hasCourseDepartmentColumn ? { department: true } : {}),
          school: { select: { shortName: true } },
          _count: { select: { topics: { where: { status: 'PUBLISHED' } } } },
          topics: {
            where: { status: 'PUBLISHED' },
            select: { isFreePreview: true },
          },
        },
      }),
      (async () => {
        if (!caps.hasYardMediaColumns) {
          const rows = await db.yardMessage.findMany({
            where: { isDeleted: false, topicId: null, parentId: null },
            orderBy: { createdAt: 'desc' },
            take: 25,
            select: {
              id: true,
              userId: true,
              schoolShort: true,
              level: true,
              nickname: true,
              isFounding: true,
              content: true,
              likes: true,
              likedBy: true,
              createdAt: true,
              replies: {
                where: { isDeleted: false },
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  userId: true,
                  schoolShort: true,
                  level: true,
                  nickname: true,
                  isFounding: true,
                  content: true,
                  likes: true,
                  likedBy: true,
                  createdAt: true,
                  replies: {
                    where: { isDeleted: false },
                    orderBy: { createdAt: 'asc' },
                    select: {
                      id: true,
                      userId: true,
                      schoolShort: true,
                      level: true,
                      nickname: true,
                      isFounding: true,
                      content: true,
                      likes: true,
                      likedBy: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
          });
          return {
            rows: rows.map((row) => ({ ...row, imageUrl: null, tag: null })),
            ready: false as const,
          };
        }
        try {
          const rows = await db.yardMessage.findMany({
            where: { isDeleted: false, topicId: null, parentId: null },
            orderBy: { createdAt: 'desc' },
            take: 25,
            select: {
              id: true,
              userId: true,
              schoolShort: true,
              level: true,
              nickname: true,
              isFounding: true,
              content: true,
              imageUrl: true,
              tag: true,
              likes: true,
              likedBy: true,
              createdAt: true,
              replies: {
                where: { isDeleted: false },
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  userId: true,
                  schoolShort: true,
                  level: true,
                  nickname: true,
                  isFounding: true,
                  content: true,
                  likes: true,
                  likedBy: true,
                  createdAt: true,
                  replies: {
                    where: { isDeleted: false },
                    orderBy: { createdAt: 'asc' },
                    select: {
                      id: true,
                      userId: true,
                      schoolShort: true,
                      level: true,
                      nickname: true,
                      isFounding: true,
                      content: true,
                      likes: true,
                      likedBy: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
          });
          return { rows, ready: true as const };
        } catch (error) {
          if (!isMissingSchemaError(error)) throw error;
          const rows = await db.yardMessage.findMany({
            where: { isDeleted: false, topicId: null, parentId: null },
            orderBy: { createdAt: 'desc' },
            take: 25,
            select: {
              id: true,
              userId: true,
              schoolShort: true,
              level: true,
              nickname: true,
              isFounding: true,
              content: true,
              likes: true,
              likedBy: true,
              createdAt: true,
              replies: {
                where: { isDeleted: false },
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true,
                  userId: true,
                  schoolShort: true,
                  level: true,
                  nickname: true,
                  isFounding: true,
                  content: true,
                  likes: true,
                  likedBy: true,
                  createdAt: true,
                  replies: {
                    where: { isDeleted: false },
                    orderBy: { createdAt: 'asc' },
                    select: {
                      id: true,
                      userId: true,
                      schoolShort: true,
                      level: true,
                      nickname: true,
                      isFounding: true,
                      content: true,
                      likes: true,
                      likedBy: true,
                      createdAt: true,
                    },
                  },
                },
              },
            },
          });
          return {
            rows: rows.map((row) => ({ ...row, imageUrl: null, tag: null })),
            ready: false as const,
          };
        }
      })(),
      db.blitzCard.findMany({ where: { isActive: true }, take: 10 }),
      db.foundingOfferSeat.count({
        where: { OR: [{ confirmed: true }, { expiresAt: { gt: new Date() } }] },
      }),
      db.campusPoll.findUnique({ where: { jottaDayKey: dayKey } }).then(async (p) => {
        if (p) return p;
        return db.campusPoll.findFirst({ orderBy: { createdAt: 'desc' } });
      }),
      session?.user?.id
        ? caps.hasProfileExtendedColumns
          ? db.user.findUnique({
              where: { id: session.user.id },
              select: {
                id: true,
                email: true,
                role: true,
                profile: {
                  select: {
                    nickname: true,
                    bio: true,
                    schoolId: true,
                    school: { select: { shortName: true } },
                    department: true,
                    level: true,
                    isFoundingMember: true,
                    streakDays: true,
                    carryoverShield: true,
                    totalPoints: true,
                    levelChangePeriodKey: true,
                    levelChangeCount: true,
                    lastSeenAt: true,
                  },
                },
              },
            })
          : db.user
              .findUnique({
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
              .then((user) =>
                user
                  ? {
                      ...user,
                      profile: user.profile
                        ? {
                            ...user.profile,
                            bio: '',
                            levelChangePeriodKey: null,
                            levelChangeCount: 0,
                            lastSeenAt: null,
                          }
                        : null,
                    }
                  : null
              )
        : Promise.resolve(null),
      session?.user?.id
        ? checkUserAccessAndDevice(session.user.id)
        : Promise.resolve({ hasActivePass: false as const, status: 'NO_PASS' as const }),
      caps.hasCampusUpdateTable
        ? db.campusUpdate
            .findMany({
              where: { isPublished: true },
              orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
              take: 40,
            })
            .catch(() => null)
        : Promise.resolve(null),
      caps.hasConversationTable
        ? db.conversation
            .findMany({
              where: { isPublic: true, isActive: true },
              orderBy: { updatedAt: 'desc' },
              take: 10,
              select: {
                id: true,
                type: true,
                title: true,
                schoolShort: true,
                courseCode: true,
                description: true,
                _count: { select: { members: true, messages: true } },
              },
            })
            .catch(() => null)
        : Promise.resolve(null),
      session?.user?.id
        ? db.blitzAttempt
            .findMany({
              where: { userId: session.user.id, dayKey },
              select: { cardId: true, isCorrect: true },
            })
            .catch(() => [])
        : Promise.resolve(null),
    ]);

    if (Array.isArray(dbBlitzAttempts)) {
      blitzState = {
        playedIds: dbBlitzAttempts.map((a) => a.cardId),
        correctIds: dbBlitzAttempts.filter((a) => a.isCorrect).map((a) => a.cardId),
      };
    }

    const viewerKey = session?.user?.id ?? (voterKey && voterKey.length <= 128 ? voterKey : null);
    const courseMetaKeys = courses.map((c) => `course_meta:${c.id}`);

    // Run poll votes, yard post metadata, course metadata, author avatar lookup, and badge roles in parallel
    const [
      pollVoteResult,
      postMetaMap,
      courseMetaRows,
      authorAvatars,
      currentUserAvatarUrl,
      campusRoleMap,
      adminUserIds,
    ] = await Promise.all([
      poll
        ? Promise.all([
            db.pollVote.groupBy({
              by: ['optionIndex'],
              where: { pollId: poll.id },
              _count: { optionIndex: true },
            }),
            session?.user?.id
              ? db.pollVote.findUnique({
                  where: { pollId_voterKey: { pollId: poll.id, voterKey: session.user.id } },
                  select: { optionIndex: true },
                })
              : Promise.resolve(null),
          ])
        : Promise.resolve(null),
      loadPostMetaMap(
        messages.rows.map((m) => m.id),
        viewerKey
      ),
      courseMetaKeys.length
        ? db.systemSetting.findMany({ where: { key: { in: courseMetaKeys } } })
        : Promise.resolve([]),
      resolveAuthorAvatarLookup(collectYardAuthorRefs(messages.rows)),
      signedInUser?.profile ? readAvatarUrl(signedInUser.id) : Promise.resolve(null),
      readCampusRoleMap(),
      readAdminUserIdSet(),
    ]);

    let pollWithVotes = null;
    if (poll && pollVoteResult) {
      const [realVotes, userVoteRecord] = pollVoteResult;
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

    const campusUpdates = Array.isArray(campusUpdateRows)
      ? campusUpdateRows.map((row) => {
          const likedBy = Array.isArray(row.likedBy) ? row.likedBy : [];
          const bookmarkedBy = Array.isArray(row.bookmarkedBy) ? row.bookmarkedBy : [];
          return {
            id: row.id,
            schoolShort: row.schoolShort,
            source: row.source,
            badgeRole: inferBadgeRoleFromNoticeSource(row.source),
            category: row.category,
            title: row.title,
            summary: row.summary,
            isPinned: row.isPinned,
            likes: row.likes,
            hasLiked: Boolean(session?.user?.id && likedBy.includes(session.user.id)),
            hasBookmarked: Boolean(session?.user?.id && bookmarkedBy.includes(session.user.id)),
            createdAt: row.createdAt,
          };
        })
      : [];

    const communityPreviews = Array.isArray(communityRows)
      ? communityRows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title ?? row.courseCode ?? `${row.schoolShort ?? 'Campus'} Group`,
          schoolShort: row.schoolShort,
          courseCode: row.courseCode,
          description: row.description ?? '',
          memberCount: row._count?.members ?? 0,
          messageCount: row._count?.messages ?? 0,
        }))
      : [];

    const courseDeptMap = new Map<string, string>();
    for (const row of courseMetaRows) {
      const id = row.key.replace(/^course_meta:/, '');
      if (row.value && typeof row.value === 'object' && !Array.isArray(row.value)) {
        const dept = (row.value as Record<string, unknown>).department;
        if (typeof dept === 'string') courseDeptMap.set(id, dept);
      }
    }

    const isAdminUser = signedInUser
      ? await resolveIsAdminEmail(signedInUser.email)
      : false;

    const allSerializedCourses = courses.map(({ _count, school, ...course }) => {
      const directDept =
        'department' in course && typeof course.department === 'string' ? course.department : '';
      return {
        ...course,
        schoolShort: school?.shortName ?? null,
        department: directDept || courseDeptMap.get(course.id) || '',
        topicCount: _count.topics,
      };
    });

    const visibleCourses = isAdminUser
      ? allSerializedCourses
      : signedInUser?.profile
        ? filterCoursesForStudent(allSerializedCourses, {
            level: signedInUser.profile.level,
            schoolShort: signedInUser.profile.school.shortName,
            department: signedInUser.profile.department,
          })
        : filterCoursesForStudent(allSerializedCourses, {
            level: null,
            schoolShort: null,
            department: null,
          });

    const response = NextResponse.json({
      schools,
      courses: visibleCourses,
      messages: messages.rows.map((message) => {
        const { likedBy, replies, userId, ...messageData } = message;
        const meta = postMetaMap.get(message.id);
        const resolvedUserId = authorAvatars.resolveUserId(userId, message.nickname);
        return {
          ...messageData,
          authorUserId: resolvedUserId,
          avatarUrl: authorAvatars.resolveAvatarUrl(userId, message.nickname),
          badgeRole: resolveAuthorBadgeRole(resolvedUserId, campusRoleMap, adminUserIds),
          badgeRoles: resolveAuthorBadgeRoles(resolvedUserId, campusRoleMap, adminUserIds),
          imageUrl: messageData.imageUrl ?? null,
          tag: messageData.tag ?? null,
          hasLiked: Boolean(viewerKey && Array.isArray(likedBy) && likedBy.includes(viewerKey)),
          reposts: meta?.reposts ?? 0,
          hasReposted: meta?.hasReposted ?? false,
          poll: meta?.poll ?? null,
          replies: replies.map((reply) => {
            const {
              likedBy: replyLikedBy,
              replies: nestedReplies,
              userId: replyUserId,
              ...replyData
            } = reply;
            const resolvedReplyUserId = authorAvatars.resolveUserId(replyUserId, reply.nickname);
            return {
              ...replyData,
              authorUserId: resolvedReplyUserId,
              avatarUrl: authorAvatars.resolveAvatarUrl(replyUserId, reply.nickname),
              badgeRole: resolveAuthorBadgeRole(resolvedReplyUserId, campusRoleMap, adminUserIds),
              badgeRoles: resolveAuthorBadgeRoles(resolvedReplyUserId, campusRoleMap, adminUserIds),
              hasLiked: Boolean(
                viewerKey && Array.isArray(replyLikedBy) && replyLikedBy.includes(viewerKey)
              ),
              replies: nestedReplies.map((nestedReply) => {
                const {
                  likedBy: nestedLikedBy,
                  userId: nestedUserId,
                  ...nestedReplyData
                } = nestedReply;
                const resolvedNestedUserId = authorAvatars.resolveUserId(
                  nestedUserId,
                  nestedReply.nickname
                );
                return {
                  ...nestedReplyData,
                  authorUserId: resolvedNestedUserId,
                  avatarUrl: authorAvatars.resolveAvatarUrl(nestedUserId, nestedReply.nickname),
                  badgeRole: resolveAuthorBadgeRole(
                    resolvedNestedUserId,
                    campusRoleMap,
                    adminUserIds
                  ),
                  badgeRoles: resolveAuthorBadgeRoles(
                    resolvedNestedUserId,
                    campusRoleMap,
                    adminUserIds
                  ),
                  hasLiked: Boolean(
                    viewerKey && Array.isArray(nestedLikedBy) && nestedLikedBy.includes(viewerKey)
                  ),
                  replies: [],
                };
              }),
            };
          }),
        };
      }),
      yardMediaDbReady: messages.ready,
      campusUpdates,
      updatesDbReady: Array.isArray(campusUpdateRows),
      communityPreviews,
      blitzCards,
      poll: pollWithVotes,
      foundingSeatsLeft: Math.max(0, 100 - confirmedSeats),
      blitzState,
      nextResetIso: getNextJottaResetIso(),
      currentUser: signedInUser
        ? (() => {
            const assignedRole = campusRoleMap.get(signedInUser.id) ?? null;
            const assignedRoles = getAssignmentRoles(assignedRole);
            const badgeRoles = resolveBadgeRolesList({
              isAdmin: isAdminUser,
              assignment: assignedRole,
            });
            return {
              id: signedInUser.id,
              email: signedInUser.email,
              role: isAdminUser ? 'ADMIN' : 'STUDENT',
              badgeRole: badgeRoles[0] ?? null,
              badgeRoles,
              assignedRole: assignedRole
                ? {
                    role: assignedRole.role,
                    roles: assignedRoles,
                    schoolShort: assignedRole.schoolShort,
                    department: assignedRole.department,
                    level: assignedRole.level,
                    label: assignedRole.label,
                  }
                : null,
              canPostUpdates: isAdminUser || assignedRoles.includes('COURSE_REP'),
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
                    bio: signedInUser.profile.bio ?? '',
                    avatarUrl: currentUserAvatarUrl,
                    schoolId: signedInUser.profile.schoolId,
                    schoolShort: signedInUser.profile.school.shortName,
                    department: signedInUser.profile.department,
                    level: signedInUser.profile.level,
                    schoolLocked: true,
                    levelLocked: true,
                    isFoundingMember: signedInUser.profile.isFoundingMember,
                    streakDays: signedInUser.profile.streakDays,
                    carryoverShield: signedInUser.profile.carryoverShield,
                    totalPoints: signedInUser.profile.totalPoints,
                    levelChangesRemaining: 0,
                    lastSeenAt: signedInUser.profile.lastSeenAt,
                  }
                : null,
            };
          })()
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
