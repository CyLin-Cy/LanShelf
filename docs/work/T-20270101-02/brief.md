# T-20270101-02: 告警条按钮配色调整与原生 title 移除

任务编号: T-20270101-02
基线提交: 16f7321
上级来源: 用户 2027-01-01 授权统筹两份定案计划; `C:\Users\CyLin\Desktop\1.1\整改方案-告警条按钮.md`

## 目标

按桌面定案计划实施告警条按钮整改, 只改颜色与原生 `title` 属性, 不改按钮结构, 尺寸, 顺序, 文案, 告警条高度或关闭语义.

1. `public/app.css`:
   - 在深色 `:root` 新增 `--warn-line:rgba(255,176,32,.55)`; 在 `html[data-theme="light"]` 新增 `--warn-line:rgba(178,106,0,.55)`.
   - `.wbtn` 边框改为 `var(--warn-line)`, 文字改为 `var(--fg)`; 背景保持 `rgba(255,255,255,.04)`.
   - `.wbtn:hover` 文字 `var(--fg)`, 边框 `var(--warn)`.
   - `.wbtn.ghost` 仍透明底, 透明边, 文字 `var(--fg)`.
   - `.wbtn.ghost:hover` 背景 `var(--warn-bg)`, 边框 `var(--warn-bd)`, 文字 `var(--fg)`.
   - `.wbtn:focus-visible` 及 `<=560px` 尺寸规则不变; 不新增 `--warn-btn` / `--warn-btn-hover`.
2. `public/index.html` 的 `spWarnBar` 模板删除两颗按钮的 `title` 属性; 其余属性, 顺序, 文案与 JS 逻辑不变.
3. 补齐真实浏览器测试: 两种主题和桌面/361px 宽度下, 计算样式满足上述规则; hover 与 focus-visible 状态实际生效; 尺寸 70x32 / 78x36, 圆角 8px, 字号 12px, 字重 400, 桌面告警条高度 50px 不变; 两颗按钮均无 `title` 属性. 可扩展现有 `test/configwarn.mjs` 或新增专用套件; 若新增套件, 须登记到 `test/runall.mjs` 与 `test/README.md`.
4. 同步 `docs/current/ARCHITECTURE.md` 的配置类告警条目, 补明按钮文字与边框口径.
5. 写 `docs/work/T-20270101-02/report.md`, 记录改动, 命令, 实际结果与未解决事项.

## 允许修改的文件

- `public/app.css`
- `public/index.html`
- `test/configwarn.mjs`
- 新增的告警按钮专用测试文件, 以及登记所需的 `test/runall.mjs` 与 `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20270101-02/report.md`

## 只读范围

- `C:\Users\CyLin\Desktop\1.1\` 下全部计划, 样板与截图; 保持原样.
- 其余源码, 测试与文档.

## 明确排除的事项

- 不采用 A/B 方案, 不改按钮结构, 尺寸, 顺序, 文案与关闭语义.
- 不改 `spWarnBar` 以外的逻辑, 不改后端与 `/api/config`, 不改 dashboard 或其它分区.
- 不改桌面原件, 不执行 `git commit` / `git push`.

## 已知候选事实

- `[实测]` 2027-01-01 基线 `node test/configwarn.mjs`: 113 通过 / 0 失败; `npm run check:doc`: 6/6.
- `[读码]` 基线 `public/app.css` 的 `.wbtn` 仍用 `--line-hover` / `--fg2` / `--fg3`; 当前没有 `--warn-line`.
- `[读码]` 基线 `public/index.html` 的 `spWarnBar` 两颗按钮仍带定案计划列出的 `title`.

## 验收标准

1. 浅/深主题下 `.wbtn` 与 `.wbtn.ghost` 计算文字色等于当前 `--fg`; `.wbtn` 边框等于 `--warn-line`, ghost 背景与边框透明.
2. hover 后 `.wbtn` 边框等于 `--warn`; ghost hover 为 `--warn-bg` 底, `--warn-bd` 边, `--fg` 字.
3. 桌面 70x32, 窄屏 78x36; 圆角 8px, 字号 12px, 字重 400; 顺序左 ghost 不再提示 / 右 暂不提示; 桌面告警条高度 50px.
4. 两颗按钮都没有 `title` 属性; 文案, `data-warn-dismiss`, `data-warn-id`, ghost 类与关闭语义不变.
5. 焦点外环仍为 2px `--acc`, 偏移 2px.
6. 相关浏览器套件, 文档检查与 `npm run check` 通过.

## 检查命令

- `node test/configwarn.mjs`
- 新增或扩展的样式测试
- `node test/configwarnplus.mjs`
- `npm run check:doc`
- `npm run check`

## 证据要求

- 每项结论标注 `[实测]`, `[读码]` 或 `[推断]`.
- 报告须包含实际执行命令, 通过/失败数量, 关键计算样式值(浅/深, 桌面/361)与改动文件清单.
- 发现冲突先记录证据, 不按旧摘要直接修改.
