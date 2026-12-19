# T-20261218-06 Q-04 只读分析

状态: current (分析阶段)

任务编号: T-20261218-06

分析人: analyst-q04

基线提交: a15d1c7a8066651821a838ce5bad87adabedf82b

分析时间: 2026-12-18 06:24 +08:00

证据口径: 本轮只做静态读码与只读文件核对, 未启动服务, 未运行任何测试, 未修改产品, 测试, 当前契约或其他任务包文件. `[读码]` 表示只读当前源码, `[实测]` 表示本轮实际执行过的只读命令, `[文档]` 表示转述任务包或旧文档, `[推断]` 表示尚未验证的设计推导.

## 1. 范围与已核对入口

本轮读取并核对的当前事实源:

- `AGENTS.md`
- `docs/current/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/current/CONFLICTS.md`
- `docs/work/T-20261218-06/brief.md`
- `docs/work/T-20261218-06/status.md`
- `server.js` 中与日志, 审计, 直链令牌, 静态与原始文件响应相关的符号
- `public/index.html` 中调用 `/file`, `/api/fileinfo`, `/api/play`, `/api/subtitle*`, `/api/thumb` 的前端调用点
- `test/` 中与日志, 审计, Range, 下载, 直链, 文件头相关的既有套件

只读命令核对结果:

- `git log -1 --oneline` 为 `a15d1c7 T-20261218-02: 补记收尾提交 3882a4e`; `git status --short` 只有未跟踪的 `docs/work/T-20261218-0x/` 任务包目录, `server.js` 与 `test/` 无未提交改动. `[实测]`
- 真实 `logs/` 目录 5 个文件 (`admin-audit.log`, `server.diag.log`, `server.err.log`, `server.out.log`, `tray.log`) 中匹配 `GET \d+ /file\?` 的行数为 0, 匹配 `[?&]k=` 的行数为 0; 未打印任何日志正文或令牌. `[实测]` 这只说明当前磁盘日志没有现成直链请求样本, 不改变代码存在泄露路径的判断.

## 2. 现状核对 (计划候选事实与当前代码)

任务包给出的计划候选事实: 请求日志写入完整 URL, `k` 未清洗, `serveRaw` 默认内联并包含 HTML/SVG 等活动类型. `[文档]`

核对结论: 三条均与当前源码一致. `[读码]`

### 2.1 访问日志与诊断日志输出点

| 位置 (符号/路径) | 当前行为 | 证据 |
| --- | --- | --- |
| `http.createServer` 的 `res.on('finish')` (`server.js` L13086-L13116) | 对非 `/api/thumb*` 请求, 取 `req.url`, 先 `decodeURIComponent` 整段 URL, 只去掉 `\r\n`, 再拼成 `METHOD STATUS URL ms[phases]`. 成功且为 GET/HEAD 的 `/api/log` 或 `/api/admin/audit` 写 `diag()` (`server.diag.log`), 其余写 `log()` (stdout, 托盘重定向为 `server.out.log`). | `[读码]` |
| `log()` (`server.js` L644-L656) | 写 stdout/fd1 并广播 `log` 失效域; 不经过任何脱敏. | `[读码]` |
| `diag()` / `diagWrite()` (`server.js` L590-L624, L660-L662) | 写 `server.diag.log`, 不广播; 不经过任何脱敏. `LOG_FILES` 只有 `out`/`err` (`server.js` L358), 网页 `/api/log` 不暴露 `diag.log`, 但文件本身落盘. | `[读码]` |
| `handle(req,res).catch` 错误分支 (`server.js` L13117-L13121) | `log('ERROR', req.url, e.stack ...)` 直接写原始 `req.url`, 未解码也未脱敏; 异常请求可带 `k` 进入 `server.out.log`. | `[读码]` |
| `logDenied(user, rel)` (`server.js` L1378-L1388) | 记录 `权限过滤:用户 ... 访问 <rel> 被拒`; `rel` 来自请求查询参数, 未清洗控制字符. | `[读码]` |
| `resolvePath` (`server.js` L1421-L1424), `fileTokenOk` (`server.js` L10137), `/api/search` (`server.js` L11900-L11902) | 三处调用 `logDenied`. `fileTokenOk` 的 `user` 来自令牌 tag 的 base64url 解码, 是请求方可控字符串; 无效令牌可让该字符串进入日志行. | `[读码]` |
| `/api/thumb` (`server.js` L12107-L12161) | `finish` 钩子开头对 `/api/thumb` 直接 `return`, 不写请求行. | `[读码]` |

请求行泄露路径 (静态推导):

- 请求 `/file?rel=<rel>&k=<token>&download=1` 返回 2xx 时, `toDiag` 为 false, 请求行写入 `server.out.log`. `decodeURIComponent` 后整行包含完整 `k=<tag>.<32hex>`. `[读码]`
- 请求 `/api/fileinfo?rel=<rel>` 的请求行只含 `rel`, 不含 `k`; 但签发结果 `direct` 不写日志. `[读码]`
- 失败路径 `log('ERROR', req.url, ...)` 不区分参数, 任意带 `k` 的 URL 在异常时写入 `server.out.log`. `[读码]`
- 成功读 `/api/log` 或 `/api/admin/audit` 的请求行写 `server.diag.log`; 若客户端在这些 URL 上附带 `k=` 或密码类查询参数, 当前同样原样写入. `[读码]`
- 请求行先对整个 URL 做 `decodeURIComponent`: 查询值中的 `%26k%3D...` 会被解码成 `&k=...`, 因此仅对解码后的文本做简单正则替换不足以还原原始参数边界; 脱敏必须基于原始 `req.url` 的参数结构, 或在解码前完成. `[读码]` + `[推断]`

### 2.2 `adminRedactLog` 与管理审计

`adminRedactLog(text)` (`server.js` L2698-L2704):

```js
function adminRedactLog(text) {
  return String(text)
    .replace(/[A-Za-z]:\\[^\s"']+/g, (m) => '...\\' + m.split(/[\\/]/).pop())
    .split('\n')
    .filter((l) => l.indexOf('users.json') < 0 && l.indexOf('登录密码') < 0)
    .join('\n');
}
```

现状:

- 只在 `/api/log` 的远程非 `logRaw` 分支调用 (`server.js` L11812-L11815); 本地管理员或远程持有 `logRaw` 时 `seeRaw=true`, 返回原文. `[读码]`
- 只处理盘符反斜杠路径 `[A-Za-z]:\\...`; 不处理 UNC 路径 (`\\server\share\...`), 正斜杠盘符路径 (`C:/...`), 扩展路径前缀 (`\\?\C:\...`). `[读码]`
- 路径正则遇到空格即停止: `C:\Users\John Doe\AppData\...` 只替换 `C:\Users\John` 为 `...\John`, 剩余 ` Doe\AppData\...` 仍泄露用户名段与路径. `[读码]`
- 不识别查询参数, 不删除或替换 `k=...`; 旧日志行中若含直链令牌, 远程仅有 `log` 权限的管理员仍可从脱敏版读到完整 `k`. `[读码]`
- 以整行删除方式处理含 `users.json` 或 `登录密码` 的行; 这是既有行为, `admsec` 第 9 节有断言, 应保留. `[读码]` + `[文档]` (`test/admsec.mjs` L457-L480)
- 本地或 `logRaw` 的原文分支对 `k` 没有任何保护; 新代码必须在写入日志前脱敏, 否则 `logRaw` 与本地原文都会留下令牌. `[读码]`

管理审计:

- `adminAudit(rec)` (`server.js` L2302-L2329) 直接 `JSON.stringify(Object.assign({ ts }, rec))` 追加写入 `admin-audit.log`, 没有字段白名单, 没有字符串脱敏. `[读码]`
- `auditFmt(rec)` (`server.js` L2366-L2379) 把 `user`, `ip`, `action`, `target`, `reason` 渲染成人读行, `target` 截到 200 字符; 不做查询参数或控制字符清洗. `[读码]`
- `/api/admin/audit` (`server.js` L2937-L3014) 读取文件后逐行 `auditFmt(JSON.parse(l))`; 解析失败的行直接原样返回 (`catch { return l; }`, L3008-L3010), 旧的非 JSON 行或损坏行可绕过任何格式化清洗. `[读码]`
- 审计写入点 (静态清点): `admin.login`, `admin.logout`, `admin.challenge`, `admin.session.kick`, `admin.audit.clear`, `admin.config`, `session.ip-mismatch`, `session.expired`, `session.role-revoked`, `session.drop`, 以及 `handle` 中 POST/DELETE `/api/*` 的通用钩子 (`server.js` L10291-L10305). 通用钩子只记 `action: p.slice(5)` 与状态码, 当前不记查询串. `[读码]`
- `target` 当前来源包括: `admin.login` 的 `s.ua` (User-Agent 截 120 字符), `admin.session.kick` 的 `sid:<wantSid>` 或 `user` 查询参数, `session.ip-mismatch` 的 IP, `admin.config` 的 `adminCfgDiff` 差异摘要. 当前审计不直接记录 URL 或 `k`, 但 `target`/`user` 是外部可控文本, 且未来新增调用点可能带 URL; 白名单序列化与字段清洗可消除这两类风险. `[读码]`

### 2.3 直链令牌 `k` 的签发与校验

签发:

- `/api/fileinfo` (`server.js` L12259-L12321) 对所有非文件夹文件返回:
  `direct: '/file?rel=' + encodeURIComponent(rel) + '&k=' + fileToken(rel, st, user)` (`server.js` L12300). `[读码]`
- `fileToken(rel, st, user)` (`server.js` L10109-L10115) 用 `sha1('file|' + secret + '|' + rel + '|' + st.size + '|' + Math.round(st.mtimeMs) + '|' + (user || ''))` 取前 32 位十六进制, 前面拼 `fileTokenTag(user)`; `fileTokenTag` 对 `null`/`undefined`/空串返回 `~`, 否则返回用户名的 base64url. `[读码]`
- 密钥来自 `file-token.key` (数据目录, `fileTokenSecret` L10083-L10098), 首次生成 24 字节随机数的 48 位十六进制; 持久化后重启不失效. `[读码]`

校验:

- `handle` 在内容登录校验之前, 仅对 `p === '/file'` 调用 `fileTokenOk(u.searchParams.get('rel') || '', u.searchParams.get('k') || '')` (`server.js` L10370-L10373). 通过后 `user = tk.user`, `viaToken = true`, 跳过 Cookie/Basic/管理会话认证. `[读码]`
- `fileTokenOk(rel, k)` (`server.js` L10121-L10142):
  - 要求 `rel` 与 `k` 非空; `k` 必须有 `.` 分隔且两侧非空; tag 为 `~` 时 `user=null`, 否则 base64url 解码为用户名. `[读码]`
  - `resolvePathUnfiltered(rel)` 解析真实路径并限制在已配置根内; `fsp.stat` 要求是普通文件. `[读码]`
  - 先做 `canAccess(rel, user)`; 失败时 `logDenied(user, rel)` 返回 null. 注意 `user=null` 表示本机超级用户, `canAccess` 直接 true; 因此本机签发的 `~.<32hex>` 令牌对该文件等价于本机读取权限. `[读码]`
  - 用 `fileToken(rel, st, user)` 重新计算并做 `timingSafeEqual`; 文件大小或 mtime 变化会使旧令牌失效. `[读码]`
- 直链令牌是 bearer 凭据: README 说明直链等于分享链接, 谁拿到谁能看 (`README.md` L187-L196); 本轮不实施短 TTL/撤销/轮换增强 (任务包明确排除). `[文档]` + `[读码]`
- 令牌泄露到日志后, 任何能读该日志的人可在不登录的情况下请求 `/file?rel=...&k=...`; 若令牌 tag 为 `~`, 该请求按本机身份 `canAccess(rel, null)` 放行, 可读取原本只对特定账号可见的文件. 这是仅 `log` 权限远程管理员可从日志还原直链的直接后果. `[读码]` + `[推断]`

### 2.4 `serveRaw`, `/file`, MIME 与响应头

`mimeOf(abs)` (`server.js` L3422-L3423) 使用 `MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream'`. `MIME` 表 (`server.js` L525-L568) 当前包含:

