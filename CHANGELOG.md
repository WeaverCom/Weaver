# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.6.0] - 2027-01-01

### Added
- **Adventures**: start a campaign from a prepared one. **New campaign** offers The Drowned Bell, the adventure that comes with Weaver, and any adventure file you're given, with its ready heroes if you want them.
- **Scenes**, in a campaign's Sessions: the story one scene at a time, with words to read out, your notes, who's there, a button for the fight it may come to and handouts to give the players. The campaign's first page says which scene you're at. Players never see any of it.
- **Find campaigns online**, in New campaign: what other GMs shared, with its rules, levels, players, sessions and language. Weaver finds the packs a campaign needs and asks before adding them. Nothing is fetched until you open it.
- **Make an adventure of it**, in a campaign's ⋯ menu, turns a campaign of yours into a file other GMs can start from. What comes from private packs, your players, session notes and the campaign's connection stay with you.
- **Share online**, in Make an adventure of it: choose only the world or its heroes too, and hand the campaign in on GitHub to be added to the list. Your own packs it needs go along. Packs have it too, in the Workshop.
- **Weaver's online list** is now a place of its own, so what's approved shows up within minutes instead of with the next release. Packs found there have a link to report them.
- **Your hero, your say**: before a hero goes along with a shared campaign, its player is asked. They see exactly what would be shared, can say no, and can change their mind. Weaver asks again if their words, picture or the terms change, and tells the GM where the world still names a hero who stays home.
- **Players act on the battle map**: in their turn they drag their own token (Weaver says how far it is), tap whoever they hit, lay down a spell's area, which picks everyone in it, and send the damage. The GM accepts it with a tap: all, half or none for each. When players may move is the GM's choice.
- **Battle map** in a campaign's Combat: put a fight on any map of your world, or on an empty grid made on the spot, without leaving the fight.
- Tokens on a map can be moved with the arrow keys.
- **Play without a GM**, alone or together: a campaign can open on its story, where an oracle answers yes or no questions, and scenes, people, twists and fights that fit the party are a tap away. Villains follow a plan nobody at the table can read, and it goes on by itself as days pass. Your own random tables, or a pack's, are used when there are some.
- **Foes roll their own turns**, in any campaign: one tap and a foe picks a target, walks there on the battle map, and rolls its attacks or its breath from its stat block. Nothing happens until you accept it.
- **Tonight's table**: playing in the same room, everyone's phone or laptop follows the game at once: rolls, hit points, turns and maps. The GM opens a table, each player scans the code on the GM's screen, and the GM scans theirs. No account, no server and no internet: the devices connect to each other over the Wi-Fi, encrypted, and nobody gets in without the GM's camera seeing their code.
- At the table, a player without a character can **take a hero** the GM has ready.
- **Vow and Thread**, a second game that comes with Weaver: small, about promises, and made to play alone or without a GM. Swear a vow, set out, and see what it costs. It has its own sheet, 40 moves that take you through each choice, 20 talents to pick from and get better at, tables for when you don't know what comes next, and a first adventure, The Silent Well, with two ready heroes. Its rules are based on the Ironsworn System Reference Document by Shawn Tomkin (CC-BY-4.0).
- **More for games of your own**, in the Workshop: rolls against other dice, ways to make a roll, choices after it and rolls that follow it, goals with boxes to fill (a vow, a journey, a fight), tracks that go below 0, and conditions that a roll gives or takes away.
- **Your heroes**, on the page of a story without a GM: each one's sheet is a tap away, the ready ones of an adventure too, and another tap brings you back.

### Changed
- When you're busy on a suggested date you gave a thumbs up, it counts as a thumbs down. It turns back by itself once you're not busy then.
- A character of a game of your own is made one step at a time, long lists of options can be searched and read one by one, and someone unfinished opens where they're made. The GM's summary of such a character shows their numbers, goals and features.
- Text is easier to read on every page: lines of a comfortable length on large screens, long notices split into short paragraphs, tables of sentences that stack on phones, and facts about a species or background that no longer squeeze into a letter-wide column with large text.
- On phones, the bar over the first page says "Weaver" like on every other page, instead of two page names cut short.
- Help is shorter and easier to read, on phones above all: plain steps first, and the rest under titles you open when you need them. Tables no longer squeeze into a phone's width.
- While Weaver opens, its name sews itself and yarn runs out of its ball; a screen or the camera that takes a moment shows the same yarn. The page for when Weaver can't start has a lion and a button to reload.
- After a short or long rest, Weaver asks what's still active: conditions, effects, concentration and switched-on features such as Rage. Each has a switch, already set to the likely answer.
- On computers, Settings, Help, Content packs and the lists of characters and campaigns have a panel at the side in the page's colour, with its creature, like a character's page.
- Settings and Help topics have pictures and are grouped by what they're about, so the one you want is quicker to find. The open one is a tab that runs into the page, beside characters too. Tablets have the list at the side as well, instead of a row that hid most of it.
- Saved formats: characters are format 17, campaigns 13 and packs 5. Weaver 0.5 still reads the first two from other players, without what's new.

