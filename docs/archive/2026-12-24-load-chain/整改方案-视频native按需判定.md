<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
<!-- 归档说明: 原文来自桌面 12.24 目录, 2026-12-24 归档; 标点已归一为 ASCII, 换行统一为 LF. 最终实现与验收见 docs/work/T-20261224-03/ 与 docs/work/T-20261224-05/. -->
# 整改方案:视频列表 `native` 判定改为按需(打开时)判定

文档属性: 计划(立案,暂未实施)

任务编号: T-20261224-03
当前状态: planned
当前负责人: lead(方案撰写)
最后更新时间: 2026-12-24

修订记录:
- 2026-12-24 R1: 依据排查报告 `检查报告-进入文件夹与主页加载链路.md` 第 4 节补齐实施前缺口, 用户同意后回写本文档:
  1) 前端打开流程改为"有 ffmpeg 时先问 plan"(§6.2 重写, 原方案只改两处引用不足以落地);
  2) 删除 `loadOpenInfoFailed` 的 native 兜底(§6.2 位置 3);
  3) 异步 MP4 解析链随本次一并删除, 清理文档与索引引用(§6.3);
  4) 完整测试改动清单, 含 selftest 桩联动(§6.4).
  原 §11 已拍板的四项保持不变; 新增 §11.1 R1 补充拍板四项.
- 2026-12-24 R2: 依据三份文档全面审查, 就地修订矛盾与实施缺口:
  1) 修正"列表与打开结论一致"等过期表述(§2/§3/§7);
  2) 补 `vSpinTimer` 直出分支兜底(§6.2.1a),选择屏分支控制条确定结论(§6.2.2);
  3) 明确删除 `audioSwitched` 死变量(§6.2.1);
  4) 修正 `rawPlayable` 调用方清单(§6.1), 补 `test/runall.mjs` 到范围(§5);
  5) §11 第 2 项"不会多出一次等待"改为与 R1 一致的表述; 验收补 vSpinTimer/选择屏项(§10).

## 1. 背景与问题

用户反馈:进入路径 `其他 (I:)/(beta)视频/av` 这个全是视频的文件夹,时间开销长,打开很慢.

排查结论:慢的根因不在缩略图,不在网络,不在 JSON 传输,而在服务端列目录时对**每个视频**都读文件头定位 `moov`,用它给每个视频打一个"浏览器能不能直接播"的标记(`entry.native`).本目录 129 个视频,冷盘下这一步骤要读约 270MB 文件头,约 2.1 秒,且这 2.1 秒是**进入目录**的等待,不是打开任何视频所付的代价.

证据:

- [实测] 该目录 131 项,129 个 `.mp4`(合计 17.8GB)+ 2 个子目录.
- [实测] 服务端热态 `/api/list` 首次 101ms,其中 `stat` 阶段 95ms;第二次命中列表缓存 1ms.响应 gzip 后仅 3901 字节.耗时全在 `stat` 阶段,即逐个视频的 MP4 解析.
- [读码] 列目录路径:`listSingle`(`server.js:5485`)对每个条目走 `mapLimit(kept, ENTRY_CONCURRENCY=32, makeEntry)`(`server.js:5513`);`makeEntry` 对视频调 `rawPlayableAsync`(`server.js:3888-3891`);`rawPlayableAsync -> mp4CodecsOkAsync -> mp4TracksAsync -> mp4TopBoxAsync`(`server.js:7958-8042`),其中 `mp4TopBoxAsync` 固定先读前 2MB 找 `moov`(`server.js:7859`).
- [实测] 129 个文件中 120 个 `moov` 在文件末尾(未做 faststart),6 个在头部;为找 `moov` 而读的 2MB 头合计 270.5MB,其中只有 6 个文件的头读有效.
- [实测] 用绕过系统缓存的直接读盘,按服务端同样模式读 129 个文件的 2MB 头:并发 32 耗时 2.16s(吞吐 119.4 MB/s),并发 8 耗时 1.64s,并发 1 耗时 1.79s.瓶颈是读盘总量,不是并发.
- [读码] 解析实际触碰的 4KB 页共 66441 页约 259.5MB,其中 258MB 是那 2MB 头读;`moov` 区域真正额外触碰的页只有 393 页(约 1.5MB).
- [实测] 129 个视频的缩略图全部已命中 480px JPG 缓存,列目录不会起 ffmpeg.缩略图不是原因.

## 2. 评审结论

