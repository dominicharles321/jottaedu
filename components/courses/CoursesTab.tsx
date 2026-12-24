'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { Course } from '@/components/shell/types';
import { renderInlineText } from '@/lib/reader/inlineText';

interface CoursesTabProps {
  courses: Course[];
  level: '100' | '200' | '300' | '400';
  levelLocked?: boolean;
  lockedSchoolShort?: string;
  hasStudentProfile?: boolean;
  studentDepartment?: string;
  showAllCourses?: boolean;
  onToggleShowAllCourses?: (showAll: boolean) => void;
  searchQuery: string;
  onLevelChange: (level: '100' | '200' | '300' | '400') => void;
  onSearchChange: (value: string) => void;
}

interface LastReadState {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  topicId?: string;
  topicTitle: string;
  pageIndex?: number;
  totalPages?: number;
  updatedAt?: string;
}

interface WeakSpotItem {
  id: string;
  courseCode: string;
  topicId: string;
  topicTitle: string;
  question: string;
  options: string[];
  answer: number;
  why: string;
  misses: number;
  streak: number;
  nextReviewAt: string;
}

const BOOKMARKS_KEY = 'jotta-bookmarked-courses-v1';
const LAST_READ_KEY = 'jotta-last-read-v1';
const WEAK_SPOTS_KEY = 'jotta-weak-spots-v1';
const COMPLETED_TOPICS_KEY = 'jotta-completed-topics-v1';

