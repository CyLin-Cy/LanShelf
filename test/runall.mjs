/* ============================== 一键回归 (runall) ==============================
   跑法:  node test/runall.mjs
           node test/runall.mjs --iso            # 隔离全量: 自起临时实例, 不碰真实 8787 / config / logs
           npm run check:iso                     # 等价于上面一行 (2026-12-17 加)
           node test/runall.mjs --iso --iso-keep # 成功结束也保留本次临时目录
           node test/runall.mjs --tier=quick     # 快速档: 秒级静态套件, 只做体检, 不起服务
           node test/runall.mjs --tier=full      # 全量档: 含 groupOnly 与设备/live 类套件
           node test/runall.mjs --only=doc
           node test/runall.mjs --only=setcheck,mobmenu
           node test/runall.mjs --base=http://127.0.0.1:8787/ --timeout=900000

   为什么要有它: 这些套件都要打同一个在跑的服务, 一支一支手敲 BASE=... node 容易漏,
   而漏掉的那支往往正是会被改坏的那支. 这里按固定顺序串行跑完, 最后打一行 SUMMARY.

   ⚠ 别默认全量. 全量耗时随套件清单, Chrome 启动快慢与环境波动, 不写固定分钟数;
     只删一段注释却跑全量不划算. --only 有多个常用分组 (doc / ui / phone / folders /
     overlay / settings / sec / legacy), 见下面 GROUPS; 攒一批改动再跑一次全量,
     比每改一句跑一次划算.

   为什么是"能丢后台"的形态: 全量一轮要几分钟到十几分钟, 前台终端被占住.
   - 全部输出同时落一份日志到系统临时目录, 前台断了也不丢;
   - 后台跑完 grep 一行 SUMMARY 就知道结论;
   - 每支有硬超时, 卡住就杀掉记失败, 不会像手工跑那样一直挂着.
   退出码 0 = 没有失败 (skipped 不算失败), 1 = 有失败或超时.
   汇总行 SUMMARY n/m 通过 的 n 只统计 passed; 独立 COUNTS 行输出
   selected/passed/failed/skipped 四个计数. 每次运行同时在日志目录写一份
   check-<stamp>.json 机器可读结果.

   ⚠ 串行, 不并行: 这几支都要抢 Chrome 的调试端口, 并行会互相打崩.
   ⚠ 只读: 本脚本不改任何配置, 与直接跑各支等价.

   ---- 2026-12-10: 三道闸, 起因是"全量跑了 22 分钟还不出 SUMMARY" ----
   实测结论(见 test/README.md 的"并行污染"一节): 当时**外部还有另一批测试在跑**,
   与本脚本抢 8795/8797/8798/8799/9335/9336/8896/9352 这几个端口. 各支耗时加总
   10.2 分钟, 而实际 22.1 分钟 -- 差的 11.9 分钟全耗在端口互撞的重试与超时上.
   单独跑(无外部干扰)实测 10m10s, 与加总完全吻合.

   所以本脚本自己没错, 错在"没有任何东西在启动时告诉你端口已经被人占了". 补三道闸:
     1) 起跑前扫一遍要用的端口, 被占就**立刻报错退出** (不再静默地和别人抢);
     2) 子进程显式 stdio: 'pipe' + 给 log 流加背压兜底 (原来靠默认值, 意图不明确);
     3) close 之外补 exit 兜底: close 可能因孙进程持有管道而迟到, exit 一到就放行,
        避免"子进程已退出但本脚本仍在等"的那类假挂起.
   ============================================================================== */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifySuite } from './lib/runall-score.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const hit = argv.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.slice(k.length + 3) : d;
};

const ISO = argv.includes('--iso');
const ISO_KEEP = argv.includes('--iso-keep');
const ISO_PORT = Number(opt('iso-port', '8790'));
const ISO_BASE = 'http://127.0.0.1:' + ISO_PORT + '/';
/* e2e 需要一个有共享根的实例 (主页卡片断言); 单独起第二个临时实例, 与主隔离实例分开数据目录 (锁不能共用). */
const ISO_E2E_PORT = ISO_PORT + 1;
const ISO_E2E_BASE = 'http://127.0.0.1:' + ISO_E2E_PORT + '/';
const BASE = opt('base', process.env.BASE || (ISO ? ISO_BASE : 'http://127.0.0.1:8787/'));
const TIMEOUT = Number(opt('timeout', '900000'));
const ONLY = String(opt('only', '')).split(',').map((s) => s.trim()).filter(Boolean);
const TIER = String(opt('tier', '')).toLowerCase();

/* Q-09 step 3: 三档位.
 default  -- 未指定 --tier 时的行为: 表里所有未标 groupOnly/device/shape 的套件 (等同隔离全量口径).
 quick    -- 秒级静态体检, 不起服务, 不碰浏览器; 适合改文档/注释后快速过一遍.
 full     -- 全部登记套件, 含 groupOnly 与设备类; 需要真实环境或长耗时.
 device   -- 仅设备扩展套件 (p1check 等); 无设备/凭据时按各套件规则跳过.
 live     -- 仅依赖现成实例的 base 套件 (默认指向 8787, 可用 --base 覆盖); 需显式运行.
 shape    -- 源码形状钉子/切片求值套件 (658 函数/CRLF/字面量等); 默认档不包含, 结构重构后显式运行.
   显式 --only / 分组仍优先于档位, 方便临时挑一支复跑. */
const QUICK_TIERS = [
  'commentlint', 'fwlint', 'versionlint', 'themelint', 'partlint', 'changeloglint',
  'bomlint', 'runallscore', 'q09modules', 'packageguard',
];

/* 常用组合: 按"这次动了什么"选, 不必记住十几个 id.
   doc      -- 只动注释 / 文档 / 界面文案的说明部分, 行为零变化, 跑一次体检就够 (秒级)
   ui       -- 动了 public/app.css 或任何排版: 凡是**读那个文件**的套件都在这一组
               (全组里最重的一档, 含 setcheck 的 CSS 字面钉子)
   phone    -- 动了手机那一档 (媒体查询 / 触屏闸 / 手势)
   folders  -- 只动共享文件夹的分区 (列表 / 网格 / 目录层 / 角标), 不碰添加浮层
   overlay  -- 只动添加浮层与目录独立名单
   settings -- 上面两者都动了, 或者拿不准
   sec      -- 动了鉴权 / 会话 / 权限矩阵 / 管理通道密码学 (2026-12-10 新增) */
const GROUPS = {
  doc: ['commentlint', 'fwlint', 'versionlint', 'themelint', 'partlint', 'changeloglint'],
  /* ui 分组的分组依据是"**读了哪个文件**", 不是"动了哪块界面" (2026-12-13 改).
     原来按界面区块划, 于是改 app.css 跑 ui 会漏掉真正读 CSS 的套件 --
     2026-12-13 查出的两条红都是这个形状:
       b7df7fc 改 app.css 的网格规则 -> 按表跑 --only=ui 7/7 绿, 而 setcheck 在
               folders/settings 组, 它那 42 处 CSS_SRC 钉子一次都没跑 -> 红了一个月
       e81a1b4 改 index.html 的轮询节拍 -> 跑 --only=ui 15/15 绿, 而 logpoll 在
               settings 组 -> 同样红着没人知道
     两次都不是执行者疏忽: test/README.md 那张表写着"改排版 -> check:ui", 他们照做了.
     错在分组维度 -- 界面区块与文件读取是两个正交的划分.
     所以把"读 app.css / 读 index.html 的字面钉子"这几支一并纳入 ui.

     ⚠ setcheck 是这一组最贵的一支 (耗时与断言条数随环境与版本变化, 不写固定数字), 纳入后 ui
       是耗时最长的一档. 这是有意的: 它那批读 CSS_SRC 的断言正是"改了 CSS 却没人验"的那批.
     ⚠ admui / tierlint / dpcheck 也读 app.css, 但它们测的是权限矩阵与档位一致性,
       不是"某条样式规则还在不在", 所以不并进来; 它们仍在默认全量里. 判据是"这条套件里有没有 CSS 字面钉子":
         setcheck 的 CSS_SRC 断言 -> 纳入
         admui 的三条置灰规则 -> 归 settings 的权限语境
         tierlint 拼 HTML+CSS 做档位对拍 -> 归 legacy
         dpcheck 拼 HTML+CSS 查"定义恰好一套" -> 归 legacy */
  ui: ['mobilecheck', 'widecheck', 'landscapecheck', 'p1check', 'tmodel', 'spgrid', 'ovgrid', 'cardmenustyle', 'imgplaceholder', 'homecardprefs', 'configwarn', 'configwarnplus', 'warnbtnstyle', 'warnnav', 'sbprobe2', 'sbdeskfull', 'sbrepaint', 'cssvar', 'themedark', 'e2e', 'sbrealtime', 'bomlint', 'setcheck', 'cuecheck', 'logpoll', 'gzipcheck', 'docacheck', 'commentlint', 'fwlint', 'playerstage', 'playmodes', 'subtitlepos', 'bgpanel'],
  phone: ['mobilecheck', 'mobmenu', 'landscapecheck', 'homecardprefs', 'commentlint'],
  folders: ['setcheck', 'commentlint'],
  overlay: ['setovroot', 'commentlint'],
  settings: ['setcheck', 'setovroot', 'dlgback', 'guardback', 'landscapecheck', 'logpoll', 'logboundcheck', 'logselectcheck', 'homecardprefs', 'configwarn', 'configwarnplus', 'warnbtnstyle', 'warnnav', 'commentlint'],
  /* sec 只放"没进默认全量"的那两支. admcheck / admui / synclive 已经在默认表里,
     不必重复列 -- 列了也只是再跑一遍, 白花时间. */
  sec: ['admsec', 'admcrypto'],
  /* 三支修复后转正的旧套件 (2026-12-10) */
  legacy: ['dpcheck', 'sethash', 'setwrite'],
};

