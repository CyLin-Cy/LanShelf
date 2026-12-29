# T-20261229-07 验收结论

任务编号: T-20261229-07

结论: [PASS]

验收日期: 2026-12-29

验收者: lead (执行者同为 lead, 以隔离套件与修复后设置页探针结果确认)

## 核对内容

- F-06: `spSyncMarkDirty` 记录 `data-sync-dirty-domain` (输入标注 `data-dirty-domain`); 新增 `spSyncClearDirtyDomain`; `spFetch` 写成功按路径 + action 映射域: `/api/covers` -> cover, `/api/thumbcache` action cap/auto/setDir/video -> 对应域, 其余缓存动作回退分区级; 缓存目录/视频秒数/保留期数值框分别标 dir/video/auto.
- F-11: `spCapFlush` 失败重画缓存面板恢复旧值, 成功返回 true / 失败返回 false.
- F-12: 设置页捕获阶段 Esc 监听先处理 `#authPop.show`, 关闭气泡并把焦点还给 `#whoBtn`.
- F-13: `spLoadConfig` 在 me.admin=false 或 403/401 时若 SP.auth 存在则 `spAuthClear()`; `spAuthRender` 已登录分支改为 `SP.auth && SP.admin`.

## 实际运行结果

- `node test/runall.mjs --iso --only=q07behavior,q07stores,setwrite,numcheck,capcheck,admui,admsec,selftest,q07syncfail`: 9/9 通过; q07behavior 128/0, q07stores 70/0, setwrite 50/0, numcheck 75/0, capcheck 123/0, admui 188/0, admsec 249/0, selftest 295/0, q07syncfail 36/0 [实测].
- 修复后设置页浏览器探针 (临时实例 + headless Chrome): P1 缓存目录草稿与 dirty 在封面保存后保留; P2 cap-mode 保存 500 后分段回到已保存值; P3 Esc 关闭登录气泡且焦点回 whoBtn; P4 过期 sid 清除 (authUser null, fbAdmin false, capsuleLoggedIn false, 只读标). 汇总 16 通过 / 0 失败 [实测].
- `node test/runall.mjs --only=doc`: 6/6 [实测].

## 残余风险

- 未映射的 action 回退分区级清 dirty; 已标注域在对应域清时受保护.
- `spCapFlush` 失败重画重置该面板滚动/折叠态 (输入值按 SP.thumb 旧值恢复).
- 未做模拟器/真机实测, 以 headless Chrome 隔离实例回归为准.

## 结论

接受.
