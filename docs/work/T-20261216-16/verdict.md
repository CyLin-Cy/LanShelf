# T-20261216-16 验收结论

验收者: verifier-23
验收时间: 2026-12-16 14:31 +08:00
结论: PASS-WITH-NOTES

## 1 复核项结果

### (a) 文件形态与哈希

- 声称值: `public/sp-util.js` 10148 字节, LF 173 行, 无 BOM, SHA-256 `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4`; `public/index.html` 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, CRLF 22183 / 裸 LF 0 / 双 CR 0 / 无 BOM, 22183 行; 快照 `backup/rollback-T-20261216-16/public__index.html` 1352419 字节, SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`, CRLF 22348; `server.js` 749145 字节, SHA-256 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`.
- 实测值: `public/sp-util.js` 10148 字节, SHA-256 `4EB33CB1A88D87DCB75854EB5C4ED82B67FB63980E15E31D09F89AA1CA05ACC4`, CR 0 / CRLF 0 / LF 173, 无 BOM, 173 行; `public/index.html` 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, CR 22183 / CRLF 22183 / 裸 LF 0 / 裸 CR 0 / 双 CR 0 / 无 BOM, 22183 行; 快照 1352419 字节, SHA-256 `6C92BD31B1CD38AE844F339DC16877044E12D683016E6F56B185B9608B878C2B`, CRLF 22348 / 裸 LF 0 / 双 CR 0 / 无 BOM; `server.js` 749145 字节, SHA-256 `B81471017BC9F7CA91DF036683D480F98C63D704F10DB02B6E3E0FE596D74DD9`, LF 13414 行, 无 BOM. `public/parts.json` 19677 字节, SHA-256 `F9515FC4F71D411908D609B4AE8C4139F7084D094C94D8B301EED1A4D988BFA0`.
- 判定: 全部吻合.
- 证据强度: [实测]

### (b) 改动面重建与代码块

- 声称值: 从快照删除 5 段 `4437-4483` / `6017-6034` / `6046-6071` / `16181-16204` / `16828-16878`, 在 `<script>` 主脚本前插入 1 行 `<script src="/sp-util.js"></script>`; 按此重建与当前文件逐字节相等; 无第二种改动; 6 个代码块在 `sp-util.js` 中逐字找到, 仅行尾 CRLF -> LF; 各单元字符数: prettyName+NAME_JUNK 2203 / commonNamePrefix 632 / extSubLabels 1183 / spCacheAgo 817 / spFsBar 1979 / spMoreIcon 446.
- 实测值: 快照 5 段闭区间行数 47 + 18 + 26 + 24 + 51 = 166 行; 快照主脚本 `<script>` 在原第 857 行 (前有 `</div>` 与空行). 删除这 166 行并在原第 857 行前插入 1 行标签后重建, 结果 1342619 字节, SHA-256 `E665CA712847DC5258BA5387E191FA2816D0694AF169A0DEAAEBB361ED563E2C`, 与当前 `public/index.html` `Buffer.compare` 相等, 标签出现 1 次且紧接主脚本 `<script>` 之前. 6 个单元与 `NAME_JUNK` 在快照中逐字存在 (仅 CRLF -> LF), 字符数实测 2203 / 632 / 1183 / 817 / 1979 / 446, `NAME_JUNK` 单独 484, 与报告一致. `server.js` 与快照 diff 仅新增 4 行 (2 行注释 + `/sp-util.js` 路由 1 行 + `serveSettings` 标签 1 行), 无删除行; ARCHITECTURE.md 较快照 +1 行, D-02 较快照 +2 行 (实施记录 + 空行); 4 个测试文件 diff 仅接线改动.
- 计数口径说明: 报告写 "删除 165 行", 实测 5 段闭区间为 166 行, 166 删 + 1 插 = 净减 165 行, 与 22348 -> 22183 行及 1352419 -> 1342619 字节一致; 重建规则本身 (5 段删除 + 1 行插入) 逐字节吻合. 此差异仅属报告措辞, 记为 S-1.
- 判定: 重建 byte-equal, 无第二种改动; 代码块逐字吻合; 行数表述有非阻断口径说明 (S-1).
- 证据强度: [实测]

### (c) 行为等价性

