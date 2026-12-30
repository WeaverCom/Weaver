/**
 * The story, scene by scene (GM only): what to read out, who and what is there, the fights it may come to and
 * the handouts it gives. A list to follow or to jump around in: the first scene not marked as done is the one
 * being played.
 */
import type { Campaign } from "./campaign";
import type { Scene } from "./gmRecords";

export type { Scene } from "./gmRecords";

export const currentScene = (c: Pick<Campaign, "scenes">): Scene | undefined => c.scenes.find((s) => !s.done);

export function addScene(c: Campaign, title: string): { campaign: Campaign; id: string } {
  const id = crypto.randomUUID();
  const scene: Scene = { id, title: title.trim().slice(0, 200), read: "", notes: "", entryIds: [], encounterIds: [], handoutIds: [], done: false };
  return { campaign: { ...c, scenes: [...c.scenes, scene] }, id };
}

export const updateScene = (c: Campaign, id: string, patch: Partial<Omit<Scene, "id">>): Campaign => ({ ...c, scenes: c.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

export const removeScene = (c: Campaign, id: string): Campaign => ({ ...c, scenes: c.scenes.filter((s) => s.id !== id) });

/** Moves a scene one place earlier (-1) or later (1). */
export function moveScene(c: Campaign, id: string, by: -1 | 1): Campaign {
  const from = c.scenes.findIndex((s) => s.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= c.scenes.length) return c;
  const scenes = [...c.scenes];
  [scenes[from], scenes[to]] = [scenes[to], scenes[from]];
  return { ...c, scenes };
}

/** What a scene brings in, as it is now: things deleted since are left out. */
export function sceneParts(c: Campaign, s: Scene) {
  const pick = <T extends { id: string }>(ids: string[], list: T[]) => ids.flatMap((id) => list.find((x) => x.id === id) ?? []);
  return { entries: pick(s.entryIds, c.lore.entries), fights: pick(s.encounterIds, c.encounters), handouts: pick(s.handoutIds, c.handouts) };
}

/** Gives a scene's handout to the players: it was hidden until now. */
export const giveHandout = (c: Campaign, id: string): Campaign => ({ ...c, handouts: c.handouts.map((h) => (h.id === id ? { ...h, hidden: false, updatedAt: new Date().toISOString() } : h)) });
