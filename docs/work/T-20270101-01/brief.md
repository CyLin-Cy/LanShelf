# T-20270101-01: 配置告警补测 (N1 真实远程管理员会话, N2 真实只读程序目录实例, N4 真实 bfcache 后退)

任务编号: T-20270101-01
基线提交: 1971339
上级来源: docs/work/T-20261231-02/verdict.md 第 6 节 N1/N2/N4 与 docs/work/T-20261231-02/manager-close.md

## 目标

按 T-20261231-02 验收附注 N1/N2/N4 补三条真实环境用例, 不改产品契约; 如测试暴露产品缺陷, 先记录再按用户定案处理.

1. N1: 建立真实远程管理员会话. 服务监听 0.0.0.0, 经本机局域网 IP (非回环来源) 完成内容登录 (fb-sid) 与 SCRAM 管理登录 (x-admin-sid), 验证 /api/config?full=1 与会话页面: 响应不含 warnings/configBroken/dataDir/appDirWritable, foldersBroken 为公开布尔; 设置页 SP.admin=true 且 folders/users 无告警条, 无标题与导航告警色; 主页损坏空态为通用文案且无修复按钮.
2. N2: 复制程序所需文件到临时目录, 用 NTFS 拒绝写 ACL 使程序目录真实不可写 (程序数据目录保持可写); 验证 /api/config?full=1 appDirWritable=false 且 dataDir 为可写临时目录; 文件夹配置能保存到数据目录而非程序目录; 设置页程序信息两行显示数据目录与 程序目录 不可写 (标黄并附 配置已放在数据目录), 主页与设置页无横幅/告警条/告警色.
3. N4: 损坏 folders.json 的隔离实例中, 主页显示损坏空态 -> 点去设置页修复 -> 保存文件夹修复 -> 浏览器 history.back() 命中真实 bfcache (同文档 token 保留且 pageshow.persisted=true) -> 主页自动重拉配置并显示新文件夹, 损坏空态消失.

## 约束

- 不写死测试凭据: 账号与口令在测试运行时生成, 只存在于测试进程内存与临时实例数据目录的哈希存储中; 不写入仓库/脚本/文档/截图.
- 不触碰真实 config/logs/账号/8787; 全部使用临时目录与空闲端口. N2 仅对临时程序副本设置 ACL, 结束时移除并删除副本; 不修改 E:/LanShelf 本体 ACL.
- 新增 test/configwarnplus.mjs 并登记 test/runall.mjs 的 ui 与 settings 分组; 不改产品代码, 除非发现真实缺陷并先行记录.
- 新文件与注释使用 ASCII 标点; npm run check:doc, npm run check 与相关浏览器套件通过.
- 完成后由独立验收者复核, 任务包写入 docs/work/T-20270101-01/.

## 验收标准

1. N1/N2/N4 各有真实路径的直接运行证据, 不是页面内模拟.
2. test/configwarnplus.mjs 单独运行通过, runall ui 与 settings 分组通过.
3. 文档与当前契约同步说明三条附注已由本任务关闭; 未提交或推送除非用户要求.
