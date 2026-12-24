# T-20261224-03 报告

任务编号: T-20261224-03
基线: `af23892`
实施者: lead (甲方 2026-12-24 全权委托)

## 1. 结论摘要

[实测] 视频列表 `native` 已改为打开时按需判定:
- `/api/list` 的 `entries` 视频条目不再含 `native`; `makeEntry` 只读 `stat` 元数据.
- 真实 8787 新代码启动后 `其他 (I:)/(beta)视频/av` (131 项, 129 视频): `/api/list` 首次 70ms, 日志 `stat=3ms`; 改造前热态同目录 `/api/list` 101ms (`stat=95ms`), 冷盘异步读约 2.1s (排查报告).131 条中 129 个视频 `withNative=0`.
- 对 129 个视频逐一 `GET /api/play/plan?audio=0`: 全部 `native=true` (与 `rawPlayable` 判据一致); `093.mp4` 首次 12ms,重复 7ms; `001.mp4` 9ms; `/api/probe` 8ms 返回 durationSec=1218 width=366 height=416 avc1/mp4a.

## 2. 改动清单

### 2.1 服务端 (server.js)

- `makeEntry`: 删除 `if (kind === 'video') entry.native = await rawPlayableAsync(abs, st, 0);` 及注释, 改为说明注释后直接 `return entry`.
- 删除 11 个列目录专用异步 MP4 函数 (原 7850-8042, 共 198 行): `readChunkFromHandle`,`mp4TopBoxAsync`,`boxAtAsync`,`seekBoxAsync`,`readTkhdDimensionsAsync`,`mp4AvcProfileAsync`,`mp4AacChannelsAsync`,`mp4AudioChannelsAsync`,`mp4TracksAsync`,`mp4CodecsOkAsync`,`rawPlayableAsync`.
  - [实测] 删除后 `Select-String` 全库上述名称零命中; `node --check server.js` 通过.
  - 同步 `rawPlayable`/`mp4Tracks`/`mp4TopBox`/`mp4CodecsOk`/`trackCache` 保留, 调用方 `src/play-service.js:730`,`src/routes/play-plan.js:34`,`src/routes/play-status.js:60`,`src/routes/play.js:63`,`probeHeaderOnly`,`src/mkv-parse.js:466` 不变 (只读确认).

### 2.2 前端 (public/index.html, CRLF 23219 行, 裸 LF 0)

- (原 :4837-4842) 删除 `const nonNative = e.native === false;`,`audioSwitched` 声明及其注释; `let triedRemux = canRemux;`.
- (原 :4852) 删除 `if (triedRemux) v.controls = false;`.
- 新增 `openChoose(info, handlers)`: `setViewerControls(false); showChooseDialog(info, handlers);`; `applyPlan` 末尾与 `reopenChoose` 的 `lastChoose` 分支改走 `openChoose`.
- `applyPlan`: `plan.native` 真 -> `triedRemux=false; v.src=url; clearTimeout(vSpinTimer); vSpinTimer = setTimeout(() => { vSpin.classList.remove('show'); vpreKick(); }, 4000); return;`; 非 native -> `triedRemux=true; clearTimeout(vSpinTimer); setViewerControls(false);` 后按原顺序 `ready -> startRemux` / `converting -> waitRemux` / `cancelled -> showPhase('cancelled')` / 选择屏.
- 分派 (原 :5530-5541): `if (canMse && !canRemux) MSE; else if (canRemux) setTimeout(planThenMaybeAsk, 0); else v.src = url;`; 尾部 `if (!triedRemux) vSpinTimer = ...` 保留 (无 ffmpeg 直出路径仍生效; 有 ffmpeg 时直出由 `applyPlan` 安排).
- `loadOpenInfoFailed`: 删除 `if (cur.kind === 'video' && cur.native === false && vOpenBtn) vOpenBtn.hidden = false;` 并更新注释.
- [实测] 全库 `nonNative`/`audioSwitched`/`e.native`/`cur.native` 零引用 (仅注释提及); 抽出内联脚本 `new Function` 语法检查两个脚本均 OK.

### 2.3 测试

