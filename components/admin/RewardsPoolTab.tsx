'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  LoaderCircle,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  computePoolBreakdown,
  getMonthKey,
  shiftMonthKey,
  type RewardsConfig,
  type RewardsPayoutEntry,
  type RewardsPlan,
} from '@/lib/rewards';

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

interface RewardsContributor {
  rank: number;
  userId: string;
  nickname: string;
  schoolShort: string;
  level: string;
  avatarUrl: string | null;
  hasActivePass: boolean;
  verifiedReferrals: number;
  signupReferrals: number;
  distinctUpvotes: number;
  distinctReplies: number;
  helpfulPosts: number;
  score: number;
  suggestedAmountKobo: number;
  payoutStatus: 'PAID' | 'PENDING' | null;
  payoutAmountKobo: number | null;
  payoutRef: string;
}

interface RewardsSnapshot {
  monthKey: string;
  monthLabel: string;
  config: RewardsConfig;
  revenue: {
    monthKey: string;
    grossCashKobo: number;
    grossCashCount: number;
    recognizedRevenueKobo: number;
    deferredCarryoverKobo: number;
    activeAmortizedCount: number;
    planBreakdown: Record<RewardsPlan, { count: number; cashKobo: number; recognizedKobo: number }>;
    contributingPayments: Array<{
      id: string;
      reference: string;
      plan: RewardsPlan;
      amountKobo: number;
      recognizedKobo: number;
      recognitionMonths: number;
      sliceIndex: number;
      paidMonthKey: string;
      isCurrentMonthCash: boolean;
    }>;
  };
  payouts: RewardsPayoutEntry[];
  paidTotalKobo: number;
  pendingTotalKobo: number;
  remainingPoolKobo: number;
  contributors: RewardsContributor[];
}

interface RewardsPoolTabProps {
  palette: AdminPalette;
}

