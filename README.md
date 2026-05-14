# Hanzi Writer Pad

给一年级孩子查汉字笔顺的小工具。iPad 显示笔顺动画，手机控制写哪个字。多设备配对、本地或自托管。

## 启动

```bash
cd hanzi-writer-pad
bun install
bun server.ts
```

打印示例：
```
✓ Hanzi Writer Pad listening on http://0.0.0.0:3000
  Room TTL: 7 days
  Data file: /path/to/hanzi-writer-pad/data/rooms.json
```

## 用法

1. **iPad 上打开** `http://<服务器IP>:3000/display`
   屏幕中央显示一个 6 位配对码（例如 `384-617`）。
2. **手机上打开** `http://<服务器IP>:3000/`
   输入 iPad 上的 6 位码 → 加入房间。
3. 手机输入汉字 → iPad 实时显示笔顺动画。
4. iPad 点屏幕重播；手机"最近用过"快速回放。
5. iPad 右上角长按"房间 xxx-xxx"3 秒可强制重新配对（换房间或忘码时用）。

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

## 数据

- 字形：[hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)，约 9500 字。首次拉一次（约 100ms），之后缓存到 `cache/`，断网也能用。
- 房间状态：写入 `data/rooms.json`，重启自动恢复。
- 精选 AI 通识贴士：`public/extras.json`，~43 个一年级常用字。
- 动态生成 AI 贴士（可选）：未在精选里的字，若配置了 LLM 三件套，前端开"AI 小贴士"开关时会调用 LLM 生成一句话，缓存到 `data/ai-notes.json`。首次约 1 分钟，之后秒回。

## 部署

最简单：在家里一台常开 Mac/树莓派上 `bun server.ts`，把它的局域网 IP 告诉家人。

若要从外网访问：在路由器做端口映射或用反向代理（Caddy/nginx）套 HTTPS。

> 安全提示：配对码即凭证。公网部署时建议加 basic auth 或限制访问源。

## 测试

```bash
bun test
```
