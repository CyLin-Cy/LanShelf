# T-20261229-04 任务包: 安全边界整改

任务编号: T-20261229-04

任务名称: 统一路径权限模型并修正 429 认证响应

基线提交: 6cf7c4e

负责人: lead

## 目标

1. 修复 F-01: 拒绝或规范化 `.`/`..` 路径段, 防止绕过文件夹覆盖权限.
2. 修复 F-02: 对 junction/符号链接的真实目标执行同样的权限判定, 防止根内链接暴露受限子树.
3. 修复 F-03: 429 限速响应不发送 `WWW-Authenticate: Basic`; API 返回 JSON, 文档请求返回 HTML.
4. 增加路径权限和 429 响应的回归测试.

## 背景摘要

审查报告 F-01 至 F-03 已复现:

- 远程普通账号访问 `Media/./private` 和 `Media/x/../private` 返回 200, 直接访问 `Media/private` 返回 404.
- 根内 junction `MAIN/public/leak` 指向 `MAIN/private` 时, 远程普通账号可列举和读取 `secret.txt`.
- 连续失败后 429 响应带 `WWW-Authenticate: Basic realm="Lan Shelf"` 且正文为 HTML.

详细证据见桌面审查报告:

`C:\Users\CyLin\Desktop\12.29\LanShelf-全面审查结论-2026-12-29.md`

## 覆盖问题

- F-01 [P0]: `.`/`..` 路径段绕过文件夹覆盖权限.
- F-02 [P0]: 根内 junction 绕过文件夹覆盖权限.
- F-03 [P1]: 429 响应发送 Basic 挑战且 API 返回 HTML.

## 允许修改的文件

- `server.js`
- `src/root-realpath.js`
- `test/q01trust.mjs`
- `test/q06routes.mjs`
- 新增路径权限回归测试文件, 例如 `test/pathperm.mjs`
- `test/runall.mjs`, `test/README.md`
- `docs/work/T-20261229-04/**`

若需要修改其他文件, 先在 status.md 登记原因并确认不与 T-20261229-05 的 `server.js` 接线冲突.

## 只读范围

- `public/`, `tray.ps1`, `tray-supervisor.ps1`, `src/play-*`, `src/routes/play-*`.
- `docs/current/` 作为契约参考, 本任务只读.

## 明确排除

- 不修任务身份, 取消文案, 搜索索引, 设置页交互, 托盘监督.
- 不改共享文件夹并发保存逻辑.
- 不改真实配置, 日志或用户数据.

## 已知候选事实

- `canAccess` / `canAccessOne` 未归一化点段 [读码].
- `resolveCandidate` 使用 `path.resolve`, 会把点段解析到受限目录 [读码].
- `entryKindOf` / `resolvePathUnfiltered` 只检查真实目标是否在根内, 未检查真实目标的权限 [读码].
- F-01 点段绕过和 F-02 junction 绕过均已用隔离临时实例复现 [实测].
- F-03 的 429 响应头已实测; `/api/config` 走同一 `sendTooManyAuth` 分支 [实测]/[读码].

## 验收标准

1. 远程普通账号直接访问受限目录返回 404; 使用 `.`, `..`, `%2e`, 反斜杠变体同样 404.
2. 根内 junction/符号链接指向受限子树时, 列举, 读取, HEAD 全部拒绝.
3. 本机账号和明确授权的账号仍可访问.
4. 根目录本身为 junction, SUBST 或映射盘时正常功能不回归.
5. 429 响应无 `WWW-Authenticate`; 文档请求 HTML, API 请求 JSON 且可被前端解析.
6. 原有 `q01trust`, `q06routes` 及新增路径权限回归通过.

## 检查命令

- `node test/q01trust.mjs`
- `node test/q06routes.mjs`
- `node test/pathperm.mjs` (若新增)
- `node test/runall.mjs --iso --tier=full`

## 证据要求

- 记录修改文件, 测试命令, 通过/失败数量.
- 权限回归需覆盖直接访问, 点段, 编码点段, junction, 授权账号和本机对照.
- 结论标注 `[实测]`, `[读码]`, `[推断]`, `[文档]`.

## 依赖关系

- 依赖 T-20261229-03 总控索引.
- 若同时修改 `server.js`, 与 T-20261229-05 串行.
