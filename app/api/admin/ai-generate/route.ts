import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { AiServiceError } from '@/lib/ai/aiService';
import { extractTocFromImage, generateTopicDraft } from '@/lib/ai/contentPipeline';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const contentType = request.headers.get('content-type') ?? '';
  try {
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
      if (!IMAGE_TYPES.has(image.type)) {
        return NextResponse.json({ error: 'Use a JPEG, PNG, WebP, or GIF image.' }, { status: 400 });
      }
      const courseCode = formData.get('courseCode');
      const chapters = await extractTocFromImage(
        Buffer.from(await image.arrayBuffer()).toString('base64'),
        image.type,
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
    if (body.mode !== 'GENERATE_NOTE') {
      return NextResponse.json({ error: 'Choose a supported AI generation mode.' }, { status: 400 });
    }
    const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : '';
    const courseTitle = typeof body.courseTitle === 'string' ? body.courseTitle.trim() : '';
    const chapter = typeof body.chapter === 'string' ? body.chapter.trim() : '';
    const topicTitle = typeof body.topicTitle === 'string' ? body.topicTitle.trim() : '';
    const specialInstructions =
      typeof body.specialInstructions === 'string' ? body.specialInstructions.trim() : '';
    if (!courseCode || !courseTitle || !chapter || !topicTitle) {
      return NextResponse.json({ error: 'Choose a course and provide a chapter and topic title.' }, { status: 400 });
    }
    if ([courseCode, courseTitle, chapter, topicTitle].some((value) => value.length > 200) || specialInstructions.length > 5000) {
      return NextResponse.json({ error: 'One or more generation fields are too long.' }, { status: 400 });
    }

    return NextResponse.json(await generateTopicDraft({
      courseCode,
      courseTitle,
      chapter,
      topicTitle,
      specialInstructions,
    }));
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
