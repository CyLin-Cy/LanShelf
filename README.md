# Lan Shelf

局域网文件浏览 / 在线播放服务, 配一个 Windows 托盘宿主. 零第三方依赖, 只用 Node 内置模块.
所有配置都在网页的"设置"页里改, 托盘只负责启动服务 / 开机自启 / 打开网页.
运行时与测试要求 Node.js 22 或更高 (`package.json` 的 `engines.node`); 本工作区实际全量/门禁验证版本为 v26.15.0 (`.node-version` 已固定到该实测版本); 测试使用全局 `WebSocket` 与 `import.meta.dirname`.

## 快速开始

1. 双击 `启动托盘.vbs`. 它用隐藏窗口的方式拉起 `tray.ps1`, 图标会出现在任务栏通知区.
2. 本机打开 `http://127.0.0.1:8787` (托盘菜单 "打开网页"). 本机请求免密.
3. 局域网访问 `http://<本机IP>:8787` 需要账号, 在网页"设置 -> 用户与账号"里加.
4. 网页"设置 -> 共享文件夹"添加和管理共享文件夹, 以及每个文件夹对谁可见.
5. 托盘菜单只有 OS 级动作: "打开网页", "打开设置..." (直接弹网页设置页), "复制本机地址",
   "复制局域网地址", "重启服务", "开机自动启动", "打开日志文件夹", "退出(停止服务)".
6. 端口默认 8787, 需要时用环境变量 `PORT` 覆盖.
7. 机器上装了好几份 Node 时, 默认按 `PATH` 找 `node` (和你在 CMD 里 `node -v` 看到的是同一份).
   要钉死其中一份, 用环境变量 `LANSHELF_NODE` 指定 `node.exe` 的完整路径 (带引号也认).
   本次实际用了哪份会写进 `logs\tray.log`: `node (LANSHELF_NODE): C:\...\node.exe [v24.21.0]`.
   注意托盘由 `启动托盘.vbs` 拉起, 继承的是系统级 `PATH`, 不是某个终端窗口里改过的 `PATH`.
8. 开发时也可以用 `npm start` 启动服务; `npm test` 是安全的秒级静态体检 (`node test/runall.mjs --tier=quick`), 隔离全量回归用 `npm run check:iso` (临时实例/临时目录, 不碰真实数据), 完整档位与设备/现成实例入口见 `test/README.md`; 只跑缩略图版式自检用 `node test/selftest.js`.

> 网页里的设置分 10 个分区: 字幕样式 / 共享文件夹 / 用户与账号 / 封面图 / 缓存 / 视频播放 /
> 搜索与索引 / 运行状态 / 运行日志 / 管理员与远程访问(封面图与缓存原是一页"缩略图与缓存", 2026-10-25 拆开).
> 除"字幕样式"(只影响本机这个浏览器)外, 都是这台电脑上的服务配置,
> 默认**只能在本机改** (手机从局域网打开时这些分区是只读的, 页面上会写明).
> 开了"允许远程管理"并在远端用管理员账号登录后, 可改的范围由设置页的"远程管理员权限"清单逐项决定
> (默认开启 6 项, 默认关闭 15 项); 逐项权限表见 [ARCHITECTURE.md 第 4.1 节](docs/current/ARCHITECTURE.md), 常用限制见后面"远程管理员"一节.

## 目录里都有什么

### 程序文件 (随发布包走)

