export type Rng = () => number;

export function generateCode(
  isInUse: (code: string) => boolean,
  rng: Rng = Math.random
): string {
  for (let i = 0; i < 10; i++) {
    const n = Math.floor(rng() * 1_000_000);
    const code = n.toString().padStart(6, "0");
    if (!isInUse(code)) return code;
  }
  throw new Error("code generation exhausted after 10 collisions");
}
