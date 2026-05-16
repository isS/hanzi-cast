#!/usr/bin/env bash
# 把前端依赖打到 public/vendor/，让站点完全离线可用。
# 第一次部署 / 升级依赖版本时跑一次即可。
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p public/vendor

HANZI_WRITER_VER="3.7"
PINYIN_PRO_VER="3"

echo "→ hanzi-writer@${HANZI_WRITER_VER}"
curl -sSL -o public/vendor/hanzi-writer.min.js \
  "https://cdn.jsdelivr.net/npm/hanzi-writer@${HANZI_WRITER_VER}/dist/hanzi-writer.min.js"

echo "→ pinyin-pro@${PINYIN_PRO_VER}"
curl -sSL -o public/vendor/pinyin-pro.min.js \
  "https://cdn.jsdelivr.net/npm/pinyin-pro@${PINYIN_PRO_VER}/dist/index.js"

echo ""
echo "完成。文件大小："
ls -lh public/vendor/
