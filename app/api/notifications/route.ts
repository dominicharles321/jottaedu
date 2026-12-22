import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { BLITZ_POINTS_PER_CORRECT } from '@/lib/blitzConstants';
import { getJottaDayKey } from '@/lib/jottaDay';
import { readUserInboxNotifications } from '@/lib/notify';
import { checkAndRecordRateLimit, formatRelativeTime } from '@/lib/security';
import { formatMessagePreview } from '@/lib/yard/chatFormat';
import { notifReadSettingKey } from '@/lib/yard/postMeta';

export const dynamic = 'force-dynamic';

interface ServerNotification {
  id: string;
  category: 'academic' | 'yard';
  kind: 'dm' | 'reply' | 'notice' | 'blitz' | 'payment';
  title: string;
  body: string;
  time: string;
  createdAt: string;
  read: boolean;
  targetTab: 'home' | 'yard' | 'blitz' | 'courses' | 'pass';
  targetPostId?: string;
}

function parseReadIds(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const ids = (raw as { ids?: unknown }).ids;
  if (!Array.isArray(ids)) return [];
  return ids.filter((id): id is string => typeof id === 'string' && id.length <= 120).slice(-100);
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id ?? null;
    const dayKey = getJottaDayKey();

    let schoolShort: string | null = null;
    let readSet = new Set<string>();
    let dbPlayedTodayCount: number | null = null;
    let inboxItems: Awaited<ReturnType<typeof readUserInboxNotifications>> = [];

    if (userId) {
      const [profile, readSetting, attemptCount, persistedInbox] = await Promise.all([
        db.profile.findUnique({
          where: { userId },
          select: { school: { select: { shortName: true } } },
        }),
        db.systemSetting.findUnique({
          where: { key: notifReadSettingKey(userId) },
          select: { value: true },
        }),
        db.blitzAttempt.count({ where: { userId, dayKey } }).catch(() => 0),
        readUserInboxNotifications(userId),
      ]);
      schoolShort = profile?.school?.shortName ?? null;
      readSet = new Set(parseReadIds(readSetting?.value));
      dbPlayedTodayCount = attemptCount;
      inboxItems = persistedInbox;
    }

    const items: Array<ServerNotification & { sortMs: number }> = [];

    for (const inbox of inboxItems) {
      const createdAtDate = new Date(inbox.createdAt);
      const sortMs = Number.isFinite(createdAtDate.getTime()) ? createdAtDate.getTime() : Date.now();
      items.push({
        id: inbox.id,
        category: inbox.category,
        kind: inbox.kind,
        title: inbox.title,
        body: inbox.body,
        time: formatRelativeTime(createdAtDate),
        createdAt: inbox.createdAt,
        read: readSet.has(inbox.id),
        targetTab: inbox.targetTab,
        sortMs,
      });
    }

    // 1. Live Fact or Cap daily card reminder (DB-backed when signed in)
    let playedTodayCount = dbPlayedTodayCount ?? 0;
    if (dbPlayedTodayCount === null) {
      const blitzCookie = cookies().get('jotta_blitz')?.value;
      if (blitzCookie) {
        try {
          const parsed: unknown = JSON.parse(blitzCookie);
          if (
            parsed &&
            typeof parsed === 'object' &&
            'dayKey' in parsed &&
            parsed.dayKey === dayKey &&
            'playedIds' in parsed &&
            Array.isArray(parsed.playedIds)
          ) {
            playedTodayCount = parsed.playedIds.filter((id): id is string => typeof id === 'string').length;
          }
        } catch {
          // ignore malformed cookie
        }
      }
    }

    const totalBlitzCards = await db.blitzCard.count({ where: { isActive: true } });
    const remainingCards = Math.max(0, totalBlitzCards - playedTodayCount);
    if (remainingCards > 0) {
      const id = `blitz:${dayKey}:${remainingCards}`;
      items.push({
        id,
        category: 'academic',
        kind: 'blitz',
        title: `Fact or Cap: ${remainingCards} card${remainingCards === 1 ? '' : 's'} left today`,
        body: `Score +${BLITZ_POINTS_PER_CORRECT} PTS per right answer before 8:00 AM WAT to lift your university.`,
        time: 'Live',
        createdAt: new Date().toISOString(),
        read: readSet.has(id),
        targetTab: 'blitz',
        sortMs: Date.now() - 1000 * 60 * 5,
      });
    }

    // 2. Real campus notices from DB
    const updates = await db.campusUpdate
      .findMany({
        where: {
          isPublished: true,
          ...(schoolShort ? { OR: [{ schoolShort }, { schoolShort: 'ALL' }] } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 4,
        select: {
          id: true,
          title: true,
          summary: true,
          schoolShort: true,
          createdAt: true,
        },
      })
      .catch(() => []);

    for (const update of updates) {
      const id = `notice:${update.id}`;
      items.push({
        id,
        category: 'academic',
        kind: 'notice',
        title: update.title,
        body: update.summary.slice(0, 120),
        time: formatRelativeTime(update.createdAt),
        createdAt: update.createdAt.toISOString(),
        read: readSet.has(id),
        targetTab: 'home',
        sortMs: update.createdAt.getTime(),
      });
    }

    if (userId) {
      // 3. Real replies to this student's posts
      const recentReplies = await db.yardMessage.findMany({
        where: {
          isDeleted: false,
          topicId: null,
          userId: { not: userId },
          parent: { userId, isDeleted: false },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          parentId: true,
          nickname: true,
          content: true,
          createdAt: true,
        },
      });

      for (const reply of recentReplies) {
        const id = `reply:${reply.id}`;
        items.push({
          id,
          category: 'yard',
          kind: 'reply',
          title: `@${reply.nickname} replied to your post`,
          body: reply.content.slice(0, 120),
          time: formatRelativeTime(reply.createdAt),
          createdAt: reply.createdAt.toISOString(),
          read: readSet.has(id),
          targetTab: 'home',
          targetPostId: reply.parentId ?? undefined,
          sortMs: reply.createdAt.getTime(),
        });
      }

      // 4. Real unread DMs & active study room messages for this student
      const memberships = await db.conversationMember.findMany({
        where: { userId, conversation: { isActive: true } },
        select: {
          lastReadAt: true,
          conversation: {
            select: {
              id: true,
              type: true,
              title: true,
              messages: {
                where: {
                  isDeleted: false,
                  senderId: { not: userId },
                },
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  id: true,
                  content: true,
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
      });

      for (const membership of memberships) {
        const latest = membership.conversation.messages[0];
        if (!latest) continue;
        if (latest.createdAt.getTime() <= membership.lastReadAt.getTime()) continue;
        const senderNick = latest.sender.profile?.nickname ?? 'Classmate';
        const isDm = membership.conversation.type === 'DM';
        const id = `dm:${latest.id}`;
        items.push({
          id,
          category: 'yard',
          kind: 'dm',
          title: isDm
            ? `@${senderNick} sent you a message`
            : `New message in ${membership.conversation.title ?? 'Study Room'}`,
          body: `${isDm ? '' : `@${senderNick}: `}${formatMessagePreview(latest.content)}`,
          time: formatRelativeTime(latest.createdAt),
          createdAt: latest.createdAt.toISOString(),
          read: readSet.has(id),
          targetTab: 'yard',
          sortMs: latest.createdAt.getTime(),
        });
      }
    }

    items.sort((a, b) => b.sortMs - a.sortMs);
    const trimmed = items.slice(0, 20).map(({ sortMs: _omit, ...rest }) => rest);

    return NextResponse.json({
      notifications: trimmed,
      unreadCount: trimmed.filter((n) => !n.read).length,
    });
  } catch (error) {
    console.error('Notifications GET error:', error);
    return NextResponse.json({ error: 'Could not load notifications.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: 'Sign in to update notifications.' }, { status: 401 });
    }

    const rate = await checkAndRecordRateLimit(userId, 'notif_read', 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Slow down a moment.' }, { status: 429 });
    }

    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
    }
    const rawIds = (body as { ids?: unknown }).ids;
    if (!Array.isArray(rawIds)) {
      return NextResponse.json({ error: 'Provide notification IDs.' }, { status: 400 });
    }
    const newIds = rawIds
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 120)
      .slice(0, 50);

    const key = notifReadSettingKey(userId);
    const existing = await db.systemSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    const merged = Array.from(new Set([...parseReadIds(existing?.value), ...newIds])).slice(-100);

    await db.systemSetting.upsert({
      where: { key },
      create: { key, value: { ids: merged } as Prisma.InputJsonValue },
      update: { value: { ids: merged } as Prisma.InputJsonValue },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Notifications PATCH error:', error);
    return NextResponse.json({ error: 'Could not save read state.' }, { status: 500 });
  }
}
