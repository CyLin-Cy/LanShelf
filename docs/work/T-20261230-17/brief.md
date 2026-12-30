# T-20261230-17 (F-03 + F-04 + F-05): 前端分区 held 门统一, 写成功按域/字段清 dirty, 身份清理释放 held 与 dirty

任务编号: T-20261230-17
目标: 修复审查结论 F-03, F-04, F-05.
- F-03: spLoadSec 只在 cache 分支检查 held, thumb/play/search 切回时直接整块重画覆盖未提交草稿; SyncWiring.containers.cache 同时含 #spCacheBody 与 #spThumbBody, Sharp 路径草稿挂起整个 cache 分区.
- F-04: spFetch 对 /api/searchcfg, /api/playcfg, /api/admin/config, /api/roots, /api/browseopts, /api/users 以及未映射的 thumbcache action 走分区级 spSyncClearAllDirty(sec), 固化写入后清全分区会清掉同分区其他未提交草稿.
- F-05: 401/登出时 spAuthClear 不清理 dirty 标记与 held, cache 分区保留上一身份的草稿输入与只读画面.
允许修改的文件: public/index.html, public/sp-shell.js, public/parts.json, test/syncwiringcheck.mjs, test/q07behavior.mjs, test/q07stores.mjs, docs/work/T-20261230-17/.
只读范围: 其它 src 模块与测试.
明确排除的事项: 不改服务端接口; 不改 T27 的 F-09..F-12 语义 (同文件同批落码, 见 T-20261230-27); 不提交 (由 lead 验收提交).
验收标准:
1. F-03: spLoadSec 的 thumb/cache/play/search 四个分支切回时先经 held 门, 有未提交草稿时挂起, 清标后由 spSyncRenderRelease 补画; 动作保存后的重画经 spSecRender 同样受 held 门约束.
2. F-03: createSyncWiring 增加独立 thumb 渲染键与 #spThumbBody 容器, cache 容器只含 #spCacheBody.
3. F-04: spFetch 写成功只清本次提交的字段/域对应 dirty: searchcfg 按 jb.cfg 键或 defaults 全清 search 域; playcfg 仅 action=ffmpeg 清 spFfmpegPath; admin/config 按 idleMinutes/maxMinutes 清 spAdmIdle/spAdmMax; users 清 spf_name/spf_p1/spf_p2; roots/browseopts 与未映射 thumbcache action 只释放挂起不清草稿.
4. F-05: spAuthClear 在 resetSpecHadData 后先释放全部 renderQ[*].held/heldAt 再 spSyncClearAllDirty().
检查命令: node test/syncwiringcheck.mjs; node test/q07stores.mjs; node test/q07behavior.mjs; node test/q07syncfail.mjs; node tools/dev/parts.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: fb44f41 (T29 完成)
