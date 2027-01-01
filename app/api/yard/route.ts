import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, resolveIsAdminEmail } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkTextModeration } from '@/lib/moderation';
import {
  checkAndRecordRateLimit,
  formatLevelLabel,
  formatRelativeTime,
  isMissingSchemaError,
  sanitizePlainText,
} from '@/lib/security';
import { Prisma } from '@prisma/client';
import { computeTrendScore, normalizeYardTag } from '@/lib/yardMedia';
import { readAvatarUrl } from '@/lib/profileAvatar';
import {
  collectYardAuthorRefs,
  resolveAuthorAvatarLookup,
  type AuthorAvatarLookup,
} from '@/lib/yard/authorAvatars';
import {
  loadPostMetaMap,
  pollSettingKey,
  serializePollForViewer,
} from '@/lib/yard/postMeta';
import { getSchemaCapabilities } from '@/lib/schemaReady';
import {
  evaluateYardTagPermission,
  resolveBadgeRolesList,
  type CampusRoleAssignment,
} from '@/lib/roles';
import {
  readAdminUserIdSet,
  readCampusRoleMap,
  resolveAuthorBadgeRole,
  resolveAuthorBadgeRoles,
} from '@/lib/rolesServer';

export const dynamic = 'force-dynamic';

type RawYardReply = {
  id: string;
  userId?: string | null;
  nickname: string;
  schoolShort: string;
  level: string;
  isFounding: boolean;
  content: string;
  likes: number;
  likedBy: unknown;
  createdAt: Date;
  replies?: RawYardReply[];
};

type RawYardMessage = RawYardReply & {
  imageUrl?: string | null;
  tag?: string | null;
  replies: RawYardReply[];
};

