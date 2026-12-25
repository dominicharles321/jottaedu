import { db } from '@/lib/db';
import { readAvatarUrlMap } from '@/lib/profileAvatar';
import { formatLevelLabel } from '@/lib/security';
import {
  computeContributorScore,
  computePoolBreakdown,
  computeRecognizedRevenue,
  formatMonthLabel,
  getMonthBounds,
  resolveMonthKey,
  sanitizePayoutLedger,
  sanitizeRewardsConfig,
  type PoolCalculation,
  type RecognizedRevenueSummary,
  type RewardsConfig,
  type RewardsPayoutEntry,
  type RewardsPlan,
} from '@/lib/rewards';

export const REWARDS_CONFIG_PREFIX = 'rewards_config:';
export const REWARDS_PAYOUTS_PREFIX = 'rewards_payouts:';

export interface RewardsContributorRow {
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

export interface RewardsMonthSnapshot {
  monthKey: string;
  monthLabel: string;
  config: RewardsConfig;
  revenue: RecognizedRevenueSummary;
  pool: PoolCalculation;
  payouts: RewardsPayoutEntry[];
  paidTotalKobo: number;
  pendingTotalKobo: number;
  remainingPoolKobo: number;
  contributors: RewardsContributorRow[];
}

export function getRewardsConfigKey(monthKey: string): string {
  return `${REWARDS_CONFIG_PREFIX}${resolveMonthKey(monthKey)}`;
}

export function getRewardsPayoutsKey(monthKey: string): string {
  return `${REWARDS_PAYOUTS_PREFIX}${resolveMonthKey(monthKey)}`;
}

function parseLikedBySet(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set();
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.add(item.trim());
    }
  }
  return out;
}

