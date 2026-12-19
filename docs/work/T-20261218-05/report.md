# T-20261218-05 员工报告 (Q-02)

角色: 实施者 lead (基于 analyst-q02 只读分析)
基线: HEAD `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 修改文件

- `server.js`:
  - `ADMIN_PERM_DEFAULTS` 新增 `sharpPath: false`, `ffmpegPath: false`; `STRICT_NEW_KEYS` 纳入两键; 权限项 19 -> 21, 默认开 6 / 默认关 15.
  - 新增工具路径可信策略: `winPathNorm`, `isDriveAbsoluteLocal`, `pathUnder`, `toolTempRoots`, `toolTrustedRoots`, `canonicalToolPath`, `inspectSharpCandidate`, `inspectFfmpegCandidate`, `verifyFfmpegExe`.
  - 策略要点: 只接受盘符绝对本地路径; `realpathSync.native` 规范化后复检非 UNC/设备; 拒绝临时目录; 手工配置必须位于可信根 (应用目录, Program Files/ProgramData, WinGet, ffmpeg, sharp 包管理器与 node 目录等); Sharp 只接受包目录结构且 `package.json.name === 'sharp'` 与入口位于包内; FFmpeg 只接受 `ffmpeg.exe`, 普通文件, `MZ` 头, `-version` 输出含 `ffmpeg version`.
  - `normalizeThumbCfg` 对 `sharpPath` / `ffmpeg` 仅 trim, 不再 `path.resolve`.
  - `loadSharpFrom` 改为先 `inspectSharpCandidate` 再 `require(ins.entry)`; `canLoadSharpFrom` 复用静态校验; `detectSharp` 默认路径解析后反推 sharp 包目录并校验, 候选循环传入来源.
  - `ffmpegPath` 每个候选先 `inspectFfmpegCandidate` 再 `verifyFfmpegExe`; PATH 影子检测同样先校验后执行; 生效路径使用规范路径.
  - `/api/thumbcache` 预闸允许 `cache` 或 `sharpPath`; 解析 body 后 `sharp` 动作单独要求 `sharpPath`, 其他动作要求 `cache`. `/api/playcfg` 同理: `ffmpeg` 动作单独要求 `ffmpegPath`, `transcoder`/`probe` 要求 `play`.
  - 新增 `auditToolPath`, `AUDIT_ACT` 增加 `sharp.path` / `ffmpeg.path`; 路径动作成功或失败写细粒度审计 (含 target, status, reason) 并抑制通用 finish 钩子粗记录.
  - `sharp` 路由: 空路径恢复自动; 非空先静态校验, 同路径已加载检查移至校验后; 通过后 `loadSharpFrom(p, 'manual')` 验证并 `resetSharp()`; 失败写审计并 400. `ffmpeg` 路由: 空路径恢复自动; 非空先静态校验再验证, 通过后保存并 `resetFfmpeg(); ffmpegPath()`, 返回实际 `active`.
- `public/index.html`: 新增 `LK_SHARP` / `LK_FFMPEG`; `ADMIN_GROUPS.ops` 增加 `sharpPath` / `ffmpegPath` 两项 (level 1, warn 1, 带确认说明, 不进 ops/content 预设); Sharp 位置输入/保存/恢复默认改为 `sharpPath`; FFmpeg 位置输入/保存/恢复默认改为 `ffmpegPath`; 转码器与硬件预检仍用 `play`.
- `test/q02pathguard.mjs` (新增): 29 条专项断言.
- 既有测试更新: `test/admsec.mjs` 拆 `playcfg` 路径/非路径动作并增加 `sharpPath`/`ffmpegPath` 单独开关与互不连带断言, `myPerms` 19 -> 21; `test/admui.mjs` 权限项 21, 42 格, 46 开关格, 名单/读数同步; `test/admcheck.mjs` 迁移段补两键残留 true 不继承与 `permVer=2` 缺键默认关闭; `test/setcheck.mjs` 视频播放页断言改为 `play` 4 项 + `ffmpegPath` 3 项 + `browse`; `test/syncaliascheck.mjs` CRLF 21729 -> 21741.
- `README.md`, `docs/current/ARCHITECTURE.md` 4.1, `docs/current/CONFLICTS.md` C-24 同步权限项数, 默认值与工具路径策略.

## 2. 对应计划要求与行为变化

- 远程默认权限账号调用 Sharp/FFmpeg 路径设置返回 403; `cache`/`play` 默认开启不连带放行. `[实测]` (admsec 230/0)
- 即使单独授予路径权限, 相对路径, UNC, 临时目录, 不可信目录, 不存在路径, 任意 JS, 非 `ffmpeg.exe`, 包名不符, 入口指向包外的 Sharp 包均被拒绝; 负向夹具标记文件确认未被加载/执行. `[实测]` (q02pathguard 29/0)
- 合法本地 ffmpeg 与可信目录内结构完整的 sharp 包可配置, 恢复自动可用; 本机同源页面与托盘令牌仍可配置合法路径. `[实测]`
- 路径变更审计细粒度记录, 拒绝记录原因码. `[实测]`
- 有意收紧: 远程默认不能配置工具路径; 手工路径必须在可信目录内, 不能指向临时目录或任意 JS; 配置了环境变量来源时仍按原优先级生效, 但环境变量候选也先经过结构校验. `[实测 + 读码]`
- 回滚方式: 反向应用本任务对 `server.js`, `public/index.html`, 测试与契约的 diff; 不执行 git 回滚他人改动.

## 3. 实际执行的检查 `[实测]`

| 命令 | 结果 |
| --- | --- |
| `node --check server.js` | exit 0 |
| `node test/q02pathguard.mjs` | 29 通过 / 0 失败 |
| `node test/admcheck.mjs` | 67 通过 / 0 失败 |
| `node test/admsec.mjs` | 230 通过 / 0 失败 |
| `node test/admui.mjs` (经 runall --iso) | 188 通过 / 0 失败 |
| `node test/runall.mjs --iso --only=admcheck,admui,admsec,setcheck,capcheck,numcheck,synclive,cachecheck,p0fix,p0gate,statscheck,syncaliascheck,sputilcheck,partlint` | 首轮 12/14, setcheck 与 syncaliascheck 的旧计数断言失败; 更新断言后复跑 `setcheck,syncaliascheck` 2/2 通过 (setcheck 658/0, syncaliascheck 58/0) |
| `node test/runall.mjs --only=doc` | 6/6 通过, exit 0 |

## 4. 未解决事项与残余风险

- 独立验收尚未出具 `verdict.md`.
- 可信根内的恶意 `sharp` 包 (名称与入口结构合法但包内代码有副作用) 无法仅靠静态校验识别; 当前信任应用目录, Program Files/ProgramData, WinGet 与包管理器目录, 残余风险已在分析中说明.
- 环境变量 `SHARP_PATH` / `NODE_PATH` / `FFMPEG` / `FFMPEG_PATH` 指向的候选仍按原有优先级生效, 但必须先通过结构校验; 合法但位于非白名单目录的环境变量 Sharp 包会被拒绝, 需改放可信根或使用手工配置到可信目录.
- `GET /api/config` 与 `GET /api/thumbcache` 仍可能触发已通过校验的自动探测; 计划未要求本轮移除该惰性探测.
- 批次 1 全部完成后需再跑一轮完整隔离全量回归与交互回归门禁.
- 批次 1 收口全量已复跑: `node test/runall.mjs --iso` 56/56 通过, 17m02s, exit 0; 记录见 `docs/work/T-20261218-03/batch1-regression.md`.

## 5. 结论

Q-02 四步实现与专项/相关回归已完成, 状态提交为 review, 等待独立验收.
