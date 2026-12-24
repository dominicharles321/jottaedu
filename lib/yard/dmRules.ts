export const MONTHLY_SAME_SCHOOL_DM_LIMIT = 20;
export const MONTHLY_INTER_SCHOOL_DM_LIMIT = 10;

export type DmScope = 'same_department' | 'same_school' | 'inter_school';

export type DmRequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface DmStateRecord {
  status: DmRequestStatus;
  requestedById: string;
  recipientId: string;
  updatedAt: string;
}

export interface DmQuotaRecord {
  sameSchoolTargetIds: string[];
  interSchoolTargetIds: string[];
}

export interface DmQuotaCheckResult {
  allowed: boolean;
  scope: DmScope;
  used: number;
  limit: number | null;
  remaining: number | null;
  reason?: string;
}

export interface DmSendCheckResult {
  allowed: boolean;
  reason?: string;
}

export function currentMonthKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function normalizeDept(department: string | null | undefined): string {
  return (department ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function classifyDmScope(
  viewer: { schoolId: string; department?: string | null },
  target: { schoolId: string; department?: string | null }
): DmScope {
  if (viewer.schoolId !== target.schoolId) {
    return 'inter_school';
  }
  const viewerDept = normalizeDept(viewer.department);
  const targetDept = normalizeDept(target.department);
  if (viewerDept && targetDept && viewerDept === targetDept) {
    return 'same_department';
  }
  return 'same_school';
}

export function checkMonthlyDmQuota(
  scope: DmScope,
  quota: DmQuotaRecord,
  targetUserId: string
): DmQuotaCheckResult {
  if (scope === 'same_department') {
    return {
      allowed: true,
      scope,
      used: 0,
      limit: null,
      remaining: null,
    };
  }

  if (scope === 'same_school') {
    const alreadyCounted = quota.sameSchoolTargetIds.includes(targetUserId);
    const used = quota.sameSchoolTargetIds.length;
    const remaining = Math.max(0, MONTHLY_SAME_SCHOOL_DM_LIMIT - used);
    if (alreadyCounted || used < MONTHLY_SAME_SCHOOL_DM_LIMIT) {
      return {
        allowed: true,
        scope,
        used,
        limit: MONTHLY_SAME_SCHOOL_DM_LIMIT,
        remaining,
      };
    }
    return {
      allowed: false,
      scope,
      used,
      limit: MONTHLY_SAME_SCHOOL_DM_LIMIT,
      remaining: 0,
      reason: `You've used all ${MONTHLY_SAME_SCHOOL_DM_LIMIT} new school DMs this month. You can still message anyone in your department anytime.`,
    };
  }

  const alreadyCounted = quota.interSchoolTargetIds.includes(targetUserId);
  const used = quota.interSchoolTargetIds.length;
  const remaining = Math.max(0, MONTHLY_INTER_SCHOOL_DM_LIMIT - used);
  if (alreadyCounted || used < MONTHLY_INTER_SCHOOL_DM_LIMIT) {
    return {
      allowed: true,
      scope,
      used,
      limit: MONTHLY_INTER_SCHOOL_DM_LIMIT,
      remaining,
    };
  }
  return {
    allowed: false,
    scope,
    used,
    limit: MONTHLY_INTER_SCHOOL_DM_LIMIT,
    remaining: 0,
    reason: `You've used all ${MONTHLY_INTER_SCHOOL_DM_LIMIT} new inter-school DMs this month. Try again next month.`,
  };
}

export function summarizeDmQuota(quota: DmQuotaRecord) {
  const sameSchoolUsed = quota.sameSchoolTargetIds.length;
  const interSchoolUsed = quota.interSchoolTargetIds.length;
  return {
    sameSchoolUsed,
    sameSchoolLimit: MONTHLY_SAME_SCHOOL_DM_LIMIT,
    sameSchoolRemaining: Math.max(0, MONTHLY_SAME_SCHOOL_DM_LIMIT - sameSchoolUsed),
    interSchoolUsed,
    interSchoolLimit: MONTHLY_INTER_SCHOOL_DM_LIMIT,
    interSchoolRemaining: Math.max(0, MONTHLY_INTER_SCHOOL_DM_LIMIT - interSchoolUsed),
  };
}

export function recordTargetInQuota(
  scope: DmScope,
  quota: DmQuotaRecord,
  targetUserId: string
): DmQuotaRecord {
  if (scope === 'same_department') return quota;
  if (scope === 'same_school') {
    if (quota.sameSchoolTargetIds.includes(targetUserId)) return quota;
    return {
      ...quota,
      sameSchoolTargetIds: [...quota.sameSchoolTargetIds, targetUserId],
    };
  }
  if (quota.interSchoolTargetIds.includes(targetUserId)) return quota;
  return {
    ...quota,
    interSchoolTargetIds: [...quota.interSchoolTargetIds, targetUserId],
  };
}

export function canSendInDmState(params: {
  state: DmStateRecord | null;
  senderId: string;
  senderMessageCount: number;
  kind?: 'text' | 'image' | 'voice';
}): DmSendCheckResult {
  const { state, senderId, senderMessageCount, kind = 'text' } = params;
  // Legacy DMs without an explicit state record remain open
  if (!state || state.status === 'ACCEPTED') {
    return { allowed: true };
  }

  if (state.status === 'REJECTED') {
    return {
      allowed: false,
      reason: 'This message request was declined.',
    };
  }

  // PENDING state
  if (senderId === state.recipientId) {
    return {
      allowed: false,
      reason: 'Accept this message request before replying.',
    };
  }

  if (kind !== 'text') {
    return {
      allowed: false,
      reason: 'Wait until your request is accepted before sending photos or voice notes.',
    };
  }

  if (senderMessageCount >= 1) {
    return {
      allowed: false,
      reason: 'Request sent — wait for this student to accept before sending another message.',
    };
  }

  return { allowed: true };
}

export function sortPeopleByProximity<
  T extends { schoolId: string; department?: string | null; nickname: string }
>(
  people: T[],
  viewer: { schoolId: string; department?: string | null }
): Array<T & { dmScope: DmScope }> {
  const rank: Record<DmScope, number> = {
    same_department: 0,
    same_school: 1,
    inter_school: 2,
  };
  return people
    .map((person) => ({
      ...person,
      dmScope: classifyDmScope(viewer, person),
    }))
    .sort((a, b) => {
      const diff = rank[a.dmScope] - rank[b.dmScope];
      if (diff !== 0) return diff;
      return a.nickname.localeCompare(b.nickname);
    });
}
