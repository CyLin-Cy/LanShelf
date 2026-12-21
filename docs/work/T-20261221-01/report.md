# T-20261221-01 报告 (运行日志与管理审计文本区方案 B)

任务编号: T-20261221-01
日期: 2026-12-21 / 2026-12-22
基线提交: `d6a8d75`
对应计划: `C:\Users\CyLin\Desktop\12.21\LanShelf-日志文本区增量追加方案B-2026-12-21.md`

## 1. 实施结论

按方案 B 完成前端改造, 服务端 `/api/log` 与 `/api/admin/audit` 协议未改.

- 流式文本区改为增量追加文本节点, 不再每轮执行 `pre.textContent = st.text`.
- 选区存在时保护选区: 跳过自动滚动, 前缀裁剪与选区相交时推迟 (`holdTrim`), 缓冲达到 2000000 字符硬上限时本次响应不落地并暂停拉取 (`holdPaused`, `off` 不推进); 选区清除后由 `selectionchange` 等触发延迟裁剪/轮转应用并恢复拉取.
- 轮转 (`rotated`) 有选区时延迟到选区清除后整体替换; 无选区时立即替换.
- 管理页 `spRenderAdmin` 在完整外壳下只替换 chan/sess/perms 三个面板的正文, `#spAuditBox` 与 `#spAuditText` 节点保持; 外壳缺失或审计权限状态切换时才整壳重建并调用 `spRenderAudit`.
- 显式重建入口 (`spRenderLog` / `spRenderAudit`, 全屏, 切来源, 重新载入, 清空) 仍清选区并整段回填, 原契约不变.

## 2. 修改文件

产品:

- `public/index.html`
  - `SP.log` / `SP.audit` 新增运行时字段 `domReady` / `domLen` / `holdTrim` / `holdPaused` / `selecting` / `pendingText` / `pendingView`.
  - 新增常量 `SP_STREAM_TRIM_AT=900000`, `SP_STREAM_KEEP=600000`, `SP_STREAM_SEL_HOLD_MAX=2000000`, `SP_STREAM_END_PX=4`.
  - 新增流式助手: `spStreamPrepareRender`, `spStreamBind`, `spStreamFullRender`, `spStreamAppend`, `spStreamSetNotice`, `spStreamDomOk`, `spStreamRangeHits`, `spStreamSelectionIn`, `spStreamHasInteraction`, `spStreamPointOffset`, `spStreamTrimConflict`, `spStreamTrim`, `spStreamSelSync`, `spStreamDragEnd`, `spStreamWake`; document/window 上的 `selectionchange` / `pointerup` / `pointercancel` / `blur` 监听.
  - `spStreamPull` 成功路径改为增量追加/前缀裁剪/轮转延迟; 失败路径改用 `spStreamSetNotice`.
  - `spRenderLog` / `spRenderAudit` 回填改走 `spStreamPrepareRender` + `spStreamFullRender` / `spStreamSetNotice`.
  - 新增 `spAdminPanelBd`, `spAdminShellOk`, `spAdminSetPanelHtml`; `spRenderAdmin` 增加局部更新分支.
- `public/parts.json` 重新生成: 684 个顶层函数 (home 72 / set 351 / both 261), 8 轮闭包.
- `PROJECT-MAP.md` 重新生成 (生成的函数索引; 其中 server.js 行数/函数数变化为既有生成器对当前 server.js 的重新统计, 与本任务无关).

测试:

- `test/logselectcheck.mjs` 新增 (39 条断言): 真实日志/审计增量追加保节点与选区, 真实鼠标拖选后追加并 `execCommand('copy')` + `navigator.clipboard.readText()` 读回原文; 跟随开启时选区存在不自动滚动; 900000 裁剪前选区保护, 2000000 硬上限暂停且 `off` 不推进, 清除后延迟裁剪到 600000 并恢复拉取; 保留尾部选区裁剪后仍有效; 轮转有/无选区两条路径; 审计 `spRenderAdmin` 局部更新保持 pre 节点与选区.
- `test/sbrepaint.mjs` 重写为新契约: 审计四组合带选区 + 一无选区组合, 注入并还原合成会话证明会话面板确实更新, 断言 `#spAuditText` 节点未被替换且滚动/选区保持; 另留运行日志 `spRenderLog` 显式重建对照 (节点重建, 位置保持).
- `test/runall.mjs`: 新增 `logselectcheck` 条目并加入 `settings` 分组; 更新 `sbrepaint` 说明.
- `test/README.md`: 同步 `logselectcheck` 与 `sbrepaint` 说明.

