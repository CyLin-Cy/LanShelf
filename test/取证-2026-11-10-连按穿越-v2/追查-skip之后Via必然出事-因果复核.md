<!-- 文档属性: historical -->
<!-- 历史说明: 本文件只用于追溯历史, 不构成当前架构约束. -->
# 追查报告:"skip 之后 Via 必然出事" 的因果复核

- **日期**:2026-11-10 下午
- **追查对象**:11-10 凌晨 03:47 的断言"skip 之后 Via 必然出事:今晚三次触发,三次都是 重载后几秒内调试套接字僵尸 -> Via 进程/活动消失 -> 模拟器退回桌面"(标 3/3 复现,并配 SVG 写"Via 壳层:重载后几秒内整个崩溃退出,这才是真正的故障")
- **用户提问**:能查出当时"skip 之后 Via 必然出事"为什么导致了 Via 进程/活动消失这个问题?
- **一句话结论**:**没有证据表明 skip 导致了 Via 消失."Via 进程/活动消失 -> 崩溃退出"是从"截图是桌面 + CDP 连不上"倒推出来的过度定性;同一现象有至少四种已实证的无害原因,且三次触发当时根本没有系统级日志.**

> **证据强度约定**(全程遵守):"源码事实"= 读到的代码/注释;"实测事实"= 本轮或历史现场结构化读数/logcat;"像素取证"= 截图,只证那一帧;"会话原文"= jsonl 里的原话;"推断"= 由上述推出的判断,不等于事实.

---

## 1. 先给答案

当时"Via 进程/活动消失"**不是被 skip 弄挂的**.可查证的事实是:

1. 观测到的是 **Via 不在前台(截图=桌面)** 和 **CDP 端口无响应**,不是"进程崩溃";
2. 全批 logcat **零崩溃记录**(FATAL / am_crash / ANR / tombstone / am_proc_died / lmkd 全无命中);
3. 能产生同一画面的无害原因有四种,每一种都有实测或源码支撑(见 §4);
4. 三次触发时段 **没有任何 logcat 覆盖**(见 §6),所以当时根本不具备判定"崩溃"的证据条件;
5. 后续深夜 8 轮零干预实验 + `preventDefault` 修复后,**Via 全程存活**,五端验证全绿 -- 若"Via 遇 skip 必崩"为真,修复不会让它存活.

**边界(重要)**:因为当时无 logcat,本报告**不能**逐次断言那三次各自是哪一种无害原因;只能说"无任何证据支持崩溃,且多个已实证原因可完整解释同一现象".不能反过来把"一定是 remove task"写成新事实 -- 这正是本次要避免的第三次过度定性.

---

## 2. "skip"到底是什么:两个概念在会话里被混用了

| 概念 | 含义 | 证据 |
|---|---|---|
| **skip-reload**(凌晨实验所指) | 守卫第 2 击从 setpage 条目跳过自家 boot 条目,跨文档落到上一代文档残留条目,触发整页重载(`pagehide` + `navType=back_forward`).**这是真实存在的**,有前几轮探针取证 | 会话原文 03:34"4 presses -> skip-reload",03:47 汇报第 1 条 |
| **skippable history entry**(同期讨论) | Chromium 把无用户激活的 pushState 条目标为"可跳过",下一次返回可能跳过它.是**待验证风险**,不是已发生现象 | 会话原文 01:02 / 01:19 / 01:46 reasoning;定案文档待办里写过"若真机出现...即是 skip 行为" |

两者中文都写成"skip / 跳过",但一个指**跨文档重载**,一个指**历史条目标记**.凌晨的崩溃叙事里没有区分,这是叙事含混的起点.

---

## 3. 当时实际观测到的三个现象(及其证据强度)

| 现象 | 原始记录 | 证据强度 |
|---|---|---|
| ① CDP attach 连不上,被称为"套接字僵尸" | 03:38"skip 重载后套接字又僵尸了(与上次同样的模式)";03:46"套接字第三次立刻僵尸 -- skip 重载杀 CDP 套接字已是稳定模式" | **连接失败=实测事实**;"僵尸"这个机制命名=**推测** |
| ② `adb shell` 连续超时(exit 124) | 03:26"pid_exit=124 / exit=124";03:32"adb shell commands are hanging again. The emulator's adbd is wedged";03:42"adb shell is hanging again" | **实测事实** |
| ③ 截图显示模拟器桌面,Via 不可见 | 03:26"Screenshot confirms: emulator is at the HOME LAUNCHER -- Via is NOT open";03:47 SVG"adb exec-out screencap -> 截图显示:模拟器停在桌面,Via 已不在运行" | **像素取证**(只证那一帧,只证不在前台) |

