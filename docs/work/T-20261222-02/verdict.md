# T-20261222-02 验收结论

任务编号: T-20261222-02
验收者: cue-verify (独立验收, 只读产品/测试/配置文件)
验收时间: 2026-12-22 09:34 - 10:05 +08:00
基线提交: c96d8eb5dc722fd42487bff227871f226093b8fd
最终结论: [PASS] 接受, 附非阻断缺陷 D1 与附注 N1-N5 (见第 6 节)

## 1. 验收范围

- 依据: 任务包 `brief.md` 的 15 条验收标准; 桌面计划第 5 节 (12 条) 与第 10 节 (样板最终状态); 实际 `git status`/`git diff`/代码/运行行为. 未采信 `report.md` 的自述结果, 所有结论来自独立执行或读码.
- 独立执行: 静态检查, 既有套件, `test/cuecheck.mjs`, 隔离 UI 子集, 自写桌面 Chrome 探针 (真实 headless Chrome + 自起临时 server.js), 自写真实移动端探针 (Android 模拟器 OnePlus_Ace5 + Chrome for Android + 局域网 IP + 两道登录墙).
- 写入限制: 只写本文件与 `test-manual/cue-verify/` 下的测试产物; 未修改产品文件, 测试文件, 配置或数据文件; 未 commit/push. 真实 8787 服务 (PID 19292) 与 `config/` 未被触碰 (users.json/admin.json/thumbs.json mtime 与验收前一致).

## 2. 写入范围, 编码与静态检查

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| `git status --porcelain` | 仅 5 个已跟踪文件被修改: public/app.css, public/index.html, public/parts.json, test/README.md, test/runall.mjs; 未跟踪: docs/work/T-20261222-02/{brief,report,status}.md 与 test/cuecheck.mjs. 未改 server.js, src/, 其他 public 资源, 配置与数据 | [实测] |
| `git diff --stat` | app.css +86/-2, index.html +484/-37, parts.json +20/-2, test/README.md +3/-1, test/runall.mjs +5/-1 | [实测] |
| 既有测试断言零修改 | 既有测试仅 test/runall.mjs 登记 cuecheck 并加入 ui 分组; test/README.md 只改档位计数, 新增 cuecheck 行与环境变量行; 其余既有测试文件零改动 | [实测] |
| 凭据扫描 | diff 与新增仓库文件中无测试账号, 口令, 会话令牌 | [实测] |
| public/index.html | CRLF 22791, 裸 LF 0, 无 BOM | [实测] |
| public/app.css | LF 4898, CRLF 0, 无 BOM | [实测] |
| 新文件/改后文件 BOM | test/cuecheck.mjs, public/parts.json, test/runall.mjs, test/README.md, 任务包文档均无 BOM | [实测] |
| `node test/fwlint.mjs` | 738 文件, 零全角, exit 0 | [实测] |
| `node test/bomlint.mjs` | 721 文件, 无 BOM, exit 0 | [实测] |
| `git diff --check` | exit 0, 无空白错误 | [实测] |
| `node test/runall.mjs --only=doc` | 6/6 通过, 4.0s, exit 0 (commentlint 0 违规, fwlint 738, versionlint, themelint 10 项, partlint 3 项, changeloglint 4 项) | [实测] |
| `node test/partlint.mjs` | 702 个顶层函数全部有合法标记; 幽灵条目 0; counts 一致 home 84 / set 351 / both 267 | [实测] |
| parts.json 由生成器重算 | 将 public/index.html 与 tools/dev/parts.mjs 复制到临时目录运行生成器, 输出 702 函数 / 8 closure rounds, 与工作区 parts.json SHA-256 完全一致: EE24F7FDB323391BB1E8B19E17D597764A407EAD2119D937DFB02F30BB290E3F; 工作区文件未被该验证改动 | [实测] |

## 3. 15 条验收标准独立检查表

