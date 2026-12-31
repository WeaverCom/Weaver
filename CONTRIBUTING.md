# Contributing to Weaver

Thanks for wanting to help. Weaver is a local-first character builder: no server, no accounts, everything on the
player's device, and all game content in data packs. Contributions that keep it that way are very welcome.

## Ways to help

- **Report bugs** and suggest features with the issue forms.
- **Make packs.** Most content belongs in packs, not in the app: see the Workshop in the app,
  [docs/PUBLISHING.md](docs/PUBLISHING.md) and [docs/SYSTEMS.md](docs/SYSTEMS.md). Share them in Discussions.
- **Translate.** Interface text lives in `src/i18n/locales/` (Portuguese and Spanish today). New languages are
  welcome: see [docs/TRANSLATING.md](docs/TRANSLATING.md).
- **Code**: fixes, tests, accessibility and performance work. For bigger changes, open an issue or discussion
  first so we agree on the approach.

## Setting up

You need Node 22 or newer. The desktop app also needs Rust and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) (on Nix: `nix develop`).

```sh
npm ci
npm run dev            # the app in your browser at http://localhost:1420
npm run tauri dev      # the desktop app
```

Before opening a pull request:

```sh
npm run verify         # types, lint, unit tests, audits and packs, side by side (seconds); `npm run format` fixes formatting
npm run verify -- calendar picker   # also the browser tests in e2e/calendar.spec.ts and e2e/picker.spec.ts
npm run verify -- e2e  # also every browser test (about a minute); once, before the pull request
npm run schema         # if you changed src/core/schema.ts; commit the result
npm run i18n           # if you added or changed interface text; commit src/i18n/locales/en.json
```

CI runs all of this, plus the Rust tests, CodeQL and a dependency review, on every pull request.

## Rules of the road

- **Rules are data.** Anything specific to one game or edition goes in a pack or in `src/core/rulesets.ts`,
  not in a code branch.
- **Tests.** New behaviour comes with tests, and a bug fix with a test that failed before it. Pull requests
  without them are asked for them.
- **Interface text** goes through `t("…")`, and every new string gets Portuguese and Spanish entries (a test
  fails otherwise). Keep the tone plain and short.
- **Easy to read.** Pages use the shared pieces and limits in [docs/READING.md](docs/READING.md), and the tests measure it.
- **Content and licensing.** Only System Reference Document material (CC-BY-4.0) and your own writing. Never
  add text, names or data from other published books, or from sites that host them. Don't name such sources in
  code or docs either.
- **Security.** Packs are untrusted input. Changes to `src/core/importPack.ts`, `src/core/packSecurity.ts`,
  `src-tauri/` or `.github/` get an extra careful review. Never weaken a limit without a test that shows why
  it is safe.
- **Privacy.** No analytics, telemetry or remote calls that the user didn't set up themselves.
- **Commits.** Small, focused, with a message that says why. Pull requests are squash-merged.
- **Changelog.** Add a fragment in `changelog.d/` (see its README) instead of editing `CHANGELOG.md`, so
  pull requests don't conflict over it.

## Using AI tools

Weaver itself was built with a lot of help from AI coding tools, and you're welcome to use them too. The rules:

- You review and understand every line you submit, and you test it. "The AI wrote it" is not an explanation
  for a bug, and reviewers may ask you to explain any part of your change.
- Say in the pull request description that AI tools helped, and roughly how.
- Never let an AI add rules text, names or data from published books other than the SRD. AI tools can
  reproduce copyrighted text from memory; check anything that reads like book text.
- Your sign-off (below) means you take responsibility for the contribution, however it was written.

## License and sign-off

Weaver is licensed under the [GNU AGPL-3.0-or-later](LICENSE). Your contributions are licensed the same way.

Every commit must be **signed off** under the [Developer Certificate of Origin 1.1](https://developercertificate.org/):
by adding the line below you certify that you wrote the change, or otherwise have the right to submit it under
the project's license.

```
Signed-off-by: Your Name <you@example.com>
```

`git commit -s` adds it for you (use the name and email of your commit). A check on every pull request verifies
it. Forgot? Run `git rebase --signoff main` and force-push your branch.

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
