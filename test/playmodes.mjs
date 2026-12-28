/* T-20261226-04: video playback modes + top-bar action button final visual.
   Part A: pure helpers sliced from public/index.html (window.PlayerControls):
     mode list / names / icons, normalizeMode, readStoredMode / writeStoredMode fault tolerance,
     shuffleCopy / shuffleReset / shuffleNext fairness and round boundaries, videoQueueIndices.
   Part B: real isolated server + headless Chrome CDP:
     bottom-bar mode button (order, dynamic icon/text/aria, ghost / active / expanded states),
     no-title five-item menuitemradio panel (structure, styles, placeMenu position, keyboard, focus,
     outside click, hold while open, close re-timer), no mode-switch toast/HUD, transient hint dismissal,
     five real natural-end behaviours (stop, one, order, list, shuffle), queue boundaries and single-video,
     mid-play mode switch, manual navigation order + shuffle bag rebuild, close-viewer no action,
     conversion chooser not auto-confirmed, failure not skipped, current-video error, seek-to-end guard,
     repeated ended guard, preference persistence / invalid / throwing storage / shuffle not persisted,
     quiet auto-next in windowed and pseudo-fullscreen (chrome stays hidden, user input restores it),
     top-bar download/subtitle buttons (dark / light / hover / off+expanded / on / on+expanded / vOpen intact),
     mobile 361 and 320 layouts for top bar, bottom bar and panel.
   Usage: node test/playmodes.mjs
   Env: PLAYMODES_PORT (8982), PLAYMODES_CDP_PORT (9422), CHROME_PATH. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PLAYMODES_PORT || 8982);
const CDP_PORT = Number(process.env.PLAYMODES_CDP_PORT || 9422);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra !== undefined ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
};
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= (tol === undefined ? 1.5 : tol);
const sortedKeys = (o) => Object.keys(o).sort();

/* ------------------------------------------------------------ Part A: pure helpers */
console.log('=== A. pure helpers ===');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const mStart = html.indexOf('/* T-20261226-01: self-built player control layer');
const mEnd = html.indexOf('</script>', mStart);
if (mStart < 0 || mEnd < 0) { console.log('  XX  module block not found in public/index.html'); process.exit(1); }
const sandbox = { window: {} };
vm.runInNewContext(html.slice(mStart, mEnd), sandbox, { filename: 'player-module.js' });
const PC = sandbox.window.PlayerControls;
ok(!!PC && typeof PC.createController === 'function', 'module exposes createController');
ok(typeof PC.normalizeMode === 'function' && typeof PC.shuffleNext === 'function' && typeof PC.videoQueueIndices === 'function',
  'module exports T-20261226-04 helpers');

const MODE_NAMES = ['播完停止', '循环播放', '顺序播放', '列表循环', '随机播放'];
const MODE_IDS = ['stop', 'one', 'order', 'list', 'shuffle'];
ok(JSON.stringify(PC.MODE_IDS) === JSON.stringify(MODE_IDS), 'MODE_IDS order is stop/one/order/list/shuffle', PC.MODE_IDS);
ok(Array.isArray(PC.MODE_LIST) && PC.MODE_LIST.length === 5, 'MODE_LIST has five entries');
ok(JSON.stringify(PC.MODE_LIST.map((m) => m.id)) === JSON.stringify(MODE_IDS), 'MODE_LIST order matches MODE_IDS');
ok(JSON.stringify(PC.MODE_LIST.map((m) => m.name)) === JSON.stringify(MODE_NAMES), 'MODE_LIST names are the exact four-character names', PC.MODE_LIST.map((m) => m.name));
ok(PC.MODE_LIST.every((m) => m.name.length === 4), 'every mode name has exactly four characters');
const icons = PC.MODE_LIST.map((m) => m.icon);
ok(new Set(icons).size === 5, 'five distinct mode icons');
ok(icons.every((s) => /^<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">/.test(s) && s.endsWith('</svg>')),
  'all icons are 24-viewBox 20x20 aria-hidden decorative svgs');
const iconOf = (id) => PC.MODE_LIST.find((m) => m.id === id).icon;
ok((iconOf('stop').match(/fill="currentColor"/g) || []).length === 2 && !iconOf('stop').includes('<text') && !iconOf('stop').includes('stroke='),
  'stop icon is a filled play triangle plus a vertical bar (standard play-stop glyph)');
ok(iconOf('one').includes('>1</text>') && iconOf('one').includes('stroke-width="2"'), 'one icon is circular arrows with a 1');
ok(!iconOf('list').includes('<text') && iconOf('list').includes('stroke-width="2"'), 'list icon is plain circular arrows without a digit');
ok((iconOf('order').match(/<path /g) || []).length === 2 && !iconOf('order').includes('<text'), 'order icon is list lines plus a down arrow');
ok(iconOf('shuffle').includes('M16 3h5v5') && iconOf('shuffle').includes('M15 15l6 6'), 'shuffle icon is crossing arrows');

/* normalizeMode */
const normCases = [
  ['stop', 'stop'], ['one', 'one'], ['order', 'order'], ['list', 'list'], ['shuffle', 'shuffle'],
  [' order ', 'order'], ['ORDER', 'stop'], ['invalid', 'stop'], ['', 'stop'], [null, 'stop'], [undefined, 'stop'],
  [123, 'stop'], ['{}', 'stop'], ['{bad', 'stop'], ['"order"', 'order'], ['{"mode":"order"}', 'order'],
  [{ mode: 'list' }, 'list'], [{ mode: 'nope' }, 'stop'], [['order'], 'stop'], ['true', 'stop'], ['null', 'stop'],
];
let normOk = true;
for (const [inp, want] of normCases) {
  const got = PC.normalizeMode(inp);
  if (got !== want) { normOk = false; console.log('  !! normalizeMode mismatch for ' + JSON.stringify(inp) + ' -> ' + got + ' (want ' + want + ')'); }
}
ok(normOk, 'normalizeMode handles ids, whitespace, JSON string/object and all invalid shapes', normCases.length);

/* readStoredMode / writeStoredMode */
const mkStore = (init) => {
  const m = new Map(Object.entries(init || {}));
  return { getItem(k) { return m.has(k) ? m.get(k) : null; }, setItem(k, v) { m.set(k, String(v)); }, _m: m };
};
const stRound = mkStore();
let roundOk = true;
for (const id of MODE_IDS) { PC.writeStoredMode(id, stRound); if (stRound.getItem('fb-play-mode') !== id) roundOk = false; }
ok(roundOk, 'writeStoredMode round-trips all five ids to key fb-play-mode');
const stMissing = mkStore();
ok(PC.readStoredMode(stMissing) === 'stop', 'readStoredMode: missing key -> stop');
ok(PC.readStoredMode({ getItem() { throw new Error('denied'); } }) === 'stop', 'readStoredMode: throwing getItem -> stop');
let threw = false;
try { PC.writeStoredMode('order', { setItem() { throw new Error('denied'); } }); } catch (_) { threw = true; }
ok(!threw, 'writeStoredMode: throwing setItem is swallowed');
let threw2 = false;
let nullStoreOk = false;
try { nullStoreOk = PC.readStoredMode(null) === 'stop'; PC.writeStoredMode('one', null); } catch (_) { threw2 = true; }
ok(!threw2 && nullStoreOk, 'readStoredMode/writeStoredMode tolerate absent storage');
ok(PC.readStoredMode(mkStore({ 'fb-play-mode': '{bad' })) === 'stop' && PC.readStoredMode(mkStore({ 'fb-play-mode': '{"mode":"order"}' })) === 'order'
  && PC.readStoredMode(mkStore({ 'fb-play-mode': 'nope' })) === 'stop', 'readStoredMode accepts object JSON and rejects damaged JSON / unknown ids');
let wroteInvalid = '';
PC.writeStoredMode('bogus', { setItem(k, v) { wroteInvalid = v; } });
ok(wroteInvalid === 'stop', 'writeStoredMode normalizes invalid input to stop before storing', wroteInvalid);

/* shuffleCopy */
const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const orig = [0, 1, 2, 3, 4];
const origSnap = JSON.stringify(orig);
const cp = PC.shuffleCopy(orig, lcg(42));
ok(JSON.stringify(orig) === origSnap && cp !== orig && cp.length === 5 && JSON.stringify(cp.slice().sort()) === JSON.stringify(orig),
  'shuffleCopy returns a permutation and never mutates the input');
ok(JSON.stringify(PC.shuffleCopy([], lcg(1))) === '[]' && JSON.stringify(PC.shuffleCopy([9], lcg(1))) === '[9]', 'shuffleCopy handles empty and single-element arrays');
ok(JSON.stringify(PC.shuffleCopy([0, 1, 2, 3], lcg(7))) === JSON.stringify(PC.shuffleCopy([0, 1, 2, 3], lcg(7))), 'shuffleCopy is deterministic for a seeded rng');

/* shuffleReset */
const q4 = [0, 1, 2, 3];
const r0 = PC.shuffleReset(q4, 0, lcg(11));
ok(JSON.stringify(q4) === '[0,1,2,3]', 'shuffleReset does not mutate the queue');
ok(r0.cur === 0 && r0.bag.length === 3 && r0.bag.indexOf(0) < 0 && JSON.stringify(r0.bag.slice().sort()) === '[1,2,3]',
  'shuffleReset excludes the current item and shuffles the rest', r0);
const rNone = PC.shuffleReset(q4, null, lcg(12));
ok(rNone.bag.length === 4 && JSON.stringify(rNone.bag.slice().sort()) === '[0,1,2,3]', 'shuffleReset with no current video shuffles the whole queue');
const rOne = PC.shuffleReset([5], 5, lcg(13));
ok(rOne.bag.length === 0 && rOne.cur === 5, 'shuffleReset on a single-video queue yields an empty bag');
const rDup = PC.shuffleReset([0, 0, 1, 1, 2], 0, lcg(14));
ok(rDup.bag.length === 3 && rDup.bag.indexOf(0) < 0 && JSON.stringify(rDup.bag.slice().sort()) === '[1,1,2]', 'shuffleReset removes every copy of the current item', rDup.bag);

/* shuffleNext: a round starts at the initial current item; once the bag is empty each
   subsequent round is exactly q.length draws, and its first draw must differ from the last
   item of the previous round. */
const q6 = [0, 1, 2, 3];
let st = PC.shuffleReset(q6, 0, lcg(21));
let stream = lcg(12345);
let cur = 0, prevLast = null, fairOk = true, noRepeatOk = true;
const roundSeen = [];
let firstRound = [0];
for (let k = 0; k < q6.length - 1; k++) {
  const before = JSON.stringify(st);
  const res = PC.shuffleNext(st, q6, stream);
  if (JSON.stringify(st) !== before) fairOk = false;
  if (res.next == null || q6.indexOf(res.next) < 0) fairOk = false;
  st = res.state;
  firstRound.push(res.next);
  cur = res.next;
}
roundSeen.push(firstRound); prevLast = firstRound[firstRound.length - 1];
for (let r = 1; r < 8; r++) {
  const round = [];
  for (let k = 0; k < q6.length; k++) {
    const before = JSON.stringify(st);
    const res = PC.shuffleNext(st, q6, stream);
    if (JSON.stringify(st) !== before) fairOk = false;
    if (res.next == null || q6.indexOf(res.next) < 0) fairOk = false;
    st = res.state;
    round.push(res.next);
    cur = res.next;
  }
  roundSeen.push(round);
  if (JSON.stringify(round.slice().sort()) !== '[0,1,2,3]') fairOk = false;
  if (round[0] === prevLast) fairOk = false;
  for (let k = 1; k < round.length; k++) if (round[k] === round[k - 1]) noRepeatOk = false;
  prevLast = round[round.length - 1];
}
ok(fairOk, 'shuffleNext: 8 rounds each cover all four videos once, never mutate state, and never start a round with the previous last item', roundSeen.map((r) => r.join('')));
ok(noRepeatOk, 'shuffleNext: no immediate repeat inside a round');
const stStale = { bag: [9, 1, 1, 0, 2], cur: 0 };
const resStale = PC.shuffleNext(stStale, q6, lcg(5));
ok(resStale.next === 1 && JSON.stringify(resStale.state.bag) === '[2]' && resStale.state.cur === 1,
  'shuffleNext filters stale items, duplicates and the current item out of the bag', resStale);
ok(JSON.stringify(stStale.bag) === '[9,1,1,0,2]', 'shuffleNext does not mutate the input bag array');
const resEmpty = PC.shuffleNext({ bag: [1], cur: 5 }, [], lcg(1));
ok(resEmpty.next === null && resEmpty.state.bag.length === 0 && resEmpty.state.cur === 5, 'shuffleNext on an empty queue returns next=null');
const resSingle = PC.shuffleNext({ bag: [], cur: 3 }, [7], lcg(1));
ok(resSingle.next === 7 && resSingle.state.cur === 7 && resSingle.state.bag.length === 0, 'shuffleNext on a single-video queue returns that video');
let rngOk = true;
for (const weird of [() => 1, () => 1.5, () => -1, () => NaN, () => Infinity]) {
  for (let i = 0; i < 6; i++) {
    const res = PC.shuffleNext({ bag: [], cur: 3 }, q6, weird);
    if (!(res.next >= 0 && res.next <= 3) || res.next === 3) rngOk = false;
    if (res.state.bag.some((x) => x < 0 || x > 3) || res.state.bag.indexOf(res.next) >= 0) rngOk = false;
  }
}
ok(rngOk, 'shuffleNext clamps rng values 0/1/NaN/Infinity and still avoids the just-finished item');

/* videoQueueIndices */
const mixed = [{ kind: 'image' }, { kind: 'video' }, { kind: 'audio' }, { kind: 'video' }, { kind: 'video', dir: true }, { kind: 'file' }];
ok(JSON.stringify(PC.videoQueueIndices(mixed)) === '[1,3]', 'videoQueueIndices keeps only non-dir video entries in display order', PC.videoQueueIndices(mixed));
ok(JSON.stringify(PC.videoQueueIndices([])) === '[]' && JSON.stringify(PC.videoQueueIndices(null)) === '[]', 'videoQueueIndices handles empty and null lists');
const stMenu = { enabled: true, ready: true, visible: true, playing: true, paused: false, ended: false, error: false, buffering: false, menuOpen: true, dragging: false, focusWithin: false, pointerOver: false, userVisible: false };
ok(PC.shouldAutoHide(stMenu) === false && PC.resolveVisible(stMenu) === true, 'menuOpen still holds the chrome (existing pure rules)');

/* ------------------------------------------------------------ Part B: browser */
console.log('=== B. browser (real isolated server + headless Chrome) ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-playmodes-'));
const media = path.join(tmp, 'browse');
const dirs = ['hold', 'sub', 'tr', 'fail', 'wrap'];
for (const d of dirs) fs.mkdirSync(path.join(media, d), { recursive: true });
const ff = (args, label) => {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error'].concat(args), { encoding: 'utf8' });
  if (r.status !== 0) { console.log('  XX  ffmpeg fixture failed: ' + label + ' ' + (r.error || r.stderr || r.status)); process.exit(1); }
};
const mkClip = (out, dur, extra) => ff(['-f', 'lavfi', '-i', `testsrc2=duration=${dur}:size=160x90:rate=10`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'].concat(extra || []).concat([out]), out);
for (const n of ['a.mp4', 'b.mp4', 'c.mp4', 'd.mp4']) mkClip(path.join(media, n), 3.0);
mkClip(path.join(media, 'long.mp4'), 20.0);
for (const n of ['hold/l1.mp4', 'hold/l2.mp4']) fs.copyFileSync(path.join(media, 'long.mp4'), path.join(media, n));
fs.unlinkSync(path.join(media, 'long.mp4'));
for (const n of ['sub/child.mp4', 'tr/a.mp4', 'tr/c.mp4', 'fail/x1.mp4', 'fail/x2.mp4', 'fail/x3.mp4', 'wrap/v1.mp4', 'wrap/v2.mp4']) {
  fs.copyFileSync(path.join(media, 'a.mp4'), path.join(media, n));
}
ff(['-f', 'lavfi', '-i', 'testsrc2=duration=3:size=160x90:rate=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-f', 'matroska', path.join(media, 'tr', 'b-needs.mkv')], 'b-needs.mkv');
ff(['-f', 'lavfi', '-i', 'color=c=red:size=160x90', '-frames:v', '1', path.join(media, 'pic.png')], 'pic.png');
fs.copyFileSync(path.join(media, 'pic.png'), path.join(media, 'wrap', '0-pic.png'));
ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'aac', '-b:a', '64k', path.join(media, 'tone.m4a')], 'tone.m4a');
fs.writeFileSync(path.join(media, 'a.zh-1.srt'), '1\n00:00:00,000 --> 00:00:02,500\nONE LINE SUBTITLE\n', 'utf8');
fs.writeFileSync(path.join(media, 'hold', 'l1.zh-1.srt'), '1\n00:00:00,000 --> 00:00:19,500\nONE LINE SUBTITLE\n', 'utf8');

