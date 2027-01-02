import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import Groq from 'groq-sdk';
import { authOptions } from '@/lib/auth';
import { AiServiceError, generateAiAnswer, isGeminiConfigured } from '@/lib/ai/aiService';
import { recordAiCallOutcome } from '@/lib/ai/quotaTracker';
import { db } from '@/lib/db';
import { getJottaDayKey } from '@/lib/jottaDay';
import { checkUserAccessAndDevice, setDeviceCookie } from '@/lib/deviceLock';
import { sanitizePlainText } from '@/lib/security';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const FREE_DAILY_LIMIT = 5;
const PASS_DAILY_LIMIT = 25;
const PLACEHOLDER_KEY_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE|CHANGE_?ME|ENTER_|INSERT_|XXX)/i;

const COACH_SYSTEM_INSTRUCTION = [
  'You are a clear, supportive Nigerian university study coach helping undergraduates learn the method.',
  'Format your response as clean blank-line-separated sections:',
  '- Start with concise numbered teaching steps (each beginning with a crisp heading like "1. Identify the given values" followed by the explanation on the next lines).',
  '- Include a short "Key Points Lecturers Expect" section using "- " bullet lines (units, assumptions, marks, common mistakes).',
  '- Always finish with a final section headed exactly "Write This" showing the exact clean, exam-ready solution the student should write in their notebook or assignment sheet (given values, formula, substituted steps, and clearly stated final answer with units).',
  'Always format every mathematical formula, fraction, exponent, square root, derivative, integral, matrix, Greek letter, and chemical equation in proper textbook LaTeX:',
  '- Use $...$ for inline math inside sentences (for example: $a = 2$, $x^2 + 5x - 3 = 0$, $\\frac{dy}{dx}$).',
  '- Use $$...$$ on its own line for key or multi-step equations (for example: $$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$).',
  '- Never put formulas inside backticks or write ugly ASCII fractions like (-b +/- sqrt(b^2-4ac))/(2a) when LaTeX can render them cleanly.',
  'If an attached image is blurry, cropped, or partially unreadable, state clearly what cannot be read instead of guessing.',
].join('\n');

function getValidGroqKey(): string | null {
  const raw = process.env.GROQ_API_KEY?.trim();
  if (!raw || raw.length < 16 || PLACEHOLDER_KEY_RE.test(raw)) return null;
  return raw;
}

