#!/usr/bin/env bash
# Stitch the two recorded webm files into a side-by-side demo.gif.
set -euo pipefail

VIDEO_DIR="docs/media/.videos"
OUT="docs/media/demo.gif"
IPAD="$VIDEO_DIR/ipad.webm"
PHONE="$VIDEO_DIR/phone.webm"

if [[ ! -f "$IPAD" || ! -f "$PHONE" ]]; then
  echo "missing $IPAD or $PHONE — run 'bun scripts/capture.ts' first" >&2
  exit 1
fi

TMP="$VIDEO_DIR/.tmp"
mkdir -p "$TMP"
STACKED="$TMP/stacked.mp4"
PALETTE="$TMP/palette.png"

# Side-by-side: phone left (narrow), iPad right. Pad both to the same height
# (540 px) and let the shorter video freeze on its last frame.
ffmpeg -y \
  -i "$PHONE" -i "$IPAD" \
  -filter_complex "
    [0:v]crop=iw:ih*0.75:0:0,scale=-2:540,tpad=stop_mode=clone:stop_duration=10[ph];
    [1:v]scale=-2:540,tpad=stop_mode=clone:stop_duration=10[ip];
    [ph][ip]hstack=inputs=2,trim=start=1.6:end=9.6,setpts=PTS-STARTPTS,fps=15
  " "$STACKED" 2>/dev/null

# Generate palette for high-quality GIF at modest size
ffmpeg -y -i "$STACKED" \
  -vf "fps=15,scale=900:-1:flags=lanczos,palettegen=stats_mode=diff" \
  "$PALETTE" 2>/dev/null

ffmpeg -y -i "$STACKED" -i "$PALETTE" \
  -filter_complex "fps=15,scale=900:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5" \
  "$OUT" 2>/dev/null

rm -rf "$TMP"
ls -lh "$OUT"
