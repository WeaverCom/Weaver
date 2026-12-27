/**
 * Saved formats and how old ones are brought up to date.
 *
 * Every kind of saved record (a character, a campaign, a pack, a backup or character file…) carries a format
 * number. It counts changes to the saved shape, not app releases: most releases don't change it. Each change adds one upgrade
 * step, from version n to n+1, and reading a record runs every step it hasn't had yet, in order. So a record
 * saved by any older Weaver opens in the current one: v1 → v2 → v3 → …
 *
 * A record from a newer format than this Weaver knows is never read as if it were current (that would drop
 * what it doesn't know, and saving or syncing would then overwrite the full record with a cut-down copy).
 * The schemas refuse it, every reader leaves it untouched where it is, and the person is told to update.
 *
 * One exception, for people who play together on different releases. A change an older Weaver can safely not know
 * about (a new optional field, a new list) is marked `older: true`, and each record says the oldest format that can
 * still read it. A player's Weaver then reads the GM's newer campaign, and a GM's a player's newer character
 * (`readAhead`), without what's new. That's safe only there: the reader never writes that record back, and reads it
 * again in full once updated. Everywhere else (a person's own devices, backups, files) a newer record is left alone.
 *
 * Adding a format change:
 * 1. Raise `current` and add the step that turns version current-1 into current.
 * 2. Add a sample record saved in the old version to src/core/fixtures/formats/ (the tests load every one).
 * 3. Say in the changelog which release changed the format.
 * Records saved before format numbers existed have none and count as version 1; steps up to the first
 * numbered version must check what they change, since such a record may already be in a later shape.
 */
import { msg } from "../i18n";

type Raw = Record<string, unknown>;

export interface Step {
  /** The version this step produces (it reads to - 1). */
  to: number;
  /** What changed, in a few words, for the record of formats. */
  what: string;
  up: (raw: Raw) => Raw;
  /** Weavers that only know the format before can still read this one, without what's new. */
  older?: true;
}

export interface Format {
  /** What kind of record ("character", "campaign"…), for messages. */
  kind: string;
  /** The field holding the format number; a dotted path for one inside an object ("manifest.schemaVersion"). */
  field: string;
  /** The version this Weaver writes. */
  current: number;
  /** The field saying the oldest format that can read the record, for records people share as they play. */
  oldest?: string;
  /** One step per version after the first, in order: steps[i].to === i + 2. */
  steps: Step[];
}

export function defineFormat(f: Format): Format {
  f.steps.forEach((s, i) => {
    if (s.to !== i + 2) throw new Error(`${f.kind} format: step ${i} should produce version ${i + 2}, not ${s.to}`);
  });
  if (f.steps.length !== f.current - 1) throw new Error(`${f.kind} format: version ${f.current} needs ${f.current - 1} steps`);
  return f;
}

const isRaw = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);

const getPath = (raw: Raw, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (isRaw(o) ? o[k] : undefined), raw);
function setPath(raw: Raw, path: string, value: unknown): Raw {
  const [k, ...rest] = path.split(".");
  if (!rest.length) return { ...raw, [k]: value };
  return { ...raw, [k]: setPath(isRaw(raw[k]) ? (raw[k] as Raw) : {}, rest.join("."), value) };
}

/** The format version a raw record says it is (none = 1, before format numbers existed). */
export function versionOf(f: Format, raw: unknown): number {
  const v = isRaw(raw) ? getPath(raw, f.field) : undefined;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : 1;
}

/** The oldest format whose Weavers can read what this one writes. */
export function oldestReader(f: Format): number {
  let v = f.current;
  while (v > 1 && f.steps[v - 2].older) v--;
  return v;
}

/**
 * Someone else's record from a newer Weaver, as this one can read it: without what it doesn't know. Undefined when
 * it can't. Only for a copy that's never written back (see above).
 */
export function readAhead(f: Format, raw: unknown): unknown {
  if (!f.oldest || !isRaw(raw) || !isNewer(f, raw)) return undefined;
  const oldest = raw[f.oldest];
  return typeof oldest === "number" && oldest <= f.current ? { ...raw, [f.field]: f.current } : undefined;
}

/** Saved by a newer Weaver than this one: not to be read, changed or overwritten here. */
export const isNewer = (f: Format, raw: unknown) => versionOf(f, raw) > f.current;

/**
 * The record brought up to the current format (each missing step, in order), with its format number set.
 * A newer record is returned untouched, for the schema to refuse.
 */
export function upgrade(f: Format, raw: unknown): unknown {
  if (!isRaw(raw) || isNewer(f, raw)) return raw;
  let out: Raw = { ...raw };
  for (let v = versionOf(f, raw); v < f.current; v++) out = f.steps[v - 1].up(out);
  if (f.oldest) out[f.oldest] = oldestReader(f);
  return setPath(out, f.field, f.current);
}

/** The message for a record from a newer Weaver. */
export const NEWER = msg("Saved by a newer version of Weaver. Update Weaver to open it.");
