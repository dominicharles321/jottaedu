import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { getConfiguredGeminiKeyNames } from '@/lib/ai/aiService';
import { getAiQuotaSnapshot } from '@/lib/ai/quotaTracker';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const now = new Date();
    const configuredGeminiKeys = getConfiguredGeminiKeyNames();
    const groqConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
    const [
      totalUsers,
      onboardedUsers,
      activePasses,
      claimedPaymentsCount,
      confirmedFoundingSeats,
      pendingMistakeReports,
      revenue,
      usage,
      coachCacheCount,
      simplifyCacheCount,
      topSchools,
      paymentsTotal,
      paidUsers,
      aiQuota,
    ] = await Promise.all([
      db.user.count(),
      db.profile.count(),
      db.access.count({ where: { until: { gt: now } } }),
      db.payment.count({ where: { status: 'CLAIMED' } }),
      db.foundingOfferSeat.count({ where: { confirmed: true } }),
      db.mistakeReport.count({ where: { status: 'PENDING' } }),
      db.payment.aggregate({ where: { status: 'PAID' }, _sum: { amountKobo: true } }),
      db.dailyUsage.groupBy({ by: ['actionTag'], _sum: { count: true } }),
      db.coachCache.count(),
      db.simplifyCache.count(),
      db.school.findMany({
        where: { isActive: true },
        orderBy: { points: 'desc' },
        take: 10,
        select: {
          id: true,
          shortName: true,
          fullName: true,
          points: true,
          _count: { select: { profiles: true } },
        },
      }),
      db.payment.count(),
      db.payment.groupBy({ by: ['userId'], where: { status: 'PAID' } }),
      getAiQuotaSnapshot({ configuredGeminiKeys, groqConfigured }),
    ]);

    const usageByTag = Object.fromEntries(
      usage.map((entry) => [entry.actionTag, entry._sum.count ?? 0])
    );
    return NextResponse.json({
      counts: {
        totalUsers,
        onboardedUsers,
        activePasses,
        claimedPaymentsCount,
        confirmedFoundingSeats,
        pendingMistakeReports,
      },
      totalRevenueKobo: revenue._sum.amountKobo ?? 0,
      aiUsage: {
        coach: usageByTag.COACH ?? 0,
        simplify: usageByTag.SIMPLIFY ?? 0,
        coachCacheCount,
        simplifyCacheCount,
      },
      aiQuota,
      topSchools: topSchools.map(({ _count, ...school }) => ({
        ...school,
        profileCount: _count.profiles,
      })),
      funnel: {
        totalUsers,
        onboardedUsers,
        paidUsers: paidUsers.length,
        totalPayments: paymentsTotal,
      },
    });
  } catch (error) {
    console.error('Admin insights lookup failed:', error);
    return NextResponse.json({ error: 'Could not load admin insights.' }, { status: 500 });
  }
}
