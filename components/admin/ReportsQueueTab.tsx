'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  LoaderCircle,
  RotateCcw,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import type {
  AdminReportAction,
  ModerationReportStatusValue,
  ReportTargetType,
} from '@/lib/reportConstants';
import type { AssignableCampusRole, CampusBadgeRole } from '@/lib/roles';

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

interface ReportQueueEntry {
  id: string;
  reporterNickname: string;
  reason: string;
  details: string | null;
  status: ModerationReportStatusValue;
  createdAt: string;
}

interface ReportQueueItem {
  groupKey: string;
  targetType: ReportTargetType;
  targetId: string;
  status: ModerationReportStatusValue;
  reportCount: number;
  distinctReporterCount: number;
  openCount: number;
  latestCreatedAt: string;
  targetMissing: boolean;
  isHidden: boolean;
  authorUserId: string | null;
  authorNickname: string;
  authorSchool: string;
  authorMeta: string;
  activeBadgeRoles: CampusBadgeRole[];
  previewTitle: string | null;
  previewText: string;
  reports: ReportQueueEntry[];
}

interface QueueCounts {
  open: number;
  reviewed: number;
  dismissed: number;
  total: number;
}

type FilterStatus = ModerationReportStatusValue | 'ALL';

function targetTypeLabel(type: ReportTargetType): string {
  if (type === 'CAMPUS_UPDATE') return 'Campus Notice';
  if (type === 'YARD_MESSAGE') return 'Feed Post';
  if (type === 'CHAT_MESSAGE') return 'Chat Message';
  return 'Student Profile';
}