let server = null, chrome = null, ws = null, profile = null;
let id = 0; const pend = new Map(); const pageErrors = [];
const cmd = (method, params) => new Promise((res) => {
  const i = ++id; pend.set(i, res);
  try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
  setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 30000);
});
const EV = async (expr, awaitPromise = true) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
  if (r.timeout) return { __timeout: true };
  if (r.result && r.result.exceptionDetails) return { __err: String((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text || 'eval error') };
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const J = async (expr) => {
  const v = await EV(expr);
  if (v && v.__err) { console.log('  !! eval error: ' + String(v.__err).slice(0, 600)); return { __err: v.__err }; }
  if (v && v.__timeout) { console.log('  !! eval timeout'); return { __timeout: true }; }
  try { return JSON.parse(v); } catch (_) { console.log('  !! non-JSON eval result: ' + String(v).slice(0, 300)); return { __raw: v }; }
};
async function waitFor(expr, timeout = 15000, interval = 80) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if ((await EV(expr)) === true) return true; await sleep(interval); }
  return false;
}
const mouse = async (type, x, y, extra) => cmd('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, extra || {}));
const moveMouse = async (x, y) => cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
const clickAt = async (x, y) => { await moveMouse(x, y); await mouse('mousePressed', x, y); await sleep(40); await mouse('mouseReleased', x, y); };
const centerOf = async (sel) => J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,top:r.top,left:r.left,bottom:r.bottom,right:r.right});})()`);
const clickSel = async (sel) => { const c = await centerOf(sel); if (!c || c.x === undefined) { ok(false, 'click target missing: ' + sel, JSON.stringify(c)); return false; } await clickAt(c.x, c.y); return true; };
const touch = async (type, points) => cmd('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id || 1, radiusX: 2, radiusY: 2, force: 1 })) });
const tapAt = async (x, y) => { await touch('touchStart', [{ x, y, id: 1 }]); await sleep(50); await touch('touchEnd', []); await sleep(300); };
const KEYS = {
  ArrowRight: ['ArrowRight', 'ArrowRight', 39], ArrowLeft: ['ArrowLeft', 'ArrowLeft', 37], ArrowUp: ['ArrowUp', 'ArrowUp', 38], ArrowDown: ['ArrowDown', 'ArrowDown', 40],
  Home: ['Home', 'Home', 36], End: ['End', 'End', 35], Escape: ['Escape', 'Escape', 27], Tab: ['Tab', 'Tab', 9], ' ': [' ', 'Space', 32], Enter: ['Enter', 'Enter', 13],
};
const key = async (name) => {
  const k = KEYS[name];
  const text = name === 'Enter' ? '\r' : (name === ' ' ? ' ' : undefined);
  const base = { key: k[0], code: k[1], windowsVirtualKeyCode: k[2], nativeVirtualKeyCode: k[2] };
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base, text !== undefined ? { text } : {}));
  await sleep(30);
  await cmd('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
};
const setViewport = async (w, h, mobile, dsf) => { await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf || 1, mobile: !!mobile }); await cmd('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: 5 }); };
const setUA = async (ua) => cmd('Emulation.setUserAgentOverride', { userAgent: ua });

const STATE = `JSON.stringify((function(){
  var v=document.querySelector('#vStage video');
  var c=window.__playerCtl;
  var d=c?c._debug():null;
  var root=document.getElementById('vCtl');
  var modeBtn=document.getElementById('vCtlMode');
  var panel=document.getElementById('vCtlModeMenu');
  var toast=document.getElementById('vToast');
  var hint=document.getElementById('vHint');
  var hud=document.getElementById('vCtlHud');
  var cancel=document.getElementById('vCancelled');
  var choose=document.getElementById('vChoose');
  var cur=viewer.list[viewer.i]||null;
  var q=(window.PlayerControls&&viewer.list)?window.PlayerControls.videoQueueIndices(viewer.list):[];
  var vids=q.map(function(i){return viewer.list[i].rel;});
  var box=document.getElementById('toastBox');
  return {
    mode:playerMode, open:viewer.open, idx:viewer.i, listLen:(viewer.list||[]).length,
    curRel:cur?cur.rel:null, curKind:cur?cur.kind:null, videoQueue:vids,
    hasVideo:!!v, hasImg:!!document.querySelector('#vStage img'), tag:v&&v.__tag||0,
    paused:v?v.paused:null, ended:v?v.ended:null, t:v?v.currentTime:null, dur:v?v.duration:null, ready:v?v.readyState:0,
    src:v?(v.currentSrc||v.src||''):'',
    dbg:d,
    rootCls:root?root.className:null, rootInert:root?root.hasAttribute('inert'):null,
    viewerCls:document.getElementById('viewer').className,
    vchromeHidden:document.getElementById('viewer').classList.contains('vchrome-hidden'),
    pseudo:document.getElementById('viewer').classList.contains('vfs-pseudo'),
    vfsNative:document.getElementById('viewer').classList.contains('vfs-native'),
    vfsVideo:document.getElementById('viewer').classList.contains('vfs-video'),
    fsEl:document.fullscreenElement?document.fullscreenElement.id:null,
    isFullscreenLike:c?c.isFullscreenLike():false,
    modeLabel:document.getElementById('vCtlModeLabel')?document.getElementById('vCtlModeLabel').textContent:null,
    modeAria:modeBtn?modeBtn.getAttribute('aria-label'):null, modeTitle:modeBtn?modeBtn.title:null,
    modeActive:modeBtn?modeBtn.classList.contains('is-active'):null,
    modeExpanded:modeBtn?modeBtn.getAttribute('aria-expanded'):null,
    panelHidden:panel?panel.hidden:null,
    checked:panel?[].slice.call(panel.querySelectorAll('[data-mode]')).filter(function(b){return b.getAttribute('aria-checked')==='true';}).map(function(b){return b.getAttribute('data-mode');}):[],
    toastCls:toast?toast.className:null, toastTxt:toast?toast.textContent:null,
    hintCls:hint?hint.className:null,
    hudCls:hud?hud.className:null,
    cancelShow:cancel?cancel.classList.contains('show'):false, cancelFail:cancel?cancel.classList.contains('is-fail'):false,
    cancelWhat:document.getElementById('vCanWhat')?document.getElementById('vCanWhat').textContent:null,
    chooseShow:choose?choose.classList.contains('show'):false,
    chooseUse:document.getElementById('vcUse')?document.getElementById('vcUse').textContent:null,
    toastBoxCount:box?box.querySelectorAll('.toast:not(.out)').length:0,
    activeId:document.activeElement?(document.activeElement.id||document.activeElement.getAttribute('data-mode')||document.activeElement.tagName):null,
    focusables:(typeof focusablesIn==='function')?focusablesIn(document.getElementById('viewer')).map(function(e){return e.id||e.className||e.tagName;}):[],
    playLabel:document.getElementById('vCtlPlay')?document.getElementById('vCtlPlay').getAttribute('aria-label'):null,
    pctShow:(function(){var p=document.getElementById('vPct');return p?p.classList.contains('show'):false;})()
  };
})())`;
const snap = () => J(STATE);
const tagVideo = async () => EV(`(function(){var v=document.querySelector('#vStage video'); if(v && !v.__tag){ v.__tag = (window.__vSeq = (window.__vSeq || 0) + 1); } return v ? v.__tag : 0;})()`);
const waitPlaying = async (timeout = 9000) => {
  const good = await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.readyState>=2 && !v.paused && !v.ended;})()`, timeout);
  if (good) await tagVideo();
  return good;
};
const openVideo = async (rel, timeout = 10000) => {
  await EV(`(async function(){ await openRel(${JSON.stringify(rel)}); return true; })()`);
  const good = await waitFor(`(function(){var v=document.querySelector('#vStage video'); var cur=viewer.list[viewer.i]; return viewer.open && !!v && !!cur && cur.rel===${JSON.stringify(rel)} && v.readyState>=2 && !v.paused && !v.ended;})()`, timeout);
  if (good) { await tagVideo(); await sleep(60); }
  return good;
};
const closeLb = async () => {
  await EV(`(function(){ if (viewer.open) closeViewer(true); return true; })()`);
  await waitFor(`!viewer.open && !document.querySelector('#vStage video')`, 4000);
  await sleep(150);
};
const setMode = async (m) => EV(`window.__playerCtl.setMode(${JSON.stringify(m)})`);
const nearEnd = async () => EV(`(function(){var v=document.querySelector('#vStage video'); if(!v||!isFinite(v.duration)) return -1; var d=v.duration; v.currentTime=Math.max(0,d-0.15); return d;})()`);
const waitNext = async (prevIdx, expectRel, timeout = 10000) => {
  const good = await waitFor(`(function(){var v=document.querySelector('#vStage video'); var cur=viewer.list[viewer.i]; return viewer.i!==${prevIdx} && !!v && !!cur && cur.rel===${JSON.stringify(expectRel)} && v.readyState>=2 && !v.paused && !v.ended;})()`, timeout);
  if (good) await tagVideo();
  return good;
};
const readLogs = () => {
  let txt = '';
  try { txt += fs.readFileSync(path.join(tmp, 'server.out.log'), 'utf8'); } catch (_) {}
  try { for (const f of fs.readdirSync(path.join(tmp, 'logs'))) txt += fs.readFileSync(path.join(tmp, 'logs', f), 'utf8'); } catch (_) {}
  return txt;
};
const styleOf = async (sel, pseudo) => J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var c=getComputedStyle(e${pseudo ? ',' + JSON.stringify(pseudo) : ''}); return JSON.stringify({display:c.display,height:c.height,width:c.width,borderRadius:c.borderRadius,borderTopWidth:c.borderTopWidth,borderTopColor:c.borderTopColor,borderTopStyle:c.borderTopStyle,borderBottomColor:c.borderBottomColor,top:c.top,bottom:c.bottom,background:c.backgroundColor,color:c.color,fontSize:c.fontSize,fontWeight:c.fontWeight,padL:c.paddingLeft,padR:c.paddingRight,gap:c.columnGap,rowGap:c.rowGap,align:c.alignItems,justify:c.justifyContent,textShadow:c.textShadow,opacity:c.opacity,transform:c.transform,boxShadow:c.boxShadow,overflowY:c.overflowY,maxWidth:c.maxWidth});})()`);
const rectOf = async (sel) => J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(); return JSON.stringify({l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height});})()`);

