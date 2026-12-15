'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  GraduationCap,
  Plus,
  Target,
  Trash2,
  Moon,
  Sun,
} from 'lucide-react';
import { useAppTheme } from '@/components/ThemeProvider';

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
  semesterIndex: number;
  courseIndex: number;
  gradePoints: number;
  creditPoints: number;
}

const makeCourse = (): CourseEntry => ({
  id: crypto.randomUUID(),
  code: '',
  units: '3',
  grade: '',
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

const formatGpa = (value: number | null) => (value === null ? '—' : value.toFixed(2));

export default function CgpaPage() {
  const { isDarkMode, setIsDarkMode } = useAppTheme();
  const [scale, setScale] = useState<Scale>(5);
  const [semesters, setSemesters] = useState<Semester[]>([
    { id: 'semester-1', title: 'Semester 1', courses: [makeCourse()] },
  ]);
  const [planner, setPlanner] = useState({ current: '3.2', completed: '48', remaining: '36', target: '4.0' });

  const gradedCourses = useMemo(() => {
    const graded: GradedCourse[] = [];
    semesters.forEach((semester, semesterIndex) => {
      semester.courses.forEach((course, courseIndex) => {
        const units = Number(course.units);
        const gradePoints = gradePointsFromInput(course.grade, scale);
        if (!course.grade.trim() || !Number.isInteger(units) || units < 1 || units > 6 || gradePoints === null) return;
        graded.push({
          ...course,
          semesterId: semester.id,
          semesterIndex,
          courseIndex,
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
    const units = gradedCourses.reduce((total, course) => total + Number(course.units), 0);
    const points = gradedCourses.reduce((total, course) => total + course.creditPoints, 0);
    return { units, points, gpa: units > 0 ? points / units : null };
  }, [gradedCourses]);

  const currentGpa = useMemo(() => {
    const latestSemester = semesters[semesters.length - 1];
    if (!latestSemester) return null;
    const currentCourses = gradedCourses.filter((course) => course.semesterId === latestSemester.id);
    const units = currentCourses.reduce((total, course) => total + Number(course.units), 0);
    const points = currentCourses.reduce((total, course) => total + course.creditPoints, 0);
    return units > 0 ? points / units : null;
  }, [gradedCourses, semesters]);

  const degreeClass = useMemo(() => {
    if (scale !== 5 || cumulative.gpa === null) return scale === 4 ? 'Use the 5.0 scale for Nigerian class bands' : 'Add course results';
    if (cumulative.gpa >= 4.5) return 'First Class';
    if (cumulative.gpa >= 3.5) return 'Second Class Upper';
    if (cumulative.gpa >= 2.4) return 'Second Class Lower';
    if (cumulative.gpa >= 1.5) return 'Third Class';
    if (cumulative.gpa >= 1) return 'Pass';
    return 'Below Pass';
  }, [cumulative.gpa, scale]);

  const requiredGpa = useMemo(() => {
    if (Object.values(planner).some((value) => !value.trim())) return null;
    const current = Number(planner.current);
    const completed = Number(planner.completed);
    const remaining = Number(planner.remaining);
    const target = Number(planner.target);
    if (![current, completed, remaining, target].every(Number.isFinite) || remaining <= 0 || completed < 0) return null;
    return (target * (completed + remaining) - current * completed) / remaining;
  }, [planner]);

  const updateCourse = (semesterId: string, courseId: string, patch: Partial<CourseEntry>) => {
    setSemesters((previous) =>
      previous.map((semester) =>
        semester.id === semesterId
          ? {
              ...semester,
              courses: semester.courses.map((course) =>
                course.id === courseId ? { ...course, ...patch } : course
              ),
            }
          : semester
      )
    );
  };

  const addSemester = () => {
    setSemesters((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        title: `Semester ${previous.length + 1}`,
        courses: [makeCourse()],
      },
    ]);
  };

  const updatePlanner = (key: keyof typeof planner, value: string) => {
    setPlanner((previous) => ({ ...previous, [key]: value }));
  };

  const plannerMessage =
    requiredGpa === null
      ? 'Enter valid values and at least one remaining unit.'
      : requiredGpa > scale
        ? `Out of reach: you would need a ${requiredGpa.toFixed(2)} GPA, above the ${scale.toFixed(1)} scale maximum.`
        : requiredGpa < 0
          ? 'You are already above this target based on the values entered.'
          : `You need a ${requiredGpa.toFixed(2)} GPA across your remaining units.`;

  return (
    <main data-theme={isDarkMode ? 'dark' : 'light'} className="min-h-screen bg-[#000000] px-4 pb-12 pt-5 text-[#F5F5F7] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 flex items-center gap-3">
          <Link href="/" aria-label="Back to Jotta home" className="rounded-xl border border-[#22252C] bg-[var(--bg-control)] p-2.5 text-[#C4C8D1]">
            <ArrowLeft className="h-5 w-5" strokeWidth={2} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-widest text-[#00D6C9]">Student tools</p>
            <h1 className="font-heading text-2xl font-bold">CGPA Calculator</h1>
          </div>
          <button
            type="button"
            onClick={() => setIsDarkMode((prev) => !prev)}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-xl border border-[#22252C] bg-[var(--bg-control)] p-2.5 text-[#F5F5F7]"
          >
            {isDarkMode ? <Sun className="h-5 w-5" strokeWidth={2} /> : <Moon className="h-5 w-5" strokeWidth={2} />}
          </button>
          <Calculator className="h-6 w-6 text-[#B6FF55]" strokeWidth={2} />
        </header>

        <section className="rounded-3xl border border-[#22252C] bg-[#0D0E12] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-base font-bold">Choose your grading scale</h2>
              <p className="mt-1 text-xs text-[#969BA7]">Enter a score from 0–100 or a letter grade.</p>
            </div>
            <div className="flex rounded-xl bg-[#16181D] p-1">
              {([5, 4] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scale === value}
                  onClick={() => setScale(value)}
                  className={`rounded-lg px-4 py-2 text-sm font-bold tabular-nums ${scale === value ? 'bg-[#00D6C9] text-[#090A0D]' : 'text-[#969BA7]'}`}
                >
                  {value.toFixed(1)} Scale
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-[#22252C] bg-[#16181D] p-3 text-xs leading-5 text-[#C4C8D1]">
            {scale === 5
              ? 'A 70–100 · B 60–69 · C 50–59 · D 45–49 · E 40–44 · F 0–39'
              : 'A 90–100 · B 80–89 · C 70–79 · D 60–69 · F 0–59'}
          </div>
        </section>

        <section aria-label="GPA results" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: 'Current GPA', value: formatGpa(currentGpa), icon: Calculator },
            { label: 'Cumulative CGPA', value: formatGpa(cumulative.gpa), icon: GraduationCap },
            { label: 'Degree Class', value: degreeClass, icon: Check },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-2xl border border-[#22252C] bg-[#0D0E12] p-4">
              <p className="flex items-center gap-2 text-xs font-semibold text-[#969BA7]"><Icon className="h-4 w-4 text-[#00D6C9]" strokeWidth={2} />{label}</p>
              <p className="mt-2 font-heading text-lg font-bold tabular-nums text-[#F5F5F7]">{value}</p>
              {label === 'Cumulative CGPA' && (
                <p className="mt-1 text-[11px] text-[#6B7280]"><span className="tabular-nums">{cumulative.units}</span> graded units</p>
              )}
            </div>
          ))}
        </section>

        <div className="mt-6 flex items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold">Your semesters</h2>
          <button type="button" onClick={addSemester} className="inline-flex items-center gap-2 rounded-xl border border-[#00D6C9]/30 bg-[#00D6C9]/10 px-3 py-2 text-xs font-bold text-[#00D6C9]">
            <Plus className="h-4 w-4" strokeWidth={2} /> Add semester
          </button>
        </div>
        <div className="mt-3 space-y-4">
          {semesters.map((semester, semesterIndex) => (
            <section key={semester.id} className="rounded-2xl border border-[#22252C] bg-[#0D0E12] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="font-heading font-bold">{semester.title}</h3>
                <span className="text-xs text-[#969BA7]">
                  GPA <span className="font-bold tabular-nums text-[#F5F5F7]">
                    {formatGpa(
                      (() => {
                        const entries = gradedCourses.filter((course) => course.semesterId === semester.id);
                        const units = entries.reduce((sum, course) => sum + Number(course.units), 0);
                        return units ? entries.reduce((sum, course) => sum + course.creditPoints, 0) / units : null;
                      })()
                    )}
                  </span>
                </span>
              </div>
              <div className="space-y-3">
                {semester.courses.map((course) => (
                  <div key={course.id} className="grid grid-cols-2 gap-2 rounded-xl bg-[#16181D] p-3 sm:grid-cols-[1.4fr_0.7fr_0.8fr_auto_auto] sm:items-end">
                    <label className="col-span-2 text-[11px] font-semibold text-[#969BA7] sm:col-span-1">
                      Course Code
                      <input
                        value={course.code}
                        onChange={(event) => updateCourse(semester.id, course.id, { code: event.target.value })}
                        placeholder="e.g. GST 101"
                        className="mt-1 w-full rounded-lg border border-[#22252C] bg-[var(--bg-control)] px-3 py-2 text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:border-[#00D6C9] focus:outline-none"
                      />
                    </label>
                    <label className="text-[11px] font-semibold text-[#969BA7]">
                      Units (1–6)
                      <input
                        type="number"
                        min="1"
                        max="6"
                        step="1"
                        value={course.units}
                        onChange={(event) => updateCourse(semester.id, course.id, { units: event.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#22252C] bg-[var(--bg-control)] px-3 py-2 text-sm tabular-nums text-[#F5F5F7] focus:border-[#00D6C9] focus:outline-none"
                      />
                    </label>
                    <label className="text-[11px] font-semibold text-[#969BA7]">
                      Score or Grade
                      <input
                        value={course.grade}
                        onChange={(event) => updateCourse(semester.id, course.id, { grade: event.target.value })}
                        placeholder="e.g. 72 or A"
                        inputMode="decimal"
                        className="mt-1 w-full rounded-lg border border-[#22252C] bg-[var(--bg-control)] px-3 py-2 text-sm text-[#F5F5F7] placeholder:text-[#6B7280] focus:border-[#00D6C9] focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-2 self-center text-xs text-[#C4C8D1]">
                      <input
                        type="checkbox"
                        checked={course.retake}
                        onChange={(event) => updateCourse(semester.id, course.id, { retake: event.target.checked })}
                        className="h-4 w-4 accent-[#00D6C9]"
                      />
                      Retake
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove course row from ${semester.title}`}
                      onClick={() =>
                        setSemesters((previous) =>
                          previous.map((item) =>
                            item.id === semester.id
                              ? { ...item, courses: item.courses.filter((entry) => entry.id !== course.id) }
                              : item
                          )
                        )
                      }
                      className="self-center rounded-lg p-2 text-[#969BA7] hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={2} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <button type="button" onClick={() => setSemesters((previous) => previous.map((item) => item.id === semester.id ? { ...item, courses: [...item.courses, makeCourse()] } : item))} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00D6C9]">
                  <Plus className="h-4 w-4" strokeWidth={2} /> Add course
                </button>
                {semesters.length > 1 && (
                  <button type="button" onClick={() => setSemesters((previous) => previous.filter((item) => item.id !== semester.id))} className="text-xs font-semibold text-[#FF7A88]">
                    Remove semester
                  </button>
                )}
              </div>
              {semesterIndex === semesters.length - 1 && (
                <p className="mt-3 text-[11px] text-[#6B7280]">Current GPA is calculated from this latest semester.</p>
              )}
            </section>
          ))}
        </div>

        <section className="mt-6 rounded-2xl border border-[#22252C] bg-[#0D0E12] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-[#B6FF55]" strokeWidth={2} />
            <h2 className="font-heading text-lg font-bold">Target GPA Planner</h2>
          </div>
          <p className="mt-1 text-xs text-[#969BA7]">Find the average GPA needed in your remaining units to reach your goal.</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([
              ['current', 'Current CGPA'],
              ['completed', 'Units Completed'],
              ['remaining', 'Units Remaining'],
              ['target', 'Target CGPA'],
            ] as const).map(([key, label]) => (
              <label key={key} className="text-[11px] font-semibold text-[#969BA7]">
                {label}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={planner[key]}
                  onChange={(event) => updatePlanner(key, event.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#22252C] bg-[#16181D] px-3 py-2 text-sm tabular-nums text-[#F5F5F7] focus:border-[#00D6C9] focus:outline-none"
                />
              </label>
            ))}
          </div>
          <div className={`mt-4 rounded-xl px-3 py-3 text-sm ${requiredGpa !== null && requiredGpa > scale ? 'bg-rose-500/10 text-rose-300' : 'bg-[#00D6C9]/10 text-[#9AF1E9]'}`} role="status">
            {plannerMessage}
          </div>
        </section>

        <p className="mt-5 text-center text-xs leading-5 text-[#777D89]">
          This calculator uses common grading bands. Confirm your university&apos;s grading scale and degree-class rules with your department.
        </p>

        <Link href="/" className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[#22252C] bg-[#0D0E12] p-4 hover:border-[#00D6C9]/40">
          <span>
            <span className="block font-heading text-sm font-bold text-[#F5F5F7]">Study smarter with Jotta</span>
            <span className="mt-1 block text-xs text-[#969BA7]">Try a free course topic and its practice quiz.</span>
          </span>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00D6C9]/10 text-[#00D6C9]"><ArrowLeft className="h-4 w-4 rotate-180" strokeWidth={2} /></span>
        </Link>
      </div>
    </main>
  );
}
