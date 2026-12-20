'use client';

import { BookOpen, Home, MessageSquare, Ticket, Zap } from 'lucide-react';
import type { TabView } from './types';

interface BottomNavProps {
  activeTab: TabView;
  isDarkMode?: boolean;
  yardUnreadCount?: number;
  onSelectTab: (tab: TabView) => void;
}

const NAV_ITEMS: Array<{ id: TabView; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'yard', label: 'The Yard', icon: MessageSquare },
  { id: 'blitz', label: 'Fact/Cap', icon: Zap },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'pass', label: 'Pass', icon: Ticket },
];

export function BottomNav({
  activeTab,
  yardUnreadCount = 0,
  onSelectTab,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 border-x border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)] jotta-sheen-surface"
    >
      <div className="grid h-[60px] grid-cols-5 items-stretch">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`jotta-press relative flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors duration-150 ${
                isActive
                  ? 'text-[var(--accent-cyan)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 top-0 h-[3.5px] rounded-b-full bg-[var(--accent-cyan)] transition-all duration-200 ${
                  isActive ? 'jotta-pill-cyan-glow scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
                }`}
              />
              <span
                className={`relative flex h-5 w-5 items-center justify-center transition-transform duration-200 ${
                  isActive ? '-translate-y-0.5 scale-110' : 'translate-y-0 scale-100'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.4 : 1.9} />
                {id === 'yard' && yardUnreadCount > 0 && (
                  <span className="jotta-pill-cyan-glow absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-cyan)] px-1 font-heading text-[10px] font-extrabold leading-none tabular-nums text-[var(--accent-cyan-fg)]">
                    {yardUnreadCount > 99 ? '99+' : yardUnreadCount}
                  </span>
                )}
              </span>
              <span
                className={`whitespace-nowrap font-heading text-[10.5px] leading-none transition-colors duration-150 ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
