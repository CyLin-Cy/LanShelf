# T-20261224-02 验收结论 R2 (开关宽度校准)

[PASS] 接受

- `[实测]` 尺寸复核: 用 Pillow 对甲方两张截图逐像素量测. `C:\Users\CyLin\Desktop\捕获.PNG` ("自动寻找封面"): 控件外框 x=107..210, 104x32px; 选中格蓝底 (37,104,204) x=160..209, 50x30px; 未选中格约 51px 内容宽. `C:\Users\CyLin\Desktop\捕获1.PNG` ("主页卡片分区" 初版): 外框 x=552..630, 79x32px; 蓝底 x=592..629, 38x30px. 两者高度相同, 初版主页卡片窄 25px (约 24%), 单格窄约 12px, 视觉拥挤属实. lead 先前 "尺寸相同" 的判断作废.
- `[读码]` 根因: "自动寻找封面" 调用 `spSeg` 未传 `cls:'onoff'`, 输出纯 `.sp-seg`, 按钮沿用全局 `padding:6px 13px`, 自然外框 104px; 初版主页卡片输出 `class="sp-seg onoff"`, 命中 `.sp-seg.onoff{width:79px}` 与 `button{padding:0}`, 单格压到约 39.5px. 原计划 79px 口径与参考不符.
- `[读码]` 修正: `public/index.html` 的 `homeGridCardControlsHtml` 改为纯 `class="sp-seg"`; `public/app.css` 以 `#spHomeGrid .hgc-ctl-side .sp-seg` 固定 `width:104px;flex:0 0 auto`, 按钮 `padding:0;height:30px;display:flex;align-items:center;justify-content:center;text-align:center`, 选中态 `var(--acc2)` 白字; 未改管理页全局 `.sp-seg.onoff` 79px 规则, 未改 JS 行为.
- `[实测]` 新尺寸与窄屏: `test/homecardprefs.mjs` 断言纯 `.sp-seg`, 外框宽 104 (+/-0.6), 高 32 (+/-0.6), 每格约 50.5x30 (+/-0.6) 且两格等宽; 390px 主页浮层中 5 个开关仍各 104px, 不裁切, 页面无横向溢出. `node test/homecardprefs.mjs`: 237 通过 / 0 失败, exit 0 (`homecardprefs-r2.log`).
- `[实测]` 回归: `test/setcheck.mjs` 分区开关查询同步为 `.sp-seg`; 首轮隔离 `setcheck,tmodel,cardmenustyle` 中 setcheck 668/1, 唯一失败是旧查询 `.sp-seg.onoff` 计数为 0, 修改测试查询后单独复跑 `setcheck` 669 通过 / 0 失败 (`setcheck-r2.log`); 同轮 `tmodel` 26/0, `cardmenustyle` 39/0. `runall --tier=quick` 9/9 通过 (`quick-r2.log`), `runall --only=doc` 6/6 通过 (`doc-r2.log`), `git diff --check` exit 0.
- `[实测]` 截图目检: 项目 `shots/` 29 张由 R2 重新生成; 已目检 02 浅色默认, 19 390px 默认, 22 390px 批量全关 5/5/5/15: 开关比初版明显宽松, 与 "自动寻找封面" 比例一致, 无溢出. 桌面样板 HTML/CSS 同步调整, 7 张 `C:\Users\CyLin\Desktop\12.23\样板-*.png` 已重拍并目检代表图 (default, 小号白色, 批量设置深/浅, 窄屏, 恢复默认提醒框深/浅); 桌面计划已更新口径并保留旧记录.
- `[实测]` 编码与范围: `public/index.html` CRLF 23209, 裸 LF 0, 无 BOM; `public/app.css` 纯 LF 无 BOM; 仅改主页卡片开关相关标记与样式, 未改 `server.js`, `src/`, 配置; 桌面计划/样板仅本地文件变更.
- 附注: 本轮为小范围样式校准, 未重跑完整 18 套件或 gate --full; 已跑目标回归 + setcheck/tmodel/cardmenustyle + quick/doc. R2 改动尚未创建 git 提交, 由甲方决定并入既有提交或单独提交.
