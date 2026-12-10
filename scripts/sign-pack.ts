// Registry maintainer tool.
//
//   npm run sign -- --generate-key [--key PATH]        create a signing key (default ~/.config/weaver/signing-key.json)
//   npm run sign -- PACK_FILE --url DOWNLOAD_URL [--key PATH] [--unsigned]
//        prints the registry index entry for PACK_FILE (sha256 + Ed25519 signature)
//
// The private key never goes in the repo. Add the printed public key to TRUSTED_KEYS in
// src/core/registryClient.ts only for keys whose packs should show as Official.
import { closeSync, fchmodSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { etc, keygenAsync, signAsync } from "@noble/ed25519";
import { importPack } from "../src/core/importPack.ts";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const keyPath = opt("--key") ?? join(homedir(), ".config", "weaver", "signing-key.json");

async function main() {
  if (args.includes("--generate-key")) {
    const { secretKey, publicKey } = await keygenAsync();
    const keyId = `key-${new Date().toISOString().slice(0, 10)}`;
    mkdirSync(dirname(keyPath), { recursive: true });
    // "wx" creates the file or fails if it exists, in one step: an existing key is never overwritten, and
    // nothing can swap the path between a check and the write. Permissions are set on the open file.
    let fd: number;
    try {
      fd = openSync(keyPath, "wx", 0o600);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`${keyPath} already exists; not overwriting.`);
      throw e;
    }
    try {
      fchmodSync(fd, 0o600);
      writeSync(fd, JSON.stringify({ keyId, secretKey: etc.bytesToHex(secretKey), publicKey: etc.bytesToHex(publicKey) }, null, 2));
    } finally {
      closeSync(fd);
    }
    console.log(`Private key written to ${keyPath} (keep it secret, back it up).`);
    console.log("Public key entry for TRUSTED_KEYS:");
    console.log(JSON.stringify({ id: keyId, name: "Weaver maintainers", publicKey: etc.bytesToHex(publicKey) }, null, 2));
    return;
  }
  const file = args.find((a) => !a.startsWith("--") && a !== opt("--url") && a !== opt("--key"));
  const url = opt("--url");
  if (!file || !url) throw new Error("usage: npm run sign -- PACK_FILE --url DOWNLOAD_URL [--key PATH] [--unsigned]");
  const bytes = new Uint8Array(readFileSync(file));
  // Same checks the app runs on install: schema, sizes, zip safety.
  const { pack, sha256 } = await importPack(bytes, file);
  if (/private/i.test(pack.manifest.license)) throw new Error("Private packs can't be published.");
  const entry: Record<string, unknown> = {
    id: pack.manifest.id,
    name: pack.manifest.name,
    version: pack.manifest.version,
    url,
    sha256,
    license: pack.manifest.license,
    ruleset: pack.manifest.ruleset,
    authors: pack.manifest.authors,
    description: pack.manifest.description.slice(0, 2000),
  };
  if (!args.includes("--unsigned")) {
    const key = JSON.parse(readFileSync(keyPath, "utf8"));
    entry.signature = etc.bytesToHex(await signAsync(new TextEncoder().encode(sha256), etc.hexToBytes(key.secretKey)));
    entry.keyId = key.keyId;
  }
  console.log(JSON.stringify(entry, null, 2));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
