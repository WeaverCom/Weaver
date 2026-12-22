/**
 * Campaign-only character roles (hometown, faction, cult…): the GM defines them, then each is filled
 * in by the player on their character, or by the GM for each party member. World entries can be
 * revealed by them (core/lore.ts).
 */
import { Plus, Trash2 } from "lucide-react";
import { newId, type RoleDef } from "../../core/lore";
import type { Campaign } from "../../core/campaign";
import type { Character } from "../../core/character";
import { cx, inputClass, SelectBox, Button } from "../kit";
import { t } from "@/i18n";

/** GM: define the roles (Rules tab). */
export function RolesEditor({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const set = (roles: RoleDef[]) => onSave({ ...c, roles });
  const update = (id: string, patch: Partial<RoleDef>) => set(c.roles.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium">{t("Character roles")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">
        {t("Things a character is in this campaign only: where they're from, a guild, a secret cult. You can reveal world entries to characters with a given role.")}
      </p>
      <ul className="flex flex-col gap-2">
        {c.roles.map((r) => (
          <li key={r.id} className="flex flex-col gap-1.5 rounded-md border border-line p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input className={cx(inputClass, "min-w-[10rem] flex-1 font-semibold")} aria-label={t("Role name")} value={r.name} onChange={(e) => update(r.id, { name: e.target.value })} />
              <SelectBox
                className="w-auto"
                aria-label={t("Who fills it in")}
                value={r.setBy}
                onValueChange={(v) => update(r.id, { setBy: v as RoleDef["setBy"] })}
                options={[
                  { value: "player", label: t("The player chooses") },
                  { value: "dm", label: t("You set it (players can't change it)") },
                ]}
              />
              <button
                type="button"
                aria-label={t("Delete role")}
                onClick={() => set(c.roles.filter((x) => x.id !== r.id))}
                className="grid size-8 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <textarea
              rows={2}
              className={cx(inputClass, "text-sm")}
              aria-label={t("Choices")}
              placeholder={t("Choices, one per line. Leave empty to let them type anything.")}
              value={r.options.join("\n")}
              onChange={(e) => update(r.id, { options: e.target.value.split("\n") })}
            />
          </li>
        ))}
      </ul>
      <Button size="sm" className="w-fit" onClick={() => set([...c.roles, { id: newId(), name: t("New role"), options: [], setBy: "player" }])}>
        <Plus /> {t("Add a role")}
      </Button>
    </div>
  );
}

function RoleInput({ role, value, onChange, disabled }: { role: RoleDef; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const options = role.options.map((o) => o.trim()).filter(Boolean);
  if (disabled) return <span className={cx("text-sm", !value && "text-ink-soft")}>{value || "–"}</span>;
  return options.length ? (
    <SelectBox
      className="w-auto min-w-[9rem]"
      aria-label={role.name}
      placeholder={t("Choose…")}
      value={value}
      onValueChange={onChange}
      options={[{ value: "", label: t("None") }, ...options.map((o) => ({ value: o, label: o }))]}
    />
  ) : (
    <input className={cx(inputClass, "w-44")} aria-label={role.name} value={value} onChange={(e) => onChange(e.target.value)} />
  );
}

/** GM: every party member's roles (GM-set ones editable, the players' own shown). */
export function PartyRoles({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  if (!c.roles.length || !c.party.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("Character roles")}</h4>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-left text-xs text-ink-soft">
            <tr>
              <th className="px-3 py-1.5">{t("Character")}</th>
              {c.roles.map((r) => (
                <th key={r.id} className="px-3 py-1.5">
                  {r.name}
                  <span className="block font-normal">{r.setBy === "player" ? t("set by the player") : t("set by you")}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c.party.map((ch) => (
              <tr key={ch.id} className="border-t border-line">
                <td className="px-3 py-1.5 font-medium">{ch.name}</td>
                {c.roles.map((r) => (
                  <td key={r.id} className="px-3 py-1.5">
                    <RoleInput
                      role={r}
                      disabled={r.setBy === "player"}
                      value={r.setBy === "player" ? (ch.campaignRoles[r.id] ?? "") : (c.roleValues[ch.id]?.[r.id] ?? "")}
                      onChange={(v) => onSave({ ...c, roleValues: { ...c.roleValues, [ch.id]: { ...c.roleValues[ch.id], [r.id]: v } } })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Player: their character's roles in this campaign. */
export function CharacterRoles({ campaign: c, character: ch, onChange }: { campaign: Campaign; character: Character; onChange: (c: Character) => void }) {
  if (!c.roles.length) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 pl-1">
      {c.roles.map((r) => (
        <label key={r.id} className="flex items-center gap-2 text-sm">
          <span className="text-ink-soft">{r.name}</span>
          <RoleInput
            role={r}
            disabled={r.setBy === "dm"}
            value={r.setBy === "dm" ? (c.roleValues[ch.id]?.[r.id] ?? "") : (ch.campaignRoles[r.id] ?? "")}
            onChange={(v) => onChange({ ...ch, campaignRoles: { ...ch.campaignRoles, [r.id]: v }, updatedAt: new Date().toISOString() })}
          />
        </label>
      ))}
    </div>
  );
}
