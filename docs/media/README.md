# Media assets

Used by the project README and GitHub social preview. Regenerate any time the UI changes.

| File | Source | Dimensions |
|---|---|---|
| `display.png` | `scripts/capture.ts` (Playwright, iPad viewport 1024×768 @2x) | 2048×1536 |
| `controller.png` | `scripts/capture.ts` (Playwright, iPhone viewport 430×932 @3x, clipped to top 600 px) | 1290×1800 |
| `demo.gif` | `scripts/capture.ts` (Playwright video) → `scripts/make-gif.sh` (ffmpeg hstack + palette) | 900×~500 |
| `social.png` | `scripts/social.ts` (Playwright renders an HTML composition over `display.png` + `controller.png`) | 1280×640 |

## Regenerate

```bash
# 1. Make sure the dev server is running (any port)
bun server.ts &

# 2. Capture stills + record videos
HC_BASE_URL=http://localhost:3000 bun scripts/capture.ts

# 3. Build the GIF from recorded videos
scripts/make-gif.sh

# 4. Compose social.png
bun scripts/social.ts
```

Environment variables for `capture.ts`:
- `HC_BASE_URL` (default `http://localhost:4200`) — where the server is reachable
- `HC_CHAR` (default `梦`) — the hero character shown on iPad
- `HC_PROFILE` (default `小宝`) — display name used on the controller

## Upload social preview to GitHub

```bash
gh api -X PATCH /repos/isS/hanzi-cast \
  -F "social_preview=@docs/media/social.png"
```
