import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generateAiAnswer } from '@/lib/ai/aiService';
import { db } from '@/lib/db';
import { getJottaDayKey } from '@/lib/jottaDay';
import { checkUserAccessAndDevice } from '@/lib/deviceLock';
import { sanitizePlainText } from '@/lib/security';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);
const FREE_DAILY_LIMIT = 5;
const PASS_DAILY_LIMIT = 25;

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
    if ((existingUsage?.count ?? 0) >= dailyLimit) {
      return NextResponse.json(
        {
          error: accessCheck.hasActivePass
            ? `Daily Assignment Coach limit reached (${dailyLimit}/${dailyLimit}). Resets at 8:00 AM WAT.`
            : `Free daily limit reached (${dailyLimit}/${dailyLimit}). Unlock a Semester Pass for more daily scans.`,
        },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const rawQuestion = formData.get('question');
    const rawSubject = formData.get('subject');
    const imageEntry = formData.get('image');

    if (typeof rawQuestion !== 'string' || rawQuestion.length > 10_000) {
      return NextResponse.json({ error: 'Enter an assignment question under 10,000 characters.' }, { status: 400 });
    }
    const question = rawQuestion.trim();
    const subject = typeof rawSubject === 'string' ? sanitizePlainText(rawSubject, 48) : 'General';

    let image: { data: string; mimeType: string } | undefined;
    if (imageEntry instanceof File && imageEntry.size > 0) {
      if (!ALLOWED_IMAGE_TYPES.has(imageEntry.type)) {
        return NextResponse.json({ error: 'Upload a JPEG, PNG, WebP, or HEIC image.' }, { status: 400 });
      }
      if (imageEntry.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: 'Image must be 8 MB or smaller.' }, { status: 413 });
      }
      image = {
        data: Buffer.from(await imageEntry.arrayBuffer()).toString('base64'),
        mimeType: imageEntry.type,
      };
    }

    if (!question && !image) {
      return NextResponse.json({ error: 'Enter a question or attach an assignment image.' }, { status: 400 });
    }

    const prompt = [
      'Act as a clear, supportive Nigerian university study coach.',
      `Subject area: ${subject}.`,
      'Explain the assignment step by step, state assumptions, and highlight the key points a lecturer expects.',
      'If the image is unclear, say what cannot be read instead of guessing.',
      question ? `Student question:\n${question}` : 'Explain the assignment shown in the attached image.',
    ].join('\n\n');

    const answer = await generateAiAnswer(prompt, image);

    const updatedUsage = await db.dailyUsage.upsert({
      where: { userId_jottaDayKey_actionTag: { userId, jottaDayKey: dayKey, actionTag: 'COACH' } },
      create: { userId, jottaDayKey: dayKey, actionTag: 'COACH', count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true },
    });

    return NextResponse.json({
      answer,
      remainingToday: Math.max(0, dailyLimit - updatedUsage.count),
      dailyLimit,
    });
  } catch (error) {
    console.error('Assignment coach error:', error);
    return NextResponse.json({ error: 'Assignment Coach is temporarily unavailable. Please try again.' }, { status: 500 });
  }
}
