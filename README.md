# Hanzi Writer Pad

给一年级孩子查汉字笔顺的小工具。iPad 放桌上常驻显示，家长在手机或电脑上输入字，iPad 实时显示笔顺动画。

## 启动

```bash
cd hanzi-writer-pad
bun install
bun server.ts
```

终端会打印两个二维码：
- 📱 **控制端**：手机或电脑扫码打开，输入汉字
- 🖥️ **显示端**：iPad 扫码打开，全屏显示笔顺

确保所有设备在同一个 Wi-Fi 下。

## 用法

- 控制端输入框打字 → 点"显示" → iPad 立即播放该字笔顺
- 控制端"最近用过"列表点一下 → 重新播放
- iPad 上点屏幕任意位置 → 重播当前字

## 数据

字形数据来自 [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data)，覆盖约 9500 个常用汉字。首次查某字会从 unpkg 拉一次（约 100ms），之后缓存在本地 `cache/` 目录，断网也能用。

## 测试

```bash
bun test
```
