function intEnv(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = parseInt(v, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid ${name}: ${v}`);
  }
  return n;
}

export const config = {
  port: intEnv("PORT", 3000),
  roomTtlMs: intEnv("ROOM_TTL_MINUTES", 60 * 24 * 7) * 60_000,
  gcIntervalMs: intEnv("GC_INTERVAL_SECONDS", 60) * 1_000,
};
