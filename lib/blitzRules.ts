import { BLITZ_POINTS_PER_CORRECT } from '@/lib/blitzConstants';

export interface BlitzEligibilityInput {
  userId: string | null;
  hasProfile: boolean;
  alreadyPlayedInDb: boolean;
  isCorrect: boolean;
}

export interface BlitzEligibilityResult {
  canAwardSchoolPoints: boolean;
  canRecordUserAttempt: boolean;
  schoolPointsDelta: number;
  requiresSignInForPoints: boolean;
}

/**
 * Pure anti-farming rules for Fact or Cap:
 * - Anonymous or unauthenticated visitors never modify School.points.
 * - Authenticated users only award School.points once per (userId, cardId, dayKey)
 *   verified atomically against BlitzAttempt in the database.
 */
export function evaluateBlitzEligibility(input: BlitzEligibilityInput): BlitzEligibilityResult {
  if (!input.userId) {
    return {
      canAwardSchoolPoints: false,
      canRecordUserAttempt: false,
      schoolPointsDelta: 0,
      requiresSignInForPoints: true,
    };
  }

  if (input.alreadyPlayedInDb) {
    return {
      canAwardSchoolPoints: false,
      canRecordUserAttempt: false,
      schoolPointsDelta: 0,
      requiresSignInForPoints: false,
    };
  }

  const canAwardSchoolPoints = input.isCorrect && input.hasProfile;
  return {
    canAwardSchoolPoints,
    canRecordUserAttempt: true,
    schoolPointsDelta: canAwardSchoolPoints ? BLITZ_POINTS_PER_CORRECT : 0,
    requiresSignInForPoints: false,
  };
}
