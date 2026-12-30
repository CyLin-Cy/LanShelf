# T-20261230-27 (F-09 + F-10 + F-11 + F-12) 实施报告

任务编号: T-20261230-27
实施者: lead
完成时间: 2026-12-30
基线提交: fb44f41 (T29 完成)

## 1. 改动摘要

- public/index.html F-09 spSyncRun:
  - task 内新增 let committed = false;.
  - once 分支与 snapshot 分支在 if (spec.apply) spec.apply(patch); 之后各置 committed = true;.
  - finally 改为 if (!isStream && !(spec.fail && spec.fail.msg) && committed) spec.hadData = true;. 验号失败提前 return 时 committed 仍为 false, 不再误置 hadData.
- public/index.html F-10 spLoadSec catch:
  - 计算 msg; prior = Object.keys(SyncBus.specs).some((k) => sp2.sec === sec && sp2.hadData); 取 firstFailure(prior) 的 {label, kind}; 调 SHELL.notice(sec, label + ': ' + msg, kind).
  - 仅 !prior 时把分区 body innerHTML 置为错误空态; 已有旧数据时保留原画面只显示 stale 提示.
- public/index.html F-11:
  - window.addEventListener('hashchange', ...) 开头新增 if (HOST !== 'home') return;, /settings 独立文档不再对不存在的 #crumbs/#main 调 load().
- public/index.html F-12:
  - enc 附近新增 const cssUrlEsc = (u) => String(u || '').replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');.
  - coverBgStyle, thumbBgStyle 与 pumpVideoThumbs 的 job.el.style.backgroundImage 均改为 url('${cssUrlEsc(...)}').
- 测试:
  - test/q07stores.mjs 第 9 节新增 T27 源码契约断言 5 条: F-09 committed, F-10 firstFailure(prior) 与 prior 判定, F-11 hashchange HOST 守卫, F-12 cssUrlEsc 定义与三处使用且无未转义 url('${...}').

## 2. 测试与真实输出 [实测]

| 命令 | 结果 |
| --- | --- |
| `node test/q07stores.mjs` | 81 通过 / 0 失败 |
| `node test/q07behavior.mjs` | 154 通过 / 0 失败 |
| `node test/q07syncfail.mjs` | 36 通过 / 0 失败 |
| `node test/syncwiringcheck.mjs` | 26 通过 / 0 失败 |
| `node test/fwlint.mjs` | 1100 文件, 零全角 |
| `node test/runall.mjs --only=doc` | 6/6 通过 (含 commentlint/partlint) |
| `node test/runall.mjs --iso --only=setcheck --iso-port=8793 --timeout=300000` | 669 通过 / 0 失败 (2m36s) |
| `npm test` | quick 10/10 通过 |

## 3. 残余风险

- F-10 的 prior 按同 sec 任一 spec 的 hadData 判定; 同分区多域部分成功时, 任一域曾有数据即按 stale 处理.
- F-12 仅转义 CSS url 字符串内危险字符, 不改变 URL 其余编码; 桌面 <img src> 路径不受影响.
- F-09..F-12 的运行时行为主要由 q07behavior/q07syncfail 既有用例覆盖; 新增断言为源码级契约检查.
- 完整 --iso 全量门禁未跑.

## 4. 证据强度

- [实测]: 上表命令输出.
- [读码]: public/index.html spSyncRun/spLoadSec/spAuthClear, cssUrlEsc 三处调用, hashchange 监听.
- [推断]: 无.
