/* 跨管理员失效信号通道专项 (2026-11-19).
   这条链只有真浏览器能验: 服务端推 key, 前端 fetch + ReadableStream 收流,
   再走 SyncBus 的取号 / fetch / 验号 / apply / sig / render.
   测试覆盖三件事:
     1. SSE 原始 payload 只有 keys, 没有任何配置数据.
     2. A 管理员写操作后, B 管理员页在约 1 秒内重画到新值.
     3. B 只读管理员收到高权限域信号后仍走自己的 GET, 画面不出现无权数据.
   ⚠ 自起服务在临时数据目录 + 独立端口, 不碰 8787 真实例.
   账号与口令运行时随机生成, 只存在进程内存与 users.json 的哈希字段里, 不写进源码.
   用法: node test/synclive.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'synclive.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.UPORT || 8796);
const CDP_A = Number(process.env.CDP_A_PORT || 9340);
const CDP_B = Number(process.env.CDP_B_PORT || 9341);
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

const LAN_SCORE = (ip) => {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  if (/^169\.254\./.test(ip)) return 9;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return 8;
  return 5;
};
const forcedLanIp = process.env.SYNCLIVE_LAN_IP || '';
const lanIp = (() => {
  if (forcedLanIp) return forcedLanIp;
  const cands = [];
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) cands.push(a.address);
  }
  cands.sort((x, y) => LAN_SCORE(x) - LAN_SCORE(y));
  return cands[0] || '';
})();
if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
if (!forcedLanIp && (!lanIp || LAN_SCORE(lanIp) >= 8)) {
  console.log('SKIP: 没有可用的局域网 IPv4 (取到 ' + (lanIp || 'none') + '), 造不出远程管理员视角');
  process.exit(0);
}
const LOCAL_BASE = `http://127.0.0.1:${PORT}/`;
const LAN_BASE = `http://${lanIp}:${PORT}/`;

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-sync-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }], overrides: {},
}, null, 2), 'utf8');
/* 起始 auto=false: 启动 15 秒那次自动清扫不会提前改 lastClean,
   由测试自己按步骤开 / 关 / 再开, 把每一步的信号都留在浏览器连接窗口内. */
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({
  dir: '', prevDir: '', ffmpeg: '', sharpPath: '', auto: false,
  keepUnit: 'day', keepValue: 3650,
  scope: { thumb: true, cover: true, sub: true, play: true },
  videoSecond: 3, imageEngine: 'auto', thumbFormat: 'webp', browseSource: 'auto',
  maxSourceMB: 1, transcoder: 'auto',
  lastClean: 0, lastCleanRemoved: 0, lastCleanFreed: 0, lastCleanKept: 0,
}, null, 2), 'utf8');
/* 两个缓存文件: recent 留给手动清空, old 留给自动清理. 名字匹配 CACHE_NAME_RE. */
const thumbRoot = path.join(cacheDir, '.thumbcache');
fs.mkdirSync(thumbRoot, { recursive: true });
fs.writeFileSync(path.join(thumbRoot, 'a'.repeat(40) + '.jpg'), Buffer.alloc(1024, 7));
fs.writeFileSync(path.join(thumbRoot, 'b'.repeat(40) + '.jpg'), Buffer.alloc(1024, 9));
const oldMs = Date.now() - 10 * 86400000;
fs.utimesSync(path.join(thumbRoot, 'b'.repeat(40) + '.jpg'), new Date(oldMs), new Date(oldMs));

const userA = 'syncA' + crypto.randomBytes(4).toString('hex');
const userB = 'syncB' + crypto.randomBytes(4).toString('hex');
const passA = crypto.randomBytes(9).toString('base64url');
const passB = crypto.randomBytes(9).toString('base64url');
const basic = (u, p) => 'Basic ' + Buffer.from(u + ':' + p).toString('base64');

async function localReq(p, body) {
  const r = await fetch(LOCAL_BASE + p, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: LOCAL_BASE,
      'Sec-Fetch-Site': 'same-origin',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await r.json(); } catch (_) { /* ignore */ }
  return { status: r.status, json };
}

async function waitFor(fn, label, timeout = 3000) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) { /* page may be loading */ }
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(100);
  }
}

function connectCDP(port) {
  return new Promise(async (resolve, reject) => {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find((t) => t.type === 'page') || null;
      } catch (_) { /* chrome not ready */ }
    }
    if (!target) return reject(new Error('Chrome 调试页没起来: ' + port));
    const ws = new WebSocket(target.webSocketDebuggerUrl, {
      perMessageDeflate: false, maxPayload: 64 * 1024 * 1024,
    });
    let id = 0;
    const pend = new Map();
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    ws.addEventListener('message', (ev) => {
      let m;
      try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
      if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
    });
    const cmd = (method, params) => new Promise((res) => {
      const i = ++id;
      pend.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params: params || {} }));
    });
    const EV = async (expr) => {
      const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      const d = r.result || {};
      if (d.exceptionDetails) {
        const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
        throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
      }
      return d.result ? d.result.value : undefined;
    };
    resolve({
      ws, cmd, EV,
      async close() { try { ws.close(); } catch (_) {} },
    });
  });
}

function launchChrome(port, profile) {
  return spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,900',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank',
  ], { stdio: 'ignore' });
}

async function openAdminPage(page, auth, sec) {
  await page.cmd('Page.enable');
  await page.cmd('Runtime.enable');
  await page.cmd('Network.enable');
  await page.cmd('Network.setExtraHTTPHeaders', { headers: { Authorization: auth } });
  await page.cmd('Page.navigate', { url: LAN_BASE });
  const ready = await waitFor(() => page.EV('typeof openSetPage === "function"'), '页面加载', 6000);
  if (ready < 0) throw new Error('页面没加载出来');
  await page.EV('openSetPage(document.body)');
  await sleep(1200);
  const st = await page.EV('JSON.stringify({cfg:!!SP.cfg,admin:SP.admin})');
  ok(JSON.parse(st || '{}').cfg === true, '打开页面并读到配置基线', st);
  return st;
}

