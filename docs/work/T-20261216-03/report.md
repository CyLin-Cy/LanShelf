# T-20261216-03 员工报告

任务编号: T-20261216-03

对应任务要求: 按 `LanShelf 分阶段整改计划` 第 3 阶段剩余要求提取第一项模块边界 `config-store`, 保持产品行为不变, 补齐回归并同步契约.

## 修改文件

- 新增 `src/config-store.js`: `createConfigStore({ fsImpl, onWritten, log })`, 返回 `writeFileAtomic`, `persistCfgOrThrow`, `sendCfgSaveError`.
- `server.js`: 顶部 `require('./src/config-store')` 并创建 `configStore` (注入 `onWritten: (file) => syncBroadcastForFile(file)` 与 `log: (...a) => log(...a)`); 原 `writeFileAtomic`, `persistCfgOrThrow`, `sendCfgSaveError` 三个函数改为同名薄转发. 其余产品代码未改.
- 新增 `test/configstore.mjs`: 14 组, 48 通过 / 0 失败.
- `test/runall.mjs`: 只新增 `configstore` 登记 (`groupOnly: true`).
- `test/docacheck.mjs`: 临时 `appDir` 额外 `fs.cpSync(ROOT/src, appDir/src)` (1 行), 使注入埋点的 server.js 副本能 require 新模块.
- `test/trayhealthcheck.mjs`: 临时 `app` 额外复制 `src/` (1 行 + 1 行注释), 使托盘副本能 require 新模块.
- `test/commentlint.mjs`: `CODE_FILES` 追加 `src/` 下 `.js/.mjs` 文件, 让新模块进入注释检查.
- `docs/current/ARCHITECTURE.md` 第 3 节与 `docs/current/CONFLICTS.md` 追加 M-1 记录.
- `backup/rollback-T-20261216-03/`: 新增 7 份提取前快照与 `MANIFEST.json`.
- 本任务 `brief.md`, `report.md`.

未改: 归一化规则, HTTP 状态码, 日志文案, 写盘时机, 任何路由或业务函数体, 既有 P0/P1-1/cachecheck 测试断言, `public/`, `tray.ps1`, `tools/`, `package.json`, 真实 `config/` 与缓存. 未执行 `git add`, `git commit`, `git push`.

## 实现要点

- 模块零第三方依赖, 只 require `fs`. 不引用 `syncBroadcastForFile`, `FILE_SYNC_KEYS`, `broadcastInvalidate`, `log` 等 `server.js` 私有符号; 全部由 `createConfigStore` 注入.
- `writeFileAtomic(file, body)`: `writeFileSync(file + '.tmp', body, 'utf8')` -> `renameSync(tmp, file)`; 任一步失败时 `unlinkSync(tmp)` 尽力清理且不覆盖原始错误; 成功后调用 `onWritten(file)` 广播, 广播抛错仅记 `sync commit error: <msg>` 到注入的日志. 与提取前逐语句等价.
- `persistCfgOrThrow(label, writer, cfg)`: 成功直接返回 `undefined`; 失败记 `写入 <label> 失败: <msg>` 到注入日志, 抛 `Error` 带 `httpStatus = 500`, `httpMessage = msg`. 与提取前等价.
- `sendCfgSaveError(res, e, sendError)`: `e.httpStatus` 为整数时调用注入的 `sendError(res, e.httpStatus, e.httpMessage || '配置写入失败')`, 否则原样抛出 `e`. `server.js` 薄转发时传入自身的 `sendError`.
- 广播与日志注入使用箭头函数延迟求值, 不触碰 TDZ: `writeFileAtomic` 被顶层配置函数在模块加载期调用时, 仍由 `server.js` 内已初始化的 `log`/广播实现处理; `syncBroadcastForFile` 在 `FILE_SYNC_KEYS` 初始化前调用时会由 `onWritten` 内部 try/catch 记日志 (与提取前一致).

## 实际执行的检查 [实测]

```text
node test/configstore.mjs
  48 通过 / 0 失败 (原子写成功/写失败清理/rename 失败清理/清理失败不覆盖原始错误/广播失败不影响写盘/无回调/持久化成功与失败包装/非 Error 抛出值/保存错误响应三分支/真实临时目录 EISDIR 注入与恢复/模块独立性)
node test/runall.mjs --only=p0gate,p0fix,p1lock,configstore
  p0fix 75 通过 / 0 失败; p0gate 54 通过 / 0 失败; p1lock 52 通过 / 0 失败; configstore 48 通过 / 0 失败; SUMMARY 4/4 通过, 1m10s, 退出码 0
node test/docacheck.mjs
  通过 36 条, 失败 0 条 (临时 appDir 带 src/ 启动成功并完成埋点)
node test/trayhealthcheck.mjs
  通过 36 条, 失败 0 条 (临时 app 带 src/, 托盘真机链路与健康重启通过)
node test/admcheck.mjs
  66 通过 / 0 失败
node test/admsec.mjs
  212 通过 / 0 失败
node test/synclive.mjs
  通过 120 / 失败 0 (FILE_SYNC_KEYS 解析仍成立)
node test/versionlint.mjs
  [ok] versionlint 1.10.1 (两处定义一致)
node test/changeloglint.mjs
  [ok] changeloglint 4 项通过, 0 处违规
node test/cachecheck.mjs
  98 通过 / 0 失败
node test/trimplan.mjs
  51 通过 / 0 失败
node test/admit.mjs
  21 通过 / 0 失败
node test/capcheck.mjs
  通过 26 / 失败 0
node test/shutdowncheck.mjs
  通过 46 条, 失败 0 条
node test/fwlint.mjs
  [ok] fwlint 316 文件, 零全角
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s; commentlint 违规 5 处 (基线 32, 含 src/config-store.js)
git diff --check
  退出 0, 无输出
```

## 回滚方法

提取前快照在 `backup/rollback-T-20261216-03/` (`MANIFEST.json` 记录哈希). 回滚: 用快照覆盖 `server.js`, `test/runall.mjs`, `test/docacheck.mjs`, `test/trayhealthcheck.mjs`, `test/commentlint.mjs`, `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md`; 删除 `src/config-store.js`, `test/configstore.mjs`; 若 `src/` 为空则删除该目录; 校验 `server.js` SHA-256 回到 `C5778D6E1EBBE8AA8E93E31D05CF13CAA5A9DE026BE0F866A9349E1E656E9CFC`. 未对真实工作区执行回滚.

## 未解决事项与边界

- 本任务只提取 `config-store` 第一项. 原计划第 3 阶段其余三项 `session-store`, `cache-policy`, `task-registry` 未开始, 归一化与配置读取/缓存提交仍留在 `server.js`, 待后续逐项任务处理.
- `test/p0fix.mjs` 未改 (其抽取的函数不涉及被迁移实现).
- 默认全量, 浏览器组与 `transcodecheck` 未复跑.
- 任务状态与验收由独立验收者复核后由管理者结案.
