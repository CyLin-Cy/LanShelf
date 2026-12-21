<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
<!-- 归档说明: 原文来自桌面 12.21 目录; 2026-12-22 归档; 正文已是 ASCII 标点与 LF 换行, 内容未改. 方案已实施, 实施记录见 docs/work/T-20261221-01/report.md. -->
# LanShelf 运行日志与管理审计文本区增量追加方案 (方案 B)

日期: 2026-12-21
状态: 已实施 (2026-12-22); 实施记录, 测试与门禁结果见 E:\LanShelf\docs\work\T-20261221-01\report.md
适用项目: E:\LanShelf
证据口径: [读码] 基于当前 public/index.html, public/app.css, server.js, src/routes/log.js, src/routes/admin-sessions.js, src/session-store.js 与相关测试源码

## 1. 目标

解决运行日志与管理审计文本区在持续刷新时无法稳定选中和复制文本的问题, 并把流式文本更新从整段重写改为增量追加.

目标行为:

- 用户用鼠标或键盘在文本区内选中一行或多行后, 新日志到达不应使选区消失.
- 流式追加不替换整个 pre 的文本节点, 不重建文本区 DOM.
- 自动跟随只在用户位于底部且当前没有文本选区时执行.
- 缓冲区裁剪不破坏用户正在查看或复制的选区.
- 管理审计不再因为会话列表或管理配置的周期刷新而整块重建 #spAuditText.
- 保留现有复制全部, 下载, 重新载入, 全屏, 清空, 跟随, 自绘滚动条和权限控制行为.

非目标:

- 不改变服务端 /api/log 与 /api/admin/audit 的增量协议和字段.
- 不改变日志文件轮转策略, 不改变服务端脱敏规则.
- 不新增后端存储, 不引入第三方虚拟列表库.
- 不改变全屏切换, 切来源, 手动重新载入等显式操作对文本区的重置语义.
- 不改变文本区外观尺寸和自绘滚动条交互.

## 2. 当前行为与问题根因

### 2.1 流式文本更新

public/index.html 的 spStreamPull 在收到 d.text 后执行:

1. st.text += d.text
2. st.text 超过 900000 字符时裁剪为末尾 600000 字符
3. pre.textContent = st.text
4. 若跟随开启且追加前位于底部, 执行 pre.scrollTop = pre.scrollHeight
5. 调用 spBarSync(pre)

问题:

- pre.textContent 赋值会删除旧文本节点并创建新文本节点, 浏览器选区的 Range 锚点随之失效.
- 日志有新内容时, 服务端日志队列刷盘会广播 log 域, 前端立即增量拉取; 刷新不只依赖 15 秒兜底定时器, 因此选中期间很容易被下一次追加打断.
- 每次追加都重写整个缓冲, 文本越长, 排版和绘制成本越高.

### 2.2 管理审计的额外重建路径

管理审计除了共用 spStreamPull, 还有独立的整块重建路径:

- sess 域约每 10 秒拉取一次 /api/admin/sessions.
- server.js 的 adminSessionFrom 在每次管理请求时更新会话的 last 时间.
- listAdminSessions 返回的会话记录包含 last, sess 域签名通常每轮变化.
- 签名变化触发 spRenderAdmin, spRenderAdmin 执行 box.innerHTML = ..., 整个 #spAdminBody 连同 #spAuditText 被替换.
- spRenderAudit(snap) 会恢复文本和滚动位置, 但新的 pre 没有原选区.

因此只改 spStreamPull 的追加方式还不够. 管理审计必须同时去掉周期性的整块重建.

### 2.3 现有保护不足

spSyncRenderHeld 目前只检查 data-sync-dirty 和聚焦中的 INPUT, TEXTAREA, 不把 pre 内的文本选区视为需要保护的状态. 这不能阻止 spRenderAdmin 的整块替换.

## 3. 方案 B 总体设计

方案 B 由三部分组成:

1. 流式文本区改为追加式 DOM 更新: 新内容通过追加文本节点进入 pre, 不再每轮执行 pre.textContent = st.text.
2. 建立选区保护和有界裁剪: 选区存在时不裁剪其锚点所在内容; 必要时延迟裁剪或暂停拉取, 防止缓冲无界增长.
3. 管理页改为面板局部更新: 周期刷新只更新 chan, sess, perms 等变化面板, 保持 #spAuditBox 与 #spAuditText 节点稳定.

