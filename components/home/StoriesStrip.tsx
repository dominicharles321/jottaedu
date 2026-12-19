'use client';

import { useState } from 'react';
import { BarChart2, Lightbulb, Megaphone, MessageSquare, Trophy, Zap, type LucideIcon } from 'lucide-react';

export interface StoryItem {
  id: string;
  label: string;
  tone: 'cyan' | 'violet';
  icon: 'update' | 'blitz' | 'alert' | 'yard' | 'wars' | 'poll';
  onOpen: () => void;
}

const ICONS: Record<StoryItem['icon'], LucideIcon> = {
  update: Lightbulb,
  blitz: Zap,
  alert: Megaphone,
  yard: MessageSquare,
  wars: Trophy,
  poll: BarChart2,
};

export function StoriesStrip({ items }: { items: StoryItem[] }) {
  const [seen, setSeen] = useState<string[]>([]);

  return (
    <div className="no-scrollbar flex gap-3 overflow-x-auto border-b border-line bg-canvas px-4 py-3" role="list" aria-label="Campus moments">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const isSeen = seen.includes(item.id);
        const ring = isSeen ? 'border-line' : item.tone === 'cyan' ? 'border-neon' : 'border-violet';
        const glow = isSeen ? '' : item.tone === 'cyan' ? 'shadow-[0_0_8px_var(--accent-cyan-tint)]' : 'shadow-[0_0_8px_var(--accent-violet-tint)]';
        const iconTone = item.tone === 'cyan' ? 'text-neon' : 'text-violet';
        return (
          <button
            key={item.id}
            type="button"
            role="listitem"
            onClick={() => {
              setSeen((current) => (current.includes(item.id) ? current : [...current, item.id]));
              item.onOpen();
            }}
            className="press flex w-16 shrink-0 flex-col items-center gap-1.5"
          >
            <span className={`flex h-14 w-14 items-center justify-center rounded-full border-2 p-0.5 ${ring} ${glow}`}>
              <span className="flex h-full w-full items-center justify-center rounded-full bg-sub">
                <Icon className={`h-5 w-5 ${iconTone}`} strokeWidth={2} aria-hidden="true" />
              </span>
            </span>
            <span className="line-clamp-2 w-full text-center text-[10px] font-semibold leading-tight text-fg-2">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