| 路径 | 作用 |
| --- | --- |
| `server.js` | HTTP 服务本体 (Node, 无第三方依赖) |
| `package.json` | 项目元数据: 入口 / `npm start` / `npm test` / Node 版本要求. 无 dependencies, 仍可直接 `node server.js` |
| `tray.ps1` | 托盘宿主 (PowerShell + Windows Forms): 拉起 node / 日志重定向 / 开机自启 / 菜单. 不含任何设置界面 |
| `tray-supervisor.ps1` | 托盘侧的服务进程监督层: 定位 node / 拉起 / 协作关闭 / 健康探活与自动重启. 不含 WinForms, UI 能力由 `tray.ps1` 注入. 由 `tray.ps1` dot-source 载入, 两者必须同目录 |
| `启动托盘.vbs` | 无控制台窗口地拉起托盘 |
| `src/` | 服务端运行时模块 (共 70 个文件, 必须随包带上): 顶层 26 个 `auto-clean.js` `cache-policy.js` `config-store.js` `config-update.js` `container-duration.js` `encoder-probe.js` `log-queue.js` `memory-guard.js` `mkv-parse.js` `mp4-parse.js` `play-owner.js` `play-service.js` `rate-limit.js` `root-realpath.js` `route-table.js` `search-index.js` `search-service.js` `server-lifecycle.js` `session-store.js` `stats-snapshot.js` `subtitle-grace.js` `subtitle-job-waiters.js` `subtitle-service.js` `task-registry.js` `theme-resolve.js` `thumb-service.js`; `src/routes/` 44 个声明式路由模块 (admin/session/config/play/thumbcache/search/subtitle/users/roots/file 等). 完整清单以 `tools/dev/package.mjs` 的 `RELEASE_FILES` 白名单为准, 新增运行时模块时需同步 |
| `public/` | 网页运行资产: `index.html`, `app.css`, `sp-util.js`, `sp-shell.js`, `sp-stores.js`, `fbc.js`, `favicon.svg`, `cue-preview.mp4`, `cue-preview.vtt`. `public/parts.json` 是开发期函数归属清单, 不进发布包 |
| `tools/` | 运行时资产: `thumb.ps1` (缩略图兜底引擎) 与 `everything/ev-helper.ps1`, `everything/Everything64.dll` (可选搜索后端). 这些不能删. `tools/dev/` 是开发辅助脚本 (打包/快照/比对), 不进发布包 |

> 发版注意: 当前版本 `1.12.0`. `package.json` 的 `version` 与 `server.js` 里的 `APP_VERSION` 是两处独立定义
> (JSON 无法引用 JS 常量), 改版本号时两处一起改, 并同步 `CHANGELOG.md` 与 `server.js` 版本注释.

### 运行时生成 (首次运行或改过设置后出现, 不要打进发布包)

全部收在 **`config/`** 子目录里 (2026-12-11 起; 以前平铺在程序目录根, 与 `server.js` /
`public/` / `tools/` 混在一层, 分不清哪些是代码哪些是用户数据).

| 路径 | 作用 | 出现时机 |
| --- | --- | --- |
| `config/folders.json` | 共享文件夹清单与子文件夹覆盖规则 | 首次运行 |
| `config/users.json` | 账号 (只存 PBKDF2 派生值, 不存明文) | 首次添加账号 |
| `config/admin.json` | 远程管理开关与会话时长 (默认关) | 首次在设置页开远程管理 |
| `config/admin-secret.key` | 给"不存在的账号"造诱饵盐用的服务端密钥, 换掉只让在途登录失效 | 首次有人尝试远程登录 |
| `config/theme.json` / `config/covers.json` / `config/thumbs.json` / `config/search.json` | 主题 / 封面 / 缩略图 / 搜索索引配置 | 首次运行或改对应设置 |
| `config/file-token.key` | 直链签名密钥 (自动生成, 删了会让已发出的直链全部失效) | 首次签发直链 |
| `logs/` | `server.out.log` / `server.out.1.log` / `server.err.log` / `server.diag.log` / `server.diag.log.1` / `tray.log` / `admin-audit.log` | 首次启动 |
| `desktop.ini` | 资源管理器的文件夹视图缓存, 与程序无关 | 系统写入 |

这些配置默认就写在程序目录下的 `config/` -- 这是绿色软件的习惯 (换机器拷一个文件夹就够).
程序目录不可写时自动退到 `%LOCALAPPDATA%\LanShelf\data`; 想固定位置用环境变量 `LANSHELF_DATA`.

> **目录布局变化 (2026-12-11 起)**: 配置统一放在程序目录下的 `config/` 子目录 (可用 `LANSHELF_DATA` 改写数据目录, 程序目录不可写时退到 `%LOCALAPPDATA%\LanShelf\data`). **当前没有自动迁移**: 2026-12-14 起服务端不再读取或搬运程序目录根下平铺的旧配置文件 (`LEGACY_CONFIG_FILES` / `migrateLegacyConfig` 已删除); 若机器上还有旧布局留下的平铺配置, 需要手工移入 `config/` 后重启.

缓存 (缩略图 / 搜索索引 / 转封装) **不在这一层**: 它和配置的生命周期正好相反, 默认落
`%LOCALAPPDATA%\LanShelf\cache`; 只有显式便携 (`portable.flag`, 或存在 `Data/` 目录) 才跟程序走.

### 开发辅助 (发布可排除)