**建议推翻重设,推翻的是"时机",不是"能力".**

当前设计在代价与收益上不成立:

1. 代价随文件夹规模增长,而不是随实际使用增长.进入目录要为目录里每个视频算 `native`,O(目录视频数);实际只打开其中极少数.
2. 判定结果大部分从未被使用.`native` 在界面上只有两处消费点,均发生在**打开灯箱之后**(`public/index.html:4837` 的 `nonNative`,`:4429` 的提前亮按钮).
3. 打开时本来就要重算,列表侧是冗余.打开灯箱时前端一定问 `/api/play/plan`,plan 自带 `native`,`applyPlan` 按 `plan.native` 决定直出或转封装(`public/index.html:5082-5108`).列表侧提前算出的 `native` 并未消除打开时的判定请求,只是让那次请求里的 moov 解析命中 `trackCache`.用 N 次目录级读盘换 1 次打开级读盘命中缓存,规模越大越亏.
4. 它直接拖慢"进入文件夹"本身.`/api/list` 的 `stat` 阶段要等全部视频的 moov 扫完才返回,目录界面才出现.

推翻重设时要保留,不得误伤的部分:

1. "判定一个视频浏览器能不能直接播"这个**能力**本身:打开时仍然需要,问题只是什么时候算.
2. `trackCache` 缓存(`server.js:7408-7409`,键 `abs|size|mtime`):好的设计,打开时按文件算完会记住,重复打开不再重读,重设后继续用.
3. **判定结论一致**:这个一致性有价值.改造后列表不再含 `native`;打开时由 `/api/play/plan` 现算,与既有 `rawPlayable`/`mp4Tracks` 判据同源(`test/mp4async.mjs` 改后通过 plan 侧断言覆盖),不会出现两套结论.

## 3. 整改目标

1. 进入视频文件夹时,`/api/list` 不再为每个视频读文件头定位 `moov`,不再计算 `entry.native`.进入目录的耗时从"随目录视频数增长"降为接近"只读目录元数据".
2. 打开单个视频时,由 `/api/play/plan` 按需,即时判定该文件的 `native`,结论仍准确,仍走 `trackCache` 缓存.
3. 打开时由 `/api/play/plan` 现算的 `native` 与既有 `rawPlayable`/`mp4Tracks` 判据结论一致;列表不再提供 `native`,不出现两套结论.
4. 不丢失任何角标功能:视频时长角标,类型角标,图片分辨率角标均不受影响(它们本来就不依赖 `native`,详见第 4 节).
5. `trackCache`,同步解析路径(`rawPlayable`/`mp4Tracks`/`mp4TopBox`),`/api/probe` 时长,`/api/play/plan` 的既有行为保持不变;列目录专用的异步 MP4 解析链随本次删除(详见 §6.3,R1 修订).

## 4. 明确不受影响的功能(防止误伤)

这些功能**不依赖**列表的 `native`,整改后不受影响:

- **视频时长角标**:列目录的 `makeEntry` 返回字段只有 `name / rel / dir / kind / ext / size / mtime / native`(改造后不再含 `native`,见 §6.1),**没有 `durationSec`**(`server.js:3875-3893`).时长角标由 `observeDims` 懒补:滚到附近时问 `/api/probe`,拿到 `durationSec` 后填角标(`public/index.html:2605-2627`).`/api/probe` 算 MP4 时长仍会读 `moov`,但那是滚到该卡片时才发生,不在进入目录路径上.
- **类型角标**:`cardHtml` 的类型角标只按 `e.kind` 输出(`public/index.html:2469`),视频为 `▶`,与 `native` 无关.
- **图片分辨率角标**:由 `/api/dims` 懒补(`public/index.html:2556-2570`),与 `native` 无关.
- **缩略图**:视频缩略图走 `/api/thumb`,与 `native` 无关.

## 5. 整改范围

**允许修改的文件(本次整改):**