async function loginAdmin(page, user, pwd, sec) {
  const expr = `(async function(){
    await spLogin(${JSON.stringify(user)}, ${JSON.stringify(pwd)});
    await spLoadConfig();
    spAuthRender();
    await spShowSec(${JSON.stringify(sec)});
    return JSON.stringify({admin:SP.admin,user:SP.auth&&SP.auth.user,sid:!!(SP.auth&&SP.auth.sid)});
  })()`;
  const raw = await page.EV(expr);
  const st = JSON.parse(raw || '{}');
  ok(st.admin === true && st.sid === true && st.user === user, '正式 SCRAM 登录为 ' + user, raw);
  const ms = await waitFor(() => page.EV("SyncBus.connState === 'open'"), 'SSE open ' + user, 4000);
  ok(ms >= 0, user + ' 的失效信号长连接已打开', ms);
}

async function clickA(page, body) {
  const expr = `(async function(){
    const r = await spFetch('/api/thumbcache',{method:'POST',json:${JSON.stringify(body)}});
    return JSON.stringify(r);
  })()`;
  return JSON.parse(await page.EV(expr) || '{}');
}

async function postAs(page, url, body) {
  const expr = `(async function(){
    const r = await spFetch(${JSON.stringify(url)}, { method: 'POST', json: ${JSON.stringify(body)} });
    return JSON.stringify(r);
  })()`;
  return JSON.parse(await page.EV(expr) || '{}');
}

async function textOf(page, sel) {
  return String(await page.EV(`(function(){var e=document.querySelector(${JSON.stringify(sel)});return e?e.textContent:'';})()`) || '');
}

let server = null, chromeA = null, chromeB = null, pageA = null, pageB = null;

