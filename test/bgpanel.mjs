/* T-20261228-06 / 07 / 08: bottom completion dock, #bgChip collapse geometry and the
   background-task panel. Starts a temporary server (temp data/cache/logs, temp BROWSE_ROOT)
   and drives headless Chrome through CDP. The page's fetch is wrapped in the test only:
   /api/play/jobs, /api/play/done and /api/play/cancel answer from localStorage fixtures so
   job/event states are deterministic without running ffmpeg. Everything else is real.
   Usage: node test/bgpanel.mjs */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: manual suite (node test/bgpanel.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.BGPANEL_PORT || 8971);
const CDP_PORT = Number(process.env.BGPANEL_CDP_PORT || 9391);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
if (!CHROME) { console.log('Chrome not found, set CHROME_PATH'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ck(cond, label, extra) {
  if (cond) { pass++; console.log('  OK   ' + label + (extra !== undefined ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL ' + label + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-bgpanel-'));
const MEDIA = path.join(tmp, 'media');
fs.mkdirSync(MEDIA, { recursive: true });
for (const n of ['A', 'B', 'C', 'D', 'E']) fs.writeFileSync(path.join(MEDIA, n + '.mkv'), 'x');

let child = null, chrome = null, ws = null, profile = null, id = 0;
const pend = new Map();
const pageErrors = [];
const consoleErrors = [];
function cmd(method, params) {
  return new Promise((res, rej) => {
    const i = ++id;
    pend.set(i, { res, rej });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (e) { pend.delete(i); rej(e); }
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000);
  });
}
async function EV(expr, awaitPromise = true) {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error('page eval: ' + ((d.exception && d.exception.description) || d.text));
  }
  return r.result ? r.result.value : undefined;
}
function send(method, params) { return cmd(method, params); }
async function waitFor(expr, timeout = 8000, interval = 50) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if ((await EV(expr)) === true) return true; } catch (_) {}
    await sleep(interval);
  }
  return false;
}

const INIT_SCRIPT = `(function(){
  function read(k){ try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (_) { return []; } }
  function write(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
  window.__bgTest = {
    jobs: function(){ return read('ls-bgpanel-jobs'); },
    setJobs: function(v){ write('ls-bgpanel-jobs', v); },
    done: function(){ return read('ls-bgpanel-done'); },
    setDone: function(v){ write('ls-bgpanel-done', v); },
    acks: function(){ return read('ls-bgpanel-acks'); },
    opened: function(){ return read('ls-bgpanel-opened'); },
    cancels: function(){ return read('ls-bgpanel-cancels'); },
    pushOpened: function(rel){ write('ls-bgpanel-opened', read('ls-bgpanel-opened').concat([rel])); },
    clearLog: function(){ ['ls-bgpanel-acks','ls-bgpanel-opened','ls-bgpanel-cancels'].forEach(function(k){ localStorage.removeItem(k); }); },
    reset: function(){ ['ls-bgpanel-jobs','ls-bgpanel-done','ls-bgpanel-acks','ls-bgpanel-opened','ls-bgpanel-cancels'].forEach(function(k){ localStorage.removeItem(k); }); }
  };
  var origFetch = window.fetch.bind(window);
  window.fetch = function(input, init){
    var url = typeof input === 'string' ? input : ((input && input.url) || '');
    var u = null; try { u = new URL(url, location.href); } catch (_) {}
    function json(obj){ return Promise.resolve(new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } })); }
    if (u && u.pathname === '/api/play/jobs') {
      var jobs = read('ls-bgpanel-jobs');
      var q = 0, a = 0;
      jobs.forEach(function(j){ if (j.queued) q++; else a++; });
      return json({ jobs: jobs, queue: q, active: a, max: 2, now: Date.now() });
    }
    if (u && u.pathname === '/api/play/done') {
      if (u.searchParams.get('ack') === '1') {
        var rel = u.searchParams.get('rel') || '';
        var tk = u.searchParams.get('taskKey') || '';
        write('ls-bgpanel-acks', read('ls-bgpanel-acks').concat([rel]));
        write('ls-bgpanel-done', read('ls-bgpanel-done').filter(function(e){
          return tk ? ((e.taskKey || e.rel) !== tk) : (e.rel !== rel);
        }));
        return json({ ok: true, now: Date.now() });
      }
      return json({ events: read('ls-bgpanel-done'), now: Date.now() });
    }
    if (u && u.pathname === '/api/play/cancel') {
      var crel = u.searchParams.get('rel') || '';
      var ctk = u.searchParams.get('taskKey') || '';
      var job = read('ls-bgpanel-jobs').filter(function(j){
        return ctk ? ((j.taskKey || j.rel) === ctk) : (j.rel === crel);
      })[0] || null;
      write('ls-bgpanel-cancels', read('ls-bgpanel-cancels').concat([crel]));
      write('ls-bgpanel-jobs', read('ls-bgpanel-jobs').filter(function(j){
        return ctk ? ((j.taskKey || j.rel) !== ctk) : (j.rel !== crel);
      }));
      return json({ ok: true, stopped: true, cancelled: true, kind: job ? job.kind : '', rel: crel, taskKey: ctk });
    }
    return origFetch(input, init);
  };
})();`;

/* T-20261229-01: kind comes from the server job record. Queued/preparing jobs still have
   tier null; the old fixtures put tier 0 there and masked the wrong "remux" fallback. */
const J1 = { rel: 'media/A.mkv', kind: 'remux', tier: 0, stage: 'remux', pct: 82, speed: '12.3x', seconds: 9, idleSec: 0, watching: false, queued: false, audioIdx: 0 };
const J2 = { rel: 'media/B.mkv', kind: 'transcode', tier: null, stage: '', pct: null, speed: '', seconds: 0, idleSec: 0, watching: false, queued: true, audioIdx: 0 };
const J3 = { rel: 'media/C.mkv', kind: 'transcode', tier: 2, stage: 'encode', pct: 35, speed: '1.8x', seconds: 4, idleSec: 0, watching: false, queued: false, audioIdx: 0 };
const J4 = { rel: 'media/D.mkv', kind: 'transcode', tier: null, stage: '', pct: null, speed: '', seconds: 0, idleSec: 0, watching: false, queued: false, audioIdx: 0 };
const J5 = { rel: 'media/E.mkv', kind: '', tier: null, stage: '', pct: null, speed: '', seconds: 0, idleSec: 0, watching: false, queued: true, audioIdx: 0 };
const DONE_NAMES = { A: '海边日落.mkv', B: '城市夜景.mov', C: '山间清晨.mkv', D: '星际远航.mkv', E: '森林晨雾.mkv' };
const DN = (letter, at) => ({ rel: 'media/' + letter + '.mkv', name: DONE_NAMES[letter], at: at });

