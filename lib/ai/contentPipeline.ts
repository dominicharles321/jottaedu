import Groq from 'groq-sdk';
import { type Interactions } from '@google/genai';
import { generateAiAnswer } from '@/lib/ai/aiService';

export type AcademicDiscipline =
  | 'AUTO'
  | 'MEDICINE_NURSING'
  | 'ENGINEERING'
  | 'MATHEMATICS'
  | 'COMPUTER_SCIENCE'
  | 'LAW'
  | 'ECONOMICS'
  | 'HISTORY_HUMANITIES'
  | 'GENERAL_SCIENCE';

export type AiProviderPreference = 'AUTO' | 'GROQ' | 'GEMINI';
export type LectureDepth = 'STANDARD' | 'DEEP';

export interface LectureDepthConfig {
  depth: LectureDepth;
  sectionCount: number;
  maxSections: number;
  minWords: number;
  maxWords: number;
  requireSvg: boolean;
  workedExampleLabel: string;
}

export function getLectureDepthConfig(depth?: LectureDepth): LectureDepthConfig {
  if (depth === 'DEEP') {
    return {
      depth: 'DEEP',
      sectionCount: 5,
      maxSections: 5,
      minWords: 450,
      maxWords: 680,
      requireSvg: true,
      workedExampleLabel: 'TWO OR THREE',
    };
  }
  return {
    depth: 'STANDARD',
    sectionCount: 3,
    maxSections: 4,
    minWords: 350,
    maxWords: 550,
    requireSvg: false,
    workedExampleLabel: 'ONE OR TWO',
  };
}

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
  discipline?: AcademicDiscipline;
  providerPreference?: AiProviderPreference;
  questionCount?: number;
  depth?: LectureDepth;
  fastMode?: boolean;
}

export interface TopicDraft {
  content: string;
  gistSummary: string;
  provider: 'GROQ' | 'GEMINI';
  discipline: Exclude<AcademicDiscipline, 'AUTO'>;
}

export interface LectureSectionSpec {
  title: string;
  goal: string;
  termsToIntroduceFromZero: string[];
  includeWorkedSteps: boolean;
  includeFadedPractice: boolean;
  includeQuickCheck: boolean;
  includePauseAndWhy: boolean;
}

export interface LectureBlueprint {
  openingMarkdown: string;
  sections: LectureSectionSpec[];
  gistSummary: string;
  provider: 'GROQ' | 'GEMINI';
  discipline: Exclude<AcademicDiscipline, 'AUTO'>;
}

export interface LectureSectionResult {
  markdown: string;
  sectionSummary: string;
  provider: 'GROQ' | 'GEMINI';
}

export const DISCIPLINE_LABELS: Record<AcademicDiscipline, string> = {
  AUTO: 'Auto-detect from course',
  MEDICINE_NURSING: 'Medicine & Nursing',
  ENGINEERING: 'Engineering',
  MATHEMATICS: 'Mathematics & Stats',
  COMPUTER_SCIENCE: 'Computer Science',
  LAW: 'Law',
  ECONOMICS: 'Economics & Business',
  HISTORY_HUMANITIES: 'History & Humanities',
  GENERAL_SCIENCE: 'General Sciences',
};

export function inferDiscipline(
  courseCode: string,
  courseTitle: string,
  requested?: AcademicDiscipline
): Exclude<AcademicDiscipline, 'AUTO'> {
  if (requested && requested !== 'AUTO') return requested;
  const hay = `${courseCode} ${courseTitle}`.toUpperCase();

  if (/\b(NSC|NUR|MED|ANA|PIO|PUH|PHM|MLS|BCH|MBBS|CLINIC|ANATOMY|NURSING|PHYSIOLOG|PHARMAC|HEALTH|PATOLOG|PATHOLOG)\b/.test(hay)) {
    return 'MEDICINE_NURSING';
  }
  if (/\b(ENG|MEE|EEE|CVE|CHE|CPE|PET|AGE|MME|MECH|ELEC|CIVIL|THERMO|STATICS|CIRCUIT|FLUID|DRAWING)\b/.test(hay)) {
    return 'ENGINEERING';
  }
  if (/\b(MTH|MAT|STA|AMS|CALCULUS|ALGEBRA|GEOMETR|STATIST|MATH)\b/.test(hay)) {
    return 'MATHEMATICS';
  }
  if (/\b(CSC|COS|SEN|IFT|CYB|DTS|PROGRAM|COMPUT|ALGORITHM|SOFTWARE|DATABASE|NETWORK)\b/.test(hay)) {
    return 'COMPUTER_SCIENCE';
  }
  if (/\b(LAW|JUR|PUL|CIL|LEGAL|TORT|CONTRACT|CONSTITUT|CRIMINAL|STATUTE)\b/.test(hay)) {
    return 'LAW';
  }
  if (/\b(ECN|ECO|ACC|FIN|BUS|ECON|ACCOUNT|FINANC|MARKET|MACRO|MICRO|MANAGE)\b/.test(hay)) {
    return 'ECONOMICS';
  }
  if (/\b(HIS|GST|LIT|PHL|SOC|POS|POL|ENGLISH|HISTORY|PHILOSOPH|SOCIOLOG|POLITIC)\b/.test(hay)) {
    return 'HISTORY_HUMANITIES';
  }
  return 'GENERAL_SCIENCE';
}

