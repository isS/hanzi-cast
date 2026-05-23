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
  host: process.env.HOST || "0.0.0.0",
  port: intEnv("PORT", 3000),
  roomTtlMs: intEnv("ROOM_TTL_MINUTES", 60 * 24 * 7) * 60_000,
  gcIntervalMs: intEnv("GC_INTERVAL_SECONDS", 60) * 1_000,
  // 每个 IP 加入房间失败的最大次数，超过后封禁
  ipBanMaxFails: intEnv("IP_BAN_MAX_FAILS", 3),
  // 封禁时长（分钟），默认 60min
  ipBanMs: intEnv("IP_BAN_MINUTES", 60) * 60_000,
};
