# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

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
