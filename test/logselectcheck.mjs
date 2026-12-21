/* T-20261221-01 (方案 B) 流式文本区增量追加与选区保护专项.

   覆盖:
     1. 运行日志真实多轮增量: pre 节点/旧文本节点不变, 选区文本不变, 新内容已追加, 缓冲与 DOM 一致;
        真实鼠标拖选后继续追加仍可复制 (clipboard 可用时读回校验).
     2. 900000 软阈值裁剪与选区:
        - 选区在将被裁剪的前缀: 推迟裁剪 (holdTrim), 缓冲可超过软阈值;
        - 持续选区触及 2000000 硬上限: 本次响应不落地, holdPaused=true, off 不推进;
        - 清除选区: 延迟裁剪到 600000, 清挂起, 手动拉取从原 off 恢复;
        - 选区在保留尾部: 裁剪执行, 选区仍保留且文本不变.
     3. 轮转 (off > size, server rotated:true):
        - 有选区: 新文本进入 pendingText, 旧 DOM/选区保持; 清除选区后应用新文本;
        - 无选区: 立即重建.
     4. 管理审计:
        - 真实增量追加保持 pre/首文本节点/选区;
        - spRenderAdmin (注入并还原合成会话以证明面板确实更新) 保持 #spAuditText 节点与选区.

   自起隔离 server + 临时日志目录 + 随机回环端口, 不碰真实配置/日志, 不写测试账号凭据.
   用法: node test/logselectcheck.mjs   (LSEL_PORT / LSEL_CDP 可覆盖)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/logselectcheck.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application\\chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUN = 'SEL' + Date.now() + '_' + Math.floor(Math.random() * 1e6);

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 420) : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

function freePort(host) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, host, () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGKILL');
  } catch (_) {}
}
async function waitFor(fn, timeout = 10000, step = 100) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try { v = await fn(); } catch (_) {}
    if (v) return Date.now() - t0;
    if (Date.now() - t0 > timeout) return -1;
    await sleep(step);
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-lsel-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });
const outFile = path.join(dataDir, 'server.out.log');
const errFile = path.join(dataDir, 'server.err.log');
const auditFile = path.join(dataDir, 'admin-audit.log');
fs.writeFileSync(outFile, ''); fs.writeFileSync(errFile, '');

let server = null, chrome = null, ws = null, BASE = '';

function line(tag, i) {
  return '[' + new Date().toISOString().replace('T', ' ').slice(0, 19) + '] ' + tag + ' seq=' + i
    + ' payload abcdefghijklmnopqrstuvwxyz0123456789 abcdefghijklmnopqrstuvwxyz0123456789';
}
function smallLog(tag, extra) {
  const arr = [];
  if (extra) arr.push(line(extra, 0));
  for (let i = 0; i < 60; i++) arr.push(line(tag, i));
  return arr.join('\n') + '\n';
}
/* 生成约 bytes 字节的日志块, 行数密集, 头尾可带唯一标记. */
function bulkLog(bytes, tag, headToken, tailToken) {
  const unit = line('BULK_' + tag, 0) + '\n';
  const unitBytes = Buffer.byteLength(unit, 'utf8');
  let s = '';
  if (headToken) s += '[' + new Date().toISOString().replace('T', ' ').slice(0, 19) + '] ' + headToken + ' head-token\n';
  const tail = tailToken ? '[' + new Date().toISOString().replace('T', ' ').slice(0, 19) + '] ' + tailToken + ' tail-token\n' : '';
  const budget = bytes - Buffer.byteLength(s, 'utf8') - Buffer.byteLength(tail, 'utf8');
  const n = Math.max(1, Math.floor(budget / unitBytes));
  for (let i = 0; i < n; i++) s += '[' + new Date().toISOString().replace('T', ' ').slice(0, 19) + '] BULK_' + tag + ' seq=' + i
    + ' payload abcdefghijklmnopqrstuvwxyz0123456789 abcdefghijklmnopqrstuvwxyz0123456789\n';
  return s + tail;
}

