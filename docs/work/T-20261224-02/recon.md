# T-20261224-02 只读预研记录

来源: cards-recon 只读预研, lead 整理; 行号为预研时读数, 实施前以当前磁盘代码为准.

## 关键接线点

- 导航: `#spNav` 的 "常用" 分组当前只有 `cue`; 在 `cue` 后, "管理" 分组前插入 `button[data-sec="homegrid"]`, 文案 `主页卡片`, 副标题 `预览 / 角标 / 更多操作按钮`.
- 分区: 放在 `#spCue` 后, `#spFolders` 前, 必须在 `#setPage` 与 `SP:SETDOM` 标记之间, 否则 `/settings` 组装拿不到.
- 静态骨架建议 ID 前缀 `spHgc*`, 不要用样板 `spPrev` / `resetBtn`: `spPrev` 已是字幕预览 video. 建议 `#spHgcPrev`, `#spHgcSizes`, `#spHgcGrid`, `#spHgcCtlTitle`, `#spHgcControls`, `#spHgcReset`.
- `spSyncSecTitles()` 会从导航同步 h2 与 `.sp-sechd-ic`; 保留空的 `.sp-sechd-meta` / `.sp-sechd-act`.
- `SP_SECS`: 在 `cue` 后加 `homegrid`; `SP_EL`: `homegrid: 'spHomeGrid'`; `spSecReadonly`: `cue` 或 `homegrid` 直接 false; `spLoadSec`: 在 `if (!SP.cfg) await spLoadConfig()` 之前加 `if (sec === 'homegrid') { ...; return; }`, 保证零服务端请求.
- 不新增 SyncBus spec, 不新增 `SP_DOMAINS`, 不新增 `/api/`, 不改 server.js.
- `spEnter()` 在 `spShowSec(SP.sec)` 之前重置初始预览档位; `bootSettings` 在 `spApplySec(SP.sec)` 之前也要已初始化.
- 独立 `/settings` 不执行 `bootHome`, `state.gridSize` 恒为 `s`; 初始预览按宿主: home 取 `state.gridSize`, settings 取 `localStorage['fb-grid-size']` 合法值, 缺省 `s`.
- 偏好同步加载; `applyViewMode()` 末尾调用 `applyHomeGridCardPrefs()`; `bootHome` 恢复 gridSize 后, 首次 `load(start)` 前已挂 `body.hgc-off-*`; `setViewMode` 改 gridSize 后调用 `applyViewMode` 自动重挂.

## 真实卡片与菜单

- `cardHtml` 当前 `tagHtml = (tag && !(e.rel && jobsByRel.has(e.rel))) ? ... : ''`; 改为只判断 `tag`, 让 `.tag` 节点始终按类型存在; `.jbadge` 在模板中已位于 `.tag` 前.
- `patchJobBadges()` 网格分支当前有两处 `tag.style.display = 'none'` / `''`; 必须删除, 否则 inline 样式压过关闭类. 列表分支不动.
- CSS 优先级: `body:not(.hgc-off-prog) #vgrid .card .thumb > .jbadge ~ .tag { display:none; }`; `body.hgc-off-prog` 隐藏 `.jbadge` 后, `.tag` 按 `hgc-off-tag` 自身显示.
- `wireCardMenu(el)` 右键与长按两处当前 `openEntryMenu(mb || el, i)`; 事件触发时实时算 `const anchor = (mb && mb.getClientRects().length) ? mb : el;`. 不要只在 wiring 时算一次.
- 保留右键原图 `/file` 放行规则; 不改 `openEntryMenu` 内容/动作/权限; 不改列表行 `.list-more`.
- 卡片 `el` 已有 `tabIndex = 0`, 隐藏按钮 `display:none` 自动移出 Tab 顺序.

## 恢复默认与焦点

- 复用 `spPermAsk('恢复默认', '把主页卡片恢复成默认值?', '五项设置在三档下全部回到开启. 这些值只存在这台电脑的浏览器里, 随时可以再调.', '恢复', 1)`.
- 壳已提供 lv1 橙色提醒, 胶囊 `提醒`, 默认焦点取消, Esc 取消, 遮罩不关; `spDialogClose` 先把焦点还给触发元素再 resolve.
- 确认后按钮 `disabled = true` 会让焦点掉到 body; 必须在重置后检查若 `resetBtn.disabled`, focus 当前 `[aria-pressed="true"]` 的预览档位按钮 (批量模式即 `data-size="all"`).
- 恢复默认按钮保持静态 DOM, 只改 disabled; 控件建议原地同步 aria-pressed/文本/禁用态, 避免重画丢焦点.
- 取消分支不重置, 壳已还焦点, 不要覆盖.

