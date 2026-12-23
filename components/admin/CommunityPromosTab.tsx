'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart2,
  Check,
  CheckCircle2,
  Copy,
  GraduationCap,
  HardDrive,
  LoaderCircle,
  Megaphone,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Ticket,
  Trash2,
  UserMinus,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { CampusUpdatesManager } from '@/components/admin/CampusUpdatesManager';

type SubTab = 'updates' | 'poll' | 'blitz' | 'codes' | 'schools' | 'moderation';

interface PollOption {
  label: string;
  baseVotes: number;
}

interface CampusPoll {
  id: string;
  jottaDayKey: string;
  question: string;
  options: PollOption[];
  createdAt: string;
}

interface BlitzCard {
  id: string;
  tag: string;
  statement: string;
  isFact: boolean;
  rightMsg: string;
  wrongMsg: string;
  isActive: boolean;
  createdAt: string;
}

interface School {
  id: string;
  shortName: string;
  fullName: string;
  points: number;
  isActive: boolean;
  createdAt: string;
}

interface AccessCode {
  id: string;
  code: string;
  days: number;
  used: boolean;
  usedBy: string | null;
  usedAt: string | null;
  isGroupCode: boolean;
  createdAt: string;
}

interface YardMessage {
  id: string;
  schoolShort: string;
  level: string;
  nickname: string;
  isFounding: boolean;
  content: string;
  imageUrl?: string | null;
  tag?: string | null;
  likes: number;
  createdAt: string;
}

interface MistakeReport {
  id: string;
  topicId: string;
  pageIndex: number;
  reason: string;
  note: string | null;
  status: 'PENDING' | 'FIXED' | 'REJECTED';
  createdAt: string;
  topic: { title: string; course: { code: string } };
  user: { email: string };
}

interface AdminEntry {
  email: string;
  addedAt: string;
}

interface CommunityPayload {
  todayKey: string;
  polls: CampusPoll[];
  blitzCards: BlitzCard[];
  schools: School[];
  accessCodes: AccessCode[];
  yardMessages: YardMessage[];
  mistakeReports: MistakeReport[];
  admins: AdminEntry[];
}

interface CommunityPromosTabProps {
  isDarkMode: boolean;
  currentAdminEmail?: string | null;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function normalizePollOptions(raw: unknown): PollOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      label: typeof item.label === 'string' ? item.label : '',
      baseVotes: typeof item.baseVotes === 'number' && Number.isFinite(item.baseVotes) ? item.baseVotes : 0,
    }));
}

