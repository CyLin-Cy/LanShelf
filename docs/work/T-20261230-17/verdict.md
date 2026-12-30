# T-20261230-17 (F-03 + F-04 + F-05) 验收结论

任务编号: T-20261230-17
验收者: lead
验收日期: 2026-12-30
基线提交: fb44f41

[PASS] 接受

## 复核依据

- [读码] spLoadSec 的 thumb/cache/play/search 四个分支均先经 spSyncHoldOnLoad 再 spSecRender; 动作保存后的直接重画统一走 spSecRender 并受 held 门约束.
- [读码] createSyncWiring 输出 9 个 render 键与 8 个 containers 键; #spThumbBody 拆为独立 thumb 容器, cache 容器只含 #spCacheBody.
- [读码] spFetch 写成功按域/字段清 dirty: searchcfg 按 jb.cfg 键或 defaults, playcfg 仅 ffmpeg 清 spFfmpegPath, admin/config 按 idleMinutes/maxMinutes, users 清三个账号输入框, roots/browseopts 与未映射 thumbcache action 只释放挂起.
- [读码] spAuthClear 先释放全部 renderQ[*].held/heldAt 再 spSyncClearAllDirty().
- [实测] syncwiringcheck 26/0, q07stores 81/0 (含 T17 契约断言 6 条), q07behavior 154/0 (播放分区保存场景已更新), q07syncfail 36/0, setcheck 669/0, fwlint 1100 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- 新增输入框若既无 data-sk/data-sync-dirty-field/id/name 标识又未映射 domain, 保存后 dirty 需等 30s 超时或身份清理.
- 完整 --iso 全量门禁未跑, setcheck 单独隔离运行.
