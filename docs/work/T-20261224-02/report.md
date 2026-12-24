# T-20261224-02 员工报告

任务编号: T-20261224-02

负责人: cards-dev (实施) / lead (接管收尾与验收协调)

基线提交: 8d9c449 (feat(T-20261224-01): 图片占位改用彩色内联 SVG, T-20261224-01 独立验收 [PASS])

当前状态: 独立验收 [PASS] 接受, 随本任务提交

## 1. 交付摘要

按桌面计划 `LanShelf-主页网格卡片显示开关-计划.md` 与样板 `LanShelf-主页卡片-样板.html` 完成主页网格卡片五类元素 x 三档共 15 个本地显示开关:

- 本地偏好 `localStorage['fb-home-grid-cards']`: `{s,m,l} x {tag,prog,res,dur,more}`, 默认全开, 仅明确 `false` 关闭, 未知字段忽略, 不保存 `all`; 不进入服务端配置, `SP_DOMAINS`, SyncBus; 不写 Cookie.
- 高级设置 "常用" 分组在字幕样式后新增 `homegrid` 分区 `#spHomeGrid`: 上方预览框 + 右上角三档/批量设置 + 下方当前档位 5 个纯 `.sp-seg` 开关 (R2 校准为外框 104x32px, 每格约 50.5x30px) + 恢复默认.
- 预览固定代表卡片 Folder / Picture.jpg / video.mp4; Picture.jpg 复用 T-20261224-01 的 `IMG_PLACEHOLDER_SVG`; 批量预览固定左大号 Folder, 中中号 Picture.jpg, 右小号 video.mp4, 每槽读取对应档位状态.
- 初始预览每次打开设置页跟随主页当前档位: 主页文档取 `state.gridSize`, 独立 `/settings` 取 `fb-grid-size`, 缺省小号; 手动切预览只改分区本地状态, 不回写.
- 恢复默认复用 `spPermAsk` lv1 提醒框; 确认才重置 15 项, 保留当前预览档位 (含批量设置模式) 与主页/列表档位/主题等其他偏好; 默认焦点取消, 取消/Esc/遮罩不重置; 确认后焦点回当前预览档位按钮.
- 主页网格 `#vgrid .card` 通过 `body.hgc-off-*` 五类与 `applyViewMode()` 接线; 类型角标节点始终按类型输出, `patchJobBadges` 不写 inline display, 进度开时类型让位, 进度关时类型按自身开关显示.
- 更多操作按钮关闭只隐藏按钮; `wireCardMenu` 右键与长按事件触发时实时判断按钮可见性并回退卡片锚点; 桌面名称/副信息右侧预留归零; 卡片尺寸/列数/行高/窗口化未改.
- 窄屏 `<=720px` 预览更多按钮在缩略图右上角, 18x17 预览缩放玻璃胶囊 (深蓝 56% + blur 8px saturate 1.15 + 浅色三点 + 描边投影), 文字区不留右内边距; `>720px` 回桌面端文字区右下角; 浅色/深色均可用.
- 新增 `test/homecardprefs.mjs` 并登记到 `test/runall.mjs` 与 `test/README.md`; `public/parts.json` 重新生成.
- 未改 `server.js`, `src/`, 配置, 数据, 真实 8787, T-20261224-01 产物, 桌面计划/样板; 未创建 git 提交, 未推送.

## 2. 改动文件清单

