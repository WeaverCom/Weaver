import { describe, expect, it } from "vitest";
import { newCampaign, type Campaign } from "../core/campaign";
import { newCharacter } from "../core/character";
import { newIdentity, type Identity } from "../core/identity";
import { NotApprovedError, OwnedElsewhereError, syncCampaign } from "../core/campaignSync";
import { newCampaignKey } from "../core/seal";
import { claimProject, firebaseTransport, parseFirebaseConfig, PART_CHARS, personalStore, projectOwner, WrongKeyError, type IdentityAccess } from "./firebase";
import { syncWith } from "../core/sync";

type Fields = Record<string, { stringValue?: string; timestampValue?: string }>;

/**
 * A fake Firebase: anonymous sign-up, token refresh, and a Firestore that applies the same checks as
 * FIRESTORE_RULES (owner, GM, approved member). Counts document reads like Firestore bills them.
 */
function fakeFirebase(opts: { anonymousOff?: boolean; oldRules?: boolean } = {}) {
  const docs = new Map<string, Fields>();
  const refresh = new Map<string, string>(); // refresh token -> uid
  let users = 0;
  let clock = 0;
  let reads = 0;
  const uidOf = (init?: RequestInit) => String((init?.headers as Record<string, string>)?.Authorization ?? "").replace("Bearer token-", "");
  const campaignOf = (path: string) => path.split("/").slice(0, 2).join("/");
  const isDm = (path: string, uid: string) => docs.get(campaignOf(path))?.owner?.stringValue === uid;
  const isMember = (path: string, uid: string) => docs.get(`${campaignOf(path)}/members/${uid}`)?.status?.stringValue === "approved";
  const canRead = (path: string, uid: string) => {
    const parts = path.split("/");
    if (parts[0] === "people") return parts[1] === uid;
    if (parts[0] === "weaver") return !opts.oldRules;
    if (parts[2] === "members") return isDm(path, uid) || parts[3] === uid;
    return isDm(path, uid) || isMember(path, uid);
  };
  function canWrite(path: string, uid: string, next: Fields | undefined): boolean {
    const parts = path.split("/");
    if (parts[0] === "people") return parts[1] === uid;
    if (parts[0] === "weaver") return !opts.oldRules && next?.owner?.stringValue === uid && Object.keys(next).length === 1;
    const existing = docs.get(path);
    if (parts.length === 2) return existing ? isDm(path, uid) && (!next || next.owner?.stringValue === existing.owner?.stringValue) : next?.owner?.stringValue === uid;
    if (parts[2] === "members") return existing ? isDm(path, uid) : parts[3] === uid && next?.status?.stringValue === "pending";
    if (parts[2] === "parts") {
      if (opts.oldRules) return false;
      if (!next) return isDm(path, uid) || existing?.owner?.stringValue === uid;
      return parts[3].split("~")[0] === uid && next.owner?.stringValue === uid && (isDm(path, uid) || isMember(path, uid));
    }
    if (!next) return isDm(path, uid) || existing?.owner?.stringValue === uid;
    if (!existing) return isMember(path, uid) && next.owner?.stringValue === uid;
    return isMember(path, uid) && existing.owner?.stringValue === uid && next.owner?.stringValue === uid;
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const denied = () => json(403, { error: { status: "PERMISSION_DENIED", message: "Missing or insufficient permissions." } });

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("accounts:signUp")) {
      if (opts.anonymousOff) return json(400, { error: { message: "ADMIN_ONLY_OPERATION" } });
      const uid = `uid${++users}`;
      refresh.set(`r-${uid}`, uid);
      return json(200, { localId: uid, idToken: `token-${uid}`, refreshToken: `r-${uid}`, expiresIn: "3600" });
    }
    if (url.includes("securetoken")) {
      const uid = refresh.get(decodeURIComponent(String(init?.body).split("refresh_token=")[1]));
      return uid ? json(200, { user_id: uid, id_token: `token-${uid}`, refresh_token: `r-${uid}`, expires_in: "3600" }) : json(400, { error: { message: "INVALID_REFRESH_TOKEN" } });
    }
    const uid = uidOf(init);
    const method = init?.method ?? "GET";
    if (url.endsWith(":commit")) {
      const { writes } = JSON.parse(String(init?.body));
      for (const w of writes) {
        if (w.delete) {
          const path = decodeURIComponent(w.delete.split("/documents/")[1]);
          if (!canWrite(path, uid, undefined)) return denied();
          docs.delete(path);
          continue;
        }
        const path = decodeURIComponent(w.update.name.split("/documents/")[1]);
        const existing = docs.get(path);
        if (w.currentDocument?.exists === false && existing) return json(400, { error: { status: "FAILED_PRECONDITION" } });
        if (w.currentDocument?.exists === true && !existing) return json(404, { error: { status: "NOT_FOUND" } });
        // Firestore's own limit: 1 MiB per document (field values plus names; close enough here).
        if (JSON.stringify(w.update.fields).length > 1_048_576) return json(400, { error: { status: "INVALID_ARGUMENT", message: "Document exceeds maximum size" } });
        let next: Fields = w.updateMask ? { ...existing, ...Object.fromEntries(w.updateMask.fieldPaths.map((f: string) => [f, w.update.fields[f]])) } : { ...w.update.fields };
        for (const tr of w.updateTransforms ?? []) next = { ...next, [tr.fieldPath]: { timestampValue: `2026-01-01T00:00:${String(++clock).padStart(2, "0")}.5Z` } };
        if (!canWrite(path, uid, next)) return denied();
        docs.set(path, next);
      }
      return json(200, {});
    }
    const after = decodeURIComponent(url.split("/documents/")[1]);
    if (after.endsWith(":runQuery")) {
      const parent = after.replace(":runQuery", "");
      const q = JSON.parse(String(init?.body)).structuredQuery;
      const coll = q.from[0].collectionId;
      if (!canRead(`${parent}/${coll}/x`, uid) && !(coll === "members" && isDm(parent, uid))) return denied();
      const f = q.where?.fieldFilter;
      const rows = [...docs]
        .filter(([k]) => k.startsWith(`${parent}/${coll}/`) && k.split("/").length === 4)
        .filter(([, d]) => {
          if (!f) return true;
          const v = d[f.field.fieldPath];
          return f.op === "EQUAL" ? v?.stringValue === f.value.stringValue : (v?.timestampValue ?? "") > f.value.timestampValue;
        });
      reads += Math.max(1, rows.length);
      return json(200, rows.length ? rows.map(([name, fields]) => ({ document: { name: `projects/p/databases/(default)/documents/${name}`, fields } })) : [{ readTime: "x" }]);
    }
    const path = after;
    if (method === "GET") {
      reads++;
      if (!canRead(path, uid)) return denied();
      const d = docs.get(path);
      return d ? json(200, { name: path, fields: d }) : json(404, { error: { status: "NOT_FOUND" } });
    }
    if (method === "DELETE") {
      if (!canWrite(path, uid, undefined)) return denied();
      docs.delete(path);
      return json(200, {});
    }
    return json(400, {});
  }) as typeof fetch;
  return { fetchImpl, docs, reads: () => reads };
}

