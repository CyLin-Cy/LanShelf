/* P1 专项: 设备 Chrome 完整登录链路 + 运行日志轮询 + 站点账号退出 (2026-11-12 建).
   之前几轮只在设备 Chrome 上做过"落地对照"(确认它落到的也是登录页), 没有走完
   站点登录 -> 主应用 -> 管理员 SCRAM -> 日志轮询 -> 站点退出 这条完整链路.

   两层认证先分清, 否则会把登录页当成产品故障:
     1) 站点账号层: 远程 host 先落到服务端独立登录页, POST /api/login 拿 cookie.
     2) 管理员层: 进主应用后 spLogin() 走 SCRAM, 拿 sid, SP.admin 才为 true.
   桌面 127.0.0.1 本机免密, 没有第 1 层. 所以本脚本只驱动设备 Chrome.

  1. 限流陷阱(2026-11-12 实测 + 同日整改): server.js checkAuth 原来对"没有 Basic 头的请求"
   也记一次失败(noteAuthFail), 所以未登录时加载几个页面就会吃掉 AUTH_FAIL_FREE=5 的免费额度,
   第 6 次起按 500ms 指数退避(上限 30s), 此时连正确密码也返回 429.
   整改后无凭据请求不再计数, 只认"带了 Basic 但不对"和 /api/login 密码错.
   本脚本两侧都钉: 未登录浏览 8 次仍能直接登录(不累计) + 连续错误密码仍会 429(防护还在).
   错误密码的 A/B 仍放在**最后**做, 免得多跑一轮把后面步骤顶进退避.

   用法: LS_USER=<账号> LS_PASS=<密码> node test/p1check.mjs
   可选: P1_CDP (默认 9223) / P1_BASE (默认 http://192.168.0.150:8787/)
         P1_LOG_DIR (默认 E:/LanShelf/logs; 针对隔离实例跑时指向该实例的日志目录)
   凭据只从环境变量读, 不写死: 缺 LS_USER 或 LS_PASS 时跳过 (exit 0), 不去猜默认账号.
   无密码或 CDP 不通时**跳过**并 exit 0 (runall 里不会红), 真跑才断言.
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'p1check.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CDP_PORT = Number(process.env.P1_CDP || 9223);
const BASE = process.env.P1_BASE || 'http://192.168.0.150:8787/';
const USER = process.env.LS_USER || '';
const PASS = process.env.LS_PASS || '';
/* 凭据只从环境变量来, 不给默认账号: 写死一个账号名会让缺变量时静默用错身份,
   而错身份跑出来的登录/权限结论比跑不起来更坏. */
if (PASS && !USER) {
  console.error('缺 LS_USER: 给了 LS_PASS 就必须同时给账号');
  process.exit(2);
}
/* 2026-12-17 (B-4): 日志目录可由 P1_LOG_DIR 覆盖, 默认仍是本机仓库 logs/.
   针对隔离实例 (--iso 或手工起的临时 server.js) 跑时, 传该实例的 LANSHELF_LOG_DIR,
   否则读的是真实服务日志, 断言结论无效. */
const LOG_DIR = process.env.P1_LOG_DIR || 'E:/LanShelf/logs';
const LOG = path.join(LOG_DIR, 'server.out.log');
/* 2026-12-14 分通道: 成功读 /api/log 的请求行改落 server.diag.log (见
   test/定案-日志通道分文件-2026-12-14.md). 所以"服务端自引用 = 0"要成对验:
   out 里 0 行 + diag 里 >= 1 行. 只验前者等于把"整行删掉"也判成通过. */
