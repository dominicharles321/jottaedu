import { hasDisallowedLinkOrPhone } from '@/lib/security';

export const AUTO_HIDE_REPORT_THRESHOLD = 3;

const SCAM_OR_SPAM_PATTERNS: RegExp[] = [
  /\b(?:dm\s+for\s+(?:leaked|runs|expo|upgrades?|result\s+change|hack))\b/i,
  /\b(?:pay\s+to\s+upgrade|score\s+upgrade|jamb\s+runs|waec\s+runs|buy\s+exam\s+questions)\b/i,
  /\b(?:crypto\s+doubler|investment\s+flip|cash\s+flip|send\s+\d+\s+get\s+\d+)\b/i,
  /\b(?:whatsapp\s+me\s+on|call\s+me\s+on|telegram\s+me)\b/i,
];

const SEVERE_ABUSE_PATTERNS: RegExp[] = [
  /\b(?:kill\s+yourself|kys\b|commit\s+suicide)\b/i,
];

export interface ModerationCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkTextModeration(text: string): ModerationCheckResult {
  const clean = text.trim();
  if (!clean) return { allowed: true };

  if (hasDisallowedLinkOrPhone(clean)) {
    return {
      allowed: false,
      reason: 'Links and phone numbers are blocked to keep scammers out of The Yard.',
    };
  }

  for (const pattern of SCAM_OR_SPAM_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'This post looks like exam fraud, runs, or spam and cannot be published.',
      };
    }
  }

  for (const pattern of SEVERE_ABUSE_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        allowed: false,
        reason: 'This message violates campus safety rules and cannot be sent.',
      };
    }
  }

  // Excessive repeated-character spam (e.g. "aaaaaaaaaaaaaaa")
  if (/(.)\1{14,}/.test(clean)) {
    return {
      allowed: false,
      reason: 'Please avoid repeated spam characters.',
    };
  }

  return { allowed: true };
}

export function shouldAutoHideByReports(distinctReporterCount: number): boolean {
  return distinctReporterCount >= AUTO_HIDE_REPORT_THRESHOLD;
}
