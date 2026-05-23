import { join } from "node:path";
import { firstHanChar } from "./src/han.ts";
import { findFreePort } from "./src/network.ts";
import { fetchCharData } from "./src/charData.ts";
import { SSEBroadcaster } from "./src/sse.ts";
import { RoomStore } from "./src/rooms.ts";
import { config } from "./src/config.ts";
import { AiNoteService } from "./src/aiNote.ts";
import { StudyStore } from "./src/study.ts";
import { RateLimit, clientIp } from "./src/rateLimit.ts";

const ROOT = import.meta.dir;
const PUBLIC_DIR = join(ROOT, "public");
const CACHE_DIR = join(ROOT, "cache");
const DATA_FILE = join(ROOT, "data", "rooms.json");
const AI_NOTES_FILE = join(ROOT, "data", "ai-notes.json");
const STUDY_FILE = join(ROOT, "data", "study.json");

const store = new RoomStore({ ttlMs: config.roomTtlMs, dataFile: DATA_FILE });
const study = new StudyStore({ dataFile: STUDY_FILE });
const buses = new Map<string, SSEBroadcaster>();
const joinLimiter = new RateLimit({
  maxFails: config.ipBanMaxFails,
  banMs: config.ipBanMs,
});

const LLM_API_KEY = process.env.LLM_API_KEY;
const LLM_BASE_URL = process.env.LLM_BASE_URL;
const LLM_MODEL = process.env.LLM_MODEL;
const aiNotes = LLM_API_KEY && LLM_BASE_URL && LLM_MODEL
  ? new AiNoteService({
      apiKey: LLM_API_KEY,
      baseUrl: LLM_BASE_URL,
      model: LLM_MODEL,
      cacheFile: AI_NOTES_FILE,
    })
  : null;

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
  if (method === "GET" && path === "/wordbook.json") {
    return new Response(Bun.file(join(PUBLIC_DIR, "wordbook.json")));
  }
  if (method === "GET" && path.startsWith("/vendor/")) {
    const rel = path.slice("/vendor/".length);
    if (rel.includes("..") || rel.includes("/")) return new Response("not found", { status: 404 });
    return new Response(Bun.file(join(PUBLIC_DIR, "vendor", rel)));
  }

  if (method === "POST" && path === "/api/rooms") {
    const room = store.create();
    return Response.json({ code: room.code });
  }

  if (method === "POST" && path === "/api/profiles") {
    const body = (await req.json().catch(() => ({}))) as { profileId?: unknown };
    if (typeof body.profileId !== "string") return new Response("请输入学习账号", { status: 400 });
    try {
      return Response.json(study.ensureProfile(body.profileId));
    } catch (e) {
      return new Response((e as Error).message, { status: 400 });
    }
  }

  const profileMatch = path.match(/^\/api\/profiles\/([^/]+)(\/master)?$/);
  if (profileMatch) {
    const profileId = decodeURIComponent(profileMatch[1]);
    const sub = profileMatch[2];

    if (!sub && method === "GET") {
      try {
        return Response.json(study.ensureProfile(profileId));
      } catch (e) {
        return new Response((e as Error).message, { status: 400 });
      }
    }

    if (sub === "/master" && method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { word?: unknown };
      const ch = firstHanChar(typeof body.word === "string" ? body.word : "");
      if (!ch) return new Response("请输入汉字", { status: 400 });
      try {
        return Response.json(study.markMastered(profileId, ch));
      } catch (e) {
        return new Response((e as Error).message, { status: 400 });
      }
    }
  }

  const roomMatch = path.match(/^\/api\/rooms\/(\d{6})(\/(events|set|join))?$/);
  if (roomMatch) {
    const code = roomMatch[1];
    const sub = roomMatch[3];

    // join 是唯一计入"失败配对"的入口，单独处理 ban 逻辑
    if (sub === "join" && method === "POST") {
      const ip = clientIp(req);
      const banLeft = joinLimiter.bannedFor(ip);
      if (banLeft > 0) {
        const mins = Math.ceil(banLeft / 60_000);
        return new Response(`错误次数过多，请 ${mins} 分钟后再试`, { status: 429 });
      }
      const r = store.get(code);
      if (!r) {
        const triggered = joinLimiter.recordFail(ip);
        return new Response(
          triggered ? "错误次数过多，已暂时封禁" : "配对码错误",
          { status: triggered ? 429 : 404 },
        );
      }
      joinLimiter.recordSuccess(ip);

      const body = (await req.json().catch(() => ({}))) as { profileId?: unknown };
      let profile = null;
      if (typeof body.profileId === "string" && body.profileId.trim()) {
        try {
          profile = study.bindRoom(body.profileId, code);
        } catch (e) {
          return new Response((e as Error).message, { status: 400 });
        }
      }
      const updated = store.markPaired(code);
      if (!updated) return new Response("room not found", { status: 404 });
      busFor(code).broadcast({ word: updated.word, recent: updated.recent, paired: updated.paired });
      return Response.json({ ok: true, profile });
    }

    // 其他子路由：room 不存在直接 404，不计入失败次数（这些不是配对流程）
    const room = store.get(code);
    if (!room) return new Response("room not found", { status: 404 });

    if (!sub && method === "GET") {
      return Response.json({ code: room.code, word: room.word, recent: room.recent, paired: room.paired });
    }

    if (sub === "events" && method === "GET") {
      const bus = busFor(code);
      const res = bus.subscribe();
      store.touch(code);
      queueMicrotask(() => {
        const latest = store.get(code);
        if (latest) bus.broadcast({ word: latest.word, recent: latest.recent, paired: latest.paired });
      });
      return res;
    }

    if (sub === "set" && method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { word?: unknown; profileId?: unknown };
      const ch = firstHanChar(typeof body.word === "string" ? body.word : "");
      if (!ch) return new Response("请输入汉字", { status: 400 });
      let profile = null;
      if (typeof body.profileId === "string" && body.profileId.trim()) {
        try {
          profile = study.recordLearned(body.profileId, ch);
        } catch (e) {
          return new Response((e as Error).message, { status: 400 });
        }
      }
      const updated = store.setWord(code, ch);
      busFor(code).broadcast({ word: updated.word, recent: updated.recent, paired: updated.paired });
      return Response.json({ ok: true, word: ch, profile });
    }
  }

  if (method === "POST" && path.startsWith("/api/ai-note/") && path.endsWith("/reject")) {
    if (!aiNotes) return new Response("ai note disabled", { status: 503 });
    const ch = decodeURIComponent(path.slice("/api/ai-note/".length, path.length - "/reject".length));
    if (!/^\p{Script=Han}$/u.test(ch)) return new Response("expect a single han char", { status: 400 });
    return Response.json(aiNotes.rejectNote(ch));
  }

  if (method === "GET" && path.startsWith("/api/ai-note/")) {
    if (!aiNotes) return new Response("ai note disabled", { status: 503 });
    const ch = decodeURIComponent(path.slice("/api/ai-note/".length));
    if (!/^\p{Script=Han}$/u.test(ch)) return new Response("expect a single han char", { status: 400 });

    const wantStream = (req.headers.get("accept") ?? "").includes("text/event-stream");
    if (!wantStream) {
      try {
        const r = await aiNotes.getNote(ch);
        return Response.json({
          char: ch,
          words: r.words,
          radical: r.radical, structure: r.structure,
          meaning: r.meaning, example: r.example,
          note: r.note,
        });
      } catch (e) {
        return new Response(`ai note error: ${(e as Error).message}`, { status: 502 });
      }
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        try {
          await aiNotes!.streamNote(ch, {
            onWords: (words) => send("words", { words }),
            onMeta: (meta) => send("meta", meta),
            onMeaning: (meaning) => send("meaning", { meaning }),
            onExample: (example) => send("example", { example }),
            onChunk: (chunk) => send("chunk", { text: chunk }),
          });
          send("done", { ok: true });
        } catch (e) {
          send("error", { message: (e as Error).message });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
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
  joinLimiter.sweep();
}, config.gcIntervalMs);

const port = await findFreePort(config.port, 20);
Bun.serve({ port, hostname: config.host, fetch: handle, idleTimeout: 150 });

const ttlDays = (config.roomTtlMs / 86_400_000).toFixed(1);
console.log(`\n✓ Hanzi Cast listening on http://${config.host}:${port}`);
console.log(`  Room TTL: ${ttlDays} days`);
console.log(`  Data file: ${DATA_FILE}`);
console.log(`  Study file: ${STUDY_FILE}`);
console.log(`  AI notes:  ${aiNotes ? `enabled (${LLM_MODEL})` : "disabled (set LLM_API_KEY/LLM_BASE_URL/LLM_MODEL)"}`);
console.log(`  IP ban:    after ${config.ipBanMaxFails} bad join attempts → ban ${(config.ipBanMs / 60_000).toFixed(0)} min`);
console.log("");
