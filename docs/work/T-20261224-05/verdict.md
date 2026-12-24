# T-20261224-05 验收结论

任务编号: T-20261224-05
验收者: lead (甲方 2026-12-24 全权委托规划,实施,验收)

## 结论

[PASS] 接受

## 逐项核对 (对照方案 §10 与任务包验收标准)

1. 含图片目录 `/api/list` 无 `dim=` 预读阶段: [实测] 真实 8787 `其他 (I:)/(图集)` 首次 37ms, 日志 `dirstat=1ms readdir=0ms stat=2ms cover=1ms json=0ms` (改造前 287ms 其中 dim=280ms); `test/listdims.mjs` 断言日志无 `dim=` 且无 `scan+dim=`. 通过.
2. `/api/list` 图片条目不含 `width/height`: [实测] 真实 8787 96 张图片 `withWidth=0`; `listdims.mjs` 断言 listSingle 与 recursive 均无 width/height 自有属性. 通过.
3. 前端角标/灯箱/详情经懒补正常: 未改 `public/index.html`; `/api/dims` 返回正确宽高 (`901.jpg` -> 850x1529); `selftest` 284/0 通过. 通过.
4. `/api/dims` 与 `dimCache` 未改: `src/routes/dims.js` 未改; `readImageSizeCached` 现仅 `/api/dims` 调用; 三张夹具 `/api/dims` 断言 8x6 / 48x12 / 12x48. 通过.
5. 回归套件: `listdims` 14/0, `q06routes` 962/0, `selftest` 284/0, `--tier=quick` 9/9, `--only=doc` 6/6. 通过.
6. 文档/索引同步且无死代码: `server.js` grep 零残留; `sections.mjs` 已去 `dimsInlineWanted`; `PROJECT-MAP.md` 重新生成; `ARCHITECTURE.md`/`BACKLOG.md`/`test/README.md`/`runall.mjs` 已更新. 通过.

## 未阻塞的残余

- T-05 未重跑 `--iso` 全量 (仅定向回归 + quick + doc); 依据: 改动只涉及两处列表内联段与三个死常量, 新套件 `listdims` 覆盖两处列表路径与 `/api/dims`, `q06routes`/`selftest` 通过.
- 未推送远端.

## 提交

本任务产品改动,新测试,索引与文档/任务包提交到本地 `main` (不推送).