- 声称值: 旧快照切出的旧实现与新 `sp-util.js` 在 vm 中对拍结果一致; prettyName 16 例以上, extSubLabels 7 组, spCacheAgo 7 个时刻, spFsBar 完整 1071 字节 SHA-256 `4C722889F00081CCB7D9CED58410DADDE53C92642A5FD5658268B145D7E33BAE` 与最小 941 字节 SHA-256 `6EF8D24134EC214CD2CAC256AAEB0849B6C51C6B5BDA8C5AF85762C1EC0057E3`, spMoreIcon 231 字节 SHA-256 `9AAEF98CFBC1BF068C8DF10996022D52305DBBA39B3C23EBF7A62E9B10EC9DD2`.
- 实测值: 在 `node:vm` 沙箱中固定 `Date.now()` 为 2026-12-16T04:00:00Z, 旧实现由快照第 4437-4483 等 5 段切出并求值, 新实现执行 `public/sp-util.js`. 共 82 组调用, 0 处不一致: prettyName 36 个输入 (含空串, undefined, null, 0, false, `1080p.1080p.1080p`, `[Group] Anime S01E03 [1080p][HEVC].mkv`, `1917.2019.1080p.BluRay.x264.mkv`, `[示例影片]...`, 路径, 中文名等), 关键输出 `''` -> `''`, `1080p.1080p.1080p` -> `1080p.1080p`, `[Group] Anime S01E03 [1080p][HEVC].mkv` -> `Anime S01E03`, `1917.2019.1080p.BluRay.x264.mkv` -> `1917 (2019)`; commonNamePrefix 10 组; extSubLabels 11 组 (含测试的 7 组及 undefined / 长公共前缀等); spCacheAgo 17 个时刻 (含 7 个基线: 刚刚, 5 分钟前, 3 小时前, 2 天前, 10 分钟后, 2020-01-15, 60 天前日期); spFsBar 6 种参数形态; spMoreIcon 1 例. `NAME_JUNK` 成员与新文件一致 (各 54 项). spFsBar 完整输出 len 1071 / SHA-256 `4C722889F00081CCB7D9CED58410DADDE53C92642A5FD5658268B145D7E33BAE`; 最小输出 len 941 / SHA-256 `6EF8D24134EC214CD2CAC256AAEB0849B6C51C6B5BDA8C5AF85762C1EC0057E3`; spMoreIcon len 231 / SHA-256 `9AAEF98CFBC1BF068C8DF10996022D52305DBBA39B3C23EBF7A62E9B10EC9DD2`. 均与声称相符.
- 判定: 吻合, 未发现行为差异.
- 证据强度: [实测]

### (d) 语法与结构

- 声称值: `node --check server.js` 通过; `analyze()` 705 顶层函数 / 8 轮 / home 74 / set 349 / both 282; 主脚本 `vm.Script` 编译通过; `parts.json` 705 条且不含 6 个函数名; `sp-util.js` 不含标识符 `SP` / `document` / `window` / `fetch` / `localStorage` / `sessionStorage` / `location` / `history`.
- 实测值: `node --check server.js` 退出 0. 对当前 `public/index.html` 调用 `tools/dev/parts.mjs` 的 `analyze()`: `fns.length` 705, `rounds` 8, `part` 计数 `{"home":74,"set":349,"both":282}`; 对快照调用: 711 / 8 / `{"home":74,"set":352,"both":285}`. 6 个被迁函数与 `NAME_JUNK` 均不在 `analyze()` 函数表及 `parts.json` 中; `parts.json` 705 键, counts 74/349/282, 与内存中 `buildManifest(analyze(current))` 序列化结果逐字节相等. 主脚本经 `new vm.Script(...)` 编译通过. `tokenize(sp-util.js)` 的 id token 中 8 个标识符均 0 次 (`SP` 原文仅在注释第 3 行出现 1 次, 非代码标识符); 当前 `index.html` 不再有 6 个函数定义与 `const NAME_JUNK = new Set(`; 标签 1 次且在主脚本之前.
- 判定: 全部吻合.
- 证据强度: [实测]

### (e) 复跑测试

