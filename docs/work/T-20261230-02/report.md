# T-20261230-02 (F-02) 报告

任务编号: T-20261230-02
完成日期: 2026-12-30
负责人: w0-fix02
基线: ed643e5 (含 T-20261230-01 F-01 修复)
状态: 待验收 (review)

## 1. 结论

F-02 已修复 [实测]. `spCapPanel` 的三个可编辑数值框 (`spCapRatio` / `spCapCeil` / `spCapFixed`) 渲染时带 `data-dirty-domain="cap"`; 输入时 `spSyncMarkDirty` 将域复制到 `data-sync-dirty-domain`; `POST /api/thumbcache` 的 `action='cap'` 成功出口调用 `spSyncClearDirtyDomain('cap')` 时能够命中并清除 `data-sync-dirty`, `SyncBus.dirtyAt` 键与 cache 分区渲染挂起状态.

## 2. 改动摘要

| 文件 | 改动 |
| --- | --- |
| `public/index.html` | `spCapPanel` 内局部 `num()` 模板在 `type="number"` 前增加 `data-dirty-domain="cap"`. 仅改 1 行, 不增删行; 实测 CRLF 26075, 裸 LF 0. |
| `test/q07behavior.mjs` | 新增 5b 段 F-02 真实 headless Chrome 回归; 隔离服务 env 增加 `PLAY_CACHE_MAX: ''` 保证 cap 输入可编辑; 文件头用例说明补第 6 项. |
| `docs/work/T-20261230-02/report.md` | 本报告. |
| `docs/work/T-20261230-02/status.md` | 当前状态更新为 review. |

未修改 `public/app.css`, `server.js`, `src/play-service.js` 或其他文件. 未执行 git commit/push. 工作区中 `server.js` / `src/mkv-parse.js` / `src/play-service.js` / `test/channels.mjs` / `test/mkvread.mjs` / `test/playservice.mjs` 的改动属于并行任务, 本任务未触碰.

## 3. 关键符号与修复路径

- `public/index.html` `spCapPanel` 内局部 `num(id, val, dis, attrs)`: 输出 input, 补 `data-dirty-domain="cap"`. 该助手只在本面板内使用 (`spCapRatio` / `spCapCeil` / `spCapLimit` / `spCapFixed`).
- `spSyncMarkDirty(el)`: 既有逻辑在元素带 `dataset.dirtyDomain` 时写入 `data-sync-dirty-domain`; 修复后三框具备该属性.
- `spFetch` 写请求成功出口: `/api/thumbcache` 且 `action === 'cap'` 映射 `domain = 'cap'`, 调 `spSyncClearDirtyDomain('cap')`.
- `spSyncClearDirtyDomain(domain)`: 只清 `data-sync-dirty="1"` 且 `data-sync-dirty-domain === domain` 的节点, 经 `spSyncClearDirty` 删除 `dirtyAt` 键并 `spSyncRenderRelease()`.
- `spSyncRenderHeld('cache')`: cache 容器内存在 `data-sync-dirty="1"` 时返回 true; 修复后 `action='cap'` 保存成功即不再挂起.
- `spLoadSec('cache')`: 依赖 `spSyncRenderHeld`; 清标后切回 cache 分区可正常重画.

## 4. 回归用例与根因覆盖

`test/q07behavior.mjs` 第 5b 段, 真实 headless Chrome + 隔离服务实例:

- 自动模式经 UI 点击切到 `capMode=auto`, 断言 `spCapRatio` / `spCapCeil` 可编辑且渲染即带 `data-dirty-domain="cap"`.
- 对 `spCapRatio` (37) 与 `spCapCeil` (5) 依次执行: 聚焦输入并派发 `input` -> 断言 `data-sync-dirty="1"`, `dataset.dirtyDomain` 与 `data-sync-dirty-domain` 均为 `cap`, `SyncBus.dirtyAt` 有键, `spSyncRenderHeld('cache')` 为 true; 随后 blur 并派发 `change` -> 真实 `POST /api/thumbcache action='cap'` 成功 -> 断言服务端值与 `SP.thumb` 更新, `data-sync-dirty` 与 `data-sync-dirty-key` 清除, `dirtyAt` 为空, held 释放.
- 外部 `POST /api/thumbcache action='cap'` 触发 SSE 广播 -> 断言 cache 节点被替换并显示服务端新值, 无草稿残留.
- 切到 search 分区再切回 cache 分区 -> 断言重新渲染出新节点, 值来自服务端, held 为 false, `dirtyAt` 为空.
- 手动模式经 UI 点击切到 `capMode=manual`, 断言 `spCapFixed` 可编辑且带 `data-dirty-domain="cap"`, 再执行同一套输入/保存/SSE/切回断言 (23 -> 27).
- 用例期间无 JS 异常或未处理拒绝.

修复前仅产品代码未修时同测试 [实测]:

```text
通过 138 / 失败 14
XX  自动模式 cap 输入框渲染即带 data-dirty-domain="cap"  -> {"mode":"auto","ratio":{"attr":"","disabled":false},"ceil":{"attr":"","disabled":false}}
XX  F-02 spCapRatio 输入后 dirty 域为 cap 且 cache 渲染挂起  -> {"id":"spCapRatio","dirty":"1","dirtyDomain":"","syncDomain":"","key":"spCapRatio","inAt":true,"held":true,"focusIn":true}
XX  F-02 spCapRatio 保存 action=cap 成功: data-sync-dirty 清除, dirtyAt 清空, held 释放  -> {"ms":-1,"saved":{"exists":true,"value":"37","dirty":"1","keyInAt":true,"dirtyKeys":["spCapRatio"],"held":true,"qHeld":true,"serverField":37}}
XX  F-02 spCapRatio SSE 失效后 cache 重画为服务端值且无草稿残留  -> -1
XX  F-02 spCapRatio 切走再切回 cache 可重画且草稿保护解除  -> -1
... spCapCeil / spCapFixed 同类失败, 共 14 条
```

