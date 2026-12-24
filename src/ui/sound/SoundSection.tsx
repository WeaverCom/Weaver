/** The GM's sound: scenes mixed from background sounds and music. It plays on this device only. */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  Anvil,
  Archive,
  AudioLines,
  Axe,
  Bed,
  Beer,
  Bell,
  Bird,
  Bomb,
  Bone,
  BookOpen,
  BowArrow,
  Bug,
  Cat,
  Check,
  ChefHat,
  Church,
  Clock,
  CloudFog,
  CloudLightning,
  CloudRain,
  Coins,
  Dog,
  DoorClosed,
  DoorOpen,
  Droplets,
  Drum,
  Drumstick,
  Egg,
  Ellipsis,
  Feather,
  Flame,
  FlaskConical,
  Footprints,
  Ghost,
  Grid3x3,
  Hand,
  HeartCrack,
  HeartPulse,
  KeyRound,
  Laugh,
  Link,
  Lock,
  type LucideIcon,
  Moon,
  Mountain,
  Music,
  Nut,
  Orbit,
  PartyPopper,
  PawPrint,
  Play,
  Plus,
  RotateCcw,
  Sailboat,
  Shield,
  Shirt,
  Shovel,
  Skull,
  Snowflake,
  Sparkles,
  Square,
  Store,
  Swords,
  Trash2,
  TreePine,
  Upload,
  Users,
  Utensils,
  Volume2,
  WandSparkles,
  Waves,
  Wheat,
  Wind,
  X,
} from "lucide-react";
import {
  type Amount,
  AMOUNTS,
  CREDITS,
  fileId,
  GROUPS,
  type Layer,
  LICENSES,
  type OwnFile,
  PRESETS,
  type Scene,
  sceneFrom,
  setBack,
  SOUNDS,
  type SoundDef,
  soundOf,
  TRACKS,
} from "../../core/soundscape";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button, cx, Disclosure, inputClass, SelectBox } from "../kit";
import { ask } from "../confirm";
import { msg, t } from "@/i18n";
import { addFiles, addScene, deleteFile, deleteScene, loadSounds, playScene, resetScenes, saveScene, setSoundVolume, stopSound, updateScene, useSound } from "./store";

const ICONS: Record<string, LucideIcon> = {
  pub: Users,
  crowd: Users,
  stalls: Store,
  hall: Footprints,
  laugh: Laugh,
  applause: Hand,
  cough: Wind,
  snore: Bed,
  smith: Anvil,
  bellows: Wind,
  saw: Axe,
  millstones: Wheat,
  waterwheel: Waves,
  horse: PawPrint,
  bells: Church,
  fountain: Droplets,
  dishes: Utensils,
  pour: Beer,
  coins: Coins,
  quay: Sailboat,
  swords: Swords,
  drums: Drum,
  cannon: Bomb,
  bones: Bone,
  birds: Bird,
  crow: Feather,
  raven: Feather,
  gull: Feather,
  nightbird: Moon,
  crane: Bird,
  rooster: Egg,
  hens: Egg,
  sheep: PawPrint,
  goats: PawPrint,
  dog: Dog,
  cat: Cat,
  neigh: PawPrint,
  wolf: PawPrint,
  coyote: PawPrint,
  fox: PawPrint,
  elk: TreePine,
  frogs: Droplets,
  cricket: Bug,
  bees: Bug,
  river: Waves,
  sea: Waves,
  rain: CloudRain,
  rainwindow: CloudRain,
  thunder: CloudLightning,
  wind: Wind,
  treewind: TreePine,
  leaves: Footprints,
  ice: Snowflake,
  mud: Droplets,
  steam: CloudFog,
  fire: Flame,
  cauldron: FlaskConical,
  drip: Droplets,
  dungeon: Mountain,
  creak: TreePine,
  door: DoorOpen,
  clock: Clock,
  page: BookOpen,
  quill: Feather,
  chimes: Bell,
  gong: Bell,
  growl: PawPrint,
  goblin: Laugh,
  undead: Skull,
  ghost: Ghost,
  villain: Laugh,
  beast: PawPrint,
  wings: Feather,
  lair: Mountain,
  chant: AudioLines,
  cheer: PartyPopper,
  clearing: Utensils,
  chopping: ChefHat,
  frying: ChefHat,
  grinder: Wheat,
  nuts: Nut,
  eating: Drumstick,
  burp: Beer,
  handbell: Bell,
  twosmiths: Anvil,
  shovel: Shovel,
  grindstone: Axe,
  loom: Shirt,
  snow: Snowflake,
  gravel: Footprints,
  twig: TreePine,
  splash: Droplets,
  shipwreck: Sailboat,
  shield: Shield,
  bow: BowArrow,
  swish: Swords,
  pain: HeartCrack,
  turkey: Egg,
  dove: Bird,
  cattle: PawPrint,
  donkey: PawPrint,
  loon: Bird,
  gutter: CloudRain,
  veranda: CloudRain,
  quake: Mountain,
  drawer: Archive,
  knock: DoorClosed,
  musicbox: Music,
  hinge: DoorOpen,
  lock: Lock,
  lockpick: KeyRound,
  chain: Link,
  cage: Grid3x3,
  stones: Mountain,
  sparkles: Sparkles,
  jingle: Bell,
  conjure: WandSparkles,
  summon: Sparkles,
  portal: Orbit,
  heart: HeartPulse,
  slime: Droplets,
  breath: Flame,
};
const WORDS: Record<"people" | "bed" | "event", [string, string, string, string]> = {
  people: [msg("A few"), msg("Some"), msg("Many"), msg("Packed")],
  bed: [msg("Light"), msg("Medium"), msg("Strong"), msg("Fierce")],
  event: [msg("Rarely"), msg("At times"), msg("Often"), msg("Nonstop")],
};
const wordsFor = (d: SoundDef) => WORDS[d.words ?? (d.kind === "event" ? "event" : "bed")];

