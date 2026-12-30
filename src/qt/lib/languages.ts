// The languages that Q-Tube has: Hub's twelve. Pure, so it can be tested on its own.

/** By their own names, as Hub lists them. */
export const LANGUAGES = {
  en: 'English',
  ar: 'العربية',
  de: 'Deutsch',
  es: 'Español',
  et: 'Eesti',
  fi: 'Suomi',
  fr: 'Français',
  it: 'Italiano',
  ja: '日本語',
  pt: 'Português',
  ru: 'Русский',
  zh: '中文',
} as const;
export type Language = keyof typeof LANGUAGES;

/** "de-AT", "pt_BR", "ZH": the language of these that it is, null for any other. */
export function matchLanguage(tag: string | null | undefined): Language | null {
  const base = /^[a-z]{2,3}(?=$|[-_])/i.exec(tag?.trim() ?? '')?.[0].toLowerCase();
  return base && Object.prototype.hasOwnProperty.call(LANGUAGES, base) ? (base as Language) : null;
}