### Fixed
- When the browser blocks or runs out of storage, Weaver says so instead of staying blank.
- What the GM changed in the same moment that a player's update arrived is no longer lost.
- A map chosen before a fight started, or before loading a prepared one, is no longer forgotten.
- A long rest also ends the timed effect of the spell you were concentrating on, and "Full recover" switches features such as Rage off.
- The bird on the first page has both its feet, and all of its left wing. The missing stitches were read again from the 1597 pattern.

## [0.5.3] - 2026-12-28

### Added
- **Your character's tapestry:** every session you play sews a band of it, with swords for battle, stars for magic, lozenges for dice and hearts for rest, a crown for each new level, and signs for natural 20s and falls. Share it as a picture (**⋯ > Share a picture > Tapestry**). Characters you already play start with their latest sessions. (Character format 16; Weaver 0.5.2 still reads it from other players.)

### Changed
- **Weaver starts faster and uses less memory:** the built-in rules are read once instead of up to four times, and only what the first page needs is fetched first.
- Opening a sheet and every change in Play take less work, most of all with many packs: the rules are looked up by kind instead of read from end to end.

### Fixed
- On phones, long pick lists can be moved with a finger. They jumped back to the start, so the last options, such as Wizard in Quick build, couldn't be reached.
- On phones, messages appear just above the bar at the bottom, beside Undo and Roll, instead of over names, the menu and whose turn it is.
- In Safari: closing something with the keyboard no longer loses your place, sounds from your device can be added in a private window, every font is kept for use without internet, and a yellow character's creature is drawn in black when motion is turned off.

## [0.5.2] - 2026-12-28

### Changed
- A new character starts with a page to choose the rules. With more than four rulesets they become small tiles that can be searched, with the ones you use first. The rules lists beside "New character" are gone. Characters made in a campaign use the campaign's rules without asking.
- **Weaver**, in the top bar, opens the first page at any time. From there, "Back to" takes you to the character you had open.
- On phones, the notices about installing Weaver and about where your data is take a single line.
- In Play, the button that opens the dice tray is a yellow block that says **Roll**. On phones it stands at the end of the bottom bar without blending into it. It turns black for a yellow character.

### Fixed
- Undo is a button with its name: in Play above the dice button, clear of the dice tray, and in the other pages in the same corner or beside the step's buttons. It is there for characters made with your own rulesets too, and in the Notebook. Letters typed one after another are taken back together.
- The number of choices left can be read on a yellow character. With motion turned off, a character's creature changes with their colour at once.

## [0.5.1] - 2026-12-27

### Added
- A button on the character's panel changes its colour: ready-made ones, or any other. Words in a colour you pick yourself are now made darker or lighter where they would be hard to read.
- A page with all your characters, each in their own colour, with a large **New character** button. Open it with **All characters** on any character. On wide screens the button is in the top bar too.
- The first page says what Weaver holds, and each part opens where it's at work in the sample campaign: villains who scheme between sessions, rumours, foes with tactics, and secrets only one player reads.
- The sample campaign, "The Drowned Bell", has a calendar, a villain halfway through a plan, a rumour that is only half true, and someone only one of the characters can see.
- The GM hears of every deal: what a player buys or sells, for how much, and what they give each other. A price in the player's favour shows the usual one next to it, so a crown bought for a copper doesn't go unseen. Coins and items a player adds by hand are told too. Settings > Notifications turns these off.
- The campaign's overview lists deals and changes: purchases, sales, trades, coins and items changed by hand, levels, experience, ability scores and adjustments. The GM's own Weaver works them out by comparing the characters it receives, so a player's can't leave anything out. Characters now note what they sold (character format 14) and campaigns keep the GM's list (campaign format 11; 12 with the display's new choices). Weaver 0.5.0 still reads both from other players.

### Changed
- The table display can show the party's characters side by side, each with their picture filling the space, and whoever acts standing out. When a map, a handout or anything else fills the screen in a fight, whoever acts is seen at the top right.
- In a fight, the display no longer shows a map from elsewhere, such as the world's: only the one the fight happens on, unless the GM picks **Map**.
- What the display shows can be changed on the display itself, from its corner. Entries the party doesn't know yet aren't offered there.
- Hit points are a ball of yarn with two threads that cross each other, instead of a row of stitches: green, then gold at half, then red at a quarter. In Play, pull the thread to change them. It is the same in the party's list, in fights and on the table display.
- Less to read while building a character and running a campaign: one short line for each step, "How this works" opens beside the title, and long explanations across the app say the same in fewer words.
- The lock screen has the new look, a button to show what you type, and fewer words.
- **Share a picture** shows the character: their portrait in its frame, held by two of their creature, with ability scores, hit points, armor, skills, weapons and spells.
- Portraits are large on the characters page, on the character's panel and beside a fight. New ones are saved larger, so they stay sharp on a TV.

