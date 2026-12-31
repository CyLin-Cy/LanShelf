<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
<!-- 归档说明: 原文来自桌面 12.31 目录, 2027-01-01 归档; 标点已归一为 ASCII, 换行统一为 LF. 实施与验收见 docs/work/T-20261231-02/. -->
# 移除计划:拆掉主页 #cfgWarn 黄条(含 sharp 两条全面移除)

- 日期:2026-12-31
- 状态:已实施并通过独立验收(T-20261231-02,2026-12-31)
- 配套文档:`调整计划-告警迁入设置页分区.md`(folders/users/程序信息三项的新落点;sharp 两条不迁入任何地方)
- 样板参考:`C:\Users\CyLin\Desktop\12.31\样板-告警迁入设置页.html`(告警条形态,按钮与关闭逻辑以调整计划四·A 为准)

## 一,定案

`#cfgWarn` 进行拆开并移除:
- **未安装 sharp(长说明)→ 全面移除**,不进 Sharp 分区,不迁入其他位置,文案与提示一起删掉.
- **SHARP_DISABLE 已设置 → 全面移除**,同上.
- folders.json 损坏 → 设置页"共享文件夹"告警态(标题告警色 + 内联告警条)+ 主页空态区分(见调整计划 B,E).
- users.json 损坏 → 设置页"用户与账号"告警态(标题告警色 + 内联告警条)(见调整计划 C).
- 程序目录不可写 → 设置页"程序信息"展示数据目录与可写性,不放横幅;托盘提示本期做(见调整计划 D).
- 主页不再有全局黄条.

> 边界:Sharp 面板现有的短诊断 `sharpError`(`SHARP_DISABLE 已设置(当作没装)` / `找不到 sharp(已试: ...)` / 初始化错误)与标题告警三角**保持原样不动**;本次只删 `/api/config` 的 `warnings` 两句长文案与主页黄条.主页从此不再提示 sharp 未安装/被禁用(已定案接受);托盘气泡中的 sharp 两条也随之消失(按定案接受).

## 二,现状清单(要删/要改的位置)

### 前端(public/index.html)
1. DOM:`<div id="cfgWarn" class="warn cfgwarn" role="status" hidden></div>` - `index.html:186`.
2. 函数:`showConfigWarning(cfg)` - `index.html:25634-25650`(含 `cfg.warnings` 消费与 `configBroken` 兜底拼接;其上方 25631-25633 的文档注释随函数一起删).
3. 调用点:`bootShared()` 里 `showConfigWarning(state.cfg);` - `index.html:26047`.
4. 相关注释:`index.html:26063-26064`("真正的故障提示不在这里 -- 那是 showConfigWarning()")需改写/删除.
5. `public/parts.json:261` 的 `"showConfigWarning": "home"` 条目删除.
6. 主页空态(`index.html:3876-3894`)按调整计划 E 改造,不再依赖黄条解释损坏.
7. Sharp 面板(`index.html:18317-18351`)与读数行(`index.html:18241-18243`)**不改**.
8. 新告警条(调整计划四·A)不绑定 Esc;按钮文案为左"不再提示"(弱化),右"暂不提示",不使用"本次关闭".

