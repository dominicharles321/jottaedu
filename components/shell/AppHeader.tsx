'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, Check, ChevronDown, Lock, Moon, School as SchoolIcon, Sun, UserRound } from 'lucide-react';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { formatCampusTickerMeta } from '@/lib/yard/dmToast';
import type { CurrentUser, School } from './types';

interface AppHeaderProps {
  isDarkMode: boolean;
  selectedSchool: School;
  sortedSchools?: School[];
  currentUser: CurrentUser | null;
  isSignedIn: boolean;
  authLoading?: boolean;
  sessionEmail?: string | null;
  streakDays?: number;
  userPoints?: number;
  unreadNotifications?: number;
  showCampusWarsTicker?: boolean;
  headerPillText?: string;
  headerPillTone?: 'cyan' | 'violet';
  onOpenSchoolPicker: () => void;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onOpenSignIn: () => void;
  onOpenCampusWars?: () => void;
  onToggleTheme: () => void;
}


export function AppHeader({
  isDarkMode,
  selectedSchool,
  sortedSchools = [],
  currentUser,
  isSignedIn,
  authLoading = false,
  userPoints = 1280,
  unreadNotifications = 0,
  showCampusWarsTicker = true,
  headerPillText,
  headerPillTone = 'cyan',
  onOpenSchoolPicker,
  onOpenNotifications,
  onOpenProfile,
  onOpenSignIn,
  onOpenCampusWars,
  onToggleTheme,
}: AppHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [tickerIdx, setTickerIdx] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const tickerSchools = sortedSchools.length > 0 ? sortedSchools : [selectedSchool];
  const safeTickerIdx = tickerSchools.length > 0 ? tickerIdx % tickerSchools.length : 0;
  const activeTickerSchool = tickerSchools[safeTickerIdx] ?? selectedSchool;
  const leaderPoints = tickerSchools[0]?.points ?? 0;
  const activeTickerMeta = formatCampusTickerMeta({
    rankIndex: safeTickerIdx,
    points: activeTickerSchool.points,
    leaderPoints,
  });

  // Smooth live Campus Wars ticker rotation (pauses when tab is hidden)
  useEffect(() => {
    if (!showCampusWarsTicker || tickerSchools.length <= 1) return;
    let timer: number | undefined;

    const start = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = window.setInterval(() => {
        if (document.hidden) return;
        setTickerIdx((prev) => (prev + 1) % tickerSchools.length);
      }, 3600);
    };

    const handleVisibility = () => {
      if (document.hidden && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      } else if (!document.hidden && timer === undefined) {
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [showCampusWarsTicker, tickerSchools.length]);

  // Close theme/account menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [menuOpen]);

  const handleNextTicker = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (tickerSchools.length <= 1) return;
    setTickerIdx((prev) => (prev + 1) % tickerSchools.length);
  };

  const displayXp = currentUser?.profile ? userPoints : Math.max(userPoints, 0);

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] jotta-sheen-surface">
      {/* Row 1: Tappable Jotta Brand (opens Profile) + XP Pill | Sign in + Theme Dropdown */}
      <div className="flex h-[50px] w-full items-center justify-between gap-1.5 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={isSignedIn ? onOpenProfile : onOpenSignIn}
            aria-label={isSignedIn ? 'Jotta — Open your profile' : 'Jotta — Sign in'}
            className="jotta-press flex shrink-0 items-center gap-1.5 rounded-full py-1 pr-1.5 text-left transition-opacity hover:opacity-90"
          >
            <span
              className="jotta-ring-cyan flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[10px] font-extrabold text-[var(--accent-cyan-fg)]"
              aria-hidden="true"
            >
              {isSignedIn && currentUser?.profile?.nickname
                ? currentUser.profile.nickname.charAt(0).toUpperCase()
                : 'J'}
            </span>
            <span className="font-heading text-[18px] font-extrabold leading-none tracking-[-0.025em] text-[var(--text-primary)]">
              Jotta
            </span>
          </button>

          <button
            type="button"
            onClick={headerPillText ? undefined : isSignedIn ? onOpenProfile : onOpenSignIn}
            aria-label={
              headerPillText
                ? headerPillText
                : isSignedIn
                  ? `${displayXp} XP — Open profile`
                  : 'Sign in to earn XP'
            }
            className={`inline-flex h-7 max-w-[120px] shrink items-center truncate rounded-full border px-2 text-[11px] font-semibold leading-none tabular-nums transition-opacity hover:opacity-90 ${
              !isSignedIn && headerPillText ? 'hidden min-[400px]:inline-flex' : ''
            } ${
              headerPillTone === 'violet'
                ? 'border-[var(--accent-violet)]/60 bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                : 'border-[var(--accent-cyan)]/75 bg-[var(--accent-cyan-tint)] font-heading font-bold text-[var(--accent-cyan)]'
            }`}
          >
            <span className="truncate">{headerPillText ?? `${displayXp.toLocaleString()} XP`}</span>
          </button>
        </div>

        {/* Right: Visible Sign in / Sign up button (only once confirmed signed out) + Theme dropdown pill */}
        <div className="flex shrink-0 items-center gap-1.5">
          {!isSignedIn && !authLoading && (
            <button
              type="button"
              onClick={onOpenSignIn}
              className="jotta-btn-cyan inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-full px-3 font-heading text-[12px] font-extrabold leading-none tracking-[-0.01em] whitespace-nowrap transition-opacity hover:opacity-95 active:scale-[0.98]"
            >
              Sign in
            </button>
          )}

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={`Appearance: ${isDarkMode ? 'Midnight' : 'Daylight'}`}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-[12px] border-[1.5px] px-2.5 text-[12px] font-semibold transition-colors"
              style={{
                backgroundColor: 'var(--dropdown-bar-bg)',
                color: 'var(--dropdown-bar-fg)',
                borderColor: isDarkMode ? 'var(--border-hairline)' : 'var(--accent-cyan)',
              }}
            >
              <span className="whitespace-nowrap">{isDarkMode ? 'Midnight' : 'Daylight'}</span>
              {unreadNotifications > 0 && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[var(--accent-cyan)]"
                  aria-hidden="true"
                />
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 opacity-80 transition-transform duration-150 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={2.2}
              />
            </button>

          {menuOpen && (
            <div
              role="menu"
              className="jotta-dropdown-in absolute right-0 top-[calc(100%+6px)] z-50 w-[196px] overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 jotta-sheen-surface"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (!isDarkMode) onToggleTheme();
                  setMenuOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-between px-3.5 text-left text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Moon className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
                  Midnight
                </span>
                {isDarkMode && <Check className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.4} />}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (isDarkMode) onToggleTheme();
                  setMenuOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-between px-3.5 text-left text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Sun className="h-4 w-4 text-[var(--accent-violet)]" strokeWidth={2} />
                  Daylight
                </span>
                {!isDarkMode && <Check className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.4} />}
              </button>

              <div className="my-1 border-t border-[var(--border-hairline)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSchoolPicker();
                }}
                className="flex min-h-[40px] w-full items-center justify-between px-3.5 text-left text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]"
              >
                <span className="inline-flex items-center gap-2">
                  <SchoolIcon className="h-3.5 w-3.5" strokeWidth={2} />
                  Campus
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-violet)]">
                  {currentUser?.profile && <Lock className="h-3 w-3" strokeWidth={2.2} />}
                  {selectedSchool.short}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenNotifications();
                }}
                className="flex min-h-[40px] w-full items-center justify-between px-3.5 text-left text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-3.5 w-3.5" strokeWidth={2} />
                  Notifications
                </span>
                {unreadNotifications > 0 && (
                  <span className="rounded-full bg-[var(--accent-cyan)] px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums text-[var(--accent-cyan-fg)]">
                    {unreadNotifications}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  if (isSignedIn) onOpenProfile();
                  else onOpenSignIn();
                }}
                className="flex min-h-[40px] w-full items-center gap-2 px-3.5 text-left text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)] hover:text-[var(--text-primary)]"
              >
                <UserRound className="h-3.5 w-3.5" strokeWidth={2} />
                {isSignedIn ? 'Profile & Stats' : 'Sign in / Sign up'}
              </button>

              <PWAInstallButton variant="menuitem" onAction={() => setMenuOpen(false)} />

              <div className="my-1 border-t border-[var(--border-hairline)]" />

              <div className="flex items-center justify-between px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                <Link
                  href="/terms"
                  onClick={() => setMenuOpen(false)}
                  className="hover:text-[var(--accent-cyan)]"
                >
                  Terms
                </Link>
                <Link
                  href="/privacy"
                  onClick={() => setMenuOpen(false)}
                  className="hover:text-[var(--accent-cyan)]"
                >
                  Privacy
                </Link>
                <Link
                  href="/rules"
                  onClick={() => setMenuOpen(false)}
                  className="hover:text-[var(--accent-cyan)]"
                >
                  Rules
                </Link>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Row 2: Live Rotating Campus Wars Ticker */}
      {showCampusWarsTicker && (
        <div className="flex h-[44px] w-full items-center justify-between gap-1.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3">
          <div
            role="button"
            tabIndex={0}
            onClick={() => (onOpenCampusWars ? onOpenCampusWars() : onOpenSchoolPicker())}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (onOpenCampusWars) onOpenCampusWars();
                else onOpenSchoolPicker();
              }
            }}
            aria-label={`Campus Wars rank ${safeTickerIdx + 1} ${activeTickerSchool.short} ${activeTickerSchool.points.toLocaleString()} points`}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 overflow-hidden"
          >
            <span className="inline-flex h-6 shrink-0 items-center rounded-full border border-[var(--accent-violet)]/60 bg-[var(--accent-violet-tint)] px-2 text-[10.5px] font-bold leading-none text-[var(--accent-violet)]">
              Wars
            </span>

            <div
              key={`${activeTickerSchool.id}-${safeTickerIdx}`}
              className="jotta-ticker-in flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[12px] tabular-nums"
            >
              <span className="shrink-0 font-extrabold text-[var(--accent-cyan)]">
                #{safeTickerIdx + 1}
              </span>
              <span className="shrink-0 font-heading font-extrabold text-[var(--text-primary)]">
                {activeTickerSchool.short}
              </span>
              <span className="truncate font-medium text-[var(--text-secondary)]">
                {activeTickerSchool.points.toLocaleString()} pts
              </span>
              <span className="shrink-0 font-bold text-[var(--accent-positive)]">
                {activeTickerMeta}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNextTicker}
            aria-label="Show next ranked university"
            className="jotta-press inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 text-[11px] font-bold text-[var(--text-primary)] hover:border-[var(--accent-cyan)]/60"
          >
            Next
          </button>
        </div>
      )}
    </header>
  );
}
