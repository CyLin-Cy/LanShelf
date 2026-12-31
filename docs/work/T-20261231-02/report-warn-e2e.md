# T-20261231-02 warn-e2e 交付报告

角色: warn-e2e (子代理)
日期: 2026-12-31
证据说明: 未特别标注的结论均为 [实测]; 仅阅读源码的判断标 [读码].

## 交付文件

- `test/configwarn.mjs` (新增): 配置告警迁入设置页分区端到端回归. 自起临时 `server.js` 实例 (临时 `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA`), 启动前在临时数据目录写入损坏的 `folders.json` 与 `users.json` (内容 `{bad`), 再用 headless Chrome CDP 驱动 `/` 与 `/settings`. 端口默认由 `freePort` 动态分配, 可用 `CW_PORT` / `CW_CDP_PORT` / `CHROME_PATH` 覆盖; 不触碰真实 8787 / config / logs / 账号.
- `test/runall.mjs` (修改): `SUITES` 登记 `id: 'configwarn'`, `file: 'configwarn.mjs'`, `base: false`; 同时加入 `GROUPS.settings` 与 `GROUPS.ui` (该套件读取 `public/index.html` 与 `public/app.css`, 并按设置分区行为断言). 既有分组顺序未调整, 仅在 `homecardprefs` 之后插入.
- `docs/work/T-20261231-02/report-warn-e2e.md` (新增): 本报告.

未修改产品文件或其他测试文件; 未执行 git commit / push.

## 断言覆盖 (对应任务要求)

1. 旧黄条移除: 静态断言 `public/index.html` 无 `cfgWarn` / `showConfigWarning`, `public/app.css` 无 `cfgWarn`; 无两条 sharp 长文案; 运行时主页与设置页均无 `#cfgWarn` / `.cfgwarn`, `typeof window.showConfigWarning === 'undefined'`; `/api/config?full=1` 与 `/api/config` 均无 `warnings` 键.
2. 本机管理员主页损坏空态: 标题 `文件夹配置损坏, 列表已停用` 与副文案逐字断言; `#main` 内按钮 `去设置页修复` 且 `data-open-set="folders"`; 点击后进入 `/settings` 的 folders 分区; `state.cfg.foldersBroken === true` 与 `configBroken.folders === true`.
3. folders 分区: `.warnbar` 为 `#spFoldersBody` 第一个子元素, `role=note`, 无 `role=status` 与 `aria-live`; 文案与 brief 逐字一致 (`#wbFoldersTxt`); `#spFolders.sec-warn` 与 `#spNav button[data-sec="folders"].nav-warn`; 按钮顺序为左 `不再提示` (ghost, `data-warn-dismiss="forever"`, title 正确) / 右 `暂不提示` (`once`, title 正确), 并检查左右几何位置; 设置空态文案 `清单读取失败. 点下方按钮添加文件夹即可修复.`. 暂不提示: 条消失, 告警色保留, 不写 localStorage, 同分区 `spRenderFolders()` 重画仍隐藏, 切到 cue 再回 folders 条复现. 不再提示: localStorage `fb-sp-warn-dismiss-v1` 含 `folders-broken`, 条消失, 告警色保留, 切分区再进入仍隐藏, `Page.reload` 后仍隐藏. 修复: 页面内 `await spSaveFolders([{name:'msgfix', path: mediaDir}], null)` 返回 true; 条与告警色消失, 列表出现 `msgfix`, localStorage 清除 `folders-broken`; 服务端 `/api/config?full=1` 的 `configBroken.folders === false`, `users` 仍为 true, `authRequired === true`, 无 `warnings`; 磁盘 `folders.json` 为合法 JSON 且含 `msgfix`. 关闭设置回主页后损坏空态消失并显示 `msgfix`.
4. 复发语义: 页面内 `spWarnReconcile({configBroken:{folders:false,users:false}})` 清掉两项; `spWarnReconcile({})`, `spWarnReconcile({configBroken:null})`, 缺 `users` 布尔字段时均不清 localStorage; `{folders:false, users:true}` 只清 `folders-broken` 保留 `users-broken`.
5. users 分区: `.warnbar` 首个子元素, `role=note`, 无 `role=status` / `aria-live`; 文案与 brief 逐字一致 (`#wbUsersTxt`); `#spUsers.sec-warn` 与 users 导航 `nav-warn`; 空态含 `账号名单读取失败. 添加一个账号后会重建 users.json.`; 空名单且 `authRequired === true`; 不再提示写 `users-broken` 且重新进入仍隐藏; 修复: 页面内 `await spSaveUser('set', 'WarnFix', <临时夹具口令>, null)` 返回 true, 之后条与告警色消失, 列表出现 `WarnFix`, 空态文案消失, localStorage 中 `users-broken` / `folders-broken` 均被清除; 服务端 `configBroken.users === false` 且 `authRequired === true`, 磁盘 `users.json` 为合法 JSON 且含 `WarnFix`. 临时夹具账号只存在于本次临时数据目录, 运行结束随临时目录删除, 未写入真实 config.
6. 远程 / 未登录响应与远程管理员视角: users 损坏期间远程请求 `/api/config` 返回 503 且响应不含 `warnings` / `configBroken` / `dataDir` / `appDirWritable` / `foldersBroken`; 修复后远程未认证请求返回 401 且不泄露这些键; 用临时普通账号 `WarnFix` 经 Basic 认证, Host 为局域网名 (TCP 仍连本机回环) 请求 `/api/config` 返回 200, `me.viaLocal === false`, `me.admin === false`, 响应无 `warnings` / `configBroken` / `dataDir` / `appDirWritable`, `foldersBroken` 为布尔 false; 该远程普通账号请求 `?full=1` 返回 403. 页面内模拟远程管理员 (`me.admin=true, viaLocal=false`, `configBroken` 两项 true) 调 `spWarnSync` 并重画两分区: 无告警条与告警色; 再模拟普通远程用户 (`foldersBroken=true`, 无 `configBroken`): 无告警条与告警色, `spWarnBar` 返回空串; 之后 `spLoadConfig()` 恢复真实本机配置.
7. 程序信息: 切到 status 分区并等待 `/api/stats` 数据与 4 个折叠面板; `#spStatusBody .sp-linerow` 中存在 `.lab` 为 `数据目录` 与 `程序目录` 两行; 数据目录值 (含 `span.sp-path`) 规范化后等于临时数据目录; 程序目录行值为 `可写`, 无 `.no` 标记; 状态区文本无 `undefined` / `NaN`. 不可写分支未起真实只读程序目录实例 (任务允许跳过), 由静态断言覆盖: `span.no` 内容 `不可写`, 相邻 `span.src` 含 `配置已放在数据目录`, 源码存在 `appDirWritable === false` 分支; CSS 含 `.sp-cur .no{color:var(--warn)}` 标黄规则.
8. 主页非本机 / 非管理员空态: 页面内保存原 `state.cfg` 与 `state.items`, 清空 `state.items` 后分别构造 `state.cfg` (非本机普通用户, `foldersBroken:true`; 非本机管理员, `foldersBroken:true`; 本机健康空) 调 `render()`: 前两者显示 `暂无可用文件夹` 与副文案, 无修复按钮; 健康空显示 `尚未添加任何文件夹` 且按钮为 `添加文件夹`; 最后恢复原 `state.cfg` / `state.items` 并重画. 未改变服务端真实数据.
9. JS 异常: 全程 `Runtime.exceptionThrown` 0 条, `Log.entryAdded` 中 level=error 0 条, 最终主页 `window.__errs` 为空.
10. 清理: 成功结束时关闭 CDP WebSocket, 杀 Chrome 与 server 进程树, 删除本次临时目录; 失败时保留临时目录并打印路径. 首次失败运行留下的临时目录已手动删除.