文档:

- `docs/current/ARCHITECTURE.md`: 更新运行日志与管理审计文本区条目, 写明方案 B 机制与回归套件.
- `docs/current/CONFLICTS.md`: 新增 C-38 (流式文本区整段重写与管理页整块重建导致选区失效) 及处置/验证记录.
- `docs/work/T-20261221-01/*`: 任务包, 报告, 状态, 验收结论 (`verdict.md`, [PASS]), 三条门禁日志 (含首轮/第二轮失败记录与最终通过日志).
- `docs/archive/LanShelf-日志文本区增量追加方案B-2026-12-21.md`: 桌面 12.21 原计划文档归档 (historical 标记, ASCII 标点, LF, 正文未改); `docs/archive/README.md` 索引同步; 桌面副本已删除, 桌面 `12.21` 目录保留.

## 3. 关键取舍与实现细节

1. 文本节点粒度: 每个增量块追加一个文本节点. 选区在已有节点内不受末尾 append 影响; 前缀裁剪优先整节点删除, 仅当 drop 落在首个剩余节点中间时执行 `deleteData(0, left)`.
2. DOM/缓冲一致性标记: 在 pre 上记录 `__spStreamSt` / `__spStreamLen` / `__spStreamFirst` / `__spStreamLast`, 并在 `st` 上记录 `domLen`. 外部直接改 `st.text` 或 `pre.textContent` (旧测试/调试路径) 会让标记失配, 下一次拉取回退全量重建, 保证两者仍一致.
3. 选区判定: `spStreamSelectionIn` 要求非折叠且 Range 与 pre 相交; `spStreamHasInteraction` 额外覆盖 pointerdown 到 pointerup 之间的 `selecting` 窗口, 防止拖选途中追加或滚动.
4. 裁剪冲突: 以选区 `startContainer` 相对 pre 文本开头的偏移判断, 起点在 `drop` 之后 (选中保留尾部) 允许裁剪; 起点不在 pre 文本节点或位于删除区则推迟.
5. 硬上限: 追加前预判 `combined.length > 2000000` 且当前裁剪会与选区冲突时不落地该块, `off` 不推进, `holdPaused=true`; 后续非 reset 拉取直接返回. 清除选区后 `spStreamSelSync` 先裁剪到 600000 再 `spStreamWake` 用原 `off` 继续拉取.
6. 轮转: `d.rotated` 且存在交互选区时把新文本放入 `pendingText`, 记录 `pendingView` (top/atEnd), 不触碰旧 DOM; 挂起期间后续增量并入 `pendingText` (再次 rotated 则替换). 选区清除后整体替换, 按 `pendingView` 恢复底部或滚动位置.
7. 管理页局部更新: `spAdminShellOk` 检查四个 `.acc` 与 `#spAuditBox` 存在; 完整时对 chan/sess/perms 取 `.acc > .bd` 整体替换正文 (不做 HTML 记忆跳过), 审计面板仅在缺失, 权限从有到无或从无到有时调用 `spRenderAudit`. 保留旧有"非法输入提交时重画回填保存值"的行为.
8. 面板正文缓存取舍 (首轮门禁失败后修正): 初版曾用 `bd.__adminHtml` 跳过内容未变的面板重建; 全量门禁中 `numcheck` 暴露 `spAdmIdle` / `spAdmMax` 非法输入后 toast 已提示回填但输入框仍显示非法值. 原因是该路径依赖 `spRenderAdmin()` 重画回填. 修正为始终重建 chan/sess/perms 正文 (仍不触碰审计面板), `numcheck` 恢复 75/0.

## 4. 验证记录 [实测]

首轮全量门禁 (2026-12-21 18:50:51 开始, `gate-full-2026-12-21.log`, exit 1):

