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
  ClipboardCheck,
  FileText,
  FolderOpen,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  WifiOff,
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
  description?: string;
  level?: string;
  isNational?: boolean;
  school?: { id: string; shortName: string; name: string } | null;
  department?: string;
  topics: CourseTopic[];
  hasActivePass: boolean;
  deviceLocked: { movesUsed: number; movesRemaining: number } | null;
}

type DetailTab = 'lessons' | 'overview' | 'resources' | 'assessments';

const COMPLETED_TOPICS_KEY = 'jotta-completed-topics-v1';
const OFFLINE_TOPIC_PREFIX = 'jotta-offline-topic:';

export default function CoursePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const courseId = params.id;
  const requestedMode = searchParams.get('mode');
  const requestedTopicId = searchParams.get('topic');
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  const [course, setCourse] = useState<CourseDetails | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [openGistOnLoad, setOpenGistOnLoad] = useState(false);
  const [lockedTopic, setLockedTopic] = useState<CourseTopic | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('lessons');
  const [completedTopics, setCompletedTopics] = useState<string[]>([]);
  const [offlineTopicIds, setOfflineTopicIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COMPLETED_TOPICS_KEY);
      if (raw) setCompletedTopics(JSON.parse(raw) as string[]);
    } catch {
      // ignore
    }

    fetch('/api/courses/progress', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authenticated?: boolean; state?: { completedTopics?: string[] } } | null) => {
        if (data?.authenticated && Array.isArray(data.state?.completedTopics)) {
          setCompletedTopics(data.state.completedTopics);
          try {
            window.localStorage.setItem(
              COMPLETED_TOPICS_KEY,
              JSON.stringify(data.state.completedTopics)
            );
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // ignore offline
      });
  }, []);

  useEffect(() => {
    if (!course) return;
    try {
      const saved: string[] = [];
      for (const topic of course.topics) {
        if (window.localStorage.getItem(`${OFFLINE_TOPIC_PREFIX}${topic.id}`)) {
          saved.push(topic.id);
        }
      }
      setOfflineTopicIds(saved);
    } catch {
      // ignore
    }
  }, [course, selectedTopicId]);

  useEffect(() => {
    let active = true;
    let hadCachedCourse = false;
    setSelectedTopicId(null);
    setOpenGistOnLoad(false);
    setLockedTopic(null);
    setError('');

    const cacheKey = `jotta-course-cache:${courseId}`;
    try {
      const cachedRaw = window.localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as CourseDetails;
        if (cached && cached.id === courseId && Array.isArray(cached.topics)) {
          hadCachedCourse = true;
          setCourse(cached);
          setLoading(false);
          if (requestedTopicId) {
            const match = cached.topics.find((t) => t.id === requestedTopicId);
            if (match && (match.isFreePreview || cached.hasActivePass)) {
              setSelectedTopicId(match.id);
            }
          } else if (requestedMode === 'gist' && cached.topics.length > 0) {
            const firstReadable = cached.topics.find(
              (topic) => topic.isFreePreview || cached.hasActivePass
            );
            if (firstReadable) {
              setOpenGistOnLoad(true);
              setSelectedTopicId(firstReadable.id);
            }
          }
        }
      }
    } catch {
      // ignore malformed cache
    }

    if (!hadCachedCourse) {
      setLoading(true);
    }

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
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify(result));
        } catch {
          // ignore storage quota
        }
        if (!hadCachedCourse) {
          // Honor ?topic=<id> shortcut from Pick Up Where You Left Off card
          if (requestedTopicId) {
            const match = result.topics.find((t) => t.id === requestedTopicId);
            if (match && (match.isFreePreview || result.hasActivePass)) {
              setSelectedTopicId(match.id);
              return;
            }
          }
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
        }
      })
      .catch((cause: unknown) => {
        if (active && !hadCachedCourse) {
          setError(cause instanceof Error ? cause.message : 'Could not load this course.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, requestedMode, requestedTopicId]);

  const chapters = useMemo(() => {
    const grouped = new Map<string, CourseTopic[]>();
    for (const topic of course?.topics ?? []) {
      const topics = grouped.get(topic.chapter) ?? [];
      topics.push(topic);
      grouped.set(topic.chapter, topics);
    }
    return Array.from(grouped.entries());
  }, [course]);

  const completedInCourse = useMemo(() => {
    if (!course) return 0;
    const idSet = new Set(completedTopics);
    return course.topics.filter((t) => idSet.has(t.id)).length;
  }, [completedTopics, course]);

  const freePreviewCount = useMemo(
    () => course?.topics.filter((t) => t.isFreePreview).length ?? 0,
    [course]
  );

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
            pageIndex: 0,
            totalPages: 1,
            updatedAt: new Date().toISOString(),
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
        courseId={courseId}
        initialShowGist={openGistOnLoad}
        onBack={() => {
          setSelectedTopicId(null);
          setOpenGistOnLoad(false);
          try {
            const raw = window.localStorage.getItem(COMPLETED_TOPICS_KEY);
            if (raw) setCompletedTopics(JSON.parse(raw) as string[]);
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  const firstReadableTopic = course?.topics.find(
    (topic) => topic.isFreePreview || course.hasActivePass
  );

  const scopeBadge =
    course?.isNational === false && course.school
      ? `${course.school.shortName}${course.department ? ` · ${course.department}` : ''}`
      : 'All Universities (National)';
  const formattedLevel = course?.level ? `${course.level.replace(/^L/, '')}L` : null;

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

        {/* Course Title & Scope Summary */}
        <div className="mb-5">
          {course && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                {scopeBadge}
              </span>
              {formattedLevel && (
                <span className="rounded-md bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--accent-violet)]">
                  {formattedLevel}
                </span>
              )}
            </div>
          )}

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
              {completedInCourse > 0 && (
                <>
                  <span>·</span>
                  <span className="font-bold tabular-nums text-[var(--accent-positive)]">
                    {completedInCourse}/{course.topics.length} finished
                  </span>
                </>
              )}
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

        {/* Crisp 4-Tab Bar: Lessons · Overview · Resources · Assessments */}
        {course && !lockedTopic && (
          <div className="mb-5 grid grid-cols-4 gap-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
            {(
              [
                { id: 'lessons', label: 'Lessons', icon: BookOpen },
                { id: 'overview', label: 'Overview', icon: FileText },
                { id: 'resources', label: 'Resources', icon: FolderOpen },
                { id: 'assessments', label: 'Assessments', icon: ClipboardCheck },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-bold transition-colors sm:flex-row sm:gap-1.5 sm:text-xs ${
                    active
                      ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div role="status" className="space-y-3">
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
        ) : activeTab === 'lessons' ? (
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
                      const isDone = completedTopics.includes(topic.id);
                      const isCached = offlineTopicIds.includes(topic.id);
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => openTopic(topic, false)}
                          className="jotta-press flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors hover:bg-[var(--bg-surface-sub)]"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${
                              isDone
                                ? 'bg-[var(--accent-positive-tint)] text-[var(--accent-positive)]'
                                : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4" strokeWidth={2.4} />
                            ) : (
                              topic.order
                            )}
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
                              {isCached && (
                                <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-violet)]">
                                  <WifiOff className="h-3 w-3" strokeWidth={2} /> Offline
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
        ) : activeTab === 'overview' ? (
          <section className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div>
              <h2 className="font-heading text-base font-bold">About this course</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                {course.description?.trim() ||
                  `${course.code} breaks down core university topics into simple explanations, academic depth, exam traps, diagrams, and quick practice checks.`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: 'Chapters', value: chapters.length },
                { label: 'Topics', value: course.topics.length },
                { label: 'Free previews', value: freePreviewCount },
                { label: 'Completed', value: completedInCourse },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-center"
                >
                  <p className="font-heading text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                    {stat.value}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              <p className="font-bold text-[var(--text-primary)]">
                {course.isNational === false && course.school
                  ? `University-aligned (${scopeBadge})`
                  : 'Open National Course'}
              </p>
              <p className="mt-1">
                {course.isNational === false && course.school
                  ? 'Tailored for students following this school and department curriculum.'
                  : 'Covers foundational concepts shared across Nigerian universities.'}
              </p>
            </div>
          </section>
        ) : activeTab === 'resources' ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]">
                  <WifiOff className="h-5 w-5" strokeWidth={2} />
                </span>
                <div>
                  <h2 className="font-heading text-sm font-bold">Offline Reading Cache</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {offlineTopicIds.length} of {course.topics.length} topic
                    {course.topics.length === 1 ? '' : 's'} saved on this device. Any note you open
                    is automatically cached so you can revise even with poor network.
                  </p>
                </div>
              </div>
            </div>

            <Link
              href="/cgpa"
              className="jotta-press flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
                  <Calculator className="h-5 w-5" strokeWidth={2} />
                </span>
                <div>
                  <p className="font-heading text-sm font-bold">CGPA Calculator</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Simulate how {course.code} affects your semester GPA.
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
            </Link>

            {firstReadableTopic && (
              <button
                type="button"
                onClick={() => openTopic(firstReadableTopic, true)}
                className="jotta-press flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-left"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]">
                    <Zap className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div>
                    <p className="font-heading text-sm font-bold">60-Second Gist</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Jump straight to bulleted exam takeaways for {firstReadableTopic.title}.
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
              </button>
            )}
          </div>
        ) : (
          <section className="space-y-3">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Every lesson includes Quick Checks and practice MCQs. Any question you miss is
              automatically added to your{' '}
              <span className="font-bold text-[var(--text-primary)]">Weak-Spot Review</span> queue
              on the Courses tab for spaced revision.
            </div>

            <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              {course.topics.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-secondary)]">
                  No topic quizzes available yet.
                </p>
              ) : (
                course.topics.map((topic) => {
                  const canRead = topic.isFreePreview || course.hasActivePass;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => openTopic(topic, false)}
                      className="jotta-press flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-sub)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-heading text-sm font-bold text-[var(--text-primary)]">
                          {topic.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {topic.chapter} · Practice MCQs &amp; Explain-It-Back
                        </p>
                      </div>
                      {canRead ? (
                        <span className="shrink-0 rounded-full bg-[var(--accent-cyan-tint)] px-3 py-1 text-[11px] font-bold text-[var(--accent-cyan)]">
                          Open
                        </span>
                      ) : (
                        <Lock className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