| 路径 | 作用 |
| --- | --- |
| `test/` | 开发期自检脚本, 不参与运行. 默认安全入口 `npm test` (= `node test/runall.mjs --tier=quick`), 隔离回归 `npm run check:iso`, 隔离全量档 `npm run check:full`, 设备/现成实例显式入口 `npm run check:device` / `npm run check:live`, 本地发版门禁 `npm run gate`, 分组入口见 `test/README.md`; 不要用 `node --test` 当全量结果. 网页设置页只读检查: `node test/setcheck.mjs` (分区渲染) / `node test/sethash.mjs` (托盘 "打开设置..." 的入口) / `node test/setovroot.mjs` (子文件夹规则先选根); 规则体检两支: `node test/commentlint.mjs` (注释里的全角标点 / 本机路径 / 真实片名 / 已删菜单名 / 行号锚点 / 空头引用 / 不存在的文件路径 / 不存在的函数名) 与 `node test/fwlint.mjs` (全项目零全角, 零容忍: 代码 / 注释 / 界面文案 / 测试夹具 / 文档, 运行时数据除外); 远程管理四支: `admcheck` (协议与授权) / `admsec` (CSRF / rebinding / 枚举 / 限速) / `admcrypto` (纯 JS 密码学对拍) / `admui` (真浏览器登录流程). 套件清单与默认分组以 `test/runall.mjs` 和 `test/README.md` 为准 |

### 发布打包清单

| 带上 (白名单) | 排除 |
| --- | --- |
| `server.js` `package.json` `tray.ps1` `tray-supervisor.ps1` `启动托盘.vbs` `README.md`; `src/config-store.js` `src/config-update.js` `src/session-store.js` `src/task-registry.js` `src/subtitle-job-waiters.js` `src/memory-guard.js` `src/auto-clean.js` `src/server-lifecycle.js` `src/mp4-parse.js` `src/encoder-probe.js` `src/container-duration.js` `src/route-table.js` `src/routes/admin-sessions.js` `src/routes/admin-config.js` `src/routes/admin-logout.js` `src/routes/admin-session.js` `src/routes/admin-audit-clear.js` `src/routes/admin-audit-read.js` `src/routes/admin-challenge.js` `src/routes/admin-login.js` `src/routes/login.js` `src/routes/sync-events.js` `src/routes/logout.js` `src/routes/play-plan.js` `src/routes/cover.js` `src/routes/dims.js` `src/routes/probe.js` `src/routes/fileinfo.js` `src/routes/thumb.js` `src/routes/log.js` `src/routes/playcfg.js` `src/routes/searchcfg.js` `src/routes/searchcfg-post.js` `src/routes/subtitle.js` `src/routes/subtitle-ext.js` `src/routes/subtitle-ext-file.js` `src/routes/subtitle-file.js` `src/routes/shutdown.js` `src/routes/users.js` `src/routes/browse.js` `src/routes/config.js` `src/routes/list.js` `src/routes/search.js` `src/routes/thumbcache.js` `src/routes/thumbcache-post.js` `src/routes/roots.js` `src/routes/play-status.js` `src/routes/play.js` `src/routes/file.js` `src/routes/play-jobs.js` `src/routes/play-done.js` `src/routes/browseopts.js` `src/routes/play-ack.js` `src/routes/covers.js` `src/routes/play-cancel.js` `src/routes/stats.js` `src/stats-snapshot.js` `src/log-queue.js` `src/search-index.js` `src/play-service.js` `src/subtitle-service.js` `src/thumb-service.js` `src/search-service.js` `src/root-realpath.js` `src/theme-resolve.js` `src/mkv-parse.js` `src/cache-policy.js` `src/play-owner.js`; `public/index.html` `public/app.css` `public/sp-util.js` `public/sp-shell.js` `public/sp-stores.js` `public/favicon.svg` `public/cue-preview.mp4` `public/cue-preview.vtt`; `tools/thumb.ps1` `tools/everything/ev-helper.ps1` `tools/everything/Everything64.dll` | `config/` `logs/` `test/` `docs/` `backup/` `.git/` `.workbuddy/` `desktop.ini` `test-manual/` `tools/dev/` `public/parts.json` 以及"运行时生成"那张表里的全部文件 |

打包与 smoke 入口 (在仓库根执行):

