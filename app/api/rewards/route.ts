import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveMonthKey } from '@/lib/rewards';
import { loadRewardsMonthSnapshot } from '@/lib/rewardsServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const monthKey = resolveMonthKey(url.searchParams.get('month'));
    const [session, snapshot] = await Promise.all([
      getServerSession(authOptions),
      loadRewardsMonthSnapshot(monthKey),
    ]);
    const viewerUserId = session?.user?.id ?? null;

    // Never expose private admin costs, raw revenue, payment emails, or bank notes.
    const leaderboard = snapshot.contributors.slice(0, 10).map((row) => ({
      rank: row.rank,
      userId: row.userId,
      nickname: row.nickname,
      schoolShort: row.schoolShort,
      level: row.level,
      avatarUrl: row.avatarUrl,
      hasActivePass: row.hasActivePass,
      verifiedReferrals: row.verifiedReferrals,
      distinctUpvotes: row.distinctUpvotes,
      distinctReplies: row.distinctReplies,
      score: row.score,
      suggestedAmountKobo: snapshot.config.isPublished ? row.suggestedAmountKobo : null,
      payoutStatus: row.payoutStatus,
    }));

    const viewerRow = viewerUserId
      ? snapshot.contributors.find((row) => row.userId === viewerUserId) ?? null
      : null;
    const viewerPayout = viewerUserId
      ? snapshot.payouts.find((p) => p.userId === viewerUserId) ?? null
      : null;

    return NextResponse.json({
      monthKey: snapshot.monthKey,
      monthLabel: snapshot.monthLabel,
      isPublished: snapshot.config.isPublished,
      poolKobo: snapshot.config.isPublished ? snapshot.pool.safePoolKobo : null,
      winnerCount: snapshot.config.winnerCount,
      splits: snapshot.config.isPublished ? snapshot.pool.splits : [],
      note: snapshot.config.note,
      leaderboard,
      me: viewerUserId
        ? {
            rank: viewerRow?.rank ?? null,
            score: viewerRow?.score ?? 0,
            hasActivePass: viewerRow?.hasActivePass ?? false,
            verifiedReferrals: viewerRow?.verifiedReferrals ?? 0,
            signupReferrals: viewerRow?.signupReferrals ?? 0,
            distinctUpvotes: viewerRow?.distinctUpvotes ?? 0,
            distinctReplies: viewerRow?.distinctReplies ?? 0,
            helpfulPosts: viewerRow?.helpfulPosts ?? 0,
            payoutStatus: viewerPayout?.status ?? null,
            payoutAmountKobo: viewerPayout?.status === 'PAID' ? viewerPayout.amountKobo : null,
          }
        : null,
    });
  } catch (error) {
    console.error('Public rewards GET failed:', error);
    return NextResponse.json({ error: 'Could not load rewards right now.' }, { status: 500 });
  }
}
