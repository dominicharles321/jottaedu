'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  BarChart2,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  GraduationCap,
  Home,
  List,
  LoaderCircle,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  ShieldCheck,
  Sun,
  Volume2,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useAppTheme } from '@/components/ThemeProvider';
import { DeviceLockCard } from '@/components/DeviceLockCard';
import { initSpeechEngine, type SpeechEngine } from '@/lib/reader/listenEngine';
import { renderInlineText } from '@/lib/reader/inlineText';
import { buildPageSpeechText } from '@/lib/reader/speechPages';
import { findNextReadablePageIndex, resolveSwipePageDelta } from '@/lib/reader/readerNavigation';
import {
  extractTopicSubtitle,
  paginateTopic,
  type ReaderPage,
} from '@/lib/reader/paginateTopic';
import { QuizPage } from './QuizPage';
import { isSafeDiagramUrl } from './DiagramViewer';
import {
  LessonBlocks,
  detectAvailableLenses,
  type LessonLens,
} from './LessonBlocks';
import { AskJottaSheet } from './AskJottaSheet';

interface BookReaderProps {
  topicId: string;
  courseId?: string;
  initialShowGist?: boolean;
  onBack: () => void;
}

interface TopicPayload {
  locked: boolean;
  id: string;
  title: string;
  chapter: string;
  isFreePreview: boolean;
  verifiedBy: string | null;
  lockReason?: 'DEVICE_LOCKED' | 'PASS_REQUIRED';
  movesUsed?: number;
  movesRemaining?: number;
  content?: string;
  gistSummary?: string | null;
  sources?: unknown;
  course: { code: string; title: string };
}

type FontSizePreset = 'sm' | 'md' | 'lg';
type ReaderSurface = 'midnight' | 'daylight' | 'paper';
const READER_FONT_KEY = 'jotta-reader-font-v1';
const READER_SURFACE_KEY = 'jotta-reader-surface-v1';
const READER_CONTINUOUS_KEY = 'jotta-reader-continuous-v1';
const OFFLINE_TOPIC_PREFIX = 'jotta-offline-topic:';
const LAST_READ_KEY = 'jotta-last-read-v1';
const COMPLETED_TOPICS_KEY = 'jotta-completed-topics-v1';
const WEAK_SPOTS_KEY = 'jotta-weak-spots-v1';

