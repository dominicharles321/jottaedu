'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Flame,
  GraduationCap,
  LoaderCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type { CampusRoleAssignment } from '@/lib/roles';

interface AdminPalette {
  canvas: string;
  surface: string;
  control: string;
  primary: string;
  secondary: string;
  accent: string;
  button: string;
  input: string;
  selected: string;
}

interface SchoolOption {
  shortName: string;
  fullName: string;
}

export function RolesBadgesTab({ palette }: { palette: AdminPalette }) {
  const [assignments, setAssignments] = useState<CampusRoleAssignment[]>([]);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [nickname, setNickname] = useState('');
  const [role, setRole] = useState<'COURSE_REP' | 'REPORTER'>('COURSE_REP');
  const [schoolShort, setSchoolShort] = useState('');
  const [department, setDepartment] = useState('');
  const [level, setLevel] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/roles', { cache: 'no-store' });
      const json = (await res.json()) as {
        assignments?: CampusRoleAssignment[];
        schools?: SchoolOption[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not load roles.');
      setAssignments(Array.isArray(json.assignments) ? json.assignments : []);
      setSchools(Array.isArray(json.schools) ? json.schools : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load roles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: nickname.trim().replace(/^@+/, ''),
          role,
          schoolShort: schoolShort.trim() || undefined,
          department: department.trim() || undefined,
          level: level.trim() || undefined,
          label: customLabel.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        assignment?: CampusRoleAssignment;
        assignments?: CampusRoleAssignment[];
        error?: string;
      };
      if (!res.ok || !json.assignment) {
        throw new Error(json.error ?? 'Could not assign badge.');
      }
      setAssignments(json.assignments ?? []);
      setNickname('');
      setDepartment('');
      setLevel('');
      setCustomLabel('');
      setNotice(
        `Assigned ${json.assignment.role === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter'} badge to @${json.assignment.nickname} (${json.assignment.schoolShort}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign badge.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (entry: CampusRoleAssignment) => {
    if (revokingId) return;
    setRevokingId(entry.userId);
    setError('');
    setNotice('');
    try {
      const res = await fetch(
        `/api/admin/roles?userId=${encodeURIComponent(entry.userId)}`,
        { method: 'DELETE' }
      );
      const json = (await res.json()) as {
        assignments?: CampusRoleAssignment[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not revoke badge.');
      setAssignments(json.assignments ?? []);
      setNotice(`Removed badge from @${entry.nickname}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke badge.');
    } finally {
      setRevokingId(null);
    }
  };

  const courseRepCount = assignments.filter((a) => a.role === 'COURSE_REP').length;
  const reporterCount = assignments.filter((a) => a.role === 'REPORTER').length;

  return (
    <div className="space-y-4">
      {/* Badge Legend */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-[0.16em] ${palette.accent}`}>
              3-Tier Verification &amp; Scoped Posting
            </p>
            <h2 className="mt-0.5 font-heading text-lg font-extrabold">Roles &amp; Badges</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>
              Assign verified students to post strictly for their school — without giving them access to this Admin tab.
            </p>
          </div>
          <div className="flex gap-2 text-xs font-bold tabular-nums">
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-500">
              {courseRepCount} Course Reps
            </span>
            <span className="rounded-full bg-violet-500/15 px-3 py-1 text-violet-400">
              {reporterCount} Reporters
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          <div className={`rounded-xl p-3 ${palette.control}`}>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-cyan-400">
              <ShieldCheck className="h-4 w-4" />
              Jotta Official
            </p>
            <p className={`mt-1 text-[11px] ${palette.secondary}`}>
              Automatic for admin allowlist accounts. Full platform access across all schools.
            </p>
          </div>
          <div className={`rounded-xl p-3 ${palette.control}`}>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-500">
              <GraduationCap className="h-4 w-4" />
              Course Rep
            </p>
            <p className={`mt-1 text-[11px] ${palette.secondary}`}>
              Can post lectures, test alerts, deadlines, and campus notices only for their assigned school.
            </p>
          </div>
          <div className={`rounded-xl p-3 ${palette.control}`}>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-violet-400">
              <Flame className="h-4 w-4" />
              Campus Reporter
            </p>
            <p className={`mt-1 text-[11px] ${palette.secondary}`}>
              Can post verified campus updates, strikes, events, and trends only for their assigned school.
            </p>
          </div>
        </div>
      </section>

      {/* Assign Form */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
          <UserPlus className={`h-4 w-4 ${palette.accent}`} />
          Assign a School-Scoped Badge
        </h3>

        <form onSubmit={handleAssign} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Student @nickname
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. khalid_akoka"
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              />
            </label>

            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Badge role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'COURSE_REP' | 'REPORTER')}
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              >
                <option value="COURSE_REP">Course Rep (Lectures, Tests &amp; Notices)</option>
                <option value="REPORTER">Campus Reporter (Updates &amp; Trends)</option>
              </select>
            </label>

            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Assigned school (optional)
              <select
                value={schoolShort}
                onChange={(e) => setSchoolShort(e.target.value)}
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              >
                <option value="">Use student&apos;s own school</option>
                {schools.map((s) => (
                  <option key={s.shortName} value={s.shortName}>
                    {s.shortName} — {s.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Department (Course Rep)
              <input
                type="text"
                maxLength={48}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Computer Science"
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              />
            </label>

            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Level (optional)
              <input
                type="text"
                maxLength={12}
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                placeholder="e.g. 100L"
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              />
            </label>

            <label className={`block text-xs font-semibold ${palette.secondary}`}>
              Public display label (optional)
              <input
                type="text"
                maxLength={48}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Auto-generated if blank"
                className={`mt-1 h-10 w-full rounded-xl border px-3 text-sm ${palette.input}`}
              />
            </label>
          </div>

          {error && (
            <p className="flex items-center gap-1.5 rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {error}
            </p>
          )}
          {notice && (
            <p className="flex items-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-500">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !nickname.trim()}
            className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-extrabold disabled:opacity-50 ${palette.button}`}
          >
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Assign Badge
          </button>
        </form>
      </section>

      {/* Active Assignments */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <h3 className="font-heading text-sm font-extrabold">Active Assigned Badges</h3>

        {loading ? (
          <div className={`mt-3 flex items-center gap-2 text-xs ${palette.secondary}`}>
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Loading assigned badges…
          </div>
        ) : assignments.length === 0 ? (
          <p className={`mt-3 rounded-xl p-4 text-center text-xs ${palette.control} ${palette.secondary}`}>
            No Course Reps or Campus Reporters assigned yet. Enter a student&apos;s @nickname above to grant school-scoped posting.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {assignments.map((entry) => {
              const isRep = entry.role === 'COURSE_REP';
              return (
                <div
                  key={entry.userId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3 ${palette.control}`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-heading text-sm font-extrabold">@{entry.nickname}</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          isRep
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-violet-500/15 text-violet-400'
                        }`}
                      >
                        {isRep ? <GraduationCap className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
                        {isRep ? 'Course Rep' : 'Campus Reporter'}
                      </span>
                    </div>
                    <p className={`mt-0.5 text-xs ${palette.secondary}`}>
                      {entry.label} · Scope: <strong>{entry.schoolShort}</strong>
                      {entry.department ? ` · ${entry.department}` : ''}
                      {entry.level ? ` · ${entry.level}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={revokingId === entry.userId}
                    onClick={() => void handleRevoke(entry)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-500 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    {revokingId === entry.userId ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Revoke
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