- `server.js`:`makeEntry` 去掉对 `rawPlayableAsync` 的调用,列表路径不再计算 `native`;删除列目录专用的异步 MP4 解析链(`readChunkFromHandle`,`mp4TopBoxAsync`,`boxAtAsync`,`seekBoxAsync`,`readTkhdDimensionsAsync`,`mp4AvcProfileAsync`,`mp4AacChannelsAsync`,`mp4AudioChannelsAsync`,`mp4TracksAsync`,`mp4CodecsOkAsync`,`rawPlayableAsync`,R1 修订).
- `public/index.html`:`setupVideo` 打开流程改为"有 ffmpeg 时先问 plan"(§6.2 重写);删除 `loadOpenInfoFailed` 的 `cur.native === false` 条件;其余不变.
- `test/mp4async.mjs`:断言口径改为"列表无 `native`,plan 按需判定正确".
- `test/transcodecheck.mjs`,`test/playcancel.mjs`,`test/mobilecheck.mjs`,`test/selftest.js`:去除对列表 `entry.native` 的依赖,改法见 §6.4.
- `test/README.md`:同步 `mp4async.mjs` 描述及上述测试改动说明.
- `test/runall.mjs`:`:222` 的套件说明仍是"P1 listSingle 异步 MP4 native 判定 parity",需改为"plan 按需判定;列表不再含 native".
- `docs/current/ARCHITECTURE.md`:同步列表 `native` 契约;同步删除异步 MP4 解析链的描述(`:220` 的 P1 条目).
- `docs/current/CONFLICTS.md`:C-32 条目(`listSingle` async MP4 解析链)标注已由 T-20261224-03 取代/关闭.
- `docs/ops/CAPACITY.md`,`PROJECT-MAP.md`,`tools/dev/sections.mjs`:核对并同步删除 async 链函数名与描述.
- 任务包目录 `docs/work/T-20261224-03/`:`brief.md`,`status.md`,`report.md`,`verdict.md`.

**只读范围(不修改,仅核对):**

- `server.js` 的 `rawPlayable` / `mp4Tracks` / `mp4TopBox` / `trackCache`:同步解析能力本身保留,只不再从列表路径调用.
- `public/index.html` 的 `applyPlan` / `fetchPlan` / `planThenMaybeAsk`:打开路径分支保留,按 §6.2 调整进入方式与控制条处理.
- `src/routes/list.js`,`src/thumb-service.js`,`src/search-service.js`,`src/routes/play-plan.js`:不在本次整改范围(`play-plan` 仍走同步 `rawPlayable`,见 §6.3 说明).

**明确排除的事项:**

- 不做打开路径(`/api/play/plan`,`/api/probe`,`playReason`/`playStatus`/`playPlan`)的异步化.本次只删除列目录专用的异步链;打开路径仍走同步解析,其 SMB/冷盘阻塞风险属独立议题(排查报告 P2),不在本次范围.
- 不修改同步解析的 `mp4TopBox` 2MB 头读窗口.列表路径不再调用后,窗口大小不再影响进入目录;打开路径的窗口优化另议.
- 不做 `trackCache` 持久化.内存缓存足够支撑按需判定,持久化是更大改动,不在本次范围.
- 不改动缩略图,时长懒补,类型角标,分辨率角标.
- 不新增任何"需转封装"列表视觉提示(§11 第 3 项已拍板).

## 6. 整改细节(计划改动)

### 6.1 服务端:列表路径不再计算 `native`

**位置**:`server.js` 的 `makeEntry`,现实现见 `server.js:3871-3894`.

**现实现**(节选):
```js
async function makeEntry(abs, name, isDir) {
  let st = null;
  try { st = await fsp.stat(abs); } catch { /* ignore */ }
  const kind = isDir ? 'dir' : kindOf(name);
  const entry = {
    name, rel: toRel(abs), dir: isDir, kind,
    ext: path.extname(name).slice(1).toLowerCase(),
    size: st ? st.size : 0,
    mtime: st ? Math.round(st.mtimeMs) : 0,
  };
  // 视频标一下容器能不能被浏览器直接播:不能播的前端会走 /api/play(服务端转封装)
  if (kind === 'video') {
    entry.native = await rawPlayableAsync(abs, st, 0);
  }
  return entry;
}
```

**计划改动**:删除对 `rawPlayableAsync` 的调用及 `entry.native` 赋值,`makeEntry` 只返回基础元数据.

```js
async function makeEntry(abs, name, isDir) {
  let st = null;
  try { st = await fsp.stat(abs); } catch { /* ignore */ }
  const kind = isDir ? 'dir' : kindOf(name);
  const entry = {
    name, rel: toRel(abs), dir: isDir, kind,
    ext: path.extname(name).slice(1).toLowerCase(),
    size: st ? st.size : 0,
    mtime: st ? Math.round(st.mtimeMs) : 0,
  };
  // 浏览器能否直接播不在这里预算:打开该片时由 /api/play/plan 按需判定,
  // 结果进 trackCache.进入目录只为列条目,不为每个视频读 moov.
  return entry;
}
```

