# Translations

The widget's text lives in small JSON files, so adding a language needs no code.

## The languages

The widget speaks English and 43 more languages: Arabic, Azerbaijani, Bengali, Bulgarian, Chinese (Simplified and Traditional), Croatian, Czech, Danish, Dutch, Estonian, Filipino, Finnish, French, German, Greek, Hebrew, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Latvian, Lithuanian, Malay, Norwegian, Persian, Polish, Portuguese (Portugal and Brazil), Romanian, Russian, Serbian (Cyrillic and Latin), Slovak, Slovenian, Spanish, Swedish, Thai, Turkish, Ukrainian and Vietnamese. The codes are `ar az bg bn cs da de el es et fa fi fil fr he hi hr hu id it ja ko lt lv ms nl no pl pt pt-BR ro ru sk sl sr sr-Latn sv th tr uk vi zh zh-TW`, plus `en`.

Each file is a translation of `en.json`, written by hand or machine translated. Corrections from native speakers are very welcome.

## How strings work

- `arghbox/i18n/en.json` is the source of truth. Every other language is a file next to it, named by language code: `pl.json`, `de.json`, `pt-BR.json`.
- A file is a flat object of `"key": "text"`. Placeholders in braces, such as `{n}` or `{site}`, are filled in by the widget and must stay exactly as they are.
- **Plurals** use key suffixes from the Unicode plural categories: `votes.one` and `votes.other`. Languages with more forms add `.few`, `.many`, `.two` or `.zero` (Polish needs `.one`, `.few`, `.many` and `.other`). The widget falls back to `.other`, then to English.
- **Tone**: many keys come as a pair, `something.funny` and `something.neutral`, picked by the `data-tone` attribute. Translate both, keeping the funny one playful and the neutral one plain.
- The `_meta` key holds `{"lang": "pl", "name": "Polski", "version": "0.8.0"}`.
- The widget picks the language from `data-lang`, otherwise the page's `<html lang>`. See [Which language is shown](#which-language-is-shown).
- A missing key or a file that does not load falls back to English. The files in this repository are complete, and `npm test` keeps them so.
- The tab label comes from the `tab.label` key and is also listed in the loader (`arghbox.js`), because the loader loads no strings. That is the `LABELS` and `LANGS` block described below.

## Which language is shown

The code is compared without regard to case, and `_` counts as `-`.

1. An exact match, for example `pt-BR` or `zh-TW`.
2. Then the first two parts (`sr-Latn-RS` shows `sr-Latn`), then the part before the first dash (`pt-PT` shows `pt`, `zh-CN` shows `zh`).
3. Otherwise English.

Some codes are read as another one first: `nb` and `nn` as `no`, `iw` as `he`, `in` as `id`, `tl` as `fil`, and `zh-Hant`, `zh-HK` and `zh-MO` as `zh-TW`.

When a page changes `<html lang>` without reloading (a single-page site), the tab label changes at once and the dialog uses the new language the next time it opens. `data-lang` and `data-label` stay as you set them.

## Right to left

The dialog is laid out right to left in Arabic, Hebrew and Persian (and Urdu, if you add it), whatever direction the page has. This follows the language of the dialog, not of the page. Text from visitors and from you keeps its own direction, so an English title reads correctly in the Arabic dialog. Dates and numbers always use the digits 0 to 9.

In CSS, use the logical properties (`padding-inline-start`, `margin-inline-end`) for anything that belongs to the text, and `left` and `right` only for sides of the screen.

## Add a language with a pull request

1. Copy `arghbox/i18n/en.json` to `arghbox/i18n/<code>.json`.
2. Translate the values (never the keys). Keep every `{placeholder}` (in Arabic, Hebrew and Slovenian, the `.zero`, `.one` and `.two` forms may leave out `{n}`). Add the plural forms your language needs.
3. Set `_meta.lang` and `_meta.name` (the name in the language itself).
4. Add your language to the two marker blocks at the top of `arghbox/arghbox.js`, keeping the markers:

   ```js
   /* arghbox:labels:start */
   var LABELS = {"en":"Feedback","pl":"Opinie"};
   /* arghbox:labels:end */
   /* arghbox:langs:start */
   var LANGS = ["en","pl"];
   /* arghbox:langs:end */
   ```

   Non-ASCII letters can be written as `\uXXXX` escapes.
5. Run `npm test` and `npm run check:size` (the loader must stay under 5 KB gzipped).
6. Open a pull request. Mention whether you are a native speaker.

Machine-translated drafts are welcome as a starting point, but please read them through. Funny copy needs a human ear.

## The owner-only script

`tools/translate.mjs` translates with Azure OpenAI, so it costs money and needs credentials. It is for the project owner; contributors do not need it and should not run it.

```
node tools/translate.mjs <lang...> [--paid] [--all]
```

- It translates only the keys that are missing, or whose English text changed since the last run (it keeps a hash of each English string in `arghbox/i18n/.translate-state.json`). `--all` redoes everything.
- It keeps placeholders, checks them in the answer, asks for the plural forms the language needs and rewrites the `LABELS` and `LANGS` blocks.
- **Without `--paid` (or `--yes`) it is a dry run**: it prints what would be sent, with the estimated characters and requests, and costs nothing. Only `--paid` calls the API.
- Each language is saved (file, state, `LABELS`, `LANGS`) as soon as it is done, so a failure on the second language never makes the next run pay for the first again.
- Credentials come from `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY` and `AZURE_OPENAI_DEPLOYMENT`, or from the git-ignored file `.secrets/azure-openai.json`.

## Changing English text

When you change a string in `en.json`, the translations of that key are out of date. The owner's script retranslates them; for contributor-made languages, mention it in your pull request so someone can update them.
