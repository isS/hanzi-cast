# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
bun install                          # only installs bun-types
bun server.ts                        # run dev server (no build step)
bun test                             # run all tests
bun test tests/rooms.test.ts         # run one test file
bun test -t "sweepExpired"           # run by test name pattern
```

There is no lint, no typecheck script, no bundler. `tsconfig.json` is `noEmit` — TypeScript runs directly via Bun. `package.json` lists no runtime deps; everything is stdlib + Bun built-ins.

## Stack notes (non-obvious)

- **Bun, not Node.** Code uses `Bun.serve`, `Bun.file`, and `bun:test`. Don't add Node-style HTTP, Express, or jest/vitest.
- **TS imports use `.ts` extension** (`allowImportingTsExtensions: true`). Match this in new files — `import { x } from "./foo.ts"`, not `./foo` or `./foo.js`.
- **No frontend framework.** `public/controller.html` and `public/display.html` are plain HTML with inline `<script type="module">`. No bundler, no React, no Vue. Edit the HTML directly.
- **ESM, strict TS, target ESNext.**

## Architecture

`server.ts` is the single entry point: a `Bun.serve` `fetch` handler that pattern-matches paths inline. All state lives in `src/` modules.

**Pairing & realtime state (`src/rooms.ts` + `src/sse.ts`):**
- `RoomStore` keeps rooms in memory and mirrors them to `data/rooms.json` on every mutation. Loaded on startup; expired rooms (>TTL since `lastActiveAt`) are dropped both on load and via `sweepExpired()` on a GC interval.
- Each room has a 6-digit code (`src/codes.ts`), a current `word`, a `recent` LRU list (`src/recent.ts`), and a `paired` flag.
- One `SSEBroadcaster` per room code, held in a `Map` in `server.ts` (`busFor`/`dropBus`). The broadcaster pushes `{ word, recent, paired }` whenever the room mutates. Buses are dropped only when the room is swept.

**Learning profiles (`src/study.ts`):**
- `StudyStore` keeps named profiles (one per kid) in `data/study.json`. Each profile has `today` (due-for-review chars), `history`, and `mastered` (archived "I know this"). Profile IDs are unsecured local labels — no password.
- Spaced repetition: first review 5 days after learning, then ~14 days, then ~30 days. `recordLearned`, `markMastered`, `bindRoom` are the mutation entry points the server calls.

**Hanzi data (`src/charData.ts`):**
- Fetches per-character JSON from unpkg's `hanzi-writer-data@latest` and caches each char to `cache/<char>.json`. After first hit, the server works fully offline. Returns `null` on 404 (unsupported char).

**AI tip service (`src/aiNote.ts`, optional):**
- Activated only when `LLM_API_KEY`, `LLM_BASE_URL`, and `LLM_MODEL` are all set; otherwise `/api/ai-note/:char` returns 503 and the frontend falls back to curated entries in `public/extras.json`.
- OpenAI-compatible chat-completions client. The system prompt (in `aiNote.ts`) constrains output to exactly two lines: `组词1·组词2·组词3` then a 30–70 字 AI-themed sentence tying one of those words to a real 2024–2026 AI product.
- Supports both non-streaming JSON and streaming SSE responses — `server.ts` picks based on the `Accept` header. Streamed events: `words`, `chunk`, `done`, `error`.
- Cache file `data/ai-notes.json` is keyed by char; backward-compatible with older entries that lacked `words`.

**HTTP surface (`server.ts`):**
- `GET /` → controller; `GET /display` → display; `GET /extras.json`, `GET /wordbook.json` → static catalogs.
- `POST /api/rooms` → create. `GET /api/rooms/:code` → snapshot. `GET /api/rooms/:code/events` → SSE stream. `POST /api/rooms/:code/set` → set word (server extracts the first Han char via `firstHanChar` in `src/han.ts` — non-Han input returns 400). `POST /api/rooms/:code/join` → mark paired.
- `GET /api/char-data/:char` and `GET /api/ai-note/:char` (single Han char, validated with `\p{Script=Han}`).

**Config (`src/config.ts`):** `PORT` (default 3000, auto-bumps to next free port via `findFreePort` in `src/network.ts`), `ROOM_TTL_MINUTES` (default 10080 = 7 days), `GC_INTERVAL_SECONDS` (default 60).

## When changing things

- The HTML pages are the UI. If you change an API shape, update the inline JS in `public/controller.html` and `public/display.html` accordingly — there are no typed client bindings.
- `RoomStore.persist()` writes synchronously on every mutation. If you add a hot-path mutation, that's fine for this scale (a household tool) but be aware.
- Tests are in `tests/` and use `bun:test`'s `describe`/`test`/`expect`. They create tmpdirs for file-backed state — follow the same pattern when adding tests that touch `RoomStore` or `AiNoteService`.
- `cache/` and `data/` are gitignored. Don't commit generated character data or room snapshots.
