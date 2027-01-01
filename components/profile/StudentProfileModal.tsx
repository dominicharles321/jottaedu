'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Ban,
  Flag,
  Flame,
  LoaderCircle,
  MessageSquarePlus,
  Sparkles,
  X,
} from 'lucide-react';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import { VerificationBadges } from '@/components/profile/VerificationBadge';
import type { CurrentUser } from '@/components/shell/types';
import type { DmTarget } from '@/components/yard/YardTab';
import type { CampusBadgeRole } from '@/lib/roles';
import { formatPresenceLabel } from '@/lib/yard/presence';
import type { ReportTargetInput } from '@/lib/reportConstants';

export interface StudentProfileTarget {
  userId?: string | null;
  nickname: string;
  school?: string;
  level?: string;
  avatarUrl?: string | null;
  isFounding?: boolean;
  badgeRole?: CampusBadgeRole | null;
  badgeRoles?: CampusBadgeRole[];
}

interface LoadedPublicProfile {
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  bio: string;
  department: string;
  level: string;
  schoolShort: string;
  schoolName: string;
  isFoundingMember: boolean;
  streakDays: number;
  totalPoints: number;
  online: boolean;
  lastSeenAt?: string | null;
  joinedAt: string;
  blockedByMe: boolean;
  blockedByPeer: boolean;
  dmScope: 'DEPARTMENT' | 'SCHOOL' | 'INTER_SCHOOL' | null;
  badgeRole?: CampusBadgeRole | null;
  badgeRoles?: CampusBadgeRole[];
  badgeLabel?: string | null;
}

interface StudentProfileModalProps {
  target: StudentProfileTarget | null;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onRequireAuth: (reason: string) => void;
  onMessageAuthor?: (author: DmTarget) => void;
  onOpenReport?: (target: ReportTargetInput) => void;
}

