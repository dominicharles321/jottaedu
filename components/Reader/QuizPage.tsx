'use client';

import React, { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { QuizItem } from '@/lib/reader/paginateTopic';

interface QuizPageProps {
  questions: QuizItem[];
  isDarkMode: boolean;
}

export function QuizPage({ questions, isDarkMode }: QuizPageProps) {
  const [selected, setSelected] = useState<Record<number, number>>({});

  const answeredCount = Object.keys(selected).length;
  const correctCount = questions.reduce(
    (sum, item, idx) => (selected[idx] === item.answer ? sum + 1 : sum),
    0
  );
  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const handleSelect = (qIndex: number, optIndex: number) => {
    if (selected[qIndex] !== undefined) return;
    setSelected((prev) => ({ ...prev, [qIndex]: optIndex }));
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-6 w-1 rounded-full ${
              isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
            }`}
          />
          <h2
            className={`font-heading text-xl font-bold tracking-tight ${
              isDarkMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]'
            }`}
          >
            Practice Questions
          </h2>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
            isDarkMode
              ? 'bg-[#16181D] text-[#00D6C9]'
              : 'bg-[#ECFDF5] text-[#059669]'
          }`}
        >
          {answeredCount} / {questions.length}
        </span>
      </div>

      {allAnswered && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
            isDarkMode
              ? 'border-[#1E3A2F] bg-[#142A1C] text-[#F8FAFC]'
              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#0F172A]'
          }`}
        >
          <div>
            <p
              className={`text-xs font-bold uppercase tracking-wider ${
                isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
              }`}
            >
              Quiz Complete
            </p>
            <p className="mt-1 font-heading text-lg font-bold tabular-nums">
              You scored {correctCount} out of {questions.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelected({})}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
              isDarkMode
                ? 'bg-[#4ADE80] text-[#052E16]'
                : 'bg-[#059669] text-white'
            }`}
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
              className={`rounded-2xl border p-4 sm:p-5 ${
                isDarkMode
                  ? 'border-[#22252C] bg-[#0D0E12]'
                  : 'border-[#E2E5EC] bg-white'
              }`}
            >
              <p
                className={`text-[15px] font-semibold leading-relaxed ${
                  isDarkMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]'
                }`}
              >
                <span
                  className={`mr-1.5 font-heading font-bold ${
                    isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
                  }`}
                >
                  Q{qIndex + 1}.
                </span>
                {item.question}
              </p>

              <div className="mt-3.5 space-y-2">
                {item.options.map((option, optIndex) => {
                  const isSelected = picked === optIndex;
                  const isCorrectOption = item.answer === optIndex;
                  const letter = String.fromCharCode(65 + optIndex);

                  let optionStyle = isDarkMode
                    ? 'border-[#22252C] bg-[#16181D] text-[#E2E6ED] hover:border-[#3A4150]'
                    : 'border-[#E2E5EC] bg-[#F4F5F8] text-[#1F242D] hover:border-[#CBD5E1]';

                  if (hasPicked) {
                    if (isCorrectOption) {
                      optionStyle = isDarkMode
                        ? 'border-[#B6FF55]/50 bg-[#212613] text-[#F8FAFC]'
                        : 'border-[#16A34A]/40 bg-[#DCFCE7] text-[#0F172A]';
                    } else if (isSelected) {
                      optionStyle = isDarkMode
                        ? 'border-[#FF5364]/50 bg-[#2A1519] text-[#F8FAFC]'
                        : 'border-[#DC2626]/40 bg-[#FEE2E2] text-[#0F172A]';
                    } else {
                      optionStyle = isDarkMode
                        ? 'border-[#22252C] bg-[#0D0E12] text-[#6B7280] opacity-65'
                        : 'border-[#E2E5EC] bg-[#F4F5F8] text-[#6B7280] opacity-65';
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
                        <span className="font-heading text-xs font-bold opacity-75 pt-0.5">
                          {letter}.
                        </span>
                        <span className="leading-snug">{option}</span>
                      </span>
                      {hasPicked && isCorrectOption && (
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 ${
                            isDarkMode ? 'text-[#B6FF55]' : 'text-[#16A34A]'
                          }`}
                          strokeWidth={2}
                        />
                      )}
                      {hasPicked && isSelected && !isCorrectOption && (
                        <XCircle
                          className={`h-4 w-4 shrink-0 ${
                            isDarkMode ? 'text-[#FF5364]' : 'text-[#DC2626]'
                          }`}
                          strokeWidth={2}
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
                    picked === item.answer
                      ? isDarkMode
                        ? 'text-[#B6FF55]'
                        : 'text-[#15803D]'
                      : isDarkMode
                        ? 'text-[#FF7A88]'
                        : 'text-[#B91C1C]'
                  }`}
                >
                  {picked === item.answer ? 'Correct' : 'Incorrect'}
                </p>
              )}

              {hasPicked && item.why && (
                <div
                  className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    isDarkMode
                      ? 'bg-[#16181D] text-[#A1A8B3]'
                      : 'bg-[#EBEDF2] text-[#4B5563]'
                  }`}
                >
                  <span
                    className={`font-bold ${
                      isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
                    }`}
                  >
                    Explanation:{' '}
                  </span>
                  {item.why}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
