import type { ReaderPage } from './paginateTopic';

export interface SwipeGestureInput {
  dx: number;
  dy: number;
  durationMs: number;
}

/**
 * Returns +1 (next page), -1 (previous page), or 0 (ignore gesture) for horizontal reader swipes.
 */
export function resolveSwipePageDelta({ dx, dy, durationMs }: SwipeGestureInput): -1 | 0 | 1 {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (durationMs > 900) return 0;

  const isQuickFlick = durationMs <= 260 && absX >= 42;
  const isFullSwipe = absX >= 60;
  if (!isQuickFlick && !isFullSwipe) return 0;

  // Strongly favor horizontal intent so vertical scrolling never flips a page accidentally.
  if (absX < absY * 1.45) return 0;

  return dx < 0 ? 1 : -1;
}

/**
 * Returns the next readable page index after `fromIndex` (skipping quiz/sources pages),
 * or null when the lesson has no further readable pages.
 */
export function findNextReadablePageIndex(
  pages: ReadonlyArray<Pick<ReaderPage, 'type'>>,
  fromIndex: number
): number | null {
  for (let idx = Math.max(0, fromIndex + 1); idx < pages.length; idx += 1) {
    const type = pages[idx]?.type;
    if (type === 'cover' || type === 'body') {
      return idx;
    }
  }
  return null;
}

const SWIPE_IGNORED_TAGS = new Set(['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

export function isSwipeIgnoredTagName(tagName: string | undefined | null): boolean {
  if (!tagName) return false;
  return SWIPE_IGNORED_TAGS.has(tagName.toUpperCase());
}
