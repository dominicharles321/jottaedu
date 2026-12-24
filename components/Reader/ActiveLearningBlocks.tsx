'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  HelpCircle,
  ListChecks,
  LoaderCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { renderInlineText } from '@/lib/reader/inlineText';
import {
  buildChalkboardStepSpeech,
  type FadedPracticeData,
  type PauseWhyData,
  type WorkedStepsData,
} from '@/lib/reader/lectureBlocks';
import { stripMarkdownForSpeech } from '@/lib/reader/speechPages';

export interface MicroCheckData {
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export function parseMicroCheck(raw: string): MicroCheckData | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const qMatch = trimmed.match(/^(?:question\s*:\s*)?([\s\S]+?)(?=\n\s*[A-D]\)\s)/i);
  const optionMatches = Array.from(trimmed.matchAll(/^\s*([A-D])\)\s*(.+)$/gm));
  const answerMatch = trimmed.match(/^\s*Answer\s*:\s*([A-D])\b/im);
  const whyMatch = trimmed.match(/^\s*Why\s*:\s*([\s\S]+)$/im);

  if (!qMatch || optionMatches.length < 2 || !answerMatch) return null;
  const answer = answerMatch[1].toUpperCase().charCodeAt(0) - 65;
  const options = optionMatches.map((m) => m[2].trim());
  if (answer < 0 || answer >= options.length) return null;

  return {
    question: qMatch[1].replace(/^question\s*:\s*/i, '').trim(),
    options,
    answer,
    why: whyMatch?.[1]?.trim() ?? '',
  };
}

