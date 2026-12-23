export interface QuizItem {
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export interface ReaderPage {
  type: 'cover' | 'body' | 'quiz' | 'sources';
  pageNumber: number;
  title: string;
  content?: string;
  quiz?: QuizItem[];
  sources?: string[];
  readingMinutes?: number;
  totalPages?: number;
  verifiedBy?: string | null;
}

export interface TopicForReader {
  title: string;
  content: string;
  gistSummary?: string | null;
  verifiedBy?: string | null;
  sources?: unknown;
}

const WORDS_PER_PAGE = 120;
const QUIZ_SECTION = /^##\s+Practice Questions\s*$/im;
const SOURCES_SECTION = /^##\s+Sources\s*$/im;
const CALLOUT_START =
  /^\s*(?:key\s+(?:rule|takeaway)|rule|pattern|in\s+simple\s+words|in\s+a\s+nutshell|quick\s+fact|nb|note|simple|academic|exam\s+lens|why\s+this\s+matters|explain\s+it\s+back|pause\s*(?:&|and)?\s*why)\s*:/i;
const EXAMPLES_START = /^\s*examples?\s*:/i;

function countWords(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

const DIAGRAM_FENCE_START = /^```(?:svg|diagram|flow|check)(?:\s|\n|$)/i;
const LECTURE_INTERACTIVE_FENCE_START = /^```(?:steps|faded)(?:\s|\n|$)/i;
const MARKDOWN_IMAGE_LINE = /^!\[[^\]]*\]\([^)]+\)\s*$/;

function countBlockWords(value: string): number {
  const trimmed = value.trimStart();
  if (DIAGRAM_FENCE_START.test(trimmed) || MARKDOWN_IMAGE_LINE.test(trimmed)) return 0;
  if (LECTURE_INTERACTIVE_FENCE_START.test(trimmed)) return 45;
  return countWords(value);
}

function splitLongParagraph(value: string, wordLimit: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  for (let index = 0; index < words.length; index += wordLimit) {
    parts.push(words.slice(index, index + wordLimit).join(' '));
  }
  return parts;
}

function sectionBlocks(value: string): string[] {
  const lines = value.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string[] | null = null;
  let displayMath: string[] | null = null;
  let list: string[] | null = null;

  const flushCurrent = () => {
    const block = current.join('\n').trim();
    if (block) blocks.push(block);
    current = [];
  };
  const flushList = () => {
    if (list) blocks.push(list.join('\n'));
    list = null;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (fence) {
      if (/^CHECK:/i.test(line.trim())) continue;
      fence.push(line);
      if (/^\s*```/.test(line)) {
        blocks.push(fence.join('\n'));
        fence = null;
      }
      continue;
    }

    if (displayMath) {
      displayMath.push(line);
      if (line.trim().endsWith('$$')) {
        blocks.push(displayMath.join('\n'));
        displayMath = null;
      }
      continue;
    }

    if (/^\s*```/.test(line)) {
      flushList();
      flushCurrent();
      fence = [line];
      continue;
    }

    const trimmedLine = line.trim();
    if (trimmedLine.startsWith('$$')) {
      flushList();
      flushCurrent();
      if (trimmedLine.length > 4 && trimmedLine.endsWith('$$')) {
        blocks.push(trimmedLine);
      } else {
        displayMath = [line];
      }
      continue;
    }

    if (/^CHECK:/i.test(line.trim())) continue;

    if (EXAMPLES_START.test(line)) {
      flushList();
      flushCurrent();
      const example = [line.trim()];
      let nextLineIndex = lineIndex + 1;
      while (nextLineIndex < lines.length && !lines[nextLineIndex].trim()) nextLineIndex += 1;
      const startsList = /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[nextLineIndex] ?? '');
      while (nextLineIndex < lines.length) {
        const nextLine = lines[nextLineIndex];
        if (!nextLine.trim()) {
          if (!startsList) break;
          let followingContent = nextLineIndex + 1;
          while (followingContent < lines.length && !lines[followingContent].trim()) {
            followingContent += 1;
          }
          if (!/^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[followingContent] ?? '')) break;
          nextLineIndex = followingContent;
          continue;
        }
        if (
          /^\s*(?:##|```|CHECK:)/i.test(nextLine) ||
          CALLOUT_START.test(nextLine) ||
          EXAMPLES_START.test(nextLine) ||
          (startsList && !/^\s*(?:[-*+]|\d+[.)])\s+/.test(nextLine) && !/^\s{2,}\S/.test(nextLine))
        ) {
          break;
        }
        example.push(nextLine);
        lineIndex = nextLineIndex;
        nextLineIndex += 1;
      }
      blocks.push(example.join('\n'));
      continue;
    }

    if (CALLOUT_START.test(line)) {
      flushList();
      flushCurrent();
      const callout = [line.trim()];
      while (
        lineIndex + 1 < lines.length &&
        lines[lineIndex + 1].trim() !== '' &&
        !/^\s*(?:##|```|CHECK:)/i.test(lines[lineIndex + 1]) &&
        !CALLOUT_START.test(lines[lineIndex + 1]) &&
        !EXAMPLES_START.test(lines[lineIndex + 1])
      ) {
        lineIndex += 1;
        callout.push(lines[lineIndex]);
      }
      blocks.push(callout.join('\n'));
      continue;
    }

    const isListItem = /^\s*(?:[-*]\s+|\d+\.\s+)/.test(line);
    if (isListItem) {
      flushCurrent();
      if (!list) list = [];
      list.push(line);
      continue;
    }
    flushList();

    if (!line.trim()) {
      flushCurrent();
      continue;
    }
    current.push(line);
  }

  if (fence) blocks.push(fence.join('\n'));
  if (displayMath) blocks.push(displayMath.join('\n'));
  flushList();
  flushCurrent();

  return blocks.flatMap((block) => {
    if (
      block.trimStart().startsWith('```') ||
      /^\s*(?:[-*]\s+|\d+\.\s+)/.test(block) ||
      EXAMPLES_START.test(block) ||
      CALLOUT_START.test(block)
    ) {
      return [block];
    }
    if (countWords(block) <= WORDS_PER_PAGE) return [block];
    return splitLongParagraph(block, WORDS_PER_PAGE);
  });
}

