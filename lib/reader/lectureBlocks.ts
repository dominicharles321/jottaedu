export interface WorkedStepItem {
  title: string;
  explanation: string;
  work?: string;
}

export interface WorkedStepsData {
  title: string;
  problem?: string;
  answer?: string;
  steps: WorkedStepItem[];
}

export interface FadedPracticeData {
  title: string;
  setup: string;
  given: string;
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export interface PauseWhyData {
  question: string;
  reason: string | null;
}

export function parseWorkedSteps(raw: string): WorkedStepsData | null {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;

  let title = 'Worked Example';
  let problem = '';
  let answer = '';
  const steps: WorkedStepItem[] = [];

  for (const line of lines) {
    if (/^title\s*:/i.test(line)) {
      const val = line.replace(/^title\s*:/i, '').trim();
      if (val) title = val;
      continue;
    }
    if (/^(?:problem|given|question)\s*:/i.test(line)) {
      const val = line.replace(/^(?:problem|given|question)\s*:/i, '').trim();
      if (val) problem = val;
      continue;
    }
    if (/^(?:answer|result|takeaway)\s*:/i.test(line)) {
      const val = line.replace(/^(?:answer|result|takeaway)\s*:/i, '').trim();
      if (val) answer = val;
      continue;
    }
    if (/^(?:[-*+]|\d+[.)])\s+/.test(line)) {
      const cleaned = line.replace(/^(?:[-*+]|\d+[.)])\s+/, '').trim();
      const parts = cleaned
        .split('|')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 3) {
        steps.push({
          title: parts[0],
          explanation: parts[1],
          work: parts.slice(2).join(' | '),
        });
      } else if (parts.length === 2) {
        steps.push({
          title: parts[0],
          explanation: parts[1],
        });
      } else if (cleaned) {
        steps.push({
          title: `Step ${steps.length + 1}`,
          explanation: cleaned,
        });
      }
    }
  }

  if (steps.length === 0) return null;
  return {
    title,
    problem: problem || undefined,
    answer: answer || undefined,
    steps,
  };
}

export function parseFadedPractice(raw: string): FadedPracticeData | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const titleMatch = trimmed.match(/^\s*title\s*:\s*(.+)$/im);
  const setupMatch = trimmed.match(/^\s*setup\s*:\s*(.+)$/im);
  const givenMatch = trimmed.match(/^\s*given\s*:\s*(.+)$/im);
  const promptMatch = trimmed.match(
    /^\s*(?:prompt|question)\s*:\s*([\s\S]+?)(?=\n\s*[A-D]\)\s)/im
  );
  const optionMatches = Array.from(trimmed.matchAll(/^\s*([A-D])\)\s*(.+)$/gm));
  const answerMatch = trimmed.match(/^\s*Answer\s*:\s*([A-D])\b/im);
  const whyMatch = trimmed.match(/^\s*Why\s*:\s*([\s\S]+)$/im);

  if (optionMatches.length < 2 || !answerMatch) return null;
  const answer = answerMatch[1].toUpperCase().charCodeAt(0) - 65;
  const options = optionMatches.map((m) => m[2].trim());
  if (answer < 0 || answer >= options.length) return null;

  const question =
    promptMatch?.[1]?.trim() ||
    'What completes the final step cleanly?';

  return {
    title: titleMatch?.[1]?.trim() || 'Finish the Solution',
    setup: setupMatch?.[1]?.trim() || '',
    given: givenMatch?.[1]?.trim() || '',
    question,
    options,
    answer,
    why: whyMatch?.[1]?.trim() || '',
  };
}

export function parsePauseWhy(body: string): PauseWhyData {
  const trimmed = body.replace(/^pause\s*(?:&|and)?\s*why\s*:\s*/i, '').trim();
  const pipeIndex = trimmed.indexOf('|');
  if (pipeIndex > 0) {
    const question = trimmed.slice(0, pipeIndex).trim();
    const reason = trimmed.slice(pipeIndex + 1).replace(/^why\s*:\s*/i, '').trim();
    return {
      question: question || trimmed,
      reason: reason || null,
    };
  }
  const whyMatch = trimmed.match(/^([\s\S]+?)\s+(?:Answer|Why)\s*:\s*([\s\S]+)$/i);
  if (whyMatch) {
    return {
      question: whyMatch[1].trim(),
      reason: whyMatch[2].trim(),
    };
  }
  return { question: trimmed, reason: null };
}

export function extractStepsSpeechText(raw: string): string {
  const parsed = parseWorkedSteps(raw);
  if (!parsed) return '';
  const parts: string[] = [parsed.title];
  if (parsed.problem) parts.push(parsed.problem);
  for (const step of parsed.steps) {
    parts.push(`${step.title}. ${step.explanation}${step.work ? `. ${step.work}` : ''}`);
  }
  if (parsed.answer) parts.push(`Final answer: ${parsed.answer}`);
  return parts.join('. ');
}

export function buildChalkboardStepSpeech(
  step: WorkedStepItem,
  index: number,
  total: number,
  answer?: string
): string {
  const stepLead = `Step ${index + 1} of ${total}: ${step.title}.`;
  const parts = [stepLead, step.explanation];
  if (step.work) {
    parts.push(`On the board: ${step.work}`);
  }
  if (index === total - 1 && answer) {
    parts.push(`Final result: ${answer}`);
  }
  return parts.join(' ');
}

export function extractFadedSpeechText(raw: string): string {
  const parsed = parseFadedPractice(raw);
  if (!parsed) return '';
  return [parsed.title, parsed.setup, parsed.given, parsed.question].filter(Boolean).join('. ');
}