export function CoursesTab({
  courses,
  level,
  levelLocked = false,
  lockedSchoolShort,
  hasStudentProfile = false,
  studentDepartment = '',
  showAllCourses = false,
  onToggleShowAllCourses,
  searchQuery,
  onLevelChange,
  onSearchChange,
}: CoursesTabProps) {
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [lastRead, setLastRead] = useState<LastReadState | null>(null);
  const [weakSpots, setWeakSpots] = useState<WeakSpotItem[]>([]);
  const [isAuthed, setIsAuthed] = useState(false);

  // Weak-Spot quick review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [pickedOption, setPickedOption] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    // 1. Read local cache immediately for instant paint & offline resilience
    try {
      const saved = window.localStorage.getItem(BOOKMARKS_KEY);
      if (saved) setBookmarkedIds(JSON.parse(saved) as string[]);

      const recent = window.localStorage.getItem(LAST_READ_KEY);
      if (recent) {
        const parsed = JSON.parse(recent) as Partial<LastReadState>;
        if (parsed.courseId && parsed.courseCode && parsed.topicTitle) {
          setLastRead({
            courseId: parsed.courseId,
            courseCode: parsed.courseCode,
            courseTitle: parsed.courseTitle ?? '',
            topicId: parsed.topicId,
            topicTitle: parsed.topicTitle,
            pageIndex: typeof parsed.pageIndex === 'number' ? parsed.pageIndex : 0,
            totalPages: typeof parsed.totalPages === 'number' ? Math.max(1, parsed.totalPages) : 1,
            updatedAt: parsed.updatedAt,
          });
        }
      }

      const rawWeak = window.localStorage.getItem(WEAK_SPOTS_KEY);
      if (rawWeak) {
        const parsedWeak = JSON.parse(rawWeak) as WeakSpotItem[];
        if (Array.isArray(parsedWeak)) setWeakSpots(parsedWeak);
      }
    } catch {
      // ignore storage errors
    }

    // 2. Sync with persisted server state if signed in
    fetch('/api/courses/progress', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          authenticated?: boolean;
          state?: {
            lastRead?: LastReadState | null;
            bookmarkedCourses?: string[];
            completedTopics?: string[];
            weakSpots?: WeakSpotItem[];
          };
        };
      })
      .then((data) => {
        if (!active || !data?.authenticated || !data.state) return;
        setIsAuthed(true);

        if (Array.isArray(data.state.bookmarkedCourses)) {
          const merged = data.state.bookmarkedCourses;
          setBookmarkedIds(merged);
          try {
            window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
        }

        if (data.state.lastRead?.courseId && data.state.lastRead?.topicTitle) {
          setLastRead(data.state.lastRead);
          try {
            window.localStorage.setItem(LAST_READ_KEY, JSON.stringify(data.state.lastRead));
          } catch {
            // ignore
          }
        }

        if (Array.isArray(data.state.weakSpots)) {
          setWeakSpots(data.state.weakSpots);
          try {
            window.localStorage.setItem(WEAK_SPOTS_KEY, JSON.stringify(data.state.weakSpots));
          } catch {
            // ignore
          }
        }

        if (Array.isArray(data.state.completedTopics)) {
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
        // offline fallback stays active
      });

    return () => {
      active = false;
    };
  }, []);

  const toggleBookmark = (code: string) => {
    setBookmarkedIds((prev) => {
      const next = prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code];
      try {
        window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    if (isAuthed) {
      void fetch('/api/courses/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bookmark', courseCode: code }),
      }).catch(() => {
        // ignore offline
      });
    }
  };

  const handleWeakSpotAnswer = (item: WeakSpotItem, optIndex: number) => {
    if (pickedOption !== null) return;
    setPickedOption(optIndex);
    const isCorrect = optIndex === item.answer;

    setWeakSpots((prev) => {
      const next = [...prev];
      const idx = next.findIndex((w) => w.id === item.id);
      if (idx >= 0) {
        if (isCorrect) {
          const nextStreak = next[idx].streak + 1;
          if (nextStreak >= 3) {
            next.splice(idx, 1);
          } else {
            const delayMs = nextStreak === 1 ? 3 * 86400000 : 7 * 86400000;
            next[idx] = {
              ...next[idx],
              streak: nextStreak,
              nextReviewAt: new Date(Date.now() + delayMs).toISOString(),
            };
          }
        } else {
          next[idx] = {
            ...next[idx],
            misses: next[idx].misses + 1,
            streak: 0,
            nextReviewAt: new Date(Date.now() + 4 * 3600000).toISOString(),
          };
        }
      }
      try {
        window.localStorage.setItem(WEAK_SPOTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    if (isAuthed) {
      void fetch('/api/courses/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'weakSpot',
          id: item.id,
          courseCode: item.courseCode,
          topicId: item.topicId,
          topicTitle: item.topicTitle,
          question: item.question,
          options: item.options,
          answer: item.answer,
          why: item.why,
          correct: isCorrect,
        }),
      }).catch(() => {
        // ignore offline
      });
    }
  };

  const visibleWeakSpots = useMemo(() => {
    if (courses.length === 0) return [];
    const availableCodes = new Set(courses.map((course) => course.code));
    return weakSpots.filter((item) => availableCodes.has(item.courseCode));
  }, [courses, weakSpots]);

  const visibleBookmarkCount = useMemo(() => {
    if (courses.length === 0) return 0;
    const availableCodes = new Set(courses.map((course) => course.code));
    return bookmarkedIds.filter((code) => availableCodes.has(code)).length;
  }, [bookmarkedIds, courses]);

  const activeReviewItem = visibleWeakSpots[reviewIdx] ?? visibleWeakSpots[0] ?? null;

  const hasValidLastRead = useMemo(() => {
    if (!lastRead || courses.length === 0) return false;
    return courses.some(
      (course) => course.id === lastRead.courseId || course.code === lastRead.courseCode
    );
  }, [courses, lastRead]);

  const filtered = useMemo(() => {
    return courses.filter((course) => {
      if (filter === 'saved' && !bookmarkedIds.includes(course.code)) return false;
      return true;
    });
  }, [bookmarkedIds, courses, filter]);

  const lastReadProgress = useMemo(() => {
    if (!lastRead) return null;
    const total = Math.max(1, lastRead.totalPages ?? 1);
    const page = Math.min(total - 1, Math.max(0, lastRead.pageIndex ?? 0));
    const pct = Math.min(100, Math.round(((page + 1) / total) * 100));
    return { page: page + 1, total, pct };
  }, [lastRead]);

  const continueHref = lastRead
    ? `/courses/${encodeURIComponent(lastRead.courseId)}${
        lastRead.topicId ? `?topic=${encodeURIComponent(lastRead.topicId)}` : ''
      }`
    : '/';

  return (
    <div className="space-y-4 pb-6">
      {/* Clean Page Title + Search */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-heading text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
              Courses
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Clear study notes, zoomable diagrams &amp; 60s gists.
            </p>
          </div>
          {levelLocked && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--text-secondary)]">
              <Lock className="h-3 w-3 text-[var(--accent-cyan)]" strokeWidth={2.2} />
              {lockedSchoolShort ? `${lockedSchoolShort} · ` : ''}
              {level}L
            </span>
          )}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            strokeWidth={2}
          />
          <input
            type="search"
            aria-label="Search courses"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Find a course (GST 101, CSC, ANA, PUH)…"
            className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-10 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface-sub)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Simple Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!levelLocked ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {(['100', '200', '300', '400'] as const).map((lvl) => {
                const active = level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onLevelChange(lvl)}
                    className={`min-h-[34px] rounded-full px-3 text-[11.5px] font-bold tabular-nums transition-colors ${
                      active
                        ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                        : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {lvl}L
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">
              {filtered.length} {filtered.length === 1 ? 'course' : 'courses'}
            </span>
          )}

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {hasStudentProfile && onToggleShowAllCourses && (
              <div
                className="flex shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
                title={studentDepartment ? `Filter by ${studentDepartment}` : 'Filter by department'}
              >
                <button
                  type="button"
                  onClick={() => onToggleShowAllCourses(false)}
                  className={`min-h-[28px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${
                    !showAllCourses
                      ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  My Dept
                </button>
                <button
                  type="button"
                  onClick={() => onToggleShowAllCourses(true)}
                  className={`min-h-[28px] rounded-full px-2.5 text-[11px] font-bold transition-colors ${
                    showAllCourses
                      ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  All Jotta
                </button>
              </div>
            )}

            <div className="flex shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'saved', label: `Saved${visibleBookmarkCount > 0 ? ` (${visibleBookmarkCount})` : ''}` },
                ] as const
              ).map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`min-h-[28px] rounded-full px-3 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface-sub)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Pick Up Where You Left Off Card */}
      {hasValidLastRead && lastRead && lastReadProgress && filter === 'all' && !searchQuery && (
        <Link
          href={continueHref}
          className="jotta-press jotta-sheen-surface block rounded-2xl border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] px-4 py-3.5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
                Pick up where you left off · {lastRead.courseCode}
              </p>
              <p className="mt-0.5 truncate font-heading text-sm font-bold text-[var(--text-primary)]">
                {lastRead.topicTitle}
              </p>
            </div>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]">
              <ChevronRight className="h-4 w-4" strokeWidth={2.5} />
            </span>
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface)]">
              <div
                className="h-full rounded-full bg-[var(--accent-cyan)] transition-all"
                style={{ width: `${lastReadProgress.pct}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-[var(--text-secondary)]">
              Page {lastReadProgress.page} of {lastReadProgress.total}
            </span>
          </div>
        </Link>
      )}

      {/* Weak-Spot Revision Queue Card */}
      {visibleWeakSpots.length > 0 && filter === 'all' && !searchQuery && (
        <button
          type="button"
          onClick={() => {
            setReviewIdx(0);
            setPickedOption(null);
            setReviewOpen(true);
          }}
          className="jotta-press flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] px-4 py-3.5 text-left"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent-violet)]">
              <RotateCcw className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--accent-violet)]">
                Weak-Spot Review
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {visibleWeakSpots.length} missed {visibleWeakSpots.length === 1 ? 'question' : 'questions'} ready for a quick check
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-extrabold text-[var(--accent-violet)]">
            Review
          </span>
        </button>
      )}

      {/* Simplified, Scannable Course List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-10 text-center">
            <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
              {filter === 'saved'
                ? 'No saved courses yet'
                : courses.length === 0
                  ? 'No courses published yet'
                  : 'No matching courses'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {filter === 'saved'
                ? 'Tap the bookmark icon on any course to keep it handy here.'
                : courses.length === 0
                  ? 'New courses added in Admin Studio will appear here as soon as they are published.'
                  : 'Try a shorter course code or clear your search.'}
            </p>
          </div>
        ) : (
          filtered.map((course) => {
            const isBookmarked = bookmarkedIds.includes(course.code);
            const hrefBase = course.id ? `/courses/${encodeURIComponent(course.id)}` : '/';
            const scopeLabel =
              course.isNational === false && course.schoolShort
                ? `${course.schoolShort}${course.department ? ` · ${course.department}` : ''}`
                : course.scope || 'All Schools';

            return (
              <article
                key={course.code}
                className="jotta-sheen-surface rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--accent-cyan-tint)] px-2 py-0.5 font-heading text-[11px] font-extrabold text-[var(--accent-cyan)]">
                      {course.code}
                    </span>
                    <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)]">
                      {scopeLabel}
                    </span>
                    <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                      · {course.topicCount} {course.topicCount === 1 ? 'topic' : 'topics'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleBookmark(course.code)}
                    aria-label={isBookmarked ? 'Remove bookmark' : 'Save course'}
                    className={`-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isBookmarked
                        ? 'text-[var(--accent-cyan)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`}
                      strokeWidth={2}
                    />
                  </button>
                </div>

                <Link href={hrefBase} className="mt-2 block group">
                  <h2 className="font-heading text-[15.5px] font-bold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)]">
                    {course.title}
                  </h2>
                  {course.description && (
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {course.description}
                    </p>
                  )}
                </Link>

                <div className="mt-3.5 flex items-center gap-2">
                  <Link
                    href={hrefBase}
                    className="jotta-btn-cyan inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 font-heading text-xs font-extrabold"
                  >
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={2.2} />
                    Read Notes
                  </Link>
                  <Link
                    href={`${hrefBase}?mode=gist`}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 text-xs font-bold text-[var(--accent-violet)]"
                  >
                    <Zap className="h-3.5 w-3.5" strokeWidth={2.2} />
                    60s Gist
                  </Link>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Inline Weak-Spot Quick-Quiz Sheet */}
      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          onClick={() => setReviewOpen(false)}
        >
          <div
            className="jotta-slide-up max-h-[82vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={2.2} />
                <h3 className="font-heading text-base font-bold">Weak-Spot Review</h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                aria-label="Close weak-spot review"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {!activeReviewItem ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--accent-positive)]" />
                <p className="mt-2 font-heading text-sm font-bold">All weak spots cleared!</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Keep reading — any question you miss in quizzes shows up here for spaced review.
                </p>
                <button
                  type="button"
                  onClick={() => setReviewOpen(false)}
                  className="jotta-btn-cyan mt-4 rounded-xl px-5 py-2.5 text-xs font-extrabold"
                >
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                  <span>
                    {activeReviewItem.courseCode} · {activeReviewItem.topicTitle}
                  </span>
                  <span className="tabular-nums text-[var(--accent-violet)]">
                    {visibleWeakSpots.length} left · Streak {activeReviewItem.streak}/3
                  </span>
                </div>

                <p className="font-heading text-[15px] font-bold leading-snug">
                  {renderInlineText(activeReviewItem.question)}
                </p>

                <div className="space-y-2">
                  {activeReviewItem.options.map((opt, idx) => {
                    const hasPicked = pickedOption !== null;
                    const isSelected = pickedOption === idx;
                    const isCorrectOpt = idx === activeReviewItem.answer;
                    const letter = String.fromCharCode(65 + idx);
                    let cls =
                      'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]';
                    if (hasPicked) {
                      if (isCorrectOpt) {
                        cls =
                          'border-[var(--accent-positive)]/60 bg-[var(--accent-positive-tint)] text-[var(--text-primary)]';
                      } else if (isSelected) {
                        cls = 'border-rose-500/60 bg-rose-500/12 text-[var(--text-primary)]';
                      } else {
                        cls = 'border-[var(--border-hairline)] opacity-60';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={hasPicked}
                        onClick={() => handleWeakSpotAnswer(activeReviewItem, idx)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium ${cls}`}
                      >
                        <span className="flex items-start gap-2">
                          <span className="font-heading font-bold opacity-80">{letter}.</span>
                          <span className="leading-snug">{renderInlineText(opt)}</span>
                        </span>
                        {hasPicked && isCorrectOpt && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-positive)]" />
                        )}
                        {hasPicked && isSelected && !isCorrectOpt && (
                          <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {pickedOption !== null && (
                  <div className="space-y-3">
                    <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <span className="font-bold text-[var(--accent-cyan)]">
                        {pickedOption === activeReviewItem.answer ? 'Right! ' : 'Remember: '}
                      </span>
                      {renderInlineText(activeReviewItem.why || 'Review the lesson section to lock this in.')}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPickedOption(null);
                        setReviewIdx((prev) =>
                          visibleWeakSpots.length > 0 ? (prev + 1) % visibleWeakSpots.length : 0
                        );
                      }}
                      className="jotta-btn-cyan w-full rounded-xl py-2.5 text-xs font-extrabold"
                    >
                      {visibleWeakSpots.length > 1 ? 'Next Weak Spot' : 'Close Review'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
