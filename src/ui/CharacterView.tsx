import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { NameBox } from "./NameBox";
import { PhoneMenu } from "./PhoneMenu";
import { Badge, Button, Clamp, cx, inputClass, Note, ON_PANEL, Tabs, SelectBox } from "./kit";
import { ask } from "./confirm";
import { dropClass, dropSubclass, removeLevel } from "../core/levelDown";
import { Corner, UndoButton } from "./DiceTray";
import { loadUndo, saveUndo } from "./undoStore";
import { changedKeys, MERGE_MS } from "./undoHistory";
import { useUndoKeys } from "./undoKeys";
import { Check, ChevronLeft, ChevronRight, Dices, Download, Ellipsis, Flag, ImageDown, ImagePlus, Lock, Printer, Sparkles, Trash2, Zap } from "lucide-react";
import { NotebookView } from "./NotebookView";
import { PartyStrip, useOffersSettle } from "./Party";
import { WorldRefsProvider, worldRefsOf } from "./mentions";
import { Written } from "./Markdown";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { openFlag } from "./flags";
import { AppearanceEditor, PortraitStudio } from "./Appearance";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { choicesToMake, doneWith, keepWorking, lockedNow, mixedEntries, mixStatus, type MixedEntry } from "../core/mixing";
import { Switch } from "@/components/ui/switch";
import { ruleBreaks } from "../core/contentRules";
import { contentRulesText } from "./ContentRules";
import { applyCampaignRules, campaignAbilityMethods, characterLocked, LOCKED_SECTIONS, lockViolations, type Campaign } from "../core/campaign";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Progress } from "@/components/ui/progress";
import { RuleNote } from "./rules";
import { isFrozen, setStatus } from "../core/progress";
import { quickStart, randomName } from "../core/quickstart";
import { CombatBanner, useGiftsArrive } from "./TableTools";
import { BattleMapButton } from "./world/Battle";
import { ShownMapNotice } from "./world/ShownMap";
import { Advancement } from "./Advancement";
import { levelUpAllowed } from "../core/progress";
import { LevelCompare } from "./LevelCompare";
import { Picker, groupByBook } from "./Picker";
import {
  abilityGenOf,
  optionalFeatureSlots,
  chooseSubclass,
  levelOrder,
  levelUp,
  multiclassProblems,
  pendingChoices,
  proficiencyBonus,
  setAbilityGen,
  setBackground,
  backgroundGivesNothing,
  setSpecies,
  speciesBonusSources,
  totalLevel,
  type Character,
  ALIGNMENTS,
} from "../core/character";
import { nameFromRef, type ContentRegistry } from "../core/registry";
import { AbilityBuilder } from "./AbilityBuilder";
import { FestiveScene } from "./festive/FestiveScene";
import { rulesetDef } from "../core/rulesets";
import { OptionalFeatures } from "./OptionalFeatures";
import { HitPoints, HP_METHOD_NAMES } from "./HitPoints";
import { ENCUMBRANCE_NAMES } from "./Inventory";
import { Skills } from "./Skills";
import { Feats } from "./Feats";
import { SpellNumbers, Spells } from "./Spells";
import { SheetView } from "./SheetView";
import { Languages } from "./Languages";
import { backgroundPlaceAt } from "../core/languages";
import { masterySlots } from "../core/masteries";
import { Masteries } from "./Masteries";
import { categoryName, languageName } from "./languageName";
import { Customize } from "./Customize";
import { Inventory } from "./Inventory";
import { CoinPurse, StartingEquipment } from "./StartingEquipment";
import { PlayView } from "./PlayView";
import { tx, txName } from "@/i18n/content";
import { useMedia } from "@/hooks/use-media";
import { Creature, creatureOf } from "./Creature";
import { AccentButton } from "./AccentPicker";
import { Likeness } from "./Likeness";
import { BAND_TITLE, characterLook } from "./panels";
import { characterPoster, tapestryPoster } from "./share/characterPoster";
import { SharePicture } from "./share/SharePicture";

import { dyeOf, Sigil } from "./Sigil";
import { useTheme } from "./theme";
import type { ChoiceSection } from "../core/choices";
import { castingSources, grantedSpells, spellChoiceSlots } from "../core/spellcasting";
import { list, t, tn } from "@/i18n";

type SectionId = ChoiceSection | "customize" | "appearance" | "story";
/** Sections after the main steps: useful, but nothing a new character must decide. */
const NO_ALIGNMENT = "__none__";
const EXTRAS = new Set<SectionId>(["customize", "appearance", "story"]);

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  onDelete: () => void;
  onExport: () => void;
  /** Back to the page with every character. */
  onAll: () => void;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  /** The campaign this character plays in, if any. */
  campaign?: Campaign;
  /** Lists also offer other rules editions (off by default, every time a character is opened). */
  showOtherEditions?: boolean;
  onShowOtherEditions?: (on: boolean) => void;
  /** Names of the other editions there are packs for ("5th Edition (2014 rules)"). */
  otherEditions?: string[];
  /** Campaigns it could join (same rules). */
  campaigns?: Campaign[];
  /** Picks the campaign it plays in; one already in another campaign is asked whether to copy or move. */
  onCampaign?: (campaignId: string | undefined) => void;
  /** Open this Build step (a notice's "Add a portrait"), then say so with onOpenedStep, so it happens once. */
  openStep?: SectionId;
  onOpenedStep?: () => void;
}