- `npm run pack:release`: 按白名单生成 `dist/LanShelf-<version>/` 与同级 `.manifest.json`, 不修改产品文件. 缺白名单文件, 版本不一致, DLL 哈希不一致或输出目录混入禁止项都会非零退出.
- `npm run pack:release:zip`: 同上并额外生成 `dist/LanShelf-<version>.zip`.
- `npm run check:package`: 生成发布包, 解压到临时目录, 隔离启动 `server.js` 检查 `/` `/settings` 与静态资源, 用真实 `tray.ps1` 检查托盘拉起/退出与端口/PID 回收, 并验证缺 `src/config-store.js` 或 `tray-supervisor.ps1` 时打包失败.
- `dist/` 是打包产物, 已被 `.gitignore` 忽略. 白名单定义在 `tools/dev/package.mjs` 的 `RELEASE_FILES`; 新增运行时模块或静态资产时需同步该清单.
- 发布门禁: 发版前在本地执行 `node tools/dev/gate.mjs --full` (含隔离全量档与全部登记套件). `.github/workflows/gate.yml` 只负责 quick, doc 与 package-smoke 快速检查, 不替代本地全量发布门禁.

### 文档在哪

按 "谁在用" 分开, 各管一类, 互不混放:

| 目录 | 面向 | 内容 | 发布包 |
| --- | --- | --- | --- |
| `README.md` (根) | 使用者 / 运维 | 快速开始, 权限模型, 安全边界, 本索引 | 带上 |
| `test/` | 开发者 (人) | 可执行的自检脚本 (退出码 0 = 全过) 与开发期结论文档 | 可排除 |
| `tools/` | 程序 | 缩略图引擎, Everything 桥接. `dev/` 子目录是开发辅助, 可排除 | **必须带** |

> `docs/` 目录已于 2026-11 归档丢失 (见 `test/README.md` 开头的说明), 其中转封装台账,
> 远程管理协议设计, 认证改造取证三块内容已并入 `test/` 下的定案文档.
> 本文件不再指向 `docs/`; 要找旧内容请按主题搜 `test/定案-*`.


## 共享文件夹用户权限

### 一, 权限与账号总览

每个共享文件夹都带一份 "可见用户" 名单. 名单怎么写, 决定谁能看到它:

| 名单写法 | 含义 |
| --- | --- |
| 省略, 或写 null | 所有人可见, 包括未登录的局域网访客 |
| [] (空名单) | 仅本机可见 |
| ["ain"] | 只有 ain 能看见 |

几句必须记住的语义:

- 权限是 "逐层可见" 的. 访问某层时, 从根到它的每一层都必须对该用户可见. 上级看不见的目录, 拼 URL 直接访问也进不去.
- 某一层被挡住时, 服务端返回 404 (而不是 403). 越权一律按 404 处理, 这样不会通过错误码暴露目录是否存在.
- 子文件夹可以有覆盖规则. 规则从最具体的祖先一层一层往上找, 最近的一层先生效; 都没命中就落到根文件夹的名单上.
- 未登录的局域网访客没有身份, 只能看到 "所有人可见" 的文件夹; 如果没有配置任何账号, 局域网访问会被直接拒绝.
- 本机 (127.0.0.1) 视为本机身份, 不受名单限制.

### 二, 怎么设置

入口: 托盘图标右键 -> **打开设置...** (直接弹出网页设置页); 或者在任何一台电脑上打开网页,
灯箱里的 ☰ -> **高级设置...**; 手机上从列表右上角的 ☰ 进同一个页面.

1. **设置 -> 共享文件夹**: 点 "添加文件夹..." 在弹窗里挑目录(可以一次勾选多个, 蓝灰封面 = 已经在列表里),
   点 "添加 N 个文件夹" 一次加进来. 这个弹窗和共享文件夹分区是**同一套操作**:
   单击只选中 / Ctrl+单击加一个 / Shift+单击从上次点的那格连一片 / 双击(或回车)进下一层 /
   空白处按住拖动框选 / Ctrl+A 全选 / 方向键挪选中 / 右键出小菜单 / 顶上面包屑回退.
   右上角 "🔳 查看"(和分区那颗是同一个控件)里能切 **网格·列表** 和 **小号·中号·大号**,
   两边各自记住偏好. 浮层大小跟着浏览器走: 宽高都是 76%(最多 1180 x 880px), 居中,
   翻目录时窗口大小不变(内容多了在里面滚动).
   浮层里的 Esc 与浏览器返回和共享文件夹一个语义: 在子目录里 = 回上一层, 站在盘符层才退出浮层.
   手机上: 点卡片就是进去. 多选暂时撤了(见下面"共享文件夹"那节的说明), 下一版是长按起手.
   盘符按 Windows 的写法显示成 "备份 (G:)" 这种 **卷标 + 盘符**, 加进来之后卡片上就叫这个名字,
   和资源管理器对得上(没起卷标的盘写 "本地磁盘 (C:)" 这类通称). 名字随时能在首页改.
   已经加过的文件夹直接双击首页卡片就能进去看子目录. 一个文件夹都没添加时页面上会写清这一步怎么走.
   工具条上的 **"隐藏系统文件"**(默认勾选) 管 `$RECYCLE.BIN` / `System Volume Information` /
   `Recovery` / `Boot` / `Documents and Settings` / `$WinREAgent` / `$Windows.~BT` / `$Windows.~WS` /
   `$SysReset` / `Config.Msi` 这类 Windows 系统目录: 勾着就不列出来, 取消勾选就显示. 它是**全局**开关,
   首页文件列表也一起生效. 识别按目录名, 不读取文件属性; 普通目录若与这些名字同名也会被当作系统目录.
