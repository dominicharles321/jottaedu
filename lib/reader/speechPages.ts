import { extractTopicSubtitle, paginateTopic, type ReaderPage, type TopicForReader } from './paginateTopic';
import { extractFadedSpeechText, extractStepsSpeechText } from './lectureBlocks';

export interface SpeechPageChunk {
  pageIndex: number;
  pageNumber: number;
  title: string;
  text: string;
}

/**
 * Converts inline LaTeX/math and strips markdown delimiters so TTS speaks naturally.
 * Shared across client BookReader and server admin pre-publishing so cache keys match 100%.
 */
export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```steps\s*([\s\S]*?)```/gi, (_m, inner: string) => {
      const spoken = extractStepsSpeechText(inner);
      return spoken ? ` ${spoken} ` : ' ';
    })
    .replace(/```faded\s*([\s\S]*?)```/gi, (_m, inner: string) => {
      const spoken = extractFadedSpeechText(inner);
      return spoken ? ` ${spoken} ` : ' ';
    })
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
    .replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1')
    .replace(/\\cdot/g, ' times ')
    .replace(/\\times/g, ' times ')
    .replace(/\\begin\{[a-z]*matrix\}[\s\S]*?\\end\{[a-z]*matrix\}/g, ' matrix ')
    .replace(/\^2\b|\^\{2\}/g, ' squared')
    .replace(/\^3\b|\^\{3\}/g, ' cubed')
    .replace(/\^\{([^}]+)\}/g, ' to the power of $1')
    .replace(/\^\(([^)]+)\)/g, ' to the power of $1')
    .replace(/\$\$/g, ' ')
    .replace(/\$/g, '')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildPageSpeechText(
  page: ReaderPage | undefined,
  topicTitle: string,
  subtitle: string
): string {
  if (!page) return '';
  const rawSpeechText =
    page.type === 'cover'
      ? `${topicTitle}. ${subtitle}`
      : page.type === 'body'
        ? `${page.title}. ${page.content ?? ''}`
        : page.title;
  return stripMarkdownForSpeech(rawSpeechText);
}

/**
 * Splits a topic write-up into the exact speech chunks the student BookReader requests,
 * so admin pre-publishing warms every cache key identically before students read it.
 */
export function buildTopicSpeechChunks(topic: TopicForReader): SpeechPageChunk[] {
  const pages = paginateTopic(topic);
  const subtitle = extractTopicSubtitle(topic);
  const chunks: SpeechPageChunk[] = [];

  pages.forEach((page, pageIndex) => {
    const text = buildPageSpeechText(page, topic.title, subtitle);
    if (!text) return;
    // Skip quiz/sources labels that carry almost no spoken value unless needed
    if ((page.type === 'quiz' || page.type === 'sources') && text.length < 24) return;
    chunks.push({
      pageIndex,
      pageNumber: page.pageNumber,
      title: page.title || `Page ${page.pageNumber}`,
      text: text.length > 2200 ? `${text.slice(0, 2200).trim()}...` : text,
    });
  });

  return chunks;
}
