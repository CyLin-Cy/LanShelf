# T-20261231-02: 配置告警迁入设置页分区并移除主页 #cfgWarn

任务编号: T-20261231-02
基线提交: 0291d59 (工作区开始前干净)
上级来源: C:/Users/CyLin/Desktop/12.31/调整计划-告警迁入设置页分区.md 与 移除计划-cfgWarn主页黄条.md (2026-12-31 版; 2027-01-01 归档至 docs/archive/2026-12-31-config-warning/, 桌面目录已删除)

## 目标

1. 按调整计划把 folders.json / users.json 损坏态迁入高级设置页对应分区, 程序目录不可写改为"程序信息"只读信息行; 本机管理员告警条可暂不提示 / 不再提示, 状态恢复后自动清关闭记录.
2. 按移除计划删除主页 #cfgWarn, showConfigWarning, /api/config 的 warnings 与 sharp 两条长文案, 更新托盘, 测试, 当前契约与生成索引; 全局 .warn 基础规则保留.
3. 关闭落码前四项阻断, 见下"管理者补充定案".

## 背景摘要

旧实现把配置损坏 / 程序目录不可写 / sharp 缺失提示集中在主页顶部 #cfgWarn. 用户定案: sharp 两条全面移除; folders/users 损坏进设置页分区, 主页空态区分损坏与健康空; 程序目录不可写只在程序信息显示, 托盘继续提示; 告警条容器 role=note 已定案. 两份计划必须一起实施.

## 管理者补充定案 (2026-12-31)

