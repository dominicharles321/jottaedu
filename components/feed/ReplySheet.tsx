'use client';

import React, { useEffect, useRef } from 'react';
import { Crown, Heart, MessageSquarePlus, Send, X } from 'lucide-react';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import type { StudentProfileTarget } from '@/components/profile/StudentProfileModal';

export interface ReplySheetMessage {
  id: string;
  authorUserId?: string | null;
  avatarUrl?: string | null;
  nickname: string;
  school: string;
  level: string;
  isFounding: boolean;
  text: string;
  imageUrl?: string | null;
  tag?: string | null;
  time: string;
  likes: number;
  hasLiked: boolean;
  pending?: boolean;
  replies: ReplySheetMessage[];
}

interface ReplySheetProps {
  message: ReplySheetMessage | null;
  draft: string;
  submitting: boolean;
  poppedLikeId: string | null;
  warning?: string;
  currentNickname?: string | null;
  onClose: () => void;
  onDraftChange: (value: string) => void;
  onSubmit: (event: React.FormEvent, parentId: string) => void;
  onLike: (messageId: string) => void;
  onMessageAuthor?: (author: { nickname: string; school: string; level: string }) => void;
  onViewProfile?: (target: StudentProfileTarget) => void;
}

export function ReplySheet({
  message,
  draft,
  submitting,
  poppedLikeId,
  warning,
  currentNickname,
  onClose,
  onDraftChange,
  onSubmit,
  onLike,
  onMessageAuthor,
  onViewProfile,
}: ReplySheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [message, onClose]);

  if (!message) return null;

  const isOwn = (nick: string) =>
    Boolean(currentNickname && nick.toLowerCase() === currentNickname.toLowerCase());

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Replies to @${message.nickname}`}
      onClick={onClose}
    >
      <div
        className="jotta-card jotta-slide-up flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl text-[var(--text-primary)] sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <div>
            <h2 className="font-heading text-sm font-bold text-[var(--text-primary)]">Replies</h2>
            <p className="text-xs tabular-nums text-[var(--text-secondary)]">
              {message.replies.length} {message.replies.length === 1 ? 'reply' : 'replies'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replies"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Thread Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {/* Parent Post */}
          <article className="flex gap-3 border-b border-[var(--border-hairline)] pb-4">
            <button
              type="button"
              disabled={!onViewProfile}
              onClick={() =>
                onViewProfile?.({
                  userId: message.authorUserId ?? null,
                  nickname: message.nickname,
                  school: message.school,
                  level: message.level,
                  avatarUrl: message.avatarUrl ?? null,
                  isFounding: message.isFounding,
                })
              }
              aria-label={`View @${message.nickname}'s profile`}
              className={`shrink-0 rounded-full ${onViewProfile ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <AvatarCircle
                src={message.avatarUrl}
                name={message.nickname}
                className="h-9 w-9 bg-[var(--accent-cyan-tint)] font-heading text-xs font-bold text-[var(--accent-cyan)]"
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!onViewProfile}
                    onClick={() =>
                      onViewProfile?.({
                        userId: message.authorUserId ?? null,
                        nickname: message.nickname,
                        school: message.school,
                        level: message.level,
                        avatarUrl: message.avatarUrl ?? null,
                        isFounding: message.isFounding,
                      })
                    }
                    className={`truncate font-heading text-sm font-bold text-[var(--text-primary)] ${
                      onViewProfile ? 'hover:underline' : 'cursor-default'
                    }`}
                  >
                    @{message.nickname}
                  </button>
                  <span className="shrink-0 text-xs font-medium text-[var(--accent-cyan)]">
                    {message.school} · {message.level}
                  </span>
                  {message.isFounding && (
                    <Crown
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent-violet)]"
                      strokeWidth={2}
                      aria-label="Founding Member"
                    />
                  )}
                </div>
                <span className="shrink-0 text-xs text-[var(--text-muted)]">{message.time}</span>
              </div>
              {message.text && (
                <p className="mt-1.5 break-words text-sm leading-relaxed text-[var(--text-primary)]">
                  {message.text}
                </p>
              )}
              {message.imageUrl && (
                <img
                  src={message.imageUrl}
                  alt={message.text || `Photo by @${message.nickname}`}
                  className="mt-2 max-h-60 w-full rounded-xl border border-[var(--border-hairline)] object-cover"
                />
              )}
              <div className="mt-2.5 flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onLike(message.id)}
                  aria-label={message.hasLiked ? 'Unlike post' : 'Like post'}
                  aria-pressed={message.hasLiked}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                    message.hasLiked ? 'text-rose-500' : 'text-[var(--text-secondary)] hover:text-rose-500'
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
                {onMessageAuthor && !isOwn(message.nickname) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onMessageAuthor({
                        nickname: message.nickname,
                        school: message.school,
                        level: message.level,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-cyan)]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={2.2} />
                    DM in Yard
                  </button>
                )}
              </div>
            </div>
          </article>

          {/* Replies List */}
          <div className="divide-y divide-[var(--border-hairline)]">
            {message.replies.length > 0 ? (
              message.replies.map((reply) => (
                <article
                  key={reply.id}
                  className={`flex gap-3 py-3.5 ${reply.pending ? 'opacity-85' : ''}`}
                >
                  <button
                    type="button"
                    disabled={Boolean(reply.pending) || !onViewProfile}
                    onClick={() =>
                      onViewProfile?.({
                        userId: reply.authorUserId ?? null,
                        nickname: reply.nickname,
                        school: reply.school,
                        level: reply.level,
                        avatarUrl: reply.avatarUrl ?? null,
                        isFounding: reply.isFounding,
                      })
                    }
                    aria-label={`View @${reply.nickname}'s profile`}
                    className={`shrink-0 rounded-full ${
                      reply.pending || !onViewProfile ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <AvatarCircle
                      src={reply.avatarUrl}
                      name={reply.nickname}
                      className="h-8 w-8 bg-[var(--bg-surface-sub)] font-heading text-[11px] font-bold text-[var(--text-secondary)]"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(reply.pending) || !onViewProfile}
                          onClick={() =>
                            onViewProfile?.({
                              userId: reply.authorUserId ?? null,
                              nickname: reply.nickname,
                              school: reply.school,
                              level: reply.level,
                              avatarUrl: reply.avatarUrl ?? null,
                              isFounding: reply.isFounding,
                            })
                          }
                          className={`truncate font-heading text-xs font-bold text-[var(--text-primary)] ${
                            reply.pending || !onViewProfile ? 'cursor-default' : 'hover:underline'
                          }`}
                        >
                          @{reply.nickname}
                        </button>
                        <span className="shrink-0 text-xs text-[var(--text-secondary)]">
                          {reply.school} · {reply.level}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs text-[var(--text-muted)]">
                        {reply.pending ? 'Sending…' : reply.time}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-sm leading-relaxed text-[var(--text-primary)]">
                      {reply.text}
                    </p>
                    <div className="mt-1.5 flex items-center gap-4">
                      <button
                        type="button"
                        disabled={Boolean(reply.pending)}
                        onClick={() => onLike(reply.id)}
                        aria-label={reply.hasLiked ? 'Unlike reply' : 'Like reply'}
                        aria-pressed={reply.hasLiked}
                        className={`inline-flex items-center gap-1 text-xs tabular-nums disabled:opacity-50 ${
                          reply.hasLiked ? 'text-rose-500' : 'text-[var(--text-secondary)] hover:text-rose-500'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${
                            poppedLikeId === reply.id ? 'scale-125' : ''
                          } ${reply.hasLiked ? 'fill-rose-500 text-rose-500' : 'fill-none'}`}
                          strokeWidth={2}
                        />
                        {reply.likes}
                      </button>
                      {onMessageAuthor && !reply.pending && !isOwn(reply.nickname) && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onMessageAuthor({
                              nickname: reply.nickname,
                              school: reply.school,
                              level: reply.level,
                            });
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-cyan)] hover:underline"
                        >
                          <MessageSquarePlus className="h-3 w-3" />
                          DM
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                No replies yet. Be the first to chime in.
              </p>
            )}
          </div>
        </div>

        {/* Sticky Reply Composer */}
        <form
          onSubmit={(event) => onSubmit(event, message.id)}
          className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3"
        >
          {warning && (
            <p role="status" className="mb-2 text-xs font-semibold text-rose-500">
              {warning}
            </p>
          )}
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              aria-label="Write a reply"
              value={draft}
              onChange={(event) => onDraftChange(event.target.value)}
              placeholder={`Reply to @${message.nickname}...`}
              className="min-w-0 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send reply"
              disabled={submitting || !draft.trim()}
              className="jotta-btn-cyan flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" strokeWidth={2} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
