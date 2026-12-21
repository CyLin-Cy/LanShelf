# P2 profiling 与实现: SMB search async realpath 优化 (2026-12-21)

状态: profiling 完成, 已按证据实现 native realpath + 映射盘 UNC 回写; 待独立复验/完整门禁/提交.
环境: VMware Samba + netem (`delay 50ms 10ms rate 20Mbit`, 仅 VM 出口), Z: 映射, TEMP/TMP 重定向到 Z:; Windows Node v26.15.0.

## 1. profiling 方法与结果

- 在 P1 异步 MP4 已落地的代码上, 用临时 preload 包装 `fs.realpath/stat/lstat/open/readdir/readFile` 回调版与 `fs.promises.*`, 每秒快照; 跑 125 文件 / 1 目录 / rounds=1 基准.
- 文件: `bench-capacity-125-smb-netem-p2prof.json/.log`, `prof-p2-smb-netem-server.json`.
- 基准: listSub 4317.2ms; **search 17577.7ms**; eventLoop statsAfter p50/p95/p99/max 15.54/20.43/122.36/2954.89ms.
- server profile (pid 3976):
  - `cb:realpath`: 100 次, 总耗时 247522.8ms (并发累计), 最大单次 5987.2ms.
  - `cb:lstat`: 700 次, 总耗时 247510.9ms, 最大 1304.2ms.
  - `p:stat`: 353 次, 总耗时 21880.4ms, 最大 868.8ms.
  - `p:open`: 126 次, 总耗时 32088.2ms, 最大 475.3ms.
  - `p:readdir`: 9 次, 总耗时 1001.3ms, 最大 228.9ms.
- 结论: 100 条搜索命中, 每条 `searchEntryFromIndex` -> `resolvePathAsync` -> 回调非 native realpath; 每个 realpath 对路径分量逐个 lstat (700 次 / 100 条 = 平均 7 个分量), realpath 总耗时与 lstat 总耗时几乎完全相等 (247.5s). 在并发 16 下, 仅 realpath 累计/16 约 15.5s, 与 search 17.6s 吻合; **主因是非 native realpath 的逐分量 lstat, 不是 stat/open**.
- 本机 Z: 微基准 (20 个文件): 非 native realpath 约 384ms/文件; native `fsp.realpath` 约 159ms/文件 (约 2.4x); 但 native 返回 UNC (`\\192.168.0.108\share\...`), 非 native 返回盘符形式 (`Z:\...`).

## 2. 实现

- 新增 `realRootNative(p)` 缓存: 用 `fs.realpathSync.native` (不存在则回退 `fs.realpathSync`) 解析配置根的 native 真实路径; 在 `getRoots` 与 `rootsUpdater.commit` 的 `realRootCache.clear()` 同点清理 `realRootNativeCache`.
- 新增 `mapNativeRealToConfigured(real, r)`:
  1. 若 `real` 已在 `r.path` 或 `realRoot(r.path)` 内, 直接返回 `real` (本地盘/UNC 根/junction 根的同步语义不变).
  2. 否则取 `nr = realRootNative(r.path)`; 若 `real` 在 `nr` 内, 把 `nr` 前缀替换回配置根 `r.path` (映射盘 UNC -> 盘符形式; 保留 real 的后缀, 根自身返回 `r.path`).
  3. 否则返回 null (越界).
- `resolvePathUnfilteredAsync` 改用 `await fsp.realpath(abs)` + `mapNativeRealToConfigured(real, r)`; realpath 失败仍返回 abs (交给调用方 404), 与旧语义一致. 同步 `resolvePathUnfiltered` 未改. 删除不再使用的 `promisify` 导入与 `realpathAsync` 常量.
- 安全性: 越界判定在 native 真实路径上对照 native 根; 映射回配置根只在 native 根内发生, 不会把根外路径映射进根内; 映射盘上的根外 symlink 目标不在 native 根内, 返回 null.

## 3. 验证

- 定向: `q06routes` 953/0, `q02pathguard` 29/0, `searchidxasync` 88/0, `mp4async` 19/0 (P1 用例), fwlint 727 文件零全角, commentlint 0.
- Z: 映射盘手工冒烟 (8 个占位 MP4, 临时实例): `/api/search?q=video&scope=dir&dir=p2-smoke-media&limit=10` 返回 8 条, dropped 0, firstRel `p2-smoke-media/video_0.mp4`, absPath `Z:\bench-tmp\p2-smoke-media\video_0.mp4`; 证明 UNC 映射回盘符后 rel/absPath 正确.
- SMB+netem 125 文件 (无 preload): search **6922.4ms** (profiling 同参数 17577.7ms, 约 2.54x 改善); listSub 4293ms; eventLoop statsAfter p50/p95/p99/max 15.55/20.94/388.5/3001.02ms; RSS 63.14MB; statsBefore/After search.entries 均 127.
- SMB+netem 1000 文件完整基准 (`bench-capacity-1k-smb-netem-native-rp.json/.log`): search p50/p95 **7235.4/7523.5ms** (P1 基线 32272.1/33333.6ms, 约 4.46x/4.43x 改善; 原始同步基线 31783.7/32122.7ms, 约 4.39x/4.27x); listSub p50/p95 4499/9793.4ms; eventLoop statsAfter p50/p95/p99/max 15.53/20.94/123.47/3091.2ms; RSS 57.91MB; statsBefore/After search.entries 均 1009; 0 请求失败.
- 说明: 125 文件运行 eventLoop p99 388.5ms 较 profiling 轮 122.36ms 高, 1k 运行 p99 123.47ms; 属单轮统计波动, 未观察到阻塞级延迟. 搜索仍需约 7.2s (极端 50ms netem SMB 下), 属继续保留的残余, 不宣称已完全消除.

## 4. 残余与边界

- SMB+netem 下 search 仍约 7.2s (1k p50), 仍受 SMB 远程往返限制; 但相对 31.8s 已显著改善.
- 未覆盖对称 netem, USB2.0, 6 核全速上限, 8+ 路 1080p/4K, 真实浏览器播放端到端.
- 独立复验结论见 `verdict-p2-rp.md`; 完整门禁见后续日志.
