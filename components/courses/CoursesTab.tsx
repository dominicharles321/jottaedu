'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bookmark, BookOpen, Lock, Search, Zap } from 'lucide-react';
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

const BOOKMARKS_KEY = 'jotta-bookmarked-courses-v1';

export function CoursesTab({
  courses,
  level,
  levelLocked = false,
  lockedSchoolShort,
  searchQuery,
  onLevelChange,
  onSearchChange,
}: CoursesTabProps) {
  const [cramFilter, setCramFilter] = useState<'all' | 'bookmarked' | 'free'>('all');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(BOOKMARKS_KEY);
      if (saved) setBookmarkedIds(JSON.parse(saved) as string[]);
    } catch {
      // ignore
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
      if (cramFilter === 'bookmarked' && !bookmarkedIds.includes(course.code)) return false;
      if (cramFilter === 'free' && !course.isFree && course.topicCount === 0) return false;
      return true;
    });
  }, [bookmarkedIds, courses, cramFilter]);

  const resumeCourse = filtered[0] ?? courses[0] ?? null;

  return (
    <div className="space-y-3 pb-4">
      {/* Search Input */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
          strokeWidth={2}
        />
        <input
          type="search"
          aria-label="Search courses or topics"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search courses (e.g. GST 101, CSC 301, PUH)…"
          className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
      </div>

      {/* Academic Level — permanently locked for signed-in students */}
      {levelLocked ? (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <Lock className="h-3.5 w-3.5" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <p className="truncate font-heading text-xs font-extrabold tabular-nums text-[var(--text-primary)]">
                {lockedSchoolShort ? `${lockedSchoolShort} · ` : ''}{level}L Courses
              </p>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                Locked to your sign-up school &amp; level
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-[var(--accent-violet)]">
            Locked
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {(['100', '200', '300', '400'] as const).map((lvl) => {
            const active = level === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onLevelChange(lvl)}
                className={`min-h-[40px] rounded-xl text-xs font-extrabold tabular-nums transition-colors ${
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
      )}

      {/* Quick Cram Filters */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: 'all', label: 'All Courses' },
            { id: 'bookmarked', label: 'Bookmarked' },
            { id: 'free', label: 'Free Previews' },
          ] as const
        ).map((item) => {
          const active = cramFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setCramFilter(item.id)}
              className={`min-h-[34px] rounded-full px-3 text-[11px] font-bold transition-colors ${
                active
                  ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Continue Reading Resume Card */}
      {resumeCourse && (
        <Link
          href={resumeCourse.id ? `/courses/${resumeCourse.id}` : '/'}
          className="block rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 transition-colors hover:bg-[var(--bg-surface-sub)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Continue Reading
            </span>
            <span className="rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--accent-violet)]">
              {resumeCourse.code}
            </span>
          </div>
          <p className="mt-1.5 font-heading text-sm font-bold text-[var(--text-primary)]">
            {resumeCourse.title}
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-sub)]">
            <div className="h-full w-[42%] rounded-full bg-[var(--accent-cyan)]" />
          </div>
          <p className="mt-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
            42% completed · {resumeCourse.topicCount} topics
          </p>
        </Link>
      )}

      {/* Dual-Entry Course Cards (18px radius) */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-[18px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="font-heading text-sm font-bold text-[var(--text-primary)]">
              No matching courses
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {levelLocked
                ? 'Clear the search or active filter to see all courses for your level.'
                : 'Switch level or clear the active filter to browse more notes.'}
            </p>
          </div>
        ) : (
          filtered.map((course) => {
            const isBookmarked = bookmarkedIds.includes(course.code);
            const hrefBase = course.id ? `/courses/${course.id}` : '/';
            const hasFree = course.isFree || course.topicCount > 0;
            return (
              <article
                key={course.code}
                className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--accent-violet)]">
                      {course.code}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">{course.scope}</span>
                    {!hasFree && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)]">
                        <Lock className="h-3 w-3" /> Pass
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleBookmark(course.code)}
                    aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark course'}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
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

                <h3 className="mt-2 font-heading text-[15px] font-bold leading-snug text-[var(--text-primary)]">
                  {course.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {course.description}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Link
                    href={`${hrefBase}?mode=gist`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-cyan-tint)] px-2 text-xs font-extrabold text-[var(--accent-cyan)] transition-opacity hover:opacity-90"
                  >
                    <Zap className="h-3.5 w-3.5 fill-current" strokeWidth={2} />
                    60s Gist Deck
                  </Link>
                  <Link
                    href={`${hrefBase}?mode=full`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2 text-xs font-bold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-cyan)]"
                  >
                    <BookOpen className="h-3.5 w-3.5" strokeWidth={2} />
                    Full Notes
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
