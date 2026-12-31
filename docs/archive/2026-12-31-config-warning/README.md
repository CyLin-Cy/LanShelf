# 桌面 12.31 归档: 配置告警迁入设置页分区与移除主页 #cfgWarn 计划

文档属性: historical

- 来源: `C:\Users\CyLin\Desktop\12.31\` (项目创建的桌面工作目录, 2027-01-01 归档后删除).
- 关联任务: `docs/work/T-20261231-02/` (独立验收 [PASS]).
- 归档内容: 配置类告警迁入高级设置页分区的调整计划, 移除主页 #cfgWarn 黄条并全面删除 sharp 两条长文案的移除计划, 以及告警条交互样板 HTML, 共 3 份原文.
- 处理说明: 复制到归档目录时加入 historical 标记, 全角标点归一为 ASCII (同 `test/fwlint.mjs` 映射), 换行统一为 LF. 逐文件原始/归档 SHA-256, 字节数与标点映射数量见 `manifest.json`.
- 口径提示: 3 份原文是实施前制定的计划与样板, 已在 T-20261231-02 中实施并独立验收. 判断当前行为以 `docs/current/ARCHITECTURE.md`, `docs/current/CONFLICTS.md` 与 `docs/work/T-20261231-02/verdict.md` 为准; 计划中"待实施"等过程措辞不构成当前待办.
- 当前事实来源: 配置告警契约见 `docs/current/ARCHITECTURE.md` 的 "配置类告警 (T-20261231-02)" 条目; 逐项证据见 `docs/work/T-20261231-02/`.

## 文件清单

| 文件 | 内容 |
| --- | --- |
| `调整计划-告警迁入设置页分区.md` | folders.json / users.json 损坏态迁入设置页分区, 程序目录不可写改为程序信息只读信息行, 告警条按钮, 关闭与复发规则, 验收标准 (含落码定案回写) |
| `移除计划-cfgWarn主页黄条.md` | 移除主页 #cfgWarn, showConfigWarning, .cfgwarn, /api/config 的 warnings 与 sharp 两条长文案, 测试与托盘影响, 验收标准 (含落码定案回写) |
| `样板-告警迁入设置页.html` | 告警条形态, 按钮顺序与关闭逻辑的静态交互样板 (未改动项目代码) |
| `manifest.json` | 原始桌面文件与归档文件的字节数, SHA-256, 标点归一映射数量 |
