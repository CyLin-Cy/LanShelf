# T-20261229-09 报告

任务编号: T-20261229-09

状态: review

负责人: lead (原子代理未开工即因上游 QUOTA/502 中断, 由 lead 实现)

## 实现摘要

- `public/index.html` 图片分支 (`showCurrent` 内 `e.kind === 'image'`):
  - 新增 `imgCurrent()` (`viewer.list[viewer.i] === e`) 与 `imgOnStage()` (`imgCurrent() && vStage.contains(img)`).
  - `img.onload` 开头 `if (!imgOnStage()) return;`; `img.onerror` 开头 `if (!imgOnStage()) return;`.
  - `addPrev` 的 `p.onload` 开头 `if (!imgOnStage()) return;` (占位图尚未入舞台, 不能查 `vStage.contains(p)`, 只认当前原图仍在舞台).
  - 效果: 快速切图后旧图 onload 不再隐藏当前转圈或追加旧占位; 旧图 onerror 不再用错误页覆盖新图/新视频; 旧预览 p.onload 不再把旧占位插入新舞台.

## 修改文件

- `public/index.html`
- `docs/work/T-20261229-09/report.md`, `status.md`

## 测试结果

- 隔离套件 `--iso --only=selftest,imgplaceholder,playmodes,playdecode`: 4/4 通过; selftest 295/0, imgplaceholder 207/0, playmodes 334/0, playdecode 35/0 [实测].
- 独立探针 (临时实例 + headless Chrome + CDP Fetch 拦截 /file): 切到 B 后 B 原图请求被挂起, 切回 A, 把 B 的迟到请求以 404 释放 -> A 舞台保持有图且无"无法预览"错误页; 释放 A 的请求后 A 正常显示且转圈隐藏. 探针 4 通过 / 0 失败; 其中 A 因首次已缓存未被二次拦截, 该条为探针时序说明, 非产品断言 [实测].
- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].

## 残余风险

- 守卫以 `e` (闭包条目) 与 DOM 包含关系判定; 同一会话重复打开同一 rel 时以新闭包/新 DOM 节点区分, 旧节点不在舞台即被拒.
- 图片原图/预览的 onerror 仅在原图仍在舞台时处理; 已切走后静默丢弃 (符合预期).
- 仅做了 headless Chrome 隔离验证, 未在模拟器/真机实测.

## 后续

- 独立验收并填写 verdict.md.
- T-20261229-11 文档收口与全量回归.
