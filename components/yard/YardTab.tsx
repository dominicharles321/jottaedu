'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  Flag,
  Flame,
  Heart,
  Image as ImageIcon,
  LoaderCircle,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  Pause,
  Pin,
  Play,
  Search,
  Send,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import type { ChatMessage, CurrentUser, School } from '@/components/shell/types';
import { compressYardImage } from '@/components/yard/imageUtils';
import { getYardTagLabel, YARD_TAGS } from '@/lib/yardMedia';

type YardFilterTab = 'all' | 'dms' | 'groups' | 'trending';

interface ThreadBubble {
  id: string;
  sender: 'me' | 'them';
  author: string;
  text: string;
  time: string;
  read?: boolean;
  isVoice?: boolean;
  voiceSeconds?: number;
  reactions?: string[];
}

interface ConversationItem {
  id: string;
  kind: 'dm' | 'group';
  name: string;
  shortName: string;
  initials: string;
  statusLocation: string;
  ringTone: 'cyan' | 'violet';
  unreadTone: 'cyan' | 'violet';
  online: boolean;
  preview: string;
  time: string;
  unread: number;
  pinned?: string;
  memberCount?: number;
  liveLabel?: string;
  messages: ThreadBubble[];
}

const STORAGE_THREADS_KEY = 'jotta-yard-threads-v3';
const VOICE_WAVE = [8, 16, 10, 22, 14, 24, 18, 12, 24, 20, 14, 18, 10, 16, 8];

function makeSeedConversations(schoolShort: string): ConversationItem[] {
  return [
    {
      id: 'dm-chidinma',
      kind: 'dm',
      name: 'Chidinma Okafor',
      shortName: 'Chidinma',
      initials: 'CO',
      statusLocation: 'ETF Hall B',
      ringTone: 'cyan',
      unreadTone: 'cyan',
      online: true,
      preview: 'Saved you a front-row socket seat right...',
      time: '1:04 PM',
      unread: 2,
      messages: [
        {
          id: 'c1',
          sender: 'them',
          author: 'Chidinma',
          text: 'Yo! Data Structures lab just got moved to ETF Hall B.',
          time: '12:58 PM',
          reactions: ['🔥'],
        },
        {
          id: 'c2',
          sender: 'me',
          author: 'You',
          text: 'Good catch, grabbing my charger now. Are back rows full?',
          time: '1:00 PM',
          read: true,
        },
        {
          id: 'c3',
          sender: 'them',
          author: 'Chidinma',
          text: 'Voice note',
          time: '1:02 PM',
          isVoice: true,
          voiceSeconds: 14,
          reactions: ['🙌'],
        },
        {
          id: 'c4',
          sender: 'them',
          author: 'Chidinma',
          text: 'Saved you a front-row socket seat right near the window.',
          time: '1:04 PM',
        },
      ],
    },
    {
      id: 'grp-csc301',
      kind: 'group',
      name: 'CSC 301 Study Squad',
      shortName: 'CSC 301',
      initials: 'CS',
      statusLocation: '18 live',
      ringTone: 'violet',
      unreadTone: 'violet',
      online: true,
      preview: 'Chidinma: Dropped the annotated...',
      time: '12:55 PM',
      unread: 4,
      memberCount: 18,
      liveLabel: 'CSC 301 Lab Drop',
      pinned: 'Exam timetable & 2024 past questions pinned',
      messages: [
        {
          id: 'g1',
          sender: 'them',
          author: 'Chidinma',
          text: 'Dropped the annotated recursion & tree traversal PDF in Notes.',
          time: '12:51 PM',
          reactions: ['🔥'],
        },
        {
          id: 'g2',
          sender: 'me',
          author: 'You',
          text: 'Life saver! Going through the 60s Gist before 2 PM lab.',
          time: '12:53 PM',
          read: true,
        },
      ],
    },
    {
      id: 'dm-emeka',
      kind: 'dm',
      name: 'Emeka Nwosu',
      shortName: 'Emeka',
      initials: 'EN',
      statusLocation: 'MTH 204',
      ringTone: 'violet',
      unreadTone: 'violet',
      online: true,
      preview: 'Pull up by 4 PM so we lock Pod 3 before...',
      time: '12:41 PM',
      unread: 1,
      messages: [
        {
          id: 'e1',
          sender: 'them',
          author: 'Emeka',
          text: 'Pull up by 4 PM so we lock Pod 3 before night readers fill up.',
          time: '12:41 PM',
          reactions: ['🙌'],
        },
      ],
    },
    {
      id: 'dm-zainab',
      kind: 'dm',
      name: 'Zainab Musa',
      shortName: 'Zainab',
      initials: 'ZM',
      statusLocation: '24h Library',
      ringTone: 'cyan',
      unreadTone: 'cyan',
      online: true,
      preview: 'Yep! Confirmed at the front desk through...',
      time: '11:20 AM',
      unread: 0,
      messages: [
        {
          id: 'z1',
          sender: 'them',
          author: 'Zainab',
          text: `Yep! Confirmed at the front desk through ${schoolShort} exam week.`,
          time: '11:20 AM',
        },
      ],
    },
    {
      id: 'grp-mth204',
      kind: 'group',
      name: 'MTH 204 Night Revision',
      shortName: 'MTH 204',
      initials: 'M2',
      statusLocation: '27 live',
      ringTone: 'cyan',
      unreadTone: 'cyan',
      online: true,
      preview: 'Amara: Bringing extra graph sheets for...',
      time: '10:48 AM',
      unread: 3,
      memberCount: 27,
      liveLabel: 'MTH 204 Night Prep',
      pinned: 'Eigenvalues & Laplace worked examples tonight 8 PM',
      messages: [
        {
          id: 'm1',
          sender: 'them',
          author: 'Amara',
          text: 'Bringing extra graph sheets for tonight’s revision session.',
          time: '10:48 AM',
        },
      ],
    },
    {
      id: 'dm-tobi',
      kind: 'dm',
      name: 'Tobi Adeyemi',
      shortName: 'Tobi',
      initials: 'TA',
      statusLocation: 'Tech Club',
      ringTone: 'violet',
      unreadTone: 'violet',
      online: false,
      preview: 'Ready for the 5 PM Jotta prototype demo on...',
      time: 'Yesterday',
      unread: 0,
      messages: [
        {
          id: 't1',
          sender: 'them',
          author: 'Tobi',
          text: 'Ready for the 5 PM campus tech club demo today.',
          time: 'Yesterday',
        },
      ],
    },
    {
      id: 'dm-amara',
      kind: 'dm',
      name: 'Amara Okeke',
      shortName: 'Amara',
      initials: 'AO',
      statusLocation: 'Shuttle Park',
      ringTone: 'cyan',
      unreadTone: 'cyan',
      online: true,
      preview: 'No queue at Main Gate right now!',
      time: 'Yesterday',
      unread: 0,
      messages: [
        {
          id: 'ao1',
          sender: 'them',
          author: 'Amara',
          text: 'No queue at Main Gate shuttle stand right now.',
          time: 'Yesterday',
        },
      ],
    },
  ];
}