const SUITES = [
  { id: 'setcheck', file: 'setcheck.mjs', base: true, shape: true, note: '设置页十一分区, 列表与网格几何' },
  /* 视频缓存上限的三处验证 (2026-12-13 纳入). 背景: Q1 落码之后, envLocked 的置灰 /
     #3 说明的三个分支 / capCeil 与 capFixed 的独立性 三条路径都只靠读码判断"应该没问题",
     从来没跑过. 实跑之后**两处是坏的**: 环境变量接管时三档与数值框都没锁, 而且锁定态
     点一下还会把 thumbs.json 的 capMode 改掉; #3 说明行用的是硬编码兜底的可用空间,
     连真机走的那一支都跟框里的数对不上(还把字节当 GB 念了出来).
     ⚠ 它起**两个**实例(一个带 PLAY_CACHE_MAX, 一个不带): 环境变量只在启动时读,
       同一进程没法中途切换, 所以这一档必须另起一个.
     ⚠ 临时目录里的 .thumbcache 必须**先建出来**: cacheFreeBytes 对不存在的路径
       statfsSync 会抛 -> 返回 null -> effectiveCapLimit 走"退回最大值"那一支,
       比例分支根本测不到, 而说明行还在按自己的算法报数. 第一版就是这么跑的,
       报出来的"比例 3 服务端算出 20 GB"是假红. 见文件里那段注释. */
  { id: 'capcheck', file: 'capcheck.mjs', base: false, note: '视频缓存上限: 默认与归一化 / 数值与单位 / 五分支公式 / statfs 缺失 / 环境变量锁定(四实例)' },
  /* T-20261218-01: 17 个高级设置数值框的统一校验 / 恢复 / toast 浏览器回归(自起临时实例). */
  { id: 'numcheck', file: 'numcheck.mjs', base: false, note: '数值框校验与toast统一: 五分区17框非法不提交/恢复/模板/边界保存(自起实例 + Chrome)' },
  /* T-20261222-02: 字幕样式默认值与字色调色板浏览器回归(自起临时实例 + 真实 headless Chrome).
     覆盖新默认与灯箱生效, 旧标识符迁移与旧默认不强制迁移, 10 个预设与浮层同步, 五档边缘,
     自定义调色浮层/色域板/色相/HEX, 最近使用, 恢复默认, 窄视口布局与无新增网络请求. */
  { id: 'cuecheck', file: 'cuecheck.mjs', base: false, note: '字幕样式: 默认值/旧存档迁移/10 预设/五档边缘/调色浮层/最近使用/恢复默认/窄视口布局' },
  /* MP4 音轨声道数 (2026-12-13 纳入). 背景: mp4Tracks 读 stsd.abs + 16 当 channelcount,
     那是 sample entry 负载 + 0 即 6 字节 reserved, 恒为 0. 后果不是少一个数字 --
     channels=0 -> convertPlayable 的 srcCh=0 -> 走 -ac 2 分支, 5.1/7.1 源被静默下混,
     而紧邻注释明写不许这样. 修法要分两条路: AAC 读 esds 的 AudioSpecificConfig,
     其余编码(TrueHD/AC-3/DTS)读 AudioSampleEntry.channelcount -- 实测 AAC 的
     channelcount 常被写成 2(7 部单声道 AAC 全是 2), 单一来源都会错.
     ⚠ 夹具现场用 ffmpeg 生成(AAC 1/2/6 声道 + AC-3 6 声道), 没有 ffmpeg 时自 skip.
     ⚠ 5.1 用 6 条不同频率 amerge, 不用 pan 滤镜(部分构建解析不了增益写法). */
  { id: 'channels', file: 'channels.mjs', base: false, note: 'MP4 声道数: esds 与 channelcount 两条路径与 ffprobe 对拍(自起实例, 生成夹具)' },
  /* 转封装缓存清理的"算/删"拆分 (2026-12-13 纳入). 作用 B(准入拒绝)要在提交任务
     之前回答"装得下吗", 那时绝不能删东西 -- 先删了才发现还是不够, 用户既没看成片
     又丢了缓存. 拆分本身不改任何数字, 但重写一遍容易把边界条件改掉, 所以本套件把
     **旧实现原样抄一份当参考**, 在同一批构造的桶上逐个比输出(9 个用例 × 删掉个数 +
     剩余集合). 另钉三条拆分后才有的性质: planTrim 调完文件一个不少 / over 与
     need>freeable 等价 / applyTrim 够了就停不多删.
     ⚠ 不 import server.js(一执行就起服务), 用正则切出三个函数体在沙箱里 eval.
       切不到就报错, 不让测试静默变成空跑.
     ⚠ 变异验过两条: 去掉"够了就停"红 6 条, 去掉 5 分钟保护红 2 条. */
  { id: 'trimplan', file: 'trimplan.mjs', base: false, note: '缓存清理拆分: 新旧实现逐桶对拍 / planTrim 只算不删 / applyTrim 够了就停' },
  /* 作用 B 准入拒绝 (2026-12-13 纳入). 三层: 层 1 单元(admitPlay 的四种结论) /
     层 2 集成(装不下时提交被拒, 且**盘上文件一个不少**) / 层 3 真机(已实测).
     层 2 那条为什么是核心: 拒绝路径最容易出的 bug 是"先删了才判断装不下" --
     删完发现还是不够, 任务没起,缓存没了. planTrim/applyTrim 拆开就是为了让这个
     bug 结构上不可能发生, 本套件把它钉住.
     ⚠ 夹具路径必须是 <cache>/.thumbcache/play/<两位分片>/<40位键>.mp4:
       cacheDir() 返回 .thumbcache 那一层. 第一版放在 <cache>/play, 差一层 ->
       planTrim 收到 0 个候选 -> 断言看着绿但测不到那个 bug.
     ⚠ 变异验过: 在 admitPlay 里插"先删后判", 3 条断言红(表现 4 -> 0). */
  { id: 'admit', file: 'admit.mjs', base: false, note: '作用 B 准入拒绝: 四种结论 / 拒绝时盘上文件一个不少(自起实例)' },
  /* 拒绝卡的前端部分 (2026-12-14 纳入). 作用 B 的服务端 2026-12-13 就落了(7e7c316),
     前端一直没读 refused -- 服务端说"装不下", 界面却掉进失败卡, 还带一颗"再试一次",
     而按算术重试必然同样结果, 用户白点. 本套件补的就是这一段.
     三层: 服务端回包字段 / 前端四种组合的渲染 / 拒绝不写 playJobs 也不动盘.
     ⚠ 夹具必须先把 #viewer 弄成可见: 它默认 display:none, 灯箱没打开时里面
       **所有**元素 rect 都是 0x0. 第一版没管这个, 量出来按钮宽 0, 报"撑满 0%",
       看着像 CSS 坏了 -- 是夹具没把容器摆出来, 不是产品缺陷.
     ⚠ 断言不写死两位小数: 3059793920 字节 = 2.8496... GB, 一位小数舍入是 2.8,
       而样板图上写 2.85. 期望值按同一个换算函数算, 顺带把舍入规则钉住.
     ⚠ 变异验过三条: 去掉 rows 清空(行数累积到 6/9/12, 5 条红) /
       副标题写死转封装(2 条红) / 去掉 flex-grow(按钮 24.2%, 4 条红). */
  { id: 'refusecard', file: 'refusecard.mjs', base: false, note: '拒绝卡: 回包字段 / 四种组合渲染 / 拒绝不写任务表(自起实例 + Chrome)' },
  { id: 'setovroot', file: 'setovroot.mjs', base: true, note: '添加浮层, 目录独立名单' },
  { id: 'dlgback', file: 'dlgback.mjs', base: true, note: '提示弹窗的返回键消费(真 Chrome 历史 traverse)' },
  { id: 'guardback', file: 'guardback.mjs', base: true, note: '三处双击返回守卫(真 Chrome 历史 traverse)' },
  { id: 'mobilecheck', file: 'mobilecheck.mjs', base: true, note: '手机状态卡排版' },
  { id: 'mobmenu', file: 'mobmenu.mjs', base: true, note: '手机手势与菜单' },
  { id: 'widecheck', file: 'widecheck.mjs', base: true, note: '宽屏布局' },
  { id: 'landscapecheck', file: 'landscapecheck.mjs', base: false, note: '横屏中间档(胶囊/侧栏/930 边界, 自起实例)' },
  { id: 'logpoll', file: 'logpoll.mjs', base: false, note: '运行日志/审计轮询自激与只读态(自起实例)' },
  { id: 'logboundcheck', file: 'logboundcheck.mjs', base: false, note: '900000 裁剪/rotated 回退/5MB 档(自起实例)' },
  { id: 'logselectcheck', file: 'logselectcheck.mjs', base: false, note: '方案 B 流式文本区: 增量追加/选区保护/裁剪/轮转/审计局部更新(自起实例 + Chrome)' },
  /* 远程管理员 UI: 唯一覆盖"远程视角 + 服务端 403 矩阵镜像"的用例, 属安全相关,
     2026-11-12 起纳入(此前在表外, 6 条假红潜伏了没人知道). 自起实例, 无真局域网时自 skip. */
  { id: 'admui', file: 'admui.mjs', base: false, note: '远程管理员 UI / 403 矩阵镜像(自起实例, 无 LAN 时跳过)' },
  /* 远程管理员协议与授权: 2026-11-13 纳入. 起因是 Host 白名单从 lanUrls() 拆出来
     (展示层与认证层不再共用数据源), 而那条约束只有这一支能验 -- admui 在"只有 VPN
     地址"的机器上会自 skip, 正好漏掉最需要它的场景. 自起实例 + 临时数据目录. */
  { id: 'admcheck', file: 'admcheck.mjs', base: false, note: '远程管理员协议/授权 + Host 白名单(自起实例)' },
  /* 跨管理员失效信号: 2026-11-19 纳入. 自起实例 + 两个 CDP 页, 验 payload 只含 key,
     A 写操作后 B 即时重画, 以及只读管理员按自己权限取数. */
  { id: 'synclive', file: 'synclive.mjs', base: false, note: '跨管理员失效信号推送 / 双浏览器即时刷新(自起实例)' },
  /* 设备 Chrome 链路: 需要 LS_PASS 与 CDP 9223, 缺任一项脚本自己 skip 并 exit 0, 不会把全量弄红. */
  { id: 'p1check', file: 'p1check.mjs', base: true, device: true, note: '设备 Chrome 完整登录(无密码/CDP 时跳过)' },
  { id: 'selftest', file: 'selftest.js', base: false, note: '缩略图版式 (自起服务)' },
  /* ---- 零依赖四支 (2026-12-10 纳入) ----
     这四支原来都在表外. 加进来的依据不是"文件头说它零依赖", 而是逐支实跑过:
     admcrypto 38/0 (0.6s) / cachecheck 79/0 (1.5s) / playcancel 19/0 (5.6s) / perfcheck 通过 (1.1s).
     合起来给全量加约 9 秒, 相对 10 分钟可忽略.
     ⚠ playcancel 需要 ffmpeg (现造 3 个短片), 本机有; 没有 ffmpeg 的机器上它会红,
       那不是"测试坏了", 是环境缺件 -- 到时看它自己的报错信息.
     ⚠ 这四支放在 selftest 之后, 让"起真浏览器的那批"先跑完好收工, 纯静态的放最后. */
  { id: 'admcrypto', file: 'admcrypto.mjs', base: false, note: '纯 JS 密码学对拍 SHA-256/HMAC/PBKDF2' },
  { id: 'cachecheck', file: 'cachecheck.mjs', base: false, note: '静态文件 304 协商 + 缓存数字口径' },
  { id: 'playcancel', file: 'playcancel.mjs', base: false, note: '取消转封装只做减法(需 ffmpeg)' },
  { id: 'mp4async', file: 'mp4async.mjs', base: false, note: '列表无 native + /api/play/plan 按需判定(需 ffmpeg)' },
  { id: 'listdims', file: 'listdims.mjs', base: false, note: '图片尺寸不内联预算(列表无 width/height; /api/dims 懒补; 递归 scan)' },
  { id: 'thumbcancel', file: 'thumbcancel.mjs', base: false, note: '返回上级不被缩略图请求阻塞(代理延迟 /api/thumb + 浏览器返回计时)' },
  { id: 'playercontrols', file: 'playercontrols.mjs', base: false, note: '自建播放控制层: 纯函数/平台门控/控制条/横滑手势/字幕上移/全屏(自起实例 + Chrome)' },
  { id: 'playerstage', file: 'playerstage.mjs', base: false, note: '全屏舞台收尾: 原生/伪全屏同几何/整层控件显隐/悬停焦点菜单保持/缓冲/字幕避让(自起实例 + Chrome)' },
  { id: 'playmodes', file: 'playmodes.mjs', base: false, note: '播放模式与顶栏按钮: 五模式真实自然结束/随机袋/队列边界/偏好/静默自动下一部/面板键盘/顶栏视觉/移动端布局(自起实例 + Chrome)' },
  { id: 'subtitlepos', file: 'subtitlepos.mjs', base: false, note: '字幕位置/大小/自绘字幕层 (T-20261227-01): 三行菜单/百分比步进/内容区几何/底栏显隐不动/白名单富文本与 XSS/原生回退隐藏位置行/不迁移旧值(自起实例 + Chrome)' },
  { id: 'playdecode', file: 'playdecode.mjs', base: false, note: 'HEVC 能力预检与静默无画面兜底: 纯函数/强制转码选择/运行时一次性回退/H.264 对照(自起实例 + Chrome)' },
  { id: 'bgpanel', file: 'bgpanel.mjs', base: false, note: 'T-20261228-06/07/08: 底部常驻完成通知栏(多条折叠/逐条 ack/刷新保留) + #bgChip 圆形收起/任务面板/联动定位(自起实例 + Chrome)' },
  { id: 'rootrealpath', file: 'rootrealpath.mjs', base: false, note: 'P2 native realpath 根映射回归 (映射盘/UNC/junction/subst)' },
  { id: 'pathperm', file: 'pathperm.mjs', base: false, note: 'T-20261229-04 安全边界: 点段绕过/根内 junction 真实目标权限/429 无挑战头与 API JSON' },
  { id: 'perfcheck', file: 'perfcheck.mjs', base: false, note: '静态文件 200 vs 304 两条路径耗时' },
  /* MKV/WebM 两段式读取纯解析函数 (2026-12-15 纳入). 钉住: SeekHead 正常/缺失/在窗口外, 未知长度 Segment, 错误 SeekID 或偏移越界时 mkvSeekTarget 返回 null, SeekPosition 相对 Segment 负载起点, 目标元素跨出 64KB 窗口时声明长度完整. 从 server.js 抠 ebmlId..mkvReadTracks 求值, 不启动服务. 实测 35/0 (秒级). */
  { id: 'mkvseek', file: 'mkvseek.mjs', base: false, note: 'MKV SeekHead 纯解析: 定位/缺失/越界/未知长度/跨窗口' },
  /* MKV/WebM mkvTracks 快路径与旧路径对拍 (2026-12-15 纳入). 钉住: 快路径只读 64KB 且输出逐字段一致 / Tracks 超过 64KB 时二次读完整元素 / 超过 1MB 或没有 SeekHead / SeekHead 在窗口外 / 错误 SeekID 时退回旧 8MB 路径 / 未知长度 Segment / 只有音频与字幕 / 随机字节与截断文件不抛异常 / 声明长度撒谎时不越界读. 夹具在进程内拼 EBML 写临时文件, 读字节数与次数由注入的 readChunkSync 统计. 实测 26/0 (秒级). */
  { id: 'mkvread', file: 'mkvread.mjs', base: false, note: 'MKV mkvTracks: 快路径读取量/输出一致/各 fallback/损坏文件' },
  /* MKV/WebM 时长读取 (2026-12-15 纳入, 第 4 步). 钉住: probeMkv 快路径只读 min(大小, 64KB) / Info 超过 64KB 二次补读 / 超过 1MB 或没有 SeekHead 时退回旧路径 / mkvHeaderDuration 在已知 Segment 长度大于窗口时仍读出窗口内的 Info / 未知长度 Segment 仍按窗口解析 / Info 截断或在窗口外返回 0 / 7 天上限与 TimestampScale 换算. 实测 31/0 (秒级). */
  { id: 'mkvtime', file: 'mkvtime.mjs', base: false, note: 'MKV 时长: probeMkv 快路径/补读/退回, mkvHeaderDuration 窗口语义' },
  /* MKV/WebM 两段式读取异常面 (2026-12-15 纳入, 第 5 步). 钉住: 小夹具逐字节截断 (0..文件末尾) 与头部前 160 字节逐字节取反, mkvTracks 与 probeMkv 不抛异常且返回形状合法 / 超大 Tracks 与超大 Info (>1MB) 退回旧路径, 输出仍正确 / 零字节文件与只有 EBML 头的文件返回空结果. 实测 12/0 (约 1 秒). */
  { id: 'mkvfuzz', file: 'mkvfuzz.mjs', base: false, note: 'MKV 异常面: 逐字节截断/头部破坏/超大元素/零字节文件' },
  /* 静态资源 gzip (2026-12-14 纳入). 钉住: 三份大资源在 Accept-Encoding: gzip 下确实被压,
     两种表示共用一个 ETag + Vary, 304 在两种表示下都成立, 小文件不压, Range 响应不压.
     自起实例 + 临时数据目录, 不碰 8787. 实测 34/0 (约 1.7s, 含 q=0 与 Range 两条). */
  { id: 'gzipcheck', file: 'gzipcheck.mjs', base: false, note: '静态资源 gzip: 两种表示/ETag/Vary/Range/小文件' },
  /* 派生文档正文缓存 (2026-12-15 纳入, 架构评测 3.1+3.2 的 A-1b). 钉住: 命中后 / 与 /settings 正文正确
     (gzip 解压后与不压逐字节一致, 同 ETag + Vary, 304) / 三档主题各自成条 ETag 不同属性正确 /
     命中路径服务端函数内中位 < 0.2ms (临时副本埋点) / caches.derivedDoc 有界 <= 12 且是真数字 /
     改 index.html mtime 两文档 ETag 都变, 改 app.css mtime 只有 /settings 变 / 连造新 ETag 淘汰后仍正确.
     自起实例 (端口 8806, DCPORT 可覆盖) + 复制 public 到临时目录, 不碰 8787 与仓库文件. 实测 36/0 (约 9s). */
  { id: 'docacheck', file: 'docacheck.mjs', base: false, note: '派生文档正文缓存: 命中内容/主题变体/耗时 < 0.2ms/失效/有界(自起实例)' },
  /* /api/stats 与请求计数 (2026-12-15 纳入). 钉住: 字段形状 / 401 授权面 / reqTotal 与按路径归并的 requestsPerMin / 随机路径并进 (其他) / listCache 与 staticCache 是真 Map.size / syncClients 随 SSE 生死 / POST 405. 自起实例 + 临时数据目录, 不碰 8787. 实测 30/0 (约 2s). */
  { id: 'statscheck', file: 'statscheck.mjs', base: false, note: '/api/stats 与请求计数: 字段/授权/归并/有界/caches/SSE' },
  /* 异常计数与主动退出 (2026-12-15 纳入, 第 2 步). 钉住: 少量异常不退 / 窗口内累计到阈值以退出码 3 退 / unhandledRejection 也计数 / 成功请求衰减 / 窗口过期 / diag 与 out 日志留痕. 用 --require 预加载注入, 产品代码不改; 自起 4 个实例, 临时目录. 实测 24/0 (约 12s). */
  { id: 'exccheck', file: 'exccheck.mjs', base: false, note: '异常计数与主动退出: 阈值/退出码/衰减/窗口/日志' },
  /* 托盘探活 (2026-12-15 纳入, 第 3 步). 钉住: 默认 30s/3s/3 与环境变量覆盖 / 状态机 (ok 清零, 端口通+本托盘+HTTP 失败才计数, 3 次失败走重启, 端口不通与非本托盘不计数, 重启失败保留计数) / 真托盘里把 event loop 挂死 -> 端口仍通但 HTTP 不通 -> 连续 3 次失败 -> 真重启出新 PID 且 /api/stats 200. 复制 tray.ps1+server.js 到临时目录, 不碰 8787. 实测 36/0 (约 30s, 含真机重启). */
  { id: 'trayhealthcheck', file: 'trayhealthcheck.mjs', base: false, groupOnly: true, note: '托盘健康探活: 默认值/状态机/挂死->3次失败->真重启' },
  /* 优雅关闭 (2026-12-15 纳入, 第 4 步). 钉住: /api/shutdown 授权黑盒 (无令牌/错令牌/本机同源页面/短令牌全 403 同字节, cookie 不行, GET 405) / 正确令牌 200 后 <2.5s 进程退出码 0, 端口释放, out.log 有开始与 drained 结束行, diag.log 有 shutdown begin / draining: 同一条活跃连接上管线化的第二个请求 503 Connection: close code=draining (新 TCP 连接被拒) / 半截请求头连接由硬上限 closeAllConnections 断开, out.log 记 timeout / 异常过多走 beginShutdown 仍退出码 3 且 drained / SSE 连接被服务端断开. 自起 4 个临时实例, 不碰 8787. 实测 46/0 (约 6s). */
  { id: 'shutdowncheck', file: 'shutdowncheck.mjs', base: false, note: '优雅关闭: 授权/drain 503/硬上限/退出码/SSE 断开' },
  /* 优雅关闭收尾 (2026-12-15 纳入, 第 5 步). 钉住: SSE 最后一帧 {reason:'shutdown'} 且之后无其它帧 / 非关闭断开不带该帧 / 真 headless Chrome 里收到帧后 SyncBus.stopped=true, connState=shutdown, retryTimer=0, toast 显示 服务已停止, 4.2s 内不再发起 /api/sync/events / 不落 localStorage/sessionStorage / 关闭时精确删 .tmp: 本进程 pid 的缩略图与 play .tmp 删除, 别的 pid 的,正式缓存,.meta,用户 other.tmp,subs 里未登记的半成品都不动; out.log/diag.log 有计数. 自起临时实例 (自动空闲端口) + headless Chrome (自动空闲 CDP 端口), 不碰 8787. 实测 33/0 (约 15s). */
  { id: 'gracetailcheck', file: 'gracetailcheck.mjs', base: false, note: '优雅关闭收尾: SSE 最后一帧/前端 服务已停止/精确删 .tmp' },
  /* 卡片尺寸模型 T (2026-12-11 纳入; 2026-12-23 小号补双目标缓增曲线). 背景: 用户报"拉窗口时卡片一直跳", 根因是
     .grid 用 minmax(--card-min,1fr), 列数阶跃时 1fr 把余量摊给列 -> 卡片暴涨.
     改成"列宽 = clamp 曲线本身 + 余量居中留白"后, 卡宽与列数解耦.
     这支钉的是改造后的不变量: 桌面三档沿 1278/2560 双目标缓增曲线 / 各档两个目标点
     列数与宽余量命中 / 中间段连续 / 全程无 >10px 跳变 / 无横向溢出 / 卡片 1:1 /
     余量居中 / 手机段仍 1fr 铺满.
     共享文件夹分区网格的三档曲线由 spgrid 单独覆盖 (2026-12-23 T-20261223-08 起).
     自起实例 + 临时数据目录, 不碰真实 folders.json.
     ⚠ 判据与 vresize.mjs 互补: vresize 管"拖动跟不跟手/节点复不复用",
       这支管"尺寸模型对不对", 两者都要跑. */
  { id: 'tmodel', file: 'tmodel.mjs', base: false, note: '主页卡片尺寸模型 T: 三档1278/2560双目标缓增/零阶跃/居中留白/手机段铺满(自起实例)' },
  /* 共享文件夹分区网格三档曲线 (2026-12-23 T-20261223-08). 钉住:
     #spFolders[data-sz=s|m|l] 的 --sp-c 视口函数 / 1278 与 2560 各自列数/卡宽/余量约0 /
     1125(m)与1109(l)过渡起点到1278接点零台阶 / 缓增到2560封顶 / 1000~3840无横向溢出且1:1 /
     <=800 保持旧固定值 / <=560 三档都两列铺满.
     自起实例 + 24 个临时共享根 + headless Chrome. #spAddOvl/#spPick 由 ovgrid 覆盖. */
  { id: 'spgrid', file: 'spgrid.mjs', base: false, note: '共享文件夹网格三档: 1278/2560双目标缓增/过渡/封顶/窄档与手机回退(自起实例)' },
  /* 添加浮层与选择器网格三档曲线 (2026-12-23 T-20261223-09). 钉住:
     #spAddOvl/#spPick 的 --sp-c 视口函数 / 1278 与 2560 各自列数/卡宽/余量约0 /
     1100~1300 过渡无台阶 / 封顶后卡宽不再增大 / 801~3840无横向溢出且1:1 /
     真实 11px 滚动条与 3 条目录无滚动条两种条件 / <=1100 与 721~561 旧固定值 /
     <=560 添加浮层两列1fr, 选择器92px固定列宽. 自起实例 + 36 个临时目录 + headless Chrome. */
  { id: 'ovgrid', file: 'ovgrid.mjs', base: false, note: '浮层网格三档: 添加/选择两宿主1278与2560双目标缓增/滚动条/窄档与手机回退(自起实例)' },
  /* 手机卡片菜单按钮样式 (2026-12-23 T-20261223-07): 仅 <=720px 网格三档改为缩略图右上角
     玻璃深胶囊 ⋮ (22x20, r6, 深蓝56% + blur8px + 浅色三点), .meta static, 标题/日期右侧让位
     归零; 30x30 热区不变; 桌面与列表保持原样. 自起实例 + 临时数据 + headless Chrome. */
  { id: 'cardmenustyle', file: 'cardmenustyle.mjs', base: false, note: '手机网格三档缩略图右上玻璃深胶囊 ⋮: 样式/位置/30px热区/标题日期整行 + 桌面与列表不变(自起实例)' },
  /* 图片占位彩色内联 SVG (2026-12-24 T-20261224-01): 钉住唯一 SVG 常量与统一出口,
     列表/网格原图与缩略图 onerror, 手机 thumbBox 无背景图, 封面失败链最终回退, 正常图片与
     非图片图标不变, 1278/2560/390 三档布局与浅色/深色截图. 自起实例 + 临时数据 + Chrome. */
  { id: 'imgplaceholder', file: 'imgplaceholder.mjs', base: false, note: '图片占位彩色内联 SVG: 统一出口/五处回退路径/正常图片与非图片不变/三档布局与浅深截图(自起实例)' },
  /* 主页卡片显示偏好 (T-20261224-02): 本地 15 状态 + 设置分区/预览/批量/恢复默认 +
     主页网格五类显隐与进度让位/菜单锚点/文字回收/范围排除/窄屏/多标签同步. 自起实例 + Chrome. */
  { id: 'homecardprefs', file: 'homecardprefs.mjs', base: false, note: '主页卡片偏好: 15 状态/分区预览/批量/恢复默认/主页显隐与菜单锚点/窄屏/多标签同步(自起实例)' },
  /* 配置告警迁入设置页分区 (T-20261231-02): 自起临时实例 (损坏的 folders.json / users.json) + Chrome.
     覆盖无旧黄条与 warnings / folders 与 users 告警条与关闭及复发语义 / 保存修复后消失 /
     远程内容响应字段收敛与远程管理员视角无告警色 / 程序信息两行 / 主页损坏与健康空态对照. */
  { id: 'configwarn', file: 'configwarn.mjs', base: false, note: '配置告警分区: folders/users 告警条与关闭修复/远程视角/程序信息/主页空态(自起实例 + Chrome)' },
  /* 配置告警补测 (T-20270101-01): T-20261231-02 验收附注 N1 / N2 / N4 的真实环境覆盖.
     N1 经 LAN IP 真实远程管理员会话; N2 程序副本 NTFS 拒绝写; N4 history.back() 命中 bfcache. */
  { id: 'configwarnplus', file: 'configwarnplus.mjs', base: false, note: '配置告警补测: N1 真实远程管理员会话 / N2 真实只读程序目录实例 / N4 真实 bfcache 后退(自起实例 + Chrome)' },
  /* 告警条按钮定案样式 (T-20270101-02): 浅/深主题 x 桌面 1280 / 361px 视口下 .wbtn 与
     .wbtn.ghost 计算样式; 真实指针 hover 与真实 Tab :focus-visible; 尺寸 70x32 / 78x36,
     告警条高度 50px; 两颗按钮无 title 属性. 自起实例 + 临时数据 + headless Chrome. */
  { id: 'warnbtnstyle', file: 'warnbtnstyle.mjs', base: false, note: '告警条按钮样式: 浅/深 x 桌面/361 计算色与几何/hover/focus-visible/无 title(自起实例 + Chrome)' },
  /* 左侧设置分区导航告警符号 (T-20270101-03): 浅/深主题 x 1278/930/700/900-touch/560/361/320 几何;
     700 桌面窗口与 900 触控模拟按管理者决策 2027-01-01 07:04 采用窄导航面板 20px 瓦片 + 14px 角标;
     两侧 / 单侧损坏与健康状态, 当前告警项浅底与蓝色胶囊, 非告警当前项蓝色实心;
     符号 aria-hidden + U+26A0 无 VS16, 读屏 配置异常; 真实 AX 树与点击符号命中. */
  { id: 'warnnav', file: 'warnnav.mjs', base: false, note: '导航告警符号: 两主题多宽度几何/状态转换/当前与诊断色/无障碍树/点击符号(自起实例 + Chrome)' },
  /* 滚动条残留 (2026-12-11 纳入). 背景: 用户报"移动端滚动条并非全面隐藏干净".
     修完六容器后做**二次枚举**发现还漏三处(.vmenu.dp-panel / .ov-link /
     #vChoose .vc-card 各占 11px), 一并补掉.
     sbprobe2 用合成 DOM 直验 CSS 规则(九个应隐藏 + 四个应保留), 不造业务状态,
     秒级. 它钉的是"规则有没有命中", 不钉"浮层渲染对不对" -- 后者归 setcheck/mobmenu.
     ⚠ 为什么单独一支而不是塞进 mobilecheck: mobilecheck 走的是状态卡那条业务路径,
       把九容器全塞进去会让它既管排版又管滚动条, 红了分不清是谁的问题. */
  { id: 'sbprobe2', file: 'sbprobe2.mjs', base: false, note: '手机段滚动条隐藏: 九容器零占宽 + 四保留项不变' },
  /* 桌面端全屏态的高度链 (2026-12-12 纳入).
     背景: 用户报`"桌面端运行日志与管理审计的全屏态", 滚动条不见了, 滚轮也滚不动".
     根因是 spPreWrap() 无条件给 pre 包了一层 .sp-prebox, 而外壳的全部规则
     都写在 @media (max-width:720px) 里 -- 桌面端那层 div 没有任何样式,
     全屏态的 flex 高度链断掉, pre 退化成内容高度(实测 2781px / 13769px,
     容器只有 900px), clientHeight 等于 scrollHeight, 于是既没有条也滚不动.
     ⚠ 这类"只在某个断点生效"的错误, 手机段套件(sbprobe2)与真机套件都看不出来,
       因为它们要么在 361 宽, 要么根本不进全屏. 必须有支在桌面视口下量全屏态. */
  { id: 'sbdeskfull', file: 'sbdeskfull.mjs', base: true, note: '桌面全屏态高度链: 两个文本区 pre 占比 > 50% 且能滚; 进出全屏无残留选区, 正文仍可拖选' },
  /* 重画后滚动位置不变 (2026-12-12 纳入).
     背景: 用户报"管理审计文本区每 10 秒自己跳到顶/底, 跟随开就跳底, 跟随关就跳顶".
     根因是 spRenderAdmin 先 box.innerHTML 整块换掉 #spAdminBody, 再调 spRenderAudit;
     被调方那两句"先记 oldPre.scrollTop"此时查到 null, oldTop 退成 0 / atEnd 退成 true,
     于是跟随关跳顶, 跟随开跳底 -- 与用户描述的反对称现象一致, 周期等于 sess 域 10 秒轮询.
     运行日志同款代码却没事: log 分区只注册了 stream 域, 没有 snapshot 域会抢先换 DOM.
     ⚠ 为什么必须单独一支: 全项目只有 spRenderLog / spRenderAudit 两个渲染函数会读旧节点
       的滚动状态. spRenderLog 现在安全靠的是"分区结构碰巧没给它挖坑"这个巧合, 它自己没有
       防线. 哪天有人给 log 分区加一条 snapshot 域(比如日志文件大小), 它会立刻变成一模一样的
       缺陷, 而其余十支套件一支都不会红.
     ⚠ 为什么主动调 spRenderAdmin 而不是等 10 秒轮询: 等轮询依赖"有一条活跃的远程管理员
       会话"才会让 sess 的 sig 变化. 会话过期/被踢/换台没人登录的机器跑回归, sig 恒等,
       spRenderAdmin 一次都不调用, 断言恒绿 -- 一支永远绿的套件等于没有.
     ⚠ 防假绿: 每次重画后比对 <pre> 的节点引用, 没换说明没走到被测代码, 该用例直接判 FAIL.
       少了这一步, 一支"什么都没做"的套件也会全绿.
     实测: 修复后 5 通过 / 0 失败 (约 25s); 把修复回退后 A/C 两条立刻红 (跳 7425px),
     两个方向都抓得住 -- 注入故障验过, 不是恒绿套件. */
  { id: 'sbrepaint', file: 'sbrepaint.mjs', base: true, note: '管理页刷新保滚动/选区: 审计 pre 节点不换 + 会话面板确实更新(方案 B) + 日志显式重建对照' },
  /* 三支结构性盲区 (2026-12-12 晚纳入, 来源见桌面草案-三支结构性盲区套件-2026-12-12).
     共同背景: 2026-12-12 修滚动条时四支套件全绿, 却漏掉一个会让整个 :root 变量块
     失效的 BOM 故障. 三次故障有同一个形状 -- "我改 A -> B 坏了 -> 现有套件结构性看不见 B":
       加 .sp-prebox    -> 桌面全屏塌   -> 套件不测桌面全屏   (sbdeskfull 已补)
       改 app.css 注释  -> BOM          -> 套件不读文件字节   (bomlint 已补)
       叠热区           -> 盖死原生条   -> 套件只测触摸不测鼠标
     这三支补的是剩下的三个结构性盲区: 变量值 / 暗色主题 / 点按钮走流程.

     cssvar   静态解析 app.css (剥注释) 交叉核对定义与使用, 再在两端主题下读 computed 值.
              ⚠ 必须剥注释: 不剥会把注释里的 "--x:" 当成定义, 报出"定义了但未使用"的
                假阳性 (实测 --sp-mh 就是这么来的). 一支自己造假阳性的套件比没有更坏.
              ⚠ 必须区分全局与局部作用域: --cue-* 定义在 #viewer 上, --onoff-cell 在
                #spAdminBody 上, --undo 在 .sp-ovrow 上, 它们在 <html> 上读到空值是正常的.
                实测: 40 个无兜底变量里 6 个是局部定义, 当故障报会让套件一上线就红.
     themedark 强制暗色后验核心变量非空 / body 背景不透明 / 正文对比度 >= 4.5, 并截图.
              ⚠ 设置页与主页必须分开断言: 设置页把 app.css 内联成 <style>, 主页用 <link>.
                而 BOM 在两种载入方式下表现完全不同 (实测): 内联时 --probe 解析为 "",
                外部 link 时正常. 所以 2026-12-12 那次 BOM 只影响设置页, 主页当时是好的.
     e2e       点 9 个分区 / 全收全展折叠面板 / 进出全屏 / 切主题 / 切 4 个视口 / 回主页,
              全程要求 JS 异常与 console.error 为 0, 每步之后页面不能塌.
              ⚠ 两处按直觉写会误报 (实测踩过): cue 分区是静态 HTML, 没有 div[id$="Body"];
                主页卡片挂在 <main id="main"> 里, 按 .grid 找会得到 0 张.
     三支都做过注入故障验证: 给 app.css 加 BOM 后 cssvar 5 红 / themedark 3 红 /
     e2e 1 红 (抓到的正是"暗色下 body 透明"那条). 不是恒绿套件. */
  { id: 'cssvar', file: 'cssvar.mjs', base: true, note: 'CSS 变量必须有值: 静态交叉核对 + 两端主题读 computed' },
  { id: 'themedark', file: 'themedark.mjs', base: true, note: '暗色主题体检: 核心变量 / body 背景 / 对比度 + 截图' },
  { id: 'e2e', file: 'e2e.mjs', base: true, note: '端到端走流程: 11 分区 / 折叠 / 全屏 / 主题 / 视口, 零 JS 异常' },
  /* 两条流的实时性 + 增量不丢 (2026-12-12 晚纳入).
     背景: 用户报"关于[管理审计]和[运行日志]的实时性". 实测发现审计会**静默丢记录**
     -- 不是延迟问题. 根因在 /api/admin/audit 的增量读取: `if (off > 0)` 无条件丢掉
     第一个换行之前的内容, 而增量场景里 off 几乎总是正好落在行首, 于是整条记录被
     当成"半行"丢掉, next 却已推进 => 永久读不回来.
     ⚠ 这支要 60 秒左右(审计 5 秒一轮 x 5 轮). 它钉的是"每条增量都到达页面",
       比"延迟够不够快"重要得多: 延迟慢只是体验差, 丢记录是数据损失.
     ⚠ 前置要求: 服务的 stdout 必须重定向到 logs/server.out.log, 否则运行日志
       不增长, 这支会报"运行日志不丢"假绿(实际是没东西可读). 见 sbrealtime.mjs 头部. */
  { id: 'sbrealtime', file: 'sbrealtime.mjs', base: true, note: '两条流实时性: 每轮增量都必须到达页面(不丢) + 延迟上界' },
  /* BOM 体检 (2026-12-12 纳入).
     背景: 用户报"管理员与远程访问里那个'全部'标志坏了". 查下来根因是
     public/app.css 开头带 UTF-8 BOM, 内联进 <style> 后选择器变成
     "\uFEFF :root", 不匹配 <html>, 于是 :root 里 30 个变量全部失效.
     白天主题靠 html[data-theme="light"] 兜住了大部分, 只有 --danger-solid
     这类"只在 :root 定义过"的变空 -> 红底胶囊变白框; 暗色主题则全空,
     body 背景直接透明(实测 --bg 返回 "") -- 那个更严重, 只是没人切暗色.
     ⚠ 这类错误所有既有套件都看不出来: 它们不读 CSS 字节, 也不比对变量值. */
  { id: 'bomlint', file: 'bomlint.mjs', base: false, note: 'BOM 体检: 文本文件不得以 UTF-8 BOM 开头 (tray.ps1 与 tray-supervisor.ps1 例外)' },
  /* admsec: 2026-12-10 登记时曾 210 通过 / 2 失败 (远程权限迁移两条断言), 当时视为已知未绿;
     后续 P0 会话撤销与远程权限整改后复测 212 通过 / 0 失败, 2026-12-16 更新本注释.
     该条目未标 groupOnly, 属于默认全量; 也可经 --only=sec 与 admcheck / admcrypto 一起选中. */
  { id: 'admsec', file: 'admsec.mjs', base: false, note: '远程管理员安全面 / CSRF / 枚举 / 限速' },
  /* T-20261230-10 (A-05): 内容登录/登出与 play start/cancel 审计覆盖, 通用钩子 target, ack 不审计.
     自起隔离随机端口实例 + 临时目录, 运行时随机账号口令, 用 ffmpeg 生成极小 mp4. */
  { id: 'auditcover', file: 'auditcover.mjs', base: false, note: '内容登录/登出与 play start/cancel 审计覆盖, ack 不审计 (自起隔离实例, 需 ffmpeg)' },
  { id: 'commentlint', file: 'commentlint.mjs', base: false, note: '注释体检 (2026-12-16 T-30 起 0 违规, 基线改为 0)', baseline: 0 },
  { id: 'fwlint', file: 'fwlint.mjs', base: false, note: '全角符号(零容忍)' },
  { id: 'tierlint', file: 'tierlint.mjs', base: false, note: '按钮档位 == 弹窗档位(静态)' },
  /* 版本号一致性 (2026-12-10 纳入). server.js 的 APP_VERSION 与 package.json 的 version
     是两处独立定义, README 只能用文字要求"一起改". 这支把那条文字变成闸门.
     零依赖, 秒级, 不进默认全量也无妨 -- 但挂了 doc 分组, 改文档时会顺手跑到. */
  { id: 'versionlint', file: 'versionlint.mjs', base: false, note: '版本号两处定义一致性(静态)' },
  /* 主题判定规则对拍 (2026-12-10 补回). 原来有一支, 已随 tools/ 精简删除,
     server.js 的注释里只留下"现在只能人工保证改一边就改另一边". 这支配 4 个桩
     执行两边的规则并逐组比对 -- 实测桩数 4, 没到"改用文本指纹"的阈值 (8). */
  { id: 'themelint', file: 'themelint.mjs', base: false, note: '主题判定规则对拍(server vs index.html)' },
  /* 函数归属清单对账 (2026-12-15 纳入, 架构评测 3.1+3.2 的 B-1).
     partlint 用 tools/dev/parts.mjs 的 analyze() 现算 index.html 顶层函数, 再对账
     public/parts.json: 规则 1 漏标/非法值 = 红; 规则 2 幽灵条目 = 红; 规则 3 (顶层 let)
     等方案 C 之后才启用, 现在只报告数量. 零依赖, 秒级, 挂 doc 组. */
  { id: 'partlint', file: 'partlint.mjs', base: false, note: '函数归属清单对账: 漏标 / 幽灵条目 / 非法值(静态)' },
  /* CHANGELOG 对账 (2026-12-15 纳入, 架构评测 3.7).
     规则 1 CHANGELOG 提到的每份 test/定案-*.md 必须存在 (漏链=红); 规则 2 每份定案必须被提到
     (白名单可豁免), 覆盖率 >= 80%; 规则 3 版本小节必须对应 server.js 带版本号的注释段.
     零依赖, 秒级, 挂 doc 组. */
  { id: 'changeloglint', file: 'changeloglint.mjs', base: false, note: 'CHANGELOG 对账: 漏链 / 未提及 / 版面对不上(静态)' },
  /* ---- 2026-12-10 修复后转正的三支 ----
     它们原来都是"一次性工具", 钉的是 2026-10 的界面结构, 之后 index.html 改了六轮,
     于是长期红着没人管. 这轮逐条查清后修好:
       dpcheck   沙箱缺 spShadowSelfBack 桩 + spShadow 缺 ids 字段; 另有一条重复 id 断言
                 把"互斥分支"和"动态拼接 id"误报成真重复. 现 109 通过 / 0 失败.
       sethash   断言写于 2026-10-21, 而 2026-11-03 的"设置页抽离"把 #set 从页内浮层
                 改成导航到 /settings 独立文档; 另 hash 断言没跟上 #~N 续号标记. 现 9/9.
       setwrite  [查看] 按钮位置从 #spFoldersBody 挪到 #spFoldersToolsItems, 读数载体
                 从 title 改成 aria-label; 危险样式从按钮 .dgr 改成弹窗容器 lv3. 现 50/50.
     ⚠ 三支都**先只进分组**, 不进默认全量 -- dpcheck 对 index.html 内部改动极度敏感
       (每加一个 popstate 依赖就要补桩), 观察一个版本再议. */
  { id: 'dpcheck', file: 'dpcheck.mjs', base: false, groupOnly: true, note: '容器解析纯函数 + 详情面板沙箱(静态)' },
  { id: 'sethash', file: 'sethash.mjs', base: true, groupOnly: true, note: '托盘 #set 入口 -> 设置页(需现成实例)' },
  { id: 'setwrite', file: 'setwrite.mjs', base: false, groupOnly: true, note: '设置页写操作(自起实例 + 临时数据目录)' },
  /* P0 回归: 只起临时实例和临时数据目录, 无浏览器依赖; 显式按需运行. */
  { id: 'p0fix', file: 'p0fix.mjs', base: false, groupOnly: true, note: 'P0: 网页上限清理/写失败回滚/内容会话撤销/启动清理互斥' },
  { id: 'p0gate', file: 'p0-gate.mjs', base: false, groupOnly: true, note: 'P0 复核: 直接播放准入/清理失败重验/全部显式踢出入口' },
  /* P1-1 回归: 真实临时目录 + 真实 HTTP, 无浏览器依赖; 显式按需运行. */
  { id: 'p1lock', file: 'p1lock.mjs', base: false, groupOnly: true, note: 'P1-1: 同一解析数据目录单实例独占锁 (异端口拒绝/路径归一/退出与强杀释放/并发/锁异常)' },
  /* T-20261216-03 config-store 模块回归: 纯单元 + 临时目录, 无浏览器依赖; 显式按需运行. */
  { id: 'configstore', file: 'configstore.mjs', base: false, groupOnly: true, note: 'config-store: 原子写/广播失败不影响写盘/持久化错误包装/保存错误响应' },
  /* T-20261216-04 session-store 模块回归: 纯单元 (注入时钟/用户/审计), 无浏览器依赖; 显式按需运行. */
  { id: 'sessionstore', file: 'sessionstore.mjs', base: false, groupOnly: true, note: 'session-store: 管理会话/内容会话/挑战记录 TTL 上限淘汰 IP 角色 keyEpoch 审计日志' },
  /* T-20261216-05 cache-policy 模块回归: 纯单元 + 临时目录, 无浏览器依赖; 显式按需运行. */
  { id: 'cachepolicy', file: 'cachepolicy.mjs', base: false, groupOnly: true, note: 'cache-policy: 生效上限/清理计划/执行/准入四结论/组合清理日志/拒绝错误' },
  /* T-20261216-07 task-registry 模块回归: 纯单元 (注入桩), 无浏览器依赖; 显式按需运行. */
  { id: 'taskregistry', file: 'taskregistry.mjs', base: false, groupOnly: true, note: 'task-registry: 两类队列并发上限与拒绝文案/inFlight 共享/playJobs 取消快照/完成事件上限' },
  /* T-20261216-08 server-lifecycle 模块回归: 纯单元 (注入桩), 无浏览器依赖; 显式按需运行. */
  { id: 'serverlifecycle', file: 'serverlifecycle.mjs', base: false, groupOnly: true, note: 'server-lifecycle: 优雅关闭顺序/幂等/退出码归一/硬上限 timeout/清理与日志异常不拦退出' },
  /* T-20261216-16 批次 A 第 1 片: 前端纯工具函数迁到 public/sp-util.js, 无服务无浏览器, 秒级. */
  { id: 'sputilcheck', file: 'sputilcheck.mjs', base: false, note: 'sp-util: 无 DOM 沙箱执行真实 public/sp-util.js, 60 个顶层名字输出基线 SHA-256 对拍 + 数值规格 + 运行期 API/纯度行为 (Q-09 A2 已移除源码形状/调用点/analyze/parts 断言)' },
  /* T-20261216-18 (5.2 第 3 步): SEC_RENDER/SEC_CONTAINERS 合并为 SyncWiring 单一接线对象, 无服务无浏览器, 秒级. */
  { id: 'syncwiringcheck', file: 'syncwiringcheck.mjs', base: false, note: 'SyncWiring: createSyncWiring 真实模块行为/8+7 键与渲染委托序列/依赖校验/实例隔离 (Q-09 A2 行为化)' },
  /* T-20261216-19 (5.2 第 4 步): 总线 gate 判读收口为 SyncGate.isAdmin(), 无服务无浏览器, 秒级. */
  { id: 'syncgatecheck', file: 'syncgatecheck.mjs', base: false, note: 'SyncGate: createSyncGate 真实模块行为/动态角色读取/布尔化/依赖校验/实例隔离 (Q-09 A2 行为化)' },
  /* T-20261216-20 (5.2 第 5 步): SP 上的 sync 别名已删, 源码与测试统一经 SyncBus, 无服务无浏览器, 秒级. */
  { id: 'syncaliascheck', file: 'syncaliascheck.mjs', base: false, note: 'SyncBus: createSyncBus 真实模块初值基线 (14 键键序/JSON/普通可扩展对象) 与实例隔离; 真实页面 SP 无 sync 别名由 q07behavior 覆盖 (Q-09 A2 行为化)' },
  /* T-20261218-10 (Q-07): 真实 headless Chrome 行为测试, 随机空闲端口 + 临时目录 + 运行时随机临时管理员, 约 18s. */
  { id: 'q07behavior', file: 'q07behavior.mjs', base: false, note: 'Q-07: /settings 原生刷新与快捷键隔离/dirty 跨分区与切回保留/域保存/登出401自踢清身份与重登 SSE/#srAnnounce' },
  /* T-20261218-10 (Q-07 续): SyncBus 域失败态/退避/可见告警与重试恢复, 真实 headless Chrome + 临时实例. */
  { id: 'q07syncfail', file: 'q07syncfail.mjs', base: false, note: 'Q-07: 域拉取失败状态/retryAt 退避/可见告警条/点击重试恢复与清错' },
  /* T-20261218-10 (Q-07 D1/D2/D3): 显式域 store (sp-stores.js) 与宿主外壳辅助 (sp-shell.js) 纯单元. */
  { id: 'q07stores', file: 'q07stores.mjs', base: false, note: 'Q-07: 域 store apply/identity reset/signature + 分区状态条外壳 + 接线静态核对' },
  /* T-20261218-08 (Q-09 第 3 步): runall 结果分类纯函数: passed/failed/skipped 与断言/跳过文本识别, 无服务无浏览器. */
  { id: 'runallscore', file: 'runallscore.mjs', base: false, note: 'runall 结果分类: exit code/显式 SKIP/执行摘要/断言行, skipped 不计 passed 也不判失败' },
  /* T-20261218-04..07 (Q-01..Q-04 整改专项, 隔离临时实例, 无真实配置). */
  { id: 'q01trust', file: 'q01trust.mjs', base: false, note: 'Q-01 本机信任边界: 来源判定/防跨站/文档导航豁免/直链' },
  { id: 'q02pathguard', file: 'q02pathguard.mjs', base: false, note: 'Q-02 工具路径权限: sharpPath/ffmpegPath 默认关闭/可信路径/验证后加载' },
  { id: 'q03atomiccfg', file: 'q03atomiccfg.mjs', base: false, note: 'Q-03 配置原子更新: 每配置串行/失败不提交/字段级并发' },
  { id: 'rootsconcurrency', file: 'rootsconcurrency.mjs', base: false, note: 'T-20261229-06 共享文件夹并发保存: 锁内字段级合并/同字段 409/覆盖键迁移/失败不提交' },
  { id: 'q04privacy', file: 'q04privacy.mjs', base: false, note: 'Q-04 日志脱敏与活动内容: URL 白名单/审计清洗/强制附件与安全头' },
  /* T-20261218-11 (Q-05 竞态/单飞/取消专项, 需 ffmpeg). */
  { id: 'q05taskstate', file: 'q05taskstate.mjs', base: false, note: 'Q-05 任务状态机: 并发 prevMove 409/内嵌与外挂字幕单飞/原子落盘' },
  /* T-20261218-11 (Q-05 B2 字幕 3 分钟计时, 注入时钟纯函数). */
  { id: 'subtitlegrace', file: 'subtitlegrace.mjs', base: false, note: 'Q-05 字幕清扫 3 分钟计时: 注入时钟纯函数 + 生产默认值接线' },
  /* T-20261218-11 (Q-09 A4 收口): auto-clean 过期删除/保留 真实模块行为 (p0fix 只覆盖单飞合并). */
  { id: 'autocleanunit', file: 'autocleanunit.mjs', base: false, note: 'Q-09 A4: src/auto-clean.js 过期删除与新鲜保留真实模块行为' },
  /* T-20261218-12 (Q-06 声明式路由表与首个迁移路由). */
  { id: 'q06routes', file: 'q06routes.mjs', base: false, note: 'Q-06 路由表: 校验/元数据/匹配, /api/admin/sessions 迁移后行为与接线' },
  /* T-20261218-09 (Q-08 整改专项). */
  { id: 'q08reliability', file: 'q08reliability.mjs', base: false, note: 'Q-08 异常退出/审计健康/重试/幂等清理/严格审计' },
  { id: 'q08methods', file: 'q08methods.mjs', base: false, note: 'Q-08 方法限制/纯读端点/限速表/管理员配置并发合并/listCache 预算' },
  { id: 'q08auditui', file: 'q08auditui.mjs', base: false, note: 'Q-08 设置页审计健康告警条: 真实 API 驱动/失败显示/恢复隐藏' },
  /* T-20261218-08 (Q-09 第 5 步): 关键 src/ 模块真实加载与真实 HTTP 契约测试, 临时实例 + 临时目录, 秒级到十秒级. */
  { id: 'q09modules', file: 'q09modules.mjs', base: false, note: 'Q-09 模块契约: 直接 require 真实 src 模块 + 真实 HTTP 加载, 不依赖桩' },
  /* T-20261218-08 (Q-09 第 1-2 步): 发布白名单打包 + 解压后真实启动/托盘 smoke, 耗时较长, 仅全量档. */
  { id: 'packagesmoke', file: 'packagesmoke.mjs', base: false, groupOnly: true, note: 'Q-09 发布门禁: 白名单打包/缺文件拒绝/解压后启动与托盘 smoke' },
  /* T-20261230-04 (H-02): 输出目录守卫纯函数 + 临时夹具集成, 不触碰真实仓库/盘根, 秒级. */
  { id: 'packageguard', file: 'packageguard.mjs', base: false, note: 'T-20261230-04 打包输出目录守卫: 仓库根/子树/祖先/盘根拒绝, 默认 dist 与仓库外临时目录放行' },
  /* T-20261218-13 (Q-10): 设置页运行状态分区展示真实 /api/stats 运行快照, 真实 headless Chrome + 临时实例. */
  { id: 'q10ui', file: 'q10ui.mjs', base: false, note: 'Q-10 运行状态: 四面板真实数据/刷新/折叠/问号说明/失败保留与重试' },
  /* T-20261218-13 (Q-10 E1-E2): 有界异步日志队列与运行期 out/diag 轮转. */
  { id: 'logqueue', file: 'logqueue.mjs', base: false, note: 'Q-10 日志: 有界异步队列 (drop/writeErrors/flushSync/drainThen) + 运行期 out/diag 轮转 + /api/stats.logs' },
  /* T-20261218-13 (Q-10 E3): 搜索索引异步化 (扫描/载入/保存/遍历). */
  { id: 'searchidxasync', file: 'searchidxasync.mjs', base: false, note: 'Q-10 索引异步: parse/save/load/searchIndexMap 单元 + 真实 server 扫描/搜索/idxNoteDir/reindex/deleteidx' },
  /* T-20261218-12 (Q-06 C1): 播放领域服务独立模块边界 (直接 require src/play-service.js, 注入桩端口). */
  { id: 'playservice', file: 'playservice.mjs', base: false, note: 'Q-06 C1: play-service 直接 require 边界 (playTarget/playFingerprint/playReason/playPlan/playStatus 只读/缓存命中)' },
  /* T-20261230-01 (F-01): MKV CodecID 标签 XSS 回归 (playReason 白名单/长度上限 + 真实 /api/fileinfo + headless Chrome fillOpenLink). */
  { id: 'f01xss', file: 'f01xss.mjs', base: false, note: 'F-01: play-service 标签归一化 + 真实 HTTP + Chrome fillOpenLink 无注入节点/脚本, 正常标签不变' },
  /* T-20261230-13 (D-07): Everything 命中真实路径边界校验 (searchViaEverything 源码切片 + 真实临时目录/junction 桩). */
  { id: 'evboundary', file: 'evboundary.mjs', base: false, note: 'D-07: searchViaEverything 命中经 resolvePathAsync 边界校验, 受限/越界 junction 丢弃, 正常命中/排序/limit 不变' },
  /* T-20261230-15 (M-06 + M-07): 活跃读流保护清缓存 (隔离实例 /file 暂停读取 -> clear scope=play 跳过 -> 关闭后删除). */
  { id: 'activecache', file: 'activecache.mjs', base: false, note: 'M-06/M-07: 活跃读流期间 clearCache 跳过活跃缓存文件, 读流关闭后可清; HEAD 不计入活跃' },
  /* T-20261230-23 (D-21/D-22): 递归列表环检测/嵌套根 hidden/系统目录过滤 真实实例集成. */
  { id: 'listrecursive', file: 'listrecursive.mjs', base: false, note: 'D-21/D-22: listRecursive seenDirs 预置起点防 junction 环, 嵌套根按自身 hidden 过滤, 系统目录按开关过滤' },
  /* T-20261230-16 (M-10): probeSubInfo 无 ffprobe 时不缓存 quick 结论 (源码切片 vm). */
  { id: 'probesub', file: 'probesub.mjs', base: false, note: 'M-10: probeSubInfo 无 ffprobe 不缓存 quick, ffprobe 可用后重新探测并缓存 language/title' },
  /* T-20261218-12 (Q-06 C2): 字幕领域服务独立模块边界 (直接 require src/subtitle-service.js, 注入桩端口). */
  { id: 'subtitleservice', file: 'subtitleservice.mjs', base: false, note: 'Q-06 C2: subtitle-service 直接 require 边界 (srt/vtt/ass 转换, 外挂/内嵌单飞, per-waiter 取消, 缓存校验)' },
  /* T-20261218-12 (Q-06 C3): 缩略图/缓存统计服务独立模块边界 (直接 require src/thumb-service.js, 注入桩端口). */
  { id: 'thumbservice', file: 'thumbservice.mjs', base: false, note: 'Q-06 C3: thumb-service 直接 require 边界 (cacheStat 分桶/记忆失效/ensureThumb 生成-命中-回退-失败/inFlight 去重)' },
  /* T-20261218-12 (Q-06 C3): 搜索索引领域服务独立模块边界 (直接 require src/search-service.js, 注入桩端口). */
  { id: 'searchservice', file: 'searchservice.mjs', base: false, note: 'Q-06 C3: search-service 直接 require 边界 (状态归属/恢复态/单飞世代/扫描取消/搜索过滤/reindex/delete)' },
];

