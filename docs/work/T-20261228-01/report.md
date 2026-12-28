# T-20261228-01 实施报告

任务编号: T-20261228-01
报告类型: 实施完成报告 (独立复核 [PASS], 完整隔离全量回归 93/93 通过)
基线提交: d30729d (T-20261226-03/T-04, T-20261227-01 与桌面 12.26 归档改动作为已通过前置改动存在于工作区, 均未提交)
实施者: lead
日期: 2026-12-28

## 1. 用户要求

用户 2026-12-28 指令: 移除"安全区底边"设计. 此前用户已听取说明: 原 0% 指安全区底边 (预留整条底栏高度), 观感偏高; 改为字面贴底后 0% 贴到画面内容底边上方 GAP 6px, 底栏可见时低位字幕可能被底栏覆盖, 这是用户确认的取舍.

用户随后人工检查了改动效果, 反馈: "T-20261228-01 的 '字面贴底' 效果不错非常好". 据此恢复测试, 复核与收口.

## 2. 实现改动

### 2.1 `public/index.html`

- `window.PlayerControls.subtitleGeometry`:
  - 移除底部 `barRect` 读取与 `bottomOverlap` 计算; `B = gap` 恒为 `SUB_POS_GAP` 6px.
  - 保留 `topOverlap`/`topBarRect` 与 `T = topOverlap + gap`; 保留 `N = max(0, contentH - B - T)`, `travel = max(0, N - blockH)`, `bottomPx = B + travel * p / 100`, `maxWidth = contentRect.width * 90%`.
  - 0% = 画面内容矩形 `contentRect` 底边上方 6px; 100% 仍为内容顶部下方 T; 块高于安全区时 travel=0, bottomPx=B.
- `playerGlue.layoutSubOverlay`: 不再读取 `#vCtlBar` 矩形, 传参只含 `contentRect`/`topBarRect`/`blockH`/`p`.
- 未改 T-20261227-01 的菜单/字号/富文本/原生回退/存储/事件生命周期实现.

### 2.2 测试

- `test/playercontrols.mjs`: 纯函数断言更新为 `B===6, T===66, N===648, travel===612, bottomPx===6`; 新增"无 barRect 与有 barRect 输入 B/travel/bottomPx 完全一致"断言 -> 143 断言.
- `test/subtitlepos.mjs`: 纯函数断言底栏重叠被忽略且 `B===6`; 伪全屏浏览器几何新增断言 `p=0` 时浮层块底边距 `contentRect` 底边 6px (实测 `B=6`, `gapAboveBottom=6`); 文件头注释同步 -> 77 断言.

### 2.3 文档

- `docs/current/ARCHITECTURE.md`: T-20261227-01 条目中的 `subtitleGeometry` 口径更新为移除底部安全区, `B=GAP`, 0% 即内容底边上方 6px.
- `docs/current/BACKLOG.md`: 追加 T-20261228-01 收口条目.
- `test/README.md`: `playercontrols.mjs`/`subtitlepos.mjs` 行同步当前口径.

## 3. 验证结果

### 3.1 已完成 [实测]

| 命令 | 结果 | 备注 |
| --- | --- | --- |
| `node test/subtitlepos.mjs` | 77 passed / 0 failed, 60.6s, exit 0 | `evidence/subtitlepos.log`; 新增 `B=6` 与 `gapAboveBottom=6` 断言 |
| `node test/runall.mjs --iso --only=subtitlepos,playercontrols,selftest` | 3/3 通过, 3m44s, exit 0 | 返工后日志 `docs/work/T-20261228-02/evidence/targeted-iso-r2.log` (副本 `docs/work/T-20261228-01/evidence/targeted-iso.log`); subtitlepos 77/0 (1m01s), playercontrols 143/0 (1m17s), selftest 288/0 (1m26s) |
| `node test/playerstage.mjs` | 239 passed / 0 failed, 212.6s, exit 0 | 返工后日志 `docs/work/T-20261228-02/evidence/playerstage-r2.log` (副本 `docs/work/T-20261228-01/evidence/playerstage.log`); 含 T-20261228-02 最终 48 条新增断言 (z-order 与 1920x1080 纯白像素回归); 字幕浮层几何与底栏显隐矩形 0px 断言保持通过 |

用户人工检查: 确认"字面贴底"效果良好 (2026-12-28, 对话反馈).

### 3.2 复核与完整回归 [实测]

- 独立复核 t0128-reviewer `verdict.md`: **[PASS] 接受** (2026-12-28 12:17 +08:00; 无阻塞项; 非阻塞残余见 verdict). 复核期间 lead 完成 T-20261228-02 D1 返工 (只改层叠), 复核者 r2 独立复跑 subtitlepos 77/0 与 playerstage 239/0 均通过并确认 T-20261228-01 几何/存储/菜单未受影响.
- 完整 `node test/runall.mjs --iso` [实测]: exit 0, COUNTS selected=93 passed=93 failed=0 skipped=0, SUMMARY 93/93 通过, 29m53s (2026-12-28 12:50:27 至 13:20:20 +08:00); 日志 `docs/work/T-20261228-02/evidence/iso-full.log` 与副本 `docs/work/T-20261228-01/evidence/iso-full.log`. 其中 subtitlepos 77/0, playercontrols 143/0, playerstage 239/0, selftest 288/0, playmodes 334/0. 运行前模拟器关闭, 运行后已还原两个 shots 目录并清理临时目录.
- 最终静态门禁 [实测]: fwlint 893 文件零全角, bomlint 876 无 BOM, commentlint 0 违规, partlint 3 项 0 违规, runall --only=doc 6/6, git diff --check 0.

## 4. 残余与注意

- 底栏可见时, 位置 0%-5% 附近的低字幕可能被底栏半透明底与控件遮挡; 这是移除底部安全区后用户确认的预期取舍, 不是缺陷.
- 顶栏仍保留 `T` 安全区; 底栏显隐仍不触发字幕重排.
- T-20261228-02 复核 D1 返工只调整层叠 (`.vsub-layer` z-index 1 -> 2, 渐变移到 `#viewer::before/::after` z1, 控件层顺延), 不改字幕几何/菜单/字号/存储; 返工后 `subtitlepos` 77/0 与 `playerstage` 239/0 均通过.
- 独立复核 [PASS] 与完整回归 93/93 已完成, 本报告为最终收口记录.
