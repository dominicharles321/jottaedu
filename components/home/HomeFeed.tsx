'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  Image as ImageIcon,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Repeat2,
  Send,
  X,
  Zap,
} from 'lucide-react';
import type {
  BlitzCard,
  CampusUpdateRecord,
  ChatMessage,
  CommunityPreview,
  Course,
  CurrentUser,
  PollData,
  School,
  TabView,
} from '@/components/shell/types';
import { getYardTagLabel } from '@/lib/yardMedia';
import { compressYardImage } from '@/components/yard/imageUtils';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import type { StudentProfileTarget } from '@/components/profile/StudentProfileModal';

export interface ComposerSubmitOptions {
  postMode: 'post' | 'question' | 'poll';
  pollOptions?: string[];
  imageFile?: File | null;
}

interface HomeFeedProps {
  isDarkMode: boolean;
  feedTab: 'foryou' | 'updates' | 'yard';
  yardFilter: 'all' | 'myschool' | 'hot';
  selectedSchool: School;
  level: '100' | '200' | '300' | '400';
  currentUser: CurrentUser | null;
  bootstrapLoading: boolean;
  isRefreshing: boolean;
  chatInput: string;
  chatWarning: string;
  chatSubmitting: boolean;
  freeMsgsLeft: number;
  poll: PollData;
  pollChoice: number | null;
  pollSubmitting: boolean;
  pollWarning: string;
  blitzCards?: BlitzCard[];
  blitzCompleted: boolean;
  shieldPercent: number;
  streakDays: number;
  userPoints: number;
  foundingSeatsLeft: number;
  searchQuery: string;
  homeQuickCourses: Course[];
  campusUpdates: CampusUpdateRecord[];
  updatesDbReady: boolean;
  communityPreviews: CommunityPreview[];
  homeYardFeed: ChatMessage[];
  sortedSchools: School[];
  poppedLikeId: string | null;
  copiedMessageId: string | null;
  cgpaLabel?: string;
  onFeedTabChange: (tab: 'foryou' | 'updates' | 'yard') => void;
  onYardFilterChange: (filter: 'all' | 'myschool' | 'hot') => void;
  onLevelChange: (level: '100' | '200' | '300' | '400') => void;
  onRefresh: () => void;
  onChatInputChange: (value: string) => void;
  onSendChat: (event: React.FormEvent, options?: ComposerSubmitOptions) => Promise<boolean> | void;
  onOpenCgpa: () => void;
  onOpenCoach: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  onVotePoll: (index: number) => void;
  onVotePostPoll: (messageId: string, optionIndex: number) => void;
  onToggleMessageLike: (messageId: string) => void;
  onToggleRepost: (messageId: string) => void;
  onOpenReply: (messageId: string) => void;
  onShareText: (id: string, text: string) => void;
  onEngageUpdate: (updateId: string, action: 'like' | 'bookmark') => void;
  onReportMessage: (messageId: string) => Promise<void>;
  onSearchChange: (value: string) => void;
  onGoToTab: (tab: TabView) => void;
  onMessageAuthor?: (author: { nickname: string; school: string; level: string }) => void;
  onViewProfile?: (target: StudentProfileTarget) => void;
}

function formatUpdateTime(value: string): string {
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return 'now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function getTagStyle(
  msg: ChatMessage
): { text: string; tone: 'cyan' | 'violet' | 'positive' } {
  if (msg.tag) {
    const label = getYardTagLabel(msg.tag);
    if (label) {
      if (msg.tag === 'notes') return { text: label, tone: 'positive' };
      if (msg.tag === 'campus' || msg.tag === 'poll') return { text: label, tone: 'violet' };
      return { text: label, tone: 'cyan' };
    }
  }
  const lower = msg.text.toLowerCase();
  if (lower.includes('campus war') || lower.includes('pts') || lower.includes('xp')) {
    return { text: 'Campus Wars', tone: 'cyan' };
  }
  if (lower.includes('exam') || lower.includes('timetable') || lower.includes('test')) {
    return { text: 'Exam Notice', tone: 'positive' };
  }
  return { text: `${msg.school} · ${msg.level}`, tone: 'violet' };
}

function tagClasses(tone: 'cyan' | 'violet' | 'positive'): string {
  if (tone === 'positive') {
    return 'border-[var(--accent-positive)] bg-[var(--accent-positive-tint)] text-[var(--accent-positive)]';
  }
  if (tone === 'violet') {
    return 'border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]';
  }
  return 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]';
}

