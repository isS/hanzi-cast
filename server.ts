import { join } from "node:path";
import { firstHanChar } from "./src/han.ts";
import { findFreePort } from "./src/network.ts";
import { fetchCharData } from "./src/charData.ts";
import { SSEBroadcaster } from "./src/sse.ts";
import { RoomStore } from "./src/rooms.ts";
import { config } from "./src/config.ts";

const ROOT = import.meta.dir;
const PUBLIC_DIR = join(ROOT, "public");
const CACHE_DIR = join(ROOT, "cache");
const DATA_FILE = join(ROOT, "data", "rooms.json");

const store = new RoomStore({ ttlMs: config.roomTtlMs, dataFile: DATA_FILE });
const buses = new Map<string, SSEBroadcaster>();

function busFor(code: string): SSEBroadcaster {
  let b = buses.get(code);
  if (!b) {
    b = new SSEBroadcaster();
    buses.set(code, b);
  }
  return b;
}

function dropBus(code: string): void {
  buses.delete(code);
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (method === "GET" && path === "/") {
    return new Response(Bun.file(join(PUBLIC_DIR, "controller.html")));
  }
  if (method === "GET" && path === "/display") {
    return new Response(Bun.file(join(PUBLIC_DIR, "display.html")));
  }
  if (method === "GET" && path === "/extras.json") {
    return new Response(Bun.file(join(PUBLIC_DIR, "extras.json")));
  }

  if (method === "POST" && path === "/api/rooms") {
    const room = store.create();
    return Response.json({ code: room.code });
  }

  const roomMatch = path.match(/^\/api\/rooms\/(\d{6})(\/(events|set))?$/);
  if (roomMatch) {
    const code = roomMatch[1];
    const sub = roomMatch[3];
    const room = store.get(code);
    if (!room) return new Response("room not found", { status: 404 });

    if (!sub && method === "GET") {
      return Response.json({ code: room.code, word: room.word, recent: room.recent });
    }

    if (sub === "events" && method === "GET") {
      const bus = busFor(code);
      const res = bus.subscribe();
      store.touch(code);
      queueMicrotask(() => {
        const latest = store.get(code);
        if (latest) bus.broadcast({ word: latest.word, recent: latest.recent });
      });
      return res;
    }

    if (sub === "set" && method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { word?: unknown };
      const ch = firstHanChar(typeof body.word === "string" ? body.word : "");
      if (!ch) return new Response("请输入汉字", { status: 400 });
      const updated = store.setWord(code, ch);
      busFor(code).broadcast({ word: updated.word, recent: updated.recent });
      return Response.json({ ok: true, word: ch });
    }
  }

  if (method === "GET" && path.startsWith("/api/char-data/")) {
    const ch = decodeURIComponent(path.slice("/api/char-data/".length));
    try {
      const data = await fetchCharData(ch, CACHE_DIR);
      if (data === null) return new Response("not found", { status: 404 });
      return new Response(data, { headers: { "Content-Type": "application/json" } });
    } catch (e) {
      return new Response(`fetch error: ${(e as Error).message}`, { status: 502 });
    }
  }

  return new Response("not found", { status: 404 });
}

setInterval(() => {
  const removed = store.sweepExpired();
  for (const code of removed) dropBus(code);
}, config.gcIntervalMs);

const port = await findFreePort(config.port, 20);
Bun.serve({ port, hostname: "0.0.0.0", fetch: handle });

const ttlDays = (config.roomTtlMs / 86_400_000).toFixed(1);
console.log(`\n✓ Hanzi Writer Pad listening on http://0.0.0.0:${port}`);
console.log(`  Room TTL: ${ttlDays} days`);
console.log(`  Data file: ${DATA_FILE}`);
console.log("");
