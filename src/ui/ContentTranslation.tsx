/**
 * Settings > Pack content: showing pack text (species, classes, spells...) in the interface language.
 * Names and short descriptions of the core options are built in; the rest can be translated by the
 * player's own assistant. Every translation is unofficial, and the page says so up front.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { msg, t, tn, useLocale, type Locale } from "@/i18n";
import { addContentTranslations, entryHash, savedTranslation, setContentTranslations, setTranslateContent, useContentVersion, useTranslateContent } from "@/i18n/content";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import type { IndexedEntity } from "../core/registry";
import type { EntityKind } from "../core/schema";
import { textSize, translateEntries, languageName } from "../agent/translate";
import type { ProviderSettings } from "../agent/types";
import { db, type StoredPack } from "../storage/db";
import { ask } from "./confirm";
import { Button, Note } from "./kit";

const SCOPES: { id: string; label: string; kinds: EntityKind[] }[] = [
  { id: "options", label: msg("Character options: species, backgrounds, classes, subclasses and feats"), kinds: ["species", "background", "class", "subclass", "feat", "optional-feature", "lore"] },
  { id: "spells", label: msg("Spells"), kinds: ["spell"] },
  { id: "rules", label: msg("Rules and conditions"), kinds: ["rule", "condition"] },
  { id: "items", label: msg("Items"), kinds: ["item"] },
];

/** Every entry of the enabled packs, as the registry would index it. */
function entriesOf(packs: StoredPack[]): IndexedEntity[] {
  return packs.filter((p) => p.enabled).flatMap((p) => p.pack.content.map((e) => ({ ...e, ref: `${p.pack.manifest.id}:${e.id}`, packId: p.pack.manifest.id }) as IndexedEntity));
}

const needsTranslation = (e: IndexedEntity) => savedTranslation(e.ref)?.source !== entryHash(e);

export function ContentTranslation({ packs, assistant }: { packs: StoredPack[]; assistant?: ProviderSettings }) {
  const locale = useLocale();
  const on = useTranslateContent();
  const version = useContentVersion();
  const [scopes, setScopes] = useState<Set<string>>(new Set(["options"]));
  const [job, setJob] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const all = useMemo(() => entriesOf(packs), [packs]);
  const { left, done } = useMemo(() => {
    void version;
    const pending = all.filter(needsTranslation);
    return { left: SCOPES.map((s) => pending.filter((e) => s.kinds.includes(e.kind))), done: all.length - pending.length };
  }, [all, version]);
  const todo = SCOPES.flatMap((s, i) => (scopes.has(s.id) ? left[i] : []));
  const chars = textSize(todo);
  const hasKey = !!assistant?.apiKey && !!assistant.model;
  const language = languageName(locale);

  if (locale === "en") return null;

  async function run() {
    if (!assistant || locale === "en") return;
    const ok = await ask({
      title: tn(todo.length, "Translate {n} entry?", "Translate {n} entries?"),
      body: t(
        "This sends about {chars} characters of pack text (roughly {tokens} tokens, plus the reply) to your assistant's provider. Usage is billed to your account. Translations are unofficial and may contain mistakes.",
        {
          chars: chars.toLocaleString(locale),
          tokens: Math.round(chars / 3.5).toLocaleString(locale),
        },
      ),
      action: t("Translate"),
    });
    if (!ok) return;
    const controller = new AbortController();
    abort.current = controller;
    setLastError(null);
    setJob({ done: 0, total: todo.length, failed: 0 });
    const failed = await translateEntries(
      assistant,
      locale as Exclude<Locale, "en">,
      todo,
      async (rows, n) => {
        if (rows.length) {
          await db.saveTranslations(locale, rows);
          addContentTranslations(rows);
        }
        setJob((j) => j && { ...j, done: n });
      },
      setLastError,
      controller.signal,
    );
    setJob((j) => j && { ...j, failed });
    abort.current = null;
  }

  async function clear() {
    if (
      !(await ask({
        title: t("Delete the {language} translations?", { language }),
        body: t("Translations your assistant made are removed from this device. The built-in names and short descriptions stay."),
        action: t("Delete translations"),
        danger: true,
      }))
    )
      return;
    await db.clearTranslations(locale);
    setContentTranslations([]);
  }

  const running = !!abort.current && !!job && job.done < job.total;
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-2xl font-bold">{t("Pack content")}</h3>
          <p className="mt-1 text-ink-soft">{t("Species, classes, spells and the rest of your packs, shown in {language}.", { language })}</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 pt-1.5 text-sm font-medium">
          <Switch checked={on} onCheckedChange={setTranslateContent} aria-label={t("Show pack content translated")} />
          {on ? t("Translated") : t("Original")}
        </label>
      </div>

      <Note tone="warn" title={t("Unofficial translations")}>
        <p className="text-sm">
          {t(
            "These translations are not official: they are made by Weaver and by your AI assistant, not by the publishers, and may contain mistakes. When a rule matters, check the original: every translated text has a Show original button.",
          )}
        </p>
      </Note>

      <p className="text-sm text-ink-soft">
        {t("Built in: the names and short descriptions of the core species, classes, subclasses and backgrounds.")}{" "}
        {done > 0 && tn(done, "{n} entry of your packs is fully translated.", "{n} entries of your packs are fully translated.")}
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">{t("Translate the rest with your assistant")}</legend>
        {SCOPES.map((s, i) => (
          <label key={s.id} className="flex items-center gap-2.5 text-[0.95rem]">
            <input
              type="checkbox"
              checked={scopes.has(s.id)}
              disabled={running}
              onChange={(e) => {
                const next = new Set(scopes);
                if (e.target.checked) next.add(s.id);
                else next.delete(s.id);
                setScopes(next);
              }}
            />
            <span className="flex-1">{t(s.label)}</span>
            <span className="text-sm text-ink-soft">{left[i].length ? tn(left[i].length, "{n} left", "{n} left") : t("all done")}</span>
          </label>
        ))}
      </fieldset>

      {!hasKey && <Note tone="info">{t("Add an API key in Assistant below to translate the rest of your packs.")}</Note>}

      {job && (
        <div className="flex flex-col gap-1.5">
          <Progress value={(job.done / Math.max(1, job.total)) * 100} aria-label={t("Translation progress")} className="h-2 bg-sunken [&>div]:bg-indigo" />
          <p className="text-sm text-ink-soft" aria-live="polite">
            {running
              ? t("Translating: {done} of {total} entries…", { done: job.done, total: job.total })
              : job.failed
                ? t("Finished. {failed} of {total} entries couldn't be translated; try again to retry them.", { failed: job.failed, total: job.total })
                : t("Finished: {total} entries translated.", { total: job.total })}
          </p>
        </div>
      )}
      {lastError && (
        <Note tone="error" onDismiss={() => setLastError(null)}>
          {t("The assistant couldn't translate a batch: {error}", { error: lastError })}
        </Note>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {running ? (
          <Button onClick={() => abort.current?.abort()}>{t("Stop")}</Button>
        ) : (
          <Button variant="primary" disabled={!hasKey || todo.length === 0} onClick={run}>
            <Languages /> {todo.length ? tn(todo.length, "Translate {n} entry", "Translate {n} entries") : t("Nothing left to translate")}
          </Button>
        )}
        {!running && done > 0 && (
          <Button variant="danger" onClick={clear}>
            {t("Delete translations")}
          </Button>
        )}
        {todo.length > 0 && !running && <span className="text-sm text-ink-soft">{t("About {chars} characters.", { chars: chars.toLocaleString(locale) })}</span>}
      </div>
    </section>
  );
}
