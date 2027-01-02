import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findNextReadablePageIndex,
  isSwipeIgnoredTagName,
  resolveSwipePageDelta,
} from './readerNavigation';

test('resolveSwipePageDelta turns page forward on clear left swipe', () => {
  assert.equal(resolveSwipePageDelta({ dx: -90, dy: 12, durationMs: 320 }), 1);
  assert.equal(resolveSwipePageDelta({ dx: -48, dy: 8, durationMs: 180 }), 1);
});

test('resolveSwipePageDelta turns page backward on clear right swipe', () => {
  assert.equal(resolveSwipePageDelta({ dx: 95, dy: -15, durationMs: 300 }), -1);
  assert.equal(resolveSwipePageDelta({ dx: 45, dy: 5, durationMs: 160 }), -1);
});

test('resolveSwipePageDelta ignores vertical scrolls, tiny nudges, and slow drags', () => {
  assert.equal(resolveSwipePageDelta({ dx: -25, dy: 4, durationMs: 200 }), 0);
  assert.equal(resolveSwipePageDelta({ dx: -70, dy: 65, durationMs: 250 }), 0);
  assert.equal(resolveSwipePageDelta({ dx: -110, dy: 10, durationMs: 1200 }), 0);
  assert.equal(resolveSwipePageDelta({ dx: 50, dy: 5, durationMs: 420 }), 0);
});

test('findNextReadablePageIndex advances across cover/body and skips quiz/sources', () => {
  const pages = [
    { type: 'cover' as const },
    { type: 'body' as const },
    { type: 'body' as const },
    { type: 'quiz' as const },
    { type: 'sources' as const },
  ];
  assert.equal(findNextReadablePageIndex(pages, 0), 1);
  assert.equal(findNextReadablePageIndex(pages, 1), 2);
  assert.equal(findNextReadablePageIndex(pages, 2), null);
  assert.equal(findNextReadablePageIndex(pages, 3), null);
});

test('findNextReadablePageIndex skips intermediate non-readable pages if any exist', () => {
  const pages = [
    { type: 'body' as const },
    { type: 'quiz' as const },
    { type: 'body' as const },
  ];
  assert.equal(findNextReadablePageIndex(pages, 0), 2);
});

test('isSwipeIgnoredTagName detects interactive elements', () => {
  assert.equal(isSwipeIgnoredTagName('button'), true);
  assert.equal(isSwipeIgnoredTagName('INPUT'), true);
  assert.equal(isSwipeIgnoredTagName('a'), true);
  assert.equal(isSwipeIgnoredTagName('p'), false);
  assert.equal(isSwipeIgnoredTagName('div'), false);
});
