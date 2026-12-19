/* Q-08 管理审计写入失败告警条 UI 回归 (T-20261218-09).
   目标:
     1) 真实服务端注入审计 append 失败后, /api/admin/audit 的 audit 健康驱动
        SP.audit.health 与 #spAuditHealth 告警条; missing 响应也要显示.
     2) 告警条含 lastError 与待重试 pending; 恢复后隐藏 (即使 lastError 仍保留).
     3) 增量拉取更新告警条时不重建 #spAuditText, 不重置 off, 保持选区/滚动;
        全屏重画后告警条仍在, 全屏态增量更新保持全屏类/pre 节点/滚动/选区.
     4) 判据边界: ok=true 但 pending>0, 或 lastError 未恢复, 仍显示.
   全程临时目录, 本机 127.0.0.1 免密, 不写真实配置/日志, 不使用账号凭据.
   用法: node test/q08auditui.mjs   (Q08UI_PORT / Q08UI_CDP 可覆盖)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q08auditui.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.Q08UI_PORT || 8963);
const CDP_PORT = Number(process.env.Q08UI_CDP || 9371);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 360) : '')); }
};

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q08ui-'));
const instDir = path.join(tmp, 'inst');
const dataDir = path.join(instDir, 'data');
const cacheDir = path.join(instDir, 'cache');
const localDir = path.join(instDir, 'localappdata');
for (const d of [dataDir, cacheDir, localDir]) fs.mkdirSync(d, { recursive: true });
const marker = path.join(instDir, 'fail-append');
const auditFile = path.join(instDir, 'admin-audit.log');

const preSrc = [
  "const fs = require('fs');",
  "const oa = fs.appendFileSync;",
  "fs.appendFileSync = function (p, ...rest) {",
  "  if (String(p).endsWith('admin-audit.log') && process.env.Q08_FAIL_APPEND && fs.existsSync(process.env.Q08_FAIL_APPEND)) {",
  "    const e = new Error('injected audit append failure'); e.code = 'EIO'; throw e;",
  "  }",
  "  return oa.call(fs, p, ...rest);",
  "};",
  "",
].join('\n');
const pre = path.join(tmp, 'preload-q08ui.cjs');
fs.writeFileSync(pre, preSrc, 'utf8');

function req(method, pathname, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const hs = { Host: `127.0.0.1:${PORT}`, 'Sec-Fetch-Site': 'same-origin' };
  if (payload) { hs['Content-Type'] = 'application/json'; hs['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers: hs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) r.write(payload);
    r.end();
  });
}
async function waitUp(ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await req('GET', '/api/stats'); if (r.status === 200) return true; } catch (_) {}
    await sleep(200);
  }
  return false;
}
async function adminWrite() {
  const r = await req('POST', '/api/thumbcache', { action: 'cap', capMode: 'unlimited' });
  await sleep(350);
  return r;
}

let server = null, chrome = null, ws = null, profile = null;
let cmd = null, EV = null;
try {
  const outFd = fs.openSync(path.join(instDir, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(instDir, 'server.err.log'), 'a');
  server = spawn(process.execPath, ['--require', pre, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: instDir,
      LOCALAPPDATA: localDir, BROWSE_ROOT: instDir,
      SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      Q08_FAIL_APPEND: marker,
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  if (!(await waitUp())) {
    let out = '';
    try { out = fs.readFileSync(path.join(instDir, 'server.out.log'), 'utf8').slice(-800); } catch (_) {}
    throw new Error('服务没起来: ' + out);
  }

  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lsq08ui-'));
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--window-size=1313,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); return; }
  });
  cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };
  const pullAudit = async () => { await EV('spAuditPull(false)'); await sleep(150); };

  console.log('\n[A] 无审计文件 + 写入失败: missing 响应携带 audit 健康也显示告警条');
  fs.writeFileSync(marker, '1');
  let r = await adminWrite();
  ok(r.status === 500 && r.json && r.json.code === 'audit-failed', '故障注入下管理写请求返回 500 audit-failed (严格审计)', r.status + ' ' + String(r.text || '').slice(0, 120));
  ok(!fs.existsSync(auditFile), '写入失败时审计文件尚未创建 (missing 分支真实存在)');
  const stats0 = await req('GET', '/api/stats');
  ok(stats0.json && stats0.json.audit && stats0.json.audit.ok === false
    && stats0.json.audit.pending >= 1 && /injected audit append failure/.test(stats0.json.audit.lastError || ''),
    '/api/stats 真实 audit 健康为失败且含 lastError/pending', JSON.stringify(stats0.json && stats0.json.audit));

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2400);
  await EV('openSetPage(document.body)');
  await sleep(900);
  ok((await EV('SP.admin === true')) === true, '本机 127.0.0.1 页面为管理员态');
  await EV("spShowSec('admin')");
  await sleep(1600);
  const a1 = JSON.parse(await EV(`(function(){
    var hb=document.getElementById('spAuditHealth'), pre=document.getElementById('spAuditText');
    return JSON.stringify({health:SP.audit.health, hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'',
      preTxt:pre?pre.textContent.slice(0,40):'', hasPre:!!pre});
  })()`) || '{}');
  ok(a1.health && a1.health.ok === false && a1.health.pending >= 1
    && /injected audit append failure/.test(a1.health.lastError || ''),
    'SP.audit.health 来自真实 /api/admin/audit 响应 (失败, 含 lastError/pending)', JSON.stringify(a1.health));
  ok(a1.hidden === false && a1.htxt.indexOf('管理审计写入失败') >= 0
    && a1.htxt.indexOf('injected audit append failure') >= 0
    && a1.htxt.indexOf('待重试') >= 0 && a1.htxt.indexOf('条') >= 0,
    'missing 响应下仍显示告警条 (含 lastError 与待重试 pending)', a1.htxt);
  ok(a1.hasPre && a1.preTxt.indexOf('暂无审计记录') >= 0, '审计文本区保持 missing 文案', a1.preTxt);

  console.log('\n[B] 恢复: 移除故障后写入成功, 告警条隐藏 (lastError 保留但已恢复)');
  fs.unlinkSync(marker);
  r = await adminWrite();
  ok(r.status === 200, '移除故障后管理写请求 200', r.status);
  await sleep(300);
  await pullAudit();
  const b1 = JSON.parse(await EV(`(function(){
    var hb=document.getElementById('spAuditHealth'), pre=document.getElementById('spAuditText');
    return JSON.stringify({health:SP.audit.health, hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'',
      preTxt:pre?pre.textContent.slice(0,80):'', preLen:pre?(pre.textContent||'').length:0});
  })()`) || '{}');
  ok(b1.health && b1.health.ok === true && b1.health.pending === 0
    && b1.health.recoveredAt >= b1.health.lastFailAt && !!b1.health.lastError,
    '恢复后 SP.audit.health.ok=true, pending=0, lastError 保留且 recoveredAt>=lastFailAt', JSON.stringify(b1.health));
  ok(b1.hidden === true && b1.htxt === '', '恢复后告警条隐藏且内容清空', JSON.stringify([b1.hidden, b1.htxt]));
  ok(b1.preLen > 0 && b1.preTxt.indexOf('暂无审计记录') < 0, '审计文本区已读到真实记录', b1.preTxt);

  console.log('\n[C] 有内容后再次失败: 增量拉取更新告警条, 保持 pre 节点/选区/滚动/offset');
  const seed = [];
  for (let i = 0; i < 160; i++) {
    seed.push(JSON.stringify({ ts: new Date(Date.now() - i * 1000).toISOString(), action: 'config', ok: true, status: 200 }));
  }
  fs.appendFileSync(auditFile, seed.join('\n') + '\n');
  await pullAudit();
  const c0 = JSON.parse(await EV(`(function(){
    var pre=document.getElementById('spAuditText');
    SP.audit.follow=false;
    pre.scrollTop=120;
    window.__q08Pre=pre;
    var tn=pre.firstChild, rng=document.createRange();
    rng.setStart(tn,0); rng.setEnd(tn,Math.min(8,tn.length));
    var sel=getSelection(); sel.removeAllRanges(); sel.addRange(rng);
    return JSON.stringify({off:SP.audit.off, len:(pre.textContent||'').length,
      sh:pre.scrollHeight, ch:pre.clientHeight, top:pre.scrollTop,
      sel:sel.rangeCount, selTxt:sel.toString().slice(0,8)});
  })()`) || '{}');
  ok(c0.sh > c0.ch + 50, '审计文本区已可滚动 (阳性对照)', JSON.stringify([c0.sh, c0.ch, c0.len]));
  fs.writeFileSync(marker, '1');
  r = await adminWrite();
  ok(r.status === 500 && r.json && r.json.code === 'audit-failed', '再次故障注入下管理写请求 500 audit-failed', r.status + ' ' + String(r.text || '').slice(0, 120));
  await pullAudit();
  const c1 = JSON.parse(await EV(`(function(){
    var pre=document.getElementById('spAuditText'), hb=document.getElementById('spAuditHealth'), sel=getSelection();
    return JSON.stringify({health:SP.audit.health, hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'',
      samePre:pre===window.__q08Pre, top:pre.scrollTop, sel:sel.rangeCount, selTxt:sel.toString().slice(0,8),
      off:SP.audit.off, big:document.getElementById('setPage').classList.contains('auditbig'),
      follow:SP.audit.follow});
  })()`) || '{}');
  ok(c1.health && c1.health.ok === false && c1.health.pending >= 1,
    '增量响应把失败健康写入 SP.audit.health', JSON.stringify(c1.health));
  ok(c1.hidden === false && c1.htxt.indexOf('injected audit append failure') >= 0
    && c1.htxt.indexOf('待重试') >= 0,
    '增量拉取后告警条可见且含 lastError/pending', c1.htxt);
  ok(c1.samePre === true, '增量更新告警条不重建 #spAuditText 节点');
  ok(Math.abs(c1.top - c0.top) <= 1 && c1.off >= c0.off && c1.off > 0,
    '增量 offset 推进且滚动位置保持', JSON.stringify({ top0: c0.top, top1: c1.top, off0: c0.off, off1: c1.off }));
  ok(c1.sel >= 1 && c1.selTxt.length > 0, '告警条更新后原选区仍保留', JSON.stringify([c1.sel, c1.selTxt]));

  console.log('\n[D] 全屏态: 重画回填告警条, 增量更新不破坏全屏/pre/滚动/选区');
  await EV(`document.querySelector('#spAuditBox [data-a="au-big"]').click()`);
  await sleep(500);
  const d0 = JSON.parse(await EV(`(function(){
    var pre=document.getElementById('spAuditText'), hb=document.getElementById('spAuditHealth');
    var r=hb?hb.getBoundingClientRect():null;
    pre.scrollTop=60;
    window.__q08Pre=pre;
    var tn=pre.firstChild, rng=document.createRange();
    rng.setStart(tn,0); rng.setEnd(tn,Math.min(8,tn.length));
    var sel=getSelection(); sel.removeAllRanges(); sel.addRange(rng);
    return JSON.stringify({big:document.getElementById('setPage').classList.contains('auditbig'),
      hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'', hbH:r?Math.round(r.height):0,
      top:pre.scrollTop, sel:sel.rangeCount});
  })()`) || '{}');
  ok(d0.big === true && d0.hidden === false && d0.htxt.indexOf('管理审计写入失败') >= 0 && d0.hbH > 0,
    '全屏重画后告警条仍可见', JSON.stringify(d0));
  r = await adminWrite();
  ok(r.status === 500 && r.json && r.json.code === 'audit-failed', '全屏态下故障注入写请求 500 audit-failed', r.status + ' ' + String(r.text || '').slice(0, 120));
  await pullAudit();
  const d1 = JSON.parse(await EV(`(function(){
    var pre=document.getElementById('spAuditText'), hb=document.getElementById('spAuditHealth'), sel=getSelection();
    return JSON.stringify({big:document.getElementById('setPage').classList.contains('auditbig'),
      hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'', samePre:pre===window.__q08Pre,
      top:pre.scrollTop, sel:sel.rangeCount, selTxt:sel.toString().slice(0,8)});
  })()`) || '{}');
  ok(d1.big === true && d1.hidden === false && d1.htxt.indexOf('injected audit append failure') >= 0,
    '全屏态增量更新后告警条仍可见', JSON.stringify(d1));
  ok(d1.samePre === true && Math.abs(d1.top - d0.top) <= 1 && d1.sel >= 1 && d1.selTxt.length > 0,
    '全屏态增量更新保持 pre 节点/滚动/选区', JSON.stringify(d1));
  await EV(`(function(){var b=document.querySelector('#spAuditBox .lg-exit'); if(b) b.click();})()`);
  await sleep(500);
  const d2 = JSON.parse(await EV(`(function(){
    var hb=document.getElementById('spAuditHealth'), r=hb?hb.getBoundingClientRect():null;
    return JSON.stringify({big:document.getElementById('setPage').classList.contains('auditbig'),
      hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'', hbH:r?Math.round(r.height):0});
  })()`) || '{}');
  ok(d2.big === false && d2.hidden === false && d2.htxt.indexOf('injected audit append failure') >= 0 && d2.hbH > 0,
    '退出全屏后告警条仍在', JSON.stringify(d2));

  console.log('\n[E] 告警条判据边界 (状态单测)');
  const e = JSON.parse(await EV(`(function(){
    var out={}, save=SP.audit.health;
    function probe(h){ SP.audit.health=h; spAuditHealthSync(); var el=document.getElementById('spAuditHealth');
      return {hidden:el.hidden, txt:el.textContent}; }
    out.pendingOnly=probe({ok:true,pending:2,writesOk:1,writeFails:0,lastError:'',lastFailAt:0,recoveredAt:0});
    out.lastErrNoRecover=probe({ok:true,pending:0,writesOk:1,writeFails:1,lastError:'disk gone',lastFailAt:100,recoveredAt:0});
    out.recovered=probe({ok:true,pending:0,writesOk:2,writeFails:1,lastError:'disk gone',lastFailAt:100,recoveredAt:200});
    SP.audit.health=save; spAuditHealthSync();
    return JSON.stringify(out);
  })()`) || '{}');
  ok(e.pendingOnly && e.pendingOnly.hidden === false && e.pendingOnly.txt.indexOf('待重试 2 条') >= 0,
    '判据: ok=true 但 pending>0 仍显示告警条', JSON.stringify(e.pendingOnly));
  ok(e.lastErrNoRecover && e.lastErrNoRecover.hidden === false && e.lastErrNoRecover.txt.indexOf('disk gone') >= 0,
    '判据: lastError 且未恢复 (recoveredAt=0) 仍显示告警条', JSON.stringify(e.lastErrNoRecover));
  ok(e.recovered && e.recovered.hidden === true && e.recovered.txt === '',
    '判据: lastError 但 recoveredAt>=lastFailAt 时隐藏', JSON.stringify(e.recovered));

  console.log('\n[F] 最终恢复: 告警条隐藏且审计文本继续可用');
  fs.unlinkSync(marker);
  r = await adminWrite();
  ok(r.status === 200, '最终恢复写请求 200', r.status);
  await sleep(300);
  await pullAudit();
  const f = JSON.parse(await EV(`(function(){
    var hb=document.getElementById('spAuditHealth'), pre=document.getElementById('spAuditText');
    return JSON.stringify({health:SP.audit.health, hidden:hb?hb.hidden:null, htxt:hb?hb.textContent:'',
      preLen:pre?(pre.textContent||'').length:0, off:SP.audit.off, big:document.getElementById('setPage').classList.contains('auditbig')});
  })()`) || '{}');
  ok(f.health && f.health.ok === true && f.health.pending === 0, '最终恢复健康 ok=true, pending=0', JSON.stringify(f.health));
  ok(f.hidden === true && f.htxt === '' && f.preLen > 0 && f.off > 0 && f.big === false,
    '最终恢复后告警条隐藏, 审计文本与 offset 正常', JSON.stringify(f));
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + (e && e.stack ? e.stack : e));
} finally {
  try { ws && ws.close(); } catch (_) {}
  try { chrome && chrome.kill(); } catch (_) {}
  try { server && server.kill(); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {} }
  console.log('\nq08auditui: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
  process.exit(fail ? 1 : 0);
}