function disciplineInstructions(discipline: Exclude<AcademicDiscipline, 'AUTO'>): string {
  switch (discipline) {
    case 'MEDICINE_NURSING':
      return 'Use clinical teaching rigor: include normal physiological ranges, anatomical relationships, bedside safety checks, and realistic Nigerian hospital scenarios (without fabricating specific hospital statistics). Include a flow pathway or clean SVG schematic.';
    case 'ENGINEERING':
      return 'Use engineering rigor: state equations clearly, define every variable and SI unit from scratch, state sign conventions, walk through every calculation step conversationally, and include a clear flow diagram or clean SVG schematic.';
    case 'MATHEMATICS':
      return 'Build from concrete numbers and everyday motion/change BEFORE formal symbols. Never drop a rule name (like Power Rule, Chain Rule, or Quotient Rule) without first showing why the pattern happens step by step, then naming it. Use detailed ```steps walkthroughs showing every algebra step, one ```faded practice problem, and a clean SVG or flow diagram.';
    case 'COMPUTER_SCIENCE':
      return 'Introduce ideas with real-world analogies first, include clean pseudocode or code snippets (in inline backticks or short lists), explain time/space trade-offs in plain words before Big-O symbols, and include an execution flow diagram.';
    case 'LAW':
      return 'Respect legal methodology: introduce each legal concept with an everyday Nigerian dispute first, then state the governing principle, key elements/tests, and application to a short hypothetical scenario. NEVER invent fake case citations or fake statutory section numbers.';
    case 'ECONOMICS':
      return 'Ground every concept in relatable Nigerian market/campus examples first, explain core assumptions and relationships (e.g. marginal vs average) conversationally before formulas, include a short numerical application, and a clear flow or SVG chart.';
    case 'HISTORY_HUMANITIES':
      return 'Explain events conversationally like storytelling grounded in cause-and-effect, introduce key analytical terms in plain words before formalizing them, compare competing perspectives, and never invent quotes or primary source dates.';
    case 'GENERAL_SCIENCE':
    default:
      return 'Start with tangible everyday phenomena before scientific jargon, define every symbol and unit clearly, explain mechanisms step-by-step like a patient lecturer, and include a clean flow or SVG visual.';
  }
}

const LECTURE_VOICE_RULES = `CONVERSATIONAL LECTURE & ZERO-JARGON RULES (CRITICAL):
1. VOICE: Teach like a warm, sharp lecturer talking directly to a beginner student sitting in front of you — conversational, encouraging, and crystal clear ("Picture this for a second...", "Pause right here and look at why that happens...", "Before we touch any scary formula..."). Never write dry, robotic textbook walls.
2. INTRODUCE BEFORE NAMING (NEVER DROP SUDDEN JARGON): Never mention a technical rule or term (e.g., "Power Rule", "Chain Rule", "Stoichiometry", "Consideration", "Osmosis") as if the student already knows it! Always:
   a) First show the everyday intuition or concrete numbers so the student sees the pattern with their own eyes.
   b) Walk through WHY it behaves that way in plain English.
   c) ONLY THEN attach the official name ("Notice how the exponent jumped to the front and dropped by 1? Because of that shortcut, lecturers call this the **Power Rule**.").
3. NO SKIPPED MICRO-STEPS: Never jump from Step A to Step C assuming the student will "just see" the algebra, mechanism, or logic between them. Explain every single bridge.`;

function stripCodeFence(value: string): string {
  return value.trim().replace(/^```(?:json|markdown|md)?\s*/i, '').replace(/\s*```$/, '').trim();
}

function extractJsonValue(raw: string): unknown {
  const cleaned = stripCodeFence(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      try {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      } catch {
        // fall through to object extraction
      }
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('The AI response did not contain valid JSON.');
  }
}

function parseToc(value: string): ExtractedTocChapter[] {
  const parsed = extractJsonValue(value);
  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { chapters?: unknown }).chapters)
      ? (parsed as { chapters: unknown[] }).chapters
      : null;

  if (!rawList) throw new Error('The AI response did not contain a chapter list.');

  const chapters = rawList.flatMap((entry): ExtractedTocChapter[] => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as Record<string, unknown>;
    const chapter = typeof item.chapter === 'string' ? item.chapter.trim() : '';
    const topics = Array.isArray(item.topics)
      ? item.topics
          .filter((topic): topic is string => typeof topic === 'string')
          .map((topic) => topic.trim())
          .filter(Boolean)
      : [];
    return chapter && topics.length ? [{ chapter, topics }] : [];
  });
  if (!chapters.length) throw new Error('No chapters and topic titles could be read from this image.');
  return chapters;
}