2. 进了某个文件夹的目录树之后(顶上面包屑点一下就能回退):
   - 每张卡片左上角都写着这个子文件夹**实际**谁能看: 没单独设过的显示继承来的名单;
     右下角带 "N 条规则" 角标的, 说明这一格有 N 处跟上一层不一样(它自己的独立名单算一处,
     下面挂着的子目录规则与隐藏项各算一处), 点它就能逐条看见;
   - 权限在**上一层**的卡片上改: 子目录回到父层右键(或点右上角 ⋮)选 "可见用户...",
     根自己的名单在配置清单的根卡上改, 和首页同一个姿势;
   - 已配置的根的菜单是 "改名 / 可见用户 / 排序 / 从共享列表移除"(只是从列表拿掉, 磁盘文件不动),
     普通子目录是 "可见用户 / 复制路径",
     有独立规则的再加 "清除本层设置".
   单看"是谁的名单"靠三条: 左上角那颗写着**实际**生效的名单(继承来的也照实写),
   右下角 "N 条规则" 的计数, 以及点开计数后弹窗里的第一段 "这一格 · 独立名单" --
   那一行带着 ↺, 点了就退回跟随上一层(等于撤掉这条独立规则).
   不想看见的子目录: 右键(或 ⋮)选 **"在列表里隐藏"**, 它就不再出现在列表里; 面包屑行的
   "已隐藏 N 项" 点开可以恢复. 这只是列表显示, 磁盘上的文件没动, 也不等于权限 --
   要让**别人**看不见, 用 "可见用户".
   鼠标与键盘和 Windows 资源管理器一致(根文件夹与子文件夹没有任何区别):
   - 单击 = 只选中这一格; Ctrl+单击 = 加/减一个; Shift+单击 = 从上次点的那格连一片;
   - 双击或回车 = 进去; 右键 = 这一格的菜单(右键没选中的格子会先把它选中);
   - 方向键挪选中, Shift+方向 = 扩选, Home / End = 头一格 / 最后一格, Ctrl+A 全选本层,
     Delete = 从共享列表移除(只首页清单层, 带确认框);
   - 空白处按住拖动框选: 面包屑那一行(🏠 共享文件夹 / 隐藏系统文件 / 查看)以下的整片区域都能起手,
     包括卡片排到最后一行之后的下方空白; Ctrl+拖 = 追加;
   - 选中两格以上后在选中的格子上右键(或点 ⋮), 菜单顶会多出一组 "已选 N 项: 设可见用户... /
     从共享列表移除". 目录层这一组不同: 只有选中的里面**真有独立规则**时, 才多一项
     "清除 N 处单独设置..." (两个从没设过的目录不会看到它).
   选中态 = 主色细边 + 封面上的一层淡蓝蒙层 + 名字转主色, 多选时角上另有一颗勾选圈
   (那里平时属于 "N 条规则" 与 "已共享" 角标). **网格·列表** 与 **小号·中号·大号** 都收在工具条那颗
   [🔳 查看] 的下拉里(原来两组分段控件并排在工具条上太占地方), 默认 网格·大号, 手机上没有大小那一组.
   卡片的蓝灰斜纹底**只给有特殊配置的那几张**(改过可见名单 / 挂着子目录规则,
   或者有独立权限,本身就是已共享的根): 其余是普通缩略底, 一眼就能挑出"这几张动过".
   单纯"在列表里隐藏"过几个子目录不触发底纹 -- 那是显示过滤而不是权限配置,
   藏了几项由面包屑那行的 "已隐藏 N 项" 回答.
   驱动器卡显示 💾, 普通文件夹显示 📁.
   首页那颗 [添加文件夹...] 在**标题行右侧**, 只在服务器那台电脑上出现(远程加不了新目录).
   手机: **暂时没有多选入口**. 上一版那套"每格一颗勾选圈 + 底部吸附操作栏"已按用户要求整体
   退回(勾选是常驻控件, 占了卡面又和多选这个低频动作不匹配). 现在手机上点卡片 = 进去,
   上下滑 = 滚动, ⋮ 只回答"这一格自己"(进入 / 复制路径 / 可见用户 / 隐藏), 批量的 [设可见用户] /
   [隐藏文件夹] / [移除] 等动作要等下一版手势落地.
   下一版定案: **长按起手 + 滑动连选**(仿 Google Photos) -- 长按任一格进入多选并选中它,
   保持按住滑过一串即连续选中, 抬手结束; 多选态下轻点切换,上下滑仍可滚动; 底部吸附操作栏
   随多选态出现. 实现方案与改动范围见 `test/定案-多选返回键退多选-2026-11-10.md` 与
   `test/定案-折叠驻留-2026-11-12.md`.
