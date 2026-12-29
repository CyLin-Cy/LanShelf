<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
<!-- 归档说明: 原文来自桌面 12.28 目录, 2026-12-29 归档; 标点已归一为 ASCII, 换行统一为 LF. 最终实现与验收见 docs/work/T-20261228-06/, docs/work/T-20261228-07/, docs/work/T-20261228-08/. -->
# T-20261228-07 后台任务状态条 (#bgChip) 尺寸跟随回到顶部按钮 (#topFab) - 立案记录

文档属性: 立案记录 (已实施, 2026-12-29 产品落地; 收起态/默认收起/避让与 T-20261228-08 面板一并实现)

任务编号: T-20261228-07 (拟, 正式实施时再建仓库任务包)

立案日期: 2026-12-28

当前状态: implemented (2026-12-29 三任务统一落地; 仓库任务包 docs/work/T-20261228-07/)

当前负责人: lead

后续变更: 2026-12-28 晚甲方追加要求推翻 `#bgChip` 现有展开面板重新设计; 展开态形态以 `T-20261228-08 bgChip展开面板重新设计-立案记录.md` 与对应样板为准. 本记录的收起态尺寸, 默认收起, 配色, 同现避让与动态避让公式仍然有效; 第 4.2 节旧版展开横条仅作历史记录.

## 0. 立案说明

2026-12-28 晚, 用户先就截图右下角红框内的控件提问. 经读码确认, 该控件是 `#bgChip` 后台转封装/转码任务状态条的收起形态 (只显示转圈), 不是 `#topFab` 回到顶部按钮. 随后用户提出:

```text
#bgChip 尺寸设计跟随#topFab
立案,做一个样板,我看看,保存在C:\Users\CyLin\Desktop\12.28
```

本次交付:

- 样板: `C:\Users\CyLin\Desktop\12.28\T-20261228-07 bgChip尺寸跟随topFab-样板.html`
- 立案记录: 本文件 (`C:\Users\CyLin\Desktop\12.28\T-20261228-07 bgChip尺寸跟随topFab-立案记录.md`)

当前仅桌面样板与立案, 产品仓库未改动. 2026-12-28 晚甲方确认 5 项推荐口径并同意更新样板, 定稿内容见第 4 节与第 7 节.

## 1. 对象与称呼

- `#topFab`: 右下角"回到顶部"浮动按钮. 静态节点在 `public/index.html` (`button#topFab.fab`); 样式在 `public/app.css` 的 `.fab` 段.
- `#bgChip`: 右下角后台转封装/转码任务状态条. 由 `renderBgChip()` 在有本机任务时动态创建到 `document.body`; 样式在 `public/app.css` 的 `#bgChip` 段.
- 收起态: `#bgChip.collapsed`, 只显示转圈指示点, 隐藏文字与按钮; 状态记在 `localStorage` 的 `fb-bgchip-collapsed`.
- 展开态: 显示任务摘要文字 + `查看` / `取消` 按钮.

## 2. 现状记录 [读码]

### 2.1 #topFab 回到顶部按钮

- 节点: `button#topFab.fab`, `title="回到顶部"`, `aria-label="回到顶部"`, 内含 22px 向上箭头 SVG.
- 桌面样式 (`public/app.css` `.fab`):
  - `position:fixed; right:28px; bottom:calc(28px + env(safe-area-inset-bottom, 0px)); z-index:60`.
  - 外框 `52px x 52px`, `border-radius:50%`, `background:var(--acc)`, `color:#fff`.
  - 阴影 `0 8px 24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.07) inset`.
  - 默认隐藏: `opacity:0; transform:translateY(22px) scale(.8); pointer-events:none; visibility:hidden`.
  - `.show`: `opacity:.5; transform:translateY(0) scale(1)`; hover/focus `opacity:1`, 背景 `var(--acc2)`, `translateY(-3px) scale(1.07)`; active `scale(.92)`.
- 手机样式 (`@media (max-width:720px)` 内 `.fab` 覆盖):
  - `right:14px; bottom:calc(14px + env(safe-area-inset-bottom, 0px)); width:46px; height:46px`.
- 显示时机 (`public/index.html` 滚动监听): 列表 `#main` 向上滚动超过 8px 才显示; 向下滚动超过 8px 或回到顶部 (`scrollTop <= 4`) 隐藏. 点击后平滑滚回顶部.

