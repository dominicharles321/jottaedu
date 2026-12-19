'use client';

import React, { useEffect, useRef } from 'react';
import { Crown, Heart, Send, X } from 'lucide-react';

export interface ReplySheetMessage {
  id: string;
  nickname: string;
  school: string;
  level: string;
  isFounding: boolean;
  text: string;
  time: string;
  likes: number;
  hasLiked: boolean;
  replies: ReplySheetMessage[];
}

interface ReplySheetProps {
  message: ReplySheetMessage | null;
  draft: string;
  submitting: boolean;
  poppedLikeId: string | null;
  warning?: string;
  onClose: () => void;
  onDraftChange: (value: string) => void;
  onSubmit: (event: React.FormEvent, parentId: string) => void;
  onLike: (messageId: string) => void;
}

function getInitials(name: string): string {
  const clean = name.replace(/^@/, '').trim();
  return clean ? clean.slice(0, 2).toUpperCase() : 'ST';
}

export function ReplySheet({
  message,
  draft,
  submitting,
  poppedLikeId,
  warning,
  onClose,
  onDraftChange,
  onSubmit,
  onLike,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Replies to @${message.nickname}`}
      onClick={onClose}
    >
      <div
        className="jotta-card flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Sheet Header */}
        <div className="flex items-center justify-between border-b border-[#22252C] px-4 py-3">
          <div>
            <h2 className="font-heading text-sm font-bold text-[#F5F5F7]">Replies</h2>
            <p className="text-xs text-[#969BA7] tabular-nums">
              {message.replies.length} {message.replies.length === 1 ? 'reply' : 'replies'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replies"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#16181D] text-[#969BA7] transition-colors hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Thread Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {/* Parent Post */}
          <article className="flex gap-3 border-b border-[#22252C] pb-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00D6C9]/10 font-heading text-xs font-bold text-[#00D6C9]">
              {getInitials(message.nickname)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-[#F5F5F7]">@{message.nickname}</span>
                  <span className="shrink-0 text-xs font-medium text-[#00D6C9]">
                    {message.school} · {message.level}
                  </span>
                  {message.isFounding && (
                    <Crown className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" strokeWidth={2} aria-label="Founding Member" />
                  )}
                </div>
                <span className="shrink-0 text-xs text-[#969BA7]">{message.time}</span>
              </div>
              <p className="mt-1.5 break-words text-sm leading-relaxed text-[#F5F5F7]">
                {message.text}
              </p>
              <button
                type="button"
                onClick={() => onLike(message.id)}
                aria-label={message.hasLiked ? 'Unlike post' : 'Like post'}
                aria-pressed={message.hasLiked}
                className={`mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${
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
            </div>
          </article>

          {/* Replies List */}
          <div className="divide-y divide-[#22252C]">
            {message.replies.length > 0 ? (
              message.replies.map((reply) => (
                <article key={reply.id} className="flex gap-3 py-3.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#16181D] font-heading text-[11px] font-bold text-[#969BA7]">
                    {getInitials(reply.nickname)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[#F5F5F7]">@{reply.nickname}</span>
                        <span className="shrink-0 text-xs text-[#969BA7]">
                          {reply.school} · {reply.level}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs text-[#969BA7]">{reply.time}</span>
                    </div>
                    <p className="mt-1 break-words text-sm leading-relaxed text-[#C4C8D1]">
                      {reply.text}
                    </p>
                    <button
                      type="button"
                      onClick={() => onLike(reply.id)}
                      aria-label={reply.hasLiked ? 'Unlike reply' : 'Like reply'}
                      aria-pressed={reply.hasLiked}
                      className={`mt-1.5 inline-flex items-center gap-1 text-xs tabular-nums ${
                        reply.hasLiked ? 'text-[#FF5364]' : 'text-[#969BA7] hover:text-[#FF5364]'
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
                  </div>
                </article>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-[#969BA7]">
                No replies yet. Be the first to chime in.
              </p>
            )}
          </div>
        </div>

        {/* Sticky Reply Composer */}
        <form
          onSubmit={(event) => onSubmit(event, message.id)}
          className="border-t border-[#22252C] px-4 py-3"
        >
          {warning && (
            <p role="status" className="mb-2 text-xs font-semibold text-[#FF5364]">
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
              className="min-w-0 flex-1 rounded-full border border-[#22252C] bg-[#16181D] px-4 py-2.5 text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#00D6C9]"
            />
            <button
              type="submit"
              aria-label="Send reply"
              disabled={submitting || !draft.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#059669] text-white transition-colors hover:bg-[#065F46] disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" strokeWidth={2} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
