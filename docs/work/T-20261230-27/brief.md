# T-20261230-27 (F-09 + F-10 + F-11 + F-12): 同步 hadData 仅 apply 后置真, 失败态区分 stale/error, hashchange 加 HOST 守卫, CSS url 转义

任务编号: T-20261230-27
目标: 修复审查结论 F-09, F-10, F-11, F-12.
- F-09: spSyncRun 验号失败提前 return 后 finally 仍把 hadData 置真, 后续首次加载失败被误标"刷新失败".
- F-10: spLoadSec catch 恒传 kind='error', 已有旧数据刷新失败仍显示"加载失败".
- F-11: /settings 独立文档仍注册 hashchange 监听且无 HOST 守卫, hash 变化会对不存在的 #crumbs/#main 调 load() 抛 TypeError.
- F-12: 手机端背景缩略图/封面用 url('${u}') 拼接, 而 thumbUrl/fileUrl 用 encodeURIComponent (不转义单引号), 文件名/封面名含单引号时 CSS url 字符串截断, 背景图失效.
允许修改的文件: public/index.html, public/sp-shell.js (仅 T17 容器/渲染键), public/parts.json, test/q07behavior.mjs, test/q07stores.mjs, docs/work/T-20261230-27/.
只读范围: 其它 src 模块与测试.
明确排除的事项: 不改服务端接口; 不改 T17 的 F-03/F-04/F-05 语义 (同文件同批落码, 见 T-20261230-17); 不提交 (由 lead 验收提交).
验收标准:
1. F-09: spSyncRun 仅在本轮真正执行 spec.apply 后置 committed=true; finally 仅当 !isStream 且无 fail.msg 且 committed 时置 hadData=true.
2. F-10: spLoadSec catch 计算 prior = 同 sec 任一 spec.hadData 为真; 用 firstFailure(prior) 得 label/kind 传给 SHELL.notice; 仅 !prior 时把 body 置为错误空态, 有旧数据时保留原画面.
3. F-11: hashchange 监听开头 if (HOST !== 'home') return;.
4. F-12: 新增 cssUrlEsc 对单引号与圆括号百分号转义, 并用于 coverBgStyle, thumbBgStyle, pumpVideoThumbs 的 backgroundImage.
检查命令: node test/q07stores.mjs; node test/q07behavior.mjs; node test/q07syncfail.mjs; node test/syncwiringcheck.mjs; node test/fwlint.mjs; node test/runall.mjs --only=doc.
证据要求: report.md 记改动与实测输出; verdict.md 验收结论.
基线提交: fb44f41 (T29 完成)