运行日志与管理审计共用流式追加核心; 管理审计额外应用面板局部更新.

## 4. 数据模型与 DOM 模型

### 4.1 缓冲状态

SP.log 与 SP.audit 继续保留现有字段:

- off: 服务端字节偏移
- text: 前端完整文本缓冲, 仍是复制全部与下载的唯一来源
- busy: 单轮拉取互斥
- follow: 跟随开关
- el: 文本区元素 id
- missing, fail: 空态与错误文案
- big, preScroll: 全屏状态与页面滚动恢复

新增运行时字段建议:

- domReady: 当前 pre 是否已进入可追加文本态
- domKey: 当前 DOM 归属标识, 用于判断 pre 是否被重画替换
- chunks: 可选, 记录已追加文本块长度, 用于裁剪定位; 也可以遍历 pre 的文本节点得到
- holdTrim: 是否因选区保护而推迟裁剪
- holdPaused: 是否因缓冲达到选区保护硬上限而暂停拉取
- selecting: 是否正处于鼠标按下拖选过程

具体字段命名在实现时统一, 原则是每份缓冲状态各自独立, 不共享全局选区标志.

### 4.2 DOM 结构

文本区继续使用现有结构:

- .sp-prebox 外壳
- pre.sp-log#spLogText 或 #spAuditText
- .sp-sb 自绘滚动条

pre 内部采用多个文本节点追加:

- 首次获得真实内容或整体重建时, 写入一个文本节点, 内容为当前缓冲.
- 后续增量使用 document.createTextNode(d.text) 并 appendChild 到 pre 末尾, 或使用最后一个文本节点的 appendData.
- 推荐每个增量块一个文本节点. 优点是裁剪时可以整块删除旧节点, 不会移动仍被选区引用的文本节点偏移.
- pre 内不插入额外可见元素; 现有测试通过 pre.textContent 读取全文的语义保持不变.

## 5. 流式更新路径

### 5.1 正常增量

在 spStreamPull 成功收到响应且 guard 校验通过后:

1. 记录追加前 pre 是否位于底部: atEndBefore = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4.
2. 检查是否需要整体重建:
   - reset 为真
   - d.rotated 为真
   - d.missing 为真
   - pre 不存在或 domReady 为假
   - domKey 与当前缓冲不匹配
   - pre 当前显示占位文案或错误文案
   - 缓冲被裁剪
3. 不需要整体重建时:
   - 将 d.text 追加到 st.text
   - 将 d.text 作为新文本节点追加到 pre
   - 更新 st.off 和 domReady
   - 若 follow 为真, atEndBefore 为真且当前没有选区或拖选动作, 执行滚动到底
   - 调用 spBarSync(pre)
4. 需要整体重建时, 调用统一的全量填充函数, 更新 domReady 和 domKey.

### 5.2 占位文案处理

当前占位文案包括:

- (读取中)
- (暂无日志文件)
- (暂无审计记录)
- (空的)
- 读不到日志: ...
- 读不到审计: ...

首次真实数据到达时, 如果 pre 内是占位文案, 必须先把占位替换成真实文本, 再进入追加态. 不能直接在占位文本后追加.

错误和缺失文案仍由统一的 spStreamSetNotice 类函数写入; 写入后 domReady 置为假, 下次真实数据到达时整体重建.

### 5.3 轮转与重置

- 服务端返回 d.rotated 为真时, 当前缓冲与 DOM 都不再代表文件内容, 必须清空后重建.
- 若此时存在选区, 建议延迟重建: 先把新文本保存为 pendingText, 保持旧 DOM 和选区不变; 选区清除后再整体替换. 这样用户复制旧行不会因轮转瞬间丢失.
- 如果轮转后用户清除选区, 立即用 pendingText 重建并恢复跟随或滚动位置.
- reset 为真来自显式重新载入, 切来源等操作, 可以按现有语义清空缓冲并重建, 不要求保留选区.
- 全屏切换等显式操作仍由 spKillSelection 清理选区并重建文本区, 保持现有测试契约.

## 6. 选区保护

### 6.1 选区判定

新增公共辅助函数, 例如 spPreSelection(pre):