export interface DmTarget {
  nickname: string;
  school: string;
  level?: string;
  department?: string;
}

interface DirectoryPerson {
  id: string;
  nickname: string;
  department: string;
  level: string;
  schoolShort: string;
  schoolName: string;
  isFoundingMember: boolean;
}

interface YardTabProps {
  isDarkMode: boolean;
  selectedSchool: School;
  currentUser: CurrentUser | null;
  initialMessages: ChatMessage[];
  initialMediaDbReady: boolean;
  freeMsgsLeft: number;
  poppedLikeId: string | null;
  copiedMessageId: string | null;
  pendingDmTarget?: DmTarget | null;
  onPendingDmConsumed?: () => void;
  onRequireAuth: (reason: string) => boolean;
  onLike: (id: string) => void;
  onOpenReply: (id: string) => void;
  onShare: (id: string, text: string) => void;
  onReport: (id: string) => Promise<void>;
  onPostCreated: (msg: ChatMessage) => void;
  onMessagesSynced: (messages: ChatMessage[]) => void;
  onUnreadChange?: (count: number) => void;
}

export function YardTab({
  selectedSchool,
  currentUser,
  initialMessages,
  freeMsgsLeft,
  copiedMessageId,
  pendingDmTarget,
  onPendingDmConsumed,
  onRequireAuth,
  onLike,
  onOpenReply,
  onShare,
  onReport,
  onPostCreated,
  onMessagesSynced,
  onUnreadChange,
}: YardTabProps) {
  const [filterTab, setFilterTab] = useState<YardFilterTab>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [conversations, setConversations] = useState<ConversationItem[]>(() =>
    makeSeedConversations(selectedSchool.short)
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadDraft, setThreadDraft] = useState('');
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);

  // Student discovery / New DM modal state
  const [findPeopleOpen, setFindPeopleOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peopleResults, setPeopleResults] = useState<DirectoryPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState('');

  // Real DB-backed public Trending posts & media upload state
  const [posts, setPosts] = useState<ChatMessage[]>(initialMessages);
  const [tagFilter, setTagFilter] = useState<string>('');
  const [composerText, setComposerText] = useState('');
  const [composerTag, setComposerTag] = useState<string>('gist');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const hasVisitedThreadRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(`${STORAGE_THREADS_KEY}-${selectedSchool.short}`);
      if (saved) {
        setConversations(JSON.parse(saved) as ConversationItem[]);
      } else {
        setConversations(makeSeedConversations(selectedSchool.short));
      }
    } catch {
      setConversations(makeSeedConversations(selectedSchool.short));
    }
  }, [selectedSchool.short]);

  useEffect(() => {
    const unread = conversations.reduce((sum, item) => sum + item.unread, 0);
    onUnreadChange?.(unread);
    try {
      window.localStorage.setItem(
        `${STORAGE_THREADS_KEY}-${selectedSchool.short}`,
        JSON.stringify(conversations)
      );
    } catch {
      // ignore storage quota
    }
  }, [conversations, onUnreadChange, selectedSchool.short]);

  useEffect(() => {
    if (!filterMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filterMenuOpen]);

  const fetchTrending = useCallback(async () => {
    try {
      const params = new URLSearchParams({ tab: 'trending' });
      if (tagFilter) params.set('tag', tagFilter);
      const response = await fetch(`/api/yard?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { posts?: ChatMessage[]; messages?: ChatMessage[] };
      const incoming = Array.isArray(data.posts) ? data.posts : data.messages;
      if (Array.isArray(incoming)) {
        setPosts(incoming);
        onMessagesSynced(incoming);
      }
    } catch {
      // keep existing posts
    }
  }, [onMessagesSynced, tagFilter]);

  useEffect(() => {
    if (filterTab !== 'trending') return;
    void fetchTrending();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchTrending();
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [fetchTrending, filterTab]);

  const openThread = (id: string) => {
    hasVisitedThreadRef.current = true;
    setActiveThreadId(id);
    setConversations((prev) =>
      prev.map((item) => (item.id === id ? { ...item, unread: 0 } : item))
    );
  };

  const startOrOpenDm = useCallback(
    (target: DmTarget) => {
      const cleanHandle = target.nickname.replace(/^@/, '').trim();
      if (!cleanHandle) return;
      const threadId = `dm-user-${cleanHandle.toLowerCase()}`;
      setConversations((prev) => {
        const exists = prev.find(
          (item) =>
            item.id === threadId ||
            (item.kind === 'dm' && item.shortName.toLowerCase() === cleanHandle.toLowerCase())
        );
        if (exists) {
          return prev.map((item) => (item.id === exists.id ? { ...item, unread: 0 } : item));
        }
        const initials = cleanHandle.slice(0, 2).toUpperCase();
        const meta = [target.school, target.level, target.department].filter(Boolean).join(' · ');
        const created: ConversationItem = {
          id: threadId,
          kind: 'dm',
          name: `@${cleanHandle}`,
          shortName: cleanHandle,
          initials,
          statusLocation: meta || selectedSchool.short,
          ringTone: 'cyan',
          unreadTone: 'cyan',
          online: true,
          preview: 'New conversation — say hi!',
          time: 'Now',
          unread: 0,
          messages: [],
        };
        return [created, ...prev];
      });
      hasVisitedThreadRef.current = true;
      setFilterTab('dms');
      setFindPeopleOpen(false);
      setActiveThreadId(threadId);
    },
    [selectedSchool.short]
  );

  // Consume external DM triggers (from HomeFeed or ReplySheet)
  useEffect(() => {
    if (!pendingDmTarget) return;
    startOrOpenDm(pendingDmTarget);
    onPendingDmConsumed?.();
  }, [onPendingDmConsumed, pendingDmTarget, startOrOpenDm]);

  // Live student search against /api/yard/people when Find Classmates sheet is open
  useEffect(() => {
    if (!findPeopleOpen) return;
    if (!currentUser) {
      setPeopleResults([]);
      setPeopleError('Sign in to search registered Jotta students, or tap a classmate below.');
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setPeopleLoading(true);
      setPeopleError('');
      const params = new URLSearchParams();
      if (peopleQuery.trim()) params.set('q', peopleQuery.trim());
      fetch(`/api/yard/people?${params.toString()}`, { cache: 'no-store' })
        .then(async (res) => {
          const data = (await res.json()) as { people?: DirectoryPerson[]; error?: string };
          if (!res.ok) throw new Error(data.error ?? 'Could not search classmates.');
          if (active) setPeopleResults(Array.isArray(data.people) ? data.people : []);
        })
        .catch((err) => {
          if (active) setPeopleError(err instanceof Error ? err.message : 'Search failed.');
        })
        .finally(() => {
          if (active) setPeopleLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentUser, findPeopleOpen, peopleQuery]);

  // Unique recent classmates derived from real public Yard/Home posts (instant suggestions!)
  const recentPosters = useMemo(() => {
    const seen = new Set<string>();
    const myNick = currentUser?.profile?.nickname?.toLowerCase();
    const list: DmTarget[] = [];
    for (const post of posts) {
      const key = post.nickname.toLowerCase();
      if (!key || key === myNick || seen.has(key)) continue;
      seen.add(key);
      list.push({ nickname: post.nickname, school: post.school, level: post.level });
      if (list.length >= 12) break;
    }
    return list;
  }, [currentUser?.profile?.nickname, posts]);

  const sendThreadMessage = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeThreadId || !threadDraft.trim()) return;
    const text = threadDraft.trim();
    const now = new Date();
    const hrs = now.getHours();
    const ampm = hrs >= 12 ? 'PM' : 'AM';
    const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
    const timeLabel = `${h12}:${String(now.getMinutes()).padStart(2, '0')} ${ampm}`;
    const newBubble: ThreadBubble = {
      id: `msg-${Date.now()}`,
      sender: 'me',
      author: currentUser?.profile?.nickname ?? 'You',
      text,
      time: timeLabel,
      read: true,
    };
    setConversations((prev) =>
      prev.map((item) =>
        item.id === activeThreadId
          ? {
              ...item,
              preview: text,
              time: timeLabel,
              messages: [...item.messages, newBubble],
            }
          : item
      )
    );
    setThreadDraft('');
  };

  const toggleBubbleReaction = (threadId: string, bubbleId: string, emoji: string) => {
    setConversations((prev) =>
      prev.map((item) =>
        item.id !== threadId
          ? item
          : {
              ...item,
              messages: item.messages.map((bubble) => {
                if (bubble.id !== bubbleId) return bubble;
                const current = bubble.reactions ?? [];
                const exists = current.includes(emoji);
                return {
                  ...bubble,
                  reactions: exists ? current.filter((e) => e !== emoji) : [...current, emoji],
                };
              }),
            }
      )
    );
  };

  const handleSelectPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressYardImage(file);
      setPendingFile(compressed.file);
      setPreviewUrl(compressed.previewUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare image.');
    }
  };

  const handlePublishPost = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onRequireAuth('Sign in with Google to post in The Yard.')) return;
    if (!composerText.trim() && !pendingFile) {
      setError('Write a message or attach a photo first.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let mediaId: string | undefined;
      if (pendingFile) {
        const formData = new FormData();
        formData.append('image', pendingFile);
        const uploadRes = await fetch('/api/yard/media', { method: 'POST', body: formData });
        const uploadData = (await uploadRes.json()) as { id?: string; error?: string };
        if (!uploadRes.ok || !uploadData.id) {
          throw new Error(uploadData.error ?? 'Could not upload image.');
        }
        mediaId = uploadData.id;
      }

      const res = await fetch('/api/yard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: composerText.trim() || 'Shared a campus photo',
          tag: composerTag,
          mediaId,
        }),
      });
      const data = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok || !data.message) {
        throw new Error(data.error ?? 'Could not publish post.');
      }
      setPosts((prev) => [data.message!, ...prev]);
      onPostCreated(data.message);
      setComposerText('');
      setPendingFile(null);
      setPreviewUrl(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send post.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeThread = useMemo(
    () => conversations.find((item) => item.id === activeThreadId) ?? null,
    [activeThreadId, conversations]
  );

  // Smooth scroll to latest bubble when opening a thread or sending a message
  useEffect(() => {
    if (!activeThreadId) return;
    const raf = window.requestAnimationFrame(() => {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeThreadId, activeThread?.messages.length]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const visibleConversations = useMemo(() => {
    return conversations.filter((item) => {
      if (filterTab === 'dms' && item.kind !== 'dm') return false;
      if (filterTab === 'groups' && item.kind !== 'group') return false;
      if (!normalizedSearch) return true;
      return `${item.name} ${item.preview} ${item.statusLocation}`
        .toLowerCase()
        .includes(normalizedSearch);
    });
  }, [conversations, filterTab, normalizedSearch]);

  const filteredPosts = useMemo(() => {
    if (!normalizedSearch) return posts;
    return posts.filter((p) =>
      `${p.nickname} ${p.text} ${p.school}`.toLowerCase().includes(normalizedSearch)
    );
  }, [posts, normalizedSearch]);

  const radarPeople = conversations.filter((c) => c.kind === 'dm');
  const liveRooms = conversations.filter((c) => c.kind === 'group');

  const filterLabel =
    filterTab === 'dms'
      ? 'Direct'
      : filterTab === 'groups'
        ? 'Groups'
        : filterTab === 'trending'
          ? 'Trending'
          : 'All';

  // === ACTIVE DM / GROUP THREAD VIEW (matches screenshots 3 & 4) ===
  if (activeThread) {
    return (
      <div
        key={activeThread.id}
        className="jotta-thread-enter -mx-3 flex min-h-[calc(100vh-116px)] flex-col bg-[var(--bg-canvas)]"
      >
        {/* Thread Header Bar */}
        <div className="sticky top-[50px] z-20 flex items-center gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 jotta-sheen-surface">
          <button
            type="button"
            onClick={() => setActiveThreadId(null)}
            aria-label="Back to The Yard"
            className="jotta-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dropdown-bar-bg)] text-[var(--dropdown-bar-fg)]"
          >
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </button>

          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] font-heading text-xs font-bold ${
              activeThread.ringTone === 'violet'
                ? 'jotta-ring-violet border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                : 'jotta-ring-cyan border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
            }`}
          >
            {activeThread.initials}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
              {activeThread.name}
            </p>
            <p
              className={`truncate text-[12px] font-medium ${
                activeThread.kind === 'group'
                  ? 'text-[var(--accent-violet)]'
                  : 'text-[var(--accent-cyan)]'
              }`}
            >
              {activeThread.online ? `Online · ${activeThread.statusLocation}` : activeThread.statusLocation}
            </p>
          </div>

          <span
            className={`inline-flex h-7 shrink-0 items-center rounded-full border px-3 text-[11.5px] font-semibold leading-none ${
              activeThread.kind === 'group'
                ? 'border-[var(--accent-violet)]/55 bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                : 'border-[var(--accent-cyan)]/55 bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
            }`}
          >
            {activeThread.kind === 'group' ? 'Group' : 'Direct'}
          </span>
        </div>

        {/* Optional Pinned Study Bar for Groups */}
        {activeThread.kind === 'group' && activeThread.pinned && (
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5">
            <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.2} />
            <p className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
              {activeThread.pinned}
            </p>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-3.5 pb-[76px] pt-4" style={{ overscrollBehaviorY: 'contain' }}>
          {activeThread.messages.map((bubble) => {
            const isMe = bubble.sender === 'me';
            const isPlaying = playingVoiceId === bubble.id;
            return (
              <div
                key={bubble.id}
                className={`jotta-msg-in flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] px-4 py-3 text-[14px] leading-[1.45] ${
                    isMe
                      ? 'jotta-btn-cyan rounded-[20px] rounded-tr-[6px]'
                      : 'jotta-sheen-surface rounded-[20px] rounded-tl-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  }`}
                >
                  {activeThread.kind === 'group' && !isMe && (
                    <p className="mb-1 text-[11px] font-semibold text-[var(--accent-violet)]">
                      {bubble.author}
                    </p>
                  )}

                  {bubble.isVoice ? (
                    <button
                      type="button"
                      onClick={() => setPlayingVoiceId(isPlaying ? null : bubble.id)}
                      className="flex min-w-[205px] items-center gap-3 py-0.5"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]">
                        {isPlaying ? (
                          <Pause className="h-4 w-4 fill-current" />
                        ) : (
                          <Play className="ml-0.5 h-4 w-4 fill-current" />
                        )}
                      </span>
                      <span className="flex flex-1 items-center gap-[3px]">
                        {VOICE_WAVE.map((h, i) => (
                          <span
                            key={i}
                            style={{ height: `${h}px` }}
                            className={`w-[3px] rounded-full transition-opacity ${
                              isPlaying && i % 2 === 0
                                ? 'bg-[var(--accent-cyan)]'
                                : 'bg-[var(--accent-violet)]'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]">
                        0:{bubble.voiceSeconds ?? 14}
                      </span>
                    </button>
                  ) : (
                    <p className="break-words">{bubble.text}</p>
                  )}

                  <div
                    className={`mt-1.5 flex items-center justify-end gap-1 text-[11px] tabular-nums ${
                      isMe ? 'opacity-85' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>{bubble.time}</span>
                    {isMe && bubble.read && (
                      <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
                    )}
                  </div>
                </div>

                {/* Floating Reaction Pills underneath received bubbles */}
                {(bubble.reactions ?? []).length > 0 ? (
                  <div className="mt-1.5 flex items-center gap-1.5 px-1">
                    {bubble.reactions!.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => toggleBubbleReaction(activeThread.id, bubble.id, emoji)}
                        className="inline-flex h-7 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] transition-transform active:scale-95"
                        aria-label={`Remove ${emoji} reaction`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                ) : (
                  !isMe && (
                    <button
                      type="button"
                      onClick={() => toggleBubbleReaction(activeThread.id, bubble.id, '🔥')}
                      className="mt-1 px-2 text-[11px] text-[var(--text-muted)] opacity-0 transition-opacity hover:opacity-100 focus:opacity-100"
                    >
                      React
                    </button>
                  )
                )}
              </div>
            );
          })}
          <div ref={threadEndRef} className="h-1" />
        </div>

        {/* Sticky Bottom Composer Bar (matches screenshots 3 & 4) */}
        <div className="fixed bottom-[60px] left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 border-x border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] jotta-sheen-surface">
          <form onSubmit={sendThreadMessage} className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Record voice note"
              onClick={() => setThreadDraft('🎤 Voice note (0:12)')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--dropdown-bar-bg)] text-[var(--dropdown-bar-fg)] transition-transform active:scale-95"
            >
              <Mic className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>

            <input
              type="text"
              value={threadDraft}
              onChange={(e) => setThreadDraft(e.target.value)}
              placeholder="Message The Yard..."
              className="h-11 min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--dropdown-bar-bg)] px-4 text-[14px] text-[var(--dropdown-bar-fg)] placeholder:text-[#94A3B8] focus:outline-none"
            />

            <button
              type="submit"
              aria-label="Send message"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${
                threadDraft.trim()
                  ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                  : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
              }`}
            >
              <Send className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // === MAIN YARD INBOX & RADAR VIEW (matches screenshots 1 & 2) ===
  return (
    <div className={`-mx-3 pb-4 ${hasVisitedThreadRef.current ? 'jotta-inbox-enter' : ''}`}>
      {/* TIER 1 — Live Course Drop Pills */}
      <section
        aria-label="Live study rooms"
        className="no-scrollbar flex items-center gap-2.5 overflow-x-auto bg-[var(--bg-surface)] px-3.5 pb-3 pt-3"
      >
        {liveRooms.map((room) => {
          const isViolet = room.ringTone === 'violet';
          return (
            <button
              key={room.id}
              type="button"
              onClick={() => openThread(room.id)}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-semibold transition-transform active:scale-95 ${
                isViolet
                  ? 'border-[var(--accent-violet)]/55 bg-[var(--accent-violet-tint)] text-[var(--text-primary)]'
                  : 'border-[var(--accent-cyan)]/55 bg-[var(--accent-cyan-tint)] text-[var(--text-primary)]'
              }`}
            >
              <span>{room.liveLabel ?? room.name}</span>
              <span
                className={`font-bold tabular-nums ${
                  isViolet ? 'text-[var(--accent-violet)]' : 'text-[var(--accent-cyan)]'
                }`}
              >
                {room.memberCount ?? 18} live
              </span>
            </button>
          );
        })}
      </section>

      {/* TIER 2 — Active Peers / Visual Campus Radar Rings */}
      <section
        aria-label="Active classmates"
        className="no-scrollbar flex items-start gap-3 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 pb-3.5 pt-1"
      >
        {radarPeople.map((person) => {
          const isViolet = person.ringTone === 'violet';
          return (
            <button
              key={person.id}
              type="button"
              onClick={() => openThread(person.id)}
              className="flex w-[64px] shrink-0 flex-col items-center gap-1.5 text-center"
            >
              <span
                className={`relative flex h-[54px] w-[54px] items-center justify-center rounded-full border-2 font-heading text-[14px] font-bold ${
                  isViolet
                    ? 'jotta-ring-violet border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                    : 'jotta-ring-cyan border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                }`}
              >
                {person.initials}
                {person.online && (
                  <span
                    className={`absolute -bottom-0.5 right-0 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] ${
                      isViolet ? 'bg-[var(--accent-violet)]' : 'bg-[var(--accent-cyan)]'
                    }`}
                  />
                )}
              </span>
              <span className="w-full truncate font-heading text-[12px] font-bold leading-tight text-[var(--text-primary)]">
                {person.shortName}
              </span>
              <span className="-mt-1 w-full truncate text-[10.5px] leading-tight text-[var(--text-secondary)]">
                {person.statusLocation}
              </span>
            </button>
          );
        })}
      </section>

      {/* TIER 3 — Dark Search Input + Find Classmates (+ DM) Button + Full-Width Filter Dropdown */}
      <div className="space-y-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3">
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search DMs, course groups, or notes..."
            aria-label="Search conversations"
            className="h-11 min-w-0 flex-1 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--dropdown-bar-bg)] px-4 text-[14px] text-[var(--dropdown-bar-fg)] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setFindPeopleOpen(true)}
            aria-label="Find classmates to start a DM"
            className="jotta-btn-cyan inline-flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] px-3.5 font-heading text-xs font-extrabold"
          >
            <UserPlus className="h-4 w-4" strokeWidth={2.3} />
            New DM
          </button>
        </div>

        <div ref={filterMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setFilterMenuOpen((open) => !open)}
            aria-expanded={filterMenuOpen}
            aria-haspopup="menu"
            className="flex h-11 w-full items-center justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--dropdown-bar-bg)] px-4 text-[14px] font-semibold text-[var(--dropdown-bar-fg)]"
          >
            <span>{filterLabel}</span>
            <ChevronDown
              className={`h-4 w-4 opacity-80 transition-transform duration-150 ${
                filterMenuOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2.2}
            />
          </button>

          {filterMenuOpen && (
            <div
              role="menu"
              className="jotta-dropdown-in absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 jotta-sheen-surface"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'dms', label: 'Direct' },
                  { id: 'groups', label: 'Groups' },
                  { id: 'trending', label: 'Trending' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFilterTab(option.id);
                    setFilterMenuOpen(false);
                  }}
                  className="flex min-h-[42px] w-full items-center justify-between px-4 text-left text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
                >
                  <span>{option.label}</span>
                  {filterTab === option.id && (
                    <Check className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.4} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TIER 4 — Conversation List OR DB-Backed Trending Feed */}
      {filterTab !== 'trending' ? (
        <section className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {visibleConversations.length === 0 ? (
            <div className="space-y-3 px-4 py-10 text-center">
              <p className="text-sm text-[var(--text-secondary)]">No matching chats found.</p>
              <button
                type="button"
                onClick={() => setFindPeopleOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-cyan-tint)] px-4 text-xs font-bold text-[var(--accent-cyan)]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Find classmates to DM
              </button>
            </div>
          ) : (
            visibleConversations.map((item) => {
              const isVioletRing = item.ringTone === 'violet';
              const isVioletBadge = item.unreadTone === 'violet';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openThread(item.id)}
                  className="jotta-press flex min-h-[72px] w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-[var(--bg-surface-sub)] active:bg-[var(--bg-surface-sub)]"
                >
                  <div
                    className={`relative flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border-[1.5px] font-heading text-[14px] font-bold ${
                      isVioletRing
                        ? 'border-[var(--accent-violet)]/80 bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                        : 'border-[var(--accent-cyan)]/80 bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                    }`}
                  >
                    {item.initials}
                    {item.online && (
                      <span
                        className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] ${
                          item.unread > 0
                            ? 'bg-[var(--accent-cyan)]'
                            : isVioletRing
                              ? 'bg-[var(--accent-violet)]'
                              : 'bg-[var(--accent-cyan)]'
                        }`}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
                          {item.name}
                        </p>
                        {item.kind === 'group' && (
                          <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-[var(--accent-violet)]/55 bg-[var(--accent-violet-tint)] px-2 text-[10.5px] font-semibold leading-none text-[var(--accent-violet)]">
                            Group
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 text-[11.5px] font-medium tabular-nums ${
                          item.unread > 0
                            ? isVioletBadge
                              ? 'text-[var(--accent-violet)]'
                              : 'text-[var(--accent-cyan)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {item.time}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2.5">
                      <p className="truncate text-[13.5px] text-[var(--text-secondary)]">
                        {item.preview}
                      </p>
                      {item.unread > 0 && (
                        <span
                          className={`inline-flex h-[22px] min-w-[26px] shrink-0 items-center justify-center rounded-full px-2 text-[11px] font-bold tabular-nums leading-none ${
                            isVioletBadge
                              ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                              : 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                          }`}
                        >
                          {item.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </section>
      ) : (
        /* DB-BACKED TRENDING & PHOTOS COMPOSER + FEED */
        <div className="space-y-3 px-3.5 pt-3">
          <form
            onSubmit={handlePublishPost}
            className="space-y-2.5 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5"
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleSelectPhoto(e)}
              className="hidden"
            />
            <textarea
              rows={2}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder={`Drop gist, campus photo, or question for ${selectedSchool.short}...`}
              className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            {previewUrl && (
              <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                <img src={previewUrl} alt="Attachment preview" className="max-h-44 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setPreviewUrl(null);
                  }}
                  aria-label="Remove photo"
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {YARD_TAGS.map((tag) => {
                const active = composerTag === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setComposerTag(tag.id)}
                    className={`min-h-[30px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold ${
                      active
                        ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                        : 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                    }`}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>

            {error && <p className="text-xs font-semibold text-[var(--accent-violet)]">{error}</p>}

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--bg-surface-sub)] px-3 text-xs font-semibold text-[var(--accent-cyan)]"
              >
                <ImageIcon className="h-4 w-4" strokeWidth={2} />
                Photo
              </button>
              <div className="flex items-center gap-2">
                {currentUser?.profile && (
                  <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                    {freeMsgsLeft} left
                  </span>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="jotta-btn-cyan inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 font-heading text-xs font-bold disabled:opacity-50"
                >
                  {submitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Post
                </button>
              </div>
            </div>
          </form>

          {/* Tag filter strip */}
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTagFilter('')}
              className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-semibold ${
                !tagFilter
                  ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <Flame className="mr-1 inline h-3 w-3" /> All Trending
            </button>
            {YARD_TAGS.map((tag) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => setTagFilter(tag.id)}
                className={`min-h-[32px] shrink-0 rounded-full px-3 text-[11px] font-semibold ${
                  tagFilter === tag.id
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {tag.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredPosts.map((post) => (
              <article
                key={post.id}
                className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] font-heading text-xs font-bold text-[var(--accent-cyan)]">
                      {post.nickname.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-heading text-[13px] font-bold text-[var(--text-primary)]">
                        @{post.nickname}
                      </p>
                      <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {post.school} · {post.level} · {post.time}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!(
                      currentUser?.profile?.nickname &&
                      currentUser.profile.nickname.toLowerCase() === post.nickname.toLowerCase()
                    ) && (
                      <button
                        type="button"
                        onClick={() =>
                          startOrOpenDm({
                            nickname: post.nickname,
                            school: post.school,
                            level: post.level,
                          })
                        }
                        aria-label={`Message @${post.nickname}`}
                        className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2 text-[10.5px] font-bold text-[var(--accent-cyan)]"
                      >
                        <MessageSquarePlus className="h-3 w-3" />
                        DM
                      </button>
                    )}
                    {post.tag && (
                      <span className="shrink-0 rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-violet)]">
                        {getYardTagLabel(post.tag)}
                      </span>
                    )}
                  </div>
                </div>

                <p className="mt-2.5 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                  {post.text}
                </p>

                {post.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setLightboxUrl(post.imageUrl!)}
                    className="mt-2.5 block w-full overflow-hidden rounded-xl border border-[var(--border-hairline)]"
                  >
                    <img
                      src={post.imageUrl}
                      alt={`Campus photo by @${post.nickname}`}
                      referrerPolicy="no-referrer"
                      className="max-h-64 w-full object-cover"
                    />
                  </button>
                )}

                <div className="mt-3 flex items-center gap-5 border-t border-[var(--border-hairline)] pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onLike(post.id)}
                    className={`inline-flex min-h-[36px] items-center gap-1 font-semibold tabular-nums ${
                      post.hasLiked ? 'text-[var(--accent-cyan)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${post.hasLiked ? 'fill-current' : ''}`} />
                    {post.likes}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenReply(post.id)}
                    className="inline-flex min-h-[36px] items-center gap-1 font-semibold tabular-nums text-[var(--text-secondary)]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    {post.replyCount ?? post.replies.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => onShare(post.id, `@${post.nickname}: ${post.text}`)}
                    className="inline-flex min-h-[36px] items-center gap-1 text-[var(--text-secondary)]"
                  >
                    {copiedMessageId === post.id ? (
                      <Check className="h-4 w-4 text-[var(--accent-cyan)]" />
                    ) : (
                      <Share2 className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onReport(post.id)}
                    aria-label="Report post"
                    className="ml-auto flex h-9 w-9 items-center justify-center text-[var(--text-muted)]"
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 p-3"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex flex-1 items-center justify-center">
            <img src={lightboxUrl} alt="Expanded campus photo" className="max-h-full max-w-full rounded-xl object-contain" />
          </div>
        </div>
      )}

      {/* Find Classmates / Add to Yard DM Sheet */}
      {findPeopleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Find classmates to message"
          onClick={() => setFindPeopleOpen(false)}
        >
          <div
            className="jotta-slide-up flex max-h-[82vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3.5">
              <div>
                <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
                  Start a DM
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Search by @nickname or department, or tap someone from the feed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFindPeopleOpen(false)}
                aria-label="Close find classmates"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[var(--border-hairline)] p-3.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={peopleQuery}
                  onChange={(e) => setPeopleQuery(e.target.value)}
                  placeholder="Type a @nickname or department (e.g. Nursing)…"
                  className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              {peopleQuery.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={() =>
                    startOrOpenDm({
                      nickname: peopleQuery.trim().replace(/^@/, ''),
                      school: selectedSchool.short,
                    })
                  }
                  className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] px-3.5 py-2.5 text-left text-xs font-bold text-[var(--accent-cyan)]"
                >
                  <span>Message @{peopleQuery.trim().replace(/^@/, '')} directly</span>
                  <MessageSquarePlus className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {peopleError && (
                <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  {peopleError}
                </p>
              )}

              {/* Registered Student Directory Results */}
              {currentUser && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Registered Students
                  </p>
                  {peopleLoading ? (
                    <div className="flex items-center gap-2 py-3 text-xs text-[var(--text-secondary)]">
                      <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
                      Searching students…
                    </div>
                  ) : peopleResults.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No matching students found yet. Try another nickname or department.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {peopleResults.map((person) => (
                        <div
                          key={person.id}
                          className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] font-heading text-xs font-bold text-[var(--accent-cyan)]">
                              {person.nickname.slice(0, 2).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-heading text-sm font-bold text-[var(--text-primary)]">
                                @{person.nickname}
                              </p>
                              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                                {person.schoolShort} · {person.level} · {person.department}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              startOrOpenDm({
                                nickname: person.nickname,
                                school: person.schoolShort,
                                level: person.level,
                                department: person.department,
                              })
                            }
                            className="jotta-btn-cyan shrink-0 rounded-full px-3 py-1.5 text-[11px] font-extrabold"
                          >
                            Message
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Active Posters from Home & Trending */}
              {recentPosters.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Active in Feed
                  </p>
                  <div className="space-y-2">
                    {recentPosters.map((person) => (
                      <div
                        key={person.nickname}
                        className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-violet-tint)] font-heading text-xs font-bold text-[var(--accent-violet)]">
                            {person.nickname.slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-heading text-sm font-bold text-[var(--text-primary)]">
                              @{person.nickname}
                            </p>
                            <p className="truncate text-[11px] text-[var(--text-secondary)]">
                              {person.school}
                              {person.level ? ` · ${person.level}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => startOrOpenDm(person)}
                          className="shrink-0 rounded-full border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-tint)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-cyan)]"
                        >
                          Message
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-center text-[11px] text-[var(--text-muted)]">
                Tip: You can also tap <strong className="text-[var(--text-secondary)]">DM</strong> on any post or reply to start a chat instantly.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
