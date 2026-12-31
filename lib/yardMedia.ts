export const YARD_TAGS = [
  { id: 'next_lecture', label: 'Next Lecture' },
  { id: 'test_deadline', label: 'Test / Deadline' },
  { id: 'strike_portal', label: 'Breaking' },
  { id: 'gist', label: 'Gist' },
  { id: 'events', label: 'Events' },
  { id: 'notes', label: 'Notes & Past Qs' },
  { id: 'memes', label: 'Memes' },
  { id: 'hostel', label: 'Hostel Life' },
  { id: 'campus', label: 'Spotted' },
] as const;

export type YardTagId = (typeof YARD_TAGS)[number]['id'];

export const HOME_COMPOSER_TAGS: ReadonlyArray<{ id: YardTagId; label: string }> = [
  { id: 'next_lecture', label: 'Next Lecture' },
  { id: 'test_deadline', label: 'Test / Deadline' },
  { id: 'gist', label: 'Gist' },
  { id: 'events', label: 'Events' },
  { id: 'strike_portal', label: 'Breaking' },
];

export const FOR_YOU_FILTER_TAGS: ReadonlyArray<{ id: YardTagId; label: string }> = [
  { id: 'next_lecture', label: 'Next Lecture' },
  { id: 'test_deadline', label: 'Test / Deadline' },
];

export const TRENDING_FILTER_TAGS: ReadonlyArray<{ id: YardTagId; label: string }> = [
  { id: 'gist', label: 'Gist' },
  { id: 'events', label: 'Events' },
  { id: 'strike_portal', label: 'Breaking' },
];

const YARD_TAG_SET = new Set<string>(YARD_TAGS.map((t) => t.id));

export function normalizeYardTag(value: unknown): YardTagId | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  return YARD_TAG_SET.has(clean) ? (clean as YardTagId) : null;
}

export function getYardTagLabel(tag: string | null | undefined): string | null {
  if (!tag) return null;
  if (tag === 'question') return 'Question';
  if (tag === 'poll') return 'Poll';
  const found = YARD_TAGS.find((item) => item.id === tag);
  return found ? found.label : null;
}

export const ALLOWED_YARD_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_YARD_IMAGE_BYTES = 750 * 1024; // 750 KB after client compression

export function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

const LOCAL_MEDIA_URL_PATTERN = /^\/api\/yard\/media\/[a-zA-Z0-9_-]{8,64}$/;

export function isValidLocalMediaUrl(value: unknown): value is string {
  return typeof value === 'string' && LOCAL_MEDIA_URL_PATTERN.test(value);
}

export function computeTrendScore(input: {
  likes: number;
  replyCount: number;
  hasImage: boolean;
  createdAt: Date | string;
  nowMs?: number;
}): number {
  const createdMs = input.createdAt instanceof Date ? input.createdAt.getTime() : Date.parse(input.createdAt);
  const now = input.nowMs ?? Date.now();
  const hoursAge = Number.isFinite(createdMs) ? Math.max(0, (now - createdMs) / 3_600_000) : 24;
  const engagement = input.likes * 2 + input.replyCount * 3 + (input.hasImage ? 2.5 : 0) + 1;
  return Number((engagement / Math.pow(hoursAge + 2, 1.15)).toFixed(4));
}

export function formatRelativeTime(value: Date | string): string {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return 'now';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return 'now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  return new Intl.DateTimeFormat('en-NG', { month: 'short', day: 'numeric' }).format(
    new Date(timestamp)
  );
}
