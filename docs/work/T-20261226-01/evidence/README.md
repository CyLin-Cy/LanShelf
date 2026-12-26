# T-20261226-01 证据目录

本目录保存 T-20261226-01 实施与验收证据:

- `playercontrols-run.log`: `node test/runall.mjs --iso --only=playercontrols` 结果(最终 132 通过 / 0 失败, 含 D1/D2/D3 回归).
- `iso-full.log`: 最终完整 `--iso` 全量 89/89 通过(22m10s, D1-D3 修复后), 含 playercontrols 132/0, selftest 292/0, cssvar 8/0.
- `subtitle-lift-metrics.json`: 横屏 794x361 与竖屏 361x794 高视频字幕上移前后 cue.line/snap/控制条/视频几何实测.
- `autohidden-hud.json`: 控制条自动隐藏状态下横滑时 HUD 的 computed visibility/opacity 与松手提交时间实测.
- `shots/`:
  - 桌面/手机 headless 真实页面:
    - `desktop-1305-custom-controls.png`: 桌面 1305x900 自建控制条 + 原生字幕(无重叠).
    - `mobile-361-portrait-controls.png`: 手机竖屏 361x794 控制条.
    - `mobile-361-swipe-hud.png`: 手机竖屏横滑 HUD(+15s / 0:25 / 2:00, 当前时间未提交).
    - `mobile-361-swipe-hud-autohidden.png`: 控制条自动隐藏(root opacity 0/visibility hidden)时横滑, HUD 仍可见(+15s / 0:25 / 2:00).
    - `mobile-794-landscape-lift.png` / `mobile-794-landscape-hidden.png`: 横屏字幕上移/隐藏恢复.
    - `land-1line-m.png`, `land-2line-m.png`, `land-3line-m.png`, `land-2line-l.png`, `land-2line-hidden.png`, `land-2line-shown.png`: 横屏 1/2/3 行与大字号上移/恢复像素证据.
    - `portrait-tall-2line-m.png`, `portrait-tall-2line-hidden.png`: 竖屏 9:16 高视频上移/恢复.
  - 模拟器 Via 真实页面(OnePlus_Ace5, 整屏 361x794 CSS, WebView 页面视口约 362x651 CSS, Via 7.3.3):
    - `via-android-custom-controls.png`: 自建控制条(播放/暂停, 时间, 进度条, 静音, 全屏).
    - `via-android-swipe-hud.png`: 拖动中 HUD +28s / 0:28 / 2:00, 当前 0:02 / 2:00 未提交.
    - `via-android-subtitle-lift.png`: 控制条可见时两行字幕抬到进度条上方.
    - `via-android-controls-hidden.png`: 控制条隐藏后字幕回到底部.

最终 `--iso` 日志见 `iso-full.log`; 独立验收结论见 `../verdict.md`.
