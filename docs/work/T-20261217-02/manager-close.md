# T-20261217-02 结案记录

结论: [PASS]

负责人: lead (admin-gate, 管理者兼实施)

独立验收: verifier, 结论 [PASS] 接受, 详见 `verdict.md`

提交: `b0dd3de` (T-20261217-02: 修复全屏文本区退出残留选区并补回归断言; 本地 main; 无 remote 未 push)

## 1. 验收核对

| 项 | 证据 | 结果 |
| --- | --- | --- |
| CSS 顶栏禁选 | `public/app.css` `.lg-bar` 追加 `user-select:none;-webkit-user-select:none`; `sbdeskfull` 实测 `bar=none h2=none 正文=auto`, 正文真实鼠标拖动可选中 | 达成 |
| JS 两个开关重画前清选区 | `spAuditFullscreen` / `spLogFullscreen` 早退判断后各调用一次 `spKillSelection()`; 日志与审计进入, 退出均实测 `rangeCount 0` | 达成 |
| 不误放通用重画 | `spRenderLog` / `spRenderAudit` 不含 `spKillSelection`; 断言静态检查通过 | 达成 |
| 改前失败证据 | 新增断言后, 产品修复前 `--iso --only=sbdeskfull`: SUMMARY 0/1, 合计失败 8, 36.2s | 达成 |
| 改后通过 | `--iso --only=sbdeskfull`: SUMMARY 1/1, 失败 0, 36.2s; 原高度链断言仍 OK | 达成 |
| 定向回归 | 12 套件首轮 11/12 (7m00s); 唯一失败 `syncaliascheck` 行数 21612 -> 21616 已同步, 单独复跑 58/0 | 达成 |
| 独立验收 | verifier 独立复跑 fwlint 494 文件零全角, bomlint 482 无 BOM, doc 6/6, `--iso --only=sbdeskfull,syncaliascheck` 2/2 (36.3s) | 达成 |
| 全量隔离回归 | `node test/runall.mjs --iso --timeout=600000`: SUMMARY 55/55 通过, 15m53s, exit 0; 临时目录自动删除 | 达成 |
| 行尾与计数 | `index.html` CRLF 21616 / 裸 LF 0 / 无 BOM, 顶层函数 658 / 8 轮; `app.css` LF 4801 / 无 BOM; `spEsc(` 169 处 | 达成 |
| 文档同步 | `ARCHITECTURE.md` 第 7 节新增契约 1 条; `test/README.md` 与 `runall.mjs` sbdeskfull 说明同步; `syncaliascheck` 行数断言同步 | 达成 |
| 基线 BOM 清理 | `docs/work/T-20261217-01/manager-close.md` HEAD 首 3 字节 `EF BB BF`; 仅去 BOM 后 2420 字节, 与 HEAD 剩余字节一致 | 达成 |

## 2. 说明与偏差

1. 改后首次运行 `sbdeskfull` 出现 2 处测试夹具失败: 顶栏已禁选后, 程序化对 h2 建立 Range 的 `toString()` 为空, 退出测试前置条件 `beforeExit.text.length > 0` 不成立; 将退出种子选区改到全屏正文后通过, 产品行为本来就是 `rangeCount=0`. 标题仍由 CSS computed 与真实鼠标拖动断言覆盖, 判别力未削弱.
2. 定向首轮 `syncaliascheck` 因 `index.html` 行数断言 21612 失败; 本次在 `spAuditFullscreen` / `spLogFullscreen` 各增加注释 1 行与调用 1 行, CRLF 21612 -> 21616, 已同步断言并复跑 58/0. 全量再次通过.
3. `docs/work/T-20261217-01/manager-close.md` 的 BOM 为 HEAD 中已有文件格式问题, 本次验证 `bomlint` 时发现并仅去 BOM, 不改其内容; 已在 brief 与 report 记录.
4. 全量 `--iso` 的 55 条默认套件全部通过; 12 条 `groupOnly` 不在默认全量内. 其中 dpcheck 已在定向实测 109/0; 其余与本任务前端改动无关, 未额外重跑. p1check 无 LS_PASS 自动跳过, 不计完整链路.
5. headless 真实鼠标事件已覆盖顶栏与正文; "拖出浏览器窗口" 的物理指针越界无法在 headless 完全复刻, 如需可在桌面 Chrome 按计划第五节人工复验一次. 修复两层机制均有自动化判别.
6. 甲方 2026-12-17 明确指示提交并归档; 主提交 `b0dd3de` 已落本地 main. 仓库无 remote, 未执行 push. 工作区状态与改动文件见下.
7. 结案文档全部写入后的最终复核: `node test/fwlint.mjs` 496 文件零全角; `node test/bomlint.mjs` 484 文件无 BOM; `node test/runall.mjs --only=doc` 6/6 通过 (4.1s). 本任务失败运行遗留的 3 个临时隔离目录 (kKpcNo / MxHlGc / xK3bBP) 已清理, `%TEMP%\lanshelf-iso-*` 剩余 0 个. `[实测]`

## 3. 最终工作区改动

- `public/app.css`
- `public/index.html`
- `test/sbdeskfull.mjs`
- `test/runall.mjs`
- `test/README.md`
- `test/syncaliascheck.mjs`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261217-01/manager-close.md` (仅去 BOM)
- `docs/work/T-20261217-02/{plan,brief,status,report,verdict,manager-close}.md`

基线提交: `daac63a`. 本任务提交: `b0dd3de` (本地 main). 全量日志: `%TEMP%\lanshelf-check\check-2026-12-16T23-44-56.log` 与 `%TEMP%\T20261217-02-full-iso.log`.

## 4. 计划文档迁移归档 (2026-12-17)

- 甲方 2026-12-17 指示将全屏选区修复计划的桌面临时副本迁入仓库; 全文归档为 `docs/work/T-20261217-02/plan.md`, 仅做 ASCII 标点归一, 存档状态与事实源路径更新, 第八节补迁移记录. 原桌面副本已删除. `[实测]`
- 任务包最终文件: `plan.md`, `brief.md`, `status.md`, `report.md`, `verdict.md`, `manager-close.md` 共 6 个. 产品代码与测试零改动. `[实测]`
- 归档提交: `edba11c` (本地 main; 未 push). `[实测]`
