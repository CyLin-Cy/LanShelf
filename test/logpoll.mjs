/* 运行日志整改回归 (2026-11-12 建).
   钉住 4 条裁决, 对应 test/定案-运行日志整改-2026-11-12.md:
     1. 服务端不把成功的 GET /api/log 与 GET /api/admin/audit 写进 server.out.log,
        但非 2xx 仍写 (保留越权/会话失效探测的可见性).
     2. !SP.admin 时运行日志与管理审计都不启轮询, 只读重画顺手停表.
     3. spStreamPull 的 401/403 分支把 off/text 归零并停轮询; 成功路径 rotated 不回归.
     4. 断言本身有效: 拉取确实发生 (CDP Network 计数), 统计口径能数到人为注入的自引用行.
        没有这两条, "0 行自引用" 可能只是页面根本没在拉 -> 假绿.

   ⚠ 2026-12-13 第 4 条的口径跟着方案 D 改了 (e81a1b4):
     方案 D 把推送(SSE 广播)变成主路径, stream 域的 interval 从 1500 / 5000 拉长到
     15000, 定时器只作断线兜底. 于是"6.5 秒内至少 3 次轮询"这条前提整个失效 --
     实测只有 1 次(进分区那一次首拉), 而页面**并没有坏**.
     那条断言从 e81a1b4 起一直红, 因为那次提交只改了 sbrealtime, 没带本文件.
     现在改成"至少 1 次" -- 它要防的是"一次都不拉"(页面根本没在工作), 不是"拉得够不够勤".
     频率与延迟归 sbrealtime 管(RT-3 上界 / RT-6 中位 <= 300ms), 两支分工不重叠.

   ⚠⚠ 2026-12-14 分通道之后, 第 1 条的口径从"消掉"改成"搬家" (见
     test/定案-日志通道分文件-2026-12-14.md):
     成功的 /api/log 与 /api/admin/audit 请求行现在写 server.diag.log, 不写 out.log.
     所以第 [2] 节变成**成对断言**: out.log 里 0 行 (面板不自激)
     且 diag.log 里 >= 1 行 (痕迹没丢). 只验前一半是假绿 -- 把整行删掉同样能绿,
     而那样就退回到"那类 bug 只能靠 CDP 抓包才发现"的老状态.
     server.diag.log **不进 LOG_FILES**, 网页读不到它; 本套件直接从文件系统读,
     这也顺带钉住"它没有变成第三个网页可读的日志桶".

   自起临时实例 (不对着正在用的实例跑), stdout 按托盘方式重定向到
   LANSHELF_LOG_DIR/server.out.log, 这样 /api/log 读到的正是被写进去的那份文件.

   用法: node test/logpoll.mjs   (LPORT / LP_CDP_PORT 可覆盖; 未设置时优先 8899 / 9349,
   被占用则改用系统分配的空闲端口 -- 2026-12-19 全量回归实测 8899 被外部进程瞬时占用,
   固定端口导致 "服务没起来" 的假失败)
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'logpoll.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(import.meta.dirname, '..');
/* T-20261218-12 (Q-09 测试稳定性): 未显式指定端口时, 先尝试沿用原默认端口; 若已被占用
   (外部进程或 TIME_WAIT 残留), 退回系统分配的空闲端口, 避免自起实例因 EADDRINUSE 假失败. */
async function pickPort(envValue, preferred) {
  if (envValue) return Number(envValue);
  const probe = (port) => new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(0));
    srv.listen(port, '127.0.0.1', () => {
      const got = srv.address().port;
      srv.close(() => resolve(got));
    });
  });
  return (await probe(preferred)) || (await probe(0));
}
const PORT = await pickPort(process.env.LPORT, 8899);
const CDP_PORT = await pickPort(process.env.LP_CDP_PORT, 9349);
const BASE = `http://127.0.0.1:${PORT}/`;
/* A/B 有效性验证用: 指向整改前的 server.js 副本(必须与 server.js 同目录, BASE_DIR=__dirname).
   不设就是当前产品文件. 详见 test/定案-运行日志整改-2026-11-12.md 的 A/B 段. */
