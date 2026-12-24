# T-20261224-03 验收结论

任务编号: T-20261224-03
验收者: lead (甲方 2026-12-24 全权委托规划,实施,验收)

## 结论

[PASS] 接受

## 逐项核对 (对照方案 §10 与任务包验收标准)

1. 进入 `其他 (I:)/(beta)视频/av` 不再逐视频读 moov: [实测] 真实 8787 新代码 `/api/list` 首次 70ms, 日志 `stat=3ms`; 对照改造前热态 `stat=95ms` (排查报告).通过.
2. `/api/list` 视频条目不含 `native`: [实测] 131 条中 129 视频 `withNative=0`; `mp4async` 断言 6 个夹具均无 `native` 自有属性.通过.
3. `/api/play/plan` 按需判定准确: [实测] 129 个视频逐一 plan 全为 native=true; `mp4async` 覆盖 H.264+AAC/AC3/MPEG-4/坏文件/MOV 结论正确; 隔离实例 `plan 12ms`.通过.
4. 角标不丢: 本次未改动时长/类型/分辨率角标与缩略图; `probe` 正常返回 durationSec/width/height/video/audio; `selftest` 相关断言通过.通过.
5. 回归套件: `mp4async` 19/0, `transcodecheck` 133/0, `channels` 10/0, `q06routes` 962/0, `playcancel` 20/0, `selftest` 284/0, `--tier=quick` 9/9, `--only=doc` 6/6; 隔离全量 86 项 82 项通过, 4 项失败已定位为端口占用 (3 项, 其中 exccheck 以基线 worktree 证明同样失败) 与本文档标点 (1 项, 已修正复验).通过.
6. 契约/测试说明/任务状态同步: ARCHITECTURE/CONFLICTS/CAPACITY/PROJECT-MAP/test/README/runall/BACKLOG 已更新; brief/status/report/verdict 齐备.通过.
7. 有 ffmpeg 时直出视频先问 plan,不弹选择框: `setupVideo` 分派 `else if (canRemux) setTimeout(planThenMaybeAsk, 0)`; `applyPlan plan.native` 直出并安排 `vSpinTimer` 4 秒兜底; `planThenMaybeAsk` 仅"需弹选择屏"才预选默认轨.`selftest` 普通片走 native:true 通过.通过.
8. 11 个异步函数已删除,文档/索引同步: 全库 grep 零命中; `PROJECT-MAP` 重新生成后 async 名称消失; `node --check server.js` 通过.通过.
9. 直出 `vSpinTimer` 4 秒兜底; 非 native 进选择屏前控制条收起: `applyPlan` `plan.native` 分支设 `v.src` 后 `clearTimeout` + 重新安排 `vSpinTimer`; 非 native 置 `triedRemux=true`,`clearTimeout(vSpinTimer)`,`setViewerControls(false)`; `openChoose` 在选择屏前再显式 `setViewerControls(false)`; `reopenChoose` 的 `lastChoose` 分支同样走 `openChoose`.`selftest` 284/0.通过.

## 未阻塞的残余

- 隔离全量中 3 个套件因本机系统进程占用固定端口 (8806 msedgewebview2, 8902 nvcontainer) 失败; 换端口复验通过, exccheck 以基线 worktree 证明同一失败.未改这些测试源码的端口逻辑 (不属本任务范围).
- 真实 8787 由 lead 直接用 `node server.js` 托管, 托盘未恢复.
- 未推送远端.

## 提交

本任务产品改动,测试改动与文档/任务包一并提交到本地 `main` (不推送).
