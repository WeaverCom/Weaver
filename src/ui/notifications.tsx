/**
 * Notifications (core/notifications.ts): what happened in the person's campaigns, kept behind a bell, with a
 * short message when it arrives and, if they want, one from the browser while Weaver is in the background.
 * Kept on this device with the rest of their data (sealed when Weaver has a password).
 */
import { useId, useSyncExternalStore } from "react";
import { Bell, CalendarDays, Coins, Gift, ScrollText, UserRound } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { EMPTY_BOX, receive, topicOf, type Box, type News, type Topic } from "../core/notifications";
import { priceText } from "../core/shops";
import { db } from "../storage/db";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ago } from "./activity";
import { Button, cx } from "./kit";
import { getLocale, msg, t, tn } from "@/i18n";

/** `table`: the GM's messages about what players do in Play. `outside`: also through the browser. */
export type Preference = Topic | "table" | "outside";
const DEFAULTS: Record<Preference, boolean> = { sessions: true, story: true, requests: true, deals: true, table: true, outside: false };
const PREFERENCES_KEY = "weaver.notifications";

function readPreferences(): Record<Preference, boolean> {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

let state = { box: EMPTY_BOX as Box, open: false, preferences: readPreferences() };
const listeners = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
const useNotifications = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
export const wants = (p: Preference) => state.preferences[p];

let ready: Promise<void> | undefined;
/** Reads what's kept, once. News that arrives meanwhile waits for it, or it would be told again. */
const load = () =>
  (ready ??= db
    .getNotifications()
    .then((box) => box && set({ box }))
    .catch((e) => console.error("Notifications not loaded", e)));
function keep(box: Box) {
  set({ box });
  db.saveNotifications(box).catch((e) => console.error("Notifications not saved", e));
}

let follow: (n: News) => void = () => undefined;
/** Where opening a notification leads; the app says. */
export function startNotifications(onOpen: (n: News) => void) {
  follow = onOpen;
  void load();
}
const openPanel = (open: boolean) => {
  // What was new stays marked while the list is open.
  if (!open && state.open) keep({ ...state.box, items: state.box.items.map((x) => ({ ...x, read: true })) });
  // The list says it all: the messages would only cover it.
  if (open) for (const id of ["news", ...state.box.items.filter((x) => !x.read).map((x) => x.id)]) toast.dismiss(id);
  set({ open });
};
/** For what opens over the page (menu, search): by touch it opens first, and the list then ignores the tap outside it. */
export const closeNotifications = () => {
  if (state.open) openPanel(false);
};
const openOne = (n: News) => {
  keep({ ...state.box, items: state.box.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) });
  follow(n);
};

/** Tells news once: in the list, as a message, and outside Weaver when it's in the background. */
export async function notify(news: News[]) {
  const wanted = news.filter((n) => wants(topicOf(n.kind)));
  if (!wanted.length) return;
  await load();
  const { box, fresh } = receive(state.box, wanted);
  if (!fresh.length) return;
  keep(box);
  if (document.visibilityState === "hidden") void tellOutside(fresh);
  if (fresh.length > 2) {
    toast(tn(fresh.length, "{n} new notification", "{n} new notifications"), { id: "news", action: { label: t("See"), onClick: () => openPanel(true) } });
    return;
  }
  // The last one lies on top: a price that needs a look.
  for (const n of [...fresh].sort((a, b) => Number(!!usually(a)) - Number(!!usually(b))))
    (usually(n) ? toast.warning : toast)(headline(n), { id: n.id, description: usually(n) || n.campaign, duration: 8000, action: { label: t("Open"), onClick: () => openOne(n) } });
}

/** A campaign that's gone takes its notifications along. */
export async function forgetNotifications(campaignId: string) {
  await load();
  keep({ ...state.box, items: state.box.items.filter((x) => x.campaignId !== campaignId) });
}