function parseDraft(
  value: string,
  provider: TopicDraft['provider'],
  discipline: Exclude<AcademicDiscipline, 'AUTO'>
): TopicDraft {
  const parsed = extractJsonValue(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${provider} returned an invalid note draft.`);
  }
  const draft = parsed as Record<string, unknown>;
  const content = typeof draft.content === 'string' ? draft.content.trim() : '';
  const gistSummary = typeof draft.gistSummary === 'string' ? draft.gistSummary.trim() : '';
  if (!content || !gistSummary) throw new Error(`${provider} returned an incomplete note draft.`);
  return { content, gistSummary, provider, discipline };
}

export async function extractTocFromImage(
  imageBase64: string,
  mimeType: string,
  courseCode?: string
): Promise<ExtractedTocChapter[]> {
  const prompt = `Read this textbook table-of-contents image and extract its chapter headings and topic titles.
${courseCode ? `Course code for context: ${courseCode}` : ''}
Return only valid JSON as an array in this shape:
[{"chapter":"Chapter 1: Introduction","topics":["Topic title one","Topic title two"]}]
Do not invent unreadable titles. Omit page numbers. Keep the chapter labels and topic wording faithful to the image.`;

  const response = await generateAiAnswer(
    prompt,
    { data: imageBase64, mimeType },
    {
      thinkingLevel: 'low',
      responseFormat: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              chapter: { type: 'string' },
              topics: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['chapter', 'topics'],
          },
        },
      },
    }
  );
  return parseToc(response);
}

const PLACEHOLDER_KEY_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE|CHANGE_?ME|ENTER_|INSERT_|XXX)/i;

function getValidGroqKey(): string | null {
  const raw = process.env.GROQ_API_KEY?.trim();
  if (!raw || raw.length < 16 || PLACEHOLDER_KEY_RE.test(raw)) return null;
  return raw;
}

async function callGroqJson(
  prompt: string,
  timeoutMs = 15_000,
  temperature = 0.35
): Promise<unknown> {
  const apiKey = getValidGroqKey();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured on this server.');
  }
  const groq = new Groq({ apiKey, timeout: timeoutMs, maxRetries: 0 });
  const response = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    temperature,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
  });
  const content = response.choices[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Groq returned an empty response.');
  }
  return extractJsonValue(content);
}

async function callStructuredAiJson(
  prompt: string,
  responseFormat: Interactions.TextResponseFormat,
  preference: AiProviderPreference,
  options?: {
    groqTimeoutMs?: number;
    geminiTimeoutMs?: number;
    fastMode?: boolean;
  }
): Promise<{ data: unknown; provider: 'GROQ' | 'GEMINI' }> {
  const hasGroq = Boolean(getValidGroqKey());
  const groqTimeoutMs = options?.groqTimeoutMs ?? 15_000;
  const geminiThinkingLevel: 'minimal' | 'low' = options?.fastMode ? 'minimal' : 'low';
  // Keep worst-case Groq + Gemini time safely under Vercel maxDuration=60s.
  const directGeminiTimeoutMs = options?.geminiTimeoutMs ?? 42_000;
  const fallbackGeminiTimeoutMs = Math.min(options?.geminiTimeoutMs ?? 35_000, 35_000);

  if (preference === 'GROQ') {
    if (!hasGroq) {
      throw new Error('GROQ_API_KEY is not configured on this server. Switch provider to Auto or Gemini.');
    }
    return { data: await callGroqJson(prompt, groqTimeoutMs), provider: 'GROQ' };
  }

  if (preference === 'GEMINI') {
    const raw = await generateAiAnswer(prompt, undefined, {
      thinkingLevel: geminiThinkingLevel,
      responseFormat,
      timeoutMs: directGeminiTimeoutMs,
      feature: 'admin_ai',
    });
    return { data: extractJsonValue(raw), provider: 'GEMINI' };
  }

  if (hasGroq) {
    try {
      return { data: await callGroqJson(prompt, groqTimeoutMs), provider: 'GROQ' };
    } catch (groqErr) {
      console.warn(
        'Groq admin AI generation fell back to Gemini:',
        groqErr instanceof Error ? groqErr.message.slice(0, 180) : groqErr
      );
      const raw = await generateAiAnswer(prompt, undefined, {
        thinkingLevel: geminiThinkingLevel,
        responseFormat,
        timeoutMs: fallbackGeminiTimeoutMs,
        feature: 'admin_ai',
      });
      return { data: extractJsonValue(raw), provider: 'GEMINI' };
    }
  }

  const raw = await generateAiAnswer(prompt, undefined, {
    thinkingLevel: geminiThinkingLevel,
    responseFormat,
    timeoutMs: directGeminiTimeoutMs,
    feature: 'admin_ai',
  });
  return { data: extractJsonValue(raw), provider: 'GEMINI' };
}

function buildBlueprintPrompt(
  input: TopicDraftInput,
  discipline: Exclude<AcademicDiscipline, 'AUTO'>
): string {
  const cfg = getLectureDepthConfig(input.depth);
  const svgRule = cfg.requireSvg
    ? `4. REQUIRED: Include ONE crisp, labeled multi-color \`\`\`svg block (viewBox="0 0 600 340", xmlns="http://www.w3.org/2000/svg", soft #F8FAFC background, clean shapes/axes/arrows/labels, legible font-size 11–14, escape ampersands as &amp;, NO blank lines inside <svg>, NO scripts/external URLs).`
    : `4. Optionally ONE crisp \`\`\`svg block (viewBox="0 0 600 340", xmlns="http://www.w3.org/2000/svg", soft #F8FAFC background, NO blank lines inside <svg>) ONLY if a visual graph/schematic genuinely helps.`;

  const sectionsSpec =
    cfg.depth === 'DEEP'
      ? `[
    {
      "title": "Section 1 title (concrete intuition & building from zero)",
      "goal": "Introduce the topic through relatable everyday scenes and plain English before any jargon",
      "termsToIntroduceFromZero": ["Core Term 1", "Core Term 2"],
      "includeWorkedSteps": false,
      "includeFadedPractice": false,
      "includeQuickCheck": false,
      "includePauseAndWhy": true
    },
    {
      "title": "Section 2 title (why the core rule or mechanism really works)",
      "goal": "Discover how and why the core mechanism works step-by-step, THEN give the formal definition",
      "termsToIntroduceFromZero": ["Main rule or mechanism"],
      "includeWorkedSteps": false,
      "includeFadedPractice": false,
      "includeQuickCheck": true,
      "includePauseAndWhy": true
    },
    {
      "title": "Section 3 title (guided worked examples: easy to standard)",
      "goal": "Walk slowly through 2–3 concrete worked examples with every single reasoning bridge shown",
      "termsToIntroduceFromZero": [],
      "includeWorkedSteps": true,
      "includeFadedPractice": false,
      "includeQuickCheck": true,
      "includePauseAndWhy": false
    },
    {
      "title": "Section 4 title (harder applications & real exam twists)",
      "goal": "Apply the concept to trickier Nigerian university exam problems and edge cases",
      "termsToIntroduceFromZero": [],
      "includeWorkedSteps": true,
      "includeFadedPractice": false,
      "includeQuickCheck": true,
      "includePauseAndWhy": false
    },
    {
      "title": "Section 5 title (classic mistakes, guided finish & mastery)",
      "goal": "Expose common mistakes, warn about exam traps, and let the student finish a half-solved problem",
      "termsToIntroduceFromZero": [],
      "includeWorkedSteps": false,
      "includeFadedPractice": true,
      "includeQuickCheck": false,
      "includePauseAndWhy": true
    }
  ]`
      : `[
    {
      "title": "Section 1 title (concrete intuition & building from zero)",
      "goal": "Exact teaching goal for a total beginner",
      "termsToIntroduceFromZero": ["Term 1", "Term 2"],
      "includeWorkedSteps": false,
      "includeFadedPractice": false,
      "includeQuickCheck": false,
      "includePauseAndWhy": true
    },
    {
      "title": "Section 2 title (step-by-step mechanics & worked walkthroughs)",
      "goal": "Walk through two concrete worked examples with every single step explained",
      "termsToIntroduceFromZero": ["Rule or theorem name"],
      "includeWorkedSteps": true,
      "includeFadedPractice": false,
      "includeQuickCheck": true,
      "includePauseAndWhy": false
    },
    {
      "title": "Section 3 title (common traps, guided practice & mastery)",
      "goal": "Expose common mistakes and let the student finish a guided half-solved problem",
      "termsToIntroduceFromZero": [],
      "includeWorkedSteps": false,
      "includeFadedPractice": true,
      "includeQuickCheck": false,
      "includePauseAndWhy": true
    }
  ]`;

  return `You are planning a deeply beginner-friendly, conversational lecture note for Jotta Academic (Nigerian universities first, global academic standards).
Course: ${input.courseCode} — ${input.courseTitle}
Discipline: ${DISCIPLINE_LABELS[discipline]}
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
Lecture Depth: ${cfg.depth === 'DEEP' ? 'DEEP DIVE (5 rich sections, comprehensive textbook-clarity teaching with multiple worked examples)' : 'STANDARD (3 focused sections)'}
${input.specialInstructions?.trim() ? `Course-specific instructions: ${input.specialInstructions.trim()}` : ''}

DISCIPLINE RULES:
${disciplineInstructions(discipline)}

${LECTURE_VOICE_RULES}

TASK — PASS 1 (LECTURE BLUEPRINT + OPENING):
Do NOT write the whole lesson yet. Plan a ${cfg.sectionCount}-section beginner-first lecture flow AND write the opening hook + visual map so the student understands the big picture before any technical jargon appears.

Return ONLY valid JSON matching:
{
  "openingMarkdown": "Markdown string containing ONLY:\n1. A warm, conversational 'Why this matters:' paragraph (2-3 sentences connecting the topic to real life or exams without unexplained jargon).\n2. A 'Simple:' paragraph (everyday analogy a beginner gets in 10 seconds).\n3. A visual-first \`\`\`flow block (title, discipline, direction: vertical, caption, 3-5 '- Step Title | Short explanation | cyan/violet/positive' lines).\n${svgRule}",
  "sections": ${sectionsSpec},
  "gistSummary": "4 concise bullet points starting with '- ' for a 60-second recap"
}`;
}

const BLUEPRINT_FORMAT: Interactions.TextResponseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: {
      openingMarkdown: { type: 'string' },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            goal: { type: 'string' },
            termsToIntroduceFromZero: { type: 'array', items: { type: 'string' } },
            includeWorkedSteps: { type: 'boolean' },
            includeFadedPractice: { type: 'boolean' },
            includeQuickCheck: { type: 'boolean' },
            includePauseAndWhy: { type: 'boolean' },
          },
          required: ['title', 'goal'],
        },
      },
      gistSummary: { type: 'string' },
    },
    required: ['openingMarkdown', 'sections', 'gistSummary'],
  },
};