| 文件 | 改动 |
| --- | --- |
| `public/index.html` | 导航新增 `homegrid`; 新增 `#spHomeGrid` 静态骨架; `SP_SECS`/`SP_EL`/`spSecReadonly`/`spApplySec`/`spLoadSec`/`spEnter`/`applyViewMode` 接线; `cardHtml`/`patchJobBadges`/`wireCardMenu` 调整; 新增 363 行偏好/预览/控制/恢复默认实现. CRLF 22804 -> 23209 (+405 行), 裸 LF 0, 无 BOM. |
| `public/app.css` | 文件末尾新增 150 行: 主页网格关闭类/进度让位/文字回收; `#spHomeGrid` 预览/代表卡片/5 开关/批量计数/玻璃胶囊/<=560 与 <=720 适配. 仅 LF. |
| `public/parts.json` | 由 `node tools/dev/parts.mjs` 重新生成: home 84->88, set 351->352, both 267->286. |
| `test/homecardprefs.mjs` | 新增真实服务 + headless Chrome 回归, 11 组 237 断言; 截图落 `docs/work/T-20261224-02/shots/`. |
| `test/setcheck.mjs` | 十个分区 -> 十一分区; 新增 `homegrid` 专用断言 (显示/标题/预览三卡/5 开关/无只读标/恢复默认默认置灰) 与末尾分区遍历加入 `homegrid`; 分区数量断言 10->11. |
| `test/e2e.mjs` | 分区遍历加入 `homegrid`, 使用 `spHomeGrid` 专用映射, 其余沿用通用 Body 断言. |
| `test/selftest.js` | 旧断言 "任务卡片不含 .tag" 同步为 "任务卡片同时含 .jbadge 与 .tag (CSS 让位), 任务结束只剩 .tag". |
| `test/runall.mjs` | 登记 `homecardprefs` 到 SUITES 与 ui/phone/settings 分组; 更新 setcheck/e2e 分区数量说明. |
| `test/README.md` | 新增 `homecardprefs.mjs` 说明行; 更新 `e2e.mjs` 为 11 分区. |
| `docs/current/ARCHITECTURE.md` | 第 7 节新增主页卡片显示偏好当前契约条 (1 行); CRLF 222 -> 223, 裸 LF 0. |
| `docs/current/BACKLOG.md` | 第 0 节更新 T-20261224-01 为已验收提交 `8d9c449`, 新增 T-20261224-02 实测记录. |
| `docs/work/T-20261224-02/` | brief/status/recon/report/verdict, 实测日志与 shots. |

只读范围保持未改: `server.js`, `src/`, 其他生产源码, 其他任务包 (含 T-20261224-01), 桌面计划与样板.

## 3. 实现细节与关键符号

### 3.1 偏好状态与存储

- `HGC_STORE_KEY = 'fb-home-grid-cards'`; `HGC_SIZES = ['l','m','s']`; `HGC_ITEMS` 对应 `tag/prog/res/dur/more` 与五项界面名称/分段/副称.
- `homeGridCardDefaults()`: 15 项全 true.
- `normalizeHomeGridCardPrefs(raw)`: 非对象/数组/缺失字段回退默认, 只把明确 `false` 收为关闭, 输出只保留已知档位与字段.
- `loadHomeGridCardPrefs()`: 读取/JSON 解析异常回退默认; 脚本求值时同步加载, 首次绘制前可用.
- `saveHomeGridCardPrefs()`: 写后读回校验; 抛错或静默不存均判失败, 保留内存状态, 每段连续失败只提示一次 `主页卡片设置保存失败, 刷新后可能恢复默认`; 正常变更不提示.
- `homeGridCardPref(size,item)` / `homeGridCardOffCount` / `homeGridCardTotalOff` / `homeGridCardAllDefault`.
- `applyHomeGridCardPrefs()`: 按 `state.gridSize` 在 body 切换五个 `hgc-off-*` 类.
- `window.addEventListener('storage', ...)`: 仅响应本键与 `key === null`; 同步内存, 主页类, 预览/控件/计数, 不写回, 不改变当前预览档位.

### 3.2 分区, 预览与控件

