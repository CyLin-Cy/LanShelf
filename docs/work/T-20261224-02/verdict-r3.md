# T-20261224-02 验收结论 R3 (预览框界面优化)

[PASS] 接受

- `[实测]` 优化前实测 (隔离实例真实 `/settings`, headless Chrome):
  - 单档工具栏底到卡片顶: 320-560px 为 161.5px 对 161px (-0.5px, 边缘接触); 720/721/1280px 为 171.5px 对 175px (3.5px). 批量模式卡片上方有档位标签, 天然多约 17px 间距, 单档偏贴.
  - 320px: 预览框外缘 14..306px, 内容内盒 23..297px. 单档中号 94px 三卡总宽 296px 大于内盒 274px, 左右伸出约 2px 并被 overflow 裁切; 单档大号 104px 总宽 326px, 两侧越界约 17px; 批量三槽 296px 挤入左右内边距, 卡片距预览外框仅约 5px. 340px 大号仍越界约 7px; 360px 大号未裁切但侵入内边距; 390px 及以上正常.
  - 浅色主题预览底为浅灰 `rgb(232,236,242)`, 工具条为固定深色 `rgba(10,13,18,.78)`, 对比偏重.
- `[读码]` 实施:
  - `public/app.css` 仅修改 `#spHomeGrid` 预览作用域: `.hgc-prev` 顶部内边距 46->52px, `<=560` 42->50px; 未改工具栏尺寸/位置, 卡片名义尺寸, 控制项与主页网格规则.
  - `<=560` 单档三卡 `--pv-card` 按 `min(名义宽, (100vw - 60px) * 比例)` 连续缩放, 104:94:82 等比, gap 7/7/6px; <=372px 生效, >=372px 回到 104/94/82px.
  - `<=560` 批量三槽 `width:min(名义宽, (100vw - 62px) * 名义宽/280)`, gap8px; <=342px 生效, >=342px 回到 104/94/82px.
  - 浅色主题新增作用域规则 `html[data-theme="light"] #spHomeGrid .hgc-prev .sp-scenes`: 背景 `rgba(255,255,255,.9)`, 边框 `var(--line)`, 轻投影; 未选 `var(--fg2)`, hover/focus `var(--fg)` + `rgba(20,30,45,.06)`; 选中 `var(--acc2)` 白字; `.hgc-sep` 为 `rgba(22,32,44,.18)`. 深色主题保持原深色浮层, 字幕样式基础 `.sp-scenes` 未改.
  - `test/homecardprefs.mjs` 新增加固: 桌面单档间距约 9.5px, 390px 约 7.5px; 浅色工具条为浅底深字且选中蓝白, 深色保持原样式; 320px s/m/l/all 四模式卡片都在内容盒内, 页面/分区无横向溢出, 单档约 86.67/78.33/68.33px 保持大>中>小, 批量约 95.83/86.61/75.51px. 断言 237 -> 244.
- `[实测]` 回归: `node test/homecardprefs.mjs`: 244 通过 / 0 失败, exit 0 (`homecardprefs-r3.log`). `node test/runall.mjs --iso --only=setcheck,tmodel,cardmenustyle`: 3/3 套件通过 (`ui-r3.log`): setcheck 669/0, tmodel 26/0, cardmenustyle 39/0. `node test/runall.mjs --tier=quick`: 9/9 通过 (`quick-r3.log`); `node test/runall.mjs --only=doc`: 6/6 通过 (`doc-r3.log`); `git diff --check` exit 0.
- `[实测]` 视觉: 已目视 R3 重新生成的 02 浅色默认/18 浅色预览: 工具条白底轻边, 未选深灰, 选中强调蓝白字, 与浅灰预览底和卡片统一, 不再压暗; 19/22 窄屏: 工具栏与卡片间距约 7.5px, 无贴边, 390px 批量 5/5/5/15 与 104px 开关均正常; 17 深色保持原深色浮层; 桌面默认/批量间距更舒展. 桌面主样板 HTML/CSS 同步 R3 并重拍 7 张 `样板-*.png`, 目检默认, 小号白色, 批量设置白色, 窄屏正常.
- `[实测]` 范围: 本轮只改 `public/app.css` 预览框样式与 `test/homecardprefs.mjs` 断言/探针; 另同步 `test/README.md`, `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`, 任务记录 `report.md`/`status.md` 与本文件; 桌面样板 HTML/CSS 与 7 张截图, 桌面计划本地同步. 未改 JS 行为, `public/index.html` 仅保留 R2 的 class 调整, 未改 `server.js`, `src/`, 配置.
- 附注: R2 + R3 改动仍在工作区未提交; 本轮未重跑完整 18 套件或 gate --full, 已跑 `homecardprefs` 244/0 与 setcheck/tmodel/cardmenustyle/quick/doc 覆盖风险点. 未进行真机 Via/模拟器人工复验.
