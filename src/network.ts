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
