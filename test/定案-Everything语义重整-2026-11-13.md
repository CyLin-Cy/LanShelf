<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
# 方案: [Everything] 折叠面板语义重整 + 两条 [当前引擎] (2026-11-13)

状态: 已结案 2026-11-13. 归档到 `E:/LanShelf/test/定案-Everything语义重整-2026-11-13.md`, 桌面这份不保留.
用户 2026-11-13 定案: "整套整改方案都同意" + "同意,动手". 下列口径全部采纳, 无待确认项.

## 0. 需求 (用户原话摘)

> "Everything折叠面板"设计语义只是针对 "Everything在主机上安装", "Everything程序状态是否启动",
> "Everything 服务是否连接上LanShelf项目", 还有遗漏的点吗 ?
> 目前Everything折叠面板设计语义貌似有点偏离的我以上说的几点,
> 例如 "默认组合档下没装 Everything, 搜索会静默退回内置索引, 功能没坏",
> 这个是搜索引擎的目前状态, 与Everything毫不相关
> 1.应该在[搜索引擎]折叠面板里添加一项, 当前引擎(对标图片封面)
> 2.应该在[转码器]折叠面板里添加一项, 当前引擎(对标图片封面)

用户后续确认:
- 转码器选 "服务端加 `lastTranscode.engine`" 那条, 不走配置回显, 也不走能力推演.
- 告警三角改成组件健康判据, 接受 "没装 Everything 时常亮".
- 服务端进程允许我自行关闭 / 开启 / 重启 (项目仅测试调试阶段, 未投入使用).

## 1. 现状偏离清单 (源码事实, 非屏幕实测)

现在 `[Everything]` 的状态卡整段文本是
`Everything 服务 / 没连上 / <error 原文> / 搜索不可用`, 行2 右槽由 `cfg.engine` 与
`st.lastQuery.engine` 决定 (`index.html:18374-18383`). 偏离语义的内容:

| 现在写在 Everything 面板里 | 实际归属 | 去向 |
|---|---|---|
| `已退回内置索引` / `搜索不可用` | 搜索引擎本次可用性 | `[搜索引擎]` 当前引擎 |
| `未使用` (`ev.wanted === false`) | 引擎档位 | `[搜索引擎]` 当前引擎 |
| `上次查询 12 ms` / `上次走的内置索引` / `上次没问到` / `连着 N 次没答上` | 查询历史, 属于请求不属于组件 | `[搜索引擎]` 当前引擎附注 |
| 主语 `Everything 服务` | 把安装 / 程序 / 助手 / 连接状态糊成一个词 | 拆四层 |
| 三角判据 `engine === 'everything'` | 搜索引擎配置 | 见第 5 节 |

另外 `版本` 塞在行2 左槽, 一有 error 文案就被挤掉, 该固定显示.

## 2. 服务端字段实况 (不改服务端状态接口)

`server.js:evStatus()` 已给 17 个字段, 前端只用了 5 个. 全量:
`wanted / dll / helper / ready / version / db / error / timeoutMs / cooldownMs /
starting / startingMs / retryInMs / checkedAt / restarts / gaveUp / dllSha / dllOk`.

用户三点其实暗含四层, 中间夹着 LanShelf 自己拉起的助手进程:
安装 (`dll / helper / dllOk / dllSha / version`) -> Everything 主程序 -> `ev-helper` 助手
(`ready / starting / retryInMs / restarts / gaveUp`) -> 连接与数据 (`db / error / cooldownMs / timeoutMs`).

⚠ 如实记一处限制: **服务端没有 "Everything 主程序在不在运行" 的独立布尔**.
现在只能由 `error` 原文 (如 "Everything 没有在运行(IPC 连不上)") 与 `db` 推断.
本轮不擅自新增该字段 (用户只授权了 `lastTranscode.engine`), 所以第三行用 `error` 原文
如实呈现, 不编造一个 "程序已启动" 的判定. 要精确分层需另开一轮加服务端字段.

`dllOk` 的语义是 "dll 的 SHA 是否等于项目自带那份", 初值 `null` = 未知, `false` = 非自带.
它不是 "是否可用", 见第 5 节对三角行为的说明.

## 3. [Everything] 四层固定标签行

拆掉两行 capcard, 改成四行 `sp-item`, 标签常驻, 哪层坏一眼可见:

| 行 | 标签 | 值 (优先序) | 字段 |
|---|---|---|---|
| 1 | 安装 | `缺 Everything64.dll` / `缺 ev-helper.exe` / `已安装, 版本 x` (+ `非自带版本` 后缀) | `dll / helper / version / dllOk` |
| 2 | 助手 | `正在启动` / `正在重启, 约 N 秒后再试` / `就绪` / `已放弃, 重启 N 次` / `没就绪` | `ready / starting / startingMs / retryInMs / gaveUp / restarts` |
| 3 | 主程序 | `已连上` / `数据库未加载` / `<error 原文>` / `未探测` | `db / error` |
| 4 | 探测 | `HH:MM:SS` 绝对时间 (+ 冷却中 / 超时 N 秒 附注) | `checkedAt / cooldownMs / timeoutMs` |

状态词右对齐, 坏值用 `sz no` 警示色 (与全站 capcard 同语法). 版本不再被错误文案挤掉.
`capcard` 容器保留, 测试里的 `.acc[data-acc="everything"] .capcard` 定位不变.

## 4. 两条 [当前引擎] (对标图片封面)

对标物 `spRenderThumb` 的注释定死: "当前引擎 = 实况读数, 恒显示, 与引擎 seg 里想要的无关".
所以两条**都不是配置回显**, 否则等于把 seg 选中值再抄一遍.

