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
- No server and no telemetry. Network calls go only to services the user sets up: their AI provider, their
  Firebase project, registries they add.
- Shared campaign data is encrypted with a key that is only in the campaign file, and signed by its writer.
- The desktop app keeps API keys in the system keychain. The website keeps them in the browser's storage for
  this site; use a browser profile you trust, or the desktop app, if that matters to you.
- The website and the desktop app run with a strict Content-Security-Policy (no inline or remote scripts).

### Known limitations

- The website is served from `weavercom.github.io`, an origin shared with any other GitHub Pages site of the
  WeaverCom organization. The organization publishes only this project there.
- The desktop app may read and write files in the user's home folder, so that a sync folder chosen once keeps
  working after a restart. Narrowing this is planned.
- Desktop builds are not code-signed yet.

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
