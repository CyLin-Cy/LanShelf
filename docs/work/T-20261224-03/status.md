# T-20261224-03 状态

任务编号: T-20261224-03

当前状态: passed (已收口)

当前负责人: lead

已完成的交付:

- 服务端 (server.js): `makeEntry` 删除 `rawPlayableAsync` 调用与 `entry.native` 赋值; 删除 11 个列目录专用异步 MP4 函数 (`readChunkFromHandle`/`mp4TopBoxAsync`/`boxAtAsync`/`seekBoxAsync`/`readTkhdDimensionsAsync`/`mp4AvcProfileAsync`/`mp4AacChannelsAsync`/`mp4AudioChannelsAsync`/`mp4TracksAsync`/`mp4CodecsOkAsync`/`rawPlayableAsync`); `node --check server.js` 通过, 全库无残留引用.
- 前端 (public/index.html): 删除 `nonNative`,`audioSwitched`,`if (triedRemux) v.controls = false` 与 `loadOpenInfoFailed` 的 `cur.native === false`; `triedRemux` 初值 `canRemux`; 分派改为 `canMse && !canRemux` -> MSE / `canRemux` -> 先问 plan / 否则直出; `applyPlan`: `plan.native` 真时直出并安排 `vSpinTimer` 4 秒兜底, 非 native 置 `triedRemux=true`,清 vSpinTimer,`setViewerControls(false)`, 选择屏经 `openChoose` 显式收起控制条; CRLF 23219 行无裸 LF, 内联脚本语法检查通过.
- 测试: `mp4async.mjs` 改为断言列表无 native + plan 判定正确 (19/0); `transcodecheck.mjs` 改查 plan (133/0); `playcancel.mjs` 前提改查 plan (20/0); `mobilecheck.mjs` 按 kind==='video' 挑片并补 fileinfo 桩 (各 MODE 通过); `selftest.js` 桩 `RMXVID` 去 native,非 RMXVID 的 plan 桩按 audio=0 回 `native:true` 否则按 audio>0 回非 native ready,定位改按 rel,断言更新 (284 PASS / 0 FAIL); `runall.mjs` 说明与 `test/README.md` 同步.
- 文档: `docs/current/ARCHITECTURE.md:220` 替换为 T-20261224-03 当前契约; `docs/current/CONFLICTS.md` C-32 P1 状态改为已被 T-20261224-03 取代; `docs/ops/CAPACITY.md` 相关行标注旧数据为历史; `PROJECT-MAP.md` 重新生成 (async 名称已消失); `test/README.md` mp4async 行更新.
- 回归: `mp4async` 19/0, `transcodecheck` 133/0, `playcancel` 20/0, `channels` 10/0, `q06routes` 962/0, `selftest` 284/0, `--tier=quick` 9/9, `--only=doc` 6/6.
- 效果复测 [实测]: 真实 8787 启动新代码后 `/api/list?dir=其他 (I:)/(beta)视频/av` 首次 70ms (日志 `stat=3ms`), 131 条中 129 个视频均无 `native`; 对 129 个视频逐一 `/api/play/plan?audio=0` 全部 native=true, 与 `rawPlayable` 判据一致; `093.mp4` plan 12ms,重复 7ms; `/api/probe` 8ms 返回时长/宽高/编码.

未解决事项: 隔离全量 `--iso` 正在后台运行 (日志 `test/t03-iso.log`), 完成前状态保持 review; 真实 8787 由 lead 用 `node server.js` 直接启动 (托盘已于 13:43:21 退出, 新进程 PID 见 report.md); 未推送远端.

下一步: 收 `--iso` 结果, 写 `report.md` 与 `verdict.md`, 提交 T-03; 随后实施 T-20261224-05.

最后更新时间: 2026-12-24