- 声称值: sputilcheck 53/0; partlint 3/0; tierlint 108/0; fwlint 400 文件零全角; commentlint 5 处既有违规 (扫描 113 文件); doc 6/6; themelint 10 项; versionlint 1.10.1; docacheck 36/0; gzipcheck 34/0; synclive 120/0; selftest 284 PASS / 0 FAIL.
- 实测值 (逐条运行, 记录退出码):
  - `node test/sputilcheck.mjs`: 通过 53 / 失败 0, exit 0.
  - `node test/partlint.mjs`: 3 项通过 / 0 违规 (705 函数, home 74 / set 349 / both 282), exit 0.
  - `node test/tierlint.mjs`: 108 通过 / 0 失败, exit 0.
  - `node test/fwlint.mjs`: 401 文件, 零全角, exit 0. 文件数较报告 400 多 1, 见 S-2.
  - `node test/commentlint.mjs`: exit 1 (该套件违规即退 1 的既定行为), 扫描 113 文件, 违规 5 处, 全部为既有基线: public/index.html:12297 (`·`), public/index.html:12836 (`·`), test/measure-q1.mjs:1 两处, test/setcheck.mjs:4361 (`·`); `public/sp-util.js` 0 处; 基线 32.
  - `node test/runall.mjs --only=doc`: exit 0, SUMMARY 6/6 通过 (4.4s).
  - `node test/themelint.mjs`: 10 项一致, exit 0.
  - `node test/versionlint.mjs`: 1.10.1 两处定义一致, exit 0.
  - `node test/docacheck.mjs`: 通过 36 条 / 失败 0 条, exit 0.
  - `node test/gzipcheck.mjs`: 通过 34 条 / 失败 0 条, exit 0 (运行前将 `LANSHELF_LOG_DIR` 与 `LOCALAPPDATA` 设为临时目录; 套件自起 8802, 自用临时 data/cache).
  - `node test/synclive.mjs`: 通过 120 / 失败 0, exit 0 (自起 8796, 临时数据目录; 未碰 8787 与真实 logs).
  - `node test/selftest.js`: 284 PASS / 0 FAIL, exit 0 (本机 Chrome 可用; 桩服务已提供 `/sp-util.js`).
- 运行前后真实 `logs/` 五个文件长度与 mtime 均未变; 仅 8787 由 PID 10724 监听, 我起的隔离实例与测试实例端口已全部释放.
- 判定: 12 支套件结果与声称口径一致 (fwlint 文件数动态差异见 S-2).
- 证据强度: [实测]

### (f) 路由与文档接线 (隔离实测)

- 声称值: `/sp-util.js` 200, Content-Type 以 `text/javascript` 开头, Cache-Control no-cache, 有 ETag, 正文逐字节等于源文件; If-None-Match 回 304; Accept-Encoding gzip 回 gzip 且解压等于源文件; `/` 与 `/settings` 正文含 `<script src="/sp-util.js"></script>` 且只一次, 在主脚本 `<script>` 之前; server.js `serveSettings` 文档体含该标签.
- 实测值: 用 `PORT=8799`, `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA` / `BROWSE_ROOT` 全指临时目录自起 `server.js`. `/sp-util.js`: 200, `Content-Type: text/javascript; charset=utf-8`, `Cache-Control: no-cache`, `ETag: "27a4-1a27d8001a0"`, 正文 10148 字节, 与源文件逐字节相等且 SHA-256 为 `4EB33CB1...ACC4`; 带 `If-None-Match` 回 304 且正文 0 字节; 带 `Accept-Encoding: gzip` 回 200, `Content-Encoding: gzip`, `Vary: Accept-Encoding`, 压缩体 5252 字节, gunzip 后 10148 字节等于源文件, ETag 与非压缩相同; `/` 回 200, 标签出现 1 次 (位置 48993), 主脚本 `<script>` 位置 49030, 中间紧接 `\r\n`; `/settings` 回 200, 标签出现 1 次 (位置 304561), 主脚本位置 304597; `/../server.js` 与 `/sp-util.js/../server.js` 回 404. 自定义探针 20 项全部通过. 结束杀子进程, 8799 不再监听, 临时目录已删除. 源码读码: `server.js` 新增路由行 `if (p === '/sp-util.js') return serveStatic(res, path.join(PUBLIC_DIR, 'sp-util.js'), 'text/javascript; charset=utf-8', 'no-cache', req);`, `serveSettings` 在 `mainJs` 前新增 `+ '<script src="/sp-util.js"></script>\n'`.
- 判定: 全部吻合 (20/20, 覆盖声称的 16 项).
- 证据强度: [实测] (探针) + [读码] (源码接线)

### (g) 隔离与不越界

