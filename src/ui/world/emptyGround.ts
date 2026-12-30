/** A battle map for when there's no picture at hand: plain linen with a stitched edge, and a few stitched tufts and stones to tell places apart. */
const [WIDE, HIGH, STITCH] = [1200, 900, 12];

/** Tufts of grass (g) and stones (s): column and row, in stitches. Always the same, so a map shown twice looks the same. */
const THINGS: ["g" | "s", number, number][] = [
  ["g", 14, 12],
  ["s", 78, 15],
  ["g", 60, 30],
  ["s", 24, 44],
  ["g", 84, 52],
  ["g", 36, 62],
  ["s", 66, 60],
  ["g", 12, 58],
  ["s", 46, 10],
];
const SHAPES = {
  g: ["x..x..x", ".x.x.x.", "..xxx.."],
  s: [".xxx.", "xxxxx", "xxxx."],
};

export function emptyGround(): string {
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = HIGH;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#efe8d8";
  g.fillRect(0, 0, WIDE, HIGH);
  // The weave: threads over and under.
  for (let y = 0; y < HIGH; y += 4)
    for (let x = (y / 4) % 2 ? 4 : 0; x < WIDE; x += 8) {
      g.fillStyle = "rgba(120, 100, 70, 0.07)";
      g.fillRect(x, y, 4, 4);
    }
  g.lineWidth = 2.6;
  g.lineCap = "round";
  const stitch = (col: number, row: number, color: string) => {
    const [x, y, r] = [col * STITCH + STITCH / 2, row * STITCH + STITCH / 2, STITCH / 2 - 2];
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(x - r, y - r);
    g.lineTo(x + r, y + r);
    g.moveTo(x + r, y - r);
    g.lineTo(x - r, y + r);
    g.stroke();
  };
  const [cols, rows] = [WIDE / STITCH, HIGH / STITCH];
  for (let c = 0; c < cols; c++) for (const r of [0, rows - 1]) stitch(c, r, c % 4 < 2 ? "#2436d8" : "#c8bfa8");
  for (let r = 1; r < rows - 1; r++) for (const c of [0, cols - 1]) stitch(c, r, r % 4 < 2 ? "#2436d8" : "#c8bfa8");
  for (const [kind, col, row] of THINGS)
    SHAPES[kind].forEach((line, dy) => {
      for (let dx = 0; dx < line.length; dx++) if (line[dx] === "x") stitch(col + dx, row + dy, kind === "g" ? "#6f8f5f" : "#a89c86");
    });
  return canvas.toDataURL("image/jpeg", 0.86);
}
