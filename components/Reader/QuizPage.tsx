'use client';

import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { QuizItem } from '@/lib/reader/paginateTopic';
import { renderInlineText } from '@/lib/reader/inlineText';

interface QuizPageProps {
  questions: QuizItem[];
  isDarkMode?: boolean;
  onAnswer?: (qIndex: number, item: QuizItem, isCorrect: boolean) => void;
  onScoreChange?: (score: number, totalItems: number, allAnswered: boolean) => void;
}

export function QuizPage({ questions, onAnswer, onScoreChange }: QuizPageProps) {
  const [selected, setSelected] = useState<Record<number, number>>({});

  const answeredCount = Object.keys(selected).length;
  const correctCount = questions.reduce(
    (sum, item, idx) => (selected[idx] === item.answer ? sum + 1 : sum),
    0
  );
  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const handleSelect = (qIndex: number, optIndex: number) => {
    if (selected[qIndex] !== undefined) return;
    const nextSelected = { ...selected, [qIndex]: optIndex };
    setSelected(nextSelected);
    const item = questions[qIndex];
    if (item && onAnswer) {
      onAnswer(qIndex, item, optIndex === item.answer);
    }
    if (onScoreChange && questions.length > 0) {
      const nextCorrect = questions.reduce(
        (sum, q, idx) => (nextSelected[idx] === q.answer ? sum + 1 : sum),
        0
      );
      const nextAllAnswered = Object.keys(nextSelected).length === questions.length;
      onScoreChange(nextCorrect, questions.length, nextAllAnswered);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="h-6 w-1 rounded-full bg-[var(--accent-cyan)]" />
          <h2 className="font-heading text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Practice Questions
          </h2>
        </div>
        <span className="rounded-full bg-[var(--accent-cyan-tint)] px-3 py-1 text-xs font-bold tabular-nums text-[var(--accent-cyan)]">
          {answeredCount} / {questions.length}
        </span>
      </div>

      {allAnswered && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-tint)] p-4 text-[var(--text-primary)]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
              Quiz Complete
            </p>
            <p className="mt-1 font-heading text-lg font-bold tabular-nums">
              You scored {correctCount} out of {questions.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelected({})}
            className="jotta-btn-cyan inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
            Retry
          </button>
        </div>
      )}

      <div className="space-y-4">
        {questions.map((item, qIndex) => {
          const picked = selected[qIndex];
          const hasPicked = picked !== undefined;

          return (
            <section
              key={qIndex}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5"
            >
              <p className="text-[15px] font-semibold leading-relaxed text-[var(--text-primary)]">
                <span className="mr-1.5 font-heading font-bold text-[var(--accent-cyan)]">
                  Q{qIndex + 1}.
                </span>
                {renderInlineText(item.question)}
              </p>

              <div className="mt-3.5 space-y-2">
                {item.options.map((option, optIndex) => {
                  const isSelected = picked === optIndex;
                  const isCorrectOption = item.answer === optIndex;
                  const letter = String.fromCharCode(65 + optIndex);

                  let optionStyle =
                    'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)] hover:border-[var(--accent-cyan)]/50';

                  if (hasPicked) {
                    if (isCorrectOption) {
                      optionStyle =
                        'border-[var(--accent-positive)]/60 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]';
                    } else if (isSelected) {
                      optionStyle =
                        'border-rose-500/60 bg-rose-500/12 text-[var(--text-primary)]';
                    } else {
                      optionStyle =
                        'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-65';
                    }
                  }

                  return (
                    <button
                      key={optIndex}
                      type="button"
                      disabled={hasPicked}
                      onClick={() => handleSelect(qIndex, optIndex)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors ${optionStyle}`}
                    >
                      <span className="flex items-start gap-2.5">
                        <span className="pt-0.5 font-heading text-xs font-bold opacity-75">
                          {letter}.
                        </span>
                        <span className="leading-snug">{renderInlineText(option)}</span>
                      </span>
                      {hasPicked && isCorrectOption && (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[var(--accent-positive)]"
                          strokeWidth={2.2}
                        />
                      )}
                      {hasPicked && isSelected && !isCorrectOption && (
                        <XCircle
                          className="h-4 w-4 shrink-0 text-rose-500"
                          strokeWidth={2.2}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasPicked && (
                <p
                  role="status"
                  aria-live="polite"
                  className={`mt-3 text-sm font-bold ${
                    picked === item.answer ? 'text-[var(--accent-positive)]' : 'text-rose-500'
                  }`}
                >
                  {picked === item.answer ? 'Correct' : 'Incorrect'}
                </p>
              )}

              {hasPicked && item.why && (
                <div className="mt-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-bold text-[var(--accent-cyan)]">Explanation: </span>
                  {renderInlineText(item.why)}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
