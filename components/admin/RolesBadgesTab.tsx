'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  LoaderCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  getAssignmentRoles,
  type AssignableCampusRole,
  type CampusRoleAssignment,
} from '@/lib/roles';
import type { BadgeApplicationEntry } from '@/lib/badgeApplications';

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
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [nickname, setNickname] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<AssignableCampusRole[]>(['COURSE_REP']);
  const [schoolShort, setSchoolShort] = useState('');
  const [department, setDepartment] = useState('');
  const [level, setLevel] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  const [applications, setApplications] = useState<BadgeApplicationEntry[]>([]);
  const [appFilter, setAppFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [reviewingAppId, setReviewingAppId] = useState<string | null>(null);
  const [rejectingAppId, setRejectingAppId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesRes, appsRes] = await Promise.all([
        fetch('/api/admin/roles', { cache: 'no-store' }),
        fetch('/api/admin/badge-applications', { cache: 'no-store' }).catch(() => null),
      ]);
      const json = (await rolesRes.json()) as {
        assignments?: CampusRoleAssignment[];
        schools?: SchoolOption[];
        error?: string;
      };
      if (!rolesRes.ok) throw new Error(json.error ?? 'Could not load roles.');
      setAssignments(Array.isArray(json.assignments) ? json.assignments : []);
      setSchools(Array.isArray(json.schools) ? json.schools : []);

      if (appsRes && appsRes.ok) {
        const appsJson = (await appsRes.json()) as { applications?: BadgeApplicationEntry[] };
        setApplications(Array.isArray(appsJson.applications) ? appsJson.applications : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load roles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const handleApplicationDecision = async (
    app: BadgeApplicationEntry,
    decision: 'APPROVE' | 'REJECT',
    adminNote?: string
  ) => {
    if (reviewingAppId) return;
    setReviewingAppId(app.id);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/badge-applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: app.id, decision, adminNote }),
      });
      const json = (await res.json()) as {
        application?: BadgeApplicationEntry;
        assignments?: CampusRoleAssignment[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not review application.');
      if (json.assignments) {
        setAssignments(json.assignments);
      }
      if (json.application) {
        setApplications((prev) =>
          prev.map((item) => (item.id === app.id ? json.application! : item))
        );
      }
      setRejectingAppId(null);
      setRejectNote('');
      setNotice(
        decision === 'APPROVE'
          ? `Approved @${app.nickname} (${app.roles.map((r) => (r === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter')).join(' + ')}).`
          : `Rejected @${app.nickname}'s badge request.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review application.');
    } finally {
      setReviewingAppId(null);
    }
  };

  const toggleRole = (role: AssignableCampusRole) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]
    );
  };

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || selectedRoles.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: nickname.trim().replace(/^@+/, ''),
          roles: selectedRoles,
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
      const assignedRoles = getAssignmentRoles(json.assignment)
        .map((r) => (r === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter'))
        .join(' + ');
      setNickname('');
      setDepartment('');
      setLevel('');
      setCustomLabel('');
      setNotice(
        `Updated @${json.assignment.nickname} (${json.assignment.schoolShort}) → ${assignedRoles}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign badge.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (entry: CampusRoleAssignment, roleToRemove?: AssignableCampusRole) => {
    const key = `${entry.userId}:${roleToRemove ?? 'ALL'}`;
    if (revokingKey) return;
    setRevokingKey(key);
    setError('');
    setNotice('');
    try {
      const qs = new URLSearchParams({ userId: entry.userId });
      if (roleToRemove) qs.set('role', roleToRemove);
      const res = await fetch(`/api/admin/roles?${qs.toString()}`, { method: 'DELETE' });
      const json = (await res.json()) as {
        assignments?: CampusRoleAssignment[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not revoke badge.');
      setAssignments(json.assignments ?? []);
      setNotice(
        roleToRemove
          ? `Removed ${roleToRemove === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter'} badge from @${entry.nickname}.`
          : `Removed all badges from @${entry.nickname}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke badge.');
    } finally {
      setRevokingKey(null);
    }
  };

  const courseRepCount = assignments.filter((a) => getAssignmentRoles(a).includes('COURSE_REP')).length;
  const reporterCount = assignments.filter((a) => getAssignmentRoles(a).includes('REPORTER')).length;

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
              One student can hold either or <strong>both</strong> badges — without gaining access to this Admin tab.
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
              Admin accounts. Can post across all 6 subtabs and all schools.
            </p>
          </div>
          <div className={`rounded-xl p-3 ${palette.control}`}>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-500">
              <GraduationCap className="h-4 w-4" />
              Course Rep
            </p>
            <p className={`mt-1 text-[11px] ${palette.secondary}`}>
              For You subtabs only: <strong>Notices</strong>, <strong>Next Lecture</strong>, and <strong>Test / Deadline</strong>.
            </p>
          </div>
          <div className={`rounded-xl p-3 ${palette.control}`}>
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-violet-400">
              <Flame className="h-4 w-4" />
              Campus Reporter
            </p>
            <p className={`mt-1 text-[11px] ${palette.secondary}`}>
              Trending subtabs only: <strong>Gist</strong>, <strong>Events</strong>, and <strong>Breaking</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* Badge Applications Queue */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
              <Clock className={`h-4 w-4 ${palette.accent}`} aria-hidden="true" />
              Badge Applications
            </h3>
            <p className={`mt-0.5 text-xs ${palette.secondary}`}>
              Student requests waiting for proof verification.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((status) => {
              const count =
                status === 'ALL'
                  ? applications.length
                  : applications.filter((a) => a.status === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setAppFilter(status)}
                  aria-pressed={appFilter === status}
                  className={`rounded-lg border px-2.5 py-1 tabular-nums ${
                    appFilter === status ? palette.selected : `${palette.control} border-transparent ${palette.secondary}`
                  }`}
                >
                  {status === 'ALL' ? 'All' : status[0] + status.slice(1).toLowerCase()} {count}
                </button>
              );
            })}
          </div>
        </div>

        {(() => {
          const visibleApps =
            appFilter === 'ALL'
              ? applications
              : applications.filter((a) => a.status === appFilter);
          if (loading) {
            return (
              <p className={`mt-3 text-xs ${palette.secondary}`}>Loading applications…</p>
            );
          }
          if (visibleApps.length === 0) {
            return (
              <p className={`mt-3 rounded-xl p-4 text-center text-xs ${palette.control} ${palette.secondary}`}>
                {appFilter === 'PENDING'
                  ? 'No pending badge applications right now.'
                  : 'No applications match this filter.'}
              </p>
            );
          }
          return (
            <div className="mt-3 divide-y divide-[var(--border-hairline)]">
              {visibleApps.map((app) => (
                <div key={app.id} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-heading text-sm font-extrabold">
                        @{app.nickname}{' '}
                        <span className={`font-sans text-xs font-normal ${palette.secondary}`}>
                          · {app.schoolShort} · {app.department || 'General'} · {app.level || '—'}
                        </span>
                      </p>
                      <p className={`mt-0.5 text-xs ${palette.secondary}`}>
                        Requested:{' '}
                        <strong className={palette.primary}>
                          {app.roles.map((r) => (r === 'COURSE_REP' ? 'Course Rep' : 'Campus Reporter')).join(' + ')}
                        </strong>
                        {app.classSize ? ` · ${app.classSize}` : ''}
                        {app.coverageFocus ? ` · Covers: ${app.coverageFocus}` : ''}
                      </p>
                      <p className={`mt-1.5 text-xs leading-relaxed ${palette.primary}`}>
                        {app.proof}
                      </p>
                      {app.adminNote && (
                        <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                          Note: {app.adminNote}
                        </p>
                      )}
                    </div>

                    {app.status === 'PENDING' ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={reviewingAppId === app.id}
                          onClick={() => void handleApplicationDecision(app, 'APPROVE')}
                          className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={reviewingAppId === app.id}
                          onClick={() => {
                            setRejectingAppId(rejectingAppId === app.id ? null : app.id);
                            setRejectNote('');
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-bold text-rose-500 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className={`text-[11px] font-bold ${app.status === 'APPROVED' ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {app.status === 'APPROVED' ? 'Approved' : 'Rejected'}
                      </span>
                    )}
                  </div>

                  {rejectingAppId === app.id && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        maxLength={240}
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Optional reason (e.g. Need proof from dept group)"
                        className={`h-9 min-w-[200px] flex-1 rounded-lg border px-3 text-xs ${palette.input}`}
                      />
                      <button
                        type="button"
                        disabled={reviewingAppId === app.id}
                        onClick={() => void handleApplicationDecision(app, 'REJECT', rejectNote)}
                        className="h-9 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white disabled:opacity-50"
                      >
                        Confirm Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        })()}
      </section>

      {/* Assign Form */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <h3 className="flex items-center gap-2 font-heading text-sm font-extrabold">
          <UserPlus className={`h-4 w-4 ${palette.accent}`} />
          Assign One or Both Badges
        </h3>

        <form onSubmit={handleAssign} className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={selectedRoles.includes('COURSE_REP')}
              onClick={() => toggleRole('COURSE_REP')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                selectedRoles.includes('COURSE_REP')
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                  : `${palette.control} border-transparent ${palette.secondary}`
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              Course Rep (For You 3 subtabs)
            </button>
            <button
              type="button"
              aria-pressed={selectedRoles.includes('REPORTER')}
              onClick={() => toggleRole('REPORTER')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                selectedRoles.includes('REPORTER')
                  ? 'border-violet-500 bg-violet-500/15 text-violet-400'
                  : `${palette.control} border-transparent ${palette.secondary}`
              }`}
            >
              <Flame className="h-4 w-4" />
              Campus Reporter (Trending 3 subtabs)
            </button>
          </div>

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

            <label className={`block text-xs font-semibold sm:col-span-2 ${palette.secondary}`}>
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
            disabled={saving || !nickname.trim() || selectedRoles.length === 0}
            className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-extrabold disabled:opacity-50 ${palette.button}`}
          >
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {selectedRoles.length === 2 ? 'Assign Both Badges' : 'Assign Badge'}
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
              const roles = getAssignmentRoles(entry);
              return (
                <div
                  key={entry.userId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3 ${palette.control}`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-heading text-sm font-extrabold">@{entry.nickname}</p>
                      {roles.map((r) => {
                        const isRep = r === 'COURSE_REP';
                        return (
                          <span
                            key={r}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              isRep
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-violet-500/15 text-violet-400'
                            }`}
                          >
                            {isRep ? <GraduationCap className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
                            {isRep ? 'Course Rep' : 'Campus Reporter'}
                            {roles.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove ${isRep ? 'Course Rep' : 'Campus Reporter'} badge from @${entry.nickname}`}
                                disabled={Boolean(revokingKey)}
                                onClick={() => void handleRevoke(entry, r)}
                                className="ml-0.5 rounded-full p-0.5 hover:bg-black/15"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                    <p className={`mt-0.5 text-xs ${palette.secondary}`}>
                      {entry.label} · Scope: <strong>{entry.schoolShort}</strong>
                      {entry.department ? ` · ${entry.department}` : ''}
                      {entry.level ? ` · ${entry.level}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(revokingKey)}
                    onClick={() => void handleRevoke(entry)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-500 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    {revokingKey === `${entry.userId}:ALL` ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    {roles.length > 1 ? 'Revoke All' : 'Revoke'}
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
