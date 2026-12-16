# T-20261216-06 员工报告

任务编号: T-20261216-06

对应任务要求: 修复 `transcodecheck.mjs` 第 9 节第二实例与首实例共用 DATA 被 P1-1 锁拒绝的夹具问题, 并为 `admit.mjs`, `refusecard.mjs`, `transcodecheck.mjs` 补齐日志/令牌目录隔离; 不改产品代码.

## 修改文件

- `test/transcodecheck.mjs`: 新增 `const LOGS = path.join(tmp, 'logs')`; `startServer` env 增加 `LANSHELF_LOG_DIR: LOGS`; 第 9 节 `bare` 实例改用独立 `DATA2 = path.join(tmp, 'data-bare')` (新建目录并复制 `DATA/thumbs.json` 保留 `transcoder:software` 等设置), env 增加 `LANSHELF_LOG_DIR: LOGS`. 断言与用例未改.
- `test/admit.mjs`: 子进程 env 增加 `LANSHELF_LOG_DIR: path.join(OUT, 'logs')` 与 `LOCALAPPDATA: path.join(OUT, 'localappdata')`. (该文件相对 HEAD 的 diff 还含 T-20261216-05 的 `sliceFn` 来源适配, 已在 T-05 验收.)
- `test/refusecard.mjs`: 子进程 env 增加 `LANSHELF_LOG_DIR: path.join(OUT, 'logs')` 与 `LOCALAPPDATA: path.join(OUT, 'localappdata')`.
- `docs/current/CONFLICTS.md`: 追加 C-21 记录.
- `backup/rollback-T-20261216-06/`: 6 份快照, `MANIFEST.json`, `real-logs-before.txt`.
- 本任务 `brief.md`, `report.md`.

未改: `server.js`, `src/`, 其他测试, `public/`, `tray.ps1`, `tools/`, `package.json`, 真实 `config/`, 真实日志, 真实缓存. 未执行 `git add`, `git commit`, `git push`.

## 根因与修复

- `[读码]` `transcodecheck.mjs` 首实例用 `LANSHELF_DATA: DATA` 启动后仍在运行; 第 9 节 `bare` 也用 `LANSHELF_DATA: DATA` 启动第二个实例. T-20261216-01 P1-1 起同一解析数据目录只允许一个实例, 第二实例按设计 exit 1 拒绝启动, 于是第 9 节等待 `/api/config` 超时抛错, 失败 1 条. 修复: `bare` 改用独立临时 `DATA2`, 从 `DATA` 复制 `thumbs.json` (保留转码器等夹具设置), folders 由 `BROWSE_ROOT: MEDIA` 自动生成. P1-1 锁行为未动, 首实例与第二实例仍可同时在线 (不同 DATA 不同端口), 第 9 节继续真实验证无 ffmpeg 时 `remux:false`, 状态接口报需要 ffmpeg, `/api/play` 501, `.mkv`/`.avi` 头读时长.
- `[读码]` `admit.mjs`, `refusecard.mjs`, `transcodecheck.mjs` 子进程 env 原未设 `LANSHELF_LOG_DIR`; server.js 在未设置时 `LOG_DIR` 回退到程序目录 `logs/`, `adminAudit` 写 `logs/admin-audit.log`. `admit`/`refusecard` 还未设 `LOCALAPPDATA`, 令牌目录回落到真实用户目录. 修复: 三者 env 均指向各自临时目录的 `logs` 与 `localappdata`, 随测试临时目录清理.

## 实际执行的检查 [实测]

```text
node test/transcodecheck.mjs
  transcodecheck: 通过 131 条, 失败 0 条, 退出码 0 (第 9 节 "没装 ffmpeg" 全部通过, 含 /api/play 501)
node test/admit.mjs
  21 通过 / 0 失败
node test/refusecard.mjs
  88 通过 / 0 失败
node test/p0fix.mjs
  75 通过 / 0 失败
node test/p0-gate.mjs
  54 通过 / 0 失败
node test/p1lock.mjs
  52 通过 / 0 失败
node test/fwlint.mjs
  [ok] fwlint 335 文件, 零全角
git diff --check
  退出 0, 无输出
```

真实数据核对 (运行 transcodecheck / admit / refusecard 前后):

```text
admin-audit.log|18212|2026-12-15T18:06:59.1923279Z   SHA-256 C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C (与运行前一致)
server.diag.log|175266|2026-12-15T02:11:02.0931958Z  (未变)
server.err.log|0|2026-12-15T02:08:33.0859056Z        (未变)
server.out.log|104593|2026-12-15T20:10:16.0099471Z   (未变; 该文件由原有 PID 16420 轮询写入, 运行测试期间未增长)
tray.log|131826|2026-12-15T02:08:34.2199869Z         (未变)
```

- `config/` 未改; 运行后 `%TEMP%` 无 `fb-transcode-*`, `lanshelf-admit`, `lanshelf-refusecard` 残留; 仅原有 node 进程 10724 与 16420 存活.
- 改动前 `transcodecheck` 失败项: 第 9 节 "无 ffmpeg 实例没起来" (bare 被 P1-1 锁拒绝, 日志含 `拒绝启动: 数据目录 ... 已有另一个 LanShelf 实例在运行`), 由 verifier-07 在 T-05 验收中记录 (68/1). 本次未重跑修复前版本, 修复后 131/0.

## 回滚方法

提取前快照在 `backup/rollback-T-20261216-06/` (`MANIFEST.json` 记录哈希). 回滚: 用快照覆盖 `test/transcodecheck.mjs`, `test/admit.mjs`, `test/refusecard.mjs`, `docs/current/CONFLICTS.md`; 删除本任务文档新增. 未对真实工作区执行回滚.

## 未解决事项与边界

- 本次仅修复 T-05 验收指出的 `transcodecheck` 第 9 节与三支测试的日志/令牌隔离. 其他未设 `LANSHELF_LOG_DIR` 的既有测试 (如 `channels`, `gzipcheck`, `playcancel`, `perfcheck` 等, 由 grep 列为未设置) 未在本任务逐一处理, 待后续任务评估其是否实际写审计.
- 默认全量, 浏览器组与其他未列测试未复跑.
- 任务状态与验收由独立验收者复核后由管理者结案.