### Fixed
- The button that deletes or erases something, in the question asked first, is red again.
- On phones, the names of the foes in a prepared fight have room to be read.
- In a campaign that locks characters, a step no longer locks the moment its last choice is made. It stays open until you go on to the next step, so after changing to an ability score method the campaign allows you can still give out the scores. The GM's Weaver accepts those changes too (character format 15; Weaver 0.5.0 still reads it).
- In the world's relations, two ties between the same entries are drawn apart, so their words no longer lie on each other. The arrows stop at the edge of the entry instead of under it.

## [0.5.0] - 2026-12-27

### Added
- Haggling in shops: when buying from or selling to a shop, the player can type the price that was agreed at
  the table. The GM sees what the party bought and what each paid.
- A GM who prefers to decide can choose "Only I give discounts" in Shops: they then give a character a
  discount on one thing or on everything in a shop, and that player sees the lower price.
- Campaigns saved by this version open only in this version or later.
- Players join a connected campaign with a link or a QR code: "Invite players" in the campaign shows both. They type their
  name, and you approve their device as before. No more sending a campaign file first.
- The first screen now also starts a campaign, joins one, or opens a small sample campaign, "The Drowned Bell", with a party,
  a village with secrets, a shop and a fight ready to run.
- Casts that need no spell slot are counted: Hunter's Mark, Divine Smite, a Mystic Arcanum, and the spells of an elf's or
  tiefling's lineage. Pick "No slot" when you cast.
- Critical hits from 19 or 18 for Champions, with the button to roll the damage.
- Sneak Attack has its dice in Play, ready to roll.
- A warning when you wear armor you aren't trained with, and disadvantage offered on the rolls it spoils.
- Homebrew can do all of this too: ability scores, critical hits, saving throws, weapon dice and more, in the Workshop
  and on your own items.
- **Share a picture** of a character, a campaign or a session's recap (**⋯ > Share a picture**, or beside "Last time on…").
  It comes in two sizes, for a post and for a story, in the character's or campaign's own colour and creature. It's made
  on your device, and nobody sees it until you send it.

### Changed
- A new look: white cloth and bright thread. The first page is a creature standing on "Weaver", sewn stitch by stitch, and
  the stitches move under the pointer. The creatures come from an embroidery book printed in 1597.
- Pages are chosen from one line along the top instead of a side bar; on phones, from "Menu". Your characters, "Import file"
  and "Export all" are under the arrow beside "Characters".
- Each character's page has a colour and a creature of its own, with Build, Sheet, Play and Notebook beside them. A
  portrait takes the creature's place.
- Hit points in Play are counted in stitches: press one to set them.
- Festival decorations, the cloth behind the page and stitched edges start turned off; they are in Settings, Decoration.
- On festival days, what blows across the window now passes behind the page instead of in front of it.
- Campaigns have the new look too. Each campaign has its own colour and creature. In a fight, everyone is a line with
  their hit points in stitches, and whoever's turn it is fills the side of the screen, with **Next turn** in reach. The
  table's display does the same. The sections used most stand in a row, the others under **More**.
- On phones and tablets every page opens in its own colour, with its creature, and the bar at the bottom takes the colour
  of the character or campaign. In a fight, both are in the colour of whoever's turn it is.
- A new logo and app icon: the same eye, now in cross-stitch.
- From this release on, people in a connected campaign don't all have to update at the same moment. A new field an older
  Weaver can do without no longer locks anyone out; it shows up once they update. When a change really needs everyone on
  the new version, Weaver says so, as before.
- "Flags" are now called **Report a mistake**, so they aren't confused with a world's story flags. Yours are still there.
- The website now changes when a new version is released, together with the desktop app, instead of a little at a time.

### Fixed
- Website: Weaver could miss that a new version was ready when its download broke off or the browser held it back. It now
  tries again within seconds, and says so as soon as everything is there. Reloading into it can no longer get stuck.
- With reduced motion, festival scenes were painted in the wrong colours.
- Ability scores changed by what you wear or learn now count everywhere: belts of giant strength, the Amulet of Health,
  Primal Champion and the like. The score you chose stays as it was, for feats and multiclassing.
