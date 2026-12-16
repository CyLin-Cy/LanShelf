# T-20261215-02 员工报告

任务编号: T-20261215-02

对应任务要求: 核实并修复审阅报告列出的五项 P0 缺陷, 补齐真实 HTTP 与磁盘夹具回归, 同步当前架构契约和冲突台账.

## 修改文件

- `server.js`: 修复五项 P0 缺陷.
- `test/p0fix.mjs`: 新增黑盒与单元混合回归, 共 75 条断言.
- `test/p0-gate.mjs`: 独立复核回归, 共 54 个通过项 (含夹具与实例启动 OK), 覆盖直接播放准入, 命中已有缓存及全部显式踢出入口.
- `test/trimplan.mjs`: 为新的 `effectiveCapLimit` 依赖补测试桩, 保留原有环境变量对拍用例.
- `test/runall.mjs`: 登记 `p0fix` 为显式按需套件, 不加入默认全量.
- `docs/current/ARCHITECTURE.md`: 增补持久化, 缓存上限, 会话, 清理任务边界.
- `docs/current/CONFLICTS.md`: 追加 P0 修复记录, 逐项关联代码符号与回归.
- `docs/work/T-20261215-02/`: 本任务包和验收记录.
- `docs/decisions/README.md`: 决策记录入口与模板.

## 修复前确认

`[实测]` 在未修改产品代码前运行新增测试, 观察到:

- 网页手动 1 GB 上限下, 旧的 `planTrim` 仍只看环境变量, 1.2 GB 逻辑文件请求直接进入 `converting:true`, 未被拒绝.
- 把三份配置的 `.tmp` 写路径构造成目录模拟写盘失败, `video`, `cap`, `search`, `transcoder` 四条实际管理请求均回 200; `cap` 返回中 `capModeEffective:"auto"` 却按新 `capFixed:3` 算出 3 GB, 出现内存提交与配置分叉.
- 原始内容会话在改密码和降为 viewer 后仍能返回 200; 未改动的用户 Cookie 为对照.
- 服务第一次 HTTP 成功后两个上次进程的半成品仍存在, 在 15 秒后清理点新产生的半成品被删.
- 原始 `cleanOldThumbs` 没有单例; 旧配置快照回写会覆盖期间的配置.

## 实际完成的修改

### P0-1 缓存上限

- `planTrim(root, needBytes, limitIn)` 接受显式策略上限, 未传时调用 `effectiveCapLimit()`; 不再读取进程级 `PLAY_CACHE_MAX`.
- `admitPlay` 将已经读取的 `capLimit` 传给 `planTrim`; `trimPlayCache` 读取 `effectiveCapLimit()` 后传入. 环境变量优先于网页手动和自动模式; 不限模式返回空计划. 磁盘不足的准入错误分支也只读取总量, 不误删缓存.
- `ensurePlayable` 先判断缓存命中和同键在途任务, 未命中且没有在途任务才调用 `admitPlay`; `/api/play/status` 与直接 `/api/play` 都走这一条判断. 直接入口不在登记任务前重复做准入, 只按 `ensurePlayable` 的返回处理; 已有缓存命中返回原产物, 不受新上限重新拦截.
- `convertPlayable` 先清理候选, 再用 `planTrim` 复核实际剩余总量与同一策略上限; 被占用或拒绝删除导致清理后仍超出时抛出带 `refused:'cap'` 的错误. 直接 `/api/play` 捕获 `ensurePlayable` 的准入错误并返回 507/503 及结构化拒绝字段, 后台任务记录失败, 不启动 ffmpeg.

### P0-2 写盘失败

- `writeFileAtomic` 把写临时文件和重命名放在同一 `try` 中, 任何一步失败清理 `.tmp` 后继续抛出.
- `persistCfgOrThrow` 包装写盘错误并标记 HTTP 500; `setThumbCfg`, `setSearchCfg`, `setThemeCfg` 只在写盘成功后提交内存及失效缓存戳.
- `/api/thumbcache` 与 `/api/playcfg` 的管理动作捕获配置错误并返回 500; `/api/searchcfg` 的 `set` 和 `defaults` 捕获后返回 500; 普通后台调用继续由调用方处理异常. 写失败发生在后续状态同步或缓存清理之前.
- `theme.json` 当前没有 HTTP 写路由; 其 setter 同样改为先写盘后提交, 启动初始化失败时不使服务崩溃.

### P0-3 会话失效

- `userKeyEpoch` 绑定凭据派生值和角色; 内容会话创建时记录该值, 每次读取时实时核对账号与当前值.
- `dropUserSessions` 同时清理同账号的内容会话和管理会话; `dropContentSessionsFor` 按明确受影响账号撤销内容会话; `contentSessionFrom` 对失败绑定立即删除对应 Cookie 的记录.
- 改密码, 改角色和删号后旧内容会话立即返回 401. 显式踢出按入口区分: `?sid=` 精确删除目标管理会话并撤销该账号的内容会话; `?user=` 撤销账号级管理会话与内容会话; 远程自踢仅删除当前管理会话但撤销本人内容会话; `?others=1` 对实际被删除管理会话的账号以及远程发起者撤销内容会话, 不越过 `kickBatch` 权限误撤他人. 另一账号内容和同账号重新登录仍正常.
- `clientIp` 对 IPv4 映射的回环地址统一记账, 避免限速或会话 IP 校验出现两种表示.

### P0-4 启动清理

- 将全量 `sweepCacheTmps({ all: true })` 和 `sweepSubOrphans` 移到 `server.listen()` 之前.
- 删除监听后的 15 秒全量清理与 20 秒孤儿清理定时器; 保留每 6 小时的周期清理和清理器内部 24 小时年龄保护.
- 启动前全量清理失败只记日志, 服务仍可启动.