const SERVER_ENTRY = process.env.LP_SERVER_JS || path.join(ROOT, 'server.js');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-logpoll-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lslp-'));
const outFile = path.join(dataDir, 'server.out.log');
const errFile = path.join(dataDir, 'server.err.log');
/* 2026-12-14 分通道: 诊断行(请求行 / sync 广播)改落 server.diag.log.
   它**不进** LOG_FILES, 所以只能从文件系统读 -- 这也正是本套件要验的形状. */
const diagFile = path.join(dataDir, 'server.diag.log');
fs.writeFileSync(outFile, '');
fs.writeFileSync(errFile, '');
/* log() 在非 TTY 下走 fs.writeSync(1, ...); stdout 必须真指到 server.out.log,
   否则 /api/log 读的是空文件, 整组断言都失义. */
const outFd = fs.openSync(outFile, 'a');
const errFd = fs.openSync(errFile, 'a');

let server = null, chrome = null, ws = null;
const done = (c) => {
  try { ws && ws.close(); } catch (_) {}
  try { chrome && chrome.kill(); } catch (_) {}
  try { server && server.kill(); } catch (_) {}
  try { fs.closeSync(outFd); } catch (_) {}
  try { fs.closeSync(errFd); } catch (_) {}
  setTimeout(() => process.exit(c), 400);
};

