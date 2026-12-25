/**
 * The GM's own Firebase project as a campaign channel, through Firebase's public REST APIs (no SDK).
 *
 * - Players need no setup: each person signs in anonymously once per project, and that sign-in is part
 *   of their identity (core/identity.ts), so it follows them to their other devices.
 * - The GM approves who joins: opening the campaign file only sends a join request. Until the GM
 *   approves it, that identity can't read the campaign or the party (see FIRESTORE_RULES).
 * - Each record can be changed only by the identity that created it; the GM can also remove ("release")
 *   a character so the player can send it again from a new identity.
 * - Reads are kept low for the free plan: changes are found with a query on a server timestamp.
 *
 * Layout: campaigns/{campaignId}                 { data, owner, syncedAt }
 *         campaigns/{campaignId}/members/{uid}   { name, status: pending|approved|declined, requestedAt }
 *         campaigns/{campaignId}/characters/{id} { data, owner, syncedAt }
 *         campaigns/{campaignId}/parts/{uid~record~write~n} { data, owner, syncedAt }
 *         weaver/owner                           { owner }  who set the project up (projectOwner below)
 * `data` is a sealed record (core/seal.ts): encrypted with the campaign key and signed.
 *
 * Firestore keeps at most 1 MiB in a document, and a campaign with maps, or a character with a portrait, is
 * often bigger. Such a record is split: its own document holds the first part in `bigData` (not `data`, so
 * Weaver 0.3 and earlier never read half a record) with the number of parts and a write id, and the rest go
 * in `parts`, named after the writer's sign-in (nobody can take or block someone else's), the record and
 * the write. Parts are written first and the record's document last; the previous write's parts are
 * deleted after, so a reader never mixes two writes.
 */
import { getIdentity, saveIdentity } from "./identityStore";
import type { CampaignLink } from "../core/campaign";
import type { Identity, PersonalSync } from "../core/identity";
import type { SyncStore } from "../core/sync";
import { seal, unseal } from "../core/seal";
import { NotApprovedError, OwnedElsewhereError, type CampaignTransport } from "../core/campaignSync";
import { msg } from "../i18n";

export type FirebaseLink = Extract<CampaignLink, { kind: "firebase" }>;

export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function campaignDoc(id) { return /databases/$(database)/documents/campaigns/$(id); }
    function memberDoc(id) { return /databases/$(database)/documents/campaigns/$(id)/members/$(request.auth.uid); }
    function isDm(id) {
      return request.auth != null && exists(campaignDoc(id)) && get(campaignDoc(id)).data.owner == request.auth.uid;
    }
    function isMember(id) {
      return request.auth != null && exists(memberDoc(id)) && get(memberDoc(id)).data.status == "approved";
    }

    match /campaigns/{campaignId} {
      allow read: if isDm(campaignId) || isMember(campaignId);
      allow create: if request.auth != null && request.resource.data.owner == request.auth.uid;
      allow update: if isDm(campaignId) && request.resource.data.owner == resource.data.owner;
      allow delete: if isDm(campaignId);

      match /members/{uid} {
        allow read: if isDm(campaignId) || (request.auth != null && request.auth.uid == uid);
        allow create: if request.auth != null && request.auth.uid == uid && request.resource.data.status == "pending";
        allow update, delete: if isDm(campaignId);
      }

      // Parts of records too big for one document, named "<writer's uid>~...".
      match /parts/{partId} {
        allow read: if isDm(campaignId) || isMember(campaignId);
        allow create, update: if request.auth != null && partId.split("~")[0] == request.auth.uid
                              && request.resource.data.owner == request.auth.uid
                              && (isDm(campaignId) || isMember(campaignId));
        allow delete: if isDm(campaignId) || (request.auth != null && resource.data.owner == request.auth.uid);
      }

      match /characters/{characterId} {
        allow read: if isDm(campaignId) || isMember(campaignId);
        allow create: if isMember(campaignId) && request.resource.data.owner == request.auth.uid;
        allow update: if isMember(campaignId) && resource.data.owner == request.auth.uid
                      && request.resource.data.owner == resource.data.owner;
        allow delete: if isDm(campaignId) || (request.auth != null && resource.data.owner == request.auth.uid);
      }
    }

    // Who set this project up, so Weaver can ask before someone else does. It gives no access to anything.
    match /weaver/owner {
      allow get: if request.auth != null;
      allow create, update: if request.auth != null && request.resource.data.owner == request.auth.uid
                            && request.resource.data.keys().hasOnly(["owner"]);
    }

    // One person's own devices (Settings > Sync between devices): only that person.
    match /people/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}`;

/** Reads apiKey and projectId from the config snippet Firebase shows ("const firebaseConfig = {...}"). */
export function parseFirebaseConfig(text: string): FirebaseLink | undefined {
  const pick = (k: string) => new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`).exec(text)?.[1];
  const apiKey = pick("apiKey");
  const projectId = pick("projectId");
  return apiKey && projectId ? { kind: "firebase", apiKey, projectId } : undefined;
}

