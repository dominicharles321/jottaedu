'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Zap,
} from 'lucide-react';
import BookReader from '@/components/Reader/BookReader';
import { DeviceLockCard } from '@/components/DeviceLockCard';
import { useAppTheme } from '@/components/ThemeProvider';

interface CourseTopic {
  id: string;
  chapter: string;
  title: string;
  order: number;
  isFreePreview: boolean;
  verifiedBy: string | null;
  sizeBytes: number;
}

interface CourseDetails {
  id: string;
  code: string;
  title: string;
  topics: CourseTopic[];
  hasActivePass: boolean;
  deviceLocked: { movesUsed: number; movesRemaining: number } | null;
}

export default function CoursePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const courseId = params.id;
  const requestedMode = searchParams.get('mode');
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  const [course, setCourse] = useState<CourseDetails | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [openGistOnLoad, setOpenGistOnLoad] = useState(false);
  const [lockedTopic, setLockedTopic] = useState<CourseTopic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setSelectedTopicId(null);
    setOpenGistOnLoad(false);
    setLockedTopic(null);
    setLoading(true);
    setError('');
    fetch(`/api/courses/${encodeURIComponent(courseId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok) {
          const message =
            result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
              ? result.error
              : 'Could not load this course.';
          throw new Error(message);
        }
        return result as CourseDetails;
      })
      .then((result) => {
        if (!active) return;
        setCourse(result);
        // Honor ?mode=gist shortcut from Courses tab
        if (requestedMode === 'gist' && result.topics.length > 0) {
          const firstReadable = result.topics.find(
            (topic) => topic.isFreePreview || result.hasActivePass
          );
          if (firstReadable) {
            setOpenGistOnLoad(true);
            setSelectedTopicId(firstReadable.id);
          }
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load this course.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, requestedMode]);

  const chapters = useMemo(() => {
    const grouped = new Map<string, CourseTopic[]>();
    for (const topic of course?.topics ?? []) {
      const topics = grouped.get(topic.chapter) ?? [];
      topics.push(topic);
      grouped.set(topic.chapter, topics);
    }
    return Array.from(grouped.entries());
  }, [course]);

  const openTopic = (topic: CourseTopic, startGist = false) => {
    if (topic.isFreePreview || course?.hasActivePass) {
      setLockedTopic(null);
      setOpenGistOnLoad(startGist);
      setSelectedTopicId(topic.id);
      try {
        window.localStorage.setItem(
          'jotta-last-read-v1',
          JSON.stringify({
            courseId,
            courseCode: course?.code ?? '',
            courseTitle: course?.title ?? '',
            topicId: topic.id,
            topicTitle: topic.title,
            savedAt: Date.now(),
          })
        );
      } catch {
        // ignore storage errors
      }
    } else {
      setLockedTopic(topic);
      setSelectedTopicId(null);
    }
  };

  if (selectedTopicId) {
    return (
      <BookReader
        topicId={selectedTopicId}
        initialShowGist={openGistOnLoad}
        onBack={() => {
          setSelectedTopicId(null);
          setOpenGistOnLoad(false);
        }}
      />
    );
  }

  const firstReadableTopic = course?.topics.find(
    (topic) => topic.isFreePreview || course.hasActivePass
  );

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] px-4 pb-16 pt-4 text-[var(--text-primary)] sm:px-6">
      <div className="mx-auto max-w-2xl">
        {/* Clean Light/Dark-Safe Top Bar */}
        <header className="mb-6 flex items-center justify-between gap-2">
          <Link
            href="/?tab=courses"
            aria-label="Back to courses"
            className="jotta-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={2.2} />
          </Link>

          <div className="flex min-w-0 flex-1 items-center justify-center">
            {course && (
              <span className="inline-flex items-center rounded-full border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] px-3.5 py-1 font-heading text-xs font-extrabold tracking-wide text-[var(--accent-cyan)]">
                {course.code}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDarkMode((prev) => !prev)}
              aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="jotta-press inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              {isDarkMode ? (
                <Sun className="h-[18px] w-[18px]" strokeWidth={2} />
              ) : (
                <Moon className="h-[18px] w-[18px]" strokeWidth={2} />
              )}
            </button>
            <Link
              href="/cgpa"
              aria-label="Open CGPA calculator"
              className="jotta-press inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-cyan)]"
            >
              <Calculator className="h-[18px] w-[18px]" strokeWidth={2} />
            </Link>
          </div>
        </header>

        {/* Course Title & Clear Summary */}
        <div className="mb-6">
          <h1 className="font-heading text-2xl font-extrabold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {course ? course.title : loading ? 'Loading course…' : 'Course Topics'}
          </h1>
          {course && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {course.topics.length} {course.topics.length === 1 ? 'topic' : 'topics'}
              </span>
              <span>·</span>
              <span>Notes, diagrams &amp; quizzes</span>
            </div>
          )}

          {firstReadableTopic && !lockedTopic && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openTopic(firstReadableTopic, false)}
                className="jotta-btn-cyan inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 font-heading text-xs font-extrabold"
              >
                <BookOpen className="h-4 w-4" strokeWidth={2.2} />
                Start Reading
              </button>
              <button
                type="button"
                onClick={() => openTopic(firstReadableTopic, true)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 text-xs font-bold text-[var(--accent-violet)]"
              >
                <Zap className="h-4 w-4" strokeWidth={2.2} />
                60s Gist
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div
            role="status"
            className="space-y-3"
          >
            <div className="h-24 animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
            <div className="h-20 animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
          </div>
        ) : error || !course ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-sm font-medium text-rose-500"
          >
            {error || 'Course not found.'}
          </div>
        ) : lockedTopic ? (
          course.deviceLocked ? (
            <div className="space-y-4">
              <DeviceLockCard
                isDarkMode={isDarkMode}
                movesUsed={course.deviceLocked.movesUsed}
                movesRemaining={course.deviceLocked.movesRemaining}
                onMoved={() => window.location.reload()}
              />
              <button
                type="button"
                onClick={() => setLockedTopic(null)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)]"
              >
                Back to topics
              </button>
            </div>
          ) : (
            <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]">
                <Lock className="h-6 w-6" strokeWidth={2} />
              </div>
              <p className="mt-5 text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Pass Required
              </p>
              <h2 className="mt-2 font-heading text-2xl font-bold text-[var(--text-primary)]">
                {lockedTopic.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
                Unlock the full {course.code} library with the Semester Pass.
              </p>
              <div className="mt-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4">
                <p className="font-heading text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                  ₦2,500{' '}
                  <span className="font-sans text-sm font-medium text-[var(--text-secondary)]">
                    for the semester
                  </span>
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Full course notes, zoomable diagrams, 60-second gists, listen mode, and quizzes.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/?tab=pass"
                  className="jotta-btn-cyan inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold"
                >
                  View Semester Pass <ChevronRight className="h-4 w-4" strokeWidth={2} />
                </Link>
                <button
                  type="button"
                  onClick={() => setLockedTopic(null)}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)]"
                >
                  Back to topics
                </button>
              </div>
            </section>
          )
        ) : (
          <div className="space-y-4">
            {chapters.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
                No published topics are available for this course yet.
              </div>
            ) : (
              chapters.map(([chapter, topics]) => (
                <section
                  key={chapter}
                  className="jotta-sheen-surface overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                >
                  <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-3">
                    <h2 className="font-heading text-sm font-bold text-[var(--text-primary)]">
                      {chapter}
                    </h2>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {topics.map((topic) => {
                      const canRead = topic.isFreePreview || course.hasActivePass;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => openTopic(topic, false)}
                          className="jotta-press flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-[var(--bg-surface-sub)]"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-xs font-extrabold tabular-nums text-[var(--text-secondary)]">
                            {topic.order}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-heading text-[14.5px] font-bold leading-snug text-[var(--text-primary)]">
                              {topic.title}
                            </span>
                            <span className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
                              <span className="tabular-nums">
                                {Math.max(1, Math.ceil(topic.sizeBytes / 1024))} KB
                              </span>
                              {topic.verifiedBy && (
                                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-cyan)]">
                                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} /> Verified
                                </span>
                              )}
                            </span>
                          </span>
                          {topic.isFreePreview ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--accent-cyan)]">
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.2} /> Free
                            </span>
                          ) : canRead ? (
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]"
                              strokeWidth={2.2}
                            />
                          ) : (
                            <Lock
                              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        )}
      </div>
    </main>
  );
}
