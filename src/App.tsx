import { announceCampaign, askToShow, displayedCampaign, useCampaignChanges, useDisplayAsks } from "./ui/displayLink";
import type { NewerRecord } from "./core/sync";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { installFocusRescue } from "./ui/focusRescue";
import { fitBackgroundPlace } from "./core/languages";
import { copyForCampaign, fitCampaign } from "./core/notebook";
import { isFrozen } from "./core/progress";
import { abilityGenOf, newCharacter, setAbilityGen, type Character } from "./core/character";
import { ContentRegistry, nameFromRef, type PackProblem } from "./core/registry";
import { LeftOutPacks } from "./ui/LeftOutPacks";
import { Pack } from "./core/schema";
import { availableRulesets, DEFAULT_RULESET, defineRulesets, packFitsRuleset, rulesetDef, rulesetShort } from "./core/rulesets";
import { db, type StoredPack } from "./storage/db";
import type { ProviderSettings } from "./agent/types";
import { CharacterScreen } from "./ui/CharacterScreen";
import type { SettingsSection } from "./ui/SettingsView";
import { ImportReview } from "./ui/ImportReview";
import { exportCharacters, fileNameFor, ImportError, packsUsed, parseCharacterFile, type ParsedImport } from "./core/exchange";
import { FilePasswordHost, openShared, saveShared } from "./ui/filePassword";
import { importPackFile } from "./platform/packs";
import { EXTRA_PACKS, EXTRA_PACKS_ID } from "./platform/extraPacks";
import { isPrivatePack } from "./core/importPack";
import "./index.css";
import { t, tn, useLocale } from "@/i18n";
import { setContentTranslations, txName, useContentVersion } from "@/i18n/content";
import { Button, cx, Note, SelectBox } from "./ui/kit";
import { FestiveScene, PageScene } from "./ui/festive/FestiveScene";
import { RulesProvider } from "./ui/rules";
import { FirstPage } from "./ui/FirstPage";
import { Sigil } from "./ui/Sigil";
import { ask, AskHost, choose } from "./ui/confirm";
import { FlagHost, openFlags, useFlags } from "./ui/flags";
import { AssistantPanel, CampaignsView, Compendium, DisplayScreen, HelpView, PacksView, preloadScreens, ScreenLoader, SettingsView, Workshop } from "./ui/screens";
import { isSyncSetUp, namesOf, registerSync, scheduleSync, SyncStatus, useSyncState } from "./ui/sync";
import { UpdateNotice, useUpdateWatcher } from "./ui/updates";
import { RulesetPage } from "./ui/RulesetPage";
import { CharactersPage } from "./ui/CharactersPage";
import { useInstallHint } from "./ui/InstallApp";
import { CampaignConnectionHost } from "./ui/CampaignConnection";
import { registerCampaignSync, scheduleCampaignSync } from "./ui/campaignSync";
import { announceToDm } from "./ui/activity";
import { campaignNews, reminders, topicOf } from "./core/notifications";
import { closeNotifications, forgetNotifications, NotificationBell, notify, startNotifications } from "./ui/notifications";
import type { CampaignTarget } from "./ui/CampaignsView";
import { InviteHost } from "./ui/Invite";
import { waitingHits } from "./core/battle";
import { hitsWatched } from "./ui/world/hitsWatch";
import { TableButton, TableHost, useTableButton } from "./ui/table/TonightsTable";
import { registerTable } from "./ui/table/tonight";
import { newEvents } from "./core/activity";
import { offeredTo } from "./core/contentRules";
import { mixedEntries, mixStatus, openSections } from "./core/mixing";
import { campaignAbilityMethods, campaignAllowsPack, mergeParty, type Campaign, DisplayChoice } from "./core/campaign";
import { baseForMethod } from "./core/abilities";
import type { SyncResult } from "./core/sync";
import { CommandPalette, PAGES, type Page } from "./ui/CommandPalette";
import { SoundButton } from "./ui/sound/SoundSection";
import { ChevronDown, ChevronLeft, Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { useMedia } from "@/hooks/use-media";
import { isTauri } from "@tauri-apps/api/core";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type Tab = Page;

const BACKUP_KEY = "weaver.changesSinceBackup";
const BACKUP_EVERY = 25;

/** The packs that come with Weaver, one per ruleset. Loaded lazily: they're large, so each lives in its own chunk. */
const BUNDLED: Record<string, () => Promise<{ default: unknown }>> = {
  "srd-5-2": () => import("../packs/srd-5-2/pack.json"),
  "srd-5-1": () => import("../packs/srd-5-1/pack.json"),
  "vow-and-thread": () => import("../packs/vow-and-thread/pack.json"),
};

/** The packs on this device, with the bundled ones installed and current. Those are only fetched when they aren't. */
async function installedPacks(): Promise<StoredPack[]> {
  const installed = await db.listPacks();
  let changed = false;
  for (const { folder, id, version } of __BUNDLED_PACKS__) {
    const existing = installed.find((p) => p.pack.manifest.id === id);
    if (existing?.pack.manifest.version === version) continue;
    const pack = Pack.parse((await BUNDLED[folder]()).default);
    await db.savePack({ pack, sha256: "bundled", enabled: existing?.enabled ?? true, source: "bundled", importedAt: new Date().toISOString() });
    changed = true;
  }
  if (await ensureExtraPacks(installed)) changed = true;
  return changed ? db.listPacks() : installed;
}

/** Install packs baked into this build (portable build only), once per build. Says whether it did. */
async function ensureExtraPacks(installed: StoredPack[]): Promise<boolean> {
  if (!EXTRA_PACKS.length) return false;
  const key = "weaver.extraPacks";
  try {
    if (localStorage.getItem(key) === EXTRA_PACKS_ID) return false;
  } catch {
    /* storage blocked: install again */
  }
  for (const { file, data } of EXTRA_PACKS) {
    try {
      const p = await importPackFile(
        Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)),
        file,
      );
      const existing = installed.find((x) => x.pack.manifest.id === p.pack.manifest.id);
      if (existing?.source === "bundled" || existing?.sha256 === p.sha256) continue;
      await db.savePack({ pack: p.pack, sha256: p.sha256, enabled: existing?.enabled ?? true, source: "imported", private: isPrivatePack(p.pack), importedAt: new Date().toISOString() });
    } catch (e) {
      console.error(`Couldn't install bundled pack ${file}`, e);
    }
  }
  try {
    localStorage.setItem(key, EXTRA_PACKS_ID);
  } catch {
    /* ignore */
  }
  return true;
}