**影响**:
- `/api/list` 的 `entries` 不再包含 `native` 字段.
- `listSingle` 的 `stat` 阶段不再有逐视频 moov 解析,进入目录耗时显著下降.
- `rawPlayableAsync` 在列表路径不再被调用,但同步 `rawPlayable` 仍由打开后路径调用,能力保留.调用点清单([读码]):`src/play-service.js:730`(`playPlan`),`src/routes/play-plan.js:34`,`src/routes/play-status.js:60`,`src/routes/play.js:63`,`server.js:8179`(`probeHeaderOnly`,AVI/ASF/FLV 支),`src/mkv-parse.js:466`(`probeMkv`).`/api/probe` 的 MP4 路径走 `probeMp4 -> mp4Tracks + mp4CodecsOk`(`server.js:7326-7353`),不直接调 `rawPlayable`.

**注意**:`makeEntry` 的返回字段是列表缓存体的一部分.去掉 `native` 后,列表 ETag(`listEtagForBody`,`src/routes/list.js:8-17`)会因稳定内容变化而自然生成新的校验器,浏览器旧缓存自动失效,无需额外处理.

### 6.2 前端:打开流程改为"有 ffmpeg 时先问 plan"(R1 重写)

**为什么必须重写**:原方案只改 `nonNative` / `loadOpenInfoFailed` 两处引用,但 `setupVideo` 实际分派是(`public/index.html:5530-5541`):

```js
if (canMse && !canRemux) { ...MSE... }
else if (triedRemux) { setTimeout(() => { planThenMaybeAsk(); }, 0); }
else { v.src = url; }
```

以前 `triedRemux` 初始为 `(nonNative || audioSwitched) && canRemux`(`:4842`),靠列表的 `native === false` 置真才会进 `planThenMaybeAsk()`.列表去掉 `native` 后若仅把 `nonNative` 改成初始 `false`,普通视频会直接走 `v.src = url`,`applyPlan` 永远不执行--等于恢复了"先直出失败再兜底".必须明确新的入口.

**6.2.1 删除列表 `native` 的读取**

- 删掉 `const nonNative = e.native === false;`(`:4837`).
- 删除 `const audioSwitched = vAudioIdx > 0;`(`:4841`)声明及其相关注释(`:4839-4842`):全库 grep 确认它只出现在 `:4841` 定义与 `:4842` 使用两行,删除使用后声明成为死变量.非默认音轨由 `plan` 的 `audioIdx` 参数自然返回非 native(`rawPlayable(abs, st, audioIdx>0)` 恒 false).
- `triedRemux` 初始值改为 `canRemux`(有 ffmpeg 就先问 plan;无 ffmpeg 保持 false).
- 播放分派顺序(`setupVideo` 尾部)改为:
  1. `canMse && !canRemux` -> MSE(不变).
  2. `else if (canRemux)` -> `setTimeout(() => { planThenMaybeAsk(); }, 0)`(任何视频都先只读问 plan).
  3. `else` -> `v.src = url`(无 ffmpeg 的 MP4/WebM 直出;`.ts` 无 ffmpeg 时由 `canMse && !canRemux` 走 MSE;`.mkv` 等无 ffmpeg 走原失败路径).
- `plan.native` 为真时 `applyPlan` 保持 `triedRemux = false; v.src = url; return;`(`:5108`).
- `plan.native` 为假(非直出)时,在 `applyPlan` 进入 `ready / converting / cancelled / 选择屏` 分支**之前**显式置 `triedRemux = true`,确保 `cancelThisRemux`(`:4983` 的 `if (triedRemux)`)与错误兜底(`:5505`)按"这部片要转"处理.

**6.2.1a 转圈兜底定时器 `vSpinTimer` 不可遗漏**

- 现实现 `public/index.html:5545`:`if (!triedRemux) vSpinTimer = setTimeout(() => { vSpin.classList.remove('show'); vpreKick(); }, 4000);`
- 新流程 `triedRemux` 初始 = `canRemux`(通常为真),这段不再执行;直出视频由 `plan.native` 分支把 `triedRemux` 置 false 并设 `v.src = url` 后,**4 秒兜底清转圈与 `vpreKick` 不会安排**.若直出加载异常,转圈可能一直留在屏上.
- 必须在 `applyPlan` 的 `plan.native` 分支设 `v.src = url` 之后,按原逻辑安排 `vSpinTimer`(或把该定时器从 `if (!triedRemux)` 改为在直出播放分支统一设置);`loadeddata` 已有清转圈/`vpreKick`(`:5484`)保持不变.
- 验收 R1 补充项应覆盖:直出视频打开后 `loadeddata` 前转圈有 4 秒兜底,`vpreKick` 会执行.

