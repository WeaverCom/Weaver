# Translating Weaver

Weaver's interface is in English, Portuguese (Portugal) and Spanish. Translations are welcome, both
reviews of the existing ones and new languages.

## Where the text lives

- `src/i18n/locales/en.json`: every interface text, in English. **Generated**: run `npm run i18n` after
  adding or changing text in the code, and commit the result. The tests fail when it is out of date.
- `src/i18n/locales/<language>.json`: one file per language, in the
  [i18next v4 JSON](https://www.i18next.com/misc/json-format) format, which translation tools such as
  Weblate edit directly.
- `src/i18n/terms.ts`: rules terms that reach the interface from pack data (abilities, skills, sizes,
  schools of magic, item types...), listed so they end up in `en.json`.
- `src/ui/guide/`: the help guide, translated separately (one file per language).

The key of every entry is the English text itself. A text missing from a language shows in English, so
nothing is ever blank.

## Rules for translators

- **Keep the `{placeholders}`** exactly as they are (`{name}`, `{n}`...). They are filled in by the app.
  The tests check that no placeholder is lost or invented.
- **Plurals** use one entry per form: `"{n} packs_one"` and `"{n} packs_other"` (and `_zero`, `_two`,
  `_few`, `_many` where the language needs them, following the
  [CLDR plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html)).
- **Game terms** follow the official translations of the 5th Edition rules where they exist:
  - Portuguese (Portugal): Classe de Armadura, pontos de vida, teste de resistência, magia, talento...
  - Spanish: Clase de Armadura, puntos de golpe, tirada de salvación, conjuro, dote...
- Address the player the way the language's existing file does (Portuguese uses the polite third person,
  Spanish uses *tú*).

## With Weblate

Once the project is set up on Hosted Weblate, translators can work in the browser and Weblate sends the
changes as pull requests. Settings for the maintainer who creates the component:

| Setting | Value |
| --- | --- |
| Source code repository | `https://github.com/WeaverCom/Weaver.git` (branch `main`) |
| File format | i18next JSON file v4 |
| File mask | `src/i18n/locales/*.json` |
| Monolingual base language file | `src/i18n/locales/en.json` |
| Template for new translations | `src/i18n/locales/en.json` |
| Language filter | `^(?!en$).*$` |
| Translation flags | `placeholders:r"\{\w+\}"` |

Push changes back with Weblate's GitHub pull request integration, so CI checks every translation.

## By hand

Edit the language's JSON file and run `npm test`: it lists any text still missing and any broken
placeholder.

## Adding a language

1. Copy `src/i18n/locales/en.json` to `src/i18n/locales/<code>.json` (for example `fr.json`) and
   translate the values. Untranslated entries can be left empty.
2. Register it in `src/i18n/index.ts`: the `Locale` type, `LOCALES` (the language's name in itself) and
   `CATALOGS`.
3. Translate the help guide in `src/ui/guide/`.
4. Run `npm test`.
