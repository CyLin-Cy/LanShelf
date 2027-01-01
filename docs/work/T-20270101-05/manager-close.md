# T-20270101-05 结案记录

结论: `[PASS] 接受`, 用户 2027-01-01 同意的三项维护调整已全部完成, CI 已转绿.

负责人: lead
日期: 2027-01-01
基线提交: e298731

## 1. 调整结果

1. CI Quick static tier 失败:
   `test/packageguard.mjs` 第 3 节改为自建固定形状临时夹具 `<tmp>/a/b/LanShelf`, 不再假设真实仓库位于盘根下一层或名为 LanShelf.
   修复后本机与深层非 LanShelf 目录克隆均为 55 通过 / 0 失败.
2. 本机 `npm run check` 误报:
   `test/bomlint.mjs` 的 `SKIP_DIRS` 增加 `dist`; BOM_OK 对 4 个源码脚本的强制 BOM 检查不变.
   独立验收在临时克隆中证实: 带 BOM 的生成 dist 被跳过, 源码 BOM_OK 缺失与源码 BOM 探针仍判红.
3. 旧构建产物:
   已删除旧 `dist/LanShelf-1.12.0/`, `dist/LanShelf-1.12.0.manifest.json`, `dist/LanShelf-1.12.0.zip` 与空 dist 目录.
   dist 为 gitignored 可再生产物, 后续发布时重新打包.
4. 过期记录:
   T-20270101-04 的 status 与 manager-close 已更新为实际 CI 结果.

## 2. 验证结果

- [实测] 真实工作区 `npm run check`: 10/10; `npm run check:doc`: 6/6; `node test/packagesmoke.mjs`: 48/0.
- [实测] `node test/packageguard.mjs`: 55 通过 / 0 失败; 深层非 LanShelf 目录克隆 quick: 10/10.
- [实测] `node test/bomlint.mjs`: 无 dist 时 1140 文件, 4/4 个 BOM_OK 源文件已带 BOM, exit 0.
- [实测] 独立验收另做负向对照和带 BOM dist 的正向对照, 证明未放宽源文件扫描.
- [实测] 提交 `73c043d` 已推送; GitHub Actions run `53129525119` 结论 success (Quick, Documentation, Package smoke 三步均 success).

## 3. 提交与工作区

- 修复提交: `73c043d` (`test(ci): make packageguard portable and skip generated dist in bomlint (T-20270101-05)`).
- 工作区在结案文档更新前干净; 文档更新由随后提交落盘, 不改变产品与测试.
- 未改运行时代码, 未改告警功能, 未改 tools/dev/package.mjs, 未改桌面原件.

## 4. 残余事项

- `test/README.md` 第 50 行既有 "9 支" 说明与实际 quick 10 支不符; 属既有文档陈旧, 本任务未扩大修改.
- `bomlint` 跳过仓库根下名为 dist 的目录; 按仓库约定 dist 仅为 gitignored 构建输出.
- `packageguard` 仅在 win32 执行, 既有行为未改; CI 为 windows-latest.
