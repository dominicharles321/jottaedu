'use client';

import { Bell, BookOpen, ChevronDown, Moon, Sun, Zap } from 'lucide-react';

interface AppHeaderProps {
  schoolShort: string;
  streakDays: number;
  isDarkMode: boolean;
  hasUnread: boolean;
  onOpenSchool: () => void;
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
}

export function AppHeader({
  schoolShort,
  streakDays,
  isDarkMode,
  hasUnread,
  onOpenSchool,
  onToggleTheme,
  onOpenNotifications,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-header border-b border-line bg-surface">
      <div className="flex h-full items-center justify-between gap-2 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neon text-neon-fg">
            <BookOpen className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-surface bg-neon shadow-[0_0_6px_var(--accent-cyan)]"
            />
          </div>
          <span className="font-heading text-[17px] font-extrabold text-fg">Jotta</span>
          <button
            type="button"
            onClick={onOpenSchool}
            aria-label={`Change campus, currently ${schoolShort}`}
            className="press flex shrink-0 items-center gap-1 rounded-full border border-line bg-sub px-2.5 py-1 text-xs font-semibold text-fg"
          >
            {schoolShort}
            <ChevronDown className="h-3 w-3 text-fg-2" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="flex h-8 items-center gap-1 rounded-full bg-neon-tint px-2.5 text-xs font-bold tabular-nums text-neon"
            aria-label={`${streakDays} day streak`}
          >
            <Zap className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
            {streakDays}d
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDarkMode ? 'Switch to Daylight mode' : 'Switch to Midnight mode'}
            className="press flex h-8 w-8 items-center justify-center rounded-full border border-line bg-sub text-fg"
          >
            {isDarkMode ? <Sun className="h-4 w-4" strokeWidth={2} /> : <Moon className="h-4 w-4" strokeWidth={2} />}
          </button>
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={hasUnread ? 'Notifications, unread' : 'Notifications'}
            className="press relative flex h-8 w-8 items-center justify-center rounded-full border border-line bg-sub text-fg"
          >
            <Bell className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            {hasUnread && (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full border border-sub bg-neon" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
