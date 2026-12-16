# T-20261216-06 任务包

状态: current

## 任务编号

T-20261216-06

## 目标

修复 T-20261216-05 验收暴露的两类既有测试问题, 不改产品代码: (a) `test/transcodecheck.mjs` 第 9 节 "没装 ffmpeg" 用与首实例相同的 `LANSHELF_DATA` 另起第二实例, 被 P1-1 单实例锁拒绝 (期望启动并回 501), 实际 68/1; (b) `admit.mjs`, `refusecard.mjs`, `transcodecheck.mjs` 未设置 `LANSHELF_LOG_DIR` (admit/refusecard 也未设 `LOCALAPPDATA`), 运行可能向真实 `logs/` 写入. 修正夹具与隔离后复跑相关套件, 确认真实 logs/ 与 config/ 不变.

## 背景摘要

见 `docs/work/T-20261216-05/verdict.md` D2 (transcodecheck 68/1, 第 9 节被 P1-1 锁拒绝) 与 D1 (verifier 探针漏设 LANSHELF_LOG_DIR 写真实审计, 管理者已恢复) 与 `manager-close.md` 后续事项. P1-1 锁行为已验收, 不因测试改动.

## 允许修改的文件

- `test/transcodecheck.mjs` (第 9 节第二实例独立 `DATA` 与日志目录)
- `test/admit.mjs`, `test/refusecard.mjs` (仅子进程 env 增加临时 `LANSHELF_LOG_DIR`/`LOCALAPPDATA`)
- `docs/current/CONFLICTS.md` (追加本任务记录)
- `docs/work/T-20261216-06/` (任务文档)
- `backup/rollback-T-20261216-06/` (只新增基线)

## 只读范围

- `server.js`, `src/`, 其他既有测试, `public/`, `tray.ps1`, `tools/`, `package.json`, 真实 `config/`, 真实日志, 真实缓存, 运行中服务 PID 10724 与 16420.

## 明确排除的事项

- 不改 `server.js` 或任何产品代码, 不改 P1-1 锁行为; 不改其他测试; 不改既有断言或放宽.
- 不执行 `git add`, `git commit`, `git push`; 不写真实 logs/, config/, 缓存; 不杀运行中进程; 不写调试凭据.

## 已知候选事实(修改前须按当前磁盘复核)

- `[读码]` `transcodecheck.mjs` `startServer(port, extraEnv)` 设置 `PORT`, `LOCALAPPDATA: LAPPDATA`, `LANSHELF_DATA: DATA`, `LANSHELF_CACHE: CACHE`, `BROWSE_ROOT: MEDIA`, 未设 `LANSHELF_LOG_DIR`; 第 9 节 `bare` 同样未设 `LANSHELF_LOG_DIR` 且 `LANSHELF_DATA: DATA` (与首实例相同). 首实例仍在运行, 故 P1-1 锁拒绝 `bare`.
- `[读码]` `admit.mjs` 第 181-185 行与 `refusecard.mjs` 第 84-88 行 env 只有 `LANSHELF_DATA`, `LANSHELF_CACHE`, `PORT`, `PLAY_CACHE_MAX`; `OUT` 分别是 `%TEMP%\lanshelf-admit` 与 `%TEMP%\lanshelf-refusecard`, `finally` 删除 `OUT` (admit) / refusecard 结束清理.
- `[实测]` 当前真实 `logs/admin-audit.log` 18212 字节, mtimeUtc 2026-12-15T18:06:59.1923279Z, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266 字节 mtime 2026-12-15T02:11:02.0931958Z; `server.err.log` 0; `tray.log` 131826; `server.out.log` 由 PID 16420 轮询持续增长. 基线记录在 `backup/rollback-T-20261216-06/real-logs-before.txt`.

## 验收标准

1. `node test/transcodecheck.mjs` 退出码 0, 失败 0 (预期 131 通过), 第 9 节真实启动无 ffmpeg 第二实例并验证 `remux:false`, 状态接口报需要 ffmpeg, `/api/play` 501, `.mkv`/`.avi` 时长可读; 首实例与第二实例使用不同 `LANSHELF_DATA`, 产品 P1-1 锁未被削弱.
2. `test/admit.mjs`, `test/refusecard.mjs`, `test/transcodecheck.mjs` 的子进程 env 均设置临时 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA`; 运行后真实 `logs/` 各文件长度与 mtime 不变 (admin-audit.log 哈希仍 `C6E29767...A41C`), 真实 `config/` 不变, 不新增真实日志文件.
3. 既有断言与用例未删减或放宽; `admit` 21/0, `refusecard` 88/0, `transcodecheck` 131/0 复跑通过; `p0fix`, `p0-gate`, `p1lock` 仍通过.
4. `fwlint`, `runall --only=doc`, `git diff --check` 通过; 测试临时目录与子进程清理干净.
5. 更新 `CONFLICTS.md` 与 `report.md`; 独立验收者复核 `[PASS]`.

## 检查命令

```text
node test/transcodecheck.mjs
node test/admit.mjs
node test/refusecard.mjs
node test/p0fix.mjs
node test/p0-gate.mjs
node test/p1lock.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
git diff --check
```

## 证据要求

- `[实测]` 记录命令, 退出码, 通过/失败条数; 运行前后真实 logs/ 与 config/ 状态对比.

## 基线提交或基线哈希

HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; `backup/rollback-T-20261216-06/MANIFEST.json` 记录 6 份快照哈希 (`transcodecheck.mjs` `1F2D18D6...`, `admit.mjs` `0845B04B...`, `refusecard.mjs` `896045A0...` 等).
