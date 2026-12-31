# T-20261231-02 结案记录

结论: `[PASS] 接受`, N3 按用户确认的设计口径关闭并结案.

负责人: lead
日期: 2027-01-01

## 1. 验收闭环

- verifier 独立验收 `[PASS] 接受`, 证据与复核见 `verdict.md`.
- 验收者首轮退回归档于 `verdict.md`; 阻断项 (report.md 标点与主页刷新接线) 均已关闭.
- N1/N2/N4 为不阻断接受的后续测试增强项; N3 由用户在 2027-01-01 确认按设计关闭.

## 2. N3 收口 (2027-01-01, 用户同意)

口径: 设计如此; `folders.json` 损坏态下清单为空, `SP.browse` 目录树子层不可达; 内联告警条限定在配置清单层, 目录树层仅保留分区标题与导航告警色. 不改代码, 不补测试, N3 销项.

依据 `[读码]`:

- `server.js` 的 `readRootsFile()` 解析失败时置 `rootsBroken = true` 并返回 `null`; `getRoots()` 在 `rootsBroken` 为真且 `fromFile === null` 时把 `roots` 设为 `[]`, 因此 `/api/config` 的 `folders` 为空.
- `spBrowseOpen()` 需要 `SP.cfg.folders[idx]` 存在; `spOpenCell()` 与 `spOnFolders` 的 `enter` 动作也依赖清单条目. 空清单下没有可点击或可键盘进入的根.
- `spBrowseRestore()` 在当前 `folders` 中找不到保存的根时直接 `return`; 历史状态里的 `spWho: 'browse'` 不重建 `SP.browse`.
- `spFoldersSyncRefresh()` 发现当前根不在 `folders` 中时, 在目录树顶层且非多选/浮层状态调用 `spBrowseExit()` 退回清单层; 多选或浮层下先挂 `rootInvalidPending`, 回到目录层后统一退出.
- `spRenderFolders()` 在 `SP.browse` 分支提前返回, 早于 `warnHtml` 计算与插入; `spWarnSync(SP.cfg)` 在提前返回之前调用, 所以目录树层只保留标题与导航告警色, 不渲染内联告警条.

当前契约已同步到 `docs/current/ARCHITECTURE.md` 的 "配置类告警 (T-20261231-02)" 条目.

## 3. 后续项 (已由 T-20270101-01 关闭, 2027-01-01)

- N1: 真实远程管理员会话 HTTP E2E. 已由 `test/configwarnplus.mjs` 覆盖 (LAN IP 非回环来源, fb-sid + SCRAM x-admin-sid, HTTP 字段收敛与设置页无告警条/告警色).
- N2: `appDirWritable=false` 真实只读程序目录实例 E2E. 已由 `test/configwarnplus.mjs` 在临时程序副本 (NTFS 拒绝 WD,AD) 上覆盖, 程序信息两行与配置落数据目录均有真实运行证据.
- N4: 真实 bfcache 后退 E2E. 已由 `test/configwarnplus.mjs` 覆盖 (两次浏览器返回先过既有守卫, 同文档 token + pageshow.persisted=true, 主页自动重拉配置).
- 证据与独立验收见 `docs/work/T-20270101-01/`.

## 4. 提交状态

- 主提交 `6bc5fa5` (功能, 测试, 任务包) 与 `53a2e02` (桌面 12.31 归档) 已 push 到 `origin/main`.
- 本结案记录与 `status.md`, `docs/current/ARCHITECTURE.md` 的 N3 口径为随后一次提交并 push; 最终 HEAD 以 `git log` 为准.
