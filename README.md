# Hanzi Cast

[![CI](https://github.com/isS/hanzi-cast/actions/workflows/ci.yml/badge.svg)](https://github.com/isS/hanzi-cast/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Bun](https://img.shields.io/badge/runtime-Bun-fbf0df.svg)](https://bun.sh)

> Cast Chinese stroke-order animations from your phone to an iPad. Pair with a 6-digit code, type a hanzi, watch it animate. Self-hosted, single Bun process, no build step.

给一年级孩子查汉字笔顺的小工具。iPad 显示笔顺动画，手机控制写哪个字。多设备配对、本地或自托管。控制端支持轻量学习账号，用来记录复习历史和"已会"归档。

<p align="center">
  <img src="docs/media/demo.gif" alt="Demo: 手机输入 → iPad 笔顺动画 实时同步" width="900" />
</p>

<table align="center">
  <tr>
    <td align="center" width="55%"><img src="docs/media/display.png" alt="iPad 笔顺动画：米字格 + 笔顺号 + 拼音 + 组词" /><br/><sub>iPad · 笔顺动画 + 米字格</sub></td>
    <td align="center" width="30%"><img src="docs/media/controller.png" alt="手机控制端：输入框 + 最近用过 + 学习档案" /><br/><sub>手机 · 控制端</sub></td>
  </tr>
</table>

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
```

## 用法

1. **iPad 上打开** `http://<服务器IP>:3000/display`
   屏幕中央显示一个 6 位配对码（例如 `384-617`）。
2. **手机上打开** `http://<服务器IP>:3000/`
   输入学习账号（如孩子名字）→ 输入 iPad 上的 6 位码 → 加入房间。
3. 手机输入汉字，或从"生字本 / 今日复习 / 历史"点字 → iPad 实时显示笔顺动画。
4. iPad 点屏幕重播；手机"最近用过"快速回放；点字旁的"✓"可标记"我会了"，移入已会归档。
5. 下次用同一个学习账号打开控制端，会优先恢复绑定的房间；如果房间过期，再重新输入 iPad 上的新码。
6. iPad 右上角长按"房间 xxx-xxx"3 秒可强制重新配对（换房间或忘码时用）。

## 配置（环境变量）

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | 3000 | 监听端口；占用则顺延 |
| `ROOM_TTL_MINUTES` | 10080（7 天） | 房间无活动多久后自动清除 |
| `GC_INTERVAL_SECONDS` | 60 | GC 扫描间隔（调小可加速过期回收，测试用） |
| `LLM_API_KEY` | — | OpenAI 兼容 API 的 key；不设则 AI 贴士回退到 `public/extras.json` 精选 |
| `LLM_BASE_URL` | — | 如 `https://coding.dashscope.aliyuncs.com/v1`（阿里云百炼）、`https://api.deepseek.com/v1`、`https://api.openai.com/v1` |
| `LLM_MODEL` | — | 如 `qwen3.6-plus`、`deepseek-chat`、`gpt-4o-mini` |

例：`ROOM_TTL_MINUTES=60 bun server.ts` → 房间 1 小时无活动失效。

参考 `.env.example`。

## 数据

- 字形：[hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)，约 9500 字。首次拉一次（约 100ms），之后缓存到 `cache/`，断网也能用。
- 房间状态：写入 `data/rooms.json`，重启自动恢复。
- 学习档案：写入 `data/study.json`。学习账号只是本地档案 ID，不设密码；每次学过的字会进入历史，首次 5 天后进入"今日复习"，再次复习后间隔约 14 天，后续约 30 天。点"✓"后进入已会归档。
- 精选 AI 通识贴士：`public/extras.json`，~43 个一年级常用字。
- 动态生成 AI 贴士（可选）：未在精选里的字，若配置了 LLM 三件套，前端开"AI 小贴士"开关时会调用 LLM 生成一句话，缓存到 `data/ai-notes.json`。首次约 1 分钟，之后秒回。

## 部署

最简单：在家里一台常开 Mac/树莓派上 `bun server.ts`，把它的局域网 IP 告诉家人。

若要从外网访问：在路由器做端口映射或用反向代理（Caddy/nginx）套 HTTPS。

> 安全提示：配对码即凭证。公网部署时建议加 basic auth 或限制访问源。

## 测试

```bash
bun test                          # 全部
bun test tests/rooms.test.ts      # 单文件
bun test -t "sweepExpired"        # 按名字
```

## License

[MIT](LICENSE) © 2026 shaojianyi

Built on top of [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) by @chanind.
