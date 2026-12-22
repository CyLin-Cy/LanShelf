# T-20261222-02 修订 1 复核结论

任务编号: T-20261222-02

复核时间: 2026-12-22 10:55 - 11:05 +08:00

基线提交: c96d8eb5dc722fd42487bff227871f226093b8fd

最终结论: [PASS] 接受 (修订 1 复核通过, 不覆盖原 verdict.md)

## 1. 背景与角色说明

独立验收者 cue-verify 对初始实施出具 `verdict.md`: `[PASS]` 接受, 附非阻断缺陷 D1 与附注 N1-N6. 管理者在提交前决定修复 D1 与可低成本消除的 N1/N4, 并重新派遣 cue-verify 做只读复核. cue-verify 尚未写出结论即因模型配额 (HTTP 402 QUOTA) 中断, 原实施子代理同样因配额中断于报告更新前. 因此本节复核由 lead 在最终工作区上执行, 明确区分:

- 初始 15 条验收标准与真实移动端 45/0 由独立验收者 cue-verify 完成, 见 `verdict.md`.
- 修订 1 的代码落地,复测与结论由 lead 完成, 并复用验收者编写的只读探针 `test-manual/cue-verify/probe.mjs` 与 `test-manual/cue-verify/mobile-probe.mjs` 复跑. 证据均标 `[实测]` 或 `[读码]`.

## 2. 修订内容核对 [读码]

| 项 | 修订 | 核对结果 |
| --- | --- | --- |
| D1 | `normalizeCueColor` 对 `CUE_LEGACY_COLORS` 改为 `Object.prototype.hasOwnProperty.call` 自有键查表 | `public/index.html` 当前实现一致; 损坏 color `constructor`/`__proto__`/`toString` 回落 `#ffffff` |
| 同类加固 | `cueStyle` 初始化,`applyCueStyle`,行内点击对 `CUE_EDGE` 做自有键校验且要求 `edge` 为字符串 | 当前实现一致; 损坏 edge 回落 `thin` |
| N1 | 手机档 `#spCue .sp-swatches button::after` 改为 36px 居中盒加 `clip-path` 收边 | `public/app.css` 当前实现一致; 外缘保留约 4.5px 透明外扩, 9px 间隙内相邻有效命中区不重叠, 仍在计划 36..40px 范围 |
| N4 | 最近色点击重建列表后, 浮层打开时把焦点还给同名新按钮 | `public/index.html` 当前实现一致 (`preventScroll: true`) |
| 回归 | `test/cuecheck.mjs` 新增 6b 节损坏存档原型链键用例与窄视口间隙中点断言 | 断言由 150 条增至 162 条 |

写入范围: `git status` 仅 `public/app.css`, `public/index.html`, `public/parts.json`, `test/README.md`, `test/runall.mjs` 五个已跟踪文件被修改, 新增未跟踪 `test/cuecheck.mjs` 与 `docs/work/T-20261222-02/` 文档; 未改 `server.js`, `src/`, 其他 `public` 资源, 配置或数据文件; 既有测试断言零修改. [实测]

## 3. 修订后实际执行结果 (lead 执行)

| 命令 | 结果 | 证据 |
| --- | --- | --- |
| `node tools/dev/parts.mjs` | 702 顶层函数 (home 84 / set 351 / both 267), 8 轮闭包, exit 0 | [实测] |
| `node test/runall.mjs --only=doc` | 6/6 通过; commentlint 166 文件 0 违规, fwlint 739 文件零全角, partlint 3 项通过, versionlint/themelint/changeloglint 通过 | [实测] |
| `node test/fwlint.mjs` | 739 文件零全角, exit 0 | [实测] |
| `node test/bomlint.mjs` | 722 文件无 BOM, exit 0 | [实测] |
| `node test/sputilcheck.mjs` | 104/0 | [实测] |
| `node test/syncaliascheck.mjs` | 11/0 | [实测] |
| `node test/syncgatecheck.mjs` | 9/0 | [实测] |
| `node test/syncwiringcheck.mjs` | 24/0 | [实测] |
| `node test/dpcheck.mjs` | 110/0 | [实测] |
| `node test/cuecheck.mjs` | 162/0, exit 0; 含 6b 损坏存档与间隙中点断言 | [实测] |
| `node test/runall.mjs --iso --only=setcheck,e2e,selftest,q07behavior,q07stores,q07syncfail,cuecheck` | 7/7, 5m30s, exit 0; setcheck 666/0, cuecheck 162/0, selftest 284/0, e2e 33/0, q07behavior 128/0, q07syncfail 36/0, q07stores 70/0 | [实测] |
| `node test-manual/cue-verify/probe.mjs` | 140 通过 / 0 失败; 原 D1 两条失败转通过, 其余全部通过 | [实测] |
| `node test-manual/cue-verify/mobile-probe.mjs` (环境变量注入临时账号) | 45 通过 / 0 失败; 真实模拟器 OnePlus_Ace5 + Chrome for Android + 局域网 IP + 两道登录墙; 含 36px 透明点击区,触摸拖动色域板/色相,HEX 输入法,最近使用,恢复默认 | [实测] |
| `git diff --check` | exit 0 | [实测] |
| 行尾/编码 | `public/index.html` CRLF 22798, 裸 LF 0, 无 BOM; `public/app.css` LF 4912, 无 BOM | [实测] |

## 4. 凭据与产物卫生

- 复跑 mobile-probe 产生的含已登录账号名截图已全部删除; `test-manual/cue-verify/mobile-results.txt` 中账号名已替换为 `<account>`; `mobile-console.log` 与探针脚本无账号口令; 模拟器已 `adb -s emulator-5554 emu kill` 关闭. [实测]
- 仓库 diff 与任务包文档无测试账号或口令. [实测]
- `test-manual/` 被 `.gitignore` 忽略, 测试产物不进入提交. [实测]

## 5. 残余事项

- 初始 `verdict.md` 的附注 N2 (清空最近使用仅全局 `clearCueRecent()` 无可见按钮, 符合不带入样板调试区), N3 (产品预览背板/粗细随控件动态, 符合计划 1.4/5.6), N5 (561px 浮层打开时超出行盒 10px 但仍在视口内无横向滚动), N6 (HEX Enter 时 change+blur 可能重复提交但幂等) 维持可接受判断, 未改.
- N1 已修复; N4 已修复; D1 已修复并有回归断言.
- 移动端仍只在模拟器内 Chrome for Android 156 实测, Via 未单独复测; 其他内核/iOS/真机输入法未验证. [推断]
- 未运行 `node tools/dev/gate.mjs --full` (可选, 仅发版流程要求; brief 要求的全部套件均已执行). [推断]

## 6. 最终结论

[PASS] 接受.

- 修订 1 全部落地且未越界; D1 与 N1/N4 修复经 `cuecheck` 162/0,验收者桌面探针 140/0,验收者移动端探针 45/0 及隔离 UI 子集 7/7 复测通过, 无回归.
- 原始 `verdict.md` 的 [PASS] 结论保持有效, 本文件为修订后的追加复核记录.
- 允许按明确路径本地提交, 不推送.
