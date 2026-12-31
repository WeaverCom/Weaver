/**
 * Player: may this character go along when the GM shares the campaign with others (core/lending.ts)? It shows exactly
 * what would be shared, and the answer can be changed at any time.
 */
import { useState } from "react";
import { HeartHandshake } from "lucide-react";
import { toast } from "sonner";
import { handedOut } from "../core/adventure";
import type { Campaign } from "../core/campaign";
import type { Character } from "../core/character";
import { answerShare, mustAnswer, permissionOf, type Personal, personalWords, termsFor, wasAsked } from "../core/lending";
import { termsText } from "./Adventures";
import { Button, Note } from "./kit";
import { Portrait } from "./Portrait";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";

const heading = (x: Personal): string => {
  switch (x.kind) {
    case "backstory":
      return t("Backstory");
    case "personality":
      return t("Personality");
    case "goals":
      return t("Goals");
    case "alignment":
      return t("Alignment");
    case "from":
      return t("Where they're from");
    case "appearance":
      return t("Appearance");
    default:
      return x.title || t("Your own words");
  }
};

interface Props {
  campaign: Campaign;
  mine: Character[];
  onUpdateCharacter: (c: Character) => void;
}

/** The campaign's first page: a question that waits for an answer. */
export function ShareQuestions({ campaign: c, mine, onUpdateCharacter }: Props) {
  const [open, setOpen] = useState<string>();
  const waiting = mine.filter((ch) => mustAnswer(c, ch));
  const shown = mine.find((ch) => ch.id === open);
  return (
    <>
      {waiting.map((ch) => (
        <Note key={ch.id} tone="warn">
          <span className="flex flex-wrap items-center gap-3">
            {t("Your GM wants to share this campaign with other GMs. May {name} go along?", { name: ch.name })}
            <Button size="sm" onClick={() => setOpen(ch.id)}>
              {t("Look and answer")}
            </Button>
          </span>
        </Note>
      ))}
      {shown && <ShareAnswer campaign={c} character={shown} onUpdateCharacter={onUpdateCharacter} onClose={() => setOpen(undefined)} />}
    </>
  );
}

/** Beside the player's character: what they answered, and the way to change it. */
export function ShareStanding({ campaign: c, character: ch, onUpdateCharacter }: Omit<Props, "mine"> & { character: Character }) {
  const [open, setOpen] = useState(false);
  if (!wasAsked(c, ch)) return null;
  const now = permissionOf(c, ch, new Set(), termsFor(c, ch));
  return (
    <>
      <Button size="sm" variant="quiet" onClick={() => setOpen(true)}>
        <HeartHandshake /> {now === "yes" ? t("You said it may be shared") : now === "no" ? t("You said not to share it") : t("May it be shared?")}
      </Button>
      {open && <ShareAnswer campaign={c} character={ch} onUpdateCharacter={onUpdateCharacter} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareAnswer({ campaign: c, character: ch, onUpdateCharacter, onClose }: Omit<Props, "mine"> & { character: Character; onClose: () => void }) {
  // What leaves is the hero as handed out, so that's what is shown.
  const words = personalWords(handedOut(ch)).filter((x) => x.kind !== "name");
  const terms = termsText(termsFor(c, ch));
  const say = (yes: boolean) => {
    onUpdateCharacter(answerShare(c, ch, yes));
    toast.success(c.link ? t("Your GM will see it.") : t("Now send your character file to your GM."));
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("May {name} be shared?", { name: ch.name })}</DialogTitle>
          <DialogDescription>{t("Other groups could play {name} as a ready hero. If it goes online, anyone can read this.", { name: ch.name })}</DialogDescription>
        </DialogHeader>
        <section aria-label={t("What would be shared")} className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <div className="flex items-center gap-3">
            {ch.appearance.portrait && <Portrait look={ch.appearance} />}
            <strong data-written className="font-serif text-xl [overflow-wrap:anywhere]">
              {ch.name}
            </strong>
          </div>
          {words.map((x, i) => (
            <div key={i}>
              <h3 className="text-sm font-bold">{heading(x)}</h3>
              <p data-written className="font-serif whitespace-pre-line [overflow-wrap:anywhere]">
                {x.text}
              </p>
            </div>
          ))}
          <p className="text-sm text-ink-soft">{t("Also its class, level, spells and gear, as they are on the day it's shared.")}</p>
        </section>
        <ul className="list-disc pl-5 text-sm">
          <li>{t("Not shared: your name, notebook, nickname and what you think of the party.")}</li>
          {terms && <li>{t("Others may: {terms}", { terms })}</li>}
          <li>{t("You can change your mind, but copies people already have stay with them.")}</li>
        </ul>
        <DialogFooter>
          <Button onClick={() => say(false)}>{t("No, leave it out")}</Button>
          <Button variant="primary" onClick={() => say(true)}>
            {t("Yes, share it")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