SVG 里自己写了一句关键的强度标注:"**证据强度:第1~3击=实测事实;第4击重载=前两轮实测+本轮模式推断;Via 崩溃=像素取证**".

也就是说:**"Via 崩溃"这个定性,当时的证据基础就只有一张桌面截图**.而桌面截图无法区分"进程崩溃""被 force-stop""退到后台""用户划掉任务""模拟器刚重启还没拉起".

---

## 4. 为什么"桌面"推不出"崩溃":四种已实证的无害原因

### 4.1 `moveTaskToBack` -- 链底返回退桌面,是正常行为

```
11-09 20:33:43.754 I/cr_ChromeTabbedActivity(3660): sendToBackground(): ...
11-09 20:33:43.755 I/ActivityTaskManager(572): moveTaskToBack: Task{... com.android.chrome}
```
前案已定案:Chrome 链底按返回 = `moveTaskToBack` 退桌面,**不是异常**.四击序列打到链底时同样会出现桌面画面.

### 4.2 `remove task` -- 用户清环境/划掉最近任务

全批 logcat 命中 **34 条**(跨文件可能重复),典型:
```
11-09 20:49:51.871 Killing 4540:mark.via/u0a209 (adj 905): remove task
11-09 20:49:52.193 Killing 3660:com.android.chrome/u0a146 (adj 905): remove task
```
`remove task` = 从最近任务划掉,是**主动清理**,不是崩溃.用户原话可佐证这个操作模式:

- **01:14:14**"via是我手动关闭的"(会话原文 L8466)
- **04:51:28**"我先把现场清理干净,帮我开一个 via 窗口记录一下我的问题"(L9656)
- **05:11:09**"我把环境全部清理干净了"(L9699)

### 4.3 `am force-stop` -- 工具自己杀的(本轮现场实锤)

`mobile-debug.mjs` 的 `run <url>` 分支(源码 584-588)**每次都先 force-stop 再重开**,当时的启动日志原文(该文案已于 2026-11-10 16:45 改准):
```
[run] 重启 Via 以保证实例新鲜 (避免调试套接字僵尸态)...
```
本轮现场对照实验(16:22 左右):

```
拉起干净 Via: pid=4988
执行: adb shell am force-stop mark.via
logcat 新增: 11-10 08:22:54.650 Killing 4988:mark.via/u0a209 (adj 0): stop mark.via due to from pid 5161
pid_after=(no pid)
恢复后: pid=5196
```

**历史 logcat 里同格式记录命中 22 条**,例如:
```
21:46:31 Killing 7738:mark.via (adj 0): stop mark.via due to from pid 8583
22:50:18 Killing 12561:mark.via (adj 0): stop mark.via due to from pid 12686
23:29:22 Killing 15739:mark.via (adj 0): stop mark.via due to from pid 16043
```
这些集中在 UTC 21:46 之后(本地 05:46 起),对应深夜 8 轮实验每轮 `run <url>` 的自动重启 -- **它们不是凌晨三次触发时的记录**,这一点要标清,避免二次误归因.但它证明了一件事:**"Via 进程消失"在这套工作流里是工具的常规副作用,根本不需要崩溃假设**.

> 讽刺闭环:当时的启动日志里"避免调试套接字僵尸态"这句文案(`mobile-debug.mjs` 的 via / webview_shell 两个 run 分支),正是那条未验证推测的产物.它一边把推测当事实写进日志,一边每次运行都亲手制造"Via 进程消失". 2026-11-10 16:45 已把该日志与 attach 失败提示改准为如实描述,见全局声明 §5 第 4 条.

### 4.4 模拟器冷启动 / guest adbd 卡死

会话原文显示,在 03:37 四击**之前**环境就已经不稳:

- 03:26 截图已是桌面,Via 不在前台;
- 03:29"The tool is restarting Via... it will force-stop and relaunch";
- 03:31-03:32 `pidof` 连续 exit 124,"adb shell commands are hanging again. The emulator's adbd is wedged";
- 03:34"Emulator back online (emulator-5554 device)"= 模拟器刚冷启动回来;
- 03:39-03:40 当时还提出过"机械盘休眠拖死工具链"假说(E:/G: 在 Disk 1 机械盘),但实测服务端 1.6ms 后自己排除了服务端.