1. 主页刷新: 当前 / 与 /settings 是两个文档, 设置页保存后本页 spLoadConfig + 重画; [#spBack] 回主页走 location.replace('/') 整页重载 (已自然重拉配置). 浏览器后退命中 bfcache 时, 主页 pageshow.persisted 分支调用 spRefreshHomeConfig() 重拉 /api/config, 同步 state.cfg, 虚拟根且无搜索词时 load('') 重画. 保存函数不再调用这个 home-only 函数.
2. 非管理员的损坏空态: /api/config 对所有内容访问者新增不含路径的布尔 foldersBroken; 普通用户 / 远程管理员据此显示"暂无可用文件夹". configBroken / dataDir / appDirWritable 只对"本机管理员"返回 (adm.ok && adm.viaLocal), 远程管理员也不返回这三项; warnings 删除.
3. 暂不提示: 纯内存 Set, 不写 sessionStorage / localStorage; 每次进入 folders 或 users 分区 (spShowSec) 清除该分区对应 id 的 once 记录, 刷新页面也会清; 同一分区内重画保持隐藏. "不再提示"写 localStorage fb-sp-warn-dismiss-v1, 只接受 folders-broken / users-broken.
4. 复发重置: 只有收到 configBroken 为对象的成功响应 (管理员视角) 才清理当前不成立的 id; 字段缺失 (非管理员响应, 登出后响应, spLoadConfig 的 {} 兜底) 不清理 localStorage. 主页 bootShared 与 spLoadConfig 都调用同一判定函数.
5. 告警标题 / 导航项颜色独立于告警条是否被关闭; 远程管理员与普通用户不显示告警色. 分区标题使用 .sec-warn, 导航按钮使用 .nav-warn.
6. 程序信息两行来自 SP.cfg: 数据目录 (等宽, 缺字段显示 暂无数据), 程序目录 (可写 / 不可写标黄并附"配置已放在数据目录" / 缺字段显示 暂无数据).
7. 历史资料不改: test/备份-appcss-*.css, test/定案-界面用词标准化-2026-11-14.md, docs/work/**, docs/archive/**, test/archive/**, backup/** 保持原样, 不计入"搜不到"验收.
8. docs/overview-homepage-controls.svg 当前不存在, 不创建也不列为交付.

## 文案 (ASCII 标点, 与源码 fwlint 一致)

- folders 告警条: folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中重新添加文件夹以修复
- users 告警条: users.json 损坏, 局域网访问已拒绝. 请在设置页的"用户与账号"中新增或修改一个账号以重建该文件
- 主页本机损坏空态标题: 文件夹配置损坏, 列表已停用
- 主页本机损坏空态副文案: folders.json 无法读取. 到设置页"共享文件夹"重新添加文件夹即可修复
- 主页本机损坏空态按钮: 去设置页修复 (沿用 data-open-set="folders")
- 主页非本机损坏空态标题: 暂无可用文件夹
- 主页非本机损坏空态副文案: 共享文件夹要在服务器那台电脑上管理, 这台设备上无法操作
- folders 设置空态 (损坏, 本机管理员): 清单读取失败. 点下方按钮添加文件夹即可修复.
- users 设置空态 (损坏, 本机管理员): 账号名单读取失败. 添加一个账号后会重建 users.json.
- 按钮: 左"不再提示"(ghost, title=问题修复前不再提示), 右"暂不提示"(默认, title=只隐藏本次, 下次进入仍会出现)
- 程序目录不可写行: 不可写 + 配置已放在数据目录

## 允许修改的文件

产品: src/routes/config.js, public/index.html, public/app.css, tray.ps1, server.js (仅限 folders 损坏日志文案, 如需要)
生成物: public/parts.json, PROJECT-MAP.md
测试: test/q06routes.mjs, test/admcheck.mjs, test/setcheck.mjs, test/selftest.js, test/syncaliascheck.mjs (仅当基线需要), test/configwarn.mjs (新增), test/trayhealthcheck.mjs, test/runall.mjs
文档: docs/current/ARCHITECTURE.md, docs/current/CONFLICTS.md, docs/work/T-20261231-02/**
桌面计划: C:/Users/CyLin/Desktop/12.31/ 下三份文件仅追加/修订本次定案记录

## 只读范围

test/备份-appcss-*.css, test/定案-界面用词标准化-2026-11-14.md, docs/archive/**, test/archive/**, backup/**, docs/work 下其他任务包; 未列入允许修改的文件.

## 明确排除的事项

- 不 git commit / push.
- 不做无关重构; 不改 sharpError 短诊断; 不删全局 .warn.
- 不创建 docs/overview-homepage-controls.svg.
- 不把测试账号 / 口令写入仓库或脚本.

## 写入范围分工

- lead: src/routes/config.js, public/index.html, public/app.css, tray.ps1, server.js (仅日志), public/parts.json, PROJECT-MAP.md, docs/current/*, docs/work/T-20261231-02/*, 桌面计划.
- test-update: test/q06routes.mjs, test/admcheck.mjs, test/setcheck.mjs, test/selftest.js, test/syncaliascheck.mjs.
- warn-e2e: test/configwarn.mjs (新增), test/runall.mjs.
- tray-tests: test/trayhealthcheck.mjs (仅追加新派生断言).

## 验收标准

1. 全仓 (排除历史资料) 无 cfgWarn / showConfigWarning / .cfgwarn; 无"未安装 sharp, 图片缩略图正由"与"SHARP_DISABLE 已设置, 图片缩略图强制使用"两句长文案; /api/config 响应无 warnings.
2. 本机管理员 folders 损坏: 主页出现损坏空态与去设置页修复按钮; 设置页 folders 分区有标题告警色 / 导航告警色 / role=note 告警条 (无 aria-live); 关闭/暂不/复发语义符合定案; 添加文件夹保存成功后主页与设置页告警消失, 关闭记录清掉.
3. 本机管理员 users 损坏: 设置页 users 分区告警条 + 标题/导航告警色; 空名单空态文案正确; 新增账号保存成功后告警消失, 关闭记录清掉; 远程访问 fail closed 不回归.
4. 非本机管理员 (远程管理员 / 普通局域网用户): 看不到告警条与标题 / 导航告警色; /api/config 不含 configBroken / dataDir / appDirWritable; foldersBroken 仍能驱动主页通用空态.
5. 程序信息显示数据目录与程序目录可写性两行; 不可写时数值标黄并附说明, 不出横幅; 正常部署无 #cfgWarn 空节点或占位.
6. 托盘 Get-ConfigSummary 从 configBroken 派生 folders/users 提示, 不再读 warnings; 程序目录不可写提示附 dataDir; 缺少 configBroken 时不误报.
7. test/configwarn.mjs 真实 headless Chrome + 临时实例通过 (覆盖 2/3/4/5), q06routes / admcheck / setcheck / selftest / trayhealthcheck / partlint / fwlint / commentlint 通过; 相关 settings/UI 组与 quick 档通过.
8. public/parts.json 与 PROJECT-MAP.md 已由生成器刷新, 不含 showConfigWarning; 当前契约 docs/current/ARCHITECTURE.md 与 CONFLICTS.md 的旧黄条 / warnings 描述更新.
9. 工作区 diff 仅含本任务文件; 未提交 / 未推送; 报告与验收结论落 docs/work/T-20261231-02/.

## 检查命令

node --check server.js; node test/q06routes.mjs; node test/admcheck.mjs; node test/setcheck.mjs; node test/configwarn.mjs; node test/trayhealthcheck.mjs; node test/fwlint.mjs; node test/partlint.mjs; npm run check:doc; node test/runall.mjs --only=settings; npm run check:ui; node test/runall.mjs --tier=quick

## 证据要求

report.md 记每个失败项 / 修复 / 复跑结果与实测数字; verdict.md 由独立验收给出 [PASS]/[RETURN]/[STOP].