export class FirebaseError extends Error {}
/** The person's synced space holds data sealed with another key (an earlier connection, or another device's). */
export class WrongKeyError extends FirebaseError {}
class DeniedError extends FirebaseError {}

/** No answer at all: no internet, or something in between blocks it. */
export class UnreachableError extends FirebaseError {}

async function call(fetchImpl: typeof fetch, url: string, init: RequestInit, missingOk = false): Promise<Response> {
  const res = await fetchImpl(url, init).catch(() => {
    throw new UnreachableError(msg("Couldn't reach Firebase. Check your internet connection."));
  });
  if (!res.ok && !(missingOk && res.status === 404)) {
    let detail = `${res.status}`;
    try {
      const body = await res.json();
      detail = (Array.isArray(body) ? body[0] : body)?.error?.message ?? body?.error?.status ?? detail;
    } catch {
      /* not JSON */
    }
    if (/ADMIN_ONLY_OPERATION|OPERATION_NOT_ALLOWED/.test(detail)) throw new FirebaseError(msg("Anonymous sign-in is off in this Firebase project. Turn it on in Authentication > Sign-in method."));
    if (res.status === 403 || /PERMISSION_DENIED/.test(detail)) throw new DeniedError(msg("Firebase refused access. Check that the security rules from Weaver are published."));
    if (res.status === 404) throw new FirebaseError(msg("No Firestore database in this project. Create one in Firestore Database."));
    if (res.status === 429 || /RESOURCE_EXHAUSTED/.test(detail)) throw new FirebaseError(msg("This Firebase project used up today's free quota. Syncing resumes tomorrow."));
    throw new FirebaseError(`Firebase: ${detail}`);
  }
  return res;
}

/** Where the person's sign-ins are kept: their identity (tests pass their own). */
export interface IdentityAccess {
  load(): Promise<Identity>;
  save(i: Identity): Promise<void>;
}
const defaultIdentity: IdentityAccess = { load: getIdentity, save: saveIdentity };

const tokens = new Map<string, { uid: string; idToken: string; expiresAt: number }>();

async function signIn(link: FirebaseLink, fetchImpl: typeof fetch, who: IdentityAccess): Promise<{ uid: string; idToken: string }> {
  const me = await who.load();
  const known = me.firebase[link.projectId];
  const cacheKey = `${link.projectId}:${known?.uid ?? ""}`;
  const cached = tokens.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached;
  if (known) {
    const res = await call(fetchImpl, `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(link.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(known.refreshToken)}`,
    });
    const b = await res.json();
    const t = { uid: b.user_id, idToken: b.id_token, expiresAt: Date.now() + Number(b.expires_in) * 1000 };
    tokens.set(cacheKey, t);
    return t;
  }
  const res = await call(fetchImpl, `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(link.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const b = await res.json();
  const latest = await who.load();
  await who.save({ ...latest, firebase: { ...latest.firebase, [link.projectId]: { uid: b.localId, refreshToken: b.refreshToken, createdAt: new Date().toISOString() } } });
  const t = { uid: b.localId, idToken: b.idToken, expiresAt: Date.now() + Number(b.expiresIn) * 1000 };
  tokens.set(`${link.projectId}:${b.localId}`, t);
  return t;
}

/** Whose project it is: this person's, nobody's yet, someone else's, or unknown (its rules are from before this was kept). */
export type ProjectOwner = "mine" | "free" | "taken" | "unknown";
type Options = { fetchImpl?: typeof fetch; identity?: IdentityAccess };

async function ownerCall(link: Pick<FirebaseLink, "apiKey" | "projectId">, opts: Options) {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const { uid, idToken } = await signIn({ kind: "firebase", apiKey: link.apiKey, projectId: link.projectId }, fetchImpl, opts.identity ?? defaultIdentity);
  const root = `projects/${link.projectId}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" };
  return { uid, root, send: (path: string, init: RequestInit = {}) => call(fetchImpl, `https://firestore.googleapis.com/v1/${root}${path}`, { ...init, headers }, true) };
}

