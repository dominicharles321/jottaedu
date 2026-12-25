import { AiServiceError, generateAiAnswer, isGeminiConfigured } from '@/lib/ai/aiService';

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
  if (!isGeminiConfigured()) {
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
        feature: 'vision_mod',
      }
    );

    return parseImageModerationVerdict(responseText);
  } catch (error) {
    console.warn('Image moderation skipped due to transient AI error:', error instanceof Error ? error.message : error);
    return { allowed: true };
  }
}

const PROFILE_PHOTO_MODERATION_PROMPT = `You are a strict campus safety moderator for a Nigerian university student app.
Inspect this uploaded PROFILE PICTURE carefully for unsafe or prohibited content.
Block the image if it visibly contains ANY of:
1. Gore, graphic violence, blood, severe injuries, wounds, corpses, or self-harm imagery
2. Sexual content, nudity, pornography, exposed genitals/breasts/buttocks, or sexually explicit/suggestive poses
3. Hate symbols, extremist propaganda, or severe harassment imagery
4. Obvious scam/off-platform contact banners (QR codes, phone numbers, URLs/domains)

Normal student portraits, selfies, casual campus photos, study photos, and clean illustrations/avatars are ALLOWED.

Reply ONLY with strict JSON (no markdown fences):
{"blocked": true, "reason": "short plain reason"}
or
{"blocked": false, "reason": ""}`;

export function parseProfilePhotoModerationVerdict(rawText: string): ImageModerationVerdict {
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
            'Profile photo violates safety guidelines (no gore, graphic violence, or sexual content).',
        };
      }
      if (record.blocked === false) {
        return { allowed: true };
      }
    }
  } catch {
    const lower = cleaned.toLowerCase();
    if (/"blocked"\s*:\s*true/.test(lower)) {
      return {
        allowed: false,
        reason:
          'Profile photo violates safety guidelines (no gore, graphic violence, or sexual content).',
      };
    }
    if (/"blocked"\s*:\s*false/.test(lower)) {
      return { allowed: true };
    }
    // Unparseable verdict for profile photos fails closed to prevent unsafe images sneaking through
    return {
      allowed: false,
      reason: 'Could not verify this photo right now. Please try a clearer image.',
    };
  }

  return {
    allowed: false,
    reason: 'Could not verify this photo right now. Please try a clearer image.',
  };
}

const PROFILE_PHOTO_RESPONSE_FORMAT = {
  type: 'text' as const,
  mime_type: 'application/json' as const,
  schema: {
    type: 'object',
    properties: {
      blocked: { type: 'boolean' },
      reason: { type: 'string' },
    },
    required: ['blocked', 'reason'],
  },
};

export function formatProfilePhotoModerationError(error: unknown): string {
  if (error instanceof AiServiceError) {
    if (error.code === 'QUOTA_EXCEEDED') {
      return 'Photo safety check is busy right now (AI quota reached). Please try again in a minute.';
    }
    if (error.code === 'INVALID_KEY') {
      return 'Photo safety check is temporarily unavailable (server AI key issue).';
    }
    if (error.code === 'TIMEOUT') {
      return 'Photo safety check timed out. Try a smaller photo or try again in a moment.';
    }
    if (error.code === 'EMPTY_RESPONSE') {
      return 'Could not read this photo clearly. Try a clearer JPEG or PNG photo.';
    }
  }
  return 'Could not verify this photo right now. Please try again in a moment.';
}

/**
 * Inspects a student profile picture using Gemini Vision to block gore, graphic violence,
 * nudity, sexual content, hate symbols, and contact overlays.
 * Uses structured JSON output, per-key timeout + total failover budget, and fails closed
 * when GEMINI_API_KEY is configured and Vision errors out.
 */
export async function checkProfilePhotoSafety(params: {
  base64: string;
  mimeType: string;
}): Promise<ImageModerationVerdict & { serviceUnavailable?: boolean }> {
  if (!isGeminiConfigured()) {
    return { allowed: true };
  }

  try {
    const responseText = await generateAiAnswer(
      PROFILE_PHOTO_MODERATION_PROMPT,
      {
        data: params.base64,
        mimeType: params.mimeType,
      },
      {
        timeoutMs: 12_000,
        totalTimeoutMs: 24_000,
        thinkingLevel: 'minimal',
        responseFormat: PROFILE_PHOTO_RESPONSE_FORMAT,
        feature: 'profile_photo',
      }
    );

    const verdict = parseProfilePhotoModerationVerdict(responseText);
    if (
      !verdict.allowed &&
      verdict.reason === 'Could not verify this photo right now. Please try a clearer image.'
    ) {
      // Retry once if the first response came back unparseable despite structured JSON.
      const retryText = await generateAiAnswer(
        PROFILE_PHOTO_MODERATION_PROMPT,
        {
          data: params.base64,
          mimeType: params.mimeType,
        },
        {
          timeoutMs: 10_000,
          totalTimeoutMs: 12_000,
          thinkingLevel: 'minimal',
          responseFormat: PROFILE_PHOTO_RESPONSE_FORMAT,
          feature: 'profile_photo',
        }
      );
      return parseProfilePhotoModerationVerdict(retryText);
    }

    return verdict;
  } catch (error) {
    const code = error instanceof AiServiceError ? error.code : 'UNKNOWN';
    console.warn(
      `Profile photo moderation failed (failing closed, code=${code}):`,
      error instanceof Error ? error.message : error
    );
    return {
      allowed: false,
      serviceUnavailable: true,
      reason: formatProfilePhotoModerationError(error),
    };
  }
}

