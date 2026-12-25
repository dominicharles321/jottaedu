'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Award,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  Flag,
  Flame,
  Heart,
  Image as ImageIcon,
  LoaderCircle,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  MoreVertical,
  Pencil,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import type { ChatMessage, CurrentUser, School } from '@/components/shell/types';
import { compressYardImage, validateYardImageFile } from '@/components/yard/imageUtils';
import { VoiceNotePlayer } from '@/components/yard/VoiceNotePlayer';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import type { StudentProfileTarget } from '@/components/profile/StudentProfileModal';
import {
  mergeThreadMessages,
  trimCachedMessages,
  type CacheableThreadBubble,
  type ReplyPreview,
} from '@/lib/yard/chatCache';
import {
  makeOptimisticId,
  preloadImageUrl,
  removeOptimisticBubble,
  removeOptimisticPost,
  replaceOptimisticBubble,
  replaceOptimisticPost,
} from '@/lib/yard/optimisticQueue';
import {
  ALLOWED_REACTIONS,
  computeNextDmPollDelayMs,
  DM_POLL_MIN_MS,
  formatDuration,
  MAX_VOICE_BYTES,
  MAX_VOICE_SECONDS,
  type NormalizedReaction,
} from '@/lib/yard/chatFormat';
import { getYardTagLabel, YARD_TAGS } from '@/lib/yardMedia';
import { countInboxUnread, formatPresenceLabel } from '@/lib/yard/presence';

type YardFilterTab = 'all' | 'dms' | 'requests' | 'groups' | 'trending';
type PeopleScopeTab = 'dept' | 'school' | 'other';

interface DmQuotaSummary {
  sameSchoolUsed: number;
  sameSchoolLimit: number;
  sameSchoolRemaining: number;
  interSchoolUsed: number;
  interSchoolLimit: number;
  interSchoolRemaining: number;
}

interface ThreadDmMeta {
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  isRequester: boolean;
  isRecipient: boolean;
  blockedByMe: boolean;
  blockedByPeer: boolean;
  peerUserId: string | null;
  peerAvatarUrl: string | null;
  myMessageCount: number;
}

type ThreadBubble = CacheableThreadBubble;

interface ConversationSummary {
  id: string;
  kind: 'dm' | 'group';
  type: string;
  name: string;
  shortName: string;
  initials: string;
  avatarUrl?: string | null;
  statusLocation: string;
  peerUserId?: string | null;
  dmStatus?: 'accepted' | 'pending_incoming' | 'pending_outgoing';
  ringTone: 'cyan' | 'violet';
  unreadTone: 'cyan' | 'violet';
  online: boolean;
  peerLastSeenAt?: string | null;
  preview: string;
  time: string;
  updatedAt: string;
  unread: number;
  muted?: boolean;
  pinned?: string;
  memberCount?: number;
  liveLabel?: string;
}

export interface DmTarget {
  userId?: string;
  conversationId?: string;
  nickname: string;
  school: string;
  level?: string;
  department?: string;
}

interface DirectoryPerson {
  id: string;
  userId?: string;
  nickname: string;
  avatarUrl?: string | null;
  department: string;
  level: string;
  schoolShort: string;
  schoolName: string;
  isFoundingMember: boolean;
  online?: boolean;
  dmScope?: 'same_department' | 'same_school' | 'inter_school';
}

interface PublicStudentProfile {
  userId: string;
  nickname: string;
  avatarUrl?: string | null;
  bio: string;
  department: string;
  level: string;
  schoolShort: string;
  schoolName: string;
  isFoundingMember: boolean;
  streakDays: number;
  totalPoints: number;
  online: boolean;
  lastSeenAt: string | null;
  joinedAt: string;
  blockedByMe?: boolean;
  blockedByPeer?: boolean;
  dmScope?: 'same_department' | 'same_school' | 'inter_school' | null;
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
  onPostReplaced?: (tempId: string, confirmed: ChatMessage) => void;
  onPostFailed?: (tempId: string) => void;
  onMessagesSynced: (messages: ChatMessage[]) => void;
  onUnreadChange?: (count: number) => void;
  onViewProfile?: (target: StudentProfileTarget) => void;
}

