export const TTS_SETTING_KEY = 'tts_settings';

export const TTS_VOICES = [
  { id: 'Kore', label: 'Kore', tone: 'Warm, clear & composed (recommended)' },
  { id: 'Puck', label: 'Puck', tone: 'Bright, upbeat & engaging' },
  { id: 'Charon', label: 'Charon', tone: 'Deep, calm & authoritative' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Strong, steady & confident' },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Light, crisp & conversational' },
] as const;

export const TTS_MODELS = [
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS (Fast & natural)' },
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS (Expressive studio)' },
] as const;

export const TTS_STYLE_PRESETS = [
  {
    id: 'tutor',
    label: 'Warm University Tutor',
    style: 'Warm, calm, clear university tutor reading naturally at a comfortable study pace',
  },
  {
    id: 'explainer',
    label: 'Energetic Explainer',
    style: 'Bright, encouraging lecturer explaining key concepts clearly with natural emphasis',
  },
  {
    id: 'narrator',
    label: 'Steady Textbook Narrator',
    style: 'Composed, articulate audiobook narrator reading accurately with clean pauses between ideas',
  },
  {
    id: 'revision',
    label: 'Exam Revision Coach',
    style: 'Focused, reassuring study coach highlighting important terms and exam takeaways clearly',
  },
] as const;

export type TtsVoice = (typeof TTS_VOICES)[number]['id'];
export type TtsModel = (typeof TTS_MODELS)[number]['id'];

export interface TtsSettings {
  voice: TtsVoice;
  model: TtsModel;
  style: string;
}

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  voice: 'Kore',
  model: 'gemini-3.8-flash-lite-tts',
  style: TTS_STYLE_PRESETS[0].style,
};

const VALID_VOICES = new Set<string>(TTS_VOICES.map((v) => v.id));
const VALID_MODELS = new Set<string>(TTS_MODELS.map((m) => m.id));

export function sanitizeTtsSettings(raw: unknown): TtsSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_TTS_SETTINGS };
  }
  const rec = raw as Record<string, unknown>;
  const voice =
    typeof rec.voice === 'string' && VALID_VOICES.has(rec.voice)
      ? (rec.voice as TtsVoice)
      : DEFAULT_TTS_SETTINGS.voice;
  const model =
    typeof rec.model === 'string' && VALID_MODELS.has(rec.model)
      ? (rec.model as TtsModel)
      : DEFAULT_TTS_SETTINGS.model;
  const style =
    typeof rec.style === 'string'
      ? rec.style.trim().slice(0, 240)
      : DEFAULT_TTS_SETTINGS.style;
  return {
    voice,
    model,
    style: style || DEFAULT_TTS_SETTINGS.style,
  };
}
