'use client';

import React from 'react';
import {
  BarChart2,
  BookOpen,
  Compass,
  Lightbulb,
  MessageCircleQuestion,
  Target,
} from 'lucide-react';
import {
  FlowDiagramCard,
  StructuredDiagramCard,
  SvgDiagramCard,
  isSafeDiagramUrl,
  parseFlowDiagram,
  parseStructuredDiagram,
} from './DiagramViewer';
import {
  ExplainItBackCard,
  FadedPracticeCard,
  MicroCheckCard,
  PauseWhyCard,
  WorkedStepsCard,
  parseMicroCheck,
  type MicroCheckData,
} from './ActiveLearningBlocks';
import {
  parseFadedPractice,
  parsePauseWhy,
  parseWorkedSteps,
} from '@/lib/reader/lectureBlocks';
import { renderInlineText } from '@/lib/reader/inlineText';
import {
  MathExpression,
  isOrphanedSvgFragment,
  splitLessonBlocks,
} from '@/lib/reader/mathText';

export { renderInlineText };

export type LessonLens = 'all' | 'simple' | 'academic' | 'exam';

export function detectAvailableLenses(content: string): {
  hasSimple: boolean;
  hasAcademic: boolean;
  hasExam: boolean;
} {
  return {
    hasSimple: /(?:^|\n)\s*(?:simple|in\s+simple\s+words|in\s+a\s+nutshell)\s*:/im.test(content),
    hasAcademic: /(?:^|\n)\s*academic\s*:/im.test(content),
    hasExam: /(?:^|\n)\s*exam\s+lens\s*:/im.test(content),
  };
}

interface LessonBlocksProps {
  content: string;
  sectionHeading?: string;
  bodyTextClass?: string;
  activeLens?: LessonLens;
  courseCode?: string;
  topicTitle?: string;
  previewOnly?: boolean;
  onAskAboutText?: (snippet: string) => void;
  onMicroCheckResult?: (data: MicroCheckData, isCorrect: boolean) => void;
}

