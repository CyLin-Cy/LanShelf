# T-20261224-06 任务包

任务编号: T-20261224-06

## 目标

复现并定位 "在约 100 个图片/视频的文件夹 C 中加载缩略图期间, 返回上一级文件夹 B 很慢" 的原因, 实施最小修复并回归.

## 背景摘要

用户 2026-12-24 报告: 冷加载(无缓存)时, B 进入 C 很快; 进入 C 后开始加载视频/图片缩略图; 在缩略图加载期间返回 B 很慢; 不加载缩略图或缩略图已完成时返回 B 很快. 用户建议删除缩略图缓存, 重启项目, 找约 100 个媒体文件的文件夹复现.

## 允许修改的文件

- `public/index.html` (修复: load() 前取消旧网格在途媒体请求与预取)
- `public/parts.json` (重新生成)
- `PROJECT-MAP.md` (重新生成)
- `test/thumbcancel.mjs` (新增回归)
- `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261224-06/**`

## 只读范围

- `server.js`, `src/**`, `config/**`, `logs/**`, 真实缓存目录 `C:\Users\CyLin\AppData\Local\LanShelf\cache\.thumbcache`
- 真实媒体目录 `H:\等待处理(本子)` 下 `O.N.A [HS2 Chara] TYPE 5`, `[Vchan] 千娇百媚 1-2 2续`, `[23.4ド (イチリ)] 堕天計画3...`, `I:\(图集)`, `I:\(beta)视频\av`

## 明确排除的事项

- 不改服务端队列/并发参数 (根因在浏览器侧, 服务端 /api/list 实测 0-1ms)
- 不删除真实媒体文件, 不改 `config/folders.json`; 临时改过的 `browseSource` 已恢复 `auto`

## 已知候选事实

- `GEN_CONCURRENCY = 3`, `sharp.concurrency(2)`; sharp 与 fsp 共用 libuv 线程池 (默认 4). `[读码]`
- 浏览器 HTTP/1.1 同源并发连接上限通常为 6; 返回上级调用 `load(B)` -> `fetch('/api/list?dir=B', {cache:'no-cache'})`. `[读码]`
- 冷缓存 O.N.A (414 张约 10MB PNG) 实测返回上级 1924ms, 其中 /api/list fetch 1876.8ms; 服务端日志同请求 0-1ms. `[实测]`

## 验收标准

1. 清空缩略图缓存并重启真实 8787 后, 用真实 Chrome 与真实约 100 文件目录复现返回上一级耗时, 给出冷/热对照数据.
2. 用浏览器网络事件与服务端日志区分慢在浏览器排队, 服务端事件循环, libuv 线程池还是磁盘 I/O.
3. 修复后同场景返回上级恢复到 100ms 内; 新增确定性回归 `test/thumbcancel.mjs` (代理延迟 /api/thumb 500ms), 修复前失败, 修复后通过.
4. 回归 `quick` / `doc` 与相关隔离套件通过, 文档与任务包落盘.

## 检查命令

- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --only=doc`
- `node test/thumbcancel.mjs`
- `node test/runall.mjs --iso --only=selftest,sputilcheck,syncaliascheck,syncgatecheck,imgplaceholder,mobilecheck,homecardprefs,e2e,playcancel,mp4async,listdims,q06routes`
- `node test/fwlint.mjs`, `node test/bomlint.mjs`, `git diff --check`

## 证据要求

结论标注 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 原始数据见 `docs/work/T-20261224-06/evidence/`.

## 基线提交

`6b391a67e2cad998e1dbdf28a72a6e4766e3de76` (main, origin/main 一致)