- 活动/可执行或可渲染文档类型: `.html` (`text/html; charset=utf-8`), `.js` (`text/javascript; charset=utf-8`), `.css` (`text/css; charset=utf-8`), `.json` (`application/json; charset=utf-8`), `.svg` (`image/svg+xml`), `.pdf` (`application/pdf`). `[读码]`
- 文本/字幕: `.vtt` (`text/vtt; charset=utf-8`), `.srt` (`application/x-subrip`), `.txt` (`text/plain; charset=utf-8`). `[读码]`
- 图片/视频/音频: `.png`, `.jpg`, `.jpeg`, `.jfif`, `.gif`, `.webp`, `.bmp`, `.avif`, `.ico`, `.tif`, `.tiff`, `.heic`, `.heif`, `.mp4`, `.m4v`, `.webm`, `.mkv`, `.mov`, `.avi`, `.wmv`, `.flv`, `.ts`, `.m2ts`, `.mts`, `.mpg`, `.mpeg`, `.3gp`, `.ogv`, `.mp3`, `.wav`, `.flac`, `.m4a`; `.zip`. `[读码]`
- 未列入 `MIME` 的扩展名 (含 `.htm`, `.xhtml`, `.xht`, `.shtml`, `.shtm`, `.xml`, `.xsl`, `.xslt`, `.mhtml`, `.mht`, `.svgz`, `.mjs` 等) 当前回退为 `application/octet-stream`. `[读码]`
- `mimeOf` 已对扩展名 `toLowerCase()`, 因此 `.HTML`/`.SVG` 等大写扩展名当前仍得到活动 MIME; 但 `.HTM`/`.XML`/`.MHTML` 因表中无条目回退 `application/octet-stream`, 目前没有 `nosniff` 时仍存在被浏览器嗅探为文档的风险. `[读码]` + `[推断]`

`serveRaw(req, res, abs, download)` (`server.js` L9831-L9889):

- `Content-Type: mimeOf(abs)`; 固定设置 `Accept-Ranges: bytes`, `Cache-Control: private, max-age=300`, `Last-Modified`, `ETag` (`etagOf`: `W/"<size hex>-<mtime hex>"`). `[读码]`
- 仅当 `download` 为真 (调用方传 `u.searchParams.get('download') === '1'`) 时设置 `Content-Disposition: attachment; filename*=UTF-8''${encodeURIComponent(path.basename(abs))}`. `[读码]`
- 没有任何 `X-Content-Type-Options`, `Content-Security-Policy` 或 `Referrer-Policy` 响应头. `[读码]`
- 条件请求: `If-None-Match` 命中时回 304, 只带 `ETag`, `Last-Modified`, `Cache-Control`, 不带其他安全头; `Range` 解析见 `parseRanges` (`server.js` L9810-L9829), 单段返回 206 + `Content-Range`, 多段回整份 200, 非法 Range 回 416 + `Content-Range: bytes */<size>` + `ETag` (416 也没有其他安全头). `[读码]`
- `If-Range` 不匹配时按整份 200; `HEAD` 在 `writeHead` 后直接 `end`; 0 字节文件正常收尾; 流错误 `res.destroy()`. `[读码]`

`serveRaw` 全部调用点 (静态清点):

| 调用点 | 源文件 | download 来源 | 内容属性 | 备注 |
| --- | --- | --- | --- | --- |
| `/cue-preview.mp4` (`server.js` L11243) | `PUBLIC_DIR/cue-preview.mp4` | 固定 false | 随包受信视频 | 前端 `<video src="cue-preview.mp4">` |
| `/cue-preview.vtt` (`server.js` L11244) | `PUBLIC_DIR/cue-preview.vtt` | 固定 false | 随包受信字幕 | 前端 `<track src="cue-preview.vtt">` |
| `/file` (`server.js` L12328) | 用户共享根内任意文件 | `download=1` | 用户内容, 任意扩展名 | 本次活动内容隔离的主入口 |
| `/api/subtitle/ext/file` (`server.js` L12551) | 缓存目录转换后的外挂字幕 | `download=1` | 生成物 `.vtt` | 前端 `fetch` 后转 Blob URL |
| `/api/subtitle/file` (`server.js` L12573) | 缓存目录抽取的内嵌字幕 | `download=1` | 生成物 `.vtt` | 前端 `fetch` 后转 Blob URL |
| `/api/play` 原生可播 (`server.js` L12590) | 用户视频源文件 | `download=1` | 用户视频, `kindOf(abs)==='video'` | 只允许 `VID_EXT`, 不含 HTML/SVG |
| `/api/play` 转封装/转码产物 (`server.js` L12661) | 缓存目录产物 `.mp4` | `download=1` | 生成物视频 | 前端 `<video>` / Range 播放 |

结论: 活动内容实际暴露面集中在 `/file`; `/api/play` 的源文件分支只接受 `VID_EXT` 中的视频扩展名; 字幕分支只发缓存中的 `.vtt`; `cue-preview.*` 是随包受信文件. 对 `serveRaw` 统一按 `mimeOf(abs)` 与扩展名做活动内容分类即可覆盖全部入口, 不需要改前端或静态页面响应. `[读码]` + `[推断]`

### 2.5 下载, 字幕, 缩略图, Range 路径

- 下载: 前端 `handleDownload` (`public/index.html` L2927-L2960) 优先用 `/api/fileinfo` 返回的 `direct` 并追加 `&download=1`; 回退 `/file?rel=...&download=1`. 服务端 `serveRaw` 设置 `Content-Disposition: attachment; filename*=UTF-8''...`; 当前下载文件名已支持中文与空格编码. `[读码]`
- 字幕: 前端 `loadSubtitle` (`public/index.html` L6144-L6198) 先 `fetch('/api/subtitle?rel=...&track=i')` 取 JSON, 再 `fetch('/api/subtitle/file?...')` 取 `text/vtt` 转 Blob URL; 外挂字幕 `loadExtSubtitle` (`public/index.html` L6224 起) 同样取 `/api/subtitle/ext/file`. 服务端 `serveRaw` 对 `.vtt` 返回 `text/vtt; charset=utf-8`; `X-Content-Type-Options: nosniff` 不会破坏 `fetch` 或 `<track>`. `[读码]`
- 缩略图: `/api/thumb` (`server.js` L12107-L12161) 调用 `serveStatic(res, got.out, MIME_BY_THUMB_FMT[fmt], 'private, max-age=300', req)`, `MIME_BY_THUMB_FMT = { jpg: 'image/jpeg', webp: 'image/webp' }` (`server.js` L6531); 不走 `serveRaw`. `serveStatic` (`server.js` L12934-L12981) 对非 `PUBLIC_DIR` 缓存文件走 `fs.stat` + `fs.readFile`, 带 ETag/304, 无 gzip. 缩略图不是活动内容, 不需要强制附件. `[读码]`
- 静态资源: `/`, `/settings` 由 `serveIndex`/`serveSettings` 返回 `text/html; charset=utf-8`; `/favicon.ico|svg` 返回随包 `favicon.svg` `image/svg+xml`; `/app.css`, `/sp-util.js` 由 `serveStatic` 返回; 这些是受信随包资源, 不应套用 `/file` 的强制附件规则. `[读码]`
- Range 回归点: `gzipcheck.mjs` 断言 `/cue-preview.mp4` Range `bytes=0-99` 返回 206, 无 `Content-Encoding`, 正文 100 字节 (`test/gzipcheck.mjs` L119-L125); `transcodecheck.mjs` 断言 `/api/play?rel=...` Range 返回 206, `Content-Type: video/mp4`, 100 字节, `Content-Range` (`test/transcodecheck.mjs` L388-L393); `shutdowncheck.mjs` 用 `/file?rel=...` 慢读 Range 流测试优雅关闭 (`test/shutdowncheck.mjs` L173). 任何响应头改动不得破坏这些行为. `[读码]` + `[文档]`

