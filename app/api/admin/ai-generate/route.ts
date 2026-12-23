import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { AiServiceError } from '@/lib/ai/aiService';
import {
  extractTocFromImage,
  generateTopicDiagramSvg,
  generateTopicDraft,
  type AcademicDiscipline,
  type AiProviderPreference,
} from '@/lib/ai/contentPipeline';
import { checkAndRecordRateLimit } from '@/lib/security';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

function resolveImageMimeType(file: File): string | null {
  const raw = (file.type || '').trim().toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (IMAGE_TYPES.has(raw)) return raw;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  return null;
}

const ALLOWED_DISCIPLINES = new Set<AcademicDiscipline>([
  'AUTO',
  'MEDICINE_NURSING',
  'ENGINEERING',
  'MATHEMATICS',
  'COMPUTER_SCIENCE',
  'LAW',
  'ECONOMICS',
  'HISTORY_HUMANITIES',
  'GENERAL_SCIENCE',
]);
const ALLOWED_PROVIDERS = new Set<AiProviderPreference>(['AUTO', 'GROQ', 'GEMINI']);

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    if (!admin.ok) {
      return NextResponse.json({ error: admin.error }, { status: admin.status });
    }

    if (admin.userId) {
      try {
        const rate = await checkAndRecordRateLimit(
          admin.userId,
          'admin_ai_generate',
          30,
          60_000 * 10
        );
        if (!rate.allowed) {
          return NextResponse.json(
            { error: 'AI generation limit reached. Please wait a few minutes and try again.' },
            { status: 429 }
          );
        }
      } catch (rateErr) {
        console.warn('Admin AI rate-limit check skipped:', rateErr);
      }
    }

    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const mode = formData.get('mode');
      const image = formData.get('image');
      if (mode !== 'EXTRACT_TOC' || !(image instanceof File)) {
        return NextResponse.json({ error: 'Upload an image to extract the table of contents.' }, { status: 400 });
      }
      if (image.size <= 0 || image.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: 'The image must be smaller than 8 MB.' }, { status: 400 });
      }
      const normalizedMime = resolveImageMimeType(image);
      if (!normalizedMime) {
        return NextResponse.json({ error: 'Use a JPEG, PNG, WebP, GIF, or HEIC image.' }, { status: 400 });
      }
      const courseCode = formData.get('courseCode');
      const chapters = await extractTocFromImage(
        Buffer.from(await image.arrayBuffer()).toString('base64'),
        normalizedMime,
        typeof courseCode === 'string' ? courseCode.trim() : undefined
      );
      return NextResponse.json({ chapters });
    }

    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    const body = input as Record<string, unknown>;
    if (body.mode === 'GENERATE_DIAGRAM') {
      const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : '';
      const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.trim() : '';
      const chapter = typeof body.chapter === 'string' ? body.chapter.trim() : '';
      const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim() : '';
      const existingContent = typeof body.existingContent === 'string' ? body.existingContent.slice(0, 8000) : '';
      if (!courseCode || !courseTitle || !topicTitle) {
        return NextResponse.json(
          { error: 'Choose a course and provide a topic title to generate a diagram.' },
          { status: 400 }
        );
      }
      return NextResponse.json(
        await generateTopicDiagramSvg({
          courseCode,
          courseTitle,
          chapter: chapter || undefined,
          topicTitle,
          existingContent: existingContent || undefined,
        })
      );
    }

    if (body.mode !== 'GENERATE_NOTE') {
      return NextResponse.json({ error: 'Choose a supported AI generation mode.' }, { status: 400 });
    }
    const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : '';
    const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.trim() : '';
    const chapter = typeof body.chapter === 'string' ? body.chapter.trim() : '';
    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim() : '';
    const specialInstructions =
      typeof body.specialInstructions === 'string' ? body.specialInstructions.trim() : '';
    const rawDiscipline = typeof body.discipline === 'string' ? body.discipline.trim() : 'AUTO';
    const discipline = ALLOWED_DISCIPLINES.has(rawDiscipline as AcademicDiscipline)
      ? (rawDiscipline as AcademicDiscipline)
      : 'AUTO';
    const rawProvider = typeof body.providerPreference === 'string' ? body.providerPreference.trim() : 'AUTO';
    const providerPreference = ALLOWED_PROVIDERS.has(rawProvider as AiProviderPreference)
      ? (rawProvider as AiProviderPreference)
      : 'AUTO';
    const rawCount = Number(body.questionCount);
    const questionCount = [3, 5, 8].includes(rawCount) ? rawCount : 5;

    if (!courseCode || !courseTitle || !chapter || !topicTitle) {
      return NextResponse.json({ error: 'Choose a course and provide a chapter and topic title.' }, { status: 400 });
    }
    if ([courseCode, courseTitle, chapter, topicTitle].some((value) => value.length > 200) || specialInstructions.length > 5000) {
      return NextResponse.json({ error: 'One or more generation fields are too long.' }, { status: 400 });
    }

    const draftInput = {
      courseCode,
      courseTitle,
      chapter,
      topicTitle,
      specialInstructions,
      discipline,
      providerPreference,
      questionCount,
    };

    if (body.stream === true) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (payload: Record<string, unknown>) => {
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
            } catch {
              // stream already closed
            }
          };

          send({ type: 'status', message: 'Benchmarking curriculum & structuring draft…' });
          let tick = 0;
          const messages = [
            'Writing Simple, Academic & Exam Lens explanations…',
            'Drafting diagram, worked examples & quiz checks…',
            'Finalizing formatted study note…',
          ];
          const heartbeat = setInterval(() => {
            send({ type: 'status', message: messages[Math.min(tick, messages.length - 1)] });
            tick += 1;
          }, 2500);

          try {
            const draft = await generateTopicDraft(draftInput);
            send({ type: 'result', ...draft });
          } catch (streamErr) {
            const errMsg =
              streamErr instanceof AiServiceError
                ? streamErr.message
                : streamErr instanceof Error
                  ? streamErr.message
                  : 'AI generation failed. Please try again.';
            send({ type: 'error', error: errMsg });
          } finally {
            clearInterval(heartbeat);
            try {
              controller.close();
            } catch {
              // ignore double close
            }
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return NextResponse.json(await generateTopicDraft(draftInput));
  } catch (error) {
    if (error instanceof AiServiceError) {
      console.error(`Admin AI content generation failed (${error.code}):`, error.message);
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Admin AI content generation failed:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'AI generation failed. Please try again.' },
      { status: 502 }
    );
  }
}
