# T-20261225-01 员工报告

任务编号: T-20261225-01
报告类型: 实施完成报告(独立复核首轮 RETURN 后已修订, 待复核)
基线提交: a0f0b286c23a7d8089c7e638cbff48c378ffba6e
最后更新时间: 2026-12-26

## 修改文件

生产代码:

- `public/app.css`(diff 13 行新增 / 1 行删除):
  - 既有 `.ov-submenu` 规则增加 `overflow-x:hidden`(独立复核首轮退回项: 经典占位滚动条下 `.vseg` 最小宽度与内容盒恰好等宽, Chrome 亚像素取整多出 11px 横向滚动条; 裁掉横向溢出后横向滚动条高度为 0, 三格文案仍完整).
  - C1: `.ov-submenu .vseg{min-width:min(168px,calc(100vw - 44px))}`
  - O2: `.ov-submenu .vhead{padding-bottom:4px}`
  - O1: `@media (max-width:720px)` 内 `.vmenu button{height:38px}` 之后新增 `.ov-submenu button{height:44px}`

测试:

- `test/selftest.js`(diff 200 行新增 / 4 行删除):
  - `withChrome(fn, opts)` 增加可选 `realScrollbars`: 默认仍加 `--hide-scrollbars` 保持既有档位不变; sizeRun 传 `{ realScrollbars: true }` 使用经典占位滚动条.
  - 新增 `SUB_SIZE_PROBE` 与独立 `sizeRun` 趟(1280 桌面, 721/720 断点, 361x794 手机, 176x700 极窄), 采集面板宽/高, `.vseg` 宽高, 三格宽高与裁切, 行高, 标题 padding, `.vv` margin-left, 以及 `hScroll = offsetHeight - clientHeight - borderTop - borderBottom` 与 `overflowXStyle`.
  - 新增 8 条尺寸断言(保留现有全部断言): 桌面仅字幕 `.vseg` >= 160px 且三行同宽; 三格约 56px 无裁切; 桌面 32px 行高与标题样式; 字幕/音轨不被 168px 限制; 721/720 断点; 手机 361 三行同宽且 44px; `#moreMenu` 仍 38px; 176px 面板 <= 176px 且 `.vseg` <= 132px 且无裁切.
  - 8 条尺寸断言中 4 条(桌面仅字幕, 字幕/音轨, 手机 361, 极窄 176)加入 `hScroll <= 0.5`; 桌面仅字幕另加入 `overflowXStyle === 'hidden'`, 并断言 `menuW` 在 184-188px 之间锁定纵向滚动条确实占位, 防止 `--hide-scrollbars` 回归导致漏检.

文档与任务包:

- `docs/work/T-20261225-01/plan.md`: 桌面方案副本(与桌面原文逐字节一致).
- `docs/work/T-20261225-01/brief.md`, `status.md`, `report.md`, `verdict.md`, `evidence/README.md`.
- `docs/work/T-20261225-01/evidence/`: 测试日志, 真实页面截图, 实测 JSON, 静态终检日志.
- `docs/current/ARCHITECTURE.md`: 末尾追加 1 条 T-20261225-01 界面约束(含 overflow-x:hidden 与经典滚动条回归说明).
- `docs/current/BACKLOG.md`: 最近任务清单追加 1 条 T-20261225-01 收口记录.
- `docs/archive/2026-12-25-vsubmenu-size/`: 归档桌面 T-01 方案原文(加 historical 文件头), README 与 manifest.json; `docs/archive/README.md` 增加索引行. 桌面 `整改方案-灯箱字幕菜单三项控件尺寸调整.md` 已删除; 桌面 `12.25` 仅保留 T-20261226-01 方案.

未修改: `public/index.html`, `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`, `docs/work/T-20261226-01/**`.

## 对应任务要求

