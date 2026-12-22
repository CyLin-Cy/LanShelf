# T-20261222-03 状态

任务编号: T-20261222-03

当前状态: passed

当前负责人: lead

已完成的交付:

- 已完成磁盘根目录与浅层系统目录扫描, 确认 `H:\Recovery`, `C:\Boot`, `C:\Documents and Settings` 缺口. [实测]
- 已实施 `SYS_DIR_NAMES` 补全 (10 个系统目录名) 与 `listSingle`/`listRecursive` junction 过滤顺序修复. [实测]
- 已扩展 `test/q06routes.mjs` 与 `test/admsec.mjs`; admsec 真实服务回归 238/0, 覆盖全部 10 个系统目录名, 混合大小写, 系统 junction, 非系统 junction, 非递归与递归列表. [实测]
- 已同步 `README.md` 与 `docs/current/ARCHITECTURE.md`. [实测]
- 独立验收 `sysdir-verify` 首轮 `[RETURN]` 指出 admsec 覆盖缺口, 补强后复核 `[PASS]`, 记录见 `verdict.md`. [实测]
- 真实服务已重启 (PID 3844 -> 15856), H: 根列表不再显示 `Recovery`; `/api/browse?path=H:\&hidden=1` 中 `Recovery` 为 `sys:true`. [实测]
- 完整门禁 `node tools/dev/gate.mjs --full` exit 0: quick-static 9/9, doc 6/6, package-smoke 48/0, iso-full selected=96 passed=95 failed=0 skipped=1 (唯一 skip 为 p1check 按设计缺 LS_PASS), 21m29s; 日志 `docs/work/T-20261222-03/gate-full-2026-12-22.log`. [实测]
- 产品提交: `376cc2e` (`fix(T-20261222-03): 补全系统目录识别并修复 junction 过滤`). [实测]

未解决事项:

- 无阻断项. 残余: 系统目录识别仍按目录名, 不读文件属性; `Boot` / `Recovery` 等同名普通目录会被当作系统目录; `Program Files` / `ProgramData` / 用户目录下的嵌套 Hidden+System 目录与 junction 不在本次名单内.

下一步:

- 本任务收口; 提交并推送后结束.

最后更新时间: 2026-12-22 20:48 +08:00
