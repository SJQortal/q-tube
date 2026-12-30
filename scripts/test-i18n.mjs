// The texts in the language of the person (src/qt/lib/i18n.ts) and the files with the translations.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-i18n.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { firstName, shownEpisodeCode, shownTitle } from '../src/qt/lib/episodeCode.ts';
import { bytes, compact, countdown, num, qort, timeAgo } from '../src/qt/lib/format.ts';
import { genrePhrase, shownGenre } from '../src/qt/lib/genres.ts';
import { listed, locale, msg, partsOf, phrase, setTexts, t, tc, tn, tp, tr } from '../src/qt/lib/i18n.ts';
import { LANGUAGES, matchLanguage } from '../src/qt/lib/languages.ts';
import { foundIn, searchMusic } from '../src/qt/lib/music/library.ts';
import { check, collect, languages } from './texts.mjs';

afterEach(() => setTexts('en'));

test('in English a text is itself', () => {
  assert.equal(t('Save'), 'Save');
  assert.equal(t('Hide {name}?', { name: 'Publisher' }), 'Hide Publisher?');
  assert.equal(tn(1, '{n} video', '{n} videos'), '1 video');
  assert.equal(tn(1200, '{n} video', '{n} videos'), '1,200 videos');
  assert.equal(tn(2, '{n} song by {who}', '{n} songs by {who}', { who: 'Somebody' }), '2 songs by Somebody');
  assert.equal(tc('verb', 'Rev'), 'Rev');
  assert.equal(tr(msg('Save')), 'Save');
});

test('in another language: its text, its plurals, its numbers, and English for what it lacks', () => {
  setTexts('ru', {
    Save: 'Сохранить',
    '{n} videos': { one: '{n} видео-один', few: '{n} видео-два', many: '{n} видео-пять', other: '{n} видео' },
    'Like ## noun': 'Лайк',
    Like: 'Нравится',
    'Hide {name}?': 'Скрыть {name}?',
    Empty: '',
  });
  assert.equal(locale(), 'ru');
  assert.equal(t('Save'), 'Сохранить');
  assert.equal(tr('Save'), 'Сохранить');
  assert.deepEqual([1, 2, 5, 21, 11].map((n) => tn(n, '{n} video', '{n} videos')), ['1 видео-один', '2 видео-два', '5 видео-пять', '21 видео-один', '11 видео-пять']);
  assert.equal(tc('noun', 'Like'), 'Лайк');
  assert.equal(tc('verb', 'Like'), 'Нравится');
  assert.equal(t('Hide {name}?', { name: '{x} & Co' }), 'Скрыть {x} & Co?');
  assert.equal(t('Not there {n}', { n: 3 }), 'Not there 3');
  assert.equal(t('Empty'), 'Empty');
  assert.equal(tn(3, '{n} show', '{n} shows'), '3 shows');
  // One with a meaning: its own text, else the one without it, else English without what it means.
  assert.equal(tn(3, '{n} video', '{n} videos ## films'), '3 видео-два');
  assert.equal(tn(3, '{n} show', '{n} shows ## podcasts'), '3 shows');
  setTexts('ru', { '{n} videos': { other: '{n} a' }, '{n} videos ## films': { other: '{n} b' } });
  assert.deepEqual([tn(5, '{n} video', '{n} videos'), tn(5, '{n} video', '{n} videos ## films')], ['5 a', '5 b']);
  assert.equal(num(1234567).replace(/\s/g, ' '), '1 234 567');
});

test('a name in the texts that every object has is not a translation', () => {
  setTexts('de', {});
  assert.equal(t('constructor'), 'constructor');
  assert.equal(tr('toString'), 'toString');
  assert.equal(t('{constructor}', { x: 1 }), '{constructor}');
});

test("Hub's language: from the address, remembered in a frame, and never what Core says without one", () => {
  const head = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))[1];
  const store = () => {
    const kept = new Map();
    return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
  };
  const visitor = () => ({ localStorage: store(), sessionStorage: store() });
  /** What the page finds out as it opens. Core writes "en" when the address names no language. */
  const opens = (search, framed, stores) => {
    const root = { style: {}, classList: { add() {} }, setAttribute() {} };
    const window = { _qdnBase: '/render/APP/Q-Tube', _qdnLang: new URLSearchParams(search).get('lang') ?? 'en', _qdnTheme: 'dark' };
    window.parent = framed ? {} : window;
    const document = { documentElement: root, head: { insertBefore() {} }, createElement: () => ({}), addEventListener() {} };
    runInNewContext(head, { window, document, location: { pathname: '/render/APP/Q-Tube/', search, hash: '' }, history: { replaceState() {} }, URLSearchParams, ...stores });
    return window._qtHostLang;
  };
  const hub = visitor();
  assert.equal(opens('?theme=dark&lang=de', true, hub), 'de');
  assert.equal(opens('', true, hub), 'de');
  const browser = visitor();
  assert.equal(opens('', false, browser), null);
  assert.equal(opens('?lang=de', false, browser), 'de');
  assert.equal(opens('', false, browser), 'de');
  assert.equal(opens('', false, { ...browser, sessionStorage: store() }), null);
  // A browser that keeps nothing.
  const none = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
  assert.equal(opens('?lang=de', true, { localStorage: none, sessionStorage: none }), 'de');
});

