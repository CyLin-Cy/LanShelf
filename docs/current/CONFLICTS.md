# 当前冲突台账

状态: current

最后核对: 2026-12-16

本台账记录当前文档, 注释, 测试和代码之间的已知不一致. 它只登记证据和处置建议, 不在上下文止血阶段修改产品代码.

## 状态图例

- open: 已确认不一致, 尚未决定由谁修.
- proposed: 已提出建议, 等待维护者决定.
- fixed: 已修复, 待复核后关闭.
- verified: 已核对且当前一致, 不属于冲突.
- historical: 仅是历史资料, 不进入当前事实.

## 冲突列表

| 编号 | 冲突陈述 | 证据位置 | 影响 | 状态 | 下一步 |
| --- | --- | --- | --- | --- | --- |
| C-01 | README 说 `npm test` 等价于 `node test/selftest.js`; `package.json` 实际 `test` 指向 `test/runall.mjs`. | `README.md:19`, `package.json:13` | 使用者可能按错误入口运行测试. | fixed | T-20261216-23 已改 README 第 19 行为 `npm test` 跑完整回归 (`runall`), 单跑缩略图版式用 `selftest.js`; 核对 `package.json` scripts `test`/`check` 均为 `node test/runall.mjs`, 复跑 `versionlint`/`doc` 6/6. |
| C-02 | README 推荐 `node --test test/`; 当前 `test/README.md` 说明该命令会拉起多个需手动运行或连接外部设备的脚本. 当前大量套件在 `NODE_TEST_CONTEXT` 下直接 SKIP, 直接使用 `node --test` 还会漏跑回归. | `README.md:74`, `test/README.md:11-15`, `test/setcheck.mjs:21-28`, `test/runall.mjs:362` | 新环境可能误跑整套测试, 或把跳过当成通过. | fixed | T-20261216-23 已删 README 的 `node --test test/` 推荐, 只保留 `npm test` (`runall`) 入口与 `test/README.md` 指引; `test/README.md` 的"为什么这么跑/约定"两段改为说明 `NODE_TEST_CONTEXT` 下 SKIP 的性质并禁止把 `node --test` 当全量结果. |
| C-03 | README 说 `setcheck` 检查八个分区; `test/setcheck.mjs` 与当前 `public/index.html` 的九个 `sp-sec` section 对不上. | `README.md:74`, `test/setcheck.mjs:1-3`, `public/index.html:449-642` | 测试覆盖描述失真. | fixed | T-20261216-23 已删 README 中"八个分区渲染"的固定数字; 实测 `public/index.html` 有 9 个 `section.sp-sec`, `test/setcheck.mjs:2` 头部原就写"九个分区". |
| C-04 | README 说远程管理员不能授予管理员; 当前角色分支在 `admPerm(req, 'grantRole')` 为真时允许远程管理员操作. | `README.md:257-258`, `server.js:10800-10802` | 权限文档与实现不一致, 可能导致错误安全判断. | fixed | T-20261216-23 已重写 README"远程管理员"段: 授权 / 撤权走 `grantRole`, 默认关闭; 逐项表见 `docs/current/ARCHITECTURE.md` 4.1. 核对 `server.js` role 分支 (约 10418 行) 与 `admsec`/`admcheck` 通过. |
| C-05 | README 说远程管理员不能新增共享文件夹; 当前 `roots` POST 在 `admPerm(req, 'roots')` 为真时允许远程修改根清单. | `README.md:261-264`, `server.js:11417-11420` | 远程权限说明过期. | fixed | T-20261216-23 已重写 README: 共享文件夹写入口 (`/api/roots` POST) 走 `roots`, 默认关闭, 开启后远程可新增或修改; 读清单不受 `roots` 闸限制 (`/api/roots` GET 与 `/api/config?full=1` 只要求管理员); 列目录走 `browse` 默认关闭; 核对 `/api/roots` POST 的 `admPerm(req, 'roots')` 与 `admsec`/`admcheck` 行为测试. |
| C-06 | README 说网页只能看和下载审计, 不能删除; 当前存在 `DELETE /api/admin/audit` 和 `admPerm(req, 'auditDel')` 分支, 审计清空入口存在. | `README.md:282`, `server.js:3012-3021` | 审计权限说明过期. | fixed | T-20261216-23 已改 README 两条审计说明: 网页可查看和下载, 删除 (截断当前文件, 轮转副本保留, 清空时补留痕) 需 `auditDel`, 默认关闭; 与 `DELETE /api/admin/audit` 的 `admPerm(req, 'auditDel')` 一致. |
| C-07 | `test/README.md` 仍写约 5 分钟, 11 支套件; 当前 `test/runall.mjs` 静态清单有 55 个条目, 默认排除 4 个 groupOnly 后为 51 个, 且包含静态, 单元, 自起实例和外部服务套件. | `test/README.md:48`, `test/README.md:61`, `test/runall.mjs:99-352`, `test/runall.mjs:362` | 对测试规模和默认行为的预期错误. | fixed | T-20261216-23 已删 `test/README.md` 与 `test/runall.mjs` 头部/分组的固定耗时与固定套件数, 改为"以 `runall.mjs` 的 `SUITES` 与 `GROUPS` 为准"; 实测当前 `SUITES` 67 项 (其中 12 项 `groupOnly`), 不再写死数字. |
| C-08 | `test/README.md` 有 `statscheck` 的问号乱码行, 且 `trayhealthcheck` 出现两次. | `test/README.md:132`, `test/README.md:134`, `test/README.md:137` | 文档不可读或重复. | fixed | T-20261216-23 已按 `test/statscheck.mjs` 头部与断言重写 `statscheck` 行 (中文可读, 无问号乱码), 删除重复的第二条 `trayhealthcheck` 行 (两条原逐字相同); 复跑 doc 6/6. |
| C-09 | `test/README.md` 声称除 `mobilecheck` 外都不碰正在运行的 8787; 多个套件默认读取 `SB_BASE` 或 `BASE`, 默认指向 8787, 另有硬编码日志路径. | `test/README.md:174-180`, `test/e2e.mjs:35-36`, `test/cssvar.mjs:45-46`, `test/p1check.mjs:36-50` | 隔离性声明不可信. | fixed | T-20261216-23 已重写 `test/README.md` 隔离性一节为按源码核对的口径: 自起实例 / `base: true` (默认 `BASE` 指向 8787) / 读 `SB_BASE` 或 `P1_BASE` / 真机取证分类列出, 不再声称只有 `mobilecheck` 需要现成服务; 环境变量表补 `SB_BASE`/`P1_BASE` 行. 代码层各套件 env 变量名尚未统一, 属另案. |
| C-10 | `test/runall.mjs` 注释说明 `admsec` 已知未绿, 不进默认全量; 当前 `admsec` 条目没有 `groupOnly: true`, 默认筛选会包含它. | `test/runall.mjs:305-316`, `test/runall.mjs:362` | 默认回归可能出现已知失败. | fixed | T-20261216-23 已改 `runall.mjs` 的 admsec 注释: 承认 2026-12-10 曾 2 失败, 记录后续整改后复测 212 通过 / 0 失败, 且条目未标 groupOnly 属默认全量; 本轮执行 `node test/admsec.mjs` 实测 212/0, 与注释一致. |
| C-11 | `test/README.md` 仍把 `test/` 描述为所有脚本都是 0=全过, 1=有失败的形态; 当前 93 个 `.mjs` 中有 78 个在 `NODE_TEST_CONTEXT` 下直接打印 SKIP 并退出 0, 直接使用 `node --test` 会漏跑大量回归. | `test/README.md:37-40`, `test/setcheck.mjs:21-28`, `test/runall.mjs:362` | 使用 `node --test` 可能把跳过误当成通过. | fixed | T-20261216-23 已改 `test/README.md` 的命名/约定段: 明确 `NODE_TEST_CONTEXT` 下部分脚本打印 `SKIP` 并退出 0, 全量回归只认 `npm test` (`runall`); 删除"换环境用 `node --test` 也能统一收集结果"的表述. 实测当前 test 根 .mjs 105 个, 90 个含 SKIP 分支. |
| C-12 | `server.js` 注释把 `writeFileAtomic` 写成 `writeFileAtomic(715)`; 当前函数定义位置已变化. | `server.js:3731` | 旧行号会误导定位. | fixed | T-20261216-23 已把该注释改为符号引用 `writeFileAtomic 在文件常量 (FILE_SYNC_KEYS 等) 之前定义`, 不写行号; `node --check server.js` 退出 0, 复跑 doc 6/6. |
| C-13 | 已核对非冲突项: `server.js` 注释说 `isProgramFilesDir` 当前没有任何调用点; 当前文件中只有函数定义, 没有其他调用点, 这一断言与当前代码一致. | `server.js:70-78` | 当前未见冲突. | verified | 后续若接入调用点, 同步更新注释. |
| C-14 | `public/index.html` 头部注释说主题对拍脚本已经删除, 只能人工保证两边一致; 当前仓库存在 `test/themelint.mjs`, 并在 `test/runall.mjs` 的 doc 分组中运行. | `public/index.html:30-32`, `test/themelint.mjs:4-20`, `test/runall.mjs:65-66` | 旧注释会误导主题规则维护. | fixed | T-20261216-23 已把注释改为"由 test/themelint.mjs 对拍 (在 runall 的 doc 分组里运行), 改一边必须同步另一边"; `themelint` 复跑 10 项一致. |
| C-15 | `public/index.html` 有 `cue 是八个分区` 的注释; 当前页面存在九个 `sp-sec` section, 包括 `spCue` 在内的九个分区. | `public/index.html:445`, `public/index.html:449-642` | 界面分区数量描述过期. | fixed | T-20261216-23 已把该注释改为"cue 是九个设置分区的静态默认"; 实测 `section.sp-sec` 9 个. |
| C-16 | `README.md` 仍保留远程管理权限, 审计删除, 共享根修改等旧描述, 而当前 `server.js` 已引入按账号权限和新增远程权限项; 需要逐项以当前权限矩阵和测试为准. | `README.md:255-282`, `server.js:1878-1893`, `server.js:2916-3024`, `server.js:10797-10802`, `server.js:11408-11420` | 安全说明和权限实现可能互相冲突. | fixed | T-20261216-23 按 `ADMIN_PERM_DEFAULTS` 实测重写 README 远程管理员段 (默认开 6 项 / 关 13 项), 并在 `ARCHITECTURE.md` 新增 4.1 权限单项表, README 开头与安全说明均链接该表; `node test/admsec.mjs` 212/0, `admcheck`/`admui` 既有断言未改. |
| C-17 | `test/runall.mjs` 的测试说明和多个套件注释大量记录历史通过数, 固定端口, 固定耗时和旧断言数量; 这些数字属于历史实测, 不能直接当作当前结果. | `test/runall.mjs:78-89`, `test/runall.mjs:117-158`, `test/README.md:66-77` | 读者可能把历史实测当成当前事实. | fixed | T-20261216-23 已把 `runall.mjs` 头部与 ui/admsec 注释, `test/README.md` 的全量耗时/套件数/秒数/断言数改为"随环境与版本变化, 以当前输出为准"或删数字; 其它套件 note 里的历史数字未逐条清理, 属同类低风险残留. |
| C-18 | `README.md` 和 `test/README.md` 的部分说明与当前测试/权限实现不一致, 不能只靠现有 `changeloglint` 与 `commentlint` 发现. | `README.md:19`, `README.md:74`, `README.md:257`, `README.md:282`, `test/README.md:48`, `test/README.md:174` | 文档漂移会继续污染后续 AI 判断. | verified | T-20261216-28 抽核对 README:19 (指 runall) 与 test/README:48 (runall 默认不含 groupOnly) 仍与实现一致; 证据列中 README:257/282 与 test/README:174 的行号已随文档增删漂移, 属易漂移断言, 长期引用改用关键词/符号; 决定不新增第二份文档与实现一致性 lint: 它必须硬编码文档行号或文案清单, 会与 commentlint / changeloglint / tierlint 一样成为第二份事实源; 文档漂移继续按本台账登记并在 doc 任务中核对. 决定记录见 docs/decisions/D-20261216-05-plan-closure.md 第 4.1 节. |
| C-19 | 已核对并修正: `docs/current/README.md` 的压缩恢复读取顺序原先没有列出 `ARCHITECTURE.md` 和 `CONFLICTS.md`; 现已与 `AGENTS.md` 对齐. 验证命令与结果: 比较两处恢复步骤列表, `ARCHITECTURE.md` 和 `CONFLICTS.md` 均存在; `node test/fwlint.mjs` 退出 0. | `docs/current/README.md:131-145`, `AGENTS.md:11-20` | 当前读取顺序已一致. | fixed | 后续若调整入口文件, 同步更新两处读取顺序. |
| C-22 | README 说首次启动自动把平铺在程序目录根的 10 个配置搬进 `config/`, 升级日志出现 `配置已从程序目录根迁移到 config/: ...`; 该迁移实现已由提交 `f250431` (2026-12-14, HEAD 祖先) 删除, 当前 `server.js` 与 `src/config-store.js` 无此代码, 仅读写 `config/` 目录本身. | `README.md:64-66`, `server.js:102-115` (`CONFIG_DIR` / `DATA_DIR`), `git show f250431` | README 描述与当前实现不一致, 可能让维护者误以为旧布局数据会自动迁移. | fixed | T-20261216-25 已把 README 原 64-66 行改写为 "目录布局变化 (2026-12-11 起) ... 当前没有自动迁移, 2026-12-14 起不再读取或搬运程序目录根平铺配置, 旧布局需手工移入 config/ 后重启"; 核对当前 `server.js` 无 `LEGACY_CONFIG_FILES` / `migrateLegacyConfig` / 迁移日志串, `git show --stat f250431` 确认删除. |