async function device(): Promise<IdentityAccess & { me: Identity }> {
  let me = await newIdentity();
  return {
    get me() {
      return me;
    },
    load: async () => me,
    save: async (i) => {
      me = i;
    },
  };
}

describe("Firebase campaign channel", () => {
  const base = { kind: "firebase" as const, apiKey: "AIzaSyExampleKey123" };

  it("reads the config snippet Firebase shows", () => {
    const link = parseFirebaseConfig(`const firebaseConfig = {\n  apiKey: "AIzaSyExampleKey123",\n  authDomain: "x.firebaseapp.com",\n  projectId: "my-campaign-1234",\n};`);
    expect(link).toEqual({ kind: "firebase", apiKey: "AIzaSyExampleKey123", projectId: "my-campaign-1234" });
    expect(parseFirebaseConfig("nothing here")).toBeUndefined();
  });

  it("a player must be approved before seeing the campaign; then the party fills in", async () => {
    const fb = fakeFirebase();
    const dmDev = await device();
    const playerDev = await device();
    const link = { ...base, projectId: "proj-a", key: newCampaignKey(), dmKey: dmDev.me.signing.publicKey };
    const dm: Campaign = { ...newCampaign("Tuesday", "5e-2024"), link };
    const dmT = firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: dmDev });
    const plT = firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: playerDev });

    let dmRound = await syncCampaign(dmT, dm, { signer: dmDev.me.signing });
    const player: Campaign = { ...dm, role: "player", updatedAt: "2000-01-01T00:00:00.000Z" };
    await expect(syncCampaign(plT, player, { signer: playerDev.me.signing })).rejects.toThrow(NotApprovedError);
    expect(await plT.joinStatus()).toBe("none");
    await plT.requestJoin("Ana");
    expect((await dmT.pendingMembers()).map((m) => m.name)).toEqual(["Ana"]);
    await dmT.setMember(await plT.uid(), "approved");

    const hero = { ...newCharacter("Mira"), campaignId: dm.id };
    const pr = await syncCampaign(plT, player, { signer: playerDev.me.signing, mine: [hero] });
    expect(pr.sent).toBe(1);
    expect(pr.campaign?.name).toBe("Tuesday");
    dmRound = await syncCampaign(dmT, dm, { signer: dmDev.me.signing, cursor: dmRound.cursor });
    expect(dmRound.campaign?.party.map((c) => c.name)).toEqual(["Mira"]);
    // Nothing new: the GM's next look costs one read for the query, no character reads.
    const before = fb.reads();
    const quiet = await syncCampaign(dmT, dmRound.campaign!, { signer: dmDev.me.signing, cursor: dmRound.cursor });
    expect(quiet.received).toBe(0);
    expect(fb.reads() - before).toBe(1);
    // Firestore holds only ciphertext.
    expect(JSON.stringify([...fb.docs.values()])).not.toContain("Mira");
  });

  it("a declined or unknown device can't read; another identity can't overwrite a character until released", async () => {
    const fb = fakeFirebase();
    const dmDev = await device();
    const p1 = await device();
    const p2 = await device();
    const link = { ...base, projectId: "proj-b", key: newCampaignKey(), dmKey: dmDev.me.signing.publicKey };
    const dm: Campaign = { ...newCampaign("T", "5e-2024"), link };
    const dmT = firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: dmDev });
    await syncCampaign(dmT, dm, { signer: dmDev.me.signing });
    const t1 = firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: p1 });
    const t2 = firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: p2 });
    await t1.requestJoin("Ana");
    await t2.requestJoin("Ana (new laptop)");
    await dmT.setMember(await t1.uid(), "approved");
    await dmT.setMember(await t2.uid(), "approved");
    const hero = { ...newCharacter("Mira"), campaignId: dm.id };
    await t1.writeCharacter(hero.id, "sealed-1");
    await expect(t2.writeCharacter(hero.id, "sealed-2")).rejects.toThrow(OwnedElsewhereError);
    await dmT.removeCharacter(hero.id); // released by the GM
    await t2.writeCharacter(hero.id, "sealed-2");
    await dmT.setMember(await t1.uid(), "declined");
    await expect(t1.readCampaign()).rejects.toThrow(NotApprovedError);
  });

  it("the same identity on a second device can still act as the GM", async () => {
    const fb = fakeFirebase();
    const laptop = await device();
    const link = { ...base, projectId: "proj-c", key: newCampaignKey(), dmKey: laptop.me.signing.publicKey };
    const dm: Campaign = { ...newCampaign("T", "5e-2024"), link };
    await syncCampaign(firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: laptop }), dm, { signer: laptop.me.signing });
    // The phone receives the laptop's identity (sync folder or code).
    let copy = laptop.me;
    const phone: IdentityAccess = { load: async () => copy, save: async (i) => void (copy = i) };
    const r = await syncCampaign(
      firebaseTransport(link, dm.id, { fetchImpl: fb.fetchImpl, identity: phone }),
      { ...dm, updatedAt: new Date(Date.now() + 5000).toISOString() },
      { signer: copy.signing },
    );
    expect(r.sent).toBe(1);
  });

  /** A sealed-looking text this long needs several documents. */
  const big = (tag: string) => `${tag}:${"x".repeat(PART_CHARS * 2 + 1000)}`;
  async function approvedParty(fb: ReturnType<typeof fakeFirebase>, projectId: string) {
    const dmDev = await device();
    const p1 = await device();
    const p2 = await device();
    const link = { ...base, projectId, key: newCampaignKey(), dmKey: dmDev.me.signing.publicKey };
    const id = newCampaign("T", "5e-2024").id;
    const dmT = firebaseTransport(link, id, { fetchImpl: fb.fetchImpl, identity: dmDev });
    const t1 = firebaseTransport(link, id, { fetchImpl: fb.fetchImpl, identity: p1 });
    const t2 = firebaseTransport(link, id, { fetchImpl: fb.fetchImpl, identity: p2 });
    return { dmT, t1, t2, approve: async (t: typeof t1) => (await t.requestJoin("P"), await dmT.setMember(await t.uid(), "approved")) };
  }
  const partDocs = (fb: ReturnType<typeof fakeFirebase>) => [...fb.docs.keys()].filter((k) => k.includes("/parts/"));

  it("stores a campaign and characters too big for one document, in parts", async () => {
    const fb = fakeFirebase();
    const { dmT, t1, approve } = await approvedParty(fb, "proj-big");
    await dmT.writeCampaign(big("campaign-1")); // the first write, before the campaign exists
    await approve(t1);
    expect(await t1.readCampaign()).toBe(big("campaign-1"));
    for (const [k, d] of fb.docs) if (k.startsWith("campaigns/")) expect(JSON.stringify(d).length).toBeLessThan(1_048_576);

    // A new write replaces the old parts; the old record's parts are gone afterwards.
    await dmT.writeCampaign(big("campaign-2"));
    expect(await t1.readCampaign()).toBe(big("campaign-2"));
    expect(partDocs(fb)).toHaveLength(2);

    await t1.writeCharacter("hero", big("hero-1"));
    expect((await dmT.listCharacters()).find((r) => r.id === "hero")?.text).toBe(big("hero-1"));
    // Back under the limit: one document, no parts left for it.
    await t1.writeCharacter("hero", "small");
    expect((await dmT.listCharacters()).find((r) => r.id === "hero")?.text).toBe("small");
    await dmT.removeCharacter("hero");
    await dmT.writeCampaign("small campaign");
    expect(partDocs(fb)).toEqual([]);
  });

  it("someone else can't write a big record, and outdated rules are explained", async () => {
    const fb = fakeFirebase();
    const { dmT, t1, t2, approve } = await approvedParty(fb, "proj-big2");
    await dmT.writeCampaign("small");
    await approve(t1);
    await approve(t2);
    await t1.writeCharacter("hero", big("mine"));
    await expect(t2.writeCharacter("hero", big("theirs"))).rejects.toThrow(OwnedElsewhereError);
    // The refused write leaves no parts behind, and the record is untouched.
    expect(partDocs(fb)).toHaveLength(2);
    expect((await dmT.listCharacters())[0].text).toBe(big("mine"));
    // A player can't write the campaign, big or not.
    await expect(t1.writeCampaign(big("nope"))).rejects.toThrow(/another device/);

    const old = fakeFirebase({ oldRules: true });
    const party = await approvedParty(old, "proj-old");
    await expect(party.dmT.writeCampaign(big("c"))).rejects.toThrow(/latest security rules/);
  });

  it("explains a project with anonymous sign-in off", async () => {
    const fb = fakeFirebase({ anonymousOff: true });
    const t = firebaseTransport({ ...base, projectId: "proj-d" }, "c1", { fetchImpl: fb.fetchImpl, identity: await device() });
    await expect(t.readCampaign()).rejects.toThrow(/Anonymous sign-in is off/);
  });
});

