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

export function DisplayControls({ campaign: c, onSave, className }: { campaign: Campaign; onSave: (c: Campaign) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState("10");
  const sound = useSound();
  useEffect(() => {
    if (open) void loadSounds();
  }, [open]);
  const d = c.display;
  const set = (display: DisplayChoice) => onSave({ ...c, display });
  // Ones meant for everyone: a letter for one player doesn't belong on the table's screen.
  const handouts = c.handouts.filter((h) => !h.hidden && !h.to.length);
  const pictures = c.lore.entries.filter((e) => e.image);
  const recap = [...c.sessions].sort((a, b) => b.date.localeCompare(a.date)).find((s) => s.recap?.trim());
  const kinds: [DisplayChoice["show"], string, boolean][] = [
    ["auto", t("Follow the game"), true],
    ["handout", t("Handout"), handouts.length > 0],
    ["picture", t("Picture"), pictures.length > 0],
    ["countdown", t("Countdown"), true],
    ["rolls", t("Latest rolls"), true],
    ["recap", t("Last time on…"), !!recap],
  ];
  const start = () => set({ show: "countdown", label: d.label, until: new Date(Date.now() + Math.min(24 * 60, Math.max(0.1, Number(minutes) || 10)) * 60_000).toISOString() });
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
        <div role="group" aria-label={t("What it shows")} className="flex flex-wrap gap-1.5">
          {kinds.map(([show, label, any]) => (
            <Chip
              key={show}
              on={d.show === show}
              disabled={!any}
              title={any ? undefined : t("There's none to show yet.")}
              onClick={() =>
                show === "countdown"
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
            <SelectBox aria-label={t("Picture")} value={d.id ?? ""} onValueChange={(id) => set({ ...d, id })} options={pictures.map((e) => ({ value: e.id, label: e.name }))} />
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
              <input className={inputClass} maxLength={120} value={d.label} onChange={(e) => set({ ...d, label: e.target.value })} />
            </Field>
            <Button type="submit" size="sm">
              {t("Start again")}
            </Button>
          </form>
        )}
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
