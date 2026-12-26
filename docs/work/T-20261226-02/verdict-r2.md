# T-20261226-02 独立复核结论 (复审)

任务编号: T-20261226-02
复核人: playdecode-reviewer
复核时间: 2026-12-26 (第二轮, 首轮 [RETURN] 修订复审)
复核对象: `docs/work/T-20261226-02/` 的 brief.md, plan.md, status.md, report.md, evidence/**, 当前工作区代码与测试; 首轮 `verdict.md`
当前 HEAD: 41afe60 (T-20261226-01 收口); T-20261226-02 改动未提交
复核方式: 只读仓库; 本轮仅写本文件 `verdict-r2.md`, 首轮 `verdict.md` 原件保留未改 (18277 字节, 含 [RETURN] 1 处); 复跑与独立探针的临时实例, 夹具, 浏览器 profile 与日志均放在系统 TEMP 并已清理; 未在真实 8787 目标上触发任何转码.

## 结论

[PASS] 接受. 首轮 [RETURN] 的阻塞缺陷 D1 已关闭, 修复未引入阻塞回归. 其余非阻塞观察见文末.

## D1 关闭依据

### 修复实现 [读码]

- `src/play-service.js` `playStatus`: otherKey 回报条件收紧为 `if (!job && !force && !mayStart)`.
  - 普通只读查询 (`start:false`, 无 force) 仍能看到其他键正在运行的强制任务, 返回 `converting:true, forced:true`; transcodecheck 跨键语义保留.
  - `force=1` 的 `/api/play/plan` 与 GET `/api/play/status` 不再被普通键任务回报成 converting; force 键无缓存无任务时如实返回 `{ready:false, converting:false}` (路由再叠 reason 的 `forced:true`).
  - `force=1` 的 POST start 与普通显式 POST start (`mayStart:true`) 不再被 otherKey 分支拦截, 进入本键登记与启动路径.
  - 调用点已核对: `src/routes/play-plan.js` (start:false), `src/routes/play-status.js` (ro start:false 与最终 start:startTask), `src/routes/play-cancel.js` (start:false); 无其他直接调用. `mayStart` 定义与缓存命中/任务/取消/负缓存分支未改.
- `public/index.html` `waitRemux`: 在 `d.error -> finalFail` 之后, 原 converting 展示之前新增:
  - `if (d && d.ready === false && d.converting === false)`: `!isRetry` 时 `waitRemux(t0, whyTxt, true)` 显式补发一次 POST start; `isRetry` 仍空闲时 `finalFail('转封装任务没有成功启动, 请稍后重试.')`.
  - 位于 `!d || d.ready -> startRemux`, `d.native`, `d.refused`, `d.cancelled`, `d.error` 之后, 不截获这些合法回包; 自动补发最多一次, 之后 isRetry=true 走 finalFail 且有[再试一次]按钮 (`retryRemux`) 兜底, 不形成循环. 旧请求链 return 后不再排轮询, 新链独立.

### 独立实测 1: 首轮 D1 原方向 (隔离实例 8976 + headless Chrome 禁 GPU + canPlayType 对 HEVC 返回空; 6s HEVC Main10 视频 + 120s AC-3 5.1 640k 音频 MKV) [实测]

- 另一客户端先 `POST /api/play/start?rel=media/slow.mkv&audio=0&retry=1`: 200 `{converting:true, ready:false}`.
- 普通任务运行中: `GET /api/play/status?...&force=1` -> `{ready:false, converting:false, forced:true}`; `GET /api/play/plan?...&force=1` -> `{ready:false, converting:false, forced:true}`; 普通 GET status -> `{converting:true, ready:false}`.
- 无 HEVC 能力页面 `openRel`: 立即 `choose:true, chooseWhy:"这台浏览器不支持这个文件的编码, 需要重编码一遍才能播放", chooseUse:"使用转码", src:""`; 同时普通任务仍 `converting:true` -> 选择屏在普通任务结束前即出现, 不再被普通任务卡住.
- 普通任务 `ready:true` 用时 4290ms; 再等 3.6s 不点击: `open:true, choose:true, src:"", hintShown:false` -> 不再停在转码中/旧进度, 也不赋 HEVC 源.
- 点击[使用转码]后: 最终 `src="/api/play?rel=media%2Fslow.mkv&audio=0&force=1"`, `vw:320, t:0.805, frames:16, err:null`; 日志 2 条 `开始后台转封装:slow.mkv(9.3 MB)` 与 `开始后台转封装:slow.mkv(9.3 MB)(客户端报解不了,强制重编码)` (普通 1 次 + 强制 1 次); jobs 空; pageErrors 空.

### 官方 B6 复跑 [实测]

- `node test/playdecode.mjs` -> `RESULT playdecode: 35 passed / 0 failed`, exit 0.
- B6 输出: 另一客户端 POST 普通任务 `converting:true`; 无能力页面 picker 立即出现且采样时 `normalConverting:true`; 点击后 `bothStarted:true`, 最终 `src` 带 `force=1`, `vw:320, t:0.723, frames:11`; 日志 `hevc-busy.mkv(23.0 MB)` 普通与 `hevc-busy.mkv(23.0 MB)(客户端报解不了,强制重编码)` 各 1 条; B1/B2/B3/B4/B5 全部继续通过 (B4 真实 HEVC 能力对照 cap="probably", frames=34, 未跳过); 无页面异常.

### 独立实测 2: 反向并发与 waitRemux 空闲态补发 (隔离实例 8976 + headless Chrome 禁 GPU; H.264 MKV 6s + 180s AC-3 5.1 640k, 走普通非 HEVC 路径) [实测]

- 另一客户端 `POST /api/play/start?...&retry=1&force=1` -> 200 `{converting:true, forced:true}`; 普通只读 GET status -> `{ready:false, converting:true, forced:true, tier:null}` -> 普通只读跨键回报保留.
- 普通页面 `openRel` 后 0.731s: `open:true, choose:false, src:""`, 日志此时仅强制任务 1 条.
- 等待后: `playedNormal=true`; 最终 `src="/api/play?rel=media%2Frev.mkv&audio=0"` (无 force), `vw:320, t:0.912, frames:18, err:null, paused:false`; 日志 2 条: 强制重编码 1 条 + 普通 1 条 (原普通任务是在他人强制任务结束后由 idle 分支自动 POST 补发的); 最终普通 status `ready:true, converting:false, tier:1`; pageErrors 空 -> 空闲态 `!isRetry` 自动补发 start 真实生效, 不再无限轮询.
- `isRetry=true` 仍空闲 -> finalFail 分支无法在现行服务端正常触发 (POST start 成功必登记任务), 仅读码确认返回路径与失败卡[再试一次]链路; 属防御性兜底.

## 其余复核 (沿用首轮已核对 + 本轮增量)

### 改动面, 行尾与静态

- `git status/diff` [实测]: 已跟踪改动仍为允许清单内 8 个文件: `docs/current/ARCHITECTURE.md` (+1/0), `docs/current/BACKLOG.md` (+1/0), `public/index.html` (+174/-1), `src/play-service.js` (+10/-5), `src/routes/play-plan.js` (+8/-1), `test/README.md` (+1/0), `test/q06routes.mjs` (+7/-3), `test/runall.mjs` (+1/0); 新增未跟踪 `test/playdecode.mjs` (513 行) 与 `docs/work/T-20261226-02/**` (含首轮 verdict.md 与本轮 verdict-r2.md). 未改 `server.js`, `public/app.css`, `public/parts.json`, `PROJECT-MAP.md`, 其余 `src/**` 与既有测试. 与 report.md 修订后的数字一致.
- D1 增量 [读码]: `public/index.html` 较首轮净增 9 行 (waitRemux 空闲分支与注释); `src/play-service.js` 增加 otherKey 条件收紧与 8 行说明注释; `test/playdecode.mjs` 增加 api() 辅助, hevc-busy 夹具生成与 B6 4 条断言 (35 = 31 + 4). 新增行无 console.log/debugger/调试开关.
- `public/index.html` [实测]: 字节 1,446,476; CRLF 24,525 行, 裸 LF 0, 孤立 CR 0 (基线 41afe60 为 CRLF 24,352, 裸 LF 0, 与 +174/-1 相符).
- 静态 [实测]: `node test/fwlint.mjs` -> 860 文件零全角; `bomlint` -> 843 文件无 BOM (写入本 verdict-r2.md 后复跑为 fwlint 861 文件零全角 / bomlint 844 文件无 BOM); `commentlint` -> 175 文件 912,469 字符 0 违规; `partlint` -> 3 项通过 0 违规; `git diff --check` exit 0; `node --check src/play-service.js` / `test/playdecode.mjs` exit 0. 复跑测试前后已跟踪文件无变化.

### 既有主路径与边界

- 首轮已核对成立且本轮未触碰的项保持: `isHevcCodec` / `probeHevcDecode` / `silentVideoFailure` 边界; `applyPlan` async 预检与 `planApplySeq`/`remuxCancelled`/`isCurrent` 守卫; 非 force/非 plan.forced/HEVC 门控与强制递归终止; 首次未就绪选择屏与音轨保留; native/ready 不支持自动 `startForcedHevc`; 运行时 1200ms 看门狗一次性回退与 pause/ended/emptied/error 清定时器; H.264 与真实 HEVC 能力对照; `/api/play/plan` native 四字段与 `playReason` videoWidth/videoHeight; `/api/play/status` native 三字段形状不变. 本轮 B1-B5 复跑与独立探针再次验证主路径未回归.
- report.md 已修正首轮非阻塞偏差: `index +174/-1`, `play-service +10/-5`, `play-plan +8/-1` 与 numstat 一致; 明确 canPlayType 抛异常 fail-closed, MediaCapabilities 拒绝/超时 fail-open, Promise.all 一条 false 另一条挂起时超时 fail-open 已写入已知边界; native/ready 无单独编号用例已在已知边界如实注明; live evidence 已转 UTF-8 无 BOM.
- ARCHITECTURE/BACKLOG 已同步 D1 契约 (otherKey 仅普通只读回报, force 与显式 start 走本键, waitRemux 空闲态补发/ finalFail 语义).

### 测试与证据 [实测]

- 独立复跑: `node test/playdecode.mjs` -> 35 passed / 0 failed, exit 0; `node test/transcodecheck.mjs` -> 通过 133 条, 失败 0 条, exit 0 (含跨键断言: `不带 force 的状态查询也要看到那一次强制任务`, `而且不许因此再起第二个任务`, `强制重编码最终 ready`, `产物落在独立的强制键上` 等); `node test/q06routes.mjs` -> 963/0; `node test/playservice.mjs` -> 41/0. 上述复跑日志在系统 TEMP, 未写入仓库.
- `evidence/iso-full.log` 1351 行: `COUNTS selected=90 passed=90 failed=0 skipped=0`; `SUMMARY 90/90 通过, 总耗时 23m07s`; 内含 `RESULT playdecode: 35 passed / 0 failed`, `[ok] playdecode 完成 56.0s`, playercontrols 132/0, q06routes 963/0, playservice 41/0, selftest 292/0, e2e 34/0. 完整 --iso 本轮按指示未重跑, 结论来自磁盘日志.
- `evidence/playdecode-direct.log` 50 行, `RESULT playdecode: 35 passed / 0 failed`, B6 4 条均 OK (picker 立即出现且 normalConverting:true, force 源播放 vw=320 t=0.71 frames=11, 普通+强制各 1 条启动日志); 与本次独立复跑一致.
- `evidence/transcodecheck.log` 171 行, `transcodecheck: 通过 133 条, 失败 0 条`; 与本次独立复跑一致.
- `evidence/live-target-after-restart.json`: 403 字节, UTF-8 无 BOM 无 NUL; 解码: `clicked:true`, `src=http://127.0.0.1:8787/api/play?rel=...无间道...mkv&audio=1` (无 force), `t:1.501, ready:4, vw:1920, vh:832, frames:40, err:null, paused:false, ctl:true, hint:"", errors:[]`; 与 report 一致. 首轮 targeted-*.log 已移除, evidence/README.md 已同步为最终证据清单, 未残留失效引用.
- 首轮 `verdict.md` 原件保留未改 [实测]: 18277 字节, 首行 `# T-20261226-02 独立复核结论`, 含 `[RETURN]` 1 处及 D1 完整记录.

### live 只读复核 [实测]

- 8787 监听进程 PID 13976 (`node.exe`); 复核前后 `GET /api/play/jobs` 均 `{"jobs":[],"queue":0,"active":0,"max":20}`.
- `GET /api/play/plan?rel=备份 (G:)/6.电影/无间道...mkv&audio=1` -> `ready:true, converting:false, audioIdx:1, audios 两条 AC-3 (国语/粤语), video:"hev1", videoLabel:"H.265", videoWidth:1920, videoHeight:832, kind:"remux", containerBad:true, audioBad:true, videoBad:false`; 未触发任何普通/强制任务.

## 非阻塞观察 (不影响 [PASS], 建议提交前或后续顺带处理)

1. B5 口径: B5 位于 B6 之前, 实际只覆盖当时已生成的 play 缓存 MP4 (B1/B2 的强制产物, 均 h264,yuv420p), 断言标签 `every generated play-cache MP4 in this run is H.264 yuv420p` 与 `test/README.md` 的 "所有本次生成的 play 缓存视频轨为 h264/yuv420p" 在整个运行范围上不再字面成立: B6 随后启动的普通 `hevc-busy.mkv` 任务按设计会生成 HEVC 视频轨的普通 remux 缓存 MP4. 建议将标签/README 限定为 "B1/B2 forced outputs generated up to B5", 或在 B6 后只筛 force=1 产物复验. 不影响 B1/B2/B6 的各自断言.
2. `test/README.md` 的 playdecode 行仍写 probeHevcDecode "(canPlayType 空,MediaCapabilities false,异常/超时 fail-open)", 与 report 已澄清的 "canPlayType 抛异常按不支持 (fail-closed); MediaCapabilities 拒绝/超时 fail-open" 不完全一致, 建议同步措辞.
3. `plan.native/plan.ready` 且不支持 HEVC 时的 `startForcedHevc` 仍无单独编号浏览器用例; report 已知边界已如实注明, B1 (首次 picker), B2 (运行时看门狗), B6 (picker+force) 分项覆盖且读码未发现缺陷; 后续可补一条端到端用例.
4. 已接受的并发取舍: 普通客户端只读轮询遇他人强制任务时, 强制任务结束后会由 waitRemux 空闲态补发启动自己的普通键任务 (多一次普通转封装/缓存); 本轮独立浏览器探针验证该路径能恢复并播放普通 H.264 源, 非阻塞, 属 report 已注明边界.

## 结论重申

[PASS] 接受. D1 已关闭并经两个方向的独立浏览器实测确认; 未发现新的阻塞缺陷或回归. 上述非阻塞观察可在提交前或后续任务中处理.
