// Which language Q-Tube is in: the one chosen in Settings, else Hub's (it is in the page's address,
// index.html remembers it, and Hub says when it changes), else the browser's. The texts of a
// language are loaded when it is needed (src/qt/locales); English is in the code itself.
import { create } from 'zustand';
import { setTexts, type Texts } from './i18n.ts';
import { matchLanguage, type Language } from './languages.ts';

const files = import.meta.glob<{ default: Texts }>('../locales/*.json');

/** So long the first page waits for its texts, then it starts in English and changes when they are there. */
const PATIENCE = 4000;
const REMEMBERED = 'qt.hubLang';

const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** The language on screen. Whoever shows texts that were made before it changed has it as a key (App.tsx). */
export const useLanguage = create<{ language: Language }>(() => ({ language: 'en' }));

/** What Settings says: '' is as in Hub. */
let chosen = '';
let wanted: Language = 'en';

export function hostLanguage(): Language {
  const core = (window as unknown as { _qdnLang?: string })._qdnLang;
  for (const l of [stored(REMEMBERED), core, ...(navigator.languages ?? [navigator.language])]) {
    const found = matchLanguage(l);
    if (found) return found;
  }
  return 'en';
}

/** True while something is open that another language would take away, as the page is made again. */
let busy: () => boolean = () => false;
export const waitWhile = (test: () => boolean): void => void (busy = test);

/** `asked`: chosen here just now, so only what is being published holds it up, and not a text in a box. */
let asked = false;
const typing = () => [...document.querySelectorAll('textarea')].some((el) => el.value.trim() !== '');

async function show(language: Language): Promise<void> {
  wanted = language;
  let texts: Texts = {};
  if (language !== 'en') {
    try {
      texts = (await files[`../locales/${language}.json`]()).default;
    } catch {
      return; // the file did not come: what is on screen stays
    }
  }
  while (wanted === language && (busy() || (!asked && typing()))) await new Promise((r) => setTimeout(r, 500));
  // Another one was asked for meanwhile.
  if (wanted !== language) return;
  setTexts(language, texts);
  document.documentElement.lang = language;
  useLanguage.setState({ language });
}

/** Before the first paint: `setting` is what Settings has. */
export function startLanguage(setting: string): Promise<void> {
  chosen = setting;
  return Promise.race([show(matchLanguage(chosen) ?? hostLanguage()), new Promise<void>((r) => setTimeout(r, PATIENCE))]);
}

/** Settings changed it: '' is as in Hub. */
export function chooseLanguage(setting: string): void {
  chosen = setting;
  asked = true;
  void show(matchLanguage(chosen) ?? hostLanguage());
}

/** Hub's language changed (LANGUAGE_CHANGED). */
export function setHostLanguage(language: string): void {
  (window as unknown as { _qdnLang?: string })._qdnLang = language;
  try {
    localStorage.setItem(REMEMBERED, language);
  } catch {
    // Not kept then.
  }
  asked = false;
  if (!matchLanguage(chosen)) void show(hostLanguage());
}
