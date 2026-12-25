export type RewardsPlan = 'MONTHLY' | 'SEMESTER' | 'STUDY_GROUP';

export interface RewardsPaymentRow {
  id: string;
  reference: string;
  userId: string;
  plan: RewardsPlan;
  seats: number;
  amountKobo: number;
  status: string;
  approvedAt: Date | string | null;
  createdAt: Date | string;
}

export interface PlanRevenueBucket {
  count: number;
  cashKobo: number;
  recognizedKobo: number;
}

export interface RecognizedRevenueSummary {
  monthKey: string;
  grossCashKobo: number;
  grossCashCount: number;
  recognizedRevenueKobo: number;
  deferredCarryoverKobo: number;
  activeAmortizedCount: number;
  planBreakdown: Record<RewardsPlan, PlanRevenueBucket>;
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
}

export interface RewardsConfig {
  monthKey: string;
  monthlyCostsKobo: number;
  slicePercent: number;
  winnerCount: number;
  note: string;
  isPublished: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface PrizeSplitItem {
  rank: number;
  percent: number;
  amountKobo: number;
}

export interface PoolCalculation {
  recognizedRevenueKobo: number;
  monthlyCostsKobo: number;
  netProfitKobo: number;
  slicePercent: number;
  safePoolKobo: number;
  winnerCount: number;
  splits: PrizeSplitItem[];
}

export interface RewardsPayoutEntry {
  id: string;
  userId: string;
  nickname: string;
  schoolShort: string;
  rank: number | null;
  amountKobo: number;
  status: 'PENDING' | 'PAID';
  transferRef: string;
  bankNote: string;
  paidAt: string | null;
  paidBy: string | null;
  updatedAt: string;
}

export interface ContributorScoreBreakdown {
  verifiedReferrals: number;
  signupReferrals: number;
  distinctUpvotes: number;
  distinctReplies: number;
  helpfulPosts: number;
  score: number;
}

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function getMonthKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isValidMonthKey(value: unknown): value is string {
  return typeof value === 'string' && MONTH_KEY_RE.test(value);
}

export function resolveMonthKey(value: unknown, fallback: Date = new Date()): string {
  return isValidMonthKey(value) ? value : getMonthKey(fallback);
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = MONTH_KEY_RE.exec(monthKey);
  if (!match) return getMonthKey();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1 + deltaMonths;
  const shifted = new Date(Date.UTC(year, monthIdx, 1));
  return getMonthKey(shifted);
}

export function monthDiff(fromMonthKey: string, toMonthKey: string): number {
  const a = MONTH_KEY_RE.exec(fromMonthKey);
  const b = MONTH_KEY_RE.exec(toMonthKey);
  if (!a || !b) return 0;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
}

export function getMonthBounds(monthKey: string): { start: Date; end: Date } {
  const safeKey = resolveMonthKey(monthKey);
  const [yStr, mStr] = safeKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  return {
    start: new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0, 0)),
  };
}