| 条 | 验收标准摘要 | 结果 | 独立证据 |
| --- | --- | --- | --- |
| 1 | 全新配置默认值: 背板 0%, 细描边, 字色 #ffffff (白预设选中, 自定义色块白), 常规 400, 恢复默认置灰 | [PASS] | [实测] cuecheck 150/0; 桌面探针 P1; 移动端 M3 |
| 2 | 未进设置页直接灯箱: 透明背板, 细描边, 白色, 400 | [PASS] | [实测] 桌面探针 P1: 主页 #viewer 与 #spPrev 变量为新默认; 移除内联变量后 CSS 兜底仍为 rgba(0,0,0,0) / #ffffff / 400 / thin 精确值 |
| 3 | 旧 token white/yellow/cyan/gray 迁移为 #ffffff/#ffe066/#d9f0ff/#e8e8e8, 预览与灯箱生效且不报错; 旧默认 75/soft 不强制迁移 | [PASS] | [实测] 桌面探针 P3: 四个 token 的预览/读数/自定义色块/选中态正确, 读取不改写原始存档, 迁移不记最近使用; yellow 在主页 #viewer 生效; 旧默认 75/soft/white 原样显示与生效, 存档保持原 JSON, 恢复默认可用; 仅恢复默认切到新默认; 保存后只写小写 #rrggbb (含读入 #ABCDEF 后保存为 #abcdef). 附注: 见 D1 (仅手工构造的 constructor/__proto__ 损坏值) |
| 4 | 10 预设顺序/色值, 无黑色, 点击生效与 aria-pressed, 浮层打开时点预设不关闭并同步浮层控件, 手机 5+5 与自定义入口同排不溢出, 旧迁移色不匹配新预设但保持 | [PASS] | [实测] 桌面探针 P4/P10, 移动端 M3/M8; cuecheck 预设顺序与点击; 10 个预设逐一点击后选中/读数/自定义色块/预览/存储同步; 浮层打开时点红/蓝保持打开且当前色/HEX/色相/色域板/手柄/最近使用选中态同步; 手机 5 列两行 (红橙黄绿青 / 蓝紫粉白灰) 同排不溢出; 旧 #ffe066 等不匹配新预设且 customActive=true |
| 5 | 自定义调色: 浮层开关, 色域板/色相/HEX 实时, 松手/change 保存, 刷新保持, 自定义色时预设均不选中, 非法 HEX 不改色且失焦回退, 方向键 2 / Shift 10, 纯黑可选, 边框无渗色, 手柄贴边 clamp | [PASS] | [实测] 桌面探针 P6-P8; 移动端 M4-M7; cuecheck 第 4/5 节. 色域板 pointerup/pointercancel 提交; 方向键每键保存, 失焦只记最终色一次; 色相 input 不落盘/change 保存; HEX input 合法实时/非法 .bad/change+blur 归一或回退/Enter 触发 blur 提交; #000000 可选且无预设选中; computed background-origin/clip=border-box, repeat=no-repeat, 内联只写 background-image; 四角手柄均在色域板内 |
| 6 | 最近使用: 空态隐藏, 最多 6, 最新在前, 去重, 仅记自定义非预设色, 点击置顶且浮层保持, 刷新保留, 恢复默认不清空, 损坏/重复/预设/非法过滤, 清空可用 | [PASS] | [实测] 桌面探针 P9 (fb-cue-recent 独立键; 空态 hidden 且高度 0; 上限 6; 重复置顶; 预设/迁移/恢复默认/拖动中间值不记录; 损坏 JSON/非数组/非法项/重复/预设过滤; clearCueRecent 删除键并隐藏, 浮层保持打开); 移动端 M5-M8 (真实触摸拖动提交后出现, 4 个 24px 色点在底部面板内). 清空入口见附注 N2 |
| 7 | 五档边缘 无/细描边/柔阴影/描边+阴影/强阴影 实时变化, combo 为 thin+soft 精确拼接, 默认细描边, 手机五档文案不裁切不换行, 预览字号固定 100%, 背板 0%+细描边预览正确, 置灰实时跟随 | [PASS] | [实测] 桌面探针 P2/P5/P10: 五档阴影与计划 3.4 逐字相等, combo 恰为 thin+soft 拼接 (8+2=10 个 rgba 阴影); 预览与 #viewer 实时; 预览 --cue-font-size 固定 100%; 560/420/361 与 561-641 各宽度五档 scrollWidth<=clientWidth 且 nowrap; 移动端 M3 同项通过; 背板 0/50 与粗细 400/700 实时且置灰跟随 |
| 8 | 恢复默认确认文案, 四项回新默认, 自定义色块回 #ffffff, 浮层关闭, 最近使用不清空, 提醒与广播文案协调 | [PASS] | [实测] 桌面探针 P5: 确认正文含 "背板 / 字色 / 文字边缘 / 粗细 四项全部回到默认. 这四个值只存在这台电脑的浏览器里, 随时可以再调."; 确认后四项回默认, 存储为 {"bg":0,"edge":"thin","color":"#ffffff","weight":400}, 浮层关闭, 最近使用保留, srAnnounce 含 "字幕样式已恢复默认"; 移动端 M8 真实触摸确认通过 |
| 9 | 预览三场景 暗/亮/明暗交界 正常, 无闪烁, 无资源缺失误报 | [PASS] | [实测] 桌面探针 P2: 真实 VIDEO, src=cue-preview.mp4, track=cue-preview.vtt, track mode=showing 且有 cue, readyState>=1, videoWidth>0, video.error=null, paused=true (定格不播), spMissing=false, 三场景 seek 到 1.5/4.5/7.5s; cuecheck 同项; 移动端真实截图可见明暗交界场景字幕正常 |
| 10 | 键盘可达: Tab 聚焦, 焦点可见, 空格/回车可操作, Esc 关闭并把焦点还给触发按钮, 点击外部关闭 | [PASS] | [实测] cuecheck focus-visible 2px outline 与真实 Enter 操作预设; 桌面探针 P6: 打开后焦点在 dialog, Esc 只关浮层且焦点回触发按钮, 设置页未误关, 外点/关闭按钮/再次点触发按钮均关闭; [读码] 浮层控件为原生 button/input/range 且顺序紧随触发按钮 |
| 11 | 无控制台报错, 不新增网络请求, 不新增服务端接口 | [PASS] | [实测] 桌面探针 P11: 交互期间 fetch 调用 0, 非 data/blob 网络请求 0, 全程无 page error/未处理拒绝/console error; 移动端零 page exception 与 JS console error (仅 401 登录墙与 403 只读响应的网络日志); cuecheck 同项通过; [读码] diff 未改 server.js 与 src/, 无新接口 |
| 12 | 仅改允许文件, 不改其他分区与全局主题, 旧断言变更仅限冲突项并有说明 | [PASS] | [实测]/[读码] 见第 2 节; 既有测试断言零修改, report.md 第 3 节声明无旧断言调整; 新 CSS 仅作用于 #spCue/.scp-*/.sp-color-* 与 #viewer 兜底变量; 浮层跟随主题变量 (桌面探针 P6 亮/暗实测) |
| 13 | 新增 test/cuecheck.mjs 通过, 覆盖核心项, 默认档登记并纳入 ui 分组, README 有说明 | [PASS] | [实测] node test/cuecheck.mjs 150/0; [读码] 真实 headless Chrome + 自起临时 server.js + 临时数据/缓存/日志/Chrome profile, 空闲端口, CUE_PORT/CUE_CDP 可覆盖; 不写真实 config/logs; 默认档 81 支/全量 96 支 (按 SUITES 统计: 96 项, groupOnly 13, shape 1, device 1, 默认 81, 与 README 一致); runall GROUPS.ui 含 cuecheck; README 有 cuecheck 行与 CUE_PORT/CUE_CDP |
| 14 | 真实模拟器 OnePlus_Ace5 经局域网 IP 按两道登录墙验收 | [PASS] | [实测] 见第 8 节: emulator-5554 (AVD OnePlus_Ace5, Android 15, 1264x2780, density 560) + Chrome for Android 156.0.8078.81, 经 http://192.168.0.150:10529/ (隔离临时服务) 通过内容登录表单与胶囊 SCRAM 管理员登录, 45/0; Via 未单独复测 (见第 9 节) |
| 15 | 自动检查全部通过 | [PASS] | [实测] 见第 5 节命令与结果: doc 6/6, fwlint, bomlint, partlint, git diff --check, sputilcheck 104/0, syncaliascheck 11/0, syncgatecheck 9/0, syncwiringcheck 24/0, dpcheck 110/0, cuecheck 150/0, 隔离子集 7/7 |

