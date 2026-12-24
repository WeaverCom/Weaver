/** The sound scenes of this device and what's playing. The music goes on while the GM moves around Weaver. */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { fileId, newSoundBox, type OwnFile, type Scene, SoundBox, setAllBack, withoutFile } from "../../core/soundscape";
import { db } from "../../storage/db";
import { t } from "@/i18n";
import { SoundEngine } from "./engine";

let state = {
  box: undefined as SoundBox | undefined,
  /** The scene playing now. */
  playing: undefined as string | undefined,
  /** The scene last played since Weaver opened: its button stays at hand to start it again. */
  last: undefined as string | undefined,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
export const useSound = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

const engine = new SoundEngine(
  (id) => db.getAudio(id),
  (e) => {
    console.error("Sound not played", e);
    toast.error(t("A sound couldn't be played. The first time, sounds need the internet; your own files need a format your browser knows."), { id: "sound" });
  },
);

let ready: Promise<void> | undefined;
export const loadSounds = () =>
  (ready ??= db
    .getSounds()
    .then((raw) => set({ box: raw === undefined ? newSoundBox() : SoundBox.parse(raw) }))
    .catch((e) => {
      ready = undefined;
      console.error("Sounds not loaded", e);
      toast.error(t("Your sound scenes couldn't be opened. They were left as they are."), { id: "sound" });
    }));

let saving = 0;
const saveNow = () => {
  if (!saving) return;
  window.clearTimeout(saving);
  saving = 0;
  if (state.box) db.saveSounds(state.box).catch((e) => console.error("Sounds not saved", e));
};
if (typeof window !== "undefined") window.addEventListener("pagehide", saveNow);
/** Keeps a change, and lets what's playing follow it at once. A slider makes many: they're saved together. */
function keep(box: SoundBox) {
  set({ box });
  window.clearTimeout(saving);
  saving = window.setTimeout(saveNow, 400);
  const scene = box.scenes.find((s) => s.id === state.playing);
  if (scene) engine.play(scene, box.files, box.volume);
  else if (state.playing) stopSound();
}
const change = (f: (box: SoundBox) => SoundBox) => state.box && keep(f(state.box));

export function playScene(id: string) {
  const scene = state.box?.scenes.find((s) => s.id === id);
  if (!state.box || !scene) return;
  set({ playing: id, last: id });
  engine.play(scene, state.box.files, state.box.volume);
}
export function stopSound() {
  engine.stop();
  set({ playing: undefined });
}
export const setSoundVolume = (volume: number) => change((b) => ({ ...b, volume }));
/** Changes a scene as it is by now, for what took a moment (adding files). */
export const updateScene = (id: string, f: (s: Scene) => Scene) => change((b) => ({ ...b, scenes: b.scenes.map((s) => (s.id === id ? f(s) : s)) }));
export const saveScene = (scene: Scene) => updateScene(scene.id, () => scene);
export const addScene = (scene: Scene) => change((b) => ({ ...b, scenes: [...b.scenes, scene] }));
export const deleteScene = (id: string) => change((b) => ({ ...b, scenes: b.scenes.filter((s) => s.id !== id) }));
export const resetScenes = () => change(setAllBack);

/** How long an audio file is, when the browser can play it. */
const secondsOf = (file: File) =>
  new Promise<number>((ok, no) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (f: () => void) => {
      URL.revokeObjectURL(url);
      f();
    };
    a.preload = "metadata";
    a.onloadedmetadata = () => done(() => ok(Number.isFinite(a.duration) ? a.duration : 600));
    a.onerror = () => done(() => no(new Error("Not playable")));
    a.src = url;
  });

/** Longest background sound: it's unpacked in memory whole, unlike music. */
const LONGEST_SOUND = 300;
/** Adds audio files from the device; gives the ones that could be added. */
export async function addFiles(chosen: File[], use: OwnFile["use"]): Promise<OwnFile[]> {
  const added: OwnFile[] = [];
  for (const file of chosen) {
    const name = file.name.replace(/\.[^.]+$/, "").slice(0, 200) || t("Unnamed");
    try {
      const seconds = await secondsOf(file);
      if (use === "sound" && seconds > LONGEST_SOUND) {
        toast.error(t("{name} is longer than 5 minutes. Add it as music instead.", { name }));
        continue;
      }
      const own: OwnFile = { id: crypto.randomUUID(), name, use, seconds };
      // A copy of its bytes, not the file on the disk, which may be moved.
      await db.saveAudio(own.id, new Blob([await file.arrayBuffer()], { type: file.type }));
      added.push(own);
    } catch (e) {
      console.error("Audio not added", e);
      toast.error(t("{name} couldn't be added: it isn't audio your browser can play, or there's no room left.", { name }));
    }
  }
  if (added.length) change((b) => ({ ...b, files: [...b.files, ...added] }));
  return added;
}
export function deleteFile(ref: string) {
  const id = fileId(ref);
  if (!id) return;
  change((b) => withoutFile(b, id));
  db.deleteAudio(id).catch((e) => console.error("Audio not deleted", e));
}