## 处理原则

1. 冲突先登记, 不在本阶段直接改产品代码.
2. 涉及权限, 会话, 缓存, 清理和数据的冲突, 优先级高于纯措辞问题.
3. 旧文档只作历史线索. 处理时以当前代码, 实际测试和运行证据重新核对.
4. 关闭冲突时, 必须写明验证命令和结果, 不能只把状态改为 fixed.
5. 任何新冲突先按 `C-19` 之后追加, 不重编号.

## P0 修复记录 (T-20261215-02)

以下条目由 T-20261215-02 处理. `fixed` 表示代码与针对性回归已落地, 最终关闭以独立验收结论为准. 逐项验证命令和结果记录在 `docs/work/T-20261215-02/report.md` 与 `verdict.md`.

| 编号 | 缺陷 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| P0-1 | 用户可调的网页缓存上限未接入准入和清理执行路径, 且直接 `/api/play` 绕过策略, 清理不足时仍可出片. | `server.js` `planTrim`, `admitPlay`, `trimPlayCache`, `ensurePlayable`, `convertPlayable`; `effectiveCapLimit` 为统一来源, 两个起任务入口共用准入, 命中缓存和同键在途先于准入返回, 清理后验证实际剩余量. | `node test/p0fix.mjs`; `node test/p0-gate.mjs` (直接入口手动上限拒绝, 命中已有产物 200 且不新增任务, 不限模式/环境变量对照, 两候选删除失败后 507 不启动 ffmpeg); `node test/trimplan.mjs`; `node test/admit.mjs`; `node test/capcheck.mjs`; `node test/transcodecheck.mjs`. | fixed |
| P0-2 | 配置 setter 先改内存后吞写盘错误, 管理路由可回 200. | `server.js` `writeFileAtomic`, `persistCfgOrThrow`, `setThumbCfg`, `setSearchCfg`, `setThemeCfg`; 管理写路由显式回 500. | `node test/p0fix.mjs --only=p02` (写盘故障注入, 回滚与重启一致性). | fixed |
| P0-3 | 改密码, 改角色, 删号或显式踢出后旧内容会话未撤销; 初版复核发现 `?sid`, `?others=1`, 远程自踢分支仍有漏撤. | `server.js` `userKeyEpoch`, `createContentSession`, `contentSessionFrom`, `dropUserSessions`, `dropContentSessionsFor`; 删除管理会话的各分支按实际受影响账号撤销内容会话, 回环 IPv4 映射地址在 `clientIp` 统一. | `node test/p0fix.mjs`; `node test/p0-gate.mjs` 覆盖远程 `?sid`, 远程自踢, 远程与本机 `?others=1`, 大小写账号 `?user=` 及正反对照; `node test/admcheck.mjs`; `node test/admsec.mjs`. | fixed |
| P0-4 | 监听后 15 秒的全量临时文件清理与正常任务竞态. | `server.js` `main()` 在 `server.listen` 前执行 `sweepCacheTmps({ all: true })` 与 `sweepSubOrphans`; 听后只保留有年龄保护的周期清理. | `node test/p0fix.mjs --only=p04` (首次 HTTP 前清理遗留半成品, 延迟窗口后新半成品仍在). | fixed |
| P0-5 | 自动清理使用旧配置快照并并发重入覆盖用户修改. | `server.js` `cleanOldThumbs` 以进行中的 Promise 单例合并并发触发; `runAutoClean` 完成后重读配置并只合并 `lastClean*`. | `node test/p0fix.mjs --only=unit` (并发只进入一趟, 清理期间修改保留). | fixed |