export function MicroCheckCard({
  data,
  onResult,
}: {
  data: MicroCheckData;
  onResult?: (data: MicroCheckData, isCorrect: boolean) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const hasPicked = picked !== null;
  const isRight = picked === data.answer;

  return (
    <div className="rounded-2xl border border-[var(--accent-cyan)]/40 bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
          <HelpCircle className="h-3.5 w-3.5" strokeWidth={2.2} />
          Quick Check
        </span>
        {hasPicked && (
          <button
            type="button"
            onClick={() => setPicked(null)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            Retry
          </button>
        )}
      </div>

      <p className="mt-2 font-heading text-[14.5px] font-bold leading-snug text-[var(--text-primary)]">
        {renderInlineText(data.question)}
      </p>

      <div className="mt-3 space-y-1.5">
        {data.options.map((opt, idx) => {
          const letter = String.fromCharCode(65 + idx);
          const selected = picked === idx;
          const correctOpt = idx === data.answer;

          let cls =
            'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]';
          if (hasPicked) {
            if (correctOpt) {
              cls =
                'border-[var(--accent-positive)]/60 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]';
            } else if (selected) {
              cls = 'border-rose-500/60 bg-rose-500/12 text-[var(--text-primary)]';
            } else {
              cls = 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-60';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={hasPicked}
              onClick={() => {
                setPicked(idx);
                onResult?.(data, idx === data.answer);
              }}
              className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors ${cls}`}
            >
              <span className="flex items-start gap-2">
                <span className="font-heading font-bold opacity-80">{letter}.</span>
                <span className="leading-snug">{renderInlineText(opt)}</span>
              </span>
              {hasPicked && correctOpt && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-positive)]" />
              )}
              {hasPicked && selected && !correctOpt && (
                <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
              )}
            </button>
          );
        })}
      </div>

      {hasPicked && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-3 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
            isRight
              ? 'border-[var(--accent-positive)]/35 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]'
              : 'border-rose-500/35 bg-rose-500/10 text-[var(--text-primary)]'
          }`}
        >
          <span className={`font-extrabold ${isRight ? 'text-[var(--accent-positive)]' : 'text-rose-500'}`}>
            {isRight ? 'Spot on. ' : 'Not quite. '}
          </span>
          {renderInlineText(data.why || 'Check the section above and try again.')}
        </div>
      )}
    </div>
  );
}

interface FeedbackPayload {
  verdict: 'SOLID' | 'ALMOST' | 'RETRY';
  strengths: string;
  gap: string;
  sharperLine: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface ExplainItBackCardProps {
  prompt: string;
  courseCode?: string;
  topicTitle?: string;
  excerpt?: string;
  previewOnly?: boolean;
}

export function ExplainItBackCard({
  prompt,
  courseCode = '',
  topicTitle = '',
  excerpt = '',
  previewOnly = false,
}: ExplainItBackCardProps) {
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<FeedbackPayload | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice typing is not supported in this browser — please type your explanation.');
      return;
    }
    setError('');
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-NG';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setAnswer((prev) => `${prev ? `${prev.trim()} ` : ''}${transcript}`);
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Could not start microphone dictation.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewOnly) {
      setError('Preview mode — publish this topic to test live AI feedback.');
      return;
    }
    if (answer.trim().length < 8) {
      setError('Write at least a short sentence so Jotta can check it.');
      return;
    }
    setSubmitting(true);
    setError('');
    setFeedback(null);
    try {
      const res = await fetch('/api/topics/explain-back', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          answer: answer.trim(),
          courseCode,
          topicTitle,
          excerpt: excerpt.slice(0, 2000),
        }),
      });
      const rawText = await res.text();
      let data: Partial<FeedbackPayload> & { error?: string } = {};
      try {
        data = JSON.parse(rawText) as Partial<FeedbackPayload> & { error?: string };
      } catch {
        throw new Error(
          res.status === 504
            ? 'Checking took too long. Please try again.'
            : 'Could not check your explanation right now. Please try again in a moment.'
        );
      }
      if (!res.ok || !data.verdict || !data.strengths || !data.gap || !data.sharperLine) {
        throw new Error(data.error ?? 'Could not check your explanation right now.');
      }
      setFeedback({
        verdict: data.verdict,
        strengths: data.strengths,
        gap: data.gap,
        sharperLine: data.sharperLine,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check your explanation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--accent-violet)]/40 bg-[var(--accent-violet-tint)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-violet)]">
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2.2} />
          Explain It Back
        </span>
        <span className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
          Feynman check
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
        {renderInlineText(prompt)}
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
        <textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Explain in 2 simple sentences as if teaching a coursemate…"
          className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]"
          >
            {listening ? (
              <>
                <MicOff className="h-3.5 w-3.5 text-rose-500" />
                Stop mic
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5 text-[var(--accent-violet)]" />
                Speak
              </>
            )}
          </button>

          <button
            type="submit"
            disabled={submitting || answer.trim().length < 8}
            className="jotta-btn-cyan inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold disabled:opacity-50"
          >
            {submitting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
            {submitting ? 'Checking…' : 'Check my understanding'}
          </button>
        </div>
      </form>

      {error && <p className="mt-2.5 text-xs font-semibold text-rose-500">{error}</p>}

      {feedback && (
        <div className="mt-3 space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 text-xs leading-relaxed">
          <div className="flex items-center justify-between">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wider ${
                feedback.verdict === 'SOLID'
                  ? 'bg-[var(--accent-positive-tint)] text-[var(--accent-positive)]'
                  : feedback.verdict === 'ALMOST'
                    ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                    : 'bg-rose-500/12 text-rose-500'
              }`}
            >
              {feedback.verdict === 'SOLID'
                ? 'Solid understanding'
                : feedback.verdict === 'ALMOST'
                  ? 'Almost there'
                  : 'Good try — tighten this'}
            </span>
          </div>
          <p className="text-[var(--text-primary)]">
            <strong className="text-[var(--accent-positive)]">What you nailed: </strong>
            {renderInlineText(feedback.strengths)}
          </p>
          <p className="text-[var(--text-primary)]">
            <strong className="text-[var(--accent-violet)]">Missing link: </strong>
            {renderInlineText(feedback.gap)}
          </p>
          <p className="rounded-lg bg-[var(--bg-surface-sub)] px-2.5 py-2 text-[var(--text-primary)]">
            <strong className="text-[var(--accent-cyan)]">Remember: </strong>
            {renderInlineText(feedback.sharperLine)}
          </p>
        </div>
      )}
    </div>
  );
}

const BOARD_SPEEDS = [0.9, 1.0, 1.2] as const;

export function WorkedStepsCard({
  data,
}: {
  data: WorkedStepsData;
  previewOnly?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const [boardOpen, setBoardOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<(typeof BOARD_SPEEDS)[number]>(1.0);
  const [voiceNote, setVoiceNote] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);
  const clipCacheRef = useRef<Map<string, string>>(new Map());
  const boardScrollRef = useRef<HTMLDivElement | null>(null);

  const totalSteps = data.steps.length;

  const stopPlaybackMedia = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore browser synthesis quirks
      }
    }
    setLoadingAudio(false);
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      stopPlaybackMedia();
    };
  }, [stopPlaybackMedia]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    if (!boardOpen) return;
    const scroller = boardScrollRef.current;
    if (!scroller) return;
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
  }, [boardOpen, activeIndex]);

  useEffect(() => {
    if (!boardOpen || !isPlaying || totalSteps === 0) {
      stopPlaybackMedia();
      return;
    }

    let cancelled = false;
    const step = data.steps[activeIndex];
    if (!step) {
      setIsPlaying(false);
      return;
    }

    const advanceAfterStep = () => {
      if (cancelled) return;
      setIsSpeaking(false);
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        if (activeIndex < totalSteps - 1) {
          setActiveIndex((prev) => Math.min(totalSteps - 1, prev + 1));
        } else {
          setIsPlaying(false);
        }
      }, 480);
    };

    const spokenText = stripMarkdownForSpeech(
      buildChalkboardStepSpeech(step, activeIndex, totalSteps, data.answer)
    );
    const wordCount = Math.max(4, spokenText.split(/\s+/).filter(Boolean).length);
    const fallbackMs = Math.round(Math.max(2400, Math.min(7200, wordCount * 310)) / speed);

    const runTimedOrBrowserSpeech = (noteText: string) => {
      if (cancelled) return;
      if (noteText) setVoiceNote(noteText);

      if (
        !muted &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof SpeechSynthesisUtterance !== 'undefined'
      ) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(spokenText);
          utterance.lang = 'en-NG';
          utterance.rate = speed;
          let settled = false;
          const finishUtterance = (delayMs?: number) => {
            if (cancelled || settled) return;
            settled = true;
            if (typeof delayMs === 'number') {
              setIsSpeaking(false);
              timerRef.current = window.setTimeout(advanceAfterStep, delayMs);
            } else {
              advanceAfterStep();
            }
          };
          // Safety watchdog in case headless/mobile browsers silently swallow speechSynthesis events
          timerRef.current = window.setTimeout(() => {
            finishUtterance();
          }, fallbackMs + 2500);
          utterance.onstart = () => {
            if (!cancelled) setIsSpeaking(true);
          };
          utterance.onend = () => {
            if (timerRef.current !== null) {
              window.clearTimeout(timerRef.current);
              timerRef.current = null;
            }
            finishUtterance();
          };
          utterance.onerror = () => {
            if (timerRef.current !== null) {
              window.clearTimeout(timerRef.current);
              timerRef.current = null;
            }
            finishUtterance(Math.min(fallbackMs, 3600));
          };
          window.speechSynthesis.speak(utterance);
          return;
        } catch {
          // fall through to reading timer
        }
      }

      setIsSpeaking(false);
      timerRef.current = window.setTimeout(advanceAfterStep, fallbackMs);
    };

    if (muted) {
      setVoiceNote('');
      timerRef.current = window.setTimeout(advanceAfterStep, fallbackMs);
      return () => {
        cancelled = true;
        stopPlaybackMedia();
      };
    }

    const playAudioUrl = async (dataUrl: string) => {
      if (cancelled) return;
      const audio = new Audio(dataUrl);
      audio.playbackRate = speed;
      audioRef.current = audio;
      setIsSpeaking(true);
      audio.onended = () => {
        advanceAfterStep();
      };
      audio.onerror = () => {
        runTimedOrBrowserSpeech('');
      };
      try {
        await audio.play();
      } catch {
        runTimedOrBrowserSpeech('');
      }
    };

    const cacheKey = `${activeIndex}:${spokenText}`;
    const cachedUrl = clipCacheRef.current.get(cacheKey);
    if (cachedUrl) {
      setVoiceNote('');
      void playAudioUrl(cachedUrl);
      return () => {
        cancelled = true;
        stopPlaybackMedia();
      };
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingAudio(true);
    setVoiceNote('');

    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: spokenText }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };
        if (cancelled) return;
        setLoadingAudio(false);
        if (!res.ok || !payload.audioBase64) {
          runTimedOrBrowserSpeech('');
          return;
        }
        const url = `data:${payload.mimeType || 'audio/wav'};base64,${payload.audioBase64}`;
        clipCacheRef.current.set(cacheKey, url);
        await playAudioUrl(url);
      })
      .catch((err) => {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) return;
        setLoadingAudio(false);
        runTimedOrBrowserSpeech('');
      });

    return () => {
      cancelled = true;
      stopPlaybackMedia();
    };
  }, [activeIndex, boardOpen, data.answer, data.steps, isPlaying, muted, speed, stopPlaybackMedia, totalSteps]);

  const enterBoardMode = () => {
    setBoardOpen(true);
    setActiveIndex(0);
    setVoiceNote('');
    setIsPlaying(true);
  };

  const exitBoardMode = () => {
    setIsPlaying(false);
    stopPlaybackMedia();
    setBoardOpen(false);
  };

  const cycleSpeed = () => {
    const idx = BOARD_SPEEDS.indexOf(speed);
    setSpeed(BOARD_SPEEDS[(idx + 1) % BOARD_SPEEDS.length]);
  };

  const jumpToStep = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(totalSteps - 1, nextIndex));
    stopPlaybackMedia();
    setActiveIndex(clamped);
  };

  if (boardOpen) {
    const visibleSteps = data.steps.slice(0, activeIndex + 1);
    const isFinishedOnLastStep = activeIndex === totalSteps - 1;

    return (
      <div
        className="jotta-chalkboard-grid rounded-2xl border border-[#22D3EE]/45 p-4 text-[#F8FAFC]"
        data-testid="worked-chalkboard"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(148,163,184,0.16)] pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#22D3EE]">
              <Presentation className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
              <span className="whitespace-nowrap">Chalkboard Mode</span>
              <span aria-hidden="true" className="text-[#64748B]">·</span>
              <span className="tabular-nums text-[#9AA7BA]">
                Step {activeIndex + 1} / {totalSteps}
              </span>
            </div>
            <h4 className="mt-1 font-heading text-[15px] font-bold leading-snug text-[#F8FAFC]">
              {renderInlineText(data.title)}
            </h4>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Lecture speed ${speed}x`}
              className="min-h-[34px] whitespace-nowrap rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#0F141E] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[#F8FAFC] hover:border-[#22D3EE]/60"
            >
              {speed.toFixed(1)}x
            </button>
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              aria-label={muted ? 'Unmute chalkboard voice' : 'Mute chalkboard voice'}
              className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#0F141E] text-[#F8FAFC] hover:border-[#22D3EE]/60"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-[#9AA7BA]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#22D3EE]" />
              )}
            </button>
            <button
              type="button"
              onClick={exitBoardMode}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[rgba(148,163,184,0.2)] bg-[#0F141E] px-2.5 py-1 text-[11px] font-bold text-[#9AA7BA] hover:text-[#F8FAFC]"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
        </div>

        {data.problem && (
          <div className="mt-3 rounded-xl border border-[rgba(148,163,184,0.16)] bg-[#0F141E] px-3 py-2.5 text-sm leading-relaxed text-[#F8FAFC]">
            <span className="mr-1.5 text-[11px] font-bold text-[#9AA7BA]">Problem:</span>
            {renderInlineText(data.problem)}
          </div>
        )}

        <div
          ref={boardScrollRef}
          className="mt-3 max-h-[340px] space-y-2.5 overflow-y-auto pr-1"
        >
          {visibleSteps.map((step, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <div
                key={`board-${step.title}-${idx}`}
                className={`jotta-chalk-in rounded-xl border px-3 py-2.5 transition-opacity ${
                  isCurrent
                    ? 'border-[#22D3EE]/70 bg-[#0F141E] text-[#F8FAFC]'
                    : 'border-[rgba(148,163,184,0.14)] bg-[#0B0F17]/80 text-[#9AA7BA] opacity-80'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                      isCurrent
                        ? 'bg-[#22D3EE] text-[#01131A]'
                        : 'bg-[rgba(176,140,255,0.16)] text-[#B08CFF]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p
                        className={`font-heading text-xs font-bold ${
                          isCurrent ? 'text-[#22D3EE]' : 'text-[#F8FAFC]'
                        }`}
                      >
                        {renderInlineText(step.title)}
                      </p>
                      {isCurrent && (loadingAudio || isSpeaking) && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#B08CFF]">
                          {loadingAudio ? (
                            <LoaderCircle className="h-3 w-3 animate-spin" />
                          ) : (
                            <Volume2 className="h-3 w-3" />
                          )}
                          {loadingAudio ? 'Preparing voice…' : 'Explaining'}
                        </span>
                      )}
                    </div>

                    <p
                      className={`text-sm leading-relaxed ${
                        isCurrent ? 'text-[#F8FAFC]' : 'text-[#9AA7BA]'
                      }`}
                    >
                      {renderInlineText(step.explanation)}
                    </p>

                    {step.work && (
                      <div
                        className={`rounded-lg border px-2.5 py-2 text-sm font-semibold ${
                          isCurrent
                            ? 'border-[#22D3EE]/45 bg-[#070A0F] text-[#67E8F9]'
                            : 'border-[rgba(148,163,184,0.12)] bg-[#070A0F]/60 text-[#9AA7BA]'
                        }`}
                      >
                        {renderInlineText(step.work)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isFinishedOnLastStep && data.answer && (
            <div className="jotta-chalk-in rounded-xl border border-[#10E898]/50 bg-[#10E898]/12 px-3 py-2.5 text-sm text-[#F8FAFC]">
              <strong className="mr-1.5 text-xs uppercase tracking-wider text-[#10E898]">
                Result:
              </strong>
              {renderInlineText(data.answer)}
            </div>
          )}
        </div>

        {voiceNote && (
          <p className="mt-2 text-[11px] text-[#9AA7BA]">{voiceNote}</p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(148,163,184,0.16)] pt-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => jumpToStep(activeIndex - 1)}
              aria-label="Previous step"
              className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-[rgba(148,163,184,0.2)] bg-[#0F141E] px-2.5 py-1.5 text-xs font-bold text-[#F8FAFC] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <button
              type="button"
              disabled={activeIndex >= totalSteps - 1}
              onClick={() => jumpToStep(activeIndex + 1)}
              aria-label="Next step"
              className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-[rgba(148,163,184,0.2)] bg-[#0F141E] px-2.5 py-1.5 text-xs font-bold text-[#F8FAFC] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                stopPlaybackMedia();
                setActiveIndex(0);
                setIsPlaying(true);
              }}
              aria-label="Restart lecture from step 1"
              className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-[rgba(148,163,184,0.2)] bg-[#0F141E] px-2.5 py-1.5 text-xs font-bold text-[#9AA7BA] hover:text-[#F8FAFC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isPlaying && activeIndex === totalSteps - 1) {
                  setActiveIndex(0);
                  setIsPlaying(true);
                } else {
                  setIsPlaying((prev) => !prev);
                }
              }}
              className="jotta-btn-cyan inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-extrabold"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {activeIndex === totalSteps - 1 ? 'Play Again' : 'Play Lecture'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--accent-cyan)]/35 bg-[var(--bg-surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
            <ListChecks className="h-3.5 w-3.5" strokeWidth={2.2} />
            Worked Walkthrough
          </span>
          <h4 className="mt-1 font-heading text-[15px] font-bold leading-snug text-[var(--text-primary)]">
            {renderInlineText(data.title)}
          </h4>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={enterBoardMode}
            className="jotta-btn-cyan inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-extrabold"
          >
            <Presentation className="h-3.5 w-3.5" strokeWidth={2.2} />
            Board Mode
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-cyan)]"
          >
            {expanded ? 'Hide steps' : `Show ${data.steps.length} steps`}
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {data.problem && (
        <div className="mt-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
          <span className="mr-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
            Problem:
          </span>
          {renderInlineText(data.problem)}
        </div>
      )}

      {expanded && (
        <ol className="mt-3 space-y-2.5">
          {data.steps.map((step, idx) => (
            <li
              key={`${step.title}-${idx}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]/65 px-3 py-2.5"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan-tint)] text-[11px] font-extrabold text-[var(--accent-cyan)]">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-heading text-xs font-bold text-[var(--text-primary)]">
                    {renderInlineText(step.title)}
                  </p>
                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                    {renderInlineText(step.explanation)}
                  </p>
                  {step.work && (
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm font-medium text-[var(--accent-cyan)]">
                      {renderInlineText(step.work)}
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {data.answer && (
        <div className="mt-3 rounded-xl border border-[var(--accent-positive)]/35 bg-[var(--accent-positive-tint)] px-3 py-2 text-sm text-[var(--text-primary)]">
          <strong className="mr-1.5 text-xs uppercase tracking-wider text-[var(--accent-positive)]">
            Result:
          </strong>
          {renderInlineText(data.answer)}
        </div>
      )}
    </div>
  );
}

export function FadedPracticeCard({
  data,
  onResult,
}: {
  data: FadedPracticeData;
  onResult?: (correct: boolean) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const hasPicked = picked !== null;
  const isRight = picked === data.answer;

  return (
    <div className="rounded-2xl border border-[var(--accent-violet)]/40 bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-violet)]">
          <Compass className="h-3.5 w-3.5" strokeWidth={2.2} />
          Finish the Step · Guided Practice
        </span>
        {hasPicked && (
          <button
            type="button"
            onClick={() => setPicked(null)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            Retry
          </button>
        )}
      </div>

      <h4 className="mt-1 font-heading text-[15px] font-bold text-[var(--text-primary)]">
        {renderInlineText(data.title)}
      </h4>

      {data.setup && (
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {renderInlineText(data.setup)}
        </p>
      )}

      {data.given && (
        <div className="mt-2 rounded-xl border border-[var(--accent-violet)]/30 bg-[var(--accent-violet-tint)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)]">
          {renderInlineText(data.given)}
        </div>
      )}

      <p className="mt-3 font-heading text-[14px] font-bold leading-snug text-[var(--text-primary)]">
        {renderInlineText(data.question)}
      </p>

      <div className="mt-2.5 space-y-1.5">
        {data.options.map((opt, idx) => {
          const letter = String.fromCharCode(65 + idx);
          const selected = picked === idx;
          const correctOpt = idx === data.answer;

          let cls =
            'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]';
          if (hasPicked) {
            if (correctOpt) {
              cls =
                'border-[var(--accent-positive)]/60 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]';
            } else if (selected) {
              cls = 'border-rose-500/60 bg-rose-500/12 text-[var(--text-primary)]';
            } else {
              cls =
                'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-60';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={hasPicked}
              onClick={() => {
                setPicked(idx);
                onResult?.(idx === data.answer);
              }}
              className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors ${cls}`}
            >
              <span className="flex items-start gap-2">
                <span className="font-heading font-bold opacity-80">{letter}.</span>
                <span className="leading-snug">{renderInlineText(opt)}</span>
              </span>
              {hasPicked && correctOpt && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-positive)]" />
              )}
              {hasPicked && selected && !correctOpt && (
                <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
              )}
            </button>
          );
        })}
      </div>

      {hasPicked && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-3 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
            isRight
              ? 'border-[var(--accent-positive)]/35 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]'
              : 'border-rose-500/35 bg-rose-500/10 text-[var(--text-primary)]'
          }`}
        >
          <span
            className={`font-extrabold ${isRight ? 'text-[var(--accent-positive)]' : 'text-rose-500'}`}
          >
            {isRight ? 'Nice finish. ' : 'Almost — look closely: '}
          </span>
          {renderInlineText(data.why || 'Check the worked example just above and try again.')}
        </div>
      )}
    </div>
  );
}

export function PauseWhyCard({
  data,
  bodyTextClass = 'text-[16px] leading-[1.76]',
}: {
  data: PauseWhyData;
  bodyTextClass?: string;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-500">
          <HelpCircle className="h-3.5 w-3.5" strokeWidth={2.2} />
          Pause &amp; Ask Why
        </span>
        {data.reason && (
          <button
            type="button"
            onClick={() => setRevealed((prev) => !prev)}
            className="rounded-full border border-amber-500/35 bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-bold text-amber-500"
          >
            {revealed ? 'Hide answer' : 'Check why'}
          </button>
        )}
      </div>

      <p className={`mt-1.5 font-semibold text-[var(--text-primary)] ${bodyTextClass}`}>
        {renderInlineText(data.question)}
      </p>

      {data.reason && revealed && (
        <p className="mt-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
          {renderInlineText(data.reason)}
        </p>
      )}
    </div>
  );
}
