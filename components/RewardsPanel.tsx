'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { AvatarCircle } from '@/components/profile/AvatarCircle';
import { getMonthKey, shiftMonthKey } from '@/lib/rewards';

interface PublicLeaderboardRow {
  rank: number;
  userId: string;
  nickname: string;
  schoolShort: string;
  level: string;
  avatarUrl: string | null;
  hasActivePass: boolean;
  verifiedReferrals: number;
  distinctUpvotes: number;
  distinctReplies: number;
  score: number;
  suggestedAmountKobo: number | null;
  payoutStatus: 'PAID' | 'PENDING' | null;
}

interface PublicRewardsPayload {
  monthKey: string;
  monthLabel: string;
  isPublished: boolean;
  poolKobo: number | null;
  winnerCount: number;
  splits: Array<{ rank: number; percent: number; amountKobo: number }>;
  note: string;
  leaderboard: PublicLeaderboardRow[];
  me: {
    rank: number | null;
    score: number;
    hasActivePass: boolean;
    verifiedReferrals: number;
    signupReferrals: number;
    distinctUpvotes: number;
    distinctReplies: number;
    helpfulPosts: number;
    payoutStatus: 'PAID' | 'PENDING' | null;
    payoutAmountKobo: number | null;
  } | null;
}

function formatNaira(kobo: number): string {
  const naira = Math.round(kobo) / 100;
  return `₦${naira.toLocaleString('en-NG', {
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function RewardsPanel({ isSignedIn }: { isSignedIn: boolean }) {
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey());
  const [data, setData] = useState<PublicRewardsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRewards = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/rewards?month=${encodeURIComponent(targetMonth)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as PublicRewardsPayload & { error?: string };
      if (!res.ok) throw new Error(json.error ?? 'Could not load rewards.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load rewards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRewards(monthKey);
  }, [loadRewards, monthKey]);

  return (
    <div className="space-y-3 pb-4">
      {/* Pool Hero Card */}
      <section className="rounded-[20px] border border-[var(--accent-cyan)]/40 bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-violet)]/60 bg-[var(--accent-violet-tint)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--accent-violet)]">
            <Trophy className="h-3.5 w-3.5" />
            Monthly Rewards Pool
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              aria-label="Previous month"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[82px] text-center text-[11px] font-bold text-[var(--text-secondary)]">
              {data?.monthLabel?.split(' ')[0] ?? monthKey}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              aria-label="Next month"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
            Loading pool &amp; leaderboard…
          </div>
        ) : error ? (
          <p className="mt-3 text-xs font-medium text-rose-500">{error}</p>
        ) : (
          <>
            <h2 className="mt-3 font-heading text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
              {data?.isPublished && data.poolKobo !== null
                ? formatNaira(data.poolKobo)
                : 'Locks at month-end'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {data?.isPublished && data.poolKobo !== null
                ? `Published safe pool for ${data.monthLabel} · Top ${data.winnerCount} verified contributors.`
                : `Top ${data?.winnerCount ?? 3} helpful contributors share a slice of verified net Pass revenue after ${data?.monthLabel ?? monthKey} closes.`}
            </p>

            {data?.isPublished && data.splits.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {data.splits.map((s) => (
                  <span
                    key={s.rank}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 py-1 text-[11px] font-bold tabular-nums text-[var(--text-primary)]"
                  >
                    <span className="text-[var(--accent-cyan)]">#{s.rank}</span>
                    {formatNaira(s.amountKobo)}
                  </span>
                ))}
              </div>
            )}

            {data?.note && (
              <p className="mt-2.5 rounded-xl bg-[var(--bg-surface-sub)] px-3 py-2 text-[11.5px] text-[var(--text-secondary)]">
                {data.note}
              </p>
            )}
          </>
        )}
      </section>

      {/* Signed-in Student Progress */}
      {isSignedIn && data?.me && (
        <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--accent-cyan)]" />
              Your Progress
            </h3>
            {data.me.payoutStatus === 'PAID' && data.me.payoutAmountKobo !== null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-positive-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--accent-positive)]">
                <CheckCircle2 className="h-3 w-3" />
                Paid {formatNaira(data.me.payoutAmountKobo)}
              </span>
            ) : data.me.hasActivePass ? (
              <span className="rounded-full bg-[var(--accent-positive-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--accent-positive)]">
                Pass Active
              </span>
            ) : (
              <span className="rounded-full bg-[var(--bg-surface-sub)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--text-secondary)]">
                No Pass Yet
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[var(--bg-surface-sub)] p-2">
              <p className="font-heading text-base font-extrabold tabular-nums text-[var(--accent-cyan)]">
                {data.me.rank ? `#${data.me.rank}` : '—'}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Rank</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-surface-sub)] p-2">
              <p className="font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {data.me.score}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Pts</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-surface-sub)] p-2">
              <p className="font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {data.me.verifiedReferrals}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Paid Refs</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-surface-sub)] p-2">
              <p className="font-heading text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {data.me.distinctUpvotes + data.me.distinctReplies}
              </p>
              <p className="text-[10px] text-[var(--text-secondary)]">Helps</p>
            </div>
          </div>
        </section>
      )}

      {/* Top Contributors Leaderboard */}
      <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <h3 className="font-heading text-sm font-extrabold text-[var(--text-primary)]">
          Top Contributors
        </h3>
        {!data || data.leaderboard.length === 0 ? (
          <p className="mt-3 rounded-xl bg-[var(--bg-surface-sub)] p-4 text-center text-xs text-[var(--text-secondary)]">
            Be the first on the board for {data?.monthLabel ?? monthKey} — post helpful notes, answer questions in The Yard, or refer classmates.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {data.leaderboard.map((row) => (
              <div
                key={row.userId}
                className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`w-5 shrink-0 text-center font-heading text-xs font-extrabold tabular-nums ${
                      row.rank <= (data.winnerCount ?? 3)
                        ? 'text-[var(--accent-cyan)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    #{row.rank}
                  </span>
                  <AvatarCircle
                    src={row.avatarUrl}
                    name={row.nickname}
                    className="h-9 w-9 shrink-0 border border-[var(--accent-cyan)]/60 bg-[var(--bg-surface)] font-heading text-xs font-bold text-[var(--text-primary)]"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-heading text-[13px] font-bold text-[var(--text-primary)]">
                      @{row.nickname}
                    </p>
                    <p className="truncate text-[10.5px] text-[var(--text-secondary)]">
                      {row.schoolShort} · {row.level} · {row.score} {row.score === 1 ? 'pt' : 'pts'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  {row.suggestedAmountKobo !== null && row.suggestedAmountKobo > 0 && (
                    <span className="font-heading text-xs font-extrabold tabular-nums text-[var(--accent-cyan)]">
                      {formatNaira(row.suggestedAmountKobo)}
                    </span>
                  )}
                  {row.payoutStatus === 'PAID' && (
                    <span className="rounded-full bg-[var(--accent-positive-tint)] px-2 py-0.5 text-[9.5px] font-bold text-[var(--accent-positive)]">
                      Paid
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Anti-Cheat Rules */}
      <section className="rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold text-[var(--text-primary)]">
          <ShieldCheck className="h-4 w-4 text-[var(--accent-positive)]" />
          How points work (anti-cheat)
        </h3>
        <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
          <li>• <strong className="text-[var(--text-primary)]">Paid Pass Referral:</strong> +25 pts (after transfer is verified)</li>
          <li>• <strong className="text-[var(--text-primary)]">Signup Referral:</strong> +5 pts (revoked accounts excluded)</li>
          <li>• <strong className="text-[var(--text-primary)]">Distinct Reply:</strong> +3 pts · <strong className="text-[var(--text-primary)]">Upvote:</strong> +2 pts (self-likes ignored)</li>
          <li>• <strong className="text-[var(--text-primary)]">Helpful Posts:</strong> +1 pt each (capped at 15 pts/month to stop spam)</li>
          <li>• Payouts are reviewed manually and sent by bank transfer after month-end.</li>
        </ul>
      </section>
    </div>
  );
}
