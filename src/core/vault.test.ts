import { describe, expect, it } from "vitest";
import {
  isSealed,
  isSealedFile,
  isVault,
  vaultOutdated,
  keyId,
  makeVault,
  newDataKey,
  openFile,
  openJson,
  openKey,
  openVault,
  sealFile,
  sealJson,
  sealKey,
  sealWithPassword,
  WrongPassword,
} from "./vault";
import { protect, reveal, setDataKey } from "../storage/keyring";

// Cheaper than real vaults, so the tests stay quick (the least a vault accepts).
const FAST = { name: "argon2id", m: 8192, t: 1, p: 1 } as const;

describe("password vault", () => {
  it("opens with the right password only, and gives back the same key", async () => {
    const key = await newDataKey();
    const vault = await makeVault(key, "correct horse", FAST);
    expect(isVault(vault)).toBe(true);
    expect(JSON.stringify(vault)).not.toContain("correct horse");
    const opened = await openVault(vault, "correct horse");
    expect(await keyId(opened)).toBe(vault.keyId);
    await expect(openVault(vault, "wrong horse")).rejects.toBeInstanceOf(WrongPassword);
  });

  it("a new password keeps the same key", async () => {
    const key = await newDataKey();
    const a = await makeVault(key, "first password", FAST);
    const b = await makeVault(await openVault(a, "first password"), "second password", FAST);
    expect(b.keyId).toBe(a.keyId);
    expect(b.salt).not.toBe(a.salt);
  });

  it("refuses vaults asking for absurd work", async () => {
    const vault = await makeVault(await newDataKey(), "whatever1", FAST);
    expect(isVault({ ...vault, kdf: { ...FAST, m: 64 } })).toBe(false);
    expect(isVault({ ...vault, kdf: { ...FAST, m: 2 ** 30 } })).toBe(false);
    expect(isVault({ ...vault, kdf: { name: "pbkdf2", iterations: 1 } })).toBe(false);
    expect(isVault({ ...vault, kdf: { name: "md5" } })).toBe(false);
  });

  it("older PBKDF2 vaults still open, and are marked for an upgrade", async () => {
    const key = await newDataKey();
    const old = await makeVault(key, "older password", { name: "pbkdf2", iterations: 100_000 });
    expect(vaultOutdated(old)).toBe(true);
    expect(await keyId(await openVault(old, "older password"))).toBe(old.keyId);
    expect(vaultOutdated(await makeVault(key, "older password"))).toBe(false);
  });

  it("seals records bound to where they're kept", async () => {
    const key = await newDataKey();
    const sealed = await sealJson(key, { name: "Aria" }, "characters/1");
    expect(isSealed(sealed)).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain("Aria");
    expect(await openJson(key, sealed, "characters/1")).toEqual({ name: "Aria" });
    await expect(openJson(key, sealed, "characters/2")).rejects.toThrow();
    await expect(openJson(await newDataKey(), sealed, "characters/1")).rejects.toThrow();
  });

  it("a sealed file carries its vault and opens with the password", async () => {
    const key = await newDataKey();
    const vault = await makeVault(key, "backup pass", FAST);
    const file = await sealFile(key, vault, "weaver-backup", '{"hello":1}');
    expect(isSealedFile(JSON.parse(JSON.stringify(file)))).toBe(true);
    expect(await openFile(file, "backup pass")).toBe('{"hello":1}');
    await expect(openFile(file, "nope nope")).rejects.toBeInstanceOf(WrongPassword);
  });

  it("a file to pass on gets its own key each time, and opens with its password", async () => {
    const [a, b] = [await sealWithPassword("weaver-characters", "Aria", "file pass", FAST), await sealWithPassword("weaver-characters", "Aria", "file pass", FAST)];
    expect(isSealedFile(JSON.parse(JSON.stringify(a)))).toBe(true);
    expect(JSON.stringify(a)).not.toContain("Aria");
    expect(a.vault.keyId).not.toBe(b.vault.keyId);
    expect(await openFile(a, "file pass")).toBe("Aria");
    await expect(openFile(a, "other pass")).rejects.toBeInstanceOf(WrongPassword);
    // Changed on the way: refused, not opened wrong.
    await expect(openFile({ ...a, sealed: b.sealed }, "file pass")).rejects.toThrow();
  });

  it("an old key sealed with the new one comes back", async () => {
    const [a, b] = [await newDataKey(), await newDataKey()];
    expect(await keyId(await openKey(await sealKey(a, b, "x"), b, "x"))).toBe(await keyId(a));
  });
});

describe("records in storage", () => {
  it("stay as they are without a key, are sealed with one, and open while moving between keys", async () => {
    setDataKey(undefined);
    expect(await protect("characters", "1", { a: 1 })).toEqual({ a: 1 });
    const [old, next] = [await newDataKey(), await newDataKey()];
    setDataKey(old);
    const sealed = await protect("characters", "1", { a: 1 });
    expect(isSealed(sealed)).toBe(true);
    expect(await protect("characters", "1", { a: 1 }, null)).toEqual({ a: 1 });
    // Halfway through a move: the new key is current, the record is still under the old one.
    setDataKey(next, old);
    expect(await reveal("characters", "1", sealed)).toEqual({ a: 1 });
    setDataKey(undefined);
    await expect(reveal("characters", "1", sealed)).rejects.toThrow(/locked/);
  });
});

import { looksLikeCode, newRecoveryCode, openVaultWithCode, withRecovery } from "./vault";

describe("recovery code", () => {
  it("is long, random, readable, and opens the same key as the password", async () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^([2-9A-HJKMNP-Z]{5}-){4}[2-9A-HJKMNP-Z]{5}$/);
    expect(newRecoveryCode()).not.toBe(code);
    expect(looksLikeCode(code.toLowerCase().replaceAll("-", " "))).toBe(true);
    expect(looksLikeCode("my password here")).toBe(false);
    const key = await newDataKey();
    const vault = await withRecovery(await makeVault(key, "the password", FAST), key, code);
    expect(isVault(vault)).toBe(true);
    expect(JSON.stringify(vault)).not.toContain(code);
    expect(await keyId(await openVaultWithCode(vault, code.toLowerCase()))).toBe(vault.keyId);
    expect(await keyId(await openVault(vault, "the password"))).toBe(vault.keyId);
    await expect(openVaultWithCode(vault, newRecoveryCode())).rejects.toBeInstanceOf(WrongPassword);
  });
});