### 4.1 搜索引擎: 数据现成

`/api/searchcfg` 已给 `st.engine` (`searchEngineMode()`, 实际生效, 含环境变量接管),
`st.engineApplied` (进程级), `st.enginePendingRestart`, `st.lastQuery.engine`, `effective`.
前端一个都没消费. ⚠ `index.html:18282` 明令别把 `engineApplied` 当真正生效的模式.

- 主读数: `自动 (Everything 优先)` / `只用 Everything` / `只用 内置索引`, 按 `st.engine`.
- 后缀: `进程级待重启` (`enginePendingRestart`), `被环境变量接管` (`envLocked` 有 engine 时).
- 附注 (`sp-sub` 一行): 查询历史 + 兜底结果, 即第 1 节搬过来的四条; 无样本 (`at=0`) 不画.
- 组合档没连上写 `Everything 没连上, 已退回内置索引`, 只用 Everything 档没连上写 `现在搜不了`.
  这两句是 "搜索这次走哪条路", 归这里才对.

### 4.2 转码器: 新增 `lastTranscode.engine`

服务端只给 `transcoder` (配置) 和 `encoders` (能力), 实际走哪条路是每次转码按
`tries` 队列现算的, 没有全局实况. 按用户选的方案:

- 模块级 `lastTranscode = { engine, stage, label, at }`, 进程内, 重启归零
  (与 `searchLast` 完全同语义).
- 写点: `server.js` 档位循环里 `ok = true; break;` 之前, 那里手上有 `t` 和 `tier`.
  `engine = t.hardware ? 'hardware' : (tier >= 2 ? 'software' : 'remux')`.
  `t.hardware` 是硬编那一档插入时打的标记, 同为 tier 2 但没有它就是 libx264 软件档,
  前两档是 `-c:v copy` 转封装. 只在 `ok = true` 那一支写, 失败换档不覆盖上一次实况.
- 出口: `GET /api/thumbcache` 加 `lastTranscode`, 前端 `SP.thumb.lastTranscode` 读到.
  设置页读配置的主入口就是它, 不用打第二个接口.
- 前端读数: `转封装 / 软件 libx264 / 硬件 <label>`, 加 `· 上次转码: <stage>` 的后缀;
  没转过写 `还没转过`, 不编造默认值. ⚠ 文案必须带 "上次转码", 不能让 "当前引擎"
  冒充实时状态 -- 转码没有全局常驻引擎, 只有上一次的实况.

## 5. 告警三角: 组件健康判据 (用户确认)

```
evBad = !dllOk || !ev.helper || !ev.ready || !ev.db || !!ev.error
```

与 `cfg.engine` 完全解耦: 三角现在说的是 "Everything 这个组件自己不可用",
不再是 "搜索功能坏了". 组合档没装也常亮, 是预期 (用户 2026-11-13 明确 "对,没错").
`wanted === false` (只用内置索引) 也照样按组件判, 因为组件该不该健康与用不用它无关.

⚠ 一并如实记: `dllOk === null` (没装) 和 `dllOk === false` (用户自带 dll, SHA 不符)
都会让三角亮. 后者是 "与预期版本不符", 不一定是故障. 第 3 节安装行会写
"非自带版本" 让原因可读. 若以后觉得这是误报, 把判据里的 `!dllOk` 换成 `!ev.dll` 即可,
本轮按用户确认的表达式原样实现.

## 6. 搬走 / 整改清单

- **搬走** (不是删): 搜索可用性, 查询历史, `未使用` -> `[搜索引擎]` 当前引擎.
- **整改**: 主语拆四层; 版本固定显示; `[刷新]` 只刷本面板 (第 7 节).
- **增加**: 两条当前引擎读数; 服务端 `lastTranscode` 一个字段.
- **不做**: 不加标题行摘要 (2026-11-12 已整条撤掉), 不动 `[上限与节奏]` / `[索引]`,
  不新建面板, `SP_ACC_GROUPS` 仍是 20 块, 不改 `spAcc()`.

## 7. [刷新] 只刷 Everything 自己的状态

现状 `sr-refresh` -> `spLoadSearch()` + `spRenderSearch()` 整页重建, 会换掉
`[上限与节奏]` 里正在输入的数值框. 项目已有先例: `spJobPanelBody()` + `spLoadJobs`
只替换转换队列面板的 `.bd`. 照抄该模式:

- 抽 `spEvState()` (返回 `ok / bad / starting / startStuck / retryMs / why`) 与
  `spEvPanelBody()` (四行 + 刷新按钮), `spRenderSearch()` 也调它, 判定只写一遍.
- `sr-refresh` 改为: `await spLoadSearch()` -> 只替换
  `.acc[data-acc="everything"] .bd` 的 innerHTML -> 把焦点还给新的刷新按钮
  (重建按钮会丢焦点, 2026-11-12 踩过).
- 不动 `.acc` 的 open class, 折叠状态保持.
- `spEvSig()` 补 `dll / helper / dllOk / version / restarts / gaveUp` (都是稳定布尔/字符串),
  仍**不加** `checkedAt / cooldownMs` -- 那两个每 300 ms 都变, 加进来就等于每次探活
  都重画, 会把用户正在改的数值框打断.

## 8. 影响文件与测试