## CSS 约束

- `public/app.css` 为 LF; `public/index.html` 为 CRLF; 不要整文件换行.
- 不改基础 `.sp-prev`, `.sp-prev video`, `.sp-scenes` 规则: 字幕样式在用且 `setcheck` 有字面量钉子. 新预览样式全部限定 `#spHomeGrid`.
- 主页浮层打开设置时 body 仍带 `grid-s/m/l`; 独立 `/settings` 不带. 预览必须用 `#spHomeGrid` 作用域显式覆盖 `.card`, `.thumb`, `.meta`, `.name`, `.sub`, `.card-more` 的两宿主差异.
- `.sp-seg.onoff` 全局 79px; 选中蓝底规则当前只限定旧分区, 必须新增 `#spHomeGrid .sp-seg.onoff button[aria-pressed="true"]`.
- 新 CSS 不引用未定义变量; 不新造变量, 复用现有 token.
- 预览桌面宽 l/m/s = 164/138/114, gap 10/9/10, 批量 gap 14; <=560 宽 104/94/82, gap 7/7/6, 批量 gap 8. `.sp-prev` 桌面 padding 46px 16px 20px; <=560 42px 8px 16px. 批量槽 `align-items:flex-end`.
- 预览桌面 `.card-more` 20x20 right3 bottom5; <=720 按样板缩放 18x17 r5, top5 right5 bottom auto, 深蓝 56% + blur8px saturate1.15, 浅色三点 + 内描边/外投影; `.meta` static 且 name/sub padding-right 0. 必须两宿主一致.
- 预览用真实 `.list-more.card-more` 文本 `⋮` (项目真实卡片是文本, 不是样板卡片 SVG); 预览容器 pointer-events none, 卡片不响应打开/右键.
- `⋮` 副称内联 SVG 三圆点用 `viewBox="0 0 4 16"`, cx=2, cy=3/8/13, r=1.15, 放 17px 浅描边小底框, 两侧文字与底框垂直居中.
- `[hidden]{display:none!important}` 可用于档位计数; 数字标记设 `display:inline-flex` 仍会被 hidden 隐藏.

## 测试与生成文件

- `test/setcheck.mjs`: 当前断言 `#spNav button[data-sec]` 数量 10, 文件头/注释 "十分区", 分区循环数组 10 项; 改为 11 并加 `homegrid`.
- `test/e2e.mjs`: 分区循环不能直接走通用 `sp + cap` 映射; homegrid 需专用断言或显式映射, 因实际 ID 为 `spHomeGrid` 且无 `spHomegridBody`.
- `test/selftest.js`: 旧断言要求任务卡片不含 `class="tag"`; 新实现需改为任务卡片同时含 `.jbadge` 与 `.tag`, 并另测 CSS 优先级/关闭类.
- `test/partlint.mjs`: 新增顶层 `function` 必须同步 `public/parts.json`; 用 `node tools/dev/parts.mjs` 重新生成. `iconHtml` 是 const 箭头, 不受影响.
- `test/runall.mjs` / `test/README.md`: 更新分区数量 note; 登记 `homecardprefs`, 建议加入 `ui`, `settings`, `phone` 相关分组.
- `test/syncaliascheck.mjs`: 当前已是 SyncBus 行为测试, 无 CRLF 行数断言; 但仍用字节统计核对 index.html CRLF 与裸 LF 0.
- `test/cssvar.mjs`: 不引用未定义变量; 不改主题 token.
- `test/cuecheck.mjs`: 不改基础 `.sp-prev` / `.sp-scenes`.
- `test/q07behavior.mjs`: `#srAnnounce` 必须唯一且在 `SP:SETDOM`; 不新增第二个.
- 不改 `spDialog` 壳文案/结构, 不新增 `<script>`/`<style>` 块 (server 组装页只取首尾脚本).

## 推荐顺序

1. 偏好状态/归一化/存储/失败提示/主页类应用/storage.
2. 导航与分区静态 HTML, SP 接线, 初始预览档位.
3. 预览渲染, 档位/批量, 5 开关, 计数, 恢复默认, 事件委托/announce.
4. cardHtml/patchJobBadges/wireCardMenu 与真实主页 CSS.
5. 预览 CSS, 窄屏, 两宿主适配.
6. 测试, parts.json, 文档, 截图.