function serializeReply(
  reply: RawYardReply,
  viewerKey: string | null,
  isAdminViewer: boolean,
  authorAvatars: AuthorAvatarLookup,
  campusRoleMap: ReadonlyMap<string, CampusRoleAssignment>,
  adminUserIds: ReadonlySet<string>
): Record<string, unknown> {
  const likedBy = Array.isArray(reply.likedBy) ? reply.likedBy : [];
  const resolvedUserId = authorAvatars.resolveUserId(reply.userId, reply.nickname);
  const isMine = Boolean(viewerKey && resolvedUserId && resolvedUserId === viewerKey);
  return {
    id: reply.id,
    authorUserId: resolvedUserId,
    avatarUrl: authorAvatars.resolveAvatarUrl(reply.userId, reply.nickname),
    badgeRole: resolveAuthorBadgeRole(resolvedUserId, campusRoleMap, adminUserIds),
    badgeRoles: resolveAuthorBadgeRoles(resolvedUserId, campusRoleMap, adminUserIds),
    nickname: reply.nickname,
    school: reply.schoolShort,
    level: reply.level,
    isFounding: reply.isFounding,
    text: reply.content,
    time: formatRelativeTime(reply.createdAt),
    createdAt: reply.createdAt,
    scope: reply.schoolShort,
    likes: reply.likes,
    hasLiked: Boolean(viewerKey && likedBy.includes(viewerKey)),
    isMine,
    canDelete: isMine || isAdminViewer,
    replies: Array.isArray(reply.replies)
      ? reply.replies.map((nested) =>
          serializeReply(
            nested,
            viewerKey,
            isAdminViewer,
            authorAvatars,
            campusRoleMap,
            adminUserIds
          )
        )
      : [],
  };
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const viewerKey = session?.user?.id ?? null;
    const isAdminViewer = Boolean(
      session?.user?.email && (await resolveIsAdminEmail(session.user.email))
    );

    const url = new URL(req.url);
    const tabParam = url.searchParams.get('tab') ?? 'trending';
    const tab = tabParam === 'photos' || tabParam === 'latest' ? tabParam : 'trending';
    const rawSchool = (url.searchParams.get('school') ?? 'ALL').trim().toUpperCase();
    const schoolFilter = rawSchool && rawSchool !== 'ALL' && rawSchool.length <= 16 ? rawSchool : null;
    const rawTag = (url.searchParams.get('tag') ?? 'ALL').trim().toLowerCase();
    const tagFilter = rawTag !== 'all' ? normalizeYardTag(rawTag) : null;
    const parsedLimit = Number(url.searchParams.get('limit') ?? '40');
    const limit = Number.isFinite(parsedLimit) ? Math.min(60, Math.max(1, Math.floor(parsedLimit))) : 40;

    const caps = await getSchemaCapabilities();
    let mediaDbReady = caps.hasYardMediaColumns;
    let rows: RawYardMessage[] = [];

    if (!caps.hasYardMediaColumns) {
      if (tab === 'photos') {
        return NextResponse.json({
          posts: [],
          mediaDbReady: false,
          fetchedAt: new Date().toISOString(),
        });
      }
      const fallbackRows = await db.yardMessage.findMany({
        where: {
          isDeleted: false,
          topicId: null,
          parentId: null,
          ...(schoolFilter ? { schoolShort: schoolFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: Math.max(limit, 50),
        select: {
          id: true,
          userId: true,
          nickname: true,
          schoolShort: true,
          level: true,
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
              nickname: true,
              schoolShort: true,
              level: true,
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
                  nickname: true,
                  schoolShort: true,
                  level: true,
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
      rows = fallbackRows.map((row) => ({ ...row, imageUrl: null, tag: null }));
    } else try {
      rows = (await db.yardMessage.findMany({
        where: {
          isDeleted: false,
          topicId: null,
          parentId: null,
          ...(schoolFilter ? { schoolShort: schoolFilter } : {}),
          ...(tagFilter ? { tag: tagFilter } : {}),
          ...(tab === 'photos' ? { imageUrl: { not: null } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: Math.max(limit, 50),
        select: {
          id: true,
          userId: true,
          nickname: true,
          schoolShort: true,
          level: true,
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
              nickname: true,
              schoolShort: true,
              level: true,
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
                  nickname: true,
                  schoolShort: true,
                  level: true,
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
      })) as RawYardMessage[];
    } catch (error) {
      if (!isMissingSchemaError(error)) throw error;
      mediaDbReady = false;
      if (tab === 'photos' || tagFilter) {
        return NextResponse.json({
          posts: [],
          mediaDbReady: false,
          fetchedAt: new Date().toISOString(),
        });
      }
      rows = (await db.yardMessage.findMany({
        where: {
          isDeleted: false,
          topicId: null,
          parentId: null,
          ...(schoolFilter ? { schoolShort: schoolFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: Math.max(limit, 50),
        select: {
          id: true,
          userId: true,
          nickname: true,
          schoolShort: true,
          level: true,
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
              nickname: true,
              schoolShort: true,
              level: true,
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
                  nickname: true,
                  schoolShort: true,
                  level: true,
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
      })) as RawYardMessage[];
    }

    const nowMs = Date.now();
    const [metaMap, authorAvatars, campusRoleMap, adminUserIds] = await Promise.all([
      loadPostMetaMap(
        rows.map((row) => row.id),
        viewerKey
      ),
      resolveAuthorAvatarLookup(collectYardAuthorRefs(rows)),
      readCampusRoleMap(),
      readAdminUserIdSet(),
    ]);
    const serialized = rows.map((row) => {
      const likedBy = Array.isArray(row.likedBy) ? row.likedBy : [];
      const meta = metaMap.get(row.id);
      const replyCount = row.replies.reduce(
        (sum, r) => sum + 1 + (Array.isArray(r.replies) ? r.replies.length : 0),
        0
      );
      const imageUrl = row.imageUrl ?? null;
      const trendScore = computeTrendScore({
        likes: row.likes,
        replyCount,
        hasImage: Boolean(imageUrl),
        createdAt: row.createdAt,
        nowMs,
      });
      const resolvedAuthorId = authorAvatars.resolveUserId(row.userId, row.nickname);
      const isMine = Boolean(viewerKey && resolvedAuthorId && resolvedAuthorId === viewerKey);
      return {
        id: row.id,
        authorUserId: resolvedAuthorId,
        avatarUrl: authorAvatars.resolveAvatarUrl(row.userId, row.nickname),
        badgeRole: resolveAuthorBadgeRole(resolvedAuthorId, campusRoleMap, adminUserIds),
        badgeRoles: resolveAuthorBadgeRoles(resolvedAuthorId, campusRoleMap, adminUserIds),
        nickname: row.nickname,
        school: row.schoolShort,
        level: row.level,
        isFounding: row.isFounding,
        text: row.content,
        imageUrl,
        tag: row.tag ?? null,
        time: formatRelativeTime(row.createdAt),
        createdAt: row.createdAt,
        scope: row.schoolShort,
        likes: row.likes,
        hasLiked: Boolean(viewerKey && likedBy.includes(viewerKey)),
        isMine,
        canDelete: isMine || isAdminViewer,
        reposts: meta?.reposts ?? 0,
        hasReposted: meta?.hasReposted ?? false,
        poll: meta?.poll ?? null,
        replyCount,
        trendScore,
        replies: row.replies.map((reply) =>
          serializeReply(
            reply,
            viewerKey,
            isAdminViewer,
            authorAvatars,
            campusRoleMap,
            adminUserIds
          )
        ),
      };
    });

    if (tab === 'trending') {
      serialized.sort((a, b) => b.trendScore - a.trendScore);
    }

    return NextResponse.json({
      posts: serialized.slice(0, limit),
      mediaDbReady,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Yard GET error:', error);
    return NextResponse.json({ error: 'Could not load The Yard right now.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to post or reply in The Yard.' },
        { status: 401 }
      );
    }

    const [profile, rate, body] = await Promise.all([
      db.profile.findUnique({
        where: { userId },
        select: {
          userId: true,
          nickname: true,
          level: true,
          isFoundingMember: true,
          school: { select: { shortName: true } },
        },
      }),
      checkAndRecordRateLimit(userId, 'yard_post', 10, 60_000),
      req.json().catch(() => null) as Promise<unknown>,
    ]);
    if (!profile) {
      return NextResponse.json(
        { error: 'Complete your student profile before posting.' },
        { status: 403 }
      );
    }

    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'You are posting too fast. Please wait a minute before posting again.' },
        { status: 429 }
      );
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid message.' }, { status: 400 });
    }

    const input = body as Record<string, unknown>;
    const rawContent = typeof input.content === 'string' ? input.content : '';
    const content = sanitizePlainText(rawContent, 300);
    const parentId = input.parentId;
    if (parentId !== undefined && (typeof parentId !== 'string' || parentId.length > 64)) {
      return NextResponse.json({ error: 'Invalid reply target.' }, { status: 400 });
    }
    const rawMediaId = typeof input.mediaId === 'string' ? input.mediaId.trim() : '';
    const rawPostMode = typeof input.postMode === 'string' ? input.postMode.trim().toLowerCase() : 'post';
    const postMode: 'post' | 'question' | 'poll' =
      rawPostMode === 'question' || rawPostMode === 'poll' ? rawPostMode : 'post';
    const tag =
      typeof parentId !== 'string'
        ? postMode === 'question'
          ? 'question'
          : postMode === 'poll'
            ? 'poll'
            : normalizeYardTag(input.tag)
        : null;

    const isAdminAuthor = Boolean(
      session.user?.email && (await resolveIsAdminEmail(session.user.email))
    );
    const authorRoleMap = await readCampusRoleMap();
    const authorAssignment = authorRoleMap.get(profile.userId) ?? null;

    if (typeof parentId !== 'string' && postMode === 'post' && tag) {
      const tagPermission = evaluateYardTagPermission({
        isAdmin: isAdminAuthor,
        assignment: authorAssignment,
        tag,
      });
      if (!tagPermission.allowed) {
        return NextResponse.json(
          { error: tagPermission.reason ?? 'Your badge cannot post under this tab.' },
          { status: 403 }
        );
      }
    }

    let validatedPollOptions: string[] = [];
    if (postMode === 'poll' && typeof parentId !== 'string') {
      const rawOptions = Array.isArray(input.pollOptions) ? input.pollOptions : [];
      const cleaned = rawOptions
        .filter((item): item is string => typeof item === 'string')
        .map((item) => sanitizePlainText(item, 60))
        .filter(Boolean);
      const unique = Array.from(new Set(cleaned));
      if (unique.length < 2 || unique.length > 4) {
        return NextResponse.json(
          { error: 'Polls need 2 to 4 unique options.' },
          { status: 400 }
        );
      }
      if (!content) {
        return NextResponse.json(
          { error: 'Write a question for your poll.' },
          { status: 400 }
        );
      }
      if (unique.some((opt) => !checkTextModeration(opt).allowed)) {
        return NextResponse.json(
          { error: 'Links, phone numbers, and prohibited phrases are blocked in poll options.' },
          { status: 400 }
        );
      }
      validatedPollOptions = unique;
    }

    if (!content && !rawMediaId) {
      return NextResponse.json(
        { error: 'Write a caption or attach a photo to post.' },
        { status: 400 }
      );
    }
    if (content) {
      const mod = checkTextModeration(content);
      if (!mod.allowed) {
        return NextResponse.json(
          { error: mod.reason ?? 'This message cannot be published in The Yard.' },
          { status: 400 }
        );
      }
    }

    if (typeof parentId === 'string') {
      const parent = await db.yardMessage.findFirst({
        where: { id: parentId, isDeleted: false, topicId: null },
        select: { id: true },
      });
      if (!parent) {
        return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      }
      if (!content) {
        return NextResponse.json({ error: 'Reply must be 1 to 300 characters.' }, { status: 400 });
      }
    }

    let verifiedMediaId: string | null = null;
    let verifiedImageUrl: string | null = null;
    if (rawMediaId && typeof parentId !== 'string') {
      try {
        const media = await db.yardMedia.findUnique({
          where: { id: rawMediaId },
          select: { id: true, userId: true },
        });
        if (!media) {
          return NextResponse.json({ error: 'Uploaded photo was not found.' }, { status: 404 });
        }
        if (media.userId !== userId) {
          return NextResponse.json({ error: 'You can only attach your own uploaded photos.' }, { status: 403 });
        }
        verifiedMediaId = media.id;
        verifiedImageUrl = `/api/yard/media/${media.id}`;
      } catch (error) {
        if (isMissingSchemaError(error)) {
          return NextResponse.json(
            { error: 'Photo posts require applying the latest database migration first.' },
            { status: 503 }
          );
        }
        throw error;
      }
    }

    // Strictly server-derived identity: never trust client schoolShort, level, or nickname
    const schoolShort = profile.school.shortName;
    const level = formatLevelLabel(profile.level);
    const nickname = profile.nickname;

    let msg: {
      id: string;
      nickname: string;
      schoolShort: string;
      level: string;
      isFounding: boolean;
      content: string;
      imageUrl?: string | null;
      tag?: string | null;
      likes: number;
      createdAt: Date;
    };

    const [caps, authorAvatarUrl] = await Promise.all([
      getSchemaCapabilities(),
      readAvatarUrl(profile.userId),
    ]);
    if (!caps.hasYardMediaColumns && !verifiedImageUrl) {
      const id = randomUUID();
      const createdAt = new Date();
      await db.$executeRaw`
        INSERT INTO "YardMessage" (
          "id",
          "userId",
          "schoolShort",
          "level",
          "nickname",
          "content",
          "isFounding",
          "parentId",
          "likes",
          "isDeleted",
          "createdAt"
        ) VALUES (
          ${id},
          ${profile.userId},
          ${schoolShort},
          ${level},
          ${nickname},
          ${content},
          ${profile.isFoundingMember},
          ${typeof parentId === 'string' ? parentId : null},
          ${0},
          ${false},
          ${createdAt}
        )
      `;
      msg = {
        id,
        nickname,
        schoolShort,
        level,
        isFounding: profile.isFoundingMember,
        content,
        imageUrl: null,
        tag: null,
        likes: 0,
        createdAt,
      };
    } else {
      try {
        msg = await db.yardMessage.create({
          data: {
            userId: profile.userId,
            schoolShort,
            level,
            nickname,
            content,
            isFounding: profile.isFoundingMember,
            parentId: typeof parentId === 'string' ? parentId : null,
            ...(verifiedImageUrl ? { imageUrl: verifiedImageUrl, mediaId: verifiedMediaId } : {}),
            ...(tag && typeof parentId !== 'string' ? { tag } : {}),
          },
          select: {
            id: true,
            nickname: true,
            schoolShort: true,
            level: true,
            isFounding: true,
            content: true,
            imageUrl: true,
            tag: true,
            likes: true,
            createdAt: true,
          },
        });
      } catch (error) {
        if (!isMissingSchemaError(error) || verifiedImageUrl) throw error;
        const id = randomUUID();
        const createdAt = new Date();
        await db.$executeRaw`
          INSERT INTO "YardMessage" (
            "id",
            "userId",
            "schoolShort",
            "level",
            "nickname",
            "content",
            "isFounding",
            "parentId",
            "likes",
            "isDeleted",
            "createdAt"
          ) VALUES (
            ${id},
            ${profile.userId},
            ${schoolShort},
            ${level},
            ${nickname},
            ${content},
            ${profile.isFoundingMember},
            ${typeof parentId === 'string' ? parentId : null},
            ${0},
            ${false},
            ${createdAt}
          )
        `;
        msg = {
          id,
          nickname,
          schoolShort,
          level,
          isFounding: profile.isFoundingMember,
          content,
          imageUrl: null,
          tag: null,
          likes: 0,
          createdAt,
        };
      }
    }

    let savedPoll = null;
    if (validatedPollOptions.length >= 2) {
      const storedPoll = { options: validatedPollOptions, votes: {} as Record<string, number> };
      await db.systemSetting.upsert({
        where: { key: pollSettingKey(msg.id) },
        create: {
          key: pollSettingKey(msg.id),
          value: storedPoll as Prisma.InputJsonValue,
        },
        update: {
          value: storedPoll as Prisma.InputJsonValue,
        },
      });
      savedPoll = serializePollForViewer(storedPoll, profile.userId);
    }

    const authorBadgeRoles = resolveBadgeRolesList({
      isAdmin: isAdminAuthor,
      assignment: authorAssignment,
    });
    const authorBadgeRole = authorBadgeRoles[0] ?? null;

    return NextResponse.json(
      {
        message: {
          id: msg.id,
          authorUserId: profile.userId,
          avatarUrl: authorAvatarUrl,
          badgeRole: authorBadgeRole,
          badgeRoles: authorBadgeRoles,
          nickname: msg.nickname,
          schoolShort: msg.schoolShort,
          level: msg.level,
          isFounding: msg.isFounding,
          content: msg.content,
          imageUrl: msg.imageUrl ?? null,
          tag: msg.tag ?? null,
          likes: msg.likes,
          hasLiked: false,
          reposts: 0,
          hasReposted: false,
          poll: savedPoll,
          createdAt: msg.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Yard POST error:', error);
    return NextResponse.json({ error: 'Could not send message' }, { status: 500 });
  }
}