**6.2.2 控制条处理(防闪烁)**

- 删除 `if (triedRemux) v.controls = false;`(`:4852`)--直出片在 plan 返回前不应先隐藏控制条.
- 仅在 `applyPlan` 判定非 native 时,调用 `setViewerControls(false)` 收起控制条.逐分支核对结论([读码],均已确认):
  - `showPhase` 首行即 `setViewerControls(false)`(`:4869`),`converting`,`cancelled`,`off`,`refused` 各分支都已覆盖;
  - `startRemux` 走 `showPhase('off')`(`:4934`)也已收起;
  - **唯一需补的是选择屏分支**:`applyPlan` 走非 native 且进 `showChooseDialog` 前,需显式 `setViewerControls(false)`(`showChooseDialog` 本身不动 `controls`).
- 原生 `loadeddata` 恢复控制条的逻辑(`:5484` `showPhase('off'); setViewerControls(true);`)不变.

**6.2.3 其他入口核对**

- `v.addEventListener('error')`(`:5502-5527`)的 `if (!triedRemux && canRemux)` 分支保留,用于服务端判定 native 但客户端解码失败(HEVC 等)的兜底;对已被 plan 判为非 native 的片子 `triedRemux` 已为真,不会重复弹.
- `planThenMaybeAsk` 的预选默认轨逻辑(`:5197-5210`)不变;其 `applyPlan(again.plan)` 同样走新的 `triedRemux` 置真.

**6.2.4 删除 `loadOpenInfoFailed` 的 native 兜底**

- `public/index.html:4429`:`if (cur.kind === 'video' && cur.native === false && vOpenBtn) vOpenBtn.hidden = false;` 删除该行(只保留 `applySubsInfo(null)` 与直链处理).
- 行为:`/api/fileinfo` 失败时"用播放器打开"按钮保持隐藏.原条件本就与 A2(按 `info.lossy || audioBad || videoBad`,`:4441-4446`)口径不一致;不新增兜底,方案记录此退化即可.

**原则**:前端只把"列表预算"换成"打开时 plan 现算";唯一新增行为是直出视频打开时也会发一次只读 `/api/play/plan`.

### 6.3 服务端打开路径与异步链处理(R1 修订)

**打开路径保留同步解析**:`/api/play/plan`(`src/routes/play-plan.js:31-42`)-> `probeAudioInfo` + `rawPlayable`(`server.js:7838-7844`)-> `mp4Tracks`(`:7568`)-> `mp4TopBox`(`:7298`).`trackCache`(`:7408-7409`)维持现状.打开单个视频时按需读取该文件 `moov`,结论进缓存,同文件再开不重读.

**异步 MP4 解析链随本次删除(选 A,用户已同意)**:

- 删除 `server.js` 的 11 个列目录专用异步函数(R1 已拍板):`readChunkFromHandle`(`:7850`),`mp4TopBoxAsync`(`:7858`),`boxAtAsync`(`:7880`),`seekBoxAsync`(`:7893`),`readTkhdDimensionsAsync`(`:7904`),`mp4AvcProfileAsync`(`:7908`),`mp4AacChannelsAsync`(`:7925`),`mp4AudioChannelsAsync`(`:7946`),`mp4TracksAsync`(`:7958`),`mp4CodecsOkAsync`(`:8030`),`rawPlayableAsync`(`:8037`).
- 理由:`makeEntry` 去掉调用后它们零调用者;其原本解决的"SMB 列目录逐文件同步读盘"问题随列表不再解析而消失;打开路径异步化是独立课题(排查报告 P2,实测 `001.mp4` 首次 `/api/probe` 9 秒长尾),不塞进本次.
- 同步清理:`docs/current/ARCHITECTURE.md:220` 的 P1 async 条目,`docs/current/CONFLICTS.md` C-32,`docs/ops/CAPACITY.md` 相关行,`PROJECT-MAP.md` 中函数名,`tools/dev/sections.mjs` 若收进分类一并核对;`test/mp4async.mjs` 改写为验证 plan 判定(§6.4).
- 若全库 grep 发现 async 链还有其它调用点(排查仅确认 `makeEntry` 一处),如实保留并先说明再改.

