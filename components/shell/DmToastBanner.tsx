'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import type { UnreadMessagePreview } from '@/lib/yard/dmToast';

interface DmToastBannerProps {
  message: UnreadMessagePreview | null;
  onOpen: (message: UnreadMessagePreview) => void;
  onDismiss: () => void;
}

export function DmToastBanner({ message, onOpen, onDismiss }: DmToastBannerProps) {
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const triggerDismiss = useCallback(() => {
    setClosing(true);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setClosing(false);
      onDismiss();
    }, 240);
  }, [onDismiss]);

  useEffect(() => {
    setClosing(false);
    setPaused(false);
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, [message?.messageId]);

  useEffect(() => {
    if (!message || closing || paused) return;
    const autoTimer = window.setTimeout(() => {
      triggerDismiss();
    }, 5500);
    return () => window.clearTimeout(autoTimer);
  }, [message, closing, paused, triggerDismiss]);

  if (!message) return null;

  const isDm = message.conversationType === 'DM';
  const heading = isDm
    ? message.senderNickname
    : message.conversationTitle || 'Study Room';
  const subtitle = isDm ? message.preview : `${message.senderNickname}: ${message.preview}`;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-[max(10px,env(safe-area-inset-top))]"
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto flex w-full max-w-[406px] flex-col rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 shadow-[0_14px_38px_rgba(0,0,0,0.28)] backdrop-blur-xl ${
          closing ? 'jotta-ios-toast-out' : 'jotta-ios-toast-in'
        }`}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={(event) => {
          setPaused(true);
          dragStartYRef.current = event.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(event) => {
          setPaused(false);
          const startY = dragStartYRef.current;
          dragStartYRef.current = null;
          const endY = event.changedTouches[0]?.clientY ?? null;
          if (startY !== null && endY !== null && startY - endY > 28) {
            triggerDismiss();
          }
        }}
      >
        <div className="flex items-center gap-3 px-3.5 py-3">
          <button
            type="button"
            onClick={() => onOpen(message)}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            aria-label={`Open message from ${heading}`}
          >
            <div className="relative shrink-0">
              <AvatarCircle
                src={message.senderAvatarUrl}
                name={message.senderNickname}
                className="h-10 w-10 border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-xs font-bold text-[var(--text-primary)]"
              />
              <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)] ring-2 ring-[var(--bg-surface)]">
                <MessageCircle className="h-2.5 w-2.5" strokeWidth={2.5} />
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-heading text-[13.5px] font-extrabold text-[var(--text-primary)]">
                  {heading}
                </p>
                <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                  now
                </span>
              </div>
              <p className="mt-0.5 truncate text-[12.5px] text-[var(--text-secondary)]">
                {subtitle}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={triggerDismiss}
            aria-label="Dismiss message notification"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </div>
        <div className="mx-auto mb-1.5 h-[3px] w-9 rounded-full bg-[var(--border-hairline)]" />
      </div>
    </div>
  );
}