let srcHtml = '';
try {
  console.log('\n== 0a. 架构自检 (R6 静态, 读源码) ==');
  {
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    srcHtml = html;

    // 1) FILE_SYNC_KEYS 表里的每个 key, 前端要么有 spec, 要么在显式排除名单.
    const mapBlock = (srv.match(/const FILE_SYNC_KEYS = new Map\(\[([\s\S]*?)\]\);/) || [])[1] || '';
    const emitted = [...mapBlock.matchAll(/\[[A-Z_]+,\s*\[([^\]]+)\]\]/g)]
      .flatMap((m) => [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]));
    ok(emitted.length > 0, 'FILE_SYNC_KEYS 映射表可解析', emitted.join(','));
    const specKeys = [...html.matchAll(/spSyncReg\('([a-z]+)'/g)].map((m) => m[1]);
    for (const k of new Set(emitted)) {
      ok(specKeys.includes(k), '广播 key ' + k + ' 前端有对应 spec', specKeys.join(','));
    }
    for (const k of ['covercfg', 'playcfg', 'roots', 'browse', 'users']) {
      ok(specKeys.includes(k), '前端新域已注册: ' + k, specKeys.join(','));
    }
    // 精确路径匹配: 映射表用 [常量, [...]] 形式, 不含 basename/includes 动态匹配.
    ok(!/FILE_SYNC_KEYS[\s\S]{0,400}basename|basename[\s\S]{0,400}FILE_SYNC_KEYS/.test(srv),
      '文件映射用精确路径匹配, 无 basename');

    // 2) 无包含式裁剪覆盖 (sigKeys / sig: (state) =>).
    ok(!/sigKeys\s*:/.test(html), '源码无 sigKeys 包含式裁剪');
    ok(!/sig:\s*\(state\)\s*=>/.test(html), '源码无 sig: (state) 包含式覆盖');

    // 3) SIG_SKIP_PATHS 每个键是 "域:路径", 且不含两处必需时间戳.
    const skipBlock = (html.match(/const SIG_SKIP_PATHS = new Set\(\[([\s\S]*?)\]\);/) || [])[1] || '';
    const skipKeys = [...skipBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    ok(skipKeys.length > 0 && skipKeys.every((k) => k.includes(':')),
      'SIG_SKIP_PATHS 全为 域:路径 精确键', skipKeys.join(','));
    ok(!skipKeys.includes('lastQuery.at') && !skipKeys.includes('permLog.at')
      && !skipKeys.includes('sridx:lastQuery.at') && !skipKeys.includes('adm:permLog.at'),
      '排除表不误伤 lastQuery.at / permLog.at', skipKeys.join(','));

    // 4) spFetch 写方法成功只清本次提交域/字段 dirty, GET 不清; Q-07 不再全站清.
    //    T-20261230-17 (F-04): 按细粒度域 (spSyncClearDirtyDomain) 或字段 (spSyncClearDirtyFields) 清理,
    //    未映射写只释放挂起 (spSyncRenderRelease), 不再分区级全清.
    ok(/o\.method \|\| 'GET'[\s\S]{0,120}!== 'GET'[\s\S]{0,4000}spSyncClearDirtyDomain\(domain\)/.test(html)
      && /spSyncClearDirtyFields\(clearSec, clearFields\)/.test(html)
      && /else spSyncRenderRelease\(\);/.test(html),
      'spFetch 写方法成功按域/字段清 dirty, 其余只释放挂起');
    ok(!/spSyncClearAllDirty\(clearSec\)/.test(html) && /function spSyncClearDirtyFields\(sec, fields\)/.test(html),
      'spFetch 不再分区级清全部 dirty (字段级 helper 存在)');
    const dirtyCallCount = (html.match(/spSyncClearAllDirty\(/g) || []).length;
    ok(dirtyCallCount <= 3, 'dirty 清除单点收口 (调用点 <= 3)', dirtyCallCount);

    // 5) 新域签名走 SP_DOMAINS 按 key 的专用签名槽, 不拿整份配置当 state.
    const dedicated = [
      ["cache.signature('covercfg')", 'covercfg'],
      ["cache.signature('playcfg')", 'playcfg'],
      ["folders.signature('roots')", 'foldersSig'],
      ["folders.signature('browse')", 'browseSig'],
      ["users.signature('users')", 'usersSig'],
      ["search.signature('searchcfg')", 'searchCfgSig'],
    ];
    for (const [call, label] of dedicated) ok(html.includes('sig: () => SP_DOMAINS.' + call), '专用签名槽存在: ' + label);
    const scBlock = (html.match(/spSyncReg\('searchcfg'[\s\S]*?\n    \}\);/) || [''])[0];
    ok(scBlock.includes("SP_DOMAINS.search.signature('searchcfg')") && !scBlock.includes('state: () => spSearchSlot()'),
      'searchcfg 不用整份 SP.search 当签名', scBlock.slice(-200));

    // 6) everything gate 不再读 wanted, 软闸只在 tick 执行.
    const evBlock = (html.match(/spSyncReg\('everything'[\s\S]*?\n    \}\);/) || [''])[0];
    ok(evBlock.includes("gate: () => SyncGate.isAdmin(),") && !evBlock.includes('wanted !== false'),
      'everything gate 解自锁, wanted 不参与 gate', evBlock.slice(0, 320));
    const runBlock = (html.match(/function spSyncRun\(spec, opt\) \{[\s\S]*?\n  return task;\n\}/) || [''])[0];
    ok(/spec\.softGate\(\)/.test(html) && !runBlock.includes('spec.softGate()'),
      'softGate 只用于 tick, 不挡 invalidate restart');

    // 7) playcfg 走轻量端点, 焦点门有 focusout 与超时恢复.
    /* Q-06: thumbcache GET 已迁入 src/routes/thumbcache.js. */
    const thumbcacheRouteSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'thumbcache.js'), 'utf8');
    ok(html.includes("const PLAY_URL = '/api/thumbcache?cfg=play'") && thumbcacheRouteSrc.includes("u.searchParams.get('cfg') === 'play'"),
      'playcfg 使用轻量取数分支');
    ok(html.includes('focusout') && html.includes('FOCUS_TIMEOUT_MS') && html.includes('spSyncRenderFocusTimeout'),
      '焦点门有 focusout 与超时释放');

    // 8) 服务端新端点与管理员单位持久化.
    for (const t of ['uiUnits', 'evBroadcastIfChanged']) {
      ok(srv.includes(t), '服务端具备: ' + t);
    }
    /* Q-06: /api/roots 已迁入声明式路由模块, 断言改为检查路由声明与 server 接线. */
    const rootsRouteSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'roots.js'), 'utf8');
    ok(rootsRouteSrc.includes("path: '/api/roots'") && srv.includes("require('./src/routes/roots')"),
      '服务端具备: /api/roots 声明式路由 (src/routes/roots.js + server 接线)');
    /* Q-06: /api/users 已迁入声明式路由模块, 断言改为检查路由声明与 server 接线. */
    const usersRouteSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'users.js'), 'utf8');
    ok(usersRouteSrc.includes("path: '/api/users'") && srv.includes("require('./src/routes/users')"),
      '服务端具备: /api/users 声明式路由 (src/routes/users.js + server 接线)');
    /* Q-06: /api/covers 已迁入声明式路由模块, 断言改为检查路由声明与 server 接线. */
    const coversRouteSrc = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'covers.js'), 'utf8');
    ok(coversRouteSrc.includes("path: '/api/covers'") && srv.includes("require('./src/routes/covers')"),
      '服务端具备: /api/covers 声明式路由 (src/routes/covers.js + server 接线)');
    ok(/\[COVERS_FILE, \['covercfg'\]\]/.test(srv) && /\[BROWSE_CFG_FILE, \['browse'\]\]/.test(srv),
      'covers 与 browse 已进 FILE_SYNC_KEYS');

    // 9) 目录层失效统一出口结构 (共享文件夹目录层失效统一出口计划).
    const shellSrc = fs.readFileSync(path.join(ROOT, 'public', 'sp-shell.js'), 'utf8');
    ok(/const SyncWiring = createSyncWiring\(\{[\s\S]*?spFoldersSyncRefresh/.test(html)
      && /folders: \(\) => r\.spFoldersSyncRefresh\(\)/.test(shellSrc),
      'SyncWiring folders 经工厂调用统一出口 spFoldersSyncRefresh');
    ok(/function spFoldersSyncRefresh\(/.test(html) && /function spFoldersPendingConsume\(/.test(html)
      && /function spBrowseVisibleAncestor\(/.test(html),
      '目录层三个 helper 齐备 (refresh / pending / ancestor)');
    const runBlock2 = (html.match(/function spSyncRun\(spec, opt\) \{[\s\S]*?\n  return task;\n\}/) || [''])[0];
    ok(!/spFoldersSyncRefresh|spFoldersPendingConsume|rootInvalidPending/.test(runBlock2),
      'spSyncRun 五段契约未插入目录层失效钩子');
    const idxDlg = html.indexOf('if (st && st.spdlg)');
    const idxPend = html.indexOf('if (SP.browse && SP.browse.rootInvalidPending && st && st.spWho ===');
    const idxMulti = html.indexOf('if (SP.multi && !_fwdArrival');
    ok(idxDlg > 0 && idxPend > idxDlg && idxMulti > idxPend,
      'pending 消费点在弹窗之后 / 多选分支之前');
    const addCloseBlock = (html.match(/function spAddClose\(fromPop\) \{[\s\S]*?\n\}/) || [''])[0];
    const dirCloseBlock = (html.match(/function spDirClose\(val, fromPop\) \{[\s\S]*?\n\}/) || [''])[0];
    ok(addCloseBlock.includes('spFoldersPendingConsume()'), 'spAddClose 有 pending 兜底');
    ok(dirCloseBlock.includes('spFoldersPendingConsume()'), 'spDirClose 有 pending 兜底');
    ok(/if \(!b \|\| !b\.rootInvalidPending\) return false;/.test(html)
      && /spClosing \|\| spExitOn \|\| spTrailing \|\| SP\.dlg\.resolve \|\| SP\.add \|\| SP\.dir/.test(html),
      'pending 消费有三道门 (标记 / 收栈浮层 / top)');
  }

  console.log('\n== 0. 环境准备 ==');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { up = (await fetch(LOCAL_BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { /* not ready */ }
  }
  if (!up) throw new Error('测试服务没起来');
  ok(true, '隔离服务在线: ' + LOCAL_BASE + ' / LAN ' + LAN_BASE);

  let r = await localReq('api/users', { name: userA, password: passA });
  ok(r.status === 200, '建 A 管理员账号', r.status);
  r = await localReq('api/users', { name: userB, password: passB });
  ok(r.status === 200, '建 B 管理员账号', r.status);
  await localReq('api/users', { action: 'role', name: userA, role: 'admin' });
  await localReq('api/users', { action: 'role', name: userB, role: 'admin' });
  r = await localReq('api/admin/config', {
    remoteEnabled: true, idleMinutes: 30, maxMinutes: 120,
    perms: {
      log: true, logRaw: true, audit: true, sessionsView: false, look: true,
      cache: true, search: true, roots: true, browse: true, browseopts: true,
      play: true, grantRole: true, adminAcct: true, chanCtl: true,
      auditDel: true, kickOthers: true, sessTtlCtl: true, kickBatch: true, perms: true,
    },
  });
  ok(r.status === 200 && r.json.remoteEnabled === true, '本机打开远程管理, 全局会话总览留关', r.status);
  r = await localReq('api/admin/config', {
    permTarget: userB,
    perms: {
      cache: false, log: false, logRaw: false, audit: false, sessionsView: false,
      look: false, search: false, roots: false, browse: false, browseopts: false,
      play: false, grantRole: false, adminAcct: false, chanCtl: false,
      auditDel: false, kickOthers: false, sessTtlCtl: false, kickBatch: false, perms: false,
    },
  });
  ok(r.status === 200, '给 B 单独配一套只读权限清单', r.status);

  console.log('\n== 1. SSE 原始 payload 只含 keys ==');
  {
    const ctrl = new AbortController();
    const res = await fetch(LOCAL_BASE + 'api/sync/events', {
      headers: { Referer: LOCAL_BASE, 'Sec-Fetch-Site': 'same-origin' }, signal: ctrl.signal,
    });
    ok(res.status === 200 && String(res.headers.get('content-type') || '').includes('text/event-stream'),
      'SSE 建连 200 且 Content-Type 正确', res.status);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const events = [];
    let buf = '';
    const pump = (async () => {
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          buf += dec.decode(part.value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const line = raw.split(/\r?\n/).find((s) => s.indexOf('data:') === 0);
            if (!line) continue;
            try { events.push(JSON.parse(line.slice(5).trim())); } catch (_) { /* ignore */ }
          }
        }
      } catch (_) { /* abort */ }
    })();
    await sleep(350);
    await localReq('api/thumbcache', { action: 'auto', auto: false });
    await sleep(600);
    ctrl.abort();
    await pump;
    const dataEvents = events.filter((e) => Array.isArray(e.keys));
    ok(dataEvents.length >= 1, '收到至少一条 data 事件', dataEvents.length);
    /* 允许的域 key. 2026-12-13 补 log / audit:
       方案 D(e81a1b4) 把运行日志与审计改成 SSE 推送, 广播里开始出现这两个域,
       而这份白名单自 3a7b781 之后没跟上 -> 这条断言一直红着没人知道
       (它只在 synclive 里, 而 synclive 不在任何分组里, 只有跑全量才会碰到).
       两个域都是"内容变了, 前端该重拉"的语义, 与 thumb / playcfg 同类,
       不是配置值泄漏 -- 真正的泄漏判据在下面那条正则(keepUnit / password 等). */
    const allowed = new Set(['cleancfg', 'thumb', 'searchcfg', 'sridx', 'everything', 'adm', 'sess', 'roots', 'playcfg', 'users', 'log', 'audit']);
    ok(dataEvents.every((e) => Object.keys(e).length === 1 && Array.isArray(e.keys)),
      'payload 只有 keys 一个字段', JSON.stringify(dataEvents));
    ok(dataEvents.every((e) => e.keys.every((k) => allowed.has(k))),
      'payload 只放域 key, 不放配置值', JSON.stringify(dataEvents));
    const txt = JSON.stringify(events);
    ok(!/keepUnit|keepValue|lastCleanRemoved|remoteEnabled|password|filePath/.test(txt),
      'payload 不含任何配置字段或数据内容', txt.slice(0, 200));
  }

  console.log('\n== 2. 两个远程管理员页 ==');
  chromeA = launchChrome(CDP_A, path.join(tmpRoot, 'chromeA'));
  chromeB = launchChrome(CDP_B, path.join(tmpRoot, 'chromeB'));
  pageA = await connectCDP(CDP_A);
  pageB = await connectCDP(CDP_B);
  await openAdminPage(pageA, basic(userA, passA), 'cache');
  await openAdminPage(pageB, basic(userB, passB), 'cache');
  await loginAdmin(pageA, userA, passA, 'cache');
  await loginAdmin(pageB, userB, passB, 'cache');
  /* 初始态用 waitFor: 首帧 render 现在走 50ms 分区合并窗, 登录返回后可能尚未落画.
     判据用定稿文案全串 (Q3 2026-12-14). 不要退回 /关闭中/ 这类半句:
     改文案时半句会静默通过, 这条断言就不再守"关闭态写什么"了. */
  const OFF_TXT = '四类全部关闭, 未执行自动清理';
  const initMs = await waitFor(async () => (await textOf(pageB, '#spCacheAutoOut')).includes(OFF_TXT),
    'B 初始看到自动清理关闭', 2500);
  ok(initMs >= 0, 'B 初始看到自动清理关闭', initMs);

  console.log('\n== 3. A 改自动清理, B 即时重画 ==');
  let t0 = Date.now();
  /* Q3 四细分之后请求形状变了: 开关 / 单位 / 数值挂在某一类下面.
     clickA 直接调 spFetch, 绕过 spAutoFlush 的旧形状转换层, 所以这里必须写新形状.
     四类全开 + 天档, 与旧用例的语义等价(旧: 总开关开 + 一套保留期铺四类). */
  const ALL_ON_DAY = (v) => ({
    action: 'auto',
    auto: {
      thumb: { on: true, unit: 'day', value: v }, cover: { on: true, unit: 'day', value: v },
      sub: { on: true, unit: 'day', value: v }, play: { on: true, unit: 'day', value: v },
    },
  });
  await clickA(pageA, ALL_ON_DAY(3650));
  let ms = await waitFor(async () => {
    const t = await textOf(pageB, '#spCacheAutoOut');
    return t.includes('下次检查') && !t.includes(OFF_TXT);
  }, 'B 看到自动清理开启', 2500);
  ok(ms >= 0, 'A 开启后 B 在 2.5s 内看到开启态', ms);
  /* 数据新鲜 (审查第 10/13 轮): B 的状态槽必须已是新值, 不是"信号到了数据还是旧的".
     setter 清戳 + GET 走磁盘重读 + 50ms 合并延迟共同保证.
     ⚠ auto 现在是对象, `!!SP.thumb.auto` 恒为真, 判据换成"四类里有开着的". */
  const bFresh = await pageB.EV(`JSON.stringify({auto:['thumb','cover','sub','play']
    .some(function(k){return SP.thumb&&SP.thumb.auto&&SP.thumb.auto[k]&&SP.thumb.auto[k].on===true;})})`);
  ok(JSON.parse(bFresh || '{}').auto === true, 'A 写返回后 B 的 GET 拿到新值 (数据新鲜)', bFresh);

  t0 = Date.now();
  await clickA(pageA, {
    action: 'auto',
    auto: {
      thumb: { on: false }, cover: { on: false }, sub: { on: false }, play: { on: false },
    },
  });
  ms = await waitFor(async () => (await textOf(pageB, '#spCacheAutoOut')).includes(OFF_TXT),
    'B 看到自动清理关闭', 2500);
  ok(ms >= 0, 'A 关闭后 B 在 2.5s 内看到关闭态', ms);
  /* 缺口 1 (2026-11-19 实测 BUG): 说明行会更新, 但控件的状态曾停在旧档.
     整块 render 收口后控件必须跟到新值, 不靠浏览器刷新.
     Q3 四细分 (2026-12-14): [关|开] 分段换成四张卡里的拨杆,
     断的是"四颗拨杆的 aria-checked 全是 false". */
  ms = await waitFor(async () => pageB.EV(`(function(){
    var sws=[].slice.call(document.querySelectorAll('#spCacheBody [data-a="auto-on"]'));
    return sws.length===4 && sws.every(function(b){
      return b.getAttribute('aria-checked')==='false'; });
  })()`), 'B 四颗拨杆都翻到关', 2500);
  ok(ms >= 0, 'A 关闭后 B 的四颗拨杆同步翻到关 (无需刷新)', ms);

  console.log('\n== 4. A 自动清理, B 统计与占用同时更新 ==');
  await clickA(pageA, ALL_ON_DAY(1));
  ms = await waitFor(async () => (await textOf(pageB, '#spCacheAutoOut')).includes('删 1 个'),
    'B 看到清理统计', 3000);
  ok(ms >= 0, '自动清理后 B 在 3s 内看到"删 1 个"', ms);

  console.log('\n== 5. A 手动清空缓存, B 占用归零 ==');
  const bBefore = await pageB.EV(`(function(){var b=document.getElementById('spCacheBody');return b?b.textContent:'';})()`);
  const beforeHit = String(bBefore).match(/当前占用(\d+(?:\.\d+)?\s+(?:B|KB|MB|GB))\s*·\s*(\d+)\s*个文件/);
  ok(!!beforeHit && Number(beforeHit[2]) > 0,
    'B 清空前看到非零占用', String(bBefore).slice(0, 120));
  t0 = Date.now();
  await clickA(pageA, { action: 'clear', scope: 'image' });
  ms = await waitFor(async () => {
    const t = await pageB.EV(`(function(){var b=document.getElementById('spCacheBody');return b?b.textContent:'';})()`);
    return String(t).includes('0 B · 0 个文件');
  }, 'B 看到占用归零', 3000);
  ok(ms >= 0, 'A 清空后 B 在 3s 内看到占用归零', ms);

  console.log('\n== 5b. A 切图片封面引擎, B 分段按钮同步 (缺口 2) ==');
  /* 缺口 2 (2026-11-19 实测): A 切引擎为"系统自带", B 曾停在"(推荐) 自动", 刷新才变.
     服务端 engine 分支原本不广播, 写盘点收口后随 thumbs.json 写盘广播 thumb/cleancfg/playcfg;
     前端 thumb 域整槽 sig 纳入 imageThumbs, 整块 render 重画引擎按钮. */
  await pageB.EV("spShowSec('thumb')");
  await sleep(600);
  const bEngineInit = await pageB.EV(`(function(){
    var b=document.querySelector('#spThumbBody .sp-seg button[data-v="auto"]');
    return b ? b.getAttribute('aria-pressed') : 'none';
  })()`);
  ok(bEngineInit === 'true', 'B 初始引擎停在 (推荐) 自动', bEngineInit);
  r = await clickA(pageA, { action: 'engine', engine: 'legacy' });
  ok(r && r.ok !== false, 'A 切引擎为系统自带', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var b=document.querySelector('#spThumbBody .sp-seg button[data-v="legacy"]');
    return b && b.getAttribute('aria-pressed')==='true';
  })()`), 'B 引擎按钮翻到系统自带', 3000);
  ok(ms >= 0, 'A 切引擎后 B 在 3s 内同步到 [系统自带] (无需刷新)', ms);
  // 恢复引擎, 避免影响后续分区断言
  await clickA(pageA, { action: 'engine', engine: 'auto' });

  console.log('\n== 5c. 隐藏分区未提交输入保护 (R6 dirty 门) ==');
  await pageB.EV("spShowSec('cache')");
  await sleep(400);
  const dirtySetup = await pageB.EV(`(function(){
    var el=document.getElementById('spKeep-thumb');
    if(!el) return 'no-input';
    el.value='777';
    el.dispatchEvent(new Event('input',{bubbles:true}));
    return el.getAttribute('data-sync-dirty')||'no-dirty';
  })()`);
  ok(dirtySetup === '1', 'B 在 cache 分区输入后打上 dirty 标记', dirtySetup);
  await pageB.EV("spShowSec('search')");
  await sleep(300);
  // A 改配置触发 cache 域广播, 跨分区重画应被 dirty 门挂起, 不重建 spKeep-thumb.
  await clickA(pageA, { action: 'auto', keepValue: 3650 });
  await sleep(1100);
  const dirtyState = await pageB.EV(`(function(){
    var el=document.getElementById('spKeep-thumb');
    return JSON.stringify({val:el?el.value:'gone',dirty:el?el.getAttribute('data-sync-dirty'):''});
  })()`);
  const ds = JSON.parse(dirtyState || '{}');
  ok(ds.val === '777' && ds.dirty === '1',
    '跨分区重画不冲掉未提交输入 (dirty 门生效)', dirtyState);
  // 解除 dirty 后分区恢复重画 (超时兜底路径的可观测等价: 显式清标后补画).
  await pageB.EV(`(function(){var el=document.getElementById('spKeep-thumb');if(el&&window.spSyncClearDirty)spSyncClearDirty(el);return true;})()`);
  await sleep(300);
  const afterClear = await pageB.EV(`(function(){
    var el=document.getElementById('spKeep-thumb');
    return JSON.stringify({dirty:el?el.getAttribute('data-sync-dirty'):'gone'});
  })()`);
  ok(!/\"dirty\":\"1\"/.test(afterClear), 'dirty 解除后节点状态复位', afterClear);
  // 静态确认 30s 超时兜底存在 (不真的等 30s).
  ok(/DIRTY_TIMEOUT_MS\s*=\s*30000/.test(srcHtml), 'dirty 30s 超时兜底存在');

  console.log('\n== 6. 权限边界: 只读 B 收到高权限域信号仍按自己权限取数 ==');
  await pageB.EV("spShowSec('admin')");
  const sessActive = await waitFor(() => pageB.EV("SyncBus.specs.sess.active === true"), 'B sess 域激活', 2500);
  ok(sessActive >= 0, 'B 的管理员页激活 sess 域', sessActive);
  const before = Number(await pageB.EV('SyncBus.specs.sess.lastRun')) || 0;
  await pageA.EV(`(async function(){await spFetch('/api/admin/config',{method:'POST',json:{idleMinutes:31}});return true;})()`);
  const rerun = await waitFor(() => pageB.EV(`SyncBus.specs.sess.lastRun > ${before}`), 'B sess 重新取数', 3000);
  ok(rerun >= 0, 'A 改管理员配置后 B 的 sess 域重新 GET', rerun);
  const bSess = await pageB.EV(`JSON.stringify((SP.sess||[]).map(function(s){return s.user;}))`);
  const names = JSON.parse(bSess || '[]');
  ok(names.length === 1 && names[0] === userB && !names.includes(userA),
    'B 只能看见自己的会话, 看不到 A 的会话', bSess);
  /* 只查会话面板. 权限面板的"最后修改"行会合法显示 A 用户名(permLog.by),
     那一条属于操作记录, 不是会话数据, 不能拿整块 #spAdminBody 做断言. */
  const bSessText = await textOf(pageB, '#spAdminBody [data-acc="sess"]');
  ok(!!bSessText && !bSessText.includes(userA), 'B 的会话面板不出现 A 的会话数据', bSessText.slice(0, 160));

  console.log('\n== 7. 收尾新域跨管理员同步 ==');
  await pageB.EV("spShowSec('thumb')");
  const coverReady = await waitFor(() => pageB.EV("SyncBus.specs.covercfg.active === true"), 'B covercfg 域激活', 2500);
  ok(coverReady >= 0, 'B 的封面页激活 covercfg 域', coverReady);
  r = await postAs(pageA, '/api/covers', { covers: ['1', '02'], auto: true });
  ok(r && r.ok !== false, 'A 改封面名单与自动寻找封面', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var s = SP.cfg || {};
    return s.coverAuto === true && Array.isArray(s.covers) && s.covers.join(',') === '1,02';
  })()`), 'B 收到封面名单与开关', 3000);
  ok(ms >= 0, 'A 改封面后 B 自动同步名单与开关', ms);

  console.log('\n== 8. 播放页转码器与专用签名槽 ==');
  await pageB.EV("spShowSec('play')");
  const playReady = await waitFor(() => pageB.EV("SyncBus.specs.playcfg.active === true"), 'B playcfg 域激活', 2500);
  ok(playReady >= 0, 'B 的播放页激活 playcfg 域', playReady);
  const playKeys = String(await pageB.EV("JSON.stringify(Object.keys(SP.playcfg||{}).sort())") || '[]');
  ok(playKeys.includes('ffmpeg') && playKeys.includes('transcoder') && playKeys.includes('lastTranscode'),
    'playcfg 签名槽覆盖地址栏, 档位与运行时读数', playKeys);
  r = await postAs(pageA, '/api/playcfg', { action: 'transcoder', transcoder: 'software' });
  ok(r && r.ok !== false, 'A 切转码器为软件档', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var b = document.querySelector('#spPlayBody .sp-seg button[data-v="software"]');
    return !!(SP.thumb && SP.thumb.transcoder === 'software' && b && b.getAttribute('aria-pressed') === 'true');
  })()`), 'B 播放页档位翻到软件档', 3000);
  ok(ms >= 0, 'A 切档后 B 播放页自动同步', ms);
  await postAs(pageA, '/api/playcfg', { action: 'transcoder', transcoder: 'auto' });

  console.log('\n== 9. 搜索六项数值框 ==');
  await pageB.EV("spShowSec('search')");
  r = await postAs(pageA, '/api/searchcfg', { action: 'set', cfg: { resultMax: 777 } });
  ok(r && r.ok !== false, 'A 改结果条数为 777', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var el = document.querySelector('#spSearchBody input[data-sk="resultMax"]');
    return !!(SP.search && SP.search.cfg && SP.search.cfg.resultMax === 777 && el && el.value === '777');
  })()`), 'B 搜索数值框跟上 777', 3000);
  ok(ms >= 0, 'A 改搜索六项后 B 自动同步', ms);
  await postAs(pageA, '/api/searchcfg', { action: 'set', cfg: { resultMax: 500 } });

  console.log('\n== 10. 管理员单位持久化 ==');
  await pageB.EV("spShowSec('admin')");
  r = await postAs(pageA, '/api/admin/config', { uiUnits: { max: 'hour' } });
  ok(r && r.ok !== false, 'A 把最长登录单位切到小时', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var u = SP.adm && SP.adm.uiUnits;
    var b = document.querySelector('#spAdminBody [data-a="max-unit"][data-v="hour"]');
    return !!(u && u.max === 'hour' && b && b.getAttribute('aria-pressed') === 'true');
  })()`), 'B 单位分段翻到小时', 3000);
  ok(ms >= 0, 'A 切单位后 B 自动同步', ms);
  await postAs(pageA, '/api/admin/config', { uiUnits: { max: 'minute' } });

  console.log('\n== 11. 共享文件夹与隐藏系统文件夹 ==');
  await pageB.EV("spShowSec('folders')");
  r = await postAs(pageA, '/api/browseopts', { hideSystem: false });
  ok(r && r.ok !== false, 'A 关闭隐藏系统文件夹', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(() => pageB.EV('SP.hideSystem === false'), 'B 收到隐藏开关关闭', 3000);
  ok(ms >= 0, 'A 改隐藏系统文件夹后 B 自动同步', ms);
  await postAs(pageA, '/api/browseopts', { hideSystem: true });

  const roots0 = JSON.parse(await pageA.EV("JSON.stringify((SP.cfg&&SP.cfg.folders)||[])") || '[]');
  if (roots0.length) {
    const renamed = roots0.map((x) => Object.assign({}, x, { name: String(x.name || '') + '-SYNC' }));
    r = await postAs(pageA, '/api/roots', { folders: renamed });
    ok(r && r.ok !== false, 'A 重命名共享文件夹', JSON.stringify(r).slice(0, 120));
    ms = await waitFor(async () => pageB.EV(`(function(){
      var f = (SP.cfg && SP.cfg.folders) || [];
      return f.length > 0 && String(f[0].name || '').indexOf('-SYNC') > 0;
    })()`), 'B 收到文件夹改名', 3000);
    ok(ms >= 0, 'A 改共享文件夹后 B 自动同步', ms);
    await postAs(pageA, '/api/roots', { folders: roots0 });
  } else ok(true, '起始共享文件夹为空, 改名断言跳过');

  console.log('\n== 12. 用户列表同步 ==');
  const userC = 'syncC' + crypto.randomBytes(4).toString('hex');
  const passC = crypto.randomBytes(9).toString('base64url');
  r = await postAs(pageA, '/api/users', { name: userC, password: passC });
  ok(r && r.ok !== false, 'A 添加临时用户', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    var us = (SP.cfg && SP.cfg.users) || [];
    return us.some(function(u){ return u && u.name === ${JSON.stringify(userC)}; });
  })()`), 'B 用户列表出现临时用户', 3000);
  ok(ms >= 0, 'A 改账号后 B 自动同步', ms);
  await postAs(pageA, '/api/users', { action: 'delete', name: userC });

  console.log('\n== 13. Everything gate 真值表 ==');
  /* 测试服务用 SEARCH_ENGINE=index 固定 authority, 所以 wanted 常量保持 false.
     这里只验自锁点: 本地 everything 状态为 wanted=false 时, 失效信号仍能让域重新 GET. */
  await pageB.EV("spShowSec('search')");
  r = await postAs(pageA, '/api/searchcfg', { action: 'set', cfg: { engine: 'index' } });
  ok(r && r.ok !== false, 'A 写内置索引配置', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(() => pageB.EV('!!(SP.search && SP.search.status && SP.search.status.everything && SP.search.status.everything.wanted === false)'),
    'B 处于 wanted=false', 3000);
  ok(ms >= 0, 'B 本地 everything 状态为 wanted=false', ms);
  await pageB.EV("(function(){var s=spSearchSlot();s.status=s.status||{};s.status.everything=s.status.everything||{};s.status.everything.wanted=false;return true;})()");
  const evBefore = Number(await pageB.EV('SyncBus.specs.everything.lastRun')) || 0;
  r = await postAs(pageA, '/api/searchcfg', { action: 'set', cfg: { engine: 'auto' } });
  ok(r && r.ok !== false, 'A 写组合索引配置', JSON.stringify(r).slice(0, 120));
  ms = await waitFor(async () => pageB.EV(`(function(){
    return Number(SyncBus.specs.everything.lastRun) > ${evBefore}
      && !!(SP.searchCfgSig && SP.searchCfgSig.cfg && SP.searchCfgSig.cfg.engine === 'auto');
  })()`), 'B 的 everything 域绕过软闸复活', 3000);
  const evAfter = await pageB.EV(`(function(){
    var ev = (SP.search && SP.search.status && SP.search.status.everything) || {};
    return JSON.stringify({wanted:ev.wanted,lastRun:SyncBus.specs.everything.lastRun,
      active:SyncBus.specs.everything.active,gate:SyncBus.specs.everything.gate&&SyncBus.specs.everything.gate(),
      cfgEngine:(SP.search&&SP.search.cfg&&SP.search.cfg.engine)||''});
  })()`);
  ok(ms >= 0, 'wanted=false 时 B 的 gate 不再自锁', ms + ' ' + evAfter);

  console.log('\n== 14. focus-only 焦点门释放 ==');
  await pageB.EV("spShowSec('cache')");
  const focusValue = await pageB.EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    if (!el) return 'no-input';
    el.focus();
    return String(el.value);
  })()`);
  ok(focusValue !== 'no-input', 'B 聚焦保存周期输入框', focusValue);
  r = await postAs(pageA, '/api/thumbcache', {
    action: 'auto',
    auto: {
      thumb: { on: true, unit: 'month', value: 99 }, cover: { on: true, unit: 'month', value: 99 },
      sub: { on: true, unit: 'month', value: 99 }, play: { on: true, unit: 'month', value: 99 },
    },
  });
  /* Q3 四细分之后返回值里没有顶层 keepValue 了, 读数在 auto.<类>.value.
     ⚠ 原来写 1234, 超过 KEEP_MONTH_MAX(120) 会被夹到 120 -- 而这条用例只想造一个
       "值变了"的信号, 夹取会让信号消失(值没变). 改用 99, 合法且与初始值不同. */
  const keepBack = r && r.auto && r.auto.thumb && r.auto.thumb.value;
  ok(keepBack === 99, 'A 写保存周期为 99', JSON.stringify(r).slice(0, 160));
  await sleep(200);
  await pageB.EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    if (document.activeElement === el) el.blur();
    if (window.spSyncRenderRelease) spSyncRenderRelease();
    return true;
  })()`);
  ms = await waitFor(async () => pageB.EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    return !!el && el.value === '99';
  })()`), 'B 焦点离开后补画保存周期', 3000);
  const focusAfter = await pageB.EV(`(function(){
    var el = document.getElementById('spKeep-thumb');
    var q = SyncBus.renderQ.cache || {};
    return JSON.stringify({val:el?el.value:'gone',dirty:el?el.getAttribute('data-sync-dirty'):'gone',
      activeTag:document.activeElement?document.activeElement.tagName:'',
      activeId:document.activeElement?document.activeElement.id:'',
      held:q.held,heldAt:q.heldAt,keepValue:(SP.thumb||{}).keepValue});
  })()`);
  ok(ms >= 0, 'focus-only 挂起在 blur 后补画', ms + ' ' + focusAfter);

  console.log('\n== 15. 目录层失效统一出口 (分支逻辑, mock 副作用) ==');
  /* 真浏览器里直接调统一出口验证分派逻辑: mock 掉四个副作用函数, 用构造的 SP.browse
     状态覆盖每个分支, 记录调用了谁. 不依赖真实目录, 也不伪装成静态断言. 每例后恢复现场. */
  const dirCases = await pageB.EV(`(function(){
    var save = {
      browse: SP.browse, cfg: SP.cfg, add: SP.add, dir: SP.dir, multi: SP.multi,
      showHidden: SP.showHidden, closeTo: spCloseTo, browseExit: spBrowseExit,
      spLpExit: spLpExit, browseLoad: spBrowseLoad, top: spCurrentTop,
      renderFolders: spRenderFolders
    };
    var log = [];
    spBrowseLoad = function(p){ log.push('load:' + p); return Promise.resolve(); };
    spBrowseExit = function(){ log.push('exit'); };
    spCloseTo = function(k){ log.push('close:' + k); };
    spLpExit = function(){ log.push('lpexit'); SP.multi = false; };
    spRenderFolders = function(){ log.push('render'); };
    function reset(){
      log = [];
      SP.add = null; SP.dir = null; SP.multi = false; SP.showHidden = false;
      SP.cfg = { folders: [{ name:'G', path:'G:\\\\', hidden: [] }], overrides: {} };
      SP.browse = { rootIdx:0, rootName:'G', rootPath:'G:\\\\', path:'G:\\\\a', last:null, limit:0 };
    }
    var out = {};

    // 清单层: SP.browse 为空 -> 只重画, 不发 load.
    reset(); SP.browse = null;
    spFoldersSyncRefresh();
    out.listOnly = log.join('|');

    // 根仍在, 路径干净 -> 重拉当前路径.
    reset();
    spFoldersSyncRefresh();
    out.clean = log.join('|');

    // 根改名/排序: 同路径不同索引 -> rootIdx/rootName 刷新, 仍重拉.
    reset();
    SP.browse.rootName = 'OLD';
    SP.cfg.folders = [{ name:'NEW', path:'G:\\\\', hidden: [] }];
    spFoldersSyncRefresh();
    out.rootMeta = SP.browse.rootName + '/' + SP.browse.rootIdx + '|' + log.join('|');

    // 当前路径越界 -> 回到 rootPath.
    reset();
    SP.browse.path = 'H:\\\\other';
    spFoldersSyncRefresh();
    out.outOfRoot = log.join('|');

    // 当前路径命中 hidden, showHidden 关 -> 退到根(最近可见祖先).
    reset();
    SP.cfg.folders[0].hidden = ['a'];
    spFoldersSyncRefresh();
    out.hiddenAncestor = log.join('|');

    // 当前路径命中 hidden, showHidden 开 -> 保留当前层(纯函数不介入).
    reset();
    SP.cfg.folders[0].hidden = ['a']; SP.showHidden = true;
    spFoldersSyncRefresh();
    out.showHiddenKeeps = log.join('|');

    // 根移除, top===browse 且非多选 -> exit + close:set, 清 pending.
    reset();
    SP.cfg.folders = [];
    spFoldersSyncRefresh();
    out.removedAtBrowse = log.join('|') + '|pending=' + !!SP.browse.rootInvalidPending;

    // 根移除, top!==browse (add 浮层) -> 只置 pending, 不 exit / close.
    reset();
    SP.cfg.folders = []; SP.add = { open:true };
    spFoldersSyncRefresh();
    out.removedInOverlay = log.join('|') + '|pending=' + !!SP.browse.rootInvalidPending;

    // 根移除, 多选态 -> 只置 pending.
    reset();
    SP.cfg.folders = []; SP.multi = true;
    spFoldersSyncRefresh();
    out.removedInMulti = log.join('|') + '|pending=' + !!SP.browse.rootInvalidPending;

    // pending 消费: 根已恢复 -> 清 pending, 不 exit.
    reset();
    SP.browse.rootInvalidPending = true;
    spFoldersPendingConsume();
    out.pendingRestored = log.join('|') + '|pending=' + !!SP.browse.rootInvalidPending;

    // pending 消费: 根仍不在, top===browse -> lpexit + exit + close:set.
    reset();
    SP.browse.rootInvalidPending = true; SP.cfg.folders = []; SP.multi = true;
    spFoldersPendingConsume();
    out.pendingConsumed = log.join('|') + '|pending=' + !!SP.browse.rootInvalidPending;

    SP.browse = save.browse; SP.cfg = save.cfg; SP.add = save.add; SP.dir = save.dir;
    SP.multi = save.multi; SP.showHidden = save.showHidden;
    spCloseTo = save.closeTo; spBrowseExit = save.browseExit; spLpExit = save.spLpExit;
    spBrowseLoad = save.browseLoad; spCurrentTop = save.top; spRenderFolders = save.renderFolders;
    return JSON.stringify(out);
  })()`);
  const dc = JSON.parse(dirCases || '{}');
  ok(dc.listOnly === 'render', '清单层只重画不发 load', dc.listOnly);
  ok(dc.clean === 'load:G:\\a', '根仍在重拉当前路径', dc.clean);
  ok(dc.rootMeta === 'NEW/0|load:G:\\a', '根改名刷新 rootName 并重拉', dc.rootMeta);
  ok(dc.outOfRoot === 'load:G:\\', '越界路径回到 rootPath', dc.outOfRoot);
  ok(dc.hiddenAncestor === 'load:G:\\', '当前路径被隐藏退到最近可见祖先', dc.hiddenAncestor);
  ok(dc.showHiddenKeeps === 'load:G:\\a', 'showHidden 开保留当前层', dc.showHiddenKeeps);
  ok(dc.removedAtBrowse === 'exit|close:set|pending=false', '根移除 browse 态退出并清 pending', dc.removedAtBrowse);
  ok(dc.removedInOverlay === '|pending=true', '根移除浮层态只置 pending', dc.removedInOverlay);
  ok(dc.removedInMulti === '|pending=true', '根移除多选态只置 pending', dc.removedInMulti);
  ok(dc.pendingRestored === '|pending=false', 'pending 根已恢复只清标记不退出', dc.pendingRestored);
  ok(dc.pendingConsumed === 'lpexit|exit|close:set|pending=false', 'pending 根仍不在完成退出', dc.pendingConsumed);

  // 纯函数多层级联上退: A/B/C 都隐藏时退到根.
  const ancDeep = await pageB.EV(`(function(){
    var root = { path:'G:\\\\', hidden:['a','a/b','a/b/c'] };
    var p = spBrowseVisibleAncestor('G:\\\\a\\\\b\\\\c\\\\d', root);
    return p;
  })()`);
  ok(ancDeep === 'G:\\', '多级隐藏级联上退到根', ancDeep);

  console.log('\n== 结果 ==');
  console.log(`通过 ${pass} / 失败 ${fail}`);
  process.exitCode = fail ? 1 : 0;
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + (e && e.stack || e));
  console.log(`\n通过 ${pass} / 失败 ${fail}`);
  process.exitCode = 1;
} finally {
  for (const p of [pageA, pageB]) { if (p) p.close(); }
  for (const c of [chromeB, chromeA]) { if (c) { try { c.kill(); } catch (_) {} } }
  if (server) { try { server.kill(); } catch (_) {} }
}