### 6.4 测试:同步断言口径

**`test/mp4async.mjs`**(现断言列表 `entry.native` 与 `/api/play/plan` 的 `native` 一致,见 `test/mp4async.mjs:107-136`):

计划改为断言:
1. `/api/list` 的 `entries` 中视频条目**不再包含** `native` 字段(或为未定义).
2. `/api/play/plan` 的 `native` 判定仍然正确(对 H.264+AAC,H.264+AC3,MPEG-4 Part 2+AAC,faststart,moov-at-end,MOV,坏文件各夹具的结论与现状一致).
3. 列表与 plan 的判定仍共用同一套 `rawPlayable`/`mp4Tracks` 判据,结论不冲突(改为通过 plan 侧断言体现).

**`test/README.md`**:同步 `mp4async.mjs` 的描述,说明该套件现在覆盖"列表不再预算 native,打开时 plan 按需判定";并补下述测试改动说明.

**完整测试改动清单(R1 修订,用户已同意)**:除 `mp4async.mjs` 外,全库搜索确认以下测试依赖列表 `entry.native`,必须一并改:

| 文件 | 现依赖(行号) | 改法 |
|---|---|---|
| `test/mp4async.mjs` | 列表 `entry.native` 断言与 parity(`:107-136`) | 列表无 `native`;`/api/play/plan` 对 H.264+AAC,H.264+AC3,MPEG-4 Part 2+AAC,faststart,moov-at-end,MOV,坏文件的 `native` 结论与现状一致 |
| `test/transcodecheck.mjs` | `e.native === want`(`:322`),`hEnt.native === true`(`:688`) | 改查 `/api/play/plan`:native 用例 `.native === true`,非 native 用例 `.native !== true`;剩余 kind/直出行为断言保留 |
| `test/playcancel.mjs` | 前提断言 `ent.native === true`(`:163`,来自 `/api/list`) | 改为 `GET /api/play/plan?rel=native.mp4` 断言 `native === true` |
| `test/mobilecheck.mjs` | 按 `e.kind==='video' && e.native === false` 挑条目(`:95`) | 改按 `kind === 'video'` 挑;自造夹具(`:104`)去掉 `native:false`;其 plan stub(`:140-147`)无 `native` 字段,需确认各 MODE 仍走选择屏/状态卡路径通过 |
| `test/selftest.js` | 桩 `RMXVID` 带 `native:false`(`:95-101`);`:1327` 用 `e.native === false` 定位它;`:1326`,`:2018-2019` 断言 rels 含 `native=false`;非 RMXVID 的 plan stub 只回 `ready:true`(`:292-293`) | **必须改桩**:非 RMXVID 的 plan 响应增加 `native:true`(否则新前端对普通视频先问 plan 后走 `ready -> startRemux`,播放路径改变);RMXVID 定位改用 `rel`;去掉 native 相关夹具字段/断言;需重新核对第 8 趟及其它趟的 plan/status 断言 |
| `test/channels.mjs` | 断言 `mp4Tracks` 音轨声道 | 不受影响(同步解析),跑回归确认 |
| `test/q06routes.mjs` | plan/probe 对象的 `native` 字段(非列表) | 不受影响,不动 |
| `test/mkvtime.mjs` | probe 对象 `native` | 不受影响,不动 |

### 6.5 文档:同步当前契约(R1 修订)

- `docs/current/ARCHITECTURE.md`:更新列表缓存与 `native` 相关描述,写明 `native` 不再在列目录时预算,改为打开时由 `/api/play/plan` 按需判定,`trackCache` 复用;同步删除异步 MP4 解析链描述(`:220` P1 条目).
- `docs/current/CONFLICTS.md`:C-32 条目标注由 T-20261224-03 关闭/取代.
- `docs/ops/CAPACITY.md`,`PROJECT-MAP.md`,`tools/dev/sections.mjs`:核对并清理 async 链函数名与描述.

## 7. 契约变化说明

**对外变化**:`/api/list` 响应的 `entries` 不再包含视频条目的 `native` 字段.

**影响面**:前端仅 `public/index.html:4429`,`4837` 两处读取列表 `native`,本次一并删除/改依赖 plan,无其他消费点(已全库核对).

**兼容性**:列表 ETag 因稳定内容变化自动生成新校验器,浏览器旧缓存自动失效.已打开的旧页面在下次请求时拿到新结构,前端同步更新后无问题.