const M = (sel) => EV(`(function(){ var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; var r=el.getBoundingClientRect(); var de=document.documentElement; return { w:Math.round(r.width*10)/10, h:Math.round(r.height*10)/10, left:Math.round((r.left-de.clientLeft)*10)/10, right:Math.round((de.clientWidth-r.right)*10)/10, bottom:Math.round((de.clientHeight-r.bottom)*10)/10, L:r.left, R:r.right, T:r.top, B:r.bottom }; })()`);
async function viewport(w, h, mobile) {
  await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  await EV('window.dispatchEvent(new Event("resize")); 1');
  await sleep(180);
}
async function boot() {
  const ok = await waitFor('!!(document.readyState === "complete" && typeof renderBgChip === "function" && typeof pollBgJobs === "function" && typeof checkPlayDone === "function" && typeof state !== "undefined" && !!(state && state.cfg) && window.__bgTest)', 20000);
  if (!ok) {
    const diag = await EV('(function(){ return { ready: document.readyState, r: typeof renderBgChip, p: typeof pollBgJobs, c: typeof checkPlayDone, s: typeof state, cfg: !!(state && state.cfg), t: !!window.__bgTest }; })()');
    throw new Error('page not booted: ' + JSON.stringify(diag) + ' pageErrors=' + JSON.stringify(pageErrors.slice(0, 2)) + ' console=' + JSON.stringify(consoleErrors.slice(0, 2)));
  }
  await EV('(function(){ window.openRel = function(rel){ window.__bgTest.pushOpened(rel); return Promise.resolve(); }; return true; })()');
  await EV('(function(){ load("media"); return true; })()');
  const listed = await waitFor('!!(state.items && state.items.some(function(x){ return x.rel === "media/A.mkv"; }) && document.querySelectorAll("#main .card").length >= 5)', 12000);
  if (!listed) throw new Error('media folder did not list A..E');
  await sleep(120);
}
async function setJobs(list) {
  await EV('window.__bgTest.setJobs(' + JSON.stringify(list) + '); 1');
  await EV('(function(){ return Promise.resolve(pollBgJobs()).then(function(){ return true; }); })()');
  await sleep(120);
  await waitFor('document.querySelectorAll("#bgChip .bgp-row").length === ' + list.length + ' || (document.getElementById("bgChip") && ' + list.length + ' === 0)', 4000);
  await sleep(120);
}
async function setDone(list) {
  await EV('window.__bgTest.setDone(' + JSON.stringify(list) + '); 1');
  await EV('(function(){ return Promise.resolve(checkPlayDone()).then(function(){ return true; }); })()');
  await sleep(160);
}
async function clickSel(sel) {
  const q = JSON.stringify(sel);
  await EV('(function(){ var el=document.querySelector(' + q + '); if(!el) throw new Error("missing selector"); el.click(); return true; })()');
  await sleep(140);
}
async function checkSel(sel) {
  return EV('(function(){ var el=document.querySelector(' + JSON.stringify(sel) + '); return !!(el && el.checked); })()');
}
async function setToggle(id, want) {
  await EV('(function(){ var el=document.getElementById(' + JSON.stringify(id) + '); if (!el) return false; if (el.checked !== ' + JSON.stringify(want) + ') el.click(); return true; })()');
  await sleep(80);
}
const ROWS = () => EV(`(function(){
  return Array.prototype.map.call(document.querySelectorAll('#bgChip .bgp-row'), function(r){
    var st = r.querySelector('.bgp-stat'), tr = r.querySelector('.bgp-track'), sp = r.querySelector('.bgp-speed');
    var ob = r.querySelector('button[data-act="open"]'), cb = r.querySelector('button[data-act="cancel"]');
    return { rel: r.getAttribute('data-rel'), cls: r.className, rowH: Math.round(r.getBoundingClientRect().height * 10) / 10,
      statText: st.innerText, statW: Math.round(st.getBoundingClientRect().width * 10) / 10, statSW: st.scrollWidth, statCW: st.clientWidth,
      statColor: getComputedStyle(st).color, speedDisplay: sp ? getComputedStyle(sp).display : null,
      trackW: Math.round(tr.getBoundingClientRect().width * 10) / 10, fillW: Math.round(r.querySelector('.bgp-fill').getBoundingClientRect().width * 10) / 10,
      openDisabled: !!ob.disabled, openAria: ob.getAttribute('aria-disabled'), openTitle: ob.title, openW: Math.round(ob.getBoundingClientRect().width), openH: Math.round(ob.getBoundingClientRect().height),
      cancelDisabled: !!cb.disabled, cancelW: Math.round(cb.getBoundingClientRect().width), cancelH: Math.round(cb.getBoundingClientRect().height),
      name: r.querySelector('.bgp-name').textContent, kind: r.querySelector('.bgp-kind').textContent };
  });
})()`);
const BADGE = (rel) => EV(`(function(){
  var items = state.items || [];
  var idx = items.findIndex(function(x){ return x.rel === ${JSON.stringify(rel)}; });
  if (idx < 0) return null;
  var card = document.querySelector('#vgridcards [data-i="' + idx + '"], #vlistrows [data-i="' + idx + '"]');
  var b = card ? card.querySelector('.jbadge') : null;
  if (!b) return { text: '', k: '', p: '', cls: '' };
  return { text: b.textContent, k: (b.querySelector('.jb-k') || {}).textContent || '', p: (b.querySelector('.jb-p') || {}).textContent || '', cls: b.className };
})()`);
const LIST = () => EV(`(function(){
  var l = document.getElementById('bgpList'), f = document.getElementById('bgpFade');
  return { clientH: l.clientHeight, scrollH: l.scrollHeight, scrollTop: l.scrollTop, scrollW: l.scrollWidth, clientW: l.clientWidth,
    fadeDisplay: getComputedStyle(f).display, fadeH: Math.round(f.getBoundingClientRect().height), fadePE: getComputedStyle(f).pointerEvents };
})()`);
const ACTIVE = () => EV('(function(){ var a = document.activeElement; if (!a) return null; return { tag: a.tagName, id: a.id || "", act: a.getAttribute("data-act") || a.getAttribute("data-done-act") || "", rel: a.getAttribute("data-rel") || "", text: (a.textContent || "").trim().slice(0, 16) }; })()');
const DONE = () => EV(`(function(){
  var d = document.getElementById('doneDock');
  if (!d) return { exist: false };
  var acc = d.querySelector('.done-acc'), bar = d.querySelector('.done-bar'), hit = d.querySelector('.hd-hit');
  var bd = d.querySelector('.bd'), tr = d.querySelector('.tri svg');
  return { exist: true, show: d.classList.contains('show'), aria: d.getAttribute('aria-hidden'), display: getComputedStyle(d).display,
    multi: !!acc, single: !!bar, open: !!(acc && acc.classList.contains('open')), title: (d.querySelector('.hd-title') || d.querySelector('.done-title') || {}).textContent || '',
    hdHitExpanded: hit ? hit.getAttribute('aria-expanded') : null, bdHidden: bd ? bd.hasAttribute('hidden') : null,
    allBtn: !!(d.querySelector('[data-done-act="all"]')), triTransform: tr ? getComputedStyle(tr).transform : null,
    rows: Array.prototype.map.call(d.querySelectorAll('.done-row'), function(r){ return { text: r.querySelector('.done-name').textContent, h: Math.round(r.getBoundingClientRect().height * 10) / 10 }; }),
    sum: (d.querySelector('.done-sum') || {}).textContent || '', accH: acc ? Math.round(acc.getBoundingClientRect().height * 10) / 10 : 0 };
})()`);