const SELECT_JS = (preId, token) => `(function(){
  var pre = document.getElementById(${JSON.stringify(preId)});
  if (!pre) return JSON.stringify({err:'no-pre'});
  var full = pre.textContent || '';
  var idx = full.indexOf(${JSON.stringify(token)});
  if (idx < 0) return JSON.stringify({err:'no-token', tail: full.slice(-120)});
  var w = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT, null, false);
  var n, acc = 0, done = false, r = document.createRange();
  while ((n = w.nextNode())) {
    var len = n.data.length;
    if (!done && idx >= acc && idx + ${JSON.stringify(token)}.length <= acc + len) {
      r.setStart(n, idx - acc);
      r.setEnd(n, idx - acc + ${JSON.stringify(token)}.length);
      done = true;
    }
    acc += len;
  }
  if (!done) return JSON.stringify({err:'span-nodes'});
  var s = window.getSelection();
  if (!s) return JSON.stringify({err:'no-sel'});
  s.removeAllRanges(); s.addRange(r);
  return JSON.stringify({rangeCount: s.rangeCount, text: s.toString(), idx: idx});
})()`;

const SELECT_TAIL_JS = (preId, n) => `(function(){
  var pre = document.getElementById(${JSON.stringify(preId)});
  if (!pre) return JSON.stringify({err:'no-pre'});
  var full = pre.textContent || '';
  var count = Math.min(${Number(n)}, full.length);
  var idx = full.length - count;
  var w = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT, null, false);
  var n, acc = 0, done = false, r = document.createRange();
  while ((n = w.nextNode())) {
    var len = n.data.length;
    if (!done && idx >= acc && idx + count <= acc + len) {
      r.setStart(n, idx - acc);
      r.setEnd(n, idx - acc + count);
      done = true;
    }
    acc += len;
  }
  if (!done) return JSON.stringify({err:'span-nodes'});
  var s = window.getSelection();
  if (!s) return JSON.stringify({err:'no-sel'});
  s.removeAllRanges(); s.addRange(r);
  return JSON.stringify({rangeCount: s.rangeCount, text: s.toString(), idx: idx});
})()`;

const SEL_INFO_JS = (preId) => `(function(){
  var pre = document.getElementById(${JSON.stringify(preId)});
  var s = window.getSelection();
  var inPre = false, sc = s ? s.rangeCount : 0;
  try { if (s && sc && pre) inPre = pre.contains(s.getRangeAt(0).startContainer); } catch (_) {}
  return JSON.stringify({sel: s ? s.toString() : '', rangeCount: sc, inPre: inPre,
    hasPre: !!pre, preLen: pre ? (pre.textContent || '').length : -1});
})()`;

const stateLog = () => `JSON.stringify((function(){
  var pre = document.getElementById('spLogText');
  var s = window.getSelection();
  return { len:(SP.log.text||'').length, preLen:pre?(pre.textContent||'').length:-1,
    off:SP.log.off, holdTrim:!!SP.log.holdTrim, holdPaused:!!SP.log.holdPaused,
    pending: SP.log.pendingText == null ? null : SP.log.pendingText.length,
    pendingHas: SP.log.pendingText != null && SP.log.pendingText.indexOf(${JSON.stringify(RUN)}) >= 0,
    samePre: !!pre && pre === window.__lselPre, sameFirst: !!pre && pre.firstChild === window.__lselFirst,
    follow: SP.log.follow, top: pre ? Math.round(pre.scrollTop) : -1,
    sh: pre ? pre.scrollHeight : -1, ch: pre ? pre.clientHeight : -1,
    sel: s ? s.toString() : '', sc: s ? s.rangeCount : 0 };
})())`;

const stateAudit = () => `JSON.stringify((function(){
  var pre = document.getElementById('spAuditText');
  var s = window.getSelection();
  return { len:(SP.audit.text||'').length, preLen:pre?(pre.textContent||'').length:-1,
    off:SP.audit.off, samePre:!!pre && pre === window.__auditPre, sameFirst:!!pre && pre.firstChild === window.__auditFirst,
    sel: s ? s.toString() : '', sc: s ? s.rangeCount : 0,
    hasA: pre ? (pre.textContent||'').indexOf(${JSON.stringify(RUN + '_AUDIT_A')}) >= 0 : false,
    hasB: pre ? (pre.textContent||'').indexOf(${JSON.stringify(RUN + '_AUDIT_B')}) >= 0 : false };
})())`;