try {
  server = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT, stdio: ['ignore', outFd, errFd],
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) {} }
  if (!up) throw new Error('服务没起来');
  if (fs.statSync(outFile).size <= 0) throw new Error('stdout 没落到 server.out.log, 无法验证自引用');

  chrome = spawn(CHROME, [`--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--headless=new', '--force-device-scale-factor=1',
    '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  let id = 0; const pend = new Map(); const net = [];
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
    if (m.method === 'Network.responseReceived') {
      const r = m.params && m.params.response;
      if (r && /\/api\/(log|admin\/audit)/.test(r.url || '')) {
        net.push({ url: r.url, status: r.status, t: Date.now() });
      }
    }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} }));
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

  /* 只取基线之后的字节. 日志里有中文, 不能用字符串 slice(按字符) 当字节偏移. */
  const sizeNow = () => fs.statSync(outFile).size;
  const newText = (from) => fs.readFileSync(outFile).subarray(from).toString('utf8');
  /* diag 是独立文件, 起点默认 0 (它不存在就当空). */
  const diagSize = () => { try { return fs.statSync(diagFile).size; } catch (_) { return 0; } };
  const diagNew = (from) => { try { return fs.readFileSync(diagFile).subarray(from).toString('utf8'); } catch (_) { return ''; } };
  const countSelf = (s) => s.split(/\r?\n/)
    .filter((l) => /^\[[^\]]+\]\s+GET\s+\d+\s+\/api\/(log|admin\/audit)/.test(l)).length;
  const polls = (arr, re) => arr.filter((x) => re.test(x.url)).length;

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2200);
  const boot = await EV('({SP:typeof SP, admin:(typeof SP!=="undefined")?SP.admin:null, cfg:!!(typeof SP!=="undefined"&&SP.cfg)})');
  if (!boot || boot.SP !== 'object') throw new Error('没进主应用: ' + JSON.stringify(boot));
  await EV('openSetPage(document.body)');
  await sleep(900);
  /* 本机 127.0.0.1 免密 -> SP.admin=true (与 landscapecheck 同口径). 先钉住, 免得后面
     "只读态" 其实是登录失败造成的假绿. */
  const admin0 = await EV('SP.admin');
  ok(admin0 === true, '本机页面是管理员态, 后续只读态由内存改状态制造', String(admin0));
  if (admin0 !== true) throw new Error('管理员态不成立, 断言无意义');

  console.log('\n[1] 自引用: 统计口径自检 (A/B 有效性)');
  const s0 = sizeNow();
  fs.appendFileSync(outFile, '[2026-11-12 00:00:00] GET 200 /api/log?src=out&off=1 1ms' + os.EOL);
  ok(countSelf(newText(s0)) === 1, '人为注入一行 /api/log 自引用能被数到', countSelf(newText(s0)));

  console.log('\n[2] 运行日志分区: 拉取真的发生, out.log 里零自引用, diag.log 里有');
  const s1 = sizeNow(); const n1 = net.length; const d1 = diagSize();
  await EV("spShowSec('log')");
  await sleep(6500);
  const live = polls(net.slice(n1), /\/api\/log/);
  const self2 = countSelf(newText(s1));
  const selfDiag = countSelf(diagNew(d1));
  const off2 = await EV('SP.log.off');
  /* 下限是 1 而不是 3(2026-12-13 方案 D): 推送成主路径后 interval 是 15000, 6.5 秒内
     只会有进分区那一次首拉. 这条要防的是"页面根本没在拉"(那样 self2 也会是 0, 两个
     断言一起失去意义), 不是"拉得够不够勤" -- 频率与延迟归 sbrealtime 的 RT-3 / RT-6.
     ⚠ 不要为了让数字变大而调大这里的 sleep: interval 15000 意味着要等到 3 次轮询得
       睡 45 秒, 而那段时间测的仍是"兜底定时器", 与用户感知的延迟已经无关. */
  ok(live >= 1, '6.5s 内 /api/log 拉取确实发生 (防假绿)', live);
  ok(self2 === 0, '同期 out.log 新增行里 /api/log 自引用 = 0 (面板不会自激)', self2);
  /* 2026-12-14 分通道: 两条必须一起断言. 只验"out 里没有"是假绿 --
     把整行删掉也能让它变绿, 而那样就回到了"bug 只能靠 CDP 发现"的老状态.
     这两条同时成立才说明: 面板不自激, 且痕迹留在了 diag 里. */
  ok(selfDiag >= 1, '同期 diag.log 里有 /api/log 请求行 (痕迹没丢)', selfDiag);
  ok(/\bsec=log\b/.test(diagNew(d1)), '该行带 sec=log (前端把当前分区带上来了)',
    JSON.stringify((diagNew(d1).match(/GET \d+ \/api\/log[^\n]*/) || [''])[0].slice(0, 120)));
  ok(off2 > 0, '增量偏移正常推进 (面板没被改坏)', off2);
  await EV('spLogStop()');

  console.log('\n[3] 非 2xx 仍写日志: 过滤不是一刀切静默');
  const s2 = sizeNow();
  const bad = await EV("fetch('/api/log?src=bogus').then(function(r){return r.status})");
  await sleep(500);
  ok(bad === 400, 'src=bogus 被服务端回 400', bad);
  ok(/GET 400 \/api\/log/.test(newText(s2)), '这条 400 仍写进 server.out.log', JSON.stringify(newText(s2).trim().slice(0, 140)));

  console.log('\n[4] 只读态: 运行日志与管理审计都不启轮询');
  await EV("SP.admin=false; spShowSec('log'); 1");
  await sleep(400);
  const n2 = net.length;
  const roLog = await EV('({active:SyncBus.specs.log.active, hasPre:!!document.getElementById("spLogText")})');
  await sleep(4200);
  ok(roLog.active === false, '只读态 log 域 inactive', roLog.active);
  ok(roLog.hasPre === false, '只读态没有 #spLogText (确实是只读重画)', roLog.hasPre);
  ok(polls(net.slice(n2), /\/api\/log/) === 0, '只读态 4.2s 内零 /api/log 请求', polls(net.slice(n2), /\/api\/log/));

  await EV("SP.admin=false; spShowSec('admin'); 1");
  await sleep(1200);
  const n3 = net.length;
  const roAudit = await EV('SyncBus.specs.audit.active');
  await sleep(5600);
  ok(roAudit === false, '只读态 audit 域 inactive (审计同构缺陷已修)', roAudit);
  ok(polls(net.slice(n3), /admin\/audit/) === 0, '只读态 5.6s 内零 /api/admin/audit 请求', polls(net.slice(n3), /admin\/audit/));

  console.log('\n[5] 恢复管理员态: 两支都能重新启表');
  await EV("SP.admin=true; spShowSec('log'); 1");
  await sleep(400);
  ok((await EV('SyncBus.specs.log.active')) === true, 'log 分区恢复后重新激活 log 域');
  await EV('spLogStop()');
  await EV("SP.admin=true; spShowSec('admin'); 1");
  await sleep(1200);
  ok((await EV('SyncBus.specs.audit.active')) === true, 'admin 分区恢复后重新激活 audit 域');
  await EV('spAuditStop()');

  console.log('\n[6] 审计请求行也不写日志 (服务端过滤覆盖第二支)');
  const s3 = sizeNow(); const n4 = net.length;
  await EV('spAuditPull(false)');
  await sleep(500);
  ok(polls(net.slice(n4), /admin\/audit/) >= 1, '审计增量请求确实发出', polls(net.slice(n4), /admin\/audit/));
  ok(countSelf(newText(s3)) === 0, '该请求没写自引用行', countSelf(newText(s3)));

  console.log('\n[7] 成功路径 rotated 不回归');
  const rot = await EV('(async function(){SP.log.off=99999999; await spLogPull(false); '
    + 'return {off:SP.log.off, len:(SP.log.text||"").length}})()');
  ok(rot.off > 0 && rot.off < 99999999, 'off>size 时服务端回退, 前端 off 落回文件内', rot.off);
  ok(rot.len > 0, 'rotated 后本地缓冲重新拿到文本', rot.len);

  console.log('\n[8] 失败路径: 403 归零 + 停轮询 + 可恢复');
  await EV('(function(){window.__lpFetch=window.fetch;'
    + 'window.fetch=function(u,o){if(typeof u==="string"&&u.indexOf("/api/log")===0)'
    + 'return Promise.resolve(new Response(JSON.stringify({error:"mock 403"}),'
    + '{status:403,headers:{"Content-Type":"application/json"}}));'
    + 'return window.__lpFetch.apply(this,arguments)};return 1})()');
  const denied = await EV('(async function(){SyncBus.specs.log.active=true;'
    + 'SP.log.off=99999999;SP.log.text="stale";await spLogPull(false);'
    + 'return {off:SP.log.off,text:SP.log.text,active:SyncBus.specs.log.active}})()');
  ok(denied.off === 0, '403 后 off 归零 (不再粘滞在 99999999)', denied.off);
  ok(denied.text === '', '403 后本地缓冲清空', JSON.stringify(denied.text));
  ok(denied.active === false, '403 后 log 域被 pause', denied.active);
  await EV('window.fetch=window.__lpFetch; 1');
  /* spLogStart() 内部那次 spLogPull(true) 不 await, 自己再调一次会被 st.busy 挡掉.
     等它跑完再读, 才是真实的恢复结果. */
  const recovered = await EV('(async function(){spLogStart();'
    + 'await new Promise(function(r){setTimeout(r,700)});spLogStop();'
    + 'return {off:SP.log.off,len:(SP.log.text||"").length}})()');
  ok(recovered.off > 0 && recovered.len > 0, '还原 fetch 后能重新读到日志', JSON.stringify(recovered));

  console.log('\n[结果] pass=' + pass + ' fail=' + fail);
  done(fail ? 1 : 0);
} catch (e) {
  console.log('\n[异常] ' + (e && e.stack ? e.stack : String(e)));
  console.log('[结果] pass=' + pass + ' fail=' + (fail + 1));
  done(1);
}
