/**
 * The character's notebook (core/notebook.ts): pages on the left, nested in sections, the open one on the
 * right. The player names, orders, nests, adds and removes pages and sections. "Now" says where the character
 * is (from the GM's map when there's a pin, else the player's pick, which the GM is offered to put on the map)
 * and what they're doing; text pages read like a page (headings, ticking checklists, references) and turn
 * into a text box to edit; Quests, People and Places also fill themselves from the campaign; the session log
 * is dated entries, newest first. `@` and `#` reference things in every box. Pages and sections can be
 * dragged in the list: onto the top or bottom edge of a row to go before or after it, onto a section to go in.
 */
import { useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, BookText, BookUser, Check, ChevronRight, Folder, FolderOpen, ListTodo, Lock, Map as MapIcon, Pencil, Plus, RefreshCw, ScrollText, Trash2, Users } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { Character, NotePage } from "../core/character";
import { addEntry, addPage, autoList, isLocked, moveInto, movePage, notebookPages, placePage, removePage, sectionPath, setPage, toggleCheck } from "../core/notebook";
import { STORY_FIELDS } from "./fields";
import { PartyPage } from "./Party";
import type { ContentRegistry } from "../core/registry";
import { mapPlaceOf } from "../core/whereabouts";
import { Badge, Button, cx, inputClass, SelectBox } from "./kit";
import { ask } from "./confirm";
import { KeepsakeButton } from "./KeepsakeBook";
import { MentionArea, MentionInput, MentionText } from "./mentions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/i18n";

const NO_PLACE = "__none__";
const TOP = "__top__";
type Where = "before" | "after" | "inside";
const ICONS = { now: MapIcon, text: BookText, log: ScrollText, section: Folder, story: BookUser, party: Users } as const;