export function LessonBlocks({
  content,
  sectionHeading,
  bodyTextClass = 'text-[16px] leading-[1.76]',
  activeLens = 'all',
  courseCode = '',
  topicTitle = '',
  previewOnly = false,
  onAskAboutText,
  onMicroCheckResult,
}: LessonBlocksProps) {
  const blocks = splitLessonBlocks(content);

  return (
    <div className="space-y-5">
      {sectionHeading && (
        <div className="flex items-start justify-between gap-2 pt-1">
          <div className="flex items-center gap-3">
            <span className="h-6 w-1 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
            <h2 className="font-heading text-[21px] font-bold leading-snug tracking-tight text-[var(--text-primary)]">
              {sectionHeading}
            </h2>
          </div>
          {onAskAboutText && (
            <button
              type="button"
              onClick={() => onAskAboutText(`Explain the section "${sectionHeading}" clearly.`)}
              aria-label={`Ask Jotta about ${sectionHeading}`}
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-cyan)]"
            >
              <MessageCircleQuestion className="h-3.5 w-3.5" />
              Ask
            </button>
          )}
        </div>
      )}

      {blocks.map((block, idx) => {
        // 1a. Structured labeled diagram block
        if (/^```diagram/i.test(block)) {
          const raw = block.replace(/^```diagram\s*/i, '').replace(/```$/g, '').trim();
          const parsed = parseStructuredDiagram(raw);
          if (parsed) return <StructuredDiagramCard key={idx} data={parsed} />;
        }

        // 1b. Pathway / Process Flow Diagram block
        if (/^```flow/i.test(block)) {
          const raw = block.replace(/^```flow\s*/i, '').replace(/```$/g, '').trim();
          const parsed = parseFlowDiagram(raw);
          if (parsed) return <FlowDiagramCard key={idx} data={parsed} />;
        }

        // 1c. Safe Sanitized Vector SVG Diagram block
        if (/^```svg/i.test(block)) {
          const svgContent = block.replace(/^```svg\s*/i, '').replace(/```$/g, '').trim();
          return <SvgDiagramCard key={idx} rawSvg={svgContent} previewOnly={previewOnly} />;
        }

        // 1c-2. Drop stray orphaned SVG fragments from older corrupted notes so raw XML never shows to students
        if (isOrphanedSvgFragment(block)) {
          if (!previewOnly) return null;
          return (
            <div
              key={idx}
              className="rounded-2xl border border-dashed border-amber-500/45 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300"
            >
              Stray SVG markup detected. Wrap the entire diagram inside a single <code>```svg ... ```</code> block with valid <code>&lt;svg&gt;...&lt;/svg&gt;</code> tags.
            </div>
          );
        }

        // 1c-3. Textbook Display Math block ($$ ... $$)
        if (/^\$\$[\s\S]+\$\$$/.test(block.trim())) {
          const latex = block.trim().slice(2, -2).trim();
          return <MathExpression key={idx} latex={latex} display />;
        }

        // 1d. Inline active-recall Micro-Check block
        if (/^```check/i.test(block)) {
          const raw = block.replace(/^```check\s*/i, '').replace(/```$/g, '').trim();
          const parsed = parseMicroCheck(raw);
          if (parsed) {
            return (
              <MicroCheckCard
                key={idx}
                data={parsed}
                onResult={previewOnly ? undefined : onMicroCheckResult}
              />
            );
          }
        }

        // 1d-2. Expandable Worked Example Micro-Steps block
        if (/^```steps/i.test(block)) {
          const raw = block.replace(/^```steps\s*/i, '').replace(/```$/g, '').trim();
          const parsed = parseWorkedSteps(raw);
          if (parsed) {
            return <WorkedStepsCard key={idx} data={parsed} previewOnly={previewOnly} />;
          }
        }

        // 1d-3. Guided Faded Completion Practice block
        if (/^```faded/i.test(block)) {
          const raw = block.replace(/^```faded\s*/i, '').replace(/```$/g, '').trim();
          const parsed = parseFadedPractice(raw);
          if (parsed) {
            return <FadedPracticeCard key={idx} data={parsed} />;
          }
        }

        // 1e. Standalone Markdown Image Diagram: ![alt](url "caption")
        const imgMatch = block.match(/^!\[([^\]]*)\]\(([^\s")]+)(?:\s+"([^"]*)")?\)$/);
        if (imgMatch && isSafeDiagramUrl(imgMatch[2])) {
          return (
            <StructuredDiagramCard
              key={idx}
              data={{
                title: imgMatch[1].trim() || 'Study Diagram',
                image: imgMatch[2].trim(),
                caption: imgMatch[3]?.trim(),
                paperBack: false,
              }}
            />
          );
        }

        // 2. Why this matters hook
        if (/^why\s+this\s+matters\s*:/i.test(block)) {
          const bodyText = block.replace(/^why\s+this\s+matters\s*:\s*/i, '').trim();
          return (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <Compass className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
                  Why this matters
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        // 3. Explain It Back (Feynman interactive card)
        if (/^explain\s+it\s+back\s*:/i.test(block)) {
          const promptText = block.replace(/^explain\s+it\s+back\s*:\s*/i, '').trim();
          return (
            <ExplainItBackCard
              key={idx}
              prompt={promptText}
              courseCode={courseCode}
              topicTitle={topicTitle}
              excerpt={content}
              previewOnly={previewOnly}
            />
          );
        }

        // 3b. Pause & Why (Elaborative Interrogation)
        if (/^pause\s*(?:&|and)?\s*why\s*:/i.test(block)) {
          return (
            <PauseWhyCard
              key={idx}
              data={parsePauseWhy(block)}
              bodyTextClass={bodyTextClass}
            />
          );
        }

        // 4. Three-Lens blocks: Simple / Academic / Exam Lens
        const isSimple = /^(?:simple|in\s+simple\s+words|in\s+a\s+nutshell)\s*:/i.test(block);
        if (isSimple) {
          if (activeLens !== 'all' && activeLens !== 'simple') return null;
          const bodyText = block.replace(/^(?:simple|in\s+simple\s+words|in\s+a\s+nutshell)\s*:\s*/i, '').trim();
          return (
            <div
              key={idx}
              className="flex items-start gap-3.5 rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-4"
            >
              <BarChart2 className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-violet)]" strokeWidth={2.2} />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-xs font-extrabold uppercase tracking-wider text-[var(--accent-violet)]">
                  In Simple Words
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        const isAcademic = /^academic\s*:/i.test(block);
        if (isAcademic) {
          if (activeLens !== 'all' && activeLens !== 'academic') return null;
          const bodyText = block.replace(/^academic\s*:\s*/i, '').trim();
          return (
            <div
              key={idx}
              className="flex items-start gap-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <BookOpen className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2} />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-xs font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
                  Academic Depth
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        const isExamLens = /^exam\s+lens\s*:/i.test(block);
        if (isExamLens) {
          if (activeLens !== 'all' && activeLens !== 'exam') return null;
          const bodyText = block.replace(/^exam\s+lens\s*:\s*/i, '').trim();
          return (
            <div
              key={idx}
              className="flex items-start gap-3.5 rounded-2xl border border-[var(--accent-positive)]/40 bg-[var(--accent-positive-tint)] p-4"
            >
              <Target className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-positive)]" strokeWidth={2.2} />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-xs font-extrabold uppercase tracking-wider text-[var(--accent-positive)]">
                  Exam Lens
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        // 5. Key Takeaway / Key Rule Callout
        const isKeyTakeaway =
          /^(?:key\s+(?:rule|takeaway)|rule|pattern)\s*:/i.test(block) ||
          /^(?:it|[A-Z][a-zA-Z\s]+)\s+can be defined as\b/i.test(block);

        if (isKeyTakeaway) {
          const labelMatch = block.match(/^(key\s+(?:rule|takeaway)|rule|pattern)\s*:\s*/i);
          const titleLabel = labelMatch ? labelMatch[1] : 'Key Takeaway';
          const bodyText = labelMatch ? block.slice(labelMatch[0].length).trim() : block;

          return (
            <div
              key={idx}
              className="flex items-stretch gap-3.5 rounded-2xl border border-[var(--accent-cyan)]/35 bg-[var(--accent-cyan-tint)] p-4"
            >
              <div className="flex shrink-0 items-start pt-0.5">
                <Lightbulb className="h-5 w-5 text-[var(--accent-cyan)]" strokeWidth={2} />
              </div>
              <div className="w-[1.5px] shrink-0 rounded-full bg-[var(--accent-cyan)]/50" />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-sm font-bold text-[var(--accent-cyan)]">
                  {titleLabel}
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        // 6. Quick Fact / Note Callout
        const isQuickFact = /^(?:quick\s+fact|nb|note)\s*:/i.test(block);
        if (isQuickFact) {
          const bodyText = block.replace(/^(?:quick\s+fact|nb|note)\s*:\s*/i, '').trim();
          return (
            <div
              key={idx}
              className="flex items-start gap-3.5 rounded-2xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-4"
            >
              <BarChart2 className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-violet)]" strokeWidth={2.2} />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-sm font-bold text-[var(--accent-violet)]">
                  Quick Fact
                </p>
                <p className={`mt-1 text-[var(--text-primary)] ${bodyTextClass}`}>
                  {renderInlineText(bodyText)}
                </p>
              </div>
            </div>
          );
        }

        // 7. Examples block
        if (/^examples?\s*:/i.test(block)) {
          const lines = block.split(/\r?\n/).slice(1);
          return (
            <div
              key={idx}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <p className="font-heading text-xs font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
                Examples
              </p>
              <ul className="mt-2.5 space-y-2">
                {lines.map((line, lineIdx) => (
                  <li
                    key={lineIdx}
                    className={`flex items-start gap-2.5 text-[var(--text-primary)] ${bodyTextClass}`}
                  >
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
                    <span>{renderInlineText(line.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''))}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        // 8. Subheading (### or ##)
        if (/^#{2,3}\s+/.test(block)) {
          const text = block.replace(/^#{2,3}\s+/, '');
          return (
            <div key={idx} className="flex items-center gap-3 pt-2">
              <span className="h-5 w-1 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
              <h3 className="font-heading text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {renderInlineText(text)}
              </h3>
            </div>
          );
        }

        // 9. Bullet / Numbered List
        if (/^\s*(?:[-*]\s+|\d+\.\s+)/.test(block)) {
          const items = block.split(/\r?\n/).filter(Boolean);
          return (
            <ul key={idx} className="space-y-2 pl-1">
              {items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  className={`flex items-start gap-2.5 text-[var(--text-primary)] ${bodyTextClass}`}
                >
                  <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cyan)]" />
                  <span>{renderInlineText(item.replace(/^\s*(?:[-*]|\d+\.)\s*/, ''))}</span>
                </li>
              ))}
            </ul>
          );
        }

        // 10. Standard Editorial Paragraph
        return (
          <p key={idx} className={`font-normal text-[var(--text-primary)] ${bodyTextClass}`}>
            {renderInlineText(block)}
          </p>
        );
      })}
    </div>
  );
}
