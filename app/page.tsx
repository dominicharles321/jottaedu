'use client';
import React, { useEffect, useRef, useState } from 'react';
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
  Plus,
  ArrowBigUp,
  BadgeCheck,
} from 'lucide-react';
import { AppHeader } from '@/components/shell/AppHeader';
import { BottomNav } from '@/components/shell/BottomNav';
import { NotificationsSheet } from '@/components/shell/NotificationsSheet';
import { WarsTicker } from '@/components/home/WarsTicker';
import { StoriesStrip } from '@/components/home/StoriesStrip';
import { UtilityStrip } from '@/components/home/UtilityStrip';
import { PostRow } from '@/components/home/PostRow';
import { ComposerSheet } from '@/components/home/ComposerSheet';
import { YardTab } from '@/components/yard/YardTab';
import { getUpdatesForSchool, type CampusUpdate } from '@/components/feed/CampusUpdates';
import { ReplySheet } from '@/components/feed/ReplySheet';

type TabView = 'home' | 'yard' | 'blitz' | 'courses' | 'pass';

interface School {
  id: string;
  short: string;
  name: string;
  points: number;
  badgeColor: string;
}

interface ChatMessage {
  id: string;
  nickname: string;
  school: string;
  level: string;
  isFounding: boolean;
  text: string;
  time: string;
  scope: 'all' | string;
  likes: number;
  hasLiked: boolean;
  replies: ChatMessage[];
}

const SCHOOLS: School[] = [
  { id: 'unilag', short: 'UNILAG', name: 'University of Lagos', points: 14820, badgeColor: 'bg-neon-tint text-neon border-neon' },
  { id: 'unn', short: 'UNN', name: 'University of Nigeria, Nsukka', points: 14390, badgeColor: 'bg-neon-tint text-neon border-neon' },
  { id: 'oau', short: 'OAU', name: 'Obafemi Awolowo University', points: 12140, badgeColor: 'bg-neon-tint text-neon border-neon' },
  { id: 'ui', short: 'UI', name: 'University of Ibadan', points: 10950, badgeColor: 'bg-neon-tint text-neon border-neon' },
  { id: 'lasu', short: 'LASU', name: 'Lagos State University', points: 9640, badgeColor: 'bg-neon-tint text-neon border-neon' },
  { id: 'uniben', short: 'UNIBEN', name: 'University of Benin', points: 8910, badgeColor: 'bg-neon-tint text-neon border-neon' },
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

interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  level: string;
  scope: string;
  meta: string;
  isFree: boolean;
  topicCount: number;
}

interface BlitzCard {
  id: string;
  tag: string;
  statement: string;
  isFact: boolean;
  rightMsg: string;
  wrongMsg: string;
}

interface PollOption {
  label: string;
  votes: number;
}

interface PollData {
  id: string;
  question: string;
  options: PollOption[];
  userVote: number | null;
}

interface BootstrapData {
  schools: Array<{ id: string; shortName: string; fullName: string; points: number }>;
  courses: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    level: string;
    isNational: boolean;
    topicCount: number;
    topics: Array<{ isFreePreview: boolean }>;
  }>;
  messages: Array<{
    id: string;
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
  blitzCards: BlitzCard[];
  poll: { id: string; question: string; options: PollOption[]; userVote: number | null } | null;
  blitzState: { playedIds: string[]; correctIds: string[] };
  nextResetIso: string;
  foundingSeatsLeft: number;
  currentUser: {
    id: string;
    email: string;
    role: 'STUDENT' | 'ADMIN';
    hasProfile: boolean;
    passStatus: {
      hasActivePass: boolean;
      plan: 'MONTHLY' | 'SEMESTER' | 'STUDY_GROUP' | null;
      until: string | null;
      deviceLocked: boolean;
      movesUsed: number | null;
      movesRemaining: number | null;
    };
    profile: {
      nickname: string;
      schoolId: string;
      schoolShort: string;
      department: string;
      level: 'L100' | 'L200' | 'L300' | 'L400';
      isFoundingMember: boolean;
      streakDays: number;
      carryoverShield: number;
      totalPoints: number;
    } | null;
  } | null;
}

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