async function generateGroqCoachAnswer(prompt: string): Promise<string | null> {
  const groqKey = getValidGroqKey();
  if (!groqKey) return null;

  try {
    const groq = new Groq({ apiKey: groqKey, timeout: 12_000, maxRetries: 0 });
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      temperature: 0.3,
      max_tokens: 1500,
      messages: [
        { role: 'system', content: COACH_SYSTEM_INSTRUCTION },
        { role: 'user', content: prompt },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim() ?? '';
    if (!text) return null;
    recordAiCallOutcome({ keyName: 'GROQ_API_KEY', feature: 'coach', outcome: 'ok' });
    return text;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const isQuota = /\b429\b|rate.?limit|quota/i.test(msg);
    recordAiCallOutcome({
      keyName: 'GROQ_API_KEY',
      feature: 'coach',
      outcome: isQuota ? 'quota' : 'error',
    });
    console.warn('Assignment coach Groq fallback failed:', msg);
    return null;
  }
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to use Assignment Coach.' },
        { status: 401 }
      );
    }

    const dayKey = getJottaDayKey();
    const accessCheck = await checkUserAccessAndDevice(userId);
    const dailyLimit = accessCheck.hasActivePass ? PASS_DAILY_LIMIT : FREE_DAILY_LIMIT;
    const existingUsage = await db.dailyUsage.findUnique({
      where: { userId_jottaDayKey_actionTag: { userId, jottaDayKey: dayKey, actionTag: 'COACH' } },
      select: { count: true },
    });
    const usedToday = existingUsage?.count ?? 0;
    const geminiReady = isGeminiConfigured();
    const groqReady = Boolean(getValidGroqKey());

    const response = NextResponse.json({
      usedToday,
      remainingToday: Math.max(0, dailyLimit - usedToday),
      dailyLimit,
      hasActivePass: accessCheck.hasActivePass,
      aiConfigured: geminiReady || groqReady,
      imageSupported: geminiReady,
    });
    if (accessCheck.status === 'OK' && accessCheck.setDeviceId) {
      setDeviceCookie(response, accessCheck.setDeviceId);
    }
    return response;
  } catch (error) {
    console.error('Assignment coach status error:', error);
    return NextResponse.json(
      { error: 'Could not load your Assignment Coach allowance right now.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to use Assignment Coach.' },
        { status: 401 }
      );
    }

    const dayKey = getJottaDayKey();
    const accessCheck = await checkUserAccessAndDevice(userId);
    const dailyLimit = accessCheck.hasActivePass ? PASS_DAILY_LIMIT : FREE_DAILY_LIMIT;
    const existingUsage = await db.dailyUsage.findUnique({
      where: { userId_jottaDayKey_actionTag: { userId, jottaDayKey: dayKey, actionTag: 'COACH' } },
      select: { count: true },
    });
    const usedToday = existingUsage?.count ?? 0;
    if (usedToday >= dailyLimit) {
      return NextResponse.json(
        {
          error: accessCheck.hasActivePass
            ? `Daily Assignment Coach limit reached (${dailyLimit}/${dailyLimit}). Resets at 8:00 AM WAT.`
            : `Free daily limit reached (${dailyLimit}/${dailyLimit}). Unlock a Semester Pass for more daily scans.`,
          remainingToday: 0,
          dailyLimit,
        },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const rawQuestion = formData.get('question');
    const rawSubject = formData.get('subject');
    const imageEntry = formData.get('image');

    if (rawQuestion !== null && (typeof rawQuestion !== 'string' || rawQuestion.length > 10_000)) {
      return NextResponse.json(
        { error: 'Enter an assignment question under 10,000 characters.' },
        { status: 400 }
      );
    }
    const question = typeof rawQuestion === 'string' ? rawQuestion.trim() : '';
    const subject =
      typeof rawSubject === 'string' && rawSubject.trim()
        ? sanitizePlainText(rawSubject, 48)
        : 'General';

    let image: { data: string; mimeType: string } | undefined;
    if (imageEntry instanceof File && imageEntry.size > 0) {
      const normalizedType = imageEntry.type.toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(normalizedType)) {
        return NextResponse.json(
          { error: 'Upload a JPEG, PNG, WebP, or HEIC image.' },
          { status: 400 }
        );
      }
      if (imageEntry.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: 'Image must be 8 MB or smaller.' }, { status: 413 });
      }
      image = {
        data: Buffer.from(await imageEntry.arrayBuffer()).toString('base64'),
        mimeType: normalizedType,
      };
    }

    if (!question && !image) {
      return NextResponse.json(
        { error: 'Enter a question or attach an assignment image.' },
        { status: 400 }
      );
    }

    const geminiReady = isGeminiConfigured();
    const groqReady = Boolean(getValidGroqKey());

    if (image && !geminiReady) {
      return NextResponse.json(
        {
          error:
            'Photo scanning needs GEMINI_API_KEY configured on the server. Paste your question as text instead or add GEMINI_API_KEY in Vercel and redeploy.',
          remainingToday: Math.max(0, dailyLimit - usedToday),
          dailyLimit,
        },
        { status: 503 }
      );
    }

    if (!geminiReady && !groqReady) {
      return NextResponse.json(
        {
          error:
            'Assignment Coach is not connected on this server yet. Add GEMINI_API_KEY (or GROQ_API_KEY for text questions) in your host environment variables and redeploy.',
          remainingToday: Math.max(0, dailyLimit - usedToday),
          dailyLimit,
        },
        { status: 503 }
      );
    }

    const prompt = [
      `Course / subject: ${subject}`,
      question
        ? `Student question:\n${question}`
        : 'Read and explain the assignment shown in the attached photo step by step.',
    ].join('\n\n');

    let answer = '';
    if (geminiReady) {
      try {
        answer = await generateAiAnswer(prompt, image, {
          systemInstruction: COACH_SYSTEM_INSTRUCTION,
          thinkingLevel: 'low',
          timeoutMs: 18_000,
          totalTimeoutMs: 42_000,
          feature: 'coach',
        });
      } catch (error) {
        if (!image && groqReady) {
          console.warn('Assignment coach Gemini failed; trying Groq text fallback:', error);
          const fallback = await generateGroqCoachAnswer(prompt);
          if (fallback) {
            answer = fallback;
          } else {
            throw error;
          }
        } else {
          throw error;
        }
      }
    } else if (!image) {
      const fallback = await generateGroqCoachAnswer(prompt);
      if (!fallback) {
        throw new AiServiceError(
          'UPSTREAM_ERROR',
          'Assignment Coach is temporarily unavailable. Please try again in a moment.',
          502
        );
      }
      answer = fallback;
    }

    const updatedUsage = await db.dailyUsage.upsert({
      where: { userId_jottaDayKey_actionTag: { userId, jottaDayKey: dayKey, actionTag: 'COACH' } },
      create: { userId, jottaDayKey: dayKey, actionTag: 'COACH', count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true },
    });

    const response = NextResponse.json({
      answer,
      remainingToday: Math.max(0, dailyLimit - updatedUsage.count),
      dailyLimit,
    });
    if (accessCheck.status === 'OK' && accessCheck.setDeviceId) {
      setDeviceCookie(response, accessCheck.setDeviceId);
    }
    return response;
  } catch (error) {
    if (error instanceof AiServiceError) {
      console.error(`Assignment coach AI error (${error.code}):`, error.message);
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Assignment coach error:', error);
    return NextResponse.json(
      { error: 'Assignment Coach is temporarily unavailable. Please try again.' },
      { status: 500 }
    );
  }
}
