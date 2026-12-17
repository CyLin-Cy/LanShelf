# T-20261217-01 结案记录

结论: [PASS]

## 验收核对

| 项 | 实测 | 结果 |
| --- | --- | --- |
| 授权写入 AGENTS.md 并同步 BACKLOG | AGENTS.md 新增 "用户授权 (2026-12-17)" 一节; BACKLOG 第 0 节 HEAD 更新, 第 4 节替换旧约束 | 达成 |
| B-1 check:iso | `npm run check:iso -- --only=doc --iso-port=8792` 6/6, 4.2s; package.json JSON 合法 | 达成 |
| B-2 12 条 groupOnly | `SUMMARY 12/12 通过, 总耗时 2m21s`, exit 0 | 达成 |
| B-3 清理策略 | 成功删除 hguR9O; `--iso-keep` 保留 S2IheJ; `--timeout=1` 失败保留 h8FUHF; 旧遗留 6 个已清; 现存 0 | 达成 |
| B-4 p1check 完整链路 | 模拟器 Chrome 经 LAN IP 8790 跑出 `35 通过 / 0 失败`, exit 0 | 达成 |
| 语法与文档校验 | `node --check test/runall.mjs` 0, `node --check test/p1check.mjs` 0, `JSON.parse(package.json)` 通过, `fwlint` 491 文件零全角, `runall --only=doc` 6/6 | 达成 |

## 说明与偏差

1. 第一次 B-2 用 `--only=...,p0-gate,...` 被拒 (`不认识的套件: p0-gate`), 改用 SUITES id `p0gate` 后 12/12. 属命令书写问题, BACKLOG 已注记.
2. p1check 首跑 34/1: 失败点是 8s 阶段 `/api/log` 轮询 >= 3 的旧断言. 读码确认 2026-12-13 方案 D 后 stream 域为 15s 推送兜底周期, 8s 内只有 1 次; 改为 17s + `polls >= 1` 后通过. 这是测试脚本已漂移的断言, 不是产品缺陷; 产品代码零改动.
3. 另一次 34/1 失败因误用 viewer 账号 `Beta` 登录管理通道, 换管理员 `Beta_Root` 后通过; 说明两层认证与角色限制符合预期.
4. 模拟器冷启动后 Tailscale tun 未建立, 改走 LAN IP `192.168.0.150:8790`; 模拟器 Chrome 确认非回环免密.
5. 真实服务状态: 本轮开始 (01:10) 8787 无监听; 读 real out.log 尾部显示 00:20:28 `POST /api/shutdown` 优雅关闭 exit 0, 非本轮所为; 真实 `admin-audit.log` 仍 18212 字节 SHA 前缀 `C6E297678BD7F626` 未变; 真实 `config/` 只读复制未写.
6. 收尾: 临时实例已停 (8790/8791 无监听), `%TEMP%\t32\p1iso` 已删, `adb forward --remove tcp:9223` 已做, 模拟器已 `emu kill`; `%TEMP%\lanshelf-iso-*` 0 个.
7. B-5 可选项保留, 未设 git remote.

## 改动文件

- `AGENTS.md`, `docs/current/BACKLOG.md`, `docs/current/ARCHITECTURE.md`
- `package.json`, `test/runall.mjs`, `test/README.md`, `test/p1check.mjs`
- `docs/work/T-20261217-01/{brief,status,report,manager-close}.md`