export function getDefaultLectureSections(
  topicTitle: string,
  depth: LectureDepth = 'STANDARD'
): LectureSectionSpec[] {
  if (depth === 'DEEP') {
    return [
      {
        title: `The Big Idea Behind ${topicTitle}`,
        goal: 'Build warm plain-English intuition from everyday scenes before introducing any formal terms.',
        termsToIntroduceFromZero: [topicTitle],
        includeWorkedSteps: false,
        includeFadedPractice: false,
        includeQuickCheck: false,
        includePauseAndWhy: true,
      },
      {
        title: 'How & Why It Really Works',
        goal: 'Unpack the underlying rule or mechanism slowly step by step, then connect it to the official definition.',
        termsToIntroduceFromZero: [],
        includeWorkedSteps: false,
        includeFadedPractice: false,
        includeQuickCheck: true,
        includePauseAndWhy: true,
      },
      {
        title: 'Worked Walkthroughs (Easy to Standard)',
        goal: 'Walk slowly through 2–3 concrete problems showing every single algebra or reasoning bridge.',
        termsToIntroduceFromZero: [],
        includeWorkedSteps: true,
        includeFadedPractice: false,
        includeQuickCheck: true,
        includePauseAndWhy: false,
      },
      {
        title: 'Harder Applications & Exam Twists',
        goal: 'Solve richer multi-step exam-style examples and unpack tricky edge cases calmly.',
        termsToIntroduceFromZero: [],
        includeWorkedSteps: true,
        includeFadedPractice: false,
        includeQuickCheck: true,
        includePauseAndWhy: false,
      },
      {
        title: 'Watch Out for Traps & Try Finishing One',
        goal: 'Highlight classic exam traps and guide the student through finishing a half-solved problem.',
        termsToIntroduceFromZero: [],
        includeWorkedSteps: false,
        includeFadedPractice: true,
        includeQuickCheck: false,
        includePauseAndWhy: true,
      },
    ];
  }

  return [
    {
      title: `The Big Idea Behind ${topicTitle}`,
      goal: 'Build plain-English intuition from an everyday picture before introducing formal labels.',
      termsToIntroduceFromZero: [topicTitle],
      includeWorkedSteps: false,
      includeFadedPractice: false,
      includeQuickCheck: false,
      includePauseAndWhy: true,
    },
    {
      title: 'Step-by-Step Walkthrough & Worked Examples',
      goal: 'Walk slowly through two concrete problems showing every single reasoning bridge.',
      termsToIntroduceFromZero: [],
      includeWorkedSteps: true,
      includeFadedPractice: false,
      includeQuickCheck: true,
      includePauseAndWhy: false,
    },
    {
      title: 'Watch Out for Traps & Try Finishing One',
      goal: 'Highlight classic exam traps and guide the student through finishing a half-solved problem.',
      termsToIntroduceFromZero: [],
      includeWorkedSteps: false,
      includeFadedPractice: true,
      includeQuickCheck: false,
      includePauseAndWhy: true,
    },
  ];
}

