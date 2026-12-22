'use client';

import React, { useEffect, useRef, useState } from 'react';
import { GraduationCap, LoaderCircle, Send, X } from 'lucide-react';
import { renderInlineText } from '@/lib/reader/inlineText';

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

interface AskJottaSheetProps {
  open: boolean;
  courseCode: string;
  topicTitle: string;
  sectionTitle: string;
  excerpt: string;
  initialPrompt?: string;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  { label: 'Explain simpler', mode: 'SIMPLE_ANALOGY', text: 'Explain this section in plain, simple words with one quick everyday analogy.' },
  { label: 'Exam trap', mode: 'EXAM_TRAP', text: 'What is the main exam trap or common mistake students make on this section?' },
  { label: 'Worked example', mode: 'EXAMPLE', text: 'Give me one clear worked example or real-life Nigerian scenario for this.' },
  { label: 'Quiz me', mode: 'MINI_QUIZ', text: 'Ask me one short multiple-choice question to test if I truly understand this section (wait for my answer).' },
] as const;

export function AskJottaSheet({
  open,
  courseCode,
  topicTitle,
  sectionTitle,
  excerpt,
  initialPrompt,
  onClose,
}: AskJottaSheetProps) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const firedInitialRef = useRef<string | null>(null);

  const sendMessage = async (question: string, mode = 'TUTOR') => {
    const clean = question.trim();
    if (!clean || loading) return;
    setError('');
    const historySnapshot = messages.slice(-6);
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/topics/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          mode,
          courseCode,
          topicTitle,
          sectionTitle,
          excerpt: excerpt.slice(0, 2400),
          history: historySnapshot,
        }),
      });
      const rawText = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { reply?: string; error?: string };
      } catch {
        throw new Error(
          res.status === 504
            ? 'Jotta Tutor took too long to reply. Please try again.'
            : 'Jotta Tutor hit a temporary server error. Please try again in a moment.'
        );
      }
      if (!res.ok || !data.reply) {
        throw new Error(data.error ?? 'Could not reach Jotta Tutor right now.');
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply! }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach Jotta Tutor.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialPrompt && firedInitialRef.current !== initialPrompt) {
      firedInitialRef.current = initialPrompt;
      void sendMessage(initialPrompt, 'TUTOR');
    }
    if (!open) {
      firedInitialRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPrompt]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ask Jotta Tutor"
    >
      <div
        className="jotta-slide-up flex h-[78vh] max-h-[680px] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
                <GraduationCap className="h-4 w-4" strokeWidth={2.2} />
              </span>
              <h3 className="font-heading text-sm font-extrabold">Ask Jotta</h3>
            </div>
            <p className="mt-1 truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {courseCode} · {sectionTitle || topicTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Jotta"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Conversation */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.length === 0 && !loading && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                Stuck on this page? Tap a shortcut below or ask anything about{' '}
                <strong className="text-[var(--text-primary)]">{sectionTitle || topicTitle}</strong>.
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => void sendMessage(chip.text, chip.mode)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--accent-cyan)]"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ${
                  msg.role === 'user'
                    ? 'whitespace-pre-wrap bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'space-y-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                }`}
              >
                {msg.role === 'user'
                  ? msg.text
                  : msg.text
                      .split(/\n{2,}/)
                      .map((para) => para.trim())
                      .filter(Boolean)
                      .map((para, pIdx) => {
                        const lines = para.split(/\r?\n/).filter(Boolean);
                        const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
                        if (isBulletList) {
                          return (
                            <ul key={pIdx} className="space-y-1.5 pl-1">
                              {lines.map((line, lIdx) => (
                                <li key={lIdx} className="flex items-start gap-2">
                                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
                                  <span>{renderInlineText(line.replace(/^\s*[-*•]\s+/, ''))}</span>
                                </li>
                              ))}
                            </ul>
                          );
                        }
                        return (
                          <p key={pIdx} className="whitespace-pre-line">
                            {lines.map((line, lIdx) => (
                              <React.Fragment key={lIdx}>
                                {lIdx > 0 && <br />}
                                {renderInlineText(line.replace(/^\s*[-*•]\s+/, '• '))}
                              </React.Fragment>
                            ))}
                          </p>
                        );
                      })}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
              Thinking through this clearly…
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500">
              {error}
            </p>
          )}
        </div>

        {/* Quick follow-up chips once chat started */}
        {messages.length > 0 && !loading && (
          <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
            {QUICK_PROMPTS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => void sendMessage(chip.text, chip.mode)}
                className="shrink-0 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-primary)]"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input, 'TUTOR');
          }}
          className="flex items-center gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={700}
            placeholder="Ask a follow-up question…"
            className="h-10 flex-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send question"
            className="jotta-btn-cyan flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
          >
            <Send className="h-4 w-4" strokeWidth={2.2} />
          </button>
        </form>
      </div>
    </div>
  );
}
