# Maintaining Weaver

What a maintainer sets up once on GitHub, and how releases work. Settings can't live in the repository, so this
is the checklist.

## One-time repository settings

**General**
- Features: turn on **Issues** and **Discussions** (the issue forms point questions to Discussions). Turn off
  Wikis and Projects unless you use them.
- Pull requests: allow **squash merging** only; turn on "Always suggest updating pull request branches" and
  "Automatically delete head branches".

**Rules → Rulesets → New ruleset → Import a ruleset**: import `.github/rulesets/main.json`. It protects `main`:
no deletion or force push, linear history, changes through pull requests with resolved conversations, and the
CI checks must pass. Required approvals are 0 so a single maintainer can merge their own pull requests; raise it
when there are more maintainers. The status check names only become selectable after CI has run once.

**Actions → General**
- Workflow permissions: **Read repository contents** (the workflows ask for more per job).
- Turn off "Allow GitHub Actions to create and approve pull requests".
- Fork pull request workflows: **Require approval for all external contributors**.

**Pages**: the website is served at the organization's root address, `https://weavercom.github.io/`, which
GitHub serves only from a repository named `WeaverCom/weavercom.github.io`. That repository holds nothing but
the built site: publishing a release makes `pages.yml` build it and push it there. Setup, once:
- Create the public repository `WeaverCom/weavercom.github.io` (empty). In its Settings → Pages, set the
  source to **Deploy from a branch**, branch `main`, folder `/`.
- Make an SSH key pair (`ssh-keygen -t ed25519 -N "" -f site_key`). Add `site_key.pub` to that repository under
  Settings → Deploy keys, **with write access**.
- In this repository, Settings → Environments → New environment `site`: limit deployment branches to `main`,
  and add the secret `SITE_DEPLOY_KEY` with the contents of `site_key`. Delete both key files afterwards.
- This repository's own Pages (Source **GitHub Actions**) keep serving `https://weavercom.github.io/Weaver/`,
  which now only redirects to the root (`pages-redirect/`), so old links and installed copies keep working.
  Same origin, so people's saved characters stay.
On a free plan both repositories must be public.

**Advanced Security** (public repository): turn on Dependency graph, Dependabot alerts, Dependabot security
updates, **Secret scanning** with **Push protection**, **Private vulnerability reporting**, and CodeQL (the
`codeql.yml` workflow; choose "Advanced" setup if GitHub offers the default one).

**Environments → github-pages**: limit deployments to the `main` branch.

**Organization (WeaverCom)**: require two-factor authentication for members; set the base permission for
members to "Read".

## Pull requests

- Contributor commits must be signed off (DCO); the **DCO** workflow checks it. Maintainers sign off too:
  `git commit -s`.
- Squash-merge, with a title that reads well in the changelog.
- A pull request that only reformats code (for example after a formatter upgrade) goes in on its own. After
  merging it, add its commit on `main` to `.git-blame-ignore-revs`, so `git blame` and GitHub's blame view skip
  it. Locally: `git config blame.ignoreRevsFile .git-blame-ignore-revs`.

## Security reports

Private reports arrive under Security → Advisories and at theweavercom@gmail.com. Confirm receipt within 7 days,
work on the fix in the advisory's private fork, request a CVE from the advisory if it applies, and publish the
advisory together with the release. See SECURITY.md for the promises made to reporters.

## Saved formats

Everything Weaver saves carries a format number, which counts changes to the saved shape, not releases.
Reading anything runs the upgrade steps it hasn't had yet, in order, so files from any older Weaver open in
the current one; anything from a newer Weaver is never read as if it were current, so an older Weaver can't
save or sync over it with a cut-down copy. See `src/core/versions.ts`. The formats:

| Format | Where | Number in |
|---|---|---|
| `CHARACTER_RECORD` | `src/core/character.ts` | `v` of each character |
| `CAMPAIGN_RECORD` | `src/core/campaign.ts` | `v` of each campaign |
| `PACK_FORMAT` | `src/core/schema.ts` | `manifest.schemaVersion` of each pack |
| `BACKUP_FILE` | `src/core/backup.ts` | `version` of a backup file |
| `CHARACTER_FILE` | `src/core/exchange.ts` | `version` of a character file |
| `CAMPAIGN_FILE` | `src/core/campaign.ts` | `version` of a campaign file |
| `TRANSFER_FILE` | `src/core/handover.ts` | `version` of a GM transfer file |

To change a saved shape (renaming, moving or removing a field; adding a field with a default needs no step):

1. In its format, raise `current` and add the step from the old version to the new one.
2. Write the current samples again: `npm run format-sample -- src/core/fixtures/formats/latest`. Keep the
   release samples (`weaver-<version>-*`): `src/core/versions.test.ts` opens every one and checks nothing
   is lost.
3. If a Weaver that doesn't know the change can still use the record without it (a new optional field or list, not a
   renamed one or a new meaning), mark the step `older: true`. People who play together can then be on different
   releases: a player's Weaver reads the GM's newer campaign, and the GM's a player's newer character, without what's
   new, and in full once updated. New allowed values of an existing field (a new kind of effect) don't need the mark
   to be safe: a record that uses one is refused, the others open.