/** Who set this project up. Signs in, so it also finds out whether anonymous sign-in is on. */
export async function projectOwner(link: Pick<FirebaseLink, "apiKey" | "projectId">, opts: Options = {}): Promise<ProjectOwner> {
  const { uid, send } = await ownerCall(link, opts);
  try {
    const res = await send("/weaver/owner");
    // No such document, or no database at all: connecting says which.
    if (res.status === 404) return "free";
    return ((await res.json()) as Doc).fields?.owner?.stringValue === uid ? "mine" : "taken";
  } catch (e) {
    if (e instanceof DeniedError) return "unknown";
    throw e;
  }
}

/** Projects already noted since Weaver opened: once is enough. */
const claimed = new Set<string>();

/**
 * Notes this person as the one who set the project up; with `over`, in place of whoever was. It's only used to
 * ask before connecting, so a refusal (older rules, or someone was first) changes nothing.
 */
export async function claimProject(link: Pick<FirebaseLink, "apiKey" | "projectId">, opts: Options & { over?: boolean } = {}): Promise<void> {
  if (claimed.has(link.projectId) && !opts.over) return;
  try {
    const { uid, root, send } = await ownerCall(link, opts);
    if (!opts.identity) claimed.add(link.projectId);
    const write = { update: { name: `${root}/weaver/owner`, fields: { owner: { stringValue: uid } } }, ...(opts.over ? {} : { currentDocument: { exists: false } }) };
    await send(":commit", { method: "POST", body: JSON.stringify({ writes: [write] }) });
  } catch {
    /* see above */
  }
}

type Value = { stringValue?: string; timestampValue?: string };
type Doc = { name: string; fields?: Record<string, Value>; updateTime?: string };

/** Firestore timestamps have 0–9 fraction digits: pad so they compare as text. */
const normStamp = (s: string) => s.replace(/(\.\d+)?Z$/, (_, f: string | undefined) => `.${(f ?? ".").slice(1).padEnd(9, "0")}Z`);

export interface Member {
  uid: string;
  name: string;
  status: "pending" | "approved" | "declined";
  requestedAt: string;
}

export interface FirebaseTransport extends CampaignTransport {
  uid(): Promise<string>;
  /**
   * Before the GM connects: takes the campaign's place in the project if it's empty ("free"). "mine": this
   * person connected the campaign here before, so writing replaces that copy. "taken": someone else did, and
   * the rules never let this person write it.
   */
  reserve(): Promise<"free" | "mine" | "taken">;
  joinStatus(): Promise<"none" | Member["status"]>;
  requestJoin(name: string): Promise<void>;
  pendingMembers(): Promise<Member[]>;
  members(): Promise<Member[]>;
  setMember(uid: string, status: "approved" | "declined"): Promise<void>;
  removeMember(uid: string): Promise<void>;
}

/**
 * What each record's document holds, as last written or read on this device: its split head, or null when
 * it's whole. Lets a write know which old parts to delete without reading the document first every time.
 */
const knownHeads = new Map<string, { v: string; n: number; first: string; owner: string } | null>();

