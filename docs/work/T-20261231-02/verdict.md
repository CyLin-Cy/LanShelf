# T-20261231-02 验收结论

任务编号: T-20261231-02
验收者: verifier (独立验收)
验收日期: 2026-12-31
基线提交: 0291d59

[PASS] 接受

## 1. 复核结论

上一轮唯一阻断项 B1 已修复; 非阻塞附注 A1 也已按当前双文档架构落实. 本轮复跑的所有检查均通过, 无新增阻断项, 接受本任务.

### 1.1 B1 关闭: report.md 标点与 fwlint

- [实测] `node test/fwlint.mjs` 输出 `[ok] fwlint 1126 文件, 零全角`, exit 0.
- [读码] `docs/work/T-20261231-02/report.md` 第 8, 14, 21, 45, 67 行原 U+3001 顿号已全部换成 ASCII 标点, 小节标题改为 `## 1.` 至 `## 5.` 形式; 第 59 行 fwlint 证据更新为 `1126 文件零全角`.
- [实测] `git diff --check` exit 0.

### 1.2 A1 关闭: 主页 bfcache 恢复刷新

- [读码] `public/index.html` 的 pageshow 监听 (原 L10719 起) 在 `e.persisted` 且 `HOST === 'home'` 时调用 `spSyncKick('bgchip'); spRefreshHomeConfig();` (当前 L10725). `HOST` 由 `resolveHost(SET_DOC)` 得出, 主页文档为 `home`.
- [读码] `spRefreshHomeConfig` (当前 L13332 起): 首行 `if (HOST !== 'home') return;`; 重拉 `/api/config`, 写 `state.cfg` 与搜索计数, 调 `spWarnReconcile(cfg)`, `updateFindBtns()`, 并在 `!state.dir && !state.q` 时 `load('', { fromHistory: true, skipMemo: true })`. 因此主页从 bfcache 后退恢复时会同步修复后的配置并重画虚拟根空态.
- [读码] `spSaveFolders` 与 `spSaveOverrides` 已不再调用 `spRefreshHomeConfig`; 保存成功后只 `await spLoadConfig(); spRenderFolders();`. 这两个保存函数只在 `/settings` 文档 (`HOST === 'settings'`) 执行, 不再调用 home-only 函数.
- [读码] `[#spBack]` 回主页仍走 `location.replace('/')` 整页重载 (HOST === 'settings' 分支), 主页自然重拉配置.
- [读码] 任务包与桌面计划已同步架构事实: brief.md 第 19 行, report.md 第 16 行与第 73 行, 桌面调整计划第 161 行均改为 "两个文档 + pageshow.persisted 调 spRefreshHomeConfig" 的描述.
- [实测] 接线后的 `node test/configwarn.mjs` 113 通过 / 0 失败; `npm run check` quick 10/10 通过 (5.9s).
- [读码] 附注: configwarn 仍没有真实 bfcache 后退的 E2E; pageshow 接线以源码核对与既有测试通过为证. 另外 `spRefreshHomeConfig` 的 `fetch('/api/config')` 没有检查 `r.ok`, 若 bfcache 恢复时内容会话已失效, `json()` 可能得到错误对象并覆盖 `state.cfg`; 该写法与 bootShared 现有取配置方式一致, 属边缘情况, 不阻断接受.

## 2. 本轮实测结果

| 检查 | 实测结果 | 证据 |
| --- | --- | --- |
| `node --check server.js` 与 `node --check src/routes/config.js` | 均 exit 0 | [实测] |
| `node test/fwlint.mjs` | 1126 文件, 零全角, exit 0 | [实测] |
| `node test/partlint.mjs` | 3 项通过 / 0 违规 (771 条目; counts 一致 home 89 / set 364 / both 318) | [实测] |
| `git diff --check` | exit 0 | [实测] |
| `node test/configwarn.mjs` | 113 通过 / 0 失败 (真实 headless Chrome + 孤立临时实例) | [实测] |
| `node test/q06routes.mjs` | 1077 通过 / 0 失败 | [实测] |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 | [实测] |
| `node test/trayhealthcheck.mjs` | 190 通过 / 0 失败 (含真托盘段) | [实测] |
| `npm run check` (quick) | 10/10 通过, 5.9s | [实测] |

未重跑 20 分钟 UI 组, 未重跑 setcheck / selftest 全套; lead 报告称 UI 组 29 通过 / 1 跳过 / 0 失败, 其结果不在本次独立复跑范围内.

## 3. 已独立确认的产品契约