- C1 仅字幕最小宽度: 按 Q2 取值 `min(168px, calc(100vw - 44px))`, 只作用于 `.ov-submenu .vseg`; `.ov-submenu` 的 `width:max-content` 与 `max-width:min(260px,calc(100vw - 24px))` 未改.
- O1 手机 44px: 位于 `@media (max-width:720px)` 内 `.vmenu button{height:38px}` 之后, 作用域 `.ov-submenu button`; 其他菜单手机行高仍 38px, 桌面 32px.
- O2 标题底部间距: `.ov-submenu .vhead{padding-bottom:4px}`; 字号 11px, 左右 padding 12px, 读数 `.vv` margin-left 5px 未改.
- 修订项 overflow-x:hidden: 为解决经典占位滚动条下横向滚动条, 在既有 `.ov-submenu` 规则内增加 `overflow-x:hidden`; 不改变纵向滚动, 不改变宽度与字号. 独立复核已验证该修复方向.
- 测试断言: 见上, 含真实占位滚动条条件下横向滚动条高度断言.
- 文档与归档: 已按 Q8 与 12.24 惯例完成.

## 实际执行的检查(均为修复后最终结果)

静态检查:

- `node --check test/selftest.js`: exit 0.
- `node test/fwlint.mjs`: 846 文件, 零全角.
- `node test/bomlint.mjs`: 829 文件, 无 BOM.
- `git diff --check`: exit 0.
- `node test/runall.mjs --tier=quick`: 9/9 通过, 8.3s. 日志 `evidence/quick.log`.
- `node test/runall.mjs --only=doc`: 6/6 通过, 4.1s. 日志 `evidence/doc.log`.
- 最终静态日志 `evidence/static-final.log`.

隔离回归:

- `node test/runall.mjs --iso --only=selftest`(SELFTEST_SHOW_SIZE=1, sizeRun 使用真实占位滚动条): 292 通过 / 0 失败, 1m25s. 日志 `evidence/selftest-iso.log`.
- `node test/runall.mjs --iso --only=selftest,sbprobe2,mobilecheck,e2e`: 4/4 套件通过, 2m31s:
  - selftest 292/0; sbprobe2 12/0; mobilecheck 48/0; e2e 34/0(全程 0 JS 异常, 0 console.error). 日志 `evidence/targeted-iso.log`.
- `node test/runall.mjs --iso`: 完整隔离全量 selected=88 passed=88 failed=0 skipped=0, 20m54s, exit 0. 日志 `evidence/iso-full.log`.
  - 含 setovroot 123/0, selftest 292/0, sbprobe2 12/0, mobilecheck 48/0, e2e 34/0, cssvar 8/0, widecheck 52/0, homecardprefs 252/0, imgplaceholder 207/0 等全部通过.
  - 历史记录: 修复前第一次完整全量 87/88, 唯一失败 setovroot 122/1 `列出盘符`(6 秒轮询遇 PowerShell 冷启动盘符枚举超时), 单独重跑 123/0(`evidence/setovroot-rerun.log`); 修复后第二次完整全量 88/88, setovroot 123/0 通过.

真实隔离页面实测(非合成夹具, 最终 CSS):

- 方法: 临时目录 `%TEMP%\t01-visual\` 起独立 `node server.js` 实例(端口 8895, 独立 data/cache/logs/localappdata 与 BROWSE_ROOT 夹具, 不碰真实 8787); ffmpeg 生成 4 秒 H.264/AAC 测试视频与 53 条 `sample.zh-N.srt` 外挂字幕; headless Chrome 1305x900 打开真实 `public/index.html` 与 `public/app.css`, 进入灯箱, 点开 `#vSub`, 滚到菜单底部截图并读取 DOM 几何. 结果存 `evidence/real-page-metrics.json`, 截图存 `evidence/shots/`.

