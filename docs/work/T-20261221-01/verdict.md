# T-20261221-01 验收结论

结论: [PASS] 接受

任务编号: T-20261221-01
对应计划: docs/archive/LanShelf-日志文本区增量追加方案B-2026-12-21.md (桌面 12.21 原文归档)
验收时间: 2026-12-22 +08:00

## 复核依据

- 计划目标逐条对照:
  - 运行日志/管理审计流式更新改为增量追加文本节点; 正常追加路径不再执行 `pre.textContent = st.text`. [读码 + 实测]
  - 选区保护: 有选区或拖选时不自动滚动; 前缀裁剪与选区相交时 `holdTrim` 推迟; 2000000 硬上限时 `holdPaused` 不推进 `off`; 清除选区后 `spStreamSelSync` 延迟裁剪/应用 `pendingText` 并经 `spStreamWake` 恢复拉取; 保留尾部选区允许裁剪. [读码 + test/logselectcheck.mjs 39/0]
  - 轮转: 有选区时 `pendingText` 延迟整体替换; 无选区立即替换. [test/logselectcheck.mjs]
  - 管理页 `spRenderAdmin` 在完整外壳下只替换 chan/sess/perms 三个面板正文, 审计 pre 保留; 审计权限切换或外壳缺失才重建. [读码 + test/sbrepaint.mjs 6/0 + test/admui.mjs 188/0 + test/numcheck.mjs 75/0]
  - 显式重建 (全屏/切来源/重新载入/清空) 保持清选区并整段回填. [test/sbdeskfull.mjs 完成无失败 + test/sbrepaint.mjs 日志对照]
- 回归证据:
  - 完整门禁 `gate-full-2026-12-21c.log` [实测] exit 0, 2026-12-22 02:42:48 开始, 21m05s, node 26.15.0: quick-static 9/9, doc 6/6, package-smoke ok (48/0), iso-full selected=95 passed=94 failed=0 skipped=1 (唯一 skip p1check 按设计缺 LS_PASS), gate done failed=0; fwlint 726 文件零全角, commentlint 0. [实测]
  - 移动端: emulator-5554, Via/WebView 124, 真实触摸长按选中审计与日志文本, 追加后选区保留且 Via 原生 [复制] 粘贴读回选中原文. [实测, 见 report.md 第 6 节]
- 文档同步: `docs/current/ARCHITECTURE.md` 文本区条目更新; `docs/current/CONFLICTS.md` 新增 C-38 且为 fixed; `test/README.md` 与 `test/runall.mjs` 登记 `logselectcheck` 与 `sbrepaint` 新契约; `public/parts.json` 与 `PROJECT-MAP.md` 重新生成. [实测 lint 与 doc 套件]

## 发现的问题与处置

1. 首轮门禁 `gate-full-2026-12-21.log`: `numcheck` 4 条失败. 根因是初版 `spRenderAdmin` 用 `__adminHtml` 记忆跳过内容未变的面板重建, 导致管理员数值框非法输入时 toast 提示已恢复原值但输入框未回填. 修正为始终重建 chan/sess/perms 正文 (不触碰审计面板), `numcheck` 75/0, 最终门禁通过. 已解决.
2. 第二轮门禁 `gate-full-2026-12-21b.log`: `fwlint` 报报告 2 处全角顿号 (在门禁运行期间写入), `q09modules` 启动真实 server 瞬时失败. 报告标点改为 ASCII; `q09modules` 单独复跑 49/0, 最终门禁 49/0. 已解决.

## 非阻塞附注与残留边界

- 移动端仅 Via/Android WebView 124 实测; Chrome for Android 与物理真机未测.
- 移动端未重复 900000 字符裁剪与 2000000 字符硬上限场景; 该逻辑由 headless Chrome 的 `logselectcheck` 覆盖.
- 移动端自绘滚动条触摸拖动未在这轮单独复测 (既有 `sbprobe` 系列与本次改动未触及自绘滚动条结构).
- 未提交或推送涉及 GitHub Actions 的远端结果在提交前未查询; 以实际推送结果为准.

## 要求修订

无阻塞修订.

复核人: admin-gate / lead
