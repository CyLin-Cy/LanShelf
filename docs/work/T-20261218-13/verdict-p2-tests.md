# P2 回归测试入库独立复验: root-realpath 模块化与映射盘/UNC 测试

- 复验者: p2-test-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js, src/root-realpath.js, test/rootrealpath.mjs, test/runall.mjs, test/q09modules.mjs, tools/dev/package.mjs, README.md, test/README.md.

## 第一轮: [FAIL]

- 阻塞 1: `test/rootrealpath.mjs` 的 fsNoNative 使用恒等 realRoot, 即使实现不调用回退直接返回字面量也能通过, 无法证明 native 缺失时的回退覆盖.
- 阻塞 2: `test/README.md` 写 default 为 70 支, 实际过滤后为 79 支 (full 94 支正确).
- 附注: subst 集成确实通过 native 目标前缀回写盘符, 并验证 /api/search 的 rel/absPath, 运行后无残留; 但子进程只等待 300ms, rmSync/subst 错误被吞, 清理可能不彻底; 测试未固定 server 两处 clear 接线.

## 修复后第二轮: [PASS]

- 修复 1: fsNoNative 改为对 `Z:\media` 返回不同值 `Z:\fallback-media`, 并断言 fallback 被调用一次; 可区分真实回退.
- 修复 2: test/README default 改为 79 支, full 94 支; 与源码统计 (full=94/default=79/shape=1/groupOnly=13/device=1) 一致.
- 修复 3: subst 清理等待子进程 exit 最多 2s, 再执行 subst /D 与 rm.
- 复验实测: rootrealpath 30/0; 运行后无临时目录, 无 subst 映射; fwlint 734 文件零全角.
- 附注 (非阻塞): 子进程若已提前退出, finally 可能仍等满 2s, 仅延迟不影响正确性.

## 边界

- 本轮只做可测模块化与回归测试入库, 不改 P2 生产行为; 映射盘/UNC 断言已入库 (纯函数单测 + Windows subst 集成), 后续改动受回归保护.