export function CommunityPromosTab({ isDarkMode, currentAdminEmail }: CommunityPromosTabProps) {
  const [subTab, setSubTab] = useState<SubTab>('poll');
  const [todayKey, setTodayKey] = useState('');
  const [polls, setPolls] = useState<CampusPoll[]>([]);
  const [blitzCards, setBlitzCards] = useState<BlitzCard[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [accessCodes, setAccessCodes] = useState<AccessCode[]>([]);
  const [yardMessages, setYardMessages] = useState<YardMessage[]>([]);
  const [mistakeReports, setMistakeReports] = useState<MistakeReport[]>([]);
  const [admins, setAdmins] = useState<AdminEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [workingKey, setWorkingKey] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Poll form state
  const [pollDayKey, setPollDayKey] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<PollOption[]>([
    { label: '', baseVotes: 0 },
    { label: '', baseVotes: 0 },
    { label: '', baseVotes: 0 },
  ]);
  const [confirmDeletePollId, setConfirmDeletePollId] = useState<string | null>(null);

  // Blitz card form state
  const [cardTag, setCardTag] = useState('');
  const [cardStatement, setCardStatement] = useState('');
  const [cardIsFact, setCardIsFact] = useState(true);
  const [cardRightMsg, setCardRightMsg] = useState('');
  const [cardWrongMsg, setCardWrongMsg] = useState('');

  // Promo codes form state
  const [codeCount, setCodeCount] = useState(5);
  const [codeDays, setCodeDays] = useState(30);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState('');

  // Schools form state
  const [schoolShortName, setSchoolShortName] = useState('');
  const [schoolFullName, setSchoolFullName] = useState('');
  const [schoolPoints, setSchoolPoints] = useState(0);
  const [pointDrafts, setPointDrafts] = useState<Record<string, string>>({});

  // Admin allowlist form state
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupReport, setCleanupReport] = useState<{
    storageBackend: string;
    scanned: number;
    orphaned: number;
    deleted: number;
    freedBytes: number;
  } | null>(null);

  const palette = useMemo(
    () =>
      isDarkMode
        ? {
            surface: 'border-[rgba(148,163,184,0.14)] bg-[#070A0F]',
            control: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E]',
            primary: 'text-[#F8FAFC]',
            secondary: 'text-[#9AA7BA]',
            accent: 'text-[#22D3EE]',
            accentBadge: 'border-[#22D3EE]/30 bg-[rgba(34,211,238,0.14)] text-[#22D3EE]',
            limeBadge: 'border-[#B08CFF]/30 bg-[rgba(176,140,255,0.15)] text-[#B08CFF]',
            button: 'bg-[#22D3EE] text-[#01131A]',
            selected: 'border-[#22D3EE] bg-[rgba(34,211,238,0.14)] text-[#22D3EE]',
            input: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E] text-[#F8FAFC] placeholder:text-[#64748B]',
          }
        : {
            surface: 'border-[#DCE3EE] bg-white',
            control: 'border-[#DCE3EE] bg-[#EAF0F6]',
            primary: 'text-[#0F172A]',
            secondary: 'text-[#475569]',
            accent: 'text-[#0284C7]',
            accentBadge: 'border-[#0284C7]/25 bg-[rgba(2,132,199,0.12)] text-[#0284C7]',
            limeBadge: 'border-violet-500/25 bg-[rgba(124,58,237,0.12)] text-[#7C3AED]',
            button: 'bg-[#0284C7] text-white',
            selected: 'border-[#0284C7] bg-[rgba(2,132,199,0.12)] text-[#0284C7]',
            input: 'border-[#DCE3EE] bg-white text-[#0F172A] placeholder:text-[#64748B]',
          },
    [isDarkMode]
  );

  const fieldClass = `mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-current ${palette.input}`;

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/community', { cache: 'no-store' });
      const result = (await response.json()) as Partial<CommunityPayload> & { error?: string };
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not load community data.');
      }
      const nextTodayKey = result.todayKey ?? '';
      const nextPolls = (result.polls ?? []).map((poll) => ({
        ...poll,
        options: normalizePollOptions(poll.options),
      }));
      const nextSchools = result.schools ?? [];

      setTodayKey(nextTodayKey);
      setPolls(nextPolls);
      setBlitzCards(result.blitzCards ?? []);
      setSchools(nextSchools);
      setAccessCodes(result.accessCodes ?? []);
      setYardMessages(result.yardMessages ?? []);
      setMistakeReports(result.mistakeReports ?? []);
      setAdmins(result.admins ?? []);

      setPollDayKey((current) => current || nextTodayKey);
      setPointDrafts(
        Object.fromEntries(nextSchools.map((school) => [school.id, String(school.points)]))
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load community data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const mutate = useCallback(
    async (
      key: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      payload: Record<string, unknown>,
      successMessage: string
    ) => {
      setWorkingKey(key);
      setError('');
      setMessage('');
      try {
        const response = await fetch('/api/admin/community', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as Record<string, unknown>;
        if (!response.ok) {
          throw new Error(typeof result.error === 'string' ? result.error : 'Action failed.');
        }
        setMessage(successMessage);
        await loadData();
        return result;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Action failed.');
        return null;
      } finally {
        setWorkingKey('');
      }
    },
    [loadData]
  );

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(key);
      window.setTimeout(() => {
        setCopiedCode((current) => (current === key ? '' : current));
      }, 1800);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const handlePollSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = pollOptions
      .map((option) => ({ label: option.label.trim(), baseVotes: Number(option.baseVotes) || 0 }))
      .filter((option) => option.label.length > 0);
    if (cleaned.length < 2) {
      setError('Provide at least 2 poll options with labels.');
      return;
    }
    await mutate(
      'poll',
      'POST',
      {
        type: 'POLL',
        jottaDayKey: pollDayKey.trim() || todayKey,
        question: pollQuestion.trim(),
        options: cleaned,
      },
      `Daily poll saved for ${pollDayKey.trim() || todayKey}.`
    );
  };

  const loadPollIntoForm = (poll: CampusPoll) => {
    setPollDayKey(poll.jottaDayKey);
    setPollQuestion(poll.question);
    setPollOptions(
      poll.options.length >= 2
        ? poll.options.map((opt) => ({ label: opt.label, baseVotes: opt.baseVotes ?? 0 }))
        : [
            { label: '', baseVotes: 0 },
            { label: '', baseVotes: 0 },
          ]
    );
    setMessage(`Loaded poll for ${poll.jottaDayKey} into the editor.`);
  };

  const handleDeletePoll = async (poll: CampusPoll) => {
    const result = await mutate(
      `poll-del-${poll.id}`,
      'DELETE',
      { type: 'POLL', id: poll.id },
      `Deleted poll for ${poll.jottaDayKey}.`
    );
    if (result) {
      setConfirmDeletePollId(null);
      setPolls((current) => current.filter((item) => item.id !== poll.id));
    }
  };

  const handleBlitzSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await mutate(
      'blitz-create',
      'POST',
      {
        type: 'BLITZ_CARD',
        tag: cardTag.trim(),
        statement: cardStatement.trim(),
        isFact: cardIsFact,
        rightMsg: cardRightMsg.trim(),
        wrongMsg: cardWrongMsg.trim(),
      },
      'Fact or Cap card added.'
    );
    if (result) {
      setCardTag('');
      setCardStatement('');
      setCardIsFact(true);
      setCardRightMsg('');
      setCardWrongMsg('');
    }
  };

  const handleMintCodes = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await mutate(
      'codes-mint',
      'POST',
      {
        type: 'ACCESS_CODES',
        count: Math.trunc(codeCount),
        days: Math.trunc(codeDays),
      },
      `Generated ${Math.trunc(codeCount)} promo code${Math.trunc(codeCount) === 1 ? '' : 's'} for ${Math.trunc(codeDays)} days.`
    );
    if (result && Array.isArray(result.accessCodes)) {
      const codes = result.accessCodes
        .map((item) => (item && typeof item === 'object' && 'code' in item ? String(item.code) : ''))
        .filter(Boolean);
      setRecentCodes(codes);
    }
  };

  const handleSchoolCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await mutate(
      'school-create',
      'POST',
      {
        type: 'SCHOOL',
        shortName: schoolShortName.trim().toUpperCase(),
        fullName: schoolFullName.trim(),
        points: Math.max(0, Math.trunc(schoolPoints) || 0),
      },
      `Added ${schoolShortName.trim().toUpperCase()} to schools.`
    );
    if (result) {
      setSchoolShortName('');
      setSchoolFullName('');
      setSchoolPoints(0);
    }
  };

  const handleSchoolPointsSave = async (school: School) => {
    const parsed = Number(pointDrafts[school.id]);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError('Points must be a whole number of 0 or greater.');
      return;
    }
    await mutate(
      `school-pts-${school.id}`,
      'PATCH',
      { type: 'SCHOOL', id: school.id, points: parsed },
      `Updated ${school.shortName} points to ${parsed.toLocaleString()}.`
    );
  };

  const handleAddAdmin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = newAdminEmail.trim().toLowerCase();
    const result = await mutate(
      'admin-add',
      'POST',
      { type: 'ADMIN_EMAIL', email: normalized },
      `Added ${normalized} to the admin allowlist.`
    );
    if (result) setNewAdminEmail('');
  };

  const handleOrphanCleanup = async () => {
    setCleanupBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/media/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minAgeHours: 24 }),
      });
      const result = (await response.json()) as {
        storageBackend?: string;
        scanned?: number;
        orphaned?: number;
        deleted?: number;
        freedBytes?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not run media cleanup.');
      }
      setCleanupReport({
        storageBackend: result.storageBackend ?? 'inline',
        scanned: result.scanned ?? 0,
        orphaned: result.orphaned ?? 0,
        deleted: result.deleted ?? 0,
        freedBytes: result.freedBytes ?? 0,
      });
      setMessage(
        `Scanned ${result.scanned ?? 0} media file(s); removed ${result.deleted ?? 0} orphaned upload(s).`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Media cleanup failed.');
    } finally {
      setCleanupBusy(false);
    }
  };

  const subTabs: Array<{ id: SubTab; label: string; icon: typeof BarChart2 }> = [
    { id: 'poll', label: 'Daily Poll', icon: BarChart2 },
    { id: 'updates', label: 'Campus Updates', icon: Megaphone },
    { id: 'blitz', label: 'Fact or Cap', icon: Zap },
    { id: 'codes', label: 'Promo Codes', icon: Ticket },
    { id: 'schools', label: 'Schools', icon: GraduationCap },
    { id: 'moderation', label: 'Moderation & Admins', icon: ShieldAlert },
  ];

  const pendingReportsCount = mistakeReports.filter((report) => report.status === 'PENDING').length;

  return (
    <div className="space-y-4">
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

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Community and promos sections">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const selected = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSubTab(tab.id)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold ${
                  selected ? palette.selected : `${palette.surface} ${palette.secondary}`
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
                {tab.id === 'moderation' && pendingReportsCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 tabular-nums">
                    {pendingReportsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          aria-label="Refresh community data"
          className={`shrink-0 rounded-lg border p-2 ${palette.control} disabled:opacity-50`}
        >
          <RotateCcw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {loading && polls.length === 0 && blitzCards.length === 0 && schools.length === 0 && (
        <p className={`flex items-center gap-2 text-xs ${palette.secondary}`}>
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading community and promos…
        </p>
      )}

      {subTab === 'poll' && (
        <div className="space-y-4">
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Daily Campus Pulse poll</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>
              Create or update the poll for a Jotta day key (resets daily at 8:00 AM WAT). Today is {todayKey || 'loading'}.
            </p>
            <form onSubmit={handlePollSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Jotta day key
                  <input
                    required
                    pattern="\d{4}-\d{2}-\d{2}"
                    value={pollDayKey}
                    onChange={(event) => setPollDayKey(event.target.value)}
                    placeholder="YYYY-MM-DD"
                    className={`${fieldClass} font-mono`}
                  />
                </label>
                <label className={`text-xs font-semibold sm:col-span-2 ${palette.secondary}`}>
                  Poll question
                  <input
                    required
                    minLength={3}
                    maxLength={300}
                    value={pollQuestion}
                    onChange={(event) => setPollQuestion(event.target.value)}
                    placeholder="Be honest: Have you opened any lecture note this week?"
                    className={fieldClass}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${palette.secondary}`}>Options (2 to 5)</span>
                  {pollOptions.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((current) => [...current, { label: '', baseVotes: 0 }])}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${palette.control}`}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add option
                    </button>
                  )}
                </div>
                {pollOptions.map((option, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      value={option.label}
                      onChange={(event) =>
                        setPollOptions((current) =>
                          current.map((item, idx) => (idx === index ? { ...item, label: event.target.value } : item))
                        )
                      }
                      maxLength={160}
                      placeholder={`Option ${index + 1}`}
                      className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm ${palette.input}`}
                    />
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={`Base votes for option ${index + 1}`}
                      value={option.baseVotes}
                      onChange={(event) =>
                        setPollOptions((current) =>
                          current.map((item, idx) =>
                            idx === index ? { ...item, baseVotes: Math.max(0, Number(event.target.value) || 0) } : item
                          )
                        )
                      }
                      className={`w-24 rounded-xl border px-3 py-2 text-sm tabular-nums ${palette.input}`}
                      placeholder="Seed"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remove option ${index + 1}`}
                        onClick={() => setPollOptions((current) => current.filter((_, idx) => idx !== index))}
                        className="rounded-xl border border-rose-500/30 px-2.5 text-rose-600"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={workingKey === 'poll'}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.button}`}
              >
                {workingKey === 'poll' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save daily poll
              </button>
            </form>
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-sm font-bold">Recent polls</h3>
            <div className="mt-3 space-y-2.5">
              {polls.length === 0 && <p className={`text-xs ${palette.secondary}`}>No polls saved yet.</p>}
              {polls.map((poll) => (
                <article key={poll.id} className={`rounded-xl border p-3 ${palette.control}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${palette.accentBadge}`}>
                        {poll.jottaDayKey}
                      </span>
                      <p className="mt-1.5 text-sm font-semibold">{poll.question}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => loadPollIntoForm(poll)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${palette.surface}`}
                      >
                        Edit
                      </button>
                      {confirmDeletePollId === poll.id ? (
                        <>
                          <button
                            type="button"
                            disabled={workingKey === `poll-del-${poll.id}`}
                            onClick={() => void handleDeletePoll(poll)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                          >
                            {workingKey === `poll-del-${poll.id}` && (
                              <LoaderCircle className="h-3 w-3 animate-spin" />
                            )}
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePollId(null)}
                            className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${palette.surface}`}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete poll for ${poll.jottaDayKey}`}
                          onClick={() => setConfirmDeletePollId(poll.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {poll.options.map((opt, idx) => (
                      <span key={`${poll.id}-${idx}`} className={`rounded-lg border px-2 py-1 text-xs ${palette.surface} ${palette.secondary}`}>
                        {opt.label} <strong className={`tabular-nums ${palette.primary}`}>({opt.baseVotes})</strong>
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'blitz' && (
        <div className="space-y-4">
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Add Fact or Cap card</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>New cards appear immediately in the daily study blitz when active.</p>
            <form onSubmit={handleBlitzSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Course / topic tag
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={cardTag}
                    onChange={(event) => setCardTag(event.target.value)}
                    placeholder="PUH 101 · Epidemiology"
                    className={fieldClass}
                  />
                </label>
                <div className={`text-xs font-semibold ${palette.secondary}`}>
                  Correct answer
                  <div className="mt-1.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCardIsFact(true)}
                      className={`flex-1 rounded-xl border px-3 py-2.5 text-xs font-bold ${
                        cardIsFact ? palette.selected : palette.control
                      }`}
                    >
                      Fact (True)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCardIsFact(false)}
                      className={`flex-1 rounded-xl border px-3 py-2.5 text-xs font-bold ${
                        !cardIsFact ? palette.selected : palette.control
                      }`}
                    >
                      Cap (False)
                    </button>
                  </div>
                </div>
              </div>

              <label className={`block text-xs font-semibold ${palette.secondary}`}>
                Statement
                <textarea
                  required
                  minLength={5}
                  maxLength={400}
                  rows={2}
                  value={cardStatement}
                  onChange={(event) => setCardStatement(event.target.value)}
                  placeholder="Write a clear exam-style claim students will judge as Fact or Cap."
                  className={`${fieldClass} resize-y`}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Message when correct
                  <input
                    required
                    minLength={2}
                    maxLength={300}
                    value={cardRightMsg}
                    onChange={(event) => setCardRightMsg(event.target.value)}
                    placeholder="Sharp! Here is why that holds."
                    className={fieldClass}
                  />
                </label>
                <label className={`text-xs font-semibold ${palette.secondary}`}>
                  Message when wrong
                  <input
                    required
                    minLength={2}
                    maxLength={300}
                    value={cardWrongMsg}
                    onChange={(event) => setCardWrongMsg(event.target.value)}
                    placeholder="Common trap — remember the distinction."
                    className={fieldClass}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={workingKey === 'blitz-create'}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.button}`}
              >
                {workingKey === 'blitz-create' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add card
              </button>
            </form>
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-sm font-bold">Existing cards ({blitzCards.length})</h3>
            <div className="mt-3 space-y-2.5">
              {blitzCards.length === 0 && <p className={`text-xs ${palette.secondary}`}>No Fact or Cap cards yet.</p>}
              {blitzCards.map((card) => (
                <article key={card.id} className={`rounded-xl border p-3 ${palette.control}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${palette.accentBadge}`}>
                        {card.tag}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${card.isFact ? palette.limeBadge : 'border-rose-500/30 bg-rose-500/10 text-rose-600'}`}>
                        {card.isFact ? 'FACT' : 'CAP'}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${card.isActive ? palette.selected : `${palette.surface} ${palette.secondary}`}`}>
                        {card.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(workingKey)}
                        onClick={() =>
                          void mutate(
                            `blitz-toggle-${card.id}`,
                            'PATCH',
                            { type: 'BLITZ_CARD', id: card.id, isActive: !card.isActive },
                            card.isActive ? 'Card paused.' : 'Card activated.'
                          )
                        }
                        className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.surface}`}
                      >
                        {card.isActive ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                        {card.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(workingKey)}
                        aria-label="Delete Fact or Cap card"
                        onClick={() =>
                          void mutate(
                            `blitz-del-${card.id}`,
                            'DELETE',
                            { type: 'BLITZ_CARD', id: card.id },
                            'Fact or Cap card deleted.'
                          )
                        }
                        className="rounded-lg border border-rose-500/30 p-1.5 text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-sm font-semibold">{card.statement}</p>
                  <div className={`mt-2 grid gap-1 text-xs sm:grid-cols-2 ${palette.secondary}`}>
                    <p>Right: <span className={palette.primary}>{card.rightMsg}</span></p>
                    <p>Wrong: <span className={palette.primary}>{card.wrongMsg}</span></p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'codes' && (
        <div className="space-y-4">
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Mint promo & ambassador codes</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>Generate unique single-use JOTTA codes for giveaways or campus ambassadors.</p>
            <form onSubmit={handleMintCodes} className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Quantity (1–20)
                <input
                  type="number"
                  required
                  min={1}
                  max={20}
                  step={1}
                  value={codeCount}
                  onChange={(event) => setCodeCount(Number(event.target.value))}
                  className={`${fieldClass} tabular-nums`}
                />
              </label>
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Pass duration (days)
                <input
                  type="number"
                  required
                  min={1}
                  max={365}
                  step={1}
                  value={codeDays}
                  onChange={(event) => setCodeDays(Number(event.target.value))}
                  className={`${fieldClass} tabular-nums`}
                />
              </label>
              <div className={`text-xs font-semibold ${palette.secondary}`}>
                Presets
                <div className="mt-1.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCodeDays(30)}
                    className={`flex-1 rounded-xl border px-3 py-2.5 text-xs font-bold ${
                      codeDays === 30 ? palette.selected : palette.control
                    }`}
                  >
                    30 days
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeDays(150)}
                    className={`flex-1 rounded-xl border px-3 py-2.5 text-xs font-bold ${
                      codeDays === 150 ? palette.selected : palette.control
                    }`}
                  >
                    150 days
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={workingKey === 'codes-mint'}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 sm:col-span-3 sm:justify-self-start ${palette.button}`}
              >
                {workingKey === 'codes-mint' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
                Generate codes
              </button>
            </form>

            {recentCodes.length > 0 && (
              <div className={`mt-4 rounded-xl border p-3 ${palette.control}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold">Newly generated batch ({recentCodes.length})</p>
                  <button
                    type="button"
                    onClick={() => void handleCopy(recentCodes.join('\n'), 'batch')}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${palette.surface}`}
                  >
                    {copiedCode === 'batch' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode === 'batch' ? 'Copied' : 'Copy all'}
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {recentCodes.map((code) => (
                    <span key={code} className={`rounded-lg border px-2 py-1 font-mono text-xs font-bold ${palette.surface} ${palette.accent}`}>
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-sm font-bold">Latest access codes ({accessCodes.length})</h3>
            <div className="mt-3 space-y-2">
              {accessCodes.length === 0 && <p className={`text-xs ${palette.secondary}`}>No access codes found.</p>}
              {accessCodes.map((item) => (
                <article key={item.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${palette.control}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold">{item.code}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.used ? `${palette.surface} ${palette.secondary}` : palette.selected}`}>
                        {item.used ? 'Used' : 'Unused'}
                      </span>
                      <span className={`text-xs tabular-nums ${palette.secondary}`}>{item.days} days</span>
                    </div>
                    <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                      Created {formatDate(item.createdAt)}
                      {item.used && item.usedAt ? ` · Used ${formatDate(item.usedAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.code, item.id)}
                      className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${palette.surface}`}
                    >
                      {copiedCode === item.id ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                      {copiedCode === item.id ? 'Copied' : 'Copy'}
                    </button>
                    {!item.used && (
                      <button
                        type="button"
                        disabled={Boolean(workingKey)}
                        aria-label={`Delete unused code ${item.code}`}
                        onClick={() =>
                          void mutate(
                            `code-del-${item.id}`,
                            'DELETE',
                            { type: 'ACCESS_CODE', id: item.id },
                            `Deleted code ${item.code}.`
                          )
                        }
                        className="rounded-lg border border-rose-500/30 p-1.5 text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'schools' && (
        <div className="space-y-4">
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Add a university</h2>
            <form onSubmit={handleSchoolCreate} className="mt-4 grid gap-3 sm:grid-cols-4">
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Short name
                <input
                  required
                  minLength={2}
                  maxLength={16}
                  value={schoolShortName}
                  onChange={(event) => setSchoolShortName(event.target.value.toUpperCase())}
                  placeholder="ABU"
                  className={`${fieldClass} font-mono uppercase`}
                />
              </label>
              <label className={`text-xs font-semibold sm:col-span-2 ${palette.secondary}`}>
                Full university name
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={schoolFullName}
                  onChange={(event) => setSchoolFullName(event.target.value)}
                  placeholder="Ahmadu Bello University, Zaria"
                  className={fieldClass}
                />
              </label>
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Starting points
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={schoolPoints}
                  onChange={(event) => setSchoolPoints(Number(event.target.value))}
                  className={`${fieldClass} tabular-nums`}
                />
              </label>
              <button
                type="submit"
                disabled={workingKey === 'school-create'}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 sm:col-span-4 sm:justify-self-start ${palette.button}`}
              >
                {workingKey === 'school-create' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add school
              </button>
            </form>
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h3 className="font-heading text-sm font-bold">Campus Wars schools ({schools.length})</h3>
            <div className="mt-3 space-y-2">
              {schools.length === 0 && <p className={`text-xs ${palette.secondary}`}>No schools found.</p>}
              {schools.map((school, index) => (
                <article key={school.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${palette.control}`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`font-heading text-sm font-bold tabular-nums ${palette.accent}`}>#{index + 1}</span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">{school.shortName}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${school.isActive ? palette.selected : `${palette.surface} ${palette.secondary}`}`}>
                          {school.isActive ? 'Active' : 'Hidden'}
                        </span>
                      </div>
                      <p className={`truncate text-xs ${palette.secondary}`}>{school.fullName}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={`Points for ${school.shortName}`}
                      value={pointDrafts[school.id] ?? String(school.points)}
                      onChange={(event) =>
                        setPointDrafts((current) => ({ ...current, [school.id]: event.target.value }))
                      }
                      className={`w-28 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums ${palette.input}`}
                    />
                    <button
                      type="button"
                      disabled={Boolean(workingKey)}
                      onClick={() => void handleSchoolPointsSave(school)}
                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(workingKey)}
                      onClick={() =>
                        void mutate(
                          `school-toggle-${school.id}`,
                          'PATCH',
                          { type: 'SCHOOL', id: school.id, isActive: !school.isActive },
                          school.isActive ? `${school.shortName} hidden.` : `${school.shortName} activated.`
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.surface}`}
                    >
                      {school.isActive ? 'Hide' : 'Activate'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'moderation' && (
        <div className="space-y-4">
          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Mistake reports ({mistakeReports.length})</h2>
            <div className="mt-3 space-y-2.5">
              {mistakeReports.length === 0 && <p className={`text-xs ${palette.secondary}`}>No mistake reports yet.</p>}
              {mistakeReports.map((report) => (
                <article key={report.id} className={`rounded-xl border p-3 ${palette.control}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${palette.accentBadge}`}>
                          {report.topic.course.code}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          report.status === 'PENDING'
                            ? palette.limeBadge
                            : report.status === 'FIXED'
                              ? palette.selected
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-600'
                        }`}>
                          {report.status}
                        </span>
                        <span className={`text-xs ${palette.secondary}`}>{report.reason.replace(/_/g, ' ')} · Page {report.pageIndex + 1}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold">{report.topic.title}</p>
                      {report.note && <p className={`mt-1 text-xs ${palette.secondary}`}>{report.note}</p>}
                      <p className={`mt-1 text-[11px] ${palette.secondary}`}>
                        Reported by {report.user.email} · {formatDate(report.createdAt)}
                      </p>
                    </div>
                    {report.status === 'PENDING' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(workingKey)}
                          onClick={() =>
                            void mutate(
                              `report-fix-${report.id}`,
                              'PATCH',
                              { type: 'MISTAKE_REPORT', id: report.id, status: 'FIXED' },
                              'Mistake report marked fixed.'
                            )
                          }
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                        >
                          Mark Fixed
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(workingKey)}
                          onClick={() =>
                            void mutate(
                              `report-rej-${report.id}`,
                              'PATCH',
                              { type: 'MISTAKE_REPORT', id: report.id, status: 'REJECTED' },
                              'Mistake report rejected.'
                            )
                          }
                          className="rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-bold text-rose-600 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Latest Campus Yard posts ({yardMessages.length})</h2>
            <div className="mt-3 space-y-2">
              {yardMessages.length === 0 && <p className={`text-xs ${palette.secondary}`}>No active Campus Yard messages.</p>}
              {yardMessages.map((post) => (
                <article key={post.id} className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${palette.control}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold">@{post.nickname}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${palette.accentBadge}`}>
                        {post.schoolShort} · {post.level}
                      </span>
                      <span className={`text-[11px] tabular-nums ${palette.secondary}`}>
                        {post.likes} likes · {formatDate(post.createdAt)}
                      </span>
                    </div>
                    {post.content && (
                      <p className={`mt-1.5 break-words text-sm ${palette.primary}`}>{post.content}</p>
                    )}
                    {post.imageUrl && (
                      <img
                        src={post.imageUrl}
                        alt={`Attached campus photo by @${post.nickname}`}
                        className="mt-2 max-h-40 rounded-lg border border-black/10 object-cover"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(workingKey)}
                    aria-label={`Delete post by ${post.nickname}`}
                    onClick={() =>
                      void mutate(
                        `yard-del-${post.id}`,
                        'PATCH',
                        { type: 'YARD_DELETE', id: post.id },
                        'Campus Yard post removed.'
                      )
                    }
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-bold text-rose-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                  <HardDrive className={`h-4 w-4 ${palette.accent}`} aria-hidden="true" />
                  Media Storage &amp; Orphan Cleanup
                </h2>
                <p className={`mt-1 text-xs ${palette.secondary}`}>
                  Automatically stores photos, voice notes, and audio in configured object storage (S3/R2, Vercel Blob, or Cloudinary) and purges unreferenced uploads older than 24h.
                </p>
              </div>
              <button
                type="button"
                disabled={cleanupBusy}
                onClick={() => void handleOrphanCleanup()}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50 ${palette.button}`}
              >
                {cleanupBusy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {cleanupBusy ? 'Scanning…' : 'Clean Orphaned Media'}
              </button>
            </div>
            {cleanupReport && (
              <div className={`mt-3 grid grid-cols-2 gap-2 rounded-xl border p-3 text-xs sm:grid-cols-4 ${palette.control}`}>
                <div>
                  <span className={palette.secondary}>Backend</span>
                  <p className="mt-0.5 font-mono font-bold uppercase">{cleanupReport.storageBackend}</p>
                </div>
                <div>
                  <span className={palette.secondary}>Scanned</span>
                  <p className="mt-0.5 font-bold tabular-nums">{cleanupReport.scanned}</p>
                </div>
                <div>
                  <span className={palette.secondary}>Removed</span>
                  <p className="mt-0.5 font-bold tabular-nums">{cleanupReport.deleted}</p>
                </div>
                <div>
                  <span className={palette.secondary}>Freed</span>
                  <p className="mt-0.5 font-bold tabular-nums">{Math.max(0, Math.round(cleanupReport.freedBytes / 1024))} KB</p>
                </div>
              </div>
            )}
          </section>

          <section className={`rounded-2xl border p-4 ${palette.surface}`}>
            <h2 className="font-heading text-base font-bold">Admin &amp; Lecturer Allowlist ({admins.length})</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>
              Trusted lecturers, editors, and moderators listed here can sign in with Google to curate courses and review reports. You cannot remove your own email.
            </p>
            <form onSubmit={handleAddAdmin} className="mt-3 flex flex-wrap gap-2">
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(event) => setNewAdminEmail(event.target.value)}
                placeholder="teammate@example.com"
                className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm ${palette.input}`}
              />
              <button
                type="submit"
                disabled={workingKey === 'admin-add'}
                className={`flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 ${palette.button}`}
              >
                {workingKey === 'admin-add' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Add admin
              </button>
            </form>

            <div className="mt-3 space-y-2">
              {admins.length === 0 && <p className={`text-xs ${palette.secondary}`}>No allowlisted admins returned.</p>}
              {admins.map((entry) => {
                const isSelf =
                  Boolean(currentAdminEmail) &&
                  entry.email.trim().toLowerCase() === currentAdminEmail?.trim().toLowerCase();
                return (
                  <div key={entry.email} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${palette.control}`}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {entry.email}
                        {isSelf && (
                          <span className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold ${palette.selected}`}>
                            You
                          </span>
                        )}
                      </p>
                      <p className={`text-[11px] ${palette.secondary}`}>Added {formatDate(entry.addedAt)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isSelf || Boolean(workingKey)}
                      onClick={() =>
                        void mutate(
                          `admin-del-${entry.email}`,
                          'DELETE',
                          { type: 'ADMIN_EMAIL', email: entry.email },
                          `Removed ${entry.email} from admin allowlist.`
                        )
                      }
                      className="flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-xs font-bold text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {subTab === 'updates' && (
        <CampusUpdatesManager isDarkMode={isDarkMode} schools={schools} />
      )}
    </div>
  );
}
