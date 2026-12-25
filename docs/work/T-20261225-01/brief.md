# T-20261225-01 任务包

任务编号: T-20261225-01

目标: 解决灯箱字幕菜单 `#vSubMenu` 三项控件(字幕延迟, 字幕位置, 字幕字号)在仅字幕场景下文字贴住外框的问题. 在 `public/app.css` 增加三条规则: C1 `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}`; O1 手机段(视口 <= 720px) `.ov-submenu button{height:44px}`; O2 `.ov-submenu .vhead{padding-bottom:4px}`. 在 `test/selftest.js` 增补对应断言并保留现有全部断言. 不改 HTML/JS/ARIA/服务端.

背景摘要: 2026-12-25 立案并确认 Q1-Q8; 2026-12-26 完成聚焦复核(桌面计划第 11 节), 结论通过. 根因是 `.ov-submenu{width:max-content}` 在仅字幕时按控件自然宽度收缩; 长音轨场景被音轨行撑宽所以正常. 正式方案见 `docs/work/T-20261225-01/plan.md`; 桌面原文在结项时归档到 `docs/archive/2026-12-25-*/`.

允许修改的文件:

- `public/app.css` (仅新增 C1/O1/O2 三条规则与配套注释)
- `test/selftest.js` (仅增补断言与探针, 不改现有断言语义)
- `docs/work/T-20261225-01/**`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md` (仅按需记录界面约束与收口结论)
- `docs/archive/2026-12-25-*/**`, `docs/archive/README.md` (结项归档)
- 桌面 `C:\Users\CyLin\Desktop\12.25\整改方案-灯箱字幕菜单三项控件尺寸调整.md` (仅归档后删除副本)

只读范围: `public/index.html`, `server.js`, `src/**`, `config/**`, `logs/**`, `public/parts.json`, `PROJECT-MAP.md`, `docs/work/T-20261226-01/**`, 桌面 `整改方案-自建播放控制层与移动端手势.md`.

明确排除的事项:

- 不改 `public/index.html` 的 DOM/JS/ARIA/文案; 不改 `.ov-submenu` 的 `width:max-content` 与 `max-width:min(260px,calc(100vw - 24px))`; 不改字号 13px, 分段按钮左右 padding 6px, 桌面行高 32px, 滚动条宽度 8px, 其他菜单手机行高 38px.
- 不把 T-20261226-01(自建播放控制层)的任何改动混入本任务; 两项任务分提交.
- 不引入依赖, 不改服务端接口与数据, 不重启或改动真实 8787 实例.
- 不把测试凭据写入仓库或日志; 设备 Chrome 链路缺 `LS_PASS` 时自动跳过, 不计入本任务通过证据.

已知候选事实 (基线 `a0f0b28`, 实施时按符号名复核):

- [读码] `public/app.css:924-926` `.ov-submenu{width:max-content;max-width:min(260px,calc(100vw - 24px));overflow-y:auto;...}`.
- [读码] `public/app.css:937` `.ov-submenu > *{flex:0 0 auto}`; `:938` `.ov-submenu::-webkit-scrollbar{width:8px}`.
- [读码] `public/app.css:345-350` `.vmenu .vseg` 与 `.vseg>button` 规则; `:295` 桌面 `.vmenu button{height:32px}`; `:312` `.vmenu .vhead{...padding:6px 12px 2px...}`.
- [读码] `public/app.css:1555` `@media (max-width:720px)` 内 `.vmenu button{height:38px}`.
- [读码] `test/selftest.js` 的 `SUB_PROBE` 已有仅字幕无音轨状态; `MENU_PROBE2` 演示了临时给 `#viewer` 加 `show` 与菜单去 `hidden` 的做法; `subRun` 桌面段在 1280x900 运行, 176px 档在 `subRun` 内临时覆盖视口.
- [实测] 2026-12-26 聚焦复核在 1305/721/720/361/176 视口加载真实 `app.css` 加拟定规则: 仅字幕 `.vseg` 168px(176px 视口 132px), 720px 及以下段高 44px, 721px 及以上 32px, `.vhead` padding-bottom 4px. 详见桌面计划第 11 节.
- [实测] 环境: Node v26.15.0, Chrome 159.0.8154.113 位于 `C:\Program Files\Google\Chrome\Application\chrome.exe`, AVD `OnePlus_Ace5` 存在, 当前未运行.

验收标准:

- AC-01 桌面与常见手机宽度下仅字幕 `.vseg` 宽度 >= 160px(目标 168px), 三行同宽, 三格约 56px.
- AC-02 仅字幕 `-0.5s` / `+0.5s` 两侧余量 >= 10px, 面板外宽 <= 260px, 无省略号无裁切(176px 极窄档另行如实记录余量).
- AC-03 字幕/音轨场景无回归: `.vseg` 约 174.7px, 面板约 184.7px, 三格约 58px.
- AC-04 三项分段控件宽度一致, 高度与同面板普通菜单行一致(桌面 32px, 手机 44px).
- AC-05 176px 极窄视口: 面板宽度 <= 176px, `.vseg` <= 132px, 三格文案仍为 `-0.5s` / 复位符号 / `+0.5s`, 无横向溢出.
- AC-06 视口 <= 720px 时 `.ov-submenu` 内所有按钮 44px; 桌面 32px; 其他菜单手机行高保持 38px.
- AC-07 标题与下方控件间距由约 3px 增到约 5px; `.vhead` padding-bottom 4px, 字号 11px, 左右 padding 12px, 读数间距 5px 不变.
- AC-08 不修改 `public/index.html`, JS, ARIA, 服务端, 配置与数据; 无横向溢出, 无控制台异常; 相关回归与门禁全部通过.

检查命令:

- `node test/fwlint.mjs`
- `node test/bomlint.mjs`
- `git diff --check`
- `node test/runall.mjs --tier=quick`
- `node test/runall.mjs --only=doc`
- `node test/runall.mjs --iso --only=selftest`
- `node test/runall.mjs --iso --only=selftest,sbprobe2,mobilecheck,e2e`
- `node test/runall.mjs --iso` (完整隔离全量, 提交前)

证据要求: 结论标 `[实测]`/`[读码]`/`[推断]`/`[文档]`; 实施记录与命令输出落 `docs/work/T-20261225-01/evidence/`; 截图与实测数据落同一目录; 验收结论由独立复核者写入 `verdict.md`.

基线提交: `a0f0b286c23a7d8089c7e638cbff48c378ffba6e` (main, 2026-12-24).
