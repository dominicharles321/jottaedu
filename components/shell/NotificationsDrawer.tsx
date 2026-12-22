'use client';

import { useState } from 'react';
import { Bell, BookOpen, CheckCheck, Megaphone, MessageCircle, MessageSquare, X, Zap } from 'lucide-react';

export interface NotificationItem {
  id: string;
  category: 'academic' | 'yard';
  kind?: 'dm' | 'reply' | 'notice' | 'blitz';
  title: string;
  body: string;
  time: string;
  read: boolean;
  targetTab?: 'home' | 'yard' | 'blitz' | 'courses';
  targetPostId?: string;
}

interface NotificationsDrawerProps {
  open: boolean;
  items: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

export function NotificationsDrawer({
  open,
  items,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsDrawerProps) {
  const [filter, setFilter] = useState<'all' | 'academic' | 'yard'>('all');

  if (!open) return null;

  const filtered =
    filter === 'all' ? items : items.filter((item) => item.category === filter);
  const unreadCount = items.filter((item) => !item.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      onClick={onClose}
    >
      <div
        className="jotta-slide-up flex max-h-[82vh] w-full max-w-[430px] flex-col rounded-t-[22px] border-x border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--border-hairline)]" />

        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 pb-3 pt-2.5">
          <div>
            <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
              Notifications
            </h2>
            <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-3 text-[11px] font-bold text-[var(--accent-cyan)]"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'academic', label: 'Academic' },
              { id: 'yard', label: 'The Yard' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-full px-3.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Notification list */}
        <div className="flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Bell className="h-7 w-7 text-[var(--text-muted)]" strokeWidth={1.8} />
              <p className="mt-2 font-heading text-sm font-bold text-[var(--text-primary)]">
                No notifications yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Campus alerts, study updates, and Yard replies will appear here.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNotification(item)}
                className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-sub)]"
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    item.category === 'academic'
                      ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                      : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                  }`}
                >
                  {item.kind === 'blitz' ? (
                    <Zap className="h-4 w-4" strokeWidth={2.2} />
                  ) : item.kind === 'notice' ? (
                    <Megaphone className="h-4 w-4" strokeWidth={2} />
                  ) : item.kind === 'reply' ? (
                    <MessageCircle className="h-4 w-4" strokeWidth={2} />
                  ) : item.category === 'academic' ? (
                    item.title.toLowerCase().includes('fact') ? (
                      <Zap className="h-4 w-4" strokeWidth={2.2} />
                    ) : (
                      <BookOpen className="h-4 w-4" strokeWidth={2} />
                    )
                  ) : (
                    <MessageSquare className="h-4 w-4" strokeWidth={2} />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-bold leading-snug text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.time}
                      </span>
                      {!item.read && (
                        <span
                          className="h-2 w-2 rounded-full bg-[var(--accent-cyan)]"
                          aria-label="Unread"
                        />
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.body}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
