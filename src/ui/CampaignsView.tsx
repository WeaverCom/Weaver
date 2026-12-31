/**
 * Campaigns page: make or join a campaign, set its rules, see the party at a glance and keep session
 * notes. See core/campaign.ts for the model and what the shared campaign file contains.
 */
import { NameBox } from "./NameBox";
import { PhoneBar } from "./PhoneMenu";
import { visibleTies } from "../core/party";
import { MentionArea, WorldRefsProvider, worldRefsOf } from "./mentions";
import { Written } from "./Markdown";
import { createPortal } from "react-dom";
import { plainMentions } from "../core/mentions";
import { SharePicture } from "./share/SharePicture";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FestiveScene } from "./festive/FestiveScene";
import { Armchair, BookOpen, Lock, LockOpen, ChevronDown, ChevronLeft, Download, Ellipsis, ImageDown, KeyRound, Plus, Trash2, UserPlus } from "lucide-react";
import { startingKinds } from "../core/languages";
import { categoryName, languageName } from "./languageName";
import { toast } from "sonner";
import { campaignFile, CampaignFileError, characterLocked, joinCampaign, linkedOnline, mergeParty, newCampaign, parseCampaignFile, touch, type Campaign, type SessionNote } from "../core/campaign";
import { currentCombatant } from "../core/campaignTools";
import { deriveSheet } from "../core/sheet";
import { currentHp } from "../core/play";
import { characterLine, findSystem, tableSummary } from "../core/system";
import { acceptTransfer } from "../core/handover";
import { partyRecap } from "../core/recap";
import { isFrozen } from "../core/progress";
import { openSections } from "../core/mixing";
import { HandoverPanel, MyPublicKey } from "./Handover";
import { InviteButton, JoinDialog } from "./Invite";
import { creatureToCombatant, creatureToNpc } from "../core/bridge";
import { addCombatant } from "../core/campaignTools";
import { LOOKUP_KINDS, LookupButton, LookupPanel } from "./Lookup";
import { CombatTracker } from "./CombatTracker";
import { AskParty, AskResults } from "./Asks";
import { Rollable } from "./rollable";
import { HandoutsEditor, HandoutsReader, LootStash, PartyCheck } from "./TableTools";
import { HpMethod, totalLevel, type Character } from "../core/character";
import { HP_METHOD_NAMES } from "./HitPoints";
import { ENCUMBRANCE_NAMES } from "./Inventory";
import { ImportError, parseCharacterFile } from "../core/exchange";
import { nameFromRef, type ContentRegistry } from "../core/registry";
import { AbilityMethod } from "../core/abilities";
import { adventureContents, startAdventure } from "../core/adventure";
import { DEFAULT_RULESET, packFitsRuleset, rulesetDef, rulesetShort, type RulesetDef } from "../core/rulesets";
import type { StoredPack } from "../storage/db";
import type { Pack } from "../core/schema";
import { openShared, saveShared } from "./filePassword";
import { useMedia } from "@/hooks/use-media";
import { DisplayControls } from "./DisplayControls";
import { RandomTables } from "./RandomTables";
import { RollsSection } from "./Rolls";
import { SessionZeroPage } from "./SessionZero";
import { ShopFront, ShopsEditor } from "./Shops";
import { DowntimeCard, DowntimePage } from "./Downtime";
import { LivingWorldView } from "./LivingWorld";
import { EMPTY, MakeAdventure, SAMPLE, StartFrom, useAdventures } from "./Adventures";
import { FindNeeds } from "./OnlineCampaigns";
import { ShareQuestions, ShareStanding } from "./Lending";
import { PreparePage } from "./Prepare";
import { ScenesPage, StoryCard } from "./Scenes";
import { StoryLog, StoryPage, withoutGm } from "./Story";
import { openTable, showTable } from "./table/tonight";
import { tableSupported } from "../platform/table";
import { RumoursPage } from "./Rumours";
import { SecretsPage } from "./Secrets";
import { TravelPage } from "./Travel";
import { WorldCalendarView, WorldDateInput } from "./WorldCalendarView";
import { worldDateText } from "../core/worldCalendar";
import { Badge, Button, Chip, cx, Disclosure, Field, fmtMod, inputClass, Note, ON_PANEL, SelectBox, Paged, Tabs } from "./kit";
import { partyFace } from "./Portrait";
import { ask } from "./confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CharacterCard } from "./CharacterCard";
import { WorldEditor, WorldReader } from "./world/WorldView";
import { revealContext } from "../core/worldSearch";
import { usePlayerBattle } from "./world/Battle";
import { ShownMapNotice } from "./world/ShownMap";
import { CharacterRoles, PartyRoles, RolesEditor } from "./world/Roles";
import { playerView } from "../core/lore";
import { ActivityFeed, describe as describeEvent } from "./activity";
import { CustomItemReview, LevelReview, MixReview, pendingCustomItems, pendingLevelRequests, pendingMixes } from "./MixReview";
import { CampaignLinkPanel, lockedSectionNames, releaseCharacter, setCampaignPageOpen, syncCampaignsNow } from "./campaignSync";
import { txName } from "@/i18n/content";
import { ContentRulesEditor, contentRulesText, RuleBreakReview } from "./ContentRules";
import { RulesProvider } from "./rules";
import type { NewerRecord } from "../core/sync";
import { NEWER } from "../core/versions";
import { useSyncState } from "./sync";
import { UndoRedo } from "./UndoRedo";
import { useUndoHistory } from "./undoHistory";
import { getLocale, msg, t, tn } from "@/i18n";
import { nextBooking } from "../core/schedule";
import { Creature, creatureOf } from "./Creature";
import { BAND_TITLE, campaignLook, fighterLook, PartyPanel, SidePage, SOLID_ON_PANEL } from "./panels";
import { campaignNews, dealNews } from "../core/notifications";
import { notify } from "./notifications";
import { CampaignConnectionNote } from "./CampaignConnection";
import { sampleCampaign } from "./sampleCampaign";
import { SoundSection } from "./sound/SoundSection";
import { CalendarNotices, CalendarSection } from "./Calendar";

interface Props {
  campaigns: Campaign[];
  characters: Character[];
  packs: StoredPack[];
  rulesets: RulesetDef[];
  /** The content a campaign's characters can use (its allowed packs). */
  registryFor: (c: Campaign) => ContentRegistry;
  onSave: (c: Campaign) => Promise<void>;
  /** Save one of the player's own packs (entries saved from a campaign land there). */
  onSavePack: (pack: Pack) => Promise<void>;
  /** Add a pack that was read from a file (an adventure). */
  onAddPack: (p: StoredPack) => Promise<void>;
  /** What this device holds from a newer Weaver; its campaigns are listed, to say why they don't open. */
  newer?: NewerRecord[];
  onDelete: (id: string) => Promise<void>;
  onNewCharacter: (c: Campaign) => void;
  onOpenCharacter: (id: string) => void;
  onAssign: (characterId: string, campaignId: string | undefined) => void;
  /** Save one of this device's characters (its campaign roles). */
  onUpdateCharacter: (c: Character) => void;
  /** A campaign and section to open (from a notification); `at` tells one request from the next. */
  start?: CampaignTarget;
}

/** Where a notification leads. */
export interface CampaignTarget {
  id?: string;
  section?: Section;
  /** The page to open inside that section. */
  page?: string;
  /** A world entry to open there. */
  entry?: string;
  /** Instead of a campaign: start a new one, or join one with a link. */
  create?: boolean;
  join?: boolean;
  /** Or make the one to look around in, and open it at `section`. */
  sample?: boolean;
  /** With `create`: the adventure to start from (`pack:id`). */
  adventure?: string;
  at: number;
}

const METHOD_NAMES: Record<AbilityMethod, string> = { "point-buy": msg("Point buy"), "standard-array": msg("Standard array"), manual: msg("Manual") };

async function readFiles(list: FileList): Promise<{ name: string; text: string }[]> {
  // Copied first: the picker is cleared while a password is being typed. One by one, so each file asks in turn.
  const out: { name: string; text: string }[] = [];
  for (const chosen of [...list]) {
    const f = await openShared(chosen);
    if (f) out.push({ name: f.name, text: await f.text() });
  }
  return out;
}