function parseQuiz(value: string): QuizItem[] {
  const items: QuizItem[] = [];
  const questionBlocks = value
    .split(/(?=^\s*Q\d+\.\s*)/m)
    .map((block) => block.trim())
    .filter((block) => /^Q\d+\.\s*/.test(block));

  for (const block of questionBlocks) {
    const questionMatch = block.match(/^Q\d+\.\s*([\s\S]+?)(?=\n\s*[A-D]\)\s|\n\s*Answer:)/);
    const optionMatches = Array.from(block.matchAll(/^\s*([A-D])\)\s*(.+)$/gm));
    const answerMatch = block.match(/^\s*Answer:\s*([A-D])\b/im);
    const whyMatch = block.match(/^\s*Why:\s*([\s\S]+?)(?=\n\s*Q\d+\.|$)/im);
    const answer = answerMatch ? answerMatch[1].toUpperCase().charCodeAt(0) - 65 : -1;
    const options = optionMatches.map((match) => match[2].trim());
    if (questionMatch && options.length >= 2 && answer >= 0 && answer < options.length) {
      items.push({
        question: questionMatch[1].trim(),
        options,
        answer,
        why: whyMatch?.[1].trim() ?? '',
      });
    }
  }
  return items;
}

function cleanMarkdown(value: string): string {
  return value
    .replace(/^CHECK:.*(?:\r?\n|$)/gim, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTopicSubtitle(topic: TopicForReader): string {
  const limitLength = (value: string) =>
    value.length > 125 ? `${value.slice(0, 122).trimEnd()}...` : value;

  if (topic.gistSummary?.trim()) {
    const firstLine = topic.gistSummary
      .split(/\r?\n/)
      .map((line) => cleanMarkdown(line.replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, '')))
      .find(Boolean);
    if (firstLine) {
      return limitLength(firstLine);
    }
  }
  const plain = cleanMarkdown((topic.content ?? '').replace(/^#{1,6}\s.*(?:\r?\n|$)/gm, ''));
  if (!plain) return 'Core concepts, exam takeaways, and practice questions.';
  const firstSentence = plain.match(/^[^.!?]+[.!?]/)?.[0] ?? plain;
  return limitLength(firstSentence);
}

export function paginateTopic(topic: TopicForReader): ReaderPage[] {
  const content = topic.content ?? '';
  const sections = content.split(/\r?\n(?=##\s)/);
  const bodyPages: Omit<ReaderPage, 'pageNumber'>[] = [];
  let quizItems: QuizItem[] = [];
  let sources: string[] = Array.isArray(topic.sources)
    ? topic.sources
        .map((source) => {
          if (typeof source === 'string') return source;
          if (source && typeof source === 'object' && 'url' in source && typeof source.url === 'string') {
            return source.url;
          }
          return '';
        })
        .filter((source) => /^https?:\/\//i.test(source))
    : [];

  for (const section of sections) {
    const headingMatch = section.match(/^##\s+(.+)\s*$/m);
    const heading = headingMatch?.[1]?.trim() ?? topic.title;
    const body = headingMatch
      ? section.slice(headingMatch.index! + headingMatch[0].length).trim()
      : section.trim();

    if (QUIZ_SECTION.test(`## ${heading}`)) {
      quizItems = parseQuiz(body);
      continue;
    }
    if (SOURCES_SECTION.test(`## ${heading}`)) {
      if (!sources.length) {
        sources = body
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*[-*]\s*/, '').trim())
          .filter((line) => /^https?:\/\//i.test(line));
      }
      continue;
    }

    const blocks = sectionBlocks(body);
    let pageContent = '';
    let pageWords = 0;
    for (const block of blocks) {
      const words = countBlockWords(block);
      if (pageContent && pageWords + words > WORDS_PER_PAGE) {
        bodyPages.push({ type: 'body', title: heading, content: pageContent.trim() });
        pageContent = '';
        pageWords = 0;
      }
      pageContent += `${pageContent ? '\n\n' : ''}${block}`;
      pageWords += words;
    }
    if (pageContent.trim()) {
      bodyPages.push({ type: 'body', title: heading, content: pageContent.trim() });
    }
  }

  const quizPage = quizItems.length
    ? [{ type: 'quiz' as const, title: 'Practice Questions', quiz: quizItems }]
    : [];
  const sourcesPage = sources.length
    ? [{ type: 'sources' as const, title: 'Sources', sources }]
    : [];

  const followingPages = [...bodyPages, ...quizPage, ...sourcesPage];
  const readableText = cleanMarkdown(content);
  const readingMinutes = Math.max(1, Math.ceil(countWords(readableText) / 160));
  const totalPages = 1 + followingPages.length;

  return [
    {
      type: 'cover',
      pageNumber: 1,
      title: topic.title,
      content: extractTopicSubtitle(topic),
      readingMinutes,
      totalPages,
      verifiedBy: topic.verifiedBy,
    },
    ...followingPages.map((page, index) => ({
      ...page,
      pageNumber: index + 2,
      readingMinutes,
      totalPages,
    })),
  ];
 }
