# T-20261224-06 报告

任务编号: T-20261224-06
基线: `6b391a6` (main)
实施者: lead

## 1. 结论

[实测] 返回上一级很慢的根因在浏览器侧: 冷缓存进入缩略图多的目录时, 一批 `/api/thumb` 请求占满了浏览器对同源(127.0.0.1:8787)的 6 个 HTTP/1.1 连接; `load()` 要等 `/api/list` 返回后才替换旧网格, 旧网格的 `<img>` 仍在继续加载, 于是返回上级的 `/api/list` 排在未完成的缩略图请求后面. 服务端 `/api/list` 本身实测 0-1ms, 不是瓶颈.

[实测] 修复后: `load()` 在发 `/api/list` 之前先取消旧网格在途的图片/缩略图请求与预取, 连接立刻释放, 返回上级从 1924ms 降到 68ms (真实冷目录 O.N.A); 确定性回归 `test/thumbcancel.mjs` 修复前失败 (返回 536-2568ms), 修复后通过 (返回 42-64ms).

## 2. 复现步骤

1. 停止/重启前把真实缩略图缓存 `C:\Users\CyLin\AppData\Local\LanShelf\cache\.thumbcache` 改名备份 (相当于清空缓存); 通过托盘监督重启真实 8787 (多次重启后 PID 依次为 9128/4120/18992/16012/13436/18912).
2. 真实 8787 的 `config/thumbs.json` 原为 `browseSource=auto` (仅超过 2MB 的大图走缩略图). 为让 96-250 张图片全部走 `/api/thumb`, 临时把 `browseSource` 改为 `thumb` (测完已恢复 `auto` 并核对 `/api/config` 生效值为 auto).
3. 用 headless Chrome (CDP) 打开 `http://127.0.0.1:8787/`, 依次 `load(B)` -> `load(C)`, 等 C 的卡片渲染并出现一批在途 `/api/thumb`, 再 `history.back()` 回 B, 记录点击到 B 渲染完成的耗时, 以及页面内 `/api/list` fetch 的起止耗时.
4. 关键夹具: B=`数据 (H:)/等待处理(本子)`, C=`O.N.A [HS2 Chara] TYPE 5` (414 张 PNG, 每张约 10-12MB, HDD); 辅助夹具: `[Vchan] 千娇百媚 1-2 2续` (250 图), `[23.4ド (イチリ)] 堕天計画3...` (42 图, 约 5MB/张), `I:\(图集)` (96 图), `I:\(beta)视频\av` (129 视频).

## 3. 证据 ([实测])

### 3.1 修复前: 真实目录复现

- `O.N.A` 冷缓存 (证据 `evidence/before-repro-ona.json`):
  - 进入 C 耗时 113ms; 等待 526ms 时在途媒体请求 29 个.
  - `history.back()` 返回 B 耗时 1924ms.
  - 页面内 `/api/list?dir=B` fetch: 点击后 3.4ms 已发出, 但耗时 1876.8ms.
  - 同一时刻脚本直接 Node 请求 `/api/list?dir=B` 3 次: 5ms / 3ms / 3ms.
  - 服务端日志: 浏览器那条 `/api/list?dir=数据 (H:)/等待处理(本子)` 实际处理 0-1ms (返回 200/304).
- `[23.4ド]` 冷缓存 (证据 `evidence/before-probe-at234.json`):
  - 在途 23 个 `/api/thumb` 时, 页面内直接 `fetch('/api/list?dir=B&probe=1')` 429ms.
  - 移除当前网格 30 个 `<img>` 节点后, 在途缩略图降到 2 个 (剩余 2 个是预取 fetch), 同一 fetch 11ms; 随后 `history.back()` 55ms.
- `[Vchan]` 冷缓存 (证据 `evidence/before-probe-vchan.json`):
  - 在途 24 个 `/api/thumb` 时, 页面内 fetch 637ms.
  - 仅摘除 30 个 `<img>` 的 `src/srcset` 属性 (保留节点) 后, 在途缩略图降到 2, 同一 fetch 6ms; 随后返回 56ms.
