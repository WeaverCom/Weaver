# Weaver architecture

Weaver is a local-first character builder for 5th Edition fantasy games. It has three parts:

1. **Builder**: characters, rules helpers, level-up flow.
2. **Content packs**: all game content (classes, subclasses, species, ...) comes from data-only packs. There are official packs and community packs.
3. **Assistant (optional)**: an AI agent that explains rules and recommends options from the character's mechanics *and* story. It uses the user's own API key.

## Principles

- **Local-first.** Characters, packs and settings live on the device (IndexedDB inside the Tauri webview). There is no Weaver server and no account.
- **Connecting is the user's choice.** Devices sync, and campaigns connect, through a folder or a Firebase project the user owns (`platform/syncFolder.ts`, `platform/firebase.ts`). What goes there is sealed first (`core/seal.ts`). For an evening in one room, devices connect to each other instead, with no server (`platform/table.ts`).
- **Content is data, never code.** Packs can't run anything. This is the main security boundary.
- **The assistant is grounded.** It only recommends what the enabled packs contain, and it can't change the character; the user applies choices.

## Licensing

The **SRD** (5.1 / 5.2, CC-BY-4.0) is bundled with Weaver, as the 2014 and 2024 core packs. The SRD has only one subclass per class (e.g. College of Lore for bards). Everything else comes from packs the user imports, such as homebrew or third-party content. Each pack declares a `license` and, when required, `attribution`, and the app shows both.

### Where the core data comes from

A maintainer-only script generates `packs/srd-5-2/pack.json`. **`npm run srd-audit` (run by CI) compares both bundled packs with the official SRD PDFs** and fails if they gain text that isn't SRD material (book passages, setting names, references to other books, the "DM" trademark); a regenerated pack must pass it before it can be merged.

