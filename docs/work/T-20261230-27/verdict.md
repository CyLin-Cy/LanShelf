# T-20261230-27 (F-09 + F-10 + F-11 + F-12) 验收结论

任务编号: T-20261230-27
验收者: lead
验收日期: 2026-12-30
基线提交: fb44f41

[PASS] 接受

## 复核依据

- [读码] spSyncRun 仅在 spec.apply 执行后置 committed=true, finally 仅在 !isStream 且无 fail.msg 且 committed 时置 hadData=true.
- [读码] spLoadSec catch 以同 sec 任一 spec.hadData 计算 prior, 经 firstFailure(prior) 取 label/kind 传给 SHELL.notice; 仅 !prior 时替换 body 为错误空态.
- [读码] hashchange 监听开头 if (HOST !== 'home') return;.
- [读码] cssUrlEsc 对单引号/圆括号百分号转义, coverBgStyle, thumbBgStyle, pumpVideoThumbs 三处均使用, 无未转义 url('${...}').
- [实测] q07stores 81/0 (含 T27 契约断言 5 条), q07behavior 154/0, q07syncfail 36/0, syncwiringcheck 26/0, setcheck 669/0, fwlint 1100 文件零全角, doc 6/6, npm test quick 10/10.

## 附注 (不阻塞接受)

- F-10 prior 按同分区任一域 hadData 判定; 同分区多域部分成功时按 stale 处理.
- F-09..F-12 运行时行为由既有 q07behavior/q07syncfail 用例覆盖, 新增断言为源码级契约检查; 完整 --iso 全量门禁未跑.
