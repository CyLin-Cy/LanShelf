# T-20261230-07 (A-01) 员工报告

任务编号: T-20261230-07
负责人: w2-fix07
当前状态: review
完成日期: 2026-12-30
证据强度说明: [实测] 实际执行命令并有输出; [读码] 只读当前源码; [推断] 尚未运行验证.

## 1. 改动摘要

- `src/routes/searchcfg.js` [实测]:
  - 进入 handler 后先调用 `c.requireAdmin(req)` 得到 `adm` 与 `isAdmin = !!(adm && adm.ok)`.
  - 仅当 `?probe=1` 且 `isAdmin` 且 `c.admPerm(req, 'search') === true` 时调用 `c.evProbe()` 与
    `c.evApplyProbe()` 并返回 `probed:true`; 其他情况一律跳过探活, 返回 200 缓存状态与 `probed:false`.
  - `requireAdmin` 在 `admPerm` 之前执行, 保证 `req.__adm` 已写入.
  - 根清单改为 `c.rootsFor(c.user)` (缺函数时回退 `c.getRoots()`), 用其结果计算
    `rootCount`/`rootNames`; 非管理员时 `status.indexRoots` 只保留可见根名, 管理员保持原始
    `scanRoots`.
  - 非管理员响应隐去敏感字段: 顶层 `file:''`, `status.indexFile:''`, `status.scanError:''`,
    `status.lastQuery:null`; 管理员 (含本机) 保持完整字段与原有映射.
  - 探活抛错仅在授权路径按原逻辑转成 `{ ok:false, reason:'探活失败:' + msg }`, 经
    `evApplyProbe` 后仍返回 200 与 `probed:true`.
  - 响应 JSON 字段顺序与其它默认值不变.
- `test/q06routes.mjs` [实测]: 3q 段 `mkSc` 新增可控 `user`/`requireAdmin`/`admPerm`/`rootsFor`
  mock. 其中 `requireAdmin` 写入 `req.__adm`, `admPerm` 只有在 `req.__adm.ok` 为真时才放行,
  `rootsFor` 按 `server.js` 的 `rootsFor(user)` 语义过滤 (null 全量, 空串/缺失为空, 字符串按
  `users` 名单匹配, 省略 `users` 全员可见). 更新原有断言并新增 A-01 四组用例 (a)-(d).
- `test/admsec.mjs` [实测]: 末尾新增第 14 节真实 HTTP 对照 (13 条断言), 覆盖本机管理员,远程
  viewer 内容用户 (fb-sid),远程管理员 `search=false` 三种身份, 以及 `?probe=1`.
- `server.js` [读码]: 未修改. `mainRouteTable` 分派上下文已注入 `requireAdmin`, `admPerm`,
  `rootsFor`, `user`, `getRoots`, `getSearchRuntime`, `SEARCH_CFG_FILE`, `SEARCH_IDX_FILE`,
  `evProbe`, `evApplyProbe` 等全部依赖.
- 未修改 `src/routes/searchcfg-post.js`, `public/index.html`, `src/search-service.js` 及其它文件;
  未执行 `git commit`/`git push`.

## 2. 权限矩阵

| 请求身份 | isAdmin | admPerm(search) | roots 来源 | file/indexFile/scanError/lastQuery | ?probe=1 |
| --- | --- | --- | --- | --- | --- |
| 本机 (viaLocal, user null) | true | true (本机放行) | rootsFor(null) 全量 | 完整 | 调 evProbe/evApplyProbe, probed true |
| 远程管理员, search=true | true | true | rootsFor(user) 按 users 过滤 | 完整 | 调 evProbe/evApplyProbe, probed true |
| 远程管理员, search=false | true | false | rootsFor(user) 按 users 过滤 | 完整 (isAdmin 为真) | 不调探活, 200, probed false |
| 远程普通内容用户 (viewer) | false | 不调用 | rootsFor(user) 按 users 过滤 | '' / '' / '' / null | 不调 admPerm/evProbe/evApplyProbe, 200, probed false |
| 匿名或未登录 | - | - | - | 路由前由 checkAuth 返回 401 | 不进入 handler |

