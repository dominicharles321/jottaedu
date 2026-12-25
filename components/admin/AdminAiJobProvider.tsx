'use client';

import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { AlertCircle, CheckCircle2, LoaderCircle, Square, X } from 'lucide-react';
import {
  computeBatchJobProgressPercent,
  formatBatchCompletionMessage,
  formatJobPillHeadline,
  readJsonSafe,
  runDeepTopicDraft,
  type AiDisciplineChoice,
  type AiProviderChoice,
  type AiWriterJob,
  type LectureDepthChoice,
} from '@/lib/admin/aiWriterJobs';

export interface StartSingleJobInput {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  chapter: string;
  topicTitle: string;
  specialInstructions: string | null;
  discipline: AiDisciplineChoice;
  providerPreference: AiProviderChoice;
  questionCount: number;
  depth?: LectureDepthChoice;
  existingTopicId?: string;
  order?: number;
  isFreePreview?: boolean;
  verifiedBy?: string | null;
}

export interface StartBatchJobInput {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  specialInstructions: string | null;
  discipline: AiDisciplineChoice;
  providerPreference: AiProviderChoice;
  questionCount: number;
  depth?: LectureDepthChoice;
  existingTitles: string[];
  startingOrder: number;
  items: Array<{ chapter: string; topicTitle: string }>;
}

interface AdminAiJobContextValue {
  job: AiWriterJob | null;
  isRunning: boolean;
  /** Incremented every time a background save completes so Content & AI refreshes its course list. */
  saveRevision: number;
  /** True while ContentAiTab is mounted so single drafts know whether the admin is still on the editor. */
  setContentTabMounted: (mounted: boolean) => void;
  startSingleJob: (input: StartSingleJobInput) => void;
  startBatchJob: (input: StartBatchJobInput) => { started: boolean; skippedAll?: boolean; message?: string };
  stopCurrentJob: () => void;
  dismissJob: () => void;
}

const AdminAiJobContext = createContext<AdminAiJobContextValue | null>(null);

