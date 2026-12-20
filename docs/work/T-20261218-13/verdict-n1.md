# Q-10 E5 N1 修复复验结论 (T-20261218-13, C7)

复验人: q10-n1-verifier
复验日期: 2026-12-20
结论: **accepted with notes (接受, 带附注)**

N1 所述同临时路径并发保存竞态已在 C7 中修复并经独立探针复现对照确认关闭; 未发现阻塞性产品缺陷. 有若干文档同步与低风险边界附注, 见第 7 节. C-32 保持 open, 本结论不表示 Q-10 全部完成.

## 1. 复验对象与基线核对 [实测]

- `git status --porcelain=v1 -b` 开始复验时为 `## main...origin/main`, 无未提交改动; `git rev-parse HEAD` = `b35c04bbd1d3734e9f817d1198c8da78c05b1787`.
- `git show --stat ebe7acd` 确认 C7 = `ebe7acdd0d84fb5ebdd4b80846322039e40c157a`, 标题 `fix(Q-10): saveIndexFile 同临时路径并发保存串行化 (P6 续做, E5 N1)`, 改动 9 个文件: `docs/current/CONFLICTS.md`, `docs/ops/CAPACITY.md`, `docs/work/T-20261218-03/current-summary.md`, `docs/work/T-20261218-03/status.md`, `docs/work/T-20261218-08/gate-full-2026-12-20p.log` (新增), `docs/work/T-20261218-13/report.md`, `docs/work/T-20261218-13/status.md`, `src/search-index.js` (+28/-3 区域), `test/searchidxasync.mjs` (+27).
- `git diff ebe7acd^ ebe7acd -- src/search-index.js test/searchidxasync.mjs` 已逐行核对, 与当前磁盘文件一致.
- C7 之后至 HEAD 共 3 个提交: `70e3db2` docs(Q-10) 补记 C7 与 CI run, `5e50c43` C8 (Q-09 Matroska/WebM 解析器提取), `b35c04b` docs(Q-09) 补记 C8. `git diff --stat ebe7acd HEAD -- src/search-index.js test/searchidxasync.mjs` 输出为空, 当前 `src/search-index.js` 与 `test/searchidxasync.mjs` 与 C7 版本完全相同. C8 未改动本修复涉及的两个文件.

## 2. 源码与测试核对 [读码]

- `src/search-index.js`:
  - 模块内 `saveQueues` (Map) 与 `serializeSave(key, task)`: `prev = saveQueues.get(key) || Promise.resolve()`; `run = prev.then(task, task)`; `tail = run.then(() => undefined, () => undefined)`; `saveQueues.set(key, tail)`; `tail.then(() => { if (saveQueues.get(key) === tail) saveQueues.delete(key); })`; 返回 `run`.
  - `saveIndexFile(file, map, opts)`: `tmpFile = o.tmpFile || (file + '.tmp')`; `key = path.resolve(tmpFile)`; 返回 `serializeSave(key, () => saveIndexFileInner(file, map, o, tmpFile))`. 原函数体移入 `async function saveIndexFileInner(file, map, o, tmpFile)`, 写入, 中止清理与提交逻辑未改.
  - D3 保护保持不变: 写入并 close 后, 若 `shouldAbort()` 为真则清理 tmp 并返回 `{ ok:false, aborted:true }`; 否则立即同步 `renameSync(tmpFile, file)` (默认 `fs.renameSync`, 可注入), 检查与覆盖之间无 await. `catch` 中关闭句柄, 清理 tmp, 返回 `{ ok:false, error }`, 不动旧目标文件.
- `test/searchidxasync.mjs` 第 2b 节: 两个 8000 条不同 Map (`aaa/` 与 `bbb/`), 同一显式 `tmpFile`, `Promise.all` 并发调用, 4 条断言: 两者均 ok, 无 tmp 残留, 最终 `loadIndexFile` 为单个完整快照, 按调用顺序后一次 (`bbb/`) 为最终文件.
- 调用点 `git grep`: 生产代码只有 `src/search-service.js` 的 `saveSearchIdx` 调用 `saveIndexFile(SEARCH_IDX_FILE, map, { prefix, tmpFile: SEARCH_IDX_FILE + '.tmp', yieldMs, shouldAbort })`; 每次均使用同一字面表达式拼接的绝对路径, 解析后的队列键一致. `loadSearchIdx` 只调用 `loadIndexFile`, 不入保存队列.

## 3. 实跑检查与回归 [实测]

环境: Windows, Node v26.15.0.

