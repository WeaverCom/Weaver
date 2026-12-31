# Easy to read, everywhere

People read Weaver at a table, on a phone, in the middle of a game. This is the standard every page meets. Most of it
is built in: use the shared pieces and write short, and there is nothing to style by hand.

## Writing

- Say the main thing first, in plain words. One idea to a sentence, one action to a step.
- No paragraph over 240 letters (290 in a translation). For a longer text, a blank line (`\n\n`) starts a new paragraph.
- What most people don't need goes under a title that opens it.
- Bold is for the names of buttons and pages, not for emphasis.

## Shared pieces

| For | Use |
| --- | --- |
| A table of words | `TextTable` (`src/ui/reading.tsx`): its rows stand one under the other on phones |
| Something not everyone needs | `Fold` for a list of topics, `Disclosure` (`src/ui/kit.tsx`) inside a form |
| A notice, a question | `Note`, `ask()` |
| A page with places of its own | `SidePage` (`src/ui/panels.tsx`), with an icon for each place, in groups |
| Rules from a pack; what a person wrote | `RulesText`; `Markdown` and `Written` |

`src/index.css` sets the rest for every page: the length of a line (`--measure`), the smallest text and the space
between lines. Don't set a size, width or line height for reading on one page; change it there.

## Checks

- `src/i18n/reading.test.ts` fails on a paragraph that is too long, in any language, help included.
- `e2e/readable.ts` measures the screen as drawn: text that is too small, too long, squeezed into a narrow column, too
  wide, or inside more than two frames. The browser tests run it on every page, on phones (also with large text) and
  computers.

Text from a pack, a world or a person is as long as its writer made it: it carries `data-written`, and only its layout
is checked.
