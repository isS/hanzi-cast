# Contributing to Hanzi Cast

谢谢愿意改善这个小工具 🙌 — 它是给小朋友查笔顺用的，所以 **简单、稳定、可读** 永远优先于"看起来更聪明"的设计。

If you're more comfortable in English, that's fine — issues / PRs / discussions in either language are welcome.

## Before you start

- **小改动**（拼写、文案、一两行 CSS）→ 直接开 PR，不用问。
- **新功能 / 行为变化**（比如改房间过期逻辑、加新存储字段、动 SSE 协议）→ 先开一个 [Discussion](https://github.com/isS/hanzi-cast/discussions) 或 issue 聊一下。避免你写完发现方向不一致。
- **报 bug** → 开 issue 时附上：用的什么设备 / 浏览器、服务端是 `bun --version`、复现步骤、`data/rooms.json` 里相关房间的状态（脱敏后）。

## Local setup

```bash
bun install
bun server.ts          # http://localhost:3000
bun test               # 全部 38 个 case
bun test tests/rooms.test.ts
bun test -t "sweepExpired"
```

无 lint、无 typecheck 脚本、无打包。Bun 直接跑 `.ts`。前端是手写 HTML/JS，没框架。详细架构看 [`CLAUDE.md`](./CLAUDE.md)。

## What good PRs look like

- **小** — 一次只做一件事。一次改房间存储 + 改 CSS + 重新生成截图 = 拆三个 commit。
- **有测试** — 改了 `src/` 下任何文件，对应 `tests/` 应该有覆盖（修 bug 至少加一个能复现该 bug 的 case）。
- **保留风格** — 现有代码用什么风格就跟着用。不要顺手 "改进" 不相关代码。
- **commit message** — 跟着仓库现有格式：`feat(scope): ...` / `fix(scope): ...` / `docs: ...` / `ui(scope): ...`，第一行 ≤72 字符。
- **不带 `Co-Authored-By: Claude` trailer**。

## UI changes & screenshots

改了 `public/` 下任何 HTML 或视觉行为，请同时更新对应截图，确保 README 和 social preview 仍然准确：

```bash
bun server.ts &
HC_BASE_URL=http://localhost:3000 bun scripts/capture.ts
scripts/make-gif.sh
bun scripts/social.ts
```

只 push 涉及修改的图。社交预览图改了的话，加一句 `gh api -X PATCH /repos/isS/hanzi-cast -F "social_preview=@docs/media/social.png"` 备注在 PR 里，让维护者帮你上传（fork PR 用 API key 上传不到主仓库）。

## Things not to do without prior discussion

- 加新的运行时依赖（项目以"零运行时 deps"为骄傲）
- 引入打包步骤、TypeScript 编译、前端框架
- 改 SSE 事件格式 / 房间 API 路径（会破坏已经在用的设备）
- 把 `data/rooms.json` 或 `data/study.json` 的 schema 改成不向前兼容

## Code of conduct

简单一句：**对小孩友好，对贡献者友好**。这个项目的服务对象是 7 岁左右的孩子，所以涉及内容（curated tips、wordbook、AI 贴士 prompt）请保持安全、积极。

---

不确定怎么做？开个 Discussion 或 issue 问就行 — 比写完返工省事。
