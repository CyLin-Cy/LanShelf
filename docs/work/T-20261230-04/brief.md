# T-20261230-04 (H-02): package.mjs 输出目录守卫缺口

任务编号: T-20261230-04
目标: 修复 H-02. tools/dev/package.mjs:222-227 守卫只挡仓库根及其祖先, 不挡仓库子树与盘根; --out E:\LanShelf\src 或 E:\ 时 rmSync 递归删除.
背景摘要: 审查结论 H-02 [P1][代码/打包]; 实测 blocked 复算 E:/LanShelf/src=false, E:/=false, E:/LanShelf=true.
允许修改的文件: tools/dev/package.mjs, test/ 下打包守卫相关或新增测试, docs/work/T-20261230-04/.
只读范围: 其它 tools, server.js, public/.
明确排除的事项: 不在测试中真实删除仓库/盘根; 不改打包白名单语义; 不提交.
已知候选事实: 上述行号与实测结果 (基线 3016f67).
验收标准: 守卫拒绝仓库子树 (resolvedOut.startsWith(root + path.sep)) 与盘根; 正常仓库外输出目录仍允许; rmSync 前即拒绝; 新增测试断言这些路径被拒绝; node --check 与打包测试通过.
检查命令: node --check tools/dev/package.mjs; node test/packagesmoke.mjs; npm test.
证据要求: report.md 记改动, 守卫用例与输出.
基线提交: 3016f67
