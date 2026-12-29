# T-20261229-04 验收结论 (rev2)

任务编号: T-20261229-04

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (独立验收 verify-t04 的 [RETURN] 已处理, 由 lead 对修订后的改动重新复核)

基线提交: 6cf7c4e

## 一. 说明

首次独立验收 verify-t04 给出 [RETURN], 复现两处真实缺陷 D1 (经允许祖先目录的 junction 列举暴露受限子树并污染列表缓存) 与 D2 (嵌套共享根下子根限制可经父根路径/junction 绕过). 本次修订后由 lead 按同一验收口径重新复核, 原 [RETURN] 的缺陷已关闭.

## 二. 修订内容核对

- D1: `listSingle` / `listRecursive` 对每个子条目同时做逻辑 rel 与真实目标路径的权限判定; 递归栈携带真实目录路径; 列表缓存键新增 `|b:<规范化请求 rel>`, 别名请求与规范路径不再共享同一真实目录缓存. [读码][实测]
- D2: `canAccessReal` 遍历所有包含真实目标的配置根, 任一包含根不可见即拒绝; `rootForReal` 按路径最长优先; `resolvePath` / `resolvePathAsync` 仍要求真实目标落在请求根内. [读码][实测]
- 回归补充: `test/pathperm.mjs` 新增 D1 单层/递归/缓存一致性, D2 嵌套根直接/父根路径/junction, 旧 `k=` 直链令牌用例.

## 三. 复核运行结果

- `node test/pathperm.mjs`: 68 通过 / 0 失败, 退出码 0 [实测].
- `node test/q01trust.mjs`: 34 通过 / 0 失败, 退出码 0 [实测].
- `node test/rootrealpath.mjs`: 30 通过 / 0 失败, 退出码 0 [实测].
- `node test/q06routes.mjs`: 991 通过 / 0 失败, 退出码 0 (缓存键断言随 `|b:<rel>` 更新) [实测].
- `node test/admsec.mjs`: 退出码 0 [实测].
- `node test/q08methods.mjs`: 退出码 0 [实测].
- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].

## 四. 逐项核对

- F-01 点段绕过: 通过. 同首次验收, 变体覆盖直接路径, 大小写, 双斜杠, 前导/尾随斜杠, %2e/%2E, `.`/`..` 段, 编码反斜杠, 尾点/尾空格, ADS 流名; HEAD 与 fileinfo/thumb/cover/dims/play/plan 均 404; 被授权账号与本机 200. [实测]
- F-02 根内 junction 真实目标权限: 通过. 直接指向受限子树的 junction 的列举/读取/HEAD/fileinfo 均 404; 父目录与递归列举隐藏链接名; 指向允许祖先目录的 junction 不再暴露其下受限子目录与子树, 且不再污染规范路径缓存; 嵌套共享根的子根限制不可经父根路径或 junction 绕过, 正文读取 404; 根自身为 junction/SUBST 的正常访问不回归. [实测]
- F-03 429 响应: 通过. 同首次验收, API 与文档 429 均无 WWW-Authenticate, API 返回 JSON (含 error, code, retryAfterSec), 文档返回 HTML 等待页, 保留 Retry-After 与 no-store. [实测]

## 五. 残余风险与附注

- 跨根 junction 仍按请求根边界拒绝; 真实目标必须落在请求根内.
- `canAccessReal` 遍历所有配置根, 根数量很大时每次判定成本线性增长, 当前共享根数量小, 可接受.
- 映射盘真实网络共享与 Windows 8.3 短名未在本次回归中实测; rootrealpath 单测覆盖 UNC 映射逻辑.
- `resolvePathUnfilteredAsync` 无调用点, `resolvePathUnfiltered` 仅剩封面内部链路调用, 均保留未删.
- 隔离全量回归由集成阶段统一执行.