export async function generateLectureBlueprint(input: TopicDraftInput): Promise<LectureBlueprint> {
  const discipline = inferDiscipline(input.courseCode, input.courseTitle, input.discipline);
  const preference = input.providerPreference ?? 'AUTO';
  const prompt = buildBlueprintPrompt(input, discipline);

  const { data, provider } = await callStructuredAiJson(prompt, BLUEPRINT_FORMAT, preference, {
    groqTimeoutMs: 14_000,
    geminiTimeoutMs: 36_000,
    fastMode: input.fastMode,
  });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${provider} returned an invalid lecture blueprint.`);
  }
  const obj = data as Record<string, unknown>;
  const openingMarkdown =
    typeof obj.openingMarkdown === 'string' && obj.openingMarkdown.trim()
      ? obj.openingMarkdown.trim()
      : `Why this matters: Understanding ${input.topicTitle} unlocks key concepts across ${input.courseCode}.`;
  const gistSummary =
    typeof obj.gistSummary === 'string' && obj.gistSummary.trim()
      ? obj.gistSummary.trim()
      : `- Core intuition of ${input.topicTitle}\n- Step-by-step method\n- Common exam traps to avoid\n- Practical applications`;

  const cfg = getLectureDepthConfig(input.depth);
  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const parsedSections: LectureSectionSpec[] = rawSections
    .slice(0, cfg.maxSections)
    .flatMap((entry, idx): LectureSectionSpec[] => {
      if (!entry || typeof entry !== 'object') return [];
      const rec = entry as Record<string, unknown>;
      const title = typeof rec.title === 'string' ? rec.title.trim() : '';
      const goal = typeof rec.goal === 'string' ? rec.goal.trim() : '';
      if (!title) return [];
      const terms = Array.isArray(rec.termsToIntroduceFromZero)
        ? rec.termsToIntroduceFromZero
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        : [];
      const lastIdx = cfg.sectionCount - 1;
      return [
        {
          title,
          goal: goal || `Explain ${title} clearly for a beginner.`,
          termsToIntroduceFromZero: terms,
          includeWorkedSteps:
            typeof rec.includeWorkedSteps === 'boolean'
              ? rec.includeWorkedSteps
              : cfg.depth === 'DEEP'
                ? idx === 2 || idx === 3
                : idx === 1,
          includeFadedPractice:
            typeof rec.includeFadedPractice === 'boolean'
              ? rec.includeFadedPractice
              : idx === lastIdx,
          includeQuickCheck:
            typeof rec.includeQuickCheck === 'boolean'
              ? rec.includeQuickCheck
              : cfg.depth === 'DEEP'
                ? idx >= 1 && idx <= 3
                : idx === 1,
          includePauseAndWhy:
            typeof rec.includePauseAndWhy === 'boolean'
              ? rec.includePauseAndWhy
              : idx === 0 || idx === lastIdx,
        },
      ];
    });

  const sections =
    parsedSections.length >= 2
      ? parsedSections
      : getDefaultLectureSections(input.topicTitle, cfg.depth);

  return {
    openingMarkdown,
    sections,
    gistSummary,
    provider,
    discipline,
  };
}

function buildSectionPrompt(params: {
  input: TopicDraftInput;
  discipline: Exclude<AcademicDiscipline, 'AUTO'>;
  section: LectureSectionSpec;
  sectionIndex: number;
  totalSections: number;
  priorSummary?: string;
}): string {
  const { input, discipline, section, sectionIndex, totalSections, priorSummary } = params;
  const cfg = getLectureDepthConfig(input.depth);
  const termsLine = section.termsToIntroduceFromZero.length
    ? `Terms you MUST introduce from zero (explain plain intuition + why it works BEFORE using the name): ${section.termsToIntroduceFromZero.join(', ')}`
    : 'Keep introducing any new technical term in plain words before naming it.';

  const blocksNeeded: string[] = [];
  if (section.includePauseAndWhy) {
    blocksNeeded.push(
      `ONE elaborative interrogation line formatted EXACTLY as:
Pause & Why: <Thought-provoking beginner "why" question?> | <Clear 1-2 sentence explanation revealing why.>`
    );
  }
  if (sectionIndex === 1) {
    blocksNeeded.push(
      `ONE "Academic:" paragraph giving the clean formal university definition/equation AFTER the intuitive explanation.`
    );
  }
  if (section.includeWorkedSteps) {
    blocksNeeded.push(
      `${cfg.workedExampleLabel} detailed worked walkthroughs (start simple, then build up) formatted EXACTLY inside \`\`\`steps fences like:
\`\`\`steps
title: Worked Example — <clear short title>
problem: <full problem statement>
- <Step 1 short title> | <Conversational plain-English reason for this step> | <math/equation/work using $...$>
- <Step 2 short title> | <Conversational plain-English reason for the next micro-step> | <math/equation/work>
- <Step 3 short title> | <How we simplify/conclude cleanly> | <final expression>
answer: <concise final answer>
\`\`\``
    );
  }
  if (section.includeFadedPractice) {
    blocksNeeded.push(
      `ONE guided "finish the last step" problem formatted EXACTLY inside a \`\`\`faded fence:
\`\`\`faded
title: Your Turn — Finish the Last Step
setup: <1-2 lines showing how the lecturer already set up and solved the first part>
given: <partially completed expression or reasoning showing where we paused, e.g. $5 \\cdot 4 \\cdot x^{4-1} = ?$>
prompt: <Short question asking the student to finish the final step>
A) Option A
B) Option B
C) Option C
D) Option D
Answer: B
Why: <Encouraging 1-2 sentence explanation of why B completes it cleanly.>
\`\`\``
    );
  }
  if (section.includeQuickCheck) {
    blocksNeeded.push(
      `ONE inline check formatted EXACTLY as:
\`\`\`check
question: Short "predict what happens" check?
A) First option
B) Second option
C) Third option
D) Fourth option
Answer: B
Why: Concise 1–2 line explanation fixing the common misconception.
\`\`\``
    );
  }
  if (sectionIndex === totalSections - 1) {
    blocksNeeded.push(
      `ONE "Exam Lens:" paragraph warning about the exact careless traps Nigerian university examiners test here, plus an "Examples:" bulleted list if helpful.`
    );
  }

  return `You are writing Section ${sectionIndex + 1} of ${totalSections} for a deeply helpful, conversational Jotta lecture note.
Course: ${input.courseCode} — ${input.courseTitle} (${DISCIPLINE_LABELS[discipline]})
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
Section Title: ${section.title}
Section Teaching Goal: ${section.goal}
${priorSummary ? `What previous sections already covered (build smoothly on this, do NOT repeat it):\n${priorSummary}` : ''}
${input.specialInstructions?.trim() ? `Course instructions: ${input.specialInstructions.trim()}` : ''}

${LECTURE_VOICE_RULES}
${termsLine}

EQUATIONS & FORMATTING:
- Use LaTeX with $...$ inline and $$...$$ on standalone lines for textbook equations — NEVER backticks for math expressions.
- Keep paragraphs conversational and readable (${cfg.minWords}–${cfg.maxWords} words of genuine teaching depth, not rushed bullets).${cfg.depth === 'DEEP' ? ' Walk through every intuition and edge case warmly so a beginner never feels rushed.' : ''}
- Start the markdown directly with: ## ${section.title}
${blocksNeeded.length ? `\nREQUIRED INTERACTIVE BLOCKS IN THIS SECTION:\n${blocksNeeded.map((b, i) => `${i + 1}. ${b}`).join('\n\n')}` : ''}

Return ONLY valid JSON:
{"markdown":"## ${section.title}\\n\\n...","sectionSummary":"1-2 sentence summary of what this section just taught so the next section continues smoothly"}`;
}

