# Publishing a pack

A pack is a JSON file (or a `.zip` with `pack.json` at the root plus images). Anyone can make one and anyone can host a registry.

## 1. Make it

- **In the app:** open the **Workshop** tab, create a pack, add entries from templates (or copy an existing entry from a public pack and change it), and fix everything the **Check** panel reports.
- **An adventure:** open the campaign, then **⋯ > Make an adventure of it**. The file is a pack with one `adventure` entry, and other GMs open it from **New campaign**. What's in private packs stays behind (only the names you wrote show), and so do players, session notes and the campaign's connection.
- **By hand:** start from `examples/packs/college-of-embers/pack.json` and point your editor at `schema/pack.schema.json` for validation. The rules data you can use (modifiers, granted spells, resources, spell choices, AC formulas...) is listed in `docs/ARCHITECTURE.md` under "Rules as data".

Use `packId:entityId` to build on other packs (e.g. a subclass with `"classRef": "srd-5-2:bard"`) and list those packs in `dependencies`.

## 2. Check the license

Whoever creates or shares a pack is responsible for its content. Every pack declares a `license`:

- your own writing (choose a license such as CC-BY-4.0, CC0 or "All rights reserved");
- open content such as the SRD (CC-BY-4.0). If you copy SRD text, keep the SRD attribution in the manifest's `attribution`.

**Private packs** (converted from data files the user imported) can't be published: the Workshop and the signing tool refuse them.

## 3. Export and share

Workshop → **Test bench** makes sample characters with your pack and shows what breaks. Then **Export pack**. Weaver shows the file's **SHA-256**. When you share the file anywhere (forum, Discord, your site), post the SHA-256 next to it so people can compare it in the import screen. Choose **Without a password** for a pack you publish: registries only read plain packs.

Use semantic versions: bump **patch** for fixes, **minor** for new content, **major** when you remove or rename ids (characters that use them would lose them).

## 4. List it in a registry

A registry is a static `index.json` you can host for free (GitHub Pages, a gist, any web server):

```json
{ "format": "weaver.registry", "version": 1, "name": "My Hub",
  "packs": [ { "id": "...", "name": "...", "version": "1.0.0", "url": "https://.../my-pack-1.0.0.json",
               "sha256": "...", "license": "CC-BY-4.0", "ruleset": "5e-2024", "authors": ["..."], "description": "..." } ] }
```

Generate an entry with `npm run sign -- my-pack.json --url https://.../my-pack-1.0.0.json --unsigned` (it runs the same checks as the app and prints the entry). See `registry/index.example.json`. A pack's `url` may also be relative to the index. Users add your index URL under **Packs → Find packs online → Other pack lists**; Weaver checks the SHA-256 of every download and shows updates when you raise the version.

A campaign (a pack with an `adventure`) in a list also shows under **Campaigns → New campaign → Find campaigns online…**. `npm run sign` writes the two parts it needs into the entry: `adventure` (levels, players, sessions, language, how many heroes) and `dependencies`. Weaver offers to install those packs with it, looking first in the campaign's own list, so list them there too.

## 5. Put it in Weaver's own list

The list everyone's Weaver searches is [WeaverCom/community](https://github.com/WeaverCom/community). To get something in it:

- **A pack:** open it in the Workshop, then **Share online…** under "Check and export".
- **A campaign:** open it, then **⋯ > Make an adventure of it > Share online…**. Weaver asks the players about their heroes first.

Weaver saves one `.zip` with a folder for it and for each of your own packs it needs, and opens a form on GitHub that takes that file. Someone looks at it, and it's in the list minutes after they approve it. To offer a new version, raise the version and hand it in the same way.

## 6. Official packs (maintainers)

Official packs are signed with an Ed25519 key whose public half is built into Weaver (`TRUSTED_KEYS` in `src/core/registryClient.ts`).

1. Once: `npm run sign -- --generate-key` (writes the private key to `~/.config/weaver/signing-key.json` with owner-only permissions; never commit it) and add the printed public key to `TRUSTED_KEYS`.
2. Per release: `npm run sign -- pack.json --url https://...` and put the printed entry (with `signature` and `keyId`) in the official index.

A signed entry whose signature doesn't match a trusted key is refused; unsigned entries install as Community.
