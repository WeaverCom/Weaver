# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security
- The desktop app can now only read and write files and folders you pick in a system dialog (a file you
  save, a sync folder, a shared campaign folder), and keeps access to those after a restart. Before, it could
  reach anything in your home folder. A sync folder chosen with an older version asks you to pick it again
  once ("Reconnect").
- The desktop app's security policy now also blocks plugins, frames and form submissions, like the website's.
- A new check in CI (`npm run audit:network`) fails if code that talks to the network appears anywhere except
  the known places (your AI provider, your own Firebase, registries you add, the update check), if anything
  but your own Firebase gets requests that write to a server, or if the desktop app gains sockets or HTTP
  libraries. Weaver listens on no port and exposes no endpoint.

### Changed
- The character's story (backstory, personality, goals) is now a Story page in the Notebook. Every notebook
  has one; it can be renamed and moved but not removed. Add sections of your own to it (a rival, a secret,
  family), which also show on the Sheet.
- Joining a campaign adds a section named after it to the Notebook (quests, people, places, a session log,
  campaign notes); those pages can't be removed while the character is in the campaign. Leaving or switching
  moves the character's own pages to "Previous campaigns"; what came from the GM (their quests, people and
  places) stays with the GM. Characters saved by this version open only in this version or later.
- The Sheet shows the Appearance portrait next to the character's name.
- Characters can have a nickname, shown beside their name.
- A Party page in the campaign's Notebook section: what you call each party member and how you feel about
  them (each kept to you and the GM, shared with them, or with the whole party; kept to you and the GM by
  default, and then it never leaves the GM's device), plus notes, items, gold, healing, Heroic Inspiration
  and the Help action to send them. The receiver takes or turns down what's sent; an item or gold leaves your
  inventory when you send it and comes back if it's turned down. What others call you stays hidden until you
  choose to see it. Play shows what's waiting and quick help for allies. Everything travels through the
  GM's device, so it arrives when the GM's Weaver syncs.
- The world graph shows the party and the ties between them, only as far as each player may see; the GM
  sees all, and "See as" shows what one character sees.
- Putting a character that already plays in one campaign into another asks whether to make a copy (a
  separate character for the new campaign: same build and story, its own play and notebook) or move it.
  This includes the GM's "Add one of your characters", which used to put the same character in two
  parties. Character lists and the banner show the campaign a character plays in.
- Advantage and disadvantage also apply to the dice bag: two dice are rolled and the higher (or lower) kept.
- Notifications have a close button.
- Session log entries read like a page, with people and places as pills; Edit turns an entry back into text.

### Fixed
- Syncing your devices through your own Firebase no longer fails with "too big for Firebase (over 1 MB)":
  a character or campaign with large pictures is split over several documents. Weaver 0.3 and earlier don't
  see the split copies (and never overwrite them); update every device to get them.
- Campaigns synced through the GM's Firebase no longer fail with "The campaign is too big for Firebase": a
  campaign with maps, or a character with a big portrait, is split the same way. **GMs: copy the security
  rules from Weaver again and publish them** (Firebase → Firestore → Rules); until then, big campaigns and
  characters say so when they sync. Players on Weaver 0.3 and earlier don't receive split campaigns or
  characters until they update.
- Stopping sync with your own Firebase and connecting it again no longer leaves your data there unreadable
  ("can't be read with this device's key"): the key is kept and used again. If data there can't be opened
  (saved with a key no device has any more), Weaver offers to replace it with this device's data.
- Keyboard and screen-reader users no longer lose their place: when the control in use goes away (creating a
  campaign opens it, a dialog closes onto a new page) focus moves to the page's heading, and when it turns
  off (Take damage once the amount is used) focus goes back to the field before it. Confirmation dialogs give
  focus back to the button that opened them.

## [0.3.0] - 2026-12-21

### Added
- Everything Weaver saves (characters, campaigns, packs, backups, character, campaign and GM transfer files)
  carries a format number, and each change to how it's saved comes with an upgrade step, so files from every
  earlier version keep opening (the tests open real files of every kind saved by 0.1.0 and 0.2.1). Something
  saved by a newer Weaver is never opened as if it were current: an older Weaver leaves it untouched, never
  saves or syncs over it, and says to update. This covers the sync folder, your own Firebase, campaign sync,
  backups, packs and every kind of file.
- Password protection (Settings → Password), off by default. Your characters, campaigns, notes, assistant
  chats, identity and your own packs are stored encrypted, and Weaver opens to a lock screen. Turning it on
  takes three steps: save a backup first (suggested), choose a password, then keep a recovery code that opens
  your data if you forget the password. Weak passwords are refused with a hint as you type, and you're warned
  never to reuse one that matters elsewhere. Your sync folder or Firebase and your backups are sealed with
  the same password, so another device joins by typing it. "Lock now", "Change password", "New recovery
  code" and "Turn off" are in the same place. Nobody else, including the Weaver project, can open your data.
- Notebook: drag pages and sections in the list with the mouse, onto the edge of a row to go before or after
  it, or onto a section to go inside.
- What the GM hands out lands in the character's equipment by itself, with a note saying what came and the
  new rows lighting up in Play → Equipment. The GM's list shows "received" or "on its way".
- Items with charges (wands, staffs, rings…) show them as uses in Play, back on a long rest when the item
  says so; you can give any item your own number of charges in Build. Potions, scrolls, ammunition and food
  have a "Use one" button that lowers the quantity.
- A warning when a background gives nothing to play with (no feature, skills, tools, ability increases or
  feat), when you pick one and when you make one in the Workshop.
- The assistant helps in the Workshop too (the Assistant button there). It reads your packs and rulesets,
  knows the exact format of every kind of entry, and can set up new packs, new rulesets (variants or
  your own game systems), entries and pack details. Every change is a card you apply (or "Apply all");
  nothing changes before that, only your own Workshop packs can be changed, and private packs are never
  read. Each proposal is checked first, and the assistant gets the problems back to fix them.
- New rulesets from the Workshop ("New ruleset"): change a ruleset you have (it builds on it, so all of
  its packs keep working, and you add your own content and choose where ability increases come from), or
  make your own game system from a starting shape (six stats and a d20, 2d6 with outcomes, percentile
  skills, a dice pool, or blank) and change every part of it. New characters can pick it right away, and
  the pack that defines it has a card to rename it or change what it builds on.
- The Workshop saves as you type: entries a moment after each change (once they have no errors), and the
  pack's details too. "Undo changes" brings an entry back to how it was when you opened it.
- In the combat tracker, clicking a fighter's name (or its info button) opens a pop-up with what it can
  do: its stat block's traits and actions, what you wrote about it in the world, and your notes for the
  fight. A foe added by name can be given a stat block from the compendium there. "Make an NPC" and the
  notes moved into the pop-up, so each row is shorter.
- In the Relations view, double-click an entry and then click another to relate them, naming the
  relation in place.
- An entry's colour can fill its whole button, in the World list and the Relations view ("Fill the button"
  in the colour menu), with text that stays readable on it.