模拟器重启后 guest 内 adbd 卡死,Via 未被重新拉起,就能同时解释"CDP 连不上"和"桌面截图",**无需 Via 崩溃**.

---

## 5. 因果写反了:端口无响应是结果,不是原因

当时的链条写成:

```
skip 重载 -> 调试套接字僵尸 -> Via 进程/活动消失 -> 模拟器退回桌面
```

本轮(上一轮)实测可稳定复现的"端口无响应"形态:

```
am force-stop mark.via 后:
pid=[]  socket_count=0
forward=tcp:9222 -> webview_devtools_remote_<旧pid>   (孤儿 forward 残留)
/json=000  (3 秒超时)
```

即 **进程已死 + 孤立 forward -> 端口无响应**.正确因果是反过来的:

```
Via 进程已不在(四种无害原因之一) -> 端口无响应(被叫作"僵尸") -> attach 失败
```

另外,文档点名的触发条件"Playwright `connectOverCDP` 强连 -> 僵尸态"本轮**未复现**:强连确实报 `Browser context management is not supported`,但之后 pid,套接字,`/json`=200,`--attach` 全部正常.

---

## 6. 决定性缺口:三次触发当时没有系统级日志

**时间基准(本轮实测)**:logcat 的 `-v time` 时间戳是 **UTC**,设备 `date` 是本地 GMT+8,相差 8 小时.例:本轮 16:22 本地 = logcat 08:22 UTC.

| 证据文件 | UTC 覆盖 | 本地覆盖 |
|---|---|---|
| logcat-chrome-back.log | 11-09 20:32:20 ~ 23:34:35 | 11-10 04:32 ~ 07:34 |
| logcat-via-back.log | 20:44:10 ~ 20:45:39 | 04:44 ~ 04:45 |
| logcat-user-run.log | 20:52:17 ~ 21:07:16 | 04:52 ~ 05:07 |
| logcat-clean-run.log | 21:46:43 ~ 21:56:43 | 05:46 ~ 05:56 |
| logcat-slow-test.log | 21:57:15 ~ 22:07:14 | 05:57 ~ 06:07 |

**三次触发在本地 03:37-03:47 = UTC 19:37-19:47,比现存最早的 logcat 起点还早约 45 分钟**.03:34 模拟器刚冷启动,guest logcat 缓冲本身也会被清.

所以:那三次"Via 崩溃退出"**没有任何一条进程死亡记录,没有崩溃堆栈,没有 ANR/tombstone**,全部结论建立在截图与连接失败之上.这是当时最根本的证据缺陷.

---

## 7. 后续定案给出的反证

- 全批 logcat:`FATAL` / `am_crash` / `ANR in` / `tombstone` / `am_proc_died` / `lmkd` **零命中**;
- 深夜 8 轮零干预实验:Via **全程存活**(pid 不变),"Via 必崩"被修订为"条件性,与 len=5 残留配置相关",后来进一步证伪崩溃叙事;
- 决定性机制:CDP `Page.getNavigationHistory` 浏览器侧真值显示会话历史完全正常,补压即时提交;第 2 击是**跨文档遍历(等效 -3)**直达主页文档,设置页文档内零 popstate;
- `preventDefault` 修复后,模拟器快/慢速,真机 PKG110,Chrome,深层目录,Tailscale 远程**五端全绿**,Via 全程存活.

若"skip -> Via 壳层崩溃"成立,这些实验根本跑不完.

---

## 8. 误判链条与代价

```
11-03  "僵尸"一词最早指桌面 headless Chrome 旧实例占 9223 端口(与 WebView 无关)
   ↓
11-08  写进全局声明 §5 第 2 条 + mobile-debug.mjs 341 行注释,源头是推测性命名,未实测
   ↓
11-08  MEMORY.md 照抄既有清单(reasoning 原文"I'll keep 2-7"),精简时丢了 §5 的"attach 模式不重启"限定
   ↓
11-10 03:47  三次"端口连不上 + 桌面截图"被复用这条推测来解释,升级成"Via 崩溃 3/3 复现",配 SVG 与完整汇报
   ↓
       排查被引向"Via 壳层缺陷 / LanShelf 无错 / 垫垫片条目规避",方案 1(登录自愈)被误判"价值下调,暂缓动手"
   ↓
11-10 深夜  8 轮零干预实验推翻,改定案为"Via 系统返回键步进被 popstate 内 pushState 污染",preventDefault 修复闭环
```

