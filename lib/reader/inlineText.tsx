import React from 'react';
import { MathExpression, convertPlainMathToLatex } from './mathText';

/**
 * Checks whether $...$ looks like real LaTeX/math rather than currency like "$500".
 */
function isLikelyInlineMath(inner: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed) return false;
  // Reject bare numbers like $500 or $1,200
  if (/^[\d,]+(?:\.\d+)?$/.test(trimmed)) return false;
  return true;
}

/**
 * Renders **bold**, *italic*, `code`, textbook LaTeX ($...$ / $$...$$),
 * and common plain-text math expressions cleanly across all Reader screens.
 */
export function renderInlineText(text: string): React.ReactNode[] {
  const normalized = text.replace(/\\\*(?!\s)([^*\n]+?)(?<!\s)\\\*/g, '*$1*');
  const pattern =
    /(\$\$[\s\S]+?\$\$|\$(?!\s)(?!\d[\d,]*(?:\.\d+)?(?:\s+[a-zA-Z]|$))[^$\n]+?(?<!\s)\$|\*\*\*[^*\n]+?\*\*\*|\*\*(?!\s)(?:[^*\n]|\*(?!\*))+?(?<!\s)\*\*|`[^`\n]+`|\*(?!\s)[^*\n]+?(?<!\s)\*|\b(?:d\/d[a-zA-Z]\([^)]+\)\s*=\s*[^.,;\n]+))/g;
  const parts = normalized.split(pattern);

  return parts.map((part, index) => {
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      return <MathExpression key={index} latex={part.slice(2, -2)} display />;
    }

    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      const inner = part.slice(1, -1);
      if (isLikelyInlineMath(inner)) {
        return <MathExpression key={index} latex={inner} />;
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    }

    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      return (
        <strong key={index} className="font-semibold italic text-[var(--text-primary)]">
          {part.slice(3, -3)}
        </strong>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-[var(--text-primary)]">
          {renderInlineText(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const inner = part.slice(1, -1);
      const mathLatex = convertPlainMathToLatex(inner);
      if (mathLatex) {
        return (
          <span key={index} className="mx-0.5 inline-block align-middle">
            <MathExpression latex={mathLatex} />
          </span>
        );
      }
      return (
        <code
          key={index}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--accent-cyan)]"
        >
          {inner}
        </code>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={index} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (/^d\/d[a-zA-Z]\([^)]+\)\s*=/.test(part)) {
      const latex = convertPlainMathToLatex(part);
      if (latex) {
        return <MathExpression key={index} latex={latex} />;
      }
    }

    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

/**
 * Converts inline LaTeX/math and strips markdown delimiters so TTS speaks naturally.
 */
export function stripMarkdownForSpeech(text: string): string {
  return text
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
