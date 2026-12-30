/* 优雅关闭的收尾体检 (2026-12-15 建, 第 5 步).

   钉住 2026-12-15 第 5 步 (见 test/定案-优雅关闭与健康检查-2026-12-15.md):
   1  SSE 最后一帧: /api/sync/events 连上后发 /api/shutdown -> 客户端在 EOF 之前收到
      data: {"reason":"shutdown"} (且是最后一个事件, 之后才是 EOF);
      非 shutdown 的断开 (例如连接自己断 / 心跳失败) 不带这一帧.
   2  前端 (真浏览器 + CDP): 打开设置页建起 sync 长连接, 发 /api/shutdown ->
      页面显示"服务已停止" toast (#toast 文本), SyncBus.stopped === true,
      connState === 'shutdown', retryTimer === 0; 之后 4 秒内不再发起新的
      /api/sync/events 请求 (CDP Network 计数不涨, 即不再重连);
      页面刷新 (新文档) -> SyncBus.stopped 回到 false, 可以重新建连 (服务若已回来).
   3  精确删 .tmp: 关闭时只删本次进程写的半成品 --
      人为在缓存目录放假文件:
        a) .thumbcache/<分片>/<40hex>.jpg.<本进程pid>.<ts>.tmp         -> 应删
        b) .thumbcache/play/<分片>/<40hex>.mp4.<本进程pid>.<ts>.tmp  -> 应删
        c) 同形状但 pid 是别的数 (上一次进程留下的)                    -> 不动
        d) 正式缓存 <40hex>.jpg / .mp4 / .meta / 用户自己的 other.tmp  -> 不动
        e) subs 目录里 <stem>.<track>.<hash>.vtt.part (本进程未登记)   -> 不动
        f) out.log 里 "关闭时清掉本次进程写的半成品 N 个" 与 diag 行
      怎么让"本进程的 .tmp"在关闭那一刻真的存在: 用测试注入口 (同 exccheck 的 --require 思路)
      不够 -- 要验证的是 sweepOwnCacheTmps 的 pid 判据, 直接设置成当前 pid 的假文件即可
      (函数只看文件名里的 pid 与缓存目录, 不看它是不是真由本进程创建, 这正是判据要验的).

   ⚠ 自起实例 + 临时目录, 不碰 8787; 浏览器段用 headless Chrome + 临时 profile.
   用法: node test/gracetailcheck.mjs   (GTPORT / GT_CDP 可覆盖; 未给时自动选空闲端口, 避免与同机其它进程的瞬时端口冲突)   */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'gracetailcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
/* T-20261231: 默认端口改为自动选空闲端口; GTPORT / GT_CDP 显式给出时仍以 env 为准.
   固定 8813/9361 会与同机其它进程 (IDE/agent 的 Chrome 等) 的瞬时端口冲突. */
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.unref();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const PORT = process.env.GTPORT ? Number(process.env.GTPORT) : await freePort();
const CDP = process.env.GT_CDP ? Number(process.env.GT_CDP) : await freePort();
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch { return false; } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-gracetail-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};

