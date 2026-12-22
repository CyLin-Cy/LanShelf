# T-20261222-02 字幕样式默认值与字色调色板

任务编号: T-20261222-02

目标:

1. 按桌面计划 `C:/Users/CyLin/Desktop/12.22/LanShelf-字幕样式默认值与字色调色板-计划-2026-12-22.md` 正式实施字幕样式默认值与字色调色板改动.
2. 默认值改为 `bg:0`, `edge:'thin'`, `color:'#ffffff'`, `weight:400`.
3. 文字边缘扩展为五档: 无 / 细描边 / 柔阴影 / 描边+阴影 / 强阴影.
4. 字色改为 10 档预设加自定义调色浮层: 2D 饱和度/明度色域板, 色相滑杆, 可编辑 HEX, 最近使用行.
5. 保留灯箱生效路径与设置页真实视频预览, 不新增服务端接口或网络请求.
6. 新增聚焦的浏览器回归测试 `test/cuecheck.mjs`, 登记到 `test/runall.mjs` 并更新 `test/README.md`.
7. 独立验收 `[PASS]` 后按明确路径本地提交, 不推送.

背景摘要:

- 仓库: `E:/LanShelf`, 分支 `main`, 基线提交 `c96d8eb5dc722fd42487bff227871f226093b8fd`, 版本 `1.12.0`, 工作区干净.
- 设计已由甲方逐项确认, 计划文档是设计事实源. 桌面样板 `C:/Users/CyLin/Desktop/12.22/LanShelf-字色样板-2026-12-22.html` 仅作参考, 不得把样板调试区, 内嵌预览媒体或主题/宽度切换条带入产品.
- 甲方已允许修改 `public/parts.json` 与限定范围内的测试文件, 并同意新增一套聚焦的浏览器回归测试.
- 甲方已确认验收环境具备, 允许自行配置测试账户, 凭据只登记在全局 `~/.dsh/AGENTS.md`, 脚本从环境变量读取.
- 甲方已允许验收通过后本地提交; `git push` 未授权.

允许修改的文件:

- `public/index.html`
- `public/app.css`
- `public/parts.json` (用 `node tools/dev/parts.mjs` 重新生成)
- `test/cuecheck.mjs` (新增)
- `test/runall.mjs` (登记套件与分组)
- `test/README.md` (补充套件说明)
- 既有测试文件, 仅限与新计划直接冲突的断言; 每处修改须在 `report.md` 说明对应计划条款, 不得删除或放宽无关断言.
- `docs/work/T-20261222-02/brief.md`, `status.md`, `report.md`, `verdict.md`

只读范围:

- `AGENTS.md`, `docs/current/`, `test/README.md`, 桌面计划与样板, 其余仓库文件与桌面文件.
- `server.js`, `src/`, 其他 `public` 资源, 配置与数据文件.

明确排除的事项:

- 不修改 `server.js`, `src/`, 其他 `public` 资源, 配置与数据文件.
- 不做字体选择, 字号/位置重复入口, 字色透明度, 吸管/HSV 面板/颜色模型切换/对比度面板/库色板/收藏夹, 跨设备同步, 按片样式.
- 不保留样板调试区, 内嵌预览媒体, 顶部主题/宽度切换条.
- 不修改其他设置分区或全局主题.
- 不执行 `git push`, 不使用 `git add -A`, 不提交或覆盖他人改动.
- 不在仓库, 脚本, 文档, 日志或截图中写入测试账号或口令.

已知候选事实:

- `CUE_STYLE_DEF` 当前为 `{ bg: 75, edge: 'soft', color: 'white', weight: 400 }`, `CUE_COLORS` 为四个旧标识符, `CUE_EDGE` 当前为四档; 相关逻辑在 `public/index.html` 的 `CUE_STYLE_DEF`, `CUE_STYLE_KEYS`, `CUE_COLORS`, `CUE_EDGE`, `cueStyle`, `applyCueStyle`, `saveCueStyle`, `syncCueUI`, `spResetBtn` 等符号附近. [读码]
- 静态 `#spCue` 分区在 `public/index.html` 中; `public/app.css` 的 `#viewer` 兜底变量为 `--cue-bg:rgba(0,0,0,.75)` 与 soft 阴影, `.sp-prev video` 已有 `--cue-font-size:100%`, `.sp-swatches` 与 `.sp-seg` 规则在设置页样式区. [读码]
- `public/index.html` 当前为 CRLF 换行, 裸 LF 为 0; `public/app.css` 当前为 LF 换行. 修改后须保持无 BOM 并符合 `bomlint`, `fwlint` 与 `git diff --check`. [读码]
- `partlint` 要求 `public/index.html` 主脚本中每个顶层函数都在 `public/parts.json` 中有合法归属, 生成器为 `tools/dev/parts.mjs`; 该套件在 doc 分组中运行. [读码]
- `setcheck` 是 shape 套件, 读取 `public/index.html` 与 `public/app.css` 的字面量和几何断言; 修改界面后须按其要求运行. [读码]
- 既有测试未直接覆盖字幕默认值, 旧标识符迁移与最近使用; 计划第 2.4 节已记录. [文档]
- 桌面样板 headless Chrome 综合断言 32 通过 / 0 失败, 但真实模拟器触摸拖动, 输入法, 真实字体渲染尚未验证. [文档]
- 计划第 8 节 12 项甲方确认均已完成, 无待定设计项. [文档]

验收标准:

1. 新浏览器配置下, 设置页显示背板 0%, 文字边缘细描边, 字色 `#ffffff` (白色预设选中, 自定义色块为白色), 粗细常规, `[恢复默认]` 置灰.
2. 未进入设置页直接打开灯箱播放带字幕视频时, 使用透明背板, 细描边, 白色, 常规字重.
3. 旧存档 `white/yellow/cyan/gray` 分别迁移为 `#ffffff/#ffe066/#d9f0ff/#e8e8e8`, 预览与灯箱生效且不报错; 旧默认值 75/soft 保持原样, 不强制迁移.
4. 10 个预设按红 `#ff0000`, 橙 `#ff8c00`, 黄 `#fdd835`, 绿 `#adff2f`, 青 `#00ced1`, 蓝 `#1e90ff`, 紫 `#8a2be2`, 粉 `#ffc0cb`, 白 `#ffffff`, 灰 `#808080` 顺序排列并切换生效; 预设中无黑色; 调色浮层打开时点击预设不关闭浮层且同步浮层控件; 手机档 5 列两行 5+5 且与自定义入口同排不溢出; 旧 yellow/cyan/gray 迁移出的历史色值不匹配新预设但颜色保持.
5. 自定义调色: 点击带 `+` 色块打开圆角浮层; 2D 色域板拖动, 色相滑杆, 十六进制输入均实时更新预览与灯箱; 色域板松手/色相 change/十六进制 change 写入 localStorage; 刷新保持; 自定义非预设色时 10 个预设均不选中; 非法十六进制不改颜色且失焦回退; 色域板方向键左右改饱和度/上下改明度, 默认步进 2, Shift 步进 10; 纯黑可选; 色域板 1px 边框无彩色渗边; 手柄贴边完整显示.
6. 最近使用: 空列表隐藏; 最多 6 个, 最新在前, 去重; 仅记录自定义非预设色提交, 不记录实时中间值, 10 档预设, 旧存档迁移或恢复默认; 点击最近色应用并置顶且浮层保持打开; 刷新保留; `[恢复默认]` 不清空; 损坏/重复/预设/非法存储读取过滤; 调试区 `清空最近使用` 可用.
7. 文字边缘五档 无 / 细描边 / 柔阴影 / 描边+阴影 / 强阴影 切换时预览 text-shadow 实时变化; `combo` 为 `thin + soft` 合并的精确值; 默认细描边; 手机档五档文案不裁切不换行; 预览字号固定 100% 不与灯箱字号联动; 背板拖到 0% 与文字边缘选细描边时预览正确; 改回其他值时 `[恢复默认]` 实时解除置灰, 调回默认重新置灰.
8. `[恢复默认]` 确认文案为 `背板 / 字色 / 文字边缘 / 粗细 四项全部回到默认`; 确认后四项回到新默认, 自定义色块回到 `#ffffff`, 浮层关闭, 最近使用不清空, 提醒与广播文案协调.
9. 预览三场景 暗 / 亮 / 明暗交界 字幕渲染正常, 无闪烁, 无预览资源缺失误报.
10. 键盘可达: Tab 可聚焦预设, 自定义色块与浮层内各控件, 焦点可见; 空格/回车可操作按钮; Esc 关闭浮层并把焦点还给触发按钮; 点击浮层外部可关闭.
11. 无控制台报错; 不新增网络请求; 不新增服务端接口.
12. 仅修改允许范围内的文件; 不改变其他分区与全局主题; 旧断言变更仅限与新计划直接冲突项并有说明.
13. 新增 `test/cuecheck.mjs` 并通过, 覆盖核心默认值, 迁移, 预设, 自定义调色, 最近使用, 五档边缘, 恢复默认与窄视口布局; 在 `test/runall.mjs` 默认档登记并纳入 `ui` 分组, `test/README.md` 有说明.
14. 真实模拟器 OnePlus_Ace5 上 Via/Chrome 经局域网 IP 按两道登录墙流程验收: 底部调色面板不溢出, 触摸色域板与色相滑杆可操作, 五档文案与 5+5 布局正常.
15. 自动检查通过: `node test/runall.mjs --only=doc`, `node test/fwlint.mjs`, `node test/bomlint.mjs`, `git diff --check`, `partlint`, `sputilcheck`, `syncaliascheck`, `syncgatecheck`, `syncwiringcheck`, `dpcheck`, `cuecheck`, `setcheck`, `e2e`, `selftest`, `q07behavior`, `q07stores`, `q07syncfail`; 如进入发版流程再跑 `node tools/dev/gate.mjs --full`.

检查命令:

```text
node tools/dev/parts.mjs
node test/runall.mjs --only=doc
node test/fwlint.mjs
node test/bomlint.mjs
node test/partlint.mjs
node test/sputilcheck.mjs
node test/syncaliascheck.mjs
node test/syncgatecheck.mjs
node test/syncwiringcheck.mjs
node test/dpcheck.mjs
node test/cuecheck.mjs
node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck
git diff --check
```

证据要求:

- 结论标注 `[实测]` / `[读码]` / `[推断]` / `[文档]`.
- 实施者写 `docs/work/T-20261222-02/report.md`, 记录改动文件, 关键实现决策, 实际执行命令与结果, 旧断言调整理由, 未解决事项.
- 验收者只读产品文件, 独立复核并写 `docs/work/T-20261222-02/verdict.md`, 结论仅使用 `[PASS]` / `[RETURN]` / `[STOP]`.
- 测试输出与截图落 `test/` 或 `test-manual/`, 不留桌面.

基线提交或基线哈希: `c96d8eb5dc722fd42487bff227871f226093b8fd`
