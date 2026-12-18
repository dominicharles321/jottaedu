import { randomBytes } from 'node:crypto';
import { db } from '@/lib/db';

export type PassPlan = 'SEMESTER' | 'MONTHLY' | 'STUDY_GROUP';

export const PLAN_METADATA = {
  SEMESTER: {
    days: 150,
    foundingPriceKobo: 250_000,
    standardPriceKobo: 300_000,
    seats: 1,
  },
  MONTHLY: {
    days: 30,
    priceKobo: 120_000,
    seats: 1,
  },
  STUDY_GROUP: {
    days: 150,
    pricePerSeatKobo: 220_000,
    minimumSeats: 3,
    maximumSeats: 8,
  },
} as const;

const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface BankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  configured: boolean;
}

function settingString(value: unknown, key: string): string {
  if (!value || typeof value !== 'object' || !(key in value)) return '';
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' ? field.trim() : '';
}

export async function getBankDetails(): Promise<BankDetails> {
  const setting = await db.systemSetting.findUnique({
    where: { key: 'bank_details' },
    select: { value: true },
  });
  const value: unknown = setting?.value;
  const bankName = settingString(value, 'bankName') || process.env.BANK_NAME?.trim() || '';
  const accountNumber =
    settingString(value, 'accountNumber') || process.env.BANK_ACCOUNT_NUMBER?.trim() || '';
  const accountName =
    settingString(value, 'accountName') || process.env.BANK_ACCOUNT_NAME?.trim() || '';

  return {
    bankName,
    accountNumber,
    accountName,
    configured: Boolean(bankName && accountNumber && accountName),
  };
}

export function generatePaymentReference(): string {
  const bytes = randomBytes(6);
  let suffix = '';
  bytes.forEach((byte) => {
    suffix += REFERENCE_ALPHABET[byte & 31];
  });
  return `T${suffix}`;
}
