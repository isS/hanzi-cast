# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
bun install                          # only installs bun-types + playwright (devDeps)
bun server.ts                        # run dev server (no build step)
bun test                             # run all tests
bun test tests/rooms.test.ts         # run one test file
bun test -t "sweepExpired"           # run by test name pattern
```

There is no lint, no typecheck script, no bundler. `tsconfig.json` is `noEmit` — TypeScript runs directly via Bun. `package.json` has **zero runtime dependencies**; everything is stdlib + Bun built-ins. Playwright is a devDep used only by the screenshot pipeline (`scripts/`).

## Stack notes (non-obvious)

- **Bun, not Node.** Code uses `Bun.serve`, `Bun.file`, and `bun:test`. Don't add Node-style HTTP, Express, or jest/vitest.
- **TS imports use `.ts` extension** (`allowImportingTsExtensions: true`). Match this in new files — `import { x } from "./foo.ts"`, not `./foo` or `./foo.js`.
- **No frontend framework.** `public/controller.html` and `public/display.html` are plain HTML with inline `<script type="module">`. No bundler, no React, no Vue. Edit the HTML directly.
- **Frontend deps are vendored**, not loaded from a CDN at runtime. `public/vendor/hanzi-writer.min.js` and `public/vendor/pinyin-pro.min.js` are committed to the repo (~360 KB total) so the site works fully offline once running. Refresh with `scripts/fetch-vendor.sh`.
- **ESM, strict TS, target ESNext.**

## Architecture

`server.ts` is the single entry point: a `Bun.serve` `fetch` handler that pattern-matches paths inline. All state lives in `src/` modules. File-backed stores persist to `data/`; nothing requires a database.

**Pairing & realtime state (`src/rooms.ts` + `src/sse.ts`):**
- `RoomStore` keeps rooms in memory and mirrors them to `data/rooms.json` on every mutation. Loaded on startup; expired rooms (>TTL since `lastActiveAt`) are dropped both on load and via `sweepExpired()` on a GC interval.
- Each room has a 6-digit code (`src/codes.ts`), a current `word`, a `recent` LRU list (`src/recent.ts`), and a `paired` flag.
- One `SSEBroadcaster` per room code, held in a `Map` in `server.ts` (`busFor`/`dropBus`). The broadcaster pushes `{ word, recent, paired }` whenever the room mutates. Buses are dropped only when the room is swept.

**Learning profiles (`src/study.ts`):**
- `StudyStore` keeps named profiles (one per kid) in `data/study.json`. Each profile has `today` (due-for-review chars), `history`, and `mastered` (archived "I know this"). Profile IDs are unsecured local labels — no password.
- Spaced repetition: first review 5 days after learning, then ~14 days, then ~30 days. `recordLearned`, `markMastered`, `bindRoom` are the mutation entry points the server calls. Profiles also bind to a room code so the controller can auto-rejoin on return.

**Hanzi data (`src/charData.ts`):**
- Fetches per-character JSON from unpkg's `hanzi-writer-data@latest` and caches each char to `cache/<char>.json`. After first hit, the server works fully offline. Returns `null` on 404 (unsupported char).

**AI info card (`src/aiNote.ts`, optional):**
- Activated only when `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL` are all set; otherwise `/api/ai-note/:char` returns 503 and the frontend falls back to curated entries in `public/extras.json`.
- OpenAI-compatible chat-completions client. The system prompt constrains output to **5 lines**: line 1 = 3 compound words separated by `·`; line 2 = `部首字 · 结构`; line 3 = a ≤25-char kid-friendly definition; line 4 = a ≤20-char example sentence; line 5 = a 30–70 字 AI-themed sentence tying one of the words to a real 2024–2026 AI product. The server returns `{ words, radical, structure, meaning, example, note }`.
- Supports both non-streaming JSON and streaming SSE responses — `server.ts` picks based on the `Accept` header. Streamed events: `words`, `chunk`, `done`, `error`.
- Cache file `data/ai-notes.json` is keyed by char; backward-compatible with older entries that only had `note` (or `words` + `note`).
- A 👎 reject button on the iPad posts to `/api/ai-note/:char/reject`, which invalidates the cache so the next request regenerates.

**Rate limiter (`src/rateLimit.ts`):**
- `RateLimit` class tracks per-IP failure counts and bans for `banMs` after `maxFails` failures. Wired into `POST /api/rooms/:code/join`: bad code → `recordFail` (returns 429 once banned), good code → `recordSuccess`. Periodic `sweep()` clears expired ban entries on the same interval as room GC. Configure via `IP_BAN_MAX_FAILS` (default 3) / `IP_BAN_MINUTES` (default 60). Client IP is extracted via `clientIp()` which trusts `X-Forwarded-For` for reverse-proxy setups.

**HTTP surface (`server.ts`):**
- `GET /` → controller; `GET /display` → display; `GET /extras.json`, `GET /wordbook.json` → static catalogs; `GET /vendor/<file>` → vendored frontend libs (path-traversal guarded).
- Rooms: `POST /api/rooms` (create) · `GET /api/rooms/:code` (snapshot) · `GET /api/rooms/:code/events` (SSE stream) · `POST /api/rooms/:code/set` (set word; optional `profileId` records to study profile; server extracts first Han char via `firstHanChar`) · `POST /api/rooms/:code/join` (mark paired; optional `profileId` binds the room to that profile).
- Profiles: `POST /api/profiles` (ensure exists) · `GET /api/profiles/:id` (snapshot) · `POST /api/profiles/:id/master` (mark a char as "已会").
- Hanzi data: `GET /api/char-data/:char` (single Han char, validated with `\p{Script=Han}`).
- AI info card: `GET /api/ai-note/:char` (single Han char) · `POST /api/ai-note/:char/reject`.

**Config (`src/config.ts`):** `HOST` (default `0.0.0.0`; set to `127.0.0.1` behind a reverse proxy), `PORT` (default 3000, auto-bumps to next free port via `findFreePort` in `src/network.ts`), `ROOM_TTL_MINUTES` (default 10080 = 7 days), `GC_INTERVAL_SECONDS` (default 60), `IP_BAN_MAX_FAILS` (default 3) + `IP_BAN_MINUTES` (default 60) — gate `/api/rooms/:code/join` brute-force attempts.

## Tooling outside the runtime

- **`scripts/capture.ts` + `scripts/social.ts` + `scripts/make-gif.sh`** — Playwright pipeline that drives two browser contexts (iPad 1024×768, phone 430×932) through the real pairing + set-word flow, writes `docs/media/{display,controller,social}.png` and `docs/media/demo.gif`. Re-run any time the UI changes. Requires `ffmpeg` for the GIF step. Details in `docs/media/README.md`.
- **`scripts/fetch-vendor.sh`** — re-downloads `hanzi-writer` and `pinyin-pro` from jsDelivr into `public/vendor/`. Only run when bumping versions.
- **`deploy/install.sh`** — idempotent installer for Ubuntu/Debian VPS (bun + Caddy reverse proxy + systemd unit + persisted `data/` at `/opt/hanzi-cast/data/`). Companion guide in `deploy/README.md`.

## When changing things

- The HTML pages are the UI. If you change an API shape, update the inline JS in `public/controller.html` and `public/display.html` accordingly — there are no typed client bindings.
- After any change to `public/*.html` or visual behavior, regenerate media: `bun scripts/capture.ts && scripts/make-gif.sh && bun scripts/social.ts`. Otherwise the README screenshots and social preview drift.
- `RoomStore.persist()` and `StudyStore.persist()` write synchronously on every mutation. Fine for household scale but be aware on hot paths.
- Tests live in `tests/` and use `bun:test`'s `describe`/`test`/`expect`. File-backed tests create tmpdirs — follow that pattern when adding tests for `RoomStore`, `StudyStore`, or `AiNoteService`.
- `cache/`, `data/`, `node_modules/`, and `docs/media/.videos/` are gitignored. `public/vendor/` is explicitly **un**ignored (overrides a global rule) — see `.gitignore`.
- Don't add a `Co-Authored-By: Claude` trailer to commits (per `CONTRIBUTING.md`).