- quick-static / doc / package-smoke 通过; iso-full `selected=95 passed=93 failed=1 skipped=1`, 唯一失败 `numcheck` (4 条管理员数值框非法回填断言).
- 根因即第 3 节第 8 条; 修正后 `node test/numcheck.mjs` 75/0.

修正后定向回归 (均 exit 0):

| 命令 | 结果 |
| --- | --- |
| `node test/numcheck.mjs` | 75/0 |
| `node test/runall.mjs --iso --only=logselectcheck,logpoll,logboundcheck,sbrepaint,sbdeskfull,setcheck,q10ui,q08auditui` | 8/8 套件通过; logselectcheck 39/0, logboundcheck 19/0, sbrepaint 6/0, setcheck 666/0, q10ui 61/0, q08auditui 29/0 |
| `node test/runall.mjs --iso --only=e2e,sbrealtime,q07behavior,q07syncfail,logpoll,sbrepaint` | 6/6 套件通过; e2e 33/0, sbrealtime 17/0, q07behavior 128/0, q07syncfail 36/0, sbrepaint 6/0 |
| `node test/runall.mjs --iso --only=sbrepaint,logselectcheck,admui` | 3/3 套件通过; admui 188/0 |
| `node test/fwlint.mjs` | 725 文件零全角 |
| `node test/commentlint.mjs` | 违规 0 |
| `node test/partlint.mjs` | 3 项通过, 684 个顶层函数全部标记合法 |
| `node test/runall.mjs --only=doc,bomlint` | 7/7 |

完整门禁过程:

- 第二轮 (`gate-full-2026-12-21b.log`, 2026-12-22 02:14 前后开始) exit 1: `fwlint` 报 `docs/work/T-20261221-01/report.md` 2 处全角顿号 (报告在门禁运行期间被写入), `q09modules` 启动随机端口真实 server 瞬时失败. 报告标点已改为 ASCII; `q09modules` 单独复跑 49/0, 属端口/时序瞬时失败.
- 第三轮 (`gate-full-2026-12-21c.log`) [实测] exit 0: 2026-12-22 02:42:48 开始, 总耗时 21m05s, node 26.15.0; quick-static 9/9, doc 6/6, package-smoke ok (packagesmoke 48/0), iso-full 1265.9s `selected=95 passed=94 failed=0 skipped=1` (唯一 skip 为 `p1check`, 按设计缺 `LS_PASS` 需真实设备账号), `gate done failed=0`. 其中 `logselectcheck` 39/0, `logboundcheck` 19/0, `sbrepaint` 6/0, `setcheck` 666/0, `numcheck` 75/0, `q09modules` 49/0, `q10ui` 61/0, `q08auditui` 29/0, `admui` 188/0; fwlint 726 文件零全角, commentlint 0.

## 5. 未解决事项与边界

- 桌面 headless Chrome 与移动端 Via/Android WebView 124 均已验证触摸长按选择; 其余移动浏览器 (Chrome for Android 等) 未逐一实测.
- 审计健康告警条恢复/失败路径继续由 `test/q08auditui.mjs` 覆盖; 本轮未改其逻辑.
- 未提交 Git (未经用户明确要求).
- 测试残留临时目录 (首轮与第二轮门禁各保留一处 `%TEMP%\lanshelf-iso-*`) 已核对无对应 node 进程后删除.
- 收尾: 计划文档已归档入 `docs/archive/`, 桌面副本已删除; 任务包已补 `verdict.md` ([PASS]) 并留档.

## 6. 移动端触控实测 (Via / Android WebView 124, 2026-12-22 03:22-03:26 +08:00) [实测]

环境: emulator-5554 (Android 15, 屏幕 1264x2780, DPR 3.5, CSS 视口 362x627); 前台 Via (`mark.via`), WebView Chrome/124.0.6367.219; 页面 `http://192.168.0.150:8787/settings`, 远程管理员已登录 (viaLocal=false, SP.admin=true); 服务端口 8787 (PID 1048, 03:15:00 启动). 连接方式: `adb forward tcp:9222 localabstract:webview_devtools_remote_2079` 后用 CDP 读状态与切换分区; 触摸选择全部用 `adb shell input swipe X Y X Y 900` 注入真实系统触摸, 复制用 Via 原生选择菜单的 [复制], 粘贴用 `input keyevent 279` 到临时 textarea 后读回验证. 物理坐标 = 252 + CSS 坐标 * 3.4917.

