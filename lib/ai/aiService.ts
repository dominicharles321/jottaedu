import { GoogleGenAI, type Interactions } from '@google/genai';
import {
  type AiFeatureTag,
  type AiKeyCandidate,
  pickOrderedGeminiKeys,
  recordAiCallOutcome,
} from '@/lib/ai/quotaTracker';

const GEMINI_MODEL = 'gemini-helium';
const PLACEHOLDER_KEY_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE|CHANGE_?ME|ENTER_|INSERT_|XXX)/i;

export interface AiImage {
  data: string;
  mimeType: string;
}

export interface GenerateAiOptions {
  systemInstruction?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  responseFormat?: Interactions.TextResponseFormat;
  timeoutMs?: number;
  totalTimeoutMs?: number;
  feature?: AiFeatureTag;
}

export type AiServiceErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT'
  | 'EMPTY_RESPONSE'
  | 'UPSTREAM_ERROR';

export class AiServiceError extends Error {
  readonly code: AiServiceErrorCode;
  readonly statusCode: number;

  constructor(code: AiServiceErrorCode, message: string, statusCode: number, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AiServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function getConfiguredKeys(): AiKeyCandidate[] {
  const candidates: Array<{ name: string; raw: string | undefined }> = [
    { name: 'GEMINI_API_KEY', raw: process.env.GEMINI_API_KEY },
    { name: 'GEMINI_API_KEY_2', raw: process.env.GEMINI_API_KEY_2 },
    { name: 'GEMINI_API_KEY_3', raw: process.env.GEMINI_API_KEY_3 },
  ];

  const seen = new Set<string>();
  const valid: AiKeyCandidate[] = [];
  for (const { name, raw } of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed.length < 16 || PLACEHOLDER_KEY_RE.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    valid.push({ name, value: trimmed });
  }
  return valid;
}

export function getConfiguredGeminiKeyNames(): string[] {
  return getConfiguredKeys().map((k) => k.name);
}

export function isGeminiConfigured(): boolean {
  return getConfiguredKeys().length > 0;
}

function getErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  if ('status' in error && Number.isFinite(Number(error.status))) return Number(error.status);
  if ('statusCode' in error && Number.isFinite(Number(error.statusCode))) return Number(error.statusCode);
  return null;
}

/**
 * @google/genai interactions.create() puts API error details inside error.body
 * while error.message is often just "400 API error occurred: {httpMeta...}".
 */
function extractErrorDetails(error: unknown): string {
  const parts: string[] = [];
  if (error instanceof Error && error.message) parts.push(error.message);
  if (typeof error === 'string') parts.push(error);
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.body === 'string') parts.push(record.body);
    else if (record.body && typeof record.body === 'object') {
      try {
        parts.push(JSON.stringify(record.body));
      } catch {
        // Ignore non-serializable body.
      }
    }
    if (typeof record.data$ === 'string') parts.push(record.data$);
    if (record.error && typeof record.error === 'object') {
      try {
        parts.push(JSON.stringify(record.error));
      } catch {
        // Ignore non-serializable nested error.
      }
    }
  }
  return parts.join(' ');
}

function isQuotaError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 429) return true;
  return /\b429\b|quota|rate.?limit|resource.?exhausted/i.test(extractErrorDetails(error));
}

function isAuthError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 401 || status === 403) return true;
  const details = extractErrorDetails(error);
  return /api.?key.?invalid|invalid.?api.?key|api.?key.?not.?valid|permission.?denied|unauthenticated|api_key_invalid|api_key_expired/i.test(
    details
  );
}