- 读取 window.getSelection().
- 没有 rangeCount 或选区折叠时返回 null.
- 检查 anchorNode, focusNode 或 range 的公共祖先是否位于 pre 内.
- 只有非折叠且与 pre 相交的选区才算文本区选区.

同时给 pre 绑定 mousedown/pointerdown 与 mouseup/pointerup/cancel 监听:

- 按下时设置 selecting 标记.
- 释放时清除 selecting 标记.
- 拖选过程中即使当前选区还是折叠状态, 也视为有交互选区, 不执行裁剪和自动滚动.

### 6.2 追加与选区

正常追加只发生在 pre 末尾, 不改变已有文本节点的内容和偏移. 因此:

- 选区存在时仍可追加新日志.
- 不执行 pre.textContent 整体赋值.
- 不删除或移动选区锚点所在的文本节点.
- 不自动滚动到底部, 防止用户正在看的内容被滚出视口.

### 6.3 裁剪与选区

现有裁剪规则保持不变:

- 阈值: 900000 字符
- 裁剪后保留: 末尾 600000 字符

裁剪改为 DOM 前缀删除:

1. 计算需要删除的字符数 drop = st.text.length - 600000.
2. 遍历 pre 开头的文本节点, 确定将被删除的节点和字符范围.
3. 如果当前存在选区或 selecting 标记, 且选区与待删除范围相交, 推迟裁剪, 设置 holdTrim.
4. 如果没有冲突, 删除完整旧文本节点; 必要时对第一个剩余文本节点执行 deleteData(0, remaining).
5. 同步更新 st.text.
6. 记录裁剪前后的 scrollHeight 和 scrollTop, 按高度差补偿 scrollTop; 若 follow 为真且原本在底部, 裁剪后保持底部.
7. 调用 spBarSync.

### 6.4 选区存在时的缓冲上限

选区存在时持续追加可能让缓冲超过 900000 字符. 设计策略:

- 选区存在时允许缓冲超过软阈值, 但不执行裁剪.
- 设置硬上限, 例如 SP_STREAM_SEL_HOLD_MAX = 2000000 字符.
- 超过硬上限且选区仍未清除时, 暂停新的流式拉取, 保留当前 DOM 和选区; 不继续无界增长.
- 监听 selectionchange, 选区清除后:
  - 解除 holdTrim.
  - 若曾因硬上限暂停, 恢复对应 spec 的拉取.
  - 执行一次延迟裁剪或延迟轮转重建.
  - 根据 follow 和当前滚动位置决定是否回到底部.

实现时注意避免 selectionchange 高频触发重排; 只在选区从有到无时执行恢复逻辑.

## 7. 自动跟随与滚动

保留现有跟随语义:

- follow 开启且追加前位于底部, 新内容到达后滚动到底部.
- follow 开启但用户已向上翻, 不拉回底部.
- follow 关闭时绝不自动滚动.

新增选区约束:

- 当前存在选区或拖选动作时, 即使位于底部也不自动滚动.
- 选区清除后, 不强制跳到底部; 等下一次追加按 atEndBefore 判定, 或用户主动开启跟随时再滚动.

滚动条同步仍由 spBarSync 在每次内容变化后调用; 内容变长时 ResizeObserver 不会触发, 因此不能省略显式调用.

## 8. 管理审计面板局部更新

### 8.1 当前问题

spRenderAdmin 每次执行都会:

- 调用 spAuditSnap 记录审计滚动位置
- 用 box.innerHTML 重建整个 #spAdminBody
- 重新创建 #spAuditBox 和 #spAuditText
- 调用 spRenderAudit(snap)

sess 轮询导致 last 变化, 进而周期性触发该路径. 即使 spStreamPull 已改为追加, 选区仍会在每次 spRenderAdmin 时丢失.

### 8.2 改造原则

- #spAuditBox 与 #spAuditText 只在首次创建管理页面, 权限状态切换, 显式全屏切换或显式审计重载时重建.
- 普通的管理配置刷新和会话列表刷新只更新对应面板, 不触碰审计面板节点.

### 8.3 建议实现

将 spRenderAdmin 拆成两层:

1. spAdminShellBuild: 首次或整体失效时构建四个折叠面板:
   - chan 远程管理
   - sess 当前会话
   - perms 远程管理员权限
   - audit 管理审计占位容器
