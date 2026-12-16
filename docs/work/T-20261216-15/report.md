# T-20261216-15 员工报告

任务编号: T-20261216-15

对应要求: 按 D-20261216-03 方案 B, 把代码层 93 处 `SP.sync` 改名 `SyncBus`, `SP` 内保留 `sync: SyncBus,` 兼容别名, 行为零变化.

## 修改文件

- `public/index.html`: 代码层 93 处 `SP.sync` -> `SyncBus` (两者同为 7 字符, 字节数与行数不变). 新文件 1352419 字节 (未变), SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`, CRLF 22348, 裸 LF 0, 双 CR 0, 无 BOM.
- 注释里的 5 处 `SP.sync` 保留未改 (8787 / 8788 / 8940 / 9241 / 9481), 留给文档清理批次.
- `SP` 字面量内 8868 行 `sync: SyncBus,` 保留 = 兼容别名.

## 做法与核对

- `[实测]` 自写扫描器区分代码/注释/字符串/模板/正则位置: `SP.sync` 共 98 处, 其中**代码 93, 注释 5, 字符串 0**. 只对 93 处代码位置做替换, 从后往前以保持偏移.
- `[实测]` 替换后: 代码层 `SP.sync` token 0; 文件内 `SP.sync` 文本剩 5 (全在注释); `SyncBus` 文本 95 (14 声明键名之外的引用 + `const SyncBus` + `sync: SyncBus` 等).
- `[实测]` `SP.sync === SyncBus` 仍为 true; `SyncBus` 14 键默认值与 T-14 后一致 (`{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}`).
- `[实测]` `vm.Script` 编译主脚本通过; `analyze()` 711 顶层函数 / 8 轮 / 74-352-285.
- `[读码]` 最早非声明引用 `SyncBus` 在 8868 行 (`sync: SyncBus,`), 晚于 8792 行的 `const SyncBus = {`, 无 TDZ 风险.
- `[实测]` 抽样改后行: 9103 `const q = SyncBus.renderQ[sec] || (SyncBus.renderQ[sec] = {...})`; 9300 `SyncBus.timer = setInterval(spSyncTick, SyncBus.tickMs)`; 16396 `if (SyncBus && SyncBus.specs.jobs) SyncBus.specs.jobs.lastSig = undefined;`.

## 实测结果

```text
node test/partlint.mjs        [ok] 3 项通过, 0 处违规 (711 函数, 74/352/285)
node test/fwlint.mjs          [ok] 391 文件, 零全角
node test/commentlint.mjs     扫描 111 文件, 违规 5 处 (基线 32, 全既有)
node test/runall.mjs --only=doc   SUMMARY 6/6 通过 (4.2s)
node test/themelint.mjs       [ok] 10 项一致
node test/versionlint.mjs     [ok] 1.10.1 两处一致
node test/docacheck.mjs       通过 36 条, 失败 0 条
node test/synclive.mjs        通过 120 / 失败 0
```

## 隔离

- 真实 `logs/` 未变 (`admin-audit.log` 18212 字节 SHA-256 `C6E29767...` 待本轮结案前复核); `config/` 未改; PID 10724/16420 存活未触碰; HEAD `31a868ac`; 未 commit.
- 回滚: `backup/rollback-T-20261216-15/public__index.html` (1352419 字节, SHA `5AC0D41BFE2957E6...`).

## 未做

- 注释 5 处 `SP.sync` 未改名 (留文档清理).
- 未删 `SP.sync` 别名 (5.2 第 5 步).
- 5.2 第 3/4 步未做.
- 未跑 setcheck 及浏览器其它组 (T-12/T-14 已做过隔离对照).