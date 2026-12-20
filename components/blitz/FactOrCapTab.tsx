'use client';

import { Check, Clock, Share2, Shield, Trophy, X, Zap } from 'lucide-react';
import type { BlitzCard, School } from '@/components/shell/types';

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
  shieldPercent,
  resetCountdown,
  copiedResult,
  onAnswer,
  onNextCard,
  onCopyResult,
}: FactOrCapTabProps) {
  const rivalSchool =
    sortedSchools.find((s) => s.id !== selectedSchool.id) ?? {
      id: 'rival',
      short: 'OAU',
      name: 'Obafemi Awolowo University',
      points: Math.max(100, selectedSchool.points - 80),
      badgeColor: '#A78BFA',
    };

  const sessionBonus = correctIds.length * 50;
  const userScore = selectedSchool.points + sessionBonus;
  const rivalScore = Math.max(1, rivalSchool.points);
  const totalBattle = Math.max(1, userScore + rivalScore);
  const userShare = Math.min(82, Math.max(18, Math.round((userScore / totalBattle) * 100)));

  const currentCard = blitzCards[blitzIdx];

  return (
    <div className="space-y-3 pb-4">
      {/* 1. Top Status & Reset Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2.5 text-[11px] font-bold tabular-nums text-[var(--accent-cyan)]">
            <Zap className="h-3.5 w-3.5 fill-current" strokeWidth={2} />
            {streakDays}d Streak
          </span>
          <span className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2.5 text-[11px] font-bold tabular-nums text-[var(--accent-violet)]">
            <Shield className="h-3.5 w-3.5" strokeWidth={2} />
            Shield {shieldPercent}%
          </span>
        </div>

        <span
          aria-live="polite"
          className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-bold tabular-nums text-[var(--text-secondary)]"
        >
          <Clock className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2} />
          Resets 8:00 AM · {resetCountdown}
        </span>
      </div>

      {/* 2. Live Campus Wars Tug-of-War Card */}
      <section className="rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="jotta-pulse-dot h-2 w-2 rounded-full bg-[var(--accent-cyan)]" />
            <h2 className="font-heading text-sm font-extrabold text-[var(--text-primary)]">
              {selectedSchool.short} vs {rivalSchool.short}
            </h2>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
            142 playing
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs font-extrabold tabular-nums">
          <span className="text-[var(--accent-cyan)]">
            {selectedSchool.short} · {userScore.toLocaleString()}
          </span>
          <span className="text-[var(--accent-violet)]">
            {rivalScore.toLocaleString()} · {rivalSchool.short}
          </span>
        </div>

        {/* 10px animated tug-of-war bar */}
        <div className="mt-2 flex h-[10px] w-full overflow-hidden rounded-full bg-[var(--accent-violet)]">
          <div
            className="h-full bg-[var(--accent-cyan)] transition-all duration-300 ease-out"
            style={{ width: `${userShare}%` }}
          />
        </div>
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          Every right answer pushes {selectedSchool.short} ahead (+50 PTS).
        </p>
      </section>

      {/* 3. Completion Screen OR Active Quiz Card */}
      {blitzCompleted ? (
        <div className="space-y-3">
          <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <Trophy className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <h2 className="mt-3 font-heading text-xl font-extrabold text-[var(--text-primary)]">
              Done for Today!
            </h2>
            <p className="mt-1 font-heading text-2xl font-extrabold tabular-nums text-[var(--accent-cyan)]">
              {correctIds.length} / {blitzCards.length} Correct
            </p>
            <p className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              +{sessionBonus} PTS contributed to {selectedSchool.short}
            </p>

            <button
              type="button"
              onClick={onCopyResult}
              className="jotta-btn-cyan mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl font-heading text-sm font-extrabold"
            >
              {copiedResult ? (
                <Check className="h-4 w-4" strokeWidth={2.6} />
              ) : (
                <Share2 className="h-4 w-4" strokeWidth={2.2} />
              )}
              {copiedResult ? 'Score Card Copied!' : 'Share Score on WhatsApp'}
            </button>
          </section>

          {/* Top 6 University Leaderboard */}
          <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <h3 className="font-heading text-sm font-extrabold text-[var(--text-primary)]">
              Top 6 University Leaderboard
            </h3>
            <div className="mt-3 space-y-2">
              {sortedSchools.slice(0, 6).map((school, index) => {
                const isMine = school.id === selectedSchool.id;
                const displayPoints = isMine ? userScore : school.points;
                return (
                  <div
                    key={school.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                      isMine
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-heading text-sm font-extrabold tabular-nums ${
                          index === 0 ? 'text-[var(--accent-cyan)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        #{index + 1}
                      </span>
                      <span className="font-bold text-[var(--text-primary)]">{school.short}</span>
                    </div>
                    <span className="font-heading font-extrabold tabular-nums text-[var(--text-primary)]">
                      {displayPoints.toLocaleString()} pts
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Answer Breakdown */}
          <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <h3 className="font-heading text-sm font-extrabold text-[var(--text-primary)]">
              Answer Breakdown
            </h3>
            <div className="mt-3 space-y-2">
              {blitzCards
                .filter((c) => playedIds.includes(c.id))
                .map((card) => {
                  const wasCorrect = correctIds.includes(card.id);
                  return (
                    <article
                      key={card.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
                    >
                      <p className="text-xs font-semibold leading-relaxed text-[var(--text-primary)]">
                        {card.statement}
                      </p>
                      <p
                        className={`mt-1.5 text-[11px] font-bold ${
                          wasCorrect ? 'text-[var(--accent-cyan)]' : 'text-[var(--accent-violet)]'
                        }`}
                      >
                        {card.isFact ? 'FACT' : 'CAP'} · {wasCorrect ? 'Correct (+50)' : 'Review'}
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {wasCorrect ? card.rightMsg : card.wrongMsg}
                      </p>
                    </article>
                  );
                })}
            </div>
          </section>
        </div>
      ) : (
        <section className="space-y-4 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--accent-violet)]">
              {currentCard?.tag ?? 'GST 101'} · +50 PTS
            </span>
            <span className="text-xs font-bold tabular-nums text-[var(--text-secondary)]">
              {blitzIdx + 1} / {blitzCards.length}
            </span>
          </div>

          <p className="font-heading text-[18px] font-bold leading-snug text-[var(--text-primary)]">
            &ldquo;{currentCard?.statement}&rdquo;
          </p>

          {!blitzResult ? (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onAnswer(true)}
                disabled={blitzSubmitting}
                className="jotta-btn-cyan flex h-[54px] items-center justify-center gap-2 rounded-2xl font-heading text-sm font-extrabold uppercase tracking-wide disabled:opacity-60"
              >
                <Check className="h-5 w-5" strokeWidth={2.6} />
                Fact
              </button>
              <button
                type="button"
                onClick={() => onAnswer(false)}
                disabled={blitzSubmitting}
                className="jotta-btn-violet flex h-[54px] items-center justify-center gap-2 rounded-2xl font-heading text-sm font-extrabold uppercase tracking-wide disabled:opacity-60"
              >
                <X className="h-5 w-5" strokeWidth={2.6} />
                Cap
              </button>
            </div>
          ) : (
            <div className="jotta-slide-up space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4">
              <p
                className={`text-xs font-extrabold uppercase tracking-wider ${
                  blitzResult.correct ? 'text-[var(--accent-cyan)]' : 'text-[var(--accent-violet)]'
                }`}
              >
                {blitzResult.correct ? 'Correct · +50 PTS' : 'Not quite · Keep going'}
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">{blitzResult.msg}</p>
              <button
                type="button"
                onClick={onNextCard}
                className="jotta-btn-cyan min-h-[44px] w-full rounded-xl font-heading text-xs font-extrabold"
              >
                {playedIds.length >= blitzCards.length
                  ? 'See Final Leaderboard →'
                  : 'Next Question →'}
              </button>
            </div>
          )}

          {blitzWarning && (
            <p role="status" className="text-xs font-semibold text-[var(--accent-violet)]">
              {blitzWarning}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
