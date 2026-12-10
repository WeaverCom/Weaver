import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eraser, SendHorizontal, Square, X } from "lucide-react";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { applyProposal, describeProposal, proposalKey, proposalPreview, type Proposal } from "../agent/apply";
import { providers } from "../agent/providers";
import type { AssistantSession, ProviderSettings } from "../agent/types";
import { db, type StoredChat } from "../storage/db";
import { Button, cx, inputClass, Note } from "./kit";
import { ask } from "./confirm";
import { msg, t } from "@/i18n";
import { tr } from "@/i18n/rich";
import { Companion } from "./Companion";
import { Markdown } from "./Markdown";

interface Props {
  character: Character;
  registry: ContentRegistry;
  settings: ProviderSettings | undefined;
  /** Saves the character (used when the player applies a proposal). */
  onChange: (c: Character) => void;
  onClose: () => void;
}

type Line = StoredChat["transcript"][number];

const SUGGESTIONS = [msg("What should I decide next, and what do you recommend?"), msg("Explain my class features in simple terms."), msg("Which subclass fits my story best?")];

export function AssistantPanel({ character, registry, settings, onChange, onClose }: Props) {
  const characterRef = useRef(character);
  useEffect(() => {
    characterRef.current = character;
  }, [character]);

  const [lines, setLines] = useState<Line[]>([]);
  const [saved, setSaved] = useState<StoredChat | null | undefined>(undefined);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Load this character's saved conversation.
  useEffect(() => {
    let live = true;
    db.getChat(character.id).then((chat) => {
      if (!live) return;
      setSaved(chat ?? null);
      setLines(chat?.transcript ?? []);
    });
    return () => {
      live = false;
    };
  }, [character.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recreate only when the provider settings or the character change; history is restored from storage
  const session = useMemo<AssistantSession | null>(() => {
    if (!settings?.apiKey || !settings.model || saved === undefined) return null;
    const native = saved && saved.provider === settings.provider ? saved.native : undefined;
    return providers[settings.provider].createSession(
      settings,
      { getCharacter: () => characterRef.current, registry, propose: (p) => setProposals((ps) => [...ps.filter((x) => proposalKey(x) !== proposalKey(p)), p]) },
      native,
    );
  }, [settings, registry, character.id, saved === undefined]);

  async function persist(transcript: Line[]) {
    if (!session || !settings) return;
    await db.saveChat(character.id, { provider: settings.provider, native: session.history(), transcript });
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
            push({ role: "status", text: e.name === "propose_choice" ? t("Preparing a change for you to review…") : t("Looking up: {what}", { what: e.name }) });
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

  async function apply(p: Proposal) {
    const label = describeProposal(p, registry, characterRef.current);
    const preview = proposalPreview(p);
    const body = [p.reason, preview].filter(Boolean).join("\n\n");
    if (!(await ask({ title: `${label}?`, body, action: t("Apply change") }))) return;
    try {
      onChange(applyProposal(characterRef.current, registry, p));
      setProposals((ps) => ps.filter((x) => x !== p));
      setApplyError(null);
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : String(e));
    }
  }

  async function clear() {
    if (!(await ask({ title: t("Clear this conversation?"), body: t("The assistant forgets everything said about this character so far."), action: t("Clear conversation"), danger: true }))) return;
    await db.deleteChat(character.id);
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
            <p className="truncate text-sm text-ink-soft">{busy ? (talking ? t("Talking…") : t("Thinking…")) : t("Helping with {name}", { name: character.name })}</p>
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
                <p>
                  {tr(
                    "The assistant explains rules and recommends choices for {name}, based on the character's mechanics and story. It can also propose changes, like leveling up, editing story notes or adding items, but nothing changes until you review and apply each one.",
                    {
                      name: <strong>{character.name}</strong>,
                    },
                  )}
                </p>
                <p className="mt-2 text-ink-soft">
                  {settings?.provider === "openai" && !settings.model
                    ? t("It's optional and uses your own API key and a model name. Add them in Settings.")
                    : t("It's optional and uses your own API key. Add it in Settings.")}
                </p>
                <p className="mt-2 text-sm text-ink-soft">
                  {t(
                    "Replies come from the AI model you chose, not from Weaver or a person. They can be wrong or unsuitable, so check the rulebook when it matters. Weaver doesn't filter them; your provider's terms apply.",
                  )}
                </p>
              </SpeechBubble>
            </div>
          ) : (
            <>
              {lines.length === 0 && (
                <div className="flex flex-col items-center gap-5 py-8">
                  <Companion className="size-32" />
                  <SpeechBubble className="max-w-xl">
                    <p>{t("Ask anything about this character, or start with one of these:")}</p>
                    <p className="mt-2 text-sm text-ink-soft">
                      {t(
                        "Replies come from the AI model you chose, not from Weaver or a person. They can be wrong or unsuitable, so check the rulebook when it matters. Weaver doesn't filter them; your provider's terms apply.",
                      )}
                    </p>
                  </SpeechBubble>
                  <div className="flex max-w-xl flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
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
                  {proposals.map((p) => (
                    <div key={proposalKey(p)} className="rounded-xl border border-gold/60 bg-gold-wash p-3">
                      <p className="font-bold">{describeProposal(p, registry, character)}</p>
                      {p.reason && <p className="mt-1 text-sm">{p.reason}</p>}
                      {proposalPreview(p) && <p className="mt-2 max-h-40 overflow-y-auto rounded border border-line bg-surface px-2 py-1 text-sm whitespace-pre-wrap">{proposalPreview(p)}</p>}
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="primary" onClick={() => apply(p)}>
                          {t("Apply to character")}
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
              placeholder={t("Ask about this character…")}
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
