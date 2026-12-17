/**
 * Keeps a busy map readable: at the current zoom, a pin that would sit on top of a more important one waits
 * until the view is closer, and a name that would cover another name shows only on hover. More important
 * comes first in the list (the picked pin, party members, then broad places before what's inside them).
 */

export interface Mark {
  id: string;
  /** Where the pin's point is on screen, in pixels. */
  x: number;
  y: number;
  /** Its name's length in characters (0: no name). */
  chars: number;
  /** Always shown (the picked pin, a party member, a marker). */
  keep?: boolean;
}

/** Room a pin takes, and the box its name takes under it. Pixels, as drawn (text-xs). */
const PIN = 22;
const CHAR = 6.4;
const LABEL_H = 17;

type Box = [number, number, number, number];
const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export function declutter(marks: Mark[]): { shown: Set<string>; named: Set<string> } {
  const shown = new Set<string>();
  const named = new Set<string>();
  const pins: Box[] = [];
  const labels: Box[] = [];
  for (const m of marks) {
    const pin: Box = [m.x - PIN / 2, m.y - PIN, m.x + PIN / 2, m.y];
    if (!m.keep && pins.some((b) => hits(b, pin))) continue;
    shown.add(m.id);
    pins.push(pin);
  }
  for (const m of marks) {
    if (!shown.has(m.id) || !m.chars) continue;
    const w = m.chars * CHAR + 12;
    const label: Box = [m.x - w / 2, m.y + 2, m.x + w / 2, m.y + 2 + LABEL_H];
    if (!m.keep && (labels.some((b) => hits(b, label)) || pins.some((b) => hits(b, label)))) continue;
    named.add(m.id);
    labels.push(label);
  }
  return { shown, named };
}
