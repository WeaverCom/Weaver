/** Fair die roll using the platform's crypto RNG (no modulo bias). */
export function rollDie(die: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / die) * die;
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return (buf[0] % die) + 1;
}