export const sceneName = (s: Scene) => {
  const preset = PRESETS.find((p) => p.id === s.preset);
  return s.name || (preset ? t(preset.name) : t("New scene"));
};
const trackName = (ref: string, files: OwnFile[]) => (fileId(ref) ? files.find((f) => `file:${f.id}` === ref)?.name : TRACKS[ref]) ?? "";

function VolumeSlider({ label, value, onChange, className }: { label: string; value: number; onChange: (v: number) => void; className?: string }) {
  return (
    <span className={cx("flex min-w-0 items-center gap-2 text-ink-soft", className)}>
      <Volume2 aria-hidden className="size-4 shrink-0" />
      <input
        type="range"
        aria-label={label}
        title={label}
        className="h-6 w-full min-w-0 accent-[var(--indigo)]"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </span>
  );
}

/** How much of a sound: four steps, one of them on. */
function AmountPicker({ name, words, value, onChange }: { name: string; words: readonly string[]; value: Amount; onChange: (a: Amount) => void }) {
  const group = useId();
  return (
    <fieldset className="grid min-w-0 grid-cols-4 overflow-hidden rounded-lg border border-line bg-sunken/70">
      <legend className="sr-only">{t("How much: {name}", { name })}</legend>
      {AMOUNTS.map((a) => (
        <label
          key={a}
          className="relative grid min-h-8 cursor-pointer place-items-center px-1 text-center text-xs text-ink-soft not-first-of-type:border-l not-first-of-type:border-line hover:text-ink has-checked:bg-indigo-wash has-checked:font-semibold has-checked:text-indigo has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-indigo"
        >
          <input type="radio" name={group} className="absolute size-0 opacity-0" checked={value === a} onChange={() => onChange(a)} />
          {t(words[a - 1])}
        </label>
      ))}
    </fieldset>
  );
}

function RemoveButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={t("Remove {name}", { name })}
      title={t("Remove {name}", { name })}
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
    >
      <X className="size-4" />
    </button>
  );
}

