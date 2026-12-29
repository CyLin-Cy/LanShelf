# T-20261229-09 验收结论

任务编号: T-20261229-09

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (执行者同为 lead, 以隔离套件与独立探针结果确认)

## 核对内容

- 图片分支新增 `imgCurrent()` / `imgOnStage()`; `img.onload` / `img.onerror` 开头 `if (!imgOnStage()) return;`; `addPrev` 的 `p.onload` 开头 `if (!imgOnStage()) return;`.
- 快速切图后旧图 onload 不再隐藏当前转圈或追加旧占位; 旧图 onerror 不再覆盖新舞台; 旧预览 p.onload 不再把旧占位插入新舞台.

## 实际运行结果

- 隔离套件 `--iso --only=selftest,imgplaceholder,playmodes,playdecode`: 4/4 通过; selftest 295/0, imgplaceholder 207/0, playmodes 334/0, playdecode 35/0 [实测].
- 独立探针 (临时实例 + headless Chrome + CDP Fetch 拦截 /file): B 原图请求挂起后切回 A, 将 B 迟到请求以 404 释放 -> A 舞台保持有图且无错误页; 释放 A 请求后 A 正常显示且转圈隐藏. 探针 4 通过 / 0 失败 [实测].
- `node test/runall.mjs --only=doc`: 6/6 [实测].

## 残余风险

- 守卫按闭包条目与 DOM 包含关系判定; 同会话重复打开同一 rel 时以新闭包/新节点区分.
- 仅 headless Chrome 隔离验证, 未做模拟器/真机实测.

## 结论

接受.
