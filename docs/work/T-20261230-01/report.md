# T-20261230-01 (F-01) 修复报告

任务编号: T-20261230-01
当前状态: review
负责人: w0-fix01
日期: 2026-12-30
基线提交: 3016f67

## 1. 改动摘要

F-01 数据流为 MKV 未知 CodecID 经 `src/mkv-parse.js` 原样返回, 由 `src/play-service.js` 的 `playReason` 写入 `audioLabel`/`videoLabel`, 再经 `/api/fileinfo` 下发, 由 `public/index.html` 的 `fillOpenLink` 拼入 `vLinkHint.innerHTML`. 本次在允许范围内做两层防御:

1. 前端 `public/index.html` 的 `fillOpenLink`
   - `name` 改为保留原始文本; `why` 整段在写入 `vLinkHint.innerHTML` 前统一经既有 `esc()` 转义.
   - `extra` 的动态文案 `what` 也经 `esc()` 后再拼入静态 div 结构.
   - 原有提示文案, 颜色样式, 直链面板与链接行为不变. 文件保持 CRLF: 修改前 26074 个 CRLF, 修改后 26075 个 CRLF, 裸 LF 0 处.

2. 服务端 `src/play-service.js` 的 `playReason`
   - 新增工厂内 helper `codecLabel(raw, labels, fallback)` 与常量 `LABEL_MAX` (24), `LABEL_TEXT_RE`, `CODEC_TEXT_RE`.
   - 映射表查询改为 `Object.prototype.hasOwnProperty.call` 的自有属性查询; 命中且为长度不超过 24 的安全文本标签时原样返回, 因此 `H.264` / `H.265` / `TrueHD` / `AAC` / `AC-3` 等正常标签显示不变.
   - 映射表未命中的原始 CodecID 只在大写后满足 `[A-Za-z0-9._+-]{1,24}` 时返回安全短串; 含 `<`, `>`, `"`, `'`, `&`, 空格, 冒号, 括号, 斜杠, 反引号或超长的值回退通用标签 `未知`.
   - `audioLabel` / `videoLabel` 均改走该 helper. `audio` / `video` 原始编码字段, `playPlan` 档位判定与 `audios[].copy` 判定未改.

3. 测试
   - 新增 `test/f01xss.mjs`, 共 32 条断言.
   - Part A 直接 require `src/play-service.js`, 用注入的编码表和 `mediaTracks` 桩验证已知标签保持不变, HTML 片段/超长/原型键 CodecID 被安全化或回退.
   - Part B 在临时数据目录自起隔离 server, 现场拼 EBML/MKV 夹具: 恶意视频 `CodecID = <img src=x onerror=...>` 与恶意音频 `CodecID = <svg/onload=...>`, 超长 CodecID, 正常 `V_MPEG4/ISO/AVC + A_AC3` 与 `V_MPEGH/ISO/HEVC + A_AAC`. 先以真实 HTTP 调 `/api/fileinfo` 校验标签, 再以 headless Chrome 调真实 `fillOpenLink`: 分别传入原始恶意 info 与 server 归一化后的 info, 断言 `#vLinkHint` 内无 img/script/svg 等注入节点, 无脚本执行, 注入载荷只以文本显示; 同时断言 H.264, H.265, AC-3, AAC 正常文案仍显示.
   - `test/runall.mjs` 的 `SUITES` 注册 `f01xss` (base: false, 未加入 quick 档末级静态列表).

## 2. 文件与关键符号

| 文件 | 关键符号 | 说明 |
| --- | --- | --- |
| `public/index.html` | `fillOpenLink`, `esc`, `vLinkHint` | `why` 和 `extra` 动态文案统一经 `esc()` 转义后再拼入 `innerHTML`; 未新增顶层函数 |
| `src/play-service.js` | `createPlayService`, `codecLabel`, `LABEL_MAX`, `LABEL_TEXT_RE`, `CODEC_TEXT_RE`, `playReason` | 服务端标签白名单/安全化/截断, 未知危险值回退 `未知` |
| `test/f01xss.mjs` | `reasonFor`, `makeMkv`, `apiInfo`, `snapHint` | 新增 F-01 回归, 直接模块 + 真实 HTTP + Chrome |
| `test/runall.mjs` | `SUITES` | 注册 `f01xss` 为默认全量套件, quick 档不包含 |
| `docs/work/T-20261230-01/report.md` | 本文件 | 员工报告 |
| `docs/work/T-20261230-01/status.md` | 任务状态 | 更新为 review |

## 3. 测试命令与真实输出摘要

| 命令 | 真实结果 | 证据 |
| --- | --- | --- |
| `node --check src/play-service.js` | exit 0 | [实测] |
| `node --check server.js` | exit 0 | [实测] |
| `node --check test/runall.mjs` | exit 0 | [实测] |
| `node --check test/f01xss.mjs` | exit 0 | [实测] |
| `node test/f01xss.mjs` | `f01xss: 32 通过 / 0 失败` | [实测] |
| `node test/playservice.mjs` | `playservice: 41 通过 / 0 失败` | [实测] |
| `node test/q06routes.mjs` | `996 通过 / 0 失败` | [实测] |
| `node test/q09modules.mjs` | `49 通过 / 0 失败` | [实测] |
| `node test/q07behavior.mjs` | `通过 128 / 失败 0` | [实测] |
| `node test/runall.mjs --iso --only=setcheck --iso-port=8793 --timeout=300000` | `通过 669 / 失败 0`; `SUMMARY 1/1 通过, 总耗时 2m37s` | [实测] |
| `npm run check:doc` | 初跑 5/6 (fwlint 因 6 个 brief.md 全角标点失败); 并行任务修正 brief 后复跑 `SUMMARY 6/6 通过` | [实测] |
| `git diff --check -- public/index.html src/play-service.js test/runall.mjs` | exit 0 | [实测] |

