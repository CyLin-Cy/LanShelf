# T-20261227-01 任务包

任务编号: T-20261227-01
任务名称: 视频字幕位置, 大小与自绘字幕层
基线提交: d30729d (T-20261226-03 / T-20261226-04 / 桌面 12.26 归档改动在工作区, 未提交)
负责人: lead (全局管理, 实施与集成)
独立复核者: t0127-reviewer (只读复核, 只写 verdict.md)

## 目标

按已定轨的桌面计划 (docs/work/T-20261227-01/plan.md, 即 C:\Users\CyLin\Desktop\12.27\T-20261227-01 视频字幕位置, 大小与自绘字幕层-计划文案.md 的原文) 实施:

1. 自绘字幕层: 自建视频模式保留原生 `<track>` 解析, 视觉改由 `#viewer` 内 `#vSubLayer`/`.vsub-block` DOM 浮层绘制; 原生 cue 停用 (`track.mode='hidden'`) 并以 `#viewer.pc-custom video::-webkit-media-text-track-*{display:none}` 作 S11 兜底; 原生回退模式与设置页 `#spPrev` 保持原生 `::cue`.
2. 字幕位置: 底边百分比 0%-100%, 每档 5%, 默认 0%, 读数直接显示 `0%`; 参照画面内容矩形 `contentRect` (不含 contain 黑边); 固定安全区 B/T 只读布局矩形, 底栏/顶栏/鼠标显隐不再触发位置变化; 菜单 `[ ↓ | ↺ | ↑ ]` 仅自建模式显示.
3. 字幕大小: 弃用小/中/大与 `fb-sub-font`; 标题"字幕大小", 读数 x% (默认 100, 范围 50-300, 每档 10), 三格 `[ - | ↺ | + ]`; `fontPx = min(stageW, stageH) * 5% * (x / 100)`, 行高 1.222; 新全局键 `fb-sub-font-size`; 不读取/不迁移旧值.
4. S7 原生回退模式: 字幕菜单隐藏整个位置行 (不输出标题/按钮/读数/占位), 保留轨切换, 延迟与大小行; 不改写不清空已存 `p`; 不保留旧上移.
5. S8 白名单富文本: 用 `cue.getCueAsHTML()` 的受限 DocumentFragment 渲染, 保留换行与 `<b>/<i>/<u>/嵌套`, `<c>/<v>/<lang>/<ruby>` 惰性保留; 禁止 `innerHTML=cue.text`; 不可用/抛错回退 `textContent`; 不承诺 ASS 样式.
6. 取消所有旧值迁移: 位置 `fb-vsub:<rel>` 存 `{t,o,p}`, 旧 `n` 不读取; 旧 `fb-sub-font` 不读取.
7. 更新测试与当前契约文档, 建立证据并完成独立复核; 未经用户明确要求不 git commit / git push.

## 允许修改的文件

- `public/index.html`
- `public/app.css`
- `public/parts.json` (由 `node tools/dev/parts.mjs` 重新生成)
- `test/playercontrols.mjs`, `test/playerstage.mjs`, `test/selftest.js`, `test/subtitlepos.mjs` (新增)
- `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`
- `docs/work/T-20261227-01/**`

## 只读范围

- `server.js`, `src/**`, `config/**`, `public/parts.json` 以外的发布/构建脚本, `public/playmodes.mjs`, `test/playdecode.mjs`, `test/e2e.mjs`, `test/cssvar.mjs`, `test/mobilecheck.mjs`, `test/mobmenu.mjs` 等既有套件逻辑 (只运行不改).
- T-20261226-03 / T-20261226-04 既有已通过的工作区改动.
- 桌面计划原文只读, 不改.

## 明确排除的事项

- 不做旧版本/旧字段迁移 (内部开发阶段, 尚无基础版).
- 不改服务端, 不引入外部依赖, 不引入 libass-wasm, 不重做 ASS/SSA 专用样式.
- 不改变原生回退模式的字幕渲染路径与控件.
- 不执行 git commit / push.

## 已知候选事实

- 计划 (docs/work/T-20261227-01/plan.md) S0-S12 全部确认; S10 contentRect 参照, S11 原生字幕容器隐藏兜底, S12 字幕大小百分比.
- 录屏实测底栏约 4.8s 退场时字幕下移 190px (2560x1440, 13.2%); 原生 VTTCue.line 顶边锚定且 lineAlign 无效.
- 现有旧模型: `cueLiftLine`/`getLiftPx`/`refreshLift`/`applySubStyle`/`resetCuePosition`/`applyRestingCue`, `SUB_LINE_*`, `SUB_FONT_PRESETS`, `fb-sub-font`.

## 验收标准

- `subtitlepos`: 三行菜单与读数; 位置/大小步进边界复位; 自绘层 contentRect 几何 (16:9 无黑边与竖屏留黑边, 底栏显隐 0px); 白名单富文本与 XSS 不执行; 存储与不迁移; 原生回退隐藏位置行且 p 不变.
- `playercontrols` 142/0, `playerstage` 191/0, `selftest` 288/0, `playmodes` 334/0, `playdecode` 35/0, `e2e` 34/0, `cssvar` 8/0 及更广回归.
- 静态: fwlint 零全角, bomlint 无 BOM, commentlint 0 违规, partlint 3 项 0 违规, `runall --only=doc` 6/6, `git diff --check` 0.
- 独立复核 verdict.md [PASS].

## 检查命令

- `node test/subtitlepos.mjs`
- `node test/playercontrols.mjs`
- `node test/playerstage.mjs`
- `node test/selftest.js`
- `node test/playmodes.mjs`
- `node test/runall.mjs --iso --only=subtitlepos,playercontrols,playerstage,playmodes,playdecode,selftest,e2e,cssvar,mobilecheck,mobmenu`
- `node test/runall.mjs --iso` (完整)
- `node test/fwlint.mjs` / `bomlint.mjs` / `commentlint.mjs` / `partlint.mjs` / `node test/runall.mjs --only=doc` / `git diff --check`

## 证据要求

- 每项实测结果写进 `docs/work/T-20261227-01/report.md` 与 `evidence/*.log`; 注明时间与命令; 未实测项标 `[推断]` 或残余.
- 独立复核结论只写入 `docs/work/T-20261227-01/verdict.md`.
