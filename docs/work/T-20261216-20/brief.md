# T-20261216-20 任务包

状态: current

## 任务编号

T-20261216-20

## 目标

按 `D-20261216-02` 第 5.2 节第 5 步, 完成同步总线脱离 `SP` 的最后一步并同步清理旧名字:

1. 删除 `public/index.html` 中 `SP` 字面量内的 `sync: SyncBus,` 兼容别名, 总线状态只由顶层 `const SyncBus` 持有.
2. 清理 `public/index.html` 注释中 5 处 `SP.sync` 字样, 改为当前生效的名字 `SyncBus` 或现状描述.
3. 同步更新依赖 `SP.sync.*` 的测试 (EV /injected JS/源码正则/说明注释), 统一经顶层 `SyncBus` 读取.
4. 同步更新当前契约文档, 实施记录, 测试说明与 `PROJECT-MAP.md` (重新生成).

不新增或删除顶层函数; `SyncBus` 14 子字段的名字与默认值不变; 运行时总线行为零变化.

## 背景摘要

T-20261216-14 把 14 子字段从 `SP` 字面量迁到 `const SyncBus`; T-20261216-15 把代码层 93 处访问改名为 `SyncBus`, 并在 `SP` 内留下 `sync: SyncBus,` 兼容别名; T-20261216-18/19 完成 `SyncWiring` 与 `SyncGate` 注入. 当前 (T-20 改动前) `public/index.html` 中 `SP.sync` 字样只剩 5 处注释 (SyncBus 头部 T-14 注释 2 处, 总线标题 1 处, `spSyncFrozen` 说明 1 处, `spSyncScheduleRetry` 上方说明 1 处), 代码层 0 处; `sync: SyncBus,` 1 处.

注意: `SyncBus` 与 `SP` 都是主脚本顶层 `const`, 在浏览器页面全局词法环境中可由 CDP `Runtime.evaluate` 以裸标识符 `SyncBus` 读取, 但不能写成 `window.SyncBus` (不是 window 属性). 测试的 EV 字符串改为裸 `SyncBus.*`.

## 允许修改的文件

