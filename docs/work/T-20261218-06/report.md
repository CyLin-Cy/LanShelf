# T-20261218-06 员工报告 (Q-04)

角色: 实施者 lead (基于 analyst-q04 只读分析)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 修改文件

- `server.js`:
  - 新增 `SAFE_QUERY_KEYS`, `SECRET_QUERY_KEYS`, `cleanLogText`, `redactLogSecrets`, `sanitizeReqUrlForLog`.
  - 请求 finish 钩子不再整体 `decodeURIComponent(req.url)`, 改用 `sanitizeReqUrlForLog(req.url)`: 只解码路径, 查询参数按原始 `&` 对拆分, 白名单参数保留并转义值内 `&=?#`, 敏感键 (`k`, `token`, `password`, `secret`, `key`, `cookie` 等) 与未知键一律 `[redacted]`.
  - `handle(req,res).catch` 错误日志使用 `sanitizeReqUrlForLog`; `log()` / `diag()` 追加 `redactLogSecrets` 兜底; `logDenied` 清洗 `user`/`rel` 控制字符与长度.
  - `adminRedactLog` 保留 `users.json` / `登录密码` 整行过滤与 `...\\` 输出, 扩展盘符路径 (含空格), 正斜杠, UNC 与 `\\?\` 前缀; 读取时再做令牌与敏感参数兜底.
  - `/api/log` 的 `red` 改为 `redactLogSecrets(seeRaw ? t : adminRedactLog(t))`, 原文分支也不返回完整直链令牌或密码类参数.
  - `adminAudit` 仅保留 `ts`, `ip`, `user`, `via`, `action`, `target`, `reason`, `ok`, `status`, 字符串字段清洗控制字符并脱敏; `auditFmt` 与 `/api/admin/audit` 损坏行读取同样兜底.
  - 新增 `ACTIVE_RAW_EXT`, `ACTIVE_RAW_MIME`, `rawContentPolicy`, `contentDispositionName`; `serveRaw` 对活动扩展名/MIME 强制 `application/octet-stream`, `attachment; filename*=UTF-8''...`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`, `Referrer-Policy: no-referrer`; 普通媒体/字幕内联并带 `nosniff`; 304/416 分支保留相应安全头; 普通下载文件名保持 RFC 5987 编码.
- `test/q04privacy.mjs` (新增): 51 条专项断言.
- `test/transcodecheck.mjs`: 请求夹具补同源头 (Q-01 带来的夹具适配, 不改变断言).
- `docs/current/ARCHITECTURE.md` 第 6 节新增直链与活动内容隔离契约; `docs/current/CONFLICTS.md` 追加 C-25.

## 2. 对应计划要求与行为变化

- 访问日志, 诊断日志, 错误日志与管理审计不出现完整直链令牌或密码类参数; 仅有 `log` 权限的远程管理员不能从脱敏日志还原可用直链. `[实测]` (q04privacy 51/0, admsec 230/0)
- `/file` 的 HTML, HTM, XHTML, SVG, XML, MHTML, PDF 等活动内容统一强制下载或二进制响应, 不在 LanShelf 主 origin 执行脚本. `[实测]`
- 正常图片, 视频, 音频, 字幕, 缩略图, Range 播放, 下载文件名与 304/416 保持可用; 所有 `serveRaw` 响应统一带 `nosniff`. `[实测]`
- 有意收紧: 活动内容不再内联渲染, 即使不带 `download=1` 也强制附件与二进制类型; 日志中的敏感/未知查询参数一律 `[redacted]`; 旧日志读取也脱敏令牌; `logRaw` 仅保留路径原文, 不再保留令牌与密码参数. `[实测]`
- 未实施可选的直链短 TTL/范围/撤销/轮换增强, 按任务包明确排除.
- 回滚方式: 反向应用本任务对 `server.js`, 测试与契约的 diff; 不执行 git 回滚他人改动.

## 3. 实际执行的检查 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q04privacy.mjs` | 51 通过 / 0 失败 |
| `node test/runall.mjs --iso --only=admcheck,admsec,logpoll,logboundcheck,gzipcheck,docacheck,cachecheck,shutdowncheck,gracetailcheck,statscheck,e2e,admui,synclive` | 13/13 通过, 2m58s, exit 0 |
| `node test/transcodecheck.mjs` | 131 通过 / 0 失败, exit 0 (夹具补同源请求头后) |
| `node test/runall.mjs --only=doc` | 6/6 通过, exit 0 |

## 4. 未解决事项与残余风险

- 独立验收尚未出具 `verdict.md`.
- `transcodecheck` 首轮失败为夹具仍按旧的无来源回环请求发送 (Q-01 收紧后的夹具适配), 补同源头后 131/0.
- 日志查询参数白名单对未知参数输出 `[redacted]`, 可能降低新接口的排障可读性; 新增需记录参数时同步加入 `SAFE_QUERY_KEYS`.
- 活动内容分类包含 PDF; 若后续要求 PDF 内联预览需另行评审并保留安全隔离.
- 可选直链增强 (TTL/撤销/轮换) 未实施, 不阻塞核心验收.
- 批次 1 收口全量 `node test/runall.mjs --iso` 56/56 通过, 17m02s, exit 0; 记录见 `docs/work/T-20261218-03/batch1-regression.md`.

## 5. 结论

Q-04 核心实现与专项/相关回归已完成, 状态提交为 review, 等待独立验收.
