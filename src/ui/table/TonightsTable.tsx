/** Tonight's table on screen: the codes, who's here, choosing a hero, and the button in Weaver's bar while it lasts. */
import { useEffect, useRef, useState } from "react";
import { Armchair, Camera, ClipboardPaste, Copy, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import type { Character } from "../../core/character";
import { holdsSeat, holdsTable } from "../../core/tableCode";
import type { HeroCard } from "../../core/tableHub";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { t, tn } from "@/i18n";
import { ask } from "../confirm";
import { Button, cx, Field, inputClass, Note } from "../kit";
import { Qr } from "../Qr";
import { useWakeLock } from "../wakeLock";
import { cameraAllowed, Scanner } from "./Scanner";
import { chooseCamera, closeTable, type HostState, leaveTable, letIn, newCode, offerHeroes, removeGuest, type SeatState, showTable, sitDown, takeThisHero, useTonight } from "./tonight";

const NAME_KEY = "weaver.tableName";
const savedName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

/** In Weaver's bar while a table is open: how many are here, and the way back to it. */
export function TableButton({ className }: { className?: string }) {
  const { host, seat } = useTonight();
  if (!useTableButton()) return null;
  const lost = seat?.status === "lost";
  const label = host ? tn(host.guests.length, "Tonight's table, {n} player here", "Tonight's table, {n} players here") : lost ? t("You lost the table") : t("You're at the table");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => showTable(host ? "host" : "seat")}
      className={cx("relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-rail-raised hover:text-rail-ink", className)}
    >
      <Armchair aria-hidden className="size-[1.1rem]" />
      <span
        aria-hidden
        className={cx(
          "absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.65rem] leading-none font-bold tabular-nums",
          lost ? "bg-madder text-ground" : "bg-moss text-ground",
        )}
      >
        {host ? host.guests.length : lost ? "!" : "✓"}
      </span>
    </button>
  );
}

/** Is a table's button in the bar? */
export function useTableButton(): boolean {
  const { host, seat } = useTonight();
  return !!host || seat?.status === "here" || seat?.status === "lost";
}

/** A table's code in the page's address, once. It's taken out right away. */
function takeFromAddress(): string | undefined {
  if (!holdsTable(location.hash)) return undefined;
  const text = location.hash;
  history.replaceState(history.state, "", location.pathname + location.search);
  return text;
}