const RECENT_KEY = "weaver.recentCharacters";
/** Ids of the characters opened on this device, latest first. */
function readRecent(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
/** The character to open by itself: the one used last on this device, else the one edited last. */
function lastUsed(list: Character[]): string | null {
  const opened = readRecent().find((id) => list.some((c) => c.id === id));
  return opened ?? [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id ?? null;
}

export default function App() {
  // Re-render everything when the language changes (text is translated as it renders).
  const locale = useLocale();
  // Pack content translations for this language, from this device's storage.
  useContentVersion();
  useEffect(() => {
    let live = true;
    db.listTranslations(locale)
      .then((rows) => live && setContentTranslations(rows))
      .catch((e) => console.error("Couldn't load translations", e));
    return () => {
      live = false;
    };
  }, [locale]);
  const [tab, showTab] = useState<Tab>("character");
  /** The first page, opened again from "Weaver" in the top bar; going anywhere leaves it. */
  const [home, setHome] = useState(false);
  /** A new character starts by choosing the rules; kept is where "Back" leads. */
  const [choosing, setChoosing] = useState<{ tab: Tab; home: boolean }>();
  const setTab = useCallback((t: Tab) => {
    setHome(false);
    setChoosing(undefined);
    showTab(t);
  }, []);
  const goHome = () => {
    setTab("character");
    setHome(true);
    setMenuOpen(false);
    setPeopleOpen(false);
  };
  /** Which Settings section opens next (a notice can point at Backup or Updates). */
  const [settingsStart, setSettingsStart] = useState<{ section: SettingsSection; at: number }>();
  useUpdateWatcher();
  const installHint = useInstallHint();
  /** Phones show notifications at the top, where they don't cover the form being filled in. */
  const roomy = useMedia("(min-width: 48rem)");
  /**
   * First start: say where data lives and recommend syncing (website: also ask the browser not to clear
   * it on its own). Never shown while sync is set up.
   */
  const [webNotice, setWebNotice] = useState(() => {
    try {
      return !localStorage.getItem("weaver.webNoticeSeen");
    } catch {
      return false;
    }
  });
  const sync = useSyncState();
  useEffect(() => {
    if (!isTauri()) void navigator.storage?.persist?.().catch(() => false);
  }, []);
  useEffect(() => installFocusRescue(), []);
  const dismissWebNotice = () => {
    setWebNotice(false);
    try {
      localStorage.setItem("weaver.webNoticeSeen", "1");
    } catch {
      /* private mode: show it again next time */
    }
  };
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const campaignsRef = useRef(campaigns);
  campaignsRef.current = campaigns;
  /** Kept on this device but saved by a newer Weaver: named, not opened. */
  const [newer, setNewer] = useState<NewerRecord[]>([]);
  // A window opened as the table's display: it shows one campaign and reloads it when the GM's window saves.
  const [displayId] = useState(displayedCampaign);
  const reloadDisplayed = useCallback(() => void db.listCampaigns().then(setCampaigns), []);
  useCampaignChanges(displayId ?? "", reloadDisplayed);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [assistant, setAssistant] = useState<ProviderSettings | undefined>();
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<ParsedImport | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (menuOpen || searchOpen) closeNotifications();
  }, [menuOpen, searchOpen]);
  /** The list of characters under the arrow in the top bar (computers). */
  const [peopleOpen, setPeopleOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once at startup; the sync callbacks read current state through refs
  useEffect(() => {
    (async () => {
      try {
        const [p, c, s, camps] = await Promise.all([installedPacks(), db.listCharacters(), db.getAssistantSettings(), db.listCampaigns()]);
        // Saved by a newer Weaver (this one is older): kept as they are, not opened, and the person is told.
        void db.listNewer().then((list) => {
          setNewer(list);
          if (list.length) toast.warning(t("Saved by a newer version of Weaver: {list}. Update Weaver to get it; until then it's left as it is.", { list: namesOf(list) }), { duration: 15000 });
        });
        setPacks(p);
        setCharacters(c);
        setCampaigns(camps);
        setSelectedId(lastUsed(c));
        setAssistant(s);
        void registerSync({
          getLocal: async () => {
            const [characters, campaigns, tombstones] = await Promise.all([db.listCharacters(), db.listCampaigns(), db.listTombstones()]);
            return { characters, campaigns, tombstones };
          },
          apply: applySync,
        });
        registerCampaignSync({
          getCampaigns: () => db.listCampaigns(),
          getCharacters: () => db.listCharacters(),
          applyCampaign: async (camp) => {
            // The GM hears about what players just did in Play (characters already in the party only).
            const old = (await db.listCampaigns()).find((x) => x.id === camp.id);
            if (old) {
              const mine = (await db.listCharacters()).filter((x) => x.campaignId === camp.id);
              void notify(campaignNews(old, camp, mine, Date.now(), registryForRef.current(camp.ruleset)));
            }
            if (camp.role === "dm") {
              const news = camp.party.flatMap((m) => {
                const was = old?.party.find((p) => p.id === m.id);
                return was ? [{ name: m.name, events: newEvents(was.log, m.log) }] : [];
              });
              announceToDm(news, registryForRef.current(camp.ruleset), () => setTab("campaigns"));
              // Damage a player sent waits in the fight: said once, unless the GM is looking at it.
              const known = new Set(old ? waitingHits(old).map((w) => w.hit.id) : []);
              const hit = waitingHits(camp)
                .filter((w) => !known.has(w.hit.id))
                .at(-1);
              if (hit && !hitsWatched())
                toast(hit.hit.heals ? t("{name} heals {n}.", { name: hit.by.name, n: hit.hit.amount }) : t("{name} hits for {n}.", { name: hit.by.name, n: hit.hit.amount }), {
                  action: { label: t("Look"), onClick: () => goToCampaigns({ id: camp.id, section: "combat" }) },
                });
              // New entries from another edition waiting for the GM's decision.
              const full = fullRegistryRef.current;
              if (full) {
                const pending = camp.party.flatMap((m) => {
                  const was = old?.party.find((p) => p.id === m.id);
                  const before = new Set(was ? mixedEntries(was, full).map((x) => x.ref) : []);
                  return mixedEntries(m, full)
                    .filter((x) => !before.has(x.ref) && mixStatus(camp.mixes, m.id, x.ref) === "pending")
                    .map((x) => ({ who: m.name, x }));
                });
                void notify(
                  pending.map(({ who, x }) => ({
                    id: `mix:${camp.id}:${who}:${x.ref}`,
                    kind: "mix" as const,
                    at: new Date().toISOString(),
                    campaignId: camp.id,
                    campaign: camp.name,
                    who,
                    what: `${x.name} (${t(rulesetDef(x.ruleset).name)})`,
                  })),
                );
              }
            }
            await db.saveCampaign(camp);
            announceCampaign(camp.id);
            setCampaigns((cs) => (cs.some((x) => x.id === camp.id) ? cs.map((x) => (x.id === camp.id ? camp : x)) : [...cs, camp]));
            scheduleSync();
          },
          openSections: (camp, ch) => openSections(ch, fullRegistryRef.current ?? registryForRef.current(camp.ruleset), camp),
        });
      } catch (e) {
        console.error("Weaver failed to start", e);
        setStartupError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const atTable = useTableButton();
  const [campaignTarget, setCampaignTarget] = useState<CampaignTarget>();
  /** The Workshop opens on making a ruleset. */
  const [startRuleset, setStartRuleset] = useState(false);
  const requests = useRef(0);
  const goToCampaigns = (target: Omit<CampaignTarget, "at">) => {
    requests.current++;
    setCampaignTarget({ ...target, at: requests.current });
    setTab("campaigns");
  };
  useEffect(() => {
    startNotifications((n) => {
      setMenuOpen(false);
      if (n.characterId) {
        setSelectedId(n.characterId);
        setTab("character");
        return;
      }
      const topic = topicOf(n.kind);
      requests.current++;
      setCampaignTarget({
        id: n.campaignId,
        ...(topic === "deals" ? { page: "deals" } : {}),
        section:
          topic === "deals"
            ? "overview"
            : topic === "sessions"
              ? "calendar"
              : n.kind === "handout"
                ? "handouts"
                : n.kind === "downtime" || n.kind === "results"
                  ? "overview"
                  : n.kind === "device"
                    ? "connection"
                    : "party",
        at: requests.current,
      });
      setTab("campaigns");
    });
  }, []);
  // The next session is near: said once a day before and once an hour before.
  useEffect(() => {
    const check = () => void notify(reminders(campaigns));
    check();
    const timer = setInterval(check, 60_000);
    return () => clearInterval(timer);
  }, [campaigns]);

  // Once Weaver is up, the other screens are fetched too: they open at once, also offline.
  useEffect(() => {
    if (!loading) return preloadScreens();
  }, [loading]);

  /** One content registry per ruleset: characters only see packs written for (or compatible with) their ruleset. */
  const rulesets = useMemo(() => {
    // Rulesets people made (variants of others, their own systems) come from the packs that define them.
    defineRulesets(packs.map((p) => p.pack.manifest));
    return availableRulesets(packs.filter((p) => p.enabled).map((p) => p.pack.manifest));
  }, [packs]);
  const { registries, leftOut } = useMemo(() => {
    const out = new Map<string, ContentRegistry>();
    const leftOut: { ruleset: string; problem: PackProblem }[] = [];
    const enabled = packs.filter((p) => p.enabled).map((p) => p.pack);
    for (const r of rulesets) {
      const { registry, problems } = ContentRegistry.load(
        enabled.filter((p) => packFitsRuleset(p.manifest, r.id)),
        enabled.map((p) => p.manifest.id),
      );
      out.set(r.id, registry);
      leftOut.push(...problems.map((problem) => ({ ruleset: r.id, problem })));
    }
    return { registries: out, leftOut };
  }, [packs, rulesets]);
  const registryFor = (ruleset: string) => registries.get(ruleset) ?? ContentRegistry.from([]);
  /** For callbacks made once at startup (sync), which must see the current packs. */
  const registryForRef = useRef(registryFor);
  registryForRef.current = registryFor;
  const fullRegistryRef = useRef<ContentRegistry | undefined>(undefined);
  /** Per campaign: only the packs its GM allowed (plus what those packs build on). */
  const campaignRegistries = useMemo(() => {
    const out = new Map<string, ContentRegistry>();
    for (const camp of campaigns) {
      const core = rulesetDef(camp.ruleset).corePackId ?? "";
      const fit = packs.filter((p) => p.enabled && packFitsRuleset(p.pack.manifest, camp.ruleset));
      const ids = new Set(fit.filter((p) => campaignAllowsPack(camp, p.pack.manifest.id, core)).map((p) => p.pack.manifest.id));
      for (let grew = true; grew; ) {
        grew = false;
        for (const p of fit)
          if (ids.has(p.pack.manifest.id))
            for (const dep of Object.keys(p.pack.manifest.dependencies))
              if (!ids.has(dep)) {
                ids.add(dep);
                grew = true;
              }
      }
      out.set(
        camp.id,
        ContentRegistry.load(
          fit.filter((p) => ids.has(p.pack.manifest.id)).map((p) => p.pack),
          packs.filter((p) => p.enabled).map((p) => p.pack.manifest.id),
        ).registry,
      );
    }
    return out;
  }, [campaigns, packs]);
  /** What a character can use: its campaign's packs when it plays in one, else every enabled pack of its rules. */
  /**
   * Every pack of every edition: resolves entries a character took from another edition, or from a pack
   * turned off since. Turning a pack off only takes it out of the lists.
   */
  const fullRegistry = useMemo(() => {
    const on = new Set(packs.filter((p) => p.enabled).map((p) => p.pack.manifest.id));
    return ContentRegistry.load(packs.map((p) => p.pack)).registry.withListing((id) => on.has(id));
  }, [packs]);
  /** Showing other editions' content in the builder: off by default, and off again for every character opened. */
  const [showOtherEditions, setShowOtherEditions] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: selectedId is the trigger: every character opened starts with it off
  useEffect(() => setShowOtherEditions(false), [selectedId]);
  fullRegistryRef.current = fullRegistry;
  /** The packs lists offer. The core rules stay in, even turned off: characters made with them need them. */
  const ownPacks = (base: ContentRegistry, ruleset: string) => new Set([...base.manifests().map((m) => m.id), rulesetDef(ruleset).corePackId ?? ""]);
  /**
   * What a character can use. Lists offer its edition's packs (its campaign's, when in one), plus every
   * other edition while the player has switched that on; entries it already took from another edition
   * always resolve.
   */
  const characterRegistry = (c: Character, showOther = false) => offeredTo(packRegistry(c, showOther), c, campaignOf(c));
  const packRegistry = (c: Character, showOther: boolean) => {
    const base = (c.campaignId && campaignRegistries.get(c.campaignId)) || registryFor(c.ruleset);
    if (!fullRegistry) return base;
    const own = ownPacks(base, c.ruleset);
    const enabled = new Set(packs.filter((p) => p.enabled).map((p) => p.pack.manifest.id));
    const other = (id: string) => {
      const m = fullRegistry.manifests().find((x) => x.id === id);
      return !!m && enabled.has(id) && !packFitsRuleset(m, c.ruleset);
    };
    const used = packsUsed(c);
    const usesOff = packs.some((p) => !p.enabled && used.has(p.pack.manifest.id));
    if (!showOther && !usesOff && !mixedEntries(c, fullRegistry).length) return base;
    return fullRegistry.withListing((id) => own.has(id) || (showOther && other(id)));
  };
  /** For the GM's views of a campaign: its packs listed, any edition resolving (players may mix). */
  const campaignViewRegistry = (camp: Campaign) => {
    const base = campaignRegistries.get(camp.id) ?? registryFor(camp.ruleset);
    if (!fullRegistry) return base;
    const own = ownPacks(base, camp.ruleset);
    return fullRegistry.withListing((id) => own.has(id));
  };
  const campaignOf = (c: Character | null) => (c?.campaignId ? campaigns.find((x) => x.id === c.campaignId) : undefined);
  const [compendiumRuleset, setCompendiumRuleset] = useState(DEFAULT_RULESET);

  /** The page with every character, instead of the one that's open. */
  const [listing, setListing] = useState(false);
  const selected = characters.find((c) => c.id === selectedId) ?? null;

  // Most recently opened first; characters never opened here fall back to their last edit.
  const [recent, setRecent] = useState<string[]>(readRecent);
  const [showAllCharacters, setShowAllCharacters] = useState(false);
  useEffect(() => {
    if (!selectedId) return;
    setRecent((r) => {
      if (r[0] === selectedId) return r;
      const next = [selectedId, ...r.filter((id) => id !== selectedId)].slice(0, 50);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* storage blocked: the order just won't survive a reload */
      }
      return next;
    });
  }, [selectedId]);
  const byRecent = useMemo(() => {
    const rank = (c: Character) => {
      const i = recent.indexOf(c.id);
      return i === -1 ? Infinity : i;
    };
    return [...characters].sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt));
  }, [characters, recent]);
  const railCharacters = showAllCharacters ? byRecent : byRecent.slice(0, 1);

  async function saveCharacter(next: Character) {
    // Joining, leaving or switching a campaign reshapes the notebook (its campaign pages; core/notebook.ts).
    const c = fitCampaign(next, campaigns.find((x) => x.id === next.campaignId)?.name);
    // State first, then disk: a controlled input that waits on the write snaps back to its old value
    // in between, which drops fast keystrokes and cancels dead-key accents (~ + a = ã).
    setCharacters((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c]));
    await db.saveCharacter(c);
    // A character this device runs in its own campaign: the GM's party copy follows it here (and it joins the
    // party when it's put in the campaign), without waiting for a sync.
    // As it is by now, not as it was before the write: a fight may have moved on in the same tap.
    const own = campaignsRef.current.find((x) => x.id === c.campaignId && x.role === "dm");
    if (own) {
      const merged = mergeParty(own, [c], (ch) => openSections(ch, fullRegistryRef.current ?? registryForRef.current(own.ruleset), own)).campaign;
      if (merged !== own) {
        setCampaigns((cs) => cs.map((x) => (x.id === merged.id ? merged : x)));
        await db.saveCampaign(merged);
      }
    }
    remindBackup();
    scheduleSync();
    scheduleCampaignSync();
  }

  // The table reads and saves like the rest of the app, with this moment's functions.
  useEffect(() => {
    registerTable({
      getCampaigns: () => db.listCampaigns(),
      getCharacters: () => db.listCharacters(),
      saveCampaign,
      saveCharacter,
      registryFor,
      onSeated: (id) => goToCampaigns({ id }),
      onHero: (c) => openCharacter(c.id),
    });
  });

  // The place where a character spent its background follows the campaign's world, whoever changed it and however it
  // arrived: a language the GM gives the place becomes one the character speaks.
  // biome-ignore lint/correctness/useExhaustiveDependencies: saveCharacter is new each time; what it saves already fits
  useEffect(() => {
    for (const c of characters) {
      const campaign = isFrozen(c) ? undefined : campaigns.find((x) => x.id === c.campaignId);
      const fitted = campaign ? fitBackgroundPlace(c, campaign.lore.entries) : c;
      if (fitted !== c) void saveCharacter(fitted);
    }
  }, [characters, campaigns]);

  async function saveCampaign(c: Campaign) {
    // State first, then disk (see saveCharacter).
    setCampaigns((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c]));
    await db.saveCampaign(c);
    announceCampaign(c.id);
    scheduleSync();
    scheduleCampaignSync();
  }

  // A display asks to show something else. With Weaver open twice, only the window with the latest campaign answers.
  const campaignsNow = useRef(campaigns);
  campaignsNow.current = campaigns;
  useDisplayAsks(async (id, display) => {
    if (displayId) return;
    const saved = (await db.listCampaigns()).find((x) => x.id === id);
    const mine = campaignsNow.current.find((x) => x.id === id);
    if (mine && mine.role === "dm" && (!saved || mine.updatedAt >= saved.updatedAt)) await saveCampaign({ ...mine, display, updatedAt: new Date().toISOString() });
  });
  const showOnDisplay = async (id: string, display: DisplayChoice) => {
    askToShow(id, display);
    await new Promise((done) => setTimeout(done, 800));
    const saved = (await db.listCampaigns()).find((x) => x.id === id);
    if (!saved || JSON.stringify(DisplayChoice.parse(saved.display)) === JSON.stringify(DisplayChoice.parse(display))) return;
    // Nobody answered: the GM's window is closed, so this one saves it.
    await db.saveCampaign({ ...saved, display, updatedAt: new Date().toISOString() });
    reloadDisplayed();
  };

  async function deleteCampaign(id: string) {
    await db.deleteCampaign(id);
    void forgetNotifications(id);
    setCampaigns((cs) => cs.filter((c) => c.id !== id));
    scheduleSync();
  }

  /** A Build step for the character screen to open (the portrait notice's button), once. */
  const [openStep, setOpenStep] = useState<{ characterId: string; step: "appearance" }>();
  const clearOpenStep = useCallback(() => setOpenStep(undefined), []);

  /**
   * Once per character, joining a campaign with no portrait suggests adding one: the GM sees it in the party
   * and on the map.
   */
  function suggestPortrait(c: Character) {
    if (c.appearance.portrait) return;
    const key = `weaver.portraitSuggested.${c.id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    toast(t("Add a portrait for {name}?", { name: c.name }), {
      duration: 10000,
      closeButton: true,
      action: {
        label: t("Add"),
        onClick: () => {
          setSelectedId(c.id);
          setTab("character");
          setOpenStep({ characterId: c.id, step: "appearance" });
        },
      },
    });
  }

  /**
   * Puts a character in a campaign (or none). One already in another campaign is asked about: a copy for the
   * new campaign is a separate character (core/notebook.ts `copyForCampaign`); moving takes it out of the old
   * one, whose pages go to Previous campaigns.
   */
  async function assignCharacter(id: string, campaignId: string | undefined) {
    const c = (await db.listCharacters()).find((x) => x.id === id);
    if (!c || c.campaignId === campaignId) return;
    if (c.campaignId && campaignId) {
      const from = campaigns.find((x) => x.id === c.campaignId)?.name ?? t("another campaign");
      const to = campaigns.find((x) => x.id === campaignId)?.name ?? t("this campaign");
      const answer = await choose({
        title: t("{name} already plays in {from}", { name: c.name, from }),
        body: t(
          "A copy is a separate character for {to}: the same build and story, with its own play and notebook from now on. Moving takes {name} out of {from}; the pages from there go to Previous campaigns.",
          { name: c.name, from, to },
        ),
        action: t("Make a copy"),
        alternative: t("Move"),
      });
      if (!answer) return;
      if (answer === "action") {
        const copy = copyForCampaign(c, campaignId);
        await saveCharacter(copy);
        setSelectedId(copy.id);
        setTab("character");
        toast(t("{name} for {to} is a separate character now.", { name: c.name, to }));
        suggestPortrait(copy);
        return;
      }
    }
    await saveCharacter({ ...c, campaignId, updatedAt: new Date().toISOString() });
    if (campaignId) suggestPortrait(c);
  }

  /** Apply what a sync brought: save newer records, remove ones deleted elsewhere, then reload. */
  async function applySync(r: SyncResult) {
    for (const c of r.save.characters) await db.saveCharacter(c);
    for (const c of r.save.campaigns) await db.saveCampaign(c);
    for (const id of r.remove.characters) await db.deleteCharacter(id);
    for (const id of r.remove.campaigns) await db.deleteCampaign(id);
    await db.saveTombstones(r.tombstones);
    if (r.received || r.remove.characters.length || r.remove.campaigns.length) {
      const [cs, camps] = await Promise.all([db.listCharacters(), db.listCampaigns()]);
      setCharacters(cs);
      setCampaigns(camps);
      setSelectedId((id) => (id && cs.some((c) => c.id === id) ? id : lastUsed(cs)));
    }
  }

  /** Characters live only in this browser/app: every BACKUP_EVERY saved changes, suggest a backup file. */
  function remindBackup() {
    let n = 0;
    try {
      n = Number(localStorage.getItem(BACKUP_KEY) ?? 0) + 1;
      localStorage.setItem(BACKUP_KEY, String(n));
    } catch {
      return;
    }
    if (n % BACKUP_EVERY !== 0) return;
    toast(t("Back up your characters?"), {
      id: "backup",
      duration: 8000,
      closeButton: true,
      action: { label: t("Save backup"), onClick: () => void exportFile(latest.current) },
    });
  }
  const latest = useRef<Character[]>([]);
  latest.current = characters;

  /** Asks for the rules first; a campaign's characters use the campaign's, and nothing is asked when there's only one. */
  function startCharacter() {
    if (rulesets.length < 2) return void createCharacter(rulesets[0]?.id ?? DEFAULT_RULESET);
    if (!choosing) {
      setTab("character");
      setChoosing({ tab, home });
    }
    setMenuOpen(false);
    setPeopleOpen(false);
  }

  async function createCharacter(ruleset: string, campaign?: Campaign) {
    let c: Character = { ...newCharacter(t("New hero"), ruleset), ...(campaign && { campaignId: campaign.id }) };
    // Start with an ability score method the campaign allows.
    const methods = campaignAbilityMethods(campaign);
    const gen = abilityGenOf(c);
    if (!methods.includes(gen.method)) c = setAbilityGen(c, { ...gen, method: methods[0], base: baseForMethod(methods[0], gen.base) });
    await saveCharacter(c);
    setSelectedId(c.id);
    setPeopleOpen(false);
    setListing(false);
    setTab("character");
  }

  async function deleteCharacter(id: string) {
    const name = characters.find((c) => c.id === id)?.name ?? t("this character");
    if (
      !(await ask({
        title: t("Delete {name}?", { name }),
        body: t("Their sheet, choices and notes are removed from this device. This can't be undone. Export a file first if you want a copy."),
        action: t("Delete character"),
        danger: true,
      }))
    )
      return;
    await db.deleteCharacter(id);
    setCharacters((cs) => cs.filter((c) => c.id !== id));
    // A character in a campaign this device runs: its party copy goes too, or it stays behind as a leftover.
    const own = campaigns.find((x) => x.role === "dm" && x.party.some((p) => p.id === id) && characters.some((c) => c.id === id && c.campaignId === x.id));
    if (own) {
      const { [id]: _, ...keys } = own.keys;
      const next = { ...own, party: own.party.filter((p) => p.id !== id), keys, updatedAt: new Date().toISOString() };
      setCampaigns((cs) => cs.map((x) => (x.id === next.id ? next : x)));
      await db.saveCampaign(next);
    }
    scheduleSync();
    scheduleCampaignSync();
    setSelectedId(null);
  }

  async function exportFile(list: Character[]) {
    if (list.length === 0) return;
    const file = exportCharacters(
      list,
      packs.map((p) => ({ manifest: p.pack.manifest, private: p.private })),
    );
    try {
      if (await saveShared(fileNameFor(list), JSON.stringify(file, null, 2), "weaver-characters")) {
        toast.success(list.length === 1 ? t("Exported {name}.", { name: list[0].name }) : tn(list.length, "Exported {n} character.", "Exported {n} characters."));
        try {
          if (list.length === characters.length) localStorage.setItem(BACKUP_KEY, "0");
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      toast.error(t("Export failed: {error}", { error: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function onImportFile(chosen: File) {
    try {
      const file = await openShared(chosen);
      if (!file) return;
      setMenuOpen(false);
      setPeopleOpen(false);
      if (file.size > 20 * 1024 * 1024) throw new ImportError(t("This file is too large to be a character file."));
      setPendingImport(
        parseCharacterFile(
          await file.text(),
          packs.map((p) => p.pack.manifest),
        ),
      );
    } catch (e) {
      toast.error(e instanceof ImportError ? e.message : t("Import failed: {error}", { error: String(e) }));
    }
  }

  async function confirmImport(list: Character[]) {
    for (const c of list) await saveCharacter(c);
    setPendingImport(null);
    setSelectedId(list[0].id);
    setTab("character");
    toast.success(list.length === 1 ? t("Imported {name}.", { name: list[0].name }) : tn(list.length, "Imported {n} character.", "Imported {n} characters."));
  }

  async function updatePacks(next: StoredPack[]) {
    setPacks(next);
  }

  /** Saves one of the player's own (authored) packs, as the Workshop does: used when an entry is saved to a pack from elsewhere. */
  async function addPack(stored: StoredPack) {
    await db.savePack(stored);
    setPacks((all) => [...all.filter((p) => p.pack.manifest.id !== stored.pack.manifest.id), stored]);
  }

  async function saveAuthoredPack(pack: Pack) {
    const existing = packs.find((p) => p.pack.manifest.id === pack.manifest.id);
    const stored: StoredPack = { pack, sha256: "authored", enabled: existing?.enabled ?? true, source: "authored", importedAt: new Date().toISOString() };
    await db.savePack(stored);
    setPacks([...packs.filter((p) => p.pack.manifest.id !== pack.manifest.id), stored]);
  }

  // Ctrl+K / Cmd+K opens search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const characterLabel = (c: Character) => {
    const lvl = c.classes.reduce((n, cl) => n + cl.level, 0);
    const reg = fullRegistry ?? registryFor(c.ruleset);
    const cls = c.classes
      .map((cl) => {
        const e = reg.get(cl.classRef);
        return e ? txName(e) : nameFromRef(cl.classRef);
      })
      .join(" / ");
    // The campaign it plays in tells apart copies of one character made for different campaigns.
    const where = campaigns.find((x) => x.id === c.campaignId)?.name ?? rulesetShort(c.ruleset);
    return `${lvl ? (cls ? t("Level {n} {classes}", { n: lvl, classes: cls }) : t("Level {n}", { n: lvl })) : t("Not started")}, ${where}`;
  };
  const goTo = (t: Tab) => {
    // "Characters" goes back to the one that's open; from there, to all of them.
    setListing(t === "character" && tab === "character" && !home && !choosing);
    setCampaignTarget(undefined);
    setStartRuleset(false);
    setTab(t);
    setMenuOpen(false);
    setPeopleOpen(false);
  };
  const openCharacter = (id: string) => {
    setSelectedId(id);
    goTo("character");
    setListing(false);
  };

  if (loading)
    return (
      <div className="grid h-screen place-items-center">
        <div className="flex flex-col items-center gap-3 text-ink-soft">
          <Loader2 className="size-6 animate-spin text-indigo" />
          <p className="font-serif text-xl">{t("Loading your characters and packs…")}</p>
        </div>
      </div>
    );
  if (displayId && !startupError) {
    const shown = campaigns.find((x) => x.id === displayId);
    if (shown)
      return (
        <ScreenLoader>
          <DisplayScreen
            campaign={shown}
            registry={campaignViewRegistry(shown)}
            onShow={shown.role === "dm" ? (display) => void showOnDisplay(shown.id, display) : undefined}
            onClose={() => window.close()}
          />
        </ScreenLoader>
      );
  }
  if (startupError)
    return (
      <div className="mx-auto max-w-xl p-8">
        <Note tone="error" title={t("Weaver could not start")}>
          <p>{startupError}</p>
          <p className="mt-2 text-sm">{t("Reload the window. If this keeps happening, your browser storage may be full or blocked.")}</p>
        </Note>
      </div>
    );

  const openUpdates = () => {
    setSettingsStart({ section: "updates", at: Date.now() });
    goTo("settings");
  };
  /** Your characters, and everything that makes, brings in or saves them: in the phone's menu, and behind the arrow beside "Characters" on computers. */
  const people = (
    <div className="flex flex-col gap-2">
      {characters.length === 0 ? (
        <p className="text-rail-soft">{t("None yet. Create one below.")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {railCharacters.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-current={c.id === selectedId && tab === "character" ? "true" : undefined}
                onClick={() => openCharacter(c.id)}
                className="flex w-full items-center gap-3 rounded-md py-1.5 text-left underline-offset-4 hover:underline aria-[current=true]:underline"
              >
                <Sigil character={c} registry={fullRegistry ?? registryFor(c.ruleset)} />
                <span className="min-w-0">
                  <span className="block truncate font-serif text-lg leading-tight font-bold">{c.name}</span>
                  <span className="block truncate text-xs text-rail-soft">{characterLabel(c)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {characters.length > 1 && (
        <button
          type="button"
          aria-expanded={showAllCharacters}
          onClick={() => setShowAllCharacters((v) => !v)}
          className="flex items-center gap-1.5 rounded-md py-1 text-left text-sm text-rail-soft hover:text-rail-ink"
        >
          <ChevronDown aria-hidden className={cx("size-4 transition-transform", showAllCharacters && "rotate-180")} />
          {showAllCharacters ? t("Show less") : tn(characters.length - 1, "Show {n} more character", "Show {n} more characters")}
        </button>
      )}
      <div className="mt-3 flex flex-col gap-2">
        <Button size="lg" className="bg-rail-ink text-rail hover:bg-rail-soft" onClick={startCharacter}>
          {t("New character")}
        </Button>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-5">
        <label className="cursor-pointer py-1 text-rail-soft underline-offset-4 focus-within:underline hover:text-rail-ink hover:underline">
          {t("Import file")}
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onImportFile(f);
            }}
          />
        </label>
        <button
          type="button"
          disabled={characters.length === 0}
          onClick={() => exportFile(characters)}
          title={t("Save every character to one backup file")}
          className="py-1 text-rail-soft underline-offset-4 hover:text-rail-ink hover:underline disabled:opacity-50"
        >
          {t("Export all")}
        </button>
        <FlagsButton />
      </div>
    </div>
  );
  /** Nothing made yet, or asked for: the first page, which is only a title, a creature and where to start. */
  const first = tab === "character" && !choosing && (home || !selected);
  const list = listing && !!selected && !first && !choosing;
  /** The name in the top bar, which goes to the first page (there, the title is sewn). */
  const weaver = first ? (
    t("Weaver")
  ) : (
    <button type="button" title={t("Go to the first page")} onClick={goHome} aria-label={t("Weaver")} className="underline-offset-4 hover:underline">
      {/* Between a phone and a computer, the pages' names need the room. */}
      <span className="md:max-lg:hidden">{t("Weaver")}</span>
      <span className="hidden md:max-lg:inline">W</span>
    </button>
  );

  const showAssistant = tab === "character" && !!selected && !first && !list && !choosing && assistantOpen;
  return (
    <TooltipProvider key={locale} delayDuration={300}>
      <div className="print-flat relative min-h-screen max-md:overflow-x-clip md:grid md:h-screen md:grid-rows-[auto_minmax(0,1fr)] md:overflow-hidden">
        {/* Festival days: a scene and its gusts, both behind everything else on the page. */}
        <PageScene className="inset-x-0 top-14 bottom-0 -z-10" />
        <FestiveScene on="gust" className="fixed inset-x-0 top-13 -z-10 h-lvh md:top-14 md:bottom-0 md:h-auto" />
        {/* Small screens: a top bar, with everything else in a menu. */}
        <header className="no-print sticky top-0 z-30 flex h-13 items-center gap-1 bg-ground pr-2 pl-4 md:hidden">
          <h1 className={cx("font-serif text-2xl font-bold", first && "sr-only")}>{weaver}</h1>
          {/* The first page has its title sewn, so its bar has room for the two pages people look at first. */}
          {first ? (
            <span className="flex min-w-0 flex-1 gap-3.5 font-medium max-[22rem]:[&>button+button]:hidden max-[23rem]:text-[0.95rem]">
              {PAGES.filter(([id]) => id === "campaigns" || id === "compendium").map(([id, label]) => (
                <button key={id} type="button" className="h-10 truncate" onClick={() => goTo(id)}>
                  {t(label)}
                </button>
              ))}
            </span>
          ) : tab === "character" && !list && !choosing ? (
            <h2 className="ml-2 min-w-0 flex-1">
              <button type="button" aria-label={t("All characters")} onClick={() => setListing(true)} className="flex h-10 max-w-full items-center gap-0.5 text-ink-soft">
                <ChevronLeft aria-hidden className="size-4 shrink-0" /> <span className={cx("truncate", atTable && "max-[26rem]:sr-only")}>{t("Characters")}</span>
              </button>
            </h2>
          ) : (
            <h2 className={cx("ml-2 min-w-0 flex-1 truncate text-ink-soft", atTable && "max-[26rem]:text-transparent")}>{t(PAGES.find(([id]) => id === tab)?.[1] ?? "")}</h2>
          )}
          {!roomy && <SoundButton covered={menuOpen || searchOpen} />}
          {!roomy && <TableButton />}
          {!roomy && <NotificationBell />}
          <button type="button" aria-label={t("Search")} onClick={() => setSearchOpen(true)} className="grid size-10 shrink-0 place-items-center">
            <Search className="size-5" />
          </button>
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <button type="button" aria-label={t("Open menu")} className="h-10 shrink-0 px-2 font-bold">
                {t("Menu")}
              </button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="weave gap-0 overflow-y-auto border-0 bg-rail p-0 text-rail-ink data-[side=right]:w-full data-[side=right]:sm:max-w-md [&>button]:top-2.5 [&>button]:right-3 [&>button]:text-rail-ink [&>button]:hover:bg-rail-raised [&>button]:hover:text-rail-ink [&>button_svg]:size-6"
            >
              <SheetTitle className="sr-only">{t("Menu")}</SheetTitle>
              <SheetDescription className="sr-only">{t("Pages and characters")}</SheetDescription>
              {/* The scene is as tall as what's in the menu and scrolls with it, its land in the room below the last button. */}
              <div className="relative isolate shrink-0 grow px-6 pt-5 pb-8 in-data-[festival]:pb-28">
                <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
                <nav aria-label={t("Main")} className="flex flex-col items-start">
                  {PAGES.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-current={tab === id ? "page" : undefined}
                      onClick={() => goTo(id)}
                      className={cx("py-1 text-left font-serif text-[1.7rem] leading-tight font-bold", tab === id && "underline decoration-2 underline-offset-6")}
                    >
                      {t(label)}
                    </button>
                  ))}
                </nav>
                <h2 className="mt-6 mb-2 font-bold">{t("Your characters")}</h2>
                {people}
                <div className="mt-4 flex flex-col items-start gap-2 empty:hidden">
                  <SyncStatus />
                  <UpdateNotice onOpenSettings={openUpdates} />
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </header>

        {/* Computers: one line of words along the top. */}
        <header className="no-print hidden h-14 min-w-0 items-center gap-x-5 pr-4 pl-6 md:flex lg:gap-x-6">
          <h1 className={cx("shrink-0 font-serif text-[1.65rem] leading-none font-bold", first && "sr-only")}>{weaver}</h1>
          <nav aria-label={t("Main")} className="flex min-w-0 items-center gap-x-4 overflow-x-auto py-1 [scrollbar-width:none] lg:gap-x-6">
            {PAGES.map(([id, label]) => (
              <span key={id} className="flex shrink-0 items-center">
                <button
                  type="button"
                  aria-current={tab === id ? "page" : undefined}
                  onClick={() => goTo(id)}
                  className={cx("rounded-md text-[1.05rem] whitespace-nowrap", tab === id && !first ? "font-bold" : "text-ink-soft hover:text-ink", first && "font-medium text-ink hover:underline")}
                >
                  {t(label)}
                </button>
                {id === "character" && (
                  <Popover open={peopleOpen} onOpenChange={setPeopleOpen}>
                    <PopoverTrigger asChild>
                      <button type="button" aria-label={t("Your characters")} title={t("Your characters")} className="grid size-7 place-items-center rounded-md text-ink-soft hover:text-ink">
                        <ChevronDown aria-hidden className={cx("size-4 transition-transform", peopleOpen && "rotate-180")} />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      sideOffset={10}
                      aria-label={t("Your characters")}
                      className="max-h-[calc(100dvh-5rem)] w-80 overflow-y-auto border-0 bg-rail p-6 text-rail-ink ring-0"
                    >
                      {people}
                    </PopoverContent>
                  </Popover>
                )}
              </span>
            ))}
          </nav>
          <span className="ml-auto flex shrink-0 items-center gap-x-3">
            {tab === "character" && !first && !list && !choosing && (
              <Button variant="primary" className="max-xl:hidden" onClick={startCharacter}>
                {t("New character")}
              </Button>
            )}
            {roomy && <SyncStatus />}
            {roomy && <UpdateNotice onOpenSettings={openUpdates} />}
            <button type="button" onClick={() => setSearchOpen(true)} title={t("Search rules and more")} className="flex h-9 items-center gap-2 rounded-md px-1.5 text-ink-soft hover:text-ink">
              <Search aria-hidden className="size-[1.1rem]" />
              <span className="sr-only">{t("Search rules and more")}</span>
              <span className="text-sm max-lg:hidden pointer-coarse:hidden">{navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl"} K</span>
            </button>
            {roomy && <SoundButton covered={searchOpen} className="text-ink-soft" />}
            {roomy && <TableButton className="text-ink-soft" />}
            {roomy && <NotificationBell className="text-ink-soft" />}
          </span>
        </header>

        <main className="print-flat relative min-w-0 md:overflow-y-auto">
          <RulesProvider registry={tab !== "compendium" && selected ? characterRegistry(selected) : registryFor(tab === "compendium" ? compendiumRuleset : DEFAULT_RULESET)}>
            {/* Bottom room so the floating Undo and dice buttons never sit over the last thing on the page. */}
            <div
              className={cx(
                "mx-auto flex w-full flex-col gap-4 print:max-w-none print:p-0",
                // A character's panel, a campaign's and the first page run to the window's edges; what stands above them (notices) keeps its margins.
                tab === "character" || tab === "campaigns" ? "*:data-notice:mx-4 *:data-notice:mt-4 md:*:data-notice:mx-6" : "max-w-[100rem] px-4 pt-4 md:px-6",
                // Every page fills the window; its own content areas scroll inside, the page itself does not.
                tab === "character" || tab === "campaigns" ? "md:h-full" : "pb-4 md:h-full md:pt-6 md:pb-5",
              )}
            >
              {/* One notice at a time: installing comes first, because an iPhone keeps the installed app's data apart. */}
              {installHint && !first && !choosing && <div data-notice>{installHint}</div>}
              {!installHint && webNotice && !first && !choosing && sync.loaded && !isSyncSetUp(sync) && (
                <Note tone="info" slim data-notice className="no-print" title={isTauri() ? t("Your data stays on this computer") : t("Your data stays in this browser")} onDismiss={dismissWebNotice}>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 max-md:contents">
                    <p className="min-w-60 flex-1 text-sm max-md:hidden">
                      {isTauri()
                        ? t("Weaver has no server: characters and campaigns are saved only here. Set up sync to have them on all your devices.")
                        : t("Weaver has no server: characters and campaigns are saved only here, and clearing your browsing data deletes them. Set up sync to keep them safe and on all your devices.")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        className="max-md:h-8 max-md:px-2.5"
                        onClick={() => {
                          dismissWebNotice();
                          setSettingsStart({ section: "sync", at: Date.now() });
                          setTab("settings");
                        }}
                      >
                        <RefreshCw className="max-md:hidden" /> <span className="max-md:hidden">{t("Set up sync")}</span>
                        <span className="md:hidden">{t("Sync")}</span>
                      </Button>
                      <Button
                        size="sm"
                        className="max-md:hidden"
                        onClick={() => {
                          dismissWebNotice();
                          setSettingsStart({ section: "backup", at: Date.now() });
                          setTab("settings");
                        }}
                      >
                        {t("Save a backup instead")}
                      </Button>
                    </div>
                  </div>
                </Note>
              )}
              {pendingImport && (
                <div data-notice>
                  <ImportReview parsed={pendingImport} existingIds={new Set(characters.map((c) => c.id))} onConfirm={confirmImport} onCancel={() => setPendingImport(null)} />
                </div>
              )}
              {leftOut.length > 0 && (
                <div data-notice>
                  <LeftOutPacks leftOut={leftOut} packs={packs} />
                </div>
              )}
              {tab === "character" &&
                (choosing ? (
                  <RulesetPage
                    rulesets={rulesets}
                    used={byRecent.map((c) => c.ruleset)}
                    onPick={(id) => void createCharacter(id)}
                    onBack={() => {
                      setTab(choosing.tab);
                      setHome(choosing.home);
                    }}
                  />
                ) : list ? (
                  <CharactersPage
                    characters={byRecent}
                    registryOf={(c) => fullRegistry ?? registryFor(c.ruleset)}
                    lineOf={characterLabel}
                    onOpen={openCharacter}
                    onNew={startCharacter}
                    onImport={onImportFile}
                    onExportAll={() => exportFile(characters)}
                  />
                ) : selected && !first ? (
                  <CharacterScreen
                    key={selected.id}
                    character={selected}
                    registry={characterRegistry(selected, showOtherEditions)}
                    showOtherEditions={showOtherEditions}
                    onShowOtherEditions={setShowOtherEditions}
                    otherEditions={rulesets.filter((r) => r.id !== selected.ruleset).map((r) => t(r.name))}
                    onChange={saveCharacter}
                    onDelete={() => deleteCharacter(selected.id)}
                    onExport={() => exportFile([selected])}
                    onAll={() => setListing(true)}
                    assistantOpen={assistantOpen}
                    onToggleAssistant={() => setAssistantOpen((o) => !o)}
                    campaign={campaignOf(selected)}
                    onStory={campaignOf(selected)?.story.on ? () => goToCampaigns({ id: selected.campaignId, section: "story" }) : undefined}
                    campaigns={campaigns.filter((x) => x.ruleset === selected.ruleset)}
                    onCampaign={(campaignId) => void assignCharacter(selected.id, campaignId)}
                    openStep={openStep?.characterId === selected.id ? openStep.step : undefined}
                    onOpenedStep={clearOpenStep}
                  />
                ) : (
                  <FirstPage
                    onNew={startCharacter}
                    others={[
                      ...(selected ? [[t("Back to {name}", { name: selected.name }), () => openCharacter(selected.id)] as [string, () => void]] : []),
                      [t("I'm running a game"), () => goToCampaigns({ create: true })],
                      [t("I'm joining a game"), () => goToCampaigns({ join: true })],
                    ]}
                    onLook={(place) => {
                      if (place !== "ruleset") return goToCampaigns({ sample: true, ...place });
                      setStartRuleset(true);
                      setTab("workshop");
                    }}
                  >
                    {installHint}
                  </FirstPage>
                ))}
              {tab === "compendium" && (
                <ScreenLoader>
                  <Compendium
                    key={compendiumRuleset}
                    registry={registryFor(compendiumRuleset)}
                    ruleset={compendiumRuleset}
                    packs={packs}
                    campaigns={campaigns.filter((x) => x.role === "dm" && x.ruleset === compendiumRuleset)}
                    onSaveCampaign={saveCampaign}
                    onSavePack={saveAuthoredPack}
                    rulesetPicker={
                      rulesets.length > 1 && (
                        <SelectBox
                          aria-label={t("Rules edition")}
                          className="w-auto"
                          value={compendiumRuleset}
                          onValueChange={setCompendiumRuleset}
                          options={rulesets.map((r) => ({ value: r.id, label: t(r.name) }))}
                        />
                      )
                    }
                  />
                </ScreenLoader>
              )}
              <ScreenLoader key={tab}>
                {tab === "packs" && <PacksView packs={packs} onChange={updatePacks} onPlay={(adventure) => goToCampaigns({ create: true, adventure })} />}
                {tab === "workshop" && <Workshop packs={packs} onChange={updatePacks} assistant={assistant} startRuleset={startRuleset} />}
                {tab === "help" && <HelpView />}
                {tab === "campaigns" && (
                  <CampaignsView
                    campaigns={campaigns}
                    newer={newer}
                    characters={characters}
                    packs={packs}
                    rulesets={rulesets}
                    registryFor={campaignViewRegistry}
                    onSave={saveCampaign}
                    onSavePack={saveAuthoredPack}
                    onAddPack={addPack}
                    onDelete={deleteCampaign}
                    onNewCharacter={(c) => void createCharacter(c.ruleset, c)}
                    onOpenCharacter={openCharacter}
                    onAssign={(id, campaignId) => void assignCharacter(id, campaignId)}
                    onUpdateCharacter={(ch) => void saveCharacter(ch)}
                    start={campaignTarget}
                  />
                )}
                {tab === "settings" && <SettingsView key={settingsStart?.at} start={settingsStart?.section} settings={assistant} onChange={setAssistant} packs={packs} />}
              </ScreenLoader>
            </div>
          </RulesProvider>
        </main>

        {showAssistant && (
          <ScreenLoader quiet>
            <AssistantPanel
              key={selected.id}
              character={selected}
              campaign={campaignOf(selected)}
              registry={characterRegistry(selected)}
              settings={assistant}
              onChange={saveCharacter}
              onClose={() => setAssistantOpen(false)}
            />
          </ScreenLoader>
        )}
      </div>

      <CommandPalette
        open={searchOpen}
        onOpenChange={setSearchOpen}
        registry={registryFor(tab === "compendium" ? compendiumRuleset : (selected?.ruleset ?? DEFAULT_RULESET))}
        characters={characters}
        campaigns={campaigns}
        characterLabel={characterLabel}
        onPage={goTo}
        onCharacter={openCharacter}
        onCampaign={(id, entry) => goToCampaigns({ id, section: entry ? "world" : "overview", entry })}
      />
      <AskHost />
      <TableHost ready={!loading} characters={characters} />
      <InviteHost ready={!loading} campaigns={campaigns} onSave={saveCampaign} onJoined={(id) => goToCampaigns({ id })} />
      <CampaignConnectionHost campaigns={campaigns} />
      <FilePasswordHost />
      <FlagHost />
      {/* On phones, just above what stays at the bottom (see footRoom): at the top a message would cover names, the menu or whose turn it is. On computers, above the row a step of Build ends with ("Next"). */}
      <Toaster position={roomy ? "bottom-right" : "bottom-center"} offset={roomy ? (tab === "character" ? { bottom: "8.25rem" } : undefined) : undefined} richColors={false} closeButton />
    </TooltipProvider>
  );
}

/** Opens the list of flagged problems; shows how many there are. */
function FlagsButton() {
  const n = useFlags().length;
  return (
    <button type="button" onClick={openFlags} className="py-1 whitespace-nowrap text-rail-soft underline-offset-4 hover:text-rail-ink hover:underline">
      {n ? tn(n, "{n} reported mistake", "{n} reported mistakes") : t("Reported mistakes")}
    </button>
  );
}
