import { announceCampaign, DisplayScreen, displayedCampaign, useCampaignChanges } from "./ui/DisplayScreen";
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
import { AssistantPanel } from "./ui/AssistantPanel";
import { ImportReview } from "./ui/ImportReview";
import { Compendium } from "./ui/Compendium";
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
import { Sigil } from "./ui/Sigil";
import { ask, AskHost, choose } from "./ui/confirm";
import { FlagHost, openFlags, useFlags } from "./ui/flags";
import { CampaignsView, HelpView, PacksView, preloadScreens, ScreenLoader, SettingsView, Workshop } from "./ui/screens";
import { isSyncSetUp, namesOf, registerSync, scheduleSync, SyncStatus, useSyncState } from "./ui/sync";
import { UpdateNotice, useUpdateWatcher } from "./ui/updates";
import { useInstallHint } from "./ui/InstallApp";
import { CampaignConnectionHost } from "./ui/CampaignConnection";
import { registerCampaignSync, scheduleCampaignSync } from "./ui/campaignSync";
import { announceToDm } from "./ui/activity";
import { campaignNews, reminders, topicOf } from "./core/notifications";
import { closeNotifications, forgetNotifications, NotificationBell, notify, startNotifications } from "./ui/notifications";
import type { CampaignTarget } from "./ui/CampaignsView";
import { InviteHost } from "./ui/Invite";
import { newEvents } from "./core/activity";
import { offeredTo } from "./core/contentRules";
import { choicesToMake, mixedEntries, mixStatus } from "./core/mixing";
import { campaignAbilityMethods, campaignAllowsPack, mergeParty, type Campaign } from "./core/campaign";
import { baseForMethod } from "./core/abilities";
import type { SyncResult } from "./core/sync";
import { CommandPalette, PAGES, type Page } from "./ui/CommandPalette";
import { SoundButton } from "./ui/sound/SoundSection";
import { ChevronDown, ChevronsLeft, ChevronsRight, Crown, Download, Flag, Loader2, Menu, Plus, RefreshCw, Search, Telescope, Upload, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useMedia } from "@/hooks/use-media";
import { isTauri } from "@tauri-apps/api/core";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type Tab = Page;

const BACKUP_KEY = "weaver.changesSinceBackup";
const BACKUP_EVERY = 25;

/** Bundled core packs, one per ruleset Weaver ships. Loaded lazily: they're large, so each lives in its own chunk. */
const BUNDLED = [() => import("../packs/srd-5-2/pack.json"), () => import("../packs/srd-5-1/pack.json")];

/** Make sure the bundled SRD packs are installed and current. */
async function ensureBundledPacks(): Promise<void> {
  const installed = await db.listPacks();
  for (const load of BUNDLED) {
    const pack = Pack.parse((await load()).default);
    const existing = installed.find((p) => p.pack.manifest.id === pack.manifest.id);
    if (!existing || existing.pack.manifest.version !== pack.manifest.version) {
      await db.savePack({ pack, sha256: "bundled", enabled: existing?.enabled ?? true, source: "bundled", importedAt: new Date().toISOString() });
    }
  }
  await ensureExtraPacks(installed);
}

