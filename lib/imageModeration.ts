import { generateAiAnswer } from '@/lib/ai/aiService';

export interface ImageModerationVerdict {
  allowed: boolean;
  reason?: string;
}

const IMAGE_MODERATION_PROMPT = `You are a strict campus safety moderator for a Nigerian university student app.
Inspect this uploaded image carefully for ANY bypass of the platform's "no links, no phone numbers" policy.
Block the image ONLY if it visibly contains any of:
1. Phone numbers (e.g., 080/081/090/091/070/+234 numbers, spaced/dashed/written-out digits, WhatsApp contact numbers)
2. Website URLs, domain names, short links, or obfuscated links (e.g., .com, .ng, wa.me, t.me, bit.ly, linktr.ee, "wa . me", etc.)
3. QR codes or barcodes intended to redirect users off-platform
4. Social contact handles promoted for off-platform DMs (e.g., "WhatsApp me", "DM on Telegram @...", "Call/Text for runs/expo")
5. Exam-runs / leaked question / result-upgrade / payment scam adverts

Normal lecture notes, textbooks, past questions, campus photos, memes, selfies, and screenshots of Jotta are ALLOWED as long as they don't show contact phone numbers, URLs/domains, QR codes, or scam ads.

Reply ONLY with strict JSON (no markdown fences):
{"blocked": true, "reason": "short plain reason"}
or
{"blocked": false, "reason": ""}`;

export function parseImageModerationVerdict(rawText: string): ImageModerationVerdict {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (record.blocked === true) {
        const rawReason = typeof record.reason === 'string' ? record.reason.trim() : '';
        return {
          allowed: false,
          reason:
            rawReason.slice(0, 140) ||
            'Image contains a phone number, link, QR code, or off-platform contact info.',
        };
      }
      if (record.blocked === false) {
        return { allowed: true };
      }
    }
  } catch {
    // Fallback heuristic if the model returned non-JSON prose
    const lower = cleaned.toLowerCase();
    if (/"blocked"\s*:\s*true/.test(lower)) {
      return {
        allowed: false,
        reason: 'Image contains a phone number, link, QR code, or off-platform contact info.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Inspects an uploaded photo using Gemini Vision to catch phone numbers, URLs,
 * QR codes, and scam/runs adverts embedded inside images.
 * Fails open on missing key or transient API timeout so uploads don't hard-break.
 */
export async function checkImageForBannedContactInfo(params: {
  base64: string;
  mimeType: string;
}): Promise<ImageModerationVerdict> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return { allowed: true };
  }

  try {
    const responseText = await generateAiAnswer(
      IMAGE_MODERATION_PROMPT,
      {
        data: params.base64,
        mimeType: params.mimeType,
      },
      {
        timeoutMs: 7000,
        thinkingLevel: 'minimal',
      }
    );

    return parseImageModerationVerdict(responseText);
  } catch (error) {
    console.warn('Image moderation skipped due to transient AI error:', error instanceof Error ? error.message : error);
    return { allowed: true };
  }
}
