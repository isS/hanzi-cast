import { networkInterfaces } from "node:os";

export function getLanIp(): string {
  const ifaces = networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    if (/docker|bridge|vboxnet|utun/i.test(name)) continue;
    for (const a of addrs) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  return "127.0.0.1";
}

export async function findFreePort(start: number, maxTries: number): Promise<number> {
  for (let i = 0; i < maxTries; i++) {
    const port = start + i;
    try {
      const server = Bun.serve({ port, fetch: () => new Response("probe") });
      server.stop();
      return port;
    } catch {
      // EADDRINUSE — try next
    }
  }
  throw new Error(`no free port found in [${start}, ${start + maxTries - 1}]`);
}
