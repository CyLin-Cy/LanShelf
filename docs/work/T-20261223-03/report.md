# T-20261223-03 员工报告

任务编号: T-20261223-03

当前状态: 实现, 定向验证, 独立复核与完整门禁排查均已完成, 待收口.

## 1. 范围

把已获甲方认可的 v3 样板迁入生产主页卡片网格. 只改桌面小号卡片 `body.grid-s` 的列宽曲线; 中号/大号/列表/手机端/共享文件夹网格不改.

修改文件:

- `public/app.css`: 小号 `--card-w` 改为双目标缓增曲线, 同步 T 模型注释.
- `public/index.html`: `gridCardWidth()` 小号兜底 200 -> 197, 同步注释.
- `test/tmodel.mjs`: 断言从"桌面卡宽恒定 200"改为双目标缓增曲线与 1280/2560 命中点.
- `test/vresize.mjs`: 仅同步注释中的桌面卡宽示例.
- `test/runall.mjs`, `test/README.md`: tmodel 说明同步.
- `docs/current/ARCHITECTURE.md`: 记录当前 T 模型双目标缓增契约.

## 2. 实现

`public/app.css` 的桌面小号 `--card-w`:

```css
max(68px,min(calc(30.07vw - 100.7px),calc(192.083333px + 0.188802083vw),196.916667px))
```

分段含义:

- 低宽度取原升段 `30.07vw - 100.7px`, 不低于 68px.
- 约 980px 起与原升段连续衔接(数值连续, 斜率由 0.3007 降为 0.001888, 无宽度台阶), 进入慢增线 `192.083333 + 0.188802083vw`.
- 1280 时 `w=194.5px`; 2560 时 `w=196.9167px`; >=2560 封顶 196.916667px.

仍是 T 模型: `--card-w` 只由视口宽度决定, 不读列数或项目数. `.grid` 继续 `repeat(auto-fill,var(--card-w))` + `justify-content:center`; `measureCardGrid()` 仍量实际轨道宽并写入 `--card-square`, 卡高等于卡宽. 无 JS 布局算法重写.

`gridCardWidth()` 小号兜底从 200 改为 197, 覆盖新曲线最大值约 196.9167, 用于 `vgMetrics` 尚未量出的极端情况.

## 3. 实测结果

`[实测]` `node test/tmodel.mjs`: 16 通过 / 0 失败. 原始输出保存为 `docs/work/T-20261223-03/tmodel.log`.

关键行:

```text
win   | 内容宽 | 列数 | 卡宽  | 卡高  | offsetX | 横向溢出
2600  | 2557   | 12   | 196.9 | 196.9 | 20.1    | 0
2560  | 2517   | 12   | 196.9 | 196.9 | 0.1     | 0
2500  | 2457   | 11   | 196.8 | 196.8 | 76.1    | 0
...
1300  | 1257   | 6    | 194.5 | 194.5 | 9.9     | 0
1280  | 1237   | 6    | 194.5 | 194.5 | 0       | 0
1200  | 1157   | 5    | 194.3 | 194.3 | 64.6    | 0
...
900   | 857    | 4    | 169.9 | 169.9 | 67.7    | 0
cap 3000: 14 列, 卡宽 196.9, offsetX 9.2, 横向溢出 0
cap 3200: 15 列, 卡宽 196.9, offsetX 3.7, 横向溢出 0
cap 3840: 18 列, 卡宽 196.9, offsetX 7.3, 横向溢出 0
```

验收点:

- 1280 半屏: 6 列, 卡宽 194.5, 卡高 194.5, 居中额外偏移 0; 首卡从内容区 16px 左内边距开始.
- 2560 全屏: 12 列, 卡宽实测约 196.9, 卡高约 196.9, 居中额外偏移 0.1px (浏览器 1/64px 取整); 首卡从 16px 左内边距开始, 无可见额外留白.
- 桌面 1000~2600 共 81 个宽度点 (每 20px 一点) 卡宽沿缓增曲线, 最坏偏差小于 0.2px, 随视口宽度单调不减.
- 封顶单独采样 3000/3200/3840, 卡宽均约 196.9 且不继续增长; 删除 cap 会让 3840 处卡宽涨到约 199.3, 本断言可抓到.
- `gridCardWidth()` 兜底实测: 清空 vgMetrics 后小号197, 中号280, 大号360.
- 已采样中间段 600~980 连续, 每 20px 窗口卡宽变化小于 8px.
- 全程无 >10px 卡宽跳变, 无横向溢出, 卡片宽高差小于 0.6px.
- 桌面段居中余量两侧对称断言通过: 测试按一位小数显示值计算, 容差1.0px; 未取整布局的对称性由 `justify-content:center` 决定, 一处取整导致的差值示例约0.3px.
- 手机段 560/480/412/390/361/320 六个宽度全部 offsetX=0, 仍为 1fr 铺满.
- 共享文件夹网格 8 个宽度点卡宽 154 恒定, offsetX 正常.

