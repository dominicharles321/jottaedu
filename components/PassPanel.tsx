'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { signIn } from 'next-auth/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Copy,
  LoaderCircle,
  Ticket,
  Users,
} from 'lucide-react';
import { DeviceLockCard } from '@/components/DeviceLockCard';

type Plan = 'SEMESTER' | 'MONTHLY' | 'STUDY_GROUP';
type PaymentStatus = 'PENDING' | 'AWAITING' | 'CLAIMED' | 'PAID' | 'REJECTED';

interface Payment {
  id: string;
  reference: string;
  plan: Plan;
  seats: number;
  amountKobo: number;
  status: PaymentStatus;
  senderName: string | null;
  proofExpiresAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

interface BankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  configured: boolean;
}

interface AccessCode {
  code: string;
  used: boolean;
  usedAt: string | null;
  days: number;
}

interface CheckoutData {
  payment: Payment | null;
  accessCodes: AccessCode[];
  bankDetails: BankDetails;
  foundingSeatsLeft: number;
}

interface PassPanelProps {
  isDarkMode: boolean;
  isSignedIn: boolean;
  foundingSeatsLeft: number;
  passStatus: {
    hasActivePass: boolean;
    plan: Plan | null;
    until: string | null;
    deviceLocked: boolean;
    movesUsed: number | null;
    movesRemaining: number | null;
  } | null;
  refreshKey: number;
  onRefresh: () => void;
}

const PLAN_CHOICES: Array<{ id: Plan; title: string; description: string }> = [
  {
    id: 'SEMESTER',
    title: 'Semester Pass',
    description: '150 days of full campus access',
  },
  {
    id: 'MONTHLY',
    title: 'Monthly Pass',
    description: '30 days for focused study and assignments',
  },
  {
    id: 'STUDY_GROUP',
    title: 'Study Group',
    description: '150 days per person, for 3–8 friends',
  },
];

function formatNaira(amountKobo: number): string {
  return `₦${(amountKobo / 100).toLocaleString('en-NG')}`;
}

function formatDate(value: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(date);
}

function planLabel(plan: Plan | null): string {
  if (plan === 'MONTHLY') return 'Monthly Pass';
  if (plan === 'STUDY_GROUP') return 'Study Group Pass';
  if (plan === 'SEMESTER') return 'Semester Pass';
  return 'Pass';
}

