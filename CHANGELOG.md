# Changelog

All notable changes to this project will be documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-05-17

Initial public release.

### Features
- Phone-to-iPad pairing via 6-digit code, realtime sync over SSE.
- Stroke-order animation via [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) (~9500 chars), with on-disk cache for offline use.
- 米字格 / 田字格 grid switcher, radical color, stroke count, stroke-number labels.
- "最近用过" recent-char list on the controller, with persistence across restarts.
- Themed wordbook (`public/wordbook.json`) for one-tap dispatch.
- Optional AI tip per character (OpenAI-compatible chat-completions API): one common compound word + one 30–70 字 sentence relating it to a real 2024–2026 AI product. Cached to `data/ai-notes.json`.
- Fallback to curated tips in `public/extras.json` when no LLM is configured.

[0.1.0]: https://github.com/isS/hanzi-cast/releases/tag/v0.1.0