- Monks fight with Dexterity and their Martial Arts die, unarmed or with Monk weapons.
- Aura of Protection, Slippery Mind, Diamond Soul and Disciplined Survivor count in saving throws; Draconic Resilience in
  hit points; Remarkable Athlete and Jack of All Trades (2014) in the checks they help.
- Rage only adds damage to Strength attacks, and Fast Movement and Roving stop in heavy armor.
- A shield you aren't trained with adds no Armor Class in the 2024 rules.
- Large prices are easier to read ("1,500 gp"), and the field to name your own item in a shop is no longer squeezed on
  phones.
- Pressing Undo until nothing was left to undo could open another tab by itself.
- "What's new" in Settings → Updates shows what changed in the new version, instead of pointing to a file.

## [0.4.0] - 2026-12-26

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
- Ability scores on phones: every number has a heading (base, background, total, modifier) and each ability takes two lines instead of three. Background bonuses are now +1 and +2 buttons you tap on and off.
- While you build a character for a campaign, the campaign's rules are one line. Open it to read them; it stays as you leave it.
- House rules show bold text, lists and links to the world or the rules, instead of the marks used to write them.
- For contributors: changelog entries go in `changelog.d/` fragments, and translation files are sorted by
  key, so pull requests no longer conflict over `CHANGELOG.md` or the end of the translation files.