**用户当时"不承认"是对的.** 这条结论不该被承认;但它也不是那次事故才写进全局声明的 -- 两天前就在了,那次事故做的是**复用并强化**,把一条未验证坑点升级成主因并配了 3/3 强断言.

---

## 9. 证据强度总表

| 结论 | 强度 | 依据 |
|---|---|---|
| skip-reload(跨文档重载)真实存在 | 实测事实(历史轮) | pagehide + navType back_forward + 新链 |
| 三次触发时 CDP 连不上,adb 超时,截图是桌面 | 实测事实 + 像素取证 | 会话原文 03:26-03:47 |
| 三次触发时**没有 logcat 覆盖** | 实测事实 | UTC 时间基准 + 各文件覆盖区间 |
| 全批 logcat 零崩溃记录 | 实测事实 | grep 六类崩溃关键字 |
| `am force-stop` 产生 `stop ... due to from pid` | **本轮实测事实** | 现场对照实验(pid 4988 -> 无 pid) |
| `moveTaskToBack` / `remove task` 会产生桌面画面 | 实测事实 | logcat 20:33 / 20:49 等 + 前案定案 |
| "端口无响应"= 进程已死 + 孤立 forward | 本轮实测事实 | force-stop 后四指标 |
| Playwright 强连致僵尸 | **未证实**(本轮未复现) | 强连报错但端口全正常 |
| 三次触发各自的具体死因 | **不可判定** | 无当时日志;只能列候选并排除崩溃 |
| "skip 导致 Via 崩溃" | **推翻** | 上述全部 + 修复后五端存活 |

---

## 10. 待落地建议(记录于此,**本轮未改任何全局声明/MEMORY**,等点头)

1. **全局声明 §5 第 4 条**改成"**调试端口无响应,机制未实证**",写清 `remove task` / `moveTaskToBack` 两个真实原因(并补第三种:`am force-stop` 工具自伤),把 Playwright 因果标为未证实;补上"桌面截图 = 不在前台,≠ 进程崩溃".
2. **用户级 MEMORY.md** 那句同步改准,补回精简时丢掉的限定"**`--attach` 不重启,不自愈**;真正自动恢复的是 `run <url>`".
3. **加推翻记录**(§5 或定案文档):"11-10 凌晨曾把 remove task / 退桌面误判为 Via 崩溃并写成 3/3 复现,已由 logcat 尸检 + 现场 force-stop 对照实验推翻",防止同一推测第三次被固化.
4. **新增红线(本轮新得)**:判定"进程崩溃"前必须查 `ActivityManager: Killing <pid>:<pkg> (...): <reason>` 的 **reason 字段**;无 logcat 覆盖时只能写"不在前台",不得写"崩溃".连续交互序列的取证纪律(零干预 / 真系统键 / 只读记录器)已由 `zero-touch.mjs` 固化,本条是它的补充.

---

## 11. 取证文件

- 会话原文:`C:/Users/CyLin/.workbuddy/projects/e-LanShelf/059703b7-9ce8-4856-8ce5-579817a2854a.jsonl`(L8411-L9039 区间;PowerShell 通道可读)
- logcat:`C:/Users/CyLin/AppData/Local/Temp/logcat-*.log`(via-back / user-run / clean-run / slow-test / real-mouse / chrome-back / decisive-probe)
- 前案定案:`E:/LanShelf/test/定案-多选返回键退多选-2026-11-10.md`,`C:/Users/CyLin/Desktop/定案-快速连按返回穿越守卫直达主页-2026-11-10.md`(v3.1)+ 项目内镜像
- 全局声明:`G:/插件/OnePlus_Ace5_Migration/MOBILE_TESTING_PLAN.md`(§5 第 2/4/13 条,AUTO-BRIEF)
- 工具:`G:/插件/OnePlus_Ace5_Migration/debug-tools/mobile-debug.mjs`(341 注释,543 attach 不重启,584-588 run 自动 force-stop),`zero-touch.mjs`
- 用户级记忆:`C:/Users/CyLin/.workbuddy/user-34a29b4d-bc82-49dc-92ca-4e5826e3bb67-personal/MEMORY.md`

**现场状态**:本轮实验结束后 Via 已恢复干净实例(pid 5196,forward 9222 已响应);读 `document.title` 得到"尝试过于频繁"为服务器限流提示页,不影响本报告任何结论.