## 4. 计划第 5 节与第 10 节补充核对

1. 预览背板/粗细是否动态 (计划 1.4, 5.6, 10.2): 产品预览 #spPrev 读取 --cue-bg/--cue-color/--cue-weight/--cue-shadow, 随背板滑杆, 粗细按钮, 字色, 文字边缘实时变化; --cue-font-size 由 CSS 固定 100%, 不与灯箱字号联动. 计划 10.2 的 "背板固定 0%, 粗细固定 400" 是对样板状态的描述 (样板没有背板与粗细控件), 不是产品预览的固定值要求; 计划 5.6 明确要求背板拖到 0% 与细描边的实时预览正确. 判断: 实现符合计划 1.4/5.6, 可接受. 附注 N3.
2. 清空最近使用入口 (计划 3.2.2/10.2 与 brief 排除样板调试区): 产品无可见调试按钮, 只提供全局函数 clearCueRecent(); 调用后删除 fb-cue-recent, 隐藏整行, 浮层保持打开. 计划 10.2 把调试区标为 "非最终界面", brief 明确 "不保留样板调试区", 因此函数形式可接受. 附注 N2.
3. 手机档几何: 真实移动端 innerWidth=361, dpr=3.5; 预设为 5 列网格两行 5+5 (红橙黄绿青 / 蓝紫粉白灰), 视觉 26px, grid 高约 61px; 透明点击区 ::after 为 38px (36..40 范围内), 外缘外侧 4px 命中按钮; 五档文案含 "描边+阴影" scrollWidth<=clientWidth, nowrap, 未裁切未换行; 浮层 fixed 底部, 宽 333px (=min(336, 361-28)), 距底 14px, 16px 圆角, 在视口内无溢出; 最近使用 6 个 24px 色点在浮层内. 附注 N1 (相邻 38px 点击区在 9px 间隙内重叠 3px, 间隙中点命中后一个兄弟按钮; 外缘方向均命中自身).
4. 旧默认 75/soft/white: 读取后不强制迁移, 原始存档不被改写; 只有 [恢复默认] 才切到新默认. 已实测.