| 文件 | 改动 |
|---|---|
| `server.js` | `lastTranscode` 模块变量 + 成功点写入 + `/api/thumbcache` 出口 |
| `public/index.html` | `spEvState` / `spEvPanelBody` 抽取, 搜索与播放两页各加当前引擎, 三角判据, 刷新委托 |
| `test/setcheck.mjs` | 约 20 处 Everything 状态卡断言改口径; 补四层状态 / 两条当前引擎 / 三角判据 / 局部刷新断言 |
| 其他套件 | 按回归结果同步 (widecheck 等只量几何, 预期不动) |
| 本文档 | 结案补执行记录后移入 `test/` |

## 9. 验证计划 (按测试对象分派, 2026-11-13 用户纠正后的口径)

- 桌面端 / 不分端的逻辑与文案: 主机 Chrome **桌面视口**
  (`test/setcheck.mjs` 那套 CDP: 1280x900 / DSF 1 / mobile:false), 不套设备模拟.
- 移动端窄档排版 (四行标签在 361 / 320 下会不会撑破): 本地模拟器, 读 DOM 与
  `getComputedStyle`, 不靠截图蒙. 模拟器没起来就明确报 "没设备", 不再静默降级.
- 全量 `runall` 16 支 + `fwlint` / `commentlint` / `tierlint` 三支静态检查.
- 服务端进程允许自行重启: 改完 `server.js` 重启 8787 让新字段生效后实测.

## 10. 不做清单 (带定案理由)

- 四区补摘要 / 审计块行数 / 全部收起后滚顶 / 跨标签实时同步: 2026-11-12 已逐条否决.
- Everything 面板不显示 "搜索是否可用": 那是搜索引擎的事, 正是本轮要拆掉的偏离.
- 不给 Everything 加 "程序已启动" 的独立布尔: 服务端没这个字段, 本轮不擅自扩服务端范围.
- 不把 `[索引]` 并进来, 不改 `engineApplied` 语义.

## 11. 执行记录 (2026-11-13 结案)

### 11.1 落地清单

| 文件 | 改动 |
|---|---|
| `server.js` | `lastTranscode` 模块变量 + 档位成功点写入 + `GET /api/thumbcache` 出口 |
| `public/index.html` | 新增 `spEvState()` / `spEvPanelBody()`; 搜索页 [当前引擎] 实况行 + 附注; 播放页 [当前引擎] 实况行; 三角判据改组件健康; `sr-refresh` 改局部重画; `spEvSig` 补稳定字段; 两条 `overflow-wrap:anywhere` CSS |
| `test/setcheck.mjs` | 夹具补服务端同款字段与 `status.engine`; 16 条旧状态卡/三角断言改四层与解耦口径; 新增 4 条(当前引擎搜索 / 刷新局部重画 / 转码器三档 / 服务端字段) |
| 备份 | `test/备份-server-2026-11-13-加转码实况前.js`, `test/备份-index-2026-11-13-语义重整前.html` (保留) |

删除的是旧两行状态卡判定段(4415 字符 -> 1495 字符), 不是把新逻辑叠上去.
`SP_ACC_GROUPS` 仍是 20 块, 面板数没变.

### 11.2 实测发现并修掉的两处 (方案外)

1. **连续 2 次没答上的警示色被盖掉**: `.sp-sub` 定义在 `.sp-warn` 之后, 同特异性下
   `color:var(--fg3)` 赢了, 附注实测 `rgb(139, 151, 166)` 而不是警示色.
   加 `#spSearchBody .sp-sub.sp-warn{color:var(--warn)}` 提权, 复测等于 `--warn`.
2. **旧 `engLab` 采集抓第一个 `.sp-linerow`**: 新增 [当前引擎] 行之后第一行变成它,
   断言落空. 改成先收 `.lab` 文本数组再挑"引擎"那行, 同时把 [当前引擎] 也钉进断言.

两处都是断言先红 -> 定位 -> 修 -> 复绿, 没有放宽断言蒙过去.

### 11.3 服务端进程重启 (用户 2026-11-13 授权)

停掉 8787 原进程 pid 5704, 以 `node E:/LanShelf/server.js` 重新拉起 pid 10508.
实测 `GET /` 200, `GET /api/thumbcache` 带
`lastTranscode: {engine:'', stage:'', label:'', at:0}` (重启归零, 页面写"还没转过").
全量回归各支自起服务, 不受这次重启影响.

### 11.4 回归

| 项 | 结果 |
|---|---|
| 全量 `runall` | **16/16 通过**, 9m34s |
| `setcheck` | 479 / 0 (改前 475) |
| `admui` / `widecheck` / `mobilecheck` / `mobmenu` | 109 / 50 / 48 / 134, 全 0 失败 |
| 三静态 lint | `fwlint` 189 文件零全角, `commentlint` 违规 0, `tierlint` 101 / 0 |

回归后又把 `setcheck` 里 6 处仍在描述"两行状态卡"的过时注释改准(纯注释, 不动逻辑),
复跑 `node --check` + 三 lint 归零 + `setcheck` 479/0, 确保交付文件与回归结果一致.

### 11.5 本机真实状态与四层读法 (接口事实 + 渲染推演)

`GET /api/searchcfg?probe=1` 实测: `engine = everything`, `dll/helper/dllOk = true`,
`ready = true`, `db = false`, `version = ''`, `error = "Everything 没有在运行(IPC 连不上)"`.

按新面板渲染: 安装 `已安装`(版本空, 不带后缀) / 助手 `就绪` / 主程序 `连不上`(警示色) /
探测 `<checkedAt 时刻>`, 故障原文单独一行 `<p class="sp-warn">`;
三角按组件健康判据亮; [搜索引擎] 当前引擎写 `只用 Everything · 现在搜不了`(警示色).
这一帧正好说明分工: 组件坏在哪一层由 Everything 面板说, 搜索还能不能用由搜索引擎说.

