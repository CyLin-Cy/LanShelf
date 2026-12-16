# T-20261217-01 任务包

状态: current

## 任务编号

T-20261217-01

## 目标

在用户 2026-12-17 授权下完成 BACKLOG B-1 到 B-4:

1. 把用户授权声明写入 `AGENTS.md`, 同步 `docs/current/BACKLOG.md` 的旧隔离约束.
2. B-1: `package.json` 加 `check:iso` 脚本; 默认 `npm test` 行为不隐式改动.
3. B-2: 12 条 `groupOnly` 套件在 `--iso` 下整组跑一遍并记录结果.
4. B-3: `--iso` 临时目录清理策略 (成功默认删, 失败保留, `--iso-keep` 强制保留).
5. B-4: `p1check` 日志路径改 `P1_LOG_DIR` 覆盖, 并从模拟器经非回环地址跑完整认证链路.

## 背景摘要

BACKLOG 写入于 2026-12-16 收口后, 列出 B-1..B-5. 用户 2026-12-17 授权直接使用模拟器/真机, 项目配置与服务可停可重启, 仓库源码文档可改可提交, 用户资料目录可新建我们创建的文件, 原有文件只读; 旧约束 "不碰真实 8787 / 不杀 PID 10724/16420 / 不写真实 config/logs" 被取代. 2026-12-17 01:10 实测真实 8787 无监听 (日志显示 00:20:28 已优雅关闭, exit 0).

## 允许修改的文件

- `AGENTS.md`, `docs/current/BACKLOG.md`, `docs/current/ARCHITECTURE.md`
- `package.json`
- `test/runall.mjs`, `test/README.md`, `test/p1check.mjs`
- `docs/work/T-20261217-01/*`

## 只读范围

产品代码 `server.js`, `src/`, `public/` (本轮零改动); 真实 `config/` (只复制到临时目录, 不写); 既有历史任务包.

## 明确排除的事项

- 不改默认 `npm test` 隐式行为 (1b 决定不做).
- 不跑无参数 `node test/runall.mjs` (默认指向 8787, 即使当前未监听).
- 不把凭据写入仓库/脚本/文档 (只经环境变量传入).

## 验收标准

1. `node --check test/runall.mjs` 与 `test/p1check.mjs` 通过; `package.json` 可解析; `fwlint` 零全角; `runall --only=doc` 6/6.
2. `--iso` 成功结束删除临时目录, 失败保留, `--iso-keep` 保留 (三种实测).
3. 12 条 groupOnly 在 `--iso --only=...` 下 12/12.
4. 模拟器经 LAN IP 跑 p1check 35/0.
5. 真实服务状态如实记录; 结束无临时实例残留.

## 基线

HEAD `142e628` (本轮前置提交: 授权 + check:iso + 清理策略) 之后本任务包改动; 起始 HEAD `9fc0ae6`.
