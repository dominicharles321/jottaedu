'use client';

import { BookOpen, Home, MessageSquare, Ticket, Zap, type LucideIcon } from 'lucide-react';

export type TabView = 'home' | 'yard' | 'blitz' | 'courses' | 'pass';

const TABS: { id: TabView; label: string; Icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'yard', label: 'The Yard', Icon: MessageSquare },
  { id: 'blitz', label: 'Fact/Cap', Icon: Zap },
  { id: 'courses', label: 'Courses', Icon: BookOpen },
  { id: 'pass', label: 'Pass', Icon: Ticket },
];

export function BottomNav({ active, onChange }: { active: TabView; onChange: (tab: TabView) => void }) {
  return (
    <nav
      aria-label="Primary"
      className="fixed bottom-0 left-1/2 z-30 h-nav w-full max-w-app -translate-x-1/2 border-t border-line bg-surface"
    >
      <div className="flex h-full items-stretch justify-around">
        {TABS.map(({ id, label, Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`press relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                isActive ? 'font-extrabold text-neon' : 'font-medium text-fg-3'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-0 h-1 w-1 -translate-x-1/2 rounded-full bg-neon"
                  style={{ width: 4, height: 4 }}
                />
              )}
              <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
