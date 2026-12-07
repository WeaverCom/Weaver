# Homebrew game systems

Weaver's 5e screens (classes, subclasses, spell slots, Armor Class, hit dice) are one way to build a
character. A **game system** is another: a pack describes, as data, what a character of *that* game has, and
Weaver draws a sheet for it. The system can borrow as much or as little of 5e as it wants.

Nothing here is code. A system is one `system` entry in a normal pack, plus ordinary entries (feats, items,
conditions…). The pack declares its own ruleset id, so a character of the system only sees that pack's
content.

## What a system declares

| Part | What it is | Example |
|---|---|---|
| `stats` | The numbers a character is built from, with a minimum, maximum and default | Might 0–3 |
| `statMethod`, `statArray`, `statBudget` | `free` (any value), `array` (assign fixed values), `pool` (spend points above each minimum) | pool, 5 points |
| `derived` | Numbers worked out by a formula | Defense = `7 + @wits` |
| `tracks` | Things that go up and down in play: a maximum (a formula), where they start, which rest refills them, drawn as pips or a number | Health `6 + @brawn * 2`, Luck `3` |
| `rests` | Moments that refill tracks | "A night's sleep", "A new session" |
| `rolls` | A button using the dice tray. Kinds: **sum** (dice plus a bonus), **pool** (roll N dice, count those that reach a target), **under** (succeed at or below a number), **best** (roll N dice, keep the highest or lowest; N = 0 can mean "roll two, keep the lowest"). Options: exploding dice, advantage, a difficulty to type in, and **outcome bands** that say what the result means | 2d6 + `@brawn`: 10+ success, 7–9 with a cost, 6− trouble |
| `skills`, `skillRanks`, `skillRoll` | Optional skills with ranks (a maximum, and a budget of points, which may be a formula). `skillRoll` is a roll every skill gets, with `@stat` (the skill's stat) and `@rank` in its formulas | Climb (Brawn): best of Brawn d20 + 5 per rank |
| `fields` | Your own fields: text, long text, choice, tick box, number, counter. Numbers, counters and tick boxes can be read in formulas as `@field_id` | "Marbles" counter 0–10 |
| `groups` | What a character picks from the system's feats: a name, the feat categories it draws from, how many (a formula) | "Perks": 2 from category `perk` |
| `levels` | Highest level, how it is shown (`display`: level 5 as 25%), the XP needed for each level, and what each level gives: extra stat points, skill ranks, picks in a group, a note | level 3: one more perk |
| `sections` | The pages of the sheet, each made of **widgets**: stats, derived, tracks, rolls, rests, skills, features, fields, items, conditions, companions, story, appearance, or a block of your own text. A widget can show only some ids | "Hero", "About", "Gear" |
| `steps` | The steps of making a character, in order: level, stats, skills, a group, some fields | "Your stats" → "Choose your perks" → "Who are you?" |
| `labels` | The words the screens use: `sheet`, `build`, `stats`, `rolls`, `tracks`… | `rolls` → "Moves" |
| `combat`, `tableSummary` | For the GM: which track is health, which number is defense, the initiative formula; and up to six numbers shown for each character in the party table | health, defense, luck |
| `uses` | Parts of Weaver the system keeps: `inventory`, `conditions`, `story`, `appearance`, `companions` | items, story |

### Features, items and conditions that change numbers

A `feat`, `item` or `condition` entry can have `systemEffects`. Each one says what it changes, by how much and,
optionally, when:

```json
{ "target": "roll:wits_roll", "value": "1" }
{ "target": "track:health",   "value": "2" }
{ "target": "derived:defense", "value": "1" }
{ "target": "roll:brawn_roll", "value": "1", "when": "@health <= 2" }
```

Targets are `stat:<id>`, `derived:<id>`, `track:<id>` (its maximum), `roll:<id>` (its bonus, dice count or
target) and `rank:<id>`. `value` and `when` are formulas; an effect applies while `when` isn't zero. Feats
count once taken, items while **equipped**, conditions while they are on the character. The sheet lists what
changes each number under "What changes these numbers".

### Features that cost something (rituals, powers, moves)

A `feat` can have `systemUse`: what using it spends and what it rolls.

```json
{ "costs": [{ "track": "effort", "amount": "3" }], "roll": "occultism_roll", "dc": "10 + @pre", "note": "Needs a free hand." }
```

On the sheet a picked feature with `systemUse` gets a **Use** button showing its cost. It is disabled when a
track is short; otherwise it pays from the tracks and makes the named roll (a system roll, or `skill_<id>`),
compared with `dc` if there is one. Initiative can also be a system roll: `combat.initiativeRoll`.

Features are ordinary `feat` entries whose `category` matches a group. Items, conditions and creatures are the
ordinary kinds too, so the compendium, the loot stash, handouts, the combat tracker and campaigns all work.

## Formulas

A formula is read by a small calculator, never run as code. It understands:

- numbers, `+ - * / %`, parentheses; the result is rounded down to a whole number;
- comparisons `< <= > >= == !=`, `&&`, `||` and `!`, which give 1 (true) or 0 (false): `@health <= 2`;
- `@name` for a stat id, a derived id, a number field, `@level`, `@rank_<skill id>` for a skill's ranks, a track's current value (`@health`) and its maximum (`@health_max`);
- `floor`, `ceil`, `round`, `abs`, `min`, `max`, `half(x)` and `mod(x)` (the 5e modifier of a score:
  `mod(@str)` of 17 is 3);
- `choose(i, a, b, c…)`, the i-th value counting from 1 (0 gives 0). A choice field `klass` exposes `@klass_index`
  (1 for its first option, 2 for the second…), so anything can depend on a class or origin:
  `choose(@klass_index, 20, 16, 12) + @vig`.

Ids used in formulas are lowercase letters, digits and `_`, starting with a letter. The Workshop checks them
as you write: unknown names, syntax errors and derived values that depend on each other in a loop are
reported under "Check and export".

## Making one

1. Workshop: make a pack, and give it a ruleset id of your own (for example `tiny-heroes`). It doesn't
   depend on the 5e core.
2. Add an entry of kind **Game system**. The form shows every field with a hint. Add feats (with a category),
   items and conditions the same way.
3. In the Characters tab choose your ruleset when you start a character, or run a campaign in it.

`examples/packs/tiny-heroes/pack.json` is a complete small example: three stats, 2d6 rolls, health and luck
tracks, two rests and a group of perks.

## Telling others how to expand your system

The pack that defines a ruleset (its id is the ruleset id) can say what expansions of it may hold and how to
write one, in its manifest:

```json
"authoring": {
  "kinds": ["feat", "item", "condition", "creature", "rule"],
  "steps": ["Make a pack with the same ruleset id.", "Add feats in the category of a group of the system."]
}
```

The Workshop shows these steps to anyone writing a pack for the ruleset (there is a form for it in "How to
expand" when you edit the defining pack), offers only those kinds, and reports other kinds as errors. Without
`authoring`, Weaver uses defaults: the class-based kinds for 5e rulesets, the system kinds for a game system.

## What a system gets from Weaver

Items and weight, conditions, a story and appearance, companions, the dice tray, the Active-style full
recovery, the compendium, campaigns (rules, handouts, loot, combat tracker, party view), pack safety checks,
and export and import of characters.

## Everyone can rearrange the display

Whatever the pack or system, each player can change how their character is shown: the **Arrange** button on a
screen lets them reorder its parts, hide what they don't use and make parts compact (smaller numbers, no hints).
It exists for the Play screen (its sections, the numbers at the top, the big parts), and for a system
character's pages, the widgets on each page and the page order. The choice is saved on the character, so it
travels with it. Parts a pack adds later appear at the end; parts that no longer exist are ignored.

## Limits

- A system's sheet is built from the parts above. Spell slots and class progression aren't building blocks; a
  system that wants 5e classes should use a 5e ruleset instead.
- Effects add numbers; they can't, for example, replace a roll's dice or change which stat a roll uses.
- One system per ruleset: the first `system` entry among a ruleset's packs is used.
- Formulas read numbers only. Text rules go in feat, item and rule descriptions.