- In the Relations view, the "inside" lines now point from an entry to the one that holds it and say
  "inside", so a district inside a city inside a region reads at a glance.
- World entries can have a colour (the theme's or any) and your own tags. The colour shows in the list
  and the Relations view; tags filter the list from the "Show" menu and are never shared with players.
- Making entries inside entries is quicker: a + beside each entry in the World list (and on the entry
  itself) makes one of the kind picked inside it, entries can be dragged onto each other, and a map pin
  or region can make its own new entry, placed inside the map's entry.
- More suggested kinds for a new world: NPCs, Bosses, Allies and Creatures under People; World maps and
  Battle maps under Maps; Quests; Magic items under Items; History and lore. Existing worlds can add the
  ones they're missing from the kinds button next to the filters.
- Prepared fights: in a campaign's Combat tab, GMs set up fights ahead of time (foes from the compendium,
  the world, or just a name, with how many, hit points and AC) and load one into the tracker when it
  begins, with or without the party. During a fight, a prepared fight joins as reinforcements. The
  tracker's list can be saved as a prepared fight. Prepared fights never leave the GM's device.
- World entries can sit inside each other (a district in a city in a region): the entry list is a tree,
  each entry shows where it is and what's inside it, and players see a revealed entry inside its nearest
  revealed parent.
- Relations between world entries ("works for", "ally of"), each with its own visibility, and a
  Relations view that draws the entries and their links as a web you can zoom, move and rearrange.
- A Maps view: zoom and move around any entry's picture, drag pins, and open a pin's entry; a pin whose
  entry has its own map opens that map. Pins can also show where a party member is, or be a coloured
  marker with an icon.
- Maps fill the whole window with one button, with their tools floating over them: draw regions
  (linked to world entries) and routes, write text on the map, paint fog of war that players can't see
  through, and measure. A map's scale gives distances and travel days; a square or hex battle grid holds
  the fight's tokens, which the GM moves and players see. Maps can have levels (floors of a tower, depths
  of a dungeon). A side panel lists everything on the map (searchable) and switches layers on and off.
  Every pin, region, route and text has its own visibility.
