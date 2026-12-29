# T-20261230-03 (H-01 + H-10) 验收结论

任务编号: T-20261230-03
验收者: lead
验收日期: 2026-12-30
基线提交: 3016f67

[PASS] 接受

## 复核依据

- [实测] tray-supervisor.ps1 与 tools/thumb.ps1 首 3 字节均为 EF BB BF; 字节数各增加 3, 去掉 BOM 后正文 SHA-256 与修复前逐字节一致, 换行计数不变, 仅补 BOM.
- [读码] test/bomlint.mjs: BOM_OK 改为仓库相对路径集合 (tray.ps1, tray-supervisor.ps1, tools/thumb.ps1, tools/everything/ev-helper.ps1), walk 跳过这些文件后统一做正向断言; 缺失/过短/不可读/缺 BOM 均 exit 1; 其它扫描文件带 BOM 仍判失败.
- [实测] node test/bomlint.mjs: exit 0, 必须带 BOM 的 4/4 个文件已带 BOM. 实施者在临时镜像做过缺 BOM, 多 BOM, 必需文件缺失的反向验证均 exit 1, 镜像已清理.
- [实测] PowerShell 5.1 Parser::ParseFile: 两脚本 errors=0, tokens=3746/761. 本机 ACP=65001, 故以字节与 lint 为主证据.
- [实测] 独立复跑: npm test quick 10/10, npm run check:doc 6/6, node test/bomlint.mjs 通过; 本任务文件零全角.

## 附注 (不阻塞接受)

- test/runall.mjs 的 bomlint note 仍为旧"例外"措辞, 不在本任务写范围, 并入后续文档/注释收尾.
- 未跑完整 --iso 全量回归与真实托盘运行; 脚本正文未变, 仅补 BOM.
