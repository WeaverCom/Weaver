import { useEffect, useMemo, useRef, useState } from "react";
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

interface Props {
  character: Character;
  registry: ContentRegistry;
  settings: ProviderSettings | undefined;
  /** Saves the character (used when the player applies a proposal). */
  onChange: (c: Character) => void;
  onClose: () => void;
}

type Line = StoredChat["transcript"][number];

const SUGGESTIONS = [
  msg("What should I decide next, and what do you recommend?"),
  msg("Explain my class features in simple terms."),
  msg("Which subclass fits my story best?"),
];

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

  const session = useMemo<AssistantSession | null>(() => {
    if (!settings?.apiKey || !settings.model || saved === undefined) return null;
    const native = saved && saved.provider === settings.provider ? saved.native : undefined;
    return providers[settings.provider].createSession(
      settings,
      { getCharacter: () => characterRef.current, registry, propose: (p) => setProposals((ps) => [...ps.filter((x) => proposalKey(x) !== proposalKey(p)), p]) },
      native,
    );
    // Recreate only when the provider settings or character change; history is restored from storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return (
    <aside aria-label={t("Assistant")} className="no-print flex h-full flex-col gap-3 bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-xl font-bold">{t("Assistant")}</h2>
        <div className="flex items-center gap-1">
          {lines.length > 0 && (
            <Button size="sm" variant="quiet" onClick={clear} disabled={busy}>{t("Clear chat")}</Button>
          )}
          <Button size="sm" variant="quiet" onClick={onClose} aria-label={t("Close the assistant")}>{t("Close")}</Button>
        </div>
      </div>
      {!session ? (
        <div className="space-y-2 text-ink-soft">
          <p>
            {tr("The assistant explains rules and recommends choices for {name}, based on the character's mechanics and story. It can also propose changes, like leveling up, editing story notes or adding items, but nothing changes until you review and apply each one.", {
              name: <strong className="text-ink">{character.name}</strong>,
            })}
          </p>
          <p>
            {settings?.provider === "openai" && !settings.model
              ? t("It's optional and uses your own API key and a model name. Add them in Settings.")
              : t("It's optional and uses your own API key. Add it in Settings.")}
          </p>
        </div>
      ) : (
        <>
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1" aria-live="polite">
            {lines.length === 0 && (
              <>
                <p className="text-sm text-ink-soft">{t("Ask anything about this character, or start with one of these:")}</p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(t(s))}
                    className="rounded-md border border-line px-3 py-2 text-left text-sm hover:border-indigo hover:text-indigo"
                  >
                    {t(s)}
                  </button>
                ))}
              </>
            )}
            {/* Rendered as plain text, never HTML: replies can quote pack content. */}
            {lines.map((l, i) => (
              <div
                key={i}
                className={cx(
                  "rounded-md px-3 py-2 whitespace-pre-wrap",
                  l.role === "user" && "ml-6 bg-indigo-wash",
                  l.role === "assistant" && "mr-2 border border-line font-serif",
                  l.role === "status" && "text-sm text-ink-soft italic",
                  l.role === "error" && "bg-madder-wash text-sm",
                )}
              >
                {l.text}
              </div>
            ))}
            {busy && <div className="text-sm text-ink-soft italic">{t("Thinking…")}</div>}
          </div>
          {proposals.length > 0 && (
            <div className="space-y-2">
              {proposals.map((p) => (
                <div key={proposalKey(p)} className="rounded-md border border-gold/60 bg-gold-wash p-3">
                  <p className="font-bold">{describeProposal(p, registry, character)}</p>
                  {p.reason && <p className="mt-1 text-sm">{p.reason}</p>}
                  {proposalPreview(p) && (
                    <p className="mt-2 max-h-40 overflow-y-auto rounded border border-line bg-surface px-2 py-1 text-sm whitespace-pre-wrap">{proposalPreview(p)}</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => apply(p)}>{t("Apply to character")}</Button>
                    <Button size="sm" variant="quiet" onClick={() => setProposals((ps) => ps.filter((x) => x !== p))}>{t("Dismiss")}</Button>
                  </div>
                </div>
              ))}
              {applyError && <Note tone="error">{applyError}</Note>}
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input className={inputClass} value={input} aria-label={t("Message")} placeholder={t("Ask about this character…")} onChange={(e) => setInput(e.target.value)} />
            {busy ? (
              <Button onClick={() => abortRef.current?.abort()}>{t("Stop")}</Button>
            ) : (
              <Button variant="primary" type="submit">{t("Send")}</Button>
            )}
          </form>
        </>
      )}
    </aside>
  );
}