const miss = ONLY.filter((id) => !SUITES.some((s) => s.id === id) && !GROUPS[id]);
if (miss.length) { console.log('!! 不认识的套件: ' + miss.join(', ') + '\n   可选: ' + SUITES.map((s) => s.id).join(', ') + '\n   分组: ' + Object.keys(GROUPS).join(', ')); process.exit(1); }
/* "默认全量" = 表里所有**没有标 groupOnly 的**项.
   为什么要这个标志 (2026-12-10 踩出来的): 把 admsec 加进 SUITES 只是为了让 --only=sec
   能选中它, 但 picks 那行原来写的是 SUITES.map(所有 id), 于是它同时也进了默认全量.
   结果是一份已知 flaky 的套件被当成"回归", SUMMARY 从 23/23 变成 22/23, 而那条红
   与本次改动毫无关系 -- 正是文档里反复说的"看惯了就不管的噪声".
   加了这个标志之后: 显式 --only 与分组仍能选中它, 默认全量不含它. */
const picks = ONLY.length ? ONLY : (TIER === 'quick' ? QUICK_TIERS : TIER === 'full'
  ? SUITES.map((s) => s.id)
  : TIER === 'device' ? SUITES.filter((s) => s.device).map((s) => s.id)
  : TIER === 'live' ? SUITES.filter((s) => s.base).map((s) => s.id)
  : TIER === 'shape' ? SUITES.filter((s) => s.shape).map((s) => s.id)
  : SUITES.filter((s) => !s.groupOnly && !s.device && !s.shape).map((s) => s.id));
