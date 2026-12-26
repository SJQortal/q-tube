// What kind of music a video in the category Music has. Its owner may have picked it (videoGenres.ts).
// Most did not, so it is read from what its publisher wrote, from the artist (whose songs have genres)
// and from the channel's other videos. One that says nothing has none, rather than a guess. Pure, so it
// can be tested on its own.
import type { Filed } from '../genres.ts';
import { MUSIC_GENRES, readMusicGenres, type MusicGenre } from './genres.ts';
import { artistKey, folded } from './text.ts';
import { musicFiled } from './videoGenres.ts';
import { artistOfTitle } from './videoTitle.ts';

/** What is read of a video (MusicVideo). */
interface Read {
  v: { name: string; title: string } & Filed;
  about: string;
}

/** What a name of a genre has to stand next to: a title can be "Rock Me Baby" and no rock at all. */
const BESIDE =
  '(?:mix|mixes|mixtape|megamix|set|sets|session|sessions|radio|songs?|music|cover|covers|version|remix|edit|anthems?|bangers?|classics?|hits|playlist|party|rave|beats?|ballads?|band|bands|concert|festival|live|orchestra|instrumental|guitar|piano|solo|sounds?|vibes|tunes?|tracks?|dj|official|sesh|show|jam|jams|legends?|opera|night|club|flute)';
/** Names that hardly any title has for another reason. */
const SURE =
  /\b(techno|trance|psy ?trance|dub ?step|drum (?:&|n|and) bass|dnb|edm|synth ?wave|(?:deep|tech|afro|progressive|melodic|acid|organic|jackin|tropical|vocal|funky|soulful|chicago|minimal|classic|disco|latin|electro) ?(?:tech)? house|hip hop|rap|boom bap|lo ?fi|chill ?hop|chill ?out|down ?tempo|ambient|reggaeton|reggae|dancehall|heavy metal|(?:death|black|power|thrash|doom|folk|nu|symphonic|progressive|gothic|speed) metal|metal ?core|death ?core|math ?core|hard ?core punk|punk rock|pop punk|post punk|hard ?rock|(?:blues|classic|indie|folk|alternative|psychedelic|progressive|punk|soft|post|acoustic|country|christian|southern) rock|rock (?:n|and|&) roll|blue ?grass|blues|jazz|bossa nova|r ?(?:&|n|and) ?b|gospel|k ?pop|j ?pop|synth ?pop|indie pop|folk song|singer songwriter|kirtan|mantras?|healing frequenc(?:y|ies)|meditation|\d{3} ?hz|solfeggio|flamenco|salsa|samba|bachata|cumbia|tango|symphon(?:y|ies)|concerto|sonata|nocturne|philharmonic|baroque|classical|opera|sound ?track|ost|film score|celtic)\b/g;

/** Composers whose name in a title says it is classical. */
const COMPOSERS =
  /\b(beethoven|mozart|chopin|vivaldi|tchaikovsky|rachmaninoff|rachmaninov|debussy|schubert|paganini|handel|liszt|brahms|puccini|verdi|dvorak|mahler|j ?s bach|bach|haydn|shostakovich|prokofiev|ravel|satie|grieg|pachelbel)\b/;

/** What these say, where the published genres have no word for it (or it is in another language). */
const ALSO: readonly (readonly [RegExp, MusicGenre])[] = [
  [
    /\b(symphon(y|ies)|concerto|sonata|nocturne|philharmonic|baroque)\b/,
    'classical',
  ],
  [/\b(\d{3} ?hz|healing frequenc(y|ies))\b/, 'meditation'],
  [/\b(math ?core|death ?core|metal ?core)\b/, 'metal'],
  [/\bchill ?(hop|out)\b/, 'ambient'],
  [/\b(extended (mix|remix|version)|dj (set|mix)|club mix)\b/, 'electronic'],
  [/\b(koled\w*|christmas carols?|hymns?|psalms?)\b/, 'christian'],
  [/\b(goralsk\w*|ludow\w*|volksmusik|polka|shant(y|ies)|ballads?)\b/, 'folk'],
  [/\bdisco polo\b/, 'funk'],
  [/(^| )(рок|рок музыка|рок группа|рок музыкант)( |$)/, 'rock'],
  [/(^| )(рэп|хип хоп)( |$)/, 'hiphop'],
  [/(^| )(джаз)( |$)/, 'jazz'],
];
/** Of those, what is said in passing often enough ("this ballad"): only in a title or a tag. */
const IN_TITLES = /\b(ballads?|hymns?|psalms?|extended (mix|remix|version))\b/;