| 场景 | 视口 | 面板外宽 | .vseg 宽 | 三格宽 | 行高 | 面板高差(menuH-clientH) | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 仅字幕 53 条外挂(桌面) | 1305x900 | 186px | 168px | 55.3 / 56.3 / 56.3px | 32px | 2px(仅边框) | 无横向滚动条, 纵向可滚到底 |
| 仅字幕 53 条外挂(极窄) | 176x700 | 150px | 132px | 43.3 / 44.3 / 44.3px | 44px | 2px(仅边框) | 无横向滚动条, 三格文字无裁切, 无横向溢出 |
| 仅字幕 53 条外挂(手机档) | 361x794(dsf2) | 186px | 168px | 55.3 / 56.3 / 56.3px | 44px | 2px(仅边框) | 无横向滚动条, 普通行与分段按钮均 44px |
| 字幕/音轨(2 条音轨 + 1 条外挂) | 1305x900 | 201.3px | 191.3px | 63.1 / 64.1 / 64.1px | 32px | 1.5px(仅边框) | 长音轨行仍撑宽面板, 不受 168px 限制 |
| 超长外挂字幕名 | 1305x900 | 260px(封顶) | 250px | 82.7 / 83.7 / 83.7px | 32px | 2px(仅边框) | 最小宽度不限制长名增长 |
| 仅字幕 2 条外挂(供 Via 同页对照) | 1305x900 | 178px | 168px | 55.3 / 56.3 / 56.3px | 32px | 2px(仅边框) | 无滚动条场景 |

- 说明: 修复前可滚动三档 menuH-clientH 为 13px(2px 边框 + 11px 横向滚动条); 修复后均为 2px(仅边框), 横向滚动条高度 0. 截图已按最终 CSS 重出, 底部不再出现圆角灰色横向滚动条.
- selftest 桩内实测(见 `evidence/selftest-iso.log` SIZE 行, 真实占位滚动条):
  - 1280 桌面仅字幕: 面板 186px, `.vseg` 168px, 三格 55.3 / 56.3 / 56.3px, 行高 32px, `hScroll` 0, `overflowXStyle` hidden, `scrollW === clientW === 176`; `.vhead` padding-top 6px / bottom 4px / left 12px, 字号 11px, `.vv` margin-left 5px.
  - 721px: 面板 186px, 行高 32px, `hScroll` 0; 720px: 面板 186px, 行高 44px, `hScroll` 0; 361x794: 面板 186px, 行高 44px, `hScroll` 0, 无裁切.
  - 176x700 仅字幕: 面板 150px, `.vseg` 132px, 三格 43.3 / 44.3 / 44.3px, 行高 44px, `hScroll` 0, `scrollW === clientW === 140`, 三格 `scrollWidth === clientWidth === 43`, 无省略号.
  - 手机段 `#moreMenu` 行高 38px(361 与 720), 桌面 32px; 未被 `.ov-submenu button` 误伤.
  - 1280 字幕/音轨(桩长音轨标签): 面板 241.7px, `.vseg` 231.7px, 行高 32px, `hScroll` 0. 说明: 方案合成夹具的 174.7px 来自另一组标签, selftest 桩的标签更长, 因此断言校验"长音轨行仍撑宽面板, 168px 下限不封顶, 三行同宽, 不超 260px", 不写死固定宽度; 真实页面 mixed 为 191.3px > 168px, 同样证明最小宽度未参与限制, 行为与改动前一致.

模拟器 Via 截图(最终 CSS 重拍):

- 环境: OnePlus_Ace5, 1264x2780 @560dpi = 361x794 CSS px, Via 7.3.3(mark.via, 从原 AVD 取出 APK 后重置可弃数据并重装), `adb reverse tcp:8895 tcp:8895` 访问临时隔离实例; 仅字幕夹具 2 条外挂字幕, 真实 `public/app.css`.
- 结果: `evidence/shots/via-emulator-361-only-sub.png`. 面板完整在屏内, 外挂字幕行, 关闭字幕, 三项控件(字幕延迟/位置/字号)均为 44px 触控行高, `-0.5s` / 复位符号 / `+0.5s` 两侧留白清晰, 无横向滚动条. 未做真机 Via 加测(可选项).
- 说明: 原 AVD 数据存在未知锁屏凭据且无窗口模式启动卡在 FallbackHome; 已按项目授权重置可弃的模拟器数据并重装 Via; 截图后模拟器与临时实例均已停止. 模拟器数据被重置为干净状态, Via 7.3.3 已重装.