const wanted = [...new Set(picks.flatMap((id) => GROUPS[id] || [id]))];
const picked = SUITES.filter((s) => wanted.includes(s.id));

const outDir = path.join(os.tmpdir(), 'lanshelf-check');
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const startedAtMs = Date.now();
const logPath = path.join(outDir, 'check-' + stamp + '.log');
const log = fs.createWriteStream(logPath, { flags: 'a' });

const say = (t) => { console.log(t); log.write(t + '\n'); };
const dur = (ms) => ms < 60000
  ? (ms / 1000).toFixed(1) + 's'
  : Math.floor(ms / 60000) + 'm' + String(Math.round((ms % 60000) / 1000)).padStart(2, '0') + 's';

say('回归开始  ' + new Date().toLocaleString('zh-CN'));
say('档位      ' + (TIER || 'default') + (ONLY.length ? ' (显式 --only 优先)' : ''));
say('实例      ' + BASE);
say('套件      ' + picked.map((s) => s.id).join(' > '));
say('日志      ' + logPath);

if (!ISO && picked.some((s) => s.base)) {
  let alive = false;
  try {
    const r = await fetch(BASE, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
    alive = r.status < 500;
  } catch { alive = false; }
  if (!alive) { say('\n!! 服务没在跑: ' + BASE + '\n   先 npm start, 或用 --base= 指到别的实例'); process.exit(1); }
}

/* ---------------------------------------------------------------- 闸 1: 端口预检
   为什么要有: 2026-12-10 那次"全量跑了 22 分钟不出 SUMMARY", 根因是**外部还有另一批
   测试在跑**, 与本脚本抢同一批端口. 各支耗时加总 10.2 分钟, 实际 22.1 分钟, 差的
   11.9 分钟全耗在互撞的重试与超时上. 无干扰时实测 10m10s, 与加总完全吻合.

   端口从各支源码里现抠, 不维护第二份硬编码表 -- 那份表迟早与源码不一致, 而"不一致的
   端口表"比没有更坏 (它会放行真正的冲突). 抠取的三个模式覆盖了现有的全部写法:
     Number(process.env.XPORT || 8893)      /  const PORT = 8799
     const BASE = process.env.BASE || 'http://127.0.0.1:8799/'
     Number(process.env.CDP_PORT || 9337)   /  const CDP = Number(...)
   ⚠ 第三个模式(BASE 里的 URL 端口)是 2026-12-10 补的: 只写前两个时漏掉了 8799 --
     setcheck / sethash 的端口藏在 BASE 的默认值里, 不在 PORT 常量上. 漏一个就等于
     放行一类冲突, 而 8799 恰好是 4 支套件共用的那个.
   不用 --port 之类的宽松匹配: 558 / 188 这类协议常量会被误报成端口. */
function portsOf(file) {
  let src;
  try { src = fs.readFileSync(path.join(DIR, file), 'utf8'); } catch { return []; }
  const out = new Set();
  for (const m of src.matchAll(/process\.env\.[A-Z0-9_]+\s*\|\|\s*(\d{4,5})/g)) out.add(Number(m[1]));
  for (const m of src.matchAll(/\bconst\s+(?:PORT|CDP|APORT|OPORT|MPORT|WPORT|LPORT)\s*=\s*(\d{4,5})\b/g)) out.add(Number(m[1]));
  for (const m of src.matchAll(/['"]http:\/\/127\.0\.0\.1:(\d{4,5})\/?['"]/g)) out.add(Number(m[1]));
  return [...out].filter((n) => n >= 1024 && n <= 65535);
}

/* 自己的 BASE 端口不算冲突: 那是"本该有人在听"的实例 (可能是 8787 或 --base= 指的). */
const basePort = Number(new URL(BASE).port || 80);
const need = new Map();                     // port -> [suite id...]
for (const s of picked) {
  for (const p of portsOf(s.file)) {
    if (p === basePort) continue;
    if (!need.has(p)) need.set(p, []);
    need.get(p).push(s.id);
  }
}

/* ISO 隔离全量: 没有套件会连真实 8787 (BASE/SB_BASE/P1_BASE 都指向隔离实例), 所以把 8787 从预检要求里去掉;
   同时要求隔离端口本身空闲. */
if (ISO) { need.delete(8787); need.set(ISO_PORT, ['iso-server']); need.set(ISO_E2E_PORT, ['iso-e2e-server']); }

function listening(port) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    const done = (v) => { try { s.destroy(); } catch (_) {} resolve(v); };
    s.setTimeout(300, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

const busyPorts = [];
for (const [port, ids] of [...need].sort((a, b) => a[0] - b[0])) {
  if (await listening(port)) busyPorts.push({ port, ids });
}
if (busyPorts.length) {
  say('\n!! 端口已被占用, 拒绝启动. 有另一批测试 / 另一个实例在跑:');
  for (const b of busyPorts) say('     ' + b.port + '  (' + b.ids.join(', ') + ')');
  say('\n   两条出路: 等那边跑完; 或者用环境变量把本轮的端口挪开 (见 test/README.md 的端口表).');
  say('   不静默继续的理由: 互抢端口的症状是"某支莫名其妙慢十倍"或"莫名超时",');
  say('   结论会指向错误的套件, 排障成本远高于在这里停一下.');
  log.end();
  process.exit(1);
}
say('端口预检  全部空闲 (' + need.size + ' 个)');

/* ---------- ISO 隔离全量: 自起一份临时服务 (数据/缓存/日志/令牌目录全在临时目录) ---------- */
let isoProc = null;
let isoProc2 = null;
let isoDir = null;
let isoLogs = null;
let isoLocal = null;
let isoLocal2 = null;
let isoBrowse = null;
const stopIso = () => {
  for (const p of [isoProc, isoProc2]) { if (p) { try { p.kill(); } catch (_) {} } }
  isoProc = null; isoProc2 = null;
};
process.on('exit', stopIso);
/* 临时目录清理策略 (B-3, 2026-12-17): 成功结束默认删除本次目录; 失败保留现场, 便于排查;
   --iso-keep 强制保留. 先等临时实例退出再删, 避免 Windows 文件句柄占用. */
async function stopIsoAndCleanup(ok) {
  const procs = [isoProc, isoProc2].filter(Boolean);
  stopIso();
  await Promise.all(procs.map((p) => new Promise((res) => {
    if (p.exitCode !== null || p.signalCode !== null) return res();
    p.once('exit', res);
    const t = setTimeout(res, 5000);
    if (t.unref) t.unref();
  })));
  if (!isoDir) return;
  if (ISO_KEEP || !ok) {
    say('临时目录保留  ' + isoDir + (ISO_KEEP ? ' (--iso-keep)' : ' (失败保留, 便于排查)'));
    return;
  }
  try {
    fs.rmSync(isoDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    say('临时目录已删除  ' + isoDir);
  } catch (e) {
    say('临时目录删除失败, 保留  ' + isoDir + ': ' + e.message);
  }
}
if (ISO) {
  isoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-iso-'));
  const isoData = path.join(isoDir, 'data');
  const isoCache = path.join(isoDir, 'cache');
  isoLogs = path.join(isoDir, 'logs');
  isoLocal = path.join(isoDir, 'localappdata');
  for (const d of [isoData, isoCache, isoLogs, isoLocal]) fs.mkdirSync(d, { recursive: true });
  /* 给隔离实例一个临时共享根 (两个示例条目): 空实例下 e2e 的主页卡片断言会得 0, 之前它跑在已有共享根的真实实例上. */
  isoBrowse = path.join(isoDir, 'browse');
  fs.mkdirSync(path.join(isoBrowse, '示例文件夹'), { recursive: true });
  fs.writeFileSync(path.join(isoBrowse, '示例.txt'), 'lanshelf iso fixture\n', 'utf8');
  const outFd = fs.openSync(path.join(isoLogs, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(isoLogs, 'server.err.log'), 'a');
  isoProc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(ISO_PORT), LANSHELF_DATA: isoData, LANSHELF_CACHE: isoCache,
      LANSHELF_LOG_DIR: isoLogs, LOCALAPPDATA: isoLocal, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1' },
    stdio: ['ignore', outFd, errFd],
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try { const r = await fetch(ISO_BASE, { method: 'HEAD', signal: AbortSignal.timeout(1000) }); up = r.status < 500; } catch (_) { up = false; }
  }
  if (!up) { say('\n!! 隔离实例没起来: ' + ISO_BASE + ' (看 ' + path.join(isoLogs, 'server.out.log') + ')'); stopIso(); log.end(); process.exit(1); }
  say('隔离实例  ' + ISO_BASE + ' (临时目录 ' + isoDir + ')');
  /* e2e 专用: 带共享根夹具的第二个临时实例 */
  const e2eRoot = path.join(isoDir, 'e2e');
  for (const d of [path.join(e2eRoot, 'data'), path.join(e2eRoot, 'cache'), path.join(e2eRoot, 'logs'), path.join(e2eRoot, 'localappdata')]) fs.mkdirSync(d, { recursive: true });
  isoLocal2 = path.join(e2eRoot, 'localappdata');
  const out2Fd = fs.openSync(path.join(e2eRoot, 'logs', 'server.out.log'), 'a');
  const err2Fd = fs.openSync(path.join(e2eRoot, 'logs', 'server.err.log'), 'a');
  isoProc2 = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(ISO_E2E_PORT), LANSHELF_DATA: path.join(e2eRoot, 'data'), LANSHELF_CACHE: path.join(e2eRoot, 'cache'),
      LANSHELF_LOG_DIR: path.join(e2eRoot, 'logs'), LOCALAPPDATA: isoLocal2, BROWSE_ROOT: isoBrowse, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1' },
    stdio: ['ignore', out2Fd, err2Fd],
  });
  let up2 = false;
  for (let i = 0; i < 60 && !up2; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try { const r = await fetch(ISO_E2E_BASE, { method: 'HEAD', signal: AbortSignal.timeout(1000) }); up2 = r.status < 500; } catch (_) { up2 = false; }
  }
  if (!up2) { say('\n!! 隔离 e2e 实例没起来: ' + ISO_E2E_BASE); stopIso(); log.end(); process.exit(1); }
  say('隔离 e2e 实例  ' + ISO_E2E_BASE + ' (带共享根夹具)');
}

const run = (s) => new Promise((resolve) => {
  const t0 = Date.now();
  const env = { ...process.env };
  const suiteBase = (ISO && s.id === 'e2e') ? ISO_E2E_BASE : BASE;
  if (s.base || ISO) {
    env.BASE = suiteBase;
    env.SB_BASE = suiteBase.replace(/\/$/, '');
    env.P1_BASE = suiteBase;
  }
  if (ISO && s.id === 'setcheck') env.LANSHELF_LOG_DIR = isoLogs;
  if (ISO && s.id === 'p1check') env.P1_LOG_DIR = isoLogs;
  if (ISO) env.LOCALAPPDATA = (s.id === 'e2e') ? isoLocal2 : isoLocal;   // 子套件读本机令牌也用隔离实例的临时目录, 不碰真实的
  say('\n--- ' + s.id + ' (' + s.note + ') ' + '-'.repeat(Math.max(4, 46 - s.id.length - s.note.length)));
  let buf = '';
  // 闸 2: stdio 显式写 'pipe'. 原来靠 spawn 的默认值(也是 pipe), 意图不明确 --
  // 有人以为"默认就是继承终端", 于是改成 'inherit' 后子进程输出会绕过本脚本,
  // 既不进日志也不做 OK 行过滤, 表现是"日志里少了一大段".
  const child = spawn(process.execPath, [path.join(DIR, s.file)], { cwd: ROOT, env, stdio: 'pipe' });
  let timedOut = false;
  let settled = false;
  const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TIMEOUT);
  /* 闸 3: exit 兜底. close 与 exit 的区别是 close 要等**所有 stdio 管道关闭**;
     套件起过 Chrome 或常驻子服务时, 孙进程可能短暂持有那两根管道, close 就会迟到几秒
     到几分钟. 早先那版只在 close 里 resolve, 于是"子进程明明已经退出, 本脚本还在等".
     exit 一到就先放行 (给 close 100ms 机会把最后一段输出吐干净), 超时则强制 resolve.
     正常路径下 close 先到, settled 已是 true, 这里的定时器自己清掉, 不重复 resolve. */
  const finish = (code) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolve({ id: s.id, code: timedOut ? 'timeout' : code, ms: Date.now() - t0, buf });
  };
  const pipe = (d) => {
    const t = d.toString();
    buf += t;
    log.write(t);
    for (const line of t.split('\n')) {
      if (!line.trim()) continue;
      if (/^\s+OK\s\s/.test(line)) continue;
      if (/^\s+ok\s\s/i.test(line)) continue;
      console.log(line);
    }
  };
  child.stdout.on('data', pipe);
  child.stderr.on('data', pipe);
  child.on('error', (e) => { buf += '\n[spawn error] ' + e.message; finish(-1); });
  child.on('exit', (code) => { setTimeout(() => finish(code), 100).unref(); });
  child.on('close', (code) => finish(code));
});

/* 结果分类 (Q-09 第 3 步最小子集):
   - failed: 退出码非 0 / 超时 / 基线违规超限.
   - skipped: 退出码 0, 输出含显式 SKIP 行, 且没有执行摘要与断言结果行.
     现有整支跳过形态: 行首 "SKIP: ..." / "[skip] ..." (NODE_TEST_CONTEXT 守卫,
     admui/synclive 缺 LAN, channels 缺 ffmpeg, p1check 缺 LS_PASS 或 CDP).
     部分跳过形态 (refusecard 缺 Chrome 仍跑服务端断言, gracetailcheck,
     mobmenu 单项 [skip], sbprobe2 夹具项 [SKIP]) 都带 通过/失败 摘要,
     不判整支 skipped.
   - passed: 其余退出码 0 且基线满足的情况. */
const results = [];
for (const s of picked) {
  const r = await run(s);
  const c = classifySuite({ code: r.code, buf: r.buf, baseline: s.baseline });
  r.status = c.status;
  r.pass = c.pass;
  r.label = c.label;
  r.reason = c.reason;
  r.skipLine = c.skipLine;
  r.assertions = c.assertions;
  r.bad = r.buf.split('\n').filter((l) => /^\s+XX\s|^\s+FAIL\s|^ERR\s/.test(l)).slice(0, 20);
  results.push(r);
  const tag = r.status === 'passed' ? '[ok] ' : r.status === 'skipped' ? '[skip] ' : '[XX] ';
  say(tag + s.id.padEnd(12) + r.label.padEnd(22) + dur(r.ms));
}

say('\n' + '='.repeat(64));
for (const r of results) {
  const tag = r.status === 'passed' ? '[ok] ' : r.status === 'skipped' ? '[skip] ' : '[XX] ';
  say(tag + r.id.padEnd(12) + r.label);
  if (r.status === 'skipped' && r.skipLine) say('       ' + r.skipLine);
  if (r.bad.length) r.bad.forEach((l) => say('       ' + l.trim()));
}
const passed = results.filter((r) => r.status === 'passed');
const failed = results.filter((r) => r.status === 'failed');
const skipped = results.filter((r) => r.status === 'skipped');
const total = results.reduce((a, r) => a + r.ms, 0);
say('='.repeat(64));
say('COUNTS selected=' + results.length + ' passed=' + passed.length
  + ' failed=' + failed.length + ' skipped=' + skipped.length);
say('SUMMARY ' + passed.length + '/' + results.length + ' 通过'
  + (failed.length ? ', 失败: ' + failed.map((r) => r.id).join(', ') : '')
  + (skipped.length ? ', 跳过: ' + skipped.length : '')
  + ', 总耗时 ' + dur(total));
say('日志 ' + logPath);
const jsonPath = path.join(outDir, 'check-' + stamp + '.json');
try {
  const payload = {
    startedAt: new Date(startedAtMs).toISOString(),
    durationMs: Date.now() - startedAtMs,
    mode: ISO ? 'iso' : 'default',
    tier: TIER || 'default',
    base: BASE,
    registered: SUITES.length,
    excluded: SUITES.filter((s) => !wanted.includes(s.id)).map((s) => ({
      id: s.id,
      reason: s.groupOnly ? 'groupOnly' : (s.device ? 'device' : (s.shape ? 'shape' : 'not-selected')),
    })),
    selected: results.length,
    passed: passed.length,
    failed: failed.length,
    skipped: skipped.length,
    counts: { selected: results.length, passed: passed.length, failed: failed.length, skipped: skipped.length },
    totalMs: total,
    log: logPath,
    results: results.map((r) => ({
      id: r.id,
      status: r.status,
      reason: r.reason,
      exitCode: r.code,
      ms: r.ms,
      label: r.label,
      skipLine: r.skipLine,
      assertions: r.assertions,
      bad: r.bad,
    })),
  };
  fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  say('JSON ' + jsonPath);
} catch (e) {
  say('JSON 写入失败: ' + e.message);
}

await stopIsoAndCleanup(failed.length === 0);
log.end();
process.exit(failed.length ? 1 : 0);
