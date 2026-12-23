import Groq from 'groq-sdk';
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
}

export interface TopicDraft {
  content: string;
  gistSummary: string;
  provider: 'GROQ' | 'GEMINI';
  discipline: Exclude<AcademicDiscipline, 'AUTO'>;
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
      return 'Use engineering rigor: state equations clearly, define every variable and SI unit, state sign conventions, show a short worked calculation step-by-step, and include a clear flow diagram or clean SVG schematic.';
    case 'MATHEMATICS':
      return 'Use step-by-step mathematical derivations, clear inline formulas, explicit domain/condition checks, at least one worked problem showing common algebra mistakes, and a clean SVG or decision-flow diagram.';
    case 'COMPUTER_SCIENCE':
      return 'Include clean pseudocode or code snippets (in inline backticks or short lists), time/space complexity notes where relevant, real system examples, and a clear architecture or execution flow diagram.';
    case 'LAW':
      return 'Respect legal methodology: state the governing legal principle, jurisdiction (Nigerian law / common law principles where accurate), key elements/tests, and application to a short hypothetical scenario. NEVER invent fake case citations or fake statutory section numbers — if unsure of an exact year/citation, state the principle without fabricating a citation.';
    case 'ECONOMICS':
      return 'Include core assumptions, key relationships (e.g. price vs quantity, marginal vs average), real Nigerian market examples, a short numerical or policy application, and a clear flow diagram or SVG concept chart.';
    case 'HISTORY_HUMANITIES':
      return 'Include chronological sequence/context, key arguments or competing perspectives, cause-and-effect links, and clear academic writing/analysis guidance. Never invent quotes or primary source dates.';
    case 'GENERAL_SCIENCE':
    default:
      return 'Include clear definitions, core laws/mechanisms, units and formulas where applicable, everyday Nigerian examples, and a clean conceptual flow diagram or SVG visual.';
  }
}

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

function topicDraftPrompt(
  input: TopicDraftInput,
  discipline: Exclude<AcademicDiscipline, 'AUTO'>,
  questionCount: number
): string {
  return `You are designing a high-clarity, university-grade study note for Jotta Academic (Nigerian universities first, global academic standards).
Course: ${input.courseCode} — ${input.courseTitle}
Discipline focus: ${DISCIPLINE_LABELS[discipline]}
Chapter: ${input.chapter}
Topic: ${input.topicTitle}
${input.specialInstructions?.trim() ? `Course-specific instructions: ${input.specialInstructions.trim()}` : ''}

DISCIPLINE TEACHING RULES:
${disciplineInstructions(discipline)}

5-UNIVERSITY CURRICULUM BENCHMARK (3 INTERNATIONAL + 2 NATIONAL):
Before writing, silently cross-check how this exact topic is typically taught and examined across:
- 3 international university standards/open curricula (e.g., MIT OCW, Oxford/Cambridge, OpenStax / Johns Hopkins level depth and terminology).
- 2 Nigerian national standards/university expectations (e.g., NUC CCMAS framework plus typical UNILAG / UI / OAU / ABU lecture and exam framing).
Synthesize the clearest definitions, missing nuances, worked examples, and classic exam traps across all 5 perspectives. Add a brief 1–2 sentence "Benchmark focus:" or weave that rigor naturally into Academic and Exam Lens. NEVER invent fake URLs, fake citations, fake page numbers, or claim direct quotes from specific university lecture notes.

AUTOMATIC DETAILED COLOUR DIAGRAM CHECK:
Decide automatically whether a textbook-style colour diagram helps a student grasp this topic faster (e.g., anatomy/organ structures, botanical/cell diagrams, chemical apparatus or bonding, physics forces/circuits/optics, engineering free-body/block diagrams, economics supply-demand curves, mathematical graphs, computing architectures, or biological cycles).
- If YES, AUTOMATICALLY include a rich, detailed, multi-color labeled \`\`\`svg block right after the opening visual summary (inside the first or second main section). Use viewBox="0 0 600 340", a crisp soft rounded background (#F8FAFC with subtle #CBD5E1 border), multiple clear educational colours (#0284C7 cyan/blue, #7C3AED violet, #059669 emerald, #D97706 amber, #DC2626 rose), clean shapes/paths/arrows/axes, legible text labels (font-size 12–14, font-family="sans-serif"), leader lines, and a concise title + legend.
- CRITICAL SVG VALIDITY RULES: Wrap the entire diagram inside a single \`\`\`svg ... \`\`\` fence. Do NOT put blank lines inside the SVG. Always include xmlns="http://www.w3.org/2000/svg". Always escape ampersands as &amp; inside <text>. Always close every tag and end with </svg> before closing \`\`\`. NO external URLs, NO <script>, NO event handlers.
- Always keep the \`\`\`flow diagram block as well for the step-by-step mental model.

TEXTBOOK EQUATIONS (LaTeX / KaTeX):
- Write mathematical, physics, chemistry, and engineering equations in real textbook notation using LaTeX — NEVER backtick code like \`1/x^2 = x^(-2)\` or \`A = [[a, b], [c, d]]\`.
- Use inline math with single dollar signs: e.g. $\\frac{d}{dx}(x^n) = nx^{n-1}$ or $\\frac{1}{x^2} = x^{-2}$.
- Use display math on its own lines with double dollar signs for standalone equations, multi-step derivations, fractions, integrals, and matrices:
$$A^{-1} = \\frac{1}{\\det(A)} \\begin{bmatrix} d & -b \\\\ -c & a \\end{bmatrix}$$

STRICT ACCURACY RULES:
- Never invent university syllabuses, fake citations, fake case names, fake statutes, or fake textbook page numbers.
- Preserve exact academic terminology while explaining it clearly.
- Distinguish established facts from assumptions or uncertain areas.
- Teach for genuine understanding and application, not shallow summarizing.
- Do not leave raw markdown asterisks inside quiz options or headings; use clean natural text (use italics only for genuine binomial scientific names like *Zea mays* when needed).

Return ONLY a valid JSON object with string fields "content" and "gistSummary".
The "content" field must be Markdown following these exact Jotta Reader blocks:

1. Start immediately with a 1–2 sentence "Why this matters:" paragraph connecting the topic to real life or exams.
2. Right after, include a VISUAL-FIRST \`\`\`flow diagram block summarizing the core mechanism/process/framework in 3–5 clear steps:
\`\`\`flow
title: Short Descriptive Title
discipline: ${DISCIPLINE_LABELS[discipline]}
direction: vertical
caption: One-line takeaway explaining how to read the flow.
- Step Title | Short crisp explanation | cyan
- Step Title | Short crisp explanation | violet
- Step Title | Short crisp explanation | positive
\`\`\`
3. Whenever the topic benefits from a visual structure, curve, anatomy, cycle, circuit, schematic, or labeled illustration (checked against the 5-university benchmark above), automatically include a detailed multi-color \`\`\`svg diagram block right where students need to see it:
\`\`\`svg
<svg viewBox="0 0 600 340" xmlns="http://www.w3.org/2000/svg">
  <!-- rich, clean, labeled multi-color textbook diagram -->
</svg>
\`\`\`
4. Organize the lesson with clear ## section headings (2–4 main sections).
5. Include these three distinct explanation lenses on their own paragraphs (so students can switch between them in the Reader — they must teach the SAME concept accurately without contradicting each other):
   - At least one "Simple:" paragraph (plain-language intuition/analogy a beginner grasps in 10 seconds).
   - At least one "Academic:" paragraph (precise technical depth, definitions, equations/elements/mechanisms).
   - At least one "Exam Lens:" paragraph (how examiners typically test this, classic traps, marks lost by careless errors).
6. Include one inline mid-lesson active recall check formatted EXACTLY as:
\`\`\`check
question: Short application or "predict what happens" question?
A) First option
B) Second option
C) Third option
D) Fourth option
Answer: B
Why: Concise 1–2 line explanation fixing the common misconception.
\`\`\`
6. Include an "Examples:" block with a short bulleted list (real-world or worked examples).
7. Include one "Explain It Back:" prompt paragraph inviting the student to explain the core idea in 2 sentences in their own words (e.g. "Explain It Back: In your own two sentences, explain why...").
8. End with "## Practice Questions" containing EXACTLY ${questionCount} university-level multiple-choice questions (mix recall, understanding, and application). Format each as:
Q1. Question text
A) Option A
B) Option B
C) Option C
D) Option D
Answer: A
Why: Short explanation of why A is right and the distractor fails.

The "gistSummary" field must be 4 concise bullet points (each starting with "- " on its own line) suitable for a 60-second revision modal.
Do not use decorative emoji. Do not wrap the JSON in outer code fences.`;
}

