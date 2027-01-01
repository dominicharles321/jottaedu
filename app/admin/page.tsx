'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession, signIn } from 'next-auth/react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  CreditCard,
  FileImage,
  Home,
  LoaderCircle,
  Mail,
  Moon,
  RotateCcw,
  Save,
  Shield,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAppTheme } from '@/components/ThemeProvider';
import { ContentAiTab } from '@/components/admin/ContentAiTab';
import { CommunityPromosTab } from '@/components/admin/CommunityPromosTab';
import { RewardsPoolTab } from '@/components/admin/RewardsPoolTab';
import { RolesBadgesTab } from '@/components/admin/RolesBadgesTab';
import { ReportsQueueTab } from '@/components/admin/ReportsQueueTab';

type AdminTab = 'payments' | 'content' | 'insights' | 'rewards' | 'roles' | 'reports' | 'community';
type Plan = 'MONTHLY' | 'SEMESTER' | 'STUDY_GROUP';

interface AdminPayment {
  id: string;
  reference: string;
  userId: string;
  email: string;
  plan: Plan;
  seats: number;
  amountKobo: number;
  status: string;
  senderName: string | null;
  rejectionReason: string | null;
  createdAt: string;
  claimedAt: string | null;
  proofExpiresAt: string | null;
  proof?: {
    sessionId: string | null;
    receiptMediaId: string | null;
    submittedAt: string;
  } | null;
  user: {
    email: string;
    access: { until: string; deviceId: string | null; movesUsed: number } | null;
    profile: { nickname: string; school: { shortName: string } } | null;
  };
}

interface BankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  configured: boolean;
}

interface Insights {
  counts: {
    totalUsers: number;
    onboardedUsers: number;
    activePasses: number;
    claimedPaymentsCount: number;
    confirmedFoundingSeats: number;
    pendingMistakeReports: number;
  };
  totalRevenueKobo: number;
  aiUsage: {
    coach: number;
    simplify: number;
    coachCacheCount: number;
    simplifyCacheCount: number;
  };
  aiQuota?: {
    dayKey: string;
    totalRequests: number;
    totalQuotaHits: number;
    totalAuthErrors: number;
    configuredGeminiKeys: string[];
    groqConfigured: boolean;
    keys: Array<{
      name: string;
      requests: number;
      quotaHits: number;
      authErrors: number;
      cooldownSecondsRemaining: number;
      cooldownReason: 'quota' | 'auth' | null;
    }>;
    features: Array<{
      feature: string;
      requests: number;
      quotaHits: number;
    }>;
    updatedAt: string | null;
  };
  notifications?: {
    pushConfigured: boolean;
    publicKeyPresent: boolean;
    privateKeyPresent: boolean;
    emailConfigured: boolean;
    emailProvider: 'resend' | 'webhook' | 'none';
    emailFrom: string;
    usesResendSandbox: boolean;
    subscribedUsers: number;
    subscribedDevices: number;
  };
  topSchools: Array<{
    id: string;
    shortName: string;
    fullName: string;
    points: number;
    profileCount: number;
  }>;
  funnel: {
    totalUsers: number;
    onboardedUsers: number;
    paidUsers: number;
    totalPayments: number;
  };
}