| 命令 | 结果 | 退出码 |
| --- | --- | --- |
| `node --check src/search-index.js` | 无输出 | 0 |
| `node --check test/searchidxasync.mjs` | 无输出 | 0 |
| `node test/searchidxasync.mjs` | `searchidxasync: 88 通过 / 0 失败`, 耗时约 6s, 含 2b 节 4 条断言与 D1/D2/D3 回归 | 0 |
| `node test/searchservice.mjs` | `searchservice: 71 通过 / 0 失败` | 0 |
| `node test/q10rss.mjs` | `7 通过 / 0 失败` | 0 |
| `node test/fwlint.mjs` (写本结论前) | `fwlint 696 文件, 零全角` (C8 新增 `src/mkv-parse.js` 后为 696) | 0 |

## 4. 独立并发探针 [实测]

探针脚本写在 `%TEMP%\ls-n1-verify-probe.cjs` (仓库外), 直接 `require` 仓库 `src/search-index.js`, 所有数据文件建在 `%TEMP%\ls-n1-verify-*` 临时目录并在结束时删除. 运行: `node "$env:TEMP\ls-n1-verify-probe.cjs"`, 结果 **50 passed / 0 failed**, exit 0. 探针中精确比对使用自写 `sameMap` 检查键集合与每个 `[size, mtime]` 值逐一相等, 不只检查条数.

- 第 1 节 同一显式 `tmpFile`, 调用顺序 A (alpha, 7000 条) 后 B (beta, 9000 条), 连续 3 轮:
  - 每轮 A, B 均 `ok:true` 且 entries 分别为 7000, 9000.
  - 每轮无 tmp 残留.
  - 每轮 `loadIndexFile` 结果与 B 的键和值完全相等 (`eqB:true`, `eqA:false`, keysA=0, keysB=9000, first=`beta/dir0/file_beta_000000.mkv`), 非混合快照.
  - 注入追踪 fsp/renameSync 记录事件顺序, 3 轮一致: A 的 unlink/open/写入/close/rename 在事件索引 0..94; B 的 unlink 在 95, open 在 96, 直至 B close/rename 在 209/210. 即 B 在 A 同步 rename 之后才 unlink/open 同一 tmp, 串行且按调用顺序.
- 第 2 节 反向调用顺序 B 后 A: 两者均 ok (9000 与 7000), 无 tmp, 最终与 A 完全相等 (`eqA:true`), 证明最终文件由调用顺序决定.
- 第 3 节 不显式给 `tmpFile` (默认 `file + '.tmp'`): A 后 B 并发, 两者均 ok, 无默认 tmp 残留, 最终与 B 完全相等.
- 第 4 节 同一 tmp 的两种写法 (`search.idx.tmp` 与 `inner/../search.idx.tmp`): 两者均 ok, 事件顺序 A rename 在索引 94, B open 在 96, 共享同一队列; 最终与 B 完全相等, 无 tmp.
- 第 5 节 故障注入, 前一次中途 abort: 第一份 20000 条 Map 使用每片延迟的注入 fsp, `yieldMs:1`, `chunkBytes:1024`, 12ms 后将 `shouldAbort` 标志置真; 第二个调用 B 紧随其后排队. 结果 r1 `{ok:false, aborted:true, entries:20, bytes:1037}`, entries 远小于 20000, 确认为流中中止; r2 `{ok:true, entries:9000}`; 无 tmp; 最终与 B 完全相等. 随后第三次保存 C (gamma, 2500 条) 仍 ok 且最终为 C, 队列未卡死.
- 第 6 节 故障注入, 前一次在提交点 abort: 小 Map 40 条, `shouldAbort` 恒真, 注入的 renameSync 调用计数 0; 排队的 B 仍 ok (9000 条), 无 tmp, 最终与 B 完全相等.
- 第 7 节 故障注入, 前一次 IO 或提交抛错:
  - 注入 fsp 的 open 抛 `injected open failure`: r1 `{ok:false, error:"injected open failure"}`, 排队的 B 仍 ok (9000 条), 最终与 B 完全相等, 无 tmp.
  - 注入 `renameSync` 抛 `injected rename failure`: r1 `{ok:false, error:"injected rename failure"}`, rename 调用 1 次; 排队的 C 仍 ok (2500 条); 最终文件恰为 C (2500 条, 全部 `gamma/` 键), 无 tmp.
