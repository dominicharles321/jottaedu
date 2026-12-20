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
import {
  FlowDiagramCard,
  StructuredDiagramCard,
  SvgDiagramCard,
  isSafeDiagramUrl,
  parseFlowDiagram,
  parseStructuredDiagram,
} from './DiagramViewer';

interface BookReaderProps {
  topicId: string;
  initialShowGist?: boolean;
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

type FontSizePreset = 'sm' | 'md' | 'lg';
const READER_FONT_KEY = 'jotta-reader-font-v1';

function renderInlineText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={index}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--accent-cyan)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export function BookReader({ topicId, initialShowGist = false, onBack }: BookReaderProps) {
  const router = useRouter();
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  const [topic, setTopic] = useState<TopicPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [showContents, setShowContents] = useState(false);
  const [showGist, setShowGist] = useState(initialShowGist);
  const [showMenu, setShowMenu] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [fontSize, setFontSize] = useState<FontSizePreset>('md');

  // Audio state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [audioSpeed, setAudioSpeed] = useState(1.0);
  const [naturalPacing, setNaturalPacing] = useState(true);
  const speechRef = useRef<SpeechEngine | null>(null);

  useEffect(() => {
    try {
      const savedSize = window.localStorage.getItem(READER_FONT_KEY);
      if (savedSize === 'sm' || savedSize === 'md' || savedSize === 'lg') {
        setFontSize(savedSize);
      }
    } catch {
      // ignore
    }
  }, []);

  const updateFontSize = (next: FontSizePreset) => {
    setFontSize(next);
    try {
      window.localStorage.setItem(READER_FONT_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setTopic(null);
    setCurrentPageIndex(0);
    setIsBookmarked(false);
    setIsAudioPaused(false);
    setIsPlayingAudio(false);
    setShowGist(initialShowGist);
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
  }, [initialShowGist, topicId]);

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

  const bodyTextClass =
    fontSize === 'sm'
      ? 'text-[15px] leading-[1.68]'
      : fontSize === 'lg'
        ? 'text-[18px] leading-[1.82]'
        : 'text-[16.5px] leading-[1.76]';

  const renderBodyContent = (content: string, sectionHeading: string) => {
    const blocks = content
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    return (
      <div className="space-y-5">
        {sectionHeading && (
          <div className="flex items-center gap-3 pt-1">
            <span className="h-6 w-1 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
            <h2 className="font-heading text-[21px] font-bold leading-snug tracking-tight text-[var(--text-primary)]">
              {sectionHeading}
            </h2>
          </div>
        )}

        {blocks.map((block, idx) => {
          // 1a. Structured labeled diagram block (for Nursing, Anatomy, Engineering schematics)
          if (/^```diagram/i.test(block)) {
            const raw = block.replace(/^```diagram\s*/i, '').replace(/```$/g, '').trim();
            const parsed = parseStructuredDiagram(raw);
            if (parsed) {
              return <StructuredDiagramCard key={idx} data={parsed} />;
            }
          }

          // 1b. Pathway / Process Flow Diagram block
          if (/^```flow/i.test(block)) {
            const raw = block.replace(/^```flow\s*/i, '').replace(/```$/g, '').trim();
            const parsed = parseFlowDiagram(raw);
            if (parsed) {
              return <FlowDiagramCard key={idx} data={parsed} />;
            }
          }

          // 1c. Safe Sanitized Vector SVG Diagram block
          if (/^```svg/i.test(block)) {
            const svgContent = block.replace(/^```svg\s*/i, '').replace(/```$/g, '').trim();
            return <SvgDiagramCard key={idx} rawSvg={svgContent} />;
          }

          // 1d. Standalone Markdown Image Diagram: ![alt](url "caption")
          const imgMatch = block.match(/^!\[([^\]]*)\]\(([^\s")]+)(?:\s+"([^"]*)")?\)$/);
          if (imgMatch && isSafeDiagramUrl(imgMatch[2])) {
            return (
              <StructuredDiagramCard
                key={idx}
                data={{
                  title: imgMatch[1].trim() || 'Study Diagram',
                  image: imgMatch[2].trim(),
                  caption: imgMatch[3]?.trim(),
                  paperBack: false,
                }}
              />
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
                className="flex items-stretch gap-3.5 rounded-2xl border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] p-4"
              >
                <div className="flex shrink-0 items-start pt-0.5">
                  <Lightbulb className="h-5 w-5 text-[var(--accent-cyan)]" strokeWidth={2} />
                </div>
                <div className="w-[1.5px] shrink-0 rounded-full bg-[var(--accent-cyan)]/50" />
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-sm font-bold text-[var(--accent-cyan)]">
                    {titleLabel}
                  </p>
                  <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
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
                className="flex items-start gap-3.5 rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-4"
              >
                <BarChart2
                  className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-violet)]"
                  strokeWidth={2.2}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-sm font-bold text-[var(--accent-violet)]">
                    {titleLabel}
                  </p>
                  <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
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
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <p className="font-heading text-xs font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                  Examples
                </p>
                <ul className="mt-2.5 space-y-2">
                  {lines.map((line, lineIdx) => (
                    <li
                      key={lineIdx}
                      className={`flex items-start gap-2.5 text-[var(--text-primary)] ${bodyTextClass}`}
                    >
                      <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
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
                <span className="h-5 w-1 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
                <h3 className="font-heading text-lg font-bold tracking-tight text-[var(--text-primary)]">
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
                    className={`flex items-start gap-2.5 text-[var(--text-primary)] ${bodyTextClass}`}
                  >
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
                    <span>{renderInlineText(item.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''))}</span>
                  </li>
                ))}
              </ul>
            );
          }

          // 7. Standard Editorial Paragraph
          return (
            <p key={idx} className={`font-normal text-[var(--text-primary)] ${bodyTextClass}`}>
              {renderInlineText(block)}
            </p>
          );
        })}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-secondary)]">
        <div className="mx-auto max-w-[42rem] space-y-4">
          <div className="h-9 w-24 animate-pulse rounded-full bg-[var(--bg-surface-sub)]" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[var(--bg-surface-sub)]" />
          <div className="h-44 w-full animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
        </div>
      </div>
    );
  }

  if (error || !topic) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-primary)]">
        <div className="mx-auto max-w-[42rem] rounded-2xl border border-rose-500/35 bg-[var(--bg-surface)] p-6">
          <p className="text-sm font-medium text-rose-500">{error || 'Topic unavailable.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="jotta-btn-cyan mt-4 rounded-xl px-4 py-2 text-xs font-extrabold"
          >
            Back to Topics
          </button>
        </div>
      </div>
    );
  }

  if (topic.locked) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-primary)]">
        <div className="mx-auto max-w-[42rem] space-y-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
            Back
          </button>
          {topic.lockReason === 'DEVICE_LOCKED' ? (
            <DeviceLockCard
              movesUsed={topic.movesUsed ?? 0}
              movesRemaining={topic.movesRemaining ?? 0}
              onMoved={() => window.location.reload()}
            />
          ) : (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                {topic.course.code}
              </p>
              <h1 className="mt-2 font-heading text-2xl font-bold text-[var(--text-primary)]">
                {topic.title}
              </h1>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                This topic requires an active Semester Pass.
              </p>
              <button
                type="button"
                onClick={() => router.push('/?tab=pass')}
                className="jotta-btn-cyan mt-5 rounded-xl px-5 py-3 text-sm font-extrabold"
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
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] pb-36 text-[var(--text-primary)] transition-colors">
      {/* Clean Sticky Reader Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-[42rem] grid-cols-[1fr_auto_1fr] items-center px-4 py-3">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onBack();
            }}
            aria-label="Back to course topics"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
          </button>

          <span className="justify-self-center rounded-full border border-[var(--accent-cyan)]/30 bg-[var(--accent-cyan-tint)] px-3.5 py-1 font-heading text-xs font-extrabold tracking-wide text-[var(--accent-cyan)]">
            {topic.course.code}
          </span>

          <div className="flex items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={toggleBookmark}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark lesson'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <Bookmark
                className={`h-4 w-4 ${
                  isBookmarked ? 'fill-[var(--accent-cyan)] text-[var(--accent-cyan)]' : ''
                }`}
                strokeWidth={2}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowMenu(true)}
              aria-label="Reader options"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
        {/* Crisp slim reading progress indicator */}
        <div className="h-[2.5px] w-full bg-[var(--bg-surface-sub)]">
          <div
            className="h-full origin-left bg-[var(--accent-cyan)] transition-transform duration-200"
            style={{ transform: `scaleX(${Math.max(0.03, progressPercent / 100)})` }}
          />
        </div>
      </header>

      {/* Main Editorial Container */}
      <main className="mx-auto max-w-[42rem] px-5 pt-5">
        {/* Hero Title + Subtitle */}
        <div className="mb-6">
          <h1 className="font-heading text-[26px] font-extrabold leading-[1.18] tracking-tight text-[var(--text-primary)] sm:text-[31px]">
            {topic.title}
          </h1>
          {subtitle && (
            <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
            <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2} />
            <span className="tabular-nums">
              Page {currentPageIndex + 1} of {totalPages}
            </span>
            <span>·</span>
            <span className="tabular-nums">~{readingMinutes} min read</span>
            {topic.verifiedBy && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-[var(--accent-cyan)]">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                  Verified
                </span>
              </>
            )}
          </div>
        </div>

        {/* Cover Page */}
        {currentPage?.type === 'cover' && (
          <section className="space-y-4 pt-1">
            <div className="jotta-sheen-surface rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <span className="inline-block rounded-full bg-[var(--accent-cyan-tint)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                {topic.chapter}
              </span>

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={totalPages <= 1}
                  className="jotta-btn-cyan flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold disabled:opacity-40"
                >
                  Start Reading
                  <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGist(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--accent-violet-tint)] px-4 py-3 text-xs font-bold text-[var(--accent-violet)]"
                >
                  <Zap className="h-4 w-4" strokeWidth={2} />
                  60-Second Gist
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
          <QuizPage questions={currentPage.quiz} />
        )}

        {/* Sources Page */}
        {currentPage?.type === 'sources' && currentPage.sources && (
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="h-6 w-1 rounded-full bg-[var(--accent-cyan)]" />
              <h2 className="font-heading text-xl font-bold text-[var(--text-primary)]">
                Academic Sources
              </h2>
            </div>
            <ul className="space-y-2.5">
              {currentPage.sources.map((url, idx) =>
                isSafeDiagramUrl(url) ? (
                  <li
                    key={idx}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 font-mono text-xs break-all text-[var(--accent-cyan)]"
                  >
                    <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                      {url}
                    </a>
                  </li>
                ) : null
              )}
            </ul>
          </section>
        )}
      </main>

      {/* Active Audio Mini-Bar */}
      {isPlayingAudio && (
        <div className="fixed inset-x-0 bottom-24 z-30 mx-auto max-w-[26rem] px-4">
          <div className="flex items-center justify-between rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-primary)] shadow-lg">
            <span className="flex items-center gap-2 font-semibold">
              <Volume2 className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
              Reading aloud ({audioSpeed.toFixed(1)}x)
            </span>
            <button type="button" onClick={stopAudio} className="font-bold text-[var(--accent-cyan)]">
              Stop
            </button>
          </div>
        </div>
      )}

      {/* Adaptive Bottom Pill Dock (Light/Dark safe) */}
      <div className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-[26rem] px-4">
        <div className="jotta-sheen-surface flex items-center justify-between rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-[var(--text-primary)] shadow-xl">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              router.push('/?tab=courses');
            }}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <Home className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Courses</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContents(true)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <List className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Contents</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeech}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            {isPlayingAudio ? (
              <Pause className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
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
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentPageIndex >= totalPages - 1}
              aria-label="Next page"
              className="jotta-btn-cyan flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-35"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Table of Contents Sheet */}
      {showContents && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          onClick={() => setShowContents(false)}
        >
          <div
            className="jotta-slide-up max-h-[75vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="font-heading text-base font-bold">Lesson Contents</h3>
              <button
                type="button"
                onClick={() => setShowContents(false)}
                aria-label="Close contents"
                className="p-1 text-[var(--text-secondary)]"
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
                        ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]'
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

      {/* Reader Settings Sheet */}
      {showMenu && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          onClick={() => setShowMenu(false)}
        >
          <div
            className="jotta-slide-up w-full max-w-md space-y-4 rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="font-heading text-base font-bold">Reader Settings</h3>
              <button
                type="button"
                onClick={() => setShowMenu(false)}
                aria-label="Close reader settings"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {/* Reading Font Size */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Text Size</span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'sm', label: 'A-' },
                    { id: 'md', label: 'A' },
                    { id: 'lg', label: 'A+' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateFontSize(opt.id)}
                    className={`min-h-[34px] min-w-[40px] rounded-xl text-xs font-extrabold ${
                      fontSize === opt.id
                        ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                        : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Global Light/Dark Toggle */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Theme Mode</span>
              <button
                type="button"
                onClick={() => setIsDarkMode((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)]"
              >
                {isDarkMode ? (
                  <>
                    <Sun className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={2} />
                    Switch to Light
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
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
                      ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                      : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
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
                        ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                        : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {speed.toFixed(1)}x
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                setShowGist(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-violet-tint)] py-3 text-xs font-bold text-[var(--accent-violet)]"
            >
              <Zap className="h-4 w-4" strokeWidth={2} />
              Open 60-Second Gist
            </button>
          </div>
        </div>
      )}

      {/* 60-Second Gist Modal */}
      {showGist && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setShowGist(false)}
        >
          <div
            className="jotta-slide-up w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <span className="flex items-center gap-2 font-heading text-sm font-bold text-[var(--accent-violet)]">
                <Zap className="h-4 w-4" strokeWidth={2} />
                60-Second Gist (Exam Focus)
              </span>
              <button
                type="button"
                onClick={() => setShowGist(false)}
                aria-label="Close gist"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
              {gistPoints.length > 0 ? (
                gistPoints.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-cyan)]"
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
              className="jotta-btn-cyan w-full rounded-xl py-3 text-xs font-extrabold"
            >
              Back to Lesson
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookReader;
