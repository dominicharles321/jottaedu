export interface AssignmentStep {
  title: string;
  body: string;
}

export interface ParsedCoachResponse {
  steps: AssignmentStep[];
  keyPoints: AssignmentStep | null;
  writeThis: AssignmentStep | null;
  /** True when writeThis came from an explicit "Write this" section rather than fallback extraction. */
  hasExplicitWriteThis: boolean;
}

export type CoachBodySegment =
  | { type: 'math'; latex: string }
  | { type: 'list'; items: string[] }
  | { type: 'text'; text: string };

const WRITE_THIS_HEADING_RE =
  /^(?:write\s+this(?:\s+down|\s+in\s+your\s+(?:book|notebook|script|exam))?|what\s+(?:you\s+should|to)\s+write(?:\s+down)?|final\s+(?:write[- ]?up|written\s+answer|solution\s+to\s+write|answer\s+sheet)|notebook\s+(?:answer|write[- ]?up|solution)|exam[- ]?ready\s+(?:answer|write[- ]?up|solution)|copy[- ]?ready\s+(?:answer|solution))\s*:?$/i;

const KEY_POINTS_HEADING_RE =
  /^(?:key\s+points?\s*(?:lecturers?\s*expect|to\s+remember|for\s+marks?)?|lecturers?\s+expect|marking\s+(?:guide|points?|tips?)|exam\s+tips?)\s*:?$/i;

const STEP_PREFIX_RE = /^(?:\d+[.)]|[-*•]|#+)\s*/;

/**
 * Converts common AI LaTeX delimiters (\[...\], \(...\)) into $$...$$ and $...$
 * so KaTeX renders every formula like a printed textbook.
 */
export function normalizeMathDelimiters(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, expr: string) => `\n$$\n${expr.trim()}\n$$\n`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, expr: string) => `$${expr.trim()}$`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strips leading numbering/markdown decorators from a heading line.
 */
function cleanHeadingLine(line: string): string {
  return line
    .replace(STEP_PREFIX_RE, '')
    .replace(/^\*\*(.+?)\*\*$/, '$1')
    .replace(/\*\*/g, '')
    .replace(/:$/, '')
    .trim();
}

/**
 * Checks whether a single line looks like a section heading (e.g. "1. State the formula"
 * or "Write this:" or "### Key Points Lecturers Expect").
 */
function isLikelyHeadingLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed) return false;
  if (/^#{1,4}\s+/.test(trimmed)) return true;
  if (/^\*\*[^*]+\*\*:?$/.test(trimmed)) return true;
  if (/^\d+[.)]\s+\S/.test(trimmed) && trimmed.length <= 95) return true;
  const cleaned = cleanHeadingLine(trimmed);
  if (WRITE_THIS_HEADING_RE.test(cleaned) || KEY_POINTS_HEADING_RE.test(cleaned)) return true;
  return false;
}

/**
 * Splits text into blank-line-separated blocks WITHOUT splitting inside $$...$$
 * display math blocks or fenced code blocks.
 */