### 2.6 既有测试对当前行为的约束

- `test/admsec.mjs` 第 9 节 (`L453-L480`): 本地读 `/api/log` 原文含 `C:\Users\someone`; 远程读返回 `redacted:true`, 不含 `[A-Za-z]:\\`, 含 `...\\`, 不含 `users.json`, 不含 `file` 字段. 第 13 节 (`L687-L718`): `logRaw` 开时 `rawLog.length >= redLog.length`; 关闭时脱敏版仍含 `...\\` 且不含 `users.json`. `[读码]`
- `test/logpoll.mjs`: 断言成功读 `/api/log` 请求行落 `server.diag.log` 且含 `sec=log`; 非 2xx `/api/log?src=bogus` 仍写 `server.out.log` 且匹配 `GET 400 /api/log`; 请求行格式不能被破坏. `[读码]`
- `test/logboundcheck.mjs`: 断言 `/api/log` 的 `off`/`next`/`rotated`/`maxKB` 与正文长度; 脱敏只改返回文本, 不改变按原始文件字节计算的偏移语义. `[读码]`
- `test/admcheck.mjs`: 审计文件含 `admin.login`, `"ok":false`, `ip-mismatch`/`session.drop`/`users`; `/api/admin/audit` 返回带本地时间前缀的人读行, 增量 `off` 到文件尾返回空. 审计白名单字段必须保留这些字段与中文动作渲染. `[读码]`
- `test/trayhealthcheck.mjs`: 断言 `server.out.log` 有 `GET 200 /api/stats` 请求行; 请求行方法/状态/路径格式需保留. `[读码]`
- `test/exccheck.mjs`, `gracetailcheck.mjs`, `shutdowncheck.mjs`: 分别断言 `out.log`/`diag.log` 的异常行, 关闭清理行, 503 请求行等; 日志写入通道与关键字段不能改名. `[读码]`
- 当前没有专门测试 `/file` 的 `Content-Disposition`, `X-Content-Type-Options`, `Content-Security-Policy`, HTML/SVG 扩展名大小写, 或日志中 `k` 脱敏; 需要新增 Q-04 专项测试. `[读码]`

## 3. 设计建议

### 3.1 日志与审计白名单脱敏

建议在 `server.js` 新增一组纯函数, 统一供写入点与读取点使用, 避免每个调用点各写一套:

1. `SAFE_QUERY_KEYS` (白名单, 默认拒绝):
   允许保留值的查询参数名: `rel`, `dir`, `path`, `name`, `q`, `src`, `off`, `maxKB`, `sec`, `track`, `audio`, `force`, `retry`, `download`, `since`, `fresh`, `w`, `f`, `kind`, `what`, `scope`, `limit`, `recursive`, `full`, `cfg`, `probe`, `files`, `hidden`, `ext`, `from`, `others`, `sid`, `user`.
   永不保留值的敏感名 (即使误入白名单也先拦截): `k`, `token`, `access_token`, `refresh_token`, `password`, `passwd`, `pass`, `pwd`, `secret`, `auth`, `key`, `apikey`, `api_key`, `cookie`.
   未列入白名单的其他参数名一律输出 `name=[redacted]`; `k` 固定输出 `k=[redacted]`. 这样既不依赖敏感词黑名单, 也不会把新接口偶然新增的秘密查询参数带进日志. `[推断]`

2. `sanitizeReqUrlForLog(rawUrl)`:
   - 输入必须是原始 `req.url` (不要先整体 `decodeURIComponent`). 手工按第一个 `?` 拆成 path 与 query, 丢弃 `#` 之后部分; 解析失败或异常时只输出 path 部分, 绝不回退输出原始 query. `[推断]`
   - path: `decodeURIComponent` 用 try/catch, 去掉 `[\x00-\x1f\x7f]` 控制字符, 截断到上限 (建议 512 字符). `[推断]`
   - query: 用 `URLSearchParams` 或手工按 `&` 拆对, 保留原始顺序; 参数名做小写比较与字符白名单 (`[A-Za-z0-9_.-]{1,40}`), 不在白名单或命中敏感名 -> `<name>=[redacted]`; 白名单参数值安全解码, 去掉控制字符, 把 `&`, `=`, `?`, `#` 重新转义 (`%26`, `%3D`, `%3F`, `%23`) 防止值内伪装出新参数, 截断到 120 字符; 对值再做一次令牌形态替换 (`(?:~|[A-Za-z0-9_-]{1,64})\.[0-9a-f]{32}` -> `[redacted]`). 参数个数上限 (建议 24), 超出追加 `&...`. `[推断]`
   - 输出示例: `/file?rel=Movies/demo.mp4&k=[redacted]&download=1`; `/api/list?dir=Movies&foo=[redacted]&password=[redacted]`; 不带 query 时保持原路径. `[推断]`

3. 写入点接入:
   - `http.createServer` 的 `res.on('finish')`: 用 `const shown = sanitizeReqUrlForLog(req.url || '')` 替换当前 `decodeURIComponent` 整段 URL 的写法; `reqLine` 其余格式不变 (`${method} ${status} ${shown} ${ms}ms${phases}`), 保证 `logpoll`, `shutdowncheck`, `trayhealthcheck` 的正则仍匹配. `[推断]`
   - `handle(...).catch`: `log('ERROR', sanitizeReqUrlForLog(req.url || ''), e.stack ...)`. `[推断]`
   - `logDenied(user, rel)`: 对 `user` 和 `rel` 做控制字符清洗, `\r`/`\n` 替换为空格, 截断 (建议 200 字符); 避免 `fileTokenOk` 解码出的 tag 或 `rel` 造成日志注入. `[推断]`
   - `log(...)` 与 `diag(...)`: 在拼接后的行上追加一次 `redactLogSecrets(line)` 作为兜底, 只替换敏感查询参数值 (`([?&\s;,(=])(k|token|password|passwd|pass|pwd|secret|auth|key|apikey|api_key|cookie)=([^&\s"'<>]*)` -> `$1$2=[redacted]`) 与令牌形态串; 不改动路径, 状态码, 中文文案, 毫秒数. 这样即使未来新增 `log(req.url)` 调用点也不会漏. `[推断]`
   - 注意: `log()` 被 `log('ERROR', req.url, e.stack)` 使用, 兜底正则不会碰栈里的 `C:\...` 或 `file://`, 只匹配敏感参数名与令牌形态. `[推断]`