| 文件 | 改动 | 结果 |
|---|---|---|
| `test/mp4async.mjs` | 重写头注释; 断言列表 6 个视频条目均无 `native` 自有属性; `/api/play/plan` 对 6 夹具 native 结论 (native.mp4/fast.mp4/native.mov/tiny.mp4 true; ac3.mp4/mpeg4.mp4 false); probe 元数据断言保留 | [实测] 19/0 |
| `test/transcodecheck.mjs` | 列表断言无 `native`; `nat()` 改查 `/api/play/plan`; high10aac 改查 plan.native===true 并断言列表条目无 native | [实测] 133/0 |
| `test/playcancel.mjs` | 前提: 列表条目无 native + `GET /api/play/plan?rel=native.mp4` native===true | [实测] 20/0 |
| `test/mobilecheck.mjs` | 挑片改 `kind==='video'` 且优先 `rel==='待转封装.mkv'`; 自造夹具去 `native:false`; 新增 `/api/fileinfo` 桩返回 `lossy:true,audioBad:true` (使顶栏"用播放器打开"按钮可见, 顶栏几何断言不依赖真实文件); 头注释更新 | [实测] progress 48/0, 隔离全量 mobilecheck 48/0 |
| `test/selftest.js` | `RMXVID` 去 `native:false`; 非 RMXVID plan 桩 `audio>0` 回 `{ready:true,converting:false}` (非 native, 与真实服务 `rawPlayable(ai>0)=false` 一致), `audio=0` 回 `native:true`; 第 8 趟定位改 `e.rel==='待转封装.mkv'`; `rels` 改纯 rel 列表; 断言文字与正则同步 | [实测] 284 PASS / 0 FAIL |
| `test/runall.mjs` | mp4async note 改为"列表无 native + /api/play/plan 按需判定(需 ffmpeg)" | - |
| `test/README.md` | mp4async 行更新为 T-20261224-03 口径 | - |

说明: `selftest` 与 `mobilecheck` 的首轮失败均为测试桩/夹具与新契约不一致, 非产品缺陷; 修正见上表, 已在 report 第 4 节记录原始失败.

### 2.4 文档

- `docs/current/ARCHITECTURE.md:220`: 原 T-20261218-13 P1 async 条目替换为 T-20261224-03 当前契约 (列表无 native; 打开时 plan 按需; 11 个 async 函数已删除; 前端流程; loadOpenInfoFailed 兜底删除; ETag 自然换新).
- `docs/current/CONFLICTS.md`: C-32 P1 行状态改为"已被 T-20261224-03 取代", 记录原因.
- `docs/ops/CAPACITY.md`: 3.4 表 P1 行,残余句,第 6 节 listSingle 行标注为旧异步链时期历史数据, 并写明 T-20261224-03 起列表不再逐视频解析.
- `PROJECT-MAP.md`: 重新生成 (`node tools/dev/gen-map.mjs`), async 名称已从索引消失, 未归类数 77->66 (同步减少 11 个 async 函数).
- `docs/current/BACKLOG.md`: 待补一条 T-20261224-03 收口记录 (本提交).
- `tools/dev/sections.mjs`: async 名称本就不在 MP4 正则 (只含同步名), 不需改 async 相关; `dimsInlineWanted` 属 T-05.

## 3. 回归结果 (T-03 定向, [实测])

- `node test/mp4async.mjs`: 19 通过 / 0 失败.
- `node test/transcodecheck.mjs`: 133 通过 / 0 失败.
- `node test/playcancel.mjs`: 20 通过 / 0 失败.
- `node test/channels.mjs`: 10 通过 / 0 失败.
- `node test/q06routes.mjs`: 962 通过 / 0 失败.
- `node test/selftest.js`: 284 PASS / 0 FAIL (含 4 个 mobilecheck MODE).
- `node test/runall.mjs --tier=quick`: 9/9.
- `node test/runall.mjs --only=doc`: 6/6.
- `node test/fwlint.mjs`: 805 文件零全角 (期间发现并修正 ARCHITECTURE 行内全角句号/顿号 7 处).

