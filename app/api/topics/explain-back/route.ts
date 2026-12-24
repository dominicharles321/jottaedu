import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import Groq from 'groq-sdk';
import { authOptions } from '@/lib/auth';
import { AiServiceError, generateAiAnswer } from '@/lib/ai/aiService';
import { recordAiCallOutcome } from '@/lib/ai/quotaTracker';
import { checkAndRecordRateLimit } from '@/lib/security';

export const maxDuration = 45;
export const dynamic = 'force-dynamic';

interface ExplainBackResult {
  verdict: 'SOLID' | 'ALMOST' | 'RETRY';
  strengths: string;
  gap: string;
  sharperLine: string;
}

function stripFence(value: string): string {
  return value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

function parseFeedback(raw: string): ExplainBackResult {
  const parsed: unknown = JSON.parse(stripFence(raw));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid feedback JSON.');
  }
  const rec = parsed as Record<string, unknown>;
  const verdictRaw = typeof rec.verdict === 'string' ? rec.verdict.toUpperCase() : 'ALMOST';
  const verdict: ExplainBackResult['verdict'] =
    verdictRaw === 'SOLID' || verdictRaw === 'RETRY' ? verdictRaw : 'ALMOST';
  const strengths = typeof rec.strengths === 'string' ? rec.strengths.trim().slice(0, 500) : '';
  const gap = typeof rec.gap === 'string' ? rec.gap.trim().slice(0, 500) : '';
  const sharperLine =
    typeof rec.sharperLine === 'string' ? rec.sharperLine.trim().slice(0, 500) : '';
  if (!strengths || !gap || !sharperLine) {
    throw new Error('Incomplete feedback JSON.');
  }
  return { verdict, strengths, gap, sharperLine };
}

const PLACEHOLDER_KEY_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE|CHANGE_?ME|ENTER_|INSERT_|XXX)/i;

function getValidGroqKey(): string | null {
  const raw = process.env.GROQ_API_KEY?.trim();
  if (!raw || raw.length < 16 || PLACEHOLDER_KEY_RE.test(raw)) return null;
  return raw;
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in with Google to get feedback on your explanation.' },
        { status: 401 }
      );
    }

    try {
      const rate = await checkAndRecordRateLimit(userId, 'topic_explain_back', 20, 60_000 * 10);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Feedback limit reached for now. Try again in a few minutes.' },
          { status: 429 }
        );
      }
    } catch (rateErr) {
      console.warn('Explain It Back rate-limit check skipped:', rateErr);
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const promptText = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 500) : '';
    const studentAnswer = typeof body.answer === 'string' ? body.answer.trim() : '';
    const excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim().slice(0, 2200) : '';
    const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim().slice(0, 40) : '';
    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim().slice(0, 160) : '';

    if (studentAnswer.length < 8 || studentAnswer.length > 1000) {
      return NextResponse.json(
        { error: 'Write at least a short sentence (8–1000 characters) so Jotta can check your understanding.' },
        { status: 400 }
      );
    }

    const aiPrompt = `Evaluate a university student's Feynman ("Explain It Back") answer accurately and kindly.
Course: ${courseCode} — ${topicTitle}
Prompt asked: ${promptText || 'Explain the main idea in your own words.'}
Lesson context:
"""
${excerpt}
"""
Student's explanation:
"""
${studentAnswer}
"""

Return ONLY valid JSON with these exact keys:
{
  "verdict": "SOLID" | "ALMOST" | "RETRY",
  "strengths": "1 crisp sentence naming what they got right (or honest encouragement if off track).",
  "gap": "1–2 crisp sentences identifying the exact missing link, vague phrase, or misconception (if SOLID, give one small nuance to deepen mastery).",
  "sharperLine": "One crisp, accurate 1–2 sentence version they can remember for exams."
}
No markdown fences, no emoji.`;

    const groqKey = getValidGroqKey();
    if (groqKey) {
      try {
        const groq = new Groq({ apiKey: groqKey, timeout: 5_500, maxRetries: 0 });
        const completion = await groq.chat.completions.create({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: aiPrompt }],
        });
        const raw = completion.choices[0]?.message?.content ?? '';
        if (raw.trim()) {
          recordAiCallOutcome({ keyName: 'GROQ_API_KEY', feature: 'study_ai', outcome: 'ok' });
          return NextResponse.json({ ...parseFeedback(raw), provider: 'GROQ' });
        }
      } catch (groqErr) {
        const msg = groqErr instanceof Error ? groqErr.message : String(groqErr);
        const isQuota = /\b429\b|rate.?limit|quota/i.test(msg);
        recordAiCallOutcome({
          keyName: 'GROQ_API_KEY',
          feature: 'study_ai',
          outcome: isQuota ? 'quota' : 'error',
        });
        console.warn('Explain It Back Groq failed; falling back to Gemini:', groqErr);
      }
    }

    const raw = await generateAiAnswer(aiPrompt, undefined, {
      thinkingLevel: 'low',
      timeoutMs: 7_500,
      feature: 'study_ai',
      responseFormat: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            verdict: { type: 'string' },
            strengths: { type: 'string' },
            gap: { type: 'string' },
            sharperLine: { type: 'string' },
          },
          required: ['verdict', 'strengths', 'gap', 'sharperLine'],
        },
      },
    });
    return NextResponse.json({ ...parseFeedback(raw), provider: 'GEMINI' });
  } catch (error) {
    if (error instanceof AiServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Explain It Back error:', error);
    return NextResponse.json(
      { error: 'Could not review your explanation right now. Please try again.' },
      { status: 502 }
    );
  }
}