export function NotebookView({ character: c, campaign, registry, onChange }: { character: Character; campaign?: Campaign; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const pages = notebookPages(c);
  const [openId, setOpenId] = useState<string | undefined>(pages[0]?.id);
  const page = pages.find((p) => p.id === openId) ?? pages[0];
  const [renaming, setRenaming] = useState(false);
  /** Sections folded shut in the list (they start open, except while the path to the open page goes through them). */
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const update = (p: NotePage) => onChange(setPage(c, p));
  /** New pages go where the reader is: inside the open section, or beside the open page. */
  const here = page?.kind === "section" ? page.id : page?.parentId;
  const add = (kind: NotePage["kind"]) => {
    const r = addPage(c, kind, kind === "log" ? t("Session log") : kind === "section" ? t("New section") : t("New page"), here);
    onChange(r.character);
    setOpenId(r.id);
    setRenaming(true);
  };
  const remove = async () => {
    if (!page) return;
    const section = page.kind === "section";
    if (
      !(await ask({
        title: t("Remove {page}?", { page: page.title }),
        body: section ? t("Its pages stay in the notebook, one level up.") : t("Everything written on this page goes with it."),
        action: section ? t("Remove section") : t("Remove page"),
        danger: true,
      }))
    )
      return;
    onChange(removePage(c, page.id));
    setOpenId(page.parentId ?? pages.find((p) => p.id !== page.id)?.id);
  };
  /** The Story page and the campaign's pages can't be removed (core/notebook.ts). */
  const locked = !!page && isLocked(c, page);
  /** A campaign's pages keep filling in from it. */
  const campaignPage = !!page?.campaignId && page.campaignId === c.campaignId;
  const siblings = page ? pages.filter((p) => p.parentId === page.parentId) : [];
  const path = page ? sectionPath(pages, page.id) : [];
  const childrenOf = (id: string | undefined) => pages.filter((p) => p.parentId === id || (!id && p.parentId && !pages.some((x) => x.id === p.parentId)));
  const sections = pages.filter((p) => p.kind === "section" && p.id !== page?.id && !(page && sectionPath(pages, p.id).some((s) => s.id === page.id)));

  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; where: Where } | null>(null);
  /** Where a drop on this row would put the dragged page: a section's middle takes it in, the edges go beside. */
  const whereOn = (ev: DragEvent, p: NotePage): Where => {
    const box = ev.currentTarget.getBoundingClientRect();
    const y = (ev.clientY - box.top) / box.height;
    if (p.kind === "section") return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
    return y < 0.5 ? "before" : "after";
  };
  const canDrop = (target: NotePage, where: Where) => !!dragging && placePage(c, dragging, target.id, where) !== c;
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };
  const dropProps = (p: NotePage) => ({
    onDragOver: (ev: DragEvent) => {
      const where = whereOn(ev, p);
      if (!canDrop(p, where)) return setOver(null);
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "move";
      if (over?.id !== p.id || over.where !== where) setOver({ id: p.id, where });
    },
    onDragLeave: (ev: DragEvent) => {
      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOver((o) => (o?.id === p.id ? null : o));
    },
    onDrop: (ev: DragEvent) => {
      ev.preventDefault();
      const where = whereOn(ev, p);
      if (dragging && canDrop(p, where)) {
        onChange(placePage(c, dragging, p.id, where));
        if (where === "inside") setShut((s) => new Set([...s].filter((x) => x !== p.id)));
      }
      endDrag();
    },
  });

  const tree = (list: NotePage[], depth: number) =>
    list.map((p) => {
      const Icon = p.kind === "section" && !shut.has(p.id) ? FolderOpen : ICONS[p.kind];
      const kids = p.kind === "section" ? childrenOf(p.id) : [];
      const open = p.kind === "section" && !shut.has(p.id);
      return (
        <li key={p.id}>
          <div
            className={cx(
              "relative flex items-center rounded-lg",
              dragging === p.id && "opacity-50",
              over?.id === p.id && over.where === "inside" && "bg-indigo-wash ring-2 ring-indigo",
              over?.id === p.id && over.where === "before" && "before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:rounded before:bg-indigo",
              over?.id === p.id && over.where === "after" && "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded after:bg-indigo",
            )}
            style={{ paddingLeft: `${depth * 0.85}rem` }}
            {...dropProps(p)}
          >
            {p.kind === "section" ? (
              <button
                type="button"
                aria-label={open ? t("Fold {name}", { name: p.title }) : t("Unfold {name}", { name: p.title })}
                aria-expanded={open}
                onClick={() => setShut((s) => (s.has(p.id) ? new Set([...s].filter((x) => x !== p.id)) : new Set([...s, p.id])))}
                className="grid size-6 shrink-0 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <ChevronRight className={cx("size-3.5 transition-transform", open && "rotate-90")} />
              </button>
            ) : (
              <span className="size-6 shrink-0" />
            )}
            <button
              type="button"
              aria-current={p.id === page?.id ? "page" : undefined}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = "move";
                ev.dataTransfer.setData("text/plain", p.id);
                setDragging(p.id);
              }}
              onDragEnd={endDrag}
              onClick={() => {
                setOpenId(p.id);
                setRenaming(false);
              }}
              className={cx("flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left", p.id === page?.id ? "bg-indigo-wash font-medium text-indigo" : "hover:bg-sunken")}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{p.title || t("Untitled")}</span>
              {p.auto && <RefreshCw aria-label={t("Fills in from your campaign")} className="ml-auto size-3.5 shrink-0 text-gold" />}
            </button>
          </div>
          {open && kids.length > 0 && <ul>{tree(kids, depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <div className="grid gap-4 md:min-h-0 md:flex-1 md:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label={t("Notebook pages")} className="flex flex-col gap-1 md:min-h-0">
        <ul className="flex flex-col gap-0.5 max-md:max-h-56 max-md:overflow-y-auto md:min-h-0 md:overflow-y-auto">{tree(childrenOf(undefined), 0)}</ul>
        <div className="flex flex-wrap gap-1 md:mt-1">
          <Button size="sm" variant="quiet" onClick={() => add("text")}>
            <Plus /> {t("Page")}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => add("section")}>
            <Plus /> {t("Section")}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => add("log")}>
            <Plus /> {t("Log")}
          </Button>
          <KeepsakeButton character={c} campaign={campaign} registry={registry} />
        </div>
      </nav>

      {page && (
        <section className="flex min-w-0 flex-col rounded-xl border border-line bg-surface md:min-h-0" aria-label={page.title}>
          <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
            <div className="min-w-0 flex-1">
              {path.length > 0 && (
                <p className="truncate text-xs text-ink-soft">
                  {path.map((s) => (
                    <button key={s.id} type="button" className="hover:text-indigo hover:underline" onClick={() => setOpenId(s.id)}>
                      {s.title} ›{" "}
                    </button>
                  ))}
                </p>
              )}
              {renaming ? (
                <input
                  autoFocus
                  className={cx(inputClass, "max-w-xs font-serif text-lg font-bold")}
                  aria-label={t("Page name")}
                  value={page.title}
                  onChange={(e) => update({ ...page, title: e.target.value })}
                  onBlur={() => setRenaming(false)}
                  onKeyDown={(e) => e.key === "Enter" && setRenaming(false)}
                />
              ) : (
                <h3 className="truncate font-serif text-xl font-bold">{page.title || t("Untitled")}</h3>
              )}
            </div>
            <span className="ml-auto flex flex-wrap items-center gap-0.5">
              {(sections.length > 0 || page.parentId) && (
                <SelectBox
                  size="sm"
                  className="w-auto max-w-[11rem]"
                  aria-label={t("In section")}
                  value={page.parentId ?? TOP}
                  onValueChange={(v) => onChange(moveInto(c, page.id, v === TOP ? undefined : v))}
                  options={[{ value: TOP, label: t("Not in a section") }, ...sections.map((s) => ({ value: s.id, label: s.title || t("Untitled") }))]}
                />
              )}
              {page.kind === "text" && !(campaignPage && page.auto) && (
                <SelectBox
                  size="sm"
                  className="w-auto"
                  aria-label={t("Fills in by itself")}
                  value={page.auto ?? "none"}
                  onValueChange={(v) => update({ ...page, auto: v === "none" ? undefined : (v as NotePage["auto"]) })}
                  options={[
                    { value: "none", label: t("Only what I write") },
                    { value: "quests", label: t("+ quests from the GM") },
                    { value: "people", label: t("+ people I know") },
                    { value: "places", label: t("+ places I know") },
                  ]}
                />
              )}
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Rename")} title={t("Rename")} onClick={() => setRenaming(!renaming)}>
                <Pencil />
              </Button>
              <Button
                size="sm"
                variant="quiet"
                className="px-2"
                aria-label={t("Move up")}
                title={t("Move up")}
                disabled={siblings[0]?.id === page.id}
                onClick={() => onChange(movePage(c, page.id, -1))}
              >
                <ArrowUp />
              </Button>
              <Button
                size="sm"
                variant="quiet"
                className="px-2"
                aria-label={t("Move down")}
                title={t("Move down")}
                disabled={siblings.at(-1)?.id === page.id}
                onClick={() => onChange(movePage(c, page.id, 1))}
              >
                <ArrowDown />
              </Button>
              {locked ? (
                <span
                  className="grid size-8 place-items-center text-ink-soft"
                  role="img"
                  aria-label={page.kind === "story" ? t("Always kept") : t("Kept while in this campaign")}
                  title={page.kind === "story" ? t("Always kept") : t("Kept while in this campaign")}
                >
                  <Lock className="size-4" />
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="quiet"
                  className="px-2"
                  aria-label={page.kind === "section" ? t("Remove section") : t("Remove page")}
                  title={page.kind === "section" ? t("Remove section") : t("Remove page")}
                  onClick={remove}
                >
                  <Trash2 />
                </Button>
              )}
            </span>
          </header>
          <div className="flex flex-col gap-4 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
            {page.kind === "section" ? (
              <SectionPage items={childrenOf(page.id)} onOpen={setOpenId} />
            ) : (
              <>
                {page.kind === "now" && <NowFields c={c} campaign={campaign} onChange={onChange} />}
                {page.auto && <AutoPart c={c} campaign={campaign} page={page} update={update} fixed={campaignPage} />}
                {page.kind === "story" ? (
                  <StoryPage key={page.id} c={c} onChange={onChange} />
                ) : page.kind === "party" ? (
                  <PartyPage c={c} campaign={campaign} registry={registry} onChange={onChange} />
                ) : page.kind === "log" ? (
                  <LogPage c={c} page={page} onChange={onChange} update={update} />
                ) : (
                  <TextPage key={page.id} page={page} update={update} startEditing={!page.text.trim()} />
                )}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

/** A section's own page: what's inside it, to open. */
function SectionPage({ items, onOpen }: { items: NotePage[]; onOpen: (id: string) => void }) {
  if (!items.length) return <p className="text-ink-soft">{t("Nothing in this section yet. Add a page or a section with the buttons on the left.")}</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((p) => {
        const Icon = ICONS[p.kind];
        return (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onOpen(p.id)}
              className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2.5 text-left hover:border-indigo hover:bg-indigo-wash/50"
            >
              <Icon aria-hidden className="size-4 shrink-0 text-ink-soft" />
              <span className="truncate font-medium">{p.title || t("Untitled")}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** What the page fills in by itself from the campaign (quests, people, places), above the player's own text. */
function AutoPart({ c, campaign, page, update, fixed }: { c: Character; campaign?: Campaign; page: NotePage; update: (p: NotePage) => void; fixed?: boolean }) {
  const items = autoList(c, campaign, page.auto);
  const label = { quests: t("Quests from your GM"), people: t("People you know"), places: t("Places you know") }[page.auto ?? "quests"];
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-gold/50 bg-gold-wash/30 p-3">
      <h4 className="flex items-center gap-1.5 text-sm font-semibold">
        <RefreshCw aria-hidden className="size-3.5 text-gold" /> {label}
        {!fixed && (
          <button type="button" className="ml-auto text-xs font-normal text-ink-soft hover:text-indigo hover:underline" onClick={() => update({ ...page, auto: undefined })}>
            {t("Stop filling in")}
          </button>
        )}
      </h4>
      {items.length === 0 ? (
        <p className="text-sm text-ink-soft">
          {!campaign ? t("Join a campaign and this fills in by itself.") : page.auto === "quests" ? t("No quests from your GM yet.") : t("Nothing yet: mention them with @ anywhere in your notebook.")}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {items.map((it) => (
            <li key={it.name}>
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-sm hover:border-indigo">
                    <span className={cx("font-medium", it.status === "done" && "text-ink-soft line-through")}>{it.name}</span>
                    {it.status && it.status !== "open" && <Badge>{it.status === "done" ? t("done") : t("failed")}</Badge>}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="flex w-80 flex-col gap-1.5 text-sm">
                  <p className="font-serif text-lg font-bold">{it.name}</p>
                  {it.note && <p className="text-xs text-ink-soft">{it.note}</p>}
                  {it.body ? <MentionText text={it.body} /> : <MentionText text={`@[${it.name}]`} />}
                </PopoverContent>
              </Popover>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Where the character is and what they're doing. A pin on the GM's map decides the place. */
function NowFields({ c, campaign, onChange }: { c: Character; campaign?: Campaign; onChange: (c: Character) => void }) {
  const now = c.story.now ?? { place: "", doing: "", note: "" };
  const setNow = (patch: Partial<typeof now>) => onChange({ ...c, story: { ...c.story, now: { ...now, ...patch } }, updatedAt: new Date().toISOString() });
  const entries = campaign?.lore.entries ?? [];
  const onMap = campaign ? mapPlaceOf(entries, c.id) : undefined;
  const parentName = (id: string) => {
    const e = entries.find((x) => x.id === id);
    return e?.parentId ? entries.find((x) => x.id === e.parentId)?.name : undefined;
  };
  const options = [
    { value: NO_PLACE, label: t("Not set") },
    ...[...entries].sort((a, b) => a.name.localeCompare(b.name)).map((e) => ({ value: e.id, label: parentName(e.id) ? `${e.name}, ${parentName(e.id)}` : e.name })),
  ];
  return (
    <div className="grid gap-3 rounded-lg border border-line bg-sunken/40 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Where")}</span>
        {onMap && (
          <span className="flex items-center gap-1.5 font-medium" title={t("Your GM placed you here on the map.")}>
            <MapIcon aria-hidden className="size-4 text-indigo" /> {onMap.name} <span className="text-xs font-normal text-ink-soft">{t("from the GM's map")}</span>
          </span>
        )}
        {entries.length > 0 ? (
          <SelectBox
            aria-label={t("Where they are now")}
            value={now.entryId ?? NO_PLACE}
            onValueChange={(v) => {
              const e = entries.find((x) => x.id === v);
              setNow(e ? { entryId: e.id, place: e.name } : { entryId: undefined, place: "" });
            }}
            options={options}
          />
        ) : (
          <MentionInput className={inputClass} aria-label={t("Where they are now")} value={now.place} onChange={(e) => setNow({ place: e.target.value, entryId: undefined })} />
        )}
        {onMap && now.entryId && now.entryId !== onMap.entryId && <span className="text-xs text-ink-soft">{t("Your GM is asked to move you there on the map.")}</span>}
      </label>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t("Doing")}</span>
          <MentionInput className={inputClass} placeholder={t("Hunting the cult, guarding a caravan…")} value={now.doing} onChange={(e) => setNow({ doing: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t("Note")}</span>
          <MentionInput className={inputClass} placeholder={t("Owes the harbourmaster 20 gp…")} value={now.note} onChange={(e) => setNow({ note: e.target.value })} />
        </label>
      </div>
    </div>
  );
}

/** A text page: read as a page (headings, checklists that tick, references as links); Edit turns it into a text box. */
function TextPage({ page, update, startEditing }: { page: NotePage; update: (p: NotePage) => void; startEditing: boolean }) {
  const [editing, setEditing] = useState(startEditing);
  if (editing)
    return (
      <div className="flex flex-col gap-2 md:min-h-0 md:flex-1">
        <MentionArea
          autoFocus={!startEditing}
          wrapperClassName="md:flex-1 md:min-h-0 flex"
          className={cx(inputClass, "min-h-48 font-serif text-[1.02rem] leading-relaxed md:h-full")}
          aria-label={page.title}
          placeholder={t("Write here. # for a heading, - [ ] for a checklist, @ for people and places, # then a name for rules.")}
          value={page.text}
          onChange={(e) => update({ ...page, text: e.target.value })}
        />
        <Button size="sm" variant="primary" className="self-start" onClick={() => setEditing(false)}>
          <Check /> {t("Done")}
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <Page text={page.text} onTick={(n) => update({ ...page, text: toggleCheck(page.text, n) })} />
      <Button size="sm" className="self-start" onClick={() => setEditing(true)}>
        <Pencil /> {t("Edit")}
      </Button>
    </div>
  );
}

/** A page's text, read: "# " headings, "- [ ]" checklists you can tick, "- " bullets, references as links. */
function Page({ text, onTick }: { text: string; onTick: (n: number) => void }) {
  if (!text.trim()) return <p className="text-ink-soft">{t("Nothing written yet.")}</p>;
  let check = -1;
  return (
    <div className="flex max-w-[72ch] flex-col gap-1 font-serif text-[1.02rem] leading-relaxed">
      {text.split("\n").map((line, i) => {
        const key = `${i}-${line.length}`;
        const h = /^(#{1,3})\s+(.*)$/.exec(line);
        if (h)
          return (
            <p key={key} role="heading" aria-level={h[1].length + 3} className={cx("mt-2 font-bold", h[1].length === 1 ? "text-xl" : "text-lg")}>
              <MentionText text={h[2]} />
            </p>
          );
        const box = /^\s*[-*] \[([ xX])\]\s?(.*)$/.exec(line);
        if (box) {
          const n = ++check;
          const done = box[1] !== " ";
          return (
            <label key={key} className="flex cursor-pointer items-start gap-2">
              <input type="checkbox" className="mt-1.5 size-4" checked={done} onChange={() => onTick(n)} />
              <span className={cx(done && "text-ink-soft line-through")}>
                <MentionText text={box[2]} />
              </span>
            </label>
          );
        }
        const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
        if (bullet)
          return (
            <p key={key} className="flex gap-2">
              <span aria-hidden>•</span>
              <MentionText text={bullet[1]} />
            </p>
          );
        return line.trim() ? <MentionText key={key} text={line} className="block" /> : <span key={key} className="h-2" />;
      })}
    </div>
  );
}

/** Dated entries, newest first. Each reads like a page (references as pills); Edit turns it into a text box. */
function LogPage({ c, page, onChange, update }: { c: Character; page: NotePage; onChange: (c: Character) => void; update: (p: NotePage) => void }) {
  const setEntry = (id: string, patch: Partial<NotePage["entries"][number]>) => update({ ...page, entries: page.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  /** The entry being written: a new one opens for writing, the others read until Edit. */
  const [editing, setEditing] = useState<string | undefined>();
  const newEntry = () => {
    const next = addEntry(c, page.id);
    onChange(next);
    setEditing(notebookPages(next).find((p) => p.id === page.id)?.entries[0]?.id);
  };
  return (
    <div className="flex flex-col gap-3">
      <Button size="sm" variant="primary" className="self-start" onClick={newEntry}>
        <ListTodo /> {t("New entry")}
      </Button>
      {page.entries.length === 0 && <p className="text-ink-soft">{t("One entry per session: what happened, who you met, what's next.")}</p>}
      {page.entries.map((e) => {
        const writing = editing === e.id || !e.text.trim();
        return (
          <article key={e.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
            <div className="flex items-center gap-2">
              <input type="date" className={cx(inputClass, "w-auto")} aria-label={t("Date")} value={e.date} onChange={(ev) => setEntry(e.id, { date: ev.target.value })} />
              <span className="ml-auto flex items-center gap-0.5">
                {writing ? (
                  e.text.trim() && (
                    <Button size="sm" variant="quiet" onClick={() => setEditing(undefined)}>
                      <Check /> {t("Done")}
                    </Button>
                  )
                ) : (
                  <Button size="sm" variant="quiet" className="px-2" aria-label={t("Edit entry")} title={t("Edit entry")} onClick={() => setEditing(e.id)}>
                    <Pencil />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="quiet"
                  className="px-2"
                  aria-label={t("Remove entry")}
                  title={t("Remove entry")}
                  onClick={async () => {
                    if (e.text.trim() && !(await ask({ title: t("Remove this entry?"), action: t("Remove"), danger: true }))) return;
                    update({ ...page, entries: page.entries.filter((x) => x.id !== e.id) });
                  }}
                >
                  <Trash2 />
                </Button>
              </span>
            </div>
            {writing ? (
              <MentionArea
                autoFocus={editing === e.id}
                className={cx(inputClass, "font-serif")}
                rows={4}
                aria-label={t("Entry for {date}", { date: e.date })}
                placeholder={t("What happened. @ for people and places.")}
                value={e.text}
                onChange={(ev) => setEntry(e.id, { text: ev.target.value })}
              />
            ) : (
              <Page text={e.text} onTick={(n) => setEntry(e.id, { text: toggleCheck(e.text, n) })} />
            )}
          </article>
        );
      })}
    </div>
  );
}

/**
 * The Story page: the character's backstory, personality and goals, then sections the player adds (a rival,
 * a secret, a family tree…), read like a page; Edit to write, name, add and remove sections.
 */
function StoryPage({ c, onChange }: { c: Character; onChange: (c: Character) => void }) {
  const extra = c.story.sections;
  const empty = STORY_FIELDS.every(([key]) => !c.story[key].trim()) && extra.every((x) => !x.text.trim());
  const [editing, setEditing] = useState(empty);
  const setStory = (story: Partial<Character["story"]>) => onChange({ ...c, story: { ...c.story, ...story }, updatedAt: new Date().toISOString() });
  const set = (key: (typeof STORY_FIELDS)[number][0], text: string) => setStory({ [key]: text });
  const setExtra = (id: string, patch: Partial<(typeof extra)[number]>) => setStory({ sections: extra.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const addSection = () => {
    setStory({ sections: [...extra, { id: crypto.randomUUID(), title: t("New section"), text: "" }] });
    setEditing(true);
  };
  const removeSection = async (x: (typeof extra)[number]) => {
    if (x.text.trim() && !(await ask({ title: t("Remove {page}?", { page: x.title || t("Untitled") }), body: t("Everything written in it goes with it."), action: t("Remove section"), danger: true })))
      return;
    setStory({ sections: extra.filter((y) => y.id !== x.id) });
  };
  const moveSection = (i: number, by: -1 | 1) => {
    const list = [...extra];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    setStory({ sections: list });
  };
  return (
    <div className="flex flex-col gap-4">
      {STORY_FIELDS.map(([key, label, hint]) => (
        <section key={key} className="flex flex-col gap-1">
          <h4 className="font-serif text-lg font-bold">{t(label)}</h4>
          {editing ? (
            <MentionArea className={cx(inputClass, "font-serif")} rows={4} aria-label={t(label)} placeholder={t(hint)} value={c.story[key]} onChange={(e) => set(key, e.target.value)} />
          ) : c.story[key].trim() ? (
            <Page text={c.story[key]} onTick={(n) => set(key, toggleCheck(c.story[key], n))} />
          ) : (
            <p className="text-ink-soft">{t(hint)}</p>
          )}
        </section>
      ))}
      {extra.map((x, i) => (
        <section key={x.id} className="flex flex-col gap-1">
          {editing ? (
            <div className="flex items-center gap-1">
              <input className={cx(inputClass, "max-w-xs font-serif text-lg font-bold")} aria-label={t("Section name")} value={x.title} onChange={(e) => setExtra(x.id, { title: e.target.value })} />
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Move up")} title={t("Move up")} disabled={i === 0} onClick={() => moveSection(i, -1)}>
                <ArrowUp />
              </Button>
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Move down")} title={t("Move down")} disabled={i === extra.length - 1} onClick={() => moveSection(i, 1)}>
                <ArrowDown />
              </Button>
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Remove section")} title={t("Remove section")} onClick={() => removeSection(x)}>
                <Trash2 />
              </Button>
            </div>
          ) : (
            <h4 className="font-serif text-lg font-bold">{x.title || t("Untitled")}</h4>
          )}
          {editing ? (
            <MentionArea className={cx(inputClass, "font-serif")} rows={4} aria-label={x.title || t("Untitled")} value={x.text} onChange={(e) => setExtra(x.id, { text: e.target.value })} />
          ) : x.text.trim() ? (
            <Page text={x.text} onTick={(n) => setExtra(x.id, { text: toggleCheck(x.text, n) })} />
          ) : (
            <p className="text-ink-soft">{t("Nothing written yet.")}</p>
          )}
        </section>
      ))}
      <span className="flex flex-wrap gap-2">
        <Button size="sm" variant={editing ? "primary" : "secondary"} onClick={() => setEditing(!editing)}>
          {editing ? <Check /> : <Pencil />} {editing ? t("Done") : t("Edit")}
        </Button>
        <Button size="sm" variant="quiet" onClick={addSection}>
          <Plus /> {t("Section")}
        </Button>
      </span>
    </div>
  );
}