**行为变化(R1 补充)**:

- 有 ffmpeg 时,打开**任何**视频都会先发一次只读 `/api/play/plan`(以前直出视频直接 `v.src`).plan 在服务端走同步 `rawPlayable`/`mp4Tracks` 并命中 `trackCache`;这是"按需判定"的预期代价.
- `loadOpenInfoFailed` 在 `/api/fileinfo` 失败时不再提前亮出"用播放器打开"按钮(原 `cur.native === false` 条件删除).

**一致性保证**:列表不再含 `native`;打开时由 `/api/play/plan` 现算的 `native` 与既有 `rawPlayable`/`mp4Tracks` 判据同源,不会出现两套结论.`mp4async.mjs` 改后通过 plan 侧断言覆盖这一点.

## 8. 回归验证方案

按 `test/README.md` 的分组执行:

1. **接口/解析回归**:
   - `node test/mp4async.mjs`(改造后口径)
   - `node test/transcodecheck.mjs`(probe 时长,native 直出,force 转码)
   - `node test/channels.mjs`(mp4Tracks 音轨声道)
2. **路由回归**:`node test/q06routes.mjs`
3. **快速门禁**:`node test/runall.mjs --tier=quick`
4. **文档检查**:`npm run check:doc`
5. **全量门禁**(改动涉及公共函数与路由,建议执行):`npm run check` 或 `node test/runall.mjs`

**效果验证**(R1 补充):

- 冷盘进入该目录的耗时:重启服务,清掉 `trackCache` 后,用绕过系统缓存的读盘工具或实际请求对比改造前后 `/api/list` 的 `stat` 阶段耗时,预期从约 2s 降到接近目录元数据读取.
- 打开单个视频的耗时:打开一个不认的片,确认 plan 按需判定正常,`trackCache` 命中后同文件再开不重读;同时确认直出视频打开时也发了一次只读 plan(无选择框弹出).
- 长尾关注:打开首个冷文件的 `/api/play/plan` 与 `/api/probe` 仍走同步读盘(排查报告实测 `001.mp4` probe 首次 9 秒),实施后观察耗时与事件循环指标;若出现秒级阻塞属独立议题,不在本次范围.

**R1 补充的回归项**:
- `test/transcodecheck.mjs`,`test/playcancel.mjs`,`test/mobilecheck.mjs`,`test/selftest.js`(含桩)按 §6.4 修改后必须通过;`test/selftest.js` 的 plan stub 必须补 `native:true`.

## 9. 风险与权衡

1. **契约变化**:列表响应去掉 `native`,需同步更新测试与文档.已核对前端无其他消费点.R1 补充:受影响测试不止 `mp4async`,见 §6.4 完整清单.
2. **打开首个不认的视频时多等一次该文件的解析**:这是打开动作本身必需的代价,且有 `trackCache` 兜底.相比进入目录时被全目录视频绑架,这个代价合理.直出视频也多一次只读 plan(R1),命中 `trackCache` 后很快返回.
3. **列表 `native` 作为 plan 失败时的兜底消失**:`applyPlan` 已有 `!plan -> finalFail` 分支(`public/index.html:5107`),影响很小;`loadOpenInfoFailed` 的提前亮按钮兜底删除(R1).
4. **异步 MP4 解析链删除(R1 选 A)**:`makeEntry` 去掉调用后 11 个 async 函数零调用者,随本次删除并同步清理文档/索引;同步解析保留给打开路径.需全库 grep 确认无其它调用点.若将来做打开路径异步化,可从 git 历史参考重建;打开路径同步阻塞长尾见排查报告 P2,不在本次范围.
5. **不修改同步解析的 2MB 头读窗口**:本次整改后列表路径不再调用它,窗口大小不再影响进入目录;打开路径的窗口优化留作独立议题,不在本次范围.
6. **测试桩联动(R1)**:`test/selftest.js` 的 plan stub 必须为非 RMXVID 返回 `native:true`,否则新前端对普通视频先问 plan 后走 `ready -> startRemux`,改变测试路径;`test/mobilecheck.mjs` 自造夹具去掉 `native:false` 后需确认各 MODE 仍通过.

## 10. 验收标准

