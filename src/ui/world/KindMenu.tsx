/**
 * A small menu of the world's kinds (sorts indented under their kind), for making an entry of the kind
 * picked: next to a tree row, on an entry, on a map pin.
 */
import type { ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { kindTree, type EntryType } from "../../core/lore";
import { iconOf } from "./icons";

export function KindMenu({ types, title, onPick, children, align = "end" }: { types: EntryType[]; title: string; onPick: (typeId: string) => void; children: ReactNode; align?: "start" | "end" }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
        <DropdownMenuLabel>{title}</DropdownMenuLabel>
        {kindTree(types).map(({ type, depth }) => {
          const Icon = iconOf(type.icon);
          return (
            <DropdownMenuItem key={type.id} onSelect={() => onPick(type.id)} style={{ paddingLeft: `${0.5 + depth * 0.9}rem` }}>
              <Icon className="size-4 text-ink-soft" /> {type.name}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
