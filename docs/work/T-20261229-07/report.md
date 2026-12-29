# T-20261229-07 报告

任务编号: T-20261229-07

状态: review

负责人: lead (原子代理未开工即因上游 QUOTA/502 中断, 由 lead 实现)

## 实现摘要

- F-06 草稿保护: 输入打标时记录细粒度 dirty 域 (`data-dirty-domain` -> `data-sync-dirty-domain`), 新增 `spSyncClearDirtyDomain(domain)`; `spFetch` 写成功按 API 路径 + 请求体 action/字段映射到域: `/api/covers` -> `cover`; `/api/thumbcache` action `cap` -> `cap`, `auto` -> `auto`, `setDir` -> `dir`, `video` -> `video`, 其余缓存动作回退分区级; `/api/searchcfg`/`/api/playcfg`/`/api/users`/`/api/admin/config`/`/api/roots` 仍按分区清. 缓存目录框标 `dir`, 视频秒数框标 `video`, 保留期数值框标 `auto`; 封面保存只清封面域, 不清缓存草稿.
- F-11 保存失败回滚: `spCapFlush` 失败时重画缓存面板 (按 `SP.thumb` 旧值恢复分段与数值), 成功返回 true, 失败返回 false.
- F-12 登录气泡 Esc: 设置页捕获阶段 Esc 监听先检查 `#authPop.show`, 若打开则 `spAuthPopClose()` 并把焦点还给 `#whoBtn`, 然后 return.
- F-13 过期 sid: `spLoadConfig` 在 `me.admin === false` 或 403/401 时若 `SP.auth` 存在则 `spAuthClear()`; `spAuthRender` 的"已登录"分支改为 `SP.auth && SP.admin`, 服务端未确认管理员时不显示已登录胶囊.
- `public/parts.json` 登记 `spSyncClearDirtyDomain`.

## 修改文件

- `public/index.html`
- `public/parts.json`
- `docs/work/T-20261229-07/report.md`, `status.md`

## 测试结果

- `node test/runall.mjs --iso --only=q07behavior,q07stores,setwrite,numcheck,capcheck,admui,admsec,selftest,q07syncfail`: 9/9 通过; 其中 q07behavior 128/0, q07stores 70/0, setwrite 50/0, numcheck 75/0, capcheck 123/0, admui 188/0, admsec 249/0, selftest 295/0, q07syncfail 36/0 [实测].
- 修复后设置页浏览器探针 (临时实例 + headless Chrome, 基于审查探针改为修复后期望): P1 缓存目录草稿与 dirty 在封面保存后保留; P2 cap-mode 保存 500 后分段回到已保存值; P3 设置页 Esc 关闭登录气泡且焦点回 whoBtn; P4 过期 sid 清除 (authUser null, fbAdmin false, capsuleLoggedIn false, 只读标显示). 汇总 16 通过 / 0 失败 [实测].
- `node test/runall.mjs --only=doc`: 6/6 通过 [实测].

## 残余风险

- dirty 域映射按 API 路径 + action: 未在映射表内的 action 会回退到分区级清理 (可能清到同分区其它未标注域的草稿); 已标注的缓存输入 (dir/video/auto) 在对应域清理时受保护.
- `spCapFlush` 失败重画会重置缓存面板的滚动位置与折叠展开状态 (仅影响该面板, 不影响未提交输入; 输入框值按 SP.thumb 旧值恢复).
- F-13 清理在 401 路径由 spFetch 自身以及 spLoadConfig 各触发一次, `spAuthClear` 幂等.
- 未做真机/模拟器实测 (模拟器 OnePlus_Ace5 未启动); 以 headless Chrome 隔离实例回归为准.
- 全量隔离回归由 lead 在集成阶段统一执行.

## 后续

- 独立验收并填写 verdict.md.
- 下一任务 T-20261229-09 (图片灯箱异步回调).