const PLACEHOLDER_KEY_RE = /^(MY_|YOUR_|PLACEHOLDER|REPLACE|CHANGE_?ME|ENTER_|INSERT_|XXX)/i;

function getValidGroqKey(): string | null {
  const raw = process.env.GROQ_API_KEY?.trim();
  if (!raw || raw.length < 16 || PLACEHOLDER_KEY_RE.test(raw)) return null;
  return raw;
}

async function callGroqDraft(
  prompt: string,
  discipline: Exclude<AcademicDiscipline, 'AUTO'>,
  timeoutMs = 20_000
): Promise<TopicDraft> {
  const apiKey = getValidGroqKey();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured on this server.');
  }
  const groq = new Groq({ apiKey, timeout: timeoutMs, maxRetries: 0 });
  const response = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    temperature: 0.3,
    response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: prompt }],
  });
  const content = response.choices[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Groq returned an empty note draft.');
  }
  return parseDraft(content, 'GROQ', discipline);
}

const DRAFT_RESPONSE_FORMAT = {
  type: 'text' as const,
  mime_type: 'application/json' as const,
  schema: {
    type: 'object' as const,
    properties: {
      content: { type: 'string' as const },
      gistSummary: { type: 'string' as const },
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
  const hasGroq = Boolean(getValidGroqKey());

  if (preference === 'GROQ') {
    if (!hasGroq) {
      throw new Error('GROQ_API_KEY is not configured on this server. Switch provider to Auto or Gemini.');
    }
    return callGroqDraft(prompt, discipline);
  }

  if (preference === 'GEMINI') {
    const response = await generateAiAnswer(prompt, undefined, {
      thinkingLevel: 'low',
      responseFormat: DRAFT_RESPONSE_FORMAT,
    });
    return parseDraft(response, 'GEMINI', discipline);
  }

  // AUTO: try Groq first for speed/JSON mode (10s cap), fall back cleanly to Gemini
  if (hasGroq) {
    try {
      return await callGroqDraft(prompt, discipline, 10_000);
    } catch {
      const response = await generateAiAnswer(prompt, undefined, {
        thinkingLevel: 'low',
        responseFormat: DRAFT_RESPONSE_FORMAT,
      });
      return parseDraft(response, 'GEMINI', discipline);
    }
  }

  const response = await generateAiAnswer(prompt, undefined, {
    thinkingLevel: 'low',
    responseFormat: DRAFT_RESPONSE_FORMAT,
  });
  return parseDraft(response, 'GEMINI', discipline);
}

const DIAGRAM_RESPONSE_FORMAT = {
  type: 'text' as const,
  mime_type: 'application/json' as const,
  schema: {
    type: 'object' as const,
    properties: {
      svg: { type: 'string' as const },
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
