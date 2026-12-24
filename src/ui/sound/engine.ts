/**
 * Plays a scene (core/soundscape.ts) with the browser's Web Audio: no library, nothing from the network.
 * - A bed is several takes of one recording at once, each from a random spot, at a slightly different pitch and
 *   place between the speakers, fading into its next take: it never repeats audibly, and more takes make a
 *   bigger crowd or heavier rain.
 * - An event plays at random moments.
 * - Music plays one track after another.
 */
import { type Amount, fileId, gainOf, nextEvent, type OwnFile, type Scene, type SoundDef, soundOf, voiceGain, voices } from "../../core/soundscape";

// Each recording is a small script of its own, loaded when first played. Inside scripts (not fetched), so they
// also work in the portable version, which is one file opened from the disk.
const SOUND_FILES = import.meta.glob<string>("../../assets/sounds/*.mp3", { query: "?inline", import: "default" });
const MUSIC_FILES = import.meta.glob<string>("../../assets/music/*.mp3", { query: "?inline", import: "default" });

/** The audio of a file the person added. */
export type ReadFile = (id: string) => Promise<Blob | undefined>;

const FADE = 1.5;
/** Seconds ahead that takes are lined up: a tab in the background is only woken about once a second. */
const AHEAD = 1.2;

async function bundled(files: Record<string, () => Promise<string>>, dir: string, name: string): Promise<Blob> {
  const load = files[`../../assets/${dir}/${name}.mp3`];
  if (!load) throw new Error(`No recording called ${name}`);
  const data = await load();
  const bytes = atob(data.slice(data.indexOf(",") + 1));
  return new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], { type: "audio/mpeg" });
}

/** Moves a level smoothly from wherever it is now. */
function glide(p: AudioParam, to: number, now: number, seconds: number) {
  p.cancelScheduledValues(now);
  p.setTargetAtTime(to, now, seconds / 3);
}

/** When a fade has truly died away (a glide only gets ever closer to silence): cut sooner, it clicks. */
const gone = (seconds: number) => seconds * 2.5 + 0.2;

class LayerPlayer {
  readonly out: GainNode;
  private buffers: AudioBuffer[] = [];
  private timers = new Set<number>();
  private takes: (GainNode | undefined)[] = [];
  private loop?: AudioBufferSourceNode;
  private event = 0;
  private over = false;

  constructor(
    private ctx: AudioContext,
    to: AudioNode,
    readonly def: SoundDef,
    private amount: Amount,
    volume: number,
    load: (file: string) => Promise<AudioBuffer>,
    onError: (e: unknown) => void,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(to);
    this.setVolume(volume);
    Promise.all(def.files.map(load)).then((b) => {
      if (this.over) return;
      this.buffers = b;
      this.start();
    }, onError);
  }

  setVolume(volume: number) {
    glide(this.out.gain, gainOf(volume), this.ctx.currentTime, 0.4);
  }

  setAmount(amount: Amount) {
    if (amount === this.amount) return;
    this.amount = amount;
    if (this.buffers.length) this.start();
  }

  stop(seconds: number) {
    this.over = true;
    for (const id of this.timers) window.clearTimeout(id);
    glide(this.out.gain, 0, this.ctx.currentTime, seconds);
    this.loop?.stop(this.ctx.currentTime + gone(seconds));
    window.setTimeout(() => this.out.disconnect(), gone(seconds) * 1000);
  }

