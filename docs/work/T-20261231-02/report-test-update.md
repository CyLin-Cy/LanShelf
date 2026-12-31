# T-20261231-02 test-update report

任务编号: T-20261231-02
角色: test-update
范围: 既有测试断言改为新契约. 只改 test/q06routes.mjs, test/admcheck.mjs, test/setcheck.mjs, test/selftest.js, 新增本报告. 产品文件未改.
时间: 2026-12-31 15:14 +08:00

## 修改内容

### test/q06routes.mjs (3z /api/config)

- mkCfg 的 getUsers 增加可选夹具开关 usersSetsRootsBroken: 调用时把 rootsBroken 置真, 用于验证 foldersBroken 在 authRequired/getUsers 之后读取.
- 删除对 j.warnings 的全部旧断言 (含 sharp 两条文案与 SHARP_DISABLE 环境变量分支); 改为断言响应对象不存在 warnings 键 (!('warnings' in j)).
- 非管理员 (2674 段): 断言无 warnings, foldersBroken 为布尔且 false, 直接 handler 响应不含 configBroken / dataDir / appDirWritable 三个键; 删除原先对 dataDir / appDirWritable 的顶层断言.
- 远程管理员 full=1 (2683 段): 断言无 warnings 且不含 configBroken / dataDir / appDirWritable 三个键, foldersBroken 为布尔 false; 其余字段断言保留.
- 本机管理员 full=0 (2704 段): 新增断言包含 configBroken (folders/users 均 false) / dataDir / appDirWritable, 且无 warnings 键.
- 非 full 的远程管理员 (2712 段): 新增断言同样不含 configBroken / dataDir / appDirWritable / warnings.
- usersBroken=true 初始态 (2716 段): 断言无 warnings 键, authRequired 短路下 getUsers 仅 userCount 调一次, foldersBroken false, 本机管理员 configBroken.users true / folders false.
- sharp 缺失场景: 不再改 SHARP_DISABLE 环境变量; 用 sharpMod: null 夹具断言无 warnings 键且 foldersBroken 仍为布尔.
- relocated + rootsSetsBroken + usersSetsBroken 场景: 断言无 warnings 键, foldersBroken true, configBroken.folders/users 均 true, dataDir 为 D:\lsdata 且含 appDirWritable.
- 新增夹具 usersSetsRootsBroken 断言: foldersBroken true 且 configBroken.folders true, 证明 foldersBroken 在 authRequired/getUsers 之后读取.

### test/admcheck.mjs

- 旧 warnNew / warnOld / warnPair 断言块改为:
  - warnOld 收集旧 5 条顶部黄条文案 (含 sharp 两条) 与旧损坏两条兜底文案以及更早片段, 断言 UI_SRC 与 IDX_SRC 均不含.
  - warnBars 断言新 folders/users 告警条文案在 public/index.html (IDX_SRC) 中存在; 不要求 config.js 出现新文案.
- 注释按新契约改述 (告警条迁入设置页分区, 服务端不再下发长文案).

### test/setcheck.mjs

- 6737 段旧前端兜底黄条文案的正向断言改为反向断言 (旧 folders/users 兜底文案不在 HTML_SRC).
- 新增正向断言: 新 folders/users 告警条文案按 brief.md 原字面 (ASCII 标点) 在 HTML_SRC 中存在.

### test/selftest.js

- /api/config 桩响应: 删除 warnings: [], 新增 foldersBroken: false. 其余字段保持不变.

### test/syncaliascheck.mjs

- 先读全文确认: 该套件只对 createSyncBus 初值/实例隔离做断言, 没有行数或 CRLF 基线, 也没有旧文案字符串. 按任务要求未修改.
- 复跑确认仍通过.

## 未修改 (按分工排除)

- test/configwarn.mjs
- test/runall.mjs
- test/trayhealthcheck.mjs
- 任何产品文件 (src/routes/config.js, public/index.html, public/app.css, server.js, tray.ps1 等)
- 未执行 git commit / push.

## 验证结果

执行时 lead 的产品改动已在工作区 (src/routes/config.js, public/index.html 已更新), 以下为当前工作区实测.

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| node --check test/q06routes.mjs; test/admcheck.mjs; test/setcheck.mjs; test/selftest.js; test/syncaliascheck.mjs | 全部 exit 0 | [实测] |
| node test/q06routes.mjs | 1077 通过 / 0 失败 | [实测] 新 config 断言全部 OK |
| node test/admcheck.mjs | 67 通过 / 0 失败 | [实测] 新两条文案断言 OK |
| node test/runall.mjs --only=setcheck | 669 通过 / 0 失败 | [实测] 首跑 407/1 页面异常 (并行编辑 public/index.html 期间瞬时状态), 复跑全绿 |
| node test/runall.mjs --only=selftest | 289 通过 / 0 失败 | [实测] |
| node test/syncaliascheck.mjs | 11 通过 / 0 失败 | [实测] 文件未改 |
| node test/fwlint.mjs | 1124 文件, 零全角 (含本报告) | [实测] |
| node test/commentlint.mjs | 扫 190 文件, 违规 0 处 | [实测] |

## 待复跑清单 (产品改动全部定稿后的完整验收)

- node test/q06routes.mjs
- node test/admcheck.mjs
- node test/setcheck.mjs
- node test/selftest.js
- node test/configwarn.mjs
- node test/trayhealthcheck.mjs
- node test/fwlint.mjs
- node test/partlint.mjs
- npm run check:doc
- node test/runall.mjs --only=settings
- npm run check:ui
- node test/runall.mjs --tier=quick

## 未解决事项

- 本分工范围内无未完成项.
- 提示: setcheck 在首跑时因 public/index.html 正被并行写入而出现一次瞬时页面异常, 复跑 669/0 通过; 最终验收应在产品文件停止编辑后复跑.