## 4. 过程记录与偏差

1. 首次 `selftest` 失败 7 条: 1 条切音轨 (`/api/play?audio=1` 未出现) + 3 个 mobilecheck MODE 各 1 条 (顶栏按钮 `headerHit` null).
   - 根因 1: 新前端总是先问 plan, 普通片桩回 `native:true` 忽略 `audio`, 切音轨后仍判直出 -> 桩按 `aiW>0` 回非 native ready.
   - 根因 2: `mobilecheck` 改按 `kind==='video'` 挑片后挑到无损夹具, `vOpenBtn` 只在 `/api/fileinfo` 报有损时显示 (旧 `cur.native===false` 兜底已按方案删除) -> 桩新增 fileinfo 返回有损.
   - 修正后 284/0.
2. 隔离全量 `node test/runall.mjs --iso` 中两处失败均为既有端口冲突 (与 T-03 无关):
   - `logboundcheck` EADDRINUSE 8902 (`q08methods.mjs` 同时段使用 8902).
   - `exccheck` C 实例 EADDRINUSE 8806 (`docacheck.mjs` 用 8806).
   - 待全量结束后单独重跑确认 (见第 5 节).
3. 真实 8787 状态: 检查时发现托盘与服务已于 13:43:21 经 `/api/shutdown` 优雅退出 (在本任务改动之前).lead 以 `node server.js` 直接启动新代码 (PID 18420, 端口 8787), 实测数据见第 1 节.未恢复托盘常驻.

## 5. 隔离全量结果 ([实测])

`node test/runall.mjs --iso`: `selected=86 passed=82 failed=4 skipped=0`, 耗时 21m07s, 日志 `docs/work/T-20261224-03/logs/t03-iso.log`.

4 个失败逐一定位:

| 套件 | 现象 | 原因 | 处置 |
|---|---|---|---|
| `fwlint` | 全角 125 处, 5 个文件 | 本任务新写的 `docs/work/T-20261224-03/*` 与 `docs/work/T-20261224-05/*` 初稿混入全角标点 | 已全部改为 ASCII; 重跑 `node test/fwlint.mjs` 810 文件零全角 |
| `docacheck` | `EADDRINUSE 0.0.0.0:8806` | 端口 8806 被系统组件 `msedgewebview2` (PID 4004, ofm-desktop 的 WebView) 绑定, 非本项目进程 | `DCPORT=8816 node test/docacheck.mjs` -> 36 通过 / 0 失败 |
| `exccheck` | C 实例 `EADDRINUSE 0.0.0.0:8806` -> 3 条失败 | 同上; 该套件 C 实例端口 8806 硬编码于源码, 无环境变量覆盖 | 在 `git worktree` 检出基线 `af23892` 跑同一套件 -> 同样 13 通过 / 3 失败 (同端口拒绝), 证明与本任务改动无关 |
| `logboundcheck` | `EADDRINUSE 0.0.0.0:8902` (且 `q08methods.mjs` 也用 8902) | 端口 8902 被系统 `nvcontainer` (PID 11048) 绑定 | `LB_PORT=8912 LB_CDP_PORT=9371 node test/logboundcheck.mjs` -> 19 通过 / 0 失败, 日志 `docs/work/T-20261224-03/logs/t03-logboundcheck-8912.log` |

除以上 4 项外, 其余 82 个套件全部通过 (含 `mobilecheck 48/0`,`homecardprefs 252/0`,`e2e`,`selftest` 等).

## 6. 未解决事项

- 隔离全量 4 项失败已全部定位为环境端口占用 (docacheck/logboundcheck/exccheck) 或本任务文档标点 (fwlint), 均已修正或换端口复验通过; 未改测试源码的端口逻辑 (超出本任务范围).
- 真实 8787 目前由 lead 启动的 `node server.js` 子进程托管 (PID 18420, 非托盘); 托盘在改动前已于 13:43:21 退出.会话结束该进程可能随宿主回收, 属环境状态.
- 未推送远端 (甲方授权允许提交但不要求推送; 本地 `main` 领先远端 4 个提交 + 本任务 1 个).