/** Small letters without accents and signs, "&" kept: how the published genres are read too. */
const plain = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/&[a-z]+;|<[^>]*>/g, ' ')
    .replace(/[^\p{L}\p{N}&#]+/gu, ' ')
    .trim();

/** Counts for `out` what `text` says when it is read as a genre. */
function add(out: Map<MusicGenre, number>, text: string, n: number): void {
  const found = new Set(readMusicGenres(text));
  found.delete('other');
  for (const g of found) out.set(g, (out.get(g) ?? 0) + n);
}

const TAG_STARTS =
  /^(rock|metal|blues|folk|jazz|pop|punk|country|techno|trance|reggae|soul|funk|disco|ambient|indie)(?=music|song|ballad|band|anthem|mix|set|dj|life|vibes|guitar|roll)/;
const NEXT_TO = new RegExp(
  `(?:\\p{L}+ )?\\p{L}+(?: \\d+)? (?=${BESIDE}\\b)`,
  'gu'
);

/** The genres a text names as such, `n` for each time. */
function named(out: Map<MusicGenre, number>, text: string, n: number): void {
  // A tag is a genre wherever the word stands in it: "#BluesRockQueen", "#rockballad".
  for (const m of text.normalize('NFKC').matchAll(/#(\p{L}[\p{L}\p{N}]*)/gu))
    add(
      out,
      m[1]
        .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
        .toLowerCase()
        .replace(TAG_STARTS, '$1 '),
      n
    );
  const words = plain(text.replace(/#[\p{L}\p{N}]+/gu, ' ')).replace(/#/g, ' ');
  const bare = folded(text);
  for (const [also, genre] of ALSO)
    if (also.test(bare) && (n > 1 || !IN_TITLES.test(also.exec(bare)![0])))
      out.set(genre, (out.get(genre) ?? 0) + n);
  for (const m of words.matchAll(SURE)) add(out, m[0], n);
  for (const m of words.matchAll(NEXT_TO)) add(out, m[0], n);
}

/** A part of a title that is nothing but genres: "[Hard Rock]", "| Jazz |", "Metal / Mathcore". */
function partsThatAre(out: Map<MusicGenre, number>, text: string): void {
  const parts = text.split(/[|｜/()[\]{}•·,\n]+/);
  for (const part of parts) {
    const t = plain(part);
    // ("Western" and "Worldwide" are said of other things.)
    if (!t || t.length > 40 || /\b(western|world ?wide)\b/.test(t)) continue;
    const others = t
      .split(' ')
      .filter((w) => !/^(music|hard|classic|&|and|n|\d{4})$/.test(w))
      .filter((w) => !readMusicGenres(w).length);
    if (!others.length) add(out, t, 2);
  }
}

/**
 * Artists many know, and what they play: what their videos say least often. By their artistKey, for
 * those whose songs are in none of the lists.
 */
const KNOWN: Partial<Record<MusicGenre, string>> = {
  pop: 'abba|adele|alan walker|ariana grande|bee gees|beyonce|billie eilish|bruno mars|britney spears|carpenters|celine dion|cher|coldplay|dua lipa|ed sheeran|elton john|george michael|imagine dragons|justin bieber|katy perry|kylie minogue|lady gaga|lewis capaldi|madonna|maroon 5|michael jackson|miley cyrus|onerepublic|phil collins|pink|rihanna|robbie williams|roxette|sam smith|shakira|sia|spice girls|take that|taylor swift|weeknd|wham',
  rock: 'ac dc|aerosmith|beatles|black keys|bob seger|bon jovi|boston|bruce springsteen|cheap trick|creedence clearwater revival|david bowie|deep purple|def leppard|dire straits|doors|eagles|electric light orchestra|fleetwood mac|foo fighters|foreigner|genesis|grateful dead|guns n roses|heart|jefferson airplane|jethro tull|jimi hendrix|journey|kansas|kinks|kiss|led zeppelin|lynyrd skynyrd|meat loaf|muse|neil young|pink floyd|police|queen|rolling stones|rush|santana|scorpions|steve miller band|sting|styx|supertramp|tom petty|toto|u2|van halen|who|whitesnake|yes|zz top|rammstein|royal blood|greta van fleet',
  metal:
    'amon amarth|anthrax|arch enemy|avenged sevenfold|behemoth|black sabbath|children of bodom|cannibal corpse|disturbed|dream theater|epica|five finger death punch|ghost|gojira|iron maiden|judas priest|korn|lamb of god|limp bizkit|lorna shore|manowar|mastodon|megadeth|meshuggah|metallica|motorhead|nightwish|opeth|ozzy osbourne|pantera|powerwolf|rage against the machine|rob zombie|sabaton|sepultura|skindred|slayer|slipknot|sleep token|spiritbox|system of a down|tool|trivium|volbeat|within temptation|frog leap studios|leo moracchioli',
  punk: 'bad religion|blink 182|clash|dead kennedys|green day|misfits|nofx|offspring|pennywise|ramones|rancid|rise against|sex pistols|sum 41',
  alternative:
    'alice in chains|arcade fire|arctic monkeys|beck|bjork|blur|cranberries|cure|depeche mode|gorillaz|interpol|joy division|killers|linkin park|marilyn manson|mazzy star|mgmt|mumford and sons|new order|nine inch nails|nirvana|oasis|pearl jam|pixies|placebo|portishead|radiohead|red hot chili peppers|rem|smashing pumpkins|smiths|soundgarden|stone temple pilots|strokes|tame impala|twenty one pilots|weezer|white stripes',
  electronic:
    'aphex twin|avicii|basshunter|calvin harris|chemical brothers|crystal method|daft punk|david guetta|deadmau5|dj snake|elderbrook|excision|fatboy slim|flume|gesaffelstein|infected mushroom|jean michel jarre|jean michel jarre official|justice|kavinsky|kraftwerk|kygo|lindsey stirling|major lazer|marshmello|martin garrix|moby|odesza|orbital|pendulum|porter robinson|prodigy|rufus du sol|skrillex|steve aoki|subtronics|swedish house mafia|tangerine dream|the midnight|tiesto|vangelis|zedd|zeds dead',
  house:
    'black coffee|ben bohmer|bob sinclar|carl cox|chris lake|chris luno|disclosure|duke dumont|eric prydz|fisher|frankie knuckles|fred again|hi lo|honey dijon|keinemusik|lane 8|larry heard|nora en pure|oliver heldens|peggy gou|purple disco machine|solomun|vintage culture',
  techno:
    'adam beyer|amelie lens|anyma|artbat|boris brejcha|charlotte de witte|enrico sangiuliano|jeff mills|klangkuenstler|nina kraviz|richie hawtin|sara landry|sven vath|tale of us|umek',
  trance:
    'above and beyond|above & beyond|above beyond|armin van buuren|astrix|atb|aly and fila|cosmic gate|ferry corsten|gareth emery|john ocallaghan|markus schulz|paul oakenfold|paul van dyk|vini vici',
  ambient:
    'biosphere|boards of canada|bonobo|brian eno|emancipator|enya|hammock|nujabes|stars of the lid|thievery corporation|tycho',
  hiphop:
    '2pac|50 cent|a tribe called quest|beastie boys|cypress hill|dr dre|drake|eminem|fugees|hopsin|ice cube|immortal technique|jay z|kanye west|kendrick lamar|lil wayne|mac miller|mf doom|nas|notorious b i g|nwa|outkast|post malone|public enemy|run dmc|snoop dogg|tom macdonald|travis scott|tupac|wu tang clan',
  rnb: 'al green|alicia keys|amy winehouse|aretha franklin|barry white|bill withers|erykah badu|etta james|leon bridges|lionel richie|marvin gaye|mary j blige|otis redding|percy sledge|ray charles|sade|sam cooke|stevie wonder|temptations|tina turner|usher|whitney houston',
  funk: 'boney m|chic|donna summer|earth wind and fire|george clinton|gloria gaynor|james brown|jamiroquai|kc and the sunshine band|kool and the gang|parliament|parliament funkadelic|funkadelic|prince|sly and the family stone|vulfpeck|village people',
  jazz: 'art blakey|benny goodman|bill evans|billie holiday|charles mingus|charlie parker|chet baker|dave brubeck|diana krall|dizzy gillespie|duke ellington|ella fitzgerald|frank sinatra|herbie hancock|john coltrane|louis armstrong|miles davis|nat king cole|nina simone|norah jones|pat metheny|snarky puppy|stan getz|thelonious monk|weather report',
  blues:
    'albert king|b b king|bb king|beth hart|bonnie raitt|buddy guy|eric clapton|gary moore|howlin wolf|joe bonamassa|john lee hooker|john mayall|keb mo|muddy waters|robert johnson|samantha fish|stevie ray vaughan|t bone walker|taj mahal|carolyn wonderland|tedeschi trucks band',
  classical:
    '2cellos|andre rieu|andrea bocelli|anna netrebko|bbc symphony orchestra|berliner philharmoniker|daniel barenboim|david garrett|glenn gould|hans zimmer live|hauser|hilary hahn|itzhak perlman|lang lang|london symphony orchestra|ludovico einaudi|luciano pavarotti|martha argerich|max richter|piano guys|philip glass|vienna philharmonic|yiruma|yo yo ma|yuja wang',
  country:
    'alan jackson|billy strings|blake shelton|brad paisley|carrie underwood|charlie daniels band|chris stapleton|dolly parton|garth brooks|george jones|george strait|hank williams|jason aldean|john denver|johnny cash|keith urban|kenny rogers|luke combs|merle haggard|morgan wallen|oliver anthony|oliver anthony music|patsy cline|shania twain|toby keith|waylon jennings|willie nelson|zac brown band',
  folk: 'arlo guthrie|bob dylan|cat stevens|joan baez|joni mitchell|leonard cohen|nick drake|peter paul and mary|pete seeger|simon and garfunkel|simon & garfunkel|the dubliners|dubliners|tracy chapman|woody guthrie|jack johnson|james taylor|heilung|wardruna|gordon lightfoot|crosby stills nash and young',
  reggae:
    'bob marley|bob marley and the wailers|burning spear|chronixx|damian marley|dub fx|jimmy cliff|lee scratch perry|mike love|peter tosh|protoje|rebelution|sean paul|shaggy|slightly stoopid|soja|stick figure|steel pulse|ub40|ziggy marley',
  latin:
    'antonio carlos jobim|bad bunny|buena vista social club|celia cruz|daddy yankee|enrique iglesias|gipsy kings|j balvin|jennifer lopez|juanes|julio iglesias|karol g|luis fonsi|manu chao|mana|marc anthony|paco de lucia|rodrigo y gabriela|romeo santos|tito puente',
  world:
    'afro celt sound system|ali farka toure|angelique kidjo|baaba maal|bombino|burna boy|dead can dance|fela kuti|goran bregovic|habib koite|israel kamakawiwoole|loreena mckennitt|nusrat fateh ali khan|ravi shankar|tinariwen|youssou ndour|the hu|hu',
  christian:
    'amy grant|bethel music|casting crowns|chris tomlin|elevation worship|for king and country|hillsong|hillsong worship|hillsong united|kirk franklin|lauren daigle|maverick city music|mercyme|newsboys|skillet|toby mac|tobymac',
  meditation:
    'ajeet|beautiful chorus|buddhas lounge|deva premal|deuter|jai uttal|krishna das|krishna das music|meditative mind|nahko|ram dass|snatam kaur|white sun',
  soundtrack:
    'alan silvestri|danny elfman|ennio morricone|hans zimmer|harry gregson williams|howard shore|james horner|john powell|john williams|jerry goldsmith|ramin djawadi|two steps from hell',
};
let known: Map<string, MusicGenre> | null = null;
/** What an artist many know plays. */
export function kindOfKnown(artist: string): MusicGenre | null {
  known ??= new Map(
    Object.entries(KNOWN).flatMap(([g, names]) =>
      names.split('|').map((n) => [artistKey(n), g as MusicGenre] as const)
    )
  );
  return known.get(artist) ?? null;
}

/** The kinds of an artist whose name of several words stands anywhere in a title: "500 Miles by Joan Baez". */
function kindsOfNamed(
  title: string,
  artists: ReadonlyMap<string, readonly MusicGenre[]>
): readonly MusicGenre[] {
  const words = folded(title.normalize('NFKC')).split(' ').slice(0, 40);
  for (let n = 5; n > 1; n--)
    for (let i = 0; i + n <= words.length; i++) {
      const name = words.slice(i, i + n).join(' ');
      if (artists.get(name)?.length) return artists.get(name)!;
      const one = kindOfKnown(name);
      if (one) return [one];
    }
  return [];
}

/**
 * The genres of an artist's songs, most of them first: those of a third of the songs at least, two at
 * most. `surely`: only of artists with some songs, most of which have a genre.
 */
export function genresOfArtists(
  songs: readonly {
    artist: string | null;
    genres: readonly MusicGenre[];
  }[],
  surely = false
): Map<string, MusicGenre[]> {
  const all = new Map<
    string,
    { songs: number; n: number; of: Map<MusicGenre, number> }
  >();
  for (const s of songs) {
    const genres = s.genres.filter((g) => g !== 'other');
    if (!s.artist) continue;
    const key = artistKey(s.artist);
    const a = all.get(key) ?? {
      songs: 0,
      n: 0,
      of: new Map<MusicGenre, number>(),
    };
    all.set(key, a);
    a.songs++;
    if (!genres.length) continue;
    a.n++;
    for (const g of genres) a.of.set(g, (a.of.get(g) ?? 0) + 1);
  }
  return new Map(
    [...all]
      .filter(([, a]) => (surely ? a.n >= 3 && a.n * 2 >= a.songs : a.n > 0))
      .map(([key, a]) => [
        key,
        [...a.of]
          .filter(([, n]) => n >= a.n / 3)
          .sort((x, y) => y[1] - x[1])
          .slice(0, 2)
          .map(([g]) => g),
      ])
  );
}

const MOST = 3;
const top = (of: ReadonlyMap<MusicGenre, number>): MusicGenre[] =>
  [...of]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MOST)
    .map(([g]) => g);

/** What one video says itself. */
export function kindsSaid(title: string, about: string): MusicGenre[] {
  const out = new Map<MusicGenre, number>();
  named(out, title, 3);
  partsThatAre(out, title);
  if (COMPOSERS.test(folded(title))) add(out, 'classical', 3);
  // Links and lists of songs say nothing about this one.
  // (Beatport sells dance music.)
  if (/\bbeatport\.com\b/i.test(about)) out.set('electronic', 1);
  const text = about
    .replace(/https?:\S+/g, ' ')
    .split(/\n\s*(?:\d{1,2}:\d{2}|\d{1,3}[.)] )/)[0];
  named(out, text, 1);
  if (text.length < 60) partsThatAre(out, text);
  return top(out);
}

const said = new WeakMap<object, readonly MusicGenre[]>();
/** The same, read once for each video. */
function saidBy(video: Read): readonly MusicGenre[] {
  let kinds = said.get(video);
  if (!kinds) said.set(video, (kinds = kindsSaid(video.v.title, video.about)));
  return kinds;
}

/**
 * Reads some videos ahead of kindsOfVideos, for at most `ms`: a phone needs a while for all of them.
 * True once all of them are read.
 */
export function readKinds(videos: readonly Read[], ms: number): boolean {
  const end = performance.now() + ms;
  return videos.every((video) => {
    if (said.has(video)) return true;
    if (performance.now() > end) return false;
    saidBy(video);
    return true;
  });
}

/** What the name of a channel says: "lofi wiara", "Electro Junkiee". */
const kindsOfChannel = (name: string): MusicGenre[] =>
  readMusicGenres(name.replace(/([a-z])([A-Z])/g, '$1 $2')).filter(
    // (Said of other things as well.)
    (g) => !['other', 'world', 'country', 'christian', 'soundtrack'].includes(g)
  );

/** A channel's other videos say what the rest is when so many of them have a kind, */
const CHANNEL_MIN = 3;
/** so many of its videos have one, */
const CHANNEL_KNOWN = 0.3;
/** and most of those the same; */
const CHANNEL_SAME = 0.6;
/** nearly all of them, for a video that names another artist. */
const CHANNEL_SAME_OTHER = 0.85;

/**
 * The kinds of each video, in the order of `videos`: those its owner picked, else what else says it.
 * `artists`: genresOfArtists. `sure`: the same for sure ones only, for channels that are called like
 * an artist.
 */
export function kindsOfVideos(
  videos: readonly Read[],
  artists: ReadonlyMap<string, readonly MusicGenre[]>,
  sure: ReadonlyMap<string, readonly MusicGenre[]> = artists
): (readonly MusicGenre[])[] {
  const knows = (artist: string) =>
    Boolean(artists.get(artist)?.length) || kindOfKnown(artist) !== null;
  const named = videos.map(({ v }) => artistOfTitle(v.title, v.name, knows));
  // A channel that mostly publishes others is no artist, whatever it is called.
  const others = new Map<string, number>();
  videos.forEach(({ v }, i) => {
    const key = artistKey(v.name);
    const other = named[i] !== null && named[i] !== key;
    others.set(key, (others.get(key) ?? 0) + (other ? 1 : -1));
  });
  /** Known only by the name of its channel: it says nothing of the channel's other videos. */
  const byName = new Set<number>();
  // ("Other" is the one of those that say nothing: isOfKind.)
  const filed = videos.map(({ v }) => {
    const picked = musicFiled(v);
    return picked && picked.filter((g) => g !== 'other');
  });
  const kinds = videos.map((video, i) => {
    if (filed[i]) return filed[i];
    const { v } = video;
    const own = saidBy(video);
    // The artist says more than a word that stands for many kinds.
    if (own.length && !(own.length === 1 && own[0] === 'electronic'))
      return own;
    // (Whoever publishes the videos of others is no artist of theirs.)
    const channel = artistKey(v.name);
    const artist = named[i] ?? channel;
    const songs =
      artist !== channel
        ? artists.get(artist)
        : others.get(channel)! > 0
          ? null
          : sure.get(channel);
    if (songs?.length) {
      if (named[i] === null) byName.add(i);
      return songs;
    }
    // (Anybody can call a channel "Heart".)
    const one =
      artist !== channel || /.{8}| /.test(artist) ? kindOfKnown(artist) : null;
    if (one) return [one];
    const theirs = kindsOfNamed(v.title, artists);
    return theirs.length ? theirs : own;
  });
  const channels = new Map<
    string,
    { n: number; known: number; of: Map<MusicGenre, number> }
  >();
  videos.forEach(({ v }, i) => {
    const key = v.name.toLowerCase();
    const c = channels.get(key) ?? {
      n: 0,
      known: 0,
      of: new Map<MusicGenre, number>(),
    };
    channels.set(key, c);
    c.n++;
    if (byName.has(i)) return;
    if (kinds[i].length) c.known++;
    for (const g of kinds[i]) c.of.set(g, (c.of.get(g) ?? 0) + 1);
  });
  return kinds.map((k, i) => {
    if (k.length || filed[i]) return k;
    const { name } = videos[i].v;
    const c = channels.get(name.toLowerCase())!;
    const artist = named[i];
    const same =
      artist && artist !== artistKey(name) ? CHANNEL_SAME_OTHER : CHANNEL_SAME;
    const usual =
      c.known >= CHANNEL_MIN && c.known >= c.n * CHANNEL_KNOWN
        ? top(c.of).filter((g) => c.of.get(g)! >= c.known * same)
        : [];
    return usual.length ? usual : kindsOfChannel(name);
  });
}

/** Whether a video is of this kind. "Other": it says nothing. */
export const isOfKind = (
  kinds: readonly MusicGenre[],
  genre: MusicGenre
): boolean => (genre === 'other' ? !kinds.length : kinds.includes(genre));

/** The kinds that have videos, in their fixed order, with how many. "Other" are those that say nothing. */
export function kindCounts(
  kinds: readonly (readonly MusicGenre[])[]
): { genre: MusicGenre; videos: number }[] {
  const n = new Map<MusicGenre, number>();
  for (const k of kinds)
    for (const g of k.length ? k : (['other'] as const))
      n.set(g, (n.get(g) ?? 0) + 1);
  return MUSIC_GENRES.filter((g) => n.has(g)).map((genre) => ({
    genre,
    videos: n.get(genre)!,
  }));
}
