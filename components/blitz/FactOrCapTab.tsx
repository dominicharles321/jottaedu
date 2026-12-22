'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Check,
  ChevronDown,
  Clock,
  Flame,
  RotateCcw,
  Share2,
  Trophy,
  Zap,
} from 'lucide-react';
import type { BlitzCard, School } from '@/components/shell/types';
import { BLITZ_POINTS_PER_CORRECT } from '@/lib/blitzConstants';

type ArenaMode = 'wars' | 'rapid' | 'standings';

interface RapidCard {
  id: string;
  tag: string;
  statement: string;
  isFact: boolean;
  explanation: string;
  factPct: number;
}

const RAPID_FIRE_DECK: RapidCard[] = [
  {
    id: 'rf-1',
    tag: 'CGPA Maths',
    statement: 'Getting an A in a 1-unit course lifts your CGPA by the same amount as an A in a 4-unit course.',
    isFact: false,
    explanation: 'Cap — grade points are weighted by course units. A 4-unit A contributes 20 points vs 5 points for a 1-unit A.',
    factPct: 19,
  },
  {
    id: 'rf-2',
    tag: 'Campus Lore',
    statement: 'On the standard Nigerian 5.0 scale, 4.50 and above qualifies for First Class Honours.',
    isFact: true,
    explanation: 'Fact — First Class starts strictly at 4.50, Second Class Upper (2.1) at 3.50, and 2.2 at 2.40.',
    factPct: 86,
  },
  {
    id: 'rf-3',
    tag: 'Study Science',
    statement: 'Active recall (testing yourself without notes) beats re-reading the same handout three times.',
    isFact: true,
    explanation: 'Fact — retrieving an answer forces stronger memory pathways, especially for objective CBT exams.',
    factPct: 79,
  },
  {
    id: 'rf-4',
    tag: 'GST 101',
    statement: 'In English grammar, "Each of the students HAVE submitted their script" is correct.',
    isFact: false,
    explanation: 'Cap — "Each" is singular, so the verb must be "HAS submitted", regardless of the plural noun after "of".',
    factPct: 24,
  },
  {
    id: 'rf-5',
    tag: 'Campus Survival',
    statement: 'Missing a continuous assessment (CA) test only drops you by 5% at most in Nigerian federal universities.',
    isFact: false,
    explanation: 'Cap — CA typically counts for 30% to 40% of your final course grade. One missed test can cost a full grade band.',
    factPct: 16,
  },
  {
    id: 'rf-6',
    tag: 'Exam Strategy',
    statement: 'Getting 6–7 hours of sleep before an exam improves recall compared to pulling a full all-nighter.',
    isFact: true,
    explanation: 'Fact — sleep consolidates what you crammed. Even a short rest cycle drastically cuts silly CBT mistakes.',
    factPct: 72,
  },
];

function getCrowdSplit(card: BlitzCard, userPickedFact?: boolean): { factPct: number; capPct: number } {
  let hash = 0;
  for (let i = 0; i < card.id.length; i += 1) {
    hash = (hash * 31 + card.id.charCodeAt(i)) % 97;
  }
  let baseFact = card.isFact ? 58 + (hash % 24) : 18 + (hash % 24);
  if (typeof userPickedFact === 'boolean') {
    baseFact += userPickedFact ? 1 : -1;
  }
  const factPct = Math.min(88, Math.max(12, baseFact));
  return { factPct, capPct: 100 - factPct };
}

function fireCelebration() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  void confetti({
    particleCount: 48,
    spread: 62,
    origin: { y: 0.62 },
    colors: ['#38BDF8', '#A78BFA', '#34D399'],
    disableForReducedMotion: true,
  });
}

interface FactOrCapTabProps {
  selectedSchool: School;
  sortedSchools: School[];
  blitzCards: BlitzCard[];
  blitzIdx: number;
  blitzCompleted: boolean;
  blitzResult: { correct: boolean; msg: string } | null;
  blitzSubmitting: boolean;
  blitzWarning: string;
  playedIds: string[];
  correctIds: string[];
  streakDays: number;
  shieldPercent: number;
  resetCountdown: string;
  copiedResult: boolean;
  schoolPointsAwarded?: number;
  canScoreForSchool?: boolean;
  onAnswer: (guessFact: boolean) => void;
  onNextCard: () => void;
  onCopyResult: () => void;
}