### 3.1 需要说明的非本任务结果

- `npm run check:doc`: 03:31 首次运行 5/6 失败, 退出码 1. 失败项为 `fwlint`: 104 处全角标点, 分布在 `docs/work/T-20261230-01/brief.md` 13 处及 `docs/work/T-20261230-02..06/brief.md` 共 91 处; 这些 brief 不在本次允许修改的范围, 未改动. 随后并行任务修正了 brief 标点, 03:37 左右再次运行 `npm run check:doc` 得 `SUMMARY 6/6 通过`: `commentlint` 0 违规, `fwlint` 1003 文件零全角, `versionlint` 一致, `themelint` 10 项一致, `partlint` 0 违规, `changeloglint` 4 项通过. 两次运行均记录在此, 以最终复跑结果为准.
- `partlint` 仍报 counts WARN: `public/parts.json` 记录 90/352/316, 实际 90/353/318. 该 WARN 不判失败. 本改动只修改既有 `fillOpenLink` 函数体, 没有新增顶层函数; 实际计数与清单差异需由 lead 判断是否由并行任务或基线漂移引起.
- 直接裸跑 `node test/setcheck.mjs` (8799 上没有运行中的服务): `通过 42 / 失败 2`, 失败为 `页面就绪 + 设置页骨架存在` (`has:false, nav:false`) 与 `页面异常: ReferenceError: openSetPage is not defined`, 属于该套件依赖 `BASE` 指向运行中实例的前提未满足, 不是本次改动导致的回归. 随后用 `runall --iso --only=setcheck` 起隔离实例复跑得到 `通过 669 / 失败 0`.

## 4. 证据强度

- `[实测]` 前端 CRLF 修改, `fillOpenLink` 渲染安全, 服务端 `playReason` 标签安全化, 真实 HTTP `/api/fileinfo` 下发标签, 相关回归命令与退出码, 均来自本轮实际命令输出.
- `[实测]` `node test/f01xss.mjs` 的 Part B 证明: 恶意 MKV 的 `/api/fileinfo` 返回 `videoLabel === '未知'`, `audioLabel === '未知'`, 不含危险字符且长度不超过 24; Chrome 中 `#vLinkHint` 查询 `img,script,svg,iframe,object,embed,video,audio` 为 0, 计数器 `__f01v` / `__f01a` 保持 0; 原始恶意载荷只以转义文本呈现.
- `[读码]` `public/index.html` 的 `fillOpenLink` 不再把 `name`, `audioLabel`, `videoLabel`, `what` 未转义拼入 `innerHTML`; `vLinkHint.innerHTML` 只拼接固定样式结构, 文本部分统一 `esc()`.
- `[读码]` `src/play-service.js` 的 `codecLabel` 只接受自有映射值或安全短串; 未修改 `mkv-parse.js`, `routes/fileinfo.js`, `server.js`.
- `[读码]` 其他相关前端标签出口 (如 `remuxReason` 的调用点, 音频错误提示的 `esc(label)`, 详情面板 `setDpText`) 仍走文本或既有转义路径; 未发现本任务新增的未转义出口.
- `[推断]` 由于 `audioLabel`/`videoLabel` 已在服务端归一化, 即使其他前端位置拼接标签, 也无法再携带 `<`, `>`, `"`, `'`, `&` 等 HTML 元字符; 但本任务未逐个改写其他位置.

## 5. 残余风险与未解决事项

- `src/routes/probe.js` 对纯音频文件的 `audioLabel` 仍有独立的 `AUDIO_LABELS[...] || String(cc).toUpperCase()` 回落; 当前前端该值只在带 `esc()` 的音频错误提示中使用 (`show(d && (d.audioLabel || d.audioCodec))`), 不构成 F-01 的 `fillOpenLink` 注入, 但服务端输出本身未纳入本次白名单. 该文件不在本次允许修改范围, 建议后续任务复用 `play-service.js` 的标签归一化或单独加固.
- `/api/fileinfo` 仍按设计返回原始 `audio`, `video`, `audios[].codec` 等编码字段; F-01 只修 `audioLabel` / `videoLabel` 下发链. 其他消费原始编码字段的前端路径未在本任务逐一审计.
- 未知但含 `/` 等字符的旧 CodecID (例如部分 MKV 的 `V_MPEG4/ISO/ASP`) 现在会显示通用标签 `未知`; 已知映射表中的标签 (H.264, H.265, AAC, AC-3, TrueHD 等) 不受影响. 这是本轮采用严格纯文本字符集的预期取舍.
- `docs/current/ARCHITECTURE.md` 与 `test/README.md` 未更新: 两者超出本任务允许修改的文件范围. 新测试已登记在 `test/runall.mjs`, 文档同步留给 lead 决定.
- 工作区存在其他并行任务的未提交改动 (例如 `server.js`, `src/routes/list.js`, `test/bomlint.mjs`, `test/pathperm.mjs`, `test/q06routes.mjs`, `tools/dev/package.mjs`, `tools/thumb.ps1`, `tray-supervisor.ps1`, 新增 `test/packageguard.mjs` 与 `docs/work/T-20261230-02..06`), 这些不是 w0-fix01 的修改, 未还原未覆盖. 提交时请只显式加入本报告第 2 节列出的本任务文件.
- 本任务未执行 git commit / git push.