4. Say in a changelog fragment (`changelog.d/`) that the release changes a format (older releases won't
   open what it saves).

## Releases

1. Run `npm run changelog` (moves the fragments in `changelog.d/` into "Unreleased"), then update
   `CHANGELOG.md` (move "Unreleased" under the new version) and the version in `package.json`,
   `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. Add the release's sample files:
   `npm run format-sample -- src/core/fixtures/formats/weaver-<version>`. Write the release notes in
   `docs/releases/<version>.md`, starting from the last one; a test fails without them, or if they link to
   another version's files.
2. Merge to `main`, then tag: `git tag v0.2.0 && git push origin v0.2.0`.
3. The **Release** workflow builds Windows, macOS and Linux installers and the portable HTML file into a
   **draft** release and names them by system: `Weaver-<version>-Windows-setup.exe`, `-Windows.msi`,
   `-macOS.dmg`, `-macOS.app.tar.gz`, `-Linux.AppImage`, `-Linux.deb`, `-Linux.rpm`, `-portable.html`. It
   adds the dependency lists (`-npm.cdx.json`, `-rust.cdx.json`), then signs build provenance for every file
   (Sigstore, via GitHub attestations) and attaches the bundle as `Weaver-<version>-provenance.sigstore.json`.
   The notes go on the release by themselves. Check the files, then publish. Anyone can verify a download with
   `gh attestation verify <file> -R WeaverCom/Weaver`.
   If the macOS job finds no free machine, don't keep restarting it: cancel the run, then start **Release** by hand
   from the Actions tab, on the same tag, with the Intel Mac. It uses the same draft.
4. Publishing the release (not as a pre-release) is what updates installed apps: they read
   `latest.json` from the newest release and offer the update. "What's new" in the app is the release notes
   without their "Download" section (`npm run -s release-notes` prints it). It is written into `latest.json` by
   the build, so editing the notes on GitHub afterwards doesn't change it.
5. Publishing it also updates the website (`pages.yml`), within a few minutes. Merging to `main` alone doesn't. For
   an urgent fix, make a patch release; or start **Deploy the website** by hand from the Actions tab, on `main`,
   with the tag to publish or `main`. Never publish something older than what the site has: people's campaigns and
   characters saved since may not open in it.

### In-app updates

The desktop app updates itself with Tauri's updater plugin. Every update file is signed with the
updater key; the app only installs files signed with it (the public half is `plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`). This is separate from code signing below.

The release workflow needs two repository secrets: `TAURI_SIGNING_PRIVATE_KEY` (the contents of the private
key file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without them the desktop build fails. Keep an offline
copy of the key and password: if the key is lost, installed apps can't be updated any more and everyone has
to install the next version by hand once. If it leaks, anyone could ship an update: make a new key
(`npx tauri signer generate -w <file>`), put the new public key in `tauri.conf.json`, release, and tell
users to reinstall.

On Linux only the AppImage updates itself; `.deb` and `.rpm` installs are updated through the package
manager or by downloading the new package (the app links to the release page when it can't install).

### Accepted advisories

`src-tauri/osv-scanner.toml` lists Rust advisories that were reviewed and accepted (so far only
"unmaintained" notices for crates Tauri pulls in). Scorecard and osv-scanner skip them. Each entry has an
`ignoreUntil` date: when it passes, check whether the crate is still in `Cargo.lock` after updating Tauri,
and renew or remove the entry.

### Code signing (later)

The builds are unsigned, so macOS and Windows warn on first open. When you have certificates, add the secrets
`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`,
`APPLE_TEAM_ID`, then pass them to `tauri-action` in `release.yml` (as `env:` entries), and for Windows follow Tauri's signing guide.

## What people hand in

Packs and campaigns arrive as issues in [WeaverCom/community](https://github.com/WeaverCom/community), with a `.zip`
holding one folder per pack. That repository is the list Weaver reads: `index.json`, and one file per pack in `packs/`.
Weaver reads it as raw files (`COMMUNITY_LIST` in `src/core/registryClient.ts`). Don't turn on Pages for it: that
would serve what strangers wrote from the website's own origin, where people's characters are saved.

With a checkout of it next to this one:

1. `npm run community -- add ../community <the file>` checks it as the app would, puts it in place and writes the list.
   It says who made it, which heroes come along, how many pictures there are and which links to look at. An update
   needs a higher version; if the author changed, it says so.
2. Read it: the world, the heroes' stories and the pictures. Nothing copied from a book, nothing about real people.
3. Commit and push. It's in everyone's list within minutes. Close the issue with a thank you.

If a player or an author asks for something to be taken out, remove its folder, run `npm run community -- index
../community` and push. Copies people already downloaded stay with them, and
the old file stays in the repository's history and in the issue's attachment: for something private or a legal claim,
delete the issue and rewrite the history too. The repository's own check runs
`npm run community -- check` on every change, with this repository's `main`.
