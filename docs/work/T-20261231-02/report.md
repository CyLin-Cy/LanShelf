# T-20261231-02 report

任务编号: T-20261231-02
负责人: lead
日期: 2026-12-31
基线: 0291d59 (开始时工作区干净)

## 1. 交付范围

按桌面两份计划同时实施:
- 调整计划: folders.json / users.json 损坏态迁入设置页对应分区; 主页空态区分损坏与健康为空; 程序目录不可写改为程序信息只读信息行; 托盘从 configBroken 派生提示.
- 移除计划: 删除主页 #cfgWarn, showConfigWarning, .cfgwarn, /api/config 的 warnings 与 sharp 两条长文案; 保留 sharpError 短诊断与全局 .warn (tag.warn 仍在用).

## 2. 落码前四项阻断的定案与实现

1. 主页刷新: 当前主页与设置页是两个文档. 设置页保存后 spLoadConfig 重拉 full 配置并重画; 点 [#spBack] 回主页走 location.replace('/') 整页重载, 主页自然重拉配置. 浏览器后退命中 bfcache 时, 主页 pageshow.persisted 分支调用 spRefreshHomeConfig() 重拉 /api/config 更新 state.cfg, 虚拟根且无搜索词时 load('') 重画.
2. 损坏空态分级: /api/config 对所有内容访问者返回不含路径/文件名的布尔 foldersBroken; configBroken / dataDir / appDirWritable 只对 adm.ok && adm.viaLocal 的本机管理员返回; 远程管理员与普通用户均拿不到. warnings 删除.
3. 暂不提示: 纯内存 SP.warnOnce Set, 不写 sessionStorage/localStorage; spShowSec 每次进入 folders/users 分区清除对应 id 的 once; 同一分区内重画保持隐藏; 刷新页面内存清空.
4. 复发重置: spWarnReconcile 只在 configBroken 为对象且 folders/users 均为布尔时清理已恢复项的 once 与 localStorage; spLoadConfig 捕获 403/401 后仅在确实拿到新响应时调用归一, 兜底旧 cfg 或 {} 不清理. 主页 bootShared 与 spLoadConfig 共用.

## 3. 主要改动

产品:
- public/index.html: 删除 #cfgWarn 与 showConfigWarning; 新增 SP_WARN_* 状态与 spWarnStore/spWarnState/spWarnBar/spWarnSync/spWarnReconcile/spWarnDismiss/spWarnEnter/spRefreshHomeConfig; folders/users 分区告警条与标题/导航告警色; 主页空态三态; 程序信息数据目录/程序目录两行; spShowSec/spLoadConfig/bootShared/pageshow 接线.
- public/app.css: 删除 .cfgwarn 及旧黄条注释; 新增 .warnbar/.wbtn 与 sec-warn/nav-warn/.sp-path 样式; 保留 .warn 基础规则; 改写旧 .warn 横幅注释.
- src/routes/config.js: 删除 warnings 组装与响应字段; 新增 foldersBroken; configBroken/dataDir/appDirWritable 改为本机管理员条件返回; 同步头部注释与路由 note.
- tray.ps1: Get-ConfigSummary 从 configBroken 派生两条损坏提示; 程序目录不可写提示附 dataDir; 全文无 warnings 字面; 保留 UTF-8 BOM.
- server.js: 同步 folders 损坏日志与 users.json 损坏错误页的修复指引 (不改功能).
- public/parts.json 与 PROJECT-MAP.md: 由 tools/dev/parts.mjs 与 tools/dev/gen-map.mjs 重新生成 (顶层函数 771, home 89 / set 364 / both 318).

测试:
- test/configwarn.mjs 新增 (731 行, 自起临时 server.js + headless Chrome, 113 断言); test/runall.mjs 登记 configwarn 并加入 ui / settings 分组.
- test/q06routes.mjs: /api/config 分级与 foldersBroken 断言, 删除 warnings/sharp 旧断言.
- test/admcheck.mjs: 旧黄条文案反向断言 + 新告警文案断言.
- test/setcheck.mjs: 旧兜底文案反向断言 + 新文案正向断言.
- test/selftest.js: fixture 去 warnings, 加 foldersBroken.
- test/trayhealthcheck.mjs: 新增 14 条 Get-ConfigSummary 派生/缺失/dataDir/旧 warnings 忽略断言, 加 warnings 静态断言.

文档:
- docs/current/ARCHITECTURE.md: 删除旧黄条/warnings 过时描述, 新增配置类告警契约条.
- docs/current/CONFLICTS.md: C-30 中旧 warnings 时序描述改为 foldersBroken/configBroken 分级描述.
- 历史资料 (test/备份-appcss-*.css, test/定案-界面用词标准化-2026-11-14.md, docs/work/**, docs/archive/**, test/archive/**, test-manual/**, backup/**) 未改, 验收排除.
- 桌面两份计划与交互样板已归档至 docs/archive/2026-12-31-config-warning/ (historical 标记, ASCII 标点, manifest.json 哈希清单), 归档后删除桌面目录; brief.md 的上级来源已标注归档路径.

## 4. 实测证据

| 检查 | 结果 | 备注 |
| --- | --- | --- |
| node --check server.js / src/routes/config.js | exit 0 | 语法 |
| node test/q06routes.mjs | 1077 通过 / 0 失败 | 最终代码复跑 |
| node test/admcheck.mjs | 67 通过 / 0 失败 | 最终代码复跑 |
| node test/configwarn.mjs | 113 通过 / 0 失败 | 最终代码复跑 |
| node test/trayhealthcheck.mjs | 190 通过 / 0 失败 | 含真托盘段 |
| node test/selftest.js | 289 通过 / 0 失败 | 缩略图版式 |
| node test/runall.mjs --only=settings | 11/11 通过, 失败 0 | 7m45s; 非 iso 参数, 自起实例套件各自隔离 |
| node test/runall.mjs --iso --only=ui | 29 通过 / 1 跳过 / 0 失败, exit 0 | 20m34s; p1check 因无 LS_PASS 跳过; setcheck 669/0, e2e 34/0, configwarn 113/0 |
| npm run check:doc | 6/6 通过 | commentlint/fwlint/versionlint/themelint/partlint/changeloglint |
| npm run check | 10/10 通过 | 最终 quick 静态档 |
| node test/fwlint.mjs | 1126 文件零全角 | 最终 |
| node test/commentlint.mjs | 0 违规 | 最终 |
| node test/partlint.mjs | 3 项通过, 0 违规 | 最终 |
| node test/syncaliascheck.mjs | 11 通过 / 0 失败 | test-update 复跑 |
| node test/setcheck.mjs (单独 / 组内) | 669 通过 / 0 失败 | 多次复跑 |

测试产生的 docs/work/T-20261224-01/shots 与 -02/shots 变化已恢复为 HEAD, 未进入交付.

## 5. 残余与说明

- p1check 因本机未设置 LS_PASS 按套件规则跳过; 不是失败, 未使用真实账号密码.
- appDirWritable=false 的真实只读实例未单独跑 UI, 由 q06routes 字段断言 + configwarn 静态结构断言覆盖; 可写真实实例由 configwarn 断言.
- 测试文件里的旧黄条/warnings 字符串是反向断言, 不是界面或注释残留; 全仓 product/current docs 搜索已无旧复用引用.
- UI 组在最后 pageshow bfcache 接线前完成; 该接线后已复跑 configwarn 113/0 与 quick 10/10 (6.0s), fwlint/partlint/git diff --check 均通过.
- 验收者首轮 [RETURN] 仅指出 report.md 5 处全角顿号导致 fwlint 红; 已改为 ASCII 并复跑 fwlint 零全角; 同时按验收附注把 spRefreshHomeConfig 改在主页 pageshow.persisted 调用, 使其不再只是设置页保存路径上的 no-op.
- 未 git commit / push; 未改历史资料; 未创建 overview svg; 未改 sharpError.
- 独立验收结论见 verdict.md.
