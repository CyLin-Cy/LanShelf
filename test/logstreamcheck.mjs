/* 运行日志流式轮询取证 (2026-11-12 建).
   两端同时连一个服务: 桌面 Chrome 真浏览器 (CDP 9451) + 移动端 Via (CDP 9222).
   目标: 抓 分机 / 一齐 / 登出 / 轮转 四种情况下 /api/log 的行为, 尤其是
     a) 面板轮询产生的请求行落在哪个文件里 (2026-12-14 分通道之后在 server.diag.log,
        见 test/定案-日志通道分文件-2026-12-14.md; 本套件建于那之前, 下面各处的
        "自引用" 统计口径按当时那份 server.out.log 写, 不要照搬到新布局)
     b) 远程端 SP.admin=false 时界面显示只读提示, 但轮询仍在跑 (看不见的轮询)
     c) 两端并发时日志行互相串台, 同一账号登出是否影响另一端
     d) off 大于文件大小时 rotated 回退是否造成重复/跳行

   纪律: 阶段的准备动作(启停轮询 / 登出 / 改 off)全在**阶段开始前**做完,
         阶段中间零注入, 只等; 阶段结束后才读 CDP 与服务端日志. 不截图盲猜.
   用法: LS_USER=<账号> LS_PASS=<密码> node test/logstreamcheck.mjs
   可选: DESK_BASE / MOB_BASE / SECS / DESK_CDP / MOB_CDP
   凭据只从环境变量读, 不写死: 缺 LS_USER 或 LS_PASS 时直接报错退出, 不去猜默认账号.
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'logstreamcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DESK_CDP = Number(process.env.DESK_CDP || 9451);
const MOB_CDP = Number(process.env.MOB_CDP || 9222);
const DESK_BASE = process.env.DESK_BASE || 'http://127.0.0.1:8787/';
const MOB_BASE = process.env.MOB_BASE || 'http://192.168.0.150:8787/';
const SECS = Number(process.env.SECS || 12);
const QUICK = process.env.QUICK === '1';   /* 只跑 together, 用来换 host 做 A/B */
const USER = process.env.LS_USER || '';
const PASS = process.env.LS_PASS || '';
/* 凭据只从环境变量来, 不给默认账号: 写死一个"Beta"会让缺变量时静默用错身份,
   而错身份跑出来的日志/权限结论比跑不起来更坏. 没有 PASS 时本套件仍可跑
   (只做轮询观测, 跳过登录相关阶段), 但给了 PASS 就必须同时给 USER. */
