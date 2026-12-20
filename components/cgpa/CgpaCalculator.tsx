'use client';

import { useEffect, useMemo, useState } from 'react';
import { Calculator, GraduationCap, Plus, Target, Trash2, X } from 'lucide-react';

type Scale = 4 | 5;

interface CourseEntry {
  id: string;
  code: string;
  units: string;
  grade: string;
  retake: boolean;
}

interface Semester {
  id: string;
  title: string;
  courses: CourseEntry[];
}

interface GradedCourse extends CourseEntry {
  semesterId: string;
  gradePoints: number;
  creditPoints: number;
}

const STORAGE_KEY = 'jotta-cgpa-state-v2';

const DEFAULT_SEMESTERS: Semester[] = [
  {
    id: 'semester-1',
    title: 'Semester 1',
    courses: [
      { id: 'c1', code: 'GST 101', units: '2', grade: 'A', retake: false },
      { id: 'c2', code: 'CSC 301', units: '3', grade: 'A', retake: false },
      { id: 'c3', code: 'MTH 201', units: '3', grade: 'B', retake: false },
      { id: 'c4', code: 'PUH 101', units: '3', grade: 'A', retake: false },
    ],
  },
];

const makeCourse = (): CourseEntry => ({
  id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}-${Math.random()}`,
  code: '',
  units: '3',
  grade: 'A',
  retake: false,
});

const gradePointsFromInput = (input: string, scale: Scale): number | null => {
  const value = input.trim().toUpperCase();
  if (!value) return null;

  const score = Number(value);
  if (Number.isFinite(score) && /^\d+(?:\.\d+)?$/.test(value)) {
    if (score < 0 || score > 100) return null;
    if (scale === 5) {
      if (score >= 70) return 5;
      if (score >= 60) return 4;
      if (score >= 50) return 3;
      if (score >= 45) return 2;
      if (score >= 40) return 1;
      return 0;
    }
    if (score >= 90) return 4;
    if (score >= 80) return 3;
    if (score >= 70) return 2;
    if (score >= 60) return 1;
    return 0;
  }

  const gradeMap: Record<string, number> =
    scale === 5
      ? { A: 5, B: 4, C: 3, D: 2, E: 1, F: 0 }
      : { A: 4, B: 3, C: 2, D: 1, E: 0, F: 0 };
  return Object.prototype.hasOwnProperty.call(gradeMap, value) ? gradeMap[value] : null;
};

const formatGpa = (value: number | null) => (value === null ? '0.00' : value.toFixed(2));

export function readStoredCgpaLabel(): string {
  if (typeof window === 'undefined') return '4.73';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return '4.73';
    const parsed = JSON.parse(raw) as { scale?: Scale; semesters?: Semester[] };
    const scale: Scale = parsed.scale === 4 ? 4 : 5;
    const sems = Array.isArray(parsed.semesters) && parsed.semesters.length ? parsed.semesters : DEFAULT_SEMESTERS;
    let units = 0;
    let points = 0;
    for (const sem of sems) {
      for (const c of sem.courses ?? []) {
        const u = Number(c.units);
        const gp = gradePointsFromInput(c.grade, scale);
        if (!Number.isInteger(u) || u < 1 || u > 6 || gp === null) continue;
        units += u;
        points += u * gp;
      }
    }
    return units > 0 ? (points / units).toFixed(2) : '0.00';
  } catch {
    return '4.73';
  }
}

interface CgpaCalculatorProps {
  onClose?: () => void;
  onCgpaChange?: (value: string) => void;
}

export function CgpaCalculator({ onClose, onCgpaChange }: CgpaCalculatorProps) {
  const [scale, setScale] = useState<Scale>(5);
  const [semesters, setSemesters] = useState<Semester[]>(DEFAULT_SEMESTERS);
  const [planner, setPlanner] = useState({
    current: '3.8',
    completed: '48',
    remaining: '36',
    target: '4.5',
  });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { scale?: Scale; semesters?: Semester[] };
        if (parsed.scale === 4 || parsed.scale === 5) setScale(parsed.scale);
        if (Array.isArray(parsed.semesters) && parsed.semesters.length > 0) {
          setSemesters(parsed.semesters);
        }
      }
    } catch {
      // ignore corrupted storage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ scale, semesters }));
    } catch {
      // ignore quota errors
    }
  }, [hydrated, scale, semesters]);

  const gradedCourses = useMemo(() => {
    const graded: GradedCourse[] = [];
    semesters.forEach((semester) => {
      semester.courses.forEach((course) => {
        const units = Number(course.units);
        const gradePoints = gradePointsFromInput(course.grade, scale);
        if (!course.grade.trim() || !Number.isInteger(units) || units < 1 || units > 6 || gradePoints === null) return;
        graded.push({
          ...course,
          semesterId: semester.id,
          gradePoints,
          creditPoints: units * gradePoints,
        });
      });
    });

    const byCode = new Map<string, GradedCourse[]>();
    graded.forEach((course) => {
      const key = course.code.trim().toLowerCase();
      if (!key) return;
      byCode.set(key, [...(byCode.get(key) ?? []), course]);
    });
    const superseded = new Set<string>();
    byCode.forEach((attempts) => {
      const latest = attempts[attempts.length - 1];
      if (attempts.length > 1 && latest.retake) {
        attempts.slice(0, -1).forEach((attempt) => superseded.add(attempt.id));
      }
    });
    return graded.filter((course) => !superseded.has(course.id));
  }, [scale, semesters]);

  const cumulative = useMemo(() => {
    const units = gradedCourses.reduce((total, c) => total + Number(c.units), 0);
    const points = gradedCourses.reduce((total, c) => total + c.creditPoints, 0);
    return { units, points, gpa: units > 0 ? points / units : null };
  }, [gradedCourses]);

  useEffect(() => {
    if (hydrated && onCgpaChange) {
      onCgpaChange(formatGpa(cumulative.gpa));
    }
  }, [cumulative.gpa, hydrated, onCgpaChange]);

  const degreeClass = useMemo(() => {
    if (cumulative.gpa === null) return 'Add course grades';
    if (scale === 4) {
      if (cumulative.gpa >= 3.5) return 'First Class Equivalent';
      if (cumulative.gpa >= 3.0) return 'Second Class Upper Eq.';
      if (cumulative.gpa >= 2.0) return 'Second Class Lower Eq.';
      return 'Good Standing';
    }
    if (cumulative.gpa >= 4.5) return 'First Class';
    if (cumulative.gpa >= 3.5) return 'Second Class Upper';
    if (cumulative.gpa >= 2.4) return 'Second Class Lower';
    if (cumulative.gpa >= 1.5) return 'Third Class';
    if (cumulative.gpa >= 1) return 'Pass';
    return 'Below Pass';
  }, [cumulative.gpa, scale]);

  const requiredGpa = useMemo(() => {
    if (Object.values(planner).some((v) => !v.trim())) return null;
    const current = Number(planner.current);
    const completed = Number(planner.completed);
    const remaining = Number(planner.remaining);
    const target = Number(planner.target);
    if (![current, completed, remaining, target].every(Number.isFinite) || remaining <= 0 || completed < 0) return null;
    return (target * (completed + remaining) - current * completed) / remaining;
  }, [planner]);

  const updateCourse = (semesterId: string, courseId: string, patch: Partial<CourseEntry>) => {
    setSemesters((prev) =>
      prev.map((sem) =>
        sem.id === semesterId
          ? {
              ...sem,
              courses: sem.courses.map((c) => (c.id === courseId ? { ...c, ...patch } : c)),
            }
          : sem
      )
    );
  };

  const addSemester = () => {
    setSemesters((prev) => [
      ...prev,
      { id: `sem-${Date.now()}`, title: `Semester ${prev.length + 1}`, courses: [makeCourse()] },
    ]);
  };

  const addCourse = (semesterId: string) => {
    setSemesters((prev) =>
      prev.map((sem) =>
        sem.id === semesterId ? { ...sem, courses: [...sem.courses, makeCourse()] } : sem
      )
    );
  };

  const removeCourse = (semesterId: string, courseId: string) => {
    setSemesters((prev) =>
      prev.map((sem) =>
        sem.id === semesterId
          ? { ...sem, courses: sem.courses.filter((c) => c.id !== courseId) }
          : sem
      )
    );
  };

  const isTargetUnreachable = requiredGpa !== null && requiredGpa > scale;

  return (
    <div className="space-y-3 pb-8">
      {/* Sticky header when inside overlay */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
            <Calculator className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </span>
          <div>
            <h1 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
              Nigerian CGPA Calculator
            </h1>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Saved automatically on this device
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CGPA calculator"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        )}
      </div>

      {/* Hero Readout Card */}
      <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Cumulative GPA
            </p>
            <p className="mt-1 font-heading text-4xl font-extrabold tabular-nums text-[var(--accent-cyan)]">
              {formatGpa(cumulative.gpa)}
              <span className="ml-1.5 text-sm font-bold text-[var(--text-secondary)]">
                / {scale}.0
              </span>
            </p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-violet)]">
              <GraduationCap className="h-3.5 w-3.5" strokeWidth={2} />
              {degreeClass}
            </span>
            <p className="mt-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
              {cumulative.units} units · {cumulative.points} pts
            </p>
          </div>
        </div>

        {/* Segmented 5.0 / 4.0 Toggle */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-1">
          {([5, 4] as const).map((value) => {
            const active = scale === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setScale(value)}
                className={`min-h-[40px] rounded-lg text-xs font-bold tabular-nums transition-colors ${
                  active
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {value}.0 Scale
              </button>
            );
          })}
        </div>
      </section>

      {/* Dynamic Course Rows per Semester */}
      {semesters.map((semester) => (
        <section
          key={semester.id}
          className="space-y-3 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-bold text-[var(--text-primary)]">
              {semester.title}
            </h2>
            <button
              type="button"
              onClick={() => addCourse(semester.id)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-3 text-[11px] font-bold text-[var(--accent-cyan)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
              Course
            </button>
          </div>

          <div className="space-y-2">
            {semester.courses.map((course) => (
              <div
                key={course.id}
                className="grid grid-cols-[1fr_58px_64px_38px] items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-2"
              >
                <input
                  type="text"
                  value={course.code}
                  onChange={(e) => updateCourse(semester.id, course.id, { code: e.target.value.toUpperCase() })}
                  placeholder="CSC 301"
                  aria-label="Course code"
                  className="min-w-0 bg-transparent px-1 text-xs font-semibold uppercase text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <select
                  value={course.units}
                  onChange={(e) => updateCourse(semester.id, course.id, { units: e.target.value })}
                  aria-label="Course units"
                  className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1 text-center text-xs font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
                >
                  {[1, 2, 3, 4, 5, 6].map((u) => (
                    <option key={u} value={u}>
                      {u}u
                    </option>
                  ))}
                </select>
                <select
                  value={course.grade}
                  onChange={(e) => updateCourse(semester.id, course.id, { grade: e.target.value })}
                  aria-label="Grade"
                  className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1 text-center text-xs font-bold text-[var(--accent-violet)] focus:outline-none"
                >
                  {['A', 'B', 'C', 'D', 'E', 'F'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => removeCourse(semester.id, course.id)}
                  aria-label="Remove course"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-violet)]"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.9} />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}

      <button
        type="button"
        onClick={addSemester}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--accent-cyan)] transition-colors hover:bg-[var(--bg-surface-sub)]"
      >
        <Plus className="h-4 w-4" strokeWidth={2.2} />
        Add Semester
      </button>

      {/* Target CGPA Planner */}
      <section className="space-y-3 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={2.2} />
          <h2 className="font-heading text-sm font-bold text-[var(--text-primary)]">
            Target CGPA Planner
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { key: 'current', label: 'Current CGPA', step: '0.01' },
              { key: 'target', label: 'Target CGPA', step: '0.01' },
              { key: 'completed', label: 'Units Done', step: '1' },
              { key: 'remaining', label: 'Units Left', step: '1' },
            ] as const
          ).map((field) => (
            <label key={field.key} className="block">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                {field.label}
              </span>
              <input
                type="number"
                step={field.step}
                min="0"
                value={planner[field.key]}
                onChange={(e) => setPlanner((prev) => ({ ...prev, [field.key]: e.target.value }))}
                className="mt-1 h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
              />
            </label>
          ))}
        </div>

        <div
          role="status"
          className={`rounded-xl px-3.5 py-3 text-xs leading-relaxed ${
            isTargetUnreachable
              ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
              : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
          }`}
        >
          {requiredGpa === null ? (
            'Enter your current and remaining units to calculate your required average.'
          ) : isTargetUnreachable ? (
            <>
              Target needs{' '}
              <span className="font-extrabold tabular-nums">{requiredGpa.toFixed(2)}</span> GPA
              which exceeds the {scale}.0 scale. Try lowering your target slightly.
            </>
          ) : (
            <>
              Average{' '}
              <span className="font-extrabold tabular-nums">
                {Math.max(0, requiredGpa).toFixed(2)}
              </span>{' '}
              GPA across your remaining{' '}
              <span className="font-bold tabular-nums">{planner.remaining}</span> units to hit{' '}
              <span className="font-extrabold tabular-nums">{planner.target}</span>.
            </>
          )}
        </div>
      </section>
    </div>
  );
}