const SECTION_FORMAT: Interactions.TextResponseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: {
      markdown: { type: 'string' },
      sectionSummary: { type: 'string' },
    },
    required: ['markdown', 'sectionSummary'],
  },
};

export async function generateLectureSection(params: {
  input: TopicDraftInput;
  section: LectureSectionSpec;
  sectionIndex: number;
  totalSections: number;
  priorSummary?: string;
}): Promise<LectureSectionResult> {
  const discipline = inferDiscipline(
    params.input.courseCode,
    params.input.courseTitle,
    params.input.discipline
  );
  const preference = params.input.providerPreference ?? 'AUTO';
  const prompt = buildSectionPrompt({
    input: params.input,
    discipline,
    section: params.section,
    sectionIndex: params.sectionIndex,
    totalSections: params.totalSections,
    priorSummary: params.priorSummary,
  });

  const { data, provider } = await callStructuredAiJson(prompt, SECTION_FORMAT, preference, {
    groqTimeoutMs: 15_000,
    geminiTimeoutMs: 38_000,
    fastMode: params.input.fastMode,
  });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${provider} returned an invalid lecture section.`);
  }
  const obj = data as Record<string, unknown>;
  let markdown = typeof obj.markdown === 'string' ? obj.markdown.trim() : '';
  if (!markdown) {
    throw new Error(`${provider} returned an empty section.`);
  }
  if (!/^##\s+/m.test(markdown.split('\n')[0] ?? '')) {
    markdown = `## ${params.section.title}\n\n${markdown}`;
  }
  const sectionSummary =
    typeof obj.sectionSummary === 'string' && obj.sectionSummary.trim()
      ? obj.sectionSummary.trim()
      : `Covered ${params.section.title}.`;

  return { markdown, sectionSummary, provider };
}

