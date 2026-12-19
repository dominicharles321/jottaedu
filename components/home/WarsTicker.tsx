'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';

interface TickerSchool {
  id: string;
  short: string;
  points: number;
}

interface WarsTickerProps {
  schools: TickerSchool[];
  courseCode: string | null;
  onOpen: () => void;
}

export function WarsTicker({ schools, courseCode, onOpen }: WarsTickerProps) {
  const [index, setIndex] = useState(0);
  const pairCount = Math.max(1, schools.length - 1);

  useEffect(() => {
    if (pairCount < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % pairCount), 4500);
    return () => window.clearInterval(timer);
  }, [pairCount]);

  const leader = schools[index];
  const chaser = schools[index + 1];
  if (!leader || !chaser) return null;

  const gap = leader.points - chaser.points;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-[34px] w-full items-center gap-2 border-b border-line bg-surface px-4 text-left"
      aria-label="Open Campus Wars leaderboard"
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="anim-live absolute inset-0 rounded-full bg-neon" />
      </span>
      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-neon">Live</span>
      <span key={index} className="anim-tick min-w-0 flex-1 truncate text-xs font-semibold text-fg">
        {leader.short} <span className="tabular-nums text-neon">+{gap.toLocaleString()} pts</span> over {chaser.short}
        {courseCode ? ` in ${courseCode}` : ''}
      </span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-fg-3" strokeWidth={2} aria-hidden="true" />
    </button>
  );
}