- [读码 + 实测] `/api/config`: `warnings` 已移除; `foldersBroken` 对所有内容访问者恒为公开布尔; `configBroken` / `dataDir` / `appDirWritable` 仅 `adm.ok && adm.viaLocal` 返回. 依据: `src/routes/config.js` 的 `admOk` / `localAdmin` / 条件展开; q06routes 与 configwarn 的真实 HTTP 响应.
- [读码 + 实测] 告警条: `.warnbar` + `role="note"` 无 `aria-live` / `role="status"`; 左 "不再提示" ghost, 右 "暂不提示" 默认; 暂不提示纯内存 `SP.warnOnce` Set, 进入分区 (spShowSec) 清除; 不再提示写 `localStorage['fb-sp-warn-dismiss-v1']` 且只接受两个合法 id; 关闭后标题 `.sec-warn` 与导航 `.nav-warn` 保留; 复发重置只在 `configBroken.folders/users` 均为布尔时清理已恢复项; `spLoadConfig` 的 `fresh` 守卫确保回退失败或过滤版响应不误清 localStorage.
- [读码 + 实测] 远程管理员与普通用户无告警条与告警色; 主页损坏空态区分本机管理员 (修复文案 + "去设置页修复") 与非本机 ("暂无可用文件夹" + 通用说明, 无按钮); 本机健康空态保留 "尚未添加任何文件夹" 与 "添加文件夹".
- [读码 + 实测] 程序信息两行: 数据目录用 `span.sp-path` 等宽显示, 缺字段显示 "暂无数据"; 程序目录可写 / 不可写标黄并附 "配置已放在数据目录" / 缺字段显示 "暂无数据"; 不出现横幅. configwarn 验证真实可写实例; 不可写分支由源码与 CSS 静态断言覆盖.
- [读码 + 实测] `tray.ps1` 的 `Get-ConfigSummary` 从 `$res.data.configBroken.folders/users` 派生两条提示, 缺失或 null 不派生; 程序目录不可写提示附响应 `dataDir`; 全文无 `warnings` 字面; trayhealthcheck 190/0.
- [读码 + 实测] 全局 `.warn` 基础规则保留; 仅删除 `.cfgwarn` 与 `#cfgWarn`; `showConfigWarning` 与两条 sharp 长文案已从产品移除; 历史资料未改.
- [实测] `public/parts.json` 已移除 `showConfigWarning`, counts 为 771 条目 / home 89 / set 364 / both 318; `PROJECT-MAP.md` 无 `showConfigWarning`; docs/current 的 ARCHITECTURE 与 CONFLICTS 已更新为当前口径.

## 4. 验收标准 1-9 对照

| 标准 | 结论 | 依据 |
| --- | --- | --- |
| 1 | 通过 | [实测] 产品源码无 cfgWarn / showConfigWarning / .cfgwarn / warnings; 两句 sharp 长文案只在测试中作反向断言; /api/config 无 warnings 键. |
| 2 | 通过 | [实测] configwarn 覆盖 folders 损坏主页空态 / 修复按钮 / 设置页告警条 / 色 / 关闭与暂不 / 修复后消失与关闭记录清除; [读码] pageshow.persisted 补 bfcache 后退刷新. |
| 3 | 通过 | [实测] configwarn 覆盖 users 损坏告警条 / 空态文案 / 新增账号修复 / 记录清除; 远程未认证 503 与修复后 401 不泄露. |
| 4 | 通过 | [实测] q06routes 字段分级; configwarn 真实远程普通账号 HTTP 与页面模拟远程管理员 / 普通用户; 主页通用损坏空态. |
| 5 | 通过 | [实测] configwarn 可写实例两行 / 等宽路径 / 无 undefined; [读码] 不可写结构, 标黄 CSS 与无横幅; 无 #cfgWarn 节点或占位. |
| 6 | 通过 | [实测] trayhealthcheck 190/0; [读码] Get-ConfigSummary 派生与 dataDir 附带逻辑, warnings 零字面. |
| 7 | 通过 | [实测] configwarn 113/0, q06routes 1077/0, admcheck 67/0, trayhealthcheck 190/0, partlint 3/0, fwlint 1126 文件零全角, commentlint 0 违规, quick 10/10; UI 组按 lead 报告 29 通过 / 1 跳过 / 0 失败 (本轮未重跑). |
| 8 | 通过 | [实测] parts.json / PROJECT-MAP.md 刷新且无 showConfigWarning; docs/current ARCHITECTURE 与 CONFLICTS 更新. |
| 9 | 通过 | [实测] git status 仅本任务允许的 15 个跟踪文件修改与 2 个未跟踪交付 (docs/work/T-20261231-02/, test/configwarn.mjs); 历史截图目录无变更; 未 commit / push; 报告与结论已落任务包. |

## 5. 工作区范围

- [实测] `git status --short`: 15 个已修改跟踪文件为 PROJECT-MAP.md, docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, public/app.css, public/index.html, public/parts.json, server.js, src/routes/config.js, test/admcheck.mjs, test/q06routes.mjs, test/runall.mjs, test/selftest.js, test/setcheck.mjs, test/trayhealthcheck.mjs, tray.ps1; 未跟踪为 docs/work/T-20261231-02/ 与 test/configwarn.mjs. 均在 brief.md 允许范围内.
- [实测] docs/work/T-20261224-01 与 docs/work/T-20261224-02 的 git status 为空, 历史截图等测试产物未进入本次 diff.
- [实测] 未发现未预期的跟踪文件改动; 无 git commit / push.
- 本次验收者只写了 docs/work/T-20261231-02/verdict.md, 未修改其他文件.

## 6. 遗留与附注 (不阻断接受)

- N1. configwarn 未建立真实远程管理员会话做 HTTP E2E: 远程管理员响应由 q06routes 路由单测覆盖, 页面告警色为页面内模拟; 真实远程普通账号 HTTP 已覆盖. 建议后续补一条真实远程管理员会话用例.
- N2. `appDirWritable=false` 分支只由源码结构 / CSS / 静态字符串断言覆盖, 未用真实只读程序目录实例跑 UI; 与 report.md 自述一致.
- N3. `SP.browse` 目录树子层在 `spRenderFolders` 早退时不渲染内联告警条, 仅由顶部 `spWarnSync` 保留标题 / 导航告警色; 回到清单层或重新进入分区后显示. 请确认符合产品预期.
- N4. configwarn 无真实 bfcache 后退 E2E; pageshow.persisted 接线以源码核对和既有测试通过为证. 若后续扩展该用例, 可覆盖 "主页损坏空态 -> 进入 /settings 修复 -> 浏览器后退 (bfcache) -> 主页显示新文件夹且损坏空态消失" 的路径.
- N5. 本 verdict.md 使用 ASCII 标点, 已纳入 fwlint 1126 文件零全角的结果.