### 2.2 #bgChip 后台任务状态条

- 节点由 `renderBgChip()` 在 `myJobsByRel` 非空时创建:
  - `.bgc-line` (内 `.bgc-spin` + `#bgcTxt`) + `.bgc-btns` (`#bgcOpen` 查看, `#bgcCancel` 取消).
- 样式 (`public/app.css` `#bgChip` 段):
  - `position:fixed; right:14px; bottom:calc(14px + env(safe-area-inset-bottom, 0px)); z-index:79` (所有宽度相同, 无手机单独规则).
  - `background:var(--bg2); border:1px solid var(--line); border-radius:12px; padding:8px 10px; box-shadow:0 6px 22px rgba(0,0,0,.35); font-size:12.5px; color:var(--fg)`.
  - `.show`: `display:flex; gap:10px; align-items:center; flex-wrap:wrap; justify-content:flex-end; max-width:min(92vw, 560px)`.
  - `.bgc-spin`: `12px x 12px`, `border:2px solid var(--line); border-top-color:var(--acc); border-radius:50%; animation:bgcspin 1s linear infinite`.
  - 按钮: `font-size:12px; padding:3px 10px; border:1px solid var(--line); border-radius:8px; background:none`.
  - `.collapsed`: 隐藏 `#bgcTxt` 与 `.bgc-btns`, `padding:8px 9px`.
- 收起态实测外框 (border-box): 宽 `12 + 9*2 + 1*2 = 32px`, 高 `12 + 8*2 + 1*2 = 30px`.
- 展开态: 显示 `转封装/转码 N 个`,排队数,当前任务片名与进度等文字, 右侧 `查看` / `取消`.
- 点击 `.bgc-line` 切换收起/展开, 写入 `localStorage` 的 `fb-bgchip-collapsed` (`'1'` / `'0'`).
- 显示条件: 只显示本客户端发起且当前登录用户匹配的任务 (`myJobsByRel`); 其他机器的任务仅在文件卡片显示只读角标.

### 2.3 现状差异与共存 [读码 + 几何推算]

| 项目 | #topFab 桌面 (>720px) | #bgChip 收起态 (现状) | #topFab 手机 (<=720px) |
| --- | --- | --- | --- |
| 外框 | 52 x 52 | 32 x 30 | 46 x 46 |
| 圆角 | 50% | 12px | 50% |
| right | 28px | 14px | 14px |
| bottom | 28px + safe-area | 14px + safe-area | 14px + safe-area |
| 指示元素 | 22px 向上箭头 | 12px 转圈 | 22px 向上箭头 |

- 桌面同现时: `#topFab` 占距右 28..80px,距底 28..80px; `#bgChip` 收起态占距右 14..46px,距底 14..44px; 两者重叠区域约 18 x 16px.
- 手机同现时: `#topFab` 占距右 14..60px,距底 14..60px; `#bgChip` 收起态占距右 14..46px,距底 14..44px; `#bgChip` 几乎完全落在 `#topFab` 足迹内.
- 任务进行中且用户向上滚动列表时两者会同时可见; 现状没有任何避让规则.
- 样板旧版对照 [实测]: 桌面 `#topFab` 52x52 (right 28 / bottom 28), `#bgChip` 32x30 (right 14 / bottom 14), 垂直重叠 16px.

### 2.4 与 T-20261228-06 的关联 [文档, 已按本任务定稿更新]

- T-20261228-06 (底部常驻完成通知栏, 样板已定稿待实施) 的手机 361 规则: 右下角任务状态条可见时, 通知栏底部上移到 `calc(68px + env(safe-area-inset-bottom, 0px))`, 与状态条保留约 13px 间距.
- 该 68px 基于旧状态条: 底部偏移 14px + 旧外框高约 41px + 间距 13px.
- 本任务把收起态高度改为 46px 后, 通知栏避让值重算为 `14 + 46 + 13 = 73px`; 进一步考虑展开态高度变化, 定稿改为按 `#bgChip` 实际高度动态避让 (见 4.5). T-20261228-06 的桌面样板与立案记录已同步追加联动说明.

## 3. 用户意见

```text
#bgChip 尺寸设计跟随#topFab
立案,做一个样板,我看看,保存在C:\Users\CyLin\Desktop\12.28
```

