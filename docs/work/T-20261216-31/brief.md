# T-20261216-31 任务包

状态: current

## 任务编号

T-20261216-31

## 目标

为 `test/runall.mjs` 增加 `--iso` 隔离全量模式: 自起一份临时 `server.js` (PORT 8790 默认, `LANSHELF_DATA` / `LANSHELF_CACHE` / `LANSHELF_LOG_DIR` / `LOCALAPPDATA` 全在 `%TEMP%\lanshelf-iso-*` 下), 把 `BASE` / `SB_BASE` / `P1_BASE` 指向它, 端口预检不再要求真实 8787 空闲, 结束时停掉临时实例; 从而可以一次跑完默认全量 (SUITES 共 67 条, 未标 groupOnly 的默认集是 55 条) 套件而不触碰真实 8787 服务 / 真实 config / 真实 logs. 同步在 `test/README.md` 的"怎么跑"一节写明用法.

## 允许修改的文件

- `test/runall.mjs` (新增 `--iso` / `--iso-port=` 解析, 隔离实例启停, 预检放宽, 子套件环境变量)
- `test/README.md` (怎么跑一节补 `--iso` 用法)
- `docs/work/T-20261216-31/{brief,status,report,manager-close}.md`
- `backup/rollback-T-20261216-31/`

## 只读范围

其它产品代码, 测试, 文档, 真实 config/logs/cache; PID 10724/16420.

## 明确排除的事项

- 不改任何套件的断言或产品代码; 不改默认 (非 --iso) 行为; 不写真实 config/logs; 不杀/重启真实服务.

## 验收标准

1. `test/runall.mjs --iso --only=setcheck` 冒烟: 1/1 通过, 8790 起停干净 (实测已过: 658/0, 2m34s, 结束后 8790 无监听).
2. `test/runall.mjs --iso` 默认全量 55 条: 记录 SUMMARY, 失败套件与原因; 结束后 8790 无监听, 临时目录可被清理; 真实 8787 / logs / config 不变.
3. `node --check test/runall.mjs` 0; fwlint 零全角; doc 6/6.
4. 真实 admin-audit 18212 `C6E29767...AA41C`; config 8/8; PID 10724/16420 存活且启动时间未变.
