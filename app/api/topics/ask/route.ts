import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import Groq from 'groq-sdk';
import { authOptions } from '@/lib/auth';
import { AiServiceError, generateAiAnswer } from '@/lib/ai/aiService';
import { recordAiCallOutcome } from '@/lib/ai/quotaTracker';
import { checkAndRecordRateLimit } from '@/lib/security';

export const maxDuration = 45;
export const dynamic = 'force-dynamic';

interface HistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

function sanitizeHistory(raw: unknown): HistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-6)
    .flatMap((entry): HistoryMessage[] => {
      if (!entry || typeof entry !== 'object') return [];
      const rec = entry as Record<string, unknown>;
      const role = rec.role === 'assistant' ? 'assistant' : rec.role === 'user' ? 'user' : null;
      const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 1200) : '';
      return role && text ? [{ role, text }] : [];
    });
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
        { error: 'Sign in with Google to ask Jotta Tutor questions.' },
        { status: 401 }
      );
    }

    try {
      const rate = await checkAndRecordRateLimit(userId, 'topic_ask_tutor', 25, 60_000 * 10);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Tutor limit reached for now. Take a quick breather and try again in a few minutes.' },
          { status: 429 }
        );
      }
    } catch (rateErr) {
      console.warn('Ask Jotta rate-limit check skipped:', rateErr);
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

    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim().slice(0, 40) : '';
    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim().slice(0, 160) : '';
    const sectionTitle = typeof body.sectionTitle === 'string' ? body.sectionTitle.trim().slice(0, 160) : '';
    const excerpt = typeof body.excerpt === 'string' ? body.excerpt.trim().slice(0, 2500) : '';
    const mode = typeof body.mode === 'string' ? body.mode.trim() : 'TUTOR';
    const history = sanitizeHistory(body.history);

    if (!question || question.length > 700) {
      return NextResponse.json(
        { error: 'Ask a clear question (under 700 characters).' },
        { status: 400 }
      );
    }

    const systemInstruction = `You are Jotta Tutor, a calm, sharp university tutor helping Nigerian undergraduates truly understand concepts fast.
Rules:
- Keep answers concise, structured, and easy to read on a phone (usually 90–200 words).
- Start directly with the explanation (no fluff or "Great question!").
- Preserve exact academic terminology and never fabricate citations, statutes, or page numbers.
- If the student asks for a simpler explanation, use one crisp everyday analogy.
- If the student asks about exam traps, point out the exact mistake students lose marks on.
- If the student changes subject away from the lesson excerpt, answer their actual question naturally.
- Use clean, plain readable text with short bullet points ("- ") if helpful. Avoid unnecessary asterisks or heavy markdown; only italicize real binomial scientific names if needed. No raw HTML, no decorative emoji.`;

    const contextBlock = [
      courseCode ? `Course: ${courseCode}` : '',
      topicTitle ? `Lesson: ${topicTitle}` : '',
      sectionTitle ? `Section: ${sectionTitle}` : '',
      excerpt ? `Lesson excerpt:\n"""\n${excerpt}\n"""` : '',
      mode !== 'TUTOR' ? `Requested style: ${mode}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const historyBlock = history.length
      ? `\nRecent conversation:\n${history
          .map((m) => `${m.role === 'user' ? 'Student' : 'Jotta'}: ${m.text}`)
          .join('\n')}`
      : '';

    const fullPrompt = `${contextBlock}${historyBlock}\n\nStudent question: ${question}`;

    const groqKey = getValidGroqKey();
    if (groqKey) {
      try {
        const groq = new Groq({ apiKey: groqKey, timeout: 5_500, maxRetries: 0 });
        const completion = await groq.chat.completions.create({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.35,
          max_tokens: 600,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: fullPrompt },
          ],
        });
        const reply = completion.choices[0]?.message?.content?.trim() ?? '';
        if (reply) {
          recordAiCallOutcome({ keyName: 'GROQ_API_KEY', feature: 'study_ai', outcome: 'ok' });
          return NextResponse.json({ reply, provider: 'GROQ' });
        }
      } catch (groqErr) {
        const msg = groqErr instanceof Error ? groqErr.message : String(groqErr);
        const isQuota = /\b429\b|rate.?limit|quota/i.test(msg);
        recordAiCallOutcome({
          keyName: 'GROQ_API_KEY',
          feature: 'study_ai',
          outcome: isQuota ? 'quota' : 'error',
        });
        console.warn('Ask Jotta Groq call failed; falling back to Gemini:', groqErr);
      }
    }

    const reply = await generateAiAnswer(fullPrompt, undefined, {
      systemInstruction,
      thinkingLevel: 'low',
      timeoutMs: 7_500,
      feature: 'study_ai',
    });
    return NextResponse.json({ reply, provider: 'GEMINI' });
  } catch (error) {
    if (error instanceof AiServiceError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Ask Jotta tutor error:', error);
    return NextResponse.json(
      { error: 'Jotta Tutor could not reply right now. Please try again in a moment.' },
      { status: 502 }
    );
  }
}
