const HAN_RE = /\p{Script=Han}/u;

export function firstHanChar(input: string): string | null {
  if (!input) return null;
  const match = input.match(HAN_RE);
  return match ? match[0] : null;
}