/** Rendered once at the app root. */
export function TableHost({ ready, characters }: { ready: boolean; characters: Character[] }) {
  const { host, seat, view } = useTonight();
  const [text, setText] = useState("");
  useWakeLock(!!host || seat?.status === "here" || seat?.status === "code");
  useEffect(() => {
    const look = () => {
      const found = takeFromAddress();
      if (!found) return;
      setText(found);
      showTable("join");
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);
  const close = () => {
    setText("");
    showTable(undefined);
  };
  if (!ready) return null;
  if (view === "join") return <JoinTable key={text} text={text} onClose={close} />;
  if (view === "host" && host) return <HoldTable host={host} onClose={close} />;
  if (view === "seat" && seat) return <Seat seat={seat} own={characters.some((c) => c.campaignId === seat.campaignId)} onClose={close} />;
  return null;
}

function Step({ n, children }: { n: number; children: string }) {
  return (
    <h3 className="flex items-center gap-2 font-bold">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center border-2 border-dashed border-indigo font-serif text-indigo">
        {n}
      </span>
      {children}
    </h3>
  );
}

/** The GM: their code beside their camera, and who's here. */
function HoldTable({ host, onClose }: { host: HostState; onClose: () => void }) {
  /** Asked first: with the camera on, the code also carries an address every device understands. */
  const camera = host.camera;
  const [asking, setAsking] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const seen = useRef(new Set<string>());
  const coded = useRef(!!host.code);
  useEffect(() => {
    if (camera === undefined) void cameraAllowed().then((ok) => (ok ? chooseCamera(true) : setAsking(true)));
  }, [camera]);
  const code = () => {
    // The one on screen stays good: someone may be reading it.
    if (coded.current) return;
    coded.current = true;
    void newCode();
  };
  const read = async (text: string) => {
    // The camera sees the same code many times over.
    if (!holdsSeat(text) || seen.current.has(text)) return;
    seen.current.add(text);
    await letIn(text);
  };
  const started = camera !== undefined;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cx("max-h-[94dvh] overflow-y-auto", started && "sm:max-w-3xl")}>
        <div>
          <DialogTitle className="font-serif text-2xl font-bold">{t("Tonight's table")}</DialogTitle>
          <DialogDescription className="text-ink-soft">
            {started ? t("One player at a time. It lasts while Weaver stays open here.") : t("Everyone's phone or laptop follows the game at once: rolls, hit points, turns and maps.")}
          </DialogDescription>
        </div>
        {!started && asking && (
          <>
            <p>{t("Players scan a code on your screen, then you scan one on theirs, so nobody else can get in. Weaver asks for your camera for that. Nothing it sees is kept or sent.")}</p>
            <p className="text-sm text-ink-soft">{t("Everyone needs to be on the same Wi-Fi, or on one phone's hotspot.")}</p>
            <DialogFooter>
              <Button
                onClick={() => {
                  chooseCamera(false);
                  code();
                }}
              >
                {t("Go on without a camera")}
              </Button>
              <Button variant="primary" onClick={() => chooseCamera(true)}>
                <Camera /> {t("Use the camera")}
              </Button>
            </DialogFooter>
          </>
        )}
        {started && (
          <>
            <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-2">
              <section className="flex min-w-0 flex-col gap-2">
                <Step n={1}>{t("They scan this with their camera")}</Step>
                {host.code ? (
                  <Qr text={host.code} label={t("Your table's code")} className="max-w-80 max-md:max-w-60" />
                ) : (
                  <div className="mx-auto aspect-square w-full max-w-80 animate-pulse bg-sunken max-md:max-w-60" />
                )}
                {host.code && (
                  <Button
                    size="sm"
                    variant="quiet"
                    className="self-center"
                    onClick={() =>
                      navigator.clipboard.writeText(host.code!).then(
                        () => toast.success(t("Link copied. Send it to one player only.")),
                        () => toast.error(t("Couldn't copy the link.")),
                      )
                    }
                  >
                    <Copy /> {t("Copy as a link")}
                  </Button>
                )}
              </section>
              <section className="flex min-w-0 flex-col gap-2">
                <Step n={2}>{t("You scan the one they get")}</Step>
                {camera && <Scanner className="mx-auto aspect-square w-full max-w-80 max-md:max-w-60" onCode={(x) => void read(x)} onReady={code} />}
                {pasting || camera === false ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void letIn(pasted).then((ok) => ok && setPasted(""));
                    }}
                  >
                    <input
                      className={cx(inputClass, "min-w-0 flex-1")}
                      aria-label={t("The player's code")}
                      placeholder={t("Paste the code they send you…")}
                      autoComplete="off"
                      spellCheck={false}
                      value={pasted}
                      onChange={(e) => setPasted(e.target.value)}
                    />
                    <Button type="submit" variant="primary" disabled={!pasted.trim() || !host.code}>
                      {t("Let in")}
                    </Button>
                  </form>
                ) : (
                  <Button size="sm" variant="quiet" className="self-center" onClick={() => setPasting(true)}>
                    <ClipboardPaste /> {t("Paste it instead")}
                  </Button>
                )}
              </section>
            </div>
            {host.problem && <Note tone="warn">{host.problem}</Note>}
          </>
        )}
        {(started || host.guests.length > 0) && (
          <section aria-label={t("At the table")} className="flex flex-col gap-2 border-t border-line pt-3">
            <p aria-live="polite" className="font-bold">
              {host.joining ? t("Reaching {name}…", { name: host.joining }) : host.guests.length ? t("At the table") : t("Nobody here yet")}
            </p>
            {host.guests.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {host.guests.map((g) => (
                  <li key={g.player} className="inline-flex items-center gap-1 rounded-md border border-line bg-surface pl-3">
                    <span className="max-w-48 truncate">{g.name}</span>
                    <Button
                      size="sm"
                      variant="quiet"
                      className="px-1.5"
                      aria-label={t("Take {name} off the table", { name: g.name })}
                      onClick={async () => {
                        if (
                          await ask({ title: t("Take {name} off the table?", { name: g.name }), body: t("Their device stops following the game. They keep their character."), action: t("Take off") })
                        )
                          removeGuest(g.player);
                      }}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={host.offersHeroes} onChange={(e) => offerHeroes(e.target.checked)} />
              {t("Players can take a hero of the party that nobody plays yet")}
            </label>
          </section>
        )}
        {started && (
          <DialogFooter>
            <Button
              onClick={async () => {
                if (
                  !host.guests.length ||
                  (await ask({ title: t("Close the table?"), body: t("Everyone's device stops following the game. Everything so far is saved on each."), action: t("Close the table") }))
                )
                  closeTable();
              }}
            >
              {t("Close the table")}
            </Button>
            <Button variant="primary" onClick={onClose}>
              {t("Back to the campaign")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A player, before their GM's code or right after it. */
function JoinTable({ text: given, onClose }: { text: string; onClose: () => void }) {
  const [text, setText] = useState(given);
  const [name, setName] = useState(savedName);
  const [wrong, setWrong] = useState<string>();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    setWrong(undefined);
    try {
      localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      /* storage blocked: asked again next time */
    }
    try {
      await sitDown(text, name);
    } catch (e) {
      setWrong(e instanceof Error ? t(e.message) : String(e));
      setText("");
    }
    setBusy(false);
  };
  const found = holdsTable(text);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-md">
        <DialogTitle className="font-serif text-2xl font-bold">{t("Sit at a table")}</DialogTitle>
        <DialogDescription className="text-ink-soft">
          {found ? t("Your GM sees this name. Be on the same Wi-Fi as they are.") : t("Point the camera at the code on your GM's screen.")}
        </DialogDescription>
        {!found && <Scanner className="mx-auto aspect-square w-full max-w-72" onCode={(x) => holdsTable(x) && setText(x)} />}
        {wrong && (
          <p role="alert" className="text-sm text-madder">
            {wrong}
          </p>
        )}
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          {found ? (
            <Field label={t("Your name")}>
              <input autoFocus className={inputClass} autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          ) : (
            <Field label={t("Or paste the link")}>
              <input className={inputClass} autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button type="submit" variant="primary" disabled={!found || !name.trim() || busy}>
              <Armchair /> {t("Sit down")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A player at the table: their code for the GM, then the heroes they can take. */
function Seat({ seat, own, onClose }: { seat: SeatState; own: boolean; onClose: () => void }) {
  const choosing = seat.status === "here" && !own && seat.heroes.length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && (seat.status === "code" || seat.status === "over" ? leaveTable() : onClose())}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-md">
        <div>
          <DialogTitle className="font-serif text-2xl font-bold">
            {seat.status === "code"
              ? t("Show this to your GM")
              : seat.status === "here"
                ? choosing
                  ? t("Who will you be?")
                  : t("You're at the table")
                : seat.status === "lost"
                  ? t("You lost the table")
                  : t("You couldn't sit down")}
          </DialogTitle>
          <DialogDescription className="text-ink-soft">
            {seat.status === "code"
              ? t("Hold it in front of their camera. You're in as soon as it's read.")
              : seat.status === "here"
                ? choosing
                  ? t("Take a hero your GM has ready, or make your own.")
                  : t("This device follows {name} until the table closes.", { name: seat.campaign })
                : seat.status === "lost"
                  ? t("Your phone slept for too long, or the Wi-Fi dropped. Nothing is lost: scan your GM's code to come back.")
                  : seat.campaign}
          </DialogDescription>
        </div>
        {seat.status === "code" &&
          (seat.code ? (
            <>
              <Qr text={seat.code} label={t("Your code for the GM")} className="max-w-80" />
              <Button
                size="sm"
                variant="quiet"
                className="self-center"
                onClick={() =>
                  navigator.clipboard.writeText(seat.code!).then(
                    () => toast.success(t("Code copied. Send it to your GM.")),
                    () => toast.error(t("Couldn't copy the code.")),
                  )
                }
              >
                <Copy /> {t("Their device has no camera: copy the code")}
              </Button>
            </>
          ) : (
            <div className="mx-auto aspect-square w-full max-w-80 animate-pulse bg-sunken" />
          ))}
        {seat.problem && <Note tone="error">{seat.problem}</Note>}
        {choosing && <Heroes heroes={seat.heroes} />}
        <DialogFooter>
          {seat.status === "code" || seat.status === "over" ? (
            <Button onClick={leaveTable}>{seat.status === "code" ? t("Cancel") : t("Close")}</Button>
          ) : (
            <Button onClick={leaveTable}>{seat.status === "lost" ? t("Not now") : t("Leave the table")}</Button>
          )}
          {seat.status === "lost" && (
            <Button variant="primary" onClick={() => showTable("join")}>
              <Camera /> {t("Scan again")}
            </Button>
          )}
          {seat.status === "here" && (
            <Button variant={choosing ? "secondary" : "primary"} onClick={onClose}>
              {choosing ? (
                <>
                  <UserPlus /> {t("Make my own")}
                </>
              ) : (
                t("Go to the campaign")
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Heroes({ heroes }: { heroes: HeroCard[] }) {
  return (
    <ul aria-label={t("Ready heroes")} className="flex max-h-[50dvh] flex-col overflow-y-auto border-y border-line">
      {heroes.map((h) => (
        <li key={h.id} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
          {h.portrait && <img src={h.portrait} alt="" className="size-12 shrink-0 rounded-md object-cover" />}
          <span className="min-w-0 flex-1">
            <span className="block font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">{h.name}</span>
            {h.about && <span className="block text-sm text-ink-soft">{h.about}</span>}
          </span>
          <Button size="sm" variant="primary" aria-label={t("Play {name}", { name: h.name })} onClick={() => takeThisHero(h.id)}>
            {t("Play")}
          </Button>
        </li>
      ))}
    </ul>
  );
}
