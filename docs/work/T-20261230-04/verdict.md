# T-20261230-04 (H-02) 验收结论

任务编号: T-20261230-04
验收者: lead
验收日期: 2026-12-30
基线提交: 3016f67

[PASS] 接受

## 复核依据

- [读码] tools/dev/package.mjs: 导出 outputDirBlockedReason(outDir, root, {defaultOut}), path.resolve 归一 (Windows 小写, 尾斜杠/相对路径/点段/正反斜杠); 依次拒绝盘根 (含 UNC 共享根), 仓库根, 仓库子树, 仓库根祖先; 仅在未传 --out 时放行默认 dist 路径.
- [读码] buildPackage 顺序: readVersion -> 计算 defaultOut/resolvedOut -> 守卫 -> 失败 fail -> validateSources -> fs.rmSync. 守卫失败不会走到 rmSync; RELEASE_FILES 与复制/manifest/zip 逻辑未改.
- [实测] 独立复跑 node test/packageguard.mjs: 54 通过 / 0 失败; 覆盖纯函数路径用例, 临时夹具下 buildPackage/CLI 拒绝且 sentinel 保留 (证明未 rmSync), 仓库外临时目录与默认 dist 正常打包; 未向真实仓库/盘根调用.
- [实测] 独立复跑 node test/packagesmoke.mjs: 48/0, 正常打包/托盘 smoke 与缺文件负向用例通过.
- [实测] 独立复跑 npm test quick 10/10, npm run check:doc 6/6, packageguard 已登记 quick 档.

## 附注 (不阻塞接受)

- 守卫按路径字符串归一, 不解析 symlink/junction/8.3 短名; 若外部允许目录经链接别名指向仓库或盘根仍可绕过. 属任务边界内可接受的残余风险, 已写入报告, 后续可另立任务.
- 显式 --out 指向仓库内原默认 dist 路径现在会被拒绝; 未传 --out 的默认发布打包保持原语义.
