# T-20270101-01 report

任务编号: T-20270101-01
负责人: lead
日期: 2027-01-01
基线提交: 1971339

## 1. 交付范围

- 新增 `test/configwarnplus.mjs` (780 行): T-20261231-02 验收附注 N1 / N2 / N4 的真实环境用例.
- 更新 `test/runall.mjs`: 登记 `configwarnplus`, 加入 `GROUPS.ui` 与 `GROUPS.settings`.
- 更新 `test/README.md`: 套件表补登记 `configwarn.mjs` 与 `configwarnplus.mjs`.
- 新增任务包 `docs/work/T-20270101-01/`: `brief.md`, `status.md`, `report.md`, `verdict.md` (验收者写).
- 不改产品代码, 不改真实 config/logs/账号; 不写死测试凭据.

## 2. 三个场景的实现方式

### N1: 真实远程管理员会话

- 隔离实例监听 `0.0.0.0`, 使用临时 data / cache / log / localappdata 目录.
- 用本机 loopback 的 `/api/users` 创建运行时随机命名与随机口令的管理员与普通账号并提升管理员角色; 用 `/api/admin/config` 打开 `remoteEnabled`; 然后把 `folders.json` 写成非法 JSON 并推进 mtime.
- 从本机枚举非回环 IPv4 (优先 192.168.x, 本次为 192.168.0.150), 通过该 LAN IP 真实发 HTTP:
  - `POST /api/login` 取 `fb-sid` 内容会话 cookie;
  - `/api/admin/challenge` 与 `/api/admin/login` 走完整 PBKDF2/SCRAM, 校验 serverSig;
  - 携带内容 cookie 与真实 `x-admin-sid` 请求 `/api/config?full=1`, 断言 200, `me = {viaLocal:false, admin:true, user:<运行时账号>}`, 无 `warnings` / `configBroken` / `dataDir` / `appDirWritable`, `foldersBroken === true`, folders 为空;
  - 对照: 只有内容 cookie 无 sid 时 full=1 为 403; 管理 sid 的非 full `/api/config` 与远程普通账号的 `/api/config` 均无私有字段并保留公开布尔 `foldersBroken`.
- 浏览器 (headless=new + CDP): `Network.setCookie` 设置 `fb-sid`, 在新文档把服务端签发的真实 sid 写入 `sessionStorage['fb-admin']` (与 `spAuthSave` 同形, 只在运行时内存中). 访问 LAN 主页与 `/settings`:
  - `/settings` 上 `SP.admin === true`, `SP.auth.sid` 存在, `SP.cfg.me` 为 `admin:true, viaLocal:false`;
  - `SP.cfg` 无 `warnings` / `configBroken` / `dataDir` / `appDirWritable`, `foldersBroken === true`;
  - folders 与 users 分区无 `.warnbar`, 无 `.sec-warn`, 无 `.nav-warn`;
  - 主页显示通用损坏空态"暂无可用文件夹"+"共享文件夹要在服务器那台电脑上管理, 这台设备上无法操作", 无"文件夹配置损坏, 列表已停用", 无修复按钮, 无 `.warnbar` / `#cfgWarn`.
- 说明: 主页文档的 boot fetch 不带 `X-Admin-Sid`, 所以主页 `/api/config` 的 `me.admin` 为 false (内容会话视角), 管理身份在设置页 `spLoadConfig` 才解析; 这是当前产品行为. 测试对主页只断言内容会话来源与空态, 远程管理身份与告警色由设置页断言覆盖.

### N2: 真实只读程序目录实例

