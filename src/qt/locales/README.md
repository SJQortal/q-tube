# Q-Tube's texts and languages

Q-Tube speaks the languages of Qortal Hub and follows the one set there (or the one chosen in
Settings). The English text in the code is the key; each file here holds the other language's text
for it. Whatever a file lacks shows in English.

## Writing a text in the code

Everything a person sees, hears from a screen reader or gets in a message goes through
`src/qt/lib/i18n.ts`:

| | |
|---|---|
| `t('Save')` | a text |
| `t('Hide {name}?', { name })` | with something filled in; the compiler checks the names |
| `tn(n, '{n} video', '{n} videos')` | with a number: each language has its own plurals. `{n}` gets its separators by itself |
| `tc('verb', 'Like')` | an English word with two meanings: says which one (with a number: `tn(n, '{n} episode', '{n} episodes ## podcasts')`) |
| `msg('Save')` … `tr(label)` | a text kept in a constant is only marked there, and translated when it is shown |
| `phrase('More from {name}', { name })` … `tp(title)` | the same with something filled in: a text kept in a store or on the device, shown later in the language of then |
| `<T text="By <a>{name}</a>" tags={{ a: (x) => <Link to={to}>{x}</Link> }} vars={{ name }} />` | a sentence with a link or bold words in it (`components/T.tsx`; with `n` and `one` for plurals) |

- **Whole sentences.** Never `t('Published by') + name`, never `n + t(' videos')`, never an English
  `s` for the plural, never a sentence built from a verb and a noun: other languages order and bend
  them differently. Two or more independent facts joined with ` · ` may stay apart.
- **Translate when it is shown**, not when the file is loaded: `const LABEL = t('Save')` at the top
  of a file stays in the language the app started in.
- **Never what is published, stored or compared**: metadata, tags, identifiers, keys, the texts of
  comments and descriptions, file names. Those stay as they are in every language.
- Another language makes the pages anew (`Shell.tsx`). What stays, for what plays in it (the players,
  the Revs), only draws itself again: a `memo()` in there calls `useWords()` (`lib/language.ts`).
- Numbers, dates and lists: `num()`, `timeAgo()`, `dateTime()`, `bytes()` of `lib/format.ts`,
  `listed()` and `locale()` of `lib/i18n.ts`.
- `t` is easily hidden by a variable named `t`: rename the variable.

## The files

    node scripts/texts.mjs check           what each language lacks or has too much (also in the tests)
    node scripts/texts.mjs missing de      the texts German lacks, to be filled in (where there is a "one", it still is English)
    node scripts/texts.mjs add de new.json puts them in, and takes out what this branch does not use
    node scripts/texts.mjs loose <file>    texts that look visible and have no translation around them

`{names}` and `<tags>` stay as they are in a translation; their place in the sentence may change. A
text with a number has every plural form of the language (`Intl.PluralRules`). What stands after
` ## ` in a key only explains the English word.