function roleLabel(role: CampusBadgeRole): string {
  if (role === 'COURSE_REP') return 'Course Rep';
  if (role === 'REPORTER') return 'Campus Reporter';
  return 'Official';
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function ReportsQueueTab({ palette }: { palette: AdminPalette }) {
  const [filter, setFilter] = useState<FilterStatus>('OPEN');
  const [items, setItems] = useState<ReportQueueItem[]>([]);
  const [counts, setCounts] = useState<QueueCounts>({
    open: 0,
    reviewed: 0,
    dismissed: 0,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadReports = useCallback(async (status: FilterStatus) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/reports?status=${status}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        items?: ReportQueueItem[];
        counts?: QueueCounts;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? 'Could not load reports.');
      setItems(Array.isArray(json.items) ? json.items : []);
      if (json.counts) setCounts(json.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports(filter);
  }, [filter, loadReports]);

  const runAction = async (
    item: ReportQueueItem,
    action: AdminReportAction,
    roleToRevoke?: AssignableCampusRole
  ) => {
    const key = `${item.groupKey}::${action}::${roleToRevoke ?? 'all'}`;
    if (busyKey) return;
    setBusyKey(key);
    setError('');
    setNotice('');

    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: item.targetType,
          targetId: item.targetId,
          action,
          roleToRevoke,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        revokedFrom?: string;
      } | null;
      if (!res.ok) {
        throw new Error(json?.error ?? 'Could not apply moderation action.');
      }

      if (action === 'REVOKE_BADGE') {
        setNotice(
          `Revoked ${roleToRevoke ? roleLabel(roleToRevoke) : 'badge'} from @${json?.revokedFrom ?? item.authorNickname}.`
        );
      } else if (action === 'HIDE_CONTENT') {
        setNotice(
          item.targetType === 'CAMPUS_UPDATE'
            ? 'Campus notice unpublished and report marked reviewed.'
            : 'Content hidden and report marked reviewed.'
        );
      } else if (action === 'RESTORE_CONTENT') {
        setNotice('Content restored and report marked reviewed.');
      } else if (action === 'DISMISS') {
        setNotice('Report dismissed.');
      } else {
        setNotice('Report marked reviewed.');
      }

      await loadReports(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply moderation action.');
    } finally {
      setBusyKey(null);
    }
  };

  const filterOptions: Array<{ id: FilterStatus; label: string; count: number }> = [
    { id: 'OPEN', label: 'Open', count: counts.open },
    { id: 'REVIEWED', label: 'Reviewed', count: counts.reviewed },
    { id: 'DISMISSED', label: 'Dismissed', count: counts.dismissed },
    { id: 'ALL', label: 'All', count: counts.total },
  ];

  return (
    <div className="space-y-4">
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <Flag className={`h-4 w-4 ${palette.accent}`} aria-hidden="true" />
              Reports Queue
            </h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>
              Posts and notices flagged by 3 different students auto-hide until you review them.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadReports(filter)}
            aria-label="Refresh reports queue"
            className={`rounded-lg border p-2 ${palette.control}`}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter reports by status">
          {filterOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              aria-pressed={filter === opt.id}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums transition-colors ${
                filter === opt.id ? palette.selected : `${palette.control} ${palette.secondary}`
              }`}
            >
              <span>{opt.label}</span>
              <span className="opacity-75">{opt.count}</span>
            </button>
          ))}
        </div>

        {notice && (
          <p role="status" className={`mt-3 flex items-center gap-2 text-xs font-semibold ${palette.accent}`}>
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-xs font-semibold text-rose-500">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </section>

      {loading ? (
        <div className={`flex items-center justify-center gap-2 rounded-2xl border p-8 text-xs ${palette.surface} ${palette.secondary}`}>
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading reports…
        </div>
      ) : items.length === 0 ? (
        <section className={`rounded-2xl border p-8 text-center ${palette.surface}`}>
          <p className="font-heading text-sm font-bold">
            {filter === 'OPEN' ? 'No open reports right now' : 'No reports match this filter'}
          </p>
          <p className={`mt-1 text-xs ${palette.secondary}`}>
            Flagged Home posts, campus notices, Yard posts, and student profiles appear here.
          </p>
        </section>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const assignableBadges = item.activeBadgeRoles.filter(
              (r): r is AssignableCampusRole => r === 'COURSE_REP' || r === 'REPORTER'
            );
            const itemBusy = Boolean(busyKey && busyKey.startsWith(`${item.groupKey}::`));

            return (
              <article
                key={item.groupKey}
                className={`rounded-2xl border p-4 ${palette.surface}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className={`flex flex-wrap items-center gap-1.5 text-xs ${palette.secondary}`}>
                      <span className={`font-bold ${palette.primary}`}>
                        {targetTypeLabel(item.targetType)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.status === 'OPEN'
                          ? 'Open'
                          : item.status === 'REVIEWED'
                            ? 'Reviewed'
                            : 'Dismissed'}
                      </span>
                      {item.isHidden && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-rose-500">Hidden</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {item.distinctReporterCount}{' '}
                        {item.distinctReporterCount === 1 ? 'student' : 'students'} flagged
                      </span>
                    </div>

                    <p className={`mt-1 text-xs ${palette.secondary}`}>
                      Author:{' '}
                      <span className={`font-bold ${palette.primary}`}>
                        @{item.authorNickname}
                      </span>
                      {item.authorMeta ? ` · ${item.authorMeta}` : ''}
                      {assignableBadges.length > 0 && (
                        <>
                          {' · '}
                          <span className={`font-semibold ${palette.accent}`}>
                            {assignableBadges.map(roleLabel).join(', ')}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <span className={`text-[11px] tabular-nums ${palette.secondary}`}>
                    {formatTime(item.latestCreatedAt)}
                  </span>
                </div>

                <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
                  {item.previewTitle && (
                    <h3 className="font-heading text-sm font-bold">{item.previewTitle}</h3>
                  )}
                  <p className={`mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed ${item.targetMissing ? palette.secondary : palette.primary}`}>
                    {item.previewText}
                  </p>
                </div>

                <div className="mt-3 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
                  {item.reports.slice(0, 5).map((rep) => (
                    <div key={rep.id} className="py-2 text-xs">
                      <p className={palette.primary}>
                        <span className="font-semibold">{rep.reason}</span>
                        <span className={palette.secondary}> · by @{rep.reporterNickname}</span>
                      </p>
                      {rep.details && (
                        <p className={`mt-0.5 leading-relaxed ${palette.secondary}`}>
                          {rep.details}
                        </p>
                      )}
                    </div>
                  ))}
                  {item.reports.length > 5 && (
                    <p className={`pt-2 text-[11px] tabular-nums ${palette.secondary}`}>
                      + {item.reports.length - 5} more report{item.reports.length - 5 === 1 ? '' : 's'}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                  {item.targetType !== 'USER' && !item.targetMissing && (
                    item.isHidden ? (
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void runAction(item, 'RESTORE_CONTENT')}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold disabled:opacity-50 ${palette.control} ${palette.primary}`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void runAction(item, 'HIDE_CONTENT')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.targetType === 'CAMPUS_UPDATE' ? 'Unpublish Notice' : 'Hide Content'}
                      </button>
                    )
                  )}

                  {assignableBadges.map((badgeRole) => (
                    <button
                      key={badgeRole}
                      type="button"
                      disabled={itemBusy}
                      onClick={() => void runAction(item, 'REVOKE_BADGE', badgeRole)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-500 disabled:opacity-50"
                    >
                      <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke {roleLabel(badgeRole)}
                    </button>
                  ))}

                  {item.openCount > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void runAction(item, 'RESOLVE')}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold disabled:opacity-50 ${palette.control} ${palette.primary}`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Mark Reviewed
                      </button>
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void runAction(item, 'DISMISS')}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold disabled:opacity-50 ${palette.control} ${palette.secondary}`}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Dismiss
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
