# T-20261228-01 任务包

任务编号: T-20261228-01
任务名称: 移除字幕底部安全区设计 (字面贴底 0%)
基线提交: d30729d (T-20261226-03/T-04, T-20261227-01 与桌面 12.26 归档改动在工作区, 均未提交)
负责人: lead
独立复核者: t0128-reviewer (只读, 只写 verdict.md)

## 目标

按用户 2026-12-28 指令 "移除'安全区底边'设计":

1. 字幕几何不再为底部控制条预留 `B` (原 `B = bottomOverlap + GAP`). 新 `B = GAP = 6px` 恒定, 与底栏是否存在/重叠无关.
2. 字幕位置 0% = 画面内容矩形 `contentRect` 底边上方 6px (字面贴底); 100% 仍为内容顶部下方 `T` (顶栏重叠 + GAP, 未重叠为 0), 沿用 `travel=max(0,N-blockH)`, `bottomPx=B+travel*p/100`.
3. `layoutSubOverlay` 不再读取 `#vCtlBar` 矩形; `subtitleGeometry` 参数不再含 `barRect`.
4. 已知取舍 (用户确认): 底栏可见时低位字幕可能被底栏覆盖; 底栏显隐仍不移动字幕; 不做控件联动/跳动.
5. 更新测试断言 (playercontrols 纯函数, subtitlepos 纯函数与浏览器几何), 当前契约 (ARCHITECTURE.md, BACKLOG.md, test/README.md); 不改服务端/其他功能; 不 commit/push.

## 允许修改的文件

- `public/index.html`
- `test/playercontrols.mjs`, `test/subtitlepos.mjs`
- `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261228-01/**`

## 明确排除

- 不改 T-20261227-01 的菜单/字号/富文本/原生回退/存储等已通过内容.
- 不改 `public/app.css`, `public/parts.json` (无新增/删除顶层函数; 仅修改已有纯函数体与 IIFE 内 layout).
- 不改服务端, 其他测试, 配置, 不提交.

## 验收标准

- `subtitleGeometry`: 有/无底栏重叠时 B 均为 6; 0% bottomPx=6; 100% 顶边贴 T; 块高于安全区时 travel=0, bottomPx=B.
- `subtitlepos` 伪全屏几何: p=0 时浮层块底边距 contentRect 底边 6px (容差 1px), 与底栏可见无关; 全量回归通过.
- `playercontrols` 纯函数断言更新并通过.
- 静态门禁全绿; 独立复核 [PASS].

## 检查命令

- `node test/subtitlepos.mjs`
- `node test/playercontrols.mjs`
- `node test/playerstage.mjs`
- `node test/selftest.js`
- `node test/runall.mjs --iso --only=subtitlepos,playercontrols,playerstage,selftest`
- `node test/fwlint.mjs` / `bomlint.mjs` / `commentlint.mjs` / `partlint.mjs` / `node test/runall.mjs --only=doc` / `git diff --check`

## 证据要求

- evidence 日志与本包 report.md 实测记录; verdict.md 由独立复核者只读复核后写入.
