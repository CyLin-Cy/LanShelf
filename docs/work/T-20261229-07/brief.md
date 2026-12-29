# T-20261229-07 任务包: 设置页草稿与状态

任务编号: T-20261229-07

任务名称: 修复设置页 dirty 隔离, 保存失败回滚, 登录气泡 Esc 和过期 sid 状态

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-06: 保存封面不再清掉整个缓存分区的 dirty.
2. 修复 F-11: 缓存上限模式保存失败时界面恢复旧值.
3. 修复 F-12: 设置页登录气泡的 Esc 能正常关闭.
4. 修复 F-13: 过期 `fb-admin` sid 不再显示已登录胶囊.

## 背景摘要

审查在设置页复现:

- 缓存目录输入 dirty 后切换封面并保存自动开关, dirty 被清, 草稿失去保护.
- 缓存上限模式保存 500 后, UI 仍显示新档位, `SP.thumb.capMode` 为旧值.
- 设置页打开登录气泡后按 Esc 不关闭, 焦点仍在输入框.
- 残留无效 sid 时胶囊显示 `ghost-admin` 已登录, 正文只读.

详细证据见桌面审查报告 F-06, F-11, F-12, F-13.

## 覆盖问题

- F-06 [P1]: 封面保存清掉整个缓存分区 dirty.
- F-11 [P2]: 缓存模式保存失败后 UI 状态不一致.
- F-12 [P2]: 设置页登录气泡 Esc 被吞.
- F-13 [P2]: 过期 sid 胶囊仍显示已登录.

## 允许修改的文件

- `public/index.html`
- `public/parts.json`
- `test/q07behavior.mjs`, `test/q07stores.mjs`, `test/setwrite.mjs`, `test/numcheck.mjs`, `test/selftest.js`
- `test/runall.mjs`
- `docs/work/T-20261229-07/**`

## 只读范围

- `server.js`, `src/`, `tray*.ps1`, `public/app.css` (若必须改样式, 先登记).
- `docs/current/` 作为契约参考.

## 明确排除

- 不改后台任务身份模型 (T-20261229-05).
- 不改图片灯箱 (T-20261229-09).
- 不改服务端 429 响应 (T-20261229-04).

## 已知候选事实

- `spFetch` 将 `/api/covers` 和 `/api/thumbcache` 都映射到 `cache` 分区并清全部 dirty [读码].
- `spCapFlush` 失败只 toast, 不重画/回滚 [读码].
- 设置页捕获阶段 Esc 监听在 `spOpen()` 为真时 stopPropagation [读码].
- `spLoadConfig` 403 只设 `SP.admin=false`, 不清 `SP.auth` [读码].
- 四项交互均已有浏览器探针输出 [实测].

## 验收标准

1. 缓存目录/缓存数值 dirty 后保存封面, 草稿 dirty 仍保留; 回到缓存分区不被旧值覆盖.
2. 缓存模式保存失败后 UI 与 `SP.thumb` 一致, 并显示失败提示.
3. 登录气泡按 Esc 关闭, 焦点回到胶囊; 设置页其他浮层 Esc 行为不回归.
4. 过期 sid 或服务端 `me.admin=false` 时清除本地 auth, 显示未登录/只读状态.
5. 设置页和主页相关浏览器回归通过.

## 检查命令

- `node test/q07behavior.mjs`
- `node test/q07stores.mjs`
- `node test/setwrite.mjs`
- `node test/numcheck.mjs`
- `node test/selftest.js`
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录 dirty 域设计, 失败回滚路径和状态清理路径.
- 提供四项缺陷的浏览器探针结果.
- 标注 `[实测]` / `[读码]`.

## 依赖关系

- 依赖 T-20261229-03.
- 与 T-20261229-05, T-20261229-09 共享 `public/index.html`, 必须串行.