- `SP_SECS`: `['cue','homegrid','folders',...]`; `SP_EL.homegrid = 'spHomeGrid'`; `spSecReadonly` 对 `homegrid` 直接 false; `spLoadSec` 在 `if (!SP.cfg) await spLoadConfig()` 之前渲染并返回, 不请求服务端.
- `homeGridCardInitPreview()`: 主页取 `state.gridSize`, `/settings` 取 `localStorage['fb-grid-size']`, 缺省 `s`.
- `spEnter()`: 每次打开设置页, 在 `spShowSec(SP.sec)` 之前调用 `homeGridCardInitPreview()`; 同文档 401 自愈只走 `spApplySec`, 不重置用户手动预览档位.
- `spApplySec`: 进入 `homegrid` 且尚未渲染时初始化并渲染 (覆盖 `/settings` 首次 boot 停在该分区).
- `renderHomeGridCardSection()` / `syncHomeGridCardControls()`: 模式变化时重建 5 行控件, 其余原地同步 aria-pressed/aria-label/mix/count/title/reset.disabled; 切换开关不重建控件, 焦点不丢.
- `setHomeGridCardPreviewSize(size)`: 仅改 `homeGridCardPreviewSize` 并渲染/announce, 不碰 `state.gridSize`/`fb-grid-size`.
- `setHomeGridCardPref(size,item,on)`: `all` 同时写三档该项; 单档仅写目标档位/项; 相同值不重复写; 保存失败仍保留内存/界面.
- `resetHomeGridCardPrefs()`: 只恢复 15 项为 true 并保存/应用/渲染.
- `spHomeGridAskReset()`: `spPermAsk('恢复默认','把主页卡片恢复成默认值?','五项设置在三档下全部回到开启. 这些值只存在这台电脑的浏览器里, 随时可以再调.','恢复',1)`; 取消后焦点回恢复默认按钮; 确认后若按钮置灰, 焦点回当前预览档位按钮.
- `homeGridCardPreviewCardHtml(item,size)` / `HGC_BATCH_SLOTS`: 批量固定 `[l Folder, m Picture.jpg, s video.mp4]`; 每张读取自身档位偏好并挂 `pv-off-*`; Picture.jpg 复用 `IMG_PLACEHOLDER_SVG`.
- 计数: 档位按钮 `.hgc-count` 显示该档关闭数; 批量按钮显示三档合计; 全部开启时 `hidden` 且空文本; 单档最多 5, 批量最多 15.
- 副称 `⋮`: `homeGridCardHintHtml` 内联 SVG `viewBox="0 0 4 16"`, `cx=2`, `cy=3/8/13`, `r=1.15`, 放在 `.hgc-glyph` 17px 浅描边小底框; 两侧文字 flex 垂直居中.

### 3.3 主页网格与菜单

- `cardHtml`: `.tag` 只按类型输出 (去掉 `jobsByRel` 条件); `.jbadge` 仍在 `.tag` 之前插入.
- `patchJobBadges()`: 网格分支只维护 `.jbadge` 节点, 删除 `tag.style.display` 两处 inline 写入; 列表分支未改.
- `public/app.css` 主页段:
  - `body.hgc-off-tag #vgrid .card .thumb > .tag{display:none}`
  - `body.hgc-off-prog #vgrid .card .thumb > .jbadge{display:none}`
  - `body.hgc-off-res #vgrid .card .thumb > .badge:not([data-dur]){display:none}`
  - `body.hgc-off-dur #vgrid .card .thumb > .badge[data-dur]{display:none}`
  - `body.hgc-off-more #vgrid .card .card-more{display:none}`
  - `body:not(.hgc-off-prog) #vgrid .card .thumb > .jbadge ~ .tag{display:none}`
  - `body.hgc-off-more #vgrid .card .meta .name, ... .sub{padding-right:0}`
- `wireCardMenu(el)`: `menuAnchor = () => ((mb && mb.getClientRects().length) ? mb : el)`; 右键与长按都实时调用; 原图 `/file` 右键放行不变; `openEntryMenu` 未改.
- 预览样式全部限定 `#spHomeGrid` 或 `#spHomeGrid .hgc-pv-grid .card`, 不覆盖字幕样式基础 `.sp-prev`/`.sp-scenes` 与 `body.grid-*` 主页规则.

## 4. 实测结果

| 命令 | 结果 | 日志 |
| --- | --- | --- |
| `node test/homecardprefs.mjs` | 237 通过 / 0 失败, exit 0 | `homecardprefs-run1.log` |
| `node test/runall.mjs --iso --only=setcheck,e2e,selftest,partlint,commentlint,fwlint,bomlint,cssvar,cardmenustyle,mobmenu,tmodel,spgrid,ovgrid,q10ui,q07behavior,q07stores,synclive,homecardprefs` | 18/18 套件通过, exit 0, 11m20s | `ui-subset.log` |
| `node test/runall.mjs --iso --only=setcheck` (最终测试说明与遍历循环同步后) | 1/1, setcheck 669 通过 / 0 失败, exit 0 | `setcheck-rerun.log` |
| `node test/runall.mjs --tier=quick` | 9/9 通过, exit 0 | `quick.log` |
| `node test/runall.mjs --only=doc` | 6/6 通过, exit 0 | `doc.log` |
| `node test/fwlint.mjs` | 零全角 (最终文件数随任务记录落盘递增, 以最终复跑为准), exit 0 | `fwlint.log` |
| `git diff --check` | exit 0 | 命令输出 |

