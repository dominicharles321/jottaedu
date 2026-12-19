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
                isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
              }`}
            />
            <h2
              className={`font-heading text-[21px] font-bold tracking-tight leading-snug ${
                isDarkMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]'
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
                    ? 'border-[#22252C] bg-[#0D0E12]'
                    : 'border-[#E2E5EC] bg-white'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      isDarkMode ? 'text-[#A1A8B3]' : 'text-[#4B5563]'
                    }`}
                  >
                    Illustrated Diagram
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomSvg(svgContent)}
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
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
                    ? 'border-[#1E3A2F] bg-[#142A1C]'
                    : 'border-[#A7F3D0] bg-[#ECFDF5]'
                }`}
              >
                <div className="flex shrink-0 items-center pt-0.5">
                  <Lightbulb
                    className={`h-5 w-5 ${
                      isDarkMode ? 'text-[#4ADE80]' : 'text-[#059669]'
                    }`}
                    strokeWidth={2}
                  />
                </div>
                <div
                  className={`w-[1.5px] shrink-0 rounded-full ${
                    isDarkMode ? 'bg-[#4ADE80]/60' : 'bg-[#059669]/70'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`font-heading text-sm font-bold ${
                      isDarkMode ? 'text-[#4ADE80]' : 'text-[#059669]'
                    }`}
                  >
                    {titleLabel}
                  </p>
                  <p
                    className={`mt-1 text-[14.5px] leading-relaxed ${
                      isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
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
                    ? 'border-[#38421B] bg-[#212613]'
                    : 'border-[#ECD7A4] bg-[#F6E9C9]'
                }`}
              >
                <BarChart2
                  className={`mt-1 h-5 w-5 shrink-0 ${
                    isDarkMode ? 'text-[#B6FF55]' : 'text-[#D97706]'
                  }`}
                  strokeWidth={2.2}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`font-heading text-sm font-bold ${
                      isDarkMode ? 'text-[#B6FF55]' : 'text-[#D97706]'
                    }`}
                  >
                    {titleLabel}
                  </p>
                  <p
                    className={`mt-1 text-[14.5px] leading-relaxed ${
                      isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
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
                    ? 'border-[#22252C] bg-[#0D0E12]'
                    : 'border-[#E2E5EC] bg-white'
                }`}
              >
                <p
                  className={`font-heading text-xs font-bold uppercase tracking-wider ${
                    isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
                  }`}
                >
                  Examples
                </p>
                <ul className="mt-2.5 space-y-2">
                  {lines.map((line, lineIdx) => (
                    <li
                      key={lineIdx}
                      className={`flex items-start gap-2.5 text-[15px] leading-relaxed ${
                        isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
                      }`}
                    >
                      <span
                        className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                          isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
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
                    isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
                  }`}
                />
                <h3
                  className={`font-heading text-lg font-bold tracking-tight ${
                    isDarkMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]'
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
                      isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
                    }`}
                  >
                    <span
                      className={`mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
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
                isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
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
          isDarkMode ? 'bg-[#000000] text-[#A1A8B3]' : 'bg-[#F4F5F8] text-[#4B5563]'
        }`}
      >
        <div className="mx-auto max-w-[40rem] space-y-4">
          <div
            className={`h-9 w-24 animate-pulse rounded-full ${
              isDarkMode ? 'bg-[#16181D]' : 'bg-[#EBEDF2]'
            }`}
          />
          <div
            className={`h-10 w-3/4 animate-pulse rounded-xl ${
              isDarkMode ? 'bg-[#16181D]' : 'bg-[#EBEDF2]'
            }`}
          />
          <div
            className={`h-40 w-full animate-pulse rounded-2xl ${
              isDarkMode ? 'bg-[#0D0E12]' : 'bg-white'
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
          isDarkMode ? 'bg-[#000000] text-[#F8FAFC]' : 'bg-[#F4F5F8] text-[#0F172A]'
        }`}
      >
        <div className="mx-auto max-w-[40rem] rounded-2xl border border-rose-500/30 p-6">
          <p className="text-sm font-medium text-rose-500">{error || 'Topic unavailable.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#065F46]"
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
          isDarkMode ? 'bg-[#000000] text-[#F8FAFC]' : 'bg-[#F4F5F8] text-[#0F172A]'
        }`}
      >
        <div className="mx-auto max-w-[40rem] space-y-4">
          <button
            type="button"
            onClick={onBack}
            className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold ${
              isDarkMode ? 'bg-[#16181D] text-[#F8FAFC]' : 'bg-[#EBEDF2] text-[#0F172A]'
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
              isDarkMode ? 'border-[#22252C] bg-[#0D0E12]' : 'border-[#E2E5EC] bg-white'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[#00D6C9]">
              {topic.course.code}
            </p>
            <h1 className="mt-2 font-heading text-2xl font-bold">{topic.title}</h1>
            <p
              className={`mt-2 text-sm ${
                isDarkMode ? 'text-[#A1A8B3]' : 'text-[#4B5563]'
              }`}
            >
              This topic requires an active Semester Pass.
            </p>
            <button
              type="button"
              onClick={() => router.push('/?tab=pass')}
              className="mt-5 rounded-xl bg-[#059669] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#065F46]"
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
        isDarkMode ? 'bg-[#000000] text-[#F8FAFC]' : 'bg-[#F4F5F8] text-[#0F172A]'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-30 backdrop-blur-md ${
          isDarkMode ? 'bg-[#000000]/90' : 'bg-[#F4F5F8]/90'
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
                ? 'bg-[#16181D] text-[#F8FAFC] hover:bg-[#22262E]'
                : 'bg-[#EBEDF2] text-[#0F172A] hover:bg-[#E2E5EC]'
            }`}
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} />
          </button>

          <span
            className={`justify-self-center rounded-full px-4 py-1.5 font-heading text-xs font-bold tracking-wide ${
              isDarkMode
                ? 'border border-[#1E3A2F] bg-[#142A1C] text-[#4ADE80]'
                : 'bg-[#ECFDF5] text-[#059669]'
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
                  ? 'bg-[#16181D] text-[#F8FAFC] hover:bg-[#22262E]'
                  : 'bg-[#EBEDF2] text-[#0F172A] hover:bg-[#E2E5EC]'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${
                  isBookmarked
                    ? isDarkMode
                      ? 'fill-[#4ADE80] text-[#4ADE80]'
                      : 'fill-[#059669] text-[#059669]'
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
                  ? 'bg-[#16181D] text-[#F8FAFC] hover:bg-[#22262E]'
                  : 'bg-[#EBEDF2] text-[#0F172A] hover:bg-[#E2E5EC]'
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
              isDarkMode ? 'text-[#F8FAFC]' : 'text-[#0F172A]'
            }`}
          >
            {topic.title}
          </h1>
          {subtitle && (
            <p
              className={`mt-2.5 text-[15px] leading-relaxed ${
                isDarkMode ? 'text-[#A1A8B3]' : 'text-[#4B5563]'
              }`}
            >
              {subtitle}
            </p>
          )}

          <div
            className={`mt-4 flex items-center gap-2 text-xs font-semibold ${
              isDarkMode ? 'text-[#A1A8B3]' : 'text-[#4B5563]'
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
              isDarkMode ? 'bg-[#232730]' : 'bg-[#E2E4E8]'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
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
                  ? 'border-[#22252C] bg-[#0D0E12]'
                  : 'border-[#E2E5EC] bg-white'
              }`}
            >
              <span
                className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                  isDarkMode
                    ? 'border border-[#1E3A2F] bg-[#142A1C] text-[#4ADE80]'
                    : 'bg-[#ECFDF5] text-[#059669]'
                }`}
              >
                {topic.chapter}
              </span>

              {topic.verifiedBy && (
                <p
                  className={`mt-3 inline-flex items-center gap-1.5 text-xs font-semibold ${
                    isDarkMode ? 'text-[#B6FF55]' : 'text-[#15803D]'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" strokeWidth={2} />
                  Verified Note ({topic.verifiedBy})
                </p>
              )}

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setShowGist(true)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold transition-colors ${
                    isDarkMode
                      ? 'border-[#38421B] bg-[#212613] text-[#B6FF55]'
                      : 'border-[#ECD7A4] bg-[#F6E9C9] text-[#B45309]'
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
                      ? 'bg-[#4ADE80] text-[#052E16]'
                      : 'bg-[#059669] text-white'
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
                  isDarkMode ? 'bg-[#00D6C9]' : 'bg-[#059669]'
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
                      ? 'border-[#22252C] bg-[#0D0E12] text-[#00D6C9]'
                      : 'border-[#E2E5EC] bg-white text-[#059669]'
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

      {/* Active Audio Mini-Bar (only visible while listening) */}
      {isPlayingAudio && (
        <div className="fixed bottom-24 inset-x-0 z-30 mx-auto max-w-[26rem] px-4">
          <div className="keep-dark flex items-center justify-between rounded-full border border-[#22252C] bg-[#0D0E12] px-4 py-2 text-xs text-white shadow-xl">
            <span className="flex items-center gap-2 font-semibold">
              <Volume2 className="h-4 w-4 text-[#00D6C9]" strokeWidth={2} />
              Reading aloud ({audioSpeed.toFixed(1)}x)
            </span>
            <button
              type="button"
              onClick={stopAudio}
              className="font-bold text-[#00D6C9]"
            >
              Stop
            </button>
          </div>
        </div>
      )}

      {/* Floating Bottom Pill Dock */}
      <div className="fixed bottom-4 inset-x-0 z-30 mx-auto max-w-[26rem] px-4">
        <div className="keep-dark flex items-center justify-between rounded-full border border-[#262A33] bg-[#121418] px-4 py-2 text-white shadow-2xl">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              router.push('/');
            }}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-slate-400 transition-colors hover:text-white"
          >
            <Home className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContents(true)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-slate-400 transition-colors hover:text-white"
          >
            <List className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Contents</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeech}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-slate-400 transition-colors hover:text-white"
          >
            {isPlayingAudio ? (
              <Pause className="h-4 w-4 text-[#00D6C9]" strokeWidth={2} />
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
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition-colors hover:text-white disabled:opacity-30"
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
                  ? 'bg-[#4ADE80] text-[#052E16]'
                  : 'bg-[#059669] text-white'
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
                ? 'border-[#22252C] bg-[#0D0E12] text-[#F8FAFC]'
                : 'border-[#E2E5EC] bg-[#F4F5F8] text-[#0F172A]'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-[#22252C]' : 'border-[#E2E5EC]'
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
                          ? 'bg-[#142A1C] text-[#4ADE80]'
                          : 'bg-[#ECFDF5] text-[#059669]'
                        : isDarkMode
                          ? 'hover:bg-[#16181D]'
                          : 'hover:bg-[#EBEDF2]'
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
                ? 'border-[#22252C] bg-[#0D0E12] text-[#F8FAFC]'
                : 'border-[#E2E5EC] bg-[#F4F5F8] text-[#0F172A]'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-[#22252C]' : 'border-[#E2E5EC]'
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
                    ? 'bg-[#16181D] text-[#F8FAFC]'
                    : 'bg-[#EBEDF2] text-[#0F172A]'
                }`}
              >
                {isDarkMode ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" strokeWidth={2} />
                    Switch to Light
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-[#059669]" strokeWidth={2} />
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
                        ? 'bg-[#142A1C] text-[#4ADE80]'
                        : 'bg-[#ECFDF5] text-[#059669]'
                      : isDarkMode
                        ? 'bg-[#16181D] text-[#A1A8B3]'
                        : 'bg-[#EBEDF2] text-[#4B5563]'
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
                          ? 'bg-[#4ADE80] text-[#052E16]'
                          : 'bg-[#059669] text-white'
                        : isDarkMode
                          ? 'bg-[#16181D] text-[#A1A8B3]'
                          : 'bg-[#EBEDF2] text-[#4B5563]'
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
                  ? 'bg-[#212613] text-[#B6FF55]'
                  : 'bg-[#F6E9C9] text-[#B45309]'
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
                ? 'border-[#22252C] bg-[#0D0E12] text-[#F8FAFC]'
                : 'border-[#E2E5EC] bg-[#F4F5F8] text-[#0F172A]'
            }`}
          >
            <div
              className={`flex items-center justify-between border-b pb-3 ${
                isDarkMode ? 'border-[#22252C]' : 'border-[#E2E5EC]'
              }`}
            >
              <span
                className={`flex items-center gap-2 font-heading text-sm font-bold ${
                  isDarkMode ? 'text-[#B6FF55]' : 'text-[#B45309]'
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
                isDarkMode ? 'text-[#E2E6ED]' : 'text-[#1F242D]'
              }`}
            >
              {gistPoints.length > 0 ? (
                gistPoints.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className={`mt-1 h-4 w-4 shrink-0 ${
                        isDarkMode ? 'text-[#00D6C9]' : 'text-[#059669]'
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
                  ? 'bg-[#4ADE80] text-[#052E16]'
                  : 'bg-[#059669] text-white'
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
              isDarkMode ? 'bg-[#0D0E12]' : 'bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => setZoomSvg(null)}
              aria-label="Close zoomed diagram"
              className="absolute right-4 top-4 rounded-full bg-[#16181D] p-2 text-white"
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