export function StudentProfileModal({
  target,
  currentUser,
  onClose,
  onRequireAuth,
  onMessageAuthor,
  onOpenReport,
}: StudentProfileModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [authNeeded, setAuthNeeded] = useState(false);
  const [profile, setProfile] = useState<LoadedPublicProfile | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockNotice, setBlockNotice] = useState('');

  const isOwnProfile = Boolean(
    target &&
      currentUser &&
      ((target.userId && target.userId === currentUser.id) ||
        (currentUser.profile?.nickname &&
          currentUser.profile.nickname.toLowerCase() === target.nickname.toLowerCase()))
  );

  const loadProfile = useCallback(async () => {
    if (!target) return;
    setError('');
    setBlockNotice('');
    setAuthNeeded(false);
    setConfirmBlock(false);
    setProfile(null);

    if (!currentUser) {
      setAuthNeeded(true);
      return;
    }
    if (!target.userId) {
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/yard/people/${encodeURIComponent(target.userId)}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        setAuthNeeded(true);
        return;
      }
      const data = (await res.json()) as { profile?: LoadedPublicProfile; error?: string };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? 'Could not load student profile.');
      }
      setProfile(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load student profile.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, target]);

  useEffect(() => {
    if (!target) return;
    void loadProfile();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, loadProfile, onClose]);

  const joinedLabel = useMemo(() => {
    if (!profile?.joinedAt) return null;
    const date = new Date(profile.joinedAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
  }, [profile?.joinedAt]);

  if (!target) return null;

  const displayNickname = profile?.nickname ?? target.nickname;
  const displayAvatar = profile?.avatarUrl ?? target.avatarUrl ?? null;
  const displayFounding = profile?.isFoundingMember ?? Boolean(target.isFounding);
  const displayMeta = profile
    ? [profile.schoolShort, profile.level, profile.department].filter(Boolean).join(' · ')
    : [target.school, target.level].filter(Boolean).join(' · ');

  const handleToggleBlock = async () => {
    if (!profile || isOwnProfile) return;
    setBlocking(true);
    setError('');
    setBlockNotice('');
    try {
      const nextBlock = !profile.blockedByMe;
      const res = await fetch('/api/yard/blocks', {
        method: nextBlock ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: profile.userId }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? (nextBlock ? 'Could not block student.' : 'Could not unblock student.'));
      }
      setProfile((prev) => (prev ? { ...prev, blockedByMe: nextBlock } : prev));
      setConfirmBlock(false);
      setBlockNotice(nextBlock ? `@${profile.nickname} has been blocked.` : `@${profile.nickname} is unblocked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update block status.');
    } finally {
      setBlocking(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Profile for @${displayNickname}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 px-3 pb-4 pt-12 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="jotta-slide-up w-full max-w-[400px] overflow-hidden rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] jotta-sheen-surface"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Student Profile
          </p>
          <button
            type="button"
            aria-label="Close profile"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </div>

        <div className="mt-3 space-y-4">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <AvatarCircle
                src={displayAvatar}
                name={displayNickname}
                className="jotta-ring-cyan h-[76px] w-[76px] border-2 border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] font-heading text-xl font-extrabold text-[var(--accent-cyan)]"
              />
              {profile?.online && (
                <span
                  aria-label="Active now"
                  className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--accent-positive)]"
                />
              )}
            </div>

            <h3 className="mt-3 font-heading text-lg font-extrabold text-[var(--text-primary)]">
              @{displayNickname}
            </h3>

            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              <VerificationBadges
                roles={profile?.badgeRoles ?? target.badgeRoles}
                fallbackRole={profile?.badgeRole ?? target.badgeRole}
                showLabel
              />
              {displayFounding && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--accent-cyan)]">
                  <Sparkles className="h-3 w-3" strokeWidth={2.2} />
                  Founding Member
                </span>
              )}
            </div>

            {displayMeta && (
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                {displayMeta}
              </p>
            )}
            {profile?.schoolName && (
              <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                {profile.schoolName}
              </p>
            )}
            {profile && (() => {
              const presenceLabel = formatPresenceLabel(profile.lastSeenAt, profile.online);
              return (
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    profile.online ? 'text-[var(--accent-positive)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {presenceLabel
                    ? presenceLabel
                    : joinedLabel
                      ? `Member since ${joinedLabel}`
                      : 'Campus student'}
                </p>
              );
            })()}
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-xs text-[var(--text-secondary)]">
              <LoaderCircle className="h-5 w-5 animate-spin text-[var(--accent-cyan)]" />
              Loading bio &amp; stats…
            </div>
          ) : authNeeded ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-center">
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Sign in with Google to view @{displayNickname}&apos;s full bio, study stats, and send a DM.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireAuth(`Sign in with Google to view @${displayNickname}'s profile and send a DM.`);
                }}
                className="jotta-btn-cyan mt-3 inline-flex min-h-[38px] items-center justify-center rounded-full px-5 font-heading text-xs font-bold"
              >
                Sign in to View Profile
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Bio
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-primary)]">
                  {profile?.bio ? (
                    profile.bio
                  ) : isOwnProfile && currentUser?.profile?.bio ? (
                    currentUser.profile.bio
                  ) : (
                    <span className="text-[var(--text-muted)]">No bio added yet.</span>
                  )}
                </p>
              </div>

              {profile && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <Flame className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                      Streak
                    </div>
                    <p className="mt-1 font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                      {profile.streakDays} {profile.streakDays === 1 ? 'day' : 'days'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-3">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <Award className="h-3.5 w-3.5 text-[var(--accent-violet)]" strokeWidth={2.2} />
                      Points
                    </div>
                    <p className="mt-1 font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                      {profile.totalPoints.toLocaleString()}
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <p role="alert" className="text-center text-xs font-semibold text-rose-500">
                  {error}
                </p>
              )}
              {blockNotice && (
                <p role="status" className="text-center text-xs font-semibold text-[var(--accent-cyan)]">
                  {blockNotice}
                </p>
              )}

              {!isOwnProfile && (
                <div className="flex flex-col gap-2">
                  {onMessageAuthor && !profile?.blockedByMe && !profile?.blockedByPeer && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onMessageAuthor({
                          userId: profile?.userId ?? target.userId ?? undefined,
                          nickname: displayNickname,
                          school: profile?.schoolShort ?? target.school ?? '',
                          level: profile?.level ?? target.level ?? '',
                        });
                      }}
                      className="jotta-btn-cyan inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full font-heading text-xs font-extrabold"
                    >
                      <MessageSquarePlus className="h-4 w-4" strokeWidth={2.2} />
                      Message @{displayNickname}
                    </button>
                  )}

                  {profile &&
                    (confirmBlock && !profile.blockedByMe ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={blocking}
                          onClick={() => void handleToggleBlock()}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-500/15 text-xs font-bold text-rose-500 disabled:opacity-60"
                        >
                          {blocking ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                          Confirm Block
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBlock(false)}
                          className="min-h-[38px] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 text-xs font-bold text-[var(--text-secondary)]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={blocking}
                          onClick={() => {
                            if (profile.blockedByMe) {
                              void handleToggleBlock();
                            } else {
                              setConfirmBlock(true);
                            }
                          }}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-xs font-bold text-rose-500 disabled:opacity-60"
                        >
                          <Ban className="h-3.5 w-3.5" strokeWidth={2.2} />
                          {profile.blockedByMe ? `Unblock` : 'Block'}
                        </button>
                        {onOpenReport && (
                          <button
                            type="button"
                            onClick={() => {
                              const reportPayload: ReportTargetInput = {
                                targetType: 'USER',
                                targetId: profile.userId,
                                label: `@${displayNickname}`,
                                preview: displayMeta || `Report @${displayNickname}'s account or badge`,
                              };
                              onClose();
                              onOpenReport(reportPayload);
                            }}
                            aria-label={`Report @${displayNickname}`}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-xs font-bold text-[var(--text-secondary)] hover:text-rose-500"
                          >
                            <Flag className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                            Report
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