/** Install packs baked into this build (portable build only), once per build. */
async function ensureExtraPacks(installed: StoredPack[]): Promise<void> {
  if (!EXTRA_PACKS.length) return;
  const key = "weaver.extraPacks";
  try {
    if (localStorage.getItem(key) === EXTRA_PACKS_ID) return;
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

/** Where the folded side bar is remembered. */
const MINI_KEY = "weaver.rail.mini";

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
  const [tab, setTab] = useState<Tab>("character");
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
  /** The side bar folded to a column of icons (computers only), remembered on this device. */
  const [mini, setMiniState] = useState(() => {
    try {
      return localStorage.getItem(MINI_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setMini = (on: boolean) => {
    setMiniState(on);
    try {
      localStorage.setItem(MINI_KEY, on ? "1" : "0");
    } catch {
      /* not remembered this time */
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once at startup; the sync callbacks read current state through refs
  useEffect(() => {
    (async () => {
      try {
        await ensureBundledPacks();
        const [p, c, s, camps] = await Promise.all([db.listPacks(), db.listCharacters(), db.getAssistantSettings(), db.listCampaigns()]);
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
              void notify(campaignNews(old, camp, mine));
            }
            if (camp.role === "dm") {
              const news = camp.party.flatMap((m) => {
                const was = old?.party.find((p) => p.id === m.id);
                return was ? [{ name: m.name, events: newEvents(was.log, m.log) }] : [];
              });
              announceToDm(news, registryForRef.current(camp.ruleset), () => setTab("campaigns"));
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
          openSections: (camp, ch) => choicesToMake(ch, fullRegistryRef.current ?? registryForRef.current(camp.ruleset), camp).map((x) => x.section),
        });
      } catch (e) {
        console.error("Weaver failed to start", e);
        setStartupError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const [campaignTarget, setCampaignTarget] = useState<CampaignTarget>();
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
        section: topic === "sessions" ? "calendar" : n.kind === "handout" ? "handouts" : n.kind === "downtime" || n.kind === "results" ? "overview" : n.kind === "device" ? "connection" : "party",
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
  const [newRuleset, setNewRuleset] = useState(DEFAULT_RULESET);
  const [compendiumRuleset, setCompendiumRuleset] = useState(DEFAULT_RULESET);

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
    const own = campaigns.find((x) => x.id === c.campaignId && x.role === "dm");
    if (own) {
      const merged = mergeParty(own, [c], (ch) => choicesToMake(ch, fullRegistryRef.current ?? registryForRef.current(own.ruleset), own).map((x) => x.section)).campaign;
      if (merged !== own) {
        setCampaigns((cs) => cs.map((x) => (x.id === merged.id ? merged : x)));
        await db.saveCampaign(merged);
      }
    }
    remindBackup();
    scheduleSync();
    scheduleCampaignSync();
  }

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

  async function createCharacter(campaign?: Campaign) {
    let c: Character = { ...newCharacter(t("New hero"), campaign?.ruleset ?? newRuleset), ...(campaign && { campaignId: campaign.id }) };
    // Start with an ability score method the campaign allows.
    const methods = campaignAbilityMethods(campaign);
    const gen = abilityGenOf(c);
    if (!methods.includes(gen.method)) c = setAbilityGen(c, { ...gen, method: methods[0], base: baseForMethod(methods[0], gen.base) });
    await saveCharacter(c);
    setSelectedId(c.id);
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
    setCampaignTarget(undefined);
    setTab(t);
    setMenuOpen(false);
  };
  const openCharacter = (id: string) => {
    setSelectedId(id);
    goTo("character");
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
    if (shown) return <DisplayScreen campaign={shown} registry={campaignViewRegistry(shown)} onClose={() => window.close()} />;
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

  const rail = (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3 px-1 pt-1">
        <WeaveMark />
        <h1 className="min-w-0 flex-1 font-serif text-2xl leading-none font-bold tracking-tight">{t("Weaver")}</h1>
        {roomy && <NotificationBell className="-mr-2 text-rail-soft" />}
        {!menuOpen && (
          <button
            type="button"
            onClick={() => setMini(true)}
            aria-label={t("Fold the side bar")}
            title={t("Fold the side bar")}
            className="hidden size-8 shrink-0 place-items-center rounded-md text-rail-soft hover:bg-rail-raised hover:text-rail-ink md:grid"
          >
            <ChevronsLeft className="size-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setSearchOpen(true);
          }}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-rail-line bg-rail-raised/60 px-2.5 text-sm text-rail-soft transition-colors hover:border-rail-soft/60 hover:text-rail-ink"
        >
          <Search className="size-4" />
          <span className="min-w-0 flex-1 truncate text-left">{t("Search rules and more")}</span>
          <Kbd className="bg-rail text-rail-soft pointer-coarse:hidden">{navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl"} K</Kbd>
        </button>
        {roomy && <SoundButton covered={menuOpen || searchOpen} className="text-rail-soft" />}
      </div>

      <nav aria-label={t("Main")} className="flex flex-col gap-0.5">
        {PAGES.map(([id, labelKey, , Icon]) => {
          const label = t(labelKey);
          return (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => goTo(id)}
              className={cx(
                "relative flex items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors",
                tab === id ? "bg-rail-raised text-rail-ink" : "text-rail-ink/85 hover:bg-rail-raised/60 hover:text-rail-ink",
              )}
            >
              {tab === id && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-gold" />}
              <Icon aria-hidden className={cx("mt-[0.2rem] size-[1.1rem] shrink-0", tab === id ? "text-gold" : "text-rail-soft")} />
              <span className="min-w-0 font-medium">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col gap-2">
        <h2 className="px-1 text-xs font-bold text-rail-soft">{t("Your characters")}</h2>
        {characters.length === 0 ? (
          <p className="px-1 text-sm text-rail-soft">{t("None yet. Create one below.")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {railCharacters.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={c.id === selectedId && tab === "character" ? "true" : undefined}
                  onClick={() => openCharacter(c.id)}
                  className={cx(
                    "flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors",
                    c.id === selectedId ? "bg-rail-raised ring-1 ring-gold/60" : "hover:bg-rail-raised/60",
                  )}
                >
                  <Sigil character={c} registry={fullRegistry ?? registryFor(c.ruleset)} />
                  <span className="min-w-0">
                    <span className="block truncate font-serif text-base leading-tight font-bold">{c.name}</span>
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
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm text-rail-soft transition-colors hover:bg-rail-raised/60 hover:text-rail-ink"
          >
            <ChevronDown aria-hidden className={cx("size-4 transition-transform", showAllCharacters && "rotate-180")} />
            {showAllCharacters ? t("Show less") : tn(characters.length - 1, "Show {n} more character", "Show {n} more characters")}
          </button>
        )}
        <div className="mt-2 flex flex-col gap-2 rounded-lg border border-rail-line p-2.5">
          {rulesets.length > 1 && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-rail-soft">{t("Rules for a new character")}</span>
              <SelectBox
                value={newRuleset}
                onValueChange={setNewRuleset}
                options={rulesets.map((r) => ({ value: r.id, label: t(r.name) }))}
                className="border-rail-line bg-rail-raised text-sm text-rail-ink shadow-none focus-visible:border-gold focus-visible:ring-gold/30 dark:bg-rail-raised [&_svg]:text-rail-soft!"
              />
            </label>
          )}
          <Button variant="gold" onClick={() => createCharacter()}>
            <Plus /> {t("New character")}
          </Button>
        </div>
        <div className="flex gap-2">
          <label className="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg whitespace-nowrap border border-rail-line text-sm text-rail-soft transition-colors focus-within:ring-2 focus-within:ring-gold/50 hover:border-rail-soft hover:text-rail-ink">
            <Upload className="size-3.5" /> {t("Import file")}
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
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border whitespace-nowrap border-rail-line text-sm text-rail-soft transition-colors hover:border-rail-soft hover:text-rail-ink disabled:opacity-40"
          >
            <Download className="size-3.5" /> {t("Export all")}
          </button>
        </div>
        <FlagsButton />
        <SyncStatus />
        <UpdateNotice
          onOpenSettings={() => {
            setSettingsStart({ section: "updates", at: Date.now() });
            goTo("settings");
          }}
        />
      </div>
    </div>
  );

  /** The folded side bar: icons for the pages, initials for the characters, with their names on hover. */
  const miniRail = (
    <div className="flex flex-col items-center gap-3">
      <span title={t("Weaver")} className="pt-1">
        <WeaveMark />
      </span>
      <button
        type="button"
        onClick={() => setMini(false)}
        aria-label={t("Unfold the side bar")}
        title={t("Unfold the side bar")}
        className="grid size-9 place-items-center rounded-lg text-rail-soft hover:bg-rail-raised hover:text-rail-ink"
      >
        <ChevronsRight className="size-4" />
      </button>
      {roomy && <NotificationBell side="right" className="text-rail-soft" />}
      {roomy && <SoundButton side="right" covered={searchOpen} className="text-rail-soft" />}
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label={t("Search rules and more")}
        title={t("Search rules and more")}
        className="grid size-9 place-items-center rounded-lg text-rail-soft hover:bg-rail-raised hover:text-rail-ink"
      >
        <Search className="size-4" />
      </button>
      <nav aria-label={t("Main")} className="flex flex-col items-center gap-1">
        {PAGES.map(([id, labelKey, , Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            aria-label={t(labelKey)}
            title={t(labelKey)}
            onClick={() => goTo(id)}
            className={cx("grid size-9 place-items-center rounded-lg transition-colors", tab === id ? "bg-rail-raised text-gold" : "text-rail-soft hover:bg-rail-raised/60 hover:text-rail-ink")}
          >
            <Icon aria-hidden className="size-[1.1rem]" />
          </button>
        ))}
      </nav>
      <span aria-hidden className="h-px w-8 bg-rail-line" />
      <ul aria-label={t("Your characters")} className="flex flex-col items-center gap-1.5">
        {railCharacters.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-current={c.id === selectedId && tab === "character" ? "true" : undefined}
              aria-label={c.name}
              title={`${c.name}, ${characterLabel(c)}`}
              onClick={() => openCharacter(c.id)}
              className={cx("rounded-lg p-0.5", c.id === selectedId ? "ring-2 ring-gold/70" : "hover:bg-rail-raised/60")}
            >
              <Sigil character={c} registry={fullRegistry ?? registryFor(c.ruleset)} />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => createCharacter()}
        aria-label={t("New character")}
        title={t("New character")}
        className="grid size-9 place-items-center rounded-lg bg-gold text-on-gold hover:brightness-110"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );

  const showAssistant = tab === "character" && !!selected && assistantOpen;
  return (
    <TooltipProvider key={locale} delayDuration={300}>
      <div
        className={cx(
          "print-flat relative min-h-screen max-md:overflow-x-clip md:grid md:h-screen md:grid-rows-[minmax(0,1fr)] md:overflow-hidden",
          mini ? "md:grid-cols-[4rem_1fr]" : "md:grid-cols-[17rem_1fr]",
        )}
      >
        {/* Festival days: a scene behind the page, and now and then a gust across it. */}
        <PageScene className={cx("inset-y-0 right-0 -z-10", mini ? "left-16" : "left-[17rem]")} />
        <FestiveScene on="front" className="fixed inset-x-0 top-0 z-20 h-lvh" />
        {/* Small screens: a top bar, with the rail in a slide-out menu. */}
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 bg-rail px-3 py-2 text-rail-ink md:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <button type="button" aria-label={t("Open menu")} className="grid size-9 place-items-center rounded-lg hover:bg-rail-raised">
                <Menu className="size-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="weave w-[18rem] overflow-y-auto border-rail-line bg-rail p-4 text-rail-ink [&>button]:text-rail-soft">
              <SheetTitle className="sr-only">{t("Menu")}</SheetTitle>
              <SheetDescription className="sr-only">{t("Pages and characters")}</SheetDescription>
              {/* The scene is as tall as what's in the menu and scrolls with it, its land in the room below the last button. */}
              <div className="relative isolate -m-4 shrink-0 grow p-4 in-data-[festival]:pb-28">
                <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
                {rail}
              </div>
            </SheetContent>
          </Sheet>
          <h1 className="font-serif text-xl font-bold">{t("Weaver")}</h1>
          <h2 className="truncate text-sm text-rail-soft">{t(PAGES.find(([id]) => id === tab)?.[1] ?? "")}</h2>
          <span className="ml-auto" />
          {!roomy && <SoundButton covered={menuOpen || searchOpen} />}
          {!roomy && <NotificationBell />}
          <button type="button" aria-label={t("Search")} onClick={() => setSearchOpen(true)} className="grid size-9 place-items-center rounded-lg hover:bg-rail-raised">
            <Search className="size-5" />
          </button>
        </header>

        <aside className="weave no-print relative hidden bg-rail text-rail-ink md:block md:overflow-y-auto md:[scrollbar-width:none]">
          <div className={cx("relative isolate min-h-full", mini ? "px-1.5 py-3" : "p-4 in-data-[festival]:pb-28")}>
            <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
            {mini ? miniRail : rail}
          </div>
        </aside>

        <main className="print-flat relative min-w-0 md:overflow-y-auto">
          <RulesProvider registry={tab !== "compendium" && selected ? characterRegistry(selected) : registryFor(tab === "compendium" ? compendiumRuleset : DEFAULT_RULESET)}>
            {/* Bottom room so the floating Undo and dice buttons never sit over the last thing on the page. */}
            <div
              className={cx(
                "mx-auto flex w-full max-w-[100rem] flex-col gap-4 px-4 pt-4 md:px-6 xl:px-8 print:max-w-none print:p-0",
                // Every page fills the window; its own content areas scroll inside, the page itself does not.
                "pb-4 md:h-full md:pt-5 md:pb-5",
              )}
            >
              {/* One notice at a time: installing comes first, because an iPhone keeps the installed app's data apart. */}
              {installHint}
              {!installHint && webNotice && sync.loaded && !isSyncSetUp(sync) && (
                <Note tone="info" className="no-print" title={isTauri() ? t("Your data stays on this computer") : t("Your data stays in this browser")} onDismiss={dismissWebNotice}>
                  <p className="text-sm">
                    {isTauri()
                      ? t("Weaver has no server: characters and campaigns are saved only here. Set up sync to have them on all your devices.")
                      : t("Weaver has no server: characters and campaigns are saved only here, and clearing your browsing data deletes them. Set up sync to keep them safe and on all your devices.")}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        dismissWebNotice();
                        setSettingsStart({ section: "sync", at: Date.now() });
                        setTab("settings");
                      }}
                    >
                      <RefreshCw /> {t("Set up sync")}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        dismissWebNotice();
                        setSettingsStart({ section: "backup", at: Date.now() });
                        setTab("settings");
                      }}
                    >
                      {t("Save a backup instead")}
                    </Button>
                  </div>
                </Note>
              )}
              {pendingImport && <ImportReview parsed={pendingImport} existingIds={new Set(characters.map((c) => c.id))} onConfirm={confirmImport} onCancel={() => setPendingImport(null)} />}
              {leftOut.length > 0 && <LeftOutPacks leftOut={leftOut} packs={packs} />}
              {tab === "character" &&
                (selected ? (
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
                    assistantOpen={assistantOpen}
                    onToggleAssistant={() => setAssistantOpen((o) => !o)}
                    campaign={campaignOf(selected)}
                    campaigns={campaigns.filter((x) => x.ruleset === selected.ruleset)}
                    onCampaign={(campaignId) => void assignCharacter(selected.id, campaignId)}
                    openStep={openStep?.characterId === selected.id ? openStep.step : undefined}
                    onOpenedStep={clearOpenStep}
                  />
                ) : (
                  <>
                    {/* An empty banner, waiting for a name: the same cloth every character's header is woven on. */}
                    <div className="weave relative isolate mx-auto mt-6 w-full max-w-3xl overflow-hidden rounded-xl border border-rail-line bg-rail text-rail-ink md:mt-12">
                      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
                      <div className="flex flex-col gap-6 px-6 py-8 sm:flex-row sm:items-center sm:px-10 sm:py-12">
                        <WeaveMark large />
                        <div className="min-w-0 flex-1">
                          <h2 className="font-serif text-4xl leading-tight font-bold md:text-5xl">{t("Start a character")}</h2>
                          <p className="mt-3 max-w-[52ch] text-rail-soft">
                            {t("Weaver walks you through species, background, ability scores and class, and explains each choice as you go. You can change anything later.")}
                          </p>
                          <Button variant="gold" size="lg" className="mt-6" onClick={() => createCharacter()}>
                            <Plus /> {t("New character")}
                          </Button>
                        </div>
                      </div>
                    </div>
                    <ul aria-label={t("Other ways to start")} className="mx-auto grid w-full max-w-3xl gap-3 sm:grid-cols-3">
                      {(
                        [
                          [Crown, t("I'm running a game"), t("Make a campaign and invite your players."), { create: true }],
                          [UserPlus, t("I'm joining a game"), t("Open the link your GM sent you."), { join: true }],
                          [Telescope, t("Just looking"), t("Walk around a small campaign that's ready to play."), { sample: true }],
                        ] as const
                      ).map(([Icon, title, what, target]) => (
                        <li key={title}>
                          <button
                            type="button"
                            onClick={() => goToCampaigns(target)}
                            className="stitched flex h-full w-full flex-col items-start gap-1 rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-indigo max-sm:flex-row max-sm:items-center max-sm:gap-3"
                          >
                            <Icon aria-hidden className="size-6 shrink-0 text-gold" />
                            <span>
                              <span className="block font-serif text-lg font-bold">{title}</span>
                              <span className="block text-sm text-ink-soft">{what}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ))}
              {tab === "compendium" && (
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
              )}
              <ScreenLoader key={tab}>
                {tab === "packs" && <PacksView packs={packs} onChange={updatePacks} />}
                {tab === "workshop" && <Workshop packs={packs} onChange={updatePacks} assistant={assistant} />}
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
                    onDelete={deleteCampaign}
                    onNewCharacter={(c) => void createCharacter(c)}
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
          <AssistantPanel
            key={selected.id}
            character={selected}
            campaign={campaignOf(selected)}
            registry={characterRegistry(selected)}
            settings={assistant}
            onChange={saveCharacter}
            onClose={() => setAssistantOpen(false)}
          />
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
      <InviteHost ready={!loading} campaigns={campaigns} onSave={saveCampaign} onJoined={(id) => goToCampaigns({ id })} />
      <CampaignConnectionHost campaigns={campaigns} />
      <FilePasswordHost />
      <FlagHost />
      {/* On phones, under the top bar: over it, a message would cover the menu and search until it fades. */}
      <Toaster position={roomy ? "bottom-right" : "top-center"} offset={roomy ? undefined : { top: "3.75rem" }} mobileOffset={{ top: "3.75rem" }} richColors={false} closeButton />
    </TooltipProvider>
  );
}

/** The app's mark: two threads crossing on a loom, warp in indigo and weft in gold. */
/** Weaver's mark: an eye whose pupil is the infinity sign. Drawn with theme colors (docs/brand/logo.svg is the fixed-color version). */
function WeaveMark({ large }: { large?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 512 512" className={large ? "size-16 shrink-0" : "size-9 shrink-0"}>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="var(--rail-raised)" stroke="var(--rail-line)" strokeWidth="16" />
      <path d="M70 268 C 140 150, 330 128, 446 236" fill="none" stroke="var(--rail-ink)" strokeWidth="30" strokeLinecap="round" opacity="0.85" />
      <path d="M92 316 C 190 400, 350 386, 432 286" fill="none" stroke="var(--rail-ink)" strokeWidth="30" strokeLinecap="round" opacity="0.85" />
      <path
        d="M256 270 C 226 220, 168 220, 168 270 C 168 320, 226 320, 256 270 C 286 220, 344 220, 344 270 C 344 320, 286 320, 256 270 Z"
        fill="none"
        stroke="var(--gold)"
        strokeWidth="28"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Opens the list of flagged problems; shows how many there are. */
function FlagsButton() {
  const n = useFlags().length;
  return (
    <button
      type="button"
      onClick={openFlags}
      className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-rail-line text-sm whitespace-nowrap text-rail-soft transition-colors hover:border-rail-soft hover:text-rail-ink"
    >
      <Flag className="size-3.5" /> {n ? tn(n, "{n} flag", "{n} flags") : t("Flags")}
    </button>
  );
}