- 第 8 节 task 返回 rejected promise / 内部抛错: 第一次调用传 `prefix` 为 `toString()` 抛 `injected task rejection` 的对象, `String(o.prefix || '')` 在 async 内部抛错使返回的 `run` Promise reject; `Promise.allSettled` 结果为第一个 rejected (原因 `injected task rejection`), 第二个 fulfilled `{ok:true, entries:9000}`; 最终与 B 完全相等, 无 tmp; 后续保存 C 仍 ok 且最终为 C. 说明 `tail` 吞掉 rejection 后队列继续前进, 无永久卡死.
- 第 9 节 两个不同 tmp 路径并发互不阻塞: 第一个 key 的保存用延迟 500ms 才 open 的注入 fsp (Map S 180 条); 随后在另一路径正常保存 Map F 240 条. 快者 `fastMs:0`, 完成时慢者仍 pending (`slowWasPending:true`); 两者均 ok 且各自文件与 S/F 完全相等, 无 tmp 残留. 说明队列按 tmp 路径隔离, 不存在全局串行.
- 第 10 节 边界探查 (附注, 不作为失败门禁):
  - 畸形 opts getter 抛错: `saveIndexFile(file, map, { get tmpFile() { throw ... } })` 同步抛出 `opts getter boom` (见第 6 节).
  - 同一目标文件使用两个不同 tmp 名 (`same.idx.tmpA` 与 `same.idx.tmpB`): 两者均 ok, 最终与 B 完全相等 (单个完整快照, 非混合); 但两个键不同, 不保证按调用顺序, 只保证每次 rename 原子.
  - Windows 大小写别名: 同一目录下 `case.idx.tmp` 与 `CASE.IDX.TMP` 在 NTFS 是同一文件, 但 `path.resolve` 不折叠大小写, 3/3 轮 A `ok:true` 而 B `ok:false` 且 `error.code=ENOENT`, 最终为完整 A (keysA=7000, keysB=0), 无 tmp 残留. 即大小写不同的同一文件别名未被串行化, 仍可复现原竞态.
- 第 11 节 旧版对照 (只读 git 历史): `git show ebe7acd^:src/search-index.js` 导出到临时目录 require (8456 字节, 源码不含 `serializeSave`). 用同一 7000/9000 条 Map 与同一显式 tmp 并发保存 4 轮: 每轮 A `ok:true` (entries=7000), B `ok:false`, `error.code=ENOENT` (entries=9000), 无 tmp 残留. 4 轮最终 `loadIndexFile` 均为完整 B (9000 条, eqB:true, keysA=0), 我这次未复现 report 12.3 所述 7982 条混合快照; 原缺陷的 ENOENT rename 失败每轮均稳定复现, 足以确认旧版存在竞态且 C7 后消失.

## 5. 门禁 p 日志与文档数字核对 [实测-日志核对]

- `docs/work/T-20261218-08/gate-full-2026-12-20p.log` 以 UTF-16LE 解码 (Node StreamReader Unicode) 成功, 127958 字节, 文件 CreationTime 2026-12-20 12:58:58, LastWriteTime 2026-12-20 13:20:17, 与 report/status 所记 12:58:58-13:20:17 一致 (整轮 21m19s / 1279s).
- 日志实际行: `[gate] node 26.15.0`; quick-static `COUNTS selected=9 passed=9 failed=0 skipped=0`, `[gate] quick-static ok 4.7s`; doc `COUNTS selected=6 passed=6 failed=0 skipped=0`, `[gate] doc ok 4.0s`; `[gate] package-smoke ok 17.5s`, 内含 `##LS_RESULT## {"suite":"packagesmoke","status":"passed","reason":"","passed":46,"failed":0,"skipped":0,"total":46}`; iso-full `COUNTS selected=92 passed=91 failed=0 skipped=1`, `[gate] iso-full ok 1253.1s`; `[gate] done failed=0`.
- 日志中相关套件: p1check `[skip] ... 跳过` (runall 输出 `[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)`, 为唯一 skipped); q06routes `948 通过 / 0 失败`; q10ui `13 通过 / 0 失败`; logqueue `101 通过 / 0 失败`; searchidxasync `88 通过 / 0 失败` (6.1s); searchservice `71 通过 / 0 失败`; fwlint `695 文件, 零全角`.
- 与 report 12.3, `docs/work/T-20261218-13/status.md`, `docs/work/T-20261218-03/current-summary.md`, `docs/work/T-20261218-03/status.md` 记录逐项一致. q10rss 不在 runall 套件列表内, 文档只把它记为单独实跑 7/0; 本轮我单独运行 q10rss 也是 7/0, 未发现把 q10rss 写成门禁内套件.
- 说明: 门禁 p 日志本身最后一行是 `[gate] done failed=0`, 没有打印 `exit 0` 字样; 退出码 0 来自 gate 结果与文档记录, 本轮未重跑完整 gate (耗时约 21 分钟), 也未联网查询 GitHub Actions run 50585464839/50585670766, CI success 属 `[文档]`.

