import { describe, expect, it } from "vitest";
import { KIND_LABELS, template, validateEntity } from "../core/authoring";
import type { EntityKind } from "../core/schema";
import { FIELD_TEXT } from "./fieldLabels";
import { defaultFor, schemaOf, type Node } from "./SchemaForm";

const kinds = Object.keys(KIND_LABELS) as EntityKind[];

describe("the entry form", () => {
  it("has a schema for every kind of entry", () => {
    for (const k of kinds) expect(schemaOf(k), k).toBeTruthy();
  });
  it("starts from a template that is already valid, and a form can show every one of its fields", () => {
    for (const k of kinds) {
      const draft = template(k, `x-${k}`);
      expect(validateEntity(draft).errors, k).toEqual([]);
      const props = schemaOf(k)!.properties!;
      for (const key of Object.keys(draft)) expect(props[key], `${k}.${key}`).toBeTruthy();
    }
  });
  it("adding to a list inserts something valid", () => {
    const sub = template("subclass", "s") as unknown as Record<string, unknown>;
    const features = schemaOf("subclass")!.properties!.features;
    const added = { ...sub, features: [...(sub.features as unknown[]), defaultFor(features.items as Node)] };
    // A new feature needs a name; the form shows the error until the player writes it.
    expect(validateEntity(added).errors.join()).toMatch(/name/);
    const named = { ...added, features: (added.features as Record<string, unknown>[]).map((f) => ({ ...f, name: f.name || "New feature" })) };
    expect(validateEntity(named).errors).toEqual([]);
  });
  it("defaults follow the shape: text, numbers, sets, groups", () => {
    expect(defaultFor({ type: "string" })).toBe("");
    expect(defaultFor({ type: "integer", minimum: 1 })).toBe(1);
    expect(defaultFor({ type: "array", items: { type: "string" } })).toEqual([]);
    expect(defaultFor({ type: "object", properties: { a: { type: "string" }, b: { type: "integer" } }, required: ["a"] })).toEqual({ a: "" });
    expect(defaultFor({ anyOf: [{ const: 6 }, { const: 8 }] })).toBe(6);
  });
  it("every common field has a plain-language label", () => {
    const missing: string[] = [];
    const seen = new Set<string>();
    const walk = (n: Node) => {
      for (const [k, v] of Object.entries(n.properties ?? {})) {
        if (!seen.has(k) && !FIELD_TEXT[k]) missing.push(k);
        seen.add(k);
        walk(v);
      }
      if (n.items) walk(n.items);
      for (const x of n.anyOf ?? []) walk(x);
      if (n.additionalProperties && typeof n.additionalProperties === "object") walk(n.additionalProperties);
    };
    for (const k of kinds) walk(schemaOf(k)!);
    expect(missing).toEqual([]);
  });
});