其他定向检查:

- `[实测]` `node test/runall.mjs --tier=quick`: 9/9 通过, 含 bomlint/commentlint/fwlint/versionlint/themelint/partlint/changeloglint/runallscore/q09modules.
- `[实测]` `node test/cssvar.mjs`: 8 通过 / 0 失败 / 0 警告, light 与 dark 主题下变量均解析.
- `[实测]` `node test/syncaliascheck.mjs`: 11 通过 / 0 失败; 本轮未改同步总线逻辑.
- `[实测]` `public/index.html` 仍为 CRLF 22800 行, 裸 LF 0, 无 BOM.

完整门禁:

- `[实测]` `node tools/dev/gate.mjs --full`: 进程 exit 1, 日志 `docs/work/T-20261223-03/gate-full-2026-12-23.log`. quick-static 9/9, doc 6/6, package-smoke 48/0; iso-full `COUNTS selected=96 passed=93 failed=2 skipped=1`, 21m15s, 唯一 skip 为缺 LS_PASS 的 p1check.
- `[实测]` 失败两项为 `capcheck` 与 `logboundcheck`, 原因均为子服务 EADDRINUSE 起不来, 不是断言失败. 排查发现后台 Android 模拟器 `qemu-system-x86_64.exe` PID 13576 以 `Bound` 状态占着 TCP 8902/8912/8920 等端口 (`Get-NetTCPConnection` 可见, 状态不是 Listen). 这是运行环境端口占用, 与本次 CSS/HTML 改动无关.
- `[实测]` 两项改用空闲端口单独复跑均通过:
  - `CAP_PORT=8922 CAP_ENV_PORT=8923 CAP_MISSING_PORT=8924 CAP_LEGACY_PORT=8925 CDP_PORT=9365 node test/capcheck.mjs`: 123 通过 / 0 失败, 日志 `docs/work/T-20261223-03/capcheck-altports.log`.
  - `LB_PORT=8930 LB_CDP_PORT=9382 node test/logboundcheck.mjs`: 19 通过 / 0 失败, 日志 `docs/work/T-20261223-03/logboundcheck-altports.log`.
- 同一轮全量里与本改动相关的 setcheck 666/0, widecheck 52/0, mobilecheck 48/0, landscapecheck 33/0, admui 188/0, tmodel 16/0, cssvar 8/0, themedark 16/0 均通过. 因此本次改动未引入回归; 全量未取得 exit 0 仅因上述模拟器占口, 未杀模拟器或改端口配置.

## 4. 独立复核

- 首轮复核 `[RETURN]`: 生产 CSS/兜底算术正确, 但 tmodel 只采到2600px且容差0.2px, 删除>=2560封顶项仍可全绿. 已修复: 新增3000/3200/3840封顶采样与断言, 新增 gridCardWidth 兜底断言, 手机六宽度与桌面余量对称断言, 文档精确为"连续衔接".
- 第二轮复核 `[PASS]`: 阻断项已关闭. 删除 cap 后3000/3200/3840偏差0.83/1.21/2.42px 均会失败; 兜底若退回200也会失败. 残余仅提示测试取整容差与旧手工脚本, 已同步到报告.

## 5. 影响与边界

- 这次是视觉布局参数调整, 不改服务端, 不改配置, 不改 API. 静态 CSS/HTML 更新后刷新页面即可生效.
- 中号/大号/列表/手机端/共享文件夹网格不变.
- 非目标宽度仍有 T 模型居中留白: 1099 约两侧各多留 14.6px, 1440 约各多留 79.1px; 1920 因列数变 9 恰好接近命中, 两侧约各多留 1.8px. 与 v3 样板实测一致.
- 桌面卡宽不再是恒定常数, 而是随视口从约 194px 慢增到约 197px; 这是同时命中 1280 与 2560 的必要条件. 卡宽仍不随列数变化, 不产生换列阶跃.

## 6. 残余

- `test/vresize.mjs` 未登记进 runall, 本轮只同步注释. 直接运行在启动探测阶段因既有 `fetch(BASE)` 未带同源头返回 401 而中断 (`测试服务没起来`), 属该手工脚本旧认证漂移, 与本次 CSS 改动无关; 未扩展修改其逻辑.
- 生产页面只在临时实例 headless Chrome 中按多宽度实测, 未在用户真实浏览器做像素截图对比. 真实 8787 为静态文件服务, 刷新即可加载新 CSS.
