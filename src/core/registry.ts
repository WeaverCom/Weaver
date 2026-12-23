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

export function qualify(ref: string, packId: string): string {
  return ref.includes(":") ? ref : `${packId}:${ref}`;
}

/** A readable name for an entry whose pack isn't here, from its id: `my-pack:blood-hunter` is "Blood Hunter". */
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
  /** Which packs' entries are offered in lists and searches; every pack still resolves by ref. */
  private listed: (packId: string) => boolean = () => true;

  /**
   * The same content where lists and searches only offer some packs, while refs from every pack still
   * resolve (a character keeps working with an entry the lists no longer offer).
   */
  withListing(listed: (packId: string) => boolean): ContentRegistry {
    const reg = new ContentRegistry();
    reg.packs = this.packs;
    reg.entities = this.entities;
    reg.listed = listed;
    return reg;
  }

  /** The ruleset of the pack an entry comes from. */
  rulesetOf(packId: string): string | undefined {
    return this.packs.get(packId)?.ruleset;
  }

  /**
   * Load packs. Dependencies are checked across the whole set, so order does
   * not matter. Throws RegistryError listing every problem found.
   */
  static from(packs: Pack[]): ContentRegistry {
    const reg = new ContentRegistry();
    const errors: string[] = [];

    for (const pack of packs) {
      if (reg.packs.has(pack.manifest.id)) {
        errors.push(`duplicate pack id "${pack.manifest.id}"`);
        continue;
      }
      reg.packs.set(pack.manifest.id, pack.manifest);
      for (const entity of pack.content) {
        const ref = `${pack.manifest.id}:${entity.id}`;
        if (reg.entities.has(ref)) errors.push(`duplicate entity "${ref}"`);
        reg.entities.set(ref, { ...entity, ref, packId: pack.manifest.id } as IndexedEntity);
      }
    }

    for (const m of reg.packs.values()) {
      for (const [dep, minVersion] of Object.entries(m.dependencies)) {
        const found = reg.packs.get(dep);
        if (!found) errors.push(`pack "${m.id}" needs "${dep}" which is not enabled`);
        else if (compareVersions(found.version, minVersion) < 0) errors.push(`pack "${m.id}" needs "${dep}" >= ${minVersion}, found ${found.version}`);
      }
    }

    for (const e of reg.entities.values()) {
      if (e.kind === "subclass") {
        const target = reg.entities.get(qualify(e.classRef, e.packId));
        if (target?.kind !== "class") errors.push(`subclass "${e.ref}" points to unknown class "${e.classRef}"`);
      }
    }

    if (errors.length) throw new RegistryError(errors.join("\n"));
    return reg;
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

  all<K extends EntityKind>(kind: K): IndexedEntity<K>[] {
    return [...this.entities.values()].filter((e): e is IndexedEntity<K> => e.kind === kind && this.listed(e.packId));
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
    for (const e of this.entities.values()) {
      if ((kind && e.kind !== kind) || !this.listed(e.packId)) continue;
      const hay = `${e.name} ${e.tags.join(" ")} ${e.description}`.toLowerCase();
      if (!q || hay.includes(q)) out.push(e);
      if (out.length >= limit) break;
    }
    return out;
  }
}

export type { ClassDef };
