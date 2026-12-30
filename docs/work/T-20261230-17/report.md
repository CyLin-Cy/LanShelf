# T-20261230-17 (F-03 + F-04 + F-05) 实施报告

任务编号: T-20261230-17
实施者: lead
完成时间: 2026-12-30
基线提交: fb44f41 (T29 完成)

## 1. 改动摘要

- public/sp-shell.js createSyncWiring:
  - render 新增 thumb: () => r.spRenderThumb(); cache 改为先 spRenderCache, 若 spSyncRenderHeld('thumb') 为假再 spRenderThumb (render 键序 cache, thumb, search, play, admin, log, global, folders, users 共 9 键).
  - containers 拆出独立 thumb: ['#spThumbBody']; cache 只含 ['#spCacheBody'] (共 8 键).
- public/index.html F-03:
  - 新增 spSyncHoldOnLoad(sec): 若 spSyncRenderHeld(sec) 为真则置 SyncBus.renderQ[sec].held=true/heldAt 并返回 true.
  - 新增 spSecRender(sec): 先过 spSyncHoldOnLoad(sec), 未被挂起时直接调用 spRenderThumb/spRenderCache/spRenderPlay/spRenderSearch 对应函数.
  - spLoadSec 的 thumb 分支: await spLoadThumb(); SP.acc = spAccLoad(); if (spSyncHoldOnLoad('thumb')) return; spSecRender('thumb'); return;
  - spLoadSec 的 cache 分支改用 spSyncHoldOnLoad('cache') + spSecRender('cache'); play 分支 await spLoadThumb(); SP.acc = spAccLoad(); if (!spSyncHoldOnLoad('play')) spSecRender('play'); await spLoadJobs(); search 分支 await spLoadSearch(); SP.acc = spAccLoad(); if (spSyncHoldOnLoad('search')) return; spSecRender('search'); return;
  - 各事件处理器的直接重画 (spRenderThumb/spRenderCache/spRenderPlay/spRenderSearch) 统一替换为 spSecRender('thumb'|'cache'|'play'|'search'), 替换数 12/9/5/8.
- public/index.html F-04 spFetch 写成功清标逻辑:
  - 解析请求体 jb/action; 新增 clearFields 映射:
    - /api/searchcfg: clearSec=search; action=set 且 jb.cfg 为对象时 clearFields=Object.keys(jb.cfg); action=defaults 时 clearFields='*'; 其它 action 不清.
    - /api/playcfg: clearSec=play; 仅 action=ffmpeg 时 clearFields=['spFfmpegPath']; transcoder/probe 不清.
    - /api/users: clearSec=users; clearFields=['spf_name','spf_p1','spf_p2'].
    - /api/admin/config: clearSec=admin; 按 jb.idleMinutes / jb.maxMinutes 推入 spAdmIdle / spAdmMax; 其它字段不清.
    - /api/roots, /api/browseopts: clearSec=folders; clearFields=[] (只释放挂起, 不清草稿).
    - /api/covers 与 /api/thumbcache 已映射 action (cover/covers, cap, auto, setDir, video) 维持按 domain 清; 未映射 thumbcache action 不清草稿.
  - 新增 spSyncClearDirtyFields(sec, fields): 遍历 SyncWiring.containers[sec] 中 [data-sync-dirty="1"], 字段标识取 data-sk || data-sync-dirty-field || id || name 小写匹配; fields='*' 清所有带标识的 dirty.
  - 结尾: domain 存在走 spSyncClearDirtyDomain(domain); 否则 clearFields 非空走 spSyncClearDirtyFields(clearSec, clearFields); 否则 spSyncRenderRelease().
- public/index.html F-05 spAuthClear:
  - 在 resetSpecHadData(SyncBus.specs) 后, 遍历 SyncBus.renderQ 将所有 q.held=false, q.heldAt=0, 再调用 spSyncClearAllDirty() (先释放 held 再清标, 避免清标过程触发补画).
- public/parts.json: 重新生成 (764 top-level, home 90 / set 356 / both 318).
- 测试:
  - test/syncwiringcheck.mjs: render 期望 9 键, containers 期望 8 键 (cache 只含 #spCacheBody, thumb 含 #spThumbBody), expectMap 增加 thumb: ['spRenderThumb'], 隔离断言 cache/thumb 各 1 项.
  - test/q07behavior.mjs: 播放分区保存场景改为断言保存转码器后 #spFfmpegPath 草稿与 dirty 保留; 随后模拟 POST /api/playcfg action=ffmpeg 提交 ffmpeg 字段, 断言该字段清标并更新为服务端值.
  - test/q07stores.mjs: 新增第 9 节 T17/T27 源码契约断言 (T17 相关 6 条: F-03 x2, F-04 x2, F-05, sp-shell 分组).

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node test/syncwiringcheck.mjs` | 26 通过 / 0 失败 |
| `node test/q07stores.mjs` | 81 通过 / 0 失败 |
| `node test/q07behavior.mjs` | 154 通过 / 0 失败 |
| `node test/q07syncfail.mjs` | 36 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1100 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 (含 commentlint/partlint) |
| `node test/runall.mjs --iso --only=setcheck --iso-port=8793 --timeout=300000` | 669 通过 / 0 失败 (2m36s) |
| `npm test` | quick 10/10 通过 |

## 3. 残余风险

- 字段清标按 data-sk / data-sync-dirty-field / id / name 小写匹配; 新增输入框若既无这些标识又未映射 domain, 保存后其 dirty 需等 30s 超时或身份清理.
- spSecRender 只覆盖 thumb/cache/play/search 四个分区; admin/log/folders/users 仍走原渲染路径.
- 完整 --iso 全量门禁未跑, setcheck 单独隔离运行.

## 4. 证据强度

- [实测]: 上表命令输出与 q07behavior 播放保存场景.
- [读码]: public/index.html spFetch/spSyncClearDirtyFields/spSyncHoldOnLoad/spSecRender/spLoadSec/spAuthClear; public/sp-shell.js createSyncWiring.
- [推断]: 无.

## 5. 2026-12-31 全量门禁跟进

- `node tools/dev/gate.mjs --full` 首轮暴露 test/synclive.mjs 的 0a 静态自检仍按 T17 之前的 spFetch 形态 (1600 字符窗口找 spSyncClearDirtyDomain, 并要求 spSyncClearAllDirty(clearSec) 回退).
- 已把该断言更新为 T17 字段级契约: 写成功按域 (spSyncClearDirtyDomain) 或字段 (spSyncClearDirtyFields) 清 dirty, 其余只 spSyncRenderRelease; 不再要求分区级全清. 单跑 synclive 121/0, 最终全量门禁 iso-full 117/118 (1 skip) 通过.
- 跟进提交 b3b5a12; 完整门禁记录见 docs/work/T-20261231-01/.