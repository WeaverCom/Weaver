/**
 * In-memory index of every enabled pack's content.
 * Keys are fully qualified refs: `packId:entityId`.
 */
import type { ClassDef, Entity, EntityKind, Pack, PackManifest, SubclassDef } from "./schema";

export type IndexedEntity<K extends EntityKind = EntityKind> = Extract<Entity, { kind: K }> & {
  /** Fully qualified ref, `packId:entityId`. */
  ref: string;
  packId: string;
};

export class RegistryError extends Error {}

/** Why a pack can't be loaded with the others. */
export interface PackProblem {
  packId: string;
  /** Needs a pack that isn't there, one of another edition, or a newer version of it; or has a mistake of its own. */
  kind: "missing" | "edition" | "old" | "broken";
  /** The pack it needs. */
  dep?: string;
  version?: string;
  /** In plain words, for whoever makes the pack. */
  message: string;
}

/** Does anything in the pack refer to an entry of another pack ("srd-5-1:fighter")? */
export const pointsInto = (pack: Pick<Pack, "content">, packId: string) => JSON.stringify(pack.content).includes(`"${packId}:`);

export function qualify(ref: string, packId: string): string {
  return ref.includes(":") ? ref : `${packId}:${ref}`;
}

/** A readable name for an entry whose pack isn't here, from its id: `my-pack:ember-knight` is "Ember Knight". */
export function nameFromRef(ref: string): string {
  return ref
    .slice(ref.indexOf(":") + 1)
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export class ContentRegistry {
  private packs = new Map<string, PackManifest>();
  private entities = new Map<string, IndexedEntity>();
  /** The same entries by kind: lists are asked for many times on every change, and only ever for one kind. */
  private kinds = new Map<string, IndexedEntity[]>();
  /** Which packs' entries are offered in lists and searches; every pack still resolves by ref. */
  private listed: (packId: string) => boolean = () => true;
  /** Which entries lists and searches offer, among the listed packs (a campaign's rules: contentRules.ts). */
  private offered: (e: IndexedEntity) => boolean = () => true;

  /**
   * The same content where lists and searches only offer some packs, while refs from every pack still
   * resolve (a character keeps working with an entry the lists no longer offer).
   */
  withListing(listed: (packId: string) => boolean): ContentRegistry {
    const reg = new ContentRegistry();
    reg.packs = this.packs;
    reg.entities = this.entities;
    reg.kinds = this.kinds;
    reg.listed = listed;
    reg.offered = this.offered;
    return reg;
  }

  /** The same content where lists and searches leave some entries out; their refs still resolve. */
  withOffer(offered: (e: IndexedEntity) => boolean): ContentRegistry {
    const reg = this.withListing(this.listed);
    reg.offered = offered;
    return reg;
  }

  /** Whether an entry may be chosen (always, unless a campaign's rules leave it out). */
  offers(ref: string): boolean {
    const e = this.entities.get(ref);
    return !e || this.offered(e);
  }

  /** The ruleset of the pack an entry comes from. */
  rulesetOf(packId: string): string | undefined {
    return this.packs.get(packId)?.ruleset;
  }

  /** Indexes the packs and lists what's wrong. Dependencies are checked across the whole set, so order does not matter. */
  private static build(packs: Pack[], elsewhere: ReadonlySet<string>): { reg: ContentRegistry; problems: PackProblem[] } {
    const reg = new ContentRegistry();
    const problems: PackProblem[] = [];

    for (const pack of packs) {
      const packId = pack.manifest.id;
      if (reg.packs.has(packId)) {
        problems.push({ packId, kind: "broken", message: `duplicate pack id "${packId}"` });
        continue;
      }
      reg.packs.set(packId, pack.manifest);
      for (const entity of pack.content) {
        const ref = `${packId}:${entity.id}`;
        if (reg.entities.has(ref)) problems.push({ packId, kind: "broken", message: `duplicate entity "${ref}"` });
        reg.entities.set(ref, { ...entity, ref, packId } as IndexedEntity);
      }
    }

    for (const pack of packs) {
      const m = pack.manifest;
      for (const [dep, minVersion] of Object.entries(m.dependencies)) {
        const found = reg.packs.get(dep);
        if (!found) {
          // Turned on, but for another edition: only matters when something in the pack points into it.
          const other = elsewhere.has(dep);
          if (!other || pointsInto(pack, dep)) problems.push({ packId: m.id, kind: other ? "edition" : "missing", dep, message: `pack "${m.id}" needs "${dep}" which is not enabled` });
        } else if (compareVersions(found.version, minVersion) < 0)
          problems.push({ packId: m.id, kind: "old", dep, version: minVersion, message: `pack "${m.id}" needs "${dep}" >= ${minVersion}, found ${found.version}` });
      }
    }

    for (const e of reg.entities.values()) {
      const alike = reg.kinds.get(e.kind);
      if (alike) alike.push(e);
      else reg.kinds.set(e.kind, [e]);
      if (e.kind === "subclass") {
        const target = reg.entities.get(qualify(e.classRef, e.packId));
        if (target?.kind !== "class") problems.push({ packId: e.packId, kind: "broken", message: `subclass "${e.ref}" points to unknown class "${e.classRef}"` });
      }
    }
    return { reg, problems };
  }

  /** Load packs, all or nothing. Throws RegistryError listing every problem found. */
  static from(packs: Pack[]): ContentRegistry {
    const { reg, problems } = ContentRegistry.build(packs, new Set());
    if (problems.length) throw new RegistryError(problems.map((p) => p.message).join("\n"));
    return reg;
  }

  /**
   * Load the packs that can be loaded: one with a problem is left out (and whatever needs it), never the rest.
   * `elsewhere`: ids of packs that are turned on for other editions.
   */
  static load(packs: Pack[], elsewhere: Iterable<string> = []): { registry: ContentRegistry; problems: PackProblem[] } {
    const others = new Set(elsewhere);
    let left = [...new Map(packs.map((p) => [p.manifest.id, p])).values()];
    const all: PackProblem[] = [];
    for (;;) {
      const { reg, problems } = ContentRegistry.build(left, others);
      if (!problems.length) return { registry: reg, problems: all };
      const out = new Set(problems.map((p) => p.packId));
      all.push(...problems);
      left = left.filter((p) => !out.has(p.manifest.id));
      // What was left out is missing for the packs that need it, whatever its edition.
      for (const id of out) others.delete(id);
    }
  }

  manifests(): PackManifest[] {
    return [...this.packs.values()];
  }

  /** The name of the pack an entry comes from (e.g. the book a private pack was made from), for labels. */
  packName(packId: string): string {
    return this.packs.get(packId)?.name ?? packId;
  }

  get(ref: string): IndexedEntity | undefined {
    return this.entities.get(ref);
  }

  getKind<K extends EntityKind>(ref: string, kind: K): IndexedEntity<K> | undefined {
    const e = this.entities.get(ref);
    return e && e.kind === kind ? (e as IndexedEntity<K>) : undefined;
  }

  /** Entries to choose from. */
  all<K extends EntityKind>(kind: K): IndexedEntity<K>[] {
    return this.known(kind).filter((e) => this.offered(e as IndexedEntity));
  }

  /** Every entry of the listed packs, also those that may not be chosen: for finding what a text or a pack names. */
  known<K extends EntityKind>(kind: K): IndexedEntity<K>[] {
    // Always a list of its own: whoever asked may sort it.
    return (this.kinds.get(kind) ?? []).filter((e): e is IndexedEntity<K> => this.listed(e.packId));
  }

  /** Subclasses from every enabled pack that attach to the given class. */
  subclassesOf(classRef: string): IndexedEntity<"subclass">[] {
    return this.all("subclass").filter((s: SubclassDef & { packId: string }) => qualify(s.classRef, s.packId) === classRef);
  }

  /**
   * Lore other packs provide for an entry (e.g. a book's description of a core species), best first:
   * the entry's own pack, then books of the same edition (2024 sources start with X), then the rest.
   */
  loreOf(ref: string): IndexedEntity<"lore">[] {
    const list = this.all("lore").filter((l) => l.target === ref);
    const edition2024 = (this.packs.get(ref.split(":")[0])?.ruleset ?? "") === "5e-2024";
    const score = (l: IndexedEntity<"lore">) => (l.tags.some((t) => /^X[A-Z]+$/.test(t)) === edition2024 ? 0 : 1);
    return list.sort((a, b) => score(a) - score(b));
  }

  /** Case-insensitive search over name, tags and description. */
  search(query: string, kind?: EntityKind, limit = 20): IndexedEntity[] {
    const q = query.trim().toLowerCase();
    const out: IndexedEntity[] = [];
    for (const e of kind ? (this.kinds.get(kind) ?? []) : this.entities.values()) {
      if (!this.listed(e.packId) || !this.offered(e)) continue;
      const hay = `${e.name} ${e.tags.join(" ")} ${e.description}`.toLowerCase();
      if (!q || hay.includes(q)) out.push(e);
      if (out.length >= limit) break;
    }
    return out;
  }
}

export type { ClassDef };
