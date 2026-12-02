'use client';

import {
  TRANSLATE_TO_CODES,
  TRANSLATE_TO_LABELS,
  type TranslateToCode,
} from '@/lib/gemini-translate';

export function TranslateOptions({
  translateTo,
  onTranslateToChange,
  echoTargetLanguage,
  onEchoTargetLanguageChange,
  disabled = false,
}: {
  translateTo: TranslateToCode;
  onTranslateToChange: (code: TranslateToCode) => void;
  echoTargetLanguage: boolean;
  onEchoTargetLanguageChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return <div className="mt-6 w-full space-y-4 text-left">
    <div>
      <label htmlFor="translate-to" className="text-sm font-medium text-white">Translate to</label>
      <select id="translate-to" value={translateTo} disabled={disabled}
        onChange={event => onTranslateToChange(event.target.value as TranslateToCode)}
        className="mt-2 w-full rounded-lg border border-[#444] bg-[#101010] px-3 py-2 text-sm text-white disabled:opacity-60">
        {TRANSLATE_TO_CODES.map(code =>
          <option key={code} value={code}>{TRANSLATE_TO_LABELS[code]} ({code})</option>)}
      </select>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Sent as <code>translate_to</code>. Speak in any language; the agent speaks the translation.
      </p>
    </div>
    <label className="flex items-center gap-2 text-sm text-white">
      <input type="checkbox" checked={echoTargetLanguage} disabled={disabled}
        onChange={event => onEchoTargetLanguageChange(event.target.checked)}
        className="h-4 w-4 accent-primary" />
      Echo speech already in the target language
    </label>
  </div>;
}
