任务编号: T-20261230-03
当前状态: passed
当前负责人: w0-fix03
已完成的交付:
- tray-supervisor.ps1 与 tools/thumb.ps1: 补 UTF-8 BOM (EF BB BF), 正文 SHA-256 与换行计数不变.
- test/bomlint.mjs: BOM_OK 改为仓库相对路径正向断言, 覆盖 tray.ps1/tray-supervisor.ps1/tools/thumb.ps1/tools/everything/ev-helper.ps1, 其它扫描文件仍不得带 BOM.
- report.md, verdict.md: 已落盘.
未解决事项:
- test/runall.mjs 的 bomlint note 旧措辞, 留给后续文档/注释收尾.
- 未跑完整 --iso 全量回归与真实托盘运行.
下一步: lead 验收 [PASS], 随 W0 批次提交.
最后更新时间: 2026-12-30