## P1-1 修复记录 (T-20261216-01)

| 编号 | 缺陷 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| P1-1 | 同一数据目录缺少运行时独占: 直接启动或换端口的第二个服务可与首实例并发写配置, 清理临时文件; 托盘互斥体只约束同端口托盘. | `server.js` `acquireInstanceLock`, `canonicalDataDirKey`, `instanceLockPipeName`, `probeInstanceLockHolder`; `main()` 在写入任何配置/缓存, 执行启动清理和监听端口之前取锁 (锁实现内部先确保数据目录存在以解析真实路径), 失败 `process.exit(1)`; `exit` 钩子关闭锁监听. | `node test/p1lock.mjs` (52 通过 / 0 失败); `node test/runall.mjs --only=p1lock` (1/1 通过). | fixed |

## 测试夹具记录 (T-20261216-02)

| 编号 | 问题 | 处置 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| C-20 | 既有 `test/cachecheck.mjs` 与 P0-4 启动清理不匹配: 种子 `play\a1\<40hex>.mp4.999.888.tmp` (999 字节) 在启动前写入, 被启动全量清理删除, `prevClear` 断言 `freed === seedBytes + 30 + 999` 失败 (实得 `seedBytes + 30`); 且该套件未设置 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`, 运行会向真实 `logs/admin-audit.log` 追加审计行. | `test/cachecheck.mjs`: 在 `prevClear` 前写入 999 字节 `.tmp` 使白名单与 `freed` 口径继续被校验; 新增 "启动后种子 `.tmp` 已删", "删去大 play 文件并经 `setDir` 往返使 `prevStatCached` 30 秒记忆失效后 `prevFiles/prevBytes` 现算变小 (判别非记忆值)", "恢复后再次失效记忆现算, `prevClear` 前 `.tmp` 不计入 `prevFiles/prevBytes`" 与 "`prevClear` 前 `.tmp` 被删除" 断言; 子进程环境新增临时 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`. 产品代码未改. | `node test/cachecheck.mjs` (98 通过 / 0 失败, 运行前后真实 `logs/` 文件长度与 mtime 不变); `p0fix`, `p0-gate`, `p1lock` 复跑通过. | fixed |