  private later(seconds: number, run: () => void): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      run();
    }, Math.max(0, seconds) * 1000);
    this.timers.add(id);
    return id;
  }

  /** Begins, or takes on a new amount. */
  private start() {
    if (this.def.kind === "event") {
      window.clearTimeout(this.event);
      this.timers.delete(this.event);
      // The first one comes soon, so a new sound (or a new amount) is heard before long.
      this.event = this.later(Math.min(4, nextEvent(this.def.every![this.amount - 1], Math.random()) * Math.random()), () => this.fire());
      return;
    }
    if (this.def.kind === "loop") {
      if (this.takes[0]) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[0];
      src.loop = true;
      this.takes[0] = this.out;
      src.connect(this.out);
      src.start();
      this.loop = src;
      return;
    }
    const now = this.ctx.currentTime;
    const want = voices(this.amount);
    for (let i = 0; i < Math.max(want, this.takes.length); i++) {
      const take = this.takes[i];
      if (i >= want) {
        if (take) glide(take.gain, 0, now, FADE);
        this.takes[i] = undefined;
      } else if (take) glide(take.gain, voiceGain(this.amount), now, FADE);
      else {
        const g = this.ctx.createGain();
        g.gain.value = voiceGain(this.amount);
        g.connect(this.out);
        this.takes[i] = g;
        this.take(g, i, now + (i ? Math.random() : 0));
      }
    }
  }

  /** One take of a bed, and the next one fading in over its end. */
  private take(to: GainNode, voice: number, at: number) {
    if (this.over || this.takes[voice] !== to) return;
    const buffer = this.buffers[0];
    // Voices close together in pitch still sound like people; further apart, like chipmunks.
    const rate = 0.94 + Math.random() * 0.12;
    const whole = buffer.duration / rate;
    const length = Math.max(Math.min(whole, 2 * FADE + 0.1), Math.min(whole, 9 + Math.random() * 8));
    const from = Math.max(at, this.ctx.currentTime);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const env = this.ctx.createGain();
    const fade = Math.min(FADE, length / 3);
    env.gain.setValueAtTime(0, from);
    // Up along a sine and down along a cosine: two takes crossing keep the same loudness.
    env.gain.setValueCurveAtTime(UP, from, fade);
    env.gain.setValueCurveAtTime(DOWN, from + length - fade, fade - 0.01);
    src.connect(env).connect(this.panned(to, 0.7));
    src.start(from, Math.random() * Math.max(0, whole - length) * rate, length * rate);
    const next = from + length - fade;
    this.later(next - this.ctx.currentTime - AHEAD, () => this.take(to, voice, next));
  }

  private fire() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[Math.floor(Math.random() * this.buffers.length)];
    src.playbackRate.value = 0.92 + Math.random() * 0.16;
    // Some near, some far.
    const g = this.ctx.createGain();
    g.gain.value = 0.4 + Math.random() * 0.6;
    src.connect(g).connect(this.panned(this.out, 0.9));
    src.start();
    this.event = this.later(nextEvent(this.def.every![this.amount - 1], Math.random()), () => this.fire());
  }

  private panned(to: AudioNode, width: number): AudioNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = (Math.random() * 2 - 1) * width;
    p.connect(to);
    return p;
  }
}
const curve = (f: (x: number) => number) => Float32Array.from({ length: 33 }, (_, i) => f((i / 32) * (Math.PI / 2)));
const UP = curve(Math.sin);
const DOWN = curve(Math.cos);

/** A scene's music: its tracks in turn, over and over. */
class MusicPlayer {
  private audio = new Audio();
  private out: GainNode;
  private at = -1;
  private url = "";
  private over = false;

  constructor(
    private ctx: AudioContext,
    to: AudioNode,
    readonly tracks: string[],
    volume: number,
    private open: (track: string) => Promise<Blob>,
    private onError: (e: unknown) => void,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.setVolume(volume);
    ctx.createMediaElementSource(this.audio).connect(this.out).connect(to);
    this.audio.loop = tracks.length === 1;
    this.audio.onended = () => void this.next(0);
    void this.next(0);
  }

  setVolume(volume: number) {
    glide(this.out.gain, gainOf(volume), this.ctx.currentTime, 0.4);
  }

  stop(seconds: number) {
    this.over = true;
    glide(this.out.gain, 0, this.ctx.currentTime, seconds);
    window.setTimeout(() => {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.out.disconnect();
      URL.revokeObjectURL(this.url);
    }, gone(seconds) * 1000);
  }