- Weaver starts sooner, on phones most of all: it first loads only what a character needs, in your language. The other screens follow in the background, so they still open at once and work offline.
- For contributors: `npm run verify` runs every check side by side in seconds, and only the browser tests you name. The whole browser suite takes about half as long, and pull requests wait less for CI.
- **A simpler fight tracker.** Every fighter is one line: initiative, name, conditions, armour class and hit points. Tick one or several and a bar does the rest to all of them at once: damage, half damage, healing, a condition, a saving throw that halves for those who make it.
- Foes can be hidden from the players until they show up. Foes of the same kind share one initiative roll, and what a foe can only do a few times (3/Day, Recharge 5–6, legendary actions) has circles to tick off on its turn.
- Ending a fight shows what it was worth and can give the experience points to each player.
- On phones, the fighters come first, the turn button stays on screen while you scroll, and adding creatures folds away once the fight starts.
- Weaver asks before you connect a Firebase project that someone else, or another device of yours, already set up. A campaign someone else connected there can't be taken over, and connecting your own again asks before replacing it. Projects set up before this need Weaver's security rules published again ("Copy the security rules", on the campaign page).
- **Less clutter**: the introductions above the Compendium, Packs, Workshop, Help and Campaigns are gone, along with the hints in the side bar, repeated reassurances, and sparkles on anything that isn't the assistant. A character's level is no longer said twice under their name.
- **Undo** sits in the character's banner on computers too, in Build, Sheet and Play, instead of floating over the page.
- On phones, a campaign's buttons share a line with "All campaigns", so its name has the full width.
- Packs keeps its label legend folded, and theme descriptions are shown in full.
- The dice tray's "Next roll" choice (advantage or disadvantage) stays after a roll, until changed.
- Weaver opens with the character you used last on this device, instead of always the same one.
- Phones: the character's banner is one short row with Undo in it, Back and Next stay just above the bottom bar, and the Build tab counts the choices left. In Play, every number sits in one row, the sections scroll in one row and the dice button lives in the bottom bar, so nothing floats over the sheet anymore. Campaigns, Settings and Help pick their section from one dropdown, and long explanations stay on computers.
- On phones, campaigns have a bar at the bottom with the main sections, and "More" for all of them as big buttons. Settings, Help and the Build steps say where you are and have a button for the full list, instead of a dropdown that looked like a form field.
- `@` for people and places and `#` for rules now work in many more text boxes: random tables, rumours, secrets and clues, downtime, session preparation, fight events, tactic cards, schemes, faction notes, party notes and messages, and the story and notes of a character. In a campaign, `#` suggests from the books that campaign uses.
- Rests take time: effects that last an hour or less end with a short rest, and those of up to eight hours with a long one.
- Resistance from a potion or another effect on you shows beside your hit points while it lasts.
- Spells are picked from the same list as species and backgrounds: search, pages, and an overview with level, casting time, range, components and duration. Cantrips and prepared spells sit in tabs with their counts, the class's save DC, spell attack and slots sit beside the step's title, and spells from your species or feats show next to your picks.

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
- Easier to use with a screen reader: the notes box and dots for spell slots say what they are in your language, phones have a page title, headings follow in order, and the search window is only announced when open.
- The dots for spell slots and uses are easier to tap, and spells you don't have yet are easier to read.
- Computers: a level's spell slots stay side by side instead of stacking in a narrow card.
- With the 2024 rules, Arcane Recovery comes back on a long rest, not on every short one.
- Cut-off or broken labels: coin names on phones, the note for an effect in Play, and Passive Perception and the temporary hit points button on computers. The Expertise column only shows for characters who have Expertise.
- Deleting a character that plays in a campaign you run also takes it out of that campaign's party.
- Table display: the full screen and close buttons no longer sit on top of the map's own buttons, and the map's icons are easy to see in light colours.
- Maps on a phone: the search box no longer hides behind the buttons in the corner.
- In a party member's pop-up, tapping a name such as their species opens its rules in a window of its own over the character, and tapping many times opens it only once.
- Festive scenes on phones: they no longer jump when the browser's address bar hides, leave pale patches, lose lights, or lag behind while you scroll the page or the menu.
- Spending a higher-level spell slot before any lower one no longer leaves a character that backups, shared files and sync can't read. Characters already saved that way open again.
- Books imported from data files now bring their languages: the ones a languages file describes, and the ones their species, backgrounds, class features and feats give. They show in the Compendium, in the pack's contents and when choosing languages. Import your books again to get them.
- Backgrounds that let you choose from a list with a book's own language in it now offer that language too.
- Keyboard: Tab no longer gets stuck between a pop-up message and the end of the page until the message fades.
- Phones: pop-up messages no longer cover the menu and search buttons, and they use Weaver's font.
- When a character uses something from a pack that isn't on this device, its name shows in words instead of empty brackets or an internal id.
- The GM's "Move their pin there" works as expected: the character counts as being at the place, so the notice goes away, and a message confirms the move.
- New ruleset: any name works now, even a single letter, and when something is missing or an id can't be used, Weaver says why. It used to do nothing.
- A pack's license: "Other…" now lets you write one.
- After a quick build, the next level is in the character's own class. It used to say Barbarian for everyone, so levelling up was blocked, or added a level of the wrong class.
- Phones: the notifications list closes when the menu or search opens, instead of staying on top of them.
- A character's languages and armour show in full on their card and in Play, instead of ending in dots.
- One pack that couldn't be loaded took every other pack of its edition down with it. Now only that pack is left out, and a message says which one, why, and what to do.
- Workshop: changing a pack's rules edition, or what a ruleset builds on, also changes the core rules it needs. "Builds on" only offers packs of the same rules.
- Phones: opening a dropdown or menu no longer upsets the page. A character in a campaign's party, long buttons and long web addresses made the page wider than the screen, so everything shrank and the menu came out the wrong size. Lists and dialogs now always fit the screen, also with large text and on small phones.
- Phones: the party shows as cards with every number in sight, instead of a table to scroll sideways. Names have more room (the assistant moved to the character's ⋯ menu), and hit point buttons, the numbers in Play and the bottom bar's labels no longer overlap with large text. The dice tray no longer covers the top bar.
- Computers: the party table fits its panel, so the button to remove a character is no longer cut off.
- Turning a pack off no longer breaks characters that already use it: the party showed "?" for their class and wrong numbers. When a player uses a pack you don't have, the class keeps its name and the character check says what's missing.
- Phones: the Undo and dice buttons no longer cover buttons and numbers, wide fields (such as a GM's public key) no longer run past the edge, and the dice tray no longer cuts off "Disadvantage".
- Printed sheets fill the dots of trained and expertise skills, instead of printing them empty.
- Quick build with the 2014 rules gives a character that's ready to play. It left out the species' ability increases, and the subclass of clerics, sorcerers and warlocks, so Play stayed locked for every class.
- More messages while building a character follow your language.
- Quick build no longer spends a class skill on one the background or species already gives, and the Species step then shows the species it picked.
- Smoother scrolling on phones: the page's cloth texture no longer repaints on every scroll.
- Phones show the full description of each theme and font. Gold to hand out in Loot has labels, and creatures in the compendium list no longer show the same line twice.
- On phones, the notice about moving a character's pin, and other rows with buttons, no longer squeeze their text into a narrow column.
- Switches no longer spill out of their frame at larger text sizes.
- The names of conditions and of the spell you concentrate on now show in your language in Play.
- Portuguese and Spanish: about 40 texts that were still in English are translated, among them the build steps, item quantities, spell slots, conditions, imports and the workshop.
- World on phones: long entry names no longer make the whole page wider than the screen (it shrank everything); entries sit in one card, and field names get their own line.
- The bundled rules say only what the System Reference Documents say. A few names, sentences and later corrections
  from the printed books had come along with the data; they now have the SRD's own words, and an automatic check
  stops any word the SRD doesn't use.
- Some rules read "as if they were 3" or "behind 3" where they should say "difficult terrain" or "total cover".
- Every copy of Weaver now carries the full licenses of its fonts, styles and, in the desktop app, its Rust
  libraries. Settings, About and legal, "Third-party notices" shows them all, also offline.
- Armor and weapon training in packs you import is read from each feature's own words, so it also works for features
  Weaver has never heard of.

### Added
- Play counts the arrows, bolts and bullets you carry beside each weapon that shoots them, and one tap uses one.
- **The GM asks, the player taps.** Ask the party for a check, a saving throw or initiative, call a rest, or give experience points. It shows up at the top of Play, where the player rolls in Weaver or types what their own dice show. The GM sees the results as they arrive, with who made it.
- Damage and healing in a fight reach the player's character the same way: they take it, take half, or say no.
- The saved formats of characters and campaigns have a new version for this. Everyone in a connected campaign should update Weaver: an older one won't open data saved by this one.
- **A calendar for each campaign.** The GM schedules sessions, and everyone sees the next one on the campaign's first page.
- **Finding a date together.** The GM marks when they can play, then asks the players, for example about next week: which days and hours, and how long the session should last. Everyone marks when they're free or busy, suggests dates, and gives each a thumbs up or down. A date with a thumbs down, or when someone is busy, stays listed as invalid, with the reason.
- Suggest a date by clicking the hour it starts at. Suggestions show over the hours, along with sessions already booked in this campaign and in your other ones, whose names only you see.
- **Add a session to your own calendar:** open Google Calendar with it filled in, or save a calendar file (.ics) for Apple Calendar, Outlook and others.
- The saved formats of characters and campaigns have a new version for this. Everyone in a connected campaign should update Weaver: an older one won't open data saved by this one.
- Campaigns saved by a newer version of Weaver than the one you're using now show on the Campaigns page, with why they can't be opened yet, instead of seeming to be missing.
- A campaign's GM can forbid or require single things, not only whole books: classes, subclasses, species,
  backgrounds, feats, class options, spells and items (Campaign → Rules → "Forbid or require something").
  Forbidden ones aren't offered while building, and the assistant can't propose them. With a required species
  or background players choose among the required ones; with a required class every character needs a level in it.
- Characters that already go against a campaign's rules, including the ways it allows to make ability scores,
  have to choose something else before Play opens. The GM sees them under Party and can make an exception for one.
- Campaigns are saved in a new format: earlier versions of Weaver ask you to update to open them.
- Festive scenes: on festival days (New Year, Carnival, Lunar New Year, Easter, Midsummer, Halloween and Christmas) the whole of Weaver dresses up by itself, with fireworks over a town, lanterns, confetti, tulips, paper balloons, bats over a graveyard or snow over a pine forest. The date is read from your device, and the scenes keep clear of words.
- Settings has a new Decoration section: turn the festive scenes, their movement, the picture beside each page title and the stitched edges on or off, and pick the cloth behind the page.
- Choose what the table display shows: follow the game, a handout, a picture, a countdown or the latest rolls. The same button starts a sound scene.
- How hard is this fight? Prepared fights add up what the foes are worth and say Easy, Low, Moderate or High for your party. The numbers come from the rules pack, so your own ruleset can bring its own. The 2014 free rules have no such table, so there you only see the XP.
- Files with or without a password: each time you save a character, campaign, GM transfer, pack or backup file, Weaver asks whether to encrypt it with a password. Opening such a file asks for the password. When Weaver itself is protected, backups keep using that password. Older versions of Weaver can't open files with a password, except backups.
- The quick search (Ctrl+K) also finds campaigns and the entries of their worlds. Players only find what their GM revealed to them.
- The Compendium narrows spells by level and creatures by challenge rating.
- Portraits get a cut and a frame: in Appearance, drag the picture and zoom to choose what shows, then pick one of 71 frames in eleven genres (classic, fantasy, myth & legend, holy & infernal, sci-fi, horror, steampunk, western & pirate, retro & pop, funny, nature), from runestones and stained glass to a wanted poster, an old TV, a tarot card, googly eyes or a pizza, plus nods to well-loved sci-fi, fantasy and horror shows made only of generic tropes (a red alert, a transporter beam, a laser duel, a sandworm, a time vortex, string lights…). Any frame can be recoloured, from a set of colours or any colour, and "Surprise me" picks one at random. The framed portrait shows in the sidebar, the character banner, the sheet and on map pins and combat tokens.
- Click the character's icon in the banner, on any of their screens (Build, Sheet, Play, Notebook), to change the picture, its cut, frame and colour. Weaver suggests adding a portrait: from that icon, in the Build steps, and once when a character joins a campaign.
- On a phone, the GM's campaign page suggests running the game from a computer, once (it can be dismissed).
- Armor that needs more Strength than you have slows you down, and noisy armor offers disadvantage on Stealth rolls. The sheet says so too. Import your books again to get this for their armor.
- Packs can say what ammunition a weapon uses, the Strength armor needs, and which weapon masteries a feature gives. Packs saved by this version don't open in older ones, and neither do characters.
- On phones and tablets, the website recommends installing Weaver as an app, so it works without internet, and
  shows how (with a button where the browser has one). It can be dismissed, and stays in Settings → Updates.
- Keepsake book, in the Notebook: your character's portrait, story, notebook pages, session log and party ties as a small book to print or save as a PDF. You pick the chapters.
- **Languages come from the packs.** A new Build step shows the languages your character knows and where each comes from (species, background, class, feats), and lets you choose the rest from a list. The sheet, the GM's party table and the assistant use them. Languages are in the Compendium and search too, and quick build picks them for you.
- Characters you already play aren't sent back to Build: their choices wait in the Languages step until they next gain a level.
- Workshop: write your own languages, let species, backgrounds, features and feats give them, and set the ones everyone knows in your ruleset.
- Books from data files bring the languages their species, backgrounds and feats give. Import them again to get these.
- The saved format of characters has a new version for this: an older Weaver won't open characters saved by this one.
- The world moves on while the players are away: in the campaign's Calendar, give rivals and factions schemes with steps, pick a weather table, and let days pass. Weaver then lists what changed: schemes, events, holidays, moons and the weather. Only the GM sees it; finished steps land in the world's calendar, to share when you like.
- The saved format of campaigns has a new version for this and the tactic cards: older versions of Weaver won't open campaigns saved by this one.
- Campaign rules: the GM can let characters start with more kinds of language, such as rare ones or those of a setting's book. The Languages step says which kinds you can choose from, and why.
- **Notifications**, behind a bell in the side bar and the phone's top bar. Players hear when the GM asks for dates, schedules, moves or cancels a session, shares a handout or hands something over, and when a party member sends them something. GMs hear who joined, who answered, and what waits for their decision. Everyone in a campaign is reminded a day and an hour before a session. Opening one leads to where it happened.
- **Settings > Notifications** turns each kind on or off, and can also show them through the browser while Weaver is in the background.
- **Without internet, Weaver says so** when you're in a connected campaign: you won't receive its updates until you're back, and what you change is kept and sent then. It also notices a network that has no internet behind it.
- Without internet, Weaver says that its version may be out of date and that files from people with a newer
  version may not open: a line in the side menu and in Settings → Updates, and a message when the last check
  was more than a day ago. Back online, it checks at once.
- The website shows which build it is next to the version number (day and commit), in Settings.
- Find packs online: press one button in Packs to search what the community shares, by name, author or rules, and install it. Nothing is downloaded until you ask.
- Places in a campaign's world can have a language, from the packs or your own. Characters who spent their background there, or in a place inside it, always speak it, on top of the languages they choose.
- A language chosen that something else gives as well no longer uses up the choice: it opens again for another one.
- This changes the saved format of characters and campaigns: older versions of Weaver won't open what this one saves.
- Random tables, in Rolls & tables: roll for loot, encounters, names, weather or anything else, then send the result to the loot, a handout, the world or a prepared fight. Write your own one result a line, add items, creatures, spells and other tables from the compendium (or type `#`, with dice for how many: `{2d4} #[Wolf]`), copy one from a pack, or save yours to a pack. The free "Table Starters" pack has seven to begin with.
- **Dice in rules text can be tapped.** "2d6 + 3" or "+5 to hit" in a spell, a feature or a creature rolls where you read it.
- **Spells roll too:** attack, damage and healing are buttons on each spell, at the level of the slot you pick, and one button casts it.
- When a condition gives you advantage or disadvantage, the dice tray offers it right after the roll. It's never applied by itself.
- The dice tray rolls anything you type, such as 2d6 + 1d4 + 3.
- Play shows the damage your character resists, and a button halves what you typed.
- A short rest has one window for hit dice and everything that comes back. After a long rest, one tap takes you to change your spells.
- Add, equip and attune to items without leaving Play.
- The screen stays on while you play, run a fight or show the display.
- **A designer for your own games** in the Workshop. Start from one of eight shapes and click ready-made pieces to add them: health, attacks, classes, ancestries, magic and mana, skills, levels, merits and flaws, luck, stress, conditions, a danger clock, a random table, money and load, a ship. Every part can then be changed in its own tab, and the finished sheet sits beside it to try as you go. Pick things by name instead of typing ids; formulas are checked and worked out as you write, with a list of everything they can use.
- **Game systems can do much more.** Rolls can spend and change tracks, have no dice at all, use a die that grows with a stat (1d{4 + @might * 2}), keep the best or worst dice, let ones cancel successes, or be a random table of up to 100 results. Features can multiply, set or limit a number, have a price (flaws give points back), need something first, or be taken several times. Stats can be rolled with a button, rests can give back a part, tracks can be bars or clocks, and pages, parts of the sheet, rolls and choices can appear only when something is true.
- Packs have a new format version for this: a pack saved by this version doesn't open in older ones.
- Players can sell things to a shop, for the share of the price its GM sets.
- The party's gold can be split evenly with one button.
- **Prepare**, in the campaign's Sessions: one page before the game with what changed in the world, open quests, prepared fights, who may turn up and your own list.
- **Last time on…**: a short recap drafted from your session notes, yours to change, and shown on the table's display.
- **Secrets & clues**, in Sessions: write what leads to each secret, and Weaver warns you when only one clue is left to find.
- **Rumours**, in Handouts & quests: each step of a scheme starts three, one of them false. Players hear only the ones you tell.
- **On the road**, in the Calendar: pick two places on a map with a scale, and Weaver works out the days, then brings each day's weather and meetings while the world's calendar moves on.
- **What they think of the party**: a score for factions and people that can speed up or slow down their schemes and change the prices in their shops.
- **Downtime**: give the characters free days. Players choose what to do on their own device, and read how it went once those days pass.
- **Fights that change**: events and reinforcements that arrive at a given round, announced in the tracker.
- The saved formats of campaigns and characters have new versions for this: older versions of Weaver won't open those saved by this one.
- Session zero, in the campaign's Rules: the tone, what you expect of each other, and limits everyone sees. Players can also tell the GM a limit in private; the GM sees it without a name.
- See each other's rolls: the GM can turn on a shared list of the party's latest rolls, and roll in secret. Rolls in game systems of your own are now kept too.
- Shops: fill the shelves from the compendium with prices and stock, then open the shop. Players buy from their own device: the coins go, the item arrives, and the shelf empties for everyone.
- Features that give spell slots back, such as Arcane Recovery, Natural Recovery and Magical Cunning, let you pick the slots in Play, up to what they allow. During a short rest they're in the same window.
- Display for the table: in a campaign, the GM opens a second window for the TV. It shows the map you're showing players, whose turn it is in a fight, and the party's hit points, and it follows your changes live. Players only see what they're allowed to see.
- **Sound for the table** (GMs, in a campaign's **Sound** section): play a tavern, a market, a forest, a night camp, a dungeon, a storm at sea or a battle, start from 19 more scenes (a village, a castle kitchen, a harbour, a prison, a fey glade, a dragon's lair...), or mix your own from 122 sounds in 15 categories. Each sound has its own volume and an amount, from a few tavern guests to a packed room, and nine pieces of music come along. Add your own sounds and music from your device. Changed too much? Reset one scene, or all of Weaver's scenes, to how they were. It goes on while you use the rest of Weaver, with a button to change the scene, the volume or stop. Every recording is CC0, public domain or CC BY, and everyone who made them is credited in the app.
- Tactic cards for foes: how each one fights in three steps (round 1, after that, and once it's hurt), worked out from its stat block. In a fight, whoever is acting shows the step that counts now. Ask for another idea or write your own, for a kind of creature or for one person of your world.
- Test bench in the Workshop: Weaver makes sample characters with your pack at levels 1, 5, 11 and 20 and shows what breaks, like a choice nothing fits.
- **Potions work.** In Play, Equipment, "Use" on a potion does what its text says: it heals by what you roll (in Weaver, or with your own dice), gives temporary hit points, ends conditions, or stays on you for its time, under Active. A healing potion can go to someone else in the party.
- Things that are thrown show their save and roll their damage. Acid, alchemist's fire, holy water, poisons, torches, rations and more are now used up too, a healer's kit counts its ten uses, and using an arrow from a bundle of twenty leaves nineteen.
- **Part with what you carry**, from the menu beside each thing in Equipment: give it to someone in the party, sell it to an open shop or to anyone else for a price you set, or drop it. Some or all of a stack.
- Undo in Play also takes back what was used, sold or dropped.
- **Weapon mastery** is a choice of its own in Build: pick the weapons whose special property you can use, with what each one does. Attacks show it only for those weapons, and a magic weapon counts as the ordinary one it is. After a long rest, one tap takes you to change them (a character who prepares spells is offered those instead).
- Characters you already play aren't sent back to Build: they choose their weapons when they next gain a level.
- The website and the installed web app notice a new version while they're open: Weaver looks when you come
  back to it, and every hour, and offers to reload. It never reloads by itself, and until you do, the open
  page keeps the files it needs.
- A calendar for your world: your own months, weekdays, moons and holidays, today's date in the game, and a timeline of what happened. Sessions and events can carry a date in the world, and players see the events you share.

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
