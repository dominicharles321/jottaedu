'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BarChart2,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Home,
  Lightbulb,
  List,
  Maximize2,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  ShieldCheck,
  Sun,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { useAppTheme } from '@/components/ThemeProvider';
import { DeviceLockCard } from '@/components/DeviceLockCard';
import { initSpeechEngine, type SpeechEngine } from '@/lib/reader/listenEngine';
import {
  extractTopicSubtitle,
  paginateTopic,
  type ReaderPage,
} from '@/lib/reader/paginateTopic';
import { QuizPage } from './QuizPage';

interface BookReaderProps {
  topicId: string;
  onBack: () => void;
}

interface TopicPayload {
  locked: boolean;
  id: string;
  title: string;
  chapter: string;
  isFreePreview: boolean;
  verifiedBy: string | null;
  lockReason?: 'DEVICE_LOCKED' | 'PASS_REQUIRED';
  movesUsed?: number;
  movesRemaining?: number;
  content?: string;
  gistSummary?: string | null;
  sources?: unknown;
  course: { code: string; title: string };
}

function renderInlineText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={index}
          className="rounded px-1.5 py-0.5 font-mono text-[0.9em] bg-black/10 dark:bg-white/10"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export function BookReader({ topicId, onBack }: BookReaderProps) {
  const router = useRouter();
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  const [topic, setTopic] = useState<TopicPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [showContents, setShowContents] = useState(false);
  const [showGist, setShowGist] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [zoomSvg, setZoomSvg] = useState<string | null>(null);
  const [isBookmarked, setIsBookmarked] = useState(false);

  // Audio state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [audioSpeed, setAudioSpeed] = useState(1.0);
  const [naturalPacing, setNaturalPacing] = useState(true);
  const speechRef = useRef<SpeechEngine | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setTopic(null);
    setCurrentPageIndex(0);
    setIsBookmarked(false);
    setIsAudioPaused(false);
    setIsPlayingAudio(false);
    speechRef.current?.stop();

    fetch(`/api/topics/${encodeURIComponent(topicId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = (await response.json()) as TopicPayload & { error?: string };
        if (!response.ok) {
          throw new Error(data.error ?? 'Could not load this topic.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setTopic(data);
        try {
          const saved = window.localStorage.getItem('jotta-bookmarks');
          if (saved) {
            const parsed = JSON.parse(saved) as Record<string, number>;
            setIsBookmarked(typeof parsed?.[topicId] === 'number');
          }
        } catch {
          // Ignore malformed bookmark storage.
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : 'Could not load topic.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [topicId]);

  useEffect(() => {
    const engine = initSpeechEngine();
    speechRef.current = engine;
    return () => {
      engine?.stop();
    };
  }, []);

  useEffect(() => {
    speechRef.current?.setRate(audioSpeed);
  }, [audioSpeed]);

  useEffect(() => {
    speechRef.current?.setNaturalPacing(naturalPacing);
  }, [naturalPacing]);

  const pages: ReaderPage[] = useMemo(() => {
    if (!topic || topic.locked || !topic.content) return [];
    return paginateTopic({
      title: topic.title,
      content: topic.content,
      gistSummary: topic.gistSummary,
      verifiedBy: topic.verifiedBy,
      sources: topic.sources,
    });
  }, [topic]);

  const subtitle = useMemo(() => {
    if (!topic || !topic.content) return '';
    return extractTopicSubtitle({
      title: topic.title,
      content: topic.content,
      gistSummary: topic.gistSummary,
    });
  }, [topic]);

  const gistPoints = useMemo(() => {
    if (!topic?.gistSummary?.trim()) return [];
    return topic.gistSummary
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
  }, [topic]);

  const totalPages = pages.length;
  const currentPage = pages[currentPageIndex];
  const readingMinutes = currentPage?.readingMinutes ?? 1;

  const stopAudio = () => {
    speechRef.current?.stop();
    setIsPlayingAudio(false);
    setIsAudioPaused(false);
  };

  const goToPage = (index: number) => {
    if (index < 0 || index >= totalPages) return;
    stopAudio();
    setCurrentPageIndex(index);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = () => goToPage(currentPageIndex + 1);
  const handlePrev = () => goToPage(currentPageIndex - 1);

  const toggleBookmark = () => {
    try {
      const raw = window.localStorage.getItem('jotta-bookmarks');
      const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      if (isBookmarked) {
        delete map[topicId];
        setIsBookmarked(false);
      } else {
        map[topicId] = currentPageIndex;
        setIsBookmarked(true);
      }
      window.localStorage.setItem('jotta-bookmarks', JSON.stringify(map));
    } catch {
      setIsBookmarked((prev) => !prev);
    }
  };

  const toggleSpeech = () => {
    const engine = speechRef.current;
    if (!engine || !currentPage) return;

    if (isPlayingAudio) {
      engine.pause();
      setIsPlayingAudio(false);
      setIsAudioPaused(true);
      return;
    }

    if (isAudioPaused) {
      engine.resume();
      setIsPlayingAudio(true);
      setIsAudioPaused(false);
      return;
    }

    const speechText =
      currentPage.type === 'cover'
        ? `${topic?.title ?? ''}. ${subtitle}`
        : currentPage.type === 'body'
          ? `${currentPage.title}. ${currentPage.content ?? ''}`
          : currentPage.title;

    engine.speak(speechText, {
      onEnd: () => {
        setIsPlayingAudio(false);
        setIsAudioPaused(false);
      },
      onError: () => {
        setIsPlayingAudio(false);
        setIsAudioPaused(false);
      },
    });
    setIsPlayingAudio(true);
    setIsAudioPaused(false);
  };

  const renderBodyContent = (content: string, sectionHeading: string) => {
    const blocks = content
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    return (
      <div className="space-y-5">
        {sectionHeading && (
          <div className="flex items-center gap-3 pt-1">
            <span
              className={`h-6 w-1 shrink-0 rounded-full ${
                isDarkMode ? 'bg-neon' : 'bg-neon'
              }`}
            />
            <h2
              className={`font-heading text-[21px] font-bold tracking-tight leading-snug ${
                isDarkMode ? 'text-fg' : 'text-fg'
              }`}
            >
              {sectionHeading}
            </h2>
          </div>
        )}

        {blocks.map((block, idx) => {
          // 1. SVG Diagram block
          if (/^```svg/i.test(block)) {
            const svgContent = block.replace(/^```svg\s*/i, '').replace(/```$/g, '').trim();
            return (
              <div
                key={idx}
                className={`rounded-2xl border p-4 ${
                  isDarkMode
                    ? 'border-line bg-surface'
                    : 'border-line bg-white'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      isDarkMode ? 'text-fg-2' : 'text-fg-3'
                    }`}
                  >
                    Illustrated Diagram
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomSvg(svgContent)}
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      isDarkMode ? 'text-neon' : 'text-neon'
                    }`}
                  >
                    <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                    Tap to zoom
                  </button>
                </div>
                <div
                  className="flex justify-center overflow-x-auto py-2"
                  dangerouslySetInnerHTML={{ __html: svgContent }}
                />
              </div>
            );
          }

          // 2. Key Takeaway / Key Rule Callout
          const isKeyTakeaway =
            /^(?:key\s+(?:rule|takeaway)|rule|pattern)\s*:/i.test(block) ||
            /^(?:it|[A-Z][a-zA-Z\s]+)\s+can be defined as\b/i.test(block);

          if (isKeyTakeaway) {
            const labelMatch = block.match(/^(key\s+(?:rule|takeaway)|rule|pattern)\s*:\s*/i);
            const titleLabel = labelMatch ? labelMatch[1] : 'Key Takeaway';
            const bodyText = labelMatch ? block.slice(labelMatch[0].length).trim() : block;

            return (
              <div
                key={idx}
                className={`flex items-stretch gap-3.5 rounded-2xl border p-4 ${
                  isDarkMode
                    ? 'border-line bg-neon-tint'
                    : 'border-line bg-neon-tint'
                }`}
              >
                <div className="flex shrink-0 items-center pt-0.5">
                  <Lightbulb
                    className={`h-5 w-5 ${
                      isDarkMode ? 'text-neon' : 'text-neon'
                    }`}
                    strokeWidth={2}
                  />
                </div>
                <div
                  className={`w-[1.5px] shrink-0 rounded-full ${
                    isDarkMode ? 'bg-neon-tint' : 'bg-neon-tint'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`font-heading text-sm font-bold ${
                      isDarkMode ? 'text-neon' : 'text-neon'
                    }`}
                  >
                    {titleLabel}
                  </p>
                  <p
                    className={`mt-1 text-[14.5px] leading-relaxed ${
                      isDarkMode ? 'text-fg' : 'text-fg'
                    }`}
                  >
                    {renderInlineText(bodyText)}
                  </p>
                </div>
              </div>
            );
          }

          // 3. Quick Fact / In Simple Words Callout
          const isQuickFact = /^(?:in\s+simple\s+words|in\s+a\s+nutshell|quick\s+fact|nb|note)\s*:/i.test(
            block
          );

          if (isQuickFact) {
            const labelMatch = block.match(
              /^(in\s+simple\s+words|in\s+a\s+nutshell|quick\s+fact|nb|note)\s*:\s*/i
            );
            const rawLabel = labelMatch?.[1]?.toLowerCase() ?? '';
            const titleLabel =
              rawLabel === 'in simple words' ? 'In Simple Words' : 'Quick Fact';
            const bodyText = labelMatch ? block.slice(labelMatch[0].length).trim() : block;

            return (
              <div
                key={idx}
                className={`flex items-start gap-3.5 rounded-2xl border p-4 ${
                  isDarkMode
                    ? 'border-line bg-neon-tint'
                    : 'border-line bg-violet-tint'
                }`}
              >
                <BarChart2
                  className={`mt-1 h-5 w-5 shrink-0 ${
                    isDarkMode ? 'text-neon' : 'text-neon'
                  }`}
                  strokeWidth={2.2}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`font-heading text-sm font-bold ${
                      isDarkMode ? 'text-neon' : 'text-neon'
                    }`}
                  >
                    {titleLabel}
                  </p>
                  <p
                    className={`mt-1 text-[14.5px] leading-relaxed ${
                      isDarkMode ? 'text-fg' : 'text-fg'
                    }`}
                  >
                    {renderInlineText(bodyText)}
                  </p>
                </div>
              </div>
            );
          }

          // 4. Examples block
          if (/^examples?\s*:/i.test(block)) {
            const lines = block.split(/\r?\n/).slice(1);
            return (
              <div
                key={idx}
                className={`rounded-2xl border p-4 ${
                  isDarkMode
                    ? 'border-line bg-surface'
                    : 'border-line bg-white'
                }`}
              >
                <p
                  className={`font-heading text-xs font-bold uppercase tracking-wider ${
                    isDarkMode ? 'text-neon' : 'text-neon'
                  }`}
                >
                  Examples
                </p>
                <ul className="mt-2.5 space-y-2">
                  {lines.map((line, lineIdx) => (
                    <li
                      key={lineIdx}
                      className={`flex items-start gap-2.5 text-[15px] leading-relaxed ${
                        isDarkMode ? 'text-fg' : 'text-fg'
                      }`}
                    >
                      <span
                        className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                          isDarkMode ? 'bg-neon' : 'bg-neon'
                        }`}
                      />
                      <span>{renderInlineText(line.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }

          // 5. Subheading (### or ##)
          if (/^#{2,3}\s+/.test(block)) {
            const text = block.replace(/^#{2,3}\s+/, '');
            return (
              <div key={idx} className="flex items-center gap-3 pt-2">
                <span
                  className={`h-5 w-1 shrink-0 rounded-full ${
                    isDarkMode ? 'bg-neon' : 'bg-neon'
                  }`}
                />
                <h3
                  className={`font-heading text-lg font-bold tracking-tight ${
                    isDarkMode ? 'text-fg' : 'text-fg'
                  }`}
                >
                  {text}
                </h3>
              </div>
            );
          }

          // 6. Bullet / Numbered List
          if (/^\s*(?:[-*]\s+|\d+\.\s+)/.test(block)) {
            const items = block.split(/\r?\n/).filter(Boolean);
            return (
              <ul key={idx} className="space-y-2 pl-1">
                {items.map((item, itemIdx) => (
                  <li
                    key={itemIdx}
                    className={`flex items-start gap-2.5 text-[16px] leading-[1.7] ${
                      isDarkMode ? 'text-fg' : 'text-fg'
                    }`}
                  >
                    <span
                      className={`mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        isDarkMode ? 'bg-neon' : 'bg-neon'
                      }`}
                    />
                    <span>{renderInlineText(item.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''))}</span>
                  </li>
                ))}
              </ul>
            );
          }

          // 7. Standard Editorial Paragraph
          return (
            <p
              key={idx}
              className={`text-[16px] font-normal leading-[1.72] ${
                isDarkMode ? 'text-fg' : 'text-fg'
              }`}
            >
              {renderInlineText(block)}
            </p>
          );
        })}
      </div>
    );
  };

  if (loading) {
    return (
      <div
        data-theme={isDarkMode ? 'dark' : 'light'}
        className={`min-h-screen px-5 py-10 ${
          isDarkMode ? 'bg-canvas text-fg-2' : 'bg-canvas text-fg-3'
        }`}
      >
        <div className="mx-auto max-w-[40rem] space-y-4">
          <div
            className={`h-9 w-24 animate-pulse rounded-full ${
              isDarkMode ? 'bg-sub' : 'bg-sub'
            }`}
          />
          <div
            className={`h-10 w-3/4 animate-pulse rounded-xl ${
              isDarkMode ? 'bg-sub' : 'bg-sub'
            }`}
          />
          <div
            className={`h-40 w-full animate-pulse rounded-2xl ${
              isDarkMode ? 'bg-surface' : 'bg-white'
            }`}
          />
        </div>
      </div>
    );
  }

  if (error || !topic) {
    return (
      <div
        data-theme={isDarkMode ? 'dark' : 'light'}
        className={`min-h-screen px-5 py-10 ${
          isDarkMode ? 'bg-canvas text-fg' : 'bg-canvas text-fg'
        }`}
      >
        <div className="mx-auto max-w-[40rem] rounded-2xl border border-rose-500/30 p-6">
          <p className="text-sm font-medium text-rose-500">{error || 'Topic unavailable.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 rounded-xl bg-neon px-4 py-2 text-xs font-bold text-neon-fg transition-colors hover:bg-neon"
          >
            Back to Topics
          </button>
        </div>
      </div>
    );
  }

  if (topic.locked) {
    return (
      <div
        data-theme={isDarkMode ? 'dark' : 'light'}
        className={`min-h-screen px-5 py-10 ${
          isDarkMode ? 'bg-canvas text-fg' : 'bg-canvas text-fg'
        }`}
      >
        <div className="mx-auto max-w-[40rem] space-y-4">
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold ${
              isDarkMode ? 'bg-sub text-fg' : 'bg-sub text-fg'
            }`}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
            Back
          </button>
          {topic.lockReason === 'DEVICE_LOCKED' ? (
            <DeviceLockCard
              isDarkMode={isDarkMode}
              movesUsed={topic.movesUsed ?? 0}
              movesRemaining={topic.movesRemaining ?? 0}
              onMoved={() => window.location.reload()}
            />
          ) : (
          <div
            className={`rounded-3xl border p-6 ${
              isDarkMode ? 'border-line bg-surface' : 'border-line bg-white'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-neon">
              {topic.course.code}
            </p>
            <h1 className="mt-2 font-heading text-2xl font-bold">{topic.title}</h1>
            <p
              className={`mt-2 text-sm ${
                isDarkMode ? 'text-fg-2' : 'text-fg-3'
              }`}
            >
              This topic requires an active Semester Pass.
            </p>
            <button
              type="button"
              onClick={() => router.push('/?tab=pass')}
              className="mt-5 rounded-xl bg-neon px-5 py-3 text-sm font-bold text-neon-fg transition-colors hover:bg-neon"
            >
              View Semester Pass
            </button>
          </div>
          )}
        </div>
      </div>
    );
  }

  const progressPercent = totalPages > 0 ? ((currentPageIndex + 1) / totalPages) * 100 : 0;

  return (
    <div
      data-theme={isDarkMode ? 'dark' : 'light'}
      className={`min-h-screen w-full pb-36 transition-colors ${
        isDarkMode ? 'bg-canvas text-fg' : 'bg-canvas text-fg'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-md ${
          isDarkMode ? 'bg-canvas' : 'bg-canvas'
        }`}
      >
        <div className="mx-auto grid max-w-[40rem] grid-cols-[1fr_auto_1fr] items-center px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onBack();
            }}
            aria-label="Back to course topics"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              isDarkMode
                ? 'bg-sub text-fg hover:bg-sub'
                : 'bg-sub text-fg hover:bg-line'
            }`}
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} />
          </button>

          <span
            className={`justify-self-center rounded-full px-4 py-1.5 font-heading text-xs font-bold tracking-wide ${
              isDarkMode
                ? 'border border-line bg-neon-tint text-neon'
                : 'bg-neon-tint text-neon'
            }`}
          >
            {topic.course.code}
          </span>

          <div className="flex items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={toggleBookmark}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark lesson'}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                isDarkMode
                  ? 'bg-sub text-fg hover:bg-sub'
                  : 'bg-sub text-fg hover:bg-line'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${
                  isBookmarked
                    ? isDarkMode
                      ? 'fill-neon text-neon'
                      : 'fill-neon text-neon'
                    : ''
                }`}
                strokeWidth={2}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowMenu(true)}
              aria-label="Reader options"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                isDarkMode
                  ? 'bg-sub text-fg hover:bg-sub'
                  : 'bg-sub text-fg hover:bg-line'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-[40rem] px-5 pt-2">
        {/* Hero Title + Subtitle + Progress */}
        <div className="mb-6">
          <h1
            className={`font-heading text-[28px] font-extrabold leading-[1.16] tracking-tight sm:text-[32px] ${
              isDarkMode ? 'text-fg' : 'text-fg'
            }`}
          >
            {topic.title}
          </h1>
          {subtitle && (
            <p
              className={`mt-2.5 text-[15px] leading-relaxed ${
                isDarkMode ? 'text-fg-2' : 'text-fg-3'
              }`}
            >
              {subtitle}
            </p>
          )}

          <div
            className={`mt-4 flex items-center gap-2 text-xs font-semibold ${
              isDarkMode ? 'text-fg-2' : 'text-fg-3'
            }`}
          >
            <BookOpen className="h-4 w-4 shrink-0" strokeWidth={2} />
            <span className="tabular-nums">
              Page {currentPageIndex + 1} of {totalPages}
            </span>
            <span>•</span>
            <span className="tabular-nums">~{readingMinutes} min read</span>
          </div>

          <div
            className={`mt-2.5 h-1.5 w-full overflow-hidden rounded-full ${
              'bg-sub'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isDarkMode ? 'bg-neon' : 'bg-neon'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Cover Page (Page 1) */}
        {currentPage?.type === 'cover' && (
          <section className="space-y-4 pt-1">
            <div
              className={`rounded-2xl border p-5 ${
                isDarkMode
                  ? 'border-line bg-surface'
                  : 'border-line bg-white'
              }`}
            >
              <span
                className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                  isDarkMode
                    ? 'border border-line bg-neon-tint text-neon'
                    : 'bg-neon-tint text-neon'
                }`}
              >
                {topic.chapter}
              </span>

              {topic.verifiedBy && (
                <p
                  className={`mt-3 inline-flex items-center gap-1.5 text-xs font-semibold ${
                    isDarkMode ? 'text-neon' : 'text-neon'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" strokeWidth={2} />
                  Verified Note ({topic.verifiedBy})
                </p>
              )}

              {gistPoints.length > 0 && (
                <div className="mt-5 rounded-xl border-l-[3px] border-violet bg-violet-tint p-4">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet">
                    <Zap className="h-3.5 w-3.5" strokeWidth={2.2} />
                    60-Second Gist
                  </p>
                  <ul className="space-y-1.5 text-sm leading-relaxed text-fg">
                    {gistPoints.slice(0, 4).map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setShowGist(true)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold transition-colors ${
                    isDarkMode
                      ? 'border-line bg-neon-tint text-neon'
                      : 'border-line bg-violet-tint text-violet'
                  }`}
                >
                  <Zap className="h-4 w-4" strokeWidth={2} />
                  60-Second Gist
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={totalPages <= 1}
                  className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition-opacity disabled:opacity-40 ${
                    isDarkMode
                      ? 'bg-neon text-neon-fg'
                      : 'bg-neon text-neon-fg'
                  }`}
                >
                  Start Lesson
                  <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Body Page */}
        {currentPage?.type === 'body' && (
          <article>{renderBodyContent(currentPage.content ?? '', currentPage.title)}</article>
        )}

        {/* Practice Quiz Page */}
        {currentPage?.type === 'quiz' && currentPage.quiz && (
          <QuizPage questions={currentPage.quiz} isDarkMode={isDarkMode} />
        )}

        {/* Sources Page */}
        {currentPage?.type === 'sources' && currentPage.sources && (
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <span
                className={`h-6 w-1 rounded-full ${
                  isDarkMode ? 'bg-neon' : 'bg-neon'
                }`}
              />
              <h2 className="font-heading text-xl font-bold">Academic Sources</h2>
            </div>
            <ul className="space-y-2.5">
              {currentPage.sources.map((url, idx) => (
                <li
                  key={idx}
                  className={`rounded-2xl border p-3.5 text-xs font-mono break-all ${
                    isDarkMode
                      ? 'border-line bg-surface text-neon'
                      : 'border-line bg-white text-neon'
                  }`}
                >
                  <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Sticky audio read-aloud bar (visible while listening) */}
      {isPlayingAudio && (
        <div className="fixed bottom-24 inset-x-0 z-30 mx-auto max-w-[26rem] px-4">
          <div className="rounded-2xl border border-line bg-surface p-3 text-xs text-fg">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleSpeech}
                aria-label="Pause reading"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neon text-neon-fg"
              >
                <Pause className="h-4 w-4 fill-current" strokeWidth={2} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold">
                  <Volume2 className="h-3.5 w-3.5 text-neon" strokeWidth={2} />
                  Reading aloud
                </p>
                <div className="h-1 overflow-hidden rounded-full bg-sub" role="progressbar" aria-valuenow={Math.round(progressPercent)} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
                  <div className="h-full rounded-full bg-neon" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>
              <div className="flex shrink-0 gap-1" role="group" aria-label="Playback speed">
                {[1, 1.25, 1.5].map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => setAudioSpeed(speed)}
                    aria-pressed={audioSpeed === speed}
                    className={`h-7 rounded-full px-2 text-[11px] font-bold tabular-nums ${audioSpeed === speed ? 'bg-neon text-neon-fg' : 'bg-sub text-fg-2'}`}
                  >
                    {speed.toFixed(speed === 1 ? 1 : 2).replace(/0$/, '')}x
                  </button>
                ))}
              </div>
              <button type="button" onClick={stopAudio} className="shrink-0 font-bold text-neon">
                Stop
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Pill Dock */}
      <div className="fixed bottom-4 inset-x-0 z-30 mx-auto max-w-[26rem] px-4">
        <div className="flex items-center justify-between rounded-full border border-line bg-surface px-4 py-2 text-fg">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              router.push('/');
            }}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-fg-2 transition-colors hover:text-fg"
          >
            <Home className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContents(true)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-fg-2 transition-colors hover:text-fg"
          >
            <List className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Contents</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeech}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-fg-2 transition-colors hover:text-fg"
          >
            {isPlayingAudio ? (
              <Pause className="h-4 w-4 text-neon" strokeWidth={2} />
            ) : (
              <Play className="h-4 w-4" strokeWidth={2} />
            )}
            <span className="text-[10px] font-semibold">
              {isPlayingAudio ? 'Pause' : isAudioPaused ? 'Resume' : 'Listen'}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentPageIndex === 0}
              aria-label="Previous page"
              className="flex h-9 w-9 items-center justify-center rounded-full text-fg-2 transition-colors hover:text-fg disabled:opacity-30"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentPageIndex >= totalPages - 1}
              aria-label="Next page"
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-opacity disabled:opacity-35 ${
                isDarkMode
                  ? 'bg-neon text-neon-fg'
                  : 'bg-neon text-neon-fg'
              }`}
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Table of Contents Sheet */}
      {showContents && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm">
          <div
            className={`max-h-[75vh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t p-5 space-y-3 ${
              isDarkMode
                ? 'border-line bg-surface text-fg'
                : 'border-line bg-canvas text-fg'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-line' : 'border-line'
              }`}
            >
              <h3 className="font-heading text-base font-bold">Lesson Contents</h3>
              <button
                type="button"
                onClick={() => setShowContents(false)}
                aria-label="Close contents"
                className="p-1"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <div className="space-y-1.5">
              {pages.map((page, idx) => {
                const active = currentPageIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      goToPage(idx);
                      setShowContents(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-xs font-bold transition-colors ${
                      active
                        ? isDarkMode
                          ? 'bg-neon-tint text-neon'
                          : 'bg-neon-tint text-neon'
                        : isDarkMode
                          ? 'hover:bg-sub'
                          : 'hover:bg-sub'
                    }`}
                  >
                    <span className="truncate pr-2">
                      Page {page.pageNumber}: {page.type === 'cover' ? 'Lesson Overview' : page.title}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 opacity-60" strokeWidth={2} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Overflow Menu Sheet (...) */}
      {showMenu && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm">
          <div
            className={`w-full max-w-md rounded-t-3xl border-t p-5 space-y-4 ${
              isDarkMode
                ? 'border-line bg-surface text-fg'
                : 'border-line bg-canvas text-fg'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-line' : 'border-line'
              }`}
            >
              <h3 className="font-heading text-base font-bold">Reader Settings</h3>
              <button
                type="button"
                onClick={() => setShowMenu(false)}
                aria-label="Close reader settings"
                className="p-1"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {/* Global Light/Dark Toggle */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Theme Mode</span>
              <button
                type="button"
                onClick={() => setIsDarkMode((prev) => !prev)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold ${
                  isDarkMode
                    ? 'bg-sub text-fg'
                    : 'bg-sub text-fg'
                }`}
              >
                {isDarkMode ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" strokeWidth={2} />
                    Switch to Light
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-neon" strokeWidth={2} />
                    Switch to Dark
                  </>
                )}
              </button>
            </div>

            {/* Audio Speed */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Listen Speed</span>
                <button
                  type="button"
                  onClick={() => setNaturalPacing((prev) => !prev)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    naturalPacing
                      ? isDarkMode
                        ? 'bg-neon-tint text-neon'
                        : 'bg-neon-tint text-neon'
                      : isDarkMode
                        ? 'bg-sub text-fg-2'
                        : 'bg-sub text-fg-3'
                  }`}
                >
                  Natural Pacing: {naturalPacing ? 'On' : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[0.8, 1.0, 1.2, 1.5].map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => setAudioSpeed(speed)}
                    className={`rounded-xl py-2 text-xs font-bold tabular-nums ${
                      audioSpeed === speed
                        ? isDarkMode
                          ? 'bg-neon text-neon-fg'
                          : 'bg-neon text-neon-fg'
                        : isDarkMode
                          ? 'bg-sub text-fg-2'
                          : 'bg-sub text-fg-3'
                    }`}
                  >
                    {speed.toFixed(1)}x
                  </button>
                ))}
              </div>
            </div>

            {/* 60-Second Gist */}
            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                setShowGist(true);
              }}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold ${
                isDarkMode
                  ? 'bg-neon-tint text-neon'
                  : 'bg-violet-tint text-violet'
              }`}
            >
              <Zap className="h-4 w-4" strokeWidth={2} />
              Open 60-Second Gist
            </button>
          </div>
        </div>
      )}

      {/* 60-Second Gist Modal */}
      {showGist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div
            className={`w-full max-w-md space-y-4 rounded-3xl border p-6 shadow-2xl ${
              isDarkMode
                ? 'border-line bg-surface text-fg'
                : 'border-line bg-canvas text-fg'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-line' : 'border-line'
              }`}
            >
              <span
                className={`flex items-center gap-2 font-heading text-sm font-bold ${
                  isDarkMode ? 'text-neon' : 'text-violet'
                }`}
              >
                <Zap className="h-4 w-4" strokeWidth={2} />
                60-Second Gist (Exam Focus)
              </span>
              <button
                type="button"
                onClick={() => setShowGist(false)}
                aria-label="Close gist"
                className="p-1"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <ul
              className={`space-y-2.5 text-sm leading-relaxed ${
                isDarkMode ? 'text-fg' : 'text-fg'
              }`}
            >
              {gistPoints.length > 0 ? (
                gistPoints.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className={`mt-1 h-4 w-4 shrink-0 ${
                        isDarkMode ? 'text-neon' : 'text-neon'
                      }`}
                      strokeWidth={2}
                    />
                    <span>{point}</span>
                  </li>
                ))
              ) : (
                <li>{subtitle}</li>
              )}
            </ul>
            <button
              type="button"
              onClick={() => setShowGist(false)}
              className={`w-full rounded-xl py-3 text-xs font-extrabold ${
                isDarkMode
                  ? 'bg-neon text-neon-fg'
                  : 'bg-neon text-neon-fg'
              }`}
            >
              Back to Lesson
            </button>
          </div>
        </div>
      )}

      {/* Zoom SVG Modal */}
      {zoomSvg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md">
          <div
            className={`relative max-h-[85vh] w-full max-w-2xl overflow-auto rounded-3xl p-6 shadow-2xl ${
              isDarkMode ? 'bg-surface' : 'bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => setZoomSvg(null)}
              aria-label="Close zoomed diagram"
              className="absolute right-4 top-4 rounded-full bg-sub p-2 text-white"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </button>
            <div className="flex justify-center py-8" dangerouslySetInnerHTML={{ __html: zoomSvg }} />
          </div>
        </div>
      )}
    </div>
  );
}

export default BookReader;