- Classes, subclasses, species and backgrounds come from 5e-bits/5e-database (2024 SRD data, MIT). The build cross-checks Weaver's spell slot tables against this dataset's per-level tables and fails on any mismatch.
- Feats, optional features, spells, items (weapons, armor, gear, magic items) and conditions come from the community data format, **only entries flagged `srd52`**, renamed to their SRD names (the SRD leaves out the wizards' names some spells carry in the books). Non-SRD data is never put in the core.
- `scripts/srd-overlay.json` adds Weaver's own playstyle hints.

### User imports (expansions)

Users who own expansion content can load **their own** JSON data files (a common community format) in the Packs tab. The same converter (`src/core/formats/communityData.ts`) runs on the device and creates a **private** pack. Entries already in the SRD are skipped. Weaver never ships, downloads or uploads this data, and private packs must never be publishable through the marketplace.

Supported: optional features (`optionalfeatures.json`: invocations, metamagic, maneuvers, runes, arcane shots, infusions), classes and subclasses (`data/class/*.json`), species (`races.json`), backgrounds, feats, spells (+ `spells/sources.json` for class lists), items, base items, conditions and languages (`languages.json`).

Conversion rules (`src/core/formats/communityCharacter.ts`):
- Entries marked `reprintedAs` are skipped (a newer version exists); among same-named entries, 2024 versions win. Older expansion content without a newer version is kept as legacy content.
- Anything already in the core (same kind and name) is skipped, so core entities are never duplicated.
- Subclasses attach to the core class when it exists (a bard college in a user's file becomes a `srd-5-2:bard` option) and only subclasses built for the 2024 class version are used. `_copy` inheritance and feature references (`refSubclassFeature`) are resolved.
- Each entry is validated on its own: entries that don't fit (sidekicks, a few non-standard classes) are left out and listed in the import summary instead of failing the import.
- A language that a species, background, class feature or feat in the import gives, and that neither the core nor the files describe, gets an entry of its own (exotic in 2014, rare in 2024), so it's in the compendium and on offer.
- Ids are unique across the pack; on a name clash (feat and background "Athlete"), the background gets a `background-` prefix so background feat links keep working.

## Layout

```
src/
  core/            pure logic, no I/O (unit tested)
    schema.ts      pack format (zod) - single source of truth
    registry.ts    merges enabled packs, resolves `pack:id` refs, checks deps
    character.ts   character model, level-up, pending choices, rules helpers
    importPack.ts  safe import of untrusted .json / .zip packs
    tables.ts      random tables: rolling, and reading them from plain text
    difficulty.ts  how hard a fight is, from a rule's `fightGuide` (the numbers live in packs, never here)
    shops.ts       shops: paying, stock (each purchase is noted on the character; the board carries what's sold)
    rollLog.ts     the party's rolls, from the characters' logs; the GM's secret ones never leave their device
    worldCalendar.ts  the world's own months, moons, events and timeline (schedule.ts is about real dates)
    livingWorld.ts what moves while days pass in that calendar: schemes, weather, and the list of what changed
    tactics.ts     how a foe fights in three steps, suggested from its stat block
    gmRecords.ts   the shapes of the GM's tools below; what's GM only is emptied in campaign.ts (NOTHING_OF_THE_GM)
    scenes.ts      the story, scene by scene: what to read out, who's there, its fights and handouts
    adventure.ts   a campaign as a pack others start from: two lists say what may travel, and private packs' content never does
    prepare.ts     who may turn up next session, and the draft of "Last time on…"
    rumours.ts, secrets.ts, standing.ts  what people say, clues left to find, what factions think of the party
    travel.ts      a journey on a map with a scale, a day at a time through livingWorld.ts
    downtime.ts    free days: plans are kept on the characters, results go out when the days have passed
    fightEvents.ts what happens in a fight, and who joins it, at a given round
    keepsake.ts    a character's story in chapters, for printing
    testBench.ts   sample characters made with a pack, and what breaks
    soundscape.ts  the GM's sound scenes: catalogue, credits, amounts (played by ui/sound/engine.ts)
  agent/           optional AI assistant
    types.ts       provider-neutral contracts
    tools.ts       read-only tools over character + registry
    prompt.ts      static system prompt
    providers/     one adapter per provider
  storage/db.ts    IndexedDB persistence
  ui/              React views
packs/srd-5-2/     bundled official pack (SRD sample)
packs/vow-and-thread/  bundled game with its own system (docs/SYSTEMS.md)
examples/packs/    example community pack (template for authors)
schema/            generated JSON Schema for pack authors (npm run schema)
src-tauri/         desktop shell (Rust); hosts the webview only for now
```

## Content packs

A pack is `pack.json` = `{ manifest, content[] }` (see `src/core/schema.ts` and `schema/pack.schema.json`). It can be zipped together with images (`.png/.jpg/.webp`).

- **Ids** are slugs. Entities are addressed as `packId:entityId`, so two packs never collide.
- **Extending other packs**: a subclass sets `classRef: "srd-5-2:bard"` and the pack declares `dependencies: { "srd-5-2": "0.1.0" }`. The registry rejects missing or too-old dependencies and dangling refs.
- **Playstyle hints** (`roles`, `complexity`, `themes`) on subclasses are optional, but they help the assistant make good recommendations.
- **Rulesets**: `5e-2014` and `5e-2024` are separate. Characters carry a ruleset and only see content from packs that fit it (one registry per ruleset; see Rulesets below).

### Marketplace tiers

| Tier | Where it comes from | Trust signal |
|---|---|---|
| Official | Bundled with the app (SRD) and, later, an official registry in this repo | Shipped in the binary; later signed with the project's Ed25519 key |
| Community | Any external registry or a file someone shares | None. Shown as "Community" with the SHA-256 to compare |

**Registry format** (implemented in `src/core/registryClient.ts`; see `docs/PUBLISHING.md`): a registry is a static `index.json` hosted anywhere (GitHub, a CDN), so it is free to run and anyone can host one:

```json
{ "format": "weaver.registry", "version": 1, "name": "My Homebrew Hub", "packs": [
  { "id": "college-of-embers", "version": "1.0.0", "name": "...", "url": "https://.../college-of-embers-1.0.0.zip",
    "sha256": "...", "license": "CC-BY-4.0", "signature": "optional ed25519 sig over sha256" } ] }
```

The user adds registry URLs under Packs → Registries. The app downloads a pack, checks its `sha256` against the index, then runs the normal safe import. A pack becomes "official" when it is accepted into the official registry and signed. The app verifies signatures against public keys built into the app.

### Pack security

Community packs are untrusted input. Defenses, most of them in `importPack.ts`:

| Threat | Defense |
|---|---|
| Code execution | Data only: JSON is parsed and schema-validated. Nothing is eval'd, imported or rendered as HTML. Tauri CSP blocks inline and remote scripts. |
| Zip bombs / huge files | Caps on file size, unpacked size (declared and real) and number of entries. *Limitation:* fflate unpacks allowed entries in memory; move unzip to Rust with streaming caps if this becomes a problem. |
| Path traversal | Entries with `..`, absolute paths, drive letters or backslashes are rejected. Assets are kept in memory/IndexedDB, never written to arbitrary paths. |
| Unexpected files | Only `pack.json` and images are allowed. |
| XSS through text | All pack text and assistant replies are rendered as plain text. |
| Tampering in transit | SHA-256 shown on import and checked against the registry index; signatures for official packs. |
| Markup that could run (scripts, iframes, `<img src>`, event handlers, `javascript:` / `data:text/html` links) | `packSecurity.ts` scans every string of the raw JSON before the schema sees it. These **block** the import (packs, character files and campaign files). The official packs scan clean, so ordinary rules text is never caught. |
| Object attacks (prototype pollution) and nesting bombs | Keys `__proto__`, `constructor`, `prototype` and nesting deeper than 40 levels block the import. Entry count and node count are capped. |
| Text that lies | Direction-changing and invisible characters, control characters, web links and markdown images are **flagged** in the review screen (not blocked), so the user decides. |
| Disguised pictures | Assets are identified by their bytes (PNG, JPEG, WebP only), must match their extension, may not hide script-like text (polyglots), and have size and pixel caps. Embedded portraits and maps must be real `data:image/...` URLs. |
| Impersonation | A downloaded pack can't take the official `srd-` ids (only a pack verified by a trusted key can); `local-` ids are only for private packs made on this device; names that claim to be official or verified are flagged. |
| Plain-http registries | Registry downloads must use https (localhost excepted), and still need the right SHA-256 and, for Official, a signature. |
| Packs installed before these checks | Packs → "Check installed packs for problems" runs the same scan over everything already stored. |
| Prompt injection via pack text | Assistant tools are read-only. The system prompt treats tool results as data. The user applies all changes. |

## Rules as data (for pack authors and the player)

Rules code never checks for a specific class, feat or item. Packs (and the player's custom data) describe effects with a few building blocks; the engine reads them:

| Building block | Where it lives | Example | Read by |
|---|---|---|---|
| `modifiers: [{ target, value, op?, max?, when?, ability?, skill? }]` | features, traits, feats, optional features, items, inventory entries, `custom.modifiers` | Ring of Protection `{ac +1}`, `{save +1}`; Archery `{attack +2, when: {attack: "ranged"}}`; Alert `{initiative, value: "proficiency"}`; Aura of Protection `{save, value: {ability: "cha", min: 1}}`; Amulet of Health `{score, ability: "con", value: 19, op: "minimum"}`; Improved Critical `{critical, value: 1}` | `src/core/modifiers.ts` → ability scores, AC, saves, initiative, speed, skills, attacks, critical hits, damage, spell DC/attack, HP |
| `proficiencies: { armor, weapons, tools, saves? }` | features, traits, feats | Slippery Mind `{saves: ["wis", "cha"]}` | the sheet, attacks, saves |
| `weaponStyle: { die, ability, unarmed, weapons }` | features | Martial Arts: a die for each level, Dexterity, simple melee weapons | attacks, while no armor or shield is worn |
| `halfProficiency: { abilities, roundUp, initiative }` | features | Jack of All Trades | skills, initiative |
| `dice` | features | Sneak Attack, for each level | roll buttons in Play |
| `acFormula` | features | Unarmored Defense `10 + DEX + CON` | AC options |
| `armor` / `weapon` | items | Chain Mail `{heavy, 16}`, Longbow `{martial, ranged, 1d8 piercing, 150/600}` | AC, attacks |
| `weapon.ammo`, `armor.strength`, `armor.stealthDisadvantage` | items | Longbow `Arrow`; Plate Armor `15`, `true` | ammunition in Play; speed; Stealth rolls and the sheet |
| `masteries: { count, kind? }` | features, feats | Weapon Mastery `{count: 2, kind: "melee"}`, or a count for each level | the "Weapon mastery" step in Build; attacks |
| `levelGrants: [{ level, grants }]` | classes, subclasses | Bard `{2: expertise 2}`, `{9: expertise 2}` | skill Expertise limit, extra skill pick slots |
| `grants` | feats | Skilled `{skills: 3}` | skill pick slots |
| `grantedSpells: [{ level, spells, kind, variant?, uses? }]` | classes, subclasses, species, feats | Life Domain spells; Drow lineage spells; Hunter's Mark with `uses`, its casts without a slot | "always available" spells (don't count against limits) |
| `spellChoices: [{ level, count, spellLevel, listRef, uses? }]` | classes, subclasses | Mystic Arcanum `11: one level-6 Warlock spell`, ... | extra spell pick slots |
| `optionalFeatureProgression`, `featSlots`, `spellcasting`, `skillChoices` | classes, subclasses | invocations per level, ASI levels, casting tables | option/feat/spell/skill pickers |

Converters fill these from data where it exists and from rules text where it doesn't (e.g. "Expertise in two of your skill proficiencies", "Choose one level 6 Warlock spell ... levels 13 (level 7 spell)"), so imported content works the same as the core. `scripts/srd-overlay.json` fixes the few things the SRD only states in prose. Item attack/damage modifiers apply only to that item; item modifiers apply while equipped and, if the item needs it, attuned.

Weapon proficiency is matched against proficiency **text**, so "Martial weapons", "Longswords" and "Martial weapons that have the Finesse or Light property" all work without code.

## Character sheet and customization

- `src/core/sheet.ts` `deriveSheet(character, registry)` builds the whole sheet as plain data: header, abilities and saves, combat (AC, HP, initiative, speed, hit dice, passive Perception), skills, spellcasting, features grouped by source, proficiencies, story, notes. It knows no specific class or book, so pack content (core, community, private imports) appears automatically.
- **Rules as data, not code.** AC reads structured armor data on items (`armor: {type, base, bonus}`) and `acFormula` on any feature or trait (Unarmored Defense, Draconic Resilience...). Converters detect these from rules text, so imported classes get them too. The best AC option is used unless the player picks one.
- **Languages** are entries of their own (`kind: "language"`: category, script, typical speakers). Traits, features, backgrounds and feats give them by name with `languages: { fixed: [...], choose?: { count, from, fromCategories } }`; `rulesetInfo.languages` (or the built-in ruleset) says what everyone starts with. The character keeps only what was chosen (`languages.picks`), and `src/core/languages.ts` works out the rest. A place in a campaign's world can have a language (`language` on its entry; places inside it share it unless they have their own): characters who spent their background there always speak it, besides what they choose.
- **User customization** lives on the character (`custom`): extra features/traits, proficiencies (armor, weapons, tools, languages, saves), modifiers (same format as packs), custom attacks and notes. The **inventory** holds pack items or fully custom items with quantity, equipped, attuned and per-entry modifiers ("+1 Longsword" = Longsword + attack/damage modifiers). Everything feeds the derived sheet.
- **Shape migrations** (`migrateCharacterShape` in `character.ts`) run on every load and import, so stored characters keep working when the model changes (e.g. old armor/shield fields became inventory entries; old bonuses became modifiers).
- **Sections** (`src/ui/SheetView.tsx` `SHEET_SECTIONS`) are `{ id, title, render(model), isEmpty? }`. Adding a section never touches rules code. Each character stores its own section order and hidden sections; new sections appear automatically for existing characters.
- Print / save as PDF uses the browser print dialog with a print stylesheet (full feature text, no app chrome).

## Character files (export / import)

`src/core/exchange.ts`. One JSON format for a single character or a full backup:

```json
{ "format": "weaver.characters", "version": 1, "exportedAt": "...",
  "characters": [ { ...character } ],
  "packs": [ { "id": "srd-5-2", "name": "...", "version": "1.0.0", "private": false } ] }
```

- `packs` lists the packs the characters reference (found by scanning every `pack:id` ref), never their content. Private packs are listed so the importer can say "re-import your own files"; their content never leaves the device.
- **Versioning:** `MIGRATIONS[n]` upgrades a version-n file by one step; after migrating, characters are validated against the current schema, whose defaults fill fields added later. Version 0 = a bare character object. Files from a newer Weaver are refused with a clear message.
- **Import review:** shows missing or outdated packs, skips unreadable characters, and asks "replace or keep both" when a character already exists.
- **Passwords:** every file saved to pass on (characters, campaign, transfer, pack, backup) goes through `saveShared` in `src/ui/filePassword.tsx`, which asks whether to give it a password; every file opened goes through `openShared`, which asks for it. A file with a password is a `weaver-sealed-file` (`src/core/vault.ts`) around the plain file, so the readers and format versions don't change.
- Saving uses the native save dialog in the desktop app (`tauri-plugin-dialog` + `tauri-plugin-fs`, write permission only, scoped to the path the user picks) and a normal download in a browser.

## Invitations

`core/invite.ts`. A campaign connected through Firebase has a link (and its QR code) that players join with. It carries the campaign's id, name, rules edition, project, encryption key and the GM's public key, and nothing else about it: the rest arrives, signed by that key, once the GM approves the device. All of it sits after the `#`, which browsers never send to a server, and Weaver takes it out of the address as soon as it's read. A link that's cut short is refused, never read in part. Raise `VERSION` there when an older Weaver couldn't read a new link.

Tonight's table is the same sync over a connection between two browsers. `core/tableCode.ts` writes and reads the two codes people scan (what a signalling server would pass on: address, certificate fingerprint, identity key, plus a secret), `core/tableWire.ts` checks both signatures and carries encrypted messages (pictures once, and only the newest campaign when they queue up), and `core/tableHub.ts` makes the GM's device the `CampaignTransport` everyone shares. `platform/table.ts` is the only file that touches WebRTC, and `ui/table/` the screens. Who may change what is still decided in `core/campaignSync.ts`. Rounds with the table (`syncTableNow` in `ui/campaignSync.tsx`) run on every change and merge with whatever was saved meanwhile. `iceServers` stays empty: `npm run audit:network` fails on a STUN or TURN server.

On the battle map, players act through their own character (`core/battle.ts`): their last move, one area and the damage they send travel in `Character.battle`, and the GM's device applies them (`applyMoves` as characters arrive, `takeHit` when the GM accepts). A move counts once, by its time; what the GM answered is kept in `Combat.answers`. The areas players see come from the GM's copy (`Combat.areas`), with their own on top at once (`withOwnActs`). `ui/world/Battle.tsx` has the screens of both sides, and `MapStage` only knows what may be dragged or picked.

A campaign can be played without a GM (`Campaign.story.on`). Its owner is still its `dm` in every technical sense (it's their copy that syncs), but the campaign opens on a Story page (`ui/Story.tsx`): the oracle, scenes, people and twists come from `core/oracle.ts`, fights that fit the party from `core/fightDraft.ts`, and villains are schemes with secret steps, moved on by `core/livingWorld.ts` when scenes take time. `core/foeTurn.ts` plays a foe from its stat block: it only returns a proposal, which the tracker carries out when someone accepts it. Any GM can use it.

## Assistant

- **Bring your own key.** The user enters a provider API key in Settings. Requests go straight from the webview to the provider (`dangerouslyAllowBrowser` in the Anthropic SDK is fine here: the key belongs to the user and stays on their device). Usage is billed to the user. The key is stored in the OS keychain through a Tauri command (`src-tauri/src/secrets.rs`); if no keychain is available it falls back to app storage, and Settings says so.
- **Provider-neutral core.** `AssistantProvider` / `AssistantSession` in `agent/types.ts`. Each adapter owns its native history and tool loop, using that provider's official SDK. Tools and the system prompt are shared.
- **Claude adapter** (`providers/anthropic.ts`): SDK tool runner (`client.beta.messages.toolRunner` + `betaZodTool`), default model `claude-opus-5-5` (user can change it), `effort: medium`, prompt caching on the static system prompt and tools, server-side refusal fallback (`fallbacks: "default"`), capped tool iterations, abort support.
- **Tools** (read-only): `get_character`, `list_pending_choices`, `list_subclasses`, `get_content`, `search_content`.
- **Example flow:** "I leveled up as a bard, which college?" → the model calls `get_character` (reads level 3 and the backstory) → `list_pending_choices` (needs a subclass; options from enabled packs) → `list_subclasses` → compares e.g. Lore vs. Embers on mechanics and story fit → recommends one. The user picks it in the UI.

## Rulesets

`src/core/rulesets.ts`. A pack declares `manifest.ruleset` (any id) and optionally `compatibleWith`; each character has one ruleset and only sees packs that fit it (one content registry per ruleset). Edition differences are flags on a ruleset definition (e.g. `abilityIncreases: "background" | "species"`), plus data in packs (caster type `half` vs `half-floor`, `preparedFormula`, species `abilityBonuses`, feat slots...). Known: `5e-2024` (core: SRD 5.2) and `5e-2014` (core: SRD 5.1). Unknown ids (a future revision, a homebrew system) work with the newest rules as defaults; adding a revision = one definition + its core pack.

A game that isn't 5e has no definition in the code: its pack holds a `system` entry (docs/SYSTEMS.md) and says the rest. Vow and Thread, bundled with Weaver, is one, and nothing in the code knows it by name except the list of bundled packs (`scripts/build-constants.ts`, `src/App.tsx`). Its rules come from an openly licensed System Reference Document; `src/core/vowAndThread.test.ts` plays it from the first step to the last and checks that the credit its licence asks for is in the pack, in the game and in `THIRD_PARTY_NOTICES.md`.

The community data format converters take an edition (`2024` prefers 2024 entries and skips reprints; `2014` prefers classic entries and reads the `srd` flag), so the 2014 core, 2024 core and user imports of either edition all go through the same tested code.

## Roadmap

Done:

1. **Core content:** SRD 5.2 (2024) and SRD 5.1 (2014) packs, built from public datasets keeping only SRD-flagged entries: classes, subclasses, species/lineages, backgrounds, feats, class options, spells, items, conditions, languages, creatures.
2. **Imports of the user's own community-format files** (private packs, either ruleset): character options, class options, lineages/subraces, spells, items, languages, creatures.
3. **Builder:** abilities (point buy / array / manual, background or species increases), classes and multiclassing, subclasses, class options, feats at ASI/Epic Boon levels, spells (prepared/known, slots, pact magic, always-prepared, spell choices), skills (choices, grants, Expertise limits), HP, inventory with attunement, attacks, AC from equipment and formulas, modifiers from any source, user customization, level-up wizard over every pending choice.
4. **Sheet and play:** derived sheet with per-character section layout and print/PDF; play mode with HP, temp HP, death saves, slots, per-rest resources, hit dice, conditions, short/long rests.
5. **Compendium** for every kind of content, with stat blocks.
6. **Export/import** of characters (versioned format with migrations).
7. **Pack authoring** (Workshop: templates, JSON editing with live checks, validator, export) and the **publishing guide** (`docs/PUBLISHING.md`).
8. **Registries:** add index URLs, browse, install/update with SHA-256 checks, Ed25519-signed Official packs (`npm run sign`).
9. **Assistant:** Claude and OpenAI-compatible adapters, streaming, conversations saved per character, proposals the player applies with one confirmed click.
10. **Hardening:** API keys in the OS keychain (fallback: app storage, stated in Settings); pack zips unpacked in Rust with real-size streaming limits.

What comes next is in the [issues](https://github.com/WeaverCom/Weaver/issues).
