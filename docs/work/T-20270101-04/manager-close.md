# T-20270101-04 结案记录

结论: `[PASS] 接受`. 桌面 `C:\Users\CyLin\Desktop\1.1` 两份定案计划已完成实施, 测试与独立验收.

负责人: lead
日期: 2027-01-01
基线提交: 16f7321

## 1. 计划与结果

| 计划 | 实施任务 | 独立验收 | 核心结果 |
| --- | --- | --- | --- |
| 告警条两个操作按钮配色调整 | T-20270101-02 | `[PASS]` | 两主题按钮文字为 `--fg`; `--warn-line` 已定义; 暂不提示边框与 hover 配色符合定案; 不再提示保持透明底文字按钮; 两按钮无 `title`; 尺寸, 顺序, 文案与关闭语义不变 |
| 左侧设置分区导航增加告警符号 | T-20270101-03 | `[PASS]` | 仅 folders/users 图标右上角显示纯 U+26A0; 由既有 `.nav-warn` 派生; 关闭告警条不消失, 修复后消失; 当前告警瓦片保持浅底; 读屏名称含 `配置异常`; 桌面与窄导航几何符合定案 |

## 2. 实施与验收证据

- 实施者: implementer, 只改任务允许的文件; 独立验收者: verifier, 未参与实施, 仅写 verdict.
- 专用真实 Chrome 套件: `test/warnbtnstyle.mjs` 164/0; `test/warnnav.mjs` 309/0.
- 既有告警套件: `test/configwarn.mjs` 121/0; `test/configwarnplus.mjs` 83/0.
- 文档与静态检查: `npm run check:doc` 6/6; `git diff --check` exit 0.
- 隔离设置组: `runall --iso --only=settings` 14/14, 8m30s.
- 隔离 UI 组: `runall --iso --only=ui` 33 选中, 31 通过, 1 失败, 1 跳过, 21m21s; 失败仅为外部 `bomlint`, 跳过为 `p1check` 缺 `LS_PASS`.
- lead 最终整合复核: `runall --iso --only=configwarn,configwarnplus,warnbtnstyle,warnnav` 4/4 通过 (51.9s); `npm run check:doc` 6/6; `git diff --check` exit 0.
- 独立验收完整记录: `verdict.md`; 实施记录: `T-20270101-02/report.md` 与 `T-20270101-03/report.md`.

## 3. 管理决策

2027-01-01 07:04 批准将窄导航角标规格同时绑定到既有窄导航媒体条件:
`(max-width:800px), (pointer:coarse) and (max-width:929px), (hover:none) and (max-width:720px)`.
该面板使用 20px 瓦片, 若在 561-800px 仍沿用桌面角标规格会落到标题列, 违反"角标在图标右上角"的核心定案.
定案要求的独立 `<=560px` 规则保留; 新增 700px 桌面窗口与 900px 触控模拟回归, 均通过.
详见 `docs/work/T-20270101-03/brief.md` 管理者决策段.

## 4. 外部已知项与残余风险

- `npm run check` 退出 1, 唯一失败为 `bomlint` 扫到 gitignored 且未跟踪的旧构建产物
  `dist/LanShelf-1.12.0/tray.ps1` 与 `tray-supervisor.ps1` 带 BOM. 两文件 mtime 早于本任务, 本次未改动.
  除此以外, `npm run check` 其余 9 支通过. 该问题不归本次两份计划.
- 原生 `title` 提示不出现以 DOM 属性缺失与文案移除为证据; headless 无法验证 OS 级 tooltip.
- 320px 沿用既有省略号; 角标绝对定位不额外占用标题列宽.
- U+26A0 外观依赖系统字体回退; 已测文本, 计算色, 字号与无障碍名称, 未做像素级比对.
- 未在真机或 Android 模拟器 Via 中人工查看; 触控与粗指针由 headless Chrome 媒体模拟覆盖.

## 5. 工作区与提交状态

- 产品改动: `public/app.css`, `public/index.html`.
- 测试改动: `test/warnbtnstyle.mjs`, `test/warnnav.mjs`, `test/configwarn.mjs`, `test/configwarnplus.mjs`, `test/runall.mjs`, `test/README.md`.
- 契约改动: `docs/current/ARCHITECTURE.md`.
- 任务包: `docs/work/T-20270101-02/`, `docs/work/T-20270101-03/`, `docs/work/T-20270101-04/`.
- 桌面两份计划, 样板与截图保持只读原件, 未改.
- 测试重写的已跟踪截图已全部显式恢复到基线; 最终工作区只含本任务文件.
- 用户 2027-01-01 18:48 明确同意提交并推送后, 已执行提交 `fe8e29e` 与 `git push origin main`; 远端 `main` 与本地一致, 工作区干净. 详见第 6 节.

## 6. 提交与推送记录

- 提交: `fe8e29e2e32ca67683b1fc697dac8ec4b53b5442` (`fe8e29e`)
- 提交信息: `feat(config): refine warnbar buttons and add nav warning badges (T-20270101-02, T-20270101-03)`
- 提交范围: 19 个文件, 2306 插入 / 32 删除; 仅两份计划的产品改动, 测试, 契约, 报告与任务包.
- 推送: `git push origin main` 退出 0; `git ls-remote origin refs/heads/main` 返回 `fe8e29e2e32ca67683b1fc697dac8ec4b53b5442`, 本地 `main` 与 `origin/main` 为 0 ahead / 0 behind.
- 推送后工作区: `git status --short --branch` 仅显示 `## main...origin/main`, 无未提交改动.
- CI: 初次查看经公共 GitHub API 完成. `e298731` 的 run `53127909316` 失败于 Quick static tier; 基线 `16f7321` 同为失败, 复现为既有 `packageguard` 相对路径夹具依赖真实仓库深度/名称.
- 2027-01-01 19:06 后续修复: T-20270101-05 提交 `73c043d` 推送后, GitHub Actions run `53129525119` (对应 `73c043d`) 结论为 success; Quick static tier, Documentation tier, Package smoke 三步全部 success.