function buildClosingPrompt(
  input: TopicDraftInput,
  discipline: Exclude<AcademicDiscipline, 'AUTO'>,
  sectionSummaries: string[],
  questionCount: number
): string {
  return `You are writing the Feynman reflection & practice quiz ending a Jotta lecture note.
Course: ${input.courseCode} — ${input.courseTitle} (${DISCIPLINE_LABELS[discipline]})
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
What the lecture taught:\n${sectionSummaries.map((s, i) => `- Part ${i + 1}: ${s}`).join('\n')}

Return ONLY valid JSON with ONE string field "markdown" containing:
1. One "Explain It Back:" prompt paragraph inviting the student to explain the core idea in 2 plain sentences in their own words (no jargon required).
2. "## Practice Questions" containing EXACTLY ${questionCount} university-level multiple-choice questions testing genuine understanding & application (mix beginner confidence checks and tricky exam traps). Format each EXACTLY as:
Q1. Question text
A) Option A
B) Option B
C) Option C
D) Option D
Answer: A
Why: Encouraging 1-2 line explanation of why A is right and why the distractor fails.

Do not leave stray markdown asterisks around quiz options (only use *italics* for genuine scientific names like *Zea mays*).`;
}

const CLOSING_FORMAT: Interactions.TextResponseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: {
      markdown: { type: 'string' },
    },
    required: ['markdown'],
  },
};

export async function generateLectureClosing(params: {
  input: TopicDraftInput;
  sectionSummaries: string[];
  questionCount?: number;
}): Promise<{ markdown: string; provider: 'GROQ' | 'GEMINI' }> {
  const discipline = inferDiscipline(
    params.input.courseCode,
    params.input.courseTitle,
    params.input.discipline
  );
  const preference = params.input.providerPreference ?? 'AUTO';
  const count =
    params.questionCount && [3, 5, 8].includes(params.questionCount) ? params.questionCount : 5;
  const prompt = buildClosingPrompt(params.input, discipline, params.sectionSummaries, count);

  const { data, provider } = await callStructuredAiJson(prompt, CLOSING_FORMAT, preference, {
    groqTimeoutMs: 15_000,
    geminiTimeoutMs: 36_000,
    fastMode: params.input.fastMode,
  });
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${provider} returned an invalid practice quiz.`);
  }
  const obj = data as Record<string, unknown>;
  const markdown = typeof obj.markdown === 'string' ? obj.markdown.trim() : '';
  if (!markdown) {
    throw new Error(`${provider} returned an empty practice quiz.`);
  }
  return { markdown, provider };
}

function topicDraftPrompt(
  input: TopicDraftInput,
  discipline: Exclude<AcademicDiscipline, 'AUTO'>,
  questionCount: number
): string {
  return `You are designing a deeply beginner-friendly, conversational university study note for Jotta Academic (Nigerian universities first, global academic standards).
Course: ${input.courseCode} — ${input.courseTitle}
Discipline focus: ${DISCIPLINE_LABELS[discipline]}
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
${input.specialInstructions?.trim() ? `Course-specific instructions: ${input.specialInstructions.trim()}` : ''}

DISCIPLINE TEACHING RULES:
${disciplineInstructions(discipline)}

${LECTURE_VOICE_RULES}

AUTOMATIC DETAILED COLOUR DIAGRAM CHECK:
Decide automatically whether a textbook-style colour diagram helps a student grasp this topic faster.
- If YES, include a crisp, detailed, multi-color labeled \`\`\`svg block right after the opening visual summary. Use viewBox="0 0 600 340", soft #F8FAFC background, clean shapes/paths/axes/labels, NO blank lines inside <svg>, always include xmlns="http://www.w3.org/2000/svg", escape ampersands as &amp;, NO external URLs/scripts.
- Always keep the \`\`\`flow diagram block as well.

TEXTBOOK EQUATIONS (LaTeX / KaTeX):
- Write equations using $...$ inline and $$...$$ display blocks — NEVER backtick code for math.

STRICT ACCURACY RULES:
- Never invent university syllabuses, fake citations, fake case names, fake statutes, or fake page numbers.
- Do not leave raw markdown asterisks inside quiz options or headings.

Return ONLY a valid JSON object with string fields "content" and "gistSummary".
The "content" field must be Markdown following these Jotta Reader blocks:
1. "Why this matters:" warm conversational hook.
2. Visual-first \`\`\`flow block (and optional \`\`\`svg block).
3. 3 clear ## sections walking from everyday intuition (introducing every term from zero before naming it) into deep conversational walkthroughs, including:
   - "Simple:", "Academic:", and "Exam Lens:" paragraphs
   - At least one "Pause & Why: <question> | <explanation>"
   - At least one \`\`\`steps worked walkthrough (title, problem, '- Step | Plain why | Work', answer)
   - At least one \`\`\`faded guided finish-the-step block (title, setup, given, prompt, A-D, Answer, Why)
   - One \`\`\`check inline active recall check
   - One "Examples:" list and one "Explain It Back:" prompt
4. "## Practice Questions" with EXACTLY ${questionCount} university-level MCQs (Q1., A)-D), Answer:, Why:).

The "gistSummary" field must be 4 concise bullet points starting with "- ".`;
}