隔离 18 套件明细 (`ui-subset.log`):

| 套件 | 结果 | 套件 | 结果 |
| --- | --- | --- | --- |
| setcheck | 669 / 0 | mobmenu | 134 / 0 |
| synclive | 120 / 0 | selftest | 284 / 0 |
| tmodel | 26 / 0 | spgrid | 44 / 0 |
| ovgrid | 99 / 0 | cardmenustyle | 39 / 0 |
| homecardprefs | 237 / 0 | cssvar | 8 / 0 |
| e2e | 34 / 0 | q07behavior | 128 / 0 |
| q07stores | 70 / 0 | q10ui | 61 / 0 |
| bomlint | 完成 | commentlint | 违规 0 处 |
| fwlint | 零全角 | partlint | 完成 |

### 4.1 新增测试覆盖 (`test/homecardprefs.mjs`, 11 组 237 断言)

1. 静态源码与分区位置: `public/index.html` 静态定义/SP 接线/无新增接口或 SyncBus; 分区在字幕样式后, 管理分组前.
2. 本地偏好纯逻辑/归一化/存储: 无键全开, 缺字段, 非布尔, 非法 JSON, 部分对象, 未知字段, 不存 all; 单开关只改目标档位/项; 批量写三档; 恢复默认只改本组并保留其他键与批量模式; 写失败抛错与静默失败均保留内存并提示一次; 不产生保存请求/Cookie.
3. 分区结构/5 控件/预览框: 上方预览 -> 标题 -> 5 开关 -> 底部恢复默认; 无 "仅当前浏览器" 胶囊/无档位状态文案/无底部保存说明; 名称分段与副称逐字; 副称无中文标点; 限定词列 8.5em 约 106px 左对齐; 尾词同列; R2 校准后为纯 `.sp-seg` 外框 104x32px, 每格约 50.5x30px 等宽, 390 窄屏仍 104px; `.hgc-glyph` 17px 与文字垂直居中; 3 张代表卡片; 无 toast.
4. 开关/计数/批量/混合态: 15 独立状态; 切换后预览即时; 批量三档写入, 三档不一致两格均不选中并显示 `三档不一致`; 单档 5 与批量 15 计数; 批量不产生额外字段; 切回单档/刷新/恢复正确.
5. 恢复默认提醒框: 按钮全开置灰/非默认可用; lv1 alertdialog 壳, 标题/胶囊/主问句/说明/按钮逐字; 默认焦点取消; 遮罩不关; Esc/取消不重置且焦点回按钮; 确认后 15 全开/写存储/计数清空/按钮置灰/焦点回当前预览档位; 批量模式保留; 正常操作无 toast.
6. 主页网格五类/四组合/文字回收: 1278/2560 网格三档列数/卡宽/卡高/居中余量不变; 逐项隐藏; 进度类型四种组合 computed style; 图片分辨率与视频时长交叉不误伤; 隐藏按钮后名称/副信息 padding-right 归零; 搜索/筛选结果仍生效; 列表/共享文件夹/添加/选择浮层不误伤; 卡片点击仍打开.
7. 更多按钮与菜单锚点: 按钮开/关右键与长按打开菜单; 关闭后锚点为卡片且菜单在卡片附近非左上角; 隐藏按钮不在 Tab 顺序; 菜单项内容不变. 原图 `/file` 右键放行分支未改, 由 `wireCardMenu` diff 读码确认; 新测试未单独断言该原生右键分支.
8. 窄屏预览: 390/720/721 位置与样式; <=720 右上 18x17 玻璃胶囊与真实手机同色/同模糊/同偏移, >720 桌面端右下; 两宿主 (主页浮层与独立 `/settings`) 一致; 390 批量 5/5/5/15 不溢出无横向滚动; 主页浮层窄屏 5 开关完整.
9. 手机主页 390px: 手机 UA 下 `THUMB_NO_IMG` 为真; 更多按钮开启长按锚点按钮; 五类隐藏后卡片尺寸/列数不变; 更多按钮隐藏长按仍开菜单锚点卡片; 真实手机按钮仍 22x20 r6 玻璃.
10. 多标签页 storage 同步: 本键变化同步内存/控件/计数/预览不回写且不改当前预览档位; `key===null` 回默认不回写.
11. 全程无未捕获 JS 异常, 无外部请求.

