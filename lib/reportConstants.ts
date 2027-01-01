export const REPORT_TARGET_TYPES = [
  'YARD_MESSAGE',
  'CHAT_MESSAGE',
  'USER',
  'CAMPUS_UPDATE',
] as const;

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export type ModerationReportStatusValue = 'OPEN' | 'REVIEWED' | 'DISMISSED';

export const ADMIN_REPORT_ACTIONS = [
  'DISMISS',
  'RESOLVE',
  'HIDE_CONTENT',
  'RESTORE_CONTENT',
  'REVOKE_BADGE',
] as const;

export type AdminReportAction = (typeof ADMIN_REPORT_ACTIONS)[number];

export const REPORT_REASONS = [
  { id: 'wrong_info', label: 'Wrong info / inaccurate' },
  { id: 'fake_rumor', label: 'Fake news or rumor' },
  { id: 'impersonation', label: 'Impersonating Course Rep' },
  { id: 'spam_scam', label: 'Spam or scam' },
  { id: 'harassment', label: 'Harassment or abuse' },
] as const;

export interface ReportTargetInput {
  targetType: ReportTargetType;
  targetId: string;
  label: string;
  preview?: string;
}