## 6. 文档现状与残留范围核对 [读码 + 数据核对]

- `docs/current/CONFLICTS.md` C-32 状态列当前为 `open (Q-10 E1-E4 可执行项与 E5 整体验收已 accepted with notes; N1 固定 tmp 并发保存已修复; 剩余为环境受限项与低风险加固项, 待书面接受残余范围后再议 fixed)`, 保持 open 正确; 处置列明确 `N1 ... 已在 P6 续做修复关闭, 见本格末段`.
- `docs/ops/CAPACITY.md` 第 6 节如实列出: 慢盘/网络盘模拟未做; 真实 512 MB 内存注入未做 (仅低阈值 env `q10rss` 覆盖 action 路径); 长时多路并发解码/转码未做 (仅 2 路 0.3 秒短 remux); `listSingle` 同步 readdir (7813 文件约 734ms, 100k 场景 108ms); 搜索 O(n) 全表 (1M 约 38ms/次); err 通道与 drainThen 极端慢盘限制; `loadIndexFile` 峰值内存未采样; 并注明 N1 已在 P6 续做修复及修复前后表现.
- `docs/work/T-20261218-13/report.md` 12.3, `docs/work/T-20261218-13/status.md`, `docs/work/T-20261218-03/current-summary.md`, `docs/work/T-20261218-03/status.md` P6 续做 round 11 记录均注明 N1 修复, C-32 保持 open, 并列慢盘/网络盘, 真实 512MB 注入, 长时多路解码/转码, listSingle, 搜索 O(n), load 峰值内存采样等残留. 未发现把未做项写成已做或把 Q-10 写成全部完成.

## 7. 发现的问题, 附注与未验证范围

阻塞性产品缺陷: 无.

附注 (不阻塞接受):

| 编号 | 级别 | 位置 | 说明与建议 |
| --- | --- | --- | --- |
| V-N1 | 文档陈旧 (current 契约) | `docs/current/ARCHITECTURE.md` 第 46 行 `src/search-index.js` 条目末尾 | 仍写 `残留: 固定 file+'.tmp' 使同一目标的并发保存未互斥 (verdict-p4 附注 N1, 低风险, 后续可改唯一 tmp 或保存互斥).` C7 未改该文件, 与 N1 已修复矛盾. 同条目还保留 P5 前的 `server.js 侧 loadSearchIdx/... 均为 async` 等旧所有权表述. 建议把残留句改为已按路径串行化及仍需注意的别名边界, 并同步所有权表述. |
| V-N2 | 文档措辞 | `docs/ops/CAPACITY.md` 第 92 行 | 句首仍写 `saveIndexFile 同临时路径并发保存未互斥 (verdict-p4 附注 N1) 已在 P6 续做修复`. 整句语义是已修复, 但 "未互斥" 与 "已修复" 同句易被 grep 误读; 建议改为 `曾未互斥, 已于 P6 续做修复`. |
| V-N3 | 历史记录易误读 | `docs/work/T-20261218-03/status.md` 第 114 行 | C6 收口记录仍列 `saveIndexFile 固定 tmp 并发保存未互斥 (N1)` 为未做余量; 其后 round 11 记录 (第 116-120 行) 已写修复. 属按时间追加的历史段, 建议在该行标注已被 round 11 修复, 或保持现状但读者需按时间顺序读. |
| V-N4 | 边界, Windows 路径别名 | `src/search-index.js` `serializeSave` 键 `path.resolve(tmpFile)` | `path.resolve` 只规范化 `.`/`..` 等写法, 不折叠大小写, 8.3 短名, 符号链接/junction. 实测 Windows 上同一 tmp 的大小写别名 (`case.idx.tmp` 与 `CASE.IDX.TMP`) 不共享队列, 3/3 轮后一次保存 rename ENOENT (最终仍是完整 A). 当前生产调用固定传同一字面 `SEARCH_IDX_FILE + '.tmp'`, 不受影响; 若未来调用方可能用不同拼写, 建议在 win32 下对 key 做大小写折叠或用真实路径. |
| V-N5 | 边界, API 同步抛错 | `src/search-index.js` `saveIndexFile` | 由 async 函数改为普通函数后, 入队前的参数访问错误 (如 opts 的 getter 抛错, `tmpFile` 非字符串使 `path.resolve` 抛 TypeError) 会同步抛出, 而旧版会返回 rejected promise. 现有调用点均传普通对象与字符串路径, 不受影响; 测试或外部调用方若依赖 Promise 语义需注意. 队列内的 task 抛错/返回 rejected promise 则仍由返回的 Promise reject, 且 tail 保证后续任务继续 (第 4 节第 8 项实测). |
| V-N6 | 边界, 不同 tmp 名同一目标 | `serializeSave` 按 tmp 路径而非目标 `file` 键控 | 两个调用对同一目标文件传不同 `tmpFile` 时不串行; 实测两者均 ok 且最终为单个完整快照, 但最终内容取决于完成顺序而非调用顺序. 生产统一使用固定 `file + '.tmp'` 不受影响; 若将来改唯一 tmp, 需另行保证同一目标文件的提交顺序/所有权. |
| V-N7 | 设计取舍, 无超时 | `serializeSave` 队列 | 同键排队只按前一个 Promise settle 推进, 排队期间不检查 `shouldAbort`, 无超时; 若前一次保存因极端慢盘长期挂起, 后续同键保存会一直等待 (不阻塞事件循环, 但 Promise 不返回). 这是串行化的预期代价, 本轮未在真实 server 或慢盘条件下复现, 仅读码与直接模块注入延迟推知 (前者 `[读码]`, 后者 `[实测]` 慢者 pending 时快者不受影响). |