## 5. 截图清单 (`docs/work/T-20261224-02/shots/`, 29 张)

01-section-default-dark, 02-section-default-light, 03-initial-s, 04-initial-m, 05-initial-l, 06-preview-size-l, 07-preview-size-m, 08-preview-size-s, 09-batch-default, 10-batch-mixed, 11-count-off, 12-batch-all-off, 13-progress-off-tag-shown, 14-res-off, 15-dur-off, 16-more-off-context-menu, 17-preview-dark-theme, 18-preview-light-theme, 19-narrow-390-preview, 20-narrow-720-preview, 21-narrow-721-preview, 22-batch-counts-390, 23-reset-dialog-dark, 24-reset-dialog-light, 25-reset-before, 26-reset-after, 29-mobile-home-more-off, 30-mobile-home-context-menu, 31-mobile-overlay-preview (均为 `.png`).

已目检代表截图: 01 深色分区默认, 02 浅色分区默认, 17 深色分区默认, 18 浅色分区默认, 10 批量混合态 (三档数字 1/1/1 合计 3, 三槽各读本档), 16 主页更多按钮关闭后右键菜单在卡片附近, 19 390px 预览按钮在缩略图右上, 20 720px 玻璃胶囊, 21 721px 回桌面端文字区右下, 22 390px 批量 5/5/5/15 不溢出, 23 恢复默认 lv1 提醒框. 当前 29 张截图由最后一次 `homecardprefs` 运行生成, 01/02 与 17/18 内容对应各自主题; 16 截图含测试合成任务触发的后台任务提示条, 属取证时机的临时夹具状态.

## 6. 残余与未做

- 未运行完整 `npm run check:full` / `tools/dev/gate.mjs --full` (耗时约 20+ 分钟, 本轮按任务包要求跑 quick/doc + 18 个相关隔离套件 + setcheck 复跑); 全套全量留待收口/发版门禁.
- 真机 Via / 模拟器真实触摸与输入法未人工复验; 手机场景由 headless Chrome Android UA + 390px 手机视口/DPR 2 与合成触摸事件覆盖.
- 主机 8787 未重启/未做真实服务人工采样 (任务范围仅前端静态资源与本地偏好; 隔离实例已加载同一 `public/index.html`/`app.css`).
- 验收者首次误在仓库根运行 `homecardprefs.mjs` 时重新生成了任务目录下 29 张未跟踪 PNG; 产品代码, 测试源码, 文档与日志未被修改, 独立镜像复跑仍为 237/0; 最终提交采用工作区当前 29 张截图 (与镜像 27/29 SHA-256 一致, 05 与 16 仅焦点/提示条时序差异).
- 真实浏览器其他内核 (Firefox/Safari) 的 `backdrop-filter` 前缀与外观未实测; CSS 已带 `-webkit-backdrop-filter` 与标准属性.

## 7. 过程备注

- 实施者 cards-dev 在完成代码与测试后因外部配额失败未能写入报告; lead 接管核对 diff, 修复 `test/homecardprefs.mjs` 601 行全角字符测试字面量 (改为 Unicode 转义以过 `fwlint`), 补充 `runall`/`setcheck` 过期分区数量说明与 `homegrid` 末尾遍历, 补齐 BACKLOG 与任务记录, 运行全部回归并交独立验收; cards-verify 给出 `[PASS] 接受` 并记录附注.

## 8. 后续校准 R2: 开关宽度对齐 "自动寻找封面"