2. spAdminPanelsUpdate: 已存在完整壳时, 只重建或更新 chan, sess, perms 面板内容, 保留 audit 面板和 #spAuditBox 原节点.

局部更新方式:

- 优先按 [data-acc="chan"], [data-acc="sess"], [data-acc="perms"] 找到面板容器, 只替换其内部内容.
- 如果现有 spAcc 结构不方便局部替换, 可保留外层 .acc 节点, 更新其 .bd 内容并调用现有折叠状态同步函数.
- 不重新调用 spRenderAudit 除非审计容器不存在或权限状态从只读切回可读.
- spAccSyncReset 仍负责折叠按钮文案和开合状态同步, 不触碰审计 pre.

权限或身份变化时:

- SP.admin 变为 false 或出现 adm.error 时, 允许整块替换为只读或错误提示, 并停止审计流.
- 重新登录管理员后, 首次重建完整管理页, 再恢复局部更新.

### 8.4 防御性挂起

在 spSyncRenderHeld 或管理页渲染入口增加保护:

- 如果待执行的渲染将重建 #spAuditText, 且 #spAuditText 内存在非折叠选区, 则暂缓该次整块重建.
- 选区清除后补画.
- 该保护作为面板局部更新之外的兜底, 不替代局部更新.

### 8.5 审计流自身

管理审计的增量追加同样走第 5 节的统一路径; 健康告警条继续只更新 #spAuditHealth, 不重建文本区. 现有 Q-08 的写入失败告警行为保持不变.

## 9. 统一 DOM 写入入口

为避免多处直接写 pre.textContent 导致状态不同步, 建议集中封装:

- spStreamFullRender(pre, st, text): 全量填充, 设置 domReady 和 domKey, 更新占位或空态.
- spStreamAppend(pre, st, text): 追加文本节点, 更新 domReady.
- spStreamTrim(pre, st, drop): 前缀删除并同步缓冲.
- spStreamSetNotice(pre, st, msg): 设置错误或空态文案, 清除 domReady.
- spStreamSelectionIn(pre): 返回当前 pre 内的非折叠选区或 null.
- spStreamHasInteraction(pre): 返回选区存在或正在拖选的布尔值.

spRenderLog, spRenderAudit, spStreamPull 和全屏/重载入口都通过上述函数写 DOM, 不再各自直接赋值 textContent.

## 10. 与现有功能的交互

### 10.1 复制全部与下载

继续使用 st.text 作为完整文本来源, 不依赖当前选区. 追加和裁剪后 st.text 必须与 pre.textContent 完全一致.

### 10.2 全屏切换

- 进入或退出全屏仍调用 spKillSelection 并重建文本区.
- 这是用户显式操作, 允许清除选区; 现有 sbdeskfull 测试契约保持.
- 全屏重建时使用当前 st.text 回填, 回填后 domReady 置真, 后续增量继续追加.

### 10.3 切来源与重新载入

- 运行日志切 out/err 仍重置 off 并重建.
- 重新载入仍通过 spSyncRestart 设置 resetNext, spStreamPull 收到 reset 后清空缓冲并重建.
- 管理审计清空操作仍按现有流程重建并更新健康状态.

### 10.4 权限失效与退出

- 401/403 仍停止对应流, 清空 off 和 text, 写入错误文案并设置 domReady 为假.
- 重新登录后按现有路径重建文本区.

### 10.5 自绘滚动条

- 追加后仍调用 spBarSync(pre).
- 前缀裁剪后重新计算拇指高度和位置.
- 移动端自绘条结构和事件不变.

## 11. 参数与常量

建议集中定义:

| 常量 | 建议值 | 说明 |
| --- | --- | --- |
| SP_STREAM_TRIM_AT | 900000 | 现有软阈值, 触发裁剪 |
| SP_STREAM_KEEP | 600000 | 现有裁剪后保留字符数 |
| SP_STREAM_SEL_HOLD_MAX | 2000000 | 选区存在时的硬上限, 超过后暂停拉取 |
| SP_STREAM_AT_END_PX | 4 | 现有底部判定容差 |
| SP_STREAM_CHUNK_NODES | 不单独限制 | 每个增量块一个文本节点, 由裁剪清理 |