try {
  const data = path.join(tmp, 'data'), cache = path.join(tmp, 'cache'), logs = path.join(tmp, 'logs'), local = path.join(tmp, 'localappdata');
  for (const d of [data, cache, logs, local]) fs.mkdirSync(d, { recursive: true });
  const outFd = fs.openSync(path.join(tmp, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(tmp, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', outFd, errFd],
    env: { ...process.env, PORT: String(PORT), LANSHELF_DATA: data, LANSHELF_CACHE: cache, LANSHELF_LOG_DIR: logs, LOCALAPPDATA: local, BROWSE_ROOT: media, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1' },
  });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { await sleep(250); try { const rr = await fetch(BASE, { method: 'HEAD', signal: AbortSignal.timeout(1000) }); up = rr.status < 500; } catch (_) {} }
  if (!up) throw new Error('temp server did not start');
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-pm-chrome-'));
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1305,900', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 80 && !target; i++) { await sleep(250); try { const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); target = list.find((t) => t.type === 'page'); } catch (_) {} }
  if (!target) throw new Error('Chrome target not found');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    const d = JSON.parse(ev.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    else if (d.method === 'Runtime.exceptionThrown') pageErrors.push(String((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text));
  });
  await cmd('Runtime.enable'); await cmd('Page.enable');

  const UA_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
  const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 15; sdk_gphone64_x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.219 Mobile Safari/537.36';
  const gotoApp = async (waitMs) => {
    await cmd('Page.navigate', { url: BASE + '?player=custom' });
    await sleep(waitMs === undefined ? 2600 : waitMs);
    return waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode') && typeof viewer !== 'undefined' && viewer && state && state.cfg)`, 12000);
  };

  /* ============================================================ B1. desktop control + panel */
  console.log('--- B1. mode button, panel, keyboard, hold (desktop 1305x900) ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(2600);
  await EV(`(function(){try{localStorage.removeItem('fb-play-mode');}catch(_){} return true;})()`);
  await cmd('Page.reload'); await sleep(2400);
  ok(await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000), 'app booted in custom mode with mode button');
  /* The automated host prefers a light system theme; the lightbox is a dark room, so pin the
     dark theme for the dark-room visual assertions (light theme is covered separately in B7). */
  await EV(`document.documentElement.setAttribute('data-theme','dark')`); await sleep(150);
  ok(await openVideo('browse/a.mp4'), 'open a.mp4 in custom mode');
  let st = await snap();
  ok(st.mode === 'custom' && st.hasVideo && st.dbg.ready === true, 'custom player active and ready');
  ok(await waitFor(`!!(document.getElementById('vSub') && !document.getElementById('vSub').hidden)`, 8000), 'a.mp4 exposes the subtitle button (external srt)');

  /* DOM order and default state */
  const order = await J(`JSON.stringify([].slice.call(document.querySelectorAll('#vCtl .vctl-row > *')).map(function(e){return e.id||e.className;}))`);
  ok(JSON.stringify(order) === JSON.stringify(['vCtlPlay', 'vCtlTime', 'vctl-gap', 'vCtlMute', 'vCtlMode', 'vCtlFs']),
    'bottom row order is play, time, gap, mute, mode, fullscreen', order);
  const rel = await J(`JSON.stringify({muteNext:document.getElementById('vCtlMute').nextElementSibling.id, modeNext:document.getElementById('vCtlMode').nextElementSibling.id})`);
  ok(rel.muteNext === 'vCtlMode' && rel.modeNext === 'vCtlFs', 'mode button sits between mute and fullscreen', rel);
  ok(st.modeLabel === '播完停止' && st.modeAria === '播放模式: 播完停止, 点击更改' && st.modeTitle === '播放模式: 播完停止, 点击更改',
    'default mode text and ASCII aria-label/title are exact', [st.modeLabel, st.modeAria, st.modeTitle]);
  ok(st.modeActive === false && st.modeExpanded === 'false', 'default stop is not active and panel is closed');
  ok(await EV(`document.getElementById('vCtlMode').getAttribute('aria-haspopup')`) === 'menu', 'mode button has aria-haspopup=menu');
  const panelDom = await J(`JSON.stringify((function(){var p=document.getElementById('vCtlModeMenu'); var kids=[].slice.call(p.children); return {tag:p.tagName, role:p.getAttribute('role'), aria:p.getAttribute('aria-label'), hidden:p.hidden, count:kids.length, roles:kids.map(function(b){return b.getAttribute('role');}), txt:kids.map(function(b){return b.querySelector('.vtxt').textContent;}), accNames:kids.map(function(b){return b.textContent.replace(/^1/, '');}), spans:kids.map(function(b){return [].slice.call(b.children).map(function(s){return s.className;});}), heads:p.querySelectorAll('.vhead,.vsep,.panel-title,.ov-mode-desc,.ov-mode-check').length, parent:p.parentElement.id};})())`);
  ok(panelDom.tag === 'DIV' && panelDom.role === 'menu' && panelDom.aria === '播放模式' && panelDom.hidden === true && panelDom.parent === 'vCtl',
    'mode panel is a hidden role=menu labelled 播放模式 inside #vCtl', { role: panelDom.role, aria: panelDom.aria, parent: panelDom.parent });
  ok(panelDom.count === 5 && panelDom.roles.every((r) => r === 'menuitemradio'), 'panel has exactly five direct menuitemradio buttons', panelDom.roles);
  ok(JSON.stringify(panelDom.txt) === JSON.stringify(MODE_NAMES), 'panel item names are the five four-character names in fixed order', panelDom.txt);
  ok(JSON.stringify(panelDom.accNames) === JSON.stringify(MODE_NAMES), 'the icon digit 1 is aria-hidden and does not join the item name', panelDom.accNames);
  ok(panelDom.spans.every((s) => s.length === 2 && s[0] === 'ov-mode-ico' && s[1] === 'vtxt'), 'each item has only an icon span and a text span (no description/check column)', panelDom.spans[0]);
  ok(panelDom.heads === 0, 'panel has no visible title, subtitle, separator or check element');
  ok(JSON.stringify(st.checked) === '["stop"]', 'only the current mode is aria-checked', st.checked);

  let mb = await styleOf('#vCtlMode');
  ok(mb.width === '112px' && mb.height === '32px' && mb.borderRadius === '8px' && mb.gap === '6px' && mb.padL === '6px' && mb.padR === '6px' && mb.fontSize === '12.5px' && mb.fontWeight === '500',
    'desktop mode button is 112x32, radius 8, gap 6, padding 0 6, 12.5px/500', { w: mb.width, h: mb.height, r: mb.borderRadius, gap: mb.gap, pad: mb.padL, fs: mb.fontSize, fw: mb.fontWeight });
  ok(mb.background === 'rgba(0, 0, 0, 0)' && mb.borderTopColor === 'rgba(0, 0, 0, 0)' && mb.color === 'rgb(242, 246, 251)', 'default stop is transparent ghost with #f2f6fb text', { bg: mb.background, bd: mb.borderTopColor, c: mb.color });
  const caret = await styleOf('#vCtlMode .vcaret');
  const caretAttrs = await J(`JSON.stringify((function(){var c=document.querySelector('#vCtlMode .vcaret'); var p=c.querySelector('path'); return {vb:c.getAttribute('viewBox'), w:c.getAttribute('width'), h:c.getAttribute('height'), d:p.getAttribute('d'), fill:p.getAttribute('fill'), stroke:p.getAttribute('stroke'), sw:p.getAttribute('stroke-width'), lc:p.getAttribute('stroke-linecap'), lj:p.getAttribute('stroke-linejoin')};})())`);
  ok(caretAttrs.vb === '0 0 24 24' && caretAttrs.w === '11' && caretAttrs.h === '11' && caretAttrs.d === 'M6 9l6 6 6-6' && caretAttrs.fill === 'none' && caretAttrs.stroke === 'currentColor' && caretAttrs.sw === '2' && caretAttrs.lc === 'round' && caretAttrs.lj === 'round',
    'caret is the shared 11x11 24-viewBox chevron path with stroke 2 round', caretAttrs);
  ok(caret.opacity === '0.75' && (caret.transform === 'none' || caret.transform === 'matrix(1, 0, 0, 1, 0, 0)'), 'closed caret points down at opacity .75', { op: caret.opacity, tf: caret.transform });
  const iconBox = await J(`JSON.stringify((function(){var i=document.querySelector('#vCtlModeIco'); var s=i.querySelector('svg'); return {w:i.getBoundingClientRect().width,h:i.getBoundingClientRect().height,sw:s.getBoundingClientRect().width,sh:s.getBoundingClientRect().height,html:s.outerHTML.slice(0,60)};})())`);
  ok(near(iconBox.w, 20, 0.6) && near(iconBox.h, 20, 0.6) && iconBox.sw === 20 && iconBox.sh === 20 && iconBox.html.indexOf('<svg viewBox="0 0 24 24"') === 0, 'default mode icon renders 20x20', iconBox);
  const labelFit = await J(`JSON.stringify((function(){var l=document.getElementById('vCtlModeLabel'); return {sw:l.scrollWidth,cw:l.clientWidth,w:l.getBoundingClientRect().width};})())`);
  ok(labelFit.sw <= labelFit.cw + 1 && near(labelFit.w, 50, 1), 'four-character label fits its fixed 4em box', labelFit);

  /* hover default ghost */
  let mc = await centerOf('#vCtlMode');
  await moveMouse(mc.x, mc.y); await sleep(220);
  mb = await styleOf('#vCtlMode');
  ok(mb.background === 'rgba(255, 255, 255, 0.16)' && mb.borderTopColor === 'rgba(0, 0, 0, 0)' && mb.color === 'rgb(255, 255, 255)', 'hover on default stop: white .16 fill, transparent border, white text', { bg: mb.background, bd: mb.borderTopColor, c: mb.color });
  await moveMouse(4, 4); await sleep(220);
  mb = await styleOf('#vCtlMode');
  ok(mb.background === 'rgba(0, 0, 0, 0)', 'moving away restores the transparent ghost');

  /* open panel by real click, styles and position */
  const muteBefore = await rectOf('#vCtlMute'); const fsBefore = await rectOf('#vCtlFs');
  ok(await clickSel('#vCtlMode'), 'click mode button');
  await sleep(300);
  st = await snap();
  ok(st.panelHidden === false && st.modeExpanded === 'true' && st.dbg.modeOpen === true && st.dbg.menuOpen === true, 'panel opens, aria-expanded=true, modeOpen/menuOpen true', { hidden: st.panelHidden, exp: st.modeExpanded, dbg: { m: st.dbg.menuOpen, mo: st.dbg.modeOpen } });
  const ps = await styleOf('#vCtlModeMenu');
  ok(ps.background === 'rgb(21, 26, 33)' && ps.borderTopColor === 'rgb(42, 51, 63)' && ps.borderRadius === '10px' && ps.padL === '4px' && ps.padR === '4px' && ps.gap === '1px' && /rgba\(0, 0, 0, 0\.55\) 0px 12px 30px/.test(ps.boxShadow),
    'panel uses .vmenu dark surface: bg2/line/radius 10/padding 4/gap 1/menu shadow', { bg: ps.background, bd: ps.borderTopColor, r: ps.borderRadius, pad: ps.padL, gap: ps.gap, sh: ps.boxShadow });
  ok(ps.width === '116px' && ps.height === '174px' && ps.overflowY === 'auto', 'desktop panel is 116x174 with vertical scroll allowed', { w: ps.width, h: ps.height });
  const pr = await rectOf('#vCtlModeMenu'); const mbr = await rectOf('#vCtlMode');
  ok(near(pr.b, mbr.t - 6, 1.5) && near(pr.r, mbr.r, 1.5), 'panel opens above the bottom button with 6px gap and right edges aligned', { panel: pr, btn: mbr });
  ok(pr.l >= 7 && pr.r <= 1305 - 7 && pr.t >= 7, 'panel stays inside the viewport', pr);
  const itemS = await styleOf('#vCtlModeMenu [data-mode="stop"]');
  ok(itemS.height === '32px' && itemS.borderRadius === '7px' && itemS.fontSize === '13px' && itemS.padL === '12px' && itemS.padR === '12px' && itemS.gap === '10px',
    'desktop item is 32px high, radius 7, 13px, padding 0 12, gap 10', { h: itemS.height, r: itemS.borderRadius, fs: itemS.fontSize, pad: itemS.padL, gap: itemS.gap });
  ok(itemS.fontWeight === '600' && itemS.color === 'rgb(230, 235, 242)' && itemS.background === 'rgba(0, 0, 0, 0)', 'selected item: weight 600, fg color, no row background', { fw: itemS.fontWeight, c: itemS.color, bg: itemS.background });
  const selBefore = await styleOf('#vCtlModeMenu [data-mode="stop"]', '::before');
  ok(selBefore.width === '2px' && selBefore.background === 'rgb(76, 154, 255)' && selBefore.top === '6px' && selBefore.bottom === '6px', 'selected item has the 2px accent bar inset 6px', selBefore);
  const itemU = await styleOf('#vCtlModeMenu [data-mode="order"]');
  ok(itemU.fontWeight === '400' && itemU.color === 'rgb(154, 167, 184)' && itemU.background === 'rgba(0, 0, 0, 0)', 'unselected item: weight 400, fg2 color, no row background', { fw: itemU.fontWeight, c: itemU.color, bg: itemU.background });
  const barU = await EV(`(function(){var c=getComputedStyle(document.querySelector('#vCtlModeMenu [data-mode="order"]'),'::before'); return c.content;})()`);
  ok(barU === 'none' || barU === 'normal' || barU === '', 'unselected item has no accent bar', barU);
  const expBtn = await styleOf('#vCtlMode');
  ok(expBtn.background === 'rgba(255, 255, 255, 0.16)' && expBtn.borderTopColor === 'rgb(76, 154, 255)' && expBtn.color === 'rgb(230, 235, 242)', 'default mode expanded: white .16 fill, accent border, fg text', { bg: expBtn.background, bd: expBtn.borderTopColor, c: expBtn.color });
  const expCaret = await styleOf('#vCtlMode .vcaret');
  ok(expCaret.opacity === '1' && /matrix\(-1,\s*0,\s*0,\s*-1/.test(expCaret.transform), 'expanded caret rotates 180 degrees and reaches opacity 1', { op: expCaret.opacity, tf: expCaret.transform });
  ok(st.activeId === 'stop', 'opening focuses the currently checked item', st.activeId);

  /* keyboard navigation inside the panel */
  await key('ArrowDown'); await sleep(80);
  let act = await EV(`document.activeElement.getAttribute('data-mode')`);
  ok(act === 'one', 'ArrowDown moves stop -> one', act);
  await key('End'); await sleep(80);
  act = await EV(`document.activeElement.getAttribute('data-mode')`);
  ok(act === 'shuffle', 'End moves to the last item', act);
  await key('ArrowDown'); await sleep(80);
  act = await EV(`document.activeElement.getAttribute('data-mode')`);
  ok(act === 'stop', 'ArrowDown wraps from the last item to the first', act);
  await key('ArrowUp'); await sleep(80);
  act = await EV(`document.activeElement.getAttribute('data-mode')`);
  ok(act === 'shuffle', 'ArrowUp wraps from the first item to the last', act);
  await key('Home'); await sleep(80);
  act = await EV(`document.activeElement.getAttribute('data-mode')`);
  ok(act === 'stop', 'Home moves to the first item', act);
  const idxBefore = st.idx;
  await key('Escape'); await sleep(250);
  st = await snap();
  ok(st.panelHidden === true && st.modeExpanded === 'false' && st.dbg.modeOpen === false && st.dbg.menuOpen === false, 'Escape closes the panel without changing the mode', { hidden: st.panelHidden, mode: st.modeLabel, dbg: st.dbg.modeOpen });
  ok(st.modeLabel === '播完停止' && st.activeId === 'vCtlMode' && st.idx === idxBefore, 'Escape keeps stop and returns focus to the mode button', { label: st.modeLabel, active: st.activeId });
  ok(await EV(`(function(){var v=document.querySelector('#vStage video'); return v && v.paused===false;})()`) === true, 'keyboard navigation inside the panel never toggled playback');
  const muteAfter = await rectOf('#vCtlMute'); const fsAfter = await rectOf('#vCtlFs');
  ok(JSON.stringify(muteBefore) === JSON.stringify(muteAfter) && JSON.stringify(fsBefore) === JSON.stringify(fsAfter), 'opening/closing the panel never moves mute or fullscreen');

  /* keyboard open: Enter on focused button, Space confirms */
  await EV(`document.getElementById('vCtlMode').focus()`);
  await key('Enter'); await sleep(250);
  st = await snap();
  ok(st.panelHidden === false && st.dbg.modeOpen === true && st.activeId === 'stop', 'Enter on the mode button opens the panel on the checked item', { hidden: st.panelHidden, active: st.activeId });
  await key('ArrowDown'); await sleep(80);
  await key('Enter'); await sleep(300);
  st = await snap();
  ok(st.panelHidden === true && st.modeLabel === '循环播放' && st.modeAria === '播放模式: 循环播放, 点击更改' && st.modeActive === true && st.dbg.mode === 'one',
    'ArrowDown + Enter applies 循环播放, updates text/aria/active state and closes', { label: st.modeLabel, aria: st.modeAria, active: st.modeActive });
  ok(st.activeId === 'vCtlMode' && st.idx === idxBefore && st.dbg.menuOpen === false, 'confirming returns focus to the button and keeps the current video/index');
  ok(await EV(`(function(){var v=document.querySelector('#vStage video'); return v && v.paused===false;})()`) === true, 'Enter inside the panel did not pause the video');

  /* active capsule + hover + expanded-active + switching back (blur the keyboard focus first) */
  await EV(`(function(){ if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()`);
  await moveMouse(4, 4); await sleep(220);
  let ab = await styleOf('#vCtlMode');
  ok(ab.background === 'rgba(76, 154, 255, 0.19)' && ab.borderTopColor === 'rgba(126, 184, 255, 0.4)' && ab.color === 'rgb(238, 246, 255)', 'active mode: blue .19 fill, blue .4 border, #eef6ff text', { bg: ab.background, bd: ab.borderTopColor, c: ab.color });
  let ic = await styleOf('#vCtlModeIco');
  ok(ic.color === 'rgb(143, 196, 255)', 'active mode icon is #8fc4ff', ic.color);
  mc = await centerOf('#vCtlMode');
  await moveMouse(mc.x, mc.y); await sleep(220);
  ab = await styleOf('#vCtlMode');
  ok(ab.background === 'rgba(76, 154, 255, 0.27)' && ab.borderTopColor === 'rgba(126, 184, 255, 0.5)' && ab.color === 'rgb(255, 255, 255)', 'active hover: blue .27 fill, accent-line border, white text', { bg: ab.background, bd: ab.borderTopColor, c: ab.color });
  ok(await clickSel('#vCtlMode'), 'click active mode button to open panel');
  await sleep(300);
  let ae = await styleOf('#vCtlMode');
  ok(ae.background === 'rgba(76, 154, 255, 0.22)' && ae.borderTopColor === 'rgb(76, 154, 255)' && ae.color === 'rgb(238, 246, 255)', 'active mode expanded: blue .22 fill, accent border, #eef6ff', { bg: ae.background, bd: ae.borderTopColor, c: ae.color });
  mc = await centerOf('#vCtlMode'); await moveMouse(mc.x, mc.y); await sleep(220);
  ae = await styleOf('#vCtlMode');
  ok(ae.background === 'rgba(76, 154, 255, 0.22)' && ae.borderTopColor === 'rgb(76, 154, 255)' && ae.color === 'rgb(238, 246, 255)', 'hover does not override the expanded active appearance', { bg: ae.background, bd: ae.borderTopColor });
  const checkedOne = await snap();
  ok(JSON.stringify(checkedOne.checked) === '["one"]', 'panel reflects the newly applied mode as checked', checkedOne.checked);
  const iconByMode = {};
  for (const m of MODE_IDS) {
    iconByMode[m] = await EV(`(function(){var c=window.__playerCtl; c.setMode(${JSON.stringify(m)}); return document.getElementById('vCtlModeIco').innerHTML;})()`);
  }
  ok(new Set(Object.values(iconByMode)).size === 5 && Object.keys(iconByMode).every((k) => /^<svg viewBox="0 0 24 24" width="20" height="20"/.test(iconByMode[k] || ''))
    && />1<\/text>/.test(iconByMode.one) && !/>1<\/text>/.test(iconByMode.list) && iconByMode.stop.indexOf('fill="currentColor"') > 0 && iconByMode.shuffle.indexOf('M15 15l6 6') > 0,
    'all five modes render their own distinct icon', Object.keys(iconByMode).map((k) => k + ':' + (iconByMode[k] || '').length));
  ok(await EV(`window.__playerCtl.setMode('stop')`) === true, 'setMode back to stop');
  await EV(`window.__playerCtl.closeModeMenu(false)`); await sleep(180);
  await EV(`(function(){ if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()`);
  await moveMouse(4, 4); await sleep(220);
  ab = await styleOf('#vCtlMode');
  ok(ab.background === 'rgba(0, 0, 0, 0)' && ab.borderTopColor === 'rgba(0, 0, 0, 0)' && ab.color === 'rgb(242, 246, 251)', 'switching back to stop restores the transparent ghost', { bg: ab.background, bd: ab.borderTopColor });

  /* no mode-switch toast / HUD */
  await clickSel('#vCtlMode'); await sleep(200);
  ok(await clickSel('#vCtlModeMenu [data-mode="order"]'), 'click 顺序播放 item');
  await sleep(350);
  st = await snap();
  ok(st.modeLabel === '顺序播放' && st.modeAria === '播放模式: 顺序播放, 点击更改' && st.panelHidden === true && st.modeActive === true && st.activeId === 'vCtlMode', 'clicking an item applies it, updates button/aria and closes with focus back', { label: st.modeLabel, active: st.activeId });
  ok(st.toastBoxCount === 0 && !/show/.test(st.toastCls || '') && !/show/.test(st.hintCls || '') && !/show/.test(st.hudCls || ''), 'switching mode shows no toast, hint or HUD', { box: st.toastBoxCount, toast: st.toastCls, hint: st.hintCls, hud: st.hudCls });
  const visibleModeTitles = await EV(`(function(){var p=document.getElementById('vCtlModeMenu'); var vis=p && !p.hidden && p.offsetParent!==null; return vis;})()`);
  ok(visibleModeTitles === false, 'no visible 播放模式 heading exists after switching');
  const sameTag = st.tag;
  ok(await clickSel('#vCtlMode'), 'reopen panel to click the already-selected mode');
  await sleep(200);
  await clickSel('#vCtlModeMenu [data-mode="order"]'); await sleep(250);
  st = await snap();
  ok(st.modeLabel === '顺序播放' && st.panelHidden === true && st.tag === sameTag && st.dbg.mode === 'order', 'clicking the current mode only closes the panel (same video element, same mode)', { label: st.modeLabel, tag: st.tag });

  /* outside click closes without changing mode; clicking the video while paused does not toggle playback */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); return true;})()`);
  await sleep(200);
  await EV(`window.__playerCtl.wake()`); await sleep(120);
  await clickSel('#vCtlMode'); await sleep(250);
  const vr0 = await rectOf('#vStage video');
  await clickAt(vr0.l + vr0.w / 2, vr0.t + vr0.h / 2); await sleep(350);
  st = await snap();
  ok(st.panelHidden === true && st.dbg.modeOpen === false && st.modeLabel === '顺序播放' && st.paused === true, 'clicking outside (on the video) closes the panel and does not toggle pause', { hidden: st.panelHidden, paused: st.paused, mode: st.modeLabel });

  /* clicking the mode button again closes without change */
  await EV(`window.__playerCtl.wake()`); await sleep(120);
  await clickSel('#vCtlMode'); await sleep(250);
  await clickSel('#vCtlMode'); await sleep(250);
  st = await snap();
  ok(st.panelHidden === true && st.dbg.modeOpen === false && st.modeLabel === '顺序播放', 'clicking the mode button again closes the panel without changing the mode');

  /* subtitle menu <-> mode panel mutex */
  ok(await clickSel('#vSub'), 'open subtitle menu');
  await sleep(300);
  ok(await EV(`subOpen()`) === true && (await snap()).dbg.menuOpen === true, 'subtitle menu is open');
  ok(await clickSel('#vCtlMode'), 'click mode button while subtitle menu open');
  await sleep(300);
  st = await snap();
  ok(st.panelHidden === false && st.dbg.modeOpen === true && (await EV(`subOpen()`) === false) && st.dbg.menuOpen === true, 'opening the mode panel closes the subtitle menu and keeps the hold', { sub: await EV(`subOpen()`), dbg: { m: st.dbg.menuOpen, mo: st.dbg.modeOpen } });
  ok(await clickSel('#vSub'), 'click subtitle button while mode panel open');
  await sleep(350);
  st = await snap();
  ok(st.panelHidden === true && st.dbg.modeOpen === false && (await EV(`subOpen()`) === true) && st.dbg.menuOpen === true, 'opening the subtitle menu closes the mode panel and holds via the subtitle menu', { sub: await EV(`subOpen()`), dbg: { m: st.dbg.menuOpen, mo: st.dbg.modeOpen } });
  await clickSel('#vSub'); await sleep(250);

  /* transient hints are dismissed when the panel opens; conversion progress is not touched */
  await EV(`(function(){ subHint('测试瞬时提示', 6000); showViewerHint('临时说明'); var p=document.getElementById('vPct'); if(!p){p=document.createElement('div');p.id='vPct';vEl.appendChild(p);} p.classList.add('show'); return true; })()`);
  await sleep(120);
  ok(await EV(`(function(){var t=document.getElementById('vToast'); var h=document.getElementById('vHint'); return !!(t&&t.classList.contains('show')) && !!(h&&h.classList.contains('show'));})()`) === true, 'transient toast and hint are showing before opening the panel');
  await EV(`window.__playerCtl.wake()`); await sleep(100);
  await clickSel('#vCtlMode'); await sleep(300);
  st = await snap();
  ok(!/show/.test(st.toastCls || '') && !/show/.test(st.hintCls || '') && st.pctShow === true, 'opening the mode panel hides #vToast and #vHint but leaves #vPct progress visible', { toast: st.toastCls, hint: st.hintCls, pct: st.pctShow });
  await EV(`(function(){var p=document.getElementById('vPct'); if(p) p.classList.remove('show'); return true;})()`);
  await EV(`window.__playerCtl.closeModeMenu(false)`); await sleep(150);
  await closeLb();

  /* ============================================================ B2. five modes with real ended */
  console.log('--- B2. five playback modes with real natural endings ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  if (!(await EV(`!!(window.__playerCtl && viewer && state)`))) await gotoApp();

  /* stop: full natural playback without seeking */
  await setMode('stop'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'stop: open a.mp4');
  st = await snap(); let base = st.dbg.naturalEndCount; let tagA = st.tag;
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended && v.paused;})()`, 8000), 'stop: a.mp4 reaches a real natural ended state (full playback)');
  await sleep(150);
  st = await snap();
  ok(st.idx === 0 && st.curRel === 'browse/a.mp4' && st.tag === tagA && st.dbg.naturalEndCount === base + 1, 'stop: stays on a.mp4, same video element, naturalEndCount +1', { idx: st.idx, tag: st.tag, count: st.dbg.naturalEndCount });
  ok(st.ended === true && st.paused === true && st.playLabel === '重播', 'stop: ended replay state with 重播 label', { ended: st.ended, paused: st.paused, label: st.playLabel });
  await sleep(1100);
  st = await snap();
  ok(st.idx === 0 && st.tag === tagA && st.dbg.naturalEndCount === base + 1 && st.curRel === 'browse/a.mp4', 'stop: no next video loads after the end', { idx: st.idx, count: st.dbg.naturalEndCount });
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('ended')); v.dispatchEvent(new Event('ended')); return true;})()`);
  await sleep(250);
  st = await snap();
  ok(st.dbg.naturalEndCount === base + 1 && st.idx === 0, 'repeated ended events at the same end point do not fire again', { count: st.dbg.naturalEndCount, idx: st.idx });

  /* one: replay the same video element, twice */
  await setMode('one'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'one: open a.mp4');
  st = await snap(); base = st.dbg.naturalEndCount; tagA = st.tag;
  await nearEnd();
  ok(await waitFor(`(function(){var c=window.__playerCtl._debug(); var v=document.querySelector('#vStage video'); return c.naturalEndCount>=${base + 1} && !!v && !v.paused && !v.ended;})()`, 5000), 'one: first natural end replays and plays again');
  await sleep(120);
  st = await snap();
  ok(st.idx === 0 && st.tag === tagA && st.paused === false && st.ended === false && st.dbg.naturalEndCount === base + 1, 'one: same element replays in place (no reload, index unchanged)', { idx: st.idx, tag: st.tag, count: st.dbg.naturalEndCount });
  await nearEnd();
  ok(await waitFor(`(function(){var c=window.__playerCtl._debug(); var v=document.querySelector('#vStage video'); return c.naturalEndCount>=${base + 2} && !!v && !v.paused && !v.ended;})()`, 5000), 'one: second natural end replays again');
  await sleep(120);
  st = await snap();
  ok(st.idx === 0 && st.tag === tagA && st.dbg.naturalEndCount === base + 2, 'one: two consecutive rounds keep the same video element and increment once per round', { tag: st.tag, count: st.dbg.naturalEndCount });
  ok(!/show/.test(st.toastCls || ''), 'one: loop replay shows no auto-next toast', st.toastCls);

  /* order: a -> b -> c -> d then stop at the last video */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'order: open a.mp4');
  st = await snap(); base = st.dbg.naturalEndCount; tagA = st.tag;
  await EV(`window.__oldV = document.querySelector('#vStage video')`);
  await nearEnd();
  ok(await waitNext(0, 'browse/b.mp4'), 'order: a ends -> b auto-opens and plays');
  st = await snap(); let tagB = st.tag;
  ok(st.idx === 1 && tagB !== tagA && st.dbg.naturalEndCount === base + 1, 'order: index 0 -> 1, new element, one increment', { idx: st.idx, tag: tagB, count: st.dbg.naturalEndCount });
  ok(/show/.test(st.toastCls || '') && st.toastTxt === '即将播放下一部', 'auto-next shows the brief 即将播放下一部 hint', { cls: st.toastCls, txt: st.toastTxt });
  await EV(`(function(){try{window.__oldV.dispatchEvent(new Event('ended')); window.__oldV.dispatchEvent(new Event('ended'));}catch(_){} return true;})()`);
  await sleep(200);
  st = await snap();
  ok(st.idx === 1 && st.dbg.naturalEndCount === base + 1 && st.curRel === 'browse/b.mp4', 'late ended events from the old element cannot skip another video', { idx: st.idx, count: st.dbg.naturalEndCount });
  await nearEnd();
  ok(await waitNext(1, 'browse/c.mp4'), 'order: b ends -> c auto-opens and plays');
  await nearEnd();
  ok(await waitNext(2, 'browse/d.mp4'), 'order: c ends -> d auto-opens and plays');
  await nearEnd();
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended && v.paused && viewer.i===3;})()`, 5000), 'order: last video d ends and stops');
  await sleep(150);
  st = await snap();
  ok(st.idx === 3 && st.curRel === 'browse/d.mp4' && st.dbg.naturalEndCount === base + 4 && st.ended === true && st.playLabel === '重播', 'order: stops at d with replay state, exactly four increments for four ends', { idx: st.idx, count: st.dbg.naturalEndCount });
  await sleep(1000);
  st = await snap();
  ok(st.idx === 3 && st.dbg.naturalEndCount === base + 4 && st.curRel === 'browse/d.mp4', 'order: does not wrap back to a after the last video', { idx: st.idx, count: st.dbg.naturalEndCount });

  /* list: c -> d -> a -> b (queue first video, skipping images/audio at the tail) */
  await setMode('list'); await closeLb();
  ok(await openVideo('browse/c.mp4'), 'list: open c.mp4');
  st = await snap(); base = st.dbg.naturalEndCount;
  await nearEnd();
  ok(await waitNext(2, 'browse/d.mp4'), 'list: c ends -> d');
  await nearEnd();
  ok(await waitNext(3, 'browse/a.mp4'), 'list: last video d wraps to the first video a (not an image/audio)');
  st = await snap();
  ok(st.idx === 0 && st.curRel === 'browse/a.mp4' && st.dbg.naturalEndCount === base + 2 && st.curKind === 'video', 'list: wraps to index 0 and keeps playing video', { idx: st.idx, count: st.dbg.naturalEndCount });
  await nearEnd();
  ok(await waitNext(0, 'browse/b.mp4'), 'list: a ends -> b, continuous playback');
  await closeLb();

  /* list with a leading image: wraps to the first video, never the image */
  ok(await openVideo('browse/wrap/v2.mp4'), 'list: open wrap/v2.mp4 (directory starts with an image)');
  st = await snap();
  ok(JSON.stringify(st.videoQueue) === JSON.stringify(['browse/wrap/v1.mp4', 'browse/wrap/v2.mp4']) && st.idx === 2, 'wrap directory queue contains only the two videos', st.videoQueue);
  base = st.dbg.naturalEndCount;
  await nearEnd();
  ok(await waitNext(2, 'browse/wrap/v1.mp4'), 'list: last video wraps to the first VIDEO, skipping the leading image');
  st = await snap();
  ok(st.idx === 1 && st.curKind === 'video' && st.hasImg === false && st.dbg.naturalEndCount === base + 1, 'list: wrap lands on v1.mp4, not the image at index 0', { idx: st.idx, kind: st.curKind });
  await closeLb();

  /* shuffle: 4 videos, fairness across rounds and boundary no-repeat */
  await setMode('shuffle'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'shuffle: open a.mp4');
  st = await snap(); base = st.dbg.naturalEndCount;
  ok(JSON.stringify(st.videoQueue) === JSON.stringify(['browse/a.mp4', 'browse/b.mp4', 'browse/c.mp4', 'browse/d.mp4']), 'root queue contains the four videos only (no pic/audio/subdirs)', st.videoQueue);
  const visits = ['browse/a.mp4'];
  for (let k = 0; k < 8; k++) {
    const prevIdx = (await snap()).idx; const prevRel = (await snap()).curRel;
    await nearEnd();
    const moved = await waitFor(`(function(){var v=document.querySelector('#vStage video'); var cur=viewer.list[viewer.i]; return viewer.i!==${prevIdx} && !!v && !!cur && cur.rel!==${JSON.stringify(prevRel)} && v.readyState>=2 && !v.paused && !v.ended;})()`, 10000);
    if (!moved) { ok(false, 'shuffle: transition ' + (k + 1) + ' did not start playing'); break; }
    await tagVideo(); await sleep(40);
    const s = await snap(); visits.push(s.curRel);
  }
  ok(visits.length === 9, 'shuffle: recorded 9 visits across three rounds', visits.map((x) => x.replace('browse/', '').replace('.mp4', '')).join('-'));
  const r1 = visits.slice(0, 4), r2 = visits.slice(4, 8);
  const perm = (a) => JSON.stringify(a.slice().sort()) === JSON.stringify(['browse/a.mp4', 'browse/b.mp4', 'browse/c.mp4', 'browse/d.mp4']);
  ok(r1[0] === 'browse/a.mp4' && perm(r1), 'shuffle: round 1 starts at a and covers each of the four videos exactly once', r1);
  ok(perm(r2), 'shuffle: round 2 covers each of the four videos exactly once', r2);
  ok(r2[0] !== r1[3] && visits[8] !== visits[7], 'shuffle: a new round never starts with the video that just finished', { r1Last: r1[3], r2First: r2[0], r2Last: r2[7], r3First: visits[8] });
  let adjOk = true; for (let k = 1; k < visits.length; k++) if (visits[k] === visits[k - 1]) adjOk = false;
  ok(adjOk, 'shuffle: no video plays twice in a row');
  ok(visits.every((x) => /^browse\/[abcd]\.mp4$/.test(x)), 'shuffle: only videos from the current snapshot play');
  st = await snap();
  ok(st.dbg.naturalEndCount === base + 8, 'shuffle: eight natural ends increment the count exactly eight times', st.dbg.naturalEndCount - base);
  await closeLb();

  /* single-video queue: order stops; one/list/shuffle replay in place */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/sub/child.mp4'), 'single: order opens the only video in sub/');
  st = await snap(); base = st.dbg.naturalEndCount; tagA = st.tag;
  ok(st.listLen === 1 && JSON.stringify(st.videoQueue) === JSON.stringify(['browse/sub/child.mp4']), 'single: queue has one video and no recursion into parent/sibling files', st.videoQueue);
  await nearEnd();
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended && v.paused;})()`, 5000), 'single order: the only video ends and stops');
  await sleep(120); st = await snap();
  ok(st.idx === 0 && st.tag === tagA && st.dbg.naturalEndCount === base + 1 && st.ended === true, 'single order: no replay, no advance, replay UI kept', { tag: st.tag, ended: st.ended });
  await sleep(700); st = await snap();
  ok(st.tag === tagA && st.dbg.naturalEndCount === base + 1, 'single order: stays stopped without looping');
  for (const m of ['one', 'list', 'shuffle']) {
    await setMode(m); await closeLb();
    ok(await openVideo('browse/sub/child.mp4'), 'single ' + m + ': open the only video');
    st = await snap(); base = st.dbg.naturalEndCount; tagA = st.tag;
    await nearEnd();
    const replayed = await waitFor(`(function(){var c=window.__playerCtl._debug(); var v=document.querySelector('#vStage video'); return c.naturalEndCount>=${base + 1} && !!v && !v.paused && !v.ended;})()`, 5000);
    await sleep(100); st = await snap();
    ok(replayed && st.idx === 0 && st.tag === tagA && st.dbg.naturalEndCount === base + 1, 'single ' + m + ': replays the same element in place', { tag: st.tag, count: st.dbg.naturalEndCount - base });
    await closeLb();
  }

  /* ============================================================ B3. mid-play switch, manual nav, mixed list, snapshot */
  console.log('--- B3. mid-play switch, manual navigation, mixed queue, reopened snapshot ---');
  await setMode('stop'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'switch: open a.mp4 in stop');
  st = await snap(); const tagS = st.tag; const t1 = st.t;
  await clickSel('#vCtlMode'); await sleep(200);
  await clickSel('#vCtlModeMenu [data-mode="order"]'); await sleep(300);
  st = await snap();
  ok(st.dbg.mode === 'order' && st.tag === tagS && st.paused === false && st.t >= t1 && st.idx === 0, 'mid-play switch to order keeps the same element, playing, without resetting progress', { t1, t2: st.t, tag: st.tag, mode: st.dbg.mode });
  base = st.dbg.naturalEndCount;
  await nearEnd();
  ok(await waitNext(0, 'browse/b.mp4'), 'mid-play switch: the next natural end follows the newly selected order mode');
  await clickSel('#vCtlMode'); await sleep(200);
  await clickSel('#vCtlModeMenu [data-mode="stop"]'); await sleep(250);
  st = await snap(); const idxB = st.idx; base = st.dbg.naturalEndCount;
  ok(st.dbg.mode === 'stop' && st.idx === 1, 'switch back to stop while b plays');
  await nearEnd();
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended && v.paused && viewer.i===${idxB};})()`, 5000), 'switch back to stop: b ends in place');
  await sleep(150); st = await snap();
  ok(st.idx === idxB && st.dbg.naturalEndCount === base + 1 && st.curRel === 'browse/b.mp4', 'stop after switch: no auto-next for the new mode', { idx: st.idx, count: st.dbg.naturalEndCount });
  await closeLb();

  /* manual nav in shuffle: list order, then bag rebuilt without the new current */
  await setMode('shuffle'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'manual shuffle: open a.mp4');
  await EV(`step(1)`);
  ok(await waitNext(0, 'browse/b.mp4'), 'manual next in shuffle follows list order a -> b');
  st = await snap(); base = st.dbg.naturalEndCount;
  ok(st.idx === 1 && st.dbg.mode === 'shuffle', 'manual next lands on index 1 (not a random jump)', st.idx);
  await nearEnd();
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return viewer.i!==1 && !!v && !v.paused && v.readyState>=2;})()`, 9000), 'manual shuffle: next natural end auto-advances');
  await tagVideo(); await sleep(80); st = await snap();
  ok(st.idx !== 1 && st.curRel !== 'browse/b.mp4' && st.dbg.naturalEndCount === base + 1, 'manual shuffle: the rebuilt bag does not replay the newly entered video first', { idx: st.idx, rel: st.curRel });
  await closeLb();

  /* manual navigation stays in list order in shuffle: d -> image -> audio -> boundary no-op -> back */
  ok(await openVideo('browse/d.mp4'), 'manual shuffle: open d.mp4 (last video)');
  await EV(`step(1)`); await sleep(350);
  st = await snap();
  ok(st.idx === 4 && st.curRel === 'browse/pic.png' && st.curKind === 'image' && st.hasImg === true, 'manual next after the last video still traverses into the image (manual semantics unchanged)', { idx: st.idx, rel: st.curRel });
  await EV(`step(1)`); await sleep(350);
  st = await snap();
  ok(st.idx === 5 && st.curKind === 'audio', 'manual next continues to the audio item', { idx: st.idx, kind: st.curKind });
  await EV(`step(1)`); await sleep(300);
  st = await snap();
  ok(st.idx === 5 && st.dbg.mode === 'shuffle', 'manual next at the last list item is a no-op even in shuffle/list modes', { idx: st.idx });
  await EV(`step(-1)`); await sleep(350);
  await EV(`step(-1)`);
  ok(await waitNext(4, 'browse/d.mp4'), 'manual previous returns through the image to d.mp4 (list order)');
  await EV(`step(-1)`);
  ok(await waitNext(3, 'browse/c.mp4'), 'manual previous in shuffle goes to c.mp4 (list order, not random)');
  await EV(`step(1)`);
  ok(await waitNext(2, 'browse/d.mp4'), 'manual next in shuffle returns to d.mp4 (list order)');
  await closeLb();

  /* reopened snapshot follows display order (descending sort via the real open path) */
  await setMode('order');
  await EV(`(function(){ state.sort='name:desc'; render({keepScroll:true}); return true; })()`);
  await sleep(300);
  const openedDesc = await EV(`(function(){ var list=sortedFiltered(); var i=list.findIndex(function(x){return x.rel==='browse/d.mp4';}); if(i<0) return false; open(i); return true; })()`);
  ok(openedDesc === true && await waitPlaying(), 'desc sort: open d.mp4 from the sorted display list');
  st = await snap();
  ok(JSON.stringify(st.videoQueue) === JSON.stringify(['browse/d.mp4', 'browse/c.mp4', 'browse/b.mp4', 'browse/a.mp4']), 'reopened lightbox queue follows the descending display order', st.videoQueue);
  await nearEnd();
  ok(await waitNext(0, 'browse/c.mp4'), 'desc sort: order mode goes d -> c, not by filename ascending');
  await closeLb();
  await EV(`(function(){ state.sort='name:asc'; render({keepScroll:true}); return true; })()`);
  await sleep(300);

  /* explicit search/recursive style snapshot: only videos present in the passed list are queued */
  await EV(`(async function(){ await load('browse/sub', {fromHistory:true}); window.__childEntry = state.items.find(function(x){return x.rel==='browse/sub/child.mp4';}); await load('browse', {fromHistory:true}); window.__aEntry = state.items.find(function(x){return x.rel==='browse/a.mp4';}); return true; })()`);
  await sleep(250);
  await setMode('order'); await closeLb();
  await EV(`(function(){ openViewer([window.__aEntry, window.__childEntry], 0); return true; })()`);
  ok(await waitPlaying(), 'snapshot: open a two-entry custom list [a.mp4, sub/child.mp4]');
  st = await snap();
  ok(st.listLen === 2 && JSON.stringify(st.videoQueue) === JSON.stringify(['browse/a.mp4', 'browse/sub/child.mp4']), 'snapshot: queue is exactly the two passed videos, no scanning of other files', st.videoQueue);
  base = st.dbg.naturalEndCount;
  await nearEnd();
  ok(await waitNext(0, 'browse/sub/child.mp4'), 'snapshot: a ends -> the passed child.mp4 plays');
  await nearEnd();
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended && viewer.i===1;})()`, 5000), 'snapshot: last entry ends and stops (does not extend to root files)');
  await sleep(120); st = await snap();
  ok(st.idx === 1 && st.dbg.naturalEndCount === base + 2 && st.curRel === 'browse/sub/child.mp4', 'snapshot: only the two snapshot videos played', { idx: st.idx, count: st.dbg.naturalEndCount });
  await closeLb();

  /* ============================================================ B4. boundaries: close, chooser, failure, error, seek end */
  console.log('--- B4. close, conversion chooser, failure, current error, manual seek to end ---');
  await setMode('list'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'close: open a.mp4 in list mode');
  base = (await snap()).dbg.naturalEndCount;
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=Math.max(0, v.duration-0.4); return true;})()`);
  await sleep(60);
  await EV(`(function(){ closeViewer(true); return true; })()`);
  ok(await waitFor(`!viewer.open && !document.querySelector('#vStage video')`, 3000), 'close: lightbox closes immediately');
  await sleep(1200);
  st = await snap();
  ok(st.open === false && st.hasVideo === false && st.dbg.naturalEndCount === base && !/show/.test(st.toastCls || ''), 'close: no auto-next, no toast and no count increment after closing near the end', { open: st.open, count: st.dbg.naturalEndCount, toast: st.toastCls });

  /* conversion chooser: auto-next stops at #vChoose, never auto-confirms */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/tr/a.mp4'), 'chooser: open tr/a.mp4 (queue a, b-needs.mkv, c)');
  st = await snap(); base = st.dbg.naturalEndCount;
  ok(JSON.stringify(st.videoQueue) === JSON.stringify(['browse/tr/a.mp4', 'browse/tr/b-needs.mkv', 'browse/tr/c.mp4']), 'chooser: tr queue has a, b-needs.mkv, c', st.videoQueue);
  await nearEnd();
  ok(await waitFor(`viewer.i===1 && viewer.list[viewer.i].rel==='browse/tr/b-needs.mkv' && (function(){var c=document.getElementById('vChoose'); return !!(c && c.classList.contains('show'));})()`, 10000), 'chooser: a ends -> b-needs.mkv opens the conversion chooser');
  await sleep(250); st = await snap();
  ok(st.chooseShow === true && st.idx === 1 && /^使用/.test(st.chooseUse || '') && st.dbg.naturalEndCount === base + 1, 'chooser: #vChoose is shown with a 使用... action; no auto confirmation', { show: st.chooseShow, use: st.chooseUse, idx: st.idx });
  await sleep(1600);
  st = await snap();
  ok(st.chooseShow === true && st.idx === 1 && st.dbg.naturalEndCount === base + 1, 'chooser: still waiting after 1.6s, index unchanged, no extra natural end', { show: st.chooseShow, idx: st.idx });
  ok(readLogs().indexOf('开始后台转封装:b-needs.mkv') < 0, 'chooser: server log shows no remux job started before the user confirms');
  await EV(`(function(){ document.getElementById('vcUse').click(); return true; })()`);
  ok(await waitFor(`(function(){var c=document.getElementById('vChoose'); var v=document.querySelector('#vStage video'); return !(c && c.classList.contains('show')) && !!v && v.readyState>=2 && !v.paused && viewer.i===1;})()`, 20000), 'chooser: user confirmation starts the existing flow and b-needs.mkv plays');
  await tagVideo(); await sleep(100); st = await snap();
  ok(st.idx === 1 && st.curRel === 'browse/tr/b-needs.mkv' && st.paused === false && st.chooseShow === false, 'chooser: after confirmation the video plays and the chooser is closed', { idx: st.idx, rel: st.curRel });
  ok(st.dbg.visible === true, 'chooser: after user confirmation the chrome is visible again', { vis: st.dbg.visible });
  await nearEnd();
  ok(await waitNext(1, 'browse/tr/c.mp4'), 'chooser: after user-confirmed playback, the next natural end advances to c.mp4');
  await closeLb();

  /* failure: missing next file stops on the failure card, never skips to the one after */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/fail/x1.mp4'), 'failure: open fail/x1.mp4');
  st = await snap(); base = st.dbg.naturalEndCount;
  fs.unlinkSync(path.join(media, 'fail', 'x2.mp4'));
  await nearEnd();
  ok(await waitFor(`viewer.i===1 && viewer.list[viewer.i].rel==='browse/fail/x2.mp4' && (function(){var c=document.getElementById('vCancelled'); return !!(c && c.classList.contains('show') && c.classList.contains('is-fail'));})()`, 10000), 'failure: missing x2 lands on the failure card');
  await sleep(1700); st = await snap();
  ok(st.idx === 1 && st.curRel === 'browse/fail/x2.mp4' && st.cancelShow === true && st.cancelFail === true && st.open === true, 'failure: stays on the failed item with the fail card', { idx: st.idx, what: st.cancelWhat });
  ok(st.dbg.naturalEndCount === base + 1, 'failure: no automatic skip to x3 and no extra end action', { count: st.dbg.naturalEndCount, idx: st.idx });
  await closeLb();

  /* current video error does not trigger auto-next. First error on a native clip makes the existing
     flow re-plan (force) the same entry; the second error reaches the fail card. */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'error: open a.mp4');
  st = await snap(); base = st.dbg.naturalEndCount;
  const breakVid = `(function(){var v=document.querySelector('#vStage video'); if(!v) return false; v.src='/api/play?rel='+encodeURIComponent('browse/__missing__.mp4'); v.load(); return true;})()`;
  await EV(breakVid);
  await sleep(900);
  st = await snap();
  if (!st.cancelShow) {
    await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused && v.readyState>=2;})()`, 6000);
    await sleep(150);
    await EV(breakVid);
  }
  ok(await waitFor(`(function(){var c=document.getElementById('vCancelled'); return !!(c && c.classList.contains('show') && c.classList.contains('is-fail'));})()`, 8000), 'error: broken current video shows the failure card');
  await sleep(1300); st = await snap();
  ok(st.idx === 0 && st.curRel === 'browse/a.mp4' && st.dbg.naturalEndCount === base, 'error: current video error never acts as a natural end and never advances', { idx: st.idx, count: st.dbg.naturalEndCount, err: st.dbg.error });
  await closeLb();

  /* manual seek to the end shows replay but is not a natural end */
  await setMode('order'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'seekEnded: open a.mp4');
  st = await snap(); base = st.dbg.naturalEndCount;
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime = v.duration; return true;})()`);
  ok(await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended;})()`, 4000), 'seekEnded: seeking to the end reaches ended state');
  await sleep(600); st = await snap();
  ok(st.idx === 0 && st.curRel === 'browse/a.mp4' && st.dbg.naturalEndCount === base && st.ended === true && st.playLabel === '重播', 'seekEnded: manual seek to the end does not auto-advance; replay UI shown', { idx: st.idx, count: st.dbg.naturalEndCount, label: st.playLabel });
  await sleep(700); st = await snap();
  ok(st.idx === 0 && st.dbg.naturalEndCount === base, 'seekEnded: still on a.mp4 after a further wait');
  await closeLb();

  /* ============================================================ B5. preferences */
  console.log('--- B5. preference persistence and fault tolerance ---');
  await setMode('stop'); await closeLb();
  ok(await openVideo('browse/a.mp4'), 'prefs: open a.mp4 for the UI selection');
  await EV(`window.__playerCtl.wake()`); await sleep(150);
  ok(await clickSel('#vCtlMode'), 'prefs: open panel');
  await sleep(200);
  ok(await clickSel('#vCtlModeMenu [data-mode="order"]'), 'prefs: choose 顺序播放 through the UI');
  await sleep(250);
  let store = await J(`JSON.stringify({v:localStorage.getItem('fb-play-mode'), keys:Object.keys(localStorage).filter(function(k){return /^fb-play-mode/.test(k);})})`);
  ok(store.v === 'order' && JSON.stringify(store.keys) === '["fb-play-mode"]', 'prefs: only fb-play-mode is stored with the mode id', store);
  await closeLb();
  await cmd('Page.reload'); await sleep(2400);
  ok(await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000), 'prefs: reload boots custom controls');
  st = await snap();
  ok(st.modeLabel === '顺序播放' && st.modeAria === '播放模式: 顺序播放, 点击更改' && st.modeActive === true && st.dbg.mode === 'order', 'prefs: order mode survives reload (button text/aria/active)', { label: st.modeLabel, mode: st.dbg.mode });
  ok(await openVideo('browse/c.mp4'), 'prefs: open another video after reload');
  st = await snap();
  ok(st.modeLabel === '顺序播放' && st.dbg.mode === 'order', 'prefs: mode still order when opening a different video');
  await closeLb();

  for (const bad of ['{bad', 'nope', '', '{"mode":"nope"}', '123']) {
    await EV(`localStorage.setItem('fb-play-mode', ${JSON.stringify(bad)})`);
    await cmd('Page.reload'); await sleep(2200);
    await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
    st = await snap();
    ok(st.modeLabel === '播完停止' && st.modeAria === '播放模式: 播完停止, 点击更改' && st.modeActive === false && st.dbg.mode === 'stop', 'prefs: stored value ' + JSON.stringify(bad) + ' falls back to stop', { label: st.modeLabel, mode: st.dbg.mode });
  }
  ok(pageErrors.length === 0, 'prefs: invalid stored values produce no uncaught page exceptions', pageErrors.slice(0, 3));

  /* throwing Storage for fb-play-mode must not break init or mode selection */
  const injRes = await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){var g=Storage.prototype.getItem, s=Storage.prototype.setItem; Storage.prototype.getItem=function(k){if(k==='fb-play-mode') throw new Error('blocked'); return g.apply(this, arguments);}; Storage.prototype.setItem=function(k,v){if(k==='fb-play-mode') throw new Error('blocked'); return s.apply(this, arguments);};})();` });
  const injId = injRes && injRes.result ? injRes.result.identifier : null;
  await cmd('Page.reload'); await sleep(2400);
  ok(await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000), 'throw-storage: app still boots and mode button exists');
  st = await snap();
  ok(st.modeLabel === '播完停止' && st.dbg.mode === 'stop', 'throw-storage: defaults to stop without throwing');
  ok(await openVideo('browse/a.mp4'), 'throw-storage: video still opens and plays');
  await EV(`document.getElementById('vCtlMode').click()`); await sleep(200);
  await EV(`document.querySelector('#vCtlModeMenu [data-mode="order"]').click()`); await sleep(250);
  st = await snap();
  ok(st.modeLabel === '顺序播放' && st.dbg.mode === 'order' && st.modeActive === true, 'throw-storage: selecting a mode still updates the button in memory', { label: st.modeLabel, mode: st.dbg.mode });
  ok(await EV(`(function(){try{return localStorage.getItem('fb-play-mode');}catch(e){return 'THREW';}})()`) === 'THREW', 'throw-storage: the injected storage failure is active');
  await closeLb();
  if (injId) await cmd('Page.removeScriptToEvaluateOnNewDocument', { identifier: injId });
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  ok((await snap()).dbg.mode === 'stop', 'throw-storage: the blocked write did not persist (reload falls back to stop)');

  /* shuffle mode persists, the bag does not */
  await EV(`localStorage.removeItem('fb-play-mode')`);
  await setMode('shuffle');
  store = await J(`JSON.stringify({v:localStorage.getItem('fb-play-mode'), keys:Object.keys(localStorage).filter(function(k){return /^fb-play-mode/.test(k);}), raw:JSON.stringify(localStorage)})`);
  ok(store.v === 'shuffle' && JSON.stringify(store.keys) === '["fb-play-mode"]' && !/bag/.test(store.raw), 'prefs: shuffle stores only the mode id, never the bag', { v: store.v, keys: store.keys });
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  st = await snap();
  ok(st.modeLabel === '随机播放' && st.dbg.mode === 'shuffle', 'prefs: shuffle mode survives reload');
  ok(await openVideo('browse/a.mp4'), 'prefs: open a.mp4 after shuffle reload');
  st = await snap();
  ok(JSON.stringify(st.videoQueue) === JSON.stringify(['browse/a.mp4', 'browse/b.mp4', 'browse/c.mp4', 'browse/d.mp4']), 'prefs: shuffle after reload rebuilds its queue from the current snapshot', st.videoQueue);
  await closeLb();
  await setMode('stop');
  ok((await EV(`localStorage.getItem('fb-play-mode')`)) === 'stop', 'prefs: switching back to stop stores the default id');
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  ok((await snap()).dbg.mode === 'stop', 'prefs: stop persists after reload');
  await EV(`localStorage.removeItem('fb-play-mode')`);

  /* ============================================================ B6. quiet auto-next */
  console.log('--- B6. quiet auto-next (windowed + pseudo fullscreen) ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  await setMode('order');
  ok(await openVideo('browse/hold/l1.mp4'), 'quiet windowed: open hold/l1.mp4');
  st = await snap(); base = st.dbg.naturalEndCount; tagA = st.tag;
  ok(st.dbg.visible === true, 'quiet windowed: controls visible right after opening');
  await moveMouse(4, 4); await sleep(3500);
  st = await snap();
  ok(st.dbg.visible === false && !/\bshow\b/.test(st.rootCls || ''), 'quiet windowed: bottom bar auto-hides after 3s of playback', { vis: st.dbg.visible, cls: st.rootCls });
  await nearEnd();
  ok(await waitNext(0, 'browse/hold/l2.mp4'), 'quiet windowed: l1 ends -> l2 auto-opens and plays');
  st = await snap();
  ok(st.idx === 1 && st.dbg.naturalEndCount === base + 1 && st.paused === false && st.dbg.autoAdvance === true, 'quiet windowed: auto-next is playing under the quiet flag', { auto: st.dbg.autoAdvance, count: st.dbg.naturalEndCount });
  ok(st.dbg.visible === false && !/\bshow\b/.test(st.rootCls || ''), 'quiet windowed: auto-next does not force the bottom bar back on', { vis: st.dbg.visible, cls: st.rootCls });
  ok(/show/.test(st.toastCls || '') && st.toastTxt === '即将播放下一部', 'quiet windowed: brief auto-next hint is shown', { cls: st.toastCls, txt: st.toastTxt });
  await sleep(1700);
  st = await snap();
  ok(!/show/.test(st.toastCls || '') && st.dbg.visible === false && st.paused === false && st.tag !== tagA, 'quiet windowed: hint fades after 1.5s, l2 keeps playing, bar stays hidden', { toast: st.toastCls, vis: st.dbg.visible, paused: st.paused });
  const vrW = await rectOf('#vStage video');
  await moveMouse(vrW.l + vrW.w / 2, vrW.t + vrW.h / 2); await sleep(300);
  st = await snap();
  ok(st.dbg.visible === true && /\bshow\b/.test(st.rootCls || '') && st.dbg.autoAdvance === false, 'quiet windowed: mouse move restores the bottom bar and clears the quiet flag', { vis: st.dbg.visible, auto: st.dbg.autoAdvance });
  await closeLb();

  /* pseudo fullscreen (mobile touch): whole chrome stays hidden across auto-next, user tap restores it */
  await setUA(UA_ANDROID); await setViewport(794, 361, true, 2);
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  await setMode('order');
  ok(await openVideo('browse/hold/l1.mp4'), 'quiet pseudo: open hold/l1.mp4 on mobile');
  await EV(`(function(){var vel=document.getElementById('viewer'); vel.requestFullscreen=function(){return Promise.reject(new Error('denied'));}; document.getElementById('vCtlFs').click(); return true;})()`);
  await sleep(500);
  st = await snap();
  ok(st.pseudo === true && st.vfsNative === false && st.vfsVideo === true, 'quiet pseudo: pseudo fullscreen active with vfs-video', { pseudo: st.pseudo, cls: st.viewerCls });
  ok(st.paused === false, 'quiet pseudo: l1 is playing');
  await sleep(3500);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.rootInert === true, 'quiet pseudo: playing idle hides the whole chrome and makes it inert', { hidden: st.vchromeHidden, vis: st.dbg.visible, inert: st.rootInert });
  ok(!st.focusables.some((x) => /vCtlMode|vCtlPlay|vCtlMute|vCtlFs/.test(x)), 'quiet pseudo: hidden chrome controls are not in the focus order', st.focusables);
  base = st.dbg.naturalEndCount; tagA = st.tag;
  await nearEnd();
  ok(await waitNext(0, 'browse/hold/l2.mp4'), 'quiet pseudo: l1 ends -> l2 auto-opens and plays');
  st = await snap();
  ok(st.idx === 1 && st.tag !== tagA && st.paused === false && st.dbg.naturalEndCount === base + 1 && st.dbg.autoAdvance === true, 'quiet pseudo: l2 is playing under the quiet flag', { idx: st.idx, paused: st.paused, auto: st.dbg.autoAdvance });
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.rootInert === true && !/\bshow\b/.test(st.rootCls || ''), 'quiet pseudo: chrome stays hidden (vchrome-hidden, no show, inert) after auto-next', { hidden: st.vchromeHidden, vis: st.dbg.visible, cls: st.rootCls, inert: st.rootInert });
  ok(/show/.test(st.toastCls || '') && st.toastTxt === '即将播放下一部', 'quiet pseudo: brief auto-next hint shown', { cls: st.toastCls, txt: st.toastTxt });
  await sleep(1700);
  st = await snap();
  ok(!/show/.test(st.toastCls || '') && st.vchromeHidden === true && st.dbg.visible === false && st.paused === false, 'quiet pseudo: hint gone after 1.5s, l2 still playing, chrome still hidden', { toast: st.toastCls, hidden: st.vchromeHidden, paused: st.paused });
  const vrM = await rectOf('#vStage video');
  await tapAt(vrM.l + vrM.w / 2, vrM.t + vrM.h / 2);
  await sleep(350);
  st = await snap();
  ok(st.dbg.visible === true && st.vchromeHidden === false && /\bshow\b/.test(st.rootCls || '') && st.rootInert === false && st.dbg.autoAdvance === false, 'quiet pseudo: a user touch tap restores the whole chrome and clears the quiet flag', { vis: st.dbg.visible, hidden: st.vchromeHidden, auto: st.dbg.autoAdvance });

  /* panel open holds the whole chrome in pseudo fullscreen past 3000ms; closing re-arms the timer */
  await EV(`document.getElementById('vCtlMode').click()`); await sleep(300);
  st = await snap();
  ok(st.panelHidden === false && st.dbg.modeOpen === true && st.dbg.menuOpen === true && st.paused === false, 'quiet pseudo: panel opens while l2 is playing', { hidden: st.panelHidden, mode: st.dbg.mode });
  await sleep(3300);
  st = await snap();
  ok(st.dbg.visible === true && st.vchromeHidden === false && st.dbg.menuOpen === true && st.panelHidden === false, 'quiet pseudo: open panel holds the whole chrome past 3000ms', { vis: st.dbg.visible, hidden: st.vchromeHidden, menu: st.dbg.menuOpen });
  await key('Escape'); await sleep(300);
  st = await snap();
  ok(st.panelHidden === true && st.dbg.modeOpen === false && st.activeId === 'vCtlMode' && st.dbg.visible === true, 'quiet pseudo: Escape closes the panel and keeps chrome visible', { hidden: st.panelHidden, active: st.activeId, vis: st.dbg.visible });
  /* A keyboard Escape leaves focus-visible on the mode button, which is itself a documented hold.
     Blur it (as a touch user tapping elsewhere would) to observe the close re-arming the timer. */
  await EV(`(function(){ if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()`);
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.paused === false, 'quiet pseudo: closing the panel restarts the hide timer and the chrome hides again', { hidden: st.vchromeHidden, paused: st.paused });
  await EV(`(function(){ if (window.__playerCtl && window.__playerCtl.exitPseudoFs) window.__playerCtl.exitPseudoFs(); closeViewer(true); return true; })()`);
  await waitFor(`!viewer.open`, 3000); await sleep(250);

  /* ============================================================ B7. top-bar action buttons */
  console.log('--- B7. top-bar download/subtitle final visual (desktop dark/light/on/expanded) ---');
  await setUA(UA_CHROME); await setViewport(1600, 900, false, 1);
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  await EV(`document.documentElement.setAttribute('data-theme','dark')`);
  ok(await openVideo('browse/hold/l1.mp4'), 'topbar: open hold/l1.mp4 (20s clip with external subtitle)');
  ok(await waitFor(`!!(document.getElementById('vSub') && !document.getElementById('vSub').hidden)`, 8000), 'topbar: subtitle button visible');
  await sleep(250);
  st = await snap();
  ok(st.hasVideo === true && st.dbg.ready === true, 'topbar: video ready');
  for (const sel of ['#vDownload', '#vSub']) {
    const s = await styleOf(sel);
    ok((s.display === 'inline-flex' || s.display === 'flex') && s.height === '29px' && s.borderRadius === '9px' && s.borderTopWidth === '1px' && s.borderTopColor === 'rgb(42, 51, 63)' && s.background === 'rgb(21, 26, 33)' && s.color === 'rgb(154, 167, 184)'
      && s.fontSize === '13px' && s.fontWeight === '400' && s.padL === '11px' && s.padR === '11px' && s.gap === '6px' && s.align === 'center' && s.justify === 'center' && s.textShadow === 'none',
      sel + ' default: solid home-.btn surface (bg2/line/radius 9/height 29/padding 11/gap 6/13px 400)', s);
  }
  const subTxt = await J(`JSON.stringify((function(){var b=document.getElementById('vSub'); var d=document.getElementById('vDownload'); return {sf:b.querySelector('.ov-open-full').textContent, ss:b.querySelector('.ov-open-short').textContent, df:d.querySelector('.ov-open-full').textContent, ds:d.querySelector('.ov-open-short').textContent};})())`);
  ok(subTxt.sf === '字幕' && subTxt.ss === '字幕' && subTxt.df === '下载' && subTxt.ds === '下载', 'download/subtitle text spans read 下载 / 字幕', subTxt);
  const dlIcon = await J(`JSON.stringify((function(){var i=document.querySelector('#vDownload .ov-ico'); var s=i.querySelector('svg'); var p=s.querySelector('path'); return {w:i.getBoundingClientRect().width,h:i.getBoundingClientRect().height,sw:s.getAttribute('width'),sh:s.getAttribute('height'),vb:s.getAttribute('viewBox'),d:p.getAttribute('d'),fill:p.getAttribute('fill'),stroke:p.getAttribute('stroke'),stw:p.getAttribute('stroke-width'),lc:p.getAttribute('stroke-linecap'),lj:p.getAttribute('stroke-linejoin'),color:getComputedStyle(i).color};})())`);
  ok(near(dlIcon.w, 16, 0.5) && near(dlIcon.h, 16, 0.5) && dlIcon.sw === '16' && dlIcon.sh === '16' && dlIcon.vb === '0 0 24 24' && dlIcon.fill === 'none' && dlIcon.stroke === 'currentColor' && dlIcon.stw === '2' && dlIcon.lc === 'round' && dlIcon.lj === 'round' && dlIcon.color === 'rgb(154, 167, 184)',
    'download icon is a 16px linear arrow-into-tray (stroke 2, round, currentColor)', dlIcon);
  const subIcon = await J(`JSON.stringify((function(){var i=document.querySelector('#vSub .ov-ico'); var s=i.querySelector('svg'); var r=s.querySelector('rect'); var p=s.querySelector('path'); return {w:i.getBoundingClientRect().width,h:i.getBoundingClientRect().height,vb:s.getAttribute('viewBox'),rx:r.getAttribute('rx'),rs:r.getAttribute('stroke'),rsw:r.getAttribute('stroke-width'),rf:r.getAttribute('fill'),pd:p.getAttribute('d'),ps:p.getAttribute('stroke'),psw:p.getAttribute('stroke-width'),plc:p.getAttribute('stroke-linecap'),color:getComputedStyle(i).color};})())`);
  ok(near(subIcon.w, 16, 0.5) && near(subIcon.h, 16, 0.5) && subIcon.vb === '0 0 24 24' && subIcon.rx === '3' && subIcon.rs === 'currentColor' && subIcon.rsw === '2' && subIcon.rf === 'none' && subIcon.ps === 'currentColor' && subIcon.psw === '2' && subIcon.plc === 'round' && subIcon.color === 'rgb(154, 167, 184)',
    'subtitle icon is a 16px linear rounded frame plus two short lines', subIcon);

  /* download hover (dark) */
  let dc = await centerOf('#vDownload');
  await moveMouse(dc.x, dc.y); await sleep(220);
  let ds = await styleOf('#vDownload');
  ok(ds.background === 'rgb(28, 35, 44)' && ds.borderTopColor === 'rgb(58, 71, 87)' && ds.color === 'rgb(230, 235, 242)', 'download hover (dark): bg3/line-hover/fg', { bg: ds.background, bd: ds.borderTopColor, c: ds.color });
  ok(!(await EV(`document.getElementById('vDownload').classList.contains('on')`)), 'download never takes an active .on class');
  await moveMouse(4, 4); await sleep(220);

  /* light theme */
  await EV(`document.documentElement.setAttribute('data-theme','light')`); await sleep(500);
  let ls = await styleOf('#vDownload');
  ok(ls.background === 'rgb(255, 255, 255)' && ls.borderTopColor === 'rgb(215, 222, 232)' && ls.color === 'rgb(90, 102, 117)', 'light theme: download/subtitle default surface is white/light border/fg2', { bg: ls.background, bd: ls.borderTopColor, c: ls.color });
  const lsub = await styleOf('#vSub');
  ok(lsub.background === 'rgb(255, 255, 255)' && lsub.borderTopColor === 'rgb(215, 222, 232)' && lsub.color === 'rgb(90, 102, 117)', 'light theme: subtitle off matches download surface');
  dc = await centerOf('#vDownload');
  await moveMouse(dc.x, dc.y); await sleep(400);
  ls = await styleOf('#vDownload');
  ok(ls.background === 'rgb(234, 238, 245)' && ls.borderTopColor === 'rgb(185, 195, 209)' && ls.color === 'rgb(27, 36, 48)', 'light theme hover: bg3/line-hover/fg', { bg: ls.background, bd: ls.borderTopColor, c: ls.color });
  await moveMouse(4, 4); await sleep(350);
  await EV(`document.documentElement.setAttribute('data-theme','dark')`); await sleep(500);

  /* subtitle off + expanded: home pressed state */
  await clickSel('#vSub'); await sleep(300);
  let subState = await snap();
  ok(await EV(`(function(){var b=document.getElementById('vSub'); return b.getAttribute('aria-expanded')==='true' && !b.classList.contains('on');})()`) === true && !/show/.test(subState.toastCls || ''), 'subtitle off: menu opens with aria-expanded=true and no .on');
  let es = await styleOf('#vSub');
  ok(es.background === 'rgb(28, 35, 44)' && es.borderTopColor === 'rgb(58, 71, 87)' && es.color === 'rgb(230, 235, 242)', 'subtitle off + expanded: home pressed state (bg3/line-hover/fg)', { bg: es.background, bd: es.borderTopColor, c: es.color });
  await clickSel('#vSub'); await sleep(250);
  await moveMouse(4, 4); await sleep(200);

  /* subtitle on (.on): mount the real external subtitle through the menu */
  await clickSel('#vSub'); await sleep(350);
  ok(await waitFor(`!!document.querySelector('#vSubMenu [data-extsub]')`, 4000), 'subtitle menu lists the external subtitle item');
  ok(await EV(`(function(){var b=document.querySelector('#vSubMenu [data-extsub]'); if(!b) return false; b.click(); return true;})()`) === true, 'activate the external subtitle item');
  ok(await waitFor(`document.getElementById('vSub').classList.contains('on')`, 8000), 'clicking the external subtitle mounts it and adds .on');
  await moveMouse(4, 4); await sleep(250);
  let onS = await styleOf('#vSub');
  ok(onS.background === 'rgba(76, 154, 255, 0.19)' && onS.borderTopColor === 'rgba(126, 184, 255, 0.4)' && onS.color === 'rgb(238, 246, 255)', 'subtitle on: blue .19 fill, blue .4 border, #eef6ff text', { bg: onS.background, bd: onS.borderTopColor, c: onS.color });
  let onIco = await styleOf('#vSub .ov-ico');
  ok(onIco.color === 'rgb(143, 196, 255)', 'subtitle on: icon is #8fc4ff', onIco.color);
  dc = await centerOf('#vSub'); await moveMouse(dc.x, dc.y); await sleep(220);
  onS = await styleOf('#vSub');
  ok(onS.background === 'rgba(76, 154, 255, 0.27)' && onS.borderTopColor === 'rgba(126, 184, 255, 0.5)' && onS.color === 'rgb(255, 255, 255)', 'subtitle on hover: blue .27 fill, accent-line border, white text', { bg: onS.background, bd: onS.borderTopColor, c: onS.color });
  await clickSel('#vSub'); await sleep(300);
  let onExp = await styleOf('#vSub');
  ok(onExp.background === 'rgba(76, 154, 255, 0.22)' && onExp.borderTopColor === 'rgb(76, 154, 255)' && onExp.color === 'rgb(238, 246, 255)', 'subtitle on + expanded: blue .22 fill, accent border, #eef6ff', { bg: onExp.background, bd: onExp.borderTopColor, c: onExp.color });
  dc = await centerOf('#vSub'); await moveMouse(dc.x, dc.y); await sleep(220);
  onExp = await styleOf('#vSub');
  ok(onExp.background === 'rgba(76, 154, 255, 0.22)' && onExp.borderTopColor === 'rgb(76, 154, 255)' && onExp.color === 'rgb(238, 246, 255)', 'subtitle on + expanded + hover keeps the deep blue state', { bg: onExp.background, bd: onExp.borderTopColor });
  await clickSel('#vSub'); await sleep(250);
  await moveMouse(4, 4); await sleep(200);

  /* applySubsInfo compatibility: icon lives outside the two text spans */
  const compat1 = await J(`JSON.stringify((function(){var b=document.getElementById('vSub'); var i=b.querySelector('.ov-ico svg'); return {ico:!!i, full:b.querySelector('.ov-open-full').textContent, short:b.querySelector('.ov-open-short').textContent};})())`);
  ok(compat1.ico === true && compat1.full === '字幕' && compat1.short === '字幕', 'applySubsInfo keeps the icon and writes the text spans normally', compat1);
  await EV(`applySubsInfo({subCount:1, subs:[], extSubs:[], extSubsOther:[], audios:[{index:0},{index:1}]})`); await sleep(150);
  const compat2 = await J(`JSON.stringify((function(){var b=document.getElementById('vSub'); var i=b.querySelector('.ov-ico svg'); return {ico:!!i, full:b.querySelector('.ov-open-full').textContent, short:b.querySelector('.ov-open-short').textContent};})())`);
  ok(compat2.ico === true && compat2.full === '字幕/音轨' && compat2.short === '字幕/音轨', 'applySubsInfo rewriting 字幕/音轨 never clears the icon (spans are siblings)', compat2);

  /* #vOpen is untouched */
  await EV(`(function(){ document.getElementById('vOpen').hidden=false; return true; })()`); await sleep(120);
  const vo = await styleOf('#vOpen');
  const voCls = await EV(`document.getElementById('vOpen').className`);
  ok(vo.borderRadius === '999px' && vo.background === 'rgba(255, 255, 255, 0.1)' && vo.fontWeight === '600' && voCls === 'ov-open', '#vOpen keeps its original capsule style and has no ov-act class', { r: vo.borderRadius, bg: vo.background, fw: vo.fontWeight, cls: voCls });
  await EV(`(function(){ document.getElementById('vOpen').hidden=true; return true; })()`);
  await closeLb();

  /* ============================================================ B8. mobile 361 / 320 layout */
  console.log('--- B8. mobile 361 and 320 layout (top bar, bottom bar, panel) ---');
  await setUA(UA_ANDROID); await setViewport(361, 794, true, 2);
  await cmd('Page.reload'); await sleep(2400);
  await waitFor(`!!(window.__playerCtl && document.getElementById('vCtlMode'))`, 8000);
  await EV(`document.documentElement.setAttribute('data-theme','dark')`); await sleep(150);
  await setMode('stop');
  ok(await openVideo('browse/hold/l1.mp4'), 'mobile: open hold/l1.mp4');
  ok(await waitFor(`!!(document.getElementById('vSub') && !document.getElementById('vSub').hidden)`, 8000), 'mobile: subtitle button visible (external srt on l1)');
  await EV(`window.__playerCtl.wake()`); await sleep(150);

  for (const vp of [{ w: 361, h: 794 }, { w: 320, h: 568 }]) {
    await setViewport(vp.w, vp.h, true, 2); await sleep(450);
    await EV(`window.__playerCtl.wake()`); await sleep(150);
    const R = {};
    for (const sel of ['#vTitle', '#vInfo', '#vDownload', '#vSub', '#viewer .ov-top']) R[sel] = await rectOf(sel);
    ok(R['#vDownload'].w > 0 && R['#vDownload'].h === 29 && R['#vSub'].w > 0 && R['#vSub'].h === 29, vp.w + 'px topbar: download and subtitle buttons are visible, 29px high', { dl: R['#vDownload'], sub: R['#vSub'] });
    ok(R['#vInfo'].r <= R['#vDownload'].l + 0.5 && R['#vDownload'].r <= R['#vSub'].l + 0.5 && R['#vSub'].r <= vp.w - 12 + 1, vp.w + 'px topbar: info -> download -> subtitle, no overlap, right edge within 12px safe inset', { info: R['#vInfo'], dl: R['#vDownload'], sub: R['#vSub'], vw: vp.w });
    ok(R['#vDownload'].w >= 60 && R['#vDownload'].w <= 76 && R['#vSub'].w >= 60 && R['#vSub'].w <= 76, vp.w + 'px topbar: buttons are compact (~67px) with icon+text kept', { dlw: R['#vDownload'].w, subw: R['#vSub'].w });
    const topFit = await J(`JSON.stringify((function(){var t=document.querySelector('#viewer .ov-top'); var ti=document.getElementById('vTitle'); var d=document.getElementById('vDownload'); var s=document.getElementById('vSub'); var f=function(e){return {sw:e.scrollWidth,cw:e.clientWidth};}; return {top:f(t), title:f(ti), dl:f(d), sub:f(s), fullDisp:getComputedStyle(d.querySelector('.ov-open-full')).display, shortDisp:getComputedStyle(d.querySelector('.ov-open-short')).display, ico:!!d.querySelector('.ov-ico svg')};})())`);
    ok(topFit.top.sw <= topFit.top.cw + 1 && topFit.dl.sw <= topFit.dl.cw + 1 && topFit.sub.sw <= topFit.sub.cw + 1 && topFit.ico === true, vp.w + 'px topbar: no horizontal overflow, button icon+text complete', topFit);
    ok(topFit.fullDisp === 'none' && topFit.shortDisp !== 'none' && topFit.shortDisp !== 'inline-flex', vp.w + 'px topbar: <=560px hides the full span and keeps the short text span visible (same word)', { full: topFit.fullDisp, short: topFit.shortDisp });
    if (vp.w === 361) ok(topFit.title.sw <= topFit.title.cw + 1, '361px topbar: the title is fully visible without ellipsis', topFit.title);

    /* bottom bar: mode button pure icon 44x44, ghost default, active capsule */
    const mR = await rectOf('#vCtlMode'); const playR = await rectOf('#vCtlPlay'); const timeR = await rectOf('#vCtlTime'); const muteR = await rectOf('#vCtlMute'); const fsR = await rectOf('#vCtlFs');
    ok(near(mR.w, 44, 0.6) && near(mR.h, 44, 0.6), vp.w + 'px bottom: mode button is 44x44', mR);
    const mStyles = await J(`JSON.stringify((function(){var b=document.getElementById('vCtlMode'); var l=document.getElementById('vCtlModeLabel'); var c=b.querySelector('.vcaret'); var i=b.querySelector('#vCtlModeIco'); var s=i.querySelector('svg'); return {labelDisp:getComputedStyle(l).display, caretDisp:getComputedStyle(c).display, icoW:i.getBoundingClientRect().width, icoH:i.getBoundingClientRect().height, svgW:s.getBoundingClientRect().width, svgH:s.getBoundingClientRect().height, bg:getComputedStyle(b).backgroundColor, bd:getComputedStyle(b).borderTopColor, color:getComputedStyle(b).color, aria:b.getAttribute('aria-label'), title:b.title};})())`);
    ok(mStyles.labelDisp === 'none' && mStyles.caretDisp === 'none' && near(mStyles.icoW, 22, 0.6) && near(mStyles.icoH, 22, 0.6) && mStyles.svgW === 20 && mStyles.svgH === 20, vp.w + 'px bottom: mobile mode button shows only a ~20px icon (label/caret hidden)', mStyles);
    ok(mStyles.bg === 'rgba(0, 0, 0, 0)' && mStyles.bd === 'rgba(0, 0, 0, 0)' && mStyles.color === 'rgb(242, 246, 251)' && mStyles.aria === '播放模式: 播完停止, 点击更改' && mStyles.title === mStyles.aria, vp.w + 'px bottom: default mode is transparent ghost with full aria/title', { bg: mStyles.bg, bd: mStyles.bd, aria: mStyles.aria });
    ok(playR.l >= 12 - 1 && timeR.r <= muteR.l + 0.5 && muteR.r <= mR.l + 0.5 && mR.r <= fsR.l + 0.5 && fsR.r <= vp.w - 12 + 1, vp.w + 'px bottom: play, time, mute, mode, fullscreen never overlap and stay inside the safe inset', { play: playR, time: timeR, mute: muteR, mode: mR, fs: fsR, vw: vp.w });
    const timeFit = await J(`JSON.stringify((function(){var t=document.getElementById('vCtlTime'); return {sw:t.scrollWidth,cw:t.clientWidth,txt:t.textContent};})())`);
    ok(timeFit.sw <= timeFit.cw + 1, vp.w + 'px bottom: time text is not truncated', timeFit);

    /* active capsule on mobile */
    await EV(`window.__playerCtl.setMode('order')`); await sleep(200);
    const mAct = await styleOf('#vCtlMode');
    const mActIco = await styleOf('#vCtlModeIco');
    const mActAria = await EV(`document.getElementById('vCtlMode').getAttribute('aria-label')`);
    ok(mAct.background === 'rgba(76, 154, 255, 0.19)' && mAct.borderTopColor === 'rgba(126, 184, 255, 0.4)' && mAct.color === 'rgb(238, 246, 255)' && mActIco.color === 'rgb(143, 196, 255)' && mActAria === '播放模式: 顺序播放, 点击更改', vp.w + 'px bottom: active non-default mode is the blue capsule with blue icon and full aria', { bg: mAct.background, bd: mAct.borderTopColor, ico: mActIco.color, aria: mActAria });

    /* panel on mobile: 44px rows, ~234px high, ~116px wide, above button, inside viewport */
    await EV(`window.__playerCtl.wake()`); await sleep(120);
    await clickSel('#vCtlMode'); await sleep(350);
    const pS = await styleOf('#vCtlModeMenu'); const pR = await rectOf('#vCtlModeMenu'); const bR = await rectOf('#vCtlMode');
    ok(near(pS.height.replace('px', ''), 234, 3) && near(pS.width.replace('px', ''), 116, 4), vp.w + 'px panel: 5 x 44px rows -> about 234px high and 116px wide', { w: pS.width, h: pS.height });
    ok(pR.l >= 0 && pR.r <= vp.w && pR.t >= 0 && pR.b <= vp.h, vp.w + 'px panel: fully inside the viewport without clipping', pR);
    ok(near(pR.b, bR.t - 6, 1.5) && near(pR.r, bR.r, 1.5), vp.w + 'px panel: bottom is 6px above the button, right edges aligned', { panel: pR, btn: bR });
    const pItems = await J(`JSON.stringify([].slice.call(document.querySelectorAll('#vCtlModeMenu [data-mode]')).map(function(b){var t=b.querySelector('.vtxt'); var c=getComputedStyle(b); return {h:b.getBoundingClientRect().height, txt:t.textContent, sw:t.scrollWidth, cw:t.clientWidth, fw:c.fontWeight, bg:c.backgroundColor};}))`);
    ok(pItems.length === 5 && pItems.every((it) => near(it.h, 44, 0.6)) && JSON.stringify(pItems.map((it) => it.txt)) === JSON.stringify(MODE_NAMES), vp.w + 'px panel: five rows of 44px with complete four-character names', pItems.map((it) => it.txt + ':' + it.h));
    ok(pItems.every((it) => it.sw <= it.cw + 1), vp.w + 'px panel: item text is not truncated', pItems.map((it) => [it.sw, it.cw]));
    ok(pItems[2].fw === '600' && pItems[0].fw === '400' && pItems[2].bg === 'rgba(0, 0, 0, 0)' && pItems[0].bg === 'rgba(0, 0, 0, 0)', vp.w + 'px panel: selected row is bold with no row background; unselected regular', { sel: pItems[2].fw, un: pItems[0].fw, bg: pItems[2].bg });
    const selBar = await styleOf('#vCtlModeMenu [data-mode="order"]', '::before');
    ok(selBar.width === '2px' && selBar.background === 'rgb(76, 154, 255)', vp.w + 'px panel: selected row keeps the 2px accent bar', selBar);
    await EV(`window.__playerCtl.closeModeMenu(false)`); await sleep(200);
    await EV(`window.__playerCtl.setMode('stop')`); await sleep(150);
  }
  await closeLb();

  const realErrors = pageErrors.filter((e) => !/SecurityError|NotAllowedError/.test(e));
  ok(realErrors.length === 0, 'no uncaught page exceptions during the whole run', realErrors.slice(0, 3));
} catch (err) {
  fail++;
  console.log('  XX  fatal: ' + ((err && err.stack) || err));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (server) server.kill(); } catch (_) {}
  await sleep(600);
  try { if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (_) {}
}
console.log(`\nRESULT playmodes: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
