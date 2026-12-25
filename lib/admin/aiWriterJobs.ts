export type AiDisciplineChoice =
  | 'AUTO'
  | 'MEDICINE_NURSING'
  | 'ENGINEERING'
  | 'MATHEMATICS'
  | 'COMPUTER_SCIENCE'
  | 'LAW'
  | 'ECONOMICS'
  | 'HISTORY_HUMANITIES'
  | 'GENERAL_SCIENCE';

export type AiProviderChoice = 'AUTO' | 'GROQ' | 'GEMINI';
export type LectureDepthChoice = 'STANDARD' | 'DEEP';

export interface DeepDraftParams {
  courseCode: string;
  courseTitle: string;
  chapter: string;
  topicTitle: string;
  specialInstructions: string | null;
  discipline: AiDisciplineChoice;
  providerPreference: AiProviderChoice;
  questionCount: number;
  depth?: LectureDepthChoice;
}

export interface DeepDraftResult {
  content: string;
  gistSummary: string;
  provider: string;
  discipline: string;
}

export type AiWriterJobKind = 'single' | 'batch';
export type AiWriterJobStatus = 'running' | 'completed' | 'stopped' | 'failed';

export interface AiWriterJob {
  id: string;
  kind: AiWriterJobKind;
  status: AiWriterJobStatus;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  chapter: string;
  topicTitle: string;
  existingTopicId?: string;
  order?: number;
  statusText: string;
  done: number;
  total: number;
  skipped: number;
  failed: number;
  partialContent: string;
  gistSummary: string;
  finalContent: string;
  savedTopicId: string | null;
  provider: string | null;
  discipline: string | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export function formatJobPillHeadline(job: AiWriterJob): string {
  if (job.kind === 'batch') {
    if (job.status === 'running') {
      const currentNum = Math.min(job.done + 1, Math.max(1, job.total));
      return `Writing ${job.courseCode} (${currentNum}/${job.total})`;
    }
    if (job.status === 'stopped') {
      return `Stopped: ${job.done}/${job.total} saved`;
    }
    if (job.status === 'failed' && job.done === 0) {
      return `Batch failed (${job.courseCode})`;
    }
    return `Done: ${job.done}/${job.total} drafts saved`;
  }

  if (job.status === 'running') {
    return `Drafting ${job.courseCode}`;
  }
  if (job.status === 'failed') {
    return `Draft failed (${job.courseCode})`;
  }
  return `Draft ready: ${job.topicTitle}`;
}

export function formatBatchCompletionMessage(job: AiWriterJob): string {
  const prefix = job.status === 'stopped' ? 'Batch stopped' : 'Batch finished';
  const draftsWord = job.done === 1 ? 'draft' : 'drafts';
  const parts = [`${prefix}: ${job.done} ${draftsWord} created`];
  if (job.skipped > 0) parts.push(`${job.skipped} skipped (already existed)`);
  if (job.failed > 0) parts.push(`${job.failed} failed`);
  return `${parts.join(', ')}.`;
}

export function computeBatchJobProgressPercent(job: AiWriterJob): number {
  if (job.total <= 0) return job.status === 'running' ? 15 : 100;
  if (job.status !== 'running') return 100;
  const pct = Math.round((job.done / job.total) * 100);
  return Math.max(8, Math.min(98, pct));
}

export async function readJsonSafe<T>(response: Response, fallbackMessage: string): Promise<T> {
  const text = await response.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    if (!response.ok) {
      throw new Error(fallbackMessage);
    }
    return {} as T;
  }
}