export function splitCoachBlocks(text: string): string[] {
  const normalized = normalizeMathDelimiters(text);
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let current: string[] = [];
  let inDisplayMath = false;
  let inFence = false;

  const flush = () => {
    const joined = current.join('\n').trim();
    if (joined) blocks.push(joined);
    current = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (inFence) {
      current.push(line);
      if (/^```/.test(trimmed)) {
        flush();
        inFence = false;
      }
      continue;
    }

    if (inDisplayMath) {
      current.push(line);
      if (trimmed.endsWith('$$')) {
        inDisplayMath = false;
      }
      continue;
    }

    if (/^```/.test(trimmed)) {
      flush();
      current.push(line);
      if (!/^```[a-z]*\s*.*```$/i.test(trimmed) || trimmed.length <= 6) {
        inFence = true;
      } else {
        flush();
      }
      continue;
    }

    if (trimmed.startsWith('$$')) {
      current.push(line);
      if (!(trimmed.length > 4 && trimmed.endsWith('$$'))) {
        inDisplayMath = true;
      }
      continue;
    }

    if (!trimmed) {
      flush();
      continue;
    }

    current.push(line);
  }

  flush();
  return blocks;
}

/**
 * Parses an Assignment Coach response into teaching steps, an optional
 * "Key Points Lecturers Expect" block, and a dedicated "Write this" tab section.
 * Multiple blank-line blocks following a "Write this" or "Key Points" heading are
 * grouped cleanly under that section.
 */
export function parseCoachResponse(text: string): ParsedCoachResponse {
  const blocks = splitCoachBlocks(text);
  if (blocks.length === 0) {
    return { steps: [], keyPoints: null, writeThis: null, hasExplicitWriteThis: false };
  }

  const steps: AssignmentStep[] = [];
  let keyPointsBody: string[] = [];
  let keyPointsTitle = 'Key Points Lecturers Expect';
  let writeThisBody: string[] = [];
  let writeThisTitle = 'Write this';
  let activeSection: 'steps' | 'keyPoints' | 'writeThis' = 'steps';
  let sawExplicitWriteThis = false;
  let sawKeyPoints = false;

  for (const block of blocks) {
    const lines = block.split('\n');
    const firstRaw = lines[0]?.trim() ?? '';
    const firstCleaned = cleanHeadingLine(firstRaw);
    const rest = lines.slice(1).join('\n').trim();

    if (WRITE_THIS_HEADING_RE.test(firstCleaned)) {
      activeSection = 'writeThis';
      sawExplicitWriteThis = true;
      writeThisTitle = 'Write this';
      if (rest) writeThisBody.push(rest);
      continue;
    }

    if (KEY_POINTS_HEADING_RE.test(firstCleaned)) {
      activeSection = 'keyPoints';
      sawKeyPoints = true;
      keyPointsTitle = firstCleaned || 'Key Points Lecturers Expect';
      if (rest) keyPointsBody.push(rest);
      continue;
    }

    // Inline "Write this: ..." on a single line (e.g. "Write this: x = 3 or x = -1/2")
    const inlineWriteMatch = firstRaw
      .replace(STEP_PREFIX_RE, '')
      .replace(/\*\*/g, '')
      .match(/^(?:write\s+this|what\s+(?:you\s+should|to)\s+write)\s*:\s*(.+)$/i);
    if (inlineWriteMatch) {
      activeSection = 'writeThis';
      sawExplicitWriteThis = true;
      const inlineContent = [inlineWriteMatch[1].trim(), rest].filter(Boolean).join('\n');
      if (inlineContent) writeThisBody.push(inlineContent);
      continue;
    }

    // Switch back to steps if a numbered heading shows up after keyPoints before writeThis
    if (activeSection === 'keyPoints' && /^\d+[.)]\s+\S/.test(firstRaw)) {
      activeSection = 'steps';
    }

    if (activeSection === 'writeThis') {
      writeThisBody.push(block);
      continue;
    }

    if (activeSection === 'keyPoints') {
      keyPointsBody.push(block);
      continue;
    }

    // Regular teaching step
    if (rest && isLikelyHeadingLine(firstRaw)) {
      steps.push({
        title: firstCleaned || `Step ${steps.length + 1}`,
        body: rest,
      });
    } else if (rest) {
      // Keep display math or continuation lines attached to previous step when there's no heading
      if (firstRaw.startsWith('$$') && steps.length > 0) {
        steps[steps.length - 1] = {
          ...steps[steps.length - 1],
          body: `${steps[steps.length - 1].body}\n\n${block}`,
        };
      } else {
        steps.push({
          title: firstCleaned || `Step ${steps.length + 1}`,
          body: rest,
        });
      }
    } else if (firstRaw.startsWith('$$') && steps.length > 0) {
      steps[steps.length - 1] = {
        ...steps[steps.length - 1],
        body: `${steps[steps.length - 1].body}\n\n${block}`,
      };
    } else if (steps.length === 0 && blocks.length === 1) {
      steps.push({ title: 'Step-by-step explanation', body: block });
    } else {
      steps.push({
        title: `Step ${steps.length + 1}`,
        body: block,
      });
    }
  }

  const keyPoints =
    sawKeyPoints && keyPointsBody.length > 0
      ? { title: keyPointsTitle, body: keyPointsBody.join('\n\n') }
      : null;

  let writeThis: AssignmentStep | null = null;
  let hasExplicitWriteThis = false;

  if (sawExplicitWriteThis && writeThisBody.length > 0) {
    writeThis = { title: writeThisTitle, body: writeThisBody.join('\n\n') };
    hasExplicitWriteThis = true;
  } else if (steps.length > 0) {
    // Graceful fallback when an older response doesn't have an explicit "Write this" section:
    // show the concise worked steps + final result as a copyable notebook sheet.
    const fallbackLines = steps.map((step, index) => `${index + 1}. ${step.title}\n${step.body}`);
    writeThis = {
      title: 'Write this',
      body: fallbackLines.join('\n\n'),
    };
  }

  return { steps, keyPoints, writeThis, hasExplicitWriteThis };
}

/**
 * Splits a step or "Write this" body into structured segments so display equations
 * ($$...$$) render as centered textbook cards, bullets align cleanly, and regular lines
 * preserve readable line breaks with inline KaTeX math.
 */
export function splitCoachBodySegments(body: string): CoachBodySegment[] {
  const normalized = normalizeMathDelimiters(body);
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const segments: CoachBodySegment[] = [];
  let textLines: string[] = [];
  let listItems: string[] = [];
  let mathLines: string[] = [];
  let inDisplayMath = false;

  const flushText = () => {
    const joined = textLines.join('\n').trim();
    if (joined) segments.push({ type: 'text', text: joined });
    textLines = [];
  };

  const flushList = () => {
    if (listItems.length > 0) {
      segments.push({ type: 'list', items: listItems });
      listItems = [];
    }
  };

  const flushMath = () => {
    const joined = mathLines
      .join('\n')
      .replace(/^\$\$\s*/, '')
      .replace(/\s*\$\$$/, '')
      .trim();
    if (joined) segments.push({ type: 'math', latex: joined });
    mathLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (inDisplayMath) {
      mathLines.push(line);
      if (trimmed.endsWith('$$')) {
        inDisplayMath = false;
        flushMath();
      }
      continue;
    }

    if (trimmed.startsWith('$$')) {
      flushText();
      flushList();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const inner = trimmed.slice(2, -2).trim();
        if (inner) segments.push({ type: 'math', latex: inner });
      } else {
        inDisplayMath = true;
        mathLines.push(line);
      }
      continue;
    }

    if (!trimmed) {
      flushText();
      flushList();
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      flushText();
      listItems.push(bulletMatch[1].trim());
      continue;
    }

    flushList();
    textLines.push(trimmed);
  }

  flushText();
  flushList();
  if (mathLines.length > 0) flushMath();

  return segments;
}