- 明确要求: `#bgChip` 的尺寸设计跟随 `#topFab`.
- 样板完成后, lead 提出 5 项推荐口径, 甲方回复"同意,并更新一下样板":
  1. 收起态保持 52/46 圆形, 转圈 18/16px.
  2. 配色保持 `#bgChip` 的卡片底 + 蓝圈, 不跟随实心强调色.
  3. 同现时 `#bgChip` 在下, `#topFab` 上移 12px.
  4. 展开态最小高度跟随 `#topFab` (桌面 52px, 手机 46px).
  5. 与 T-20261228-06 的手机避让一并处理, 并按状态条实际高度动态避让.

## 4. 定稿设计口径 (T-20261228-07, 2026-12-28 甲方确认)

### 4.1 核心规则: 收起态完全跟随 #topFab 几何

- 桌面 (>720px): 外框 `52px x 52px`, 圆形 `border-radius:50%`; `right:28px`; `bottom:calc(28px + env(safe-area-inset-bottom, 0px))`.
- 手机 361 (<=720px): 外框 `46px x 46px`, 圆形; `right:14px`; `bottom:calc(14px + env(safe-area-inset-bottom, 0px))`.
- 与 `#topFab` 使用同一组 right/bottom 偏移, 两者在同一右边缘线上, 基准位相同.
- 转圈随外框等比放大: 桌面 `18px x 18px`, 手机 `16px x 16px`; 仍为 `2px` 描边, 颜色 `--line` 环 + `--acc` 顶边, 动画 `bgcspin 1s linear infinite` 不变. (现状 12px.)
- 配色定稿: 保持 `#bgChip` 自身语言 `--bg2` 卡片底 + `--line` 边框 + 原阴影 + 蓝色转圈; 不改为 `#topFab` 的实心强调色底 + 白色图标. 理由: 两个控件角色不同 (`#topFab` 为动作按钮, `#bgChip` 为常驻状态指示); 两个同尺寸实心强调色圆叠放容易误点, 也会稀释强调色.
- 收起态点击区域即整个圆形 (52/46px), 点击展开; 记忆键 `fb-bgchip-collapsed` 不变.
- 默认不展开面板 (2026-12-28 追加): `#bgChip` 出现时默认收起为圆形转圈, 不显示文字与 `查看` / `取消` 按钮; 用户点击圆形后才展开为横条. 默认值由现状的展开 (`collapsed = false`) 改为收起 (`collapsed = true`).

### 4.2 展开态 (旧版单行横条, 2026-12-28 已被 T-20261228-08 重新设计取代)

- 2026-12-28 追加: 甲方要求推翻现有展开面板重新设计, 新的展开态为右下角"后台任务"卡片面板, 逐条任务 + 进度条 + 独立查看/取消, 详见 T-20261228-08 立案记录. 以下旧版横条口径仅保留追溯, 不再作为实施依据.

- 仍为横条: 左侧转圈 + 任务摘要文字, 右侧 `查看` / `取消` 两个按钮.
- 落位与 `#topFab` 对齐: 桌面 `right:28px; bottom:calc(28px + safe-area)`; 手机 `right:14px; bottom:calc(14px + safe-area)`; 右边缘与 `#topFab` 对齐.
- 最小高度定稿跟随 `#topFab`: 桌面 `52px`, 手机 `46px`; 内容换行时自然增高 (手机展开态实测约 72px).
- 桌面: `padding:8px 14px; border-radius:14px; gap:10px`; 按钮保持紧凑 (`padding:4px 10px; font-size:12px`, 实测约 46 x 26px).
- 手机 361: `padding:4px 12px; gap:8px`; 按钮提升到触屏热区 `min-height:36px; padding:0 12px; font-size:12.5px`.
- 文字格式沿用现状 (转封装/转码数量, 排队数, 当前片名, 进度, 速度等); 文字过长时省略号截断, 手机 361 下按钮可换到第二行, 状态条随之变高.

### 4.3 与 #topFab 同现时的避让 (本次新增规则; 2026-12-29 位置基准由 T-20261228-08 的 layoutBgChipStack 统一写入)

