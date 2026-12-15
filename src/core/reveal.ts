/**
 * Who can see something in a campaign's world: the rule every entry, field, pin, relation and drawn
 * map shape carries (see core/lore.ts for what each mode means).
 */
import { z } from "zod";

export const Condition = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flag"), flagId: z.string() }),
  z.object({ kind: z.literal("role"), roleId: z.string(), value: z.string().max(200) }),
  z.object({ kind: z.literal("level"), min: z.number().int().min(1).max(30) }),
  z.object({ kind: z.literal("session"), min: z.number().int().min(1).max(1000) }),
  z.object({ kind: z.literal("entry"), entryId: z.string() }),
]);
export type Condition = z.infer<typeof Condition>;

export const Reveal = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("hidden") }),
  z.object({ mode: z.literal("everyone") }),
  z.object({ mode: z.literal("characters"), ids: z.array(z.string()).default([]) }),
  z.object({ mode: z.literal("when"), all: z.array(Condition).default([]) }),
]);
export type Reveal = z.infer<typeof Reveal>;
export const FieldReveal = z.union([z.object({ mode: z.literal("inherit") }), Reveal]);
export type FieldReveal = z.infer<typeof FieldReveal>;

/** Colours a map marker can have: tokens every palette defines. */
export const PIN_TONES = ["indigo", "gold", "madder", "moss", "ink"] as const;
export type PinTone = (typeof PIN_TONES)[number];
