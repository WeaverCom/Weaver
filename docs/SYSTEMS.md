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
| `statMethod`, `statArray`, `statBudget` | `free` (any value), `array` (assign fixed values), `pool` (spend points above each minimum), `roll` (a button rolls `statDice` for each stat) | pool, 5 points; roll, `4d6k3` |
| `derived` | Numbers worked out by a formula | Defense = `7 + @wits` |
| `tracks` | Things that go up and down in play: a maximum (a formula), where they start, which rest refills them, drawn as pips, a number, a bar or a clock | Health `6 + @brawn * 2`, Luck `3` |
| `rests` | Moments that refill tracks whole, or give back a part (`restores`) | "A night's sleep", "A new session" |
| `rolls` | A button using the dice tray. Kinds: **sum** (dice plus a bonus), **pool** (roll N dice, count those that reach a target), **under** (succeed at or below a number), **best** (roll N dice, keep the highest or lowest; N = 0 can mean "roll two, keep the lowest"), **action** (no dice, just does what it says). Options: exploding dice, ones that cancel successes, advantage, a difficulty to type in, and **outcome bands** that say what the result means (up to 100, so a roll can be a random table). See "Rolls that do things" | 2d6 + `@brawn`: 10+ success, 7–9 with a cost, 6− trouble |
| `skills`, `skillRanks`, `skillRoll` | Optional skills with ranks (a maximum, and a budget of points, which may be a formula). `skillRoll` is a roll every skill gets, with `@stat` (the skill's stat) and `@rank` in its formulas | Climb (Brawn): best of Brawn d20 + 5 per rank |
| `goals` | Things to work towards bit by bit: a vow, a journey, a fight. Each kind has boxes, ranks that say what a mark is worth, ready examples, a roll that begins it and, if you like, a yes or no that changes as it goes | "Vows": 10 boxes, 5 ranks |
| `fields` | Your own fields: text, long text, choice, tick box, number, counter. Numbers, counters and tick boxes can be read in formulas as `@field_id` | "Marbles" counter 0–10 |
| `groups` | What a character picks from the system's feats: a name, the feat categories it draws from, how many (a formula), and when it is offered (`when`) | "Perks": 2 from category `perk` |
| `levels` | Highest level, how it is shown (`display`: level 5 as 25%), the XP needed for each level, and what each level gives: extra stat points, skill ranks, picks in a group, a note | level 3: one more perk |
| `sections` | The pages of the sheet, each made of **widgets**: stats, derived, tracks, rolls, rests, skills, features, fields, goals, items, conditions, companions, story, appearance, or a block of your own text. A widget can show only some ids; pages and widgets can appear only `when` something is true | "Hero", "About", "Gear" |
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

`op` says how the value is used: `add` (the default), `multiply`, `atLeast`, `atMost` or `set`. They apply in that
order, whatever order they come in: sums first, then multipliers, then limits, then fixed values.

```json
{ "target": "derived:speed", "op": "multiply", "value": "2" }
{ "target": "stat:might",    "op": "minimum",  "value": "4" }
```

Targets are `stat:<id>`, `derived:<id>`, `track:<id>` (its maximum), `roll:<id>` (its bonus, dice count or
target), `rank:<id>` and `pick:<id>` (how many picks a group gives). `value` and `when` are formulas; an effect applies while `when` isn't zero. Feats
count once taken, items while **equipped**, conditions while they are on the character. The sheet lists what
changes each number under "What changes these numbers".

### Features that cost something (rituals, powers, moves)

A `feat` can have `systemUse`: what using it spends and what it rolls.

```json
{ "costs": [{ "track": "mana", "amount": "3" }], "roll": "lore_roll", "dc": "10 + @wits", "note": "Needs a free hand." }
```

On the sheet a picked feature with `systemUse` gets a **Use** button showing its cost. It is disabled when a
track is short; otherwise it pays from the tracks and makes the named roll (a system roll, or `skill_<id>`),
compared with `dc` if there is one. Initiative can also be a system roll: `combat.initiativeRoll`.

### Prices, requirements and repeats

A `feat` can also have:

- `systemCost`: how many of its group's picks it takes (1 if left out). A negative price gives picks back, so a
  group can be a point-buy with merits and flaws.
- `systemRequires`: a formula that must be true to take it, like `@level >= 3` or `@has_mage`.
- `repeatable`: it can be taken more than once, and counts each time.

### Rolls that do things

A roll can spend tracks first (`costs`) and change them afterwards (`changes`), always or only for one result:

```json
{
  "id": "push", "name": "Push your luck", "dice": "1d{4 + @might * 2}",
  "costs": [{ "track": "stamina", "amount": "1" }],
  "changes": [{ "track": "stress", "amount": "@total" }],
  "outcomes": [{ "max": 1, "label": "It breaks", "changes": [{ "track": "gear", "amount": "-1" }] }],
  "when": "@stamina > 0"
}
```

`changes` can use `@total` and `@success` (1 or 0). A roll that can't be paid for is disabled, and one whose
`when` is false isn't shown. `dice` takes formulas in braces (`{@might + 1}d6`, `1d{4 + @might * 2}`) and can
keep only the best or worst dice: `4d6k3`, `2d20kl1`.

### Rolls against dice

With `"mode": "versus"`, your dice and bonus make a score, and other dice are rolled against it. Each one lower than
the score is beaten (a tie isn't), and the result is how many were:

```json
{
  "id": "face_danger", "name": "Face danger", "mode": "versus", "dice": "1d6",
  "versus": { "count": 2, "die": 10, "cap": 10, "void": "0 - @momentum", "burn": { "track": "momentum", "reset": "@fresh_start" } },
  "ways": [{ "name": "With force", "bonus": "@iron" }, { "name": "By stealth", "bonus": "@shadow" }],
  "adds": true,
  "outcomes": [
    { "min": 2, "label": "Strong hit", "changes": [{ "track": "momentum", "amount": "1" }] },
    { "min": 1, "label": "Weak hit", "options": [
      { "label": "You lose time", "changes": [{ "track": "momentum", "amount": "-1" }] },
      { "label": "It hurts", "changes": [{ "track": "health", "amount": "-1" }] }
    ] },
    { "max": 0, "label": "Miss", "next": ["pay_the_price"] }
  ]
}
```

- `cap` is the most the score counts for. When your die shows what `void` says, it's worth nothing.
- `burn` lets the player spend a whole track after the roll, to cancel every die lower than it. It then goes to `reset`.
- Without `dice`, the score is the bonus alone.

### Rolls that ask something

These work with every kind of roll. The sheet opens such a roll in a window of its own, step by step.

- `ways`: the player says how they do it. A way adds a `bonus`, and can do something to tracks first (`changes`).
- `adds`: the player can add a number of their own, for help or a good idea.
- An outcome's `options`: what the player picks afterwards, `choose` of them (1 if left out).
- `next`, on an outcome or an option: rolls offered next, by id.

A change can also name a condition: `on_wounded` with 1 gives it, with -1 takes it away.

### Goals

A roll with `on` is made on a goal of that kind, and its buttons are on the goal. Its formulas can read
`@goal_boxes` (full boxes), `@goal_ticks`, `@goal_rank` (1 for the easiest) and `@goal_flag`. Its changes can use
`goal` (so many marks, each worth what the rank says), `goal_ticks`, `goal_rank` and `goal_flag`. An outcome or
option with `ends` finishes the goal, with a word for how: "Kept".

### Tracks that behave differently

- `min`: the lowest it goes, when that isn't 0. `startAt`: where it starts, when that's neither full nor empty.
- `spill`: another track that pays for what this one can't lose.

A group with `flat` counts every pick as one, whatever its price: three free talents at the start, from the same
options that cost experience later.

Features are ordinary `feat` entries whose `category` matches a group. Items, conditions and creatures are the
ordinary kinds too, so the compendium, the loot stash, handouts, the combat tracker and campaigns all work.

## Formulas

A formula is read by a small calculator, never run as code. It understands:

- numbers, `+ - * / %`, parentheses; the result is rounded down to a whole number;
- comparisons `< <= > >= == !=`, `&&`, `||` and `!`, which give 1 (true) or 0 (false): `@health <= 2`;
- `@name` for a stat id, a derived id, a number field, `@level`, `@rank_<skill id>` for a skill's ranks, a track's current value (`@health`) and its maximum (`@health_max`);
- `@xp`, `@items_count`, `@items_weight`;
- `@has_<feat id>`: how many times the character has a feat, 0 if they don't; `@on_<condition id>` for a condition.
  Dashes in the id become `_`: `@has_shield_wall`;
- `if(test, a, b)`; `clamp(x, low, high)`; `steps(x, 3, 7, 12)`, how many of those numbers x has reached;
  `pow`, `sqrt`;
- `floor`, `ceil`, `round`, `abs`, `min`, `max`, `half(x)` and `mod(x)` (the 5e modifier of a score:
  `mod(@str)` of 17 is 3);
- `choose(i, a, b, c…)`, the i-th value counting from 1 (0 gives 0). A choice field `klass` exposes `@klass_index`
  (1 for its first option, 2 for the second…), so anything can depend on a class or origin:
  `choose(@klass_index, 12, 10, 8) + @might`.

Ids used in formulas are lowercase letters, digits and `_`, starting with a letter. The Workshop checks them
as you write: unknown names, syntax errors and derived values that depend on each other in a loop are
reported under "Check and export".

## Making one

1. Workshop: **New ruleset**, **Your own game system**, a name and a shape to start from. The pack it makes doesn't
   depend on the 5e core.
2. The **designer** opens above the pack. **Start** has ready-made pieces (health, magic, classes, levels, a danger
   clock, a random table, a ship…) that one click adds, fitted to your stats. The other tabs hold each part of the
   game; **Choices** also has the options themselves (classes, spells, perks). Formulas are checked and worked out as
   you type, and **Insert…** lists everything they can use. **Try it** shows the finished sheet, with dice, for a
   made-up character that isn't saved. **Advanced: JSON** has the whole system as text.
3. In the Characters tab choose your ruleset when you start a character, or run a campaign in it.

`examples/packs/tiny-heroes/pack.json` is a complete small example: three stats, 2d6 rolls, health and luck
tracks, two rests and a group of perks. `packs/vow-and-thread/pack.json`, which comes with Weaver, is a whole game: rolls
against dice, vows and journeys, talents that lead to others, tables for playing alone, and a first adventure.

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
- Effects change numbers. To change a roll's dice or its stat, write it in the roll's own formula:
  `1d{if(@has_big_axe, 12, 8)}`, or `if(@has_finesse, @agility, @might)` as the bonus.
- One system per ruleset: the first `system` entry among a ruleset's packs is used.
- Formulas read numbers only. Text rules go in feat, item and rule descriptions.