4. `adminRedactLog(text)` (远程非 `logRaw` 读取 `/api/log` 时):
   - 保留现有对 `users.json` 与 `登录密码` 的整行删除规则. `[读码]`
   - 保留盘符反斜杠路径替换为 `...\<basename>` 的既有输出格式 (`...\`), 扩展为:
     - 盘符反斜杠路径允许段内空格: `[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n()]+[\\/])*[^\\/:*?"<>|\r\n()]*`; 例如 `C:\Users\John Doe\secret.txt` -> `...\secret.txt`, 不再泄露 ` Doe\...`. `[推断]`
     - 盘符正斜杠路径 (`C:/Users/...` -> `.../basename`), 用 `(?<![A-Za-z0-9])[A-Za-z]:/(?:...)+` 避免误伤 `http://`. `[推断]`
     - UNC 路径 (`\\server\share\dir\file` -> `...\file`) 与 `\\?\` 前缀. `[推断]`
   - 在路径替换与行过滤之后, 对文本执行 `redactLogSecrets`: 对旧日志中任何 `?k=...`/`&k=...`/密码类参数做替换, 并对令牌形态串替换; 这样仅有 `log` 权限的远程管理员读旧日志时也无法还原可用直链. `[推断]`
   - `/api/log` 的 `red` 建议写成 `(t) => redactLogSecrets(seeRaw ? t : adminRedactLog(t))`, 即 `logRaw`/本地原文也兜底去掉令牌与密码类参数; 路径原文仍按 `seeRaw` 决定是否保留, 以保持 `admsec` 第 9 节本地原文含 `C:\Users\someone` 的断言. 若 lead 认为 `logRaw` 应保持完全原文, 可只对非 raw 分支做 `redactLogSecrets`, 但新写入行本身已脱敏, 风险仅在旧日志. `[推断]`

5. 管理审计:
   - 在 `adminAudit(rec)` 做字段白名单序列化: 只接受 `ip`, `user`, `via`, `action`, `target`, `ok`, `status`, `reason` (与 `ts` 自动生成); 其他字段丢弃. 对每个字符串字段: 去掉 `[\x00-\x1f\x7f]` 控制字符, 执行 `redactLogSecrets`, 对 `target` 可保留原长度 (渲染时仍按 200 截断) 或上限 1000 字符. 这样 `admin-audit.log` 写入时就不含令牌/密码类参数, 且未来调用方多传字段不会泄密. `[推断]`
   - `auditFmt(rec)` 对 `rec.user`, `rec.ip`, `rec.target`, `rec.reason` 再执行一次 `redactLogSecrets` 并去掉控制字符, 覆盖旧审计行; `/api/admin/audit` 的 `catch { return l; }` 改为 `return redactLogSecrets(sanitizeLogField(l))`, 防止损坏行或旧非 JSON 行绕过. `[推断]`
   - 审计不套用 `adminRedactLog` 的整行删除规则 (既有注释明确: 审计里改账号的行不能被吞掉); 只做字段白名单与敏感值替换. `[读码]` + `[推断]`

### 3.2 活动内容 MIME, 附件与安全响应头

建议在 `server.js` 新增 `rawContentPolicy(abs, type)` (或等价命名), 返回 `{ active, contentType, attachment }`; `serveRaw` 只根据它设置响应头, 不改变媒体流逻辑. `[推断]`

分类建议:

- 活动扩展名集合 (统一 `path.extname(abs).toLowerCase()`): `.html`, `.htm`, `.xhtml`, `.xht`, `.shtml`, `.shtm`, `.mhtml`, `.mht`, `.svg`, `.svgz`, `.xml`, `.xsl`, `.xslt`, `.xspf`, `.rss`, `.atom`, `.pdf` (PDF 是否纳入见第 5 节待确认项). `[推断]`
- 活动 MIME 集合 (双保险, 防止未来 `MIME` 表新增条目而扩展名漏判): `text/html`, `application/xhtml+xml`, `image/svg+xml`, `application/xml`, `text/xml`, `multipart/related`, `message/rfc822`, `application/pdf`. `[推断]`
- 若命中活动扩展名或活动 MIME:
  - `Content-Type: application/octet-stream` (强制二进制, 不再以 `text/html`/`image/svg+xml` 等可渲染类型返回); 或保留原类型但必须 `Content-Disposition: attachment`; 推荐两者都做, 即使客户端忽略 `attachment`, 二进制类型加 `nosniff` 也不会渲染成文档. `[推断]`
  - `Content-Disposition: attachment; filename*=UTF-8''<encoded basename>`: 强制附件, 无论请求是否带 `download=1`; 文件名继续使用 `path.basename(abs)` 与 RFC 5987 编码; 建议对 `encodeURIComponent` 未转义的 `'()*` 再转义 (`%27`, `%28`, `%29`, `%2A`), 保持中文/空格编码结果不变. `[推断]`
  - `X-Content-Type-Options: nosniff`. `[推断]`
  - `Content-Security-Policy: sandbox; default-src 'none'` (或 `default-src 'none'; sandbox`); 即使浏览器忽略 `attachment` 直接渲染, 也会进入无脚本, 无同源权限的隔离环境. `[推断]`
  - `Referrer-Policy: no-referrer` (可选但推荐, 防止直链 URL 作为 Referer 外带). `[推断]`
- 若为普通媒体 (图片/视频/音频) 或安全文本 (`.vtt`, `.srt`, `.txt`, `.json`, `.zip`, 未列入活动集的 `application/octet-stream`):
  - 保持 `Content-Type: mimeOf(abs)` 内联; 不加 `Content-Disposition: attachment`, 除非请求 `download=1`; 保持 `Accept-Ranges: bytes`, ETag, Last-Modified, Cache-Control, Range 206/416, HEAD, 304 行为. `[推断]`
  - 统一加 `X-Content-Type-Options: nosniff`; 这保证 `.txt`/`.json` 即使内容像 HTML 也不会被嗅探为文档; 对 `text/vtt` `<track>` 与 `fetch` 无影响. `[推断]`
  - 对未知扩展名 (无 `MIME` 条目) 已回退 `application/octet-stream`; 加 `nosniff` 后不会嗅探为 HTML; 可选对 `application/octet-stream` 也加 `Content-Disposition: attachment` 使下载文件名显式, 但会改变现有未知名文件的内联/下载表现, 建议只加 `nosniff` 即可. `[推断]`
  - 可选: 对 `.txt`/`.json`/`.vtt`/`.srt` 也加 `Content-Security-Policy: sandbox; default-src 'none'` 作为纵深; 对媒体不建议加 CSP, 避免对 `<video>`/`<audio>` 或外部播放器行为产生未验证影响. `[推断]`
- 304 与 416 分支:
  - 304 当前只发 `ETag`, `Last-Modified`, `Cache-Control`; 应把 `X-Content-Type-Options`, 活动内容的 `Content-Disposition` 与 `Content-Security-Policy` 一并带上, 使浏览器更新已缓存响应的头; 304 不带 `Content-Length`. `[推断]`
  - 416 带上 `X-Content-Type-Options` 与活动内容安全头. `[推断]`
- 不改变 `serveIndex`, `serveSettings`, `serveStatic` 的 HTML/JS/CSS/SVG 随包资源响应; 这些是受信资源, 套用附件或 sandbox 会破坏页面. `[推断]`
- `serveStatic` 的缩略图 (`image/jpeg`, `image/webp`) 与 `favicon.svg` 不需要活动内容策略; 可选在 `serveStatic` 统一加 `X-Content-Type-Options: nosniff` (对随包 SVG 图标无影响), 但不是 Q-04 必需. `[推断]`

响应头示例 (以 `/file?rel=Movies/demo.mp4` 为例):

```text
200 OK
Content-Type: video/mp4
Accept-Ranges: bytes
Cache-Control: private, max-age=300
Last-Modified: ...
ETag: W/"..."
X-Content-Type-Options: nosniff
```

以 `/file?rel=Movies/attack.HTML&k=...` 为例:

```text
200 OK
Content-Type: application/octet-stream
Content-Disposition: attachment; filename*=UTF-8''attack.HTML
Accept-Ranges: bytes
Cache-Control: private, max-age=300
X-Content-Type-Options: nosniff
Content-Security-Policy: sandbox; default-src 'none'
Referrer-Policy: no-referrer
```

### 3.3 直链令牌范围

- 本轮不改 `fileToken`, `fileTokenTag`, `fileTokenOk`, `file-token.key` 的签发/校验算法, 不引入 TTL, 撤销列表或轮换; 任务包明确排除可选增强. `[文档]`
- 令牌签发结果 `/api/fileinfo` 响应仍返回 `direct`, 前端"复制直链"/"用播放器打开"/"下载"保持可用. `[读码]`
- 所有新增保护集中在日志/审计写入与读取脱敏, 以及 `/file` 响应头; 令牌本身仍是 bearer 分享凭据, 但不会因请求日志泄露. `[推断]`

## 4. 测试与回归设计

### 4.1 新增专项测试 `test/q04check.mjs`

建议自起隔离实例 (临时 `LANSHELF_DATA`, `LANSHELF_CACHE`, `LANSHELF_LOG_DIR`, `LOCALAPPDATA`, `BROWSE_ROOT` 夹具目录), 不碰 8787, 不写真实日志; stdout 按托盘方式重定向到临时 `server.out.log`, 同时直接读 `server.diag.log` 与 `admin-audit.log`. 测试内可切片 `sanitizeReqUrlForLog`/`redactLogSecrets`/`adminRedactLog`/`rawContentPolicy` 做纯函数边界用例 (参考 `test/trimplan.mjs` 的 `sliceFn` 模式), 再做黑盒 HTTP 用例. `[推断]`

正向/负向用例清单:

1. 日志写入脱敏 (访问日志与诊断日志):
   - 通过 `/api/fileinfo?rel=<file>` 获取本地 `direct` (`k=~.<32hex>`), 记录 token.
   - 请求 `/file?rel=<file>&k=<token>&download=1` -> 200; 请求 `/file?rel=<file>&k=<token>` -> 200 (正向基线).
   - 读临时 `server.out.log`: 请求行匹配 `GET 200 /file?rel=...`, 含 `k=[redacted]`, 不含 token 的 tag/hash, 不含 `&k=<token>`; `rel` 与 `download=1` 保留. `[推断]`
   - 请求 `/api/list?dir=<dir>&foo=bar&password=secret123&token=abc&k=<token>` -> 记录行: 白名单参数 `dir` 保留, `foo`/`password`/`token`/`k` 值全部为 `[redacted]`, 日志中不出现 `bar`, `secret123`, `abc`, token. `[推断]`
   - 请求成功读 `/api/log?src=out&sec=log&k=<token>&password=x` -> 请求行落 `server.diag.log`, 含 `sec=log`, `k=[redacted]`, `password=[redacted]`, 不含 token/`x`; 不含 `/api/thumb` 请求行. `[推断]`
   - 非 2xx 请求 (如 `/api/log?src=bogus&k=<token>`) -> 仍写 `server.out.log` 且匹配 `GET 400 /api/log`, 但 token 被替换. `[推断]`
   - 错误路径: 可通过纯函数切片覆盖 `sanitizeReqUrlForLog`; 若能在夹具中触发 `handle` 抛错, 断言 `ERROR` 行不含 token. `[推断]`
   - 畸形 URL 边界: `/file?rel=%zz&k=<token>`, 编码值内嵌 `%26k%3D<token>`, 含 `%0A`/`%0D` 的值, 超长 query, 重复参数; 断言脱敏函数不抛错, 日志仍单行, token 不出现. `[推断]`
2. 直链日志重放 (验收标准 2):
   - 生成真实本地直链 token; 请求一次成功后, 从 `server.out.log` 抽取所有 `k=` 值; 断言没有值与真实 token 相等, 且把日志中出现的候选值作为 `k` 重放 `/file` 均不能得到 200 (或候选只是 `[redacted]`). `[推断]`
   - 人工向临时 `server.out.log` 追加一行含真实 `k=<token>` 的旧格式请求行 (模拟历史日志), 再用远程仅有 `log` 权限 (无 `logRaw`) 的管理员读 `/api/log?src=out`; 断言返回 `redacted:true`, 文本含 `k=[redacted]`, 不含 token; 本地原文/`logRaw` 分支也断言 token 被 `redactLogSecrets` 兜底替换 (若采用该策略). `[推断]`
   - 同法测试 `server.err.log` (`src=err`) 与 `/api/admin/audit` 旧记录. `[推断]`
3. 管理审计脱敏:
   - 触发 `POST /api/admin/config` (或 `/api/users`, `/api/admin/session`) 后读临时 `admin-audit.log` 与 `/api/admin/audit`: 行仍为合法 JSONL, 含 `ts`, `action`, `ok` 等既有字段, 中文人读行仍带本地时间前缀; 不含任何 `k=`/`password=` 原值. `[推断]`
   - 通过请求参数或 User-Agent 注入 `k=<token>`/`password=secret`/`%0A` 到审计可控字段 (如 `?user=`), 断言原始审计文件与 `/api/admin/audit` 文本都不含 token/密码, 且无换行注入. `[推断]`
   - 人工追加一条损坏的非 JSON 行或旧含 token 行到 `admin-audit.log`, 断言 `/api/admin/audit` 返回文本仍被清洗, 不因 `catch` 原样返回泄露. `[推断]`
4. 活动内容响应头 (负向):
   - 夹具文件: `page.html`, `PAGE.HTML`, `page.HTM`, `page.HtMl`, `page.xhtml`, `page.XHTML`, `page.svg`, `PAGE.SVG`, `page.xml`, `page.XML`, `page.mhtml`, `page.MHT`, `page.xsl`, `page.shtml`, `page.pdf` (若纳入), `noext` (内容为 `<script>alert(1)</script>`), `fake.txt` (内容为 HTML), `fake.jpg` (内容为 HTML), `中文 名.html`, `quote'name.html`.
   - 对每个活动文件 GET `/file?rel=...` (本地认证) 与带有效 `k` 的 `/file?rel=...&k=...`, 以及 `&download=0`/`&download=1`:
     - 状态 200; `Content-Disposition` 以 `attachment;` 开头并含 `filename*=UTF-8''...`; `X-Content-Type-Options: nosniff`; `Content-Security-Policy` 含 `sandbox` 且含 `default-src 'none'`; `Content-Type` 为 `application/octet-stream` 或非活动类型; 正文与磁盘原文件字节一致 (下载内容不被改写). `[推断]`
     - `Range: bytes=0-9` -> 206 且同样带上述安全头与 `Content-Disposition`; `If-None-Match` -> 304 且带安全头; 非法 Range -> 416 且带安全头; HEAD -> 200 且带安全头, 正文为空. `[推断]`
   - 大写扩展名 `.HTML`, `.SVG`, `.HTM`, `.XML`, `.MHTML` 必须全部命中活动策略; 查询串 `?download=0`, `?k=...`, `?foo=.jpg` 不能绕过. `[推断]`
   - `noext` 与 `fake.jpg` (内容像 HTML): `Content-Type` 不得为 `text/html`/`image/svg+xml`; 有 `nosniff`; 不内联执行. `[推断]`
5. 正常媒体与下载回归 (正向):
   - `pic.jpg`, `PIC.JPG`: `Content-Type: image/jpeg`, 无 `Content-Disposition: attachment` (不带 `download`), 带 `nosniff`, 正文原样, 200; `download=1` 时有 `attachment; filename*=UTF-8''...`. `[推断]`
   - `video.mp4`: `Content-Type: video/mp4`, 无 attachment, Range `bytes=0-99` -> 206, `Content-Range: bytes 0-99/<size>`, `Content-Length: 100`, 无 `Content-Encoding`, 正文 100 字节; HEAD 正常; ETag 304 正常. `[推断]`
   - `sub.vtt`: `Content-Type: text/vtt; charset=utf-8`, 内联, `nosniff`, 无 attachment; `sub.srt`: `application/x-subrip`, 内联; `plain.txt`: `text/plain; charset=utf-8`, `nosniff`, 内联; `data.json`: `application/json; charset=utf-8`, `nosniff`, 内联. `[推断]`
   - `/cue-preview.mp4` Range 206 且无 `Content-Disposition: attachment`; `/cue-preview.vtt` 为 `text/vtt; charset=utf-8` 内联; 证明 `serveRaw` 统一加 `nosniff` 没破坏随包预览素材. `[推断]`
   - `/api/thumb?rel=pic.jpg&w=160` 返回 `image/jpeg` 或 `image/webp` (取决于环境), 200/304 正常, 不被强制附件. `[推断]`
   - 若环境有 ffmpeg/可生成视频夹具, 复用 `transcodecheck` 或增加一条: `/api/play?rel=<video>` 原生分支 Range 206 `video/mp4`; 转封装产物分支 200/206 `video/mp4` 且无 attachment; `/api/subtitle/file` 返回 `text/vtt; charset=utf-8` 且前端 `fetch` 仍可用. 无 ffmpeg 时按既有套件规则 skip 并在报告说明. `[推断]`
6. 日志通道与格式回归:
   - 请求行仍为 `METHOD STATUS URL ms` 形态; `/api/log` 成功请求行写 `diag.log` 且含 `sec=log`; `/api/stats` 行仍写 `out.log`; 503 行仍含 `GET 503 /api/stats`; 关闭清理/异常行不受影响. `[推断]`

### 4.2 既有测试与检查命令

实现阶段 (收到 lead 写入指令后) 需跑:

- `node --check server.js`
- `node test/q04check.mjs` (新增专项)
- `node test/admsec.mjs` (远程日志脱敏/原文/审计)
- `node test/admcheck.mjs` (审计接口与字段)
- `node test/logpoll.mjs` (请求行格式/通道/自激)
- `node test/logboundcheck.mjs` (偏移与返回量)
- `node test/gzipcheck.mjs` (Range 不压缩, 静态 ETag/Vary)
- `node test/transcodecheck.mjs` (播放/Range/Content-Type/直链 fileinfo)
- `node test/shutdowncheck.mjs` (`/file` Range 流与关闭)
- `node test/p1check.mjs`, `test/exccheck.mjs`, `test/gracetailcheck.mjs`, `test/trayhealthcheck.mjs` (日志通道相关)
- `npm run check:doc` (文档改动后; `commentlint`, `fwlint`, `versionlint`, `themelint`, `partlint`, `changeloglint`)
- 最终 `node test/runall.mjs --iso` (由 lead 或授权后执行; 本轮分析阶段不运行)

## 5. 有意行为变化

实现后预期发生的变化, 需要在 report 与文档中写明:

1. 访问日志/诊断日志中的直链请求从完整 URL 变为白名单查询串, `k=<token>` 变为 `k=[redacted]`; 密码类与未知查询参数值变为 `[redacted]`. 依赖日志原文看令牌的排障方式不再可用. `[推断]`
2. 本地原文与 `logRaw` 读取旧日志时, 若采用兜底 `redactLogSecrets`, 旧日志中的 `k=`/密码类值也会被替换; 路径原文仍仅对 `seeRaw` 保留. `[推断]`
3. 远程 `log` 读取的旧日志中, 查询参数与 `k` 值被替换; 盘符路径, UNC, 正斜杠盘符路径与带空格路径均脱敏为 `...\文件名`/`.../文件名`. `[推断]`
4. 管理审计记录只保留白名单字段, 字符串字段控制字符被清洗, 敏感查询值被替换; 既有动作, 状态, `target` 正常内容不变. `[推断]`
5. `/file` 返回 HTML, HTM, XHTML, SVG, XML, MHTML, XSL, SHTML 等活动内容时, 从当前浏览器内联渲染变为 `application/octet-stream` + `attachment` 下载; 即使带 `k` 直链或 `download=0` 也下载. 前端点击非媒体文件走 `window.open(fileUrl)` (`public/index.html` L2848), 结果从新标签页渲染变为触发下载; 这是有意的安全变化. `[推断]`
6. 若将 `.pdf` 纳入活动集合, PDF 从内联预览变为下载; 若保留内联, 需在文档中说明该决定. `[推断]`
7. 若仅将 `.js`/`.css` 视为带 `nosniff` 的安全文本, 它们仍内联显示; 若纳入强制附件, 浏览器查看共享目录中脚本/样式源码将变为下载; 建议按"活动 MIME 强制附件或二进制"的严格口径纳入或至少确认策略. `[推断]`
8. 304/416 响应新增安全响应头; 正常媒体 200/206/304/HEAD 的状态码, 正文, Range, ETag, Cache-Control 不变. `[推断]`
9. 下载文件名对 `'()*` 的编码更严格 (若实施), 中文/空格/普通 ASCII 名称的编码结果不变. `[推断]`
10. `serveStatic` 随包页面/脚本/样式/图标以及 `/api/thumb` 缩略图行为不变; 若给 `serveStatic` 加 `nosniff`, 响应头多一项但不影响加载. `[推断]`

## 6. 风险与待确认项

- 待 lead 决定: `.pdf` 是否纳入活动内容强制附件; `.js`/`.mjs`/`.css` 是否仅 `nosniff` 还是也强制附件; `.txt`/`.json`/`.vtt`/`.srt` 是否额外加 CSP sandbox. 推荐最小集合为任务包明确列出的 HTML/HTM/XHTML/SVG/XML/MHTML/MHT/XSL/SHTML/PDF, 加 `nosniff` 覆盖全部 `serveRaw`. `[推断]`
- 待 lead 决定: `logRaw` 与本地原文是否也执行 `redactLogSecrets` (建议执行, 保证任何读取方式都不出现完整直链令牌; 路径原文仍只由 `seeRaw` 控制). `[推断]`
- 旧日志残留: 改动只影响新写入行; 磁盘上已存在的旧 `server.out.log`/`server.out.1.log` 等可能含旧令牌. 本轮真实 `logs/` 未发现 `/file?` 或 `k=` 行 `[实测]`, 但其他环境/轮转副本可能已有; 需要轮转, 截断或一次性清理策略由 lead 决定, 不在本轮代码改动范围. `[推断]`
- `adminRedactLog` 路径正则带空格与多路径同行的边界: 保守匹配可能吞掉相邻文本或只保留最后一个 basename; 脱敏优先于可读性, 需在单元测试中固定 `C:\Users\John Doe\AppData\Local\LanShelf\data` 不泄露 `Doe`, 同时确保 `admsec` 原有 `C:\Users\someone` 断言仍通过. `[推断]`
- 日志注入: `logDenied` 的 `user` 来自令牌 tag 解码, `rel` 与 `target` 来自查询参数; 本轮建议清洗控制字符. 若只做令牌替换而不清洗换行, 仍可伪造日志行; 建议一并修复. `[读码]` + `[推断]`
- 审计 `auditFmt` 的 `catch` 原样返回非 JSON 行是既有行为, 若旧文件包含损坏行或旧令牌, 仅写时白名单不能覆盖; 读时兜底必须覆盖该分支. `[读码]`
- `serveRaw` 的 304/416 分支目前不带 `Content-Type`/`Content-Disposition`; 浏览器缓存语义下把安全头补到 304 是推荐做法, 需要测试 `If-None-Match` 与旧缓存场景. `[推断]`
- 媒体播放风险: 对视频/音频响应加 CSP 可能影响某些外部播放器; 建议只对活动内容或纯文本响应加 CSP, 媒体仅加 `nosniff`; 最终以 Range 回归和实际播放测试为准. `[推断]`
- 不实施 TTL/撤销/轮换: 直链一旦签发仍长期有效直到文件大小或 mtime 变化; 日志脱敏只阻止日志泄露, 不解决用户主动分享链接或浏览器历史/剪贴板泄露; 任务包已明确排除增强. `[文档]`
- `server.js` 当前可能同时有 Q-01/Q-02 等其他任务写入; 实施前必须确认没有并行写者, 不与 Q-01/Q-02 同时写 `server.js`. `[文档]`
- 文档同步: `README.md` L274 的脱敏说明, L187-L196 直链说明, 以及 `docs/current/ARCHITECTURE.md` 的日志/静态边界描述在行为落地后需要更新; `docs/current/CONFLICTS.md` 可登记本次核对发现的既有缺口 (`adminRedactLog` 仅读时脱敏且不处理空格路径/查询令牌, 审计无字段白名单) 为已修复/待复核条目, 具体编号由 lead 按追加规则处理. `[文档]`

## 7. 结论

- 计划候选事实与当前代码一致: 请求行与错误日志会写入完整 URL 与 `k`; `adminRedactLog` 不脱敏查询令牌且路径覆盖不完整; 审计无字段白名单; `serveRaw` 对 HTML/SVG 等活动内容默认内联且缺少 `nosniff`/CSP. `[读码]`
- 推荐实现路径: 写时白名单查询脱敏 + 日志/审计读取兜底 + `serveRaw` 活动内容分类强制二进制/附件并补 `nosniff` 与 CSP sandbox + 304/416 安全头 + 新增 Q-04 专项测试与既有媒体/日志回归. 不改变正常图片/视频/字幕/缩略图/下载文件名/Range 播放. `[推断]`
- 本轮只读分析完成, 未修改任何产品, 测试或当前契约文件; 等待 lead 审核分析, 基线结果与写入授权后再修改 `server.js` 与 `test/`. `[文档]`
