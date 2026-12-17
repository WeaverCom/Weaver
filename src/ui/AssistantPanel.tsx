import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eraser, SendHorizontal, Square, X } from "lucide-react";
import { totalLevel, type Character } from "../core/character";
import { LOCKED_SECTIONS, lockedSections, type Campaign } from "../core/campaign";
import { choicesToMake } from "../core/mixing";
import { isFrozen, levelUpAllowed } from "../core/progress";
import type { ContentRegistry } from "../core/registry";
import type { Pack } from "../core/schema";
import { applyProposal, campaignBlock, describeProposal, Proposal, proposalKey, proposalPreview } from "../agent/apply";
import { applyPackChange, describePackChange, PackChange, packChangeKey, packChangePreview, WORKSHOP_PROMPT, workshopTools } from "../agent/workshop";
import { providers } from "../agent/providers";
import type { AssistantContext, AssistantSession, ProviderSettings } from "../agent/types";
import { db, type StoredChat, type StoredPack } from "../storage/db";
import { Button, cx, inputClass, Note } from "./kit";
import { ask } from "./confirm";
import { msg, t } from "@/i18n";
import { tr } from "@/i18n/rich";
import { Companion } from "./Companion";
import { Markdown } from "./Markdown";

type Line = StoredChat["transcript"][number];

/**
 * What one assistant is about: where its conversation is saved, what it says before the first message,
 * its tools and instructions, and how its proposals are shown and applied. The chat itself is shared.
 */
export interface ChatScope<P> {
  chatId: string;
  /** Under the title: "Helping with Tess", "Helping in the Workshop". */
  subtitle: string;
  /** Before an API key is set: what it does. */
  intro: ReactNode;
  /** Above the first suggestions. */
  welcome: string;
  suggestions: string[];
  placeholder: string;
  context: Omit<AssistantContext, "propose" | "pendingPacks">;
  /** Proposals of this assistant (anything else the model sends is ignored). */
  accepts: (p: unknown) => p is P;
  key: (p: P) => string;
  /** The card's title; `all` is every proposal waiting, for names of things proposed but not made yet. */
  title: (p: P, all: P[]) => string;
  reason: (p: P) => string;
  preview: (p: P) => string | undefined;
  /** Applies one; throws with a plain reason when it can't. */
  apply: (p: P) => void | Promise<void>;
  applyLabel: string;
  /** Workshop: packs as they'd be with these proposals applied, so later proposals can build on earlier ones. */
  pending?: (ps: P[]) => Pack[];
  /** What to show while a tool runs. */
  toolStatus: (name: string) => string;
}

const SUGGESTIONS = [msg("What should I decide next, and what do you recommend?"), msg("Explain my class features in simple terms."), msg("Which subclass fits my story best?")];
const WORKSHOP_SUGGESTIONS = [msg("Help me make a new subclass for a 5e class."), msg("Set up a ruleset of my own from a simple game system."), msg("Check my pack and fix its problems.")];

const DISCLAIMER = msg(
  "Replies come from the AI model you chose, not from Weaver or a person. They can be wrong or unsuitable, so check the rulebook when it matters. Weaver doesn't filter them; your provider's terms apply.",
);

