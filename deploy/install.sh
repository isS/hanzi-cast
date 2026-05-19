#!/usr/bin/env bash
# Hanzi Cast 一键部署到 Ubuntu/Debian 服务器（含 Caddy 反代 + 自动 HTTPS + systemd）。
# 用法：sudo bash install.sh [domain]
#   默认 domain = hanzi.shaojianyi.cn
#
# 前提：
#  - DNS 已经把 <domain> A 记录指向本机公网 IP
#  - 阿里云安全组放行 80 + 443 入站
#  - 本机能访问 GitHub（git clone）和 cloudsmith（apt 源）

set -euo pipefail

DOMAIN="${1:-hanzi.shaojianyi.cn}"
APP_USER="hanzicast"
APP_DIR="/opt/hanzi-cast"
REPO_URL="https://github.com/isS/hanzi-cast.git"

[ "$EUID" -ne 0 ] && { echo "需要 root，请用 sudo bash $0"; exit 1; }

echo "=== 1/8 装 Caddy ==="
if ! command -v caddy >/dev/null; then
  apt-get update -qq
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl ca-certificates >/dev/null
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | sed 's|https://dl.cloudsmith.io|https://dl.cloudsmith.io|' \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq
  apt-get install -y caddy
else
  echo "  Caddy 已安装：$(caddy version | head -1)"
fi

echo "=== 2/8 创建应用用户 $APP_USER ==="
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$APP_USER"
fi

echo "=== 3/8 装 Bun（在 $APP_USER 家目录）==="
if [ ! -x "/home/$APP_USER/.bun/bin/bun" ]; then
  apt-get install -y unzip curl >/dev/null
  sudo -u "$APP_USER" bash -c 'curl -fsSL https://bun.sh/install | bash'
fi
BUN="/home/$APP_USER/.bun/bin/bun"
sudo -u "$APP_USER" "$BUN" --version

echo "=== 4/8 拉代码到 $APP_DIR ==="
if [ ! -d "$APP_DIR/.git" ]; then
  apt-get install -y git >/dev/null
  git clone "$REPO_URL" "$APP_DIR"
  chown -R "$APP_USER:$APP_USER" "$APP_DIR"
else
  echo "  已存在，git pull..."
  sudo -u "$APP_USER" bash -c "cd $APP_DIR && git pull --ff-only"
fi

echo "=== 5/8 bun install ==="
sudo -u "$APP_USER" bash -c "cd $APP_DIR && $BUN install --frozen-lockfile"

echo "=== 6/8 .env 模板（如果还没有） ==="
if [ ! -f "$APP_DIR/.env" ]; then
  cat > "$APP_DIR/.env" <<EOF
# 固定端口（Caddy 反代到 3000）
PORT=3000

# 房间默认 TTL：30 天（公网部署适当延长，方便回访）
ROOM_TTL_MINUTES=43200

# LLM（可选，填后启用 AI 通识贴士。请勿提交到 git）
# LLM_API_KEY=
# LLM_BASE_URL=https://coding.dashscope.aliyuncs.com/v1
# LLM_MODEL=qwen3-coder-plus
EOF
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
  echo "  ⚠️  请稍后 vim $APP_DIR/.env 填 LLM_API_KEY（可选）"
fi

echo "=== 7/8 配 Caddy 反代 ==="
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
  encode gzip
  reverse_proxy 127.0.0.1:3000 {
    flush_interval -1   # SSE 必须：禁缓冲，事件实时下发
  }
  log {
    output file /var/log/caddy/hanzi-cast.log
    format console
  }
}
EOF
systemctl enable --now caddy
caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl reload caddy

echo "=== 8/8 启动 hanzi-cast systemd 服务 ==="
cat > /etc/systemd/system/hanzi-cast.service <<EOF
[Unit]
Description=Hanzi Cast (bun)
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/.env
ExecStart=$BUN server.ts
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=read-only
ReadWritePaths=$APP_DIR/data $APP_DIR/cache

[Install]
WantedBy=multi-user.target
EOF
mkdir -p "$APP_DIR/data" "$APP_DIR/cache"
chown "$APP_USER:$APP_USER" "$APP_DIR/data" "$APP_DIR/cache"
systemctl daemon-reload
systemctl enable --now hanzi-cast
sleep 2

echo ""
echo "=== status ==="
systemctl --no-pager status hanzi-cast | head -8 || true
echo ""
echo "✓ 完成。访问： https://$DOMAIN/display  （iPad）"
echo "                 https://$DOMAIN/         （手机）"
echo ""
echo "排查："
echo "  日志：  journalctl -u hanzi-cast -f"
echo "  Caddy： journalctl -u caddy -f   /  tail -f /var/log/caddy/hanzi-cast.log"
echo "  改 .env 后：  systemctl restart hanzi-cast"
echo "  更新代码：    cd $APP_DIR && sudo -u $APP_USER git pull && sudo -u $APP_USER $BUN install && systemctl restart hanzi-cast"