export function isRetryableAiStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function fetchAiStepWithRetry<T extends { error?: string }>(params: {
  payload: Record<string, unknown>;
  fallbackMessage: string;
  label: string;
  onStatus?: (msg: string) => void;
  shouldStop?: () => boolean;
}): Promise<T> {
  const maxAttempts = 2;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (params.shouldStop?.()) {
      throw new Error('Generation stopped.');
    }
    const fastMode = attempt > 1;
    if (attempt > 1) {
      params.onStatus?.(`Retrying ${params.label} (fast mode, attempt ${attempt}/${maxAttempts})…`);
      await new Promise<void>((resolve) => setTimeout(resolve, 1000));
      if (params.shouldStop?.()) {
        throw new Error('Generation stopped.');
      }
    }

    try {
      const response = await fetch('/api/admin/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params.payload, ...(fastMode ? { fastMode: true } : {}) }),
      });
      const data = await readJsonSafe<T>(response, params.fallbackMessage);
      if (response.ok) return data;

      const msg = data.error ?? params.fallbackMessage;
      lastError = new Error(msg);
      if (attempt < maxAttempts && isRetryableAiStatus(response.status)) {
        continue;
      }
      throw lastError;
    } catch (err) {
      if (err instanceof Error && err.message === 'Generation stopped.') throw err;
      const msg = err instanceof Error ? err.message : params.fallbackMessage;
      lastError = err instanceof Error ? err : new Error(msg);
      const looksTransient = /took too long|timeout|timed out|network|fetch/i.test(msg);
      if (attempt < maxAttempts && looksTransient) {
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error(params.fallbackMessage);
}

export async function runDeepTopicDraft(
  params: DeepDraftParams,
  callbacks?: {
    onStatus?: (msg: string) => void;
    onPartial?: (partialContent: string, gistSummary: string) => void;
    shouldStop?: () => boolean;
  }
): Promise<DeepDraftResult> {
  callbacks?.onStatus?.('Pass 1: Planning beginner lecture blueprint & analogy…');
  const bp = await fetchAiStepWithRetry<{
    openingMarkdown?: string;
    sections?: Array<{
      title: string;
      goal: string;
      termsToIntroduceFromZero: string[];
      includeWorkedSteps: boolean;
      includeFadedPractice: boolean;
      includeQuickCheck: boolean;
      includePauseAndWhy: boolean;
    }>;
    gistSummary?: string;
    provider?: string;
    discipline?: string;
    error?: string;
  }>({
    payload: { mode: 'GENERATE_BLUEPRINT', ...params },
    fallbackMessage: 'Could not plan the lecture blueprint.',
    label: 'blueprint',
    onStatus: callbacks?.onStatus,
    shouldStop: callbacks?.shouldStop,
  });

  if (!bp.openingMarkdown || !Array.isArray(bp.sections) || bp.sections.length === 0) {
    throw new Error(bp.error ?? 'Could not plan the lecture blueprint.');
  }

  const parts: string[] = [bp.openingMarkdown.trim()];
  const gist = bp.gistSummary?.trim() || '';
  callbacks?.onPartial?.(parts.join('\n\n'), gist);

  const summaries: string[] = [];
  const totalSections = bp.sections.length;
  let lastProvider = bp.provider ?? 'AI';

  for (let idx = 0; idx < totalSections; idx += 1) {
    if (callbacks?.shouldStop?.()) {
      throw new Error('Generation stopped.');
    }
    const sec = bp.sections[idx];
    callbacks?.onStatus?.(
      `Pass 2 (${idx + 1}/${totalSections}): Lecturing "${sec.title.slice(0, 36)}"…`
    );
    const secData = await fetchAiStepWithRetry<{
      markdown?: string;
      sectionSummary?: string;
      provider?: string;
      error?: string;
    }>({
      payload: {
        mode: 'GENERATE_SECTION',
        ...params,
        section: sec,
        sectionIndex: idx,
        totalSections,
        priorSummary: summaries.join(' '),
      },
      fallbackMessage: `Could not generate section ${idx + 1}.`,
      label: `section ${idx + 1}`,
      onStatus: callbacks?.onStatus,
      shouldStop: callbacks?.shouldStop,
    });
    if (!secData.markdown) {
      throw new Error(secData.error ?? `Could not generate section ${idx + 1}.`);
    }
    parts.push(secData.markdown.trim());
    if (secData.sectionSummary) summaries.push(secData.sectionSummary.trim());
    if (secData.provider) lastProvider = secData.provider;
    callbacks?.onPartial?.(parts.join('\n\n'), gist);
  }

  if (callbacks?.shouldStop?.()) {
    throw new Error('Generation stopped.');
  }

  callbacks?.onStatus?.('Pass 3: Writing Explain It Back & practice quiz…');
  const quizData = await fetchAiStepWithRetry<{
    markdown?: string;
    provider?: string;
    error?: string;
  }>({
    payload: {
      mode: 'GENERATE_QUIZ',
      ...params,
      sectionSummaries: summaries,
    },
    fallbackMessage: 'Could not write practice questions.',
    label: 'practice quiz',
    onStatus: callbacks?.onStatus,
    shouldStop: callbacks?.shouldStop,
  });
  if (!quizData.markdown) {
    throw new Error(quizData.error ?? 'Could not write practice questions.');
  }
  parts.push(quizData.markdown.trim());

  return {
    content: parts.join('\n\n'),
    gistSummary: gist,
    provider: quizData.provider ?? lastProvider,
    discipline: bp.discipline ?? params.discipline,
  };
}