- 将 `server.js`, `package.json`, `src`, `public`, `tools` 复制到临时 `app` 目录 (不动 `E:/LanShelf` 本体).
- 对临时程序副本执行 `icacls <app> /deny <user>:(OI)(CI)(WD,AD)`. 说明: 不能拒绝 `(W)`: 实测该权限会把读取也拦住, Node 26 启动时无法打开 `package.json` (ERR_INVALID_PACKAGE_CONFIG / operation not permitted). 只拒绝写数据 (WD) 与新增文件/子目录 (AD) 时, 读, 列目录, 执行保持正常, 新建文件与追加既有文件均 EPERM.
- 数据目录 `LANSHELF_DATA`, 缓存, 日志, `LOCALAPPDATA` 均为可写临时目录; 从只读副本启动 `server.js`.
- 断言: `/api/config?full=1` 为 200, `appDirWritable === false`, `dataDir` 等于可写临时数据目录, `configBroken.folders/users === false`, `foldersBroken === false`; `POST /api/roots` 保存文件夹 `rofix` 成功, `folders.json` 落在数据目录且内容含 `rofix`, 只读程序副本下没有创建 `config` 目录.
- 浏览器 (headless=new + CDP): 主页显示 `rofix`, 无 `#cfgWarn` / `.warnbar`, `state.cfg.appDirWritable === false`; 设置页状态分区四面板渲染成功, 程序信息两行中:
  - 数据目录行在 `.sp-path` 显示可写临时数据目录;
  - 程序目录行含 `.no` 与 `.src`, 文本含"不可写"和"配置已放在数据目录"; `.no` 的计算颜色等于当前主题 `var(--warn)` 解析色 (用同结构 `.sp-cur > .no/.norm` 探针元素比较), 且不同于普通文字色;
  - status / folders 分区无 `.warnbar`, 无 `.sec-warn`, 无 `.nav-warn`; folders 列表含 `rofix`.
- 结束时移除 ACL 拒绝项并删除临时副本; 套件断言 ACL 已移除且临时副本目录已删除; 若首个 ACL 步骤失败也有 finally 兜底.

### N4: 真实 bfcache 后退

- 隔离实例的 `folders.json` 为非法 JSON; headless=new Chrome 打开主页, 等待损坏空态"文件夹配置损坏, 列表已停用".
- 在主页文档安装 `window.__n4 = {token, persistedEvents: []}` 并监听 `pageshow` 记录 `e.persisted`.
- 点击"去设置页修复"进入 `/settings` 的 folders 分区; `spSaveFolders` 修复成功, 保存 `bfcachefix` 并确认设置页显示已修复.
- 因既有设置页两次返回守卫 (见 `test/guardback.mjs` A): 第一次 `history.back()` 留在 `/settings`; 第二次 `history.back()` 跨文档回主页.
- 断言: 回到 `/` 后 `window.__n4.token` 仍是同一个 (同一文档实例, 不是重载), `persistedEvents` 含 `true`, Chrome 未报告 `Page.backForwardCacheNotUsed`; 随后主页 `state.cfg.folders` 出现 `bfcachefix`, `foldersBroken === false`, `configBroken.folders === false`, 页面文本显示 `bfcachefix` 且不再含损坏空态与"去设置页修复", 无 `#cfgWarn`.

## 3. 测试设计说明

- 三个场景各自创建隔离临时目录与服务实例, 结束后删除临时目录并断言已删除; 失败时保留临时目录便于排查 (N2 无论成败都先移除 ACL).
- 新套件不写死账号口令: 账号名在运行时生成 (`N1Admin_` / `N1Viewer_` + 随机后缀), 口令在运行时用 `crypto.randomBytes(12).toString('base64url')` 生成, 只存在于测试进程内存与该临时实例的 users.json 哈希存储中.
- 新文件全部使用 ASCII 标点; 无产品源码改动, 无生成索引变化.

## 4. 实测证据

