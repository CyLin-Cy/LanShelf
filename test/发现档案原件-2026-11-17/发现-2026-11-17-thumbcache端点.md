<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
# 发现-2026-11-17 thumbcache 端点两项

状态: 仅记录(2026-11-17 11:10). 项目代码未改动.
来源: 复核 `计划-2026-11-17-权限锁覆盖.md` 与 `计划-2026-11-17-视频播放权限项.md` 时的顺带发现.
两项都不在既有两份计划的范围内, 单独立档.

---

## 发现 1: `/api/thumbcache` 的 `reindex` 分支是死分支, 且权限键挂错

### 1.1 事实(源码)

`server.js:10084`:

```js
if (action === 'reindex') {
  const r = reindexSearch();
  log(`搜索索引已重建:${r.had ? `丢掉旧的 ${fmtBytes(r.freed)}` : '之前还没有索引'}`);
  return sendJson(res, 200, { removed: r.had, freed: r.freed, ...indexStat() });
}
```

它位于 `/api/thumbcache` 块内, 因此吃的是该端点的端点级闸 `admPerm(req, 'cache')`(`server.js:10034`).

同一件事在 `/api/searchcfg` 里还有一份, `server.js:10421`:

```js
if (action === 'reindex') {
  const r = reindexSearch();
  log(`搜索索引已重建:${r.had ? `丢掉旧的 ${fmtBytes(r.freed)}` : '之前还没有索引'}`);
  return sendJson(res, 200, { removed: r.had, freed: r.freed, ...indexStat() });
}
```

两段**逐字相同**, 只差所在端点. 后者吃 `admPerm(req, 'search')`(`server.js:10415`).

### 1.2 前端只调后者

- 全仓 `action: 'reindex'` 只出现 **1 次**: `public/index.html:22988`, 发往 `/api/searchcfg`.
- 前端对 `/api/thumbcache` 的 action 集合里没有 `reindex`(11:10 逐个抓过).
- 托盘与内部调用直接走函数, 不发 HTTP, 所以也不会命中这个分支.

推论: `/api/thumbcache` 的 `reindex` 分支**没有任何调用方**.

### 1.3 两个问题

1. **死分支**: 一份重复的实现, 没有调用方. 与项目既有判据一致 -- 本轮的
   `POST /api/theme` / `GET /api/admin/whoami` / `fb-sp-open` 都是按同一条理由删掉的.
2. **权限键错配**: 就算有第三方脚本调它, 拿到的闸也是 `cache`(清缓存),
   而不是 `search`(搜索与索引). 等于"能清缓存的人可以重建搜索索引", 与
   `[搜索与索引]项目,操作权限` 的 desc("切换搜索引擎, 重建或删除索引")直接矛盾.

### 1.4 建议处置(未动手)

- **删掉 `thumbcache` 的 `reindex` 分支**(`server.js:10084-10089`).
  它与 `searchcfg` 那份完全重复, 删掉不减少任何能力.
- 删完 `/api/thumbcache` 的 action 由 15 变 14, 连带两处要改:
  - 覆盖计划第 5 节那条"15 个 action 全部 403"的断言数量;
  - 发现 2 的兜底文案(见下).
- 若判定要保留(例如有外部脚本依赖), 则必须把闸改成 `search`, 并在注释里写明为什么
  同一件事有两个入口.

### 1.5 证据强度

- 源码事实: 两个分支逐字相同; 前端 `action: 'reindex'` 只有 1 次且发往 searchcfg.
- 推论(未实测): "没有任何调用方" 依赖"全仓 grep 前端 + 托盘不走 HTTP"两条,
  未跑第三方客户端验证. 删之前建议再 grep 一次 `tools/` 与 `test-manual/`.

---

## 发现 2: `thumbcache` 的兜底 400 文案只列了 8 个 action

### 2.1 事实

`server.js:10409`(端点末尾的兜底分支):

```js
return sendError(res, 400, 'action 只能是 clear / setDir / auto / video / engine / format / ffmpeg / sharp');
```

实际该端点有 **15 个** action:

```
clear  reindex  transcoder  probe  setDir  prevClear  prevOpen  prevMove
auto   video    browse      engine format  ffmpeg     sharp
```

文案缺 6 个: `reindex` / `transcoder` / `probe` / `prevClear` / `prevOpen` / `prevMove`.

### 2.2 影响

- **功能无碍**: 这 6 个都有自己的分支, 正常请求走不到兜底.
- **提示会误导**: 只有当请求带了未知 action 时才触发; 那时用户会以为
  "transcoder 不是这个端点的合法动作", 实际是.
- 与项目里已有的教训同类: `auditDel` 的 desc 曾写"前 4 项", 拆项后成了过期数字,
  后来改成不带数字的说法才彻底解决.

### 2.3 建议处置(未动手)

**不单独改, 并入拆项计划一起做.** 理由:

- `计划-2026-11-17-视频播放权限项.md` 的方案甲要把 `ffmpeg` / `transcoder` / `probe`
  搬到 `/api/playcfg`, 那时这条文案**必须**改(不提 transcoder 就自相矛盾).
- 到那时一次改对: 新端点写它自己的 3 个, `thumbcache` 写剩下的.
- 若发现 1 也一起做(删 reindex), 剩余数量是 11(15 - 3 - 1).

### 2.4 更抗腐烂的写法

不要在文案里列举 action. 三种选择:

1. `action 不在支持列表内`(不带清单) -- 最省, 但排查时少一条线索.
2. 用常量拼: 服务端把所有 action 名收进一个 `Set` 或数组, 分派与文案共用它
   (项目里 `TRANSCODERS.has(want)` 就是这个套路).
3. 维持列举, 但加一条断言: 文案里出现的 action 数 == 实际分支数.
   (成本最高, 但改不动脑子)

倾向第 1 或第 2 种. 若选第 2, 顺带解决"新增 action 忘了加白名单"这类问题.

---

## 3. 与既有两份计划的关系

| 计划 | 受影响的点 |
| --- | --- |
| `计划-2026-11-17-权限锁覆盖.md` | 第 5 节"15 个 action 全部 403": 若发现 1 删掉分支, 数量变 14 |
| `计划-2026-11-17-视频播放权限项.md` | 方案甲搬走 3 个 action, 发现 2 的文案那时必须改 |

两份计划都不阻塞本文件的两项. 本文件只是记录, 处置时机由用户定.