export function PassPanel({
  isDarkMode,
  isSignedIn,
  foundingSeatsLeft,
  passStatus,
  refreshKey,
  onRefresh,
}: PassPanelProps) {
  const [selectedPlan, setSelectedPlan] = useState<Plan>('SEMESTER');
  const [seats, setSeats] = useState(3);
  const [senderName, setSenderName] = useState('');
  const [checkout, setCheckout] = useState<CheckoutData | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const [redeemMessage, setRedeemMessage] = useState('');

  const palette = useMemo(
    () =>
      isDarkMode
        ? {
            surface: 'border-[#232733] bg-[#11131A]',
            control: 'border-[#232733] bg-[#1A1D26]',
            primary: 'text-[#F8FAFC]',
            secondary: 'text-[#94A3B8]',
            muted: 'text-[#94A3B8]',
            accent: 'text-[#4ADE80]',
            button: 'bg-[#4ADE80] text-[#052E16]',
            selected: 'border-[#4ADE80] bg-[#142A1C]',
            input: 'border-[#232733] bg-[#1A1D26] text-[#F8FAFC] placeholder:text-[#94A3B8]',
          }
        : {
            surface: 'border-[#E2E5EC] bg-white',
            control: 'border-[#E2E5EC] bg-[#EBEDF2]',
            primary: 'text-[#0F172A]',
            secondary: 'text-[#64748B]',
            muted: 'text-[#64748B]',
            accent: 'text-[#059669]',
            button: 'bg-[#059669] text-white',
            selected: 'border-[#059669] bg-[#ECFDF5]',
            input: 'border-[#E2E5EC] bg-white text-[#0F172A] placeholder:text-[#64748B]',
          },
    [isDarkMode]
  );

  const loadCheckout = useCallback(async () => {
    if (!isSignedIn) {
      setCheckout(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/payments/checkout', { cache: 'no-store' });
      const result = (await response.json()) as CheckoutData & { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not load checkout details.');
      setCheckout(result);
      if (result.payment) {
        setSelectedPlan(result.payment.plan);
        setSeats(result.payment.seats >= 3 && result.payment.seats <= 8 ? result.payment.seats : 3);
        setSenderName(result.payment.senderName ?? '');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load checkout details.');
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    void loadCheckout();
  }, [loadCheckout, refreshKey]);

  const currentPayment = checkout?.payment ?? null;
  const matchesSelection =
    currentPayment?.plan === selectedPlan &&
    currentPayment.seats === (selectedPlan === 'STUDY_GROUP' ? seats : 1);
  const paymentExpired =
    Boolean(currentPayment?.proofExpiresAt) &&
    Date.parse(currentPayment?.proofExpiresAt ?? '') <= Date.now();
  const showTransferDetails =
    Boolean(matchesSelection) && currentPayment?.status === 'AWAITING' && !paymentExpired;

  const priceKobo =
    selectedPlan === 'SEMESTER'
      ? (checkout?.foundingSeatsLeft ?? foundingSeatsLeft) > 0
        ? 250_000
        : 300_000
      : selectedPlan === 'MONTHLY'
        ? 120_000
        : 220_000 * seats;

  const createCheckout = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSignedIn) {
      await signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` });
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: selectedPlan,
          seats: selectedPlan === 'STUDY_GROUP' ? seats : 1,
          senderName,
        }),
      });
      const result = (await response.json()) as {
        payment?: Payment;
        bankDetails?: BankDetails;
        foundingSeatsLeft?: number;
        error?: string;
      };
      if (!response.ok || !result.payment || !result.bankDetails) {
        throw new Error(result.error ?? 'Could not generate transfer details.');
      }
      setCheckout((previous) => ({
        payment: result.payment!,
        accessCodes: previous?.accessCodes ?? [],
        bankDetails: result.bankDetails!,
        foundingSeatsLeft: result.foundingSeatsLeft ?? foundingSeatsLeft,
      }));
      setSelectedPlan(result.payment.plan);
      setSeats(result.payment.seats >= 3 ? result.payment.seats : 3);
      setSenderName(result.payment.senderName ?? senderName);
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate transfer details.');
    } finally {
      setSubmitting(false);
    }
  };

  const claimPayment = async () => {
    if (!currentPayment) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/payments/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: currentPayment.reference }),
      });
      const result = (await response.json()) as { payment?: Payment; error?: string };
      if (!response.ok || !result.payment) {
        throw new Error(result.error ?? 'Could not submit payment for review.');
      }
      setCheckout((previous) => (previous ? { ...previous, payment: result.payment! } : previous));
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit payment for review.');
      if (cause instanceof Error && cause.message.toLowerCase().includes('expired')) {
        await loadCheckout();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const checkPaymentStatus = async () => {
    await loadCheckout();
    onRefresh();
  };

  const copyValue = async (label: string, value: string) => {
    setError('');
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setError(`Could not copy ${label.toLowerCase()}. Copy it manually instead.`);
    }
  };

  const redeemAccessCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSignedIn) {
      await signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` });
      return;
    }
    setRedeeming(true);
    setError('');
    setRedeemMessage('');
    try {
      const response = await fetch('/api/pass/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: redeemCode }),
      });
      const result = (await response.json()) as {
        success?: boolean;
        until?: string;
        plan?: Plan;
        error?: string;
      };
      if (!response.ok || !result.success) {
        throw new Error(result.error ?? 'Could not redeem this access code.');
      }
      setRedeemCode('');
      setRedeemMessage(`Code redeemed. Your ${planLabel(result.plan ?? null)} is active until ${formatDate(result.until ?? null)}.`);
      await loadCheckout();
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not redeem this access code.');
    } finally {
      setRedeeming(false);
    }
  };

  const details = checkout?.bankDetails;
  const displayedSeatsLeft = checkout?.foundingSeatsLeft ?? foundingSeatsLeft;
  const expiresAt = currentPayment?.proofExpiresAt
    ? new Date(currentPayment.proofExpiresAt).getTime()
    : 0;
  const hoursRemaining =
    expiresAt > Date.now() ? Math.max(1, Math.ceil((expiresAt - Date.now()) / 3_600_000)) : 0;

  return (
    <div className={`space-y-4 ${palette.primary}`}>
      {passStatus?.deviceLocked && (
        <DeviceLockCard
          isDarkMode={isDarkMode}
          movesUsed={passStatus.movesUsed ?? 0}
          movesRemaining={passStatus.movesRemaining ?? 0}
          onMoved={onRefresh}
        />
      )}

      {passStatus?.hasActivePass && (
        <section className={`rounded-2xl border p-4 ${palette.surface}`}>
          <div className="flex items-start gap-3">
            <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${palette.accent}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${palette.selected} ${palette.accent}`}>
                Active Pass
              </span>
              <h2 className="mt-2 font-heading text-lg font-bold">{planLabel(passStatus.plan)}</h2>
              <p className={`mt-1 text-sm ${palette.secondary}`}>
                Access through {formatDate(passStatus.until)}
              </p>
            </div>
          </div>
        </section>
      )}

      <section className={`overflow-hidden rounded-2xl border ${palette.surface}`}>
        <div className={`border-b p-4 ${isDarkMode ? 'border-[#22252C]' : 'border-[#E2E5EC]'}`}>
          <p className={`text-xs font-bold uppercase tracking-[0.14em] ${palette.accent}`}>
            Founding Offer · {displayedSeatsLeft} of 100 seats left
          </p>
          <h1 className="mt-1 font-heading text-xl font-extrabold">Get Full Campus Access</h1>
          <p className={`mt-1 text-sm ${palette.secondary}`}>
            Unlock courses, reader tools, and full Campus Yard access with a secure bank transfer.
          </p>
        </div>

        <div className="space-y-3 p-4">
          {PLAN_CHOICES.map((choice) => {
            const selected = choice.id === selectedPlan;
            const displayedPrice =
              choice.id === 'SEMESTER'
                ? displayedSeatsLeft > 0
                  ? '₦2,500'
                  : '₦3,000'
                : choice.id === 'MONTHLY'
                  ? '₦1,200'
                  : '₦2,200 / seat';
            return (
              <div
                key={choice.id}
                className={`w-full rounded-xl border p-3 transition-colors ${
                  selected ? palette.selected : `${palette.surface} ${palette.secondary}`
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedPlan(choice.id)}
                  aria-pressed={selected}
                  className="w-full text-left"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span>
                      <span className={`block font-heading text-sm font-bold ${selected ? palette.primary : ''}`}>
                        {choice.title}
                        {choice.id === 'SEMESTER' && ' (150 Days)'}
                        {choice.id === 'MONTHLY' && ' (30 Days)'}
                      </span>
                      <span className={`mt-1 block text-xs ${palette.secondary}`}>{choice.description}</span>
                    </span>
                    <span className={`shrink-0 text-sm font-extrabold tabular-nums ${palette.accent}`}>
                      {displayedPrice}
                      {choice.id === 'SEMESTER' && displayedSeatsLeft > 0 && (
                        <span className={`ml-1 block text-[10px] font-medium line-through ${palette.secondary}`}>
                          ₦3,000 standard
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                {choice.id === 'STUDY_GROUP' && selected && (
                  <label className={`mt-3 flex items-center justify-between gap-3 text-xs ${palette.secondary}`}>
                    <span className="flex items-center gap-1.5">
                      <Users className="h-4 w-4" aria-hidden="true" />
                      Number of seats
                    </span>
                    <select
                      value={seats}
                      onChange={(event) => setSeats(Number(event.target.value))}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold ${palette.input}`}
                    >
                      {Array.from({ length: 6 }, (_, index) => index + 3).map((count) => (
                        <option key={count} value={count}>{count} seats</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            );
          })}

          <div className={`flex items-center justify-between rounded-xl px-3.5 py-3 ${palette.control}`}>
            <span className={`text-sm font-semibold ${palette.secondary}`}>Total transfer amount</span>
            <span className={`font-heading text-lg font-extrabold tabular-nums ${palette.accent}`}>
              {formatNaira(priceKobo)}
            </span>
          </div>

          {showTransferDetails && currentPayment && details?.configured ? (
            <section className={`rounded-xl border p-4 ${palette.surface}`}>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${palette.selected} ${palette.accent}`}>
                  Step 2 · Transfer details
                </span>
              </div>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Bank name</p>
              <p className="font-semibold">{details.bankName}</p>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Account number</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="font-heading text-2xl font-extrabold tracking-wide tabular-nums">{details.accountNumber}</p>
                <button
                  type="button"
                  onClick={() => void copyValue('account number', details.accountNumber)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold ${palette.control}`}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copied === 'account number' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Account name</p>
              <p className="font-semibold">{details.accountName}</p>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Exact amount</p>
              <p className={`font-heading text-xl font-extrabold ${palette.accent}`}>
                {formatNaira(currentPayment.amountKobo)}
              </p>

              <div className={`mt-4 rounded-xl border p-3 ${isDarkMode ? 'border-[#262A33] bg-[#16181D]' : 'border-[#E2E5EC] bg-[#F4F5F8]'}`}>
                <p className={`text-xs ${palette.secondary}`}>Transfer reference</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-heading text-2xl font-extrabold tracking-[0.16em] tabular-nums">
                    {currentPayment.reference}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyValue('reference', currentPayment.reference)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold ${palette.control}`}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied === 'reference' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <p className={`mt-3 text-xs leading-relaxed ${palette.secondary}`}>
                Put only this reference in the transfer narration. Your payment details are held for 24 hours; this reference expires in about {hoursRemaining} {hoursRemaining === 1 ? 'hour' : 'hours'}.
              </p>
              <button
                type="button"
                onClick={() => void claimPayment()}
                disabled={submitting}
                className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-60 ${palette.button}`}
              >
                {submitting && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                I have made this payment
              </button>
            </section>
          ) : showTransferDetails && currentPayment ? (
            <section className={`rounded-xl border p-4 ${palette.surface}`}>
              <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${palette.selected} ${palette.accent}`}>
                Step 2 · Transfer details
              </span>
              <p className="mt-3 text-sm font-semibold">Bank details are not configured</p>
              <p className={`mt-1 text-xs leading-relaxed ${palette.secondary}`}>
                No account details are available yet. Do not send money until bank details are provided.
              </p>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Exact amount</p>
              <p className={`font-heading text-xl font-extrabold ${palette.accent}`}>
                {formatNaira(currentPayment.amountKobo)}
              </p>
              <p className={`mt-3 text-xs ${palette.secondary}`}>Transfer reference</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="font-heading text-xl font-extrabold tracking-[0.16em]">{currentPayment.reference}</p>
                <button
                  type="button"
                  onClick={() => void copyValue('reference', currentPayment.reference)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold ${palette.control}`}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copied === 'reference' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </section>
          ) : currentPayment?.status === 'CLAIMED' ? (
            <section className={`rounded-xl border p-4 ${palette.surface}`}>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${palette.selected} ${palette.accent}`}>
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                Step 3 · Pending verification
              </span>
              <p className="mt-3 text-sm font-semibold">Your transfer is awaiting review.</p>
              <dl className={`mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs ${palette.secondary}`}>
                <dt>Reference</dt><dd className={`font-bold ${palette.primary}`}>{currentPayment.reference}</dd>
                <dt>Sender</dt><dd className={palette.primary}>{currentPayment.senderName ?? 'Not provided'}</dd>
                <dt>Amount</dt><dd className={palette.primary}>{formatNaira(currentPayment.amountKobo)}</dd>
              </dl>
              <button
                type="button"
                onClick={() => void checkPaymentStatus()}
                disabled={loading}
                className={`mt-4 w-full rounded-xl border px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.control}`}
              >
                {loading ? 'Checking…' : 'Check Status'}
              </button>
            </section>
          ) : currentPayment?.status === 'REJECTED' ? (
            <section className={`rounded-xl border p-4 ${palette.surface}`}>
              <p className="font-semibold">Payment not approved</p>
              <p className={`mt-1 text-sm ${palette.secondary}`}>
                {currentPayment.rejectionReason || 'Please review the details and try again.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCheckout((previous) => previous ? { ...previous, payment: null } : previous);
                  setError('');
                }}
                className={`mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-bold ${palette.button}`}
              >
                Try again
              </button>
            </section>
          ) : matchesSelection && currentPayment?.status === 'PAID' ? (
            <section className={`rounded-xl border p-4 ${palette.surface}`}>
              <p className={`flex items-center gap-2 font-semibold ${palette.accent}`}>
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                Payment verified
              </p>
              <p className={`mt-1 text-sm ${palette.secondary}`}>Your access is active through {formatDate(passStatus?.until ?? null)}.</p>
            </section>
          ) : (
            <form onSubmit={createCheckout} className={`space-y-3 rounded-xl border p-4 ${palette.surface}`}>
              <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${palette.selected} ${palette.accent}`}>
                Step 1 · Your transfer details
              </span>
              {paymentExpired && matchesSelection && (
                <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${palette.control} ${palette.secondary}`}>
                  <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${palette.accent}`} aria-hidden="true" />
                  This transfer reference expired. Generate new transfer details to continue.
                </p>
              )}
              {isSignedIn ? (
                <>
                  <label className={`block text-xs font-semibold ${palette.secondary}`}>
                    Bank Account Sender Name
                    <input
                      required
                      minLength={3}
                      maxLength={80}
                      value={senderName}
                      onChange={(event) => setSenderName(event.target.value)}
                      placeholder="Name shown on your bank transfer"
                      className={`mt-1.5 w-full rounded-xl border px-3.5 py-3 text-sm outline-none focus:border-current ${palette.input}`}
                    />
                  </label>
                  {checkout && !details?.configured && (
                    <p className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${palette.control} ${palette.secondary}`}>
                      Bank transfer details are not configured yet. Do not send money until account details are available.
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={submitting || senderName.trim().length < 3}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-60 ${palette.button}`}
                  >
                    {submitting && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Generate Transfer Details
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` })}
                  className={`w-full rounded-xl px-4 py-3 text-sm font-bold ${palette.button}`}
                >
                  Continue with Google
                </button>
              )}
            </form>
          )}
        </div>
      </section>

      {checkout?.accessCodes.length ? (
        <section className={`rounded-2xl border p-4 ${palette.surface}`}>
          <h2 className="font-heading text-base font-bold">Study Group share codes</h2>
          <p className={`mt-1 text-xs ${palette.secondary}`}>Copy a code and share it with a group member.</p>
          <div className="mt-3 space-y-2">
            {checkout.accessCodes.map((accessCode) => (
              <div key={accessCode.code} className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ${palette.control}`}>
                <div>
                  <p className="font-mono text-sm font-bold tracking-wider">{accessCode.code}</p>
                  <p className={`text-[11px] ${palette.secondary}`}>
                    {accessCode.days} days · {accessCode.used ? 'Redeemed' : 'Unused'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyValue(accessCode.code, accessCode.code)}
                  aria-label={`Copy access code ${accessCode.code}`}
                  className={`rounded-lg p-2 disabled:opacity-40 ${palette.accent}`}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{copied === accessCode.code ? 'Copied' : 'Copy code'}</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <h2 className="flex items-center gap-2 font-heading text-base font-bold">
          <Ticket className={`h-4 w-4 ${palette.accent}`} aria-hidden="true" />
          Have a Group or Access Code?
        </h2>
        <p className={`mt-1 text-xs ${palette.secondary}`}>
          Redeem a code to activate or extend your pass.
        </p>
        {isSignedIn ? (
          <form onSubmit={redeemAccessCode} className="mt-3 flex gap-2">
            <input
              value={redeemCode}
              onChange={(event) => setRedeemCode(event.target.value.toUpperCase())}
              maxLength={100}
              placeholder="Enter access code"
              aria-label="Access code"
              className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm uppercase outline-none focus:border-current ${palette.input}`}
            />
            <button
              type="submit"
              disabled={redeeming || !redeemCode.trim()}
              className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.button}`}
            >
              {redeeming ? 'Redeeming…' : 'Redeem'}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => void signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` })}
            className={`mt-3 w-full rounded-xl px-4 py-3 text-sm font-bold ${palette.button}`}
          >
            Continue with Google
          </button>
        )}
        {redeemMessage && <p className={`mt-2 text-xs ${palette.accent}`} role="status">{redeemMessage}</p>}
      </section>

      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      {!isSignedIn && (
        <p className={`text-center text-xs ${palette.muted}`}>
          Sign in with Google to generate a reference or redeem a code.
        </p>
      )}
      {loading && !checkout && (
        <p className={`flex items-center justify-center gap-2 text-xs ${palette.secondary}`}>
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your checkout…
        </p>
      )}
    </div>
  );
}