## 模块边界提取记录 (T-20261216-03)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-1 | 原计划第 3 阶段第一项模块边界 `config-store`: 配置持久化基础设施 (原子写, 写后广播回调, 持久化错误包装, 保存错误响应). | 新增 `src/config-store.js` (`createConfigStore`, 导出 `writeFileAtomic`, `persistCfgOrThrow`, `sendCfgSaveError`); `server.js` 保留同名薄转发并注入 `onWritten` 与 `log`; `test/docacheck.mjs`, `test/trayhealthcheck.mjs` 临时 app 副本补复制 `src/`; `test/commentlint.mjs` 纳入 `src/`; `test/runall.mjs` 登记 `configstore` 为按需套件. | `node test/configstore.mjs` (48 通过 / 0 失败); `runall --only=p0gate,p0fix,p1lock,configstore` 4/4; `docacheck` 36/0; `trayhealthcheck` 36/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `cachecheck` 98/0; `trimplan` 51/0; `admit` 21/0; `capcheck` 26/0; `shutdowncheck` 46/0; `fwlint` 316 文件零全角; `runall --only=doc` 6/6. | fixed |

## 模块边界提取记录 (T-20261216-04)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-2 | 原计划第 3 阶段第二项模块边界 `session-store`: 管理会话, 内容会话与 SCRAM 挑战记录的创建, 读取, 失效, 清理与计数. | 新增 `src/session-store.js` (`createSessionStore`, 只 require 内置 `crypto`, 依赖注入); `server.js` 删除约 230 行内联会话块, 改为 `createSessionStore({...})` 与解构引用; `syncAdminStillValid` 改用 `peekAdminSession`/`removeAdminSession`; 路由改用 `listAdminSessions`/`dropAdminSessions`/`clearAdminSessions`/`removeAdminSession`/`addChallenge`/`getChallenge`/`deleteChallenge`; `test/runall.mjs` 登记 `sessionstore` 为按需套件. 行为, 审计文案, 日志文案, 响应字段, Cookie 属性未变. | `node test/sessionstore.mjs` (106 通过 / 0 失败); `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore` 5/5 (75/54/52/48/106); `docacheck` 36/0; `trayhealthcheck` 36/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `cachecheck` 98/0; `trimplan` 51/0; `admit` 21/0; `capcheck` 26/0; `shutdowncheck` 46/0; `versionlint` 一致; `changeloglint` 4 项 0 违规; `fwlint` 323 文件零全角; `commentlint` 违规 5 处 (基线 32, 扫描 104 文件); `runall --only=doc` 6/6. | fixed |