- 触发: 甲方 2026-12-24 指出主页卡片分区 [关闭|开启] 比同页 "自动寻找封面" 显得拥挤, 随后提供两处控件截图并要求复核尺寸. lead 首次误判为尺寸相同, 经逐像素量测后纠正: "自动寻找封面" 外框 104x32px, 选中格蓝底 50x30px; 主页卡片初版外框 79x32px, 蓝底 38x30px. 高度相同, 宽度少 25px, 每格少约 12px 横向留白.
- 原因: "自动寻找封面" 的 `spSeg` 未传 `cls:'onoff'`, 实际输出纯 `.sp-seg`, 按钮沿用全局 `padding:6px 13px`, 每格约 50.5px, 外框自然宽 104px; 初版主页卡片手写 `class="sp-seg onoff"`, 命中 `.sp-seg.onoff{width:79px}` 与 `button{padding:0}`, 单格压到约 39.5px. 原计划与样板中 "复用 `.sp-seg.onoff` 79px" 的前提与参考实现不符.
- 修正 (甲方确认推荐值后实施):
  - `public/index.html` 的 `homeGridCardControlsHtml` 将开关根节点改为纯 `class="sp-seg"`, 不再借用管理页紧凑 `onoff` 类.
  - `public/app.css` 将原 `#spHomeGrid .sp-seg.onoff` 三条规则改为 `#spHomeGrid .hgc-ctl-side .sp-seg`: 固定 `width:104px;flex:0 0 auto`, 按钮 `padding:0;height:30px;display:flex;align-items:center;justify-content:center;text-align:center`, 选中态仍 `var(--acc2)` 白字. 外框含 1px 边框共 32px 高; 每格扣外边框与 1px 中缝后约 50.5px; 390px 窄屏也保持 104px, 不随手机段 `.sp-seg button{padding:7px 0}` 缩窄.
  - `test/homecardprefs.mjs` 断言改为纯 `.sp-seg`, 外框 104x32 (容差 0.6), 每格约 50.5x30 等宽, 390 窄屏仍 104; 其余 237 条断言保持.
  - `test/setcheck.mjs` 分区开关查询由 `.sp-seg.onoff` 改为 `.sp-seg`.
  - `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 更新当前口径.
  - 桌面主样板 `LanShelf-主页卡片-样板.html` 同步为纯 `.sp-seg` + 104px 规则, 7 张样板截图 (默认/小号白色/批量设置深浅/窄屏/恢复默认提醒框深浅) 重拍; 桌面计划 `LanShelf-主页网格卡片显示开关-计划.md` 更新 4.2, 14 节与变更记录, 保留旧记录为历史.
- R2 实测:
  - `node test/homecardprefs.mjs`: 237 通过 / 0 失败, exit 0 (`homecardprefs-r2.log`); 截图 29 张已重生成, 目检浅色默认, 390px 默认与批量全关: 开关明显变宽, 与参考比例一致, 无溢出.
  - `node test/runall.mjs --iso --only=setcheck,tmodel,cardmenustyle`: 首轮 setcheck 668/1, 失败原因为测试仍查询 `.sp-seg.onoff`; 更新查询后 `setcheck` 669/0 (`setcheck-r2.log`), 首轮中 `tmodel` 26/0, `cardmenustyle` 39/0 (`ui-r2.log`).
  - `node test/runall.mjs --tier=quick`: 9/9 通过 (`quick-r2.log`); `node test/runall.mjs --only=doc`: 6/6 通过 (`doc-r2.log`); `git diff --check` exit 0.
- 残余: 本轮未重跑完整 18 套件或 gate --full; 只改 CSS 宽度/class 与相关断言, 未改 JS 行为, 已以新增回归与隔离 setcheck/tmodel/cardmenustyle/quick/doc 覆盖. 工作区改动尚未提交, 等待甲方决定并入既有提交或单独提交.

## 9. 后续优化 R3: 预览框界面设计

- 触发: 甲方 2026-12-24 要求检查主页卡片预览框界面设计; lead 对桌面 1280, 721, 720, 560, 390, 360, 340, 320 实测后提出三项优化, 甲方回复 "同意,123都做上".
- 实测发现:
  - 工具栏底与单档卡片顶: 320-560px 为 161.5px 对 161px (边缘接触 -0.5px); 720/721/1280px 为 171.5px 对 175px (3.5px). 批量模式因卡片上方有档位标签天然多出约 17px 间距, 单档明显偏贴.
  - 极窄档: 320px 预览框外缘 14..306px, 内容内盒 23..297px; 单档中号 94px 三卡总宽 296px 大于内盒 274px (左右越界约 2px, 被 overflow 裁切), 大号 104px 总宽 326px 左右越界约 17px; 批量三槽 296px 挤入内边距, 距外框仅约 5px. 340px 大号仍越界约 7px, 360px 大号虽未裁切但侵入内边距.
  - 浅色主题预览底为浅灰 `--letterbox`, 工具条沿用字幕样式固定深色半透明浮层, 对比偏重.
- 实施:
  - `public/app.css`: `#spHomeGrid .hgc-prev` 顶部内边距桌面 46->52px, <=560 42->50px.
  - `public/app.css`: <=560 单档三卡改为 `--pv-card:min(名义宽,calc((100vw - 60px) * 比例))`, 比例分别为 104/312, 94/312, 82/312, gap 保持 7/7/6px; 在 <=372px 连续等比缩小, 372px 及以上仍为 104/94/82px; 小号/中号共用大号可用宽基准以保持大>中>小.
  - `public/app.css`: <=560 批量三槽宽度改为 `min(名义宽,calc((100vw - 62px) * 名义宽/280))`, gap 保持 8px; 在 <=342px 连续等比缩小, 342px 及以上保持 104/94/82px.
  - `public/app.css`: 新增浅色主题作用域 `html[data-theme="light"] #spHomeGrid .hgc-prev .sp-scenes` 浅底 (255,255,255,.9), 边框 `var(--line)`, 轻投影; 未选按钮 `var(--fg2)`, hover/focus `var(--fg)` + 浅灰底; 选中按钮 `var(--acc2)` 白字; 分隔线 `rgba(22,32,44,.18)`. 深色主题保持原 `.sp-scenes` 深底浮层, 未改基础规则或字幕样式.
  - `test/homecardprefs.mjs`: 探针增加 toolbar 几何与主题色; 新增桌面间距 9.5px, 390px 间距 7.5px, 浅色/深色工具条颜色, 320px 四种模式卡片位于内容盒内/无溢出/等比尺寸 (单档 l 86.67 > m 78.33 > s 68.33; 批量 95.83/86.61/75.51). 断言总数 237 -> 244.
  - `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 更新当前口径; 桌面主样板 `LanShelf-主页卡片-样板.html` 同步 R3 CSS 并重拍 7 张 `样板-*.png`; 桌面计划 `LanShelf-主页网格卡片显示开关-计划.md` 更新变更记录与 4.1 节.
- R3 实测:
  - `node test/homecardprefs.mjs`: 244 通过 / 0 失败, exit 0 (`homecardprefs-r3.log`); 29 张项目截图由本次运行重生成.
  - `node test/runall.mjs --iso --only=setcheck,tmodel,cardmenustyle`: 3/3 套件通过 (`ui-r3.log`): setcheck 669/0, tmodel 26/0, cardmenustyle 39/0.
  - `node test/runall.mjs --tier=quick`: 9/9 通过 (`quick-r3.log`); `node test/runall.mjs --only=doc`: 6/6 通过 (`doc-r3.log`); `git diff --check` exit 0.
  - 目检: 更新后 02 浅色默认/18 浅色预览: 工具条为白底轻边, 未选深灰字, 选中强调蓝白字, 与浅灰预览底和白色卡片统一, 不再压暗; 19/22 窄屏: 工具栏与卡片留有约 7.5px 间距, 无贴边; 桌面默认与批量截图间距更舒展; 桌面样板 7 张截图均重拍, 目检默认/小号白色/批量设置白色/窄屏正常.
- 残余: R2 + R3 改动均在工作区未提交; 本轮未重跑完整 18 套件或 gate --full, 已覆盖 homecardprefs 244/0 + setcheck/tmodel/cardmenustyle + quick/doc. 未改 JS 行为, 仅 CSS 与测试/样板/文档.

## 10. 后续优化 R4: 预览框固定高度, 消除档位切换跳动

- 触发: 甲方 2026-12-24 提出 "以大号为最大预览框尺寸, 中号/小号卡片居中" 以减少界面跳动; lead 实测发现仅固定到大号单档仍会因批量模式多出行高而跳动, 建议固定到四模式最大高度 (桌面 256px / <=560 190px) 并给出取舍, 甲方回复 "行,按你推荐来设计".
- 改动前实测 (R3 基础上):
  - 1280: s/m/l/all 框高 188/212/238/256px, 控制项标题 top 334/358/384/402, 恢复默认 top 670.9/694.9/720.9/738.9. 相对小号, 中号跳 +24px, 大号 +26px (相对中号), 批量相对大号 +18px.
  - 390: s/m/l/all 框高 150/162/172/190px, 控制项标题 top 286/298/308/326.
  - 320: s/m/l/all 框高 136.3/146.3/154.7/181.8px (等比缩放后在内容区顶对齐, 小号仍顶在工具栏下方).
- 实施 (`public/app.css`, 仅 `#spHomeGrid .hgc-prev`):
  - 桌面/`>560px`: `height:256px; align-items:center`; `<=560px`: `height:190px` (保留顶部内边距 52/50px 与底部 20/16px).
  - 工具栏仍 `position:absolute` 贴顶, 不参与居中; 卡片在工具栏下方内容区居中: 桌面单档 s/m/l 上下各留约 34/22/9px, 390px 各留约 20/14/9px; 批量网格高 182/122px 填满可用内容区, 极窄档缩小后在内容区居中.
  - 结果: 1280/720/390/320 四视口 x s/m/l/all 四模式外框高度固定为 256 或 190px, 外框 top/bottom, 控制项标题 top, 恢复默认 top 在四模式间完全一致; 单档卡片中心与批量网格中心都等于内容区垂直中心 (1280/720 中心约 272px, 390/320 约 230px).
  - 取舍: 默认小号框比 R3 桌面增高 68px (188->256), 390px 增高 40px (150->190), 320px 增高 53.7px (136.3->190); 900px 高桌面和 844px 高手机仍完整显示恢复默认, 不需要滚动; 更矮视口按正常页面纵向滚动.