## 静态断言 (在启动服务前执行)

- `public/index.html`: 无 `cfgWarn` / `showConfigWarning`; 无两条 sharp 长文案; 含 folders / users 告警条逐字文案; 含本机与非本机主页损坏空态文案; 含 folders / users 设置空态文案; 含 `class="no">不可写` 与 `class="src">...配置已放在数据目录` 结构及 `appDirWritable === false` 分支.
- `public/app.css`: 含 `.warnbar`, `.sp-sec.sec-warn`, `.sp-nav button.nav-warn`, `.sp-cur .no{color:var(--warn)}`, 并保留全局 `.warn` 规则.

## 检查命令与结果 [实测]

| 命令 | 结果 |
| --- | --- |
| `node --check test/configwarn.mjs` | exit 0 |
| `node --check test/runall.mjs` | exit 0 |
| `node test/configwarn.mjs` (首次) | 110 通过 / 3 失败; 失败均为主页空态夹具未清空 `state.items`, 非产品缺陷 |
| `node test/configwarn.mjs` (修正夹具后复跑) | 113 通过 / 0 失败 |
| `node test/runall.mjs --only=configwarn` | `[ok] configwarn 113 通过 / 0 失败`, 5.9s; `COUNTS selected=1 passed=1 failed=0 skipped=0`; 端口预检 0 个固定端口 |
| `node test/fwlint.mjs` | 1122 文件, 零全角 |
| `node test/commentlint.mjs` | 扫描 190 文件, 违规 0 处 |

## 待办 / 交接事项

- 产品改动由 lead 并行完成; 本次实跑时 `public/index.html` / `public/app.css` / `src/routes/config.js` 已包含对应实现, 因此 113 条断言为真实通过. 若后续 lead 调整告警条 DOM 或文案, 需同步更新 `test/configwarn.mjs` 的选择器与逐字断言.
- 本套件只跑过 `--only=configwarn`; `settings` / `ui` 整组与 quick / full 档由 lead 汇总复跑. 套件已登记进 `GROUPS.settings` 与 `GROUPS.ui`, 也会进入默认全量 (未标 groupOnly).
- `appDirWritable=false` 的真实实例未覆盖 (任务允许跳过); 如后续需要端到端覆盖不可写分支, 可在只读程序目录实例上追加, 目前由静态断言覆盖文案与结构, 可写态由真实实例断言.
- 本套件断言依赖 `public/parts.json` 与 `PROJECT-MAP.md` 由生成器刷新后的状态; 本次实跑时 `parts.json` 已不含 `showConfigWarning`.
- 未执行 git commit / push.