## 模块边界提取记录 (T-20261216-05)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-3 | 原计划第 3 阶段第三项模块边界 `cache-policy`: 缓存上限策略与清理计划的纯策略计算. | 新增 `src/cache-policy.js` (`createCachePolicy`, 只 require 内置 `fs/promises`, 依赖注入; 导出 `effectiveCapMode`, `effectiveCapLimit`, `planTrim`, `applyTrim`, `admitPlay`, `trimPlayCache`, `playAdmissionError` 与上限常量); `server.js` 顶部 require 并创建 `cachePolicy` (注入 `getThumbCfg`, `cacheFreeBytes`, `eachCacheFile`, `log`, `invalidateCacheStat`, `playCacheMax`), 原函数改同名薄转发, 常量解构引用, `PLAY_CACHE_MAX` 仍在 `server.js` 解析; `test/trimplan.mjs`, `test/admit.mjs`, `test/p0fix.mjs` 的 `sliceFn` 改为从 `src/cache-policy.js` 切策略函数, 沙箱桩与参考实现不变; `test/runall.mjs` 登记 `cachepolicy` 为按需套件. | `node test/cachepolicy.mjs` (103 通过 / 0 失败); `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy` 6/6 (75/54/52/48/106/103); `trimplan` 51/0; `admit` 21/0; `capcheck` 26/0 (复跑 3 次均 26/0); `dpcheck` 109/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `cachecheck` 98/0; `shutdowncheck` 46/0; `docacheck` 36/0; `trayhealthcheck` 36/0; `versionlint` 一致; `changeloglint` 4 项 0 违规; `fwlint` 330 文件零全角; `commentlint` 违规 5 处 (基线 32, 扫描 106 文件); `runall --only=doc` 6/6. | fixed |

