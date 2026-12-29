# T-20261228-08 员工报告

任务编号: T-20261228-08

报告人: lead

日期: 2026-12-29

## 完成内容

### 面板与任务行

- 新 DOM: `#bgChip` 内 `#bgcDot` (圆形转圈, aria-expanded/aria-controls) + `#bgcPanel` (header: bgp-spin/bgp-title/bgp-count/bgp-summary/bgp-collapse; `#bgpList`; `#bgpFade`). [读码]
- 从头像/角标数据 `myJobsByRel` 逐条渲染: 类型标签 (转封装 蓝 / 转码 琥珀), 片名, 轨道+填充, 状态, 查看/取消; 每行带 `data-rel`, 按钮带 `data-act`/`data-rel`. [读码]
- 桌面行: 状态列 78, 轨道 flex(实测 136), 按钮 46x28. 手机 (<=720px): grid `name name` / `prog acts`, 状态列 40, 按钮 51x36, `.bgp-speed` 隐藏, 行高 85/86. [实测: bgpanel]
- 为对齐样板高度, 显式 line-height: `.bgp-name-line` 17px, `.bgp-stat` 16px, `.bgp-collapse` 16px (产品 body 行高 1.5 会让面板比样板高约 15px; 加后桌面 360x246 / 手机 279 与 6.5 一致). [实测]

### 11.1-11.6

- 11.1 焦点回收: 取消行按原索引取新行可用按钮 (查看 禁用取 取消, 否则向后找); 无行时 topFab 可见则聚焦 topFab, 否则 #main (运行时补 tabindex=-1, 不靠静态 HTML). [实测]
- 11.2 dock aria-hidden 随可见性同步 (显示 false, 隐藏 true + display:none). [实测]
- 11.3 --fg3: 浅色 #667280 (4.90:1), 暗色 #788696 (4.70:1); 仅改两主题 --fg3, 新增 --danger 系列只供面板危险 hover. [实测 + 计算]
- 11.4 排队中 查看 原生 disabled + aria-disabled + title="排队中, 尚未开始", opacity .45, cursor not-allowed; 尺寸不变; 取消 保留; 进行中/准备中 查看 可用. [实测]
- 11.5 边界样例开关: 产品不加 (仅桌面样板演示). [读码]
- 11.6 滚动渐隐: `.bgp-fade` 18px, 仅 scrollHeight - scrollTop - clientHeight > 1 时显示; 展开/收起, 行数变化与 scroll 时更新; pointer-events none; 实测 elementFromPoint 穿透. [实测]

### 与 06/07 联动

- `layoutBgChipStack()` 统一写入 --dock-bottom / --bgc-bottom / --topfab-lift / --toast-lift; 由 renderBgChip, renderDoneDock, resize, ResizeObserver 触发. [读码]
- 桌面宽屏 (视口 >= 1000) 且面板展开且 dock 可见: dock .left (left 28 / bottom 28), panel right 28 / bottom 28; 1014 下间距 38. [实测]
- 手机 <=720: dock bottom 14; 面板 bottom = 14 + dockH + 13 (dock 54 时为 81); topFab bottom = base + (bgcBottom - base) + chipH + 12 (3 条面板 372, 收起 139). [实测]
- 窄桌面 900: dock 居中并在与面板水平重叠时 bottom = 28 + chipH + 13 = 287; topFab 286 且与 dock 无重叠 (水平不重叠). [实测]
- 无 dock 时: 手机收起 46 bottom 14, topFab 72; 1 条面板 144, topFab 170. 桌面无任务 topFab 28. [实测]
- toast: `--toast-lift` = 最高浮层顶部 + 12 - 22; 普通 toast 仍为一次性提示, 不与 dock/chip 重叠. [实测: 值 > 0, 读码逻辑]

### 服务端

- `playJobsSnapshot`: 新增 `queued: waiting.has(key)` (waiting 由 playQueue 构建). 任务进行中 false, 排队等待 true; 过滤快照同一口径. [实测: taskregistry 136/0]
- 未改 playQueue/并发/TTL/路由.

### 测试

- 新增 `test/bgpanel.mjs` (临时实例 + 无头 Chrome + CDP; fetch 夹具只拦截 /api/play/jobs, /api/play/done, /api/play/cancel; 其余真实). 覆盖: 默认收起/尺寸/转圈/存储恢复, 面板结构与内容, 四档视口布局, 手机两行, 禁用 查看, Esc/焦点, 滚动渐隐, dock 单条/多条/5 条链路/全部已读/打开/刷新保留, 取消焦点回收, 桌面宽屏分列与窄屏兜底.
- 更新 `test/taskregistry.mjs` (字段顺序 + queued 断言), `test/setcheck.mjs` (旧 点这里可取消 文案钉子), `test/cssvar.mjs` (JS 注入变量白名单), `test/runall.mjs` (登记 bgpanel).

## 实测汇总

- `node test/bgpanel.mjs`: 125 passed / 0 failed. [实测]
- `node test/runall.mjs --tier=quick`: 9/9. [实测]
- `node test/runall.mjs --iso --only=setcheck,cssvar`: setcheck 669/0, cssvar 8/0. [实测]
- `node test/taskregistry.mjs`: 136/0; `node test/q06routes.mjs`: 986/0; `sputilcheck`: 104/0; `syncwiringcheck`: 24/0; `playcancel`: 20/0; `themedark`: 16/0. [实测]
- 最终全套复跑结果见 status.md 与交付回复.

## 未解决事项

- 11.7 reduced-motion 暂缓 (backlog 已归档).
- 产品 app 中 done dock 与 bgChip 的宽度按视口计算 (361 下 337 / 333), 与样板的 app 内宽 347 下 323 / 319 数值不同, 规则一致.