- 声称值: HEAD 仍 `31a868ac8de8fe072814944dac3ad7edd1f47d76`, 无新 commit; git status 中 `public/index.html` / `server.js` 等为 M, `public/sp-util.js` 与 `test/sputilcheck.mjs` 未跟踪新增; 真实 `logs/admin-audit.log` 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C` 未变, `server.diag.log` 175266, `server.err.log` 0, `server.out.log` 135644, `tray.log` 131897; `config/` 8 文件哈希与 MANIFEST 基线一致; PID 10724 与 16420 存活; `test-manual/` 无 T-16 临时脚本残留; 快照目录 10 文件哈希与 MANIFEST 一致.
- 实测值:
  - `git rev-parse HEAD` = `31a868ac8de8fe072814944dac3ad7edd1f47d76`, `git log -1` 同一提交 (2026-12-15 10:05:00 +0800), 无新 commit. 工作区既有大量前序任务遗留改动 (脏树), 与本任务相关的状态为 M: PROJECT-MAP.md, public/index.html, public/parts.json, server.js, test/commentlint.mjs, test/runall.mjs, test/selftest.js, test/tierlint.mjs; 未跟踪: public/sp-util.js, test/sputilcheck.mjs, docs/ (整个目录本就未跟踪).
  - `logs/`: admin-audit.log 18212 字节 SHA-256 `C6E297678BD7F62687C2B345613389927907098CB3BD197B738B61A9219AA41C`; server.diag.log 175266; server.err.log 0; server.out.log 135644; tray.log 131897; 各文件 mtime 与验收开始时相同, 全部套件与探针运行前后未变.
  - `config/` 8 文件 (admin-secret.key, admin.json, covers.json, folders.json, search.json, theme.json, thumbs.json, users.json) 的字节数, SHA-256, mtime 与 MANIFEST.json 逐项相等, 0 不符.
  - `backup/rollback-T-20261216-16/` 10 个快照文件的字节数与 SHA-256 与 MANIFEST 逐项相等 (另有 MANIFEST.json 本身); 新增要求 "10 文件哈希" 对账通过.
  - PID 10724 (node) 与 16420 (node) 存活, 启动时间未变; 8787 仅由 10724 监听.
  - `test-manual/` 无 2026-12-16 06:23Z 之后修改或新增的文件, 无 T-16 临时脚本残留; 我的临时脚本均放在系统临时目录, 已删除.
  - `PROJECT-MAP.md` 25742 字节, SHA-256 `FCE9BA5F51D5A6CA60AB0633FEDA4015DB6C7AE30DE6F44A4A118B3111698F12`; 与快照 26057 字节相比为生成器重生成结果, 见 S-3.
- 判定: 吻合.
- 证据强度: [实测]

## 2 发现的问题

无阻断问题. 以下为非阻断观察.

S-1 报告行数表述与闭区间行数差 1 (非阻断, 纯文档口径). 现象: 报告写 "删除 165 行", 而所列 5 个闭区间 `4437-4483` / `6017-6034` / `6046-6071` / `16181-16204` / `16828-16878` 共 47+18+26+24+51 = 166 行; 166 删 + 1 插 = 净减 165 行, 与文件从 22348 行变为 22183 行, 从 1352419 字节变为 1342619 字节一致. 影响: 仅计数措辞, 不影响产物与重建规则; 按所列 5 段删除并插入标签后与当前文件逐字节相等. 建议: 结案材料把措辞改为 "删除 166 行并插入 1 行", 净减 165 行. [实测]

S-2 fwlint 扫描文件数动态差异 (非阻断). 现象: 报告记 400 文件, 本次实测 401 文件, 两次均 exit 0 且零全角. 影响: 文件数随文档目录新增而变, 不是失败项. 建议: 以当次输出为准, 不在文档中固化文件数. [实测]

S-3 PROJECT-MAP.md 重生成吸收前序任务漂移 (非阻断). 现象: 与任务前快照相比, 重生成后的 PROJECT-MAP.md 把 `server.js` 统计从 13784 行 / 429 个顶层函数更新为 13415 行 / 419 个, 把 `public/index.html` 从 22324 行 / 726 个函数更新为 22184 行 / 723 个; 其中 index.html 部分与本次迁出相关 (被删函数 6 个及行数随迁出变化, 生成器口径与 parts.json 的 705 口径不同), server.js 部分属前序任务重构后生成索引未同步的漂移. 影响: PROJECT-MAP 属 brief 允许的生成文件, 只作定位索引, 不影响行为与验收; 需知悉其 diff 不完全来自 T-16. 建议: 结案说明中注明生成索引已一并刷新. [实测]

S-4 selftest.js 行尾顺带归一 (非阻断). 现象: 任务前快照 `test__selftest.js` 含 10 处裸 LF 结尾行 (CRLF 2183 / LF 总数 2193); 当前文件 2199 行全 CRLF. 归一化后内容 diff 仅 6 行新增 (注释 2 行 + `const SP_UTIL = ...` 1 行 + `/sp-util.js` 桩路由 3 行), 0 行删除. 影响: 仅行尾归一, 无行为变化, 套件 284 PASS / 0 FAIL. 建议: 知悉即可. [实测]

S-5 synclive.mjs 会在系统临时目录遗留 `ls-sync-*` (非阻断, 既有测试行为). 现象: 该套件用 `fs.mkdtempSync` 建临时根目录但未见清理; 本次运行留下了 `%TEMP%\ls-sync-Rs15oe`, 已由验收者手动删除. 影响: 只影响系统临时目录卫生, 不在仓库内, 与本任务改动无关. 建议: 后续测试维护任务可补清理. [实测]

## 3 未能验证的部分

- 浏览器整组 UI 套件 (setcheck / gracetailcheck 等) 未复跑: brief 的检查命令清单只含上述 12 支, 本次按清单执行; 函数级行为已用 vm 对拍与 SHA-256 基线钉住, 端到端已由 selftest (284/0, 真 Chrome) 与 synclive (120/0, 真 Chrome) 覆盖. [实测范围说明]
- 真实运行实例 8787 的页面正文与进程内状态未触碰 (只读边界, 且禁止重启 PID 10724/16420); 路由与文档接线由临时目录隔离实例 8799 实测覆盖. [实测]
- PROJECT-MAP 生成器 `tools/dev/gen-map.mjs` 本体未读码审计, 其 723 函数口径与 parts.json 705 口径的差异按报告说明接受, 未另行复算生成器内部锚点. [文档] / [推断]
- `config/` 未改的结论来自与 MANIFEST 中 8 条基线的字节数, SHA-256, mtime 全量对账 (0 不符), 强于 mtime 推断. [实测]

## 4 结论理由

7 项复核全部完成: (a) `sp-util.js`, `index.html`, 快照, `server.js`, `parts.json` 的字节数, SHA-256, 行尾指标, BOM 逐项吻合; (b) 从快照删除 5 段 (闭区间 166 行) 并在主脚本前插入 1 行标签后与当前 `index.html` 逐字节相等, 无第二种改动, 6 个代码块与 `NAME_JUNK` 在 `sp-util.js` 中逐字存在 (仅 CRLF -> LF); (c) vm 行为对拍 82 组 0 差异, spFsBar 完整 1071 字节与最小 941 字节, spMoreIcon 231 字节的 SHA-256 均命中声称基线; (d) `node --check server.js` 通过, `analyze()` 705 / 8 轮 / 74-349-282 (快照 711 / 8 / 74-352-285), 主脚本 `vm.Script` 编译通过, `parts.json` 705 条与重算一致, `sp-util.js` 不含 8 个禁用标识符; (e) 12 支套件按清单复跑并记录退出码, 结果与声称一致 (fwlint 文件数动态为 401 vs 400, 无失败); (f) 隔离实例 8799 探针 20/20 通过, 覆盖 200 / Content-Type / Cache-Control / ETag / 逐字节正文 / 304 / gzip 解压一致 / `/` 与 `/settings` 标签仅一次且在主脚本前; (g) HEAD 未变无新 commit, 真实 logs 与 config 未变, PID 10724/16420 存活, test-manual 无残留, 快照 10 文件与 MANIFEST 一致, 服务端 diff 仅新增 4 行. 行为零变化结论成立. 除 S-1 的报告措辞 (166 vs 净减 165), S-2 的 fwlint 动态文件数, S-3 的生成索引刷新, S-4 的 selftest 行尾归一, S-5 的既有测试临时目录遗留外, 无任何声称值与实测值不符或重建/对拍失败, 故不构成 RETURN; 综合判定为 PASS-WITH-NOTES.