export async function generateAiAnswer(
  prompt: string,
  image?: AiImage,
  options?: GenerateAiOptions
): Promise<string> {
  const rawKeys = getConfiguredKeys();
  if (!rawKeys.length) {
    throw new AiServiceError(
      'MISSING_KEY',
      'GEMINI_API_KEY is not configured on this server. Add a valid key in your host environment variables (Vercel or Settings > Secrets) and redeploy.',
      503
    );
  }
  const keys = pickOrderedGeminiKeys(rawKeys);
  const feature: AiFeatureTag = options?.feature ?? (image ? 'coach' : 'other');

  const normalizedMime =
    image?.mimeType?.toLowerCase() === 'image/jpg'
      ? 'image/jpeg'
      : image?.mimeType?.toLowerCase() || 'image/jpeg';

  const input: string | Array<Interactions.Content> = image
    ? [
        {
          type: 'image',
          data: image.data,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: prompt,
        },
      ]
    : prompt;

  let lastError: unknown;
  let sawQuota = false;
  let sawAuth = false;
  let sawTimeout = false;
  let sawEmpty = false;
  const rejectedNames: string[] = [];
  const startedAt = Date.now();
  const perAttemptCapMs =
    typeof options?.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : 25_000;
  const totalBudgetMs =
    typeof options?.totalTimeoutMs === 'number' && options.totalTimeoutMs > 0
      ? options.totalTimeoutMs
      : null;

  for (const { name, value } of keys) {
    const remainingBudgetMs =
      totalBudgetMs !== null ? totalBudgetMs - (Date.now() - startedAt) : perAttemptCapMs;
    if (totalBudgetMs !== null && remainingBudgetMs < 1_500) {
      sawTimeout = true;
      break;
    }
    const timeoutMs =
      totalBudgetMs !== null ? Math.min(perAttemptCapMs, remainingBudgetMs) : perAttemptCapMs;

    try {
      const ai = new GoogleGenAI({
        apiKey: value,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
          timeout: timeoutMs,
        },
      });

      const createPromise = ai.interactions.create({
        model: GEMINI_MODEL,
        input,
        ...(options?.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
        ...(options?.thinkingLevel
          ? { generation_config: { thinking_level: options.thinkingLevel } }
          : {}),
        ...(options?.responseFormat ? { response_format: options.responseFormat } : {}),
        store: false,
      });

      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const interaction = await Promise.race([
        createPromise,
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            recordAiCallOutcome({ keyName: name, feature, outcome: 'error' });
            reject(
              new AiServiceError(
                'TIMEOUT',
                'The AI took too long to respond. Please try again in a moment.',
                504
              )
            );
          }, timeoutMs);
        }),
      ]).finally(() => {
        if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      });

      const text = interaction.output_text?.trim() ?? '';
      if (!text) {
        recordAiCallOutcome({ keyName: name, feature, outcome: 'error' });
        throw new AiServiceError(
          'EMPTY_RESPONSE',
          'The AI returned an empty explanation. Try taking a clearer photo or adding a short prompt.',
          502
        );
      }
      recordAiCallOutcome({ keyName: name, feature, outcome: 'ok' });
      return text;
    } catch (error) {
      lastError = error;
      if (error instanceof AiServiceError) {
        if (error.code === 'TIMEOUT') {
          sawTimeout = true;
          console.warn(`Gemini key ${name} timed out (${timeoutMs}ms); trying next configured key.`);
          continue;
        }
        if (error.code === 'EMPTY_RESPONSE') {
          sawEmpty = true;
          console.warn(`Gemini key ${name} returned empty output; trying next configured key.`);
          continue;
        }
        throw error;
      }

      if (isQuotaError(error)) {
        sawQuota = true;
        recordAiCallOutcome({ keyName: name, feature, outcome: 'quota' });
        console.warn(`Gemini key ${name} hit quota/rate limit; cooling down and trying next configured key.`);
        continue;
      }
      if (isAuthError(error)) {
        sawAuth = true;
        rejectedNames.push(name);
        recordAiCallOutcome({ keyName: name, feature, outcome: 'auth' });
        console.warn(`Gemini key ${name} was rejected; cooling down and trying next configured key.`);
        continue;
      }

      const status = getErrorStatus(error);
      recordAiCallOutcome({ keyName: name, feature, outcome: 'error' });
      console.error(`Gemini key ${name} failed (status=${status ?? 'unknown'}):`, extractErrorDetails(error).slice(0, 300));
      // Try remaining keys on transient 5xx / network errors too.
      if (status === null || status >= 500) {
        continue;
      }

      throw new AiServiceError(
        'UPSTREAM_ERROR',
        `Gemini AI could not process this request (${status}). Try a smaller or clearer image.`,
        502,
        { cause: error }
      );
    }
  }

  if (sawQuota) {
    throw new AiServiceError(
      'QUOTA_EXCEEDED',
      'Gemini AI is busy right now because today’s API quota is exhausted. Please try again later.',
      429,
      { cause: lastError }
    );
  }
  if (sawAuth) {
    const label = rejectedNames.length ? rejectedNames.join(', ') : 'GEMINI_API_KEY';
    throw new AiServiceError(
      'INVALID_KEY',
      `Configured key rejected (${label}). Replace it with a valid key in your host environment variables (Vercel or Settings > Secrets) and redeploy.`,
      503,
      { cause: lastError }
    );
  }
  if (sawTimeout) {
    throw new AiServiceError(
      'TIMEOUT',
      'The AI took too long to respond. Please try again in a moment.',
      504,
      { cause: lastError }
    );
  }
  if (sawEmpty) {
    throw new AiServiceError(
      'EMPTY_RESPONSE',
      'The AI returned an empty explanation. Try taking a clearer photo or adding a short prompt.',
      502,
      { cause: lastError }
    );
  }

  throw new AiServiceError(
    'UPSTREAM_ERROR',
    'Could not reach Gemini AI right now. Please try again in a moment.',
    502,
    { cause: lastError }
  );
}