const DIAG = path.join(LOG_DIR, 'server.diag.log');
const OUT = path.join(os.tmpdir(), 'lanshelf-check',
  `p1check-output-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });   // os.tmpdir()/lanshelf-check 可能不存在
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const fails = [];
const ok = (cond, name, got) => {
  if (cond) { pass++; console.log('  PASS ' + name + (got === undefined ? '' : '  [' + got + ']')); }
  else { fails.push(name + ' | got=' + JSON.stringify(got)); console.log('  FAIL ' + name + '  got=' + JSON.stringify(got)); }
};

class CDP {
  constructor(port, label) { this.port = port; this.label = label; this.net = []; this.bad = []; this.errors = []; }
  async connect() {
    const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
    const pages = list.filter((t) => t.type === 'page');
    const p = pages.find((t) => t.url.startsWith(BASE)) || pages[0];
    if (!p) throw new Error(this.label + ': 没有 page target');
    this.url = p.url;
    this.ws = new WebSocket(p.webSocketDebuggerUrl, { maxPayload: 16 * 1024 * 1024 });
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.id = 0; this.pend = new Map();
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
      if (m.id && this.pend.has(m.id)) { const f = this.pend.get(m.id); this.pend.delete(m.id); f(m.result || {}); return; }
      if (m.method === 'Network.responseReceived') {
        const r = m.params && m.params.response;
        if (!r) return;
        if (/\/api\/log/.test(r.url || '')) this.net.push({ t: Date.now(), status: r.status, url: r.url });
        if (r.status >= 400) this.bad.push({ t: Date.now(), status: r.status, url: r.url });
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception').slice(0, 200));
      } else if (m.method === 'Log.entryAdded') {
        const e = m.params && m.params.entry;
        if (e && e.level === 'error') this.errors.push(String(e.text).slice(0, 200));
      }
    });
    await this.cmd('Page.enable');
    await this.cmd('Runtime.enable');
    await this.cmd('Network.enable');
    await this.cmd('Log.enable');
    return this.url;
  }
  cmd(method, params) {
    return new Promise((res, rej) => {
      if (!this.ws || this.ws.readyState !== 1) { rej(new Error(this.label + ': CDP 未连接')); return; }
      const id = ++this.id;
      const timer = setTimeout(() => { this.pend.delete(id); rej(new Error(this.label + ': 超时 ' + method)); }, 20000);
      this.pend.set(id, (r) => { clearTimeout(timer); res(r); });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async ev(expr) {
    const r = await this.cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error(this.label + ' 页面异常: ' + String((d.exception && d.exception.description) || d.text).slice(0, 250));
    }
    return r.result ? r.result.value : undefined;
  }
  async nav(url, wait = 2800) { await this.cmd('Page.navigate', { url }); await sleep(wait); }
  alive() { return this.ws && this.ws.readyState === 1; }
}

const tailFrom = (off) => {
  const size = fs.statSync(LOG).size;
  if (size <= off) return [];
  const fd = fs.openSync(LOG, 'r');
  const buf = Buffer.alloc(size - off);
  fs.readSync(fd, buf, 0, buf.length, off);
  fs.closeSync(fd);
  return buf.toString('utf8').split('\n').filter(Boolean);
};
const countSelf = (lines) => lines.filter((l) => /\/api\/log/.test(l)).length;
const countStatus = (lines, code) => lines.filter((l) => new RegExp('\\s' + code + '\\s').test(l)).length;
/* diag 文件的尾巴, 起点固定 0 (排障文件本来就小); 不存在就当空. */
const diagLines = () => {
  try { return fs.readFileSync(DIAG, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; }
};

const STATE = `JSON.stringify((function(){
  var pre=document.getElementById('spLogText');
  return {title:document.title,href:location.href,
    hasSP:(typeof SP==='object'),admin:(typeof SP==='object')?SP.admin:null,
    authUser:(typeof SP==='object'&&SP.auth)?SP.auth.user:null,
    logOff:(typeof SP==='object')?SP.log.off:null,
    logTextLen:(typeof SP==='object')?SP.log.text.length:null,
    logTimer:(typeof SP==='object')?!!SP.log.timer:null,
    preLen:pre?(pre.textContent||'').length:null,
    pwInput:document.querySelectorAll('input[type=password]').length};
})())`;

const report = { startedAt: new Date().toISOString(), env: {}, steps: {}, asserts: { pass: 0, fails: [] } };
let c;

const post = (c2, url, body) => c2.ev(`fetch(${JSON.stringify(url)},{method:'POST',
  ${body ? "headers:{'Content-Type':'application/json'}," : ''}
  ${body ? 'body:JSON.stringify(' + JSON.stringify(body) + ')' : ''}})
  .then(function(r){return r.status}).catch(function(e){return 'ERR'})`);

/* 限流期内登录会回 429: 等到退避结束再试. 返回最终的 HTTP 状态 */
const siteLogin = async (c2, name, password, tries = 8) => {
  const seen = [];
  for (let i = 0; i < tries; i++) {
    const s = await post(c2, '/api/login', { name, password });
    seen.push(s);
    if (s === 200) return { status: 200, seen };
    await sleep(1200);
  }
  return { status: seen[seen.length - 1], seen };
};

/* 429 时页面是"尝试过于频繁", 不是登录页也不是主应用: 等退避结束再导航 */
const navSettled = async (c2, tries = 6) => {
  for (let i = 0; i < tries; i++) {
    await c2.nav(BASE);
    await sleep(1000);
    const s = JSON.parse(await c2.ev(STATE));
    if (!/频繁/.test(s.title)) return s;
    await sleep(1500);
  }
  return JSON.parse(await c2.ev(STATE));
};

try {
  report.env = { BASE, CDP_PORT, user: USER, node: process.version, serviceLog: LOG };
  if (!PASS) {
    console.log('[skip] 没有 LS_PASS: 走完整链路必须用真实账号密码, 跳过 (exit 0)');
    report.skipped = 'no-password';
    process.exit(0);
  }
  const cdpAlive = await (async () => {
    try { return (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).ok; } catch { return false; }
  })();
  if (!cdpAlive) {
    console.log('[skip] CDP 端口 ' + CDP_PORT + ' 不通 (设备没连 / Chrome 没开 / forward 没建), 跳过 (exit 0)');
    report.skipped = 'no-cdp';
    process.exit(0);
  }

  c = new CDP(CDP_PORT, 'device-chrome');
  console.log('[准备] 原页面: ' + await c.connect());

  /* ---------- 1. 站点登录页: 两层认证的第一层 ---------- */
  const gate = await navSettled(c);
  report.steps.gate = gate;
  console.log('[1] 落地: ' + JSON.stringify({ title: gate.title, hasSP: gate.hasSP, pwInput: gate.pwInput }));
  ok(/需要登录/.test(gate.title), '远程 host 先落到站点登录页', gate.title);
  ok(gate.hasSP === false, '登录页没有 SP (与主应用是两层)', gate.hasSP);
  ok(gate.pwInput >= 1, '登录页有密码输入框', gate.pwInput);

  const unauth = await c.ev("fetch('/api/config').then(function(r){return r.status}).catch(function(e){return 'ERR'})");
  report.steps.unauthConfig = unauth;
  ok(unauth === 401 || unauth === 403 || unauth === 429, '未登录时 /api/config 被拒 (401/403/429 都算拒绝)', unauth);

  /* ---------- 2. 未登录浏览不累计失败 + 站点登录 ----------
     这里连打 8 个无凭据请求(浏览器打登录页时就会产生这几种), 然后立刻用正确密码登录.
     整改前的行为: 5 次免费额度用光后进指数退避, 这次登录会拿到 429 (本轮第一次跑就踩了). */
  const browse = [];
  for (let i = 0; i < 8; i++) {
    /* 探针必须是**远程**会真的被拒的接口: 本机 127.0.0.1 免密, /favicon.ico 在本机回 200,
       拿它当探针等于什么都没测. 远程访问 /api/config 一定是 401. */
    browse.push(await c.ev("fetch('/api/config').then(function(r){return r.status}).catch(function(){return 0})"));
  }
  report.steps.unauthBrowse = browse;
  ok(browse.every((s) => s === 401 || s === 403 || s === 429), '这 8 次无凭据请求确实被拒 (探针有效)', JSON.stringify(browse));
  const st = await siteLogin(c, USER, PASS, 4);
  report.steps.siteLogin = st;
  console.log('[2] 未登录浏览 8 次后站点登录: ' + JSON.stringify(st));
  ok(st.status === 200 && !st.seen.includes(429), '未登录浏览 8 次后仍能直接登录 (无凭据请求不累计失败)', JSON.stringify(st.seen));

  const app = await navSettled(c);
  report.steps.app = app;
  console.log('[3] 主应用: ' + JSON.stringify({ title: app.title, hasSP: app.hasSP }));
  ok(app.hasSP === true, '登录后进入主应用 (SP 存在)', app.hasSP);
  ok(/Lan Shelf/.test(app.title) && !/需要登录/.test(app.title), '标题变为主应用', app.title);

  /* ---------- 3. 管理员层: SCRAM ---------- */
  const login = await c.ev(`spLogin(${JSON.stringify(USER)},${JSON.stringify(PASS)})
    .then(function(x){return 'ok:'+x.user}).catch(function(e){return 'ERR:'+e.message})`);
  report.steps.adminLogin = login;
  console.log('[4] 管理员登录: ' + login);
  ok(String(login).startsWith('ok:'), '管理员 SCRAM 登录成功', login);

  await c.ev("openSetPage(document.body); 1");
  await sleep(1100);
  await c.ev("(async function(){await spLoadConfig();spShowSec('log');return 1})()");
  await sleep(1600);
  const ready = JSON.parse(await c.ev(STATE));
  report.steps.ready = ready;
  console.log('[5] 日志分区: ' + JSON.stringify({ admin: ready.admin, preLen: ready.preLen, timer: ready.logTimer }));
  ok(ready.admin === true, '设备 Chrome 上 SP.admin = true', ready.admin);
  ok(ready.preLen !== null && ready.preLen > 0, '日志面板有真实文本 (不是只读提示)', ready.preLen);

  /* ---------- 4. 零注入阶段: 等一个完整兜底周期 (2026-12-17 改) ----------
     原来是只等 8 秒并断言 /api/log >= 3 次: 那是 1.5s 周期轮询时代的形状.
     2026-12-13 方案 D 之后 stream 域改为推送为主, interval 15000 只作断线兜底,
     8 秒内可能一次周期拉取都没有 (实测只剩 1 次, 由推送或首拉触发). 这里把等待
     拉长到 17 秒 (> 15s 兜底周期), 断言放宽为 >= 1: 静默服务端上兜底轮询必然发生,
     有推送时则更早发生, 两种路径都能防"面板假绿". */
  c.net.length = 0; c.bad.length = 0;
  const off0 = fs.statSync(LOG).size;
  const diagAt0 = countSelf(diagLines());
  await sleep(17000);
  const lines = tailFrom(off0);
  const diagSelf = countSelf(diagLines()) - diagAt0;
  const s1 = {
    seconds: 17, polls: c.net.length,
    byStatus: c.net.reduce((a, x) => { a[x.status] = (a[x.status] || 0) + 1; return a; }, {}),
    serviceNew: lines.length, serviceSelf: countSelf(lines), diagSelf,
    badUrls: [...new Set(c.bad.map((x) => x.status + ' ' + x.url))].slice(0, 10),
    state: JSON.parse(await c.ev(STATE)),
  };
  report.steps.stage = s1;
  console.log('[6] 17s 阶段: ' + JSON.stringify({
    polls: s1.polls, byStatus: s1.byStatus, serviceNew: s1.serviceNew,
    serviceSelf: s1.serviceSelf, diagSelf: s1.diagSelf, badUrls: s1.badUrls,
    off: s1.state.logOff, textLen: s1.state.logTextLen, timer: s1.state.logTimer }));
  ok(s1.polls >= 1, '17s 内 /api/log 至少拉取 1 次 (15s 兜底周期必到, 防假绿)', s1.polls);
  ok(Object.keys(s1.byStatus).join(',') === '200', '轮询全 200', JSON.stringify(s1.byStatus));
  ok(s1.serviceSelf === 0, '同期 out.log 新增行里 /api/log 自引用 = 0 (面板不会自激)', s1.serviceSelf);
  /* 成对断言 (2026-12-14 分通道): 上面那条只证明"没写进 out", 单独存在等于
     "把整行删掉"也能通过. 下面这条证明痕迹留在了 diag -- 两条一起才有判别力. */
  ok(s1.diagSelf >= 1, '同期 diag.log 里有 /api/log 请求行 (痕迹没丢)', s1.diagSelf);
  ok(s1.state.logOff > 0, '增量偏移正常推进', s1.state.logOff);
  ok(s1.state.logTextLen > 0, '本地缓冲有内容', s1.state.logTextLen);
  ok(s1.badUrls.length === 0, '稳态零 4xx', JSON.stringify(s1.badUrls));

  /* ---------- 5. 站点账号退出 (与管理员 spLogout 是两层) ---------- */
  const outStatus = await post(c, '/api/logout');
  report.steps.siteLogout = outStatus;
  console.log('[7] 站点退出: HTTP ' + outStatus);
  ok(outStatus === 200, '站点账号退出返回 200', outStatus);

  /* 不带任何凭据的直接请求: 内容会话(cookie)没了, 所以被拒 */
  const afterOut = await c.ev("fetch('/api/log').then(function(r){return r.status}).catch(function(e){return 'ERR'})");
  report.steps.logAfterLogout = afterOut;
  ok(afterOut === 401 || afterOut === 403, '站点退出后不凭据直接访问 /api/log 被拒 (cookie 已失效)', afterOut);

  /* 8. 两层凭据是独立的: 站点 cookie 清掉后, 管理员 sid 还在不在?
     这一条 2026-11-12 实测: 在. 所以页面并不会因为站点退出而失去运行日志 --
     见 9 节, 要制造真实 401 只能让 sid 本身失效. */
  const sidStatus = await c.ev(`fetch('/api/log?src=out&maxKB=8',{headers:{'X-Admin-Sid':SP.auth.sid}})
    .then(function(r){return r.status}).catch(function(){return 'ERR'})`);
  const offBefore = JSON.parse(await c.ev(STATE)).logOff;
  c.net.length = 0; c.bad.length = 0;
  await c.ev("spLogPull(true).then(function(){return 1}).catch(function(){return 0})");
  await sleep(1500);
  const st1 = JSON.parse(await c.ev(STATE));
  report.steps.afterSiteLogout = {
    sidStatus, offBefore, offAfter: st1.logOff, timer: st1.logTimer,
    net: c.net.map((x) => x.status),
  };
  console.log('[8] 站点退出后: sid=' + sidStatus + ' off ' + offBefore + '->' + st1.logOff +
    ' net=' + JSON.stringify(c.net.map((x) => x.status)));
  ok(sidStatus === 200, '站点退出后管理员 sid 仍被服务端认 (两层凭据独立)', sidStatus);
  ok(c.net.length > 0 && c.net.every((x) => x.status === 200), '带 sid 的日志增量请求仍是 200', JSON.stringify(c.net.map((x) => x.status)));
  ok(st1.logOff >= offBefore, 'off 继续前进 (站点退出没打断管理员读日志)', offBefore + ' -> ' + st1.logOff);

  /* 9. 真实 401: 把 sid 换成无效值, 服务端一定会拒.
     这时前端 SP.admin 还是旧的 true, spLoadSec 的守卫救不了场,
     只能靠 spStreamPull 的 onDenied 归零并停表. */
  c.net.length = 0; c.bad.length = 0;
  const l0 = fs.statSync(LOG).size;
  await c.ev("(function(){SP.auth.sid='invalid-sid-for-test';try{sessionStorage.setItem('sp.sid','invalid-sid-for-test')}catch(_){}})(); 1");
  await c.ev("spLogPull(true).then(function(){return 1}).catch(function(){return 0})");
  await sleep(2500);
  const afterLines = tailFrom(l0);
  const s2 = {
    state: JSON.parse(await c.ev(STATE)),
    net401: c.net.filter((x) => x.status === 401 || x.status === 403).length,
    netAll: c.net.map((x) => x.status),
    service401: countStatus(afterLines, 401) + countStatus(afterLines, 403),
    serviceNew: afterLines.length,
  };
  report.steps.afterDenied = s2;
  console.log('[9] 无效 sid 后: ' + JSON.stringify({ timer: s2.state.logTimer, off: s2.state.logOff, net: s2.netAll, service401: s2.service401 }));
  ok(s2.net401 >= 1, '无效 sid 真的拿到 401 (不是靠人造状态)', JSON.stringify(s2.netAll));
  ok(s2.service401 >= 1, '该 401 仍写进服务端日志 (探测可见性保留)', s2.service401);
  ok(s2.state.logOff === 0, '真实 401 后 off 归零 (不再粘滞)', s2.state.logOff);
  ok(s2.state.logTimer === false, '真实 401 后轮询被停掉', s2.state.logTimer);
  ok(s2.net401 <= 3, '2.5s 内没有 401 刷屏 (停表生效)', s2.net401);

  /* 恢复管理员态, 后面还要验重新登录 */
  const relogin1 = await c.ev(`spLogin(${JSON.stringify(USER)},${JSON.stringify(PASS)})
    .then(function(){return spLoadConfig()}).then(function(){return SP.admin}).catch(function(e){return 'ERR:'+e.message})`);
  report.steps.reAdmin = relogin1;
  ok(relogin1 === true, '重新 spLogin 能恢复管理员态 (401 不是死局)', relogin1);

  /* ---------- 6. 退出后页面受保护 + 重新登录可恢复 ---------- */
  const gate2 = await navSettled(c);
  report.steps.gateAfterLogout = gate2;
  console.log('[9] 退出后重进: ' + JSON.stringify({ title: gate2.title, hasSP: gate2.hasSP }));
  ok(gate2.hasSP === false && /需要登录/.test(gate2.title), '站点退出后页面回到登录页', gate2.title);

  const re1 = await siteLogin(c, USER, PASS);
  const app2 = await navSettled(c);
  const admin2 = await c.ev(`spLogin(${JSON.stringify(USER)},${JSON.stringify(PASS)})
    .then(function(){return spLoadConfig()}).then(function(){return SP.admin}).catch(function(e){return 'ERR:'+e.message})`);
  report.steps.relogin = { site: re1.status, seen: re1.seen, hasSP: app2.hasSP, admin: admin2 };
  console.log('[10] 重新登录: 站点 ' + re1.status + ' / admin=' + admin2);
  ok(re1.status === 200 && app2.hasSP === true && admin2 === true, '重新登录后管理员态恢复 (不是一次性卡死)', JSON.stringify(admin2));

  /* ---------- 7. 最后做限流 A/B: 错误密码必须被拒, 且连续失败会进 429 ---------- */
  await post(c, '/api/logout');
  await sleep(600);
  const seq = [];
  for (let i = 0; i < 10; i++) {
    const s = await post(c, '/api/login', { name: USER, password: 'wrong-pw-' + i });
    seq.push(s);
    if (s === 429) break;
    await sleep(120);
  }
  report.steps.limiter = seq;
  console.log('[11] 连续错误密码: ' + JSON.stringify(seq));
  ok(seq[0] === 401, '错误密码被拒 (登录断言有效)', seq[0]);
  ok(seq.includes(429), '连续失败会进 429 退避 (限流生效)', JSON.stringify(seq));

  /* 退避期过后用正确密码恢复, 顺手把 IP 的失败计数清掉, 别把环境留给下一个测试 */
  const recover = await siteLogin(c, USER, PASS, 12);
  report.steps.limiterRecover = recover;
  console.log('[12] 退避后恢复: ' + JSON.stringify(recover.seen));
  ok(recover.status === 200, '退避结束后正确密码能登进来 (不会永久锁死)', JSON.stringify(recover.seen));
  const finalOut = await post(c, '/api/logout');
  report.steps.finalLogout = finalOut;
  ok(finalOut === 200, '收尾退出站点账号, 不把会话留给下一轮', finalOut);

  report.asserts = { pass, fails };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log('\n[结果] ' + pass + ' 通过 / ' + fails.length + ' 失败');
  if (fails.length) { console.log('[红条]'); fails.forEach((f) => console.log('  ' + f)); process.exitCode = 1; }
  console.log('[证据] ' + OUT);
} catch (e) {
  report.error = String(e && e.stack || e);
  report.asserts = { pass, fails };
  try { fs.writeFileSync(OUT, JSON.stringify(report, null, 2)); } catch (_) {}
  console.log('[异常] ' + String(e && e.message || e));
  process.exitCode = 2;
} finally {
  try { if (c && c.alive()) c.ws.close(); } catch (_) {}
}
