import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeMathDelimiters,
  parseCoachResponse,
  splitCoachBodySegments,
} from './parseCoachResponse';

test('normalizeMathDelimiters converts bracket and paren LaTeX delimiters to dollar delimiters', () => {
  const raw = String.raw`Solve \(2x^2 + 5x - 3 = 0\) using \[x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}\]`;
  const normalized = normalizeMathDelimiters(raw);
  assert.match(normalized, /\$2x\^2 \+ 5x - 3 = 0\$/);
  assert.match(normalized, /\$\$\nx = \\frac\{-b \\pm \\sqrt\{b\^2 - 4ac\}\}\{2a\}\n\$\$/);
});

test('parseCoachResponse extracts steps, key points, and multi-block Write This section', () => {
  const reply = [
    '1. Identify the given values',
    'From $2x^2 + 5x - 3 = 0$, we have $a = 2$, $b = 5$, and $c = -3$.',
    '',
    '2. State the quadratic formula',
    '$$',
    'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    '$$',
    '',
    '3. Substitute and simplify',
    'We get $x = \\frac{-5 \\pm 7}{4}$.',
    '',
    'Key Points Lecturers Expect',
    '- State the formula before substituting.',
    '- Show both roots clearly.',
    '',
    'Write This',
    'Given: $2x^2 + 5x - 3 = 0$',
    '',
    'Using $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$:',
    '$$x = \\frac{-5 \\pm \\sqrt{25 + 24}}{4} = \\frac{-5 \\pm 7}{4}$$',
    'Therefore, $x = \\frac{1}{2}$ or $x = -3$.',
  ].join('\n');

  const parsed = parseCoachResponse(reply);
  assert.equal(parsed.steps.length, 3);
  assert.equal(parsed.steps[0].title, 'Identify the given values');
  assert.equal(parsed.steps[1].title, 'State the quadratic formula');
  assert.ok(parsed.steps[1].body.includes('\\frac{-b'));
  assert.ok(parsed.keyPoints);
  assert.match(parsed.keyPoints.body, /State the formula/);
  assert.ok(parsed.writeThis);
  assert.equal(parsed.hasExplicitWriteThis, true);
  assert.match(parsed.writeThis.body, /Given:/);
  assert.match(parsed.writeThis.body, /Therefore,/);
});

test('parseCoachResponse supports "What you should write" heading variants and inline format', () => {
  const reply = [
    '1. Apply Ohm\'s Law',
    '$V = IR$',
    '',
    '### What you should write',
    'Given $I = 2\\text{ A}$, $R = 5\\,\\Omega$.',
    '$$V = 2 \\times 5 = 10\\text{ V}$$',
  ].join('\n');

  const parsed = parseCoachResponse(reply);
  assert.equal(parsed.steps.length, 1);
  assert.equal(parsed.hasExplicitWriteThis, true);
  assert.ok(parsed.writeThis?.body.includes('10\\text{ V}'));
});

test('parseCoachResponse provides fallback Write This when older reply omits explicit heading', () => {
  const reply = [
    '1. Formula',
    '$F = ma$',
    '',
    '2. Result',
    '$F = 10\\text{ N}$',
  ].join('\n');

  const parsed = parseCoachResponse(reply);
  assert.equal(parsed.steps.length, 2);
  assert.equal(parsed.hasExplicitWriteThis, false);
  assert.ok(parsed.writeThis);
  assert.match(parsed.writeThis.body, /F = ma/);
  assert.match(parsed.writeThis.body, /10\\text\{ N\}/);
});

test('splitCoachBodySegments keeps display math, bullets, and text separated cleanly', () => {
  const body = [
    'Apply the formula:',
    '$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$',
    '- $a = 2$',
    '- $b = 5$',
    'Hence solve.',
  ].join('\n');

  const segments = splitCoachBodySegments(body);
  assert.deepEqual(
    segments.map((s) => s.type),
    ['text', 'math', 'list', 'text']
  );
  if (segments[1].type === 'math') {
    assert.equal(segments[1].latex, 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  }
  if (segments[2].type === 'list') {
    assert.equal(segments[2].items.length, 2);
  }
});

test('splitCoachBodySegments handles single-line and multi-line bracket math', () => {
  const body = String.raw`Result:\n\[\n\frac{dy}{dx} = 2x\n\]`.replace(/\\n/g, '\n');
  const segments = splitCoachBodySegments(body);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].type, 'text');
  assert.equal(segments[1].type, 'math');
  if (segments[1].type === 'math') {
    assert.equal(segments[1].latex, '\\frac{dy}{dx} = 2x');
  }
});