## 5. 实际运行命令与结果

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `node test/fwlint.mjs` | 738 文件零全角, exit 0 | [实测] |
| `node test/bomlint.mjs` | 721 文件无 BOM, exit 0 | [实测] |
| `node test/partlint.mjs` | 3 项通过, 702 函数, 0 违规, exit 0 | [实测] |
| `node test/runall.mjs --only=doc` | 6/6 通过, 4.0s, exit 0 | [实测] |
| `git diff --check` | exit 0 | [实测] |
| `node tools/dev/parts.mjs` (临时副本) | 702 函数 (home 84 / set 351 / both 267), 8 closure rounds; 产物 SHA-256 与工作区 parts.json 一致 | [实测] |
| `node test/sputilcheck.mjs` | 104 通过 / 0 失败, exit 0 | [实测] |
| `node test/syncaliascheck.mjs` | 11 通过 / 0 失败, exit 0 | [实测] |
| `node test/syncgatecheck.mjs` | 9 通过 / 0 失败, exit 0 | [实测] |
| `node test/syncwiringcheck.mjs` | 24 通过 / 0 失败, exit 0 | [实测] |
| `node test/dpcheck.mjs` | 110 通过 / 0 失败, exit 0 | [实测] |
| `node test/cuecheck.mjs` | 150 通过 / 0 失败, exit 0; 日志 test-manual/cue-verify/cuecheck.log | [实测] |
| `node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck` | 7/7 通过, 5m28s, exit 0: setcheck 666/0, cuecheck 150/0, selftest 284/0, e2e 33/0, q07behavior 128/0, q07syncfail 36/0, q07stores 70/0; 日志 test-manual/cue-verify/iso-subset.log | [实测] |
| 桌面独立探针 `node test-manual/cue-verify/probe.mjs` | 138 通过 / 2 失败; 2 项失败均对应 D1 (损坏存档 color=constructor/__proto__); 其余默认/迁移/预设/浮层/色域板/键盘/HEX/最近使用/恢复默认/布局/网络/异常项全部通过; 日志 test-manual/cue-verify/probe-results.txt 与 probe-console.log | [实测] |
| 移动端独立探针 `node test-manual/cue-verify/mobile-probe.mjs` (环境变量 LS_USER/LS_PASS 注入) | 45 通过 / 0 失败, exit 0; 日志 test-manual/cue-verify/mobile-results.txt 与 mobile-console.log | [实测] |

