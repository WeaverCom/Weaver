/**
 * Who can use a spell, worked out from the packs' own data (nothing here names a class or a spell):
 * - lists:   classes whose spell list holds it (the spell names the class, or the class lists the spell);
 * - through: classes and subclasses that cast from one of those lists (a fighter subclass using the
 *            wizard's list), or pick from it at some level (a feat or feature choosing from a list);
 * - granted: anything that simply gives the spell (a subclass's always-prepared spells, a species' or
 *            a feat's spells), with the level it comes at.
 */
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { GrantedSpells, SpellChoice, Spellcasting } from "./schema";
import { onSpellList, qualifySpell, resolveSpellRef } from "./spellcasting";

export interface SpellUser {
  /** The entry, when it's loaded; classes named by a spell but missing from the enabled packs have none. */
  ref?: string;
  name: string;
  /** The class a subclass belongs to. */
  parent?: string;
  parentRef?: string;
}
export interface SpellGrant extends SpellUser {
  kind: GrantedSpells["kind"];
  level: number;
}
export interface SpellUses {
  lists: SpellUser[];
  through: (SpellUser & { list: string; listRef: string })[];
  granted: SpellGrant[];
}

/** The kinds of entry that can cast, pick or give spells. */
const GIVERS = ["class", "subclass", "species", "feat", "background"] as const;

type Giver = IndexedEntity & { spellcasting?: Spellcasting; grantedSpells?: GrantedSpells[]; spellChoices?: SpellChoice[]; classRef?: string };

const qualify = (ref: string, packId: string) => (ref.includes(":") ? ref : `${packId}:${ref}`);
/** "artificer" -> "Artificer", for a class a spell names but no enabled pack has. */
const fromId = (ref: string) =>
  (ref.split(":").pop() ?? ref)
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

export function spellUses(spell: IndexedEntity<"spell">, reg: ContentRegistry): SpellUses {
  const user = (e: Giver): SpellUser => {
    const parent = e.kind === "subclass" && e.classRef ? reg.getKind(qualify(e.classRef, e.packId), "class") : undefined;
    return { ref: e.ref, name: e.name, ...(parent ? { parent: parent.name, parentRef: parent.ref } : {}) };
  };

  const classes = reg.all("class");
  const listRefs = new Set(classes.filter((c) => onSpellList(spell, c.ref, reg)).map((c) => c.ref));
  const lists: SpellUser[] = classes.filter((c) => listRefs.has(c.ref)).map((c) => ({ ref: c.ref, name: c.name }));
  // Classes the spell names that no enabled pack defines still show, by name.
  for (const r of spell.classRefs) {
    const ref = qualify(r, spell.packId);
    if (!reg.get(ref) && !lists.some((l) => l.name.toLowerCase() === fromId(ref).toLowerCase())) lists.push({ name: fromId(ref) });
  }

  const through: SpellUses["through"] = [];
  const granted: SpellGrant[] = [];
  const target = spell.ref;
  for (const kind of GIVERS)
    for (const raw of reg.all(kind)) {
      const e = raw as Giver;
      const listRef = e.spellcasting?.spellListRef ? qualify(e.spellcasting.spellListRef, e.packId) : undefined;
      if (listRef && listRef !== e.ref && listRefs.has(listRef)) through.push({ ...user(e), list: reg.get(listRef)?.name ?? fromId(listRef), listRef });
      for (const ch of e.spellChoices ?? []) {
        const ref = ch.listRef ? qualify(ch.listRef, e.packId) : e.kind === "class" ? e.ref : e.classRef ? qualify(e.classRef, e.packId) : undefined;
        if (ref && ref !== e.ref && listRefs.has(ref) && ch.spellLevel === spell.level && !through.some((x) => x.ref === e.ref))
          through.push({ ...user(e), list: reg.get(ref)?.name ?? fromId(ref), listRef: ref });
      }
      for (const g of e.grantedSpells ?? [])
        if (g.spells.some((s) => (resolveSpellRef(qualifySpell(s, e.packId), reg) ?? qualifySpell(s, e.packId)) === target)) granted.push({ ...user(e), kind: g.kind, level: g.level });
    }
  const byName = <T extends SpellUser>(a: T, b: T) => (a.parent ?? a.name).localeCompare(b.parent ?? b.name) || a.name.localeCompare(b.name);
  return { lists: lists.sort(byName), through: through.sort(byName), granted: granted.sort(byName) };
}

/** Spells a class can use: on its list, or given by the class or one of its subclasses. */
export function spellsOfClass(classRef: string, reg: ContentRegistry): Set<string> {
  const cls = reg.getKind(classRef, "class");
  // A class that casts from another class's list uses that list.
  const listRef = cls?.spellcasting?.spellListRef ? qualify(cls.spellcasting.spellListRef, cls.packId) : classRef;
  const out = new Set(
    reg
      .all("spell")
      .filter((sp) => onSpellList(sp, listRef, reg))
      .map((sp) => sp.ref),
  );
  for (const e of [...(cls ? [cls] : []), ...reg.subclassesOf(classRef)] as Giver[])
    for (const g of e.grantedSpells ?? []) for (const s of g.spells) out.add(resolveSpellRef(qualifySpell(s, e.packId), reg) ?? qualifySpell(s, e.packId));
  return out;
}
