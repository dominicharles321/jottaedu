'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { signIn, signOut, useSession } from 'next-auth/react';
import { useAppTheme } from '@/components/ThemeProvider';
import { OnboardingModal } from '@/components/OnboardingModal';
import { PassPanel } from '@/components/PassPanel';
import {
  BookOpen,
  Search,
  Calculator,
  Flame,
  ChevronRight,
  Lock,
  CheckCircle2,
  Camera,
  Trophy,
  MessageSquare,
  Shield,
  Zap,
  Home,
  Ticket,
  Send,
  ChevronDown,
  X,
  AlertTriangle,
  BarChart2,
  Crown,
  Check,
  Share2,
  Clock,
  Heart,
  MessageCircle,
  Sun,
  Moon,
  LogOut,
  UserRound,
  Bookmark,
  RefreshCw,
  Pin,
} from 'lucide-react';
import { ReplySheet } from '@/components/feed/ReplySheet';
import { HomeFeed, type ComposerSubmitOptions } from '@/components/home/HomeFeed';
import { YardTab, type DmTarget } from '@/components/yard/YardTab';
import { FactOrCapTab } from '@/components/blitz/FactOrCapTab';
import { CoursesTab } from '@/components/courses/CoursesTab';
import { CgpaCalculator, readStoredCgpaLabel } from '@/components/cgpa/CgpaCalculator';
import { AssignmentScannerModal } from '@/components/home/AssignmentScannerModal';
import { formatRelativeTime } from '@/lib/yardMedia';
import { computeCampusPulseScore } from '@/lib/roles';
import { filterCoursesForStudent } from '@/lib/courseFilter';
import {
  appendOptimisticReply,
  makeOptimisticId,
  preloadImageUrl,
  removeOptimisticPost,
  removeOptimisticReply,
  replaceOptimisticPost,
  replaceOptimisticReply,
} from '@/lib/yard/optimisticQueue';
import { AppHeader } from '@/components/shell/AppHeader';
import { BottomNav } from '@/components/shell/BottomNav';
import { DmToastBanner } from '@/components/shell/DmToastBanner';
import { NotificationsDrawer, type NotificationItem } from '@/components/shell/NotificationsDrawer';
import { SignInPromptSheet } from '@/components/shell/SignInPromptSheet';
import { shouldShowDmToast, type UnreadMessagePreview } from '@/lib/yard/dmToast';
import { ProfileSheet } from '@/components/profile/ProfileSheet';
import {
  StudentProfileModal,
  type StudentProfileTarget,
} from '@/components/profile/StudentProfileModal';
import { ReportModal } from '@/components/moderation/ReportModal';
import type { ReportTargetInput } from '@/lib/reportConstants';
import { BadgeApplyModal } from '@/components/profile/BadgeApplyModal';
import type {
  TabView,
  School,
  ChatMessage,
  Course,
  BlitzCard,
  PollOption,
  PollData,
  BootstrapData,
  CampusUpdateRecord,
  CommunityPreview,
} from '@/components/shell/types';