export async function loadRewardsMonthSnapshot(monthKeyInput?: string): Promise<RewardsMonthSnapshot> {
  const monthKey = resolveMonthKey(monthKeyInput);
  const { start, end } = getMonthBounds(monthKey);
  const now = new Date();

  const [configRow, payoutsRow, paidPayments, yardMessages, referrals] = await Promise.all([
    db.systemSetting
      .findUnique({ where: { key: getRewardsConfigKey(monthKey) }, select: { value: true } })
      .catch(() => null),
    db.systemSetting
      .findUnique({ where: { key: getRewardsPayoutsKey(monthKey) }, select: { value: true } })
      .catch(() => null),
    db.payment.findMany({
      where: { status: 'PAID' },
      select: {
        id: true,
        reference: true,
        userId: true,
        plan: true,
        seats: true,
        amountKobo: true,
        status: true,
        approvedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    db.yardMessage.findMany({
      where: {
        isDeleted: false,
        createdAt: { gte: start, lt: end },
      },
      select: {
        id: true,
        userId: true,
        parentId: true,
        likedBy: true,
        createdAt: true,
      },
      take: 2000,
    }),
    db.referral
      .findMany({
        where: {
          revoked: false,
          createdAt: { gte: start, lt: end },
        },
        select: {
          inviterId: true,
          friendPaidFirst: true,
        },
        take: 1000,
      })
      .catch(() => []),
  ]);

  const config = sanitizeRewardsConfig(monthKey, configRow?.value);
  const payouts = sanitizePayoutLedger(payoutsRow?.value);

  const revenue = computeRecognizedRevenue(
    paidPayments.map((p) => ({
      id: p.id,
      reference: p.reference,
      userId: p.userId,
      plan: p.plan as RewardsPlan,
      seats: p.seats,
      amountKobo: p.amountKobo,
      status: p.status,
      approvedAt: p.approvedAt,
      createdAt: p.createdAt,
    })),
    monthKey
  );

  const pool = computePoolBreakdown({
    recognizedRevenueKobo: revenue.recognizedRevenueKobo,
    monthlyCostsKobo: config.monthlyCostsKobo,
    slicePercent: config.slicePercent,
    winnerCount: config.winnerCount,
  });

  // Aggregate anti-cheat contributor metrics
  const messageAuthorMap = new Map<string, string>();
  const statsByUser = new Map<
    string,
    {
      verifiedReferrals: number;
      signupReferrals: number;
      upvoters: Set<string>;
      repliers: Set<string>;
      helpfulPosts: number;
    }
  >();

  const ensureStats = (uid: string) => {
    let entry = statsByUser.get(uid);
    if (!entry) {
      entry = {
        verifiedReferrals: 0,
        signupReferrals: 0,
        upvoters: new Set(),
        repliers: new Set(),
        helpfulPosts: 0,
      };
      statsByUser.set(uid, entry);
    }
    return entry;
  };

  for (const msg of yardMessages) {
    if (!msg.userId) continue;
    messageAuthorMap.set(msg.id, msg.userId);
    const stats = ensureStats(msg.userId);
    stats.helpfulPosts += 1;

    const likedBy = parseLikedBySet(msg.likedBy);
    for (const voter of Array.from(likedBy)) {
      if (voter !== msg.userId) {
        stats.upvoters.add(`${msg.id}:${voter}`);
      }
    }
  }

  for (const msg of yardMessages) {
    if (!msg.parentId || !msg.userId) continue;
    const parentAuthorId = messageAuthorMap.get(msg.parentId);
    if (!parentAuthorId || parentAuthorId === msg.userId) continue;
    const parentStats = ensureStats(parentAuthorId);
    parentStats.repliers.add(`${msg.parentId}:${msg.userId}`);
  }

  for (const ref of referrals) {
    if (!ref.inviterId) continue;
    const stats = ensureStats(ref.inviterId);
    if (ref.friendPaidFirst) {
      stats.verifiedReferrals += 1;
    } else {
      stats.signupReferrals += 1;
    }
  }

  // Ensure users with payouts recorded in this month also appear in lookup
  const payoutByUser = new Map<string, RewardsPayoutEntry>();
  for (const entry of payouts) {
    payoutByUser.set(entry.userId, entry);
  }

  const candidateUserIds = Array.from(statsByUser.keys());
  const [profiles, activeAccesses, avatarMap] = await Promise.all([
    candidateUserIds.length > 0
      ? db.profile.findMany({
          where: { userId: { in: candidateUserIds } },
          select: {
            userId: true,
            nickname: true,
            level: true,
            school: { select: { shortName: true } },
          },
        })
      : Promise.resolve([]),
    candidateUserIds.length > 0
      ? db.access.findMany({
          where: { userId: { in: candidateUserIds }, until: { gt: now } },
          select: { userId: true },
        })
      : Promise.resolve([]),
    candidateUserIds.length > 0
      ? readAvatarUrlMap(candidateUserIds).catch(() => new Map<string, string>())
      : Promise.resolve(new Map<string, string>()),
  ]);

  const profileMap = new Map(profiles.map((p) => [p.userId, p]));
  const activePassSet = new Set(activeAccesses.map((a) => a.userId));

  const rankedRaw = candidateUserIds
    .map((uid) => {
      const profile = profileMap.get(uid);
      if (!profile) return null;
      const stats = statsByUser.get(uid)!;
      const scored = computeContributorScore({
        verifiedReferrals: stats.verifiedReferrals,
        signupReferrals: stats.signupReferrals,
        distinctUpvotes: stats.upvoters.size,
        distinctReplies: stats.repliers.size,
        helpfulPosts: stats.helpfulPosts,
      });
      if (scored.score <= 0) return null;
      return {
        userId: uid,
        nickname: profile.nickname,
        schoolShort: profile.school.shortName,
        level: formatLevelLabel(profile.level),
        avatarUrl: avatarMap.get(uid) ?? null,
        hasActivePass: activePassSet.has(uid),
        ...scored,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.verifiedReferrals !== a.verifiedReferrals) return b.verifiedReferrals - a.verifiedReferrals;
      if (b.distinctUpvotes !== a.distinctUpvotes) return b.distinctUpvotes - a.distinctUpvotes;
      return a.nickname.localeCompare(b.nickname);
    });

  const contributors: RewardsContributorRow[] = rankedRaw.slice(0, 25).map((item, idx) => {
    const rank = idx + 1;
    const split = pool.splits.find((s) => s.rank === rank);
    const payout = payoutByUser.get(item.userId) ?? null;
    return {
      rank,
      ...item,
      suggestedAmountKobo: split?.amountKobo ?? 0,
      payoutStatus: payout?.status ?? null,
      payoutAmountKobo: payout?.amountKobo ?? null,
      payoutRef: payout?.transferRef ?? '',
    };
  });

  const paidTotalKobo = payouts
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.amountKobo, 0);
  const pendingTotalKobo = payouts
    .filter((p) => p.status === 'PENDING')
    .reduce((sum, p) => sum + p.amountKobo, 0);
  const remainingPoolKobo = Math.max(0, pool.safePoolKobo - paidTotalKobo);

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    config,
    revenue,
    pool,
    payouts,
    paidTotalKobo,
    pendingTotalKobo,
    remainingPoolKobo,
    contributors,
  };
}