⚠ 这份是接口字段 + 渲染函数的推演, 不是对屏幕像素的取证.

### 11.6 本轮并行完成的两项环境处置

- `G:/插件/OnePlus_Ace5_Migration/debug-tools/mobile-debug.mjs`: 690-691 行的
  **静默降级 local 已移除**, 设备没起来时打印原因并 `exit(1)`; 显式 `--target local`
  保留供纯样式快调. `MOBILE_TESTING_PLAN.md` 里五处"降级/当前主力"表述同步改准.
  `node --check` 通过; 无设备时实测 exit 1 且不再产出 361 视口结果;
  显式 `--target local --headless --eval` 复测 7 请求 0 失败, vp 361x794.
  两份改动前备份: `debug-tools/备份-mobile-debug-2026-11-13-去降级前.mjs`,
  `备份-MOBILE_TESTING_PLAN-2026-11-13-去降级前.md`.
- 用户级 `MEMORY.md`: 写入"服务端进程允许自行关闭/开启/重启(项目仅测试调试阶段)",
  "按测试对象分派 + 浏览器跑在主机上 != 桌面视口", "静默降级已移除".

### 11.7 遗留与边界

- 服务端仍**没有** "Everything 主程序在不在运行" 的独立布尔. 第三行只用 `error` 原文
  如实呈现, 不编造判定. 要精确分层需另开一轮加服务端字段(本轮未授权).
- `dllOk === false`(用户自带 dll, SHA 不符)也会让三角亮. 安装行写"非自带版本"给原因,
  若日后判为误报, 把判据里的 `!ev.dllOk` 换成 `!ev.dll` 即可.
- 转码器 [当前引擎] 是"上次转码"读数, 进程内保存, 服务重启归零写"还没转过";
  没有触发过真实转码来验证 `lastTranscode` 的写入点, 三档实况由客户端注入 `SP.thumb`
  验证渲染, 服务端写入点由源码断言钉住. 要端到端验需真跑一次转码.
- 窄档(361 / 320)排版当轮**未上移动端模拟器**: 见 11.8, 已于同日补测并修掉一处 bug.
- 桌面草稿结案后移入 `test/`, 桌面这份送回收站, 不留副本.

### 11.8 窄档实测 (2026-11-13 追加, 移动端模拟器链路)

用户关掉桌面端虚拟机, 腾出内存起本地模拟器, 补上 11.7 那条遗留.

**环境与对象** (实测事实): `emulator-5554` (Play 镜像 `sdk_gphone64_x86_64`, 物理
1264x2780 @560dpi); `adb reverse tcp:8787` 后以 `http://127.0.0.1:8787/settings` 打开,
走本机超级用户免登录 -- 只做单页 DOM / 几何, 不跨文档, 不涉及权限档位.
361 档为设备默认密度; 320 档用 `adb shell wm density 632` (1264 / (632/160) = 320) 取得,
测完 `wm density reset` 复原.

| 档位 | 实测视口 | 文档横向溢出 | Everything 四行 | 两条 [当前引擎] | Sharp 长串 |
|---|---|---|---|---|---|
| 361 | 362x627 @3.5 | 0 | `szOver` 全 0 | 297/297 | 297/297 (面板 321/321) |
| 320 | 320x536 @3.95 | 0 | `szOver` 全 0 | 256/256 | 256/256 (面板 280/280) |

320 档另外做了一次**最长值注入** (版本 `1.4.1.1026a` + 非自带版本 / `正在重启 · 约 30 秒后再试`
/ `探测 07:24:04 · 冷却中 5 秒` / error 串里带 `C:\Program Files\...` 无空格路径):
`.sz` 的 `scrollWidth` 与 `clientWidth` 全部相等, 行高涨到 37-38px (值换到第二行),
面板 280/280, 文档溢出 0. 也就是说 `.sp-item .sz` 的 `nowrap` 在本项目最窄档位没有炸.

**实测发现并修掉一处 (本轮自己埋的)**: 361 档首次量到 Everything 状态卡只有 **113px** 宽,
右侧空着. 机制是 `.grow` 的规则为 `display:flex` 横排 (3158 行), 而重构时把故障原文
`<p class="sp-warn">` 作为**第二个 flex 子项**放进了同一个 `.grow` -- 卡片被原文挤掉
177px, 两者并排. 改前那一版 `.grow` 里只有一个卡片, 所以没有暴露.

修法对标同页 Sharp 位置行的既有写法: `.grow` 加 `style="flex-direction:column;align-items:stretch"`,
两个子项改成纵向栈. 修后 361 档卡片 296/296, 故障原文 297/297, 四行无裁切.
⚠ 这一处**只查横向溢出是查不出来的** (溢出前后都是 0), 表现是"卡被压扁", 所以回归里
专门加了一条钉卡片宽度.

**回归增量**: `setcheck` 在搜索分区 361 断言之后插入 320 档三段 (共 3 条断言) --
① 320 无横向溢出 + 四行与 [当前引擎] 都不裁; ② 状态卡撑满读数行 (含 24px 容差,
并说明 `clientWidth` 比 rect 少 2px 边框); ③ 转码器 [当前引擎] 行不溢出 + 面板头不裁.
量完 `setView(361, ...)` 复位, 后续手机档用例口径不变. `setcheck` 479 -> **482 / 0**,
`fwlint` 190 文件零全角, `commentlint` 违规 0.

