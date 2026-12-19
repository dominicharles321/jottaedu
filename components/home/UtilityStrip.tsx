'use client';

import Link from 'next/link';
import { BookOpen, Calculator, Camera, Zap } from 'lucide-react';

interface UtilityStripProps {
  resumeHref: string | null;
  onSnap: () => void;
  onFactCap: () => void;
  onResume: () => void;
}

const PILL = 'press inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border border-line bg-sub px-3 text-xs font-semibold text-fg';

export function UtilityStrip({ resumeHref, onSnap, onFactCap, onResume }: UtilityStripProps) {
  return (
    <div className="no-scrollbar flex h-[34px] items-center gap-2 overflow-x-auto border-b border-line bg-canvas px-4">
      <button type="button" onClick={onSnap} className={PILL}>
        <Camera className="h-3.5 w-3.5 text-neon" strokeWidth={2.2} aria-hidden="true" /> Snap Help
      </button>
      <button type="button" onClick={onFactCap} className={PILL}>
        <Zap className="h-3.5 w-3.5 text-neon" strokeWidth={2.2} aria-hidden="true" /> 8AM Fact/Cap
      </button>
      {resumeHref ? (
        <Link href={resumeHref} className={PILL}>
          <BookOpen className="h-3.5 w-3.5 text-violet" strokeWidth={2.2} aria-hidden="true" /> Resume Course
        </Link>
      ) : (
        <button type="button" onClick={onResume} className={PILL}>
          <BookOpen className="h-3.5 w-3.5 text-violet" strokeWidth={2.2} aria-hidden="true" /> Resume Course
        </button>
      )}
      <Link href="/cgpa" className={PILL}>
        <Calculator className="h-3.5 w-3.5 text-violet" strokeWidth={2.2} aria-hidden="true" /> CGPA
      </Link>
    </div>
  );
}
