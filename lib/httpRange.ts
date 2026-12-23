export interface ByteRangeResult {
  start: number;
  end: number;
}

/**
 * Parses an HTTP `Range: bytes=start-end` header against a known byte length.
 * Returns `null` for missing/unsupported headers, or `'unsatisfiable'` when out of bounds.
 */
export function parseByteRange(
  rangeHeader: string | null | undefined,
  totalLength: number
): ByteRangeResult | 'unsatisfiable' | null {
  if (!rangeHeader || totalLength <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) return null;

  if (!rawStart && rawEnd) {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    const start = Math.max(0, totalLength - suffix);
    return { start, end: totalLength - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  const end = rawEnd ? Number.parseInt(rawEnd, 10) : totalLength - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalLength) {
    return 'unsatisfiable';
  }
  const clampedEnd = Math.min(end, totalLength - 1);
  if (clampedEnd < start) return 'unsatisfiable';
  return { start, end: clampedEnd };
}
