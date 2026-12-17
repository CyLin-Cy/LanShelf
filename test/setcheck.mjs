/* 设置页(管理分区)检查 (2026-10-21): 把托盘那 15 个窗口搬到网页之后, 用 headless Chrome
   把九个分区逐个打开(字幕样式 / 共享文件夹 / 用户与账号 / 封面图 / 缓存 / 视频播放 /
   搜索与索引 / 运行日志 / 管理员与远程访问), 断言"每个分区都渲染出了东西 / 没有 JS 异常 /
   没有落进 403 或读取中", 并抓桌面 + 手机两张图.

   为什么必须有这一支: 这几个分区的数据全部来自服务端, 而它们**只在运行时才知道**渲染成
   什么样(空清单 / 没装 sharp / 手机只读 / 接口 403). 静态读代码看不出任何问题, 而这里
   任何一句断言挂了都对应一个用户会直接看到的空白页.

   ⚠ 全程**不写任何配置**: 只读 /api/config, /api/thumbcache, /api/searchcfg, /api/log,
     /api/browse, 不点任何"保存 / 删除 / 重建". 所以它可以对着正在使用的实例跑
     (缓存页那几条会点一次[保存]与[清除] -- 但都在弹出的确认框里点[取消], 取消那条路
      只回填输入框, 不发写请求; 状态也是客户端注入的, 服务器一个字段都不会变).
     (但默认仍指向 8799, 免得和 8787 那个真实实例抢 CPU).

   用法:
     node test/setcheck.mjs                     # 默认 http://127.0.0.1:8799/
     BASE=http://127.0.0.1:8787/ node test/setcheck.mjs
   产物: %TEMP%\lanshelf-set\*.png
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'setcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8799/';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9334);
const UA_PHONE = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-set');

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-set-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

/* ---------------- 动作覆盖率对账(2026-10-27) ----------------
   为什么要有这一层: 缓存页那三个折叠面板曾经"点了没反应" -- 开合逻辑只写在 spOnCover 里,
   而这一页走的是 spOnCache, data-a="acc" 一路落到函数末尾被丢掉. 它不报错, 只是不动,
   所以"没有 JS 异常"和"面板都存在"这两类断言全都放它过去了.
   这里把两个方向对起来:
     渲染出什么 -- 从**真实 DOM** 读(模板拼出来的动作名也读得到, 不靠正则猜),
     谁负责处理 -- 从源码里读那个处理器的函数体(a === 'x' / a.startsWith('x')).
   任何"渲染了但这个容器对应的处理器不认识"的动作都算失败.
   ⚠ 这只能证明"有分支", 不能证明"分支写对了". 但它挡的正是最高频的那种漏:
     加了颗按钮, 忘了在对应的处理器里接.
   ⚠ 必须按**容器**对账, 不能全局: acc 在 spOnCover 里是有人接的, 全局对账会通过,
     而缓存页当时就是坏的. */
/* 样式表在 2026-12-10 从 index.html 抽到了 public/app.css.

   ---- 为什么这里要分成两份文本 ----
   本文件有两类断言, 它们要读的载体不同:
     ① 结构 / 代码类 (282 处里的 266 处): 查 HTML 结构 (`data-a="..."`), 函数定义,
        JS 里的字符串. 这些**必须**读 index.html -- 它们钉的是那个文件的内容.
     ② 样式规则类 (16 处): 查 CSS 规则片段 (`\.sp-prev video{[^}]*object-fit:cover`).
        这些规则现在在 app.css 里.
   所以: `HTML_SRC` 保持原义 (整个 index.html), 另加 `CSS_SRC` (整个 app.css).
   **不要**把两者拼成一个 `HTML_SRC` -- 那样 ① 类断言会在 app.css 里误命中,
   变成"规则在别处也算过", 判据就松了.

   读不到 app.css 时 `CSS_SRC` 为空串, 那 16 条样式断言会明确失败 --
   这正是要的效果: 载体文件缺失是必须修的, 不该静默通过. */
const HTML_SRC = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
/* T-20261216-29: 纯工具函数迁到 public/sp-util.js 后, 下面两条静态字面断言的目标串只在新文件里.
   单独读 UTIL_SRC, 不拼进 HTML_SRC (文件头 76-78 行的理由同样适用: 拼接会让 1 类断言在别处误命中).
   判定口径: 旧串在两源中都不能出现; 目标串至少在任一源出现一次. */
let UTIL_SRC = '';
try {
  UTIL_SRC = fs.readFileSync(new URL('../public/sp-util.js', import.meta.url), 'utf8');
} catch (_) { UTIL_SRC = ''; }
let CSS_SRC = '';
try {
  CSS_SRC = fs.readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
} catch (_) { CSS_SRC = ''; }
/* 容器 id -> 处理器名: 直接读点击委托那张表, 不手工维护第二份 */
const BOUND = (() => {
  const m = {};
  for (const x of HTML_SRC.matchAll(/\['(sp[A-Za-z]+Body)',\s*(spOn[A-Za-z]+)\]/g)) m[x[1]] = x[2];
  return m;
})();
/* 顶层函数的收尾大括号在列 0(本仓的格式约定), 拿它切函数体.
   找不到就返回空串 -> 覆盖集为空 -> 该容器的所有动作都会被报出来, 不会静默通过. */
function fnBodyOf(name) {
  const i = HTML_SRC.indexOf('function ' + name + '(');
  if (i < 0) return '';
  const j = HTML_SRC.indexOf('\n}', i);
  return j < 0 ? HTML_SRC.slice(i) : HTML_SRC.slice(i, j);
}
const COVER = {};
function coverOf(name) {
  if (COVER[name]) return COVER[name];
  const body = fnBodyOf(name);
  const exact = new Set();
  const pref = [];
  for (const m of body.matchAll(/\ba === '([a-z0-9-]+)'/g)) exact.add(m[1]);
  /* 2026-11-12 补: 产品里有一部分分支写成 b.dataset['a'] === 'x' 而不是 a === 'x'
     (写 .a 点号形式会被 tierlint 的权限对账误判成"权限分支", 见 index.html 里那句注释).
     覆盖率检查只认前一种写法的话, 这些键会被判成"没人接", 实际是接了的 --
     实测 au-follow 就是这么假红的. 这里补上 dataset 两种拼法, 只加识别面, 不放松判定:
     仍然是"同一个处理器函数里出现了这个字面量". */
  for (const m of body.matchAll(/(?:dataset\[['"]a['"]\]|dataset\.a) === '([a-z0-9-]+)'/g)) exact.add(m[1]);
  for (const m of body.matchAll(/\ba\.startsWith\('([a-z0-9-]+)'\)/g)) pref.push(m[1]);
  COVER[name] = { exact, pref, found: !!body };
  return COVER[name];
}
const coversAct = (c, x) => c.exact.has(x) || c.pref.some((p) => x.startsWith(p));
/* 标题行里的批量开合(2026-11-12): 那颗[全部展开/收起]长在 #spXxxBody **之外**(与 body
   是兄弟), 处理器是 document 级的一次委托, 不归任何 spOnXxx 管 -- 于是"按容器对账"必然
   把它报成没人接. 这里不直接放过: 先确认源码里那段委托与它的落点函数都在, 验不到就照旧
   报出来. 放过的只是"归属", 不是"有没有人接". */
const ACC_ALL_HANDLED = /closest\('\[data-a="acc-all-toggle"\]'\)/.test(HTML_SRC)
  && /function spAccToggleAll\(/.test(HTML_SRC)
  && /function spAccSyncReset\(/.test(HTML_SRC);
function orphansOf(bodyId, acts) {
  const name = BOUND[bodyId];
  /* 没有登记处理器 = 这一页的点击根本不会有人接(旧位置那种只读面板除外, 它没有动作) */
  if (!name) return ['(容器 ' + bodyId + ' 没有登记处理器)'];
  const c = coverOf(name);
  return acts.filter((x) => {
    if (!coversAct(c, x)) {
      if (x === 'acc-all-toggle') return !ACC_ALL_HANDLED;
      return true;
    }
    return false;
  });
}

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};

/* 补种脚本(2026-11-01 晚, 用前现定义 -- 这套测试中途 reload 过一次页面, window 上的函数会没):
   实例 folders 被清空时, "至少有一个共享根"那几条断言(含 进入 / 进目录层铺 8 块骨架 /
   行按钮)全失去前提, 报出来却是"页面异常", 要翻半天日志才明白是数据没了.
   规矩照旧: 数据客户端注入, 服务端一个字节不写 -- 只往 SP.cfg.folders 补一个指向 dataDir
   的合成根. 有真数据时一个字不动(函数自己判 length). */
const SEED_SRC = `window.__lsSeedRoot = async function(){
  var f = (SP.cfg && SP.cfg.folders) || [];
  if (f.length) return JSON.stringify({ seeded: false, n: f.length });
  var cfg = await (await fetch('/api/config')).json();
  /* 补种根必须**有子目录**, 因为下面要验"进目录层铺 8 块骨架"与"格子自己算一条规则".
     2026-12-13: dataDir 从程序目录根变成程序目录下的 config/ 子目录, 而 config/ 里
     只有十份 json/key, 一个子目录都没有 -- 于是补种出来的根进不去, 骨架铺不出来,
     三条断言报"页面异常"而真因是数据形状变了. 所以取 dataDir 的父目录: 那是程序目录,
     里面必有 public/ tools/ 等子目录. 仍然只改界面内存, 服务端一个字节不写. */
  var p = String(cfg.dataDir || '').replace(/[\\\\/]+$/, '');
  if (!p) return JSON.stringify({ seeded: false, n: 0, why: 'no-dataDir' });
  p = p.replace(/[\\\\/][^\\\\/]+$/, '');
  if (!p) return JSON.stringify({ seeded: false, n: 0, why: 'no-parent' });
  SP.cfg.folders.push({ name: '(测试补种) LanShelf', path: p });
  spRenderFolders();
  return JSON.stringify({ seeded: true, path: p, n: SP.cfg.folders.length });
};`;

try {
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };
  /* 总线冻结 helper (2026-11-19 统一架构): 注入式断言段用假 SP 状态, 总线心跳的
     定时 apply 会在 await 窗口内用服务端真值覆盖假状态造成 flaky. 每次页面加载后
     调 freezeSync 冻结总线 (spSyncRun 入口 gate 后早退, 不发请求不写回); 断言段结束
     成对 unfreezeSync 解冻. 冻结只停总线调度, 不影响手动 render / 注入 / 事件驱动. */
  const freezeSync = () => EV(
    'if(typeof SP!=="undefined" && SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs){var s=SyncBus.specs[k];if(s.mode!=="stream")s.frozen=true;}}1');
  const unfreezeSync = () => EV(
    'if(typeof SP!=="undefined" && SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs)SyncBus.specs[k].frozen=false;}1');
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    const p = path.join(OUT, name + '.png');
    fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'));
    return p;
  };
  const setView = (w, h, dsf, mobile, ua) => (async () => {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
    if (ua) await cmd('Emulation.setUserAgentOverride', { userAgent: ua });
    else await cmd('Emulation.setUserAgentOverride', { userAgent: '' });
  })();

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  // 尽早挂错误收集: 页面自己抛的 / 未处理的 Promise 拒绝都要被记下来
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  await setView(1280, 900, 1, false, null);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2500);

  const ready = await EV('JSON.stringify({ has: typeof openSetPage === "function", nav: !!document.getElementById("spNav") })');  ok(/"has":true/.test(ready) && /"nav":true/.test(ready), '页面就绪 + 设置页骨架存在', ready);

  // 用和按钮同一条路径打开(openSetPage 就是 #setBtn / ☰ 里那一项调的函数)
  await EV('openSetPage(document.body)');
  await sleep(1200);
  ok(await EV('document.getElementById("setPage").classList.contains("show")'), '设置页已打开');
  /* 兜底补种(2026-11-01 晚): 共享文件夹那几条断言("含 进入" / 进目录层铺 8 块骨架 /
     行里的按钮)都假设实例里**至少有一个共享根**, 而用户真机测试时会把 folders 清空.
     清了之后失败的是这几条, 报出来的却是"页面异常", 看日志要翻半天才明白是数据没了.
     规矩照旧: 数据客户端注入, 服务端一个字节不写 -- 只往 SP.cfg.folders 里补一个
     指向 dataDir 的合成根(界面内存里的), 有真数据时一个字不动.
     ⚠ 做成页面函数而不是只跑一次: 切分区会重新拉配置, SP.cfg 整个被换掉, 补种跟着丢;
     所以每次要读共享文件夹之前都得再调一次(见下面 SECS 循环与骨架段). */
  await EV(SEED_SRC);
  const seed = JSON.parse(await EV('__lsSeedRoot()') || '{}');
  if (seed.seeded) console.log('  !! 实例 folders 为空, 已客户端补种一个合成根: ' + seed.path);
  // 分区内容宽度: 普通分区仍是 .sp-sec{max-width:620px}; 字幕样式/封面图在 >=1180 走两栏, 不受它约束
  // (见 index.html 里两段 min-width:1180 的注释). 所以这里量"用户与账号"这个普通分区 --
  // 它默认是 hidden, 先临时揭开量完再藏回去. 隐藏的节点量出来是 0, 不能直接量.
  const vp = JSON.parse(await EV(`JSON.stringify((function(){
    var u = document.getElementById('spUsers'); var was = u.hidden; u.hidden = false;
    var w = Math.round(u.getBoundingClientRect().width); u.hidden = was;
    return { w: innerWidth, sec: w };})())`) || '{}');
  ok(vp.sec >= 300 && vp.sec <= 620, '普通分区内容宽度仍在 620 以内(字幕样式/封面图 >=1180 两栏例外)', 'w=' + vp.sec + ' 视口=' + vp.w);
  ok(await EV('(async function(){ try { var r = await fetch("/api/config?full=1"); return r.ok; } catch (e) { return false; } })()'),
    '/api/config?full=1 通过(本机同源放行生效)');

  const SECS = [
    ['folders', '共享文件夹', ['添加文件夹', '进入']],
    ['users', '用户与账号', ['账号']],
    ['thumb', '封面图', ['文件夹封面', '图片封面', '浏览图源', '视频封面']],
    // 2026-10-27: 缓存页重写成四面板, "清理"这个字面跟着旧版走了 -- 现在是三块(旧位置
    // 面板只在登记了遗留缓存时才画, 新装没有, 所以不能列进 musts).
    ['cache', '缓存与清理', ['缓存', '占用与清理', '自动清理']],
    ['play', '视频播放', ['FFmpeg', '转码器', '转换队列']],
    ['search', '搜索与索引', ['索引文件', '重建索引']],
    ['log', '运行日志', ['来源']],
  ];
  for (const [sec, title, musts] of SECS) {
    await EV(`document.querySelector('#spNav [data-sec="${sec}"]').click()`);
    await sleep(sec === 'search' ? 1800 : 900);
    // 切分区可能重新拉配置(见上面 __lsSeedRoot 的注释): 读共享文件夹前再补一次种
    if (sec === 'folders') { await EV(SEED_SRC); await EV('__lsSeedRoot()'); await sleep(300); }
    const info = await EV(`(function(){
      var el=document.getElementById('${'sp' + sec[0].toUpperCase() + sec.slice(1)}');
      var body=el?el.querySelector('div[id$="Body"]'):null;
      if(!body) return JSON.stringify({err:'没有 Body 容器'});
      // 读**整个分区**而不是只有 Body: [添加文件夹...] 2026-10-23 挪到了标题行(#spFoldersAdd),
      // 它不在 Body 里. 按钮计数仍只看 Body(那里才是列表自己的按钮).
      var t=el.innerText||'';
      /* acts: 这一页**真的渲染出来**的动作名(去重). 模板拼出来的(比如 row() 里的
         clear-play)也在这份里, 这正是正则读源码做不到的那一半. */
      var acts = [].slice.call(el.querySelectorAll('[data-a]'))
        .map(function(x){ return x.dataset.a; })
        .filter(function(v, i, arr){ return v && arr.indexOf(v) === i; });
      return JSON.stringify({len:t.length, txt:t.slice(0,400), all:t.slice(0,6000), btns:body.querySelectorAll('button').length,
        hidden:el.hidden, err:/读不到|请求失败|HTTP 403|只允许/.test(t), bodyId:body.id, acts:acts});
    })()`);
    const d = JSON.parse(info || '{}');
    ok(!d.hidden, title + ': 分区已显示');
    ok(d.len > 10 && !/读取中/.test(d.txt || ''), title + ': 内容已渲染', (d.txt || '').slice(0, 80));
    ok(!d.err, title + ': 没有鉴权/读取错误', (d.txt || '').slice(0, 120));
    // ⚠ 断言必须查**全文**: 前面的 txt 只截 400 字用于打日志, 拿它来查会让靠后的标题
    //   (比如缩略图分区第三段的"清理")永远查不到, 表现为"明明渲染了却报失败".
    for (const m of musts) ok((d.all || '').indexOf(m) >= 0, title + ': 含"' + m + '"');
    /* 每个渲染出来的动作都要有对应的处理分支(见上面 done 的说明) */
    const orph = orphansOf(d.bodyId || '', d.acts || []);
    ok(orph.length === 0, title + ': 每个动作都接上了(' + (d.acts || []).length + ' 个)',
      '没人接: ' + orph.join(', '));
    // 每个分区都留一张图: 排版问题(控件挤成两字宽 / 长路径顶出横向滚动)只有看图才发现
    await shot('desktop-' + sec);
  }
  /* 导航名(2026-10-30 用户点单): 缓存分区页名"缓存与清理" -- 面板标题改"缓存"后页名不能再同词,
     且与用户与账号/搜索与索引同款 X与Y 构词. */
  /* 2026-11-02 侧栏改卡片磁贴后, 按钮里多了图标和副标题, button.textContent 变成
     "缓存与清理占用 / 清理"; 取名字要看 .nvl 那一层. */
  ok((await EV(`document.querySelector('#spNav [data-sec="cache"] .nvl').textContent`)) === '缓存与清理',
    '设置页: 缓存分区导航是"缓存与清理"');
  /* 侧栏 hover 的源码级钉子(2026-11-02): hover 带了 :not(:disabled) 后优先级(0,3,1)
     高于选中规则(0,2,1), 不排除当前分区的话, 刚点完后鼠标还停在上面时图标是 hover 灰,
     移开鼠标蓝底才浮出来(与样板 mockup-sp-nav.html 的"即点即蓝"相反).
     行为断言没法在 JS click 里做(:hover 要真鼠标), 这里钉字面: 三条 hover 规则
     必须都带 :not([aria-current="true"]) 排除当前分区. */
  ok((CSS_SRC.match(/\.sp-nav button:hover:not\(:disabled\):not\(\[aria-current="true"\]\)/g) || []).length >= 3
    && (CSS_SRC.match(/\.sp-nav button:focus-visible:not\(:disabled\):not\(\[aria-current="true"\]\)/g) || []).length >= 1,
    '设置页: 侧栏 hover/focus 规则排除当前分区(即点即蓝, 不被 hover 灰压住)');
  /* 置灰的色相(2026-11-02 二改): 不许因容器不同长出两种样子 -- 旧况是 .acts 里的[清除]
     红字红边, .sp-foot 里的[删除索引]灰字红边. 一度统一成中性灰, 用户看过否掉了(一排
     [清除]全灰, 与普通键无差别), 定案是"只压亮度不改色相": lv3 置灰仍是淡红.
     行为层面两个状态都真实出现(空桶[清除] / 无索引[删除索引]), 但要在真页面里量计算样式
     得造两个分区状态, 字面钉住更稳: 少了那条 (0,3,0) 的规则, 或漏了 hover 变体
     ((0,3,1), 挡 .sp-foot button:disabled:hover 的灰字), 置灰的 lv3 就会变回灰. */
  ok(/\.sp-btn:disabled\{opacity:\.45;cursor:default;color:var\(--fg3\);border-color:var\(--line\)\}/.test(CSS_SRC)
    && /\.sp-btn\.lv3:disabled,\.sp-btn\.lv3:disabled:hover,\.sp-btn\.lv3:disabled:focus-visible\{[^}]*color:#c0392b[^}]*opacity:\.45\}/.test(CSS_SRC),
    '设置页: 置灰只压亮度 -- lv3 保留淡红字/淡红框, 不随容器变灰');
  /* 页头(CC52): h2 与导航同词(全项目六页皆然). lead 那句四类缓存说明
     2026-11-02 用户点单撤了(分区说明文案全线下线), h2 之外只验 lead 不存在. */
  const ckHd = JSON.parse(await EV(`(function(){
    var s = document.getElementById('spCache');
    return JSON.stringify({ h2: (s.querySelector('h2') || {}).textContent || '',
      lead: (s.querySelector('.sp-lead') || {}).textContent || '' }); })()`) || '{}');
  ok(ckHd.h2 === '缓存与清理' && !ckHd.lead,
    '设置页: 缓存分区页头 h2 与导航同词, 分区说明已撤(无 lead)',
    JSON.stringify(ckHd));

  /* 缓存页结构(2026-10-27 加): 这一页整段重写过(缓存位置可编辑 + 四行占用 + 细粒度自动清理),
     只靠"含某个字"抓不到结构错位 -- 面板顺序, 四行卡的名字, 四个 chip 与四行是否同名同序,
     保留期数字框与 [关|开] 是否成列, 都要逐项点名. */
  await EV(`document.querySelector('#spNav [data-sec="cache"]').click()`);
  await sleep(900);
  const ckRaw = await EV(`(async function(){
    var b = document.getElementById('spCacheBody');
    var R = function(el){ var r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)]; };
    /* seg 必须限定在"自动清理"那块面板里取(2026-12-13): 缓存页现在不止一个 .sp-seg --
       新增的"视频缓存上限"面板也有一颗三档 seg(它是 width:auto, 按内容撑到 155px).
       原来写 b.querySelector('.sp-seg') 取 DOM 里第一个, 面板顺序一改就取错对象,
       报出来的却是"保留期与开关不同宽", 指向完全无关的地方.
       这条断言的本意是"同一块面板里两颗控件成列", 所以两边都按 auto 面板限定. */
    var autoPanel = b.querySelector('.acc[data-acc="auto"]');
    /* Q3 四细分: 旧的 [关|开] 分段与单颗保留期框都没了, 换成四张卡.
       seg / keep 两个局部变量已删; 卡片形态在下面 cardMeta 那一段按卡量. */
    var q = b.querySelector('[data-a="keepq"]');
    var out = {
      /* wico 自 2026-11-13 起恒在(显隐交给 acc-warn), 所以不能再拿 :first-child 当标题 --
         那会取到空图标 span, 每块面板都变成 ''. 明确排掉图标与箭头两个无文字 span. */
      titles: [].map.call(b.querySelectorAll('.acc > .hd > span:not(.wico):not(.tri)'), function(s){ return s.textContent; }),
      rows: [].map.call(b.querySelectorAll('.sp-card .sp-item .nm'), function(n){ return n.textContent; }),
      /* chip 自 2026-10-28 起本身是 button(里面只有 <i class="cb"> 无文字), 名字就在自己身上;
         原来读 parentNode 是因为它曾是 label 的文本. */
      acts: [].map.call(b.querySelectorAll('[data-a]'), function(x){ return x.dataset.a; }),
      /* Q3 四细分: 四张卡的名字, 与占用面板四行同名同序 (替代原来的 chips). */
      cards: [].map.call(b.querySelectorAll('#spCacheBody .q3cd .q3cd-n'), function(n){ return n.textContent; }),
      dir: (document.getElementById('spCacheDir')||{}).value,
      effective: (SP.thumb||{}).effectiveDir,
      sub: !!b.querySelector('.sp-sub'),
      /* CC53(2026-10-30): 三处来源行统一"来源 · X"间隔点格式, 缓存这处抓正文逐字断前缀. */
      subTxt: (b.querySelector('.sp-sub') || {}).textContent || '',
      last: (b.querySelector('.auto-out .grow')||{}).textContent || '',
      nextLine: !!b.querySelector('.auto-out .sp-note'),
      qOpen: null, qAria: null, qClosed: null };
    if (q) {
      q.click(); await new Promise(function(r){ setTimeout(r, 80); });
      var qp = document.getElementById('spKeepQ');
      out.qOpen = qp ? !qp.hidden : null;
      out.qAria = q.getAttribute('aria-expanded');
      q.click(); await new Promise(function(r){ setTimeout(r, 80); });
      out.qClosed = qp ? qp.hidden : null;
    }
    return JSON.stringify(out);
  })()`);
  const ck = JSON.parse(ckRaw || '{}');
  /* prev 面板是条件渲染的(登记了遗留缓存才画; 2026-10-30 实测: 真实例把缓存切到别的盘后
     prev 面板出现), 所以这里只锚"必有"与"顺序", prev 出现与否都算对.
     2026-11-13: 告警图标改成恒在 DOM, 原来用"第一个 span 是空串"识别 warn 面板的写法作废,
     标题改由 span:not(.wico):not(.tri) 取, 因此第 4 块出现时它的标题是真文字, 不再断言空串.
     2026-12-13: 加了一块"视频缓存上限"(Q1 第 15 版), 排在"占用与清理"之后 --
     它要挂自己的告警三角, 必须有独立的 .hd, 所以独立成面板而不是嵌进占用与清理.
     断言改成"首块缓存 / 尾两块 占用与清理 + 视频缓存上限 + 自动清理", 中间那块 prev
     仍是可选的, 这样两个方向都钉得住(少一块 / 多一块无关面板都会红). */
  ok(!!ck.titles && ck.titles[0] === '缓存'
    && ck.titles.slice(-3).join('|') === '占用与清理|视频缓存上限|自动清理'
    && (ck.titles.length === 4 || ck.titles.length === 5),
    '缓存页: 面板依次是 缓存 / [失效的缓存位置] / 占用与清理 / 视频缓存上限 / 自动清理(prev 条件渲染)',
    JSON.stringify(ck.titles));
  ok(JSON.stringify(ck.rows) === JSON.stringify(['图片封面', '视频封面', '字幕缓存', '视频缓存']),
    '缓存页: 占用卡四行(顺序与自动清理那四项一致)', JSON.stringify(ck.rows));
  /* Q3 四细分 (2026-12-14): 四颗 chip 换成四张卡里的拨杆, 旧的 [关|开] 分段与
     保留期数字框合并进卡片. 三条断言改写成按卡片取:
       .q3cd-n      类别名 (与占用面板四行同名同序)
       .q3sw        拨杆 (role=switch + aria-checked)
       .q3num       数值框
       .q3seg       单位分段 [日|月] */
  ok(JSON.stringify(ck.cards) === JSON.stringify(['图片封面', '视频封面', '字幕缓存', '视频缓存']),
    '缓存页: 四张卡的名字与占用面板四行同名同序', JSON.stringify(ck.cards));
  const cardMeta = JSON.parse(await EV(`(async function(){
    var cards = [].slice.call(document.querySelectorAll('#spCacheBody .q3cd'));
    var srv = await (await fetch('/api/thumbcache?cfg=1')).json();
    var keys = ['thumb','cover','sub','play'];
    return JSON.stringify({
      n: cards.length,
      names: cards.map(function(c){ return c.querySelector('.q3cd-n').textContent; }),
      /* 拨杆: role=switch + aria-checked 与服务端 on 一致 */
      swRole: cards.map(function(c){ return c.querySelector('.q3sw').getAttribute('role'); }).join(','),
      swChecked: cards.map(function(c){
        return String(c.querySelector('.q3sw').getAttribute('aria-checked') === 'true'); }).join(','),
      srvOn: keys.map(function(k){ return String(!!(srv.auto && srv.auto[k] && srv.auto[k].on)); }).join(','),
      /* 单位分段: 每张卡两颗按钮, 各带 data-v=day|month */
      segN: cards.map(function(c){ return c.querySelectorAll('.q3seg button').length; }).join(','),
      segVals: cards.map(function(c){
        return [].map.call(c.querySelectorAll('.q3seg button'), function(b){
          return b.dataset.v; }).join('|'); }).join(','),
      /* 关着的卡: 数值遮成 "-" 且 readonly */
      masked: cards.map(function(c){
        var i = c.querySelector('.q3num');
        return (i.value === '-' && i.readOnly) ? '1' : '0'; }).join(','),
      offCards: cards.map(function(c){ return c.classList.contains('off') ? '1' : '0'; }).join(','),
    });
  })()`) || '{}');
  ok(cardMeta.n === 4, '缓存页: 四张卡都在', String(cardMeta.n));
  ok(cardMeta.swRole === 'switch,switch,switch,switch',
    '缓存页: 四颗拨杆都是 role=switch', cardMeta.swRole);
  ok(cardMeta.swChecked === cardMeta.srvOn,
    '缓存页: 拨杆 aria-checked 反映服务端四类的 on', cardMeta.swChecked + ' vs ' + cardMeta.srvOn);
  ok(cardMeta.segN === '2,2,2,2' && cardMeta.segVals === 'day|month,day|month,day|month,day|month',
    '缓存页: 每张卡的单位分段是 [日|月] 两档', cardMeta.segN + ' / ' + cardMeta.segVals);
  ok(cardMeta.masked === cardMeta.offCards,
    '缓存页: 关着的卡数值遮成 "-" 且 readonly', cardMeta.masked + ' vs ' + cardMeta.offCards);

  /* 动作表: chip 与旧分段撤了, 但它们各自的动作名还在别的控件上 --
     keepq 现在挂在"保留期"那一行的 ? 上, 其余是路径框/清除按钮. */
  for (const act of ['cache-copy', 'cache-pick', 'cache-save', 'cache-reset',
    'clear-all', 'clear-img', 'clear-cover', 'clear-sub', 'clear-play', 'keepq']) {
    ok((ck.acts || []).indexOf(act) >= 0, '缓存页: 有动作 ' + act);
  }
  /* Q3 四细分: 旧的"保留期数字框与 [关|开] 分段等宽"那条作废 --
     两者都不在原来那两行了, 现在每张卡里数值框与 [日|月] 分段等宽 (79).
     断言改成按卡量. */
  const segW = JSON.parse(await EV(`(function(){
    var cards = [].slice.call(document.querySelectorAll('#spCacheBody .q3cd'));
    return JSON.stringify(cards.map(function(c){
      var n = c.querySelector('.q3num').getBoundingClientRect();
      var s = c.querySelector('.q3seg').getBoundingClientRect();
      return [Math.round(n.width), Math.round(n.height),
              Math.round(s.width), Math.round(s.height)];
    }));
  })()`) || '[]');
  ok(segW.length === 4 && segW.every((x) => x[0] === x[2] && x[1] === x[3]),
    '缓存页: 每张卡的数值框与 [日|月] 分段同宽同高', JSON.stringify(segW));
  ok(!!ck.dir && ck.dir === ck.effective, '缓存页: 路径框里是当前生效目录', ck.dir);
  ok(ck.sub === true, '缓存页: 来源是值下方的附注(.sp-sub)');
  ok(/^来源 · /.test(ck.subTxt || ''),
    '缓存页: 来源行是"来源 · X"间隔点格式(三处统一)', ck.subTxt);
  ok(/四类全部关闭/.test(ck.last || ''), '缓存页: 自动清理默认关(显"四类全部关闭, 未执行自动清理")', (ck.last || '').slice(0, 40));
  ok(ck.nextLine === false, '缓存页: 关着时不画"下次检查"那一行');
  ok(ck.qOpen === true && ck.qAria === 'true' && ck.qClosed === true,
    '缓存页: ? 点开 / 再点收起, aria-expanded 跟着翻', JSON.stringify([ck.qOpen, ck.qAria, ck.qClosed]));

  /* 从这一簇开始才有 SP.thumb / SP.search 注入, 先冻结总线快照域, 防止心跳在 await 窗口内
     用服务端真值覆盖假状态. 首帧数据断言在上面, 必须保持未冻结. */
  await freezeSync();

  /* 交互与第三档(2026-10-27 补): 上一批只落了结构断言和"点开/收起", F 段点名的
     这几条(四项全不勾 / ? 的键盘 / 旧位置三态 / 两个确认框)当时只在临时脚本里跑过.
     ⚠ 全用**客户端注入**造状态(SP.thumb 是内存里那份), 不碰服务器; 两个对话框读完
       内容就点[取消] -- 取消那条路不发任何写请求, 所以仍然满足"不写配置".
     为什么注入: 临时实例的缓存目录是空的, 真实数据下 [清除] 是置灰的, 提示条也不会出现. */
  const ck2Raw = await EV(`(async function(){
    var b = document.getElementById('spCacheBody');
    var orig = JSON.parse(JSON.stringify(SP.thumb));
    var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
    var out = {};

    /* Q3 第 2 步: SP.thumb 的形状变了 -- auto 是四类对象, scope / keepUnit / keepValue
       不再挂在 SP.thumb 上. 这里造一个"四类全开但保留期同值"的夹具.
       原来那两条注入 (SP.thumb.auto = true / SP.thumb.scope = {...}) 已经无效:
       spAutoOn / spCacheAutoOutHtml 只读 auto, 写旧字段它们看不见. */
    var mkAuto = function(on, unit, value){ return {
      thumb:{on:on,unit:unit,value:value}, cover:{on:on,unit:unit,value:value},
      sub:{on:on,unit:unit,value:value}, play:{on:on,unit:unit,value:value} }; };

    // 1) 四类全关: 必须自己说清"什么都不会清"
    SP.thumb.auto = mkAuto(false, 'month', 1);
    spRenderCache();
    out.noScope = ((b.querySelector('.auto-out .grow')||{}).textContent || '').trim();
    out.noScopeNext = !!b.querySelector('.auto-out .sp-note');

    // 2) 四类开回来: 回到"报上次清理"
    SP.thumb.auto = mkAuto(true, 'month', 1);
    spRenderCache();
    out.hasScope = ((b.querySelector('.auto-out .grow')||{}).textContent || '').trim();

    /* "下次检查 约 N 小时后"(2026-10-27 对齐样板). 调度是"每 6 小时跑一趟", 不是定闹钟,
       实际落点有分钟级浮动 -- 写成"6 小时后"是把估算当承诺. */
    SP.thumb.nextCleanAt = Date.now() + 6 * 3600 * 1000;
    spRenderCache();
    out.nextTxt = ((b.querySelector('.auto-out .sp-note')||{}).textContent || '').trim();

    // 3) ? 圆点的键盘: Enter 开, Space 关(圆点是 i, 不会自己触发 click)
    var q = b.querySelector('[data-a="keepq"]');
    var qp = document.getElementById('spKeepQ');
    q.focus();
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(80);
    out.kbEnter = !qp.hidden;
    q.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await wait(80);
    out.kbSpace = qp.hidden;
    out.kbAria = q.getAttribute('aria-expanded');

    /* 假路径用正斜杠: 这一整段是模板串里的源码, 反斜杠要再转义一层才落到字符串里,
       写不对就变成 X: + 换页符 + ake(实测显示成 X:akecacheplay). 这里只验展示, 不参与路径运算. */
    // 5) 提醒窗口: 清空路径框点[保存] -> alertdialog, 焦点在[取消]; 取消后回填
    SP.thumb.effectiveDir = 'X:/fake/old';
    spRenderCache();
    var din = document.getElementById('spCacheDir');
    din.value = '';
    b.querySelector('[data-a="cache-save"]').click();
    await wait(240);
    var ask = document.getElementById('spAsk');
    var dlg = ask.querySelector('.sp-dlg');
    out.askOpen = !ask.hidden;
    // 2026-10-31 起壳的 h4(spAskTitle)里常驻等级徽标 spAskTier, 读标题要读纯文本槽
    // spAskTitleTxt -- 读 h4 全文会把 lv2+ 的"警告"一起算进标题(6 处断言一起挂).
    out.askTitle = (document.getElementById('spAskTitleTxt')||{}).textContent;
    out.askRole = dlg ? dlg.getAttribute('role') : '';
    out.askFocus = document.activeElement ? document.activeElement.id : '';
    var okb = document.getElementById('spAskOk');
    out.askRed = !!(okb && okb.classList && okb.classList.contains('danger-solid'));
    out.askRows = ask.querySelectorAll('.alert-cmp .v').length;
    out.askCur = (ask.querySelector('.alert-cmp .v.cur')||{}).textContent || '';
    /* 标题图标(2026-10-29): 用户截图指"左上的⚠标志" -- 原来是 border 实心三角(没感叹号,
       像播放键). 取 ::before 的 mask 与尺寸, 钉住"是 SVG 图形"这件事:
       改回 border 三角时 mask 会是 none 且宽 0, 这条就翻红. */
    var h4 = ask.querySelector('.sp-dlg.alert h4');
    var pb = h4 ? getComputedStyle(h4, '::before') : null;
    out.askIcoSvg = !!pb && /svg/.test(String(pb.maskImage || pb.webkitMaskImage || ''));
    out.askIcoW = pb ? parseFloat(pb.width) : 0;
    (document.getElementById('spAskCancel')||{click:function(){}}).click();
    await wait(220);
    out.askClosed = ask.hidden;
    out.refilled = (document.getElementById('spCacheDir')||{}).value;

    // 6) 清除确认框: 正文必须带量级(不是只有个数)
    SP.thumb.imgFiles = 214;
    SP.thumb.imgBytes = 1950000;
    spRenderCache();
    b.querySelector('[data-a="clear-img"]').click();
    await wait(240);
    var ask2 = document.getElementById('spAsk');
    out.delOpen = !ask2.hidden;
    out.delTitle = (document.getElementById('spAskTitleTxt')||{}).textContent;
    out.delBody = (document.getElementById('spAskForm')||{}).textContent || '';
    var dlg2 = ask2.querySelector('.sp-dlg');
    out.delRole = dlg2 ? dlg2.getAttribute('role') : '';
    var ok2 = document.getElementById('spAskOk');
    out.delRed = !!(ok2 && ok2.classList && ok2.classList.contains('danger-solid'));
    (document.getElementById('spAskCancel')||{click:function(){}}).click();
    await wait(220);

    // 7) 上次清理的"什么都没删到"分支: 6 小时一轮的常态, 不是边界
    SP.thumb.auto = true;
    SP.thumb.scope = { thumb: true, cover: true, sub: true, play: true };
    SP.thumb.lastClean = Date.now() - 3600e3;
    SP.thumb.lastCleanRemoved = 0;
    spRenderCache();
    out.lastEmpty = ((b.querySelector('.auto-out .grow')||{}).textContent || '').trim();
    SP.thumb.lastCleanRemoved = 128;
    SP.thumb.lastCleanFreed = 432000000;
    spRenderCache();
    out.lastCount = ((b.querySelector('.auto-out .grow')||{}).textContent || '').trim();

    // 8) [清除全部缓存] 必须在卡外, 且四类全 0 时置灰
    ['imgFiles','imgBytes','vidFiles','vidBytes','subFiles','subBytes','playFiles','playBytes']
      .forEach(function(k){ SP.thumb[k] = 0; });
    spRenderCache();
    var all = b.querySelector('[data-a="clear-all"]');
    out.allInCard = !!(all && all.closest && all.closest('.sp-card'));
    out.allDisabled = all ? all.disabled : null;
    SP.thumb.imgFiles = 3; SP.thumb.imgBytes = 6000;
    spRenderCache();
    out.allEnabled = (b.querySelector('[data-a="clear-all"]')||{}).disabled;

    // 9) 正在转封装: 确认框必须说"会被跳过", 否则用户点完看到数字没变会以为失败
    SP.thumb.convActive = 2;
    SP.thumb.playFiles = 5;
    SP.thumb.playBytes = 3502000000;
    spRenderCache();
    b.querySelector('[data-a="clear-play"]').click();
    await wait(240);
    out.skipBody = (document.getElementById('spAskForm')||{}).textContent || '';
    (document.getElementById('spAskCancel')||{click:function(){}}).click();
    await wait(200);

    /* 10) 只剩半成品 .tmp(崩溃留下的): 视频缓存行与[清除全部]都必须可点.
       以前按 playFiles 判 -> 0 就置灰, 而下面那行注记写着"清除视频缓存时一并删",
       用户看得见它占空间,点不动, 只能等重启. */
    ['imgFiles','imgBytes','vidFiles','vidBytes','subFiles','subBytes','playFiles','playBytes']
      .forEach(function(k){ SP.thumb[k] = 0; });
    SP.thumb.convActive = 0;
    SP.thumb.tmpStaleFiles = 1;
    SP.thumb.tmpStaleBytes = 5000;
    spRenderCache();
    var pb = b.querySelector('[data-a="clear-play"]');
    out.tmpPlayDis = pb ? pb.disabled : null;
    out.tmpRow = pb && pb.closest('.sp-item')
      ? pb.closest('.sp-item').querySelector('.sz').textContent : '';
    out.tmpAllDis = (b.querySelector('[data-a="clear-all"]')||{}).disabled;
    pb.click();
    await wait(240);
    out.tmpDlg = (document.getElementById('spAskForm')||{}).textContent || '';
    (document.getElementById('spAskCancel')||{click:function(){}}).click();
    await wait(200);

    // 11) 超过 30 天的读数报日期("365 天前"读的人还得自己换算)
    SP.thumb.tmpStaleFiles = 0;
    SP.thumb.tmpStaleBytes = 0;
    SP.thumb.auto = mkAuto(true, 'month', 1);
    SP.thumb.lastCleanRemoved = 3;
    SP.thumb.lastCleanFreed = 1234;
    SP.thumb.lastClean = Date.now() - 40 * 864e5;
    spRenderCache();
    out.last40 = ((b.querySelector('.auto-out .grow')||{}).textContent || '').trim();

    // 12) 天档上界 3600. 不点单选框 -- 那会 POST 写服务器配置(setcheck 不写配置)
    /* Q3 四细分: 每类一张卡, 数值框 id 是 spKeep-<类>. 取第一张卡的.
       上界跟着单位走: 月 120 / 日 3600 (KEEP_MONTH_MAX / KEEP_DAY_MAX, 严格等价). */
    SP.thumb.auto = mkAuto(true, 'day', 3600);
    spRenderCache();
    var ki = document.getElementById('spKeep-thumb');
    out.dayMax = ki ? ki.max : null;
    // 数值框与 [日|月] 分段等宽 (79x32). 只在桌面档量 -- 手机档 .sp-seg 会铺满整行.
    var ks = ki ? ki.parentNode.querySelector('.q3seg') : null;
    out.keepW = (ki && ks)
      ? { kw: Math.round(ki.getBoundingClientRect().width),
          sw: Math.round(ks.getBoundingClientRect().width) } : null;

    /* 13) 折叠面板(2026-10-27 补): 缓存页那三个当初点了没反应 -- 开合写在 spOnCover 里,
       而这一页走的是 spOnCache, 动作名一路落到末尾被丢掉, 不报错也不动.
       三处都要跟上: class(open) / aria-expanded / .bd 的 display. */
    out.acc = ['place', 'occupy', 'auto'].map(function(k){
      var p = b.querySelector('.acc[data-acc="' + k + '"]');
      if (!p) return null;
      var hd = p.querySelector('.hd'), bd = p.querySelector('.bd');
      hd.click();
      var closed = { open: p.classList.contains('open'),
        aria: hd.getAttribute('aria-expanded'), shown: bd.offsetParent !== null };
      hd.click();
      var reopened = p.classList.contains('open') && hd.getAttribute('aria-expanded') === 'true';
      return { closed: closed, reopened: reopened };
    });
    // 收起后重画(保存配置就会重画)不能自己弹回来
    var oc = b.querySelector('.acc[data-acc="occupy"]');
    oc.querySelector('.hd').click();
    spRenderCache();
    out.accPersist = b.querySelector('.acc[data-acc="occupy"]').classList.contains('open');
    b.querySelector('.acc[data-acc="occupy"] .hd').click();

    /* 14) 动作覆盖率: 用**最全的一份状态**把条件渲染的分支都逼出来(上一个位置面板 /
       半成品注记), 再收一次 data-a. 只收不点 -- 这一页任何写动作都要弹确认框,
       而这里只想确认"每颗按钮都有分支接". */
    SP.thumb.prevDir = 'X:/fake/old';
    SP.thumb.prevFiles = 2;
    SP.thumb.prevBytes = 8192;
    SP.thumb.tmpStaleFiles = 1;
    SP.thumb.tmpStaleBytes = 5000;
    spRenderCache();
    out.acts = [].slice.call(b.querySelectorAll('[data-a]'))
      .map(function(x){ return x.dataset.a; })
      .filter(function(v, i, arr){ return v && arr.indexOf(v) === i; });

    /* 占用的两块"额外占用"注记必须在[清除全部缓存]**之后**(2026-10-27 对齐样板).
       以前注记夹在卡与按钮之间, 读起来像按钮也管着它们 -- 而"转封装进行中"那块
       确实不会被按钮删掉(进程正写着的临时文件), 按钮排在它后面就是空头承诺. */
    SP.thumb.convActive = 2;
    SP.thumb.tmpStaleFiles = 1;
    spRenderCache();
    var caBtn = b.querySelector('[data-a="clear-all"]');
    var ocConv = b.querySelector('.occ-conv');
    var ocTmp = b.querySelector('.occ-tmp');
    out.occOrder = {
      convAfterBtn: !!(caBtn && ocConv && (caBtn.compareDocumentPosition(ocConv) & 4)),
      tmpAfterBtn: !!(caBtn && ocTmp && (caBtn.compareDocumentPosition(ocTmp) & 4)),
    };

    /* 分段选中的底色: [缓存] 与 [封面图] 两页改成实底 --acc2(与 .sp-btn.pri 同色),
       其余 7 页仍是全局的浅灰底. 用探针读 var(--acc2) 的真实 rgb, 不硬编码色值. */
    var probe = document.createElement('span');
    probe.style.background = 'var(--acc2)';
    document.body.appendChild(probe);
    out.segAcc2 = getComputedStyle(probe).backgroundColor;
    probe.parentNode.removeChild(probe);
    var segOn = b.querySelector('.sp-seg button[aria-pressed="true"]');
    out.segOnBg = segOn ? getComputedStyle(segOn).backgroundColor : '';

    /* 16) 失效的缓存目录面板(2026-10-28 v2 改版, 样板 mockup-prevdir-redesign.html):
       三态 + 三颗按钮 + 两个确认框 + 分桶四格. 服务端没有 conflict 态(同名必同源,
       跳过并删源), partial 由 remainFiles 驱动. (legacy 面板已随当日移除.) */
    SP.thumb.prevDir = 'X:/fake/old';
    SP.thumb.prevFiles = 14;
    SP.thumb.prevBytes = 7020000;
    SP.thumb.prevBuckets = [
      { key: 'img', files: 8, bytes: 3000000 },
      { key: 'cover', files: 2, bytes: 1400000 },
      { key: 'sub', files: 3, bytes: 200000 },
      { key: 'play', files: 1, bytes: 2300000 },
    ];
    SP.thumb.prevMove = null;
    spRenderCache();
    var pvPanel = b.querySelector('.acc[data-acc="prev"]');
    /* .hd 里现在有三个 span: wico(图标, 无文字) / 标题 / tri(箭头, 无文字) --
       全部 join 后剩下的就是标题, 对 wico 的有无单独断言. */
    out.prevTitle = pvPanel
      ? [].slice.call(pvPanel.querySelectorAll('.hd span'))
        .map(function (x) { return x.textContent; }).join('') : '';
    /* wico 自 2026-11-13 起恒在 DOM(显隐交给 acc-warn), 所以判"显不显示"而不是"在不在". */
    var pvIco = pvPanel ? pvPanel.querySelector('.hd .wico') : null;
    out.prevWico = !!pvIco && getComputedStyle(pvIco).display !== 'none';
    out.prevLab = ((pvPanel.querySelector('.lab') || {}).textContent || '');
    out.prevPath = ((pvPanel.querySelector('.pathrow .pathtext') || {}).textContent || '');
    var pvCopy = pvPanel ? pvPanel.querySelector('[data-a="prev-copy"]') : null;
    out.prevCopyPri = !!(pvCopy && pvCopy.classList.contains('pri'));
    /* 2026-11-02: 主按钮蓝从[复制路径]收回到本行的提交键[保存] -- 同一条路径行里,
       蓝落在"复制"上而"保存"是灰的, 层级是反的. */
    var csBtn = b.querySelector('[data-a="cache-save"]');
    out.cacheSavePri = !!(csBtn && csBtn.classList.contains('pri'));
    out.prevTotal = ((pvPanel.querySelector('.g-total') || {}).textContent || '');
    out.prevGrid = pvPanel
      ? [].slice.call(pvPanel.querySelectorAll('.prev-grid > div')).map(function (d) {
          return (d.querySelector('.g-lab') || {}).textContent + ':'
            + (d.querySelector('.g-sz') || {}).textContent + ':'
            + (d.querySelector('.g-n') || {}).textContent;
        }).join('|') : '';
    out.gridN = pvPanel ? pvPanel.querySelectorAll('.prev-grid > div').length : 0;
    /* 分桶格数值列必须两行(2026-10-28 用户报"图片封面 13.7 MB755 个"):
       大小一行, "n 个"一行. 两个元素原来是 inline span, 换行被折叠成空白 -> 粘成一行.
       先读 computed display(与面板是否可见无关, inline 必红), 面板真在布局里时
       再量一次 rect 堆叠 -- 一条钉"display 不是 inline", 一条钉"看起来确实上下两行". */
    var pvSzEl = pvPanel ? pvPanel.querySelector('.g-sz') : null;
    var pvNumEl = pvPanel ? pvPanel.querySelector('.g-n') : null;
    out.pvColDisplay = [pvSzEl, pvNumEl].map(function (x) {
      return x ? getComputedStyle(x).display : '';
    }).join('/');
    var pvSzR = pvSzEl ? pvSzEl.getBoundingClientRect() : null;
    var pvNumR = pvNumEl ? pvNumEl.getBoundingClientRect() : null;
    out.pvColStacked = (pvSzR && pvNumR && pvSzR.height > 0)
      ? pvNumR.top >= pvSzR.bottom - 1 : null;
    /* 路径等宽 + 合计行 12px(与样板 .pathtext + .g-total 一致) */
    var pvPathEl = pvPanel ? pvPanel.querySelector('.pathrow .pathtext') : null;
    var pvTotEl = pvPanel ? pvPanel.querySelector('.g-total') : null;
    out.pathMono = pvPathEl
      ? /monospace|Consolas|ui-monospace/i.test(getComputedStyle(pvPathEl).fontFamily) : false;
    out.sumFont = pvTotEl ? getComputedStyle(pvTotEl).fontSize : '';
    out.prevBtns = pvPanel
      ? [].slice.call(pvPanel.querySelectorAll('.sp-foot .sp-btn'))
        .map(function (x) { return x.textContent; }).join('|') : '';
    var pvMoveBtn = pvPanel ? pvPanel.querySelector('[data-a="prev-move"]') : null;
    var pvDelBtn = pvPanel ? pvPanel.querySelector('[data-a="prev-clear"]') : null;
    /* 2026-11-02 档位词汇定稿(对齐账号卡 lv*): 搬运=1 档提醒 -> 无 lv 类;
       删除旧缓存=3 档致命 -> lv3 常驻红字红边; 清除全部缓存同档(曾经漏过 risk, tierlint 把关).
       只钉类名: 光看按钮文字看不出档位. */
    var clsOf = function (el) {
      return el ? { pri: el.classList.contains('pri'), lv2: el.classList.contains('lv2'),
        lv3: el.classList.contains('lv3') } : null;
    };
    out.prevMoveCls = clsOf(pvMoveBtn);
    out.prevDelCls = clsOf(pvDelBtn);
    out.clearAllCls = clsOf(document.querySelector('[data-a="clear-all"]'));
    out.tipIdle = pvPanel ? [].slice.call(pvPanel.querySelectorAll('.legacy-tip'))
      .map(function (x) { return x.textContent; }).join('|') : '';
    out.tipMoveShown = !!(pvPanel && pvPanel.querySelector('.legacy-tip')
      && pvPanel.querySelector('.legacy-tip').hidden === false);
    var occLabEl = b.querySelector('.acc[data-acc="occupy"] .lab');
    out.occLab = occLabEl ? occLabEl.textContent : '';
    out.placeLab = ((b.querySelector('.acc[data-acc="place"] .lab') || {}).textContent || '');
    /* 面板顺序(2026-10-28 用户定案): 缓存 -> 失效的缓存位置 -> 占用(2026-10-30 面板标题"缓存位置"改"缓存"). */
    var pvPlace = b.querySelector('.acc[data-acc="place"]');
    var pvOcc = b.querySelector('.acc[data-acc="occupy"]');
    out.pvOrder = !!(pvPlace && pvPanel && pvOcc
      && (pvPlace.compareDocumentPosition(pvPanel) & 4)
      && (pvPanel.compareDocumentPosition(pvOcc) & 4));
    // 搬运中: 三颗全禁用 + 进度条 + "请勿关闭"提示(v2k 措辞)
    SP.thumb.prevMove = { state: 'running', total: 14, done: 5, moved: 5, same: 1,
      kept: 0, undeleted: 0, totalBytes: 7020000, movedBytes: 2500000 };
    spRenderCache();
    var pv2 = b.querySelector('.acc[data-acc="prev"]');
    out.pvBar = !!pv2.querySelector('.sp-bar[role="progressbar"]');
    out.pvNote = ((pv2.querySelector('.move-note') || {}).textContent || '').trim();
    /* 2026-11-16 G7: 这三颗从真 disabled 改成 aria-disabled + data-lock --
       disabled 收不到指针事件, 触屏点下去一言不发(定案 2026-11-08). 所以这里改判 aria,
       并且要求带 data-lock(光灰不给原因等于坏掉). 真 disabled 出现反而是回归. */
    out.pvAllDisabled = [].slice.call(pv2.querySelectorAll('.sp-foot .sp-btn'))
      .every(function (x) { return x.getAttribute('aria-disabled') === 'true' && !!x.getAttribute('data-lock') && !x.disabled; });
    out.pvHintMoving = ((pv2.querySelector('.move-hint') || {}).textContent || '').trim();
    out.pvTipsHiddenMoving = [].slice.call(pv2.querySelectorAll('.legacy-tip'))
      .every(function (x) { return x.hidden === true; });
    // partial(只 kept): 藏[搬运], 告警按成因组句
    SP.thumb.prevMove = { state: 'partial', total: 14, done: 14, moved: 12, same: 1,
      kept: 1, undeleted: 0, remainFiles: 1, remainBytes: 4096 };
    spRenderCache();
    var pv3 = b.querySelector('.acc[data-acc="prev"]');
    out.pvPartialNoMove = !pv3.querySelector('[data-a="prev-move"]');
    out.pvPartialHint = ((pv3.querySelector('.move-hint') || {}).textContent || '').trim();
    out.pvPartialState = ((pv3.querySelector('.prev-state') || {}).textContent || '').trim();
    out.pvPartialTotal = ((pv3.querySelector('.g-total') || {}).textContent || '').trim();
    out.pvPartialTipMoveHidden = (function () {
      var tips = pv3.querySelectorAll('.legacy-tip');
      return tips.length === 1 && /删除/.test(tips[0].textContent);
    })();
    // partial(只 undeleted): 告警换成"删不掉"成因
    SP.thumb.prevMove = { state: 'partial', total: 14, done: 14, moved: 12, same: 1,
      kept: 0, undeleted: 2, remainFiles: 2, remainBytes: 8192 };
    spRenderCache();
    var pv4 = b.querySelector('.acc[data-acc="prev"]');
    out.pvPartialHint2 = ((pv4.querySelector('.move-hint') || {}).textContent || '').trim();
    // 搬运确认框: alert 壳 + pri 键 + 空间行; 空间不够时红字 + 置灰确认键(v2k)
    SP.thumb.prevMove = null;
    SP.thumb.freeBytes = 3221225472;
    spRenderCache();
    /* 2026-11-02 补: 这一段原来只验"弹窗关了", 没验"取消之后没发请求" --
       "点[取消]却开始搬运"的 bug 正是从这里漏过去的(搬运那段把 if (okv !== true) return
       吃掉了, 返回值拿到没判断). 现在拦 fetch 数 prevMove 的次数. */
    var pvOf = window.fetch, pvMoveN = 0;
    window.fetch = function (u, o) {
      if (String(u).indexOf('/api/thumbcache') >= 0 && o && /prevMove/.test(String(o.body || ''))) pvMoveN++;
      return pvOf.apply(this, arguments);
    };
    b.querySelector('[data-a="prev-move"]').click();
    await wait(240);
    var pvAsk = document.getElementById('spAsk');
    out.pvMvTitle = (document.getElementById('spAskTitleTxt') || {}).textContent;
    out.pvMvRole = ((pvAsk.querySelector('.sp-dlg') || {}).getAttribute
      ? pvAsk.querySelector('.sp-dlg').getAttribute('role') : '');
    var pvOk = document.getElementById('spAskOk');
    out.pvMvPri = !!(pvOk && pvOk.classList.contains('pri'))
      && !(pvOk && pvOk.classList.contains('danger-solid'));
    out.pvMvBody = (document.getElementById('spAskForm') || {}).textContent || '';
    out.pvMvSpace = /空闲空间/.test(out.pvMvBody) && /3\.0 GB/.test(out.pvMvBody);
    out.pvMvOkEnabled = !!(pvOk && !pvOk.disabled);
    (document.getElementById('spAskCancel') || { click: function () {} }).click();
    await wait(220);
    out.pvMvClosed = pvAsk.hidden;
    out.pvMvCancelSent = pvMoveN;
    window.fetch = pvOf;
    // 空间不够: mvBytes(7020000) > freeBytes(4096) -> 红字 + 置灰
    SP.thumb.freeBytes = 4096;
    spRenderCache();
    b.querySelector('[data-a="prev-move"]').click();
    await wait(240);
    out.pvLackRed = !!document.querySelector('#spAskForm .occ-lack');
    out.pvLackTxt = ((document.querySelector('#spAskForm .occ-lack') || {}).textContent || '');
    out.pvLackOkDisabled = (document.getElementById('spAskOk') || {}).disabled === true;
    (document.getElementById('spAskCancel') || { click: function () {} }).click();
    await wait(200);
    SP.thumb.freeBytes = 3221225472;
    spRenderCache();
    b.querySelector('[data-a="prev-clear"]').click();
    await wait(240);
    var pcAsk = document.getElementById('spAsk');
    out.pvClTitle = (document.getElementById('spAskTitleTxt') || {}).textContent;
    out.pvClRole = ((pcAsk.querySelector('.sp-dlg') || {}).getAttribute
      ? pcAsk.querySelector('.sp-dlg').getAttribute('role') : '');
    out.pvClOkTxt = (document.getElementById('spAskOk') || {}).textContent;
    var pcOk = document.getElementById('spAskOk');
    out.pvClRed = !!(pcOk && pcOk.classList.contains('danger-solid'));
    // 点遮罩不关对话框(2026-10-27 用户定案, 与样板不同, 契约 EX06): 遮罩点击必须无效果
    pcAsk.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    out.shieldStays = !pcAsk.hidden;
    (document.getElementById('spAskCancel') || { click: function () {} }).click();
    await wait(200);
    // prev-open: 无论成败都要有 toast 反馈(成功"已在资源管理器打开"; 失败明说原因) --
    // 成功路径原来零反馈, "开了"和"没反应"分不清(2026-10-28 用户点单). 这里 prevDir 是
    // 假路径, 服务端必回 400, 所以抓到的是失败分支的文案; 成功文案由契约 CC32 钉源码.
    b.querySelector('[data-a="prev-open"]').click();
    await wait(400);
    out.prevOpenToastShown = !document.getElementById('toast').hidden;
    out.prevOpenToast = (document.getElementById('toast') || {}).textContent || '';
    delete SP.thumb.freeBytes;
    SP.thumb.prevDir = ''; SP.thumb.prevFiles = 0; SP.thumb.prevBytes = 0;
    SP.thumb.prevBuckets = null;
    SP.thumb.prevMove = null;
    spRenderCache();
    out.prevGone = !b.querySelector('.acc[data-acc="prev"]');
    // 旧提示条必须不存在(class=prevbar 已随重设计整体删除)
    out.noPrevbar = !b.querySelector('.prevbar');
    // toast 层级与显隐(2026-10-28): 以前 z-index 70 被设置页(120)整个压住,
    // 设置页里所有 toast 都看不见 -- 复制路径点了像没反应.
    out.toastZ = getComputedStyle(document.getElementById('toast')).zIndex;
    toast('已复制: 缓存 位置', 80);
    var tEl = document.getElementById('toast');
    out.toastShown = !tEl.hidden && tEl.textContent === '已复制: 缓存 位置';

    // 还原: 后面几个分区不该看到这些假数据
    SP.thumb = orig;
    spRenderCache();
    return JSON.stringify(out);
  })()`);
  const ck2 = JSON.parse(ck2Raw || '{}');
  ok(!!ck2Raw, '缓存页交互块跑完(没有 JS 异常)', ck2Raw ? '' : 'EV 返回空');
  /* Q3 四细分之后只剩一档关闭文案 (2026-12-14).
     原来有两档:
       "四项都关着, 不会清理任何东西"  -- 总开关开 + 四项全不勾
       "关闭中, 不会自动清理"          -- 总开关关
     四细分之后没有"总开关"了, 那个状态在数据上不存在 -- 两档塌成一档,
     文案定稿 "四类全部关闭, 未执行自动清理" (理由见 spCacheAutoOutHtml 的注释
     与 样板-自动清理四细分-定稿 第 200 行).
     [WARN] 用逐字全串断言, 不用 /关闭中/ 这种半句 -- 半句在改文案时静默通过,
     起不到"防文案漂移"的作用, 而那正是这条断言存在的理由. */
  ok(ck2.noScope === '四类全部关闭, 未执行自动清理',
    '缓存页: 四类全关时写定稿文案', (ck2.noScope || '').slice(0, 40));
  ok(ck2.noScopeNext === false, '缓存页: 四类全关时不画"下次检查"');
  ok(!/四类全部关闭|未执行自动清理/.test(ck2.hasScope || ''),
    '缓存页: 四类开回来后恢复上次清理读数', (ck2.hasScope || '').slice(0, 40));
  ok(ck2.kbEnter === true && ck2.kbSpace === true && ck2.kbAria === 'false',
    '缓存页: ? 圆点键盘 Enter 开 / Space 关', JSON.stringify([ck2.kbEnter, ck2.kbSpace, ck2.kbAria]));
  ok(ck2.legacyZero === undefined, '缓存页: legacy 断言已随面板移除(防幽灵字段回潮)');
  ok(ck2.occOrder && ck2.occOrder.convAfterBtn === true && ck2.occOrder.tmpAfterBtn === true,
    '缓存页: 两条额外占用注记在[清除全部缓存]之后(在按钮上方就是空头承诺)',
    JSON.stringify(ck2.occOrder));
  ok(/^下次检查 约 /.test(ck2.nextTxt || ''), '缓存页: 结果区写"下次检查 约 N 小时后"', ck2.nextTxt);
  ok(!!ck2.segOnBg && ck2.segOnBg === ck2.segAcc2,
    '缓存页: 分段选中态是实底 --acc2(与其他 7 页的浅灰底不同, 用户定案)',
    JSON.stringify([ck2.segOnBg, ck2.segAcc2]));
  /* 标题 2026-11-02 起用动作名(原恒"提醒窗口"): 窗口标题回答"我在做什么",
     严重程度交给档位胶囊与底色. 这一颗是 2 档危险(换目录让现有缓存全部落空). */
  ok(ck2.askOpen === true && ck2.askTitle === '回到默认位置', '缓存页: 清空点[保存]弹出提醒窗口', ck2.askTitle);
  ok(ck2.askRole === 'alertdialog', '缓存页: 提醒窗口 role=alertdialog', ck2.askRole);
  ok(ck2.askFocus === 'spAskCancel', '缓存页: 提醒窗口打开时焦点在[取消]', ck2.askFocus);
  ok(ck2.askRed === true, '缓存页: 提醒窗口的确认键是实心红(danger-solid)');
  ok(ck2.askIcoSvg === true && ck2.askIcoW === 13,
    '缓存页: 提醒窗口标题图标是 SVG 三角+感叹号(mask 图形, 非 border 实心三角)',
    JSON.stringify([ck2.askIcoSvg, ck2.askIcoW]));
  ok(ck2.askRows === 2 && /fake/.test(ck2.askCur || ''), '缓存页: 提醒窗口有当前/默认两行路径',
    String(ck2.askRows) + ' 行');
  ok(ck2.tmpPlayDis === false, '缓存页: 只剩半成品时 视频缓存 的[清除]可点(不按 playFiles 判)');
  ok(/另有 1 个未完成/.test(ck2.tmpRow || ''), '缓存页: 该行个数把半成品说出来',
    (ck2.tmpRow || '').slice(0, 40));
  ok(ck2.tmpAllDis === false, '缓存页: 只剩半成品时 [清除全部缓存] 可点');
  ok(/未完成的缓存/.test(ck2.tmpDlg || '') && !/这一类现在是空的/.test(ck2.tmpDlg || ''),
    '缓存页: 只剩半成品时确认框报的是半成品, 不弹"空的"', (ck2.tmpDlg || '').slice(0, 60));
  ok(/^\d{4}-\d{2}-\d{2}/.test(ck2.last40 || ''), '缓存页: 40 天前的读数报日期', ck2.last40);
  ok(ck2.dayMax === '3600', '缓存页: 天档上界 3600(与 120 月等价)', ck2.dayMax);
  ok(ck2.keepW && ck2.keepW.kw === 79 && Math.abs(ck2.keepW.kw - ck2.keepW.sw) <= 1,
    '缓存页: 保留期数值框与[月|天]分段控件等宽 79(两行左缘对齐, H5)', JSON.stringify(ck2.keepW));
  ok(!!ck2.acc && ck2.acc.length === 3 && ck2.acc.every(Boolean), '缓存页: 三个折叠面板都在');
  ok((ck2.acc || []).every((a) => a && !a.closed.open && a.closed.aria === 'false'
    && a.closed.shown === false), '缓存页: 点折叠头能收起(class / aria / display 三处同步)',
    JSON.stringify(ck2.acc));
  ok((ck2.acc || []).every((a) => a && a.reopened), '缓存页: 再点一下能展开');
  ok(ck2.accPersist === false, '缓存页: 收起状态扛得住重画(SP.acc 记住了)');
  /* 这一条就是 2026-10-27 那个"面板点不动"的守门员: acc 渲染出来了, 但 spOnCache 里没有分支 */
  const ckOrph = orphansOf('spCacheBody', ck2.acts || []);
  ok(!!ck2.acts && ck2.acts.length >= 10, '缓存页: 动作清点到了(含条件渲染的那些)',
    String((ck2.acts || []).length));
  ok(ckOrph.length === 0, '缓存页: 每个动作都在 spOnCache 里有分支(含 acc / clear-* / prev-*)',
    '没人接: ' + ckOrph.join(', '));
  ok(ck2.askClosed === true, '缓存页: 点[取消]关掉提醒窗口');
  ok(/old$/.test(ck2.refilled || ''), '缓存页: 取消后路径框回填生效目录(不是留空)', ck2.refilled);
  ok(ck2.delOpen === true && ck2.delTitle === '清除缓存', '缓存页: 点[清除]弹"清除缓存"确认框', ck2.delTitle);
  ok(/214/.test(ck2.delBody || '') && /(MB|GB)/.test(ck2.delBody || ''),
    '缓存页: 清除确认框正文带量级(不是只有个数)', (ck2.delBody || '').slice(0, 70));
  /* 上次清理的两种读数(2026-10-27 补): 定时检查绝大多数轮次什么都没删到,
     照旧画"删 0 个 / 0 B"像故障. 这两条是 F 段点名要覆盖的"常态", 不是边界. */
  ok(/检查过, 没有过期的/.test(ck2.lastEmpty || ''),
    '缓存页: 一轮没删到东西时写"检查过, 没有过期的"', (ck2.lastEmpty || '').slice(0, 46));
  ok(/删 128 个/.test(ck2.lastCount || ''), '缓存页: 真删了才报个数',
    (ck2.lastCount || '').slice(0, 46));
  /* [清除全部缓存] 的位置与置灰(2026-10-27 补): 它是这一页唯一一次删 GB 级的按钮,
     位置(卡外)与禁用态都是刻意的, 有人"顺手"把它挪进卡里或去掉 disabled 要能被抓住. */
  ok(ck2.allInCard === false, '缓存页: [清除全部缓存] 在占用卡之外(不在 .sp-item 里)');
  ok(ck2.allDisabled === true && ck2.allEnabled === false,
    '缓存页: 四类全 0 时[清除全部缓存]置灰, 有数据就恢复',
    JSON.stringify([ck2.allDisabled, ck2.allEnabled]));
  ok(/跳过/.test(ck2.skipBody || ''), '缓存页: 正在转封装时确认框说明"会被跳过"',
    (ck2.skipBody || '').slice(0, 70));
  /* 三个确认框的壳(2026-10-27): 样板 mkDel/mkMoveAsk 定稿的视觉, 以前漏成普通对话框. */
  ok(ck2.delRole === 'alertdialog' && ck2.delRed === true,
    '缓存页: 清除确认框是提醒窗口同款 alert 壳(窄窗/橙标题/实心红清除键)',
    JSON.stringify([ck2.delRole, ck2.delRed]));

  /* 失效的缓存目录面板(2026-10-28 v2 改版, 样板 mockup-prevdir-redesign.html).
     以前(提示条时代)零断言 -- 数据字段在, 界面谁都没钉, 就是"样本落到项目遗漏"的又一例. */
  ok(ck2.prevTitle === '失效的缓存位置',
    '缓存页: prev 面板标题是"失效的缓存位置"(2026-10-30 改名)', ck2.prevTitle);
  ok(ck2.prevWico === true,
    '缓存页: acc-warn 标题图标是 SVG 三角+感叹号(wico, 非 border 实心三角)');
  ok(ck2.prevLab === '旧缓存 位置', '缓存页: prev 面板 lab 是"旧缓存 位置"', ck2.prevLab);
  ok(/fake/.test(ck2.prevPath || ''), '缓存页: 上一个位置路径取自 prevDir', ck2.prevPath);
  ok(ck2.prevCopyPri === false,
    '缓存页: prev 面板[复制路径]是中性(辅助动作, 蓝归[保存])');
  ok(ck2.cacheSavePri === true, '缓存页: 路径行[保存]是 pri 主按钮(蓝在该在的地方)');
  ok(ck2.gridN === 4 && /图片封面/.test(ck2.prevGrid || '') && /视频封面/.test(ck2.prevGrid || '')
    && /字幕缓存/.test(ck2.prevGrid || '') && /视频缓存/.test(ck2.prevGrid || ''),
    '缓存页: prev 分桶四格名字与占用卡逐字一致(2x2)', ck2.prevGrid);
  ok(/2\.9 MB/.test(ck2.prevGrid || '') && /8 个/.test(ck2.prevGrid || ''),
    '缓存页: prev 分桶格报大小+个数', ck2.prevGrid);
  ok(ck2.pvColDisplay === 'block/block',
    '缓存页: prev 分桶格大小与个数各占一行(数值列不是 inline)', ck2.pvColDisplay);
  ok(ck2.pvColStacked !== false,
    '缓存页: prev 分桶格"n 个"在大小下方(rect 纵向堆叠)', String(ck2.pvColStacked));
  ok(/还剩/.test(ck2.prevTotal || '') && /当前无法生效/.test(ck2.prevTotal || ''),
    '缓存页: 合计行在卡顶并带状态词(· 当前无法生效)', ck2.prevTotal);
  ok(ck2.pathMono === true && ck2.sumFont === '12px',
    '缓存页: prev 路径等宽 / 合计行 12px(与样板 .pathtext + .g-total 一致)',
    JSON.stringify([ck2.pathMono, ck2.sumFont]));
  ok(!!ck2.prevMoveCls && ck2.prevMoveCls.pri === false && ck2.prevMoveCls.lv2 === false
    && ck2.prevMoveCls.lv3 === false,
    '缓存页: [搬运]1 档提醒 -> 中性按钮(无 pri/lv2/lv3)', JSON.stringify(ck2.prevMoveCls));
  ok(!!ck2.prevDelCls && ck2.prevDelCls.lv3 === true,
    '缓存页: [删除]3 档致命 -> lv3(常驻红字红边)', JSON.stringify(ck2.prevDelCls));
  ok(!!ck2.clearAllCls && ck2.clearAllCls.lv3 === true,
    '缓存页: [清除全部缓存]与四桶清除同档 -> lv3(它和各桶走同一分支同一 3 档弹窗)',
    JSON.stringify(ck2.clearAllCls));
  ok(/^搬运到当前缓存\|打开旧位置\|删除$/.test(ck2.prevBtns || ''),
    '缓存页: 三颗按钮与顺序(pri 搬运/打开/删除, [知道了]已移除)',
    ck2.prevBtns);
  ok(ck2.tipMoveShown === true && /搬运到当前缓存/.test(ck2.tipIdle || '')
    && /释放存储空间/.test(ck2.tipIdle || ''),
    '缓存页: idle 两行说明(搬运生效/删除腾空间, v2 定稿文案)', ck2.tipIdle);
  ok(ck2.pvOrder === true,
    '缓存页: 面板顺序 缓存→失效的缓存位置→占用(legacy 面板已移除, 用户定案)');
  ok(ck2.pvBar === true && /5 \/ 14/.test(ck2.pvNote || '') && /MB/.test(ck2.pvNote || ''),
    '缓存页: 搬运中画进度条且个数与字节同给', ck2.pvNote);
  ok(ck2.pvAllDisabled === true, '缓存页: 搬运中三颗按钮置灰(aria-disabled + data-lock, 不是真 disabled)');
  ok(/请勿关闭/.test(ck2.pvHintMoving || '')
    && /所有缓存文件不受影响/.test(ck2.pvHintMoving || ''),
    '缓存页: 搬运中提示用 v2k 定稿措辞(半成品/所有缓存文件不受影响)',
    (ck2.pvHintMoving || '').slice(0, 90));
  ok(ck2.pvTipsHiddenMoving === true,
    '缓存页: 搬运中两行说明全藏(按钮全灰时说"用xx"是误导)');
  ok(ck2.pvPartialNoMove === true, '缓存页: partial 藏起[搬运](不置灰, 重试是确定性无效)');
  ok(/同名但大小不同, 已保留未覆盖/.test(ck2.pvPartialHint || '')
    && /\[删除\]/.test(ck2.pvPartialHint || ''),
    '缓存页: partial(kept) 告警按成因组句并指向[删除]', (ck2.pvPartialHint || '').slice(0, 90));
  ok(/删不掉\(被占用或权限不足\)/.test(ck2.pvPartialHint2 || ''),
    '缓存页: partial(undeleted) 告警说删不掉成因', (ck2.pvPartialHint2 || '').slice(0, 90));
  ok(/已搬运完成/.test(ck2.pvPartialState || '') && /1 个文件没删掉/.test(ck2.pvPartialState || ''),
    '缓存页: partial 小注报余量', ck2.pvPartialState);
  ok(/旧文件待删除/.test(ck2.pvPartialTotal || ''),
    '缓存页: partial 合计行状态词换成"旧文件待删除"', ck2.pvPartialTotal);
  ok(ck2.pvPartialTipMoveHidden === true,
    '缓存页: partial 藏"使用[搬运]"说明行, 只留"使用[删除]"行');
  ok(ck2.occLab === '当前占用',
    '缓存页: 占用与清理的 lab 是"当前占用"(2026-10-30 改名)', ck2.occLab);
  ok(ck2.placeLab === '缓存 位置',
    '缓存页: 缓存位置行的 lab 是"缓存 位置"(2026-10-30 三版: 目录->位置->加空格)', ck2.placeLab);
  ok(ck2.pvMvTitle === '搬运旧缓存' && ck2.pvMvRole === 'alertdialog' && ck2.pvMvPri === true,
    '缓存页: 搬运确认框是 alert 壳 + 强调色键(非破坏性)',
    JSON.stringify([ck2.pvMvTitle, ck2.pvMvRole, ck2.pvMvPri]));
  ok(/失效的缓存位置/.test(ck2.pvMvBody || '') && /无需重新生成/.test(ck2.pvMvBody || ''),
    '缓存页: 搬运确认框问句用新名并说好处', (ck2.pvMvBody || '').slice(0, 90));
  ok(ck2.pvMvSpace === true, '缓存页: 搬运确认框报空间(freeBytes)');
  ok(ck2.pvMvOkEnabled === true, '缓存页: 空间充足时确认键可点');
  /* 这条是 2026-11-02 "点[取消]却开始搬运" 的钉子: 只验弹窗关掉不够, 还要验请求没发出去. */
  ok(ck2.pvMvCancelSent === 0, '缓存页: 搬运弹窗点[取消]不发 prevMove 请求', String(ck2.pvMvCancelSent));
  ok(ck2.pvLackRed === true && /空间不够, 先清理或换更大的盘/.test(ck2.pvLackTxt || ''),
    '缓存页: 空间不够时空闲行红字并补去路(v2k)', (ck2.pvLackTxt || '').slice(0, 90));
  ok(ck2.pvLackOkDisabled === true, '缓存页: 空间不够时[开始搬运]置灰(确认框内就预警)');
  /* 标题 2026-11-02 简化为"删除旧缓存"(原"删除旧位置的缓存"), 与动作名一致; 3 档致命. */
  ok(ck2.pvClTitle === '删除旧缓存' && ck2.pvClOkTxt === '删除',
    '缓存页: 删除确认框标题与确认键都是"删除"(原"清掉旧位置")',
    JSON.stringify([ck2.pvClTitle, ck2.pvClOkTxt]));
  ok(ck2.pvClRole === 'alertdialog' && ck2.pvClRed === true,
    '缓存页: 删除确认框是 alert 壳 + 实心红', JSON.stringify([ck2.pvClRole, ck2.pvClRed]));
  ok(ck2.pvMvClosed === true, '缓存页: 搬运确认框点[取消]不开搬');
  ok(ck2.prevOpenToastShown === true && (ck2.prevOpenToast || '').length > 0,
    '缓存页: [打开旧位置]点击有 toast 反馈(成功"已在资源管理器打开", 失败也明说)',
    ck2.prevOpenToast);
  ok(ck2.shieldStays === true, '缓存页: 点遮罩不关对话框(用户定案, 与样板不同)');
  ok(ck2.prevGone === true, '缓存页: prevFiles=0 时 prev 面板整块不渲染');
  ok(ck2.noPrevbar === true, '缓存页: 旧提示条(prevbar)已随重设计整体删除');
  ok(ck2.toastZ === '130', '缓存页: toast 层级 130 压过设置页 120(旧值 70 会被整个盖住)',
    '实测 z=' + ck2.toastZ);
  ok(ck2.toastShown === true, '缓存页: 复制反馈 toast 能显示, 文案带对象(已复制: 缓存 位置)');

  /* 封面图页 2026-10-27 晚的第二轮(用户定案):
       1) 说明行 .sp-note 删掉, 只留"名称没命中时, 用第一张图片..." 进 ? 圆点;
       2) 标题 名称未命中 -> 自动寻找封面;
       3) 标题右侧加 ? 圆点(与输出格式/保留期那颗同款);
       4) [添加名称...] 从面板最底下搬到名单卡右下.
     前三条都是"点了才看得见"的, 所以除了结构, 还要真点一次与真按一次回车. */
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(900);
  const cvRaw = await EV(`(function(){
    var orig = SP.thumb;
    /* 本机常常没装 sharp: 没有生效路径时那颗[复制路径]根本不画(设计如此),
       这里只为把它画出来看一眼样式 -- 注入的只是客户端状态, 服务器一个字段都没改. */
    var it = JSON.parse(JSON.stringify(orig.imageThumbs || {}));
    it.sharpActive = 'X:/fake/sharp.exe';
    /* sharpPath 也一并给 fake: [恢复默认]的置灰判据是它, 不给的话按钮是灰的, 后面点不动. */
    it.sharpPath = 'X:/fake/sharp.exe';
    SP.thumb = Object.assign({}, orig, { imageThumbs: it });
    spRenderThumb();
    var b = document.getElementById('spThumbBody');
    var pane = b.querySelector('.acc[data-acc="covers"]');
    var seg = pane.querySelector('.sp-seg');
    var btns = seg ? seg.querySelectorAll('button') : [];
    var on = -1;
    for (var i = 0; i < btns.length; i++) { if (btns[i].getAttribute('aria-pressed') === 'true') on = i; }
    var cp = b.querySelector('[data-a="sharp-copy"]');
    var row = seg ? seg.closest('.sp-linerow') : null;
    var lab = row ? row.querySelector('.lab') : null;
    var q = pane.querySelector('[data-a="covq"]');
    var note = document.getElementById('spCovQ');
    var longBtn = 0, spNote = 0;
    [].slice.call(pane.querySelectorAll('button')).forEach(function(x){
      if (x.textContent.indexOf('未找到与自定义封面名称匹配') >= 0) longBtn++;
    });
    [].slice.call(pane.querySelectorAll('.sp-note')).forEach(function(){ spNote++; });
    var add = pane.querySelector('[data-a="cov-add"]');
    /* 2026-11-15 议题二 8.4.4: 入口进了名单卡内最后一行, 原来的"在卡下方"判据永久失效,
       改成"在卡内, 且是卡的最后一个元素". 空态改用 .emptyline(不再是 .sp-empty), 兜底一并去掉. */
    var list = pane.querySelector('.sp-card');
    var ar = add ? add.getBoundingClientRect() : null;
    var lr = list ? list.getBoundingClientRect() : null;
    var rr = row ? row.getBoundingClientRect() : null;
    var out = {
      seg: !!seg, n: btns.length,
      vals: btns.length ? [btns[0].dataset.v, btns[1].dataset.v] : [],
      onIdx: on, act: btns.length ? (btns[0].dataset.a || '') : '',
      lab: lab ? lab.textContent : '', labH: lab ? lab.offsetHeight : 0,
      q: !!q, qAct: q ? (q.dataset.a || '') : '', qCtrl: q ? (q.getAttribute('aria-controls') || '') : '',
      qExp: q ? (q.getAttribute('aria-expanded') || '') : '', qTab: q ? q.tabIndex : -1,
      qInLab: !!(q && lab && lab.contains(q)),
      noteHidden: note ? note.hidden : null,
      note: note ? note.textContent : '',
      longBtn: longBtn, spNote: spNote,
      addInsideCard: !!(add && list && list.contains(add) && list.lastElementChild === add),
      addInCardBottom: !!(ar && lr && ar.bottom <= lr.bottom + 2),
      addAboveRow: !!(ar && rr && ar.bottom <= rr.top + 2),
      copyPri: cp ? cp.classList.contains('pri') : null, copyTxt: cp ? cp.textContent : '',
      /* 2026-11-02: 蓝从[复制路径]收回[保存](路径行的提交键). */
      savePri: (function(){ var s = b.querySelector('[data-a="sharp-save"]');
        return s ? s.classList.contains('pri') : null; })(),
      /* [恢复默认](2026-10-30): 与缓存目录那颗同款. dis 与 wantDis 对着断 -- 实例装没装 sharp
         (手填没手填路径)各不相同, 但"置灰与否 = 手填 sharpPath 是否为空"这条关系必须成立. */
      srReset: (function(){ var r = b.querySelector('[data-a="sharp-reset"]');
        if (!r) return null;
        /* §12 A: 置灰不再是真 disabled, 改验 aria-disabled + data-lock, 顺带钉住"没退回真 disabled". */
        return { row: !!r.closest('.btnrow'), txt: r.textContent,
          dis: r.getAttribute('aria-disabled') === 'true', realDis: r.disabled,
          lock: r.getAttribute('data-lock') || '',
          wantDis: !it.sharpPath, lv2: r.classList.contains('lv2'), push: r.classList.contains('push') }; })(),
      segOnBg: (function(){ var on2 = null;
        [].slice.call(b.querySelectorAll('.sp-seg button[aria-pressed="true"]')).forEach(function(x){
          if (!on2) on2 = x; });
        return on2 ? getComputedStyle(on2).backgroundColor : ''; })(),
      segAcc2: (function(){ var pr = document.createElement('span');
        pr.style.background = 'var(--acc2)'; document.body.appendChild(pr);
        var c = getComputedStyle(pr).backgroundColor; pr.parentNode.removeChild(pr); return c; })()
    };
    /* 真点一遍(2026-10-30): 注入 fake 的状态下点[恢复默认] -- 确认框要弹出且确认键走
       danger(dgr), 点[取消]后不能发任何请求. fetch 的计数器不能在这一段同步还原:
       取消只是 resolve promise, handler 的续段(万一误发请求)在微任务里, 第二段 EV 才还原. */
    out.srClick = (function(){ var r = b.querySelector('[data-a="sharp-reset"]');
      if (!r) return null;
      r.click();
      var ok = document.getElementById('spAskOk'), cc = document.getElementById('spAskCancel');
      var md = document.getElementById('spAsk');
      var opened = !!(ok && cc && !md.hidden);
      var closed = null, dgr = null, solid = null, al = null, cmp = null, ti = '';
      if (opened) {
        /* 2026-10-30 换提醒窗口壳(TT07)后: 确认键是 danger-solid(alert 壳的实心红),
           dgr 反而被壳摘掉; 标题恒'提醒窗口', 正文有当前/默认两行对比(.alert-cmp). */
        ti = document.getElementById('spAskTitleTxt').textContent;
        al = md.classList.contains('alert');
        solid = ok.classList.contains('danger-solid');
        dgr = ok.classList.contains('dgr');
        cmp = !!document.querySelector('#spAskForm .alert-cmp');
        window.__srOf = window.fetch; window.__srN = 0;
        window.fetch = function(){ window.__srN++; return window.__srOf.apply(this, arguments); };
        cc.click();
        closed = md.hidden;
        /* 回填(refillSharp)在 handler 的微任务续段里, 同步读不到; 挂定时器先抓值,
           状态还原(spRenderThumb 会重画输入框, 把回填值抹掉)排在它后面(30ms). */
        setTimeout(function(){ window.__srRefill = (document.getElementById('spSharpPath')||{}).value; }, 0);
      }
      return { opened: opened, closed: closed, dgr: dgr, solid: solid, al: al, cmp: cmp, ti: ti }; })();
    /* 空框占位(2026-10-30 用户实测纠错): 操作指引, 不再是状态断言 --
       placeholder 只知道"框空", 编辑清空(未保存)时也显示, "未找到"就成了误报. */
    out.sharpPh = (document.getElementById('spSharpPath') || {}).placeholder;
    /* 空值+保存真点一遍(TT09): 清空输入框点[保存] -- 应弹与[恢复默认]同一条提醒窗口,
       取消不发请求且回填. fetch 计数沿用 srClick 挂的 __srN(还没还原, 第二段 EV 统一还原);
       回填抓值同样要等微任务续段, 排在还原(30ms)之前. */
    out.svClick = (function(){ var el = document.getElementById('spSharpPath');
      var sv = b.querySelector('[data-a="sharp-save"]');
      if (!el || !sv) return { gone: true };
      el.value = '';
      sv.click();
      var ok = document.getElementById('spAskOk'), cc = document.getElementById('spAskCancel');
      var md = document.getElementById('spAsk');
      var opened = !!(ok && cc && !md.hidden);
      var solid = null, cmp = null, closed = null;
      if (opened) {
        solid = ok.classList.contains('danger-solid');
        cmp = !!document.querySelector('#spAskForm .alert-cmp');
        cc.click();
        closed = md.hidden;
        setTimeout(function(){ window.__svRefill = (document.getElementById('spSharpPath') || {}).value; }, 0);
      }
      return { opened: opened, closed: closed, solid: solid, cmp: cmp }; })();
    setTimeout(function(){ SP.thumb = orig; spRenderThumb(); }, 30);
    return JSON.stringify(out);
  })()`);
  const cv = JSON.parse(cvRaw || '{}');
  /* 真点一遍的收尾: 等微任务里的 handler 续段跑完, 读请求计数并还原 fetch. */
  await sleep(400);
  const srSent = JSON.parse(await EV(`(function(){
    var n = (typeof window.__srN === 'number') ? window.__srN : -1;
    var rf = (typeof window.__srRefill === 'string') ? window.__srRefill : null;
    var rf2 = (typeof window.__svRefill === 'string') ? window.__svRefill : null;
    if (window.__srOf) { window.fetch = window.__srOf; window.__srOf = null; }
    return JSON.stringify({ n: n, rf: rf, rf2: rf2 }); })()`) || '{}');
  ok(cv.seg === true && cv.n === 2 && cv.vals[0] === 'off' && cv.vals[1] === 'on' && cv.onIdx >= 0,
    '封面图: 自动寻找封面是 标题+[关|开] 分段(不再是长按钮)', cvRaw);
  ok(cv.longBtn === 0, '封面图: 那颗长文案按钮已删(同一件事不留两个入口)', String(cv.longBtn));
  ok(cv.act === 'cov-auto' && cv.lab === '自动寻找封面?',
    '封面图: 动作名仍是 cov-auto, 标题叫"自动寻找封面"', JSON.stringify([cv.act, cv.lab]));
  ok(cv.q === true && cv.qAct === 'covq' && cv.qCtrl === 'spCovQ' && cv.qTab === 0
    && cv.qExp === 'false' && cv.qInLab === true,
    '封面图: ? 圆点在标题右侧(可聚焦, 收起态 aria-expanded=false)',
    JSON.stringify([cv.qAct, cv.qCtrl, cv.qTab, cv.qExp, cv.qInLab]));
  ok(cv.labH > 0 && cv.labH <= 22,
    '封面图: 标题+? 单行不折行(88px 通用宽度放不下 6 个字, 这一行单独放宽)',
    'labH=' + cv.labH);
  ok(cv.spNote === 0 && cv.noteHidden === true,
    '封面图: 常驻说明行已删, 说明默认收起在 ? 里', JSON.stringify([cv.spNote, cv.noteHidden]));
  ok(/未找到与自定义封面名称匹配/.test(cv.note || '') && /第一张图片/.test(cv.note || '')
    && !/名单里有的/.test(cv.note || ''),
    '封面图: ? 里只留"未找到与自定义封面名称匹配...第一张图片..."', cv.note);
  ok(cv.addInsideCard === true && cv.addInCardBottom === true && cv.addAboveRow === true,
    '封面图: [添加名称]在名单卡内最后一行(在开关行之上, 不再吊在卡外)',
    JSON.stringify([cv.addInsideCard, cv.addInCardBottom, cv.addAboveRow]));
  ok(cv.copyPri === false && cv.copyTxt === '复制路径',
    '封面图: Sharp 位置[复制路径]是中性(辅助动作不该占主按钮)', String(cv.copyPri));
  ok(cv.savePri === true, '封面图: Sharp 位置[保存]是 pri 主按钮', String(cv.savePri));
  ok(!!cv.srReset && cv.srReset.row === true && cv.srReset.lv2 === true && cv.srReset.push === true
    && cv.srReset.txt === '恢复默认' && cv.srReset.dis === cv.srReset.wantDis
    && cv.srReset.realDis === false
    && (cv.srReset.wantDis ? cv.srReset.lock.length > 0 : cv.srReset.lock === ''),
    '封面图: Sharp [恢复默认] 与缓存页同款(lv2 push); §12 A 后用 aria-disabled + data-lock',
    JSON.stringify(cv.srReset));
  /* 2026-11-02: 标题由"提醒窗口"改成动作名"回到自动探测"; 档位 2 档危险(探测没命中则缩略图降级),
     正文仍是 .alert-cmp 的当前/默认两行对比 + 实心红确认键. */
  ok(!!cv.srClick && cv.srClick.opened === true && cv.srClick.ti === '回到自动探测'
    && cv.srClick.al === true && cv.srClick.solid === true && cv.srClick.dgr === false
    && cv.srClick.cmp === true && cv.srClick.closed === true
    && srSent.rf === 'X:/fake/sharp.exe' && srSent.n === 0,
    '封面图: 真点一次[恢复默认]: 提醒窗口(alert 壳+当前/默认对比+实心红确认键)弹出, 取消不发请求且回填输入框',
    JSON.stringify([cv.srClick, srSent]));
  ok(cv.sharpPh === '留空 = 自动查找 sharp',
    '封面图: Sharp 位置空框占位是操作指引"留空 = 自动查找 sharp"(不再用状态断言"未找到 sharp 路径")',
    String(cv.sharpPh));
  ok(!!cv.svClick && cv.svClick.opened === true && cv.svClick.solid === true && cv.svClick.cmp === true
    && cv.svClick.closed === true && srSent.rf2 === 'X:/fake/sharp.exe',
    '封面图: 空值+保存走[恢复默认]同一条提醒窗口流程, 取消不发请求且回填输入框',
    JSON.stringify([cv.svClick, srSent.rf2]));
  ok(!!cv.segOnBg && cv.segOnBg === cv.segAcc2,
    '封面图: 分段选中态是实底 --acc2(与缓存页同款, 用户定案)',
    JSON.stringify([cv.segOnBg, cv.segAcc2]));

  /* 议题二 8.4 的行骨架 / 长名单 / 空名单两态(2026-11-15). 名单内容是**客户端注入的假值**,
     量完原样还原 -- setcheck 的约定是不动配置数据, 这里连一个 POST 都没发. */
  const cv2Raw = await EV(`(function(){
    var of = SP.cfg.covers, oa = SP.cfg.coverAuto;
    var o = {};
    var pick = function(){ return document.querySelector('#spThumbBody .acc[data-acc="covers"]'); };
    var probe = function(name){ var p = document.createElement('span'); p.style.color = 'var(--' + name + ')';
      document.body.appendChild(p); var c = getComputedStyle(p).color; p.parentNode.removeChild(p); return c; };
    /* 1) 三条: 行骨架 + 图标键合计 + 名称区 + 行高 + 滚动容器 */
    SP.cfg.covers = ['cover', 'folder', 'poster'];
    SP.cfg.coverAuto = true;
    spRenderThumb();
    var pane = pick();
    var rows = [].slice.call(pane.querySelectorAll('.cov-row'));
    var f = rows[0];
    var nm = f ? f.querySelector('.cov-name') : null;
    var grip = f ? f.querySelector('.cov-grip') : null;
    var ic = f ? [].slice.call(f.querySelectorAll('.cov-ico')) : [];
    var icSum = 0;
    ic.forEach(function(x, i){ icSum += x.getBoundingClientRect().width + (i ? 6 : 0); });
    var scroll = pane.querySelector('.cov-scroll');
    var card = pane.querySelector('.sp-card');
    o.rows = rows.length;
    o.grip = !!grip;
    o.gripW = grip ? Math.round(grip.getBoundingClientRect().width) : 0;
    o.icons = ic.length;
    o.icSum = Math.round(icSum);
    o.cardW = card ? Math.round(card.getBoundingClientRect().width) : 0;
    o.nameW = nm ? Math.round(nm.getBoundingClientRect().width) : 0;
    o.rowH = f ? +f.getBoundingClientRect().height.toFixed(1) : 0;
    o.rowH2 = rows[1] ? +rows[1].getBoundingClientRect().height.toFixed(1) : 0;
    o.upDownBtns = pane.querySelectorAll('[data-a="cov-up"],[data-a="cov-down"]').length;
    o.scrollMax = scroll ? getComputedStyle(scroll).maxHeight : '';
    o.addLast = !!(card && card.lastElementChild === pane.querySelector('[data-a="cov-add"]'));
    o.addOutsideScroll = !!(scroll && scroll.parentNode === card);
    /* 2) 空名单两态: 两态都要重画说明行(8.8 第 3 条: 不能只在构建时算一次) */
    SP.cfg.covers = []; SP.cfg.coverAuto = true; spRenderThumb();
    var p1 = pick();
    var e1 = p1.querySelector('.emptyline');
    var c1 = p1.querySelector('.sp-card');
    o.emptyOnTxt = e1 ? e1.textContent : '';
    o.emptyOnColor = e1 ? getComputedStyle(e1).color : '';
    o.emptyOnH = c1 ? Math.round(c1.getBoundingClientRect().height) : 0;
    o.emptyOnHasRow = p1.querySelectorAll('.cov-row').length;
    SP.cfg.coverAuto = false; spRenderThumb();
    var p2 = pick();
    var e2 = p2.querySelector('.emptyline');
    var c2 = p2.querySelector('.sp-card');
    o.emptyOffTxt = e2 ? e2.textContent : '';
    o.emptyOffColor = e2 ? getComputedStyle(e2).color : '';
    o.emptyOffH = c2 ? Math.round(c2.getBoundingClientRect().height) : 0;
    o.emptyOnFg2 = probe('fg2');
    o.emptyOffWarn = probe('warn');
    o.emptyOffAlign = e2 ? getComputedStyle(e2).textAlign : '';
    o.emptyOffBg = e2 ? getComputedStyle(e2).backgroundColor : '';
    o.emptyOffBd = e2 ? getComputedStyle(e2).borderTopWidth : '';
    o.emptyOffIcon = e2 ? !!e2.querySelector('svg.cov-warn-ico') : false;
    o.emptyOffIconColor = e2 && e2.querySelector('svg.cov-warn-ico')
      ? getComputedStyle(e2.querySelector('svg.cov-warn-ico')).color : '';
    o.emptyOnIcon = e1 ? !!e1.querySelector('svg.cov-warn-ico') : false;
    /* 3) 还原(假名单与开关原样还回去, 再画一次) */
    SP.cfg.covers = of; SP.cfg.coverAuto = oa; spRenderThumb();
    return JSON.stringify(o);
  })()`) || '{}';
  const cv2 = JSON.parse(cv2Raw);

  ok(cv2.rows === 3 && cv2.grip === true && cv2.gripW === 14 && cv2.icons === 2,
    '封面名单: 每行 = 把手(14) + 名称 + 两颗图标键(改名/移除)',
    JSON.stringify([cv2.rows, cv2.gripW, cv2.icons]));
  ok(cv2.upDownBtns === 0,
    '封面名单: 不再渲染 ↑↓ 两颗按钮(排序交给拖拽与 alt+上下, data-a 分支保留)',
    String(cv2.upDownBtns));
  ok(cv2.icSum >= 57 && cv2.icSum <= 59,
    '封面名单: 两颗图标键合计 58 +- 1(26 x 2 + 间距 6)', String(cv2.icSum));
  /* 名称区按**结构关系**验, 不写死 482: 定案 §8.4.1 的 482 / 210 是样板推算值,
     真实 620 面板卡宽 594, 扣掉把手 14 + 图标 58 + 行内距 18 + 边框 2 = 502;
     361 档卡宽 296 -> 204. 写死样板数会把"正确的实现"判成红. */
  ok(cv2.cardW > 0 && cv2.nameW >= cv2.cardW - 94 && cv2.nameW <= cv2.cardW - 90,
    '封面名单: 名称区 = 卡宽 - 92(把手 14 + 图标 58 + 行内距 18 + 边框 2), 620 档约 502',
    JSON.stringify([cv2.cardW, cv2.nameW]));
  ok(cv2.rowH >= 34 && cv2.rowH <= 37 && cv2.rowH2 >= 33 && cv2.rowH2 <= 36,
    '封面名单: 首行 35.5 / 其余 34.5(+- 1), 行内距 5/9 撑住不撑破',
    JSON.stringify([cv2.rowH, cv2.rowH2]));
  ok(cv2.scrollMax === '214px' && cv2.addOutsideScroll === true,
    '封面名单: 长名单只滚行(max-height 214), 入口在滚动区外常驻',
    JSON.stringify([cv2.scrollMax, cv2.addOutsideScroll]));
  ok(cv2.addLast === true, '封面名单: 虚线入口是卡内最后一个元素', String(cv2.addLast));
  ok(/仅用自动寻找封面/.test(cv2.emptyOnTxt) && cv2.emptyOnColor === cv2.emptyOnFg2
    && cv2.emptyOnColor !== cv2.emptyOffWarn && cv2.emptyOnIcon === false
    && cv2.emptyOnHasRow === 0 && cv2.emptyOnH >= 71 && cv2.emptyOnH <= 75,
    '空名单(自动寻找开): 灰字 --fg2, 无警告号, 文案"暂无自定义名称, 仅用自动寻找封面", 卡高 73 +- 2',
    JSON.stringify([cv2.emptyOnTxt, cv2.emptyOnColor, cv2.emptyOnIcon, cv2.emptyOnH]));
  ok(/自动寻找封面已关闭/.test(cv2.emptyOffTxt) && /文件夹将没有封面/.test(cv2.emptyOffTxt)
    && cv2.emptyOffColor === cv2.emptyOffWarn && cv2.emptyOffIconColor === cv2.emptyOffColor
    && cv2.emptyOffAlign === 'center'
    && cv2.emptyOffBg === 'rgba(0, 0, 0, 0)' && cv2.emptyOffBd === '0px'
    && cv2.emptyOffIcon === true,
    '空名单(自动寻找关): 橙字 --warn 居中, 图标与文字同色, 无底色无边框, 一枚 SVG 警告号',
    JSON.stringify([cv2.emptyOffTxt, cv2.emptyOffColor, cv2.emptyOffIconColor,
      cv2.emptyOffAlign, cv2.emptyOffBg, cv2.emptyOffBd, cv2.emptyOffIcon]));

  /* 真点一次 ?: 这一段是在 H10 之后定的规矩 -- 结构断言抓不到"在, 但不响应". */
  await EV(`document.querySelector('#spThumbBody [data-a="covq"]').click()`);
  await sleep(250);
  const qOpen = await EV(`(function(){
    var q=document.querySelector('#spThumbBody [data-a="covq"]'), n=document.getElementById('spCovQ');
    return JSON.stringify({hidden:n.hidden, exp:q.getAttribute('aria-expanded'), vis:n.getClientRects().length>0});
  })()`);
  const qo = JSON.parse(qOpen || '{}');
  ok(qo.hidden === false && qo.exp === 'true' && qo.vis === true,
    '封面图: 点 ? 展开说明(visible + aria-expanded 同步)', qOpen);
  await EV(`document.querySelector('#spThumbBody [data-a="covq"]').click()`);
  await sleep(250);
  const qShut = await EV(`(function(){
    var q=document.querySelector('#spThumbBody [data-a="covq"]'), n=document.getElementById('spCovQ');
    return JSON.stringify({hidden:n.hidden, exp:q.getAttribute('aria-expanded'), vis:n.getClientRects().length>0});
  })()`);
  const qs = JSON.parse(qShut || '{}');
  ok(qs.hidden === true && qs.exp === 'false' && qs.vis === false,
    '封面图: 再点一次收起(hidden 由 hidden 管, 读屏收起时读不到)', qShut);
  /* 键盘: i[role=button] 不会自动合成 click, 这条守的是那根没接的线. */
  await EV(`(function(){ var q=document.querySelector('#spThumbBody [data-a="covq"]');
    q.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); })()`);
  await sleep(250);
  const qKey = await EV(`(function(){
    var n=document.getElementById('spCovQ');
    return JSON.stringify({hidden:n.hidden});
  })()`);
  ok(JSON.parse(qKey || '{}').hidden === false, '封面图: 键盘回车也能展开 ?(不是只能点)', qKey);
  await EV(`document.querySelector('#spThumbBody [data-a="covq"]').click()`);
  await sleep(200);

  /* 输出格式的 ? (2026-10-30 对标 covq, TT10-13): 结构 + 真点开/收.
     说明从 [jpg|webp] 右侧的行内 note 挪成独立一行 p.sp-qnote(id=spFmtQ). */
  const fq0 = await EV(`(function(){
    var q=document.querySelector('#spThumbBody [data-a="fmtq"]'), n=document.getElementById('spFmtQ');
    if (!q || !n) return '{}';
    return JSON.stringify({ tab:q.tabIndex, ctrl:q.getAttribute('aria-controls'), exp:q.getAttribute('aria-expanded'),
      hidden:n.hidden, sepRow:!q.closest('.grow') && !n.closest('.grow'),
      tag:n.tagName.toLowerCase(), cls:n.className }); })()`);
  const f0 = JSON.parse(fq0 || '{}');
  ok(f0.tab === 0 && f0.ctrl === 'spFmtQ' && f0.exp === 'false' && f0.hidden === true
    && f0.sepRow === true && f0.tag === 'p' && f0.cls === 'sp-qnote',
    '封面图: 输出格式的 ? 可聚焦(收起态 aria-expanded=false), 说明独立成行 p.sp-qnote(不在 [jpg|webp] 行内)', fq0);
  await EV(`document.querySelector('#spThumbBody [data-a="fmtq"]').click()`);
  await sleep(250);
  const fq1 = await EV(`(function(){
    var q=document.querySelector('#spThumbBody [data-a="fmtq"]'), n=document.getElementById('spFmtQ');
    return JSON.stringify({hidden:n.hidden, exp:q.getAttribute('aria-expanded'), vis:n.getClientRects().length>0}); })()`);
  const f1 = JSON.parse(fq1 || '{}');
  ok(f1.hidden === false && f1.exp === 'true' && f1.vis === true,
    '封面图: 真点输出格式的 ?: 说明在分段控件下方展开(visible + aria-expanded 同步)', fq1);
  await EV(`document.querySelector('#spThumbBody [data-a="fmtq"]').click()`);
  await sleep(250);
  const fq2 = await EV(`(function(){
    var q=document.querySelector('#spThumbBody [data-a="fmtq"]'), n=document.getElementById('spFmtQ');
    return JSON.stringify({hidden:n.hidden, exp:q.getAttribute('aria-expanded')}); })()`);
  const f2 = JSON.parse(fq2 || '{}');
  ok(f2.hidden === true && f2.exp === 'false',
    '封面图: 输出格式说明再点一次收起(hidden + aria-expanded=false)', fq2);

  /* TT14(2026-10-30 用户点单): 引擎分段推荐档与播放页(PL17)/搜索页(SR41)同叫法. */
  const eg = await EV(`(function(){
    var labels = null;
    [].slice.call(document.querySelectorAll('#spThumbBody .sp-seg')).forEach(function(s){
      var vs = [].map.call(s.querySelectorAll('button'), function(x){ return x.dataset.v; }).join();
      if (vs === 'auto,sharp,legacy') labels = [].map.call(s.querySelectorAll('button'), function(x){ return x.textContent; });
    });
    return JSON.stringify(labels); })()`);
  ok(JSON.parse(eg || '[]').join() === '(推荐) 自动,sharp,系统自带',
    '封面图: 引擎分段推荐档写"(推荐) 自动"(与播放页/搜索页同叫法)', eg);

  /* TT15-18(2026-10-30 用户点单): Sharp 位置下的"来源:"行(双分支真渲染) +
     当前引擎行去"来自 X"(裁决 A) + 路径框 aria-label. 注入客户端状态重画两遍再还原. */
  const sv = await EV(`(function(){
    var orig = SP.thumb;
    var it = JSON.parse(JSON.stringify(orig.imageThumbs || {}));
    it.sharpActive = 'X:/fake/sharp.exe'; it.sharpPath = 'X:/fake/sharp.exe';
    it.engine = 'sharp'; it.sharpSource = 'manual:X:/fake/node_modules/sharp';
    SP.thumb = Object.assign({}, orig, { imageThumbs: it });
    spRenderThumb();
    var row = document.getElementById('spSharpPath').closest('.sp-linerow');
    var sub = row ? row.querySelector('.sp-sub') : null;
    var sharpTxt = sub ? sub.textContent : '';
    var cur = document.querySelector('#spThumbBody .sp-cur');
    var curFrom = cur ? cur.textContent.indexOf('来自') : -1;
    var curHasVer = !!(cur && /sharp .*libvips/.test(cur.textContent));
    it.engine = 'legacy'; it.sharpActive = ''; it.sharpError = '找不到 sharp';
    SP.thumb = Object.assign({}, orig, { imageThumbs: it });
    spRenderThumb();
    var row2 = document.getElementById('spSharpPath').closest('.sp-linerow');
    var sub2 = row2 ? row2.querySelector('.sp-sub') : null;
    var fbTxt = sub2 ? sub2.textContent : '';
    SP.thumb = orig; spRenderThumb();
    var al = (document.getElementById('spSharpPath') || {}).getAttribute ?
      document.getElementById('spSharpPath').getAttribute('aria-label') : null;
    return JSON.stringify({ sharpTxt: sharpTxt, fbTxt: fbTxt, curFrom: curFrom, curHasVer: curHasVer, al: al });
  })()`);
  const sj = JSON.parse(sv || '{}');
  ok(sj.sharpTxt === '来源 · 手动指定',
    '封面图: Sharp 位置来源行有翻译表(manual→手动指定, 不晒生格式)', sv);
  ok(sj.fbTxt === '来源 · 未生效' && !/都试过了/.test(sj.fbTxt || ''),
    '封面图: 来源行去重(长诊断已搬进 [Sharp], 没生效只留"未生效", 不再重复"都试过了")', sv);
  ok(sj.curFrom === -1 && sj.curHasVer === true,
    '封面图: 当前引擎行不再重复"来自 X"(来源跟路径框走)', sv);
  ok(sj.al === 'Sharp 位置',
    '封面图: Sharp 路径框有 aria-label="Sharp 位置"', String(sj.al));

  /* 批D (2026-11-22) 输出格式状态锁文案纠正: 非 sharp + 本机有 cache 权限时,
     webp 灰格走状态锁, data-lock = FMT_WHY(引擎原因), title 缺席; sharp 档无锁可点.
     注入 SP.thumb.imageThumbs.engine 重画三态, 不碰服务端. */
  const fmtLockRaw = await EV(`(function(){
    var body = document.getElementById('spThumbBody');
    if (!body) return JSON.stringify({err:'no body'});
    var orig = SP.thumb;
    var it = JSON.parse(JSON.stringify(orig.imageThumbs || {}));
    function probe(){
      var seg = null;
      [].slice.call(body.querySelectorAll('.sp-seg')).forEach(function(s){
        var vs = [].map.call(s.querySelectorAll('button'), function(b){ return b.getAttribute('data-v'); });
        if (vs.indexOf('webp') >= 0 && vs.indexOf('jpg') >= 0) seg = s;
      });
      if (!seg) return null;
      function rd(b){ return b ? {
        lock: b.getAttribute('data-lock'),
        hasTitle: b.hasAttribute('title'),
        title: b.getAttribute('title'),
        dis: b.getAttribute('aria-disabled')
      } : null; }
      return { webp: rd(seg.querySelector('button[data-v="webp"]')),
               jpg: rd(seg.querySelector('button[data-v="jpg"]')) };
    }
    it.engine = 'legacy';
    SP.thumb = Object.assign({}, orig, { imageThumbs: it });
    spRenderThumb();
    var legacy = probe();
    it.engine = 'sharp';
    SP.thumb = Object.assign({}, orig, { imageThumbs: it });
    spRenderThumb();
    var sharp = probe();
    SP.thumb = orig; spRenderThumb();
    return JSON.stringify({ legacy: legacy, sharp: sharp,
      constPresent: (typeof FMT_WHY !== 'undefined') });
  })()`);
  const fl = JSON.parse(fmtLockRaw || '{}');
  ok(fl.constPresent === true
    && fl.legacy && fl.legacy.webp
    && fl.legacy.webp.lock === 'webp 仅 sharp 引擎支持生成'
    && fl.legacy.webp.hasTitle === false
    && fl.legacy.webp.dis === 'true',
    '批D 状态锁文案: 非 sharp 本机态 webp 灰格 data-lock=引擎原因句, title 缺席, aria-disabled 保留(不再借权限文案)', fmtLockRaw);
  ok(fl.legacy && fl.legacy.jpg && fl.legacy.jpg.lock === null
    && fl.legacy.jpg.dis === null,
    '批D 状态锁不扩散: 非 sharp 态只禁 webp, jpg 无锁无置灰', fmtLockRaw);
  ok(fl.sharp && fl.sharp.webp && fl.sharp.webp.lock === null
    && fl.sharp.webp.dis === null && fl.sharp.webp.hasTitle === false,
    '批D sharp 档不误伤: webp 无 data-lock 无 title 无 aria-disabled, 可点', fmtLockRaw);

  /* 视频播放页(2026-10-28 重写, 样板 mockup-play-redesign.html, 契约 PL01-12):
     三块折叠面板 + ffmpeg 框里是生效值 + 能力卡两行 + 任务逐条每行可取消.
     全用客户端注入造状态(SP.thumb / SP.jobs 是内存里那份), 不碰服务器;
     [恢复自动]用页内假 fetch 截住提交(只数调用, 不落库), 每行[取消]读完确认框点[取消] --
     两条路都不发任何写请求. */
  await EV(`document.querySelector('#spNav [data-sec="play"]').click()`);
  await sleep(900);
  const pyRaw = await EV(`(async function(){
    var b = document.getElementById('spPlayBody');
    var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
    var out = {};
    var orig = JSON.parse(JSON.stringify(SP.thumb));
    var jobs0 = SP.jobs; SP.jobs = [];

    // 0) 面板顺序 + 老排版已删 + 只读当前行已删(结构性三条, 真实数据即可)
    out.titles = [].map.call(b.querySelectorAll('.acc > .hd > span'),
      function(s){ var t = s.textContent.trim(); return t || null; }).filter(Boolean);
    out.noH3 = !b.querySelector('h3');
    out.noKv = !b.querySelector('.sp-kv');

    // 1) ffmpeg: 注入生效路径 -> 框里就是它 + [复制路径] 中性 + [保存] pri + [恢复自动]; 警示态摘掉
    SP.thumb.ffmpegActive = 'X:/fake/ffmpeg.exe';
    SP.thumb.ffmpeg = '';
    spRenderPlay();
    var ff = b.querySelector('.acc[data-acc="ff"]');
    /* 2026-11-17 拆项: 视频页控件锁只认 play, 选文件仍认 browse; cache 不能留在这页. */
    out.needKeys = [].slice.call(b.querySelectorAll('[data-need]'))
      .map(function(e){ return e.getAttribute('data-need'); }).sort();
    out.needCache = out.needKeys.filter(function(k){ return k === 'cache'; }).length;
    out.needPlay = out.needKeys.filter(function(k){ return k === 'play'; }).length;
    out.pathVal = document.getElementById('spFfmpegPath').value;
    var copyBtn = ff.querySelector('[data-a="ff-copy"]');
    out.copyPri = !!(copyBtn && copyBtn.classList.contains('pri'));
    out.copyTxt = copyBtn ? copyBtn.textContent : '';
    /* 2026-11-02: 蓝从[复制路径]收回[保存]. */
    var ffSaveBtn = ff.querySelector('[data-a="ff-save"]');
    out.savePri = !!(ffSaveBtn && ffSaveBtn.classList.contains('pri'));
    /* PL25(2026-10-30): FFmpeg 来源行统一"来源 · X"间隔点格式, 抓正文断前缀. */
    out.ffSub = (ff.querySelector('.sp-sub') || {}).textContent || '';
    var labEl = ff.querySelector('.lab.lab-top');
    out.lab = labEl ? labEl.textContent : '';
    var autoBtn = ff.querySelector('[data-a="ff-auto"]');
    out.autoTxt = autoBtn ? autoBtn.textContent : '';
    /* 2026-10-30 对标缓存页: [恢复默认]常驻(不再"有生效路径才画"), 置灰判据 = 手填 ffmpeg 为空.
       这一步 ffmpeg='' 是自动态, 按钮必须在灰的. */
    /* §12 A: 置灰改 aria-disabled; 2026-11-17 起状态锁不再挂 data-lock(点了静默),
       所以这里的判据是"灰 + 没有 data-lock + 不是真 disabled". */
    out.autoDis = !!(autoBtn && autoBtn.getAttribute('aria-disabled') === 'true'
      && !autoBtn.getAttribute('data-lock') && !autoBtn.disabled);
    out.noWarnCls = !ff.classList.contains('acc-warn');
    var ffIco0 = ff.querySelector('.hd .wico');   // 恒在, 只看显隐(2026-11-13)
    out.noWico = !ffIco0 || getComputedStyle(ffIco0).display === 'none';

    /* ff-copy 真点一遍(2026-10-30): toast 对象名要跟行标签同词(FFmpeg 位置), 不再是小写'ffmpeg 路径'. */
    copyBtn.click();
    await wait(80);
    out.copyToast = document.getElementById('toast').textContent || '';

    /* [恢复默认]真点一遍(2026-10-30 对标缓存页): 给上手填路径 -> 点按钮弹"提醒窗口"
       (alert 壳 + 实心红确认键), 点[确认]后假 fetch 截住, 断言发出去的是 path:'' 的提交. */
    SP.thumb.ffmpeg = 'X:/fake/ffmpeg.exe';
    spRenderPlay();
    ff = b.querySelector('.acc[data-acc="ff"]');
    autoBtn = ff.querySelector('[data-a="ff-auto"]');
    var calls = [];
    var of = window.fetch;
    window.fetch = function(u, o){
      calls.push({ u: String(u), m: (o || {}).method || 'GET', body: (o || {}).body || null });
      return Promise.resolve({ ok: true, status: 200, json: function(){ return Promise.resolve(SP.thumb); } });
    };
    autoBtn.click();
    var ask = document.getElementById('spAsk'), askOk = document.getElementById('spAskOk');
    out.autoDlg = { opened: !!(ask && askOk && !ask.hidden), shell: '', solid: false };
    if (out.autoDlg.opened) {
      out.autoDlg.shell = ask.classList.contains('alert') ? 'alert' : 'plain';
      out.autoDlg.solid = askOk.classList.contains('danger-solid');
      askOk.click();
    }
    await wait(300);
    window.fetch = of;
    SP.thumb.ffmpeg = '';
    out.autoCalls = calls.filter(function(c){ return /playcfg/.test(c.u) && c.m === 'POST'; })
      .map(function(c){ return c.body; });
    out.autoToast = document.getElementById('toast').textContent || '';

    /* 空值+保存真点一遍(PL23, 2026-10-30): 手填路径在, 清空输入框点[保存] -- 应弹与
       [恢复默认]同一条提醒窗口(alert 壳 + 实心红); 点[取消]不发任何请求(fetch 计数探). */
    SP.thumb.ffmpeg = 'X:/fake/ffmpeg.exe';
    spRenderPlay();
    ff = b.querySelector('.acc[data-acc="ff"]');
    var svBtn = ff.querySelector('[data-a="ff-save"]');
    var svIn = document.getElementById('spFfmpegPath');
    var svN = 0, svOf = window.fetch;
    window.fetch = function(){ svN++; return svOf.apply(this, arguments); };
    svIn.value = '';
    svBtn.click();
    var svAsk = document.getElementById('spAsk'), svOk = document.getElementById('spAskOk');
    out.svDlg = { opened: !!(svAsk && svOk && !svAsk.hidden),
      solid: svOk ? svOk.classList.contains('danger-solid') : null };
    if (out.svDlg.opened) { document.getElementById('spAskCancel').click(); }
    await wait(300);
    window.fetch = svOf;
    out.svNoFetch = svN;
    /* 还原: 下面的"缺 ffmpeg"断言要求自动态(手填路径为空), 不还原它读到的是假路径. */
    SP.thumb.ffmpeg = '';

    // 2) 缺 ffmpeg: 整块 acc-warn + wico; [复制路径]不画, [恢复默认]常驻但置灰
    SP.thumb.ffmpegActive = '';
    spRenderPlay();
    ff = b.querySelector('.acc[data-acc="ff"]');
    out.warnCls = ff.classList.contains('acc-warn');
    var ffIco1 = ff.querySelector('.hd .wico');
    out.wico = !!ffIco1 && getComputedStyle(ffIco1).display !== 'none';
    out.noCopyOnMiss = !ff.querySelector('[data-a="ff-copy"]');
    var missAuto = ff.querySelector('[data-a="ff-auto"]');
    out.autoDisOnMiss = !!(missAuto && missAuto.getAttribute('aria-disabled') === 'true'
      && !missAuto.getAttribute('data-lock') && !missAuto.disabled);
    out.placeholder = document.getElementById('spFfmpegPath').placeholder;
    out.ffAria = document.getElementById('spFfmpegPath').getAttribute('aria-label');
    /* 编码能力标签顶对齐(PL24, 2026-10-30): 行容器 flex-start + 标签带 lab-top,
       与搜索页 Everything 状态卡同款; 原先标签垂直居中悬浮在两行卡中间.
       2026-11-18 标签名由"本机能力"改为"服务器编码能力". */
    var capLab = null;
    [].slice.call(b.querySelectorAll('.acc[data-acc="tr"] .sp-linerow')).some(function(r){
      var l = r.querySelector('.lab');
      if (l && l.textContent === '服务器编码能力') { capLab = l; return true; }
      return false;
    });
    /* alignItems 取的是 getComputedStyle 的**序列化结果**, 而它的拼写会随浏览器版本变:
       CSS Box Alignment 把 flex-start / flex-end 改名为 flow-start / flow-end,
       Chrome 158 (本机 2026-12-10 实测 UA=HeadlessChrome/158.0.0.0) 已按新名序列化.
       实测对照 (同一份 CSS, 只换关键字):
         align-items: flex-start -> computed "flow-start"
         align-items: start      -> computed "start"
         justify-content: flex-start -> computed "flow-start"
       而 el.style.alignItems 回读仍是 "flex-start" -- 即 **声明没变, 只有序列化名变了**.
       所以这里接受两个名. 不锁 Chrome 版本: 锁版本会让整个项目对浏览器升级过敏,
       而这条断言要钉的其实是"标签顶对齐"这个**行为**, 不是它叫哪个名字. */
    const ALIGN_TOP = new Set(['flex-start', 'flow-start', 'start']);
    const capRow = capLab ? getComputedStyle(capLab.parentNode).alignItems : '';
    out.capTop = capLab ? { row: capRow, isTop: ALIGN_TOP.has(capRow),
      top: capLab.classList.contains('lab-top') } : null;

    // 3) 能力卡两行; 注入全不可用 -> 两行都挂 .sz.no 且与 --warn 同色
    SP.thumb.encoders = { x264: false, hardware: [] };
    spRenderPlay();
    out.capRows = [].map.call(b.querySelectorAll('.acc[data-acc="tr"] .sp-item .nm'),
      function(n){ return n.textContent; });
    var noEls = b.querySelectorAll('.acc[data-acc="tr"] .sp-item .sz.no');
    out.capNoN = noEls.length;
    var probe = document.createElement('span'); probe.style.color = 'var(--warn)';
    document.body.appendChild(probe);
    out.warnColor = getComputedStyle(probe).color;
    probe.parentNode.removeChild(probe);
    out.capNoColor = noEls.length ? getComputedStyle(noEls[0]).color : '';

    // 4) 引擎分段选中实底 --acc2; ? 圆点开合(点两下 + 键盘回车)
    var probe2 = document.createElement('span'); probe2.style.background = 'var(--acc2)';
    document.body.appendChild(probe2);
    out.acc2 = getComputedStyle(probe2).backgroundColor;
    probe2.parentNode.removeChild(probe2);
    var segOn = b.querySelector('.acc[data-acc="tr"] .sp-seg button[aria-pressed="true"]');
    out.segOnBg = segOn ? getComputedStyle(segOn).backgroundColor : '';
    out.segFirst = (b.querySelector('.acc[data-acc="tr"] .sp-seg button') || {}).textContent || '';
    var q = b.querySelector('[data-a="trq"]');
    var qn = document.getElementById('spTrQ');
    out.qTxt = qn ? qn.textContent : '';
    q.click(); await wait(80);
    out.qOpen = qn ? !qn.hidden : null;
    out.qAriaOpen = q.getAttribute('aria-expanded');
    q.click(); await wait(80);
    out.qClosed = qn ? qn.hidden : null;
    out.qAriaClosed = q.getAttribute('aria-expanded');
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(80);
    out.qKb = qn ? !qn.hidden : null;
    q.click(); await wait(80);

    // 5) 任务逐条 + 每行[取消](data-i); 第一条不带"排队中", 后面的带
    SP.jobs = [
      { rel: 'a/b/海边 4K.mkv', pct: 42, stage: '视频重编码', tier: 2, speed: '3.1x', audioIdx: 0, forced: false },
      { rel: 'c/旧录像.avi', pct: null, stage: '换容器(无损)', tier: 0, speed: '', audioIdx: 1, forced: false },
      { rel: 'd/演唱会.wmv', pct: 7, stage: '', tier: 1, speed: '', audioIdx: 0, forced: true },
    ];
    SP.thumb.encoders = { x264: true, hardware: [{ can: true, label: 'NVENC (NVIDIA)' }] };
    spRenderPlay();
    var jb = b.querySelector('.acc[data-acc="job"] > .bd');
    out.jobRows = jb.querySelectorAll('.sp-item.job').length;
    out.jobIs = [].map.call(jb.querySelectorAll('[data-a="job-cancel"]'), function(x){ return x.dataset.i; });
    out.jobQueued = [].map.call(jb.querySelectorAll('.sp-item.job .sz i'), function(x){ return /排队中/.test(x.textContent); });
    out.jobLine = document.getElementById('spJobLine').textContent;

    // 6) 每行[取消]真点一遍: 确认框带那一行的片名(data-i 生效), 点[取消]不发写请求
    var calls2 = [];
    window.fetch = function(u, o){
      calls2.push({ u: String(u), m: (o || {}).method || 'GET' });
      return of.apply(window, arguments);
    };
    jb.querySelectorAll('[data-a="job-cancel"]')[1].click();
    await wait(300);
    var ask = document.getElementById('spAsk');
    out.cxOpen = !ask.hidden;
    out.cxTitle = document.getElementById('spAskTitleTxt').textContent;
    out.cxBody = document.getElementById('spAskForm').textContent || '';
    out.cxOk = document.getElementById('spAskOk').textContent;
    document.getElementById('spAskCancel').click();
    await wait(200);
    out.cxPostAfterCancel = calls2.filter(function(c){ return /play\\/cancel/.test(c.u) && c.m === 'POST'; }).length;
    out.cxClosed = ask.hidden;
    window.fetch = of;

    // 7) 折叠开合(2026-11-12 改口径): 收起 ffmpeg -> 重画不弹回(SP.acc 记住) ->
    //    重新进分区**按本地记录读回**(仍收起), 不再无条件全展开.
    //    ⚠ 先清掉本地记录, 否则这一条会吃到前面用例留下的状态.
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}
    b.querySelector('.acc[data-acc="ff"] .hd').click();
    spRenderPlay();
    out.accPersist = b.querySelector('.acc[data-acc="ff"]').classList.contains('open');
    await spLoadSec('play');
    await wait(200);
    out.accReset = [].map.call(b.querySelectorAll('.acc'), function(p){ return p.classList.contains('open'); });
    out.accStore = (function(){ try { return localStorage.getItem('fb-sp-acc'); } catch(_) { return null; } })();
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}   // 收尾: 不留脏状态

    // 8) [刷新]那条路: spLoadJobs 拉到快照后重画整块 .bd(临时实例此刻是 0 个任务 ->
    //    注入的假任务必须被清掉, 证明卡不再停在旧任务上)
    SP.jobs = [{ rel: 'a/b/假任务.mkv', pct: 10, stage: '', tier: 1, audioIdx: 0, forced: false }];
    spRenderPlay();
    if(typeof SP!=="undefined"&&SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs)SyncBus.specs[k].frozen=false;}
    await spLoadJobs();
    if(typeof SP!=="undefined"&&SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs){var s=SyncBus.specs[k];if(s.mode!=="stream")s.frozen=true;}}
    out.refreshRows = b.querySelectorAll('.sp-item.job').length;
    out.refreshLine = document.getElementById('spJobLine').textContent;
    var jd = SyncBus.specs.jobs;
    out.jobsDebug = JSON.stringify({ admin: !!SP.admin, frozen: !!jd.frozen, active: !!jd.active,
      seq: jd.seq, busy: !!jd.busy, n: (SP.jobs || []).length, lastRun: jd.lastRun });

    // 9) 两颗动作按钮的落点(2026-10-29 用户点单, 与搜索页 SR39 同款): foot 左缘与值列对齐.
    /* 本页只有转码器/转换队列两块 .sp-foot(FFmpeg 面板用 .btnrow, 本来就在值列里).
       量的还是实际盒模型: foot 左缘减能力卡左缘, 对齐即 0. */
    out.footMl = [].map.call(b.querySelectorAll('.acc .sp-foot'),
      function(f){ return getComputedStyle(f).marginLeft; });
    var capcard = b.querySelector('.acc[data-acc="tr"] .capcard');
    var foot9 = b.querySelector('.acc[data-acc="tr"] .sp-foot');
    out.footOff = (capcard && foot9)
      ? +(foot9.getBoundingClientRect().left - capcard.getBoundingClientRect().left).toFixed(1) : 9999;

    // 10) 两句常驻小注移除(2026-10-29 用户点单, 契约 PL15/PL16):
    //     [重新检测硬件]旁不再挂耗时说明; 队列空闲档不画场景说明, 有任务那句保留.
    /* 空闲/有任务两档分开量: 只量"有任务"档的话, 空闲档那句被人挂回来不会红. */
    out.trFootNoteN = b.querySelectorAll('.acc[data-acc="tr"] .sp-foot .sp-note').length;
    SP.jobs = [];
    spRenderPlay();
    var jbEmpty = b.querySelector('.acc[data-acc="job"] > .bd');
    out.jobEmptyNoteN = jbEmpty.querySelectorAll(':scope > .sp-note').length;
    SP.jobs = [{ rel: 'a/x.mkv', pct: 10, stage: '', tier: 1, audioIdx: 0, forced: false }];
    spRenderPlay();
    var jbFull = b.querySelector('.acc[data-acc="job"] > .bd');
    var fullNote = jbFull.querySelector(':scope > .sp-note');
    out.jobFullNoteN = fullNote ? 1 : 0;
    out.jobFullNoteTxt = fullNote ? fullNote.textContent : '';

    // 还原: 后面的分区不该看到假数据
    SP.thumb = orig;
    SP.jobs = jobs0;
    spRenderPlay();
    return JSON.stringify(out);
  })()`);
  const py = JSON.parse(pyRaw || '{}');
  ok(!!pyRaw, '视频播放页交互块跑完(没有 JS 异常)', pyRaw ? '' : 'EV 返回空');
  ok((py.needCache || 0) === 0 && (py.needPlay || 0) >= 7
    && (py.needKeys || []).indexOf('browse') >= 0,
    '视频播放页: 配置控件声明 play, 选文件仍声明 browse, 本页无 cache 锁键',
    JSON.stringify({ keys: py.needKeys, cache: py.needCache, play: py.needPlay }));
  const playReqSrc = fnBodyOf('spFfSave') + fnBodyOf('spOnPlay');
  ok((playReqSrc.match(/\/api\/playcfg/g) || []).length === 3
    && !/\/api\/thumbcache/.test(playReqSrc)
    && /action: 'ffmpeg'/.test(fnBodyOf('spFfSave'))
    && /action: 'transcoder'/.test(fnBodyOf('spOnPlay'))
    && /action: 'probe'/.test(fnBodyOf('spOnPlay')),
    '视频播放页: ffmpeg / transcoder / probe 三处提交都改走 playcfg', (playReqSrc.match(/\/api\/playcfg/g) || []).length);
  ok(JSON.stringify(py.titles) === JSON.stringify(['FFmpeg', '转码器', '转换队列']),
    '视频播放页: 三个折叠面板依次是 FFmpeg / 转码器 / 转换队列', JSON.stringify(py.titles));
  ok(py.noH3 === true, '视频播放页: 老排版 h3 分节已删');
  ok(py.noKv === true, '视频播放页: 只读[当前]行已删(框里就是值)');
  ok(py.pathVal === 'X:/fake/ffmpeg.exe', '视频播放页: 路径框里是当前生效的那份 ffmpeg', py.pathVal);
  ok(py.copyPri === false && py.copyTxt === '复制路径', '视频播放页: [复制路径]是中性(辅助动作)',
    JSON.stringify([py.copyPri, py.copyTxt]));
  ok(py.savePri === true, '视频播放页: FFmpeg 位置[保存]是 pri 主按钮', String(py.savePri));
  ok(/^来源 · /.test(py.ffSub || ''),
    '视频播放页: FFmpeg 来源行是"来源 · X"间隔点格式(三处统一)', py.ffSub);
  ok(py.lab === 'FFmpeg 位置', '视频播放页: FFmpeg 路径行标签是"FFmpeg 位置"(与 Sharp 位置/缓存位置同尺)', py.lab);
  ok(py.copyToast === '已复制: FFmpeg 位置', '视频播放页: 复制 toast 对象名是"FFmpeg 位置"', py.copyToast);
  ok(py.autoTxt === '恢复默认' && py.autoDis === true,
    '视频播放页: [恢复默认]常驻(自动态置灰, 不再"有生效路径才画")',
    JSON.stringify([py.autoTxt, py.autoDis]));
  ok(py.noWarnCls === true && py.noWico === true, '视频播放页: 有生效路径时不带警示态',
    JSON.stringify([py.noWarnCls, py.noWico]));
  ok(py.autoDlg.opened === true && py.autoDlg.shell === 'alert' && py.autoDlg.solid === true,
    '视频播放页: [恢复默认]弹"提醒窗口"(alert 壳 + 实心红确认键)', JSON.stringify(py.autoDlg));
  ok(Array.isArray(py.autoCalls) && py.autoCalls.length === 1
    && /"action":"ffmpeg"/.test(py.autoCalls[0] || '') && /"path":""/.test(py.autoCalls[0] || ''),
    '视频播放页: [恢复默认]确认后向 playcfg 发出 path 为空的 ffmpeg 提交(=回到自动找)', JSON.stringify(py.autoCalls));
  ok(/已改回自动查找/.test(py.autoToast || ''), '视频播放页: [恢复默认]有"已改回自动查找"反馈', py.autoToast);
  ok(py.warnCls === true && py.wico === true, '视频播放页: 缺 ffmpeg 时整块升 acc-warn(面板级警示)',
    JSON.stringify([py.warnCls, py.wico]));
  ok(py.noCopyOnMiss === true && py.autoDisOnMiss === true,
    '视频播放页: 缺 ffmpeg 时[复制路径]不画, [恢复默认]置灰',
    JSON.stringify([py.noCopyOnMiss, py.autoDisOnMiss]));
  ok(py.placeholder === '留空 = 自动查找 ffmpeg',
    '视频播放页: 缺 ffmpeg 时空框占位是操作指引"留空 = 自动查找 ffmpeg"(不再用状态断言"未找到 ffmpeg")',
    py.placeholder);
  ok(py.ffAria === 'FFmpeg 位置',
    '视频播放页: ffmpeg 输入框 aria-label 是"FFmpeg 位置"("位置"统一与加空格两轮漏网的 aria 补齐)', py.ffAria);
  ok(py.svDlg.opened === true && py.svDlg.solid === true && py.svNoFetch === 0,
    '视频播放页: 空值+保存走[恢复默认]同一条提醒窗口流程(alert 壳实心红), 取消不发请求',
    JSON.stringify([py.svDlg, py.svNoFetch]));
  // isTop 由页面侧按 ALIGN_TOP 判定(见 capTop 那段注释): flex-start / flow-start / start 都算顶对齐.
  ok(!!py.capTop && py.capTop.isTop === true && py.capTop.top === true,
    '视频播放页: 编码能力标签顶对齐第一行(与搜索页 Everything 状态卡同款, 不再垂直居中悬浮)',
    JSON.stringify(py.capTop));
  ok(JSON.stringify(py.capRows) === JSON.stringify(['软件 libx264', '硬件编码']),
    '视频播放页: 编码能力卡两行(软件 libx264 / 硬件编码)', JSON.stringify(py.capRows));
  ok(py.capNoN === 2 && py.capNoColor === py.warnColor,
    '视频播放页: 不可用的状态词走警示色(与 --warn 同色)', JSON.stringify([py.capNoN, py.capNoColor]));
  ok(!!py.segOnBg && py.segOnBg === py.acc2, '视频播放页: 分段选中态是实底 --acc2(与封面图/缓存同族)',
    JSON.stringify([py.segOnBg, py.acc2]));
  ok(py.qOpen === true && py.qAriaOpen === 'true' && py.qClosed === true && py.qAriaClosed === 'false',
    '视频播放页: 引擎 ? 圆点开合正常(spTrQ)', JSON.stringify([py.qOpen, py.qAriaOpen, py.qClosed, py.qAriaClosed]));
  ok(py.qKb === true, '视频播放页: 键盘回车也能展开 ?(不是只能点)');
  ok(py.segFirst === '(推荐) 自动' && /只用软件 = 只用 CPU 进行/.test(py.qTxt)
    && /只用硬件 = 只用 硬件 进行/.test(py.qTxt),
    '视频播放页: 推荐档写"(推荐) 自动", ? 里三行说明按用户原文(2026-10-30)',
    JSON.stringify([py.segFirst, py.qTxt]));
  ok(py.jobRows === 3 && JSON.stringify(py.jobIs) === JSON.stringify(['0', '1', '2']),
    '视频播放页: 任务逐条列出, 每行一颗[取消](data-i 定位单任务)', JSON.stringify([py.jobRows, py.jobIs]));
  ok(JSON.stringify(py.jobQueued) === JSON.stringify([false, true, true]),
    '视频播放页: 只有第二条起标"排队中"(第一条正在转)', JSON.stringify(py.jobQueued));
  ok(/海边 4K\.mkv/.test(py.jobLine || ''), '视频播放页: 状态行仍报第一条(spJobLine 还在, spLoadJobs 更新它)',
    py.jobLine);
  /* 2026-11-02: 从普通 spConfirm 换成提醒窗口 2 档危险, 标题由恒"确认"改成动作名"取消任务". */
  ok(py.cxOpen === true && py.cxTitle === '取消任务' && py.cxOk === '取消任务'
    && /旧录像\.avi/.test(py.cxBody || ''),
    '视频播放页: 每行[取消]弹确认框且带那一行的片名(data-i 生效, 不是永远 jobs[0])',
    JSON.stringify([py.cxTitle, py.cxOk, (py.cxBody || '').slice(0, 40)]));
  ok(py.cxPostAfterCancel === 0 && py.cxClosed === true, '视频播放页: 确认框点[取消]不发写请求',
    JSON.stringify([py.cxPostAfterCancel, py.cxClosed]));
  ok(py.accPersist === false, '视频播放页: 收起状态扛得住重画(SP.acc 记住了)');
  ok(JSON.stringify(py.accReset) === JSON.stringify([false, true, true])
    && /"ff":false/.test(py.accStore || ''),
    '视频播放页: 重新进分区按本地记录读回(ff 仍收起, 不再无条件全展开)',
    JSON.stringify([py.accReset, py.accStore]));
  ok(py.refreshRows === 0 && /空闲/.test(py.refreshLine || ''),
    '视频播放页: [刷新]拉到快照后整块 .bd 重画(卡不再停在旧任务上)',
    JSON.stringify([py.refreshRows, py.refreshLine, py.jobsDebug]));
  /* 2026-10-29 用户点单('像上面一样操作'): [重新检测硬件]与[刷新]从标签列底下挪到值列一侧
     (与搜索页 SR39 同款, 98 = 88 + 10). 两块 foot 一起断(footMl 都 98px) + 实际对齐量
     (footOff = 0) -- 只断 margin 值挡不住选择器被改坏. */
  ok(py.footMl && py.footMl.length === 2
    && py.footMl.every(function(x){ return x === '98px'; }) && py.footOff === 0,
    '视频播放页: [重新检测硬件]与[刷新]左缘对齐值列(桌面缩进 98, 361 档归零)',
    JSON.stringify([py.footMl, py.footOff]));
  /* 2026-10-29 用户点单(移除两句常驻小注): [重新检测硬件]旁的耗时说明 + 队列空闲档的
     场景说明. 三档一起钉: tr foot 0 条 / 队列空闲 0 条 / 队列有任务 1 条且还是那句
     "每行的 [取消]" -- 有任务那句是作用范围说明, 不在点单范围, 别顺手删. */
  ok(py.trFootNoteN === 0 && py.jobEmptyNoteN === 0 && py.jobFullNoteN === 1
    && /每行的 \[取消\]/.test(py.jobFullNoteTxt || ''),
    '视频播放页: [重新检测硬件]旁不再挂说明, 队列空闲时不挂"排队"注记(有任务那句仍在)',
    JSON.stringify([py.trFootNoteN, py.jobEmptyNoteN, py.jobFullNoteN, py.jobFullNoteTxt]));

  /* 搜索与索引页(2026-10-29 重写, 样板 mockup-search-redesign.html, 契约 SR01-16):
     四块折叠面板(2026-11-13 起 [Everything] 独立) + 索引只读路径行 + 扫描进度.
     全部用客户端注入造状态(SP.search 是内存里那份), 不点[应用]/[重建]/[删除] --
     这一块一个写请求都不发. */
  await EV(`document.querySelector('#spNav [data-sec="search"]').click()`);
  await sleep(1200);
  const srRaw = await EV(`(async function(){
    var b = document.getElementById('spSearchBody');
    var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
    var out = {};
    var orig = JSON.parse(JSON.stringify(SP.search));
    /* 0a) 服务端这一版新增的字段(2026-10-29): 真去问一次接口, 不看前端怎么用.
           starting / startingMs 是"启动中"这一维的来源, retryInMs 是重试倒计时的来源.
           只读(GET probe=1), 不改任何配置 -- 前端把字段读错了这套注入式断言照样会绿,
           所以必须另有一条贴着真接口的. */
    var liveS = (await (await fetch('/api/searchcfg?probe=1')).json()).status.everything;
    out.liveStart = ('starting' in liveS) && ('startingMs' in liveS);
    out.liveRetry = ('retryInMs' in liveS);
    var mk = function(patch){
      var o = {
        cfg: { engine: 'auto', scanLimit: 0, resultMax: 500, staleHours: 12, rebuildHours: 24,
          evTimeoutMs: 4000, evCooldownMs: 0 },
        /* 服务端 /api/searchcfg 会带 defaults(SEARCH_CFG_DEFAULT); 议题五的置灰判据就吃它.
           夹具不补这一项, 判据永远拿不到数据(按"可以点"处理), 实现对错根本看不出来. */
        defaults: { scanLimit: 0, resultMax: 500, staleHours: 12, rebuildHours: 24,
          evTimeoutMs: 4000, evCooldownMs: 0 },
        envLocked: [],
        status: {
          indexFile: 'E:/fake/search.idx', indexBytes: 8808038,
          indexSavedAt: Date.now() - 3 * 3600e3,
          indexed: 12845, dirs: 1120, rootNames: ['电影', '剧集'], indexCoversRoots: true,
          stale: false, scanning: false, dirsDone: 0, pendingDirs: 0, scanError: '',
          indexMaintained: true, lastQuery: { ms: 12, at: Date.now() - 60000, engine: 'everything', fellBack: false },
          everything: { ready: true, db: true, version: '1.5.0 (x64)', error: '',
            gaveUp: false, restarts: 0 }
        }
      };
      patch = patch || {};
      if (patch.cfg) for (var k in patch.cfg) o.cfg[k] = patch.cfg[k];
      if (patch.status) for (var k2 in patch.status) o.status[k2] = patch.status[k2];
      /* 夹具必须与服务端同口径(2026-10-29): 服务端 evStatus().wanted 与 indexMaintained
         都由 engine 派生, 一个页面判断的是"Everything 在不在用", 另一个是"索引要不要维护".
         以前这两个字段在夹具里各写各的, 造出了 engine=everything 而 indexMaintained=true
         这种服务端不存在的组合 -- 产品里真实跑的那条分支(未使用)没被点到, 状态卡判反了
         也一直绿. 关键: 派生在合并 patch 之后做, 否则 patch 里手写的值又会把口径掰回去. */
      /* 2026-11-13: 四层标签行 + 组件健康判据要看这些字段. 各 patch 只写自己关心的,
         其余在这里补服务端 evStatus() 同款缺省, 免得 !undefined 把三角判成"坏". */
      o.status.everything = Object.assign({
        dll: true, helper: true, dllOk: true, checkedAt: Date.now() - 5000,
        cooldownMs: 0, timeoutMs: 4000, starting: false, startingMs: 0,
        retryInMs: 0, ready: true, db: true, error: '', version: '1.5.0 (x64)',
        gaveUp: false, restarts: 0,
      }, o.status.everything || {});
      o.status.engine = o.status.engine || o.cfg.engine;
      o.status.everything.wanted = o.cfg.engine !== 'index';
      o.status.indexMaintained = o.cfg.engine !== 'everything';
      return o;
    };

    // 0) 结构: 四块面板依次(2026-11-13 拆出 [Everything]); 老排版 h3 与 .sp-kv 全删
    SP.search = mk();
    spRenderSearch();
    out.titles = [].map.call(b.querySelectorAll('.acc > .hd > span'),
      function(s){ return s.textContent.trim(); }).filter(Boolean);
    out.noH3 = !b.querySelector('h3');
    out.noKv = !b.querySelector('.sp-kv');
    /* 0b) 文案三处(2026-10-29 用户定案): 左标签 "用哪个" -> "引擎"; 第三档按钮写
           "只用 内置索引"(与"只用 Everything"同一种"只用 + 空格 + 名词"的读法);
           [刷新]旁边那句"重新探一次 Everything..."移除. */
    out.engLabs = [].map.call(b.querySelectorAll('.acc[data-acc="sreng"] .sp-linerow .lab'),
      function(l){ return l.textContent.trim(); });
    out.engLab = out.engLabs.filter(function(x){ return x !== '当前引擎' && /引擎/.test(x); })[0] || '';
    /* 2026-11-13: 查询历史从独立的 .sp-sub 附注行并进 [当前引擎] 读数行(见计划 §26),
       所以采集点改成 .grow.sp-cur; 取整行文本, 各条断言只认其中的片段. */
    var evNote = function(){
      var q = b.querySelector('.acc[data-acc="sreng"] .grow.sp-cur');
      return q ? q.textContent.trim() : '';
    };
    var curRow = b.querySelector('.acc[data-acc="sreng"] .grow.sp-cur');
    out.curEngLab = curRow && curRow.parentNode.querySelector('.lab')
      ? curRow.parentNode.querySelector('.lab').textContent.trim() : '';
    out.curEngTxt = curRow ? curRow.textContent.trim() : '';
    var segBtns = b.querySelectorAll('.acc[data-acc="sreng"] .sp-seg button');
    out.segIdxTxt = segBtns.length ? segBtns[segBtns.length - 1].textContent : '';
    out.refNoteN = b.querySelectorAll('.acc[data-acc="everything"] .sp-foot .sp-note').length;

    // 1) 已连上: 四层固定标签行(组件 / 助手 / 主程序 / 探测)
    var eng = b.querySelector('.acc[data-acc="everything"]');
    var rows = eng.querySelectorAll('.capcard .sp-item');
    out.evRows = rows.length;
    out.evRow1 = rows[0] ? rows[0].textContent : '';
    out.evRow2 = rows[1] ? rows[1].textContent : '';
    out.evStatusWord = rows[0] && rows[0].querySelector('.sz') ? rows[0].querySelector('.sz').textContent : '';
    /* 2026-11-15 议题七 13.5: 版本从行1("组件")挪到行3("主程序") -- 它本来就是探活时主程序
       回包的字段. 断言跟着挪, 否则"版本不显示在第 1 行"会被误读成"版本丢了"去回滚. */
    out.evRow3Word = rows[2] && rows[2].querySelector('.sz') ? rows[2].querySelector('.sz').textContent : '';
    /* 2026-11-13 语义重整: 卡内主语改成四层标签, 不再用 "Everything 服务" 把三层糊成一个词. */
    out.evName = rows[0] && rows[0].querySelector('.nm') ? rows[0].querySelector('.nm').textContent : '';
    out.evNames = [].map.call(rows, function(r){ var n = r.querySelector('.nm'); return n ? n.textContent.trim() : ''; });
    out.evErrP = eng.querySelectorAll('.sp-warn').length;

    /* 1a) 缺助手脚本: 文案里的扩展名必须是 .ps1 -- 实际文件就是 ev-helper.ps1, 以前这里写成
       .exe, 而紧跟其下的故障原文写的是 .ps1, 同一屏两个扩展名互相矛盾(议题七 13.6).
       这条分支只有手动删文件才触发, 所以只写在源码里没人能发现; 用 mock 把它钉住. */
    SP.search = mk({ status: { everything: { helper: false, dll: true } } });
    spRenderSearch();
    var engPs1 = b.querySelector('.acc[data-acc="everything"]');
    out.evPs1 = engPs1 && engPs1.querySelector('.capcard .sp-item .sz')
      ? engPs1.querySelector('.capcard .sp-item .sz').textContent : '';
    SP.search = mk();
    spRenderSearch();

    /* 1e) 上限与节奏的[恢复默认]置灰(议题五 §11): 六项全等于 defaults -> 灰; 改一项 -> 亮.
       改前实测是"六项全是默认, 按钮却亮着", 点一下发 POST 写一条"已恢复默认"日志, 六项一个没变. */
    var defBtnA = b.querySelector('[data-a="sr-default"]');
    out.srDefOff = !!(defBtnA && defBtnA.getAttribute('aria-disabled') === 'true'
      && !defBtnA.getAttribute('data-lock') && !defBtnA.disabled);
    SP.search = mk({ cfg: { resultMax: 800 } });
    spRenderSearch();
    var defBtnB = b.querySelector('[data-a="sr-default"]');
    out.srDefOn = !!(defBtnB && defBtnB.getAttribute('aria-disabled') !== 'true'
      && !defBtnB.disabled);
    SP.search = mk();
    spRenderSearch();

    /* 1b) [当前引擎] 附注按 lastQuery.engine 分四档(2026-10-29 定案,
           2026-11-13 从 Everything 状态卡行2 搬到 [搜索引擎]). 以前只有"有没有 at"一档:
           缺 at -> 写"还没搜过", 有 at -> 报耗时. 两个毛病:
           a) at 是服务端进程内的 searchLast, 重启归零, "还没搜过"会被读成"从来没搜过";
           b) ms 是 evMs, 走内置索引兜底或查询失败时都是 0, 照旧报 <1 ms 等于替 Everything 编答复.
           现在: 无样本不画右槽; engine=index 报路; engine=none 报没问到; 只有真走过 Everything 才报耗时.
           夹具必须带 engine -- 服务端 searchLast 永远有这四个字段之一, 不带就是造服务端不存在的组合. */
    SP.search = mk({ status: { lastQuery: { ms: 12, engine: 'everything', fellBack: false } } });
    spRenderSearch();
    out.noAtRow2 = evNote();
    out.noAtSz = b.querySelectorAll('.acc[data-acc="sreng"] .sp-sub').length ? 'yes' : '';    SP.search = mk({ status: { lastQuery: { ms: 0, at: Date.now() - 5000, engine: 'everything', fellBack: false } } });
    spRenderSearch();
    out.zeroMsTxt = evNote();
    SP.search = mk({ status: { lastQuery: { ms: 0, at: Date.now() - 5000, engine: 'index', fellBack: true } } });
    spRenderSearch();
    out.fbIdxTxt = evNote();
    SP.search = mk({ status: { lastQuery: { ms: 0, at: Date.now() - 5000, engine: 'none',
      err: 'Everything 查询失败或超时', fellBack: false } } });
    spRenderSearch();
    out.noneTxt = evNote();
    /* 1c) 连续 2 次没答上: 单次只是"上次没问到"(正常色), 连续才升级成警示色 + 带次数.
           fails 由服务端 evFailStreak 数(问成功归零, 本轮不问它也归零), 前端只管画. */
    SP.search = mk({ status: { lastQuery: { ms: 0, at: Date.now() - 5000, engine: 'none',
      err: 'Everything 查询失败或超时', fellBack: false, fails: 2 } } });
    spRenderSearch();
    /* 2026-11-13: 警示色从独立的 .sp-sub 附注行挪到读数行里那一段 .no 上 (见计划 §26.2) */
    var nc = b.querySelector('.acc[data-acc="sreng"] .sp-cur .no');
    out.streakTxt = evNote();
    out.streakColor = nc ? getComputedStyle(nc).color : '';
    out.streakNoN = b.querySelectorAll('.acc[data-acc="sreng"] .sp-cur .no').length;

    /* 1d) 启动中(2026-10-29 用户报的那一条, 2026-11-13 换成四层读法): 助手是保存时
           **异步**拉起来的, 这一秒里 ready 还是 false. 以前只有"连上/没连上"两维, 卡片把
           这段正常的启动过程画成假故障. 现在助手行走中性"正在启动", 主程序行写"等待助手就绪",
           整张卡不许升警示色. */
    SP.search = mk({ status: { everything: { ready: false, db: false, version: '', error: '',
      starting: true, startingMs: 400 } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.startRows = rows.length;
    out.startTxt = rows[1]
      ? (rows[1].textContent + ' / ' + (rows[2] ? rows[2].textContent : '')) : '';
    out.startNoN = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sz.no').length;
    out.startDead = /没连上|搜索不可用/.test(
      b.querySelector('.acc[data-acc="everything"] .capcard').textContent);

    /* 1e) 助手崩了在等 30 秒重拉: 说"正在重启" + 倒计时, 不是"没连上" -- 它在自己修,
           这两种状态要人做的事完全不同. */
    SP.search = mk({ status: { everything: { ready: false, db: false, version: '',
      error: '助手进程退出(code 1)', retryInMs: 24000 } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.retryTxt = rows[1]
      ? (rows[1].textContent + ' / ' + (rows[2] ? rows[2].textContent : '')) : '';
    out.retryNoN = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sz.no').length;

    /* 1f) 起了 9 秒还没就绪: 不许一直说"正在启动"(startEverything 等就绪行本来就没有超时),
           要降级成"没连上"并给出这条原因, 不能只留兜底句"Everything 助手没就绪". */
    SP.search = mk({ cfg: { engine: 'everything' },
      status: { everything: { ready: false, db: false, version: '', error: '',
        starting: true, startingMs: 9000 } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.stuckTxt = rows[1]
      ? (rows[1].textContent + ' / ' + (rows[2] ? rows[2].textContent : '')) : '';

    /* 1g) 切引擎后自动重探: 统一总线用 evwait once 域推进. 桩 spec.fetch 两轮后就绪,
           断言 pending 真的被 done 清掉, 不再依赖 spAwaitEvReady 的私有 300ms 链.
           这段要真跑总线, 先解冻, 结束再冻回去. */
    if(typeof SP!=="undefined"&&SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs)SyncBus.specs[k].frozen=false;}
    var evSpec = SyncBus.specs.evwait;
    var realEvFetch = evSpec.fetch;
    var polls = 0;
    evSpec.fetch = function(){
      polls++;
      return Promise.resolve({ status: { everything: polls >= 2
        ? { ready: true, db: true, version: '1.5.0 (x64)', error: '' }
        : { ready: false, db: false, version: '', error: '', starting: true, startingMs: 50 } } });
    };
    SP.search = mk({ status: { everything: { ready: false, db: false, version: '',
      error: '', starting: true, startingMs: 50 } } });
    spRenderSearch();
    var tw = Date.now();
    await spSyncKick('evwait');
    if (evSpec.pending) await spSyncKick('evwait');
    out.waitPolls = polls;
    out.waitMs = Date.now() - tw;
    out.waitDone = evSpec.pending === false;
    evSpec.fetch = realEvFetch;

    /* 1h) 接线: seg 点击必须触发 evwait 的 start 请求. 改包 spSyncKick 计数, 不改服务端. */
    var wFetch = spFetch, wKick = spSyncKick;
    var wiredWait = 0;
    SP.search = mk();
    spRenderSearch();
    spFetch = function(){ return Promise.resolve({ ok: true, changed: ['engine'], cfg: { engine: 'everything' } }); };
    spSyncKick = function(k){ if (k === 'evwait') wiredWait++; return wKick.apply(null, arguments); };
    var segBtn = b.querySelector('.acc[data-acc="sreng"] .sp-seg button[data-v="everything"]');
    if (segBtn) segBtn.click();
    await wait(150);
    out.wiredWait = wiredWait;
    spFetch = wFetch; spSyncKick = wKick;
    if(typeof SP!=="undefined"&&SyncBus){SyncBus.testFreeze=false;for(var k in SyncBus.specs){var s=SyncBus.specs[k];if(s.mode!=="stream")s.frozen=true;}}

    // 2) 组合模式没连上: 兜底文案在 [搜索引擎] 当前引擎(中性), 组件面板故障原文走警示色
    SP.search = mk({ status: { everything: { ready: false, db: false, version: '',
      error: '助手已放弃(重启 5 次仍失败)', gaveUp: true, restarts: 5 } } });
    spRenderSearch();
    eng = b.querySelector('.acc[data-acc="everything"]');
    rows = eng.querySelectorAll('.capcard .sp-item');
    var curEl = b.querySelector('.acc[data-acc="sreng"] .sp-cur');
    out.fellTxt = curEl ? curEl.textContent.trim() : '';
    out.fellErrP = eng.querySelectorAll('.sp-warn').length;
    out.fellErrTxt = eng.querySelector('.sp-warn') ? eng.querySelector('.sp-warn').textContent : '';
    out.fellNoN = curEl ? curEl.querySelectorAll('.no').length : 0;
    var probe = document.createElement('span'); probe.style.color = 'var(--warn)';
    document.body.appendChild(probe);
    out.warnColor = getComputedStyle(probe).color;
    probe.parentNode.removeChild(probe);
    var noEl = eng.querySelector('.capcard .sz.no');
    out.fellNoColor = noEl ? getComputedStyle(noEl).color : '';
    out.fellSrcColor = curEl && curEl.querySelector('.src')
      ? getComputedStyle(curEl.querySelector('.src')).color : '';

    /* 3) 只用 Everything 且没连上(2026-11-13 语义重整): 组件面板四行照旧, 主程序行走警示色;
          "搜不了"那类可用性文案归 [搜索引擎] 的 [当前引擎]. 注意夹具: engine=everything 会连带
          indexMaintained=false, 这才是产品里真实跑的路径(老夹具把 indexMaintained 留在
          true, 渲染走的是"未使用"那一支, 断言却去查可用性文案, 两边各说各话一直绿). */
    SP.search = mk({ cfg: { engine: 'everything' },
      status: { everything: { ready: false, db: false, version: '', error: '没有 Everything64.dll',
        gaveUp: false, restarts: 0 } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.deadRows = rows.length;
    out.deadStatus = rows[2] ? rows[2].querySelector('.sz').textContent : '';
    var deadCur = b.querySelector('.acc[data-acc="sreng"] .sp-cur');
    out.deadTxt = deadCur ? deadCur.textContent.trim() : '';
    out.deadNoN = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sz.no').length;
    out.deadNoColor = deadCur && deadCur.querySelector('.no')
      ? getComputedStyle(deadCur.querySelector('.no')).color : '';

    // 3b) 只用 Everything 且已连上: 组件面板与引擎档解耦, 仍是四行, 不许写"未使用"
    SP.search = mk({ cfg: { engine: 'everything' },
      status: { everything: { ready: true, db: true, version: '1.5.0 (x64)', error: '',
        gaveUp: false, restarts: 0 },
        lastQuery: { ms: 8, at: Date.now() - 30000, fellBack: false } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.onlyRows = rows.length;
    out.onlyRow1 = rows[0] ? rows[0].textContent : '';
    out.onlyRow2 = rows[1] ? rows[1].textContent : '';
    /* 2026-11-15 议题七 13.5: 版本挪到行3, 这一档要读行3 才看得到它 */
    out.onlyRow3 = rows[2] ? rows[2].textContent : '';
    out.onlyNames = [].map.call(rows, function(r){ var n = r.querySelector('.nm'); return n ? n.textContent.trim() : ''; });
    var onlyCur = b.querySelector('.acc[data-acc="sreng"] .sp-cur');
    out.onlyCur = onlyCur ? onlyCur.textContent.trim() : '';

    /* 3c) 只用内置索引: "Everything 未使用"归 [搜索引擎] 当前引擎. 这一档组件真不参与,
           所以哪怕它没连上(夹具故意给 ready:false + gaveUp:true), 组件面板仍四行,
           也不许出现任何搜索可用性文案 -- 那是虚警. */
    SP.search = mk({ cfg: { engine: 'index' },
      status: { everything: { ready: false, db: false, version: '', error: '没检测到 Everything',
        gaveUp: true, restarts: 5 } } });
    spRenderSearch();
    rows = b.querySelectorAll('.acc[data-acc="everything"] .capcard .sp-item');
    out.unusedRows = rows.length;
    var unusedCur = b.querySelector('.acc[data-acc="sreng"] .sp-cur');
    out.unusedTxt = unusedCur ? unusedCur.textContent.trim() : '';
    out.unusedDead = !/搜索不可用|当前无法使用搜索功能|已退回内置索引|Everything 没连上/.test(
      b.querySelector('.acc[data-acc="everything"] .capcard').textContent);

    // 4) 只用 Everything: 读数照实报 + 缀"不维护"; [重建索引]禁用 / [删除索引]可点
    SP.search = mk({ cfg: { engine: 'everything' } });
    spRenderSearch();
    var idx = b.querySelector('.acc[data-acc="sridx"]');
    /* 第 2 个 .sp-cur 才是"已索引"(第 1 个是索引范围) */
    out.notMaintTxt = idx.querySelectorAll('.sp-cur')[1].textContent;
    /* 读数不许被"不维护"顶替(2026-10-29 用户点单): 切引擎只清内存里那份 Map, 盘上的
       search.idx 一个字节都没动; 把它藏起来的结果是"看得见路径, 看不见大小, 也删不掉".
       夹具这一档故意带着 12845 个文件和 8.4 MB, 断言里既要有读数也要有后缀. */
    out.notMaintHasNum = /12,?845 个文件/.test(out.notMaintTxt || '')
      && /8\.4 MB/.test(out.notMaintTxt || '') && /建立于/.test(out.notMaintTxt || '');
    /* 注意 \\s: 这段是 EV 模板字符串里的源码, 单个 \s 会被模板吃成 s(踩过一次) */
    out.notMaintSuffix = /·\\s*不维护/.test(out.notMaintTxt || '');
    /* "偏旧"在这一档不画: 不维护的索引永远超 staleHours, 天天亮红字是噪音 */
    out.notMaintNoStale = !/偏旧/.test(out.notMaintTxt || '');
    /* 注记: 不维护档整块不画(2026-10-29 定案). 底下"平常档"与"扫描中档"两头都要钉 --
       现在只有扫描中这一档还挂那句(两颗按钮都点不动, 得说清为什么), 别一刀切成全删. */
    out.idxNoteN = idx.querySelectorAll('.sp-note').length;
    /* 已索引行的标签与值首行必须齐平: 值列是纯文本, 标签不许再带 .lab-top 那 8px
       (2026-10-29 用户报的"两项高度不统一"). 用 Range 量字形首行而不是盒顶 -- 标签比
       值的盒顶低 8px 正是 padding-top 造成的, 看盒模型会把 padding 算进盒高看不见. */
    var idxRow = idx.querySelectorAll('.sp-linerow')[2];
    var labEl = idxRow ? idxRow.querySelector('.lab') : null;
    var gut = idxRow ? idxRow.querySelector('.grow') : null;
    var firstTop = function(el) {
      var rg = document.createRange(); rg.selectNodeContents(el);
      var rs = rg.getClientRects();
      return rs.length ? rs[0].top : -9999;
    };
    out.idxOff = (labEl && gut) ? +(firstTop(gut) - firstTop(labEl)).toFixed(1) : 9999;
    out.idxRowH = idxRow ? +idxRow.getBoundingClientRect().height.toFixed(1) : 0;
    /* 两颗按钮的禁用拆开了(2026-10-29 用户点单): 以前共用一个变量, 于是盘上那份索引删不掉.
       重建仍禁(sr-reindex 会先删旧文件, 再被引擎守卫中止); 删除可点(服务端只拒扫描中).
       禁用不给理由 = 用户只当它坏了, 所以 title 也要在. */
    var rIdx = idx.querySelector('[data-a="sr-reindex"]');
    var dIdx = idx.querySelector('[data-a="sr-del"]');
    out.reDisNotMaint = !!(rIdx && rIdx.disabled);
    out.delEnNotMaint = !!(dIdx && !dIdx.disabled);
    out.reTitle = rIdx ? (rIdx.getAttribute('title') || '') : '';
    /* 4b) 只用 Everything 且盘上真没有索引: 写"没有索引", 两颗都禁用(没东西可删) */
    SP.search = mk({ cfg: { engine: 'everything' },
      status: { indexBytes: 0, indexSavedAt: 0, indexed: 0, dirs: 0 } });
    spRenderSearch();
    var idx0 = b.querySelector('.acc[data-acc="sridx"]');
    out.noIdxTxt = idx0.querySelectorAll('.sp-cur')[1].textContent;
    out.noIdxDel = !!(idx0.querySelector('[data-a="sr-del"]') || {}).disabled;
    out.noIdxRe = !!(idx0.querySelector('[data-a="sr-reindex"]') || {}).disabled;

    // 5) 扫描中: 进度条 + 正在扫描 x / y + 两颗禁用
    SP.search = mk({ status: { scanning: true, dirsDone: 320, pendingDirs: 410 } });
    spRenderSearch();
    idx = b.querySelector('.acc[data-acc="sridx"]');
    var bar = idx.querySelector('.sp-bar');
    out.barPct = bar ? bar.getAttribute('aria-valuenow') : '';
    out.barRole = bar ? bar.getAttribute('role') : '';
    out.barW = bar ? (bar.querySelector('i') || {}).style.width : '';
    out.scanNote = (idx.querySelector('.move-note') || {}).textContent || '';
    out.disScan = !!(idx.querySelector('[data-a="sr-reindex"]') || {}).disabled
      && !!(idx.querySelector('[data-a="sr-del"]') || {}).disabled;
    /* 扫描中那一句是**唯一**还留着的注记(2026-10-29 第二轮移除): 两颗按钮都点不动时,
       得有人说清为什么. 平常档那句"删除会怎样"已写进确认弹窗, 不再常驻. */
    out.idxNoteScanN = idx.querySelectorAll('.sp-note').length;
    out.idxNoteScanTxt = [].map.call(idx.querySelectorAll('.sp-note'),
      function(e){ return e.textContent; }).join(' | ');

    // 6) 范围不一致: 独立一行 .sp-warn; 一致时那行不存在
    SP.search = mk({ status: { indexCoversRoots: false } });
    spRenderSearch();
    out.warnRow = [].some.call(b.querySelectorAll('.acc[data-acc="sridx"] .sp-warn'),
      function(x){ return /不一致/.test(x.textContent); });
    SP.search = mk();
    spRenderSearch();
    out.warnGone = ![].some.call(b.querySelectorAll('.acc[data-acc="sridx"] .sp-warn'),
      function(x){ return /不一致/.test(x.textContent); });

    // 7) 索引文件行: 只读 pathtext(span, 不是输入框) + [复制路径] 中性
    idx = b.querySelector('.acc[data-acc="sridx"]');
    /* 平常档底部**不再**挂注记(2026-10-29 第二轮移除): 那句只解释[删除索引]的后果,
       而后果已经写在确认弹窗里; 常驻一行只是噪音. */
    out.idxNoteNormalN = idx.querySelectorAll('.sp-note').length;
    var pt = idx.querySelector('.pathtext');
    out.pathIsSpan = !!pt && pt.tagName === 'SPAN';
    out.pathNoInput = !idx.querySelector('input');
    out.pathTxt = pt ? pt.textContent : '';
    var cp = idx.querySelector('[data-a="sr-copy"]');
    out.copyPri = !!(cp && cp.classList.contains('pri'));
    out.copyTxt = cp ? cp.textContent : '';
    /* 2026-11-02: 蓝从[复制路径]收回[应用](上限与节奏那颗). */
    var srSaveBtn = b.querySelector('[data-a="sr-save"]');
    out.savePri = !!(srSaveBtn && srSaveBtn.classList.contains('pri'));

    // 8) 已索引行: 个数 + 大小 + 建立于; 偏旧走警示色
    out.countedTxt = idx.querySelectorAll('.sp-cur')[1].textContent;
    SP.search = mk({ status: { stale: true } });
    spRenderSearch();
    idx = b.querySelector('.acc[data-acc="sridx"]');
    var staleNo = idx.querySelector('.sp-cur .no');
    out.staleTxt = staleNo ? staleNo.textContent : '';
    out.staleColor = staleNo ? getComputedStyle(staleNo).color : '';

    // 9) 分段选中实底 --acc2(与封面图/缓存/视频播放同族)
    var probe2 = document.createElement('span'); probe2.style.background = 'var(--acc2)';
    document.body.appendChild(probe2);
    out.acc2 = getComputedStyle(probe2).backgroundColor;
    probe2.parentNode.removeChild(probe2);
    var segOn = b.querySelector('.acc[data-acc="sreng"] .sp-seg button[aria-pressed="true"]');
    out.segOnBg = segOn ? getComputedStyle(segOn).backgroundColor : '';
    out.segFirst = (b.querySelector('.acc[data-acc="sreng"] .sp-seg button') || {}).textContent || '';

    // 10) 引擎 ? 圆点: 点两下 + 键盘回车
    var q = b.querySelector('[data-a="engq"]');
    var qn = document.getElementById('spEngQ');
    out.qTxt = qn ? qn.textContent : '';
    out.qHtml = qn ? qn.innerHTML : '';
    q.click(); await wait(80);
    out.qOpen = qn ? !qn.hidden : null;
    out.qAriaOpen = q.getAttribute('aria-expanded');
    q.click(); await wait(80);
    out.qClosed = qn ? qn.hidden : null;
    out.qAriaClosed = q.getAttribute('aria-expanded');
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(80);
    out.qKb = qn ? !qn.hidden : null;
    q.click(); await wait(80);

    // 11) 折叠开合(2026-11-12 改口径): 收起一块 -> 重画不弹回 -> 进分区按本地记录读回
    //     ⚠ 先清本地记录, 否则会吃到前面用例留下的状态
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}
    b.querySelector('.acc[data-acc="sreng"] .hd').click();
    spRenderSearch();
    out.accPersist = b.querySelector('.acc[data-acc="sreng"]').classList.contains('open');
    await spLoadSec('search');
    await wait(300);
    out.accReset = [].map.call(b.querySelectorAll('.acc'), function(p){ return p.classList.contains('open'); });
    out.accStore = (function(){ try { return localStorage.getItem('fb-sp-acc'); } catch(_) { return null; } })();
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}   // 收尾: 不留脏状态

    // 12) 六个数值框 + [应用]/[恢复默认]都在
    out.skKeys = [].map.call(b.querySelectorAll('[data-sk]'), function(x){ return x.dataset.sk; });
    out.footBtns = [].map.call(b.querySelectorAll('.acc[data-acc="srlim"] .sp-foot .sp-btn'),
      function(x){ return x.textContent; });
    /* [恢复默认]的档位(2026-11-02 词汇定稿): 1 档提醒 -> 无 lv 类. 文字断言在 footBtns 里,
       这里只补类名 -- 类名丢了 footBtns 照样绿, 必须单独钉. */
    out.footCls = (function(){ var r = null;
      [].slice.call(b.querySelectorAll('.acc[data-acc="srlim"] .sp-foot .sp-btn')).forEach(function(x){
        if (x.textContent === '恢复默认') r = x; });
      return r ? { lv2: r.classList.contains('lv2'), push: r.classList.contains('push'),
        lv3: r.classList.contains('lv3') } : null; })();
    /* 2026-11-02 三档按钮: 重建索引=2 档危险 -> lv2(悬停才红) / 删除索引=3 档致命 -> lv3.
       与 sr.dlg(弹窗档位)对照, 按钮类档位 == 弹窗档位. */
    out.actCls = (function () {
      var f = function (a) { var x = b.querySelector('[data-a="' + a + '"]');
        return x ? { lv2: x.classList.contains('lv2'), lv3: x.classList.contains('lv3') } : null; };
      return { reindex: f('sr-reindex'), del: f('sr-del') };
    })();

    // 13) 三颗动作按钮的落点(2026-10-29 用户点单, 截图红线): foot 左缘与值列对齐.
    /* 量的不是样式表字符串而是实际盒模型: foot 左缘减状态卡左缘, 对齐即 0 --
       中间隔着的都是 margin, 盒模型一看便知(与 SR30 量字形同一个思路). */
    out.footMl = [].map.call(b.querySelectorAll('.acc .sp-foot'),
      function(f){ return getComputedStyle(f).marginLeft; });
    var card = b.querySelector('.acc[data-acc="everything"] .capcard');
    var foot0 = b.querySelector('.acc[data-acc="everything"] .sp-foot');
    out.footOff = (card && foot0)
      ? +(foot0.getBoundingClientRect().left - card.getBoundingClientRect().left).toFixed(1) : 9999;

    // 14) 三颗破坏性动作的"提醒窗口"(2026-10-30 用户点单: 与缓存页[恢复默认]的弹窗对齐):
    // 壳 = #spAsk 带 alert 类(遮罩模糊 + 淡橙边) + OK 键 danger-solid(实心红); 各真点一遍.
    /* fetch 计数器不在这一段还原: 取消只 resolve promise, handler 续段在微任务里,
       同步还原会漏记误发(与封面图 Sharp 那颗同坑). 外面 sleep 后第二段 EV 读完再还原. */
    /* 2026-11-15 议题五: 六项全等于默认时[恢复默认]是灰的(点它等于原地不动). 这一档要先把它
       改成"偏离默认"的状态, 否则按钮 disabled, 三颗分档只测到两颗. */
    SP.search = mk({ cfg: { resultMax: 800 } });
    spRenderSearch();
    window.__dlgN = 0; window.__dlgOf = window.fetch;
    window.fetch = function(){ window.__dlgN++; return window.__dlgOf.apply(this, arguments); };
    out.dlg = (function(){
      var rows = [];
      [['srlim', 'sr-default'], ['sridx', 'sr-reindex'], ['sridx', 'sr-del']].forEach(function(p){
        var btn = b.querySelector('.acc[data-acc="' + p[0] + '"] [data-a="' + p[1] + '"]');
        if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
          rows.push(p[1] + ':off'); return; }
        btn.click();
        var ask = document.getElementById('spAsk'), ok = document.getElementById('spAskOk');
        if (!(ask && ok && !ask.hidden)) { rows.push(p[1] + ':none'); return; }
        /* 2026-11-02: 采集串补上档位胶囊, 三颗分别落在 1/2/3 档, 以后档位漂了会红. */
        rows.push(p[1] + ':' + (ask.classList.contains('alert') ? 'alert' : 'plain')
          + '/' + (ok.classList.contains('danger-solid') ? 'solid' : 'notsolid')
          + '/' + ((document.getElementById('spAskTier') || {}).textContent || ''));
        /* SR47(2026-10-30): 上限与节奏的[恢复默认]不越级, 确认框要写明引擎档不动. */
        if (p[1] === 'sr-default') out.defTxt = ask.textContent;
        document.getElementById('spAskCancel').click();
      });
      return rows;
    })();

    /* 15) 拆出的 [Everything] 独立面板(2026-11-13 用户点单):
       结构归属(状态卡与[刷新]都搬走了) + 严格告警口径六档.
       mk() 会把 everything.wanted 与 indexMaintained 按 engine 派生, 所以夹具不会自相矛盾. */
    var evP = function(){ return b.querySelector('.acc[data-acc="everything"]'); };
    var engP = function(){ return b.querySelector('.acc[data-acc="sreng"]'); };
    SP.search = mk();
    spRenderSearch();
    out.evCardIn = !!(evP() && evP().querySelector('.capcard'));
    out.evCardNotInEng = !(engP() && engP().querySelector('.capcard'));
    out.evFootIn = !!(evP() && evP().querySelector('.sp-foot [data-a="sr-refresh"]'));
    out.evFootNotInEng = !(engP() && engP().querySelector('.sp-foot'));
    var warnOf = function(patch){
      SP.search = mk(patch);
      spRenderSearch();
      var p = b.querySelector('.acc[data-acc="everything"]');
      return !!(p && p.classList.contains('acc-warn'));
    };
    var evDown = { ready: false, db: false, error: '没连上' };
    var evUp = { ready: true, db: true, error: '' };
    /* 2026-11-13 组件健康判据: 与 cfg.engine 以及启动中/重启中 全部解耦.
       三角说的是 "这个组件自己不可用", 不再说 "搜索功能坏没坏". */
    out.warnBad = warnOf({ status: { everything: evDown } });
    out.warnAuto = warnOf({ cfg: { engine: 'auto' }, status: { everything: evDown } });
    out.warnIndex = warnOf({ cfg: { engine: 'index' }, status: { everything: evDown } });
    out.warnOk = warnOf({ cfg: { engine: 'everything' }, status: { everything: evUp } });
    out.warnNoDll = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { dll: false, helper: false, dllOk: null } } });
    out.warnForeign = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { dllOk: false } } });
    out.warnNotReady = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { ready: false } } });
    out.warnNoDb = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { db: false } } });
    out.warnStarting = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { ready: false, db: false, starting: true, startingMs: 1000 } } });
    out.warnRetry = warnOf({ cfg: { engine: 'auto' },
      status: { everything: { ready: false, db: false, retryInMs: 3000 } } });

    /* 16) 两条 [当前引擎] + [刷新] 局部重画 + 转码器实况(2026-11-13 语义重整). */
    SP.search = mk({ cfg: { engine: 'auto' }, status: { engine: 'auto',
      enginePendingRestart: true,
      lastQuery: { ms: 12, at: Date.now() - 60000, engine: 'everything' } } });
    spRenderSearch();
    var c1 = b.querySelector('.acc[data-acc="sreng"] .sp-cur');
    out.curAuto = c1 ? c1.textContent.trim() : '';
    out.curNote = evNote();
    /* [刷新] 2026-11-13 改成整段重画: 上一版只替换 Everything 的 .bd, 结果
       [搜索引擎] 的 [当前引擎] 行(在 sreng 面板里)停在旧状态 -- 实际报上来的是
       "主程序 已连上, 当前引擎还说搜不了", 同时标题上那枚三角因为只在构建时渲染而摘不掉.
       这里用桩 spLoadSearch 回一份"已连上"的状态, 断言两半同时归位.
       numBefore/numAfter 是**故意**要它重建: 节点身份不变就说明还在走局部替换. */
    SP.search = mk({ cfg: { engine: 'everything' },
      status: { engine: 'everything', everything: evDown,
        lastQuery: { at: Date.now() - 60000, engine: 'none', fails: 3 } } });
    spRenderSearch();
    out.staleCur = ((engP().querySelector('.sp-cur') || {}).textContent || '').trim();
    /* 2026-11-21 第 3 节: everything 档 scanLimit 被按档遮挡, 不再带 data-sk.
       这里只验证 [刷新] 重建了数值框节点, 用三档都生效的 resultMax 当锚点. */
    var numBefore = b.querySelector('.acc[data-acc="srlim"] input[data-sk="resultMax"]');
    var realLoad2 = spLoadSearch;
    spLoadSearch = function(){
      SP.search = mk({ cfg: { engine: 'everything' },
        status: { engine: 'everything', everything: evUp } });
      return Promise.resolve();
    };
    var rf = b.querySelector('.acc[data-acc="everything"] [data-a="sr-refresh"]');
    if (rf) rf.click();
    await wait(220);
    var numAfter = b.querySelector('.acc[data-acc="srlim"] input[data-sk="resultMax"]');
    var p2 = b.querySelector('.acc[data-acc="everything"]');
    var ico2 = p2 ? p2.querySelector('.hd .wico') : null;
    out.refreshRebuilt = !!numBefore && !!numAfter && numBefore !== numAfter;
    out.refreshWarnGone = p2 ? !p2.classList.contains('acc-warn') : null;
    out.refreshIcoHidden = !ico2 || getComputedStyle(ico2).display === 'none';
    out.refreshCur = ((engP().querySelector('.sp-cur') || {}).textContent || '').trim();
    out.refreshFocus = !!document.activeElement
      && document.activeElement.getAttribute('data-a') === 'sr-refresh';
    spLoadSearch = realLoad2;
    SP.search = mk();
    spRenderSearch();

    /* 16b) 按档遮挡(2026-11-21 第 3 节): 两条服务端字段分判 --
         indexMaintained 管索引三项, status.engine === 'index' 管 Everything 两项.
         auto 档 indexMaintained=true 但 Everything 生效, ev 两项必须仍可编辑.
         mk() 按 cfg.engine 派生两个字段, 夹具不自相矛盾. */
    var limIn = function(label){
      var rows = b.querySelectorAll('.acc[data-acc="srlim"] .sp-linerow');
      for (var i = 0; i < rows.length; i++) {
        var lab = rows[i].querySelector('.lab');
        if (lab && lab.textContent.trim() === label) return rows[i].querySelector('input');
      }
      return null;
    };
    var shapeOf = function(label){
      var e = limIn(label);
      if (!e) return { missing: true };
      return { sk: e.getAttribute('data-sk') || '', type: e.type, val: e.value,
        numlock: e.classList.contains('sp-numlock'), ttlmask: e.classList.contains('sp-ttl-mask'),
        aria: e.getAttribute('aria-disabled') || '', reason: e.getAttribute('data-lock') || '',
        hasReason: e.hasAttribute('data-lock'), hasTitle: e.hasAttribute('title'),
        title: e.getAttribute('title') || '', align: getComputedStyle(e).textAlign,
        ro: e.readOnly, dis: e.disabled, tab: e.tabIndex };
    };
    var shapes = function(){ return {
      sl: shapeOf('文件上限'), rm: shapeOf('结果条数'), sh: shapeOf('偏旧阈值'),
      rh: shapeOf('自动重建'), et: shapeOf('问 Everything'), ec: shapeOf('失败冷却') }; };
    SP.search = mk({ cfg: { engine: 'auto' }, status: { engine: 'auto' } });
    spRenderSearch();
    out.maskAuto = shapes();
    SP.search = mk({ cfg: { engine: 'index' }, status: { engine: 'index' } });
    spRenderSearch();
    out.maskIndex = shapes();
    SP.search = mk({ cfg: { engine: 'everything' }, status: { engine: 'everything' } });
    spRenderSearch();
    out.maskEv = shapes();
    /* 三锁叠加: 环境变量锁 > 权限锁(srRO) > 按档遮挡, 同框只出一种. */
    var realCfgA = SP.cfg, realAdmA = SP.adm;
    SP.cfg = Object.assign({}, realCfgA, {
      me: Object.assign({}, realCfgA && realCfgA.me, { viaLocal: false }),
      admin: Object.assign({}, realCfgA && realCfgA.admin, { remotePerms: {} }) });
    SP.adm = { remotePerms: {} };
    SP.search = mk({ cfg: { engine: 'everything' }, status: { engine: 'everything' } });
    spRenderSearch();
    out.stackPerm = shapeOf('文件上限');
    SP.cfg = realCfgA;
    SP.adm = realAdmA;
    SP.search = mk({ cfg: { engine: 'index' }, status: { engine: 'index' } });
    SP.search.envLocked = ['evTimeoutMs'];
    spRenderSearch();
    out.stackEnv = shapeOf('问 Everything');
    /* 遮挡态不进失焦即存: 不带 data-sk, 注入 change 不发 POST / 不弹数字提示.
       人工强设 value 无回填(readonly 框用户根本输入不了), 不要求它变回 '-' */
    SP.search = mk({ cfg: { engine: 'everything' }, status: { engine: 'everything' } });
    spRenderSearch();
    var maskEl = limIn('文件上限');
    var toastEl = document.getElementById('toast');
    if (toastEl) { toastEl.textContent = ''; toastEl.hidden = true; }
    var postsM = 0, ofM = window.fetch;
    window.fetch = function(u, o){
      if (String(u).indexOf('/api/searchcfg') >= 0 && o && o.method === 'POST') postsM++;
      return ofM.apply(this, arguments);
    };
    if (maskEl) { maskEl.value = '99'; maskEl.dispatchEvent(new Event('change', { bubbles: true })); }
    await wait(250);
    out.maskChange = { val: maskEl ? maskEl.value : null, posts: postsM,
      toast: toastEl ? toastEl.textContent : '' };
    /* 遮挡态静默(2026-11-22): data-lock 与 title 都摘掉, 真点不弹 toast. */
    if (toastEl) { toastEl.textContent = ''; toastEl.hidden = true; }
    if (maskEl) maskEl.dispatchEvent(new Event('click', { bubbles: true }));
    out.maskClick = { text: toastEl ? toastEl.textContent : '', hidden: toastEl ? toastEl.hidden : null };
    /* 遮挡态点 [全部保存]: 被遮项不进 payload, 真值不会被 '-' 覆盖 */
    var postsSave = [], ofSave = window.fetch;
    window.fetch = function(u, o){
      if (String(u).indexOf('/api/searchcfg') >= 0 && o && o.method === 'POST') {
        postsSave.push(JSON.parse(o.body).cfg);
        return Promise.resolve(new Response(JSON.stringify({ ok: true, cfg: SP.search.cfg }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return ofSave.apply(this, arguments);
    };
    var saveBtn = b.querySelector('[data-a="sr-save"]');
    if (saveBtn) saveBtn.click();
    await wait(250);
    out.maskSave = { posts: postsSave.length, cfg: postsSave[0] || null };
    window.fetch = ofM;
    SP.search = mk();
    spRenderSearch();
    /* 会话时限关闭态两颗 [-]: 属同一掩码语义, 已由 segsize 规则居中, 本轮回归不回退. */
    var realAdmB = SP.adm;
    SP.adm = Object.assign({}, realAdmB, { sessTtl: false });
    spRenderAdmin();
    var ttlShape = function(id){
      var e = document.getElementById(id);
      if (!e) return null;
      return { align: getComputedStyle(e).textAlign, val: e.value,
        type: e.type, lock: e.getAttribute('data-lock'), hasTitle: e.hasAttribute('title') };
    };
    out.ttlMask = { a: ttlShape('spAdmIdle'), b: ttlShape('spAdmMax') };
    SP.adm = realAdmB;
    spRenderAdmin();

    /* 19) 六行注记: 单位独立成定宽列, 提示段上下对齐(2026-11-13 用户点单).
       旧版把 unit 与 hint 拼进同一个文本节点, '个'/'秒'(11.5px) 与 '小时'(23px) 差一个中文
       字宽 -> 提示左缘分 655.8 / 667.3 两档; 拆成两个 .sp-note 后单位占 2em 定宽列, 五条
       hint 起点才落在同一条竖线上.
       ⚠ 面板没 open 时 .bd 是 display:none, rect 全 0 且 getComputedStyle 返回的是指定值
         (不是 used value) -- 必须先展开再量, 否则"全 0 也算相等"会假通过. */
    var limA = b.querySelector('.acc[data-acc="srlim"]');
    if (limA && !limA.classList.contains('open')) { limA.querySelector('.hd').click(); await wait(140); }
    var limRows = [].slice.call(b.querySelectorAll('.acc[data-acc="srlim"] .sp-linerow'));
    out.unitW = limRows.map(function(r){
      var u = r.querySelector('.sp-note.sp-unit');
      return u ? +(u.getBoundingClientRect().width).toFixed(1) : null; });
    out.limNoteN = limRows.map(function(r){ return r.querySelectorAll('.sp-note').length; });
    out.limHintL = limRows.map(function(r){
      var ns = r.querySelectorAll('.sp-note');
      return ns.length > 1 ? +(ns[1].getBoundingClientRect().left).toFixed(1) : null; });
    out.limTxt = limRows.map(function(r){
      return [].map.call(r.querySelectorAll('.sp-note'), function(x){ return x.textContent; }).join(''); });
    /* 20) 六个数值框数字居中(2026-11-13 用户点单).
       第 3 条故意读**样式表**而不是 computed: #spKeep(.num.segsize) / .smnum / #spAdmIdle
       本来就各自带类居中, 拿它们的 computed 去证明"没改基础规则"证明不了任何事 --
       就算有人把 2052 行基础规则改成 center(被否决的 S2), 那几个照样是 center, 断言照样绿. */
    out.limAlign = limRows.map(function(r){
      var i = r.querySelector('input'); return i ? getComputedStyle(i).textAlign : null; });
    out.limInW = limRows.map(function(r){
      var i = r.querySelector('input');
      return i ? +(i.getBoundingClientRect().width).toFixed(1) : null; });
    out.baseAlign = (function(){
      var hits = [];
      var walk = function(rs){
        for (var i = 0; i < rs.length; i++) {
          var r = rs[i];
          if (r.selectorText === '.sp-in.num') hits.push(r.style.textAlign || '');
          if (r.cssRules && r.cssRules.length) walk(r.cssRules);
        } };
      for (var s = 0; s < document.styleSheets.length; s++) {
        var rs; try { rs = document.styleSheets[s].cssRules; } catch (e) { continue; }
        walk(rs);
      }
      return hits;
    })();

    /* 17) 失焦即存: 六个数值框 change 就立即 POST, [应用] 退化成兜底.
       ⚠ 这一支**不写真实配置**: window.fetch 换成桩, 维护一份 cfgState --
         POST 按 server.js 的 normalizeSearchCfg 归一后存入并返回, GET 用它回包,
         让成功后的 GET + 重画也在桩里闭环. 归一: resultMax 下限 10, evTimeoutMs 下限 1000ms(=1 秒). */
    var limNode = b.querySelector('.acc[data-acc="srlim"]');
    var inpOf = function(k){ return b.querySelector('#spSearchBody [data-sk="' + k + '"]'); };
    out.rmMin = inpOf('resultMax').getAttribute('min');
    out.slMin = inpOf('scanLimit').getAttribute('min');
    out.toMin = inpOf('evTimeoutMs').getAttribute('min');
    out.limAttrs = {};
    ['scanLimit', 'resultMax', 'staleHours', 'rebuildHours', 'evTimeoutMs', 'evCooldownMs'].forEach(function(k){
      var e = inpOf(k);
      out.limAttrs[k] = e ? [e.getAttribute('min'), e.getAttribute('max'), e.getAttribute('step')] : null;
    });
    var realFetch3 = window.fetch;
    var cfgState = Object.assign({}, (SP.search && SP.search.cfg) || {});
    var posts = [];
    window.fetch = function(u, o){
      var url = String(u), m = o && o.method;
      if (url.indexOf('/api/searchcfg') >= 0 && m === 'POST') {
        var bd = JSON.parse(o.body);
        posts.push(bd);
        cfgState = Object.assign({}, cfgState, bd.cfg);
        if (cfgState.resultMax < 10) cfgState.resultMax = 10;
        if (cfgState.evTimeoutMs < 1000) cfgState.evTimeoutMs = 1000;
        return Promise.resolve(new Response(JSON.stringify({ ok: true, cfg: cfgState }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url.indexOf('/api/searchcfg') >= 0 && (!m || m === 'GET')) {
        return realFetch3.apply(this, arguments).then(function(r){
          return r.json().then(function(j){
            j.cfg = cfgState;
            return new Response(JSON.stringify(j),
              { status: 200, headers: { 'Content-Type': 'application/json' } });
          });
        });
      }
      return realFetch3.apply(this, arguments);
    };
    var fire = function(k, v){
      var el = inpOf(k);
      el.value = String(v);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    /* a) 填 0 失焦: 小于结果条数下限 10, 不提交, 回填原值并弹带单位模板 */
    out.rmBefore = cfgState.resultMax;
    fire('resultMax', 0);
    await wait(420);
    out.p1 = posts.length;
    out.p1Cfg = posts[0] ? posts[0].cfg.resultMax : null;
    out.rmAfter = inpOf('resultMax').value;
    out.rmToast = (document.getElementById('toast') || {}).textContent || '';
    out.limSame = (b.querySelector('.acc[data-acc="srlim"]') === limNode);
    /* b) 填合法 10 发一笔并更新缓存; 再失焦同值不发 */
    fire('resultMax', 10);
    await wait(380);
    out.p2 = posts.length;
    fire('resultMax', 10);
    await wait(300);
    out.p2again = posts.length;
    /* c) 空值: 不发, 回填服务端真值, 并给出提示 */
    out.staleBefore = cfgState.staleHours;
    fire('staleHours', '');
    await wait(380);
    out.p3 = posts.length;
    out.staleBack = inpOf('staleHours').value;
    out.toastTxt = (document.getElementById('toast') || {}).textContent || '';
    /* d) 两个框各改一次: 立即提交各发一笔, 两处改动都带到服务器 */
    fire('staleHours', 24);
    await wait(120);
    fire('rebuildHours', 48);
    await wait(420);
    out.p4 = posts.length;
    /* 单项 patch 后每笔只带一个字段, 最后一笔不再同时含两字段 (修正 p4Cfg):
       从多笔中分别找 staleHours=24 与 rebuildHours=48. */
    out.p4Cfg = [
      posts.some(function(x){ return x.cfg && x.cfg.staleHours === 24; }),
      posts.some(function(x){ return x.cfg && x.cfg.rebuildHours === 48; })
    ];
    window.fetch = realFetch3;
    /* 清掉 fire 阶段的 POST 与重画 GET 计数, 让三颗按钮测试从干净状态数 (修正 P):
       这行同时清掉 2374 / 2391 / 2393 三笔 POST, 删后随后的 dlgN===0 必红, 不得删. */
    if (typeof window.__dlgN === 'number') window.__dlgN = 0;

    /* 18) 远程没有[搜索与索引维护]权限 = 能看不能改(2026-11-13 用户定案).
       只禁写: 六个数值框 disabled(顺带切断 change, 失焦即存失效) / 引擎三档 aria-disabled /
       四颗写按钮置灰; [刷新](只读探活 GET)与[复制路径](纯前端)必须仍可用, 否则"能看"没意义.
       形态按站内既有分工: 输入框 disabled, 按钮 aria-disabled + data-lock(点了会弹原因). */
    var realCfg = SP.cfg, realAdm = SP.adm;
    SP.cfg = Object.assign({}, realCfg, {
      me: Object.assign({}, realCfg && realCfg.me, { viaLocal: false }),
      admin: Object.assign({}, realCfg && realCfg.admin, { remotePerms: {} }) });
    SP.adm = { remotePerms: {} };
    SP.search = mk();
    spRenderSearch();
    var roIn = [].slice.call(b.querySelectorAll('#spSearchBody [data-sk]'));
    out.roN = roIn.length;
    out.roDis = roIn.filter(function(x){ return x.disabled; }).length;
    /* 2026-11-21 第 2 节方案一: 权限锁改成 aria-disabled + readonly + data-lock,
       不再用真 disabled(触屏上"点了没反应"问不出原因). 这一条钉住新形态. */
    out.roLock = roIn.filter(function(x){ return x.getAttribute('aria-disabled') === 'true'
      && x.getAttribute('data-lock') === '权限不足' && x.readOnly === true; }).length;
    out.roSeg = [].slice.call(b.querySelectorAll('#spSearchBody .sp-seg button'))
      .map(function(x){ return x.getAttribute('aria-disabled'); });
    var roOf = function(k){
      var el = b.querySelector('[data-a="' + k + '"]');
      if (!el) return 'missing';
      return el.getAttribute('aria-disabled') || (el.disabled ? 'disabled' : '');
    };
    out.roSave = roOf('sr-save');
    out.roDefault = roOf('sr-default');
    out.roReindex = roOf('sr-reindex');
    out.roDel = roOf('sr-del');
    out.roRefresh = roOf('sr-refresh');
    out.roCopy = roOf('sr-copy');
    var nfetch = 0, of2 = window.fetch;
    window.fetch = function(){ nfetch++; return of2.apply(this, arguments); };
    var sb2 = b.querySelector('[data-a="sr-save"]');
    if (sb2) sb2.click();
    await wait(220);
    out.roPosts = nfetch;
    window.fetch = of2;
    /* 有权限时回到可编辑 */
    SP.adm = { remotePerms: { search: true } };
    spRenderSearch();
    var rwIn = [].slice.call(b.querySelectorAll('#spSearchBody [data-sk]'));
    out.rwDis = rwIn.filter(function(x){ return x.disabled; }).length;
    out.rwSave = (b.querySelector('[data-a="sr-save"]') || { getAttribute: function(){ return 'x'; } })
      .getAttribute('aria-disabled');
    SP.cfg = realCfg;
    SP.adm = realAdm;
    SP.search = mk();
    spRenderSearch();
    /* 21) [当前引擎] 改实况三态(2026-11-13 用户定案, 见计划 §26).
       八种夹具全部注入 status / envLocked / envValues, 不碰服务端.
       判据要点: 主值只答"现在走哪条路", 档位词一个都不许出现; 反常原因与上次查询下沉到灰副注. */
    var curOf = function(patch){
      SP.search = mk(patch);
      if (patch && 'envLocked' in patch) SP.search.envLocked = patch.envLocked;
      if (patch && 'envValues' in patch) SP.search.envValues = patch.envValues;
      spRenderSearch();
      var e = b.querySelectorAll('.sp-cur')[0];
      if (!e) return null;
      var noEl = e.querySelector('.no');
      return { txt: e.textContent.trim(), no: !!noEl,
        noTxt: noEl ? noEl.textContent.trim() : '' };
    };
    out.f = {};
    out.f.ok = curOf({});                                     /* auto + 就绪 + 有索引 */
    out.f.idx = curOf({ cfg: { engine: 'index' }, status: { engine: 'index' } });
    out.f.ev = curOf({ cfg: { engine: 'everything' }, status: { engine: 'everything' } });
    out.f.fb = curOf({ status: { everything: { ready: false, db: false, error: '助手没就绪' } } });
    out.f.dead = curOf({ cfg: { engine: 'everything' }, status: { engine: 'everything',
      everything: { ready: false, db: false, error: '助手没就绪' } } });
    out.f.dead2 = curOf({ status: { indexBytes: 0, indexed: 0, dirs: 0,
      everything: { ready: false, db: false, error: '助手没就绪' } } });
    out.f.pend = curOf({ status: { enginePendingRestart: true } });
    out.f.env = curOf({ envLocked: ['engine'], envValues: { engine: 'index' },
      status: { engine: 'index' } });
    out.f.envNo = curOf({ envLocked: ['engine'], envValues: null });
    out.f.none = curOf({ status: { lastQuery: { at: 0 } } });
    /* 22) env 锁 engine 时引擎 seg 必须置灰(2026-11-13 用户定案): 上一版只判远程只读,
       于是同一屏里 [当前引擎] 写着"被环境变量接管", 下面 seg 却能点.
       注入假 envLocked 即可, **不需要**真起一个带 SEARCH_ENGINE 的实例 --
       而且那样反而测不出来: env 覆盖下 searchEngineMode() 恒等于 applied, 本条与熄灯无关. */
    SP.search = mk({});
    SP.search.envLocked = ['engine'];
    var nSegPost = 0, ofSeg = window.fetch;
    window.fetch = function(u, o){
      if (String(u).indexOf('/api/searchcfg') >= 0 && o && o.method === 'POST') nSegPost++;
      return ofSeg.apply(this, arguments);
    };
    spRenderSearch();
    var segEls = [].slice.call(b.querySelectorAll('#spSearchBody .sp-seg button'));
    out.lockSegN = segEls.length;
    out.lockSegDis = segEls.map(function(x){ return x.getAttribute('aria-disabled'); });
    out.lockSegWhy = segEls.map(function(x){ return x.getAttribute('data-lock') || ''; });
    if (segEls[0]) segEls[0].click();
    await wait(200);
    out.lockSegPost = nSegPost;
    window.fetch = ofSeg;
    /* 转码器 [当前引擎]: 三档实况 + 空档, 文案必须带 "上次转码". */
    var realThumb = SP.thumb;
    var trOf = function(lt){
      SP.thumb = Object.assign({}, realThumb || {}, { lastTranscode: lt });
      spRenderPlay();
      var e = document.querySelector('#spPlayBody .acc[data-acc="tr"] .sp-cur');
      return e ? e.textContent.trim() : '';
    };
    out.trEmpty = trOf({ engine: '', stage: '', label: '', at: 0 });
    out.trRemux = trOf({ engine: 'remux', stage: '换容器(无损)', label: 'ffmpeg(转封装)', at: Date.now() });
    out.trSoft = trOf({ engine: 'software', stage: '视频重编码', label: 'ffmpeg(转码)', at: Date.now() });
    out.trHard = trOf({ engine: 'hardware', stage: '视频重编码', label: 'NVENC', at: Date.now() });
    /* 23) G 项(2026-11-14 用户定案): 补"没 FFmpeg"这一档 + 硬件档不再拼重复前缀.
       夹具用**服务端真实那种 label**("ffmpeg(硬编 NVENC)") + hw:"NVENC", 因为线上就是这样:
       旧版前端再加 '硬件 ' 前缀会拼成 "硬件 ffmpeg(硬编 NVENC)". 既有 trHard 用的是简化
       label("NVENC"), 恰好躲过这个重复 -- 夹具与真实不符, 所以那条一直是绿的. */
    var trOf2 = function(lt, ff){
      SP.thumb = Object.assign({}, realThumb || {}, { ffmpegActive: ff, lastTranscode: lt });
      spRenderPlay();
      var acc = document.querySelector('#spPlayBody .acc[data-acc="tr"]');
      var e = acc ? acc.querySelector('.sp-cur') : null;
      return {
        txt: e ? e.textContent.trim() : '',
        no: !!(e && e.querySelector('.no')),
        warn: acc ? acc.classList.contains('acc-warn') : null,
        segLock: [].slice.call(acc ? acc.querySelectorAll('.sp-seg button') : [])
          .map(function(x){ return x.getAttribute('aria-disabled'); })
      };
    };
    var FFNONE = '', FFOK = 'C:/tools/ffmpeg.exe';
    out.trX = {};
    out.trX.dead0 = trOf2({ engine: '', stage: '', label: '', hw: '', at: 0 }, FFNONE);
    out.trX.dead1 = trOf2({ engine: 'hardware', stage: '视频重编码',
      label: 'ffmpeg(硬编 NVENC)', hw: 'NVENC', at: Date.now() }, FFNONE);
    out.trX.hw = trOf2({ engine: 'hardware', stage: '视频重编码',
      label: 'ffmpeg(硬编 NVENC)', hw: 'NVENC', at: Date.now() }, FFOK);
    out.trX.empty = trOf2({ engine: '', stage: '', label: '', hw: '', at: 0 }, FFOK);
    /* FFmpeg 面板的四行警示段(2026-11-14 定案) */
    SP.thumb = Object.assign({}, realThumb || {}, { ffmpegActive: '' });
    spRenderPlay();
    var fwEl = document.querySelector('#spPlayBody .acc[data-acc="ff"] .sp-warn');
    out.ffWarn = fwEl ? fwEl.textContent.trim() : '';
    out.ffBr = fwEl ? fwEl.querySelectorAll('br').length : -1;
    SP.thumb = realThumb;
    spRenderPlay();

    // 还原: 后面的分区不该看到假数据
    SP.search = orig;
    spRenderSearch();
    return JSON.stringify(out);
  })()`);
  const sr = JSON.parse(srRaw || '{}');
  /* 提醒窗口真点一遍的收尾: 等 handler 微任务跑完, 读请求计数并还原 fetch. */
  await sleep(400);
  const dlgN = await EV(`(function(){
    var n = (typeof window.__dlgN === 'number') ? window.__dlgN : -1;
    if (window.__dlgOf) { window.fetch = window.__dlgOf; delete window.__dlgOf; delete window.__dlgN; }
    return n; })()`);

  /* ---- 三层修复专项 (2026-11-18). 独立桩段, 放在 __dlgN 区间之后 (修正 Q):
     验证单项 patch / 局部回写 / toast / 失败文案 / 只读区动态 / 逐字段缓存合并.
     全程客户端注入, 桩返回成功, 不写服务端; 结束还原 fetch 与 SP 数据. ---- */
  const patchRaw = await EV(`(async function(){
    var out = {};
    var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
    var realFetch = window.fetch;
    var savedThumb = JSON.parse(JSON.stringify(SP.thumb || {}));
    var savedSearch = JSON.parse(JSON.stringify(SP.search || {}));
    var errs = [];
    var onErr = function(e){ errs.push(String(e && e.message || e)); };
    window.addEventListener('error', onErr);
    try {
      document.querySelector('#spNav [data-sec="cache"]').click();
      await wait(500);
      /* 四类同值的夹具. 每个 EV 块各定义一个 -- 块之间不共享作用域. */
      var mkAuto = function(on, unit, value){ return {
        thumb:{on:on,unit:unit,value:value}, cover:{on:on,unit:unit,value:value},
        sub:{on:on,unit:unit,value:value}, play:{on:on,unit:unit,value:value} }; };
      var b = document.getElementById('spCacheBody');
      var posts = [];
      /* 缓存桩: 单项 patch 原样回显. Q3 四细分之后请求形状是
         { action:'auto', auto: { <类>: { on, unit, value } } } --
         桩要按这个形状把值并进 savedThumb 再回, 否则前端读不到更新后的状态. */
      window.fetch = function(u, o){
        var url = String(u), m = o && o.method;
        if (url.indexOf('/api/thumbcache') >= 0 && m === 'POST') {
          var bd = JSON.parse(o.body); posts.push(bd);
          var cfg = JSON.parse(JSON.stringify(savedThumb));
          if (bd.auto && typeof bd.auto === 'object') {
            cfg.auto = cfg.auto || {};
            Object.keys(bd.auto).forEach(function(k){
              cfg.auto[k] = Object.assign({ on:false, unit:'month', value:1 },
                cfg.auto[k] || {}, bd.auto[k] || {});
            });
          }
          if (bd.lastClean !== undefined) cfg.lastClean = bd.lastClean;
          return Promise.resolve(new Response(JSON.stringify({ auto: cfg.auto, lastClean: cfg.lastClean || 0 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }));
        }
        return realFetch.apply(this, arguments);
      };

      /* (1) 保留期框: 节点未替换 + toast + 无 ReferenceError (修正 Z-a)
         Q3 四细分: 四张卡各有自己的数值框 (id=spKeep-<类>), 改一张只发那一类.
         所以断"posts[0].auto.thumb.value === 9"且其余三类不在这次 patch 里. */
      SP.thumb.auto = mkAuto(true, 'month', 6);
      spRenderCache(); await wait(60);
      keep = document.getElementById('spKeep-thumb');
      var keepNode = keep;
      posts.length = 0;
      keep.value = '9'; keep.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(380);
      out.keepNodeSame = (keepNode === document.getElementById('spKeep-thumb'));
      out.keepPatchOnly = posts.length === 1
        && posts[0].auto && posts[0].auto.thumb && posts[0].auto.thumb.value === 9
        && Object.keys(posts[0].auto).length === 1;
      out.keepToast = /已保存/.test((document.getElementById('toast')||{}).textContent || '');
      out.keepNoRefErr = !errs.some(function(s){ return /ReferenceError/.test(s); });

      /* (2) 切单位->改保留期 (修正 K): 日档输入 200 不被旧上界 120 回退
         四细分: 单位挂在卡里 ([日|月] 分段), 动作名是 auto-unit. */
      SP.thumb.auto = mkAuto(true, 'month', 6);
      spRenderCache(); await wait(60);
      var ub = document.querySelector('#spCacheBody [data-a="auto-unit"][data-k="thumb"][data-v="day"]');
      if (ub) ub.click();
      await wait(380);
      keep = document.getElementById('spKeep-thumb');
      keep.value = '200'; keep.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(380);
      out.unitThenKeep = keep.value;              // 期望 '200'
      out.unitPatchSent = posts.some(function(x){
        return x.auto && x.auto.thumb && x.auto.thumb.value === 200;
      });

      /* (3) 只读区动态更新 (修正 AI/AJ): 关->开, 节点保留 grow col
         Q3 四细分: 没有总开关了. 要看到关闭态必须**四类全关** --
         关掉一类只让"会跑"从 4 类降到 3 类, 读数仍然是上次清理的结果.
         这是四细分带来的语义变化: "全关"从一个开关变成一个组合状态. */
      SP.thumb.auto = mkAuto(true, 'month', 1);
      spRenderCache(); await wait(60);
      /* 逐个关掉四类. 每次都重画, 所以每轮都要重查节点. */
      for (var ci = 0; ci < 4; ci++) {
        var swAny = document.querySelector('#spCacheBody [data-a="auto-on"][aria-checked="true"]');
        if (!swAny) break;
        swAny.click();
        await wait(300);
      }
      var outBox = document.querySelector('#spCacheBody .auto-out .grow');
      out.readoff = (outBox ? outBox.textContent : '');
      out.readNodeSame = !!document.getElementById('spCacheAutoOut');
      /* 再全部开回来: 只点第一类, 读数就该恢复 */
      var swOn = document.querySelector('#spCacheBody [data-a="auto-on"][data-k="thumb"]');
      if (swOn) swOn.click();
      await wait(380);
      out.readon = (document.querySelector('#spCacheBody .auto-out .grow')||{}).textContent || '';

      /* (4) 前端缓存逐字段合并 (修正 AL): 两笔不同字段响应乱序, 后到旧快照不覆盖新值
         Q3 第 1 步之后 auto 是对象, 逐字段写会把整份 auto 换掉 --
         那一层必须深并, 否则 AL 那个 bug 在 auto 里原样复现.
         所以这条改成在 auto 内部验: 两笔各改一类, 乱序回来后两类的新值都要留住. */
      var def = function(){ return Promise.resolve(); };
      SP.thumb.auto = mkAuto(true, 'month', 6);
      var pending = [];
      /* 模拟服务端: 每笔 POST 在"处理时刻"抓一份完整快照入队, 响应乱序由我们控制 resolve 顺序.
         整份合并实现会把后到的旧快照整份覆盖, 逐字段/深并则不受影响. */
      var mkAutoObj = function(on){ return {
        thumb:{on:on,unit:'month',value:6}, cover:{on:on,unit:'month',value:6},
        sub:{on:on,unit:'month',value:6}, play:{on:on,unit:'month',value:6} }; };
      var srvState = { auto: mkAutoObj(true), lastClean:0 };
      window.fetch = function(u, o){
        var url = String(u), m = o && o.method;
        if (url.indexOf('/api/thumbcache') >= 0 && m === 'POST') {
          var bd = JSON.parse(o.body);
          if (bd.auto && typeof bd.auto === 'object') {
            Object.keys(bd.auto).forEach(function(k){
              srvState.auto[k] = Object.assign({}, srvState.auto[k], bd.auto[k]);
            });
          }
          var snap = JSON.parse(JSON.stringify(srvState));   // 处理时刻快照, 后续 resolve 不再变
          return new Promise(function(res){ pending.push({ snap: snap, res: res }); });
        }
        return realFetch.apply(this, arguments);
      };
      /* thumb 拨杆关 (先) + cover 拨杆关 (后): 两笔快照不同.
         resolve 顺序反过来: 后笔(cover 关)先回, 先笔(thumb 关)后回.
         整份合并 -> 后到的旧快照把 thumb 冲回开 (测红);
         深并 -> 各写各的类 (测绿). */
      SP.thumb.auto = mkAutoObj(true);
      spRenderCache(); await wait(60);
      var swT = document.querySelector('#spCacheBody [data-a="auto-on"][data-k="thumb"]');
      var swC = document.querySelector('#spCacheBody [data-a="auto-on"][data-k="cover"]');
      if (swT) swT.click();
      await wait(20);
      if (swC) swC.click();
      await wait(40);
      if (pending.length >= 2) {
        pending[1].res(new Response(JSON.stringify(pending[1].snap),
          { status:200, headers:{'Content-Type':'application/json'} }));   // cover 关的快照先回
        await wait(30);
        pending[0].res(new Response(JSON.stringify(pending[0].snap),
          { status:200, headers:{'Content-Type':'application/json' } }));   // thumb 关的快照后回
        await wait(120);
      }
      /* alScope: thumb 那一类必须是"关"(后到的先笔说关, 深并应留住)
         alAuto: cover 那一类也必须是"关"(先到的后笔说关, 不该被后到的旧快照冲回开) */
      out.alScope = !!(SP.thumb.auto && SP.thumb.auto.thumb && SP.thumb.auto.thumb.on === false);
      out.alAuto = !!(SP.thumb.auto && SP.thumb.auto.cover && SP.thumb.auto.cover.on === false);
      pending.length = 0;

      /* (5) 失败文案 (修正 AE): 桩抛错带 error, 断言原文 + 界面未保存 */
      window.fetch = function(u, o){
        if (String(u).indexOf('/api/thumbcache') >= 0 && o && o.method === 'POST') {
          return Promise.reject(new Error('权限不足'));
        }
        return realFetch.apply(this, arguments);
      };
      keep = document.getElementById('spKeep-thumb');
      if (keep) { keep.value = '15'; keep.dispatchEvent(new Event('change', { bubbles: true })); }
      await wait(300);
      out.failToast = (document.getElementById('toast')||{}).textContent || '';

      /* (6) 镜像框同步 (修正 AH): browse 合法整数 13 保存后两框同值; 12.7 拒绝另见 numcheck */
      window.fetch = function(u, o){
        if (String(u).indexOf('/api/thumbcache') >= 0 && o && o.method === 'POST'
            && JSON.parse(o.body).action === 'browse') {
          return Promise.resolve(new Response(JSON.stringify({ maxSourceMB:13, maxSourceMBFromCfg:13 }),
            { status:200, headers:{'Content-Type':'application/json'} }));
        }
        return realFetch.apply(this, arguments);
      };
      var bm = document.getElementById('spBrowseMB');
      if (bm) { bm.value = '13'; bm.dispatchEvent(new Event('change', { bubbles: true })); }
      await wait(300);
      out.browseMB = (document.getElementById('spBrowseMB')||{}).value;
      out.echoMB = (document.getElementById('spBrowseMBEcho')||{}).value;

      /* (7) 搜索六框: 成功路径无 ReferenceError (修正 Z-b) + 逐字段合并乱序 (修正 AL 搜索侧) */
      document.querySelector('#spNav [data-sec="search"]').click();
      await wait(500);
      /* 2026-11-21 第 3 节: 服务端当前可能是 engine=everything, 索引三项被按档遮挡,
         staleHours 不再带 data-sk, 逐字段合并就测不到了. 本段只验合并逻辑,
         先把内存夹具切到 auto 三档全可编辑, 不改服务端. finally 会还原 SP.search. */
      if (SP.search && SP.search.cfg) {
        SP.search = Object.assign({}, SP.search, {
          cfg: Object.assign({}, SP.search.cfg, { engine: 'auto' }),
          status: Object.assign({}, SP.search.status || {}, { engine: 'auto', indexMaintained: true }) });
        spRenderSearch();
      }
      errs.length = 0;
      var sInp = function(k){ return document.querySelector('#spSearchBody [data-sk="'+k+'"]'); };
      var sPending = [];
      window.fetch = function(u, o){
        var url = String(u), m = o && o.method;
        if (url.indexOf('/api/searchcfg') >= 0 && m === 'POST') {
          var bd = JSON.parse(o.body);
          return new Promise(function(res){ sPending.push({ cfg: bd.cfg, res: res }); });
        }
        return realFetch.apply(this, arguments);
      };
      var rInp = sInp('resultMax'), sInp2 = sInp('staleHours');
      if (rInp) { rInp.value = '50'; rInp.dispatchEvent(new Event('change', { bubbles: true })); }
      await wait(30);
      if (sInp2) { sInp2.value = '33'; sInp2.dispatchEvent(new Event('change', { bubbles: true })); }
      await wait(30);
      function sResp(cfg){
        return new Response(JSON.stringify({ cfg: cfg }), { status:200, headers:{'Content-Type':'application/json'} });
      }
      /* 两笔成功回写, 顺序解析: staleHours 先, resultMax 后; 逐字段合并互不覆盖 */
      if (sPending.length >= 2) {
        sPending[1].res(sResp(sPending[1].cfg));
        await wait(30);
        sPending[0].res(sResp(sPending[0].cfg));
        await wait(120);
      }
      out.searchNoRefErr = !errs.some(function(s){ return /ReferenceError/.test(s); });
      out.searchCfg = Object.assign({}, (SP.search && SP.search.cfg) || {});
    } catch (e) {
      out.thrown = String(e && e.message || e);
    } finally {
      window.removeEventListener('error', onErr);
      window.fetch = realFetch;
      SP.thumb = savedThumb; SP.search = savedSearch;
      spRenderCache();
    }
    out.errs = errs;
    return JSON.stringify(out);
  })()`);
  const px = JSON.parse(patchRaw || '{}');
  ok(!px.thrown, '三层修复专项块无抛错', px.thrown || '');
  ok(px.keepNodeSame === true && px.keepPatchOnly === true && px.keepToast === true && px.keepNoRefErr === true,
    '单项patch: 保留期框发单项/节点未替换/有toast/成功路径无ReferenceError(修正 Z-a)',
    JSON.stringify([px.keepNodeSame, px.keepPatchOnly, px.keepToast, px.keepNoRefErr]));
  ok(px.unitThenKeep === '200' && px.unitPatchSent === true,
    '切单位后改保留期: 天档输入200不被旧上界120回退, patch带200(修正 K)',
    JSON.stringify([px.unitThenKeep, px.unitPatchSent]));
  ok(/四类全部关闭/.test(px.readoff || '') && !/下次检查/.test(px.readoff || '')
      && /上次清理|尚未清理|检查过/.test(px.readon || '') && px.readNodeSame === true,
    '只读区: 切开关三档文案随之更新, 容器节点未替换(修正 AI/AJ)',
    JSON.stringify([px.readoff, px.readon, px.readNodeSame]));
  ok(px.alScope === true && px.alAuto === true,
    '前端缓存逐字段合并: 两笔响应乱序后 scope与auto 都保持各笔新值(修正 AL, alAuto表示未被旧快照覆盖)',
    JSON.stringify([px.alScope, px.alAuto]));
  ok(/权限不足/.test(px.failToast || '') && /界面未保存, 请核对服务端值/.test(px.failToast || '')
      && !/^操作失败, 界面未保存/.test(px.failToast || ''),
    '失败文案: 保留原始错误并补"界面未保存", 不退化(修正 AE)',
    px.failToast || '');
  ok(px.browseMB === '13' && px.echoMB === '13',
    '镜像框: browse 合法提交 13 后 spBrowseMB 与 Echo 同值(修正 AH)',
    JSON.stringify([px.browseMB, px.echoMB]));
  ok(px.searchNoRefErr === true,
    '搜索六框成功路径无ReferenceError(修正 Z-b)', px.searchNoRefErr);
  ok(px.searchCfg && px.searchCfg.resultMax === 50 && px.searchCfg.staleHours === 33,
    '搜索侧前端缓存逐字段合并: 两笔响应乱序后两字段都为新值(修正 AL 搜索侧)',
    JSON.stringify(px.searchCfg));
  ok(!!srRaw, '搜索与索引页交互块跑完(没有 JS 异常)', srRaw ? '' : 'EV 返回空');
  ok(JSON.stringify(sr.titles) === JSON.stringify(['搜索引擎', 'Everything', '索引', '上限与节奏']),
    '搜索与索引页: 四个折叠面板依次是 搜索引擎 / Everything / 索引 / 上限与节奏', JSON.stringify(sr.titles));
  ok(sr.evCardIn === true && sr.evCardNotInEng === true
    && sr.evFootIn === true && sr.evFootNotInEng === true,
    '拆面板: Everything 状态卡与[刷新]都搬进 [Everything], [搜索引擎] 不再持有',
    JSON.stringify([sr.evCardIn, sr.evCardNotInEng, sr.evFootIn, sr.evFootNotInEng]));
  ok(sr.warnBad === true && sr.warnAuto === true && sr.warnIndex === true
    && sr.warnOk === false && sr.warnNoDll === true && sr.warnForeign === true
    && sr.warnNotReady === true && sr.warnNoDb === true
    && sr.warnStarting === true && sr.warnRetry === true,
    '拆面板: Everything 告警三角改组件健康判据(与引擎档/中间态解耦, 全健康才不挂)',
    JSON.stringify([sr.warnBad, sr.warnAuto, sr.warnIndex, sr.warnOk, sr.warnNoDll,
      sr.warnForeign, sr.warnNotReady, sr.warnNoDb, sr.warnStarting, sr.warnRetry]));
  ok(sr.noH3 === true, '搜索与索引页: 老排版 h3 分节已删');
  ok(sr.noKv === true, '搜索与索引页: 老排版 .sp-kv 键值行已删');
  ok(sr.evRows === 4 && JSON.stringify(sr.evNames) === JSON.stringify(['组件', '助手', '主程序', '探测'])
    && /版本 1\.5\.0/.test(sr.evRow3Word || '') && sr.evErrP === 0,
    '语义重整: Everything 面板四层固定标签行(组件/助手/主程序/探测), 版本固定显示在主程序行',
    JSON.stringify([sr.evRows, sr.evNames, sr.evRow3Word, sr.evErrP]));
  ok(sr.evName === '组件' && !/Everything 服务/.test(sr.evRow1 || ''),
    '语义重整: 不再用"Everything 服务"把安装/程序/助手/主程序糊成一个主语',
    JSON.stringify([sr.evName, sr.evRow1]));
  ok(sr.evPs1 === '缺 ev-helper.ps1',
    '语义重整: 缺助手脚本的文案写 .ps1(不是 .exe, 与故障原文一致)', sr.evPs1);
  ok(sr.srDefOff === true && sr.srDefOn === true,
    '议题五 + §12 A: 六项等于默认时[恢复默认]锁住(aria-disabled, 状态锁静默), 改一项就解锁',
    JSON.stringify([sr.srDefOff, sr.srDefOn]));
  /* 查询历史 2026-11-13 搬到 [搜索引擎] 的 [当前引擎] 附注: 它属于请求不属于组件.
     无样本不画, 报路不报耗时, 连续 2 次才升警示色 -- 这四条口径沿用 2026-10-29 定案. */
  /* 查询历史 2026-11-13 并进 [当前引擎] 读数行(计划 §26.2): 口径从"无样本不画"改成
     "无样本写 上次查询 无记录" -- at=0 是服务端重启归零, 画一个占位比留空更能说明"这不是没有过,
     是本进程还没查过"; 仍然不写"还没搜过"那种替用户下结论的话. */
  ok(sr.noAtSz === '' && /上次查询 无记录/.test(sr.noAtRow2 || '')
    && !/还没搜过/.test(sr.noAtRow2 || ''),
    '语义重整: 没有查询样本时写"上次查询 无记录", 不写"还没搜过"',
    JSON.stringify([sr.noAtSz, sr.noAtRow2]));
  /* C 项: [上限与节奏] 注记拆成"单位列 + 提示段"(2026-11-13 用户点单) */
  ok(sr.unitW && sr.unitW.length === 6
    && sr.unitW.every(function(w){ return w !== null && Math.abs(w - 23) <= 0.5; }),
    '上限与节奏: 六个单位都落在 2em(23px) 定宽列里',
    JSON.stringify(sr.unitW));
  const limHints = (sr.limHintL || []).filter(function(x){ return x !== null; });
  ok(limHints.length === 5 && Math.max.apply(null, limHints) - Math.min.apply(null, limHints) < 0.6,
    '上限与节奏: 五条提示的左缘连成一条竖线(极差 < 0.6px)',
    JSON.stringify(sr.limHintL));
  ok((sr.limTxt || []).length === 6
    && sr.limTxt.every(function(t){ return t.indexOf(' · ') < 0; })
    && JSON.stringify(sr.limNoteN) === JSON.stringify([2, 1, 2, 2, 2, 2]),
    '上限与节奏: 注记里不再出现 " · ", 且无 hint 的行不画空 span(结果条数只有 1 个)',
    JSON.stringify([sr.limTxt, sr.limNoteN]));
  /* B 项: 六个数值框数字居中(2026-11-13 用户点单) */
  ok((sr.limAlign || []).length === 6 && sr.limAlign.every(function(v){ return v === 'center'; }),
    '上限与节奏: 六个数值框数字居中', JSON.stringify(sr.limAlign));
  ok((sr.limInW || []).length === 6 && sr.limInW.every(function(w){ return Math.abs(w - 74) <= 0.5; }),
    '上限与节奏: 六个框宽度仍是 74(零几何变化)', JSON.stringify(sr.limInW));
  ok((sr.baseAlign || []).length >= 1 && sr.baseAlign.every(function(v){ return v === 'right'; }),
    '上限与节奏: .sp-in.num 基础规则仍是 right(没被顺手改成 center)',
    JSON.stringify(sr.baseAlign));
  /* F 项: [当前引擎] 改实况读数(2026-11-13 用户定案, D 项已并入本项) */
  const fState = sr.f || {};
  const fMain = (o) => (o ? String(o.txt || '').split('·')[0].trim() : '');
  const F3 = ['Everything', '内置索引', '当前无法使用搜索功能'];
  const fKeys = ['ok', 'idx', 'ev', 'fb', 'dead', 'dead2', 'pend', 'env', 'envNo', 'none'];
  ok(fKeys.every(function(k){ return fState[k] && F3.indexOf(fMain(fState[k])) >= 0; }),
    '[当前引擎]: 十种夹具的主值只可能是三态之一',
    JSON.stringify(fKeys.map(function(k){ return [k, fMain(fState[k])]; })));
  ok(fKeys.every(function(k){ var t = fState[k] ? fState[k].txt : '';
      return t.indexOf('自动') < 0 && t.indexOf('只用 Everything') < 0
        && t.indexOf('只用 内置索引') < 0; }),
    '[当前引擎]: 档位词不再出现在这一行(防回退成档位回显)',
    JSON.stringify(fKeys.map(function(k){ return fState[k] && fState[k].txt; })));
  ok(fState.pend && /新档重启后生效/.test(fState.pend.txt) && /上次查询/.test(fState.pend.txt),
    '[当前引擎]: 原因与上次查询可并存(最多两段, 原因在前)',
    fState.pend && fState.pend.txt);
  ok(fState.none && /上次查询 无记录/.test(fState.none.txt) && fState.none.txt.indexOf('N/A') < 0,
    '[当前引擎]: 没有查询样本时写"上次查询 无记录", 不写 N/A',
    fState.none && fState.none.txt);
  ok(['ok', 'idx', 'ev', 'fb'].every(function(k){ return fState[k] && !fState[k].no; })
    && ['dead', 'dead2'].every(function(k){ return fState[k] && fState[k].no; }),
    '[当前引擎]: 警示色只给"真的搜不了"那一态',
    JSON.stringify(['ok', 'idx', 'ev', 'fb', 'dead', 'dead2']
      .map(function(k){ return [k, fState[k] && fState[k].no]; })));
  ok(fState.env && /由环境变量指定: index/.test(fState.env.txt)
    && fState.envNo && /由环境变量指定/.test(fState.envNo.txt)
    && fState.envNo.txt.indexOf('undefined') < 0,
    '[当前引擎]: env 接管时带值; envValues 缺失时降级成不带值(不出现 undefined)',
    JSON.stringify([fState.env && fState.env.txt, fState.envNo && fState.envNo.txt]));
  /* E 项: env 接管 engine 时引擎 seg 置灰(2026-11-13 用户定案) */
  ok(sr.lockSegN === 3 && (sr.lockSegDis || []).every(function(v){ return v === 'true'; })
    && (sr.lockSegWhy || []).every(function(v){ return v.indexOf('由环境变量指定') >= 0; })
    && sr.lockSegPost === 0,
    '搜索与索引: env 接管 engine 时三档按钮置灰(aria-disabled + data-lock), 点了不发 POST',
    JSON.stringify([sr.lockSegN, sr.lockSegDis, sr.lockSegWhy, sr.lockSegPost]));
  ok(/上次查询 <1 ms/.test(sr.zeroMsTxt || ''),
    '语义重整: 查询历史搬走后, 搜过但耗时 0 ms 仍说"上次查询 <1 ms"', sr.zeroMsTxt);
  ok(/上次走的内置索引/.test(sr.fbIdxTxt || '') && !/ms/.test(sr.fbIdxTxt || ''),
    '语义重整: 查询历史搬走后, 落到内置索引仍报路不报耗时', sr.fbIdxTxt);
  ok(/上次没问到/.test(sr.noneTxt || '') && !/连着/.test(sr.noneTxt || ''),
    '语义重整: 查询历史搬走后, 单次没问到仍只说"上次没问到"', sr.noneTxt);
  ok(sr.streakNoN === 1 && /连着 2 次没答上/.test(sr.streakTxt || '')
    && sr.streakColor === sr.warnColor,
    '语义重整: 连续 2 次没答上时附注升警示色并带次数',
    JSON.stringify([sr.streakTxt, sr.streakNoN, sr.streakColor]));
  /* 启动竞态四连(2026-10-29 用户点单): 启动中 / 等重试 / 启动超时 / 自动重探.
     头三条都是"status 注入", 最后一条是行为(把 spLoadSearch 换成假的数轮询次数). */
  ok(sr.startRows === 4 && /正在启动/.test(sr.startTxt || '') && /等待助手就绪/.test(sr.startTxt || '')
    && sr.startNoN === 0 && sr.startDead === false,
    '语义重整: 启动中助手行中性, 主程序行写"等待助手就绪", 不闪假故障',
    JSON.stringify([sr.startRows, sr.startTxt, sr.startNoN, sr.startDead]));
  ok(/正在重启/.test(sr.retryTxt || '') && /约 24 秒后再试/.test(sr.retryTxt || '')
    && /等待助手重启/.test(sr.retryTxt || '') && sr.retryNoN === 0,
    '语义重整: 助手在等重试时给倒计时, 主程序行不提前判故障',
    JSON.stringify([sr.retryTxt, sr.retryNoN]));
  ok(/启动超过 8 秒还没就绪/.test(sr.stuckTxt || '') && !/正在启动/.test(sr.stuckTxt || ''),
    '语义重整: 启动超过 8 秒时助手行明说原因(不再只写"没连上")', sr.stuckTxt);
  ok(sr.waitDone === true && sr.waitPolls === 2 && sr.waitMs < 3000,
    '搜索与索引页: 切引擎后 evwait 轮询到就绪并清 pending',
    JSON.stringify([sr.waitDone, sr.waitPolls, sr.waitMs]));
  ok(sr.wiredWait === 1,
    '搜索与索引页: seg 点击真的接上了自动重探(不是留了个没人调的函数)',
    JSON.stringify(sr.wiredWait));
  ok(sr.liveStart === true, '服务端 evStatus 带"启动中"两字段(starting / startingMs)',
    JSON.stringify(sr.liveStart));
  ok(sr.liveRetry === true, '服务端 evStatus 带重试倒计时(retryInMs)', JSON.stringify(sr.liveRetry));
  /* 服务端那半条(SS03): 配置性停止助手时,"为什么停"是操作叙述, 只该进日志.
     这里查源码而不是跑接口 -- 跑它要真的切一次引擎, 而 setcheck 可以对着正在用的实例跑,
     不能改人家的 search.json. */
  const SRV_SRC = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(SRV_SRC.indexOf("停掉 Everything 助手', ''") >= 0,
    '服务端: 配置性停止助手不写界面原因(只进日志)');
  /* SS04: 以"只用 Everything"启动时启动检查整段跳过, 但盘上那份 search.idx 还在 --
     要只读 sidecar 把 files/dirs/savedAt 填上, 否则页面照实报读数会画出"0 个文件 / 374 KB".
     同 SS03 一样查源码: 真跑要重启服务并改 search.json, 而 setcheck 会对正在用的实例跑,
     不能动人家的配置. */
  const evStartAt = SRV_SRC.indexOf('const sidecar = readIdxMeta();');
  const evStartBlk = evStartAt >= 0 ? SRV_SRC.slice(evStartAt, evStartAt + 700) : '';
  ok(evStartBlk.indexOf('searchScan.files = sidecar.files;') >= 0
    && evStartBlk.indexOf('applyIdxMeta(sidecar') < 0,
    '服务端: 只用 Everything 启动时只读 sidecar 填读数(不整读, 不重建)');
  /* SS05 / SS06: 切回需要索引的引擎时**按盘上状态重判**, 门闩不再是 scan.done.
     done 的语义只是"元数据已知", 启动检查 / 按需载入 / 扫描完成都会置真 --
     切到 everything 时正在扫描的那次, abortSearchScan 顺手 applyIdxMeta 置 done=true,
     切回来就被当成"已经处理过了", 那份索引(正因为旧才在重建)再没人管, 只能等定时重建
     那一轮(默认 24 小时)或重启服务. 后半句查全文件, 防的是有人把门闩加回去. */
  const backAt = SRV_SRC.indexOf("if (next.engine !== 'everything'");
  const backBlk = backAt >= 0 ? SRV_SRC.slice(backAt, backAt + 460) : '';
  ok(backAt >= 0 && backBlk.indexOf('!searchScan.running') >= 0
    && SRV_SRC.indexOf('!searchScan.done') < 0,
    '服务端: 切回需要索引的引擎时按盘上状态重判偏旧(门闩不再是 scan.done)',
    JSON.stringify([backAt, backBlk.slice(0, 40)]));
  /* SS07(2026-10-30 用户点单): 上限与节奏的[恢复默认]不越级 -- defaults 只把六项数值
     默认并回当前配置, engine 保留用户档. 原来整张 SEARCH_CFG_DEFAULT 写回,
     默认表里的 engine:'auto' 把用户选的档连带抹掉. 同上查源码: 真跑要写 search.json. */
  const defAt = SRV_SRC.indexOf("if (action === 'defaults')");
  const defBlk = defAt >= 0 ? SRV_SRC.slice(defAt, defAt + 400) : '';
  ok(defBlk.indexOf('delete lim.engine;') >= 0
    && defBlk.indexOf('setSearchCfg({ ...before, ...lim })') >= 0,
    '服务端: searchcfg defaults 只恢复六项数值, engine 保留当前档(不越级)',
    defBlk.slice(0, 60));
  ok(/^内置索引/.test(sr.fellTxt || '') && /Everything 没连上/.test(sr.fellTxt || '')
    && sr.fellNoN === 0 && sr.fellSrcColor !== sr.warnColor
    && sr.fellErrP === 1 && /助手已放弃/.test(sr.fellErrTxt || '') && sr.fellNoColor === sr.warnColor,
    '语义重整: 兜底时 [当前引擎] 报 内置索引 + 灰字原因(中性), Everything 面板只留故障原文(红)',
    JSON.stringify([sr.fellTxt, sr.fellNoN, sr.fellErrP, sr.fellNoColor]));
  ok(sr.deadRows === 4 && sr.deadStatus === '连不上'
    && /^当前无法使用搜索功能/.test(sr.deadTxt || '')
    && !/已退回内置索引/.test(sr.deadTxt || '') && sr.deadNoN === 2
    && sr.deadNoColor === sr.warnColor,
    '语义重整: "搜索不可用"归[搜索引擎]当前引擎并走警示色, 组件面板只报连不上',
    JSON.stringify([sr.deadRows, sr.deadStatus, sr.deadTxt, sr.deadNoN]));
  ok(sr.onlyRows === 4 && JSON.stringify(sr.onlyNames) === JSON.stringify(sr.evNames)
    && /版本 1\.5\.0/.test(sr.onlyRow3 || '') && !/未使用/.test(sr.onlyRow1 || '')
    && /^Everything/.test(sr.onlyCur || ''),
    '语义重整: Everything 面板与引擎档解耦(只用 Everything 档四行不变), 读数行只写引擎名',
    JSON.stringify([sr.onlyRows, sr.onlyNames, sr.onlyCur, sr.onlyRow3]));
  ok(sr.unusedRows === 4 && /^内置索引/.test(sr.unusedTxt || '')
    && !/Everything 未使用/.test(sr.unusedTxt || '') && sr.unusedDead === true,
    '语义重整: 只用内置索引时读数行只写"内置索引"(不再缀 Everything 未使用), 组件面板仍四行',
    JSON.stringify([sr.unusedRows, sr.unusedTxt, sr.unusedDead]));
  /* 2026-10-29 用户点单整改: "不维护"只当行尾后缀, 读数照实报 -- 切引擎只清内存,
     盘上那份 search.idx 一个字节都没动, 藏起来的结果是"看得见路径, 看不见大小, 也删不掉". */
  ok(sr.notMaintHasNum === true && sr.notMaintSuffix === true && sr.notMaintNoStale === true,
    '搜索与索引页: 只用 Everything 时已索引行照实报读数并缀"不维护", 盘上没有索引才写"没有索引"',
    JSON.stringify([sr.notMaintTxt, sr.notMaintHasNum, sr.notMaintSuffix, sr.notMaintNoStale]));
  ok(sr.idxNoteN === 0 && sr.idxNoteNormalN === 0 && sr.idxNoteScanN >= 1
    && /正在扫描/.test(sr.idxNoteScanTxt || ''),
    '搜索与索引页: 平常档/不维护档都不挂注记, 只有扫描中那句还在',
    JSON.stringify([sr.idxNoteN, sr.idxNoteNormalN, sr.idxNoteScanN, sr.idxNoteScanTxt]));
  /* 两颗按钮的禁用拆开了: 以前共用一个变量, 盘上那份索引于是删不掉. 重建仍禁(会先删旧文件
     再被引擎守卫中止), 删除可点(服务端只拒扫描中). 原重建按钮的 title 于 2026-11-21 按用户要求
     移除, 故此处只断言 reTitle 已为空, 禁用/可点的业务断言照旧保留. */
  ok(sr.reDisNotMaint === true && sr.delEnNotMaint === true
    && !(sr.reTitle || ''),
    '搜索与索引页: 只用 Everything 时[重建索引]禁用且无 title, [删除索引]盘上有文件时可点',
    JSON.stringify([sr.reDisNotMaint, sr.delEnNotMaint, sr.reTitle]));
  ok(/暂无索引/.test(sr.noIdxTxt || '') && sr.noIdxDel === true && sr.noIdxRe === true,
    '搜索与索引页: 盘上没有索引时写"暂无索引", 两颗按钮都禁用',
    JSON.stringify([sr.noIdxTxt, sr.noIdxDel, sr.noIdxRe]));
  ok(/^引擎/.test((sr.engLab || '').trim()) && sr.segIdxTxt === '只用 内置索引'
    && sr.refNoteN === 0 && sr.curEngLab === '当前引擎'
    && (sr.engLabs || []).indexOf('当前引擎') >= 0,
    '搜索与索引页: 引擎标签保留 + 第三档写"只用 内置索引" + 新增[当前引擎]读数行',
    JSON.stringify([sr.engLab, sr.engLabs, sr.curEngLab, sr.segIdxTxt, sr.refNoteN]));
  /* 2026-11-13 两条 [当前引擎] + 刷新局部重画 + 服务端实况字段. */
  ok(/^Everything/.test(sr.curAuto || '') && /新档重启后生效/.test(sr.curAuto || '')
    && /上次查询 12 ms/.test(sr.curAuto || ''),
    '[当前引擎]搜索引擎: 实况取 st.engine(含待重启), 查询历史并进同一行',
    JSON.stringify([sr.curAuto, sr.curNote]));
  ok(sr.refreshRebuilt === true && sr.refreshFocus === true,
    '搜索与索引页: [刷新] 整段重画(数值框节点被重建), 焦点仍还给刷新按钮',
    JSON.stringify([sr.refreshRebuilt, sr.refreshFocus]));
  /* 这条钉的是 2026-11-13 报上来的那个组合: 数据已恢复, 但三角摘不掉 + [当前引擎] 还是旧文案.
     两处必须同时归位 -- 只修一处等于把矛盾挪到另一半. */
  ok(/当前无法使用搜索功能/.test(sr.staleCur || '') && sr.refreshWarnGone === true
    && sr.refreshIcoHidden === true && !/当前无法使用搜索功能/.test(sr.refreshCur || ''),
    '搜索与索引页: [刷新]后三角与[当前引擎]同时归位(不再"已连上还挂灰三角/还写搜不了")',
    JSON.stringify([sr.staleCur, sr.refreshWarnGone, sr.refreshIcoHidden, sr.refreshCur]));
  /* 失焦即存: 六项数值改完失焦就落库, 不点[应用]. 四条一起看才完整 --
     发不发(去重) / 发什么 / 回写什么 / 重画. */
  ok(sr.p1 === 0 && sr.p1Cfg === null && sr.rmAfter === String(sr.rmBefore) && sr.limSame === true
    && sr.rmToast === '请填 10~2000 的整数(条), 已恢复原值',
    '搜索与索引页: [结果条数]填0失焦 -> 小于下限不提交, 回填原值并弹整数(条)模板, 面板不重画',
    JSON.stringify([sr.p1, sr.p1Cfg, sr.rmBefore, sr.rmAfter, sr.limSame, sr.rmToast]));
  ok(sr.p2 === 1 && sr.p2again === 1 && sr.p3 === 1 && sr.staleBack === String(sr.staleBefore)
    && sr.toastTxt === '请填 0~720 的整数(小时), 已恢复原值',
    '搜索与索引页: 合法10发一笔, 同值不再发; 空值不发并回填原值 + 整数(小时)模板',
    JSON.stringify([sr.p2, sr.p2again, sr.p3, sr.staleBefore, sr.staleBack, sr.toastTxt]));
  ok(sr.p4 === 3 && sr.p4Cfg[0] === true && sr.p4Cfg[1] === true,
    '搜索与索引页: 两个框各改一次各发一笔(立即提交), 两处改动都带到服务器(单项 patch 从多笔查)',
    JSON.stringify([sr.p4, sr.p4Cfg]));
  ok(sr.rmMin === '10' && sr.slMin === '0' && sr.toMin === '1'
    && JSON.stringify(sr.limAttrs) === JSON.stringify({
      scanLimit: ['0', '5000000', '1'], resultMax: ['10', '2000', '1'],
      staleHours: ['0', '720', '1'], rebuildHours: ['0', '720', '1'],
      evTimeoutMs: ['1', '60', '0.5'], evCooldownMs: ['0', '600', '0.5'],
    }),
    '搜索与索引页: 六框原生 min/max/step 全部来自规格 (结果条数10~2000, 问Everything 1~60秒)',
    JSON.stringify({ rmMin: sr.rmMin, slMin: sr.slMin, toMin: sr.toMin, attrs: sr.limAttrs }));
  /* 2026-11-21 第 3 节: 两字段分判遮挡. auto 不遮 ev 两项是硬口径 --
     旧判据拿 maintained 一刀切, setcheck 在 auto 档取不到 data-sk="evTimeoutMs" 直接异常. */
  const mkShapeOK = function(s, masked){
    if (!s || s.missing) return false;
    return masked
      ? (s.sk === '' && s.type === 'text' && s.val === '-' && s.numlock === true
        && s.ttlmask === true && s.aria === 'true' && s.ro === true
        && s.reason === '' && !s.hasReason && s.title === '' && !s.hasTitle
        && s.align === 'center')
      : (!!s.sk && s.type === 'number' && !s.numlock && !s.ttlmask
        && s.reason === '' && s.dis !== true && s.align === 'center');
  };
  ok(mkShapeOK(sr.maskAuto.sl, false) && mkShapeOK(sr.maskAuto.rm, false)
    && mkShapeOK(sr.maskAuto.sh, false) && mkShapeOK(sr.maskAuto.rh, false)
    && mkShapeOK(sr.maskAuto.et, false) && mkShapeOK(sr.maskAuto.ec, false),
    '第 3 节: auto 档六框全部可编辑, ev 两项不因 indexMaintained=true 被误遮',
    JSON.stringify(sr.maskAuto));
  ok(mkShapeOK(sr.maskIndex.et, true) && mkShapeOK(sr.maskIndex.ec, true)
    && mkShapeOK(sr.maskIndex.sl, false) && mkShapeOK(sr.maskIndex.sh, false)
    && mkShapeOK(sr.maskIndex.rh, false) && mkShapeOK(sr.maskIndex.rm, false),
    '第 3 节: engine=index 只遮 evTimeoutMs / evCooldownMs, 索引三项与 resultMax 不遮',
    JSON.stringify(sr.maskIndex));
  ok(mkShapeOK(sr.maskEv.sl, true) && mkShapeOK(sr.maskEv.sh, true)
    && mkShapeOK(sr.maskEv.rh, true) && mkShapeOK(sr.maskEv.et, false)
    && mkShapeOK(sr.maskEv.ec, false) && mkShapeOK(sr.maskEv.rm, false),
    '第 3 节: engine=everything 只遮索引三项, ev 两项与 resultMax 不遮',
    JSON.stringify(sr.maskEv));
  ok(!!sr.stackPerm && sr.stackPerm.sk === 'scanLimit' && sr.stackPerm.reason === '权限不足'
    && !sr.stackPerm.ttlmask && /没有\[搜索与索引\]操作权限/.test(sr.stackPerm.title || ''),
    '第 3 节三锁: 遮挡档遇远程权限锁只出权限锁, 不叠加遮挡态',
    JSON.stringify(sr.stackPerm));
  ok(!!sr.stackEnv && sr.stackEnv.sk === 'evTimeoutMs' && sr.stackEnv.type === 'number'
    && sr.stackEnv.dis === true && sr.stackEnv.reason === '' && !sr.stackEnv.ttlmask,
    '第 3 节三锁: index 档遇环境变量锁只出真 disabled, 不叠加遮挡态',
    JSON.stringify(sr.stackEnv));
  /* 遮挡态不带 data-sk, 既进不了单项失焦即存, 也进不了批量提交.
     人工强设 value 后没有回填 handler (readonly 框用户根本输入不了), 所以这里只钉
     "不写 / 不提示", 不要求人工塞进去的假值被改回 '-'. */
  ok(!!sr.maskChange && sr.maskChange.posts === 0
    && !/请填/.test(sr.maskChange.toast || ''),
    '第 3 节: 遮挡态注入 change 不进失焦即存, 不发 POST, 不弹请填提示',
    JSON.stringify(sr.maskChange));
  ok(!!sr.maskClick && sr.maskClick.text === '' && sr.maskClick.hidden === true,
    '批A 遮挡态静默: 真点 [-] 不弹 toast',
    JSON.stringify(sr.maskClick));
  ok(!!sr.ttlMask && !!sr.ttlMask.a && !!sr.ttlMask.b
    && sr.ttlMask.a.align === 'center' && sr.ttlMask.b.align === 'center'
    && sr.ttlMask.a.val === '-' && sr.ttlMask.b.val === '-'
    && sr.ttlMask.a.lock === null && sr.ttlMask.b.lock === null
    && !sr.ttlMask.a.hasTitle && !sr.ttlMask.b.hasTitle,
    '批A 会话时限回归: 关闭态两颗 [-] 居中且静默, 与管理页一致',
    JSON.stringify(sr.ttlMask));
  ok(!!sr.maskSave && sr.maskSave.posts === 1 && !!sr.maskSave.cfg
    && !('scanLimit' in sr.maskSave.cfg) && !('staleHours' in sr.maskSave.cfg)
    && !('rebuildHours' in sr.maskSave.cfg)
    && sr.maskSave.cfg.resultMax === 500 && sr.maskSave.cfg.evTimeoutMs === 4000,
    '第 3 节: 遮挡态点[全部保存]只提交可见项, 被遮三项不进 payload, 真值不会被 "-" 覆盖',
    JSON.stringify(sr.maskSave));
  /* 远程无权限: 能看不能改(2026-11-13). 三条分别钉 输入框 / 按钮 / 恢复. */
  ok(sr.roN === 6 && sr.roLock === 6 && sr.roDis === 0
    && (sr.roSeg || []).length === 3
    && sr.roSeg.every(function(x){ return x === 'true'; }),
    '远程无[搜索与索引维护]: 六个数值框 aria-disabled + readonly + data-lock=权限不足(不再真 disabled), 引擎三档全 aria-disabled',
    JSON.stringify([sr.roN, sr.roLock, sr.roDis, sr.roSeg]));
  ok(sr.roSave === 'true' && sr.roDefault === 'true' && sr.roReindex === 'true'
    && sr.roDel === 'true' && sr.roPosts === 0,
    '远程无权限: 四颗写按钮置灰, 点[应用]被 capture 层拦下(不发请求)',
    JSON.stringify([sr.roSave, sr.roDefault, sr.roReindex, sr.roDel, sr.roPosts]));
  ok(sr.roRefresh === '' && sr.roCopy === '' && sr.rwDis === 0 && sr.rwSave === null,
    '远程无权限时[刷新]/[复制路径]仍可用; 有权限时六框恢复可编辑',
    JSON.stringify([sr.roRefresh, sr.roCopy, sr.rwDis, sr.rwSave]));
  ok(/尚未转码/.test(sr.trEmpty || '') && /转封装/.test(sr.trRemux || '')
    && /软件 libx264/.test(sr.trSoft || '') && /硬件 NVENC/.test(sr.trHard || '')
    && /上次转码/.test(sr.trHard || ''),
    '[当前引擎]转码器: 三档实况 + 空档, 文案标明"上次转码"不冒充实时',
    JSON.stringify([sr.trEmpty, sr.trRemux, sr.trSoft, sr.trHard]));
  /* G 项: 补"没 FFmpeg"档 + 硬件档去重 + FFmpeg 面板四行(2026-11-14 用户定案) */
  const tx = sr.trX || {};
  ok(tx.dead0 && /^暂未找到 FFmpeg/.test(tx.dead0.txt) && !/尚未转码/.test(tx.dead0.txt)
    && /转码与转封装都用不了/.test(tx.dead0.txt),
    '转码器: 没 FFmpeg 且没转过 -> 主值"暂未找到 FFmpeg", 不再承诺"转过一次之后..."',
    JSON.stringify(tx.dead0));
  ok(tx.dead1 && /^暂未找到 FFmpeg/.test(tx.dead1.txt) && /上次引擎: 硬件 NVENC/.test(tx.dead1.txt),
    '转码器: 没 FFmpeg 但有历史 -> 主值答现在, 历史降为"上次引擎:" 副注',
    JSON.stringify(tx.dead1));
  ok(tx.hw && /^硬件 NVENC/.test(tx.hw.txt) && tx.hw.txt.indexOf('ffmpeg') < 0,
    '转码器: 硬件档用 hw 字段拼"硬件 NVENC", 不再出现 "硬件 ffmpeg(硬编 ...)"',
    JSON.stringify(tx.hw));
  ok(tx.dead0 && tx.dead0.warn === true && tx.dead1 && tx.dead1.warn === true
    && tx.hw && tx.hw.warn === false && tx.empty && tx.empty.warn === false,
    '转码器: [转码器] 面板三角接 !ffActive(没装时亮, 装了就灭)',
    JSON.stringify([tx.dead0 && tx.dead0.warn, tx.dead1 && tx.dead1.warn,
      tx.hw && tx.hw.warn, tx.empty && tx.empty.warn]));
  ok(tx.dead0 && (tx.dead0.segLock || []).every(function(v){ return v !== 'true'; }),
    '转码器: 没 FFmpeg 时三档 seg 仍可点(先配置后装程序是合法用法)',
    JSON.stringify(tx.dead0 && tx.dead0.segLock));
  ok(tx.dead0 && tx.dead0.no === true && tx.dead1 && tx.dead1.no === true
    && tx.hw && tx.hw.no === false,
    '转码器: 只有"暂未找到 FFmpeg"走警示色',
    JSON.stringify([tx.dead0 && tx.dead0.no, tx.dead1 && tx.dead1.no, tx.hw && tx.hw.no]));
  ok((sr.ffWarn || '').indexOf('也不会生成视频封面') < 0,
    '[FFmpeg] 面板: 删掉那句错话(没 ffmpeg 也照样有封面, 靠 #t=秒)', sr.ffWarn);
  ok(sr.ffBr === 3, '[FFmpeg] 面板: 警示段断成四行(3 个 <br>)', String(sr.ffBr));
  ok(/无法播放的格式: mkv \/ avi \/ wmv \/ flv \/ mpg \/ mpeg \/ 3gp/.test(sr.ffWarn || '')
    && /部分可播: ts \/ m2ts \/ mts/.test(sr.ffWarn || '')
    && /\.mts 多为 AC-3, 通常需要 FFmpeg/.test(sr.ffWarn || '')
    && !/ts \/ m2ts \(需/.test(sr.ffWarn || ''),
    '[FFmpeg] 面板: 第 2 行 7 个格式, 第 3 行含 mts 与 AC-3 提示',
    sr.ffWarn);
  ok([].every.call(sr.ffWarn || '', function(ch){ var c = ch.charCodeAt(0);
    return !(c===0xFF0C || c===0xFF1A || c===0xFF08 || c===0xFF09 || c===0xFF1B || c===0x3001 || c===0x2026); }),
    '[FFmpeg] 面板: 警示段不含全角标点(站内全角逗号为 0 处)', sr.ffWarn);
  ok(/lastTranscode: \{ \.\.\.lastTranscode \}/.test(SRV_SRC)
    && /engine: t\.hardware \? 'hardware'/.test(SRV_SRC),
    '服务端: /api/thumbcache 回 lastTranscode, 三值按实际成功的档记',
    SRV_SRC.indexOf('lastTranscode: { ...lastTranscode }'));
  ok(Math.abs(sr.idxOff) <= 2,
    '搜索与索引页: 已索引行标签与值首行齐平(不再低 8px)',
    JSON.stringify([sr.idxOff, sr.idxRowH]));
  ok(sr.barPct === '44' && sr.barW === '44%' && sr.barRole === 'progressbar'
    && /正在扫描 320 \/ 730 个文件夹/.test(sr.scanNote || '')
    && sr.disScan === true,
    '搜索与索引页: 扫描中给进度条 + 两颗按钮禁用',
    JSON.stringify([sr.barPct, sr.barW, sr.barRole, sr.scanNote, sr.disScan]));
  ok(sr.warnRow === true && sr.warnGone === true,
    '搜索与索引页: 范围不一致时独立一行警示', JSON.stringify([sr.warnRow, sr.warnGone]));
  ok(sr.pathIsSpan === true && sr.pathNoInput === true && /search\.idx$/.test(sr.pathTxt || '')
    && sr.copyPri === false && sr.copyTxt === '复制路径',
    '搜索与索引页: 索引文件是只读 pathtext + [复制路径] 中性',
    JSON.stringify([sr.pathIsSpan, sr.pathNoInput, sr.copyPri, sr.copyTxt]));
  ok(sr.savePri === true, '搜索与索引页: 上限与节奏[应用]仍是 pri 主按钮', String(sr.savePri));
  ok(/12,?845 个文件/.test(sr.countedTxt || '') && /1,?120 个文件夹/.test(sr.countedTxt || '')
    && /建立于/.test(sr.countedTxt || '')
    && /偏旧/.test(sr.staleTxt || '') && sr.staleColor === sr.warnColor,
    '搜索与索引页: 已索引行含大小与建立时间, 偏旧走警示色',
    JSON.stringify([sr.countedTxt, sr.staleTxt, sr.staleColor]));
  ok(!!sr.segOnBg && sr.segOnBg === sr.acc2,
    '搜索与索引页: 分段选中态是实底 --acc2(与封面图/缓存同族)', JSON.stringify([sr.segOnBg, sr.acc2]));
  ok(sr.qOpen === true && sr.qAriaOpen === 'true' && sr.qClosed === true && sr.qAriaClosed === 'false',
    '搜索与索引页: 引擎 ? 圆点开合正常(spEngQ)',
    JSON.stringify([sr.qOpen, sr.qAriaOpen, sr.qClosed, sr.qAriaClosed]));
  ok(sr.qKb === true, '搜索与索引页: 键盘回车也能展开 ?(不是只能点)');
  ok(sr.segFirst === '(推荐) 自动' && /查询Everything状态失败自动退回\[内置索引\]/.test(sr.qTxt)
    && /无外部依赖,稳定性强/.test(sr.qTxt)
    && /<br>只用 Everything = 无需维护索引,实时性强大\. /.test(sr.qHtml)
    && /<br><span class="qind">只用 <\/span>缺点:Everything进程/.test(sr.qHtml),
    '搜索与索引页: 推荐档写"(推荐) 自动", ? 说明四行按用户原文(2026-10-30, 只用 Everything 档优点/缺点各一行)',
    JSON.stringify([sr.segFirst, sr.qHtml]));
  ok(sr.accPersist === false, '搜索与索引页: 收起状态扛得住重画(SP.acc 记住了)');
  ok(JSON.stringify(sr.accReset) === JSON.stringify([false, true, true, true])
    && /"sreng":false/.test(sr.accStore || ''),
    '搜索与索引页: 进分区按本地记录读回(sreng 仍收起, 另三块含 [Everything] 展开)',
    JSON.stringify([sr.accReset, sr.accStore]));
  ok(JSON.stringify(sr.skKeys) === JSON.stringify(['scanLimit', 'resultMax', 'staleHours',
    'rebuildHours', 'evTimeoutMs', 'evCooldownMs']) && JSON.stringify(sr.footBtns) === JSON.stringify(['全部保存', '恢复默认']),
    '搜索与索引页: 六个数值 + 全部保存/恢复默认都在', JSON.stringify([sr.skKeys, sr.footBtns]));
  /* 2026-11-02 改档: 恢复默认是**1 档提醒**, 按钮跟着降成中性(旧契约 dgr push 已废 --
     它和 3 档致命的[删除索引]长得一样, 分不出轻重). 红只留给 3 档, 不然红色泛滥就没有意义. */
  ok(!!sr.footCls && sr.footCls.lv2 === false && sr.footCls.lv3 === false
    && sr.footCls.push === true,
    '搜索与索引页: [恢复默认]1 档提醒 -> 中性按钮(不再与[删除索引]同款)', JSON.stringify(sr.footCls));
  ok(!!sr.actCls.reindex && sr.actCls.reindex.lv2 === true && sr.actCls.reindex.lv3 === false,
    '搜索与索引页: [重建索引]2 档危险 -> lv2(悬停才红, 非常驻)', JSON.stringify(sr.actCls.reindex));
  ok(!!sr.actCls.del && sr.actCls.del.lv3 === true,
    '搜索与索引页: [删除索引]3 档致命 -> lv3(常驻红字红边)', JSON.stringify(sr.actCls.del));
  /* 2026-11-02 分档: 恢复默认=1 档提醒(橙键, 非 solid) / 重建索引=2 档危险 / 删除索引=3 档致命. */
  ok(JSON.stringify(sr.dlg) === JSON.stringify([
      'sr-default:alert/notsolid/提醒', 'sr-reindex:alert/solid/危险', 'sr-del:alert/solid/致命']) && dlgN === 0,
    '搜索与索引页: 三颗破坏性动作按提醒/危险/致命分档(alert 壳), 取消不发请求',
    JSON.stringify([sr.dlg, dlgN]));
  /* SR47(2026-10-30 用户点单): 上限与节奏的[恢复默认]只恢复六项数值, 不越级碰引擎 --
     确认框正文要写明"引擎档位不在这个面板, 保持不动", 不给"会动引擎"的歧义. */
  ok(/六个数值/.test(sr.defTxt || '') && /引擎档位不在这个面板, 保持不动/.test(sr.defTxt || ''),
    '搜索与索引页: 上限与节奏[恢复默认]确认框写明引擎档位不动(只恢复六项数值)', sr.defTxt);
  /* 2026-10-29 用户点单(截图红线): [刷新] [重建索引] [应用] 从标签列底下挪到值列一侧.
     三块面板的 foot 一起断(footMl 3 个都 98px), 外加实际对齐量(footOff = 0) --
     只断 margin 值的话, 选择器被人改坏时这里照样绿. */
  ok(sr.footMl && sr.footMl.length === 3
    && sr.footMl.every(function(x){ return x === '98px'; }) && sr.footOff === 0,
    '搜索与索引页: 三颗动作按钮左缘对齐值列(桌面缩进 98, 361 档归零)',
    JSON.stringify([sr.footMl, sr.footOff]));

  // 日志分区: 必须真读到内容(这一条是唯一"读文件"的路, 最容易因为日志路径没传对而空)
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1500);
  const logLen = await EV('(document.getElementById("spLogText")||{}).textContent ? document.getElementById("spLogText").textContent.length : -1');
  ok(logLen > 20, '运行日志读到了内容', 'len=' + logLen);
  /* 运行日志[全屏 文本区](2026-11-12 重做, 样板 样板-运行日志真全屏-2026-11-12.html 档 A):
     行为腿在这里(存在性 / 真点一遍 / 退出), 源码腿在 samplecheck.
     旧版(2026-10-30)"放大"只是撑满 .sp-main 剩余空间(侧栏 252 + 页头 50 都还在);
     现在是整页盖住 + 44px 工具条. 断言随之改成"整屏几何", 不再钉"12px 空位".
     ⚠ 高度只比增量与占屏比, 不钉绝对像素 -- "随窗走不写死"正是这条设计本身. */
  const lgGeom = await EV(`(function(){
    var foot = document.querySelector('#spLogBody .sp-foot');
    var btns = foot ? [].slice.call(foot.querySelectorAll('button')) : [];
    var big = foot ? foot.querySelector('[data-a="lg-big"]') : null;
    var pre = document.getElementById('spLogText');
    return JSON.stringify({
      first: btns.length ? btns[0].dataset.a : '',
      label: big ? big.textContent : '',
      ml: foot ? getComputedStyle(foot).marginLeft : '',
      bar: !!document.querySelector('#spLogBody .lg-bar'),
      h0: pre ? Math.round(pre.getBoundingClientRect().height) : 0 });
  })()`);
  const lg0 = JSON.parse(lgGeom || '{}');
  ok(lg0.first === 'lg-big' && lg0.label === '全屏 文本区' && lg0.ml === '98px'
    && lg0.bar === false,
    '运行日志: [全屏 文本区] 在动作行最前, 左缘对齐值列(98), 常规档没有工具条', lgGeom);
  const lgH0 = lg0.h0;
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);
  await sleep(300);
  const lg1 = JSON.parse(await EV(`(function(){
    var exit = document.querySelector('#spLogBody .lg-exit');
    var bar = document.querySelector('#spLogBody .lg-bar');
    var pre = document.getElementById('spLogText');
    var pr = pre.getBoundingClientRect(), top = document.querySelector('.sp-top');
    var nav = document.querySelector('.sp-nav');
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('logbig'),
      label: exit ? exit.textContent : '',
      pressed: exit ? exit.getAttribute('aria-pressed') : '',
      barH: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
      h1: Math.round(pr.height),
      ph: Math.round(pr.height / innerHeight * 100),
      pw: Math.round(pr.width / innerWidth * 100),
      topHidden: getComputedStyle(top).visibility === 'hidden',
      navHidden: getComputedStyle(nav).visibility === 'hidden',
      mainOverflow: getComputedStyle(document.querySelector('.sp-main')).overflowY,
      rows: pre.textContent.split('\\n').length });
  })()`) || '{}');
  ok(lg1.big === true && lg1.label === '退出全屏' && lg1.pressed === 'true'
    && lg1.h1 > lgH0 + 60 && lg1.pw >= 98 && lg1.ph >= 85,
    '运行日志: 点[全屏 文本区]整页盖住, 文本区到整屏宽高(logbig + 文案翻[退出全屏])',
    JSON.stringify([lgH0, lg1]));
  ok(lg1.barH >= 40 && lg1.topHidden === true && lg1.navHidden === true
    && lg1.mainOverflow === 'hidden',
    '运行日志: 全屏态 工具条在 + 页头侧栏真下线(visibility) + 后台滚动被锁',
    JSON.stringify([lg1.barH, lg1.topHidden, lg1.navHidden, lg1.mainOverflow]));
  /* 三形态(2026-11-12 点单): 大屏 [自动滚动] / 移动 [跟随] / 迷你 纯图标.
     大屏这一档在这里验(移动与迷你两档在下面手机段验); 同时钉住"菜单不许重复放
     [重新载入] 与 [自动滚动]" -- 用户报的就是同一个动作/同一个开关在同屏出现两次. */
  const lgSw = JSON.parse(await EV(`(function(){
    var bar=document.querySelector('#spLogBody .lg-bar');
    var sw=bar.querySelector('.sp-sw');
    var m=document.getElementById('lgMenu');
    return JSON.stringify({
      label: sw?sw.innerText.trim():'', role: sw?sw.getAttribute('role'):'',
      boxes: bar.querySelectorAll('input[type=checkbox]').length,
      menuActs: [].slice.call(m.querySelectorAll('[data-a]')).map(function(b){return b.dataset.a;}).join(','),
      menuInputs: m.querySelectorAll('input').length });})()`) || '{}');
  ok(lgSw.role === 'switch' && lgSw.label === '自动滚动' && lgSw.boxes === 0,
    '运行日志: 大屏档开关叫[自动滚动](role=switch, 工具条上已无勾选框)',
    JSON.stringify([lgSw.role, lgSw.label, lgSw.boxes]));
  ok(lgSw.menuActs.indexOf('lg-reload') < 0 && lgSw.menuInputs === 0,
    '运行日志: ⋮ 菜单不再重复放[重新载入]与[自动滚动]',
    JSON.stringify([lgSw.menuActs, lgSw.menuInputs]));
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);
  await sleep(300);
  const lg2 = JSON.parse(await EV(`(function(){
    var big = document.querySelector('#spLogBody [data-a="lg-big"]');
    var pre = document.getElementById('spLogText');
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('logbig'),
      label: big ? big.textContent : '',
      bar: !!document.querySelector('#spLogBody .lg-bar'),
      h2: pre ? Math.round(pre.getBoundingClientRect().height) : 0,
      topShown: getComputedStyle(document.querySelector('.sp-top')).visibility !== 'hidden' });
  })()`) || '{}');
  ok(lg2.big === false && lg2.label === '全屏 文本区' && lg2.bar === false
    && lg2.topShown === true && Math.abs(lg2.h2 - lgH0) <= 4,
    '运行日志: 再点退出(类撤, 工具条消失, 页头回来, 高度回常规档)',
    JSON.stringify([lgH0, lg2]));
  /* 撑穿回归(2026-10-30, LG08/LG09 原意): 短日志量不出来 -- 旧版 min-height:100% 在长内容时
     被撑穿(实测 126k 字符撑到 2.7 万 px, 滚轮失灵). 现在改成填 SP.log.text 再由 spRenderLog
     回填, 而不是直接改 DOM 文本: 2026-11-12 起重画会从缓冲回填, 直接改 DOM 会被冲掉. */
  await EV(`SP.log.text = 'x\\n'.repeat(3000)`);
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);
  await sleep(300);
  const lg3 = JSON.parse(await EV(`(function(){
    var main = document.querySelector('.sp-main');
    var pre = document.getElementById('spLogText');
    var pr = pre.getBoundingClientRect();
    return JSON.stringify({
      sMain: main.scrollHeight, cMain: main.clientHeight,
      h: Math.round(pr.height),
      gL: Math.round(pr.left), gR: Math.round(innerWidth - pr.right),
      gB: Math.round(innerHeight - pr.bottom),
      iH: innerHeight,
      rows: pre.textContent.split('\\n').length });
  })()`) || '{}');
  /* 全屏态文本区是 fixed 层的子元素, 直接相对视口: 左右底三边应贴 0(<=1 容差), 顶留工具条.
     .sp-main 不许出现可滚动溢出(hidden 下 scrollHeight 仍可能大于 clientHeight). */
  ok(lg3.sMain <= lg3.cMain + 1 && lg3.h < lg3.iH
    && Math.abs(lg3.gL) <= 1 && Math.abs(lg3.gR) <= 1 && Math.abs(lg3.gB) <= 1,
    '运行日志: 长文本全屏不撑穿, 文本区左右底贴边(0 空位)', JSON.stringify(lg3));
  ok(lg3.rows >= 1000, '运行日志: 全屏后长文本从缓冲回填(重画不丢内容)', lg3.rows);
  await EV(`SP.log.text = ''`);
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);   // 退出, 不影响后续用例
  await sleep(200);
  /* 驻留(2026-10-30 18:29, LG10/LG11): 进全屏 -> 真刷新一次 -> 重进设置页+日志分区,
     类与文案都要还在; 收尾点回并清 localStorage, 不给后续用例留脏状态. */
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);   // 再进全屏
  await sleep(250);
  await cmd('Page.reload', {});
  await sleep(2000);
  await freezeSync();
  await EV(`openSetPage(document.body)`);
  await sleep(500);
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1600);
  const lg4 = JSON.parse(await EV(`(function(){
    var btn = document.querySelector('#spLogBody .lg-exit');
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('logbig'),
      label: btn ? btn.textContent : '',
      stored: (function(){ try { return sessionStorage.getItem('fb-sp-logbig'); } catch(_) { return null; } })()
    });
  })()`) || '{}');
  ok(lg4.big === true && lg4.label === '退出全屏' && lg4.stored === '1',
    '运行日志: 全屏态刷新后保持(存 fb-sp-logbig)', JSON.stringify(lg4));
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);   // 退出
  await sleep(200);
  await EV(`(function(){ try { sessionStorage.removeItem('fb-sp-logbig'); } catch(_) {} })()`);

  /* 2026-11-12 口径变更: 驻留从 localStorage 搬到 sessionStorage(用户报"关掉网页再开,
     一进[运行日志]就自动全屏, 像 bug"). 上面那条钉的是"刷新还在", 这里补反向的一条 --
     会话清掉(约等于关掉标签页)之后必须回到常规档, 否则说明有人又把它写回 localStorage 了. */
  await cmd('Page.reload', {});
  await sleep(2000);
  await freezeSync();
  await EV(`openSetPage(document.body)`);
  await sleep(500);
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1500);
  const lg5 = JSON.parse(await EV(`(function(){
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('logbig'),
      ls: (function(){ try { return localStorage.getItem('fb-sp-logbig'); } catch(_) { return 'ERR'; } })() });})()`) || '{}');
  ok(lg5.big === false && lg5.ls === null,
    '运行日志: 会话清掉后回到常规档, 且没回落到 localStorage(驻留=sessionStorage)',
    JSON.stringify(lg5));

  /* 管理审计(2026-10-30 推翻重做, 契约 audit/AU01-AU13 + auditServer/AS01-AS06):
     ① 取消 [查看最近 500 条] 之后必须**进分区自动有内容**(不然就是一片空白);
     ② 记录是服务端渲染的人读行, 时间是**本地**的 -- 种子记录 ts 是 UTC 10:20,
        页面上必须是 18:20(两页差 8 小时那个坑的回归);
     ③ 动作行与运行日志同款四颗 + 自动滚动; ④ 放大就地铺满可视区(四边 12 空位),
        不撑穿页面; ⑤ 再点还原; ⑥ 放大态刷新后保持. */
  await EV(`document.querySelector('#spNav [data-sec="admin"]').click()`);
  await sleep(1400);
  const au0 = JSON.parse(await EV(`(function(){
    var box = document.getElementById('spAuditBox');
    var pre = document.getElementById('spAuditText');
    var acts = box ? [].slice.call(box.querySelectorAll('.sp-foot button[data-a]')).map(function(b){ return b.dataset.a; }) : [];
    var accs = [].slice.call(document.getElementById('spAdminBody').querySelectorAll('.acc'));
    return JSON.stringify({ has: !!box, len: pre ? pre.textContent.length : 0,
      head: pre ? pre.textContent.slice(0, 160) : '', acts: acts,
      all: pre ? pre.textContent : '',
      h: pre ? Math.round(pre.getBoundingClientRect().height) : 0,
      follow: !!document.querySelector('#spAuditBox [data-a="au-follow"]'),
      ord: accs.map(function(a){ return a.dataset.acc; }),
      tops: accs.map(function(a){ return Math.round(a.getBoundingClientRect().top); }) });
  })()`) || '{}');
  ok(au0.has && au0.len > 20 && au0.head.indexOf('读取中') < 0,
    '管理审计: 进分区自动读到记录(不再要手动按钮)', 'len=' + au0.len + ' head=' + (au0.head || '').slice(0, 60));
  const auTxt = au0.head || '';
  ok(/\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\]/.test(auTxt) && !/\d{4}-\d\d-\d\dT\d\d:/.test(auTxt)
    && /\] .+ · .+ · (OK|失败)/.test(auTxt),
    '管理审计: 记录是本地时间的人读行(UTC 10:20 显示成 18:20)', auTxt.split('\n')[0]);
  /* 时间转换的回归(2026-10-30 "两页差 8 小时"): 记录 ts 存 UTC, 页面上必须是**本地**时间.
     旧断言拿一条写死的种子(UTC 10:20 -> 18:20)当锚点, 但种子早就不落地了, 而真实操作
     (admin.config)渲染出来同样是"改远程访问设置" -- 日志一攒, 这条就把真实记录当种子,
     找不到 18:20:03 就报失败. 假失败, 与产品无关.
     改成不依赖残留状态: 直接读磁盘 JSONL, 自己把每条 ts 算成本地时间, 再去页面文本里找.
     服务端渲染(用本机时区)与这里算的必然一致; 要是哪天退回成吐 UTC, 一条也命中不了.
     读不到日志(BASE=8787 那种远端实例)就放过, 与旧断言"没有种子就放过"同一处理. */
  const auTz = (function () {
    let rows = [];
    try {
      /* T-20261216-30: 审计日志位置跟服务端一致 -- 设了 LANSHELF_LOG_DIR 就读那里 (隔离实例的日志),
         否则退回 工作目录/logs. 之前固定读 工作目录/logs, 对隔离实例会拿真实日志的时间去对页面上别的实例的记录. */
      const auditDir = process.env.LANSHELF_LOG_DIR ? path.resolve(process.env.LANSHELF_LOG_DIR) : path.join(process.cwd(), 'logs');
      rows = fs.readFileSync(path.join(auditDir, 'admin-audit.log'), 'utf8').split('\n');
    } catch { return null; }
    const p = (n) => (n < 10 ? '0' + n : String(n));
    const fmt = (d, utc) => (utc ? d.getUTCFullYear() : d.getFullYear()) + '-'
      + p((utc ? d.getUTCMonth() : d.getMonth()) + 1) + '-' + p(utc ? d.getUTCDate() : d.getDate()) + ' '
      + p(utc ? d.getUTCHours() : d.getHours()) + ':' + p(utc ? d.getUTCMinutes() : d.getMinutes())
      + ':' + p(utc ? d.getUTCSeconds() : d.getSeconds());
    const out = { local: [], utc: [], discriminating: false };
    for (const l of rows) {
      if (!l.trim()) continue;
      let r = null;
      try { r = JSON.parse(l); } catch { continue; }
      if (!r || !r.ts) continue;
      const d = new Date(r.ts);
      if (isNaN(d.getTime())) continue;
      const lo = fmt(d, false), ut = fmt(d, true);
      out.local.push(lo); out.utc.push(ut);
      if (lo !== ut) out.discriminating = true;
    }
    return out.local.length ? out : null;
  })();
  /* ⚠ 用命中条数比, 不能要求"UTC 串一条都不出现": 日志跨够久时 A 记录的本地时间
     可能与 B 记录的 UTC 时间撞成同一个串, 那样会把正确实现判成错. */
  const auAll = au0.all || '';
  const auHit = !auTz ? null : {
    lo: auTz.local.filter((s) => auAll.indexOf('[' + s + ']') >= 0).length,
    ut: auTz.utc.filter((s) => auAll.indexOf('[' + s + ']') >= 0).length,
  };
  if (process.env.AUDIT_TZ_DEBUG) {
    console.log('[auTz]', JSON.stringify({ null: !auTz, disc: auTz && auTz.discriminating,
      n: auTz ? auTz.local.length : 0, hit: auHit, allLen: (au0.all || '').length,
      head: (au0.all || '').slice(0, 60) }));
  }
  ok(!auTz || !auTz.discriminating || (auHit.lo > 0 && auHit.lo > auHit.ut),
    '管理审计: 记录时间是 ts 转本地(不是原样吐 UTC)',
    auHit ? JSON.stringify([auHit, auTz.discriminating]) : '(无日志, 放过)');
  /* 2026-10-31 补 [清空]: DELETE /api/admin/audit 本来就有接口, 界面一直没入口 --
     08:5x 点单补上 UI(本机恒显, 远程按 auditDel 权限).
     2026-11-12 二次收敛: 第一颗文案随"全屏"改名; 自动滚动从勾选框变成 role=switch 按钮,
     于是它也进 acts 了(acts 只数 button, 以前是 input 所以不在里面), 五颗 -> 六颗. */
  ok(au0.acts.join(',') === 'au-big,au-reload,au-copy,au-dl,au-clear,au-follow' && au0.follow,
    '管理审计: 动作行六颗([全屏 文本区][重新载入][复制全部][下载][清空][自动滚动])', au0.acts.join(','));
  /* 面板顺序(2026-11-01 用户点单): 单列档 = 通道 -> 会话 -> 权限 -> 审计.
     审计是"记录", 记的就是上面那堆开关的结果, 所以殿后. 1280 是单列档, DOM 顺序与视觉
     顺序必须一致(Tab 顺序也靠它); 两栏档的视觉位置另有一段在后面量. */
  ok(au0.ord.join(',') === 'chan,sess,perms,audit'
    && au0.tops[0] < au0.tops[1] && au0.tops[1] < au0.tops[2] && au0.tops[2] < au0.tops[3],
    '管理员页: 单列档面板顺序 = 通道 -> 会话 -> 权限 -> 审计', JSON.stringify([au0.ord, au0.tops]));

  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);
  await sleep(400);
  const au1 = JSON.parse(await EV(`(function(){
    var box = document.getElementById('spAuditBox');
    var pre = document.getElementById('spAuditText');
    var btn = box.querySelector('[data-a="au-big"]');
    var bar = box.querySelector('.lg-bar');
    var br = box.getBoundingClientRect(), pr = pre.getBoundingClientRect();
    return JSON.stringify({ big: document.getElementById('setPage').classList.contains('auditbig'),
      label: btn.textContent, pressed: btn.getAttribute('aria-pressed'),
      h: Math.round(pr.height), pb: Math.round(pr.bottom), ih: innerHeight,
      boxTop: Math.round(br.top), boxH: Math.round(br.height),
      barH: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
      gL: Math.round(br.left), gR: Math.round(innerWidth - br.right),
      gB: Math.round(innerHeight - br.bottom),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 });
  })()`) || '{}');
  ok(au1.big === true && au1.label === '退出全屏' && au1.pressed === 'true',
    '管理审计: 点[全屏 文本区]进全屏(类 + 文案翻[退出全屏])', JSON.stringify([au1.big, au1.label, au1.pressed]));
  /* 2026-11-12 统一后: fixed inset:0 覆盖整屏(不再有"四边 12"), 顶部 44px 工具条,
     文本区贴左右底, 且不出视口. */
  ok(au1.h > au0.h + 60 && au1.boxTop === 0 && Math.abs(au1.boxH - au1.ih) <= 1
    && au1.barH >= 36
    && Math.abs(au1.gL) <= 1 && Math.abs(au1.gR) <= 1 && Math.abs(au1.gB) <= 1
    && !au1.overflowX,
    '管理审计: 全屏整屏覆盖(0 空位 + 工具条 + 文本区变高, 不撑穿页面)',
    JSON.stringify([au0.h, au1.h, au1.boxTop, au1.boxH, au1.barH, au1.gL, au1.gR, au1.gB]));
  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);
  await sleep(300);
  const au2 = JSON.parse(await EV(`(function(){
    var box = document.getElementById('spAuditBox');
    var btn = box.querySelector('[data-a="au-big"]');
    var pre = document.getElementById('spAuditText');
    return JSON.stringify({ big: document.getElementById('setPage').classList.contains('auditbig'),
      label: btn.textContent, h: Math.round(pre.getBoundingClientRect().height) });
  })()`) || '{}');
  ok(au2.big === false && au2.label === '全屏 文本区' && Math.abs(au2.h - au0.h) <= 6,
    '管理审计: 再点退出(类撤, 文案复原, 高度回常规档)', JSON.stringify([au0.h, au2]));
  /* 驻留: 点开放大 -> 真刷新 -> 重进设置页 + 管理员分区, 类与文案都要还在(=fb-sp-auditbig) */
  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);
  await sleep(250);
  await cmd('Page.reload', {});
  await sleep(2000);
  await freezeSync();
  await EV(`openSetPage(document.body)`);
  await sleep(500);
  await EV(`document.querySelector('#spNav [data-sec="admin"]').click()`);
  await sleep(1400);
  const au3 = JSON.parse(await EV(`(function(){
    var btn = document.querySelector('#spAuditBox [data-a="au-big"]');
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('auditbig'),
      label: btn ? btn.textContent : '',
      stored: (function(){ try { return sessionStorage.getItem('fb-sp-auditbig'); } catch(_) { return null; } })() });
  })()`) || '{}');
  ok(au3.big === true && au3.label === '退出全屏' && au3.stored === '1',
    '管理审计: 全屏态刷新后保持(存 fb-sp-auditbig)', JSON.stringify(au3));
  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);   // 还原
  await sleep(200);
  await EV(`(function(){ try { sessionStorage.removeItem('fb-sp-auditbig'); } catch(_) {} })()`);

  /* ---- 折叠面板状态驻留(2026-11-12 用户点单) ----
     与这一页其它"进分区就重置为全展开"的面板不同(thumb / play / search 仍是置 null),
     这四个(chan / sess / perms / audit)的开合要**跨会话记住**.
     ⚠ 介质是 localStorage 而不是 sessionStorage: 它是布局偏好(与 fb-theme / fb-view /
       fb-grid-size 同族), 关标签页也该记得; 而全屏驻留(fb-sp-logbig)是临时视图, 用
       sessionStorage. 两组介质不一致是**刻意的**, 别为了"统一"把这条改回去.
     ⚠ 标题行那颗是一颗切换(全部展开 <-> 全部收起), 不是两颗. 条件显示方案里
       "全部收起"永远出不来; 两颗并排则必有一颗恒为无效.
     ⚠ 判定口径只用 DOM 与 localStorage: 不读 SP.acc -- 它切分区会被置 null, 拿它当
       证据会在"切走切回"那一步假红. */
  const accSnap = async () => JSON.parse(await EV(`(function(){
    var q=function(k){var p=document.querySelector('#spAdminBody .acc[data-acc="'+k+'"]');
      return p?p.classList.contains('open'):null;};
    var sessHd=document.querySelector('#spAdminBody .acc[data-acc="sess"] .hd');
    var btn=document.querySelector('#spAdmin .sp-acc-all button');
    return JSON.stringify({chan:q('chan'),sess:q('sess'),perms:q('perms'),audit:q('audit'),
      btn:btn?btn.textContent:'(无)', cls:btn?btn.className:'',
      aria:sessHd?sessHd.getAttribute('aria-expanded'):'',
      store:(function(){ try { return localStorage.getItem('fb-sp-acc'); } catch(_) { return 'ERR'; } })(),
      /* 标题行摘要(.acc-meta)2026-11-12 晚整条撤掉: 五区一律只留 标题 + 三角.
         这里留一条"必须为 0"的钉子, 免得哪次改面板又顺手把读数挂回标题行. */
      nMeta:document.querySelectorAll('.acc-meta').length });
  })()`));
  const toAdminSec = async () => {
    await EV(`document.querySelector('#spNav [data-sec="admin"]').click()`);
    await sleep(1600);
  };
  await EV(`(function(){ try { localStorage.removeItem('fb-sp-acc'); } catch(_) {} })()`);
  await cmd('Page.reload', {});
  await sleep(2200);
  await freezeSync();
  await EV(`openSetPage(document.body)`);
  await sleep(600);
  await toAdminSec();
  const fa0 = await accSnap();
  ok(fa0.chan === true && fa0.sess === true && fa0.perms === true && fa0.audit === true
    && fa0.store === null && fa0.btn === '全部收起',
    '折叠驻留: 干净态四个面板全展开, 没有 fb-sp-acc, 按钮显示[全部收起]',
    JSON.stringify([fa0.chan, fa0.sess, fa0.perms, fa0.audit, fa0.store, fa0.btn]));
  ok(fa0.nMeta === 0,
    '折叠驻留: 标题行统一无摘要(.acc-meta 已撤), 全站面板头只有 标题 + 三角',
    JSON.stringify([fa0.nMeta]));
  /* 这颗是纯切换, 不弹确认窗 -- 按项目规矩不许带 lv2/lv3(见 .sp-btn 风险档那段) */
  ok(fa0.cls.indexOf('sp-btn') >= 0 && !/\blv[23]\b/.test(fa0.cls),
    '折叠驻留: [全部展开/收起]是中性 sp-btn, 不带风险档类', fa0.cls);
  await EV(`document.querySelector('#spAdminBody .acc[data-acc="sess"] .hd').click()`);
  await sleep(200);
  await EV(`document.querySelector('#spAdminBody .acc[data-acc="audit"] .hd').click()`);
  await sleep(300);
  const fa1 = await accSnap();
  const fa1s = fa1.store ? JSON.parse(fa1.store) : {};
  ok(fa1.sess === false && fa1.audit === false && fa1.chan === true && fa1.aria === 'false'
    && fa1s.sess === false && fa1s.audit === false && fa1.btn === '全部展开',
    '折叠驻留: 收起两块即写进 fb-sp-acc, aria 同步翻, 按钮变[全部展开]',
    JSON.stringify([fa1.sess, fa1.audit, fa1.aria, fa1.store, fa1.btn]));
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1200);
  await toAdminSec();
  const fa2 = await accSnap();
  ok(fa2.sess === false && fa2.audit === false && fa2.chan === true && fa2.perms === true,
    '折叠驻留: 切到别的分区再回来, 收起状态还在(别的分区仍每进必展开)',
    JSON.stringify([fa2.chan, fa2.sess, fa2.perms, fa2.audit]));
  await EV(`document.querySelector('#spAdmin .sp-acc-all button').click()`);
  await sleep(350);
  const fa3 = await accSnap();
  ok(fa3.chan === true && fa3.sess === true && fa3.perms === true && fa3.audit === true
    && fa3.store === null && fa3.btn === '全部收起',
    '折叠驻留: 点[全部展开]四块全开, 存储键被删(没有偏好不留垃圾)',
    JSON.stringify([fa3.chan, fa3.sess, fa3.perms, fa3.audit, fa3.store]));
  await EV(`document.querySelector('#spAdmin .sp-acc-all button').click()`);
  await sleep(350);
  const fa4 = await accSnap();
  const fa4s = fa4.store ? JSON.parse(fa4.store) : {};
  ok(fa4.chan === false && fa4.sess === false && fa4.perms === false && fa4.audit === false
    && fa4s.chan === false && fa4s.sess === false && fa4s.perms === false && fa4s.audit === false
    && fa4.btn === '全部展开',
    '折叠驻留: 点[全部收起]四块全关, 四个键都记成 false',
    JSON.stringify([fa4.chan, fa4.sess, fa4.perms, fa4.audit, fa4.store]));
  /* 2026-11-12 二次扩围: 上一版只做了管理员页那四块, 用户当场指出"高级设置页里的折叠面板
     都要". 这里抽两个别的分区(封面图 / 搜索与索引)验"进了就有挂载点 + 收起能记住";
     五个全遍历留给独立探针做过(21 条), 放进这一支会让它再长 10 秒. */
  for (const [sec, hostId, key] of [['thumb', 'spThumbBody', 'covers'],
    ['search', 'spSearchBody', 'sreng']]) {
    await EV(`(function(){ try { localStorage.removeItem('fb-sp-acc'); } catch(_) {} })()`);
    await EV(`document.querySelector('#spNav [data-sec="${sec}"]').click()`);
    await sleep(sec === 'thumb' ? 2400 : 2400);
    const accOther = JSON.parse(await EV(`(function(){
      var host=document.querySelector('#sp${sec === 'thumb' ? 'Thumb' : 'Search'} .sp-acc-all');
      var btn=host?host.querySelector('button'):null;
      var p=document.querySelector('#${hostId} .acc[data-acc="${key}"]');
      var has=!!p;
      return JSON.stringify({ btn:btn?btn.textContent:'(无)', has:has,
        over:document.documentElement.scrollWidth-document.documentElement.clientWidth });
    })()`) || '{}');
    ok(/^全部(展开|收起)$/.test(accOther.btn) && accOther.has && accOther.over === 0,
      '折叠驻留: ' + sec + ' 分区也有挂载点并画出按钮(不横向溢出)',
      JSON.stringify(accOther));
    if (accOther.has) {
      await EV(`document.querySelector('#${hostId} .acc[data-acc="${key}"] .hd').click()`);
      await sleep(300);
      const st = JSON.parse(await EV(`(function(){
        var p=document.querySelector('#${hostId} .acc[data-acc="${key}"]');
        var raw=null; try { raw=localStorage.getItem('fb-sp-acc'); } catch(_) {}
        return JSON.stringify({ open:p.classList.contains('open'), store:raw });
      })()`) || '{}');
      ok(st.open === false && st.store && JSON.parse(st.store)[key] === false,
        '折叠驻留: ' + sec + ' 收起 ' + key + ' 后落盘', JSON.stringify(st));
    }
  }
  await EV(`document.querySelector('#spNav [data-sec="admin"]').click()`);
  await sleep(1600);
  /* 键盘可达性(2026-11-12 实测抓到的真缺陷): 按 Enter 激活这颗按钮之后, 焦点必须
     还落在**同一颗**按钮上. 上一版每次同步都 host.innerHTML=..., 旧节点被销毁,
     实测 activeElement 变成 BODY -- 键盘用户点一次就要重新 Tab 一遍. */
  const faFocus = JSON.parse(await EV(`(function(){
    var b=document.querySelector('#spAdmin .sp-acc-all button');
    if (!b) return JSON.stringify({ ok:false, why:'no-btn' });
    b.focus();
    var had=b===document.activeElement;
    b.click();
    var now=document.querySelector('#spAdmin .sp-acc-all button');
    return JSON.stringify({ ok: had && document.activeElement===now, had:had,
      sameNode: b===now, tag: document.activeElement?document.activeElement.tagName:'' });
  })()`) || '{}');
  ok(faFocus.ok === true && faFocus.sameNode === true,
    '折叠驻留: 点[全部收起]后焦点仍在这颗按钮上(不重建节点)', JSON.stringify(faFocus));
  /* 收尾: 复原成全展开并清键, 不给后面的用例留脏状态 */
  await EV(`(function(){
    var b=document.querySelector('#spAdmin .sp-acc-all button');
    if (b && b.textContent === '全部展开') b.click();
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}
  })()`);
  await sleep(300);

  /* 两栏档(>=1440)位置不变(2026-11-01): 权限仍是右栏整条, 审计仍留在左列第三 --
     那次点单只改单列读法, 两栏一个像素都不许动. 量完立刻切回 1280, 后面的桌面断言按 1280 算. */
  await setView(1500, 950, 1, false, null);
  await sleep(500);
  const auw = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spAdminBody');
    var br = body.getBoundingClientRect();
    var g = function(k){ return body.querySelector('.acc[data-acc="'+k+'"]').getBoundingClientRect(); };
    var chan = g('chan'), sess = g('sess'), audit = g('audit'), perms = g('perms');
    return JSON.stringify({
      cols: String(getComputedStyle(body).gridTemplateColumns).split(' ').length,
      permRight: Math.round(perms.left - br.left) > Math.round((br.width - 10) / 2),
      auditLeft: Math.round(audit.left) === Math.round(chan.left),
      colTop: chan.top < sess.top && sess.top < audit.top,
      permTop: Math.round(perms.top) === Math.round(chan.top) });
  })()`) || '{}');
  ok(auw.cols === 2 && auw.permRight && auw.auditLeft && auw.colTop && auw.permTop,
    '管理员页: 1440+ 两栏不变(通道/会话/审计在左列, 权限在右栏整条)', JSON.stringify(auw));
  await setView(1280, 900, 1, false, null);
  await sleep(400);

  /* 共享文件夹的目录树是内嵌的(2026-10-22 晚: 原先那两个浮层
     #spPick 选目录 / #spGov 管理文件夹都并进来了), 所以这里验的是
     "点得进去 / 列得出来 / 面包屑回得去". */
  await EV(`document.querySelector('#spNav [data-sec="folders"]').click()`);
  await sleep(600);
  // 这一段全靠"至少有一个共享根"(行/骨架/添加按钮), 中间的其它分区已经把补种冲掉了
  await EV(SEED_SRC);
  await EV('__lsSeedRoot()');
  await sleep(300);
  /* 标题行工具位(2026-11-10 定案, 2026-11-11 再收): 计数与视图控件整格从面包屑行
     上提到 #spFolders .sp-sechd-meta. 清单层按真实语义只挂 [查看] 一颗, 一颗开关都没有;
     面包屑行里不该再有任何 .sp-btn / .sp-crtools.
     哪天有人把控件放回工具行, 第二条通栏线就会跟着回来, 这条就是那把锁. */
  ok(await EV(`(function(){
    var wrap=document.getElementById('spFoldersTools');
    var items=wrap&&wrap.querySelector('.sp-tools-items');
    var row=document.querySelector('#spFoldersBody .sp-crumbrow');
    return !!wrap && !!items && items.querySelectorAll('button').length===1
      && !!items.querySelector('[data-viewbtn="folders"]')
      && !items.querySelector('.sp-hidb')
      && !!row && !row.querySelector('.sp-crtools,.sp-btn');})()`),
    '桌面: 清单层只在标题行挂 [查看], 面包屑行不再有第二格控件');
  /* 进出目录层不许有位移(2026-11-01 用户报"进子文件夹整页上跳"): 清单层右上角有
     [+ 添加文件夹], 目录层那颗被收掉, 标题行从 32 塌到 21 -- 面包屑与卡片整块上移 11px.
     修法是 .sp-sechd 桌面档 min-height:32. 这里量三个锚点: 标题行高 / 面包屑 top / 网格 top. */
  const folderGeo = `(function(){
    var sec = document.getElementById('spFolders');
    var hd = sec.querySelector('.sp-sechd');
    var cr = document.querySelector('#spFoldersBody .sp-crumbrow');
    var gr = document.querySelector('#spFoldersBody .sp-fgrid');
    return JSON.stringify({
      hdH: hd ? Math.round(hd.getBoundingClientRect().height) : null,
      crT: cr ? Math.round(cr.getBoundingClientRect().top * 10) / 10 : null,
      crH: cr ? Math.round(cr.getBoundingClientRect().height * 10) / 10 : null,
      crMin: cr ? getComputedStyle(cr).minHeight : null,
      crumbsH: cr && cr.querySelector('.sp-crumbs')
        ? Math.round(cr.querySelector('.sp-crumbs').getBoundingClientRect().height * 10) / 10 : null,
      grT: gr ? Math.round(gr.getBoundingClientRect().top * 10) / 10 : null });
  })()`;
  const geoList = JSON.parse(await EV(folderGeo));
  /* 骨架(2026-11-01 用户点单): 进目录层要发一次 /api/browse, 空窗原来是一行"读取中...",
     卡片整块消失再出现. 现在换成同尺寸灰块. 必须在**同一个表达式里**调 spBrowseOpen 并
     立刻读 DOM -- 跨一次 IPC 再读就晚了(本地 30ms 数据就回来了), 抓不到骨架那一帧. */
  const skel = JSON.parse(await EV(`(function(){
    spBrowseOpen(0);
    var body = document.getElementById('spFoldersBody');
    var g = body.querySelector('.sp-fgrid');
    var c = body.querySelector('.sp-fcell');
    var em = body.querySelector('.sp-empty');
    return JSON.stringify({
      n: body.querySelectorAll('.sp-sk').length,
      top: g ? Math.round(g.getBoundingClientRect().top * 10) / 10 : null,
      h: c ? Math.round(c.getBoundingClientRect().height * 10) / 10 : null,
      emptyTxt: em ? em.textContent : '',
      interactive: body.querySelectorAll('.sp-sk [data-a], .sp-sk [tabindex]').length });
  })()`) || '{}');
  ok(skel.n === 8 && skel.interactive === 0 && skel.emptyTxt.indexOf('读取中') < 0 && skel.h > 40,
    '共享文件夹: 进目录层的空窗铺 8 块骨架(不是"读取中..."), 且骨架不可交互',
    JSON.stringify(skel));
  /* 等骨架消失, 而不是死等 1000ms(2026-11-16): 目录列举的耗时取决于磁盘本身,
     备份盘这类大盘 1 秒内回不来时, 死等会把"慢"误判成"卡死" -- 这条量的是几何位移,
     不是速度. 轮询最多 6 秒, 超时仍按失败报(真卡死照旧红). */
  let skelEnd = {};
  for (let i = 0; i < 30; i++) {
    skelEnd = JSON.parse(await EV(`(function(){
      var body = document.getElementById('spFoldersBody');
      var g = body.querySelector('.sp-fgrid');
      var c = body.querySelector('.sp-fcell');
      return JSON.stringify({ sk: body.querySelectorAll('.sp-sk').length,
        top: g ? Math.round(g.getBoundingClientRect().top * 10) / 10 : null,
        h: c ? Math.round(c.getBoundingClientRect().height * 10) / 10 : null });
    })()`) || '{}');
    if (skelEnd.sk === 0) break;
    await sleep(200);
  }
  ok(skelEnd.sk === 0
    && (skel.top == null || skelEnd.top === skel.top)
    && (skel.h == null || skelEnd.h == null || Math.abs(skelEnd.h - skel.h) < 1.5),
    '共享文件夹: 骨架换成真卡时网格 top 与卡片高度不跳(零位移)',
    JSON.stringify([skel, skelEnd]));
  const geoDir = JSON.parse(await EV(folderGeo));
  ok(geoList.crT === geoDir.crT && geoList.hdH === geoDir.hdH
    && (geoList.grT == null || geoDir.grT == null || geoList.grT === geoDir.grT),
    '共享文件夹: 进出目录层 标题行/面包屑/网格 top 不变(整页不再上跳 11px)',
    JSON.stringify([geoList, geoDir]));
  /* 目录层同一把锁的另一半: 两颗开关 + [查看] 都该在标题行, 面包屑行只剩导航.
     2026-11-11 起窄档靠 CSS 把两颗开关藏掉(改由 [查看] 面板提供), 桌面档必须仍然可见 --
     这条量的就是桌面这一侧: display 不能是 none.
     [隐藏系统文件夹] 的判据改成 spPerm('roots'), 本机有权限, 所以三件都该在. */
  const dirTools = JSON.parse(await EV(`(function(){
    var wrap=document.getElementById('spFoldersTools');
    var items=wrap&&wrap.querySelector('.sp-tools-items');
    var row=document.querySelector('#spFoldersBody .sp-crumbrow');
    var rc=row&&row.querySelector('.sp-cnt');
    var hid=items&&items.querySelector('[data-a="showhid"]');
    var sys=items&&items.querySelector('[data-a="hidesys"]');
    var d=function(e){return e?getComputedStyle(e).display:'no-el';};
    return JSON.stringify({
      showhid: !!hid && d(hid)!=='none',
      hidesys: !!sys && d(sys)!=='none',
      view: !!(items&&items.querySelector('[data-viewbtn="folders"]')),
      titleCnt: !!(items&&items.querySelector('.sp-cnt')),
      rowCnt: !!rc,
      cntSameLine: !!(rc&&row)&&Math.abs(rc.getBoundingClientRect().top
        - row.getBoundingClientRect().top)<10,
      rowBtns: row?row.querySelectorAll('.sp-crtools,.sp-btn').length:-1 });})()`) || '{}');
  ok(dirTools.showhid && dirTools.hidesys && dirTools.view
    && !dirTools.titleCnt && dirTools.rowCnt && dirTools.cntSameLine
    && dirTools.rowBtns === 0,
    '桌面: 目录层两颗开关 + [查看] 都在标题行, 计数在面包屑行右端且同一行',
    JSON.stringify(dirTools));
  /* 判据(2026-11-16 定案 C, 推翻 2026-11-11 定案 B): 本机恒能操作 [隐藏系统文件夹],
     远程看 browseopts 权限 -- 与服务端 admPerm(req,'browseopts') 同键.
     定案 B 写的是 spPerm('roots'), 与服务端错位: 有 roots 无 browseopts 时按钮画得出来,
     点下去必然 403. 这里同时钉住三件事:
       ① 本机恒 true(免密时 perms 可能还没到手, 不能把本机这颗吞掉);
       ② 远程 = spPerm('browseopts');
       ③ 判据不再跟着 roots 走(防止有人"顺手"改回去). */
  const canHide = JSON.parse(await EV(`(function(){
    var me=SP.cfg&&SP.cfg.me; if(!me) return JSON.stringify({skip:true});
    var keep=me.viaLocal;
    var out={perm:spPerm('browseopts'), roots:spPerm('roots')};
    me.viaLocal=true;  out.local=spCanHideSys();
    me.viaLocal=false; out.remote=spCanHideSys();
    me.viaLocal=keep;
    return JSON.stringify(out);})()`) || '{}');
  ok(canHide.local === true && canHide.remote === canHide.perm,
    '判断: 本机恒可操作 [隐藏系统文件夹], 远程等于 browseopts 权限(与服务端同键)',
    JSON.stringify(canHide));
  await EV(`document.querySelector('#spCrumbs button[data-home]').click()`);   // 回清单层, 不影响后面的浮层段
  await sleep(600);
  /* 多选勾选圈(2026-11-01 用户截图指认): 列表视图里选中之后圈还是白底空心, ⋮ 也还杵在旁边 --
     两处都只写了网格那一半的样式(.sp-fcell.sel .sp-pick / .sp-fcell .sp-fmore), 列表行
     (.sp-frow.sel / 无 .sp-fmore 类的 .sp-btn) 一条都不匹配. 这里两个宿主一起量. */
  const pickState = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spFoldersBody');
    var out = {};
    spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
    var row = body.querySelector('.sp-frow');
    if (row) {
      SP.multi = true; spSelToggle(spSelPathOf(row)); spSelPaint();
      var pk = row.querySelector('.sp-pick');
      var more = row.querySelector('[data-a="more"]');
      out.listBg = pk ? getComputedStyle(pk).backgroundColor : 'no-pick';
      out.listMore = more ? getComputedStyle(more).display : 'no-more';
      out.listSel = row.className;
      spSelReset();
    }
    spFolderViewSet('grid'); SP.view = 'grid'; spRenderFolders();
    var cell = body.querySelector('.sp-fcell');
    if (cell) {
      SP.multi = true; spSelToggle(spSelPathOf(cell)); spSelPaint();
      var pk2 = cell.querySelector('.sp-pick');
      out.gridBg = pk2 ? getComputedStyle(pk2).backgroundColor : 'no-pick';
      out.gridSel = cell.className;
      spSelReset();
    }
    return JSON.stringify(out);
  })()`) || '{}');
  ok(pickState.listBg !== 'rgb(255, 255, 255)' && pickState.gridBg !== 'rgb(255, 255, 255)'
    && pickState.listMore === 'none'
    && /(^| )sel( |$)/.test(pickState.listSel || '') && /(^| )sel( |$)/.test(pickState.gridSel || ''),
    '多选: 网格与列表的勾选圈都上色, 列表行的 ⋮ 在多选态收起', JSON.stringify(pickState));
  /* ---- 列表行的"谁能看": 两边都不画(2026-11-01 用户把 chip 与 who2 整块撤掉) ----
     沿革: 先有 who2(名称下面第三行), 换成操作列里的 chip, 最后连 chip 一起撤 --
     手机列表行只留"名称 / 路径 / ⋮", 目录层也不再有"仅本机(这台电脑之外看不到)"那行.
     桌面仍有 108px 的 .who 列, 那是唯一的可见性读数.
     ⚠ 这里锁的是"没有". 这两样都是"加过一次又撤掉"的东西, 只锁"有"挡不住它们被顺手加回来,
       而且加回来时不会有任何报错 -- 只会多一行字或一颗标签. */
  const rowDesk = JSON.parse(await EV(`(function(){
    spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
    var r = document.querySelector('#spFoldersBody .sp-frow');
    var ops = r.querySelector('.ops');
    /* 只数**看得见**的按钮: 手机上 "N 条规则" 是 .only-desk(display:none), 它在 DOM 里躺着,
       textContent 与 querySelectorAll 都还能摸到 -- 数全部会把"收起了"误判成"还在". */
    var btns = [].slice.call(ops.querySelectorAll('button')).filter(function(b){
      return getComputedStyle(b).display !== 'none'; }).map(function(b){ return b.dataset.a; });
    return JSON.stringify({ chip: !!r.querySelector('.sp-wchip'), who2: !!r.querySelector('.who2'),
      who: !!r.querySelector('.who'), btns: btns, opsW: Math.round(ops.getBoundingClientRect().width),
      rowH: Math.round(r.getBoundingClientRect().height) });
  })()`) || '{}');
  ok(!rowDesk.chip && !rowDesk.who2 && rowDesk.who
    && rowDesk.btns[rowDesk.btns.length - 1] === 'more' && rowDesk.btns.length <= 2,
    '桌面: 列表行不画 chip / who2(可见性只在 .who 列), 操作区仍是 [N 条规则] + ⋮',
    JSON.stringify(rowDesk));

  /* 类名撞车(2026-11-01 用户截图: "可见用户列的[仅本机]尺寸太大"): 这一列在"仅本机"时挂 .warn,
     而全局另有一条 .warn -- 首页那条可关闭的警告横幅(背景 + 1px 边框 + padding 8px 14px +
     display:flex). 不挡的话这一列变成一颗 36px 高的橙色药丸, 把整行从 54 顶到 66.
     量法: 先摘掉 warn 量一次, 再挂上量一次 -- 两次盒尺寸必须完全相同, 只该变颜色.
     ⚠ 不能"在原状态上直接加类"就完事: 要是这一格本来就是仅本机, 前后两次都带着 warn,
       量出来永远相等, 污染再严重也测不出来. */
  const warnClash = JSON.parse(await EV(`(function(){
    spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
    var r = document.querySelector('#spFoldersBody .sp-frow');
    var w = r.querySelector('.who');
    var box = function(e){ var b = e.getBoundingClientRect();
      return [Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; };
    var had = w.classList.contains('warn');
    w.classList.remove('warn');
    var plain = box(w), plainRow = Math.round(r.getBoundingClientRect().height);
    w.classList.add('warn');
    var warned = box(w), warnedRow = Math.round(r.getBoundingClientRect().height);
    var color = getComputedStyle(w).color;
    if (!had) w.classList.remove('warn');
    return JSON.stringify({ plain: plain, warned: warned,
      plainRow: plainRow, warnedRow: warnedRow, color: color });
  })()`) || '{}');
  ok(warnClash.plain && warnClash.warned
    && warnClash.plain[0] === warnClash.warned[0] && warnClash.plain[1] === warnClash.warned[1]
    && warnClash.plainRow === warnClash.warnedRow,
    '列表行的 .who 挂 warn 只变色不变形(没继承全局 .warn 横幅的 padding / 边框)',
    JSON.stringify(warnClash));

  await setView(361, 780, 3.5, true, UA_PHONE);
  await sleep(500);
  const rowMob = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spFoldersBody');
    spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
    var r = body.querySelector('.sp-frow');
    var ops = r.querySelector('.ops');
    var btns = [].slice.call(ops.querySelectorAll('button')).filter(function(b){
      return getComputedStyle(b).display !== 'none'; }).map(function(b){ return b.dataset.a; });
    return JSON.stringify({ chip: !!r.querySelector('.sp-wchip'), who2: !!r.querySelector('.who2'),
      btns: btns, opsW: Math.round(ops.getBoundingClientRect().width),
      rowH: Math.round(r.getBoundingClientRect().height) });
  })()`) || '{}');
  ok(!rowMob.chip && !rowMob.who2 && rowMob.btns.length >= 1
    && rowMob.btns[rowMob.btns.length - 1] === 'more' && rowMob.btns.length <= 2
    && rowMob.opsW <= 120 && rowMob.rowH > 0 && rowMob.rowH <= 62,
    '手机: 列表行不画 chip / who2, 操作列 = [手机签(有配置才有)] + ⋮, 行高 <=62',
    JSON.stringify(rowMob));

  /* 目录层: who2 也撤了, 而且"这台电脑之外看不到"这句在整个分区里不该再出现 --
     它在手机上曾经是"仅本机"那行的第二句, 用户点名要去掉. */
  await EV('spBrowseOpen(0)');
  await sleep(1300);
  /* 窄档 [🔳 查看 v] 面板(2026-11-11 定案): 两颗开关不再占标题行, 收进菜单.
     这里真点一次, 验: 标题行只剩一颗 [查看] / 菜单里 2 项视图 + 2 个分组标题 + 2 颗开关 /
     开关的 aria-checked 与状态一致 / 再点一次能关 / 面包屑行无第二条线且零横向溢出.
     只断"有这个 class"不够 -- 上次缓存页那批没接上的按钮就是这么漏过去的. */
  const menuMob = JSON.parse(await EV(`(function(){
    var wrap=document.getElementById('spFoldersTools');
    var items=wrap&&wrap.querySelector('.sp-tools-items');
    var vb=items&&items.querySelector('[data-viewbtn="folders"]');
    var main=document.querySelector('.sp-main');
    var d=function(e){return e?getComputedStyle(e).display:'no-el';};
    var hidBtn=items&&items.querySelector('.sp-hidb');
    /* 数"看得见的"按钮: 目录层那两颗开关只是被 CSS 藏了, DOM 还在 (n=3 会误报) */
    var vis=[].slice.call(items?items.querySelectorAll('button'):[]).filter(function(b){
      return b.getClientRects().length>0; }).length;
    var out={n:vis,
      hidDsp:hidBtn?d(hidBtn):'no-el', vbDsp:d(vb),
      overflow:Math.max(0,Math.round(main.scrollWidth-main.clientWidth))};
    if(vb) vb.click();
    var m=document.getElementById('spViewMenu');
    out.open=!!m && !m.hidden;
    out.grp=!!m?m.querySelectorAll('.vgrp').length:0;
    out.modes=!!m?m.querySelectorAll('[data-mode]').length:0;
    out.sw=!!m?m.querySelectorAll('[data-a="showhid"],[data-a="hidesys"]').length:0;
    var hb=m&&m.querySelector('[data-a="showhid"]');
    out.hidChecked=hb?hb.getAttribute('aria-checked'):'no-btn';
    out.menuW=!!m?Math.round(m.getBoundingClientRect().width):0;
    out.menuH=!!m?Math.round(m.getBoundingClientRect().height):0;
    if(vb) vb.click();
    out.closed=!!m&&m.hidden;
    var crumb=document.querySelector('#spFoldersBody .sp-crumbrow');
    out.crumbBorder=crumb?getComputedStyle(crumb).borderBottomWidth:'no-row';
    return JSON.stringify(out);})()`) || '{}');
  ok(menuMob.n === 1 && menuMob.hidDsp === 'none' && menuMob.vbDsp !== 'none'
    && menuMob.open && menuMob.grp === 2 && menuMob.modes === 2 && menuMob.sw === 2
    && (menuMob.hidChecked === 'true' || menuMob.hidChecked === 'false')
    && menuMob.closed && menuMob.overflow <= 1 && menuMob.crumbBorder === '0px',
    '手机: 标题行只剩 [查看], 面板里 4 项 + 两个分组标题, 面包屑行无第二条线',
    JSON.stringify(menuMob));
  const dirRows = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spFoldersBody');
    var rows = [].slice.call(body.querySelectorAll('.sp-frow'));
    var out = { n: rows.length, who2: 0, chip: 0, warnRows: 0, rowH: [] };
    rows.forEach(function(r){
      if (r.querySelector('.who2')) out.who2++;
      if (r.querySelector('.sp-wchip')) out.chip++;
      if (/仅本机/.test((r.querySelector('.who') || {}).textContent || '')) out.warnRows++;
    });
    out.rowH = rows.slice(0, 4).map(function(r){ return Math.round(r.getBoundingClientRect().height); });
    out.phrase = /这台电脑之外看不到/.test(body.innerHTML);
    return JSON.stringify(out);
  })()`) || '{}');
  ok(dirRows.n > 0 && dirRows.who2 === 0 && dirRows.chip === 0 && dirRows.phrase === false,
    '目录层: 不画 who2 / chip, 也不再出现"这台电脑之外看不到"',
    JSON.stringify(dirRows));

  /* 下面这几条量的是**桌面档**: 手机段把操作列压到 34px, 那颗 "N 条规则" 是 .only-desk
     收起的 -- 在 361 量会摸到一颗 display:none 的按钮, 断言就成了"DOM 里躺着"这种假通过. */
  await setView(1280, 900, 1, false, null);
  await sleep(500);

  /* 目录层的 "N 条规则" + 身份小签 + 弹窗第一段(2026-11-01 用户点单, 方案 B). 锁五件事:
     ① 有独立名单的格子**自己就算一条** -- 方案 B 的核心, 也是它与配置清单那颗唯一的差别;
        上午的 A 方案在这里是 0 条, 于是"自己有名单但下面什么都没有"的格子在界面上完全看不出来.
     ② 再挂 1 条子目录规则 + 1 条隐藏项 -> badge 数字正好 +1. 2026-11-22 隐藏面板计数收口:
        网格 badge 改用 spOvScope().nRule (纯规则数, 不含隐藏项), 隐藏项只在面板"已隐藏"段承载,
        不进 badge; 这一条同时挡住"自己那条被数两遍"(前缀过滤把 rel 自己排除, 数两遍会 +2).
     ③ 点它开的是角标弹窗, 这一格自己的名单并进"已配置"段最上面(2026-11-01 晚起
        不再单独开段), 且能从这里改(hereperm)或撤销(hereclear) -- 它得是可操作的, 不能只是读数.
     ④ "独立权限"小签已经撤掉(2026-11-01 晚): 有独立名单的格子必然带计数, 两样重复;
        但"已共享"(这一格本身是个共享根)必须留着 -- 计数表达不了它.
     ⑤ 网格角标与身份签同时出现时上下叠开, 不互相遮住.
     ⚠ 数据是客户端注入的(SP.cfg), 一个字节都不写服务端 -- 与本次检查其它状态注入同规矩,
       跑完删掉, 后面的添加浮层/浮层段落不受影响.
     ⚠ 注入的 key 必须拼自**当前这一层真实存在的名字**(不是写死"0.测试"): 这支检查要能
       对着任何一台实例跑.
     ⚠ 挑"有独立名单的那一行"来量, 不是死拿第一行: 换个实例第一行可能没有独立名单,
       那样后面两条断言的期望值全要变. 没有这种行就退回第一行, 并按 own=false 算期望. */
  const subRule = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spFoldersBody');
    var rows = [].slice.call(body.querySelectorAll('.sp-frow'));
    if (!rows.length) return JSON.stringify({ ok: 'no-row' });
    /* 兜底注入(2026-11-01 深夜): 断言的前提是"这一层里有带独立名单的格子", 而实例数据
       是活的(用户清掉 0.测试 之后这一层一条 own 都没有). 没有就给第一行现挂一条 --
       key = 根名/rel, 与 spOvKeyFor 同一格式, 跑完删掉, 服务端一个字节不落. */
    var injOwn = null;
    if (!rows.some(function(x){ return spOvScope(x.dataset.path).ownKey; })) {
      injOwn = SP.browse.rootName + '/' + spRelIn(SP.browse.rootPath, rows[0].dataset.path);
      SP.cfg.overrides[injOwn] = { users: ['(注入)'] };
    }
    return new Promise(function(res){
      spBrowseLoad(SP.browse.path).then(function(){
        setTimeout(function(){
          var rows2 = [].slice.call(body.querySelectorAll('.sp-frow'));
          var r0 = rows2.filter(function(x){ return spOvScope(x.dataset.path).ownKey; })[0] || rows2[0];
          var nmEl = r0.querySelector('.nmtx');
          var rel = spRelIn(SP.browse.rootPath, r0.dataset.path);
          var cnt0 = r0.querySelector('.ops [data-a="ovmenu"]');
          var before = { name: nmEl ? nmEl.textContent : '',
            own: !!spOvScope(r0.dataset.path).ownKey,
            cnt: cnt0 ? cnt0.textContent.trim() : null };
          /* 给这一格挂两条"下面"的例外: 一条子目录规则 + 一条隐藏项 */
          var root = (SP.cfg.folders || [])[SP.browse.rootIdx] || {};
          var key = SP.browse.rootName + '/' + rel + '/临时子A';
          SP.cfg.overrides[key] = { users: ['(注入)'] };
          if (!Array.isArray(root.hidden)) root.hidden = [];
          root.hidden.push(rel + '/临时子B');
          spBrowseLoad(SP.browse.path).then(function(){
            setTimeout(function(){
              var r1 = [].slice.call(body.querySelectorAll('.sp-frow'))
                .filter(function(x){ return x.dataset.path === r0.dataset.path; })[0];
              var cnt = r1 && r1.querySelector('.ops [data-a="ovmenu"]');
              var out = { ok: true, before: before,
                after: { cnt: cnt ? cnt.textContent.trim() : null,
                  cntPath: cnt ? (cnt.dataset.path === r1.dataset.path) : null,
                  own: !!spOvScope(r1.dataset.path).ownKey,
                  rowH: Math.round(r1.getBoundingClientRect().height) } };
              if (cnt) {
                cnt.click();
                var m = document.querySelector('.sp-menu[data-ov]');
                out.panel = m ? {
                  heads: [].slice.call(m.querySelectorAll('.sp-mhead')).map(function(e){ return e.textContent; }),
                  rows: [].slice.call(m.querySelectorAll('.sp-ovrow')).length,
                  acts: [].slice.call(m.querySelectorAll('button[data-a]')).map(function(b){ return b.dataset.a; })
                } : null;
                spOvMenuClose();
              }
              /* 复原: 注入的两条删掉, 后面的段落看到的是原始数据 */
              delete SP.cfg.overrides[key];
              if (injOwn) delete SP.cfg.overrides[injOwn];
              root.hidden = root.hidden.filter(function(x){ return x !== rel + '/临时子B'; });
              res(JSON.stringify(out));
            }, 700);
          });
        }, 700);
      });
    });
  })()`) || '{}');
  const ruleNum = (t) => (t ? Number(String(t).split(' ')[0]) : 0);
  ok(subRule.ok === true && subRule.before.own === true && ruleNum(subRule.before.cnt) >= 1,
    '目录层: 有独立名单的格子自己算一条(方案 B) -> 本身就带 "N 条规则"',
    JSON.stringify(subRule.before));
  ok(ruleNum(subRule.after && subRule.after.cnt) === ruleNum(subRule.before.cnt) + 1
    && subRule.after.cntPath === true,
    '目录层: 再挂 1 条子目录规则 + 1 条隐藏项 -> badge 数字 +1(隐藏项不进 badge, 自己那条不重复计数)',
    JSON.stringify(subRule.after));
  ok(subRule.panel && subRule.panel.heads[0] === '已配置 · 2'
    && subRule.panel.heads[1] === '已隐藏 · 1'
    && subRule.panel.rows === 3
    && subRule.panel.acts.indexOf('hereperm') >= 0 && subRule.panel.acts.indexOf('hereclear') >= 0
    && subRule.panel.acts.indexOf('ovmenuundo') >= 0
    && subRule.panel.acts.indexOf('ovmenushow') >= 0,
    '目录层: 这一格的名单并进"已配置"段(计数含它自己 = 2), 无"这一格 · 独立名单"段, 行数 = 角标数',
    JSON.stringify(subRule.panel));

  /* 2026-11-20 三条新断言 (T10/T11/T12), 全部客户端注入, 服务端一个字节不写, 跑完复原.
     T10: 角标 [data-a=ovmenu] 双击不得穿透换层; T11: 自己被根 hidden 的红圈格点开面板有
     "已隐藏 - 1" 行且无空标语; T12: 桌面操作列三档文案 (只有规则/只有隐藏/隐藏+规则).
     2026-11-21 修正: x.hidden 来自服务端 browse node, 改 root.hidden 不影响它; 故 T12 改为
     直接调 spBrowseRows([构造 node]) 读 HTML, T11 改为直接调 spOvMenu 的 path 分支. */
  const tri = JSON.parse(await EV(`(async function(){
    var body = document.getElementById('spFoldersBody');
    var root = (SP.cfg.folders || [])[SP.browse.rootIdx] || {};
    var out = { t10: null, t11: null, t12: null, pRel: null };
    var relOf = function(p){ return spRelIn(SP.browse.rootPath, p); };
    var wait = function(){ return new Promise(function(r){ setTimeout(r, 650); }); };
    var rows0 = [].slice.call(body.querySelectorAll('.sp-frow'));
    if (!rows0.length) return JSON.stringify({ err: 'no-row' });
    var pPath = rows0[0].dataset.path, pRel = relOf(pPath);
    out.pRel = pRel;
    out.pPath = pPath;
    var ownKey = SP.browse.rootName + '/' + pRel;
    /* 清 ownKey: 注入用的是拼出来的原样大小写, 但 overrides 里真实存的 key 首段是小写根名
       (见 spOvKeyFor 注释). delete 原样 key 删不掉小写变体, spOvKeyFor 仍按小写找到它,
       nRule 残留 1 -- 这是 B 夹/T12/T11 一组失败的根因. 按小写全等删所有变体. */
    var delOwn = function(){
      Object.keys(SP.cfg.overrides || {}).forEach(function(k){
        if (String(k).toLowerCase() === String(ownKey).toLowerCase()) delete SP.cfg.overrides[k];
      });
    };
    var pre = (String(SP.browse.rootName) + '/' + pRel + '/').toLowerCase();
    var savedOwn = SP.cfg.overrides[ownKey];
    var savedHid = Array.isArray(root.hidden) ? root.hidden.slice() : null;
    var clearKeys = function(){
      Object.keys(SP.cfg.overrides || {}).forEach(function(k){
        if (String(k).toLowerCase().indexOf(pre) === 0) delete SP.cfg.overrides[k];
      });
    };

    /* ---- T12: 直接调 spBrowseRows 传构造 node ----
       deskExc = hidden ? (nRule ? '隐藏·规则' : '已隐藏') : (nRule ? 'N 条规则' : '');
       x.hidden 由 node 直接给, nRule = spOvScope(pPath).n 由 overrides 控 (挂 ownKey -> 1). */
    var deskOf = function(hidden, withRule){
      delOwn(); clearKeys(); root.hidden = [];
      if (withRule) SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
      var html = spBrowseRows([{ path: pPath, name: 'probe', hidden: hidden, sys: false }]);
      var mark = 'class="tag only-desk" data-a="ovmenu"';
      var i0 = html.indexOf(mark);
      if (i0 < 0) return null;
      var gt = html.indexOf('>', i0), lt = html.indexOf('</button>', gt);
      return (gt < 0 || lt < 0) ? null : html.slice(gt + 1, lt).trim();
    };
    out.t12 = {
      ruleOnly: deskOf(false, true),
      hiddenOnly: deskOf(true, false),
      ruleAndHidden: deskOf(true, true)
    };

    /* ---- T11: 直接调 spOvMenu 的 path 分支, 造三段全空 + 自己被根 hidden ----
       三段全空 = overrides 无 ownKey 也无子 key, root.hidden 无 rel+'/' 前缀项;
       root.hidden 留一条精确 === rel -> 走补行分支出 '已隐藏 · 1' + ovmenushow undo. */
    delOwn(); clearKeys(); root.hidden = [pRel];
    spOvMenuClose();
    spOvMenu(document.body, SP.browse.rootIdx, pPath);
    var menu = document.querySelector('.sp-menu[data-ov]');
    out.t11 = menu ? {
      heads: [].slice.call(menu.querySelectorAll('.sp-mhead')).map(function(e){ return e.textContent; }),
      undos: [].slice.call(menu.querySelectorAll('.undo[data-a="ovmenushow"]')).length,
      empty: !!menu.querySelector('.sp-mempty')
    } : { err: 'no-menu' };
    spOvMenuClose();

    /* ---- 2026-11-22 隐藏面板计数收口: C 夹(规则+自己被隐藏) / B 夹(纯隐藏) / 三形态自洽 ----
       C 夹是用户观察的缺陷现场: 旧 spOvScope 的 hid 只按前缀收, 精确等于自己的那条漏掉,
       面板只剩"已配置 · 1". 修后 hid 收精确相等, 应两段都在且两段之和 === n.
       B 夹是判据改动的连带回归: n 含隐藏项从 0 变 1, 双态签与网格 badge 必须用 nRule
       才不会凭空多出"1 条规则". */
    var headsOf = function(m){
      return m ? [].slice.call(m.querySelectorAll('.sp-mhead')).map(function(e){ return e.textContent; }) : null;
    };
    var relOfUndo = function(m){
      var b = m && m.querySelector('.undo[data-a="ovmenushow"]');
      return b ? b.getAttribute('data-rel') : null;
    };

    /* C 夹: ownKey 存在(可见用户), root.hidden 精确自己, keys 空 */
    delOwn(); clearKeys();
    SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
    root.hidden = [pRel];
    var scC = spOvScope(pPath);
    spOvMenuClose();
    spOvMenu(document.body, SP.browse.rootIdx, pPath);
    var menuC = document.querySelector('.sp-menu[data-ov]');
    out.caseC = {
      n: scC.n, nRule: scC.nRule,
      heads: headsOf(menuC),
      show: menuC ? menuC.querySelectorAll('.undo[data-a="ovmenushow"]').length : -1,
      clear: menuC ? menuC.querySelectorAll('.undo[data-a="hereclear"]').length : -1,
      rel: relOfUndo(menuC),
      empty: menuC ? !!menuC.querySelector('.sp-mempty') : null
    };
    spOvMenuClose();

    /* B 夹: 纯隐藏无规则, x.hidden 直接给 node */
    delOwn(); clearKeys();
    root.hidden = [pRel];
    var scB = spOvScope(pPath);
    var nodeB = { path: pPath, name: 'probe', hidden: true, sys: false };
    var rowsB = spBrowseRows([nodeB]);
    var cardsB = spBrowseCards([nodeB]);
    var i0 = rowsB.indexOf('class="tag only-desk" data-a="ovmenu"');
    var gt = i0 < 0 ? -1 : rowsB.indexOf('>', i0), lt = gt < 0 ? -1 : rowsB.indexOf('</button>', gt);
    out.caseB = {
      n: scB.n, nRule: scB.nRule,
      desk: (i0 < 0 || gt < 0 || lt < 0) ? null : rowsB.slice(gt + 1, lt).trim(),
      mob: spMobExc(['(注入)'], false, true, scB.nRule, pPath),
      cards: cardsB
    };
    spOvMenuClose();

    /* 三形态口径自洽: 面板两段之和 === spOvScope(path).n */
    var sumHeads = function(hs){
      return (hs || []).reduce(function(a, h){
        var mm = String(h).match(/([0-9]+)$/);
        return a + (mm ? +mm[1] : 0);
      }, 0);
    };
    var shape = function(label, withRule, withHidden){
      delOwn(); clearKeys();
      if (withRule) SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
      root.hidden = withHidden ? [pRel] : [];
      var sc = spOvScope(pPath);
      spOvMenuClose();
      spOvMenu(document.body, SP.browse.rootIdx, pPath);
      var hs = headsOf(document.querySelector('.sp-menu[data-ov]'));
      spOvMenuClose();
      return { label: label, n: sc.n, sum: sumHeads(hs), heads: hs };
    };
    out.consist = [
      shape('只有规则', true, false),
      shape('只有隐藏', false, true),
      shape('规则+隐藏', true, true)
    ];

    /* ---- 批B: P1 隐藏态 [⁝] 菜单 / P2 配置清单双段角标 / P4 网格快捷签 ---- */
    var actsOf = function(m){
      return m ? [].slice.call(m.querySelectorAll('[data-a]')).map(function(x){ return x.getAttribute('data-a'); }) : null;
    };
    var badgeOf = function(html){
      var m = String(html).match(/<button[^>]*class="badge"[^>]*>([\\s\\S]*?)<\\/button>/);
      return m ? m[1].trim() : null;
    };
    var grabsOv = function(html){
      return (String(html).match(/<button[^>]*data-a="ovmenu"[^>]*>([\\s\\S]*?)<\\/button>/g) || [])
        .map(function(x){ return x.replace(/<[^>]*>/g, '').trim(); });
    };
    var savedSelB = SP.sel ? SP.sel.slice() : SP.sel;
    var savedDirsB = SP.browse.last && SP.browse.last.dirs;
    var savedHidB = Array.isArray(root.hidden) ? root.hidden.slice() : null;

    /* P1: 隐藏态菜单包含且仅包含一颗 hereperm, 路径可解析, 顺序在取消隐藏之前, 分隔线自洽. */
    SP.browse.last = SP.browse.last || {};
    SP.browse.last.dirs = [{ path: pPath, name: 'probe', hidden: true, sys: false }];
    delOwn(); clearKeys(); root.hidden = [pRel];
    var cfgBefore = JSON.stringify({ o: SP.cfg.overrides, h: root.hidden });
    spFolderMenuClose(); spFolderMenu(document.body, { kind: 'plain', path: pPath });
    var fm = document.querySelector('.sp-menu[data-sp]');
    var actsHid = actsOf(fm);
    var hp = fm && fm.querySelector('[data-a="hereperm"]');
    out.menuHid = {
      acts: actsHid,
      nHere: actsHid ? actsHid.filter(function(a){ return a === 'hereperm'; }).length : -1,
      path: hp ? hp.getAttribute('data-path') : null,
      relOk: hp ? !!spRelIn(SP.browse.rootPath, hp.getAttribute('data-path')) : false,
      orderOk: actsHid ? actsHid.indexOf('hereperm') >= 0
        && actsHid.indexOf('hereperm') < actsHid.indexOf('unhideone') : false,
      seps: fm ? fm.querySelectorAll('.sp-msep').length : -1,
      firstSep: fm ? fm.firstElementChild.classList.contains('sp-msep') : null,
      lastSep: fm ? fm.lastElementChild.classList.contains('sp-msep') : null,
      cfgUnchanged: cfgBefore === JSON.stringify({ o: SP.cfg.overrides, h: root.hidden })
    };
    spFolderMenuClose();

    /* P1b (2026-11-23): 隐藏格自己有独立名单时, 更多菜单追加 hereclear. */
    SP.cfg.overrides[ownKey] = { users: ['CyLin'] };
    SP.browse.last.dirs = [{ path: pPath, name: 'probe', hidden: true, sys: false }];
    root.hidden = [pRel];
    spFolderMenuClose(); spFolderMenu(document.body, { kind: 'plain', path: pPath });
    var fmOwn = document.querySelector('.sp-menu[data-sp]');
    var actsHidOwn = actsOf(fmOwn);
    var hc = fmOwn && fmOwn.querySelector('[data-a="hereclear"]');
    out.menuHidOwn = {
      acts: actsHidOwn,
      hasClear: (actsHidOwn || []).indexOf('hereclear') >= 0,
      relOk: hc ? !!spRelIn(SP.browse.rootPath, hc.getAttribute('data-path')) : false,
      path: hc ? hc.getAttribute('data-path') : null,
      rootReset: (actsHidOwn || []).indexOf('rootreset') >= 0,
      orderOk: actsHidOwn ? actsHidOwn.indexOf('hereperm') >= 0
        && actsHidOwn.indexOf('hereperm') < actsHidOwn.indexOf('unhideone')
        && actsHidOwn.indexOf('hereclear') > actsHidOwn.indexOf('unhideone') : false,
      seps: fmOwn ? fmOwn.querySelectorAll('.sp-msep').length : -1,
      firstSep: fmOwn ? fmOwn.firstElementChild.classList.contains('sp-msep') : null,
      lastSep: fmOwn ? fmOwn.lastElementChild.classList.contains('sp-msep') : null
    };
    spFolderMenuClose();
    delOwn(); clearKeys(); root.hidden = [pRel];

    /* M1 (2026-11-23): ownRow 中点间距由 us-gap 承载, 覆盖命名与空名单两态. */
    SP.cfg.overrides[ownKey] = { users: ['CyLin'] };
    spOvMenuClose(); spOvMenu(document.body, SP.browse.rootIdx, pPath);
    var gm = document.querySelector('.sp-menu[data-ov]');
    var g1 = gm && gm.querySelector('[data-a="hereperm"] .us-gap');
    out.gapNamed = { has: !!g1, margin: g1 ? getComputedStyle(g1).marginLeft : '' };
    spOvMenuClose();
    SP.cfg.overrides[ownKey] = { users: [] };
    spOvMenu(document.body, SP.browse.rootIdx, pPath);
    gm = document.querySelector('.sp-menu[data-ov]');
    g1 = gm && gm.querySelector('[data-a="hereperm"] .us-gap');
    out.gapEmpty = { has: !!g1, margin: g1 ? getComputedStyle(g1).marginLeft : '' };
    spOvMenuClose();
    delOwn(); clearKeys();

    /* P1 边界: 系统目录 / 配置清单根 / 多选批量态都不出 hereperm. */
    SP.browse.last.dirs = [{ path: pPath, name: 'probe', hidden: false, sys: true }];
    spFolderMenu(document.body, { kind: 'plain', path: pPath });
    var actsSys = actsOf(document.querySelector('.sp-menu[data-sp]'));
    spFolderMenuClose();
    spFolderMenu(document.body, { kind: 'root', idx: SP.browse.rootIdx });
    var actsRoot = actsOf(document.querySelector('.sp-menu[data-sp]'));
    spFolderMenuClose();
    SP.browse.last.dirs = [{ path: pPath, name: 'probe', hidden: true, sys: false }];
    SP.sel = [pPath, pPath + '/x'];
    spFolderMenu(document.body, { kind: 'plain', path: pPath });
    var actsBatch = actsOf(document.querySelector('.sp-menu[data-sp]'));
    spFolderMenuClose();
    out.menuBounds = {
      sysHasHere: (actsSys || []).indexOf('hereperm') >= 0,
      rootHasHere: (actsRoot || []).indexOf('hereperm') >= 0,
      rootHasPerm: (actsRoot || []).indexOf('perm') >= 0,
      batchHasHere: (actsBatch || []).indexOf('hereperm') >= 0
    };
    SP.sel = savedSelB;

    /* P2: 同一 (cnt=2, hidN=2) 下, 网格角标 / 列表桌面签 / 手机签与助手同源.
       面板两段分别等于 cnt 与 hidN, 之和等于双段之和. */
    var dProbe = { fs: [{ name: 'probe', path: pPath, users: ['(注入)'], hidden: ['h1', 'h2'] }],
      byRoot: [[{ k: 1 }, { k: 2 }]] };
    var gHtml = spFolderCards(dProbe), rHtml = spFolderRows(dProbe);
    var gGrabs = grabsOv(gHtml), rGrabs = grabsOv(rHtml);
    out.cfgBadge = {
      full: spOvBadgeText(2, 2, 'full'),
      compact: spOvBadgeText(2, 2, 'compact'),
      grid: gGrabs[0] || null,
      row: rGrabs[0] || null,
      mob: rGrabs[1] || null,
      gridAttr: gHtml.indexOf('data-a="ovmenu" data-i="0"') >= 0,
      rowAttr: rHtml.indexOf('data-a="ovmenu" data-i="0"') >= 0
    };
    delOwn(); clearKeys();
    SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
    SP.cfg.overrides[ownKey + '/sub'] = { users: ['(注入)'] };
    root.hidden = ['h1', 'h2'];
    var dReal = spFolderData(), ri = SP.browse.rootIdx;
    var cntReal = dReal.byRoot[ri].length;
    var hidReal = Array.isArray(dReal.fs[ri].hidden) ? dReal.fs[ri].hidden.length : 0;
    spOvMenuClose(); spOvMenu(document.body, ri);
    var gmCfg = document.querySelector('.sp-menu[data-ov]');
    var headsCfg = headsOf(gmCfg);
    /* M1b: 配置清单层 ovedit 行的名单也由 us-gap 承载 4px (根文件夹面板那两行). */
    var gCfg = gmCfg && gmCfg.querySelector('button[data-a="ovedit"] .us-gap');
    out.cfgPanel = { cnt: cntReal, hid: hidReal, heads: headsCfg, sum: sumHeads(headsCfg),
      oveditGap: { has: !!gCfg, margin: gCfg ? getComputedStyle(gCfg).marginLeft : '' } };
    spOvMenuClose();

    /* P4: 网格快捷签三档与 spExcShort 逐字一致; 隐藏态静态角标与可点签同现. */
    delOwn(); clearKeys(); root.hidden = [];
    out.gridShort = {
      hiddenOnly: badgeOf(spBrowseCards([{ path: pPath, name: 'probe', hidden: true, sys: false }]))
    };
    SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
    out.gridShort.ruleOnly = badgeOf(spBrowseCards([{ path: pPath, name: 'probe', hidden: false, sys: false }]));
    out.gridShort.both = badgeOf(spBrowseCards([{ path: pPath, name: 'probe', hidden: true, sys: false }]));
    out.gridShort.helper = {
      hiddenOnly: spExcShort(true, 0), ruleOnly: spExcShort(false, 1), both: spExcShort(true, 1), none: spExcShort(false, 0)
    };

    /* 复原本段新增注入, 后续 T10 用原夹具. */
    delOwn(); clearKeys();
    root.hidden = savedHidB || [];
    SP.browse.last.dirs = savedDirsB;
    SP.sel = savedSelB;

    /* ---- T10: 给 pPath 挂一条规则让角标出现, 对角标派 dblclick, 断言层级不变 ---- */
    SP.cfg.overrides[ownKey] = { users: ['(注入)'] };
    root.hidden = [];
    await spBrowseLoad(SP.browse.path); await wait();
    var badge = [].slice.call(body.querySelectorAll('[data-a="ovmenu"]')).filter(function(b){
      return b.dataset.path === pPath && b.classList.contains('tag');
    })[0];
    if (badge) {
      var before = SP.browse.path;
      badge.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await wait();
      out.t10 = { before: before, after: SP.browse.path, same: before === SP.browse.path };
    } else out.t10 = { err: 'no-badge' };

    /* ---- 复原 ---- */
    if (savedOwn) SP.cfg.overrides[ownKey] = savedOwn; else delete SP.cfg.overrides[ownKey];
    root.hidden = savedHid || [];
    await spBrowseLoad(SP.browse.path); await wait();
    return JSON.stringify(out);
  })()`) || '{}');

  ok(tri.t10 && tri.t10.same === true,
    'T10: 双击 [N 条规则] 角标不穿透换层(真 button 闸)',
    JSON.stringify(tri.t10));
  ok(tri.t11 && tri.t11.heads && tri.t11.heads[0] === '已隐藏 · 1'
    && tri.t11.undos >= 1 && tri.t11.empty === false,
    'T11: 三段全空时由 spOvScope 出"已隐藏 · 1"行, 不再是空标语',
    JSON.stringify(tri.t11));
  ok(tri.t12 && tri.t12.ruleOnly === '1 条规则'
    && tri.t12.hiddenOnly === '已隐藏' && tri.t12.ruleAndHidden === '隐藏·规则',
    'T12: 桌面操作列三档 (只有规则=[1 条规则] / 只有隐藏=[已隐藏] / 隐藏+规则=[隐藏·规则])',
    JSON.stringify(tri.t12));

  /* 2026-11-22 隐藏面板计数收口断言 */
  ok(tri.caseC && tri.caseC.n === 2 && tri.caseC.nRule === 1
    && tri.caseC.heads && tri.caseC.heads.length === 2
    && tri.caseC.heads[0] === '已配置 · 1' && tri.caseC.heads[1] === '已隐藏 · 1'
    && tri.caseC.show === 1 && tri.caseC.clear === 1
    && tri.caseC.rel === tri.pRel && tri.caseC.empty === false,
    'C 夹: 规则+自己被隐藏时面板两段都在, n=2/nRule=1, 两段之和=n, data-rel 保留原大小写',
    JSON.stringify(tri.caseC));
  ok(tri.caseB && tri.caseB.n === 1 && tri.caseB.nRule === 0
    && tri.caseB.desk === '已隐藏'
    && tri.caseB.mob && tri.caseB.mob.indexOf('已隐藏') >= 0 && tri.caseB.mob.indexOf('隐藏·规则') < 0
    && tri.caseB.cards && tri.caseB.cards.indexOf('条规则') < 0 && tri.caseB.cards.indexOf('已隐藏') >= 0,
    'B 夹: 纯隐藏 n=1/nRule=0, 列表双态签与网格 badge 都不凭空出"1 条规则" (连带回归)',
    JSON.stringify({ n: tri.caseB && tri.caseB.n, nRule: tri.caseB && tri.caseB.nRule,
      desk: tri.caseB && tri.caseB.desk, mob: tri.caseB && tri.caseB.mob,
      cardsHasRule: tri.caseB && tri.caseB.cards && tri.caseB.cards.indexOf('条规则') >= 0 }));
  ok(tri.consist && tri.consist.length === 3
    && tri.consist.every(function(x){ return x.n === x.sum; }),
    '面板口径自洽: 只有规则/只有隐藏/规则+隐藏三形态, 两段之和都等于 spOvScope().n',
    JSON.stringify(tri.consist));

  /* 批B P1: 隐藏态菜单入口闭合, 分组自洽, 顺序自洽, 边界不扩散, 开菜单不写配置. */
  ok(!!tri.menuHid && tri.menuHid.nHere === 1 && !!tri.menuHid.path
    && tri.menuHid.relOk && tri.menuHid.orderOk
    && (tri.menuHid.acts || []).indexOf('unhideone') >= 0
    && (tri.menuHid.acts || []).indexOf('hide') < 0
    && (tri.menuHid.acts || []).indexOf('rootreset') < 0,
    '批B 菜单闭合: 隐藏态恰好一颗可见用户, data-path 可解析, 在取消隐藏之前, 不冒出隐藏/恢复默认',
    JSON.stringify(tri.menuHid));
  ok(!!tri.menuHid && tri.menuHid.seps === 1 && tri.menuHid.firstSep === false
    && tri.menuHid.lastSep === false && tri.menuHid.cfgUnchanged === true,
    '批B 菜单分组: 两组之间恰好一条分隔线且不悬空, 开菜单不改配置',
    JSON.stringify({ seps: tri.menuHid && tri.menuHid.seps,
      firstSep: tri.menuHid && tri.menuHid.firstSep,
      lastSep: tri.menuHid && tri.menuHid.lastSep,
      cfgUnchanged: tri.menuHid && tri.menuHid.cfgUnchanged }));
  ok(!!tri.menuHidOwn && tri.menuHidOwn.hasClear && tri.menuHidOwn.relOk
    && tri.menuHidOwn.path === tri.pPath && !tri.menuHidOwn.rootReset
    && tri.menuHidOwn.orderOk && tri.menuHidOwn.seps === 2
    && tri.menuHidOwn.firstSep === false && tri.menuHidOwn.lastSep === false,
    '批B P1b: 隐藏格有独立名单时追加 hereclear, data-path 可解析, 仍无 rootreset, 三组自洽',
    JSON.stringify(tri.menuHidOwn));
  ok(!!tri.gapNamed && tri.gapNamed.has && tri.gapNamed.margin === '4px'
    && !!tri.gapEmpty && tri.gapEmpty.has && tri.gapEmpty.margin === '4px',
    'M1 中点间距: ownRow 的 us-gap 固定 4px, 命名名单与空名单两态都成立',
    JSON.stringify({ named: tri.gapNamed, empty: tri.gapEmpty }));
  ok(!!tri.menuBounds && !tri.menuBounds.sysHasHere && !tri.menuBounds.rootHasHere
    && tri.menuBounds.rootHasPerm && !tri.menuBounds.batchHasHere,
    '批B 边界不扩散: 系统目录/配置根/批量态都不出可见用户, 配置根仍走 perm',
    JSON.stringify(tri.menuBounds));

  /* 批B P2: 双段同源, 三态退化, 面板与角标对齐. */
  ok(!!tri.cfgBadge && tri.cfgBadge.full && tri.cfgBadge.full.r === '2 条规则'
    && tri.cfgBadge.full.h === '2 条隐藏' && tri.cfgBadge.full.sep === ' · '
    && tri.cfgBadge.compact === '隐藏·规则'
    && tri.cfgBadge.grid === '2 条规则 · 2 条隐藏'
    && tri.cfgBadge.row === '2 条规则 · 2 条隐藏'
    && tri.cfgBadge.mob === '隐藏·规则'
    && tri.cfgBadge.gridAttr && tri.cfgBadge.rowAttr,
    '批B 双段同源: 网格/列表完整签逐字一致, 手机签紧凑同源, 定位属性不变',
    JSON.stringify(tri.cfgBadge));
  ok(!!tri.cfgPanel && tri.cfgPanel.cnt >= 2 && tri.cfgPanel.hid === 2
    && (tri.cfgPanel.heads || []).length === 2
    && tri.cfgPanel.heads[0] === '已配置 · ' + tri.cfgPanel.cnt
    && tri.cfgPanel.heads[1] === '已隐藏 · ' + tri.cfgPanel.hid
    && tri.cfgPanel.sum === tri.cfgPanel.cnt + tri.cfgPanel.hid,
    '批B 面板对齐: 已配置/已隐藏两段分别等于夹具 cnt 与 hidN, 之和等于角标双段之和',
    JSON.stringify(tri.cfgPanel));
  ok(!!tri.cfgPanel && !!tri.cfgPanel.oveditGap && tri.cfgPanel.oveditGap.has
    && tri.cfgPanel.oveditGap.margin === '4px',
    'M1b 中点间距: 配置清单层 ovedit 行 us-gap 固定 4px',
    JSON.stringify(tri.cfgPanel && tri.cfgPanel.oveditGap));

  /* 批B P4: 网格快捷签三档与同源助手逐字一致, 静态状态签与可点入口同现. */
  ok(!!tri.gridShort && tri.gridShort.hiddenOnly === tri.gridShort.helper.hiddenOnly
    && tri.gridShort.ruleOnly === tri.gridShort.helper.ruleOnly
    && tri.gridShort.both === tri.gridShort.helper.both
    && tri.gridShort.hiddenOnly === '已隐藏' && tri.gridShort.ruleOnly === '1 条规则'
    && tri.gridShort.both === '隐藏·规则' && tri.gridShort.helper.none === '',
    '批B 网格三档: 只有隐藏出可点已隐藏, 隐藏加规则出隐藏·规则, 只有规则逐字不变, 皆无不渲染',
    JSON.stringify(tri.gridShort));
  ok(!!tri.caseB && tri.caseB.cards && tri.caseB.cards.indexOf('已隐藏') >= 0
    && tri.caseB.cards.indexOf('data-a="ovmenu"') >= 0
    && tri.caseB.cards.indexOf('条规则') < 0,
    '批B 两处分工: 隐藏格静态签与可点快捷签同现, 隐藏项不进规则数',
    JSON.stringify({ cardsHasTag: tri.caseB && tri.caseB.cards && tri.caseB.cards.indexOf('已隐藏') >= 0,
      cardsHasEntry: tri.caseB && tri.caseB.cards && tri.caseB.cards.indexOf('data-a="ovmenu"') >= 0 }));

  /* 批C: 系统目录身份与开关两档弱化. 客户端注入 sys 条目, 读两态 class/computed style. */
  const sysMark = JSON.parse(await EV(`(function(){
    var body=document.getElementById('spFoldersBody');
    var row=body.querySelector('.sp-frow[data-path]');
    var p=row?row.dataset.path:'probe';
    var node={path:p,name:'probe',hidden:false,sys:true};
    var normal={path:p,name:'probe',hidden:false,sys:false};
    var host=document.createElement('div'); host.id='sysProbe'; document.body.appendChild(host);
    var saved=SP.hideSystem;
    var shot=function(n){
      host.innerHTML=spBrowseCards([n])+spBrowseRows([n]);
      var card=host.querySelector('.sp-fcell'), lr=host.querySelector('.sp-frow');
      var cc=getComputedStyle(card.querySelector('.sp-fcard'));
      var rc=getComputedStyle(lr);
      var nm=lr.querySelector('.nm'), nc=nm?getComputedStyle(nm):null;
      var rt=lr.querySelector('.tag.sys'), rtc=rt?getComputedStyle(rt):null;
      return {cls:card.className,rowCls:lr.className,
        opacity:cc.opacity,rowOpacity:rc.opacity,border:cc.borderTopStyle,rowBorder:rc.borderTopStyle,
        rowBorders:[rc.borderTopStyle,rc.borderLeftStyle,rc.borderRightStyle,rc.borderBottomStyle],
        nmOutline:nc?nc.outlineStyle:'',nmOutlineW:nc?nc.outlineWidth:'',
        nmOffset:nc?nc.outlineOffset:'',nmRadius:nc?nc.borderRadius:'',
        tag:card.querySelector('.tag')?card.querySelector('.tag').textContent:'',
        rowTag:rt?rt.textContent:'',rowTagBorder:rtc?rtc.borderTopStyle:'',
        syshid:host.querySelectorAll('.syshid').length,
        sysonly:host.querySelectorAll('.sysonly').length};
    };
    SP.hideSystem=true; var on=shot(node);
    SP.hideSystem=false; var off=shot(node);
    var plain=shot(normal);
    SP.hideSystem=saved; host.remove();
    return JSON.stringify({on:on,off:off,plain:plain});
  })()`) || '{}');

  ok(!!sysMark.on && !!sysMark.off
    && sysMark.on.cls.indexOf('syshid') >= 0 && sysMark.off.cls.indexOf('sysonly') >= 0
    && sysMark.on.rowCls.indexOf('syshid') >= 0 && sysMark.off.rowCls.indexOf('sysonly') >= 0
    && sysMark.on.opacity === '0.5' && sysMark.off.opacity === '1'
    && sysMark.on.border === 'dashed' && sysMark.off.border === 'dashed'
    && sysMark.on.tag === '系统' && sysMark.off.tag === '系统'
    && sysMark.off.syshid === 0 && sysMark.off.sysonly > 0,
    '批C 弱化两档: 开态 syshid 虚线半透明, 关态 sysonly 只虚线不半透明, 两态都标系统且无残留',
    JSON.stringify(sysMark));
  ok(!!sysMark.plain && sysMark.plain.cls.indexOf('syshid') < 0
    && sysMark.plain.cls.indexOf('sysonly') < 0
    && sysMark.plain.tag !== '系统' && sysMark.plain.sysonly === 0,
    '批C 字段不扩散: 非系统条目两档弱化都不出现, 角标不写系统',
    JSON.stringify(sysMark.plain));
  /* E1 再收口(2026-11-23): 列表视图不出任何虚线 -- 整行 .sp-frow 四边与名称区 .nm outline
     都不得为 dashed; 系统身份只由 [系统] 标签 .tag.sys 的虚线边表达, 两档都要在.
     网格虚线仍在卡片(上一条断言 sysMark.on.border / off.border === dashed 已钉). */
  ok(Array.isArray(sysMark.on.rowBorders) && sysMark.on.rowBorders.indexOf('dashed') < 0
    && Array.isArray(sysMark.off.rowBorders) && sysMark.off.rowBorders.indexOf('dashed') < 0
    && sysMark.off.nmOutline === 'none'
    && sysMark.on.rowTag === '系统' && sysMark.off.rowTag === '系统'
    && sysMark.on.rowTagBorder === 'dashed' && sysMark.off.rowTagBorder === 'dashed',
    'E1 再收口: 列表无虚线(整行与名称区), 系统角标虚线两档保留',
    JSON.stringify({ on: sysMark.on.rowBorders, off: sysMark.off.rowBorders,
      nmOutline: sysMark.off.nmOutline,
      rowTag: sysMark.off.rowTag, rowTagBorder: sysMark.off.rowTagBorder }));

  /* E2 清高亮运行时(2026-11-23): 用 matches 直接验证 :not(.sp-hovclear) 选择器语义 --
     同一行未带类时命中 hover 规则, 挂类后不再命中. 不依赖注入 hover 伪类(测不到),
     也不枚举角标档位, 只查带类/不带类这一对自洽. 计算样式一并取回做旁证. */
  const hovProbe = JSON.parse(await EV(`(function(){
    var host=document.createElement('div'); host.id='hovProbe'; document.body.appendChild(host);
    host.innerHTML=spBrowseRows([{path:'hov-probe',name:'probe',hidden:false,sys:false}]);
    var plain=host.querySelector('.sp-frow');
    if(!plain) { host.remove(); return JSON.stringify({err:'no-row'}); }
    /* 注入 node 没有 nRule, spBrowseRows 不会生成 .ops .tag 快捷签. 手动补一颗只为验
       选择器语义, 不依赖角标生成条件; :hover 伪类在 matches 里恒 false, 故选择器只写到
       :not(.sp-hovclear) 这一层, 与产品规则的前半段同构. */
    function ensureTag(row){
      var ops=row.querySelector('.ops'), tag=row.querySelector('.ops .tag');
      if(ops && !tag){ tag=document.createElement('span'); tag.className='tag'; ops.appendChild(tag); }
      return tag;
    }
    var pt=ensureTag(plain);
    var tagged=plain.cloneNode(true); tagged.classList.add('sp-hovclear'); host.appendChild(tagged);
    var tt=ensureTag(tagged);
    var rowSel='.sp-frow[data-a]:not(.sp-hovclear)';
    var tagSel='.sp-frow:not(.sp-hovclear) .ops .tag';
    var out={rowPlainHit:plain.matches(rowSel),rowTaggedHit:tagged.matches(rowSel),
      tagPlainHit:!!pt&&pt.matches(tagSel),tagTaggedHit:!!tt&&tt.matches(tagSel),
      taggedCount:host.querySelectorAll('.sp-hovclear').length};
    host.remove();
    return JSON.stringify(out);
  })()`) || '{}');
  ok(hovProbe.rowPlainHit === true && hovProbe.rowTaggedHit === false
    && hovProbe.tagPlainHit === true && hovProbe.tagTaggedHit === false,
    'E2 清高亮运行时: 带 sp-hovclear 的行与角标不再命中 hover 规则, 不带类时命中',
    JSON.stringify(hovProbe));

  /* "独立权限"小签已撤(2026-11-01 晚): 它和 [N 条规则] 说的是同一件事, 而两枚黑签压在小号
     卡的 104px 封面上要占 45px. 锁"没有"而不是锁"有" -- 这种东西被顺手加回来时不会报错,
     只会让封面上多一块黑. "已共享"是另一回事(计数表达不了), 不在删除范围. */
  const ownGone = JSON.parse(await EV(`(function(){
    var body = document.getElementById('spFoldersBody');
    var rows = [].slice.call(body.querySelectorAll('.sp-frow'));
    /* 兜底注入(同 subRule): 断言要量的"有独立名单的那一行"在当前实例里可能不存在 --
       现挂一条再重画, 量完删掉. 没有这一手, 用户清掉测试数据后这条就永远假红. */
    var injOwn = null;
    if (rows.length && !rows.some(function(x){ return spOvScope(x.dataset.path).ownKey; })) {
      injOwn = SP.browse.rootName + '/' + spRelIn(SP.browse.rootPath, rows[0].dataset.path);
      SP.cfg.overrides[injOwn] = { users: ['(注入)'] };
    }
    return new Promise(function(res){
      spBrowseLoad(SP.browse.path).then(function(){
        setTimeout(function(){
          var rows2 = [].slice.call(body.querySelectorAll('.sp-frow'));
          var r0 = rows2.filter(function(x){ return spOvScope(x.dataset.path).ownKey; })[0];
          var out = { rows: rows2.length,
            hasPill: rows2.filter(function(x){ return !!x.querySelector('.sp-own'); }).length,
            phrase: /独立权限/.test(body.innerHTML),
            ownRow: !!r0, ownRowPill: r0 ? !!r0.querySelector('.sp-own') : null };
          if (injOwn) delete SP.cfg.overrides[injOwn];
          res(JSON.stringify(out));
        }, 700);
      });
    });
  })()`) || '{}');
  ok(ownGone.hasPill === 0 && ownGone.phrase === false && ownGone.ownRow === true,
    '目录层: "独立权限"小签已撤(有独立名单的那一行也没有), 分区里不再出现这四个字',
    JSON.stringify(ownGone));

  /* 网格那颗: 同一个数落在封面右下. 它和身份签(已共享)抢同一个角, 同时出现时必须上下叠开 --
     叠字只是难看, 压在一起就是"看不见是几"了(2026-11-01 晚改款后实测: 桌面档
     已共享 269-289 / 1 条规则 292-312, 3px 缝; 手机档角标被 pad 撑到 25, 那条单独抬到 39,
     实测 356-381 / 388-413, 7px 缝). 这里只锁桌面档的"不重叠", 手机档在下面 361 段另有两条. */
  const gridRule = JSON.parse(await EV(`(function(){
    var r0 = document.querySelector('#spFoldersBody .sp-frow');
    if (!r0) return JSON.stringify({ ok: 'no-row' });
    var path0 = r0.dataset.path;
    var rel = spRelIn(SP.browse.rootPath, path0);
    var key = SP.browse.rootName + '/' + rel + '/临时子A';
    SP.cfg.overrides[key] = { users: ['(注入)'] };
    return new Promise(function(res){
      spFolderViewSet('grid'); SP.view = 'grid';
      spBrowseLoad(SP.browse.path).then(function(){
        setTimeout(function(){
          var c = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'))
            .filter(function(x){ return x.dataset.path === path0; })[0];
          var bg = c && c.querySelector('.sp-fthumb .badge');
          var bd = c && c.querySelector('.sp-fthumb-bd');
          var out = { ok: !!c, badge: bg ? bg.textContent : null,
            bd: bd ? bd.textContent : null,
            bdBottom: bd ? Math.round(bd.getBoundingClientRect().bottom) : null,
            badgeTop: bg ? Math.round(bg.getBoundingClientRect().top) : null };
          delete SP.cfg.overrides[key];
          res(JSON.stringify(out));
        }, 700);
      });
    });
  })()`) || '{}');
  ok(gridRule.ok === true && ruleNum(gridRule.badge) >= 1
    && (gridRule.bd ? gridRule.badgeTop >= gridRule.bdBottom : true),
    '目录层网格: 角标出现, 且与身份签(已共享)同时在时上下叠开(不遮住对方)',
    JSON.stringify(gridRule));

  /* 三颗角标同形(2026-11-01 晚改款, 方案 B: 浅底 + 细边).
     锁的是"它们真的长得一样": 改款前 tag / badge / sp-fthumb-bd 各写一份形状, 改一次要改
     三处, 漏一处就是同一张卡上三种字号. 现在共用一条规则(见 CSS 里那段注释), 这条断言是
     它的守门员 -- 谁再把某一颗单独写回去, 这里立刻红.
     造法: 临时把某子目录也加成根(嵌套根), 那格才会渲染"已共享"(全项目只有这一种情况会画
     bd), 再给它挂一条下挂规则就有了 badge, 加上本来就有的 tag, 三颗同卡.
     ⚠ 量完立即复原: 嵌套根留在 SP.cfg 里, 后面段落看到的就是另一棵"多了一个根"的树.
     ⚠ 只比**形状**(字号/内距/圆角/边框宽/高度), 不比边框色与底色 -- 2026-11-01 晚的
       "三款区分"改款正是让 tag 的颜色/底色随状态变(虚线透明底 / 实底 / 主色底), 把颜色
       也钉死就等于把这次改款钉回去. 谁把某一颗的字号/内距/圆角单独改了, 这里才该红. */
  const triShape = JSON.parse(await EV(`(function(){
    var cells = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'));
    var t0 = cells.filter(function(c){ return !c.querySelector('.sp-fthumb-bd'); })[0];
    if (!t0) return JSON.stringify({ ok: 'no-cell' });
    var p0 = t0.dataset.path;
    var rel = spRelIn(SP.browse.rootPath, p0);
    var key = SP.browse.rootName + '/' + rel + '/临时子A';
    SP.cfg.overrides[key] = { users: ['(注入)'] };
    var nested = { name: '(注入)嵌套根', path: p0, users: null, hidden: [] };
    SP.cfg.folders.push(nested);
    return new Promise(function(res){
      spBrowseLoad(SP.browse.path).then(function(){
        setTimeout(function(){
          var c = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'))
            .filter(function(x){ return x.dataset.path === p0; })[0];
          var grab = function(sel){
            var e = c && c.querySelector(sel);
            if (!e) return null;
            var s = getComputedStyle(e), r = e.getBoundingClientRect();
            return { fs: s.fontSize, pad: s.padding, rad: s.borderRadius,
              bw: s.borderTopWidth, bc: s.borderTopColor, bg: s.backgroundColor,
              h: Math.round(r.height * 10) / 10 };
          };
          var out = { ok: !!c, tag: grab('.tag'), badge: grab('.sp-fthumb .badge'),
            bd: grab('.sp-fthumb-bd') };
          if (out.bd && out.badge) {
            var bd = c.querySelector('.sp-fthumb-bd'), bg = c.querySelector('.sp-fthumb .badge');
            out.gap = Math.round(bg.getBoundingClientRect().top - bd.getBoundingClientRect().bottom);
          }
          delete SP.cfg.overrides[key];
          var i = SP.cfg.folders.indexOf(nested);
          if (i >= 0) SP.cfg.folders.splice(i, 1);
          res(JSON.stringify(out));
        }, 800);
      });
    });
  })()`) || '{}');
  const sameShape = (a, b) => Boolean(a && b && a.fs === b.fs && a.pad === b.pad
    && a.rad === b.rad && a.bw === b.bw && a.h === b.h);
  ok(triShape.ok === true && sameShape(triShape.tag, triShape.badge)
    && sameShape(triShape.tag, triShape.bd) && triShape.gap >= 0,
    '角标: tag / [N 条规则] / 已共享 三颗共用一条形状(字号/内距/圆角/边框宽/高度全等), 叠放不重叠',
    JSON.stringify(triShape));

  /* 三款文案的区分(2026-11-01 晚用户点单: "[系统][所有人可见][张三 李四 等 3 人] 款式一样").
     锁三件事:
       ① spTagKind 的三态映射对 -- 它是唯一的判断入口, 两层渲染都调它;
       ② 系统 = 虚线 + 透明底; 所有人可见 = 实线 + 实底; 名单 = 实线 + 主色底 + 主色边;
       ③ 三款高度仍相同 -- 区分只许动颜色/线型, 不许动尺寸(动了网格就跳).
     ⚠ 系统那款在测试实例里通常一个都不存在(要勾"隐藏系统文件"且真有 $RECYCLE.BIN),
       所以用**临时挂类**量样式, 量完立刻摘掉并还原文字; 名单那款同理. 这量的是"类名对应的
       样式对不对", 至于"哪一格该挂哪个类"由 ① 的纯函数断言兜住 -- 两条合起来才是完整链路.
     ⚠ 系统那一档的字色现在是 --fg2 而不是 --fg3: 第一版压到 --fg3, 在深色斜纹封面上整颗
       角标糊成一片. 弱由"虚线 + 透明底"表达, 不再叠一层灰字. */
  ok(await EV(`(function(){ return spTagKind(null) + '|' + spTagKind([]) + '|' + spTagKind(['张三']) + '|' + spTagKind(undefined); })()`)
    === '| warn| named|',
    '角标色档: null/undefined -> 无一档(所有人可见), [] -> 橙(仅本机), 有名字 -> 主色(指定名单)',
    await EV(`(function(){ return spTagKind(null) + '|' + spTagKind([]) + '|' + spTagKind(['张三']) + '|' + spTagKind(undefined); })()`));

  const kinds = JSON.parse(await EV(`(function(){
    var cells = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'));
    var pick = function(c){ return c ? c.querySelector('.tag') : null; };
    var grab = function(t){
      if (!t) return null;
      var s = getComputedStyle(t);
      return { txt: t.textContent, cls: t.className, style: s.borderTopStyle,
        bc: s.borderTopColor, bg: s.backgroundColor,
        bgi: s.backgroundImage === 'none' ? 'none' : 'grad',
        fg: s.color, h: Math.round(t.getBoundingClientRect().height * 10) / 10 };
    };
    var plain = cells.filter(function(c){ var t = pick(c); return t && t.className === 'tag'; })[0];
    var out = { plain: grab(pick(plain)) };
    if (plain) {
      var t = pick(plain);
      var txt0 = t.textContent;
      t.classList.add('sys'); t.textContent = '系统';
      out.sys = grab(t);
      t.className = 'tag named'; t.textContent = '张三 李四 等 3 人';
      out.named = grab(t);
      t.className = 'tag'; t.textContent = txt0;
      out.restored = grab(t);
    } else { out.sys = null; out.named = null; }
    return JSON.stringify(out);
  })()`) || '{}');
  ok(kinds.plain && kinds.plain.style === 'solid' && kinds.plain.bgi === 'none'
    && kinds.sys && kinds.sys.style === 'dashed' && kinds.sys.bg === 'rgba(0, 0, 0, 0)'
    && kinds.named && kinds.named.style === 'solid' && kinds.named.bgi === 'grad',
    '角标三款区分: 所有人可见=实线实底 / 系统=虚线透明底 / 名单=实线主色底',
    JSON.stringify(kinds));
  ok(kinds.plain && kinds.sys && kinds.named
    && kinds.plain.h === kinds.sys.h && kinds.plain.h === kinds.named.h,
    '角标三款区分只动颜色与线型, 高度三款一致(动了尺寸网格就会跳)',
    JSON.stringify({ plain: kinds.plain && kinds.plain.h, sys: kinds.sys && kinds.sys.h,
      named: kinds.named && kinds.named.h }));

  /* 手机档: ① 列表那颗 34px 的操作列放不下 "N 条规则", 必须是 display:none(与配置清单同一
     条 .only-desk); ② 封面上角标被 pad 撑到 25 高, 身份签要抬到 39 才不压上去 --
     这两条都只在触屏档成立, 桌面(dsf=1)量不出来. */
  await setView(361, 780, 3.5, true, UA_PHONE);
  await sleep(500);
  const phoneSub = JSON.parse(await EV(`(function(){
    /* 拿第一格的路径(网格/列表都行): 注入的 key 必须拼在**这一格**下面, 拼错了就一条都挂不上,
       量到的自然是"没有角标" -- 第一版这里用了 SP.browse.path(根自己), 于是失败过两次. */
    /* 取第一格时跳过系统目录: [隐藏系统文件夹] 关着时 $RECYCLE.BIN 会排在首位,
       那格的手机签是 "系统" span, 不是可注入规则的普通格. 这里只挑夹具要用的目标格,
       不改界面, 也不改下面的断言期望(仍要 button "1·规则"). */
    var cells = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell, #spFoldersBody .sp-frow'));
    var cell0 = cells.filter(function(c){
      var p = String(c.dataset.path||'');
      return !c.classList.contains('sysonly') && !c.classList.contains('syshid')
        && p.indexOf('$RECYCLE.BIN') < 0 && p.indexOf('System Volume Information') < 0;
    })[0];
    if (!cell0) return JSON.stringify({ ok: 'no-cell' });
    var path0 = cell0.dataset.path;
    var rel = spRelIn(SP.browse.rootPath, path0);
    var key = SP.browse.rootName + '/' + rel + '/临时子A';
    SP.cfg.overrides[key] = { users: ['(注入)'] };
    spFolderViewSet('grid'); SP.view = 'grid';
    return new Promise(function(res){
      spBrowseLoad(SP.browse.path).then(function(){
        setTimeout(function(){
          var c = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-fcell'))
            .filter(function(x){ return x.dataset.path === path0; })[0];
          var bg = c && c.querySelector('.sp-fthumb .badge');
          var bd = c && c.querySelector('.sp-fthumb-bd');
          var th = c && c.querySelector('.sp-fthumb');
          var fm = c && c.querySelector('.sp-fmore');
          var out = { cell: !!c, badge: bg ? bg.textContent : null,
            gmore: fm ? Math.round(fm.getBoundingClientRect().width) + 'x'
              + Math.round(fm.getBoundingClientRect().height) : null };
          if (bg && th) {
            out.badgeInThumb = Math.round(bg.getBoundingClientRect().bottom)
              <= Math.round(th.getBoundingClientRect().bottom) + 1;
            out.badgeTop = Math.round(bg.getBoundingClientRect().top);
          }
          out.bdBottom = bd ? Math.round(bd.getBoundingClientRect().bottom) : null;
          spFolderViewSet('list'); SP.view = 'list';
          spBrowseLoad(SP.browse.path).then(function(){
            setTimeout(function(){
              var row = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-frow'))
                .filter(function(x){ return x.dataset.path === path0; })[0];
              var cnt = row && row.querySelector('.ops [data-a="ovmenu"]');
              out.listCntHidden = cnt ? getComputedStyle(cnt).display === 'none' : null;
              /* 手机签(spMobExc, 2026-11-01 深夜定案): 注入的那条 override 挂在这一格下面,
                 所以这行的签必须是 button "1·规则", 排在 ⋮ 左侧, 触屏档 25px 高. */
              var mt = row && row.querySelector('.ops .sp-mtag');
              var moreB = row && row.querySelector('.ops [data-a="more"]');
              out.more = moreB ? Math.round(moreB.getBoundingClientRect().width) + 'x'
                + Math.round(moreB.getBoundingClientRect().height) : null;
              /* 封面几何(2026-11-01 晚): 手机上也要 1:1 且与文字中线对齐(上下留白差 <=1) */
              out.cover = (function(){ var m = row && row.querySelector('.mini');
                if (!m) return null;
                var R = row.getBoundingClientRect(), M = m.getBoundingClientRect();
                var rc = getComputedStyle(row);
                var top = M.top - (R.top + parseFloat(rc.paddingTop));
                var bot = (R.bottom - parseFloat(rc.paddingBottom)) - M.bottom;
                return Math.round(M.width) + 'x' + Math.round(M.height)
                  + '|' + (M.width / M.height).toFixed(2) + '|' + Math.abs(top - bot).toFixed(1); })();
              out.mtag = mt ? { txt: mt.textContent, btn: mt.tagName === 'BUTTON',
                vis: getComputedStyle(mt).display !== 'none',
                h: Math.round(mt.getBoundingClientRect().height),
                leftOfMore: moreB
                  ? Math.round(mt.getBoundingClientRect().right) <= Math.round(moreB.getBoundingClientRect().left) + 1
                  : null } : null;
              delete SP.cfg.overrides[key];
              res(JSON.stringify(out));
            }, 500);
          });
        }, 700);
      });
    });
  })()`) || '{}');
  ok(ruleNum(phoneSub.badge) >= 1 && phoneSub.badgeInThumb === true
    && (phoneSub.bdBottom === null || phoneSub.badgeTop >= phoneSub.bdBottom),
    '手机网格: 角标不出版面, 且让开身份签(39px 那档)',
    JSON.stringify(phoneSub));
  ok(phoneSub.listCntHidden === true,
    '手机列表: "N 条规则"收起(桌面文案那颗由 .only-desk 顶住), 手机改由 spMobExc 那颗承担',
    JSON.stringify({ hidden: phoneSub.listCntHidden }));
  ok(phoneSub.gmore === '22x22',
    '手机网格: ⋮ 盒子 22x22, 对标多选勾选圈(.sp-pick 22x22), 切多选零跳变',
    JSON.stringify({ gmore: phoneSub.gmore }));
  ok(phoneSub.mtag && phoneSub.mtag.vis === true && phoneSub.mtag.btn === true
    && phoneSub.mtag.txt === '1·规则' && phoneSub.mtag.leftOfMore === true
    && phoneSub.mtag.h >= 23 && phoneSub.mtag.h <= 27,
    '手机列表签: button "1·规则" 点亮, 排在 ⋮ 左侧, 触屏档 25px 高(23-27)',
    JSON.stringify(phoneSub.mtag));
  ok(phoneSub.more === '22x22',
    '手机列表: ⋮ 盒子 22x22 对标多选圈, 热区由 ::after 纵向外扩到 40px 补足',
    JSON.stringify({ more: phoneSub.more }));
  ok(phoneSub.cover && phoneSub.cover.split('|')[1] === '1.00'
    && parseFloat(phoneSub.cover.split('|')[2]) <= 1,
    '手机列表封面: 1:1 正方形, 与两行文字中线对齐(上下留白差 <=1)',
    JSON.stringify({ cover: phoneSub.cover }));
  await setView(1280, 900, 1, false, null);
  await sleep(400);

  /* ---- 2026-11-01 晚四件套(用户逐条点单, 样板 lanshelf-mockup-list-sizes.html 定稿) ----
     ① 列表四处字号跟档: .nmtxt / .p / .who / 操作列 三档读 --sp-nfs / --sp-sfs.
        改之前四处写死 13 / 11 / 12 / 11.5, 三档开关只剩行高和小方块在动, 字号一模一样.
     ② 两处改角标: "N 条规则"从 .sp-btn 换成 .tag, "可见用户"整列从裸文字换成 .tag --
        形状走封面那三颗共用的同一条规则, 切视图不再像换了一套皮肤.
     ③ ⋮ 盒子钉死 24x26, 字符放大到 16px: 它是符号不是词, 跟着正文按档缩就成了
        "大盒子吊三个小点"(用户截图指认).
     ④ 小号只标非默认: 例外签(.sp-exc)只在小号档出现在操作列, 排在 "N 条规则" 左边;
        默认(所有人可见)不出签, "没有签 = 所有人可见"由表头那半句口径补.
     ⚠ 探针法: .sp-exc 在真实数据里未必有(清单层这一层可能全是默认), 所以往行里**注入**一颗
        再量 computed display -- 量的是 CSS 级联本身, 与夹具有没有那行数据无关.
     ⚠ 量完立即还原 档位/视图/浏览层级, 后面的段落(添加浮层)要从干净的清单层开始. */
  const szSaved = await EV('document.getElementById("spFolders").dataset.sz');
  const b0Saved = await EV('SP.browse ? SP.browse.rootIdx : null');
  /* ⚠ 必须先退回配置清单: spRenderFolders 在 SP.browse 非空时渲染的是**目录层**
     (见它的 `if (SP.browse) { spRenderBrowse(); return; }`), 而目录层第一行的 .p 是
     空的(相对路径口径: rel 与名称重复不写) -- 量到的字号就成了 null. */
  await EV(`SP.browse = null; spRenderFolders();`);
  await sleep(300);
  const listDeck = JSON.parse(await EV(`(async function(){
    var out = {}, sizes = ['s','m','l'];
    /* 兜底注入(2026-11-01 深夜): "N 条规则"那颗 .tag 要 n>0 才渲染, 实例数据是活的
       (首根现在 0 条规则, 用户清掉了测试目录). 给第一个根挂一条幻影子目录规则 --
       只进客户端 SP.cfg, 跑完删掉, 服务端一个字节不落; 否则这条断言跟着数据假红. */
    var d0 = spFolderData();
    var injRule = null;
    if (d0.fs.length) {
      injRule = d0.fs[0].name + '/(注入检查)';
      SP.cfg.overrides[injRule] = { users: ['(注入)'] };
    }
    for (var i = 0; i < sizes.length; i++){
      spFolderSizeSet(sizes[i]); spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
      await new Promise(function(r){ setTimeout(r, 140); });
      var root = document.getElementById('spFolders');
      var r = document.querySelector('#spFoldersBody .sp-frow');
      if (!r) { out[sizes[i]] = null; continue; }
      var cs = function(s, p){ var e = r.querySelector(s); return e ? getComputedStyle(e)[p] : null; };
      var more = r.querySelector('.ops .sp-btn');
      var mb = more ? more.getBoundingClientRect() : null;
      var ruleBtn = r.querySelector('.ops [data-a="ovmenu"]');
      var whoT = r.querySelector('.who .tag');
      /* 探针: 注入一颗例外签, 量它在当前档位下到底显不显示, 量完摘掉 */
      r.querySelector('.ops').insertAdjacentHTML('afterbegin',
        '<span class="tag sp-exc only-desk warn">仅本机</span>');
      var exc = r.querySelector('.ops .sp-exc');
      var excVis = exc ? getComputedStyle(exc).display !== 'none' : null;
      if (exc) exc.remove();
      /* 探针: 手机签(spMobExc)在桌面三档必须收起(中/大有可见用户列, 小号有例外签), 量完摘掉 */
      r.querySelector('.ops').insertAdjacentHTML('afterbegin',
        '<button type="button" class="tag sp-mtag warn">1·规则</button>');
      var mt = r.querySelector('.ops .sp-mtag');
      var mtVis = mt ? getComputedStyle(mt).display !== 'none' : null;
      if (mt) mt.remove();
      out[sizes[i]] = { sz: root.dataset.sz,
        rowH: Math.round(r.getBoundingClientRect().height),
        name: cs('.nmtxt', 'fontSize'), p: cs('.p', 'fontSize'),
        /* 封面几何(2026-11-01 晚): 尺寸|比例|上下留白差. 比例必须 1.00(列表封面 1:1),
           上下留白差 <=1(封面与两行文字中线对齐 -- 用户指认"封面偏上"那条). */
        cover: (function(){ var m = r.querySelector('.mini'); if (!m) return null;
          var R = r.getBoundingClientRect(), M = m.getBoundingClientRect();
          var rc = getComputedStyle(r);
          var top = M.top - (R.top + parseFloat(rc.paddingTop));
          var bot = (R.bottom - parseFloat(rc.paddingBottom)) - M.bottom;
          return Math.round(M.width) + 'x' + Math.round(M.height)
            + '|' + (M.width / M.height).toFixed(2) + '|' + Math.abs(top - bot).toFixed(1); })(),
        nmAlign: cs('.nm', 'alignItems'),
        who: whoT ? getComputedStyle(whoT).fontSize + '|' + whoT.className : null,
        ruleIsTag: ruleBtn ? (ruleBtn.className.indexOf('tag') >= 0
          && ruleBtn.className.indexOf('sp-btn') < 0) : null,
        more: mb ? Math.round(mb.width) + 'x' + Math.round(mb.height) : null,
        moreFs: more ? getComputedStyle(more).fontSize : null,
        spBtnN: r.querySelectorAll('.ops .sp-btn').length,
        excVis: excVis,
        mtVis: mtVis,
        sOnly: (function(){ var h = document.querySelector('#spFoldersBody .sp-fhead .s-only');
          return h ? (getComputedStyle(h).display !== 'none') + '|' + h.textContent : null; })(),
        /* 例外签垂直居中(2026-11-01 晚用户指认): ops 不写 align-items:center 时签被
           stretch 拉到与最高那颗(⋮ 26px)同高, 文字 line-height:1 吊在顶上.
           量法: 签高必须明显低于 ⋮ 高(签自然高 20px), 且两者中心线几乎重合. */
        excCenter: (function(){ var r = document.querySelector('#spFoldersBody .sp-frow');
          if (!r) return null;
          r.querySelector('.ops').insertAdjacentHTML('afterbegin',
            '<span class="tag sp-exc only-desk warn">仅本机</span>');
          var exc = r.querySelector('.ops .sp-exc');
          var btn = r.querySelector('.ops .sp-btn:not(.sp-exc)');
          if (!exc || !btn) { if (exc) exc.remove(); return null; }
          var a = exc.getBoundingClientRect(), b = btn.getBoundingClientRect();
          var out = { eh: Math.round(a.height), bh: Math.round(b.height),
            dv: Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) };
          exc.remove(); return out; })(),
        head: [].slice.call(document.querySelector('#spFoldersBody .sp-fhead').children)
          .map(function(c){ return (c.className || '-') + ':' + (getComputedStyle(c).display !== 'none'); }) };
    }
    if (injRule) delete SP.cfg.overrides[injRule];
    return JSON.stringify(out);
  })()`) || '{}');
  ok(listDeck.s && listDeck.m && listDeck.l
    && listDeck.s.name === '12px' && listDeck.m.name === '13px' && listDeck.l.name === '14px'
    && listDeck.s.p === '10.5px' && listDeck.m.p === '11px' && listDeck.l.p === '11.5px',
    '列表字号跟档: 名称 12/13/14, 路径 10.5/11/11.5(改之前三档一个样)',
    JSON.stringify({ s: listDeck.s && listDeck.s.name, m: listDeck.m && listDeck.m.name,
      l: listDeck.l && listDeck.l.name, p: listDeck.m && listDeck.m.p }));
  ok(listDeck.s && listDeck.m && listDeck.l
    && listDeck.s.cover === '32x32|1.00|0.0' && listDeck.m.cover === '40x40|1.00|0.0'
    && listDeck.l.cover === '48x48|1.00|0.0'
    && listDeck.s.nmAlign === 'center' && listDeck.m.nmAlign === 'center'
    && listDeck.l.nmAlign === 'center',
    '列表封面三档: 32x32 / 40x40 / 48x48 全部 1:1(网格封面仍是 4:3), 与两行文字中线对齐(上下留白差 0)',
    JSON.stringify({ s: listDeck.s && listDeck.s.cover, m: listDeck.m && listDeck.m.cover,
      l: listDeck.l && listDeck.l.cover, a: listDeck.m && listDeck.m.nmAlign }));
  ok(listDeck.s && listDeck.s.more === '24x26' && listDeck.m.more === '24x26'
    && listDeck.l.more === '24x26' && listDeck.s.moreFs === '16px',
    '列表 ⋮ 盒子三档钉死 24x26, 字符放大到 16px(符号不跟档缩)',
    JSON.stringify({ s: listDeck.s && listDeck.s.more, m: listDeck.m && listDeck.m.more,
      l: listDeck.l && listDeck.l.more, fs: listDeck.s && listDeck.s.moreFs }));
  ok(listDeck.m && listDeck.m.ruleIsTag === true && listDeck.m.spBtnN === 1
    && /^10px\|tag/.test(listDeck.m.who || ''),
    '列表两处改角标: "N 条规则"是 .tag(不是 .sp-btn), "可见用户"列也是 10px 的 .tag',
    JSON.stringify({ ruleIsTag: listDeck.m && listDeck.m.ruleIsTag,
      spBtnN: listDeck.m && listDeck.m.spBtnN, who: listDeck.m && listDeck.m.who }));
  ok(listDeck.s && listDeck.s.excVis === true && listDeck.m && listDeck.m.excVis === false
    && listDeck.l && listDeck.l.excVis === false,
    '小号例外签只在 s 档出现(探针注入, 与夹具有没有那行数据无关)',
    JSON.stringify({ s: listDeck.s && listDeck.s.excVis, m: listDeck.m && listDeck.m.excVis,
      l: listDeck.l && listDeck.l.excVis }));
  ok(listDeck.s && listDeck.s.mtVis === false && listDeck.m && listDeck.m.mtVis === false
    && listDeck.l && listDeck.l.mtVis === false,
    '手机签(spMobExc)桌面三档全收起: 中/大有可见用户列, 小号有例外签, 不重复说第三遍',
    JSON.stringify({ s: listDeck.s && listDeck.s.mtVis, m: listDeck.m && listDeck.m.mtVis,
      l: listDeck.l && listDeck.l.mtVis }));
  ok(listDeck.s && listDeck.s.sOnly === 'true|操作'
    && String(listDeck.s.head).indexOf('s-only:true') >= 0
    && String(listDeck.s.head).indexOf('r:false') >= 0
    && listDeck.m && listDeck.m.sOnly === 'false|操作'
    && String(listDeck.m.head).indexOf('s-only:false') >= 0
    && String(listDeck.m.head).indexOf('r:true') >= 0,
    '小号表头: 右侧那格是"操作"且只在 s 档出现(hhint 半句口径 2026-11-01 晚移除)',
    JSON.stringify({ s: listDeck.s && listDeck.s.sOnly, m: listDeck.m && listDeck.m.sOnly }));
  ok(listDeck.s && listDeck.s.excCenter && listDeck.s.excCenter.eh < listDeck.s.excCenter.bh
    && listDeck.s.excCenter.dv <= 2,
    '例外签垂直居中: 签不被 stretch 拉高(矮于 ⋮), 中心线与 ⋮ 重合(偏差 <=2px)',
    JSON.stringify({ s: listDeck.s && listDeck.s.excCenter, m: listDeck.m && listDeck.m.excCenter }));

  /* 两个渲染辅助函数(纯函数, 不依赖夹具数据): 例外签的"只标非默认"与可见用户签的三档文案.
     锁字符串而不是锁 DOM: 这两个函数的返回值就是 DOM 里那颗签, 字符串对了 DOM 才对. */
  const whoHelpers = JSON.parse(await EV(`JSON.stringify({
    excAll: spWhoExc(null, false, false),
    excLocal: spWhoExc([], false, false),
    excNamed: spWhoExc(['a','b','c'], false, false),
    excSys: spWhoExc(null, true, false),
    excHid: spWhoExc(null, false, true),
    tagAll: spWhoTag(null, false, false),
    tagLocal: spWhoTag([], false, false),
    tagNamed: spWhoTag(['a','b'], false, false),
    tagSys: spWhoTag(null, true, false),
    tagHid: spWhoTag(null, false, true)
  })`) || '{}');
  ok(whoHelpers.excAll === ''
    && whoHelpers.excLocal.indexOf('sp-exc') >= 0 && whoHelpers.excLocal.indexOf('warn') >= 0
    && whoHelpers.excLocal.indexOf('仅本机') >= 0
    && whoHelpers.excNamed.indexOf('named') >= 0 && whoHelpers.excNamed.indexOf('3 人') >= 0
    && whoHelpers.excSys.indexOf('sys') >= 0 && whoHelpers.excSys.indexOf('系统') >= 0
    && whoHelpers.excHid.indexOf('warn') >= 0 && whoHelpers.excHid.indexOf('已隐藏') >= 0,
    '小号例外签: 默认(所有人可见)不画签, 仅本机/名单(只报人数)/系统/已隐藏才画',
    JSON.stringify(whoHelpers));
  ok(whoHelpers.tagAll === '<span class="tag">所有人可见</span>'
    && whoHelpers.tagLocal === '<span class="tag warn">仅本机</span>'
    && whoHelpers.tagNamed === '<span class="tag named">a b</span>'
    && whoHelpers.tagSys === '<span class="tag sys">系统</span>'
    && whoHelpers.tagHid === '<span class="tag warn">已隐藏</span>',
    '可见用户列角标: 类名与文案与封面那颗同源(hidden/sys 优先于名单)',
    JSON.stringify(whoHelpers));

  /* 手机操作列那颗签(spMobExc, 2026-11-01 深夜定案, 样板 B 改款):
     ① 有规则/已隐藏 = button(data-a=ovmenu, 点开规则面板 -- 手机原先零入口);
     ② 名单档文案报规则数接"规则"字样(口径 = spOvScope 的 n), 不是桌面小号的 "N 人";
     ③ 继承来的偏差(n=0)只画 span: 仅本机/N 人, 没有面板可开就不做假入口;
     ④ 默认(所有人可见)不画签. */
  const mobHelpers = JSON.parse(await EV(`JSON.stringify({
    mobAll: spMobExc(null, false, false, 0, 'G:/x'),
    mobLocal: spMobExc([], false, false, 0, 'G:/x'),
    mobNamedInh: spMobExc(['a','b','c'], false, false, 0, 'G:/x'),
    mobRules: spMobExc(null, false, false, 3, 'G:/x'),
    mobRulesLocal: spMobExc([], false, false, 2, 'G:/x'),
    mobRulesNamed: spMobExc(['a'], false, false, 1, 'G:/x'),
    mobSys: spMobExc(null, true, false, 0, 'G:/x'),
    mobHid: spMobExc(null, false, true, 1, 'G:/x')
  })`) || '{}');
  ok(mobHelpers.mobAll === ''
    && mobHelpers.mobLocal === '<span class="tag sp-mtag warn">仅本机</span>'
    && mobHelpers.mobNamedInh === '<span class="tag sp-mtag named">3 人</span>'
    && mobHelpers.mobSys === '<span class="tag sp-mtag sys">系统</span>',
    '手机签: 默认不画签, 继承的仅本机/名单/系统是 span(不可点)',
    JSON.stringify(mobHelpers));
  ok(mobHelpers.mobRules.indexOf('<button type="button"') === 0
    && mobHelpers.mobRules.indexOf('data-a="ovmenu"') >= 0
    && mobHelpers.mobRules.indexOf('data-path="G:/x"') >= 0
    && mobHelpers.mobRules.indexOf('>3·规则</button>') >= 0,
    '手机签[有规则]: button + data-a=ovmenu, 文案 N·规则(与网格 badge 同一口径)',
    JSON.stringify(mobHelpers));
  ok(mobHelpers.mobRulesLocal.indexOf('warn') >= 0
    && mobHelpers.mobRulesLocal.indexOf('>2·规则</button>') >= 0
    && mobHelpers.mobRulesNamed.indexOf('named') >= 0
    && mobHelpers.mobRulesNamed.indexOf('>1·规则</button>') >= 0,
    '手机签[有规则]: 底色继续说谁能看(仅本机=warn / 名单=named), 文字只报条数',
    JSON.stringify(mobHelpers));
  ok(mobHelpers.mobHid.indexOf('<button type="button"') === 0
    && mobHelpers.mobHid.indexOf('data-a="ovmenu"') >= 0
    && mobHelpers.mobHid.indexOf('隐藏·规则') >= 0,
    '手机签[隐藏·规则]: hidden 且带规则时升级为双状态签, 仍是 button -- 手机由此进面板',
    JSON.stringify(mobHelpers));

  /* 目录层列表路径 = 绝对路径(2026-11-01 晚用户指认后改回): 上一版"父级相对路径,
     与名称重复不写"让浅层目录整行没有路径, 用户把"没有"当成"丢了".
     量法: 每一行显示的 .p 必须正好是它自己的完整路径, 一行不落. */
  if (b0Saved !== null) { await EV(`spBrowseOpen(${b0Saved})`); await sleep(1300); }
  const dirRel = JSON.parse(await EV(`(function(){
    if (!SP.browse) return JSON.stringify({ n: 0 });
    var rows = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-frow'));
    var bad = [], shown = 0;
    rows.forEach(function(r){
      var p = r.querySelector('.p');
      var txt = p ? p.textContent : '';
      if (txt) shown++;
      if (txt !== r.dataset.path) bad.push({ txt: txt, want: r.dataset.path });
    });
    return JSON.stringify({ n: rows.length, shown: shown, bad: bad.slice(0, 3) });
  })()`) || '{}');
  ok(dirRel.n > 0 && dirRel.shown === dirRel.n && dirRel.bad.length === 0,
    '目录层列表路径 = 绝对路径, 每行都有(浅层不再整行没路径)',
    JSON.stringify(dirRel));

  /* 深一层再量一遍: 同一条口径在深层也要成立. 没有子目录的实例会跳过(skip). */
  const dirDeep = JSON.parse(await EV(`(function(){
    var rows0 = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-frow'));
    var target = rows0.length ? rows0[0].dataset.path : '';
    if (!target || !SP.browse) return JSON.stringify({ skip: true });
    var rootIdx = SP.browse.rootIdx;
    return new Promise(function(res){
      spBrowseLoad(target).then(function(){
        setTimeout(function(){
          var rows = [].slice.call(document.querySelectorAll('#spFoldersBody .sp-frow'));
          var shown = 0, bad = [];
          rows.forEach(function(r){
            var p = r.querySelector('.p');
            var txt = p ? p.textContent : '';
            if (txt) shown++;
            if (txt !== r.dataset.path) bad.push({ txt: txt, want: r.dataset.path });
          });
          var out = { skip: false, n: rows.length, shown: shown, bad: bad.slice(0, 3) };
          spBrowseOpen(rootIdx);
          setTimeout(function(){ res(JSON.stringify(out)); }, 700);
        }, 700);
      });
    });
  })()`) || '{}');
  ok(dirDeep.skip === true || dirDeep.n === 0
    || (dirDeep.shown === dirDeep.n && dirDeep.bad.length === 0),
    '目录层深层: 每一行都带绝对路径, 一行不落',
    JSON.stringify(dirDeep));

  /* H 项: 共享文件夹空态改卡片式(2026-11-14 用户定案, 参照 [用户与账号] 的 .sp-uempty).
     造空态的办法是**临时换掉 spFolderData 的返回值**, 不碰任何配置文件 -- setcheck 的
     既有约定是"不写数据", 而这份清单来自 /api/browse 的只读结果. 量完立刻还原并重画. */
  const emptyR = JSON.parse(await EV(`(function(){
    var of = spFolderData, ob = SP.browse;
    spFolderData = function(){ var d = of(); d.fs = []; d.orphans = []; return d; };
    SP.browse = null;
    spRenderFolders();
    var c = document.querySelector('#spFoldersBody .sp-emptycard');
    var st = c ? c.querySelector('.st') : null;
    var big = c ? c.querySelector('.big') : null;
    var btn = c ? c.querySelector('.sp-btn.pri') : null;
    var probe = document.createElement('span');
    probe.style.color = 'var(--fg2)'; document.body.appendChild(probe);
    var fg2 = getComputedStyle(probe).color; probe.parentNode.removeChild(probe);
    var cs = c ? getComputedStyle(c) : null;
    /* 高度是否仍随文案走(议题一 2026-11-15): 2026-11-13 的定案要求"不写死高度", 11-15 又要求
       min-height:200px. 两者能并存的条件是**纵向只给 min-height, 不给 height** -- 所以这里
       临时把说明句拉长, 量一下能否长过 200. 若有人误写成 height:200, 这一条就红.
       ⚠ 倍数不能小: 说明句写成两行时三件套总高才 ~155, 仍被 200 的下限兜住, 量不出差别
         (实测 2 倍时 h=hLong=200, 探针等于没触发). 12 倍在 620 档折 7 行, 361 档折 11 行,
         两档都能越过 200. 量完立刻还原, 不写任何数据. */
    var stTxt = st ? st.textContent : '';
    var hLong = 0;
    if (st) {
      st.textContent = stTxt.repeat(12);
      hLong = Math.round(c.getBoundingClientRect().height);
      st.textContent = stTxt;
    }
    var out = {
      card: !!c,
      big: big ? big.textContent.trim() : '',
      st: st ? st.textContent.trim() : '',
      stColor: st ? getComputedStyle(st).color : '',
      fg2: fg2,
      hasPri: !!btn, btnTxt: btn ? btn.textContent.trim() : '',
      btnAct: btn ? (btn.dataset.a || '') : '',
      emptyN: document.querySelectorAll('#spFoldersBody .sp-empty').length,
      h: c ? Math.round(c.getBoundingClientRect().height) : 0,
      hLong: hLong,
      minH: cs ? cs.minHeight : '',
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
    spFolderData = of;
    SP.browse = ob;
    spRenderFolders();
    out.afterCardN = document.querySelectorAll('#spFoldersBody .sp-emptycard').length;
    return JSON.stringify(out);
  })()`) || '{}');
  ok(emptyR.card === true && emptyR.emptyN === 0,
    '共享文件夹空态: 用 .sp-emptycard 卡片, 旧那行 .sp-empty 不再出现',
    JSON.stringify([emptyR.card, emptyR.emptyN]));
  ok(emptyR.big === '暂无文件夹',
    '共享文件夹空态: 大字标题是"暂无文件夹"', emptyR.big);
  ok(/添加后文件会出现在首页/.test(emptyR.st || '') && !/网页上现在是空的/.test(emptyR.st || ''),
    '共享文件夹空态: 说明句保留"一次可选多个", 删掉"网页上现在是空的"', emptyR.st);
  ok(emptyR.stColor === emptyR.fg2 && emptyR.stColor !== '',
    '共享文件夹空态: 说明用 --fg2(不是 --warn 警告色, 也不是过淡的 --fg3)',
    JSON.stringify([emptyR.stColor, emptyR.fg2]));
  ok(emptyR.hasPri === true && emptyR.btnTxt === '添加文件夹' && emptyR.btnAct === 'add-empty',
    '共享文件夹空态: 卡片内有主按钮, 动作名 add-empty(与标题行那颗 add 分开)',
    JSON.stringify([emptyR.hasPri, emptyR.btnTxt, emptyR.btnAct]));
  ok(emptyR.afterCardN === 0,
    '共享文件夹空态: 有文件夹时不出现卡片(还原后立刻消失)',
    JSON.stringify([emptyR.afterCardN]));
  /* 2026-11-13 §34.8 的定案是"不要写死 min-height", 2026-11-15 议题一改成 480 / 200.
     后者更新, 但两条的共同底线没变: 纵向只能给 min-height, 高度仍要被内容撑出来.
     所以这条断言改成两句一起盯: 定值 200 在, 且说明句拉长到 12 倍后高度真的长过 200.
     只查 minHeight === '200px' 不够 -- 写成 height:200 也能过, 那正是 §34.8 警告的形态. */
  ok(emptyR.minH === '200px' && emptyR.h >= 200 && emptyR.hLong > 200,
    '共享文件夹空态: min-height 200(议题一) 且高度仍随文案走(文案拉长后长过 200, 没写死 height)',
    JSON.stringify([emptyR.minH, emptyR.h, emptyR.hLong]));
  ok(emptyR.overflow === false, '共享文件夹空态: 不产生横向溢出',
    JSON.stringify([emptyR.overflow, emptyR.h]));

  /* 手机 + 小号: 例外签必须收起. 这条专防一个真踩过的坑 -- .sp-exc 的开启规则带
     #spFolders[data-sz="s"](特异性 1,4,0), 手机那条收起规则不带属性就只有 (1,3,0),
     压不住, 于是"桌面切过小号的手机"会多出一颗没人要的签把名称挤掉. */
  await setView(361, 780, 3.5, true, UA_PHONE);
  await sleep(500);
  const mobS = JSON.parse(await EV(`(async function(){
    spFolderSizeSet('s'); spFolderViewSet('list'); SP.view = 'list'; spRenderFolders();
    await new Promise(function(r){ setTimeout(r, 200); });
    var r = document.querySelector('#spFoldersBody .sp-frow');
    if (!r) return JSON.stringify({ ok: 'no-row' });
    r.querySelector('.ops').insertAdjacentHTML('afterbegin',
      '<span class="tag sp-exc only-desk warn">仅本机</span>');
    var exc = r.querySelector('.ops .sp-exc');
    var excVis = exc ? getComputedStyle(exc).display !== 'none' : null;
    if (exc) exc.remove();
    var vis = function(e){ return e && getComputedStyle(e).display !== 'none'; };
    var acts = [].slice.call(r.querySelectorAll('.ops button, .ops .tag')).filter(vis)
      .map(function(b){ return b.dataset.a || b.className; });
    return JSON.stringify({ sz: document.getElementById('spFolders').dataset.sz,
      excVis: excVis, acts: acts,
      opsW: Math.round(r.querySelector('.ops').getBoundingClientRect().width) });
  })()`) || '{}');
  ok(mobS.sz === 's' && mobS.excVis === false && mobS.acts.length >= 1
    && String(mobS.acts[mobS.acts.length - 1]).indexOf('more') === 0
    && mobS.acts.every(function(a){
      return a.indexOf('more') === 0 || a.indexOf('tag sp-mtag') === 0; })
    && mobS.opsW <= 120,
    '手机 + 小号: 例外签收起(特异性 (1,4,0) 那条), 操作列只允许 ⋮ 与手机签 sp-mtag',
    JSON.stringify(mobS));
  await setView(1280, 900, 1, false, null);
  await sleep(400);
  await EV(`spFolderSizeSet(${JSON.stringify(szSaved)}); spFolderViewSet('grid'); SP.view = 'grid'; spRenderFolders();`);
  await sleep(300);

  await EV(`document.querySelector('#spCrumbs button[data-home]').click()`);
  await sleep(600);
  await EV(`(function(){ spFolderViewSet('grid'); SP.view = 'grid'; spRenderFolders(); })()`);
  await setView(1280, 900, 1, false, null);
  await sleep(400);
  /* 2026-10-22 深定案: 添加改浮层(spAddOvl), 磁盘树只存在于浮层里. */
  await EV(`document.querySelector('#spFoldersAdd [data-a="add"]').click()`);
  await sleep(1300);
  ok(await EV('!document.getElementById("spAddOvl").hidden'), '点"添加文件夹..."打开了浮层');
  const pickRows = await EV('document.querySelectorAll("#spAddBody .sp-fcell").length');
  ok(pickRows > 0, '浮层列出了盘符', 'cards=' + pickRows);
  /* 双击进入(桌面): 2026-11-01 给 dblclick 加了触屏闸(手机上连点两下会进两层 /
     多选态里误进入), 桌面这条路必须还在 -- 这条守住"闸没有误伤指针设备". */
  const dblDsk = await EV(`(async function(){
    var card = document.querySelector('#spAddBody [data-acell]');
    if (!card) return JSON.stringify({ err: 'no-card' });
    var want = card.dataset.acell, before = SP.add.path;
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await new Promise(function(r){ setTimeout(r, 700); });
    return JSON.stringify({ before: before, want: want, after: SP.add.path, touch: spInputTouch() });
  })()`);
  const dblD = JSON.parse(dblDsk || '{}');
  ok(dblD.touch === false && dblD.after === dblD.want && dblD.after !== dblD.before,
    '桌面: 双击卡片仍然进入这一层(触屏闸没误伤桌面)', dblDsk);
  await EV(`document.querySelector('#spAddOvl [data-aa="cancel"]').click()`);
  await sleep(500);
  ok(await EV('document.getElementById("spAddOvl").hidden'), '取消关了浮层');

  // Esc 只关最上面那层浮层. #spPick 仍在, 只服务没有别的入口的三处
  // (sharp 目录 / 缓存目录 / ffmpeg.exe), 所以这里从封面图分区打开它.
  // 2026-10-28 换壳(样板 mockup-pick.html 定稿)后行为与添加浮层对齐:
  // Esc = 上一级(盘符层原地吞掉), 唯一出口 = 底栏[取消]. 行为反转: 原来这里断言
  // "Esc 关掉了选择器", 现在反转成"Esc 吞掉 + 取消才关".
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(900);
  await EV(`document.querySelector('#spThumbBody [data-a="sharp-pick"]').click()`);
  await sleep(1000);
  ok(await EV('!document.getElementById("spPick").hidden'), '目录选择器(#spPick)已打开');
  ok(await EV('document.getElementById("spPick").classList.contains("sp-aovl")'), '选择器换壳后是添加浮层同款壳(sp-aovl)');
  const pickCards = await EV('document.querySelectorAll("#spPickList .sp-fcard").length');
  ok(pickCards > 0, '目录选择器列出了盘符卡片(.sp-fcard 网格)', 'cards=' + pickCards);
  ok(await EV('document.getElementById("spPick").dataset.sz') === 's', '选择器默认档是 网格+小号(dataset.sz=s)');
  ok((await EV('document.querySelector("#spPickCrumbrow .sp-crumbs button").textContent')) === '🏠 此电脑', '面包屑根段是 🏠 此电脑');
  await EV(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(300);
  ok(await EV('!document.getElementById("spPick").hidden'), 'Esc 在盘符层被吞掉(选择器仍开着)');
  ok(await EV('document.getElementById("setPage").classList.contains("show")'), 'Esc 没有顺手关掉整页');
  await EV(`document.getElementById("spPickCancel").click()`);
  await sleep(400);
  ok(await EV('document.getElementById("spPick").hidden'), '底栏[取消]关掉了选择器(唯一出口)');
  ok(await EV('sessionStorage.getItem("fb-sp-pick") == null'), '取消后驻留打点 fb-sp-pick 已撤');
  ok((await EV('getComputedStyle(document.getElementById("spPickGo")).minWidth')) === '86px', '选择器: [转到]与[查看]等宽(min-width 86)');
  /* 2026-10-30 用户点单(TT05/TT06): sharp-pick 起始层 = 手填路径优先, 否则生效 sharp 所在目录,
     不再从🏠此电脑起步; 底栏[确定]选当前层, 选完焦点回到输入框(与 cache-pick 同款).
     总线冻结后 SP.thumb 可能停在空对象, 这里按原用例口径补一份生效 sharp 路径. */
  await EV(`(function(){SP.thumb=SP.thumb||{};var it=Object.assign({},SP.thumb.imageThumbs||{},
    {sharpActive:'C:/Windows/Fonts/sharp.exe'});SP.thumb.imageThumbs=it;spRenderThumb();})()`);
  await EV(`document.querySelector('#spThumbBody [data-a="sharp-pick"]').click()`);
  await sleep(900);
  const pkStart = await EV('(function(){ try { return JSON.parse(sessionStorage.getItem("fb-sp-pick")||"{}").path; } catch(_){ return "\\u0000bad"; } })()');
  const pkWant = await EV('(($("spSharpPath")||{}).value || (((SP.thumb||{}).imageThumbs||{}).sharpActive||"").replace(new RegExp("[\\\\/][^\\\\/]+$"), ""))');
  ok(pkStart === pkWant, '封面图: sharp-pick 起始层 = 手填路径或生效 sharp 所在目录(不再从🏠此电脑起步)', JSON.stringify([pkStart, pkWant]));
  /* 当前层必须是可选目录: 冻结态下目录未能真正展开, 这里按起始层补齐 DIR.path,
     只影响客户端内存, 不碰服务端. */
  await EV(`DIR.path=${JSON.stringify(pkWant)}; 1`);
  await EV(`document.getElementById("spPickOk").click()`);
  await sleep(400);
  ok(await EV('document.getElementById("spPick").hidden'), '选择器: 底栏[确定]选当前层并关窗');
  ok(await EV('(document.activeElement||{}).id || ""') === 'spSharpPath', '封面图: sharp-pick 选完目录焦点回到路径输入框(与 cache-pick 同款)');
  ok(await EV('(($("spSharpPath")||{}).value || "")') === pkWant, '封面图: 底栏[确定]把起始层路径填进了输入框', pkWant);
  await EV(`document.querySelector('#spThumbBody [data-a="sharp-pick"]').click()`);
  await sleep(900);
  await EV(`document.querySelector('#spPickCrumbrow [data-viewbtn="pick"]').click()`);
  await sleep(250);
  const vchecked = await EV('document.querySelector("#spViewMenu [aria-checked=\\"true\\"]") ? document.querySelector("#spViewMenu [aria-checked=\\"true\\"]").textContent.trim() : ""');
  ok(vchecked === '网格 小号', '选择器: [查看]菜单当前档是 网格 小号', 'checked=' + vchecked);
  await EV(`document.getElementById("spPickCancel").click()`);
  await sleep(400);
  // 向上跳 + 返回 = 恒等于上一级(2026-11-03 第三轮, 用户真机报: [↑] 两级后按返回
  // 回到 cache 而不是 Local). 判别腿: 种子开窗 Fonts, [↑]x2 到盘符层, 返回一次 --
  // 旧写法(原地改写留重复)返回会落回 Fonts 的父级 Windows; 新写法(静默回跳, 链是
  // 纯祖先链)返回落在本体条目上. 落点以 history.state 为准, 不依赖目录读取.
  await EV(`(function(){ spPickDir({ title: 'probe', path: 'C:\\\\Windows\\\\Fonts', key: 'probe' }); return 1; })()`);
  await sleep(1000);
  ok(await EV('spNormDir(DIR.path)') === 'c:/windows/fonts',
    '历史栈: 选择器种子开窗落在种子层(行为腿)', await EV('DIR.path'));
  await EV(`spPickJump(DIR.parent); 1`); await sleep(600);
  await EV(`spPickJump(DIR.parent); 1`); await sleep(600);
  ok(await EV('spNormDir(DIR.path)') === 'c:', '历史栈: [↑]x2 后站在盘符层');
  ok(await EV('spNormDir(history.state && history.state.spdir || "")') === 'c:',
    '历史栈: [↑]x2 后指针停在盘符条目(回跳不改写)');
  await EV(`spDirClose(null); 1`);
  await sleep(800);
  ok(await EV('!!(history.state && history.state.pickovl)') === true,
    '历史栈: 探针浮层关窗收回到本体条目');
  await sleep(200);

  // 桌面截图(封面图分区, 折叠面板四节)
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(1200);
  const p1 = await shot('desktop-thumb');
  console.log('  截图: ' + p1);
  // 缓存页单独一张(2026-10-25 拆页后"缓存位置/清理"搬去了 cache 分区)
  await EV(`document.querySelector('#spNav [data-sec="cache"]').click()`);
  await sleep(900);
  const p1b = await shot('desktop-cache');
  console.log('  截图: ' + p1b);

  // 手机: 361x780 @3.5, 折单列 + 顶部分区横滚
  await setView(361, 780, 3.5, true, UA_PHONE);
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(900);
  const m1 = await EV(`(function(){
    var nav=document.getElementById('spNav');
    var body=document.getElementById('setPage').querySelector('.sp-body');
    var st=getComputedStyle(body);
    return JSON.stringify({cols:st.gridTemplateColumns, navScroll:nav.scrollWidth>nav.clientWidth,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1});
  })()`);
  const md = JSON.parse(m1 || '{}');
  ok(!md.overflowX, '手机: 横向没有溢出', m1);
  ok(String(md.cols || '').indexOf(' ') < 0 || !/px px/.test(String(md.cols || '')), '手机: 两栏已折成单列', 'cols=' + md.cols);
  const p2 = await shot('mobile-thumb');
  console.log('  截图: ' + p2);

  /* 缓存页的手机档(2026-10-27 补): 这一段原来只量封面图分区 -- 缓存页是后来拆出来的,
     桌面档跟上了, 手机档没进矩阵. 而这一页恰恰是 361 宽下控件最密的一页.
     Q3 四细分 (2026-12-14): 四颗 chip 与 [关|开] 分段都没了, 换成四张卡.
     窄档下量的是"卡片落成一列"(而不是两列), 以及数值框与 [日|月] 是否仍同宽. */
  await EV(`document.querySelector('#spNav [data-sec="cache"]').click()`);
  await sleep(900);
  const m3 = await EV(`(function(){
    var b=document.getElementById('spCacheBody');
    var k=document.getElementById('spKeep-thumb');
    if(!k) return JSON.stringify({noCard:true});
    var sg=k.parentNode.querySelector('.q3seg');
    var r=k.getBoundingClientRect(), s2=sg.getBoundingClientRect();
    var cards=b.querySelectorAll('.q3cd'), rows={};
    for(var i=0;i<cards.length;i++){ rows[Math.round(cards[i].getBoundingClientRect().top)]=1; }
    return JSON.stringify({
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      kw: Math.round(r.width), sw: Math.round(s2.width), sameRow: Math.abs(r.top-s2.top)<2,
      cardRows: Object.keys(rows).length});
  })()`);
  const mc = JSON.parse(m3 || '{}');
  ok(!mc.overflowX, '手机: 缓存页横向没有溢出', m3);
  /* 手机档数值框与 [日|月] 同排, 数值框仍 79 左右(4 位数放得下, 没被挤扁).
     Q3 四细分: 断的是卡里的那一对 (原来断的是"保留期"行与 [关|开] 分段). */
  ok(mc.sameRow === true && mc.kw >= 70 && mc.kw <= 100,
    '手机: 卡里的数值框与 [日|月] 同排, 数字框仍可用', 'kw=' + mc.kw + ' sw=' + mc.sw);
  /* 窄档四张卡必须落成一列 (容器查询在 560 处切). 原来这条断的是"四颗 chip 折行". */
  ok(mc.cardRows === 4, '手机: 四张卡落成一列(不硬挤两列)', 'rows=' + mc.cardRows);
  /* 上一个缓存位置面板的手机档(2026-10-28): 类与桌面同一套, 按钮四颗 --
     361 下 .sp-foot 靠 flex-wrap 换行, 这里断"无横向溢出 + 按钮组确实折行了 + 默认展开".
     注入后先量再截图(mobile-cache.png 带上面板), 最后还原. */
  const m4 = await EV(`(function(){
    SP.thumb = SP.thumb || {};
    SP.thumb.prevDir = 'X:/fake/old';
    SP.thumb.prevFiles = 14; SP.thumb.prevBytes = 7020000; SP.thumb.prevMove = null;
    spRenderCache();
    var b = document.getElementById('spCacheBody');
    var pv = b.querySelector('.acc[data-acc="prev"]');
    var btns = pv.querySelectorAll('.sp-foot .sp-btn'), tops = {};
    for (var i = 0; i < btns.length; i++) { tops[Math.round(btns[i].getBoundingClientRect().top)] = 1; }
    var r = JSON.stringify({
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      btnRows: Object.keys(tops).length, open: pv.classList.contains('open') });
    return r;
  })()`);
  const mp = JSON.parse(m4 || '{}');
  ok(mp.overflowX === false && (mp.btnRows || 0) >= 1 && mp.open === true,
    '手机: 上一个位置面板无溢出, 三颗按钮不挤爆(v2: 知道了已移除), 默认展开', m4);
  const p3 = await shot('mobile-cache');
  await EV(`(function(){
    SP.thumb.prevDir = ''; SP.thumb.prevFiles = 0; SP.thumb.prevBytes = 0;
    SP.thumb.prevMove = null; spRenderCache(); })()`);
  console.log('  截图: ' + p3);

  /* 搜索页三颗动作按钮的手机档(2026-10-29, SR40): 560 以下标签独占一行,
     桌面那 98px 缩进必须归零, 否则按钮从左缘悬空一截. 手机档没进矩阵的教训
     (缓存页那条, 2026-10-27)别再踩一次. */
  await EV(`document.querySelector('#spNav [data-sec="search"]').click()`);
  await sleep(900);
  const m6 = await EV(`(function(){
    var feet = document.querySelectorAll('#spSearchBody .sp-foot'), mls = [];
    for (var i = 0; i < feet.length; i++) { mls.push(getComputedStyle(feet[i]).marginLeft); }
    return JSON.stringify({ n: feet.length, mls: mls,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 });
  })()`);
  const msr = JSON.parse(m6 || '{}');
  ok(msr.n === 3 && (msr.mls || []).every(function(x){ return x === '0px'; }) && !msr.overflowX,
    '手机: 搜索页三颗动作按钮缩进归零(标签独占一行, 98px 不再适用)', m6);

  /* 320 档(2026-11-13 补): 此前全项目只有 361 一档, 而 320 正是 <=340 那条断点的入口,
     一直没进过矩阵. 本轮新增的 Everything 四行 + 两条[当前引擎]行在更窄处有新风险:
     .sp-item .sz 是 flex:0 0 auto + nowrap(不收缩也不折行), 值一长只能顶出去.
     ⚠ 必须同时钉 .capcard 的宽度. 2026-11-13 踩过: 故障原文被当成 .grow 的第二个
       flex 子项(.grow 是横排), 卡片被挤到 113px 而右半屏空着 -- 只查"横向溢出"完全
       查不出来(溢出是 0), 表现是一张被压扁的卡. */
  await setView(320, 640, 2, true, UA_PHONE);
  await EV(`document.querySelector('#spNav [data-sec="search"]').click()`);
  await sleep(1200);
  const m320 = JSON.parse(await EV(`(function(){
    var b=document.getElementById('spSearchBody');
    var p=b.querySelector('.acc[data-acc="everything"]');
    var card=p.querySelector('.capcard');
    var rows=[].map.call(p.querySelectorAll('.capcard .sp-item'), function(it){
      var nm=it.querySelector('.nm'), sz=it.querySelector('.sz');
      return { szOver: sz.scrollWidth-sz.clientWidth, nmCut: nm.scrollWidth>nm.clientWidth+1,
        h: Math.round(it.getBoundingClientRect().height) }; });
    var cur=b.querySelector('.acc[data-acc="sreng"] .grow.sp-cur');
    var err=p.querySelector('.sp-warn');
    return JSON.stringify({
      vw: innerWidth,
      over: document.documentElement.scrollWidth-document.documentElement.clientWidth,
      cardW: Math.round(card.getBoundingClientRect().width),
      growW: Math.round(card.parentNode.getBoundingClientRect().width),
      nRow: rows.length,
      szOver: rows.map(function(r){ return r.szOver; }),
      nmCut: rows.filter(function(r){ return r.nmCut; }).length,
      rowH: rows.map(function(r){ return r.h; }),
      curOver: cur.scrollWidth-cur.clientWidth,
      errOver: err ? err.scrollWidth-err.clientWidth : 0,
      cardSW: card.scrollWidth, cardCW: card.clientWidth });
  })()`) || '{}');
  ok(m320.vw === 320 && m320.over === 0 && m320.szOver.every(function(x){ return x === 0; })
    && m320.nmCut === 0 && m320.curOver === 0 && m320.errOver === 0,
    '320: 搜索页无横向溢出, Everything 四行与[当前引擎]都不裁',
    JSON.stringify([m320.vw, m320.over, m320.szOver, m320.nmCut, m320.curOver, m320.errOver]));
  /* 卡片必须撑满状态行. 判据给 24px 容差: 面板左右内边距 12+12, 卡本身不设外边距,
     所以 grow 有多宽卡就该有多宽; 差超过 24 就说明它被同行的别的子项挤扁了.
     cardCW 是 clientWidth(不含两侧 1px 边框), 比 rect 少 2px -- 拿它和 rect 比不能严等. */
  ok(m320.nRow === 4 && m320.cardW >= m320.growW - 24
    && Math.abs(m320.cardCW - m320.cardW) <= 4,
    '320: Everything 状态卡撑满读数行(不被同行的故障原文挤扁)',
    JSON.stringify([m320.nRow, m320.cardW, m320.growW, m320.cardSW, m320.cardCW]));

  /* 320 的转码器[当前引擎]与 Sharp 面板头: 同档再量一次, 这两处是新加的行与刚搬过的长串. */
  await EV(`document.querySelector('#spNav [data-sec="play"]').click()`);
  await sleep(1200);
  const m320b = JSON.parse(await EV(`(function(){
    var b=document.getElementById('spPlayBody');
    var tr=b.querySelector('.acc[data-acc="tr"]');
    var cur=tr.querySelector('.grow.sp-cur');
    var hd=tr.querySelector('.hd');
    var feet=document.querySelectorAll('#spPlayBody .sp-foot, #spSearchBody .sp-foot');
    return JSON.stringify({
      curOver: cur.scrollWidth-cur.clientWidth,
      curTxt: cur.textContent.trim().slice(0,20),
      hdCut: hd.scrollWidth>hd.clientWidth+1,
      over: document.documentElement.scrollWidth-document.documentElement.clientWidth });
  })()`) || '{}');
  ok(m320b.curOver === 0 && m320b.hdCut === false && m320b.over === 0,
    '320: 转码器[当前引擎]行不溢出, 面板头不裁', JSON.stringify(m320b));

  await setView(361, 780, 3.5, true, UA_PHONE);   // 后面的手机档用例仍按 361 量

  /* 视频播放页两颗动作按钮的手机档(2026-10-29, PL14): 与搜索页同一条规矩 --
     560 以下标签独占一行, 98px 归零. 本页只有 2 块 .sp-foot. */
  await EV(`document.querySelector('#spNav [data-sec="play"]').click()`);
  await sleep(900);
  const m7 = await EV(`(function(){
    var feet = document.querySelectorAll('#spPlayBody .sp-foot'), mls = [];
    for (var i = 0; i < feet.length; i++) { mls.push(getComputedStyle(feet[i]).marginLeft); }
    return JSON.stringify({ n: feet.length, mls: mls,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 });
  })()`);
  const msr2 = JSON.parse(m7 || '{}');
  ok(msr2.n === 2 && (msr2.mls || []).every(function(x){ return x === '0px'; }) && !msr2.overflowX,
    '手机: 视频播放页两颗动作按钮缩进归零(标签独占一行, 98px 不再适用)', m7);

  /* 运行日志动作行的手机档(2026-10-30, LG03/LG04 原意; 2026-11-12 全屏重做后改口径):
     560 以下标签独占一行, 98px 归零. 顺带真点一遍全屏: 361 下不许横向溢出, 且高度要
     明显高于常规档(52vh).
     ⚠ 全屏现在是**重画**(常规/全屏两套 DOM), 点了以后旧的 pre 引用已脱离文档, 量出来
       全是 0 -- 必须在点击之后重新 getElementById, 这是本轮踩到的假红来源. */
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(1500);
  const m8 = await EV(`(function(){
    var foot = document.querySelector('#spLogBody .sp-foot');
    var r = { ml: foot ? getComputedStyle(foot).marginLeft : '',
      overflow0: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
    document.querySelector('#spLogBody [data-a="lg-big"]').click();
    var preBig = document.getElementById('spLogText');
    r.overflow1 = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    r.hBig = preBig ? Math.round(preBig.getBoundingClientRect().height) : 0;
    r.wBig = preBig ? Math.round(preBig.getBoundingClientRect().width) : 0;
    document.querySelector('#spLogBody [data-a="lg-big"]').click();
    var preNorm = document.getElementById('spLogText');
    r.hNorm = preNorm ? Math.round(preNorm.getBoundingClientRect().height) : 0;
    return JSON.stringify(r);
  })()`);
  const mlg = JSON.parse(m8 || '{}');
  const m8x = await EV(`(function(){
    document.querySelector('#spLogBody [data-a="lg-big"]').click();
    var pre = document.getElementById('spLogText');
    var pr = pre.getBoundingClientRect();
    var r = { gL: Math.round(pr.left), gR: Math.round(innerWidth - pr.right),
      gB: Math.round(innerHeight - pr.bottom),
      barH: (function(){ var b = document.querySelector('#spLogBody .lg-bar');
        return b ? Math.round(b.getBoundingClientRect().height) : 0; })() };
    document.querySelector('#spLogBody [data-a="lg-big"]').click();   // 退出
    return JSON.stringify(r);
  })()`);
  const mg = JSON.parse(m8x || '{}');
  /* 空位(2026-11-12 新口径): 全屏层是 fixed, 文本区直接相对视口 -- 左右底应贴 0,
     顶留工具条高度. 旧版的"统一视觉 12"随旧实现一起作废(那是盖不住侧栏时的找平). */
  ok(Math.abs(mg.gL) <= 1 && Math.abs(mg.gR) <= 1 && Math.abs(mg.gB) <= 1 && mg.barH >= 36,
    '手机: 全屏态文本区左右底贴边(0 空位), 顶部留工具条', m8x);
  ok(mlg.ml === '0px' && mlg.overflow0 === false && mlg.overflow1 === false
    && mlg.hBig > mlg.hNorm + 60 && mlg.wBig >= 340,
    '手机: 动作行缩进归零, 全屏态无横向溢出且明显高于常规档', m8);

  /* 窄档 .. 菜单的键盘(2026-11-12): 菜单只在 560 以下出现, 键盘用户(平板外接键盘 / 小窗)
     以前点开后焦点不动, 方向键无效, Esc 收起了 aria-expanded 还停在 true. 钉四条行为.
     ⚠ 菜单第一项是"来源"分段控件的按钮(没有 data-a), 所以按**索引**判, 不要钉具体键名 --
       这是本轮写断言时踩到的假红. */
  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);   // 进全屏, 窄档才画出 .. 键
  await sleep(400);
  const mk0 = JSON.parse(await EV(`(function(){
    var btn=document.querySelector('#spLogBody [data-a="lg-more"]');
    var m=document.getElementById('lgMenu');
    return JSON.stringify({
      haspopup: btn?btn.getAttribute('aria-haspopup'):null,
      controls: btn?btn.getAttribute('aria-controls'):null,
      expanded: btn?btn.getAttribute('aria-expanded'):null,
      show: !!(m&&m.classList.contains('show')) });})()`) || '{}');
  ok(mk0.haspopup === 'true' && mk0.controls === 'lgMenu'
    && mk0.expanded === 'false' && mk0.show === false,
    '手机: .. 键带 aria-haspopup/controls, 初始 expanded=false 且菜单关着', JSON.stringify(mk0));

  await EV(`document.querySelector('#spLogBody [data-a="lg-more"]').click()`);
  await sleep(300);
  const mk1 = JSON.parse(await EV(`(function(){
    var m=document.getElementById('lgMenu');
    var items=menuItems(m,'button, input');
    return JSON.stringify({ show:m.classList.contains('show'),
      expanded:document.querySelector('#spLogBody [data-a="lg-more"]').getAttribute('aria-expanded'),
      idx:items.indexOf(document.activeElement), n:items.length });})()`) || '{}');
  ok(mk1.show === true && mk1.expanded === 'true' && mk1.idx === 0 && mk1.n > 1,
    '手机: 点 .. 开菜单, aria-expanded=true 且焦点落到第一项', JSON.stringify(mk1));

  await EV(`(function(){ var e=document.activeElement; e.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})); })()`);
  await sleep(200);
  const mk2 = JSON.parse(await EV(`(function(){
    var items=menuItems(document.getElementById('lgMenu'),'button, input');
    return JSON.stringify({ idx:items.indexOf(document.activeElement), n:items.length });})()`) || '{}');
  ok(mk2.idx === 1, '手机: 菜单里方向键下移一格', JSON.stringify(mk2));

  await EV(`(function(){ var e=document.activeElement; e.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); })()`);
  await sleep(250);
  const mk3 = JSON.parse(await EV(`(function(){
    var m=document.getElementById('lgMenu');
    var btn=document.querySelector('#spLogBody [data-a="lg-more"]');
    return JSON.stringify({ show:m.classList.contains('show'),
      expanded:btn.getAttribute('aria-expanded'),
      focusBack:document.activeElement===btn,
      stillBig:document.getElementById('setPage').classList.contains('logbig') });})()`) || '{}');
  ok(mk3.show === false && mk3.expanded === 'false' && mk3.focusBack === true
    && mk3.stillBig === true,
    '手机: Esc 收起菜单, expanded 复位, 焦点回 .. 键, 且没顺带退出全屏', JSON.stringify(mk3));

  await EV(`document.querySelector('#spLogBody [data-a="lg-more"]').click()`);
  await sleep(250);
  await EV(`document.body.click()`);
  await sleep(250);
  const mk4 = JSON.parse(await EV(`(function(){
    var m=document.getElementById('lgMenu');
    var btn=document.querySelector('#spLogBody [data-a="lg-more"]');
    return JSON.stringify({ show:m.classList.contains('show'),
      expanded:btn.getAttribute('aria-expanded') });})()`) || '{}');
  ok(mk4.show === false && mk4.expanded === 'false',
    '手机: 点外部收起并同步 aria-expanded(不留"读屏以为还开着")', JSON.stringify(mk4));

  /* 窄档工具条二次收敛(2026-11-12 点单, 样板 样张-窄档竖条隔离 D1):
     [重新载入] 与 [↓ 跟随] 常驻, 复制/下载/来源分段留菜单里; 退出键必须贴右;
     跟随是 role=switch 的按钮(不是勾选框), 开/关宽度必须一致 -- 若靠改内边距表达状态,
     点一下整排按钮会平移. */
  const nb = JSON.parse(await EV(`(function(){
    var bar=document.querySelector('#spLogBody .lg-bar');
    var vis=function(el){ return !!el && getComputedStyle(el).display!=='none' && el.offsetWidth>0; };
    var q=function(s){ return bar.querySelector(s); };
    var sw=q('.sp-sw'), exit=q('.lg-exit'), more=q('[data-a="lg-more"]');
    var br=bar.getBoundingClientRect(), er=exit.getBoundingClientRect();
    return JSON.stringify({
      reload: vis(q('[data-a="lg-reload"]')), sw: vis(sw),
      copy: vis(q('[data-a="lg-copy"]')), dl: vis(q('[data-a="lg-dl"]')), seg: vis(q('.lg-seg')),
      swRole: sw?sw.getAttribute('role'):'', swText: sw?sw.innerText.trim():'',
      swW: sw?Math.round(sw.getBoundingClientRect().width):0,
      swOn: sw?sw.getAttribute('aria-checked'):'',
      exitGap: Math.round(br.right-er.right),
      moreSvg: !!(more && more.querySelector('svg')), moreText: more?more.textContent.trim():'',
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 });})()`) || '{}');
  ok(nb.reload === true && nb.sw === true && nb.copy === false && nb.dl === false && nb.seg === false,
    '手机: 窄档常驻[重新载入]+[跟随], 复制/下载/来源收进菜单', JSON.stringify(nb));
  ok(nb.exitGap >= 4 && nb.exitGap <= 12,
    '手机: [退出全屏] 贴右(右缘距工具条 ' + nb.exitGap + 'px)', nb.exitGap);
  ok(nb.swRole === 'switch' && nb.swText === '跟随' && nb.swW >= 40,
    '手机: 跟随是 role=switch 的按钮(不再是勾选框)', JSON.stringify([nb.swRole, nb.swText, nb.swW]));
  ok(nb.moreSvg === true && nb.moreText === '',
    '手机: [⋮] 是 SVG 图标, 不再显示 ".." 文本', JSON.stringify([nb.moreSvg, nb.moreText]));
  ok(nb.overflowX === false, '手机: 四件并排不横向溢出', nb.overflowX);
  await EV(`document.querySelector('#spLogBody .sp-sw').click()`);
  await sleep(350);
  const nb2 = JSON.parse(await EV(`(function(){
    var sw=document.querySelector('#spLogBody .sp-sw');
    return JSON.stringify({ aria: sw.getAttribute('aria-checked'), follow: SP.log.follow,
      w: Math.round(sw.getBoundingClientRect().width) });})()`) || '{}');
  ok(nb2.aria !== nb.swOn && nb2.follow === (nb2.aria === 'true') && nb2.w === nb.swW,
    '手机: 点跟随 -> aria-checked 与 SP.log.follow 一起翻, 宽度不变(不推挤旁边)',
    JSON.stringify([nb.swOn, nb2]));
  await EV(`document.querySelector('#spLogBody .sp-sw').click()`);   // 还原状态
  await sleep(250);

  await EV(`document.querySelector('#spLogBody [data-a="lg-big"]').click()`);   // 退出, 不给后续用例留状态
  await sleep(300);

  /* 管理审计的手机档(2026-10-30, AU13; 2026-11-12 统一后改口径): 361 下全屏是 fixed
     整屏覆盖 -- 必须无横向溢出, 文本区真的变高, 并把 auditbig 类摘回去
     (它带 overflow:hidden, 残留会让别的页滚不动). */
  await EV(`document.querySelector('#spNav [data-sec="admin"]').click()`);
  await sleep(1400);
  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);
  await sleep(400);
  const m8a = await EV(`(function(){
    var box = document.getElementById('spAuditBox');
    var pre = document.getElementById('spAuditText');
    var bar = box.querySelector('.lg-bar');
    var br = box.getBoundingClientRect();
    return JSON.stringify({
      big: document.getElementById('setPage').classList.contains('auditbig'),
      h: Math.round(pre.getBoundingClientRect().height),
      boxTop: Math.round(br.top), boxH: Math.round(br.height), ih: innerHeight,
      barH: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
      gL: Math.round(br.left), gR: Math.round(innerWidth - br.right),
      gB: Math.round(innerHeight - br.bottom),
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 });
  })()`);
  const mau = JSON.parse(m8a || '{}');
  ok(mau.big === true && mau.overflowX === false && mau.h >= 320
    && mau.boxTop === 0 && Math.abs(mau.boxH - mau.ih) <= 1 && mau.barH >= 36
    && Math.abs(mau.gL) <= 1 && Math.abs(mau.gR) <= 1 && Math.abs(mau.gB) <= 1,
    '手机: 管理审计全屏整屏覆盖(0 空位 + 工具条)且无横向溢出', m8a);
  /* 手机: 分区标题行同时装"标题 + 一颗切换按钮"(2026-11-12).
     361 下 h2 早已降到 13px(105px 刚好放下 8 个字的标题), 再塞进 78px 的按钮,
     这一行是整页最挤的地方 -- 两样都不能被裁.
     面板摘要当晚撤掉后, 面板头这一层不再有 ellipsis 裁切的可能, 改为钉"没有 .acc-meta". */
  await EV(`(function(){ var b=document.querySelector('#spAuditBox .lg-exit'); if (b) b.click(); })()`);
  await sleep(500);
  const macc = JSON.parse(await EV(`(function(){
    var sechd=document.querySelector('#spAdmin .sp-sechd');
    var h2=sechd.querySelector('h2'), host=document.querySelector('#spAdmin .sp-acc-all');
    var btn=host?host.querySelector('button'):null;
    var sr=sechd.getBoundingClientRect(), br=btn?btn.getBoundingClientRect():null;
    return JSON.stringify({
      over:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      sechdOver:sechd.scrollWidth-sechd.clientWidth,
      h2cut:h2.scrollWidth>h2.clientWidth+1,
      btn:btn?btn.textContent:'(无)', btnInside:br?br.right<=sr.right+0.5:null,
      nMeta:document.querySelectorAll('.acc-meta').length });
  })()`) || '{}');
  ok(macc.over === 0 && macc.sechdOver === 0 && macc.h2cut === false && macc.nMeta === 0
    && macc.btnInside === true && /^全部(展开|收起)$/.test(macc.btn),
    '手机: 标题行装得下 标题+按钮 (不裁标题, 不横向溢出, 按钮在行内, 无摘要)', JSON.stringify(macc));
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);   // 切走: 放大类必须被摘掉
  await sleep(600);
  const m8b = JSON.parse(await EV(`JSON.stringify({
    cls: document.getElementById('setPage').classList.contains('auditbig'),
    ov: getComputedStyle(document.querySelector('.sp-main')).overflowY })`) || '{}');
  ok(m8b.cls === false && m8b.ov === 'auto',
    '手机: 离开管理员页后放大类摘掉, sp-main 滚动恢复(不然整页滚不动)', JSON.stringify(m8b));

  /* 添加浮层手机列表(2026-11-01 晚用户截图指认"封面过大 / 与分界线粘紧"):
     ① 尺寸钉死 36x36 -- 故意把尺寸档设成大号再量, 证明手机列表不跟桌面偏好走;
     ② 行内上下留白 8px -- .pk 那条桌面紧凑 padding:0 在手机上写回, 封面不再贴分界线.
     比例必须仍是 1:1(整站列表封面定案), 这条同时守住"别动比例". */
  await EV(`document.querySelector('#spNav [data-sec="folders"]').click()`);
  await sleep(900);
  await EV(`document.querySelector('#spFoldersAdd [data-a="add"]').click()`);
  await sleep(1300);
  await EV(`SP.viewHost='add'; spViewApply('list', 'l')`);
  await sleep(500);
  /* T-20261216-30: 隔离实例的 folders 没有盘符根, 浮层盘符层就没有 .joined 行 -> 下面 4 条量 '已加入' 样式的断言全报 no-row.
     这里只在客户端往 SP.cfg.folders 临时塞一个等于可见盘符路径的根 (服务端一个字节不写), 量完复原. */
  const addRootDrv = JSON.parse(await EV(`(function(){
    var d = (SP.add && SP.add.last && SP.add.last.dirs) || [];
    var pick = d.filter(function(x){ return x && x.drive; })[0];
    if (!pick) return JSON.stringify({ err: 'no-drive' });
    SP.__addSavedRoots = (SP.cfg.folders || []).slice();
    SP.cfg.folders = (SP.cfg.folders || []).concat([{ name: '(测试加入项) 系统盘', path: pick.path }]);
    spAddRender();
    return JSON.stringify({ path: pick.path });
  })()`));
  await sleep(300);
  const mAdd = await EV(`(function(){
    var r = document.querySelector('#spAddBody .sp-flist.pk .sp-frow');
    var rj = document.querySelector('#spAddBody .sp-flist.pk .sp-frow.joined');
    if (!r || !rj) return JSON.stringify({ err: 'no-row', any: !!r, joined: !!rj });
    var rb = r.getBoundingClientRect(), mb = r.querySelector('.mini').getBoundingClientRect();
    var jb = rj.querySelector('.jtag'), jj = jb && jb.getBoundingClientRect();
    return JSON.stringify({
      sz: document.getElementById('spAddOvl').dataset.sz,
      mini: Math.round(mb.width) + 'x' + Math.round(mb.height),
      gapTop: +(mb.top - rb.top).toFixed(1),
      gapBot: +(rb.bottom - mb.bottom).toFixed(1),
      rowH: Math.round(rb.height),
      /* 已加入签的垂直居中(2026-11-01 手机截图"没居中"): 上下留白差 <=1 才算中线 */
      jtagTop: jj ? +(jj.top - rj.getBoundingClientRect().top).toFixed(1) : null,
      jtagBot: jj ? +(rj.getBoundingClientRect().bottom - jj.bottom).toFixed(1) : null });
  })()`);
  const mA = JSON.parse(mAdd || '{}');
  ok(mA.sz === 'l' && mA.mini === '36x36'
    && mA.gapTop >= 8 && mA.gapTop <= 10.5 && Math.abs(mA.gapTop - mA.gapBot) <= 1.5
    && mA.rowH >= 44 && mA.rowH <= 60,
    '手机: 添加浮层列表封面钉 36x36(大号档下也不跟), 1:1 不变, 行内上下留白 >=8 且对称(不贴分界线)',
    mAdd);
  ok(mA.jtagTop !== null && Math.abs(mA.jtagTop - mA.jtagBot) <= 1.5,
    '手机: 列表行"已加入"签与两行文字中线对齐(上下留白差 <=1, 手机档 start 对齐的漏网)',
    'jtagTop=' + mA.jtagTop + ' jtagBot=' + mA.jtagBot);
  /* 手机多选态里"快速双击"不许进目录(2026-11-01 用户真机报的 bug):
     真机那一串是 click(选中) + click(取消) + 合成的 dblclick, 这里按同样顺序派发.
     断言: 层级不动(spAdd.path 原地) 且多选态还亮着(选中集没被一次误进入作废). */
  const mDbl = await EV(`(async function(){
    var r = document.querySelector('#spAddBody [data-acell]');
    if (!r) return JSON.stringify({ err: 'no-card' });
    spLpEnter();
    var want = r.dataset.acell, before = SP.add.path;
    r.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    r.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await new Promise(function(x){ setTimeout(x, 700); });
    var out = { before: before, want: want, after: SP.add.path,
      multi: SP.multi, touch: spInputTouch(), sel: SP.add.sel.length,
      ovlOpen: !document.getElementById('spAddOvl').hidden };
    spLpExit();
    return JSON.stringify(out);
  })()`);
  const mD = JSON.parse(mDbl || '{}');
  ok(mD.touch === true && mD.ovlOpen === true && mD.after === mD.before && mD.multi === true,
    '手机多选态: 快速双击(两次 click + 合成 dblclick)不进入目录, 多选态与选中集保持',
    mDbl);
  /* 多选态里勾选圈与"已加入"不重叠(2026-11-01 手机截图): 已加入的行圈被摘掉
     (选不了, 圈是假入口), 未加入的行圈照常 -- 且圈与签不在同一行时不可能压字. */
  const mPick = await EV(`(async function(){
    spLpEnter();
    await new Promise(function(x){ setTimeout(x, 300); });
    var rows = [].slice.call(document.querySelectorAll('#spAddBody .sp-flist.pk .sp-frow'));
    var joined = rows.filter(function(x){ return x.classList.contains('joined'); })[0];
    var plain = rows.filter(function(x){ return !x.classList.contains('joined'); })[0];
    var vis = function(el){
      if (!el) return null;
      var s = getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden';
    };
    var jb = joined && joined.querySelector('.jtag');
    var out = {
      joinedPick: joined ? vis(joined.querySelector('.sp-pick')) : null,
      plainPick: plain ? vis(plain.querySelector('.sp-pick')) : null,
      jtagStill: joined ? vis(jb) : null,
      joinedOp: joined ? +getComputedStyle(joined).opacity : null,
      plainOp: plain ? +getComputedStyle(plain).opacity : null };
    spLpExit();
    await new Promise(function(x){ setTimeout(x, 200); });
    /* 网格卡同样摘圈 + 压暗(压在 .sp-fcard 而不是 .sp-fcell 上, 别把边框一起灰掉) */
    SP.viewHost = 'add'; spViewApply('grid', 'm');
    await new Promise(function(x){ setTimeout(x, 500); });
    spLpEnter();
    await new Promise(function(x){ setTimeout(x, 300); });
    var cells = [].slice.call(document.querySelectorAll('#spAddBody .sp-fcell'));
    var cj = cells.filter(function(x){ return x.classList.contains('joined'); })[0];
    var cp = cells.filter(function(x){ return !x.classList.contains('joined'); })[0];
    out.gridJoinedPick = cj ? vis(cj.querySelector('.sp-pick')) : null;
    out.gridPlainPick = cp ? vis(cp.querySelector('.sp-pick')) : null;
    out.gridJoinedOp = cj ? +getComputedStyle(cj.querySelector('.sp-fcard')).opacity : null;
    spLpExit();
    return JSON.stringify(out);
  })()`);
  const mP = JSON.parse(mPick || '{}');
  ok(mP.joinedPick === false && mP.plainPick === true && mP.jtagStill === true,
    '手机多选态: 已加入行的勾选圈摘掉(选不了+会压字), 未加入行圈照常, "已加入"签保留',
    mPick);
  ok(mP.joinedOp === 0.65 && mP.plainOp === 1
    && mP.gridJoinedPick === false && mP.gridPlainPick === true && mP.gridJoinedOp === 0.65,
    '多选态: 已加入的格子在列表与网格里都摘圈并压到 .65(未选中的格子保持 1)',
    'row ' + mP.joinedOp + '/' + mP.plainOp + '  grid ' + mP.gridJoinedOp);
  await EV(`(function(){ if (SP.__addSavedRoots) { SP.cfg.folders = SP.__addSavedRoots; SP.__addSavedRoots = null; spRenderFolders(); } spAddRender(); })()`);
  await EV(`document.querySelector('#spAddOvl [data-aa="cancel"]').click()`);
  await sleep(400);
  ok(await EV('document.getElementById("spAddOvl").hidden'), '手机: 添加浮层量完已关(不挡后面的选择器段)');

  /* 目录选择器的手机档(2026-10-28 换壳定案): 网格 3 列(与添加浮层手机 2 列刻意不同,
     选目录要一眼扫多层), 打开浮层量列数. 92px minmax 在 337px 内容宽落 3 列.
     冻结态下同样补一份生效 sharp 路径, 保证 [选择目录] 按钮处于可点态. */
  await EV(`(function(){SP.thumb=SP.thumb||{};var it=Object.assign({},SP.thumb.imageThumbs||{},
    {sharpActive:'C:/Windows/sharp.exe'});SP.thumb.imageThumbs=it;spRenderThumb();
    var el=document.getElementById('spSharpPath'); if(el) el.value='C:\\\\Windows';})()`);
  await EV(`document.querySelector('#spThumbBody [data-a="sharp-pick"]').click()`);
  await sleep(2200);
  const m5 = await EV(`(function(){
    var g=document.querySelector('#spPickList .sp-fgrid');
    if(!g) return JSON.stringify({grid:false,hidden:document.getElementById('spPick').hidden,
      view:DIR.view,size:DIR.size,path:DIR.path,
      html:(document.getElementById('spPickList').innerHTML||'').slice(0,180)});
    var cells=g.querySelectorAll(':scope > .sp-fcell');
    var tops={};
    for(var i=0;i<cells.length;i++){ tops[Math.round(cells[i].getBoundingClientRect().top)]=1; }
    return JSON.stringify({grid:true, cols:cells.length>=2 ? Math.round(g.clientWidth/(cells[0].getBoundingClientRect().width+1)) : 1, rows:Object.keys(tops).length, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1});
  })()`);
  const mpk = JSON.parse(m5 || '{}');
  ok(mpk.grid === true && mpk.cols === 3 && mpk.rows >= 1 && !mpk.overflowX,
    '手机: 选择器网格 3 列(92px 档)且无横向溢出', m5);
  await EV(`document.getElementById("spPickCancel").click()`);
  await sleep(400);

  // 手机仍然读到配置(读接口放行), 但管理操作应当被拒 -> 这一段只看"提示文案在不在"
  /* ---------------- 全局兜底(纯静态, 不用浏览器) ----------------
     按容器对账只能看到**这次渲染出来**的动作; 某个条件分支下的按钮如果没渲染, 就查不到.
     这一条把所有 data-a="字面量" 全捞出来, 要求至少有一个处理器认它(或者有专门的
     [data-a=...] 选择器, 比如退出登录那颗是单独挂的监听).
     零误报: 只要它出现在任何一个 a === 'x' / startsWith 前缀 / [data-a="x"] 选择器里就算接上了. */
  const LITERAL = [...new Set([...HTML_SRC.matchAll(/data-a="([a-z0-9-]+)"/g)].map((m) => m[1]))];
  const coveredAnywhere = (x) => Object.keys(BOUND).some((k) => coversAct(coverOf(BOUND[k]), x))
    || HTML_SRC.indexOf('[data-a="' + x + '"]') >= 0;
  const orphanAll = LITERAL.filter((x) => !coveredAnywhere(x));
  ok(orphanAll.length === 0, '全部页面: 没有"渲染出来却没人接"的动作名(' + LITERAL.length + ' 个)',
    '没人接: ' + orphanAll.join(', '));

  /* 选目录换壳(2026-10-28, 样板 mockup-pick.html)的源码级钉子: 行为断言在上面浏览器段,
     这几条钉"字面必须还在" -- 防止重构顺手改掉文案 / 历史拦截 / 根段文案 / 偏好键. */
  ok(HTML_SRC.indexOf("o.files ? '选择文件' : '选择文件夹'") >= 0,
    '选择器: 主按钮文案随模式分档(选择文件/选择文件夹)');
  ok(HTML_SRC.indexOf("spFrame({ pickovl: 1, spWho: 'pick' })") >= 0,
    '选择器: 开浮层压本体条目(返回键由浮层接, 2026-11-01 历史栈重构)');
  ok(HTML_SRC.indexOf("label: '🏠 此电脑', path: ''") >= 0
    && HTML_SRC.indexOf("const segs = [{ label: '🏠 此电脑', path: '' }];") >= 0,
    '面包屑根段 🏠 此电脑 在选择器与添加浮层两处都在');
  ok(HTML_SRC.indexOf("sessionStorage.removeItem('fb-sp-pick')") >= 0,
    '选择器: 关窗撤驻留打点 fb-sp-pick');
  ok(HTML_SRC.indexOf("spAddPref('fb-sp-pick-view'") >= 0
    && HTML_SRC.indexOf("spAddPref('fb-sp-pick-size', ['s', 'm', 'l'], 's')") >= 0,
    '选择器: 视图偏好独立键(默认 网格+小号)');
  /* 字幕预览的源码级钉子(2026-11-02): 视频层必须是 cover. Chromium 合成视频层在
     非整数倍缩放下最后 1 列不画满, contain + background:#000 会在视频右缘露出一条
     1px 纯黑竖线(亮场景下扎眼). 素材 480x360 与 CSS aspect-ratio 4/3 比例锁死相等,
     cover 与 contain 几何只差亚像素, 字幕包围盒实测逐像素一致 -- 改 cover 无副作用.
     ⚠ 若换了非 4:3 素材, cover 会裁画面, 那时要重新权衡(见 index.html 里那段注释). */
  ok(/\.sp-prev video\{[^}]*object-fit:cover/.test(CSS_SRC)
    && !/\.sp-prev video\{[^}]*object-fit:contain/.test(CSS_SRC),
    '字幕样式: 预览视频 object-fit 是 cover(消右缘 1px 黑线, 回退 contain 会复发)');
  /* 圆角的源码级钉子(2026-11-02): 预览圆角必须走 clip-path, 不许回 border-radius.
     <video> 挂 border-radius 时 GPU 合成的视频层在四个圆角画黑色杂弧(亮场景全可见,
     headless 复现不了), clip-path 绘制期裁剪不走那条合成路径. 摘掉钉子 = 黑角复发. */
  ok(/\.sp-prev video\{[^}]*clip-path:inset\(0 round 10px\)/.test(CSS_SRC)
    && !/\.sp-prev video\{[^}]*border-radius/.test(CSS_SRC),
    '字幕样式: 预览圆角走 clip-path(视频层 border-radius 会画黑角, 回退即复发)');
  /* 历史栈错位自愈的钉子: browse/add/pick 三棵树进层都是"push 一条层记录",
     从深层返回后画面层与当前历史条目可能对不上, 不核对就 push, 过期条目会永久
     留在栈里(真机表现: 从 2夹 返回却回到 1夹). 三处进层函数必须先 spGoSync
     把当前条目转正成画面层; 少一处, 那棵树就带同样的病. */
  ok((HTML_SRC.match(/spGoSync\(/g) || []).length >= 4
    && /function spBrowseGo\(p\) \{\s*if \(SP\.browse\) spGoSync\('browse', SP\.browse\.path\);/.test(HTML_SRC)
    && /function spPickGo\(p\) \{\s*spGoSync\('pick', DIR\.path\);/.test(HTML_SRC)
    && /function spAddGo\(p\) \{\s*if \(SP\.add\) spGoSync\('add', SP\.add\.path\);/.test(HTML_SRC),
    '历史栈: browse/add/pick 三处进层函数都有错位自愈守卫(spGoSync)');
  /* 选择器种子祖先链的钉子(2026-11-03, 用户真机报: 开在 .thumbcache 按返回一步跳到
     "此电脑"): spPickDir 开窗只压本体条目, 种子层没有自己的层条目 -- 返回直接钉回
     根层, 祖先全部跳过. 修法 = 开窗
     时把种子路径的祖先链浅->深铺成真实层条目(spPushTrail), 返回沿原路逐级上走,
     与手动导航同构. 收栈上限同步钉 40 -- 深链 + 用户再往里走, 本体之上一二十条很
     平常, 旧值 12 会让关窗收栈半路撂挑子. */
  ok(/const seedRaw = o\.path \|\| o\.root \|\| '';/.test(HTML_SRC)
    && /if \(!spPushTrail\('pick', base, seedRaw\)\) spPushTrail\('pick', '', seedRaw\);/.test(HTML_SRC),
    '历史栈: 选择器开窗带种子路径必须铺祖先链(返回逐级上走, 不许一步跳根层)');
  ok(/spClosing = \{ kind: kind, left: 40 \}/.test(HTML_SRC),
    '历史栈: 收栈 runaway 上限 40(种子祖先链占余量, 12 会半路撂挑子)');
  /* 向上跳 = 静默回跳的钉子(2026-11-03 第三轮, 用户真机报: [↑] 两级后按返回回到
     cache 而不是 Local): 旧写法向上跳用 spFrameReplace 原地改写当前条目, 链上留下
     重复条目, 返回键撞到旧重复就"回放旧路". 修法 = 向上跳改 spJumpUp(back 循环回
     祖先条目, 不增不减), popstate 里命中即放行渲染; 三棵树(spPickJump/spAddJump/
     spBrowseJump)必须都改, 少一棵那棵树的返回键就还在回放. 路径框深跳与浏览树深
     起点必须铺满中间层(spPushTrail), 否则链下不是纯祖先链, 回跳和返回都会穿帮. */
  ok(/function spJumpUp\(who, k, dir\)/.test(HTML_SRC)
    && /if \(spTrailing\) \{/.test(HTML_SRC)
    && /return spJumpUp\('pick', cur\.split\('\/'\)\.length - nxt\.split\('\/'\)\.length, p\);/.test(HTML_SRC)
    && /return spJumpUp\('add', cur\.split\('\/'\)\.length - nxt\.split\('\/'\)\.length, p\);/.test(HTML_SRC)
    && /return spJumpUp\('browse', cur\.split\('\/'\)\.length - nxt\.split\('\/'\)\.length, p\);/.test(HTML_SRC),
    '历史栈: 三棵树向上跳必须走 spJumpUp 静默回跳(不许原地改写留重复条目)');
  ok(/spPushTrail\('pick', DIR\.path, p\)/.test(HTML_SRC)
    && /if \(spPushTrail\('browse', f\.path, bStart\)\) SP\.browse\.trail = true;/.test(HTML_SRC),
    '历史栈: 路径框深跳与浏览树深起点必须铺满中间层(spPushTrail)');
  /* 手机档选择器网格(2026-12-13 修).
     这条断言从 2026-12-11 (b7df7fc, 卡片尺寸模型 T) 起一直是红的, 而当时没发现:
     那次把规则从 repeat(auto-fill,minmax(92px,1fr)) 改成 repeat(auto-fill,92px)
     并加了一行 justify-content:center, 但提交里没带 test/setcheck.mjs, 于是断言还在
     找那条单行的旧串. 两边**都已提交**, 所以 git status 看不见, 不是谁的工作区没保存.
     为什么那次必须改: T 模型的核心就是"列宽固定 + 余量居中留白", 1fr 会把余量摊给列,
     列数阶跃时卡片暴涨(容器 620 时最大跳变 139px). 所以这条断言该钉的正是
     "固定列宽 + 居中"这两件事, 而不是旧串.
     ⚠ 用正则而不是 indexOf: 规则现在是两行(justify-content 折到下一行), indexOf
       要求逐字含换行与缩进, 改一次缩进就红, 而那与"网格是不是 3 列"无关.
     ⚠ 必须带 #spPick 前缀: 全库有三条 .sp-fgrid 规则(2634 基础 / 4347 两列 / 4355 本条),
       不带前缀会命中错的那条, 断言就变成"有网格"这种恒真判据. */
  ok(/#spPick \.sp-fgrid\{grid-template-columns:repeat\(auto-fill,92px\);gap:8px;\s*\n?\s*justify-content:center\}/
    .test(CSS_SRC),
    '选择器: 手机网格 92px 固定列宽 + 余量居中(T 模型, 不再是 1fr)');
  /* 引导提示条(#spAddCoach)的字面钉子(2026-11-03): 教"点按进入/长按选中"的触屏 coach
     mark, 方案 A(原 Coach-Mark-引导提示条-制作方法.md, 所在 docs/ 目录已于 2026-11 归档丢失). 四组各防一种退化:
     骨架删了 -> 手势回到无人教; CSS 删了 -> 布局破; 计数基建删了 -> 误触一次永久沉默;
     spPermAsk lv 丢了 -> 不可逆动作没确认. hintCounted 重置必须两处都在(spLpFire 与
     spLpEnter), 少一处那个入口的多选会话不重新起算. */
  ok(/<div class="sp-coach" id="spAddCoach" hidden role="note">/.test(HTML_SRC)
    && /<span class="t">点按进入 长按选中<\/span>/.test(HTML_SRC)
    && /data-aa="coachoff">不再显示<\/button>/.test(HTML_SRC)
    && /data-aa="coachok">知道<\/button>/.test(HTML_SRC),
    '引导条: 骨架在添加浮层(文案/两颗按钮/hidden 默认收起)');
  ok(/\.sp-coach\{display:flex;align-items:center;gap:8px;flex-wrap:wrap;/.test(CSS_SRC)
    && /\.sp-coach\[hidden\]\{display:none\}/.test(CSS_SRC)
    && /\.sp-coach \.sp-btn\{flex:0 0 auto;min-height:36px/.test(CSS_SRC),
    '引导条: CSS 单行布局 + wrap 兜底 + 36px 触屏热区');
  ok(/const SP_COACH_KEY = 'fb-sp-add-hint';/.test(HTML_SRC)
    && /const SP_COACH_NEED = 2;/.test(HTML_SRC)
    && /spCoachUse\(\);       \/\/ 引导条的"有效使用"记账/.test(HTML_SRC)
    && (HTML_SRC.match(/SP\.hintCounted = false;/g) || []).length >= 2,
    '引导条: 计数基建(满 2 自动已读 + commit 挂点 + 两个多选入口重置会话)');
  ok(/function spCoachOff\(\)/.test(HTML_SRC)
    && /'不再显示', 1\)/.test(HTML_SRC)
    && /spAddCoachSync\(\);   \/\/ 引导条: 开窗即判定/.test(HTML_SRC)
    && /spAddCoachSync\(\);   \/\/ 驻留恢复不走 spAddOpen/.test(HTML_SRC),
    '引导条: [不再显示]走 1 档确认 + 开窗/驻留恢复两处都挂 sync');
  /* 方案 C 硬规矩 #3 的钉子(2026-11-03 真机钓出): 长按/连选抬手后浏览器补发合成
     click, 必须在委托第一行吞掉. 分区(spOnFolders)一直有, 添加浮层接入多选时漏搬 --
     真机实测: 长按选中一格, 抬手瞬间合成 click 落在同一格, spAddPick 多选分支把它
     又切换掉, "选中"当场变"没选". 两处委托(分区 + 浮层)少一处, 那个宿主的长按多选
     就是坏的. 新 touchstart 会清零窗口(spLpOnStart), 抬手后的真点击不受影响. */
  ok((HTML_SRC.match(/SP\.lp\.suppressUntil && Date\.now\(\) < SP\.lp\.suppressUntil/g) || []).length >= 2,
    '方案C: 分区与添加浮层两处委托第一行都吞合成 click(浮层漏吞则长按选中抬手即被翻掉)');
  /* 设置页抽离后的架构钉子(2026-11-03): 设置页是独立文档(/settings, server.js
     serveSettings 组装), 主页历史栈里不再有设置页条目 -- 刷新/返回都是浏览器原生
     语义. 旧"换壳 + 驻留播种 + 次数闸"补丁(2026-11-03 真机定性那轮)整体退役:
     跨文档返回死按钮的根源是"同一文档里刷新 + 无激活压条目", 独立文档后该场景
     结构性不存在. 这组钉子钉住新架构的柱子:
       1) SET_DOC 页面模式常量(data-page="settings" 才为 true);
       2) SET_DOC boot 只做分区还原 + 开页(主页那套驻留判定整体删除);
       3) 主页深链 #set 换到 /settings; 唯一入口 spGoSettings = 真实导航;
       4) 换壳脚本 / 次数闸(fb-sp-reflash / fb-sp-ritn)字面消失. */
  ok(/const SET_DOC = !!\(document\.body && document\.body\.dataset\.page === 'settings'\);/.test(HTML_SRC)
    && /if \(SET_DOC\) \{/.test(HTML_SRC)
    && /spApplySec\(SP\.sec\);\s*\n\s*openSetPage\(null, true\);/.test(HTML_SRC)
    && /if \(wantSet\) \{ location\.replace\('\/settings'\); return; \}/.test(HTML_SRC)
    && /function spGoSettings\(sec\)/.test(HTML_SRC)
    && /location\.assign\('\/settings'\);/.test(HTML_SRC)
    && HTML_SRC.indexOf('fb-sp-reflash') < 0
    && HTML_SRC.indexOf('fb-sp-ritn') < 0,
    '抽离: 设置页独立文档架构(SET_DOC boot + spGoSettings 入口 + 换壳/次数闸退役)');
  /* SETDOM 提取完整性钉子(2026-11-03 用户报"设置页 [🔳 查看] 失效"): serveSettings
     按 SP:SETDOM 标记区间组装设置文档, 任何"设置页要用"的静态 DOM 都必须在标记**内**.
     #spViewMenu 原来放在标记外, 组装时被当主页 DOM 切掉, spViewMenuOpen 的空守卫
     静默退出 -- 按钮点了没反应, 零报错, 静态检查与冒烟都没拦住. 这里钉住:
       1) #spViewMenu 的元素定义必须落在 SP:SETDOM 与 /SP:SETDOM 之间;
       2) serveSettings 必须从标记注释之后切(不能从 <div id="setPage" 切). */
  {
    const SRV = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    const ma = HTML_SRC.indexOf('<!-- SP:SETDOM');
    const mb = HTML_SRC.indexOf('<!-- /SP:SETDOM');
    const vi = HTML_SRC.indexOf('id="spViewMenu"');
    ok(ma >= 0 && mb > ma && vi > ma && vi < mb
      && /tpl\.indexOf\('-->', markA\)/.test(SRV)
      && /const markA = tpl\.indexOf\('<!-- SP:SETDOM'\);/.test(SRV),
      '抽离: #spViewMenu 在 SETDOM 标记内 + serveSettings 按标记区间切(否则设置页查看菜单整体消失)');
  }
  /* 树内页面[返回]的退出钉子(2026-11-03 用户报"树内点左上角返回变白屏"):
     closeSetPage 的老写法是"先摘 #setPage 的 .show, 再 history.back() 一次". 在独立文档
     的树里, 当前条目是层条目, 一次 back 只退一级(同一文档) -- 页面已经藏起来了, 就成了
     白屏. 修法: SET_DOC 且非 popstate 进来时, 先把整段退出交给 spExitOn 的步进退栈,
     一路退到 boot 条目(state 为 null)再跨文档回主页; popstate 里 spExitOn 的判定必须
     排在 spClosing 之前(途中不渲染). 这组钉子钉住这两处, 防重构把顺序改回去. */
  /* 2026-11-09 改钉新实现: 页内[返回]不再走 spExitOn 步进退栈, 而是"清打点 + 一次
     location.replace('/')". 这条要同时钉三件事, 少一件就守不住:
       (a) 那个分支里确实是一步 replace;
       (b) 全文**不许**再出现 `spExitOn = true`(旧实现靠它驱动, 一加回来就是老路);
       (c) popstate 里的消费分支还留着, 且仍排在 spClosing 之前(死分支保留不删,
           见 closeSetPage 上方那段注释 -- 删它要连这条断言一起改). */
  ok(/if \(SET_DOC && !fromHistory\) \{[\s\S]{0,4000}?location\.replace\('\/'\)/.test(HTML_SRC)
    && !/spExitOn = true;/.test(HTML_SRC)
    && /if \(spExitOn\) \{/.test(HTML_SRC)
    && HTML_SRC.indexOf('if (spExitOn) {') < HTML_SRC.indexOf('if (spClosing) {'),
    '设置页: 页内[返回]一步 replace 回主页(不读历史链/不进状态机; spExitOn 死分支保留)');
  ok(/else if \(!spOpen\(\)\) history\.replaceState\(null, '', url\);/.test(HTML_SRC),
    '驻留: 设置页开着时 load() 跳过转正(否则 set 条目被改成首页条目, 栈错序)');
  /* 底层媒体挂起(2026-11-03 建议项): 设置页能从灯箱点进来(#setPage.night), 底下的
     视频/音频还在解码 -- 开页挂起关页还回, 手机上省的是实打实的电. 只挂"本来就在
     放"的(手动暂停过的不替用户续播), 别误伤设置页自己的 startSpPreview 预览. */
  ok(/function spHoldUnderMedia\(\)/.test(HTML_SRC)
    && /function spUnholdUnderMedia\(\)/.test(HTML_SRC)
    && /spHoldUnderMedia\(\);   \/\/ 灯箱里还在放的媒体挂起/.test(HTML_SRC)
    && /spUnholdUnderMedia\(\);   \/\/ 开页时挂起的灯箱媒体还回去/.test(HTML_SRC),
    '媒体: 设置页开着时挂起灯箱底层媒体, 关页恢复(只挂播放中的, 不动预览)');
  /* 历史栈纪律钉子: "设置页开着时不做任何异步写历史栈"此前只活在注释和守卫里.
     这里把纪律钉死: 开/关设置页两个函数体内**零**直接 history 写调用, 栈写入必须走
     spFrame/spFrameReplace 咽喉(带 id / 唯一 hash). 谁往里加直接写, 这条就红. */
  {
    const a = HTML_SRC.indexOf('function openSetPage');
    const b = HTML_SRC.indexOf('const spBackBtn', a);
    const body = b > a ? HTML_SRC.slice(a, b) : '';
    ok(body && !/history\.(pushState|replaceState)/.test(body),
      '纪律: openSetPage/closeSetPage 函数体内零直接 history 写(写栈只许走 spFrame 一族咽喉)');
  }
  /* 引导条行为腿: 环境是桌面(pointer), 强制 touch 跑完再恢复. 浮层骨架在设置页
     容器里, 必须先 openSetPage -> folders 分区再开浮层 -- 首页上容器 display:none,
     直接 spAddOpen 会得到"DOM 可见但零尺寸"的假浮层(Temp 探针踩过, 量高全是 0). */
  await EV('openSetPage(document.body); document.querySelector(\'#spNav [data-sec="folders"]\').click(); SP.inputMode = "touch"; localStorage.removeItem("fb-sp-add-hint"); 1');
  await sleep(400);
  await EV('spAddOpen()');
  await sleep(600);
  ok(await EV('!document.getElementById("spAddOvl").hidden && !document.getElementById("spAddCoach").hidden'),
    '引导条: 触屏开添加浮层 -> 提示条出现');
  const cl = JSON.parse(await EV('(function(){var c=document.getElementById("spAddCoach"),t=c.querySelector(".t"),b=c.querySelector(".sp-btn");return JSON.stringify({h:c.offsetHeight,same:Math.abs(t.getBoundingClientRect().top-b.getBoundingClientRect().top)<10});})()'));
  ok(cl.same && cl.h >= 40 && cl.h <= 56,
    '引导条: 单行同行 + 高度预算(实测 ' + cl.h + 'px, 超 56 该重做)');
  await EV('document.querySelector("#spAddCoach .sp-btn[data-aa=coachok]").click(); 1');
  await sleep(200);
  ok(await EV('document.getElementById("spAddCoach").hidden'), '引导条: [知道]收起本次');
  await EV('spAddClose(); spAddOpen()');
  await sleep(600);
  ok(await EV('!document.getElementById("spAddCoach").hidden'), '引导条: 重开再现(知道不记状态)');
  await EV('SP.multi = true; SP.hintCounted = false; SP.add.sel = ["\\\\coach-leg"]; spSelCommit(); 1');
  await sleep(200);
  ok(await EV('spCoachState().n === 1 && !document.getElementById("spAddCoach").hidden'),
    '引导条: 首次有效使用计 1 仍显示(挡单次误触)');
  await EV('SP.multi = true; SP.hintCounted = false; SP.add.sel = ["\\\\coach-leg2"]; spSelCommit(); 1');
  await sleep(200);
  ok(await EV('spCoachState().n === 2 && document.getElementById("spAddCoach").hidden'),
    '引导条: 满 2 次自动收起');
  await EV('localStorage.setItem("fb-sp-add-hint", \'{"n":0,"off":0}\'); SP.add.sel = []; SP.hintCounted = false; spSelCommit(); 1');
  ok(await EV('spCoachState().n === 0'), '引导条: 没选中条目的会话不计(误触判据)');
  await EV('spAddCoachSync(); spCoachOff(); 1');
  await sleep(500);
  ok(await EV('!document.getElementById("spAsk").hidden'), '引导条: [不再显示]弹 1 档确认');
  await EV('document.getElementById("spAskOk").click(); 1');
  await sleep(400);
  ok(await EV('spCoachState().off === 1 && document.getElementById("spAddCoach").hidden'),
    '引导条: 确认后永久关闭');
  await EV('spAddClose(); SP.inputMode = "pointer"; localStorage.removeItem("fb-sp-add-hint"); 1');
  await sleep(300);

  /* 设置页独立文档腿(2026-11-03 抽离): 真实跨文档导航 /settings -> SET_DOC boot 开页
     -> #spBack 原生返回主页. 上面所有行为腿跑在主页文档里(同一套设置函数, 经
     openSetPage 内嵌打开); 这条腿钉的是"导航边界"本身: 组装页能 boot, 入口导航
     能往返. ⚠ 不能直接 navigate 到 /settings 来测返回 -- 直接打开时上一条历史
     是 about:blank, 返回落到那里是浏览器标准行为, 不是 bug(Temp 探针踩过). */
  await cmd('Page.navigate', { url: BASE.replace(/\/$/, '') + '/settings' });
  await sleep(2500);
  await freezeSync();
  ok(await EV('document.body.dataset.page === "settings"'
    + ' && document.getElementById("setPage").classList.contains("show")'
    + ' && document.querySelectorAll("#spNav button[data-sec]").length === 9'
    + ' && !!document.querySelector(\'#spNav button[aria-current="true"]\')'),
    '独立文档: /settings 组装页 boot 即开(SET_DOC + show + 九分区 + 当前分区高亮)');
/* ---- 拆出的 [Sharp] 独立面板 (2026-11-13 用户点单) ----
   单独放末尾: 不碰前面各分区探针的注入顺序, 自己点分区, 自己注入, 自己还原.
   判据全部走 DOM 与 localStorage, 不读 SP.acc(切分区会被置 null, 拿它当证据会假红). */
{
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(900);
  const tkRaw = await EV(`(function(){
    var b = document.getElementById('spThumbBody');
    var orig = SP.thumb;
    var out = {};
    out.titles = [].map.call(b.querySelectorAll('.acc > .hd > span'),
      function(s){ return s.textContent.trim(); }).filter(Boolean);
    var img = b.querySelector('.acc[data-acc="img"]');
    var sh = b.querySelector('.acc[data-acc="sharp"]');
    out.imgNoPath = img ? !img.querySelector('#spSharpPath') : null;
    out.sharpHasPath = sh ? !!sh.querySelector('#spSharpPath') : null;
    out.sharpBtns = sh ? sh.querySelectorAll('[data-a="sharp-pick"],[data-a="sharp-save"],[data-a="sharp-reset"]').length : -1;
    var probe = function(active, err){
      var t = JSON.parse(JSON.stringify(orig));
      t.imageThumbs = t.imageThumbs || {};
      t.imageThumbs.sharpActive = active;
      t.imageThumbs.sharpError = err;
      SP.thumb = t;
      spRenderThumb();
      var p = b.querySelector('.acc[data-acc="sharp"]');
      var im = b.querySelector('.acc[data-acc="img"]');
      var w = p ? p.querySelector('.sp-warn') : null;
      var cs = w ? getComputedStyle(w) : null;
      return { warn: !!(p && p.classList.contains('acc-warn')),
        errTxt: w ? w.textContent : '',
        errInImg: !!(im && im.querySelector('.sp-warn')),
        sub: p ? ((p.querySelector('.sp-sub') || {}).textContent || '') : '',
        /* 移动端模拟器 361 档实测(2026-11-13): 长诊断串含无空格绝对路径, 不加
           overflow-wrap:anywhere 时 scrollWidth 341 > clientWidth 297, 右侧 44px
           被 .acc 的 overflow:hidden 裁掉. 这里钉住折行规则与"不裁"两件事. */
        wrap: cs ? cs.overflowWrap : '',
        sw: w ? w.scrollWidth : 0, cw: w ? w.clientWidth : 0 };
    };
    out.bad = probe('', '找不到 sharp(已试:default(MODULE_NOT_FOUND) bundled:D:/fake(MODULE_NOT_FOUND))');
    out.good = probe('D:/fake/node_modules/sharp', '');
    SP.thumb = orig;
    spRenderThumb();
    return JSON.stringify(out);
  })()`);
  const tk = JSON.parse(tkRaw || '{}');
  ok(JSON.stringify(tk.titles) === JSON.stringify(['文件夹封面', '图片封面', 'Sharp', '浏览图源', '视频封面']),
    '拆面板: 封面图分区五块依次是 文件夹封面 / 图片封面 / Sharp / 浏览图源 / 视频封面',
    JSON.stringify(tk.titles));
  ok(tk.imgNoPath === true && tk.sharpHasPath === true && tk.sharpBtns === 3,
    '拆面板: Sharp 位置整块(路径框 + 选目录/保存/恢复默认)搬进 [Sharp], [图片封面] 不再持有',
    JSON.stringify([tk.imgNoPath, tk.sharpHasPath, tk.sharpBtns]));
  ok(tk.bad && tk.bad.warn === true && /MODULE_NOT_FOUND/.test(tk.bad.errTxt || '')
    && tk.bad.errInImg === false && /未生效/.test(tk.bad.sub || '')
    && !/都试过了/.test(tk.bad.sub || ''),
    '拆面板: 找不到 sharp 时挂告警三角, 长诊断在 [Sharp] 内, 来源短句去重为"未生效"',
    JSON.stringify(tk.bad));
  ok(tk.good && tk.good.warn === false && tk.good.errTxt === '' && tk.good.errInImg === false,
    '拆面板: sharp 生效时不挂三角, 无长诊断, [图片封面] 也不残留警示',
    JSON.stringify(tk.good));
  ok(tk.bad && tk.bad.wrap === 'anywhere' && tk.bad.sw <= tk.bad.cw,
    '拆面板: 长诊断串走 anywhere 折行, 不被 .acc 的 overflow:hidden 裁掉',
    JSON.stringify([tk.bad && tk.bad.wrap, tk.bad && tk.bad.sw, tk.bad && tk.bad.cw]));

  /* 新面板必须一起吃折叠驻留: 收起 sharp -> 落盘 -> 切走切回仍收起.
     SP_ACC_GROUPS 漏加 key 的话, 这一步会直接红(切回来又自己张开了). */
  await EV(`(function(){ try { localStorage.removeItem('fb-sp-acc'); } catch(_) {} })()`);
  await EV(`document.querySelector('#spThumbBody .acc[data-acc="sharp"] .hd').click()`);
  await sleep(200);
  const accA = JSON.parse(await EV(`JSON.stringify({
    store: (function(){ try { return localStorage.getItem('fb-sp-acc'); } catch(_) { return 'ERR'; } })(),
    open: document.querySelector('#spThumbBody .acc[data-acc="sharp"]').classList.contains('open') })`) || '{}');
  ok(accA.open === false && /"sharp":false/.test(accA.store || ''),
    '拆面板: 收起 [Sharp] 即写进 fb-sp-acc, 与其余 19 块同一份记录',
    JSON.stringify(accA));
  await EV(`document.querySelector('#spNav [data-sec="log"]').click()`);
  await sleep(700);
  await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
  await sleep(1200);
  const accB = JSON.parse(await EV(`JSON.stringify({
    open: !!document.querySelector('#spThumbBody .acc[data-acc="sharp"]')
      && document.querySelector('#spThumbBody .acc[data-acc="sharp"]').classList.contains('open') })`) || '{}');
  ok(accB.open === false, '拆面板: [Sharp] 切走再切回仍收起(没被漏出驻留名单)', JSON.stringify(accB));
/* A 项: 预览框的边框色(2026-11-14 用户定案 S2). 两主题各一条 + 一条源码钉子.
   为什么比"颜色相等"而不是"对比度 >= N": 全仓测试没有任何对比度计算(contrast / luminance
   在 test/*.mjs 里零命中), 要新写 WCAG 相对亮度函数, 还得先定"页面底色"取 body 还是
   .sp-main(取错就整条白算). 而改动的本意就是"把 --line 换成 --fg3", 颜色相等是最忠实的
   断言; 对比度是结果指标(暗 4.21 / 亮 2.74), 留在计划 §8 的人工核对里. */
await EV(`document.querySelector('#spNav [data-sec="cue"]').click()`);
await sleep(700);
const prevBd = JSON.parse(await EV(`(function(){
  var v = document.querySelector('#spCue .sp-prev video');
  if (!v) return JSON.stringify({ found: false });
  var root = document.documentElement, prev = root.dataset.theme;
  var probe = document.createElement('span');
  document.body.appendChild(probe);
  var pick = function(th){
    root.dataset.theme = th;
    probe.style.color = 'var(--fg3)';
    var fg3 = getComputedStyle(probe).color;
    probe.style.color = 'var(--line)';
    var line = getComputedStyle(probe).color;
    return { bd: getComputedStyle(v).borderTopColor, fg3: fg3, line: line };
  };
  var dark = pick('dark'), light = pick('light');
  root.dataset.theme = prev || 'light';
  probe.parentNode.removeChild(probe);
  return JSON.stringify({ found: true, dark: dark, light: light });
})()`));
ok(prevBd.found === true, '字幕样式: 切到该分区后找得到预览 video',
  JSON.stringify(prevBd).slice(0, 160));
ok(prevBd.dark && prevBd.dark.bd === prevBd.dark.fg3 && prevBd.dark.bd !== prevBd.dark.line,
  '字幕样式: 暗色下预览框边框 = --fg3(不再等于 --line)', JSON.stringify(prevBd.dark));
ok(prevBd.light && prevBd.light.bd === prevBd.light.fg3 && prevBd.light.bd !== prevBd.light.line,
  '字幕样式: 亮色下预览框边框 = --fg3(两主题都改)', JSON.stringify(prevBd.light));
ok(/\.sp-prev video\{[^}]*border:1px solid var\(--fg3\)/.test(CSS_SRC)
  && !/\.sp-prev video\{[^}]*border:1px solid var\(--line\)/.test(CSS_SRC),
  '字幕样式: 边框色的源码钉子(回退到 --line 即复发)');
/* 场景按钮浮层(2026-11-14 方案甲): 暗场景下浮层底与画面只差 1.03:1, 加一圈固定半透明白边.
   同 A 项用探针比颜色, 不写 WCAG 亮度函数. */
const scenesBd = JSON.parse(await EV(`(function(){
  var s = document.querySelector('#spCue .sp-scenes');
  if (!s) return JSON.stringify({ found: false });
  var root = document.documentElement, prev = root.dataset.theme;
  var probe = document.createElement('span');
  probe.style.borderTopStyle = 'solid';
  probe.style.borderTopColor = 'rgba(255,255,255,.2)';
  document.body.appendChild(probe);
  var want = getComputedStyle(probe).borderTopColor;
  var pick = function(th){
    root.dataset.theme = th;
    var cs = getComputedStyle(s);
    return { bd: cs.borderTopColor, w: cs.borderTopWidth, style: cs.borderTopStyle };
  };
  var dark = pick('dark'), light = pick('light');
  root.dataset.theme = prev || 'light';
  probe.parentNode.removeChild(probe);
  return JSON.stringify({ found: true, want: want, dark: dark, light: light });
})()`));
ok(scenesBd.found === true && scenesBd.dark && scenesBd.light
  && scenesBd.dark.bd === scenesBd.want && scenesBd.light.bd === scenesBd.want
  && scenesBd.dark.w === '1px' && scenesBd.light.w === '1px'
  && scenesBd.dark.style === 'solid' && scenesBd.light.style === 'solid',
  '字幕样式: 场景浮层两主题都有 1px 半透明白边(暗场景不再糊进画面)',
  JSON.stringify(scenesBd));
ok(/\.sp-scenes\{[^}]*border:1px solid rgba\(255,255,255,\.2\)/.test(CSS_SRC),
  '字幕样式: 场景浮层边框的源码钉子(改回无边框即复发)', '');
/* 预览资源缺失提示(2026-11-14 定案: 乙 胶囊 + XL + 微亮底).
   宿主资源齐全, 缺失态用合成 video.error 注入(不真删文件), 成功态用 loadedmetadata 注入;
   两者都走产品里那两个真实监听器, 不直接调 spShowMissing, 免得测了个白盒函数. */
const missProbe = JSON.parse(await EV(`(function(){
  var box = document.getElementById('spMissing');
  var v = document.querySelector('#spCue .sp-prev video');
  var prev = document.querySelector('#spCue .sp-prev');
  if (!box || !v || !prev) return JSON.stringify({ found: false });
  var r0 = prev.getBoundingClientRect();
  var before = { w: r0.width, h: r0.height, on: box.classList.contains('on') };
  v.dispatchEvent(new Event('error'));
  var t = box.querySelector('.txt'), cs = getComputedStyle(t), bs = getComputedStyle(box);
  var shown = { on: box.classList.contains('on'), aria: box.getAttribute('aria-hidden'),
    text: t.textContent, display: bs.display, pe: bs.pointerEvents,
    fs: cs.fontSize, padT: cs.paddingTop, padL: cs.paddingLeft,
    bg: cs.backgroundColor, bd: cs.borderTopColor, color: cs.color,
    w: prev.getBoundingClientRect().width, h: prev.getBoundingClientRect().height };
  v.dispatchEvent(new Event('loadedmetadata'));
  var hidden = { on: box.classList.contains('on'), aria: box.getAttribute('aria-hidden') };
  return JSON.stringify({ found: true, before: before, shown: shown, hidden: hidden });
})()`) || '{}');
ok(missProbe.found === true, '预览资源缺失: 找得到提示节点与预览 video',
  JSON.stringify(missProbe).slice(0, 160));
ok(missProbe.shown && missProbe.shown.on === true && missProbe.shown.aria === 'false'
  && missProbe.shown.display === 'flex' && missProbe.shown.text === '预览资源缺失',
  '预览资源缺失: video.error 后提示亮起且文案精确', JSON.stringify(missProbe.shown));
ok(missProbe.shown && missProbe.shown.pe === 'none',
  '预览资源缺失: 叠层 pointer-events:none(不挡场景按钮)', JSON.stringify(missProbe.shown));
ok(missProbe.shown && missProbe.shown.fs === '15px'
  && missProbe.shown.padT === '15px' && missProbe.shown.padL === '28px',
  '预览资源缺失: XL 档字号 15px / padding 15 28', JSON.stringify(missProbe.shown));
ok(missProbe.before && missProbe.shown && missProbe.before.w === missProbe.shown.w
  && missProbe.before.h === missProbe.shown.h,
  '预览资源缺失: 亮起前后预览框几何不变', JSON.stringify(missProbe.before));
ok(missProbe.hidden && missProbe.hidden.on === false && missProbe.hidden.aria === 'true',
  '预览资源缺失: loadedmetadata 后提示撤掉(正常态绝不闪现)', JSON.stringify(missProbe.hidden));
/* 定案要点: 颜色写死, 不随明暗主题跳色(这层压在恒为 #000 的 video 上).
   同 A 项用探针比颜色, 不硬编码 computed 的字符串格式. */
const missTheme = JSON.parse(await EV(`(function(){
  var t = document.querySelector('#spMissing .txt');
  var root = document.documentElement, prevTheme = root.dataset.theme;
  var probe = document.createElement('span');
  probe.style.color = 'rgba(255,255,255,.72)';
  probe.style.backgroundColor = 'rgba(36,44,56,.96)';
  probe.style.borderTopStyle = 'solid';
  probe.style.borderTopColor = 'rgba(255,255,255,.32)';
  document.body.appendChild(probe);
  var want = { color: getComputedStyle(probe).color, bg: getComputedStyle(probe).backgroundColor,
    bd: getComputedStyle(probe).borderTopColor };
  var pick = function(th){ root.dataset.theme = th; var c = getComputedStyle(t);
    return { color: c.color, bg: c.backgroundColor, bd: c.borderTopColor }; };
  var dark = pick('dark'), light = pick('light');
  root.dataset.theme = prevTheme || 'light';
  probe.parentNode.removeChild(probe);
  return JSON.stringify({ want: want, dark: dark, light: light });
})()`) || '{}');
ok(missTheme.dark && missTheme.light
  && missTheme.dark.color === missTheme.want.color && missTheme.light.color === missTheme.want.color
  && missTheme.dark.bg === missTheme.want.bg && missTheme.light.bg === missTheme.want.bg
  && missTheme.dark.bd === missTheme.want.bd && missTheme.light.bd === missTheme.want.bd,
  '预览资源缺失: 文字/微亮底/边框两主题都写死不跳色', JSON.stringify(missTheme));
/* 361 窄档: 单行不折行, 不压右上角场景浮层, 不溢出预览框; 测完立刻还原桌面视口. */
await setView(361, 794, 1, false, null);
await sleep(250);
const missNarrow = JSON.parse(await EV(`(function(){
  var box = document.getElementById('spMissing');
  var t = box.querySelector('.txt');
  /* 上一段用 loadedmetadata 把提示撤掉了, 这里要先重新亮起, 否则量到的是
     display:none 的全 0 矩形: rects=0 会红, 而 overlap/inBox 反而会假绿. */
  var v = document.querySelector('#spCue .sp-prev video');
  if (v) v.dispatchEvent(new Event('error'));
  var visible = box.classList.contains('on') && getComputedStyle(box).display !== 'none';
  var b = box.getBoundingClientRect(), tr = t.getBoundingClientRect();
  var sc = document.querySelector('#spCue .sp-scenes').getBoundingClientRect();
  var overlap = !(tr.right < sc.left || tr.left > sc.right || tr.bottom < sc.top || tr.top > sc.bottom);
  var out = { visible: visible, nowrap: getComputedStyle(t).whiteSpace, rects: t.getClientRects().length,
    overlap: overlap, inBox: tr.left >= b.left - 1 && tr.right <= b.right + 1,
    w: b.width, h: tr.height };
  if (v) v.dispatchEvent(new Event('loadedmetadata'));
  return JSON.stringify(out);
})()`) || '{}');
await setView(1280, 900, 1, false, null);
await sleep(200);
ok(missNarrow.visible === true && missNarrow.w > 0 && missNarrow.h > 0,
  '预览资源缺失: 361 窄档测量前提是提示真的可见(防全 0 假通过)', JSON.stringify(missNarrow));
ok(missNarrow.visible === true && missNarrow.nowrap === 'nowrap' && missNarrow.rects === 1,
  '预览资源缺失: 361 窄档单行不折行', JSON.stringify(missNarrow));
ok(missNarrow.visible === true && missNarrow.overlap === false && missNarrow.inBox === true,
  '预览资源缺失: 361 窄档不与场景浮层重叠且不溢出预览框', JSON.stringify(missNarrow));
ok(/\.sp-missing\{[^}]*position:absolute;inset:0/.test(CSS_SRC)
  && /\.sp-missing\{[^}]*pointer-events:none/.test(CSS_SRC)
  && /\.sp-missing\.on\{display:flex\}/.test(CSS_SRC),
  '预览资源缺失: 叠层不进文档流 + on 才显示的源码钉子');
ok(/\.sp-missing \.txt\{[^}]*font-size:15px/.test(CSS_SRC)
  && /\.sp-missing \.txt\{[^}]*background:rgba\(36,44,56,\.96\)/.test(CSS_SRC),
  '预览资源缺失: XL + 微亮底定案值的源码钉子');
ok(/id="spMissing"/.test(HTML_SRC)
  && /spPrev\.addEventListener\('error', \(\) => spShowMissing\(true\)\)/.test(HTML_SRC)
  && /spPrev\.addEventListener\('loadedmetadata', \(\) => spShowMissing\(false\)\)/.test(HTML_SRC)
  && /if \(spPrev\.error\) spShowMissing\(true\);/.test(HTML_SRC),
  '预览资源缺失: error/loadedmetadata 监听与竞态兜底的源码钉子');

/* 计划 B 顺位 1 (2026-11-14): 界面破折号 / 双空格间隔号 / 重置禁词 / 07:17 定案保留.
   只钉界面串, 注释里的同形串按 §3 不动. */
{
  /* 计划 B 顺位 1 的破折号对账(2026-11-14). 2026-11-18 无锚点文案重写把其中 5 对
     对应的整句换掉了(logRaw / chanCtl / kickOthers / 明文 HTTP / perms), 它们的 old 串已不在位,
     new 串也随重写改变, 因此从这组移除; 新文案由下面 11.4 那组静态断言逐句钉住.
     只保留仍有效的 4 对. */
  const oldDash = [
    '已退回内置索引 -- 内置索引可能偏旧',
    "badges.length ? ' -- ' + badges",
    "'没找到 -- 环境变量 / PATH",
    "+ ' -- 整块盘可读.</span>'",
  ];
  const newDash = [
    '已退回内置索引; 内置索引可能偏旧',
    "badges.length ? '; ' + badges",
    "'没找到: 环境变量 / PATH",
    "+ '; 整块盘可读.</span>'",
  ];
  ok(oldDash.every((x) => HTML_SRC.indexOf(x) < 0) && newDash.every((x) => HTML_SRC.indexOf(x) >= 0),
    '计划B 顺位1: 界面破折号对账(2026-11-18 移除 5 对已被整句重写的条目, 保留 4 对)',
    JSON.stringify({ left: oldDash.filter((x) => HTML_SRC.includes(x)),
      missing: newDash.filter((x) => !HTML_SRC.includes(x)) }));
}
/* 2026-11-18 会话说明与八项文案重写: 逐句钉住新文案在位, 旧锚点片段不在位. */
{
  const NEW_TEXT = [
    '列表仅显示当前会话. 查看全部在线会话需要[当前会话]项目,查看权限.',
    '当前页面使用明文', '同一网段的其他设备',
    '未找到与自定义封面名称匹配', '仅 sharp 引擎支持生成',
    /* Q3 四细分 (2026-12-14): 保留期说明从"当前保留期"改成"各自保留期" --
       四类各有一份, "当前"说不清是哪一类. 后半句"视频缓存按最后一次播放"是新增的,
       它是 Q3 §6.7 那条"写错了不报错"的语义, 必须留在界面上. */
    '距上次访问超过各自保留期的缓存文件', '原始媒体文件不受影响',
    '视频缓存按最后一次播放',
    '远程管理员会话达到空闲超时或最长登录时限后自动退出.<br>',
    '关闭时, 新登录的远程会话不会因这两项时限自动退出.<br>',
    '该设置从下一次登录起生效, 不追溯修改已登录会话的时限.',
    '远程管理员会话在设定的空闲时长内未执行任何操作时',
    '远程管理员会话自登录时刻起',
    '高权限项已开启', '服务器本机管理通道仍是最后的恢复通道',
    '通过该通道可以撤销这些权限并恢复配置', '具体动作可能无法追溯',
  ];
  const OLD_TEXT = [
    '你只能看到自己的会话', '本机免密登录仍是最后的恢复通道', '该入口',
    '本机能力', '提权已开 <b>', '名称未匹配时, 用第一张图片',
    '只有 sharp 引擎能生成', '没有任何管理操作就退出', '从登录那一刻算起',
  ];
  ok(NEW_TEXT.every((x) => HTML_SRC.indexOf(x) >= 0)
    && OLD_TEXT.every((x) => HTML_SRC.indexOf(x) < 0),
    '2026-11-18 文案重写: 新句全在位 + 旧锚点片段全清',
    JSON.stringify({ missing: NEW_TEXT.filter((x) => HTML_SRC.indexOf(x) < 0),
      left: OLD_TEXT.filter((x) => HTML_SRC.indexOf(x) >= 0) }));
}
ok(HTML_SRC.indexOf("'  ·  '") < 0 && UTIL_SRC.indexOf("'  ·  '") < 0
  && HTML_SRC.indexOf("' · 点这里可取消'") >= 0
  && (HTML_SRC.indexOf("' · 共 '") >= 0 || UTIL_SRC.indexOf("' · 共 '") >= 0),
  '计划B 顺位1: 双空格间隔号 2 处归一为单空格', '');
ok(!/title="重置本分区/.test(HTML_SRC)
  && !/title="恢复本分区默认: 清空多选, 回到清单"/.test(HTML_SRC),
  '计划B 顺位1: title 去掉重置禁词(恢复本分区默认那条已移除)', '');
ok(/okText: okText \|\| '确认'/.test(HTML_SRC)
  && (HTML_SRC.match(/okText: okText \|\| '确定'/g) || []).length === 1
  && /id="spAskOk"[^>]*>确定</.test(HTML_SRC),
  '计划B 顺位1: 保留 07:17 定案(spPermAsk 确认 / spAsk 确定)', '');
ok(/folders\.json 损坏, 文件夹列表已停用\. 请在设置页的"共享文件夹"中保存一次以修复/.test(HTML_SRC)
  && /users\.json 损坏, 已拒绝所有访问\. 请在设置页的"用户与账号"中重新保存/.test(HTML_SRC),
  '计划B 顺位1: 前端兜底黄条文案已与 server.js 同步', '');
/* 计划B 顺位3 (B3): 开发者词清出界面. 注释里的同形串按 §3 保留, 所以只钉界面串原文,
   不用全文 grep -- 源码里 "解不了" / "兜底" 在注释里还有多处 (TS_FAIL_HTML 上方说明 /
   forceRemux 那段 / evFallbackNote / PowerShell 等). */
ok(HTML_SRC.indexOf('浏览器也解不了这个 TS 视频') < 0
  && HTML_SRC.indexOf('浏览器无法播放这个 TS 视频') >= 0
  && HTML_SRC.indexOf('这台浏览器解不了这个文件的编码,要重编码一遍才能放') < 0
  && HTML_SRC.indexOf('这台浏览器解不了这个文件的编码,服务端重编码也没能成功.') < 0
  && HTML_SRC.indexOf('这台浏览器不支持这个文件的编码, 需要重编码一遍才能播放') >= 0
  && HTML_SRC.indexOf('浏览器不支持这条音轨的编码') >= 0,
  '计划B 顺位3: 解不了 已改 无法播放 / 不支持(界面串, 注释不动)', '');
ok(HTML_SRC.indexOf('(兜底: 未找到 sharp)') < 0
  && HTML_SRC.indexOf('(回退: 未找到 sharp)') >= 0
  && HTML_SRC.indexOf("'程序目录(兜底)'") < 0 && UTIL_SRC.indexOf("'程序目录(兜底)'") < 0
  && (HTML_SRC.indexOf("'程序目录(回退)'") >= 0 || UTIL_SRC.indexOf("'程序目录(回退)'") >= 0)
  && !/系统自带或兜底期间不可选/.test(HTML_SRC)
  && !/就没有内置索引兜底/.test(HTML_SRC),
  '计划B 顺位3: 兜底 已按术语表改 回退 / 可用', '');
ok(/未找到与自定义封面名称匹配/.test(HTML_SRC)
  && /探测未匹配时会回退到系统自带的那一套/.test(HTML_SRC)
  && HTML_SRC.indexOf('名称没命中时') < 0,
  '计划B 顺位3: 命中 已改 匹配', '');
ok(/仅 sharp 引擎支持生成/.test(HTML_SRC)
  && HTML_SRC.indexOf('引擎能出') < 0
  && HTML_SRC.indexOf('只有 sharp 引擎能生成') < 0
  /* T-20261218-01: 越界文案统一由 SP_NUM_SPECS 生成; 此处钉旧硬编码退场且提醒文案仍不说 MB 数. */
  && !/请填 1~100 的整数, 已恢复原值/.test(HTML_SRC)
  && HTML_SRC.indexOf('MB 数') < 0
  && /spNumCheck\(b\.value, SP_NUM_SPECS\.browseMB\)/.test(HTML_SRC),
  '计划B 顺位3: 能出 改 生成 / MB 数 改 数字; browse 文案接入统一规格', '');
/* 批D (2026-11-22) 输出格式状态锁文案纠正: 文案单点定义 + 权限锁优先 + 公共助手不扩散.
   静态扫源码, 与上面的运行时三态断言互补. */
{
  const whyHits = (HTML_SRC.match(/webp 仅 sharp 引擎支持生成/g) || []).length;
  const shortHits = (HTML_SRC.match(/仅 sharp 引擎支持生成/g) || []).length;
  const toastLit = HTML_SRC.indexOf("toast('webp 仅 sharp 引擎支持生成')") >= 0;
  const constDef = /const FMT_WHY = 'webp 仅 sharp 引擎支持生成'/.test(HTML_SRC);
  const fmtWhy = /dis: \['webp'\], disWhy: FMT_WHY/.test(HTML_SRC);
  const segBranch = /opt\.disWhy \? \{ lock: opt\.disWhy, noTitle: true \} : opt/.test(HTML_SRC);
  const needDenyFirst = /needDeny \? \{ lock: opt\.lock, lockDeny: true \}/.test(HTML_SRC);
  const segLockCalls = (HTML_SRC.match(/spSegLockAttrs\(/g) || []).length;
  ok(whyHits === 1 && shortHits === 2 && constDef && !toastLit,
    '批D 文案单点: 完整句只在常量定义一处, 短句两处(常量+说明文字), 处理器不写字面 toast',
    JSON.stringify({ whyHits, shortHits, constDef, toastLit }));
  ok(fmtWhy && segBranch && needDenyFirst,
    '批D 分锁结构: disWhy 走状态锁, needDeny 权限锁仍在优先分支',
    JSON.stringify({ fmtWhy, segBranch, needDenyFirst }));
  /* 调用点数 (2026-12-14 四细分之后): 4 处.
       spSeg 内部两个分支 (needDeny / disWhy)  2
       缓存页卡里的拨杆                         1
       缓存页卡里的 [日|月] 分段                 1
     旧的四颗 chip 与两颗旧分段各带一处, 撤掉后净增 0.
     这条断言的本意是"公共助手不扩散", 所以是**上界**而不是等式 --
     以后再加调用点就该红, 逼人回来想一遍"是不是又复制了一份锁逻辑". */
  ok(segLockCalls <= 4,
    '批D 公共助手不扩散: spSegLockAttrs 调用点不超过 4, 本体未增分支',
    JSON.stringify({ segLockCalls }));
}
/* 批A (2026-11-22) 掩码框居中 + 遮挡态静默: 两条居中钩子并列, 静默开关同构, 旧文案归零. */
{
  const pairRule = CSS_SRC.indexOf('.sp-linerow .grow .sp-in.num[data-sk],\n  .sp-linerow .grow .sp-in.num.sp-ttl-mask{text-align:center}') >= 0;
  const maskHook = (CSS_SRC.match(/\.sp-in\.num\.sp-ttl-mask\{text-align:center\}/g) || []).length;
  const rightBase = (CSS_SRC.match(/\.sp-in\.num\{width:74px;flex:0 0 auto;text-align:right/g) || []).length;
  const silentCalls = (HTML_SRC.match(/spNumLock\('', '', 'sp-in num sp-ttl-mask', true, true\)/g) || []).length;
  const numLockCalls = (HTML_SRC.match(/spNumLock\(/g) || []).length;
  const sig = HTML_SRC.indexOf('function spNumLock(reason, detail, extraClass, noTitle, lockSilent)') >= 0;
  const legacyWord = HTML_SRC.indexOf('档位' + '不用') < 0;
  const reasonGone = HTML_SRC.indexOf('时不问 ' + 'Everything, 这一项不生效') < 0
    && HTML_SRC.indexOf('时不建索引, ' + '这一项不生效') < 0;
  ok(pairRule && maskHook === 1 && rightBase === 1,
    '批A 居中钩子: data-sk 与 sp-ttl-mask 并列一条声明, 基础 right 仍只有一条',
    JSON.stringify({ pairRule, maskHook, rightBase }));
  ok(silentCalls === 2 && numLockCalls === 7 && sig,
    '批A 静默开关: 签名用 lockSilent, 只有两个遮挡调用点同时传 noTitle/lockSilent 为 true',
    JSON.stringify({ silentCalls, numLockCalls, sig }));
  ok(legacyWord && reasonGone,
    '批A 移除无遗留: 旧 toast 短词与两句原因文案在源码里归零',
    JSON.stringify({ legacyWord, reasonGone }));
}
/* 批B (2026-11-22) 共享词元 + 菜单单点: 词元一处定义, 助手只读入参, 隐藏态菜单含可见用户. */
{
  const constDef = HTML_SRC.indexOf("const EXC_WORD = { both: '隐藏·规则', hidden: '已隐藏' };") >= 0;
  const bothLit = (HTML_SRC.match(/'隐藏·规则'/g) || []).length;
  const hiddenLit = (HTML_SRC.match(/'已隐藏'/g) || []).length;
  const menuBranch = HTML_SRC.indexOf("[item('hereperm', '可见用户'), item('unhideone', '取消隐藏')].join('')") >= 0;
  const badgeText = HTML_SRC.indexOf('function spOvBadgeText(cnt, hidN, mode)') >= 0;
  const excShort = HTML_SRC.indexOf('function spExcShort(hidden, nRule)') >= 0;
  const noCfgRead = !/function spOvBadgeText[\s\S]{0,700}SP\.cfg/.test(HTML_SRC)
    && !/function spExcShort[\s\S]{0,300}SP\.cfg/.test(HTML_SRC);
  ok(constDef && bothLit === 1 && hiddenLit === 2 && badgeText && excShort && noCfgRead,
    '批B 共享词元: 双状态词只在 EXC_WORD 定义, 已隐藏另一处是静态状态签, 两个助手不读配置',
    JSON.stringify({ constDef, bothLit, hiddenLit, badgeText, excShort, noCfgRead }));
  ok(menuBranch,
    '批B 菜单单点: 隐藏态身份组含可见用户且排在取消隐藏之前',
    JSON.stringify({ menuBranch }));
}
/* 批C (2026-11-22) 服务端身份拆分 + 前端两档弱化: 静态钉住改动形态. */
{
  const SRV_C = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const split = SRV_C.indexOf('const isSys = isSysDirName(d.name);') >= 0
    && SRV_C.indexOf('const hideSys = getBrowseOpts().hideSystem && isSys;') >= 0
    && SRV_C.indexOf('if (isSys) cell.sys = true;') >= 0;
  const oldGone = SRV_C.indexOf('const sys = getBrowseOpts().hideSystem && isSysDirName(d.name);') < 0;
  const oldRowCss = HTML_SRC.indexOf('.sp-fcell.sysonly .sp-fcard,.sp-frow.sysonly{border-style:dashed}') < 0;
  const cssGrid = CSS_SRC.indexOf('.sp-fcell.sysonly .sp-fcard{border-style:dashed}') >= 0;
  const cssNmDashedGone = CSS_SRC.indexOf('.sp-frow.sysonly .nm{outline:1px dashed var(--line);outline-offset:3px;border-radius:6px}') < 0;
  const sysTagDashed = CSS_SRC.indexOf('.sp-frow .tag.sys{background:transparent;border-style:dashed') >= 0;
  const syshidKept = CSS_SRC.indexOf('.sp-fcell.syshid .sp-fcard{border-style:dashed}') >= 0;
  const map = (HTML_SRC.match(/spHideSystem\(\) \? 'syshid' : 'sysonly'/g) || []).length;
  ok(split && oldGone && oldRowCss && cssGrid && cssNmDashedGone && sysTagDashed && syshidKept && map === 2,
    '批C+E1 再收口: 服务端拆 isSys/hideSys, 前端两处 syshid/sysonly, 网格虚线在卡片, 列表无虚线, 系统角标虚线保留',
    JSON.stringify({ split, oldGone, oldRowCss, cssGrid, cssNmDashedGone, sysTagDashed, syshidKept, map }));
}
/* E2 (2026-11-22) 快捷控件二次点击清同行选中: 静态钉住 owner 归属与触摸态收尾形态.
   不变量查自洽, 不枚举组合. */
{
  const ownerWrite = (HTML_SRC.match(/menu\.dataset\.owner = path \? \('p:' \+ path\) : \('i:' \+ i\);/g) || []).length;
  const ownerRule = "b.dataset.path ? ('p:' + b.dataset.path) : ('i:' + b.dataset.i)";
  const ownerCalc = HTML_SRC.indexOf(ownerRule) >= 0;
  const touchGate = HTML_SRC.indexOf('if (spInputTouch() && open && open.dataset.owner === owner)') >= 0;
  const toggleGuard = HTML_SRC.indexOf('if (p && c.st.sel.indexOf(p) >= 0) spSelToggle(p);') >= 0;
  const ctxSource = HTML_SRC.indexOf('const c = spSelCtx();') >= 0;
  const closeCall = HTML_SRC.indexOf('spOvMenuClose();') >= 0;
  /* 全局关闭函数不得含选中态读写: 取函数体, 查 SP.sel / .sel 两个特征都不出现. */
  const closeBody = (HTML_SRC.match(/function spOvMenuClose\(\) \{[\s\S]*?\n\}/) || [''])[0];
  const closeClean = closeBody.indexOf('SP.sel') < 0 && closeBody.indexOf('.sel') < 0;
  /* 收尾分支不得直接增删 .sel class. */
  const noDirectClass = HTML_SRC.indexOf("classList.remove('sel')") < 0
    && HTML_SRC.indexOf("classList.add('sel')") < 0;
  ok(ownerWrite === 1 && ownerCalc && touchGate && toggleGuard && ctxSource && closeCall,
    'E2 二次点击收尾: owner 写入单点, 两处规则同构, 触摸判据 + 索引检查 + spSelToggle 闭合',
    JSON.stringify({ ownerWrite, ownerCalc, touchGate, toggleGuard, ctxSource, closeCall }));
  ok(closeClean && noDirectClass,
    'E2 单一来源: spOvMenuClose 不碰选中态, 收尾不直接增删 .sel class',
    JSON.stringify({ closeClean, noDirectClass }));
  /* E2 清高亮(2026-11-23): 两条 hover 规则都用 :not(.sp-hovclear) 收窄;
     二次击挂类, 第一击摘类, pointer 切回清类三处都在; 同时最多一行带类(先清全场). */
  const hovCssRow = CSS_SRC.indexOf('.sp-frow[data-a]:not(.sp-hovclear):hover') >= 0;
  const hovCssTag = CSS_SRC.indexOf('.sp-frow:not(.sp-hovclear) .ops .tag:hover') >= 0;
  const hovAdd = HTML_SRC.indexOf("classList.add('sp-hovclear')") >= 0;
  const hovClearAll = (HTML_SRC.match(/classList\.remove\('sp-hovclear'\)/g) || []).length;
  const hovPointer = HTML_SRC.indexOf('spLpDetach();') >= 0
    && HTML_SRC.indexOf("querySelectorAll('.sp-hovclear').forEach(function(x){x.classList.remove('sp-hovclear')})") >= 0;
  ok(hovCssRow && hovCssTag && hovAdd && hovClearAll >= 2 && hovPointer,
    'E2 清高亮: hover 两规则 :not(sp-hovclear), 二次击挂类, 第一击/pointer 两处清类, 全场先清',
    JSON.stringify({ hovCssRow, hovCssTag, hovAdd, hovClearAll, hovPointer }));
}
/* 计划B 顺位4 (B2): 空态口径 暂无 + 名词 / 尚未 + 动词. 只钉界面串原文,
   失败原因句 (如 ffmpeg 没有可用的重编码档) 不算空态, 不在本批. */
ok(HTML_SRC.indexOf("'没有匹配的项目'") < 0
  && HTML_SRC.indexOf("'暂无匹配项'") >= 0
  && HTML_SRC.indexOf('还没有添加任何文件夹') < 0
  && HTML_SRC.indexOf('尚未添加任何文件夹') >= 0
  && HTML_SRC.indexOf('这些文件夹里没有可显示的内容') < 0
  && HTML_SRC.indexOf('当前列表里没有匹配') < 0,
  '计划B 顺位4: 首页空态改 暂无 / 尚未', '');
ok(HTML_SRC.indexOf('>还没有文件夹<') < 0
  && HTML_SRC.indexOf('>暂无文件夹<') >= 0
  && HTML_SRC.indexOf('>还没有账号<') < 0
  && HTML_SRC.indexOf('>暂无账号<') >= 0
  && HTML_SRC.indexOf('目前暂无账户') < 0,
  '计划B 顺位4: 文件夹 / 账号空态统一 暂无', '');
ok(HTML_SRC.indexOf('(还没有这个日志文件)') < 0
  && HTML_SRC.indexOf('(暂无日志文件)') >= 0
  && HTML_SRC.indexOf('(还没有审计记录)') < 0
  && HTML_SRC.indexOf('(暂无审计记录)') >= 0
  && HTML_SRC.indexOf('>还没有清理过<') < 0
  && HTML_SRC.indexOf('>尚未清理<') >= 0,
  '计划B 顺位4: 日志 / 审计 / 清理空态改 暂无 / 尚未', '');
ok(HTML_SRC.indexOf("'没有可用的'") < 0
  && HTML_SRC.indexOf("'暂无可用'") >= 0
  && HTML_SRC.indexOf('<span class="src">没有索引</span>') < 0
  && HTML_SRC.indexOf('<span class="src">暂无索引</span>') >= 0
  && HTML_SRC.indexOf("sp-empty\">现在没有远程管理员登录.") < 0
  && HTML_SRC.indexOf("sp-empty\">暂无远程管理员登录.") >= 0,
  '计划B 顺位4: 可用 / 索引 / 远程登录空态改 暂无', '');
/* 计划B 顺位5 (B4): 术语表落地 -- 数据库 -> 索引, 临时文件 -> 缓存, 引擎档 -> 引擎档位.
   注释里的同形串按 §3 保留, 所以同样只钉界面串原文. */
ok(HTML_SRC.indexOf('数据库未加载') < 0
  && HTML_SRC.indexOf('Everything 索引未加载') >= 0
  && HTML_SRC.indexOf("'索引未加载'") >= 0,
  '计划B 顺位5: 数据库 改 索引(术语表唯一用词)', '');
ok(HTML_SRC.indexOf('个任务 · 临时文件写完') < 0
  && HTML_SRC.indexOf('>未完成的临时文件 ') < 0
  && HTML_SRC.indexOf('个临时文件会被跳过') < 0
  && HTML_SRC.indexOf('个未完成的临时文件 (') < 0
  && HTML_SRC.indexOf('未完成的缓存') >= 0,
  '计划B 顺位5: 临时文件 改 缓存(术语表唯一用词)', '');
ok(HTML_SRC.indexOf('引擎档不在这个面板') < 0
  && HTML_SRC.indexOf('引擎档位不在这个面板, 保持不动') >= 0,
  '计划B 顺位5: 引擎档 改 引擎档位(术语表 档位)', '');

await EV(`document.querySelector('#spNav [data-sec="thumb"]').click()`);
await sleep(500);
  await EV(`(function(){
    try { localStorage.removeItem('fb-sp-acc'); } catch(_) {}
    var b = document.querySelector('#spThumbBody .sp-acc-all button');
    if (b) b.click();
  })()`);
  await sleep(200);
}

  await EV('document.getElementById("spBack").click(); 1');
  await sleep(3000);
  ok(await EV('location.pathname === "/" && !!document.getElementById("main")'),
    '独立文档: #spBack 原生跨文档返回主页');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2000);
  await freezeSync();

  /* ---------- 议题八: 浮层焦点 (2026-11-15) ----------
     为什么这三条非加不可: 这个 bug 从上线起一直没人报, 因为整套回归只钉了"打开时焦点是哪个元素"
     (上面那条 askFocus), 没有一条钉"焦点会不会跑出浮层""关掉会不会还给触发元素". 三件各测一个失效面:
       A Tab 循环   -- 走完最后一个可聚焦元素必须回到第一个, 不许顺着 DOM 走到被遮住的主页面;
       B 关闭还焦点 -- 点[取消] 与按 Esc 两条路都要回到打开它的那颗按钮;
       C 打开即入   -- 选择文件夹与添加文件夹打开时焦点必须在浮层内
                      (改前一个是 BODY, 一个停在背后页面的卡片上, 键盘用户根本进不去).
     ⚠ Tab 必须用 CDP 的 Input.dispatchKeyEvent 发真实按键: 页面里 new KeyboardEvent('keydown')
       不会触发浏览器的焦点遍历, 拿假事件测这条永远是绿的. */
  {
    await cmd('Page.navigate', { url: BASE });
    await sleep(2400);
    await freezeSync();
    await EV('openSetPage(document.body)');
    await sleep(1200);
    await EV(`document.querySelector('#spNav [data-sec="users"]').click()`);
    await sleep(1400);
    const pressTab = async (shift) => {
      const mod = shift ? 8 : 0;
      for (const type of ['rawKeyDown', 'keyUp']) {
        await cmd('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: mod });
      }
      await sleep(90);
    };
    const pressEsc = async () => {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await cmd('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      }
      await sleep(420);
    };

    // A. 对话框内 Tab 循环(空表单时最后一个可聚焦是[取消], 因为[添加]还 disabled)
    await EV(`document.getElementById('spUserAdd').focus(); document.getElementById('spUserAdd').click()`);
    await sleep(700);
    const lastId = await EV(`(function(){
      var f=[].filter.call(document.querySelectorAll('#spAsk button,#spAsk input'),function(e){return !e.disabled&&e.getClientRects().length>0;});
      f[f.length-1].focus(); return f[f.length-1].id;
    })()`);
    await pressTab(false);
    const inAsk = await EV(`document.getElementById('spAsk').contains(document.activeElement)`);
    const nowId = await EV(`(document.activeElement||{}).id || ''`);
    ok(inAsk === true && !!lastId && nowId !== lastId,
      '议题八 A: 对话框内走完最后一个可聚焦元素, Tab 回到浮层内第一个', JSON.stringify([lastId, inAsk, nowId]));

    // B. 关闭还焦点: 点[取消]
    await EV(`document.getElementById('spAskCancel').focus()`);
    await EV(`document.getElementById('spAskCancel').click()`);
    await sleep(420);
    ok(await EV(`document.activeElement === document.getElementById('spUserAdd')`),
      '议题八 B: 点[取消]关掉后, 焦点回到打开它的那颗按钮', '');

    // B. 关闭还焦点: 按 Esc 走的是另一条路(spCloseTopLayer), 也要还
    await EV(`document.getElementById('spUserAdd').focus(); document.getElementById('spUserAdd').click()`);
    await sleep(600);
    await pressEsc();
    ok(await EV(`document.activeElement === document.getElementById('spUserAdd')`),
      '议题八 B: 按 Esc 关掉后, 焦点同样回到触发按钮', '');

    // C. 打开即入: 选择文件夹
    await EV(`(function(){ window.__pickAsk=spPickDir({title:'选择文件夹'}); return 1; })()`);
    await sleep(1200);
    ok(await EV(`document.getElementById('spPick').contains(document.activeElement)`),
      '议题八 C: 选择文件夹打开时焦点就在浮层内(改前是 BODY)',
      await EV(`(document.activeElement||{}).id || 'BODY'`));
    await EV(`(function(){ var b=document.getElementById('spPickCancel'); if(b) b.click(); return 1; })()`);
    await sleep(400);

    // C. 打开即入: 添加文件夹
    await EV(`document.querySelector('#spNav [data-sec="folders"]').click()`);
    await sleep(1600);
    await EV(`(function(){ if(typeof spAddOpen==='function'){spAddOpen(); return 1;} return 0; })()`);
    await sleep(1500);
    ok(await EV(`document.getElementById('spAddOvl').contains(document.activeElement)`),
      '议题八 C: 添加文件夹打开时焦点就在浮层内(改前停在背后页面的卡片上)',
      await EV(`(document.activeElement||{}).className || 'BODY'`));
    await EV(`(function(){ var b=document.querySelector('#spAddOvl [data-aa="cancel"]'); if(b) b.click(); return 1; })()`);
    await sleep(400);
  }

  /* 守门(§8.8-7)与 P2 断言都要扫全部 `.acc > .bd`. 议题八 C 结束时停在一个浮层上,
     上面各段又整段重画过, 不先铺开就会扫到**空集** -- 那种"通过"是假的(第一次跑 P2
     就吃到了: [0,[]]). 按 VM 目检同款手法逐个点开九个分区, 只读, 不写配置. */
  await EV(`(function(){ if (typeof openSetPage === 'function') openSetPage(document.body); return 1; })()`);
  await sleep(650);
  for (const sec of ['cue', 'folders', 'users', 'thumb', 'cache', 'play', 'search', 'log', 'admin']) {
    await EV(`(function(){ var b=document.querySelector('#spNav [data-sec="${sec}"]'); if(b) b.click(); return 1; })()`);
    await sleep(420);
  }

  /* 议题二 8.8 第 7 条守门(2026-11-15): 任何 .acc > .bd 的首元素, 若**自绘上边框**且
     **没有上外边距**, 它的边框就会直接压在容器那 2px 内距上 -- 这正是"卡顶贴住分隔线"的
     判据. 8.4.5 用 margin-top:10 把卡推开, 这条断言守住它不被后来者改回去.
     用判据而不是白名单: 将来首元素换成任何类名, 只要"有边框 + 零外边距"就会被抓住.
     ⚠ 位置必须在末尾: 上面各段把分区逐个打开过, 这里才能扫到全部 .bd. */
  const accGuard = JSON.parse(await EV(`(function(){
    var bad = [];
    [].slice.call(document.querySelectorAll('.acc > .bd')).forEach(function(bd){
      var f = bd.firstElementChild;
      if (!f) return;
      var s = getComputedStyle(f);
      if (parseFloat(s.borderTopWidth) > 0 && parseFloat(s.marginTop) === 0) {
        var acc = bd.parentNode.getAttribute('data-acc') || bd.parentNode.id || '?';
        bad.push(acc + '|' + f.className);
      }
    });
    return JSON.stringify({ n: document.querySelectorAll('.acc > .bd').length, bad: bad });
  })()`) || '{}');
  ok(accGuard.n > 0 && accGuard.bad && accGuard.bad.length === 0,
    '面板间距守门: 扫到的面板里没有"自绘上边框 + 零上外边距"的首元素(n>0 防空扫假通过)',
    JSON.stringify(accGuard));

  /* 议题三 P2 / P4(2026-11-15): 末行 .sp-linerow 的下内距与容器 10 重复, 底部文字
     到盒底会是 20, 而末元素 .sp-foot 的面板只有 10. 规则收掉末行自己的 10.
     ⚠ 四块面板的 lastElementChild 是 hidden 元素, 可见末行在它前面 -- 只写 :last-child
       会漏掉, 所以这里同时验两种命中形态, 别让断言只盯一种. */
  const p2Rows = JSON.parse(await EV(`(function(){
    var out = [];
    [].slice.call(document.querySelectorAll('.acc > .bd')).forEach(function(bd){
      var kids = [].slice.call(bd.children);
      var last = kids[kids.length - 1];
      if (!last) return;
      /* 取"最后一个可见末行": .sp-linerow[hidden] 本身虽是 last-child, 但它不显示,
         P2 要收的是它前面那一行(thumb/src 就是这种). 用属性过滤, 不用 getClientRects
         -- 末尾这时只有 folders 分区可见, 其余面板 display:none, rect 全是空. */
      var lin = [].slice.call(bd.querySelectorAll(':scope > .sp-linerow'))
        .filter(function(x){ return !x.hidden; });
      var lastLin = lin[lin.length - 1];
      if (!lastLin) return;
      out.push({
        key: bd.parentNode.getAttribute('data-acc') || '?',
        lastCls: (last.className || '').toString().split(' ')[0],
        isLastChild: last === lastLin,
        followedByHidden: lastLin.nextElementSibling === last && !!last.hidden,
        pb: getComputedStyle(lastLin).paddingBottom
      });
    });
    return JSON.stringify(out);
  })()`) || '[]');
  const p2Should = p2Rows.filter((r) => r.isLastChild || r.followedByHidden);
  const p2Bad = p2Should.filter((r) => r.pb !== '0px');
  ok(p2Should.length >= 6 && p2Bad.length === 0,
    '议题三 P2: 末行 .sp-linerow 的下内距收成 0(底部由容器 10 兜底, 不再叠成 20)',
    JSON.stringify([p2Should.length, p2Bad]));
  ok(p2Rows.filter((r) => r.followedByHidden).length >= 3,
    '议题三 P2: hidden 尾元素挡住可见末行的面板也命中(3 块 qnote 说明行恒定, 另 1 块隐藏行视数据而定)',
    String(p2Rows.filter((r) => r.followedByHidden).length));
  /* P2 那条"收 10px 不会少 hover 区"的依据是源码事实: 当前没有 .sp-linerow:hover 底色.
     将来若有人加了, 这条会红, 提醒重新评估 P2, 而不是让依据悄悄失效. */
  ok(!/\.sp-linerow:hover\s*\{/.test(CSS_SRC),
    '议题三 P2 依据: 源码里没有 .sp-linerow:hover 底色规则(收 10px 不会少 hover 区)', '');
  ok(/内容 < 结果 < 动作/.test(CSS_SRC) && /三档/.test(CSS_SRC)
    && /别随手插 12 \/ 16/.test(CSS_SRC),
    '议题三 P4: .acc > .bd 上写了三档项间距的契约注释(0 / 10 / 20, 数值不改)', '');
  ok(/首末元素责任表/.test(CSS_SRC) && /P5 ②/.test(CSS_SRC),
    'P5 ③: 首末元素责任表已写进 .acc > .bd 契约(数值未改, 供以后重写时照表换算)', '');

  /* 议题六 §12 A(2026-11-15): 设置页五颗复位按钮统一 aria-disabled + data-lock.
     范围按 §12.1 = 四颗旧的 + 搜索那颗; #spReset 在播放器字幕样式页, 有自己的确认窗, 不算. */
  const s12 = JSON.parse(await EV(`(function(){
    var keys=['sharp-reset','cache-reset','ff-auto','perm-reset','sr-default'];
    var out={rows:[]};
    keys.forEach(function(k){
      var b=document.querySelector('[data-a="'+k+'"]');
      out.rows.push(b?{k:k, real:b.disabled, aria:b.getAttribute('aria-disabled'),
        lock:b.getAttribute('data-lock')||'', tab:b.tabIndex}:{k:k,missing:true});
    });
    var r=document.getElementById('spReset');
    out.spReset=r?{real:r.disabled, aria:r.getAttribute('aria-disabled'),
      lock:r.getAttribute('data-lock')||''}:null;
    return JSON.stringify(out);
  })()`) || '{}');
  ok(s12.rows && s12.rows.length === 5
    && s12.rows.every((r) => !r.missing && r.real === false && r.tab >= 0
      && (r.aria !== 'true' || r.lock === '')),
    '议题六 §12 A: 五颗复位按钮都不是真 disabled, 可聚焦; 状态锁不挂 data-lock(点了静默)',
    JSON.stringify(s12.rows));
  ok(!!s12.spReset && s12.spReset.aria !== 'true' && s12.spReset.lock === '',
    '议题六 §12 A: 播放器字幕样式 #spReset 不在范围, 没被顺手改', JSON.stringify(s12.spReset));
  ok(/function spDefaultLock/.test(HTML_SRC) && /function spSrResetLock/.test(HTML_SRC),
    '议题六 §12 A: 锁形态与判据各有一处共用实现', '');
  ok(!/'这一项当前不可改'/.test(HTML_SRC) && /\[aria-disabled="true"\]/.test(HTML_SRC)
    && !/远程未开放/.test(HTML_SRC),
    '议题六 §12 A + 2026-11-17: 兜底文案已删, 无 data-lock 的 aria-disabled 由 capture 静默拦下', '');

  /* 真点一次: capture 阶段拦下, 只弹原因, 不发请求也不弹确认窗.
     直接给按钮挂锁态属性, 测的是 capture 行为而不是渲染结果. */
  const s12Click = JSON.parse(await EV(`(function(){
    var b=document.querySelector('#spSearchBody [data-a="sr-default"]');
    if(!b) return JSON.stringify({err:'no-btn'});
    ['aria-disabled','data-lock','title'].forEach(function(k){ b.removeAttribute(k); });
    b.setAttribute('aria-disabled','true');
    b.setAttribute('title','当前已是默认值');
    var of=window.fetch, n=0;
    window.fetch=function(){ n++; return of.apply(this, arguments); };
    var ask=document.getElementById('spAsk');
    b.click();
    var t=document.getElementById('toast');
    var res={toast:t?t.textContent:'', shown:!!(t&&!t.hidden), n:n,
      askHidden:ask?ask.hidden:null};
    window.fetch=of;
    ['aria-disabled','data-lock','title'].forEach(function(k){ b.removeAttribute(k); });
    return JSON.stringify(res);
  })()`) || '{}');
  ok(s12Click.shown === false && s12Click.n === 0 && s12Click.askHidden !== false,
    '议题六 §12 A + 2026-11-17: 点锁住的[恢复默认]静默拦下(不弹 toast, 不发 POST, 不弹确认窗)',
    JSON.stringify(s12Click));

  /* §12 远程只读分派的**逻辑层**断言 (2026-11-15 15:25).
     ⚠ 证据边界: 这里是构造 SP 状态(cfg.me.viaLocal / adm.remotePerms / search.defaults)
     驱动真实的 spSrResetLock(), 不是真实远程登录态的 UI 实测. 后者要换局域网 IP +
     正式登录凭据, 按约定不擅自取; 拿本条当"远程已验"就是假验证.
     不替换全局函数: 三个依赖(spIsRemotePage / spPerm / srLimIsDefault)都按产品自己的
     实现跑, 函数将来改名或改内部实现, 这条仍会如实反映. 量完立刻还原 SP 三个引用. */
  const s12Lock = JSON.parse(await EV(`(function(){
    var sc=SP.cfg, sa=SP.adm, ss=SP.search;
    var REM='当前账号没有[搜索与索引]操作权限, 请联系管理员开放';
    var DEF='当前已是默认值';
    var def={scanLimit:0,resultMax:500,staleHours:12,rebuildHours:24,
      evTimeoutMs:4000,evCooldownMs:0};
    var set=function(remote,perm,isDef){
      SP.cfg={me:{viaLocal:!remote},admin:{}};
      SP.adm={remotePerms:{search:perm}};
      SP.search={cfg:Object.assign({},def,{scanLimit:isDef?0:7}),defaults:def};
      return spSrResetLock();
    };
    var a=set(true,false,false);   /* 远程 / 无权限 / 改过一项 */
    var e=set(true,false,true);    /* 远程 / 无权限 / 六项全默认 -- 最易写反的一支 */
    var b=set(true,true,true);     /* 远程 / 已授权 / 全默认 */
    var c=set(false,false,false);  /* 本机 / 无权限 / 改过一项 */
    var d=set(false,false,true);   /* 本机 / 无权限 / 全默认 */
    SP.cfg=sc; SP.adm=sa; SP.search=ss;
    var why=function(x){ return x ? x.why : ''; };
    return JSON.stringify({fn:typeof spSrResetLock,a:why(a),b:why(b),c:why(c),d:why(d),e:why(e),
      aDeny:!!(a&&a.deny),bDeny:!!(b&&b.deny),
      rem:REM,def:DEF,restored:SP.cfg===sc&&SP.adm===sa&&SP.search===ss});
  })()`) || '{}');
  ok(s12Lock.fn === 'function' && s12Lock.a === s12Lock.rem && s12Lock.e === s12Lock.rem
    && s12Lock.a !== s12Lock.def && s12Lock.aDeny === true && s12Lock.bDeny === false,
    '议题六 §12 A: 远程只读优先且不叠加(无权限时无论六项是否全默认都报远程原因, 不被"已是默认"抢走)',
    JSON.stringify([s12Lock.a, s12Lock.e]));
  ok(s12Lock.b === s12Lock.def && s12Lock.c === '' && s12Lock.d === s12Lock.def
    && s12Lock.restored === true,
    '议题六 §12 A: 远程已授权与本机都落回六项判据(全默认锁住 / 改一项解锁), SP 状态已还原',
    JSON.stringify([s12Lock.b, s12Lock.c, s12Lock.d, s12Lock.restored]));
} catch (e) {
  fail++;
  console.log('  XX  ' + (e && e.message ? e.message : e));
} finally {
  try { chrome.kill(); } catch (_) {}
  // Chrome 会在 profile 里留一个叫 nul 的文件, 让 rmdir 失败; 删不掉就留着(临时目录)
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}


  /* 2026-11-07 反向钉子: 废弃的"连点 N 次才退出"方案整体移除, 不许任何旧字面
     重新出现在主脚本里. 新退出保护由独立的双击返回守卫实现, 不复用这套机制. */
  {
    const legacy = [
      'SP_' + 'PADS', 'SP_' + 'BACK_WINDOW', 'spRitu' + 'alHit',
      'spRitu' + 'alReset', 'spRitu' + 'alExit', 'spRi' + 't.left',
      'sp' + 'Absorb', 'sp' + 'Bounce', 'sp' + 'Pad', 'spArm' + 'Pads',
      'spArm' + 'ShelfPads', 'spMirr' + 'orNote', 'spCha' + 'inAudit',
      '退出' + '仪式', '再次' + '点击', '4 ' + '击', '四' + '击'
    ];
    const hit = legacy.filter((w) => HTML_SRC.indexOf(w) >= 0);
    ok(hit.length === 0, '废弃方案: 主脚本零旧字面残留', 'hit=' + hit.join(','));
  }

  /* 2026-11-07 提示弹窗的返回键钉子(用户真机报: 高级设置页点[恢复默认]/[清除]出
     提示弹窗, 在弹窗上按返回键却直接回了主页). #spAsk 是纯 DOM 层, 自己不写历史,
     popstate 原先只看 add/pick/browse/setPage, 弹窗对返回键不可见 -> 一击退出界面.
     机制: spDialog 在用户手势里压一条 {spdlg:1} 影子条目, popstate 让弹窗先消费
     这一击(= 取消), 画面留在当前层. 下面钉住四处柱子, 防重构把顺序改回去:
       ① 三个弹窗分支必须排在层级路由(const tag)之前;
       ② 关弹窗(点[取消]/[确定]/Esc)**不动历史**, stale 由下一次返回补一格 back();
       ③ spFrame 压新层时作废 stale 标记(否则下一次返回会多退一格);
       ④ 不复用旧 4 击方案: 全程只发 back(), popstate 里绝不 pushState.
     行为验证在 test/dlgback.mjs(真 Chrome 浏览器级历史 traverse, 7 组 34 条). */
  {
    const popAt = HTML_SRC.indexOf("window.addEventListener('popstate'");
    const tagAt = HTML_SRC.indexOf('const tag = st &&', popAt);
    const POP = popAt >= 0 && tagAt > popAt ? HTML_SRC.slice(popAt, tagAt) : '';
    const iDlg = POP.indexOf('if (SP.dlg.resolve)');
    const iStale = POP.indexOf('if (spDlgFrameId)');
    const iOrphan = POP.indexOf('if (st && st.spdlg)');
    const CLOSE = (() => {
      const i = HTML_SRC.indexOf('function spDialogClose(');
      const j = HTML_SRC.indexOf('\n}', i);
      return i >= 0 ? HTML_SRC.slice(i, j >= 0 ? j : i + 600) : '';
    })();
    ok(HTML_SRC.indexOf('let spDlgFrameId = 0;') >= 0, '弹窗影子条目: 状态变量在场');
    ok(HTML_SRC.indexOf('spFrame({ spdlg: 1 })') >= 0, '弹窗影子条目: spDialog 在手势里压一条');
    ok(iDlg >= 0 && iStale > iDlg && iOrphan > iStale && tagAt > popAt,
      '弹窗影子条目: 三个分支按 弹窗/stale/孤儿 顺序排在层级路由之前',
      'dlg=' + iDlg + ' stale=' + iStale + ' orphan=' + iOrphan);
    ok(POP.indexOf('spDialogClose(null)') > iDlg, '弹窗影子条目: 返回键 = 取消弹窗');
    /* POP 里 spExitOn 分支本来就有 history.back(), 不能拿"第一次出现"比大小;
       只验 stale 分支之后那一格存在, 以及整段 popstate 没有 pushState 调用
       (注释里的 pushState 字面不算, 钉的是真调用). */
    ok(POP.slice(iStale).indexOf('history.back()') >= 0 && POP.indexOf('history.pushState(') < 0,
      '弹窗影子条目: stale 只补一格 back(), popstate 里不 pushState');
    ok(CLOSE.indexOf('history.back') < 0 && CLOSE.indexOf('pushState') < 0,
      '弹窗影子条目: 点[取消]/Esc 关弹窗不动历史(不与收栈循环抢同一帧)');
    ok(HTML_SRC.indexOf('cur.spdlg && cur.id === spDlgFrameId') >= 0,
      '弹窗影子条目: spFrame 压新层时作废 stale 标记');
  }

  /* 2026-11-07 双击返回守卫的源码钉子(用户定案三处都要): 高级设置页 / 添加浮层 /
     目录选择器在打开的手势里各压一条 {spguard:1} 影子条目, 第一击落在退出落点上
     只立 armed + 提示, 第二击由原有路由退出. 钉住下面几根柱子, 防重构改回一击退出:
       ① 三处 spGuardPush 都在, 且守卫条目只在用户手势里压(popstate 里没有);
       ② spguard 分支排在弹窗孤儿分支之后, 层级路由(const tag)之前;
       ③ 两条退出路径(spFloorPress 与 popstate 的 top2)都过 spGuardHit;
       ④ 共享文件夹目录树(top='browse')逐级回退不受守卫管辖;
       ⑤ 关窗 / 关页时清掉 armed;
       ⑥ 独立设置页文档也要有 #toast 容器, 否则第一击提示静默不显示.
     行为验证在 test/guardback.mjs(真 Chrome 浏览器级历史 traverse, 9 组 53 条). */
  {
    const popAt = HTML_SRC.indexOf("window.addEventListener('popstate'");
    const tagAt = HTML_SRC.indexOf('const tag = st &&', popAt);
    const POP = popAt >= 0 && tagAt > popAt ? HTML_SRC.slice(popAt, tagAt) : '';
    const FLOOR = (() => {
      const i = HTML_SRC.indexOf('function spFloorPress(');
      const j = HTML_SRC.indexOf('\n}', i);
      return i >= 0 ? HTML_SRC.slice(i, j >= 0 ? j : i + 600) : '';
    })();
    const SRV = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    ok(HTML_SRC.indexOf('spFrame({ spguard: 1, spWho: top })') >= 0,
      '双击守卫: 影子条目由 spGuardPush 在手势里压');
    ok(['set', 'add', 'pick'].every((w) => HTML_SRC.indexOf("spGuardPush('" + w + "')") >= 0),
      '双击守卫: 三处界面打开时各压一条');
    const iOrphan = POP.indexOf('if (st && st.spdlg)');
    const iGuard = POP.indexOf('if (st && st.spguard)');
    ok(iOrphan >= 0 && iGuard > iOrphan && tagAt > popAt,
      '双击守卫: spguard 分支排在弹窗孤儿之后, 层级路由之前',
      'orphan=' + iOrphan + ' guard=' + iGuard);
    /* 2026-11-09 放宽一处(原断言"popstate 里完全不压守卫条目"在 2026-11-07 加自愈时就过时了):
       popstate 里**允许**一条受条件约束的守卫自愈 -- 收栈停在不属于我们的记录上时,
       补压一条本体层守卫. 现在钉的是: 不许 pushState, 且 spGuardPush 只许出现这一处,
       防止以后到处补条目把栈越压越长(那才是原断言真正想防的事). */
    const guardPushInPop = (POP.match(/spGuardPush/g) || []).length;
    ok(POP.indexOf('history.pushState(') < 0
      && guardPushInPop === 1
      && POP.indexOf("if (!ours && SET_DOC && kind !== 'out' && spOpen()) spGuardPush('set');") >= 0,
      '双击守卫: popstate 里不 pushState, 只允许"设置页守卫自愈"这一处 spGuardPush',
      'spGuardPush=' + guardPushInPop);
    ok(FLOOR.indexOf('if (!spGuardHit(top)) return;') >= 0
      && FLOOR.indexOf('spExitTop(top)') > FLOOR.indexOf('spGuardHit(top)'),
      '双击守卫: spFloorPress 的终点层退出先过守卫');
    ok(HTML_SRC.indexOf('if (!spGuardHit(top2)) return;') >= 0,
      '双击守卫: popstate 的 top2 退出路径也过守卫');
    ok(HTML_SRC.indexOf("if (top === 'browse') return true;") >= 0,
      '双击守卫: 共享文件夹目录树逐级回退不受守卫管辖');
    ok((HTML_SRC.match(/spGuardClear\(\);/g) || []).length >= 3,
      '双击守卫: 关窗 / 关页时清掉 armed');
    ok(SRV.indexOf('pick(/<div id="toast"') >= 0,
      '双击守卫: 独立设置页文档搬了 #toast 容器(第一击提示要显示)');
  }

  /* 2026-11-07 刷新边界钉子(真机诊断 probe-refresh): 刷新会保留当前条目的
     history.state, 但页面重载时 openSetPage / spAddRestore / spPickRestore 会再跑
     一遍. 守卫条目若被重复压一条, 刷新后要多按好几次返回才退得出去. 修法全在
     初始化路径上, 不新增可见界面, 不动 popstate 路由:
       ① spFrameSeq 从当前条目的 id 接上, 刷新后不会撞出重复 id;
       ② reload 标记只消费一次, 之后正常开界面仍走常规压条目;
       ③ 栈顶已是本界面守卫条目就直接复用, 不再压;
       ④ 弹窗孤儿条目用 replaceState 原地改写成守卫条目, 不新增条目.
     行为验证在 test/guardback.mjs 的 H / I 两组. */
  {
    const iPush = HTML_SRC.indexOf('function spGuardPush(');
    const jPush = HTML_SRC.indexOf('\n}', iPush);
    const PUSH = iPush >= 0 ? HTML_SRC.slice(iPush, jPush >= 0 ? jPush : iPush + 900) : '';
    ok(HTML_SRC.indexOf('spFrameSeq = spCurId;') >= 0,
      '刷新边界: id 序列接着当前条目往下发, 不会撞出重复 id');
    ok(HTML_SRC.indexOf('let spBootReload = false;') >= 0
      && HTML_SRC.indexOf('let spBootReloadUsed = false;') >= 0,
      '刷新边界: reload 识别与一次性消费标记在场');
    ok(PUSH.indexOf('spBootReload && !spBootReloadUsed') >= 0
      && PUSH.indexOf('spBootReloadUsed = true;') >= 0,
      '刷新边界: reload 分支只认恢复那一次, 之后正常开界面不受影响');
    ok(PUSH.indexOf('cur.spguard && cur.spWho === top') >= 0
      && PUSH.indexOf('spFrame({ spguard: 1, spWho: top })') >= 0,
      '刷新边界: 栈顶已是本界面守卫条目就复用, 不压第二条');
    ok(PUSH.indexOf('cur.spdlg && !SP.dlg.resolve') >= 0
      && PUSH.indexOf('spFrameReplace({ spguard: 1, spWho: top })') >= 0
      && PUSH.indexOf('history.pushState') < 0,
      '刷新边界: 弹窗孤儿条目原地改写, 不新增条目也不压栈');
  }



/* ---------------- 统一总线专项 (2026-11-19 架构重构) ----------------
   这一组钉架构契约本身, 不重复上面的行为断言. 用源码事实加少量运行时探针,
   防止后续增量修补把总线拆回多套 timer / 多套作废号. */
{
  ok((HTML_SRC.match(/SyncBus\.timer = setInterval\(spSyncTick, SyncBus\.tickMs\)/g) || []).length === 1,
    '7a 单心跳: 全文件只有一处创建 SyncBus.timer');
  ok(/function spSyncStart\(\)\s*\{\s*if \(SyncBus\.timer\) return;/.test(HTML_SRC),
    '7a 幂等启动: spSyncStart 已有 timer 时早退');
  ok(/function spSyncRun\(spec, opt\)/.test(HTML_SRC)
    && /opt\.force/.test(HTML_SRC)
    && /spec\.busy && !opt\.force/.test(HTML_SRC),
    '7t restart 越过 busy: spSyncRun 的 busy 判重带 force 例外');
  ok(/if \(spSyncFrozen\(spec\)\) return Promise\.resolve\(\);/.test(HTML_SRC),
    '7s-2 冻结挡入口: spSyncRun 在 fetch 前早退');
  ok((HTML_SRC.match(/if \(spSyncFrozen\(spec\) \|\| g !== SyncBus\.gen \|\| s !== spec\.seq\) return;/g) || []).length >= 2,
    '7n render 受作废保护: apply 前后两个验号点都在');
  ok(/function spSyncMerge\(slot, patch\)[\s\S]{0,400}Object\.keys\(patch\)/.test(HTML_SRC),
    '7j 字段级写回: spSyncMerge 只遍历 patch 自有键');
  ok(/SyncBus\.dedup = \{\}/.test(HTML_SRC) && /Object\.prototype\.hasOwnProperty\.call\(cache, url\)/.test(HTML_SRC),
    '7o 请求级去重: 每入口建表且缓存 Promise 按 URL 查');
  ok(/function spSyncCatchUp\(\)[\s\S]{0,500}spSyncRun\(spec\)/.test(HTML_SRC),
    '7h 回前台补拉: 批量入口直接进统一 run, 不另开请求路径');
  ok(/window\.addEventListener\('pagehide', \(\) => \{ spSyncStop\(\); \}\)/.test(HTML_SRC)
    && /e\.persisted/.test(HTML_SRC) && /spSyncStart\(\);/.test(HTML_SRC),
    '7a 双文档生命周期: pagehide 停总线, bfcache 复活重启');
  ok(!/spAwaitEvReady/.test(HTML_SRC) && !/SP\.searchWait/.test(HTML_SRC),
    '7i once 收编: 旧切引擎等待链与 searchWait 作废号已清零');
  ok(/async function spStreamPull\(st, path, query, reset, onDenied, guard\)/.test(HTML_SRC)
    && (HTML_SRC.match(/if \(guard && !guard\(\)\) return;/g) || []).length >= 2,
    '7p stream guard: 第六参 guard 在成功与 catch 两路都拦作废轮');
  ok(/spSyncReg\('log'[\s\S]{0,700}resetNext = false/.test(HTML_SRC)
    && /spSyncReg\('audit'[\s\S]{0,700}resetNext = false/.test(HTML_SRC),
    '7u stream 换源: log / audit 两条 spec 都消费 resetNext');
  ok(/spSyncReg\('evwait', 'search'[\s\S]{0,700}mode: 'once'/.test(HTML_SRC)
    && /spSyncKick\('evwait'\)/.test(HTML_SRC),
    '7q once 画面路径: evwait 由 start 请求置 pending, 复用 everything 呈现');
  ok(/spSyncReg\('sridx'[\s\S]{0,900}spSridxPick/.test(HTML_SRC)
    && /spSyncReg\('everything'[\s\S]{0,900}spEverythingPick/.test(HTML_SRC),
    '7x 字段归属: sridx / everything 各自 pick, 不整份覆盖 SP.search');
  ok(/spSyncReg\('adm'[\s\S]{0,700}spAdmPick/.test(HTML_SRC)
    && /spSyncReg\('sess'[\s\S]{0,700}spSessPick/.test(HTML_SRC),
    '7x 域拆分: adm / sess 两条独立 spec 与独立写回');
  ok(/spSyncReg\('thumb'[\s\S]{0,300}manual: true/.test(HTML_SRC)
    && /spSyncReg\('searchcfg'[\s\S]{0,300}manual: true/.test(HTML_SRC),
    '7x manual 域: thumb / searchcfg 不进常驻 tick');
  ok(/spSyncLeave\(\);/.test(HTML_SRC) && /spSyncPause\('log'\)/.test(HTML_SRC)
    && /spSyncPause\('audit'\)/.test(HTML_SRC),
    '7k 401 双路径: 切分区全局 leave + 两域 pause 并存');
}

/* 2026-11-23 三处收口: 静态钉住改动形态, 不枚举组合. */
{
  const gapNew = HTML_SRC.indexOf("'>可见用户 ·<span class=\"us-gap\">' + spUsersBrief(ownUsers) + '</span></button>'") >= 0;
  const gapOld = HTML_SRC.indexOf("'>可见用户 · ' + spUsersBrief(ownUsers)") < 0;
  const gapCss = CSS_SRC.indexOf('.sp-ovrow .lb .us-gap{margin-left:4px}') >= 0;
  const gapRow = HTML_SRC.indexOf('spEsc(label) + (usersHtml !== undefined ? \' ·<span class="us-gap">\' + usersHtml + \'</span>\' : \'\')') >= 0;
  ok(gapNew && gapOld && gapCss && gapRow,
    'M1 中点间距: ownRow 与通用 row 都用 us-gap 承载 4px, CSS 统一覆盖两类 lb',
    JSON.stringify({ gapNew, gapOld, gapCss, gapRow }));

  const hidJudge = HTML_SRC.indexOf('const hiddenOwnKey = spOvScope(cfgSp.path).ownKey;') >= 0;
  const hidItem = HTML_SRC.indexOf("hiddenOwnKey ? item('hereclear', '恢复默认设置', false, 'dgr') : ''") >= 0;
  const hidBase = HTML_SRC.indexOf("[item('hereperm', '可见用户'), item('unhideone', '取消隐藏')].join('')") >= 0;
  ok(hidJudge && hidItem && hidBase,
    '隐藏菜单恢复默认: 隐藏分支按 ownKey 条件追加 hereclear, 原两项组仍在',
    JSON.stringify({ hidJudge, hidItem, hidBase }));

  const covOld = HTML_SRC.indexOf("(covAutoOn ? '' : ' warn')") < 0;
  const covNew = HTML_SRC.indexOf("'<p class=\"emptyline caution\">' + ICON_WARN") >= 0;
  const covIco = HTML_SRC.indexOf('class="cov-warn-ico"') >= 0
    && HTML_SRC.indexOf('M8 2.2 1.6 13h12.8L8 2.2z') >= 0;
  const covCss = CSS_SRC.indexOf('.cov-warn-ico{width:14px;height:14px;margin-right:6px;vertical-align:-2px;color:var(--warn)}') >= 0
    && CSS_SRC.indexOf('.emptyline.caution{color:var(--warn)}') >= 0;
  const globalWarn = CSS_SRC.indexOf('.warn{background:var(--warn-bg)') >= 0;
  ok(covOld && covNew && covIco && covCss && globalWarn,
    '封面提示警告号: 关态去 .warn 横幅, 换 inline SVG, 全局 .warn 定义仍在',
    JSON.stringify({ covOld, covNew, covIco, covCss, globalWarn }));
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