3. 规则的含义: 一条规则 = 某个子目录 + 允许看见它的账号名单; 从最具体的祖先一层层往上找,
   最近的一层先生效; 没命中就落到根文件夹的名单上.
4. 账号在 **设置 -> 用户与账号** 里添加.
5. 添加第一个账号后, 原先 "所有人可见" 的文件夹会弹一个提示, 提醒你去共享文件夹里收权限.
   看到这个提示就去收一下, 否则新账号登录后能看到全部文件夹.
6. 改动立即生效, 刷新网页就能看到; 磁盘上的文件不会被改动或删除.

> 这些分区默认**只能在本机改**: 手机 / 别的电脑从局域网打开时, 管理分区是只读的, 页面上会写明.
> 需要固定在别的电脑上改, 打开 "远程管理员" (见第七节), 然后用管理员账号在页面上登录.

### 三, 直链与外部播放器

网页里 "用播放器打开" 和 "复制直链" 给出的链接形如:

```
/file?rel=...&k=...
```

- 这个钥匙 k 是签名时算出来的, 计算过程中把 **签发时的那个用户名** 一起参与哈希, 校验时也用同一个用户去判权限. 所以同一个文件, 不同用户拿到的链接是不一样的.
- 直链等于分享链接: 谁拿到谁能看. 不要把它发到公开的地方 (群聊 / 论坛 / 公网可访问的页面).
- 文件被改名或被替换后, 旧钥匙自动失效, 需要重新复制一次.
- 本机签发的钥匙按 "本机" 身份处理.

### 四, 风险提醒

#### 1. 账号密码走明文 HTTP

- 现象: 账号密码在局域网里以明文形式传输.
- 原因: 登录表单把密码以 JSON 提交, 而访问走的是 http, 没有传输层加密.
- 建议: 只在可信网络里使用; 需要更严的场景就在前面加一层 HTTPS 反向代理, 并确认反代把身份信息传递正确.

#### 2. 登录态是一张 Cookie, 换账号要显式退出

- 现象: 同一台设备上切换账号后, 看到的还是上一个账号的权限.
- 原因: 登录成功会发一张 HttpOnly 的 `fb-sid`, 12 小时不动就失效 (最长 7 天). 浏览器不会因为你想换账号就把它丢掉.
- 建议: 先退出登录再登另一个账号; 验收和测试用无痕窗口. 这条 cookie 只用于**读取** (页面 / 图片 / 视频 / 下载), 能改配置的接口仍然要求管理员会话或本机身份.

#### 3. 需要登录时不再发 WWW-Authenticate (2026-10-23 起)

- 背景: 以前需要登录时返回 `401 + WWW-Authenticate: Basic`. 浏览器收到挑战后会先拿**系统账户**跑一轮 Windows 集成认证 (Negotiate), 密码对不上就写一条 Windows 4625.
- 事故: 用局域网 IP 打开本机页面时, 页面每 60 到 90 秒重载一次就重试一次, 攒到 10 次触发 Windows 账户锁定, 表现为登录界面提示 "引用的账户当前已锁定".
- 现状: 需要登录时, 页面请求给网页登录表单, 接口请求给 401 JSON, 两者都**不带**挑战头, 浏览器因此不会再去试系统账户. Basic 校验仍保留在服务端 -- 显式带 `Authorization: Basic` 的客户端照旧可用, 只是服务端不再主动索要.
- 推论: 在本机请用 `127.0.0.1:8787` 访问 (本机免密); 用局域网 IP 访问自己会走到登录表单.
- 细节与验证记录: 见 `test/定案-认证与裁剪整改-2026-11-12.md` (原文 `docs/auth-content-cookie.md` 已于 2026-11 归档丢失).