修复后 [实测]:

```text
通过 152 / 失败 0
```

基线 `q07behavior` 为 128 条通过, 本任务新增 24 条断言; 第二次独立复跑同为 `通过 152 / 失败 0`.

## 5. 测试命令与真实输出 [实测]

### 5.1 q07behavior

命令: `node test/q07behavior.mjs`

```text
== 5b. F-02 cap 三输入框 dirty 域: 保存清标, SSE 失效与切回 cache 重画 ==
  OK  F-02 spCapRatio 输入后 dirty 域为 cap 且 cache 渲染挂起
  OK  F-02 spCapRatio 保存 action=cap 成功: data-sync-dirty 清除, dirtyAt 清空, held 释放
  OK  F-02 spCapRatio 外部写入 action=cap 触发广播
  OK  F-02 spCapRatio SSE 失效后 cache 重画为服务端值且无草稿残留
  OK  F-02 spCapRatio 切走再切回 cache 可重画且草稿保护解除
  OK  F-02 spCapCeil 输入后 dirty 域为 cap 且 cache 渲染挂起
  OK  F-02 spCapCeil 保存 action=cap 成功: data-sync-dirty 清除, dirtyAt 清空, held 释放
  OK  F-02 spCapCeil 外部写入 action=cap 触发广播
  OK  F-02 spCapCeil SSE 失效后 cache 重画为服务端值且无草稿残留
  OK  F-02 spCapCeil 切走再切回 cache 可重画且草稿保护解除
  OK  F-02 spCapFixed 输入后 dirty 域为 cap 且 cache 渲染挂起
  OK  F-02 spCapFixed 保存 action=cap 成功: data-sync-dirty 清除, dirtyAt 清空, held 释放
  OK  F-02 spCapFixed 外部写入 action=cap 触发广播
  OK  F-02 spCapFixed SSE 失效后 cache 重画为服务端值且无草稿残留
  OK  F-02 spCapFixed 切走再切回 cache 可重画且草稿保护解除
== 结果 ==
通过 152 / 失败 0
```

### 5.2 q07syncfail

命令: `node test/q07syncfail.mjs`

```text
== 6. no page errors ==
  OK  no uncaught page errors during scenario
36 通过 / 0 失败
```

### 5.3 check:doc

命令: `npm run check:doc`

首轮与并行任务 `docs/work/T-20261230-07/brief.md` 的 14 处全角顿号冲突, 输出 `SUMMARY 5/6 通过, 失败: fwlint`; 该文件属其它任务, 本任务未改动. 对方修正后复跑:

```text
[ok] fwlint      1010 文件, 零全角
[ok] versionlint 完成
[ok] themelint   完成
[ok] partlint    完成
[ok] changeloglint完成
COUNTS selected=6 passed=6 failed=0 skipped=0
SUMMARY 6/6 通过, 总耗时 4.9s
```

### 5.4 npm test

命令: `npm test`

```text
[ok] fwlint      1010 文件, 零全角
COUNTS selected=10 passed=10 failed=0 skipped=0
SUMMARY 10/10 通过, 总耗时 5.9s
```

### 5.5 setcheck 隔离实例

命令: `node test/runall.mjs --iso --only=setcheck --iso-port=8795 --timeout=300000`

```text
隔离实例  http://127.0.0.1:8795/ (临时目录 C:\Users\CyLin\AppData\Local\Temp\lanshelf-iso-JQNrwr)
通过 669 / 失败 0
[ok] setcheck    669 通过 / 0 失败         2m37s
COUNTS selected=1 passed=1 failed=0 skipped=0
SUMMARY 1/1 通过, 总耗时 2m37s
```

### 5.6 相关结构断言

命令: `node test/syncaliascheck.mjs`; `node test/syncgatecheck.mjs`

```text
syncaliascheck: 通过 11 条, 失败 0 条
syncgatecheck: 通过 9 条, 失败 0 条
```

## 6. 残余风险

- `num()` 同时给自动模式只读禁用的 `spCapLimit` 也输出 `data-dirty-domain="cap"`; 该框 disabled 不产生 input 事件, 不会进入 dirty, 无功能影响, 但未单独断言.
- GB/TB 行内单位切换只改写现有节点的 value/min/max/step, 不重建节点; 域属性应保留, 但本次新增用例未覆盖单位切换路径, 由既有 cap 相关回归与 setcheck 兜底.
- 新 Chrome 用例仅覆盖本机管理员视角; 远程管理员在 cache 权限开启时共享同一渲染与 `spFetch` 路径, 未另做远程 Chrome 用例.
- `spSyncClearDirty` 不清 `data-sync-dirty-domain`, 下一次输入由 `spSyncMarkDirty` 从 `dataset.dirtyDomain` 重新写入; 现存逻辑一致, 无残留状态风险.
- 测试服务 env 固定 `PLAY_CACHE_MAX: ''` 以保持输入可编辑; 若后续要覆盖 envLocked 分支, 需在该用例内单独设置.

## 7. 证据强度

- 修复前后行为对照, 所有指定测试命令及真实输出: [实测].
- 根因定位与符号路径: [读码] 并经修复前 14 条失败 [实测] 印证.
- 未执行工作区其它并行任务改动相关测试; 本任务仅对自身改动负责.
