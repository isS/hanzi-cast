import { join } from "node:path";
import qrcode from "qrcode-terminal";
import { firstHanChar } from "./src/han.ts";
import { getLanIp, findFreePort } from "./src/network.ts";
import { RecentChars } from "./src/recent.ts";
import { fetchCharData } from "./src/charData.ts";
import { SSEBroadcaster } from "./src/sse.ts";

const ROOT = import.meta.dir;
const PUBLIC_DIR = join(ROOT, "public");
const CACHE_DIR = join(ROOT, "cache");

const recent = new RecentChars(10);
const bus = new SSEBroadcaster();
let lastWord: string | null = null;

function snapshot() {
  return { word: lastWord, recent: recent.list() };
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (req.method === "GET" && path === "/") {
    return new Response(Bun.file(join(PUBLIC_DIR, "controller.html")));
  }
  if (req.method === "GET" && path === "/display") {
    return new Response(Bun.file(join(PUBLIC_DIR, "display.html")));
  }
  if (req.method === "GET" && path === "/events") {
    const res = bus.subscribe();
    queueMicrotask(() => bus.broadcast(snapshot()));
    return res;
  }
  if (req.method === "POST" && path === "/set") {
    const body = await req.json().catch(() => ({}));
    const ch = firstHanChar(typeof body.word === "string" ? body.word : "");
    if (!ch) return new Response("请输入汉字", { status: 400 });
    recent.push(ch);
    lastWord = ch;
    bus.broadcast(snapshot());
    return Response.json({ ok: true, word: ch });
  }
  if (req.method === "GET" && path.startsWith("/char-data/")) {
    const ch = decodeURIComponent(path.slice("/char-data/".length));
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

const port = await findFreePort(3000, 20);
const ip = getLanIp();
Bun.serve({ port, hostname: "0.0.0.0", fetch: handle });

const ctrlUrl = `http://${ip}:${port}/`;
const dispUrl = `http://${ip}:${port}/display`;

console.log(`\n✓ Server ready on port ${port}\n`);
console.log(`📱 控制端 (手机/电脑扫码):`);
console.log(`   ${ctrlUrl}`);
qrcode.generate(ctrlUrl, { small: true });
console.log(`\n🖥️  显示端 (iPad 扫码):`);
console.log(`   ${dispUrl}`);
qrcode.generate(dispUrl, { small: true });
console.log("");