**证据强度**: 上面的几何是**实测事实** (移动端模拟器链路, DOM + `getComputedStyle`,
非截图); `.grow` 横排与 CSS 断点归属是**源码事实**; 320 档注入态的"换行到第二行"
是由行高 37-38px 推出的解释, 未做像素取证.

### 11.9 第四行标签 连接 -> 主程序 (2026-11-13 追加)

不加布尔的前提下, 观感矛盾的根因是**主语**: 上一行"助手"是 LanShelf 自己拉起的桥,
它"就绪"与 Everything 本体"没在运行"可以同时成立; 标签叫"连接", 这两行读起来就像
自相矛盾. 改成"主程序", 四行读作 安装 / 助手 / 主程序 / 探测, 各自问的是不同的东西.

改动面: `public/index.html` 的 `row('连接', ...)` 一处 + 该行注释;
`setcheck.mjs:2197` 的标签数组与四处断言标题里的"连接行"; 本文档第 3 节表格与 11.5 的
渲染推演. 服务端零改动.

实测(移动端模拟器 361, 本机超级用户链路): 四行读作
`安装=已安装 / 助手=就绪 / 主程序=连不上 / 探测=07:46:19`, 卡片 297 = 读数行 297,
文档横向溢出 0. 回归 `setcheck` 482/0, 全量 16/16 (9m37s).

⚠ 值仍由 `error` 原文决定, **没有**因此新增"没在运行"的判定 -- 换成"主程序"只是把
主语说准, 不代表服务端能区分"没运行"与"IPC 被拦".

### 11.10 刷新后三角摘不掉 + [当前引擎] 停在旧值 (2026-11-13 追加, 用户报)

**现象** (用户截图): Everything 已启动后点 [刷新], 四行已变成 `主程序 已连上` / `探测 16:05:18`
(数据确实刷新了), 但 ① 标题上那枚三角还在, ② `[搜索引擎]` 的 [当前引擎] 仍写
`只用 Everything · 现在搜不了`.

**机制 A: 三角是渲染时生成的 DOM, 类名管不住它.** `spAcc()` 原来按 `opt.warn` **条件渲染**
`.wico`, 而 CSS 只有 `.acc.acc-warn .wico{color;display:inline-flex}`, **没有**"没这个类就
隐藏"的规则. 所以类被摘掉之后图标仍在, 只是颜色回落到正文色. 实测 (移动端模拟器 362x627):

| 状态 | 类 | 图标 |
|---|---|---|
| 构建时 warn | 有 | 13x13, `rgb(178,106,0)` 橙 |
| 摘掉类 | 无 | 仍 13 宽, `display:block`, `rgb(27,36,48)` 深灰 |
| 再加回 | 有 | 又变橙 |

反向也坏: 面板在"没病"时构建过, 之后加类**长不出图标**, 变成"橙底无三角".
用户截图里"标题没橙底 + 灰三角"正是"类已摘, 图标留着"的签名.

**机制 B: 同一个判断的两半分居两块面板.** 上一版 `sr-refresh` 只替换 Everything 的 `.bd`
(为保住 [上限与节奏] 里正在输入的数值框), 而 [当前引擎] 行住在 sreng 面板 -- 从来没被重画.
所以"搜索还能不能用"这半句永远停在旧值.

**修法**
- `spAcc()`: 图标改成**恒在 DOM**; CSS 新增 `.acc > .hd .wico{display:none}` 并**写在
  `.acc.acc-warn .wico` 之前** (两条特异性相同, 靠顺序决出胜负, 顺序倒了所有面板都顶三角).
  这样 `acc-warn` 重新是唯一真相, 局部重画只 toggle 类就够.
- `sr-refresh`: 改回 `await spLoadSearch(); spRenderSearch();`, 焦点还给重建后的按钮.
  一致性优先, 代价是 [上限与节奏] 里未保存的输入会被重置 (见 11.11 的待办).

**实测** (移动端模拟器, 复现用户序列: 注入故障态 -> 点 [刷新] -> 读回真实状态):

| 时刻 | acc-warn | 图标 | [当前引擎] | 四行 |
|---|---|---|---|---|
| 刷新前 | 有 | `flex`, 13px, 橙 | `只用 Everything · 现在搜不了` | 主程序 连不上 |
| 刷新后 | 无 | `none`, 0px | `只用 Everything` | 主程序 已连上, 探测 08:23:28 |

焦点在刷新后回到 `[data-a="sr-refresh"]`.

**测试同步**
- 标题采集: 缓存页那处 `.acc > .hd > span:first-child` 会取到空图标 span, 改成
  `span:not(.wico):not(.tri)`; 原来"第一个 span 是空串 = warn 面板"的判据作废.
- 三处 `querySelector('.wico')` 的存在性判据改成**显隐**判据 (`display !== 'none'`),
  否则图标恒在后这三条会永远为真.
- `refreshLocal` (数值框节点身份不变) **反转**: 现在断言节点被重建, 并新增一条
  "三角与 [当前引擎] 同时归位". `setcheck` 482 -> **483 / 0**.

**边界**: 这轮没做 -- 刷新会重置 [上限与节奏] 未保存输入; 该面板的"失焦即存"另开一轮.

### 11.11 [上限与节奏] 六项数值改失焦即存 (2026-11-13 追加)

**改前** (源码事实): 六个 `[data-sk]` 输入框没有任何 input/change 绑定, DOM 只在 `readCfg()`
里被读一次, 而 `readCfg` 只在 `[应用]` 里被调. 于是: 填完不点[应用] = 什么都没发生;
填到一半切分区 / 点[刷新] / 点[恢复默认] 都会静默丢弃.

