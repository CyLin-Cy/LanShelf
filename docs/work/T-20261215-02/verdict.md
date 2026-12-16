# T-20261215-02 独立验收结论

任务编号: T-20261215-02

验收者: verifier-02

验收日期: 2026-12-16

复核轮次: 最终只读文档复核

验收结论: [PASS] 接受

## 范围与事实来源

- 本轮复核已读取 `report.md:7-17` 的修订文件列表, `report.md:74-75,118` 的最终计数和说明, `status.md:9,13`, `docs/current/CONFLICTS.md:55-57` 和 `docs/current/ARCHITECTURE.md:72,93` 的相关口径.
- 前几轮已读取任务包和当前 `server.js` 相关调用链并实测. 本轮仅复核上一轮 D5 的文档更正及本验收文件自身的 ASCII 规范; 未改产品, 测试, 契约, 配置或员工报告, 未提交. 未产生仓库内临时产物, 本次文档检查的系统临时日志已清理.

## 本轮实测检查

| 命令 | 结果 |
| --- | --- |
| `node test/fwlint.mjs` | 退出码 0, 299 文件, 零全角 (本验收文件改为最终文字后复跑) |
| `node test/runall.mjs --only=doc` | 退出码 0, SUMMARY 6/6 通过; commentlint 5 处在基线 32 内, fwlint 299 文件 |
| `git diff --check` | 退出码 0, 无输出 |

## D5 闭合与实际文档口径

- [report.md:11](E:/LanShelf/docs/work/T-20261215-02/report.md#L11) 已改为 "`test/p0-gate.mjs`: 独立复核回归, 共 54 个通过项 (含夹具与实例启动 OK), 覆盖直接播放准入, 命中已有缓存及全部显式踢出入口." 该条目与 [report.md:75](E:/LanShelf/docs/work/T-20261215-02/report.md#L75) 的 D2 20 条加 D1 34 条等于 54 通过 / 0 失败一致.
- `report.md:11` 的 54 包含夹具与实例启动 OK, 不再把 54 写成纯业务断言数. `report.md:67-71` 仍保留 `p0fix` 原始分段 11 / 13 / 21 / 27 / 3 共 75 以及首段后 4 条归属 P0-5 的说明; `report.md:75` 与 `118` 仍写 `p0-gate` 54 通过 / 0 失败.
- 已在 `report.md`, `status.md`, `docs/current/CONFLICTS.md`, `docs/current/ARCHITECTURE.md` 搜索 `p0-gate`, `p0gate`, `48 条`, `54 个`, `54 条`, `54 通过`, `20 条`, `34 条`. 未再发现 `p0-gate` 旧计数 48 的残留; 其他文件指的是 `runall` 的测试登记和 P0 修复说明, 与当前报告一致.
- 本验收文件上一轮曾有 U+3001, 已在本轮逐处替换为 ASCII 逗号和分号. `node test/fwlint.mjs` 与本文件单独空白检查均通过.

## 前序功能复核证据回顾

- 第三轮轮次实测: `node test/p0-gate.mjs` 54 通过 / 0 失败, D2 段 20 (含新增超占缓存命中的 6 条), D1 段 34, 均含夹具与实例启动 OK. `node test/p0fix.mjs` 75 通过 / 0 失败, 原始分段 11 / 13 / 21 / 27 / 3.
- D4 已闭合: 独立临时实例探针以 `PLAY_CACHE_MAX=1GB` 起服务, 网页设 `unlimited` 后接口回报受环境变量限制的 `capLimit=1073741824`. 已缓存 tiny 短片时直接 `/api/play` 返回 200 和 4822 字节有效媒体, `/api/play/status` 返回 `ready:true, converting:false`, 1.1 GB 当前 mtime 的受保护缓存保留, 服务日志中 `已转成可播放的 MP4:tiny.mkv` 次数未增加.
- 当前 `server.js:8002-8012` 先判 `playCacheHit` 与同键 `inFlight`, 仅新任务经过 `admitPlay`; 直接 `/api/play` 的入口前重复准入已移除, `server.js:13124-13133` 保留 `e.refused` 到 507/503 结构化响应, `server.js:7689-7698` 清理后重验实际剩余量并阻止超限 ffmpeg 启动. D1/D2 前轮缺口闭合.
- P0-2 的写盘失败 500 与回滚, P0-4 的监听前全量清理与启动后保护, P0-5 的 Promise 单例与只合并 `lastClean*` 均由第三轮 `p0fix` 75/0 实测及当前代码支撑.

## 验证范围与未独立重跑项

本轮独立实测范围为当前磁盘版本的 `fwlint`, `runall --only=doc`, `git diff --check` 及上述文档审阅. 第三轮独立实测范围为 `p0-gate`, `p0fix`, 独立临时实例探针. 本轮未重跑 `trimplan.mjs`, `admit.mjs`, `admcheck.mjs`, `admsec.mjs`, `capcheck.mjs`, `transcodecheck.mjs`, 默认全量和浏览器组. 员工报告对他们复跑的结果和数字已核对文稿一致性, 不属于本轮逐个重新执行所得; 结论基于当前文档修正, 第三轮当前代码的独立实测和读码.

## 结论

[PASS] 接受. 上一轮唯一剩余的 D5 已闭合, 独立首轮和二轮指出的 D1, D2, D3, D4 均已在前轮和第三轮复核闭合; 当前文档计数, 架构口径与实测一致, `fwlint` 与 doc 套件通过. 五项 P0 修复在任务范围内可结案. 范围外 P1/P2 及默认全量或其他浏览器组未在本任务声明通过; 正式关闭冲突台账的状态由管理者和独立验收确认后自行登记, 本验收不另改文件.
