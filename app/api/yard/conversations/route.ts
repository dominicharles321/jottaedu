import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { ConversationType } from '@prisma/client';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkTextModeration } from '@/lib/moderation';
import { readAvatarUrlMap } from '@/lib/profileAvatar';
import {
  checkAndRecordRateLimit,
  formatLevelLabel,
  sanitizePlainText,
} from '@/lib/security';
import {
  buildDefaultCampusRoomSpecs,
  findMissingCampusRoomSpecs,
  type CampusRoomSpec,
} from '@/lib/yard/chatCache';
import {
  formatChatTimestamp,
  formatMessagePreview,
  makeDmSlug,
} from '@/lib/yard/chatFormat';
import { decryptChatContent } from '@/lib/yard/chatCrypto';
import {
  consumeMonthlyDmQuota,
  readBlockRelations,
  readDmClearedByConversation,
  readDmState,
  readDmStatesByConversation,
  readHiddenMessagesByConversation,
  readMonthlyDmQuota,
  readMutedConversationIds,
  writeDmState,
} from '@/lib/yard/chatState';
import {
  checkMonthlyDmQuota,
  classifyDmScope,
  summarizeDmQuota,
} from '@/lib/yard/dmRules';

export const dynamic = 'force-dynamic';

const ONLINE_WINDOW_MS = 5 * 60_000;
const LAST_SEEN_THROTTLE_MS = 60_000;

async function ensureMissingCampusRooms(
  userId: string,
  missingSpecs: CampusRoomSpec[]
) {
  if (missingSpecs.length === 0) return;

  await db.conversation.createMany({
    data: missingSpecs.map((spec) => ({
      slug: spec.slug,
      type: spec.type as ConversationType,
      title: spec.title,
      description: spec.description,
      schoolId: spec.schoolId,
      schoolShort: spec.schoolShort,
      department: spec.department,
      isPublic: true,
      isActive: true,
    })),
    skipDuplicates: true,
  });

  const rooms = await db.conversation.findMany({
    where: { slug: { in: missingSpecs.map((spec) => spec.slug) } },
    select: { id: true },
  });

  if (rooms.length > 0) {
    await db.conversationMember.createMany({
      data: rooms.map((room) => ({
        conversationId: room.id,
        userId,
        role: 'MEMBER',
      })),
      skipDuplicates: true,
    });
  }
}

