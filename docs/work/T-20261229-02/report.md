# T-20261229-02 员工报告

任务编号: T-20261229-02
报告人: lead
日期: 2026-12-29

## 完成内容

1. `public/index.html` `bgcCancelJob`: toast 改为 `kw ? ('后台' + convertWord(kw) + '任务已取消') : '后台任务已取消'`, 类型词走 `convertWord`, 空类型不再落到"转封装".
2. `public/index.html` `showViewerCancelled`: 标题 `what: w + '任务已取消'`; 同步该函数上方注释.
3. `public/index.html` `switchAudio`: toast 改为 `convertWord(convertKind) + '任务已取消,正在按第 ' + (next + 1) + ' 条音轨重新' + convertWord(convertKind)`.
4. 设置页任务行 `toast('已取消')` 未动; 面板取消 toast 与取消屏不去重 (甲方确认).
5. `test/selftest.js`: 绑旧文案的两条断言改为新文案 (`/转封装任务已取消/`); 探针同步到 T-20261228-06/07/08 契约: 面板取消按钮改用 `.bgp-row[data-rel=...] button[data-act="cancel"]`, 面板断言改读 `#bgpCount` / `#bgpSummary` / `.bgp-row.queued`, 完成提示断言改为 `#doneDock` 单条 / 折叠面板 / 已读, R1 用例前清桩服务完成事件并兼容 `.done-title` 与 `#doneHdTitle`.
6. `test/mobilecheck.mjs`: 取消卡标题断言改为 `/任务已取消/`.

## 实测

- `node test/runall.mjs --only=selftest`: 295 通过 / 0 失败. [实测]
- `node test/runall.mjs --only=bgpanel,mobilecheck`: 131/0, 48/0. [实测]
- `node test/runall.mjs --only=doc`: 6/6, fwlint 零全角. [实测]
