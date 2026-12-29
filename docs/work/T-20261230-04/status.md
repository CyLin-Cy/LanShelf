任务编号: T-20261230-04
当前状态: passed
当前负责人: w0-fix04
已完成的交付:
- tools/dev/package.mjs: outputDirBlockedReason 守卫 (盘根/仓库根/仓库子树/仓库根祖先), 位于 rmSync 之前; 默认 dist 输出保持可用.
- test/packageguard.mjs: 54 项守卫用例 (纯函数 + 临时夹具 buildPackage/CLI + sentinel + 正常外部/默认 dist 打包).
- test/runall.mjs: 登记 packageguard 并纳入 quick 档.
- report.md, verdict.md: 已落盘.
未解决事项:
- 守卫不解析 symlink/junction/8.3 短名 (已记录残余风险).
- 显式 --out 指向仓库内原默认 dist 路径会被拒绝 (语义取舍).
下一步: lead 验收 [PASS], 随 W0 批次提交.
最后更新时间: 2026-12-30
