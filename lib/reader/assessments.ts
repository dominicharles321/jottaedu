export interface ExtractedQuestion {
  id: string;
  topicId: string;
  topicTitle: string;
  chapter: string;
  source: 'mcq' | 'check';
  question: string;
  options: string[];
  answer: number;
  why: string;
}

export interface ExtractedFlashcard {
  id: string;
  topicId: string;
  topicTitle: string;
  chapter: string;
  tag: '60s Gist' | 'Simple' | 'Academic' | 'Exam Lens' | 'Key Rule';
  front: string;
  back: string;
}

export interface TopicAssessmentInput {
  id: string;
  title: string;
  chapter: string;
  content: string;
  gistSummary?: string | null;
}

export interface CourseAssessmentPack {
  questions: ExtractedQuestion[];
  flashcards: ExtractedFlashcard[];
}

function cleanLine(value: string): string {
  return value.replace(/^[-*•]\s*/, '').replace(/\s+/g, ' ').trim();
}

function parseMcqBlocks(topic: TopicAssessmentInput): ExtractedQuestion[] {
  const results: ExtractedQuestion[] = [];
  const quizMatch = topic.content.match(/^##\s+Practice Questions\s*$([\s\S]*)/im);
  const quizBody = quizMatch ? quizMatch[1] : '';

  if (quizBody) {
    const blocks = quizBody
      .split(/(?=^\s*Q\d+\.\s*)/m)
      .map((b) => b.trim())
      .filter((b) => /^Q\d+\.\s*/.test(b));

    blocks.forEach((block, idx) => {
      const qMatch = block.match(/^Q\d+\.\s*([\s\S]+?)(?=\n\s*[A-D]\)\s|\n\s*Answer:)/);
      const optionMatches = Array.from(block.matchAll(/^\s*([A-D])\)\s*(.+)$/gm));
      const answerMatch = block.match(/^\s*Answer:\s*([A-D])\b/im);
      const whyMatch = block.match(/^\s*Why:\s*([\s\S]+?)(?=\n\s*Q\d+\.|$)/im);
      const answer = answerMatch ? answerMatch[1].toUpperCase().charCodeAt(0) - 65 : -1;
      const options = optionMatches.map((m) => m[2].trim());
      if (qMatch && options.length >= 2 && answer >= 0 && answer < options.length) {
        results.push({
          id: `${topic.id}:mcq:${idx}`,
          topicId: topic.id,
          topicTitle: topic.title,
          chapter: topic.chapter,
          source: 'mcq',
          question: qMatch[1].trim(),
          options,
          answer,
          why: whyMatch?.[1].trim() ?? '',
        });
      }
    });
  }

  // Also extract inline ```check active-recall blocks
  const checkMatches = Array.from(topic.content.matchAll(/```check\s*\n([\s\S]*?)```/gi));
  checkMatches.forEach((match, idx) => {
    const body = match[1];
    const qMatch = body.match(/^\s*question:\s*(.+)$/im);
    const optionMatches = Array.from(body.matchAll(/^\s*([A-D])\)\s*(.+)$/gm));
    const answerMatch = body.match(/^\s*Answer:\s*([A-D])\b/im);
    const whyMatch = body.match(/^\s*Why:\s*([\s\S]+?)$/im);
    const answer = answerMatch ? answerMatch[1].toUpperCase().charCodeAt(0) - 65 : -1;
    const options = optionMatches.map((m) => m[2].trim());
    if (qMatch && options.length >= 2 && answer >= 0 && answer < options.length) {
      results.push({
        id: `${topic.id}:check:${idx}`,
        topicId: topic.id,
        topicTitle: topic.title,
        chapter: topic.chapter,
        source: 'check',
        question: qMatch[1].trim(),
        options,
        answer,
        why: whyMatch?.[1].trim() ?? '',
      });
    }
  });

  return results;
}

function parseFlashcards(topic: TopicAssessmentInput): ExtractedFlashcard[] {
  const cards: ExtractedFlashcard[] = [];

  if (topic.gistSummary?.trim()) {
    const bullets = topic.gistSummary
      .split(/\r?\n/)
      .map(cleanLine)
      .filter((line) => line.length >= 10)
      .slice(0, 3);
    if (bullets.length > 0) {
      cards.push({
        id: `${topic.id}:fc:gist`,
        topicId: topic.id,
        topicTitle: topic.title,
        chapter: topic.chapter,
        tag: '60s Gist',
        front: `Key Takeaways: ${topic.title}`,
        back: bullets.join(' • '),
      });
    }
  }

  const labelSpecs: Array<{
    prefix: RegExp;
    tag: ExtractedFlashcard['tag'];
    front: string;
  }> = [
    { prefix: /^Simple:\s*(.+)$/im, tag: 'Simple', front: `In simple terms, how does "${topic.title}" work?` },
    { prefix: /^Academic:\s*(.+)$/im, tag: 'Academic', front: `Formal definition / principle: ${topic.title}` },
    { prefix: /^Exam\s*Lens:\s*(.+)$/im, tag: 'Exam Lens', front: `Exam trap to avoid in ${topic.title}` },
    { prefix: /^Key\s*(?:Rule|Takeaway):\s*(.+)$/im, tag: 'Key Rule', front: `Core rule for ${topic.title}` },
  ];

  labelSpecs.forEach((spec, idx) => {
    const m = topic.content.match(spec.prefix);
    if (m && m[1]?.trim()) {
      cards.push({
        id: `${topic.id}:fc:${idx}`,
        topicId: topic.id,
        topicTitle: topic.title,
        chapter: topic.chapter,
        tag: spec.tag,
        front: spec.front,
        back: m[1].trim().slice(0, 420),
      });
    }
  });

  return cards;
}

export function buildCourseAssessments(topics: TopicAssessmentInput[]): CourseAssessmentPack {
  const questions: ExtractedQuestion[] = [];
  const flashcards: ExtractedFlashcard[] = [];

  for (const topic of topics) {
    questions.push(...parseMcqBlocks(topic));
    flashcards.push(...parseFlashcards(topic));
  }

  return {
    questions: questions.slice(0, 40),
    flashcards: flashcards.slice(0, 30),
  };
}
