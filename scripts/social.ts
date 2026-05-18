/// <reference types="bun-types" />
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Compose docs/media/social.png — 1280x640 PNG for GitHub social preview.
// Renders an HTML page that overlays display.png + controller.png on a clean
// Apple-style background with brand text, then screenshots the viewport.

const OUT = "docs/media/social.png";
const DISPLAY = readFileSync("docs/media/display.png").toString("base64");
const CONTROLLER = readFileSync("docs/media/controller.png").toString("base64");

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1280px; height: 640px; overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif;
    color: #1d1d1f;
    background:
      radial-gradient(1200px 800px at 30% -10%, #eaf2ff 0%, transparent 60%),
      radial-gradient(800px 600px at 100% 110%, #fff5e6 0%, transparent 60%),
      #f5f5f7;
  }
  .stage { position: relative; width: 1280px; height: 640px; padding: 56px 64px; }
  .brand { position: absolute; top: 56px; left: 64px; }
  .brand .name { font-size: 56px; font-weight: 700; letter-spacing: -0.02em; }
  .brand .sub { font-size: 22px; color: #6e6e73; margin-top: 8px; font-weight: 500; }
  .brand .lead { font-size: 17px; color: #86868b; margin-top: 20px; max-width: 460px; line-height: 1.5; }
  .badges { position: absolute; bottom: 56px; left: 64px; display: flex; gap: 10px; }
  .badge { font-size: 13px; color: #6e6e73; padding: 6px 12px; border: 1px solid #d2d2d7;
    border-radius: 999px; background: rgba(255,255,255,0.7); backdrop-filter: blur(8px); }
  .ipad {
    position: absolute; right: 64px; top: 50%; transform: translateY(-50%) rotate(-3deg);
    width: 520px; height: 390px;
    background: #fff; border-radius: 18px; overflow: hidden;
    box-shadow: 0 30px 60px rgba(0,0,0,0.15), 0 8px 16px rgba(0,0,0,0.08);
    border: 1px solid rgba(0,0,0,0.05);
  }
  .ipad img { width: 100%; height: 100%; object-fit: cover; object-position: center; }
  .phone {
    position: absolute; right: 480px; bottom: 56px;
    width: 200px; height: 410px;
    background: #fff; border-radius: 28px; overflow: hidden;
    box-shadow: 0 24px 50px rgba(0,0,0,0.2), 0 6px 14px rgba(0,0,0,0.1);
    border: 4px solid #1d1d1f;
    transform: rotate(4deg);
  }
  .phone img { width: 100%; height: auto; display: block; }
</style></head><body>
  <div class="stage">
    <div class="brand">
      <div class="name">Hanzi Cast</div>
      <div class="sub">汉字笔顺投屏 · 手机控制 iPad 显示笔顺动画</div>
      <div class="lead">Type a Chinese character on your phone, watch its stroke order animate on iPad. Self-hosted, single Bun process, no build step.</div>
    </div>
    <div class="badges">
      <div class="badge">Bun + TypeScript</div>
      <div class="badge">SSE realtime</div>
      <div class="badge">MIT</div>
    </div>
    <div class="ipad"><img src="data:image/png;base64,${DISPLAY}"/></div>
    <div class="phone"><img src="data:image/png;base64,${CONTROLLER}"/></div>
  </div>
</body></html>`;

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 640 },
  deviceScaleFactor: 1, // PNG must be exactly 1280x640
});
const page = await ctx.newPage();
await page.setContent(html);
await page.waitForLoadState("domcontentloaded");
await page.waitForTimeout(300);
await page.screenshot({ path: OUT, fullPage: false, type: "png" });
await browser.close();
console.log("Wrote", OUT);
