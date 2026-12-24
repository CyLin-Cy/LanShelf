# T-20261224-02 状态

任务编号: T-20261224-02

当前状态: passed (已收口)

当前负责人: lead

已完成的交付:

- 只读预研完成, 任务包已建立; 基线 `8d9c449` (T-20261224-01 已验收提交).
- `public/index.html`: 导航/`#spHomeGrid` 分区/15 状态本地偏好/预览/批量/恢复默认/主页类应用/进度与类型让位/菜单锚点实时回退; CRLF 23209, 裸 LF 0.
- `public/app.css`: 150 行主页关闭类与 `#spHomeGrid` 预览/控件/窄屏玻璃胶囊样式.
- `public/parts.json`: 重新生成 (home 88, set 352, both 286).
- `test/homecardprefs.mjs`: 新增 11 组 237 断言; `test/setcheck.mjs`, `test/e2e.mjs`, `test/selftest.js`, `test/runall.mjs`, `test/README.md` 同步; 29 张截图与日志落任务目录.
- `docs/current/ARCHITECTURE.md` 第 7 节新增当前契约条; `docs/current/BACKLOG.md` 记录; `report.md` 已写.
- 独立验收 `verdict.md` 为 `[PASS] 接受`, 确认 237/0 镜像复跑, quick 9/9, doc 6/6, cardmenustyle 39/0, tmodel 26/0, 截图目检正常.
- R2 校准: 开关改为纯 `.sp-seg` 固定 104x32px (每格约 50.5x30px), 390 窄屏同 104px; 同步 `public/index.html`, `public/app.css`, `test/homecardprefs.mjs`, `test/setcheck.mjs`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 桌面样板 HTML/CSS 与 7 张截图, 桌面计划. 实测 `homecardprefs` 237/0, `setcheck` 669/0, `tmodel` 26/0, `cardmenustyle` 39/0, quick 9/9, doc 6/6, `git diff --check` exit 0; 详见 `report.md` 第 8 节与 `verdict-r2.md`.
- R3 预览框优化: 1) 顶部内边距桌面 46->52px, <=560 42->50px, 单档卡片距工具条约 9.5/7.5px; 2) <=560 单档 <=372px 与批量 <=342px 按 104:94:82 等比连续缩放, 320px 四模式全部位于内容盒内且保持大>中>小; 3) 浅色工具条浅底深字+强调蓝白字选中, 深色保持原浮层. 同步 `public/app.css`, `test/homecardprefs.mjs` (244/0), `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 桌面样板 HTML/CSS 与 7 张截图, 桌面计划. 实测 `homecardprefs` 244/0, 隔离 `setcheck,tmodel,cardmenustyle` 3/3 (669/26/39), quick 9/9, doc 6/6, `git diff --check` exit 0; 详见 `report.md` 第 9 节与 `verdict-r3.md`.
- R4 固定预览框高度: `#spHomeGrid .hgc-prev` 桌面固定 256px, <=560 固定 190px, `align-items:center`; 单档 s/m/l 卡片在工具栏下方内容区居中, 批量网格 182/122px 填满常规内容区并在极窄档居中. 1280/720/390/320 四模式外框底边/控制项标题/恢复默认位置完全一致, 消除跳动. `test/homecardprefs.mjs` 244->252 断言; 同步 `public/app.css`, `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 桌面样板 HTML/CSS 与 7 张截图, 桌面计划 R4. 实测 `homecardprefs` 252/0, 隔离 `setcheck,tmodel,cardmenustyle` 3/3 (669/26/39), quick 9/9, doc 6/6, `git diff --check` exit 0; 详见 `report.md` 第 10 节与 `verdict-r4.md`.
- R2/R3/R4 修正与验收记录已提交 `670a490` (`fix(T-20261224-02): 校准主页卡片开关与预览框布局`).
- 收口归档: 桌面 `C:\Users\CyLin\Desktop\12.23` 的 13 个文件 (两份最终口径计划, 两份交互样板 HTML, 九张 PNG) 已归档至 `docs/archive/2026-12-24-home-card/`; Markdown/HTML 加 historical 标记并归一 ASCII 标点与 LF, PNG 与原件哈希一致; `manifest.json` 保存逐文件原始/归档 SHA-256; 桌面原目录已在核对归档可读后删除. 归档与收尾记录随本次文档提交入库.

未解决事项:

- 无阻断项; 残余: R2/R3/R4 未重跑完整 18 套件或 gate --full; 真机 Via/模拟器人工触摸未复验; 原图 `/file` 右键放行分支由读码确认, 新测试未单独断言; 详见 `report.md` 第 6/8/9/10 节与 `verdict-r2.md` / `verdict-r3.md` / `verdict-r4.md`.

下一步:

- 无. 任务已收口; 不推送 (用户未要求).

最后更新时间: 2026-12-24 10:32 +08:00
