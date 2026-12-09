import { useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, BookPlus } from "lucide-react";
import { addToPack } from "../core/bridge";
import { newManifest } from "../core/authoring";
import type { EntityInput, Pack } from "../core/schema";
import { Slug } from "../core/schema";
import type { StoredPack } from "../storage/db";
import { Button, cx, inputClass } from "./kit";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";

/** Your own packs for a ruleset (the ones made in the Workshop), where saved entries go. */
export const authoredPacks = (packs: StoredPack[], ruleset: string) => packs.filter((p) => p.source === "authored" && p.pack.manifest.ruleset === ruleset);

/**
 * "Save to my pack": puts an entry into one of your own packs (or a new one) so it's in the compendium for
 * every campaign and character. `make` builds the entry when the button is used.
 */
export function SaveToPack({
  packs,
  ruleset,
  make,
  onSavePack,
  label,
  size = "sm",
}: {
  packs: StoredPack[];
  ruleset: string;
  make: () => EntityInput;
  onSavePack: (pack: Pack) => Promise<void>;
  label?: string;
  size?: "sm" | "md";
}) {
  const mine = authoredPacks(packs, ruleset);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const id = name
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const idOk = Slug.safeParse(id).success && !packs.some((p) => p.pack.manifest.id === id);

  async function save(pack: Pack) {
    try {
      const entity = make();
      const { pack: next, id: newId } = addToPack(pack, entity);
      await onSavePack(next);
      toast.success(t("Saved {name} to {pack}.", { name: entity.name, pack: pack.manifest.name }), { description: newId });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size={size}>
            <BookPlus /> {label ?? t("Save to my pack")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {mine.length > 0 && <DropdownMenuLabel>{t("Your packs")}</DropdownMenuLabel>}
          {mine.map((p) => (
            <DropdownMenuItem key={p.pack.manifest.id} onSelect={() => void save(p.pack)}>
              {p.pack.manifest.name}
            </DropdownMenuItem>
          ))}
          {mine.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => setCreating(true)}>{t("A new pack…")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={creating} onOpenChange={(o) => !o && setCreating(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{t("A new pack")}</DialogTitle>
            <DialogDescription>{t("Your own pack for this rules edition. It appears in the Workshop and the compendium.")}</DialogDescription>
          </DialogHeader>
          <input autoFocus className={inputClass} aria-label={t("Pack name")} placeholder={t("My homebrew")} value={name} onChange={(e) => setName(e.target.value)} />
          <p className={cx("text-sm", idOk || !id ? "text-ink-soft" : "text-madder")}>{id ? (idOk ? t("Pack id: {id}", { id }) : t("That id is taken or not valid.")) : ""}</p>
          <DialogFooter>
            <Button onClick={() => setCreating(false)}>{t("Cancel")}</Button>
            <Button
              variant="primary"
              disabled={!idOk}
              onClick={async () => {
                setCreating(false);
                await save({ manifest: newManifest(id, name.trim() || id, ruleset), content: [] });
                setName("");
              }}
            >
              {t("Create and save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One thing you can do with a compendium entry in a campaign. */
export interface CampaignAction {
  label: string;
  run: () => void;
}

/** "Use in a campaign": a menu of what this entry can become in the GM's campaigns. */
export function UseInCampaign({ campaigns, actionsFor, label }: { campaigns: { id: string; name: string }[]; actionsFor: (campaignId: string) => CampaignAction[]; label?: string }) {
  if (campaigns.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          <ArrowRightLeft /> {label ?? t("Use in a campaign")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {campaigns.map((k, i) => (
          <div key={k.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{k.name}</DropdownMenuLabel>
            {actionsFor(k.id).map((a) => (
              <DropdownMenuItem key={a.label} onSelect={a.run}>
                {a.label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