const DRAFT_RESPONSE_FORMAT: Interactions.TextResponseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: {
      content: { type: 'string' },
      gistSummary: { type: 'string' },
    },
    required: ['content', 'gistSummary'],
  },
};

export async function generateTopicDraft(input: TopicDraftInput): Promise<TopicDraft> {
  const discipline = inferDiscipline(input.courseCode, input.courseTitle, input.discipline);
  const questionCount =
    input.questionCount && [3, 5, 8].includes(input.questionCount) ? input.questionCount : 5;
  const preference = input.providerPreference ?? 'AUTO';
  const prompt = topicDraftPrompt(input, discipline, questionCount);

  const { data, provider } = await callStructuredAiJson(
    prompt,
    DRAFT_RESPONSE_FORMAT,
    preference,
    {
      groqTimeoutMs: 16_000,
      geminiTimeoutMs: 42_000,
      fastMode: input.fastMode,
    }
  );
  return parseDraft(JSON.stringify(data), provider, discipline);
}

const DIAGRAM_RESPONSE_FORMAT: Interactions.TextResponseFormat = {
  type: 'text',
  mime_type: 'application/json',
  schema: {
    type: 'object',
    properties: {
      svg: { type: 'string' },
    },
    required: ['svg'],
  },
};

export async function generateTopicDiagramSvg(input: {
  courseCode: string;
  courseTitle: string;
  chapter?: string;
  topicTitle: string;
  existingContent?: string;
}): Promise<{ svgBlock: string; provider: 'GEMINI' }> {
  const snippet = (input.existingContent ?? '').replace(/```svg[\s\S]*?```/gi, '').trim().slice(0, 1800);
  const prompt = `Create ONE crisp, university textbook-grade multi-color educational SVG diagram for this Jotta note.
Course: ${input.courseCode} — ${input.courseTitle}
${input.chapter ? `Chapter: ${input.chapter}` : ''}
Topic: ${input.topicTitle}
${snippet ? `Existing note excerpt for accuracy:\n${snippet}` : ''}

STRICT SVG DESIGN & VALIDITY RULES:
1. Must be a single <svg viewBox="0 0 600 340" xmlns="http://www.w3.org/2000/svg">...</svg> element.
2. Soft rounded light canvas (#F8FAFC fill with subtle #CBD5E1 border), crisp educational colours (#0284C7 blue/cyan, #7C3AED violet, #059669 emerald, #D97706 amber, #DC2626 rose), clear geometry/paths/arrows/curves/labeled parts, font-family="sans-serif", legible labels (font-size 11–14), title at top, and brief legend at bottom.
3. NO blank lines inside the SVG. Escape any ampersand in labels as &amp;.
4. NO <script>, NO event handlers (onload/onclick), NO foreignObject, NO external image URLs.
5. Return ONLY valid JSON: {"svg":"<svg viewBox=\\"0 0 600 340\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>"}.`;

  const response = await generateAiAnswer(prompt, undefined, {
    thinkingLevel: 'low',
    responseFormat: DIAGRAM_RESPONSE_FORMAT,
    timeoutMs: 40_000,
    feature: 'admin_ai',
  });

  const parsed = extractJsonValue(response);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Gemini returned an invalid diagram payload.');
  }
  const rawSvg = typeof (parsed as { svg?: unknown }).svg === 'string' ? (parsed as { svg: string }).svg : '';
  const match = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) {
    throw new Error('Gemini did not return a complete SVG diagram.');
  }

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .join('\n');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return {
    svgBlock: `\`\`\`svg\n${svg}\n\`\`\``,
    provider: 'GEMINI',
  };
}
