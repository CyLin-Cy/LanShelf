# T-20261224-01 状态

任务编号: T-20261224-01

当前状态: passed

当前负责人: lead

已完成的交付:

- 基线 `12f9096`; 工作区仅含本任务改动与未跟踪任务记录 (另有其他任务的 `docs/work/T-20261224-02/` 未触碰).
- `public/index.html`: 唯一 `IMG_PLACEHOLDER_SVG` 常量, `iconHtml` / `iconSpan('image')` 统一出口, 5 处运行时图片占位替换; CRLF 22804, 裸 LF 0, 无 U+1F5BC.
- `public/app.css`: 新增 `.ico-img{display:block;width:1em;height:1em;flex:0 0 auto}`.
- `test/imgplaceholder.mjs`: 新增真实服务 + headless Chrome 回归 207/0.
- `test/selftest.js`, `test/runall.mjs`, `test/README.md`: 注释与登记同步.
- `docs/current/ARCHITECTURE.md`, `docs/current/BACKLOG.md`: 当前契约与记录同步.
- 证据: `report.md`, `imgplaceholder-run3.log`, `selftest.log`, `syncaliascheck.log`, `quick.log`, `doc.log`, `ui-subset.log`, `shots/` 12 张浅色/深色截图.

实测汇总:

- `node test/imgplaceholder.mjs`: 207 通过 / 0 失败.
- `node test/selftest.js`: 284 通过 / 0 失败.
- `node test/runall.mjs --tier=quick`: 9/9 通过.
- `node test/runall.mjs --iso --only=setcheck,cardmenustyle,tmodel,spgrid,ovgrid,mobmenu,widecheck,cssvar,imgplaceholder`: 9/9 套件通过 (8m06s).
- `node test/runall.mjs --only=doc`: 6/6 通过; `fwlint` 791 文件零全角; `commentlint` 0 违规; `partlint` 0 违规; `syncaliascheck` 11/0; `git diff --check` exit 0.

未解决事项:

- 独立验收 `verdict.md` 为 `[PASS] 接受`; 产品, 测试, 文档与任务记录按显式路径提交, 不推送.
- 收口: 产品/测试/任务记录提交 `8d9c449`; 桌面 12.23 的计划与样板已随 T-20261224-02 收口归档至 `docs/archive/2026-12-24-home-card/`, 桌面原目录已删除.
- 真机 Via / 其他移动内核未人工复验; 手机端图片失败背景图路径行为未改, 仅 `thumbBox` 无背景图分支替换为新 SVG.
- `syncaliascheck.mjs` 当前无 CRLF 基线断言 (已是 SyncBus 行为测试), 行尾由字节统计直接核对, 见报告第 7 节.

下一步:

- 无. 任务已收口.

最后更新时间: 2026-12-24 10:32 +08:00
