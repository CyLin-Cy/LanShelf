# T-20261216-16 管理者结案

任务编号: T-20261216-16

结案时间: 2026-12-16 14:35 +08:00

结论: **passed** (独立验收 verifier-23 判定 PASS-WITH-NOTES, 无阻断项)

## 1 交付内容

按 `D-20261216-02` 第 6 节批次 A (纯工具函数 -> 新文件) 第 1 片: 把 `public/index.html` 中 7 个单元 (`const NAME_JUNK` + 函数 `prettyName` / `commonNamePrefix` / `extSubLabels` / `spCacheAgo` / `spFsBar` / `spMoreIcon`) 原样迁到 `public/sp-util.js`, 由主页主脚本前与 `serveSettings` 派生设置页主脚本前的经典 `<script src="/sp-util.js">` 载入; `server.js` 新增 `GET /sp-util.js` 静态路由; `parts.json` 重生成 711 -> 705. 行为零变化.

## 2 独立验收结论 (verifier-23, [实测])

七项复核全部吻合:

| 项 | 声称 | 实测 | 判定 |
| --- | --- | --- | --- |
| (a) 文件形态哈希 | sp-util 10148 字节 LF 173 / index.html 1342619 字节 CRLF 22183 | 逐项一致, 裸 LF 0 / 双 CR 0 / 无 BOM | 吻合 |
| (b) 改动面重建 | 快照删 5 段 + 在主脚本前插 1 行 | 166 删 + 1 插 = 净减 165 行, 重建 byte-equal; 6 代码块逐字存在 (仅 CRLF->LF); server.js 仅 +4 行 | 吻合 |
| (c) 行为等价 | 迁移前后输出一致 | vm 对拍 82 组 0 差异; spFsBar 1071/941 与 spMoreIcon 231 字节 SHA-256 全命中基线 | 吻合 |
| (d) 语法结构 | 705 / 8 轮 / 74-349-282, 无禁用标识符 | node --check 通过, analyze() 705/8/74-349-282, 主脚本 vm.Script 通过, 8 个禁用 id token 全 0 | 吻合 |
| (e) 复跑测试 | 12 支全绿 | sputilcheck 53/0, partlint 3/0, tierlint 108/0, fwlint 0, commentlint 5 处既有, doc 6/6, themelint 10, versionlint 1.10.1, docacheck 36/0, gzipcheck 34/0, synclive 120/0, selftest 284/0 | 吻合 |
| (f) 路由接线 | 隔离实例 /sp-util.js 200 + 304 + gzip, 两文档标签各 1 次在主脚本前 | 8799 隔离实例探针 20/20 全过, 遍历 404 | 吻合 |
| (g) 隔离 | HEAD/config/logs/PID 未变 | HEAD `31a868ac`, 无新 commit, 真实 logs 5 文件未变, config 8 文件与 MANIFEST 0 不符, PID 10724/16420 存活, 快照 10 文件哈希一致 | 吻合 |

## 3 非阻断观察 (已记录, 不阻断结案)

- S-1 报告行数表述: 5 个闭区间共 166 行 (166 删 + 1 插 = 净减 165 行). 已修正 report.
- S-2 fwlint 扫描文件数随文档目录新增而变 (400/401/402), 均零全角; 不在文档固化文件数.
- S-3 PROJECT-MAP.md 重生成一并吸收前序任务对 server.js 的漂移 (429 -> 419 顶层函数), diff 不完全来自本任务; 已在 report 注明.
- S-4 selftest.js 原有 10 处裸 LF 结尾行在编辑时归一为全 CRLF, 内容 diff 仅 +6 行 0 删除, 套件 284/0; 已在 report 注明.
- S-5 synclive.mjs 既有行为会在系统临时目录遗留 ls-sync-*, 已由验收者清理, 后续测试维护可补清理.

## 4 计划位置

- 第 4 阶段第 2 项 (前端 boot 拆分): 批次 C 完成 (T-11); **批次 A 第 1 片本次完成** (4 候选 + 3 私有助手).
- 第 4 阶段第 3 项 (同步总线脱离 DOM 与全局 SP): 5.2 第 1/2 步完成 (T-14/T-12), 方案 B 第一步完成 (T-15); 第 3/4/5 步未做.
- 第 4 阶段第 5 项 (删旧兼容路径) 未开始.

## 5 未做与后续

- 未做: 批次 A 其余候选 (口径 B 208 个里闭包干净 130 个, 本片只做 4 个), 5.2 第 3/4/5 步, 批次 D; `CONFLICTS.md` open 项未处理; 浏览器整组未复跑.
- 未执行 git 提交或推送; 未改真实配置, 缓存, 日志; 未动运行中服务.
