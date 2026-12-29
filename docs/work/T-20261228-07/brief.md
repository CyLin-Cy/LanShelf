# T-20261228-07 任务包: #bgChip 尺寸跟随 #topFab, 默认收起

任务编号: T-20261228-07

任务名称: #bgChip 收起态尺寸跟随 #topFab 与默认收起

基线提交: d081b0b (工作区含他人未提交文档/任务包, 不触碰)

负责人: lead

## 目标

1. #bgChip 收起态与 #topFab 同几何: 桌面 (>720px) 52x52 圆形, right 28 / bottom 28; 手机 (<=720px) 46x46, right 14 / bottom 14; 转圈 18/16px, 仍为卡片底 + 蓝圈, 不改实心强调色.
2. 默认收起: 只有 localStorage `fb-bgchip-collapsed` 为 `'0'` 时才按展开恢复; 缺失或 `'1'` 均为收起; 用户点击圆点展开写 '0', 收起写 '1'.
3. #topFab 与 #bgChip 同现时 #topFab 位于其上方 12px (桌面收起 92, 手机收起 72; 手机展开时随面板高度上移), 无任务时回原位.
4. 展开态已被 T-20261228-08 推翻为逐条任务面板; 07 的旧横条 (4.2) 与旧动态避让公式 (4.5) 不再作为实施依据.

## 允许修改的文件

- `public/index.html`, `public/app.css`, `public/parts.json` (与 T-20261228-08 同一实现)
- `test/bgpanel.mjs`, `test/runall.mjs`, `test/README.md`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261228-07/**`

## 只读范围

- `.fab` 外观/尺寸/hover/active/显示时机 (仅 bottom 增加 --topfab-lift).
- T-07 桌面样板与立案记录.

## 明确排除的事项

- 不实现 07 记录的旧版展开横条; 不改 #topFab 的任何视觉与滚动显隐逻辑.
- 不做 reduced-motion 关闭规则.
- 不 commit, 不 push.

## 已知候选事实

- 旧 `#bgChip` 固定 right 14 / bottom 14, 收起 32x30, 12px 转圈, 默认展开 (`collapsed=false`), 与 #topFab 重叠. [读码]
- 桌面宽屏左右分列与手机贴底规则来自 T-20261228-08. [文档]

## 验收标准

- 无任务时 #bgChip 不创建; 有任务默认 52/46 圆形; 存储 '0' 才恢复展开; 圆形点击展开并把焦点移到 收起, 收起/Esc 把焦点还给圆点.
- 桌面/手机收起与展开时 #topFab bottom 分别为 92 / 72 起算并加 #bgChip 实际高度; 无任务回 28 / 14.
- 无回归: 6.4/6.5 既有数值 (360x246, 319/333 宽面板, 行高, 轨道, 状态列, 按钮尺寸) 保持.

## 检查命令

- `node test/bgpanel.mjs`
- `node test/runall.mjs --tier=quick`
