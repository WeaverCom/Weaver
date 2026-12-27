import type { CreatureName } from "./charts";
import { Creature } from "./Creature";
import { cx } from "./kit";
import { frameOf, Portrait, type PortraitLook } from "./Portrait";

/** How someone looks, as large as `className` makes its space: their framed portrait, or their creature when they have none. */
export function Likeness({ portrait, creature, className }: { portrait?: PortraitLook; creature: CreatureName; className?: string }) {
  if (!portrait?.portrait) return <Creature name={creature} className={className} />;
  const [w, h] = frameOf(portrait.frame).box ?? [100, 100];
  return (
    <span aria-hidden data-likeness className={cx("grid place-items-center overflow-hidden [container-type:size]", className)}>
      {/* The room frames with ornaments outside their box need. */}
      <span className="block" style={{ width: `min(92cqw, ${((92 * w) / h).toFixed(2)}cqh)` }}>
        <Portrait look={portrait} size="fill" className="block!" />
      </span>
    </span>
  );
}