- `#bgChip` 占据右下角基准位.
- `#topFab` 可见时位于 `#bgChip` 正上方, 同右边缘对齐, 间距 `12px`:
  - 桌面收起态: `#topFab` bottom = `28 + 52 + 12 = 92px`.
  - 手机收起态: `#topFab` bottom = `14 + 46 + 12 = 72px`.
  - 手机展开态 (实测状态条高 71.5px): `#topFab` bottom = `14 + 71.5 + 12 = 97.5px` (读数四舍五入为 98px).
- `#bgChip` 隐藏 (无任务) 时, `#topFab` 回到原位: 桌面 `right:28px; bottom:28px+safe-area`; 手机 `right:14px; bottom:14px+safe-area`.
- 选择移动 `#topFab` 而不是 `#bgChip` 的原因: `#bgChip` 在任务期间常驻, `#topFab` 随滚动方向出现/消失; 若移动 `#bgChip`, 用户滚动时它会随 `#topFab` 的出现消失而上下跳动; 移动瞬时出现的 `#topFab` 更稳定.
- 手机 361 下三件同现 (`#bgChip` + T-20261228-06 完成通知栏 + `#topFab`) 时, 自下而上排列: `#bgChip` 占基准位; 完成通知栏在其上方 13px; `#topFab` 在完成通知栏上方 12px. 桌面完成通知栏居中, 与右下角 `#topFab` 水平方向不重叠, 不参与纵向堆叠.
- 现状无任何避让规则; 以上避让已获甲方确认.

### 4.4 交互 (展开态交互已由 T-20261228-08 面板取代: 收起按钮 / Esc; 圆点展开与 localStorage 口径保留)

- 收起态点击圆形: 展开.
- 展开态点击文字行: 收起. 样板支持 Enter / Space 键盘操作 (`role="button"`, `tabindex="0"`, `aria-expanded`); 产品现状为 `div` 仅 `onclick`, 实施时可顺手补齐无障碍属性 (可选).
- `查看`: 打开当前任务对应文件 (样板模拟高亮对应卡片 1.5 秒).
- `取消`: 取消当前任务 (样板模拟从状态条与角标移除; 产品仍调用 `/api/play/cancel` 并由服务端收尾).
- 无任务: `#bgChip` 与卡片角标自动隐藏, `#topFab` 回原位.
- 不自动消失; 不新增轮询或定时器; 任务归属, 轮询节奏, 取消逻辑不变.

### 4.5 与 T-20261228-06 完成通知栏的动态避让 (已定稿; 2026-12-29 已被 T-20261228-08 最终口径取代)

- 手机 361 下, `#bgChip` 可见时, 完成通知栏底部偏移 = `14px + #bgChip 实际高度 + 13px + env(safe-area-inset-bottom, 0px)`.
  - 收起态: `14 + 46 + 13 = 73px` (原固定 68px 作废).
  - 展开态: 实测状态条高 71.5px, `14 + 71.5 + 13 = 98.5px` (读数约 99px).
- `#bgChip` 隐藏 (无任务) 时, 完成通知栏回到手机底部 `14px + safe-area`.
- `#topFab` 可见时始终位于其下方最近控件之上 12px:
  - 完成通知栏可见: `#topFab` bottom = 通知栏 bottom + 通知栏实际高度 + 12px.
  - 完成通知栏隐藏, `#bgChip` 可见: `#topFab` bottom = 14px + `#bgChip` 实际高度 + 12px (收起态 72px, 展开态 97.5px).
  - 两者均不可见: `#topFab` 回基准位 (手机 14px, 桌面 28px).
- 桌面: 完成通知栏居中固定在 `bottom:22px`, 与右下角 `#topFab` / `#bgChip` 水平方向不重叠; `#topFab` 只按 `#bgChip` 高度上移.
- 实现建议: 由 JS 统一写入 CSS 变量 (例如 `--bgc-h`, `--dock-bottom`, `--topfab-lift`), 在状态条显示/隐藏, 展开/收起, 通知栏显示/隐藏时更新; 或使用 `ResizeObserver` 监听状态条实际高度, 避免在 CSS 中硬编码 73px / 98.5px.
- 本次样板已内置 T-20261228-06 完成通知栏模拟 (默认开启), 用于验证上述公式; 同时 T-20261228-06 桌面样板的模拟状态条尺寸与避让值已同步更新.

### 4.6 默认收起规则 (2026-12-28 追加确认)

用户追加要求:

```text
还有一项改动就是默认#bgChip 控件,默认不展开面板
```

