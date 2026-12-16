# T-20261216-29 任务包

状态: current

## 任务编号

T-20261216-29

## 目标

修复 `test/setcheck.mjs` 两条因 `public/sp-util.js` 迁移 (T-202616-16..22) 造成的静态字面断言漂移 (不计入浏览器夹具类失败). 本任务只改 `test/setcheck.mjs` 的两处断言, 不改产品代码, 不改变任何页面行为.

1. 线 6651-6654 断言 `HTML_SRC.indexOf("' · 共 '") >= 0`: 该字面 (spJobLine) 已随 T-202616-17 迁入 `public/sp-util.js:447`, `index.html` 中不再出现. 断言需同时读取 `public/sp-util.js` 源码 (新增 `UTIL_SRC` 常量, 不能拼进 `HTML_SRC` -- 文件头 76-78 行明确说明不能把两源拼成一个以避免误命中; 应改为并集判定: 两处来源任一处含旧串即失败, 目标串在任一来源出现即通过).
2. 线 6675-6681 断言 `HTML_SRC.indexOf("'程序目录(回退)'") >= 0`: 该字面 (`basedir-fallback` 的文案) 已随迁入 `public/sp-util.js:427`; 同样改为共查两源.
3. 其余断言与 07:17 定案 (T-20261216-26 改为计数 1 / 说明 spAsk 确定) 保持不动.

## 背景摘要

T-20261216-26 隔离复跑 `setcheck` 得 651 通过 / 7 失败; T-20261216-27/28 结论均把 7 条称为 "既有夹具失败". 但逐条核对后: 其中 2 条 (双空格间隔号 / 兜底已改回退) 不是环境夹具差异, 而是真实漂移 -- T-202616-16..22 把 `spJobLine` 与 `basedir-fallback` 文案迁到 `public/sp-util.js` 后, `setcheck.mjs` 的静态断言只读 `public/index.html` (`const HTML_SRC = fs.readFileSync(...index.html...)`, 第 81 行), 找不到迁走的字面而转红. 另 5 条 (管理审计时间命中 0/0; 手机 joined 夹具 4 条 no-row) 属临时实例环境差异, 不在本任务范围. 本任务把 2 条静态断言修好, 使 setcheck 回归到 653 通过 / 5 失败 (以实测为准).

## 允许修改的文件

- `test/setcheck.mjs` (仅新增 UTIL_SRC 读取 + 两处断言改写; 保持 CRLF)

## 只读范围

其余产品代码, 测试, 文档, 真实 config/logs/cache, PID 10724/16420.

## 明确排除的事项

- 不改产品代码; 不改其它断言; 不处理 5 条环境夹具失败; 不 commit/push; 不写真实 config/logs.

## 做法

1. 在 `test/setcheck.mjs` 的 HTML_SRC 读取之后新增 UTIL_SRC 读取 (public/sp-util.js, 读不到时空串).
2. 改 6651-6654 与 6675-6681: 旧串在 HTML_SRC 与 UTIL_SRC 都不得出现; 目标串至少在一处出现.
3. 起隔离临时实例 (8799 或借用 T-22/T-27 的做法, 临时目录), 跑 `BASE=... node test/setcheck.mjs`, 实测通过/失败数与断言; 结束后停止临时实例.
4. 回归 fwlint / runall --only=doc / node --check test/setcheck.mjs.

## 验收标准

1. `setcheck.mjs` 仅允许项改动; `node --check` 0.
2. 断言修复后两项对应的 OK 在隔离复跑中出现; setcheck 失败数由 7 降到 5 (全为环境夹具类), 不新增其它失败.
3. fwlint 零全角; doc 6/6.
4. 隔离: HEAD 仍 `3188d06` (本次不加新 commit; 若要提交由 lead 另定); 真实 admin-audit 18212 `C6E29767...AA41C`; config 8/8; PID 10724/16420 存活.

## 检查命令

```text
node --check test/setcheck.mjs
node test/fwlint.mjs
node test/runall.mjs --only=doc
```

## 工作量

小 (1 个文件 2 处断言). 完成后写 report/status, 交 verifier 复核或由 lead 凭隔离实测收口.