截图清单(`evidence/shots/`, 全部为最终 CSS):

- `desktop-1305-only-sub.png`: 桌面仅字幕 53 条, 滚到底, 三项控件可见, 无横向滚动条.
- `desktop-1305-mixed.png`: 桌面字幕/音轨, 长音轨行撑宽.
- `desktop-1305-longname.png`: 桌面超长外挂字幕名, 面板 260px 封顶.
- `mobile-361-only-sub.png`: headless 361x794(dsf2)仅字幕 53 条, 44px 行高, 无横向滚动条.
- `narrow-176-only-sub.png`: 176x700 仅字幕 53 条, 三格文案完整, 无横向滚动条.
- `via-emulator-361-only-sub.png`: 模拟器 Via 真机尺寸截图.
- `desktop-1305-via-short.png`: 桌面同款 2 条外挂字幕对照.

## 检查结果

- AC-01 通过: 桌面 1280 与 361 视口仅字幕 `.vseg` 168px(>= 160px), 三行同宽; 三格约 55-56px.
- AC-02 通过: 仅字幕格子约 55-56px, 文字两侧余量约 12-14px(>= 10px); 面板 178-186px <= 260px; `scrollWidth === clientWidth`, 无省略号无裁切; 无横向滚动条.
- AC-03 通过: 长音轨行仍按内容撑宽面板(桩 241.7px / 真实页 201.3px), `.vseg` 不被 168px 限制, 三行同宽, 行高 32px; 行为与改动前一致.
- AC-04 通过: 三项分段控件宽度一致; 桌面行高 32px, 手机行高 44px, 与同面板普通行一致.
- AC-05 通过: 176px 视口面板 150px(含滚动条) <= 176px, `.vseg` 132px <= 132px, 文案完整且无裁切, 无横向溢出, 横向滚动条高度 0.
- AC-06 通过: <=720px `.ov-submenu` 普通行与分段按钮均 44px; 桌面 32px; `#moreMenu` 手机仍 38px.
- AC-07 通过: `.vhead` padding-bottom 4px, padding-top 6px, padding-left 12px, 字号 11px, `.vv` margin-left 5px; 标题与下方控件间距增加 2px.
- AC-08 通过: `git diff` 仅 `public/app.css`(13 新增 / 1 删除) 与 `test/selftest.js`(200 新增 / 4 删除); 另有任务包/当前契约/归档文档; `public/index.html`, JS, ARIA, 服务端, 配置与数据未改; 无横向溢出; e2e 0 JS 异常; 完整 `--iso` 88/88 通过.
- 独立复核首轮: [RETURN], 指出经典占位滚动条下 11px 横向滚动条与 selftest 漏检; 已按复核方向增加 `overflow-x:hidden` 与 `realScrollbars: true` + `hScroll <= 0.5` 断言, 重出截图与全量证据, 待复核者复审.

## 未解决冲突

- 无产品冲突.
- 历史环境波动: 修复前第一次完整 `--iso` 的 setovroot `列出盘符` 冷启动超时已单独重跑 123/0; 修复后完整全量 88/88, setovroot 123/0 通过. 未修改该测试.
- 未做真机 Via 加测(计划中为可选项); 模拟器 Via 已截图.

## 未做事项

- 未修改 `public/index.html` 的 DOM/JS/ARIA/文案.
- 未修改 `server.js`, `src/**`, `config/**`, `public/parts.json`, `PROJECT-MAP.md`.
- 未触碰 `docs/work/T-20261226-01/**` 与桌面 T-02 方案.
- 未提交或推送; 待独立复核复审通过后按用户 2026-12-26 指示直接提交并推送 T-01 相关显式路径(不包含未跟踪的 T-02 任务包).
