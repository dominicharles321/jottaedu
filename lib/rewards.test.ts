import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeContributorScore,
  computePoolBreakdown,
  computeRecognizedRevenue,
  getMonthKey,
  getRecognitionMonthsForPlan,
  sanitizePayoutLedger,
  sanitizeRewardsConfig,
  shiftMonthKey,
} from './rewards';

test('rewards revenue amortization spreads Semester and Study Group across 5 months while keeping Monthly at 100%', () => {
  assert.equal(getRecognitionMonthsForPlan('MONTHLY'), 1);
  assert.equal(getRecognitionMonthsForPlan('SEMESTER'), 5);
  assert.equal(getRecognitionMonthsForPlan('STUDY_GROUP'), 5);
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2027-01', -1), '2026-12');
  assert.equal(getMonthKey(new Date('2026-12-25T10:00:00Z')), '2026-12');

  const payments = [
    {
      id: 'p-1',
      reference: 'T1',
      userId: 'u-1',
      plan: 'MONTHLY' as const,
      seats: 1,
      amountKobo: 120_000,
      status: 'PAID',
      approvedAt: '2026-12-10T10:00:00Z',
      createdAt: '2026-12-10T09:00:00Z',
    },
    {
      id: 'p-2',
      reference: 'T2',
      userId: 'u-2',
      plan: 'SEMESTER' as const,
      seats: 1,
      amountKobo: 250_000,
      status: 'PAID',
      approvedAt: '2026-12-12T10:00:00Z',
      createdAt: '2026-12-12T09:00:00Z',
    },
    {
      id: 'p-3',
      reference: 'T3',
      userId: 'u-3',
      plan: 'STUDY_GROUP' as const,
      seats: 3,
      amountKobo: 660_001, // tests rounding remainder allocated cleanly to slice 0
      status: 'PAID',
      approvedAt: '2026-11-05T10:00:00Z',
      createdAt: '2026-11-05T09:00:00Z',
    },
    {
      id: 'p-pending',
      reference: 'T4',
      userId: 'u-4',
      plan: 'MONTHLY' as const,
      seats: 1,
      amountKobo: 120_000,
      status: 'CLAIMED',
      approvedAt: null,
      createdAt: '2026-12-15T09:00:00Z',
    },
  ];

  // December cash = 120_000 + 250_000 = 370_000 (CLAIMED excluded)
  // December recognized = 120_000 (monthly) + 50_000 (1/5 of Dec semester) + 132_000 (1/5 of Nov group) = 302_000
  const dec = computeRecognizedRevenue(payments, '2026-12');
  assert.equal(dec.grossCashKobo, 370_000);
  assert.equal(dec.grossCashCount, 2);
  assert.equal(dec.recognizedRevenueKobo, 302_000);
  assert.equal(dec.deferredCarryoverKobo, 200_000);
  assert.equal(dec.activeAmortizedCount, 1);

  // Sum of all 5 months for p-3 must equal 660_001 exact
  const novToMar = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03'].reduce(
    (sum, m) => sum + computeRecognizedRevenue([payments[2]], m).recognizedRevenueKobo,
    0
  );
  assert.equal(novToMar, 660_001);
});

test('rewards pool calculator floors net profit at 0 and splits prize pool with exact kobo sum', () => {
  const loss = computePoolBreakdown({
    recognizedRevenueKobo: 500_000,
    monthlyCostsKobo: 800_000,
    slicePercent: 20,
    winnerCount: 3,
  });
  assert.equal(loss.netProfitKobo, 0);
  assert.equal(loss.safePoolKobo, 0);
  assert.deepEqual(
    loss.splits.map((s) => s.amountKobo),
    [0, 0, 0]
  );

  const profit = computePoolBreakdown({
    recognizedRevenueKobo: 1_500_000,
    monthlyCostsKobo: 500_000,
    slicePercent: 17,
    winnerCount: 3,
  });
  assert.equal(profit.netProfitKobo, 1_000_000);
  assert.equal(profit.safePoolKobo, 170_000);
  assert.equal(
    profit.splits.reduce((s, item) => s + item.amountKobo, 0),
    170_000
  );
  assert.deepEqual(
    profit.splits.map((s) => s.percent),
    [50, 30, 20]
  );

  const oddPool = computePoolBreakdown({
    recognizedRevenueKobo: 1_000_007,
    monthlyCostsKobo: 0,
    slicePercent: 15,
    winnerCount: 5,
  });
  assert.equal(
    oddPool.splits.reduce((s, item) => s + item.amountKobo, 0),
    oddPool.safePoolKobo
  );
});

test('rewards contributor score caps raw post spam and sanitizers bound untrusted JSON', () => {
  const score = computeContributorScore({
    verifiedReferrals: 2,
    signupReferrals: 1,
    distinctUpvotes: 4,
    distinctReplies: 2,
    helpfulPosts: 100, // capped at 15
  });
  assert.equal(score.score, 50 + 5 + 8 + 6 + 15);

  const cfg = sanitizeRewardsConfig('2026-12', {
    monthlyCostsKobo: -500,
    slicePercent: 95,
    winnerCount: 99,
    isPublished: true,
    note: '  Top 3 paid Week 1  ',
  });
  assert.equal(cfg.monthlyCostsKobo, 0);
  assert.equal(cfg.slicePercent, 50);
  assert.equal(cfg.winnerCount, 10);
  assert.equal(cfg.isPublished, true);
  assert.equal(cfg.note, 'Top 3 paid Week 1');

  const ledger = sanitizePayoutLedger({
    entries: [
      { id: 'pay-1', userId: 'u-1', nickname: 'KFX', amountKobo: 50_000, status: 'PAID' },
      { bad: true },
    ],
  });
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].status, 'PAID');
});
