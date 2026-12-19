# T-20261218-05 Q-02 验收结论

验收日期: 2026-12-18 11:05 +08:00
验收方式: lead 在主会话直接复核 (独立验收子代理因额度耗尽不可用)
基线: `a15d1c7a8066651821a838ce5bad87adabedf82b`

## 1. 结论

通过. Q-02 工具路径权限整改完成, 专项与相关回归通过.

## 2. 验收依据

- `[实测]` `node test/q02pathguard.mjs` 于 2026-12-18 11:05 复跑: 29 通过 / 0 失败, exit 0.
- `[读码]` `server.js` 权限表新增 `sharpPath`/`ffmpegPath` 且进入 `STRICT_NEW_KEYS` (L2256, L2266); `canonicalToolPath` (L839), `inspectSharpCandidate`, `inspectFfmpegCandidate`, `verifyFfmpegExe` 与 `auditToolPath` (L2663) 调用点齐全.
- `[实测]` 批次 1 收口全量 `node test/runall.mjs --iso` 56/56 通过, exit 0; `admcheck` 67/0, `admsec` 230/0, `admui` 188/0, `setcheck` 658/0 随全量通过.

## 3. 覆盖范围

- 两项工具路径权限默认关闭, 需显式授予.
- 拒绝相对/UNC/设备/临时目录等不可信路径; Sharp 校验包名与入口边界; FFmpeg 校验 MZ 与 `-version` 输出后才可加载.
- `/api/thumbcache sharp` 与 `/api/playcfg ffmpeg` 单独要求对应权限; 审计记录 `sharp.path`/`ffmpeg.path` 与拒绝原因码.
- 前端 `LK_SHARP`/`LK_FFMPEG` 权限项与控件置灰.

## 4. 残余风险与边界

- 可信根内恶意 sharp 包属残余风险, 已通过校验边界限制; 环境变量非白名单目录的可信性未单独验收.
- 默认全量未覆盖的 groupOnly 与设备链路同 Q-01 口径.
- 上述残余不影响工具路径权限的核心行为结论.
