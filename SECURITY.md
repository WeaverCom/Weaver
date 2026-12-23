# Security and content reports

## Report a vulnerability

Please do not open a public issue for a security problem. Use the repository's private vulnerability reporting
(<https://github.com/WeaverCom/Weaver/security/advisories/new>) and include what you found and how to reproduce it. We aim to answer
within 7 days.

If GitHub is unavailable, write to theweavercom@gmail.com.

<!-- Maintainer: enable "Private vulnerability reporting" in the repository settings (Settings → Security) so the link above works. -->

### What happens after you report

1. A maintainer confirms receipt within **7 days**.
2. We confirm or rule out the problem and agree on a fix and a disclosure date with you, normally within
   **90 days** of the report, sooner for problems that are being exploited.
3. The fix ships in a release and on the website, with a GitHub security advisory that credits you, unless you
   prefer otherwise.

### Supported versions

Security fixes go into the latest release and the website (GitHub Pages), which always runs `main`. Please
update before reporting.

### Scope

In scope: anything that lets a pack, a campaign file, a shared campaign folder or a registry run code, read
or change data it shouldn't, exhaust memory or disk, or leak API keys; the desktop shell (`src-tauri/`); the
build and release pipeline.

Out of scope: problems that need an attacker who already controls the user's device or browser profile, and
the content of packs people choose to install (report those under "Report content" below).

### How Weaver protects users

- Packs are data only. Every import is checked against the schema and a security scan (no markup, scripts,
  links or unsafe images; size, depth and count limits; zip bombs stopped while unpacking).
- No server and no telemetry. Weaver listens on no port and exposes no endpoint, on the website or the
  desktop app. Network calls go only to services the user sets up: their AI provider, their Firebase
  project, registries they add, plus the update check (a read from GitHub, which can be turned off). Requests
  that write to a server go only to the user's own Firebase (and the AI provider, through its SDK). A CI
  check (`npm run audit:network`) fails if network code appears anywhere else, or if the desktop app gains
  sockets or HTTP libraries.
- Shared campaign data is encrypted with a key that is only in the campaign file, and signed by its writer.
- Optional password protection (Settings → Password). A random 256-bit data key encrypts the person's
  records (AES-GCM, each bound to where it's stored): characters, campaigns, notes, assistant chats, their
  identity and signing key, their own and private packs, and an API key kept in app storage. The password is
  never stored; it derives a key (Argon2id, 64 MiB, 2 passes) that wraps the data key, so a copied vault can
  only be attacked by guessing, one costly guess at a time. Weak passwords are refused (an estimate of how
  guessable it is, with English, Portuguese and Spanish dictionaries; only the top score passes), and people are told never to reuse
  an important password. A personal recovery code (about 124 bits) wraps the same key a second time; there is
  no other way in, and the Weaver project holds nothing that opens anyone's data. The person's sync folder or
  Firebase and their backup files are sealed with the same key, and files dropped into a protected folder
  unsealed are ignored.
- Files saved to pass on (characters, campaigns, GM transfers, packs, and backups while protection is off)
  can get a password, asked each time. Each such file has its own random key, sealed the same way (AES-GCM,
  Argon2id, weak passwords refused), and no recovery code. The file's name and what kind of file it is stay readable.
- The desktop app keeps API keys in the system keychain. The website keeps them in the browser's storage for
  this site; use a browser profile you trust, or the desktop app, if that matters to you.
- The website and the desktop app run with a strict Content-Security-Policy (no inline or remote scripts, no
  plugins, no form submissions).
- The desktop app can only read and write files and folders the user picked in a system dialog. Those
  grants are remembered across restarts; nothing else on the disk is reachable.

### Known limitations

- The website is served from `weavercom.github.io`, an origin shared with any other GitHub Pages site of the
  WeaverCom organization. The organization publishes only this project there.
- Desktop builds are not code-signed yet.
- Password protection guards data at rest (a copied profile, backup or sync folder, a lost device while
  Weaver is closed). It can't protect against harmful software running on the device while Weaver is
  unlocked. Turning it on doesn't erase older unencrypted copies the browser may keep internally until it
  compacts its storage. Campaign names cached for campaign sync stay unencrypted, and so do
  files saved to share when the person chooses no password for them.

## Report content or ask for removal

Weaver bundles only the System Reference Documents 5.1 and 5.2 (CC-BY-4.0). It does not host, distribute or
check any other content: packs are made, imported and shared by their authors, and private packs stay on the
user's device.

If you believe something in this repository (code, docs, a bundled or example pack) infringes your rights,
open an issue at <https://github.com/WeaverCom/Weaver/issues> titled "Content report" or use the private reporting above, and tell us:

- what the material is and where it is in the repository;
- why you believe it infringes your rights, and that you are the rights holder or act for them;
- how to contact you.

We review reports promptly and remove material that should not be here while we look into it.

## Not affiliated

Weaver is an independent project. It is not affiliated with, endorsed or sponsored by Wizards of the Coast or
D&D Beyond. Weaver never connects to D&D Beyond.
