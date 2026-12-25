'use client';

import { useCallback, useEffect, useState } from 'react';
import { signIn } from 'next-auth/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Copy,
  ImagePlus,
  LoaderCircle,
  Ticket,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { DeviceLockCard } from '@/components/DeviceLockCard';
import { RewardsPanel } from '@/components/RewardsPanel';
import { compressYardImage } from '@/components/yard/imageUtils';

type Plan = 'SEMESTER' | 'MONTHLY' | 'STUDY_GROUP';
type PlanCardId = 'MONTHLY' | 'SEMESTER' | 'FOUNDING' | 'STUDY_GROUP';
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
  isDarkMode?: boolean;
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
  isDarkMode = true,
  isSignedIn,
  foundingSeatsLeft,
  passStatus,
  refreshKey,
  onRefresh,
}: PassPanelProps) {
  const [passView, setPassView] = useState<'pass' | 'rewards'>('pass');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedCard, setSelectedCard] = useState<PlanCardId>('SEMESTER');
  const [seats, setSeats] = useState(3);
  const [senderName, setSenderName] = useState('');
  const [senderBank, setSenderBank] = useState('');
  const [transferRefInput, setTransferRefInput] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [showPromo, setShowPromo] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutData | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [error, setError] = useState('');
  const [redeemMessage, setRedeemMessage] = useState('');

  const selectedPlan: Plan =
    selectedCard === 'FOUNDING' ? 'SEMESTER' : selectedCard;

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
        setSelectedCard(result.payment.plan);
        setSeats(result.payment.seats >= 3 && result.payment.seats <= 8 ? result.payment.seats : 3);
        setSenderName(result.payment.senderName ?? '');
        if (result.payment.status === 'CLAIMED' || result.payment.status === 'PAID') {
          setStep(3);
        } else if (result.payment.status === 'AWAITING') {
          setStep(2);
        }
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
  const displayedSeatsLeft = checkout?.foundingSeatsLeft ?? foundingSeatsLeft;
  const details = checkout?.bankDetails;

  const priceKobo =
    selectedCard === 'FOUNDING'
      ? 250_000
      : selectedCard === 'SEMESTER'
        ? displayedSeatsLeft > 0
          ? 250_000
          : 300_000
        : selectedCard === 'MONTHLY'
          ? 120_000
          : 220_000 * seats;

  const handleContinueToBankTransfer = async () => {
    setError('');
    if (!isSignedIn) {
      await signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` });
      return;
    }
    setStep(2);
  };

  const handleCreateCheckoutAndClaim = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isSignedIn) {
      await signIn('google', { callbackUrl: `${window.location.pathname}?tab=pass` });
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let paymentRef = currentPayment?.reference;
      if (
        !currentPayment ||
        currentPayment.plan !== selectedPlan ||
        currentPayment.status !== 'AWAITING'
      ) {
        const createRes = await fetch('/api/payments/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            plan: selectedPlan,
            seats: selectedPlan === 'STUDY_GROUP' ? seats : 1,
            senderName: `${senderName.trim()}${senderBank.trim() ? ` (${senderBank.trim()})` : ''}`,
          }),
        });
        const createData = (await createRes.json()) as {
          payment?: Payment;
          bankDetails?: BankDetails;
          foundingSeatsLeft?: number;
          error?: string;
        };
        if (!createRes.ok || !createData.payment) {
          throw new Error(createData.error ?? 'Could not record bank transfer request.');
        }
        paymentRef = createData.payment.reference;
        setCheckout((prev) => ({
          payment: createData.payment!,
          accessCodes: prev?.accessCodes ?? [],
          bankDetails: createData.bankDetails ?? prev?.bankDetails ?? {
            bankName: 'Not configured',
            accountNumber: '0000000000',
            accountName: 'Jotta Technologies',
            configured: false,
          },
          foundingSeatsLeft: createData.foundingSeatsLeft ?? displayedSeatsLeft,
        }));
      }

      if (paymentRef) {
        let receiptMediaId: string | undefined;
        if (receiptFile) {
          const compressed = await compressYardImage(receiptFile).catch(() => ({
            file: receiptFile,
          }));
          const form = new FormData();
          form.append('receipt', compressed.file);
          const uploadRes = await fetch('/api/payments/proof', {
            method: 'POST',
            body: form,
          });
          const uploadData = (await uploadRes.json()) as { mediaId?: string; error?: string };
          if (!uploadRes.ok || !uploadData.mediaId) {
            throw new Error(uploadData.error ?? 'Could not upload receipt screenshot.');
          }
          receiptMediaId = uploadData.mediaId;
        }

        const claimRes = await fetch('/api/payments/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference: paymentRef,
            ...(transferRefInput.trim() ? { sessionId: transferRefInput.trim() } : {}),
            ...(receiptMediaId ? { receiptMediaId } : {}),
          }),
        });
        const claimData = (await claimRes.json()) as { payment?: Payment; error?: string };
        if (claimRes.ok && claimData.payment) {
          setCheckout((prev) => (prev ? { ...prev, payment: claimData.payment! } : prev));
        }
        if (receiptPreview) {
          URL.revokeObjectURL(receiptPreview);
        }
        setReceiptFile(null);
        setReceiptPreview(null);
      }

      setStep(3);
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(''), 2000);
    } catch {
      setError(`Could not copy ${label}. Copy manually instead.`);
    }
  };

  const redeemAccessCode = async (event: React.FormEvent) => {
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
      setRedeemMessage(
        `Activated! Your ${planLabel(result.plan ?? null)} runs until ${formatDate(result.until ?? null)}.`
      );
      setStep(3);
      await loadCheckout();
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not redeem this access code.');
    } finally {
      setRedeeming(false);
    }
  };

  const planCards: Array<{
    id: PlanCardId;
    title: string;
    subtitle: string;
    badge?: string;
    price: string;
  }> = [
    {
      id: 'MONTHLY',
      title: 'Monthly',
      subtitle: '30 days of full course & reader access',
      price: '₦1,200',
    },
    {
      id: 'SEMESTER',
      title: 'Semester',
      subtitle: '150 days · Full exam sprint toolkit',
      badge: 'Most Popular',
      price: displayedSeatsLeft > 0 ? '₦2,500' : '₦3,000',
    },
    {
      id: 'FOUNDING',
      title: 'Founding Pass',
      subtitle: `${displayedSeatsLeft} of 100 founding seats left`,
      badge: 'Limited',
      price: '₦2,500',
    },
    {
      id: 'STUDY_GROUP',
      title: 'Study Group',
      subtitle: '150 days per seat for 3–8 students',
      badge: 'Save 26%',
      price: '₦2,200/seat',
    },
  ];

  const isPassActive = Boolean(passStatus?.hasActivePass) || currentPayment?.status === 'PAID';
  const accountNumberDisplay = details?.configured ? details.accountNumber : 'Pending setup';
  const accountNameDisplay = details?.configured ? details.accountName : 'Jotta Technologies';
  const bankNameDisplay = details?.configured ? details.bankName : 'Contact admin for bank details';

  return (
    <div className="space-y-3 pb-4">
      {/* Compact Section Switcher: My Pass | Rewards (keeps 5 bottom tabs clean) */}
      <div
        role="tablist"
        aria-label="Pass sections"
        className="grid grid-cols-2 gap-1.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={passView === 'pass'}
          onClick={() => setPassView('pass')}
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] text-xs font-extrabold transition-colors ${
            passView === 'pass'
              ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Ticket className="h-3.5 w-3.5" />
          My Pass
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={passView === 'rewards'}
          onClick={() => setPassView('rewards')}
          className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] text-xs font-extrabold transition-colors ${
            passView === 'rewards'
              ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          Rewards
        </button>
      </div>

      {passView === 'rewards' ? (
        <RewardsPanel isSignedIn={isSignedIn} />
      ) : (
        <>
          {passStatus?.deviceLocked && (
            <DeviceLockCard
              isDarkMode={isDarkMode}
              movesUsed={passStatus.movesUsed ?? 0}
              movesRemaining={passStatus.movesRemaining ?? 0}
              onMoved={onRefresh}
            />
          )}

          {/* Guided 3-Step Indicator */}
          <div className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
        {(
          [
            { id: 1, label: '1. Plan' },
            { id: 2, label: '2. Transfer' },
            { id: 3, label: '3. Status' },
          ] as const
        ).map((item) => {
          const active = step === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={`min-h-[38px] rounded-[10px] text-xs font-bold tabular-nums transition-colors ${
                active
                  ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* STEP 1 — Plan Selection */}
      {step === 1 && (
        <section className="space-y-3">
          <div className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <h1 className="font-heading text-lg font-extrabold text-[var(--text-primary)]">
              Choose Your Jotta Pass
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Transparent Nigerian bank transfer checkout with verified activation.
            </p>

            <div className="mt-3.5 space-y-2.5">
              {planCards.map((plan) => {
                const selected = selectedCard === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      selected
                        ? 'border-2 border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCard(plan.id)}
                      aria-pressed={selected}
                      className="flex w-full items-start justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-heading text-sm font-extrabold text-[var(--text-primary)]">
                            {plan.title}
                          </span>
                          {plan.badge && (
                            <span className="rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-violet)]">
                              {plan.badge}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">{plan.subtitle}</p>
                      </div>
                      <span className="shrink-0 font-heading text-sm font-extrabold tabular-nums text-[var(--accent-cyan)]">
                        {plan.price}
                      </span>
                    </button>

                    {plan.id === 'STUDY_GROUP' && selected && (
                      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                          <Users className="h-4 w-4" /> Seats (3–8)
                        </span>
                        <select
                          value={seats}
                          onChange={(e) => setSeats(Number(e.target.value))}
                          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold tabular-nums text-[var(--text-primary)]"
                        >
                          {[3, 4, 5, 6, 7, 8].map((n) => (
                            <option key={n} value={n}>
                              {n} students
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Collapsible Promo / Access Code */}
            <div className="mt-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]">
              <button
                type="button"
                onClick={() => setShowPromo((prev) => !prev)}
                className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-bold text-[var(--text-primary)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Ticket className="h-4 w-4 text-[var(--accent-violet)]" />
                  Have a Promo or Access Code?
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--text-secondary)] transition-transform ${
                    showPromo ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showPromo && (
                <form onSubmit={redeemAccessCode} className="flex gap-2 px-3.5 pb-3.5">
                  <input
                    value={redeemCode}
                    onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                    placeholder="ENTER CODE"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-bold uppercase text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={redeeming || !redeemCode.trim()}
                    className="jotta-btn-violet min-h-[40px] shrink-0 rounded-lg px-3.5 text-xs font-extrabold disabled:opacity-50"
                  >
                    {redeeming ? '…' : 'Apply'}
                  </button>
                </form>
              )}
            </div>

            {redeemMessage && (
              <p role="status" className="mt-2.5 text-xs font-bold text-[var(--accent-cyan)]">
                {redeemMessage}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleContinueToBankTransfer()}
              className="jotta-btn-cyan mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl font-heading text-sm font-extrabold"
            >
              Continue to Bank Transfer · {formatNaira(priceKobo)}
              <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
        </section>
      )}

      {/* STEP 2 — Nigerian Bank Transfer Sheet */}
      {step === 2 && (
        <section className="space-y-3 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-bold text-[var(--text-secondary)]"
            >
              <ArrowLeft className="h-4 w-4" /> Change plan
            </button>
            <span className="font-heading text-sm font-extrabold tabular-nums text-[var(--accent-cyan)]">
              {formatNaira(priceKobo)}
            </span>
          </div>

          <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
            Nigerian Bank Transfer Details
          </h2>

          {/* Copyable 10-digit account number box */}
          <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Bank</span>
              <span className="font-bold text-[var(--text-primary)]">{bankNameDisplay}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Account Name</span>
              <span className="font-bold text-[var(--text-primary)]">{accountNameDisplay}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Account Number
                </p>
                <p className="font-heading text-2xl font-extrabold tracking-wide tabular-nums text-[var(--text-primary)]">
                  {accountNumberDisplay}
                </p>
              </div>
              {details?.configured && (
                <button
                  type="button"
                  onClick={() => void handleCopy('account', details.accountNumber)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-cyan-tint)] px-3 text-xs font-extrabold text-[var(--accent-cyan)]"
                >
                  {copiedField === 'account' ? (
                    <>
                      <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> Copied ✓
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" strokeWidth={2.2} /> Copy
                    </>
                  )}
                </button>
              )}
            </div>
            {currentPayment?.reference && (
              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5 text-xs">
                <span className="text-[var(--text-secondary)]">Reference</span>
                <button
                  type="button"
                  onClick={() => void handleCopy('ref', currentPayment.reference)}
                  className="font-mono font-bold tabular-nums text-[var(--accent-violet)]"
                >
                  {copiedField === 'ref' ? 'Copied ✓' : currentPayment.reference}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleCreateCheckoutAndClaim} className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Sender Account Name
              </span>
              <input
                required
                minLength={3}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Full name on your bank app"
                className="mt-1 h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Sender Bank
              </span>
              <input
                required
                minLength={2}
                value={senderBank}
                onChange={(e) => setSenderBank(e.target.value)}
                placeholder="e.g. GTBank, OPay, Access, Kuda"
                className="mt-1 h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Transfer Reference / Session ID (optional)
              </span>
              <input
                value={transferRefInput}
                onChange={(e) => setTransferRefInput(e.target.value)}
                maxLength={100}
                placeholder="Paste bank receipt session ID"
                className="mt-1 h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 text-sm tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </label>

            <div>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Receipt Screenshot (optional — faster approval)
              </span>
              {receiptPreview ? (
                <div className="relative mt-1.5 flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-2">
                  <img
                    src={receiptPreview}
                    alt="Selected transfer receipt"
                    className="h-14 w-14 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {receiptFile?.name ?? 'Receipt screenshot'}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Ready to send privately to admin</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove receipt screenshot"
                    onClick={() => {
                      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
                      setReceiptFile(null);
                      setReceiptPreview(null);
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="mt-1.5 flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-cyan)] hover:text-[var(--text-primary)]">
                  <ImagePlus className="h-4 w-4 text-[var(--accent-cyan)]" aria-hidden="true" />
                  Upload receipt image (JPG/PNG/WebP)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      e.target.value = '';
                      if (!picked) return;
                      if (picked.size > 5 * 1024 * 1024) {
                        setError('Receipt screenshot must be under 5 MB.');
                        return;
                      }
                      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
                      setError('');
                      setReceiptFile(picked);
                      setReceiptPreview(URL.createObjectURL(picked));
                    }}
                  />
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="jotta-btn-cyan flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl font-heading text-sm font-extrabold disabled:opacity-55"
            >
              {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
              I Have Sent the Money
            </button>
          </form>
        </section>
      )}

      {/* STEP 3 — Payment Status & Expandable Transaction History */}
      {step === 3 && (
        <section className="space-y-3">
          <div className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isPassActive
                  ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                  : 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
              }`}
            >
              {isPassActive ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Clock3 className="h-3.5 w-3.5" />
              )}
              {isPassActive ? 'Pass Active' : 'Pending Verification'}
            </span>

            <h2 className="mt-3 font-heading text-lg font-extrabold text-[var(--text-primary)]">
              {isPassActive
                ? `${planLabel(passStatus?.plan ?? currentPayment?.plan ?? null)} Active`
                : 'Transfer Submitted for Review'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {isPassActive
                ? `Full campus access active through ${formatDate(passStatus?.until ?? null)}.`
                : 'Our admin team verifies Nigerian bank transfers directly against bank alerts. Status updates here as soon as approved.'}
            </p>

            <button
              type="button"
              onClick={() => {
                void loadCheckout();
                onRefresh();
              }}
              disabled={loading}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-xs font-bold text-[var(--text-primary)]"
            >
              {loading ? 'Checking…' : 'Refresh Payment Status'}
            </button>
          </div>

          {/* Expandable Transaction History */}
          <div className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="flex min-h-[48px] w-full items-center justify-between px-4 text-xs font-bold text-[var(--text-primary)]"
            >
              <span>Transaction History</span>
              <ChevronDown
                className={`h-4 w-4 text-[var(--text-secondary)] transition-transform ${
                  showHistory ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showHistory && (
              <div className="border-t border-[var(--border-hairline)] p-4">
                {currentPayment ? (
                  <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--text-primary)]">
                        {planLabel(currentPayment.plan)}
                      </span>
                      <span className="font-heading font-extrabold tabular-nums text-[var(--accent-cyan)]">
                        {formatNaira(currentPayment.amountKobo)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span className="font-mono tabular-nums">{currentPayment.reference}</span>
                      <span>{formatDate(currentPayment.createdAt)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)]">
                        Sender: {currentPayment.senderName ?? '—'}
                      </span>
                      <span
                        className={`font-bold ${
                          currentPayment.status === 'PAID'
                            ? 'text-[var(--accent-cyan)]'
                            : 'text-[var(--accent-violet)]'
                        }`}
                      >
                        {currentPayment.status}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    No transactions recorded yet.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--accent-violet)]/40 bg-[var(--accent-violet-tint)] p-3 text-xs font-semibold text-[var(--accent-violet)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
