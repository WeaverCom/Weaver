/** Finishing a rest: what's still on the character afterwards, each with a switch (core/rest.ts), then done. */
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { endActive, stillActive, type StillActive } from "../core/rest";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { t } from "@/i18n";
import { lengthText } from "./itemActions";
import { Button } from "./kit";

const keyOf = (x: StillActive) => `${x.kind}:${x.id}`;

function detail(x: StillActive): string {
  if (x.rounds) return t("{time} left", { time: lengthText(x.rounds) });
  return x.kind === "condition" ? t("Condition") : x.kind === "concentration" ? t("Concentration") : "";
}

export function RestDialog({
  open,
  title,
  description,
  action,
  rest,
  registry,
  onFinish,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  action: string;
  /** The character once rested, before anything the player ends here. */
  rest: () => Character;
  registry: ContentRegistry;
  onFinish: (rested: Character) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const id = useId();
  /** The ones the player answered differently from the likely answer. */
  const [changed, setChanged] = useState<string[]>([]);
  useEffect(() => {
    if (open) setChanged([]);
  }, [open]);
  const left = open ? stillActive(rest(), registry) : [];
  const kept = (x: StillActive) => x.keep !== changed.includes(keyOf(x));
  const finish = () => {
    const rested = rest();
    onFinish(
      endActive(
        rested,
        stillActive(rested, registry).filter((x) => !kept(x)),
      ),
    );
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogTitle className="font-serif text-2xl font-bold">{title}</DialogTitle>
        <DialogDescription className="text-ink-soft">{description}</DialogDescription>
        {children}
        {left.length > 0 && (
          <section aria-labelledby={`${id}-title`}>
            <h3 id={`${id}-title`} className="font-serif text-lg font-bold">
              {t("Still active after the rest?")}
            </h3>
            <ul className="divide-y divide-line">
              {left.map((x) => {
                const key = keyOf(x);
                return (
                  <li key={key} className="flex items-center justify-between gap-3 py-2">
                    <label htmlFor={`${id}-${key}`} className="min-w-0 flex-1 cursor-pointer">
                      <span className="font-medium">{x.name}</span> <span className="text-sm text-ink-soft">{detail(x)}</span>
                    </label>
                    <Switch id={`${id}-${key}`} checked={kept(x)} onCheckedChange={() => setChanged(changed.includes(key) ? changed.filter((k) => k !== key) : [...changed, key])} />
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <Button variant="primary" className="self-end" onClick={finish}>
          {action}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
