/**
 * Per-IP failure tracker for sensitive endpoints (room code join).
 *
 * - recordFail(ip): increments fail count; once it reaches maxFails the IP is
 *   banned for banMs and the counter resets so the next ban period starts fresh.
 * - recordSuccess(ip): clears the IP entirely.
 * - bannedFor(ip): returns ms until ban expires (0 = not banned).
 * - sweep(): GC expired ban entries; call from a setInterval.
 */
export interface RateLimitOptions {
  maxFails: number;
  banMs: number;
  now?: () => number;
}

interface Record {
  fails: number;
  banUntil: number;
}

export class RateLimit {
  private readonly records = new Map<string, Record>();
  private readonly maxFails: number;
  private readonly banMs: number;
  private readonly now: () => number;

  constructor(opts: RateLimitOptions) {
    this.maxFails = opts.maxFails;
    this.banMs = opts.banMs;
    this.now = opts.now ?? Date.now;
  }

  /** ms until ban expires; 0 if not banned. */
  bannedFor(ip: string): number {
    const r = this.records.get(ip);
    if (!r) return 0;
    const left = r.banUntil - this.now();
    return left > 0 ? left : 0;
  }

  /** Record a failure. Returns true if this failure triggered a new ban. */
  recordFail(ip: string): boolean {
    let r = this.records.get(ip);
    if (!r) {
      r = { fails: 0, banUntil: 0 };
      this.records.set(ip, r);
    }
    r.fails += 1;
    if (r.fails >= this.maxFails) {
      r.banUntil = this.now() + this.banMs;
      r.fails = 0;
      return true;
    }
    return false;
  }

  /** Successful operation — clear the IP. */
  recordSuccess(ip: string): void {
    this.records.delete(ip);
  }

  /** Drop records whose ban has expired (and not retried since). */
  sweep(): void {
    const now = this.now();
    for (const [k, r] of this.records) {
      if (r.banUntil > 0 && r.banUntil < now) this.records.delete(k);
    }
  }

  /** Diagnostic snapshot (for tests / future admin page). */
  snapshot(): Array<{ ip: string; fails: number; banUntil: number }> {
    return [...this.records.entries()].map(([ip, r]) => ({ ip, ...r }));
  }
}

/**
 * Extract a best-effort client IP from a Bun Request.
 * Looks at X-Forwarded-For (first hop, Caddy/nginx put it there),
 * then X-Real-IP, then the socket peer.
 */
export function clientIp(req: Request, fallback = "unknown"): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const xr = req.headers.get("x-real-ip");
  if (xr) return xr.trim();
  return fallback;
}
