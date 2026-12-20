import { GoogleGenAI, type Interactions } from '@google/genai';

const GEMINI_MODEL = 'gemini-helium';

export interface AiImage {
  data: string;
  mimeType: string;
}

export interface GenerateAiOptions {
  systemInstruction?: string;
}

export type AiServiceErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'QUOTA_EXCEEDED'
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

function getConfiguredKeys(): string[] {
  return [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
  ].filter((key): key is string => Boolean(key?.trim()));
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

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

function isQuotaError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 429) return true;
  const message = getErrorMessage(error);
  return /\b429\b|quota|rate.?limit|resource.?exhausted/i.test(message);
}

function isAuthError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 401 || status === 403) return true;
  const message = getErrorMessage(error);
  return /api.?key.?invalid|invalid.?api.?key|permission.?denied|unauthenticated|api_key_invalid/i.test(message);
}

export async function generateAiAnswer(
  prompt: string,
  image?: AiImage,
  options?: GenerateAiOptions
): Promise<string> {
  const keys = getConfiguredKeys();
  if (!keys.length) {
    throw new AiServiceError(
      'MISSING_KEY',
      'GEMINI_API_KEY is not configured on this server. Add it in your host environment variables (Vercel or Settings > Secrets) and redeploy.',
      503
    );
  }

  const input: string | Array<Interactions.Content> = image
    ? [
        {
          type: 'image',
          data: image.data,
          mime_type: image.mimeType,
        },
        {
          type: 'text',
          text: prompt,
        },
      ]
    : prompt;

  let lastQuotaError: unknown;
  for (const key of keys) {
    try {
      const ai = new GoogleGenAI({
        apiKey: key,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input,
        system_instruction: options?.systemInstruction,
        store: false,
      });

      const text = interaction.output_text?.trim() ?? '';
      if (!text) {
        throw new AiServiceError(
          'EMPTY_RESPONSE',
          'The AI returned an empty explanation. Try taking a clearer photo or adding a short prompt.',
          502
        );
      }
      return text;
    } catch (error) {
      if (error instanceof AiServiceError) throw error;
      if (isQuotaError(error)) {
        lastQuotaError = error;
        continue;
      }
      if (isAuthError(error)) {
        throw new AiServiceError(
          'INVALID_KEY',
          'The configured GEMINI_API_KEY was rejected. Verify it in your host environment variables (Vercel or Settings > Secrets) and redeploy.',
          503,
          { cause: error }
        );
      }
      throw new AiServiceError(
        'UPSTREAM_ERROR',
        'Could not reach Gemini AI right now. Please try again in a moment.',
        502,
        { cause: error }
      );
    }
  }

  throw new AiServiceError(
    'QUOTA_EXCEEDED',
    'Gemini AI is busy right now because today’s API quota is exhausted. Please try again later.',
    429,
    { cause: lastQuotaError }
  );
}