function pickSupportedRecorderMime(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function makeClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatNowShort(): string {
  const now = new Date();
  const hrs = now.getHours();
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
  return `${h12}:${String(now.getMinutes()).padStart(2, '0')} ${ampm}`;
}

const memoryInboxCache = new Map<string, ConversationSummary[]>();
const memoryThreadCache = new Map<string, ThreadBubble[]>();

function inboxStorageKey(userId: string): string {
  return `jotta-yard-inbox-v1:${userId}`;
}

function threadStorageKey(userId: string, conversationId: string): string {
  return `jotta-yard-thread-v1:${userId}:${conversationId}`;
}

function readCachedInbox(userId: string): ConversationSummary[] {
  const inMemory = memoryInboxCache.get(userId);
  if (inMemory) return inMemory;
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(inboxStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid = parsed as ConversationSummary[];
    memoryInboxCache.set(userId, valid);
    return valid;
  } catch {
    return [];
  }
}

function writeCachedInbox(userId: string, list: ConversationSummary[]): void {
  memoryInboxCache.set(userId, list);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(inboxStorageKey(userId), JSON.stringify(list.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

function readCachedThread(userId: string, conversationId: string): ThreadBubble[] {
  const cacheKey = `${userId}:${conversationId}`;
  const inMemory = memoryThreadCache.get(cacheKey);
  if (inMemory) return inMemory;
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(threadStorageKey(userId, conversationId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid = parsed as ThreadBubble[];
    memoryThreadCache.set(cacheKey, valid);
    return valid;
  } catch {
    return [];
  }
}

function writeCachedThread(
  userId: string,
  conversationId: string,
  messages: ThreadBubble[]
): void {
  const trimmed = trimCachedMessages(messages, 40);
  const cacheKey = `${userId}:${conversationId}`;
  memoryThreadCache.set(cacheKey, trimmed);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      threadStorageKey(userId, conversationId),
      JSON.stringify(trimmed)
    );
  } catch {
    // ignore storage quota errors
  }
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
  onPostReplaced,
  onPostFailed,
  onMessagesSynced,
  onUnreadChange,
  onViewProfile,
}: YardTabProps) {
  const [filterTab, setFilterTab] = useState<YardFilterTab>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Real server-backed conversations & messages (hydrated instantly from SWR cache)
  const [conversations, setConversations] = useState<ConversationSummary[]>(() =>
    currentUser?.id ? readCachedInbox(currentUser.id) : []
  );
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ThreadBubble[]>([]);
  const [peerReaders, setPeerReaders] = useState<
    Array<{ nickname: string; initial: string; lastReadAt: string }>
  >([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [threadDraft, setThreadDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ReplyPreview | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [newWhileScrolledCount, setNewWhileScrolledCount] = useState(0);
  const [swipeState, setSwipeState] = useState<{ id: string; dx: number } | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [oldestCursor, setOldestCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [editingMessage, setEditingMessage] = useState<{ id: string; text: string } | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [confirmLeaveGroup, setConfirmLeaveGroup] = useState(false);
  const [confirmDeleteDm, setConfirmDeleteDm] = useState(false);
  const [confirmBlockPeer, setConfirmBlockPeer] = useState(false);
  const [updatingThreadSetting, setUpdatingThreadSetting] = useState(false);
  const [threadDmMeta, setThreadDmMeta] = useState<ThreadDmMeta | null>(null);
  const [handlingRequest, setHandlingRequest] = useState(false);
  const [handlingBlock, setHandlingBlock] = useState(false);
  const [dmQuota, setDmQuota] = useState<DmQuotaSummary | null>(null);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const threadMenuRef = useRef<HTMLDivElement | null>(null);
  const chatPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypingPingRef = useRef<number>(0);
  const skipAutoScrollRef = useRef<boolean>(false);
  const dmPollDelayRef = useRef<number>(DM_POLL_MIN_MS);

  // Real voice note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const discardRecordingRef = useRef<boolean>(false);

  // Find classmates / New DM / New Group modal state
  const [findPeopleOpen, setFindPeopleOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<'dm' | 'group'>('dm');
  const [peopleScope, setPeopleScope] = useState<PeopleScopeTab>('dept');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peopleResults, setPeopleResults] = useState<DirectoryPerson[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState('');
  const [startingDm, setStartingDm] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupCourseCode, setGroupCourseCode] = useState('');
  const [groupDescription, setGroupDescription] = useState('');

  // Public peer profile sheet (opened from DM header)
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [profileData, setProfileData] = useState<PublicStudentProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Real DB-backed public Trending posts & media upload state
  const [posts, setPosts] = useState<ChatMessage[]>(initialMessages);
  const postsRef = useRef<ChatMessage[]>(initialMessages);
  const [tagFilter, setTagFilter] = useState<string>('');
  const [composerText, setComposerText] = useState('');
  const [composerTag, setComposerTag] = useState<string>('gist');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostText, setEditingPostText] = useState('');
  const [savingPostEdit, setSavingPostEdit] = useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [postActionError, setPostActionError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const hasVisitedThreadRef = useRef(false);
  const lastMessageIsoRef = useRef<string | null>(null);
  const lastScrolledThreadRef = useRef<string | null>(null);
  const lastRenderedCountRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const swipeTouchRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    locked: 'h' | 'v' | null;
    dx: number;
  } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    setPosts(initialMessages);
  }, [initialMessages]);

  const fetchConversations = useCallback(
    async (silent = false) => {
      if (!currentUser) {
        setConversations([]);
        onUnreadChange?.(0);
        return;
      }
      if (!silent) setInboxLoading(true);
      try {
        const res = await fetch('/api/yard/conversations', { cache: 'no-store' });
        const data = (await res.json()) as {
          conversations?: ConversationSummary[];
          totalUnread?: number;
          pendingRequestCount?: number;
          dmQuota?: DmQuotaSummary;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? 'Could not load conversations.');
        const list = Array.isArray(data.conversations) ? data.conversations : [];
        setConversations(list);
        writeCachedInbox(currentUser.id, list);
        setInboxError('');
        if (typeof data.pendingRequestCount === 'number') {
          setPendingRequestCount(data.pendingRequestCount);
        } else {
          setPendingRequestCount(
            list.filter((item) => item.kind === 'dm' && item.dmStatus === 'pending_incoming').length
          );
        }
        if (data.dmQuota) setDmQuota(data.dmQuota);
        const total =
          typeof data.totalUnread === 'number' ? data.totalUnread : countInboxUnread(list);
        onUnreadChange?.(total);
      } catch (err) {
        if (!silent) {
          setInboxError(err instanceof Error ? err.message : 'Could not load conversations.');
        }
      } finally {
        if (!silent) setInboxLoading(false);
      }
    },
    [currentUser, onUnreadChange]
  );

  useEffect(() => {
    if (!currentUser) {
      setConversations([]);
      setActiveThreadId(null);
      setThreadMessages([]);
      onUnreadChange?.(0);
      return;
    }
    const cached = readCachedInbox(currentUser.id);
    if (cached.length > 0) {
      setConversations(cached);
      onUnreadChange?.(countInboxUnread(cached));
    }
    void fetchConversations(cached.length > 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchConversations(true);
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [currentUser, fetchConversations, onUnreadChange]);

  const fetchThreadMessages = useCallback(
    async (
      conversationId: string,
      delta: boolean,
      silent = delta
    ): Promise<boolean> => {
      if (!currentUser) return false;
      if (!silent) setThreadLoading(true);
      let hadActivity = false;
      try {
        const params = new URLSearchParams();
        if (delta && lastMessageIsoRef.current) {
          params.set('after', lastMessageIsoRef.current);
        }
        const query = params.toString();
        const res = await fetch(
          `/api/yard/conversations/${conversationId}/messages${query ? `?${query}` : ''}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as {
          messages?: ThreadBubble[];
          deletedIds?: string[];
          peerReadAt?: string | null;
          peerReaders?: Array<{ nickname: string; initial: string; lastReadAt: string }>;
          typingUsers?: string[];
          dmMeta?: ThreadDmMeta;
          hasMore?: boolean;
          oldestCursor?: string | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? 'Could not load messages.');
        const incoming = Array.isArray(data.messages) ? data.messages : [];
        const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
        const peerReadAtMs = data.peerReadAt ? Date.parse(data.peerReadAt) : 0;
        const activeTypers = Array.isArray(data.typingUsers) ? data.typingUsers : [];
        hadActivity = incoming.length > 0 || activeTypers.length > 0 || deletedIds.length > 0;
        if (Array.isArray(data.peerReaders)) {
          setPeerReaders(data.peerReaders);
        }
        if (Array.isArray(data.typingUsers)) {
          setTypingUsers(data.typingUsers);
        }
        if (data.dmMeta) {
          setThreadDmMeta(data.dmMeta);
        } else if (!delta) {
          setThreadDmMeta(null);
        }
        if (!delta) {
          setHasMoreHistory(Boolean(data.hasMore));
          setOldestCursor(typeof data.oldestCursor === 'string' ? data.oldestCursor : null);
        }

        setThreadError('');
        setThreadMessages((prev) => {
          const { messages: reconciled, latestSettledCreatedAt } = mergeThreadMessages(
            prev,
            incoming,
            { delta, peerReadAtMs, deletedIds }
          );
          if (latestSettledCreatedAt) {
            lastMessageIsoRef.current = latestSettledCreatedAt;
          }
          writeCachedThread(currentUser.id, conversationId, reconciled);
          return reconciled;
        });

        if (incoming.length > 0 || !delta) {
          setConversations((prev) => {
            const next = prev.map((item) =>
              item.id === conversationId ? { ...item, unread: 0 } : item
            );
            writeCachedInbox(currentUser.id, next);
            onUnreadChange?.(countInboxUnread(next));
            return next;
          });
        }
      } catch (err) {
        if (!silent) {
          setThreadError(err instanceof Error ? err.message : 'Could not load messages.');
        }
      } finally {
        if (!silent) setThreadLoading(false);
      }
      return hadActivity;
    },
    [currentUser, onUnreadChange]
  );

  const loadOlderMessages = useCallback(async () => {
    if (!activeThreadId || !oldestCursor || loadingOlder || !currentUser) return;
    const scroller = threadScrollRef.current;
    const prevScrollHeight = scroller?.scrollHeight ?? 0;
    setLoadingOlder(true);
    setThreadError('');
    try {
      const params = new URLSearchParams({ before: oldestCursor });
      const res = await fetch(
        `/api/yard/conversations/${activeThreadId}/messages?${params.toString()}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        messages?: ThreadBubble[];
        hasMore?: boolean;
        oldestCursor?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'Could not load earlier messages.');
      const older = Array.isArray(data.messages) ? data.messages : [];
      setHasMoreHistory(Boolean(data.hasMore));
      setOldestCursor(typeof data.oldestCursor === 'string' ? data.oldestCursor : null);
      if (older.length > 0) {
        skipAutoScrollRef.current = true;
        setThreadMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
          return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
        });
        window.requestAnimationFrame(() => {
          const target = threadScrollRef.current;
          if (target) {
            const delta = target.scrollHeight - prevScrollHeight;
            target.scrollTop += Math.max(0, delta);
          }
        });
      }
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Could not load earlier messages.');
    } finally {
      setLoadingOlder(false);
    }
  }, [activeThreadId, currentUser, loadingOlder, oldestCursor]);

  // Sync active thread messages on open (hydrate cache in 0ms) + adaptive backoff polling (4s -> 20s idle)
  useEffect(() => {
    if (!activeThreadId || !currentUser) return;
    const cached = readCachedThread(currentUser.id, activeThreadId);
    const newestCached = cached.filter((m) => !m.pending).at(-1);
    lastMessageIsoRef.current = newestCached?.createdAt ?? null;
    dmPollDelayRef.current = DM_POLL_MIN_MS;
    setThreadMessages(cached);
    setPeerReaders([]);
    setTypingUsers([]);
    setHasMoreHistory(false);
    setOldestCursor(null);
    setEditingMessage(null);
    setConfirmDeleteMsgId(null);
    setThreadMenuOpen(false);
    setConfirmLeaveGroup(false);
    setConfirmDeleteDm(false);
    setConfirmBlockPeer(false);
    setThreadDmMeta(null);
    setThreadError('');
    setReactionPickerFor(null);

    let cancelled = false;
    let timeoutId: number | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(async () => {
        if (cancelled) return;
        if (document.visibilityState === 'visible') {
          const hadActivity = await fetchThreadMessages(activeThreadId, true, true);
          dmPollDelayRef.current = computeNextDmPollDelayMs(
            dmPollDelayRef.current,
            hadActivity
          );
        }
        scheduleNext(dmPollDelayRef.current);
      }, delayMs);
    };

    void fetchThreadMessages(activeThreadId, false, cached.length > 0).then(() => {
      scheduleNext(DM_POLL_MIN_MS);
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        dmPollDelayRef.current = DM_POLL_MIN_MS;
        void fetchThreadMessages(activeThreadId, true, true);
        scheduleNext(DM_POLL_MIN_MS);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeThreadId, currentUser, fetchThreadMessages]);

  // Stop any active mic recording cleanly if leaving thread or unmounting
  const stopAndReleaseMic = useCallback((discard: boolean) => {
    discardRecordingRef.current = discard;
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore recorder stop errors
      }
    } else if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (discard) {
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAndReleaseMic(true);
    };
  }, [stopAndReleaseMic]);

  useEffect(() => {
    if (!filterMenuOpen && !threadMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target as Node)) {
        setFilterMenuOpen(false);
      }
      if (threadMenuRef.current && !threadMenuRef.current.contains(event.target as Node)) {
        setThreadMenuOpen(false);
        setConfirmLeaveGroup(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filterMenuOpen, threadMenuOpen]);

  const fetchTrending = useCallback(async () => {
    try {
      const params = new URLSearchParams({ tab: 'trending' });
      if (tagFilter) params.set('tag', tagFilter);
      const response = await fetch(`/api/yard?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { posts?: ChatMessage[]; messages?: ChatMessage[] };
      const incoming = Array.isArray(data.posts) ? data.posts : data.messages;
      if (Array.isArray(incoming)) {
        const stillPending = postsRef.current.filter(
          (p) => p.pending && !incoming.some((item) => item.id === p.id)
        );
        const mergedPosts = [...stillPending, ...incoming];
        setPosts(mergedPosts);
        onMessagesSynced(mergedPosts);
      }
    } catch {
      // keep existing posts
    }
  }, [onMessagesSynced, tagFilter]);

  useEffect(() => {
    if (filterTab !== 'trending' || activeThreadId) return;
    void fetchTrending();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchTrending();
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [activeThreadId, fetchTrending, filterTab]);

  const openThread = (id: string) => {
    hasVisitedThreadRef.current = true;
    setProfileSheetOpen(false);
    setActiveThreadId(id);
    setConversations((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, unread: 0 } : item));
      if (currentUser) writeCachedInbox(currentUser.id, next);
      onUnreadChange?.(countInboxUnread(next));
      return next;
    });
  };

  const openPeerProfile = useCallback(async (userId: string) => {
    setProfileSheetOpen(true);
    setProfileLoading(true);
    setProfileError('');
    setProfileData(null);
    try {
      const res = await fetch(`/api/yard/people/${encodeURIComponent(userId)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        profile?: PublicStudentProfile;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? 'Could not load student profile.');
      }
      setProfileData(data.profile);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not load student profile.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const startOrOpenDm = useCallback(
    async (target: DmTarget) => {
      if (!onRequireAuth('Sign in with Google to send direct messages in The Yard.')) return;
      const cleanHandle = target.nickname.replace(/^@/, '').trim();
      if (!cleanHandle && !target.userId) return;

      setStartingDm(true);
      setPeopleError('');
      try {
        const res = await fetch('/api/yard/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'dm',
            targetUserId: target.userId,
            targetNickname: cleanHandle,
          }),
        });
        const data = (await res.json()) as {
          conversationId?: string;
          quota?: DmQuotaSummary;
          error?: string;
        };
        if (data.quota) setDmQuota(data.quota);
        if (!res.ok || !data.conversationId) {
          throw new Error(data.error ?? 'Could not open that DM.');
        }
        await fetchConversations(true);
        hasVisitedThreadRef.current = true;
        setFilterTab('dms');
        setFindPeopleOpen(false);
        setActiveThreadId(data.conversationId);
      } catch (err) {
        setPeopleError(err instanceof Error ? err.message : 'Could not open that DM.');
      } finally {
        setStartingDm(false);
      }
    },
    [fetchConversations, onRequireAuth]
  );

  const handleCreateGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!onRequireAuth('Sign in with Google to create a study room.')) return;
    if (groupTitle.trim().length < 3) {
      setPeopleError('Enter a room name (at least 3 characters).');
      return;
    }
    setStartingDm(true);
    setPeopleError('');
    try {
      const res = await fetch('/api/yard/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'group',
          title: groupTitle.trim(),
          courseCode: groupCourseCode.trim() || undefined,
          description: groupDescription.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { conversationId?: string; error?: string };
      if (!res.ok || !data.conversationId) {
        throw new Error(data.error ?? 'Could not create study room.');
      }
      setGroupTitle('');
      setGroupCourseCode('');
      setGroupDescription('');
      await fetchConversations(true);
      hasVisitedThreadRef.current = true;
      setFilterTab('groups');
      setFindPeopleOpen(false);
      setActiveThreadId(data.conversationId);
    } catch (err) {
      setPeopleError(err instanceof Error ? err.message : 'Could not create study room.');
    } finally {
      setStartingDm(false);
    }
  };

  // Consume external DM triggers (from HomeFeed, ReplySheet, or iOS DM banner)
  useEffect(() => {
    if (!pendingDmTarget) return;
    if (pendingDmTarget.conversationId) {
      setActiveThreadId(pendingDmTarget.conversationId);
    } else {
      void startOrOpenDm(pendingDmTarget);
    }
    onPendingDmConsumed?.();
  }, [onPendingDmConsumed, pendingDmTarget, startOrOpenDm]);

  // Live student search against /api/yard/people when Find Classmates sheet is open
  useEffect(() => {
    if (!findPeopleOpen || sheetMode !== 'dm') return;
    if (!currentUser) {
      setPeopleResults([]);
      setPeopleError('Sign in to search registered Jotta students.');
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setPeopleLoading(true);
      setPeopleError('');
      const params = new URLSearchParams();
      params.set('scope', peopleScope);
      if (peopleQuery.trim()) params.set('q', peopleQuery.trim());
      fetch(`/api/yard/people?${params.toString()}`, { cache: 'no-store' })
        .then(async (res) => {
          const data = (await res.json()) as {
            people?: DirectoryPerson[];
            quota?: DmQuotaSummary;
            error?: string;
          };
          if (!res.ok) throw new Error(data.error ?? 'Could not search classmates.');
          if (active) {
            setPeopleResults(Array.isArray(data.people) ? data.people : []);
            if (data.quota) setDmQuota(data.quota);
          }
        })
        .catch((err) => {
          if (active) setPeopleError(err instanceof Error ? err.message : 'Search failed.');
        })
        .finally(() => {
          if (active) setPeopleLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentUser, findPeopleOpen, peopleQuery, peopleScope, sheetMode]);

  const recentPosters = useMemo(() => {
    const seen = new Set<string>();
    const myNick = currentUser?.profile?.nickname?.toLowerCase();
    const list: DmTarget[] = [];
    for (const post of posts) {
      const key = post.nickname.toLowerCase();
      if (!key || key === myNick || seen.has(key)) continue;
      seen.add(key);
      list.push({ nickname: post.nickname, school: post.school, level: post.level });
      if (list.length >= 10) break;
    }
    return list;
  }, [currentUser?.profile?.nickname, posts]);

  const pingTyping = useCallback(
    (conversationId: string) => {
      if (!currentUser) return;
      dmPollDelayRef.current = DM_POLL_MIN_MS;
      const now = Date.now();
      if (now - lastTypingPingRef.current < 3000) return;
      lastTypingPingRef.current = now;
      void fetch(`/api/yard/conversations/${conversationId}/typing`, {
        method: 'POST',
      }).catch(() => null);
    },
    [currentUser]
  );

  const sendThreadMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeThreadId || !threadDraft.trim()) return;
    if (editingMessage && sendingMessage) return;
    if (!onRequireAuth('Sign in with Google to send messages.')) return;
    dmPollDelayRef.current = DM_POLL_MIN_MS;

    const text = threadDraft.trim();

    // Edit existing message mode
    if (editingMessage) {
      setSendingMessage(true);
      setThreadError('');
      try {
        const res = await fetch(
          `/api/yard/conversations/${activeThreadId}/messages/${editingMessage.id}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: text }),
          }
        );
        const data = (await res.json()) as { message?: ThreadBubble; error?: string };
        if (!res.ok || !data.message) {
          throw new Error(data.error ?? 'Could not update message.');
        }
        const updated = data.message;
        setThreadMessages((prev) => {
          const next = prev.map((m) => (m.id === updated.id ? { ...m, ...updated, edited: true } : m));
          if (currentUser) writeCachedThread(currentUser.id, activeThreadId, next);
          return next;
        });
        setEditingMessage(null);
        setThreadDraft('');
      } catch (err) {
        setThreadError(err instanceof Error ? err.message : 'Could not update message.');
      } finally {
        setSendingMessage(false);
      }
      return;
    }

    const targetConvId = activeThreadId;
    const clientMessageId = makeClientMessageId();
    const replySnapshot = replyingTo;
    const nowIso = new Date().toISOString();
    const optimistic: ThreadBubble = {
      id: `temp-${clientMessageId}`,
      clientMessageId,
      sender: 'me',
      author: 'You',
      text,
      time: formatNowShort(),
      createdAt: nowIso,
      read: false,
      replyTo: replySnapshot,
      reactions: [],
      pending: true,
    };

    isNearBottomRef.current = true;
    setThreadMessages((prev) => [...prev, optimistic]);
    setThreadDraft('');
    setReplyingTo(null);
    setThreadError('');

    void (async () => {
      try {
        const res = await fetch(`/api/yard/conversations/${targetConvId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: text,
            clientMessageId,
            ...(replySnapshot ? { replyToId: replySnapshot.id } : {}),
          }),
        });
        const data = (await res.json()) as { message?: ThreadBubble; error?: string };
        if (!res.ok || !data.message) {
          throw new Error(data.error ?? 'Could not send message.');
        }
        const confirmed = data.message;
        lastMessageIsoRef.current = confirmed.createdAt;
        setThreadMessages((prev) => {
          const next = replaceOptimisticBubble(prev, clientMessageId, confirmed);
          if (currentUser) writeCachedThread(currentUser.id, targetConvId, next);
          return next;
        });
        setConversations((prev) => {
          const next = prev
            .map((item) =>
              item.id === targetConvId
                ? {
                    ...item,
                    preview: `You: ${confirmed.text}`,
                    time: confirmed.time,
                    updatedAt: confirmed.createdAt,
                  }
                : item
            )
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
          if (currentUser) writeCachedInbox(currentUser.id, next);
          return next;
        });
      } catch (err) {
        setThreadError(err instanceof Error ? err.message : 'Message failed to send.');
        setThreadMessages((prev) => removeOptimisticBubble(prev, clientMessageId));
        setThreadDraft((current) => current || text);
      }
    })();
  };

  const handleDeleteThreadMessage = async (
    messageId: string,
    scope: 'me' | 'everyone'
  ) => {
    if (!activeThreadId || !currentUser) return;
    setConfirmDeleteMsgId(null);
    setThreadError('');
    try {
      const res = await fetch(
        `/api/yard/conversations/${activeThreadId}/messages/${messageId}?scope=${scope}`,
        { method: 'DELETE' }
      );
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not delete message.');
      setThreadMessages((prev) => {
        const next = prev.filter((m) => m.id !== messageId);
        writeCachedThread(currentUser.id, activeThreadId, next);
        return next;
      });
      if (editingMessage?.id === messageId) {
        setEditingMessage(null);
        setThreadDraft('');
      }
      if (replyingTo?.id === messageId) setReplyingTo(null);
      void fetchConversations(true);
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Could not delete message.');
    }
  };

  const handleSelectChatPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeThreadId) return;
    if (!onRequireAuth('Sign in with Google to share photos in chat.')) return;

    try {
      validateYardImageFile(file);
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Could not prepare photo.');
      return;
    }

    const targetConvId = activeThreadId;
    const replySnapshot = replyingTo;
    const clientMessageId = makeClientMessageId();
    const localPreviewUrl = URL.createObjectURL(file);
    const nowIso = new Date().toISOString();
    const optimistic: ThreadBubble = {
      id: `temp-${clientMessageId}`,
      clientMessageId,
      sender: 'me',
      author: 'You',
      text: '[Image]',
      isImage: true,
      imageUrl: localPreviewUrl,
      time: formatNowShort(),
      createdAt: nowIso,
      read: false,
      replyTo: replySnapshot,
      reactions: [],
      pending: true,
    };

    dmPollDelayRef.current = DM_POLL_MIN_MS;
    isNearBottomRef.current = true;
    setThreadError('');
    setReplyingTo(null);
    setThreadMessages((prev) => [...prev, optimistic]);
    setConversations((prev) => {
      const next = prev
        .map((item) =>
          item.id === targetConvId
            ? {
                ...item,
                preview: 'You: Photo',
                time: optimistic.time,
                updatedAt: nowIso,
              }
            : item
        )
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      if (currentUser) writeCachedInbox(currentUser.id, next);
      return next;
    });

    void (async () => {
      let compressedPreviewUrl: string | null = null;
      try {
        const compressed = await compressYardImage(file);
        compressedPreviewUrl = compressed.previewUrl;
        const formData = new FormData();
        formData.append('image', compressed.file);
        formData.append('clientMessageId', clientMessageId);
        if (replySnapshot) {
          formData.append('replyToId', replySnapshot.id);
        }

        const res = await fetch(`/api/yard/conversations/${targetConvId}/image`, {
          method: 'POST',
          body: formData,
        });
        const data = (await res.json()) as { message?: ThreadBubble; error?: string };
        if (!res.ok || !data.message) {
          throw new Error(data.error ?? 'Could not send photo.');
        }
        const confirmed = data.message;
        if (confirmed.imageUrl) {
          await preloadImageUrl(confirmed.imageUrl);
        }
        lastMessageIsoRef.current = confirmed.createdAt;
        setThreadMessages((prev) => {
          const next = replaceOptimisticBubble(prev, clientMessageId, confirmed);
          if (currentUser) writeCachedThread(currentUser.id, targetConvId, next);
          return next;
        });
        setConversations((prev) => {
          const next = prev
            .map((item) =>
              item.id === targetConvId
                ? {
                    ...item,
                    preview: 'You: Photo',
                    time: confirmed.time,
                    updatedAt: confirmed.createdAt,
                  }
                : item
            )
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
          if (currentUser) writeCachedInbox(currentUser.id, next);
          return next;
        });
      } catch (err) {
        setThreadMessages((prev) => removeOptimisticBubble(prev, clientMessageId));
        setThreadError(err instanceof Error ? err.message : 'Photo upload failed.');
        void fetchConversations(true);
      } finally {
        URL.revokeObjectURL(localPreviewUrl);
        if (compressedPreviewUrl) {
          URL.revokeObjectURL(compressedPreviewUrl);
        }
      }
    })();
  };

  const handleThreadSetting = async (action: 'mute' | 'unmute' | 'leave' | 'delete_dm') => {
    if (!activeThreadId || !currentUser || updatingThreadSetting) return;
    setUpdatingThreadSetting(true);
    setThreadError('');
    try {
      const res = await fetch(`/api/yard/conversations/${activeThreadId}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        muted?: boolean;
        left?: boolean;
        deleted?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'Could not update chat settings.');

      setThreadMenuOpen(false);
      setConfirmLeaveGroup(false);
      setConfirmDeleteDm(false);

      if (action === 'leave' || action === 'delete_dm') {
        const removedId = activeThreadId;
        setActiveThreadId(null);
        setThreadMessages([]);
        setConversations((prev) => {
          const next = prev.filter((item) => item.id !== removedId);
          writeCachedInbox(currentUser.id, next);
          onUnreadChange?.(countInboxUnread(next));
          return next;
        });
        return;
      }

      const nextMuted = action === 'mute';
      setConversations((prev) => {
        const next = prev.map((item) =>
          item.id === activeThreadId ? { ...item, muted: nextMuted } : item
        );
        writeCachedInbox(currentUser.id, next);
        return next;
      });
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Could not update chat settings.');
    } finally {
      setUpdatingThreadSetting(false);
    }
  };

  const handleDmRequestDecision = async (action: 'accept' | 'reject') => {
    if (!activeThreadId || !currentUser || handlingRequest) return;
    setHandlingRequest(true);
    setThreadError('');
    try {
      const res = await fetch(`/api/yard/conversations/${activeThreadId}/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not update request.');

      if (action === 'reject') {
        const removedId = activeThreadId;
        setActiveThreadId(null);
        setThreadMessages([]);
        setThreadDmMeta(null);
        setConversations((prev) => {
          const next = prev.filter((item) => item.id !== removedId);
          writeCachedInbox(currentUser.id, next);
          setPendingRequestCount(
            next.filter((item) => item.kind === 'dm' && item.dmStatus === 'pending_incoming').length
          );
          onUnreadChange?.(countInboxUnread(next));
          return next;
        });
        return;
      }

      setThreadDmMeta((prev) => (prev ? { ...prev, status: 'ACCEPTED' } : prev));
      setConversations((prev) => {
        const next = prev.map((item) =>
          item.id === activeThreadId ? { ...item, dmStatus: 'accepted' as const, unread: 0 } : item
        );
        writeCachedInbox(currentUser.id, next);
        setPendingRequestCount(
          next.filter((item) => item.kind === 'dm' && item.dmStatus === 'pending_incoming').length
        );
        onUnreadChange?.(countInboxUnread(next));
        return next;
      });
      void fetchThreadMessages(activeThreadId, false, true);
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setHandlingRequest(false);
    }
  };

  const handleToggleBlock = async (targetUserId: string, block: boolean) => {
    if (!currentUser || handlingBlock) return;
    setHandlingBlock(true);
    setThreadError('');
    setProfileError('');
    try {
      const res = await fetch('/api/yard/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUserId,
          action: block ? 'block' : 'unblock',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; blocked?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not update block status.');

      setThreadMenuOpen(false);
      setConfirmBlockPeer(false);

      setProfileData((prev) =>
        prev && prev.userId === targetUserId ? { ...prev, blockedByMe: block } : prev
      );
      setThreadDmMeta((prev) =>
        prev && prev.peerUserId === targetUserId ? { ...prev, blockedByMe: block } : prev
      );

      if (block) {
        const blockedConvId = activeThreadId;
        setProfileSheetOpen(false);
        setActiveThreadId(null);
        setThreadMessages([]);
        if (blockedConvId) {
          setConversations((prev) => {
            const next = prev.filter((item) => item.id !== blockedConvId);
            writeCachedInbox(currentUser.id, next);
            return next;
          });
        }
      }
      void fetchConversations(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not update block status.';
      setThreadError(message);
      setProfileError(message);
    } finally {
      setHandlingBlock(false);
    }
  };

  const handleSavePostEdit = async (postId: string) => {
    const clean = editingPostText.trim();
    if (!clean || savingPostEdit) return;
    setSavingPostEdit(true);
    setPostActionError('');
    try {
      const res = await fetch(`/api/yard/${postId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
      });
      const data = (await res.json()) as { ok?: boolean; text?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not edit post.');
      const nextText = typeof data.text === 'string' ? data.text : clean;
      setPosts((prev) => {
        const next = prev.map((p) => (p.id === postId ? { ...p, text: nextText } : p));
        onMessagesSynced(next);
        return next;
      });
      setEditingPostId(null);
      setEditingPostText('');
    } catch (err) {
      setPostActionError(err instanceof Error ? err.message : 'Could not edit post.');
    } finally {
      setSavingPostEdit(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setConfirmDeletePostId(null);
    setPostActionError('');
    try {
      const res = await fetch(`/api/yard/${postId}`, { method: 'DELETE' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not delete post.');
      setPosts((prev) => {
        const next = prev.filter((p) => p.id !== postId);
        onMessagesSynced(next);
        return next;
      });
    } catch (err) {
      setPostActionError(err instanceof Error ? err.message : 'Could not delete post.');
    }
  };

  const uploadRecordedVoice = useCallback(
    (conversationId: string, blob: Blob, durationSecs: number) => {
      if (blob.size <= 0) return;
      if (blob.size > MAX_VOICE_BYTES) {
        setThreadError('Voice note was too large (max 750 KB). Keep it under 45 seconds.');
        return;
      }

      const clampedDuration = Math.max(1, Math.min(MAX_VOICE_SECONDS, durationSecs));
      const clientMessageId = makeClientMessageId();
      const replySnapshot = replyingTo;
      const localAudioUrl = URL.createObjectURL(blob);
      const nowIso = new Date().toISOString();
      const optimistic: ThreadBubble = {
        id: `temp-${clientMessageId}`,
        clientMessageId,
        sender: 'me',
        author: 'You',
        text: `Voice note (${formatDuration(clampedDuration)})`,
        isVoice: true,
        voiceSeconds: clampedDuration,
        voiceUrl: localAudioUrl,
        time: formatNowShort(),
        createdAt: nowIso,
        read: false,
        replyTo: replySnapshot,
        reactions: [],
        pending: true,
      };

      dmPollDelayRef.current = DM_POLL_MIN_MS;
      isNearBottomRef.current = true;
      setThreadError('');
      setReplyingTo(null);
      setThreadMessages((prev) => [...prev, optimistic]);
      setConversations((prev) => {
        const next = prev
          .map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  preview: `You: Voice note (${formatDuration(clampedDuration)})`,
                  time: optimistic.time,
                  updatedAt: nowIso,
                }
              : item
          )
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        if (currentUser) writeCachedInbox(currentUser.id, next);
        return next;
      });

      void (async () => {
        let confirmedOk = false;
        try {
          const mime = blob.type || 'audio/webm';
          const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
          const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
          const formData = new FormData();
          formData.append('audio', file);
          formData.append('durationSeconds', String(clampedDuration));
          formData.append('clientMessageId', clientMessageId);
          if (replySnapshot) {
            formData.append('replyToId', replySnapshot.id);
          }

          const res = await fetch(`/api/yard/conversations/${conversationId}/voice`, {
            method: 'POST',
            body: formData,
          });
          const data = (await res.json()) as { message?: ThreadBubble; error?: string };
          if (!res.ok || !data.message) {
            throw new Error(data.error ?? 'Could not upload voice note.');
          }
          confirmedOk = true;
          const confirmed = data.message;
          lastMessageIsoRef.current = confirmed.createdAt;
          setThreadMessages((prev) => {
            const next = replaceOptimisticBubble(prev, clientMessageId, confirmed);
            if (currentUser) writeCachedThread(currentUser.id, conversationId, next);
            return next;
          });
          setConversations((prev) => {
            const next = prev
              .map((item) =>
                item.id === conversationId
                  ? {
                      ...item,
                      preview: `You: Voice note (${formatDuration(confirmed.voiceSeconds ?? clampedDuration)})`,
                      time: confirmed.time,
                      updatedAt: confirmed.createdAt,
                    }
                  : item
              )
              .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
            if (currentUser) writeCachedInbox(currentUser.id, next);
            return next;
          });
        } catch (err) {
          setThreadMessages((prev) => removeOptimisticBubble(prev, clientMessageId));
          setThreadError(err instanceof Error ? err.message : 'Voice note upload failed.');
          void fetchConversations(true);
        } finally {
          if (confirmedOk) {
            window.setTimeout(() => URL.revokeObjectURL(localAudioUrl), 3000);
          } else {
            URL.revokeObjectURL(localAudioUrl);
          }
        }
      })();
    },
    [currentUser, fetchConversations, replyingTo]
  );

  const startVoiceRecording = async () => {
    if (!activeThreadId || isRecording) return;
    if (!onRequireAuth('Sign in with Google to send voice notes.')) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setThreadError('Voice recording is not supported on this browser.');
      return;
    }

    setThreadError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 32_000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });

      recordedChunksRef.current = [];
      discardRecordingRef.current = false;
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      const targetConvId = activeThreadId;

      recorder.onstart = () => {
        recordStartedAtRef.current = Date.now();
      };

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordTimerRef.current !== null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
        const elapsedSecs = Math.max(1, Math.round((Date.now() - recordStartedAtRef.current) / 1000));
        setRecordingSeconds(0);

        if (discardRecordingRef.current) {
          recordedChunksRef.current = [];
          return;
        }
        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        void uploadRecordedVoice(targetConvId, blob, elapsedSecs);
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartedAtRef.current) / 1000);
        setRecordingSeconds(secs);
        if (secs >= MAX_VOICE_SECONDS) {
          stopAndReleaseMic(false);
        }
      }, 250);
    } catch {
      setThreadError('Allow microphone permission to record a voice note.');
    }
  };

  const toggleBubbleReaction = async (bubbleId: string, emoji: string) => {
    if (!activeThreadId || bubbleId.startsWith('temp-')) return;
    setReactionPickerFor(null);
    try {
      const res = await fetch(
        `/api/yard/conversations/${activeThreadId}/messages/${bubbleId}/react`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji }),
        }
      );
      const data = (await res.json()) as { reactions?: NormalizedReaction[] };
      if (!res.ok || !Array.isArray(data.reactions)) return;
      setThreadMessages((prev) => {
        const next = prev.map((m) => (m.id === bubbleId ? { ...m, reactions: data.reactions! } : m));
        if (currentUser) writeCachedThread(currentUser.id, activeThreadId, next);
        return next;
      });
    } catch {
      // leave existing reactions unchanged on transient error
    }
  };

  const handleSelectPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressYardImage(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPendingFile(compressed.file);
      setPreviewUrl(compressed.previewUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare image.');
    }
  };

  const handlePublishPost = (event: React.FormEvent) => {
    event.preventDefault();
    if (!onRequireAuth('Sign in with Google to post in The Yard.')) return;
    const text = composerText.trim();
    if (!text && !pendingFile) {
      setError('Write a message or attach a photo first.');
      return;
    }
    if (text && /(http|https|\.com|\.ng|wa\.me|\d{10,11})/i.test(text)) {
      setError('Links and phone numbers are blocked to keep scammers out of The Yard.');
      return;
    }
    if (freeMsgsLeft <= 0) {
      setError('Daily free chat limit reached (3/3). Unlock a Pass for unlimited campus banter!');
      return;
    }

    const fileToUpload = pendingFile;
    const tagToSend = composerTag;
    const oldPreviewUrl = previewUrl;
    const tempId = makeOptimisticId('temp-yard');
    const localPostPreviewUrl = fileToUpload ? URL.createObjectURL(fileToUpload) : null;
    const userLevel = currentUser?.profile?.level
      ? `${currentUser.profile.level.replace(/^L/, '')}L`
      : '100L';
    const optimisticPost: ChatMessage = {
      id: tempId,
      authorUserId: currentUser?.id ?? null,
      avatarUrl: currentUser?.profile?.avatarUrl ?? null,
      nickname: currentUser?.profile?.nickname ?? 'Student',
      school: currentUser?.profile?.schoolShort ?? selectedSchool.short,
      level: userLevel,
      isFounding: Boolean(currentUser?.profile?.isFoundingMember),
      isMine: true,
      canDelete: true,
      text: text || 'Shared a campus photo',
      imageUrl: localPostPreviewUrl,
      tag: tagToSend,
      time: 'Just now',
      scope: currentUser?.profile?.schoolShort ?? selectedSchool.short,
      likes: 0,
      hasLiked: false,
      reposts: 0,
      hasReposted: false,
      replies: [],
      replyCount: 0,
      pending: true,
    };

    setError('');
    setComposerText('');
    setPendingFile(null);
    setPreviewUrl(null);
    if (oldPreviewUrl) URL.revokeObjectURL(oldPreviewUrl);
    if (fileRef.current) fileRef.current.value = '';
    setPosts((prev) => [optimisticPost, ...prev]);
    onPostCreated(optimisticPost);

    void (async () => {
      try {
        let mediaId: string | undefined;
        if (fileToUpload) {
          const formData = new FormData();
          formData.append('image', fileToUpload);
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
            content: text || 'Shared a campus photo',
            tag: tagToSend,
            mediaId,
          }),
        });
        const data = (await res.json()) as {
          message?: {
            id: string;
            authorUserId?: string | null;
            avatarUrl?: string | null;
            nickname: string;
            schoolShort?: string;
            school?: string;
            level: string;
            isFounding: boolean;
            content?: string;
            text?: string;
            imageUrl?: string | null;
            tag?: string | null;
            likes: number;
            reposts?: number;
            hasReposted?: boolean;
            poll?: ChatMessage['poll'];
          };
          error?: string;
        };
        if (!res.ok || !data.message) {
          throw new Error(data.error ?? 'Could not publish post.');
        }
        const saved = data.message;
        const confirmed: ChatMessage = {
          id: saved.id,
          authorUserId: saved.authorUserId ?? currentUser?.id ?? null,
          avatarUrl: saved.avatarUrl ?? currentUser?.profile?.avatarUrl ?? null,
          nickname: saved.nickname,
          school: saved.school ?? saved.schoolShort ?? selectedSchool.short,
          level: saved.level,
          isFounding: saved.isFounding,
          isMine: true,
          canDelete: true,
          text: saved.text ?? saved.content ?? '',
          imageUrl: saved.imageUrl ?? null,
          tag: saved.tag ?? null,
          time: 'Just now',
          scope: saved.school ?? saved.schoolShort ?? selectedSchool.short,
          likes: saved.likes,
          hasLiked: false,
          reposts: saved.reposts ?? 0,
          hasReposted: saved.hasReposted ?? false,
          poll: saved.poll ?? null,
          replies: [],
          replyCount: 0,
        };
        if (confirmed.imageUrl) {
          await preloadImageUrl(confirmed.imageUrl);
        }
        setPosts((prev) => replaceOptimisticPost(prev, tempId, confirmed));
        onPostReplaced?.(tempId, confirmed);
      } catch (err) {
        setPosts((prev) => removeOptimisticPost(prev, tempId));
        onPostFailed?.(tempId);
        setComposerText((prev) => prev || text);
        setError(err instanceof Error ? err.message : 'Failed to send post.');
      } finally {
        if (localPostPreviewUrl) URL.revokeObjectURL(localPostPreviewUrl);
      }
    })();
  };

  const activeThread = useMemo(
    () => conversations.find((item) => item.id === activeThreadId) ?? null,
    [activeThreadId, conversations]
  );

  // Compute signature Jotta read receipt placements:
  // - DMs: Orbit Ring on latest read outgoing msg + dashed ring on latest unread outgoing msg
  // - Groups: Mini glowing initial bead placed on the furthest message each member has read
  const { dmLastReadId, dmLastUnreadId, latestOutgoingId, groupReadersByMsgId } = useMemo(() => {
    const outgoing = threadMessages.filter((m) => m.sender === 'me');
    const latestOut = outgoing.at(-1)?.id ?? null;
    const latestRead = [...outgoing].reverse().find((m) => !m.pending && m.read)?.id ?? null;
    const latestUnread = latestOut && latestOut !== latestRead ? latestOut : null;

    const byMsg = new Map<string, Array<{ nickname: string; initial: string }>>();
    if (activeThread?.kind === 'group' && threadMessages.length > 0 && peerReaders.length > 0) {
      for (const reader of peerReaders) {
        const readMs = Date.parse(reader.lastReadAt);
        if (!Number.isFinite(readMs)) continue;
        // Find the furthest non-pending message timestamp this member has already read
        let furthestMsgId: string | null = null;
        for (const msg of threadMessages) {
          if (msg.pending) continue;
          if (Date.parse(msg.createdAt) <= readMs) {
            furthestMsgId = msg.id;
          }
        }
        if (furthestMsgId) {
          const list = byMsg.get(furthestMsgId) ?? [];
          list.push({ nickname: reader.nickname, initial: reader.initial });
          byMsg.set(furthestMsgId, list);
        }
      }
    }

    return {
      dmLastReadId: latestRead,
      dmLastUnreadId: latestUnread,
      latestOutgoingId: latestOut,
      groupReadersByMsgId: byMsg,
    };
  }, [activeThread?.kind, peerReaders, threadMessages]);

  const scrollToThreadBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const scroller = threadScrollRef.current;
    if (scroller) {
      scroller.scrollTo({ top: scroller.scrollHeight, behavior });
    } else {
      threadEndRef.current?.scrollIntoView({ behavior, block: 'end' });
    }
    isNearBottomRef.current = true;
    setShowJumpToBottom(false);
    setNewWhileScrolledCount(0);
  }, []);

  const handleThreadScroll = useCallback(() => {
    const scroller = threadScrollRef.current;
    if (!scroller) return;
    const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowJumpToBottom(!nearBottom);
    if (nearBottom) {
      setNewWhileScrolledCount(0);
    }
  }, []);

  const startReplyTo = useCallback((bubble: ThreadBubble) => {
    if (bubble.pending) return;
    setEditingMessage(null);
    setReplyingTo({
      id: bubble.id,
      author: bubble.sender === 'me' ? 'You' : bubble.author,
      text: bubble.isVoice
        ? `Voice note (${formatDuration(bubble.voiceSeconds ?? 1)})`
        : bubble.isImage
          ? 'Photo'
          : bubble.text.slice(0, 120),
      isVoice: bubble.isVoice,
      isImage: bubble.isImage,
    });
    window.requestAnimationFrame(() => composerInputRef.current?.focus());
  }, []);

  const jumpToMessage = useCallback((targetId: string) => {
    const scroller = threadScrollRef.current;
    if (!scroller) return;
    const node = scroller.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(targetId)}"]`);
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId(null);
      highlightTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Snap instantly on thread open; only follow new messages if near bottom or sent by me
  useEffect(() => {
    if (!activeThreadId) {
      lastScrolledThreadRef.current = null;
      lastRenderedCountRef.current = 0;
      setReplyingTo(null);
      setShowJumpToBottom(false);
      setNewWhileScrolledCount(0);
      isNearBottomRef.current = true;
      return;
    }

    const isInitialForThread = lastScrolledThreadRef.current !== activeThreadId;
    const prevCount = isInitialForThread ? 0 : lastRenderedCountRef.current;
    const addedCount = Math.max(0, threadMessages.length - prevCount);
    const newest = threadMessages[threadMessages.length - 1];
    lastRenderedCountRef.current = threadMessages.length;

    if (isInitialForThread) {
      if (threadMessages.length > 0) {
        lastScrolledThreadRef.current = activeThreadId;
      }
      isNearBottomRef.current = true;
      setShowJumpToBottom(false);
      setNewWhileScrolledCount(0);
      const raf = window.requestAnimationFrame(() => scrollToThreadBottom('auto'));
      return () => window.cancelAnimationFrame(raf);
    }

    if (skipAutoScrollRef.current) {
      skipAutoScrollRef.current = false;
      return;
    }

    if (addedCount > 0) {
      if (isNearBottomRef.current || newest?.sender === 'me') {
        const raf = window.requestAnimationFrame(() => scrollToThreadBottom('smooth'));
        return () => window.cancelAnimationFrame(raf);
      }
      setNewWhileScrolledCount((c) => c + addedCount);
      setShowJumpToBottom(true);
    }
  }, [activeThreadId, threadMessages, scrollToThreadBottom]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const visibleConversations = useMemo(() => {
    return conversations.filter((item) => {
      if (filterTab === 'requests') {
        if (item.kind !== 'dm' || item.dmStatus !== 'pending_incoming') return false;
      } else {
        // Hide incoming unaccepted requests from normal All/Direct lists so Requests stays clean
        if (item.kind === 'dm' && item.dmStatus === 'pending_incoming') return false;
      }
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

  const radarPeople = conversations.filter(
    (c) => c.kind === 'dm' && c.dmStatus !== 'pending_incoming'
  );
  const liveRooms = conversations.filter((c) => c.kind === 'group');

  const filterLabel =
    filterTab === 'dms'
      ? 'Direct'
      : filterTab === 'requests'
        ? pendingRequestCount > 0
          ? `Requests (${pendingRequestCount})`
          : 'Requests'
        : filterTab === 'groups'
          ? 'Groups'
          : filterTab === 'trending'
            ? 'Trending'
            : 'All';

  // === ACTIVE REAL DM / GROUP THREAD VIEW ===
  if (activeThread) {
    const isVioletThread = activeThread.ringTone === 'violet';
    const canViewPeerProfile = activeThread.kind === 'dm' && Boolean(activeThread.peerUserId);
    const joinedLabel = profileData?.joinedAt
      ? new Date(profileData.joinedAt).toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
        })
      : '';

    return (
      <div
        key={activeThread.id}
        className="jotta-thread-enter fixed inset-x-0 bottom-[60px] top-[50px] z-20 mx-auto flex w-full max-w-[430px] flex-col overflow-hidden border-x border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
      >
        {/* Thread Header Bar */}
        <div className="shrink-0 z-20 flex items-center gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 jotta-sheen-surface">
          <button
            type="button"
            onClick={() => {
              stopAndReleaseMic(true);
              setProfileSheetOpen(false);
              setReplyingTo(null);
              setActiveThreadId(null);
              void fetchConversations(true);
            }}
            aria-label="Back to The Yard"
            className="jotta-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dropdown-bar-bg)] text-[var(--dropdown-bar-fg)]"
          >
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </button>

          {canViewPeerProfile ? (
            <button
              type="button"
              onClick={() => {
                if (activeThread.peerUserId) {
                  void openPeerProfile(activeThread.peerUserId);
                }
              }}
              aria-label={`View profile for ${activeThread.name}`}
              className="jotta-press flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-0.5 pr-1 text-left transition-colors hover:bg-[var(--bg-surface-sub)] focus:outline-none"
            >
              <div className="relative h-10 w-10 shrink-0">
                <div
                  className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[1.5px] font-heading text-xs font-bold ${
                    isVioletThread
                      ? 'jotta-ring-violet border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                      : 'jotta-ring-cyan border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                  }`}
                >
                  {threadDmMeta?.peerAvatarUrl || activeThread.avatarUrl ? (
                    <img
                      src={(threadDmMeta?.peerAvatarUrl || activeThread.avatarUrl) as string}
                      alt={activeThread.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    activeThread.initials
                  )}
                </div>
                {activeThread.online && (
                  <span
                    aria-label="Active now"
                    className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-positive)]"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
                  {activeThread.name}
                </p>
                {(() => {
                  const presence = formatPresenceLabel(
                    activeThread.peerLastSeenAt,
                    activeThread.online
                  );
                  return (
                    <p
                      className={`truncate text-[12px] font-medium ${
                        activeThread.online
                          ? 'text-[var(--accent-positive)]'
                          : isVioletThread
                            ? 'text-[var(--accent-violet)]'
                            : 'text-[var(--accent-cyan)]'
                      }`}
                    >
                      {presence
                        ? `${presence}${activeThread.statusLocation ? ` · ${activeThread.statusLocation}` : ''}`
                        : activeThread.statusLocation || 'Tap to view profile'}
                    </p>
                  );
                })()}
              </div>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] font-heading text-xs font-bold ${
                  isVioletThread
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
                    isVioletThread ? 'text-[var(--accent-violet)]' : 'text-[var(--accent-cyan)]'
                  }`}
                >
                  {activeThread.kind === 'dm'
                    ? activeThread.online
                      ? `Active now · ${activeThread.statusLocation}`
                      : activeThread.statusLocation || 'Direct message'
                    : activeThread.statusLocation}
                </p>
              </div>
            </div>
          )}

          <div ref={threadMenuRef} className="relative flex shrink-0 items-center gap-1.5">
            {activeThread.muted && (
              <BellOff
                aria-label="Muted conversation"
                className="h-3.5 w-3.5 text-[var(--text-muted)]"
                strokeWidth={2.2}
              />
            )}
            <button
              type="button"
              aria-label="Chat options"
              aria-expanded={threadMenuOpen}
              onClick={() => {
                setConfirmLeaveGroup(false);
                setConfirmDeleteDm(false);
                setConfirmBlockPeer(false);
                setThreadMenuOpen((open) => !open);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)] hover:opacity-90"
            >
              <MoreVertical className="h-4 w-4" strokeWidth={2.2} />
            </button>

            {threadMenuOpen && (
              <div
                role="menu"
                className="jotta-dropdown-in absolute right-0 top-[calc(100%+6px)] z-40 w-52 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={updatingThreadSetting}
                  onClick={() => void handleThreadSetting(activeThread.muted ? 'unmute' : 'mute')}
                  className="flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-left text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)] disabled:opacity-50"
                >
                  {activeThread.muted ? (
                    <>
                      <Bell className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                      <span>Unmute chat</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={2.2} />
                      <span>Mute chat</span>
                    </>
                  )}
                </button>

                {activeThread.kind === 'dm' && (
                  <>
                    <div className="my-1 border-t border-[var(--border-hairline)]" />
                    {confirmDeleteDm ? (
                      <div className="space-y-1.5 px-3 py-1.5">
                        <p className="text-[11px] font-semibold text-rose-500">
                          Delete this chat for you?
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={updatingThreadSetting}
                            onClick={() => void handleThreadSetting('delete_dm')}
                            className="flex-1 rounded-lg bg-rose-500 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDm(false)}
                            className="flex-1 rounded-lg bg-[var(--bg-surface-sub)] py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setConfirmBlockPeer(false);
                          setConfirmDeleteDm(true);
                        }}
                        className="flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-left text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
                      >
                        <Trash2 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={2.2} />
                        <span>Delete chat</span>
                      </button>
                    )}

                    {activeThread.peerUserId &&
                      (confirmBlockPeer ? (
                        <div className="space-y-1.5 px-3 py-1.5">
                          <p className="text-[11px] font-semibold text-rose-500">
                            {threadDmMeta?.blockedByMe
                              ? 'Unblock this student?'
                              : 'Block this student?'}
                          </p>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={handlingBlock}
                              onClick={() =>
                                void handleToggleBlock(
                                  activeThread.peerUserId as string,
                                  !threadDmMeta?.blockedByMe
                                )
                              }
                              className="flex-1 rounded-lg bg-rose-500 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                            >
                              {threadDmMeta?.blockedByMe ? 'Unblock' : 'Block'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmBlockPeer(false)}
                              className="flex-1 rounded-lg bg-[var(--bg-surface-sub)] py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setConfirmDeleteDm(false);
                            setConfirmBlockPeer(true);
                          }}
                          className="flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-left text-[13px] font-semibold text-rose-500 hover:bg-rose-500/10"
                        >
                          <Ban className="h-4 w-4" strokeWidth={2.2} />
                          <span>
                            {threadDmMeta?.blockedByMe ? 'Unblock student' : 'Block student'}
                          </span>
                        </button>
                      ))}
                  </>
                )}

                {activeThread.kind === 'group' && (
                  <>
                    <div className="my-1 border-t border-[var(--border-hairline)]" />
                    {confirmLeaveGroup ? (
                      <div className="space-y-1.5 px-3 py-1.5">
                        <p className="text-[11px] font-semibold text-rose-500">
                          Leave this study room?
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={updatingThreadSetting}
                            onClick={() => void handleThreadSetting('leave')}
                            className="flex-1 rounded-lg bg-rose-500 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                          >
                            Leave
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmLeaveGroup(false)}
                            className="flex-1 rounded-lg bg-[var(--bg-surface-sub)] py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => setConfirmLeaveGroup(true)}
                        className="flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-left text-[13px] font-semibold text-rose-500 hover:bg-rose-500/10"
                      >
                        <LogOut className="h-4 w-4" strokeWidth={2.2} />
                        <span>Leave group</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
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

        {/* Bounded Messages Stream (independent touch scroll, never fights header/composer) */}
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={threadScrollRef}
          onScroll={handleThreadScroll}
          className="flex-1 min-h-0 space-y-3.5 overflow-y-auto overscroll-y-contain px-3.5 pb-4 pt-4"
          style={{ WebkitOverflowScrolling: 'touch', overflowAnchor: 'auto' }}
        >
          {hasMoreHistory && threadMessages.length > 0 && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={() => void loadOlderMessages()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
              >
                {loadingOlder ? (
                  <>
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin text-[var(--accent-cyan)]" />
                    Loading earlier…
                  </>
                ) : (
                  'Load earlier messages'
                )}
              </button>
            </div>
          )}

          {threadLoading && threadMessages.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
              <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
              Loading messages…
            </div>
          ) : threadMessages.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
                No messages yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Say hello, share a photo, or send a quick voice note to start.
              </p>
            </div>
          ) : (
            threadMessages.map((bubble) => {
              const isMe = bubble.sender === 'me';
              const showPicker = reactionPickerFor === bubble.id;
              const isHighlighted = highlightedMsgId === bubble.id;
              const swipeOffset = swipeState?.id === bubble.id ? swipeState.dx : 0;
              return (
                <div
                  key={bubble.id}
                  data-msg-id={bubble.id}
                  onTouchStart={(e) => {
                    if (bubble.pending || e.touches.length !== 1) return;
                    swipeTouchRef.current = {
                      id: bubble.id,
                      startX: e.touches[0].clientX,
                      startY: e.touches[0].clientY,
                      locked: null,
                      dx: 0,
                    };
                  }}
                  onTouchMove={(e) => {
                    const st = swipeTouchRef.current;
                    if (!st || st.id !== bubble.id || e.touches.length !== 1) return;
                    const dx = e.touches[0].clientX - st.startX;
                    const dy = e.touches[0].clientY - st.startY;
                    if (!st.locked) {
                      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                      st.locked = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.6 ? 'h' : 'v';
                    }
                    if (st.locked === 'h') {
                      const clamped = Math.max(0, Math.min(56, dx * 0.72));
                      st.dx = clamped;
                      setSwipeState({ id: bubble.id, dx: clamped });
                    }
                  }}
                  onTouchEnd={() => {
                    const st = swipeTouchRef.current;
                    if (st && st.id === bubble.id && st.locked === 'h' && st.dx >= 34) {
                      startReplyTo(bubble);
                    }
                    swipeTouchRef.current = null;
                    setSwipeState(null);
                  }}
                  onTouchCancel={() => {
                    swipeTouchRef.current = null;
                    setSwipeState(null);
                  }}
                  style={
                    swipeOffset > 0
                      ? { transform: `translateX(${swipeOffset}px)`, transition: 'none' }
                      : { transform: 'translateX(0)', transition: 'transform 180ms ease-out' }
                  }
                  className={`jotta-msg-in flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div className={`relative max-w-[85%] ${isMe ? 'pr-0' : ''}`}>
                    {swipeOffset > 14 && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-8 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]"
                      >
                        <Reply className="h-3.5 w-3.5" strokeWidth={2.3} />
                      </span>
                    )}
                    <div
                      className={`px-4 py-3 text-[14px] leading-[1.45] ${
                        isMe
                          ? 'jotta-btn-cyan rounded-[20px] rounded-tr-[6px]'
                          : 'jotta-sheen-surface rounded-[20px] rounded-tl-[6px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      } ${
                        isHighlighted ? 'jotta-reply-flash rounded-[20px]' : ''
                      }`}
                    >
                      {activeThread.kind === 'group' && !isMe && (
                        <p className="mb-1 text-[11px] font-semibold text-[var(--accent-violet)]">
                          @{bubble.author}
                        </p>
                      )}

                      {bubble.replyTo && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage(bubble.replyTo!.id)}
                          className={`mb-2 block w-full rounded-xl border-l-[3px] px-2.5 py-1.5 text-left transition-opacity active:opacity-80 ${
                            isMe
                              ? 'border-white/75 bg-black/15 text-inherit'
                              : isVioletThread
                                ? 'border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--text-primary)]'
                                : 'border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]'
                          }`}
                        >
                          <p
                            className={`text-[10.5px] font-bold leading-tight ${
                              isMe
                                ? 'opacity-90'
                                : isVioletThread
                                  ? 'text-[var(--accent-violet)]'
                                  : 'text-[var(--accent-cyan)]'
                            }`}
                          >
                            {bubble.replyTo.author}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug opacity-85">
                            {bubble.replyTo.text}
                          </p>
                        </button>
                      )}

                      {bubble.isVoice && bubble.voiceUrl ? (
                        <VoiceNotePlayer
                          key={bubble.clientMessageId || bubble.id}
                          id={bubble.clientMessageId || bubble.id}
                          url={bubble.voiceUrl}
                          durationSeconds={bubble.voiceSeconds ?? 1}
                          isMe={isMe}
                          tone={activeThread.ringTone}
                          activeId={playingVoiceId}
                          onActiveChange={setPlayingVoiceId}
                        />
                      ) : bubble.isImage && bubble.imageUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (bubble.imageUrl) {
                              setLightboxUrl(bubble.imageUrl);
                            }
                          }}
                          className="block overflow-hidden rounded-xl border border-white/15"
                        >
                          <img
                            src={bubble.imageUrl}
                            alt={`Photo from ${bubble.author}`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="max-h-60 w-full max-w-[230px] rounded-xl object-cover"
                          />
                        </button>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{bubble.text}</p>
                      )}

                      <div
                        className={`mt-1.5 flex items-center justify-end gap-1.5 text-[11px] tabular-nums ${
                          isMe ? 'opacity-85' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {bubble.edited && <span className="italic opacity-80">edited</span>}
                        <span>{bubble.time}</span>
                      </div>
                    </div>

                    {/* Signature Jotta read receipt OUTSIDE the bottom-right bubble edge */}
                    {activeThread.kind === 'dm' && isMe && (
                      <>
                        {bubble.id === dmLastReadId && (
                          <span
                            role="img"
                            aria-label="Read"
                            title={`Read by ${activeThread.name}`}
                            className="jotta-orbit-ring-read absolute -bottom-1 -right-1"
                          />
                        )}
                        {bubble.id === dmLastUnreadId && (
                          <span
                            role="img"
                            aria-label="Sent, waiting to be read"
                            title="Sent — waiting to be read"
                            className="jotta-orbit-ring-sent absolute -bottom-1 -right-1"
                          />
                        )}
                      </>
                    )}

                    {activeThread.kind === 'group' && !bubble.pending && (() => {
                      const readers = groupReadersByMsgId.get(bubble.id) ?? [];
                      if (readers.length > 0) {
                        const shown = readers.slice(0, 3);
                        const extra = readers.length - shown.length;
                        const label = `Seen by ${readers.map((r) => `@${r.nickname}`).join(', ')}`;
                        return (
                          <span
                            role="img"
                            aria-label={label}
                            title={label}
                            className={`absolute -bottom-1.5 flex items-center -space-x-1 ${
                              isMe ? '-right-1' : '-right-1.5'
                            }`}
                          >
                            {shown.map((reader, idx) => (
                              <span key={`${reader.nickname}-${idx}`} className="jotta-reader-bead">
                                {reader.initial}
                              </span>
                            ))}
                            {extra > 0 && (
                              <span className="jotta-reader-bead-overflow">+{extra}</span>
                            )}
                          </span>
                        );
                      }
                      if (isMe && bubble.id === latestOutgoingId) {
                        return (
                          <span
                            role="img"
                            aria-label="Sent, waiting for readers"
                            title="Sent — waiting for group members to read"
                            className="jotta-orbit-ring-sent absolute -bottom-1 -right-1"
                          />
                        );
                      }
                      return null;
                    })()}
                  </div>

                  {/* Reaction pills & picker */}
                  <div className="mt-2 flex flex-wrap items-center gap-1 px-1">
                    {bubble.reactions.map((rx) => (
                      <button
                        key={rx.emoji}
                        type="button"
                        onClick={() => void toggleBubbleReaction(bubble.id, rx.emoji)}
                        className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[12px] font-semibold tabular-nums transition-transform active:scale-95 ${
                          rx.reactedByMe
                            ? isVioletThread
                              ? 'border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                              : 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span>{rx.emoji}</span>
                        {rx.count > 1 && <span className="text-[10.5px]">{rx.count}</span>}
                      </button>
                    ))}
                    {!bubble.pending && (
                      <>
                        <button
                          type="button"
                          onClick={() => startReplyTo(bubble)}
                          className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--accent-cyan)]"
                        >
                          <Reply className="h-3 w-3" strokeWidth={2.2} />
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setReactionPickerFor(showPicker ? null : bubble.id)}
                          className="rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                        >
                          + React
                        </button>
                        {isMe && !bubble.isVoice && !bubble.isImage && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(null);
                              setConfirmDeleteMsgId(null);
                              setEditingMessage({ id: bubble.id, text: bubble.text });
                              setThreadDraft(bubble.text);
                              window.requestAnimationFrame(() => composerInputRef.current?.focus());
                            }}
                            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--accent-cyan)]"
                          >
                            <Pencil className="h-2.5 w-2.5" strokeWidth={2.2} />
                            Edit
                          </button>
                        )}
                        {confirmDeleteMsgId === bubble.id ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-bold">
                            {isMe || currentUser?.role === 'ADMIN' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteThreadMessage(bubble.id, 'me')}
                                  className="text-[var(--text-primary)] hover:text-rose-400"
                                >
                                  For me
                                </button>
                                <span className="text-[var(--text-muted)]">·</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDeleteThreadMessage(bubble.id, 'everyone')
                                  }
                                  className="text-rose-500"
                                >
                                  For everyone
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleDeleteThreadMessage(bubble.id, 'me')}
                                className="text-rose-500"
                              >
                                Delete for me
                              </button>
                            )}
                            <span className="text-[var(--text-muted)]">·</span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMsgId(null)}
                              className="text-[var(--text-muted)]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            aria-label="Delete message"
                            onClick={() => {
                              setReactionPickerFor(null);
                              setConfirmDeleteMsgId(bubble.id);
                            }}
                            className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)] hover:text-rose-500"
                          >
                            <Trash2 className="h-2.5 w-2.5" strokeWidth={2.2} />
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {showPicker && (
                    <div className="mt-1 flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1">
                      {ALLOWED_REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void toggleBubbleReaction(bubble.id, emoji)}
                          className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-[var(--bg-surface-sub)]"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={threadEndRef} className="h-1" />
        </div>

        {/* Floating Jump-to-Latest pill when scrolled up */}
        {showJumpToBottom && (
          <button
            type="button"
            onClick={() => scrollToThreadBottom('smooth')}
            aria-label="Scroll to latest messages"
            className="jotta-press absolute bottom-3 right-3.5 z-10 flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[11.5px] font-bold text-[var(--text-primary)] shadow-lg"
          >
            <ArrowDown className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2.5} />
            {newWhileScrolledCount > 0 ? `${newWhileScrolledCount} new` : 'Latest'}
          </button>
        )}
        </div>

        {/* Bottom Composer Bar (in normal flex column so it never fights scrolling) */}
        <div className="shrink-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 jotta-sheen-surface">
          <input
            ref={chatPhotoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handleSelectChatPhoto(e)}
            className="hidden"
          />

          {typingUsers.length > 0 && (
            <p className="mb-1.5 px-1 text-[11px] font-semibold text-[var(--accent-cyan)]">
              {typingUsers.length === 1
                ? `@${typingUsers[0]} is typing…`
                : `${typingUsers.slice(0, 2).map((n) => `@${n}`).join(', ')} are typing…`}
            </p>
          )}

          {threadError && (
            <p role="alert" className="mb-1.5 px-1 text-[11px] font-semibold text-rose-500">
              {threadError}
            </p>
          )}

          {editingMessage && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border-l-[3px] border-[var(--accent-violet)] bg-[var(--bg-surface-sub)] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10.5px] font-bold text-[var(--accent-violet)]">
                  Editing message
                </p>
                <p className="truncate text-[11.5px] text-[var(--text-secondary)]">
                  {editingMessage.text}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel edit"
                onClick={() => {
                  setEditingMessage(null);
                  setThreadDraft('');
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {replyingTo && !editingMessage && (
            <div className="mb-2 flex items-center gap-2 rounded-xl border-l-[3px] border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10.5px] font-bold text-[var(--accent-cyan)]">
                  Replying to {replyingTo.author}
                </p>
                <p className="truncate text-[11.5px] text-[var(--text-secondary)]">
                  {replyingTo.text}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel reply"
                onClick={() => setReplyingTo(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activeThread.kind === 'dm' && threadDmMeta && (threadDmMeta.blockedByMe || threadDmMeta.blockedByPeer) ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-3 text-center">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                <Ban className="h-4 w-4 text-rose-500" />
                {threadDmMeta.blockedByMe
                  ? `You blocked ${activeThread.name}.`
                  : 'You cannot send messages in this chat.'}
              </p>
              {threadDmMeta.blockedByMe && threadDmMeta.peerUserId && (
                <button
                  type="button"
                  disabled={handlingBlock}
                  onClick={() =>
                    void handleToggleBlock(threadDmMeta.peerUserId as string, false)
                  }
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[var(--accent-cyan-tint)] px-4 text-xs font-bold text-[var(--accent-cyan)] disabled:opacity-50"
                >
                  Unblock
                </button>
              )}
            </div>
          ) : activeThread.kind === 'dm' &&
            ((threadDmMeta?.status === 'PENDING' && threadDmMeta.isRecipient) ||
              activeThread.dmStatus === 'pending_incoming') ? (
            <div className="space-y-2.5 rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] px-3.5 py-3">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-violet)]" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[var(--text-primary)]">
                    Message request from {activeThread.name}
                  </p>
                  <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                    Accept to reply and unlock photos &amp; voice notes, or reject to remove it.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={handlingRequest}
                  onClick={() => void handleDmRequestDecision('accept')}
                  className="jotta-btn-cyan inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-extrabold disabled:opacity-50"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Accept
                </button>
                <button
                  type="button"
                  disabled={handlingRequest}
                  onClick={() => void handleDmRequestDecision('reject')}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-primary)] disabled:opacity-50"
                >
                  <UserX className="h-3.5 w-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={handlingBlock || !activeThread.peerUserId}
                  onClick={() => {
                    if (activeThread.peerUserId) {
                      void handleToggleBlock(activeThread.peerUserId, true);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-bold text-rose-500 disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  Block
                </button>
              </div>
            </div>
          ) : (() => {
            const isOutgoingPending =
              activeThread.kind === 'dm' &&
              ((threadDmMeta?.status === 'PENDING' && threadDmMeta.isRequester) ||
                activeThread.dmStatus === 'pending_outgoing');
            const mySentCount = Math.max(
              threadDmMeta?.myMessageCount ?? 0,
              threadMessages.filter((m) => m.sender === 'me').length
            );
            const introSentLocked = isOutgoingPending && mySentCount >= 1;

            return (
              <>
                {isOutgoingPending && (
                  <p className="mb-2 rounded-xl bg-[var(--accent-violet-tint)] px-3 py-1.5 text-center text-[11px] font-semibold text-[var(--accent-violet)]">
                    {introSentLocked
                      ? `Request sent — waiting for ${activeThread.name} to accept.`
                      : `First message goes as a request to ${activeThread.name}.`}
                  </p>
                )}

                {introSentLocked ? null : isRecording ? (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Cancel recording"
                      onClick={() => stopAndReleaseMic(true)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-500"
                    >
                      <Trash2 className="h-[18px] w-[18px]" strokeWidth={2.2} />
                    </button>
                    <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-4">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
                      <span className="font-heading text-xs font-bold tabular-nums text-[var(--text-primary)]">
                        Recording {formatDuration(recordingSeconds)}
                      </span>
                      <span className="ml-auto text-[10.5px] tabular-nums text-[var(--text-secondary)]">
                        / 1:00
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Stop and send voice note"
                      onClick={() => stopAndReleaseMic(false)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void sendThreadMessage(e)} className="flex items-center gap-2">
                    {!editingMessage && !isOutgoingPending && (
                      <>
                        <button
                          type="button"
                          aria-label="Send photo"
                          onClick={() => chatPhotoInputRef.current?.click()}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dropdown-bar-bg)] text-[var(--dropdown-bar-fg)] transition-transform active:scale-95"
                        >
                          <ImageIcon className="h-[18px] w-[18px]" strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          aria-label="Record voice note"
                          onClick={() => void startVoiceRecording()}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--dropdown-bar-bg)] text-[var(--dropdown-bar-fg)] transition-transform active:scale-95"
                        >
                          <Mic className="h-[18px] w-[18px]" strokeWidth={2} />
                        </button>
                      </>
                    )}

                    <input
                      ref={composerInputRef}
                      type="text"
                      value={threadDraft}
                      onChange={(e) => {
                        setThreadDraft(e.target.value);
                        if (!editingMessage && e.target.value.trim()) {
                          pingTyping(activeThread.id);
                        }
                      }}
                      placeholder={
                        editingMessage
                          ? 'Edit your message…'
                          : isOutgoingPending
                            ? 'Send a short intro message…'
                            : replyingTo
                              ? 'Write a reply…'
                              : 'Message The Yard...'
                      }
                      className="h-11 min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--dropdown-bar-bg)] px-4 text-[16px] text-[var(--dropdown-bar-fg)] placeholder:text-[#94A3B8] focus:outline-none sm:text-[14px]"
                    />

                    <button
                      type="submit"
                      disabled={(Boolean(editingMessage) && sendingMessage) || !threadDraft.trim()}
                      aria-label={editingMessage ? 'Save edit' : 'Send message'}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-55 ${
                        threadDraft.trim()
                          ? editingMessage
                            ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                            : 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                          : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                      }`}
                    >
                      {Boolean(editingMessage) && sendingMessage ? (
                        <LoaderCircle className="h-[18px] w-[18px] animate-spin" />
                      ) : editingMessage ? (
                        <Check className="h-[18px] w-[18px]" strokeWidth={2.5} />
                      ) : (
                        <Send className="h-[18px] w-[18px]" strokeWidth={2.2} />
                      )}
                    </button>
                  </form>
                )}
              </>
            );
          })()}
        </div>

        {/* Public Student Profile Sheet (opened from DM header) */}
        {profileSheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Student profile"
            onClick={() => setProfileSheetOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 px-3 pb-4 pt-12 sm:items-center"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[400px] overflow-hidden rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 jotta-sheen-surface"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Student Profile
                </p>
                <button
                  type="button"
                  aria-label="Close profile"
                  onClick={() => setProfileSheetOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
                >
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>

              {profileLoading ? (
                <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-xs text-[var(--text-secondary)]">
                  <LoaderCircle
                    className={`h-5 w-5 animate-spin ${
                      isVioletThread ? 'text-[var(--accent-violet)]' : 'text-[var(--accent-cyan)]'
                    }`}
                  />
                  Loading profile…
                </div>
              ) : profileError ? (
                <div className="space-y-3 py-8 text-center">
                  <p className="text-xs font-semibold text-rose-500">{profileError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeThread.peerUserId) {
                        void openPeerProfile(activeThread.peerUserId);
                      }
                    }}
                    className={`inline-flex min-h-[36px] items-center rounded-full px-4 text-xs font-bold ${
                      isVioletThread
                        ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                        : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                    }`}
                  >
                    Try again
                  </button>
                </div>
              ) : profileData ? (
                <div className="mt-3 space-y-4">
                  <div className="flex flex-col items-center text-center">
                    <div className="relative h-[72px] w-[72px]">
                      <div
                        className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 font-heading text-xl font-extrabold ${
                          isVioletThread
                            ? 'jotta-ring-violet border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                            : 'jotta-ring-cyan border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                        }`}
                      >
                        {profileData.avatarUrl ? (
                          <img
                            src={profileData.avatarUrl}
                            alt={`@${profileData.nickname}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          activeThread.initials
                        )}
                      </div>
                      {profileData.online && (
                        <span
                          aria-label="Active now"
                          className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-positive)]"
                        />
                      )}
                    </div>

                    <h3 className="mt-3 font-heading text-lg font-extrabold text-[var(--text-primary)]">
                      @{profileData.nickname}
                    </h3>

                    {profileData.isFoundingMember && (
                      <span
                        className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                          isVioletThread
                            ? 'border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                            : 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" strokeWidth={2.2} />
                        Founding Member
                      </span>
                    )}

                    <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                      {[profileData.schoolShort, profileData.level, profileData.department]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {profileData.schoolName && (
                      <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                        {profileData.schoolName}
                      </p>
                    )}
                    {(() => {
                      const presence = formatPresenceLabel(
                        profileData.lastSeenAt,
                        profileData.online
                      );
                      return (
                        <p
                          className={`mt-1 text-[11px] font-semibold ${
                            profileData.online
                              ? 'text-[var(--accent-positive)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {presence
                            ? presence
                            : joinedLabel
                              ? `Member since ${joinedLabel}`
                              : 'Campus student'}
                        </p>
                      );
                    })()}
                  </div>

                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Bio
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-primary)]">
                      {profileData.bio ? profileData.bio : (
                        <span className="text-[var(--text-muted)]">No bio added yet.</span>
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        <Flame
                          className={`h-3.5 w-3.5 ${
                            isVioletThread ? 'text-[var(--accent-violet)]' : 'text-[var(--accent-cyan)]'
                          }`}
                          strokeWidth={2.2}
                        />
                        Streak
                      </div>
                      <p className="mt-1 font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                        {profileData.streakDays} {profileData.streakDays === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        <Award
                          className={`h-3.5 w-3.5 ${
                            isVioletThread ? 'text-[var(--accent-violet)]' : 'text-[var(--accent-cyan)]'
                          }`}
                          strokeWidth={2.2}
                        />
                        Points
                      </div>
                      <p className="mt-1 font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                        {profileData.totalPoints.toLocaleString()} PTS
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex items-center gap-2">
                {profileData && profileData.userId !== currentUser?.id && (
                  <button
                    type="button"
                    disabled={handlingBlock}
                    onClick={() =>
                      void handleToggleBlock(profileData.userId, !profileData.blockedByMe)
                    }
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-4 font-heading text-xs font-extrabold text-rose-500 disabled:opacity-50"
                  >
                    <Ban className="h-3.5 w-3.5" strokeWidth={2.2} />
                    {profileData.blockedByMe ? 'Unblock' : 'Block'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfileSheetOpen(false)}
                  className={`flex h-11 flex-1 items-center justify-center rounded-full font-heading text-xs font-extrabold transition-transform active:scale-[0.99] ${
                    isVioletThread
                      ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                      : 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                  }`}
                >
                  Back to Chat
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // === MAIN YARD INBOX & RADAR VIEW (100% Real Server Data) ===
  return (
    <div className={`-mx-3 pb-4 ${hasVisitedThreadRef.current ? 'jotta-inbox-enter' : ''}`}>
      {/* TIER 1 — Real Study Rooms Strip */}
      {liveRooms.length > 0 && (
        <section
          aria-label="Campus study rooms"
          className="no-scrollbar flex items-center gap-2.5 overflow-x-auto bg-[var(--bg-surface)] px-3.5 pb-3 pt-3"
        >
          {liveRooms.map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => openThread(room.id)}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] px-3.5 text-[12.5px] font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
            >
              <span>{room.liveLabel ?? room.name}</span>
              <span className="font-bold tabular-nums text-[var(--accent-violet)]">
                {room.memberCount ?? 1}
              </span>
            </button>
          ))}
        </section>
      )}

      {/* TIER 2 — Real DM Contacts Radar Rings */}
      {radarPeople.length > 0 && (
        <section
          aria-label="Direct message contacts"
          className="no-scrollbar flex items-start gap-3 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 pb-3.5 pt-1"
        >
          {radarPeople.map((person) => {
            const isVioletPerson = person.ringTone === 'violet';
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => openThread(person.id)}
                className="flex w-[64px] shrink-0 flex-col items-center gap-1.5 text-center"
              >
                <span className="relative h-[54px] w-[54px]">
                  <span
                    className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 font-heading text-[14px] font-bold ${
                      isVioletPerson
                        ? 'jotta-ring-violet border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                        : 'jotta-ring-cyan border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                    }`}
                  >
                    {person.avatarUrl ? (
                      <img
                        src={person.avatarUrl}
                        alt={person.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      person.initials
                    )}
                  </span>
                  {person.online && (
                    <span
                      aria-label="Active now"
                      className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-positive)]"
                    />
                  )}
                </span>
                <span className="w-full truncate font-heading text-[12px] font-bold leading-tight text-[var(--text-primary)]">
                  {person.shortName}
                </span>
                <span className="-mt-1 w-full truncate text-[10.5px] leading-tight text-[var(--text-secondary)]">
                  {person.statusLocation || 'Student'}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* TIER 3 — Search + New DM/Group + Filter Dropdown */}
      <div className="space-y-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3">
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search DMs, study rooms, or posts..."
            aria-label="Search conversations"
            className="h-11 min-w-0 flex-1 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--dropdown-bar-bg)] px-4 text-[14px] text-[var(--dropdown-bar-fg)] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setSheetMode('dm');
              setPeopleError('');
              setFindPeopleOpen(true);
            }}
            aria-label="Find classmates or create a room"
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
            <span className="inline-flex items-center gap-2">
              {filterLabel}
              {pendingRequestCount > 0 && filterTab !== 'requests' && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--accent-violet)] px-1.5 text-[10px] font-extrabold text-[var(--accent-violet-fg)]">
                  {pendingRequestCount}
                </span>
              )}
            </span>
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
                  {
                    id: 'requests',
                    label:
                      pendingRequestCount > 0
                        ? `Requests (${pendingRequestCount})`
                        : 'Requests',
                  },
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

      {/* TIER 4 — Real Conversation List OR DB-Backed Trending Feed */}
      {filterTab !== 'trending' ? (
        <section className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {!currentUser ? (
            <div className="space-y-3 px-4 py-12 text-center">
              <p className="font-heading text-base font-bold text-[var(--text-primary)]">
                Your Yard DMs &amp; Study Rooms
              </p>
              <p className="mx-auto max-w-[290px] text-xs leading-relaxed text-[var(--text-secondary)]">
                Sign in with Google to message classmates privately, join your school&apos;s live
                campus rooms, and send voice notes synced across devices.
              </p>
              <button
                type="button"
                onClick={() =>
                  onRequireAuth('Sign in with Google to unlock Yard DMs and campus study rooms.')
                }
                className="jotta-btn-cyan inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 font-heading text-xs font-extrabold"
              >
                Sign in to Chat
              </button>
            </div>
          ) : inboxLoading && conversations.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-4 py-12 text-xs text-[var(--text-secondary)]">
              <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
              Loading your chats…
            </div>
          ) : inboxError ? (
            <div className="space-y-2 px-4 py-10 text-center">
              <p className="text-xs font-semibold text-rose-500">{inboxError}</p>
              <button
                type="button"
                onClick={() => void fetchConversations(false)}
                className="inline-flex min-h-[36px] items-center rounded-full bg-[var(--accent-cyan-tint)] px-4 text-xs font-bold text-[var(--accent-cyan)]"
              >
                Retry
              </button>
            </div>
          ) : visibleConversations.length === 0 ? (
            <div className="space-y-3 px-4 py-10 text-center">
              <p className="text-sm text-[var(--text-secondary)]">
                {filterTab === 'dms'
                  ? 'No direct messages yet.'
                  : 'No matching chats found.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSheetMode(filterTab === 'groups' ? 'group' : 'dm');
                  setFindPeopleOpen(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--accent-cyan-tint)] px-4 text-xs font-bold text-[var(--accent-cyan)]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {filterTab === 'groups' ? 'Create a study room' : 'Find classmates to DM'}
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
                  <div className="relative h-[48px] w-[48px] shrink-0">
                    <div
                      className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[1.5px] font-heading text-[14px] font-bold ${
                        isVioletRing
                          ? 'border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                          : 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                      }`}
                    >
                      {item.kind === 'dm' && item.avatarUrl ? (
                        <img
                          src={item.avatarUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        item.initials
                      )}
                    </div>
                    {item.kind === 'dm' && item.online && (
                      <span
                        aria-label="Active now"
                        className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-positive)]"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
                          {item.name}
                        </p>
                        {item.muted && (
                          <BellOff
                            aria-label="Muted"
                            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                            strokeWidth={2.2}
                          />
                        )}
                        {item.kind === 'group' && (
                          <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] px-2 text-[10.5px] font-semibold leading-none text-[var(--accent-violet)]">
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
                  className="jotta-btn-cyan inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 font-heading text-xs font-bold"
                >
                  <Send className="h-3.5 w-3.5" />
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
            {postActionError && (
              <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500">
                {postActionError}
              </p>
            )}
            {filteredPosts.map((post) => {
              const isPostAuthor =
                Boolean(post.isMine) ||
                Boolean(
                  currentUser?.profile?.nickname &&
                    currentUser.profile.nickname.toLowerCase() === post.nickname.toLowerCase()
                );
              const canDeletePost = Boolean(post.canDelete) || isPostAuthor || currentUser?.role === 'ADMIN';
              const isEditingThis = editingPostId === post.id;
              const isPendingPost = Boolean(post.pending);
              return (
              <article
                key={post.id}
                className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    disabled={isPendingPost || (!onViewProfile && !post.authorUserId)}
                    onClick={() => {
                      if (isPendingPost) return;
                      if (onViewProfile) {
                        onViewProfile({
                          userId: post.authorUserId ?? null,
                          nickname: post.nickname,
                          school: post.school,
                          level: post.level,
                          avatarUrl: post.avatarUrl ?? null,
                          isFounding: post.isFounding,
                        });
                      } else if (post.authorUserId) {
                        void openPeerProfile(post.authorUserId);
                      }
                    }}
                    aria-label={`View @${post.nickname}'s profile`}
                    className={`flex min-w-0 items-center gap-2.5 text-left ${
                      isPendingPost ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <AvatarCircle
                      src={post.avatarUrl}
                      name={post.nickname}
                      className="h-9 w-9 bg-[var(--accent-cyan-tint)] font-heading text-xs font-bold text-[var(--accent-cyan)]"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-heading text-[13px] font-bold text-[var(--text-primary)] hover:underline">
                        @{post.nickname}
                      </p>
                      <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {post.school} · {post.level} · {post.time}
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isPostAuthor && !isPendingPost && (
                      <button
                        type="button"
                        onClick={() =>
                          void startOrOpenDm({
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

                {isEditingThis ? (
                  <div className="mt-2.5 space-y-2">
                    <textarea
                      rows={3}
                      value={editingPostText}
                      onChange={(e) => setEditingPostText(e.target.value)}
                      className="w-full resize-none rounded-xl border border-[var(--accent-violet)] bg-[var(--bg-surface-sub)] p-2.5 text-sm text-[var(--text-primary)] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPostId(null);
                          setEditingPostText('');
                          setPostActionError('');
                        }}
                        className="rounded-full px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingPostEdit || !editingPostText.trim()}
                        onClick={() => void handleSavePostEdit(post.id)}
                        className="jotta-btn-cyan inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-xs font-bold disabled:opacity-50"
                      >
                        {savingPostEdit ? <LoaderCircle className="h-3 w-3 animate-spin" /> : 'Save'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2.5 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                    {post.text}
                  </p>
                )}

                {post.imageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isPendingPost && post.imageUrl) setLightboxUrl(post.imageUrl);
                    }}
                    className={`mt-2.5 block w-full overflow-hidden rounded-xl border border-[var(--border-hairline)] ${
                      isPendingPost ? 'cursor-default' : ''
                    }`}
                  >
                    <img
                      src={post.imageUrl}
                      alt={`Campus photo by @${post.nickname}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="max-h-64 w-full object-cover"
                    />
                  </button>
                )}

                <div className="mt-3 flex items-center gap-4 border-t border-[var(--border-hairline)] pt-2 text-xs">
                  <button
                    type="button"
                    disabled={isPendingPost}
                    onClick={() => onLike(post.id)}
                    className={`inline-flex min-h-[36px] items-center gap-1 font-semibold tabular-nums disabled:opacity-50 ${
                      post.hasLiked ? 'text-[var(--accent-cyan)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${post.hasLiked ? 'fill-current' : ''}`} />
                    {post.likes}
                  </button>
                  <button
                    type="button"
                    disabled={isPendingPost}
                    onClick={() => onOpenReply(post.id)}
                    className="inline-flex min-h-[36px] items-center gap-1 font-semibold tabular-nums text-[var(--text-secondary)] disabled:opacity-50"
                  >
                    <MessageCircle className="h-4 w-4" />
                    {post.replyCount ?? post.replies.length}
                  </button>
                  <button
                    type="button"
                    disabled={isPendingPost}
                    onClick={() => onShare(post.id, `@${post.nickname}: ${post.text}`)}
                    className="inline-flex min-h-[36px] items-center gap-1 text-[var(--text-secondary)] disabled:opacity-50"
                  >
                    {copiedMessageId === post.id ? (
                      <Check className="h-4 w-4 text-[var(--accent-cyan)]" />
                    ) : (
                      <Share2 className="h-4 w-4" />
                    )}
                  </button>
                  {!isPendingPost && (
                    <div className="ml-auto flex items-center gap-1">
                      {isPostAuthor && !isEditingThis && (
                        <button
                          type="button"
                          aria-label="Edit post"
                          onClick={() => {
                            setConfirmDeletePostId(null);
                            setPostActionError('');
                            setEditingPostId(post.id);
                            setEditingPostText(post.text);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--accent-cyan)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDeletePost && (
                        confirmDeletePostId === post.id ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-1 text-[10.5px] font-bold">
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(post.id)}
                              className="text-rose-500"
                            >
                              Delete?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePostId(null)}
                              className="text-[var(--text-muted)]"
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            aria-label="Delete post"
                            onClick={() => setConfirmDeletePostId(post.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )
                      )}
                      {!isPostAuthor && (
                        <button
                          type="button"
                          onClick={() => void onReport(post.id)}
                          aria-label="Report post"
                          className="flex h-8 w-8 items-center justify-center text-[var(--text-muted)]"
                        >
                          <Flag className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
              );
            })}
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
            <img
              src={lightboxUrl}
              alt="Expanded campus photo"
              decoding="async"
              className="max-h-full max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Start a DM / Create Study Room Sheet */}
      {findPeopleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Start a DM or create study room"
          onClick={() => setFindPeopleOpen(false)}
        >
          <div
            className="jotta-slide-up flex max-h-[82vh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3.5">
              <div>
                <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
                  {sheetMode === 'dm' ? 'Start a DM' : 'Create Study Room'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {sheetMode === 'dm'
                    ? 'Message any registered Jotta student directly.'
                    : 'Open a shared room for your course or study squad.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFindPeopleOpen(false)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--border-hairline)] p-3">
              <button
                type="button"
                onClick={() => {
                  setSheetMode('dm');
                  setPeopleError('');
                }}
                className={`min-h-[36px] rounded-xl text-xs font-bold ${
                  sheetMode === 'dm'
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                }`}
              >
                Direct Message
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetMode('group');
                  setPeopleError('');
                }}
                className={`inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl text-xs font-bold ${
                  sheetMode === 'group'
                    ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                    : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Study Room
              </button>
            </div>

            {sheetMode === 'group' ? (
              <form onSubmit={(e) => void handleCreateGroup(e)} className="space-y-3 p-4">
                <input
                  type="text"
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="Room name (e.g. CSC 301 Exam Prep)"
                  maxLength={64}
                  className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <input
                  type="text"
                  value={groupCourseCode}
                  onChange={(e) => setGroupCourseCode(e.target.value)}
                  placeholder="Course code (optional, e.g. CSC 301)"
                  maxLength={20}
                  className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  placeholder="Short description / pinned goal (optional)"
                  maxLength={160}
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                {peopleError && (
                  <p role="alert" className="text-xs font-semibold text-rose-500">
                    {peopleError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={startingDm}
                  className="jotta-btn-cyan flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl font-heading text-xs font-extrabold disabled:opacity-55"
                >
                  {startingDm ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Create Study Room
                </button>
              </form>
            ) : (
              <>
                <div className="space-y-2.5 border-b border-[var(--border-hairline)] p-3.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="search"
                      value={peopleQuery}
                      onChange={(e) => setPeopleQuery(e.target.value)}
                      placeholder="Type a @nickname or department…"
                      className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'dept', label: 'My Dept' },
                        { id: 'school', label: 'My School' },
                        { id: 'other', label: 'Other Schools' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setPeopleScope(tab.id);
                          setPeopleError('');
                        }}
                        className={`min-h-[34px] rounded-xl text-[11.5px] font-bold transition-colors ${
                          peopleScope === tab.id
                            ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)] border border-[var(--accent-cyan)]/45'
                            : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)] border border-transparent'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {currentUser && dmQuota && (
                    <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-[var(--bg-surface-sub)] px-3 py-2 text-[10.5px] font-semibold text-[var(--text-secondary)]">
                      <span>
                        Dept: <strong className="text-[var(--accent-cyan)]">Unlimited</strong>
                      </span>
                      <span className="tabular-nums">
                        School:{' '}
                        <strong className="text-[var(--text-primary)]">
                          {dmQuota.sameSchoolRemaining}/{dmQuota.sameSchoolLimit}
                        </strong>
                      </span>
                      <span className="tabular-nums">
                        Inter-school:{' '}
                        <strong className="text-[var(--text-primary)]">
                          {dmQuota.interSchoolRemaining}/{dmQuota.interSchoolLimit}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto p-4">
                  {peopleError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-500"
                    >
                      {peopleError}
                    </p>
                  )}

                  {currentUser && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        {peopleScope === 'dept'
                          ? 'In Your Department'
                          : peopleScope === 'school'
                            ? 'Same School · Other Depts'
                            : 'Other Universities'}
                      </p>
                      {peopleLoading ? (
                        <div className="flex items-center gap-2 py-3 text-xs text-[var(--text-secondary)]">
                          <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
                          Loading students…
                        </div>
                      ) : peopleResults.length === 0 ? (
                        <div className="space-y-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-center">
                          <p className="text-xs text-[var(--text-muted)]">
                            {peopleScope === 'dept'
                              ? 'No other students in your department yet.'
                              : 'No matching students found here yet.'}
                          </p>
                          {peopleScope === 'dept' && (
                            <button
                              type="button"
                              onClick={() => setPeopleScope('school')}
                              className="text-xs font-bold text-[var(--accent-cyan)] hover:underline"
                            >
                              Browse My School instead
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {peopleResults.map((person) => (
                            <div
                              key={person.id}
                              className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="relative h-9 w-9 shrink-0">
                                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[var(--accent-cyan-tint)] font-heading text-xs font-bold text-[var(--accent-cyan)]">
                                    {person.avatarUrl ? (
                                      <img
                                        src={person.avatarUrl}
                                        alt={`@${person.nickname}`}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      person.nickname.slice(0, 2).toUpperCase()
                                    )}
                                  </span>
                                  {person.online && (
                                    <span
                                      aria-label="Active now"
                                      className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-surface-sub)] bg-[var(--accent-positive)]"
                                    />
                                  )}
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
                                disabled={startingDm}
                                onClick={() =>
                                  void startOrOpenDm({
                                    userId: person.userId,
                                    nickname: person.nickname,
                                    school: person.schoolShort,
                                    level: person.level,
                                    department: person.department,
                                  })
                                }
                                className="jotta-btn-cyan shrink-0 rounded-full px-3 py-1.5 text-[11px] font-extrabold disabled:opacity-55"
                              >
                                Message
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {recentPosters.length > 0 && peopleScope !== 'dept' && (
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
                              disabled={startingDm}
                              onClick={() => void startOrOpenDm(person)}
                              className="shrink-0 rounded-full border border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-cyan)] disabled:opacity-55"
                            >
                              Message
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
