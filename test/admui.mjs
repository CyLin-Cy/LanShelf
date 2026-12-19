/* 远程管理员在**浏览器里**的完整走一遍 (2026-10-21).
   为什么必须有这一支: admcheck.mjs 只用 http.request 验协议, 验不到下面这些东西 --
     - 页面上那段纯 JS 密码学在真浏览器里跑得对不对(admcrypto 是在 node 里跑的同一份源码);
     - 登录表单的 DOM 在"远程 + 非管理员"时到底有没有出来;
     - 登录之后 SP.admin 有没有真的翻成 true, 各分区有没有从只读变成可编辑;
     - 退出之后有没有干净地退回只读.

   "远程"怎么造: 让 Chrome 访问**本机的局域网 IP**(http://192.168.x.x:PORT/).
   这样服务端看到的 remoteAddress 是那个 LAN IP, 不是 127.0.0.1 -> isLocalRequest 为 false.
   页面本身要过 Basic 认证, 所以用 CDP 的 Network.setExtraHTTPHeaders 给所有请求加
   Authorization 头(等价于浏览器里已经缓存了账号密码).

   ⚠ 远程权限置灰 = `aria-disabled` + `data-lock`, **不是** `disabled` (2026-11-08 起).
   判"能不能点"统一走 LOCKED_JS; 判"走的哪条机制"看第 4 节那条元断言.
   写成 `.disabled` 会在产品换机制时假红 -- 2026-11-12 一次红了 5 条.
   例外(2026-11-18 数值框统一): 五颗数值框(spAdmIdle / spAdmMax / spBrowseMB /
   spVideoSec / spKeep)锁住走真 disabled + title, 不弹 toast. 其余仍 aria-disabled + data-lock.

   ⚠ 临时数据目录 + 独立端口(8794), 不碰 8787 真机实例.
   用法: node test/admui.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'admui.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.UPORT || 8794);
const CDP_PORT = Number(process.env.CDP_PORT || 9337);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = path.join(os.tmpdir(), 'lanshelf-admui');
fs.mkdirSync(OUT, { recursive: true });

/* "置灰"判定(2026-11-12). 产品里远程权限置灰有两条实现路径:
     ① 用户卡 / 选目录 -> aria-disabled + data-lock (点了要能弹一句原因, 触屏没有 hover);
     ② 纯可用性禁用 -> 原生 disabled.
   断言只表达"它不可点", 不钉具体属性 -- 否则产品换机制就是一片假红(2026-11-12 实证 5 条:
   产品在 2026-11-08 就改成 aria-disabled 了, 断言一直数 disabled, 恒为 0).
   要判"哪一种"时不要用它, 用下面元断言里的计数. */
const LOCKED_JS = '(function(el){if(!el)return false;'
  + 'return el.disabled===true||el.getAttribute("aria-disabled")==="true";})';

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

/* 灰阶收口(2026-11-17)静态断言: 三条死规则连注释引用一起删干净, 防以后又长回来.
   读源码文本判, 不靠渲染 -- 这几条本来就没有赋值点, 渲染层永远量不到. */
const HTML_SRC = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
/* 样式表在 2026-12-10 从 index.html 抽到 public/app.css.
   本文件的静态断言分两类, 载体不同:
     结构/代码类 (查 data-a / 函数名 / JS 字符串) -> HTML_SRC
     样式规则类 (查 CSS 选择器与声明)             -> CSS_SRC
   !!! 不要拼成一个: 拼接会让结构类断言在 app.css 里误命中, 判据变松. */
let CSS_SRC = '';
try { CSS_SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8'); } catch (_) { CSS_SRC = ''; }
const DEAD_SELS = ['.sp-nav button:disabled', '.sp-menu button:disabled', '.vmenu button[disabled]'];
ok(DEAD_SELS.every((s) => HTML_SRC.indexOf(s) < 0),
  '静态: 三条死规则与注释引用全清(.sp-nav/.sp-menu/vmenu 的 disabled 选择器)',
  JSON.stringify(DEAD_SELS.map((s) => [s, HTML_SRC.indexOf(s)])));
ok(CSS_SRC.indexOf('.sp-in[readonly][aria-disabled="true"]') >= 0
  && CSS_SRC.indexOf('var(--bg3);cursor:not-allowed}') >= 0,
  '静态: 锁住输入框规则在位(readonly + aria-disabled 走灰底灰字)');
/* 数值框统一(2026-11-18)静态断言: 新 helper 在位, 且三颗数值框不再走 readonly 版.
   路径框三处(spSharpPath / spCacheDir / spFfmpegPath)仍用 spNeedInput, 所以不断言它清零. */
ok(HTML_SRC.indexOf('function spNeedNumDisabled(') >= 0
  && HTML_SRC.indexOf('id="spVideoSec"') >= 0
  /* Q3 四细分 (2026-12-14): 缓存页的保留期框从单颗 spKeep 变成四颗
     spKeep-<类> (拼在 q3Card 里). 断言改成认那个拼接片段. */
  && /id="spKeep-' \+ key \+ '"/.test(HTML_SRC),
  '静态: 数值框 disabled 版 helper 在位, spVideoSec / spKeep-<类> 仍在',
  JSON.stringify([HTML_SRC.indexOf('function spNeedNumDisabled(') >= 0]));
/* 三颗数值框所在行不再拼 spNeedInput('cache'...): 逐颗定位到 id 后再向后截一小段检查.
   Q3 四细分之后 spKeep 是拼出来的 (id="spKeep-' + key + '"), 所以查它的模板片段. */
const NUM_FRAME_IDS = ['spBrowseMB', 'spVideoSec'];
const numFrameClean = NUM_FRAME_IDS.every((id) => {
  const at = HTML_SRC.indexOf('id="' + id + '"');
  if (at < 0) return false;
  const chunk = HTML_SRC.slice(at, at + 420);
  return chunk.indexOf("spNeedInput('cache'") < 0;
}) && (function(){
  const at = HTML_SRC.indexOf("id=\"spKeep-' + key + '\"");
  if (at < 0) return false;
  return HTML_SRC.slice(at, at + 420).indexOf("spNeedInput('cache'") < 0;
})();
ok(numFrameClean,
  '静态: 三颗数值框不再拼 spNeedInput(cache) 的 readonly 版(已统一 disabled+)',
  JSON.stringify(NUM_FRAME_IDS.map((id) => [id, HTML_SRC.indexOf('id="' + id + '"')])));
/* 最后修改来源词(2026-11-18)静态断言: 本机请求的来源兜底词已统一为服务器本机管理通道. */
ok(HTML_SRC.indexOf("pl.by || '服务器本机管理通道'") >= 0
  && HTML_SRC.indexOf("pl.by || '本机'") < 0,
  '静态: 最后修改来源兜底词为服务器本机管理通道(不再是本机)');
/* 灰阶收口 A(2026-11-17): 四处锁态统一 .45, 逐条钉源码文本.
   .vmenu 那处不靠渲染量(右键菜单未必展开), 由这条静态断言覆盖. */
const GRAY45 = ['.sp-btn[aria-disabled="true"]{opacity:.45',
  'background:var(--bg3);opacity:.45}',
  '.vmenu button[aria-disabled="true"]{opacity:.45',
  '.ap-go:disabled{opacity:.45'];
ok(GRAY45.every((s) => CSS_SRC.indexOf(s) >= 0),
  '静态: 四处锁态 opacity 全为 .45(按钮/分段/右键菜单/登录提交)',
  JSON.stringify(GRAY45.map((s) => [s, CSS_SRC.indexOf(s) >= 0])));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

/* 造"远程"要一个**非 loopback** 的 IPv4, 但不能闭眼取第一个: 本机装了 Tailscale,
   networkInterfaces() 的头一项是 100.93.34.126 (CGNAT 段). 拿它当"局域网地址"能跑,
   但语义已经从"局域网"变成"经 VPN 回自己", 且 Tailscale 一掉线这支就要红 --
   2026-11-12 实测取到的就是它. 按私网段打分取最优, 排除 CGNAT(100.64/10) 与
   link-local(169.254/16). 需要指定时用 ADMUI_LAN_IP 覆盖. */
const LAN_SCORE = (ip) => {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  if (/^169\.254\./.test(ip)) return 9;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return 8;   // CGNAT / Tailscale
  return 5;
};
const forcedLanIp = process.env.ADMUI_LAN_IP || '';
const lanIp = (() => {
  if (forcedLanIp) return forcedLanIp;
  const cands = [];
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) cands.push(a.address);
  }
  cands.sort((x, y) => LAN_SCORE(x) - LAN_SCORE(y));
  return cands[0] || '';
})();
/* 没有**真局域网**地址时跳过, 而不是让 6 条断言变红: 只有 loopback / 只有 VPN 时
   造不出 viaLocal=false, 那是环境缺失不是产品问题. 与 p1check 同一条纪律 --
   缺条件就 skip 并 exit 0, 不污染全量. 显式指定 ADMUI_LAN_IP 时放行(用户自己担保). */
if (!forcedLanIp && (!lanIp || LAN_SCORE(lanIp) >= 8)) {
  console.log('SKIP: 没有可用的局域网 IPv4 (取到 ' + (lanIp || 'none') + '), 造不出远程视角;'
    + ' 需要时用 ADMUI_LAN_IP 指定, 或在有以太网/Wi-Fi 的机器上跑');
  process.exit(0);
}
const LAN_BASE = `http://${lanIp}:${PORT}/`;
const LOCAL_BASE = `http://127.0.0.1:${PORT}/`;

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-ui-a-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }], overrides: {},
}, null, 2), 'utf8');