- Kinds of world entry can have sorts: Places can hold Regions, Cities, Districts, Locations and Dungeons,
  People can hold Creatures. Filtering on a kind shows its sorts too, and the GM manages kinds (and adds
  the suggested ones to an existing world) from a button next to the kind filters.
- "Show players": the GM shows a map, and each player's app opens it full screen and follows the GM's
  changes every few seconds while it's open.
- "Hide all" in the World tab keeps the whole world and every handout from players while the GM prepares.
  Handouts have their own eye, and new ones start hidden. The world's entry list can show only hidden
  entries, or only those shown to players.
- The compendium shows who can use a spell: the classes whose list holds it, subclasses and features that
  cast or pick from those lists, and subclasses, species and feats that give it (with the level). It's
  all read from the packs' data, so classes and spells from any book show up too. When browsing spells,
  a class filter shows only the spells that class can use, and a class's page links to them.
- The desktop app updates itself: it finds a new version, downloads it in the background and installs it
  when you restart. Your characters, campaigns, packs and settings stay where they are. The portable file
  says when a new version is out. Settings → Updates has a "Check for updates" button and a switch to turn
  automatic checks off (not recommended); with them off, a small reminder appears in the side bar after a
  week without a check.

### Changed
- Story flags are now called story milestones, with their own icon, so "Flag" only means reporting a
  problem with an entry.
- A woven look: the character's header is an indigo banner with a gold thread, carrying the name, coat of
  arms and main numbers. The start screen uses the same banner. The page background is a faint linen weave.
- Build steps are joined by a gold thread through the steps that are done, and loose stitches where they
  aren't yet.
- The woven look runs through the whole app: page titles sit on a gold selvedge, dialogs carry a gold thread
  along the top, the chosen tab has a gold thread under it, hit points are a length of twisted yarn, and the
  Actions, Bonus actions and Reactions columns in Play have their own coloured edge. Panels lie flat
  (no shadow under every card), Help topics read like the Build steps, and labels are no longer in capitals.
- Denser decoration: a running stitch just inside the edge of each main panel, and a stronger weave in the
  side bar, the banners and the page background.
- Phones: Build, Sheet and Play move to a bar at the bottom of the screen. The character header is more
  compact, the floating Undo is a round icon, and the dice button is smaller.
- In Play, tapping an ability opens a pop-up with its full description, uses and rolls.
- Rows of tabs that don't fit scroll sideways on their own, fade at the edge that has more, and keep the
  chosen tab in view (on phones they wrap onto more lines instead).
- Settings shows one section at a time (Appearance, Language, Assistant, Sync, Backup, Updates, About), picked
  from a list beside it, or from a row of tabs on phones, with shorter explanations.
- Less scrolling, more of the screen used: the content area is wider; long page introductions show two lines
  with "Read more"; in Play the banner is slimmer and the hit points and numbers take less room; spells are
  short cards whose full text opens in a pop-up; on wide screens the sheet and the Features list use two
  columns.
- Settings → Appearance is split in two: the look (light or dark, palette, accent, corners, animations) and
  Reading comfort (font, text size, spacing, contrast).
- Build: Background is its own step after Species, so it can't be missed. The step count only counts steps
  you have actually done.
