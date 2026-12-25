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
  touchUserLastSeen,
  writeDmState,
} from '@/lib/yard/chatState';
import {
  checkMonthlyDmQuota,
  classifyDmScope,
  summarizeDmQuota,
} from '@/lib/yard/dmRules';
import { countInboxUnread, isUserOnline } from '@/lib/yard/presence';

export const dynamic = 'force-dynamic';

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
      const [summaryMemberships, mutedIds, blockRelations] = await Promise.all([
        db.conversationMember.findMany({
          where: {
            userId,
            conversation: { isActive: true },
          },
          select: {
            lastReadAt: true,
            conversation: {
              select: {
                id: true,
                type: true,
                title: true,
                members: {
                  where: { userId: { not: userId } },
                  take: 1,
                  select: { userId: true },
                },
              },
            },
          },
        }),
        readMutedConversationIds(userId),
        readBlockRelations(userId),
        touchUserLastSeen(userId),
      ]);

      const activeConvIds = summaryMemberships.map((m) => m.conversation.id);
      const dmConvIds = summaryMemberships
        .filter((m) => m.conversation.type === 'DM')
        .map((m) => m.conversation.id);

      const [dmStates, dmClearedMap, hiddenByConv] = await Promise.all([
        readDmStatesByConversation(dmConvIds),
        readDmClearedByConversation(userId, dmConvIds),
        readHiddenMessagesByConversation(userId, activeConvIds),
      ]);

      const eligibleMemberships = summaryMemberships.filter((m) => {
        const conv = m.conversation;
        if (conv.type !== 'DM') return true;
        const peerId = conv.members[0]?.userId;
        if (peerId && blockRelations.anyBlocked.has(peerId)) return false;
        const state = dmStates.get(conv.id);
        if (state?.status === 'REJECTED') return false;
        return true;
      });

      const eligibleConvIds = eligibleMemberships.map((m) => m.conversation.id);
      const oldestReadAt = eligibleMemberships.reduce<Date | null>(
        (min, m) => (!min || m.lastReadAt < min ? m.lastReadAt : min),
        null
      );

      const unreadCandidates =
        eligibleConvIds.length > 0
          ? await db.chatMessage.findMany({
              where: {
                conversationId: { in: eligibleConvIds },
                isDeleted: false,
                senderId: { not: userId },
                ...(oldestReadAt ? { createdAt: { gt: oldestReadAt } } : {}),
              },
              orderBy: { createdAt: 'desc' },
              take: 120,
              select: {
                id: true,
                conversationId: true,
                senderId: true,
                content: true,
                createdAt: true,
                sender: {
                  select: {
                    profile: {
                      select: {
                        nickname: true,
                        school: { select: { shortName: true } },
                      },
                    },
                  },
                },
              },
            })
          : [];

      const memberReadMap = new Map<string, Date>();
      const convMetaMap = new Map<
        string,
        { type: string; title: string | null; isPendingIncoming: boolean }
      >();
      for (const m of eligibleMemberships) {
        memberReadMap.set(m.conversation.id, m.lastReadAt);
        const state = m.conversation.type === 'DM' ? dmStates.get(m.conversation.id) : null;
        convMetaMap.set(m.conversation.id, {
          type: m.conversation.type,
          title: m.conversation.title,
          isPendingIncoming: state?.status === 'PENDING' && state.recipientId === userId,
        });
      }

      const unreadCountByConv = new Map<string, number>();
      let newestVisibleUnmuted: (typeof unreadCandidates)[number] | null = null;
      for (const msg of unreadCandidates) {
        const lastReadAt = memberReadMap.get(msg.conversationId);
        if (!lastReadAt || msg.createdAt <= lastReadAt) continue;
        const hiddenSet = hiddenByConv.get(msg.conversationId);
        if (hiddenSet?.has(msg.id)) continue;
        const clearedAt = dmClearedMap.get(msg.conversationId);
        if (clearedAt && msg.createdAt <= clearedAt) continue;
        unreadCountByConv.set(
          msg.conversationId,
          (unreadCountByConv.get(msg.conversationId) ?? 0) + 1
        );
        if (!newestVisibleUnmuted && !mutedIds.has(msg.conversationId)) {
          newestVisibleUnmuted = msg;
        }
      }

      const summaryItems = eligibleMemberships.map((m) => {
        const conv = m.conversation;
        const meta = convMetaMap.get(conv.id);
        return {
          unread: unreadCountByConv.get(conv.id) ?? 0,
          muted: mutedIds.has(conv.id),
          dmStatus: meta?.isPendingIncoming
            ? ('pending_incoming' as const)
            : ('accepted' as const),
        };
      });

      const totalUnread = countInboxUnread(summaryItems);
      const pendingRequestCount = summaryItems.filter(
        (item) => !item.muted && item.dmStatus === 'pending_incoming'
      ).length;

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

      if (newestVisibleUnmuted) {
        const meta = convMetaMap.get(newestVisibleUnmuted.conversationId);
        const decrypted = decryptChatContent(
          newestVisibleUnmuted.conversationId,
          newestVisibleUnmuted.content
        );
        const avatars = await readAvatarUrlMap([newestVisibleUnmuted.senderId]).catch(
          () => new Map<string, string>()
        );
        latestUnread = {
          messageId: newestVisibleUnmuted.id,
          conversationId: newestVisibleUnmuted.conversationId,
          conversationType: meta?.type ?? 'DM',
          conversationTitle: meta?.title ?? null,
          senderUserId: newestVisibleUnmuted.senderId,
          senderNickname: newestVisibleUnmuted.sender?.profile?.nickname?.trim() || 'Classmate',
          senderSchool: newestVisibleUnmuted.sender?.profile?.school?.shortName?.trim() || '',
          senderAvatarUrl: avatars.get(newestVisibleUnmuted.senderId) ?? null,
          preview: formatMessagePreview(decrypted).slice(0, 120),
          createdAt: newestVisibleUnmuted.createdAt.toISOString(),
        };
      }

      return NextResponse.json({
        totalUnread,
        pendingRequestCount,
        latestUnread,
      });
    }

    const [myProfile, initialMemberships, mutedIds] = await Promise.all([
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
      readMutedConversationIds(userId),
    ]);

    let memberships = initialMemberships;

    if (myProfile) {
      await touchUserLastSeen(userId, myProfile.lastSeenAt);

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

    const convIds = memberships.map((m) => m.conversation.id);
    const dmConvIds = memberships
      .filter((m) => m.conversation.type === 'DM')
      .map((m) => m.conversation.id);
    const dmPeerIds = memberships
      .filter((m) => m.conversation.type === 'DM' && m.conversation.members[0])
      .map((m) => m.conversation.members[0].userId);
    const oldestReadAt = memberships.reduce<Date | null>(
      (min, m) => (!min || m.lastReadAt < min ? m.lastReadAt : min),
      null
    );

    const [hiddenByConv, dmStates, dmClearedMap, blockRelations, avatarMap, monthlyQuota, unreadMsgs] =
      await Promise.all([
        readHiddenMessagesByConversation(userId, convIds),
        readDmStatesByConversation(dmConvIds),
        readDmClearedByConversation(userId, dmConvIds),
        readBlockRelations(userId),
        readAvatarUrlMap(dmPeerIds),
        readMonthlyDmQuota(userId),
        convIds.length > 0
          ? db.chatMessage.findMany({
              where: {
                conversationId: { in: convIds },
                isDeleted: false,
                senderId: { not: userId },
                ...(oldestReadAt ? { createdAt: { gt: oldestReadAt } } : {}),
              },
              orderBy: { createdAt: 'desc' },
              take: 200,
              select: { id: true, conversationId: true, createdAt: true },
            })
          : Promise.resolve([] as Array<{ id: string; conversationId: string; createdAt: Date }>),
      ]);

    const memberReadMap = new Map<string, Date>();
    for (const m of memberships) {
      memberReadMap.set(m.conversation.id, m.lastReadAt);
    }
    const unreadMap = new Map<string, number>();
    for (const msg of unreadMsgs) {
      const lastReadAt = memberReadMap.get(msg.conversationId);
      if (!lastReadAt || msg.createdAt <= lastReadAt) continue;
      if (hiddenByConv.get(msg.conversationId)?.has(msg.id)) continue;
      const clearedAt = dmClearedMap.get(msg.conversationId);
      if (clearedAt && msg.createdAt <= clearedAt) continue;
      unreadMap.set(msg.conversationId, (unreadMap.get(msg.conversationId) ?? 0) + 1);
    }

    const nowMs = Date.now();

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

        const peerOnline = isUserOnline(peerProfile?.lastSeenAt, nowMs);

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
          peerLastSeenAt: isDm ? peerProfile?.lastSeenAt?.toISOString() ?? null : null,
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
    const totalUnread = countInboxUnread(conversations);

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