**改法**

| 位置 | 改动 |
|---|---|
| `spSrCfgFromDom()` | 原来局部 `readCfg` 提到模块级, [应用] 与失焦即存读同一份口径 |
| change 委托 | 挂 `document` 上按 `#spSearchBody` + `[data-sk]` 过滤 (面板每次重画都换节点, 逐个绑会漏) |

**成功回写**: 提交后重新拉配置并重画, 界面以服务端值为准. `normalizeSearchCfg` 有上下限
(resultMax 10~2000 / 超时 1000~60000ms / scanLimit 0~5000000 ...), 界面填 0 会被存成 10,
重画后显示 10, 不会出现"界面 0, 实际 10". 与保留期那条 `keepValue` 回写同一思路.

**min 对齐**: `[结果条数]` 的 input `min` 从 0 改成 **10** (服务端下限), 其余五项保持 0 --
0 在它们那儿有语义 (不限 / 不按时间判断 / 不自动重建 / 不冷却).

**实测** (移动端模拟器, 真服务往返, 非注入):

| 步骤 | 界面 | 服务端 `/api/searchcfg` |
|---|---|---|
| 进入 | 500 | 500 |
| 改 501 后失焦 | 501 | **501** (已落库) |
| 改回 500 后失焦 | 500 | **500** (复原) |

**回归**: `setcheck` 新增 4 条 -- 填0失焦发一笔并回写10 / 值没变不发 + 空值不发并回填提示 /
两个框各改一次各发一笔且都带到服务器 / min 对齐.
测试用 `window.fetch` 桩拦截 POST, **不写真实配置** (该文件顶部约定).

**边界与遗留**
- 远程管理员登录但**没开"搜索与索引维护"权限**时, 六个框仍可编辑 (前端没有按 `search`
  权限置灰的入口), 失焦会逐次 403 + 提示. 与点[应用]同一条 403 路径, 只是频率变高.
  要不要按权限置灰是另一个决定, 本轮没做.
- `[应用]` 保留, 语义退化成"立即保存并回显服务端值"(失焦没触发时的兜底).
- `[刷新]` 仍是整段重画, 会重置"正在输入但还没失焦"的值 (见 11.10 的取舍).

### 11.12 远程无[搜索与索引维护]权限时: 能看不能改 (2026-11-13 追加)

**背景** (源码事实): 全站只有 6 处前端权限门控 (`roots` 隐藏分区 / `browse` 置灰选目录 /
`grantRole` / `adminAcct` / `chanCtl` / `auditDel` / `kickOthers`), 而 `log`, `logRaw`,
`audit`, `look`, `cache`, `search`, `browseopts` 这七项**只有服务端 403 兜底**, 界面照常可点.
搜索分区正好是要做失焦即存的那一屏, 于是"没权限时每次失焦弹一个 403"被顺手放大.

**用户裁决**: 形态 = 能看不能改; 范围 = 只做 `search`; 不加说明行.

**做法** (`public/index.html`, `spRenderSearch` 内)
| 控件 | 形态 | 理由 |
|---|---|---|
| 六个数值框 | 真 `disabled` + `title` | 真 disabled 连 `change` 一起切断, 失焦即存自然失效, 不留半截写入; 与本面板"被环境变量接管"同款 |
| 引擎三档 | `spSeg` 的 `dis`+`lock` (即 `aria-disabled` + `data-lock`) | 站内 2026-11-08 定的规矩: 按钮不用 disabled, 触屏"点了没反应"问不出原因 |
| `[应用]` `[恢复默认]` `[重建索引]` `[删除索引]` | `aria-disabled` + `data-lock` | 由全局 capture 层拦下并弹一句原因, 业务处理器根本进不去 |
| `[刷新]` | **不禁** | 只读探活 (GET `/api/searchcfg`), 服务端不查这项权限 |
| `[复制路径]` | **不禁** | 纯前端复制, 不写配置 |

判据 `srRO = spIsRemotePage() && !spPerm('search')`; 本机页面 `spIsRemotePage()` 为假,
所以本机永远全权, 与 `spPerm` 的 fail-closed 一致.

**实测** (移动端模拟器 362x627, 注入"远程 + 无权限"状态, 非真实远程会话):
六个框 `disabled` 全中且带 title; 引擎三档 `aria-disabled` 全 true; 点 `[应用]` → 弹
"远程未开放[搜索与索引维护], 只能在那台电脑上改", 无请求发出; `[刷新]` 无 disabled 无 lock;
横向溢出 0.

**回归**: `setcheck` 新增 3 条 (490/0) -- 输入框与分段全禁 / 四颗写按钮置灰且点[应用]不发请求 /
[刷新]与[复制路径]仍可用且授权后六框恢复可编辑.

**边界**
- 先用注入状态验过; **真实远程会话已于同日补测, 见 11.13** (Tailscale 地址判定为 remote,
  正反两面都过). 当时的空白是"登录后权限真的少一项"这条链路没被覆盖, 已闭环.
- 其余六个分区 (`log` / `audit` / `look` / `cache` / `browseopts` / `logRaw`) 仍是
  "可点 + 403", 本轮按用户裁决不动.
- 索引面板两颗按钮在"不维护索引"时本来就 `disabled`(既有逻辑), 那种情况下不会走 aria-disabled.

### 11.13 真实远程会话补测: Tailscale 链路 (2026-11-13 追加)

11.12 留了一条"没跑过真实远程会话". 当日用 Tailscale 补齐, 结论: **只读门控在真实远程会话下成立**,
正反两面都过.