export function firebaseTransport(link: FirebaseLink, campaignId: string, opts: { fetchImpl?: typeof fetch; identity?: IdentityAccess } = {}): FirebaseTransport {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const who = opts.identity ?? defaultIdentity;
  const root = `projects/${link.projectId}/databases/(default)/documents`;
  const api = `https://firestore.googleapis.com/v1/${root}`;
  const campaignPath = `campaigns/${encodeURIComponent(campaignId)}`;

  async function req(url: string, init: RequestInit = {}, missingOk = false) {
    const s = await signIn(link, fetchImpl, who);
    return call(fetchImpl, url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${s.idToken}`, "Content-Type": "application/json" } }, missingOk);
  }
  async function commitData(path: string, text: string) {
    const { uid } = await signIn(link, fetchImpl, who);
    await req(`${api}:commit`, {
      method: "POST",
      body: JSON.stringify({
        writes: [
          {
            update: { name: `${root}/${path}`, fields: { data: { stringValue: text }, owner: { stringValue: uid } } },
            updateTransforms: [{ fieldPath: "syncedAt", setToServerValue: "REQUEST_TIME" }],
          },
        ],
      }),
    });
  }
  /** A split record's head: its write id, part count, first part and who wrote it. */
  type Head = { v: string; n: number; first: string; owner: string };
  const headOf = (d: Doc | undefined): Head | undefined => {
    const f = d?.fields;
    return f?.bigData?.stringValue !== undefined ? { v: f.v?.stringValue ?? "", n: Number(f.parts?.stringValue) || 1, first: f.bigData.stringValue, owner: f.owner?.stringValue ?? "" } : undefined;
  };
  const partName = (owner: string, of: string, v: string, i: number) => `${campaignPath}/parts/${encodeURIComponent(`${owner}~${of}~${v}~${i}`)}`;
  async function getDoc(path: string): Promise<Doc | undefined> {
    const res = await req(`${api}/${path}`, {}, true);
    return res.status === 404 ? undefined : ((await res.json()) as Doc);
  }
  /** The text of a stored record, joining its parts; undefined when a part is gone (a newer write replaced it). */
  const cacheKey = (path: string) => `${link.projectId}/${path}`;
  async function textOf(d: Doc, of: string): Promise<string | undefined> {
    const h = headOf(d);
    knownHeads.set(cacheKey(d.name.split("/documents/").pop() ?? d.name), h ?? null);
    if (!h) return d.fields?.data?.stringValue;
    const out = [h.first];
    for (let i = 1; i < h.n; i++) {
      let part: Doc | undefined;
      try {
        part = await getDoc(partName(h.owner, of, h.v, i));
      } catch (e) {
        if (e instanceof DeniedError) throw rulesOutdated();
        throw e;
      }
      if (!part) return undefined;
      out.push(part.fields?.data?.stringValue ?? "");
    }
    return out.join("");
  }
  /** Whether this sign-in is the campaign's GM or an approved player. */
  async function allowedHere(uid: string): Promise<boolean> {
    try {
      const c = await getDoc(campaignPath);
      if (c?.fields?.owner?.stringValue === uid) return true;
      return (await getDoc(`${campaignPath}/members/${uid}`))?.fields?.status?.stringValue === "approved";
    } catch {
      return false;
    }
  }
  const deletes = (h: Head | undefined, of: string) => (h ? Array.from({ length: h.n - 1 }, (_, k) => ({ delete: `${root}/${partName(h.owner, of, h.v, k + 1)}` })) : []);
  async function commit(writes: unknown[]) {
    await req(`${api}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
  }
  /**
   * Writes a record to its document, split over parts when it doesn't fit. `before` is the document as it
   * was (for the parts to delete after).
   */
  async function putData(path: string, of: string, text: string) {
    const { uid } = await signIn(link, fetchImpl, who);
    // What the document holds now: remembered, or read once (missing, or not readable yet, counts as new).
    let before: Head | undefined;
    let exists = true;
    if (knownHeads.has(cacheKey(path))) before = knownHeads.get(cacheKey(path)) ?? undefined;
    else {
      try {
        const d = await getDoc(path);
        exists = !!d;
        before = headOf(d);
      } catch (e) {
        if (!(e instanceof DeniedError)) throw e;
        exists = false;
      }
    }
    const stamp = [{ fieldPath: "syncedAt", setToServerValue: "REQUEST_TIME" }];
    if (text.length <= PART_CHARS) {
      await commitData(path, text);
      knownHeads.set(cacheKey(path), null);
    } else {
      const chunks: string[] = [];
      for (let i = 0; i < text.length; i += PART_CHARS) chunks.push(text.slice(i, i + PART_CHARS));
      const v = crypto.randomUUID().slice(0, 8);
      const partWrites = chunks.slice(1).map((c, k) => ({
        update: { name: `${root}/${partName(uid, of, v, k + 1)}`, fields: { data: { stringValue: c }, owner: { stringValue: uid } } },
        updateTransforms: stamp,
      }));
      const head = {
        update: { name: `${root}/${path}`, fields: { bigData: { stringValue: chunks[0] }, parts: { stringValue: String(chunks.length) }, v: { stringValue: v }, owner: { stringValue: uid } } },
        updateTransforms: stamp,
      };
      const mine: Head = { v, n: chunks.length, first: chunks[0], owner: uid };
      // A campaign's parts can only be written once the campaign exists (they check who its GM is): a new
      // one gets its document first. Nobody has joined it yet, so nobody reads it half-written.
      const headFirst = of === "campaign" && !exists;
      if (headFirst) await commit([head]);
      try {
        for (let i = 0; i < partWrites.length; i += PARTS_PER_COMMIT) await commit(partWrites.slice(i, i + PARTS_PER_COMMIT));
      } catch (e) {
        // Refused to the GM or an approved player: the rules are the old ones. Anyone else: the usual refusal.
        if (e instanceof DeniedError && (await allowedHere(uid))) throw rulesOutdated();
        throw e;
      }
      if (!headFirst) {
        try {
          await commit([head]);
        } catch (e) {
          // The record isn't ours to write: take back the parts just written.
          await commit(deletes(mine, of)).catch(() => undefined);
          throw e;
        }
      }
      knownHeads.set(cacheKey(path), mine);
    }
    if (before) await commit(deletes(before, of)).catch(() => undefined);
  }
  async function query(collectionId: string, where?: object): Promise<Doc[]> {
    const res = await req(`${api}/${campaignPath}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...(where && { where }) } }) });
    const rows: { document?: Doc }[] = await res.json();
    return rows.flatMap((r) => (r.document ? [r.document] : []));
  }
  const toMember = (d: Doc): Member => ({
    uid: d.name.split("/").pop()!,
    name: d.fields?.name?.stringValue ?? "",
    status: (d.fields?.status?.stringValue as Member["status"]) ?? "pending",
    requestedAt: d.fields?.requestedAt?.stringValue ?? "",
  });

  const t: FirebaseTransport = {
    async uid() {
      return (await signIn(link, fetchImpl, who)).uid;
    },
    async reserve() {
      const { uid } = await signIn(link, fetchImpl, who);
      try {
        const d = await getDoc(campaignPath);
        if (d) {
          if (d.fields?.owner?.stringValue !== uid) return "taken";
          return d.fields.data || d.fields.bigData ? "mine" : "free";
        }
      } catch (e) {
        // The rules refuse alike a campaign that isn't there and someone else's: creating it tells.
        if (!(e instanceof DeniedError)) throw e;
      }
      try {
        await commit([{ update: { name: `${root}/${campaignPath}`, fields: { owner: { stringValue: uid } } }, currentDocument: { exists: false } }]);
        return "free";
      } catch (e) {
        if (!(e instanceof DeniedError) && !(e instanceof FirebaseError && /exists|PRECONDITION/i.test(e.message))) throw e;
        // Refused even one's own member record: Weaver's rules aren't published. That's the error to show.
        await getDoc(`${campaignPath}/members/${uid}`);
        return "taken";
      }
    },
    async readCampaign() {
      try {
        // A split campaign whose parts were just replaced by a newer write: read it again.
        for (let attempt = 0; attempt < 3; attempt++) {
          const d = await getDoc(campaignPath);
          if (!d) return undefined;
          const text = await textOf(d, "campaign");
          if (text !== undefined) return text;
        }
        throw new FirebaseError(msg("The campaign is being updated. Syncing again in a moment."));
      } catch (e) {
        if (e instanceof DeniedError) throw new NotApprovedError(msg("Waiting for your GM to approve this device."));
        throw e;
      }
    },
    async writeCampaign(text) {
      try {
        await putData(campaignPath, "campaign", text);
      } catch (e) {
        if (e instanceof DeniedError)
          throw new FirebaseError(msg("This campaign belongs to another device. Use the computer that connected it, or copy that computer's transfer code here (Settings)."));
        throw e;
      }
    },
    async listCharacters(since) {
      const where = since ? { fieldFilter: { field: { fieldPath: "syncedAt" }, op: "GREATER_THAN", value: { timestampValue: since } } } : undefined;
      const out: { id: string; text: string; stamp: string }[] = [];
      for (const d of await query("characters", where)) {
        const id = decodeURIComponent(d.name.split("/").pop()!);
        // A part gone means a newer write of it came after this query: the next round picks that one up.
        const text = await textOf(d, `c-${id}`);
        if (text === undefined) continue;
        out.push({ id, text, stamp: normStamp(d.fields?.syncedAt?.timestampValue ?? d.updateTime ?? "1970-01-01T00:00:00Z") });
      }
      return out;
    },
    async writeCharacter(id, text) {
      try {
        await putData(`${campaignPath}/characters/${encodeURIComponent(id)}`, `c-${id}`, text);
      } catch (e) {
        if (!(e instanceof DeniedError)) throw e;
        if ((await t.joinStatus()) === "approved") throw new OwnedElsewhereError(msg("This character was first sent from another device. Ask your GM to unlock it."));
        throw new NotApprovedError(msg("Waiting for your GM to approve this device."));
      }
    },
    async removeCharacter(id) {
      const path = `${campaignPath}/characters/${encodeURIComponent(id)}`;
      const h = headOf(await getDoc(path).catch(() => undefined));
      await req(`${api}/${path}`, { method: "DELETE" }, true);
      if (h) await commit(deletes(h, `c-${id}`)).catch(() => undefined);
      knownHeads.delete(cacheKey(path));
    },
    async joinStatus() {
      const { uid } = await signIn(link, fetchImpl, who);
      const res = await req(`${api}/${campaignPath}/members/${uid}`, {}, true);
      if (res.status === 404) return "none";
      return toMember(await res.json()).status;
    },
    async requestJoin(name) {
      const { uid } = await signIn(link, fetchImpl, who);
      await req(`${api}:commit`, {
        method: "POST",
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${root}/${campaignPath}/members/${uid}`,
                fields: { name: { stringValue: name.slice(0, 80) }, status: { stringValue: "pending" }, requestedAt: { stringValue: new Date().toISOString() } },
              },
              currentDocument: { exists: false },
            },
          ],
        }),
      });
    },
    pendingMembers: async () => (await query("members", { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "pending" } } })).map(toMember),
    members: async () => (await query("members")).map(toMember),
    async setMember(uid, status) {
      await req(`${api}:commit`, {
        method: "POST",
        body: JSON.stringify({
          writes: [
            { update: { name: `${root}/${campaignPath}/members/${uid}`, fields: { status: { stringValue: status } } }, updateMask: { fieldPaths: ["status"] }, currentDocument: { exists: true } },
          ],
        }),
      });
    },
    async removeMember(uid) {
      await req(`${api}/${campaignPath}/members/${uid}`, { method: "DELETE" }, true);
    },
  };
  return t;
}

