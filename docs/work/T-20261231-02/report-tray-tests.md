# T-20261231-02 托盘测试报告 (tray-tests)

任务编号: T-20261231-02
角色: tray-tests
写入范围: test/trayhealthcheck.mjs, docs/work/T-20261231-02/report-tray-tests.md
未提交, 未推送.

## 改动

只改 test/trayhealthcheck.mjs (追加 36 行, 未改既有断言):

1. 单元段新增 1f 组 (test/trayhealthcheck.mjs:358 起), 复用既有 Windows PowerShell 5.1 dot-source 方式:
   截取 tray.ps1 函数区写入 tmp, 由 powershell.exe -File 载入后直接调用 Get-ConfigSummary.
   夹具 New-CfgRes 构造与 Invoke-RestMethod 一致的 PSCustomObject 响应 (folders/userCount/appDirWritable,
   可选 configBroken/dataDir/warnings), 不依赖真实目录或凭据.
2. 静态段新增一条 (test/trayhealthcheck.mjs:442): tray.ps1 全文不含 warnings 字面 (大小写不敏感, 含注释).

## 新增断言 (14 条单元 + 1 条静态)

- configBroken={folders:true,users:true} 且 data.warnings=['旧警告']:
  Notes 恰 2 条, 逐字等于 brief.md 两条新文案, 不含旧警告.
  folders 文案: folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中重新添加文件夹以修复
  users 文案: users.json 损坏, 局域网访问已拒绝. 请在设置页的"用户与账号"中新增或修改一个账号以重建该文件
- 仅 folders 损坏 -> 仅 folders 文案; 仅 users 损坏 -> 仅 users 文案.
- configBroken={folders:false,users:false} + data.warnings=['旧警告'] -> Notes 为空.
- configBroken 缺失 + data.warnings=['旧警告'] -> Notes 为空 (缺失不当作损坏).
- configBroken 为 null + data.warnings=['旧警告'] -> Notes 为空.
- RootWritable=false 且 configBroken 正常 + data.warnings=['旧警告'] + dataDir='D:\lsdata':
  Notes 恰 1 条, 以 "程序目录不可写" 开头, 含响应 dataDir, 不含旧警告.
  (lead 确认新行为文案为 程序目录不可写(日志已放到用户目录; 数据目录: <dataDir>), 测试不钉括号标点.)
- RootWritable=false 且 folders/users 都损坏 -> Notes 恰 3 条且含 dataDir.
- 静态: tray.ps1 不再含 warnings 字面.

## 证据

- [实测] node --check test/trayhealthcheck.mjs 通过.
- [实测] 对当前未改的旧 tray.ps1 跑 node test/trayhealthcheck.mjs: 通过 174 条, 失败 2 条.
  两条失败均为本次新增断言 (1f 首条 configBroken 派生断言与 warnings 静态断言), 既有 174 条全过,
  说明追加未破坏原测试. 真托盘段 (端口 8808, 临时目录) 通过.
- [实测] 在临时目录复制 tray.ps1 并按 lead 确认的新行为改写副本 (不碰仓库产品文件), 用同一套 1f
  断言代码对副本 dot-source 执行: 14/14 OK, 退出码 0. 证明断言本身可在目标实现上通过.
- [实测] lead 落地 tray.ps1 后复跑 node test/trayhealthcheck.mjs: 通过 190 条, 失败 0 条.
  1f 组 14 条新断言与 warnings 静态断言全部 OK, 真托盘段 (端口 8808, 临时目录) 全过.
  新实现读码核对: Get-ConfigSummary 由 $res.data.configBroken.folders/users 派生两条文案;
  RootWritable=false 行拼入响应 dataDir; 全文已无 warnings 字面.
- [实测] node test/fwlint.mjs 最终复跑: 1121 文件, 零全角. (中途曾报 brief.md 全角, 已由 lead 处理.)

## 待复跑

- [实测] 无本任务待复跑项.

## 未解决事项

- 无 (本任务写入范围). 仓库内其他文件的改动由各自负责人处理.
