// Client-safe constants for the Gemini Live Translate EAP model.
// This module must not import `agora-agents` (server-only). The invite route
// checks TRANSLATE_MODEL against `GeminiLiveModels.Live4Translate` from the SDK,
// and `pnpm run verify:api` asserts that the two stay in sync.

export const TRANSLATE_MODEL = 'gemini-4-live-translate' as const;

export type TranslateModel = typeof TRANSLATE_MODEL;

// Vendor allow-list for `translate_to`. Codes outside this list
// (for example es-ES, en-US, ja-JP, de-DE, ko-KR, es-MX, spa) close the
// session mid-stream with an opaque 1007, so the route rejects them up front.
export const TRANSLATE_TO_CODES = [
  'es',
  'fr',
  'ja',
  'pt',
  'zh',
  'ko',
  'hi',
  'ar',
  'de',
  'pt-BR',
  'pt-PT',
  'zh-CN',
  'zh-Hans',
  'cmn',
] as const;

export type TranslateToCode = (typeof TRANSLATE_TO_CODES)[number];

export const DEFAULT_TRANSLATE_TO: TranslateToCode = 'es';

export const TRANSLATE_TO_LABELS: Record<TranslateToCode, string> = {
  es: 'Spanish',
  fr: 'French',
  ja: 'Japanese',
  pt: 'Portuguese',
  zh: 'Chinese',
  ko: 'Korean',
  hi: 'Hindi',
  ar: 'Arabic',
  de: 'German',
  'pt-BR': 'Portuguese (Brazil)',
  'pt-PT': 'Portuguese (Portugal)',
  'zh-CN': 'Chinese (China)',
  'zh-Hans': 'Chinese (Simplified)',
  cmn: 'Mandarin Chinese',
};

export function isTranslateToCode(value: unknown): value is TranslateToCode {
  return typeof value === 'string' && (TRANSLATE_TO_CODES as readonly string[]).includes(value);
}