/** The character assistant. */
export function AssistantPanel({
  character,
  registry,
  settings,
  campaign,
  onChange,
  onClose,
}: {
  character: Character;
  registry: ContentRegistry;
  settings: ProviderSettings | undefined;
  /** The character's campaign: its GM's lock and level-up approvals hold for the assistant too. */
  campaign?: Campaign;
  /** Saves the character (used when the player applies a proposal). */
  onChange: (c: Character) => void;
  onClose: () => void;
}) {
  const characterRef = useRef(character);
  characterRef.current = character;
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;
  const scope = useMemo<ChatScope<Proposal>>(() => {
    /** The same rules the builder enforces: no changing locked decisions, no level the GM hasn't approved. */
    const blocked = (p: Proposal) => {
      const c = characterRef.current;
      const k = campaignRef.current;
      const open = choicesToMake(c, registry, k).map((x) => x.section);
      const locked: ReadonlySet<string> = isFrozen(c) ? new Set<string>(LOCKED_SECTIONS) : lockedSections(k, c.id, totalLevel(c), open);
      return campaignBlock(p, locked, levelUpAllowed(k, c));
    };
    return {
      chatId: character.id,
      subtitle: t("Helping with {name}", { name: character.name }),
      intro: tr(
        "The assistant explains rules and recommends choices for {name}, based on the character's mechanics and story. It can also propose changes, like leveling up, editing story notes or adding items, but nothing changes until you review and apply each one.",
        { name: <strong>{character.name}</strong> },
      ),
      welcome: t("Ask anything about this character, or start with one of these:"),
      suggestions: SUGGESTIONS,
      placeholder: t("Ask about this character…"),
      context: { getCharacter: () => characterRef.current, registry, blocked },
      accepts: (p): p is Proposal => Proposal.safeParse(p).success,
      key: proposalKey,
      title: (p) => describeProposal(p, registry, characterRef.current),
      reason: (p) => p.reason,
      preview: proposalPreview,
      apply: (p) => {
        const why = blocked(p);
        if (why === "locked") throw new Error(t("Your GM locked this choice. Ask them to unlock the character to change it."));
        if (why === "level-up") throw new Error(t("Your GM hasn't approved your next level yet."));
        onChange(applyProposal(characterRef.current, registry, p));
      },
      applyLabel: t("Apply to character"),
      toolStatus: (name) => (name === "propose_choice" ? t("Preparing a change for you to review…") : t("Looking up: {what}", { what: name })),
    };
  }, [character.id, character.name, registry, onChange]);
  return <ChatPanel scope={scope} settings={settings} onClose={onClose} />;
}

/** The packs with one replaced (or added) as the person's own. */
function overlay(list: StoredPack[], pack: Pack): StoredPack[] {
  const old = list.find((x) => x.pack.manifest.id === pack.manifest.id);
  const stored: StoredPack = { pack, sha256: "authored", enabled: old?.enabled ?? true, source: "authored", importedAt: new Date().toISOString() };
  return [...list.filter((x) => x.pack.manifest.id !== pack.manifest.id), stored];
}

/** The Workshop assistant: helps write packs and rulesets, and proposes changes to the person's own packs. */
export function WorkshopAssistant({
  packs,
  registry,
  settings,
  onSave,
  onClose,
}: {
  packs: StoredPack[];
  registry: ContentRegistry;
  settings: ProviderSettings | undefined;
  onSave: (p: Pack) => Promise<void>;
  onClose: () => void;
}) {
  // The packs as of the last change applied here (the app's copy catches up a moment later).
  const packsRef = useRef(packs);
  packsRef.current = packs;
  const scope = useMemo<ChatScope<PackChange>>(
    () => ({
      chatId: "workshop",
      subtitle: t("Helping in the Workshop"),
      intro: t(
        "The assistant helps you design packs and rulesets: it reads your packs, knows the exact format of every kind of entry, and proposes new packs, rulesets and entries. Nothing changes until you review and apply each one, and only your own Workshop packs can be changed.",
      ),
      welcome: t("Tell it what you want to make, or start with one of these:"),
      suggestions: WORKSHOP_SUGGESTIONS,
      placeholder: t("Describe what you want to make…"),
      context: { registry, workshop: { getPacks: () => packsRef.current }, tools: workshopTools, system: WORKSHOP_PROMPT },
      accepts: (p): p is PackChange => PackChange.safeParse(p).success && typeof (p as { packId?: unknown }).packId === "string",
      key: packChangeKey,
      title: (p, all) => {
        // A pack proposed earlier in the chat (not made yet) is named by its proposal.
        const made = new Set(packsRef.current.map((x) => x.pack.manifest.id));
        const proposed = all
          .filter((x) => (x.kind === "create-pack" || x.kind === "create-ruleset") && !made.has(x.packId))
          .flatMap((x) => {
            try {
              return [applyPackChange(packsRef.current, x)];
            } catch {
              return [];
            }
          });
        return describePackChange(p, proposed.reduce(overlay, packsRef.current));
      },
      reason: (p) => p.reason,
      preview: packChangePreview,
      apply: async (p) => {
        const next = applyPackChange(packsRef.current, p);
        await onSave(next);
        packsRef.current = overlay(packsRef.current, next);
      },
      applyLabel: t("Apply"),
      pending: (ps) => {
        let list = packsRef.current;
        const out = new Map<string, Pack>();
        for (const p of ps) {
          try {
            const next = applyPackChange(list, p);
            list = overlay(list, next);
            out.set(next.manifest.id, next);
          } catch {
            // a proposal that no longer applies is skipped
          }
        }
        return [...out.values()];
      },
      toolStatus: (name) => (name === "propose_pack_change" ? t("Preparing a change for you to review…") : t("Looking up: {what}", { what: name })),
    }),
    [registry, onSave],
  );
  return <ChatPanel scope={scope} settings={settings} onClose={onClose} />;
}