- `public/index.html` (删除 `sync: SyncBus,` 行; 清理 5 处注释; 行尾保持 CRLF)
- `server.js` (仅注释 1 处: `SP.sync` -> `SyncBus`)
- `test/synclive.mjs` (14 处 `SP.sync` -> `SyncBus`, 含 1 处文件头注释)
- `test/gracetailcheck.mjs` (13 处)
- `test/logpoll.mjs` (6 处)
- `test/setcheck.mjs` (27 处源码/注释引用 + 6 处转义正则 `SP\\.sync` -> `SyncBus\\.`; 文件保持 CRLF)
- `test/sbauditsrc.mjs` (3 处, 取证工具)
- `test/sbrealtime.mjs` (3 处)
- `test/runall.mjs` (1 处注释 + 新套件登记)
- `test/syncaliascheck.mjs` (新建: 别名已删 / 引用清零 / vm 结构与行为检查)
- `test/README.md` (1 处说明)
- `PROJECT-MAP.md` (由 `node tools/dev/gen-map.mjs` 重新生成, 不手改)
- `docs/current/ARCHITECTURE.md` (第 7 节当前描述与 T-20 记录)
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` (头部实施记录)
- `docs/decisions/D-20261216-03-sync-bus-extraction.md` (头部实施记录)
- `docs/work/T-20261216-20/` 下的 `brief.md`, `status.md`, `report.md`
- `backup/rollback-T-20261216-20/` (回滚快照与 MANIFEST)

## 只读范围

`public/sp-util.js`, `public/parts.json` (预期不变 675), `public/app.css`, `src/`, `tray.ps1`, `tray-supervisor.ps1`, 其余测试与文档; 真实 `config/`, `logs/`, 缓存; PID 10724 与 16420.

## 明确排除的事项

- 不删除或改名 `SyncBus` 的 14 个子字段; 不改 19 个 spec 的 fetch / apply / gate / state.
- 不删除 `SyncGate` / `SyncDom` / `SyncWiring`; 不改 `SP` 其它字段与 `window.SP` 相关测试写法.
- 不恢复或改回既有测试断言语义; 只做 `SP.sync` -> `SyncBus` 等价替换与新套件.
- 不重生成 `public/parts.json` (与 `analyze()` 结果预期一致, 仍 675).
- 不 commit / push; 不杀或重启真实服务; 不写真实 config / logs / cache.

## 做法

1. 建回滚快照 `backup/rollback-T-20261216-20/` 与 MANIFEST (含改动前哈希与 config 8 文件哈希).
2. Node 脚本对 `public/index.html` 做按字节 CRLF 的精确替换: 删除 `  sync: SyncBus,\r\n` 1 处 (仅当出现 1 次); 改写 5 处含 `SP.sync` 的注释行; 完成后核对字节 / SHA / CRLF 行数.
3. 对 `server.js` 与 6 个测试文件做带计数的 `SP.sync` -> `SyncBus` 替换 (保留各自行尾), `setcheck.mjs` 另做 6 处转义正则替换.
4. 新建 `test/syncaliascheck.mjs` 并登记到 `test/runall.mjs` 的 `SUITES`; 更新 `test/README.md`, `ARCHITECTURE.md`, `D-02`, `D-03`.
5. `node tools/dev/gen-map.mjs` 重生成 `PROJECT-MAP.md`, 检查 diff 只含预期标题 / 行数变化.
6. 依次跑静态 / 文档 / 浏览器回归并记录结果; 写入 `report.md`, 交独立验收.

## 验收标准

1. `public/index.html`: `sync: SyncBus,` 0 处; 全文 `SP.sync` 0 处 (含注释与字符串); `const SyncBus = {` 1 处; `const SP = {` 1 处; `SyncBus` 14 键名字 / 键序 / 默认值与 T-19 基线逐项一致; vm 求值 `SP.sync === undefined` 且 `'sync' in SP === false`, `SP` 其余 22 个自有键保持.
2. 行尾: `public/index.html` CRLF 全量 / 裸 LF 0 / 双 CR 0 / 无 BOM; 行数 21845 -> 21844; `vm.Script` 编译主脚本通过; `analyze()` 仍 675 函数 / 8 轮 / 74-328-273; `parts.json` 字节未变.
3. 全仓库代码与测试 (test/ 下 .mjs/.js 与 server.js) `SP.sync` 0 处 (含转义正则形式); 6 个依赖测试全部经 `SyncBus`; 新 `syncaliascheck` 全绿.
4. 回归: `synclive` 120/0; `gracetailcheck` 33/0; `logpoll` 全绿 (以实际输出计数为准); `syncgatecheck` 31/0; `syncwiringcheck` 40/0; `sputilcheck` 180/0; `partlint` 3/0; `tierlint` 108/0; `fwlint` 零全角; `commentlint` 无新增违规; `runall --only=doc` 6/6; `themelint` 10; `versionlint` 1.10.1; `docacheck` 36/0; `selftest` 284/0.
5. 文档: `ARCHITECTURE.md` 第 7 节当前描述改为 `SyncBus`, 新增 T-20 记录; `D-02` / `D-03` 头部实施记录含 T-20; `PROJECT-MAP.md` 已重生成且唯一变化为同步总线标题 (及如有的行数统计); `test/README.md`, `runall.mjs` 说明不再写 `SP.sync`.
6. 隔离: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76` 无新 commit; 真实 `logs/` 静态文件不变 (admin-audit SHA `C6E29767...A41C`; server.out.log 可能由既有 PID 16420 轮询增长, 仅观察); `config/` 8 文件哈希与 T-20 MANIFEST 一致; PID 10724/16420 存活; `test-manual/` 无 T-20 临时脚本残留; 临时脚本只放系统临时目录或 `test/` 外.

## 检查命令

```text
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/sputilcheck.mjs
node test/partlint.mjs
node test/tierlint.mjs
node test/fwlint.mjs
node test/commentlint.mjs
node test/runall.mjs --only=doc
node test/themelint.mjs
node test/versionlint.mjs
node test/docacheck.mjs
node test/synclive.mjs
node test/gracetailcheck.mjs
node test/logpoll.mjs
node test/selftest.js
node --check server.js
```

## 证据要求

结论标 `[实测]` / `[读码]` / `[推断]`. 报告给出改动前后字节 / SHA-256 / 行尾指标, 每文件替换计数 (含转义正则), vm 结构求值结果, 各套件通过 / 失败数与退出码, 隔离核对结果 (HEAD, logs, config 8 文件, PID, test-manual).

## 基线 (改动前)

- HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`
- `public/index.html` 1324733 字节 SHA-256 `555672386B04F6605644A2C47EB34BBF31754B72AAE1CE6AC425C1059D4E13FE` CRLF 21845 / 裸 LF 0 / 双 CR 0 / 无 BOM
- `server.js` 749145 字节 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`
- `public/parts.json` 18914 字节 `C63368A3CC3EA2CBE64FAABBDC929E4F66DCD0F2EB69492DCA9E7A3AC623265F`
- `public/sp-util.js` 28736 字节 `1A709A61AB6342A0F53E299FB82E6F66B8CF89F7495E0C25186F59E37C6878D2`
- `test/synclive.mjs` 46345 字节 `A281936DB137EEFFA34D3C111C63C6199FBDCADCF5AC8D7956CB35896023AE66`
- `test/gracetailcheck.mjs` 17898 字节 `7FB92A35D1AD656A9473D62B62DF9F166380B9489B608AF663DC4583BA98EF0F`
- `test/logpoll.mjs` 16204 字节 `2B13D1D3B3F30180D1935902712EF9F36DA57C07BEE65872D035B9D475CBE173`
- `test/setcheck.mjs` 487237 字节 `B6E273AE1754AD3012E40A70DA8B432C788D653912826BE1FF0014F50E2FB829` (CRLF)
- `test/sbauditsrc.mjs` 7744 字节 `4240AF5B87CAA1DE54DB284A5DD72C0F62223FC1C70B942C0DC4E98ACDCF452E`
- `test/sbrealtime.mjs` 31915 字节 `90590DE51F05D322436D3638AD8791B4B36FDF67FBA89C65D36DDA0CE815F331`
- `test/runall.mjs` 48510 字节 `60E7D79A35C0138B7150580651950BDBCDC3864786450C2899AB8587889A7AB0`
- `test/README.md` 39164 字节 `B9B75137D1B5E3A833961E9CCBA1A954D6CF24B424A8A9F311D278C5CD24897E`
- `PROJECT-MAP.md` 25291 字节 `D34DF08EB6E064139F01C7B62B9CDC26FAEFAC038C1697A09594173EA12A0114`
- `docs/current/ARCHITECTURE.md` 20241 字节 `7F4DE4A6D49C12CFD8E15981109C2028253CF63999FB537F819E8C84DA181F0E`
- `docs/decisions/D-20261216-02-frontend-state-ownership.md` 56572 字节 `8752FBB2E193022DF9C45F3A7A7FEB749BD3152E44A5860991164F51239409D3`
- `docs/decisions/D-20261216-03-sync-bus-extraction.md` 10180 字节 `C7B37891EA6A030CBB48A6FE0D6179550EDD856ED750D471E1A5CC35E9982750`
- 回滚快照目录 `backup/rollback-T-20261216-20/` (含 MANIFEST, config 8 文件哈希)