async function fetchMemberships(userId: string) {
  return db.conversationMember.findMany({
    where: {
      userId,
      conversation: { isActive: true },
    },
    select: {
      lastReadAt: true,
      conversation: {
        select: {
          id: true,
          slug: true,
          type: true,
          title: true,
          description: true,
          schoolShort: true,
          department: true,
          courseCode: true,
          updatedAt: true,
          _count: { select: { members: true } },
          members: {
            where: { userId: { not: userId } },
            take: 3,
            select: {
              userId: true,
              lastReadAt: true,
              user: {
                select: {
                  profile: {
                    select: {
                      nickname: true,
                      department: true,
                      level: true,
                      lastSeenAt: true,
                      school: { select: { shortName: true } },
                    },
                  },
                },
              },
            },
          },
          messages: {
            where: { isDeleted: false },
            orderBy: { createdAt: 'desc' },
            take: 8,
            select: {
              id: true,
              content: true,
              senderId: true,
              createdAt: true,
              sender: {
                select: {
                  profile: { select: { nickname: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      conversation: { updatedAt: 'desc' },
    },
  });
}

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to view your Yard chats.' },
        { status: 401 }
      );
    }

    const url = new URL(request.url);
    if (url.searchParams.get('summary') === '1') {
      const [summaryRows, mutedIds] = await Promise.all([
        db.$queryRaw<Array<{ totalUnread: number }>>`
          SELECT COUNT(*)::int AS "totalUnread"
          FROM "ChatMessage" m
          INNER JOIN "ConversationMember" cm
            ON cm."conversationId" = m."conversationId"
           AND cm."userId" = ${userId}
          INNER JOIN "Conversation" c
            ON c."id" = m."conversationId"
          WHERE c."isActive" = true
            AND m."isDeleted" = false
            AND m."senderId" <> ${userId}
            AND m."createdAt" > cm."lastReadAt"
        `,
        readMutedConversationIds(userId),
      ]);

      const totalUnread = Number(summaryRows[0]?.totalUnread ?? 0);
      let latestUnread: {
        messageId: string;
        conversationId: string;
        conversationType: string;
        conversationTitle: string | null;
        senderUserId: string;
        senderNickname: string;
        senderSchool: string;
        senderAvatarUrl: string | null;
        preview: string;
        createdAt: string;
      } | null = null;

      if (totalUnread > 0) {
        const recentRows = await db.$queryRaw<
          Array<{
            messageId: string;
            conversationId: string;
            conversationType: string;
            conversationTitle: string | null;
            senderUserId: string;
            content: string;
            createdAt: Date;
            senderNickname: string | null;
            senderSchool: string | null;
          }>
        >`
          SELECT
            m."id" AS "messageId",
            m."conversationId" AS "conversationId",
            c."type"::text AS "conversationType",
            c."title" AS "conversationTitle",
            m."senderId" AS "senderUserId",
            m."content" AS "content",
            m."createdAt" AS "createdAt",
            p."nickname" AS "senderNickname",
            s."shortName" AS "senderSchool"
          FROM "ChatMessage" m
          INNER JOIN "ConversationMember" cm
            ON cm."conversationId" = m."conversationId"
           AND cm."userId" = ${userId}
          INNER JOIN "Conversation" c
            ON c."id" = m."conversationId"
          LEFT JOIN "Profile" p
            ON p."userId" = m."senderId"
          LEFT JOIN "School" s
            ON s."id" = p."schoolId"
          WHERE c."isActive" = true
            AND m."isDeleted" = false
            AND m."senderId" <> ${userId}
            AND m."createdAt" > cm."lastReadAt"
          ORDER BY m."createdAt" DESC
          LIMIT 5
        `.catch(() => []);

        const firstUnmuted = recentRows.find((row) => !mutedIds.has(row.conversationId));
        if (firstUnmuted) {
          const decrypted = decryptChatContent(firstUnmuted.conversationId, firstUnmuted.content);
          const avatars = await readAvatarUrlMap([firstUnmuted.senderUserId]).catch(
            () => new Map<string, string>()
          );
          latestUnread = {
            messageId: firstUnmuted.messageId,
            conversationId: firstUnmuted.conversationId,
            conversationType: firstUnmuted.conversationType,
            conversationTitle: firstUnmuted.conversationTitle,
            senderUserId: firstUnmuted.senderUserId,
            senderNickname: firstUnmuted.senderNickname?.trim() || 'Classmate',
            senderSchool: firstUnmuted.senderSchool?.trim() || '',
            senderAvatarUrl: avatars.get(firstUnmuted.senderUserId) ?? null,
            preview: formatMessagePreview(decrypted).slice(0, 120),
            createdAt:
              firstUnmuted.createdAt instanceof Date
                ? firstUnmuted.createdAt.toISOString()
                : new Date(firstUnmuted.createdAt).toISOString(),
          };
        }
      }

      return NextResponse.json({
        totalUnread,
        latestUnread,
      });
    }

    const [myProfile, initialMemberships, unreadRows, mutedIds] = await Promise.all([
      db.profile.findUnique({
        where: { userId },
        select: {
          id: true,
          schoolId: true,
          department: true,
          level: true,
          nickname: true,
          lastSeenAt: true,
          school: { select: { shortName: true } },
        },
      }),
      fetchMemberships(userId),
      db.$queryRaw<Array<{ conversationId: string; unread: number }>>`
        SELECT m."conversationId" AS "conversationId", COUNT(*)::int AS unread
        FROM "ChatMessage" m
        INNER JOIN "ConversationMember" cm
          ON cm."conversationId" = m."conversationId"
         AND cm."userId" = ${userId}
        WHERE m."isDeleted" = false
          AND m."senderId" <> ${userId}
          AND m."createdAt" > cm."lastReadAt"
        GROUP BY m."conversationId"
      `,
      readMutedConversationIds(userId),
    ]);

    let memberships = initialMemberships;

    if (myProfile) {
      if (
        !myProfile.lastSeenAt ||
        Date.now() - myProfile.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS
      ) {
        void db.profile
          .update({
            where: { userId },
            data: { lastSeenAt: new Date() },
          })
          .catch(() => null);
      }

      const expectedSpecs = buildDefaultCampusRoomSpecs(
        myProfile.schoolId,
        myProfile.school.shortName,
        myProfile.department
      );
      const missingSpecs = findMissingCampusRoomSpecs(
        expectedSpecs,
        memberships.map((m) => m.conversation.slug)
      );
      if (missingSpecs.length > 0) {
        await ensureMissingCampusRooms(userId, missingSpecs);
        memberships = await fetchMemberships(userId);
      }
    }

    const unreadMap = new Map<string, number>();
    for (const row of unreadRows) {
      unreadMap.set(row.conversationId, Number(row.unread ?? 0));
    }

    const convIds = memberships.map((m) => m.conversation.id);
    const dmPeerIds = memberships
      .filter((m) => m.conversation.type === 'DM' && m.conversation.members[0])
      .map((m) => m.conversation.members[0].userId);

    const [hiddenByConv, dmStates, dmClearedMap, blockRelations, avatarMap, monthlyQuota] =
      await Promise.all([
        readHiddenMessagesByConversation(userId, convIds),
        readDmStatesByConversation(
          memberships.filter((m) => m.conversation.type === 'DM').map((m) => m.conversation.id)
        ),
        readDmClearedByConversation(
          userId,
          memberships.filter((m) => m.conversation.type === 'DM').map((m) => m.conversation.id)
        ),
        readBlockRelations(userId),
        readAvatarUrlMap(dmPeerIds),
        readMonthlyDmQuota(userId),
      ]);

    const onlineThreshold = Date.now() - ONLINE_WINDOW_MS;

    const conversations = memberships
      .map((membership) => {
        const conv = membership.conversation;
        const isDm = conv.type === 'DM';
        const peer = isDm ? conv.members[0] : null;
        const peerProfile = peer?.user.profile ?? null;

        // Hide blocked peers from inbox
        if (isDm && peer && blockRelations.anyBlocked.has(peer.userId)) {
          return null;
        }

        const dmState = isDm ? dmStates.get(conv.id) ?? null : null;
        // Hide rejected DM requests
        if (isDm && dmState?.status === 'REJECTED') {
          return null;
        }

        const clearedAt = isDm ? dmClearedMap.get(conv.id) ?? null : null;
        const hiddenSet = hiddenByConv.get(conv.id);
        const visibleRecent = conv.messages.filter((msg) => {
          if (hiddenSet && hiddenSet.has(msg.id)) return false;
          if (clearedAt && msg.createdAt <= clearedAt) return false;
          return true;
        });

        // If user deleted/cleared this DM and no newer message has arrived, keep it hidden
        if (isDm && clearedAt && visibleRecent.length === 0) {
          return null;
        }

        const latest = visibleRecent[0] ?? null;
        const unreadCount = isDm && clearedAt && !latest ? 0 : unreadMap.get(conv.id) ?? 0;

        const peerOnline = Boolean(
          peerProfile?.lastSeenAt && peerProfile.lastSeenAt.getTime() >= onlineThreshold
        );

        const dmStatus: 'accepted' | 'pending_incoming' | 'pending_outgoing' =
          isDm && dmState?.status === 'PENDING'
            ? dmState.recipientId === userId
              ? 'pending_incoming'
              : 'pending_outgoing'
            : 'accepted';

        const displayName = isDm
          ? peerProfile
            ? `@${peerProfile.nickname}`
            : 'Student'
          : conv.title ?? 'Study Room';
        const shortName = isDm
          ? peerProfile?.nickname ?? 'Student'
          : (conv.courseCode || conv.title || 'Room').slice(0, 16);
        const initials = isDm
          ? (peerProfile?.nickname ?? 'ST').slice(0, 2).toUpperCase()
          : (conv.title ?? 'RM')
              .split(/\s+/)
              .map((w) => w[0])
              .filter(Boolean)
              .slice(0, 2)
              .join('')
              .toUpperCase();

        const statusLocation = isDm
          ? [
              peerProfile?.school.shortName,
              peerProfile ? formatLevelLabel(peerProfile.level) : null,
              peerProfile?.department,
            ]
              .filter(Boolean)
              .join(' · ')
          : `${conv._count.members} ${conv._count.members === 1 ? 'member' : 'members'}`;

        let preview = isDm
          ? 'New conversation — say hi!'
          : conv.description || 'Start the study chat!';
        if (latest) {
          const textPreview = formatMessagePreview(decryptChatContent(conv.id, latest.content));
          if (isDm) {
            preview = latest.senderId === userId ? `You: ${textPreview}` : textPreview;
          } else {
            const author =
              latest.senderId === userId
                ? 'You'
                : latest.sender.profile?.nickname ?? 'Student';
            preview = `${author}: ${textPreview}`;
          }
        } else if (dmStatus === 'pending_outgoing') {
          preview = 'Request sent — waiting to accept';
        }

        const timeIso = (latest?.createdAt ?? conv.updatedAt).toISOString();

        const toneSeed = peer?.userId ?? shortName;
        let toneHash = 0;
        for (let i = 0; i < toneSeed.length; i++) {
          toneHash = (toneHash * 31 + toneSeed.charCodeAt(i)) | 0;
        }
        const dmTone: 'cyan' | 'violet' = Math.abs(toneHash) % 2 === 0 ? 'cyan' : 'violet';
        const threadTone: 'cyan' | 'violet' = isDm ? dmTone : 'violet';

        return {
          id: conv.id,
          kind: isDm ? ('dm' as const) : ('group' as const),
          type: conv.type,
          name: displayName,
          shortName,
          initials,
          avatarUrl: isDm && peer ? avatarMap.get(peer.userId) ?? null : null,
          statusLocation,
          peerUserId: peer?.userId ?? null,
          dmStatus: isDm ? dmStatus : undefined,
          ringTone: threadTone,
          unreadTone: threadTone,
          online: isDm ? peerOnline : conv._count.members > 0,
          preview,
          time: formatChatTimestamp(timeIso),
          updatedAt: timeIso,
          unread: dmStatus === 'pending_incoming' ? Math.max(1, unreadCount) : unreadCount,
          muted: mutedIds.has(conv.id),
          pinned: !isDm ? conv.description ?? undefined : undefined,
          memberCount: !isDm ? conv._count.members : undefined,
          liveLabel: !isDm ? shortName : undefined,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const pendingRequestCount = conversations.filter(
      (item) => item.kind === 'dm' && item.dmStatus === 'pending_incoming'
    ).length;
    const totalUnread = conversations
      .filter((item) => item.dmStatus !== 'pending_incoming')
      .reduce((sum, item) => sum + item.unread, 0);

    return NextResponse.json({
      conversations,
      totalUnread,
      pendingRequestCount,
      dmQuota: summarizeDmQuota(monthlyQuota),
    });
  } catch (error) {
    console.error('Yard conversations GET error:', error);
    return NextResponse.json(
      { error: 'Could not load your Yard conversations right now.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to start a conversation.' },
        { status: 401 }
      );
    }

    const rate = await checkAndRecordRateLimit(userId, 'yard_conversation_create', 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Slow down a bit before starting another chat.' },
        { status: 429 }
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('bad body');
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const kind = body.kind === 'group' ? 'group' : 'dm';

    if (kind === 'group') {
      const myProfile = await db.profile.findUnique({
        where: { userId },
        select: { schoolId: true, school: { select: { shortName: true } } },
      });
      if (!myProfile) {
        return NextResponse.json(
          { error: 'Finish setting up your student profile first.' },
          { status: 403 }
        );
      }

      const rawTitle = typeof body.title === 'string' ? body.title : '';
      const title = sanitizePlainText(rawTitle, 64);
      if (title.length < 3) {
        return NextResponse.json(
          { error: 'Give your study room a name (at least 3 characters).' },
          { status: 400 }
        );
      }
      const description =
        typeof body.description === 'string' ? sanitizePlainText(body.description, 160) : '';
      const courseCode =
        typeof body.courseCode === 'string'
          ? sanitizePlainText(body.courseCode, 20).toUpperCase()
          : null;

      // Enforce strict no-link / no-phone / anti-scam moderation on study room metadata
      for (const fieldValue of [title, description, courseCode ?? '']) {
        if (!fieldValue) continue;
        const moderation = checkTextModeration(fieldValue);
        if (!moderation.allowed) {
          return NextResponse.json(
            {
              error:
                moderation.reason ||
                'Links and phone numbers are blocked in study room names and descriptions.',
            },
            { status: 400 }
          );
        }
      }

      const created = await db.conversation.create({
        data: {
          type: 'STUDY_GROUP',
          title,
          description: description || `${myProfile.school.shortName} student study group`,
          courseCode: courseCode || null,
          schoolId: myProfile.schoolId,
          schoolShort: myProfile.school.shortName,
          isPublic: true,
          isActive: true,
          createdById: userId,
          members: {
            create: {
              userId,
              role: 'OWNER',
            },
          },
        },
        select: { id: true },
      });

      return NextResponse.json({ conversationId: created.id }, { status: 201 });
    }

    // Start or open a real 1:1 DM
    const targetUserIdRaw = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const targetNicknameRaw =
      typeof body.targetNickname === 'string'
        ? body.targetNickname.replace(/^@/, '').trim().toLowerCase()
        : '';

    let targetProfile: {
      userId: string;
      nickname: string;
      schoolId: string;
      department: string;
    } | null = null;
    if (targetUserIdRaw) {
      targetProfile = await db.profile.findUnique({
        where: { userId: targetUserIdRaw },
        select: { userId: true, nickname: true, schoolId: true, department: true },
      });
    } else if (targetNicknameRaw) {
      targetProfile = await db.profile.findUnique({
        where: { nicknameLower: targetNicknameRaw },
        select: { userId: true, nickname: true, schoolId: true, department: true },
      });
    }

    if (!targetProfile) {
      return NextResponse.json(
        { error: 'That student does not have a Jotta profile yet.' },
        { status: 404 }
      );
    }
    if (targetProfile.userId === userId) {
      return NextResponse.json({ error: 'You cannot start a DM with yourself.' }, { status: 400 });
    }

    const [viewerProfile, block] = await Promise.all([
      db.profile.findUnique({
        where: { userId },
        select: { schoolId: true, department: true },
      }),
      db.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: userId, blockedId: targetProfile.userId },
            { blockerId: targetProfile.userId, blockedId: userId },
          ],
        },
        select: { id: true },
      }),
    ]);

    if (!viewerProfile) {
      return NextResponse.json(
        { error: 'Finish setting up your student profile first.' },
        { status: 403 }
      );
    }
    if (block) {
      return NextResponse.json(
        { error: 'You cannot message this student.' },
        { status: 403 }
      );
    }

    const dmSlug = makeDmSlug(userId, targetProfile.userId);
    const existingConversation = await db.conversation.findUnique({
      where: { slug: dmSlug },
      select: { id: true },
    });

    if (existingConversation) {
      const existingState = await readDmState(existingConversation.id);
      if (existingState?.status === 'REJECTED') {
        return NextResponse.json(
          { error: 'This student declined your message request.' },
          { status: 403 }
        );
      }

      await Promise.all([
        db.conversationMember.upsert({
          where: { conversationId_userId: { conversationId: existingConversation.id, userId } },
          create: { conversationId: existingConversation.id, userId, role: 'MEMBER' },
          update: {},
        }),
        db.conversationMember.upsert({
          where: {
            conversationId_userId: {
              conversationId: existingConversation.id,
              userId: targetProfile.userId,
            },
          },
          create: {
            conversationId: existingConversation.id,
            userId: targetProfile.userId,
            role: 'MEMBER',
          },
          update: {},
        }),
      ]);

      return NextResponse.json({
        conversationId: existingConversation.id,
        targetNickname: targetProfile.nickname,
        dmStatus: existingState?.status ?? 'ACCEPTED',
      });
    }

    // Enforce monthly new DM initiation quotas on brand-new conversations
    const scope = classifyDmScope(viewerProfile, targetProfile);
    const currentQuota = await readMonthlyDmQuota(userId);
    const quotaCheck = checkMonthlyDmQuota(scope, currentQuota, targetProfile.userId);
    if (!quotaCheck.allowed) {
      return NextResponse.json(
        {
          error: quotaCheck.reason || 'Monthly new DM limit reached.',
          quotaExceeded: true,
          quota: summarizeDmQuota(currentQuota),
        },
        { status: 429 }
      );
    }

    const conversation = await db.conversation.upsert({
      where: { slug: dmSlug },
      create: {
        type: 'DM',
        slug: dmSlug,
        isPublic: false,
        isActive: true,
        createdById: userId,
      },
      update: {},
      select: { id: true },
    });

    await Promise.all([
      db.conversationMember.upsert({
        where: { conversationId_userId: { conversationId: conversation.id, userId } },
        create: { conversationId: conversation.id, userId, role: 'MEMBER' },
        update: {},
      }),
      db.conversationMember.upsert({
        where: {
          conversationId_userId: {
            conversationId: conversation.id,
            userId: targetProfile.userId,
          },
        },
        create: { conversationId: conversation.id, userId: targetProfile.userId, role: 'MEMBER' },
        update: {},
      }),
      writeDmState(conversation.id, {
        status: 'PENDING',
        requestedById: userId,
        recipientId: targetProfile.userId,
      }),
    ]);

    const updatedQuota = await consumeMonthlyDmQuota(userId, scope, targetProfile.userId);

    return NextResponse.json({
      conversationId: conversation.id,
      targetNickname: targetProfile.nickname,
      dmStatus: 'PENDING',
      scope,
      quota: summarizeDmQuota(updatedQuota),
    });
  } catch (error) {
    console.error('Yard conversations POST error:', error);
    return NextResponse.json(
      { error: 'Could not start that chat right now.' },
      { status: 500 }
    );
  }
}