function ChatPanel<P>({ scope, settings, onClose }: { scope: ChatScope<P>; settings: ProviderSettings | undefined; onClose: () => void }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [saved, setSaved] = useState<StoredChat | null | undefined>(undefined);
  const [proposals, setProposals] = useState<P[]>([]);
  const proposalsRef = useRef(proposals);
  proposalsRef.current = proposals;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Load this assistant's saved conversation.
  useEffect(() => {
    let live = true;
    db.getChat(scope.chatId).then((chat) => {
      if (!live) return;
      setSaved(chat ?? null);
      setLines(chat?.transcript ?? []);
    });
    return () => {
      live = false;
    };
  }, [scope.chatId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recreate only when the provider settings or the subject change; history is restored from storage
  const session = useMemo<AssistantSession | null>(() => {
    if (!settings?.apiKey || !settings.model || saved === undefined) return null;
    const native = saved && saved.provider === settings.provider ? saved.native : undefined;
    const s = scopeRef.current;
    return providers[settings.provider].createSession(
      settings,
      {
        ...s.context,
        propose: (p) => {
          const sc = scopeRef.current;
          if (sc.accepts(p)) setProposals((ps) => [...ps.filter((x) => sc.key(x) !== sc.key(p)), p]);
        },
        ...(s.pending ? { pendingPacks: () => scopeRef.current.pending?.(proposalsRef.current) ?? [] } : {}),
      },
      native,
    );
  }, [settings, scope.chatId, saved === undefined]);

  async function persist(transcript: Line[]) {
    if (!session || !settings) return;
    await db.saveChat(scope.chatId, { provider: settings.provider, native: session.history(), transcript });
  }

  async function send(text: string) {
    if (!session || !text.trim() || busy) return;
    setInput("");
    setBusy(true);
    setApplyError(null);
    let transcript: Line[] = [...lines, { role: "user", text }];
    setLines(transcript);
    // Streamed text goes into the last assistant line; a finished turn starts a new one.
    let streaming = false;
    const push = (line: Line) => {
      transcript = [...transcript, line];
      setLines(transcript);
    };
    abortRef.current = new AbortController();
    try {
      await session.ask(
        text,
        (e) => {
          if (e.type === "delta") {
            if (!streaming) {
              push({ role: "assistant", text: "" });
              streaming = true;
            }
            const last = transcript[transcript.length - 1];
            transcript = [...transcript.slice(0, -1), { ...last, text: last.text + e.text }];
            setLines(transcript);
          } else if (e.type === "turn-end") {
            streaming = false;
          } else if (e.type === "tool") {
            push({ role: "status", text: scopeRef.current.toolStatus(e.name) });
          }
        },
        abortRef.current.signal,
      );
    } catch (e) {
      push({ role: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      // Drop empty assistant blocks (turns that were only tool calls).
      transcript = transcript.filter((l) => !(l.role === "assistant" && !l.text.trim()));
      setLines(transcript);
      setBusy(false);
      await persist(transcript);
    }
  }

  async function apply(p: P) {
    const label = scope.title(p, proposalsRef.current);
    const preview = scope.preview(p);
    const body = [scope.reason(p), preview].filter(Boolean).join("\n\n");
    if (!(await ask({ title: `${label}?`, body, action: t("Apply change") }))) return;
    try {
      await scope.apply(p);
      setProposals((ps) => ps.filter((x) => x !== p));
      setApplyError(null);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    }
  }

  /** Applies every waiting proposal, in order, after one confirmation. Stops at the first that can't apply. */
  async function applyAll() {
    const list = proposalsRef.current;
    if (!(await ask({ title: t("Apply all {n} changes?", { n: list.length }), body: list.map((p) => `• ${scope.title(p, proposalsRef.current)}`).join("\n"), action: t("Apply all") }))) return;
    for (const p of list) {
      try {
        await scope.apply(p);
        setProposals((ps) => ps.filter((x) => x !== p));
      } catch (e) {
        setApplyError(`${scope.title(p, proposalsRef.current)}: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
    }
    setApplyError(null);
  }

  async function clear() {
    if (!(await ask({ title: t("Clear this conversation?"), body: t("The assistant forgets everything said about this character so far."), action: t("Clear conversation"), danger: true }))) return;
    await db.deleteChat(scope.chatId);
    setSaved(null);
    setLines([]);
    setProposals([]);
  }

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Follow the conversation as it streams, unless the player scrolled up to reread.
  const pinned = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new lines, a reply starting and new proposals are the triggers to scroll
  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines, busy, proposals]);
  // Escape closes; focus goes to the message box on open.
  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=alertdialog],[role=dialog]") && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // The message box grows with what is typed, up to a limit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is typed (input) is the trigger to resize
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const talking = busy && lines[lines.length - 1]?.role === "assistant";
  const waiting = busy && !talking;

  return (
    <section aria-label={t("Assistant")} className="no-print fixed inset-0 z-50 flex flex-col bg-ground">
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <Companion talking={busy} className="size-11" />
          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-xl leading-tight font-bold">{t("Assistant")}</h2>
            <p className="truncate text-sm text-ink-soft">{busy ? (talking ? t("Talking…") : t("Thinking…")) : scope.subtitle}</p>
          </div>
          {lines.length > 0 && (
            <Button size="sm" variant="quiet" onClick={clear} disabled={busy}>
              <Eraser /> <span className="max-sm:sr-only">{t("Clear chat")}</span>
            </Button>
          )}
          <Button size="sm" variant="quiet" onClick={onClose} aria-label={t("Close the assistant")}>
            <X /> <span className="max-sm:sr-only">{t("Close")}</span>
          </Button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6" aria-live="polite">
          {!session ? (
            <div className="flex flex-col items-center gap-5 py-10 text-center">
              <Companion className="size-32" />
              <SpeechBubble className="max-w-xl text-left">
                <p>{scope.intro}</p>
                <p className="mt-2 text-ink-soft">
                  {settings?.provider === "openai" && !settings.model
                    ? t("It's optional and uses your own API key and a model name. Add them in Settings.")
                    : t("It's optional and uses your own API key. Add it in Settings.")}
                </p>
                <p className="mt-2 text-sm text-ink-soft">{t(DISCLAIMER)}</p>
              </SpeechBubble>
            </div>
          ) : (
            <>
              {lines.length === 0 && (
                <div className="flex flex-col items-center gap-5 py-8">
                  <Companion className="size-32" />
                  <SpeechBubble className="max-w-xl">
                    <p>{scope.welcome}</p>
                    <p className="mt-2 text-sm text-ink-soft">{t(DISCLAIMER)}</p>
                  </SpeechBubble>
                  <div className="flex max-w-xl flex-wrap justify-center gap-2">
                    {scope.suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(t(s))}
                        className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-left text-sm transition-colors hover:border-indigo hover:text-indigo"
                      >
                        {t(s)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {lines
                .map((l, i) => {
                  if (l.role === "user")
                    return (
                      <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-indigo px-4 py-2.5 whitespace-pre-wrap text-on-indigo">
                        {l.text}
                      </div>
                    );
                  if (l.role === "status")
                    return (
                      <p key={i} className="pl-14 text-sm text-ink-soft italic">
                        {l.text}
                      </p>
                    );
                  if (l.role === "error")
                    return (
                      <Note key={i} tone="error" className="ml-14">
                        {l.text}
                      </Note>
                    );
                  // The companion shows beside the first of its bubbles in a row.
                  const prev = lines
                    .slice(0, i)
                    .reverse()
                    .find((x) => x.role !== "status");
                  const first = prev?.role !== "assistant";
                  const live = busy && i === lines.length - 1;
                  return (
                    <div key={i} className="flex items-end gap-3">
                      {first ? <Companion talking={live} className="size-11" /> : <span className="w-11 shrink-0" />}
                      {/* Markdown is rendered to elements, never HTML: replies can quote pack content. */}
                      <SpeechBubble tail={first} className="max-w-[85%] min-w-0">
                        <Markdown text={l.text} />
                      </SpeechBubble>
                    </div>
                  );
                })
                .concat(
                  // Keyed as the next line, so the companion that waits is the one that then speaks.
                  waiting
                    ? [
                        <div key={lines.length} className="flex items-end gap-3">
                          <Companion talking className="size-11" />
                          <SpeechBubble tail aria-label={t("Thinking…")}>
                            <span className="flex h-6 items-center gap-1.5">
                              {[0, 1, 2].map((d) => (
                                <span key={d} className="typing-dot size-2 rounded-full bg-ink-soft" style={{ animationDelay: `${d * 0.15}s` }} />
                              ))}
                            </span>
                          </SpeechBubble>
                        </div>,
                      ]
                    : [],
                )}
              {proposals.length > 0 && (
                <div className="ml-14 flex flex-col gap-2">
                  {proposals.length > 1 && (
                    <div className="flex justify-end">
                      <Button size="sm" variant="primary" onClick={applyAll}>
                        {t("Apply all {n}", { n: proposals.length })}
                      </Button>
                    </div>
                  )}
                  {proposals.map((p) => (
                    <div key={scope.key(p)} className="rounded-xl border border-gold/60 bg-gold-wash p-3">
                      <p className="font-bold">{scope.title(p, proposalsRef.current)}</p>
                      {scope.reason(p) && <p className="mt-1 text-sm">{scope.reason(p)}</p>}
                      {scope.preview(p) && <PreviewText text={scope.preview(p)!} />}
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="primary" onClick={() => apply(p)}>
                          {scope.applyLabel}
                        </Button>
                        <Button size="sm" variant="quiet" onClick={() => setProposals((ps) => ps.filter((x) => x !== p))}>
                          {t("Dismiss")}
                        </Button>
                      </div>
                    </div>
                  ))}
                  {applyError && <Note tone="error">{applyError}</Note>}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {session && (
        <footer className="border-t border-line bg-surface/80 backdrop-blur">
          <form
            className="mx-auto flex max-w-3xl items-end gap-2 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              pinned.current = true;
              send(input);
            }}
          >
            <textarea
              ref={inputRef}
              rows={1}
              className={cx(inputClass, "max-h-[200px] min-h-10 resize-none py-2 leading-normal")}
              value={input}
              aria-label={t("Message")}
              placeholder={scope.placeholder}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter adds a line. Not mid-composition (accents, IMEs).
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            {busy ? (
              <Button onClick={() => abortRef.current?.abort()} aria-label={t("Stop")}>
                <Square /> <span className="max-sm:sr-only">{t("Stop")}</span>
              </Button>
            ) : (
              <Button variant="primary" type="submit" disabled={!input.trim()} aria-label={t("Send")}>
                <SendHorizontal /> <span className="max-sm:sr-only">{t("Send")}</span>
              </Button>
            )}
          </form>
          <p className="mx-auto max-w-3xl px-4 pb-2 text-xs text-ink-soft">{t("AI replies can be wrong. Check the rulebook when it matters.")}</p>
        </footer>
      )}
    </section>
  );
}

/** A rounded speech bubble; `tail` gives it a corner pointing at the companion on its left. */
function SpeechBubble({ tail, className, children, ...rest }: { tail?: boolean; className?: string; children: ReactNode; "aria-label"?: string }) {
  return (
    <div {...rest} className={cx("rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm", tail && "rounded-bl-sm", className)}>
      {children}
    </div>
  );
}

/** A proposal's text: its first lines, and the rest on demand (not a box that scrolls inside the panel). */
function PreviewText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.split("\n").length > 6 || text.length > 480;
  return (
    <div className="mt-2 rounded border border-line bg-surface px-2 py-1 text-sm">
      <p className={cx("whitespace-pre-wrap", long && !open && "line-clamp-6")}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-sm font-medium text-indigo hover:underline">
          {open ? t("Show less") : t("Read more")}
        </button>
      )}
    </div>
  );
}
