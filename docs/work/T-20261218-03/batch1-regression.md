# T-20261218-03 批次 1 回归与交互门禁记录

日期: 2026-12-18 (Asia/Shanghai)
批次范围: Q-01, Q-02, Q-04, Q-03, Q-09 第 1-2 步.

## 隔离全量

命令: `node test/runall.mjs --iso`
结果: `[实测]` exit 0, `SUMMARY 56/56 通过, 总耗时 17m02s`.
原始日志: `C:\Users\CyLin\AppData\Local\Temp\lanshelf-check\check-2026-12-17T23-58-20.log`; 外层日志 `%TEMP%\lanshelf-batch1-full-iso.log`.
口径: runall 默认选择 56 个套件全部通过; 12 个 `groupOnly` 未包含, `p1check` 因缺设备/密码按设计跳过; 不表述为 68 套件全量或设备链路通过.

## 专项与补充回归

| 项 | 结果 |
| --- | --- |
| Q-01 `test/q01trust.mjs` | 34/0 |
| Q-02 `test/q02pathguard.mjs` | 29/0 |
| Q-04 `test/q04privacy.mjs` | 51/0 |
| Q-03 `test/q03atomiccfg.mjs` | 19/0 |
| Q-04 `test/transcodecheck.mjs` | 131/0, exit 0 |
| Q-09 `test/packagesmoke.mjs` | 46/0, 0 跳过, exit 0; `PACKAGE_OK files=21` (含 `src/config-update.js`) |
| 文档门禁 `node test/runall.mjs --only=doc` | 6/6, exit 0 |

## 交互回归门禁 (批次 1 清单对照)

| 流程 | 证据 | 结论 |
| --- | --- | --- |
| 正常本机同源访问, 地址栏访问 `/` `/settings` | q01trust, admcheck, e2e, setcheck, docacheck | 通过 |
| 托盘令牌, 关闭/重启 | q01trust, shutdowncheck 46/0, gracetailcheck 33/0, packagesmoke 真实托盘 | 通过 |
| 局域网 IP 未登录 401, Basic/管理登录, 跨站拒绝 | q01trust, admcheck 67/0, admsec 230/0, admui 188/0 | 通过 |
| 首页浏览, 搜索, 缩略图, 设置页 | setcheck 658/0, capcheck 123/0, numcheck 75/0, e2e 31/0, docacheck 36/0 | 通过 |
| 正常直链, 下载, Range, 字幕, 缩略图 | q04privacy 51/0, transcodecheck 131/0, gzipcheck 34/0, shutdowncheck 46/0 | 通过 |
| 设置保存与权限 | admsec 230/0, admui 188/0, q02pathguard 29/0, setcheck 658/0 | 通过 |
| 缓存清理与并发保存 | cachecheck 98/0, q03atomiccfg 19/0, p0fix 75/0, p0-gate 54/0 | 通过 |
| 登录退出与权限切换 | admcrypto 38/0, admcheck 67/0, admsec 230/0, admui 188/0 | 通过 |
| 发布包解压 smoke | packagesmoke 46/0 | 通过 |

## 有意行为变化 (与计划第七节一致)

- Q-01: 错误 Host, 跨站 Origin/Referer/Sec-Fetch-Site, 无来源头的回环 API 请求不再获得本机免密; 正常同源, 地址栏文档导航, 局域网认证, 托盘令牌, 有效直链保留.
- Q-02: 远程默认不能配置 Sharp/FFmpeg 路径; 手工路径必须在可信目录内且结构合法.
- Q-04: 活动内容强制附件/二进制并带 nosniff/CSP sandbox; 日志/审计不落令牌与密码类参数.
- Q-03: 配置写入改为字段级原子合并; roots 并发覆盖冲突返回 409; 搬运/清理不再无条件清 `prevDir`.

## 未完成门禁

- 12 个 `groupOnly` 套件未纳入本轮默认全量; Q-09 第 3 步将定义显式全量/扩展档位并纳入统计.
- 桌面 Chrome 与模拟器 Via 的人工/设备交互回归未在批次 1 单独执行; 自动化 Chrome 套件已通过, 模拟器链路仍由 p1check 跳过, 需在设备扩展门禁补证.
- Q-01..Q-04 独立验收 `verdict.md` 尚未出具.
