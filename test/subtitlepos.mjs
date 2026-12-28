/* T-20261227-01: subtitle position + size + custom DOM overlay.
   Part A: pure helpers (module extracted from public/index.html).
   Part B: real isolated server + headless Chrome CDP:
     - custom mode subtitle menu has three rows: delay / position [down reset up] / size [- reset +];
     - position 0%-100% step 5, bounds and reset; size 50%-300% step 10, bounds and reset;
     - overlay geometry: bottom = GAP (6px) at 0% (bottom bar no longer reserves a band, T-20261228-01), top = T at 100%, contentRect excludes contain black bars;
     - bar visibility (controls shown/hidden) does not move the overlay (0px);
     - rich text whitelist via getCueAsHTML (b/i/u/nested) and XSS payloads create no script/img nodes;
     - native fallback (?player=native): position row hidden, delay/size rows work, saved p untouched;
     - preference storage: fb-sub-font-size valid/invalid, old fb-sub-font/fb-vsub n ignored.
   Usage: node test/subtitlepos.mjs
   Env: SUBPOS_PORT (8977), SUBPOS_CDP_PORT (9395), CHROME_PATH. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.SUBPOS_PORT || 8977);
const CDP_PORT = Number(process.env.SUBPOS_CDP_PORT || 9395);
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

/* ------------------------------------------------------------ Part A: pure helpers */
console.log('=== A. pure helpers ===');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const mStart = html.indexOf('/* T-20261226-01: self-built player control layer');
const mEnd = html.indexOf('</script>', mStart);
if (mStart < 0 || mEnd < 0) { console.log('  XX  module block not found in public/index.html'); process.exit(1); }
const sandbox = { window: {} };
vm.runInNewContext(html.slice(mStart, mEnd), sandbox, { filename: 'player-module.js' });
const PC = sandbox.window.PlayerControls;
ok(!!PC && typeof PC.subtitleGeometry === 'function' && typeof PC.videoContentRect === 'function', 'module exposes subtitle geometry helpers');
ok(PC._const.SUB_POS_STEP === 5 && PC._const.SUB_FONT_STEP === 10 && PC._const.SUB_FONT_MIN === 50 && PC._const.SUB_FONT_MAX === 300 && PC._const.SUB_FONT_DEFAULT === 100 && PC._const.SUB_POS_DEFAULT === 0, 'constants: pos step 5, font 50..300 step 10 default 100, pos default 0');

{
  /* contentRect offsets are preserved; viewer-local coordinates with non-zero left/top. */
  const cr = PC.videoContentRect({ left: 100, top: 50, width: 800, height: 600 }, 640, 360);
  ok(near(cr.width, 800) && near(cr.height, 450) && near(cr.left, 100) && near(cr.top, 125), 'contentRect: non-zero stage origin kept, wide video centered vertically', JSON.stringify(cr));
}
{
  const g = PC.subtitleGeometry({ contentRect: { left: 100, top: 125, width: 800, height: 450 }, barRect: { top: 500, height: 75 }, topBarRect: { top: 0, bottom: 40, height: 40 }, blockH: 30, p: 100 });
  ok(g.B === 6 && g.T === 0 && near(g.bottomPx, g.B + g.travel), 'geometry (T-20261228-01): bottom bar overlap ignored -> B=GAP 6; p=100 at top of travel', JSON.stringify({ B: g.B, T: g.T, travel: g.travel, bottomPx: g.bottomPx }));
  ok(g.maxWidth === 800 * 0.9, 'geometry: maxWidth is 90% of contentRect width', g.maxWidth);
}
{
  const g = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 600, height: 600 }, barRect: { top: 640, height: 80 }, topBarRect: { top: 0, bottom: 30, height: 30 }, blockH: 20, p: 0 });
  ok(g.B === 6 && g.T === 36, 'geometry: no overlap -> B=GAP only; top overlap -> T=overlap+GAP', JSON.stringify({ B: g.B, T: g.T }));
}
ok(PC.normalizeSubPos(0) === 0 && PC.normalizeSubPos(100) === 100 && PC.normalizeSubPos(55) === 55 && PC.normalizeSubPos(52) === 50 && PC.normalizeSubFont(300) === 300 && PC.normalizeSubFont(50) === 50 && PC.normalizeSubFont(110) === 110 && PC.normalizeSubFont(104) === 100 && PC.normalizeSubFont(106) === 110, 'normalize: pos nearest 5, font nearest 10');
ok(PC.subtitleFontPx(1000, 600, 300) === 90 && PC.subtitleFontPx(1000, 600, 50) === 15 && near(PC.subtitleFontPx(1000, 600, 110), 33, 0.01), 'subtitleFontPx: min(w,h)*5%*(normalized x/100)');