- `#bgChip` 出现时默认收起为圆形转圈: 桌面 `52px x 52px`, 手机 361 下 `46px x 46px`; 不显示任务摘要文字与 `查看` / `取消` 按钮.
- 只有用户点击圆形后才展开为横条面板; 展开后点击文字行可再次收起为圆形.
- 与 T-20261228-06 完成通知栏的默认收起规则一致: 任务完成通知栏默认收起, 状态条同样默认收起, 右下角不默认占用横条宽度.
- 记忆键 `fb-bgchip-collapsed` 保留: 未写入或值为 `'1'` 时按收起处理; 仅当用户显式展开并写入 `'0'` 时按展开恢复. 即建议实现为 `let collapsed = true; try { collapsed = localStorage.getItem('fb-bgchip-collapsed') !== '0'; } catch (_) {}`.
- 若后续要求每次页面加载或每次新任务批次都强制收起 (不记忆展开偏好), 实施时改为不读取该键并在状态条创建时固定 `collapsed = true`; 当前按"默认收起, 显式展开后记忆"口径记录.
- 当前 T-20261228-07 样板默认场景已为收起态 (`expanded = false`), 行为与上述规则一致; 本轮不改动产品仓库, 仅回写立案记录.

## 5. 样板文件与检查方法

- 文件: `C:\Users\CyLin\Desktop\12.28\T-20261228-07 bgChip尺寸跟随topFab-样板.html`
- 单文件, 无外部依赖, 双击用 Chrome 或 Edge 打开. 页面, 文件卡片, 任务数据均为模拟背景.
- 左侧面板控制:
  - 预览设置: 浅色主题 / 暗色主题; 桌面预览 / 手机 361.
  - 状态条场景: 收起 (圆形) / 展开 (横条) / 无任务; 任务数量 1 个 / 2 个 (含排队).
- 对照与联动开关: 同时显示"回到顶部"按钮 (`#topFab`); 联动预览: 底部完成通知栏 (T-20261228-06 模拟, 默认开启); 对照旧版收起尺寸 (32x30, 不避让 `#topFab`).
- 重置样板.
- 当前实测读数: `#bgChip` 外框与 right/bottom; `#topFab` 外框与 right/bottom; `#doneDock` 外框与 bottom; `#topFab` 到下方水平重叠控件的间距; 规则说明.
  - 交互记录.

### 5.1 建议检查的场景

1. 默认 (浅色, 桌面, 收起, 完成通知栏开启, 无 `#topFab`): 右下角 52px 圆形转圈 + 底部居中完成通知栏, 二者不重叠.
2. 勾选"同时显示回到顶部按钮": 右下角 `#topFab` 与 `#bgChip` 上下排列, 间距 12px, 右边缘对齐; 桌面通知栏居中不参与堆叠.
3. 点击圆形展开: 横条右边缘与 `#topFab` 对齐, 最小高度 52px; 点击 `查看` / `取消` 看交互.
4. 切到手机 361: 三件同现时自下而上为 `#bgChip` (46px) -> 完成通知栏 (bottom 73px, 间距 13px) -> `#topFab` (间距 12px).
5. 手机 361 展开状态条: 状态条变高到约 72px, 完成通知栏动态上移到 bottom 98.5px, `#topFab` 继续在其上方 12px; 收起后回到 73px / 139px.
6. 取消勾选完成通知栏: `#topFab` 直接位于 `#bgChip` 上方 12px.
7. 勾选旧版对照: 看到现状 32x30 圆点与 52x52 回到顶部按钮重叠.
8. 切暗色主题: 控件仍清晰可辨.

## 6. 样板自检记录 (2026-12-28, 无头 Chrome 实测)

