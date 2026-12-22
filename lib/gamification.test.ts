import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeQuizAward,
  computeShieldDelta,
  computeStreakUpdate,
  previousDayKey,
} from './gamification';

test('previousDayKey computes yesterday across month and year boundaries', () => {
  assert.equal(previousDayKey('2026-03-01'), '2026-02-28');
  assert.equal(previousDayKey('2026-01-01'), '2025-12-31');
  assert.equal(previousDayKey('bad'), null);
});

test('computeStreakUpdate increments only on consecutive day, preserves same day, resets gaps', () => {
  assert.deepEqual(
    computeStreakUpdate({
      lastActiveDayKey: '2026-12-21',
      currentStreakDays: 4,
      todayDayKey: '2026-12-22',
    }),
    { streakDays: 5, lastActiveDayKey: '2026-12-22', changed: true }
  );

  assert.deepEqual(
    computeStreakUpdate({
      lastActiveDayKey: '2026-12-22',
      currentStreakDays: 5,
      todayDayKey: '2026-12-22',
    }),
    { streakDays: 5, lastActiveDayKey: '2026-12-22', changed: false }
  );

  assert.deepEqual(
    computeStreakUpdate({
      lastActiveDayKey: '2026-12-18',
      currentStreakDays: 9,
      todayDayKey: '2026-12-22',
    }),
    { streakDays: 1, lastActiveDayKey: '2026-12-22', changed: true }
  );
});

test('computeShieldDelta clamps between 0 and 100', () => {
  assert.equal(computeShieldDelta(98, 5), 100);
  assert.equal(computeShieldDelta(2, -10), 0);
  assert.equal(computeShieldDelta(20, 6), 26);
});

test('computeQuizAward prevents infinite replay farming while rewarding improvement', () => {
  const first = computeQuizAward({ previousBestScore: 0, newScore: 3, totalItems: 5 });
  assert.equal(first.pointsToAward, 70); // 3*15 + 25 bonus
  assert.equal(first.shieldDelta, 6);
  assert.equal(first.nextBestScore, 3);

  const replaySame = computeQuizAward({ previousBestScore: 3, newScore: 3, totalItems: 5 });
  assert.equal(replaySame.pointsToAward, 0);
  assert.equal(replaySame.shieldDelta, 0);

  const improved = computeQuizAward({ previousBestScore: 3, newScore: 5, totalItems: 5 });
  assert.equal(improved.pointsToAward, 30); // 2*15
  assert.equal(improved.shieldDelta, 4);
  assert.equal(improved.nextBestScore, 5);
});