/* ------------------------------------------------------------ Part B: browser */
console.log('=== B. browser (real isolated server + headless Chrome) ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-subpos-'));
const media = path.join(tmp, 'browse');
fs.mkdirSync(media, { recursive: true });
const mk = (name, w, h) => {
  const out = path.join(media, name);
  const ff = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:size=${w}x${h}:rate=5`,
    '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out], { encoding: 'utf8' });
  if (ff.status !== 0 || !fs.existsSync(out)) { console.log('  XX  ffmpeg fixture failed: ' + name + ' ' + (ff.error || ff.stderr || ff.status)); process.exit(1); }
};
mk('wide.mp4', 640, 360);
mk('tall.mp4', 360, 640);
const srt = (lines) => '1\n00:00:00,000 --> 00:01:58,000\n' + lines.join('\n') + '\n';
fs.writeFileSync(path.join(media, 'wide.zh-2.srt'), srt(['LINE ONE', 'LINE TWO']), 'utf8');
fs.writeFileSync(path.join(media, 'wide.zh-3.srt'), srt(['LINE ONE', 'LINE TWO', 'LINE THREE']), 'utf8');
fs.writeFileSync(path.join(media, 'wide.zh-1.srt'), srt(['<i>ITALIC</i> and <b>BOLD</b>', '<b><i>NESTED</i></b>', '<u>UNDER</u> <c.yellow>CLASS</c> <v Speaker>VOICE</v>', '<ruby>漢<rt>kan</rt></ruby>']), 'utf8');
fs.writeFileSync(path.join(media, 'wide.zh-xss.srt'), srt(['SAFE', '<script>window.__xss=1<\/script><img src=x onerror="window.__xss=2">']), 'utf8');
fs.writeFileSync(path.join(media, 'tall.zh-1.srt'), srt(['TALL SUB']), 'utf8');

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
const J = async (expr) => { const v = await EV(expr); try { return JSON.parse(v); } catch (_) { return { __raw: v }; } };
async function waitFor(expr, timeout = 15000, interval = 80) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if ((await EV(expr)) === true) return true; await sleep(interval); }
  return false;
}
const clickAt = async (x, y) => {
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(40);
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
};
const clickSel = async (sel) => {
  const r = await J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`);
  if (!r || r.x === undefined) return false;
  await clickAt(r.x, r.y); return true;
};
const openRel = async (rel) => {
  await EV(`openRel(${JSON.stringify(rel)})`);
  return waitFor(`!!(window.__playerCtl && window.__playerCtl._debug && window.__playerCtl._debug().ready && document.querySelector('#vStage video'))`, 15000);
};
const OVER = `(function(){
  var l=document.getElementById('vSubLayer'); var b=l?l.querySelector('.vsub-block'):null;
  var r=b?b.getBoundingClientRect():null; var lr=l?l.getBoundingClientRect():null;
  var v=document.querySelector('#vStage video'); var vr=v?v.getBoundingClientRect():null;
  var bar=document.getElementById('vCtlBar'); var br=bar?bar.getBoundingClientRect():null;
  var top=document.querySelector('#viewer .ov-top'); var tr=top?top.getBoundingClientRect():null;
  var c=trackEl&&trackEl.track&&trackEl.track.cues&&trackEl.track.cues[0];
  return JSON.stringify({
    shown:!!(l&&l.classList.contains('show')), text:b?b.textContent:'', html:b?b.innerHTML:'',
    rect:r?{l:r.left,t:r.top,w:r.width,h:r.height,b:r.bottom}:null,
    layer:lr?{l:lr.left,t:lr.top,w:lr.width,h:lr.height,b:lr.bottom}:null,
    video:vr?{l:vr.left,t:vr.top,w:vr.width,h:vr.height,b:vr.bottom}:null,
    bar:br?{t:br.top,b:br.bottom,h:br.height}:null, topbar:tr?{t:tr.top,b:tr.bottom,h:tr.height}:null,
    font:subFontSize, pos:subPos, cssFont:b?getComputedStyle(b).fontSize:null,
    cueLine:c?c.line:null, cueSnap:c?c.snapToLines:null, trackMode:trackEl&&trackEl.track?trackEl.track.mode:null,
    vw:v?v.videoWidth:0, vh:v?v.videoHeight:0, mode:playerMode, controlsVisible:window.__playerCtl?window.__playerCtl.isControlsVisible():null,
    bolds:b?b.querySelectorAll('b').length:0, italics:b?b.querySelectorAll('i').length:0, unders:b?b.querySelectorAll('u').length:0,
    scripts:b?b.querySelectorAll('script').length:0, imgs:b?b.querySelectorAll('img').length:0, xss:(typeof window.__xss==='undefined'?0:window.__xss)
  });
})()`;
const over = () => J(OVER);
const openSub = async () => {
  const isOpen = await EV(`subOpen()`);
  if (!isOpen) { await EV(`document.getElementById('vSub').click()`); await sleep(350); }
  return await EV(`subOpen()`);
};
const closeSub = async () => { if (await EV(`subOpen()`)) { await EV(`closeSubMenu(false)`); await sleep(120); } };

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
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-subpos-chrome-'));
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1000,700', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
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
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA_CHROME });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false });

  /* ============ C1. custom mode: menu rows and stepping ============ */
  console.log('--- custom mode: menu rows / position / size ---');
  await cmd('Page.navigate', { url: BASE });
  await sleep(3200);
  ok(await openRel('browse/wide.mp4'), 'open wide.mp4 in custom mode');
  const vr0 = (await over()).video;
  ok(vr0 && vr0.w > 10 && vr0.h > 10, 'video rendered in lightbox', vr0);
  /* pause at time 2s; attach 2-line subtitle via subtitle menu */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=2; return true;})()`);
  await sleep(300);
  ok(await openSub(), 'subtitle menu opens');
  ok(await clickSel('#vSubMenu [data-extsub="wide.zh-2.srt"]'), 'click external subtitle row');
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(450);
  ok(await openSub(), 'subtitle menu reopens after attach');
  let menu = await J(`(function(){var m=document.getElementById('vSubMenu'); var heads=[].slice.call(m.querySelectorAll('.vhead')).map(function(x){return x.textContent.replace(/\\s+/g,' ').trim();}); var segs=[].slice.call(m.querySelectorAll('.vseg')).map(function(s){return [].slice.call(s.querySelectorAll('button')).map(function(b){return b.textContent.trim();});}); return JSON.stringify({heads:heads,segs:segs,delay:m.querySelectorAll('[data-subdelay]').length,pos:m.querySelectorAll('[data-subnudge]').length,size:m.querySelectorAll('[data-subf]').length});})()`);
  ok(menu.pos === 3 && menu.size === 3 && menu.delay === 3, 'custom menu has 3 rows x 3 buttons (delay/position/size)', menu);
  ok(menu.heads.some((h) => /^字幕延迟\s*0\.0s$/.test(h)) && menu.heads.some((h) => /^字幕位置\s*0%$/.test(h)) && menu.heads.some((h) => /^字幕大小\s*100%$/.test(h)), 'custom menu headings: 字幕延迟 0.0s / 字幕位置 0% / 字幕大小 100% (no 小号/中号/大号)', menu.heads);
  ok(JSON.stringify(menu.segs[0]) === JSON.stringify(['-0.5s', '↺', '+0.5s']) && JSON.stringify(menu.segs[1]) === JSON.stringify(['↓', '↺', '↑']) && JSON.stringify(menu.segs[2]) === JSON.stringify(['-', '↺', '+']), 'row buttons: delay [-0.5s ↺ +0.5s], position [↓ ↺ ↑], size [- ↺ +]', menu.segs);

  /* position +: 0 -> 5 -> ... -> 100; radius heading text and aria-pressed */
  for (let i = 0; i < 20; i++) { await EV(`document.querySelector('#vSubMenu [data-subnudge="1"]').click()`); await sleep(25); }
  let posState = await J(`(function(){var h=document.querySelector('#vSubMenu [data-nudgetxt]'); var r=document.querySelector('#vSubMenu [data-subnudge="reset"]'); return JSON.stringify({txt:h?h.textContent:null,k:h?h.classList.contains('k'):null,pos:subPos,pressed:r?r.getAttribute('aria-pressed'):null});})()`);
  ok(posState.pos === 100 && posState.txt === '100%' && posState.k === true && posState.pressed === 'false', 'position + 20 steps reaches 100%, heading 100% + accent, reset aria-pressed=false', posState);
  await EV(`document.querySelector('#vSubMenu [data-subnudge="1"]').click()`); await sleep(80);
  ok((await EV(`subPos`)) === 100, 'position up at 100% stays 100%');
  for (let i = 0; i < 20; i++) { await EV(`document.querySelector('#vSubMenu [data-subnudge="-1"]').click()`); await sleep(25); }
  posState = await J(`(function(){var h=document.querySelector('#vSubMenu [data-nudgetxt]'); var r=document.querySelector('#vSubMenu [data-subnudge="reset"]'); return JSON.stringify({txt:h?h.textContent:null,k:h?h.classList.contains('k'):null,pos:subPos,pressed:r?r.getAttribute('aria-pressed'):null});})()`);
  ok(posState.pos === 0 && posState.txt === '0%' && posState.k === false && posState.pressed === 'true', 'position - 20 steps back to 0%, heading 0% not accented, reset pressed=true', posState);
  await EV(`document.querySelector('#vSubMenu [data-subnudge="-1"]').click()`); await sleep(80);
  ok((await EV(`subPos`)) === 0, 'position down at 0% stays 0%');
  await EV(`document.querySelector('#vSubMenu [data-subnudge="1"]').click()`); await sleep(40);
  ok((await EV(`subPos`)) === 5, 'position +1 step = 5%');
  await EV(`document.querySelector('#vSubMenu [data-subnudge="reset"]').click()`); await sleep(60);
  ok((await EV(`subPos`)) === 0, 'position reset returns to 0%');

  /* size +: 100 -> 110 -> ... -> 300; heading; reset */
  for (let i = 0; i < 20; i++) { await EV(`document.querySelector('#vSubMenu [data-subf="inc"]').click()`); await sleep(25); }
  let fsState = await J(`(function(){var h=document.querySelector('#vSubMenu [data-fonttxt]'); var r=document.querySelector('#vSubMenu [data-subf="reset"]'); return JSON.stringify({txt:h?h.textContent:null,k:h?h.classList.contains('k'):null,x:subFontSize,pressed:r?r.getAttribute('aria-pressed'):null,css:getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim()});})()`);
  ok(fsState.x === 300 && fsState.txt === '300%' && fsState.k === true && fsState.pressed === 'false' && fsState.css === '300%', 'size + 20 steps reaches 300%, heading 300%, --cue-font-size 300%', fsState);
  await EV(`document.querySelector('#vSubMenu [data-subf="inc"]').click()`); await sleep(80);
  ok((await EV(`subFontSize`)) === 300, 'size + at 300% stays 300%');
  for (let i = 0; i < 30; i++) { await EV(`document.querySelector('#vSubMenu [data-subf="dec"]').click()`); await sleep(20); }
  fsState = await J(`(function(){var h=document.querySelector('#vSubMenu [data-fonttxt]'); var r=document.querySelector('#vSubMenu [data-subf="reset"]'); return JSON.stringify({txt:h?h.textContent:null,k:h?h.classList.contains('k'):null,x:subFontSize,pressed:r?r.getAttribute('aria-pressed'):null});})()`);
  ok(fsState.x === 50 && fsState.txt === '50%' && fsState.k === true && fsState.pressed === 'false', 'size - down to 50%, heading 50%', fsState);
  await EV(`document.querySelector('#vSubMenu [data-subf="dec"]').click()`); await sleep(80);
  ok((await EV(`subFontSize`)) === 50, 'size - at 50% stays 50%');
  await EV(`document.querySelector('#vSubMenu [data-subf="inc"]').click()`); await sleep(40);
  ok((await EV(`subFontSize`)) === 60, 'size +1 step = +10 (50->60)');
  const liveLabel = await J(`(function(){var b=document.querySelector('#vSubMenu [data-subf="inc"]'); return JSON.stringify({t:b.title,a:b.getAttribute('aria-label')});})()`);
  ok(/60%/.test(liveLabel.t || '') && liveLabel.t === liveLabel.a, 'size button title/aria-label update in place after click (no stale 100%)', liveLabel);
  ok(await clickSel('#vSubMenu [data-subf="reset"]'), 'click size reset button');
  await sleep(120);
  ok((await EV(`subFontSize`)) === 100, 'size reset returns to 100%');
  ok(await EV(`!!document.activeElement && document.activeElement.dataset && document.activeElement.dataset.subf === 'reset'`), 'focus stays on the clicked size button (no menu rebuild)');

  /* ============ C2. overlay geometry in pseudo fullscreen ============ */
  console.log('--- overlay geometry (pseudo fullscreen, 1000x600) ---');
  await closeSub();
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1000, height: 600, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  await EV(`(function(){var v=document.getElementById('viewer'); v.requestFullscreen=function(){return Promise.reject(new Error('denied'));}; return true;})()`);
  await clickSel('#vCtlFs'); await sleep(700);
  let st = await over();
  ok(await EV(`document.getElementById('viewer').classList.contains('vfs-pseudo')`), 'pseudo fullscreen entered');
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 150, button: 'none', buttons: 0 });
  await sleep(150);
  ok(st.shown === true && st.text === 'LINE ONE\nLINE TWO', 'overlay visible with 2-line subtitle text', { shown: st.shown, text: st.text });
  const geo0 = await J(`(function(){var v=document.querySelector('#vStage video'); var vr=v.getBoundingClientRect(); var viewer=document.getElementById('viewer'); var vr0=viewer.getBoundingClientRect(); var cr=PlayerControls.videoContentRect({left:0,top:0,width:vr.width,height:vr.height}, v.videoWidth, v.videoHeight); var b=document.getElementById('vCtlBar').getBoundingClientRect(); var t=document.querySelector('#viewer .ov-top').getBoundingClientRect(); var blk=document.querySelector('#vSubLayer .vsub-block').getBoundingClientRect(); var lay=document.getElementById('vSubLayer').getBoundingClientRect(); var g=PlayerControls.subtitleGeometry({contentRect:{left:vr.left-vr0.left,top:vr.top-vr0.top+cr.top,width:cr.width,height:cr.height},barRect:{top:b.top-vr0.top,height:b.height},topBarRect:{top:t.top-vr0.top,bottom:t.bottom-vr0.top,height:t.height},blockH:blk.height,p:subPos}); return JSON.stringify({B:g.B,T:g.T,N:g.N,travel:g.travel,bottomPx:g.bottomPx,contentH:cr.height,blockH:blk.height,contentTop:vr.top-vr0.top+cr.top,contentLeft:vr.left-vr0.left+cr.left,contentW:cr.width,blockBottom:blk.bottom,blockTop:blk.top,blockLeft:blk.left,blockW:blk.width,layer:{l:lay.left-vr0.left,t:lay.top-vr0.top,w:lay.width,h:lay.height},styleBottom:document.querySelector('#vSubLayer .vsub-block').style.bottom,pos:subPos,viewerTop:vr0.top,videoTop:vr.top,barTop:b.top,barH:b.height});})()`);
  ok(near(geo0.blockBottom, geo0.viewerTop + geo0.contentTop + geo0.contentH - geo0.B, 1), 'p=0: block bottom = content bottom - B', { expect: geo0.viewerTop + geo0.contentTop + geo0.contentH - geo0.B, got: geo0.blockBottom, B: geo0.B, geo0 });
  ok(geo0.B === 6 && near(geo0.viewerTop + geo0.contentTop + geo0.contentH - geo0.blockBottom, 6, 1), 'T-20261228-01: p=0 sits GAP 6px above content bottom (bottom bar no longer reserves a band)', { B: geo0.B, gapAboveBottom: geo0.viewerTop + geo0.contentTop + geo0.contentH - geo0.blockBottom, geo0 });
  ok(near(geo0.layer.l, geo0.contentLeft, 1) && near(geo0.layer.t, geo0.contentTop, 1) && near(geo0.layer.w, geo0.contentW, 1) && near(geo0.layer.h, geo0.contentH, 1), 'overlay layer rect equals contentRect (not stage)', geo0.layer);
  ok(near(st.rect.w, geo0.blockW, 1) && geo0.blockW <= geo0.contentW * 0.9 + 1, 'block width within 90% of content width', { blockW: geo0.blockW, max: geo0.contentW * 0.9 });
  ok(st.cueLine === 'auto' && st.cueSnap === true && st.trackMode === 'hidden', 'native cue untouched (line auto, snap true) and track mode hidden in custom mode', { line: st.cueLine, snap: st.cueSnap, mode: st.trackMode });

  /* p=100: block top = contentTop + T */
  await EV(`(function(){for(var i=0;i<20;i++) nudgeSubLine(1); return true;})()`); await sleep(250);
  const geo100 = await J(`(function(){var v=document.querySelector('#vStage video'); var vr=v.getBoundingClientRect(); var viewer=document.getElementById('viewer'); var vr0=viewer.getBoundingClientRect(); var cr=PlayerControls.videoContentRect({left:0,top:0,width:vr.width,height:vr.height}, v.videoWidth, v.videoHeight); var b=document.getElementById('vCtlBar').getBoundingClientRect(); var t=document.querySelector('#viewer .ov-top').getBoundingClientRect(); var blk=document.querySelector('#vSubLayer .vsub-block').getBoundingClientRect(); var g=PlayerControls.subtitleGeometry({contentRect:{left:vr.left-vr0.left,top:vr.top-vr0.top+cr.top,width:cr.width,height:cr.height},barRect:{top:b.top-vr0.top,height:b.height},topBarRect:{top:t.top-vr0.top,bottom:t.bottom-vr0.top,height:t.height},blockH:blk.height,p:subPos}); var topAbs=vr0.top+vr.top-vr0.top+cr.top; return JSON.stringify({T:g.T,contentTop:topAbs,blockTop:blk.top,pos:subPos,blockBottom:blk.bottom,blockH:blk.height,shown:document.getElementById('vSubLayer').classList.contains('show'),styleBottom:document.querySelector('#vSubLayer .vsub-block').style.bottom,bottomPx:g.bottomPx,B:g.B,travel:g.travel,layerTop:document.getElementById('vSubLayer').getBoundingClientRect().top});})()`);
  ok(geo100.pos === 100 && near(geo100.blockTop, geo100.contentTop + geo100.T, 1.5), 'p=100: block top = content top + T', { expect: geo100.contentTop + geo100.T, got: geo100.blockTop, T: geo100.T, geo100 });
  ok(geo100.shown === true && geo100.blockTop >= geo100.contentTop - 0.5 && geo100.blockBottom <= geo100.contentTop + geo0.contentH + 0.5, 'p=100: block fully inside content rect (not clipped at top)', geo100);
  await EV(`resetSubLine()`); await sleep(200);

  /* bar visibility does not move overlay: pause -> controls visible; play -> controls hide after 3000ms */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.muted=true; v.play(); return true;})()`); await sleep(500);
  const visBefore = await over();
  ok(visBefore.controlsVisible === true, 'playing: controls visible right after start', visBefore.controlsVisible);
  await sleep(3400);
  const visHide = await over();
  ok(visHide.controlsVisible === false && visHide.shown === true && near(visHide.rect.t, visBefore.rect.t, 0.01) && near(visHide.rect.b, visBefore.rect.b, 0.01) && near(visHide.rect.l, visBefore.rect.l, 0.01), 'controls hide after 3s: overlay rectangle unchanged (0px jump)', { before: visBefore.rect, after: visHide.rect, vis: visHide.controlsVisible });
  /* wake controls by mouse move -> still same */
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 300, button: 'none', buttons: 0 });
  await sleep(350);
  const visBack = await over();
  ok(visBack.controlsVisible === true && near(visBack.rect.t, visBefore.rect.t, 0.01), 'controls woken: overlay rectangle still unchanged', { rect: visBack.rect });
  /* pause for remaining tests */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); return true;})()`); await sleep(300);

  /* size 300% + 2-line subtitle (wide.zh-2.srt): no overflow outside content rect */
  await EV(`setSubFont(300)`); await sleep(100);
  const ov300 = await over();
  ok(ov300.font === 300 && near(parseFloat(ov300.cssFont), 90, 0.6), '300% in 600-short-side stage -> 90px font (short side 5% * 3)', { font: ov300.font, css: ov300.cssFont });
  ok(ov300.rect.t >= ov300.video.t - 0.5 && ov300.rect.b <= ov300.video.b + 0.5, '300% + 2 lines stays inside video rect', { block: ov300.rect, video: ov300.video });
  await EV(`setSubFont(100)`); await sleep(100);

  /* ============ C3. rich text whitelist + XSS ============ */
  console.log('--- rich text whitelist + XSS (S8) ---');
  ok(await openSub(), 'open subtitle menu for rich-text track');
  await clickSel('#vSubMenu [data-extsub="wide.zh-1.srt"]'); await sleep(700);
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(350);
  let rich = await over();
  ok(rich.shown === true && rich.italics >= 1 && rich.bolds >= 1 && rich.unders >= 1, 'rich text: <i>, <b>, <u> rendered as elements', { i: rich.italics, b: rich.bolds, u: rich.unders, text: rich.text });
  ok(/ITALIC/.test(rich.text) && /BOLD/.test(rich.text) && /NESTED/.test(rich.text) && /UNDER/.test(rich.text), 'rich text: nested/italic/bold/underline text kept', rich.text);
  ok(rich.scripts === 0, 'rich text: no script node from VTT');
  await openSub(); await clickSel('#vSubMenu [data-extsub="wide.zh-xss.srt"]'); await sleep(700);
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(350);
  let xss = await over();
  ok(xss.scripts === 0 && xss.imgs === 0 && xss.xss === 0 && /SAFE/.test(xss.text), 'XSS payload: no script/img nodes, no execution, text kept', { scripts: xss.scripts, imgs: xss.imgs, xss: xss.xss, text: xss.text });
  ok(typeof xss.html === 'string' && !/<script/i.test(xss.html) && !/<img/i.test(xss.html), 'overlay innerHTML has no script/img tags', xss.html);

  /* ============ C4. tall video: contentRect not stage ============ */
  console.log('--- tall video in pseudo fullscreen: overlay follows contentRect (no pillarbox) ---');
  await closeSub();
  ok(await openRel('browse/tall.mp4'), 'open tall.mp4');
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=2; return true;})()`); await sleep(300);
  await waitFor(`!!(subInfo && !document.getElementById('vSub').hidden)`, 8000);
  ok(await openSub(), 'open subtitle menu for tall video');
  await clickSel('#vSubMenu [data-extsub="tall.zh-1.srt"]'); await sleep(700);
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(350);
  const tall = await over();
  const tallGeo = await J(`(function(){var v=document.querySelector('#vStage video'); var vr=v.getBoundingClientRect(); var cr=PlayerControls.videoContentRect({left:0,top:0,width:vr.width,height:vr.height}, v.videoWidth, v.videoHeight); var l=document.getElementById('vSubLayer').getBoundingClientRect(); return JSON.stringify({vrW:vr.width,vrH:vr.height,crW:cr.width,crH:cr.height,crL:vr.left+(vr.width-cr.width)/2,layerW:l.width,layerH:l.height,layerL:l.left,shown:true});})()`);
  ok(tallGeo.crW < tallGeo.vrW - 50 && near(tallGeo.layerW, tallGeo.crW, 1.5) && near(tallGeo.layerL, tallGeo.crL, 1.5) && near(tallGeo.layerH, tallGeo.crH, 1.5), 'tall video: overlay layer = contentRect width/left (pillarbox excluded), not stage', tallGeo);
  ok(tall.shown === true && /TALL SUB/.test(tall.text), 'tall video overlay visible', { shown: tall.shown, text: tall.text });
  /* position 50% moves within content rect */
  await EV(`resetSubLine(); nudgeSubLine(1);`); await sleep(150);
  const tall50 = await over();
  ok(tall50.pos === 5 && tall50.rect.b < tall.rect.b - 1, 'tall video: position +5% moves block up inside content rect', { pos: tall50.pos, before: tall.rect.b, after: tall50.rect.b });
  await EV(`resetSubLine()`); await sleep(100);

  /* ============ C5. storage: new key valid/invalid; old keys ignored; no migration ============ */
  console.log('--- storage: fb-sub-font-size / old keys ignored / no migration ---');
  await EV(`setSubFont(250)`); await sleep(120);
  const savedFont = await EV(`localStorage.getItem('fb-sub-font-size')`);
  ok(savedFont === '250', 'fb-sub-font-size saved as string 250', savedFont);
  await EV(`(function(){resetSubLine(); nudgeSubLine(1); nudgeSubLine(1); return true;})()`);
  await sleep(120);
  const savedRel = await J(`(function(){var cur=viewer.list[viewer.i]; return JSON.stringify({rel:cur.rel, saved:JSON.parse(localStorage.getItem('fb-vsub:'+cur.rel)||'null'), pos:subPos});})()`);
  ok(savedRel.saved && savedRel.saved.p === 10 && savedRel.saved.n === undefined && savedRel.pos === 10, 'fb-vsub saved as {t,o,p} with p=10, no old n field', savedRel);
  /* reload: values restore; old keys ignored */
  await EV(`(function(){localStorage.setItem('fb-sub-font','l'); localStorage.setItem('fb-sub-font-size','113'); return true;})()`);
  await cmd('Page.reload'); await sleep(3000);
  ok(await openRel('browse/wide.mp4'), 'reopen wide.mp4 after reload');
  let restored = await J(`JSON.stringify({font:subFontSize,pos:subPos,css:getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim(),oldFont:localStorage.getItem('fb-sub-font')})`);
  ok(restored.font === 110 && restored.css === '110%', 'fb-sub-font-size 113 -> rounded to 110; old fb-sub-font=l ignored', restored);
  /* corrupt values */
  await EV(`(function(){localStorage.setItem('fb-sub-font-size','abc'); localStorage.setItem('fb-vsub:browse/wide.mp4', JSON.stringify({t:'',o:0,n:3})); return true;})()`);
  await cmd('Page.reload'); await sleep(3000);
  await openRel('browse/wide.mp4');
  restored = await J(`JSON.stringify({font:subFontSize,pos:subPos,raw:localStorage.getItem('fb-vsub:browse/wide.mp4')})`);
  ok(restored.font === 100 && restored.pos === 0, 'invalid font -> 100; old record with only n=3 -> pos 0 (no migration)', restored);

  /* ============ C6. native fallback: position row hidden, delay/size work, p untouched ============ */
  console.log('--- native fallback (S7): position row hidden, saved p untouched ---');
  /* set p=25 in custom mode first */
  await cmd('Page.navigate', { url: BASE }); await sleep(3000);
  await openRel('browse/wide.mp4'); await sleep(600);
  await EV(`(function(){for(var i=0;i<5;i++) nudgeSubLine(1); return true;})()`); await sleep(120);
  const pBefore = await J(`JSON.stringify({pos:subPos, saved:JSON.parse(localStorage.getItem('fb-vsub:browse/wide.mp4')||'null')})`);
  ok(pBefore.pos === 25 && pBefore.saved.p === 25, 'custom mode: p set to 25 and saved', pBefore);
  await cmd('Page.navigate', { url: BASE + '?player=native' }); await sleep(3200);
  await openRel('browse/wide.mp4'); await sleep(1600);
  ok(await EV(`playerMode === 'native'`), '?player=native resolves native mode');
  const natMenu = await J(`(function(){var open=subOpen(); if(!open){document.getElementById('vSub').click();} var m=document.getElementById('vSubMenu'); var heads=[].slice.call(m.querySelectorAll('.vhead')).map(function(x){return x.textContent.replace(/\\s+/g,' ').trim();}); var out={open:subOpen(),heads:heads,pos:m.querySelectorAll('[data-subnudge]').length,size:m.querySelectorAll('[data-subf]').length,delay:m.querySelectorAll('[data-subdelay]').length,rel:viewer.list[viewer.i].rel,posVal:subPos,saved:JSON.parse(localStorage.getItem('fb-vsub:'+viewer.list[viewer.i].rel)||'null')}; return JSON.stringify(out);})()`);
  ok(natMenu.open === true && natMenu.pos === 0 && natMenu.delay === 3 && natMenu.size === 3, 'native fallback: no position buttons, delay + size rows present', natMenu);
  ok(!natMenu.heads.some((h) => /字幕位置/.test(h)) && natMenu.heads.some((h) => /^字幕延迟/.test(h)) && natMenu.heads.some((h) => /^字幕大小\s*100%$/.test(h)), 'native fallback: headings 字幕延迟/字幕大小 only, no 字幕位置', natMenu.heads);
  ok(natMenu.posVal === 25 && natMenu.saved && natMenu.saved.p === 25, 'native fallback: saved p=25 loaded but not rewritten/cleared', { posVal: natMenu.posVal, saved: natMenu.saved });
  /* The no-migration test above overwrote wide.mp4's saved track with t:'', so attach one explicitly in native mode. */
  await clickSel('#vSubMenu [data-extsub="wide.zh-2.srt"]'); await sleep(600);
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(400);
  await openSub();
  const natState = await J(`(function(){var v=document.querySelector('#vStage video'); var tr=trackEl&&trackEl.track; var l=document.getElementById('vSubLayer'); return JSON.stringify({v:!!v,tr:!!tr,mode:tr?tr.mode:null,hasLayer:!!l,shown:l?l.classList.contains('show'):false,subActive:subActive,nativeControls:v?v.controls:null});})()`);
  ok(natState.v && natState.mode === 'showing' && (!natState.hasLayer || !natState.shown), 'native fallback: track showing (browser draws), no overlay shown', natState);
  /* size row works in native */
  ok(await clickSel('#vSubMenu [data-subf="inc"]'), 'native: click size +');
  await sleep(250);
  ok((await EV(`subFontSize`)) === 110 && (await EV(`getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim()`)) === '110%', 'native fallback: size + -> 110% and --cue-font-size 110%');
  await closeSub();
  /* back to custom: position row returns and shows saved 25% */
  await cmd('Page.navigate', { url: BASE }); await sleep(3000);
  await openRel('browse/wide.mp4'); await sleep(600);
  ok(await openSub(), 'custom again: open subtitle menu');
  const backMenu = await J(`(function(){var m=document.getElementById('vSubMenu'); var h=m.querySelector('[data-nudgetxt]'); return JSON.stringify({pos:m.querySelectorAll('[data-subnudge]').length,txt:h?h.textContent:null,posVal:subPos});})()`);
  ok(backMenu.pos === 3 && backMenu.txt === '25%' && backMenu.posVal === 25, 'custom again: position row restored showing saved 25%', backMenu);
  await closeSub();

  /* ============ C7. D1 regression: error/cancel card hides overlay & stale text; recovery restores ============ */
  console.log('--- D1: error/cancel card hides stale subtitle overlay; recovery restores ---');
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=2; return true;})()`); await sleep(300);
  await openSub();
  const c7attached = await EV(`!!(subActive && trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`);
  if (!c7attached) { await clickSel('#vSubMenu [data-extsub="wide.zh-2.srt"]'); await sleep(700); }
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(350);
  await closeSub(); await sleep(200);
  const beforeCard = await over();
  ok(beforeCard.shown === true && beforeCard.text.length > 0, 'D1 precondition: overlay visible with cue text', { shown: beforeCard.shown, text: beforeCard.text });
  await EV(`showViewerCard({tone:'fail', what:'测试失败卡', why:'测试原因'})`); await sleep(150);
  const onCard = await over();
  const cardShown = await EV(`document.getElementById('vCancelled').classList.contains('show')`);
  const nativeAfterCard = await J(`JSON.stringify({blocked: playerGlue._subDebug ? false : false, layer: (function(){var l=document.getElementById('vSubLayer'); return l?l.className:null;})()})`);
  ok(cardShown === true && onCard.shown === false && onCard.text === '', 'D1: card shown -> overlay hidden and stale text cleared', { cardShown, shown: onCard.shown, text: onCard.text });
  /* laying out / resizing while card is visible must not resurrect the overlay */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('resize')); return true;})()`); await sleep(150);
  const afterResize = await over();
  ok(afterResize.shown === false, 'D1: resize while card visible does not re-show overlay', { shown: afterResize.shown });
  await EV(`hideViewerCancelled()`); await sleep(80);
  await EV(`playerGlue.refreshSubOverlay()`); await sleep(200);
  const recovered = await over();
  ok(recovered.shown === true && recovered.text.length > 0, 'D1: card dismissed -> overlay recovers with current cue text', { shown: recovered.shown, text: recovered.text });
  /* real media error event path: hide immediately, even before the card is built */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('error')); return true;})()`); await sleep(80);
  const onErr = await over();
  ok(onErr.shown === false && onErr.text === '', 'D1: video error event hides overlay immediately without waiting for card', { shown: onErr.shown, text: onErr.text });

  ok(pageErrors.length === 0, 'no uncaught page exceptions during the whole run', pageErrors.slice(0, 3));
} catch (err) {
  fail++;
  console.log('  XX  fatal: ' + ((err && err.stack) || err));
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { if (chrome) chrome.kill(); } catch (_) {}
  try { if (server) server.kill(); } catch (_) {}
  await sleep(500);
  try { if (profile) fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
}
console.log(`\nRESULT subtitlepos: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