根过滤说明: `rootCount`/`rootNames` 使用 `rootsFor(c.user)`; 非管理员 `indexRoots` 再按
`rootNames` 集合过滤; 管理员保持原始 `scanRoots`. 不可见根名不会出现在 rootNames 与
indexRoots; 响应全文由 admsec 第 14 节对受限根名,查询词,数据目录绝对路径做了字符串断言.

## 3. 请求/响应证据

### 3.1 路由单测 (test/q06routes.mjs, 3q 段)

[实测] 新增/更新断言覆盖:

- (a) 远程管理员 (`user:'boss'`, `viaLocal:false`, `requireAdmin().ok` 真, `admPerm('search')` 真):
  调用顺序 `admin,perm,probe,apply,rt,rootsFor`; `probed:true`; `probe` 1 次,`apply` 1 次;
  `file/indexFile/rootNames/indexRoots/scanError/lastQuery` 完整保留.
- (b) 远程普通内容用户 (`user:'viewer'`, `admin:false`, `?probe=1`, 甚至注入 `probeErr`):
  `probed:false`; `admPerm` 0 次,`evProbe` 0 次,`evApplyProbe` 0 次; `rootCount` 1,
  `rootNames` 仅 `music`, `indexRoots` 仅 `music`; `file === ''`, `indexFile === ''`,
  `scanError === ''`, `lastQuery === null`; 响应 JSON 全文不含受限根名 `电影`/`secret-root`,
  查询词 `secret-query-word`,配置路径 `C:\\cfg`,错误路径 `E:\\secret` 与 `query-err`.
- (c) 有管理会话但 `admPerm('search')` 为假: 调用顺序 `admin,perm,rt,rootsFor`; `probed:false`;
  `evProbe`/`evApplyProbe` 未调用; `file/indexFile/scanError/lastQuery` 完整, `rootNames`
  (boss 可见 `电影` 与 `music`) 与 `indexRoots` 均未过滤.
- (d) 授权远程管理员探活抛错: `probeErr='remote-boom'` -> `evApplyProbe({ok:false,
  reason:'探活失败:remote-boom'})`, HTTP 200, `probed:true`.
- 原有用例同步更新: 本机无 probe 返回 200/`probed:false`; 根计数改用 `rootsFor` 且
  `getRoots` 不再被调用; 既有字段映射/引擎模式/稀疏运行时断言保留.

### 3.2 真实 HTTP 对照 (test/admsec.mjs, 第 14 节)

[实测] 测试在临时数据目录自起 `server.js` (PORT 8795, SEARCH_ENGINE=index), 通过
`POST /api/roots` 添加受限根 `SECRET_ROOT_X` (`users:['boss']`), 并用
`GET /api/search?q=SECRET_QUERY_TOKEN_XYZ&scope=all` 写入 `lastQuery.q`. 实际结果:

- 本机管理员 `GET /api/searchcfg`: 200; `file` 与 `indexFile` 均为非空绝对路径;
  `rootNames` 含 `MAIN` 与 `SECRET_ROOT_X`; `lastQuery.q === 'SECRET_QUERY_TOKEN_XYZ'`.
- 本机管理员 `GET /api/searchcfg?probe=1`: 200, `probed:true`; `status.everything.checkedAt`
  由 0 变为大于 0 的时间戳 (证明走了 `evProbe`/`evApplyProbe`).
- 远程 viewer 内容用户: 用 `carol` 经 `POST /api/login` 远程 (127.0.0.21) 登录取得 `fb-sid`,
  带 Cookie 请求:
  - `GET /api/searchcfg`: 200; `file === ''`, `status.indexFile === ''`,
    `status.scanError === ''`, `status.lastQuery === null`;
    `rootCount === 1`, `rootNames === ['MAIN']`; `indexRoots` 不含 `SECRET_ROOT_X`, 且每个
    元素都在 `rootNames` 内; 响应全文不含 `SECRET_ROOT_X`, `SECRET_QUERY_TOKEN_XYZ`,
    数据目录 `dataDir`, 受限根路径 `path.join(ROOT, 'test')`.
  - `GET /api/searchcfg?probe=1`: 200, `probed:false`, `status.everything.checkedAt` 与
    本机探活后的值完全相同 (证明未调用 `evProbe`/`evApplyProbe`), 敏感字段仍隐藏.
