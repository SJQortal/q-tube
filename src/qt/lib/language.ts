// Which language Q-Tube is in: the one chosen in Settings, else Hub's (it is in the page's address,
// index.html remembers it, and Hub says when it changes), else the browser's. The texts of a
// language are loaded when it is needed (src/qt/locales); English is in the code itself.
import { flushSync } from 'react-dom';
import { create } from 'zustand';
import { setTexts, t, type Texts } from './i18n.ts';
import { matchLanguage, type Language } from './languages.ts';
import { loadAgain } from './loadAgain.ts';
import { makeAnew } from './router';
import { useUi } from './store';

const files = import.meta.glob<{ default: Texts }>('../locales/*.json');

/** So long the first page waits for its texts, then it starts in English and changes when they are there. */
const PATIENCE = 4000;
/** So long after a file that did not come it is asked for once more, each time. */
const AGAIN_AFTER = [1500, 15_000, 60_000];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The language on screen. Whoever shows texts that were made before it changed has it as a key (App.tsx). */
export const useLanguage = create<{ language: Language }>(() => ({ language: 'en' }));
/** For a memo() that is not made anew in another language: it draws itself again. */
export const useWords = (): void => void useLanguage();

/** What Settings says: '' is as in Hub. */
let chosen = '';
/** Counts the languages asked for: only the newest one shows. */
let run = 0;

/** What index.html found out: Hub's language, as far as there is one. */
const host = window as unknown as { _qtHostLang?: string | null };

export function hostLanguage(): Language {
  for (const l of [host._qtHostLang, ...(navigator.languages ?? [navigator.language])]) {
    const found = matchLanguage(l);
    if (found) return found;
  }
  return 'en';
}

/** True while something is open that another language would take away, as the page is made again. */
let busy: () => boolean = () => false;
export const waitWhile = (test: () => boolean): void => void (busy = test);

const typing = () => [...document.querySelectorAll('textarea')].some((el) => el.value.trim() !== '');

/** `asked`: chosen here just now, so only what is being published holds it up, and not a text in a box. */
async function show(language: Language, asked = false): Promise<void> {
  const mine = ++run;
  let texts: Texts = {};
  if (language !== 'en') {
    const load = files[`../locales/${language}.json`];
    const file = () => load().catch((e: unknown) => loadAgain<{ default: Texts }>(e)).then((m) => m.default, () => null);
    let got = await file();
    // It did not come: what is on screen stays meanwhile.
    for (let n = 0; !got && n < AGAIN_AFTER.length && mine === run; n++) {
      await sleep(AGAIN_AFTER[n]);
      if (mine === run) got = await file();
      if (!got && asked && !n && mine === run) sayMissing();
    }
    if (!got) return;
    texts = got;
  }
  while (mine === run && (busy() || (!asked && typing()))) await sleep(500);
  // Another one was asked for meanwhile, or it is the one on screen.
  if (mine !== run || language === useLanguage.getState().language) return;
  setTexts(language, texts);
  document.documentElement.lang = language;
  makeAnew(() => flushSync(() => useLanguage.setState({ language })));
}

/** Settings shows the language as chosen already, and choosing it again would change nothing there. */
const sayMissing = () =>
  useUi.getState().push({ kind: 'error', title: t('This language did not load'), message: t('Your node may be busy or offline.'), action: { label: t('Try again'), onClick: () => chooseLanguage(chosen) } });

/** Before the first paint: `setting` is what Settings has. */
export function startLanguage(setting: string): Promise<void> {
  chosen = setting;
  return Promise.race([show(matchLanguage(chosen) ?? hostLanguage()), new Promise<void>((r) => setTimeout(r, PATIENCE))]);
}

/** Settings changed it: '' is as in Hub. */
export function chooseLanguage(setting: string): void {
  chosen = setting;
  void show(matchLanguage(chosen) ?? hostLanguage(), true);
}

/** Hub's language changed (LANGUAGE_CHANGED). */
export function setHostLanguage(language: string): void {
  host._qtHostLang = language;
  try {
    localStorage.setItem('qt.hubLang', language);
  } catch {
    // Not kept then.
  }
  if (!matchLanguage(chosen)) void show(hostLanguage());
}
