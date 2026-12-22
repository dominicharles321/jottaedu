export const XP_REWARDS = {
  QUIZ_CORRECT: 15,
  QUIZ_COMPLETE_BONUS: 25,
  TOPIC_COMPLETE: 30,
  BLITZ_CORRECT: 20,
  BLITZ_PARTICIPATION: 5,
  REFERRAL_BONUS_POINTS: 100,
  REFERRAL_BONUS_DAYS: 7,
} as const;

/**
 * Computes the previous YYYY-MM-DD day key using UTC calendar math (safe for JottaDayKey).
 */
export function previousDayKey(dayKey: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function computeStreakUpdate(params: {
  lastActiveDayKey: string | null | undefined;
  currentStreakDays: number;
  todayDayKey: string;
}): { streakDays: number; lastActiveDayKey: string; changed: boolean } {
  const { lastActiveDayKey, currentStreakDays, todayDayKey } = params;
  const safeStreak = Math.max(0, Math.floor(currentStreakDays || 0));

  if (lastActiveDayKey === todayDayKey) {
    return {
      streakDays: Math.max(1, safeStreak),
      lastActiveDayKey: todayDayKey,
      changed: safeStreak < 1,
    };
  }

  const yesterday = previousDayKey(todayDayKey);
  if (yesterday && lastActiveDayKey === yesterday) {
    return {
      streakDays: Math.max(1, safeStreak + 1),
      lastActiveDayKey: todayDayKey,
      changed: true,
    };
  }

  return {
    streakDays: 1,
    lastActiveDayKey: todayDayKey,
    changed: true,
  };
}

export function computeShieldDelta(currentShield: number, delta: number): number {
  const safeCurrent = Number.isFinite(currentShield) ? Math.floor(currentShield) : 20;
  return Math.max(0, Math.min(100, safeCurrent + Math.floor(delta)));
}

export function computeQuizAward(params: {
  previousBestScore: number;
  newScore: number;
  totalItems: number;
  alreadyRewardedTopicsCount?: number;
}): {
  pointsToAward: number;
  shieldDelta: number;
  nextBestScore: number;
} {
  const total = Math.max(1, Math.floor(params.totalItems));
  const clampedNew = Math.max(0, Math.min(total, Math.floor(params.newScore)));
  const clampedPrev = Math.max(0, Math.min(total, Math.floor(params.previousBestScore)));
  const improvedCorrect = Math.max(0, clampedNew - clampedPrev);
  const firstCompletionBonus = clampedPrev === 0 && clampedNew > 0 ? XP_REWARDS.QUIZ_COMPLETE_BONUS : 0;

  return {
    pointsToAward: improvedCorrect * XP_REWARDS.QUIZ_CORRECT + firstCompletionBonus,
    shieldDelta: improvedCorrect > 0 ? Math.min(6, improvedCorrect * 2) : 0,
    nextBestScore: Math.max(clampedPrev, clampedNew),
  };
}