const canTellOutside = () => !isTauri() && "Notification" in window;
async function tellOutside(fresh: News[]) {
  if (!wants("outside") || !canTellOutside() || Notification.permission !== "granted") return;
  const [title, body] =
    fresh.length > 2
      ? [t("Weaver"), tn(fresh.length, "{n} new notification", "{n} new notifications")]
      : [headline(fresh[0]), fresh.map((n, i) => (i ? headline(n) : usually(n) || n.campaign)).join("\n")];
  const options = { body, tag: "weaver", icon: "favicon.png" };
  try {
    const shown = new Notification(title, options);
    shown.onclick = () => {
      window.focus();
      openPanel(true);
      shown.close();
    };
  } catch {
    // Phones only allow them through the page's service worker.
    await (await navigator.serviceWorker?.getRegistration())?.showNotification(title, options);
  }
}

const day = (iso: string) => new Date(iso).toLocaleString(getLocale(), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** What happened, in a few words. */
export function headline(n: News): string {
  const who = n.who ?? "";
  const what = n.what ?? "";
  const date = n.start ? day(n.start) : "";
  switch (n.kind) {
    case "ask":
      return t("Your GM asks when you can play");
    case "booked":
      return t("Session scheduled: {date}", { date });
    case "moved":
      return t("Session moved to {date}", { date });
    case "cancelled":
      return t("Session cancelled: {date}", { date });
    case "soon":
      return t("You play soon: {date}", { date });
    case "handout":
      return t("From your GM: {what}", { what });
    case "gift":
      return t("{who} received {what}", { who, what: n.n ? t("{n} gold pieces", { n: n.n }) : what });
    case "offer":
      return t("{who} sent you something", { who });
    case "downtime":
      return t("Free days for your character: {n}", { n: n.n ?? 0 });
    case "results":
      return t("How your free days went");
    case "call":
      return t("Your GM asks something of {who}", { who });
    case "share":
      return t("Your GM asks to share {who}", { who });
    case "lent":
      return t("{who}: an answer about sharing", { who });
    case "answered":
      return t("{who} said when they can play", { who });
    case "joined":
      return t("{who} joined the party", { who });
    case "level":
      return t("{who} asks for level {n}", { who, n: n.n ?? 0 });
    case "item":
      return t("{who} wrote in an item: {what}", { who, what });
    case "mix":
      return t("{who} wants to use {what}", { who, what });
    case "device":
      return t("{who} asks to join", { who });
    case "bought":
      return t("{who} bought {what} for {price}", { who, what, price: price(n.cp) });
    case "sold":
      return t("{who} sold {what} for {price}", { who, what, price: price(n.cp) });
    case "gave":
      return t("{who} gave {what} to {to}", { who, what: what || price(n.cp), to: n.to ?? "?" });
    case "coins":
      return t("{who} added {price} by hand", { who, price: price(n.cp) });
    case "items":
      return t("{who} added {what} by hand", { who, what });
  }
}
const price = (cp = 0) => priceText(cp, getLocale()) || t("nothing");
/** For a deal in the player's favour: what it goes for. */
const usually = (n: News) => (n.usualCp === undefined ? "" : t("Usual price: {price}", { price: price(n.usualCp) }));

const ICONS: Record<Topic, typeof Bell> = { sessions: CalendarDays, story: ScrollText, requests: UserRound, deals: Coins };

/** The bell, with how many are new, and the list it opens. */
export function NotificationBell({ side = "bottom", className }: { side?: "bottom" | "right"; className?: string }) {
  const { box, open } = useNotifications();
  const unread = box.items.filter((x) => !x.read).length;
  return (
    <Popover open={open} onOpenChange={openPanel}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread ? tn(unread, "Notifications, {n} new", "Notifications, {n} new") : t("Notifications")}
          title={t("Notifications")}
          className={cx("relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-rail-raised hover:text-rail-ink", className)}
        >
          <Bell aria-hidden className="size-[1.1rem]" />
          {unread > 0 && (
            <span aria-hidden className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-gold px-1 text-[0.65rem] leading-none font-bold text-on-gold tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        aria-label={t("Notifications")} // Over any message: on phones they share the top of the screen.
        className="z-[1000000000] w-96 gap-0 p-0"
        // What a notification opened may have taken the focus: giving it back to the bell would scroll away from it.
        onCloseAutoFocus={(e) => document.activeElement?.closest("main") && e.preventDefault()}
      >
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-line px-4 py-1">
          <h2 className="font-serif text-lg font-bold">{t("Notifications")}</h2>
          {box.items.length > 0 && (
            <Button size="sm" variant="quiet" onClick={() => keep({ ...box, items: [] })}>
              {t("Clear")}
            </Button>
          )}
        </div>
        {box.items.length === 0 ? (
          <p className="px-4 py-5 text-ink-soft">{t("Nothing new in your campaigns.")}</p>
        ) : (
          <ul className="max-h-[min(28rem,70vh)] divide-y divide-line overflow-y-auto">
            {box.items.map((n) => {
              const Icon = n.kind === "gift" ? Gift : ICONS[topicOf(n.kind)];
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      openPanel(false);
                      openOne(n);
                    }}
                    className={cx(
                      "flex w-full items-start gap-3 border-l-[3px] px-3.5 py-2.5 text-left hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none",
                      n.read ? "border-transparent" : "border-gold",
                    )}
                  >
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-soft" />
                    <span className="min-w-0 flex-1">
                      <span className={cx("block break-words", !n.read && "font-semibold")}>{headline(n)}</span>
                      {usually(n) && <span className="block text-sm font-medium text-madder">{usually(n)}</span>}
                      <span className="flex justify-between gap-3 text-xs text-ink-soft">
                        <span className="truncate">{n.campaign}</span>
                        <time dateTime={n.at} className="shrink-0">
                          {ago(n.at)}
                        </time>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

const ROWS: [Preference, string, string][] = [
  ["sessions", msg("Sessions"), msg("Dates to agree on, scheduled sessions, and a reminder a day and an hour before.")],
  ["story", msg("Handouts, gifts and party messages"), msg("What your GM and the party send you.")],
  ["requests", msg("Requests from players"), msg("For GMs: who joins, and what waits for your decision.")],
  ["deals", msg("Deals and money"), msg("For GMs: what players buy, sell and give each other, and coins or items they add by hand.")],
  ["table", msg("What players do in Play"), msg("For GMs: messages about spells, hit points and rests as they happen.")],
];

/** Settings > Notifications. */
export function NotificationSettings() {
  const { preferences } = useNotifications();
  const change = (p: Preference, on: boolean) => {
    const next = { ...state.preferences, [p]: on };
    set({ preferences: next });
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
    } catch {
      /* kept until Weaver closes */
    }
  };
  const outside = async (on: boolean) => {
    if (on && (await Notification.requestPermission()) !== "granted") {
      toast.error(t("Your browser blocks notifications from this site. Allow them in its site settings."));
      return;
    }
    change("outside", on);
  };
  return (
    <section className="flex flex-col gap-4 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <h3 className="font-serif text-2xl font-bold max-md:sr-only">{t("Notifications")}</h3>
      <div className="divide-y divide-line">
        {ROWS.map(([id, title, hint]) => (
          <SwitchRow key={id} title={t(title)} hint={t(hint)} on={preferences[id]} onSwitch={(on) => change(id, on)} />
        ))}
        {canTellOutside() && (
          <SwitchRow
            title={t("Also through your browser")}
            hint={t("While Weaver is open in the background. Closed, it can't notify you.")}
            on={preferences.outside && Notification.permission === "granted"}
            onSwitch={(on) => void outside(on)}
          />
        )}
      </div>
    </section>
  );
}

function SwitchRow({ title, hint, on, onSwitch }: { title: string; hint: string; on: boolean; onSwitch: (on: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <p id={id} className="font-medium">
          {title}
        </p>
        <p id={`${id}-hint`} className="text-sm text-ink-soft">
          {hint}
        </p>
      </div>
      <Switch aria-labelledby={id} aria-describedby={`${id}-hint`} checked={on} onCheckedChange={onSwitch} />
    </div>
  );
}