| 检查 | 结果 | 备注 |
| --- | --- | --- |
| node test/configwarnplus.mjs | 82 通过 / 0 失败 | 最终修订后复跑通过 (79 条 + 1 条 .no 颜色判别力断言 + 3 条临时目录删除断言); N1/N2/N4 均走到真实路径 |
| runall --iso --only=settings (第 1 次) | 11/12 通过, setcheck 508/4 | configwarnplus 79/0, configwarn 113/0; setcheck 盘符卡片为 0 (见下) |
| runall --iso --only=setcheck | 669 通过 / 0 失败 | 单独复跑全绿 |
| runall --iso --only=settings (第 2 次) | 12/12 通过, 7m55s | setcheck 669/0, configwarn 113/0, configwarnplus 79/0, commentlint 0 |
| runall --iso --only=ui | 29 通过 / 1 跳过 / 1 失败 (bomlint), 20m45s | 除 bomlint 外 29 支功能套件全绿; p1check 因未设置 LS_PASS 跳过; 组内 configwarnplus 79/0, configwarn 113/0, setcheck 669/0 |
| node test/fwlint.mjs | 1222 文件零全角 | 通过 |
| node test/commentlint.mjs | 0 违规 | 通过 |
| npm run check:doc | 6/6 通过, 5.0s | 通过 |
| npm run check | 9/10 通过, 失败: bomlint | 唯一失败来自 gitignored 的 dist/ (见下) |
| git diff --check | 通过 | exit 0 |

说明:

- 第 1 次 settings 组中 setcheck 的 4 条失败全部集中在"添加文件夹"浮层的盘符卡片 (`#spAddBody .sp-fcell` 计数为 0, 后续取卡片文本空引用). 隔离实例日志显示同时刻 `GET /api/browse 200 285ms`, 只是渲染未落在 setcheck 固定 1.3s 等待内; 单独复跑 setcheck 669/0, 第 2 次完整 settings 组 setcheck 亦 669/0, 判定为并发负载下的时序抖动, 不是产品回归, 也不是本次测试改动导致的失败.
- `npm run check` 的 bomlint 失败仅针对 `dist/LanShelf-1.12.0/tray-supervisor.ps1` 与 `dist/LanShelf-1.12.0/tray.ps1` 带 UTF-8 BOM. `dist/` 为 `.gitignore` 第 45 行忽略的构建产物, 目录创建时间 2027-01-01 02:46, 不是本任务生成或修改的内容 (本任务未运行发布打包, 也未改动 tray.ps1); bomlint 检查的其他文件均通过. 按多会话纪律不修改该外部产物, 如需修复由产生 dist 的流程处理.
- settings 组与 UI 组的运行发生在最终修订前 (当时 configwarnplus 为 79 条断言); 之后按首轮独立验收 [RETURN] 修订: N2 的 `.no` 颜色断言改为与 `var(--warn)` 探针色比较并不同于普通文字色, N1 账号名改为运行时随机生成, 三个场景补充临时目录已删除断言. 修订后单独复跑 configwarnplus 为 82 通过 / 0 失败; 未重跑两个长分组.
- 本次任务未改产品代码; 结论的证据强度: 以上运行结果均为 `[实测]`.

## 5. 未解决事项与边界

- 无产品缺陷, N1/N2/N4 三条验收附注由本任务补测覆盖; 独立验收 verifier2 结论 [PASS] 接受, 见 `verdict.md`.
- N2 依赖 Windows NTFS ACL: 当前为 Windows 环境, 套件在非 Windows 上跳过 N2 并明确打印 SKIP.
- N1 使用本机 LAN IP 访问同一台机器的隔离实例 (服务端判定 `viaLocal=false` 的真实非回环来源), 不是第二台物理设备.
- N1 浏览器会话由 CDP 设置真实 fb-sid cookie 并在 sessionStorage 放入服务端签发的真实 sid (与 spAuthSave 同形), 未驱动登录胶囊 UI; N4 的修复调用真实 spSaveFolders (真实 POST 与落盘), 未点击保存按钮. 这是本任务的覆盖边界, HTTP 与页面运行路径均为真实.
- 设置页两次返回守卫是既有产品行为 (guardback 已覆盖), N4 按真实路径先过守卫再命中 bfcache.
- 首轮独立验收 [RETURN] 的两项阻断 (N2 颜色空断言, N1 账号名写死) 已修订; verifier2 复核后把 `verdict.md` 更新为 [PASS] 接受 (configwarnplus 82/0, fwlint/commentlint/partlint/check:doc 与 git diff --check 通过).

## 6. 提交状态

- 本任务文件按用户既有授权提交并推送 (仅显式添加本任务文件); 最终 HEAD 以 `git log` 为准.