- On a computer the page itself no longer scrolls: every screen fits the window, and only its own areas
  (a Build step, the Play sections, the sheet, a page's content) scroll inside. Build is one panel with the
  step's title at the top and Back, Undo and Next always at the bottom. The banner is a single row; the six
  numbers left it (they're on the sheet and in Play). "Show content from other editions" moved to the ⋯ menu,
  and "In a hurry?" became a Quick build button on the first step.
- Play on very wide screens: hit points and numbers stay in a column on the left, and the sections fill the
  rest. Columns of actions and spell cards follow the space they get, not the window.

### Fixed
- Text cut short with "…" now says there's more: a trait in the overview ends with "more", what didn't fit
  is named at the bottom with "Show all", "Read more" appears whenever text is actually hidden, and two-line
  summaries show their full text on hover. "More about" shows each trait's whole text.
- Converted books: entries that copy one from another book (some backgrounds and subclasses) get everything
  they copy plus their own additions, instead of coming out empty. Skill names keep their
  capitals ("Sleight of Hand").
- Phones: the bottom bar fits Build, Sheet, Play and Notebook; rows of tabs wrap onto more lines instead of
  hiding some past the edge; the floating Undo sits in the left corner and hides when there's nothing to undo,
  so it no longer stacks over the dice button; attack notes sit under each attack's name; equipment rows and
  the campaign's connection note no longer squeeze their text to a word a line.
- Foes added to the combat tracker before the fight starts are no longer sent to players; they see the
  fight once the GM starts it.
- Play no longer makes the whole page scroll sideways on a phone.
- The floating Undo no longer covers the last button on a page.
- Settings → Appearance: "Follow system", "Always light" and "Always dark" are no longer cut off on phones.

## [0.2.1] - 2026-12-11

### Fixed
- The portable `Weaver.html` shows its tab icon (it pointed at files that don't exist next to a single file).
- A disabled Undo button is no longer see-through over the page behind it.

## [0.2.0] - 2026-12-10

The first version published with downloads. Version 0.1.0 was only ever a draft release.

### Added
- Adjustments: your own limited uses (a number, the proficiency bonus or an ability modifier; back on a Short
  or Long Rest, or by hand). They show in Play with the others. Your own features and attacks can be edited.
- Customize: rename any part of a screen, and pick any colour as a character's accent.
- Settings → Appearance: an accent colour for the whole app, sharp or round corners, and animations always off.
- Campaign rules: the GM can limit how hit points grow (including a new "full hit die" house rule) and set the
  carrying-weight rules for every character.
- Printing: an option to print features by name only, for a much shorter sheet.
- The assistant speaks as Weaver's companion, a hooded and slightly silly occultist who still explains rules
  plainly, with an animated avatar and formatted replies.
- The assistant panel and Settings say that AI replies come from the model you chose, can be wrong, and aren't
  filtered by Weaver.
- Releases include a software bill of materials (CycloneDX) and signed build provenance:
  `gh attestation verify <file> -R WeaverCom/Weaver`.
- Translations live in standard JSON files that translation tools such as Weblate can edit; see
  docs/TRANSLATING.md.

### Changed
- The website moved to https://weavercom.github.io/. The old address redirects there, and your saved
  characters and campaigns come along.
- The website updates only after all tests passed on the new version.
- Printed sheets no longer show the browser's header and footer (address, date, page numbers) or
  notifications, and use a layout made for paper.
- The backup reminder is one line, can be closed, and goes away sooner.
- Screen readers: the ability modifier and status dots are announced correctly.

### Fixed
- Settings and other screens could scroll far past their content.
- "score", "save", "save DC" and "spell attack" on the sheet weren't translated.

### Security
- The tool that signs community packs creates its key file in one step, so the path can't be swapped between
  the check and the write.

## [0.1.0] - 2026-12-07

The first public version.

### Added
- Website build for GitHub Pages, with a Content-Security-Policy. It works offline and can be installed as an app.
- Settings → Backup: save and restore characters, campaigns and your own packs in one file. The website says where
  data lives on the first visit and asks the browser to keep it.
- Compendium search on the Play screen and in campaign Combat, Party, World, Loot, Handouts and Sessions, with
  actions (add to the fight, put a condition on a combatant, add to the loot or the world, share as a handout).
- Combat: timed conditions that wear off by themselves, conditions you can click to read, GM-only notes per
  combatant, several copies of a creature at once, and a bar of pinned rules.
- Rulesets describe how to expand them: which kinds of entry an expansion may hold and the steps to write one
  (`manifest.authoring`). The Workshop follows it, and templates follow the edition.
- Pack checks: references into packs not listed under "Builds on", or made for another ruleset.
- Settings → About and legal, including a notice that Weaver was built with a lot of AI help and what that means.
- Community and security files, CI, CodeQL, dependency review, OpenSSF Scorecard, Dependabot and release builds.
- Remove the newest level (Build → Class), with everything only that level allowed.
- Undo everywhere: floating in the corner (above the dice button in Play, above the tray when it's open),
  always visible, and kept when the page reloads.
- A new logo: an eye whose pupil is the infinity sign.
- CI checks the bundled packs against the official SRD documents, and scans every main screen for
  accessibility problems (WCAG 2.1 AA) in light and dark.

### Changed
- The bundled SRD packs were checked against the official SRD 5.1 and 5.2: rulebook text that isn't SRD
  material was removed, and the SRD's own tables and wording restored.
- "GM" (Game Master) instead of "DM" everywhere; Portuguese says "Mestre".
- Gold colors meet WCAG AA contrast in the light palettes.
- The website loads about 40% less code at first: the AI libraries load only when the assistant is used.
- Weaver is now licensed under the GNU AGPL-3.0-or-later. Contributions need a DCO sign-off.
- Interface wording refers to "5th Edition" rules.