export interface GenerateTtsOptions {
  voice?: string;
  style?: string;
  model?: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
}

export interface TtsAudioResult {
  audioBase64: string;
  mimeType: string;
}

export async function generateTtsAudio(
  text: string,
  options?: GenerateTtsOptions
): Promise<TtsAudioResult> {
  const rawKeys = getConfiguredKeys();
  if (!rawKeys.length) {
    throw new AiServiceError(
      'MISSING_KEY',
      'GEMINI_API_KEY is not configured on this server.',
      503
    );
  }
  const keys = pickOrderedGeminiKeys(rawKeys);

  const model = options?.model ?? 'gemini-3.8-flash-lite-tts';
  const voice = options?.voice?.trim() || 'Kore';
  const style = options?.style?.trim() || '';

  let lastError: unknown;
  let sawQuota = false;
  let sawAuth = false;

  for (const { name, value } of keys) {
    try {
      const audioAi = new GoogleGenAI({
        apiKey: value,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text,
            ...(style
              ? {
                  annotations: [
                    {
                      type: 'speech_metadata' as const,
                      style,
                    },
                  ],
                }
              : {}),
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      } as Parameters<typeof audioAi.interactions.create>[0]);

      const outputAudio = (interaction as unknown as {
        output_audio?: { data?: string; mime_type?: string };
      }).output_audio;

      const audioBase64 = outputAudio?.data?.trim() ?? '';
      if (!audioBase64) {
        throw new AiServiceError(
          'EMPTY_RESPONSE',
          'Voice generation returned empty audio. Please try again.',
          502
        );
      }
      recordAiCallOutcome({ keyName: name, feature: 'tts', outcome: 'ok' });
      return {
        audioBase64,
        mimeType: outputAudio?.mime_type || 'audio/wav',
      };
    } catch (error) {
      if (error instanceof AiServiceError) throw error;
      lastError = error;

      if (isQuotaError(error)) {
        sawQuota = true;
        recordAiCallOutcome({ keyName: name, feature: 'tts', outcome: 'quota' });
        console.warn(`Gemini TTS key ${name} hit quota; cooling down and trying next key.`);
        continue;
      }
      if (isAuthError(error)) {
        sawAuth = true;
        recordAiCallOutcome({ keyName: name, feature: 'tts', outcome: 'auth' });
        console.warn(`Gemini TTS key ${name} was rejected; cooling down and trying next key.`);
        continue;
      }

      const status = getErrorStatus(error);
      recordAiCallOutcome({ keyName: name, feature: 'tts', outcome: 'error' });
      console.error(
        `Gemini TTS key ${name} failed (status=${status ?? 'unknown'}):`,
        extractErrorDetails(error).slice(0, 300)
      );
      if (status === null || status >= 500) {
        continue;
      }
      throw new AiServiceError(
        'UPSTREAM_ERROR',
        `Natural voice generation failed (${status}). Falling back to device voice.`,
        502,
        { cause: error }
      );
    }
  }

  if (sawQuota) {
    throw new AiServiceError(
      'QUOTA_EXCEEDED',
      'Voice quota is temporarily exhausted. Falling back to device voice.',
      429,
      { cause: lastError }
    );
  }
  if (sawAuth) {
    throw new AiServiceError(
      'INVALID_KEY',
      'Gemini API key was rejected for voice synthesis.',
      503,
      { cause: lastError }
    );
  }

  throw new AiServiceError(
    'UPSTREAM_ERROR',
    'Could not reach Gemini voice service right now.',
    502,
    { cause: lastError }
  );
}
