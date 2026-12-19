'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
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
  const courseId = params.id;
  const { isDarkMode, setIsDarkMode } = useAppTheme();

  const [course, setCourse] = useState<CourseDetails | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [lockedTopic, setLockedTopic] = useState<CourseTopic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setSelectedTopicId(null);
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
        if (active) setCourse(result);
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
  }, [courseId]);

  const chapters = useMemo(() => {
    const grouped = new Map<string, CourseTopic[]>();
    for (const topic of course?.topics ?? []) {
      const topics = grouped.get(topic.chapter) ?? [];
      topics.push(topic);
      grouped.set(topic.chapter, topics);
    }
    return Array.from(grouped.entries());
  }, [course]);

  const openTopic = (topic: CourseTopic) => {
    if (topic.isFreePreview || course?.hasActivePass) {
      setLockedTopic(null);
      setSelectedTopicId(topic.id);
    } else {
      setLockedTopic(topic);
      setSelectedTopicId(null);
    }
  };

  if (selectedTopicId) {
    return <BookReader topicId={selectedTopicId} onBack={() => setSelectedTopicId(null)} />;
  }

  return (
    <main
      data-theme={isDarkMode ? 'dark' : 'light'}
      className="min-h-screen bg-[#000000] px-4 pb-12 pt-5 text-[#F5F5F7] sm:px-6"
    >
      <div className="mx-auto max-w-3xl">
        <nav className="mb-6 flex items-start gap-3">
          <Link
            href="/"
            aria-label="Back to Jotta home"
            className="rounded-xl border border-[#22252C] bg-[var(--bg-control)] p-2.5 text-[#C4C8D1]"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={2} />
          </Link>
          <div className="min-w-0 flex-1">
            {course ? (
              <>
                <span className="inline-flex rounded-full bg-[#00D6C9]/10 px-3 py-1 text-xs font-bold text-[#00D6C9]">
                  {course.code}
                </span>
                <h1 className="mt-2 font-heading text-xl font-bold text-[#F5F5F7]">{course.title}</h1>
              </>
            ) : (
              <h1 className="font-heading text-xl font-bold">Course Topics</h1>
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsDarkMode((prev) => !prev)}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-xl border border-[#22252C] bg-[var(--bg-control)] p-2.5 text-[#F5F5F7]"
          >
            {isDarkMode ? <Sun className="h-5 w-5" strokeWidth={2} /> : <Moon className="h-5 w-5" strokeWidth={2} />}
          </button>
          <Link
            href="/cgpa"
            aria-label="Open CGPA calculator"
            className="rounded-xl border border-[#22252C] bg-[var(--bg-control)] p-2.5 text-[#00D6C9]"
          >
            <Calculator className="h-5 w-5" strokeWidth={2} />
          </Link>
        </nav>

        {loading ? (
          <div role="status" className="rounded-2xl border border-[#22252C] bg-[#0D0E12] p-6 text-sm text-[#969BA7]">
            Loading published topics…
          </div>
        ) : error || !course ? (
          <div role="alert" className="rounded-2xl border border-[#FF5364]/30 bg-[#0D0E12] p-6 text-sm text-[#FF8A96]">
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
                className="rounded-xl border border-[#22252C] px-4 py-3 text-sm font-semibold text-[#C4C8D1]"
              >
                Back to topics
              </button>
            </div>
          ) : (
          <section className="rounded-3xl border border-[#22252C] bg-[#0D0E12] p-6 sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#B6FF55]/10 text-[#B6FF55]">
              <Lock className="h-6 w-6" strokeWidth={2} />
            </div>
            <p className="mt-5 text-xs font-bold uppercase tracking-widest text-[#969BA7]">Pass Required</p>
            <h2 className="mt-2 font-heading text-2xl font-bold">{lockedTopic.title}</h2>
            <p className="mt-2 text-sm leading-6 text-[#969BA7]">
              Unlock the full {course.code} library with the Founding Semester Pass.
            </p>
            <div className="mt-5 rounded-2xl border border-[#22252C] bg-[#16181D] p-4">
              <p className="font-heading text-lg font-bold tabular-nums text-[#F5F5F7]">
                ₦2,500 <span className="font-sans text-sm font-medium text-[#969BA7]">for the semester</span>
              </p>
              <p className="mt-1 text-xs text-[#969BA7]">
                Full course notes, 60-second gists, listen mode, and quizzes.
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/?tab=pass"
                className="inline-flex items-center gap-2 rounded-xl bg-[#047857] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#065F46]"
              >
                View Semester Pass <ChevronRight className="h-4 w-4" strokeWidth={2} />
              </Link>
              <button
                type="button"
                onClick={() => setLockedTopic(null)}
                className="rounded-xl border border-[#22252C] px-4 py-3 text-sm font-semibold text-[#C4C8D1]"
              >
                Back to topics
              </button>
            </div>
          </section>
          )
        ) : (
          <div className="space-y-5">
            {chapters.length === 0 ? (
              <div className="rounded-2xl border border-[#22252C] bg-[#0D0E12] p-6 text-sm text-[#969BA7]">
                No published topics are available for this course yet.
              </div>
            ) : (
              chapters.map(([chapter, topics]) => (
                <section key={chapter} className="overflow-hidden rounded-2xl border border-[#22252C] bg-[#0D0E12]">
                  <h2 className="border-b border-[#22252C] px-4 py-3 font-heading text-sm font-bold text-[#F5F5F7]">
                    {chapter}
                  </h2>
                  <div className="divide-y divide-[#22252C]">
                    {topics.map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => openTopic(topic)}
                        className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-[#16181D]"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#16181D] text-xs font-bold tabular-nums text-[#969BA7]">
                          {topic.order}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[#F5F5F7]">{topic.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#969BA7]">
                            <span className="tabular-nums">{Math.max(1, Math.ceil(topic.sizeBytes / 1024))} KB</span>
                            {topic.verifiedBy && (
                              <span className="inline-flex items-center gap-1 text-[#00D6C9]">
                                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} /> Verified
                              </span>
                            )}
                          </span>
                        </span>
                        {topic.isFreePreview ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#B6FF55]/10 px-2.5 py-1 text-[10px] font-bold text-[#B6FF55]">
                            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} /> Free Preview
                          </span>
                        ) : (
                          <Lock className="h-4 w-4 shrink-0 text-[#969BA7]" strokeWidth={2} />
                        )}
                        {topic.isFreePreview && (
                          <BookOpen className="hidden h-4 w-4 shrink-0 text-[#00D6C9] sm:block" strokeWidth={2} />
                        )}
                      </button>
                    ))}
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
