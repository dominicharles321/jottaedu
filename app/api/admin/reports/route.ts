import { NextResponse } from 'next/server';
import { requireAdmin, logAdminAction } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import {
  type ModerationReportStatusValue,
  type RawModerationReportRecord,
  type ReportTargetType,
  groupModerationReports,
  isAdminReportAction,
  isModerationReportStatus,
  isReportTargetType,
} from '@/lib/moderation';
import {
  listNoticeReports,
  updateNoticeReportsStatus,
} from '@/lib/reportsServer';
import type { AssignableCampusRole, CampusBadgeRole } from '@/lib/roles';
import {
  readCampusRoleMap,
  removeCampusRoleAssignment,
} from '@/lib/rolesServer';
import { isMissingSchemaError } from '@/lib/security';

export const dynamic = 'force-dynamic';

type StatusFilter = ModerationReportStatusValue | 'ALL';

function parseStatusFilter(value: string | null): StatusFilter {
  if (value === 'REVIEWED' || value === 'DISMISSED' || value === 'ALL') return value;
  return 'OPEN';
}

function isAssignableRole(value: unknown): value is AssignableCampusRole {
  return value === 'COURSE_REP' || value === 'REPORTER';
}

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const url = new URL(request.url);
    const statusFilter = parseStatusFilter(url.searchParams.get('status'));

    const [contentReports, noticeReports, roleMap] = await Promise.all([
      db.contentReport
        .findMany({
          orderBy: { createdAt: 'desc' },
          take: 250,
          select: {
            id: true,
            reporterId: true,
            targetType: true,
            targetId: true,
            reason: true,
            details: true,
            status: true,
            createdAt: true,
          },
        })
        .catch((error: unknown) => {
          if (isMissingSchemaError(error)) return [];
          throw error;
        }),
      listNoticeReports(),
      readCampusRoleMap(),
    ]);

    const normalized: RawModerationReportRecord[] = [
      ...contentReports.map((row) => ({
        id: row.id,
        reporterId: row.reporterId,
        targetType: row.targetType as ReportTargetType,
        targetId: row.targetId,
        reason: row.reason,
        details: row.details ?? null,
        status: isModerationReportStatus(row.status) ? row.status : 'OPEN',
        createdAt:
          row.createdAt instanceof Date
            ? row.createdAt.toISOString()
            : String(row.createdAt),
      })),
      ...noticeReports.map((row) => ({
        id: row.id,
        reporterId: row.reporterId,
        targetType: 'CAMPUS_UPDATE' as const,
        targetId: row.targetId,
        reason: row.reason,
        details: row.details ?? null,
        status: row.status,
        createdAt: row.createdAt,
      })),
    ];

    const allGroups = groupModerationReports(normalized);
    const counts = {
      open: allGroups.filter((g) => g.status === 'OPEN').length,
      reviewed: allGroups.filter((g) => g.status === 'REVIEWED').length,
      dismissed: allGroups.filter((g) => g.status === 'DISMISSED').length,
      total: allGroups.length,
    };

    const visibleGroups =
      statusFilter === 'ALL'
        ? allGroups
        : allGroups.filter((group) => group.status === statusFilter);

    const yardIds = visibleGroups
      .filter((g) => g.targetType === 'YARD_MESSAGE')
      .map((g) => g.targetId);
    const noticeIds = visibleGroups
      .filter((g) => g.targetType === 'CAMPUS_UPDATE')
      .map((g) => g.targetId);
    const chatIds = visibleGroups
      .filter((g) => g.targetType === 'CHAT_MESSAGE')
      .map((g) => g.targetId);
    const userTargetIds = visibleGroups
      .filter((g) => g.targetType === 'USER')
      .map((g) => g.targetId);

    const [yardRows, noticeRows, chatRows] = await Promise.all([
      yardIds.length > 0
        ? db.yardMessage
            .findMany({
              where: { id: { in: yardIds } },
              select: {
                id: true,
                userId: true,
                nickname: true,
                schoolShort: true,
                level: true,
                content: true,
                tag: true,
                isDeleted: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : [],
      noticeIds.length > 0
        ? db.campusUpdate
            .findMany({
              where: { id: { in: noticeIds } },
              select: {
                id: true,
                authorId: true,
                source: true,
                schoolShort: true,
                category: true,
                title: true,
                summary: true,
                isPublished: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : [],
      chatIds.length > 0
        ? db.chatMessage
            .findMany({
              where: { id: { in: chatIds } },
              select: {
                id: true,
                senderId: true,
                content: true,
                isDeleted: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : [],
    ]);

    const yardMap = new Map(yardRows.map((row) => [row.id, row]));
    const noticeMap = new Map(noticeRows.map((row) => [row.id, row]));
    const chatMap = new Map(chatRows.map((row) => [row.id, row]));

    const userIdsToLoad = new Set<string>(userTargetIds);
    for (const group of visibleGroups) {
      for (const entry of group.entries) {
        if (entry.reporterId) userIdsToLoad.add(entry.reporterId);
      }
    }
    for (const row of yardRows) {
      if (row.userId) userIdsToLoad.add(row.userId);
    }
    for (const row of noticeRows) {
      if (row.authorId) userIdsToLoad.add(row.authorId);
    }
    for (const row of chatRows) {
      if (row.senderId) userIdsToLoad.add(row.senderId);
    }

    const profiles =
      userIdsToLoad.size > 0
        ? await db.profile
            .findMany({
              where: { userId: { in: Array.from(userIdsToLoad) } },
              select: {
                userId: true,
                nickname: true,
                department: true,
                level: true,
                school: { select: { shortName: true } },
              },
            })
            .catch(() => [])
        : [];

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));

    const items = visibleGroups.map((group) => {
      let authorUserId: string | null = null;
      let authorNickname = 'Unknown';
      let authorSchool = '';
      let authorMeta = '';
      let previewTitle: string | null = null;
      let previewText = '';
      let isHidden = false;
      let targetMissing = false;

      if (group.targetType === 'YARD_MESSAGE') {
        const post = yardMap.get(group.targetId);
        if (!post) {
          targetMissing = true;
          previewText = 'Post no longer available.';
        } else {
          authorUserId = post.userId ?? null;
          authorNickname = post.nickname;
          authorSchool = post.schoolShort;
          authorMeta = [post.schoolShort, post.level, post.tag ? `Tag: ${post.tag}` : '']
            .filter(Boolean)
            .join(' · ');
          previewText = post.content;
          isHidden = Boolean(post.isDeleted);
        }
      } else if (group.targetType === 'CAMPUS_UPDATE') {
        const notice = noticeMap.get(group.targetId);
        if (!notice) {
          targetMissing = true;
          previewText = 'Campus notice no longer available.';
        } else {
          const authorProfile = notice.authorId ? profileMap.get(notice.authorId) : null;
          authorUserId = notice.authorId ?? null;
          authorNickname = authorProfile?.nickname ?? notice.source;
          authorSchool = notice.schoolShort;
          authorMeta = [notice.schoolShort, notice.category, notice.source]
            .filter(Boolean)
            .join(' · ');
          previewTitle = notice.title;
          previewText = notice.summary;
          isHidden = !notice.isPublished;
        }
      } else if (group.targetType === 'CHAT_MESSAGE') {
        const msg = chatMap.get(group.targetId);
        if (!msg) {
          targetMissing = true;
          previewText = 'Chat message no longer available.';
        } else {
          const senderProfile = msg.senderId ? profileMap.get(msg.senderId) : null;
          authorUserId = msg.senderId ?? null;
          authorNickname = senderProfile?.nickname ?? 'Student';
          authorSchool = senderProfile?.school?.shortName ?? '';
          authorMeta = [authorSchool, 'Direct / Room Chat'].filter(Boolean).join(' · ');
          previewText = msg.content;
          isHidden = Boolean(msg.isDeleted);
        }
      } else if (group.targetType === 'USER') {
        const profile = profileMap.get(group.targetId);
        authorUserId = group.targetId;
        if (!profile) {
          targetMissing = true;
          previewText = 'Student profile unavailable.';
        } else {
          authorNickname = profile.nickname;
          authorSchool = profile.school?.shortName ?? '';
          authorMeta = [authorSchool, profile.department, profile.level]
            .filter(Boolean)
            .join(' · ');
          previewText = `Reported student profile @${profile.nickname}`;
        }
      }

      const assignment = authorUserId ? roleMap.get(authorUserId) ?? null : null;
      const activeBadgeRoles: CampusBadgeRole[] = assignment
        ? (assignment.roles.length > 0 ? assignment.roles : [assignment.role])
        : [];

      return {
        groupKey: group.groupKey,
        targetType: group.targetType,
        targetId: group.targetId,
        status: group.status,
        reportCount: group.reportCount,
        distinctReporterCount: group.distinctReporterCount,
        openCount: group.openCount,
        latestCreatedAt: group.latestCreatedAt,
        targetMissing,
        isHidden,
        authorUserId,
        authorNickname,
        authorSchool,
        authorMeta,
        activeBadgeRoles,
        previewTitle,
        previewText,
        reports: group.entries.map((entry) => ({
          id: entry.id,
          reporterNickname: profileMap.get(entry.reporterId)?.nickname ?? 'Student',
          reason: entry.reason,
          details: entry.details,
          status: entry.status,
          createdAt: entry.createdAt,
        })),
      };
    });

    return NextResponse.json({ items, counts });
  } catch (error) {
    console.error('Admin reports GET error:', error);
    return NextResponse.json({ error: 'Could not load reports queue.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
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
  const targetType = input.targetType;
  const targetId = typeof input.targetId === 'string' ? input.targetId.trim() : '';
  const action = input.action;
  const roleToRevoke = isAssignableRole(input.roleToRevoke) ? input.roleToRevoke : null;

  if (!isReportTargetType(targetType)) {
    return NextResponse.json({ error: 'Invalid report target type.' }, { status: 400 });
  }
  if (!targetId || targetId.length > 64) {
    return NextResponse.json({ error: 'Invalid target ID.' }, { status: 400 });
  }
  if (!isAdminReportAction(action)) {
    return NextResponse.json({ error: 'Invalid moderation action.' }, { status: 400 });
  }

  const markReports = async (nextStatus: ModerationReportStatusValue) => {
    if (targetType === 'CAMPUS_UPDATE') {
      return updateNoticeReportsStatus({
        targetId,
        nextStatus,
        resolvedBy: admin.email,
      });
    }
    const res = await db.contentReport.updateMany({
      where: {
        targetType,
        targetId,
        status: 'OPEN',
      },
      data: {
        status: nextStatus,
        resolvedBy: admin.email,
        resolvedAt: new Date(),
      },
    });
    return res.count;
  };

  try {
    if (action === 'DISMISS') {
      const updated = await markReports('DISMISSED');
      await logAdminAction(admin.email, 'REPORT_DISMISSED', targetId, { targetType, updated });
      return NextResponse.json({ ok: true, action, updated });
    }

    if (action === 'RESOLVE') {
      const updated = await markReports('REVIEWED');
      await logAdminAction(admin.email, 'REPORT_RESOLVED', targetId, { targetType, updated });
      return NextResponse.json({ ok: true, action, updated });
    }

    if (action === 'HIDE_CONTENT') {
      if (targetType === 'YARD_MESSAGE') {
        await db.yardMessage.updateMany({
          where: { id: targetId },
          data: { isDeleted: true },
        });
      } else if (targetType === 'CAMPUS_UPDATE') {
        await db.campusUpdate.updateMany({
          where: { id: targetId },
          data: { isPublished: false },
        });
      } else if (targetType === 'CHAT_MESSAGE') {
        await db.chatMessage.updateMany({
          where: { id: targetId },
          data: { isDeleted: true, deletedBy: 'ADMIN_MODERATION' },
        });
      } else {
        return NextResponse.json(
          { error: 'Profiles cannot be hidden as content. Revoke their badge or dismiss.' },
          { status: 400 }
        );
      }

      const updated = await markReports('REVIEWED');
      await logAdminAction(admin.email, 'REPORT_CONTENT_HIDDEN', targetId, {
        targetType,
        updated,
      });
      return NextResponse.json({ ok: true, action, updated, isHidden: true });
    }

    if (action === 'RESTORE_CONTENT') {
      if (targetType === 'YARD_MESSAGE') {
        await db.yardMessage.updateMany({
          where: { id: targetId },
          data: { isDeleted: false },
        });
      } else if (targetType === 'CAMPUS_UPDATE') {
        await db.campusUpdate.updateMany({
          where: { id: targetId },
          data: { isPublished: true },
        });
      } else if (targetType === 'CHAT_MESSAGE') {
        await db.chatMessage.updateMany({
          where: { id: targetId },
          data: { isDeleted: false, deletedBy: null },
        });
      } else {
        return NextResponse.json(
          { error: 'Profiles cannot be restored as content.' },
          { status: 400 }
        );
      }

      const updated = await markReports('REVIEWED');
      await logAdminAction(admin.email, 'REPORT_CONTENT_RESTORED', targetId, {
        targetType,
        updated,
      });
      return NextResponse.json({ ok: true, action, updated, isHidden: false });
    }

    // action === 'REVOKE_BADGE'
    let authorUserId: string | null = null;
    if (targetType === 'USER') {
      authorUserId = targetId;
    } else if (targetType === 'YARD_MESSAGE') {
      const post = await db.yardMessage
        .findUnique({ where: { id: targetId }, select: { userId: true } })
        .catch(() => null);
      authorUserId = post?.userId ?? null;
    } else if (targetType === 'CAMPUS_UPDATE') {
      const notice = await db.campusUpdate
        .findUnique({ where: { id: targetId }, select: { authorId: true } })
        .catch(() => null);
      authorUserId = notice?.authorId ?? null;
    } else if (targetType === 'CHAT_MESSAGE') {
      const msg = await db.chatMessage
        .findUnique({ where: { id: targetId }, select: { senderId: true } })
        .catch(() => null);
      authorUserId = msg?.senderId ?? null;
    }

    if (!authorUserId) {
      return NextResponse.json({ error: 'Could not identify the author account.' }, { status: 404 });
    }

    const result = await removeCampusRoleAssignment(authorUserId, roleToRevoke);
    if (!result.removed) {
      return NextResponse.json(
        { error: 'This student does not currently hold an assignable campus badge.' },
        { status: 404 }
      );
    }

    await logAdminAction(admin.email, 'REPORT_BADGE_REVOKED', authorUserId, {
      targetType,
      targetId,
      roleToRevoke: roleToRevoke ?? 'ALL',
      nickname: result.removed.nickname,
    });

    const updatedAssignment =
      result.assignments.find((item) => item.userId === authorUserId) ?? null;

    return NextResponse.json({
      ok: true,
      action,
      revokedFrom: result.removed.nickname,
      remainingRoles: updatedAssignment ? updatedAssignment.roles : [],
    });
  } catch (error) {
    console.error('Admin reports PATCH error:', error);
    return NextResponse.json({ error: 'Could not update report.' }, { status: 500 });
  }
}
