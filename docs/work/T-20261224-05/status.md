# T-20261224-05 状态

任务编号: T-20261224-05

当前状态: passed (已收口)

当前负责人: lead

已完成的交付:

- 服务端 (server.js): `listSingle`/`listRecursive` 两处内联读图尺寸段移除; 删除 `DIM_BUDGET_MS`/`DIM_INLINE_MAX`/`dimsInlineWanted`; `mark('scan+dim')` 改 `mark('scan')`; `node --check server.js` 通过, 全库零残留引用.
- 索引: `tools/dev/sections.mjs` 去 `dimsInlineWanted`; `PROJECT-MAP.md` 重新生成.
- 测试: 新建 `test/listdims.mjs` (纯 Node PNG 夹具 + 临时实例, 14/0: 列表无 width/height, `/api/dims` 正确, 日志无 dim=/scan+dim=, 递归 scan=); `runall.mjs` 登记; `test/README.md` 补说明.
- 文档: `docs/current/ARCHITECTURE.md` 新增 T-20261224-05 契约条; `docs/current/BACKLOG.md` 收口记录.
- 回归: `listdims` 14/0, `q06routes` 962/0, `selftest` 284/0, `--tier=quick` 9/9, `--only=doc` 6/6; `fwlint` 814 文件零全角, `bomlint` 797 文件无 BOM; `--iso` 全量 87 项 86 通过 (仅 `logboundcheck` 因系统 `nvcontainer` 占用 8902 失败, 备用端口 8912 复验 19/0, 日志 `t05-iso.log` 与 `t05-logboundcheck-8912.log`).
- 效果复测 [实测]: 真实 8787 (PID 9852) `其他 (I:)/(图集)` `/api/list` 首次 37ms 日志无 dim= 阶段 (改造前 287ms/dim 280ms), 96 图片 withWidth=0; `/api/dims?rel=.../901.jpg` 返回 850x1529; `recursive=1&kind=image` 13ms 日志 `scan=2ms`.

未解决事项: 已推送远端 main (d899217 及后续证据提交); 真实 8787 由 lead 的 `node server.js` 子进程托管 (PID 9852); 全量唯一失败为环境端口占用, 换端口复验通过.

下一步: 无, 已收口.

最后更新时间: 2026-12-24
