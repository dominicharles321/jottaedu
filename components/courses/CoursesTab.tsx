'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bookmark, BookOpen, ChevronRight, Lock, Search, X, Zap } from 'lucide-react';
import type { Course } from '@/components/shell/types';

interface CoursesTabProps {
  courses: Course[];
  level: '100' | '200' | '300' | '400';
  levelLocked?: boolean;
  lockedSchoolShort?: string;
  searchQuery: string;
  onLevelChange: (level: '100' | '200' | '300' | '400') => void;
  onSearchChange: (value: string) => void;
}

interface LastReadState {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  topicTitle: string;
}

const BOOKMARKS_KEY = 'jotta-bookmarked-courses-v1';
const LAST_READ_KEY = 'jotta-last-read-v1';

export function CoursesTab({
  courses,
  level,
  levelLocked = false,
  lockedSchoolShort,
  searchQuery,
  onLevelChange,
  onSearchChange,
}: CoursesTabProps) {
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [lastRead, setLastRead] = useState<LastReadState | null>(null);

  useEffect(() => {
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
            topicTitle: parsed.topicTitle,
          });
        }
      }
    } catch {
      // ignore storage errors
    }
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
  };

  const filtered = useMemo(() => {
    return courses.filter((course) => {
      if (filter === 'saved' && !bookmarkedIds.includes(course.code)) return false;
      return true;
    });
  }, [bookmarkedIds, courses, filter]);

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
        <div className="flex items-center justify-between gap-2">
          {!levelLocked ? (
            <div className="flex items-center gap-1.5">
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

          <div className="flex shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'saved', label: `Saved${bookmarkedIds.length > 0 ? ` (${bookmarkedIds.length})` : ''}` },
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

      {/* Real Continue Reading Shortcut (only shown when user actually opened a topic before) */}
      {lastRead && filter === 'all' && !searchQuery && (
        <Link
          href={`/courses/${encodeURIComponent(lastRead.courseId)}`}
          className="jotta-press jotta-sheen-surface flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent-cyan)]/30 bg-[var(--accent-cyan-tint)] px-4 py-3.5"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
              Continue Reading · {lastRead.courseCode}
            </p>
            <p className="mt-0.5 truncate font-heading text-sm font-bold text-[var(--text-primary)]">
              {lastRead.topicTitle}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.5} />
        </Link>
      )}

      {/* Simplified, Scannable Course List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-10 text-center">
            <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
              {filter === 'saved' ? 'No saved courses yet' : 'No matching courses'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {filter === 'saved'
                ? 'Tap the bookmark icon on any course to keep it handy here.'
                : 'Try a shorter course code or clear your search.'}
            </p>
          </div>
        ) : (
          filtered.map((course) => {
            const isBookmarked = bookmarkedIds.includes(course.code);
            const hrefBase = course.id ? `/courses/${encodeURIComponent(course.id)}` : '/';
            return (
              <article
                key={course.code}
                className="jotta-sheen-surface rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="rounded-md bg-[var(--accent-cyan-tint)] px-2 py-0.5 font-heading text-[11px] font-extrabold text-[var(--accent-cyan)]">
                      {course.code}
                    </span>
                    <span className="text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)]">
                      {course.topicCount} {course.topicCount === 1 ? 'topic' : 'topics'}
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
    </div>
  );
}
