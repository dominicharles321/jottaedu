import type { CampusBadgeRole } from '@/lib/roles';

export type TabView = 'home' | 'yard' | 'blitz' | 'courses' | 'pass';

export interface School {
  id: string;
  short: string;
  name: string;
  points: number;
  badgeColor: string;
}

export interface ChatMessage {
  id: string;
  authorUserId?: string | null;
  avatarUrl?: string | null;
  nickname: string;
  school: string;
  level: string;
  isFounding: boolean;
  badgeRole?: CampusBadgeRole | null;
  badgeRoles?: CampusBadgeRole[];
  text: string;
  time: string;
  scope: 'all' | string;
  likes: number;
  hasLiked: boolean;
  reposts?: number;
  hasReposted?: boolean;
  poll?: {
    options: Array<{ label: string; votes: number }>;
    totalVotes: number;
    userVote: number | null;
  } | null;
  imageUrl?: string | null;
  tag?: string | null;
  replyCount?: number;
  trendScore?: number;
  createdAt?: string;
  isMine?: boolean;
  canDelete?: boolean;
  pending?: boolean;
  replies: ChatMessage[];
}

export interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  level: string;
  scope: string;
  meta: string;
  isFree: boolean;
  topicCount: number;
  isNational?: boolean;
  schoolShort?: string | null;
  department?: string;
}

export interface BlitzCard {
  id: string;
  tag: string;
  statement: string;
  isFact: boolean;
  rightMsg: string;
  wrongMsg: string;
}

export interface PollOption {
  label: string;
  votes: number;
}

export interface PollData {
  id: string;
  question: string;
  options: PollOption[];
  userVote: number | null;
}

export interface CurrentUserProfile {
  nickname: string;
  bio?: string;
  avatarUrl?: string | null;
  schoolId: string;
  schoolShort: string;
  department: string;
  level: 'L100' | 'L200' | 'L300' | 'L400';
  schoolLocked?: boolean;
  levelLocked?: boolean;
  isFoundingMember: boolean;
  streakDays: number;
  carryoverShield: number;
  totalPoints: number;
  levelChangesRemaining?: number;
  lastSeenAt?: string | null;
}

export interface CurrentUserAssignedRole {
  role: 'COURSE_REP' | 'REPORTER';
  roles?: Array<'COURSE_REP' | 'REPORTER'>;
  schoolShort: string;
  department: string;
  level: string;
  label: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  role: 'STUDENT' | 'ADMIN';
  badgeRole?: CampusBadgeRole | null;
  badgeRoles?: CampusBadgeRole[];
  assignedRole?: CurrentUserAssignedRole | null;
  canPostUpdates?: boolean;
  hasProfile: boolean;
  passStatus: {
    hasActivePass: boolean;
    plan: 'MONTHLY' | 'SEMESTER' | 'STUDY_GROUP' | null;
    until: string | null;
    deviceLocked: boolean;
    movesUsed: number | null;
    movesRemaining: number | null;
  };
  profile: CurrentUserProfile | null;
}

export interface CampusUpdateRecord {
  id: string;
  schoolShort: string;
  source: string;
  badgeRole?: CampusBadgeRole | null;
  category: 'EXAM' | 'DEADLINE' | 'CAMPUS' | 'LIBRARY';
  title: string;
  summary: string;
  isPinned: boolean;
  likes: number;
  hasLiked: boolean;
  hasBookmarked: boolean;
  createdAt: string;
}

export interface CommunityPreview {
  id: string;
  type: 'DM' | 'UNIVERSITY' | 'DEPARTMENT' | 'COURSE' | 'STUDY_GROUP';
  title: string;
  schoolShort: string | null;
  courseCode: string | null;
  description: string;
  memberCount: number;
  messageCount: number;
}

export interface BootstrapData {
  schools: Array<{ id: string; shortName: string; fullName: string; points: number }>;
  courses: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    level: string;
    isNational: boolean;
    schoolShort?: string | null;
    department?: string;
    topicCount: number;
    topics: Array<{ isFreePreview: boolean }>;
  }>;
  messages: Array<{
    id: string;
    authorUserId?: string | null;
    avatarUrl?: string | null;
    nickname: string;
    schoolShort: string;
    level: string;
    isFounding: boolean;
    badgeRole?: CampusBadgeRole | null;
    badgeRoles?: CampusBadgeRole[];
    content: string;
    imageUrl?: string | null;
    tag?: string | null;
    createdAt: string;
    likes: number;
    hasLiked: boolean;
    reposts?: number;
    hasReposted?: boolean;
    poll?: {
      options: Array<{ label: string; votes: number }>;
      totalVotes: number;
      userVote: number | null;
    } | null;
    replies: Array<{
      id: string;
      authorUserId?: string | null;
      avatarUrl?: string | null;
      badgeRole?: CampusBadgeRole | null;
      badgeRoles?: CampusBadgeRole[];
      nickname: string;
      schoolShort: string;
      level: string;
      isFounding: boolean;
      content: string;
      createdAt: string;
      likes: number;
      hasLiked: boolean;
      replies: Array<{
        id: string;
        authorUserId?: string | null;
        avatarUrl?: string | null;
        badgeRole?: CampusBadgeRole | null;
        badgeRoles?: CampusBadgeRole[];
        nickname: string;
        schoolShort: string;
        level: string;
        isFounding: boolean;
        content: string;
        createdAt: string;
        likes: number;
        hasLiked: boolean;
        replies: [];
      }>;
    }>;
  }>;
  yardMediaDbReady?: boolean;
  campusUpdates?: CampusUpdateRecord[];
  updatesDbReady?: boolean;
  communityPreviews?: CommunityPreview[];
  blitzCards: BlitzCard[];
  poll: { id: string; question: string; options: PollOption[]; userVote: number | null } | null;
  blitzState: { playedIds: string[]; correctIds: string[] };
  nextResetIso: string;
  foundingSeatsLeft: number;
  currentUser: CurrentUser | null;
}