export function AdminAiJobProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [job, setJob] = useState<AiWriterJob | null>(null);
  const [saveRevision, setSaveRevision] = useState(0);
  const cancelRef = useRef(false);
  const contentTabMountedRef = useRef(false);
  const activeRunIdRef = useRef<string | null>(null);

  const isRunning = job?.status === 'running';

  // Warn only if the admin tries to close or hard-refresh the browser tab while AI is mid-write.
  // In-app navigation (switching tabs or going Home via <Link>) stays completely unblocked.
  useEffect(() => {
    if (!isRunning) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isRunning]);

  const setContentTabMounted = useCallback((mounted: boolean) => {
    contentTabMountedRef.current = mounted;
  }, []);

  const updateJob = useCallback((runId: string, updater: (prev: AiWriterJob) => AiWriterJob) => {
    setJob((prev) => {
      if (!prev || prev.id !== runId) return prev;
      return updater(prev);
    });
  }, []);

  const startSingleJob = useCallback(
    (input: StartSingleJobInput) => {
      if (activeRunIdRef.current) return;
      const runId = `single-${Date.now()}`;
      activeRunIdRef.current = runId;
      cancelRef.current = false;

      const now = Date.now();
      setJob({
        id: runId,
        kind: 'single',
        status: 'running',
        courseId: input.courseId,
        courseCode: input.courseCode,
        courseTitle: input.courseTitle,
        chapter: input.chapter,
        topicTitle: input.topicTitle,
        existingTopicId: input.existingTopicId,
        order: input.order,
        statusText: 'Starting 3-pass lecture builder…',
        done: 0,
        total: 1,
        skipped: 0,
        failed: 0,
        partialContent: '',
        gistSummary: '',
        finalContent: '',
        savedTopicId: null,
        provider: null,
        discipline: null,
        error: null,
        createdAt: now,
        updatedAt: now,
      });

      void (async () => {
        try {
          const result = await runDeepTopicDraft(
            {
              courseCode: input.courseCode,
              courseTitle: input.courseTitle,
              chapter: input.chapter,
              topicTitle: input.topicTitle,
              specialInstructions: input.specialInstructions,
              discipline: input.discipline,
              providerPreference: input.providerPreference,
              questionCount: input.questionCount,
              depth: input.depth ?? 'STANDARD',
            },
            {
              shouldStop: () => cancelRef.current,
              onStatus: (statusText) => {
                updateJob(runId, (prev) => ({
                  ...prev,
                  statusText,
                  updatedAt: Date.now(),
                }));
              },
              onPartial: (partialContent, gistSummary) => {
                updateJob(runId, (prev) => ({
                  ...prev,
                  partialContent,
                  ...(gistSummary ? { gistSummary } : {}),
                  updatedAt: Date.now(),
                }));
              },
            }
          );

          // If the admin navigated away from Content & AI while generating, automatically
          // save the finished draft straight to the database so zero work is ever lost.
          let savedTopicId: string | null = input.existingTopicId ?? null;
          let savedNote = `Draft ready with ${result.provider}.`;
          if (!contentTabMountedRef.current) {
            updateJob(runId, (prev) => ({
              ...prev,
              statusText: 'Saving draft to course library…',
              updatedAt: Date.now(),
            }));
            try {
              const saveRes = await fetch('/api/admin/content', {
                method: input.existingTopicId ? 'PATCH' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                  input.existingTopicId
                    ? {
                        topicId: input.existingTopicId,
                        chapter: input.chapter,
                        title: input.topicTitle,
                        order: input.order ?? 0,
                        content: result.content,
                        gistSummary: result.gistSummary || null,
                        status: 'DRAFT',
                      }
                    : {
                        type: 'TOPIC',
                        courseId: input.courseId,
                        chapter: input.chapter,
                        title: input.topicTitle,
                        order: input.order ?? 0,
                        content: result.content,
                        gistSummary: result.gistSummary || null,
                        isFreePreview: Boolean(input.isFreePreview),
                        status: 'DRAFT',
                        verifiedBy: input.verifiedBy ?? null,
                      }
                ),
              });
              const savedJson = await readJsonSafe<{ topic?: { id: string } }>(
                saveRes,
                'Could not auto-save draft.'
              );
              if (saveRes.ok && savedJson.topic?.id) {
                savedTopicId = savedJson.topic.id;
                savedNote = `Auto-saved to ${input.courseCode} as Draft.`;
                setSaveRevision((n) => n + 1);
              }
            } catch {
              savedNote = `Draft ready in memory — open Content & AI to save.`;
            }
          }

          updateJob(runId, (prev) => ({
            ...prev,
            status: 'completed',
            done: 1,
            finalContent: result.content,
            partialContent: result.content,
            gistSummary: result.gistSummary,
            provider: result.provider,
            discipline: result.discipline,
            savedTopicId,
            statusText: savedNote,
            updatedAt: Date.now(),
          }));
        } catch (cause) {
          const stopped = cancelRef.current;
          updateJob(runId, (prev) => ({
            ...prev,
            status: stopped ? 'stopped' : 'failed',
            error: stopped
              ? null
              : cause instanceof Error
                ? cause.message
                : 'Could not generate the note draft.',
            statusText: stopped ? 'Stopped before finishing.' : 'Generation failed.',
            updatedAt: Date.now(),
          }));
        } finally {
          if (activeRunIdRef.current === runId) {
            activeRunIdRef.current = null;
          }
        }
      })();
    },
    [updateJob]
  );

  const startBatchJob = useCallback(
    (input: StartBatchJobInput): { started: boolean; skippedAll?: boolean; message?: string } => {
      if (activeRunIdRef.current) {
        return { started: false, message: 'Another AI draft is already running in the background.' };
      }
      const existingSet = new Set(input.existingTitles.map((t) => t.trim().toLowerCase()));
      const pending = input.items.filter(
        (item) => !existingSet.has(item.topicTitle.trim().toLowerCase())
      );
      const skipped = input.items.length - pending.length;

      if (pending.length === 0) {
        return {
          started: false,
          skippedAll: true,
          message: `All ${input.items.length} topics in this selection already exist in ${input.courseCode}.`,
        };
      }

      const runId = `batch-${Date.now()}`;
      activeRunIdRef.current = runId;
      cancelRef.current = false;

      const now = Date.now();
      setJob({
        id: runId,
        kind: 'batch',
        status: 'running',
        courseId: input.courseId,
        courseCode: input.courseCode,
        courseTitle: input.courseTitle,
        chapter: pending[0].chapter,
        topicTitle: pending[0].topicTitle,
        statusText: `Writing "${pending[0].topicTitle}"…`,
        done: 0,
        total: pending.length,
        skipped,
        failed: 0,
        partialContent: '',
        gistSummary: '',
        finalContent: '',
        savedTopicId: null,
        provider: null,
        discipline: null,
        error: null,
        createdAt: now,
        updatedAt: now,
      });

      void (async () => {
        let done = 0;
        let failed = 0;
        let nextOrder = input.startingOrder;

        for (const item of pending) {
          if (cancelRef.current) break;
          updateJob(runId, (prev) => ({
            ...prev,
            chapter: item.chapter,
            topicTitle: item.topicTitle,
            done,
            failed,
            statusText: `Writing "${item.topicTitle.slice(0, 40)}"…`,
            updatedAt: Date.now(),
          }));

          try {
            const draft = await runDeepTopicDraft(
              {
                courseCode: input.courseCode,
                courseTitle: input.courseTitle,
                chapter: item.chapter,
                topicTitle: item.topicTitle,
                specialInstructions: input.specialInstructions,
                discipline: input.discipline,
                providerPreference: input.providerPreference,
                questionCount: input.questionCount,
                depth: input.depth ?? 'STANDARD',
              },
              {
                shouldStop: () => cancelRef.current,
                onStatus: (stepText) => {
                  updateJob(runId, (prev) => ({
                    ...prev,
                    statusText: `${item.topicTitle.slice(0, 24)}: ${stepText}`,
                    updatedAt: Date.now(),
                  }));
                },
              }
            );

            if (cancelRef.current) break;

            const saveRes = await fetch('/api/admin/content', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'TOPIC',
                courseId: input.courseId,
                title: item.topicTitle,
                chapter: item.chapter,
                order: nextOrder,
                content: draft.content,
                gistSummary: draft.gistSummary,
                isFreePreview: false,
                status: 'DRAFT',
                verifiedBy: null,
              }),
            });
            if (!saveRes.ok) {
              throw new Error('Could not save generated draft.');
            }
            done += 1;
            nextOrder += 1;
            setSaveRevision((n) => n + 1);
          } catch {
            if (cancelRef.current) break;
            failed += 1;
          }
        }

        const stopped = cancelRef.current;
        setJob((prev) => {
          if (!prev || prev.id !== runId) return prev;
          const next: AiWriterJob = {
            ...prev,
            status: stopped ? 'stopped' : failed > 0 && done === 0 ? 'failed' : 'completed',
            done,
            failed,
            statusText: '',
            updatedAt: Date.now(),
          };
          next.statusText = formatBatchCompletionMessage(next);
          return next;
        });
        setSaveRevision((n) => n + 1);

        if (activeRunIdRef.current === runId) {
          activeRunIdRef.current = null;
        }
      })();

      return { started: true };
    },
    [updateJob]
  );

  const stopCurrentJob = useCallback(() => {
    cancelRef.current = true;
    setJob((prev) =>
      prev && prev.status === 'running'
        ? { ...prev, statusText: 'Stopping after current step…', updatedAt: Date.now() }
        : prev
    );
  }, []);

  const dismissJob = useCallback(() => {
    if (activeRunIdRef.current) return;
    setJob(null);
  }, []);

  const value = useMemo<AdminAiJobContextValue>(
    () => ({
      job,
      isRunning,
      saveRevision,
      setContentTabMounted,
      startSingleJob,
      startBatchJob,
      stopCurrentJob,
      dismissJob,
    }),
    [
      dismissJob,
      isRunning,
      job,
      saveRevision,
      setContentTabMounted,
      startBatchJob,
      startSingleJob,
      stopCurrentJob,
    ]
  );

  const isOnAdminContent = pathname === '/admin';
  const showFloatingPill = Boolean(job && (job.status === 'running' || !isOnAdminContent));

  return (
    <AdminAiJobContext.Provider value={value}>
      {children}
      {showFloatingPill && job && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-sm rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 p-3 shadow-2xl backdrop-blur-md sm:left-auto sm:right-4 sm:bottom-5 sm:mx-0 sm:w-[340px]"
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0">
              {job.status === 'running' ? (
                <LoaderCircle className="h-4 w-4 animate-spin text-[var(--accent-cyan)]" />
              ) : job.status === 'failed' ? (
                <AlertCircle className="h-4 w-4 text-rose-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-xs font-extrabold text-[var(--text-primary)]">
                {formatJobPillHeadline(job)}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                {job.error || job.statusText || 'Working in the background…'}
              </p>
              {job.kind === 'batch' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-sub)]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      job.status === 'failed'
                        ? 'bg-rose-500'
                        : job.status === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-[var(--accent-cyan)]'
                    }`}
                    style={{ width: `${computeBatchJobProgressPercent(job)}%` }}
                  />
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {job.status === 'running' && (
                <button
                  type="button"
                  onClick={stopCurrentJob}
                  aria-label="Stop AI writer"
                  title="Stop"
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 text-[10px] font-bold text-rose-500"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  Stop
                </button>
              )}
              {pathname !== '/admin' && (
                <Link
                  href="/admin?tab=content"
                  className="inline-flex h-7 items-center rounded-full bg-[var(--accent-cyan)] px-2.5 text-[10px] font-extrabold text-[#01131A]"
                >
                  Open
                </Link>
              )}
              {job.status !== 'running' && (
                <button
                  type="button"
                  onClick={dismissJob}
                  aria-label="Dismiss background writer status"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </aside>
      )}
    </AdminAiJobContext.Provider>
  );
}

export function useAdminAiJobs(): AdminAiJobContextValue {
  const ctx = useContext(AdminAiJobContext);
  if (!ctx) {
    throw new Error('useAdminAiJobs must be used inside AdminAiJobProvider');
  }
  return ctx;
}