- 桌面默认 (浅色, 收起, 完成通知栏开启, 无 `#topFab`): `#bgChip` 52 x 52, right 28, bottom 28; 转圈计算尺寸 18 x 18; `#doneDock` 560 x 49, bottom 22; `#topFab` 未显示.
- 桌面同现: `#topFab` 52 x 52, right 28, bottom 92; `#bgChip` 52 x 52, right 28, bottom 28; 垂直间距 12px; 右边缘对齐; `#doneDock` bottom 22, 与 `#topFab` 水平不重叠.
- 桌面展开: `#bgChip` 526.95 x 52 (约 527 x 52), right 28, bottom 28; 按钮 `查看` / `取消` 各 46 x 26; 与 `#topFab` 间距 12px, `#topFab` bottom 92.
- 展开后点 `查看`: 对应卡片 2 高亮; 交互记录出现 `[查看]`.
- 取消第一条任务: 剩 1 条排队任务, 角标变为 `转封装中 排队中`; 文字变为 1 个任务且含排队 1; 保持展开; 与 `#topFab` 间距仍 12px.
- 取消最后一条: `#bgChip` 与角标全部隐藏; `#topFab` 回到 right 28 / bottom 28.
- 手机 361 三件同现, 状态条收起: `#bgChip` 46 x 46, right 14, bottom 14; 转圈 16 x 16; `#doneDock` 323 x 54, bottom 73 (14 + 46 + 13), 按钮 `打开` / `已读` 各 55 x 36; `#topFab` 46 x 46, right 14, bottom 139 (73 + 54 + 12), 与通知栏间距 12px; 通知栏与状态条间距 13px.
- 手机 361 三件同现, 状态条展开 (2 个任务): `#bgChip` 319.23 x 71.5 (约 319 x 72), right 14, bottom 14; 按钮 `查看` / `取消` 各 51 x 36; `#doneDock` 323 x 54, bottom 98.5 (14 + 71.5 + 13); `#topFab` 46 x 46, right 14, bottom 164.5 (98.5 + 54 + 12), 与通知栏间距 12px.
- 手机 361 隐藏完成通知栏, 状态条展开: `#topFab` bottom 97.5 (14 + 71.5 + 12), 与状态条间距 12px; `#doneDock` 读数未显示.
- 手机 361 隐藏完成通知栏, 状态条收起: `#topFab` bottom 72, 与状态条间距 12px.
- 完成通知栏点 `已读`: 通知栏隐藏; `#topFab` 回落到状态条上方 bottom 72; 交互记录出现 `[已读]`.
- 旧版对照 (桌面, 收起, `#topFab` 可见): `#bgChip` 32 x 30, right 14, bottom 14, 转圈 12 x 12; `#topFab` 52 x 52, right 28, bottom 28; 垂直重叠 16px; 读数区提示"重叠 16 px (旧版现状)".
- 暗色主题 (桌面, 收起, `#topFab` 可见, 通知栏开启): `#bgChip` 52 x 52; `#topFab` bottom 92; 间距 12px; `#doneDock` bottom 22.
- 重置样板: 恢复浅色 / 桌面 / 收起 / 2 个任务 / `#topFab` 隐藏 / 完成通知栏开启 / 新尺寸.
- 全程无横向溢出, 无运行时异常.

## 7. 甲方确认结果 (2026-12-28)

甲方回复:

```text
同意,并更新一下样板
```

确认结果:

1. 收起态 52/46 圆形, 转圈 18/16px: 采纳.
2. 配色保持 `#bgChip` 卡片底 + 蓝圈, 不跟随实心强调色: 采纳.
3. 同现时 `#bgChip` 在下, `#topFab` 上移 12px: 采纳; 手机三件同现时 `#topFab` 位于完成通知栏上方 12px.
4. 展开态最小高度跟随 `#topFab` (桌面 52px, 手机 46px): 采纳; 手机展开态按钮 36px 高与内容换行变高 (约 72px) 一并接受.
5. 与 T-20261228-06 手机避让一并处理: 采纳; 按状态条实际高度动态避让, 收起态 73px, 展开态约 98.5px.
6. 现有展开文案尾部"点这里可取消"未在本任务处理, 保留现状, 待后续文案清理.
7. 默认不展开面板: 甲方 2026-12-28 追加确认; `#bgChip` 默认收起为圆形转圈, 点击后才展开 (见 4.6).

当前无未决项, 待排期实施.

## 8. 拟定改动边界 (仅备案, 未执行)

- `public/app.css`:
  - `#bgChip` 段: 收起态尺寸/圆角/落位/转圈尺寸; 展开态最小高度/padding/按钮; 新增 `@media (max-width:720px)` 手机规则; 新增 `#topFab` 与完成通知栏按下方控件实际高度上移的规则 (通过 CSS 变量).
  - `.fab` 自身尺寸/外观不变; 仅增加同现时的 bottom 偏移.