1. 进入 `其他 (I:)/(beta)视频/av`,`/api/list` 不再为 129 个视频读文件头,冷盘下进入目录无明显等待(对照改造前约 2s 的 `stat` 阶段).
2. `/api/list` 的 `entries` 不再包含视频条目的 `native` 字段.
3. 打开任意视频,`/api/play/plan` 的 `native` 判定准确,直出与转封装行为与改造前一致.
4. 视频时长角标,类型角标,图片分辨率角标显示与改造前一致.
5. 回归套件全部通过:`mp4async.mjs`,`transcodecheck.mjs`,`channels.mjs`,`q06routes.mjs`,`--tier=quick`,`check:doc`.
6. 契约文档,测试说明,任务状态同步更新.
7. (R1)有 ffmpeg 时打开直出视频也先发一次只读 plan 且不弹选择框;不直出的视频走原 `ready / converting / cancelled / 选择屏` 分支且 `triedRemux` 正确为真;无 ffmpeg 时 `.ts` 走 MSE,其余按原路径.
8. (R1)异步 MP4 解析链已删除并同步清理文档/索引引用;受影响测试(§6.4 清单)全部更新并通过.
9. (R2)直出视频 `plan.native` 分支设 `v.src` 后仍安排 `vSpinTimer` 4 秒兜底;非 native 进选择屏前控制条已收起(`setViewerControls(false)`),直出片全程保留原生控制条.

## 11. 待确认问题(已拍板)

以下四项已于 2026-12-24 与用户确认,按推荐执行,不再开放变更:

1. **`/api/list` 去掉 `native` 字段 -- 已拍板:直接去掉.**
   全库只有 `public/index.html:4429`,`:4837` 两处读列表的 `native`,去掉后这两处改为依赖 plan.不采用"保留字段名,打开时回填"的方案(复杂度更高,收益为零).列表 ETag 自然换新,浏览器旧缓存自动失效.
2. **灯箱打开时序改为先问 plan -- 已拍板:接受.**
   打开灯箱时先问 `/api/play/plan`(`setupVideo` 的 `planThenMaybeAsk -> fetchPlan`,`public/index.html:5082-5093`),`applyPlan` 按 `plan.native` 分派(`:5108`).R1 修订后:有 ffmpeg 时**任何视频**打开都先发一次只读 plan(以前直出视频直接 `v.src` 不问 plan),由 plan 结论决定直出或转封装;命中 `trackCache` 后很快返回.详见 §6.2 与 §7"行为变化".
3. **列表卡片是否保留"需转封装"视觉提示 -- 已拍板:不需要.**
   现状列表卡片没有这个设计,`native` 仅在打开灯箱后被消费.`.jbadge` / `.jbadge-inline`(`public/app.css:1130-1146`)表示"任务进行中",不是"需转封装"的预判.不新增该提示,不在本次范围.
4. **3 个 TS 同步字节开头的 `.mp4` -- 已拍板:不纳入本次整改.**
   去掉列表预算后,它们与普通视频一样在打开时由 plan 现判,行为与改造前一致;列目录不再读它们反而是收益.单独修复议题另立备案,见 `C:\Users\CyLin\Desktop\12.24\备案件-扩展名与容器不符的mp4评估.md`.

### 11.1 R1 补充拍板(2026-12-24)

以下四项依据排查报告第 4 节与用户确认写入本方案:

1. **打开流程**:有 ffmpeg 时打开任何视频先问 plan,由 `applyPlan` 分派;控制条仅在 plan 判非 native 时收起,直出片保持原生控制条;无 ffmpeg 保持现路径(§6.2).
2. **`loadOpenInfoFailed` 兜底**:删除 `cur.native === false` 条件,`/api/fileinfo` 失败时不提前亮"用播放器打开"按钮(§6.2.4).
3. **异步 MP4 解析链**:随本次删除 11 个 async 函数,同步清理文档与索引引用;打开路径仍走同步解析,不把打开路径异步化纳入本次(§6.3).
4. **测试清单**:按 §6.4 完整清单改 `mp4async`,`transcodecheck`,`playcancel`,`mobilecheck`,`selftest`(含桩补 `native:true`).

## 12. 基线

- 基线提交:`af23892`(`docs(T-20261224-01/02): 归档桌面样板并收口任务记录`)
- 本地 `main` 比远端多 4 个提交,未推送.本次整改在此基础上进行,不涉及推送.
- 相关历史:`docs/work/T-20261224-01/`,`docs/work/T-20261224-02/` 已收口,本次为新任务 `T-20261224-03`.
- 关联文档:`C:\Users\CyLin\Desktop\12.24\检查报告-进入文件夹与主页加载链路.md`(第 4 节缺口来源).