export function HomeFeed({
  feedTab,
  yardFilter,
  selectedSchool,
  currentUser,
  bootstrapLoading,
  isRefreshing,
  chatInput,
  chatWarning,
  chatSubmitting,
  freeMsgsLeft,
  poll,
  pollChoice,
  pollSubmitting,
  pollWarning,
  blitzCards = [],
  blitzCompleted,
  homeQuickCourses,
  campusUpdates,
  homeYardFeed,
  sortedSchools,
  cgpaLabel = '4.62',
  onFeedTabChange,
  onYardFilterChange,
  onRefresh,
  onChatInputChange,
  onSendChat,
  onOpenCgpa,
  onOpenCoach,
  onOpenProfile,
  onOpenNotifications,
  onVotePoll,
  onVotePostPoll,
  onToggleMessageLike,
  onToggleRepost,
  onOpenReply,
  onEngageUpdate,
  onGoToTab,
  onMessageAuthor,
  onViewProfile,
}: HomeFeedProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'post' | 'question' | 'poll'>('post');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [feedMenuOpen, setFeedMenuOpen] = useState(false);
  const [inlineFactPick, setInlineFactPick] = useState<boolean | null>(null);
  const feedMenuRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    if (!feedMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (feedMenuRef.current && !feedMenuRef.current.contains(event.target as Node)) {
        setFeedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [feedMenuOpen]);

  const clearPendingImage = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImagePreviewUrl(null);
    setPendingImageFile(null);
    setPhotoError('');
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handleSelectComposerPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoError('');
    setCompressingPhoto(true);
    try {
      const compressed = await compressYardImage(file);
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      setPendingImageFile(compressed.file);
      setImagePreviewUrl(URL.createObjectURL(compressed.file));
      if (composerMode === 'poll') setComposerMode('post');
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not prepare that image.');
    } finally {
      setCompressingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const schoolUpdates = campusUpdates.filter(
    (item) => item.schoolShort === selectedSchool.short || item.schoolShort === 'ALL'
  );
  const sampleCard = blitzCards[0];
  const pollTotalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
  const secondSchool =
    sortedSchools.find((s) => s.short !== selectedSchool.short) ?? selectedSchool;
  const userShortName = currentUser?.profile?.nickname ?? 'You';
  const userInitials = (currentUser?.profile?.nickname ?? 'Me').slice(0, 2);
  const totalTopicsCount = homeQuickCourses.reduce((sum, c) => sum + c.topicCount, 0);
  const pqCountLabel = `${totalTopicsCount} ${totalTopicsCount === 1 ? 'Note' : 'Notes'}`;
  const mySchoolPostCount = homeYardFeed.filter(
    (msg) => msg.school === selectedSchool.short
  ).length;
  const secondSchoolPostCount = homeYardFeed.filter(
    (msg) => msg.school === secondSchool.short
  ).length;

  const currentFeedLabel =
    feedTab === 'updates'
      ? 'School Updates'
      : feedTab === 'yard'
        ? 'Yard Gist'
        : yardFilter === 'myschool'
          ? `${selectedSchool.short} Only`
          : yardFilter === 'hot'
            ? 'Trending Now'
            : 'For You';

  const handleComposerSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanedPollOptions =
      composerMode === 'poll'
        ? Array.from(new Set(pollOptions.map((opt) => opt.trim()).filter(Boolean)))
        : undefined;
    const ok = await onSendChat(event, {
      postMode: composerMode,
      pollOptions: cleanedPollOptions,
      imageFile: composerMode === 'poll' ? null : pendingImageFile,
    });
    if (ok !== false) {
      setComposerOpen(false);
      setComposerMode('post');
      setPollOptions(['', '']);
      clearPendingImage();
    }
  };

  const renderMessageRow = (msg: ChatMessage, idx: number, total: number) => {
    const tag = getTagStyle(msg);
    const isReposted = Boolean(msg.hasReposted);
    const replyCount = msg.replyCount ?? msg.replies.length;
    const repostCount = typeof msg.reposts === 'number' ? msg.reposts : 0;
    const initials = msg.nickname.slice(0, 2);
    const displayName = msg.nickname.replace(/_/g, ' ');
    const isLast = idx === total - 1;

    const isPending = Boolean(msg.pending);
    const openAuthorProfile = () => {
      if (isPending || !onViewProfile) return;
      onViewProfile({
        userId: msg.authorUserId ?? null,
        nickname: msg.nickname,
        school: msg.school,
        level: msg.level,
        avatarUrl: msg.avatarUrl ?? null,
        isFounding: msg.isFounding,
      });
    };

    return (
      <article
        key={msg.id}
        className="jotta-feed-item flex gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-4"
      >
        {/* Left Avatar + Vertical Thread Line */}
        <div className="flex w-[44px] shrink-0 flex-col items-center">
          <button
            type="button"
            disabled={isPending || !onViewProfile}
            onClick={openAuthorProfile}
            aria-label={`View @${msg.nickname}'s profile`}
            className={`rounded-full transition-transform active:scale-95 ${
              isPending || !onViewProfile ? 'cursor-default' : 'cursor-pointer'
            }`}
          >
            <AvatarCircle
              src={msg.avatarUrl}
              name={msg.nickname}
              className="jotta-ring-cyan h-[44px] w-[44px] border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] font-heading text-[14px] font-bold text-[var(--text-primary)]"
            />
          </button>
          {!isLast && (
            <span
              aria-hidden="true"
              className="mt-2 w-[1.5px] flex-1 rounded-full bg-[var(--border-hairline)]"
            />
          )}
        </div>

        {/* Right Post Body */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <button
              type="button"
              disabled={isPending || !onViewProfile}
              onClick={openAuthorProfile}
              className={`truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)] ${
                isPending || !onViewProfile ? 'cursor-default' : 'hover:underline'
              }`}
            >
              {displayName}
            </button>
            {msg.isFounding && (
              <BadgeCheck
                className="h-4 w-4 shrink-0 fill-[var(--accent-cyan)] text-[var(--bg-surface)]"
                strokeWidth={2}
                aria-label="Verified student"
              />
            )}
            <span className="truncate text-[12.5px] tabular-nums text-[var(--text-secondary)]">
              @{msg.nickname.toLowerCase()} · {msg.time}
            </span>
          </div>

          {/* Inline Tag Pill */}
          <div className="mt-1.5">
            <span
              className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11px] font-bold leading-none ${tagClasses(
                tag.tone
              )}`}
            >
              {tag.text}
            </span>
          </div>

          {/* Post Text */}
          <p className="mt-2.5 whitespace-pre-wrap break-words text-[14.5px] leading-[1.48] text-[var(--text-primary)]">
            {msg.text}
          </p>

          {/* Optional Image */}
          {msg.imageUrl && (
            <button
              type="button"
              onClick={() => {
                if (!isPending) onGoToTab('yard');
              }}
              className={`mt-3 block w-full overflow-hidden rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] ${
                isPending ? 'cursor-default' : ''
              }`}
            >
              <img
                src={msg.imageUrl}
                alt={`Shared by @${msg.nickname}`}
                referrerPolicy="no-referrer"
                className="max-h-64 w-full object-cover"
                loading="lazy"
                decoding="async"
              />
            </button>
          )}

          {/* Optional User-Created Interactive Poll */}
          {msg.poll && msg.poll.options.length >= 2 && (
            <div className="mt-3 rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <div className="space-y-2">
                {msg.poll.options.map((opt, optIdx) => {
                  const total = msg.poll!.totalVotes || 1;
                  const pct = Math.round((opt.votes / total) * 100);
                  const picked = msg.poll!.userVote === optIdx;
                  const hasVoted = msg.poll!.userVote !== null;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={isPending}
                      onClick={() => onVotePostPoll(msg.id, optIdx)}
                      aria-pressed={picked}
                      className={`relative min-h-[42px] w-full overflow-hidden rounded-full border px-3.5 py-2 text-left font-heading text-[13px] font-semibold transition-colors disabled:opacity-60 ${
                        picked
                          ? 'border-[var(--accent-violet)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      {hasVoted && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 origin-left bg-[var(--accent-violet-tint)] transition-transform duration-300 ease-out"
                          style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }}
                        />
                      )}
                      <span className="relative flex items-center justify-between gap-2">
                        <span className="truncate">{opt.label}</span>
                        {hasVoted && (
                          <span className="shrink-0 text-[12px] font-bold tabular-nums text-[var(--accent-violet)]">
                            {pct}%
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 px-1 text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                {msg.poll.totalVotes} {msg.poll.totalVotes === 1 ? 'vote' : 'votes'}
              </p>
            </div>
          )}

          {/* Action Pill Footer */}
          <div className="mt-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => onToggleMessageLike(msg.id)}
                aria-pressed={msg.hasLiked}
                aria-label={`Upvote post (${msg.likes})`}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 font-heading text-[12.5px] font-bold tabular-nums transition-colors disabled:opacity-50 ${
                  msg.hasLiked
                    ? 'jotta-pill-cyan-glow bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Zap
                  className={`h-[14px] w-[14px] ${msg.hasLiked ? 'fill-current' : ''}`}
                  strokeWidth={2.2}
                />
                <span>{msg.likes}</span>
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={() => onToggleRepost(msg.id)}
                aria-pressed={isReposted}
                aria-label={`Repost (${repostCount})`}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 font-heading text-[12.5px] font-bold tabular-nums transition-colors disabled:opacity-50 ${
                  isReposted
                    ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Repeat2 className="h-[15px] w-[15px]" strokeWidth={2.2} />
                <span>{repostCount}</span>
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={() => onOpenReply(msg.id)}
                aria-label={`Reply (${replyCount})`}
                className="jotta-reply-pill inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 font-heading text-[12.5px] font-semibold tabular-nums transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <MessageCircle className="h-[14px] w-[14px]" strokeWidth={2} />
                <span>{replyCount}</span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {onMessageAuthor &&
                !isPending &&
                !(
                  currentUser?.profile?.nickname &&
                  currentUser.profile.nickname.toLowerCase() === msg.nickname.toLowerCase()
                ) && (
                  <button
                    type="button"
                    onClick={() =>
                      onMessageAuthor({
                        nickname: msg.nickname,
                        school: msg.school,
                        level: msg.level,
                      })
                    }
                    aria-label={`Message @${msg.nickname} in The Yard`}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] px-2.5 text-[11px] font-bold text-[var(--accent-cyan)] transition-opacity hover:opacity-90"
                  >
                    <MessageSquarePlus className="h-3 w-3" strokeWidth={2.2} />
                    DM
                  </button>
                )}
              <button
                type="button"
                onClick={() => onYardFilterChange(yardFilter === 'myschool' ? 'all' : 'myschool')}
                className="inline-flex h-7 shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-cyan)]/50"
              >
                {msg.school}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  const renderUpdateRow = (update: CampusUpdateRecord) => (
    <article
      key={`update-${update.id}`}
      className="jotta-feed-item flex gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-4"
    >
      <div className="flex w-[44px] shrink-0 flex-col items-center">
        <div className="jotta-ring-cyan flex h-[44px] w-[44px] items-center justify-center rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
          {update.source.slice(0, 2)}
        </div>
        <span
          aria-hidden="true"
          className="mt-2 w-[1.5px] flex-1 rounded-full bg-[var(--border-hairline)]"
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
            {update.source}
          </span>
          <BadgeCheck
            className="h-4 w-4 shrink-0 fill-[var(--accent-cyan)] text-[var(--bg-surface)]"
            strokeWidth={2}
            aria-label="Verified campus office"
          />
          <span className="truncate text-[12.5px] tabular-nums text-[var(--text-secondary)]">
            @{update.schoolShort.toLowerCase()} · {formatUpdateTime(update.createdAt)}
          </span>
        </div>

        <div className="mt-1.5">
          <span className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11px] font-bold leading-none ${tagClasses('positive')}`}>
            {update.category === 'EXAM' ? 'Exam Timetable' : update.category === 'DEADLINE' ? 'Deadline Alert' : 'Campus Notice'}
          </span>
        </div>

        <h3 className="mt-2 font-heading text-[14.5px] font-bold leading-snug text-[var(--text-primary)]">
          {update.title}
        </h3>
        <p className="mt-1 text-[14px] leading-[1.48] text-[var(--text-secondary)]">
          {update.summary}
        </p>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEngageUpdate(update.id, 'like')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold tabular-nums transition-colors ${
                update.hasLiked
                  ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]'
              }`}
            >
              <Zap className={`h-[14px] w-[14px] ${update.hasLiked ? 'fill-current' : ''}`} strokeWidth={2.2} />
              <span>{update.likes}</span>
            </button>

            <button
              type="button"
              onClick={() => onEngageUpdate(update.id, 'bookmark')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-colors ${
                update.hasBookmarked
                  ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                  : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
              }`}
            >
              <span>{update.hasBookmarked ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          <span className="inline-flex h-7 shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            {update.schoolShort}
          </span>
        </div>
      </div>
    </article>
  );

  const renderFactOrCapRow = () => {
    if (!sampleCard) return null;
    return (
      <article
        key="fact-or-cap-drop"
        className="flex gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-4"
      >
        <div className="flex w-[44px] shrink-0 flex-col items-center">
          <div className="jotta-ring-cyan flex h-[44px] w-[44px] items-center justify-center rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
            Jo
          </div>
          <span
            aria-hidden="true"
            className="mt-2 w-[1.5px] flex-1 rounded-full bg-[var(--border-hairline)]"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <span className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
              Jotta Fact/Cap Desk
            </span>
            <BadgeCheck
              className="h-4 w-4 shrink-0 fill-[var(--accent-cyan)] text-[var(--bg-surface)]"
              strokeWidth={2}
            />
            <span className="shrink-0 whitespace-nowrap text-[12px] text-[var(--text-secondary)]">
              {blitzCards.length > 0 ? `${blitzCards.length} today` : 'Daily'}
            </span>
          </div>

          <div className="mt-1.5">
            <span className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11px] font-bold leading-none ${tagClasses('violet')}`}>
              Fact or Cap Drop
            </span>
          </div>

          <p className="mt-2.5 text-[14.5px] leading-[1.45] text-[var(--text-primary)]">
            Rumor in the hostel group chats tonight — drop your call before the timer locks:
          </p>

          {/* Embedded Fact or Cap Arena Card */}
          <div className="mt-3 rounded-[16px] border border-[var(--accent-violet)]/45 bg-[var(--bg-canvas)] p-3.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-heading font-bold text-[var(--accent-violet)]">
                Fact or Cap Arena
              </span>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {blitzCompleted ? 'Completed' : sampleCard.tag.split('•')[0].trim()}
              </span>
            </div>

            <p className="mt-2.5 text-[14px] font-medium leading-[1.45] text-[var(--text-primary)]">
              &ldquo;{sampleCard.statement}&rdquo;
            </p>

            {inlineFactPick === null ? (
              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setInlineFactPick(true)}
                  className="min-h-[42px] rounded-full border border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] font-heading text-[13px] font-bold text-[var(--accent-cyan)] transition-transform active:scale-[0.98]"
                >
                  Fact
                </button>
                <button
                  type="button"
                  onClick={() => setInlineFactPick(false)}
                  className="min-h-[42px] rounded-full border border-[var(--accent-violet)] bg-[var(--accent-violet-tint)] font-heading text-[13px] font-bold text-[var(--accent-violet)] transition-transform active:scale-[0.98]"
                >
                  Cap
                </button>
              </div>
            ) : (
              <div className="mt-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-[12.5px] font-bold text-[var(--accent-cyan)]">
                  {inlineFactPick === sampleCard.isFact
                    ? 'Sharp call!'
                    : `It is ${sampleCard.isFact ? 'FACT' : 'CAP'}`}
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                  {inlineFactPick === sampleCard.isFact ? sampleCard.rightMsg : sampleCard.wrongMsg}
                </p>
                <button
                  type="button"
                  onClick={() => onGoToTab('blitz')}
                  className="mt-2.5 inline-flex min-h-[36px] items-center rounded-full border border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan-tint)] px-3 text-[12px] font-bold text-[var(--accent-cyan)]"
                >
                  Open Full Showdown →
                </button>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onGoToTab('blitz')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--accent-violet-tint)] px-3.5 font-heading text-[12.5px] font-bold text-[var(--accent-violet)] transition-opacity hover:opacity-90"
            >
              <Zap className="h-[14px] w-[14px]" strokeWidth={2.2} />
              <span>Play full daily set</span>
            </button>
            <span className="inline-flex h-7 shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              All Campuses
            </span>
          </div>
        </div>
      </article>
    );
  };

  const renderPollRow = () => (
    <article
      key="yard-poll-card"
      className="flex gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-4"
    >
      <div className="flex w-[44px] shrink-0 flex-col items-center">
        <div className="jotta-ring-cyan flex h-[44px] w-[44px] items-center justify-center rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface-sub)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
          To
        </div>
        <span
          aria-hidden="true"
          className="mt-2 w-[1.5px] flex-1 rounded-full bg-[var(--border-hairline)]"
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span className="truncate font-heading text-[14.5px] font-bold text-[var(--text-primary)]">
            Campus Pulse Poll
          </span>
          <span className="truncate text-[12.5px] text-[var(--text-secondary)]">
            @{selectedSchool.short.toLowerCase()} · Today
          </span>
        </div>

        <div className="mt-1.5">
          <span className={`inline-flex h-6 items-center rounded-full border px-2.5 text-[11px] font-bold leading-none ${tagClasses('violet')}`}>
            Yard Poll
          </span>
        </div>

        <p className="mt-2.5 text-[14.5px] leading-[1.45] text-[var(--text-primary)]">
          Quick temperature check before the weekend lock-in:
        </p>

        {/* Embedded Poll Box */}
        <div className="mt-3 rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-heading text-[13.5px] font-bold leading-snug text-[var(--text-primary)]">
              {poll.question}
            </p>
            <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)]">
              {pollTotalVotes.toLocaleString()} votes
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {poll.options.map((opt, idx) => {
              const total = pollTotalVotes || 1;
              const pct = Math.round((opt.votes / total) * 100);
              const picked = pollChoice === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onVotePoll(idx)}
                  disabled={pollSubmitting}
                  aria-pressed={picked}
                  className={`relative min-h-[44px] w-full overflow-hidden rounded-full border px-4 py-2 text-left font-heading text-[13px] font-semibold transition-colors ${
                    picked
                      ? 'border-[var(--accent-cyan)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-cyan)]/50'
                  }`}
                >
                  {pollChoice !== null && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 origin-left bg-[var(--accent-cyan-tint)] transition-transform duration-300 ease-out"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }}
                    />
                  )}
                  <span className="relative flex items-center justify-between gap-2">
                    <span className="truncate">{opt.label}</span>
                    {pollChoice !== null && (
                      <span className="shrink-0 font-bold tabular-nums text-[var(--accent-cyan)]">
                        {pct}%
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {pollWarning && (
            <p role="status" className="mt-2 text-xs font-semibold text-[var(--accent-violet)]">
              {pollWarning}
            </p>
          )}
        </div>
      </div>
    </article>
  );

  // Build ordered interleaved stream matching the screenshots
  const firstPost = homeYardFeed[0] ?? null;
  const remainingPosts = homeYardFeed.slice(1);
  const firstUpdate = schoolUpdates[0] ?? null;
  const remainingUpdates = schoolUpdates.slice(1);

  return (
    <div className="-mx-3 pb-6">
      {/* 1. Horizontal Campus Rooms & Shortcuts Strip (Real counts only) */}
      <section
        aria-label="Campus shortcuts"
        className="no-scrollbar flex items-start gap-3 overflow-x-auto px-3.5 pb-2 pt-3"
      >
        <button
          type="button"
          onClick={() => onGoToTab('yard')}
          className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"
        >
          <span className="jotta-ring-cyan relative flex h-[56px] w-[56px] items-center justify-center rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
            {selectedSchool.short.slice(0, 2)}
            {mySchoolPostCount > 0 && (
              <span className="absolute -bottom-1.5 whitespace-nowrap rounded-full bg-[var(--accent-cyan)] px-2 py-0.5 font-heading text-[9.5px] font-extrabold leading-none tabular-nums text-[var(--accent-cyan-fg)]">
                {mySchoolPostCount}
              </span>
            )}
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium text-[var(--text-secondary)]">
            {selectedSchool.short} Yard
          </span>
        </button>

        <button
          type="button"
          onClick={() => (onOpenProfile ? onOpenProfile() : onGoToTab('home'))}
          className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"
        >
          <AvatarCircle
            src={currentUser?.profile?.avatarUrl ?? null}
            name={userInitials}
            className="jotta-ring-cyan h-[56px] w-[56px] border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface)] font-heading text-[14px] font-bold text-[var(--text-primary)]"
          />
          <span className="w-full truncate text-center text-[11px] font-medium text-[var(--text-secondary)]">
            {userShortName}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('yard')}
          className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"
        >
          <span className="jotta-ring-violet relative flex h-[56px] w-[56px] items-center justify-center rounded-full border-2 border-[var(--accent-violet)] bg-[var(--bg-surface)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
            {secondSchool.short.slice(0, 2)}
            {secondSchoolPostCount > 0 && (
              <span className="absolute -bottom-1.5 rounded-full bg-[var(--accent-violet)] px-2 py-0.5 font-heading text-[9.5px] font-extrabold leading-none tabular-nums text-[var(--accent-violet-fg)]">
                {secondSchoolPostCount}
              </span>
            )}
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium text-[var(--text-secondary)]">
            {secondSchool.short} Yard
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (onOpenNotifications) onOpenNotifications();
            else onFeedTabChange('updates');
          }}
          className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"
        >
          <span className="jotta-ring-cyan relative flex h-[56px] w-[56px] items-center justify-center rounded-full border-2 border-[var(--accent-cyan)] bg-[var(--bg-surface)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
            SU
            {schoolUpdates.length > 0 && (
              <span className="absolute -bottom-1.5 whitespace-nowrap rounded-full bg-[var(--accent-positive)] px-2 py-0.5 font-heading text-[9.5px] font-extrabold leading-none tabular-nums text-white">
                {schoolUpdates.length} new
              </span>
            )}
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium text-[var(--text-secondary)]">
            Notices
          </span>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('blitz')}
          className="flex w-[64px] shrink-0 flex-col items-center gap-1.5"
        >
          <span className="jotta-ring-violet relative flex h-[56px] w-[56px] items-center justify-center rounded-full border-2 border-[var(--accent-violet)] bg-[var(--bg-surface)] font-heading text-[14px] font-bold text-[var(--text-primary)]">
            FC
            {blitzCards.length > 0 && (
              <span className="absolute -bottom-1.5 rounded-full bg-[var(--accent-violet)] px-2 py-0.5 font-heading text-[9.5px] font-extrabold leading-none tabular-nums text-[var(--accent-violet-fg)]">
                {blitzCards.length}
              </span>
            )}
          </span>
          <span className="w-full truncate text-center text-[11px] font-medium text-[var(--text-secondary)]">
            Fact/Cap
          </span>
        </button>
      </section>

      {/* 2. Horizontal Quick-Action Pill Strip */}
      <section
        aria-label="Academic shortcuts"
        className="no-scrollbar flex items-center gap-2 overflow-x-auto px-3.5 pb-3 pt-1"
      >
        <button
          type="button"
          onClick={onOpenCoach}
          className="jotta-btn-cyan inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent-cyan)] px-4 text-[13px] font-extrabold text-[var(--accent-cyan-fg)] shadow-sm transition-transform active:scale-95"
        >
          <Camera className="h-4 w-4 shrink-0" strokeWidth={2.4} />
          <span className="whitespace-nowrap">Snap Question</span>
        </button>

        <button
          type="button"
          onClick={() => onGoToTab('courses')}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[12.5px] font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.2} />
          <span className="whitespace-nowrap">Courses</span>
          <span className="tabular-nums text-[var(--text-secondary)]">{pqCountLabel}</span>
        </button>

        <button
          type="button"
          onClick={onOpenCgpa}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[12.5px] font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
        >
          <Calculator className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={2.2} />
          <span className="whitespace-nowrap">GPA Sim</span>
          <span className="tabular-nums text-[var(--text-secondary)]">{cgpaLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => onFeedTabChange('updates')}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[12.5px] font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
        >
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-[var(--accent-positive)]" strokeWidth={2.2} />
          <span className="whitespace-nowrap">Notices</span>
          {schoolUpdates.length > 0 && (
            <span className="tabular-nums text-[var(--text-secondary)]">{schoolUpdates.length}</span>
          )}
        </button>
      </section>

      {/* 3. Sticky "For You ▾" Dropdown Selector Bar */}
      <div
        ref={feedMenuRef}
        className="sticky top-[94px] z-20 border-y border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setFeedMenuOpen((open) => !open)}
            aria-expanded={feedMenuOpen}
            aria-haspopup="menu"
            className="flex min-h-[44px] w-full items-center justify-between rounded-[14px] border-[1.5px] px-4 text-left font-heading text-[14.5px] font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--dropdown-bar-bg)',
              color: 'var(--dropdown-bar-fg)',
              borderColor: 'var(--dropdown-bar-border)',
            }}
          >
            <span>{currentFeedLabel}</span>
            <ChevronDown
              className={`h-4 w-4 opacity-80 transition-transform duration-150 ${
                feedMenuOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={2.4}
            />
          </button>

          {feedMenuOpen && (
            <div
              role="menu"
              className="jotta-dropdown-in absolute inset-x-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 jotta-sheen-surface"
            >
              {[
                {
                  label: 'For You',
                  active: feedTab === 'foryou' && yardFilter === 'all',
                  action: () => {
                    onFeedTabChange('foryou');
                    onYardFilterChange('all');
                  },
                },
                {
                  label: 'School Updates',
                  active: feedTab === 'updates',
                  action: () => onFeedTabChange('updates'),
                },
                {
                  label: 'Yard Gist',
                  active: feedTab === 'yard' && yardFilter === 'all',
                  action: () => {
                    onFeedTabChange('yard');
                    onYardFilterChange('all');
                  },
                },
                {
                  label: `${selectedSchool.short} Only`,
                  active: feedTab !== 'updates' && yardFilter === 'myschool',
                  action: () => {
                    onFeedTabChange('foryou');
                    onYardFilterChange('myschool');
                  },
                },
                {
                  label: 'Trending Now',
                  active: feedTab !== 'updates' && yardFilter === 'hot',
                  action: () => {
                    onFeedTabChange('foryou');
                    onYardFilterChange('hot');
                  },
                },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    option.action();
                    setFeedMenuOpen(false);
                  }}
                  className="flex min-h-[42px] w-full items-center justify-between px-4 text-left text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
                >
                  <span>{option.label}</span>
                  {option.active && (
                    <Check className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.5} />
                  )}
                </button>
              ))}

              <div className="my-1 border-t border-[var(--border-hairline)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onRefresh();
                  setFeedMenuOpen(false);
                }}
                disabled={isRefreshing}
                className="flex min-h-[40px] w-full items-center gap-2 px-4 text-left text-[12.5px] font-semibold text-[var(--accent-cyan)] hover:bg-[var(--bg-surface-sub)]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                  strokeWidth={2.2}
                />
                Refresh feed
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 4. Seamless X/Threads-style Timeline Stream */}
      {bootstrapLoading ? (
        <div className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3 px-3.5 py-4">
              <div className="h-[44px] w-[44px] shrink-0 rounded-full bg-[var(--bg-surface-sub)]" />
              <div className="flex-1 space-y-2.5">
                <div className="h-3.5 w-36 rounded bg-[var(--bg-surface-sub)]" />
                <div className="h-5 w-24 rounded-full bg-[var(--bg-surface-sub)]" />
                <div className="h-3 w-full rounded bg-[var(--bg-surface-sub)]" />
                <div className="h-3 w-3/4 rounded bg-[var(--bg-surface-sub)]" />
              </div>
            </div>
          ))}
        </div>
      ) : feedTab === 'updates' ? (
        schoolUpdates.length === 0 ? (
          <div className="mx-3.5 mt-4 rounded-[18px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <Megaphone className="mx-auto h-6 w-6 text-[var(--accent-violet)]" strokeWidth={2} />
            <p className="mt-2 font-heading text-sm font-bold text-[var(--text-primary)]">
              No {selectedSchool.short} updates yet
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Verified exam notices and deadlines will show up here.
            </p>
          </div>
        ) : (
          <div>{schoolUpdates.map((update) => renderUpdateRow(update))}</div>
        )
      ) : (
        <div>
          {feedTab === 'foryou' ? (
            <>
              {firstPost && renderMessageRow(firstPost, 0, Math.max(homeYardFeed.length, 2))}
              {renderFactOrCapRow()}
              {firstUpdate && renderUpdateRow(firstUpdate)}
              {renderPollRow()}
              {remainingPosts.map((msg, i) =>
                renderMessageRow(msg, i + 1, remainingPosts.length + 1)
              )}
              {remainingUpdates.map((update) => renderUpdateRow(update))}
              {!firstPost && !firstUpdate && (
                <div className="mx-3.5 mt-4 rounded-[18px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
                  <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
                    No posts yet for {selectedSchool.short}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Tap the + button below to start a campus discussion.
                  </p>
                </div>
              )}
            </>
          ) : homeYardFeed.length === 0 ? (
            <div className="mx-3.5 mt-4 rounded-[18px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
              <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
                No Yard posts yet for {selectedSchool.short}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Tap + below to share notes, memes, or hot takes.
              </p>
            </div>
          ) : (
            homeYardFeed.map((msg, i) => renderMessageRow(msg, i, homeYardFeed.length))
          )}
        </div>
      )}

      {/* 5. Floating Post Composer FAB */}
      <div className="pointer-events-none fixed bottom-[76px] left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 px-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            aria-label="Create campus post"
            className="jotta-btn-cyan pointer-events-auto flex h-[50px] w-[50px] items-center justify-center rounded-full"
          >
            <Plus className="h-6 w-6" strokeWidth={2.6} />
          </button>
        </div>
      </div>

      {/* Post Composer Modal Sheet */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          role="dialog"
          aria-modal="true"
          aria-label="Create post"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={handleComposerSubmit}
            onClick={(event) => event.stopPropagation()}
            className="jotta-slide-up w-full max-w-[430px] space-y-3 rounded-t-[22px] border-x border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
                New Campus Post
              </h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'post', label: 'Text' },
                  { id: 'question', label: 'Question' },
                  { id: 'poll', label: 'Poll' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setComposerMode(m.id)}
                  className={`min-h-[34px] rounded-full px-3 text-xs font-bold ${
                    composerMode === m.id
                      ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                      : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <textarea
              rows={composerMode === 'poll' ? 2 : 4}
              value={chatInput}
              onChange={(event) => onChatInputChange(event.target.value)}
              placeholder={
                composerMode === 'question'
                  ? `Ask ${selectedSchool.short} classmates a question...`
                  : composerMode === 'poll'
                    ? 'Write your study poll question...'
                    : `Share an update, note, or gist with ${selectedSchool.short}...`
              }
              className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            {/* Real Poll Option Inputs */}
            {composerMode === 'poll' && (
              <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Poll Options (2–4)
                </p>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={opt}
                      onChange={(event) => {
                        const val = event.target.value;
                        setPollOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remove option ${idx + 1}`}
                        onClick={() =>
                          setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
                      >
                        <X className="h-4 w-4" strokeWidth={2} />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-violet)]"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                    Add option
                  </button>
                )}
              </div>
            )}

            {/* Direct Photo Preview inside Home Composer */}
            {composerMode !== 'poll' && imagePreviewUrl && (
              <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]">
                <img
                  src={imagePreviewUrl}
                  alt="Selected upload preview"
                  className="max-h-48 w-full object-cover"
                />
                <button
                  type="button"
                  aria-label="Remove attached photo"
                  onClick={clearPendingImage}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white"
                >
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
            )}

            {(photoError || chatWarning) && (
              <p role="status" className="text-xs font-semibold text-[var(--accent-violet)]">
                {photoError || chatWarning}
              </p>
            )}

            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void handleSelectComposerPhoto(event)}
              className="hidden"
            />

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={compressingPhoto || composerMode === 'poll'}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--bg-surface-sub)] px-3 text-xs font-bold text-[var(--text-secondary)] disabled:opacity-45"
                >
                  <ImageIcon className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
                  {compressingPhoto ? 'Adding…' : pendingImageFile ? 'Change' : 'Photo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerOpen(false);
                    onOpenCoach();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--bg-surface-sub)] px-3 text-xs font-bold text-[var(--text-secondary)]"
                >
                  <Camera className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={2} />
                  Snap
                </button>
              </div>
              <button
                type="submit"
                disabled={
                  chatSubmitting ||
                  compressingPhoto ||
                  (composerMode === 'poll'
                    ? !chatInput.trim() ||
                      Array.from(new Set(pollOptions.map((o) => o.trim()).filter(Boolean))).length < 2
                    : !chatInput.trim() && !pendingImageFile)
                }
                className="jotta-btn-cyan inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-extrabold disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={2.4} />
                {chatSubmitting
                  ? 'Posting…'
                  : composerMode === 'poll'
                    ? 'Post Poll'
                    : composerMode === 'question'
                      ? 'Ask'
                      : 'Post'}
              </button>
            </div>
            {currentUser?.profile && (
              <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {freeMsgsLeft} free posts remaining today
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