### 样式(public/app.css)
1. `.cfgwarn{...}` - `app.css:761-762` 整条删除;`app.css:763-765` 关于 `#cfgWarn` 空黄条的注释随规则一起删.
2. `app.css:491-493` 注释里提到 "和顶部那条黄条(#cfgWarn)分工不同" 需改写(.toast 的分工说明可保留语义但不再引用 #cfgWarn).
3. `[hidden]{display:none !important}`(`app.css:766`)是全局规则,**保留**(其他元素也在用).
4. 全局 `.warn`(`app.css:755-758`):**保留,不删**.实测仍有使用者:`class="tag warn"` 的标签(`index.html:15668, 15709, 15722` 等)依赖它;新告警条用独立 `.warnbar` 类,不复用 `.warn`.
5. 新增 `.warnbar / .wbtn / .wbtn.ghost` 样式按调整计划四·A(含 ≤560px 换行与 `prefers-reduced-motion`).
6. 注释清理(可选):`app.css:288, 3406, 3797, 4524` 仍把全局 `.warn` 描述为"配置文件损坏的横幅/黄条";`.warn` 规则保留后这些注释已不准确,建议顺手改述为 `.tag.warn` 的防污染说明,不改也不影响行为.

### 服务端(src/routes/config.js)
1. `warnings` 数组组装整段删除:`config.js:57-74`(含 sharp 两条:未安装 sharp 长说明,`SHARP_DISABLE` 提示).
2. 响应字段 `warnings,` 删除:`config.js:101`.
3. `configBroken` 字段:`config.js:93`.仍被调整计划用于分区告警态,**保留但改为仅管理员返回**(`adm.ok` 时给,非管理员不给).
4. `dataDir` / `appDirWritable`(`config.js:95-96`):保留,供设置页"程序信息"展示;按权限门控制非管理员不返回路径.
5. 顶部注释(`config.js:11-23`)里关于 warnings 的说明同步删改;另 `config.js:32` 的路由 `note` 文本含 `warnings`,`config.js:57` 注释写着"需要在页面上提示的问题(顶部的黄条)",`config.js:92` 注释写着"哪些配置文件是坏的(老字段,前端仍兼容)"(分级后语义已变,改为"仅管理员视角返回,设置页分区告警态用"),三处一并删改.
6. `server.js` 中 `DATA_DIR_RELOCATED` / `APP_DIR_WRITABLE` 常量与启动日志(`server.js:195, 9688-9691`)**保留**,它们不属于 #cfgWarn.
7. `server.js` 的 `sharpError` / `detectSharp()` / `resetSharp()` **保留**(Sharp 面板短诊断仍在用).

### 托盘(tray.ps1,本期必改)
1. `Get-ConfigSummary` 删除 `foreach ($w in @($res.data.warnings)) { ... }`(`tray.ps1:256`),改为从 `$res.data.configBroken` 派生 folders/users 两条提示(文案与调整计划 B.1 / C.1 一致);`$res.data.configBroken` 缺失时不派生,不把缺失当损坏.
2. 程序目录不可写:保留现有 `RootWritable` 自算的 Notes 行(`tray.ps1:265-267`),附响应里的 `$res.data.dataDir` 位置;不再依赖 `warnings`.
3. 托盘带本地令牌,`/api/config` 的 `configBroken` / `dataDir` 对它仍返回,无需新增接口或字段.
4. sharp 两条不再进入托盘气泡(按定案接受).

### 文档与测试
1. `docs/overview-homepage-controls.svg:80,747`:该文件当前仓库里不存在(只在 `docs/work/T-20261231-01/report.md` 中记为其它进程的未跟踪产物).动手前先确认它是否仍然存在:存在才改,不存在则从本清单移除;`docs/work` 历史记录不改.
2. `test/定案-界面用词标准化-2026-11-14.md:87,117`:**不改**,保留为历史资料;验收 grep 排除该文件(与第 8 条一致).
3. `test/q06routes.mjs`:
   - `2677, 2702, 2718, 2724, 2730`:改写/删除对 `/api/config.warnings` 的断言,改为断言管理员才拿到 `configBroken`,非管理员拿不到;
   - `2678, 2725`:同时断言 `configBroken`,随分级断言一并改写;
   - `2677`(`adm.ok=false` fixture)还断言 `dataDir`/`appDirWritable` 存在,改为断言非管理员拿不到;管理员 fixture(`2702`)保留可写性断言.
4. `test/selftest.js:174`:fixture 里的 `warnings: []` 清理.
5. `test/admcheck.mjs:313-337`:`warnNew` 逐字断言旧黄条 5 条文案(含 sharp 两条),`warnPair` 断言两条损坏文案在服务端与前端兜底各出现一次;删 `warnings` 后必红.改写为:断言 `warnings` 字段不存在,旧 5 条文案不再出现,并按调整计划补 `configBroken` / `dataDir` 分级断言.`admcheck.mjs:255` 注释提及"config.js 顶部黄条",可一并改述.
6. `test/setcheck.mjs:6737-6739`:正则断言 `index.html` 里仍有旧的两条兜底黄条文案;删除该断言或改为断言旧文案不存在.
7. `PROJECT-MAP.md:190` 仍把 `showConfigWarning` 列在 boot 函数里:删函数后重跑 `tools/dev/gen-map.mjs` 刷新(生成索引不手改);`public/parts.json` 用 `node tools/dev/parts.mjs` 重新生成.
8. 历史资料不改,验收 grep 明确排除:`test/备份-appcss-2026-12-10-撤网格封顶前.css`,`test/备份-appcss-2026-12-11-改T模型前.css`(含 `.cfgwarn` / `#cfgWarn` 副本),`test/定案-界面用词标准化-2026-11-14.md`,`docs/work/**`(如 `T-20261216-11/brief.md`,`T-20261218-10/analysis.md` 提到 `showConfigWarning`),`docs/archive/**`,`test/archive/**`,`test-manual/**`,`backup/**`.
9. 当前文档:`docs/current/ARCHITECTURE.md:44`("B1 顶部黄条...断言")与 `docs/current/CONFLICTS.md:157`("warnings 顺序与可变旗标时序")在删除后成为过时描述,按文档规矩标注或更新.
10. 全仓 grep `cfgWarn` / `showConfigWarning` / `cfgwarn` / `configBroken` / `warnings` 确认无遗漏(含测试与注释,排除第 8 条历史资料);再 grep "未安装 sharp""SHARP_DISABLE 已设置"确认两句长文案只余历史资料中的废止标注.注意 `server.js:6474` 的 `sharpError = 'SHARP_DISABLE 已设置(当作没装)'` 是保留的短诊断,不属于长文案.
11. 设置页新增内容按调整计划补测试断言(含告警条按钮文案/顺序,关闭与复发重置,`localStorage` key `fb-sp-warn-dismiss-v1`,告警条容器为 `role="note"` 且无 `aria-live`);跑 `node test/runall.mjs --tier=quick` 与相关 `--only=settings`.
12. 托盘:`tray.ps1` 不再引用 `warnings`;folders/users 损坏时启动/重启气泡仍出对应提示;程序目录不可写时附数据目录位置;纳入冒烟检查.

## 三,实施顺序建议

1. 先做调整计划 A~F(告警条组件,folders/users 分区告警态,程序信息两行,主页空态,服务端分级,托盘派生提示).
2. 再删 #cfgWarn 与 `warnings`(本计划二),sharp 两句随之彻底消失.
3. 清理文档/测试/parts.json.
4. 全量回归.

## 四,风险与注意事项

- **不能只删不补**:`folders.json` 损坏时本机管理员原本靠黄条才知道,删后必须由主页空态 + 设置页分区告警态承接,否则会被误认为"尚未添加文件夹".
- **sharp 提示真空(已接受)**:删后主页与设置页都不会再出现"未安装 sharp / SHARP_DISABLE"两句说明;Sharp 面板只剩原有的短诊断与告警三角.普通用户与管理员若需要安装指引,只能看 Sharp 面板现有信息或文档.
- **分级在服务端**:只删前端元素而不改 `/api/config`,普通用户仍能从响应里拿到 DATA_DIR 路径与配置文件名,等于只解决了观感.
- **托盘不能再读 warnings**:`tray.ps1:256` 是 `warnings` 唯一的外部消费方;不同步改为从 `configBroken` 派生,删 `warnings` 后托盘启动/重启气泡不再提示 folders.json / users.json 损坏(sharp 两条按定案接受).
- **关闭逻辑**:必须实现复发重置(状态恢复健康即清关闭记录),否则"不再提示"会永久屏蔽故障告警;`localStorage` 读写要 `try/catch`.
- **远程管理员**:`viaLocal=false`,按定案不显示本机管理员标语;需确认远程管理员在 usersBroken 时的可达性(已被 fail closed 挡住).
- **历史文案**:`定案-界面用词标准化-2026-11-14.md` 是历史记录,建议标注废止而不是改写原文.
- **测试断言遗漏**:除 q06routes 外,`test/admcheck.mjs:313-337` 与 `test/setcheck.mjs:6737-6739` 各有旧黄条文案的逐字断言,不同步改写会直接变红.
- **测试夹具**:q06routes 的 config 断言(含 2678/2725 与 2677 的 dataDir 断言)与 selftest fixture 同步改,避免单测红.
- **生成索引**:`PROJECT-MAP.md` 由生成器重跑刷新,不手改;`public/parts.json` 同步重生成.

## 五,验收标准

1. 全仓搜不到 `cfgWarn` / `showConfigWarning` / `.cfgwarn`(排除历史资料:`test/备份-appcss-*.css`,`test/定案-界面用词标准化-2026-11-14.md`,`docs/work/**`,`docs/archive/**`,`test/archive/**`,`backup/**`);也搜不到"未安装 sharp, 图片缩略图正由 Windows 自带引擎生成"与"SHARP_DISABLE 已设置, 图片缩略图强制使用 Windows 自带引擎"两句长文案(除历史资料;`server.js:6474` 的 `sharpError` 短诊断保留).
2. 主页无任何全局黄条;正常部署无空节点,无占位高度.
3. `/api/config` 对普通内容访问者与远程管理员不返回 `warnings`,`configBroken`,`dataDir`,`appDirWritable`;对本机管理员返回 `configBroken`,`dataDir`,`appDirWritable`;所有内容访问者都返回不含路径/文件名的布尔 `foldersBroken`.
4. folders 损坏,users 损坏,程序目录不可写三类分别在新落点可见,见调整计划验收;sharp 两条不再出现于任何界面.
5. 相关测试全部通过.
6. 托盘:folders.json / users.json 损坏时,启动/重启气泡仍分别给出对应提示(取自 `configBroken`);程序目录不可写时附数据目录位置;sharp 两条不再出现在气泡;`tray.ps1` 不再引用 `warnings`.
7. `test/admcheck.mjs`,`test/setcheck.mjs`,`test/q06routes.mjs`,`test/selftest.js` 中的旧黄条 / `warnings` 断言已改写,quick 档与相关 settings 测试全绿.
8. `public/parts.json` 与 `PROJECT-MAP.md` 已重新生成,均不含 `showConfigWarning`.
9. 全局 `.warn` 基础规则保留(`class="tag warn"` 仍在使用),只删 `.cfgwarn`;`/api/config` 响应不含 `warnings`,`config.js` 的头部注释,`note` 与 57 行注释均无 `warnings` 残留.

## 六,管理者落码定案(2026-12-31,T-20261231-02)

1. 已按 T-20261231-02 完成产品,测试,当前契约与生成索引改动;任务包在仓库 `docs/work/T-20261231-02/`.
2. `/api/config` 对普通内容访问者与远程管理员不返回 `warnings`,`configBroken`,`dataDir`,`appDirWritable`;对本机管理员返回 `configBroken`,`dataDir`,`appDirWritable`;所有内容访问者拿到不含路径的布尔 `foldersBroken`,仅用于主页空态区分损坏与健康为空.
3. 主页在 `/api/roots` 保存成功后重新拉取配置并更新空态(主页内嵌设置页场景);独立设置页返回主页时重新加载.
4. `暂不提示` 用纯内存 Set,每次进入对应分区(`spShowSec`)清除,刷新也清除;`不再提示` 写 `localStorage['fb-sp-warn-dismiss-v1']`;只有收到 `configBroken.folders/users` 均为布尔的成功响应才清理已恢复项的关闭记录.
5. 托盘 `Get-ConfigSummary` 从 `configBroken` 派生 folders/users 提示;程序目录不可写提示改为 `程序目录不可写(日志已放到用户目录; 数据目录: <dataDir>)`;`tray.ps1` 不再引用 `warnings`.
6. 校准两处服务端用户可见文案:`sendConfigBroken` 错误页的 users.json 修复指引改为"新增或修改一个账号以重建该文件";folders 损坏启动日志的修复指引改为"在设置页的\"共享文件夹\"中重新添加文件夹以修复".
7. 历史资料(含 `test-manual/**`)不改;测试中的旧文案字符串仅作为反向断言存在,不属于界面或注释残留.`server.js` 的 `sharpError` 短诊断保留.