export function formatMonthLabel(monthKey: string): string {
  const safeKey = resolveMonthKey(monthKey);
  const { start } = getMonthBounds(safeKey);
  return new Intl.DateTimeFormat('en-NG', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(start);
}

/**
 * Matches lib/plans.ts durations:
 * - MONTHLY = 30 days -> 1 month recognized
 * - SEMESTER = 150 days -> 5 months recognized (1/5 per month)
 * - STUDY_GROUP = 150 days -> 5 months recognized (1/5 per month)
 */
export function getRecognitionMonthsForPlan(plan: RewardsPlan): number {
  if (plan === 'MONTHLY') return 1;
  return 5;
}

function getSliceKoboForMonth(amountKobo: number, months: number, sliceIndex: number): number {
  if (amountKobo <= 0 || months <= 0 || sliceIndex < 0 || sliceIndex >= months) {
    return 0;
  }
  const base = Math.floor(amountKobo / months);
  const remainder = amountKobo - base * months;
  return sliceIndex === 0 ? base + remainder : base;
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function computeRecognizedRevenue(
  payments: ReadonlyArray<RewardsPaymentRow>,
  targetMonthKey: string
): RecognizedRevenueSummary {
  const safeTarget = resolveMonthKey(targetMonthKey);
  const planBreakdown: Record<RewardsPlan, PlanRevenueBucket> = {
    MONTHLY: { count: 0, cashKobo: 0, recognizedKobo: 0 },
    SEMESTER: { count: 0, cashKobo: 0, recognizedKobo: 0 },
    STUDY_GROUP: { count: 0, cashKobo: 0, recognizedKobo: 0 },
  };

  let grossCashKobo = 0;
  let grossCashCount = 0;
  let recognizedRevenueKobo = 0;
  let deferredCarryoverKobo = 0;
  let activeAmortizedCount = 0;
  const contributingPayments: RecognizedRevenueSummary['contributingPayments'] = [];

  for (const payment of payments) {
    if (payment.status !== 'PAID') continue;
    const amountKobo = Math.max(0, Math.round(payment.amountKobo || 0));
    if (amountKobo <= 0) continue;

    const paidDate = toValidDate(payment.approvedAt) ?? toValidDate(payment.createdAt);
    if (!paidDate) continue;

    const paidMonthKey = getMonthKey(paidDate);
    const months = getRecognitionMonthsForPlan(payment.plan);
    const sliceIndex = monthDiff(paidMonthKey, safeTarget);
    const isCurrentMonthCash = paidMonthKey === safeTarget;
    const inRecognitionWindow = sliceIndex >= 0 && sliceIndex < months;

    if (!isCurrentMonthCash && !inRecognitionWindow) continue;

    const recognizedKobo = inRecognitionWindow
      ? getSliceKoboForMonth(amountKobo, months, sliceIndex)
      : 0;

    if (isCurrentMonthCash) {
      grossCashKobo += amountKobo;
      grossCashCount += 1;
      planBreakdown[payment.plan].cashKobo += amountKobo;
      planBreakdown[payment.plan].count += 1;
      if (months > 1) {
        deferredCarryoverKobo += Math.max(0, amountKobo - recognizedKobo);
      }
    }

    if (inRecognitionWindow) {
      recognizedRevenueKobo += recognizedKobo;
      planBreakdown[payment.plan].recognizedKobo += recognizedKobo;
      if (!isCurrentMonthCash) {
        activeAmortizedCount += 1;
      }
    }

    contributingPayments.push({
      id: payment.id,
      reference: payment.reference,
      plan: payment.plan,
      amountKobo,
      recognizedKobo,
      recognitionMonths: months,
      sliceIndex: sliceIndex + 1,
      paidMonthKey,
      isCurrentMonthCash,
    });
  }

  return {
    monthKey: safeTarget,
    grossCashKobo,
    grossCashCount,
    recognizedRevenueKobo,
    deferredCarryoverKobo,
    activeAmortizedCount,
    planBreakdown,
    contributingPayments,
  };
}

export function getSplitPercentages(winnerCount: number): number[] {
  const count = Math.max(1, Math.min(10, Math.round(winnerCount || 3)));
  if (count === 1) return [100];
  if (count === 2) return [60, 40];
  if (count === 3) return [50, 30, 20];
  if (count === 4) return [40, 25, 20, 15];
  if (count === 5) return [40, 25, 15, 10, 10];
  const base = Math.floor(100 / count);
  const rem = 100 - base * count;
  return Array.from({ length: count }, (_, idx) => (idx === 0 ? base + rem : base));
}

export function computePoolBreakdown(input: {
  recognizedRevenueKobo: number;
  monthlyCostsKobo: number;
  slicePercent: number;
  winnerCount: number;
}): PoolCalculation {
  const recognizedRevenueKobo = Math.max(0, Math.round(input.recognizedRevenueKobo || 0));
  const monthlyCostsKobo = Math.max(0, Math.round(input.monthlyCostsKobo || 0));
  const slicePercent = Math.max(0, Math.min(50, Math.round((input.slicePercent || 0) * 10) / 10));
  const winnerCount = Math.max(1, Math.min(10, Math.round(input.winnerCount || 3)));

  const netProfitKobo = Math.max(0, recognizedRevenueKobo - monthlyCostsKobo);
  const safePoolKobo = Math.floor((netProfitKobo * slicePercent) / 100);
  const percents = getSplitPercentages(winnerCount);

  let allocated = 0;
  const rawSplits = percents.map((percent, idx) => {
    const amountKobo = Math.floor((safePoolKobo * percent) / 100);
    allocated += amountKobo;
    return { rank: idx + 1, percent, amountKobo };
  });

  if (rawSplits.length > 0 && allocated < safePoolKobo) {
    rawSplits[0].amountKobo += safePoolKobo - allocated;
  }

  return {
    recognizedRevenueKobo,
    monthlyCostsKobo,
    netProfitKobo,
    slicePercent,
    safePoolKobo,
    winnerCount,
    splits: rawSplits,
  };
}

export function computeContributorScore(input: {
  verifiedReferrals: number;
  signupReferrals: number;
  distinctUpvotes: number;
  distinctReplies: number;
  helpfulPosts: number;
}): ContributorScoreBreakdown {
  const verifiedReferrals = Math.max(0, Math.floor(input.verifiedReferrals || 0));
  const signupReferrals = Math.max(0, Math.floor(input.signupReferrals || 0));
  const distinctUpvotes = Math.max(0, Math.floor(input.distinctUpvotes || 0));
  const distinctReplies = Math.max(0, Math.floor(input.distinctReplies || 0));
  const helpfulPosts = Math.max(0, Math.floor(input.helpfulPosts || 0));

  const postPoints = Math.min(15, helpfulPosts);
  const score =
    verifiedReferrals * 25 +
    signupReferrals * 5 +
    distinctUpvotes * 2 +
    distinctReplies * 3 +
    postPoints;

  return {
    verifiedReferrals,
    signupReferrals,
    distinctUpvotes,
    distinctReplies,
    helpfulPosts,
    score,
  };
}

export function sanitizeRewardsConfig(monthKey: string, raw: unknown): RewardsConfig {
  const safeMonth = resolveMonthKey(monthKey);
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};

  const monthlyCostsKobo =
    typeof obj.monthlyCostsKobo === 'number' && Number.isFinite(obj.monthlyCostsKobo)
      ? Math.max(0, Math.round(obj.monthlyCostsKobo))
      : 0;
  const slicePercent =
    typeof obj.slicePercent === 'number' && Number.isFinite(obj.slicePercent)
      ? Math.max(0, Math.min(50, Math.round(obj.slicePercent * 10) / 10))
      : 15;
  const winnerCount =
    typeof obj.winnerCount === 'number' && Number.isFinite(obj.winnerCount)
      ? Math.max(1, Math.min(10, Math.round(obj.winnerCount)))
      : 3;
  const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, 280) : '';
  const isPublished = Boolean(obj.isPublished);
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : null;
  const updatedBy = typeof obj.updatedBy === 'string' ? obj.updatedBy : null;

  return {
    monthKey: safeMonth,
    monthlyCostsKobo,
    slicePercent,
    winnerCount,
    note,
    isPublished,
    updatedAt,
    updatedBy,
  };
}