export function CharacterView({
  character: c,
  registry,
  onChange: save,
  onDelete,
  onExport,
  onAll,
  assistantOpen,
  onToggleAssistant,
  campaign,
  campaigns = [],
  onCampaign,
  openStep,
  onOpenedStep,
  showOtherEditions = false,
  onShowOtherEditions,
  otherEditions = [],
}: Props) {
  const phone = useMedia("(max-width: 47.99rem)");
  const nameOf = (ref: string) => {
    const e = registry.get(ref);
    return e ? txName(e) : "";
  };
  const mixed = mixedEntries(c, registry);
  const classes = registry.all("class");
  const [quickClass, setQuickClass] = useState("");
  /** The class picked for the next level; until then it's the character's own, also when that was chosen after opening. */
  const [pickedClass, setLevelUpClass] = useState<string | null>(null);
  const levelUpClass = pickedClass ?? c.classes[0]?.classRef ?? classes[0]?.ref ?? "";
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"build" | "sheet" | "play" | "notebook">(() =>
    // Someone finished, from a story without a GM, is opened to be played.
    campaign?.story.on && totalLevel(c) > 0 && !choicesToMake(c, registry, campaign).length ? "play" : "build",
  );
  const worldRefs = useMemo(() => worldRefsOf(campaign), [campaign]);
  useGiftsArrive(c, campaign, registry, save);
  useOffersSettle(c, campaign, save);
  /** Just finished the build: the sheet says so, and points on to Play. */
  const [finished, setFinished] = useState(false);
  const [step, setStep] = useState<SectionId | null>(null);
  /** The dialog that makes a picture to share. */
  const [sharing, setSharing] = useState(false);
  /** The portrait dialog, opened from the icon in the banner. */
  const [studio, setStudio] = useState(false);
  const { appearance } = useTheme();
  useEffect(() => {
    if (!openStep) return;
    setMode("build");
    setStep(openStep);
    onOpenedStep?.();
  }, [openStep, onOpenedStep]);
  /** Set to the new level on a level up: once the saved character reaches it, go to the next open choice. */
  const [jumpAt, setJumpAt] = useState<number | null>(null);
  /**
   * Undo for Build, Sheet and Notebook: the character as it was before each change, newest last. Kept for this browser
   * tab (survives a reload).
   * Play keeps its own history, so its changes are saved without passing through here.
   */
  const history = useRef<{ id: string; states: Character[] }>({ id: c.id, states: loadUndo<Character>("build", c.id) });
  if (history.current.id !== c.id) history.current = { id: c.id, states: loadUndo<Character>("build", c.id) };
  const [, setDepth] = useState(0);
  const typed = useRef<{ place: Element | null; keys: string; at: number }>({ place: null, keys: "", at: 0 });
  const remember = (states: Character[]) => {
    history.current.states = states;
    setDepth(states.length);
    saveUndo("build", c.id, states);
  };
  const onChange = (next: Character) => {
    // Letters typed one after another in the same place are one step.
    const place = document.activeElement?.matches("input[type=text], input:not([type]), textarea, [contenteditable=true]") ? document.activeElement : null;
    const keys = changedKeys(c, next, ["updatedAt"]).join();
    const goesOn = place && typed.current.place === place && typed.current.keys === keys && Date.now() - typed.current.at < MERGE_MS && history.current.states.length > 0;
    typed.current = { place, keys, at: Date.now() };
    if (!goesOn) remember([...history.current.states.slice(-29), c]);
    save(keepWorking(c, next, mode === "build" ? step : null, registry, campaign));
  };
  const undo = () => {
    typed.current.place = null;
    const prev = history.current.states.at(-1);
    // Undo only takes back changes the GM's lock allowed. A change from before the lock (or a lock that
    // came later) can't be undone, and neither can anything older.
    if (prev && lockViolations(prev, c, lockedNow(prev, registry, campaign), campaign).length) {
      remember([]);
      setError(t("Your GM locked these choices, so Undo can't go back any further."));
      return;
    }
    remember(history.current.states.slice(0, -1));
    if (prev) save({ ...prev, updatedAt: new Date().toISOString() });
  };
  const canUndo = history.current.states.length > 0;
  // Ctrl+Z in Build (elsewhere the Undo button answers it, or Play's own history).
  useUndoKeys(mode === "build" ? { undo, canUndo } : undefined);
  /** Play has its own, above the dice. */
  const undoButton = (look: "banner" | "row" | "corner") => (
    <UndoButton look={look} keys={mode !== "build"} onUndo={undo} canUndo={canUndo} hint={t("Takes back your last change to this character")} />
  );
  // The campaign's structured house rules (hit point method, carrying rules) apply to every character in it.
  useEffect(() => {
    if (isFrozen(c)) return;
    const ruled = applyCampaignRules(c, campaign);
    if (ruled !== c) save(ruled);
  }, [c, campaign, save]);
  // Playing means the build is done: what the GM locks closes now.
  useEffect(() => {
    if (mode === "play" && c.unfinished.length > 0 && choicesToMake(c, registry, campaign).length === 0) save(doneWith(c));
  }, [mode, c, registry, campaign, save]);
  const update = (patch: Partial<Character>) => onChange({ ...c, ...patch, updatedAt: new Date().toISOString() });
  const level = totalLevel(c);
  const rules = rulesetDef(c.ruleset);
  const pending = pendingChoices(c, registry).filter((p) => p.type === "subclass");
  const species = c.speciesRef ? registry.getKind(c.speciesRef, "species") : undefined;
  /** The species as shown, in the interface language when a translation exists. */
  const shownSpecies = species && tx(species);
  const background = c.backgroundRef ? registry.getKind(c.backgroundRef, "background") : undefined;
  const mcProblems = levelUpClass && c.classes.length > 0 ? multiclassProblems(c, levelUpClass, registry) : [];
  const hasOptions = optionalFeatureSlots(c, registry).length > 0;
  const hasSpells = castingSources(c, registry).length > 0 || grantedSpells(c, registry).length > 0 || spellChoiceSlots(c, registry).length > 0;

  function run(fn: () => Character) {
    try {
      setError(null);
      onChange(fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  // Choices still open, plus anything from another edition the campaign's GM declined.
  const todo = choicesToMake(c, registry, campaign);
  /** What each ability is for, from the packs: skill entries name their ability, classes their main abilities. */
  const abilityUses = Object.fromEntries(
    (["str", "dex", "con", "int", "wis", "cha"] as const).map((a) => [
      a,
      {
        skills: registry
          .all("rule")
          .filter((r) => r.category === "skill" && r.ability === a)
          .map((r) => r.name),
        classes: classes.filter((k) => k.primaryAbilities.includes(a)).map((k) => k.name),
      },
    ]),
  );
  const ruledOut = new Set(campaign ? ruleBreaks(c, registry, campaign).flatMap((b) => (b.ref && !b.excepted ? [b.ref] : [])) : []);
  const todoSections = new Set<string>(todo.map((t) => t.section));
  const statusOf = (id: SectionId): "todo" | "done" | undefined =>
    // Appearance is optional: ticked once there's a portrait, never in the way of Play.
    id === "appearance"
      ? c.appearance.portrait
        ? "done"
        : undefined
      : todoSections.has(id)
        ? "todo"
        : ["basics", "background", "abilities", "classes"].includes(id) || (level > 0 && !EXTRAS.has(id))
          ? "done"
          : undefined;
  const pb = proficiencyBonus(Math.max(1, level));

  /** Every editor on the build page, by section id. The wizard reuses these for pending choices. */
  const sections: { id: SectionId; title: string; hint?: string; intro?: ReactNode; hidden?: boolean; rules?: string[]; extra?: ReactNode; node: ReactNode }[] = [
    {
      id: "basics",
      title: t("Species"),
      intro: t("Your character's people. Each has its own traits."),
      // In the header, so the picker below gets the whole step.
      extra: (campaigns.length > 0 || c.campaignId) && (
        <label className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{t("Campaign")}</span>
          <SelectBox
            className="w-auto min-w-[12rem]"
            aria-label={t("Campaign")}
            value={c.campaignId ?? "none"}
            onValueChange={(v) => (onCampaign ? onCampaign(v === "none" ? undefined : v) : update({ campaignId: v === "none" ? undefined : v }))}
            options={[
              { value: "none", label: t("None") },
              ...campaigns.map((x) => ({ value: x.id, label: x.name })),
              ...(c.campaignId && !campaigns.some((x) => x.id === c.campaignId) ? [{ value: c.campaignId, label: t("A campaign not on this device") }] : []),
            ]}
          />
        </label>
      ),
      node: (
        <div className="flex flex-col gap-5 md:min-h-0 md:flex-1">
          <Picker noun={t("species")} items={registry.all("species")} value={c.speciesRef} registry={registry} onChoose={(ref) => onChange(setSpecies(c, ref, undefined, registry))} />
          {shownSpecies && shownSpecies.variants.length > 0 && (
            <div>
              <h4 className="font-medium">{t("{species} lineage", { species: shownSpecies.name })}</h4>
              <p className="mb-2 text-sm text-ink-soft">{t("A lineage is a branch of your species with its own extra traits. Pick one.")}</p>
              <div className="flex flex-wrap gap-2 max-sm:flex-col" role="radiogroup" aria-label={t("{species} lineage", { species: shownSpecies.name })}>
                {shownSpecies.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={c.speciesVariantId === v.id}
                    onClick={() => onChange(setSpecies(c, c.speciesRef, v.id, registry))}
                    title={v.traits.map((t) => t.name).join(", ")}
                    className={cx("rounded-md border px-3 py-1.5 text-left", c.speciesVariantId === v.id ? "border-indigo bg-indigo-wash text-indigo" : "border-line bg-surface hover:border-indigo")}
                  >
                    <span className="block font-medium">{v.name}</span>
                    {v.traits.some((x) => x.name !== v.name) && <span className="block text-xs text-ink-soft">{v.traits.map((t) => t.name).join(", ")}</span>}
                  </button>
                ))}
              </div>
              {(() => {
                const v = shownSpecies.variants.find((x) => x.id === c.speciesVariantId);
                return v && v.traits.length > 0 ? (
                  <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface px-4">
                    {v.traits.map((t) => (
                      <li key={t.name} className="py-2.5">
                        <p className="font-serif font-bold">{t.name}</p>
                        <Clamp text={t.description} lines={2} />
                      </li>
                    ))}
                  </ul>
                ) : null;
              })()}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "background",
      title: t("Background"),
      intro: t("Life before adventuring: skills, a talent and some gear."),
      node: (
        <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
          {background && backgroundGivesNothing(background) && (
            <Note tone="warn" title={t("{name} gives nothing to play with", { name: txName(background) })}>
              {t("Keep it for the story, pick another one, or ask your GM what it gives and add that under Adjustments.")}
            </Note>
          )}
          <Picker noun={t("background")} items={registry.all("background")} value={c.backgroundRef} registry={registry} onChoose={(ref) => onChange(setBackground(c, ref))} />
        </div>
      ),
    },
    {
      id: "abilities",
      rules: ["Ability Score and Modifier", "Ability Check", "Saving Throw"],
      title: t("Ability scores"),
      intro: t("What your character is good at. Add the big number to dice rolls."),
      node: (
        <AbilityBuilder
          gen={abilityGenOf(c)}
          methods={campaign ? campaignAbilityMethods(campaign) : undefined}
          backgroundAbilities={rules.abilityIncreases === "background" ? (background?.abilityOptions ?? []) : []}
          speciesBonuses={speciesBonusSources(c, registry)}
          uses={abilityUses}
          featIncreases={c.feats.reduce<Record<string, number>>((acc, f) => {
            for (const [a, v] of Object.entries(f.increases)) acc[a] = (acc[a] ?? 0) + (v ?? 0);
            return acc;
          }, {})}
          onChange={(gen) => onChange(setAbilityGen(c, gen))}
        />
      ),
    },
    {
      id: "classes",
      title: t("Class"),
      intro: t("How your character fights and solves problems."),
      node: (
        <div className="flex flex-col gap-4 md:min-h-0 md:flex-1">
          {c.classes.length === 0 ? (
            <Picker
              noun={t("class")}
              items={classes}
              registry={registry}
              onChoose={(ref) => {
                run(() => {
                  const next = levelUp(c, ref, registry);
                  setJumpAt(level + 1);
                  return next;
                });
              }}
            />
          ) : (
            <>
              <ul className="divide-y divide-line rounded-md border border-line bg-surface">
                {c.classes.map((cl) => {
                  const def = registry.getKind(cl.classRef, "class");
                  return (
                    <li key={cl.classRef} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5">
                      <span className="font-serif text-xl font-bold">{def ? txName(def) : nameFromRef(cl.classRef)}</span>
                      <span className="text-ink-soft">{t("level {n}", { n: cl.level })}</span>
                      {cl.subclassRef && <Badge tone="official">{registry.get(cl.subclassRef)?.name ?? nameFromRef(cl.subclassRef)}</Badge>}
                      {def && (
                        <span className="ml-auto text-sm text-ink-soft">
                          {t("d{die} hit die", { die: def.hitDie })}, {registry.packName(def.packId)}
                        </span>
                      )}
                      {/* What the campaign's rules leave out can be swapped here, whatever the level. */}
                      {ruledOut.has(cl.classRef) ? (
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (
                              await ask({
                                title: t("Choose another class?"),
                                body: t("The {class} levels and what was chosen for them are removed. You can undo this.", { class: nameOf(cl.classRef) || nameFromRef(cl.classRef) }),
                                action: t("Choose another class"),
                                danger: true,
                              })
                            )
                              run(() => dropClass(c, cl.classRef, registry));
                          }}
                        >
                          {t("Choose another class")}
                        </Button>
                      ) : (
                        cl.subclassRef &&
                        ruledOut.has(cl.subclassRef) && (
                          <Button size="sm" onClick={() => run(() => dropSubclass(c, cl.classRef, registry))}>
                            {t("Choose another subclass")}
                          </Button>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-1">
                  <span className="text-sm font-medium">{t("Class for your next level")}</span>
                  <SelectBox
                    placeholder={t("Choose a class…")}
                    value={registry.offers(levelUpClass) ? levelUpClass : ""}
                    onValueChange={setLevelUpClass}
                    groups={groupByBook(classes, registry).map(([packId, list]) => ({
                      label:
                        registry.rulesetOf(packId) && registry.rulesetOf(packId) !== c.ruleset
                          ? `${registry.packName(packId)}, ${t(rulesetDef(registry.rulesetOf(packId)!).name)}`
                          : registry.packName(packId),
                      options: list.map((k) => ({ value: k.ref, label: c.classes.some((cl) => cl.classRef === k.ref) ? t("{name} (current)", { name: txName(k) }) : txName(k) })),
                    }))}
                  />
                </label>
                <Button
                  variant="primary"
                  disabled={!levelUpClass || !registry.offers(levelUpClass) || level >= 20 || mcProblems.length > 0 || !levelUpAllowed(campaign, c)}
                  onClick={() =>
                    run(() => {
                      const next = levelUp(c, levelUpClass, registry);
                      setJumpAt(level + 1);
                      return next;
                    })
                  }
                >
                  {t("Level up to {n}", { n: level + 1 })}
                </Button>
                {level > 1 && (
                  <Button
                    onClick={async () => {
                      const last = registry.getKind(levelOrder(c).at(-1) ?? "", "class")?.name ?? "";
                      if (
                        await ask({
                          title: t("Remove level {n}?", { n: level }),
                          body: t("Your character goes back to level {m}. The {cls} level and the choices made for it (a feat, spells, options, its hit point roll) are removed. You can undo this.", {
                            m: level - 1,
                            cls: last,
                          }),
                          action: t("Remove level {n}", { n: level }),
                          danger: true,
                        })
                      )
                        run(() => removeLevel(c, registry));
                    }}
                  >
                    {t("Remove level {n}", { n: level })}
                  </Button>
                )}
              </div>
              {level >= 20 && <p className="text-sm text-ink-soft">{t("Level 20 is the highest level.")}</p>}
              <Advancement character={c} campaign={campaign} onChange={onChange} />
              <LevelCompare character={c} registry={registry} />
              {mcProblems.length > 0 && <p className="text-sm text-madder">{mcProblems.join(" ")}</p>}
            </>
          )}
          {pending.map((p) =>
            p.type === "subclass" ? (
              <div key={p.classRef}>
                <h4 className="font-medium">{t("{class} subclass", { class: nameOf(p.classRef) || p.className })}</h4>
                <p className="mb-2 text-sm text-ink-soft">{t("A specialization for your {class}: it shapes most of what you get from now on.", { class: nameOf(p.classRef) || p.className })}</p>
                <Picker
                  noun={t("subclass")}
                  items={p.options.flatMap((ref) => registry.get(ref) ?? [])}
                  registry={registry}
                  onChoose={(ref) => run(() => chooseSubclass(c, p.classRef, ref, registry))}
                />
              </div>
            ) : null,
          )}
        </div>
      ),
    },
    {
      id: "options",
      title: t("Class options"),
      hidden: !hasOptions,
      intro: t("Extra techniques from your class."),
      node: <OptionalFeatures character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "feats",
      rules: ["Ability Score and Modifier"],
      title: t("Feats"),
      intro: t("Special talents, from your background and your class."),
      node: <Feats character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "spells",
      hidden: !hasSpells,
      rules: ["Spell", "Cantrip", "Ritual", "Spell Attack", "Spellcasting Focus"],
      title: t("Spells"),
      // No intro: the tabs name each list and "How this works" explains cantrips and slots, so the list gets the room.
      extra: <SpellNumbers character={c} registry={registry} />,
      node: <Spells character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "hp",
      hidden: c.classes.length === 0,
      rules: ["Hit Points", "Hit Point Dice", "Healing"],
      title: t("Hit points"),
      intro: t("How much harm your character can take before falling."),
      node: <HitPoints character={c} registry={registry} onChange={onChange} campaign={campaign} />,
    },
    {
      id: "skills",
      rules: ["Skill", "Proficiency", "Expertise", "Passive Perception"],
      title: t("Skills"),
      intro: t("What your character is trained in: +{n} to the roll.", { n: pb }),
      node: <Skills character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "masteries",
      hidden: masterySlots(c, registry).length === 0,
      title: t("Weapon mastery"),
      intro: t("Weapons whose special property you can use. Change them after a long rest."),
      node: <Masteries character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "languages",
      title: t("Languages"),
      intro: t("What your character speaks, reads and writes."),
      node: <Languages character={c} registry={registry} more={campaign?.rules.startingLanguages} onChange={onChange} />,
    },
    {
      id: "inventory",
      rules: ["Attunement", "Armor Training", "Weapon", "Carrying Capacity"],
      title: t("Equipment"),
      intro: t("Your gear and money."),
      node: (
        <div className="flex flex-col gap-6">
          <StartingEquipment character={c} registry={registry} onChange={onChange} />
          <CoinPurse character={c} onChange={onChange} />
          <div>
            <h4 className="mb-2 font-serif text-xl font-bold">{t("What you carry")}</h4>
            <Inventory character={c} registry={registry} onChange={onChange} campaign={campaign} />
          </div>
        </div>
      ),
    },
    {
      id: "customize",
      title: t("Adjustments"),
      intro: t("Change numbers by hand, for house rules."),
      node: <Customize character={c} registry={registry} onChange={onChange} />,
    },
    {
      id: "appearance",
      title: t("Appearance"),
      intro: t("What your character looks like. Your GM sees this too."),
      hint: c.appearance.portrait ? undefined : t("Add a portrait"),
      node: <AppearanceEditor character={c} onChange={onChange} />,
    },
    {
      id: "story",
      title: t("Story"),
      intro: t("Who they are. Optional."),
      node: (
        <div className="flex flex-col gap-4">
          <label className="flex max-w-xs flex-col gap-1">
            <span className="text-sm font-medium">{t("Nickname")}</span>
            <span className="text-sm text-ink-soft">{t("What the party calls them.")}</span>
            <input className={inputClass} maxLength={80} value={c.nickname} onChange={(e) => update({ nickname: e.target.value })} />
          </label>
          <label className="flex max-w-xs flex-col gap-1">
            <span className="text-sm font-medium">{t("Alignment")}</span>
            <span className="text-sm text-ink-soft">{t("How they see right and wrong. No rule depends on it.")}</span>
            <SelectBox
              value={c.story.alignment || NO_ALIGNMENT}
              onValueChange={(v) => update({ story: { ...c.story, alignment: v === NO_ALIGNMENT ? "" : v } })}
              options={[{ value: NO_ALIGNMENT, label: t("Not chosen") }, ...ALIGNMENTS.map((a) => ({ value: a, label: t(a) }))]}
            />
          </label>
          {campaign && <CampaignStory c={c} campaign={campaign} registry={registry} onChange={(story) => update({ story })} />}
          <p className="text-sm text-ink-soft">{t("Write their backstory and goals in the Notebook.")}</p>
        </div>
      ),
    },
  ];
  /** Sections the GM's lock holds: decisions already made, except where a choice is still open. A retired or dead character keeps them all. */
  const locked: ReadonlySet<string> = isFrozen(c) ? new Set<string>(LOCKED_SECTIONS) : lockedNow(c, registry, campaign);
  /** The player made the choices of this step just now: the lock waits for them to say they're done. */
  const locksWhenDone = (id: SectionId) => c.unfinished.includes(id) && !todoSections.has(id) && !isFrozen(c) && characterLocked(campaign, c.id);
  /** A locked section is shown read-only. Classes keep a way to level up. */
  const lockedNode = (s: (typeof sections)[number]) => (
    <div className="flex flex-col gap-4">
      <div role="note" className="flex items-center gap-2 font-medium">
        <Lock aria-hidden className="size-4 shrink-0" />{" "}
        {isFrozen(c) ? t("This character is retired or dead. Bring them back to change anything.") : t("Locked by your GM. Ask them if you need to change it.")}
      </div>
      {s.id === "classes" && level < 20 && !isFrozen(c) && (
        <div className="flex flex-col gap-3">
          <Advancement character={c} campaign={campaign} onChange={onChange} />
          <div className="flex flex-wrap items-center gap-2">
            {c.classes.map((cl) => (
              <Button key={cl.classRef} variant="primary" disabled={!levelUpAllowed(campaign, c)} onClick={() => run(() => levelUp(c, cl.classRef, registry))}>
                {t("Level up {class} to {n}", { class: registry.get(cl.classRef)?.name ?? nameFromRef(cl.classRef), n: cl.level + 1 })}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div inert aria-disabled className="pointer-events-none opacity-70 select-text">
        {s.node}
      </div>
    </div>
  );
  const visible = sections.filter((s) => !s.hidden).map((s) => (locked.has(s.id) ? { ...s, node: lockedNode(s) } : s));
  const current: SectionId = step && visible.some((s) => s.id === step) ? step : ((todo[0]?.section as SectionId | undefined) ?? "basics");
  // Stay on the step the player is on: finishing a choice must not skip ahead to the next open choice
  // (e.g. from Background past Ability scores, which has nothing "to do" by default).
  // The player moves on with Next, the step list, or the "choices to make" button. (App remounts this
  // view per character, so a new character starts from its own first open step.)
  useEffect(() => {
    if (step === null) setStep(current);
  }, [step, current]);
  useEffect(() => {
    if (jumpAt === null || level < jumpAt) return;
    setJumpAt(null);
    // The first open choice from the Class step on (earlier steps were already visited), else any.
    const order = visible.map((v) => v.id);
    const from = order.indexOf("classes");
    const next = todo.find((t) => order.indexOf(t.section as SectionId) >= from) ?? todo[0];
    if (next) setStep(next.section);
  }, [jumpAt, level, todo, visible]);
  const subtitle = [
    c.classes.map((cl) => `${nameOf(cl.classRef) || nameFromRef(cl.classRef)} ${cl.level}${cl.subclassRef ? ` (${nameOf(cl.subclassRef) || nameFromRef(cl.subclassRef)})` : ""}`).join(" / "),
    shownSpecies && `${shownSpecies.name}${c.speciesVariantId ? ` (${shownSpecies.variants.find((v) => v.id === c.speciesVariantId)?.name ?? ""})` : ""}`,
    background && txName(background),
  ].filter(Boolean);

  const modeTabs = (
    <Tabs
      stretch={phone}
      column={!phone}
      label={t("View")}
      value={mode}
      onChange={(m) => setMode(m)}
      options={[
        [
          "build",
          <>
            {t("Build")}
            {phone && todo.length > 0 && (
              <>
                <span aria-hidden className="grid h-5 min-w-5 place-items-center rounded-md bg-gold-fill px-1 text-xs leading-none font-bold text-on-gold">
                  {todo.length}
                </span>
                <span className="sr-only">{tn(todo.length, "{n} choice to make", "{n} choices to make")}</span>
              </>
            )}
          </>,
        ],
        ["sheet", t("Sheet")],
        [
          "play",
          todo.length > 0 ? (
            <span className="inline-flex items-center gap-1.5" title={t("Finish your choices in Build to play")}>
              {t("Play")} <Lock aria-hidden className="size-3.5!" /> <span className="sr-only">{t("(locked until your choices are made)")}</span>
            </span>
          ) : (
            t("Play")
          ),
        ],
        ["notebook", t("Notebook")],
      ]}
    />
  );
  const setName = (name: string) => update({ name: name || t("Unnamed") });
  /** The picture is also the way to change it. */
  const picture = (
    <button
      type="button"
      aria-label={c.appearance.portrait ? t("Change the portrait") : t("Add a portrait")}
      title={c.appearance.portrait ? t("Change the portrait") : t("Add a portrait")}
      onClick={() => setStudio(true)}
      className={cx("group relative rounded-md", phone ? "size-[min(8rem,36vw)] shrink-0 self-center" : "h-52 max-h-[30vh] w-full")}
    >
      {c.appearance.portrait ? (
        <span className="absolute inset-0 grid place-items-center">
          <Likeness portrait={c.appearance} creature={creatureOf(c)} className="size-full" />
        </span>
      ) : appearance.embroidery === "on" ? (
        <Creature name={creatureOf(c)} dye={c.accent} className="absolute inset-0 size-full" />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <Sigil character={c} registry={registry} size="lg" />
        </span>
      )}
      <ImagePlus aria-hidden className="absolute right-0 bottom-0 size-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
    </button>
  );

  return (
    // `@` in any text box here suggests the campaign's world and party.
    <WorldRefsProvider refs={worldRefs}>
      {/* Room at the bottom so the dice button never covers the last buttons.
          Phones: Build, Sheet and Play sit in a bar at the bottom, in thumb reach; --bottom-bar lifts the floating buttons above it. */}
      <div className={cx("flex flex-col max-md:[--bottom-bar:4.25rem] md:flex-row", mode === "play" && todo.length === 0 ? "lg:h-full lg:min-h-0" : "md:h-full md:min-h-0")}>
        {/* The character's own colour, with their creature (or portrait), name and pages. */}
        <header
          style={c.accent ? undefined : ({ "--banner": dyeOf(c, registry), "--on-banner": "var(--on-dye)" } as CSSProperties)}
          className={cx("panel no-print relative isolate flex shrink-0", phone ? "items-end gap-2 px-4 pt-3 pb-3" : "w-64 flex-col overflow-y-auto px-6 pt-5 pb-6 [scrollbar-width:none] xl:w-72")}
        >
          <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
          {!phone && <h2 className="sr-only">{t("Character")}</h2>}
          {!phone && (
            <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
              <button type="button" onClick={onAll} className="flex items-center gap-1 text-sm underline-offset-4 hover:underline">
                <ChevronLeft aria-hidden className="size-4 shrink-0" /> {t("All characters")}
              </button>
              <AccentButton character={c} own={dyeOf(c, registry)} onChange={onChange} />
            </div>
          )}
          {!phone && picture}
          <SharePicture
            open={sharing}
            onClose={() => setSharing(false)}
            look={characterLook(c, registry)}
            poster={sharing ? characterPoster(c, registry, subtitle.join(", ")) : { creature: creatureOf(c), title: c.name }}
            tapestry={tapestryPoster(c, subtitle.join(", "))}
          />
          <Dialog open={studio} onOpenChange={setStudio}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
              <DialogTitle className="font-serif text-2xl font-bold">{t("Portrait")}</DialogTitle>
              <DialogDescription className="text-ink-soft">{t("How {name} shows everywhere: lists, sheet, party and map.", { name: c.name })}</DialogDescription>
              <PortraitStudio character={c} onChange={onChange} />
            </DialogContent>
          </Dialog>
          <div className={cx("min-w-0", phone ? "flex-1" : "mt-4")}>
            <div className="flex items-start gap-1">
              <NameBox label={t("Character name")} name={c.name} onName={setName} className={BAND_TITLE} />
              {mode === "build" && !phone && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={t("Random name")}
                      className="mt-1 grid size-7 shrink-0 place-items-center rounded-md opacity-80 hover:opacity-100"
                      onClick={() => update({ name: randomName() })}
                    >
                      <Dices className="size-4" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{t("Random name")}</TooltipContent>
                </Tooltip>
              )}
            </div>
            {c.nickname.trim() && <p className="font-serif text-lg leading-tight italic">“{c.nickname.trim()}”</p>}
            <p className="mt-1 leading-snug max-md:line-clamp-2 max-md:text-sm">
              {/* One class says the level itself ("Wizard 3"); with more, the total comes first. */}
              {[level === 0 ? t("Not started") : c.classes.length > 1 && t("Level {n}", { n: level }), ...subtitle, campaign ? campaign.name : t(rules.name)].filter(Boolean).join(", ")}
            </p>
            {phone && (
              <div className="mt-2 flex flex-wrap gap-2">
                <AccentButton character={c} own={dyeOf(c, registry)} onChange={onChange} />
                {mode !== "play" && undoButton("banner")}
                <DropdownMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuTrigger asChild>
                        <Button aria-label={t("More actions")} className={cx("size-9 px-0", ON_PANEL)}>
                          <Ellipsis />
                        </Button>
                      </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>{t("More actions")}</TooltipContent>
                  </Tooltip>
                  <DropdownMenuContent align="end" className="w-56">
                    {phone && (
                      <DropdownMenuItem onSelect={onToggleAssistant}>
                        <Sparkles /> {assistantOpen ? t("Hide assistant") : t("Ask the assistant")}
                      </DropdownMenuItem>
                    )}
                    {phone && mode === "build" && (
                      <DropdownMenuItem onSelect={() => update({ name: randomName() })}>
                        <Dices /> {t("Random name")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={onExport}>
                      <Download /> {t("Export to a file")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setSharing(true)}>
                      <ImageDown /> {t("Share a picture")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setMode("sheet");
                        setTimeout(() => window.print(), 300);
                      }}
                    >
                      <Printer /> {t("Print the sheet")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() =>
                        openFlag({
                          kind: "character",
                          ref: c.id,
                          name: c.name,
                          detail: [
                            level > 0 ? t("Level {n}", { n: level }) : t("Not started"),
                            ...subtitle,
                            mode === "build" ? t("step: {step}", { step: visible.find((s) => s.id === current)?.title ?? "" }) : mode,
                          ].join(", "),
                          ruleset: c.ruleset,
                          snapshot: c,
                        })
                      }
                    >
                      <Flag /> {t("Report a mistake")}
                    </DropdownMenuItem>
                    {otherEditions.length > 0 && onShowOtherEditions && (
                      <DropdownMenuCheckboxItem checked={!!showOtherEditions} onCheckedChange={(on) => onShowOtherEditions(!!on)} onSelect={(e) => e.preventDefault()}>
                        {t("Show content from other editions")}
                      </DropdownMenuCheckboxItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                      <Trash2 /> {t("Delete character")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
          {phone && picture}
          {!phone && (
            <>
              <nav aria-label={t("View")} className="mt-5">
                {modeTabs}
              </nav>
              {todo.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode("build");
                    setStep(todo[0].section);
                  }}
                  className="mt-4 self-start rounded-md bg-gold-fill px-3 py-1.5 font-bold text-on-gold hover:brightness-95"
                >
                  {tn(todo.length, "{n} choice to make", "{n} choices to make")}
                </button>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                <Button className={ON_PANEL} aria-pressed={assistantOpen} aria-label={assistantOpen ? t("Hide assistant") : t("Ask the assistant")} onClick={onToggleAssistant}>
                  {t("Assistant")}
                </Button>
                <DropdownMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuTrigger asChild>
                        <Button aria-label={t("More actions")} className={cx("size-9 px-0", ON_PANEL)}>
                          <Ellipsis />
                        </Button>
                      </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>{t("More actions")}</TooltipContent>
                  </Tooltip>
                  <DropdownMenuContent align="end" className="w-56">
                    {phone && (
                      <DropdownMenuItem onSelect={onToggleAssistant}>
                        <Sparkles /> {assistantOpen ? t("Hide assistant") : t("Ask the assistant")}
                      </DropdownMenuItem>
                    )}
                    {phone && mode === "build" && (
                      <DropdownMenuItem onSelect={() => update({ name: randomName() })}>
                        <Dices /> {t("Random name")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={onExport}>
                      <Download /> {t("Export to a file")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setSharing(true)}>
                      <ImageDown /> {t("Share a picture")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setMode("sheet");
                        setTimeout(() => window.print(), 300);
                      }}
                    >
                      <Printer /> {t("Print the sheet")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() =>
                        openFlag({
                          kind: "character",
                          ref: c.id,
                          name: c.name,
                          detail: [
                            level > 0 ? t("Level {n}", { n: level }) : t("Not started"),
                            ...subtitle,
                            mode === "build" ? t("step: {step}", { step: visible.find((s) => s.id === current)?.title ?? "" }) : mode,
                          ].join(", "),
                          ruleset: c.ruleset,
                          snapshot: c,
                        })
                      }
                    >
                      <Flag /> {t("Report a mistake")}
                    </DropdownMenuItem>
                    {otherEditions.length > 0 && onShowOtherEditions && (
                      <DropdownMenuCheckboxItem checked={!!showOtherEditions} onCheckedChange={(on) => onShowOtherEditions(!!on)} onSelect={(e) => e.preventDefault()}>
                        {t("Show content from other editions")}
                      </DropdownMenuCheckboxItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                      <Trash2 /> {t("Delete character")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </>
          )}
        </header>
        {phone && (
          <nav
            {...characterLook(c, registry)}
            aria-label={t("View")}
            data-foot
            // In Play the dice button stands at the bar's right end.
            className={cx("panel no-print fixed inset-x-0 bottom-0 z-30 px-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]", mode === "play" && todo.length === 0 && "pr-[4.75rem]")}
          >
            {modeTabs}
          </nav>
        )}
        {!phone && (mode === "sheet" || mode === "notebook") && <Corner>{undoButton("corner")}</Corner>}
        {/* Room at the bottom so the dice button never covers the last buttons. */}
        <div
          className={cx(
            "flex min-w-0 flex-1 flex-col gap-4 px-4 pt-4 max-md:gap-3 md:px-6 md:pt-5 md:pb-5 print:p-0",
            mode === "play" && todo.length === 0 ? "max-md:pb-40 md:max-lg:pb-36 lg:min-h-0" : "max-md:pb-24 md:min-h-0",
          )}
        >
          {error && (
            <Note tone="error" onDismiss={() => setError(null)}>
              {error}
            </Note>
          )}
          {mode === "notebook" ? (
            <NotebookView character={c} campaign={campaign} registry={registry} onChange={onChange} />
          ) : mode === "play" && todo.length > 0 ? (
            <PlayGate
              todo={todo}
              sections={visible}
              onGo={(id) => {
                setMode("build");
                setStep(id);
              }}
            />
          ) : mode === "play" ? (
            <>
              <CombatBanner campaign={campaign} characterId={c.id}>
                {!isFrozen(c) && <BattleMapButton campaign={campaign} character={c} registry={registry} onChange={save} />}
              </CombatBanner>
              <ShownMapNotice campaign={campaign} characters={[c]} registry={registry} onChange={save} />
              {!isFrozen(c) && <PartyStrip c={c} campaign={campaign} registry={registry} onChange={save} />}
              {isFrozen(c) && (
                <Note tone="warn">
                  <span className="flex flex-wrap items-center gap-3">
                    {c.status === "dead" ? t("{name} died. Their sheet is kept as it was.", { name: c.name }) : t("{name} has retired. Their sheet is kept as it was.", { name: c.name })}
                    <Button size="sm" onClick={() => onChange(setStatus(c, "active"))}>
                      {t("Bring them back")}
                    </Button>
                  </span>
                </Note>
              )}
              <div inert={isFrozen(c)} className={cx("lg:min-h-0 lg:flex-1", isFrozen(c) && "pointer-events-none opacity-60")}>
                <PlayView
                  character={c}
                  registry={registry}
                  onChange={save}
                  campaign={campaign}
                  onBuild={(to) => {
                    setMode("build");
                    setStep(to);
                  }}
                />
              </div>
            </>
          ) : mode === "sheet" ? (
            // The sheet scrolls inside its own area below the banner.
            <div className="relative md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1 md:pb-20">
              {finished && (
                <Note tone="ok" className="mb-4">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="min-w-0 flex-1 basis-52">{t("Your character is ready. You can still change anything in Build.")}</span>
                    <Button size="sm" variant="primary" onClick={() => (setFinished(false), setMode("play"))}>
                      {t("Go to Play")} <ChevronRight />
                    </Button>
                  </span>
                </Note>
              )}
              <SheetView character={c} registry={registry} onChange={onChange} />
            </div>
          ) : (
            <div className="flex flex-col gap-4 md:min-h-0 md:flex-1">
              {/* Something to do, so it shows without opening the campaign's rules. */}
              {campaign && level > 0 && level < campaign.rules.startingLevel && (
                <p className="font-medium">
                  {t("The campaign starts at level {n}.", { n: campaign.rules.startingLevel })} {t("Level up in the Class step to reach it.")}
                </p>
              )}
              {/* Turned on from the ⋯ menu; while on, a reminder sits here with a way to turn it off. */}
              {showOtherEditions && otherEditions.length > 0 && onShowOtherEditions && (
                <div className={cx("flex flex-wrap items-center gap-3 rounded-lg border px-3 py-1.5", showOtherEditions ? "border-gold/60 bg-gold-wash/40" : "border-line")}>
                  <Switch id="other-editions" checked onCheckedChange={onShowOtherEditions} />
                  <label htmlFor="other-editions" className="min-w-0 flex-1 cursor-pointer">
                    <span className="font-medium">{t("Show content from other editions")}</span>
                    <span className={cx("block text-sm text-ink-soft", !showOtherEditions && "sr-only")}>
                      {showOtherEditions
                        ? campaign
                          ? t("Lists now also show {editions}, grouped by edition. Your GM has to approve anything you take from them.", { editions: otherEditions.join(", ") })
                          : t("Lists now also show {editions}, grouped by edition.", { editions: otherEditions.join(", ") })
                        : t("Off by default so the editions don't get mixed up. It turns off again when you leave this character.")}
                    </span>
                  </label>
                </div>
              )}
              {mixed.length > 0 && <MixNote mixed={mixed} campaign={campaign} characterId={c.id} />}
              <BuildSteps
                rules={campaign && <CampaignRules campaign={campaign} registry={registry} />}
                sections={visible}
                todo={todo}
                current={current}
                onStep={setStep}
                statusOf={statusOf}
                locksNext={locksWhenDone(current)}
                onDone={() => c.unfinished.includes(current) && save(doneWith(c, current))}
                undo={phone ? undefined : undoButton("row")}
                onFinish={() => {
                  if (c.unfinished.length > 0) save(doneWith(c));
                  setFinished(true);
                  setMode("sheet");
                }}
                action={
                  level === 0 && classes.length > 0 ? (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="gold" size="sm">
                          <Zap /> {t("Quick build")}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="flex w-80 flex-col gap-3">
                        <p className="text-sm text-ink-soft">{t("Pick a class. Weaver fills in the rest, and you can change all of it.")}</p>
                        <SelectBox
                          aria-label={t("Class for a quick start")}
                          placeholder={t("Choose a class…")}
                          value={quickClass}
                          onValueChange={setQuickClass}
                          options={classes.map((k) => ({ value: k.ref, label: txName(k) }))}
                        />
                        <Button variant="primary" disabled={!quickClass} onClick={() => run(() => quickStart(c, quickClass, registry))}>
                          {t("Build me a ready character")}
                        </Button>
                      </PopoverContent>
                    </Popover>
                  ) : undefined
                }
              />
            </div>
          )}
        </div>
      </div>
    </WorldRefsProvider>
  );
}

interface StepSection {
  id: SectionId;
  title: string;
  /** Under the title in the list of steps, when nothing is left to choose there (Appearance's nudge). */
  hint?: string;
  intro?: ReactNode;
  rules?: string[];
  /** Beside the title (the species step's campaign). */
  extra?: ReactNode;
  node: ReactNode;
}

/** A step's mark: its number while it waits for a choice, a tick once it's done, and a hole in the cloth until it can be opened. */
const stepMark = (st: string | undefined, open: boolean, n?: number) => (
  <span aria-hidden className={cx("grid size-6 shrink-0 place-items-center rounded-md text-sm font-bold", st === "todo" && open && "bg-gold-fill text-on-gold")}>
    {st === "todo" && open ? (n ?? "") : st === "done" ? <Check className="size-4.5 text-indigo" strokeWidth={3} /> : <span className="size-1 rounded-full bg-line-strong" />}
  </span>
);

/**
 * Build, one section at a time. The steps on the left show what's left to decide (gold) and
 * what's done; extras (equipment, adjustments, story) come after the steps.
 */
function BuildSteps({
  sections,
  todo,
  current,
  onStep,
  statusOf,
  action,
  rules,
  onDone,
  locksNext = false,
  onFinish,
  undo,
}: {
  /** The campaign's rules, beside the step's own. */
  rules?: ReactNode;
  /** The player goes on from the step: they're done with it. */
  onDone: () => void;
  /** Going on locks the step (the campaign's GM locks what's chosen). */
  locksNext?: boolean;
  /** The last step's button: the build is done (it can still be changed). */
  onFinish: () => void;
  /** The Undo button, where it isn't in the banner. */
  undo?: ReactNode;
  /** Something to offer in the step's header (Quick build for a new character). */
  action?: ReactNode;
  sections: StepSection[];
  todo: { id: string; section: string; label: string; remaining?: number }[];
  current: SectionId;
  onStep: (id: SectionId) => void;
  statusOf: (id: SectionId) => "todo" | "done" | undefined;
}) {
  const steps = sections.filter((s) => !EXTRAS.has(s.id));
  const extras = sections.filter((s) => EXTRAS.has(s.id));
  const order = [...steps, ...extras];
  const index = order.findIndex((s) => s.id === current);
  const sec = order[index];
  const prev = order[index - 1];
  const next = order[index + 1];
  const done = steps.filter((s) => statusOf(s.id) === "done").length;
  // One step at a time: steps after the first one with a choice still open are locked until it's made
  // (going back is always fine), and Next shows once this step's choices are made.
  const frontier = order.findIndex((s) => statusOf(s.id) === "todo");
  const reachable = (id: SectionId) => frontier < 0 || order.findIndex((s) => s.id === id) <= frontier;
  const stepDone = statusOf(current) !== "todo";
  const item = (s: StepSection, n?: number) => {
    const st = statusOf(s.id);
    const on = s.id === current;
    const open = reachable(s.id);
    const left = todo.filter((t) => t.section === s.id);
    return (
      <li key={s.id}>
        <button
          type="button"
          onClick={() => onStep(s.id)}
          disabled={!open}
          title={open ? undefined : t("Finish the steps before this one first")}
          aria-current={on ? "step" : undefined}
          className={cx(
            "relative flex w-full items-start gap-3 border-l-[3px] px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            on ? "border-ink" : cx("border-transparent", open && "hover:bg-sunken/70"),
          )}
        >
          <span className="mt-0.5">{stepMark(st, open, n)}</span>
          <span className="min-w-0">
            <span className={cx("block", on ? "font-bold" : "font-medium")}>{s.title}</span>
            {/* Only where the player can go: the steps after say nothing yet. */}
            {left.length > 0
              ? open && <span className="block text-xs text-ink-soft">{left.length === 1 ? left[0].label : tn(left.length, "{n} thing to choose", "{n} things to choose")}</span>
              : s.hint && <span className="block text-xs text-gold">{s.hint}</span>}
          </span>
        </button>
      </li>
    );
  };
  return (
    // Desktop: the steps on the left and the step on the right both fit the window; only their insides scroll.
    <div className="grid gap-4 md:min-h-0 md:flex-1 max-xl:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-6">
      <nav aria-label={t("Build steps")} className="no-print max-xl:flex max-xl:flex-col-reverse max-xl:gap-1.5 xl:min-h-0 xl:overflow-y-auto xl:pr-1">
        {/* Small screens: just a thin bar under the step button. */}
        <div className="mb-3 px-1 max-xl:mb-0 xl:px-3 xl:pt-3">
          <p className="sr-only">{done === steps.length ? t("All steps done") : t("{done} of {total} steps done", { done, total: steps.length })}</p>
          <Progress value={(done / Math.max(1, steps.length)) * 100} aria-label={t("Steps done")} className="h-1.5 bg-sunken max-xl:h-1 [&>div]:bg-gold-fill" />
        </div>
        {/* Small screens: the current step, and a button to the full list. */}
        <PhoneMenu
          className="border-b-0 xl:hidden"
          label={t("Build step")}
          all={t("All steps")}
          value={current}
          onPick={onStep}
          places={order.map((s) => {
            const st = statusOf(s.id);
            const n = steps.indexOf(s);
            return {
              id: s.id,
              label: s.title,
              disabled: !reachable(s.id),
              mark: stepMark(st, reachable(s.id), n >= 0 ? n + 1 : undefined),
              note: st === "todo" ? t("(to do)") : st === "done" ? t("(done)") : undefined,
            };
          })}
        />
        <ol className="hidden flex-col gap-1 xl:flex">
          {steps.map((s, i) => item(s, i + 1))}
          {extras.length > 0 && <li className="mt-3 px-3 text-xs font-bold text-ink-soft">{t("Extras")}</li>}
          {extras.map((s) => item(s))}
        </ol>
      </nav>
      {sec && (
        <section className="flex min-w-0 flex-col md:min-h-0" aria-labelledby={`step-${sec.id}`}>
          {/* Phones: the button above already names the step, so the header keeps only its buttons. */}
          <header className={cx("flex flex-wrap items-start gap-x-4 gap-y-2 pb-3 max-md:pb-2", !action && !sec.extra && !sec.rules && !rules && "max-md:sr-only")}>
            <div className="min-w-0 flex-1 max-md:basis-auto">
              <h3 id={`step-${sec.id}`} className="font-serif text-4xl leading-tight font-bold max-md:sr-only">
                {sec.title}
              </h3>
              <div className="flex flex-wrap items-baseline gap-x-3">
                {sec.intro && <p className="text-ink-soft max-md:hidden">{sec.intro}</p>}
                {sec.rules && <RuleNote names={sec.rules} label={t("How this works")} />}
                {rules}
              </div>
            </div>
            {sec.extra}
            {action}
          </header>
          {/* A step that fills it (a picker) doesn't scroll; a longer one does, here and nowhere inside. */}
          <div className="relative bg-surface py-1 md:flex md:min-h-0 md:flex-1 md:flex-col md:overflow-y-auto">{sec.node}</div>
          {/* At the end of the step; on phones it stays in reach just above the bottom bar. */}
          <footer
            data-foot
            className="no-print flex flex-wrap items-center gap-2 pt-3 max-md:bg-surface max-md:sticky max-md:bottom-[calc(var(--bottom-bar)+env(safe-area-inset-bottom))] max-md:z-20 max-md:py-2"
          >
            {prev ? (
              <Button onClick={() => onStep(prev.id)} aria-label={t("Back: {step}", { step: prev.title })}>
                <ChevronLeft /> <span className="max-sm:hidden">{t("Back")}</span>
              </Button>
            ) : (
              <span />
            )}
            {undo}
            {!stepDone && (
              // What's still missing here, where Next will appear.
              <p className="ml-auto text-right text-sm text-ink-soft">
                {(() => {
                  const left = todo.filter((x) => x.section === current);
                  return left.length === 1 ? left[0].label : tn(left.length, "{n} thing to choose", "{n} things to choose");
                })()}
              </p>
            )}
            {locksNext && (
              <p className="ml-auto flex min-w-0 items-center gap-1.5 text-sm leading-tight text-ink-soft max-sm:order-first max-sm:w-full max-sm:justify-end">
                <Lock aria-hidden className="size-4 shrink-0" /> {t("Locks when you go on")}
              </p>
            )}
            {stepDone && next && (
              <Button
                variant="primary"
                className={cx("ml-auto min-w-0 shrink", locksNext && "sm:ml-0")}
                onClick={() => {
                  onDone();
                  onStep(next.id);
                }}
              >
                {t("Next: {step}", { step: next.title })} <ChevronRight />
              </Button>
            )}
            {stepDone && !next && (
              <Button variant="primary" className={cx("ml-auto min-w-0 shrink", locksNext && "sm:ml-0")} onClick={onFinish} title={t("You can still change anything later.")}>
                <Check /> {t("Finish build")}
              </Button>
            )}
          </footer>
        </section>
      )}
    </div>
  );
}

/**
 * Play needs a finished character: until every required choice is made, the Play tab explains what's
 * left and links straight to each step.
 */
function PlayGate({ todo, sections, onGo }: { todo: { id: string; section: string; label: string; remaining?: number }[]; sections: StepSection[]; onGo: (id: SectionId) => void }) {
  const steps = sections.filter((s) => todo.some((t) => t.section === s.id));
  return (
    <div className="mx-auto mt-4 w-full max-w-2xl rounded-xl border border-gold/50 bg-surface p-6 shadow-xs">
      <span aria-hidden className="mb-3 grid size-11 place-items-center rounded-full bg-gold-wash text-gold">
        <Lock className="size-5" />
      </span>
      <h3 className="font-serif text-3xl font-bold">{t("Finish your character first")}</h3>
      <p className="mt-1 text-lg text-ink-soft">
        {tn(todo.length, "Play uses everything you choose in Build, so it opens once this choice is made.", "Play uses everything you choose in Build, so it opens once these {n} choices are made.")}
      </p>
      <ul className="mt-5 flex flex-col gap-3">
        {steps.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line p-3">
            <div className="min-w-0 flex-1 basis-32">
              <p className="font-medium">{s.title}</p>
              <ul className="text-sm text-ink-soft">
                {todo
                  .filter((x) => x.section === s.id)
                  .map((x) => (
                    <li key={x.id}>
                      {x.label}
                      {x.remaining ? ` ${t("({n} left)", { n: x.remaining })}` : ""}
                    </li>
                  ))}
              </ul>
            </div>
            <Button variant="primary" onClick={() => onGo(s.id)}>
              {t("Go to {step}", { step: s.title })} <ChevronRight />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Entries from other editions this character uses, and (in a campaign) what the GM decided. */
function MixNote({ mixed, campaign, characterId }: { mixed: MixedEntry[]; campaign?: Campaign; characterId: string }) {
  const declined = campaign ? mixed.filter((m) => mixStatus(campaign.mixes, characterId, m.ref) === "declined") : [];
  return (
    <Note tone={declined.length ? "error" : "warn"} title={t("Mixed editions")}>
      <ul className="flex flex-col gap-0.5">
        {mixed.map((m) => {
          const st = campaign ? mixStatus(campaign.mixes, characterId, m.ref) : undefined;
          return (
            <li key={m.ref} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{m.name}</span>
              <span className="text-sm text-ink-soft">{t(rulesetDef(m.ruleset).name)}</span>
              {st === "pending" && <span className="text-sm">{t("waiting for your GM")}</span>}
              {st === "approved" && <span className="text-sm text-indigo">{t("approved by your GM")}</span>}
              {st === "declined" && <span className="text-sm font-medium text-madder">{t("declined by your GM: choose something else")}</span>}
            </li>
          );
        })}
      </ul>
    </Note>
  );
}

/** While building in a campaign: what the GM set, so the player doesn't have to look it up. */
function CampaignRules({ campaign: k, registry }: { campaign: Campaign; registry: ContentRegistry }) {
  const r = k.rules;
  const books = r.allowedPacks.length ? [t("the core rules"), ...r.allowedPacks.map((id) => r.packNames[id] ?? id)].join(", ") : t("every pack you have");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="text-sm font-medium whitespace-nowrap text-indigo underline-offset-4 hover:underline">
          {t("Campaign rules")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t("Campaign rules")} className="max-h-[60dvh] w-[26rem] gap-2 overflow-y-auto p-4 text-sm">
        <p className="font-serif text-base font-bold">{k.name}</p>
        <p>
          {t("Books: {books}.", { books })} {r.startingLevel > 1 && t("The campaign starts at level {n}.", { n: r.startingLevel })}
        </p>
        {contentRulesText(r.entries, registry).map((x) => (
          <p key={x.rule}>{t("{title}: {names}.", { title: x.title, names: x.names })}</p>
        ))}
        {(r.hpMethods.length > 0 || r.encumbrance) && (
          <p>
            {r.hpMethods.length > 0 && t("Hit points at later levels: {methods}.", { methods: r.hpMethods.map((m) => t(HP_METHOD_NAMES[m])).join(", ") })}{" "}
            {r.encumbrance && t("Carrying weight: {rule}.", { rule: t(ENCUMBRANCE_NAMES[r.encumbrance]) })}
          </p>
        )}
        {r.startingLanguages.length > 0 && <p>{t("Starting languages also allowed: {kinds}.", { kinds: list(r.startingLanguages.map(categoryName)) })}</p>}
        {r.houseRules.trim() && (
          <>
            <p className="font-bold">{t("House rules")}</p>
            <Written text={r.houseRules} className="font-serif" />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * A campaign character's place in its world: where they spent their background (where they are now lives
 * in the Notebook). Places come from the campaign's world (what this device can see of it); the name is
 * kept too, so the sheet says it even without the world.
 */
function CampaignStory({ c, campaign, registry, onChange }: { c: Character; campaign: Campaign; registry: ContentRegistry; onChange: (story: Character["story"]) => void }) {
  const entries = campaign.lore.entries;
  const places = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  const label = (id: string) => {
    const e = entries.find((x) => x.id === id);
    const up = e?.parentId ? entries.find((x) => x.id === e.parentId)?.name : undefined;
    return e ? (up ? `${e.name}, ${up}` : e.name) : "";
  };
  const placeOptions = [{ value: NO_PLACE, label: t("Not set") }, ...places.map((e) => ({ value: e.id, label: label(e.id) || t("Untitled") }))];
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <h4 className="font-serif text-lg font-bold">{t("In {campaign}", { campaign: campaign.name })}</h4>
      <label className="flex max-w-md flex-col gap-1">
        <span className="text-sm font-medium">{t("Background spent in")}</span>
        <SelectBox
          aria-label={t("Background spent in")}
          value={c.story.backgroundPlace?.entryId ?? NO_PLACE}
          onValueChange={(v) => {
            const { backgroundPlace: _old, ...rest } = c.story;
            const e = entries.find((x) => x.id === v);
            onChange(e ? { ...rest, backgroundPlace: backgroundPlaceAt(entries, e) } : rest);
          }}
          options={placeOptions}
        />
      </label>
      {c.story.backgroundPlace?.language && (
        <p className="text-sm">{t("They speak {language}, the language of that place.", { language: languageName(registry, c.story.backgroundPlace.language) })}</p>
      )}
      <p className="text-sm text-ink-soft">{t("Where they are now, and what they're doing, is in the Notebook.")}</p>
    </section>
  );
}
const NO_PLACE = "__none__";