**为什么不用 VM**: 权限判定不依赖"数据包是否真跨物理网卡". `isLocalRequest` 只认
`127.0.0.1` / `::1`, 其余一律走 `requireAdminInner` 的远程分支 (`viaLocal:false`,
`admPerm` 读 `getAdminCfg().remotePerms`). 用 VM 反而更差: 那份是 `D:\LanShelf` 独立副本,
`remoteEnabled` 关着, 代码靠手动同步, 测出来对交付物是间接证据; 且本机内存不足, VM 与模拟器
二选一. VM 真正不可替代的是网络抖动 / 多设备会话时序 / 审计里对端真实 IP 这类, 与本问题无关.

**链路成立的两个技术前提 (源码事实)**

| 环节 | 事实 |
|---|---|
| 判远程 | `isLocalRequest(req)` 只看 `req.socket.remoteAddress` 是否为回环. `100.93.34.126` 不是, 必走远程分支 |
| 过 Host 白名单 | `adminHostNames()` 取自 `lanUrls()`, 后者遍历**所有非 internal 的 IPv4**, `priv()` 只参与排序**不做过滤** -- Tailscale 地址因此天然在白名单里 |

⚠ 第二条是**副作用, 不是设计**: 白名单与"给用户看的局域网地址"共用同一个 `lanUrls()`.
哪天有人给它加一条"只收私网段"(看着像正常清理), Tailscale 访问会立刻变成 403 `denied`.

**覆盖情况 (同日查清, 更正最初"没有任何测试会报警"的判断)**: `admcheck` / `admsec` 的
`LAN_HOST` 取"第一个非 internal IPv4", 在本机恰好是 `100.93.34.126`, 所以这段白名单逻辑
**当前有间接覆盖** -- 若 `lanUrls()` 真的加上私网过滤, 这两支会红 (challenge 期望
`403 remote-off`, 会变成 `401 admin-required`). 但覆盖**取决于网卡枚举顺序**: 换一台
以太网排在前面的机器, `LAN_HOST` 就是 `192.168.x.x`, 过滤掉 100.x 之后测试照样绿,
风险重新变回静默. 所以"有测试"不等于"守得住".

**两次踩坑 (都是测试脚本的错, 不是产品缺陷)**

1. v1 用裸 `fetch` 发管理请求, 没带 `X-Admin-Sid`. 结果: `POST /api/searchcfg` 返回的 403 文案是
   `需要管理员(...)` -- 那是 `requireAdmin` **没凭据**, 不是权限不足; `/api/config?full=1` 也因同样
   原因拿不到 `admin.remotePerms`, 读成 `{}`, 一度误判为"权限表被剥空". 改走前端 `spFetch`
   (它在 `SP.auth.sid` 存在时自动加头) 后两项都正常.
2. 自检项写成 `window.SP`, 恒为 `undefined` (`SP` 是 `const`, 不挂 window), 于是输出里
   `spAuth:false` 却同时 `adminFlag:true`, 自相矛盾. 是读法错, 不是鉴权错.

**实测 (桌面视口 1280x900, 浏览器与服务器同一台机器, 经 Tailscale 网卡自环)**

| 步骤 | 结果 |
|---|---|
| `http://100.93.34.126:8787/` | 401 `login-required` (对照 `127.0.0.1` 200) |
| 内容登录 + SCRAM 管理登录 | 均 200, `role:admin`, 双向认证 `serverSigOk:true` |
| `/api/config?full=1` (带 sid) | `viaLocal:false`, `me.admin:true`, `remotePerms` **14 项 / 13 项开**, `search:false` |
| `spPerm('search')` / `spPerm('cache')` | **false / true** -- 只有被关的那项失效, 权限表完整 |
| 搜索分区 UI | 6 个数值框 `disabled` 且带 title; 引擎三档 `aria-disabled` 全 true; `[应用]` `[恢复默认]` aria; `[重建索引]` `[删除索引]` disabled; `[刷新]` `[复制路径]` 可用; 横向溢出 0 |
| `spFetch POST /api/searchcfg` | **403 `未开放[搜索与索引维护]权限`** (真正的权限闸, 不是没凭据) |
| 恢复 `search:true` 后同一远程会话 | `remotePerms` 14/14, `spPerm('search')` true, 六框 `dis:0`, 同一 POST **成功** (`resultMax` 原值 500) |

最后一行是**正对照**: 证明前一步的 403 确由 `search` 这一项引起, 而不是会话或链路问题.

**边界**
- 网络路径**不是真跨设备**: 浏览器与服务器同在宿主机, 只是经 Tailscale 网卡自环. 但服务端
  判定分支是真的远程 (`viaLocal:false`), 这正是要验的对象. 不说成"真实远程设备".
- 权限是**本机改 / 远程看**: `hasPerms && !who.viaLocal -> 403`, 远程改不了权限 (救援闸),
  所以流程分两段. `admPerm` 实时读 `getAdminCfg()`, 不在会话里快照, 改完立即生效, 无需重登.
- Tailscale 网络里另两台手机当时均 offline, 未用第二台物理设备复验 (也不需要, 判定在服务端).
- 测完已恢复原值 (`remotePerms` 14/14, `search:true`), 配置无残留; 临时脚本执行完即删.

### 11.14 Host 白名单与展示地址拆分 (2026-11-13 追加)

