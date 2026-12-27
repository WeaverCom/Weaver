/** What the table display shows: the GM opens the second window here and picks what's on it, and its sound scene. */
import { useEffect, useState } from "react";
import { MonitorPlay, Presentation, Square } from "lucide-react";
import type { Campaign, DisplayChoice } from "../core/campaign";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { displayUrl } from "./DisplayScreen";
import { Button, Chip, cx, Field, inputClass, SelectBox } from "./kit";
import { sceneName } from "./sound/SoundSection";
import { loadSounds, playScene, stopSound, useSound } from "./sound/store";
import { t } from "@/i18n";

const NONE = "__none__";

interface PickerProps {
  campaign: Campaign;
  onShow: (display: DisplayChoice) => void;
  /** On the display itself, where everyone reads along: the entries the party knows, the only ones offered by name. */
  known?: ReadonlySet<string>;
}

/** The choices of what the display shows. */
function DisplayPicker({ campaign: c, onShow, known }: PickerProps) {
  const [minutes, setMinutes] = useState("10");
  const [what, setWhat] = useState(c.display.label);
  useEffect(() => setWhat(c.display.label), [c.display.label]);
  const d = c.display;
  const set = onShow;
  // Ones meant for everyone: a letter for one player doesn't belong on the table's screen.
  const handouts = c.handouts.filter((h) => !h.hidden && !h.to.length);
  const pictures = c.lore.entries.filter((e) => e.image && (!known || known.has(e.id) || (d.show === "picture" && d.id === e.id)));
  const recap = [...c.sessions].sort((a, b) => b.date.localeCompare(a.date)).find((s) => s.recap?.trim());
  const kinds: [DisplayChoice["show"] | "party" | "map", string, boolean][] = [
    ["auto", t("Follow the game"), true],
    ["party", t("Characters"), c.party.length > 0],
    ["map", t("Map"), !!c.showing],
    ["handout", t("Handout"), handouts.length > 0],
    ["picture", t("Picture"), pictures.length > 0],
    ["countdown", t("Countdown"), true],
    ["rolls", t("Latest rolls"), true],
    ["recap", t("Last time on…"), !!recap],
  ];
  const start = () => set({ show: "countdown", label: what, until: new Date(Date.now() + Math.min(24 * 60, Math.max(0.1, Number(minutes) || 10)) * 60_000).toISOString() });
  return (
    <>
      <div role="group" aria-label={t("What it shows")} className="flex flex-wrap gap-1.5">
        {kinds.map(([show, label, any]) => (
          <Chip
            key={show}
            on={(d.show === "auto" && d.scene ? d.scene : d.show) === show}
            disabled={!any}
            title={any ? undefined : t("There's none to show yet.")}
            onClick={() =>
              show === "party" || show === "map"
                ? set({ show: "auto", scene: show, label: "" })
                : show === "countdown"
                  ? start()
                  : set({ show, label: "", ...(show === "handout" ? { id: handouts[0]?.id } : show === "picture" ? { id: pictures[0]?.id } : show === "recap" ? { id: recap?.id } : {}) })
            }
          >
            {label}
          </Chip>
        ))}
      </div>
      {d.show === "handout" && <SelectBox aria-label={t("Handout")} value={d.id ?? ""} onValueChange={(id) => set({ ...d, id })} options={handouts.map((h) => ({ value: h.id, label: h.title }))} />}
      {d.show === "picture" && (
        <>
          <SelectBox
            aria-label={t("Picture")}
            value={d.id ?? ""}
            onValueChange={(id) => set({ ...d, id })}
            options={pictures.map((e) => ({ value: e.id, label: !known || known.has(e.id) ? e.name : t("Hidden from the players") }))}
          />
          <p className="text-xs text-ink-soft">{t("Everyone at the table sees it, even if the entry is hidden. Its name shows only once revealed.")}</p>
        </>
      )}
      {d.show === "countdown" && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <Field label={t("Minutes")} className="w-20">
            <input type="number" min={0} step="any" className={inputClass} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </Field>
          <Field label={t("What for")} className="min-w-0 flex-1">
            <input className={inputClass} maxLength={120} value={what} onChange={(e) => setWhat(e.target.value)} onBlur={() => what !== d.label && set({ ...d, label: what })} />
          </Field>
          <Button type="submit" size="sm">
            {t("Start again")}
          </Button>
        </form>
      )}
    </>
  );
}

/** The same choices in the display's own corner. */
export function DisplayMenu({ className, ...picker }: PickerProps & { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="quiet" aria-label={t("What it shows")} title={t("What it shows")} className={className}>
          <Presentation />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <DisplayPicker {...picker} />
      </PopoverContent>
    </Popover>
  );
}

export function DisplayControls({ campaign: c, onSave, className }: { campaign: Campaign; onSave: (c: Campaign) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const sound = useSound();
  useEffect(() => {
    if (open) void loadSounds();
  }, [open]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button aria-label={t("Display for the table")} title={t("Display for the table")} className={cx("px-2.5 max-md:hidden", className)}>
          <Presentation />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <Button variant="primary" onClick={() => window.open(displayUrl(c.id), `weaver-display-${c.id}`, "popup")}>
          <MonitorPlay /> {t("Open the display")}
        </Button>
        <DisplayPicker campaign={c} onShow={(display) => onSave({ ...c, display })} />
        {sound.box && sound.box.scenes.length > 0 && (
          <div className="flex items-end gap-2 border-t border-line pt-3">
            <Field label={t("Sound, from this computer")} className="min-w-0 flex-1">
              <SelectBox
                aria-label={t("Sound scene")}
                value={sound.playing ?? NONE}
                onValueChange={(id) => (id === NONE ? stopSound() : playScene(id))}
                options={[{ value: NONE, label: t("Nothing playing") }, ...sound.box.scenes.map((s) => ({ value: s.id, label: sceneName(s) }))]}
              />
            </Field>
            {sound.playing && (
              <Button aria-label={t("Stop the sound")} title={t("Stop the sound")} className="px-2.5" onClick={stopSound}>
                <Square />
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