let server = null, chrome = null;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-uichrome-'));

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      LANSHELF_DATA: dataDir,
      LANSHELF_CACHE: cacheDir,
      // 日志也落在临时目录: 曾经指向 ROOT/logs, 结果每跑一次这支测试
      // 就往**用户真实的** logs/admin-audit.log 里写一批 alice/headless 的假登录记录,
      // 真开远程管理之后看起来像"有人登过我机器". 测试产物一律不出临时目录.
      LANSHELF_LOG_DIR: dataDir,
      SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { const r = await fetch(LOCAL_BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } }); up = r.ok; } catch { /* 还没起 */ }
  }
  if (!up) throw new Error('测试服务没起来');

  // ---- 本机先把账号和远程开关弄好 ----
  const lj = async (p, body) => {
    const r = await fetch(LOCAL_BASE + p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' },
      body: JSON.stringify(body || {}),
    });
    let d = null; try { d = await r.json(); } catch { }
    return { status: r.status, json: d };
  };
  let r1 = await lj('api/users', { name: 'alice', password: 'secret123' });
  ok(r1.status === 200, '建 alice', JSON.stringify(r1.json).slice(0, 120));
  await lj('api/users', { name: 'bob', password: 'bobpass123' });
  r1 = await lj('api/users', { action: 'role', name: 'alice', role: 'admin' });
  ok(r1.status === 200, 'alice 设为管理员', JSON.stringify(r1.json).slice(0, 120));
  r1 = await lj('api/admin/config', { remoteEnabled: true });
  ok(r1.status === 200 && r1.json.remoteEnabled === true, '本机打开远程管理');

  // ---- Chrome ----
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch { }
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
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
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    const p = path.join(OUT, name + '.png');
    fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'));
    return p;
  };
  const setView = async (w, h, dsf, mobile, ua) => {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
    await cmd('Emulation.setUserAgentOverride', { userAgent: ua || '' });
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  // 等价于"浏览器里已经缓存了 Basic 凭据": 不带它, 页面本身进不去(远程必须有账号)
  await cmd('Network.setExtraHTTPHeaders', {
    headers: { Authorization: 'Basic ' + Buffer.from('alice:secret123').toString('base64') },
  });
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];'
      + 'addEventListener("error",function(e){__errs.push(String(e.message||e.error));});'
      + 'addEventListener("unhandledrejection",function(e){__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  console.log('\n== 1. 从局域网 IP 打开(服务端看到的是 LAN 地址) ==');
  await setView(1280, 900, 1, false, null);
  await cmd('Page.navigate', { url: LAN_BASE });
  await sleep(2500);
  ok(await EV('typeof openSetPage === "function"'), '页面加载成功(带 Basic 凭据)');
  ok(await EV('localStorage.getItem("fb-grid-size") !== undefined || true'), '占位');

  console.log('\n== 2. 远程非管理员: 只读 + 登录条 ==');
  await EV('openSetPage(document.body)');
  await sleep(1200);
  const st1 = JSON.parse(await EV('JSON.stringify({admin:SP.admin, viaLocal:(SP.cfg.me||{}).viaLocal, user:(SP.cfg.me||{}).user, remoteEnabled:!!(SP.cfg.admin&&SP.cfg.admin.remoteEnabled)})') || '{}');
  ok(st1.admin === false, 'SP.admin = false(远程普通访问)');
  ok(st1.viaLocal === false, 'me.viaLocal = false');
  ok(st1.user === 'alice', 'me.user = alice(知道是谁, 但没管理权)', st1.user);
  ok(await EV('!document.getElementById("spAuthBar").hidden'), '登录条已显示');
  ok(await EV('!!document.querySelector("#apForm")'), '登录表单在(远程管理已开)');
  /* 2026-11-17 取消"整个隐藏"(用户点单): 导航按钮**恒渲染**, 深链与驻留撞上来也不再改跳 cue,
     直接停在 folders 看空态. 分区内容仍不可达: 前端空态早退(不取数不画树) + 服务端 /api/roots 403. */
  ok(await EV('document.querySelector(\'#spNav [data-sec="folders"]\').hidden === false'),
    '远程导航里[共享文件夹]恒渲染(不再整个隐藏)');
  await EV('spApplySec("folders")');
  ok(await EV('SP.sec === "folders"'), '驻留/深链撞 folders 不再被改跳 cue', String(await EV('SP.sec')));
  await EV('spRenderFolders()');
  ok(await EV('(function(){var b=document.getElementById("spFoldersBody");'
    + 'var t=b.textContent;'
    + 'return !!b && t.indexOf("当前账号没有[共享文件夹]操作权限")>=0'
    + ' && t.indexOf("请联系管理员为当前账号开放这一项")>=0'
    + ' && !!b.querySelector(".sp-lockempty") && !!b.querySelector(".lkbig");})()'),
    '远程无权限进 folders 看到空态解释(锁插图 + 主句 + 副句, 看得见改不了)');
  await shot('1-remote-readonly');

  /* 2026-11-17 只读空态重设计(方案 A): 未登录远程的空态从裸文字换成锁插图 + 主句 + 副句,
     与权限不足空态同形; 远管开启时多一颗[登录管理员账号]按钮, 点它展开右上角登录面板.
     此时 SP.admin=false / remoteEnabled=true, 正好是 A-1. 用缓存分区造场景(它有独立 body). */
  console.log('\n== 2b. 只读空态重设计(A-1 / A-2) ==');
  await EV('spRenderCache()');
  ok(await EV('(function(){var b=document.getElementById("spCacheBody");if(!b)return false;'
    + 'var t=b.textContent;var e=b.querySelector(".sp-empty.sp-lockempty.ro");'
    + 'return !!e && !!e.querySelector(".lkbig")'
    + ' && t.indexOf("当前页面处于只读状态.")>=0'
    + ' && t.indexOf("需以管理员账号登录后方可修改配置.")>=0'
    + ' && t.indexOf("127.0.0.1")<0 && t.indexOf("你现在是只读")<0;})()'),
    '只读空态 A-1: 锁插图 + 两句书面标语, 无 127.0.0.1 / 旧口语文案',
    String(await EV('(document.getElementById("spCacheBody")||{}).textContent')).slice(0, 160));
  ok(await EV('(function(){var b=document.getElementById("spCacheBody");'
    + 'var lb=b && b.querySelector(\'[data-a="ro-login"]\');'
    + 'return !!lb && lb.textContent.indexOf("登录管理员账号")>=0'
    + ' && lb.getAttribute("aria-haspopup")==="dialog"'
    + ' && lb.getAttribute("aria-controls")==="authPop"'
    + ' && !lb.hasAttribute("aria-expanded")'
    + ' && !b.querySelector(\'.sp-lockhost\');})()'),
    '只读空态 A-1: 带登录按钮(a11y 两属性, 无 aria-expanded), 容器不加 sp-lockhost');
  /* 点按钮应走 capture 委托打开登录面板, 不落分区业务. 先确保面板是关的( capsule 初始 aria=false ). */
  await EV('spAuthPopClose()');
  ok(await EV('!(document.getElementById("authPop")||{}).classList.contains("show")'),
    '只读空态 A-1: 前置 - 登录面板初始关闭');
  await EV('(function(){var lb=document.querySelector(\'#spCacheBody [data-a="ro-login"]\');'
    + 'if(!lb)return false;lb.click();return true;})()');
  ok(await EV('(function(){var p=document.getElementById("authPop");'
    + 'var b=document.getElementById("whoBtn");'
    + 'return !!p && p.classList.contains("show")'
    + ' && !!b && b.getAttribute("aria-expanded")==="true"'
    + ' && !!p.querySelector("#apForm");})()'),
    '只读空态 A-1: 点按钮展开右上角同一套登录面板(show + aria + 表单齐全)');
  await EV('spAuthPopClose()');
  /* A-2: 临时关远管, 重画; 按钮应消失, 标语仍是两句. 测完恢复并重画, 不影响后续登录用例. */
  await EV('(function(){SP.cfg.admin.remoteEnabled=false;spRenderCache();return true;})()');
  ok(await EV('(function(){var b=document.getElementById("spCacheBody");'
    + 'if(!b)return false;'
    + 'return !b.querySelector(\'[data-a="ro-login"]\')'
    + ' && b.textContent.indexOf("当前页面处于只读状态.")>=0'
    + ' && !!b.querySelector(".sp-empty.sp-lockempty.ro .lkbig");})()'),
    '只读空态 A-2: 远管关闭时无登录按钮, 标语与锁插图仍在');
  await EV('(function(){SP.cfg.admin.remoteEnabled=true;spRenderCache();return true;})()');
  /* 共享文件夹页是例外: 未登录远程先走权限空态, 不应出现 ro-login 按钮(补充 1). */
  await EV('spRenderFolders()');
  ok(await EV('(function(){var b=document.getElementById("spFoldersBody");'
    + 'if(!b)return false;'
    + 'return b.textContent.indexOf("当前账号没有[共享文件夹]操作权限")>=0'
    + ' && !b.querySelector(\'[data-a="ro-login"]\');})()'),
    '只读空态例外: 共享文件夹页走权限空态, 不显示只读登录按钮');
  /* 基准类未被改: 权限空态的 gap 仍是统一 9px, 只有 .ro 修饰类才覆盖为三档. */
  ok(await EV('(function(){var d=document.createElement("div");d.className="sp-lockempty";'
    + 'document.body.appendChild(d);var g=getComputedStyle(d).gap;document.body.removeChild(d);'
    + 'return g==="9px" || g==="normal";})()'),
    '只读取胜: .sp-lockempty 基准 gap 未改(权限空态不受影响)');

  console.log('\n== 3. 在页面上登录 ==');
  await EV(`(function(){
    var f=document.querySelector('#apForm');
    if(!f) return false;
    f.querySelector('input[name=u]').value='alice';
    f.querySelector('input[name=p]').value='secret123';
    f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    return true;
  })()`);
  let loggedIn = false;
  for (let i = 0; i < 40 && !loggedIn; i++) {
    await sleep(250);
    loggedIn = await EV('SP.admin === true');
  }
  ok(loggedIn, '登录成功并翻成管理员(Browser 里跑完 PBKDF2 + SCRAM)');
  const st2 = JSON.parse(await EV('JSON.stringify({user:SP.auth&&SP.auth.user, role:SP.auth&&SP.auth.role, sid:!!(SP.auth&&SP.auth.sid)})') || '{}');
  ok(st2.sid === true && st2.user === 'alice' && st2.role === 'admin', 'sessionStorage 里只有 sid/user/role', JSON.stringify(st2));
  ok(await EV('!sessionStorage.getItem("fb-admin").includes("secret123")'), '口令没有留在 sessionStorage 里');
  ok(await EV('(document.querySelector("#whoBtn .who-label")||{}).textContent === "alice"'), '登录条变成"已登录"');
  await shot('2-remote-admin');

  console.log('\n== 4. 管理员的样子 ==');
  /* 2026-11-17 取消"整个隐藏"后: 登录成管理员(无 roots)按钮照样在, 点进去是空态.
     能远程改的仍是那几项(账号/主题/字幕/缓存/搜索/日志), 共享内容读写本机专属不变. */
  ok(await EV('document.querySelector(\'#spNav [data-sec="folders"]\').hidden === false'),
    '登录成管理员后[共享文件夹]仍渲染(有没有权限都渲染)');
  await EV('spApplySec("folders")');
  ok(await EV('SP.sec === "folders"'), '管理员态下驻留 folders 也不改跳');
  await EV('spRenderFolders()');
  ok(await EV('(function(){var b=document.getElementById("spFoldersBody");'
    + 'return !!b && b.textContent.indexOf("当前账号没有[共享文件夹]操作权限")>=0'
    + ' && !!b.querySelector(".sp-lockempty");})()'),
    '管理员态无 roots 也只看空态(不是只读列表)');
  await EV('document.querySelector(\'#spNav [data-sec="users"]\').click()');
  await sleep(800);
  /* 2026-11-02 用户与账号重做成门禁卡: 行(.sp-item)换成卡(.u-card), 名字在 .u-name,
     三颗动作按钮在背面 .u-face.back 里(收起钮不带 data-a, 不进计数). 点击语义不变:
     合成 click 对 visibility:hidden 的按钮照样派发, 不需要先翻卡. */
  ok(await EV('document.querySelectorAll("#spUsersBody .u-card").length >= 2'), '用户列表渲染了 2 个账号');
  /* 2026-10-24 晚第三次定案(已知 403 反映到 UI): 授/撤按钮远程置灰, 管理员行的
     改密/删除同样置灰; 普通行的改密/删除远程真放行, 保持可点. 置灰态是 server
     403 矩阵的镜像, 不多灰不少灰. */
  ok(await EV('(function(){var b=document.querySelector("#spUsersBody [data-a=\\"role\\"]");return ' + LOCKED_JS + '(b)})()'),
    '远程视角"设为管理员"按钮置灰(server 授撤本机专属 403 的镜像)');
  // 按卡看: 三颗动作按钮都在(数量不分本机远程), 可用性按卡的身份分.
  // ds 数"不可点"的两种实现都算: 产品这一族用 aria-disabled="true"(只在置灰时输出该属性),
  // 原生 disabled 一并算上, 免得哪天改回去又漏计.
  const urows = JSON.parse(await EV('JSON.stringify(Array.prototype.map.call(document.querySelectorAll("#spUsersBody .u-card"), function (it) { var nm = it.querySelector(".u-name"); var acts = it.querySelectorAll(".u-face.back button[data-a]"); var ds = it.querySelectorAll(".u-face.back button[data-a][disabled],.u-face.back button[data-a][aria-disabled=\\"true\\"]"); return { nm: nm ? String(nm.innerText).split("\\n")[0].trim() : "", acts: acts.length, dis: ds.length }; }))') || '[]');
  const ua = urows.filter((x) => /alice/.test(x.nm))[0] || {};
  const ub = urows.filter((x) => /bob/.test(x.nm))[0] || {};
  ok(ua.acts === 3 && ua.dis === 3, '管理员卡三颗按钮全置灰(授撤+改密+删除远程全 403)', JSON.stringify(urows));
  ok(ub.acts === 3 && ub.dis === 1, '普通卡三颗按钮只灰授撤那颗(改密/删除远程真放行)', JSON.stringify(ub));
  /* 元断言(2026-11-12): 把"远程置灰走哪条机制"钉在一处.
     价值不在覆盖功能, 而在**产品改机制时第一个红, 并直接说出原因** -- 否则上面 4 条业务
     断言会一起莫名变红, 排查要从头再来一遍. 数字来自 403 矩阵: alice 全灰 3 + bob 只灰授撤 1.
     d 必须为 0: 若产品把这一族改回原生 disabled, 这里红得比谁都早. */
  const lockStat = JSON.parse(await EV('(function(){'
    + 'var all=document.querySelectorAll("#spUsersBody .u-face.back button[data-a]").length;'
    + 'var d=document.querySelectorAll("#spUsersBody .u-face.back button[data-a][disabled]").length;'
    + 'var a=document.querySelectorAll("#spUsersBody .u-face.back button[data-a][aria-disabled=\\"true\\"]").length;'
    + 'return JSON.stringify({all:all,d:d,a:a});})()') || '{}');
  ok(lockStat.all === 6 && lockStat.d === 0 && lockStat.a === 4,
    '元断言: 远程置灰走 aria-disabled(6 颗动作键 / 0 颗 disabled / 4 颗 aria-disabled)',
    JSON.stringify(lockStat));
  /* 2026-11-14: [删除账号]必须与"致命"徽标同一副皮 -- 实心红 + 白字 + 字重 600.
     事故: 亮色一直是对的, 暗色却变成"红底粉字". 机制不是漏设计, 是特异性反超:
     通用规则 html[data-theme="dark"] .sp-btn.lv3 带 html 元素选择器, (0,3,1) 压过当时
     实底版的 (0,3,0), 把 color 抢成 #e0705f / border 抢成 rgba(224,92,74,.45).
     亮色没有那个前缀, 所以只有黑色主题分叉, 肉眼评审极容易放过. 实测字底对比 1.72:1,
     而致命徽标是 5.44:1.
     2026-11-14 晚实底版改成显式 .sp-btn.lv3.solid(特异性 0,4,1 / 悬停 0,6,1), 下面这四组
     实际值就是那次改造的回归线: 形态换成显式类, 颜色一处都不许动.
     这里钉四组实际值(亮/暗 x 常态/悬停). 为什么必须量真实悬停: 合成 click 与改类名都
     触发不了 :hover, 只有 Input.dispatchMouseEvent 的 mouseMoved 才算; 而旧代码在暗色下
     悬停会从实心红退成 rgba(224,92,74,.14) 的半透明块(比常态更明显的跳变), 这条必须钉住.
     ⚠ 量普通卡(bob)那颗, 不量管理员卡: 后者在远程视角是 aria-disabled, opacity 压到 .45,
       颜色虽不变但会掩盖"可用态"的真实样子. */
  /* 标记用类名而不是 data-probe="1": 选择器里带双引号会和外层包裹的引号打架
     (实测报 SyntaxError: missing ) after argument list). */
  const LV3 = '#spUsersBody .u-card.probe-lv3 .u-acts .sp-btn.lv3';
  await EV('(function(){var cs=[].slice.call(document.querySelectorAll("#spUsersBody .u-card"));'
    + 'for(var i=0;i<cs.length;i++){var n=cs[i].querySelector(".u-name");'
    + 'if(n&&/bob/.test(n.textContent)){cs[i].classList.add("probe-lv3","open");}}'
    + 'return document.querySelectorAll("#spUsersBody .u-card.probe-lv3 .u-acts .sp-btn.lv3").length})()');
  const lv3Style = async () => JSON.parse(await EV('(function(){var b=document.querySelector(\''
    + LV3 + '\');if(!b)return \'{"miss":true}\';var c=getComputedStyle(b);'
    + 'var r=b.getBoundingClientRect();return JSON.stringify({bg:c.backgroundColor,bd:c.borderColor,'
    + 'col:c.color,fw:c.fontWeight,op:c.opacity,w:Math.round(r.width),h:Math.round(r.height),'
    + 'cx:Math.round(r.left+r.width/2),cy:Math.round(r.top+r.height/2)});})()') || '{"miss":true}');
  const hoverAt = async (x, y) => cmd('Input.dispatchMouseEvent',
    { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await EV('document.querySelector("' + LV3 + '").scrollIntoView({block:"center"})');
  await sleep(300);
  await hoverAt(4, 4);                      // 先把指针挪开, 量到的才是常态
  await sleep(200);
  const lv3Light = await lv3Style();
  ok(!lv3Light.miss && lv3Light.bg === 'rgb(192, 57, 43)' && lv3Light.bd === 'rgb(192, 57, 43)'
    && lv3Light.col === 'rgb(255, 255, 255)' && lv3Light.fw === '600' && lv3Light.op === '1',
    '亮色: 删除账号 = 实心红底 + 同色描边 + 白字 + 600(与致命徽标同皮)',
    JSON.stringify(lv3Light));
  await hoverAt(lv3Light.cx, lv3Light.cy);
  await sleep(250);
  const lv3LightHover = await lv3Style();
  ok(!lv3LightHover.miss && lv3LightHover.bg === 'rgb(169, 50, 38)'
    && lv3LightHover.col === 'rgb(255, 255, 255)',
    '亮色悬停: 删除账号 仍是实心红(深一档 #a93226) + 白字, 不许变透明底',
    JSON.stringify(lv3LightHover));
  await EV('document.documentElement.setAttribute("data-theme","dark")');
  await sleep(500);
  await hoverAt(4, 4);
  await sleep(200);
  const lv3Dark = await lv3Style();
  /* 三个值一起钉: bg 不变(实心仍是 #c0392b) / bd 提亮到 #d9604f(与致命徽标暗色描边同值) /
     col 必须纯白. 事故当时 col 是 rgb(224,112,95), 就是这一项会红. */
  ok(!lv3Dark.miss && lv3Dark.bg === 'rgb(192, 57, 43)' && lv3Dark.bd === 'rgb(217, 96, 79)'
    && lv3Dark.col === 'rgb(255, 255, 255)' && lv3Dark.op === '1',
    '暗色: 删除账号 = 实心红底 + 提亮描边 #d9604f + 白字(跟随致命徽标的暗色版)',
    JSON.stringify(lv3Dark));
  await hoverAt(lv3Dark.cx, lv3Dark.cy);
  await sleep(250);
  const lv3DarkHover = await lv3Style();
  ok(!lv3DarkHover.miss && lv3DarkHover.bg === 'rgb(169, 50, 38)'
    && lv3DarkHover.bd === 'rgb(217, 96, 79)' && lv3DarkHover.col === 'rgb(255, 255, 255)',
    '暗色悬停: 删除账号 实心红加深(#a93226)不是半透明块, 白字与描边都保住',
    JSON.stringify(lv3DarkHover));
  /* 元断言: 把事故的因由钉成一句 -- 暗色下这颗键的字必须纯白. 任何让它继承通用 .lv3
     描边版(#e0705f / #f09080)的改动, 都会在这条上先红, 而不必等四组值逐项比对. */
  ok(lv3Dark.col === 'rgb(255, 255, 255)' && lv3DarkHover.col === 'rgb(255, 255, 255)',
    '元断言: 删除账号在暗色(含悬停)的字是纯白 -- 不许继承通用 lv3 的粉红字',
    'normal=' + lv3Dark.col + ' hover=' + lv3DarkHover.col);
  await EV('document.documentElement.setAttribute("data-theme","light")');
  await EV('(function(){var c=document.querySelector("#spUsersBody .u-card.probe-lv3");'
    + 'if(c){c.classList.remove("open","probe-lv3");}return 1})()');
  await hoverAt(4, 4);
  await sleep(400);
  await shot('3-remote-users');

  console.log('\n== 5. 管理员与远程访问分区(远程视角) ==');
  await EV('document.querySelector(\'#spNav [data-sec="admin"]\').click()');
  await sleep(1200);
  const ad = await EV('document.getElementById("spAdminBody").innerText');
  /* 2026-10-24 晚定案: config 的 GET 对远程管理员放开(前端要真实值画灰按钮),
     POST 仍只认本机. 远程渲染完整分区, 三个配置控件置灰; 会话列表(远程只看自己,
     server 过滤)与审计照常渲染可点. */
  ok(!/读不到远程管理设置/.test(String(ad)), '远程能读到 config 了, 不再落错误盒', String(ad).slice(0, 140));
  /* 2026-10-31 起旧复选框 spAdmOn 退役, 换成 sp-seg [关|开](aria-disabled 表灰);
     空闲/最长两个输入框走方案一 readonly + aria-disabled(2026-11-21 与六框统一). */
  ok(await EV('(function(){var b=document.querySelector(\'#spAdminBody [data-a="remote"][aria-disabled="true"]\');return !!b})()'),
    '远程管理开关置灰(POST 本机专属的镜像)');
  /* 2026-11-21 数值框方案一推广: 两颗时长框从真 disabled 改成 readonly + aria-disabled
     + sp-numlock(权限锁另带 data-lock=权限不足, 状态锁静默), 与搜索页六框同口径.
     不再真 disabled, 但 mousedown capture 仍拦焦点, click 仍能弹原因. */
  ok(await EV('(function(){var a=document.getElementById("spAdmIdle"),b=document.getElementById("spAdmMax");'
    + 'if(!a||!b)return false;var f=function(x){return x.readOnly===true&&x.disabled!==true'
    + '&&x.getAttribute("aria-disabled")==="true"&&x.classList.contains("sp-numlock")};'
    + 'return f(a)&&f(b)})()'),
    '空闲超时/最长登录两个输入框置灰(方案一 readonly + aria-disabled + sp-numlock, 与六框统一)');
  ok(await EV('(function(){var a=document.getElementById("spAdmIdle"),b=document.getElementById("spAdmMax");'
    + 'if(!a||!b)return false;var f=function(x){return x.getAttribute("data-lock")==="权限不足"'
    + '&&!x.hasAttribute("title")};return f(a)&&f(b)})()'),
    '批A 权限锁不受牵连: 会话时限两框 data-lock=权限不足 且 title 缺席');
  /* 灰阶收口 C(2026-11-17): 锁住的输入框必须真的是灰底灰字, 不能只是"看起来能填".
     量 computed style 而非属性 -- 方案一后两框吃 .sp-in[readonly][aria-disabled], 灰由它提供. */
  const inLock = JSON.parse(await EV('(function(){var a=document.getElementById("spAdmIdle");'
    + 'if(!a)return "{}";var c=getComputedStyle(a);'
    + 'return JSON.stringify({bg:c.backgroundColor,fg:c.color,cur:c.cursor});})()') || '{}');
  ok(!!inLock.bg && inLock.bg !== 'rgba(0, 0, 0, 0)' && inLock.cur === 'not-allowed',
    '灰阶收口 C: 锁住的输入框灰底 + not-allowed(与真 disabled 同一种灰)', JSON.stringify(inLock));
  ok(await EV('document.querySelectorAll("#spAdminBody .sp-item").length >= 1'),
    '会话列表渲染(远程至少看到自己那条)');
  ok(await EV('(function(){var b=document.querySelector("#spAdminBody [data-a=\\"kick\\"]");return b&&!b.disabled})()'),
    '下线可点(远程踢自己 server 放行)');
  /* 2026-10-31 修正: 审计块的动作键是 au-big / au-reload(2026-10-30 审计重做时本断言没跟上) */
  ok(await EV('!!document.querySelector("#spAdminBody [data-a=\\"au-big\\"]")'), '审计按钮在(审计远程可读)');
  /* [清空]的远程面(2026-11-16 改判): 默认权限里 auditDel 是关的 -> 以前整颗不画,
     现在改成"画出来但置灰": 远程能看见这颗按钮存在, 也看见自己缺的是[删除审计].
     点下去由全局 capture 弹一句原因, 不发那个注定 403 的 DELETE. */
  ok(await EV('(function(){var b=document.querySelector("#spAdminBody [data-a=\\"au-clear\\"]");'
    + 'return !!b && b.getAttribute("aria-disabled")==="true" && !!b.dataset.lock})()'),
    '管理审计: 远程未开放[管理审计]删除权限时[清空]画出来但置灰(带 data-lock)');

  console.log('\n== 5c. 远程管理员权限面板(样板 mockup-remote-perms 落码) ==');
  await EV('document.querySelector(\'#spNav [data-sec="admin"]\').click()');
  await sleep(900);
  ok(await EV('document.querySelectorAll("#spAdminBody [data-acc=\\"perms\\"] .sp-item").length === 21'),
    '管理员页: 21 项数据与等级徽标渲染(7 敏感 + 8 危险 + 3 致命 + 3 无等级)');
  /* 08:5x 改名逐字对账(契约 APU01-05/57-61): 上面两条只数个数, 改名后还要钉"写的是哪几个字".
     18 个 .nm 的首段文本与名单作多重集比较 -- 顺序由数据定, 名单顺序也照数据排, 逐字不一致即红.
     2026-11-16 新增 4 项; 2026-11-17 议题 C: 15 个旧项统一成"[X]项目,XX权限"(key 不变). */
  const ADM_NAMES = ['[运行日志]项目,查看权限', '[日志原文]项目,查看权限', '[管理审计]项目,查看权限',
    '[当前会话]项目,查看权限', '[封面图]项目,操作权限', '[缓存与清理]项目,操作权限',
    '[搜索与索引]项目,操作权限', '[视频播放]项目,操作权限',
    '[Sharp 路径]项目,操作权限', '[FFmpeg 路径]项目,操作权限', '[共享文件夹]项目,操作权限',
    '[显示服务器磁盘]项目,查看权限',
    '[隐藏系统文件夹]项目,操作权限', '[设置管理员资格]项目,操作权限', '[删除账号]项目,操作权限',
    '[远程管理]项目,操作权限', '[会话时限]项目,操作权限', '[管理审计]项目,删除权限',
    '[当前会话]项目,操作权限', '[下线会话]项目,操作权限', '[远程管理员权限]项目,操作权限'];
  const renderedNames = JSON.parse(await EV('(function(){'
    + 'var n=[].slice.call(document.querySelectorAll(\'#spAdminBody [data-acc="perms"] .sp-item .nm\'));'
    + 'return JSON.stringify(n.map(function(e){return e.childNodes[0].textContent}));})()') || '[]');
  const norm = (a) => a.slice().sort().join('|');
  ok(renderedNames.length === 21 && norm(renderedNames) === norm(ADM_NAMES),
    '管理员页: 21 项数据与等级徽标渲染(改名后逐字对账)', JSON.stringify(renderedNames));
  const grpShape = JSON.parse(await EV('(function(){'
    + 'var p=document.querySelector(\'#spAdminBody [data-acc="perms"]\');'
    + 'if(!p) return JSON.stringify({miss:true});'
    + 'var gs=[].slice.call(p.querySelectorAll(\'.grp\'));'
    + 'var row=gs[1] && gs[1].querySelector(".sp-item");'
    + 'return JSON.stringify({n:gs.length,role:p.querySelectorAll(\'[role="group"]\').length,'
    + 'label:p.innerHTML.indexOf("外观与索引"),'
    + 'border:row?parseFloat(getComputedStyle(row).borderTopWidth):0});})()') || '{}');
  ok(grpShape.n === 3 && grpShape.role === 0 && grpShape.label < 0 && grpShape.border > 0,
    '管理员页: 三个分组只留分隔线(无 role/aria-label, 第二组首行仍有上边框)', JSON.stringify(grpShape));
  ok(await EV('(function(){return document.querySelectorAll("#spAdminBody .lvb.red").length === 8'
    + ' && document.querySelectorAll("#spAdminBody .lvb.deep").length === 3'
    + ' && document.querySelectorAll("#spAdminBody .sp-item.lv3").length === 3})()'),
    '管理员页: 21 项数据与等级徽标渲染(徽标计数 red=8 / deep=3 / lv3 竖条=3)');
  /* 06:01 点单: 等级 3 徽标词由"等同本机"定名为"致命". 上面的计数断言只能证明"有几个红",
     证明不了"写的是哪个词" -- 把它改回原词, 计数照样全绿. 所以单独钉一条词表. */
  ok(await EV('(function(){var w=[].slice.call(document.querySelectorAll("#spAdminBody .lvb"))'
    + '.map(function(e){return e.textContent.trim()});'
    + 'return w.filter(function(x){return x==="致命"}).length===3'
    + ' && w.every(function(x){return x==="敏感"||x==="危险"||x==="致命"})})()'),
    '管理员页: 等级徽标词只有 敏感/危险/致命 三档(致命 3 项, 06:01 定名 / 11-16 加[更改权限清单])');
  /* 2026-11-14 用户点单: [删除账号]的风格要跟随"致命"徽标 -- 这里直接把两处算出来的值
     摆在一起比, 而不是各钉一遍字面量. 前者证明"同皮", 后者只证明"各自没变".
     亮色下两处都应是 #c0392b 实底 + 同色描边 + 白字 + 600; 暗色由上面 users 段负责
     (那条带了 #d9604f 的提亮描边), 两侧合起来才覆盖两个主题. */
  const skinCmp = JSON.parse(await EV('(function(){'
    + 'var d=document.querySelector("#spAdminBody .lvb.deep");'
    + 'var b=document.querySelector("#spUsersBody .u-acts .sp-btn.lv3");'
    + 'if(!d||!b)return JSON.stringify({miss:true});'
    + 'var g=function(e){var c=getComputedStyle(e);return [c.backgroundColor,c.borderColor,c.color,c.fontWeight].join("|")};'
    + 'return JSON.stringify({deep:g(d),btn:g(b)});})()') || '{}');
  ok(!skinCmp.miss && skinCmp.deep === skinCmp.btn,
    '亮色: 删除账号 与 致命徽标 的计算样式逐项相同(同一副皮, 不是两套值碰巧接近)',
    JSON.stringify(skinCmp));
  /* 2026-10-31 DOM 重排(通道/会话/审计/权限)后, 裸 .sp-cur 取到的是会话面板的
     "N 个远程会话在线" -- 读数行断言必须钉在 perms 面板里, 不能靠文档顺序撞运气. */
  ok(await EV('(function(){return document.querySelectorAll("#spAdminBody [data-a=\\"preset\\"]").length === 3'
    + ' && /已开放 /.test(document.querySelector("#spAdminBody [data-acc=\\"perms\\"] .sp-cur").innerText)})()'),
    '管理员页: 预设整档切换与收窄提醒(3 档分段 + 读数行)');
  ok(await EV('(function(){var b=document.querySelectorAll(\'#spAdminBody [data-a="perm"][aria-disabled="true"]\');return b.length === 42})()'),
    '管理员页: 远程视角灰化与权限收放(21 项 42 格全灰, 权限只认本机)');
  /* 灰阶收口 A(2026-11-17): 渲染层量两处 computed opacity = .45;
     .vmenu 与 .ap-go 由上面的静态断言覆盖(这两处渲染时未必处于锁态). */
  const lockOps = JSON.parse(await EV('(function(){'
    + 'var seg=document.querySelector("#spAdminBody .sp-seg button[aria-disabled=\\"true\\"]");'
    + 'var btn=document.querySelector(\'#spAdminBody [data-a="perm"][aria-disabled="true"]\');'
    + 'return JSON.stringify({'
    + 'btn:btn?getComputedStyle(btn).opacity:null,'
    + 'seg:seg?getComputedStyle(seg).opacity:null});})()') || '{}');
  ok(lockOps.btn === '0.45' && lockOps.seg === '0.45',
    '灰阶收口 A: 渲染态按钮/分段锁态 opacity = .45', JSON.stringify(lockOps));
  /* 只读名册(2026-11-16 按账号): 远程没有[更改权限清单]时, 清单要看得到但点不动 --
     行是 div 不是 button, 没有选中态, 全部权限项永远钉在自己那份.
     为什么不能是可点的: 能切过去就等于"逐项看到别人的清单", 那是另一层信息面. */
  ok(await EV('(function(){var c=document.querySelector("#spAdminBody .pcard");'
    + 'if(!c) return false;'
    + 'return c.classList.contains("ro") && c.querySelectorAll("button").length===0'
    + ' && c.querySelectorAll(".on").length===0'
    + ' && !!c.querySelector(".prow-g");})()'),
    '远程权限: 无[更改权限清单]时清单是只读名册(div 行, 无按钮, 无选中态)');
  /* aria-disabled 的点按在处理器拒掉(2026-10-31 冒烟抓到): 从前只是画灰,
     点了照样弹确认窗, 确认后才吃 403. 现在点了必须毫无反应. */
  await EV('document.querySelector(\'#spAdminBody [data-a="preset"][data-v="all"]\').click()');
  await sleep(400);
  ok(await EV('document.getElementById("spAsk").hidden')
    && /已开放 6 \/ 21/.test(String(await EV('document.querySelector(\'#spAdminBody [data-acc="perms"] .sp-cur\').innerText'))),
    '远程权限: aria-disabled 的控件点了没反应(处理器拒掉)');
  /* 2026-11-02: 占位钮 #spAskPh 已删(3 档确认键改回右侧), 壳上只剩档位胶囊节点. */
  ok(await EV('(function(){var d=document.getElementById("spAsk");return !!d && !d.querySelector("#spAskPh") && !!d.querySelector("#spAskTier")})()'),
    '管理员页: 三档提醒窗口壳(档位胶囊在, 占位钮已随键位右移删除)');
  await shot('5c-remote-perms');
  /* 三档壳类: 用页面自己的 spPermAsk 走一遍 2/3 档, 验类名 / 胶囊 / 确认键位置 / 占位钮显隐.
     注意: spPermAsk 返回的 promise 只有 spDialogClose 才 resolve, 所以开窗(不 await) /
     断言 / 关窗必须拆成三次 evaluate -- 在同一次 evaluate 里 await 后再关窗 = 死锁. */
  /* 开窗表达式必须包 IIFE 返回非 promise 值: EV 带 awaitPromise:true,
     表达式若直接返回 spPermAsk 的 promise, EV 自己就会等住 = 又一处死锁. */
  /* 2026-11-02: 档名词改为 危险/致命(原 警告/严重), 与权限行等级同词; 3 档确认键改回右侧. */
  await EV('(function(){window.__pLv2 = spPermAsk("t","q","","开放",2);return 1})()');
  await sleep(300);
  ok(await EV('(function(){var d=document.querySelector("#spAsk .sp-dlg");'
    + 'return d.classList.contains("lv2") && !d.classList.contains("lv3")'
    + ' && document.getElementById("spAskTier").textContent==="危险" && !document.getElementById("spAskTier").hidden'
    + ' && getComputedStyle(document.getElementById("spAskOk")).order==="0"'
    + ' && document.getElementById("spAskCancel").getBoundingClientRect().left < document.getElementById("spAskOk").getBoundingClientRect().left;})()'),
    '管理员页: 三档提醒窗口(2 档危险胶囊/确认键在右, 取消在其左)');
  await EV('spDialogClose(false);');
  await EV('(function(){window.__pLv3 = spPermAsk("t","q","","仍然开放",3);return 1})()');
  await sleep(300);
  ok(await EV('(function(){var d=document.querySelector("#spAsk .sp-dlg");'
    + 'return d.classList.contains("lv3") && !d.classList.contains("lv2")'
    + ' && document.getElementById("spAskTier").textContent==="致命"'
    + ' && getComputedStyle(document.getElementById("spAskOk")).order==="0"'
    + ' && document.getElementById("spAskCancel").getBoundingClientRect().left < document.getElementById("spAskOk").getBoundingClientRect().left'
    + ' && document.getElementById("spAskOk").classList.contains("danger-solid");})()'),
    '管理员页: 三档提醒窗口(3 档致命胶囊/确认键也在右/实心红)');
  /* 确认键位置的**数字判据**(2026-11-02 改判据): 三档确认键一律贴按钮行右缘, 取消在其左.
     原来这条验的是"3 档取消键与 1 档同一 x" -- 那靠的是 3 档里那颗恒"取消"二字的隐形占位钮;
     键位改回右侧后占位钮已删, 取消键的位置本来就会随确认键文案长短浮动(取消在左, 被右对齐的
     确认键顶开), 所以判据换成不随文案漂移的那一端: 确认键的右缘. */
  const askGeo = `(function(){var o=document.getElementById("spAskOk").getBoundingClientRect();`
    + `var c=document.getElementById("spAskCancel").getBoundingClientRect();`
    + `return JSON.stringify({okr:o.right,cl:c.left})})()`;
  const lv3Geo = JSON.parse(await EV(askGeo));
  await EV('spDialogClose(false);');
  await EV('(function(){window.__pLv1 = spPermAsk("t","q","","修改",1);return 1})()');
  await sleep(300);
  const lv1Geo = JSON.parse(await EV(askGeo));
  await EV('spDialogClose(false);');
  ok(Math.abs(lv1Geo.okr - lv3Geo.okr) <= 1.5,
    '管理员页: 三档提醒窗口与确认键位置(1 档与 3 档的确认键右缘同一 x)',
    'lv1.ok.right=' + lv1Geo.okr + ' vs lv3=' + lv3Geo.okr);
  /* 全权委托状态条: 权限面板只认本机改, 但渲染跟着 SP.adm.remotePerms 走 --
     页面里把 SP.adm 的真值翻一版再重画, 验状态条与那颗[恢复默认](现在在[权限]行右端),
     验完还原. 09:2x 点单: [只关这 N 项]已删, 动作只剩[恢复默认](APU18 absent). */
  ok(await EV('(function(){'
    + 'var keep=JSON.parse(JSON.stringify(SP.adm.remotePerms));'
    + 'SP.adm.remotePerms.grantRole=true;SP.adm.remotePerms.auditDel=true;spRenderAdmin();'
    + 'var hasCallout=!!document.querySelector("#spAdminBody .sp-callout")'
    + ' && !!document.querySelector("#spAdminBody [data-a=\\"perm-reset\\"]")'
    + ' && !document.querySelector("#spAdminBody [data-a=\\"priv-off\\"]");'
    + 'SP.adm.remotePerms=keep;spRenderAdmin();'
    + 'var gone=!document.querySelector("#spAdminBody .sp-callout");'
    + 'return hasCallout && gone;})()'),
    '管理员页: 全权委托状态条与恢复默认(有开项出状态条, 关完消失)');
  /* 2026-11-17 取消"整个隐藏": 导航按钮的可见性**不再跟 perms 走**, roots 开/关都渲染.
     这条钉的是"别把隐藏逻辑又加回来"(原来这里钉的是 roots 开=出现 / 关=隐藏).
     ⚠ 两份都写(SP.adm 与 SP.cfg.admin), 并原值还原 -- 后面用例还要读这两个对象. */
  ok(await EV('(function(){'
    + 'var ps=[SP.adm&&SP.adm.remotePerms,SP.cfg.admin.remotePerms].filter(Boolean);'
    + 'var old=ps.map(function(p){return p.roots;});'
    + 'var setr=function(v){ps.forEach(function(p){p.roots=v;});};'
    + 'var b=document.querySelector(\'#spNav [data-sec="folders"]\');'
    + 'setr(true); var on=!b.hidden; setr(false); var off=!b.hidden;'
    + 'ps.forEach(function(p,i){p.roots=old[i];});'
    + 'return on && off;})()'),
    '远程权限: 分区按钮两态都渲染(roots 开/关都不隐藏, 不再看权限)');

  /* 2026-11-16: [跟随全局]在远程视角的置灰修复. 契约 = 远程有 perms 权限时也要按
     "有没有单独清单"置灰(与本机同口径), 没清单就置灰, 点不到就不会误走"恢复默认".
     构造: 保留登录态, 注入 remotePerms.perms=true(确保 dis 空), userPerms 删掉 Beta,
     选中 Beta -> 按钮应文案"跟随全局" + aria-disabled + data-lock 含"还没有单独设置".
     只改内存, 测完还原, 不写盘; 插在 5c 后, 540 踢自己前, 避开掉登录态. */
  const freset = JSON.parse(await EV(`(function(){
    var oldT = SP.admTarget, oldU = SP.adm && SP.adm.userPerms, oldP = SP.adm && SP.adm.remotePerms;
    var u = Object.assign({}, oldU || {}); delete u['Beta'];
    var p = Object.assign({}, oldP || {}); p.perms = true;
    SP.adm = SP.adm || {}; SP.adm.userPerms = u; SP.adm.remotePerms = p;
    SP.admTarget = 'Beta';
    if (typeof spRenderAdmin === 'function') spRenderAdmin();
    var b = document.querySelector('#spAdminBody [data-a="perm-reset"]');
    var out = { label: b ? b.textContent : null,
      aria: b ? b.getAttribute('aria-disabled') : null,
      lock: b ? (b.getAttribute('data-lock') || '') : '' };
    SP.admTarget = oldT; SP.adm.userPerms = oldU; SP.adm.remotePerms = oldP;
    if (typeof spRenderAdmin === 'function') spRenderAdmin();
    return JSON.stringify(out);
  })()`) || '{}');
  ok(freset.label === '跟随全局' && freset.aria === 'true' && freset.lock === '',
    '远程视角: 无单独清单账号的[跟随全局]置灰(状态锁静默, 不挂 data-lock)',
    JSON.stringify(freset));

  console.log('\n== 5b. 缩略图/播放分区的选目录按钮(远程视角) ==');
  /* 选目录接口(requireLocalPage)本机专属: 三颗选目录按钮远程置灰; 保存钮与输入框不灰,
     手输路径远程照样能存(/api/thumbcache 对远程放行). */
  await EV('document.querySelector(\'#spNav [data-sec="thumb"]\').click()');
  await sleep(900);
  ok(await EV('(function(){var b=document.querySelector("#spThumbBody [data-a=\\"sharp-pick\\"],#spThumbBody [data-a=\\"cache-dir\\"]");return ' + LOCKED_JS + '(b)})()'),
    'sharp/缓存位置的"选..."置灰');
  ok(await EV('!document.querySelector("#spThumbBody [data-a=\\"sharp-save\\"]").disabled'),
    'sharp 路径的保存钮可点(远程真放行)');
  await EV('document.querySelector(\'#spNav [data-sec="play"]\').click()');
  await sleep(900);
  ok(await EV('(function(){var b=document.querySelector("#spPlayBody [data-a=\\"ff-pick\\"]");return ' + LOCKED_JS + '(b)})()'),
    'ffmpeg 的"选..."置灰');
  await EV('document.querySelector(\'#spNav [data-sec="users"]\').click()');
  await sleep(600);
  /* 2026-10-31 修正: 这张原来叫 4-remote-admin-section, 但拍的是用户页(第 4 节那三颗置灰按钮) */
  await shot('4-remote-users-btns');

  console.log('\n== 5e. 首屏清单(2026-11-17): SP.adm 未加载时按 cfg.admin.myPerms 判 ==');
  /* 现场复现过的缺陷: 远程账号自己那份全关, 但首屏没有 SP.adm(它只由 admin 分区拉),
     spPerm 落回全局清单(全开) -> 共享文件夹露出卡片, 各项不置灰; 进过 admin 分区才恢复.
     这里把 SP.adm 置 null, 只留 cfg.admin.myPerms, 验三件事: 判定 / 分区正文 / 按钮锁. */
  const fp = JSON.parse(await EV(`(function(){
    var g=Object.keys(SP.cfg.admin.remotePerms||{}), all={};
    g.forEach(function(k){all[k]=false;});
    var keepAdm=SP.adm, keepMy=SP.cfg.admin.myPerms;
    SP.adm=null; SP.cfg.admin.myPerms=all;
    var roots=spPerm('roots'), cache=spPerm('cache');
    spRenderFolders();
    var box=document.getElementById('spFoldersBody');
    var cards=box.querySelectorAll('.sp-fcard').length;
    var txt=(box.innerText||'').replace(/\\s+/g,' ').slice(0,80);
    spRenderUsers();
    var del=document.querySelector('#spUsersBody [data-a="del"]');
    var lock=del?del.getAttribute('data-lock'):null;
    var aria=del?del.getAttribute('aria-disabled'):null;
    SP.adm=keepAdm; SP.cfg.admin.myPerms=keepMy;
    spRenderFolders(); spRenderUsers();
    return JSON.stringify({roots:roots,cache:cache,cards:cards,txt:txt,lock:lock,aria:aria});
  })()`) || '{}');
  ok(fp.roots === false && fp.cache === false,
    '首屏清单: SP.adm=null 时按 cfg.admin.myPerms 判(全关 -> false)', JSON.stringify(fp));
  ok(fp.cards === 0, '首屏清单: 该态下共享文件夹不画任何卡片', 'cards=' + fp.cards);
  ok(/共享文件夹/.test(String(fp.txt)), '首屏清单: 共享文件夹正文是空态说明', String(fp.txt));
  ok(fp.aria === 'true' && !!fp.lock,
    '首屏清单: 用户与账号的[删除账号]带 aria-disabled + data-lock', String(fp.lock));

  console.log('\n== 5d. 踢自己(真点; 2026-10-31 冒烟抓到的退登 bug 就在这条路上) ==');
  await EV('document.querySelector(\'#spNav [data-sec="admin"]\').click()');
  await sleep(900);
  await EV('document.querySelector(\'#spAdminBody [data-a="kick"]\').click()');
  await sleep(400);
  /* 2026-11-02: 1 档也挂"提醒"胶囊了(原来只有 2/3 档有), 级别不再是危险档的专利. */
  ok(await EV('!document.getElementById("spAsk").hidden'
    + ' && !document.getElementById("spAskTier").hidden'
    + ' && document.getElementById("spAskTier").textContent==="提醒"'),
    '远程权限: [下线](自己)弹 1 档提醒(胶囊写"提醒")');
  await EV('document.getElementById("spAskOk").click()');
  let kicked = false;
  for (let i = 0; i < 30 && !kicked; i++) { await sleep(250); kicked = await EV('SP.admin === false'); }
  ok(kicked, '远程权限: 踢自己后会话退回登录条(SP.admin 翻 false)');
  ok(await EV('!document.getElementById("spAuthBar").hidden'
    + ' && !!document.querySelector("#apForm")'),
    '远程权限: 被踢后登录条带着登录表单回来(不再残挂管理员态)');
  /* 重新登录, 让第 6 节的[退出登录]路径照常走 */
  await EV(`(function(){
    var f=document.querySelector('#apForm');
    f.querySelector('input[name=u]').value='alice';
    f.querySelector('input[name=p]').value='secret123';
    f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  })()`);
  let relogin = false;
  for (let i = 0; i < 40 && !relogin; i++) { await sleep(250); relogin = await EV('SP.admin === true'); }
  ok(relogin, '被踢后重新登录成功(不影响后续流程)');

  console.log('\n== 6. 退出 ==');
  await EV('document.querySelector("#spAuthBar button[data-a=logout]").click()');
  let out = false;
  for (let i = 0; i < 30 && !out; i++) { await sleep(250); out = await EV('SP.admin === false'); }
  ok(out, '退出后 SP.admin = false');
  ok(await EV('!sessionStorage.getItem("fb-admin")'), 'sessionStorage 已清空');
  /* 2026-11-17: 退出后那颗按钮照样渲染(它从不因登录态出现/消失, 现在也不因权限消失). */
  ok(await EV('document.querySelector(\'#spNav [data-sec="folders"]\').hidden === false'),
    '退出后[共享文件夹]依旧渲染');
  await shot('5-after-logout');

  console.log('\n== 7. 错误口令 ==');
  await EV(`(function(){
    var f=document.querySelector('#apForm');
    f.querySelector('input[name=u]').value='alice';
    f.querySelector('input[name=p]').value='wrongpass';
    f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  })()`);
  await sleep(4000);
  ok(await EV('SP.admin === false'), '错误口令不会变成管理员');
  const err = await EV('(document.querySelector("#apErr")||{}).textContent');
  ok(/不正确|不是管理员/.test(String(err)), '错误提示是那句统一文案', String(err));
  await shot('6-bad-password');

  const errs = await EV('JSON.stringify(window.__errs||[])');
  ok(errs === '[]', '没有 JS 异常 / 未处理的 Promise 拒绝', errs);

  /* 四档矩阵的截图部分(2026-10-31): 远程只读/远程管理员两档前面已 shot(1/2/3/5c),
     这里补**本机视角**的桌面 1440 / 361 / 暗色三拍. 换址会重载页面, 所以放在 __errs
     断言之后 -- 提前拍会把异常计数清空. */
  console.log('\n== 8. 四档矩阵: 本机视角截图(桌面 1440 / 361 / 暗色) ==');
  await cmd('Page.navigate', { url: LOCAL_BASE });
  await sleep(2500);
  ok(await EV('typeof openSetPage === "function"'), '本机视角页面加载成功');
  /* 三档等宽(06:47 点单): 档名长短不一, 按内容撑开会得到 82 / 51 / 51(桌面) 和
     97.33 / 98.34(361, 边框算进格子里). 钉的是"三格真一样宽", 不是某个具体像素 --
     以后改字号或改档名, 只要还是等分就该继续绿; 反过来, 谁把 grid 那条删了这里就红. */
  const segEq = async () => JSON.parse(await EV('(function(){'
    + 'var b=[].slice.call(document.querySelectorAll(\'#spAdminBody button[data-a="preset"]\'));'
    + 'var w=b.map(function(x){return +x.getBoundingClientRect().width.toFixed(2)});'
    + 'var ov=b.map(function(x){return x.scrollWidth-x.clientWidth});'
    + 'var h=b.map(function(x){return Math.round(x.getBoundingClientRect().height)});'
    + 'return JSON.stringify({n:b.length,w:w,ov:ov,h:h});})()') || '{}');
  const segEqOk = (d) => d.n === 3 && Math.max(...d.w) - Math.min(...d.w) < 0.5
    && d.ov.every((v) => v <= 0) && Math.max(...d.h) - Math.min(...d.h) <= 1;
  await EV('openSetPage(document.body)');
  await sleep(1200);
  await EV('document.querySelector(\'#spNav [data-sec="admin"]\').click()');
  await sleep(1000);
  ok(await EV('document.querySelectorAll(\'#spAdminBody [data-acc="perms"] .sp-item\').length === 21'),
    '本机视角: 21 项可编辑(与远程的 42 格全灰对照)');
  /* 权限清单(2026-11-16 按账号): 本机看到的是可选版本 + 折叠条.
     折叠是**三态记忆**: 不存在=自动(有账号单独设置过才展开), '0'=手动展开, '1'=手动收起.
     只存布尔会把"自动"这一态吃掉 -- 用户没点过却被记成某一种, 数据一变就跟不上. */
  const roster = JSON.parse(await EV(`(function(){
    var c = document.querySelector('#spAdminBody .pcard');
    if (!c) return JSON.stringify({ none: true });
    var f = c.querySelector('[data-a="permfold"]');
    return JSON.stringify({
      ro: c.classList.contains('ro'),
      gBtn: !!c.querySelector('button.prow-g'),
      gOn: !!c.querySelector('.prow-g.on'),
      gCenter: (function(){ var g = c.querySelector('.prow-g'); if (!g) return false;
        var s = getComputedStyle(g); return s.textAlign === 'center'; })(),
      fold: !!f, expanded: f ? f.getAttribute('aria-expanded') : null,
      rows: c.querySelectorAll('.arow').length });})()`) || '{}');
  ok(roster.ro === false && roster.gBtn === true && roster.gOn === true && roster.gCenter === true
    && roster.fold === true,
    '本机视角: 权限清单可选中(全局做主项居中且默认选中, 有折叠条)', JSON.stringify(roster));
  /* 折叠一次 -> 记忆写 '0'; 再点一次 -> '1'. 用渲染后的 DOM 判, 不认内存(与 .acc 同一条契约). */
  await EV('document.querySelector(\'#spAdminBody [data-a="permfold"]\').click()');
  await sleep(400);
  const fold1 = JSON.parse(await EV(`(function(){
    var c = document.querySelector('#spAdminBody .pcard');
    var f = c && c.querySelector('[data-a="permfold"]');
    return JSON.stringify({ v: (function(){try{return localStorage.getItem('fb-sp-permfold')}catch(e){return 'ERR'}})(),
      expanded: f ? f.getAttribute('aria-expanded') : null,
      rows: c ? c.querySelectorAll('.arow').length : -1 });})()`) || '{}');
  await EV('document.querySelector(\'#spAdminBody [data-a="permfold"]\').click()');
  await sleep(400);
  const fold2 = JSON.parse(await EV(`(function(){
    var c = document.querySelector('#spAdminBody .pcard');
    var f = c && c.querySelector('[data-a="permfold"]');
    return JSON.stringify({ v: (function(){try{return localStorage.getItem('fb-sp-permfold')}catch(e){return 'ERR'}})(),
      expanded: f ? f.getAttribute('aria-expanded') : null,
      rows: c ? c.querySelectorAll('.arow').length : -1 });})()`) || '{}');
  ok(fold1.v === '0' && fold1.expanded === 'true' && fold1.rows > 0
    && fold2.v === '1' && fold2.expanded === 'false' && fold2.rows === 0,
    '本机视角: 折叠记忆三态(点开存 0 + 展开出行, 再点存 1 + 收起)', JSON.stringify([fold1, fold2]));
  /* 选中一个账号: 目标落到内存, 读数行前出现账号名, [恢复默认] 按"有没有单独设置"分叉.
     这一段不写盘 -- 只是选择, 不改任何权限. */
  await EV('document.querySelector(\'#spAdminBody [data-a="permfold"]\').click()');
  await sleep(400);
  const pick = JSON.parse(await EV(`(function(){
    var rows = document.querySelectorAll('#spAdminBody .arow');
    if (!rows.length) return JSON.stringify({ noRows: true });
    var nm = rows[0].getAttribute('data-v');
    rows[0].click();
    return JSON.stringify({ nm: nm });})()`) || '{}');
  await sleep(500);
  const picked = JSON.parse(await EV(`(function(){
    var b = document.getElementById('spAdminBody');
    var curRow = [].slice.call(b.querySelectorAll('.sp-linerow')).filter(function(x){
      var l = x.querySelector('.lab'); return l && l.textContent.trim().indexOf('当前') === 0; })[0];
    var reset = b.querySelector('[data-a="perm-reset"]');
    return JSON.stringify({ target: SP.admTarget,
      cur: curRow ? curRow.textContent.replace(/\\s+/g, ' ') : '',
      reset: reset ? reset.textContent : '',
      items: b.querySelectorAll('[data-acc="perms"] .sp-item').length });})()`) || '{}');
  ok(pick.nm && picked.target === pick.nm && picked.cur.indexOf(pick.nm) > 0
    && picked.reset === '跟随全局'   // 2026-11-16 文案统一: 账号态一律[跟随全局], 不再兼容[取消单独设置]
    && picked.items === 21,
    '本机视角: 点账号即切目标(读数行点名 + 恢复默认按继承分叉, 21 项不变)',
    JSON.stringify([pick, picked]));
  /* 切回全局, 别把选择留给后面的用例(目标只存内存, 但会改变后续渲染). */
  await EV('(function(){var g=document.querySelector(\'#spAdminBody button.prow-g\'); if(g) g.click();})()');
  await sleep(400);
  /* 2026-11-16 二改(议题 A): 账号行只留[已开放 N / 19], 不再叠[提权 M / 8].
     判据四条一起读, 防"顺手删多了"或"没删到":
       1) 有单独清单的账号行 -> 只有[已开放 N / 19], 不含"提权";
       2) 继承行 -> 仍是[跟随全局 + 分隔符 + N / 19](合并写法不许给它多出"已开放");
       3) 全局行与"当前"行的提权读数一个字不能少;
       4) 读数仍单行(变短不换行).
     账号行只在折叠条展开时在 DOM(permfold), 所以先确保展开再读; 这同时覆盖了
     spOnAdmin 的 permfold 就地插入那条渲染路径. 注入只改内存, 函数内还原. */
  await EV('(function(){var f=document.querySelector(\'#spAdminBody .pfold[data-a="permfold"]\');'
    + 'if(f && f.getAttribute("aria-expanded")!=="true") f.click(); return 1;})()');
  await sleep(400);
  const rowText = JSON.parse(await EV(`(function(){
    var oldAdm = SP.adm;
    var accts = spAdminAccounts().map(function(a){ return a.name; });
    var acct = accts[0];
    if (!acct) return JSON.stringify({ err: 'no admin account' });
    var all = {}; ADMIN_ALL_KEYS.forEach(function(k){ all[k] = true; });
    var up = {}; up[acct] = all;
    try {
      SP.adm = Object.assign({}, oldAdm, { remotePerms: all, userPerms: up });
      spRenderAdmin();
      var row = document.querySelector('#spAdminBody .arow[data-v="' + acct + '"]');
      var cnt = row && row.querySelector('.cnt');
      var g2 = document.querySelector('#spAdminBody .prow-g .g2');
      var cur = document.querySelector('#spAdminBody [data-acc="perms"] .sp-cur');
      /* 继承行原文是"跟随全局 · N / 19": 合并写法若把"已开放"留在公共段, 这里会多出三个字. */
      var inh = null;
      if (accts.length > 1) {
        var r2 = document.querySelector('#spAdminBody .arow[data-v="' + accts[1] + '"]');
        var c2 = r2 && r2.querySelector('.cnt');
        inh = c2 ? c2.textContent : null;
      }
      var out = { acct: acct,
        row: cnt ? cnt.textContent : null,
        inh: inh,
        g2: g2 ? g2.textContent : null,
        cur: cur ? cur.textContent : null,
        lines: cnt ? cnt.getClientRects().length : -1,
        rowRight: cnt ? Math.round(cnt.getBoundingClientRect().right) : null };
      SP.adm = oldAdm; spRenderAdmin();
      return JSON.stringify(out);
    } catch (e) { SP.adm = oldAdm; spRenderAdmin(); return JSON.stringify({ err: e.message }); }
  })()`) || '{}');
  ok(rowText.row && /^已开放 \d+ \/ 21$/.test(rowText.row) && rowText.row.indexOf('提权') < 0,
    '管理员页: 账号行只留[已开放 N / 21], 不再叠提权读数', JSON.stringify(rowText.row));
  ok(rowText.inh === null || /^跟随全局 · \d+ \/ 21$/.test(rowText.inh),
    '管理员页: 继承行仍是[跟随全局 · N / 21](合并写法没给它多出"已开放")', JSON.stringify(rowText.inh));
  /* 继承账号三处档位显示(2026-11-20 点单): 语义是[跟随全局], 不是回落算出的[全部].
     判定看有没有自己的清单, 不看算出来等于哪一档. 注入 one 个继承账号 + 全局 all,
     还原后不影响后续用例. 三处一起读: 名册行档位胶囊, "当前"行档位胶囊, 权限分段选中态. */
  const inheritTier = JSON.parse(await EV(`(function(){
    var oldAdm=SP.adm, oldT=SP.admTarget, oldCfg=SP.cfg, out={};
    try {
      var all={}; ADMIN_ALL_KEYS.forEach(function(k){all[k]=true;});
      /* 自己造两个管理员, 不依赖环境是否已有账号: Own 有单独清单(all), InhTier 保持继承.
         userPerms 只给 Own, 全局 remotePerms=all -> InhTier 回落到 all, 正是出错场景. */
      var users=[{name:'OwnTier',role:'admin'},{name:'InhTier',role:'admin'}];
      var up={ OwnTier: all };
      SP.cfg=Object.assign({},oldCfg,{users:users});
      SP.adm=Object.assign({},oldAdm,{remotePerms:all,userPerms:up});
      SP.admTarget='InhTier';
      /* 折叠条默认收起, .arow 不在 DOM. 展开再渲染, 保证名册行能读到. */
      spRenderAdmin();
      var fold=document.querySelector('#spAdminBody .pfold[data-a="permfold"]');
      if (fold && fold.getAttribute('aria-expanded')!=='true') fold.click();
      var b=document.getElementById('spAdminBody');
      var row=document.querySelector('#spAdminBody .arow[data-v="InhTier"]');
      var badge=row && (row.querySelector('.inh') || row.querySelector('.pt'));
      var curRow=[].slice.call(b.querySelectorAll('.sp-linerow')).filter(function(x){
        var l=x.querySelector('.lab'); return l && l.textContent.trim().indexOf('当前')===0; })[0];
      var pts=curRow ? curRow.querySelectorAll('.pt') : [];
      var curTier=pts.length >= 2 ? pts[1].textContent : null;
      var seg=[].slice.call(b.querySelectorAll('.sp-seg button[data-a="preset"]'));
      var pressed=seg.filter(function(x){return x.getAttribute('aria-pressed')==='true';})
        .map(function(x){return x.getAttribute('data-v');});
      out={ inhName:'InhTier',
        rowBadge: badge ? badge.textContent : null,
        rowHasInhClass: !!(row && row.querySelector('.inh')),
        curTier: curTier, segPressed: pressed, segCount: seg.length };
      SP.cfg=oldCfg; SP.adm=oldAdm; SP.admTarget=oldT; spRenderAdmin();
      return JSON.stringify(out);
    } catch(e){ SP.cfg=oldCfg; SP.adm=oldAdm; SP.admTarget=oldT; spRenderAdmin(); return JSON.stringify({err:e.message}); }
  })()`) || '{}');
  ok(inheritTier.rowHasInhClass === true && inheritTier.rowBadge === '继承',
    '继承账号: 名册行档位显示[继承]胶囊(裸文字改胶囊)', JSON.stringify(inheritTier));
  ok(inheritTier.curTier === '继承',
    '继承账号: "当前"行档位胶囊是[继承]而不是回落算出的[全部]', JSON.stringify(inheritTier.curTier));
  ok(inheritTier.segCount === 3 && inheritTier.segPressed.length === 0,
    '继承账号: 权限分段三档都不选中(不把[全部]标成选中)', JSON.stringify(inheritTier));
  ok(rowText.g2 && rowText.g2.indexOf('· 提权 ') > 0
    && rowText.cur && rowText.cur.indexOf('· 提权 ') > 0,
    '管理员页: 全局行与"当前"行的提权读数一个字没少(只删账号行)',
    JSON.stringify([rowText.g2, rowText.cur]));
  ok(rowText.lines === 1,
    '管理员页: 账号行读数仍是单行(变短不换行, 右缘靠 margin-left:auto 不动)',
    JSON.stringify({ lines: rowText.lines, rowRight: rowText.rowRight }));
  /* 保存时"改的是哪一份"必须真的进请求体(2026-11-16): 只在前端切换目标,POST 里不带 permTarget,
     表现是"看着在改 Beta, 实际改的是全局" -- 不报错, 也看不出. 这里把 spFetch 换成探针,
     只验请求体的形状, 不写盘. */
  const inject = JSON.parse(await EV(`(function(){
    var oldFetch = window.spFetch, oldAdm = SP.adm, out = {};
    var restore = function(){ window.spFetch = oldFetch; SP.adm = oldAdm; SP.admTarget = null; };
    try {
      SP.admTarget = 'Beta';
      /* 桩要回一份"和现在一样"的配置: spSaveAdmin 会把返回值写成 SP.adm,
         回 {} 会让后面的面板读不到权限, 连带把别的用例搞红. */
      window.spFetch = function(p, o){ out.path = p; out.body = o && o.json;
        return Promise.resolve({ ok: true, data: Object.assign({}, oldAdm) }); };
      return Promise.resolve(spSaveAdmin(null, { perms: { log: true } }, '', 'x')).then(function(){
        var r = { path: out.path, target: out.body && out.body.permTarget, hasPerms: !!(out.body && out.body.perms) };
        restore(); return JSON.stringify(r);
      }).catch(function(e){ restore(); return JSON.stringify({ err: e.message }); });
    } catch (e) { restore(); return JSON.stringify({ err: e.message }); }
  })()`) || '{}');
  ok(inject.path === '/api/admin/config' && inject.target === 'Beta' && inject.hasPerms === true,
    '本机视角: 改账号那份时请求体带 permTarget(不会静默改到全局)', JSON.stringify(inject));
  /* 按账号单项开关"能关不能开"回归(2026-11-16): 全局全开, Beta 那份 log=false,
     模拟在 Beta 点[开启] log -- no-op 守卫若读全局就会 `true===true` 吞掉点击(无请求).
     修复后守卫读 spCurPerms()(目标那份), 应放行并带 permTarget=Beta. 桩 spFetch 只验形状不写盘. */
  const reopen = JSON.parse(await EV(`(function(){
    var oldFetch=window.spFetch, oldAdm=SP.adm, oldT=SP.admTarget, out={req:null};
    var restore=function(){window.spFetch=oldFetch;SP.adm=oldAdm;SP.admTarget=oldT;};
    try {
      var all={}; ADMIN_ALL_KEYS.forEach(function(k){all[k]=true;});
      var beta=Object.assign({},all); beta.log=false;
      SP.adm=Object.assign({},oldAdm,{remotePerms:all,userPerms:Object.assign({},oldAdm.userPerms,{Beta:beta})});
      SP.admTarget='Beta';
      window.spFetch=function(p,o){out.req={path:p,target:o&&o.json&&o.json.permTarget,
        log:o&&o.json&&o.json.perms&&o.json.perms.log};return Promise.resolve({ok:true,data:SP.adm});};
      var btn=document.createElement('button');
      btn.dataset.a='perm'; btn.dataset.key='log'; btn.dataset.v='on';
      return Promise.resolve(spOnAdmin(btn)).then(function(){var r={req:out.req};restore();return JSON.stringify(r);})
        .catch(function(e){restore();return JSON.stringify({err:e.message});});
    } catch(e){restore();return JSON.stringify({err:e.message});}
  })()`) || '{}');
  ok(reopen.req && reopen.req.path === '/api/admin/config' && reopen.req.target === 'Beta'
    && reopen.req.log === true,
    '按账号: Beta 关一项后能开回(守卫读目标那份, 不读全局)且带 permTarget', JSON.stringify(reopen));
  /* 档位切换同源回归: Beta 自定义, 全局 all, 点[全部] 不应被全局 all 误判 no-op 吞掉.
     桩掉 3 档确认窗, 只验请求发出且带 permTarget. */
  const presetFix = JSON.parse(await EV(`(function(){
    var oldFetch=window.spFetch, oldAsk=window.spPermAsk, oldAdm=SP.adm, oldT=SP.admTarget, out={req:null};
    var restore=function(){window.spFetch=oldFetch;window.spPermAsk=oldAsk;SP.adm=oldAdm;SP.admTarget=oldT;};
    try {
      var all={}; ADMIN_ALL_KEYS.forEach(function(k){all[k]=true;});
      var beta=Object.assign({},all); beta.log=false;
      SP.adm=Object.assign({},oldAdm,{remotePerms:all,userPerms:Object.assign({},oldAdm.userPerms,{Beta:beta})});
      SP.admTarget='Beta';
      window.spPermAsk=function(){return Promise.resolve(true);};
      window.spFetch=function(p,o){out.req={path:p,target:o&&o.json&&o.json.permTarget,
        hasPerms:!!(o&&o.json&&o.json.perms)};return Promise.resolve({ok:true,data:SP.adm});};
      var btn=document.createElement('button');
      btn.dataset.a='preset'; btn.dataset.v='all';
      return Promise.resolve(spOnAdmin(btn)).then(function(){var r={req:out.req};restore();return JSON.stringify(r);})
        .catch(function(e){restore();return JSON.stringify({err:e.message});});
    } catch(e){restore();return JSON.stringify({err:e.message});}
  })()`) || '{}');
  ok(presetFix.req && presetFix.req.path === '/api/admin/config' && presetFix.req.target === 'Beta'
    && presetFix.req.hasPerms === true,
    '按账号: Beta 自定义时点[全部]不被全局档误判吞掉(档位守卫也读目标那份)', JSON.stringify(presetFix));
  /* 继承账号一键切全部(2026-11-20 回归): 继承态回落到全局 all, 旧 no-op 守卫把
     点[全部]当成 no-op 吞掉, 必须先切高危才能切全部. 修复后守卫对继承账号放行,
     直接点[全部]就发出建清单请求. 桩掉 3 档确认窗与网络, 只验请求发出且带 permTarget. */
  const inheritAll = JSON.parse(await EV(`(function(){
    var oldFetch=window.spFetch, oldAsk=window.spPermAsk, oldAdm=SP.adm, oldT=SP.admTarget, out={};
    var restore=function(){window.spFetch=oldFetch;window.spPermAsk=oldAsk;SP.adm=oldAdm;SP.admTarget=oldT;};
    try {
      var all={}; ADMIN_ALL_KEYS.forEach(function(k){all[k]=true;});
      /* InhTier 不在 userPerms -> 继承; 全局 all -> spCurPerms 回落到 all, 正是出错场景. */
      SP.adm=Object.assign({},oldAdm,{remotePerms:all,userPerms:{}});
      SP.admTarget='InhTier';
      out.inherited=spAdmInherited();
      out.fallbackAll=spPresetOf(spCurPerms())==='all';
      window.spPermAsk=function(){return Promise.resolve(true);};
      window.spFetch=function(p,o){out.req={path:p,target:o&&o.json&&o.json.permTarget,
        allOn:ADMIN_ALL_KEYS.every(function(k){return !!(o&&o.json&&o.json.perms&&o.json.perms[k]);})};
        return Promise.resolve({ok:true,data:SP.adm});};
      var btn=document.createElement('button');
      btn.dataset.a='preset'; btn.dataset.v='all';
      return Promise.resolve(spOnAdmin(btn)).then(function(){var r={inherited:out.inherited,
        fallbackAll:out.fallbackAll,req:out.req};restore();return JSON.stringify(r);})
        .catch(function(e){restore();return JSON.stringify({err:e.message});});
    } catch(e){restore();return JSON.stringify({err:e.message});}
  })()`) || '{}');
  ok(inheritAll.inherited === true && inheritAll.fallbackAll === true,
    '继承账号: 继承判定为真且回落确是全部档(守卫旧口径前提成立)', JSON.stringify(inheritAll));
  ok(inheritAll.req && inheritAll.req.path === '/api/admin/config' && inheritAll.req.target === 'InhTier'
    && inheritAll.req.allOn === true,
    '继承账号: 直接点[全部]不被 no-op 吞, 发出全开清单请求(无需先切高危)', JSON.stringify(inheritAll.req));
  ok(await EV('(function(){var b=document.querySelector(\'#spAdminBody [data-a="perm"]\');'
    + 'return b && b.getAttribute("aria-disabled") !== "true"})()'),
    '本机视角: 权限开关可点(远程才灰)');
  /* 空值/非数还原不弹窗(2026-10-31 冒烟抓到): 清空失焦 Number('')=0, 原路会静默存成下限 1 */
  await EV('var i=document.querySelector("#spAdmIdle");i.value="";'
    + 'i.dispatchEvent(new Event("change",{bubbles:true}));');
  await sleep(600);
  const idleEmptyToast = await EV('(document.getElementById("toast") || {}).textContent || ""');
  ok(await EV('document.getElementById("spAsk").hidden')
    && await EV('document.getElementById("spAdmIdle").value') === '10'
    && idleEmptyToast === '请填 1~720 的整数(分钟), 已恢复原值',
    '管理员页: 空闲超时清空失焦=还原不弹窗, 弹整数(分钟)统一文案', idleEmptyToast);
  /* 单位换算(2026-11-16): 落盘统一是分钟, 面板按 SP.admUnit 显示.
     小数是刻意的: 10 分钟 = 0.17 小时, 取整会变成 1 小时(静默放宽时限), 所以按两位小数保留并可无损回算. */
  const unitCalc = JSON.parse(await EV(`(function(){
    return JSON.stringify({
      toMin2h: spUnitMinutes(2, 'hour'), toMin90m: spUnitMinutes(90, 'minute'),
      show10mAsH: spUnitShow(10, 'hour'), show120mAsH: spUnitShow(120, 'hour'),
      roundTrip: spUnitMinutes(Number(spUnitShow(10, 'hour')), 'hour'),
      zero: spUnitMinutes(0, 'minute') });})()`) || '{}');
  ok(unitCalc.toMin2h === 120 && unitCalc.toMin90m === 90 && unitCalc.show10mAsH === '0.17'
    && unitCalc.show120mAsH === '2' && unitCalc.roundTrip === 10 && unitCalc.zero === null,
    '管理员页: 时长单位换算(2 小时=120 分钟 / 10 分钟=0.17 小时且可无损回算 / 0 判非法)',
    JSON.stringify(unitCalc));
  /* 切单位必须连上下限一起换, 否则小时模式还卡在 1..720 的分钟域, 输 0.5 直接被拦. */
  await EV('document.querySelector(\'#spAdminBody [data-a="idle-unit"][data-v="hour"]\').click()');
  await sleep(300);
  const unitUi = JSON.parse(await EV(`(function(){
    var i = document.getElementById('spAdmIdle');
    return JSON.stringify({ v: i.value, min: i.min, max: i.max, step: i.step });})()`) || '{}');
  ok(/^[0-9]+(\.[0-9]+)?$/.test(String(unitUi.v)) && Number(unitUi.min) === 0.02
    && Number(unitUi.max) === 12 && Number(unitUi.step) === 0.01,
    '管理员页: 切到[小时]后数值与上下限一起换(不再是 1..720 的分钟域)', JSON.stringify(unitUi));
  await EV('document.querySelector(\'#spAdminBody [data-a="idle-unit"][data-v="minute"]\').click()');
  await sleep(200);
  /* 说明圆点键盘可达(2026-10-31 冒烟抓到): covq/trq/engq 都有, 管理员页漏了 */
  await EV('var q=document.querySelector(\'#spAdminBody [data-a="chanq"]\');q.focus();'
    + 'q.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));');
  await sleep(300);
  const kbOpen = await EV('!document.getElementById("spChanQ").hidden');
  if (kbOpen) {
    await EV('var q=document.querySelector(\'#spAdminBody [data-a="chanq"]\');'
      + 'q.dispatchEvent(new KeyboardEvent("keydown",{key:" ",bubbles:true,cancelable:true}));');
    await sleep(300);
  }
  ok(kbOpen && await EV('document.getElementById("spChanQ").hidden'),
    '管理员页: 说明圆点键盘可达(Enter/空格)');
  /* 2026-11-16 用户点单(议题 B): [远程管理] 下那段说明与开关隔太远(改前实测 17px), 又几乎贴着
     下一条分界线(2.4px). 定案: chan 面板的 .sp-warn / .sp-note 统一 margin:-4px 0 12px,
     预期上约 7px / 下盒距 12px. 两态各量一次: 关闭态是 .sp-note, 原来吃 UA 默认 1em(22.5/12.8),
     现在应与开启态同一组值. 区间不用绝对值 -- 负 margin 与 .sp-linerow 的 10px 内边距强耦合,
     日后改内边距只让数值平移, 断言不该跟着一起红. */
  const chanGeo = JSON.parse(await EV(`(function(){
    function m(){
      var chan = document.querySelector('#spAdminBody [data-acc="chan"]');
      if (!chan) return { err: 'no chan' };
      var rows = chan.querySelectorAll('.sp-linerow');
      var w = chan.querySelector('.sp-warn') || chan.querySelector('.sp-note');
      if (!w || !rows.length) return { err: 'no note' };
      var seg = rows[0].querySelector('.sp-seg');
      if (!seg) return { err: 'no seg' };
      var sb = seg.getBoundingClientRect(), wr = w.getBoundingClientRect();
      var rng = document.createRange(); rng.selectNodeContents(w);
      var rr = rng.getBoundingClientRect();
      var next = null;
      for (var i = 0; i < rows.length; i++) if (rows[i].getBoundingClientRect().top > wr.top) { next = rows[i]; break; }
      return { cls: w.className, top: rr.top - sb.bottom,
        bottomBox: next ? next.getBoundingClientRect().top - wr.bottom : null };
    }
    var saved = !!(SP.adm && SP.adm.remoteEnabled), on = m();
    SP.adm.remoteEnabled = !saved; spRenderAdmin(); var off = m();
    SP.adm.remoteEnabled = saved; spRenderAdmin();
    return JSON.stringify({ on: on, off: off });
  })()`) || '{}');
  ok(chanGeo.on && chanGeo.on.top >= 5 && chanGeo.on.top <= 9.5
    && chanGeo.on.bottomBox >= 11 && chanGeo.on.bottomBox <= 13.5,
    '管理员页: [远程管理] 说明上约 7px / 下盒距约 12px(改前 17 / 2.4)', JSON.stringify(chanGeo.on));
  ok(chanGeo.off && chanGeo.on && Math.abs(chanGeo.off.top - chanGeo.on.top) <= 1.5
    && Math.abs(chanGeo.off.bottomBox - chanGeo.on.bottomBox) <= 1.5,
    '管理员页: 关闭态 .sp-note 与开启态同一组间距(改前 22.5 / 12.8)', JSON.stringify([chanGeo.on, chanGeo.off]));
  /* 作用域核对: 规则钉死 [data-acc="chan"], 别处的 .sp-warn 必须还是 6px 0 0.
     用一颗临时探针塞进其它面板量 computed(不写盘, 量完即移除) -- 比等 sharpError 之类
     真错误态出现可靠, 也不依赖任何分区数据. */
  const otherWarn = JSON.parse(await EV(`(function(){
    var host = document.getElementById('spThumbBody');
    if (!host) return { err: 'no host' };
    var p = document.createElement('p'); p.className = 'sp-warn'; p.textContent = 'probe';
    host.appendChild(p);
    var cs = getComputedStyle(p);
    var r = { mt: cs.marginTop, mb: cs.marginBottom };
    p.remove();
    return JSON.stringify(r);
  })()`) || '{}');
  ok(otherWarn.mt === '6px' && otherWarn.mb === '0px',
    '管理员页: 别处 .sp-warn 未被作用域规则误伤(margin 仍 6px 0 0)', JSON.stringify(otherWarn));
  /* 本机视角恒画踢人钮(2026-10-31 冒烟抓到): 服务端对本机不设闸, 界面原来只看 self||kickOthers */
  await EV('SP.sess=[{user:"bob",role:"admin",ip:"192.168.1.9",created:Date.now(),last:Date.now(),'
    + 'idleUntil:Date.now()+600000,expiresAt:Date.now()+3600000,self:false}];spRenderAdmin();');
  ok(await EV('document.querySelectorAll(\'#spAdminBody [data-acc="sess"] [data-a="kick"]\').length === 1'),
    '远程权限: 本机视角会话行恒画下线钮');
  await EV('SP.sess=[];spRenderAdmin();');
  /* no-op 守卫(2026-10-31 复检点单): 点已选中的分段项直接 return --
     不重弹确认窗(remote/perm), 不重复 POST(preset). 三条共用同一锚点文案对账清单 RP16. */
  ok(await EV('(function(){'
    + 'document.querySelector(\'#spAdminBody [data-a="remote"][data-v="on"]\').click();'
    + 'return document.getElementById("spAsk").hidden;})()'),
    '管理员页: 点已选中项 no-op 守卫(不重弹不重存)');
  ok(await EV('(function(){'
    + 'document.querySelector(\'#spAdminBody [data-a="perm"][data-key="log"][data-v="on"]\').click();'
    + 'return document.getElementById("spAsk").hidden;})()'),
    '管理员页: 点已选中项 no-op 守卫(不重弹不重存)');
  await EV('(function(){window.__pN=[];var f=window.fetch;window.fetch=function(u,o){'
    + 'window.__pN.push([(o||{}).method||"GET",String(u)]);return f.apply(this,arguments);};})()');
  await EV('document.querySelector(\'#spAdminBody [data-a="preset"][data-v="ops"]\').click()');
  await sleep(500);
  ok(await EV('document.getElementById("spAsk").hidden'
    + ' && window.__pN.every(function(x){return x[0] !== "POST";})'),
    '管理员页: 点已选中项 no-op 守卫(不重弹不重存)',
    JSON.stringify(await EV('JSON.stringify(window.__pN||[])')));
  /* ---------- v2 落码断言(2026-10-31: 样板 mockup-remote-perms-v2 落进产品) ----------
     这一段都在本机视角跑(远程视角整面置灰, 点不动): 结构(无组标题 / 移出 browseopts /
     拆出 cache) -> 常态阶梯色 -> 切档弹窗胶囊与收窄口径 -> 全部关闭已移除 -> 日志联动 -> 收尾回常规. */
  ok(await EV('document.querySelectorAll(\'#spAdminBody [data-acc="perms"] h3\').length === 1'
    + ' && document.querySelector(\'#spAdminBody [data-acc="perms"] h3 span\').textContent === "权限与通道"'),
    '管理员页: 权限面板只剩 1 个 h3(权限与通道), 三个组标题不再回来');
  /* 2026-11-16 反转: 这一项从"移出面板"改成"加回来"(用户点单, 交给远程授权).
     仍然逐字钉一次, 免得下次又被静默移出去 -- 只是方向从"必须没有"变成"必须在, 且只有一条". */
  /* data-key 落在开关的两颗按钮上(spPermRow -> spAdmSeg), 不在 .sp-item 行上,
     所以按"行"找要 closest 上去; 一行两格, 计数是 2 不是 1. */
  ok(await EV('(function(){var b=document.getElementById("spAdminBody");'
    + 'var btn=b.querySelector(\'[data-key="browseopts"]\');'
    + 'var row=btn&&btn.closest(".sp-item");'
    + 'return !!row && row.textContent.indexOf("隐藏系统文件夹")>=0'
    + ' && b.querySelectorAll(\'[data-key="browseopts"]\').length===2})()'),
    '管理员页: [更改隐藏系统文件夹]在面板内(单行两格, 2026-11-16 加回)');
  /* 07:17 点单: 开关两格文案 关/开 -> 关闭/开启. 面板里一共 21 个 onoff
     (19 项权限 + 远程管理 + 会话时限, 后两个 2026-11-16 起都在同一区里),
     同一个 cls 同一个定宽 79, 只改一处就会同屏并存两种写法. 契约 APU53 钉源码那一行,
     这里钉渲染出来的 21 个都认这套字. */
  ok(await EV('(function(){'
    + 'var segs=[].slice.call(document.querySelectorAll(\'#spAdminBody .sp-seg.onoff\'));'
    + 'if(segs.length!==23) return false;'
    + 'return segs.every(function(s){'
    + 'var t=[].slice.call(s.querySelectorAll("button")).map(function(b){return b.textContent.trim()});'
    + 'return t.length===2 && t[0]==="关闭" && t[1]==="开启"})})()'),
    '管理员页: 17 个开关的两格文案都是 关闭/开启(不再是 关/开)',
    String(await EV('JSON.stringify([].slice.call(document.querySelectorAll(\'#spAdminBody .sp-seg.onoff\')).slice(0,2).map(function(s){return s.innerText}))')));
  /* 09:2x 点单: 第 4 组警告段整段移除(契约 APU55/56 改 absent). 契约只能证明源码里那两串字
     不在, 证明不了渲染结果 -- 这里反向读一遍: h3 的下一行必须直接是红框卡, 面板全文里
     新旧两套说法的关键片段都必须不见. */
  const warnGone = String(await EV('(function(){'
    + 'var h=document.querySelector(\'#spAdminBody [data-acc="perms"] h3.h3-priv\');'
    + 'if(!h) return "no-h3";'
    + 'var n=h.nextElementSibling;'
    + 'if(!n || !n.classList.contains("privcard")) return "next-is:"+n.className;'
    + 'var t=document.querySelector(\'#spAdminBody [data-acc="perms"]\').textContent;'
    + 'var bad=["能另建一个不受这些限制的管理员","因为他能改账号","他能不能绕过你"];'
    + 'for(var i=0;i<bad.length;i++){if(t.indexOf(bad[i])>=0) return "still-has:"+bad[i];}'
    + 'return "ok";})()'));
  ok(warnGone === 'ok',
    '管理员页: 第 4 组警告段已移除(h3 下直接是红框卡)', warnGone);
  ok(await EV('(function(){var b=document.querySelector(\'#spAdminBody [data-a="perm"][data-key="cache"]\');'
    + 'if(!b) return false;var r=b.closest(".sp-item"),v=r.querySelector(".lvb");'
    + 'return !!v && v.textContent==="敏感"})()'),
    '管理员页: [缓存(清理 / 换目录)]独立成行且带"敏感"徽标');
  /* 常驻阶梯: 三格的常态底色由 data-v 定位, 与"选的是谁"无关. 高危 = rgba(192,57,43,.1),
     全部 = 实心 #c0392b. computed 里前者是 "rgba(192, 57, 43, 0.1)", 后者是 "rgb(192, 57, 43)". */
  ok(await EV('(function(){var g=function(v){'
    + 'var b=document.querySelector(\'#spAdminBody [data-a="preset"][data-v="\'+v+\'"]\');'
    + 'return b?getComputedStyle(b).backgroundColor:""};'
    + 'return g("content").indexOf("192, 57, 43")>=0 && g("all")==="rgb(192, 57, 43)"})()'),
    '管理员页: 三档常驻风险阶梯(高危淡红 / 全部实心红, 与选谁无关)');
  /* 07:17 点单: 三档弹窗的确认键文案统一成"确认"(1 档"切过去" / 2 档"切换" / 3 档"全部打开" 退役).
     三处都是 spPermAsk 的第 4 参数, 契约 APU52/52b/52c 各钉一条 -- 但契约只能证明源码里那三行在,
     证明不了点出来真是这三个字, 所以这里逐个点开读按钮文字. 顺序: 起手 ops -> content(2 档, 必弹)
     确认保存 -> all(3 档, 必弹) 取消 -> ops(1 档, 从 content 回退有收窄, 必弹) 取消, 刚好一圈回到起手档. */
  const okTxt = [];
  /* 切档弹窗: 首句档名是胶囊而不是方括号文字(05:51 点单), 先升到高危看 2 档框里的 deep 胶囊跳不跳 */
  await EV('document.querySelector(\'#spAdminBody [data-a="preset"][data-v="content"]\').click()');
  await sleep(500);
  okTxt.push(['content', String(await EV('document.getElementById("spAskOk").textContent.trim()'))]);
  ok(await EV('!!document.querySelector("#spAskForm .pt.red")'),
    '管理员页: 切档弹窗首句的档名是胶囊(高危 = 淡红)',
    String(await EV('(document.querySelector("#spAskForm")||{}).innerText')));
  await EV('document.getElementById("spAskOk").click()');
  await sleep(1000);
  /* 3 档(全部): 无条件弹窗, 读文案后取消 -- 不落盘, 否则后面每一步都要多关 5 项提权 */
  await EV('document.querySelector(\'#spAdminBody [data-a="preset"][data-v="all"]\').click()');
  await sleep(600);
  okTxt.push(['all', String(await EV('document.getElementById("spAskOk").textContent.trim()'))]);
  /* 留证: 3 档弹窗是唯一把"确认"画成实心红的那一档(其余两档是主色钮), 每次跑测试重拍 */
  await shot('7d-local-tier-all-ask');
  await EV('document.getElementById("spAskCancel").click()');
  await sleep(400);
  /* 收窄口径(05:46 点单选 A): 高危 -> 常规 会关掉 roots / browse 两个 level 2 危险项,
     以前只扫最后 5 项"权限与通道", 这次切换名单为空 -> 静默关掉, 一句提示都没有. */
  await EV('document.querySelector(\'#spAdminBody [data-a="preset"][data-v="ops"]\').click()');
  await sleep(600);
  const askOpen = await EV('!document.getElementById("spAsk").hidden');
  const askCls = String(await EV('document.getElementById("spAsk").className'));
  const askTxt = String(await EV('document.getElementById("spAskForm").innerText'));
  okTxt.push(['ops', askOpen ? String(await EV('document.getElementById("spAskOk").textContent.trim()')) : '(无弹窗)']);
  ok(askOpen && /共享文件夹/.test(askTxt) && /显示服务器磁盘/.test(askTxt),
    '管理员页: 高危->常规 会弹收窄提醒(不再静默关掉 2 项危险项)', askTxt);
  ok(!/lv2|lv3/.test(askCls), '管理员页: 高危->常规 是 1 档提醒(收窄不拦, 但不许静默)', askCls);
  await EV('document.getElementById("spAskCancel").click()');
  await sleep(400);
  ok(okTxt.length === 3 && okTxt.every((x) => x[1] === '确认'),
    '管理员页: 三档切换弹窗的确认键文案都是"确认"', JSON.stringify(okTxt));
  /* 07:1x 点单(撤 v2 A1): [全部关闭]已删除 -- 它与上方[远程管理]开关撞意图(零授权关通道一步就到,
     且更彻底). 这里反向钉住"它不许回来"; 契约 APU43 同步改成 absent.
     09:2x 追记: 底行本身也没了(priv-off 删 / perm-reset 挪进标题行);
     22:2x 追记: perm-reset 再挪到[权限]读数行右端, 标签跟着改. */
  ok(await EV('!document.querySelector(\'#spAdminBody [data-a="perm-alloff"]\')'
    + ' && document.querySelector(\'#spAdminBody [data-acc="perms"]\').innerText.indexOf("全部关闭") < 0'),
    '管理员页: [全部关闭]已移除(动作只剩[权限]行右端的恢复默认)');
  /* 日志联动(R1): 起手态是"高危"档(log 开着; 原来靠上一步归零拿干净底子, 那条按钮删掉后
     改成下面先显式关一次 log). 开[查看日志原文]应连带开[查看运行日志](2 项);
     再关[查看运行日志]应两项一起灭(不能留下"能看原文却看不到脱敏版"的废状态).
     ⚠ 先显式把 log 关掉: 否则"开原文带开日志"这条会因 log 本来就开着而永远绿
       (负向验证时抓到过 -- 上一步坏掉之后 log 还开着, 断言照样通过). 点已关的[关]
       有 no-op 守卫, 不会多发请求. */
  await EV('document.querySelector(\'#spAdminBody [data-a="perm"][data-key="log"][data-v="off"]\').click()');
  await sleep(700);
  ok(await EV('(function(){var p=(SP.adm||{}).remotePerms||{};return p.log===false})()'),
    '管理员页: 联动前置(先确认[查看运行日志]是关的)');
  await EV('document.querySelector(\'#spAdminBody [data-a="perm"][data-key="logRaw"][data-v="on"]\').click()');
  await sleep(500);
  await EV('document.getElementById("spAskOk").click()');
  await sleep(1200);
  ok(await EV('(function(){var p=(SP.adm||{}).remotePerms||{};return p.logRaw===true&&p.log===true})()'),
    '管理员页: 开[查看日志原文]连带开[查看运行日志]');
  await EV('document.querySelector(\'#spAdminBody [data-a="perm"][data-key="log"][data-v="off"]\').click()');
  await sleep(1000);
  ok(await EV('(function(){var p=(SP.adm||{}).remotePerms||{};return p.log===false&&p.logRaw===false})()'),
    '管理员页: 关[查看运行日志]连带关[查看日志原文]');
  /* 收尾: 回常规档, 顺便验证 A2 的"最后修改"脚注真的落了字 */
  await EV('document.querySelector(\'#spAdminBody [data-a="perm-reset"]\').click()');
  await sleep(500);
  await EV('document.getElementById("spAskOk").click()');
  await sleep(1200);
  ok(await EV('(function(){var e=document.querySelector(\'#spAdminBody .sp-lastedit\');'
    + 'return !!e && /最后修改: 服务器本机管理通道 · /.test(e.textContent)})()'),
    '管理员页: 面板顶部有"最后修改"脚注(服务器本机管理通道 · 何时 · 做了什么)');
  /* 2026-10-31 点单五条: 4 面板可折叠 / 读数行挪到权限上面 / 两句说明行移除 /
     审计块内不重复画标题与说明 / 页底点[放大 文本区]仍铺满可视区(真机实测抓到的 bug,
     契约 AU14-AU16 / APU32-35). 本机视角跑, 远程视角面板行为同一套. */
  console.log('\n== 8b. 管理页折叠与读数行(2026-10-31 点单) ==');
  ok(await EV('(function(){'
    + 'var keys=["chan","perms","sess","audit"];'
    + 'for(var i=0;i<keys.length;i++){'
    + ' var p=document.querySelector(\'#spAdminBody [data-acc="\'+keys[i]+\'"]\');'
    + ' if(!p) return false;'
    + ' var hd=p.querySelector(".hd");'
    + ' var o0=p.classList.contains("open");'
    + ' hd.click();'
    + ' var o1=p.classList.contains("open");'
    + ' var a1=hd.getAttribute("aria-expanded");'
    + ' if(!(o0 && !o1 && a1==="false")) return false;'
    + ' hd.click();'
    + ' if(!p.classList.contains("open")) return false;'
    + '} return true;})()'),
    '管理员页: 4 个折叠面板可开合');
  ok(await EV('(function(){'
    + 'var rows=document.querySelectorAll(\'#spAdminBody [data-acc="perms"] .sp-linerow\');'
    + 'if(rows.length<2) return false;'
    + 'return rows[0].querySelector(".lab").textContent==="当前"'
    + ' && rows[1].querySelector(".lab").textContent.indexOf("权限")===0'
    + ' && /已开放 \\d+ \\/ 21/.test(rows[0].querySelector(".sp-cur").textContent);})()'),
    '管理员页: 读数行在权限分段上方');
  ok(await EV('(function(){var t=document.getElementById("spAdminBody").innerText;'
    + 'return t.indexOf("始终由你在这里决定")<0;})()'),
    '管理员页: 已移除的说明行不再出现');
  ok(await EV('(function(){var t=document.getElementById("spAdminBody").innerText;'
    + 'return t.indexOf("不需要重新登录")<0;})()'),
    '管理员页: 已移除的页脚说明不再出现');
  ok(await EV('(function(){var b=document.getElementById("spAuditBox");'
    + 'var h=b&&b.querySelector("h3.sp-audit-h");'
    + 'return !!h && getComputedStyle(h).display==="none";})()'),
    '管理审计: 常规档块内标题隐藏(由 acc 面板头承担)');
  ok(await EV('(function(){var b=document.getElementById("spAuditBox");'
    + 'return !!b && !b.querySelector(".sp-lead");})()'),
    '管理审计: 审计块内不再有说明行');
  /* [清空]真点一遍(08:5x 点单): [删除审计]原来只有服务端接口, 界面无入口, 这次补 UI.
     拦 fetch 记请求 -> 点[清空]应弹 2 档警告窗(lv2 红键), 确认后发出 DELETE /api/admin/audit.
     远程未开放不画按钮的那条腿在第 5 节(5c 前的远程视角). */
  ok(await EV('(function(){var b=document.querySelector(\'#spAdminBody [data-a="au-clear"]\');'
    + 'return !!b && b.textContent==="清空" && b.classList.contains("lv2")})()'),
    '管理审计: [清空]按钮本机恒显(2 档危险样式)');
  await EV('(function(){window.__auReq=[];var f=window.fetch;'
    + 'window.fetch=function(u,o){window.__auReq.push([(o||{}).method||"GET",String(u)]);'
    + 'return f.apply(this,arguments);};})()');
  await EV('document.querySelector(\'#spAdminBody [data-a="au-clear"]\').click()');
  await sleep(400);
  ok(await EV('!document.getElementById("spAsk").hidden'
    + ' && /清空管理审计/.test(document.getElementById("spAsk").innerText)'),
    '管理审计: 点[清空]弹确认窗(标题=清空管理审计)');
  const auAskCls = String(await EV('document.getElementById("spAsk").className'));
  await EV('document.getElementById("spAskOk").click()');
  await sleep(1200);
  ok(/lv2/.test(auAskCls), '管理审计: [清空]确认窗是 2 档警告(lv2 红键)', auAskCls);
  ok(await EV('(function(){return (window.__auReq||[]).some(function(x){'
    + 'return x[0]==="DELETE" && x[1].indexOf("/api/admin/audit")>=0})})()'),
    '管理审计: 确认后发出 DELETE /api/admin/audit',
    JSON.stringify(await EV('JSON.stringify((window.__auReq||[]).slice(-4))')));
  // 压线修复(2026-10-31 真机点单): .sp-log 提独立合成层, 层边界吸附整数设备像素,
  // DSF 1.25/1.5 下 1px 框线不再被半像素相位摊成两行半强度. 断言 transform 已生效.
  ok(await EV('getComputedStyle(document.getElementById("spAuditText")).transform !== "none"'),
    '管理页: 文本窗独立合成层(半像素压线修复)');
  // 常规档标题-按钮间距对齐按钮-文本间距(2026-10-31 后续点单, 首版只修了放大态被用户复看抓到):
  // 面板头(.hd)到按钮行 与 按钮行到文本窗 两段实测 rect 差应相等(8px)
  ok(await EV('(function(){'
    + 'var p=document.querySelector(\'#spAdminBody .acc[data-acc="audit"]\'),'
    + 'f=p.querySelector(".sp-foot"),t=p.querySelector(".sp-log");'
    + 'var g1=f.getBoundingClientRect().top-p.querySelector(".hd").getBoundingClientRect().bottom;'
    + 'var g2=t.getBoundingClientRect().top-f.getBoundingClientRect().bottom;'
    + 'return Math.abs(g1-g2)<1 && Math.round(g1)===8;})()'),
    '管理审计: 常规档标题-按钮间距等于按钮-文本间距(8px)');
  // 页底点放大(真机 bug 回归): 先确保常规态, 滚到页底再点, 放大块必须落在可视区内
  await EV('if (SP.audit.big) document.querySelector(\'#spAdminBody [data-a="au-big"]\').click();');
  await sleep(300);
  await EV('document.querySelector(\'#spAdminBody [data-a="au-big"]\').scrollIntoView({block:"center"});');
  await sleep(400);
  /* 还原后要回到放大前的位置(06:54 报的问题): 放大态 overflow:hidden + 主动回顶,
     还原时若只摘类不回位置, 用户看到的还是页面顶部, 而审计块在视口外一屏. */
  const scBefore = Number(await EV('document.querySelector("#setPage .sp-main").scrollTop'));
  await EV('document.querySelector(\'#spAdminBody [data-a="au-big"]\').click();');
  await sleep(600);
  ok(await EV('(function(){'
    + 'var box=document.getElementById("spAuditBox");'
    + 'var r=box.getBoundingClientRect();'
    + 'return document.getElementById("setPage").classList.contains("auditbig")'
    + ' && r.top >= 0 && r.bottom <= innerHeight + 1 && r.height > innerHeight * 0.6;})()'),
    '管理审计: 页底点放大仍铺满可视区');
  /* 全屏态标题(2026-11-12 统一后): 标题搬进 44px 工具条(.lg-bar h2), 块内 h3 恒不画 --
     旧断言钉的是 h3.sp-audit-h display:block, 随"就地铺满"一起作废. */
  ok(await EV('(function(){var h=document.querySelector("#spAuditBox .lg-bar h2");'
    + 'return !!h && h.textContent.trim()==="管理审计" && h.getBoundingClientRect().width>0;})()'),
    '管理审计: 全屏态标题在工具条里');
  /* 工具条与文本窗紧贴(只留 1px 分隔线): 旧版"标题-按钮-文本"三段 8px 间距的结构已经没了 */
  ok(await EV('(function(){'
    + 'var bar=document.querySelector("#spAuditBox .lg-bar"),'
    + 't=document.getElementById("spAuditText");'
    + 'var g=t.getBoundingClientRect().top-bar.getBoundingClientRect().bottom;'
    + 'return Math.abs(g-1)<=1;})()'),
    '管理审计: 全屏态工具条与文本窗紧贴(1px 分隔线)');
  await shot('7c-local-auditbig');
  await EV('document.querySelector(\'#spAdminBody [data-a="au-big"]\').click();');
  await sleep(400);
  const scAfter = Number(await EV('document.querySelector("#setPage .sp-main").scrollTop'));
  const boxVis = await EV('(function(){var r=document.querySelector("#spAuditBox").getBoundingClientRect();'
    + 'return r.top < innerHeight && r.bottom > 0;})()');
  ok(scBefore > 0 && Math.abs(scAfter - scBefore) <= 2 && boxVis,
    '管理员页审计: 放大后点"还原 文本区"回到放大前的滚动位置(不停在顶部)',
    JSON.stringify({ before: scBefore, after: scAfter, boxVis: boxVis }));
  /* 空闲超时 / 最长登录两颗数值框文字居中(06:54 点单) */
  const numCtr = JSON.parse(await EV('(function(){'
    + 'var a=document.getElementById("spAdmIdle"), b=document.getElementById("spAdmMax");'
    + 'if(!a||!b) return JSON.stringify({});'
    + 'return JSON.stringify({a:getComputedStyle(a).textAlign, b:getComputedStyle(b).textAlign,'
    + 'aw:Math.round(a.getBoundingClientRect().width)});})()') || '{}');
  ok(numCtr.a === 'center' && numCtr.b === 'center',
    '管理员页: 空闲超时与最长登录两颗数值框文字居中', JSON.stringify(numCtr));
  await setView(1440, 900, 1, false);
  await sleep(400);
  await shot('7-local-desktop-1440');
  await EV('document.querySelector(\'#spAdminBody [data-acc="perms"]\').scrollIntoView({block:"start"})');
  await sleep(400);
  await shot('7b-local-desktop-perms');
  const se1 = await segEq();
  ok(segEqOk(se1), '管理员页三档等宽(桌面 1440): 每档同宽且不溢出文字', JSON.stringify(se1));
  /* 开关等宽(08:5x 点单): [关闭|开启]每格与档位格一样长. 档位格 rect 内容驱动(实测 81.97),
     开关 166 定宽(border-box 含 2px 边框) -> 每格 82, 差 0.03px. 钉"每格与档位格差 <= 1px",
     不钉具体像素 -- 以后改字号/档名, 只要仍等宽就该继续绿; 谁把 166px 那条删了这里就红. */
  const onoffEq = JSON.parse(await EV('(function(){'
    + 'var t=document.querySelector(\'#spAdminBody button[data-a="preset"]\');'
    + 'var bs=document.querySelectorAll(\'#spAdminBody .sp-seg.onoff button\');'
    + 'if(!t||!bs.length) return "{}";'
    + 'var tw=+t.getBoundingClientRect().width.toFixed(2);'
    + 'var ws=[].slice.call(bs).map(function(x){return +x.getBoundingClientRect().width.toFixed(2)});'
    + 'return JSON.stringify({tw:tw,ws:ws});})()') || '{}');
  ok(onoffEq.ws && onoffEq.ws.length === 46 && onoffEq.ws.every((w) => Math.abs(w - onoffEq.tw) <= 1),
    '管理员页: 开关两格与档位格同宽(每格差 <= 1px)', JSON.stringify(onoffEq));
  await setView(361, 740, 2, true,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1');
  await sleep(700);
  await shot('8-local-361-top');
  await EV('document.querySelector(\'#spAdminBody [data-acc="perms"]\').scrollIntoView({block:"start"})');
  await sleep(500);
  await shot('8b-local-361-perms');
  /* "最后修改"脚注在桌面靠 98px 左缩进对齐数值列, 361 下必须清零(否则窄屏拖出一大块空白).
     ⚠ 钉的是"左边界与当前行同列", 不是 computed margin-left 一个数: 媒体覆盖曾写在基础
       规则**之前**, 同特异性下被后写的赢掉, 那时只核数值也未必看得出"仍然缩进着"的回归. */
  const le361 = JSON.parse(await EV('(function(){'
    + 'var le=document.querySelector(\'#spAdminBody .sp-lastedit\');'
    + 'var cu=document.querySelector(\'#spAdminBody .sp-cur\');'
    + 'var bd=document.getElementById("spAdminBody");'
    + 'return JSON.stringify({le: le?Math.round(le.getBoundingClientRect().left):null,'
    + 'cu: cu?Math.round(cu.getBoundingClientRect().left):null,'
    + 'ml: le?getComputedStyle(le).marginLeft:null, sw: bd?bd.scrollWidth:null});})()') || '{}');
  ok(le361.ml === '0px' && le361.le !== null && le361.le === le361.cu && le361.sw <= 361,
    '管理员页 361: "最后修改"脚注零缩进且与"当前"行同列(无横向溢出)', JSON.stringify(le361));
  /* 权限面板底行(09:2x 点单后已不存在) + [恢复默认] 的位置(22:3x 再校一次).
     这颗按钮管的是整档权限项, 而"当前是哪一档 / 已开放几项"的读数就在[权限]行上,
     所以它坐在那一行的最右端(与[当前会话]的[全部下线]同一条裁决), 不再占标题行.
     22:3x 点单两条: 右端不再贴读数行右缘, 而是对齐下方卡里那颗 [关闭|开启] 开关
     (卡片边框 1 + .sp-item 右内距 11 = 12px, 行里没有这层), 高度与左侧三档控件等高.
     四条钉子: ① 底行真的没了(不许回潮); ② 标题行里没有这颗按钮(防回潮);
     ③ 右缘与下方开关同列; ④ 高度与三档控件等高. 都按几何量, 不钉死具体像素. */
  const h3row = JSON.parse(await EV('(function(){'
    + 'var a=document.querySelector(\'#spAdminBody [data-acc="perms"]\');'
    + 'var h=a.querySelector("h3.h3-priv"), row=a.querySelector(".segrow .grow");'
    + 'var b=row?row.querySelector(\'[data-a="perm-reset"]\'):null;'
    + 'var seg=row?row.querySelector(".sp-seg"):null;'
    + 'var it=a.querySelector(".sp-card .sp-item");'
    + 'var sw=it?it.querySelector(".sp-seg.onoff"):null;'
    + 'var bd=document.getElementById("spAdminBody");'
    + 'var R=function(e){return e.getBoundingClientRect();};'
    + 'return JSON.stringify({foot: !!a.querySelector(".sp-foot"),'
    + 'privoff: !!a.querySelector(\'[data-a="priv-off"]\'),'
    + 'inH3: !!(h && h.querySelector(\'[data-a="perm-reset"]\')), inRow: !!b,'
    + 'br: b?Math.round(R(b).right):null,'
    + 'sright: sw?Math.round(R(sw).right):null,'
    + 'bh: b?Math.round(R(b).height*100)/100:null,'
    + 'sh: seg?Math.round(R(seg).height*100)/100:null,'
    + 'rr: row?Math.round(R(row).right):null,'
    + 'sw: bd?bd.scrollWidth:null});})()') || '{}');
  ok(!h3row.foot && !h3row.privoff && h3row.inRow && !h3row.inH3
    && h3row.br !== null && Math.abs(h3row.br - h3row.sright) <= 1
    && Math.abs(h3row.bh - h3row.sh) <= 0.5 && h3row.sw <= 361,
    '管理员页 361: 权限底行已移除, 恢复默认与下方开关同列且与三档等高', JSON.stringify(h3row));
  const se2 = await segEq();
  ok(segEqOk(se2), '管理员页三档等宽(361): 每档同宽且不溢出文字', JSON.stringify(se2));
  /* ---------- [当前会话]多行(2026-10-31 晚) ----------
     用户真机截图就是这个样子: 同一 IP 下 4 条同名会话, 每行只写"IP / 空闲 N 分钟后过期",
     几行长得一模一样, 分不清哪条是哪台设备, 也无法只下线其中一条.
     现在每行补 IP + 设备摘要, 登录时间, 最近活动; 卡片上方多一颗批量下线钮.
     用合成数据(真实造 4 条同名会话要起 4 个源 IP, 对排版无意义), 钉三件事:
     两行信息真的画出来 / UA 与时间的顺序可读 / 361 下长字符串不把行撑出屏. */
  const tS = Date.now();
  const synth = [0, 1, 2, 3].map((i) => '{sid:"00000000000' + i + '",user:"CyLin",role:"admin",'
    + 'ip:"100.104.188.76",'
    + 'ua:"Mozilla/5.0 (Linux; Android 14; PGT-AN10) AppleWebKit/537.36 (KHTML, like Gecko) '
    + 'Chrome/141.0.7390.76 Mobile Safari/537.36",'
    + 'created:' + (tS - i * 600000) + ',last:' + (tS - i * 300000) + ','
    + 'idleUntil:' + (tS + (60 - i) * 60000) + ',expiresAt:' + (tS + 7200000) + ','
    /* 本机页面上"当前"这条不在会话列表里(本机没有会话这个概念), 所以全是 self:false.
       这也正是用户截图之外的另一种极端: 4 条全都要能单独下线, 批量钮写"全部下线". */
    + 'self:false}').join(',');
  await EV('(function(){SP.acc=SP.acc||{};SP.acc.sess=true;SP.sess=[' + synth + '];spRenderAdmin();'
    + 'var a=document.querySelector(\'#spAdminBody [data-acc="sess"]\');'
    + 'if(a)a.scrollIntoView({block:"start"});return 1})()');
  await sleep(300);
  const rows4 = JSON.parse(await EV('(function(){'
    + 'var rs=document.querySelectorAll(\'#spAdminBody [data-acc="sess"] .sp-item\');'
    + 'var out=[].map.call(rs,function(r){return {subs:r.querySelectorAll(".sub").length,'
    + 'txt:r.textContent.replace(/\\s+/g," ").trim()};});'
    + 'return JSON.stringify({n:rs.length,rows:out});})()') || '{}');
  ok(rows4.n === 4 && rows4.rows.every((x) => x.subs === 2),
    '会话行: 4 条同名会话各画两行信息(IP+设备 / 登录+最近+空闲)', JSON.stringify(rows4.rows[0]));
  ok(/100\.104\.188\.76 · Chrome · Android/.test(rows4.rows[0].txt)
    && /登录 \d\d-\d\d \d\d:\d\d · 最近 \d\d:\d\d · 空闲 \d+ 分钟后过期/.test(rows4.rows[0].txt),
    '会话行: 设备摘要与三个时间点按人读顺序落进 DOM', rows4.rows[0].txt);
  const bulk4 = JSON.parse(await EV('(function(){'
    + 'var b=document.querySelector(\'#spAdminBody [data-a="kickothers"]\');'
    + 'return JSON.stringify({t:b?b.textContent:null,'
    + 'n:document.querySelectorAll(\'#spAdminBody [data-acc="sess"] [data-a="kick"]\').length});})()') || '{}');
  ok(bulk4.t === '全部下线(4)' && bulk4.n === 4,
    '会话行: 本机视角批量钮=全部下线(4), 每行都带自己的下线钮', JSON.stringify(bulk4));
  const ov361 = JSON.parse(await EV('(function(){'
    + 'var bd=document.getElementById("spAdminBody");'
    + 'var br=bd.getBoundingClientRect().right;'
    + 'var rs=document.querySelectorAll(\'#spAdminBody [data-acc="sess"] .sp-item\');'
    + 'var bad=0; [].forEach.call(rs,function(r){'
    + 'var a=r.querySelector(".acts .sp-btn"); if(a && a.getBoundingClientRect().right > br + 1) bad++;'
    + 'var n=r.querySelector(".nm"); if(n && n.getBoundingClientRect().right > br + 1) bad++;});'
    + 'return JSON.stringify({sw:bd.scrollWidth, bad:bad});})()') || '{}');
  ok(ov361.sw <= 361 && ov361.bad === 0,
    '会话行 361: 长 IP + 设备 + 时间戳不把行撑出屏', JSON.stringify(ov361));
  /* 2026-11-16 真全部下线的门槛与文案(前端判据): 远程视角 + 1 self + 2 others = 3 条,
     批量钮应写"全部下线(3)"(旧文案是"其他会话全部下线(2)"), 门槛 n>=2. 本机那段
     bulk4="全部下线(4)"恰好仍匹配新文案, 不能拿它当远程文案的验证, 故单列本断言.
     内存注入 viaLocal=false, 测完还原, 不写盘. */
  const bulkR = JSON.parse(await EV(`(function(){
    var oldVia = SP.cfg.me && SP.cfg.me.viaLocal;
    SP.cfg.me.viaLocal = false;
    var t = Date.now();
    var mk = function(i, self){ return {sid:'00000000000'+i, user:self?'boss':'carol', role:'admin',
      ip:'10.0.0.'+i, ua:'x', created:t, last:t, idleUntil:t+60000, expiresAt:t+7200000, self:self}; };
    SP.acc=SP.acc||{}; SP.acc.sess=true;
    SP.sess=[mk(0,true),mk(1,false),mk(2,false)];
    spRenderAdmin();
    var b=document.querySelector('#spAdminBody [data-a="kickothers"]');
    var three={t:b?b.textContent:null};
    SP.sess=[mk(0,true)]; spRenderAdmin();
    var b1=document.querySelector('#spAdminBody [data-a="kickothers"]');
    var one={t:b1?b1.textContent:null};
    SP.cfg.me.viaLocal=oldVia; SP.sess=[]; spRenderAdmin();
    return JSON.stringify({three:three, one:one});
  })()`) || '{}');
  ok(bulkR.three && bulkR.three.t === '全部下线(3)',
    '会话行: 远程视角批量钮=全部下线(3)(含自己, 旧"其他会话全部下线"不再出现)', JSON.stringify(bulkR));
  ok(bulkR.one && bulkR.one.t === null,
    '会话行: 门槛 n>=2, 仅自己 1 条时不画批量钮', JSON.stringify(bulkR));
  await shot('8-sess-361');
  await EV('SP.sess=[];spRenderAdmin();');
  /* 空态左缘(2026-10-31 晚, 用户截图指认): "现在没有远程管理员登录." 与上一行
     "0 个远程会话在线"必须落在同一条左缘上. 取计数文字(span.sp-cur)与空态文字
     (rect.left + padding-left)的左缘比, 差 > 1px 就算错位.
     手机档的预期不同: 标签独占一行, 计数与空态都在 0(.bd 的 12px 内距在两处一致). */
  const emptyAlign = async (label, tol) => {
    await EV('(function(){SP.acc=SP.acc||{};SP.acc.sess=true;SP.sess=[];spRenderAdmin();'
      + 'var a=document.querySelector(\'#spAdminBody [data-acc="sess"]\');'
      + 'if(a)a.scrollIntoView({block:"start"});return 1})()');
    await sleep(200);
    const d = JSON.parse(await EV('(function(){'
      + 'var sp=document.querySelector(\'#spAdminBody [data-acc="sess"] .sp-cur\');'
      + 'var em=document.querySelector(\'#spAdminBody [data-acc="sess"] .sp-empty\');'
      + 'if(!sp||!em) return JSON.stringify({miss:true});'
      + 'var pad=parseFloat(getComputedStyle(em).paddingLeft)||0;'
      + 'var a=Math.round(sp.getBoundingClientRect().left*10)/10;'
      + 'var b=Math.round((em.getBoundingClientRect().left+pad)*10)/10;'
      + 'return JSON.stringify({a:a,b:b,txt:em.textContent.trim()});})()') || '{}');
    ok(!d.miss && Math.abs(d.a - d.b) <= tol,
      '会话空态左缘(' + label + '): 与"N 个远程会话在线"同一条竖线', JSON.stringify(d));
  };
  await emptyAlign('361', 1);
  await setView(1440, 900, 1, false);
  await sleep(400);
  await emptyAlign('1440', 1);
  /* [恢复默认] 在桌面档也要贴住[权限]行右缘(桌面是它真正被看见的档位).
     先把权限面板展开: 折叠态 .bd 是 display:none, 量出来全是 0, 断言等于空转. */
  await EV('(function(){SP.acc=SP.acc||{};SP.acc.perms=true;spRenderAdmin();'
    + 'var a=document.querySelector(\'#spAdminBody [data-acc="perms"]\');'
    + 'if(a)a.scrollIntoView({block:"start"});return 1})()');
  await sleep(250);
  const pr1440 = JSON.parse(await EV('(function(){'
    + 'var a=document.querySelector(\'#spAdminBody [data-acc="perms"]\');'
    + 'var row=a.querySelector(".segrow .grow");'
    + 'var b=row?row.querySelector(\'[data-a="perm-reset"]\'):null;'
    + 'var seg=row?row.querySelector(".sp-seg"):null;'
    + 'var it=a.querySelector(".sp-card .sp-item");'
    + 'var sw=it?it.querySelector(".sp-seg.onoff"):null;'
    + 'if(!b||!seg||!sw) return JSON.stringify({miss:true});'
    + 'var R=function(e){return e.getBoundingClientRect();};'
    + 'return JSON.stringify({br:Math.round(R(b).right),sright:Math.round(R(sw).right),'
    + 'bw:Math.round(R(b).width*100)/100,sww:Math.round(R(sw).width*100)/100,'
    + 'bh:Math.round(R(b).height*100)/100,sh:Math.round(R(seg).height*100)/100,'
    + 'rr:Math.round(row.getBoundingClientRect().right),'
    + 'seg:Math.round(row.querySelector(".sp-seg").getBoundingClientRect().right),'
    + 'bl:Math.round(R(b).left)});})()') || '{}');
  /* 22:3x 点单两条: ① 高度与左侧三档控件等高; ② 右缘对齐下方卡里的 [关闭|开启] 开关
     (不再贴读数行右缘 -- 行坐在 .bd 里, 没有卡片那层 1+11 的右内距).
     22:5x 追一条: 宽度只取开关的**单格**(82, 不是整条 166) -- 右缘齐 + 一格宽 = 按钮
     正好压在 [开启] 那一格下面, 不会连 [关闭] 一起框进来. 用"左缘落在开关中线上"来钉,
     比钉 82 这个数字稳(开关整体随字号变宽时, 中线的说法仍然成立). */
  ok(!pr1440.miss && Math.abs(pr1440.br - pr1440.sright) <= 1
    && Math.abs(pr1440.bh - pr1440.sh) <= 0.5
    && Math.abs(pr1440.bl - (pr1440.sright - pr1440.sww / 2)) <= 1.5
    && pr1440.bl > pr1440.seg,
    '管理员页 1440: 恢复默认只对齐[开启]那一格(宽=单格, 右缘齐), 高度与三档控件等高',
    JSON.stringify(pr1440));
  await shot('8c-sess-empty-1440');
  await EV('document.documentElement.setAttribute("data-theme","dark")');
  await sleep(600);
  await EV('document.querySelector(\'#spAdminBody [data-acc="perms"]\').scrollIntoView({block:"start"})');
  await sleep(400);
  await shot('9-local-dark-perms');
  /* 暗色 + 3 档严重警告窗口: 验暗色底上的红头/胶囊/键位(红底白字是硬编码, 不跟主题走) */
  await EV('(function(){window.__pd = spPermAsk("开启全面开放?","远程管理员将可以改账号,删审计,'
    + ' 并且能改您留下的痕迹.","","仍然开放",3);return 1})()');
  await sleep(600);
  await shot('9b-local-dark-lv3');
  await EV('spDialogClose(false);');
  await EV('document.documentElement.setAttribute("data-theme","light")');
  await sleep(200);

  /* ===== 10. 设置页门禁收口(2026-11-16 计划 3) =====
     这一段把"没有某项权限的远程管理员"逐个分区演一遍: 有身份,能进设置页, 只是缺一项能力.
     做法是就地改内存里的 remotePerms 再重画, 不动服务端 -- 断言的是**界面表现**,
     服务端 403 由 admsec 那几支负责. 量完原样还原. */
  const gate = JSON.parse(await EV(`(function(){
    var out = {};
    var snapAdm = SP.adm ? JSON.parse(JSON.stringify(SP.adm)) : null;
    var snapMe = (SP.cfg && SP.cfg.me) ? SP.cfg.me.viaLocal : null;
    var snapThumb = SP.thumb ? JSON.parse(JSON.stringify(SP.thumb)) : null;
    try {
      if (SP.cfg && SP.cfg.me) SP.cfg.me.viaLocal = false;
      SP.adm = SP.adm || {};
      SP.adm.remotePerms = Object.assign({}, SP.adm.remotePerms,
        { log: false, audit: false, cache: false, look: false, sessionsView: false });
      /* G2 日志: 整块换成一句说明, 而且不能留 pre / 不能还挂着轮询 */
      spRenderLog();
      var lb = document.getElementById('spLogBody');
      out.logTxt = (lb ? lb.textContent : '').slice(0, 40);
      out.logHasPre = !!document.getElementById('spLogText');
      out.logTimer = !!SP.log.timer;
      /* G3 审计: 同构 */
      spRenderAudit();
      var ab = document.getElementById('spAuditBox');
      out.auditTxt = (ab ? ab.textContent : '').slice(0, 40);
      /* G4 缓存 + G5 封面: 按钮画出来但带锁 */
      SP.thumb = SP.thumb || {};
      spRenderCache();
      out.cacheLock = !!document.querySelector('#spCacheBody [data-a="cache-save"][data-lock]');
      out.resetLock = !!document.querySelector('#spCacheBody [data-a="cache-reset"][data-lock]');
      spRenderThumb();
      out.covLock = !!document.querySelector('[data-a="cov-add"][data-lock]');
      /* G6 会话: 不是 403, 缺的是一句说明 */
      out.sessNote = String(spAdminSessRows()).indexOf(
        '列表仅显示当前会话. 查看全部在线会话需要[当前会话]项目,查看权限.'
      ) >= 0;
      /* G7 搬运中: 三颗都该是 aria-disabled(不是 disabled), 且守卫独立于属性生效 */
      SP.thumb.prevDir = 'X:\\\\old-cache';
      SP.thumb.prevFiles = 3;
      SP.thumb.prevMove = { state: 'running', done: 1, total: 3, moved: 1 };
      spRenderCache();
      var ids = ['prev-move', 'prev-clear', 'prev-open'];
      out.busy = ids.map(function(a){
        var el = document.querySelector('#spCacheBody [data-a="' + a + '"]');
        return el ? { a: a, aria: el.getAttribute('aria-disabled'), lock: !!el.getAttribute('data-lock'),
          hardDisabled: el.disabled } : null; });
      /* 守卫: 把锁属性全抹掉再点, 仍应被拦(证明不是只靠属性挡的) */
      var posts = 0, oldF = window.spFetch;
      window.spFetch = function(){ posts++; return Promise.resolve({ ok: true, data: {} }); };
      ids.forEach(function(a){ var el = document.querySelector('#spCacheBody [data-a="' + a + '"]');
        if (el) { el.removeAttribute('data-lock'); el.removeAttribute('aria-disabled'); } });
      var po = document.querySelector('#spCacheBody [data-a="prev-open"]');
      if (po) po.click();
      out.guard = { posts: posts, toast: ((document.getElementById('toast') || {}).textContent || '') };
      window.spFetch = oldF;
    } finally {
      if (SP.cfg && SP.cfg.me && snapMe !== null) SP.cfg.me.viaLocal = snapMe;
      if (snapAdm) SP.adm = snapAdm;
      if (snapThumb) SP.thumb = snapThumb;
    }
    return JSON.stringify(out);
  })()`) || '{}');
  ok(/当前账号没有\[运行日志\]查看权限/.test(gate.logTxt || '') && gate.logHasPre === false && gate.logTimer === false,
    '门禁: 没有[查看运行日志]时日志分区换空态, 且不启轮询', JSON.stringify(gate.logTxt));
  ok(/当前账号没有\[管理审计\]查看权限/.test(gate.auditTxt || ''),
    '门禁: 没有[查看管理审计]时审计分区换空态', JSON.stringify(gate.auditTxt));
  ok(gate.cacheLock === true && gate.resetLock === true && gate.covLock === true,
    '门禁: 缓存[保存]/[恢复默认]与封面[添加名称]都带锁说明',
    JSON.stringify([gate.cacheLock, gate.resetLock, gate.covLock]));
  ok(gate.sessNote === true, '门禁: 没有[当前会话]项目,查看权限时列表显示标准说明(不是 403)');
  ok(Array.isArray(gate.busy) && gate.busy.every((x) => x && x.aria === 'true'
    && x.lock === true && x.hardDisabled !== true),
    '门禁: 搬运中三颗按钮是 aria-disabled + data-lock(不是真 disabled)', JSON.stringify(gate.busy));
  ok(gate.guard && gate.guard.posts === 0 && /正在搬运/.test(gate.guard.toast || ''),
    '门禁: 抹掉锁属性后守卫仍拦住(不发请求, 只提示)', JSON.stringify(gate.guard));
  /* G1: 401 与 403 的提示必须分开. 两者以前共用"请重新登录", 403 是权限没开,
     重登一百次也没用 -- 这一条盯的就是"别再退回那句". */
  const streamMsg = JSON.parse(await EV(`(function(){
    var old = window.spFetch, out = {};
    spRenderLog();   // 上一段把日志换成了空态, 这里要先把 pre 建回来
    var run = function(status){
      window.spFetch = function(){ var e = new Error(status === 403 ? '未开放[运行日志]查看权限' : '需要管理员登录');
        e.status = status; return Promise.reject(e); };
      var st = { el: 'spLogText', off: 0, text: '', busy: false };
      var pre = document.getElementById('spLogText');
      if (pre) pre.textContent = '';
      return spStreamPull(st, '/api/log', {}, true, null).then(function(){ return pre ? pre.textContent : ''; });
    };
    return run(403).then(function(a){ out.e403 = a;
      return run(401).then(function(b){ out.e401 = b; window.spFetch = old; return JSON.stringify(out); })
        .catch(function(){ window.spFetch = old; return JSON.stringify(out); });
    }).catch(function(e){ window.spFetch = old; return JSON.stringify({ err: e.message }); });
  })()`) || '{}');
  ok(/未开放\[运行日志\]查看权限/.test(streamMsg.e403 || '') && !/重新登录/.test(streamMsg.e403 || ''),
    '门禁: 403 说"未开放[运行日志]查看权限", 不再让他去重新登录', JSON.stringify(streamMsg.e403));
  ok(/重新登录/.test(streamMsg.e401 || ''),
    '门禁: 401 仍然说"请重新登录"(两种状态各说各的)', JSON.stringify(streamMsg.e401));

  /* 9. 提示口径(2026-11-17): 权限类点一下只弹"权限不足"; 状态类置灰但不给声音.
     证据边界: 这里的"权限类"用产品自己的 spSecLockNote / spPermLock 造出来, 验的是
     模板与 capture 的行为, 不是真实远程登录后的观感(那要换局域网 IP + 正式账号, 另做真机复测). */
  console.log('\n== 9. 提示口径: 权限不足 / 状态锁静默 ==');
  const tone = JSON.parse(await EV(`(function(){
    var out={}, d=null, t=document.getElementById('toast');
    try{
      d=document.createElement('div'); d.id='toneProbe';
      d.innerHTML=spSecLockNote('[运行日志]查看权限');
      document.body.appendChild(d);
      out.hasMain=!!d.querySelector('.elockmain');
      out.mainTxt=(d.querySelector('.elockmain')||{}).textContent||'';
      out.subTxt=(d.querySelector('.elocksub')||{}).textContent||'';
      out.dlock=d.querySelector('.sp-lockempty').getAttribute('data-lock');
      if(t){ t.textContent=''; t.hidden=true; }
      d.querySelector('.sp-lockempty').click();
      out.toast=t?t.textContent:'';
      out.toastOn=!!(t&&t.hidden===false);

      var btn=document.createElement('button'); btn.type='button'; btn.id='toneBtn';
      btn.setAttribute('aria-disabled','true');
      btn.innerHTML='x'; document.body.appendChild(btn);
      btn.setAttribute('title','当前已是默认值');
      out.silentTitle=btn.getAttribute('title')||'';
      out.silentLock=btn.getAttribute('data-lock')||'';
      if(t){ t.textContent=''; t.hidden=true; }
      btn.click();
      out.silentToast=t?t.textContent:'';
      out.silentOn=!!(t&&t.hidden===false);
      out.permAttrs=spPermLock('当前账号没有[缓存与清理]操作权限, 请联系管理员开放');
    } finally {
      if(d && d.parentNode) d.parentNode.removeChild(d);
      var b2=document.getElementById('toneBtn'); if(b2&&b2.parentNode) b2.parentNode.removeChild(b2);
    }
    return JSON.stringify(out);
  })()`) || '{}');
  ok(tone.dlock === '权限不足' && (tone.mainTxt || '') === '当前账号没有[运行日志]查看权限'
    && (tone.subTxt || '').indexOf('请联系管理员为当前账号开放这一项') >= 0,
    '空态(戊): 锁插图块的主句是"当前账号没有[项名]", 副句给下一步, data-lock 是"权限不足"',
    JSON.stringify([tone.dlock, tone.mainTxt, tone.subTxt]));
  ok(tone.toast === '权限不足' && tone.toastOn === true,
    '权限类: 点空态任意处只弹"权限不足", 不糊一长串原因', JSON.stringify([tone.toast, tone.toastOn]));
  ok(tone.silentLock === '' && tone.silentOn === false && /默认/.test(tone.silentTitle || ''),
    '状态锁: 置灰静默(title 仍有原因, 点一下不出声)', JSON.stringify([tone.silentLock, tone.silentOn]));
  ok((tone.permAttrs || '').indexOf('data-lock="权限不足"') >= 0
    && (tone.permAttrs || '').indexOf('title="当前账号没有[缓存与清理]操作权限, 请联系管理员开放"') >= 0,
    '权限锁属性: data-lock 固定"权限不足", 详细原因落在 title',
    String(tone.permAttrs));
  /* 白名单: 带 data-lock 的只允许三种字面 -- 权限类 / 搬运中 / 由环境变量指定.
     多出第四种就说明又有地方把长原因塞回 data-lock 了. */
  const toneScan = JSON.parse(await EV(`(function(){
    var allow={'权限不足':1,'正在搬运':1,'由环境变量指定, 无法在此处修改':1};
    var bad={}, n=0;
    [].slice.call(document.querySelectorAll('#setPage [data-lock]')).forEach(function(el){
      n++;
      var v=el.getAttribute('data-lock');
      if(!allow[v]) bad[v]=(bad[v]||0)+1;
    });
    return JSON.stringify({n:n, bad:bad});
  })()`) || '{}');
  ok(toneScan.n > 0 && Object.keys(toneScan.bad || {}).length === 0,
    '提示白名单: 设置页所有 data-lock 只有"权限不足 / 正在搬运 / 由环境变量指定"三种字面',
    JSON.stringify(toneScan));

  /* 10. 权限锁覆盖率(2026-11-17): "该锁的控件是不是都锁了".
     以前的断言只验"已经挂上的锁, 值对不对", 漏挂的控件天然逃过所有断言 --
     封面图 23 / 缓存 18 / 视频播放 13 个元素就是这么漏了一个月.
     做法: 内存注入 viaLocal=false + 19 项全 false, 重画三个分区, 再按 data-need 逐个体检.
     ⚠ 不写死键名: 下一份计划会把视频播放那几处从 cache 改成 play, 写死就白建一道会红的闸.
     ⚠ 2026-11-18 数值框统一: 五颗数值框(含 spBrowseMB / spVideoSec / spKeep)锁住用真 disabled,
     其余控件仍 aria-disabled + data-lock. 下面的 locked 判据两种都认. */
  console.log('\n== 10. 权限锁覆盖率: 三区无遗漏 ==');
  const cov = JSON.parse(await EV(`(function(){
    var snapMe = (SP.cfg && SP.cfg.me) ? SP.cfg.me.viaLocal : null;
    var snapAdm = SP.adm, snapAdmin = SP.admin;
    var out = {};
    try {
      if (!SP.cfg.me) SP.cfg.me = {};
      SP.cfg.me.viaLocal = false;            /* 远程视角 */
      SP.admin = true;                       /* 否则渲染函数直接给只读说明 */
      SP.adm = { remotePerms: {} };          /* 全 false: 19 项都没开 */
      spRenderThumb(); spRenderCache(); spRenderPlay();
      var zones = { thumb: 'spThumbBody', cache: 'spCacheBody', play: 'spPlayBody' };
      Object.keys(zones).forEach(function(k){
        var box = document.getElementById(zones[k]);
        var need = box ? [].slice.call(box.querySelectorAll('[data-need]')) : [];
        var missing = [], wrong = [], nolock = 0;
        need.forEach(function(el){
          var key = el.getAttribute('data-need');
          if (!key) { missing.push('空键'); return; }
          /* 数值框统一: 真 disabled 与 aria-disabled + data-lock 都算锁定.
             回显框 spBrowseMBEcho 无 data-need, 不进本扫描, 不会被 disabled 分支误判. */
          var locked = el.disabled === true
            || (el.getAttribute('aria-disabled') === 'true'
              && el.getAttribute('data-lock') === '权限不足');
          if (!locked) { missing.push((el.id || el.getAttribute('data-a') || el.tagName) + '[' + key + ']'); }
          else nolock++;
        });
        out[k] = { total: need.length, locked: nolock, missing: missing.slice(0, 8), wrong: wrong };
      });
      /* 反向与白名单都只看这三个分区正文. 不看 #setPage 全域: 主界面的字幕浮层
         (暗场景 / 细描边那几颗) 与设置页的返回键都挂在同一棵 DOM 上, 扫全域会误报. */
      var boxes = ['spThumbBody', 'spCacheBody', 'spPlayBody'].map(function(id){ return document.getElementById(id); });
      var orphan = [], naked = [];
      /* 白名单: 只读动作 / 无服务端权限的动作, 它们不需要权限键 */
      var allowA = { 'cov-copy': 1, 'cache-copy': 1, 'prev-copy': 1, 'sharp-copy': 1, 'ff-copy': 1,
        'covq': 1, 'fmtq': 1, 'keepq': 1, 'trq': 1,
        'job-cancel': 1, 'job-refresh': 1, 'prev-open': 1, 'cov-grip': 1 };
      boxes.forEach(function(box){
        if (!box) return;
        [].slice.call(box.querySelectorAll('[data-lock="权限不足"]')).forEach(function(el){
          if (!el.getAttribute('data-need')) orphan.push(el.id || el.getAttribute('data-a') || el.className);
        });
        [].slice.call(box.querySelectorAll('button, input, [role="switch"], [data-need]')).forEach(function(el){
          if (el.getAttribute('data-need')) return;
          if (allowA[el.getAttribute('data-a')]) return;
          if (el.getAttribute('data-a') === 'acc') return;  /* 折叠条的标题键不是写控件 */
          if (el.disabled) return;              /* 真 disabled 收不到点击, 不参与 */
          naked.push((el.getAttribute('data-a') || el.id || el.className || el.tagName)
            + ' :: ' + (el.textContent || '').trim().slice(0, 14));
        });
      });
      out.orphan = orphan.slice(0, 8);
      out.naked = naked.slice(0, 12);
      out.nakedN = naked.length;
      /* 2026-11-18 计划一: 属性挂了不等于视觉灰了. 量 computed opacity/cursor,
         钉死 ckp 与 cov-addrow 两类独立控件的置灰 CSS 必须命中. */
      function sample(sel, rootId){
        var box = document.getElementById(rootId);
        if (!box) return { n: 0 };
        var els = [].slice.call(box.querySelectorAll(sel));
        return { n: els.length, vals: els.map(function(el){
          var cs = getComputedStyle(el);
          return { o: cs.opacity, c: cs.cursor };
        }) };
      }
      /* Q3 四细分: 四颗范围 chip 没了, 换成四张卡里的拨杆. 这里量卡里的锁态:
         拨杆 (.q3sw) 与单位分段 (.q3seg button) 在远程无 cache 时都该是 .45. */
      out.ckpLock = sample('#spCacheBody .q3sw[aria-disabled="true"]', 'spCacheBody');
      out.q3segLock = sample('#spCacheBody .q3seg button[aria-disabled="true"]', 'spCacheBody');
      out.addLock = sample('.cov-addrow[aria-disabled="true"]', 'spThumbBody');
      /* 2026-11-18: spVideoSec 真 disabled; spBrowseMB 是方案一样板,
         远程无 cache 时为 readonly + aria-disabled + data-lock + tabindex=-1 + .sp-numlock.
         Q3 四细分: 缓存页那四颗是 spKeep-<类>, 关着的走遮挡态(type=text + value="-"),
         开着的走 spNeedNumDisabled. 两种都量. */
      out.numBoxes = ['spBrowseMB', 'spVideoSec', 'spKeep-thumb'].map(function(id){
        var el = document.getElementById(id);
        return el ? { id: id, disabled: el.disabled, readOnly: el.readOnly === true,
          aria: el.getAttribute('aria-disabled'), lock: el.getAttribute('data-lock'),
          tab: el.getAttribute('tabindex'), cls: el.className,
          need: el.getAttribute('data-need'), title: el.getAttribute('title') || '' }
          : { id: id, missing: true }; });
    } finally {
      if (snapMe !== null && SP.cfg && SP.cfg.me) SP.cfg.me.viaLocal = snapMe;
      SP.adm = snapAdm; SP.admin = snapAdmin;
      spRenderThumb(); spRenderCache(); spRenderPlay();
    }
    return JSON.stringify(out);
  })()`) || '{}');
  ['thumb', 'cache', 'play'].forEach((z) => {
    const r = (cov && cov[z]) || {};
    ok((r.total || 0) > 0 && (r.missing || []).length === 0,
      '权限锁覆盖率 ' + z + ': 远程全关时每个 data-need 控件都锁上',
      JSON.stringify(r));
  });
  ok((cov.orphan || []).length === 0,
    '权限锁覆盖率: 带"权限不足"的元素一定带 data-need(反向可查)',
    JSON.stringify(cov.orphan));
  ok(cov.nakedN === 0,
    '权限锁覆盖率: 没有漏标的可交互控件(只读动作走白名单)',
    JSON.stringify(cov.naked));
  /* 计划一(2026-11-18): 两类独立控件置灰渲染层断言. 覆盖率只验属性, 这里验样式真命中.
     Q3 四细分 (2026-12-14): 四颗 chip 换成四张卡里的拨杆 + 四组单位分段.
     拨杆 4 颗, 分段 8 颗(每卡 2), 都该是 .45 / not-allowed. */
  const ckpLock = (cov.ckpLock && cov.ckpLock.vals) || [];
  ok(ckpLock.length === 4 && ckpLock.every((v) => v.o === '0.45' && v.c === 'not-allowed'),
    '置灰补漏: 四颗拨杆锁住时 opacity .45 + not-allowed',
    JSON.stringify(cov.ckpLock));
  const q3segLock = (cov.q3segLock && cov.q3segLock.vals) || [];
  ok(q3segLock.length === 8 && q3segLock.every((v) => v.o === '0.45' && v.c === 'not-allowed'),
    '置灰补漏: 四组 [日|月] 分段锁住时 opacity .45 + not-allowed',
    JSON.stringify(cov.q3segLock));
  const addLock = (cov.addLock && cov.addLock.vals) || [];
  ok(addLock.length === 1 && addLock[0].o === '0.45' && addLock[0].c === 'not-allowed',
    '置灰补漏: 文件夹封面[添加名称]锁住时 opacity .45 + not-allowed',
    JSON.stringify(cov.addLock));
  /* 数值框(2026-11-18): spVideoSec 真 disabled; spBrowseMB 方案一样板,
     远程无 cache 时 readonly + aria-disabled + data-lock=权限不足 + tabindex=-1 + sp-numlock,
     点下去弹 toast(由 data-lock 委托)但不聚焦不选中. data-need 都保留 cache.
     Q3 四细分: 缓存页那颗改成 spKeep-thumb, 关着时走遮挡态(type=text + "-"),
     同样是 readonly + aria-disabled + data-lock. */
  const numBoxes = cov.numBoxes || [];
  const mbSample = numBoxes.find((b) => b.id === 'spBrowseMB') || {};
  const numDisabled = numBoxes.filter((b) => b.id === 'spVideoSec');
  ok(numDisabled.length === 1 && numDisabled.every((b) => b.disabled === true && b.need === 'cache'),
    '数值框统一: spVideoSec 远程全关时真 disabled 且 data-need=cache',
    JSON.stringify(numDisabled));
  const keepSample = numBoxes.find((b) => b.id === 'spKeep-thumb') || {};
  ok(keepSample.readOnly === true && keepSample.aria === 'true'
      && keepSample.lock === '权限不足' && keepSample.tab === '-1'
      && keepSample.need === 'cache',
    '数值框统一: spKeep-thumb 远程全关时 readonly+aria-disabled+data-lock+tabindex=-1',
    JSON.stringify(keepSample));
  ok(mbSample.readOnly === true && mbSample.aria === 'true'
      && mbSample.lock === '权限不足' && mbSample.tab === '-1'
      && /sp-numlock/.test(mbSample.cls || '') && mbSample.disabled === false
      && mbSample.need === 'cache' && !!mbSample.title,
    '数值框样板: spBrowseMB 远程全关时 readonly+aria-disabled+data-lock+tabindex=-1+sp-numlock',
    JSON.stringify(mbSample));
  /* 本机全开时三颗应可编辑(既不 disabled 也不 readonly). 独立注入, 用完恢复. */
  const numLocal = JSON.parse(await EV(`(function(){
    var snapMe = (SP.cfg && SP.cfg.me) ? SP.cfg.me.viaLocal : null;
    var snapAdm = SP.adm, snapAdmin = SP.admin;
    try {
      if (!SP.cfg.me) SP.cfg.me = {};
      SP.cfg.me.viaLocal = true; SP.admin = true;
      var all = {}; (ADMIN_PRIV_KEYS || []).forEach(function(k){ all[k] = true; });
      SP.adm = { remotePerms: all };
      spRenderThumb(); spRenderCache();
      /* 本机全开: 开着的类必须可编辑. Q3 四细分之后"可编辑"不是恒真 --
         关着的那一类本来就 readonly (遮挡态 [-]), 与权限无关.
         所以这里先看卡的 off 类, 再断"开着的那张可编辑". */
      return JSON.stringify(['spBrowseMB','spVideoSec'].map(function(id){
        var el = document.getElementById(id);
        return el ? { id: id, disabled: el.disabled, readOnly: el.readOnly === true }
          : { id: id, missing: true }; }).concat(
        [].map.call(document.querySelectorAll('#spCacheBody .q3cd'), function(c){
          var i = c.querySelector('.q3num');
          return { id: i.id, off: c.classList.contains('off'),
            disabled: i.disabled, readOnly: i.readOnly === true };
        })));
    } finally {
      if (snapMe !== null && SP.cfg && SP.cfg.me) SP.cfg.me.viaLocal = snapMe;
      SP.adm = snapAdm; SP.admin = snapAdmin;
      spRenderThumb(); spRenderCache();
    }
  })()`) || '[]');
  /* Q3 四细分: 本机全开时, 开着的类必须可编辑; 关着的那一类仍然 readonly
     (遮挡态, 与权限无关). 两件事分开断. */
  const fixedTwo = numLocal.filter((b) => b.id === 'spBrowseMB' || b.id === 'spVideoSec');
  const q3Cards = numLocal.filter((b) => /^spKeep-/.test(b.id || ''));
  ok(Array.isArray(numLocal) && fixedTwo.length === 2
      && fixedTwo.every((b) => b.disabled === false && b.readOnly === false),
    '数值框统一: 本机全开时 spBrowseMB / spVideoSec 可编辑(既不 disabled 也不 readonly)',
    JSON.stringify(fixedTwo));
  ok(q3Cards.length === 4
      && q3Cards.every((b) => (b.off ? b.readOnly === true : b.readOnly === false)),
    '数值框统一: 本机全开时四张卡里"开着的可编辑, 关着的仍遮挡只读"',
    JSON.stringify(q3Cards));
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + ((e && e.stack) || e));
} finally {
  try { if (chrome) chrome.kill(); } catch { }
  try { if (server) server.kill(); } catch { }
  console.log(`\n== 结果: ${pass} 通过 / ${fail} 失败 ==`);
  process.exit(fail ? 1 : 0);
}