## 测试夹具与隔离记录 (T-20261216-06)

| 编号 | 问题 | 处置 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| C-21 | (a) `test/transcodecheck.mjs` 第 9 节 "没装 ffmpeg" 用与首实例相同的 `LANSHELF_DATA` 另起第二实例, 被 P1-1 单实例锁拒绝启动 (期望启动并回 501), 实际 68/1; (b) `admit.mjs`, `refusecard.mjs`, `transcodecheck.mjs` 未设 `LANSHELF_LOG_DIR` (admit/refusecard 也未设 `LOCALAPPDATA`), 子实例日志/审计与令牌落回真实目录. | `test/transcodecheck.mjs`: 第 9 节 `bare` 改用独立临时 `DATA2` 并复制 `thumbs.json`; `startServer` 与 `bare` env 增加 `LANSHELF_LOG_DIR: LOGS` (临时目录). `test/admit.mjs`, `test/refusecard.mjs`: env 增加临时 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`. 产品代码与 P1-1 锁行为未改; 断言未改. | `node test/transcodecheck.mjs` (131 通过 / 0 失败); `admit` 21/0; `refusecard` 88/0; `p0fix` 75/0; `p0-gate` 54/0; `p1lock` 52/0; 运行前后真实 `logs/` 中 `admin-audit.log`, `server.diag.log`, `server.err.log`, `tray.log` 4 个静态日志长度与 mtime 不变, `admin-audit.log` SHA-256 仍 `C6E29767...A41C`; `server.out.log` 由原有 PID 16420 的 `/api/stats` 轮询持续增长 (非测试写入); `fwlint` 零全角 (文件数随文档落盘递增, 以当次输出为准). | fixed |

## 模块边界提取记录 (T-20261216-07)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-4 | 原计划第 3 阶段第四项模块边界 `task-registry`: 缩略图与转封装两类任务队列, 在途任务共享表, 转封装任务登记表与取消/快照/完成事件规则. | 新增 `src/task-registry.js` (`createTaskRegistry`, 只 require 内置 `path`, 依赖注入 `log`/`playTarget`/`toRel`/并发数); `server.js` 删除内联队列与登记表声明及 `withGenSlot`/`pump`/`withPlaySlot`/`pumpPlay`/`notePlayDone`/`playJobsSnapshot`/`playQueueInfo`/`runningBlocking`/`findPlayJob`/`cancelPlayJob` 实现, 改为 `taskRegistry` 解构与两个同名薄转发; 队列现状引用改为 `taskRegistry.getPlayWaiting()`/`getPlayActive()`/`queueCounts()`; `test/runall.mjs` 登记 `taskregistry` 为按需套件. 业务与媒体逻辑未改, 断言未改. | `node test/taskregistry.mjs` (76 通过 / 0 失败); `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry` 7/7 (75/54/52/48/106/103/76); `transcodecheck` 131/0; `playcancel` 19/0; `dpcheck` 109/0; `capcheck` 26/0; `cachecheck` 98/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `shutdowncheck` 46/0; `docacheck` 36/0; `trayhealthcheck` 36/0; `refusecard` 88/0; `statscheck` 30/0; `fwlint` 342 文件零全角; `commentlint` 违规 5 处 (基线 32, 扫描 108 文件); `runall --only=doc` 6/6. | fixed |

## 模块边界提取记录 (T-20261216-08)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-5 | 第 4 阶段第一步: 服务端生命周期边界 server-lifecycle (优雅关闭状态与流程). | 新增 `src/server-lifecycle.js` (`createServerLifecycle`, 零 require, 依赖注入 `log`/`diag`/`getServer`/`getSyncClients`/`closeSyncClient`/`getPlayAborts`/`onBeforeExit`/`exit`/`drainMaxMs`); `server.js` 删除 `beginShutdown` 实现与 `draining`/`shutdownStarted` 状态, 改为创建 `lifecycle` 并解构 `DRAIN_MAX_MS`/`isDraining`/`beginShutdown`, `handle()` 的排空判断改调 `isDraining()`, 退出前清理经 `onBeforeExit` 注入; `test/runall.mjs` 登记 `serverlifecycle` 为按需套件. 关闭顺序, 幂等, 退出码归一, 日志与诊断文案, 503 响应未变. | `node test/serverlifecycle.mjs` (61 通过 / 0 失败); `runall --only=p0gate,p0fix,p1lock,configstore,sessionstore,cachepolicy,taskregistry,serverlifecycle` 8/8 (75/54/52/48/106/103/76/61); `shutdowncheck` 46/0; `gracetailcheck` 33/0; `exccheck` 24/0; `transcodecheck` 131/0; `playcancel` 19/0; `admcheck` 66/0; `admsec` 212/0; `synclive` 120/0; `cachecheck` 98/0; `capcheck` 26/0; `dpcheck` 109/0; `refusecard` 88/0; `statscheck` 30/0; `docacheck` 36/0; `trayhealthcheck` 36/0; `fwlint` 348 文件零全角; `commentlint` 违规 5 处 (基线 32, 扫描 110 文件); `runall --only=doc` 6/6; `git diff --check` 退出 0. | fixed |

## 模块边界提取记录 (T-20261216-09)

| 编号 | 范围 | 修改证据 | 验证 | 状态 |
| --- | --- | --- | --- | --- |
| M-6 | 第 4 阶段第 4 项: 托盘监督器从 WinForms UI 抽离. | 新增 `tray-supervisor.ps1` (UTF-8 带 BOM, 与 `tray.ps1` 同理), 承载 13 个函数: `Test-PortBusy`, `Get-ErrLogTail`, `Start-Server`, `Stop-Server`, `Restart-Server`, `Get-HealthIntervalMs`, `Get-HealthTimeoutSec`, `Get-HealthFailMax`, `Health-Decide`, `Health-OnProbeResult`, `Health-ProbeOnce`, `Start-HealthWatch`, `Start-RestartNow`. 该文件不含 `System.Windows.Forms`/`System.Drawing`/`Add-Type`/消息循环; 三处 UI 触达 (气泡, 消息框, 定时器) 改经 `$script:SupUi` 注入点. `tray.ps1` 从 1079 行降到 777 行: 原监督器段替换为 `$script:SupUi` 的真实实现 (气泡走 `$script:Ni.ShowBalloonTip`, 消息框走 `MessageBox::Show`, 定时器走 WinForms `Timer`) 加一行 `. (Join-Path $script:Root 'tray-supervisor.ps1')` dot-source; 两者共享同一脚本作用域, `$script:` 状态同一份, 全部调用点未改. `test/trayhealthcheck.mjs` 单元段与真机段改为同时加载/复制新文件, 新增 31 条断言 (UI 参数逐字核对, 定时器工厂, 边界静态文本); `test/bomlint.mjs` 的 `BOM_OK` 增加 `tray-supervisor.ps1`; `test/commentlint.mjs` 的 `CODE_FILES` 增加该文件. 日志与气泡文案, 探活默认值与三个环境变量名, 进程拓扑均未变. | `node test/trayhealthcheck.mjs` (67 通过 / 0 失败, 原 36 条); 迁出函数与快照 `backup/rollback-T-20261216-09/tray.ps1` 逐 token 比对: 10 个函数完全一致, 3 个函数 (`Health-OnProbeResult`/`Start-HealthWatch`/`Start-RestartNow`) 差异仅在 UI 触达行; `shutdowncheck` 46/0; `gracetailcheck` 33/0; `bomlint` 344 文件无 BOM; `commentlint` 违规 5 处 (基线 32, 扫描 111 文件, 新文件零违规); `fwlint` 356 文件零全角; `runall --only=doc` 6/6; 两个 `.ps1` 在 Windows PowerShell 5.1 下 `Parser::ParseFile` 零语法错误. | fixed |