const COURSES: Course[] = [
  {
    id: '',
    code: 'PUH 101',
    title: 'Introduction to Public Health & Disease Surveillance',
    description: 'Includes 60-Second Gist cheat sheets & full textbook notes.',
    level: '100',
    scope: 'All Schools',
    meta: '8 Topics • Audio Listen',
    isFree: true,
    topicCount: 8,
  },
  {
    id: '',
    code: 'PUH 102',
    title: 'Environmental Health & Sanitation Systems',
    description: 'Water purification, waste disposal, and urban sanitation regulations.',
    level: '100',
    scope: 'All Schools',
    meta: '6 Topics • Quizzes',
    isFree: false,
    topicCount: 6,
  },
  {
    id: '',
    code: 'GST 101',
    title: 'Use of English & Communication Skills',
    description: 'Required across all departments. Concord, tenses & essay tricks.',
    level: '100',
    scope: 'National Course',
    meta: '12 Topics • Quizzes',
    isFree: false,
    topicCount: 12,
  },
  {
    id: '',
    code: 'PUH 201',
    title: 'Principles of Epidemiology & Biostatistics',
    description: 'Incidence vs prevalence, study designs, and rates with worked examples.',
    level: '200',
    scope: 'All Schools',
    meta: '10 Topics • Worked Examples',
    isFree: true,
    topicCount: 10,
  },
  {
    id: '',
    code: 'PUH 202',
    title: 'Health Education & Community Health Promotion',
    description: 'Behaviour change models, campaign planning, and primary health care.',
    level: '200',
    scope: 'All Schools',
    meta: '7 Topics • Quizzes',
    isFree: false,
    topicCount: 7,
  },
];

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
    <article className={`rounded-xl border border-line bg-sub p-3 ${depth > 0 ? 'ml-3' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-extrabold text-fg">@{message.nickname}</span>
          <span className="shrink-0 rounded border border-neon bg-neon-tint px-1.5 py-0.5 text-xs font-bold text-neon">
            {message.school} • {message.level}
          </span>
          {message.isFounding && (
            <span title="Founding Member" aria-label="Founding Member">
              <Crown className="h-3.5 w-3.5 text-neon" aria-hidden="true" strokeWidth={2} />
            </span>
          )}
        </div>
        <span className="shrink-0 text-xs text-fg-3">{message.time}</span>
      </div>
      <p className="mt-2 break-words text-xs leading-relaxed text-fg-2">{message.text}</p>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={() => onLike(message.id)}
          aria-label={message.hasLiked ? 'Unlike post' : 'Like post'}
          aria-pressed={message.hasLiked}
          className={`inline-flex items-center gap-1 text-xs tabular-nums ${
            message.hasLiked ? 'text-[#FF5364]' : 'text-fg-2 hover:text-[#FF5364]'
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
          className="inline-flex items-center gap-1 text-xs text-fg-2 hover:text-neon"
        >
          <MessageCircle className="h-4 w-4" strokeWidth={2} />
          <span className="tabular-nums">{message.replies.length}</span>
          Reply
        </button>
      </div>
      {isExpanded && (
        <div className="mt-3 space-y-2 border-l border-line pl-2">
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
              className="min-w-0 flex-1 rounded-lg border border-line bg-[var(--bg-control)] px-3 py-2 text-xs text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-neon"
            />
            <button
              type="submit"
              aria-label="Send reply"
              disabled={replySubmittingIds.includes(message.id)}
              className="rounded-lg bg-neon px-3 text-white transition-colors hover:bg-neon"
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
  const [feedTab, setFeedTab] = useState<'foryou' | 'updates' | 'yard'>('foryou');
  const { isDarkMode, setIsDarkMode } = useAppTheme();
  const { data: session } = useSession();
  const [selectedSchool, setSelectedSchool] = useState<School>(SCHOOLS[0]);
  const [schools, setSchools] = useState<School[]>(SCHOOLS);
  const [showSchoolModal, setShowSchoolModal] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showCoachModal, setShowCoachModal] = useState(false);
  const [bootstrapWarning, setBootstrapWarning] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [foundingSeatsLeft, setFoundingSeatsLeft] = useState(37);
  const [currentUser, setCurrentUser] = useState<BootstrapData['currentUser']>(null);
  const [bootstrapRevision, setBootstrapRevision] = useState(0);
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
  const [savedUpdateIds, setSavedUpdateIds] = useState<string[]>([]);
  const [likedUpdateIds, setLikedUpdateIds] = useState<string[]>([]);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [libraryLevel, setLibraryLevel] = useState<'all' | '100' | '200' | '300' | '400'>('all');
  const [repostedIds, setRepostedIds] = useState<string[]>([]);
  const [reactions, setReactions] = useState<Record<string, 'fire' | 'hundred' | null>>({});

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

  // Campus Yard Chat state
  const [yardFilter, setYardFilter] = useState<'all' | 'myschool' | 'hot'>('all');
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [chatInput, setChatInput] = useState('');
  const [chatWarning, setChatWarning] = useState('');
  const [chatSubmitting, setChatSubmitting] = useState(false);
  const [expandedReplyIds, setExpandedReplyIds] = useState<string[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySubmittingIds, setReplySubmittingIds] = useState<string[]>([]);
  const [poppedLikeId, setPoppedLikeId] = useState<string | null>(null);
  const [freeMsgsLeft, setFreeMsgsLeft] = useState(3);

  // Courses state
  const [courses, setCourses] = useState<Course[]>(COURSES);
  const [level, setLevel] = useState<'100' | '200' | '300' | '400'>('100');
  const [searchQuery, setSearchQuery] = useState('');

  // Assignment Coach Demo
  const [coachText, setCoachText] = useState('');
  const [coachAnswer, setCoachAnswer] = useState('');
  const [coachSubmitting, setCoachSubmitting] = useState(false);
  const [coachImage, setCoachImage] = useState<File | null>(null);
  const [coachImageUrl, setCoachImageUrl] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('jotta_saved_updates');
      const liked = window.localStorage.getItem('jotta_liked_updates');
      if (saved) setSavedUpdateIds(JSON.parse(saved) as string[]);
      if (liked) setLikedUpdateIds(JSON.parse(liked) as string[]);
    } catch {
      // ignore localStorage read errors
    }
  }, []);

  useEffect(() => {
    if (!coachImage) {
      setCoachImageUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(coachImage);
    setCoachImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coachImage]);

  const handleCoachSubmit = async () => {
    if (!coachText.trim() && !coachImage) {
      setCoachAnswer('Enter a question or attach an assignment image first.');
      return;
    }

    setCoachSubmitting(true);
    setCoachAnswer('');
    try {
      const formData = new FormData();
      formData.set('question', coachText);
      if (coachImage) formData.set('image', coachImage);
      const response = await fetch('/api/assignment', { method: 'POST', body: formData });
      const result = (await response.json()) as { answer?: string; error?: string };
      if (!response.ok || !result.answer) {
        throw new Error(result.error ?? 'Assignment Coach is temporarily unavailable.');
      }
      setCoachAnswer(result.answer);
    } catch (error) {
      setCoachAnswer(error instanceof Error ? error.message : 'Assignment Coach is temporarily unavailable.');
    } finally {
      setCoachSubmitting(false);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'pass') {
      setActiveTab('pass');
    }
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

  useEffect(() => {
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

        if (data.courses.length > 0) {
          setCourses(
            data.courses.map((course) => ({
              id: course.id,
              code: course.code,
              title: course.title,
              description: course.description,
              level: course.level.replace(/^L/, ''),
              scope: course.isNational ? 'National Course' : 'All Schools',
              meta: `${course.topicCount} ${course.topicCount === 1 ? 'Topic' : 'Topics'} • Quizzes`,
              isFree: course.topics.some((topic) => topic.isFreePreview),
              topicCount: course.topicCount,
            }))
          );
        }
        if (data.messages.length > 0) {
          setMessages(
            data.messages.map((message) => ({
              id: message.id,
              nickname: message.nickname,
              school: message.schoolShort,
              level: message.level,
              isFounding: message.isFounding,
              text: message.content,
              time: 'Just now',
              scope: message.schoolShort,
              likes: message.likes,
              hasLiked: message.hasLiked,
              replies: message.replies.map((reply) => ({
                id: reply.id,
                nickname: reply.nickname,
                school: reply.schoolShort,
                level: reply.level,
                isFounding: reply.isFounding,
                text: reply.content,
                time: 'Just now',
                scope: reply.schoolShort,
                likes: reply.likes,
                hasLiked: reply.hasLiked,
                replies: reply.replies.map((nestedReply) => ({
                  id: nestedReply.id,
                  nickname: nestedReply.nickname,
                  school: nestedReply.schoolShort,
                  level: nestedReply.level,
                  isFounding: nestedReply.isFounding,
                  text: nestedReply.content,
                  time: 'Just now',
                  scope: nestedReply.schoolShort,
                  likes: nestedReply.likes,
                  hasLiked: nestedReply.hasLiked,
                  replies: [],
                })),
              })),
            }))
          );
        }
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
        setBootstrapWarning('');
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
  }, [bootstrapRevision, session?.user?.id]);

  const handleRefreshFeed = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setBootstrapRevision((revision) => revision + 1);
  };

  const handleVotePoll = async (idx: number) => {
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
        error?: string;
      };
      if (!response.ok || typeof result.correct !== 'boolean' || typeof result.msg !== 'string') {
        throw new Error(result.error ?? 'Could not submit your answer.');
      }

      const pointsAwarded = result.pointsAwarded ?? 0;
      const updatedPlayedIds = result.playedIds ?? [...playedIds, card.id];
      const updatedCorrectIds = result.correctIds ?? correctIds;
      setPlayedIds(updatedPlayedIds);
      setCorrectIds(updatedCorrectIds);
      setBlitzResult({ correct: result.correct, msg: result.msg });
      if (pointsAwarded > 0) {
        setShieldPercent((p) => Math.min(100, p + 12));
        setUserPoints((pts) => pts + pointsAwarded);
        setSchools((current) =>
          current.map((school) =>
            school.short === selectedSchool.short
              ? { ...school, points: school.points + pointsAwarded }
              : school
          )
        );
        setSelectedSchool((current) =>
          current.short === selectedSchool.short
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

  const handleSendChat = async (e: React.FormEvent, parentId?: string) => {
    e.preventDefault();
    const text = (parentId ? replyDrafts[parentId] : chatInput).trim();
    if (!text) return;

    // Anti-spam check: block URLs and phone numbers
    if (/(http|https|\.com|\.ng|wa\.me|\d{10,11})/i.test(text)) {
      if (parentId) {
        setChatWarning('Links and phone numbers are blocked to keep scammers out of The Yard.');
      } else {
        setChatWarning('Links and phone numbers are blocked to keep scammers out of The Yard.');
      }
      return;
    }

    if (!parentId && freeMsgsLeft <= 0) {
      setChatWarning('Daily free chat limit reached (3/3). Unlock a Pass for unlimited campus banter!');
      return;
    }

    if (parentId) {
      setReplySubmittingIds((current) => [...current, parentId]);
    } else {
      setChatWarning('');
      setChatSubmitting(true);
    }
    try {
      const response = await fetch('/api/yard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: text,
          schoolShort: selectedSchool.short,
          level: `${level}L`,
          ...(currentUser?.profile?.nickname ? { nickname: currentUser.profile.nickname } : {}),
          ...(parentId ? { parentId } : {}),
        }),
      });
      const result = (await response.json()) as {
        message?: {
          id: string;
          nickname: string;
          schoolShort: string;
          level: string;
          isFounding: boolean;
          content: string;
          likes: number;
        };
        error?: string;
      };
      if (!response.ok || !result.message) throw new Error(result.error ?? 'Could not send message.');

      const saved = result.message;
      const newMsg: ChatMessage = {
        id: saved.id,
        nickname: saved.nickname,
        school: saved.schoolShort,
        level: saved.level,
        isFounding: saved.isFounding,
        text: saved.content,
        time: 'Just now',
        scope: saved.schoolShort,
        likes: saved.likes,
        hasLiked: false,
        replies: [],
      };
      if (parentId) {
        setMessages((current) =>
          updateMessageTree(current, parentId, (message) => ({
            ...message,
            replies: [...message.replies, newMsg],
          }))
        );
        setReplyDrafts((current) => ({ ...current, [parentId]: '' }));
        setChatWarning('');
      } else {
        setMessages((current) => [newMsg, ...current]);
        setChatInput('');
        setFreeMsgsLeft((count) => count - 1);
      }
    } catch (error) {
      console.error('Could not send yard message:', error);
      setChatWarning(error instanceof Error ? error.message : 'Could not send message.');
    } finally {
      if (parentId) {
        setReplySubmittingIds((current) => current.filter((id) => id !== parentId));
      } else {
        setChatSubmitting(false);
      }
    }
  };

  const toggleMessageLike = async (messageId: string) => {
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

  const toggleReplyThread = (messageId: string) => {
    setExpandedReplyIds((current) =>
      current.includes(messageId)
        ? current.filter((id) => id !== messageId)
        : [...current, messageId]
    );
  };

  const toggleSaveUpdate = (updateId: string) => {
    setSavedUpdateIds((current) => {
      const next = current.includes(updateId)
        ? current.filter((id) => id !== updateId)
        : [...current, updateId];
      try {
        window.localStorage.setItem('jotta_saved_updates', JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  const toggleLikeUpdate = (updateId: string) => {
    setLikedUpdateIds((current) => {
      const next = current.includes(updateId)
        ? current.filter((id) => id !== updateId)
        : [...current, updateId];
      try {
        window.localStorage.setItem('jotta_liked_updates', JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
    setPoppedLikeId(updateId);
    window.setTimeout(() => {
      setPoppedLikeId((current) => (current === updateId ? null : current));
    }, 250);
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
    if (shieldPercent < 75) return { label: 'Safe Zone', text: 'text-neon' };
    return { label: 'First Class Ready', text: 'text-neon' };
  };

  const shieldInfo = getShieldStatus();
  const trendingMessages = [...messages].sort(
    (first, second) =>
      second.likes + second.replies.length - (first.likes + first.replies.length)
  );
  const trendingMessage = trendingMessages[0];
  const visibleMessages =
    yardFilter === 'hot'
      ? trendingMessages
      : yardFilter === 'all'
        ? messages
        : messages.filter((message) => message.school === selectedSchool.short);

  const sortedSchools = [...schools].sort((a, b) => b.points - a.points);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCourses = courses.filter(
    (c) =>
      (libraryLevel === 'all' || c.level === libraryLevel) &&
      (!normalizedQuery ||
        `${c.code} ${c.title} ${c.description}`.toLowerCase().includes(normalizedQuery))
  );
  const homeQuickCourses = courses.filter((c) => c.level === level).slice(0, 5);
  const resumeCourse = homeQuickCourses.find((c) => c.id) ?? null;
  const schoolUpdates: CampusUpdate[] = getUpdatesForSchool(selectedSchool.short);
  const activeReplyMessage = findMessageById(messages, activeReplyId);
  const composerInitials = (currentUser?.profile?.nickname ?? selectedSchool.short).slice(0, 2).toUpperCase();
  const homeYardFeed =
    yardFilter === 'hot'
      ? trendingMessages
      : yardFilter === 'myschool'
        ? messages.filter((message) => message.school === selectedSchool.short)
        : messages;
  const resetTimestamp = Date.parse(nextResetIso);
  const millisecondsToReset = Number.isFinite(resetTimestamp)
    ? Math.max(0, resetTimestamp - countdownNow)
    : 0;
  const resetCountdown = `${Math.floor(millisecondsToReset / 3_600_000)}h ${Math.floor(
    (millisecondsToReset % 3_600_000) / 60_000
  )}m`;

  return (
    <div data-theme={isDarkMode ? 'midnight' : 'daylight'} className="min-h-screen bg-canvas text-fg">
      <div className="relative mx-auto min-h-screen w-full max-w-app border-x border-line bg-canvas pb-nav">
        <AppHeader
          schoolShort={selectedSchool.short}
          streakDays={streakDays}
          isDarkMode={isDarkMode}
          hasUnread={schoolUpdates.length > 0}
          onOpenSchool={() => setShowSchoolModal(true)}
          onToggleTheme={() => setIsDarkMode((current) => !current)}
          onOpenNotifications={() => setShowAccountMenu(true)}
        />

        <NotificationsSheet
          open={showAccountMenu}
          updates={schoolUpdates}
          email={currentUser?.email ?? session?.user?.email ?? null}
          nickname={currentUser?.profile?.nickname ?? null}
          isAdmin={currentUser?.role === 'ADMIN'}
          isSignedIn={Boolean(currentUser || session)}
          onClose={() => setShowAccountMenu(false)}
          onSignIn={() => signIn('google')}
          onSignOut={() => void signOut()}
        />

        <main>
          {bootstrapWarning && (
            <p role="status" className="border-b border-line bg-neon-tint px-4 py-2 text-xs font-medium text-neon">
              {bootstrapWarning}
            </p>
          )}

          {/* ================= HOME TAB ================= */}
          {activeTab === 'home' && (
            <div>
              <WarsTicker
                schools={sortedSchools}
                courseCode={homeQuickCourses[0]?.code ?? null}
                onOpen={() => setActiveTab('blitz')}
              />
              <StoriesStrip
                items={[
                  { id: 'light', label: `${selectedSchool.short} Light Check`, tone: 'cyan', icon: 'yard', onOpen: () => setFeedTab('yard') },
                  { id: 'factcap', label: '8AM Fact/Cap Live', tone: 'violet', icon: 'blitz', onOpen: () => setActiveTab('blitz') },
                  { id: 'exam', label: `${selectedSchool.short} Exam Alert`, tone: 'cyan', icon: 'alert', onOpen: () => setFeedTab('updates') },
                  { id: 'wars', label: 'Campus Wars', tone: 'violet', icon: 'wars', onOpen: () => setActiveTab('blitz') },
                  { id: 'poll', label: 'Daily Pulse', tone: 'cyan', icon: 'poll', onOpen: () => setFeedTab('foryou') },
                ]}
              />

              <div className="sticky top-header z-20 flex items-center border-b border-line bg-surface" role="tablist" aria-label="Feed">
                {(
                  [
                    { id: 'foryou', label: 'For You' },
                    { id: 'updates', label: 'School Updates' },
                    { id: 'yard', label: 'Yard Gist' },
                  ] as const
                ).map((tab) => {
                  const active = feedTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFeedTab(tab.id)}
                      className={`relative h-11 flex-1 whitespace-nowrap px-1 text-center text-[13px] ${
                        active ? 'font-bold text-fg' : 'font-medium text-fg-2'
                      }`}
                    >
                      {tab.label}
                      {active && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-neon" aria-hidden="true" />}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleRefreshFeed}
                  disabled={isRefreshing}
                  aria-label="Refresh feed"
                  className="flex h-11 w-10 shrink-0 items-center justify-center text-fg-2"
                >
                  <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-neon' : ''}`} strokeWidth={2} />
                </button>
              </div>

              <UtilityStrip
                resumeHref={resumeCourse ? `/courses/${resumeCourse.id}` : null}
                onSnap={() => setShowCoachModal(true)}
                onFactCap={() => setActiveTab('blitz')}
                onResume={() => setActiveTab('courses')}
              />

              {feedTab === 'yard' && (
                <div className="flex items-center gap-1.5 border-b border-line px-4 py-2">
                  {(
                    [
                      { id: 'all', label: 'All Campuses' },
                      { id: 'myschool', label: selectedSchool.short },
                      { id: 'hot', label: 'Trending' },
                    ] as const
                  ).map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => setYardFilter(filter.id)}
                      className={`h-7 rounded-full px-3 text-xs font-semibold ${
                        yardFilter === filter.id ? 'bg-neon text-neon-fg' : 'bg-sub text-fg-2'
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              )}

              {bootstrapLoading ? (
                <div aria-busy="true" aria-label="Loading feed">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="flex animate-pulse gap-3 border-b border-line px-4 py-3.5">
                      <div className="h-[38px] w-[38px] shrink-0 rounded-full bg-sub" />
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="h-3 w-40 rounded bg-sub" />
                        <div className="h-3.5 w-full rounded bg-sub" />
                        <div className="h-3.5 w-3/4 rounded bg-sub" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  {feedTab === 'updates' &&
                    schoolUpdates.map((update) => {
                      const isSaved = savedUpdateIds.includes(update.id);
                      const isLiked = likedUpdateIds.includes(update.id);
                      return (
                        <article key={update.id} className="flex gap-3 border-b border-line px-4 py-3.5">
                          <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-violet-tint font-heading text-xs font-extrabold text-violet">
                            {selectedSchool.short.slice(0, 2)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                              <span className="font-bold text-fg">{update.source}</span>
                              <BadgeCheck className="h-3.5 w-3.5 text-neon" strokeWidth={2.2} aria-label="Verified" />
                              <span className="rounded-full bg-violet-tint px-2 py-0.5 text-[11px] font-semibold text-violet">{update.schoolShort}</span>
                              <span className="text-fg-3">{update.time}</span>
                              {update.pinned && (
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-neon">
                                  <Pin className="h-3 w-3" strokeWidth={2} /> Pinned
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1 font-heading text-sm font-bold leading-snug text-fg">{update.title}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-fg-2">{update.summary}</p>
                            <div className="-ml-2 mt-1.5 flex items-center gap-1">
                              <span className="mr-2 rounded-full bg-violet-tint px-2 py-0.5 text-[11px] font-semibold text-violet">{update.category}</span>
                              <button
                                type="button"
                                onClick={() => toggleLikeUpdate(update.id)}
                                aria-pressed={isLiked}
                                aria-label="Upvote update"
                                className={`press inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold tabular-nums ${isLiked ? 'bg-neon-tint text-neon' : 'text-fg-2'}`}
                              >
                                <ArrowBigUp className={`h-[18px] w-[18px] ${isLiked ? 'fill-current' : ''}`} strokeWidth={2} />
                                {update.likes + (isLiked ? 1 : 0)}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSaveUpdate(update.id)}
                                aria-pressed={isSaved}
                                aria-label={isSaved ? 'Remove bookmark' : 'Save update'}
                                className={`press inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold ${isSaved ? 'text-neon' : 'text-fg-2'}`}
                              >
                                <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} strokeWidth={2} />
                              </button>
                              <button
                                type="button"
                                onClick={() => copyPostText(update.id, `${update.schoolShort}: ${update.title} — ${update.summary}`)}
                                aria-label="Share update"
                                className="press inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs text-fg-2"
                              >
                                {copiedMessageId === update.id ? <Check className="h-4 w-4 text-neon" strokeWidth={2.4} /> : <Share2 className="h-4 w-4" strokeWidth={2} />}
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}

                  {(feedTab === 'foryou' || feedTab === 'yard') && (
                    <>
                      {feedTab === 'foryou' && schoolUpdates[0] && (
                        <article className="flex gap-3 border-b border-line px-4 py-3.5">
                          <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-violet-tint font-heading text-xs font-extrabold text-violet">
                            {selectedSchool.short.slice(0, 2)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                              <span className="font-bold text-fg">{schoolUpdates[0].source}</span>
                              <BadgeCheck className="h-3.5 w-3.5 text-neon" strokeWidth={2.2} aria-label="Verified" />
                              <span className="rounded-full bg-violet-tint px-2 py-0.5 text-[11px] font-semibold text-violet">{schoolUpdates[0].schoolShort}</span>
                              <span className="text-fg-3">{schoolUpdates[0].time}</span>
                              <button type="button" onClick={() => setFeedTab('updates')} className="ml-auto text-xs font-semibold text-neon">
                                All updates
                              </button>
                            </div>
                            <h3 className="mt-1 font-heading text-sm font-bold leading-snug text-fg">{schoolUpdates[0].title}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-fg-2">{schoolUpdates[0].summary}</p>
                          </div>
                        </article>
                      )}

                      {homeYardFeed.map((message, index) => (
                        <React.Fragment key={message.id}>
                          <PostRow
                            post={{
                              id: message.id,
                              nickname: message.nickname,
                              school: message.school,
                              level: message.level,
                              verified: message.isFounding,
                              text: message.text,
                              time: message.time,
                              upvotes: message.likes,
                              hasUpvoted: message.hasLiked,
                              replyCount: message.replies.length,
                            }}
                            reposts={Math.round(message.likes / 4) + (repostedIds.includes(message.id) ? 1 : 0)}
                            hasReposted={repostedIds.includes(message.id)}
                            reaction={reactions[message.id] ?? null}
                            copied={copiedMessageId === message.id}
                            onUpvote={toggleMessageLike}
                            onRepost={(id) =>
                              setRepostedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
                            }
                            onReply={setActiveReplyId}
                            onReact={(id, reaction) =>
                              setReactions((current) => ({ ...current, [id]: current[id] === reaction ? null : reaction }))
                            }
                            onShare={(id) => copyPostText(id, `@${message.nickname} (${message.school}): ${message.text}`)}
                          />

                          {feedTab === 'foryou' && index === 0 && (
                            <section className="space-y-3 border-b border-line bg-surface px-4 py-4">
                              <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-xs font-bold text-neon">
                                  <BarChart2 className="h-4 w-4" strokeWidth={2} />
                                  Daily Campus Pulse
                                </span>
                                <span className="text-xs text-fg-3">Anonymous poll</span>
                              </div>
                              <p className="font-heading text-sm font-bold leading-snug text-fg">{poll.question}</p>
                              <div className="space-y-2">
                                {poll.options.map((opt, idx) => {
                                  const total = poll.options.reduce((sum, option) => sum + option.votes, 0) || 1;
                                  const pct = Math.round((opt.votes / total) * 100);
                                  const picked = pollChoice === idx;
                                  return (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() => handleVotePoll(idx)}
                                      disabled={pollSubmitting}
                                      aria-pressed={picked}
                                      className={`relative h-11 w-full overflow-hidden rounded-xl border px-3.5 text-left text-sm ${
                                        picked ? 'border-neon font-semibold text-fg' : 'border-line bg-sub text-fg'
                                      }`}
                                    >
                                      {pollChoice !== null && (
                                        <span
                                          className="bar-fill absolute inset-0 bg-neon-tint"
                                          style={{ transform: `scaleX(${pct / 100})` }}
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span className="relative flex items-center justify-between gap-2">
                                        <span>{opt.label}</span>
                                        {pollChoice !== null && <span className="font-bold tabular-nums text-neon">{pct}%</span>}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                              {pollWarning && (
                                <p role="status" className="text-xs text-[#FF5364]">
                                  {pollWarning}
                                </p>
                              )}
                            </section>
                          )}

                          {feedTab === 'foryou' && index === 1 && (
                            <section className="space-y-3 border-b border-line bg-surface px-4 py-4">
                              <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 text-xs font-bold text-violet">
                                  <Zap className="h-4 w-4" strokeWidth={2.2} />
                                  Fact or Cap?
                                </span>
                                <span className="rounded-full bg-violet-tint px-2 py-0.5 text-[11px] font-semibold tabular-nums text-violet">
                                  {blitzCards[blitzIdx]?.tag ?? 'Daily'} · +15 PTS
                                </span>
                              </div>
                              {blitzCompleted || !blitzCards[blitzIdx] ? (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('blitz')}
                                  className="flex h-11 w-full items-center justify-between rounded-xl border border-line bg-sub px-3.5 text-sm font-semibold text-fg"
                                >
                                  Completed today. See your result
                                  <ChevronRight className="h-4 w-4 text-fg-3" strokeWidth={2} />
                                </button>
                              ) : blitzResult ? (
                                <div className="space-y-2">
                                  <p className={`text-sm font-semibold ${blitzResult.correct ? 'text-neon' : 'text-violet'}`}>
                                    {blitzResult.correct ? 'Correct.' : 'Not quite.'} <span className="font-normal text-fg-2">{blitzResult.msg}</span>
                                  </p>
                                  <button type="button" onClick={nextBlitzCard} className="press h-10 w-full rounded-xl bg-neon text-sm font-bold text-neon-fg">
                                    Next card
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <p className="font-heading text-[15px] font-bold leading-snug text-fg">{blitzCards[blitzIdx].statement}</p>
                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleBlitzAnswer(true)}
                                      disabled={blitzSubmitting}
                                      className="press h-11 rounded-xl bg-neon text-sm font-extrabold text-neon-fg disabled:opacity-50"
                                    >
                                      FACT
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleBlitzAnswer(false)}
                                      disabled={blitzSubmitting}
                                      className="press h-11 rounded-xl bg-violet text-sm font-extrabold text-violet-fg disabled:opacity-50"
                                    >
                                      CAP
                                    </button>
                                  </div>
                                </>
                              )}
                            </section>
                          )}
                        </React.Fragment>
                      ))}

                      {homeYardFeed.length === 0 && (
                        <p className="px-4 py-10 text-center text-xs text-fg-2">
                          No posts here yet. Tap + to start the conversation for {selectedSchool.short}.
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab !== 'home' && (
            <div className={activeTab === 'yard' ? '' : 'px-4 pt-4'}>

        {/* ================= THE YARD TAB ================= */}
        {activeTab === 'yard' && (
          <YardTab
            trending={visibleMessages.map((message) => (
              <PostRow
                key={message.id}
                post={{
                  id: message.id,
                  nickname: message.nickname,
                  school: message.school,
                  level: message.level,
                  verified: message.isFounding,
                  text: message.text,
                  time: message.time,
                  upvotes: message.likes,
                  hasUpvoted: message.hasLiked,
                  replyCount: message.replies.length,
                }}
                reposts={Math.round(message.likes / 4) + (repostedIds.includes(message.id) ? 1 : 0)}
                hasReposted={repostedIds.includes(message.id)}
                reaction={reactions[message.id] ?? null}
                copied={copiedMessageId === message.id}
                onUpvote={toggleMessageLike}
                onRepost={(id) =>
                  setRepostedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
                }
                onReply={setActiveReplyId}
                onReact={(id, reaction) =>
                  setReactions((current) => ({ ...current, [id]: current[id] === reaction ? null : reaction }))
                }
                onShare={(id) => copyPostText(id, `@${message.nickname} (${message.school}): ${message.text}`)}
              />
            ))}
          />
        )}

        {/* ================= FACT OR CAP TAB ================= */}
        {activeTab === 'blitz' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sub px-3 py-1.5 font-semibold text-fg-2">
                <Clock className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Reset 8:00 AM WAT
                <span className="font-bold tabular-nums text-fg" aria-live="polite">{resetCountdown}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-neon-tint px-3 py-1.5 font-bold tabular-nums text-neon">
                <Zap className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                {streakDays}d
              </span>
              <span className="inline-flex items-center rounded-full bg-violet-tint px-3 py-1.5 font-bold tabular-nums text-violet">
                +{correctIds.length * 15} pts
              </span>
            </div>

            <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
              {blitzCompleted ? (
                <>
                  <div className="text-center">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-neon" strokeWidth={2} aria-hidden="true" />
                    <h2 className="mt-2 font-heading text-xl font-extrabold text-fg">Done for the day</h2>
                    <p className="mt-1 text-sm tabular-nums text-fg-2">
                      {correctIds.length} / {blitzCards.length} correct. Fresh cards at 8:00 AM WAT.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyBlitzResult}
                    className="press flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-neon font-heading text-sm font-bold text-neon-fg"
                  >
                    {copiedResult ? <Check className="h-4 w-4" strokeWidth={2.4} /> : <Share2 className="h-4 w-4" strokeWidth={2} />}
                    {copiedResult ? 'Copied' : 'Share score on WhatsApp'}
                  </button>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {blitzCards
                      .filter((card) => playedIds.includes(card.id))
                      .map((card) => {
                        const wasCorrect = correctIds.includes(card.id);
                        return (
                          <article key={card.id} className="rounded-xl border border-line bg-sub p-3">
                            <p className="text-xs leading-relaxed text-fg">{card.statement}</p>
                            <p className="mt-1.5 text-xs font-bold">
                              <span className="text-fg-2">Answer: {card.isFact ? 'FACT' : 'CAP'}</span>{' '}
                              <span className={wasCorrect ? 'text-neon' : 'text-violet'}>{wasCorrect ? 'Correct' : 'Review'}</span>
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-fg-2">{wasCorrect ? card.rightMsg : card.wrongMsg}</p>
                          </article>
                        );
                      })}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-violet-tint px-2.5 py-1 text-[11px] font-bold tabular-nums text-violet">
                      {blitzCards[blitzIdx]?.tag} · +15 PTS
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-fg-3">
                      {blitzIdx + 1} / {blitzCards.length}
                    </span>
                  </div>
                  <p className="font-heading text-xl font-bold leading-snug text-fg text-pretty">
                    {blitzCards[blitzIdx]?.statement}
                  </p>

                  {!blitzResult ? (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleBlitzAnswer(true)}
                        disabled={blitzSubmitting}
                        className="press h-[52px] rounded-xl bg-neon font-heading text-base font-extrabold text-neon-fg disabled:opacity-50"
                      >
                        FACT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBlitzAnswer(false)}
                        disabled={blitzSubmitting}
                        className="press h-[52px] rounded-xl bg-violet font-heading text-base font-extrabold text-violet-fg disabled:opacity-50"
                      >
                        CAP
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-line bg-sub p-4">
                      <p className={`font-heading text-sm font-bold ${blitzResult.correct ? 'text-neon' : 'text-violet'}`}>
                        {blitzResult.correct ? 'Correct' : 'Not quite'}
                      </p>
                      <p className="text-sm leading-relaxed text-fg-2">{blitzResult.msg}</p>
                      <button
                        type="button"
                        onClick={nextBlitzCard}
                        className="press h-11 w-full rounded-xl bg-neon font-heading text-sm font-bold text-neon-fg"
                      >
                        {playedIds.length >= blitzCards.length ? "Finish today's round" : 'Next card'}
                      </button>
                    </div>
                  )}
                </>
              )}
              {blitzWarning && (
                <p role="status" className="text-xs text-[#FF5364]">
                  {blitzWarning}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="font-heading text-sm font-bold text-fg">Campus Wars</h3>
              <ul className="mt-3 space-y-2.5">
                {sortedSchools.map((school, index) => {
                  const top = sortedSchools[0]?.points || 1;
                  const mine = school.id === selectedSchool.id;
                  return (
                    <li key={school.id} className="flex items-center gap-3 text-xs">
                      <span className="w-4 font-bold tabular-nums text-fg-3">{index + 1}</span>
                      <span className={`w-14 font-bold ${mine ? 'text-neon' : 'text-fg'}`}>{school.short}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-sub">
                        <span
                          className={`bar-fill block h-full w-full origin-left rounded-full ${mine ? 'bg-neon' : 'bg-violet'}`}
                          style={{ transform: `scaleX(${school.points / top})` }}
                        />
                      </span>
                      <span className="w-12 text-right font-semibold tabular-nums text-fg-2">{school.points.toLocaleString()}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}

        {/* ================= COURSES TAB ================= */}
        {activeTab === 'courses' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" aria-hidden="true" strokeWidth={2} />
              <input
                type="search"
                aria-label="Search courses or topics"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses or topics (e.g. GST 101)"
                className="h-11 w-full rounded-xl border border-line bg-sub pl-10 pr-4 text-sm text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-neon"
              />
            </div>

            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 no-scrollbar" role="tablist" aria-label="Level">
              {(['all', '100', '200', '300', '400'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={libraryLevel === value}
                  onClick={() => {
                    setLibraryLevel(value);
                    if (value !== 'all') setLevel(value);
                  }}
                  className={`h-8 shrink-0 rounded-full px-4 text-xs font-semibold ${
                    libraryLevel === value ? 'bg-neon text-neon-fg' : 'bg-sub text-fg-2'
                  }`}
                >
                  {value === 'all' ? 'All' : `${value}L`}
                </button>
              ))}
            </div>

            <Link
              href="/cgpa"
              className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
            >
              <span>
                <span className="block font-heading text-sm font-bold text-fg">CGPA Calculator</span>
                <span className="mt-0.5 block text-xs text-fg-2">Plan your semester and target GPA.</span>
              </span>
              <Calculator className="h-5 w-5 shrink-0 text-neon" strokeWidth={2} />
            </Link>

            <p className="text-xs font-semibold text-fg-2" aria-live="polite">
              <span className="tabular-nums">{filteredCourses.length}</span> {filteredCourses.length === 1 ? 'course' : 'courses'}
            </p>

            <div className="space-y-3">
              {filteredCourses.length === 0 && (
                <div className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center">
                  <p className="font-heading text-sm font-bold text-fg">No courses match your search</p>
                  <p className="mt-1 text-xs text-fg-2">Try a course code like PUH 201 or switch level.</p>
                </div>
              )}

              {filteredCourses.map((course) => (
                <Link
                  href={course.id ? `/courses/${course.id}` : '/'}
                  key={course.code}
                  className="block rounded-2xl border border-line bg-surface p-4"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-violet-tint px-2.5 py-0.5 text-xs font-bold text-violet">{course.code}</span>
                      <span className="text-xs text-fg-3">{course.scope}</span>
                    </div>
                    {course.topicCount > 0 ? (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-neon">
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} /> Free preview
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-fg-3">
                        <Lock className="h-3.5 w-3.5" /> Pass required
                      </span>
                    )}
                  </div>
                  <h3 className="mb-1 text-pretty font-heading text-base font-bold text-fg">{course.title}</h3>
                  <p className="mb-3 text-sm leading-relaxed text-fg-2">{course.description}</p>
                  <div className="mt-2.5 flex items-center justify-between text-sm">
                    <span className="text-fg-2">
                      <span className="tabular-nums">{course.topicCount}</span> {course.topicCount === 1 ? 'topic' : 'topics'}
                    </span>
                    <span className="flex items-center gap-0.5 font-semibold text-neon">
                      View topics <ChevronRight className="h-4 w-4" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* ================= PASS & PRICING TAB ================= */}
        {activeTab === 'pass' && (
          <PassPanel
            isDarkMode={isDarkMode}
            isSignedIn={Boolean(session?.user)}
            foundingSeatsLeft={foundingSeatsLeft}
            passStatus={currentUser?.passStatus ?? null}
            refreshKey={bootstrapRevision}
            onRefresh={() => setBootstrapRevision((revision) => revision + 1)}
          />
        )}
            </div>
          )}
        </main>

      {(activeTab === 'home' || activeTab === 'yard') && (
        <div className="pointer-events-none fixed bottom-0 left-1/2 z-30 h-full w-full max-w-app -translate-x-1/2">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            aria-label="Write a post"
            className="press pointer-events-auto absolute right-4 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-neon text-neon-fg"
            style={{ bottom: 76 }}
          >
            <Plus className="h-6 w-6" strokeWidth={2.6} />
          </button>
        </div>
      )}

      <ComposerSheet
        open={composerOpen}
        schoolShort={selectedSchool.short}
        level={level}
        initials={composerInitials}
        value={chatInput}
        warning={chatWarning}
        submitting={chatSubmitting}
        freeLeft={freeMsgsLeft}
        onChange={setChatInput}
        onSubmit={async (event) => {
          await handleSendChat(event);
        }}
        onSnap={() => {
          setComposerOpen(false);
          setShowCoachModal(true);
        }}
        onClose={() => setComposerOpen(false)}
      />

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
      />

      <BottomNav active={activeTab} onChange={setActiveTab} />

      {/* 3. School Selection Modal (Multi-School Architecture) */}
      {showSchoolModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-2.5">
              <div>
                <h3 className="font-heading font-extrabold text-base text-fg">Choose Your Campus</h3>
                <p className="text-xs text-fg-2">Added by Admin • Earn points for your school</p>
              </div>
              <button
                onClick={() => setShowSchoolModal(false)}
                aria-label="Close campus picker"
                className="p-2 -m-1 text-fg-3 hover:text-fg-2 rounded-lg"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>

            <div className="space-y-2">
              {schools.map((sch) => (
                <button
                  key={sch.id}
                  onClick={() => {
                    setSelectedSchool(sch);
                    setShowSchoolModal(false);
                  }}
                  className={`w-full text-left p-3 rounded-xl border flex items-center justify-between transition-all ${
                    selectedSchool.id === sch.id
                      ? 'border-neon bg-neon-tint'
                      : 'border-line hover:bg-sub'
                  }`}
                >
                  <div>
                    <span className="font-extrabold text-xs text-fg block">{sch.short}</span>
                    <span className="text-xs text-fg-2">{sch.name}</span>
                  </div>
                  <span className="text-xs font-bold text-fg-2 tabular-nums">{sch.points.toLocaleString()} pts</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. Snap Assignment Rescue Preview Modal */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-neon flex items-center gap-1.5">
                <Camera className="w-4 h-4" strokeWidth={2} /> Assignment Rescue
              </span>
              <button
                onClick={() => setShowCoachModal(false)}
                aria-label="Close assignment rescue"
                className="p-2 -m-1 text-fg-3 hover:text-fg-2 rounded-lg"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>
            <p className="text-xs text-fg-2">
              Type your assignment question or attach a clear photo of the problem for a step-by-step explanation:
            </p>
            <textarea
              aria-label="Assignment question"
              value={coachText}
              onChange={(e) => setCoachText(e.target.value)}
              placeholder="e.g. Differentiate between active and passive disease surveillance..."
              rows={3}
              className="w-full p-2.5 bg-sub border border-line rounded-xl text-xs text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-neon"
            />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => cameraInputRef.current?.click()} className="rounded-xl border border-line bg-sub px-3 py-2.5 text-xs font-semibold text-fg">
                <Camera className="mr-1.5 inline h-4 w-4" strokeWidth={2} /> Take Photo
              </button>
              <button type="button" onClick={() => uploadInputRef.current?.click()} className="rounded-xl border border-line bg-sub px-3 py-2.5 text-xs font-semibold text-fg">
                <BookOpen className="mr-1.5 inline h-4 w-4" strokeWidth={2} /> Upload Image
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Take assignment photo"
                onChange={(event) => setCoachImage(event.target.files?.[0] ?? null)}
              />
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Upload assignment image"
                onChange={(event) => setCoachImage(event.target.files?.[0] ?? null)}
              />
            </div>
            {coachImageUrl && coachImage && (
              <div className="rounded-xl border border-line bg-sub p-2">
                <img src={coachImageUrl} alt={`Assignment image: ${coachImage.name}`} className="max-h-48 w-full rounded-lg object-contain" />
                <p className="mt-1 truncate text-[11px] text-fg-2">{coachImage.name}</p>
              </div>
            )}
            <button
              type="button"
              onClick={handleCoachSubmit}
              disabled={coachSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-neon py-2.5 text-xs font-bold text-white transition-colors hover:bg-neon"
            >
              <Zap className="w-4 h-4" strokeWidth={2} /> {coachSubmitting ? 'Working…' : 'Break It Down Fast'}
            </button>

            {coachAnswer && (
              <div className="p-3 bg-neon-tint border border-neon rounded-xl text-xs text-fg leading-relaxed">
                {coachAnswer}
              </div>
            )}
          </div>
        </div>
      )}

      {currentUser && !currentUser.hasProfile && (
        <OnboardingModal
          schools={schools}
          isDarkMode={isDarkMode}
          onComplete={() => setBootstrapRevision((revision) => revision + 1)}
        />
      )}
      </div>
    </div>
  );
}
