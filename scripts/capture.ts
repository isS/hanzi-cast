/// <reference types="bun-types" />
import { chromium, type BrowserContext, type Page } from "playwright";
import { existsSync, mkdirSync, readdirSync, statSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.HC_BASE_URL ?? "http://localhost:4200";
const OUT_DIR = "docs/media";
const VIDEO_DIR = "docs/media/.videos";
const HANZI = process.env.HC_CHAR ?? "梦";
const PROFILE = process.env.HC_PROFILE ?? "小宝";

mkdirSync(OUT_DIR, { recursive: true });
if (existsSync(VIDEO_DIR)) rmSync(VIDEO_DIR, { recursive: true, force: true });
mkdirSync(VIDEO_DIR, { recursive: true });

async function getPairCode(ipad: Page): Promise<string> {
  await ipad.waitForFunction(
    () => {
      const els = document.querySelectorAll("#digits .digit");
      if (els.length !== 6) return false;
      return [...els].every((d) => /^\d$/.test((d.textContent ?? "").trim()));
    },
    { timeout: 15_000 }
  );
  return ipad.$$eval("#digits .digit", (els) =>
    els.map((e) => (e.textContent ?? "").trim()).join("")
  );
}

async function pairPhone(phone: Page, code: string, profile: string) {
  await phone.waitForSelector("#profile-input", { state: "visible" });
  await phone.fill("#profile-input", profile);
  await phone.click("#profile-btn");
  // After clicking, either #pairing shows (new profile) or #controlling shows (auto-rejoin).
  await phone.waitForFunction(() => {
    const vis = (id: string) => {
      const el = document.getElementById(id);
      return !!el && getComputedStyle(el).display !== "none";
    };
    return vis("pairing") || vis("controlling");
  }, { timeout: 15_000 });
  const inControlling = await phone.locator("#controlling").isVisible();
  if (inControlling) {
    // Could be wrong room — check tag text contains our target code
    const tag = await phone.locator("#tag-text").textContent();
    if (!tag?.includes(code)) {
      await phone.click("#leave");
      await phone.waitForSelector("#pair-input", { state: "visible" });
    } else {
      return; // already paired to the right room
    }
  }
  await phone.fill("#pair-input", code);
  await phone.click("#pair-btn");
  await phone.waitForSelector("#controlling", { state: "visible" });
}

async function setWord(code: string, word: string) {
  const res = await fetch(`${BASE}/api/rooms/${code}/set`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ word }),
  });
  if (!res.ok) throw new Error(`setWord ${word} failed: ${res.status} ${await res.text()}`);
}

const browser = await chromium.launch({ headless: true });

// ───────────────────────── PHASE 1 · stills ─────────────────────────
console.log("Phase 1: stills");

const ipadCtx = await browser.newContext({
  viewport: { width: 1024, height: 768 },
  deviceScaleFactor: 2,
});
const ipad = await ipadCtx.newPage();
await ipad.goto(`${BASE}/display`, { waitUntil: "domcontentloaded" });
const code = await getPairCode(ipad);
console.log("  Display room code:", code);

const phoneCtx = await browser.newContext({
  viewport: { width: 430, height: 932 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const phone = await phoneCtx.newPage();
await phone.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
await pairPhone(phone, code, PROFILE);
await ipad.waitForSelector("#linked", { state: "visible" });
console.log("  Paired");

// Pre-warm recent list so controller shows real chips
const recents = ["你", "好", "画", "猫"];
for (const c of recents) {
  await setWord(code, c);
  await ipad.waitForTimeout(150);
}

// Hero char last → display lands on this
await setWord(code, HANZI);
await ipad.waitForSelector("#ready", { state: "visible" });
await ipad.waitForSelector("#stage-wrap svg", { state: "visible" });

// Give the stroke animation 5s to fully finish (long enough for 11-stroke 梦)
await ipad.waitForTimeout(5_000);

await ipad.screenshot({ path: join(OUT_DIR, "display.png"), fullPage: false });
console.log("  Wrote display.png");

// Fill the input with a fresh char (different from recent) so the screenshot
// tells a story: "iPad 在显示 梦，用户正在输入下一个 跑"
await phone.click("#word");
await phone.fill("#word", "跑");
await phone.waitForTimeout(400);

// Clip just below 最近用过 chips — skip empty study stats / 暂无 lists
await phone.screenshot({
  path: join(OUT_DIR, "controller.png"),
  clip: { x: 0, y: 0, width: 430, height: 600 },
});
console.log("  Wrote controller.png");

await phoneCtx.close();
await ipadCtx.close();

// ───────────────────────── PHASE 2 · GIF demo ─────────────────────────
console.log("Phase 2: GIF recording");

const ipadCtxV = await browser.newContext({
  viewport: { width: 1024, height: 768 },
  recordVideo: { dir: VIDEO_DIR, size: { width: 1024, height: 768 } },
});
const ipadV = await ipadCtxV.newPage();
await ipadV.goto(`${BASE}/display`, { waitUntil: "domcontentloaded" });
const code2 = await getPairCode(ipadV);
console.log("  Demo room code:", code2);

const phoneCtxV = await browser.newContext({
  viewport: { width: 430, height: 932 },
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: VIDEO_DIR, size: { width: 430, height: 932 } },
});
const phoneV = await phoneCtxV.newPage();
await phoneV.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
await pairPhone(phoneV, code2, PROFILE + "-demo");
await ipadV.waitForSelector("#linked", { state: "visible" });
await ipadV.waitForTimeout(800);

// The actual demo: type & submit, watch animation
await phoneV.click("#word");
await phoneV.fill("#word", HANZI);
await phoneV.waitForTimeout(500);
await phoneV.click("form#f button.go");
await ipadV.waitForSelector("#ready", { state: "visible" });
// hold for animation
await ipadV.waitForTimeout(6_000);

// Close to flush videos to disk
const ipadVideo = ipadV.video();
const phoneVideo = phoneV.video();
await phoneCtxV.close();
await ipadCtxV.close();

const ipadVideoPath = await ipadVideo!.path();
const phoneVideoPath = await phoneVideo!.path();
const ipadFinal = join(VIDEO_DIR, "ipad.webm");
const phoneFinal = join(VIDEO_DIR, "phone.webm");
renameSync(ipadVideoPath, ipadFinal);
renameSync(phoneVideoPath, phoneFinal);
console.log("  Videos:", ipadFinal, phoneFinal);

await browser.close();
console.log("Done.");