export function BookReader({ topicId, courseId, initialShowGist = false, onBack }: BookReaderProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const { isDarkMode } = useAppTheme();

  const [topic, setTopic] = useState<TopicPayload | null>(null);
  const [isOfflineCopy, setIsOfflineCopy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [showContents, setShowContents] = useState(false);
  const [showGist, setShowGist] = useState(initialShowGist);
  const [showMenu, setShowMenu] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [fontSize, setFontSize] = useState<FontSizePreset>('md');
  const [readerSurface, setReaderSurface] = useState<ReaderSurface>(
    isDarkMode ? 'midnight' : 'daylight'
  );
  const [activeLens, setActiveLens] = useState<LessonLens>('all');
  const [showAsk, setShowAsk] = useState(false);
  const [askPrompt, setAskPrompt] = useState<string | undefined>(undefined);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState<
    'WRONG_FACT' | 'TYPO' | 'CONFUSING' | 'WRONG_QUIZ' | 'OTHER'
  >('WRONG_FACT');
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState(false);

  // Audio state
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isAudioPaused, setIsAudioPaused] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioSource, setAudioSource] = useState<'gemini' | 'device' | null>(null);
  const [ttsNotice, setTtsNotice] = useState('');
  const [audioSpeed, setAudioSpeed] = useState(1.0);
  const [naturalPacing, setNaturalPacing] = useState(true);
  const [continuousRead, setContinuousRead] = useState(true);
  const [pageTurnDir, setPageTurnDir] = useState<'next' | 'prev' | null>(null);
  const speechRef = useRef<SpeechEngine | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackSessionRef = useRef(0);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const continuousReadRef = useRef(true);
  const currentPageIndexRef = useRef(0);
  const pagesRef = useRef<ReaderPage[]>([]);
  const topicRef = useRef<TopicPayload | null>(null);
  const subtitleRef = useRef('');
  const audioSpeedRef = useRef(1.0);
  const isSignedInRef = useRef(false);

  useEffect(() => {
    try {
      const savedSize = window.localStorage.getItem(READER_FONT_KEY);
      if (savedSize === 'sm' || savedSize === 'md' || savedSize === 'lg') {
        setFontSize(savedSize);
      }
      const savedSurface = window.localStorage.getItem(READER_SURFACE_KEY);
      if (savedSurface === 'midnight' || savedSurface === 'daylight' || savedSurface === 'paper') {
        setReaderSurface(savedSurface);
      }
      const savedContinuous = window.localStorage.getItem(READER_CONTINUOUS_KEY);
      if (savedContinuous === '0' || savedContinuous === 'false') {
        setContinuousRead(false);
        continuousReadRef.current = false;
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    continuousReadRef.current = continuousRead;
  }, [continuousRead]);

  useEffect(() => {
    currentPageIndexRef.current = currentPageIndex;
  }, [currentPageIndex]);

  useEffect(() => {
    audioSpeedRef.current = audioSpeed;
  }, [audioSpeed]);

  useEffect(() => {
    isSignedInRef.current = Boolean(session?.user);
  }, [session?.user]);

  const updateContinuousRead = (next: boolean) => {
    setContinuousRead(next);
    continuousReadRef.current = next;
    try {
      window.localStorage.setItem(READER_CONTINUOUS_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const updateFontSize = (next: FontSizePreset) => {
    setFontSize(next);
    try {
      window.localStorage.setItem(READER_FONT_KEY, next);
    } catch {
      // ignore
    }
  };

  const updateReaderSurface = (next: ReaderSurface) => {
    setReaderSurface(next);
    try {
      window.localStorage.setItem(READER_SURFACE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let active = true;
    let showedCached = false;
    setError('');
    setIsOfflineCopy(false);
    setCurrentPageIndex(0);
    setIsBookmarked(false);
    setIsAudioPaused(false);
    setIsPlayingAudio(false);
    setIsLoadingAudio(false);
    setAudioSource(null);
    setShowGist(initialShowGist);
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }
    speechRef.current?.stop();

    const loadBookmarks = () => {
      try {
        const saved = window.localStorage.getItem('jotta-bookmarks');
        if (saved) {
          const parsed = JSON.parse(saved) as Record<string, number>;
          setIsBookmarked(typeof parsed?.[topicId] === 'number');
        }
      } catch {
        // Ignore malformed bookmark storage.
      }
    };

    // Instant stale-while-revalidate: open cached copy in 0ms while refreshing silently
    try {
      const cachedRaw = window.localStorage.getItem(`${OFFLINE_TOPIC_PREFIX}${topicId}`);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as TopicPayload;
        if (cached && !cached.locked && cached.content) {
          showedCached = true;
          setTopic(cached);
          setLoading(false);
          loadBookmarks();
        }
      }
    } catch {
      // ignore malformed cache
    }

    if (!showedCached) {
      setLoading(true);
      setTopic(null);
    }

    fetch(`/api/topics/${encodeURIComponent(topicId)}`, { cache: 'no-store' })
      .then(async (response) => {
        const data = (await response.json()) as TopicPayload & { error?: string };
        if (!response.ok) {
          throw new Error(data.error ?? 'Could not load this topic.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setTopic(data);
        setIsOfflineCopy(false);
        if (!data.locked && data.content) {
          try {
            window.localStorage.setItem(`${OFFLINE_TOPIC_PREFIX}${topicId}`, JSON.stringify(data));
          } catch {
            // Storage quota full — ignore gracefully.
          }
        }
        loadBookmarks();
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (showedCached) {
          setIsOfflineCopy(true);
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Could not load topic.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialShowGist, topicId]);

  useEffect(() => {
    const engine = initSpeechEngine();
    speechRef.current = engine;
    return () => {
      playbackSessionRef.current += 1;
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      ttsAbortRef.current?.abort();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      engine?.stop();
    };
  }, []);

  useEffect(() => {
    speechRef.current?.setRate(audioSpeed);
    if (audioElRef.current) {
      audioElRef.current.playbackRate = audioSpeed;
    }
  }, [audioSpeed]);

  useEffect(() => {
    speechRef.current?.setNaturalPacing(naturalPacing);
  }, [naturalPacing]);

  const pages: ReaderPage[] = useMemo(() => {
    if (!topic || topic.locked || !topic.content) return [];
    return paginateTopic({
      title: topic.title,
      content: topic.content,
      gistSummary: topic.gistSummary,
      verifiedBy: topic.verifiedBy,
      sources: topic.sources,
    });
  }, [topic]);

  const subtitle = useMemo(() => {
    if (!topic || !topic.content) return '';
    return extractTopicSubtitle({
      title: topic.title,
      content: topic.content,
      gistSummary: topic.gistSummary,
    });
  }, [topic]);

  useEffect(() => {
    pagesRef.current = pages;
    topicRef.current = topic;
    subtitleRef.current = subtitle;
  }, [pages, subtitle, topic]);

  const gistPoints = useMemo(() => {
    if (!topic?.gistSummary?.trim()) return [];
    return topic.gistSummary
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
  }, [topic]);

  const availableLenses = useMemo(
    () => detectAvailableLenses(topic?.content ?? ''),
    [topic?.content]
  );
  const showLensBar =
    availableLenses.hasSimple || availableLenses.hasAcademic || availableLenses.hasExam;

  const readerSurfaceClass =
    readerSurface === 'paper'
      ? 'jotta-reader-paper'
      : readerSurface === 'daylight'
        ? 'jotta-reader-daylight'
        : 'jotta-reader-midnight';

  const totalPages = pages.length;
  const currentPage = pages[currentPageIndex];
  const readingMinutes = currentPage?.readingMinutes ?? 1;

  const getPageSpeechText = (page: ReaderPage | undefined): string => {
    if (!page || !topic) return '';
    return buildPageSpeechText(page, topic.title, subtitle);
  };

  const getLocalTtsClip = (cacheKey: string): string | null => {
    const inMem = ttsCacheRef.current.get(cacheKey);
    if (inMem) return inMem;
    try {
      const fromSession = window.sessionStorage.getItem(`jotta-tts:${cacheKey}`);
      if (fromSession && fromSession.startsWith('data:audio/')) {
        ttsCacheRef.current.set(cacheKey, fromSession);
        return fromSession;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  };

  const saveLocalTtsClip = (cacheKey: string, dataUrl: string) => {
    ttsCacheRef.current.set(cacheKey, dataUrl);
    try {
      // Keep only a tiny recent window in sessionStorage to avoid quota pressure
      if (dataUrl.length < 900_000) {
        window.sessionStorage.setItem(`jotta-tts:${cacheKey}`, dataUrl);
      }
    } catch {
      // Clear stale tts keys if sessionStorage is near capacity and retry once
      try {
        for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
          const k = window.sessionStorage.key(i);
          if (k && k.startsWith('jotta-tts:')) {
            window.sessionStorage.removeItem(k);
          }
        }
        if (dataUrl.length < 900_000) {
          window.sessionStorage.setItem(`jotta-tts:${cacheKey}`, dataUrl);
        }
      } catch {
        // ignore quota errors completely
      }
    }
  };

  // Silent cache-only pre-warm for current and next page (zero Gemini synthesis spend)
  useEffect(() => {
    if (!session?.user || !topic || topic.locked || pages.length === 0) return;
    let active = true;

    const warmPage = async (idx: number) => {
      const page = pages[idx];
      if (!page) return;
      const cacheKey = `${topic.id}:${idx}`;
      if (getLocalTtsClip(cacheKey)) return;
      const text = getPageSpeechText(page);
      if (!text) return;
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, cacheOnly: true }),
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as { cached?: boolean; audioBase64?: string; mimeType?: string };
        if (data.cached && data.audioBase64 && active) {
          saveLocalTtsClip(cacheKey, `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        }
      } catch {
        // ignore background warm failures
      }
    };

    const timer = window.setTimeout(() => {
      void warmPage(currentPageIndex).then(() => {
        if (active && currentPageIndex + 1 < pages.length) {
          void warmPage(currentPageIndex + 1);
        }
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPageIndex, pages, session?.user, topic]);

  // Persist reading position & completion locally + debounced server sync
  useEffect(() => {
    if (!topic || topic.locked || totalPages === 0) return;
    const completed = totalPages > 1 && currentPageIndex >= totalPages - 1;
    const resolvedCourseId = courseId || topic.course.code;
    const lastReadPayload = {
      courseId: resolvedCourseId,
      courseCode: topic.course.code,
      courseTitle: topic.course.title,
      topicId: topic.id,
      topicTitle: topic.title,
      pageIndex: currentPageIndex,
      totalPages,
      completed,
      updatedAt: new Date().toISOString(),
    };

    try {
      window.localStorage.setItem(LAST_READ_KEY, JSON.stringify(lastReadPayload));
      if (completed) {
        const rawCompleted = window.localStorage.getItem(COMPLETED_TOPICS_KEY);
        const list = rawCompleted ? (JSON.parse(rawCompleted) as string[]) : [];
        if (!list.includes(topic.id)) {
          window.localStorage.setItem(
            COMPLETED_TOPICS_KEY,
            JSON.stringify([...list, topic.id].slice(-300))
          );
        }
      }
    } catch {
      // ignore storage errors
    }

    const syncStatsSnapshot = (
      userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null
    ) => {
      if (!userStats) return;
      try {
        const raw = window.localStorage.getItem('jotta-bootstrap-cache-v1');
        if (raw) {
          const parsed = JSON.parse(raw) as {
            currentUser?: { profile?: { totalPoints?: number; streakDays?: number; carryoverShield?: number } | null } | null;
          };
          if (parsed?.currentUser?.profile) {
            parsed.currentUser.profile.totalPoints = userStats.totalPoints;
            parsed.currentUser.profile.streakDays = userStats.streakDays;
            parsed.currentUser.profile.carryoverShield = userStats.carryoverShield;
            window.localStorage.setItem('jotta-bootstrap-cache-v1', JSON.stringify(parsed));
          }
        }
        window.dispatchEvent(new CustomEvent('jotta-stats-updated', { detail: userStats }));
      } catch {
        // ignore storage/event errors
      }
    };

    if (!session?.user) return;

    const timer = window.setTimeout(() => {
      void fetch('/api/courses/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reading', lastRead: lastReadPayload }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null } | null) => {
          syncStatsSnapshot(data?.userStats);
        })
        .catch(() => {
          // ignore offline / unauth
        });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [courseId, currentPageIndex, session?.user, topic, totalPages]);

  const publishStatsUpdate = (
    userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null
  ) => {
    if (!userStats) return;
    try {
      const raw = window.localStorage.getItem('jotta-bootstrap-cache-v1');
      if (raw) {
        const parsed = JSON.parse(raw) as {
          currentUser?: { profile?: { totalPoints?: number; streakDays?: number; carryoverShield?: number } | null } | null;
        };
        if (parsed?.currentUser?.profile) {
          parsed.currentUser.profile.totalPoints = userStats.totalPoints;
          parsed.currentUser.profile.streakDays = userStats.streakDays;
          parsed.currentUser.profile.carryoverShield = userStats.carryoverShield;
          window.localStorage.setItem('jotta-bootstrap-cache-v1', JSON.stringify(parsed));
        }
      }
      window.dispatchEvent(new CustomEvent('jotta-stats-updated', { detail: userStats }));
    } catch {
      // ignore storage/event errors
    }
  };

  const recordWeakSpot = (payload: {
    id: string;
    question: string;
    options: string[];
    answer: number;
    why: string;
    correct: boolean;
  }) => {
    if (!topic) return;
    // Update local weak-spot list immediately so Courses tab reflects even signed-out practice
    try {
      const raw = window.localStorage.getItem(WEAK_SPOTS_KEY);
      const list = raw
        ? (JSON.parse(raw) as Array<{
            id: string;
            courseCode: string;
            topicId: string;
            topicTitle: string;
            question: string;
            options: string[];
            answer: number;
            why: string;
            misses: number;
            streak: number;
            nextReviewAt: string;
          }>)
        : [];
      const idx = list.findIndex((item) => item.id === payload.id);
      if (payload.correct) {
        if (idx >= 0) {
          const nextStreak = list[idx].streak + 1;
          if (nextStreak >= 3) {
            list.splice(idx, 1);
          } else {
            const delayMs = nextStreak === 1 ? 3 * 86400000 : 7 * 86400000;
            list[idx] = {
              ...list[idx],
              streak: nextStreak,
              nextReviewAt: new Date(Date.now() + delayMs).toISOString(),
            };
          }
        }
      } else {
        const entry = {
          id: payload.id,
          courseCode: topic.course.code,
          topicId: topic.id,
          topicTitle: topic.title,
          question: payload.question,
          options: payload.options,
          answer: payload.answer,
          why: payload.why,
          misses: idx >= 0 ? list[idx].misses + 1 : 1,
          streak: 0,
          nextReviewAt: new Date(Date.now() + 4 * 3600000).toISOString(),
        };
        if (idx >= 0) list[idx] = entry;
        else list.unshift(entry);
      }
      window.localStorage.setItem(WEAK_SPOTS_KEY, JSON.stringify(list.slice(0, 40)));
    } catch {
      // ignore storage errors
    }

    if (!session?.user) return;

    void fetch('/api/courses/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'weakSpot',
        id: payload.id,
        courseCode: topic.course.code,
        topicId: topic.id,
        topicTitle: topic.title,
        question: payload.question,
        options: payload.options,
        answer: payload.answer,
        why: payload.why,
        correct: payload.correct,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null } | null) => {
        publishStatsUpdate(data?.userStats);
      })
      .catch(() => {
        // ignore offline / unauth
      });
  };

  const recordQuizScore = (score: number, totalItems: number) => {
    if (!topic || !session?.user) return;
    void fetch('/api/courses/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'quizScore',
        topicId: topic.id,
        score,
        totalItems,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { userStats?: { totalPoints: number; streakDays: number; carryoverShield: number } | null } | null) => {
        publishStatsUpdate(data?.userStats);
      })
      .catch(() => {
        // ignore offline / unauth
      });
  };

  const submitMistakeReport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!topic || reportSubmitting) return;
    setReportSubmitting(true);
    setReportError('');
    try {
      const res = await fetch('/api/topics/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: topic.id,
          pageIndex: currentPageIndex,
          reason: reportReason,
          note: reportNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error ?? 'Could not submit report.');
      }
      setReportSuccess(true);
      setReportNote('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const pingConfusionRadar = () => {
    if (!topic) return;
    void fetch('/api/courses/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confusion', topicId: topic.id }),
    }).catch(() => {
      // silent anonymous telemetry
    });
  };

  const stopAudio = () => {
    playbackSessionRef.current += 1;
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }
    speechRef.current?.stop();
    setIsLoadingAudio(false);
    setIsPlayingAudio(false);
    setIsAudioPaused(false);
    setAudioSource(null);
  };

  const goToPage = (index: number, direction?: 'next' | 'prev') => {
    if (index < 0 || index >= totalPages || index === currentPageIndex) return;
    stopAudio();
    const resolvedDir = direction ?? (index > currentPageIndex ? 'next' : 'prev');
    setPageTurnDir(resolvedDir);
    setCurrentPageIndex(index);
    currentPageIndexRef.current = index;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = () => goToPage(currentPageIndex + 1, 'next');
  const handlePrev = () => goToPage(currentPageIndex - 1, 'prev');

  const handleReaderTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        'button, a, input, textarea, select, pre, code, table, .katex-display, .jotta-zoomable-media, [data-no-swipe]'
      )
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleReaderTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const delta = resolveSwipePageDelta({
      dx: touch.clientX - start.x,
      dy: touch.clientY - start.y,
      durationMs: Date.now() - start.time,
    });
    if (delta === 1) handleNext();
    else if (delta === -1) handlePrev();
  };

  const toggleBookmark = () => {
    try {
      const raw = window.localStorage.getItem('jotta-bookmarks');
      const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
      if (isBookmarked) {
        delete map[topicId];
        setIsBookmarked(false);
      } else {
        map[topicId] = currentPageIndex;
        setIsBookmarked(true);
      }
      window.localStorage.setItem('jotta-bookmarks', JSON.stringify(map));
    } catch {
      setIsBookmarked((prev) => !prev);
    }
  };

  const finishPlaybackState = () => {
    setIsLoadingAudio(false);
    setIsPlayingAudio(false);
    setIsAudioPaused(false);
    setAudioSource(null);
    audioElRef.current = null;
  };

  const handlePageAudioEnded = (pageIndex: number, playbackSession: number) => {
    if (playbackSessionRef.current !== playbackSession) return;
    audioElRef.current = null;

    if (!continuousReadRef.current) {
      finishPlaybackState();
      return;
    }

    const nextIdx = findNextReadablePageIndex(pagesRef.current, pageIndex);
    if (nextIdx === null) {
      finishPlaybackState();
      setTtsNotice('Finished reading lesson.');
      window.setTimeout(() => setTtsNotice(''), 3500);
      return;
    }

    setPageTurnDir('next');
    setCurrentPageIndex(nextIdx);
    currentPageIndexRef.current = nextIdx;
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      if (playbackSessionRef.current !== playbackSession) return;
      startReadingPage(nextIdx, playbackSession);
    }, 280);
  };

  const playDeviceSpeech = (cleanText: string, pageIndex: number, playbackSession: number) => {
    const engine = speechRef.current;
    if (!engine) {
      finishPlaybackState();
      return;
    }
    setAudioSource('device');
    engine.speak(cleanText, {
      onEnd: () => {
        if (playbackSessionRef.current !== playbackSession) return;
        handlePageAudioEnded(pageIndex, playbackSession);
      },
      onError: () => {
        if (playbackSessionRef.current !== playbackSession) return;
        finishPlaybackState();
      },
    });
    setIsPlayingAudio(true);
    setIsAudioPaused(false);
  };

  const playAudioDataUrl = (dataUrl: string, pageIndex: number, playbackSession: number) => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    const audio = new Audio(dataUrl);
    audio.playbackRate = audioSpeedRef.current;
    audio.onended = () => {
      if (playbackSessionRef.current !== playbackSession) return;
      handlePageAudioEnded(pageIndex, playbackSession);
    };
    audio.onerror = () => {
      if (playbackSessionRef.current !== playbackSession) return;
      finishPlaybackState();
    };
    audioElRef.current = audio;
    setAudioSource('gemini');
    setIsPlayingAudio(true);
    setIsAudioPaused(false);
    void audio.play().catch(() => {
      if (playbackSessionRef.current !== playbackSession) return;
      finishPlaybackState();
    });
  };

  const startReadingPage = (pageIndex: number, playbackSession: number) => {
    const targetPage = pagesRef.current[pageIndex];
    const activeTopic = topicRef.current;
    if (!targetPage || !activeTopic) {
      finishPlaybackState();
      return;
    }
    const cleanText = buildPageSpeechText(targetPage, activeTopic.title, subtitleRef.current);
    if (!cleanText) {
      handlePageAudioEnded(pageIndex, playbackSession);
      return;
    }

    const cacheKey = `${activeTopic.id}:${pageIndex}`;
    const cachedUrl = getLocalTtsClip(cacheKey);
    if (cachedUrl) {
      playAudioDataUrl(cachedUrl, pageIndex, playbackSession);
      return;
    }

    if (!isSignedInRef.current) {
      if (pageIndex === currentPageIndexRef.current && !ttsNotice) {
        setTtsNotice('Playing Device Voice. Sign in to use Jotta Studio Voice.');
        window.setTimeout(() => setTtsNotice(''), 5500);
      }
      playDeviceSpeech(cleanText, pageIndex, playbackSession);
      return;
    }

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setIsLoadingAudio(true);
    setTtsNotice('');

    void fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as {
          cached?: boolean;
          audioBase64?: string;
          mimeType?: string;
          code?: string;
          error?: string;
        } | null;

        if (!response.ok) {
          if (data?.code === 'DAILY_TTS_LIMIT' && data.error) {
            setTtsNotice(data.error);
            window.setTimeout(() => setTtsNotice(''), 6500);
          }
          throw new Error(data?.error || 'TTS unavailable');
        }
        if (!data?.audioBase64) throw new Error('Empty audio');
        const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
        saveLocalTtsClip(cacheKey, dataUrl);
        if (controller.signal.aborted || playbackSessionRef.current !== playbackSession) return;
        setIsLoadingAudio(false);
        playAudioDataUrl(dataUrl, pageIndex, playbackSession);
      })
      .catch(() => {
        if (controller.signal.aborted || playbackSessionRef.current !== playbackSession) return;
        setIsLoadingAudio(false);
        playDeviceSpeech(cleanText, pageIndex, playbackSession);
      })
      .finally(() => {
        if (ttsAbortRef.current === controller) {
          ttsAbortRef.current = null;
        }
      });
  };

  const toggleSpeech = () => {
    if (!currentPage) return;

    if (isLoadingAudio) {
      stopAudio();
      return;
    }

    if (isPlayingAudio) {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (audioSource === 'gemini' && audioElRef.current) {
        audioElRef.current.pause();
      } else {
        speechRef.current?.pause();
      }
      setIsPlayingAudio(false);
      setIsAudioPaused(true);
      return;
    }

    if (isAudioPaused) {
      if (audioSource === 'gemini' && audioElRef.current) {
        void audioElRef.current.play();
      } else {
        speechRef.current?.resume();
      }
      setIsPlayingAudio(true);
      setIsAudioPaused(false);
      return;
    }

    const nextSession = playbackSessionRef.current + 1;
    playbackSessionRef.current = nextSession;
    startReadingPage(currentPageIndex, nextSession);
  };

  const bodyTextClass =
    fontSize === 'sm'
      ? 'text-[15px] leading-[1.68]'
      : fontSize === 'lg'
        ? 'text-[18px] leading-[1.82]'
        : 'text-[16.5px] leading-[1.76]';

  if (loading) {
    return (
      <div className={`${readerSurfaceClass} min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-secondary)]`}>
        <div className="mx-auto max-w-[42rem] space-y-4">
          <div className="h-9 w-24 animate-pulse rounded-full bg-[var(--bg-surface-sub)]" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[var(--bg-surface-sub)]" />
          <div className="h-44 w-full animate-pulse rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />
        </div>
      </div>
    );
  }

  if (error || !topic) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-primary)]">
        <div className="mx-auto max-w-[42rem] rounded-2xl border border-rose-500/35 bg-[var(--bg-surface)] p-6">
          <p className="text-sm font-medium text-rose-500">{error || 'Topic unavailable.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="jotta-btn-cyan mt-4 rounded-xl px-4 py-2 text-xs font-extrabold"
          >
            Back to Topics
          </button>
        </div>
      </div>
    );
  }

  if (topic.locked) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] px-5 py-10 text-[var(--text-primary)]">
        <div className="mx-auto max-w-[42rem] space-y-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
            Back
          </button>
          {topic.lockReason === 'DEVICE_LOCKED' ? (
            <DeviceLockCard
              movesUsed={topic.movesUsed ?? 0}
              movesRemaining={topic.movesRemaining ?? 0}
              onMoved={() => window.location.reload()}
            />
          ) : (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                {topic.course.code}
              </p>
              <h1 className="mt-2 font-heading text-2xl font-bold text-[var(--text-primary)]">
                {topic.title}
              </h1>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                This topic requires an active Semester Pass.
              </p>
              <button
                type="button"
                onClick={() => router.push('/?tab=pass')}
                className="jotta-btn-cyan mt-5 rounded-xl px-5 py-3 text-sm font-extrabold"
              >
                View Semester Pass
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const progressPercent = totalPages > 0 ? ((currentPageIndex + 1) / totalPages) * 100 : 0;

  return (
    <div className={`${readerSurfaceClass} min-h-screen w-full bg-[var(--bg-canvas)] pb-36 text-[var(--text-primary)] transition-colors`}>
      {/* Clean Sticky Reader Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-[42rem] grid-cols-[1fr_auto_1fr] items-center px-4 py-3">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onBack();
            }}
            aria-label="Back to course topics"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
          </button>

          <span className="justify-self-center rounded-full border border-[var(--accent-cyan)]/30 bg-[var(--accent-cyan-tint)] px-3.5 py-1 font-heading text-xs font-extrabold tracking-wide text-[var(--accent-cyan)]">
            {topic.course.code}
          </span>

          <div className="flex items-center justify-self-end gap-2">
            <button
              type="button"
              onClick={toggleBookmark}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark lesson'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <Bookmark
                className={`h-4 w-4 ${
                  isBookmarked ? 'fill-[var(--accent-cyan)] text-[var(--accent-cyan)]' : ''
                }`}
                strokeWidth={2}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowMenu(true)}
              aria-label="Reader options"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface-sub)] text-[var(--text-primary)]"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        </div>
        {/* Crisp slim reading progress indicator */}
        <div className="h-[2.5px] w-full bg-[var(--bg-surface-sub)]">
          <div
            className="h-full origin-left bg-[var(--accent-cyan)] transition-transform duration-200"
            style={{ transform: `scaleX(${Math.max(0.03, progressPercent / 100)})` }}
          />
        </div>
      </header>

      {/* Main Editorial Container (supports horizontal swipe left/right to turn pages) */}
      <main
        key={`${topic.id}:${currentPageIndex}`}
        onTouchStart={handleReaderTouchStart}
        onTouchEnd={handleReaderTouchEnd}
        className={`mx-auto max-w-[42rem] px-5 pt-5 ${
          pageTurnDir === 'next'
            ? 'jotta-page-next'
            : pageTurnDir === 'prev'
              ? 'jotta-page-prev'
              : ''
        }`}
      >
        {/* Hero Title + Subtitle */}
        <div className="mb-6">
          <h1 className="font-heading text-[26px] font-extrabold leading-[1.18] tracking-tight text-[var(--text-primary)] sm:text-[31px]">
            {topic.title}
          </h1>
          {subtitle && (
            <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              {renderInlineText(subtitle)}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
            <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2} />
            <span className="tabular-nums">
              Page {currentPageIndex + 1} of {totalPages}
            </span>
            <span>·</span>
            <span className="tabular-nums">~{readingMinutes} min read</span>
            {topic.verifiedBy && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-[var(--accent-cyan)]">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                  Verified
                </span>
              </>
            )}
            {isOfflineCopy && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--accent-violet)]">
                  <WifiOff className="h-3 w-3" strokeWidth={2.2} />
                  Saved offline
                </span>
              </>
            )}
          </div>
        </div>

        {/* Cover Page */}
        {currentPage?.type === 'cover' && (
          <section className="space-y-4 pt-1">
            <div className="jotta-sheen-surface rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
              <span className="inline-block rounded-full bg-[var(--accent-cyan-tint)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                {topic.chapter}
              </span>

              <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={totalPages <= 1}
                  className="jotta-btn-cyan flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-extrabold disabled:opacity-40"
                >
                  Start Reading
                  <ChevronRight className="h-4 w-4" strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGist(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--accent-violet-tint)] px-4 py-3 text-xs font-bold text-[var(--accent-violet)]"
                >
                  <Zap className="h-4 w-4" strokeWidth={2} />
                  60-Second Gist
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Optional Understanding Lens Strip */}
        {currentPage?.type === 'body' && showLensBar && (
          <div className="mb-5 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                availableLenses.hasSimple ? { id: 'simple', label: 'Simple' } : null,
                availableLenses.hasAcademic ? { id: 'academic', label: 'Academic' } : null,
                availableLenses.hasExam ? { id: 'exam', label: 'Exam Lens' } : null,
              ].filter(Boolean) as Array<{ id: LessonLens; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveLens(item.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  activeLens === item.id
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* Body Page */}
        {currentPage?.type === 'body' && (
          <article>
            <LessonBlocks
              content={currentPage.content ?? ''}
              sectionHeading={currentPage.title}
              bodyTextClass={bodyTextClass}
              activeLens={activeLens}
              courseCode={topic.course.code}
              topicTitle={topic.title}
              onAskAboutText={(prompt) => {
                pingConfusionRadar();
                setAskPrompt(prompt);
                setShowAsk(true);
              }}
              onMicroCheckResult={(data, isCorrect) => {
                recordWeakSpot({
                  id: `${topic.id}:mc:${data.question.slice(0, 32)}`,
                  question: data.question,
                  options: data.options,
                  answer: data.answer,
                  why: data.why,
                  correct: isCorrect,
                });
              }}
            />
          </article>
        )}

        {/* Practice Quiz Page */}
        {currentPage?.type === 'quiz' && currentPage.quiz && (
          <QuizPage
            questions={currentPage.quiz}
            onAnswer={(qIndex, item, isCorrect) => {
              recordWeakSpot({
                id: `${topic.id}:q:${qIndex}`,
                question: item.question,
                options: item.options,
                answer: item.answer,
                why: item.why ?? '',
                correct: isCorrect,
              });
            }}
            onScoreChange={(score, totalItems, allAnswered) => {
              if (allAnswered || score > 0) {
                recordQuizScore(score, totalItems);
              }
            }}
          />
        )}

        {/* Sources Page */}
        {currentPage?.type === 'sources' && currentPage.sources && (
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="h-6 w-1 rounded-full bg-[var(--accent-cyan)]" />
              <h2 className="font-heading text-xl font-bold text-[var(--text-primary)]">
                Academic Sources
              </h2>
            </div>
            <ul className="space-y-2.5">
              {currentPage.sources.map((url, idx) =>
                isSafeDiagramUrl(url) ? (
                  <li
                    key={idx}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 font-mono text-xs break-all text-[var(--accent-cyan)]"
                  >
                    <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
                      {url}
                    </a>
                  </li>
                ) : null
              )}
            </ul>
          </section>
        )}
      </main>

      {/* Unobtrusive Studio Voice Notice */}
      {ttsNotice && (
        <div className="fixed inset-x-0 bottom-36 z-30 mx-auto max-w-[26rem] px-4">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-[var(--bg-surface)] px-3.5 py-2 text-[11px] font-medium text-[var(--text-primary)] shadow-lg">
            <span>{ttsNotice}</span>
            <button
              type="button"
              onClick={() => setTtsNotice('')}
              aria-label="Dismiss notice"
              className="shrink-0 text-[var(--text-secondary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Active Audio Mini-Bar */}
      {(isPlayingAudio || isLoadingAudio) && (
        <div className="fixed inset-x-0 bottom-24 z-30 mx-auto max-w-[26rem] px-4">
          <div className="flex items-center justify-between rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-primary)] shadow-lg">
            <span className="flex items-center gap-2 font-semibold">
              {isLoadingAudio ? (
                <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
              )}
              {isLoadingAudio
                ? 'Preparing natural voice…'
                : `Reading aloud (${audioSpeed.toFixed(1)}x${
                    audioSource === 'device' ? ' · Device' : ''
                  }${continuousRead ? ' · Auto-next' : ''})`}
            </span>
            <button type="button" onClick={stopAudio} className="font-bold text-[var(--accent-cyan)]">
              Stop
            </button>
          </div>
        </div>
      )}

      {/* Adaptive Bottom Pill Dock (Light/Dark safe) */}
      <div className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-[26rem] px-4">
        <div className="jotta-sheen-surface flex items-center justify-between rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-[var(--text-primary)] shadow-xl">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              router.push('/?tab=courses');
            }}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <Home className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Courses</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContents(true)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <List className="h-4 w-4" strokeWidth={2} />
            <span className="text-[10px] font-semibold">Contents</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeech}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            {isLoadingAudio ? (
              <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" strokeWidth={2} />
            ) : isPlayingAudio ? (
              <Pause className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2} />
            ) : (
              <Play className="h-4 w-4" strokeWidth={2} />
            )}
            <span className="text-[10px] font-semibold">
              {isLoadingAudio ? 'Loading' : isPlayingAudio ? 'Pause' : isAudioPaused ? 'Resume' : 'Listen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              pingConfusionRadar();
              setAskPrompt(undefined);
              setShowAsk(true);
            }}
            className="flex flex-col items-center gap-0.5 px-2 py-1 text-[var(--accent-cyan)] transition-colors"
          >
            <GraduationCap className="h-4 w-4" strokeWidth={2.2} />
            <span className="text-[10px] font-bold">Ask</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentPageIndex === 0}
              aria-label="Previous page"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentPageIndex >= totalPages - 1}
              aria-label="Next page"
              className="jotta-btn-cyan flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-35"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Table of Contents Sheet */}
      {showContents && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          onClick={() => setShowContents(false)}
        >
          <div
            className="jotta-slide-up max-h-[75vh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="font-heading text-base font-bold">Lesson Contents</h3>
              <button
                type="button"
                onClick={() => setShowContents(false)}
                aria-label="Close contents"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <div className="space-y-1.5">
              {pages.map((page, idx) => {
                const active = currentPageIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      goToPage(idx);
                      setShowContents(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-xs font-bold transition-colors ${
                      active
                        ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-sub)]'
                    }`}
                  >
                    <span className="truncate pr-2">
                      Page {page.pageNumber}: {page.type === 'cover' ? 'Lesson Overview' : page.title}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 opacity-60" strokeWidth={2} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Reader Settings Sheet */}
      {showMenu && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
          onClick={() => setShowMenu(false)}
        >
          <div
            className="jotta-slide-up w-full max-w-md space-y-4 rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h3 className="font-heading text-base font-bold">Reader Settings</h3>
              <button
                type="button"
                onClick={() => setShowMenu(false)}
                aria-label="Close reader settings"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {/* Reading Font Size */}
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Text Size</span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'sm', label: 'A-' },
                    { id: 'md', label: 'A' },
                    { id: 'lg', label: 'A+' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateFontSize(opt.id)}
                    className={`min-h-[34px] min-w-[40px] rounded-xl text-xs font-extrabold ${
                      fontSize === opt.id
                        ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                        : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reader-Only Surface Switcher (Midnight / Daylight / Paper) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Reading Surface</span>
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Reader only
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'midnight', label: 'Midnight', icon: Moon },
                    { id: 'daylight', label: 'Daylight', icon: Sun },
                    { id: 'paper', label: 'Paper', icon: BookOpen },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const selected = readerSurface === id;
                  const swatch =
                    id === 'paper'
                      ? 'bg-[#F5F1E8] text-[#24221F] border-[#D8CFC0]'
                      : id === 'daylight'
                        ? 'bg-[#F2F5F9] text-[#0B1120] border-[#DCE3EE]'
                        : 'bg-[#070A0F] text-[#F8FAFC] border-white/15';
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateReaderSurface(id)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-bold transition-all ${swatch} ${
                        selected ? 'ring-2 ring-[var(--accent-cyan)] ring-offset-1 ring-offset-[var(--bg-surface)]' : 'opacity-75'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={2} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio Speed */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Listen Speed</span>
                <button
                  type="button"
                  onClick={() => setNaturalPacing((prev) => !prev)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    naturalPacing
                      ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                      : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                  }`}
                >
                  Natural Pacing: {naturalPacing ? 'On' : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[0.8, 1.0, 1.2, 1.5].map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => setAudioSpeed(speed)}
                    className={`rounded-xl py-2 text-xs font-bold tabular-nums ${
                      audioSpeed === speed
                        ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                        : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {speed.toFixed(1)}x
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Keep reading next page automatically
                </span>
                <button
                  type="button"
                  onClick={() => updateContinuousRead(!continuousRead)}
                  aria-pressed={continuousRead}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    continuousRead
                      ? 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                      : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                  }`}
                >
                  Continuous Read: {continuousRead ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setShowGist(true);
                }}
                className="flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-violet-tint)] py-3 text-xs font-bold text-[var(--accent-violet)]"
              >
                <Zap className="h-4 w-4" strokeWidth={2} />
                60-Second Gist
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setReportError('');
                  setReportSuccess(false);
                  setShowReportModal(true);
                }}
                className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] py-3 text-xs font-bold text-[var(--text-primary)]"
              >
                <Flag className="h-4 w-4 text-rose-500" strokeWidth={2} />
                Report Mistake
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 60-Second Gist Modal */}
      {showGist && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setShowGist(false)}
        >
          <div
            className="jotta-slide-up w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <span className="flex items-center gap-2 font-heading text-sm font-bold text-[var(--accent-violet)]">
                <Zap className="h-4 w-4" strokeWidth={2} />
                60-Second Gist (Exam Focus)
              </span>
              <button
                type="button"
                onClick={() => setShowGist(false)}
                aria-label="Close gist"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
              {gistPoints.length > 0 ? (
                gistPoints.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-cyan)]"
                      strokeWidth={2}
                    />
                    <span>{renderInlineText(point)}</span>
                  </li>
                ))
              ) : (
                <li>{renderInlineText(subtitle)}</li>
              )}
            </ul>
            <button
              type="button"
              onClick={() => setShowGist(false)}
              className="jotta-btn-cyan w-full rounded-xl py-3 text-xs font-extrabold"
            >
              Back to Lesson
            </button>
          </div>
        </div>
      )}

      {/* Contextual Ask Jotta Tutor Sheet */}
      <AskJottaSheet
        open={showAsk}
        courseCode={topic.course.code}
        topicTitle={topic.title}
        sectionTitle={currentPage?.type === 'body' ? currentPage.title : topic.title}
        excerpt={currentPage?.type === 'body' ? currentPage.content ?? '' : topic.content ?? ''}
        initialPrompt={askPrompt}
        onClose={() => {
          setShowAsk(false);
          setAskPrompt(undefined);
        }}
      />

      {/* Student Mistake Report Modal */}
      {showReportModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-3 sm:items-center"
          onClick={() => setShowReportModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Report a mistake"
        >
          <div
            className="jotta-slide-up w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <Flag className="h-4 w-4 text-rose-500" strokeWidth={2.2} />
                <h3 className="font-heading text-base font-bold">Report a Mistake</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label="Close report modal"
                className="p-1 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" strokeWidth={2} />
              </button>
            </div>

            {reportSuccess ? (
              <div className="space-y-3 py-2 text-center">
                <CheckCircle2 className="mx-auto h-9 w-9 text-[var(--accent-positive)]" />
                <p className="font-heading text-sm font-bold">Report sent to Jotta editors</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Thanks for catching that on page {currentPageIndex + 1}. Our team reviews every report.
                </p>
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="jotta-btn-cyan w-full rounded-xl py-2.5 text-xs font-extrabold"
                >
                  Back to Lesson
                </button>
              </div>
            ) : (
              <form onSubmit={submitMistakeReport} className="space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  Spotted an error in <strong className="text-[var(--text-primary)]">{topic.title}</strong> (Page {currentPageIndex + 1})?
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'WRONG_FACT', label: 'Wrong fact' },
                      { id: 'WRONG_QUIZ', label: 'Wrong quiz answer' },
                      { id: 'TYPO', label: 'Typo / formatting' },
                      { id: 'CONFUSING', label: 'Confusing note' },
                      { id: 'OTHER', label: 'Other issue' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setReportReason(item.id)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                        reportReason === item.id
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  maxLength={600}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Optional details (e.g. Q2 says B is right, should be C)…"
                  className="w-full resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />

                {reportError && (
                  <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-500">
                    {reportError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="jotta-btn-cyan flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-extrabold disabled:opacity-50"
                >
                  {reportSubmitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {reportSubmitting ? 'Sending report…' : 'Submit Report'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default BookReader;