- 对照: 热缩略图/无在途缩略图时返回上级 54-64ms (图集/av/重跑 ONA 第二次 182ms, 当时 OS 页缓存已热).

### 3.2 修复后: 同场景

- `O.N.A` 冷缓存 (证据 `evidence/after-probe-ona.json`): 进入 C 后 500ms 时在途缩略图 18 个; `history.back()` 返回 B 68ms; `/api/list` fetch 10.6ms.
- `[Vchan]` 冷缓存 (证据 `evidence/after-probe-vchan.json`): 在途缩略图 14 个; 返回 67ms; `/api/list` fetch 6.1ms.
- 确定性回归 `test/thumbcancel.mjs` (临时实例 + 30 张小 PNG + 代理对 `/api/thumb` 延迟 500ms):
  - 修复后 (证据 `evidence/thumbcancel-fixed.log`): 7 通过 / 0 失败; 在途 32 个缩略图时返回 42-64ms, `/api/list` fetch 10.3-17.7ms.
  - 基线 `6b391a6` worktree (证据 `evidence/thumbcancel-baseline.log`): 5 通过 / 2 失败; 同一夹具返回 536ms (另一轮 2568ms), `/api/list` fetch 504.9ms (另一轮 2518.5ms).

### 3.3 为什么不是服务端

- 服务端 `/api/list` 在 sharp 生成 10MB PNG 缩略图期间: Node 直接请求 3-5ms; 服务端日志 0-1ms.
- 页面内 fetch 的耗时与浏览器当前在途 `/api/thumb` 数量同步: 摘除 `<img>` 源后立即从 429-637ms 降到 6-11ms; 服务端未做任何改动.
- 服务端日志还记录到取消的排队任务: `取消缩略图任务:<key>(缩略图请求已取消)` (浏览器关闭请求触发 `cancelQueuedThumb`), 说明客户端取消能及时释放连接.

## 4. 根因机制

[读码] `load()` 先 `await fetch('/api/list?...')`, 返回后才 `render()` 替换 `#main`. 在 await 期间旧目录的网格仍在 DOM 中, `<img loading="lazy" src="/api/thumb?...">` 及 `observePrefetch` 的 2 个 `fetch` 仍继续请求.

[实测+读码] 冷缓存时每个缩略图要服务端现生成: `GEN_CONCURRENCY=3`, `sharp.concurrency(2)`, 10MB PNG 单张约 300-800ms (HDD 冷读更慢). 浏览器对同一源只开 6 个 HTTP/1.1 连接: 3 个正在生成 + 3 个在服务端排队就占满 6 个连接, 其余缩略图在浏览器侧排队. 返回上级的 `/api/list` 也是同源 fetch, 只能等连接释放; 因旧网格缩略图排在前面, 表现为返回很慢. 缩略图命中缓存或加载完成后没有在途请求, 返回就恢复到几十 ms.

## 5. 改动清单

- `public/index.html` (CRLF 完整: CRLF 23262, 裸 LF 0, 无 BOM):
  - `load()` 开头在 `rememberScroll` 之后,`setStatus`/`fetch` 之前调用 `cancelListMedia()`.
  - 新增 `cancelListMedia()`: 调用 `cancelPrefetch()`/`cancelVideoThumbs()`; 摘除 `#main` 内所有 `img` 的 `srcset`/`src`; 清理 `#main` 内指向 `/api/thumb?` 或 `/file?` 的内联 `background-image`.
  - 新增 `cancelPrefetch()`: 清空 `preQueue` 并回滚 `prefetched`, 用 `AbortController` 中止在途预取 fetch 并回滚 `prefetched`.
  - 新增 `cancelVideoThumbs()`: 清空 `vthumbQueue` 并回滚 `vthumbProbed`, 中止在途视频缩略图 fetch 并回滚 `vthumbProbed` (避免返回同一目录时被 `vthumbProbed` 永久跳过).
  - `pumpPrefetch`/`pumpVideoThumbs` 的 fetch 增加 `AbortController` signal, `.finally` 中清理记录; 行为在无 AbortController 环境退化为原样.