export function sanitizePayoutLedger(raw: unknown): RewardsPayoutEntry[] {
  const entries =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>).entries
      : null;
  if (!Array.isArray(entries)) return [];

  const result: RewardsPayoutEntry[] = [];
  for (const item of entries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const userId = typeof row.userId === 'string' ? row.userId.trim() : '';
    if (!id || !userId) continue;
    result.push({
      id,
      userId,
      nickname: typeof row.nickname === 'string' ? row.nickname.trim().slice(0, 48) : 'Student',
      schoolShort: typeof row.schoolShort === 'string' ? row.schoolShort.trim().slice(0, 24) : '',
      rank:
        typeof row.rank === 'number' && Number.isFinite(row.rank) && row.rank > 0
          ? Math.round(row.rank)
          : null,
      amountKobo:
        typeof row.amountKobo === 'number' && Number.isFinite(row.amountKobo)
          ? Math.max(0, Math.round(row.amountKobo))
          : 0,
      status: row.status === 'PAID' ? 'PAID' : 'PENDING',
      transferRef: typeof row.transferRef === 'string' ? row.transferRef.trim().slice(0, 80) : '',
      bankNote: typeof row.bankNote === 'string' ? row.bankNote.trim().slice(0, 120) : '',
      paidAt: typeof row.paidAt === 'string' ? row.paidAt : null,
      paidBy: typeof row.paidBy === 'string' ? row.paidBy : null,
      updatedAt:
        typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
    });
  }
  return result;
}