/**
 * The person's own devices, through their own Firebase project: the files a sync folder would hold,
 * one document each under people/{uid}/files, encrypted with the key in their identity. Reads stay low:
 * `refresh()` fetches only what changed since the last call; list and read are served from what it got.
 *
 * Firestore keeps at most 1 MiB in a document, and a character or world with a few pictures is bigger. A
 * file that doesn't fit is split: a head document (`<id>~~big`, with the first part, the number of parts
 * and a write id) and part documents (`<id>~~big~~1`, `~~2`…). Parts are written first and the head last,
 * so a file is only read once every part of that write is there. Heads have no `path` field, which
 * Weaver 0.3 and earlier skip, so an older Weaver never overwrites them; when a file exists both ways
 * (an older device wrote it whole), the most recently written copy is used.
 */
export interface PersonalStore extends SyncStore {
  refresh(): Promise<void>;
  /** Deletes everything in the person's synced space (to start over when its key is lost). */
  clear(): Promise<void>;
}

/** Parts were refused to someone allowed to write: the project has the rules from before records could be split. */
const rulesOutdated = () =>
  new FirebaseError(
    msg(
      'This campaign\'s Firebase needs Weaver\'s latest security rules to hold big pictures. The GM copies them ("Copy the security rules", below) and publishes them in Firebase ("Open the rules in Firebase": paste, then Publish).',
    ),
  );

