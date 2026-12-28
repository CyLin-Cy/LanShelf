# T-20261228-05 任务包

任务编号: T-20261228-05

任务名称: 任务归属定向完成提示与统一 toast

基线提交: 9d3b918 (工作区含未提交文档/任务包)

负责人: lead

## 目标

按甲方 2026-12-28 确认及授权由 lead 定案的要求:

1. "已转好"完成提示改为按任务发起客户端定向补播: 归属键 = 浏览器配置文件随机 clientId (localStorage `fb-play-client-id`) + 当前内容登录用户; B 机不收到 A 机任务的完成提示; 服务重启后待补播队列清空 (内存态, 每归属最多 20 条 + 24h TTL).
2. 文件级进行中角标全局只读可见 (按当前用户可见文件夹过滤); 右下角任务状态条 `#bgChip`, 取消权限只归发起客户端; 管理员设置页保留全局任务视图与取消权. B 机自己打开同一视频仍可按需看到等待状态并在完成后播放, 但不能取消 A 机任务.
3. A 机在播放器内由自动播放接管或当前播放器已打开对应文件时, 静默 ack 完成事件, 不叠加完成 toast; A 机停留主页且自己的任务消失时补查完成事件并提示.
4. 全部 `bgToast()` / `#toastBox` 碎片化提示迁移到现有通用 `toast()` / `#toast`; 多条完成事件合并为一条提示, 不再产生多节点重叠; 保留单条完成提示点击打开文件; 移除 `.out` 退场动画与专用样式.
5. 不执行 commit/push.

## 允许修改的文件

- `src/play-owner.js` (新增)
- `src/task-registry.js`, `src/play-service.js`
- `src/routes/play-status.js`, `play.js`, `play-cancel.js`, `play-jobs.js`, `play-done.js`, `list.js`
- `server.js` (notePlayDone 薄转发传递 owner)
- `public/index.html`, `public/app.css`, `public/parts.json`
- `tools/dev/package.mjs` (新增模块白名单)
- `test/taskregistry.mjs`, `test/q06routes.mjs`, `test/transcodecheck.mjs`, `test/selftest.js`, `test/playmodes.mjs`, `test/dpcheck.mjs`
- `docs/current/ARCHITECTURE.md`
- `docs/work/T-20261228-05/**`

## 明确排除

- 不改转封装/转码档位, 缓存策略, 任务队列并发与 FFmpeg 逻辑.
- 不改设置页权限体系, 登录体系或账号配置.
- 不改普通 `toast()` 的视觉样式 (仅增加可选点击动作与 `.act` 光标).
- 不新增磁盘持久化完成事件队列; 不引入 SSE/WebSocket 推送.
- 不修改其他无关测试, 配置或运行中的真实服务.

## 验收标准

- `/api/play/done` 无 cid 返回空; A cid 可取到自己的完成事件, B cid 取不到; ack 后可清除; 无 owner 的任务不产生事件.
- `/api/play/status` 对发起者返回 `owned:true`, 对其它客户端返回 `owned:false`; B 播放器不显示取消按钮; `/api/play/cancel` 非发起者且非管理员返回 403, 管理员有 play 权限可取消, 发起者可取消.
- `/api/play/jobs?cid=` 返回全局只读可见任务 (带 mine 标记) 与自己的计数; 前端 `jobsByRel` 只用于文件角标, `myJobsByRel` 用于 `#bgChip`.
- `bgToast`/`#toastBox`/`.out` 零残留; 多条完成事件只产生一条 `#toast`; 单条点击可打开文件; 自动播放/已打开文件静默 ack.
- 相关回归与静态门禁全部通过; 独立复核 [PASS].