**根因**: `adminHostNames()` 原来从 `lanUrls()` 取地址, 而那是**展示**用的函数 (页面顶栏与
设置页里"手机该输哪个地址"). 两个语义要求相反: 展示要挑最好用的那一个, 白名单要收**全部**.
共用之后, 一次看起来正常的展示层清理 (只留私网段 / 按接口过滤) 就会静默把 Tailscale 这类
VPN 地址踢出白名单 -- 而 11.13 能登录, 靠的正是这个副作用.

**改动**

| 位置 | 内容 |
|---|---|
| `server.js` 新增 `hostAllowAddresses()` | 遍历网卡收**全部**非回环 IPv4, 不过滤私网段 (CGNAT `100.64/10` 与 link-local 都可能是真实入口) |
| `adminHostNames()` | 数据源换成 `hostAllowAddresses()`, 不再引用 `lanUrls()` |
| `lanUrls()` | **一个字未动** (展示行为不变, 顺序仍是私网优先) |
| `test/admcheck.mjs` 第 4b 节 | 新增 4 条断言: 逐接口地址验白名单 / 反向验名单外仍被拒 / 源码验 `adminHostNames` 不依赖 `lanUrls` |
| `test/runall.mjs` | `admcheck` **纳入回归** (16 -> 17 支) |

**为什么要专设 4b, 而不是只验 `LAN_HOST`**: `LAN_HOST` 取"第一个非 internal IPv4". 本机
`Tailscale` 排在以太网前面, 所以今天恰好覆盖; 换一台以太网在前的机器, 即使 `lanUrls()`
加了私网过滤也照样绿 -- 覆盖会退化成靠运气. 4b 逐个地址验, 与枚举顺序无关.

**为什么要加源码断言**: 行为断言只能证明"当前全收". 若有人把数据源改回 `lanUrls()` 且
`lanUrls()` 尚未加过滤, 全部断言仍然绿. 只有读源码才能拦住这个回退.

**为什么要纳入回归**: `admcheck` 原本在 `SUITES` 表外, 只单跑. 断言写在不进回归的套件里
等于没守住. 与 2026-11-12 把 `admui` 纳入的理由相同. `admcheck` 自起实例 + 临时数据目录,
不碰真实配置.

**实测 (重启 8787 后)**

| 项 | 结果 |
|---|---|
| `Host: 100.93.34.126` challenge | 200 (白名单收录) |
| `Host: 192.168.0.150` challenge | 200 |
| `Host: not-this-host.invalid` | 401 `admin-required` (名单外仍拒) |
| `lanUrls()` 展示值 | `['http://192.168.0.150:8787/', 'http://100.93.34.126:8787/']` (与改前一致) |
| `admcheck` | 53 / 0 |
| 三 lint | `fwlint` 199 文件零全角, `commentlint` 0, `tierlint` 101 / 0 |
| 全量 `runall` | **17/17 通过**, 9m42s (纳入 `admcheck` 后由 16 支变 17 支) |

**已知边界: MagicDNS 全名过不去**

同日实测 (`Host` 与 `Origin` 同时改):

| Host | 结果 |
|---|---|
| `100.93.34.126` | 200 |
| `CYLIN-0` (`os.hostname()` 短名) | 200 |
| `cylin-0.tail497abc.ts.net` (MagicDNS 全名) | **401 `admin-required`** |

`adminHostNames()` 只补了 `hostname` / `.local` / `.lan` 三种写法, `.ts.net` 全名不在其中.
用 IP 或短名访问不受影响; 要用全名 (例如将来走 HTTPS 证书) 需要另加白名单来源, 属加功能,
本轮未做.

---

## 文案修订 (2026-11-14, 后续轮次)

这篇里引用的几处旧文案**已在本篇之外的一次整改中换掉**, 原文保留作为当时的事实记录,
不要按它去改代码:

| 本文引用 | 现状 |
|---|---|
| `现在搜不了` (§83 / §218 / §308 / §338) | 改成 `当前无法使用搜索功能`, 且从副注升为 [当前引擎] 的主值第三态 |
| `只用 Everything · 现在搜不了` | 现在写 `当前无法使用搜索功能 · Everything 没连上 · 上次查询 ...` -- 档位词不再出现在读数行 |
| `Everything 没连上, 已退回内置索引` | 现在写 `内置索引 · Everything 没连上`(主值答实际走了哪条路) |
| `· 进程级待重启` | 改成 `· 新档重启后生效` |
| `· 被环境变量接管`(无值) | 改成 `· 被环境变量接管: index`(带值, 对齐 [图片封面]) |

来龙去脉与逐条断言见 `定案-设置页视觉修补-2026-11-13.md` 的 D / F 两项.

---

## 后续变更注记 (2026-11-15, 议题七)

本文记录的是 2026-11-13 的裁决, 原文一律不改写. 之后有两处改动盖在它上面, 读本文时须知:

1. **行名"安装"已改成"组件"**: 第 44 行把 `version` 归进 `安装 (dll / helper / dllOk / dllSha / version)`
   那一层. 查证后确认这一行的主语是 `tools/everything/` 下的 dll 与助手脚本, 不是"Everything 主程序
   装了没", 同一个"安装"承担了两个对象, 故行名改为"组件".
2. **`version` 已移出该层, 改由"主程序"行显示**: 版本不是 dll 的属性, 而是探活时主程序回包的字段
   (`server.js` 的 `version`, `evVersionText()` 还会把 0.0.0 过滤成空). 所以"版本未知"这类补丁文案
   不再需要 -- 连不上时本来就读不到版本, 那是"主程序 连不上"已经说清的事.

落地形态与断言见 `计划20261114-23.26.md` §13; 行名与版本位置的断言在 `test/setcheck.mjs`
(`evNames` 数组与 `evRow3Word`).