/** Characters of sealed text per document: well under 1 MiB with the field names and path. */
export const PART_CHARS = 800_000;
/** Parts per commit: Firestore takes up to 10 MiB in one request. */
const PARTS_PER_COMMIT = 8;

type Copy = { stamp: string; data: string };
type BigCopy = { stamp: string; v: string; n: number; first: string };

export function personalStore(link: PersonalSync, opts: { fetchImpl?: typeof fetch; identity?: IdentityAccess } = {}): PersonalStore {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const who = opts.identity ?? defaultIdentity;
  const fb: FirebaseLink = { kind: "firebase", apiKey: link.apiKey, projectId: link.projectId };
  const root = `projects/${link.projectId}/databases/(default)/documents`;
  const api = `https://firestore.googleapis.com/v1/${root}`;
  const files = new Map<string, string>();
  /** The latest whole copy and the latest split copy of each file, as last seen. */
  const whole = new Map<string, Copy>();
  const split = new Map<string, BigCopy>();
  /** Parts seen so far, by `path|write id|index`; they can arrive in an earlier refresh than their head. */
  const parts = new Map<string, string>();
  let cursor: string | undefined;
  const docId = (path: string) => path.replaceAll("/", "~");
  const bigId = (path: string, i = 0) => `${docId(path)}~~big${i ? `~~${i}` : ""}`;
  const partKey = (path: string, v: string, i: number) => `${path}|${v}|${i}`;

  async function req(url: string, init: RequestInit = {}, missingOk = false) {
    const s = await signIn(fb, fetchImpl, who);
    return call(fetchImpl, url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${s.idToken}`, "Content-Type": "application/json" } }, missingOk);
  }
  const base = async () => `people/${(await signIn(fb, fetchImpl, who)).uid}`;
  const commit = (writes: unknown[]) => req(`${api}:commit`, { method: "POST", body: JSON.stringify({ writes }) });
  const stamped = (name: string, fields: Record<string, Value>) => ({ update: { name, fields }, updateTransforms: [{ fieldPath: "syncedAt", setToServerValue: "REQUEST_TIME" }] });

  /** All parts of a split copy joined, fetching any this device hasn't seen; undefined if one is missing. */
  async function joinParts(path: string, b: BigCopy): Promise<string | undefined> {
    const out = [b.first];
    for (let i = 1; i < b.n; i++) {
      let data = parts.get(partKey(path, b.v, i));
      if (data === undefined) {
        const res = await req(`${api}/${await base()}/files/${bigId(path, i)}`, {}, true);
        if (res.status === 404) return undefined;
        const f = ((await res.json()) as Doc).fields;
        if (f?.v?.stringValue !== b.v) return undefined;
        data = f?.data?.stringValue ?? "";
        parts.set(partKey(path, b.v, i), data);
      }
      out.push(data);
    }
    return out.join("");
  }

  /** Deletes for the parts of an earlier split write that the new one doesn't overwrite. */
  async function staleParts(path: string, keep: number) {
    const old = split.get(path);
    const at = await base();
    const out: unknown[] = [];
    for (let i = Math.max(1, keep); i < (old?.n ?? 0); i++) out.push({ delete: `${root}/${at}/files/${bigId(path, i)}` });
    return out;
  }

  return {
    async refresh() {
      const where = cursor ? { fieldFilter: { field: { fieldPath: "syncedAt" }, op: "GREATER_THAN", value: { timestampValue: cursor } } } : undefined;
      const res = await req(`${api}/${await base()}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "files" }], ...(where && { where }) } }) });
      const rows: { document?: Doc }[] = await res.json();
      const changed = new Set<string>();
      for (const { document: d } of rows) {
        if (!d) continue;
        const f = d.fields ?? {};
        const raw = f.syncedAt?.timestampValue;
        if (raw && (!cursor || normStamp(raw) > normStamp(cursor))) cursor = raw;
        const stamp = normStamp(raw ?? d.updateTime ?? "1970-01-01T00:00:00Z");
        const data = f.data?.stringValue ?? "";
        const path = f.path?.stringValue;
        const head = f.bigPath?.stringValue;
        const partOf = f.partOf?.stringValue;
        if (path) {
          whole.set(path, { stamp, data });
          changed.add(path);
        } else if (head) {
          split.set(head, { stamp, v: f.v?.stringValue ?? "", n: Number(f.parts?.stringValue) || 1, first: data });
          changed.add(head);
        } else if (partOf) parts.set(partKey(partOf, f.v?.stringValue ?? "", Number(f.index?.stringValue)), data);
      }
      for (const path of changed) {
        const w = whole.get(path);
        const b = split.get(path);
        let data: string | undefined;
        if (b && (!w || b.stamp > w.stamp)) {
          data = await joinParts(path, b);
          // A part is missing (that write is still going on): keep what this device has until next time.
          if (data === undefined) continue;
        } else data = w?.data;
        if (data === undefined) continue;
        const opened = await unseal(data, { key: link.key });
        if (typeof opened?.value === "string") files.set(path, opened.value);
        else throw new WrongKeyError(msg("Your synced data can't be read with this device's key. Copy the transfer code from a device that syncs, and paste it here."));
      }
    },
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.keys()].filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/")).map((p) => p.slice(prefix.length));
    },
    async read(path) {
      return files.get(path);
    },
    async write(path, text) {
      const data = await seal(text, { key: link.key });
      const at = `${root}/${await base()}/files`;
      if (data.length <= PART_CHARS) {
        // Fits in one document. A split copy left from when it was bigger goes, so it can't win later.
        const old = split.get(path);
        await commit([
          stamped(`${at}/${docId(path)}`, { path: { stringValue: path }, data: { stringValue: data } }),
          ...(old ? [{ delete: `${at}/${bigId(path)}` }, ...(await staleParts(path, 0))] : []),
        ]);
        split.delete(path);
      } else {
        const chunks: string[] = [];
        for (let i = 0; i < data.length; i += PART_CHARS) chunks.push(data.slice(i, i + PART_CHARS));
        const v = crypto.randomUUID();
        const partWrites = chunks
          .slice(1)
          .map((c, k) => stamped(`${at}/${bigId(path, k + 1)}`, { partOf: { stringValue: path }, v: { stringValue: v }, index: { stringValue: String(k + 1) }, data: { stringValue: c } }));
        for (let i = 0; i < partWrites.length; i += PARTS_PER_COMMIT) await commit(partWrites.slice(i, i + PARTS_PER_COMMIT));
        // The head last: until it's written, other devices keep using the previous copy.
        await commit([
          stamped(`${at}/${bigId(path)}`, { bigPath: { stringValue: path }, v: { stringValue: v }, parts: { stringValue: String(chunks.length) }, data: { stringValue: chunks[0] } }),
          ...(await staleParts(path, chunks.length)),
        ]);
        split.set(path, { stamp: "", v, n: chunks.length, first: chunks[0] });
      }
      files.set(path, text);
    },
    async clear() {
      const at = await base();
      const res = await req(`${api}/${at}:runQuery`, {
        method: "POST",
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "files" }], select: { fields: [{ fieldPath: "__name__" }] } } }),
      });
      const names = ((await res.json()) as { document?: Doc }[]).flatMap((r) => (r.document ? [r.document.name] : []));
      for (let i = 0; i < names.length; i += 400) await commit(names.slice(i, i + 400).map((name) => ({ delete: name })));
      files.clear();
      whole.clear();
      split.clear();
      parts.clear();
      cursor = undefined;
    },
    async remove(path) {
      const at = await base();
      await req(`${api}/${at}/files/${docId(path)}`, { method: "DELETE" }, true);
      if (split.has(path)) {
        await commit([{ delete: `${root}/${at}/files/${bigId(path)}` }, ...(await staleParts(path, 0))]);
        split.delete(path);
      }
      whole.delete(path);
      files.delete(path);
    },
  };
}
