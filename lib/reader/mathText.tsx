'use client';

import React from 'react';
import katex from 'katex';

/**
 * Safely renders a LaTeX expression to textbook-quality HTML using KaTeX.
 */
export function renderKatexHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch {
    return '';
  }
}

export function MathExpression({
  latex,
  display = false,
}: {
  latex: string;
  display?: boolean;
}) {
  const html = renderKatexHtml(latex, display);
  if (!html) {
    return (
      <span className="font-serif italic text-[var(--text-primary)]">{latex}</span>
    );
  }

  if (display) {
    return (
      <div
        className="my-3 overflow-x-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-center text-[var(--text-primary)]"
        // Safe: KaTeX output with trust: false and strict: 'ignore'
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
      className="inline-block max-w-full overflow-x-auto align-middle text-[var(--text-primary)]"
      // Safe: KaTeX output with trust: false and strict: 'ignore'
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * Detects plain-text / backtick math (e.g. `1/x^2 = x^(-2)`, `d/dx(x^n) = n·x^(n-1)`,
 * `A^(-1) = (1 / det(A)) · [[d, -b], [-c, a]]`) and converts it to clean textbook LaTeX
 * so even older notes render beautifully without needing regeneration.
 */
export function convertPlainMathToLatex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return null;

  // Skip URLs, API paths, CLI commands, and code snippets
  if (/https?:\/\/|^\/api\/|^(?:GET|POST|PUT|PATCH|DELETE|SELECT|const|let|var|function|import|export)\b|[{};]|=>/.test(trimmed)) {
    return null;
  }

  const looksLikeMath =
    /\[\s*\[[^\]]+\]\s*,\s*\[[^\]]+\]\s*\]/.test(trimmed) ||
    /\bd\/d[a-zA-Z]\b/.test(trimmed) ||
    /[a-zA-Z0-9)\]]\s*\^\s*(?:\([^)]+\)|-?[a-zA-Z0-9]+)/.test(trimmed) ||
    /\b(?:det|sin|cos|tan|log|ln|lim|sqrt)\s*\(/.test(trimmed) ||
    /(?:^|[\s(=+\-·])(\d+|[a-zA-Z])\s*\/\s*(\d+|[a-zA-Z]\^?\(?-?[a-zA-Z0-9+-]*\)?|det\([^)]+\))/.test(trimmed);

  if (!looksLikeMath) return null;

  let expr = trimmed;

  // Replace 2x2 or nxm matrices like [[a, b], [c, d]]
  expr = expr.replace(
    /\[\s*((?:\[[^\]]+\]\s*,?\s*)+)\]/g,
    (_, inner: string) => {
      const rows = Array.from(inner.matchAll(/\[([^\]]+)\]/g)).map((m) =>
        m[1]
          .split(',')
          .map((cell) => cell.trim())
          .join(' & ')
      );
      if (rows.length === 0) return _;
      return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`;
    }
  );

  // Derivative operator d/dx
  expr = expr.replace(/\bd\/d([a-zA-Z])\b/g, '\\frac{d}{d$1}');

  // sqrt(...)
  expr = expr.replace(/\bsqrt\(([^)]+)\)/gi, '\\sqrt{$1}');

  // det(...), sin(...), cos(...), tan(...), log(...), ln(...)
  expr = expr.replace(/\b(det|sin|cos|tan|log|ln|lim)\(/g, '\\$1(');

  // Convert ^(expr) to ^{expr}
  expr = expr.replace(/\^\(([^)]+)\)/g, '^{$1}');

  // Convert simple ^token like x^2 or x^-1
  expr = expr.replace(/\^(-?[a-zA-Z0-9]+)/g, '^{$1}');

  // Convert simple fractions like (1 / \det(A)) or 1/x^{2} or a/b
  expr = expr.replace(
    /\(\s*([^()]+?)\s*\/\s*(\\det\([^)]+\)|[^()]+?)\s*\)/g,
    '\\frac{$1}{$2}'
  );
  expr = expr.replace(
    /(^|[\s=+\-·(])([a-zA-Z0-9]+)\s*\/\s*([a-zA-Z0-9]+(?:\^\{[^}]+\})?)/g,
    '$1\\frac{$2}{$3}'
  );

  // Middle dot multiplication
  expr = expr.replace(/\s*·\s*/g, ' \\cdot ');

  return expr;
}

/**
 * Splits lesson markdown into blocks WITHOUT breaking inside fenced blocks
 * (```svg, ```flow, ```diagram, ```check) or display math blocks ($$...$$),
 * even when those blocks contain blank lines.
 */
export function splitLessonBlocks(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];
  let inFence = false;
  let inDisplayMath = false;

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
        flush();
        inDisplayMath = false;
      }
      continue;
    }

    if (/^```/.test(trimmed)) {
      flush();
      current.push(line);
      // Handle single-line closed fence (rare)
      if (!/^```[a-z]*\s*.*```$/i.test(trimmed) || trimmed.length <= 6) {
        inFence = true;
      } else {
        flush();
      }
      continue;
    }

    if (trimmed.startsWith('$$')) {
      flush();
      current.push(line);
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        flush();
      } else {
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
 * Detects stray orphaned SVG markup lines left behind by previously corrupted saves
 * so raw <rect>/<text>/</svg> tags never display to students.
 */
export function isOrphanedSvgFragment(block: string): boolean {
  const t = block.trim();
  if (/^```svg/i.test(t)) return false;
  return (
    /<(?:rect|circle|ellipse|path|polygon|polyline|line|text|tspan|marker|defs|lineargradient)\b[^>]*>/i.test(
      t
    ) && /<\/svg>|stroke-width=|text-anchor=|viewbox=/i.test(t)
  );
}