硬上限和暂停策略需在实现前确认, 如果认为 2000000 过大或过小, 可调整为约 2 倍软阈值.

## 12. 预计修改文件

产品代码:

- public/index.html
  - spStreamPull 增量追加与选区保护
  - spRenderLog / spRenderAudit 回填状态
  - spRenderAdmin 面板局部更新
  - 新增流式 DOM 辅助函数和 selectionchange 监听
- public/app.css
  - 原则上不需要视觉改动; 仅在需要时补充选区相关样式, 不改尺寸和布局
- server.js 与 src/routes/*
  - 不需要改动, 增量协议和字段保持

测试:

- test/sbrepaint.mjs
  - 当前断言 spRenderAdmin 后 pre 节点发生变化, 需改为验证节点保持不变且选区保留
- test/sbdeskfull.mjs
  - 保持全屏进入/退出清选区断言, 增加流式追加不清选区断言
- test/logboundcheck.mjs
  - 增加裁剪后选区保护和 DOM 与缓冲一致性断言
- test/logpoll.mjs / test/logstreamcheck.mjs / test/sbrealtime.mjs
  - 核对增量文本长度, 轮转和选区场景
- test/admui.mjs / test/setcheck.mjs / test/q08auditui.mjs
  - 核对 spRenderAdmin 局部更新后各面板内容, 健康告警和全屏行为
- 新增 test/logselectcheck.mjs 或类似套件
  - 专门覆盖选区保留与增量追加

文档:

- README.md 或 docs/current/ARCHITECTURE.md 如涉及流式文本区行为, 在实现完成后同步
- docs/current/CONFLICTS.md 如记录新发现的问题, 按现有格式更新

## 13. 测试计划

### 13.1 运行日志增量追加

- 打开运行日志分区, 确认 pre 存在且管理员态.
- 记录 pre 节点引用和第一个文本节点引用.
- 在文本区选中一行, 等待服务端写入多批新日志并触发至少两次增量拉取.
- 断言:
  - pre 节点引用未变.
  - 选区 rangeCount 大于 0, 选区文本仍等于原选中行.
  - pre.textContent 已包含新追加内容.
  - st.text.length 等于 pre.textContent.length.
  - 自动滚动未发生.
  - 没有页面异常.

### 13.2 真实复制

- 用真实鼠标拖选或键盘 Shift 选择一行.
- 触发新日志追加.
- 执行浏览器复制, 断言剪贴板或复制事件内容等于原选中行.
- 验证选区复制后仍可继续选中其他行.

### 13.3 裁剪

- 构造超过 900000 字符的缓冲.
- 选区位于末尾保留区域: 触发裁剪后选区仍有效.
- 选区位于将被删除的前缀: 触发裁剪时不删除, holdTrim 置位.
- 清除选区后延迟裁剪执行, 缓冲与 DOM 仍一致.
- 选区持续存在并超过硬上限时, 流拉取暂停; 清除选区后恢复.

### 13.4 轮转

- 模拟 off > size, 服务端返回 rotated 和尾部文本.
- 无选区时立即重建, 不重复堆叠.
- 有选区时延迟重建, 选区清除后应用新文本.

### 13.5 管理审计

- 进入管理审计分区, 选中一条审计记录.
- 等待 sess 域周期刷新或主动调用 spRenderAdmin.
- 断言 #spAuditText 节点引用未变, 选区仍有效.
- 修改远程管理配置或会话列表后, 相关面板更新, 审计文本区不重建.
- 健康告警变化只更新 #spAuditHealth.
- 进入/退出全屏仍清空选区并重建, 现有 sbdeskfull 断言通过.

### 13.6 回归命令

实现完成后按仓库约定执行:

- node test/logboundcheck.mjs
- node test/setcheck.mjs
- node test/admui.mjs
- node test/q08auditui.mjs
- node test/sbrepaint.mjs
- node test/sbdeskfull.mjs
- node test/sbfollowatend.mjs 或对应自动化变体
- node test/q10ui.mjs
- node tools/dev/gate.mjs --full

具体命令以 package.json 和 test/README.md 为准; 不修改用户现有运行中的服务进程, 测试使用隔离端口和临时目录.

## 14. 实施阶段

### 阶段 1: 流式追加核心

- 新增统一 DOM 写入辅助函数.
- spStreamPull 正常增量改为追加文本节点.
- 首次真实内容, 占位文案, 错误文案, reset, rotated 走全量重建.
- 保持 st.text 与 pre.textContent 一致.
- 通过 logboundcheck, logpoll, sbrealtime 等现有测试.

### 阶段 2: 选区保护与裁剪

- 新增选区检测和拖选状态监听.
- 选区存在时跳过裁剪和自动滚动.
- 实现 holdTrim, 硬上限暂停和选区清除后的恢复.
- 实现轮转延迟重建.
- 新增 logselectcheck 套件并验证真实复制.

### 阶段 3: 管理审计局部更新

- 拆分 spRenderAdmin 为完整壳构建和面板局部更新.
- 周期刷新和配置保存不再替换 #spAuditText.
- 更新 sbrepaint 契约测试和 admui/setcheck 相关断言.
- 验证选区在会话轮询下保持.

### 阶段 4: 全量回归与文档

- 运行专项测试和 gate --full.
- 更新架构与冲突台账.
- 保留回滚记录和测试证据日志.

## 15. 风险与应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| DOM 文本节点与 st.text 不一致 | 复制全部, 下载或测试读到不同内容 | 所有写入走统一入口; 每次追加和裁剪后校验长度与内容 |
| 选区存在时缓冲无界增长 | 内存上升, 页面变慢 | 选区时跳过裁剪并设置硬上限; 超过上限暂停拉取, 选区清除后恢复 |
| 裁剪后滚动位置跳动 | 用户正在看的行移动 | 记录裁剪前后 scrollHeight 和 scrollTop, 按高度差补偿; 底部跟随单独处理 |
| 管理页局部更新遗漏面板 | 配置保存后界面不刷新 | 每个面板提供独立更新函数; 回归覆盖 chan/sess/perms 内容 |
| 现有测试钉住旧 DOM 替换行为 | sbrepaint 等测试失败 | 明确契约变更, 更新测试为节点保持和选区保留断言 |
| 全屏或切来源后选区状态残留 | 选区锚点落在旧节点 | 显式重建路径继续调用 spKillSelection 并重置 domReady |
| selectionchange 触发频繁 | 额外重排或重复拉取 | 只在选区有到无的边沿执行恢复; 合并短时间内的回调 |

## 16. 回滚方案

- 本次改动集中在 public/index.html 的流式文本区和 spRenderAdmin, 服务端协议不变.
- 实现前保留当前工作区备份或通过 Git 记录变更点.
- 若增量追加路径出现严重问题, 可通过统一辅助函数临时切回全量 textContent 填充路径, 但会重新失去选区保护, 仅作为紧急回滚.
- 回滚后重新运行 logboundcheck, setcheck, admui, q08auditui 和 gate --full.

## 17. 验收标准

- [ ] 运行日志持续追加时, 选中一行后等待多轮刷新, 选区文本不变且可复制.
- [ ] 管理审计在 sess 域周期刷新和配置保存后, #spAuditText 节点不替换, 选区保持.
- [ ] 追加路径不再执行 pre.textContent = st.text, 仅在首次, 占位, 错误, reset, rotated 或显式重建时全量填充.
- [ ] 裁剪后 st.text 与 pre.textContent 完全一致, 滚动位置合理.
- [ ] 跟随开启且位于底部时仍自动滚动; 有选区时不自动滚动.
- [ ] 全屏切换, 切来源, 重新载入, 清空, 权限失效和退出行为保持.
- [ ] 现有专项测试和 gate --full 全部通过.
- [ ] 文档和测试记录同步到项目任务包.

## 18. 待确认项

1. 选区存在时的缓冲硬上限采用 2000000 字符是否合适.
2. 轮转时存在选区是否采用延迟重建; 若希望立即显示新内容, 可改为立即重建并允许选区丢失, 但会降低复制稳定性.
3. 管理审计局部更新是否保持所有折叠面板的现有开合持久化键不变; 默认保持.
4. 是否把选区保护扩展到其他流式文本区域; 当前范围只包含运行日志和管理审计.

## 19. 当前状态说明

本文件只记录方案 B 的实施计划, 本次未修改 E:\LanShelf 下的任何源码, 测试或文档. 后续开始实施时, 先按项目任务包流程创建任务记录, 再按阶段 1 到阶段 4 推进.