function formatNaira(kobo: number): string {
  const naira = Math.round(kobo) / 100;
  return `₦${naira.toLocaleString('en-NG', {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function planLabel(plan: RewardsPlan): string {
  if (plan === 'MONTHLY') return 'Monthly';
  if (plan === 'STUDY_GROUP') return 'Study Group';
  return 'Semester';
}

export function RewardsPoolTab({ palette }: RewardsPoolTabProps) {
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey());
  const [snapshot, setSnapshot] = useState<RewardsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingKey, setWorkingKey] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Editable calculator state
  const [costsNairaInput, setCostsNairaInput] = useState('0');
  const [slicePercentInput, setSlicePercentInput] = useState('15');
  const [winnerCount, setWinnerCount] = useState(3);
  const [noteInput, setNoteInput] = useState('');
  const [isPublished, setIsPublished] = useState(false);

  // Payout inline form state
  const [payDraft, setPayDraft] = useState<{
    userId: string;
    nickname: string;
    schoolShort: string;
    rank: number | null;
    amountNaira: string;
    transferRef: string;
    bankNote: string;
  } | null>(null);

  const hydrateForm = (data: RewardsSnapshot) => {
    setCostsNairaInput(String(Math.round(data.config.monthlyCostsKobo / 100)));
    setSlicePercentInput(String(data.config.slicePercent));
    setWinnerCount(data.config.winnerCount);
    setNoteInput(data.config.note);
    setIsPublished(data.config.isPublished);
  };

  const loadMonth = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/rewards?month=${encodeURIComponent(targetMonth)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as RewardsSnapshot & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not load rewards data.');
      setSnapshot(data);
      hydrateForm(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load rewards data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonth(monthKey);
  }, [loadMonth, monthKey]);

  const parsedCostsNaira = useMemo(() => {
    const num = Number(costsNairaInput.replace(/,/g, '').trim());
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }, [costsNairaInput]);

  const parsedSlicePercent = useMemo(() => {
    const num = Number(slicePercentInput.trim());
    if (!Number.isFinite(num)) return 15;
    return Math.max(0, Math.min(50, Math.round(num * 10) / 10));
  }, [slicePercentInput]);

  const livePool = useMemo(() => {
    return computePoolBreakdown({
      recognizedRevenueKobo: snapshot?.revenue.recognizedRevenueKobo ?? 0,
      monthlyCostsKobo: Math.round(parsedCostsNaira * 100),
      slicePercent: parsedSlicePercent,
      winnerCount,
    });
  }, [snapshot?.revenue.recognizedRevenueKobo, parsedCostsNaira, parsedSlicePercent, winnerCount]);

  const paidTotalKobo = snapshot?.paidTotalKobo ?? 0;
  const remainingLiveKobo = Math.max(0, livePool.safePoolKobo - paidTotalKobo);
  const paidPct =
    livePool.safePoolKobo > 0
      ? Math.min(100, Math.round((paidTotalKobo / livePool.safePoolKobo) * 100))
      : 0;

  const saveConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/admin/rewards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthKey,
          monthlyCostsNaira: parsedCostsNaira,
          slicePercent: parsedSlicePercent,
          winnerCount,
          note: noteInput,
          isPublished,
        }),
      });
      const data = (await res.json()) as RewardsSnapshot & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not save settings.');
      setSnapshot(data);
      hydrateForm(data);
      setMessage(
        data.config.isPublished
          ? `Saved & published ${data.monthLabel} safe pool (${formatNaira(livePool.safePoolKobo)}) to Pass → Rewards.`
          : `Saved ${data.monthLabel} rewards calculator settings.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const submitPayout = async (payload: {
    action: 'MARK_PAID' | 'MARK_PENDING' | 'REMOVE';
    entryId?: string;
    userId: string;
    nickname?: string;
    schoolShort?: string;
    rank?: number | null;
    amountNaira?: number;
    transferRef?: string;
    bankNote?: string;
  }) => {
    const key = payload.entryId || payload.userId;
    setWorkingKey(key);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/admin/rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monthKey, ...payload }),
      });
      const data = (await res.json()) as RewardsSnapshot & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not update payout.');
      setSnapshot(data);
      setPayDraft(null);
      setMessage(
        payload.action === 'REMOVE'
          ? 'Payout entry removed.'
          : payload.action === 'MARK_PENDING'
            ? 'Payout marked back as pending.'
            : `Marked @${payload.nickname || 'student'} as paid.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update payout.');
    } finally {
      setWorkingKey('');
    }
  };

  const openContributorPayDraft = (row: RewardsContributor) => {
    const splitAmount =
      livePool.splits.find((s) => s.rank === row.rank)?.amountKobo ?? row.suggestedAmountKobo;
    const defaultKobo = row.payoutAmountKobo ?? splitAmount;
    setPayDraft({
      userId: row.userId,
      nickname: row.nickname,
      schoolShort: row.schoolShort,
      rank: row.rank,
      amountNaira: defaultKobo > 0 ? String(Math.round(defaultKobo / 100)) : '',
      transferRef: row.payoutRef || '',
      bankNote: '',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header & Month Switcher */}
      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-base font-bold">
              <Trophy className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
              Rewards &amp; Safe Pool Calculator
            </h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>
              Auto-pulls verified PAID revenue, spreads Semester &amp; Study Group Passes across 5 months, and tracks payouts.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              aria-label="Previous month"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${palette.control}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => {
                if (/^\d{4}-\d{2}$/.test(e.target.value)) setMonthKey(e.target.value);
              }}
              aria-label="Select rewards month"
              className={`h-9 rounded-xl border px-2.5 text-xs font-bold ${palette.input}`}
            />
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              aria-label="Next month"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${palette.control}`}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void loadMonth(monthKey)}
              aria-label="Refresh rewards data"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${palette.control}`}
            >
              <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {message && (
          <p className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${palette.control} ${palette.accent}`} role="status">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {message}
          </p>
        )}
        {error && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
      </section>

      {loading && !snapshot ? (
        <div className={`flex items-center gap-2 rounded-2xl border p-6 text-sm ${palette.surface} ${palette.secondary}`}>
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Pulling verified revenue &amp; contributor rankings…
        </div>
      ) : (
        <>
          {/* Revenue & Safe Pool KPI Row */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className={`rounded-2xl border p-4 ${palette.surface}`}>
              <p className={`text-[10px] font-bold uppercase tracking-wider ${palette.secondary}`}>
                Cash Collected ({snapshot?.revenue.grossCashCount ?? 0} paid)
              </p>
              <p className="mt-1.5 font-heading text-xl font-extrabold tabular-nums">
                {formatNaira(snapshot?.revenue.grossCashKobo ?? 0)}
              </p>
              <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                Verified PAID in {snapshot?.monthLabel ?? monthKey}
              </p>
            </div>

            <div className={`rounded-2xl border p-4 ${palette.surface}`}>
              <p className={`text-[10px] font-bold uppercase tracking-wider ${palette.secondary}`}>
                Safe Monthly Revenue
              </p>
              <p className={`mt-1.5 font-heading text-xl font-extrabold tabular-nums ${palette.accent}`}>
                {formatNaira(snapshot?.revenue.recognizedRevenueKobo ?? 0)}
              </p>
              <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                Monthly 100% · Semester/Group 1/5
              </p>
            </div>

            <div className={`rounded-2xl border p-4 ${palette.surface}`}>
              <p className={`text-[10px] font-bold uppercase tracking-wider ${palette.secondary}`}>
                Carryover Saved
              </p>
              <p className="mt-1.5 font-heading text-xl font-extrabold tabular-nums">
                {formatNaira(snapshot?.revenue.deferredCarryoverKobo ?? 0)}
              </p>
              <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                Reserved for future months
                {(snapshot?.revenue.activeAmortizedCount ?? 0) > 0
                  ? ` · +${snapshot?.revenue.activeAmortizedCount} prior active`
                  : ''}
              </p>
            </div>

            <div className={`rounded-2xl border p-4 ${palette.surface}`}>
              <p className={`text-[10px] font-bold uppercase tracking-wider ${palette.secondary}`}>
                Safe Prize Pool ({parsedSlicePercent}%)
              </p>
              <p className="mt-1.5 font-heading text-xl font-extrabold tabular-nums text-emerald-500">
                {formatNaira(livePool.safePoolKobo)}
              </p>
              <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                Net profit: {formatNaira(livePool.netProfitKobo)}
              </p>
            </div>
          </div>

          {/* Calculator Controls */}
          <form onSubmit={saveConfig} className={`rounded-2xl border p-4 ${palette.surface}`}>
            <div className="grid gap-4 md:grid-cols-3">
              <label className={`block text-xs font-semibold ${palette.secondary}`}>
                Monthly costs (₦)
                <input
                  type="number"
                  min={0}
                  step="100"
                  value={costsNairaInput}
                  onChange={(e) => setCostsNairaInput(e.target.value)}
                  placeholder="e.g. 25000"
                  className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm font-bold tabular-nums ${palette.input}`}
                />
                <span className="mt-1 block text-[10.5px] font-normal">
                  Hosting, domain, AI keys, email
                </span>
              </label>

              <div>
                <label className={`block text-xs font-semibold ${palette.secondary}`}>
                  Pool slice (%)
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={slicePercentInput}
                    onChange={(e) => setSlicePercentInput(e.target.value)}
                    className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm font-bold tabular-nums ${palette.input}`}
                  />
                </label>
                <div className="mt-1.5 flex gap-1.5">
                  {[15, 18, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSlicePercentInput(String(pct))}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        parsedSlicePercent === pct ? palette.selected : `${palette.control} ${palette.secondary}`
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className={`text-xs font-semibold ${palette.secondary}`}>Winner split</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[
                    { count: 3, label: 'Top 3', sub: '50 / 30 / 20' },
                    { count: 5, label: 'Top 5', sub: '40/25/15/10/10' },
                  ].map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      onClick={() => setWinnerCount(opt.count)}
                      className={`rounded-xl border px-2.5 py-2 text-left ${
                        winnerCount === opt.count ? palette.selected : `${palette.control} ${palette.secondary}`
                      }`}
                    >
                      <span className="block text-xs font-extrabold">{opt.label}</span>
                      <span className="block text-[10px] opacity-80">{opt.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Split Chips */}
            <div className="mt-4 flex flex-wrap gap-2">
              {livePool.splits.map((s) => (
                <div key={s.rank} className={`rounded-xl px-3 py-2 text-xs ${palette.control}`}>
                  <span className={`font-bold ${palette.accent}`}>#{s.rank}</span>{' '}
                  <span className="font-extrabold tabular-nums">{formatNaira(s.amountKobo)}</span>{' '}
                  <span className={palette.secondary}>({s.percent}%)</span>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
              <label className={`block text-xs font-semibold ${palette.secondary}`}>
                Optional public note (shown in Pass → Rewards)
                <input
                  type="text"
                  maxLength={280}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="e.g. Winners paid manually via bank transfer during Week 1"
                  className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPublished((v) => !v)}
                  aria-pressed={isPublished}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold ${
                    isPublished
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                      : `${palette.control} ${palette.secondary}`
                  }`}
                >
                  {isPublished ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {isPublished ? 'Published to students' : 'Hidden draft'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                >
                  {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save settings
                </button>
              </div>
            </div>

            {/* Payout Progress */}
            <div className={`mt-4 rounded-xl p-3 ${palette.control}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={`font-semibold ${palette.secondary}`}>
                  Paid so far:{' '}
                  <span className="font-extrabold text-emerald-500 tabular-nums">
                    {formatNaira(paidTotalKobo)}
                  </span>
                </span>
                <span className={`font-semibold ${palette.secondary}`}>
                  Remaining safe pool:{' '}
                  <span className={`font-extrabold tabular-nums ${palette.primary}`}>
                    {formatNaira(remainingLiveKobo)}
                  </span>
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/15">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${paidPct}%` }}
                />
              </div>
            </div>
          </form>

          {/* Inline Payout Drawer/Card */}
          {payDraft && (
            <section className={`rounded-2xl border-2 border-emerald-500/40 p-4 ${palette.surface}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-heading text-sm font-bold">
                  <Wallet className="h-4 w-4 text-emerald-500" />
                  Record payout for @{payDraft.nickname}
                </h3>
                <button
                  type="button"
                  onClick={() => setPayDraft(null)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${palette.control}`}
                >
                  Cancel
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className={`block text-xs font-semibold ${palette.secondary}`}>
                  Amount (₦)
                  <input
                    type="number"
                    min={1}
                    step="50"
                    value={payDraft.amountNaira}
                    onChange={(e) =>
                      setPayDraft((d) => (d ? { ...d, amountNaira: e.target.value } : null))
                    }
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm font-bold tabular-nums ${palette.input}`}
                  />
                </label>
                <label className={`block text-xs font-semibold ${palette.secondary}`}>
                  Bank transfer ref (optional)
                  <input
                    type="text"
                    maxLength={80}
                    value={payDraft.transferRef}
                    onChange={(e) =>
                      setPayDraft((d) => (d ? { ...d, transferRef: e.target.value } : null))
                    }
                    placeholder="e.g. NIP-202612-001"
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${palette.input}`}
                  />
                </label>
                <label className={`block text-xs font-semibold ${palette.secondary}`}>
                  Note (private, optional)
                  <input
                    type="text"
                    maxLength={120}
                    value={payDraft.bankNote}
                    onChange={(e) =>
                      setPayDraft((d) => (d ? { ...d, bankNote: e.target.value } : null))
                    }
                    placeholder="e.g. OPay transfer sent"
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${palette.input}`}
                  />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(workingKey) || Number(payDraft.amountNaira) <= 0}
                  onClick={() =>
                    void submitPayout({
                      action: 'MARK_PAID',
                      userId: payDraft.userId,
                      nickname: payDraft.nickname,
                      schoolShort: payDraft.schoolShort,
                      rank: payDraft.rank,
                      amountNaira: Number(payDraft.amountNaira),
                      transferRef: payDraft.transferRef,
                      bankNote: payDraft.bankNote,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  Mark Paid
                </button>
                <button
                  type="button"
                  disabled={Boolean(workingKey) || Number(payDraft.amountNaira) <= 0}
                  onClick={() =>
                    void submitPayout({
                      action: 'MARK_PENDING',
                      userId: payDraft.userId,
                      nickname: payDraft.nickname,
                      schoolShort: payDraft.schoolShort,
                      rank: payDraft.rank,
                      amountNaira: Number(payDraft.amountNaira),
                      transferRef: payDraft.transferRef,
                      bankNote: payDraft.bankNote,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold disabled:opacity-50 ${palette.control}`}
                >
                  <Clock3 className="h-3.5 w-3.5" />
                  Save as Pending
                </button>
              </div>
            </section>
          )}

          {/* Ranked Contributors */}
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-heading text-base font-bold">
                  Ranked Contributors ({snapshot?.contributors.length ?? 0})
                </h3>
                <p className={`text-xs ${palette.secondary}`}>
                  Score: Paid ref +25 · Signup ref +5 · Distinct upvote +2 · Distinct reply +3 · Posts +1 (max 15)
                </p>
              </div>
            </div>

            {!snapshot || snapshot.contributors.length === 0 ? (
              <p className={`mt-4 rounded-xl p-4 text-center text-xs ${palette.control} ${palette.secondary}`}>
                No contributor activity recorded for {snapshot?.monthLabel ?? monthKey} yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {snapshot.contributors.map((row) => {
                  const splitAmount = livePool.splits.find((s) => s.rank === row.rank)?.amountKobo ?? 0;
                  return (
                    <div
                      key={row.userId}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${palette.control}`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`w-6 text-center font-heading text-sm font-extrabold tabular-nums ${row.rank <= winnerCount ? palette.accent : palette.secondary}`}>
                          #{row.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-bold">@{row.nickname}</p>
                            <span className={`text-[10.5px] font-semibold ${palette.secondary}`}>
                              {row.schoolShort} · {row.level}
                            </span>
                            {row.hasActivePass && (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                                Pass
                              </span>
                            )}
                          </div>
                          <p className={`mt-0.5 text-[11px] tabular-nums ${palette.secondary}`}>
                            {row.score} pts · {row.verifiedReferrals} paid ref · {row.distinctUpvotes} upvotes · {row.distinctReplies} replies
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {splitAmount > 0 && (
                          <span className={`text-xs font-extrabold tabular-nums ${palette.primary}`}>
                            {formatNaira(splitAmount)}
                          </span>
                        )}
                        {row.payoutStatus === 'PAID' ? (
                          <button
                            type="button"
                            onClick={() => openContributorPayDraft(row)}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-500"
                          >
                            <Check className="h-3 w-3" />
                            Paid
                          </button>
                        ) : row.payoutStatus === 'PENDING' ? (
                          <button
                            type="button"
                            onClick={() => openContributorPayDraft(row)}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-500"
                          >
                            <Clock3 className="h-3 w-3" />
                            Pending
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openContributorPayDraft(row)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${palette.surface}`}
                          >
                            <Plus className="h-3 w-3" />
                            Pay
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Payout Ledger */}
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-base font-bold">
              Payout Ledger ({snapshot?.payouts.length ?? 0})
            </h3>
            {!snapshot || snapshot.payouts.length === 0 ? (
              <p className={`mt-3 text-xs ${palette.secondary}`}>
                No payouts marked yet for {snapshot?.monthLabel ?? monthKey}.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {snapshot.payouts.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs ${palette.control}`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold">
                        {entry.rank ? `#${entry.rank} ` : ''}@{entry.nickname}{' '}
                        {entry.schoolShort ? `· ${entry.schoolShort}` : ''}
                      </p>
                      <p className={`mt-0.5 text-[11px] ${palette.secondary}`}>
                        {entry.transferRef ? `Ref: ${entry.transferRef}` : 'No ref saved'}
                        {entry.bankNote ? ` · ${entry.bankNote}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-heading text-sm font-extrabold tabular-nums">
                        {formatNaira(entry.amountKobo)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          entry.status === 'PAID'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {entry.status}
                      </span>
                      <button
                        type="button"
                        disabled={workingKey === entry.id}
                        onClick={() =>
                          void submitPayout({
                            action: entry.status === 'PAID' ? 'MARK_PENDING' : 'MARK_PAID',
                            entryId: entry.id,
                            userId: entry.userId,
                            nickname: entry.nickname,
                            schoolShort: entry.schoolShort,
                            rank: entry.rank,
                            amountNaira: entry.amountKobo / 100,
                            transferRef: entry.transferRef,
                            bankNote: entry.bankNote,
                          })
                        }
                        className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${palette.surface}`}
                      >
                        {entry.status === 'PAID' ? 'Undo' : 'Mark Paid'}
                      </button>
                      <button
                        type="button"
                        disabled={workingKey === entry.id}
                        aria-label={`Remove payout for ${entry.nickname}`}
                        onClick={() =>
                          void submitPayout({
                            action: 'REMOVE',
                            entryId: entry.id,
                            userId: entry.userId,
                          })
                        }
                        className="rounded-lg p-1 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Verified PAID Payments Contributing */}
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-base font-bold">
              Verified PAID Revenue Breakdown ({snapshot?.revenue.contributingPayments.length ?? 0})
            </h3>
            {!snapshot || snapshot.revenue.contributingPayments.length === 0 ? (
              <p className={`mt-3 text-xs ${palette.secondary}`}>
                No approved PAID payments contribute to {snapshot?.monthLabel ?? monthKey} yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {snapshot.revenue.contributingPayments.map((p) => (
                  <div
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${palette.control}`}
                  >
                    <div>
                      <span className="font-mono font-bold">{p.reference}</span>{' '}
                      <span className={palette.secondary}>
                        · {planLabel(p.plan)} · paid {p.paidMonthKey} · slice {p.sliceIndex}/{p.recognitionMonths}
                      </span>
                    </div>
                    <div className="tabular-nums">
                      <span className={palette.secondary}>Cash {formatNaira(p.amountKobo)} → </span>
                      <span className={`font-extrabold ${palette.accent}`}>
                        Safe {formatNaira(p.recognizedKobo)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
