# T-20261225-01 证据目录

本目录保存 T-20261225-01 最终实施与验收证据(均为修复 overflow-x 后的结果):

- `selftest-iso.log`: 隔离 selftest 292/0(1m25s), `SELFTEST_SHOW_SIZE=1`; sizeRun 使用 `realScrollbars: true`(经典占位滚动条). SIZE 行显示 d1280 menuW 186, hScroll 0, overflowXStyle hidden, scrollW == clientW 176; n176 menuW 150, hScroll 0, scrollW == clientW 140; 三格 clipped 均 false.
- `quick.log`: quick 9/9(8.3s).
- `doc.log`: doc 6/6(4.1s).
- `static-final.log`: node --check, fwlint(846 文件零全角), bomlint(829 文件无 BOM), git diff --check, doc 6/6 终检.
- `targeted-iso.log`: selftest, sbprobe2, mobilecheck, e2e 共 4/4 套件通过(2m31s): selftest 292/0, sbprobe2 12/0, mobilecheck 48/0, e2e 34/0.
- `iso-full.log`: 修复后完整 `--iso` 88/88 通过(20m54s), 含 setovroot 123/0 与 selftest 292/0, 无失败套件.
- `setovroot-rerun.log`: 修复前首轮全量唯一失败 setovroot `列出盘符`(冷启动盘符列举超过 6 秒)的单独重跑历史证据, 结果 123/0(55.5s); 修复后完整全量已 88/88 通过.
- `real-page-metrics.json`: 临时隔离实例真实页面在 1305x900, 176x700, 361x794 下仅字幕/字幕音轨/超长名等场景的面板, 分段, 三格, 行高, 标题 padding 实测; 可滚动三档 menuH - clientH 均为 2px(仅边框, 无横向滚动条; 修复前为 13px).
- `shots/`: 真实页面与模拟器 Via 截图(全部最终 CSS):
  - `desktop-1305-only-sub.png`
  - `desktop-1305-mixed.png`
  - `desktop-1305-longname.png`
  - `desktop-1305-via-short.png`
  - `mobile-361-only-sub.png`
  - `narrow-176-only-sub.png`
  - `via-emulator-361-only-sub.png`

独立复核首轮 [RETURN] 记录与修订后 [PASS] 结论见 `../verdict.md`.