try {
  child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env, PORT: String(PORT),
      LANSHELF_DATA: path.join(tmp, 'data'), LANSHELF_CACHE: path.join(tmp, 'cache'), LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
      BROWSE_ROOT: MEDIA, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOut = '';
  child.stdout.on('data', (d) => { serverOut += d; });
  child.stderr.on('data', (d) => { serverOut += d; });
  let up = false;
  for (let i = 0; i < 100; i++) {
    await sleep(250);
    try { const r = await fetch(`http://127.0.0.1:${PORT}/api/list?dir=`, { headers: { 'Sec-Fetch-Site': 'same-origin' } }); if (r.ok) { up = true; break; } } catch (_) {}
  }
  if (!up) throw new Error('server did not start: ' + serverOut.slice(-500));

  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-bgpanel-cdp-'));
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
    '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 80 && !targets; i++) {
    await sleep(300);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  const page = targets && targets.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome did not start');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) {
      const p = pend.get(m.id); pend.delete(m.id);
      if (m.error) p.rej(new Error(JSON.stringify(m.error))); else p.res(m.result);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      pageErrors.push((d.exception && d.exception.description) || d.text || 'exception');
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
    }
  });
  await cmd('Runtime.enable');
  await cmd('Page.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: INIT_SCRIPT });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.navigate', { url: BASE });
  await boot();
  await EV('window.__bgTest.reset(); 1');

  /* ================= Section A: T-07 collapsed geometry + default collapsed ================= */
  console.log('-- A: T-07 collapsed circle, default collapsed, persistence --');
  ck(await EV('Object.getOwnPropertyDescriptor(window, "openRel") ? true : (typeof openRel === "function")'), 'boot: openRel available');
  await EV('localStorage.removeItem("ls-test-dummy"); 1');
  const chipBefore = await EV('!!document.getElementById("bgChip")');
  ck(chipBefore === false, 'no jobs: #bgChip is not created (no void container)');
  await setJobs([J1, J2, J3]);
  ck(await waitFor('!!document.getElementById("bgChip") && document.getElementById("bgChip").classList.contains("show")'), 'jobs arrive: #bgChip appears');
  let chipCls = await EV('document.getElementById("bgChip").className');
  ck(/collapsed/.test(chipCls) && /show/.test(chipCls), 'fresh state: chip default collapsed', chipCls);
  let g = await M('#bgChip');
  ck(g.w === 52 && g.h === 52 && g.right === 28 && g.bottom === 28, 'desktop collapsed: chip 52x52 right 28 bottom 28', { w: g.w, h: g.h, right: g.right, bottom: g.bottom });
  let spin = await EV('(function(){ var s = document.querySelector("#bgChip .bgc-spin"); var cs = getComputedStyle(s); return { w: cs.width, h: cs.height, display: cs.display }; })()');
  ck(spin.w === '18px' && spin.h === '18px', 'desktop collapsed: spinner 18x18', spin);
  ck(await EV('document.getElementById("bgChip").querySelector("#bgcPanel").hidden') === true, 'collapsed: panel hidden attr true');
  ck(await EV('document.getElementById("bgChip").querySelector("#bgcDot").getAttribute("aria-expanded")') === 'false', 'collapsed: dot aria-expanded=false');

  /* ================= Section B: T-08 panel content, layout, disabled 查看 ================= */
  console.log('-- B: T-08 panel (desktop) --');
  await EV('document.getElementById("bgcDot").focus(); document.getElementById("bgcDot").click(); 1');
  await sleep(200);
  chipCls = await EV('document.getElementById("bgChip").className');
  ck(!/collapsed/.test(chipCls), 'click dot: expanded (collapsed class removed)', chipCls);
  ck(await EV('document.getElementById("bgpPanel") ? true : !!document.getElementById("bgcPanel")'), 'panel node exists');
  ck(await EV('document.getElementById("bgcPanel").hidden') === false, 'expanded: panel not hidden');
  ck((await EV('localStorage.getItem("fb-bgchip-collapsed")')) === '0', 'expand writes fb-bgchip-collapsed=0');
  ck((await ACTIVE()).id === 'bgpCollapse', 'expand moves focus to 收起 button', await ACTIVE());
  g = await M('#bgChip');
  ck(g.w === 360 && g.h === 246 && g.right === 28 && g.bottom === 28, 'desktop expanded 3 jobs: 360x246 right 28 bottom 28', { w: g.w, h: g.h, right: g.right, bottom: g.bottom });
  let head = await EV('(function(){ var c = document.getElementById("bgpCount").textContent, s = document.getElementById("bgpSummary").textContent, t = document.querySelector("#bgChip .bgp-title").textContent; return { count: c, summary: s, title: t }; })()');
  ck(head.title === '后台任务' && head.count === '3' && head.summary === '2 进行中 · 1 排队', 'header: title/count/summary', head);
  let rows = await ROWS();
  ck(rows.length === 3 && rows.map((r) => r.name).join('|') === 'A.mkv|B.mkv|C.mkv', 'rows: 3 jobs in order', rows.map((r) => r.name));
  ck(rows.map((r) => r.kind).join('|') === '转封装|转码|转码', 'rows: type tags remux/transcode/transcode; queued transcode (tier null) reads its kind', rows.map((r) => r.kind));
  const bA = await BADGE('media/A.mkv'), bB = await BADGE('media/B.mkv'), bC = await BADGE('media/C.mkv');
  ck(bA && bA.k === '转封装中' && bA.p === '82%' && !/\btc\b/.test(bA.cls), 'badge A (remux, tier 0): 转封装中 82%', bA);
  ck(bB && bB.k === '转码中' && bB.p === '排队中' && /\btc\b/.test(bB.cls), 'badge B (queued transcode, tier null): 转码中 排队中 (not 转封装中)', bB);
  ck(bC && bC.k === '转码中' && bC.p === '35%' && /\btc\b/.test(bC.cls), 'badge C (running transcode): 转码中 35%', bC);
  ck(rows.map((r) => r.statText).join('|') === '82% · 12.3x|排队中|35% · 1.8x', 'desktop stats keep speed text', rows.map((r) => r.statText));
  ck(rows.every((r) => r.statW === 78) && rows.map((r) => r.trackW).join(',') === '136,136,136', 'desktop: stat 78, track 136 all rows', rows.map((r) => ({ s: r.statW, t: r.trackW })));
  ck(rows.every((r) => r.openW === 46 && r.openH === 28 && r.cancelW === 46 && r.cancelH === 28), 'desktop: buttons 46x28', rows.map((r) => ({ ow: r.openW, oh: r.openH, cw: r.cancelW, ch: r.cancelH })));
  ck(rows[0].openDisabled === false && rows[1].openDisabled === true && rows[1].openAria === 'true' && rows[1].openTitle === '排队中, 尚未开始' && rows[2].openDisabled === false, 'queued row 查看 disabled with aria/title; others enabled', { d: rows.map((r) => r.openDisabled), aria: rows[1].openAria, title: rows[1].openTitle });
  ck(rows.every((r) => r.cancelDisabled === false), 'cancel button stays enabled on every row');
  ck(rows[1].cls.indexOf('queued') >= 0 && rows[1].fillW === 0, 'queued row: class + zero fill', { cls: rows[1].cls, fillW: rows[1].fillW });
  ck(rows[0].fillW > 80 && rows[2].fillW > 30, 'running rows show fill widths', { f0: rows[0].fillW, f2: rows[2].fillW });
  let list = await LIST();
  ck(list.clientH === list.scrollH && list.fadeDisplay === 'none', 'desktop 3 jobs: list does not scroll, fade hidden', list);

  /* disabled 查看 click ignored, enabled row opens */
  await EV('window.__bgTest.clearLog(); 1');
  await clickSel('#bgChip .bgp-row[data-rel="media/B.mkv"] button[data-act="open"]');
  await sleep(150);
  ck((await EV('window.__bgTest.opened().join(",")')) === '', 'disabled queued 查看 click: openRel not called');
  await clickSel('#bgChip .bgp-row[data-rel="media/A.mkv"] button[data-act="open"]');
  await sleep(100);
  ck((await EV('window.__bgTest.opened().join(",")')) === 'media/A.mkv', 'enabled 查看 calls openRel(rel)', await EV('window.__bgTest.opened()'));
  ck(await EV('!!document.querySelector("#main .card.done-hit, #main .li.done-hit")'), '查看 flashes the corresponding card (done-hit)');

  /* row 2 (queued) cancel via keyboard focus flow is covered below; here collapse/expand */
  await clickSel('#bgpCollapse');
  ck((await ACTIVE()).id === 'bgcDot' && (await EV('localStorage.getItem("fb-bgchip-collapsed")')) === '1', '收起: collapsed class + storage 1 + focus dot', await ACTIVE());
  ck(await EV('document.getElementById("bgChip").classList.contains("collapsed")'), '收起: collapsed class restored');

  /* Esc collapses only when focus is in chip/body */
  await EV('document.getElementById("bgcDot").click(); 1');
  await sleep(120);
  await EV('document.getElementById("bgpCollapse").focus(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); 1');
  await sleep(120);
  ck(await EV('document.getElementById("bgChip").classList.contains("collapsed")') && (await ACTIVE()).id === 'bgcDot', 'Esc: collapses panel and focuses dot', await ACTIVE());
  /* outside focus: Esc must not collapse */
  await EV('document.getElementById("bgcDot").click(); 1');
  await sleep(120);
  await EV('(function(){ var t = document.createElement("button"); t.id = "ls-focus-out"; document.body.appendChild(t); t.focus(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); t.remove(); return true; })()');
  await sleep(120);
  ck(await EV('!document.getElementById("bgChip").classList.contains("collapsed")'), 'Esc with focus outside chip: panel stays open');

  /* persisted expanded preference survives reload (storage 0 already written above) */
  await EV('localStorage.setItem("fb-bgchip-collapsed", "0"); 1');
  await cmd('Page.reload');
  await boot();
  await waitFor('!!document.getElementById("bgChip") && document.getElementById("bgChip").classList.contains("show")', 8000);
  await sleep(250);
  ck(await EV('!document.getElementById("bgChip").classList.contains("collapsed") && document.getElementById("bgcPanel").hidden === false'), 'reload with stored 0: chip restored expanded');
  /* fresh default collapsed again */
  await EV('localStorage.removeItem("fb-bgchip-collapsed"); 1');
  await cmd('Page.reload');
  await boot();
  await waitFor('!!document.getElementById("bgChip") && document.getElementById("bgChip").classList.contains("show")', 8000);
  await sleep(250);
  ck(await EV('document.getElementById("bgChip").classList.contains("collapsed")'), 'reload with no stored preference: default collapsed');

  /* ================= Section C: phone 361 layout + two-line rows + fade ================= */
  console.log('-- C: phone 361 with dock, chip panel, topFab --');
  await viewport(361, 780, true);
  await setJobs([J1, J2, J3]);
  await setDone([
    DN('A', 101),
    DN('B', 102),
  ]);
  await EV('document.getElementById("bgcDot").click(); 1');
  await sleep(200);
  await EV('document.getElementById("topFab").classList.add("show"); 1');
  await sleep(200);
  let dk = await DONE();
  ck(dk.show && dk.multi && !dk.open && dk.aria === 'false' && dk.title === '2 个视频已转好' && dk.hdHitExpanded === 'false' && dk.bdHidden === true && dk.allBtn, 'dock (2 events): multi form collapsed by default, aria-hidden false', { title: dk.title, open: dk.open, aria: dk.aria });
  let dg = await M('#doneDock');
  ck(dg.w === 337 && dg.h === 54 && dg.left === 12 && dg.bottom === 14, 'phone: dock 337x54 left 12 bottom 14', { w: dg.w, h: dg.h, left: dg.left, bottom: dg.bottom });
  g = await M('#bgChip');
  ck(g.w === 333 && g.h === 279 && g.right === 14 && g.bottom === 81, 'phone expanded 3 jobs: panel 333x279 right 14 bottom 81 (= 14 + 54 + 13)', { w: g.w, h: g.h, right: g.right, bottom: g.bottom });
  let fg = await M('#topFab');
  ck(fg.w === 46 && fg.h === 46 && fg.right === 14 && fg.bottom === 372, 'phone: topFab 46x46 bottom 372 (= 81 + 279 + 12)', { w: fg.w, h: fg.h, bottom: fg.bottom });
  rows = await ROWS();
  ck(rows.length === 3 && rows.every((r) => r.rowH === 85 || r.rowH === 86), 'phone: row heights 85/86', rows.map((r) => r.rowH));
  ck(rows.map((r) => r.statText).join('|') === '82%|排队中|35%' && rows[0].speedDisplay === 'none' && rows[1].speedDisplay === null && rows[2].speedDisplay === 'none', 'phone: percent only; speed span hidden (queued row has no speed node)', rows.map((r) => ({ t: r.statText, d: r.speedDisplay })));
  ck(rows.every((r) => r.statW === 40 && r.statSW <= r.statCW), 'phone: stat column 40px, no truncation', rows.map((r) => ({ w: r.statW, sw: r.statSW, cw: r.statCW })));
  ck(rows.every((r) => r.trackW === rows[0].trackW) && rows[0].trackW > 100, 'phone: tracks equal length', rows.map((r) => r.trackW));
  ck(rows.every((r) => r.openW === 51 && r.openH === 36 && r.cancelW === 51 && r.cancelH === 36), 'phone: buttons 51x36', rows.map((r) => ({ ow: r.openW, oh: r.openH, cw: r.cancelW, ch: r.cancelH })));
  ck(rows[1].openDisabled === true && rows[1].openW === 51 && rows[1].openH === 36, 'phone: queued 查看 disabled but layout unchanged (51x36)');
  /* same-line check: vertical centers of prog and acts */
  const centers = await EV('(function(){ return Array.prototype.map.call(document.querySelectorAll("#bgChip .bgp-row"), function(r){ var a=r.querySelector(".bgp-prog").getBoundingClientRect(), b=r.querySelector(".bgp-acts").getBoundingClientRect(); return { p: a.top + a.height/2, k: b.top + b.height/2 }; }); })()');
  ck(centers.every((c) => Math.abs(c.p - c.k) < 1), 'phone: progress row and buttons share one line', centers);
  list = await LIST();
  ck(list.clientH === 220 && list.scrollH === 257, 'phone: list client 220 scroll 257', { c: list.clientH, s: list.scrollH });
  ck(list.fadeDisplay === 'block' && list.fadeH === 18 && list.fadePE === 'none', 'phone: scroll fade shown (18px, pointer-events none)', list);
  ck(await EV('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'phone: no horizontal overflow');
  await EV('(function(){ var l = document.getElementById("bgpList"); l.scrollTop = l.scrollHeight; return l.scrollTop; })()');
  await sleep(140);
  list = await LIST();
  ck(list.scrollTop > 0 && list.fadeDisplay === 'none', 'phone: fade hidden at scroll bottom', list);
  await EV('(function(){ var l = document.getElementById("bgpList"); l.scrollTop = 0; return 1; })()');
  await sleep(140);
  ck((await LIST()).fadeDisplay === 'block', 'phone: fade reappears at top');
  ck(await EV('(function(){ var f = document.getElementById("bgpFade"), r = f.getBoundingClientRect(); var el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el !== f; })()'), 'phone: fade does not intercept pointer (elementFromPoint skips it)');

  /* ================= Section D: T-06 dock interactions (still phone) ================= */
  console.log('-- D: T-06 dock interactions --');
  await EV('window.__bgTest.clearLog(); 1');
  await clickSel('#doneDock .hd-hit');
  dk = await DONE();
  ck(dk.open && dk.hdHitExpanded === 'true' && dk.bdHidden === false, 'click header: expanded, aria-expanded true, bd visible', { open: dk.open, aria: dk.hdHitExpanded, bd: dk.bdHidden });
  ck(dk.rows.length === 2 && dk.rows[0].text === '海边日落 已转好' && dk.rows[1].text === '城市夜景 已转好', 'details: 2 rows with 片名 已转好', dk.rows);
  ck(dk.rows[0].h === 56 && dk.rows[1].h === 57, 'phone: detail row heights 56/57', dk.rows.map((r) => r.h));
  ck(dk.triTransform !== 'none', 'expanded: triangle transform applied (rotate -90deg)', dk.triTransform);
  /* ack first row: 2 -> 1 keeps multi panel open */
  await focusAndClick('#doneDock .done-row button[data-done-act="ack"][data-rel="media/A.mkv"]');
  dk = await DONE();
  ck(dk.show && dk.multi && dk.open && dk.title === '1 个视频已转好' && dk.rows.length === 1 && dk.rows[0].text === '城市夜景 已转好', 'ack 1 of 2: stays multi panel open, title 1 个视频已转好, one row left', { t: dk.title, rows: dk.rows, multi: dk.multi, open: dk.open });
  ck((await EV('window.__bgTest.acks().join(",")')) === 'media/A.mkv', 'ack A calls /api/play/done?ack=1&rel=A.mkv', await EV('window.__bgTest.acks()'));
  ck(!dk.single, 'severing multi to single must not happen (no .done-bar)');
  let act = await ACTIVE();
  ck(act && (act.act === 'ack' || act.act === 'open') && act.rel === 'media/B.mkv', 'focus after ack moves into remaining row (same-index row first button)', act);
  /* ack last row: dock disappears */
  await focusAndClick('#doneDock .done-row button[data-done-act="ack"][data-rel="media/B.mkv"]');
  dk = await DONE();
  ck(!dk.show && dk.display === 'none' && dk.aria === 'true', 'ack last: dock hidden, aria-hidden true, display none', { show: dk.show, aria: dk.aria, display: dk.display });
  ck((await EV('window.__bgTest.acks().sort().join(",")')) === 'media/A.mkv,media/B.mkv', 'both events acked');
  ck((await EV('window.__bgTest.done().length')) === 0, 'stub server: pending events drained');

  /* single event -> single bar; ack hides */
  await setDone([DN('C', 103)]);
  dk = await DONE();
  ck(dk.show && dk.single && !dk.multi && dk.title === '山间清晨 已转好' && dk.rows.length === 0, '1 event: single bar with 片名 已转好, no fold', { title: dk.title, single: dk.single });
  let sb = await M('#doneDock .done-bar');
  ck(sb.w === 337 && sb.h === 54, 'phone: single bar 337x54', { w: sb.w, h: sb.h });
  ck(await EV('(function(){ var b = document.querySelector("#doneDock .done-bar"); return { open: !!b.querySelector("[data-done-act=\\"open\\"]"), ack: !!b.querySelector("[data-done-act=\\"ack\\"]"), tri: !!b.querySelector(".tri") }; })()').then((x) => x.open && x.ack && !x.tri), 'single bar: 打开 + 已读, no triangle');
  await focusAndClick('#doneDock .done-bar button[data-done-act="ack"]');
  dk = await DONE();
  ck(!dk.show, 'single 已读: dock hidden');
  ck((await EV('window.__bgTest.acks().join(",")')) === 'media/A.mkv,media/B.mkv,media/C.mkv', 'single 已读 acked C');

  /* open action: acks + opens + highlights card + multi persists to 1 */
  await setDone([DN('A', 201), DN('B', 202)]);
  await clickSel('#doneDock .hd-hit');
  await focusAndClick('#doneDock .done-row button[data-done-act="open"][data-rel="media/A.mkv"]');
  dk = await DONE();
  ck((await EV('window.__bgTest.opened().join(",")')) === 'media/A.mkv', 'dock 打开 calls openRel(A.mkv)', await EV('window.__bgTest.opened()'));
  ck(dk.multi && dk.open && dk.title === '1 个视频已转好', 'dock 打开: removed row, multi panel stays open with 1');
  ck(await EV('!!document.querySelector("#main .card.done-hit, #main .li.done-hit")'), 'dock 打开 highlights card 1.5s');
  ck((await EV('window.__bgTest.acks().join(",")')) === 'media/A.mkv,media/B.mkv,media/C.mkv,media/A.mkv', 'dock 打开 acked A');

  /* 5 events: 3 rows + summary; ack chain 5->4->3->2->1->0 heights */
  console.log('-- D2: 5 events chain --');
  await setDone([]);
  await setDone([
    DN('A', 301), DN('B', 302), DN('C', 303),
    DN('D', 304), DN('E', 305),
  ]);
  dk = await DONE();
  ck(dk.show && dk.multi && !dk.open && dk.title === '5 个视频已转好', '5 events: multi collapsed, title 5 个视频已转好', dk.title);
  await clickSel('#doneDock .hd-hit');
  dk = await DONE();
  ck(dk.rows.length === 3 && dk.sum === '另有 2 个视频已转好', 'expanded 5: 3 rows + 另有 2 个视频已转好', { rows: dk.rows.map((r) => r.text), sum: dk.sum });
  ck(dk.rows.map((r) => r.h).join(',') === '56,57,57', 'phone: rows 56/57/57', dk.rows.map((r) => r.h));
  const sumH = await EV('(function(){ var s = document.querySelector("#doneDock .done-sum"); return Math.round(s.getBoundingClientRect().height * 10) / 10; })()');
  ck(sumH === 57, 'phone: summary row height equals detail rows (57)', sumH);
  const h5 = dk.accH;
  await clickSel('#doneDock .done-row button[data-done-act="ack"][data-rel="media/A.mkv"]');
  dk = await DONE();
  ck(dk.title === '4 个视频已转好' && dk.rows.length === 3 && dk.sum === '另有 1 个视频已转好' && dk.rows[0].text === '城市夜景 已转好' && dk.rows[2].text === '星际远航 已转好', '5->4: backfill + 另有 1', { t: dk.title, rows: dk.rows.map((r) => r.text), sum: dk.sum });
  await clickSel('#doneDock .done-row button[data-done-act="ack"][data-rel="media/B.mkv"]');
  dk = await DONE();
  ck(dk.title === '3 个视频已转好' && dk.rows.length === 3 && dk.sum === '', '4->3: 3 rows, summary gone', { t: dk.title, rows: dk.rows.length, sum: dk.sum });
  await clickSel('#doneDock .done-row button[data-done-act="ack"][data-rel="media/C.mkv"]');
  dk = await DONE();
  ck(dk.title === '2 个视频已转好' && dk.rows.length === 2 && dk.rows[0].text === '星际远航 已转好', '3->2: 2 rows (D,E)', { t: dk.title, rows: dk.rows.map((r) => r.text) });
  await clickSel('#doneDock .done-row button[data-done-act="ack"][data-rel="media/D.mkv"]');
  dk = await DONE();
  ck(dk.multi && dk.open && dk.title === '1 个视频已转好' && dk.rows.length === 1 && dk.rows[0].text === '森林晨雾 已转好', '2->1: stays multi+open, one row E (no switch to single bar)', { multi: dk.multi, open: dk.open, t: dk.title, rows: dk.rows });
  ck(h5 > dk.accH, 'dock height shrinks by rows only', { from: h5, to: dk.accH });
  await clickSel('#doneDock .done-row button[data-done-act="ack"][data-rel="media/E.mkv"]');
  dk = await DONE();
  ck(!dk.show, '1->0: dock disappears');

  /* ack all from collapsed header */
  await setDone([
    DN('A', 401), DN('B', 402), DN('C', 403),
  ]);
  dk = await DONE();
  ck(dk.show && dk.multi && !dk.open && dk.title === '3 个视频已转好', '3 events: collapsed again (new batch)');
  await clickSel('#doneDock [data-done-act="all"]');
  dk = await DONE();
  ck(!dk.show && (await EV('window.__bgTest.done().length')) === 0, '全部已读 (collapsed): clears all events, dock hidden');
  ck(await EV('(function(){ var d = window.__bgTest.done(); return d.length === 0; })()'), 'stub pending empty after 全部已读');

  /* unacked events survive reload; acked stay gone */
  await setDone([DN('D', 501), DN('E', 502)]);
  await cmd('Page.reload');
  await boot();
  await waitFor('!!document.getElementById("doneDock") && document.getElementById("doneDock").classList.contains("show")', 8000);
  await sleep(250);
  dk = await DONE();
  ck(dk.show && dk.multi && !dk.open && dk.title === '2 个视频已转好', 'reload: unacked events still shown (from server list), multi collapsed', dk.title);
  await clickSel('#doneDock [data-done-act="all"]');
  await cmd('Page.reload');
  await boot();
  await sleep(600);
  dk = await DONE();
  ck(!dk.show, 'reload after 全部已读: no dock (acked events gone)');

  /* ================= Section E: focus recovery on cancel (T-08 11.1) ================= */
  console.log('-- E: focus recovery after cancel --');
  await viewport(361, 780, true);
  await setDone([]);
  await setJobs([J1, J2, J3]);
  await EV('(function(){ document.getElementById("bgChip").classList.remove("collapsed"); document.getElementById("bgcPanel").hidden = false; localStorage.setItem("fb-bgchip-collapsed", "0"); return true; })()');
  await sleep(150);
  /* cancel row 2 (B): new same-index row is C -> 查看 */
  await focusAndClick('#bgChip .bgp-row[data-rel="media/B.mkv"] button[data-act="cancel"]');
  act = await ACTIVE();
  ck(act && act.act === 'open' && act.rel === 'media/C.mkv', 'cancel row 2: focus moves to original row 3 查看', act);
  ck((await EV('Array.prototype.map.call(document.querySelectorAll("#bgChip .bgp-row"), function(r){ return r.getAttribute("data-rel"); }).join(",")')) === 'media/A.mkv,media/C.mkv', 'cancel row 2: rows A, C remain, panel stays expanded');
  ck((await EV('window.__bgTest.cancels().join(",")')) === 'media/B.mkv', 'cancel calls /api/play/cancel for B', await EV('window.__bgTest.cancels()'));
  /* cancel row 1 (A): new row 0 is C -> 查看 */
  await focusAndClick('#bgChip .bgp-row[data-rel="media/A.mkv"] button[data-act="cancel"]');
  act = await ACTIVE();
  ck(act && act.act === 'open' && act.rel === 'media/C.mkv', 'cancel first row: focus moves to remaining 查看', act);
  /* cancel only job: chip hides; focus to #main (topFab hidden) */
  await focusAndClick('#bgChip .bgp-row[data-rel="media/C.mkv"] button[data-act="cancel"]');
  await sleep(250);
  ck(await EV('!document.getElementById("bgChip").classList.contains("show")'), 'cancel last job: chip hidden');
  act = await ACTIVE();
  ck(act && act.id === 'main', 'cancel last job (no topFab): focus falls back to #main', act);
  /* with topFab shown */
  await setJobs([J1]);
  await EV('(function(){ document.getElementById("bgChip").classList.remove("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "0"); document.getElementById("topFab").classList.add("show"); return true; })()');
  await sleep(150);
  await focusAndClick('#bgChip .bgp-row[data-rel="media/A.mkv"] button[data-act="cancel"]');
  await sleep(220);
  act = await ACTIVE();
  ck(act && act.id === 'topFab', 'cancel last job with topFab visible: focus moves to #topFab', act);
  /* queued row: cancel with next-row-queued-disabled path: jobs A (done), B queued, C done; cancel A -> new row 0 is B queued -> focus B cancel */
  await setJobs([J1, J2, J3]);
  await EV('(function(){ document.getElementById("bgChip").classList.remove("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "0"); return true; })()');
  await sleep(150);
  await focusAndClick('#bgChip .bgp-row[data-rel="media/A.mkv"] button[data-act="cancel"]');
  act = await ACTIVE();
  ck(act && act.act === 'cancel' && act.rel === 'media/B.mkv', 'cancel row 1 -> next row is queued (查看 disabled): focus its 取消', act);
  /* cancel last row C (remaining B queued, C done) */
  await focusAndClick('#bgChip .bgp-row[data-rel="media/C.mkv"] button[data-act="cancel"]');
  act = await ACTIVE();
  ck(act && act.act === 'cancel' && act.rel === 'media/B.mkv', 'cancel last row -> new last row queued: focus its 取消', act);

  /* ================= Section F: desktop wide / narrow regressions ================= */
  console.log('-- F: desktop wide split, narrow fallback, no-dock states --');
  await viewport(1014, 900, false);
  await setJobs([J1, J2, J3]);
  await setDone([DN('D', 601), DN('E', 602)]);
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.remove("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "0"); document.getElementById("topFab").classList.add("show"); return true; })()');
  await sleep(200);
  g = await M('#bgChip');
  dg = await M('#doneDock');
  fg = await M('#topFab');
  ck(g.w === 360 && g.h === 246 && g.right === 28 && g.bottom === 28, 'desktop 1014 expanded 3 jobs: 360x246 right 28 bottom 28', { w: g.w, h: g.h, right: g.right, bottom: g.bottom });
  ck(dg.w === 560 && dg.h === 49 && dg.left === 28 && dg.bottom === 28 && (await EV('document.getElementById("doneDock").classList.contains("left")')), 'desktop 1014: dock left 28 bottom 28 560x49 (.left)', { w: dg.w, h: dg.h, left: dg.left, bottom: dg.bottom });
  ck(Math.round((1014 - g.right - g.w) - (dg.left + dg.w)) === 38, 'desktop 1014: panel/dock horizontal gap 38', Math.round((1014 - g.right - g.w) - (dg.left + dg.w)));
  ck(fg.w === 52 && fg.h === 52 && fg.right === 28 && fg.bottom === 286, 'desktop 1014: topFab 52x52 bottom 286 (= 28 + 246 + 12)', { w: fg.w, h: fg.h, bottom: fg.bottom });
  dk = await DONE();
  ck(dk.multi && !dk.open && dk.bdHidden === true && dk.hdHitExpanded === 'false' && dk.title === '2 个视频已转好', 'desktop dock: multi collapsed 2 events (bd hidden, aria-expanded false)', { title: dk.title, bd: dk.bdHidden });
  await clickSel('#doneDock .hd-hit');
  dk = await DONE();
  ck(dk.open && dk.rows.length === 2 && dk.rows[0].h === 49 && dk.rows[1].h === 50, 'desktop: detail rows 49/50 (h=49+1)', dk.rows.map((r) => r.h));
  ck(dk.accH === 151, 'desktop: 2-row expanded dock height 151', dk.accH);

  /* 2 jobs: panel 180; topFab 220 */
  await setDone([]);
  await setJobs([J1, J2]);
  g = await M('#bgChip');
  fg = await M('#topFab');
  ck(g.w === 360 && g.h === 180 && g.right === 28 && g.bottom === 28, 'desktop 2 jobs: panel 360x180', { w: g.w, h: g.h });
  ck(fg.bottom === 220, 'desktop 2 jobs: topFab bottom 220 (= 28 + 180 + 12)', fg.bottom);
  /* collapse: circle 52 bottom 28; no dock -> topFab 92 */
  await clickSel('#bgpCollapse');
  g = await M('#bgChip');
  fg = await M('#topFab');
  ck(g.w === 52 && g.h === 52 && g.right === 28 && g.bottom === 28, 'desktop collapsed: 52x52 right 28 bottom 28', { w: g.w, h: g.h });
  ck(fg.bottom === 92, 'desktop collapsed: topFab bottom 92 (= 28 + 52 + 12)', fg.bottom);
  /* circle + dock visible: dock centered bottom 22 (not split), topFab 92 */
  await setDone([DN('A', 701)]);
  dg = await M('#doneDock');
  fg = await M('#topFab');
  ck(dg.w === 560 && dg.h === 49 && dg.bottom === 22 && Math.abs(dg.left - dg.right) <= 0.6, 'desktop collapsed + dock: dock centered bottom 22, 560x49', { w: dg.w, h: dg.h, l: dg.left, r: dg.right, b: dg.bottom });
  ck(fg.bottom === 92, 'desktop collapsed + dock: topFab stays 92', fg.bottom);
  ck(!(await EV('document.getElementById("doneDock").classList.contains("left")')), 'desktop collapsed + dock: not split (.left absent)');

  /* narrow desktop 900: dock stacked above chip, centered; topFab above panel and not overlapping dock */
  await viewport(900, 900, false);
  await setDone([DN('A', 711), DN('B', 712)]);
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.remove("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "0"); document.getElementById("topFab").classList.add("show"); return true; })()');
  await sleep(200);
  await setJobs([J1, J2, J3]);
  g = await M('#bgChip');
  dg = await M('#doneDock');
  fg = await M('#topFab');
  ck(g.w === 360 && g.h === 246 && g.right === 28 && g.bottom === 28, 'narrow 900: panel 360x246 right 28 bottom 28', { w: g.w, h: g.h });
  ck(dg.w === 560 && dg.h === 49 && dg.bottom === 287 && Math.abs(dg.left - dg.right) <= 0.6 && !(await EV('document.getElementById("doneDock").classList.contains("left")')), 'narrow 900: dock centered above panel bottom 287 (= 28 + 246 + 13)', { w: dg.w, l: dg.left, r: dg.right, b: dg.bottom });
  ck(fg.bottom === 286, 'narrow 900: topFab bottom 286', fg.bottom);
  const overlap = (await M('#doneDock')) && (await M('#topFab')) && !!(await EV('(function(){ var f = document.getElementById("topFab").getBoundingClientRect(), d = document.getElementById("doneDock").getBoundingClientRect(); return f.left < d.right && f.right > d.left && f.top < d.bottom && f.bottom > d.top; })()'));
  ck(overlap === false, 'narrow 900: topFab does not overlap dock');
  /* desktop wide 1440 */
  await viewport(1440, 900, false);
  await sleep(160);
  g = await M('#bgChip');
  dg = await M('#doneDock');
  ck(g.right === 28 && g.bottom === 28 && dg.left === 28 && dg.bottom === 28 && g.L > dg.L + dg.w, 'wide 1440: split still applies (no overlap)', { gLeft: g.L, dockRight: dg.L + dg.w });
  /* no jobs: chip hidden; topFab falls back to 28 on desktop */
  await setDone([]);
  await setJobs([]);
  await sleep(200);
  ck(await EV('!document.getElementById("bgChip").classList.contains("show")'), 'no jobs: chip hidden');
  fg = await M('#topFab');
  ck(fg.bottom === 28, 'desktop no jobs/chip/dock: topFab bottom 28', fg.bottom);

  /* phone defaults without dock: circle 46 bottom 14, topFab 72 */
  await viewport(361, 780, true);
  await setJobs([J1]);
  await clickSel('#bgpCollapse');
  await EV('document.getElementById("topFab").classList.add("show"); 1');
  await sleep(200);
  g = await M('#bgChip');
  fg = await M('#topFab');
  ck(g.w === 46 && g.h === 46 && g.right === 14 && g.bottom === 14, 'phone, no dock: collapsed circle 46x46 right 14 bottom 14', { w: g.w, h: g.h, bottom: g.bottom });
  ck(fg.bottom === 72, 'phone, no dock: topFab bottom 72 (= 14 + 46 + 12)', fg.bottom);
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.remove("collapsed"); document.getElementById("bgcPanel").hidden = false; localStorage.setItem("fb-bgchip-collapsed", "0"); return true; })()');
  await EV('window.dispatchEvent(new Event("resize")); 1');
  await sleep(180);
  g = await M('#bgChip');
  fg = await M('#topFab');
  ck(g.bottom === 14 && g.h === 144 && fg.bottom === 170, 'phone, no dock, 1 job expanded: panel bottom 14 h 144 (header 57 + row 85), topFab bottom 170 (= 14 + 144 + 12)', { g: { b: g.bottom, h: g.h }, fab: fg.bottom });
  /* with dock, circle collapsed -> chip 81, topFab 139 */
  await setDone([DN('A', 801)]);
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.add("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "1"); document.getElementById("bgcPanel").hidden = true; window.dispatchEvent(new Event("resize")); return true; })()');
  await sleep(220);
  g = await M('#bgChip');
  fg = await M('#topFab');
  ck(g.w === 46 && g.h === 46 && g.bottom === 81, 'phone + dock, collapsed: chip bottom 81 (= 14 + 54 + 13)', { w: g.w, h: g.h, b: g.bottom });
  ck(fg.bottom === 139, 'phone + dock, collapsed: topFab bottom 139 (= 81 + 46 + 12)', fg.bottom);

  /* toast lift when dock is visible */
  const toastLift = await EV('getComputedStyle(document.documentElement).getPropertyValue("--toast-lift").trim()');
  ck(parseFloat(toastLift) > 0, 'dock visible: --toast-lift > 0 (toast clears dock/chip)', toastLift);

  /* ================= Section G: preparing job (pct null, queued false) ================= */
  console.log('-- G: preparing job (pct null, queued false) --');
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.remove("collapsed"); document.getElementById("bgcPanel").hidden = false; window.dispatchEvent(new Event("resize")); return true; })()');
  await setJobs([J1, J4]);
  const prep = await ROWS();
  const bD = await BADGE('media/D.mkv');
  ck(prep.length === 2 && prep[1].name === 'D.mkv' && prep[1].kind === '转码' && prep[1].statText === '准备中' && /preparing/.test(prep[1].cls) && prep[1].openDisabled === false && prep[1].fillW === 0, 'preparing transcode (pct null, tier null, queued false): 转码 + 准备中 + .preparing, 查看 enabled, fill 0', prep[1]);
  ck(bD && bD.k === '转码中' && bD.p === '准备中' && /\btc\b/.test(bD.cls), 'badge D (preparing transcode, tier null): 转码中 准备中', bD);

  /* ================= Section H: unknown kind fallback ================= */
  console.log('-- H: unknown kind fallback --');
  await setJobs([J5]);
  const unk = await ROWS();
  const bE = await BADGE('media/E.mkv');
  ck(unk.length === 1 && unk[0].kind === '处理中' && unk[0].statText === '排队中', 'missing kind and tier: panel shows neutral 处理中 (not 转封装)', unk[0]);
  ck(bE && bE.k === '处理中' && bE.p === '排队中' && !/\btc\b/.test(bE.cls), 'missing kind and tier: badge shows neutral 处理中 (not 转封装中)', bE);

  /* ================= Section I: same-file multi-task identity (T-20261229-05) ================= */
  console.log('-- I: same-file multi-task identity --');
  const TM1 = Object.assign({}, J1, { rel: 'media/A.mkv', taskKey: 'tk-plain-a', mine: true });
  const TM2 = Object.assign({}, J3, { rel: 'media/A.mkv', taskKey: 'tk-force-a', mine: true, forced: true });
  await setJobs([TM1, TM2]);
  const multiRows = await ROWS();
  ck(multiRows.length === 2, 'same rel with two taskKeys: panel shows both rows', multiRows.map((r) => r.rel));
  await EV('(function(){ var c = document.getElementById("bgChip"); c.classList.remove("collapsed"); localStorage.setItem("fb-bgchip-collapsed", "0"); document.getElementById("bgcPanel").hidden = false; window.dispatchEvent(new Event("resize")); return true; })()');
  await sleep(150);
  await EV('window.__bgTest.clearLog(); 1');
  await focusAndClick('#bgChip .bgp-row[data-taskkey="tk-force-a"] button[data-act="cancel"]');
  await sleep(250);
  const afterCancel = await ROWS();
  ck(afterCancel.length === 1 && afterCancel[0].rel === 'media/A.mkv', 'cancel force task: only that row removed, plain task remains', afterCancel.map((r) => r.rel));
  ck((await EV('window.__bgTest.cancels().length')) === 1, 'same-file multi-task cancel posted once');
  /* cancelled task stays when server returns stopped:false */
  await setJobs([TM1, TM2]);
  await EV('(function(){ var of = window.fetch; window.__origFetch2 = of; window.fetch = function(u, i){ if (String(u).indexOf("/api/play/cancel") === 0) return Promise.resolve(new Response(JSON.stringify({ ok: true, stopped: false, cancelled: false }), { status: 200, headers: { "Content-Type": "application/json" } })); return of(u, i); }; return true; })()');
  await focusAndClick('#bgChip .bgp-row[data-taskkey="tk-plain-a"] button[data-act="cancel"]');
  await sleep(300);
  const stayRows = await ROWS();
  ck(stayRows.length === 2, 'stopped:false: no row removed (no false success)', stayRows.map((r) => r.rel));
  await EV('(function(){ if (window.__origFetch2) window.fetch = window.__origFetch2; return true; })()');
  /* done events for same rel different taskKey show as separate notifications */
  await setDone([
    { rel: 'media/A.mkv', taskKey: 'tk-plain-a', name: '海边日落.mkv', at: 901 },
    { rel: 'media/A.mkv', taskKey: 'tk-force-a', name: '海边日落.mkv', at: 902 },
  ]);
  dk = await DONE();
  ck(dk.multi && dk.title === '2 个视频已转好', 'same rel two done events with taskKeys: two notifications (not merged)', { title: dk.title, multi: dk.multi });
  await EV('window.__bgTest.clearLog(); 1');
  await clickSel('#doneDock .hd-hit');
  await focusAndClick('#doneDock .done-row button[data-done-act="ack"][data-taskkey="tk-force-a"]');
  await sleep(250);
  const ackAfter = await EV('window.__bgTest.acks()');
  ck(ackAfter.length === 1, 'ack one done task posts once', ackAfter);

  ck(pageErrors.length === 0, 'no page runtime exceptions', pageErrors.slice(0, 3));
  ck(consoleErrors.length === 0, 'no console errors', consoleErrors.slice(0, 3));
} catch (e) {
  fail++;
  console.log('  FAIL unexpected: ' + (e && e.stack || e));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (child) child.kill(); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nbgpanel: ' + pass + ' passed / ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

/* helpers defined below are hoisted only via function declarations; keep focus+click helper above usage */
async function focusAndClick(sel) {
  const q = JSON.stringify(sel);
  await EV('(function(){ var el = document.querySelector(' + q + '); if (!el) throw new Error("missing selector"); el.focus(); el.click(); return true; })()');
  await sleep(180);
}