test('dates and sizes follow the language', () => {
  assert.equal(timeAgo(Date.now() - 3 * 86400_000), '3 days ago');
  assert.equal(bytes(1536), '1.5 KB');
  setTexts('de', { '{n} min': '{n} Min.' });
  assert.equal(timeAgo(Date.now() - 3 * 86400_000), 'vor 3 Tagen');
  assert.equal(bytes(1.5 * 1048576).replace(/\s/, ' '), '1,5 MB');
  assert.equal(qort(1234.5), '1.234,50 QORT');
  assert.equal(countdown(new Date(Date.now() + 5 * 60_000).toISOString()), '5 Min.');
  assert.match(compact(2_500_000), /^2,5\sMio\.$/);
  assert.equal(listed(['a', 'b', 'c']), 'a, b und c');
});

test('a text with parts of its own is taken apart', () => {
  assert.deepEqual(partsOf('By <a>{name}</a>, <b>two <i>in</i></b> <br/>3 < 4'), [
    'By ',
    { tag: 'a', parts: ['{name}'] },
    ', ',
    { tag: 'b', parts: ['two ', { tag: 'i', parts: ['in'] }] },
    ' ',
    { tag: 'br', parts: [] },
    '3 < 4',
  ]);
});

test('Hub’s language, however it is written', () => {
  assert.equal(matchLanguage('de-AT'), 'de');
  assert.equal(matchLanguage('pt_BR'), 'pt');
  assert.equal(matchLanguage(' ZH '), 'zh');
  for (const l of ['pl', '', null, undefined, 'constructor', 'english', '../de', 'de/../x']) assert.equal(matchLanguage(l), null, String(l));
});

const { texts, wrong } = collect();
test('every text is written so that it can be translated', () => assert.deepEqual(wrong, []));
test('there is a file for every language', () => assert.deepEqual(languages(), Object.keys(LANGUAGES).filter((l) => l !== 'en').sort()));
for (const l of languages()) test(`${LANGUAGES[l] ?? l}: every text, with its names, numbers and plurals`, () => assert.deepEqual(check(l, texts), []));

// An error is kept quiet when its words say that the person said no in Hub's dialog, and a download
// is tried again when they say that the connection broke (store.ts, saves.ts). Hub's own words are
// meant: a translation of ours must not look like them where the English does not.
test('no translation reads like a refusal or a broken connection', () => {
  const read = (file) => readFileSync(new URL(`../src/qt/${file}`, import.meta.url), 'utf8');
  const pattern = (file, name) => {
    const line = read(`lib/${file}`).split('\n').find((l) => l.startsWith(`const ${name} = /`));
    assert.ok(line?.endsWith('/i;'), `${name} in ${file}`);
    return new RegExp(line.slice(line.indexOf('/') + 1, -3), 'i');
  };
  const errors = [pattern('store.ts', 'DECLINE'), pattern('saves.ts', 'BROKE')];
  const wrong = [];
  for (const lang of languages())
    for (const [key, v] of Object.entries(JSON.parse(read(`locales/${lang}.json`))))
      for (const text of typeof v === 'string' ? [v] : Object.values(v))
        for (const e of errors) if (/[.!?]$/.test(key.split(' ## ')[0]) && e.test(text) && !e.test(key)) wrong.push(`${lang}: ${key} -> ${text}`);
  assert.deepEqual(wrong, []);
});