if (PASS && !USER) {
  console.error('缺 LS_USER: 给了 LS_PASS 就必须同时给账号');
  process.exit(2);
}
const LOG = 'E:/LanShelf/logs/server.out.log';
const OUT = path.join(os.tmpdir(), 'lanshelf-check',
  `logstreamcheck-output-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });   // os.tmpdir()/lanshelf-check 可能不存在
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(port, label) { this.port = port; this.label = label; this.net = []; this.bad = []; this.errors = []; }
  async connect() {
    const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
    const pages = list.filter((t) => t.type === 'page');
    const p = pages.find((t) => /^http/.test(t.url)) || pages[0];
    if (!p) throw new Error(`${this.label}: 没有 page target`);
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
        /* 401 不一定来自 /api/log: 别只盯日志接口, 否则 console 里的错查不出来源 */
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
      const timer = setTimeout(() => { this.pend.delete(id); rej(new Error(this.label + ': 超时 ' + method)); }, 15000);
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
  async nav(url) { await this.cmd('Page.navigate', { url }); await sleep(2600); }
  alive() { return this.ws && this.ws.readyState === 1; }
}

const tailFrom = (off) => {
  const size = fs.statSync(LOG).size;
  if (size <= off) return { lines: [], end: size };
  const fd = fs.openSync(LOG, 'r');
  const buf = Buffer.alloc(size - off);
  fs.readSync(fd, buf, 0, buf.length, off);
  fs.closeSync(fd);
  return { lines: buf.toString('utf8').split('\n').filter(Boolean), end: size };
};
const countLines = (lines) => ({
  total: lines.length,
  apiLog: lines.filter((l) => /\/api\/log/.test(l)).length,
  forbidden: lines.filter((l) => /\s403\s|\s401\s/.test(l)).length,
  other: lines.filter((l) => !/\/api\/log/.test(l)).length,
  sample: lines.slice(0, 3),
  last: lines.slice(-3),
});

/* 阶段结束后才读: 一次 eval 拿全状态, 不在等待期间插任何注入 */
const STATE = `JSON.stringify((function(){
  var pre=document.getElementById('spLogText');
  var box=document.getElementById('spLogBody');
  var a=(typeof SP!=='undefined'&&SP.auth)?SP.auth.user:null;
  return {title:document.title,href:location.href,
    admin:(typeof SP!=='undefined')?SP.admin:null,authUser:a,
    logOff:(typeof SP!=='undefined')?SP.log.off:null,
    logTextLen:(typeof SP!=='undefined')?SP.log.text.length:null,
    logTimer:(typeof SP!=='undefined')?!!SP.log.timer:null,
    preExists:!!pre,preLen:pre?(pre.textContent||'').length:null,
    boxHead:box?(box.innerText||'').slice(0,90):null,
    textTail:(typeof SP!=='undefined')?SP.log.text.slice(-220):null};
})())`;

const report = { startedAt: new Date().toISOString(), env: {}, prepare: {}, stages: {}, findings: [] };
let desk, mob;

try {
  report.env = { DESK_BASE, MOB_BASE, DESK_CDP, MOB_CDP, SECS, user: USER,
    node: process.version, serviceLog: LOG };

  /* ---------- 0. 准备: 导航 / 登录 / 切到运行日志分区 ---------- */
  desk = new CDP(DESK_CDP, 'desktop');
  mob = new CDP(MOB_CDP, 'mobile');
  console.log('[准备] desktop 原页面: ' + await desk.connect());
  console.log('[准备] mobile  原页面: ' + await mob.connect());
  await desk.nav(DESK_BASE);
  await mob.nav(MOB_BASE);
  await sleep(1200);

  /* 远程端会先落到服务端独立登录页(那页没有 SP / spLogin), 必须先过站点账号登录.
     桌面 127.0.0.1 本机免密, 直接就是主应用. 这是 host 带来的第一处行为差异. */
  const gate = await mob.ev("({title:document.title,hasSP:typeof SP})");
  report.prepare.gate = gate;
  console.log('[准备] mobile 落地: ' + JSON.stringify(gate));
  if (gate.hasSP !== 'object' && PASS) {
    const st = await mob.ev(`(async function(){
      var r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:${JSON.stringify(USER)},password:${JSON.stringify(PASS)}})});
      return r.status;
    })()`);
    report.prepare.siteLogin = st;
    console.log('[准备] mobile 站点登录 HTTP ' + st);
    await mob.nav(MOB_BASE);
    await sleep(1200);
    const g2 = await mob.ev("({title:document.title,hasSP:typeof SP})");
    report.prepare.gateAfter = g2;
    if (g2.hasSP !== 'object') throw new Error('站点登录后仍进不了主应用: ' + JSON.stringify(g2));
  }

  if (PASS) {
    const loginExpr = `spLogin(${JSON.stringify(USER)},${JSON.stringify(PASS)}).then(function(x){return 'ok:'+x.user}).catch(function(e){return 'ERR:'+e.message})`;
    const dLogin = await desk.ev(loginExpr);
    const mLogin = await mob.ev(loginExpr);
    report.prepare.login = { desktop: dLogin, mobile: mLogin };
    console.log('[准备] 登录 desktop=' + dLogin + ' mobile=' + mLogin);
  }

  for (const c of [desk, mob]) {
    await c.ev("openSetPage(document.body); 1");
    await sleep(1100);
    /* 返回 Promise 给 awaitPromise, 别让 spShowSec 落在没等到的 then 里 */
    await c.ev("(async function(){await spLoadConfig();spShowSec('log');return 1})()");
    await sleep(1600);
  }
  report.prepare.state = { desktop: JSON.parse(await desk.ev(STATE)), mobile: JSON.parse(await mob.ev(STATE)) };
  console.log('[准备] desktop 状态: ' + JSON.stringify(report.prepare.state.desktop));
  console.log('[准备] mobile  状态: ' + JSON.stringify(report.prepare.state.mobile));

  /* ---------- 阶段采样器 ---------- */
  const stage = async (name, seconds, setup) => {
    /* setup 在阶段开始前跑完; 之后 seconds 内零注入 */
    if (setup) await setup();
    const off = fs.statSync(LOG).size;
    desk.net.length = 0; mob.net.length = 0;
    desk.bad.length = 0; mob.bad.length = 0;
    await sleep(seconds * 1000);
    const tail = tailFrom(off);
    const lines = countLines(tail.lines);
    const netSum = (c) => {
      const by = {};
      c.net.forEach((x) => { by[x.status] = (by[x.status] || 0) + 1; });
      return { count: c.net.length, byStatus: by, first: c.net[0] && c.net[0].url, last: c.net[c.net.length - 1] && c.net[c.net.length - 1].url };
    };
    const s = {
      seconds, serviceLog: lines,
      desktopNet: netSum(desk), mobileNet: netSum(mob),
      badUrls: {
        desktop: [...new Set(desk.bad.map((x) => x.status + ' ' + x.url))].slice(0, 12),
        mobile: [...new Set(mob.bad.map((x) => x.status + ' ' + x.url))].slice(0, 12),
      },
      desktopState: JSON.parse(await desk.ev(STATE)),
      mobileState: JSON.parse(await mob.ev(STATE)),
      consoleErrors: { desktop: desk.errors.slice(-3), mobile: mob.errors.slice(-3) },
    };
    report.stages[name] = s;
    console.log(`\n[${name}] ${seconds}s  服务端新增 ${lines.total} 行, 其中 /api/log ${lines.apiLog} 行, 403/401 ${lines.forbidden} 行`);
    console.log(`        desktop net=${s.desktopNet.count} ${JSON.stringify(s.desktopNet.byStatus)} | mobile net=${s.mobileNet.count} ${JSON.stringify(s.mobileNet.byStatus)}`);
    console.log(`        badUrls desktop=${JSON.stringify(s.badUrls.desktop)} | mobile=${JSON.stringify(s.badUrls.mobile)}`);
    console.log(`        desktop admin=${s.desktopState.admin} preLen=${s.desktopState.preLen} off=${s.desktopState.logOff} textLen=${s.desktopState.logTextLen} timer=${s.desktopState.logTimer}`);
    console.log(`        mobile  admin=${s.mobileState.admin} preLen=${s.mobileState.preLen} off=${s.mobileState.logOff} textLen=${s.mobileState.logTextLen} timer=${s.mobileState.logTimer}`);
    if (s.mobileState.boxHead) console.log(`        mobile  面板头部: ${JSON.stringify(s.mobileState.boxHead)}`);
    return s;
  };

  const stop = (c) => c.ev('spLogStop(); 1');
  const start = (c) => c.ev('spLogStart(); 1');

  /* ---------- 1. 分机: 桌面单独 ---------- */
  if (!QUICK) await stage('solo-desktop', SECS, async () => { await stop(mob); await start(desk); });

  /* ---------- 2. 分机: 移动端单独 ---------- */
  if (!QUICK) await stage('solo-mobile', SECS, async () => { await stop(desk); await start(mob); });

  /* ---------- 3. 一齐: 两端并发 ---------- */
  const together = await stage('together', QUICK ? 8 : SECS, async () => { await start(desk); await start(mob); });

  if (QUICK) {
    console.log('\n[QUICK] 只跑 together, 登出/轮转/判定略; badUrls 见上');
  } else {
  /* ---------- 4. 一端登出, 另一端继续 ---------- */
  let logoutResult = 'skipped';
  if (PASS) {
    logoutResult = await mob.ev("spLogout().then(function(){return 'ok'}).catch(function(e){return 'ERR:'+e.message})");
  }
  const afterLogout = await stage('after-logout', 8, async () => { await start(desk); await start(mob); });
  afterLogout.logoutResult = logoutResult;

  /* ---------- 5. 轮转: 内存里把 off 顶到文件大小之外 ---------- */
  const rot = await stage('rotated', 5, async () => {
    await desk.ev('SP.log.off = 99999999; 1');
    await mob.ev('SP.log.off = 99999999; 1');
    await start(desk); await start(mob);
  });

  /* ---------- 判定 ---------- */
  const F = [];
  const soloD = report.stages['solo-desktop'], soloM = report.stages['solo-mobile'];
  const ratio = (s) => s.serviceLog.total ? s.serviceLog.apiLog / s.serviceLog.total : 0;
  F.push(['自引用轮询', `solo-desktop ${ratio(soloD).toFixed(2)}, solo-mobile ${ratio(soloM).toFixed(2)}, together ${ratio(together).toFixed(2)} 的日志行是 /api/log 自己`,
    ratio(soloD) > 0.6 || ratio(soloM) > 0.6]);
  F.push(['看不见的轮询', `mobile admin=${soloM.mobileState.admin}, #spLogText ${soloM.mobileState.preExists ? '存在' : '不存在'}, preLen=${soloM.mobileState.preLen}, 但 mobile net=${soloM.mobileNet.count}`,
    !soloM.mobileState.preExists || soloM.mobileState.preLen === 0]);
  F.push(['两端串台', `together 服务端 /api/log ${together.serviceLog.apiLog} 行, 两端 net 合计 ${together.desktopNet.count + together.mobileNet.count}`,
    together.serviceLog.apiLog > 0 && together.desktopNet.count > 0 && together.mobileNet.count > 0]);
  F.push(['登出影响另一端', `logout=${logoutResult}, desktop 状态 ${JSON.stringify(afterLogout.desktopNet.byStatus)}, mobile 状态 ${JSON.stringify(afterLogout.mobileNet.byStatus)}`,
    Object.keys(afterLogout.desktopNet.byStatus).some((k) => Number(k) >= 400) || Object.keys(afterLogout.mobileNet.byStatus).some((k) => Number(k) >= 400)]);
  F.push(['轮转 off 回退', `rotated 后 desktop off=${rot.desktopState.logOff}, mobile off=${rot.mobileState.logOff}`,
    rot.desktopState.logOff < 99999999 || rot.mobileState.logOff < 99999999]);
  F.push(['console 错误', `desktop ${desk.errors.length}, mobile ${mob.errors.length}`, desk.errors.length > 0 || mob.errors.length > 0]);
  report.findings = F.map(([k, v, hit]) => ({ item: k, detail: v, hit }));
  console.log('\n[判定]');
  F.forEach(([k, v, hit]) => console.log(`  ${hit ? 'HIT ' : '    '} ${k}: ${v}`));
  }

  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log('\n原始证据: ' + OUT);
} catch (e) {
  console.log('ERR ' + (e && e.stack ? e.stack : e));
  report.error = String(e && e.message || e);
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  process.exitCode = 1;
} finally {
  try { desk && desk.ws && desk.ws.close(); } catch (_) {}
  try { mob && mob.ws && mob.ws.close(); } catch (_) {}
}
