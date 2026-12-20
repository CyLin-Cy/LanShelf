# Q-10 C-32 低风险加固独立复验: /api/search 索引命中转换异步化

- 复验者: c32-verifier (独立子代理, 只读审查与只读实测, 未修改仓库文件)
- 复验日期: 2026-12-21 +08:00
- 范围: server.js 的 resolveCandidate/resolvePathUnfilteredAsync/resolvePathAsync/searchEntryFromIndex 异步化; src/routes/search.js 的有界并发转换与失效条目删除; test/q06routes.mjs 新增断言; docs/work/T-20261218-13/bench-capacity-1k-smb-netem-async.json/.log

## 第一轮: [FAIL]

- 阻塞问题: 初版 resolvePathUnfilteredAsync 使用 fsp.realpath (native), 在本机映射网络盘 Z: 上返回 UNC 路径, 而 r.path 与 realRoot(r.path) 仍为盘符形式; 两次 underRoot 均失败, 合法命中全部返回 null, 被 dropped 并从 searchIdx 删除.
- 实测证据: 本机 Z: 上 fs.realpathSync 返回盘符形式, fsp.realpath 返回 UNC 形式; 初版基准 JSON 的 statsBefore.search.entries=1009, statsAfter.search.entries=709, 恰为 3 轮 x limit 100 全部被删; 旧同步基准保持 1009. 初版基准只判 HTTP 200, 未校验 entries/dropped, 故 5.5s 与旧 105s 的对比不可信.
- 附注: mapHitsOrdered 的有界并发, 顺序保持与 await 调用点本身正确; 但在转换 await 后删除失效条目存在索引被替换的窄竞态; 拒绝时 Promise.all 报错走 500, 其余 worker 不取消.

## 修复后第二轮: [PASS]

- 修复 1: server.js 改用 promisify(fs.realpath) 回调非 native 版; 复验者在本机 Z: 实测返回盘符形式, 与 fs.realpathSync 一致, 路径解析与同步版等价.
- 修复 2: src/routes/search.js 在转换前捕获 idxSnapshot, 仅当当前 searchIdx === idxSnapshot 时删除失效条目, 避免 await 期间索引被替换时误删新索引.
- 复验实测: 重跑 SMB+netem 1k 基准 exit 0, statsBefore/After/Final.search.entries 均为 1009, 无条目被误删; search p50 31783.7ms (旧同步 105183.6ms, 约 3.3x 改善), eventLoop statsAfter p99 115.08ms (旧 104622.72ms); 复验者实跑 test/q06routes.mjs 953/0, 索引替换不误删断言通过.
- 附注 (不阻塞): search 仍需 31.8s, 因非 native realpath 对每个路径分量逐个 lstat 走 SMB; 后续可再优化. listSingle 子目录列举仍约 15.2-15.6s, 搜索 O(n) 全表, loadIndexFile 峰值未单独采样, 高规格未覆盖; C-32 保持 open.

## 结论

[PASS] 接受本轮 C-32 低风险加固改动; 仅关闭 searchEntryFromIndex 的同步 realpath/stat 热点, C-32 整体不标 fixed.
