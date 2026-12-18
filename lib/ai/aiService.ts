import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = 'gemini-2.5-flash';

export interface AiImage {
  data: string;
  mimeType: string;
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('status' in error && Number(error.status) === 429) return true;
  if ('statusCode' in error && Number(error.statusCode) === 429) return true;
  return 'message' in error && typeof error.message === 'string' && /\b429\b|quota|rate.?limit/i.test(error.message);
}

export async function generateAiAnswer(prompt: string, image?: AiImage): Promise<string> {
  const keys = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
  ].filter((key): key is string => Boolean(key?.trim()));

  if (!keys.length) {
    throw new Error('No Gemini API keys are configured.');
  }

  let lastQuotaError: unknown;
  for (const key of keys) {
    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const contents = image
        ? [
            prompt,
            {
              inlineData: {
                data: image.data,
                mimeType: image.mimeType,
              },
            },
          ]
        : prompt;
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
      });
      return response.text ?? '';
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      lastQuotaError = error;
    }
  }

  throw new Error('All configured Gemini API keys have reached quota limits.', {
    cause: lastQuotaError,
  });
}