- 远程管理员 `boss`, 本机临时将全局 `search` 置 false 后
  `GET /api/searchcfg?probe=1`: 200, `probed:false`, `checkedAt` 未变; 同时
  `file`/`indexFile` 非空,`lastQuery.q` 仍为 `SECRET_QUERY_TOKEN_XYZ` (isAdmin 完整字段).
  随后本机恢复全局 `search:true`.

## 4. 测试命令与真实输出

| 命令 | 结果 |
| --- | --- |
| `node --check src/routes/searchcfg.js` | exit 0 |
| `node --check server.js` | exit 0 |
| `node --check test/q06routes.mjs` | exit 0 |
| `node --check test/admsec.mjs` | exit 0 |
| `node test/q06routes.mjs` | `1005 通过 / 0 失败` |
| `node test/admsec.mjs` | `262 通过 / 0 失败` (第 14 节 13 条全部 OK) |
| `npm run check:doc` | `COUNTS selected=6 passed=6 failed=0 skipped=0` / `SUMMARY 6/6 通过` |
| `npm test` | `COUNTS selected=10 passed=10 failed=0 skipped=0` / `SUMMARY 10/10 通过` (`--tier=quick`) |
| `node test/searchidxasync.mjs` | `searchidxasync: 104 通过 / 0 失败` |
| `node test/numcheck.mjs` | `通过 75 / 失败 0` |
| `node test/q07syncfail.mjs` | `36 通过 / 0 失败` |
| `node test/p0fix.mjs` | `77 通过 / 0 失败` |
| `node test/q07stores.mjs` | `q07stores: 70 通过 / 0 失败` |
| `node test/q07behavior.mjs` | `通过 152 / 失败 0` |
| `node test/synclive.mjs` | `通过 121 / 失败 0` |

过程记录: 首次 `npm run check:doc` 因新增的 `test/admsec.mjs` 标签里有一个全角顿号
(U+3001) 导致 `fwlint` 失败 (1 处). 改为 ASCII 逗号后复跑 `check:doc`, `fwlint` 1015 文件
零全角, 6/6 通过. 后续 `npm test` 10/10 通过.

## 5. 残余风险

- `GET /api/searchcfg` 仍为 `auth:'content'`: 任何已登录内容用户仍可看到非敏感的
  `cfg/defaults/effective/envLocked/envValues`,索引计数,引擎状态与 `status.everything`
  等运行态数字. 这是本任务验收口径内的保留面.
- `status.everything` 原样透传 `evStatus()`; 其中 `error` 字段来自 Everything 助手状态文本,
  本任务未对其做额外路径脱敏, 仅按验收要求过滤根名/路径/查询词相关字段. 若后续把
  Everything 错误文本纳入敏感面, 需另案评估.
- `indexRoots` 过滤依赖根名唯一; 若 `normalizeRoots` 允许同名根, 过滤集合仍按名字匹配,
  不会泄露额外信息, 但可能出现同名根的计数展示歧义. 当前配置层行为未在本任务改动.
- `npm test` 的 `--tier=quick` 只选静态门禁套件; 真实 HTTP/浏览器回归通过上述定向套件补充
  实测, 未运行完整 `--iso` 全量门禁.
- 工作区存在其它未跟踪任务目录 (`docs/work/T-20261230-08/`), 未触碰, 未提交.

## 6. 证据强度

- [实测]: 路由单测, admsec 第 14 节真实 HTTP 对照, check:doc, npm test, 上述定向套件.
- [读码]: `server.js` 的 `mainRouteTable` 注入清单, `rootsFor`/`requireAdmin`/`admPerm`
  的语义, `searchcfg-post.js` 与前端不受影响.
- [推断]: 未运行完整 `--iso` 门禁的其余套件对本改动无直接依赖.