describe("a Firebase someone already set up", () => {
  const link = { kind: "firebase" as const, apiKey: "AIzaSyExampleKey123", projectId: "taken" };

  it("knows whose project it is, and who takes it over", async () => {
    const fb = fakeFirebase();
    const first = { fetchImpl: fb.fetchImpl, identity: await device() };
    const second = { fetchImpl: fb.fetchImpl, identity: await device() };
    expect(await projectOwner(link, first)).toBe("free");
    await claimProject(link, first);
    expect(await projectOwner(link, first)).toBe("mine");
    expect(await projectOwner(link, second)).toBe("taken");
    await claimProject(link, second); // quietly: whoever was first stays
    expect(await projectOwner(link, first)).toBe("mine");
    await claimProject(link, { ...second, over: true });
    expect(await projectOwner(link, second)).toBe("mine");
    expect(await projectOwner(link, first)).toBe("taken");
  });

  it("can't tell with the rules from before, and carries on", async () => {
    const fb = fakeFirebase({ oldRules: true });
    const opts = { fetchImpl: fb.fetchImpl, identity: await device() };
    await claimProject(link, opts);
    expect(await projectOwner(link, opts)).toBe("unknown");
  });

  it("gives a campaign's place to one person only", async () => {
    const fb = fakeFirebase();
    const gm = firebaseTransport(link, "camp", { fetchImpl: fb.fetchImpl, identity: await device() });
    const other = firebaseTransport(link, "camp", { fetchImpl: fb.fetchImpl, identity: await device() });
    expect(await gm.reserve()).toBe("free");
    expect(await gm.reserve()).toBe("free"); // reserved, nothing written yet: trying again is no overwrite
    expect(await other.reserve()).toBe("taken");
    await gm.writeCampaign("sealed");
    expect(await gm.reserve()).toBe("mine");
    expect(await other.reserve()).toBe("taken");
    // Even an approved player, who can read it, isn't its GM.
    await other.requestJoin("Ana");
    await gm.setMember(await other.uid(), "approved");
    expect(await other.reserve()).toBe("taken");
    expect(await gm.readCampaign()).toBe("sealed");
  });
});