- `public/parts.json`: `node tools/dev/parts.mjs` 重新生成, 729 个顶层函数 (新增 3 个均标记 `both`).
- `PROJECT-MAP.md`: `node tools/dev/gen-map.mjs` 重新生成.
- `test/thumbcancel.mjs`: 新增确定性回归 (见 3.2); `test/runall.mjs` 登记; `test/README.md` 补说明.
- `docs/current/ARCHITECTURE.md`: 新增 T-20261224-06 契约条.
- `docs/current/BACKLOG.md`: 新增 T-20261224-06 收口记录.

## 6. 回归 ([实测])

- `node test/runall.mjs --tier=quick`: 9/9 通过.
- `node test/runall.mjs --only=doc`: 6/6 通过.
- `node test/runall.mjs --iso` (完整): 88 项 87 通过 / 1 失败, 耗时 20m51s; 唯一失败 `capcheck` 为可用空间读数瞬时波动 (页面 229.2 GB vs 服务端实测 228.5 GB, 容差 0.3 GB), 单独重跑 `node test/capcheck.mjs` 123 通过 / 0 失败; 全量日志 `evidence/t06-iso.log`. `[实测]`
- `node test/runall.mjs --iso --only=selftest,sputilcheck,syncaliascheck,syncgatecheck,imgplaceholder,mobilecheck,homecardprefs,e2e,playcancel,mp4async,listdims,q06routes`: 12/12 通过 (4m21s); 含 selftest 284/0, mobilecheck 48/0, homecardprefs 252/0, e2e 34/0, imgplaceholder 207/0, sputilcheck 104/0, syncgatecheck 9/0, syncaliascheck 11/0, q06routes 962/0, listdims 14/0, playcancel 20/0, mp4async 19/0.
- `node test/thumbcancel.mjs`: 7 通过 / 0 失败; 基线 worktree 5 通过 / 2 失败.
- `node test/fwlint.mjs`: 823 文件零全角; `node test/bomlint.mjs`: 806 文件无 BOM; `git diff --check` 通过.
- 运行中 `--iso` 测试重写的 T-01/T-02 历史截图已 `git checkout` 还原, 未混入本次改动.

## 7. 残余与说明

- 完整 `--iso` 全量已跑完: 88 项 87 通过, 唯一失败 `capcheck` 为可用空间读数瞬时波动 (容差 0.3 GB), 单独重跑 123/0; 其余全部通过 (含 `selftest`, `mobilecheck`, `homecardprefs`, `e2e`, `imgplaceholder`, `logboundcheck` 等).
- 修复在 `load()` 每次调用时都会取消当前网格的媒体请求 (包括同目录刷新/切标签); 这些图片在新列表渲染后会重新加载/从缓存命中, 常规场景返回仍在几十 ms.
- 仅取消客户端请求; 服务端正在生成的那 3 个任务会自然跑完, 排队中的任务由请求关闭触发取消.
- 临时配置已恢复: `config/thumbs.json` 的 `browseSource=auto`, `/api/config` 确认生效; 测试缓存副本已清理; 真实 8787 仍由托盘托管运行 (PID 18912).
- 修复提交 `2be645c` 已推送 `origin/main`; 全量结果补记随文档提交推送.

## 8. 证据文件

- `evidence/before-repro-ona.json`, `evidence/after-probe-ona.json`
- `evidence/before-probe-at234.json`, `evidence/before-probe-vchan.json`, `evidence/after-probe-vchan.json`
- `evidence/thumbcancel-baseline.log`, `evidence/thumbcancel-fixed.log`, `evidence/t06-iso.log`
- 手动复现脚本在 `%TEMP%\t06\` (`repro.mjs`, `probe.mjs`, `probe2.mjs`), 不入库; 永久回归为 `test/thumbcancel.mjs`.