已审查但未发现问题的 `serializeSave` 行为 [读码 + 实测]:

- 队列尾自清理: `tail` 对 `run` 的 fulfillment 与 rejection 都归一为 resolved `undefined`; 每个 `tail.then` 清理仅在 `saveQueues.get(key) === tail` 时删除. 链式调用时旧 tail 的清理因 map 已指向新 tail 而跳过, 最后一个 tail settle 后删除, 不残留每文件状态. 本轮未直接读取模块私有 Map 或用长时间堆采样证明零内存增长, 属 `[读码]`.
- 返回给调用方的 `run` 独立反映该次保存的 ok/aborted/error 或 rejection; 内部 `tail` 处理 rejection 不会造成自身 unhandled rejection, 但调用方必须处理返回的 `run`.

未验证范围 (如实列出):

- 未重跑完整 gate 与未查询 GitHub Actions; 仅核对磁盘上 UTF-16LE 门禁 p 日志内容与文件时间, 以及单独运行 searchidxasync/searchservice/q10rss/fwlint.
- 未在真实 server 进程内制造"旧保存挂起时 reindex 且新扫描抢先保存"的服务端级重叠保存; 本轮为直接 `require` 模块的确定性并发与故障注入探针, 与 N1 原复验方式一致.
- 未做慢盘/网络盘模拟, 真实 512MB 内存注入, 长时多路解码/转码, listSingle 异步化, 搜索 O(n) 优化, `loadIndexFile` 峰值内存采样; 这些仍是 C-32 open 的残余范围.
- 未做长时间运行下的内存泄漏定量测量; 队列自清理只依据源码逻辑与并发顺序行为.

## 8. 结论

- C7 对同一 tmp 路径的并发保存串行化修复有效: 独立探针在显式 tmp 与默认 tmp, 正反调用顺序, 规范等价路径写法下均确认两者成功, 无 tmp 残留, 最终文件与后一次调用 Map 的键值完全一致, 事件顺序证明后一次在先前同步 rename 后才开始. 前一调用中途 abort, 提交点 abort, open 失败, renameSync 抛错, task Promise reject 后, 排队或后续保存在同一键上均正常成功, 队列不永久卡死. 不同 tmp 路径并发互不阻塞. 旧版对照稳定复现 rename ENOENT.
- D3 的同步 renameSync 提交保护未改变; searchservice 71/0, q10rss 7/0, searchidxasync 88/0 无回归.
- 文档数字与门禁 p 日志一致, C-32 保持 open 且残余项如实列出; 但 `docs/current/ARCHITECTURE.md` 第 46 行仍保留 N1 未修复的陈旧残留句 (V-N1) 及若干低风险边界附注, 需后续文档清理或在下一次触碰时处理.
- 最终结论: **accepted with notes**. 附注不阻塞 C7 作为 N1 修复的验收; C-32 继续保持 open, Q-10 整体未宣称完成.

## 9. 文件改动声明

- 本轮复验只新建并写入 `docs/work/T-20261218-13/verdict-n1.md` 这一个仓库文件; 未修改任何产品代码, 测试, 其它文档; 未执行 `git add`, `git commit`, `git push`; 未删除仓库内任何文件.
- 独立探针脚本与临时数据均在 `%TEMP%` 下创建并使用后删除, 未写入仓库; 运行结束后已清理临时脚本与目录.
- 写完本文件后运行 `node test/fwlint.mjs` 复核: `fwlint 697 文件, 零全角`, exit 0 (复验前为 696 文件, 新增本 verdict 文件后为 697).
