import type { CampusBadgeRole } from '@/lib/roles';

export interface BriefPostCandidate {
  id: string;
  nickname: string;
  school: string;
  level?: string;
  text: string;
  time: string;
  tag?: string | null;
  badgeRole?: CampusBadgeRole | null;
  badgeRoles?: CampusBadgeRole[];
  createdAt?: string;
}

export interface BriefUpdateCandidate {
  id: string;
  schoolShort: string;
  source: string;
  badgeRole?: CampusBadgeRole | null;
  category: 'EXAM' | 'DEADLINE' | 'CAMPUS' | 'LIBRARY';
  title: string;
  summary: string;
  isPinned: boolean;
  createdAt: string;
}

export interface PinnedBriefItem {
  kind: 'next_lecture' | 'test_deadline' | 'notice';
  targetType: 'post' | 'update';
  id: string;
  label: string;
  title: string;
  authorLabel: string;
  timeLabel: string;
  badgeRole: CampusBadgeRole | null;
  isVerified: boolean;
}

export interface PinnedCampusBrief {
  nextLecture: PinnedBriefItem | null;
  testDeadline: PinnedBriefItem | null;
  primary: PinnedBriefItem | null;
}

function isOfficialOrRep(post: BriefPostCandidate): boolean {
  const roles = post.badgeRoles && post.badgeRoles.length > 0
    ? post.badgeRoles
    : post.badgeRole
      ? [post.badgeRole]
      : [];
  return roles.includes('OFFICIAL') || roles.includes('COURSE_REP');
}

function primaryBadge(post: BriefPostCandidate): CampusBadgeRole | null {
  const roles = post.badgeRoles && post.badgeRoles.length > 0
    ? post.badgeRoles
    : post.badgeRole
      ? [post.badgeRole]
      : [];
  if (roles.includes('COURSE_REP')) return 'COURSE_REP';
  if (roles.includes('OFFICIAL')) return 'OFFICIAL';
  if (roles.includes('REPORTER')) return 'REPORTER';
  return null;
}

function parseTimestamp(iso?: string): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

function shortAgeLabel(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'now';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function pickBestPost(
  posts: BriefPostCandidate[],
  schoolUpper: string,
  tag: 'next_lecture' | 'test_deadline'
): PinnedBriefItem | null {
  const matches = posts.filter(
    (post) =>
      post.tag === tag &&
      (post.school.toUpperCase() === schoolUpper || post.school.toUpperCase() === 'ALL')
  );
  if (matches.length === 0) return null;

  const ranked = [...matches].sort((a, b) => {
    const aVer = isOfficialOrRep(a) ? 0 : 1;
    const bVer = isOfficialOrRep(b) ? 0 : 1;
    if (aVer !== bVer) return aVer - bVer;
    return parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
  });

  const best = ranked[0];
  return {
    kind: tag,
    targetType: 'post',
    id: best.id,
    label: tag === 'next_lecture' ? 'Next Lecture' : 'Test / Deadline',
    title: best.text,
    authorLabel: `@${best.nickname}`,
    timeLabel: best.time,
    badgeRole: primaryBadge(best),
    isVerified: isOfficialOrRep(best),
  };
}

function pickBestUrgentNotice(
  updates: BriefUpdateCandidate[],
  schoolUpper: string
): PinnedBriefItem | null {
  const matches = updates.filter(
    (update) =>
      (update.category === 'EXAM' || update.category === 'DEADLINE' || update.isPinned) &&
      (update.schoolShort.toUpperCase() === schoolUpper ||
        update.schoolShort.toUpperCase() === 'ALL')
  );
  if (matches.length === 0) return null;

  const ranked = [...matches].sort((a, b) => {
    const aPin = a.isPinned ? 0 : 1;
    const bPin = b.isPinned ? 0 : 1;
    if (aPin !== bPin) return aPin - bPin;
    const aSchool = a.schoolShort.toUpperCase() === schoolUpper ? 0 : 1;
    const bSchool = b.schoolShort.toUpperCase() === schoolUpper ? 0 : 1;
    if (aSchool !== bSchool) return aSchool - bSchool;
    return parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt);
  });

  const best = ranked[0];
  return {
    kind: best.category === 'EXAM' || best.category === 'DEADLINE' ? 'test_deadline' : 'notice',
    targetType: 'update',
    id: best.id,
    label:
      best.category === 'EXAM'
        ? 'Exam Alert'
        : best.category === 'DEADLINE'
          ? 'Deadline Alert'
          : 'Pinned Notice',
    title: best.title,
    authorLabel: best.source,
    timeLabel: shortAgeLabel(best.createdAt),
    badgeRole: best.badgeRole ?? 'OFFICIAL',
    isVerified: true,
  };
}

export function selectPinnedCampusBrief(input: {
  schoolShort: string;
  posts: BriefPostCandidate[];
  updates: BriefUpdateCandidate[];
}): PinnedCampusBrief {
  const schoolUpper = input.schoolShort.trim().toUpperCase();
  const nextLecture = pickBestPost(input.posts, schoolUpper, 'next_lecture');
  const testPost = pickBestPost(input.posts, schoolUpper, 'test_deadline');
  const urgentNotice = pickBestUrgentNotice(input.updates, schoolUpper);
  const testDeadline = testPost ?? urgentNotice;

  return {
    nextLecture,
    testDeadline,
    primary: nextLecture ?? testDeadline ?? null,
  };
}