const SCHOOLS: School[] = [
  { id: 'unilag', short: 'UNILAG', name: 'University of Lagos', points: 14820, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
  { id: 'unn', short: 'UNN', name: 'University of Nigeria, Nsukka', points: 14390, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
  { id: 'oau', short: 'OAU', name: 'Obafemi Awolowo University', points: 12140, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
  { id: 'ui', short: 'UI', name: 'University of Ibadan', points: 10950, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
  { id: 'lasu', short: 'LASU', name: 'Lagos State University', points: 9640, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
  { id: 'uniben', short: 'UNIBEN', name: 'University of Benin', points: 8910, badgeColor: 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border-[var(--accent-cyan)]/30' },
];

const BLITZ_CARDS = [
  {
    id: 1,
    tag: 'PUH 101 • Epidemiology',
    statement: 'In Nigeria, drinking chilled water immediately after eating oily food causes Malaria.',
    isFact: false,
    rightMsg: 'Sharp! Malaria na mosquito dey carry am, no be cold water.',
    wrongMsg: 'Omo, lecturer go catch you for this one! Malaria comes from Anopheles mosquitoes.',
  },
  {
    id: 2,
    tag: 'GST 101 • Use of English',
    statement: '"Neither the lecturer nor the students WAS present in the hall" is grammatically correct.',
    isFact: false,
    rightMsg: 'First Class brain! With neither/nor, verb agrees with the closer noun ("students WERE").',
    wrongMsg: 'Gotcha! Closer subject is plural ("students"), so it must be WERE!',
  },
  {
    id: 3,
    tag: 'PUH 101 • Disease Control',
    statement: 'Incidence rate measures ONLY new cases of a disease over a specific time period.',
    isFact: true,
    rightMsg: 'Clean sheet! Never confuse Incidence (new cases) with Prevalence (all cases).',
    wrongMsg: 'Careful! Incidence = NEW cases only. Prevalence = old + new cases.',
  },
  {
    id: 4,
    tag: 'Campus Survival • CGPA',
    statement: 'A 3.49 CGPA on a Nigerian 5.0 grading scale earns you Second Class Upper (2.1).',
    isFact: false,
    rightMsg: 'Facts! 2.1 starts at 3.50. Missing by 0.01 hurts—every 1-unit course counts.',
    wrongMsg: 'Painful trap! 3.49 is Second Class Lower (2.2). 2.1 starts strictly at 3.50!',
  },
];



const DEFAULT_POLL: PollData = {
  id: '',
  question: 'Be honest: Have you opened any lecture note this week?',
  options: [
    { label: 'No, vibes & prayers only', votes: 68 },
    { label: 'Small small, 1 topic a day', votes: 24 },
    { label: 'I don finish the syllabus', votes: 8 },
  ],
  userVote: null,
};

const COURSES: Course[] = [];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'm1',
    nickname: 'tobi_greatife',
    school: 'OAU',
    level: '100L',
    isFounding: true,
    text: 'Abeg who don write GST 101 test? Dem say the questions tough die 😭',
    time: '2m ago',
    scope: 'OAU',
    likes: 8,
    hasLiked: false,
    replies: [],
  },
  {
    id: 'm2',
    nickname: 'amaka_med',
    school: 'UNN',
    level: '200L',
    isFounding: true,
    text: 'Check the 60-second gist under PUH 101, 3 questions from our test came straight from there!',
    time: '4m ago',
    scope: 'UNN',
    likes: 5,
    hasLiked: false,
    replies: [],
  },
  {
    id: 'm3',
    nickname: 'khalid_akoka',
    school: 'UNILAG',
    level: '100L',
    isFounding: false,
    text: 'UNILAG still #1 on Campus Wars 🏆 Nobody fit catch us this week!',
    time: '7m ago',
    scope: 'UNILAG',
    likes: 12,
    hasLiked: false,
    replies: [],
  },
];

const INITIAL_BLITZ_CARDS: BlitzCard[] = BLITZ_CARDS.map((card) => ({
  ...card,
  id: String(card.id),
}));

function updateMessageTree(
  messages: ChatMessage[],
  messageId: string,
  update: (message: ChatMessage) => ChatMessage
): ChatMessage[] {
  return messages.map((message) =>
    message.id === messageId
      ? update(message)
      : { ...message, replies: updateMessageTree(message.replies, messageId, update) }
  );
}

interface YardPostProps {
  message: ChatMessage;
  depth?: number;
  poppedLikeId: string | null;
  expandedReplyIds: string[];
  replyDrafts: Record<string, string>;
  replySubmittingIds: string[];
  onLike: (messageId: string) => void;
  onToggleReply: (messageId: string) => void;
  onReplyDraftChange: (messageId: string, value: string) => void;
  onReplySubmit: (event: React.FormEvent, parentId: string) => void;
}

function YardPost({
  message,
  depth = 0,
  poppedLikeId,
  expandedReplyIds,
  replyDrafts,
  replySubmittingIds,
  onLike,
  onToggleReply,
  onReplyDraftChange,
  onReplySubmit,
}: YardPostProps) {
  const isExpanded = expandedReplyIds.includes(message.id);

  return (
    <article className={`rounded-xl border border-[#22252C] bg-[#16181D] p-3 ${depth > 0 ? 'ml-3' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-extrabold text-[#F5F5F7]">@{message.nickname}</span>
          <span className="shrink-0 rounded border border-[#00D6C9]/25 bg-[#00D6C9]/10 px-1.5 py-0.5 text-xs font-bold text-[#00D6C9]">
            {message.school} • {message.level}
          </span>
          {message.isFounding && (
            <span title="Founding Member" aria-label="Founding Member">
              <Crown className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" strokeWidth={2} />
            </span>
          )}
        </div>
        <span className="shrink-0 text-xs text-[#6B7280]">{message.time}</span>
      </div>
      <p className="mt-2 break-words text-xs leading-relaxed text-[#C4C8D1]">{message.text}</p>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onLike(message.id)}
          aria-label={message.hasLiked ? 'Unlike post' : 'Like post'}
          aria-pressed={message.hasLiked}
          className={`inline-flex items-center gap-1 text-xs tabular-nums ${
            message.hasLiked ? 'text-[#FF5364]' : 'text-[#969BA7] hover:text-[#FF5364]'
          }`}
        >
          <Heart
            className={`h-4 w-4 transition-transform duration-200 ${
              poppedLikeId === message.id ? 'scale-125' : ''
            } ${message.hasLiked ? 'fill-rose-500 text-rose-500' : 'fill-none text-slate-400'}`}
            strokeWidth={2}
          />
          {message.likes}
        </button>
        <button
          type="button"
          onClick={() => onToggleReply(message.id)}
          aria-label={isExpanded ? 'Hide replies' : 'Show replies'}
          aria-expanded={isExpanded}
          className="inline-flex items-center gap-1 text-xs text-[#969BA7] hover:text-[#00D6C9]"
        >
          <MessageCircle className="h-4 w-4" strokeWidth={2} />
          <span className="tabular-nums">{message.replies.length}</span>
          Reply
        </button>
      </div>
      {isExpanded && (
        <div className="mt-3 space-y-2 border-l border-[#22252C] pl-2">
          {message.replies.map((reply) => (
            <YardPost
              key={reply.id}
              message={reply}
              depth={depth + 1}
              poppedLikeId={poppedLikeId}
              expandedReplyIds={expandedReplyIds}
              replyDrafts={replyDrafts}
              replySubmittingIds={replySubmittingIds}
              onLike={onLike}
              onToggleReply={onToggleReply}
              onReplyDraftChange={onReplyDraftChange}
              onReplySubmit={onReplySubmit}
            />
          ))}
          <form onSubmit={(event) => onReplySubmit(event, message.id)} className="flex gap-2">
            <input
              type="text"
              aria-label="Write a reply"
              value={replyDrafts[message.id] ?? ''}
              onChange={(event) => onReplyDraftChange(message.id, event.target.value)}
              placeholder="Write a reply..."
              className="min-w-0 flex-1 rounded-lg border border-[#22252C] bg-[var(--bg-control)] px-3 py-2 text-xs text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
            />
            <button
              type="submit"
              aria-label="Send reply"
              disabled={replySubmittingIds.includes(message.id)}
              className="rounded-lg bg-[#047857] px-3 text-white transition-colors hover:bg-[#065F46]"
            >
              <Send className="h-4 w-4" aria-hidden="true" strokeWidth={2} />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabView>('home');
  const hasSyncedInitialTabRef = useRef(false);
  const pendingInitialTabRef = useRef<TabView | null>(null);
  const [feedTab, setFeedTab] = useState<'foryou' | 'updates' | 'yard'>('foryou');
  const { isDarkMode, setIsDarkMode } = useAppTheme();
  const { data: session, status: sessionStatus } = useSession();
  const [selectedSchool, setSelectedSchool] = useState<School>(SCHOOLS[0]);
  const [schools, setSchools] = useState<School[]>(SCHOOLS);
  const [showSchoolModal, setShowSchoolModal] = useState(false);
  const [showProfileSheet, setShowProfileSheet] = useState(false);
  const [signInPromptReason, setSignInPromptReason] = useState<string | null>(null);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [bootstrapWarning, setBootstrapWarning] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [foundingSeatsLeft, setFoundingSeatsLeft] = useState(37);
  const [currentUser, setCurrentUser] = useState<BootstrapData['currentUser']>(null);
  const [bootstrapRevision, setBootstrapRevision] = useState(0);
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
  const [yardMediaDbReady, setYardMediaDbReady] = useState(true);
  const [campusUpdates, setCampusUpdates] = useState<CampusUpdateRecord[]>([]);
  const [updatesDbReady, setUpdatesDbReady] = useState(true);
  const [communityPreviews, setCommunityPreviews] = useState<CommunityPreview[]>([]);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  // Gamification state
  const [shieldPercent, setShieldPercent] = useState(34);
  const [streakDays, setStreakDays] = useState(4);
  const [userPoints, setUserPoints] = useState(85);

  // Campus Poll state
  const [pollChoice, setPollChoice] = useState<number | null>(null);
  const [poll, setPoll] = useState<PollData>(DEFAULT_POLL);
  const [pollWarning, setPollWarning] = useState('');
  const [pollSubmitting, setPollSubmitting] = useState(false);

  // Blitz Game state
  const [blitzIdx, setBlitzIdx] = useState(0);
  const [blitzResult, setBlitzResult] = useState<{ correct: boolean; msg: string } | null>(null);
  const [blitzCards, setBlitzCards] = useState<BlitzCard[]>(INITIAL_BLITZ_CARDS);
  const [playedIds, setPlayedIds] = useState<string[]>([]);
  const [correctIds, setCorrectIds] = useState<string[]>([]);
  const [blitzCompleted, setBlitzCompleted] = useState(false);
  const [nextResetIso, setNextResetIso] = useState('');
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  const [copiedResult, setCopiedResult] = useState(false);
  const [blitzWarning, setBlitzWarning] = useState('');
  const [blitzSubmitting, setBlitzSubmitting] = useState(false);
  const [blitzAwardedPoints, setBlitzAwardedPoints] = useState(0);

  // Campus Yard Chat state
  const [yardFilter, setYardFilter] = useState<'all' | 'myschool' | 'hot'>('myschool');
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [chatInput, setChatInput] = useState('');
  const [chatWarning, setChatWarning] = useState('');
  const chatSubmitting = false;
  const [expandedReplyIds, setExpandedReplyIds] = useState<string[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const replySubmittingIds: string[] = [];
  const [poppedLikeId, setPoppedLikeId] = useState<string | null>(null);
  const [freeMsgsLeft, setFreeMsgsLeft] = useState(3);

  // Courses state
  const [courses, setCourses] = useState<Course[]>(COURSES);
  const [level, setLevel] = useState<'100' | '200' | '300' | '400'>('100');
  const [searchQuery, setSearchQuery] = useState('');

  // Assignment Coach
  const [coachText, setCoachText] = useState('');
  const [coachSubject, setCoachSubject] = useState('General');
  const [coachAnswer, setCoachAnswer] = useState('');
  const [coachError, setCoachError] = useState('');
  const [coachSubmitting, setCoachSubmitting] = useState(false);
  const [coachImage, setCoachImage] = useState<File | null>(null);
  const [coachImageUrl, setCoachImageUrl] = useState('');
  const [coachRemainingToday, setCoachRemainingToday] = useState<number | null>(null);
  const [coachDailyLimit, setCoachDailyLimit] = useState<number | null>(null);
  const [coachAiConfigured, setCoachAiConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    if (!coachImage) {
      setCoachImageUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(coachImage);
    setCoachImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coachImage]);

  const [showCgpaOverlay, setShowCgpaOverlay] = useState(false);
  const [cgpaLabel, setCgpaLabel] = useState('4.73');
  const [showNotifications, setShowNotifications] = useState(false);
  const [yardUnreadCount, setYardUnreadCount] = useState(0);
  const [pendingDmTarget, setPendingDmTarget] = useState<DmTarget | null>(null);
  const [profileModalTarget, setProfileModalTarget] = useState<StudentProfileTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTargetInput | null>(null);
  const [showBadgeApply, setShowBadgeApply] = useState(false);
  const handleMessageAuthor = (author: DmTarget) => {
    setPendingDmTarget(author);
    setActiveTab('yard');
  };
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    setCgpaLabel(readStoredCgpaLabel());
  }, []);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { notifications?: NotificationItem[] };
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
    } catch {
      // keep existing notifications on transient error
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    if (!currentUser?.id) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [currentUser?.id, fetchNotifications]);

  useEffect(() => {
    if (showNotifications) {
      void fetchNotifications();
    }
  }, [showNotifications, fetchNotifications]);

  const [dmToast, setDmToast] = useState<UnreadMessagePreview | null>(null);
  const dmBaselineReadyRef = useRef(false);
  const seenDmToastIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!currentUser) {
      setYardUnreadCount(0);
      setDmToast(null);
      dmBaselineReadyRef.current = false;
      seenDmToastIdsRef.current.clear();
      return;
    }
    if (activeTab === 'yard') {
      setDmToast(null);
      return;
    }
    let active = true;
    const syncUnread = async () => {
      try {
        const res = await fetch('/api/yard/conversations?summary=1', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          totalUnread?: number;
          latestUnread?: UnreadMessagePreview | null;
        };
        if (!active) return;
        if (typeof data.totalUnread === 'number') {
          setYardUnreadCount(data.totalUnread);
        }
        const latest = data.latestUnread ?? null;
        if (!dmBaselineReadyRef.current) {
          // Record existing unread message on first load so stale backlog never pops up.
          if (latest?.messageId) {
            seenDmToastIdsRef.current.add(latest.messageId);
          }
          dmBaselineReadyRef.current = true;
          return;
        }
        if (
          shouldShowDmToast({
            activeTab,
            latestUnread: latest,
            baselineInitialized: dmBaselineReadyRef.current,
            seenMessageIds: seenDmToastIdsRef.current,
          }) &&
          latest
        ) {
          seenDmToastIdsRef.current.add(latest.messageId);
          setDmToast(latest);
        }
      } catch {
        // leave current count untouched on transient errors
      }
    };
    void syncUnread();
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncUnread();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncUnread();
      }
    }, 10_000);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.clearInterval(timer);
    };
  }, [activeTab, currentUser]);

  useEffect(() => {
    if (!showCoachModal || !currentUser) return;
    let active = true;
    const loadCoachStatus = async () => {
      try {
        const response = await fetch('/api/assignment', { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as {
          remainingToday?: number;
          dailyLimit?: number;
          aiConfigured?: boolean;
        };
        if (!active) return;
        if (typeof data.remainingToday === 'number') setCoachRemainingToday(data.remainingToday);
        if (typeof data.dailyLimit === 'number') setCoachDailyLimit(data.dailyLimit);
        if (typeof data.aiConfigured === 'boolean') setCoachAiConfigured(data.aiConfigured);
      } catch {
        // Leave existing allowance untouched on transient network errors.
      }
    };
    void loadCoachStatus();
    return () => {
      active = false;
    };
  }, [showCoachModal, currentUser]);

  const handleCoachReset = () => {
    setCoachText('');
    setCoachImage(null);
    setCoachAnswer('');
    setCoachError('');
  };

  const handleCoachSubmit = async () => {
    if (!requireAuth('Sign in with Google to scan assignments and get step-by-step explanations.')) {
      return;
    }
    const queryText = coachText.trim();
    if (!queryText && !coachImage) {
      setCoachError('Attach a clear photo or enter an assignment question first.');
      return;
    }

    setCoachSubmitting(true);
    setCoachAnswer('');
    setCoachError('');
    try {
      const formData = new FormData();
      formData.set('question', queryText);
      formData.set('subject', coachSubject);
      if (coachImage) formData.set('image', coachImage);
      const response = await fetch('/api/assignment', { method: 'POST', body: formData });
      const result = (await response.json().catch(() => ({}))) as {
        answer?: string;
        remainingToday?: number;
        dailyLimit?: number;
        error?: string;
      };
      if (typeof result.remainingToday === 'number') {
        setCoachRemainingToday(result.remainingToday);
      }
      if (typeof result.dailyLimit === 'number') {
        setCoachDailyLimit(result.dailyLimit);
      }
      if (!response.ok || !result.answer) {
        if (response.status === 401) {
          setSignInPromptReason(
            result.error ?? 'Sign in with Google to scan assignments and get step-by-step explanations.'
          );
          return;
        }
        if (response.status === 503 && /GEMINI_API_KEY/i.test(result.error ?? '')) {
          setCoachAiConfigured(false);
        }
        throw new Error(result.error ?? 'Assignment Coach is temporarily unavailable.');
      }
      setCoachAiConfigured(true);
      setCoachAnswer(result.answer);
    } catch (error) {
      setCoachError(error instanceof Error ? error.message : 'Assignment Coach is temporarily unavailable.');
    } finally {
      setCoachSubmitting(false);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
    if (
      requestedTab === 'pass' ||
      requestedTab === 'courses' ||
      requestedTab === 'yard' ||
      requestedTab === 'blitz'
    ) {
      pendingInitialTabRef.current = requestedTab;
      setActiveTab(requestedTab);
    } else {
      hasSyncedInitialTabRef.current = true;
      if (requestedTab === 'home') {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
    const refCode = params.get('ref')?.trim().replace(/^@/, '') ?? '';
    if (/^[a-zA-Z0-9_]{3,20}$/.test(refCode)) {
      try {
        window.localStorage.setItem('jotta-referral-code', refCode);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  useEffect(() => {
    if (pendingInitialTabRef.current !== null) {
      if (activeTab === pendingInitialTabRef.current) {
        pendingInitialTabRef.current = null;
        hasSyncedInitialTabRef.current = true;
      }
      return;
    }
    if (!hasSyncedInitialTabRef.current) return;
    const url = new URL(window.location.href);
    const currentParam = url.searchParams.get('tab');
    const desiredParam = activeTab === 'home' ? null : activeTab;
    if (currentParam === desiredParam) return;
    if (desiredParam) {
      url.searchParams.set('tab', desiredParam);
    } else {
      url.searchParams.delete('tab');
    }
    const nextRelative = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, '', nextRelative);
  }, [activeTab]);

  useEffect(() => {
    const handleStatsUpdate = (event: Event) => {
      const custom = event as CustomEvent<{
        totalPoints?: number;
        streakDays?: number;
        carryoverShield?: number;
      }>;
      const stats = custom.detail;
      if (!stats) return;
      if (typeof stats.totalPoints === 'number') setUserPoints(stats.totalPoints);
      if (typeof stats.streakDays === 'number') setStreakDays(stats.streakDays);
      if (typeof stats.carryoverShield === 'number') setShieldPercent(stats.carryoverShield);
    };
    window.addEventListener('jotta-stats-updated', handleStatsUpdate);
    return () => window.removeEventListener('jotta-stats-updated', handleStatsUpdate);
  }, []);

  useEffect(() => {
    if (!nextResetIso) return;
    const resetTimestamp = Date.parse(nextResetIso);
    if (!Number.isFinite(resetTimestamp)) return;

    const timer = window.setTimeout(
      () => window.location.reload(),
      Math.max(0, resetTimestamp - Date.now() + 1000)
    );
    return () => window.clearTimeout(timer);
  }, [nextResetIso]);

  // Hydrate immediately from last known client snapshot so returning from Courses/Yard feels instant
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('jotta-bootstrap-cache-v1');
      if (!raw) return;
      const cached = JSON.parse(raw) as {
        currentUser?: BootstrapData['currentUser'];
        schools?: School[];
        courses?: Course[];
        selectedSchoolId?: string;
        savedAt?: number;
      };
      if (cached.currentUser) {
        setCurrentUser((prev) => prev ?? cached.currentUser ?? null);
        const profile = cached.currentUser.profile;
        if (profile) {
          setLevel(profile.level.replace(/^L/, '') as '100' | '200' | '300' | '400');
          setStreakDays(profile.streakDays);
          setShieldPercent(profile.carryoverShield);
          setUserPoints(profile.totalPoints);
        }
      }
      if (Array.isArray(cached.schools) && cached.schools.length > 0) {
        setSchools(cached.schools);
        const match = cached.schools.find((s) => s.id === cached.selectedSchoolId);
        if (match) setSelectedSchool(match);
      }
      if (Array.isArray(cached.courses)) {
        setCourses(cached.courses);
      }
    } catch {
      // ignore malformed cache
    }
  }, []);

  useEffect(() => {
    // Wait until NextAuth finishes resolving the session cookie so we don't fetch /api/bootstrap twice
    if (sessionStatus === 'loading') return;
    let active = true;

    const loadBootstrap = async () => {
      try {
        const response = await fetch('/api/bootstrap', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Bootstrap request failed (${response.status}).`);
        const data = (await response.json()) as BootstrapData;
        if (!active) return;
        setCurrentUser(data.currentUser);

        const nextSchools = data.schools.map((school, index) => ({
          id: school.id,
          short: school.shortName,
          name: school.fullName,
          points: school.points,
          badgeColor: SCHOOLS[index % SCHOOLS.length].badgeColor,
        }));
        if (nextSchools.length > 0) {
          setSchools(nextSchools);
          setSelectedSchool((current) => {
            const profileSchool = data.currentUser?.profile;
            return (
              nextSchools.find((school) => school.id === profileSchool?.schoolId) ??
              nextSchools.find((school) => school.short === current.short) ??
              nextSchools[0]
            );
          });
        }
        if (data.currentUser?.profile) {
          const profile = data.currentUser.profile;
          setLevel(profile.level.replace(/^L/, '') as '100' | '200' | '300' | '400');
          setStreakDays(profile.streakDays);
          setShieldPercent(profile.carryoverShield);
          setUserPoints(profile.totalPoints);
        }

        setCourses(
          Array.isArray(data.courses)
            ? data.courses.map((course) => ({
                id: course.id,
                code: course.code,
                title: course.title,
                description: course.description,
                level: course.level.replace(/^L/, ''),
                scope: course.isNational
                  ? 'All Schools'
                  : [course.schoolShort, course.department].filter(Boolean).join(' · ') || 'School Course',
                meta: `${course.topicCount} ${course.topicCount === 1 ? 'Topic' : 'Topics'} • Quizzes`,
                isFree: course.topics.some((topic) => topic.isFreePreview),
                topicCount: course.topicCount,
                isNational: course.isNational,
                schoolShort: course.schoolShort ?? null,
                department: course.department ?? '',
              }))
            : []
        );
        if (data.messages.length > 0) {
          const incomingMessages: ChatMessage[] = data.messages.map((message) => ({
            id: message.id,
            authorUserId: message.authorUserId ?? null,
            avatarUrl: message.avatarUrl ?? null,
            nickname: message.nickname,
            school: message.schoolShort,
            level: message.level,
            isFounding: message.isFounding,
            badgeRole: message.badgeRole ?? null,
            badgeRoles: message.badgeRoles,
            text: message.content,
            imageUrl: message.imageUrl ?? null,
            tag: message.tag ?? null,
            time: formatRelativeTime(message.createdAt),
            createdAt: message.createdAt,
            scope: message.schoolShort,
            likes: message.likes,
            hasLiked: message.hasLiked,
            reposts: typeof message.reposts === 'number' ? message.reposts : 0,
            hasReposted: Boolean(message.hasReposted),
            poll: message.poll ?? null,
            replies: message.replies.map((reply) => ({
              id: reply.id,
              authorUserId: reply.authorUserId ?? null,
              avatarUrl: reply.avatarUrl ?? null,
              badgeRole: reply.badgeRole ?? null,
              badgeRoles: reply.badgeRoles,
              nickname: reply.nickname,
              school: reply.schoolShort,
              level: reply.level,
              isFounding: reply.isFounding,
              text: reply.content,
              time: formatRelativeTime(reply.createdAt),
              createdAt: reply.createdAt,
              scope: reply.schoolShort,
              likes: reply.likes,
              hasLiked: reply.hasLiked,
              replies: reply.replies.map((nestedReply) => ({
                id: nestedReply.id,
                authorUserId: nestedReply.authorUserId ?? null,
                avatarUrl: nestedReply.avatarUrl ?? null,
                badgeRole: nestedReply.badgeRole ?? null,
                badgeRoles: nestedReply.badgeRoles,
                nickname: nestedReply.nickname,
                school: nestedReply.schoolShort,
                level: nestedReply.level,
                isFounding: nestedReply.isFounding,
                text: nestedReply.content,
                time: formatRelativeTime(nestedReply.createdAt),
                createdAt: nestedReply.createdAt,
                scope: nestedReply.schoolShort,
                likes: nestedReply.likes,
                hasLiked: nestedReply.hasLiked,
                replies: [],
              })),
            })),
          }));
          setMessages((current) => {
            const pendingTop = current.filter(
              (m) => m.pending && !incomingMessages.some((inc) => inc.id === m.id)
            );
            return [...pendingTop, ...incomingMessages];
          });
        }
        setYardMediaDbReady(data.yardMediaDbReady !== false);
        if (data.blitzCards.length > 0) {
          const validCardIds = new Set(data.blitzCards.map((card) => card.id));
          const restoredPlayedIds = Array.from(
            new Set(data.blitzState.playedIds.filter((id) => validCardIds.has(id)))
          );
          const restoredCorrectIds = Array.from(
            new Set(data.blitzState.correctIds.filter((id) => restoredPlayedIds.includes(id)))
          );
          setBlitzCards(data.blitzCards);
          setPlayedIds(restoredPlayedIds);
          setCorrectIds(restoredCorrectIds);
          setBlitzIdx(data.blitzCards.findIndex((card) => !restoredPlayedIds.includes(card.id)));
          setBlitzCompleted(restoredPlayedIds.length >= data.blitzCards.length);
        }
        const restoredPoll = data.poll
          ? { ...data.poll, userVote: data.poll.userVote }
          : DEFAULT_POLL;
        setPoll(restoredPoll);
        setPollChoice(restoredPoll.userVote);
        setNextResetIso(data.nextResetIso);
        setFoundingSeatsLeft(data.foundingSeatsLeft);
        setCampusUpdates(Array.isArray(data.campusUpdates) ? data.campusUpdates : []);
        setUpdatesDbReady(data.updatesDbReady !== false);
        setCommunityPreviews(Array.isArray(data.communityPreviews) ? data.communityPreviews : []);
        setBootstrapWarning('');
        try {
          const cachedCourses =
            data.courses.length > 0
              ? data.courses.map((course) => ({
                  id: course.id,
                  code: course.code,
                  title: course.title,
                  description: course.description,
                  level: course.level.replace(/^L/, ''),
                  scope: course.isNational
                    ? 'All Schools'
                    : [course.schoolShort, course.department].filter(Boolean).join(' · ') || 'School Course',
                  meta: `${course.topicCount} ${course.topicCount === 1 ? 'Topic' : 'Topics'} • Quizzes`,
                  isFree: course.topics.some((topic) => topic.isFreePreview),
                  topicCount: course.topicCount,
                  isNational: course.isNational,
                  schoolShort: course.schoolShort ?? null,
                  department: course.department ?? '',
                }))
              : [];
          window.localStorage.setItem(
            'jotta-bootstrap-cache-v1',
            JSON.stringify({
              currentUser: data.currentUser,
              schools: nextSchools,
              courses: cachedCourses,
              selectedSchoolId: data.currentUser?.profile?.schoolId ?? nextSchools[0]?.id,
              savedAt: Date.now(),
            })
          );
        } catch {
          // Storage quota full — ignore gracefully
        }
      } catch (error) {
        console.error('Could not load live app data:', error);
        if (active) setBootstrapWarning('Live data could not load; showing the saved demo content.');
      } finally {
        if (active) {
          setBootstrapLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    void loadBootstrap();
    return () => {
      active = false;
    };
  }, [bootstrapRevision, sessionStatus, session?.user?.id]);

  const handleRefreshFeed = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setBootstrapRevision((revision) => revision + 1);
  };

  const requireAuth = (reason: string): boolean => {
    if (!session?.user) {
      setSignInPromptReason(reason);
      return false;
    }
    return true;
  };

  const handleVotePoll = async (idx: number) => {
    if (!requireAuth('Sign in with Google to vote in the daily campus poll and earn points for your school.')) {
      return;
    }
    if (pollSubmitting) return;

    const previousPoll = poll;
    const previousChoice = pollChoice;
    const optimisticOptions = poll.options.map((opt, optionIdx) => {
      let nextVotes = opt.votes;
      if (previousChoice === optionIdx) nextVotes = Math.max(0, nextVotes - 1);
      if (idx === optionIdx) nextVotes += 1;
      return { ...opt, votes: nextVotes };
    });

    setPollWarning('');
    setPoll((current) => ({ ...current, options: optimisticOptions, userVote: idx }));
    setPollChoice(idx);
    if (previousChoice === null) {
      setShieldPercent((p) => Math.min(100, p + 6));
      setUserPoints((pts) => pts + 5);
    }

    if (!poll.id) return;

    setPollSubmitting(true);
    try {
      const response = await fetch('/api/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pollId: poll.id, optionIndex: idx }),
      });
      const result = (await response.json()) as {
        options?: PollOption[];
        userVote?: number;
        error?: string;
      };
      if (!response.ok || !result.options || typeof result.userVote !== 'number') {
        throw new Error(result.error ?? 'Vote failed.');
      }

      setPoll((current) => ({
        ...current,
        options: result.options ?? current.options,
        userVote: result.userVote ?? null,
      }));
      setPollChoice(result.userVote);
    } catch (error) {
      console.error('Could not submit poll vote:', error);
      setPoll(previousPoll);
      setPollChoice(previousChoice);
      setPollWarning(error instanceof Error ? error.message : 'Vote failed.');
    } finally {
      setPollSubmitting(false);
    }
  };

  const handleBlitzAnswer = async (pickedFact: boolean) => {
    const card = blitzCards[blitzIdx];
    if (!card || blitzSubmitting) return;

    setBlitzWarning('');
    setBlitzSubmitting(true);
    try {
      const response = await fetch('/api/blitz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardId: card.id,
          pickedFact,
          schoolShort: selectedSchool.short,
        }),
      });
      const result = (await response.json()) as {
        correct?: boolean;
        msg?: string;
        pointsAwarded?: number;
        alreadyPlayed?: boolean;
        playedIds?: string[];
        correctIds?: string[];
        userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null;
        error?: string;
      };
      if (!response.ok || typeof result.correct !== 'boolean' || typeof result.msg !== 'string') {
        throw new Error(result.error ?? 'Could not submit your answer.');
      }

      const pointsAwarded = result.pointsAwarded ?? 0;
      const targetSchoolShort = currentUser?.profile?.schoolShort ?? selectedSchool.short;
      const updatedPlayedIds = result.playedIds ?? [...playedIds, card.id];
      const updatedCorrectIds = result.correctIds ?? correctIds;
      setPlayedIds(updatedPlayedIds);
      setCorrectIds(updatedCorrectIds);
      setBlitzResult({ correct: result.correct, msg: result.msg });
      if (result.userStats) {
        setUserPoints(result.userStats.totalPoints);
        setStreakDays(result.userStats.streakDays);
        setShieldPercent(result.userStats.carryoverShield);
      } else if (!result.alreadyPlayed) {
        if (result.correct) setShieldPercent((p) => Math.min(100, p + 2));
      }
      if (pointsAwarded > 0) {
        setBlitzAwardedPoints((prev) => prev + pointsAwarded);
        setSchools((current) =>
          current.map((school) =>
            school.short === targetSchoolShort
              ? { ...school, points: school.points + pointsAwarded }
              : school
          )
        );
        setSelectedSchool((current) =>
          current.short === targetSchoolShort
            ? { ...current, points: current.points + pointsAwarded }
            : current
        );
      }
    } catch (error) {
      console.error('Could not submit blitz answer:', error);
      setBlitzWarning(error instanceof Error ? error.message : 'Could not submit your answer.');
    } finally {
      setBlitzSubmitting(false);
    }
  };

  const nextBlitzCard = () => {
    const nextIndex = blitzCards.findIndex((card) => !playedIds.includes(card.id));
    if (nextIndex === -1) {
      setBlitzCompleted(true);
      setBlitzResult(null);
      return;
    }
    setBlitzResult(null);
    setBlitzWarning('');
    setBlitzIdx(nextIndex);
  };

  const copyBlitzResult = async () => {
    const shareOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareText = `Jotta Fact or Cap\nScore: ${correctIds.length}/${blitzCards.length} correct${shareOrigin ? `\nPlay at ${shareOrigin}` : ''}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedResult(true);
      window.setTimeout(() => setCopiedResult(false), 2000);
    } catch (error) {
      console.error('Could not copy blitz result:', error);
      setBlitzWarning('Could not copy the result. Please try again.');
    }
  };

  const handleSendChat = async (
    e: React.FormEvent,
    parentId?: string,
    composerOptions?: ComposerSubmitOptions
  ): Promise<boolean> => {
    e.preventDefault();
    if (
      !requireAuth(
        parentId
          ? 'Sign in with Google to reply to campus discussions.'
          : 'Sign in with Google to share updates and start discussions in The Yard.'
      )
    ) {
      return false;
    }
    const text = (parentId ? replyDrafts[parentId] : chatInput).trim();
    const imageFile = !parentId ? composerOptions?.imageFile ?? null : null;
    const postMode = !parentId ? composerOptions?.postMode ?? 'post' : 'post';
    const selectedTag = !parentId ? composerOptions?.tag ?? null : null;
    const pollOptions = !parentId ? composerOptions?.pollOptions : undefined;

    if (!text && !imageFile) return false;
    if (postMode === 'poll') {
      if (!text) {
        setChatWarning('Write a question for your poll.');
        return false;
      }
      if (!pollOptions || pollOptions.length < 2 || pollOptions.length > 4) {
        setChatWarning('Add 2 to 4 unique options for your poll.');
        return false;
      }
    }

    // Anti-spam check: block URLs and phone numbers
    const textsToCheck = [text, ...(pollOptions ?? [])].filter(Boolean);
    if (textsToCheck.some((value) => /(http|https|\.com|\.ng|wa\.me|\d{10,11})/i.test(value))) {
      setChatWarning('Links and phone numbers are blocked to keep scammers out of The Yard.');
      return false;
    }

    if (!parentId && freeMsgsLeft <= 0) {
      setChatWarning('Daily free chat limit reached (3/3). Unlock a Pass for unlimited campus banter!');
      return false;
    }

    const tempId = makeOptimisticId('temp-yard');
    const localPreviewUrl = imageFile ? URL.createObjectURL(imageFile) : null;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      authorUserId: currentUser?.id ?? null,
      avatarUrl: currentUser?.profile?.avatarUrl ?? null,
      badgeRole: currentUser?.badgeRole ?? null,
      badgeRoles: currentUser?.badgeRoles,
      nickname: currentUser?.profile?.nickname ?? 'Student',
      school: selectedSchool.short,
      level: `${level}L`,
      isFounding: Boolean(currentUser?.profile?.isFoundingMember),
      isMine: true,
      canDelete: true,
      text: text || 'Shared a campus photo',
      imageUrl: localPreviewUrl,
      tag: postMode === 'question' ? 'question' : postMode === 'poll' ? 'poll' : selectedTag,
      time: 'Just now',
      scope: selectedSchool.short,
      likes: 0,
      hasLiked: false,
      reposts: 0,
      hasReposted: false,
      poll:
        postMode === 'poll' && pollOptions
          ? {
              options: pollOptions.map((label) => ({ label, votes: 0 })),
              totalVotes: 0,
              userVote: null,
            }
          : null,
      replies: [],
      replyCount: 0,
      pending: true,
    };

    if (parentId) {
      setChatWarning('');
      setMessages((current) => appendOptimisticReply(current, parentId, optimisticMsg));
      setReplyDrafts((current) => ({ ...current, [parentId]: '' }));
    } else {
      setChatWarning('');
      setMessages((current) => [optimisticMsg, ...current]);
      setChatInput('');
      setFreeMsgsLeft((count) => Math.max(0, count - 1));
    }

    const schoolSnapshot = selectedSchool.short;
    const levelSnapshot = `${level}L`;
    const nicknameSnapshot = currentUser?.profile?.nickname;

    void (async () => {
      try {
        let mediaId: string | undefined;
        if (imageFile && !parentId) {
          const formData = new FormData();
          formData.append('image', imageFile);
          const uploadRes = await fetch('/api/yard/media', {
            method: 'POST',
            body: formData,
          });
          const uploadJson = (await uploadRes.json().catch(() => null)) as {
            id?: string;
            error?: string;
          } | null;
          if (!uploadRes.ok || !uploadJson?.id) {
            throw new Error(uploadJson?.error ?? 'Could not upload photo.');
          }
          mediaId = uploadJson.id;
        }

        const response = await fetch('/api/yard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: text,
            schoolShort: schoolSnapshot,
            level: levelSnapshot,
            ...(nicknameSnapshot ? { nickname: nicknameSnapshot } : {}),
            ...(parentId ? { parentId } : { postMode }),
            ...(selectedTag && !parentId && postMode === 'post' ? { tag: selectedTag } : {}),
            ...(pollOptions && postMode === 'poll' ? { pollOptions } : {}),
            ...(mediaId ? { mediaId } : {}),
          }),
        });
        const result = (await response.json()) as {
          message?: {
            id: string;
            authorUserId?: string | null;
            avatarUrl?: string | null;
            badgeRole?: ChatMessage['badgeRole'];
            badgeRoles?: ChatMessage['badgeRoles'];
            nickname: string;
            schoolShort: string;
            level: string;
            isFounding: boolean;
            content: string;
            imageUrl?: string | null;
            tag?: string | null;
            likes: number;
            reposts?: number;
            hasReposted?: boolean;
            poll?: ChatMessage['poll'];
          };
          error?: string;
        };
        if (!response.ok || !result.message) {
          throw new Error(result.error ?? 'Could not send message.');
        }

        const saved = result.message;
        const confirmedMsg: ChatMessage = {
          id: saved.id,
          authorUserId: saved.authorUserId ?? currentUser?.id ?? null,
          avatarUrl: saved.avatarUrl ?? currentUser?.profile?.avatarUrl ?? null,
          badgeRole: saved.badgeRole ?? currentUser?.badgeRole ?? null,
          badgeRoles: saved.badgeRoles ?? currentUser?.badgeRoles,
          nickname: saved.nickname,
          school: saved.schoolShort,
          level: saved.level,
          isFounding: saved.isFounding,
          isMine: true,
          canDelete: true,
          text: saved.content,
          imageUrl: saved.imageUrl ?? null,
          tag: saved.tag ?? null,
          time: 'Just now',
          scope: saved.schoolShort,
          likes: saved.likes,
          hasLiked: false,
          reposts: saved.reposts ?? 0,
          hasReposted: saved.hasReposted ?? false,
          poll: saved.poll ?? null,
          replies: [],
          replyCount: 0,
        };

        if (confirmedMsg.imageUrl) {
          await preloadImageUrl(confirmedMsg.imageUrl);
        }

        if (parentId) {
          setMessages((current) => replaceOptimisticReply(current, parentId, tempId, confirmedMsg));
        } else {
          setMessages((current) => replaceOptimisticPost(current, tempId, confirmedMsg));
        }
      } catch (error) {
        console.error('Could not send yard message:', error);
        if (parentId) {
          setMessages((current) => removeOptimisticReply(current, parentId, tempId));
          setReplyDrafts((current) => ({
            ...current,
            [parentId]: current[parentId] || text,
          }));
        } else {
          setMessages((current) => removeOptimisticPost(current, tempId));
          setFreeMsgsLeft((count) => count + 1);
          if (text) setChatInput((current) => current || text);
        }
        setChatWarning(error instanceof Error ? error.message : 'Could not send message.');
      } finally {
        if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
      }
    })();

    return true;
  };

  const toggleMessageLike = async (messageId: string) => {
    if (!requireAuth('Sign in with Google to react to campus posts.')) return;
    const findMessage = (items: ChatMessage[]): ChatMessage | undefined => {
      for (const message of items) {
        if (message.id === messageId) return message;
        const nested = findMessage(message.replies);
        if (nested) return nested;
      }
      return undefined;
    };
    const previousMessage = findMessage(messages);
    if (!previousMessage) return;
    const optimisticLikeState = !previousMessage.hasLiked;
    setMessages((current) =>
      updateMessageTree(current, messageId, (message) => ({
        ...message,
        hasLiked: optimisticLikeState,
        likes: Math.max(0, message.likes + (optimisticLikeState ? 1 : -1)),
      }))
    );
    setPoppedLikeId(messageId);
    window.setTimeout(() => {
      setPoppedLikeId((current) => current === messageId ? null : current);
    }, 250);
    try {
      const response = await fetch('/api/yard/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId }),
      });
      if (!response.ok) {
        setMessages((current) =>
          updateMessageTree(current, messageId, (message) => ({
            ...message,
            likes: previousMessage.likes,
            hasLiked: previousMessage.hasLiked,
          }))
        );
        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(result?.error ?? 'Could not update like.');
      }
      const result = (await response.json()) as { likes?: number; hasLiked?: boolean; error?: string };
      if (typeof result.likes !== 'number' || typeof result.hasLiked !== 'boolean') {
        throw new Error(result.error ?? 'Could not update like.');
      }
      const { likes, hasLiked } = result;
      setMessages((current) =>
        updateMessageTree(current, messageId, (message) => ({
          ...message,
          likes,
          hasLiked,
        }))
      );
    } catch (error) {
      console.error('Could not update yard like:', error);
      setChatWarning(error instanceof Error ? error.message : 'Could not update like.');
    }
  };

  const handleToggleRepost = async (messageId: string) => {
    if (!requireAuth('Sign in with Google to repost campus posts.')) return;
    const previous = messages.find((m) => m.id === messageId);
    if (!previous) return;
    const prevReposted = Boolean(previous.hasReposted);
    const prevCount = typeof previous.reposts === 'number' ? previous.reposts : 0;
    const nextReposted = !prevReposted;

    setMessages((current) =>
      current.map((m) =>
        m.id === messageId
          ? {
              ...m,
              hasReposted: nextReposted,
              reposts: Math.max(0, prevCount + (nextReposted ? 1 : -1)),
            }
          : m
      )
    );

    try {
      const response = await fetch('/api/yard/repost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId }),
      });
      const data = (await response.json().catch(() => null)) as {
        reposts?: number;
        hasReposted?: boolean;
        error?: string;
      } | null;
      if (!response.ok || typeof data?.reposts !== 'number' || typeof data?.hasReposted !== 'boolean') {
        throw new Error(data?.error ?? 'Could not update repost.');
      }
      setMessages((current) =>
        current.map((m) =>
          m.id === messageId
            ? { ...m, reposts: data.reposts, hasReposted: data.hasReposted }
            : m
        )
      );
    } catch (error) {
      setMessages((current) =>
        current.map((m) =>
          m.id === messageId
            ? { ...m, reposts: prevCount, hasReposted: prevReposted }
            : m
        )
      );
      setChatWarning(error instanceof Error ? error.message : 'Could not update repost.');
    }
  };

  const handleVotePostPoll = async (messageId: string, optionIndex: number) => {
    if (!requireAuth('Sign in with Google to vote on campus polls.')) return;
    const target = messages.find((m) => m.id === messageId);
    const prevPoll = target?.poll;
    if (!prevPoll) return;

    const prevVote = prevPoll.userVote;
    const nextOptions = prevPoll.options.map((opt, idx) => {
      let votes = opt.votes;
      if (prevVote === idx && idx !== optionIndex) votes = Math.max(0, votes - 1);
      if (idx === optionIndex && prevVote !== optionIndex) votes += 1;
      return { ...opt, votes };
    });
    const nextTotal = nextOptions.reduce((sum, opt) => sum + opt.votes, 0);

    setMessages((current) =>
      current.map((m) =>
        m.id === messageId
          ? {
              ...m,
              poll: { options: nextOptions, totalVotes: nextTotal, userVote: optionIndex },
            }
          : m
      )
    );

    try {
      const response = await fetch('/api/yard/poll/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, optionIndex }),
      });
      const data = (await response.json().catch(() => null)) as {
        poll?: ChatMessage['poll'];
        error?: string;
      } | null;
      if (!response.ok || !data?.poll) {
        throw new Error(data?.error ?? 'Could not save poll vote.');
      }
      setMessages((current) =>
        current.map((m) => (m.id === messageId ? { ...m, poll: data.poll } : m))
      );
    } catch (error) {
      setMessages((current) =>
        current.map((m) => (m.id === messageId ? { ...m, poll: prevPoll } : m))
      );
      setChatWarning(error instanceof Error ? error.message : 'Could not save poll vote.');
    }
  };

  const toggleReplyThread = (messageId: string) => {
    setExpandedReplyIds((current) =>
      current.includes(messageId)
        ? current.filter((id) => id !== messageId)
        : [...current, messageId]
    );
  };

  const handleEngageUpdate = async (updateId: string, action: 'like' | 'bookmark') => {
    if (
      !requireAuth(
        action === 'like'
          ? 'Sign in with Google to like campus updates.'
          : 'Sign in with Google to bookmark campus updates.'
      )
    ) {
      return;
    }

    const previous = campusUpdates.find((item) => item.id === updateId);
    if (!previous) return;

    setCampusUpdates((current) =>
      current.map((item) => {
        if (item.id !== updateId) return item;
        if (action === 'like') {
          const nextLiked = !item.hasLiked;
          return {
            ...item,
            hasLiked: nextLiked,
            likes: Math.max(0, item.likes + (nextLiked ? 1 : -1)),
          };
        }
        return { ...item, hasBookmarked: !item.hasBookmarked };
      })
    );
    if (action === 'like') {
      setPoppedLikeId(updateId);
      window.setTimeout(() => {
        setPoppedLikeId((current) => (current === updateId ? null : current));
      }, 250);
    }

    try {
      const response = await fetch(`/api/updates/${encodeURIComponent(updateId)}/engage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const result = (await response.json().catch(() => null)) as {
        likes?: number;
        hasLiked?: boolean;
        hasBookmarked?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result) {
        if (response.status === 401) {
          setSignInPromptReason(result?.error ?? 'Sign in with Google to interact with campus updates.');
        }
        throw new Error(result?.error ?? 'Could not update campus notice.');
      }
      setCampusUpdates((current) =>
        current.map((item) =>
          item.id === updateId
            ? {
                ...item,
                likes: typeof result.likes === 'number' ? result.likes : item.likes,
                hasLiked: typeof result.hasLiked === 'boolean' ? result.hasLiked : item.hasLiked,
                hasBookmarked:
                  typeof result.hasBookmarked === 'boolean'
                    ? result.hasBookmarked
                    : item.hasBookmarked,
              }
            : item
        )
      );
    } catch (error) {
      setCampusUpdates((current) =>
        current.map((item) => (item.id === updateId ? previous : item))
      );
      setChatWarning(error instanceof Error ? error.message : 'Could not update campus notice.');
    }
  };

  const handleOpenReport = (target: ReportTargetInput) => {
    if (!requireAuth('Sign in with Google to report inaccurate or abusive content.')) {
      return;
    }
    setReportTarget(target);
  };

  const handleReportMessage = async (messageId: string) => {
    const matched = findMessageById(messages, messageId);
    handleOpenReport({
      targetType: 'YARD_MESSAGE',
      targetId: messageId,
      label: matched ? `post by @${matched.nickname}` : 'post',
      preview: matched?.text,
    });
  };

  const copyPostText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(id);
      window.setTimeout(() => {
        setCopiedMessageId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const findMessageById = (items: ChatMessage[], id: string | null): ChatMessage | null => {
    if (!id) return null;
    for (const item of items) {
      if (item.id === id) return item;
      const found = findMessageById(item.replies, id);
      if (found) return found;
    }
    return null;
  };

  const getShieldStatus = () => {
    if (shieldPercent < 40) return { label: 'High Risk', text: 'text-[#FF5364]' };
    if (shieldPercent < 75) return { label: 'Safe Zone', text: 'text-[var(--accent-cyan)]' };
    return { label: 'First Class Ready', text: 'text-[var(--accent-violet)]' };
  };

  const shieldInfo = getShieldStatus();
  const trendingMessages = [...messages].sort((first, second) => {
    const scoreA = computeCampusPulseScore({
      likes: first.likes,
      replyCount: first.replyCount ?? first.replies.length,
      reposts: first.reposts,
      hasImage: Boolean(first.imageUrl),
      badgeRole: first.badgeRole ?? null,
      badgeRoles: first.badgeRoles,
      createdAt: first.createdAt,
    });
    const scoreB = computeCampusPulseScore({
      likes: second.likes,
      replyCount: second.replyCount ?? second.replies.length,
      reposts: second.reposts,
      hasImage: Boolean(second.imageUrl),
      badgeRole: second.badgeRole ?? null,
      badgeRoles: second.badgeRoles,
      createdAt: second.createdAt,
    });
    return scoreB - scoreA;
  });
  const trendingMessage = trendingMessages[0];
  const visibleMessages =
    yardFilter === 'hot'
      ? trendingMessages
      : yardFilter === 'all'
        ? messages
        : messages.filter((message) => message.school === selectedSchool.short);

  const sortedSchools = [...schools].sort((a, b) => b.points - a.points);

  const filteredCourses = filterCoursesForStudent(courses, {
    level: currentUser?.profile ? currentUser.profile.level : null,
    schoolShort: currentUser?.profile?.schoolShort ?? null,
    department: currentUser?.profile?.department ?? null,
    searchQuery,
  });
  const homeQuickCourses = filterCoursesForStudent(courses, {
    level: currentUser?.profile ? currentUser.profile.level : null,
    schoolShort: currentUser?.profile?.schoolShort ?? null,
    department: currentUser?.profile?.department ?? null,
  }).slice(0, 5);
  const schoolCampusUpdates = campusUpdates.filter(
    (item) =>
      item.schoolShort === selectedSchool.short || item.schoolShort === 'ALL'
  );
  const activeReplyMessage = findMessageById(messages, activeReplyId);
  const schoolMessages = messages.filter((message) => message.school === selectedSchool.short);
  const homeYardFeed =
    yardFilter === 'hot'
      ? trendingMessages
      : yardFilter === 'myschool'
        ? schoolMessages.length > 0
          ? schoolMessages
          : messages
        : messages;
  const resetTimestamp = Date.parse(nextResetIso);
  const millisecondsToReset = Number.isFinite(resetTimestamp)
    ? Math.max(0, resetTimestamp - countdownNow)
    : 0;
  const resetCountdown = `${Math.floor(millisecondsToReset / 3_600_000)}h ${Math.floor(
    (millisecondsToReset % 3_600_000) / 60_000
  )}m`;

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  return (
    <div
      data-theme={isDarkMode ? 'midnight' : 'daylight'}
      className="min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Centered 430px Mobile-First Student App Frame */}
      <div className="mx-auto min-h-screen w-full max-w-[430px] border-x border-[var(--border-hairline)] bg-[var(--bg-canvas)] pb-[84px]">
        {/* 1. Compact Sticky Top Header + Live Rotating Campus Wars Ticker */}
        <AppHeader
          isDarkMode={isDarkMode}
          selectedSchool={selectedSchool}
          sortedSchools={sortedSchools}
          currentUser={currentUser}
          isSignedIn={Boolean(session?.user || currentUser)}
          authLoading={sessionStatus === 'loading' && !currentUser}
          sessionEmail={session?.user?.email ?? currentUser?.email}
          streakDays={streakDays}
          userPoints={userPoints}
          unreadNotifications={unreadNotifications}
          showCampusWarsTicker={activeTab === 'home'}
          headerPillText={
            activeTab === 'yard'
              ? yardUnreadCount > 0
                ? `The Yard · ${yardUnreadCount} new`
                : 'The Yard'
              : activeTab === 'blitz'
                ? 'Fact or Cap'
                : undefined
          }
          headerPillTone={activeTab === 'yard' ? 'violet' : 'cyan'}
          onOpenSchoolPicker={() => setShowSchoolModal(true)}
          onOpenNotifications={() => setShowNotifications(true)}
          onOpenProfile={() => {
            if (currentUser?.profile) {
              setShowProfileSheet(true);
            } else {
              setSignInPromptReason('Sign in with Google to access your student profile, bio, and study stats.');
            }
          }}
          onOpenSignIn={() =>
            setSignInPromptReason('Sign in with Google to post, reply, vote, message classmates, and track your streaks.')
          }
          onOpenCampusWars={() => setActiveTab('blitz')}
          onToggleTheme={() => setIsDarkMode((current) => !current)}
        />

        {/* MAIN CONTAINER */}
        <main className={`w-full px-3 ${activeTab === 'home' || activeTab === 'yard' ? 'pt-0' : 'pt-3'}`}>
          {bootstrapWarning && (
            <p
              role="status"
              className="my-3 rounded-xl border border-[var(--accent-violet)]/40 bg-[var(--accent-violet-tint)] p-3 text-xs font-semibold text-[var(--accent-violet)]"
            >
              {bootstrapWarning}
            </p>
          )}

          <div key={activeTab} className="jotta-tab-enter">
          {/* ================= TAB 1: HOME — CAMPUS HUB ================= */}
          {activeTab === 'home' && (
            <HomeFeed
              isDarkMode={isDarkMode}
              feedTab={feedTab}
              yardFilter={yardFilter}
              selectedSchool={selectedSchool}
              level={level}
              currentUser={currentUser}
              bootstrapLoading={bootstrapLoading}
              isRefreshing={isRefreshing}
              chatInput={chatInput}
              chatWarning={chatWarning}
              chatSubmitting={chatSubmitting}
              freeMsgsLeft={freeMsgsLeft}
              poll={poll}
              pollChoice={pollChoice}
              pollSubmitting={pollSubmitting}
              pollWarning={pollWarning}
              blitzCards={blitzCards}
              blitzCompleted={blitzCompleted}
              shieldPercent={shieldPercent}
              streakDays={streakDays}
              userPoints={userPoints}
              foundingSeatsLeft={foundingSeatsLeft}
              searchQuery={searchQuery}
              homeQuickCourses={homeQuickCourses}
              campusUpdates={schoolCampusUpdates}
              updatesDbReady={updatesDbReady}
              communityPreviews={communityPreviews}
              homeYardFeed={homeYardFeed}
              sortedSchools={sortedSchools}
              poppedLikeId={poppedLikeId}
              copiedMessageId={copiedMessageId}
              cgpaLabel={cgpaLabel}
              onFeedTabChange={setFeedTab}
              onYardFilterChange={setYardFilter}
              onLevelChange={(nextLevel) => {
                if (currentUser?.profile) return;
                setLevel(nextLevel);
              }}
              onRefresh={handleRefreshFeed}
              onChatInputChange={setChatInput}
              onSendChat={(event, options) => handleSendChat(event, undefined, options)}
              onOpenCgpa={() => setShowCgpaOverlay(true)}
              onOpenCoach={() => {
                if (
                  requireAuth(
                    'Sign in with Google to scan assignments and get step-by-step explanations.'
                  )
                ) {
                  setShowCoachModal(true);
                }
              }}
              onOpenProfile={() => {
                if (currentUser?.profile) {
                  setShowProfileSheet(true);
                } else {
                  setSignInPromptReason('Sign in with Google to access your student profile, bio, and study stats.');
                }
              }}
              onOpenNotifications={() => setShowNotifications(true)}
              onVotePoll={(idx) => void handleVotePoll(idx)}
              onVotePostPoll={(messageId, optionIndex) => void handleVotePostPoll(messageId, optionIndex)}
              onToggleMessageLike={(id) => void toggleMessageLike(id)}
              onToggleRepost={(id) => void handleToggleRepost(id)}
              onOpenReply={(id) => setActiveReplyId(id)}
              onShareText={(id, text) => void copyPostText(id, text)}
              onEngageUpdate={(id, action) => void handleEngageUpdate(id, action)}
              onReportMessage={handleReportMessage}
              onOpenReport={handleOpenReport}
              onSearchChange={setSearchQuery}
              onGoToTab={setActiveTab}
              onMessageAuthor={handleMessageAuthor}
              onViewProfile={setProfileModalTarget}
              onApplyBadge={() => {
                if (
                  requireAuth(
                    'Sign in with Google to apply for a Course Rep or Campus Reporter badge.'
                  )
                ) {
                  setShowBadgeApply(true);
                }
              }}
            />
          )}

          {/* ================= TAB 2: THE YARD — RADAR & DMs ================= */}
          {activeTab === 'yard' && (
            <YardTab
              isDarkMode={isDarkMode}
              selectedSchool={selectedSchool}
              currentUser={currentUser}
              initialMessages={messages}
              initialMediaDbReady={yardMediaDbReady}
              freeMsgsLeft={freeMsgsLeft}
              poppedLikeId={poppedLikeId}
              copiedMessageId={copiedMessageId}
              onRequireAuth={requireAuth}
              onLike={(id) => void toggleMessageLike(id)}
              onOpenReply={(id) => setActiveReplyId(id)}
              onShare={(id, text) => void copyPostText(id, text)}
              onReport={handleReportMessage}
              onPostCreated={(newPost) => {
                setMessages((current) => [newPost, ...current]);
                setFreeMsgsLeft((count) => Math.max(0, count - 1));
              }}
              onPostReplaced={(tempId, confirmed) => {
                setMessages((current) => replaceOptimisticPost(current, tempId, confirmed));
              }}
              onPostFailed={(tempId) => {
                setMessages((current) => removeOptimisticPost(current, tempId));
                setFreeMsgsLeft((count) => count + 1);
              }}
              onMessagesSynced={(synced) => {
                setMessages(synced);
              }}
              onUnreadChange={setYardUnreadCount}
              pendingDmTarget={pendingDmTarget}
              onPendingDmConsumed={() => setPendingDmTarget(null)}
              onViewProfile={setProfileModalTarget}
            />
          )}

          {/* ================= TAB 3: FACT OR CAP SHOWDOWN ================= */}
          {activeTab === 'blitz' && (
            <FactOrCapTab
              selectedSchool={selectedSchool}
              sortedSchools={sortedSchools}
              blitzCards={blitzCards}
              blitzIdx={blitzIdx}
              blitzCompleted={blitzCompleted}
              blitzResult={blitzResult}
              blitzSubmitting={blitzSubmitting}
              blitzWarning={blitzWarning}
              playedIds={playedIds}
              correctIds={correctIds}
              streakDays={streakDays}
              shieldPercent={shieldPercent}
              resetCountdown={resetCountdown}
              copiedResult={copiedResult}
              schoolPointsAwarded={blitzAwardedPoints}
              canScoreForSchool={Boolean(currentUser?.profile)}
              onAnswer={(guessFact) => void handleBlitzAnswer(guessFact)}
              onNextCard={nextBlitzCard}
              onCopyResult={() => void copyBlitzResult()}
            />
          )}

          {/* ================= TAB 4: COURSES & READER ================= */}
          {activeTab === 'courses' && (
            <CoursesTab
              courses={filteredCourses}
              level={level}
              levelLocked={Boolean(currentUser?.profile)}
              lockedSchoolShort={currentUser?.profile?.schoolShort}
              hasStudentProfile={Boolean(currentUser?.profile)}
              studentDepartment={currentUser?.profile?.department}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
            />
          )}

          {/* ================= TAB 5: PASS CHECKOUT ================= */}
          {activeTab === 'pass' && (
            <PassPanel
              isDarkMode={isDarkMode}
              isSignedIn={Boolean(session?.user || currentUser)}
              foundingSeatsLeft={foundingSeatsLeft}
              passStatus={currentUser?.passStatus ?? null}
              refreshKey={bootstrapRevision}
              onRefresh={() => setBootstrapRevision((revision) => revision + 1)}
            />
          )}
          </div>
        </main>
      </div>

      {/* Smooth Bottom Sheet for Post Replies */}
      <ReplySheet
        message={activeReplyMessage}
        draft={activeReplyId ? replyDrafts[activeReplyId] ?? '' : ''}
        submitting={activeReplyId ? replySubmittingIds.includes(activeReplyId) : false}
        poppedLikeId={poppedLikeId}
        warning={chatWarning}
        onClose={() => {
          setActiveReplyId(null);
          setChatWarning('');
        }}
        onDraftChange={(value) => {
          if (!activeReplyId) return;
          setReplyDrafts((current) => ({ ...current, [activeReplyId]: value }));
        }}
        onSubmit={handleSendChat}
        onLike={toggleMessageLike}
        currentNickname={currentUser?.profile?.nickname ?? null}
        onMessageAuthor={handleMessageAuthor}
        onViewProfile={setProfileModalTarget}
      />

      <StudentProfileModal
        target={profileModalTarget}
        currentUser={currentUser}
        onClose={() => setProfileModalTarget(null)}
        onRequireAuth={(reason) => setSignInPromptReason(reason)}
        onMessageAuthor={handleMessageAuthor}
        onOpenReport={handleOpenReport}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onRequireAuth={(reason) => setSignInPromptReason(reason)}
        onSubmitted={({ target, autoHidden }) => {
          if (autoHidden) {
            if (target.targetType === 'YARD_MESSAGE') {
              setMessages((current) => current.filter((item) => item.id !== target.targetId));
            } else if (target.targetType === 'CAMPUS_UPDATE') {
              setCampusUpdates((current) => current.filter((item) => item.id !== target.targetId));
            }
          }
        }}
      />

      {/* 2. 60px Centered 5-Tab Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        isDarkMode={isDarkMode}
        yardUnreadCount={yardUnreadCount}
        onSelectTab={setActiveTab}
      />

      {/* Full-Screen Nigerian CGPA Calculator Overlay (launched from Home pill) */}
      {showCgpaOverlay && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Nigerian CGPA Calculator"
        >
          <div className="h-full w-full max-w-[430px] overflow-y-auto border-x border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <CgpaCalculator
              onClose={() => setShowCgpaOverlay(false)}
              onCgpaChange={setCgpaLabel}
            />
          </div>
        </div>
      )}

      {/* Smooth iPhone-style drop-down banner for incoming Yard DMs while on other tabs */}
      <DmToastBanner
        message={dmToast}
        onDismiss={() => setDmToast(null)}
        onOpen={(msg) => {
          setDmToast(null);
          setPendingDmTarget({
            userId: msg.senderUserId,
            conversationId: msg.conversationId,
            nickname: msg.senderNickname,
            school: msg.senderSchool,
          });
          setActiveTab('yard');
        }}
      />

      {/* Notifications Drawer (Real Server Data) */}
      <NotificationsDrawer
        open={showNotifications}
        items={notifications}
        onClose={() => setShowNotifications(false)}
        onMarkAllRead={() => {
          const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
          setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
          if (currentUser && unreadIds.length > 0) {
            void fetch('/api/notifications', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: unreadIds }),
            }).catch(() => null);
          }
        }}
        onSelectNotification={(item) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
          );
          if (currentUser && !item.read) {
            void fetch('/api/notifications', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ids: [item.id] }),
            }).catch(() => null);
          }
          setShowNotifications(false);
          if (item.kind === 'reply' && item.targetPostId) {
            setActiveTab('home');
            setActiveReplyId(item.targetPostId);
          } else if (item.kind === 'notice') {
            setFeedTab('updates');
            setActiveTab('home');
          } else if (item.targetTab) {
            setActiveTab(item.targetTab);
          } else {
            setActiveTab(item.category === 'yard' ? 'yard' : 'blitz');
          }
        }}
      />

      {/* 3. School Selection Modal */}
      {showSchoolModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-3 sm:items-center"
          onClick={() => setShowSchoolModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="jotta-slide-up max-h-[80vh] w-full max-w-[400px] space-y-3 overflow-y-auto rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
              <div>
                <h3 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
                  Campus Selector
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {currentUser?.profile
                    ? `Your account stays locked to ${currentUser.profile.schoolShort}`
                    : 'Preview public feeds from any university'}
                </p>
              </div>
              <button
                onClick={() => setShowSchoolModal(false)}
                aria-label="Close campus picker"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            <div className="space-y-2">
              {schools.map((sch) => {
                const lockedSchoolId = currentUser?.profile?.schoolId ?? null;
                const isLockedAccount = Boolean(lockedSchoolId);
                const isUserSchool = isLockedAccount && sch.id === lockedSchoolId;
                const isDisabled = isLockedAccount && !isUserSchool;
                return (
                  <button
                    key={sch.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (isLockedAccount) {
                        setShowSchoolModal(false);
                        return;
                      }
                      setSelectedSchool(sch);
                      setShowSchoolModal(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                      selectedSchool.id === sch.id
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                    } ${isDisabled ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <div className="min-w-0 pr-2">
                      <span className="flex items-center gap-1.5 font-heading text-xs font-extrabold text-[var(--text-primary)]">
                        {sch.short}
                        {isUserSchool && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-violet)]">
                            <Lock className="h-2.5 w-2.5" strokeWidth={2.4} />
                            Locked
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-[var(--text-secondary)]">{sch.name}</span>
                    </div>
                    <span className="shrink-0 text-xs font-bold tabular-nums text-[var(--accent-violet)]">
                      {sch.points.toLocaleString()} pts
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. Snap Assignment Scanner Modal */}
      <AssignmentScannerModal
        open={showCoachModal}
        isDarkMode={isDarkMode}
        input={coachText}
        subject={coachSubject}
        imageFile={coachImage}
        imagePreviewUrl={coachImageUrl}
        reply={coachAnswer}
        error={coachError}
        loading={coachSubmitting}
        remainingToday={coachRemainingToday}
        dailyLimit={coachDailyLimit}
        aiConfigured={coachAiConfigured}
        onClose={() => setShowCoachModal(false)}
        onInputChange={setCoachText}
        onSubjectChange={setCoachSubject}
        onImageChange={setCoachImage}
        onClearError={() => setCoachError('')}
        onReset={handleCoachReset}
        onSolve={() => void handleCoachSubmit()}
      />

      <ProfileSheet
        open={showProfileSheet}
        isDarkMode={isDarkMode}
        currentUser={currentUser}
        onClose={() => setShowProfileSheet(false)}
        onToggleTheme={() => setIsDarkMode((current) => !current)}
        onProfileUpdated={() => setBootstrapRevision((revision) => revision + 1)}
        onGoToPass={() => setActiveTab('pass')}
        onApplyBadge={() => setShowBadgeApply(true)}
      />

      <BadgeApplyModal
        open={showBadgeApply}
        currentUser={currentUser}
        onClose={() => setShowBadgeApply(false)}
        onRequireAuth={(reason) => setSignInPromptReason(reason)}
      />

      <SignInPromptSheet
        open={Boolean(signInPromptReason)}
        isDarkMode={isDarkMode}
        reason={signInPromptReason ?? ''}
        onClose={() => setSignInPromptReason(null)}
      />

      {currentUser && !currentUser.hasProfile && (
        <OnboardingModal
          schools={schools}
          isDarkMode={isDarkMode}
          onComplete={() => setBootstrapRevision((revision) => revision + 1)}
        />
      )}
    </div>
  );
}
