# T-20270101-01 验收结论

任务编号: T-20270101-01
验收者: verifier2 (独立验收)
验收日期: 2027-01-01
基线提交: 1971339

[PASS] 接受

## 1. 结论

首轮 [RETURN] 的两项阻断已修订并独立复核通过: N2 的 `.no` 标黄断言已具备判别力, N1 的账号名已改为运行时生成. 附加的临时目录清理断言也已落实. 修订后 `test/configwarnplus.mjs` 独立复跑 82 通过 / 0 失败, 相关 lint 与文档检查均通过. 接受本任务.

## 2. 复核依据

- [实测] 读取修订后的 `test/configwarnplus.mjs` (780 行), 重点核对 N1 账号生成 (294-298), 三个场景的 `finally` 清理断言 (N1 465-472, N2 643-650, N4 764-771), N2 探针与颜色断言 (579-602), N2 ACL 移除断言 (635-641).
- [实测] 读取修订后的 `docs/work/T-20270101-01/report.md`, 并核对 `test/runall.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/work/T-20261231-02/manager-close.md`, `status.md` 的范围与描述.
- [实测] 读取 `public/app.css` 的全部 `.no` 规则: 第 2158 行 `.sp-cur .no{color:var(--warn)}`, 第 2632 行 `.sp-item .sz.no{color:var(--warn)}`.
- [实测] 重新运行第 5 节列出的命令.
- [实测] 复核 `git status`, 临时目录, node / chrome 进程与工作区范围.
- 已按首轮与本轮要求不重跑 20 分钟 UI 组与 settings 长分组; 报告已说明长分组运行发生在修订前 (当时 79 条), 修订后单跑为 82/0.

## 3. 首轮阻断的关闭核对

### 3.1 N2 `.no` 标黄断言已具备判别力

- 位置: `test/configwarnplus.mjs:579-586` 在页面内创建 `div.sp-cur` 探针, 内含 `.no` 与 `.norm`; 读取 `warnColor` 与 `plainColor` 后移除探针.
- 断言: `test/configwarnplus.mjs:600-602` 为 `appRow && appRow.noColor !== '' && appRow.noColor === st.warnColor && st.warnColor !== st.plainColor`.
- 判别力 [读码]: 当前 CSS 中匹配普通探针 `.no` 的规则只有 `.sp-cur .no{color:var(--warn)}` (`.sp-item .sz.no` 需要 `.sz`, 探针不匹配). 若删除 `.sp-cur .no` 规则, 探针 `.no` 与 `.norm` 都继承同一普通文字色, 则 `warnColor === plainColor`, 断言失败. 若规则存在, 探针 `.no` 得到当前主题 `--warn` 解析色, 与 `.norm` 不同, 且真实行 `.no` 的颜色必须与之相等. 该断言不再恒真.
- 实测: 82/0 输出包含 `程序目录 不可写 .no color equals current var(--warn) resolved color and differs from plain text`.

### 3.2 N1 账号名改为运行时生成

- 位置: `test/configwarnplus.mjs:294-298`: `nameTag = crypto.randomBytes(4).toString('hex')`, `adminName = 'N1Admin_' + nameTag`, `viewerName = 'N1Viewer_' + nameTag`, 两个口令仍由 `crypto.randomBytes(12)` 生成.
- 全文检查: `N1AdminFix` / `N1ViewerFix` 匹配数为 0; 仅保留带随机后缀的前缀标签, 不再有固定的完整测试账号名.
- 判定: 符合 `brief.md:17` 的运行期生成约束与 `AGENTS.md` 的凭据纪律.

### 3.3 临时目录清理断言已补充

- N1: `test/configwarnplus.mjs:465-472` 在删除后计算 `removed = !fs.existsSync(tmp)` 并 `ok(removed, 'N1 temp directory removed')`.
- N2: `test/configwarnplus.mjs:641` 保留 ACL deny 移除断言; `643-650` 删除后断言 `N2 temp directory removed`.
- N4: `test/configwarnplus.mjs:764-771` 删除后断言 `N4 temp directory removed`.
- 失败路径仍保留临时目录便于排查, 成功路径才断言清理; 与报告第 56 行的设计说明一致.

### 3.4 报告与证据同步

- `report.md` 已更新为 82 通过 / 0 失败 (79 + 1 颜色断言 + 3 清理断言), fwlint 计数改为 1222, 并说明 settings / UI 长分组运行发生在修订前.
- 报告第 57 行改为账号名运行时生成, 第 42 行描述 `.no` 颜色探针比较, 第 44 / 56 行描述临时目录删除断言, 第 87 行披露 N1 / N4 的 UI 交互覆盖边界.

## 4. 要求修订

无阻断要求. 仅一项非阻断文档漂移: `report.md:10` 仍写 `test/configwarnplus.mjs (752 行)`, 当前文件实际为 780 行. 建议在提交前顺手改为 780, 不影响接受结论.

## 5. 实测结果

