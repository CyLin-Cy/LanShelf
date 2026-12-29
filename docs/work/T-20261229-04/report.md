# T-20261229-04 报告

任务编号: T-20261229-04

状态: review (rev2, 已修复独立验收 D1/D2)

负责人: lead (原子代理 t04-security 因上游 QUOTA/502 中断, 由 lead 接管完成)

## 实现摘要

### 第一轮 (F-01/F-02/F-03)

- F-01 点段绕过: 新增 `normRelPath`, 反斜杠转 `/`, 折叠空段, 拒绝完整段等于 `.` 或 `..` 的路径; 不误伤 `file..name`. `overrideFor`, `canAccessOne`, `canAccess`, `resolveCandidate` 统一使用该规范化结果. URL 解码后的 `%2e`, 反斜杠变体在规范化阶段同样被拒.
- F-02 根内链接绕过: 新增 `relFromReal`, `canAccessReal`. `resolvePath` / `resolvePathAsync` 在 realpath 后对真实目标执行权限判定; 列举阶段对符号链接/junction 条目检查真实目标; `fileTokenOk` 改走 `resolvePath(rel, user)`.
- F-03 429 响应: `sendTooManyAuth` 不再发送 `WWW-Authenticate`; 非文档请求返回 JSON `{error, code:'too-many-attempts', retryAfterSec:15}`, 文档请求返回 HTML 等待页; 保留 `Retry-After: 15` 与 `Cache-Control: no-store`.

### 第二轮 (独立验收 [RETURN] 后的 D1/D2 修复)

独立验收 `verdict.md` 指出两处真实缺陷, 均已修复:

- D1 经允许祖先目录的 junction 列举暴露受限子树并污染列表缓存:
  - `listSingle` 现在先解析当前目录真实路径 `realDir`; 对每个子条目同时执行逻辑 rel 的 `canAccess` 与真实目标路径的 `canAccessReal`. 链接条目解析 realpath, 普通条目用 `path.join(realDir, name)`.
  - `listRecursive` 栈项新增 `realDir` 上下文; 每个子条目同样做逻辑与真实目标双重判定; 链接目录复用已解析的真实路径做 `seenDirs` 防环.
  - `src/routes/list.js` 的 `listCacheKey` 追加 `|b:<规范化请求 rel>`, 不同逻辑别名不再共享同一真实目录缓存, 消除别名请求污染规范路径缓存.
- D2 嵌套共享根下子根 users 限制可经父根路径/junction 绕过:
  - `canAccessReal` 改为遍历所有配置根: 对每个包含真实目标的根, 用 `relFromReal` 映射出该根下的 rel 并执行 `canAccess`; 任一包含根不可见即拒绝, 至少命中一个根才放行.
  - `rootForReal` 改为按路径最长优先 (`rootsSorted`) 匹配.
  - `resolvePath` / `resolvePathAsync` 仍要求真实目标落在请求根内 (防止跨根链接扩大可达范围), 然后用 `canAccessReal` 检查所有包含根. 因此 `Parent/secretSub/...` 与 `Parent/public/leak/...` 对无权账号均返回 404, 被授权账号与本机正常访问.
- 回归补充: `test/pathperm.mjs` 新增 D1 单层/递归/缓存一致性, D2 嵌套根直接/父根路径/junction, 旧 `k=` 直链令牌 (点段/junction/rootlink/anc/嵌套父根) 用例.

## 修改文件

- `server.js`
- `src/routes/list.js`
- `test/pathperm.mjs` (新增)
- `test/runall.mjs` (登记 pathperm)
- `docs/work/T-20261229-04/report.md`, `status.md` (verdict.md 由验收者填写)

## 测试结果

- 第一轮修复前 `node test/pathperm.mjs`: 23 通过 / 18 失败 [实测].
- 第一轮修复后: 41 通过 / 0 失败 [实测].
- 独立验收 (verify-t04): `test/pathperm.mjs` 41/0, `q01trust` 34/0, `rootrealpath` 30/0; 独立探针复现 D1/D2, 结论 [RETURN] [实测].
- 第二轮修复后 `node test/pathperm.mjs`: 68 通过 / 0 失败 [实测].
- 第二轮后定向套件: 见 status.md 的最近一次运行记录 (q01trust, rootrealpath, q06routes, admsec, q08methods).

## 残余风险

- 跨根 junction 仍按请求根边界拒绝 (真实目标必须落在请求根内), 不因目标根可见而放开.
- `canAccessReal` 遍历所有配置根; 根数量很大时每次判定成本线性增长, 当前共享根数量很小, 可接受.
- 列举对每个远程请求条目做字符串级真实路径判定; 链接条目才有额外 realpath 调用; 本机用户跳过全部过滤.
- `resolvePathUnfiltered` 仅剩 `withCoverDims` 内部封面链路调用; `resolvePathUnfilteredAsync` 无调用点, 保留未删.
- Everything 搜索 + junction 未单独构造实测; 内置索引与 Everything 均按真实/规范 rel 调 `canAccess`, 嵌套根与受限子树路径会被拒绝 [读码].
- Windows 8.3 短名与真实映射盘未在本次回归中实测; rootrealpath 单测覆盖 UNC 映射逻辑.
- 隔离全量回归由 lead 在集成阶段统一执行.

## 后续

- 重新验收并更新 verdict.md.
- 进入 T-20261229-05.