### 6.1 管理审计

- 长按前: `SP.sec=admin`, `#spAuditText` rect (27,252,308,326), 文本 3868 字符, follow=true, scrollTop 1766.
- 真实长按物理坐标 (419,2019): `window.getSelection()` 得到 `"2026-12-22 03:19:48"`, rangeCount=1, 非折叠, 锚点在 pre 内; 系统截图可见蓝色选区手柄与 Via 原生菜单 (复制 / 分享 / 全选 / 搜索 / 查找 / 朗读).
- 触发新审计: 从主机 POST `/api/admin/challenge` 2 次 (均 200), 等待 2.6s.
- 追加后: 审计文本 3868 -> 3948 (+80 字符, 新增 2 条 `管理员登录挑战`), `SP.audit.off` 8291 -> 8555, `#spAuditText` 节点与首文本节点未变, 选区仍为 `"2026-12-22 03:19:48"` (rangeCount=1, inPre=true), follow=true 但 scrollTop 保持 1766, 缓冲与 DOM 完全相等, 末文本节点已更换 (新增文本节点).
- 原生 [复制] 后系统清空选区; 粘贴读回剪贴板内容为 `"2026-12-22 03:19:48"`, 与长按选中并经历追加后的文本一致.

### 6.2 运行日志

- 切到 log 分区后: `#spLogText` rect (14,273,334,326), 文本 19974 字符, scrollTop 11788, follow=true.
- 真实长按物理坐标 (478,2034): 选中 `"2026-12-22 03:24:01"`, rangeCount=1, inPre=true; 系统截图可见选区手柄与原生菜单.
- 触发新日志: 从主机 GET `/api/stats` 3 次 (均 200), 等待 2.6s.
- 追加后: 日志文本 20236 -> 20440 (+204 字符), `SP.log.off` 20930 -> 21134, 文本节点数 3 -> 4, pre 节点与首文本节点未变, 选区仍为 `"2026-12-22 03:24:01"`, scrollTop 保持 11788 (可滚动最大值由 11944 增至 12047, follow=true 未自动滚动), 缓冲与 DOM 完全相等.
- 原生 [复制] + 粘贴读回剪贴板内容为 `"2026-12-22 03:24:01"`.

### 6.3 结论与收尾

- 移动端真实触摸长按选择在 Via/WebView 124 上成立; 运行日志与管理审计的增量追加均不丢失选区, 原生复制得到的正是追加前选中的文本.
- 未在移动端重复 900000 裁剪与 2000000 硬上限场景 (裁剪/硬上限/轮转延迟逻辑已在 headless Chrome 专项覆盖, 与指针类型无关); Chrome for Android 与物理真机未测.
- 测试产生的副作用: 真实实例日志新增 3 条 `/api/stats` 请求行, 审计新增 2 条管理员登录挑战记录 (均为测试流量); 已移除临时 textarea, 清空选区, 把 Via 切回原 `admin` 分区, 移除 `adb forward tcp:9222` 并删除设备 `/sdcard/ls-mobile-*.png`; 未改动任何配置与设备设置, 未触碰物理真机.

## 7. 收尾与入库 (2026-12-22 03:50 +08:00)

- 任务实现, 测试, 文档, 归档与验收记录提交为 `449c36a4fdf3ad4de02ca19e037c619a39523e0a` (`feat(T-20261221-01): 运行日志与管理审计文本区改为增量追加并保护选区`), 推送 `origin/main` 成功 (`d6a8d75..449c36a`).
- 归档: 桌面计划原文已迁入 `docs/archive/LanShelf-日志文本区增量追加方案B-2026-12-21.md` (historical 标记, ASCII 标点, LF, 正文未改), 桌面副本已删除, `docs/archive/README.md` 已登记; 桌面 `12.21` 目录保留.
- 验收: `verdict.md` 结论 `[PASS]` 接受.
