# T-20261224-06 验收结论

任务编号: T-20261224-06
验收者: lead

## 结论

[PASS] 接受

## 逐项核对 (对照任务包验收标准)

1. 清缓存重启后用真实 Chrome 与真实目录复现: [实测] 冷缓存进入 O.N.A (414 张约 10MB PNG) 后 500ms `history.back()` 返回 1924ms, 其中 `/api/list` fetch 1876.8ms; 在途媒体请求 29 个; 热/无在途时返回 54-64ms. 通过.
2. 区分慢在哪: [实测] 同时刻 Node 直接请求 `/api/list` 3-5ms, 服务端日志同请求 0-1ms; 页面内 fetch 在摘除当前网格 30 个 `<img>` 源后从 429-637ms 降到 6-11ms; 证明慢在浏览器同源连接被缩略图请求占满, 非服务端事件循环/线程池/磁盘瓶颈. 通过.
3. 修复与确定性回归: [实测] `load()` 开头调用 `cancelListMedia()` 取消旧网格在途图片与预取; 修复后 O.N.A 返回 68ms, Vchan 返回 67ms; 新增 `test/thumbcancel.mjs` 修复后 7/0 (返回 42-64ms), 基线 worktree 5/2 (返回 536-2568ms). 通过.
4. 回归与文档: quick 9/9, doc 6/6, 隔离定向 12/12 (selftest 284/0, mobilecheck 48/0, homecardprefs 252/0, e2e 34/0, imgplaceholder 207/0, sputilcheck 104/0, q06routes 962/0 等); fwlint 823 文件零全角, bomlint 无 BOM; ARCHITECTURE/BACKLOG/test README/runall/parts.json/PROJECT-MAP 已同步. 通过.

## 残余

- 完整 `--iso` 全量 88 项 87 通过; 唯一失败 `capcheck` 为可用空间读数瞬时波动 (容差 0.3 GB), 单独重跑 123/0, 与本次改动无关.
- 修复提交 `2be645c` 已推送 `origin/main`; 全量结果补记随文档提交推送.
