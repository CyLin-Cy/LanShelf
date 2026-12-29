# T-20261229-09 任务包: 图片灯箱异步回调

任务编号: T-20261229-09

任务名称: 防止图片灯箱旧加载回调写入新舞台

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-10: 切图后旧图片/旧预览的 onload/onerror 不得操作当前舞台.
2. 增加延迟加载和延迟失败的浏览器回归.

## 背景摘要

图片分支的 `img.onload`, `img.onerror`, `addPrev` 的 `p.onload` 没有 `isCurrent()` 或 `vStage.contains` 守卫. 快速切图时旧回调可能隐藏当前转圈, 追加旧占位图, 或用旧错误页覆盖当前图片/视频舞台.

详细证据见桌面审查报告 F-10.

## 覆盖问题

- F-10 [P2]: 图片灯箱旧加载回调可在切图后写入新舞台.

## 允许修改的文件

- `public/index.html`
- `public/parts.json`
- `test/selftest.js`, `test/imgplaceholder.mjs`, `test/playmodes.mjs`
- `test/runall.mjs`
- `docs/work/T-20261229-09/**`

## 只读范围

- `server.js`, `src/`, `public/app.css`, `tray*.ps1`.
- `docs/current/` 作为契约参考.

## 明确排除

- 不改视频播放器逻辑, 除非图片分支需要共用守卫.
- 不改设置页 dirty/弹层 (T-20261229-07).
- 不改任务身份 (T-20261229-05).

## 已知候选事实

- 图片分支 `img.onload` 无条件 `done()` 并可能 `appendChild(p)` [读码].
- `img.onerror` 可执行 `vStage.innerHTML = ...` [读码].
- `addPrev` 的 `p.onload` 也会操作 `vStage` [读码].
- 视频分支已有 `isCurrent()` 守卫, 图片分支没有同等守卫 [读码].

## 验收标准

1. 切到新图片后, 旧图片 onload 不再改当前舞台.
2. 旧图片 onerror 不再覆盖当前图片或视频.
3. 旧预览 p.onload 不再追加旧占位图.
4. 正常单图加载, 原图失败显示, 1600 预览升级不回归.

## 检查命令

- `node test/selftest.js`
- `node test/imgplaceholder.mjs`
- `node test/playmodes.mjs`
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录守卫位置和 token/代次方案.
- 提供延迟旧 onload/onerror 的浏览器回归结果.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-03.
- 与 T-20261229-05, T-20261229-07 共享 `public/index.html`, 必须串行.