说明: 隔离子集首次运行 6/7, selftest 的 mobilecheck 子项失败 (chrome-error://chromewebdata/). 原因是验收者并行调试模拟器时执行了 `adb forward tcp:9333 localabstract:chrome_devtools_remote`, 而 test/mobilecheck.mjs 默认使用 CDP 端口 9333 启动自己的 headless Chrome, 因而连到了模拟器 Chrome 的登录页; 移除该 forward 后串行重跑为 7/7. 首次失败日志保留为 test-manual/cue-verify/iso-subset-run1-collided.log, 属于验收环境端口冲突, 不是产品缺陷.

未运行: `node tools/dev/gate.mjs --full`. 原因: 计划与 brief 仅在进入发版流程时要求, 为可选且按历史记录约需 21 分钟; 本次已独立运行 brief 第 15 条要求的全部套件.

## 6. 代码审查发现

### D1 (非阻断缺陷, 建议后续修复): 损坏存档 color 为 constructor 或 __proto__ 时打开设置页抛 TypeError

- 位置: public/index.html 的 `normalizeCueColor` 使用普通对象 `CUE_LEGACY_COLORS[s]` 查表, 仅做 `v.trim().toLowerCase()` 后判断真值.
- 原因: `'constructor'` 与 `'__proto__'` 小写后命中 Object.prototype 上的继承成员 (`Object` 构造函数 / `Object.prototype`), 返回值真值而非空串. `cueStyle` 初始化据此把 `cueStyle.color` 设为函数/对象; `applyCueStyle` 因 normalizeCueColor 非字符串回落 #ffffff 仍正常, 但 `syncCueUI` -> `renderCueRow` 执行 `cueStyle.color.toUpperCase()` 抛 TypeError.
- 复现: localStorage `fb-cue-style` 设为 `{"bg":0,"edge":"thin","color":"constructor","weight":400}` (或 `"__proto__"`), 刷新 /settings.
- 期望: 按计划 3.2.4 "其他值: 回落默认 #ffffff", 不抛错, 设置页正常打开.
- 实际: 探针观测 `cueStyle.color=function Object() { [native code] }`, `syncCueUI` 抛 `cueStyle.color.toUpperCase is not a function`, `#setPage` 未显示 (`setPage.show=false`), 产生 1 条未捕获异常; `__proto__` 同样.
- 建议修复: 查表前加 `Object.prototype.hasOwnProperty.call(CUE_LEGACY_COLORS, s)`, 或将迁移表改为 `Object.create(null)` / Map.
- 影响评估: 仅由手工构造的损坏存储触发; 旧版本写入过的合法值只有 white/yellow/cyan/gray 与 #rrggbb, UI 所有写入入口均输出合法小写 #rrggbb; 不影响 15 条验收标准中的任何一条, 故列为非阻断, 但建议作为后续小修. 桌面探针 2 项失败即此缺陷.

### 附注

- N1 (触摸区重叠): 38px 透明点击区 (26px + 2x6px) 在 9px 间隙内相邻重叠 3px; 行间隙中点命中后一个兄弟按钮 (探针 560/420/361 实测 midpoint 命中 #1e90ff), 外缘方向 4px 点均命中自身. 满足计划 36..40px 要求, 属于可接受的取舍; 如后续要消除重叠, 可缩小到 35px 或增大间隙.
- N2 (清空最近使用): 仅全局函数 `clearCueRecent()`, 无可见按钮; 见第 4 节判断, 可接受.
- N3 (预览背板/粗细): 产品预览动态跟随控件, 与计划 10.2 样板固定值不同但符合 1.4/5.6; 可接受.
- N4 (最近使用按钮焦点): [读码] `renderCueRecent` 每次 `syncCueUI` 重建按钮, 点击最近色后原焦点按钮被移除, 键盘焦点落到 body; 计划只要求 Esc/关闭按钮归还焦点, 不影响验收, 记为可访问性附注.
- N5 (561px 浮层溢出到行盒外): [实测] 561px 打开浮层时, 绝对定位浮层右缘 541px 超出字色行内容盒右缘 531px 约 10px, 但仍在 561px 视口内, 文档 scrollWidth=561=innerWidth, 无横向滚动; 仅内部 scrollWidth 记账差异, 无可见溢出.
- N6 (恢复默认后的重复提交): [读码] HEX 输入的 change 与 blur 共用 `commitCueHexInput`, Enter 触发 blur 时可能提交两次; 结果幂等 (重复写入与 rememberCueRecent 去重), 无功能影响.

## 7. 独立桌面浏览器验收 (摘要)

工具: test-manual/cue-verify/probe.mjs, 自起临时 server.js (临时数据/缓存/日志目录, 空闲端口) + 真实 headless Chrome (临时 profile). 结果 138 通过 / 2 失败 (仅 D1).

- P1 默认值与 CSS 兜底: 主页 #viewer/#spPrev 新默认; 移除内联变量后 CSS 兜底一致; 设置页默认控件, 置灰, 浮层 hidden, 最近使用隐藏且高度 0.
- P2 预览: 真实 video + vtt, track showing, 三场景 seek 1.5/4.5/7.5, 无资源缺失误报, paused; CSS 固定 100%; 背板 50%/粗细 700 实时反映到预览.
- P3 迁移与存储: 四 token 迁移; 旧默认 75/soft/white 不改写原存档; 保存后只写小写 #rrggbb (读入 #ABCDEF 后保存为 #abcdef).
- P4 预设: 10 项逐一点击同步; 浮层打开时点预设保持打开且同步当前色/HEX/色相/色域板/手柄/最近使用选中态; 刷新保持.
- P5 边缘: 五档精确阴影与 combo; 恢复默认确认全文与四项回默认; 最近使用保留; 广播文案.
- P6 浮层: 打开/关闭/Esc 焦点归还/外部点击/关闭按钮/触发按钮切换/亮暗主题变量.
- P7-P8 调色: 色域板拖动实时 (中间值不落盘不记最近使用), pointerup/pointercancel 提交; 纯黑; 手柄四角 clamp; 方向键 2 / Shift 10 每键保存, 失焦只记最终色; 色相 input/change; HEX 合法/非法/省略 #/Enter/blur; 预设色不记最近使用.
- P9 最近使用: 独立键, 空态, 上限 6, 去重, 置顶, 刷新保持, 损坏过滤, clearCueRecent.
- P10 布局: 1280 单行; 560/420/361 5+5 与 38px 点击区; 浮层固定宽 min(336, vw-28), 距底 14, 16px 圆角; 五档不裁切; 561/580/600/640/641 无文档横向溢出且浮层在视口内; 最近使用 6 个 24px 不溢出.
- P11 网络/异常: 交互期间 fetch 0 次, 非 data/blob 请求 0, 无 JS 异常/console error.
- P12 (D1): constructor/__proto__ 损坏值导致 syncCueUI 抛错, setPage 不显示; toString 正常回落.

## 8. 移动端实测记录

- 设备: Android 模拟器 emulator-5554, AVD OnePlus_Ace5, model sdk_gphone64_x86_64, Android 15, 屏幕 1264x2780, density 560. 启动方式: 命令行 `emulator.exe -avd OnePlus_Ace5 -no-window -no-audio -no-snapshot-save -gpu swiftshader_indirect`, 等待 get-state=device 与 sys.boot_completed=1.
- 浏览器: 模拟器内 Chrome for Android 156.0.8078.81 (UA: Linux; Android 10; K ... Chrome/156.0.0.0 Mobile Safari/537.36), 页面视口 innerWidth=361, innerHeight=645, dpr=3.5, touch=true. 通过 adb forward tcp:9444 localabstract:chrome_devtools_remote + CDP 驱动真实触摸 (Input.dispatchTouchEvent) 与输入 (Input.insertText, adb keyevent 66).
- 地址与隔离: 临时 server.js 监听 0.0.0.0 的随机端口, 地址 http://192.168.0.150:10529/ (主机局域网 IP, 非模拟器 127.0.0.1); 临时数据/缓存/日志目录与临时测试账号; 账号口令经环境变量 LS_USER/LS_PASS 注入 (取自全局基线登记, 未写入仓库/脚本/文档/截图/日志), 临时目录结束即删除, 真实 config/ 未触碰.
- 两道登录墙: 未登录经局域网 IP GET /settings -> 401, GET /app.css -> 401; 模拟器内 nc 访问同地址 -> 401; 触摸输入内容登录表单 (#u/#p) 并提交 -> 进入主页; /settings 初始只读 (me.user 为测试账号, viaLocal=false, admin=false, SP.auth 不存在, 登录胶囊显示 "未登录"); 触摸打开胶囊, 输入账号密码提交 SCRAM 管理员登录 -> SP.auth 建立, me.admin=true, 胶囊显示账号名, /api/config?full=1 -> 200.
- 结果: 45 通过 / 0 失败. 覆盖: 全新默认值; 5+5 布局 (5 列, 两行 [0..4]/[5..9], 26px, 高约 61px); 透明点击区 38px; 无横向溢出; 五档文案含 "描边+阴影" 不裁切不换行; 底部浮层 fixed 宽 333px, 距底 14px, 16px 圆角, 在视口内无溢出; 色域板高 140px, 色相触摸高 26px; 真实触摸拖动色域板实时更新预览/HEX 并在抬手后保存/记录最近使用 (最终 #f07575); 真实触摸拖动色相滑杆实时更新并在抬手后保存; 触摸 HEX 输入框弹出输入法, 输入合法值实时更新, Enter 提交 (失焦/大写显示/小写存储/最近使用置顶), 非法值 .bad 不改色, 失焦回退, 合法值失焦提交; 最近使用行显示 4 个 24px 色点在浮层内, 点击置顶且浮层保持; 关闭按钮关闭并归还焦点; 触摸选择 描边+阴影 精确 combo 阴影并保存; 触摸选择预设橙; 恢复默认确认文案与四项回默认, 置灰恢复, 最近使用保留; 全程零 page exception 与 JS console error (仅记录 401 登录墙与 403 只读响应的网络日志).
- 截图: 运行中采集了 mobile-01..11 的 CDP 与 adb 截图; 因页面右上角登录胶囊显示已登录账号名, 按 "账号与口令不得出现在截图" 的纪律, 验收后已删除这些截图, 仅保留脱敏文本结果 (test-manual/cue-verify/mobile-results.txt 与 mobile-console.log, 其中账号名已替换为占位符). 关键画面 (底部面板, 色域板手柄, 色相, HEX, 最近使用行) 已人工目视确认.
- 结束: 已移除 adb forward 9444, 执行 `adb -s emulator-5554 emu kill` 关闭模拟器; 临时目录已清理; 真实 8787 服务保持运行未动.

## 9. 未验证与残余风险

1. 移动端只在模拟器内 Chrome for Android 156 上实测; Via (mark.via) 未单独复测; 其他浏览器内核, iOS, 真机硬件输入法差异未验证. [推断] 风险低: 实现使用标准 Pointer Events, CSS 自定义属性与原生 input[type=range].
2. 未运行 `node tools/dev/gate.mjs --full` (可选, 发版流程用; 本次已运行 brief 要求的全部套件).
3. D1 (损坏存档 color=constructor/__proto__ 抛错) 未修复, 作为非阻断缺陷记录; 若项目把 "任意损坏存档不抛错" 作为硬门槛, 需先修 D1.
4. 桌面探针在 561px 打开浮层时观察到行内 scrollWidth 大于 clientWidth (浮层超出字色行盒 10px, 但仍在视口内, 文档无横向滚动); 无可见影响.
5. 验收期间未改真实 config/logs; 隔离测试产生的临时目录已清理.

## 10. 最终结论

[PASS] 接受.

- 15 条验收标准全部通过独立核对 (见第 3 节), 计划第 5 节与第 10 节的关键设计点符合 (见第 4 节).
- 所有 brief 要求的自动检查通过, 隔离 UI 子集 7/7, 新增 cuecheck 150/0, 真实移动端 (模拟器 + Chrome + 局域网 IP + 两道登录墙 + 真实触摸) 45/0.
- 附非阻断缺陷 D1 (仅手工构造的损坏存档 color=constructor/__proto__ 触发设置页 TypeError, 建议按 hasOwnProperty 修复) 与附注 N1-N6; 均不阻断本次验收.

## 11. 收口补记 (2026-12-22 14:00 +08:00, lead)

- 本文件为独立验收者 cue-verify 对初始实施的原始结论, 正文保持原样. 修订 1 (D1/N1/N4 修复, cuecheck 150 -> 162 条) 的复核见同目录 `verdict-r2.md`: `[PASS]`; 原验收者收到复核请求后因模型配额中断, 由 lead 在最终工作区复用验收者探针 `probe.mjs` (140/0) 与 `mobile-probe.mjs` (45/0) 复测并补记, 角色限制已在 verdict-r2.md 说明.
- 提交: 本地提交 `569042a3926832c0ebaa9431a75471953987e0eb`, 分支 `main` 领先 `origin/main` 1 个提交, 未推送.
- 收口复测 (提交后工作区干净): `git diff --check` exit 0; `runall --only=doc` 6/6; `fwlint` 740 文件零全角; `bomlint` 723 文件无 BOM; `cuecheck` 162/0; `sputilcheck` 104/0; `syncaliascheck` 11/0; `syncgatecheck` 9/0; `syncwiringcheck` 24/0; `dpcheck` 110/0; `runall --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck` 7/7 (5m30s). [实测]
- 残余: N2/N3/N5/N6 维持可接受判断; Via/其他内核/真机输入法未单独验证; `gate.mjs --full` 未运行 (仅发版流程). 触发条件登记在 `report.md` 第 8 节与 `docs/current/CONFLICTS.md` 的 T-20261222-02 记录.
- 最终结论: `[PASS]` 保持有效; 任务已收口.