- 测试更新 (`test/homecardprefs.mjs`, 244 -> 252 断言):
  - pvProbe 增加 gridRect 与 prev 的 padding/border 计算; 新断言在 1280/720/390/320 捕获 s/m/l/all, 验证固定框高, 外框顶底, 控制项标题, 恢复默认位置全部一致, 以及单档三卡与批量网格中心位于内容区中心.
  - R3 单档顶距断言按 R4 新位置更新: 桌面小号工具栏底到卡片顶 43.5px, 390px 小号 27.5px; 顶部内边距/极窄档缩放/浅色工具条等 R3 断言保持.
- R4 实测:
  - `node test/homecardprefs.mjs`: 252 通过 / 0 失败, exit 0 (`homecardprefs-r4.log`); 29 张项目截图重生成.
  - `node test/runall.mjs --iso --only=setcheck,tmodel,cardmenustyle`: 3/3 通过 (`ui-r4.log`): setcheck 669/0, tmodel 26/0, cardmenustyle 39/0.
  - `node test/runall.mjs --tier=quick`: 9/9 通过 (`quick-r4.log`); `node test/runall.mjs --only=doc`: 6/6 通过 (`doc-r4.log`); `git diff --check` exit 0.
  - 视觉: 目检新生成 02 浅色默认, 10 桌面批量混合, 19 窄屏默认小号, 22 窄屏批量全关: 固定外框内卡片居中, 空白分布均衡, 批量档位标签与工具栏保持约 9.5/7.5px 间距, 不贴边; 桌面主样板 HTML/CSS 同步 `height:256px` / `<=560 height:190px` 并重拍 7 张 `样板-*.png`, 目检默认与小号白色居中正常.
  - 文档同步: `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 桌面样板与桌面计划 R4 记录.
- 残余: R2/R3/R4 改动均在工作区未提交; 本轮未重跑完整 18 套件或 gate --full, 已跑 homecardprefs 252/0 + setcheck/tmodel/cardmenustyle + quick/doc. 仅 CSS 与测试/样板/文档改动, 未改 JS 行为.

## 11. 收口记录 (2026-12-24)

- 甲方确认 R2-R4 效果无问题, 指示收尾并归档删除桌面 `C:\Users\CyLin\Desktop\12.23`.
- R2/R3/R4 实现, 测试, 当前契约, 任务记录及日志/截图提交 `670a490` (`fix(T-20261224-02): 校准主页卡片开关与预览框布局`).
- 归档: 桌面目录 13 个文件复制到 `docs/archive/2026-12-24-home-card/`: 两份计划 MD, 两份样板 HTML, 九张 PNG; 新增该目录 `README.md` 与 `manifest.json`; `docs/archive/README.md` 历史索引新增条目. MD/HTML 加 historical 标记并归一 ASCII 标点与 LF; PNG 原样复制且 SHA-256 与原文件相同; 归档样板用 headless Chrome 重新渲染验证可读.
- 删除: 核对归档后删除 `C:\Users\CyLin\Desktop\12.23` (`Test-Path` 为 False).
- 最终静态/文档检查: `fwlint` 805 文件零全角, `bomlint` 788 文件无 BOM; 归档与收尾记录变更后复跑 `quick` 与 `doc` 均通过 (见最终收口输出/本轮记录).
