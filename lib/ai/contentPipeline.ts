import Groq from 'groq-sdk';
import { generateAiAnswer } from '@/lib/ai/aiService';

export interface ExtractedTocChapter {
  chapter: string;
  topics: string[];
}

export interface TopicDraftInput {
  courseCode: string;
  courseTitle: string;
  chapter: string;
  topicTitle: string;
  specialInstructions?: string | null;
}

export interface TopicDraft {
  content: string;
  gistSummary: string;
  provider: 'GROQ' | 'GEMINI';
}

function stripCodeFence(value: string): string {
  return value.trim().replace(/^```(?:json|markdown|md)?\s*/i, '').replace(/\s*```$/, '').trim();
}

function parseToc(value: string): ExtractedTocChapter[] {
  const parsed: unknown = JSON.parse(stripCodeFence(value));
  if (!Array.isArray(parsed)) throw new Error('The AI response did not contain a chapter list.');

  const chapters = parsed.flatMap((entry): ExtractedTocChapter[] => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as Record<string, unknown>;
    const chapter = typeof item.chapter === 'string' ? item.chapter.trim() : '';
    const topics = Array.isArray(item.topics)
      ? item.topics.filter((topic): topic is string => typeof topic === 'string').map((topic) => topic.trim()).filter(Boolean)
      : [];
    return chapter && topics.length ? [{ chapter, topics }] : [];
  });
  if (!chapters.length) throw new Error('No chapters and topic titles could be read from this image.');
  return chapters;
}

function parseDraft(value: string, provider: TopicDraft['provider']): TopicDraft {
  const parsed: unknown = JSON.parse(stripCodeFence(value));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${provider} returned an invalid note draft.`);
  }
  const draft = parsed as Record<string, unknown>;
  const content = typeof draft.content === 'string' ? draft.content.trim() : '';
  const gistSummary = typeof draft.gistSummary === 'string' ? draft.gistSummary.trim() : '';
  if (!content || !gistSummary) throw new Error(`${provider} returned an incomplete note draft.`);
  return { content, gistSummary, provider };
}

export async function extractTocFromImage(
  imageBase64: string,
  mimeType: string,
  courseCode?: string
): Promise<ExtractedTocChapter[]> {
  const prompt = `Read this textbook table-of-contents image and extract its chapter headings and topic titles.
${courseCode ? `Course code for context: ${courseCode}` : ''}
Return only valid JSON in exactly this shape:
[{"chapter":"Chapter 1: Introduction","topics":["Topic title one","Topic title two"]}]
Do not invent unreadable titles. Omit page numbers. Keep the chapter labels and topic wording faithful to the image.`;
  const response = await generateAiAnswer(prompt, { data: imageBase64, mimeType });
  return parseToc(response);
}

function topicDraftPrompt(input: TopicDraftInput): string {
  return `Write a reliable, clear study-note draft for Nigerian undergraduate students.
Course: ${input.courseCode} — ${input.courseTitle}
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
${input.specialInstructions?.trim() ? `Course-specific instructions: ${input.specialInstructions.trim()}` : ''}

Return only a valid JSON object with string fields "content" and "gistSummary".
The "content" must be Markdown that follows these rules exactly:
- Start with a short introduction and use ## section headings for the main sections.
- Include at least one concise "Key Rule:" or "Key Takeaway:" callout on its own paragraph.
- Include an "In Simple Words:" or "Quick Fact:" callout on its own paragraph.
- Include an "Examples:" heading followed by a short bulleted list.
- Finish with a ## Practice Questions section containing 3 multiple-choice questions.
- Format each question with Q1., then options A) through D), then Answer: and Why: lines. Repeat as Q2. and Q3.
- Do not add a separate answer key after the questions. Avoid unsupported factual claims and explain relevant Nigerian context only when appropriate.
The "gistSummary" must be 3–5 concise bullet points, each on its own line, suitable for a 60-second topic summary.
Do not use decorative emoji. Do not wrap either field in Markdown code fences.`;
}

export async function generateTopicDraft(input: TopicDraftInput): Promise<TopicDraft> {
  const prompt = topicDraftPrompt(input);
  if (process.env.GROQ_API_KEY?.trim()) {
    try {
      const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
      const response = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.35,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      });
      const content = response.choices[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('Groq returned an empty note draft.');
      }
      return parseDraft(content, 'GROQ');
    } catch (groqError) {
      try {
        const response = await generateAiAnswer(prompt);
        return parseDraft(response, 'GEMINI');
      } catch (geminiError) {
        throw new Error('Groq and Gemini could not generate a valid note draft.', {
          cause: { groqError, geminiError },
        });
      }
    }
  }

  const response = await generateAiAnswer(prompt);
  return parseDraft(response, 'GEMINI');
}