#### 4. Everything 的 HTTP / ETP 服务

- 现象: 明明在 Lan Shelf 里收紧了权限, 别人还是能查到文件.
- 原因: Everything 自己的 HTTP / ETP 服务如果也开在局域网上, 别人可以绕过本网页直接查 Everything, 本项目的权限过滤就形同虚设.
- 建议: 把 Everything 的 HTTP / ETP 端口限制在本机 (或直接关掉). 否则 Lan Shelf 这套权限只是 "网页层的礼貌", 挡不住绕过网页的访问.

### 五, 反向代理会让鉴权失效

本项目的 "本机免密" 与 "仅本机可见" 都靠 remoteAddress 判断. 一旦在中间加一层反向代理 (nginx / frp / Cloudflare Tunnel 等), 所有外部请求转发到 127.0.0.1:8787 时, 服务端看到的 remoteAddress 全是 127.0.0.1.

后果: 服务端会把这些请求当成 "本机请求", 鉴权与 "仅本机可见" 全部失效, 外网任何人都能看全部文件夹.

做法: 要么直连 (不用反代); 要么必须在反向代理层自己做访问控制 (认证 / IP 白名单 / 只对内网开放). 不要裸反代.

### 六, 安全边界

本项目的权限是 "网页层的访问控制", 不是文件系统级的访问控制. 任何能直接读到磁盘的人, 或者能绕过本网页访问到后端服务的人, 都不受这套规则限制. 请把本项目的监听端口和上层网络边界一并管好.

### 七, 远程管理员

默认情况下改设置必须在那台电脑上 (127.0.0.1 打开). 想让另一台电脑 (或手机) 也能改, 需要在
**设置 -> 管理员与远程访问** 里把 "允许局域网管理员登录" 打开. 这是一个默认关闭的开关, 只在本机能改.

打开之后:

- 局域网里打开页面的任何人都会看到一条登录栏. 在这条栏里用**管理员账号**登录, 才会拿到配置权.
- 只有角色是 `admin` 的账号能登进来. 普通账号 (`viewer`) 登不进来, 登录栏也不会因此变成管理员.
- 页面会同时告诉你 "你是谁" 和 "你现在能不能改". 没登录时是 `你是 alice, 但没有管理权限`.
- 会话有两道时限: **空闲 10 分钟**(多久不操作自动退) / **绝对 2 小时**(到点必退, 不续). 两个值都能在
  `admin.json` 里调, 也可以在同一个分区里看到自己那条会话的剩余时间.
- 退出登录,改密码,被降级,被删号,关掉远程开关, 都会让已发出的会话**立刻**失效, 不用等过期.

几个刻意的限制:

默认权限 (由设置页的"远程管理员权限"清单逐项决定, 本机永远放行; 逐项表见 [ARCHITECTURE.md 第 4.1 节](docs/current/ARCHITECTURE.md); 全部 21 项含 `sessionsView` 均支持按账号覆盖):

- 默认**开启** 6 项: `log` (运行日志脱敏版) / `audit` (管理审计) / `look` (封面图) /
  `cache` (缓存与清理) / `search` (搜索与索引) / `play` (视频播放).
- 默认**关闭** 15 项: `logRaw` (日志原文) / `sessionsView` (查看全部会话) / `roots` (共享文件夹) /
  `browse` (显示服务器磁盘) / `browseopts` (隐藏系统文件夹) / `grantRole` (设置管理员资格) /
  `adminAcct` (修改或删除管理员账号) / `chanCtl` (开关远程管理) / `sessTtlCtl` (会话时限) /
  `auditDel` (删除审计) / `kickOthers` (下线其他会话) / `kickBatch` (批量下线其他会话) /
  `perms` (修改权限清单) / `sharpPath` (Sharp 路径) / `ffmpegPath` (FFmpeg 路径).

默认关闭时的限制:

- 远程管理员**不能授予或撤销管理员**: "设为管理员 / 撤销管理员" 走 `grantRole`, 默认关闭.
  开启后远程也能改角色, 所以它属于最高危的一档.
- 远程管理员**只能管普通账号**: 未开 `adminAcct` 时, 远程对 `admin` 账号 (含自己) 的改密 / 删除一律 403;
  开启后可改可删管理员账号, 但改角色仍要 `grantRole`.
