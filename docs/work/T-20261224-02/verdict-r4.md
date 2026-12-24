# T-20261224-02 验收结论 R4 (预览框固定高度, 消除界面跳动)

[PASS] 接受

- `[实测]` 改动前跳动: 1280px s/m/l/all 框高 188/212/238/256px, 控制项标题 top 334/358/384/402, 恢复默认 top 670.9/694.9/720.9/738.9; 390px 框高 150/162/172/190px, 标题 286/298/308/326; 320px 框高 136.3/146.3/154.7/181.8px. 仅固定到大号单档 (238/172) 无法覆盖更高的批量模式 (256/190), 仍会跳约 18px.
- `[读码]` 实施: `public/app.css` 仅改 `#spHomeGrid .hgc-prev`: 桌面 `height:256px; align-items:center`, `<=560px` `height:190px; padding:50px 8px 16px`; 顶部内边距仍 52/50px, 工具栏 `position:absolute` 贴顶不参与居中; 单档 s/m/l 卡片在工具栏下方内容区居中, 批量网格 (标签+三卡) 沿用原布局并在极窄档居中. 未改 JS 行为, 未改管理页/字幕 `.sp-scenes` 基础规则, 未改主页网格.
- `[实测]` 固定与居中: `node test/homecardprefs.mjs` 在 1280/720/390/320 四视口逐个切换 s/m/l/all: 外框高固定 256px (>560) / 190px (<=560), 外框 top/bottom, 控制项标题 top, 恢复默认 top 四模式完全一致; 单档三卡中心与批量网格中心均等于内容区垂直中心. 桌面小号卡片距工具栏底约 43.5px, 390px 小号约 27.5px; 批量档位标签距工具栏约 9.5/7.5px, 均无贴边. 320px 极窄档仍保持 R3 等比缩放且全部卡片位于内容盒内.
- `[实测]` 回归: `node test/homecardprefs.mjs`: 252 通过 / 0 失败, exit 0 (`homecardprefs-r4.log`); `node test/runall.mjs --iso --only=setcheck,tmodel,cardmenustyle`: 3/3 通过 (`ui-r4.log`): setcheck 669/0, tmodel 26/0, cardmenustyle 39/0; `node test/runall.mjs --tier=quick`: 9/9 通过 (`quick-r4.log`); `node test/runall.mjs --only=doc`: 6/6 通过 (`doc-r4.log`); `git diff --check` exit 0.
- `[实测]` 视觉与样板: 项目 29 张截图重生成; 已目检 02 浅色默认, 10 桌面批量混合, 19 窄屏默认小号, 22 窄屏批量全关: 固定框高一致, 小/中/大卡片居中且上下留白均衡, 批量布局未被压缩. 桌面主样板 HTML/CSS 同步 `height:256px` / `<=560 height:190px` 并重拍 7 张 `样板-*.png`, 目检默认与小号白色正常. `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` 与桌面计划已同步 R4 口径.
- 取舍: 默认小号框较 R3 增高 (1280 188->256 +68px, 390 150->190 +40px, 320 136.3->190 +53.7px); 900px 桌面与 844px 手机仍能完整显示恢复默认, 更矮视口页面纵向滚动. 这是以固定留白换取四模式切换时零布局位移.
- 附注: R2/R3/R4 改动仍在工作区未提交; 本轮未重跑完整 18 套件或 gate --full, 已跑目标回归 252/0 与相关 UI/quick/doc; 未进行真机 Via/模拟器人工复验.