  /** `failed`: how many tracks in a row couldn't be played; after a whole round, it gives up. */
  private async next(failed: number) {
    if (this.over || failed >= this.tracks.length) return;
    this.at = (this.at + 1) % this.tracks.length;
    try {
      const blob = await this.open(this.tracks[this.at]);
      if (this.over) return;
      URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(blob);
      this.audio.src = this.url;
      await this.audio.play();
    } catch (e) {
      if (this.over) return;
      this.onError(e);
      await this.next(failed + 1);
    }
  }
}

export class SoundEngine {
  private ctx?: AudioContext;
  private master?: GainNode;
  private layers = new Map<string, LayerPlayer>();
  private music?: MusicPlayer;
  private scene?: string;
  private decoded = new Map<string, Promise<AudioBuffer>>();

  constructor(
    private readFile: ReadFile,
    private onError: (e: unknown) => void,
  ) {}

  /** Plays a scene, or brings the one playing up to date with a change. Another scene fades in over the last. */
  play(scene: Scene, files: OwnFile[], volume: number) {
    const ctx = (this.ctx ??= new AudioContext());
    if (ctx.state !== "running") void ctx.resume();
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.gain.value = gainOf(volume);
      // Many sounds at once would distort: this holds the loudest moments down.
      this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    }
    this.setVolume(volume);
    if (this.scene !== scene.id) this.clear(2.5);
    this.scene = scene.id;

    const load = (file: string) => this.buffer(ctx, file);
    for (const [id, p] of this.layers)
      if (!scene.layers.some((l) => l.sound === id)) {
        p.stop(1);
        this.layers.delete(id);
      }
    for (const l of scene.layers) {
      const playing = this.layers.get(l.sound);
      if (playing) {
        playing.setVolume(l.volume);
        playing.setAmount(l.amount);
        continue;
      }
      const def = soundOf(l.sound, files);
      if (def) this.layers.set(l.sound, new LayerPlayer(ctx, this.master, def, l.amount, l.volume, load, this.onError));
    }
    if (this.music && this.music.tracks.join("\n") === scene.music.join("\n")) this.music.setVolume(scene.musicVolume);
    else {
      this.music?.stop(1.5);
      this.music = scene.music.length ? new MusicPlayer(ctx, this.master, [...scene.music], scene.musicVolume, (x) => this.track(x), this.onError) : undefined;
    }
  }

  setVolume(volume: number) {
    if (this.ctx && this.master) glide(this.master.gain, gainOf(volume), this.ctx.currentTime, 0.3);
  }

  stop() {
    this.clear(1.2);
    this.scene = undefined;
    this.decoded.clear();
    // Let the device's audio rest once the fade is over, unless something plays again by then.
    window.setTimeout(() => !this.scene && void this.ctx?.suspend(), gone(1.2) * 1000 + 500);
  }

  private clear(seconds: number) {
    for (const p of this.layers.values()) p.stop(seconds);
    this.layers.clear();
    this.music?.stop(seconds);
    this.music = undefined;
  }

  private buffer(ctx: AudioContext, file: string): Promise<AudioBuffer> {
    const have = this.decoded.get(file);
    if (have) return have;
    const own = fileId(file);
    const made = (own ? this.own(own) : bundled(SOUND_FILES, "sounds", file)).then((b) => b.arrayBuffer()).then((b) => ctx.decodeAudioData(b));
    this.decoded.set(file, made);
    // Not kept when it fails, so playing again tries again.
    made.catch(() => this.decoded.delete(file));
    return made;
  }

  private track(id: string): Promise<Blob> {
    const own = fileId(id);
    return own ? this.own(own) : bundled(MUSIC_FILES, "music", id);
  }

  private async own(id: string): Promise<Blob> {
    const b = await this.readFile(id);
    if (!b) throw new Error("This audio file isn't on this device");
    return b;
  }
}
