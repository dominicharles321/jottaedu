export const PAYMENT_PROOF_PREFIX = 'payment_proof:';
export const PAYMENT_RECEIPT_PREFIX = 'payment_receipt:';
export const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;
export const ALLOWED_RECEIPT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface StoredPaymentProof {
  sessionId: string | null;
  receiptMediaId: string | null;
  submittedAt: string;
}

export function sanitizeReceiptSessionId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 100);
}

export function parseStoredPaymentProof(value: unknown): StoredPaymentProof | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  const sessionId = sanitizeReceiptSessionId(rec.sessionId);
  const receiptMediaId =
    typeof rec.receiptMediaId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(rec.receiptMediaId)
      ? rec.receiptMediaId
      : null;
  if (!sessionId && !receiptMediaId) return null;
  return {
    sessionId,
    receiptMediaId,
    submittedAt: typeof rec.submittedAt === 'string' ? rec.submittedAt : '',
  };
}