describe("Firebase for one person's devices", () => {
  const link = { apiKey: "AIzaSyExampleKey123", projectId: "mine", key: newCampaignKey(), createdAt: "2026-01-01T00:00:00Z" };

  it("keeps two devices in step, encrypted, reading only what changed", async () => {
    const fb = fakeFirebase();
    const pc = await device();
    const phone = await device();
    const pcStore = personalStore(link, { fetchImpl: fb.fetchImpl, identity: pc });
    await pcStore.refresh(); // signs in
    phone.save({ ...phone.me, firebase: pc.me.firebase }); // what a transfer code carries
    const phoneStore = personalStore(link, { fetchImpl: fb.fetchImpl, identity: phone });

    const hero = { ...newCharacter("srd-5-2"), name: "Blair", updatedAt: "2026-01-02T00:00:00Z" };
    await syncWith(pcStore, { characters: [hero], campaigns: [], tombstones: {} });
    expect([...fb.docs.values()].some((d) => d.data?.stringValue?.includes("Blair"))).toBe(false);

    await phoneStore.refresh();
    const got = await syncWith(phoneStore, { characters: [], campaigns: [], tombstones: {} });
    expect(got.save.characters.map((c) => c.name)).toEqual(["Blair"]);

    // The phone renames; the PC sees it on its next refresh, and only that document is read.
    await syncWith(phoneStore, { characters: [{ ...hero, name: "Blair II", updatedAt: "2026-01-03T00:00:00Z" }], campaigns: [], tombstones: {} });
    const before = fb.reads();
    await pcStore.refresh();
    expect(fb.reads() - before).toBe(1);
    const back = await syncWith(pcStore, { characters: [hero], campaigns: [], tombstones: {} });
    expect(back.save.characters.map((c) => c.name)).toEqual(["Blair II"]);
  });

  it("another sign-in can't read your space, and a wrong key is reported", async () => {
    const fb = fakeFirebase();
    const pc = await device();
    const pcStore = personalStore(link, { fetchImpl: fb.fetchImpl, identity: pc });
    await pcStore.refresh();
    await pcStore.write("characters/a.json", "{}");
    const stranger = personalStore(link, { fetchImpl: fb.fetchImpl, identity: await device() });
    await stranger.refresh();
    expect(await stranger.list("characters")).toEqual([]);
    const wrongKey = await device();
    wrongKey.save({ ...wrongKey.me, firebase: pc.me.firebase });
    const lost = personalStore({ ...link, key: newCampaignKey() }, { fetchImpl: fb.fetchImpl, identity: wrongKey });
    await expect(lost.refresh()).rejects.toThrow(WrongKeyError);

    // Starting over: everything there is deleted (whole and split files), then the new key works.
    await pcStore.write("characters/b.json", "x".repeat(PART_CHARS * 2));
    await lost.clear();
    expect([...fb.docs.keys()].filter((k) => k.startsWith("people/"))).toEqual([]);
    await lost.refresh();
    await lost.write("characters/a.json", "{}");
    await lost.refresh();
    expect(await lost.read("characters/a.json")).toBe("{}");
  });

  /** A character with a picture big enough to need several documents. */
  const bigHero = (name: string, updatedAt: string) => {
    let picture = "data:image/jpeg;base64,";
    // Random, so it can't be compressed: about 1.9 MB once encrypted and sealed.
    while (picture.length < 1_400_000) picture += Math.random().toString(36).slice(2);
    const c = newCharacter("srd-5-2");
    return { ...c, id: "big", name, updatedAt, appearance: { ...c.appearance, portrait: picture } };
  };
  const twoDevices = async (fb: ReturnType<typeof fakeFirebase>) => {
    const pc = await device();
    const phone = await device();
    const pcStore = personalStore(link, { fetchImpl: fb.fetchImpl, identity: pc });
    await pcStore.refresh();
    phone.save({ ...phone.me, firebase: pc.me.firebase });
    return { pcStore, phoneStore: personalStore(link, { fetchImpl: fb.fetchImpl, identity: phone }) };
  };

  it("syncs a character too big for one Firebase document, in parts", async () => {
    const fb = fakeFirebase();
    const { pcStore, phoneStore } = await twoDevices(fb);
    const hero = bigHero("Blair", "2026-01-02T00:00:00Z");
    await syncWith(pcStore, { characters: [hero], campaigns: [], tombstones: {} });
    const docs = [...fb.docs.keys()].filter((k) => k.includes("characters~big.json"));
    expect(docs.length).toBeGreaterThan(2);
    for (const k of docs) expect(fb.docs.get(k)!.data!.stringValue!.length).toBeLessThanOrEqual(PART_CHARS);

    await phoneStore.refresh();
    const got = await syncWith(phoneStore, { characters: [], campaigns: [], tombstones: {} });
    expect(got.save.characters[0]?.name).toBe("Blair");
    expect(got.save.characters[0]?.appearance.portrait).toBe(hero.appearance.portrait);

    // It shrinks again (the picture removed): one document, and the parts are gone.
    const small = { ...hero, name: "Blair II", appearance: { ...hero.appearance, portrait: undefined }, updatedAt: "2026-01-03T00:00:00Z" };
    await syncWith(phoneStore, { characters: [small], campaigns: [], tombstones: {} });
    expect([...fb.docs.keys()].filter((k) => k.includes("~~big"))).toEqual([]);
    await pcStore.refresh();
    const back = await syncWith(pcStore, { characters: [hero], campaigns: [], tombstones: {} });
    expect(back.save.characters[0]?.name).toBe("Blair II");
  });

  it("keeps the previous copy while a split write is still going on", async () => {
    const fb = fakeFirebase();
    const { pcStore, phoneStore } = await twoDevices(fb);
    await syncWith(pcStore, { characters: [bigHero("First", "2026-01-02T00:00:00Z")], campaigns: [], tombstones: {} });
    await phoneStore.refresh();
    expect((await syncWith(phoneStore, { characters: [], campaigns: [], tombstones: {} })).save.characters[0]?.name).toBe("First");

    // A newer head whose parts haven't all arrived: the phone keeps "First" rather than reading half a file.
    await syncWith(pcStore, { characters: [bigHero("Second", "2026-01-03T00:00:00Z")], campaigns: [], tombstones: {} });
    const lastPart = [...fb.docs.keys()]
      .filter((k) => /~~big~~\d+$/.test(k))
      .sort()
      .at(-1)!;
    fb.docs.delete(lastPart);
    await phoneStore.refresh();
    expect(await phoneStore.read("characters/big.json")).toContain('"First"');
  });

  it("uses the newest copy when an older Weaver wrote the file whole", async () => {
    const fb = fakeFirebase();
    const { pcStore, phoneStore } = await twoDevices(fb);
    await syncWith(pcStore, { characters: [bigHero("Split", "2026-01-02T00:00:00Z")], campaigns: [], tombstones: {} });
    // An older Weaver doesn't see the split copy and writes its own, later.
    await pcStore.write("characters/big.json", JSON.stringify({ ...newCharacter("srd-5-2"), id: "big", name: "Whole", updatedAt: "2026-01-04T00:00:00Z" }));
    await phoneStore.refresh();
    expect(await phoneStore.read("characters/big.json")).toContain('"Whole"');
  });
});