function startInst(tag, envExtra = {}) {
  const dir = path.join(tmp, tag);
  const lapp = path.join(dir, 'lapp');
  fs.mkdirSync(lapp, { recursive: true });
  const out = path.join(dir, 'server.out.log');
  const o = fs.openSync(out, 'a'), e = fs.openSync(path.join(dir, 'server.err.log'), 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(PORT), LOCALAPPDATA: lapp,
      LANSHELF_DATA: path.join(dir, 'data'), LANSHELF_CACHE: path.join(dir, 'cache'),
      LANSHELF_LOG_DIR: dir, BROWSE_ROOT: dir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      ...envExtra,
    },
    stdio: ['ignore', o, e],
  });
  let exited = false, code = null;
  child.on('exit', (c) => { exited = true; code = c; });
  return { child, dir, out, get exited() { return exited; }, get code() { return code; },
    token() { try { return fs.readFileSync(path.join(lapp, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { return ''; } },
    text(n) { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch { return ''; } },
    close() { try { child.kill(); } catch {} try { fs.closeSync(o); } catch {} try { fs.closeSync(e); } catch {} },
  };
}
function req(port, method, pathname, headers = {}, body = null, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const r = http.request({ host, port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
async function waitUp(port, inst) {
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { const r = await req(port, 'GET', '/favicon.svg', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' }); if (r.status === 200) return true; } catch {}
    if (inst.exited) return false;
  }
  return false;
}
async function waitExit(inst, ms) {
  const t0 = Date.now();
  while (!inst.exited && Date.now() - t0 < ms) await sleep(50);
  return inst.exited;
}

const insts = [];
let chrome = null, ws = null;
try {
  /* ---------- A: SSE 最后一帧 (纯 HTTP, 端口 8813) ---------- */
  console.log('\nA SSE 最后一帧');
  const A = startInst('a');
  insts.push(A);
  ok(await waitUp(PORT, A), 'A 实例起来 (端口 ' + PORT + ')');
  const tok = A.token();
  async function sseCapture(port, token) {
    return await new Promise((resolve, reject) => {
      const q = http.request({ host: '127.0.0.1', port, path: '/api/sync/events', headers: { 'x-local-token': token } }, (res) => {
        let text = '';
        const frames = [];
        res.setEncoding('utf8');
        res.on('data', (c) => {
          text += c;
          for (const part of c.split('\n\n')) {
            for (const line of part.split('\n')) {
              if (line.startsWith('data:')) { try { frames.push(JSON.parse(line.slice(5).trim())); } catch {} }
            }
          }
        });
        res.on('end', () => resolve({ status: res.statusCode, text, frames, endedAt: Date.now() }));
      });
      q.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
      q.end();
    });
  }
  const sseP = sseCapture(PORT, tok);
  await sleep(300);
  const sd = await req(PORT, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tok }, '');
  ok(sd.status === 200, 'shutdown 200', sd.status);
  const sse = await sseP;
  ok(await waitExit(A, 2500) && A.code === 0, '进程退出码 0', A.code);
  ok(sse.text.includes(':connected'), 'SSE 以 connected 注释开头');
  const last = sse.frames[sse.frames.length - 1];
  ok(last && last.reason === 'shutdown', '最后一个 data 帧是 {reason:"shutdown"}', JSON.stringify(last));
  const idxShutdown = sse.text.lastIndexOf('data: {"reason":"shutdown"}');
  ok(idxShutdown > 0 && sse.text.slice(idxShutdown + 'data: {"reason":"shutdown"}'.length).trim() === '', 'shutdown 帧之后没有任何其它 data 帧 (它是最后一帧, 然后 EOF)');
  ok(sse.frames.filter((f) => f.reason === 'shutdown').length === 1, 'shutdown 帧只出现一次');
  ok(!sse.text.includes('"reason":"auth"'), '关闭帧不是 auth (不会把用户踢回只读)');
  // 非 shutdown 断开不带该帧: 客户端自己 destroy
  const B = startInst('b', { PORT: String(PORT + 1) });
  insts.push(B);
  ok(await waitUp(PORT + 1, B), 'B 实例起来 (端口 ' + (PORT + 1) + ')');
  const tokB = B.token();
  let bText = '';
  const qb = http.request({ host: '127.0.0.1', port: PORT + 1, path: '/api/sync/events', headers: { 'x-local-token': tokB } }, (res) => {
    res.setEncoding('utf8'); res.on('data', (c) => { bText += c; });
  });
  qb.on('error', () => {});
  qb.end();
  await sleep(300);
  qb.destroy();
  await sleep(400);
  ok(bText.includes(':connected') && !bText.includes('"reason":"shutdown"'), '客户端自行断开时没有 shutdown 帧 (只给真关闭用)');
  B.close();

  /* ---------- B: 前端真浏览器 (headless Chrome + CDP) ---------- */
  console.log('\nB 前端收到 shutdown 帧 (headless Chrome)');
  if (!CHROME) { console.log('  [SKIP] 找不到 Chrome, 浏览器段略过'); }
  else {
    const C = startInst('c');
    insts.push(C);
    ok(await waitUp(PORT, C), 'C 实例起来 (端口 ' + PORT + ')');
    const tokC = C.token();
    // 先取页面, 通过 CDP 在一个全新文档里把 admin 态建起来: 本机 127.0.0.1 免密, /settings 进去后
    // SP.admin 在路由初始化后为真, spSyncConnect 自动连 /api/sync/events.
    const profile = fs.mkdtempSync(path.join(tmp, 'chrome-'));
    chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + profile,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1313,900', 'about:blank'], { stdio: 'ignore' });
    let targets = null;
    for (let i = 0; i < 40 && !targets; i++) { await sleep(300); try { targets = await (await fetch('http://127.0.0.1:' + CDP + '/json/list')).json(); } catch {} }
    if (!targets || !targets.length) throw new Error('Chrome 没起来');
    const page = targets.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    let id = 0; const pend = new Map(); const reqs = [];
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); return; }
      if (m.method === 'Network.requestWillBeSent') reqs.push({ url: m.params.request.url, t: Date.now() });
    });
    const cmd = (method, params) => new Promise((res) => {
      const i = ++id; pend.set(i, res);
      try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
      setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 15000);
    });
    const EV = async (expression) => {
      const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.timeout) return 'TIMEOUT';
      if (r.result && r.result.exceptionDetails) return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await cmd('Network.enable');
    await cmd('Page.enable');
    await cmd('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/settings' });
    await sleep(3500);
    const st0raw = await EV('JSON.stringify({ admin: !!(window.SP && SP.admin), connState: SyncBus.connState, stopped: SyncBus.stopped, token: (window.SP && SP.auth && SP.auth.sid) ? 1 : 0 })');
    const st0 = JSON.parse(String(st0raw));
    // 注: 本机页面进 /settings 后长连接会先 open (SyncBus.connState='open'), 而 SP.admin 是
    // 由 /api/config?full=1 回来后才置真的; 两者先后不定, 所以不在这里断言 SP.admin.
    ok(st0.stopped === false, '初始 SyncBus.stopped 为 false', JSON.stringify(st0));
    let connected = false;
    for (let i = 0; i < 30; i++) {
      const s = await EV('SyncBus.connState');
      if (s === 'open') { connected = true; break; }
      await sleep(200);
    }
    ok(connected, 'sync 长连接进入 open (connState=open)');
    const syncBefore = reqs.filter((r) => r.url.includes('/api/sync/events')).length;
    ok(syncBefore >= 1, 'CDP 看到至少 1 次 /api/sync/events 请求', syncBefore);
    // 发 shutdown (本机同源页面的 cookie 不行; 用服务端令牌从外部 curl 式发)
    const sdC = await req(PORT, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tokC }, '');
    ok(sdC.status === 200, 'shutdown 200', sdC.status);
    let ui = null;
    for (let i = 0; i < 30; i++) {
      await sleep(150);
      const raw = await EV('JSON.stringify({ stopped: SyncBus.stopped, connState: SyncBus.connState, retryTimer: SyncBus.retryTimer, conn: !!SyncBus.conn, toast: (document.getElementById("toast") || {}).textContent || "", toastHidden: (document.getElementById("toast") || {}).hidden })');
      try { ui = JSON.parse(String(raw)); } catch {}
      if (ui && ui.stopped) break;
    }
    ok(ui && ui.stopped === true, '页面 SyncBus.stopped 变为 true (认出了关闭帧)', JSON.stringify(ui));
    ok(ui && ui.connState === 'shutdown', 'connState 为 shutdown', ui && ui.connState);
    ok(ui && ui.retryTimer === 0 && ui.conn === false, 'retryTimer=0 且 conn=null (不再排重连)', JSON.stringify(ui));
    ok(ui && ui.toast === '服务已停止' && ui.toastHidden === false, '页面显示 toast "服务已停止"', ui && JSON.stringify({ t: ui.toast, hidden: ui.toastHidden }));
    const syncAtShutdown = reqs.filter((r) => r.url.includes('/api/sync/events')).length;
    await sleep(4200);
    const syncAfter = reqs.filter((r) => r.url.includes('/api/sync/events')).length;
    ok(syncAfter === syncAtShutdown, '之后 4.2 秒内没有再发起 /api/sync/events (没有重连)', syncAtShutdown + ' -> ' + syncAfter);
    ok(await waitExit(C, 2500) && C.code === 0, 'C 进程退出码 0', C.code);
    // 刷新页面 (新文档): stopped 是内存态, 新文档应回到 false (此处服务已停, 页面会加载失败; 只验内存态在 reload 后语义上不持久)
    // 不再启动服务; 只确认 SyncBus.stopped 不是存到 localStorage/sessionStorage 的:
    const stored = await EV('JSON.stringify({ ls: Object.keys(localStorage || {}).filter((k) => /stop|shutdown/i.test(k)), ss: Object.keys(sessionStorage || {}).filter((k) => /stop|shutdown/i.test(k)) })');
    ok(stored === '{"ls":[],"ss":[]}', 'stopped 没有落到 localStorage/sessionStorage (刷新/新标签可恢复)', stored);
    try { ws.close(); } catch {}
    try { chrome.kill(); } catch {}
    chrome = null;
  }

  /* ---------- C: 精确删本次进程的 .tmp ---------- */
  console.log('\nC 精确删 .tmp');
  const D = startInst('d');
  insts.push(D);
  ok(await waitUp(PORT, D), 'D 实例起来 (端口 ' + PORT + ')');
  const tokD = D.token();
  const cache = path.join(D.dir, 'cache', '.thumbcache');
  const sh = path.join(cache, 'ab'); fs.mkdirSync(sh, { recursive: true });
  const psh = path.join(cache, 'play', 'cd'); fs.mkdirSync(psh, { recursive: true });
  const subs = path.join(cache, 'subs'); fs.mkdirSync(subs, { recursive: true });
  const me = String(D.child.pid);
  const old = String(D.child.pid + 1);
  const key = 'a'.repeat(40);
  const mine1 = path.join(sh, key + '.jpg.' + me + '.1700000000000.tmp');
  const mine2 = path.join(psh, key + '.mp4.' + me + '.1700000000000.tmp');
  const theirs1 = path.join(sh, key + '.webp.' + old + '.1700000000000.tmp');
  const theirs2 = path.join(psh, key + '.mp4.' + old + '.1700000000000.tmp');
  const finalJpg = path.join(sh, key + '.jpg');
  const finalMp4 = path.join(psh, key + '.mp4');
  const metaF = path.join(sh, key + '.jpg.meta');
  const userTmp = path.join(cache, 'other.tmp');
  const subPart = path.join(subs, 'movie.0.abcdef0123456789.vtt.part');
  const files = { mine1: 'x'.repeat(1000), mine2: 'y'.repeat(2000), theirs1: 'z'.repeat(500), theirs2: 'w'.repeat(700),
    finalJpg: 'final-jpg', finalMp4: 'final-mp4', metaF: '{}', userTmp: 'user', subPart: 'sub-part' };
  for (const [k, v] of Object.entries(files)) fs.writeFileSync({ mine1, mine2, theirs1, theirs2, finalJpg, finalMp4, metaF, userTmp, subPart }[k], v);
  const sdD = await req(PORT, 'POST', '/api/shutdown', { 'Content-Length': '0', 'x-local-token': tokD }, '');
  ok(sdD.status === 200, 'shutdown 200', sdD.status);
  ok(await waitExit(D, 2500) && D.code === 0, 'D 退出码 0', D.code);
  ok(!fs.existsSync(mine1), '本次进程的缩略图 .tmp 已删 (jpg)');
  ok(!fs.existsSync(mine2), '本次进程的转封装 .tmp 已删 (play mp4)');
  ok(fs.existsSync(theirs1) && fs.existsSync(theirs2), '别的 pid 的 .tmp 未动 (上一次进程留下的)');
  ok(fs.existsSync(finalJpg) && fs.existsSync(finalMp4) && fs.existsSync(metaF), '正式缓存 .jpg / .mp4 / .meta 未动');
  ok(fs.existsSync(userTmp), '缓存根下用户自己的 other.tmp 未动');
  ok(fs.existsSync(subPart), 'subs 里本进程未登记的半成品未动 (名字不带 pid, 只按登记清)');
  const outD = D.text('server.out.log');
  ok(/关闭时清掉本次进程写的半成品 2 个 \(2\.9 KB\)/.test(outD) || /关闭时清掉本次进程写的半成品 2 个/.test(outD), 'out.log 记了关闭时清掉 2 个半成品', (outD.split('\n').find((l) => l.includes('关闭时清掉本次进程')) || '').slice(21));
  const diagD = D.text('server.diag.log');
  ok(/shutdown tmp sweep removed=2 freed=3000/.test(diagD), 'diag.log 记了 removed=2 freed=3000', (diagD.split('\n').find((l) => l.includes('shutdown tmp sweep')) || ''));
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome && chrome.kill(); } catch {}
  for (const inst of insts) { try { inst.close(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\ngracetailcheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
