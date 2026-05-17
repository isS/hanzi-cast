# Media for README & social preview

This folder is referenced from the project README. Put your captures here with these exact filenames:

| File | What | Used for | Target size |
|---|---|---|---|
| `demo.gif` | 6–10 秒 GIF：手机输入一个字 → iPad 立刻出笔顺动画 | README hero | ≤ 5 MB, 720 px wide |
| `display.png` | iPad 单屏：笔顺动画 + 米字格 + 笔顺号 + 起笔红点 | README screenshots | ~1200×900 |
| `controller.png` | 手机单屏：输入框 + 最近用过 + 生字本入口 | README screenshots | ~750×1200 |
| `social.png` | 横屏拼图：左侧手机 + 右侧 iPad（同一时刻） | GitHub social preview | **1280×640 PNG, ≤1 MB** |

## How to capture (macOS)

Local dev server is already running at `http://192.168.31.86:4200` (LAN IP) or `http://localhost:4200`.

### Stills (still screens)
- `Cmd+Shift+5` → 选区域 → 保存
- 或用 [CleanShot X](https://cleanshot.com/) / [Shottr](https://shottr.cc/) 做边角圆滑
- iPad 截图：iPad 上按电源 + Home（或电源 + 音量上），通过 AirDrop 传到 Mac

### GIF
- 推荐 [Kap](https://getkap.co/)（免费、开源）或 [LICEcap](https://www.cockos.com/licecap/)
- 录制时间控制在 **6–10 秒**，帧率 15fps 即可
- 录制内容建议：
  1. 镜头先停在已配对的手机界面（输入框、最近用过若干）
  2. 在手机里输入一个常见字（如 `跑`、`梦`、`画`）
  3. 立刻切到 iPad 画面，让笔顺动画完整跑一遍
  4. 可以是分屏录制（推荐）：左半屏 mobile mockup / 浏览器手机视图，右半屏 iPad
- 用 [Gifski](https://gif.ski/) 压到 ≤ 5 MB

### Social preview (重点)
GitHub 显示分享卡片用的，尺寸严格 **1280×640**。简单做法：
1. Mac 上 Chrome 用响应式开发者工具，左半屏 iPhone 14 Pro 视图（390×844 缩放到 ~560×900），右半屏 iPad 视图（1024×768 缩放到 ~720×600）
2. 截图两张，用 Figma / Keynote / 任何工具拼到 1280×640 画布
3. 加点简洁文字：左上角 `Hanzi Cast`，副标题 `汉字笔顺投屏`
4. 导出 PNG，命名 `social.png` 放到这里

## After capturing

```bash
# 把图加上、推 main、上传社交预览
cd /Users/shaojianyi/mydata/ai_learn/hanzi-writer-pad
git add docs/media
git commit -m "docs: add screenshots and demo gif"
git push

# Social preview（必须图片已经在本地）
gh api -X PATCH /repos/isS/hanzi-cast \
  -F "social_preview=@docs/media/social.png"
```

如果不想自己拼图，告诉我 — 我可以从 `display.png` + `controller.png` 用 ImageMagick 在终端拼一张 social.png（效果朴素但合规）。
