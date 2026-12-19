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
} from 'lucide-react';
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
  { id: 'unilag', short: 'UNILAG', name: 'University of Lagos', points: 14820, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
  { id: 'unn', short: 'UNN', name: 'University of Nigeria, Nsukka', points: 14390, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
  { id: 'oau', short: 'OAU', name: 'Obafemi Awolowo University', points: 12140, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
  { id: 'ui', short: 'UI', name: 'University of Ibadan', points: 10950, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
  { id: 'lasu', short: 'LASU', name: 'Lagos State University', points: 9640, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
  { id: 'uniben', short: 'UNIBEN', name: 'University of Benin', points: 8910, badgeColor: 'bg-[#00D6C9]/10 text-[#00D6C9] border-[#00D6C9]/25' },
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
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef<number | null>(null);
  const [foundingSeatsLeft, setFoundingSeatsLeft] = useState(37);
  const [currentUser, setCurrentUser] = useState<BootstrapData['currentUser']>(null);
  const [bootstrapRevision, setBootstrapRevision] = useState(0);
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
  const [savedUpdateIds, setSavedUpdateIds] = useState<string[]>([]);
  const [likedUpdateIds, setLikedUpdateIds] = useState<string[]>([]);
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

  const handleFeedTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY > 12 || isRefreshing) return;
    pullStartYRef.current = event.touches[0]?.clientY ?? null;
  };

  const handleFeedTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (pullStartYRef.current === null || isRefreshing) return;
    const delta = (event.touches[0]?.clientY ?? 0) - pullStartYRef.current;
    if (delta > 0 && window.scrollY <= 12) {
      setPullDistance(Math.min(72, delta * 0.55));
    }
  };

  const handleFeedTouchEnd = () => {
    if (pullDistance >= 52 && !isRefreshing) {
      handleRefreshFeed();
    }
    pullStartYRef.current = null;
    setPullDistance(0);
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
    if (shieldPercent < 75) return { label: 'Safe Zone', text: 'text-[#00D6C9]' };
    return { label: 'First Class Ready', text: 'text-[#B6FF55]' };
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
      c.level === level &&
      (!normalizedQuery ||
        `${c.code} ${c.title} ${c.description}`.toLowerCase().includes(normalizedQuery))
  );
  const homeQuickCourses = courses.filter((c) => c.level === level).slice(0, 5);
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
    <div data-theme={isDarkMode ? 'dark' : 'light'} className="min-h-screen bg-obsidian pb-24 text-[#F5F5F7]">
      {/* 1. Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#22252C] bg-obsidian/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#047857] shadow-sm">
              <BookOpen className="h-4 w-4 text-white" strokeWidth={2} />
            </div>
            <span className="font-heading text-lg font-extrabold tracking-tight text-[#F5F5F7]">Jotta</span>

            {/* Clickable School Switcher */}
            <button
              onClick={() => setShowSchoolModal(true)}
              aria-label={`Change campus, currently ${selectedSchool.short}`}
              className="ml-1 flex shrink-0 items-center gap-1 rounded-full border border-[#22252C] bg-[var(--bg-control)] px-2.5 py-1 text-xs font-semibold text-[#F5F5F7] transition-colors hover:bg-[#16181D]"
            >
              <span>{selectedSchool.short}</span>
              <ChevronDown className="h-3 w-3 text-[#969BA7]" strokeWidth={2} />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {currentUser?.profile ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAccountMenu((open) => !open)}
                  aria-expanded={showAccountMenu}
                  className="flex items-center gap-1.5 rounded-lg border border-[#22252C] bg-[var(--bg-control)] px-2.5 py-1.5 text-xs font-semibold text-[#F5F5F7]"
                >
                  <span className="max-w-24 truncate">@{currentUser.profile.nickname}</span>
                  <ChevronDown className="h-3 w-3 text-[#969BA7]" strokeWidth={2} />
                </button>
                {showAccountMenu && (
                  <div
                    className={`absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border p-2 shadow-xl ${
                      isDarkMode
                        ? 'border-[#24332E] bg-[#131C19] text-[#F3F6F4]'
                        : 'border-[#E7E5DF] bg-[#FFFFFF] text-[#111827]'
                    }`}
                  >
                    <p className={`truncate px-3 py-1.5 text-xs ${isDarkMode ? 'text-[#9CB0A8]' : 'text-[#64748B]'}`}>
                      {currentUser.email}
                    </p>
                    <div className={`mx-2 my-1 flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold ${isDarkMode ? 'bg-[#1B2723]' : 'bg-[#F0EFEA]'}`}>
                      <span className="flex items-center gap-1.5">
                        <Flame className="h-3.5 w-3.5 text-[#B6FF55]" strokeWidth={2} />
                        Study streak
                      </span>
                      <span className="tabular-nums font-bold">{streakDays}d</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsDarkMode((current) => !current)}
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors ${
                        isDarkMode
                          ? 'text-[#F3F6F4] hover:bg-[#1B2723]'
                          : 'text-[#111827] hover:bg-[#F0EFEA]'
                      }`}
                    >
                      {isDarkMode ? <Sun className="h-4 w-4" strokeWidth={2} /> : <Moon className="h-4 w-4" strokeWidth={2} />}
                      {isDarkMode ? 'Paper Light mode' : 'Forest Dark mode'}
                    </button>
                    {currentUser.role === 'ADMIN' && (
                      <Link
                        href="/admin"
                        onClick={() => setShowAccountMenu(false)}
                        className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors ${
                          isDarkMode
                            ? 'text-[#F3F6F4] hover:bg-[#1B2723]'
                            : 'text-[#111827] hover:bg-[#F0EFEA]'
                        }`}
                      >
                        <Shield className="h-4 w-4" strokeWidth={2} />
                        Admin Dashboard
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        void signOut();
                      }}
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors ${
                        isDarkMode
                          ? 'text-[#F3F6F4] hover:bg-[#1B2723]'
                          : 'text-[#111827] hover:bg-[#F0EFEA]'
                      }`}
                    >
                      <LogOut className="h-4 w-4" strokeWidth={2} />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setIsDarkMode((current) => !current)}
                  aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#22252C] bg-[var(--bg-control)] text-[#F5F5F7]"
                >
                  {isDarkMode ? <Sun className="h-4 w-4" strokeWidth={2} /> : <Moon className="h-4 w-4" strokeWidth={2} />}
                </button>
                {session ? (
                  <span className="max-w-28 truncate text-xs text-[#969BA7]">
                    {session.user?.email ?? 'Signed in'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => signIn('google')}
                    className="flex items-center gap-1.5 rounded-lg bg-[#F5F5F7] px-3 py-1.5 text-xs font-semibold text-[#090A0D]"
                  >
                    <UserRound className="h-3.5 w-3.5" strokeWidth={2} />
                    Sign In
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className={`mx-auto w-full px-4 pt-4 ${activeTab === 'home' ? 'max-w-xl lg:max-w-5xl' : 'max-w-2xl'}`}>
        {bootstrapWarning && (
          <p role="status" className="mb-4 rounded-xl border border-[#B6FF55]/30 bg-[#0D0E12] p-3 text-xs text-[#B6FF55]">
            {bootstrapWarning}
          </p>
        )}
        {/* ================= HOME TAB (X/THREADS-STYLE FEED) ================= */}
        {activeTab === 'home' && (
          <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
            {/* PRIMARY CONTINUOUS FEED COLUMN */}
            <div
              className="space-y-3 lg:col-span-7"
              onTouchStart={handleFeedTouchStart}
              onTouchMove={handleFeedTouchMove}
              onTouchEnd={handleFeedTouchEnd}
            >
              {/* 1. Effortless Horizontal Study Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(['100', '200', '300', '400'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                      level === lvl
                        ? 'bg-[#047857] text-white'
                        : 'jotta-card text-[#969BA7] hover:text-[#F5F5F7]'
                    }`}
                  >
                    {lvl}L
                  </button>
                ))}
                <Link
                  href="/cgpa"
                  className="jotta-card inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#F5F5F7] transition-colors hover:text-[#00D6C9]"
                >
                  <Calculator className="h-3.5 w-3.5 text-[#00D6C9]" strokeWidth={2} />
                  CGPA
                </Link>
                {homeQuickCourses.map((course) =>
                  course.id ? (
                    <Link
                      key={course.code}
                      href={`/courses/${course.id}`}
                      className="jotta-card inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#00D6C9] transition-colors hover:bg-[#16181D]"
                    >
                      <span>{course.code}</span>
                    </Link>
                  ) : (
                    <button
                      key={course.code}
                      type="button"
                      onClick={() => setActiveTab('courses')}
                      className="jotta-card inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-[#00D6C9] transition-colors hover:bg-[#16181D]"
                    >
                      <span>{course.code}</span>
                    </button>
                  )
                )}
              </div>

              {/* 2. Continuous X-Style Feed Container */}
              <div className="jotta-card overflow-hidden rounded-2xl">
                {/* Sticky Top Feed Tabs */}
                <div className="sticky top-[53px] z-20 flex items-center border-b border-[#22252C] bg-[#0D0E12]/90 backdrop-blur-md">
                  {(
                    [
                      { id: 'foryou', label: 'For You' },
                      { id: 'updates', label: `${selectedSchool.short} Updates` },
                      { id: 'yard', label: 'Yard' },
                    ] as const
                  ).map((tab) => {
                    const active = feedTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFeedTab(tab.id)}
                        className={`relative flex-1 px-2 py-3 text-center text-xs font-bold transition-colors sm:text-sm ${
                          active ? 'text-[#F5F5F7]' : 'text-[#969BA7] hover:text-[#F5F5F7]'
                        }`}
                      >
                        <span className="truncate">{tab.label}</span>
                        {active && (
                          <span className="absolute bottom-0 left-1/2 h-[3px] w-12 -translate-x-1/2 rounded-full bg-[#047857]" />
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleRefreshFeed}
                    disabled={isRefreshing}
                    aria-label="Refresh feed"
                    className="flex h-10 w-10 shrink-0 items-center justify-center text-[#969BA7] transition-colors hover:text-[#00D6C9]"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#00D6C9]' : ''}`}
                      strokeWidth={2}
                    />
                  </button>
                </div>

                {/* Pull-to-refresh feedback */}
                {(pullDistance > 8 || isRefreshing) && (
                  <div
                    className="flex items-center justify-center gap-2 border-b border-[#22252C] bg-[#16181D]/60 text-xs font-semibold text-[#00D6C9] transition-all"
                    style={{ height: isRefreshing ? 36 : Math.max(24, pullDistance * 0.6) }}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} strokeWidth={2} />
                    {isRefreshing ? 'Refreshing feed...' : pullDistance >= 52 ? 'Release to refresh' : 'Pull to refresh'}
                  </div>
                )}

                {/* Inline "Post to your school" Composer */}
                <form
                  onSubmit={handleSendChat}
                  className="border-b border-[#22252C] px-4 py-3.5"
                >
                  <div className="flex gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#047857] font-heading text-xs font-bold text-white">
                      {composerInitials}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <input
                        type="text"
                        aria-label={`Post to ${selectedSchool.short}`}
                        value={chatInput}
                        onChange={(event) => setChatInput(event.target.value)}
                        placeholder={`What's happening at ${selectedSchool.short}? Drop gist or ask a question...`}
                        className="w-full bg-transparent pt-1.5 text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#969BA7]">
                          <span className="font-semibold text-[#00D6C9]">
                            {selectedSchool.short} · {level}L
                          </span>
                          <span className="tabular-nums">· {freeMsgsLeft} left today</span>
                        </span>
                        <button
                          type="submit"
                          disabled={chatSubmitting || !chatInput.trim()}
                          className="rounded-full bg-[#047857] px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#065F46] disabled:opacity-40"
                        >
                          {chatSubmitting ? 'Posting...' : 'Post'}
                        </button>
                      </div>
                      {chatWarning && (
                        <p role="status" className="flex items-center gap-1 text-xs font-semibold text-[#FF5364]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                          {chatWarning}
                        </p>
                      )}
                    </div>
                  </div>
                </form>

                {/* Yard Sub-Filter Strip when Yard tab is active */}
                {feedTab === 'yard' && (
                  <div className="flex items-center gap-1.5 border-b border-[#22252C] px-4 py-2">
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
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          yardFilter === filter.id
                            ? 'bg-[#00D6C9]/10 text-[#00D6C9]'
                            : 'text-[#969BA7] hover:bg-[#16181D]'
                        }`}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Skeleton Loaders during initial hydration */}
                {bootstrapLoading ? (
                  <div className="divide-y divide-[#22252C]" aria-busy="true" aria-label="Loading feed">
                    {[1, 2, 3].map((row) => (
                      <div key={row} className="flex animate-pulse gap-3 px-4 py-4">
                        <div className="h-9 w-9 shrink-0 rounded-full bg-[#16181D]" />
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="h-3 w-40 rounded bg-[#16181D]" />
                          <div className="h-3.5 w-full rounded bg-[#16181D]" />
                          <div className="h-3.5 w-3/4 rounded bg-[#16181D]" />
                          <div className="flex gap-5 pt-1">
                            <div className="h-3 w-10 rounded bg-[#16181D]" />
                            <div className="h-3 w-10 rounded bg-[#16181D]" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-[#22252C]">
                    {/* UPDATES TAB */}
                    {feedTab === 'updates' &&
                      schoolUpdates.map((update) => {
                        const isSaved = savedUpdateIds.includes(update.id);
                        const isLiked = likedUpdateIds.includes(update.id);
                        const likeCount = update.likes + (isLiked ? 1 : 0);
                        return (
                          <article key={update.id} className="flex gap-3 px-4 py-4 transition-colors hover:bg-[#16181D]/40">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#064E3B] font-heading text-xs font-bold text-white">
                              {selectedSchool.short.slice(0, 2)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                                <span className="font-bold text-[#F5F5F7]">{update.source}</span>
                                <span className="font-semibold text-[#00D6C9]">{update.schoolShort}</span>
                                <span className="text-[#6B7280]">· {update.time}</span>
                                {update.pinned && (
                                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#B6FF55]">
                                    <Pin className="h-3 w-3" strokeWidth={2} /> Pinned
                                  </span>
                                )}
                              </div>
                              <h3 className="mt-1 font-heading text-sm font-bold leading-snug text-[#F5F5F7]">
                                {update.title}
                              </h3>
                              <p className="mt-1 text-sm leading-relaxed text-[#969BA7]">
                                {update.summary}
                              </p>
                              <div className="mt-2.5 flex items-center gap-5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    update.category === 'Deadline'
                                      ? 'bg-[#B6FF55]/10 text-[#B6FF55]'
                                      : 'bg-[#00D6C9]/10 text-[#00D6C9]'
                                  }`}
                                >
                                  {update.category}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleLikeUpdate(update.id)}
                                  aria-pressed={isLiked}
                                  className={`inline-flex items-center gap-1 text-xs tabular-nums ${
                                    isLiked ? 'text-[#FF5364]' : 'text-[#969BA7] hover:text-[#FF5364]'
                                  }`}
                                >
                                  <Heart
                                    className={`h-4 w-4 transition-transform duration-200 ${
                                      poppedLikeId === update.id ? 'scale-125' : ''
                                    } ${isLiked ? 'fill-rose-500 text-rose-500' : 'fill-none'}`}
                                    strokeWidth={2}
                                  />
                                  {likeCount}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleSaveUpdate(update.id)}
                                  aria-pressed={isSaved}
                                  aria-label={isSaved ? 'Remove bookmark' : 'Save update'}
                                  className={`inline-flex items-center gap-1 text-xs ${
                                    isSaved ? 'text-[#00D6C9]' : 'text-[#969BA7] hover:text-[#00D6C9]'
                                  }`}
                                >
                                  <Bookmark
                                    className={`h-4 w-4 ${isSaved ? 'fill-current' : 'fill-none'}`}
                                    strokeWidth={2}
                                  />
                                  {isSaved ? 'Saved' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyPostText(update.id, `${update.schoolShort}: ${update.title} — ${update.summary}`)}
                                  className="inline-flex items-center gap-1 text-xs text-[#969BA7] hover:text-[#00D6C9]"
                                >
                                  {copiedMessageId === update.id ? (
                                    <Check className="h-3.5 w-3.5 text-[#00D6C9]" strokeWidth={2} />
                                  ) : (
                                    <Share2 className="h-3.5 w-3.5" strokeWidth={2} />
                                  )}
                                  {copiedMessageId === update.id ? 'Copied' : 'Share'}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}

                    {/* FOR YOU & YARD STREAMS */}
                    {(feedTab === 'foryou' || feedTab === 'yard') && (
                      <>
                        {feedTab === 'foryou' && schoolUpdates[0] && (
                          <article className="flex gap-3 px-4 py-4 transition-colors hover:bg-[#16181D]/40">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#064E3B] font-heading text-xs font-bold text-white">
                              {selectedSchool.short.slice(0, 2)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                                <span className="font-bold text-[#F5F5F7]">{schoolUpdates[0].source}</span>
                                <span className="font-semibold text-[#00D6C9]">{schoolUpdates[0].schoolShort}</span>
                                <span className="text-[#6B7280]">· {schoolUpdates[0].time}</span>
                                <button
                                  type="button"
                                  onClick={() => setFeedTab('updates')}
                                  className="ml-auto text-xs font-semibold text-[#00D6C9]"
                                >
                                  All updates
                                </button>
                              </div>
                              <h3 className="mt-1 font-heading text-sm font-bold leading-snug text-[#F5F5F7]">
                                {schoolUpdates[0].title}
                              </h3>
                              <p className="mt-1 text-sm leading-relaxed text-[#969BA7]">
                                {schoolUpdates[0].summary}
                              </p>
                              <div className="mt-2.5 flex items-center gap-5">
                                <span className="rounded-full bg-[#B6FF55]/10 px-2 py-0.5 text-[11px] font-semibold text-[#B6FF55]">
                                  {schoolUpdates[0].category}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleLikeUpdate(schoolUpdates[0].id)}
                                  className={`inline-flex items-center gap-1 text-xs tabular-nums ${
                                    likedUpdateIds.includes(schoolUpdates[0].id) ? 'text-[#FF5364]' : 'text-[#969BA7] hover:text-[#FF5364]'
                                  }`}
                                >
                                  <Heart
                                    className={`h-4 w-4 transition-transform duration-200 ${
                                      poppedLikeId === schoolUpdates[0].id ? 'scale-125' : ''
                                    } ${likedUpdateIds.includes(schoolUpdates[0].id) ? 'fill-rose-500 text-rose-500' : 'fill-none'}`}
                                    strokeWidth={2}
                                  />
                                  {schoolUpdates[0].likes + (likedUpdateIds.includes(schoolUpdates[0].id) ? 1 : 0)}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleSaveUpdate(schoolUpdates[0].id)}
                                  className={`inline-flex items-center gap-1 text-xs ${
                                    savedUpdateIds.includes(schoolUpdates[0].id) ? 'text-[#00D6C9]' : 'text-[#969BA7] hover:text-[#00D6C9]'
                                  }`}
                                >
                                  <Bookmark
                                    className={`h-4 w-4 ${savedUpdateIds.includes(schoolUpdates[0].id) ? 'fill-current' : 'fill-none'}`}
                                    strokeWidth={2}
                                  />
                                  {savedUpdateIds.includes(schoolUpdates[0].id) ? 'Saved' : 'Save'}
                                </button>
                              </div>
                            </div>
                          </article>
                        )}

                        {homeYardFeed.map((message, index) => (
                          <React.Fragment key={message.id}>
                            <article className="flex gap-3 px-4 py-4 transition-colors hover:bg-[#16181D]/40">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00D6C9]/10 font-heading text-xs font-bold text-[#00D6C9]">
                                {message.nickname.replace(/^@/, '').slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-1.5 text-xs">
                                    <span className="truncate font-bold text-[#F5F5F7]">@{message.nickname}</span>
                                    <span className="shrink-0 font-medium text-[#00D6C9]">
                                      {message.school} · {message.level}
                                    </span>
                                    {message.isFounding && (
                                      <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" strokeWidth={2} aria-label="Founding Member" />
                                    )}
                                  </div>
                                  <span className="shrink-0 text-xs text-[#6B7280]">{message.time}</span>
                                </div>
                                <p className="mt-1.5 break-words text-[15px] leading-relaxed text-[#F5F5F7]">
                                  {message.text}
                                </p>
                                <div className="mt-2.5 flex items-center gap-6">
                                  <button
                                    type="button"
                                    onClick={() => toggleMessageLike(message.id)}
                                    aria-label={message.hasLiked ? 'Unlike post' : 'Like post'}
                                    aria-pressed={message.hasLiked}
                                    className={`inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                                      message.hasLiked ? 'text-[#FF5364]' : 'text-[#969BA7] hover:text-[#FF5364]'
                                    }`}
                                  >
                                    <Heart
                                      className={`h-4 w-4 transition-transform duration-200 ${
                                        poppedLikeId === message.id ? 'scale-125' : ''
                                      } ${message.hasLiked ? 'fill-rose-500 text-rose-500' : 'fill-none'}`}
                                      strokeWidth={2}
                                    />
                                    {message.likes}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveReplyId(message.id)}
                                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#969BA7] hover:text-[#00D6C9]"
                                  >
                                    <MessageCircle className="h-4 w-4" strokeWidth={2} />
                                    <span className="tabular-nums">{message.replies.length}</span>
                                    Reply
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => copyPostText(message.id, `@${message.nickname} (${message.school}): ${message.text}`)}
                                    aria-label="Share post"
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#969BA7] hover:text-[#00D6C9]"
                                  >
                                    {copiedMessageId === message.id ? (
                                      <Check className="h-3.5 w-3.5 text-[#00D6C9]" strokeWidth={2} />
                                    ) : (
                                      <Share2 className="h-3.5 w-3.5" strokeWidth={2} />
                                    )}
                                    {copiedMessageId === message.id ? 'Copied' : 'Share'}
                                  </button>
                                </div>
                              </div>
                            </article>

                            {/* Embed Daily Campus Pulse Poll directly inside For You stream */}
                            {feedTab === 'foryou' && index === 0 && (
                              <section className="space-y-3 px-4 py-4">
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#00D6C9]">
                                    <BarChart2 className="h-4 w-4" strokeWidth={2} />
                                    Daily Campus Pulse
                                  </span>
                                  <span className="text-xs text-[#6B7280]">Anonymous poll</span>
                                </div>
                                <p className="font-heading text-sm font-bold leading-snug text-[#F5F5F7]">
                                  {poll.question}
                                </p>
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
                                        className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all ${
                                          picked
                                            ? 'border-[#00D6C9] bg-[#00D6C9]/10 font-semibold text-[#F5F5F7]'
                                            : 'border-[#22252C] bg-[#16181D] text-[#F5F5F7] hover:border-[#00D6C9]/40'
                                        }`}
                                      >
                                        {pollChoice !== null && (
                                          <div
                                            className="absolute inset-y-0 left-0 bg-[#00D6C9]/15 transition-all duration-500"
                                            style={{ width: `${pct}%` }}
                                          />
                                        )}
                                        <div className="relative flex items-center justify-between gap-2">
                                          <span>{opt.label}</span>
                                          {pollChoice !== null && (
                                            <span className="font-bold text-[#00D6C9] tabular-nums">{pct}%</span>
                                          )}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                                {pollWarning && (
                                  <p role="status" className="text-xs text-[#FF5364]">{pollWarning}</p>
                                )}
                              </section>
                            )}

                            {/* Embed Fact or Cap? hero quiz card inside For You stream */}
                            {feedTab === 'foryou' && index === 1 && (
                              <div className="px-4 py-4">
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('blitz')}
                                  className="flex w-full items-center justify-between gap-4 rounded-2xl bg-[#064E3B] p-4 text-left text-white shadow-sm transition-transform active:scale-[0.99]"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="rounded-lg bg-white/15 p-1 text-white">
                                        <Zap className="h-3.5 w-3.5" strokeWidth={2} />
                                      </span>
                                      <span className="text-xs font-semibold text-[#D1FAE5]">
                                        {blitzCompleted ? 'Completed today' : '30-sec daily quiz'}
                                      </span>
                                    </div>
                                    <h3 className="mt-2 font-heading text-base font-bold text-white">
                                      Fact or Cap?
                                    </h3>
                                    <p className="mt-0.5 text-xs text-[#D1FAE5]">
                                      Score points for {selectedSchool.short} before 8:00 AM WAT reset
                                    </p>
                                  </div>
                                  <ChevronRight className="h-5 w-5 shrink-0 text-[#D1FAE5]" strokeWidth={2} />
                                </button>
                              </div>
                            )}
                          </React.Fragment>
                        ))}

                        {homeYardFeed.length === 0 && (
                          <p className="px-4 py-10 text-center text-xs text-[#969BA7]">
                            No posts here yet. Start the conversation for {selectedSchool.short} above.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* DESKTOP RIGHT RAIL */}
            <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
              {/* Quick Course Search */}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setActiveTab('courses');
                }}
                className="jotta-card relative rounded-2xl p-3"
              >
                <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" aria-hidden="true" strokeWidth={2} />
                <input
                  type="search"
                  aria-label="Search courses or topics"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search courses (GST 101, PUH 101)..."
                  className="w-full rounded-xl border border-[#22252C] bg-[#16181D] py-2.5 pl-10 pr-4 text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
                />
              </form>

              {/* Progress Strip & Campus Wars */}
              <section className="jotta-card space-y-4 rounded-2xl p-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Shield className="h-4 w-4 text-[#00D6C9]" strokeWidth={2} />
                      <h2 className="font-heading text-xs font-bold text-[#F5F5F7]">Carryover Shield</h2>
                    </div>
                    <span className={`text-xs font-semibold ${shieldInfo.text}`}>
                      {shieldInfo.label} (<span className="tabular-nums">{shieldPercent}%</span>)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#20232B]">
                    <div
                      className="h-full bg-[#00D6C9] transition-all duration-500"
                      style={{ width: `${shieldPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#969BA7]">
                    <span className="flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-[#B6FF55]" strokeWidth={2} />
                      <span className="tabular-nums font-semibold text-[#F5F5F7]">{streakDays}d</span> streak
                    </span>
                    <span className="font-semibold text-[#F5F5F7] tabular-nums">{userPoints} pts</span>
                  </div>
                </div>

                <div className="border-t border-[#22252C] pt-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Trophy className="h-4 w-4 text-[#B6FF55]" strokeWidth={2} />
                      <h2 className="font-heading text-xs font-bold text-[#F5F5F7]">Campus Wars</h2>
                    </div>
                    <span className="text-xs text-[#969BA7]">Top 3 schools</span>
                  </div>

                  <div className="space-y-1.5">
                    {sortedSchools.slice(0, 3).map((sch, idx) => {
                      const isMine = sch.id === selectedSchool.id;
                      return (
                        <div
                          key={sch.id}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                            isMine
                              ? 'border-[#00D6C9]/40 bg-[#00D6C9]/5'
                              : 'border-[#22252C] bg-[#16181D]'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold text-[#F5F5F7]">
                            <span className="w-4 font-bold text-[#969BA7] tabular-nums">{idx + 1}.</span>
                            {sch.short}
                          </span>
                          <span className="font-medium text-[#969BA7] tabular-nums">
                            {(sch.points / 1000).toFixed(1)}k pts
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Founding Pass Callout */}
              <div className="jotta-card flex items-center justify-between gap-3 rounded-2xl p-3.5">
                <div>
                  <p className="font-heading text-xs font-bold text-[#F5F5F7]">
                    Founding Pass · <span className="tabular-nums">₦2,500</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#969BA7]">Full notes, audio &amp; unlimited chat</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('pass')}
                  className="shrink-0 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#065F46] tabular-nums"
                >
                  {foundingSeatsLeft} left
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* ================= THE YARD (LIVE CHAT) TAB ================= */}
        {activeTab === 'yard' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-heading text-lg font-extrabold text-[#F5F5F7]">The Campus Yard</h2>
                <p className="text-xs text-[#969BA7]">Banter, test updates &amp; study tips across Nigeria</p>
              </div>
              <span className="text-xs font-bold bg-[#B6FF55]/10 text-[#B6FF55] border border-[#B6FF55]/30 px-2.5 py-1 rounded-full tabular-nums">
                {freeMsgsLeft} free left
              </span>
            </div>

            {/* Scope Filter */}
            <div className="flex gap-1.5 p-1 bg-elevated rounded-xl">
              <button
                onClick={() => setYardFilter('all')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  yardFilter === 'all' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                All Naija Campuses
              </button>
              <button
                onClick={() => setYardFilter('myschool')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  yardFilter === 'myschool' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                {selectedSchool.short} Only
              </button>
              <button
                onClick={() => setYardFilter('hot')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  yardFilter === 'hot' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                Hot / Trending
              </button>
            </div>

            {/* Compose Form */}
            <form onSubmit={handleSendChat} className="jotta-card space-y-2 rounded-2xl p-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Chat message"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    currentUser?.profile
                      ? `Drop gist as @${currentUser.profile.nickname} (${selectedSchool.short})...`
                      : `Drop gist in The Yard (${selectedSchool.short})...`
                  }
                  className="flex-1 min-w-0 px-3 py-3 bg-[#16181D] border border-[#22252C] rounded-xl text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={chatSubmitting}
                  className="flex items-center justify-center rounded-xl bg-[#047857] px-4 py-3 text-white transition-colors hover:bg-[#065F46]"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              {chatWarning && (
                <p className="text-xs font-semibold text-[#FF5364] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {chatWarning}
                </p>
              )}
            </form>

            {/* Messages Stream */}
            <div className="space-y-2.5">
              {visibleMessages.map((message) => (
                <YardPost
                  key={message.id}
                  message={message}
                  poppedLikeId={poppedLikeId}
                  expandedReplyIds={expandedReplyIds}
                  replyDrafts={replyDrafts}
                  replySubmittingIds={replySubmittingIds}
                  onLike={toggleMessageLike}
                  onToggleReply={toggleReplyThread}
                  onReplyDraftChange={(messageId, value) =>
                    setReplyDrafts((current) => ({ ...current, [messageId]: value }))
                  }
                  onReplySubmit={handleSendChat}
                />
              ))}
            </div>
          </div>
        )}

        {/* ================= FACT OR CAP BLITZ TAB ================= */}
        {activeTab === 'blitz' && (
          <div className="space-y-4">
            {blitzCompleted ? (
              <div className="p-6 bg-[#0D0E12] border border-[#22252C] text-[#F5F5F7] rounded-3xl shadow-xl space-y-4 text-center">
                <CheckCircle2 className="w-10 h-10 mx-auto text-[#B6FF55]" strokeWidth={2} />
                <h2 className="font-heading text-xl font-extrabold">Done for the day</h2>
                <p className="font-heading text-sm font-bold tabular-nums">
                  {correctIds.length} / {blitzCards.length} Correct
                </p>
                <p className="text-xs text-[#969BA7]">
                  Come back tomorrow at 8:00 AM WAT for fresh questions
                </p>
                <p className="font-heading text-lg font-black text-[#00D6C9] tabular-nums flex items-center justify-center gap-1" aria-live="polite">
                  <Clock className="w-4 h-4" strokeWidth={2} />
                  {resetCountdown}
                </p>
                <button
                  type="button"
                  onClick={copyBlitzResult}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#047857] py-3 font-heading text-sm font-bold text-white transition-colors hover:bg-[#065F46]"
                >
                  {copiedResult ? <Check className="w-4 h-4" strokeWidth={2} /> : <Share2 className="w-4 h-4" strokeWidth={2} />}
                  {copiedResult ? 'Copied!' : 'Share Score on WhatsApp'}
                </button>
                <section className="rounded-2xl border border-[#22252C] bg-[#16181D] p-4 text-left">
                  <h3 className="font-heading text-sm font-bold text-[#F5F5F7]">Campus Rank Impact</h3>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-[#00D6C9]">{selectedSchool.short}</span>
                    <span className="font-heading text-lg font-extrabold tabular-nums text-[#F5F5F7]">
                      #{sortedSchools.findIndex((school) => school.id === selectedSchool.id) + 1}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#969BA7]">
                    <span className="tabular-nums">{correctIds.length * 15}</span> points contributed today
                  </p>
                </section>
                <section className="rounded-2xl border border-[#22252C] bg-[#16181D] p-4 text-left">
                  <h3 className="font-heading text-sm font-bold text-[#F5F5F7]">Today&apos;s Answer Breakdown</h3>
                  <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                    {blitzCards
                      .filter((card) => playedIds.includes(card.id))
                      .map((card) => {
                        const wasCorrect = correctIds.includes(card.id);
                        return (
                          <article key={card.id} className="rounded-xl border border-[#22252C] bg-[#0D0E12] p-3">
                            <p className="text-xs leading-relaxed text-[#F5F5F7]">{card.statement}</p>
                            <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-[#00D6C9]">
                              {card.isFact ? (
                                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                              ) : (
                                <X className="h-3.5 w-3.5 text-[#FF5364]" strokeWidth={2} />
                              )}
                              Correct answer: {card.isFact ? 'FACT' : 'CAP'}
                              <span className={wasCorrect ? 'text-[#B6FF55]' : 'text-[#FF5364]'}>
                                {wasCorrect ? '• Correct' : '• Review'}
                              </span>
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#969BA7]">
                              {wasCorrect ? card.rightMsg : card.wrongMsg}
                            </p>
                          </article>
                        );
                      })}
                  </div>
                </section>
                {blitzWarning && <p role="status" className="text-xs text-[#FF5364]">{blitzWarning}</p>}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-heading text-lg font-extrabold text-[#F5F5F7] flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-[#B6FF55]" strokeWidth={2} />
                      Fact or Cap?
                    </h2>
                    <p className="text-xs text-[#969BA7]">Tap fast to earn points for {selectedSchool.short}</p>
                  </div>
                  <span className="text-xs font-bold text-[#00D6C9] bg-[#00D6C9]/10 px-2.5 py-1 rounded-lg tabular-nums">
                    Card {blitzIdx + 1} / {blitzCards.length}
                  </span>
                </div>

                <div className="p-6 bg-[#0D0E12] border border-[#22252C] text-[#F5F5F7] rounded-3xl shadow-xl space-y-5">
                  <span className="inline-block text-xs font-bold uppercase tracking-wider bg-[#16181D] px-2.5 py-1 rounded-md text-[#969BA7]">
                    {blitzCards[blitzIdx]?.tag}
                  </span>

                  <p className="text-lg font-bold leading-relaxed">
                    &ldquo;{blitzCards[blitzIdx]?.statement}&rdquo;
                  </p>

                  {!blitzResult ? (
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <button
                        onClick={() => handleBlitzAnswer(true)}
                        disabled={blitzSubmitting}
                        className="py-3.5 bg-[#B6FF55] hover:bg-[#A5F044] text-[#090A0D] font-heading font-bold rounded-2xl text-sm active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                        <Check className="w-4 h-4" strokeWidth={2} /> FACT
                      </button>
                      <button
                        onClick={() => handleBlitzAnswer(false)}
                        disabled={blitzSubmitting}
                        className="py-3.5 bg-[#16181D] border border-[#FF5364]/50 text-[#FF5364] font-heading font-bold rounded-2xl text-sm active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                        <X className="w-4 h-4" strokeWidth={2} /> CAP
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`p-4 rounded-2xl border space-y-3 ${
                        blitzResult.correct
                          ? 'bg-[#B6FF55]/10 border-[#B6FF55]/40'
                          : 'bg-[#FF5364]/10 border-[#FF5364]/40'
                      }`}
                    >
                      <p className="text-sm font-bold">{blitzResult.msg}</p>
                      <button
                        onClick={nextBlitzCard}
                        className="w-full py-2.5 bg-[#16181D] border border-[#22252C] text-[#F5F5F7] font-heading font-bold text-xs rounded-xl"
                      >
                        {playedIds.length >= blitzCards.length
                          ? "Finish Today's Blitz →"
                          : 'Next Card →'}
                      </button>
                    </div>
                  )}
                  {blitzWarning && <p role="status" className="text-xs text-[#FF5364]">{blitzWarning}</p>}
                </div>
              </>
            )}
          </div>
        )}

        {/* ================= COURSES TAB ================= */}
        {activeTab === 'courses' && (
          <div className="space-y-3.5">
            <Link href="/cgpa" className="jotta-card flex items-center justify-between gap-3 rounded-2xl p-4 transition-colors hover:bg-[#16181D]">
              <span>
                <span className="block font-heading text-sm font-bold text-[#F5F5F7]">CGPA Calculator</span>
                <span className="mt-1 block text-xs text-[#969BA7]">Plan your semester results and target GPA.</span>
              </span>
              <Calculator className="h-5 w-5 shrink-0 text-[#00D6C9]" strokeWidth={2} />
            </Link>
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" strokeWidth={2} />
              <input
                type="search"
                aria-label="Search courses or topics"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search courses or topics (e.g. GST 101, PUH)..."
                className="w-full pl-10 pr-4 py-2.5 bg-[#16181D] border border-[#22252C] rounded-xl text-xs text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
              />
            </div>

            <div className="flex gap-1.5 p-1 bg-elevated rounded-xl">
              <button
                onClick={() => setLevel('100')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  level === '100' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                100 Level
              </button>
              <button
                onClick={() => setLevel('200')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  level === '200' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                200 Level
              </button>
              <button
                onClick={() => setLevel('300')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  level === '300' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                300 Level
              </button>
              <button
                onClick={() => setLevel('400')}
                className={`flex-1 py-2.5 text-sm font-bold rounded-lg ${
                  level === '400' ? 'bg-[var(--bg-control)] text-[#F5F5F7] shadow-sm' : 'text-[#969BA7]'
                }`}
              >
                400 Level
              </button>
            </div>

            <p className="text-xs font-semibold text-[#969BA7]" aria-live="polite">
              <span className="tabular-nums">{filteredCourses.length}</span> {filteredCourses.length === 1 ? 'course' : 'courses'} for {level} Level
            </p>

            <div className="space-y-3">
              {filteredCourses.length === 0 && (
                <div className="p-6 bg-[#0D0E12] border border-dashed border-[#22252C] rounded-2xl text-center">
                  <p className="font-heading text-sm font-bold text-[#F5F5F7]">No courses match &ldquo;{searchQuery}&rdquo;</p>
                  <p className="text-xs text-[#969BA7] mt-1">Try a course code like PUH 201 or switch level.</p>
                </div>
              )}

              {filteredCourses.map((course) => (
                <Link
                  href={course.id ? `/courses/${course.id}` : '/'}
                  key={course.code}
                  className={`jotta-card block rounded-2xl p-4 transition-colors ${
                    course.isFree ? 'hover:bg-[#16181D]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                          course.isFree
                            ? 'bg-[#00D6C9]/10 text-[#00D6C9]'
                            : 'bg-elevated text-[#C4C8D1]'
                        }`}
                      >
                        {course.code}
                      </span>
                      <span className="text-xs text-[#969BA7]">{course.scope}</span>
                    </div>
                    {course.topicCount > 0 ? (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[#B6FF55]">
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} /> Free preview
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[#969BA7]">
                        <Lock className="h-3.5 w-3.5" /> Pass required
                      </span>
                    )}
                  </div>
                  <h3 className="font-heading font-bold text-base text-[#F5F5F7] mb-1 text-pretty">{course.title}</h3>
                  <p className="text-sm text-[#969BA7] mb-3 leading-relaxed">{course.description}</p>
                  <div className="flex items-center justify-between text-sm pt-2.5 border-t border-[#22252C]">
                    <span className="text-[#969BA7]">
                      <span className="tabular-nums">{course.topicCount}</span> {course.topicCount === 1 ? 'Topic' : 'Topics'} • Quizzes
                    </span>
                    <span
                      className={`py-1 flex items-center gap-0.5 ${
                        course.isFree ? 'font-bold text-[#00D6C9]' : 'font-semibold text-[#6B7280]'
                      }`}
                    >
                      View Topics <ChevronRight className="w-4 h-4" />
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
      </main>

      {/* Floating Snap Assignment Action Button (FAB) */}
      {(activeTab === 'home' || activeTab === 'yard' || activeTab === 'courses') && (
        <button
          type="button"
          onClick={() => setShowCoachModal(true)}
          aria-label="Snap assignment for step-by-step help"
          title="Snap Assignment"
          className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#047857] text-white shadow-lg transition-all hover:bg-[#065F46] active:scale-95 lg:right-8"
        >
          <Camera className="h-5 w-5" strokeWidth={2.2} />
        </button>
      )}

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

      {/* 2. Sticky Native-Feel Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 w-full bg-obsidian/95 backdrop-blur-md border-t border-[#22252C]">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-around px-2 py-1.5">
        <button
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl ${
            activeTab === 'home' ? 'text-[#00D6C9]' : 'text-[#6B7280]'
          }`}
        >
          <Home className="w-5 h-5" strokeWidth={2} />
          <span className="text-xs font-bold">Home</span>
        </button>

        <button
          onClick={() => setActiveTab('yard')}
          className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl ${
            activeTab === 'yard' ? 'text-[#00D6C9]' : 'text-[#6B7280]'
          }`}
        >
          <MessageSquare className="w-5 h-5" strokeWidth={2} />
          <span className="text-xs font-bold">The Yard</span>
        </button>

        <button
          onClick={() => setActiveTab('blitz')}
          className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl ${
            activeTab === 'blitz' ? 'text-[#00D6C9]' : 'text-[#6B7280]'
          }`}
        >
          <Zap className="w-5 h-5" strokeWidth={2} />
          <span className="text-xs font-bold">Fact/Cap</span>
        </button>

        <button
          onClick={() => setActiveTab('courses')}
          className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl ${
            activeTab === 'courses' ? 'text-[#00D6C9]' : 'text-[#6B7280]'
          }`}
        >
          <BookOpen className="w-5 h-5" strokeWidth={2} />
          <span className="text-xs font-bold">Courses</span>
        </button>

        <button
          onClick={() => setActiveTab('pass')}
          className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl ${
            activeTab === 'pass' ? 'text-[#00D6C9]' : 'text-[#6B7280]'
          }`}
        >
          <Ticket className="w-5 h-5" strokeWidth={2} />
          <span className="text-xs font-bold">Pass</span>
        </button>
        </div>
      </nav>

      {/* 3. School Selection Modal (Multi-School Architecture) */}
      {showSchoolModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-[#0D0E12] border border-[#22252C] rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#22252C] pb-2.5">
              <div>
                <h3 className="font-heading font-extrabold text-base text-[#F5F5F7]">Choose Your Campus</h3>
                <p className="text-xs text-[#969BA7]">Added by Admin • Earn points for your school</p>
              </div>
              <button
                onClick={() => setShowSchoolModal(false)}
                aria-label="Close campus picker"
                className="p-2 -m-1 text-[#6B7280] hover:text-[#C4C8D1] rounded-lg"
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
                      ? 'border-[#00D6C9] bg-[#00D6C9]/5'
                      : 'border-[#22252C] hover:bg-[#16181D]'
                  }`}
                >
                  <div>
                    <span className="font-extrabold text-xs text-[#F5F5F7] block">{sch.short}</span>
                    <span className="text-xs text-[#969BA7]">{sch.name}</span>
                  </div>
                  <span className="text-xs font-bold text-[#969BA7] tabular-nums">{sch.points.toLocaleString()} pts</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. Snap Assignment Rescue Preview Modal */}
      {showCoachModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0D0E12] border border-[#22252C] rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#00D6C9] flex items-center gap-1.5">
                <Camera className="w-4 h-4" strokeWidth={2} /> Assignment Rescue
              </span>
              <button
                onClick={() => setShowCoachModal(false)}
                aria-label="Close assignment rescue"
                className="p-2 -m-1 text-[#6B7280] hover:text-[#C4C8D1] rounded-lg"
              >
                <X className="w-5 h-5" strokeWidth={2} />
              </button>
            </div>
            <p className="text-xs text-[#969BA7]">
              Type your assignment question or attach a clear photo of the problem for a step-by-step explanation:
            </p>
            <textarea
              aria-label="Assignment question"
              value={coachText}
              onChange={(e) => setCoachText(e.target.value)}
              placeholder="e.g. Differentiate between active and passive disease surveillance..."
              rows={3}
              className="w-full p-2.5 bg-[#16181D] border border-[#22252C] rounded-xl text-xs text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
            />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => cameraInputRef.current?.click()} className="rounded-xl border border-[#22252C] bg-[#16181D] px-3 py-2.5 text-xs font-semibold text-[#F5F5F7]">
                <Camera className="mr-1.5 inline h-4 w-4" strokeWidth={2} /> Take Photo
              </button>
              <button type="button" onClick={() => uploadInputRef.current?.click()} className="rounded-xl border border-[#22252C] bg-[#16181D] px-3 py-2.5 text-xs font-semibold text-[#F5F5F7]">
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
              <div className="rounded-xl border border-[#22252C] bg-[#16181D] p-2">
                <img src={coachImageUrl} alt={`Assignment image: ${coachImage.name}`} className="max-h-48 w-full rounded-lg object-contain" />
                <p className="mt-1 truncate text-[11px] text-[#969BA7]">{coachImage.name}</p>
              </div>
            )}
            <button
              type="button"
              onClick={handleCoachSubmit}
              disabled={coachSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#047857] py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#065F46]"
            >
              <Zap className="w-4 h-4" strokeWidth={2} /> {coachSubmitting ? 'Working…' : 'Break It Down Fast'}
            </button>

            {coachAnswer && (
              <div className="p-3 bg-[#00D6C9]/10 border border-[#00D6C9]/25 rounded-xl text-xs text-[#F5F5F7] leading-relaxed">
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
  );
}