| 检查 | 实测结果 | 证据 |
| --- | --- | --- |
| `node --check test/configwarnplus.mjs` | exit 0 | [实测] |
| `node test/configwarnplus.mjs` | 82 通过 / 0 失败, 11s | [实测] N1 34 条 (含临时目录删除), N2 29 条 (含颜色与临时目录删除), N4 19 条 (含临时目录删除); LAN IP 192.168.0.150, 端口 12296 / 12951; 无 Runtime.exceptionThrown 与 window error |
| `node test/fwlint.mjs` | 1222 文件零全角, exit 0 | [实测] |
| `node test/commentlint.mjs` | 扫描 191 文件, 违规 0 处, exit 0 | [实测] |
| `node test/partlint.mjs` | 3 项通过, 0 违规, 771 条目, counts home 89 / set 364 / both 318, exit 0 | [实测] |
| `npm run check:doc` | 6/6 通过, 4.9s, exit 0 | [实测] |
| `git diff --check` | exit 0 | [实测] |
| 固定账号名检查 | `N1AdminFix` / `N1ViewerFix` 匹配 0 | [实测] |
| 临时目录与进程 | 无 `ls-cwplus-*` 残留, node 进程 0, chrome 进程 0 | [实测] |
| `npm run check` | 首轮复核为 9/10, 唯一失败 bomlint, 来源为外部 dist | [实测] 见 6.4; 本轮未重复运行 |

## 6. 遗留 / 附注

- **6.1 report 行数漂移 (非阻断)**: `report.md:10` 的 752 行已过时, 当前为 780 行. 建议修正.
- **6.2 长分组未在修订后重跑**: UI 组 (29 通过 / 1 跳过 / 1 失败 bomlint) 与 settings 组 (12/12) 的运行发生在修订前, 当时 `configwarnplus` 为 79 条. 修订只增强断言与改账号名, 未改产品代码与分组登记; 修订后 `configwarnplus` 单跑 82/0. 按任务要求不重跑 20 分钟 UI 组, 此边界报告已披露.
- **6.3 首轮已接受的非阻断边界仍然存在**: N1 的浏览器管理身份由 CDP 写入真实 `fb-sid` 与 `sessionStorage['fb-admin']` (真实服务端签发的 sid, 与 `spAuthSave` 同形), 未驱动登录胶囊 UI; N4 的修复直调真实 `spSaveFolders` (真实 POST 与落盘), 未点击保存按钮. HTTP, SCRAM, 页面状态与 bfcache 路径均为真实, 对本任务目标可接受.
- **6.4 bomlint 外部失败**: `dist/LanShelf-1.12.0/tray-supervisor.ps1` 与 `tray.ps1` 带 UTF-8 BOM; `dist/` 为 gitignored 外部构建产物, 创建于 2027-01-01 02:46, 早于本任务, 本任务未运行打包或修改 dist. `bomlint` 的 `BOM_OK` 按精确相对路径匹配, 不识别 dist 副本. 这是外部工具与打包产物问题, 不是本任务回归; 仍需由打包或 bomlint 维护者处理.
- **6.5 工作区范围**: `git status --porcelain=v1` 仍为 5 个已修改跟踪文件 (`docs/current/ARCHITECTURE.md`, `docs/work/T-20261231-02/manager-close.md`, `docs/work/T-20261231-02/status.md`, `test/README.md`, `test/runall.mjs`) 与 2 个未跟踪项 (`docs/work/T-20270101-01/`, `test/configwarnplus.mjs`); 均在任务允许范围内, 无未预期跟踪改动; 未 commit / push.
- **6.6 验收者写入范围**: 本次仅更新本文件 `docs/work/T-20270101-01/verdict.md`, 未修改产品, 测试, 文档或配置. 首轮独立验收的 `[RETURN]` 已由本节与第 1 节关闭, 不再作为当前阻断.

## 7. 验收标准对照

| 标准 | 结论 | 依据 |
| --- | --- | --- |
| 1. N1/N2/N4 各有真实路径直接运行证据, 不是页面内模拟 | 通过 | N1: LAN IP 非回环来源 + 真实 fb-sid + 完整 SCRAM + 真实页面; N2: 临时只读程序副本 + ACL 拒绝写 + 真实 `appDirWritable=false` + 真实程序信息两行与 `.no` 颜色判别; N4: 真实 bfcache (同文档 token + `pageshow.persisted=true` + 无 `backForwardCacheNotUsed`). |
| 2. configwarnplus 单跑通过, runall ui 与 settings 分组通过 | 通过 (边界已披露) | `configwarnplus` 82/0; 首轮与修订前记录显示 settings 12/12, UI 29 通过 / 1 跳过 / 1 失败 (bomlint); `npm run check` 唯一失败为外部 dist 的 bomlint; 修订后单跑 82/0, 长分组未重跑 (见 6.2). |
| 3. 文档与当前契约同步说明 N1/N2/N4 已关闭 | 通过 | `ARCHITECTURE.md`, `manager-close.md`, `status.md` 已写明 N1/N2/N4 由 `test/configwarnplus.mjs` 覆盖并关闭; 报告已更新修订说明. |
