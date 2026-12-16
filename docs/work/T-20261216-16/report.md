# T-20261216-16 员工报告

任务编号: T-20261216-16

对应要求: 按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件), 第 1 片把 4 个闭包干净候选及其私有助手 (7 个单元) 从 `public/index.html` 迁到 `public/sp-util.js`, 行为零变化.

## 修改文件

- `public/sp-util.js` (新建): 10148 字节, LF 173 行, CRLF 0, 无 BOM, SHA-256 `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4`. 含 `const NAME_JUNK` 与 6 个函数 `prettyName` / `commonNamePrefix` / `extSubLabels` / `spCacheAgo` / `spFsBar` / `spMoreIcon`, 函数与注释自旧 `index.html` 原样搬移 (仅行尾 CRLF -> LF), 文件头加 6 行说明, 带 `'use strict';`.
- `public/index.html`: 删除 5 个闭区间共 166 行 (上述 7 单元及其尾部空行, 4437-4483 / 6017-6034 / 6046-6071 / 16181-16204 / 16828-16878, 校验口径 166 删 + 1 插 = 净减 165 行), 在原 857 行主脚本 `<script>` 之前插入 1 行 `<script src="/sp-util.js"></script>`. 改后 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, CRLF 22183, 裸 LF 0, 双 CR 0, 无 BOM, 行数 22183.
- `server.js`: 749145 字节, SHA-256 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`. 路由区 ( `/app.css` 路由后) 加 `GET /sp-util.js` 经 `serveStatic(res, path.join(PUBLIC_DIR, 'sp-util.js'), 'text/javascript; charset=utf-8', 'no-cache', req)`; `serveSettings` 组装文档在 `mainJs` 前插入 `<script src="/sp-util.js"></script>\n`. 新增 2 行注释 + 2 行代码.
- `public/parts.json`: 由 `node tools/dev/parts.mjs` 重生成. 19677 字节, SHA-256 `F9515FC4F71D411908D609B4AE8C4139F7084D094C94D8B301EED1A4D988BFA0`. 705 个顶层函数 (home 74 / set 349 / both 282), 8 轮.
- `PROJECT-MAP.md`: 由 `node tools/dev/gen-map.mjs` 重生成. 25742 字节. index.html 723 函数 / 104 分区 (生成器自身口径, 非 parts.json 口径). 重生成同时吸收前序任务对 server.js 的漂移 (429 -> 419 顶层函数), 该 diff 不完全来自本任务, 属生成索引刷新.
- `test/sputilcheck.mjs` (新建): 53 条断言全绿, 不启动服务, 秒级. 覆盖文件形态, 输出基线 (prettyName 16 例 / extSubLabels 7 例 / spFsBar 两例与 spMoreIcon 以迁移前实现的 SHA-256 对拍 / spCacheAgo 7 例), 纯度 (无 SP/document/window/fetch/存储/位置标识符), index.html 删除与接线, analyze() 705, parts.json 705, 主脚本 `vm.Script` 编译.
- `test/selftest.js`: 桩服务加 `SP_UTIL` 常量与 `/sp-util.js` 路由 (text/javascript). 149237 字节, 纯 CRLF (任务前快照有 10 处裸 LF 结尾行, 本次编辑时编辑器顺带归一为全 CRLF; 内容 diff 仅 +6 行, 0 删除).
- `test/tierlint.mjs`: `spFsBar` 元检查优先从同目录 `sp-util.js` 读函数体 (到 `\nfunction spMoreIcon`), 无该文件时 (旧备份自测) 回退 `index.html`. 20904 字节.
- `test/commentlint.mjs`: CODE_FILES 增 `public/sp-util.js`. 15173 字节.
- `test/runall.mjs`: SUITES 增 `sputilcheck` (base:false, 默认全量). 47844 字节.
- `docs/current/ARCHITECTURE.md`: 第 7 节新增 T-16 条目 (置于 T-15 行前). 17666 字节, SHA-256 `A4DF3C0DAF6457E9D7F0005450216E88C562333478C388B221C4289452803E48`.
- `docs/decisions/D-20261216-02-frontend-state-ownership.md`: 头部新增实施记录 (批次 A 第 1 片完成). 54975 字节, SHA-256 `31591C25E85A7960DC65C97032376354668A2734155901631CC564F25EE68185`.
- 快照: `backup/rollback-T-20261216-16/` 10 份改动前文件 + `MANIFEST.json` (含 8 个 `config/` 文件 SHA-256 基线, 采纳 verifier-22 S-3). 校验 10/10 一致.

## 关键核对

- `[实测]` 改动面重建: 取快照 `public__index.html` 按同样 5 段删除 + 1 行插入重建, 与当前 `public/index.html` 逐字节相等. 无第二种改动.
- `[实测]` 6 个代码块 (prettyName+NAME_JUNK 2203 字符, commonNamePrefix 632, extSubLabels 1183, spCacheAgo 817, spFsBar 1979, spMoreIcon 446) 在 `sp-util.js` 中逐字找到 (仅行尾 CRLF -> LF).
- `[实测]` 旧实现 (快照切片在 vm 求值) 与新 `sp-util.js` 的输出对拍: prettyName 16/16, extSubLabels 7/7, spCacheAgo 7/7, spMoreIcon 相等, spFsBar full 1071 字节 `4C722889...33BAE` 相等, minimal 941 字节 `6EF8D241...057E3` 相等.
- `[实测]` `analyze()` 顶层函数由 711 降为 705 (移除 6 个函数; `NAME_JUNK` 不是顶层函数), 8 轮; counts home 74 / set 349 / both 282.
- `[实测]` 隔离路由探针 (自起 server.js, 临时 DATA/CACHE/LOG_DIR/LOCALAPPDATA, 端口 8799): `/sp-util.js` 200, Content-Type `text/javascript; charset=utf-8`, Cache-Control no-cache, 有 ETag, 正文逐字节等于源文件, 带 ETag 304 正文 0 字节, gzip 与非压同 ETag + Vary 且解压等于源文件; `/` 与 `/settings` 正文均含标签且只出现一次, 在主脚本 `<script>` 之前; `/../server.js` 非 200. 16/16 通过. 探针脚本已删.

## 实测结果

```text
node test/sputilcheck.mjs      通过 53 / 失败 0
node test/partlint.mjs         3 项通过 / 0 违规 (705 函数, 74/349/282)
node test/tierlint.mjs         108 通过 / 0 失败
node test/fwlint.mjs           400 文件, 零全角
node test/commentlint.mjs      扫描 113 文件, 违规 5 处 (基线 32, 全既有)
node test/runall.mjs --only=doc  SUMMARY 6/6 通过 (4.3s)
node test/themelint.mjs        10 项一致
node test/versionlint.mjs      1.10.1 两处一致
node test/docacheck.mjs        通过 36 / 失败 0
node test/gzipcheck.mjs        通过 34 / 失败 0 (隔离 LANSHELF_LOG_DIR 与 LOCALAPPDATA)
node test/synclive.mjs         通过 120 / 失败 0
node test/selftest.js          284 PASS / 0 FAIL (桩服务已提供 /sp-util.js)
```

## 隔离

- 真实 `logs/` 全过程未变: `admin-audit.log` 18212 字节 mtime 02:06:59, SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; `server.diag.log` 175266; `server.err.log` 0; `server.out.log` 135644; `tray.log` 131897.
- 真实 `config/` 8 文件哈希与 `MANIFEST.json` 基线 0 不符.
- PID 10724 与 16420 存活; HEAD `31a868ac8de8fe072814944dac3ad7edd1f47d76`; 未 commit.
- `test-manual/` 本轮 9 个临时脚本已全部删除; 临时目录 `t16-gzip-09052613` 已删除.

## 未做与说明

- 未删 `SP.sync` 别名, 未清注释 5 处, 未做 5.2 第 3/4/5 步.
- 批次 A 其余候选, 批次 B/D 未做; 13 届 CONFLICTS open 项未处理.
- 默认全量与浏览器其它组未整组复跑; 仅按任务书跑上述套件.
- `PROJECT-MAP.md` 生成器输出的 index.html 函数数 723 为其自有锚点口径, 与 parts.json 705 口径不同, 非缺陷.