- 远程管理员**看不到服务器磁盘目录**, 也**不能改共享文件夹**: 列目录走 `browse` (默认关闭); 共享文件夹的写入口 (新增 / 修改 / 删除, `/api/roots` POST) 走 `roots` (默认关闭). 注意读不受 `roots` 闸限制: `/api/roots` GET 与 `/api/config?full=1` 对已登录远程管理员即可返回共享文件夹清单与覆盖表; 开启 `roots` 后远程也能新增或修改共享文件夹, 确认文案会提示"指向盘符根的条目加文件直链等于整块磁盘可读".
- 远程管理员**改不了远程开关本身** (`chanCtl`), 也改不了会话时限 (`sessTtlCtl`) 与权限清单 (`perms`); 三项均默认关闭.
- 远程读运行日志默认**脱敏**: 盘符绝对路径抹成 `...\文件名`, 与账号相关的那几行整行去掉; 开启 `logRaw` 后看原文.
- 远程默认只能看到并踢掉**自己那条**会话: 看全部走 `sessionsView` (经 `admPerm` 判定, 按账号 `userPerms` 覆盖优先于全局 `remotePerms`), 踢别人的走 `kickOthers`, `?others=1` 批量走 `kickBatch`; 本机能看到全部并踢任何人.
- 审计默认只追加; 删除 (截断当前审计文件) 走 `auditDel`, 默认关闭, 且清空时补一条留痕.
- 远程管理员默认**不能配置 Sharp/FFmpeg 路径**: 两个动作分别走独立权限 `sharpPath` / `ffmpegPath`, 默认关闭, 即使 `cache` / `play` 开启也不连带放行. 仅允许可信本地目录内的结构完整 sharp 包与 `ffmpeg.exe`; UNC, 相对路径, 临时目录, 不可信目录, 任意 JS 与伪装程序在执行前拒绝. 路径变更写细粒度审计 (`sharp.path` / `ffmpeg.path`). 本机同源页面与托盘令牌仍可配置合法路径.

安全说明 (为什么可以放心打开):

- 登录过程**口令不上链路**. 走的是 SCRAM 的密码学: 服务端只发 salt 与一次性随机数, 浏览器本地算
  PBKDF2 再回一个只能用于这一次的 proof. 所以明文 HTTP 下抓包也拿不到口令, 也拿不到能复用的东西.
  代价是登录时浏览器要算 1 秒左右 (手机上更明显).
- 凭据**不用 Cookie, 也不用 Basic**, 而是浏览器 sessionStorage 里的一串随机 id + 自定义请求头.
  自定义头**表单发不出来**, 因此跨站伪造请求这一类问题结构性消失.
- 会话 id 绑定登录时的来源 IP, 换一台机器拿同一个 id 一律当作无效. 服务端内存里只存它的哈希,
  磁盘上找不到明文 id.
- 登录失败有**两道限速**: 同一个来源 IP 连错 5 次后指数退避 (最长 5 分钟); 同一个用户名跨 IP
  累计错 10 次后锁 15 分钟 (分布式的撞库也拦得住). 被退避的来源 IP 连"取 salt"都拿不到.
- 拿不存在的账号名去登录, 得到的 salt / 轮数 / 报错文案和真账号**完全一样** (服务端用
  `admin-secret.key` 给它造一份确定的诱饵), 所以没法用它来探测有哪些账号.
- 所有管理动作都写 `logs/admin-audit.log` (JSONL, 1 MB 轮转留 3 份). 网页上可查看和下载; 删除 (截断当前文件, 轮转副本保留) 需要 [管理审计] 删除权限 `auditDel`, 默认关闭, 且清空时补一条留痕.

仍然挡不住的: 能中转 TCP 的主动中间人,这台电脑上的本页 XSS,以及 "谁走到这台电脑前谁就是管理员".
这三条见第六节与 `test/定案-远程权限扩充与按账号-2026-11-16.md` 的残余风险一节 (原文
`docs/remote-admin-design.md` 已于 2026-11 归档丢失).

### 八, 未来计划

以下功能本轮不做, 只作为规划记录:

- 新增 GET /api/whoami, 返回 { user, isLocal }, 方便使用者自查 "我当前是谁 / 是不是本机身份". 排障时不用再靠猜.
- "以某用户视角预览权限": 选定一个账号, 直接看这个账号能看到哪些文件夹, 不用真的换账号登录.
- 目标是让 "权限到底有没有生效" 这件事可以自查, 减少第四节的凭据缓存这类误判.
