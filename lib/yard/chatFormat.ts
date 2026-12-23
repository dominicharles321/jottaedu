export const ALLOWED_REACTIONS = ['🔥', '🙌', '❤️', '😂', '👏', '💯'] as const;
export const ALLOWED_REACTION_SET = new Set<string>(ALLOWED_REACTIONS);

export const MAX_VOICE_BYTES = 750 * 1024;
export const MAX_VOICE_SECONDS = 60;

export const DM_POLL_MIN_MS = 4_000;
export const DM_POLL_MAX_MS = 20_000;

export function computeNextDmPollDelayMs(
  currentDelayMs: number,
  hasActivity: boolean
): number {
  if (hasActivity) return DM_POLL_MIN_MS;
  const safeBase =
    Number.isFinite(currentDelayMs) && currentDelayMs >= DM_POLL_MIN_MS
      ? currentDelayMs
      : DM_POLL_MIN_MS;
  return Math.min(DM_POLL_MAX_MS, Math.round(safeBase * 1.5));
}

export const ALLOWED_AUDIO_BASE_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
]);

export function normalizeAudioMime(raw: string): string {
  return raw.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function encodeVoiceContent(mediaId: string, seconds: number): string {
  const safeSecs = Math.max(1, Math.min(MAX_VOICE_SECONDS, Math.round(seconds)));
  return `[[voice:${mediaId}:${safeSecs}]]`;
}

export interface ParsedVoiceNote {
  mediaId: string;
  seconds: number;
}

const VOICE_TOKEN_RE = /^\[\[voice:([a-zA-Z0-9_-]{8,64}):(\d{1,3})\]\]$/;

export function parseVoiceContent(content: string): ParsedVoiceNote | null {
  const match = VOICE_TOKEN_RE.exec(content.trim());
  if (!match) return null;
  const seconds = Math.max(1, Math.min(MAX_VOICE_SECONDS, Number(match[2]) || 1));
  return { mediaId: match[1], seconds };
}

export function encodeImageContent(mediaId: string): string {
  return `[[image:${mediaId}]]`;
}

export interface ParsedChatImage {
  mediaId: string;
}

const IMAGE_TOKEN_RE = /^\[\[image:([a-zA-Z0-9_-]{8,64})\]\]$/;

export function parseImageContent(content: string): ParsedChatImage | null {
  const match = IMAGE_TOKEN_RE.exec(content.trim());
  if (!match) return null;
  return { mediaId: match[1] };
}

export function isReservedMediaToken(content: string): boolean {
  const trimmed = content.trim();
  return /^\[\[(?:voice|image):/i.test(trimmed);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatMessagePreview(content: string): string {
  const voice = parseVoiceContent(content);
  if (voice) return `Voice note (${formatDuration(voice.seconds)})`;
  if (parseImageContent(content)) return 'Photo';
  return content.replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function formatReplyPreview(
  content: string,
  isDeleted?: boolean
): { text: string; isVoice: boolean; isImage: boolean; isDeleted: boolean } {
  if (isDeleted) {
    return { text: 'Message deleted', isVoice: false, isImage: false, isDeleted: true };
  }
  const voice = parseVoiceContent(content);
  if (voice) {
    return {
      text: `Voice note (${formatDuration(voice.seconds)})`,
      isVoice: true,
      isImage: false,
      isDeleted: false,
    };
  }
  if (parseImageContent(content)) {
    return {
      text: 'Photo',
      isVoice: false,
      isImage: true,
      isDeleted: false,
    };
  }
  const clean = content.replace(/\s+/g, ' ').trim();
  const truncated = clean.length > 96 ? `${clean.slice(0, 96).trimEnd()}…` : clean;
  return { text: truncated || 'Message', isVoice: false, isImage: false, isDeleted: false };
}

export function makeDmSlug(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `dm:${first}:${second}`;
}

export function makeSlugPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export interface NormalizedReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export function normalizeReactions(
  raw: unknown,
  currentUserId: string
): NormalizedReaction[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const record = raw as Record<string, unknown>;
  const result: NormalizedReaction[] = [];
  for (const [emoji, value] of Object.entries(record)) {
    if (!ALLOWED_REACTION_SET.has(emoji) || !Array.isArray(value)) continue;
    const users = value.filter((id): id is string => typeof id === 'string');
    if (users.length === 0) continue;
    result.push({
      emoji,
      count: users.length,
      reactedByMe: users.includes(currentUserId),
    });
  }
  return result;
}

export function formatChatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    const hrs = date.getHours();
    const ampm = hrs >= 12 ? 'PM' : 'AM';
    const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
    return `${h12}:${String(date.getMinutes()).padStart(2, '0')} ${ampm}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return date.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' });
}