function LayerRow({ layer, def, onChange, onRemove }: { layer: Layer; def: SoundDef; onChange: (l: Layer) => void; onRemove: () => void }) {
  const Icon = ICONS[layer.sound] ?? AudioLines;
  const name = fileId(layer.sound) ? def.name : t(def.name);
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(7rem,1fr)_minmax(15rem,1.6fr)_minmax(6rem,0.8fr)_auto]">
      <span className="flex min-w-0 items-center gap-2.5 font-medium">
        <Icon aria-hidden className="size-4 shrink-0 text-ink-soft" />
        <span className="truncate" title={name}>
          {name}
        </span>
      </span>
      <span className="sm:order-last">
        <RemoveButton name={name} onClick={onRemove} />
      </span>
      <div className="max-sm:col-span-2">{def.kind !== "loop" && <AmountPicker name={name} words={wordsFor(def)} value={layer.amount} onChange={(amount) => onChange({ ...layer, amount })} />}</div>
      <VolumeSlider className="max-sm:col-span-2" label={t("Volume: {name}", { name })} value={layer.volume} onChange={(volume) => onChange({ ...layer, volume })} />
    </li>
  );
}

/** Opens the device's file chooser for audio. */
function useAudioChooser(label: string, onFiles: (files: File[]) => void) {
  const input = useRef<HTMLInputElement>(null);
  const chooser = (
    <input
      ref={input}
      type="file"
      accept="audio/*"
      multiple
      hidden
      aria-label={label}
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
  return { choose: () => input.current?.click(), chooser };
}

/** Every sound there is, by kind or by name: a tap puts it in the scene, another takes it out. */
function SoundPicker({
  scene,
  own,
  onToggle,
  onFiles,
  onForget,
}: {
  scene: Scene;
  own: OwnFile[];
  onToggle: (id: string) => void;
  onFiles: (files: File[]) => Promise<unknown>;
  onForget: (id: string, name: string) => void;
}) {
  const [group, setGroup] = useState<SoundDef["group"] | "yours">("people");
  const [query, setQuery] = useState("");
  const { choose, chooser } = useAudioChooser(t("From this device…"), (f) => void onFiles(f).then(() => (setQuery(""), setGroup("yours"))));
  const q = plain(query.trim());
  const all = [
    ...Object.entries(SOUNDS).map(([id, d]) => ({ id, name: t(d.name), group: d.group as typeof group })),
    ...own.map((f) => ({ id: `file:${f.id}`, name: f.name, group: "yours" as const })),
  ];
  const kinds: (readonly [typeof group, string])[] = [...GROUPS, ...(own.length ? [["yours", msg("Yours")] as const] : [])];
  const open = (kind: typeof group) => {
    setQuery("");
    setGroup(kind);
  };
  const shown = all.filter((x) => (q ? plain(x.name).includes(q) : x.group === group));
  return (
    <Dialog onOpenChange={(now) => now && setQuery("")}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus /> {t("Add a sound")}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[min(40rem,calc(100dvh-2rem))] flex-col gap-3 sm:max-w-2xl">
        <DialogTitle className="font-serif text-xl">{t("Add a sound")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Tap a sound to put it in the scene, tap again to take it out.")}</DialogDescription>
        <div className="flex gap-2">
          <input
            type="search"
            className={cx(inputClass, "min-w-0 flex-1")}
            placeholder={t("Search sounds…")}
            aria-label={t("Search sounds…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button onClick={choose} title={t("From this device…")}>
            <Upload /> <span className="max-sm:sr-only">{t("From this device…")}</span>
          </Button>
          {chooser}
        </div>
        <SelectBox
          className="sm:hidden"
          aria-label={t("Kinds of sound")}
          value={q ? "" : group}
          placeholder={t("Kinds of sound")}
          options={kinds.map(([value, label]) => ({ value, label: t(label) }))}
          onValueChange={(v) => v && open(v as typeof group)}
        />
        <div className="flex min-h-0 flex-1 gap-4">
          <div role="group" aria-label={t("Kinds of sound")} className="flex w-40 shrink-0 flex-col overflow-y-auto max-sm:hidden">
            {kinds.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={!q && group === id}
                onClick={() => open(id)}
                className={cx("min-h-8 rounded-md px-3 text-left text-sm font-medium", !q && group === id ? "bg-indigo-wash text-indigo" : "text-ink-soft hover:bg-sunken hover:text-ink")}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto p-0.5">
            {shown.map(({ id, name }) => {
              const on = scene.layers.some((l) => l.sound === id);
              const Icon = on ? Check : (ICONS[id] ?? AudioLines);
              return (
                <li key={id} className="flex min-w-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    title={name}
                    onClick={() => onToggle(id)}
                    className={cx(
                      "flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 py-1 text-left text-sm font-medium",
                      on ? "border-indigo bg-indigo-wash text-indigo" : "border-line hover:border-indigo/60 hover:text-indigo",
                    )}
                  >
                    <Icon aria-hidden className={cx("size-4 shrink-0", !on && "text-ink-soft")} />
                    <span className="line-clamp-2 min-w-0 leading-tight break-words">{name}</span>
                  </button>
                  {fileId(id) && (
                    <button
                      type="button"
                      aria-label={t("Delete {name} from this device", { name })}
                      title={t("Delete {name} from this device", { name })}
                      onClick={() => onForget(id, name)}
                      className="grid size-10 shrink-0 place-items-center rounded-md text-ink-soft hover:text-ink"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </li>
              );
            })}
            {!shown.length && <li className="col-span-full py-4 text-ink-soft">{t("No sound by that name.")}</li>}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
/** Without accents or capitals, to search by. */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A menu of what can be added, ending with the person's own files. */
function AddMenu({
  label,
  own,
  empty,
  groups,
  onPick,
  onFiles,
  onForget,
}: {
  label: string;
  /** "Your own…" */
  own: string;
  empty: string;
  groups: { label?: string; items: { id: string; name: string; Icon?: LucideIcon }[] }[];
  onPick: (id: string) => void;
  onFiles: (files: File[]) => void;
  onForget: (id: string) => void;
}) {
  const { choose, chooser } = useAudioChooser(own, onFiles);
  const shown = groups.filter((g) => g.items.length);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm">
            <Plus /> {label}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto">
          <DropdownMenuItem onSelect={choose}>
            <Plus /> {own}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {!shown.length && <p className="px-2 py-1.5 text-sm text-ink-soft">{empty}</p>}
          {shown.map((g) => (
            <div key={g.label ?? ""}>
              {g.label && <DropdownMenuLabel>{g.label}</DropdownMenuLabel>}
              {g.items.map(({ id, name, Icon = Music }) => (
                <div key={id} className="flex items-center">
                  <DropdownMenuItem className="min-w-0 flex-1" onSelect={() => onPick(id)}>
                    <Icon /> <span className="truncate">{name}</span>
                  </DropdownMenuItem>
                  {fileId(id) && (
                    <DropdownMenuItem aria-label={t("Delete {name} from this device", { name })} title={t("Delete {name} from this device", { name })} onSelect={() => onForget(id)}>
                      <Trash2 />
                    </DropdownMenuItem>
                  )}
                </div>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {chooser}
    </>
  );
}

async function forget(ref: string, name: string) {
  if (await ask({ title: t("Delete {name}?", { name }), body: t("It goes from this device and from every scene that plays it."), action: t("Delete"), danger: true })) deleteFile(ref);
}

export function SoundSection() {
  const { box, playing } = useSound();
  const [chosen, setChosen] = useState<string>();
  useEffect(() => void loadSounds(), []);
  if (!box) return null;
  const scene = box.scenes.find((s) => s.id === (chosen ?? playing)) ?? box.scenes[0];
  const add = (preset?: string) => {
    const s = sceneFrom(preset);
    addScene(s);
    setChosen(s.id);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("Scenes")} className="contents">
          {box.scenes.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === scene?.id}
              onClick={() => setChosen(s.id)}
              className={cx(
                "inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border px-3.5 text-sm font-medium",
                s.id === scene?.id ? "border-indigo bg-indigo-wash text-indigo" : "border-line text-ink-soft hover:border-indigo/60 hover:text-ink",
              )}
            >
              {s.id === playing && <Volume2 className="size-4 shrink-0 text-gold" role="img" aria-label={t("Playing")} />}
              <span className="truncate">{sceneName(s)}</span>
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="quiet">
              <Plus /> {t("New scene")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuItem onSelect={() => add()}>{t("Empty")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="grid grid-cols-2">
              {PRESETS.map((p) => (
                <DropdownMenuItem key={p.id} onSelect={() => add(p.id)}>
                  {t(p.name)}
                </DropdownMenuItem>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {scene && <SceneEditor key={scene.id} scene={scene} files={box.files} volume={box.volume} playing={scene.id === playing} />}
      <Disclosure summary={<span className="text-sm text-ink-soft">{t("Who made these sounds")}</span>}>
        <p className="pt-2 text-sm text-ink-soft">{t("Cut, evened out in loudness and converted to MP3 for Weaver. The people named here don't endorse Weaver.")}</p>
        <ul className="mt-2 grid max-h-72 gap-x-6 gap-y-1 overflow-y-auto text-sm text-ink-soft sm:grid-cols-2">
          {CREDITS.map((c) => (
            <li key={c.used[0]}>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-indigo underline">
                {c.title}
              </a>
              , {c.by} (
              {LICENSES[c.license] ? (
                <a href={LICENSES[c.license]} target="_blank" rel="noopener noreferrer" className="underline">
                  {c.license}
                </a>
              ) : (
                t("Public domain")
              )}
              )
            </li>
          ))}
        </ul>
      </Disclosure>
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
        <h4 className="font-serif text-lg font-bold">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

function SceneEditor({ scene: s, files, volume, playing }: { scene: Scene; files: OwnFile[]; volume: number; playing: boolean }) {
  const name = sceneName(s);
  const addLayers = (ids: string[]) =>
    updateScene(s.id, (now) => ({
      ...now,
      layers: [...now.layers, ...ids.filter((id) => !now.layers.some((l) => l.sound === id)).map((sound): Layer => ({ sound, amount: 2, volume: 60 }))],
    }));
  const addMusic = (ids: string[]) => updateScene(s.id, (now) => ({ ...now, music: [...now.music, ...ids.filter((id) => !now.music.includes(id))] }));
  const left = (id: string) => !s.layers.some((l) => l.sound === id);
  const mine = (use: OwnFile["use"]) => files.filter((f) => f.use === use).map((f) => ({ id: `file:${f.id}`, name: f.name }));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-sunken/60 p-3">
        <Button variant="primary" className="min-w-24 justify-center" onClick={() => (playing ? stopSound() : playScene(s.id))}>
          {playing ? <Square /> : <Play />} {playing ? t("Stop") : t("Play scene")}
        </Button>
        <input
          aria-label={t("Scene name")}
          className={cx(inputClass, "w-0 min-w-16 flex-1 font-serif text-lg font-bold")}
          maxLength={80}
          value={s.name}
          placeholder={name}
          onChange={(e) => saveScene({ ...s, name: e.target.value })}
        />
        <VolumeSlider className="w-40 max-sm:order-last max-sm:w-full" label={t("Volume of everything")} value={volume} onChange={setSoundVolume} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button aria-label={t("More for scenes")} className="px-2.5">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => addScene({ ...s, id: crypto.randomUUID(), name: t("{name} (copy)", { name }).slice(0, 80) })}>{t("Duplicate")}</DropdownMenuItem>
            {s.preset && (
              <DropdownMenuItem
                disabled={JSON.stringify(setBack(s)) === JSON.stringify(s)}
                onSelect={async () => {
                  if (await ask({ title: t("Reset {name}?", { name }), body: t("Its sounds, amounts, volumes and music go back to how Weaver made them."), action: t("Reset"), danger: true }))
                    updateScene(s.id, setBack);
                }}
              >
                <RotateCcw /> {t("Reset this scene")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onSelect={async () => {
                if (await ask({ title: t("Delete {name}?", { name }), body: t("Weaver's own scenes can be added again with New scene."), action: t("Delete"), danger: true })) deleteScene(s.id);
              }}
            >
              <Trash2 /> {t("Delete scene")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={async () => {
                const body = t("Weaver's scenes go back to how they were at first, and deleted ones return. Scenes you named or made yourself stay, and so do your files.");
                if (await ask({ title: t("Reset all of Weaver's scenes?"), body, action: t("Reset all"), danger: true })) resetScenes();
              }}
            >
              <RotateCcw /> {t("Reset all scenes")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="grid gap-x-8 gap-y-5 2xl:grid-cols-[1.9fr_1fr]">
        <Panel
          title={t("Sounds")}
          action={
            <SoundPicker
              scene={s}
              own={files.filter((f) => f.use === "sound")}
              onToggle={(id) => (left(id) ? addLayers([id]) : saveScene({ ...s, layers: s.layers.filter((l) => l.sound !== id) }))}
              onFiles={async (f) => addLayers((await addFiles(f, "sound")).map((x) => `file:${x.id}`))}
              onForget={(id, n) => void forget(id, n)}
            />
          }
        >
          {s.layers.length ? (
            <ul className="divide-y divide-line">
              {s.layers.map((l) => {
                const def = soundOf(l.sound, files);
                return (
                  def && (
                    <LayerRow
                      key={l.sound}
                      layer={l}
                      def={def}
                      onChange={(next) => saveScene({ ...s, layers: s.layers.map((x) => (x.sound === l.sound ? next : x)) })}
                      onRemove={() => saveScene({ ...s, layers: s.layers.filter((x) => x.sound !== l.sound) })}
                    />
                  )
                );
              })}
            </ul>
          ) : (
            <p className="py-4 text-ink-soft">{t("No sounds yet.")}</p>
          )}
        </Panel>
        <Panel
          title={t("Music")}
          action={
            <AddMenu
              label={t("Add music")}
              own={t("From this device…")}
              empty={t("All your music is in this scene.")}
              groups={[
                {
                  items: Object.entries(TRACKS)
                    .filter(([id]) => !s.music.includes(id))
                    .map(([id, title]) => ({ id, name: title })),
                },
                { label: t("Yours"), items: mine("music").filter((x) => !s.music.includes(x.id)) },
              ]}
              onPick={(id) => addMusic([id])}
              onFiles={async (f) => addMusic((await addFiles(f, "music")).map((x) => `file:${x.id}`))}
              onForget={(id) => void forget(id, trackName(id, files))}
            />
          }
        >
          {s.music.length ? (
            <>
              <VolumeSlider className="pt-3" label={t("Volume: {name}", { name: t("Music") })} value={s.musicVolume} onChange={(musicVolume) => saveScene({ ...s, musicVolume })} />
              <ol className="divide-y divide-line">
                {s.music.map((m) => (
                  <li key={m} className="flex items-center gap-2.5 py-1.5">
                    <Music aria-hidden className="size-4 shrink-0 text-ink-soft" />
                    <span className="min-w-0 flex-1 truncate">{trackName(m, files)}</span>
                    <RemoveButton name={trackName(m, files)} onClick={() => saveScene({ ...s, music: s.music.filter((x) => x !== m) })} />
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="py-4 text-ink-soft">{t("No music in this scene.")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** Beside the bell once something has played: change scene, volume or stop from anywhere in Weaver. */
export function SoundButton({ side = "bottom", className, covered }: { side?: "bottom" | "right"; className?: string /** The menu or search is open over the page. */; covered: boolean }) {
  const { box, playing, last } = useSound();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (covered) setOpen(false);
  }, [covered]);
  if (!box || !last) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={playing ? t("Sound, playing") : t("Sound")}
          title={t("Sound")}
          className={cx("relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-rail-raised hover:text-rail-ink", className)}
        >
          <Music aria-hidden className="size-[1.1rem]" />
          {playing && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-gold" />}
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} align="start" aria-label={t("Sound")} className="w-72 gap-0 p-0">
        <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
          <VolumeSlider className="flex-1" label={t("Volume of everything")} value={box.volume} onChange={setSoundVolume} />
          {playing && (
            <Button size="sm" onClick={stopSound}>
              <Square /> {t("Stop")}
            </Button>
          )}
        </div>
        <ul className="max-h-[min(20rem,55vh)] overflow-y-auto py-1">
          {box.scenes.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={s.id === playing}
                onClick={() => playScene(s.id)}
                className={cx(
                  "flex min-h-10 w-full items-center gap-2.5 px-4 text-left hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none",
                  s.id === playing && "font-semibold text-indigo",
                )}
              >
                {s.id === playing ? <Volume2 aria-hidden className="size-4 shrink-0" /> : <Play aria-hidden className="size-4 shrink-0 text-ink-soft" />}
                <span className="truncate">{sceneName(s)}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
