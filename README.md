<p align="center"><img src="docs/brand/logo.svg" alt="Weaver logo: a cross-stitched eye whose pupil is an infinity sign" width="128"></p>

<h1 align="center">Weaver</h1>

[![CI](https://github.com/WeaverCom/Weaver/actions/workflows/ci.yml/badge.svg)](https://github.com/WeaverCom/Weaver/actions/workflows/ci.yml)
[![CodeQL](https://github.com/WeaverCom/Weaver/actions/workflows/codeql.yml/badge.svg)](https://github.com/WeaverCom/Weaver/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/WeaverCom/Weaver/badge)](https://securityscorecards.dev/viewer/?uri=github.com/WeaverCom/Weaver)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![SRD content: CC-BY-4.0](https://img.shields.io/badge/SRD%20content-CC--BY--4.0-lightgrey.svg)](#legal)
[![Latest release](https://img.shields.io/github/v/release/WeaverCom/Weaver?sort=semver&include_prereleases)](https://github.com/WeaverCom/Weaver/releases)

**The whole table, one thread.** Heroes; villains who scheme between sessions; rumours, some of them lies; foes with
tactics; secrets for one player's eyes; game systems of your own; no account.

Weaver is a free character builder and campaign manager for 5th Edition fantasy games. Everything stays on your device.

> ⚠️ **Built with heavy use of AI coding tools.** See [Made with a lot of AI help](#made-with-a-lot-of-ai-help) for what that
> means for you.

**[Open Weaver in your browser](https://weavercom.github.io/)** · [Download the desktop app](https://github.com/WeaverCom/Weaver/releases) · [Discussions](https://github.com/WeaverCom/Weaver/discussions)

<p align="center">
  <a href="https://ko-fi.com/superbgpr"><img src="https://img.shields.io/badge/Buy_me_a_Dice_Set-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white" alt="Buy me a Dice Set on Ko-fi" height="56"></a>
</p>

<p align="center">
  <img src="docs/screenshots/first-page.png" alt="The first page: a cross-stitched bird standing on the word Weaver" width="49%">
  <img src="docs/screenshots/characters.png" alt="Four characters, each with a colour and a cross-stitched creature of their own" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/play.png" alt="Playing a character: hit points as a ball of yarn with two crossing threads, and what can be done this turn" width="49%">
  <img src="docs/screenshots/combat.png" alt="A fight: everyone in order with their hit points, and whoever's turn it is filling the side of the screen" width="49%">
</p>

## What it does

- **Build characters** step by step, level them up, read every rule in place, print the sheet.
- **Play**: hit points, spell slots, resources, conditions, rests, the dice tray, rounds and durations.
- **Run campaigns**: the GM sets the allowed books and house rules, sees the party, tracks combat (initiative,
  timed conditions, notes, how hard a fight is, how each foe fights), loot, shops, random tables, handouts,
  the world and its own calendar, rivals whose schemes move on between sessions, journeys, downtime, rumours
  and secrets, and session notes with a page to prepare the next one, plus a second screen for the table. At the same table, players scan a code and every
  screen follows the game at once, with no server and no account. From afar, the party can connect through a shared folder or the GM's own Firebase project,
  encrypted end to end.
- **Start from an adventure**: a prepared campaign in one file, followed scene by scene. One comes with Weaver,
  and any campaign of yours can become one.
- **Look anything up**: the compendium, and search-and-add right where you need it (in a fight, in the loot…).
- **Make content** in the Workshop: subclasses, species, spells, items, creatures, or a whole homebrew game
  system, all as data. Each ruleset says how to expand it, and every pack is checked as you write it.
- **Rules are data.** The SRD 5.2 (2024 rules) and SRD 5.1 (2014 rules) are bundled, and so is **Vow and Thread**, a small game about promises
  to play alone or without a GM. Other rules come from packs.

## Built to be extended, far beyond one game

Weaver is deliberately abstract: almost nothing about a game is hard-coded. Rules, options and even whole game
systems are **data in packs**, so expansions can be very different from each other and from the bundled 5th
Edition rules.

- **Expansions of a ruleset** add classes, subclasses, species, backgrounds, feats, spells, items, conditions,
  languages, creatures, random tables, rules and lore. Each ruleset declares what its expansions may contain and how to write one, and the
  Workshop guides authors and checks their packs against it.
- **Whole new rulesets.** A pack can define its own game system from building blocks: its own stats and how
  they're generated (free, array or point pool), derived numbers from formulas, tracks like health, stress or
  luck, rests, skills with ranks, levels and advancement, custom fields, the steps of character creation, the
  pages of the sheet, and its own words for everything.
- **Any kind of dice.** Rolls can add dice to a bonus, count successes in a pool, roll under a number, or keep the
  best or worst of several dice, with exploding dice, advantage, difficulties and outcome bands ("10+ success,
  7–9 success with a cost").
- **Features with real effects.** Feats, items and conditions can change numbers (only while a condition holds,
  if you like) and can have costs and rolls, such as powers or rituals that spend a track.
- **Everything else comes along.** A new system gets the compendium, inventory, conditions, campaigns, the
  combat tracker, handouts, backups and sharing for free, and every player can rearrange how a character is shown.

That makes Weaver a good home for **games released under open licenses** (Creative Commons and similar), for
homebrew systems, and for anything in between. A complete small example is
`examples/packs/tiny-heroes/pack.json`; the full guide is [docs/SYSTEMS.md](docs/SYSTEMS.md). Weaver itself
comes only with rules under open licenses; other games come from packs that their authors make and share.

## Private by design

Weaver has no server, no accounts and no telemetry. Everything stays on your device: in the browser for the
website, on disk for the desktop app. Sync, backups and the assistant only use services you set up yourself.
Packs are untrusted data: every import goes through a schema check and a security scan. See
[SECURITY.md](SECURITY.md) and the [privacy policy](PRIVACY.md).

## Made with a lot of AI help

**Please read this before you use or contribute to Weaver.**

- **Much of Weaver's code, tests, documentation and translations were written with AI coding tools**
  (mainly Anthropic's Claude), directed and reviewed by the maintainer. AI-written code can contain mistakes
  that look correct. The project relies on automated checks to catch them (hundreds of unit tests, browser
  tests, type checking, security scanning in CI), but that does not guarantee it is free of bugs.
- **Rules can be wrong.** The rules *text* comes from the System Reference Documents, not from an AI, but the
  code that applies the rules (modifiers, spell slots, prerequisites…) was largely AI-written. If a number
  looks off, trust the rulebook and [report it](https://github.com/WeaverCom/Weaver/issues/new/choose).
- **The Portuguese and Spanish interface was machine-translated** and has not yet been fully reviewed by
  native speakers.
- **Your data is not sent to any AI by default.** Weaver has no AI built in that runs without you: no server,
  no telemetry, nothing leaves your device unless you set it up.
- **The assistant is optional, off until you add your own API key.** When you use it, your character sheet,
  its story (backstory, notes) and your messages are sent to the AI provider you chose (Anthropic, OpenAI,
  Google, or a server you run yourself), under that provider's terms and privacy policy. Translating pack
  content with AI sends that content too. Answers from an AI can be wrong, including about rules; the
  assistant only proposes changes, and nothing is applied without your confirmation.
- **Contributions made with AI tools are welcome**, as long as a human reviews them and takes responsibility
  for them (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Ways to run it

| | |
|---|---|
| **Website** | [weavercom.github.io](https://weavercom.github.io/). Nothing to install; data stays in that browser. On a phone or tablet, install it from the browser (Weaver shows how) to use it offline. |
| **Desktop app** | Windows, macOS and Linux from [Releases](https://github.com/WeaverCom/Weaver/releases). Keeps API keys in the system keychain. |
| **Portable file** | `Weaver-<version>-portable.html` from Releases: the whole app in one file that opens offline by double-click. |

## Packs

Start in the app's **Workshop**, or copy `examples/packs/college-of-embers/pack.json` and point your editor at
`schema/pack.schema.json`. Import packs in the **Packs** tab (`.json`, or `.zip` with `pack.json` plus images).
To publish one, see [docs/PUBLISHING.md](docs/PUBLISHING.md); for whole game systems, [docs/SYSTEMS.md](docs/SYSTEMS.md).

Whoever creates, imports or shares a pack is responsible for its content. Weaver doesn't provide or check any
content beyond the bundled SRD packs. To report content in this repository, see [SECURITY.md](SECURITY.md).

## Develop

You need Node 22+. For the desktop app, also Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/)
(on Nix: `nix develop`).

```sh
npm ci
npm run dev             # the app in your browser at http://localhost:1420
npm run tauri dev       # the desktop app

npm test                # unit tests
npm run typecheck
npm run validate:packs  # check the bundled and example packs like the app does
npm run schema          # regenerate schema/pack.schema.json
npm run build:pages     # website build (dist/), as deployed to GitHub Pages
npm run build:portable  # the whole app in one HTML file (dist-portable/Weaver.html)
npm run sign            # registry maintainers: sign packs (see docs/PUBLISHING.md)
```

Design and internals: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Maintainers: [docs/MAINTAINING.md](docs/MAINTAINING.md).

## Contributing

Bug reports, packs, translations and code are all welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md). Questions go to [Discussions](https://github.com/WeaverCom/Weaver/discussions);
help is in [SUPPORT.md](SUPPORT.md). Translators: [docs/TRANSLATING.md](docs/TRANSLATING.md).

## Legal

Code: [GNU AGPL-3.0-or-later](LICENSE). You may use, study, change and share Weaver, also commercially, as long as every copy and every modified version, including one offered as a website, stays under the same license with its full source available. Includes material from the System Reference Documents 5.1 and 5.2.1 by Wizards of the Coast
LLC, licensed under CC-BY-4.0. Weaver is an independent project. It is not affiliated with, endorsed or sponsored
by Wizards of the Coast or D&D Beyond. "Dungeons & Dragons" and "D&D" are trademarks of Wizards of the Coast LLC;
Weaver uses no logos or artwork of theirs. Vow and Thread is based on
Ironsworn (found at www.ironswornrpg.com), created by Shawn Tomkin, and licensed for our use under the Creative Commons
Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/); it is not an official Ironsworn
product. Full notices for third-party material: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