### P0-5 自动清理并发

- `cleanOldThumbs` 以 `cleanSweepInFlight` 保存进行中的 Promise, 相同时间只执行一趟清理.
- 清理实际逻辑提取为 `runAutoClean`; 收尾时重新读取当前配置并只写入 `lastClean*`. 统计写盘失败只记日志, 不覆盖用户配置.

## 实际执行的检查

```text
node test/p0fix.mjs
  P0-1 单元 11 条, 网页上限与环境变量优先 13 条通过
  P0-2 写盘失败回滚, 恢复写入和重启一致性 21 条通过
  P0-3 管理登录, 内容会话与撤销对照 27 条通过
  P0-4 启动确认与延迟保护对照 3 条通过 (含 fixture 启动 1 条)
  分段原始 OK 共 75 条; 单元段前 7 条为缓存上限, 后 4 条 (单例/单次日志/保留用户修改/合并统计) 属于 P0-5, 不重复计数.
node test/runall.mjs --only=p0fix
  SUMMARY 1/1 通过, 31.5s
node test/p0-gate.mjs
  D2 直接 /api/play 20 条 (含夹具/实例启动 OK), D1 显式踢出 34 条 (含夹具/实例启动 OK); 合计 54 通过 / 0 失败
node test/runall.mjs --only=p0gate
  SUMMARY 1/1 通过, 10.0s
node test/trimplan.mjs
  51 通过 / 0 失败
node test/admit.mjs
  21 通过 / 0 失败
node test/capcheck.mjs
  通过 26 / 失败 0
node test/admcheck.mjs
  66 通过 / 0 失败
node test/admsec.mjs
  212 通过 / 0 失败
node test/transcodecheck.mjs (TC_PORT=8971/8978)
  transcodecheck: 通过 131 条, 失败 0 条
node test/fwlint.mjs
  [ok] fwlint 299 文件, 零全角
node test/runall.mjs --only=doc
  SUMMARY 6/6 通过, 4.2s; commentlint 5 处在基线 32 内
git diff --check
  退出 0, 无输出
```

## 未解决冲突与边界

- P0 条目在 `CONFLICTS.md` 状态为 `fixed`, 等待独立验收复核后关闭.
- `test/trimplan.mjs` 的既有对拍夹具补充 `effectiveCapLimit` 桩, 适配 `trimPlayCache` 的统一上限入口; 其余既有产品测试未改.
- 默认全套测试, 其他浏览器组及 P1/P2 项不在本任务范围; 没有改动真实 `config/` 或真实缓存, 也没有提交或推送.
- 临时夹具仅位于系统临时目录; 测试 `finally` 清理, 实际配置未写入. 调试期的遗留目录和进程已清理确认.

## 首轮独立复核退回后的修订

`verifier-02` 首轮结论为 `[RETURN]`, 已在 `verdict.md` 记录. 本轮修订:

- D1: 显式踢出各分支按目标管理会话实际影响范围补齐内容会话撤销; 新增真实 HTTP 回归覆盖远程 `?sid`, 远程自踢, 远程与本机 `?others=1`, 大小写账号 `?user=` 及正反对照.
- D2: `ensurePlayable` 统一检查策略, 直接 `/api/play` 在登记任务前返回 507; 新增 `trimPlayCache` 后的剩余量重验; 用临时 ACL 拒绝删除两个 600 MB 夹具候选, 保留其余 100 MB 可删, 实测清理后仍超限返回 507 且不产出新片. 不限模式和环境变量覆盖均有通过对照.
- D3: 本节以上已校正各段计数与共享归属, 并同步 `ARCHITECTURE.md` 中直接播放准入与显式踢出粒度. 静态和 doc 检查在修订后复跑; 受影响的 `p0fix`, `p0-gate`, `transcodecheck`, `admcheck`, `admsec` 已复跑通过.

## 第二轮独立复核 D4 的修订

`verifier-02` 第二轮结论为 `[RETURN]`: 直接 `/api/play` 在入口提前 `admitPlay`, 导致命中已有缓存也会在总占用超出网页上限时被 507 拦截. 本轮修订:

- 移除直接 `/api/play` 登记任务前的重复 `admitPlay`; 让 `ensurePlayable` 先检查缓存命中和同键在途任务, 只有需要新起转封装时才执行准入. 该入口的 catch 保留结构化 507/503 拒绝处理, `convertPlayable` 清理后的重验不变.
- `test/p0-gate.mjs` 增加命中场景: 手动 1 GB 上限下生成并保留可播放缓存, 再放入 1.1 GB 当前 mtime 受保护大文件; `/api/play/status` 与直接 `/api/play` 都返回命中, 直接入口 200 有效媒体, 不新增转封装完成事件, 不删除大缓存. 原有 507 拒绝, 不限模式, 环境变量覆盖, 清理失败重验均保留并通过; 当前 p0-gate 为 54 通过 / 0 失败. `p0fix` 75, `transcodecheck` 131, `capcheck` 26, doc 6/6, fwlint 299 零全角 均在修订后复跑通过.

## 最终验收

独立验收者 `verifier-02` 在第三轮及最终只读复核后给出 `[PASS]`; 先前 D1/D2/D3/D4/D5 均已闭合. 最终 `verdict.md` 记录了检查结果与验证范围: 两项新增回归均通过, 五项 P0 修复在本任务范围内结案. 最终只读复核发现并已由验收者修正的验收记录标点问题已通过 `fwlint` 与 doc 套件复核. 未运行默认全量或其他浏览器组, 未执行 git commit 或 git push.
