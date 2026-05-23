# Hanzi Cast

[![CI](https://github.com/isS/hanzi-cast/actions/workflows/ci.yml/badge.svg)](https://github.com/isS/hanzi-cast/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Bun](https://img.shields.io/badge/runtime-Bun-fbf0df.svg)](https://bun.sh)

> Cast Chinese stroke-order animations from your phone to an iPad. Pair with a 6-digit code, type a hanzi, watch it animate. Self-hosted, single Bun process, no build step.

给一年级孩子查汉字笔顺的小工具。iPad 显示笔顺动画，手机控制写哪个字。多设备配对、本地或自托管。控制端支持轻量学习账号，用来记录复习历史和"已会"归档。

<p align="center">
  <img src="docs/media/demo.gif" alt="手机输入 → iPad 笔顺动画 实时同步" width="720" />
</p>

<p align="center">
  <img src="docs/media/display.png" alt="iPad 笔顺动画（米字格 / 笔顺号 / 起笔红点）" width="360" />
  &nbsp;
  <img src="docs/media/controller.png" alt="手机控制端（输入 / 最近用过 / 生字本）" width="240" />
</p>

## 启动 / Quick start

```bash
bun install
bun server.ts
```

打印示例 / Output:
```
✓ Hanzi Cast listening on http://0.0.0.0:3000
  Room TTL: 7 days
  Data file: /path/to/hanzi-cast/data/rooms.json
  Study file: /path/to/hanzi-cast/data/study.json
  AI notes:  enabled (qwen3-coder-plus)
```

## 用法

1. **iPad 上打开** `http://<服务器IP>:3000/display`
   屏幕中央显示一个 6 位配对码（例如 `384-617`）。
2. **手机上打开** `http://<服务器IP>:3000/`
   输入学习账号（如孩子名字）→ 输入 iPad 上的 6 位码 → 加入房间。
3. 手机输入汉字，或从"生字本 / 今日复习 / 历史"点字 → iPad 实时显示笔顺动画 + 拼音四线三格 + 米字格。
4. iPad 点屏幕重播；手机"最近用过"快速回放；点字旁的"✓"可标记"我会了"，移入已会归档。
5. 下次用同一个学习账号打开控制端，会优先恢复绑定的房间；如果房间过期，再重新输入 iPad 上的新码。
6. iPad 右上角长按"房间 xxx-xxx"3 秒可强制重新配对（换房间或忘码时用）。

## 配置（环境变量）

| 变量 | 默认 | 说明 |
|---|---|---|
| `HOST` | `0.0.0.0` | 监听地址；反代部署时设为 `127.0.0.1` |
| `PORT` | 3000 | 监听端口；占用则顺延 |
| `ROOM_TTL_MINUTES` | 10080（7 天） | 房间无活动多久后自动清除 |
| `GC_INTERVAL_SECONDS` | 60 | GC 扫描间隔（调小可加速过期回收，测试用） |
| `LLM_API_KEY` | — | OpenAI 兼容 API 的 key；不设则 AI 信息卡回退到 `public/extras.json` 精选 |
| `LLM_BASE_URL` | — | 如 `https://coding.dashscope.aliyuncs.com/v1`（阿里云百炼）、`https://api.deepseek.com/v1`、`https://api.openai.com/v1` |
| `LLM_MODEL` | — | 如 `qwen3-coder-plus`、`deepseek-chat`、`gpt-4o-mini` |

例：`ROOM_TTL_MINUTES=60 bun server.ts` → 房间 1 小时无活动失效。

参考 `.env.example`。

## 数据

- **字形**：[hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)，约 9500 字。首次拉一次（约 100ms），之后缓存到 `cache/`，断网也能用。
- **前端依赖**：`public/vendor/` 内含 `hanzi-writer.min.js` + `pinyin-pro.min.js`（用 `scripts/fetch-vendor.sh` 拉取并提交进仓库），不走 CDN，站点完全离线可用。
- **房间状态**：写入 `data/rooms.json`，重启自动恢复。
- **学习档案**：写入 `data/study.json`。学习账号只是本地档案 ID，不设密码；每次学过的字会进入历史，首次 5 天后进入"今日复习"，再次复习后间隔约 14 天，后续约 30 天。点"✓"后进入已会归档。
- **精选信息卡**：`public/extras.json`，~43 个一年级常用字，含拼音 / 组词 / AI 通识贴士。
- **动态生成 AI 信息卡**（可选）：未在精选里的字，若配置了 LLM 三件套，前端打开"AI 小贴士"开关时会调 LLM 生成一张含 5 项的卡片 — 组词、部首/结构、释义、例句、一句 AI 通识贴士，缓存到 `data/ai-notes.json`。首次约 1~2 秒（流式），之后秒回。iPad 上点 👎 可拒绝，下次重新生成。

## 部署

**本地局域网**：在家里一台常开 Mac / 树莓派上 `bun server.ts`，把它的局域网 IP 告诉家人。

**公网部署**：见 [`deploy/README.md`](./deploy/README.md) — Aliyun ECS（或任意 Ubuntu/Debian VPS）一键脚本，自带 Caddy 反代 + Let's Encrypt 自动 HTTPS + systemd 守护：
```bash
sudo bash deploy/install.sh hanzi.your-domain.com
```

> 安全提示：配对码即凭证。公网部署时建议加 basic auth 或限制访问源。

## 测试

```bash
bun test                          # 全部
bun test tests/rooms.test.ts      # 单文件
bun test -t "sweepExpired"        # 按名字
```

## Contributing

PR / issue / [Discussions](https://github.com/isS/hanzi-cast/discussions) 都欢迎。提 PR 前看一眼 [`CONTRIBUTING.md`](./CONTRIBUTING.md)：小改动直接来，行为变化先开 Discussion 聊一下。

## License

[MIT](LICENSE) © 2026 shaojianyi

Built on top of [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) by @chanind.