- `public/index.html`:
  - `renderBgChip()`: 状态条创建时默认 `collapsed = true` (未记忆或 `'1'` 时收起, 仅 `'0'` 时展开); 在显示/隐藏/展开/收起时把 `#bgChip` 实际高度写入 CSS 变量 (如 `--bgc-h`), 驱动 `#topFab` 与完成通知栏避让; 或使用 `ResizeObserver` 监听高度变化.
  - T-20261228-06 实施时, 手机完成通知栏底部偏移改为 `14px + var(--bgc-h) + 13px + safe-area` (状态条可见时), 状态条隐藏时回 `14px + safe-area`.
  - 其余轮询, 任务归属, 取消, 查看逻辑不变.
- 服务端接口不变.
- 正式实施时另建仓库任务包 `docs/work/T-20261228-07/`, 更新 `docs/current/ARCHITECTURE.md` 与相关测试.

## 9. 明确不做

- 不修改产品仓库源码, 测试, 契约, 配置, 服务.
- 不修改 T-20261228-06 的产品实现与通知栏自身设计; 仅同步更新其桌面样板的模拟状态条尺寸与避让值, 并在其立案记录追加联动修订说明.
- 不 commit, 不 push.
- 不新建仓库任务包 (实施时再建).

## 10. 变更记录

- 2026-12-28: 创建 T-20261228-07 立案记录与桌面样板; 完成现状读码与样板无头 Chrome 实测; 待甲方检查样板.
- 2026-12-28 晚: 甲方确认 5 项推荐口径并同意更新样板; 样板加入 T-20261228-06 完成通知栏联动模拟 (默认开启), 实现手机三件同现时的动态避让; 复测通过并回写定稿口径; 同步更新 T-20261228-06 桌面样板模拟状态条与立案记录联动说明.
- 2026-12-28 晚追加: 甲方要求 `#bgChip` 默认不展开面板, 回写 4.1, 4.6, 第 7 节与第 8 节; 产品仓库未改动.
- 2026-12-28 晚再追加: 甲方要求推翻现有展开面板重新设计; 新增 T-20261228-08 样板与立案记录; 本记录 4.2 标注为旧版, 其余收起态/默认收起/避让规则不变.

## 11. 实施落地 (2026-12-29)

- 产品落地: `public/app.css` 的 `#bgChip` 改为圆形转圈按钮 (桌面 52x52 right 28 bottom 28, 手机 <=720px 46x46 right 14 bottom 14; 转圈 18/16px; `--bg2` 底 + `--line` 边框 + `--acc` 顶边), 展开态为 T-20261228-08 的逐条任务面板; 原 32x30 点状收起态与旧单行横条已移除.
- 默认收起: `fb-bgchip-collapsed` 仅当值为 `'0'` 时按展开恢复; 缺失或 `'1'` 均为收起; 点击圆点展开写 `'0'`, `收起` 或 Esc 收回写 `'1'`; 显式展开偏好跨刷新保留.
- `#topFab`: `.fab` 自身尺寸/外观/hover/active/滚动显隐未改, bottom 加上 `var(--topfab-lift, 0px)`; 由 `layoutBgChipStack()` 写入. 实测: 桌面收起 92, 2 条面板 220, 3 条面板 286; 手机无通知栏收起 72, 1 条面板 170, 3 条面板 372; 手机通知栏可见时收起 139, 3 条面板 372; 无任务回 28 / 14.
- 位置基准最终口径 (取代 4.3 中手机叠放数值与 4.5 整节): 手机 361 完成通知栏贴底 bottom 14, `#bgChip` 在其上方 13px, `#topFab` 再上方 12px; 桌面宽屏 (视口 >= 1000) 且面板展开且通知栏可见时左右分列; 窄桌面通知栏在水平重叠时上移避让; 见 T-20261228-08 立案记录 6.4 / 6.6 与第 11 节.
- 展开后焦点到 `收起` 按钮; 收起 / Esc 回圆点; 取消任务后焦点按 T-20261228-08 11.1 回收.
- 实测 (无头 Chrome, `test/bgpanel.mjs` 125 断言通过): 默认 52x52 (手机 46x46), 转圈 18x18 (手机 16x16), 存储 '0' 刷新后保持展开, 无存储默认收起, 手机/桌面各状态 `#topFab` bottom 数值全部符合; 无运行时异常.
- 仓库任务包 `docs/work/T-20261228-07/` (brief/status/report/verdict 均 [PASS]).
