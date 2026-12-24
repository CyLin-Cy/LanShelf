# T-20261224-06 状态

任务编号: T-20261224-06

当前状态: passed (已收口)

当前负责人: lead

已完成的交付:

- 复现: 清空 `.thumbcache` 并重启真实 8787, 临时设 `browseSource=thumb` 后用真实 Chrome 冷缓存进入 `O.N.A` (414 张约 10MB PNG), 500ms 后 `history.back()` 返回上级耗时 1924ms, 其中 `/api/list` fetch 1876.8ms; 同时刻服务端日志同请求 0-1ms, 直接 Node 请求 `/api/list` 3-5ms. `[实测]`
- 对照: 在途 23-24 个 `/api/thumb` 时, 页面内 `fetch('/api/list')` 429-637ms; 摘除当前网格 30 个 `<img>` 的 `src/srcset` 后降到 6-11ms, 随后返回上级 55-56ms. `[实测]`
- 根因: 冷缩略图请求占满浏览器同源 6 个 HTTP/1.1 连接 (服务端 GEN_CONCURRENCY=3, 单张 sharp 300-800ms), `load()` 等 `/api/list` 返回后才替换旧网格, 旧网格的在途缩略图不取消, `/api/list` 排在它们后面; 与 `/api/list` 服务端耗时无关.
- 修复: `public/index.html` 的 `load()` 开头调用 `cancelListMedia()`: 摘除 `#main` 内 `img` 的 `src/srcset`, 清理指向 `/api/thumb` 或 `/file` 的内联 `background-image`; `cancelPrefetch()`/`cancelVideoThumbs()` 清空队列并用 `AbortController` 中止在途 fetch, 同时回滚 `prefetched`/`vthumbProbed`. `public/parts.json` 重新生成 (729 函数), `PROJECT-MAP.md` 重新生成.
- 回归测试: 新增 `test/thumbcancel.mjs` (临时实例 + 代理延迟 `/api/thumb` 500ms + headless Chrome). 修复后 7 通过 / 0 失败 (返回 42-64ms, list fetch 10-18ms); 基线 `6b391a6` worktree 5 通过 / 2 失败 (返回 536-2568ms, list fetch 505-2518ms). 已登记 `runall.mjs` 与 `test/README.md`.
- 修复后真实冷缓存复测: O.N.A 返回 68ms (fetch 10.6ms, 进入时 18 个缩略图在途); Vchan 250 图返回 67ms (fetch 6.1ms, 14 个在途). `[实测]`
- 回归: quick 9/9, doc 6/6; `--iso --only=...` 12/12 (selftest 284/0, mobilecheck 48/0, homecardprefs 252/0, e2e 34/0, imgplaceholder 207/0, sputilcheck 104/0, q06routes 962/0 等); 完整 `--iso` 88 项 87 通过 / 1 失败 (唯一 `capcheck` 为可用空间读数瞬时波动, 单独重跑 123/0); fwlint 零全角, bomlint 无 BOM. `[实测]`
- 临时配置 `browseSource` 已恢复 `auto`; 测试产生的 `.thumbcache*` 副本已清理; 真实 8787 仍在运行 (PID 18912).

未解决事项:

- 完整 `--iso` 全量唯一失败 `capcheck` 为环境读数波动 (页面 229.2 GB vs 服务端 228.5 GB, 容差 0.3 GB), 单独重跑 123/0, 非本次改动引入.
- 修复提交 `2be645c` 已推送 `origin/main`; 全量结果补记随文档提交推送.

下一步: 无, 已收口.

最后更新时间: 2026-12-24