try {
  console.log('\n== 0. environment ==');
  const PORT = Number(process.env.LSEL_PORT || 0) || await freePort('0.0.0.0');
  const CDP_PORT = Number(process.env.LSEL_CDP || 0) || await freePort('127.0.0.1');
  BASE = 'http://127.0.0.1:' + PORT + '/';
  const outFd = fs.openSync(outFile, 'a');
  const errFd = fs.openSync(errFile, 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '0.0.0.0',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: dataDir,
      LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { up = false; }
  }
  if (!up) throw new Error('test server did not start on ' + BASE);
  ok(true, 'isolated server online: ' + BASE);

  const profile = path.join(tmpRoot, 'chrome-profile');
  fs.mkdirSync(profile, { recursive: true });
  chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--hide-scrollbars', '--window-size=1313,900',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json();
      target = list.find((t) => t.type === 'page') || null;
    } catch (_) { target = null; }
  }
  if (!target) throw new Error('Chrome debug page did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0;
  const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); } }, 30000);
    pend.set(i, (m) => { clearTimeout(timer); res(m); });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); }
    catch (e) { clearTimeout(timer); pend.delete(i); rej(e); }
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP error: ' + r.error.message);
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('page exception: ' + String(t || d.exceptionDetails.text).slice(0, 500));
    }
    return d.result ? d.result.value : undefined;
  };
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.__errs=[];addEventListener("error",function(e){window.__errs.push(String((e&&e.message)||e));});'
      + 'addEventListener("unhandledrejection",function(e){window.__errs.push("rejection: "+String((e.reason&&e.reason.message)||e.reason));});',
  });

  await cmd('Page.navigate', { url: BASE + 'settings' });
  let ms = await waitFor(async () => EV(
    'document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && !!SP.cfg && SP.admin === true'
  ), 12000);
  ok(ms >= 0, '/settings loaded as local admin', ms);

  const mouseDrag = async (x1, y1, x2, y2) => {
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 4; i++) {
      await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x1 + (x2 - x1) * i / 4), y: Math.round(y1 + (y2 - y1) * i / 4), button: 'left', buttons: 1 });
      await sleep(25);
    }
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(120);
  };

  /* ---------------- 1. 运行日志: 增量追加 + 选区保持 ---------------- */
  console.log('\n== 1. 运行日志增量追加与选区保持 ==');
  const initTag = RUN + '_INIT';
  const markerA = RUN + '_MARK_A';
  const markerB = RUN + '_MARK_B';
  fs.appendFileSync(outFile, smallLog(initTag, markerA), 'utf8');
  await EV(`(async function(){ spApplySec('log'); spShowSec('log'); await new Promise(function(r){ setTimeout(r, 900); }); spLogStop(); SP.log.follow=false; return 1; })()`);
  const r0 = JSON.parse(await EV(`(async function(){
    SP.log.src='out'; SP.log.follow=false; SP.log.text=''; SP.log.off=0; SP.log.busy=false;
    SP.log.holdTrim=false; SP.log.holdPaused=false; SP.log.pendingText=null; SP.log.pendingView=null;
    spRenderLog(); await spLogPull(true);
    var pre=document.getElementById('spLogText');
    return JSON.stringify({len:SP.log.text.length, preLen:pre?pre.textContent.length:-1, off:SP.log.off});
  })()`));
  ok(r0.len > 2000 && r0.len === r0.preLen, 'initial log loaded, buffer equals DOM', JSON.stringify(r0));

  await EV(`(function(){ var pre=document.getElementById('spLogText'); pre.scrollTop=Math.floor((pre.scrollHeight-pre.clientHeight)/2);
    window.__lselPre=pre; window.__lselFirst=pre.firstChild; window.__lselTop=Math.round(pre.scrollTop); return 1; })()`);
  const selA = JSON.parse(await EV(SELECT_JS('spLogText', markerA)));
  ok(selA.rangeCount === 1 && selA.text === markerA, 'programmatic selection picks marker line', JSON.stringify(selA));
  const topBefore = await EV('Math.round(document.getElementById("spLogText").scrollTop)');
  await EV(`(function(){ var p=document.getElementById('spLogText');
    window.__lselNodes=p.childNodes.length; window.__lselLast=p.lastChild; window.__lselFirst=p.firstChild; return 1; })()`);
  fs.appendFileSync(outFile, smallLog(RUN + '_NEW', markerB), 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const st1 = JSON.parse(await EV(stateLog()));
  const hasB = await EV(`(function(){ var p=document.getElementById('spLogText');
    return JSON.stringify({hasB:(p.textContent||'').indexOf(${JSON.stringify(markerB)})>=0,
      nodesMore:p.childNodes.length > window.__lselNodes,
      lastNew:p.lastChild !== window.__lselLast,
      firstSame:p.firstChild === window.__lselFirst}); })()`);
  const hb1 = JSON.parse(hasB);
  ok(st1.samePre && st1.sameFirst, 'append keeps pre node and first text node', JSON.stringify({samePre:st1.samePre, sameFirst:st1.sameFirst}));
  ok(hb1.hasB && hb1.nodesMore && hb1.lastNew && hb1.firstSame,
    'new log text is appended as new text node without replacing old nodes', JSON.stringify(hb1));
  ok(st1.sel === markerA && st1.sc === 1, 'selection text survives log append', JSON.stringify({before:markerA, after:st1.sel}));
  ok(st1.len === st1.preLen && st1.len > r0.len, 'buffer and DOM stay equal after append', JSON.stringify({len:st1.len, preLen:st1.preLen}));
  ok(Math.abs(st1.top - topBefore) <= 1, 'follow=false keeps scrollTop on append', JSON.stringify([topBefore, st1.top]));

  /* 真实鼠标拖选 + 追加后复制. 先滚动到 markerA 行并取得其坐标. */
  const rect = JSON.parse(await EV(`(function(){
    var pre=document.getElementById('spLogText'); var token=${JSON.stringify(markerA)};
    var full=pre.textContent||''; var idx=full.indexOf(token);
    var w=document.createTreeWalker(pre,NodeFilter.SHOW_TEXT,null,false), n, acc=0, r=document.createRange(), done=false;
    while((n=w.nextNode())){ var len=n.data.length; if(!done && idx>=acc && idx+token.length<=acc+len){ r.setStart(n,idx-acc); r.setEnd(n,idx-acc+token.length); done=true; } acc+=len; }
    var pr=pre.getBoundingClientRect(); var rr=r.getBoundingClientRect();
    if(rr.top < pr.top || rr.bottom > pr.bottom) { pre.scrollTop += (rr.top - pr.top) - 12; rr=r.getBoundingClientRect(); pr=pre.getBoundingClientRect(); }
    return JSON.stringify({x1:Math.round(rr.left+1), x2:Math.round(rr.right-1), y:Math.round(rr.top+rr.height/2), w:Math.round(rr.width), inView: rr.top>=pr.top && rr.bottom<=pr.bottom});
  })()`));
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); return 1; })()');
  await mouseDrag(rect.x1, rect.y, rect.x2, rect.y);
  const realSel = JSON.parse(await EV(SEL_INFO_JS('spLogText')));
  ok(realSel.rangeCount > 0 && realSel.sel.indexOf(markerA) >= 0 && realSel.inPre === true,
    'real mouse drag selects text in run log', JSON.stringify({sel:realSel.sel.slice(0,80), sc:realSel.rangeCount, inPre:realSel.inPre}));
  const realSelBefore = realSel.sel;
  const markerC = RUN + '_MARK_C';
  fs.appendFileSync(outFile, smallLog(RUN + '_NEW2', markerC), 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const realAfter = JSON.parse(await EV(SEL_INFO_JS('spLogText')));
  ok(realAfter.rangeCount > 0 && realAfter.sel === realSelBefore && realAfter.inPre === true,
    'real mouse selection remains unchanged after another append', JSON.stringify({before:realSelBefore.slice(0,80), after:realAfter.sel.slice(0,80), sc:realAfter.rangeCount}));
  let clip = { ok: false, clip: '', err: 'not-run' };
  try {
    await cmd('Browser.grantPermissions', { origin: BASE.replace(/\/$/, ''), permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  } catch (_) {}
  try {
    clip = JSON.parse(await EV(`(async function(){
      var out={ok:false, clip:'', err:''};
      try { out.ok = document.execCommand('copy'); } catch(e){ out.err=String(e && e.message || e); }
      try { out.clip = await navigator.clipboard.readText(); } catch(e){ out.err += ' read:' + String(e && e.message || e); }
      return JSON.stringify(out);
    })()`));
  } catch (e) { clip = { ok: false, clip: '', err: String(e && e.message || e) }; }
  ok(clip.ok === true && clip.clip.indexOf(markerA) >= 0 && realAfter.sel === realSelBefore,
    'copy after append yields the originally selected text', JSON.stringify({ok:clip.ok, len:(clip.clip||'').length, has: (clip.clip||'').indexOf(markerA)>=0, err:clip.err}));

  /* 跟随开启且位于底部时, 有选区也不自动滚动到底部. */
  await EV(`(function(){
    var s=window.getSelection(); if(s) s.removeAllRanges();
    spFollowSet('lg', true);
    var pre=document.getElementById('spLogText'); pre.scrollTop=pre.scrollHeight;
    return 1;
  })()`);
  const selBottom = JSON.parse(await EV(SELECT_JS('spLogText', markerB)));
  const topBottom = await EV('Math.round(document.getElementById("spLogText").scrollTop)');
  const markerD = RUN + '_MARK_D';
  fs.appendFileSync(outFile, smallLog(RUN + '_NEW3', markerD), 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const sBottom = JSON.parse(await EV(stateLog()));
  ok(selBottom.rangeCount === 1 && sBottom.sel === markerB && sBottom.sc === 1
    && Math.abs(sBottom.top - topBottom) <= 1 && sBottom.top < sBottom.sh - sBottom.ch,
    'follow=true with a selection does not auto-scroll to bottom', JSON.stringify({selBefore:markerB, selAfter:sBottom.sel, top0:topBottom, top1:sBottom.top, max:sBottom.sh-sBottom.ch, follow:sBottom.follow}));
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); return 1; })()');
  await sleep(120);

  /* ---------------- 2. 裁剪与选区保护 ---------------- */
  console.log('\n== 2. 900000 裁剪, 前缀选区保护, 硬上限暂停, 清除后恢复 ==');
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); SP.log.follow=false; return 1; })()');
  const base2 = JSON.parse(await EV(`(async function(){
    SP.log.text=''; SP.log.off=0; SP.log.busy=false; SP.log.holdTrim=false; SP.log.holdPaused=false; SP.log.pendingText=null; SP.log.pendingView=null;
    spRenderLog(); await spLogPull(true);
    var pre=document.getElementById('spLogText');
    window.__lselPre=pre; window.__lselFirst=pre.firstChild;
    return JSON.stringify({len:SP.log.text.length, off:SP.log.off});
  })()`));
  ok(base2.len > 0, 'reset before trim scenario', JSON.stringify(base2));
  const prefixToken = RUN + '_PREFIX_TOKEN';
  const tailTok = [];
  const chunks = [];
  for (let i = 1; i <= 3; i++) {
    const t = RUN + '_T' + i;
    tailTok.push(t);
    const txt = bulkLog(220 * 1024, 'C' + i, i === 1 ? prefixToken : null, t);
    fs.appendFileSync(outFile, txt, 'utf8');
    chunks.push(Buffer.byteLength(txt, 'utf8'));
    await EV('(async function(){ await spLogPull(false); return 1; })()');
  }
  let s2 = JSON.parse(await EV(stateLog()));
  ok(s2.len > 500000 && s2.len < 900000 && s2.preLen === s2.len, 'built >500k buffer before selecting prefix', JSON.stringify({len:s2.len, preLen:s2.preLen}));
  const selP = JSON.parse(await EV(SELECT_JS('spLogText', prefixToken)));
  ok(selP.rangeCount === 1 && selP.text === prefixToken, 'prefix token selected', JSON.stringify(selP));
  let crossed = false, held = false, s3 = null;
  for (let i = 4; i <= 12 && !held; i++) {
    const t = RUN + '_T' + i;
    tailTok.push(t);
    const txt = bulkLog(220 * 1024, 'C' + i, null, t);
    fs.appendFileSync(outFile, txt, 'utf8');
    await EV('(async function(){ await spLogPull(false); return 1; })()');
    s3 = JSON.parse(await EV(stateLog()));
    if (!crossed && s3.len > 900000) {
      crossed = true;
      ok(s3.holdTrim === true && s3.len > 900000 && s3.preLen === s3.len,
        'selection in trimmed prefix defers trim and keeps buffer >900000', JSON.stringify({len:s3.len, holdTrim:s3.holdTrim, preLen:s3.preLen}));
      ok(s3.samePre && s3.sameFirst && s3.sel === prefixToken && s3.sc === 1,
        'deferred trim keeps pre node, first text node and prefix selection', JSON.stringify({samePre:s3.samePre, sameFirst:s3.sameFirst, sel:s3.sel.slice(0,60)}));
    }
    if (s3.holdPaused) held = true;
  }
  ok(crossed && held && s3 && s3.holdPaused === true && s3.len <= 2000000 && s3.len > 1800000,
    'persistent prefix selection pauses pulls at 2000000 hard cap and rejects the overflowing chunk', JSON.stringify(s3 && {len:s3.len, holdPaused:s3.holdPaused, holdTrim:s3.holdTrim}));
  ok(s3 && s3.sel === prefixToken && s3.samePre && s3.sameFirst && s3.preLen === s3.len,
    'selection and DOM intact while paused at hard cap', JSON.stringify(s3 && {sel:s3.sel.slice(0,60), samePre:s3.samePre, sameFirst:s3.sameFirst, preLen:s3.preLen, len:s3.len}));
  const offHold = s3 ? s3.off : 0;
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const s3b = JSON.parse(await EV(stateLog()));
  ok(s3b.off === offHold && s3b.holdPaused === true && s3b.sel === prefixToken,
    'while holdPaused, extra pull neither advances off nor alters selection', JSON.stringify({offBefore:offHold, offAfter:s3b.off, holdPaused:s3b.holdPaused}));

  /* 清除选区: selectionchange -> 延迟裁剪到 600000, 解除 holdPaused; 手动拉取从原 off 恢复. */
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); return 1; })()');
  await sleep(350);
  const s4 = JSON.parse(await EV(stateLog()));
  ok(s4.holdTrim === false && s4.holdPaused === false && s4.len === 600000 && s4.preLen === 600000,
    'clearing selection releases hold flags and trims buffer/DOM to 600000', JSON.stringify({len:s4.len, preLen:s4.preLen, holdTrim:s4.holdTrim, holdPaused:s4.holdPaused}));
  ok(s4.samePre === true && s4.sc === 0, 'delayed trim keeps pre node and selection cleared', JSON.stringify({samePre:s4.samePre, sc:s4.sc}));
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const s5 = JSON.parse(await EV(stateLog()));
  ok(s5.off > offHold && s5.len > 600000 && s5.len === s5.preLen && s5.holdPaused === false,
    'pull resumes from the unadvanced offset after selection clears', JSON.stringify({offWas:offHold, offNow:s5.off, len:s5.len, preLen:s5.preLen}));

  /* 选区在保留尾部: 裁剪应执行且选区保留. 选择最后一段已落地块里的内部 token (不含行尾换行). */
  let tailTokenInBuf = '';
  for (let i = tailTok.length - 1; i >= 0; i--) {
    if (await EV(`(SP.log.text||'').indexOf(${JSON.stringify(tailTok[i] + ' tail-token')}) >= 0`)) { tailTokenInBuf = tailTok[i]; break; }
  }
  ok(tailTokenInBuf !== '', 'found a tail token in current buffer', tailTokenInBuf);
  const selTail = JSON.parse(await EV(SELECT_JS('spLogText', tailTokenInBuf + ' tail-token')));
  const tailBefore = selTail.text;
  const lenBeforeTail = s5.len;
  const tNext = RUN + '_T_TAIL_NEXT';
  fs.appendFileSync(outFile, bulkLog(220 * 1024, 'CTAIL', null, tNext), 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const s6 = JSON.parse(await EV(stateLog()));
  ok(s6.len === 600000 && s6.preLen === 600000 && s6.holdTrim === false,
    'selection in retained tail allows trim and keeps buffer at 600000', JSON.stringify({len:s6.len, preLen:s6.preLen, holdTrim:s6.holdTrim}));
  ok(s6.sel === tailBefore && s6.sc === 1 && s6.sel.length > 0 && s6.samePre === true,
    'tail selection text survives prefix trim', JSON.stringify({before:tailBefore, after:s6.sel, sc:s6.sc}));
  ok(lenBeforeTail + 200000 < 900000 ? s6.len === 600000 : true, 'sanity: trim actually happened on this round', JSON.stringify({before:lenBeforeTail, after:s6.len}));
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); return 1; })()');
  await sleep(200);

  /* ---------------- 3. 轮转: 选区存在时延迟整体重建 ---------------- */
  console.log('\n== 3. 轮转 (rotated) 选区存在时延迟重建, 清除后应用 ==');
  const oldErr = '[' + '2026-12-21 19:10:00' + '] ' + RUN + '_ROT_OLD\n' + smallLog(RUN + '_ERR_OLD');
  const markerOld = RUN + '_ROT_OLD';
  const markerNew = RUN + '_ROT_NEW';
  const markerNew2 = RUN + '_ROT_NEXT';
  fs.writeFileSync(errFile, oldErr, 'utf8');
  const rErr = JSON.parse(await EV(`(async function(){
    SP.log.src='err'; SP.log.text=''; SP.log.off=0; SP.log.busy=false; SP.log.follow=false;
    SP.log.holdTrim=false; SP.log.holdPaused=false; SP.log.pendingText=null; SP.log.pendingView=null;
    spRenderLog(); await spLogPull(true);
    var pre=document.getElementById('spLogText');
    window.__lselPre=pre; window.__lselFirst=pre.firstChild;
    return JSON.stringify({len:SP.log.text.length, off:SP.log.off, preLen:pre.textContent.length});
  })()`));
  const selOld = JSON.parse(await EV(SELECT_JS('spLogText', markerOld)));
  ok(rErr.len > 0 && selOld.rangeCount === 1 && selOld.text === markerOld, 'err log loaded and old marker selected', JSON.stringify({err:rErr, sel:selOld}));
  const newErr = '[' + '2026-12-21 19:10:05' + '] ' + RUN + '_ROT_NEW line-one\n'
    + '[' + '2026-12-21 19:10:06' + '] ' + RUN + '_ROT_NEW line-two\n';
  fs.writeFileSync(errFile, newErr, 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const rot1 = JSON.parse(await EV(stateLog()));
  ok(rot1.samePre === true && rot1.sameFirst === true && rot1.sel === markerOld && rot1.sc === 1,
    'rotated response with selection keeps old DOM and selection', JSON.stringify({samePre:rot1.samePre, sameFirst:rot1.sameFirst, sel:rot1.sel}));
  ok(rot1.pending !== null && rot1.pending > 0 && rot1.preLen === rErr.preLen,
    'rotated response is saved as pendingText until selection clears', JSON.stringify({pending:rot1.pending, preLen:rot1.preLen}));
  await EV('(function(){ var s=window.getSelection(); if(s) s.removeAllRanges(); return 1; })()');
  await sleep(350);
  const rot2 = JSON.parse(await EV(stateLog()));
  const rot2txt = JSON.parse(await EV(`(function(){ var p=document.getElementById('spLogText');
    return JSON.stringify({txt:p?p.textContent:'', pending:SP.log.pendingText, len:SP.log.text.length}); })()`));
  ok(rot2.pending === null && rot2.len === rot2.preLen && rot2txt.txt.indexOf(markerNew) >= 0 && rot2txt.txt.indexOf(markerOld) < 0,
    'clearing selection applies pending rotated text without mixing old content', JSON.stringify({pending:rot2.pending, len:rot2.len, preLen:rot2.preLen, hasNew:rot2txt.txt.indexOf(markerNew)>=0, hasOld:rot2txt.txt.indexOf(markerOld)>=0}));
  /* 无选区时 rotated 立即重建. */
  fs.writeFileSync(errFile, '[' + '2026-12-21 19:10:09' + '] ' + markerNew2 + ' only-new-2\n', 'utf8');
  await EV('(async function(){ await spLogPull(false); return 1; })()');
  const rot3 = JSON.parse(await EV(stateLog()));
  const rot3txt = await EV(`(function(){ var p=document.getElementById('spLogText'); return p?p.textContent:''; })()`);
  ok(rot3.len === rot3.preLen && rot3txt.indexOf(markerNew2) >= 0 && rot3txt.indexOf(markerNew) < 0 && rot3.pending === null,
    'rotated response without selection replaces buffer and DOM immediately', JSON.stringify({len:rot3.len, preLen:rot3.preLen, hasNew2:rot3txt.indexOf(markerNew2)>=0}));

  /* ---------------- 4. 管理审计: 增量追加 + spRenderAdmin 局部更新 ---------------- */
  console.log('\n== 4. 管理审计增量追加与 spRenderAdmin 选区保持 ==');
  const markerAuditA = RUN + '_AUDIT_A';
  const markerAuditB = RUN + '_AUDIT_B';
  const auditLines = [];
  for (let i = 0; i < 80; i++) {
    auditLines.push(JSON.stringify({ ts: new Date(Date.now() - i * 1000).toISOString(), via: 'local', action: 'probe.audit',
      target: i === 30 ? markerAuditA : ('line-' + i), ok: true }));
  }
  fs.writeFileSync(auditFile, auditLines.join('\n') + '\n', 'utf8');
  await EV(`(async function(){ spApplySec('admin'); spShowSec('admin'); await new Promise(function(r){ setTimeout(r, 900); }); spAuditStop(); return 1; })()`);
  const audState = JSON.parse(await EV(`(async function(){
    if (window.getSelection) window.getSelection().removeAllRanges();
    SP.audit.text=''; SP.audit.off=0; SP.audit.busy=false; SP.audit.follow=false;
    SP.audit.holdTrim=false; SP.audit.holdPaused=false; SP.audit.pendingText=null; SP.audit.pendingView=null;
    spRenderAudit(); await spAuditPull(true);
    var pre=document.getElementById('spAuditText');
    window.__auditPre=pre; window.__auditFirst=pre?pre.firstChild:null;
    return JSON.stringify({len:SP.audit.text.length, preLen:pre?(pre.textContent||'').length:-1, hasPre:!!pre});
  })()`));
  ok(audState.hasPre && audState.len > 500 && audState.len === audState.preLen, 'audit text loaded from temp admin-audit.log', JSON.stringify(audState));
  const selAud = JSON.parse(await EV(SELECT_JS('spAuditText', markerAuditA)));
  ok(selAud.rangeCount === 1 && selAud.text === markerAuditA, 'audit marker selected', JSON.stringify(selAud));
  fs.appendFileSync(auditFile, [
    JSON.stringify({ ts: new Date().toISOString(), via: 'local', action: 'probe.audit', target: markerAuditB + '_1', ok: true }),
    JSON.stringify({ ts: new Date().toISOString(), via: 'local', action: 'probe.audit', target: markerAuditB + '_2', ok: true }),
  ].join('\n') + '\n', 'utf8');
  await EV('(async function(){ await spAuditPull(false); return 1; })()');
  const aud1 = JSON.parse(await EV(stateAudit()));
  ok(aud1.samePre && aud1.sameFirst, 'audit append keeps pre node and first text node', JSON.stringify({samePre:aud1.samePre, sameFirst:aud1.sameFirst}));
  ok(aud1.hasB && aud1.sel === markerAuditA && aud1.sc >= 1 && aud1.len === aud1.preLen,
    'audit append preserves selection and keeps buffer/DOM equal', JSON.stringify({hasB:aud1.hasB, sel:aud1.sel, sc:aud1.sc, len:aud1.len, preLen:aud1.preLen}));
  const adminSame = JSON.parse(await EV(`(function(){
    var before = document.getElementById('spAuditText');
    var selBefore = window.getSelection() ? window.getSelection().toString() : '';
    var oldSess = SP.sess; var now = Date.now();
    SP.sess = [{ sid:'probe-sid-audit', user:'audit-render-probe', role:'admin', ip:'127.0.0.1', ua:'Mozilla/5.0 Probe',
      created: now - 5000, last: now - 1000, idleUntil: now + 600000, expiresAt: now + 3600000, self:false }];
    spRenderAdmin();
    var updated = !!(before && document.getElementById('spAdminBody').textContent.indexOf('audit-render-probe') >= 0);
    SP.sess = oldSess; spRenderAdmin();
    var after = document.getElementById('spAuditText');
    var s = window.getSelection();
    return JSON.stringify({ samePre: !!after && after === before, updated: updated,
      selBefore: selBefore, selAfter: s ? s.toString() : '', sc: s ? s.rangeCount : 0 });
  })()`));
  ok(adminSame.updated === true && adminSame.samePre === true && adminSame.selAfter === markerAuditA && adminSame.sc >= 1,
    'spRenderAdmin updates panels while keeping audit pre node and selection', JSON.stringify(adminSame));

  const errs = JSON.parse(await EV('JSON.stringify(window.__errs || [])'));
  ok(errs.length === 0, 'no uncaught page errors', JSON.stringify(errs));
} catch (e) {
  fail++;
  console.log('  XX  exception: ' + (e && e.stack ? e.stack : e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  killTree(chrome);
  killTree(server);
  await sleep(400);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