// A label is another one in every language: an element is found by its class, its role or a data attribute.
test('no style and no script looks for an element by a text on screen', () => {
  const app = new URL('../src/qt/', import.meta.url);
  const wrong = readdirSync(app, { recursive: true })
    .filter((f) => /\.(css|tsx?)$/.test(f))
    .flatMap((f) => (readFileSync(new URL(f, app), 'utf8').match(/\[(aria-(label|description|valuetext)|title|alt|placeholder|data-tip)[~|^$*]?=\s*['"][^\]\n]*\]/g) ?? []).map((x) => `${f}: ${x}`));
  assert.deepEqual(wrong, []);
});

test('a genre of music is found by its name on screen and by its English one', () => {
  const song = { key: 'k', name: 'Publisher', identifier: 'x', title: 'One', artist: 'Somebody', album: '', genres: ['folk'], created: 1 };
  const lib = { songs: [song], tracks: [], albums: [], artists: [] };
  const found = (q) => searchMusic(lib, q).songs.length;
  assert.deepEqual([found('folk'), found('volksmusik')], [1, 0]);
  setTexts('de', { 'Folk & Songwriters': 'Volksmusik' });
  assert.deepEqual([found('folk'), found('volksmusik')], [1, 1]);
});

test('what an episode is found by is read again in a new language', () => {
  const texts = () => ['One', t('Health')];
  const list = [{}];
  const found = (q) => foundIn(list, q, texts).length;
  assert.deepEqual([found('health'), found('gesundheit')], [1, 0]);
  setTexts('de', { Health: 'Gesundheit' });
  assert.deepEqual([found('health'), found('gesundheit')], [0, 1]);
});

test('an episode’s code in other words', () => {
  assert.deepEqual([shownEpisodeCode(1, 2), shownEpisodeCode(undefined, 2), shownEpisodeCode(undefined, 3, 'part'), shownEpisodeCode(1), shownTitle('Untitled')], ['S01E02', 'E02', 'Part 3', '', 'Untitled']);
  setTexts('de', { 'Part {n}': 'Teil {n}', Untitled: 'Ohne Titel' });
  assert.deepEqual([shownEpisodeCode(1, 2), shownEpisodeCode(undefined, 3, 'part'), shownTitle('Untitled'), shownTitle('Other')], ['S01E02', 'Teil 3', 'Ohne Titel', 'Other']);
});

test('an episode is not called by a piece of its id', () => {
  const id = 'qtube_vid_some-show-season-01-episode-01_a1B2c3_metadata';
  assert.equal(firstName(id, undefined, 'episode-01_a1B2c3_metadata'), '');
  assert.equal(firstName(id, '', 'episode-01_a1B2c3_metadata', 'Some Show Season 01 Episode 01'), 'Some Show Season 01 Episode 01');
  assert.deepEqual([firstName(id, ' The End '), firstName(id, 'episode-01'), firstName(undefined, 'a_b')], ['The End', 'episode-01', 'a_b']);
});

test('a constant’s text with a meaning, and sizes in the units of the language', () => {
  assert.equal(tr(msg('TV Series ## one series')), 'TV Series');
  assert.equal(bytes(3.4 * 1048576), '3.4 MB');
  setTexts('fr', { 'TV Series': 'Séries TV', 'TV Series ## one series': 'Série TV', Like: 'J’aime' });
  assert.deepEqual([tr('TV Series'), tr('TV Series ## one series'), tr('Like ## verb'), tr('Other ## x')], ['Séries TV', 'Série TV', 'J’aime', 'Other']);
  assert.equal(bytes(3.4 * 1048576).replace(/\s/, ' '), '3,4 Mo');
});

test('a text that is kept is shown in the language of then, with what is filled in', () => {
  const kept = JSON.stringify([phrase('More from {name}', { name: 'Save' }), phrase('Other shows: {topic} ## podcasts', { topic: genrePhrase('House') }), [phrase('Save'), '“Save”'], 'Save', phrase('{n} of {all}', { n: 3, all: '4' })]);
  const shown = () => JSON.parse(kept).map(tp);
  assert.deepEqual(shown(), ['More from Save', 'Other shows: House', 'Save · “Save”', 'Save', '3 of 4']);
  setTexts('de', { Save: 'Speichern', 'More from {name}': 'Mehr von {name}', 'Other shows: {topic} ## podcasts': 'Andere Podcasts: {topic}', House: 'Haus', 'House ## music genre': 'House-Musik', '{n} of {all}': '{n} von {all}' });
  assert.deepEqual(shown(), ['Mehr von Save', 'Andere Podcasts: House-Musik', 'Speichern · “Save”', 'Save', '3 von 4']);
  assert.equal(shownGenre('House'), 'House-Musik');
  setTexts('ar', { 'More from {name}': 'المزيد من {name}' });
  assert.equal(shown()[0], t('More from {name}', { name: 'Save' }));
});

test('Arabic: a text that begins with a name is still Arabic, and names stand apart in it', () => {
  setTexts('ar', { Save: 'حفظ', '{name} liked it': '{name} أعجبه', '<b>{name}</b> is new': '<b>{name}</b> جديد', '{n} songs': { one: 'أغنية', other: '{n} أغنية' } });
  assert.equal(t('Save'), 'حفظ');
  assert.equal(t('{name} liked it', { name: 'Publisher' }), '\u200F\u2068Publisher\u2069 أعجبه');
  assert.equal(t('<b>{name}</b> is new'), '\u200F<b>{name}</b> جديد');
  assert.equal(tn(1, '{n} song', '{n} songs'), 'أغنية');
  assert.ok(tn(20, '{n} song', '{n} songs').startsWith('\u200F'));
  assert.equal(t('Not translated'), 'Not translated');
  setTexts('en');
  assert.equal(t('{name} liked it', { name: 'Publisher' }), 'Publisher liked it');
});