export function FactOrCapTab({
  selectedSchool,
  sortedSchools,
  blitzCards,
  blitzIdx,
  blitzCompleted,
  blitzResult,
  blitzSubmitting,
  blitzWarning,
  playedIds,
  correctIds,
  streakDays,
  resetCountdown,
  copiedResult,
  schoolPointsAwarded = 0,
  canScoreForSchool = false,
  onAnswer,
  onNextCard,
  onCopyResult,
}: FactOrCapTabProps) {
  const [mode, setMode] = useState<ArenaMode>('wars');
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [lastPick, setLastPick] = useState<boolean | null>(null);
  const [localStreak, setLocalStreak] = useState(0);
  const [sharedRapid, setSharedRapid] = useState(false);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const celebratedRef = useRef(false);

  // Bonus Rapid Fire 10s state
  const [rfIdx, setRfIdx] = useState(0);
  const [rfPicked, setRfPicked] = useState<boolean | null>(null);
  const [rfCorrect, setRfCorrect] = useState(0);
  const [rfPlayed, setRfPlayed] = useState(0);
  const [rfStreak, setRfStreak] = useState(0);
  const [rfSeconds, setRfSeconds] = useState(10);
  const [rfDone, setRfDone] = useState(false);

  const activeCard = blitzCards[blitzIdx];

  // Track live streak inside Campus Wars session
  useEffect(() => {
    if (!blitzResult) return;
    if (blitzResult.correct) {
      setLocalStreak((prev) => prev + 1);
    } else {
      setLocalStreak(0);
    }
  }, [blitzResult]);

  // Reset lastPick when card advances
  useEffect(() => {
    setLastPick(null);
  }, [blitzIdx]);

  // Celebratory confetti on completing daily Campus Wars with >= 75% accuracy
  useEffect(() => {
    if (blitzCompleted && !celebratedRef.current && blitzCards.length > 0) {
      celebratedRef.current = true;
      const pct = correctIds.length / blitzCards.length;
      if (pct >= 0.75) {
        fireCelebration();
      }
    }
  }, [blitzCards.length, blitzCompleted, correctIds.length]);

  // Close mode dropdown on outside click
  useEffect(() => {
    if (!modeMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [modeMenuOpen]);

  // Rapid Fire 10-second countdown timer
  useEffect(() => {
    if (mode !== 'rapid' || rfDone || rfPicked !== null) return;
    if (rfSeconds <= 0) {
      setRfPicked(RAPID_FIRE_DECK[rfIdx].isFact ? false : true); // mark timed out as missed
      setRfPlayed((p) => p + 1);
      setRfStreak(0);
      return;
    }
    const timer = window.setTimeout(() => setRfSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [mode, rfDone, rfIdx, rfPicked, rfSeconds]);

  const handleWarsAnswer = useCallback(
    (guessFact: boolean) => {
      if (blitzSubmitting || blitzResult || !activeCard) return;
      setLastPick(guessFact);
      onAnswer(guessFact);
    },
    [activeCard, blitzResult, blitzSubmitting, onAnswer]
  );

  const handleRapidAnswer = (guessFact: boolean) => {
    if (rfPicked !== null || rfDone) return;
    const card = RAPID_FIRE_DECK[rfIdx];
    const isRight = guessFact === card.isFact;
    setRfPicked(guessFact);
    setRfPlayed((p) => p + 1);
    if (isRight) {
      setRfCorrect((c) => c + 1);
      setRfStreak((s) => s + 1);
    } else {
      setRfStreak(0);
    }
  };

  const handleNextRapid = () => {
    if (rfIdx + 1 >= RAPID_FIRE_DECK.length) {
      setRfDone(true);
      if (rfCorrect >= Math.ceil(RAPID_FIRE_DECK.length * 0.7)) {
        fireCelebration();
      }
      return;
    }
    setRfIdx((i) => i + 1);
    setRfPicked(null);
    setRfSeconds(10);
  };

  const resetRapid = () => {
    setRfIdx(0);
    setRfPicked(null);
    setRfCorrect(0);
    setRfPlayed(0);
    setRfStreak(0);
    setRfSeconds(10);
    setRfDone(false);
    setSharedRapid(false);
  };

  const copyRapidResult = async () => {
    const text = `Jotta Rapid Fire (${selectedSchool.short})\nScore: ${rfCorrect}/${RAPID_FIRE_DECK.length} (${Math.round(
      (rfCorrect / RAPID_FIRE_DECK.length) * 100
    )}%)\nPlay & beat my streak!`;
    try {
      await navigator.clipboard.writeText(text);
      setSharedRapid(true);
      window.setTimeout(() => setSharedRapid(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  // Build Top 3 Live Campus Standings (always include selectedSchool; use server-verified points)
  const topThreeStandings = useMemo(() => {
    const withDisplay = sortedSchools.map((s) => ({
      ...s,
      displayPoints: s.points,
    }));
    const sorted = [...withDisplay].sort((a, b) => b.displayPoints - a.displayPoints);
    const firstThree = sorted.slice(0, 3);
    if (firstThree.some((s) => s.id === selectedSchool.id)) {
      return firstThree;
    }
    const mine = sorted.find((s) => s.id === selectedSchool.id);
    if (!mine) return firstThree;
    return [firstThree[0], firstThree[1], mine].filter(Boolean);
  }, [selectedSchool.id, sortedSchools]);

  // Keyboard shortcuts for desktop users (F = Fact, C = Cap, Enter = Next)
  useEffect(() => {
    if (mode !== 'wars' || blitzCompleted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (!blitzResult) {
        if (event.key.toLowerCase() === 'f' || event.key === 'ArrowLeft') {
          handleWarsAnswer(true);
        } else if (event.key.toLowerCase() === 'c' || event.key === 'ArrowRight') {
          handleWarsAnswer(false);
        }
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onNextCard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [blitzCompleted, blitzResult, handleWarsAnswer, mode, onNextCard]);

  const accuracyPlayed = mode === 'rapid' ? rfPlayed : playedIds.length;
  const accuracyCorrect = mode === 'rapid' ? rfCorrect : correctIds.length;
  const accuracyPct =
    accuracyPlayed > 0 ? Math.round((accuracyCorrect / accuracyPlayed) * 100) : 0;
  const activeStreak = mode === 'rapid' ? rfStreak : localStreak || streakDays;

  const modeLabel =
    mode === 'rapid'
      ? 'Rapid Fire · 10s'
      : mode === 'standings'
        ? 'Campus Leaderboard'
        : 'Campus Wars';

  const crowdSplit = activeCard ? getCrowdSplit(activeCard, lastPick ?? undefined) : { factPct: 68, capPct: 32 };
  const rapidCard = RAPID_FIRE_DECK[rfIdx];
  const rapidCorrectPick = rfPicked !== null && rfPicked === rapidCard.isFact;

  return (
    <div className="space-y-3.5 pb-4">
      {/* 1. Compact Status Row: Streak + Reset Countdown */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-h-[30px] items-center gap-1.5 text-[12.5px] font-semibold tabular-nums text-[var(--text-secondary)]">
          <Flame className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2.2} />
          <span>{activeStreak} streak</span>
        </span>
        <span className="inline-flex min-h-[30px] items-center gap-1.5 text-[12px] font-medium tabular-nums text-[var(--text-secondary)]">
          <Clock className="h-3.5 w-3.5 text-[var(--accent-violet)]" strokeWidth={2} />
          Resets 8:00 AM · {resetCountdown}
        </span>
      </div>

      {/* 2. Mode Dropdown Selector (exact match to screenshots) */}
      <div ref={modeMenuRef} className="relative">
        <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
          Arena mode
        </label>
        <button
          type="button"
          onClick={() => setModeMenuOpen((open) => !open)}
          aria-expanded={modeMenuOpen}
          aria-haspopup="menu"
          className="flex h-11 w-full items-center justify-between rounded-[14px] border-[1.5px] px-4 text-left font-heading text-[14px] font-bold transition-colors"
          style={{
            backgroundColor: 'var(--dropdown-bar-bg)',
            color: 'var(--dropdown-bar-fg)',
            borderColor: 'var(--dropdown-bar-border)',
          }}
        >
          <span>{modeLabel}</span>
          <ChevronDown
            className={`h-4 w-4 opacity-80 transition-transform duration-150 ${
              modeMenuOpen ? 'rotate-180' : ''
            }`}
            strokeWidth={2.4}
          />
        </button>

        {modeMenuOpen && (
          <div
            role="menu"
            className="jotta-dropdown-in absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 jotta-sheen-surface"
          >
            {(
              [
                { id: 'wars', label: 'Campus Wars', sub: 'Daily ranked questions' },
                { id: 'rapid', label: 'Rapid Fire · 10s', sub: 'Bonus timed sprint' },
                { id: 'standings', label: 'Campus Leaderboard', sub: 'Full school rankings' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setMode(opt.id);
                  setModeMenuOpen(false);
                }}
                className="flex min-h-[48px] w-full items-center justify-between px-4 py-2 text-left hover:bg-[var(--bg-surface-sub)]"
              >
                <div>
                  <p className="font-heading text-[13.5px] font-bold text-[var(--text-primary)]">
                    {opt.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">{opt.sub}</p>
                </div>
                {mode === opt.id && (
                  <Check className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.5} />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3. Live Campus Standings (3 side-by-side university tiles) */}
      <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-[13px] font-bold text-[var(--accent-cyan)]">
            Live Campus Standings
          </h2>
          <span className="text-[12px] font-semibold tabular-nums text-[var(--accent-violet)]">
            {mode === 'rapid'
              ? `Practice · ${rfCorrect}/${RAPID_FIRE_DECK.length}`
              : canScoreForSchool
                ? `+${schoolPointsAwarded} pts added`
                : 'Practice · Sign in to score'}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {topThreeStandings.map((school) => {
            const isMine = school.id === selectedSchool.id;
            return (
              <div
                key={school.id}
                className={`rounded-[12px] border px-2.5 py-2.5 transition-colors ${
                  isMine
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                }`}
              >
                <p className="truncate font-heading text-[11.5px] font-bold text-[var(--text-primary)]">
                  {school.short}
                </p>
                <p
                  className={`mt-0.5 text-[14px] font-bold tabular-nums leading-tight ${
                    isMine ? 'text-[var(--accent-cyan)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {school.displayPoints.toLocaleString()}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* === MODE 3: FULL LEADERBOARD === */}
      {mode === 'standings' ? (
        <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-heading text-[15px] font-extrabold text-[var(--text-primary)]">
              Top Universities
            </h3>
            <span className="text-[11.5px] font-semibold text-[var(--accent-violet)]">
              Live rankings
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {sortedSchools.slice(0, 8).map((school, idx) => {
              const isMine = school.id === selectedSchool.id;
              const pts = school.points;
              return (
                <div
                  key={school.id}
                  className={`flex items-center justify-between rounded-[12px] border px-3.5 py-3 text-[13px] ${
                    isMine
                      ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`w-6 font-heading text-[13.5px] font-extrabold tabular-nums ${
                        idx === 0
                          ? 'text-[var(--accent-cyan)]'
                          : idx === 1
                            ? 'text-[var(--accent-violet)]'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-heading font-bold text-[var(--text-primary)]">
                        {school.short}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {school.name}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-heading text-[13.5px] font-extrabold tabular-nums text-[var(--text-primary)]">
                    {pts.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : mode === 'rapid' ? (
        /* === MODE 2: BONUS RAPID FIRE 10s SPRINT === */
        rfDone ? (
          <div className="space-y-3">
            <section className="rounded-[20px] border border-[var(--accent-positive)] bg-[var(--bg-surface)] p-5 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
                <Trophy className="h-6 w-6" strokeWidth={2.2} />
              </span>
              <h3 className="mt-3 font-heading text-[20px] font-extrabold text-[var(--text-primary)]">
                Sprint Complete!
              </h3>
              <p className="mt-1 font-heading text-[26px] font-extrabold tabular-nums text-[var(--accent-cyan)]">
                {rfCorrect} / {RAPID_FIRE_DECK.length}
              </p>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                Bonus practice round finished — zero limit on replays!
              </p>
            </section>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void copyRapidResult()}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-heading text-[13.5px] font-bold text-[var(--text-primary)]"
              >
                {sharedRapid ? <Check className="h-4 w-4 text-[var(--accent-positive)]" /> : <Share2 className="h-4 w-4" />}
                {sharedRapid ? 'Copied!' : 'Share result'}
              </button>
              <button
                type="button"
                onClick={resetRapid}
                className="jotta-btn-cyan flex min-h-[48px] items-center justify-center gap-2 rounded-full font-heading text-[13.5px] font-extrabold"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2.4} />
                Play again
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <section
              key={rapidCard.id}
              className={`jotta-card-swap jotta-sheen-surface rounded-[20px] border-[1.5px] bg-[var(--bg-surface)] p-5 transition-colors duration-200 ${
                rfPicked === null
                  ? 'border-[var(--border-hairline)]'
                  : rapidCorrectPick
                    ? 'border-[var(--accent-positive)]'
                    : 'border-[var(--accent-violet)]'
              }`}
            >
              {/* Shrinking 10s timer bar (GPU scaleX) */}
              <div className="mb-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-sub)]">
                <div
                  className="h-full w-full origin-left rounded-full bg-[var(--accent-cyan)] transition-transform duration-700 ease-linear"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, rfSeconds / 10))})` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-7 items-center rounded-full bg-[var(--accent-cyan-tint)] px-3 font-heading text-[11.5px] font-bold text-[var(--accent-cyan)]">
                  {rapidCard.tag}
                </span>
                {rfPicked === null ? (
                  <span className="inline-flex h-7 items-center gap-1 rounded-full bg-[var(--bg-surface-sub)] px-2.5 text-[12px] font-bold tabular-nums text-[var(--text-primary)]">
                    <Zap className="h-3 w-3 text-[var(--accent-cyan)]" />
                    {rfSeconds}s
                  </span>
                ) : (
                  <span
                    className={`inline-flex h-7 items-center rounded-full px-3 font-heading text-[11.5px] font-bold text-white ${
                      rapidCorrectPick ? 'bg-[var(--accent-positive)]' : 'bg-[var(--accent-violet)]'
                    }`}
                  >
                    {rapidCorrectPick ? 'Spot on' : 'Missed'}
                  </span>
                )}
              </div>

              <p className="mt-4 font-heading text-[20px] font-bold leading-[1.34] tracking-[-0.02em] text-[var(--text-primary)]">
                &ldquo;{rapidCard.statement}&rdquo;
              </p>

              {rfPicked !== null && (
                <div className="jotta-slide-up mt-5 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[12.5px] font-bold tabular-nums">
                      <span className="text-[var(--accent-cyan)]">Fact {rapidCard.factPct}%</span>
                      <span className="text-[var(--accent-violet)]">
                        Cap {100 - rapidCard.factPct}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex h-[8px] w-full overflow-hidden rounded-full bg-[var(--accent-violet)]">
                      <div
                        className="h-full w-full origin-left bg-[var(--accent-cyan)] transition-transform duration-300 ease-out"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, rapidCard.factPct / 100))})` }}
                      />
                    </div>
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                    {rapidCard.explanation}
                  </div>
                </div>
              )}
            </section>

            {rfPicked === null ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleRapidAnswer(true)}
                  className="jotta-btn-cyan min-h-[50px] rounded-full font-heading text-[14.5px] font-extrabold"
                >
                  Fact
                </button>
                <button
                  type="button"
                  onClick={() => handleRapidAnswer(false)}
                  className="jotta-btn-violet min-h-[50px] rounded-full font-heading text-[14.5px] font-extrabold"
                >
                  Cap
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void copyRapidResult()}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-heading text-[13.5px] font-bold text-[var(--text-primary)]"
                >
                  <Share2 className="h-4 w-4" />
                  {sharedRapid ? 'Copied!' : 'Share result'}
                </button>
                <button
                  type="button"
                  onClick={handleNextRapid}
                  className="jotta-btn-cyan min-h-[48px] rounded-full font-heading text-[14px] font-extrabold"
                >
                  {rfIdx + 1 >= RAPID_FIRE_DECK.length ? 'See score' : 'Next card'}
                </button>
              </div>
            )}
          </div>
        )
      ) : blitzCompleted ? (
        /* === MODE 1 COMPLETED: DAILY SUMMARY + RAPID FIRE UPSELL === */
        <div className="space-y-3.5">
          <section className="rounded-[20px] border border-[var(--accent-positive)] bg-[var(--bg-surface)] p-5 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <Trophy className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <h3 className="mt-3 font-heading text-[21px] font-extrabold text-[var(--text-primary)]">
              Daily set complete!
            </h3>
            <p className="mt-1 font-heading text-[26px] font-extrabold tabular-nums text-[var(--accent-cyan)]">
              {correctIds.length} / {blitzCards.length} Correct
            </p>
            <p className="mt-1 text-[13px] tabular-nums text-[var(--text-secondary)]">
              {canScoreForSchool
                ? `+${schoolPointsAwarded} pts added for ${selectedSchool.short}`
                : `Sign in to score points for ${selectedSchool.short} on Campus Wars`}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onCopyResult}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] font-heading text-[13px] font-bold text-[var(--text-primary)]"
              >
                {copiedResult ? (
                  <Check className="h-4 w-4 text-[var(--accent-positive)]" strokeWidth={2.5} />
                ) : (
                  <Share2 className="h-4 w-4" strokeWidth={2.2} />
                )}
                {copiedResult ? 'Copied!' : 'Share result'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetRapid();
                  setMode('rapid');
                }}
                className="jotta-btn-cyan flex min-h-[48px] items-center justify-center gap-1.5 rounded-full font-heading text-[13px] font-extrabold"
              >
                <Zap className="h-4 w-4 fill-current" />
                Rapid Fire
              </button>
            </div>
          </section>

          {/* Answer Breakdown */}
          <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <h4 className="font-heading text-[14px] font-extrabold text-[var(--text-primary)]">
              Recap & explanations
            </h4>
            <div className="mt-2.5 space-y-2">
              {blitzCards
                .filter((c) => playedIds.includes(c.id))
                .map((card) => {
                  const wasRight = correctIds.includes(card.id);
                  return (
                    <article
                      key={card.id}
                      className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
                    >
                      <p className="text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                        {card.statement}
                      </p>
                      <p
                        className={`mt-1 text-[11.5px] font-bold ${
                          wasRight ? 'text-[var(--accent-positive)]' : 'text-[var(--accent-violet)]'
                        }`}
                      >
                        {card.isFact ? 'Fact' : 'Cap'} ·{' '}
                        {wasRight ? `Spot on (+${BLITZ_POINTS_PER_CORRECT})` : 'Missed'}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                        {wasRight ? card.rightMsg : card.wrongMsg}
                      </p>
                    </article>
                  );
                })}
            </div>
          </section>
        </div>
      ) : (
        /* === MODE 1 ACTIVE: CAMPUS WARS CARD (EXACT MATCH TO ALL 4 SCREENSHOTS) === */
        <div className="space-y-3.5">
          {/* Crisp progress dots */}
          <div className="flex items-center gap-1.5 px-0.5" aria-label="Question progress">
            {blitzCards.map((card, i) => {
              const isPlayed = playedIds.includes(card.id);
              const isRight = correctIds.includes(card.id);
              const isCurrent = i === blitzIdx;
              return (
                <span
                  key={card.id}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    isPlayed
                      ? isRight
                        ? 'bg-[var(--accent-cyan)]'
                        : 'bg-[var(--accent-violet)]'
                      : isCurrent
                        ? 'bg-[var(--text-primary)]/45'
                        : 'bg-[var(--bg-surface-sub)]'
                  }`}
                />
              );
            })}
          </div>

          {/* Statement Card */}
          <section
            key={activeCard?.id ?? blitzIdx}
            className={`jotta-card-swap jotta-sheen-surface rounded-[20px] border-[1.5px] bg-[var(--bg-surface)] p-5 transition-colors duration-200 ${
              !blitzResult
                ? 'border-[var(--border-hairline)]'
                : blitzResult.correct
                  ? 'border-[var(--accent-positive)]'
                  : 'border-[var(--accent-violet)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-7 items-center rounded-full bg-[var(--accent-cyan-tint)] px-3 font-heading text-[11.5px] font-bold text-[var(--accent-cyan)]">
                {activeCard?.tag.split('•')[0].trim() ?? 'Campus Lore'}
              </span>

              {blitzResult ? (
                <span
                  className={`inline-flex h-7 items-center rounded-full px-3 font-heading text-[11.5px] font-bold leading-none text-white ${
                    blitzResult.correct
                      ? 'bg-[var(--accent-positive)]'
                      : 'bg-[var(--accent-violet)]'
                  }`}
                >
                  {blitzResult.correct ? 'Spot on' : 'Missed'}
                </span>
              ) : (
                <span className="text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]">
                  {blitzIdx + 1} / {blitzCards.length}
                </span>
              )}
            </div>

            <p className="mt-4 font-heading text-[21px] font-bold leading-[1.32] tracking-[-0.02em] text-[var(--text-primary)]">
              &ldquo;{activeCard?.statement}&rdquo;
            </p>

            {/* Revealed Crowd Split Bar + Explanation Box */}
            {blitzResult && (
              <div className="jotta-slide-up mt-5 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-[12.5px] font-bold tabular-nums">
                    <span className="text-[var(--accent-cyan)]">
                      Fact {crowdSplit.factPct}%
                    </span>
                    <span className="text-[var(--accent-violet)]">
                      Cap {crowdSplit.capPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-[8px] w-full overflow-hidden rounded-full bg-[var(--accent-violet)]">
                    <div
                      className="h-full w-full origin-left bg-[var(--accent-cyan)] transition-transform duration-300 ease-out"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, crowdSplit.factPct / 100))})` }}
                    />
                  </div>
                </div>

                <div className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                  {blitzResult.msg}
                </div>
              </div>
            )}
          </section>

          {/* Action Buttons below statement card */}
          {!blitzResult ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleWarsAnswer(true)}
                disabled={blitzSubmitting}
                className="jotta-btn-cyan min-h-[50px] rounded-full font-heading text-[15px] font-extrabold disabled:opacity-60"
              >
                Fact
              </button>
              <button
                type="button"
                onClick={() => handleWarsAnswer(false)}
                disabled={blitzSubmitting}
                className="jotta-btn-violet min-h-[50px] rounded-full font-heading text-[15px] font-extrabold disabled:opacity-60"
              >
                Cap
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onCopyResult}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] font-heading text-[13.5px] font-bold text-[var(--text-primary)] transition-transform active:scale-[0.98]"
              >
                {copiedResult ? (
                  <Check className="h-4 w-4 text-[var(--accent-positive)]" strokeWidth={2.5} />
                ) : (
                  <Share2 className="h-4 w-4" strokeWidth={2.2} />
                )}
                {copiedResult ? 'Copied!' : 'Share result'}
              </button>
              <button
                type="button"
                onClick={onNextCard}
                className="jotta-btn-cyan min-h-[48px] rounded-full font-heading text-[14px] font-extrabold"
              >
                {playedIds.length >= blitzCards.length ? 'Finish round' : 'Next card'}
              </button>
            </div>
          )}

          {blitzWarning && (
            <p role="status" className="text-center text-xs font-semibold text-[var(--accent-violet)]">
              {blitzWarning}
            </p>
          )}
        </div>
      )}

      {/* 4. Bottom Accuracy & Streak Footer Row (exact match to all 4 screenshots) */}
      <footer className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[12.5px] font-medium tabular-nums text-[var(--text-secondary)]">
        <span>
          Accuracy: {accuracyCorrect}/{accuracyPlayed} ({accuracyPct}%)
        </span>
        <span>Streak: {activeStreak}</span>
      </footer>
    </div>
  );
}