export function CampaignsView(props: Props) {
  const { campaigns, onSave } = props;
  const { start } = props;
  /** The last request, kept while this page is open: the app forgets it when the person moves on. */
  const [entry, setEntry] = useState(start);
  const [openId, setOpenId] = useState<string | null>(start?.id ?? null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `at` marks a new request, also for the same campaign
  useEffect(() => {
    if (!start) return;
    setEntry(start);
    setOpenId(start.id ?? null);
    if (start.create) setCreating(true);
    if (start.join) setJoining(true);
    if (start.sample) void sample();
  }, [start?.at]);
  const synced = useSyncState().newer;
  /** Campaigns this Weaver is too old to open, on this device or in what it syncs with. */
  const tooNew = new Map([...(props.newer ?? []), ...(synced ?? [])].filter((x) => x.kind === "campaign").map((x) => [x.id, x]));
  /** Those with no older copy here: a card of their own. */
  const closed = [...tooNew.values()].filter((x) => !campaigns.some((c) => c.id === x.id));
  const none = campaigns.length + closed.length === 0;
  const [creating, setCreating] = useState<boolean | "solo">(false);
  const [joining, setJoining] = useState(false);
  const joinFile = useRef<HTMLInputElement>(null);
  const transferFile = useRef<HTMLInputElement>(null);
  const open = campaigns.find((c) => c.id === openId);
  useEffect(() => {
    setCampaignPageOpen(true);
    return () => setCampaignPageOpen(false);
  }, []);

  /** Makes the campaign to look around in, or opens the one there is. */
  const sampling = useRef(false);
  async function sample() {
    if (sampling.current) return;
    sampling.current = true;
    const c = sampleCampaign(props.registryFor);
    const old = campaigns.find((x) => x.role === "dm" && x.name === c.name);
    if (!old) await onSave(c);
    const { id, lore } = old ?? c;
    // In its world, what only one of the characters knows.
    const whispered = lore.entries.find((e) => e.reveal.mode === "characters")?.id;
    if (start?.sample) setEntry({ ...start, id, ...(start.section === "world" ? { entry: whispered } : {}) });
    setOpenId(id);
    sampling.current = false;
  }

  async function join(files: FileList) {
    for (const f of await readFiles(files)) {
      try {
        const incoming = parseCampaignFile(f.text);
        const existing = campaigns.find((c) => c.id === incoming.id);
        if (existing?.role === "dm") {
          toast.info(t("{name} is your own campaign: nothing to join.", { name: existing.name }));
          continue;
        }
        const c = joinCampaign(existing, incoming);
        await onSave(c);
        if (existing)
          void notify(
            campaignNews(
              existing,
              c,
              props.characters.filter((x) => x.campaignId === c.id),
            ),
          );
        setOpenId(c.id);
        void syncCampaignsNow(c.id);
        toast.success(existing ? t("Updated the rules of {name}.", { name: c.name }) : t("Joined {name}.", { name: c.name }));
      } catch (e) {
        toast.error(`${f.name}: ${e instanceof CampaignFileError ? t(e.message) : String(e)}`);
      }
    }
  }

  async function takeTransfer(files: FileList) {
    for (const f of await readFiles(files)) {
      try {
        const { campaign, mode } = acceptTransfer(f.text);
        await onSave(campaign);
        setOpenId(campaign.id);
        void syncCampaignsNow(campaign.id);
        toast.success(mode === "handover" ? t("You are now the GM of {name}.", { name: campaign.name }) : t("You are now a co-GM of {name}.", { name: campaign.name }));
      } catch (e) {
        toast.error(`${f.name}: ${e instanceof CampaignFileError ? t(e.message) : String(e)}`);
      }
    }
  }

  if (open) return <CampaignPage key={`${open.id}:${entry?.id === open.id ? entry.at : ""}`} campaign={open} {...props} start={entry} onBack={() => setOpenId(null)} />;

  /** Opened by the menu's items; the menu itself is gone by the time a file is chosen. */
  const fileInputs = (
    <>
      <input
        ref={joinFile}
        type="file"
        accept=".json,application/json"
        multiple
        hidden
        aria-label={t("Join with a file…")}
        onChange={(e) => {
          if (e.target.files?.length) void join(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={transferFile}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label={t("Take over as GM…")}
        onChange={(e) => {
          if (e.target.files?.length) void takeTransfer(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
  const dialogs = (
    <>
      {joining && <JoinDialog campaigns={campaigns} text="" onSave={onSave} onJoined={setOpenId} onClose={() => setJoining(false)} />}
      <NewCampaignDialog
        key={creating === "solo" ? "solo" : entry?.adventure ? entry.at : 0}
        open={!!creating}
        solo={creating === "solo"}
        start={entry?.adventure}
        onClose={() => setCreating(false)}
        rulesets={props.rulesets}
        packs={props.packs}
        sample={() => sampleCampaign(props.registryFor)}
        onAddPack={props.onAddPack}
        onCreate={async (c) => {
          await onSave(c);
          setCreating(false);
          setOpenId(c.id);
        }}
      />
    </>
  );
  const keys = (
    <details className="max-w-xl">
      <summary className="cursor-pointer text-sm font-medium underline-offset-4 hover:underline">{t("Becoming a GM or co-GM? Share your public key")}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <MyPublicKey />
        {none && (
          <div>
            <Button onClick={() => transferFile.current?.click()}>{t("Take over as GM…")}</Button>
          </div>
        )}
      </div>
    </details>
  );

  if (none)
    // Two ways in, each a whole side of the window.
    return (
      <div className="flex min-h-full flex-col md:h-full">
        {dialogs}
        {fileInputs}
        <h2 className="sr-only">{t("Campaigns")}</h2>
        <div className="grid flex-1 md:min-h-0 md:grid-cols-2">
          <WayIn dye="var(--dye-1)" creature="dragon" title={t("I'm the GM")} text={t("Make a campaign: choose the books and rules, build your world, and invite your players.")}>
            <Button size="lg" className={SOLID_ON_PANEL} onClick={() => setCreating(true)}>
              {t("New campaign")}
            </Button>
            <Button size="lg" className={ON_PANEL} onClick={() => void sample()}>
              {t("Look around a sample")}
            </Button>
            <Button size="lg" className={ON_PANEL} onClick={() => setCreating("solo")}>
              {t("Play without a GM")}
            </Button>
          </WayIn>
          <WayIn dye="var(--dye-2)" creature="griffin" title={t("I'm a player")} text={t("Open the link your GM sent you, or scan its code. A campaign file works too.")}>
            <Button size="lg" className={SOLID_ON_PANEL} onClick={() => setJoining(true)}>
              {t("Join with a link…")}
            </Button>
            {tableSupported() && (
              <Button size="lg" className={ON_PANEL} onClick={() => showTable("join")}>
                {t("Sit at a table")}
              </Button>
            )}
            <Button size="lg" className={ON_PANEL} onClick={() => joinFile.current?.click()}>
              {t("Join with a file…")}
            </Button>
          </WayIn>
        </div>
        <div className="shrink-0 px-4 py-3 md:px-6">{keys}</div>
      </div>
    );

  return (
    <SidePage
      page="campaigns"
      title={t("Campaigns")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" className={SOLID_ON_PANEL} onClick={() => setCreating(true)}>
            {t("New campaign")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className={ON_PANEL}>
                {t("Join")} <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto min-w-52">
              {tableSupported() && <DropdownMenuItem onSelect={() => showTable("join")}>{t("Sit at a table")}</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setJoining(true)}>{t("Join with a link…")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => joinFile.current?.click()}>{t("Join with a file…")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => transferFile.current?.click()}>{t("Take over as GM…")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      }
    >
      {dialogs}
      {fileInputs}
      <ul className="flex flex-col divide-y divide-line lg:[&>li:first-child>button]:pt-0">
        {[...campaigns]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((c) => {
            const count = c.role === "dm" ? c.party.length : props.characters.filter((x) => x.campaignId === c.id).length;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setOpenId(c.id)} className="group/campaign flex w-full items-center gap-6 py-4 text-left max-md:gap-4">
                  <span {...campaignLook(c)} className="panel grid h-28 w-36 shrink-0 place-items-center p-2.5 max-md:h-20 max-md:w-20 max-md:p-1.5">
                    <Creature name={creatureOf(c)} className="size-full" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-serif text-3xl leading-tight font-bold underline-offset-4 group-hover/campaign:underline max-md:text-2xl">{c.name}</span>
                    {c.description.trim() && (
                      <span className="line-clamp-2 max-w-[70ch]" title={c.description}>
                        {c.description}
                      </span>
                    )}
                    {tooNew.has(c.id) && <span className="text-sm text-madder">{t("This is an older copy: a newer version of Weaver saved it since. Update Weaver to get it.")}</span>}
                    <span className="text-sm text-ink-soft">
                      {[
                        c.story.on ? t("Without a GM") : c.role === "dm" ? t("You're the GM") : t("You're a player"),
                        rulesetShort(c.ruleset),
                        tn(count, "{n} character", "{n} characters"),
                        linkedOnline(c.link) && t("Party connected"),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        {closed.map((x) => (
          <li key={x.id} className="flex items-center gap-6 py-4 max-md:gap-4">
            <span className="grid h-28 w-36 shrink-0 place-items-center bg-sunken max-md:h-20 max-md:w-20">
              <Lock className="size-5 text-ink-soft" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-serif text-3xl leading-tight font-bold text-ink-soft max-md:text-2xl">{x.name || t("Untitled")}</span>
              <span className="text-sm text-ink-soft">{t(NEWER)}</span>
            </span>
          </li>
        ))}
      </ul>
      {keys}
    </SidePage>
  );
}

/** When the next session is, in words, for a poster; nothing when none is booked. */
function sessionDate(c: Campaign): string | undefined {
  const next = nextBooking(c.schedule);
  return next && new Intl.DateTimeFormat(getLocale(), { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(next.start));
}

/** One of the two ways into a campaign: a whole area in one colour, with its creature. */
function WayIn({ dye, creature, title, text, children }: { dye: string; creature: "dragon" | "griffin"; title: string; text: string; children: ReactNode }) {
  return (
    <section style={{ "--banner": dye, "--on-banner": "var(--on-dye)" } as CSSProperties} className="panel relative isolate flex flex-col px-5 py-6 md:min-h-0 md:overflow-y-auto md:px-10 md:py-9">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <Creature name={creature} className="mb-6 h-44 w-full md:h-auto md:min-h-32 md:flex-1" />
      <h3 className="font-serif text-4xl leading-tight font-bold md:text-5xl">{title}</h3>
      <p className="mt-2 max-w-[44ch] text-lg leading-snug">{text}</p>
      <div className="mt-5 flex flex-wrap gap-3">{children}</div>
    </section>
  );
}

function NewCampaignDialog({
  open,
  start,
  solo: soloAtFirst = false,
  onClose,
  rulesets,
  packs,
  sample,
  onAddPack,
  onCreate,
}: {
  open: boolean;
  /** The adventure chosen before the dialog opened. */
  start?: string;
  /** Opened to play without a GM. */
  solo?: boolean;
  onClose: () => void;
  rulesets: RulesetDef[];
  packs: StoredPack[];
  sample: () => Campaign;
  onAddPack: (p: StoredPack) => Promise<void>;
  onCreate: (c: Campaign) => void;
}) {
  const adventures = useAdventures(packs);
  const [name, setName] = useState("");
  const [ruleset, setRuleset] = useState(rulesets[0]?.id ?? DEFAULT_RULESET);
  const [from, setFrom] = useState(start ?? EMPTY);
  const [heroes, setHeroes] = useState(true);
  const [solo, setSolo] = useState(soloAtFirst);
  const found = adventures.find((a) => a.ref === from);
  const foundIn = found && packs.find((p) => p.pack.manifest.id === from.split(":")[0]);
  const contents = found && adventureContents(found.adventure, found.ruleset);
  const create = () => {
    if (found?.missing.length) return;
    const make = (c: Campaign) => onCreate(solo ? withoutGm(c, true) : c);
    try {
      const called = name.trim();
      if (found) make(startAdventure(found.adventure, found.ruleset, { name: called, heroes }));
      else if (from === SAMPLE) {
        const c = sample();
        make({ ...c, name: called || c.name });
      } else make(newCampaign(called || t("New campaign"), ruleset));
      setName("");
      setFrom(EMPTY);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("New campaign")}</DialogTitle>
          <DialogDescription>{solo ? t("Everyone plays, and the dice answer for the world.") : t("You'll be its GM. You can change everything later.")}</DialogDescription>
        </DialogHeader>
        <div role="group" aria-label={t("Who runs the game?")} className="flex flex-wrap gap-1.5">
          <Chip on={!solo} onClick={() => setSolo(false)}>
            {t("I'm the GM")}
          </Chip>
          <Chip on={solo} onClick={() => setSolo(true)}>
            {t("Nobody: we all play")}
          </Chip>
        </div>
        <StartFrom value={from} onChange={setFrom} adventures={adventures} packs={packs} onAddPack={onAddPack} />
        <Field label={t("Name")}>
          <input
            autoFocus
            className={inputClass}
            value={name}
            maxLength={200}
            placeholder={found ? found.adventure.name : from === SAMPLE ? t("The Drowned Bell") : t("For example: The Lantern Road")}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
        </Field>
        {from === EMPTY && rulesets.length > 1 && (
          <Field label={t("Rules")}>
            <SelectBox value={ruleset} onValueChange={setRuleset} options={rulesets.map((r) => ({ value: r.id, label: t(r.name) }))} />
          </Field>
        )}
        {!!contents?.heroes.length && (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 size-4 shrink-0" checked={heroes} onChange={(e) => setHeroes(e.target.checked)} />
            <span className="min-w-0">
              {tn(contents.heroes.length, "Bring its ready hero", "Bring its {n} ready heroes")}
              <span className="block text-sm text-ink-soft [overflow-wrap:anywhere]">{contents.heroes.join(", ")}</span>
            </span>
          </label>
        )}
        {!!found?.missing.length && (
          <Note tone="warn" title={t("It needs packs you don't have, or that are off")}>
            {found.missing.join(", ")}
            {foundIn && <FindNeeds adventure={foundIn} packs={packs} onAddPack={onAddPack} />}
          </Note>
        )}
        {/* Within reach however long the list of adventures is. */}
        <DialogFooter className="sticky -bottom-4 z-10 bg-sunken">
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" onClick={create} disabled={!!found?.missing.length}>
            <Plus /> {found || from === SAMPLE ? t("Start") : t("Create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Section = "story" | "overview" | "calendar" | "party" | "world" | "handouts" | "loot" | "shops" | "combat" | "dice" | "sound" | "rules" | "sessions" | "connection";

/** One campaign, on its own page: a short header, a side menu, one section at a time. */
function CampaignPage({
  campaign: c,
  campaigns,
  characters,
  packs,
  registryFor,
  onSave,
  onSavePack,
  onDelete,
  onNewCharacter,
  onOpenCharacter,
  onAssign,
  onUpdateCharacter,
  onBack,
  start,
}: Props & { campaign: Campaign; onBack: () => void }) {
  const dm = c.role === "dm";
  const [section, setSection] = useState<Section>((start?.id === c.id && start.section) || (c.story.on ? "story" : "overview"));
  /** The page to open inside the section, when a link names one. */
  const [page, setPage] = useState<{ id?: string; n: number }>({ id: start?.id === c.id ? start.page : undefined, n: 0 });
  const go = (to: Section, at?: string) => {
    setSection(to);
    setPage((p) => ({ id: at, n: p.n + 1 }));
  };
  const roomy = useMedia("(min-width: 48rem)");
  /** Room for a panel beside the page: who's in the campaign, or whose turn it is. */
  const spacious = useMedia("(min-width: 64rem)");
  const [sharing, setSharing] = useState(false);
  // A player answered about sharing: the notification leads back to it.
  const [making, setMaking] = useState(start?.id === c.id && start.page === "share" && c.role === "dm");
  const [beside, setBeside] = useState<HTMLElement | null>(null);
  const withPanel = section === "overview" || (section === "combat" && dm && !!c.combat?.active);
  /** Not there yet on the first pass: the panel waits for it instead of showing in the page for a moment. */
  const spot = spacious && withPanel ? (beside ?? undefined) : null;
  /** No room for that panel: the page opens with a band in the campaign's colour, and the phone's bar takes it too. */
  const band = !spacious;
  const titleSize = band ? BAND_TITLE : "text-5xl";
  const mine = characters.filter((x) => x.campaignId === c.id);
  // Every change made on this page can be undone (Ctrl+Z, or the Undo button) and redone (Ctrl+Shift+Z).
  // Only the fields a change touched go back, so updates from the players that arrived meanwhile stay.
  const history = useUndoHistory(c.id, c, (next) => void onSave(touch(next)), ["updatedAt", "syncedAt"]);
  const save = (next: Campaign) => {
    history.record(next);
    return onSave(touch(next));
  };
  /**
   * Opens a party member's own sheet, from a table without a GM. A ready hero that came with an adventure becomes one
   * of this device's characters the first time; one sent from another device stays with whoever plays it.
   */
  const playerOf = (ch: Character) => {
    const own = characters.some((x) => x.id === ch.id);
    if (!own && c.keys[ch.id]) return undefined;
    return () => {
      if (!own) onUpdateCharacter({ ...ch, campaignId: c.id, updatedAt: new Date().toISOString() });
      onOpenCharacter(ch.id);
    };
  };
  const registry = registryFor(c);
  /** A player's own part in the fight, on its map. */
  const fight = usePlayerBattle(dm ? undefined : c, mine, registry, (ch) => void onUpdateCharacter(ch));
  /** On the band's page of a fight, everything is in the colour of whoever acts, as on the table's display. */
  const acting = band && section === "combat" && dm && c.combat?.active ? currentCombatant(c.combat) : undefined;
  const look = acting
    ? fighterLook(
        acting,
        c.party.find((p) => p.id === acting.characterId),
        registry,
      ).look
    : campaignLook(c);

  async function share() {
    const file = `${
      c.name
        .replace(/[^\w\- ]+/g, "")
        .trim()
        .replace(/\s+/g, "-") || "campaign"
    }.weaver-campaign.json`;
    if (await saveShared(file, campaignFile(c), "weaver-campaign")) toast.success(t("Saved. Send this file to your players: it holds the rules only, not your notes or the party."));
  }

  async function remove() {
    if (
      !(await ask({
        title: t("Delete {name}?", { name: c.name }),
        body: t("The campaign, its party copies and session notes are removed from this device. Characters keep existing on their own."),
        action: t("Delete campaign"),
        danger: true,
      }))
    )
      return;
    for (const ch of characters.filter((x) => x.campaignId === c.id)) onAssign(ch.id, undefined);
    await onDelete(c.id);
    onBack();
  }

  /** Nobody is the GM: the campaign opens on the story, and its owner plays too. */
  const solo = c.story.on;
  const sections: [Section, string][] = [
    ...(solo ? ([["story", t("Story")]] as [Section, string][]) : []),
    ["overview", t("Overview")],
    ["calendar", t("Calendar")],
    ["party", dm ? t("Party") : t("Your characters")],
    ["world", t("World")],
    ["handouts", t("Handouts & quests")],
    ...(dm
      ? ([
          ["loot", t("Loot & shops")],
          ["combat", t("Combat")],
          ["dice", t("Rolls & tables")],
          ["sound", t("Sound")],
        ] as [Section, string][])
      : ([...(c.shops.length ? [["shops", t("Shops")]] : []), ...(c.rules.shareRolls ? [["dice", t("Rolls")]] : [])] as [Section, string][])),
    ["rules", t("Rules")],
    ...(dm
      ? ([
          ["sessions", t("Sessions")],
          ["connection", t("Connection")],
        ] as [Section, string][])
      : []),
  ];

  /** What most games use stands in the open; the rest is one press away. */
  const main: Section[] = dm && solo ? ["story", "party", "world", "combat", "sessions"] : dm ? ["overview", "party", "world", "sessions", "combat", "loot"] : sections.map(([id]) => id);
  const others = sections.filter(([id]) => !main.includes(id));
  const word = "flex h-10 items-center gap-1.5 border-b-2 whitespace-nowrap";
  const place = ([id, label]: (typeof sections)[number]) => (
    <button
      key={id}
      type="button"
      aria-current={section === id ? "page" : undefined}
      onClick={() => go(id)}
      className={cx(word, section === id ? "border-ink font-bold text-ink" : "border-transparent text-ink-soft hover:text-ink")}
    >
      {label}
    </button>
  );
  const nav = (
    <nav aria-label={t("Campaign sections")} className="flex flex-wrap items-center gap-x-5 border-b border-line text-[1.02rem]">
      {sections.filter(([id]) => main.includes(id) || id === section).map(place)}
      {others.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger className={cx(word, "border-transparent text-ink-soft hover:text-ink")}>
            {t("More")} <ChevronDown className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-auto min-w-48">
            {others.map(([id, label]) => (
              <DropdownMenuItem key={id} onSelect={() => go(id)} className="text-base">
                {label}
                {id === "connection" && linkedOnline(c.link) && <span className="ml-auto pl-4 text-sm text-ink-soft">{t("Connected")}</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );

  const actions = (
    <div className="flex shrink-0 items-center gap-2 max-md:gap-1">
      <UndoRedo undo={history.undo} redo={history.redo} canUndo={history.canUndo} canRedo={history.canRedo} hint={t("Takes back the last change to this campaign")} />
      {/* A second window for the TV at the table: the shown map, whose turn it is, the party, or what the GM picks. */}
      {dm && <DisplayControls campaign={c} onSave={save} className={cx(band && ON_PANEL)} />}
      {dm && (
        <Button variant="primary" onClick={share} aria-label={t("Share with players")} className={cx("max-md:px-2.5", band && SOLID_ON_PANEL)}>
          <Download /> <span className="max-md:hidden">{t("Share with players")}</span>
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label={t("More actions")} className={cx("px-2.5", band && ON_PANEL)}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onSelect={() => setSharing(true)}>
            <ImageDown /> {t("Share a picture")}
          </DropdownMenuItem>
          {dm && (
            <DropdownMenuItem onSelect={() => setMaking(true)}>
              <BookOpen /> {t("Make an adventure of it")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            <Trash2 /> {t("Delete campaign")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    // `@` in any text box of the campaign suggests its world and party.
    // `#` suggests from the campaign's own books, whatever character is open elsewhere.
    <RulesProvider registry={registry}>
      <WorldRefsProvider refs={worldRefsOf(c)}>
        <Rollable>
          <div className="flex md:h-full md:min-h-0">
            <div className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-4 max-md:gap-3 max-md:pb-20 md:overflow-y-auto md:px-6 md:pb-6">
              <div {...(band ? look : {})} className={band ? "panel relative isolate -mx-4 -mt-4 flex flex-col gap-1 px-4 pt-2 pb-3 md:-mx-6 md:px-6" : "contents"}>
                {band && <FestiveScene on="cloth" className="absolute inset-0 -z-10" />}
                {/* On one line with the page's buttons, which would otherwise take the name's room. */}
                <div className="flex min-h-9 items-center justify-between gap-2 lg:-mb-3">
                  <button
                    type="button"
                    onClick={onBack}
                    className={cx("inline-flex min-w-0 items-center gap-1 text-sm", band ? "underline-offset-4 hover:underline" : "text-ink-soft hover:text-indigo")}
                  >
                    <ChevronLeft className="size-4 shrink-0" /> <span className="truncate">{t("All campaigns")}</span>
                  </button>
                  {actions}
                </div>
                <header className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    {dm && <h2 className="sr-only">{t("Campaign")}</h2>}
                    {dm ? (
                      <NameBox label={t("Campaign name")} name={c.name} onName={(name) => save({ ...c, name: name || t("Unnamed") })} className={titleSize} />
                    ) : (
                      <h2 className={cx("font-serif font-bold [overflow-wrap:anywhere]", titleSize, "leading-[1.08]")}>{c.name}</h2>
                    )}
                    <p className={band ? "mt-1 text-sm leading-snug" : "mt-1 text-ink-soft"}>
                      {solo ? t("Without a GM") : dm ? t("You're the GM") : t("You're a player")}, {t(rulesetDef(c.ruleset).name)}
                      {c.worldCalendar && `, ${worldDateText(c.worldCalendar, c.worldCalendar.today)}`}
                    </p>
                  </div>
                  {/* In a fight, whoever acts has theirs just below. */}
                  {band && !acting && <Creature name={creatureOf(c)} className="size-24 shrink-0" />}
                </header>
              </div>

              <CampaignConnectionNote campaign={c} />
              <SharePicture
                open={sharing}
                onClose={() => setSharing(false)}
                look={campaignLook(c)}
                poster={{ creature: creatureOf(c), title: c.name, line: sessionDate(c), text: plainMentions(c.description) }}
              />
              {making && <MakeAdventure campaign={c} packs={packs} mine={new Set(mine.map((m) => m.id))} onSave={save} onSavePack={onSavePack} onClose={() => setMaking(false)} />}
              {!dm && <ShownMapNotice campaign={c} characters={mine} registry={registry} onChange={(ch) => void onUpdateCharacter(ch)} />}
              {dm && !acting && <GmPhoneHint />}
              {roomy && nav}
              <section className="flex min-w-0 flex-1 flex-col gap-4 max-md:gap-3">
                {section !== "overview" && section !== "connection" && <SectionTitle hidden={roomy || section === "combat"} title={sections.find(([id]) => id === section)?.[1] ?? ""} />}
                {section === "overview" && (
                  <Overview
                    campaign={c}
                    mine={mine}
                    registry={registry}
                    onSave={save}
                    onGo={go}
                    onShare={share}
                    onOpenCharacter={onOpenCharacter}
                    onUpdateCharacter={onUpdateCharacter}
                    beside={spot}
                    start={page.id === "deals" ? "deals" : undefined}
                  />
                )}
                {section === "story" &&
                  solo &&
                  (dm ? (
                    <StoryPage
                      campaign={c}
                      registry={registry}
                      onSave={save}
                      onNewHero={() => onNewCharacter(c)}
                      onBring={characters.some((x) => x.ruleset === c.ruleset) ? () => go("party") : undefined}
                      onPlay={playerOf}
                      onGo={go}
                    />
                  ) : (
                    <StoryLog campaign={c} />
                  ))}
                {section === "calendar" && (
                  <SubPages
                    key={page.n}
                    start={page.id}
                    label={t("Which calendar")}
                    pages={[
                      { id: "play", name: t("When we play"), page: <CalendarSection campaign={c} campaigns={campaigns} mine={mine} onSave={save} onUpdateCharacter={onUpdateCharacter} /> },
                      {
                        id: "world",
                        name: t("In the world"),
                        page: <WorldCalendarView campaign={c} entries={dm ? c.lore.entries : playerView(c.lore, revealContext(c, mine)).entries} registry={registry} onSave={save} />,
                      },
                      ...(dm
                        ? [
                            { id: "living", name: t("While they're away"), page: <LivingWorldView campaign={c} registry={registry} onSave={save} /> },
                            { id: "road", name: t("On the road"), page: <TravelPage campaign={c} registry={registry} onSave={save} onFight={() => go("combat")} /> },
                            { id: "downtime", name: t("Downtime"), page: <DowntimePage campaign={c} registry={registry} onSave={save} /> },
                          ]
                        : []),
                    ]}
                  />
                )}
                {section === "party" &&
                  (dm ? (
                    <Party campaign={c} characters={characters} packs={packs} registry={registry} onSave={save} onAssign={onAssign} onNew={solo ? () => onNewCharacter(c) : undefined} />
                  ) : (
                    <PlayerCharacters
                      registry={registry}
                      campaign={c}
                      characters={characters}
                      onNewCharacter={onNewCharacter}
                      onOpenCharacter={onOpenCharacter}
                      onAssign={onAssign}
                      onUpdateCharacter={onUpdateCharacter}
                    />
                  ))}
                {section === "world" &&
                  (dm ? (
                    <WorldEditor
                      own={new Set(mine.map((m) => m.id))}
                      startEntry={start?.id === c.id ? start.entry : undefined}
                      campaign={c}
                      party={c.party}
                      onSave={save}
                      registry={registry}
                      packs={packs}
                      onSavePack={onSavePack}
                    />
                  ) : (
                    <WorldReader
                      startEntry={start?.id === c.id ? start.entry : undefined}
                      lore={playerView(c.lore, revealContext(c, mine))}
                      party={mine.map(partyFace)}
                      members={c.board.members}
                      ties={visibleTies({ board: c.board, mine }, new Set(mine.map((m) => m.id)))}
                      combat={fight?.combat ?? c.combat}
                      battle={fight?.battle}
                      showingId={c.showing?.entryId}
                      empty={
                        <p className="text-ink-soft">
                          {mine.length ? t("Your GM hasn't revealed anything about the world yet.") : t("Add a character to this campaign (Your characters) to see what your GM revealed to it.")}
                        </p>
                      }
                    />
                  ))}
                {section === "handouts" &&
                  (dm ? (
                    <SubPages
                      key={page.n}
                      start={page.id}
                      label={t("Handouts & quests")}
                      pages={[
                        { id: "handouts", name: t("Handouts"), page: <HandoutsEditor campaign={c} registry={registry} onSave={save} /> },
                        { id: "rumours", name: t("Rumours"), page: <RumoursPage campaign={c} onSave={save} /> },
                      ]}
                    />
                  ) : (
                    <HandoutsReader campaign={c} characterIds={mine.map((x) => x.id)} />
                  ))}
                {section === "loot" && dm && (
                  <SubPages
                    label={t("Loot & shops")}
                    pages={[
                      { id: "loot", name: t("Loot"), page: <LootStash campaign={c} registry={registry} packs={packs} onSave={save} onSavePack={onSavePack} /> },
                      { id: "shops", name: t("Shops"), page: <ShopsEditor campaign={c} registry={registry} onSave={save} /> },
                    ]}
                  />
                )}
                {section === "shops" && !dm && <ShopFront campaign={c} mine={mine} registry={registry} onUpdateCharacter={onUpdateCharacter} />}
                {section === "dice" &&
                  (dm ? (
                    <SubPages
                      label={t("Rolls & tables")}
                      pages={[
                        { id: "rolls", name: t("Rolls"), page: <RollsSection campaign={c} mine={mine} registry={registry} onSave={save} /> },
                        { id: "tables", name: t("Random tables"), page: <RandomTables campaign={c} registry={registry} packs={packs} onSave={save} onSavePack={onSavePack} /> },
                      ]}
                    />
                  ) : (
                    <RollsSection campaign={c} mine={mine} registry={registry} onSave={save} />
                  ))}
                {section === "combat" && dm && (
                  <CombatTracker
                    campaign={c}
                    own={new Set(mine.map((x) => x.id))}
                    registry={registry}
                    onSave={save}
                    beside={spot}
                    tactics={page.id === "tactics"}
                    solo={solo ? { mine, onChange: onUpdateCharacter, onOpen: onOpenCharacter } : undefined}
                  />
                )}
                {section === "sound" && dm && <SoundSection />}
                {section === "rules" && (
                  <SubPages
                    label={t("Rules")}
                    pages={[
                      { id: "rules", name: t("Rules"), page: <Rules campaign={c} packs={packs} registry={registry} onSave={save} /> },
                      { id: "zero", name: t("Session zero"), page: <SessionZeroPage campaign={c} mine={mine} onSave={save} onUpdateCharacter={onUpdateCharacter} /> },
                    ]}
                  />
                )}
                {section === "sessions" && dm && (
                  <SubPages
                    key={page.n}
                    start={page.id}
                    label={t("Sessions")}
                    pages={[
                      { id: "prepare", name: t("Prepare"), page: <PreparePage campaign={c} registry={registry} onSave={save} onGo={go} /> },
                      { id: "scenes", name: t("Scenes"), page: <ScenesPage campaign={c} registry={registry} onSave={save} onFight={() => go("combat")} /> },
                      { id: "notes", name: t("Session notes"), page: <Sessions campaign={c} registry={registry} onSave={save} /> },
                      { id: "secrets", name: t("Secrets & clues"), page: <SecretsPage campaign={c} onSave={save} /> },
                    ]}
                  />
                )}
                {section === "connection" && dm && (
                  <div className="flex flex-col gap-3">
                    <SectionTitle title={t("Connection")} hint={t("Connect the party so characters and rule changes travel by themselves.")} />
                    <CampaignLinkPanel campaign={c} onSave={onSave} onShare={share} />
                    <HandoverPanel campaign={c} onSave={onSave} />
                  </div>
                )}
              </section>
            </div>
            {spacious && withPanel && <aside ref={setBeside} className="w-96 shrink-0 xl:w-[30rem]" />}
            {/* Phones: the main sections in thumb reach, and the rest under "More". */}
            {!roomy && (
              <PhoneBar
                look={look}
                label={t("Campaign sections")}
                all={t("All sections")}
                places={sections.map(([id, label]) => ({ id, label, ...(id === "connection" && linkedOnline(c.link) ? { note: t("Connected") } : {}) }))}
                main={
                  dm && solo
                    ? [{ id: "story" }, { id: "party" }, { id: "world" }, { id: "combat" }]
                    : dm
                      ? [{ id: "overview" }, { id: "party" }, { id: "world" }, { id: "combat" }]
                      : [{ id: "overview" }, { id: "party", short: t("Characters") }, { id: "world" }, { id: "handouts", short: t("Handouts") }]
                }
                value={section}
                onPick={(id) => {
                  go(id);
                  window.scrollTo(0, 0);
                }}
              />
            )}
          </div>
        </Rollable>
      </WorldRefsProvider>
    </RulesProvider>
  );
}

/** A section with a few pages of its own, one at a time. */
function SubPages({ label, pages, start }: { label: string; start?: string; pages: { id: string; name: string; page: ReactNode }[] }) {
  const [open, setOpen] = useState(start ?? pages[0].id);
  return (
    <>
      <div>
        <Tabs label={label} value={open} onChange={setOpen} options={pages.map((p) => [p.id, p.name])} />
      </div>
      {pages.find((p) => p.id === open)?.page}
    </>
  );
}

/** `hidden`: what's written is on screen already, as the chosen section. */
function SectionTitle({ title, hint, hidden }: { title: string; hint?: string; hidden?: boolean }) {
  return (
    <div className={hidden ? "sr-only" : "mb-1 max-md:mb-0"}>
      <h3 className="font-serif text-2xl font-bold max-md:text-xl">{title}</h3>
      {hint && <p className="max-w-[68ch] text-ink-soft max-md:sr-only">{hint}</p>}
    </div>
  );
}

/** The campaign at a glance: what it's about, whether the party is connected, what just happened. */
function Overview({
  campaign: c,
  mine,
  registry,
  onSave,
  onGo,
  onShare,
  onOpenCharacter,
  onUpdateCharacter,
  beside,
  start,
}: {
  /** What a notification leads to. */
  start?: "deals";
  campaign: Campaign;
  mine: Character[];
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  onGo: (s: Section, page?: string) => void;
  onShare: () => Promise<void>;
  onOpenCharacter: (id: string) => void;
  onUpdateCharacter: (c: Character) => void;
  /** Where the party's panel goes; null when it belongs in the page. */
  beside: HTMLElement | null | undefined;
}) {
  const dm = c.role === "dm";
  const [peek, setPeek] = useState<string | null>(null);
  const people = useMemo(
    () => (dm ? c.party : mine).map((character) => ({ character, ...(findSystem(registry, c.ruleset) || !totalLevel(character) ? {} : { hp: currentHp(character, registry) }) })),
    [dm, c.party, mine, c.ruleset, registry],
  );
  const panel = (
    <PartyPanel campaign={c} registry={registry} people={people} wide={!!beside} onOpen={dm ? setPeek : onOpenCharacter}>
      {!people.length && (
        <Button className={SOLID_ON_PANEL} onClick={() => onGo("party")}>
          {dm ? t("Add characters") : t("Add a character")}
        </Button>
      )}
    </PartyPanel>
  );
  return (
    <div className="flex flex-col gap-6">
      {beside ? createPortal(panel, beside) : beside === null && panel}
      {dm && <StoryCard campaign={c} onOpen={() => onGo("sessions", "scenes")} />}
      {dm ? (
        <label className="flex flex-col gap-1">
          <span className="font-serif text-xl font-bold">{t("Description")}</span>
          <span className="text-sm text-ink-soft max-md:hidden">{t("What players read first about the campaign. Always shown to them.")}</span>
          <MentionArea
            rows={4}
            className={cx(inputClass, "font-serif text-[1.05rem]")}
            placeholder={t("A few lines to set the scene…")}
            value={c.description}
            onChange={(e) => onSave({ ...c, description: e.target.value })}
          />
        </label>
      ) : c.description.trim() ? (
        <p className="max-w-[72ch] font-serif text-[1.1rem] whitespace-pre-line">{c.description}</p>
      ) : (
        <p className="text-ink-soft">{t("Your GM hasn't written a description yet.")}</p>
      )}

      <CalendarNotices campaign={c} mine={mine} onGo={() => onGo("calendar")} />
      {!dm && <ShareQuestions campaign={c} mine={mine} onUpdateCharacter={onUpdateCharacter} />}
      {!dm && <DowntimeCard campaign={c} mine={mine} onUpdateCharacter={onUpdateCharacter} />}

      {dm ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* Wide enough to read; on a phone the button wraps under it instead of squeezing it to a word a line. */}
          <span className="min-w-[min(100%,12rem)] flex-1">
            {linkedOnline(c.link)
              ? t("The party is connected: characters and rule changes travel by themselves.")
              : tableSupported()
                ? t("Playing in the same room? Open a table, and everyone's screen follows the game.")
                : t("Not connected: players send you their character files by hand.")}
          </span>
          {tableSupported() && (
            <Button size="sm" variant={linkedOnline(c.link) ? "secondary" : "primary"} onClick={() => void openTable(c, onSave)}>
              <Armchair /> {t("Open tonight's table")}
            </Button>
          )}
          <InviteButton size="sm" campaign={c} />
          <Button size="sm" onClick={() => onGo("connection")}>
            {linkedOnline(c.link) ? t("Manage") : t("Connect the party")}
          </Button>
        </div>
      ) : (
        <CampaignLinkPanel campaign={c} onSave={onSave} onShare={onShare} />
      )}

      {dm && pendingLevelRequests(c) > 0 && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center gap-3">
            {tn(pendingLevelRequests(c), "A player asks to level up.", "{n} players ask to level up.")}
            <Button size="sm" onClick={() => onGo("party")}>
              {t("Review")}
            </Button>
          </span>
        </Note>
      )}
      {dm && pendingCustomItems(c) > 0 && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center gap-3">
            {tn(pendingCustomItems(c), "{n} item a player wrote in waits for your decision.", "{n} items players wrote in wait for your decision.")}
            <Button size="sm" onClick={() => onGo("party")}>
              {t("Review")}
            </Button>
          </span>
        </Note>
      )}
      {dm && pendingMixes(c, registry) > 0 && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center gap-3">
            {tn(pendingMixes(c, registry), "A player wants to use {n} thing from another rules edition.", "Players want to use {n} things from other rules editions.")}
            <Button size="sm" onClick={() => onGo("party")}>
              {t("Review")}
            </Button>
          </span>
        </Note>
      )}
      {dm && (
        <section className="flex flex-col gap-2">
          <h3 className="font-serif text-xl font-bold">{t("At the table")}</h3>
          <ActivityFeed party={c.party} registry={registry} ledger={c.ledger} start={start} onOpenCharacter={setPeek} />
        </section>
      )}
      <CharacterCard character={c.party.find((p) => p.id === peek) ?? null} registry={registry} ledger={c.ledger} onClose={() => setPeek(null)} />
    </div>
  );
}

function PlayerCharacters({
  campaign: c,
  characters,
  onNewCharacter,
  onOpenCharacter,
  onAssign,
  onUpdateCharacter,
  registry,
}: {
  campaign: Campaign;
  characters: Character[];
  registry: ContentRegistry;
  onNewCharacter: (c: Campaign) => void;
  onOpenCharacter: (id: string) => void;
  onAssign: (id: string, campaignId: string | undefined) => void;
  onUpdateCharacter: (c: Character) => void;
}) {
  const system = findSystem(registry, c.ruleset);
  const mine = characters.filter((x) => x.campaignId === c.id);
  const others = characters.filter((x) => x.ruleset === c.ruleset && x.campaignId !== c.id);
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-[68ch] text-ink-soft">
        {c.link
          ? t("Characters here see only what your GM allowed. Your GM sees them as you build.")
          : t("Characters here see only what your GM allowed. When you're done, export yours and send it to your GM.")}
      </p>
      {mine.length > 0 && (
        <ul className="flex flex-col gap-1">
          {mine.map((ch) => (
            <li key={ch.id} className="flex flex-wrap items-center gap-2">
              <button type="button" className="font-serif text-lg font-bold text-indigo hover:underline" onClick={() => onOpenCharacter(ch.id)}>
                {ch.name}
              </button>
              <span className="text-sm text-ink-soft">{system ? characterLine(ch, system) : totalLevel(ch) ? t("Level {n}", { n: totalLevel(ch) }) : t("Not started")}</span>
              <Button size="sm" onClick={() => onAssign(ch.id, undefined)}>
                {t("Remove from campaign")}
              </Button>
              <ShareStanding campaign={c} character={ch} onUpdateCharacter={onUpdateCharacter} />
              <div className="w-full">
                <CharacterRoles campaign={c} character={ch} onChange={onUpdateCharacter} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => onNewCharacter(c)}>
          <Plus /> {t("New character in this campaign")}
        </Button>
        {others.length > 0 && (
          <SelectBox
            className="w-auto"
            aria-label={t("Add one of your characters")}
            placeholder={t("Add one of your characters…")}
            value=""
            onValueChange={(id) => onAssign(id, c.id)}
            options={others.map((x) => ({ value: x.id, label: x.name }))}
          />
        )}
      </div>
    </div>
  );
}

function Party({
  campaign: c,
  characters,
  packs,
  registry,
  onSave,
  onAssign,
  onNew,
}: {
  /** Without a GM the party is made here. */
  onNew?: () => void;
  campaign: Campaign;
  characters: Character[];
  packs: StoredPack[];
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  /** Puts one of your characters in this campaign (asked to copy or move when it plays in another). */
  onAssign: (characterId: string, campaignId: string | undefined) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const roomy = useMedia("(min-width: 48rem)");
  const member = c.party.find((m) => m.id === open);
  /** A homebrew system shows its own numbers in the party table instead of 5e's. */
  const system = findSystem(registry, c.ruleset);
  const rows = useMemo(
    () =>
      c.party.map((ch) => {
        // Without its class there are no true numbers to show: the character check says which pack is missing.
        if (ch.classes.some((cl) => !registry.get(cl.classRef))) return { ch, sheet: undefined };
        try {
          return { ch, sheet: deriveSheet(ch, registry) };
        } catch {
          return { ch, sheet: undefined };
        }
      }),
    [c.party, registry],
  );
  const own = characters.filter((x) => x.ruleset === c.ruleset && !c.party.some((m) => m.id === x.id));

  async function addFiles(list: FileList) {
    const incoming: Character[] = [];
    for (const f of await readFiles(list)) {
      try {
        incoming.push(
          ...parseCharacterFile(
            f.text,
            packs.map((p) => p.pack.manifest),
          ).characters,
        );
      } catch (e) {
        toast.error(`${f.name}: ${e instanceof ImportError ? t(e.message) : String(e)}`);
      }
    }
    const wrong = incoming.filter((x) => x.ruleset !== c.ruleset);
    const r = mergeParty(
      c,
      incoming.filter((x) => x.ruleset === c.ruleset),
      (ch) => openSections(ch, registry, c),
    );
    for (const k of r.kept) toast.warning(t("{name} changed choices you locked ({what}). Weaver kept your copy of those.", { name: k.name, what: lockedSectionNames(k.sections) }));
    if (r.added || r.updated) onSave(r.campaign);
    const own = characters.filter((x) => x.campaignId === c.id);
    void notify(dealNews(c, r.campaign, own, registry));
    const parts = [
      r.added && tn(r.added, "{n} added", "{n} added"),
      r.updated && tn(r.updated, "{n} updated", "{n} updated"),
      r.skipped && tn(r.skipped, "{n} already up to date", "{n} already up to date"),
      wrong.length && tn(wrong.length, "{n} uses other rules", "{n} use other rules"),
    ].filter(Boolean);
    if (parts.length) toast(parts.join(", "));
  }

  const columns = system
    ? system.tableSummary.map((id) => [...system.stats, ...system.derived, ...system.tracks].find((x) => x.id === id)?.name ?? id)
    : [t("AC"), t("Hit points"), t("Passive Perception"), t("Initiative"), t("Spell save DC")];
  /** A character's numbers, in the order of `columns`. */
  const numbers = (ch: Character, sheet: (typeof rows)[number]["sheet"]): (string | number | undefined)[] => {
    if (system) return tableSummary(ch, system, registry).map((v) => v.value);
    if (!sheet) return columns.map(() => undefined);
    const hp = currentHp(ch, registry);
    const dcs = sheet.spellcasting.sources.map((x) => x.saveDc);
    return [
      sheet.combat.ac,
      `${hp.current}${hp.temp ? `+${hp.temp}` : ""} / ${hp.max}`,
      sheet.combat.passivePerception,
      fmtMod(sheet.combat.initiative),
      dcs.length ? [...new Set(dcs)].join(" / ") : undefined,
    ];
  };
  const who = (ch: Character) => (
    <>
      <button type="button" className="text-left font-serif text-base font-bold text-indigo hover:underline" onClick={() => setOpen(ch.id)}>
        {ch.name}
      </button>
      {ch.nickname.trim() && <span className="ml-1.5 text-sm text-ink-soft italic">“{ch.nickname.trim()}”</span>}
      <span className="block text-xs text-ink-soft">
        {ch.classes
          .map((cl) => {
            const e = registry.get(cl.classRef);
            return `${e ? txName(e) : nameFromRef(cl.classRef)} ${cl.level}`;
          })
          .join(" / ") || (system ? characterLine(ch, system) : t("Not started"))}
        {isFrozen(ch) ? `, ${ch.status === "dead" ? t("dead") : t("retired")}` : ""}, {t("updated {date}", { date: ch.updatedAt.slice(0, 10) })}
      </span>
    </>
  );
  const actions = (ch: Character) => (
    <>
      {(() => {
        const locked = characterLocked(c, ch.id);
        const next = locked ? "unlocked" : "locked";
        return (
          <button
            type="button"
            aria-label={locked ? t("Unlock {name}'s decisions", { name: ch.name }) : t("Lock {name}'s decisions", { name: ch.name })}
            title={locked ? t("Locked: click to let this player change their decisions") : t("Open: click to lock this character's decisions")}
            className={cx("inline-grid size-7 max-md:size-9 place-items-center rounded-md hover:bg-sunken", locked ? "text-indigo" : "text-ink-soft hover:text-ink")}
            onClick={() => onSave(touch({ ...c, lockOverrides: { ...c.lockOverrides, [ch.id]: next } }))}
          >
            {locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
          </button>
        );
      })()}
      {c.link && (
        <button
          type="button"
          aria-label={t("Unlock {name}", { name: ch.name })}
          title={t("Unlock: let the player send this character again from a new device")}
          className="inline-grid size-7 max-md:size-9 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
          onClick={async () => {
            if (
              await ask({
                title: t("Unlock {name}?", { name: ch.name }),
                body: t("Do this when the player has a new device or reset their browser. Their next update is accepted from whichever device sends it first. Your copy stays until then."),
                action: t("Unlock"),
              })
            )
              await releaseCharacter(c, ch.id, onSave);
          }}
        >
          <KeyRound className="size-4" />
        </button>
      )}
      <button
        type="button"
        aria-label={t("Remove {name} from the party", { name: ch.name })}
        title={t("Remove from the party")}
        className="inline-grid size-7 max-md:size-9 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
        onClick={async () => {
          if (await ask({ title: t("Remove {name} from the party?", { name: ch.name }), action: t("Remove"), danger: true })) {
            onSave({ ...c, party: c.party.filter((m) => m.id !== ch.id) });
            // Your own character leaves the campaign too, or it would join the party again when saved.
            if (characters.some((x) => x.id === ch.id && x.campaignId === c.id)) onAssign(ch.id, undefined);
          }
        }}
      >
        <Trash2 className="size-4" />
      </button>
    </>
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-[68ch] text-ink-soft max-md:hidden">
        {c.link
          ? t("Your players' characters in this campaign appear here by themselves. You can still add character files by hand.")
          : t("Add the character files your players send you. Adding a newer file of the same character updates it.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {onNew && (
          <Button onClick={onNew}>
            <Plus /> {t("New character in this campaign")}
          </Button>
        )}
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-ink px-3.5 py-1.5 font-bold text-ground hover:bg-ink/85">
          <UserPlus className="size-4" /> {t("Add character files…")}
          <input
            type="file"
            accept=".json,application/json"
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {own.length > 0 && (
          <SelectBox
            className="w-auto"
            aria-label={t("Add one of your characters")}
            placeholder={t("Add one of your characters…")}
            value=""
            onValueChange={(id) => onAssign(id, c.id)}
            options={own.map((x) => ({ value: x.id, label: x.name }))}
          />
        )}
        {!system && <AskParty campaign={c} own={new Set(characters.map((x) => x.id))} registry={registry} onSave={onSave} />}
      </div>
      <AskResults campaign={c} onSave={onSave} />
      <Disclosure summary={<span className="text-sm font-bold">{t("Add an ally or NPC from the compendium")}</span>}>
        <LookupPanel
          registry={registry}
          kinds={["creature"]}
          actionsFor={(e) => [
            {
              label: t("Add to the world"),
              run: () => {
                onSave(creatureToNpc(c, e as never).campaign);
                toast.success(t("Added {name} to the world of {campaign}.", { name: e.name, campaign: c.name }));
              },
            },
            {
              label: t("Add to the fight"),
              run: () => {
                onSave(addCombatant(c, creatureToCombatant(e as never)));
                toast.success(t("Added {name} to the fight.", { name: e.name }));
              },
            },
          ]}
        />
      </Disclosure>
      {rows.length === 0 ? (
        <p className="text-ink-soft">{t("No one in the party yet.")}</p>
      ) : !roomy ? (
        // Phones: a card per character, every number in sight; the table would scroll sideways.
        <ul className="flex flex-col gap-2">
          {rows.map(({ ch, sheet }) => (
            <li key={ch.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <div>{who(ch)}</div>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(5.25rem,1fr))] gap-2 text-center">
                {numbers(ch, sheet).map((v, i) => (
                  <div key={columns[i]} className="flex flex-col-reverse justify-end rounded-md bg-sunken/60 px-1 py-1.5">
                    <dt className="text-xs text-ink-soft">{columns[i]}</dt>
                    <dd className="font-serif text-lg leading-tight font-bold">{v ?? "–"}</dd>
                  </div>
                ))}
              </dl>
              {!system && !!sheet?.proficiencies.languages.length && (
                <p className="text-xs text-ink-soft">
                  {t("Languages")}: {sheet.proficiencies.languages.map((l) => languageName(registry, l)).join(", ")}
                </p>
              )}
              <div className="flex justify-end gap-2 border-t border-line pt-2">{actions(ch)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-soft">
              <tr>
                <th className="px-3 py-1.5 text-left">{t("Character")}</th>
                {columns.map((label) => (
                  <th key={label} className="px-1.5 py-1.5">
                    {label}
                  </th>
                ))}
                {!system && <th className="px-2 py-1.5 text-left">{t("Languages")}</th>}
                <th className="px-2 py-1.5">
                  <span className="sr-only">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ ch, sheet }) => (
                <tr key={ch.id} className="border-t border-line">
                  <td className="px-3 py-1.5">{who(ch)}</td>
                  {numbers(ch, sheet).map((v, i) => (
                    <td key={columns[i]} className="px-1.5 py-1.5 text-center font-serif text-lg font-bold whitespace-nowrap">
                      {v ?? "–"}
                    </td>
                  ))}
                  {!system && <td className="px-2 py-1.5 text-xs">{sheet?.proficiencies.languages.map((l) => languageName(registry, l)).join(", ")}</td>}
                  {/* Stays in sight when large text makes the table scroll. */}
                  <td className="sticky right-0 bg-surface px-1.5 py-1.5 text-right whitespace-nowrap">{actions(ch)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RuleBreakReview campaign={c} registry={registry} onSave={onSave} />
      <MixReview campaign={c} registry={registry} onSave={onSave} />
      <CustomItemReview campaign={c} onSave={onSave} />
      <LevelReview campaign={c} onSave={onSave} />
      <PartyCheck campaign={c} registry={registry} />
      <PartyRoles campaign={c} onSave={onSave} />
      <CharacterCard character={member ?? null} registry={registry} ledger={c.ledger} onClose={() => setOpen(null)} />
    </div>
  );
}

function Rules({ campaign: c, packs, registry, onSave }: { campaign: Campaign; packs: StoredPack[]; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const dm = c.role === "dm";
  const core = rulesetDef(c.ruleset).corePackId;
  const fitting = packs.filter((p) => packFitsRuleset(p.pack.manifest, c.ruleset) && p.pack.manifest.id !== core).sort((a, b) => a.pack.manifest.name.localeCompare(b.pack.manifest.name));
  const r = c.rules;
  const set = (patch: Partial<Campaign["rules"]>) => onSave({ ...c, rules: { ...r, ...patch } });
  const allPacks = r.allowedPacks.length === 0;
  const installed = new Set(packs.map((p) => p.pack.manifest.id));
  const missing = r.allowedPacks.filter((id) => !installed.has(id));
  const [filter, setFilter] = useState("");
  // Those allowed already stay listed when their pack is off.
  const kinds = startingKinds(c.ruleset, registry);
  const otherKinds = [...new Set([...(kinds?.others ?? []), ...r.startingLanguages])];

  function togglePack(p: StoredPack) {
    const id = p.pack.manifest.id;
    const on = r.allowedPacks.includes(id);
    const allowedPacks = on ? r.allowedPacks.filter((x) => x !== id) : [...r.allowedPacks, id];
    const packNames = { ...r.packNames };
    if (on) delete packNames[id];
    else packNames[id] = p.pack.manifest.name;
    set({ allowedPacks, packNames });
  }

  if (!dm)
    return (
      <div className="flex flex-col gap-3">
        <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-ink-soft">{t("Books")}</dt>
          <dd>{allPacks ? t("Every pack you have") : [core && t("The core rules"), ...r.allowedPacks.map((id) => r.packNames[id] ?? id)].filter(Boolean).join(", ")}</dd>
          {contentRulesText(r.entries, registry).map((x) => (
            <Fragment key={x.rule}>
              <dt className="text-ink-soft">{x.title}</dt>
              <dd>{x.names}</dd>
            </Fragment>
          ))}
          <dt className="text-ink-soft">{t("Starting level")}</dt>
          <dd>{r.startingLevel}</dd>
          <dt className="text-ink-soft">{t("Ability scores")}</dt>
          <dd>{(r.abilityMethods.length ? r.abilityMethods : AbilityMethod.options).map((m) => t(METHOD_NAMES[m])).join(", ")}</dd>
          <dt className="text-ink-soft">{t("Hit points")}</dt>
          <dd>{(r.hpMethods.length ? r.hpMethods : HpMethod.options).map((m) => t(HP_METHOD_NAMES[m])).join(", ")}</dd>
          <dt className="text-ink-soft">{t("Carrying weight")}</dt>
          <dd>{r.encumbrance ? t(ENCUMBRANCE_NAMES[r.encumbrance]) : t("Each player chooses")}</dd>
          {kinds && (
            <>
              <dt className="text-ink-soft">{t("Starting languages")}</dt>
              <dd>{[...new Set([...kinds.own, ...r.startingLanguages])].map(categoryName).join(", ")}</dd>
            </>
          )}
        </dl>
        {missing.length > 0 && (
          <Note tone="warn" title={t("Packs you don't have yet")}>
            {missing.map((id) => r.packNames[id] ?? id).join(", ")}
          </Note>
        )}
        {r.houseRules.trim() && (
          <div>
            <h4 className="font-medium">{t("House rules")}</h4>
            <Written text={r.houseRules} className="max-w-[68ch] font-serif" />
          </div>
        )}
      </div>
    );

  const shown = fitting.filter((p) => !filter || p.pack.manifest.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h4 className="font-medium">{t("Allowed books")}</h4>
        <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">{t("The core rules are always allowed. Players only see content from the books you tick here while building.")}</p>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={allPacks}
            onChange={() =>
              set(
                allPacks
                  ? { allowedPacks: fitting.map((p) => p.pack.manifest.id), packNames: Object.fromEntries(fitting.map((p) => [p.pack.manifest.id, p.pack.manifest.name])) }
                  : { allowedPacks: [], packNames: {} },
              )
            }
          />
          {t("Allow every pack")}
        </label>
        {!allPacks && (
          <>
            {fitting.length > 8 && (
              <input className={cx(inputClass, "max-w-sm")} aria-label={t("Filter books")} placeholder={t("Filter books…")} value={filter} onChange={(e) => setFilter(e.target.value)} />
            )}
            <Paged items={shown} size={20} pageKey={filter}>
              {(shown) => (
                <ul className="grid gap-1 rounded-md border border-line p-2 sm:grid-cols-2">
                  {shown.map((p) => (
                    <li key={p.pack.manifest.id}>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={r.allowedPacks.includes(p.pack.manifest.id)} onChange={() => togglePack(p)} />
                        <span className="truncate">{p.pack.manifest.name}</span>
                        {!p.enabled && <Badge>{t("off")}</Badge>}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          </>
        )}
      </div>
      <ContentRulesEditor rules={r.entries} registry={registry} onChange={(entries) => set({ entries })} />
      <div className="flex flex-wrap gap-6">
        <Field label={t("Starting level")}>
          <input
            type="number"
            min={1}
            max={20}
            className={cx(inputClass, "w-24")}
            value={r.startingLevel}
            onChange={(e) => set({ startingLevel: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })}
          />
        </Field>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">{t("Ability score methods")}</legend>
          {AbilityMethod.options.map((m) => {
            const on = r.abilityMethods.length === 0 || r.abilityMethods.includes(m);
            return (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const current = r.abilityMethods.length ? r.abilityMethods : AbilityMethod.options;
                    const next = on ? current.filter((x) => x !== m) : [...current, m];
                    if (next.length === 0) return; // at least one method
                    set({ abilityMethods: next.length === AbilityMethod.options.length ? [] : next });
                  }}
                />
                {t(METHOD_NAMES[m])}
              </label>
            );
          })}
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">{t("Hit points at later levels")}</legend>
          {HpMethod.options.map((m) => {
            const on = r.hpMethods.length === 0 || r.hpMethods.includes(m);
            return (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const current = r.hpMethods.length ? r.hpMethods : HpMethod.options;
                    const next = on ? current.filter((x) => x !== m) : HpMethod.options.filter((x) => x === m || current.includes(x));
                    if (next.length === 0) return; // at least one method
                    set({ hpMethods: next.length === HpMethod.options.length ? [] : next });
                  }}
                />
                {t(HP_METHOD_NAMES[m])}
              </label>
            );
          })}
        </fieldset>
        {kinds && otherKinds.length > 0 && (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">{t("Starting languages")}</legend>
            {kinds.own.map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked disabled /> {categoryName(k)}
              </label>
            ))}
            {otherKinds.map((k) => {
              const on = r.startingLanguages.includes(k);
              return (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={on} onChange={() => set({ startingLanguages: on ? r.startingLanguages.filter((x) => x !== k) : [...r.startingLanguages, k] })} />
                  {categoryName(k)}
                </label>
              );
            })}
          </fieldset>
        )}
        <Field label={t("Carrying weight")} className="max-w-xs" hint={t("Applies to every character in the campaign.")}>
          <SelectBox
            value={r.encumbrance || "player"}
            onValueChange={(v) => set({ encumbrance: v === "player" ? "" : (v as Character["encumbrance"]) })}
            options={[{ value: "player", label: t("Each player chooses") }, ...(["off", "standard", "variant"] as const).map((value) => ({ value, label: t(ENCUMBRANCE_NAMES[value]) }))]}
          />
        </Field>
      </div>
      <Field label={t("House rules")} hint={t("Anything else players should know: variant rules, how you handle rests…")}>
        <MentionArea rows={5} className={cx(inputClass, "font-serif")} value={r.houseRules} onChange={(e) => set({ houseRules: e.target.value })} />
      </Field>
      <label className="flex max-w-[68ch] items-start gap-3">
        <input type="checkbox" className="mt-1 size-4" checked={c.story.on} onChange={(e) => onSave(withoutGm(c, e.target.checked))} />
        <span>
          <span className="font-medium">{t("Played without a GM")}</span>
          <span className="block text-sm text-ink-soft max-md:hidden">{t("Adds a Story page with an oracle, scenes and villains, and foes that roll their own turns.")}</span>
        </span>
      </label>
      <label className="flex max-w-[68ch] items-start gap-3">
        <input type="checkbox" className="mt-1 size-4" checked={r.lockCharacters} onChange={(e) => set({ lockCharacters: e.target.checked })} />
        <span>
          <span className="font-medium">{t("Lock finished characters")}</span>
          <span className="block text-sm text-ink-soft max-md:hidden">{t("Players can't change what they already chose. A new level opens only its own choices, and play stays free.")}</span>
        </span>
      </label>
      <label className="flex max-w-[68ch] items-start gap-3">
        <input type="checkbox" className="mt-1 size-4" checked={r.approveLevelUps} onChange={(e) => set({ approveLevelUps: e.target.checked })} />
        <span>
          <span className="font-medium">{t("I approve every level-up")}</span>
          <span className="block text-sm text-ink-soft max-md:hidden">{t("Players ask from their sheet, and level up once you say yes.")}</span>
        </span>
      </label>
      <Field label={t("How the table levels up")} className="max-w-xs">
        <SelectBox
          value={r.advancement}
          onValueChange={(v) => set({ advancement: v as "milestone" | "xp" })}
          options={[
            { value: "milestone", label: t("Milestones") },
            { value: "xp", label: t("Experience points") },
          ]}
        />
      </Field>
      <RolesEditor campaign={c} onSave={onSave} />
    </div>
  );
}

function Sessions({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const sessions = [...c.sessions].sort((a, b) => b.date.localeCompare(a.date));
  const update = (s: SessionNote) => onSave({ ...c, sessions: c.sessions.map((x) => (x.id === s.id ? s : x)) });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <LookupButton registry={registry} kinds={LOOKUP_KINDS.table} />
        <Button
          variant="primary"
          onClick={() =>
            onSave({
              ...c,
              sessions: [...c.sessions, { id: crypto.randomUUID(), date: new Date().toISOString().slice(0, 10), title: tn(c.sessions.length + 1, "Session {n}", "Session {n}"), notes: "" }],
            })
          }
        >
          <Plus /> {t("New session")}
        </Button>
      </div>
      {sessions.length === 0 && <p className="text-ink-soft">{t("No sessions yet. Add one to keep notes: what happened, loot, names, what's next.")}</p>}
      <Paged items={sessions} size={10}>
        {(shown) =>
          shown.map((s) => (
            <article key={s.id} className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" aria-label={t("Date")} className={cx(inputClass, "w-auto")} value={s.date} onChange={(e) => update({ ...s, date: e.target.value })} />
                <input aria-label={t("Title")} className={cx(inputClass, "min-w-[12rem] flex-1 font-serif font-bold")} value={s.title} onChange={(e) => update({ ...s, title: e.target.value })} />
                <button
                  type="button"
                  aria-label={t("Delete session")}
                  title={t("Delete session")}
                  className="grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                  onClick={async () => {
                    if (await ask({ title: t("Delete {name}?", { name: s.title || t("this session") }), action: t("Delete session"), danger: true }))
                      onSave({ ...c, sessions: c.sessions.filter((x) => x.id !== s.id) });
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {c.worldCalendar && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-ink-soft">{t("In the world:")}</span>
                  {s.worldDate ? (
                    <>
                      <WorldDateInput cal={c.worldCalendar} value={s.worldDate} onChange={(worldDate) => update({ ...s, worldDate })} />
                      <Button size="sm" variant="quiet" onClick={() => update({ ...s, worldDate: undefined })}>
                        {t("Remove")}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onClick={() => update({ ...s, worldDate: c.worldCalendar!.today })}>
                      <Plus /> {t("Add the date")}
                    </Button>
                  )}
                </div>
              )}
              <MentionArea rows={5} aria-label={t("Notes")} className={cx(inputClass, "font-serif")} value={s.notes} onChange={(e) => update({ ...s, notes: e.target.value })} />
              {c.party.length > 0 && (
                <div>
                  <Button
                    size="sm"
                    onClick={() =>
                      update({
                        ...s,
                        notes: `${s.notes.trim() ? `${s.notes.trimEnd()}\n\n` : ""}## ${t("Party recap")}\n\n${partyRecap(c.party, registry, (e) => describeEvent(e, registry), s.date)}\n`,
                      })
                    }
                  >
                    {t("Add the party's recap")}
                  </Button>
                </div>
              )}
            </article>
          ))
        }
      </Paged>
    </div>
  );
}

const PHONE_HINT = "weaver.gmPhoneHint";

/**
 * On a phone, running a game (the world, maps, the fight, the party table) is cramped: the GM is told once
 * that a computer works better. Dismissed for good. A phone here is a touch screen with a narrow window.
 */
function GmPhoneHint() {
  const [hidden, setHidden] = useState(() => localStorage.getItem(PHONE_HINT) === "dismissed");
  const phone = typeof window !== "undefined" && window.matchMedia("(pointer: coarse) and (max-width: 767px)").matches;
  if (hidden || !phone) return null;
  return (
    <Note
      tone="info"
      onDismiss={() => {
        localStorage.setItem(PHONE_HINT, "dismissed");
        setHidden(true);
      }}
    >
      {t("GM tools work best on a computer.")}
    </Note>
  );
}
