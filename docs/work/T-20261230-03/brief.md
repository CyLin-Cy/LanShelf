# T-20261230-03 (H-01 + H-10): 托盘与缩略图脚本补 BOM, bomlint 正向断言

任务编号: T-20261230-03
目标: 修复 H-01 与 H-10. tray-supervisor.ps1 (实测首 3 字节 35 32 61) 与 tools/thumb.ps1 无 UTF-8 BOM, 与文件头声明/PS 5.1 中文注释契约不符; test/bomlint.mjs 对 BOM_OK 只跳过不校验, 属假绿.
背景摘要: 审查结论 H-01 [P1], H-10 [P3].
允许修改的文件: tray-supervisor.ps1, tools/thumb.ps1, test/bomlint.mjs, docs/work/T-20261230-03/.
只读范围: tray.ps1, server.js, docs/current/.
明确排除的事项: 除补 BOM 外不改脚本语义; 不提交.
已知候选事实: tray-supervisor.ps1:3-4 声明带 BOM; test/bomlint.mjs:44-49,75 把两文件列入 BOM_OK 后 continue; server.js:441 默认 powershell.exe 调用 tools/thumb.ps1.
验收标准: 两文件首 3 字节为 EF BB BF; bomlint 对 BOM_OK 文件改为"必须带 BOM"的正向断言 (缺失即失败), 其它文件仍"不得带 BOM"; PS 5.1 Parser::ParseFile 零错误; 现有测试通过.
检查命令: node test/bomlint.mjs; npm test; PowerShell 5.1 Parser::ParseFile 检查两文件.
证据要求: report.md 记字节检查, bomlint 输出, PS 解析结果.
基线提交: 3016f67