function formatNaira(amountKobo: number): string {
  return `₦${(amountKobo / 100).toLocaleString('en-NG')}`;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function planLabel(plan: Plan): string {
  if (plan === 'MONTHLY') return 'Monthly';
  if (plan === 'STUDY_GROUP') return 'Study Group';
  return 'Semester';
}

export default function AdminPage() {
  const { isDarkMode, setIsDarkMode } = useAppTheme();
  const { data: session, status: sessionStatus } = useSession();
  const [activeTab, setActiveTab] = useState<AdminTab>('payments');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (
      requested === 'payments' ||
      requested === 'content' ||
      requested === 'insights' ||
      requested === 'rewards' ||
      requested === 'roles' ||
      requested === 'reports' ||
      requested === 'community'
    ) {
      setActiveTab(requested);
    }
  }, []);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [bankDetails, setBankDetails] = useState<BankDetails>({
    bankName: '',
    accountNumber: '',
    accountName: '',
    configured: false,
  });
  const [insights, setInsights] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [rejectPayment, setRejectPayment] = useState<AdminPayment | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [receiptModal, setReceiptModal] = useState<{ reference: string; mediaId: string } | null>(null);
  const [resetTarget, setResetTarget] = useState('');

  const palette = useMemo(
    () =>
      isDarkMode
        ? {
            canvas: 'bg-[#000000] text-[#F8FAFC]',
            surface: 'border-[rgba(148,163,184,0.14)] bg-[#070A0F]',
            control: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E]',
            primary: 'text-[#F8FAFC]',
            secondary: 'text-[#9AA7BA]',
            accent: 'text-[#22D3EE]',
            button: 'bg-[#22D3EE] text-[#01131A]',
            selected: 'border-[#22D3EE] bg-[rgba(34,211,238,0.14)] text-[#22D3EE]',
            input: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E] text-[#F8FAFC] placeholder:text-[#64748B]',
          }
        : {
            canvas: 'bg-[#F2F5F9] text-[#0F172A]',
            surface: 'border-[#DCE3EE] bg-white',
            control: 'border-[#DCE3EE] bg-[#EAF0F6]',
            primary: 'text-[#0F172A]',
            secondary: 'text-[#475569]',
            accent: 'text-[#0284C7]',
            button: 'bg-[#0284C7] text-white',
            selected: 'border-[#0284C7] bg-[rgba(2,132,199,0.12)] text-[#0284C7]',
            input: 'border-[#DCE3EE] bg-white text-[#0F172A] placeholder:text-[#64748B]',
          },
    [isDarkMode]
  );

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, { cache: 'no-store', ...init });
    const result = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) setAuthorized(false);
      throw new Error(typeof result.error === 'string' ? result.error : 'Admin request failed.');
    }
    setAuthorized(true);
    return result;
  }, []);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await request('/api/admin/payments');
      setPayments(result.payments as AdminPayment[]);
      setBankDetails(result.bankDetails as BankDetails);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load payments.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await request('/api/admin/insights');
      setInsights(result as unknown as Insights);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load insights.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  const [notifTestBusy, setNotifTestBusy] = useState<'push' | 'email' | null>(null);
  const [notifTestResult, setNotifTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const runNotificationTest = async (channel: 'push' | 'email') => {
    setNotifTestBusy(channel);
    setNotifTestResult(null);
    try {
      const result = (await request('/api/admin/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel }),
      })) as {
        push?: { configured: boolean; devicesFound: number; sent: number; failed: number; lastError?: string };
        email?: { ok: boolean; status: number; error?: string; provider: string };
      };

      if (channel === 'push') {
        const p = result.push;
        if (!p?.configured) {
          setNotifTestResult({ ok: false, text: 'Push failed: VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is missing in Vercel.' });
        } else if (p.devicesFound === 0) {
          setNotifTestResult({ ok: false, text: 'No browser subscription saved for your account yet. Open the bell drawer and tap Enable first.' });
        } else if (p.sent > 0) {
          setNotifTestResult({ ok: true, text: `Test push sent to ${p.sent} device(s).` });
        } else {
          setNotifTestResult({ ok: false, text: p.lastError || `Push failed on ${p.failed} device(s).` });
        }
      } else {
        const e = result.email;
        if (e?.ok) {
          setNotifTestResult({ ok: true, text: `Test email accepted by ${e.provider}. Check your inbox/spam.` });
        } else {
          setNotifTestResult({ ok: false, text: e?.error || `Email failed (HTTP ${e?.status ?? 0}).` });
        }
      }
    } catch (cause) {
      setNotifTestResult({ ok: false, text: cause instanceof Error ? cause.message : 'Test failed.' });
    } finally {
      setNotifTestBusy(null);
    }
  };

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    if (!session) {
      setAuthorized(false);
      return;
    }
    if (activeTab === 'insights') {
      void loadInsights();
    } else if (activeTab === 'payments' || authorized === null) {
      void loadPayments();
    }
  }, [activeTab, authorized, loadInsights, loadPayments, session, sessionStatus]);

  const reviewPayment = async (payment: AdminPayment, action: 'APPROVE' | 'REJECT', reason?: string) => {
    setWorkingId(payment.id);
    setError('');
    setMessage('');
    try {
      await request('/api/admin/payments/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: payment.id, action, rejectionReason: reason }),
      });
      setRejectPayment(null);
      setRejectionReason('');
      setMessage(action === 'APPROVE' ? `Payment ${payment.reference} approved.` : `Payment ${payment.reference} rejected.`);
      await loadPayments();
      if (action === 'APPROVE') await loadInsights();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not review payment.');
    } finally {
      setWorkingId('');
    }
  };

  const saveBankDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWorkingId('bank');
    setError('');
    setMessage('');
    try {
      const result = await request('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankName: bankDetails.bankName,
          accountNumber: bankDetails.accountNumber,
          accountName: bankDetails.accountName,
        }),
      });
      setBankDetails(result.bankDetails as BankDetails);
      setMessage('Bank transfer settings saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save bank details.');
    } finally {
      setWorkingId('');
    }
  };

  const resetDevice = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = resetTarget.trim();
    if (!target) return;
    setWorkingId('device');
    setError('');
    setMessage('');
    try {
      const userId = payments.find(
        (payment) =>
          payment.userId === target ||
          payment.email.toLowerCase() === target.toLowerCase() ||
          payment.user.email.toLowerCase() === target.toLowerCase()
      )?.userId ?? target;
      await request('/api/admin/device-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      setMessage('Device lock reset. The user can bind a phone on their next request.');
      setResetTarget('');
      await loadPayments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reset device lock.');
    } finally {
      setWorkingId('');
    }
  };

  const submitRejection = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rejectPayment) return;
    await reviewPayment(rejectPayment, 'REJECT', rejectionReason);
  };

  if (sessionStatus === 'loading' || authorized === null) {
    return (
      <main data-theme={isDarkMode ? 'dark' : 'light'} className={`grid min-h-screen place-items-center ${palette.canvas}`}>
        <p className={`flex items-center gap-2 text-sm ${palette.secondary}`}>
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Checking admin access…
        </p>
      </main>
    );
  }

  if (!session || !authorized) {
    return (
      <main data-theme={isDarkMode ? 'dark' : 'light'} className={`grid min-h-screen place-items-center px-4 ${palette.canvas}`}>
        <section className={`w-full max-w-md rounded-3xl border p-6 text-center shadow-xl ${palette.surface}`}>
          <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${palette.control} ${palette.accent}`}>
            <Shield className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-heading text-xl font-extrabold">Admin access required</h1>
          <p className={`mt-2 text-sm ${palette.secondary}`}>
            {session
              ? 'This account is not on the admin allowlist.'
              : 'Sign in with an authorized admin account to continue.'}
          </p>
          {!session && (
            <button type="button" onClick={() => void signIn('google')} className={`mt-5 rounded-xl px-5 py-3 text-sm font-bold ${palette.button}`}>
              Continue with Google
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsDarkMode((current) => !current)}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border ${palette.surface}`}
          >
            {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </section>
      </main>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'payments', label: 'Payments' },
    { id: 'content', label: 'Content & AI' },
    { id: 'insights', label: 'Insights' },
    { id: 'rewards', label: 'Rewards & Pool' },
    { id: 'roles', label: 'Roles & Badges' },
    { id: 'reports', label: 'Reports' },
    { id: 'community', label: 'Community & Promos' },
  ];

  return (
    <main data-theme={isDarkMode ? 'dark' : 'light'} className={`min-h-screen ${palette.canvas}`}>
      <header className={`sticky top-0 z-30 border-b px-4 py-3 ${isDarkMode ? 'border-[rgba(148,163,184,0.14)] bg-[#000000]' : 'border-[#DCE3EE] bg-[#F2F5F9]'}`}>
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-[0.16em] ${palette.accent}`}>Jotta operations</p>
            <h1 className="font-heading text-lg font-extrabold">Admin Dashboard</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className={`hidden max-w-48 truncate text-xs sm:block ${palette.secondary}`}>{session.user?.email}</span>
            <Link
              href="/"
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold ${palette.surface} ${palette.primary}`}
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Link>
            <button
              type="button"
              onClick={() => setIsDarkMode((current) => !current)}
              aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className={`flex h-9 w-9 items-center justify-center rounded-full border ${palette.surface}`}
            >
              {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <nav className="mx-auto mt-3 flex max-w-5xl gap-2 overflow-x-auto pb-0.5" aria-label="Admin sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-bold ${
                activeTab === tab.id ? palette.selected : `${palette.surface} ${palette.secondary}`
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 pb-12">
        {message && (
          <p className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${palette.surface} ${palette.accent}`} role="status">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {message}
          </p>
        )}
        {error && (
          <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
        {loading && (
          <p className={`flex items-center gap-2 text-xs ${palette.secondary}`}>
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading admin data…
          </p>
        )}

        {activeTab === 'payments' && (
          <>
            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-base font-bold">Bank transfer details</h2>
                  <p className={`mt-1 text-xs ${palette.secondary}`}>
                    {bankDetails.configured ? 'These details are shown at checkout.' : 'No bank details are configured.'}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${bankDetails.configured ? palette.selected : palette.control}`}>
                  {bankDetails.configured ? 'Configured' : 'Not configured'}
                </span>
              </div>
              <form onSubmit={saveBankDetails} className="grid gap-3 sm:grid-cols-3">
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Bank name
                  <input
                    value={bankDetails.bankName}
                    onChange={(event) => setBankDetails((current) => ({ ...current, bankName: event.target.value, configured: false }))}
                    maxLength={100}
                    className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
                  />
                </label>
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Account number
                  <input
                    inputMode="numeric"
                    value={bankDetails.accountNumber}
                    onChange={(event) => setBankDetails((current) => ({ ...current, accountNumber: event.target.value, configured: false }))}
                    maxLength={40}
                    className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums ${palette.input}`}
                  />
                </label>
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Account name
                  <input
                    value={bankDetails.accountName}
                    onChange={(event) => setBankDetails((current) => ({ ...current, accountName: event.target.value, configured: false }))}
                    maxLength={100}
                    className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
                  />
                </label>
                <button type="submit" disabled={workingId === 'bank'} className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 sm:col-span-3 sm:justify-self-end ${palette.button}`}>
                  {workingId === 'bank' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save bank settings
                </button>
              </form>
            </section>

            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-base font-bold">Payment approvals</h2>
                  <p className={`mt-1 text-xs ${palette.secondary}`}>Claims awaiting review appear first.</p>
                </div>
                <button type="button" onClick={() => void loadPayments()} className={`rounded-lg border p-2 ${palette.control}`} aria-label="Refresh payments">
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="space-y-3">
                {payments.length === 0 && !loading && (
                  <p className={`rounded-xl px-3 py-4 text-sm ${palette.control} ${palette.secondary}`}>No payments found.</p>
                )}
                {payments.map((payment) => (
                  <article key={payment.id} className={`rounded-xl border p-3 ${palette.control}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold">{payment.reference}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            payment.status === 'CLAIMED'
                              ? palette.selected
                              : payment.status === 'AWAITING'
                                ? 'bg-[rgba(176,140,255,0.15)] text-[#B08CFF]'
                                : isDarkMode
                                  ? 'bg-[#0F141E] text-[#9AA7BA]'
                                  : 'bg-[#EAF0F6] text-[#475569]'
                          }`}>{payment.status}</span>
                        </div>
                        <p className={`mt-1 text-xs ${palette.secondary}`}>
                          {payment.user.profile?.nickname ? `@${payment.user.profile.nickname} · ` : ''}
                          {payment.user.email}
                          {payment.user.profile?.school.shortName ? ` · ${payment.user.profile.school.shortName}` : ''}
                        </p>
                      </div>
                      <p className={`font-heading text-base font-extrabold tabular-nums ${palette.accent}`}>
                        {formatNaira(payment.amountKobo)}
                      </p>
                    </div>
                    <div className={`mt-3 grid gap-1 text-xs sm:grid-cols-2 ${palette.secondary}`}>
                      <p>Plan: <span className={palette.primary}>{planLabel(payment.plan)} · {payment.seats} seat{payment.seats === 1 ? '' : 's'}</span></p>
                      <p>Sender: <span className={palette.primary}>{payment.senderName || 'Not provided'}</span></p>
                      <p>Created: <span className={palette.primary}>{formatDate(payment.createdAt)}</span></p>
                      <p>Claimed: <span className={palette.primary}>{formatDate(payment.claimedAt)}</span></p>
                      <p>User ID: <span className="break-all font-mono">{payment.userId}</span></p>
                      <p>Device: <span className={palette.primary}>{payment.user.access?.deviceId ? 'Bound' : 'Not bound'} · {payment.user.access?.movesUsed ?? 0}/2 moves</span></p>
                      {payment.proof?.sessionId && (
                        <p className="sm:col-span-2">
                          Bank Session ID: <span className={`break-all font-mono font-bold ${palette.accent}`}>{payment.proof.sessionId}</span>
                        </p>
                      )}
                    </div>
                    {payment.proof?.receiptMediaId && (
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptModal({
                            reference: payment.reference,
                            mediaId: payment.proof!.receiptMediaId!,
                          })
                        }
                        className={`mt-2.5 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${palette.surface}`}
                      >
                        <FileImage className={`h-3.5 w-3.5 ${palette.accent}`} aria-hidden="true" />
                        View Receipt Screenshot
                      </button>
                    )}
                    {payment.rejectionReason && <p className="mt-2 text-xs text-rose-600">Reason: {payment.rejectionReason}</p>}
                    {(payment.status === 'CLAIMED' || payment.status === 'AWAITING') && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={Boolean(workingId)}
                          onClick={() => void reviewPayment(payment, 'APPROVE')}
                          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                        >
                          {workingId === payment.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(workingId)}
                          onClick={() => setRejectPayment(payment)}
                          className="rounded-lg border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-600 disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(workingId)}
                          onClick={() => setResetTarget(payment.userId)}
                          className={`rounded-lg border px-3 py-2 text-xs font-bold ${palette.surface}`}
                        >
                          Reset device
                        </button>
                      </div>
                    )}
                    {payment.status === 'PAID' && (
                      <div className="mt-3 flex justify-end">
                        <button type="button" onClick={() => setResetTarget(payment.userId)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${palette.surface}`}>
                          Reset device lock
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>

            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <h2 className="font-heading text-base font-bold">Device lock reset</h2>
              <p className={`mt-1 text-xs ${palette.secondary}`}>Enter a user ID or email shown in the payment list.</p>
              <form onSubmit={resetDevice} className="mt-3 flex gap-2">
                <input
                  value={resetTarget}
                  onChange={(event) => setResetTarget(event.target.value)}
                  placeholder="User ID or email"
                  className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
                />
                <button type="submit" disabled={!resetTarget.trim() || workingId === 'device'} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.button}`}>
                  {workingId === 'device' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  Reset
                </button>
              </form>
            </section>
          </>
        )}

        {activeTab === 'content' && (
          <ContentAiTab isDarkMode={isDarkMode} />
        )}

        {activeTab === 'community' && (
          <CommunityPromosTab isDarkMode={isDarkMode} currentAdminEmail={session.user?.email} />
        )}

        {activeTab === 'insights' && insights && (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Total users', insights.counts.totalUsers.toLocaleString()],
                ['Onboarded', insights.counts.onboardedUsers.toLocaleString()],
                ['Active passes', insights.counts.activePasses.toLocaleString()],
                ['Claims to review', insights.counts.claimedPaymentsCount.toLocaleString()],
                ['Founding members', insights.counts.confirmedFoundingSeats.toLocaleString()],
                ['Pending reports', insights.counts.pendingMistakeReports.toLocaleString()],
              ].map(([label, value]) => (
                <article key={label} className={`rounded-2xl border p-3 ${palette.surface}`}>
                  <p className={`text-[11px] font-semibold ${palette.secondary}`}>{label}</p>
                  <p className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${palette.primary}`}>{value}</p>
                </article>
              ))}
            </section>

            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <div className="flex items-center gap-2">
                <TrendingUp className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
                <h2 className="font-heading text-base font-bold">Paid revenue</h2>
              </div>
              <p className={`mt-2 font-heading text-3xl font-extrabold tabular-nums ${palette.accent}`}>
                {formatNaira(insights.totalRevenueKobo)}
              </p>
              <div className={`mt-4 grid grid-cols-2 gap-2 text-xs ${palette.secondary}`}>
                <p>Registered <strong className={palette.primary}>{insights.funnel.totalUsers}</strong></p>
                <p>Onboarded <strong className={palette.primary}>{insights.funnel.onboardedUsers}</strong></p>
                <p>Paid payments <strong className={palette.primary}>{insights.funnel.paidUsers}</strong></p>
                <p>All payments <strong className={palette.primary}>{insights.funnel.totalPayments}</strong></p>
              </div>
              <p className={`mt-3 text-[11px] ${palette.secondary}`}>
                Onboarding conversion: {insights.funnel.totalUsers ? Math.round((insights.funnel.onboardedUsers / insights.funnel.totalUsers) * 100) : 0}% · Paid conversion: {insights.funnel.totalUsers ? Math.round((insights.funnel.paidUsers / insights.funnel.totalUsers) * 100) : 0}%
              </p>
            </section>

            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <div className="flex items-center gap-2">
                <CreditCard className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
                <h2 className="font-heading text-base font-bold">AI usage & cache</h2>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {[
                  ['Coach requests', insights.aiUsage.coach],
                  ['Simplify requests', insights.aiUsage.simplify],
                  ['Coach cache entries', insights.aiUsage.coachCacheCount],
                  ['Simplify cache entries', insights.aiUsage.simplifyCacheCount],
                ].map(([label, value]) => (
                  <div key={label} className={`rounded-xl px-3 py-2.5 ${palette.control}`}>
                    <p className={`text-[10px] ${palette.secondary}`}>{label}</p>
                    <p className="mt-1 font-heading text-lg font-bold tabular-nums">{Number(value).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            </section>

            {insights.aiQuota && (
              <section className={`rounded-2xl border p-4 ${palette.surface}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
                    <div>
                      <h2 className="font-heading text-base font-bold">API keys & quota health</h2>
                      <p className={`text-[11px] ${palette.secondary}`}>
                        Today ({insights.aiQuota.dayKey}) · {insights.aiQuota.configuredGeminiKeys.length}/3 Gemini keys
                        {insights.aiQuota.groqConfigured ? ' · Groq connected' : ' · No Groq key'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                      insights.aiQuota.totalQuotaHits > 0
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {insights.aiQuota.totalQuotaHits} limit hits
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className={`rounded-xl px-3 py-2 ${palette.control}`}>
                    <p className={`text-[10px] ${palette.secondary}`}>AI calls</p>
                    <p className="mt-0.5 font-heading text-base font-bold tabular-nums">
                      {insights.aiQuota.totalRequests.toLocaleString()}
                    </p>
                  </div>
                  <div className={`rounded-xl px-3 py-2 ${palette.control}`}>
                    <p className={`text-[10px] ${palette.secondary}`}>429 hits</p>
                    <p className="mt-0.5 font-heading text-base font-bold tabular-nums">
                      {insights.aiQuota.totalQuotaHits.toLocaleString()}
                    </p>
                  </div>
                  <div className={`rounded-xl px-3 py-2 ${palette.control}`}>
                    <p className={`text-[10px] ${palette.secondary}`}>Auth errors</p>
                    <p className="mt-0.5 font-heading text-base font-bold tabular-nums">
                      {insights.aiQuota.totalAuthErrors.toLocaleString()}
                    </p>
                  </div>
                </div>

                {insights.aiQuota.keys.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    {insights.aiQuota.keys.map((entry) => (
                      <div
                        key={entry.name}
                        className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs ${palette.control}`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[11px] font-semibold">{entry.name}</p>
                          <p className={`text-[10px] tabular-nums ${palette.secondary}`}>
                            {entry.requests} calls · {entry.quotaHits} limit hits
                            {entry.authErrors > 0 ? ` · ${entry.authErrors} auth errors` : ''}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            entry.cooldownSecondsRemaining > 0
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {entry.cooldownSecondsRemaining > 0
                            ? `Cooldown ${entry.cooldownSecondsRemaining}s`
                            : 'Healthy'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={`mt-3 text-xs ${palette.secondary}`}>
                    No AI keys detected yet on this server.
                  </p>
                )}

                {insights.aiQuota.features.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {insights.aiQuota.features.map((f) => (
                      <span
                        key={f.feature}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-semibold tabular-nums ${palette.control}`}
                      >
                        {f.feature.replace('_', ' ')}: {f.requests}
                        {f.quotaHits > 0 ? ` (${f.quotaHits} 429)` : ''}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {insights.notifications && (
              <section className={`rounded-2xl border p-4 ${palette.surface}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BellRing className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
                    <div>
                      <h2 className="font-heading text-base font-bold">Alerts &amp; email delivery</h2>
                      <p className={`text-[11px] ${palette.secondary}`}>
                        {insights.notifications.subscribedDevices} device(s) subscribed ({insights.notifications.subscribedUsers} student(s))
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${palette.control}`}>
                    <div className="min-w-0">
                      <p className="font-semibold">Browser push (VAPID)</p>
                      <p className={`text-[10px] ${palette.secondary}`}>
                        {insights.notifications.pushConfigured
                          ? 'Public & private keys set'
                          : `Missing: ${[
                              !insights.notifications.publicKeyPresent ? 'VAPID_PUBLIC_KEY' : '',
                              !insights.notifications.privateKeyPresent ? 'VAPID_PRIVATE_KEY' : '',
                            ]
                              .filter(Boolean)
                              .join(', ')}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        insights.notifications.pushConfigured
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {insights.notifications.pushConfigured ? 'Ready' : 'Missing keys'}
                    </span>
                  </div>

                  <div className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 ${palette.control}`}>
                    <div className="min-w-0">
                      <p className="font-semibold">Email ({insights.notifications.emailProvider})</p>
                      <p className={`truncate text-[10px] ${palette.secondary}`}>
                        {insights.notifications.emailConfigured
                          ? insights.notifications.usesResendSandbox
                            ? 'Using onboarding@resend.dev sandbox (only sends to your Resend account email)'
                            : `From ${insights.notifications.emailFrom}`
                          : 'Missing RESEND_API_KEY or EMAIL_WEBHOOK_URL'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        !insights.notifications.emailConfigured
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : insights.notifications.usesResendSandbox
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {!insights.notifications.emailConfigured
                        ? 'Missing key'
                        : insights.notifications.usesResendSandbox
                          ? 'Sandbox'
                          : 'Ready'}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={notifTestBusy !== null}
                    onClick={() => void runNotificationTest('push')}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-50 ${palette.control}`}
                  >
                    {notifTestBusy === 'push' ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <BellRing className="h-3.5 w-3.5" />
                    )}
                    Send test push
                  </button>
                  <button
                    type="button"
                    disabled={notifTestBusy !== null}
                    onClick={() => void runNotificationTest('email')}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-50 ${palette.control}`}
                  >
                    {notifTestBusy === 'email' ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" />
                    )}
                    Send test email
                  </button>
                </div>

                {notifTestResult && (
                  <p
                    className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-medium ${
                      notifTestResult.ok
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {notifTestResult.text}
                  </p>
                )}
              </section>
            )}

            <section className={`rounded-2xl border p-4 ${palette.surface}`}>
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <Users className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
                School rankings
              </h2>
              <div className="mt-3 space-y-2">
                {insights.topSchools.map((school, index) => (
                  <div key={school.id} className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ${palette.control}`}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`font-heading text-sm font-bold ${palette.accent}`}>{index + 1}</span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{school.shortName}</p>
                        <p className={`truncate text-[10px] ${palette.secondary}`}>{school.fullName}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-bold tabular-nums">{school.points.toLocaleString()} pts</p>
                      <p className={`text-[10px] ${palette.secondary}`}>{school.profileCount} students</p>
                    </div>
                  </div>
                ))}
                {insights.topSchools.length === 0 && <p className={`text-sm ${palette.secondary}`}>No active schools yet.</p>}
              </div>
            </section>
          </>
        )}

        {activeTab === 'rewards' && <RewardsPoolTab palette={palette} />}
        {activeTab === 'roles' && <RolesBadgesTab palette={palette} />}
        {activeTab === 'reports' && <ReportsQueueTab palette={palette} />}
      </div>

      {rejectPayment && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-payment-title"
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${palette.surface}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="reject-payment-title" className="font-heading text-lg font-bold">Reject payment</h2>
                <p className={`mt-1 text-xs ${palette.secondary}`}>Reference {rejectPayment.reference}</p>
              </div>
              <button type="button" onClick={() => setRejectPayment(null)} aria-label="Close dialog" className={`rounded-lg border p-2 ${palette.control}`}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={submitRejection} className="mt-4 space-y-3">
              <label className={`block text-xs font-semibold ${palette.secondary}`}>
                Rejection reason
                <textarea
                  required
                  minLength={3}
                  maxLength={500}
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  rows={4}
                  className={`mt-1.5 w-full resize-y rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
                  placeholder="Explain what needs to be corrected"
                />
              </label>
              <button type="submit" disabled={workingId === rejectPayment.id || rejectionReason.trim().length < 3} className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                {workingId === rejectPayment.id ? 'Submitting…' : 'Confirm rejection'}
              </button>
            </form>
          </section>
        </div>
      )}
      {receiptModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"
          role="presentation"
          onClick={() => setReceiptModal(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Transfer receipt ${receiptModal.reference}`}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg overflow-hidden rounded-2xl border p-4 shadow-2xl ${palette.surface}`}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-base font-bold">Transfer Receipt</h2>
                <p className={`text-xs font-mono ${palette.secondary}`}>{receiptModal.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                aria-label="Close receipt viewer"
                className={`rounded-lg border p-2 ${palette.control}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto rounded-xl bg-black/40 p-2">
              <img
                src={`/api/admin/payments/proof/${receiptModal.mediaId}`}
                alt={`Transfer receipt for ${receiptModal.reference}`}
                className="mx-auto max-h-[65vh] w-auto rounded-lg object-contain"
              />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
