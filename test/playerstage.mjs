/* T-20261226-03: fullscreen video stage + unified chrome visibility.
   Part A: pure helper tests (module extracted from public/index.html).
   Part B: real isolated server + headless Chrome CDP:
     - windowed video lightbox keeps its card composition and normal top bar;
     - native fullscreen: video element fills the viewport with contain, no radius/shadow/margins;
       top bar, bottom bar, nav buttons and pointer hide together after 3000ms idle while playing;
       mouse move, keyboard, touch tap wake the whole layer; hover/focus/drag/menu/panel hold it;
       buffering keeps visible chrome visible and only shows a spinner when already hidden;
       switching videos keeps fullscreen stage; switching to an image drops video stage rules;
       exit fullscreen restores the windowed card and top bar stays normal while bottom bar hides;
       error keeps the whole chrome visible; close cleanup leaves no hidden classes or inert nodes;
     - pseudo fullscreen (mobile touch): same geometry and unified hide/wake, tap toggle,
       swipe seek HUD while chrome hidden, ended/paused hold, subtitle menu hold + cue lift,
       external player panel hold, nav settings (hidden/off/big/reversed) overlapped with hide.
     - T-20261228-02: viewer-style scrims on #viewer::before/::after stay above video and below
       the subtitle layer and chrome; scrim show/hide follows top/bottom chrome independently;
       progress track contrast; 1920x1080 white full-bleed pixel regression at p=0 and p=100.
   Usage: node test/playerstage.mjs
   Env: PLAYERSTAGE_PORT (8976), PLAYERSTAGE_CDP_PORT (9394), CHROME_PATH. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PLAYERSTAGE_PORT || 8976);
const CDP_PORT = Number(process.env.PLAYERSTAGE_CDP_PORT || 9394);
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
ok(!!PC && typeof PC.resolveStage === 'function', 'module exposes resolveStage');

let rs = PC.resolveStage({ fullscreen: false, video: true, visible: true });
ok(rs.videoFullscreen === false && rs.chromeHidden === false, 'stage: windowed video gets no fullscreen stage or hidden chrome', rs);
rs = PC.resolveStage({ fullscreen: true, video: false, visible: false });
ok(rs.videoFullscreen === false && rs.chromeHidden === false, 'stage: fullscreen image/audio gets no video stage or hidden chrome', rs);
rs = PC.resolveStage({ fullscreen: true, video: true, visible: true });
ok(rs.videoFullscreen === true && rs.chromeHidden === false, 'stage: fullscreen video visible -> stage on, chrome shown', rs);
rs = PC.resolveStage({ fullscreen: true, video: true, visible: false });
ok(rs.videoFullscreen === true && rs.chromeHidden === true, 'stage: fullscreen video hidden -> stage on, chrome hidden', rs);
rs = PC.resolveStage({});
ok(rs.videoFullscreen === false && rs.chromeHidden === false, 'stage: empty snapshot -> nothing applied', rs);

const baseSt = { enabled: true, ready: true, visible: true, playing: true, paused: false, ended: false, error: false, buffering: false, menuOpen: false, dragging: false, focusWithin: false, pointerOver: false };
ok(PC.shouldAutoHide(baseSt) === true, 'auto-hide: playing idle allows hide');
ok(PC.shouldAutoHide({ ...baseSt, buffering: true }) === false, 'T4: buffering while visible never auto-hides');
ok(PC.shouldAutoHide({ ...baseSt, paused: true }) === false && PC.shouldAutoHide({ ...baseSt, ended: true }) === false && PC.shouldAutoHide({ ...baseSt, error: true }) === false, 'paused/ended/error never auto-hide');
ok(PC.shouldAutoHide({ ...baseSt, menuOpen: true }) === false && PC.shouldAutoHide({ ...baseSt, dragging: true }) === false && PC.shouldAutoHide({ ...baseSt, focusWithin: true }) === false && PC.shouldAutoHide({ ...baseSt, pointerOver: true }) === false, 'menu/drag/focus/hover hold the chrome');
ok(PC.resolveVisible({ enabled: true, ready: true, paused: true, userVisible: false }) === true && PC.resolveVisible({ enabled: true, ready: true, playing: true, userVisible: false }) === false, 'visible: paused holds, playing + userHidden hides');
ok(PC.resolveVisible({ enabled: true, ready: true, error: true }) === false, 'visible: pure helper keeps T-01 error -> hidden (controller overrides only in fullscreen video)');

/* Static CSS contract: native (.vfs-native / :fullscreen) and pseudo (.vfs-pseudo) must share
   every geometry rule. The controller mirrors document.fullscreenElement === viewer as
   .vfs-native, so the native-state shim in B1 exercises the same CSS geometry path. */
const cssSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const cssRules = [];
for (const m of cssSrc.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sels = m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  cssRules.push({ sels, body: m[2].replace(/\s+/g, ' ') });
}
const ruleWith = (sel) => cssRules.filter((r) => r.sels.indexOf(sel) >= 0);
const pairOk = (a, b, decls) => {
  const hit = cssRules.find((r) => r.sels.indexOf(a) >= 0 && r.sels.indexOf(b) >= 0);
  return !!hit && decls.every((d) => hit.body.indexOf(d) >= 0);
};
const pairOk3 = (a, b, c, decls) => {
  const hit = cssRules.find((r) => r.sels.indexOf(a) >= 0 && r.sels.indexOf(b) >= 0 && r.sels.indexOf(c) >= 0);
  return !!hit && decls.every((d) => hit.body.indexOf(d) >= 0);
};
ok(pairOk3('#viewer.vfs-video.vfs-pseudo .stage video', '#viewer.vfs-video.vfs-native .stage video', '#viewer.vfs-video:fullscreen .stage video', ['width:100%', 'height:100%', 'max-width:none', 'max-height:none', 'object-fit:contain', 'border-radius:0', 'box-shadow:none']),
  'CSS: native (.vfs-native/:fullscreen) and pseudo share the 100% contain stage-video rule');
ok(pairOk3('#viewer.vfs-video.vfs-pseudo .stage', '#viewer.vfs-video.vfs-native .stage', '#viewer.vfs-video:fullscreen .stage', ['width:100%', 'height:100%', 'max-width:none', 'max-height:none', 'padding:0', 'margin:0']),
  'CSS: native and pseudo share the full-viewport stage rule');
ok(pairOk3('#viewer.vfs-video.vfs-pseudo', '#viewer.vfs-video.vfs-native', '#viewer.vfs-video:fullscreen', ['padding:0', 'background:#000', 'backdrop-filter:none']),
  'CSS: native and pseudo share the pure-black no-padding viewer rule');
const hideRules = ruleWith('#viewer.vfs-video.vchrome-hidden .nav.next');
ok(hideRules.some((r) => r.sels.indexOf('#viewer.vfs-video.vchrome-hidden .ov-top') >= 0 && r.sels.indexOf('#viewer.vfs-video.vchrome-hidden .nav.prev') >= 0 && /opacity:0/.test(r.body) && /visibility:hidden/.test(r.body) && /pointer-events:none/.test(r.body)),
  'CSS: vchrome-hidden hides top bar and both nav buttons with opacity/visibility/pointer-events');
ok(cssRules.some((r) => r.sels.indexOf('#viewer.vfs-video.vchrome-hidden .stage video') >= 0 && /cursor:none/.test(r.body)),
  'CSS: vchrome-hidden hides the pointer cursor over the video');
ok(/@media\s*\(prefers-reduced-motion:\s*reduce\)\{[^{}]*\.vctl,\.vctl-hud\{transition:none\}[^{}]*#viewer\.vfs-video \.ov-top,#viewer\.vfs-video \.nav\.prev,#viewer\.vfs-video \.nav\.next\{transition:none\}/.test(cssSrc.replace(/\s+/g, ' ')),
  'CSS: prefers-reduced-motion removes chrome transitions');
/* T-20261228-02 (rework after reviewer D1): scrims now live on #viewer::before/::after
   at z-index 1, below .vsub-layer z-index 2 and below every interactive chrome layer. */
const scrimBase = cssRules.find((r) => r.sels.indexOf('#viewer::before') >= 0 && r.sels.indexOf('#viewer::after') >= 0);
ok(!!scrimBase && /content:""/.test(scrimBase.body) && /position:absolute/.test(scrimBase.body) && /pointer-events:none/.test(scrimBase.body) && /z-index:1/.test(scrimBase.body),
  'CSS T-20261228-02: viewer scrims are absolute pointer-transparent backdrop layers at z-index 1');
const beforeScrimRules = ruleWith('#viewer::before');
const afterScrimRules = ruleWith('#viewer::after');
ok(beforeScrimRules.some((r) => /top:0/.test(r.body) && /height:calc\(104px \+ env\(safe-area-inset-top, 0px\)\)/.test(r.body)
  && /linear-gradient\(to bottom,rgba\(0,0,0,\.80\) 0%,rgba\(0,0,0,\.64\) 32%,rgba\(0,0,0,\.42\) 55%,rgba\(0,0,0,\.18\) 78%,rgba\(0,0,0,0\) 100%\)/.test(r.body)
  && /transition:opacity \.18s ease,visibility \.18s ease/.test(r.body)),
  'CSS T-20261228-02: desktop top scrim is a 104px (plus safe-area) viewer pseudo with the softer 5-stop curve');
ok(beforeScrimRules.some((r) => /height:calc\(92px \+ env\(safe-area-inset-top, 0px\)\)/.test(r.body)),
  'CSS T-20261228-02: narrow top scrim is 92px (plus safe-area)');
ok(afterScrimRules.some((r) => /bottom:0/.test(r.body) && /height:132px/.test(r.body)
  && /linear-gradient\(to top,rgba\(0,0,0,\.84\) 0%,rgba\(0,0,0,\.68\) 35%,rgba\(0,0,0,\.28\) 64%,rgba\(0,0,0,\.10\) 80%,rgba\(0,0,0,0\) 100%\)/.test(r.body)
  && /opacity:0;visibility:hidden/.test(r.body)),
  'CSS T-20261228-02: desktop bottom scrim is a 132px viewer pseudo, hidden until bottom chrome shows');
ok(afterScrimRules.some((r) => /height:140px/.test(r.body)
  && /linear-gradient\(to top,rgba\(0,0,0,\.84\) 0%,rgba\(0,0,0,\.72\) 35%,rgba\(0,0,0,\.56\) 55%,rgba\(0,0,0,\.24\) 78%,rgba\(0,0,0,0\) 100%\)/.test(r.body)),
  'CSS T-20261228-02: narrow bottom scrim is 140px with the mobile 5-stop curve');
ok(ruleWith('#viewer:has(.vctl.show)::after').some((r) => /opacity:1;visibility:visible/.test(r.body)),
  'CSS T-20261228-02: bottom scrim shows with .vctl.show (bottom chrome visible)');
ok(ruleWith('#viewer.vfs-video.vchrome-hidden::before').some((r) => /opacity:0;visibility:hidden/.test(r.body)),
  'CSS T-20261228-02: top scrim hides with .vchrome-hidden in fullscreen video');
ok(!ruleWith('.ov-top').some((r) => /linear-gradient/.test(r.body)) && ruleWith('.ov-top::before').length === 0,
  'CSS T-20261228-02: .ov-top no longer carries its own gradient or pseudo scrim');
ok(!ruleWith('.vctl').some((r) => /linear-gradient/.test(r.body)) && !ruleWith('.vctl .vctl-bar').some((r) => /linear-gradient/.test(r.body)),
  'CSS T-20261228-02: .vctl and .vctl-bar no longer paint gradients');
const zIndexOf = (sel) => { const r = ruleWith(sel).find((x) => /z-index:-?\d+/.test(x.body)); const m = r && r.body.match(/z-index:(-?\d+)/); return m ? Number(m[1]) : NaN; };
ok(zIndexOf('#viewer::before') === 1 && zIndexOf('#viewer::after') === 1 && zIndexOf('.vsub-layer') === 2 && zIndexOf('.ov-top') === 3 && zIndexOf('.nav') === 4 && zIndexOf('.vctl') === 5
  && zIndexOf('.ov-link') === 6 && zIndexOf('#vToast') === 7 && zIndexOf('#vCancelled') === 8 && zIndexOf('#vChoose') === 9,
  'CSS T-20261228-02: z-order scrims(1) < subtitles(2) < top(3) < nav(4) < controls(5) < open-link(6) < toast(7) < cancelled(8) < choose(9)',
  { scrim: zIndexOf('#viewer::before'), sub: zIndexOf('.vsub-layer'), top: zIndexOf('.ov-top'), nav: zIndexOf('.nav'), vctl: zIndexOf('.vctl'), link: zIndexOf('.ov-link'), toast: zIndexOf('#vToast') });
ok(cssSrc.replace(/\s+/g, ' ').includes('#viewer.vfs-video .nav.next{transition:none} #viewer::before,#viewer::after{transition:none} }'),
  'CSS T-20261228-02: reduced-motion also removes scrim transitions');
ok(ruleWith('.vctl .vctl-track').some((r) => /background:rgba\(255,255,255,\.32\)/.test(r.body) && /box-shadow:0 0 0 1px rgba\(0,0,0,\.30\)/.test(r.body)),
  'CSS T-20261228-02: progress track base raised to .32 with a 1px dark outline');
ok(ruleWith('.vctl .vctl-buf').some((r) => /background:rgba\(255,255,255,\.46\)/.test(r.body)),
  'CSS T-20261228-02: buffered segment raised to .46');

/* ------------------------------------------------------------ Part B: browser */
console.log('=== B. browser (real isolated server + headless Chrome) ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-playerstage-'));
const media = path.join(tmp, 'browse');
fs.mkdirSync(media, { recursive: true });
const mk = (name, w, h, color) => {
  const out = path.join(media, name);
  const ff = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color || 'black'}:size=${w}x${h}:rate=5`,
    '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', out], { encoding: 'utf8' });
  if (ff.status !== 0 || !fs.existsSync(out)) { console.log('  XX  ffmpeg fixture failed: ' + name + ' ' + (ff.error || ff.stderr || ff.status)); process.exit(1); }
};
mk('a-wide.mp4', 640, 360);
mk('b-wide2.mp4', 640, 360);
mk('c-square.mp4', 480, 360);
mk('d-ultrawide.mp4', 840, 360);
mk('e-portrait.mp4', 360, 640);
mk('w-white.mp4', 1280, 720, 'white');
const pic = path.join(media, 'f-image.png');
const ffp = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:size=1600x900', '-frames:v', '1', pic], { encoding: 'utf8' });
if (ffp.status !== 0 || !fs.existsSync(pic)) { console.log('  XX  ffmpeg image fixture failed: ' + (ffp.error || ffp.stderr || ffp.status)); process.exit(1); }
fs.writeFileSync(path.join(media, 'a-wide.zh-1.srt'), '1\n00:00:00,000 --> 00:01:59,500\nONE LINE SUBTITLE\n', 'utf8');
fs.writeFileSync(path.join(media, 'w-white.zh-1.srt'), '1\n00:00:00,000 --> 00:01:59,500\nWHITE ONE\nWHITE TWO\n', 'utf8');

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
  Escape: ['Escape', 'Escape', 27], Tab: ['Tab', 'Tab', 9], ' ': [' ', 'Space', 32], x: ['x', 'KeyX', 88],
};
const key = async (name) => { const k = KEYS[name]; await cmd('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k[0], code: k[1], windowsVirtualKeyCode: k[2], nativeVirtualKeyCode: k[2] }); await sleep(30); await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: k[0], code: k[1], windowsVirtualKeyCode: k[2], nativeVirtualKeyCode: k[2] }); };
const setViewport = async (w, h, mobile, dsf) => { await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf || 1, mobile: !!mobile }); await cmd('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: 5 }); };
const setUA = async (ua) => cmd('Emulation.setUserAgentOverride', { userAgent: ua });

const SNAP = `JSON.stringify((function(){
  var v=document.querySelector('#vStage video');
  var img=document.querySelector('#vStage img');
  var vel=document.getElementById('viewer');
  var stage=document.getElementById('vStage');
  var top=document.querySelector('#viewer .ov-top');
  var np=document.getElementById('vPrev'), nn=document.getElementById('vNext');
  var root=document.getElementById('vCtl');
  var c=window.__playerCtl;
  var cs=function(e){return e?getComputedStyle(e):null;};
  var rect=function(e){if(!e)return null;var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};};
  var cv=cs(v), ct=cs(top), cnp=cs(np), cnn=cs(nn), cr=cs(root), cvw=cs(vel), cst=cs(stage);
  var f=focusablesIn(document.getElementById('viewer')).map(function(e){return e.id||e.className||e.tagName;});
  var tr=(typeof trackEl!=='undefined'&&trackEl&&trackEl.track)?trackEl.track:null;
  var cue=tr&&tr.cues&&tr.cues.length?tr.cues[0]:null;
  var bs=document.getElementById('vCtlBufSpin');
  var hudEl=document.getElementById('vCtlHud');
  var subL=document.getElementById('vSubLayer');
  var subB=subL?subL.querySelector('.vsub-block'):null;
  var subR=subB?subB.getBoundingClientRect():null;
  var chud=cs(hudEl);
  return {
    mode:playerMode, open:viewer.open, idx:viewer.i,
    hasVideo:!!v, hasImg:!!img, paused:v?v.paused:null, ended:v?v.ended:null, muted:v?v.muted:null,
    t:v?v.currentTime:null, dur:v?v.duration:null, ready:v?v.readyState:0, vw:v?v.videoWidth:0, vh:v?v.videoHeight:0,
    controls:v?v.controls:null, src:v?(v.currentSrc||v.src||''):'',
    fsEl:document.fullscreenElement?document.fullscreenElement.id:null,
    viewerCls:vel.className, pseudo:vel.classList.contains('vfs-pseudo'), vfsNative:vel.classList.contains('vfs-native'), vfsVideo:vel.classList.contains('vfs-video'), vchromeHidden:vel.classList.contains('vchrome-hidden'),
    iw:window.innerWidth, ih:window.innerHeight,
    viewerRect:rect(vel), stageRect:rect(stage), videoRect:rect(v), imgRect:rect(img),
    vidCss:cv?{objectFit:cv.objectFit,borderRadius:cv.borderRadius,boxShadow:cv.boxShadow,maxWidth:cv.maxWidth,maxHeight:cv.maxHeight,width:cv.width,height:cv.height,cursor:cv.cursor,display:cv.display}:null,
    viewerCss:cvw?{bg:cvw.backgroundColor,padT:cvw.paddingTop,padL:cvw.paddingLeft,padR:cvw.paddingRight,padB:cvw.paddingBottom,backdrop:cvw.backdropFilter||cvw.webkitBackdropFilter}:null,
    stageCss:cst?{maxW:cst.maxWidth,maxH:cst.maxHeight,padL:cst.paddingLeft,padR:cst.paddingRight}:null,
    top:{op:ct.opacity,vis:ct.visibility,pe:ct.pointerEvents,inert:top.hasAttribute('inert'),rect:rect(top)},
    navP:{op:cnp.opacity,vis:cnp.visibility,pe:cnp.pointerEvents,inert:np.hasAttribute('inert'),disabled:np.disabled,rect:rect(np)},
    navN:{op:cnn.opacity,vis:cnn.visibility,pe:cnn.pointerEvents,inert:nn.hasAttribute('inert'),disabled:nn.disabled,rect:rect(nn)},
    root:{cls:root?root.className:null,op:cr?cr.opacity:null,vis:cr?cr.visibility:null,inert:root?root.hasAttribute('inert'):null},
    buf:{cls:bs?bs.className:null,disp:bs?cs(bs).display:null},
    hudHidden:hudEl?hudEl.hidden:null, hudCls:hudEl?hudEl.className:null, hudVis:chud?chud.visibility:null, hudOpacity:chud?chud.opacity:null,
    hudDelta:document.getElementById('vCtlHudDelta')?document.getElementById('vCtlHudDelta').textContent:null,
    hudTime:document.getElementById('vCtlHudTime')?document.getElementById('vCtlHudTime').textContent:null,
    dbg:c?c._debug():null,
    focusables:f, active:document.activeElement?(document.activeElement.id||document.activeElement.tagName):null,
    subOpen:subOpen(), vLinkHidden:vLink?vLink.hidden:null, subBtnHidden:vSubBtn?vSubBtn.hidden:null,
    cue:cue?{line:cue.line,snap:cue.snapToLines}:null, cues:tr&&tr.cues?tr.cues.length:0,
    sub:{shown:!!(subL&&subL.classList.contains('show')), text:subB?subB.textContent:'', rect:subR?{l:subR.left,t:subR.top,w:subR.width,h:subR.height,b:subR.bottom}:null, layer:rect(subL)},
    tbodyCls:document.body.className, bodyCursor:cs(document.body)?cs(document.body).cursor:null
  };
})())`;
const snap = () => J(SNAP);
const scrimProbe = async () => J(`(function(){
  var g=function(e,p){return getComputedStyle(e,p||null);};
  var top=document.querySelector('#viewer .ov-top');
  var bar=document.getElementById('vCtlBar');
  var root=document.getElementById('vCtl');
  var track=root?root.querySelector('.vctl-track'):null;
  var buf=root?root.querySelector('.vctl-buf'):null;
  var vel=document.getElementById('viewer');
  if(!top||!bar||!root||!track||!buf||!vel) return 'null';
  var vb=g(vel,'::before'), va=g(vel,'::after'), tb=g(top), rb=g(root), tc=g(track), bc=g(buf), bs=g(bar);
  var sub=document.getElementById('vSubLayer'), nav=document.getElementById('vNext'), link=document.getElementById('vLink');
  var tr=top.getBoundingClientRect(), br=bar.getBoundingClientRect(), vr=vel.getBoundingClientRect();
  return JSON.stringify({
    topH:tr.height, barH:br.height, viewerH:vr.height, viewerW:vr.width,
    before:{h:vb.height,pos:vb.position,z:vb.zIndex,pe:vb.pointerEvents,op:vb.opacity,vis:vb.visibility,bg:vb.backgroundImage},
    after:{h:va.height,pos:va.position,z:va.zIndex,pe:va.pointerEvents,op:va.opacity,vis:va.visibility,bg:va.backgroundImage},
    topBg:tb.backgroundImage, barBg:bs.backgroundImage, rootBg:rb.backgroundImage, rootPe:rb.pointerEvents,
    trackBg:tc.backgroundColor, trackShadow:tc.boxShadow, bufBg:bc.backgroundColor,
    z:{sub:sub?g(sub).zIndex:null, top:tb.zIndex, nav:nav?g(nav).zIndex:null, vctl:rb.zIndex, link:link?g(link).zIndex:null}
  });
})()`);
const rgba0 = (a) => new RegExp('rgba\\(\\s*0\\s*,\\s*0\\s*,\\s*0\\s*,\\s*' + String(a).replace('.', '\\.') + '\\s*\\)');
const hasStop = (bg, a) => rgba0(a).test(bg || '');
/* Minimal 8-bit RGB/RGBA non-interlaced PNG decoder for CDP screenshots (node:zlib only). */
const decodePng = (buf) => {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, w = 0, h = 0, bit = 0, ctype = 0, inter = 0; const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len); pos += 12 + len;
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bit = data[8]; ctype = data[9]; inter = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!w || !h || bit !== 8 || (ctype !== 2 && ctype !== 6) || inter !== 0) throw new Error('unsupported PNG ' + [w, h, bit, ctype, inter].join(','));
  const bpp = ctype === 6 ? 4 : 3; const stride = w * bpp; const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * h); let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++]; const row = raw.subarray(p, p + stride); p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride); const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0; const b = prev ? prev[x] : 0; const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const pp = a + b - c; const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
  }
  return { width: w, height: h, bpp, data: out };
};
const shot = async () => {
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  if (!r || !r.result || !r.result.data) throw new Error('captureScreenshot failed');
  return decodePng(Buffer.from(r.result.data, 'base64'));
};
const pxAt = (img, x, y) => { const xi = Math.max(0, Math.min(img.width - 1, Math.round(x))), yi = Math.max(0, Math.min(img.height - 1, Math.round(y))); const i = (yi * img.width + xi) * img.bpp; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
const lumaStats = (img, x0, y0, x1, y1) => {
  let bright = 0, dark = 0, max = 0, n = 0;
  const ax = Math.max(0, Math.floor(x0)), bx = Math.min(img.width - 1, Math.ceil(x1) - 1);
  const ay = Math.max(0, Math.floor(y0)), by = Math.min(img.height - 1, Math.ceil(y1) - 1);
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
    const i = (y * img.width + x) * img.bpp; const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]; const v = Math.max(r, g, b);
    if (v > max) max = v; if (r >= 245 && g >= 245 && b >= 245) bright++; if (v <= 180) dark++; n++;
  }
  return { bright, dark, max, n };
};
let sp = null;

const play = async () => {
  await EV(`(function(){var v=document.querySelector('#vStage video'); if(!v) return false; v.muted=true; var p=v.play(); if(p&&p.catch)p.catch(function(){}); return true;})()`);
  return waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused && !v.ended;})()`, 6000);
};
const pause = async () => {
  await EV(`(function(){var v=document.querySelector('#vStage video'); if(v) v.pause(); return true;})()`);
  return waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.paused;})()`, 4000);
};
const wake = async () => { await EV(`window.__playerCtl && window.__playerCtl.wake()`); await sleep(120); };
const hideWait = async (ms) => { await sleep(ms === undefined ? 3450 : ms); };
const gotoBrowse = async () => {
  await EV(`(function(){var c=[].slice.call(document.querySelectorAll('#main .card')).filter(function(x){return /browse/.test(x.textContent||'');})[0]; if(c) c.click(); return !!c;})()`);
  await waitFor(`(state.items||[]).some(function(x){return /a-wide\\.mp4$/.test(x.rel||'');})`, 12000);
  await sleep(300);
};
const openVideo = async (rel) => {
  await EV(`(async function(){ await openRel(${JSON.stringify(rel)}); return true; })()`);
  const ready = await waitFor(`!!(document.querySelector('#vStage video') && window.__playerCtl && window.__playerCtl._debug().ready && window.__playerCtl.isControlsVisible())`, 15000);
  await sleep(350);
  return ready;
};
const openImage = async (rel) => {
  await EV(`(async function(){ await openRel(${JSON.stringify(rel)}); return true; })()`);
  const ready = await waitFor(`!!(document.querySelector('#vStage img'))`, 10000);
  await sleep(450);
  return ready;
};
const rectEqViewport = (s, r, iw, ih, tol) => !!r && near(r.l, 0, tol) && near(r.t, 0, tol) && near(r.w, iw, tol) && near(r.h, ih, tol);
const containInfo = (vw, vh, iw, ih) => { const k = Math.min(iw / vw, ih / vh); return { w: vw * k, h: vh * k }; };
const waitSubs = async () => waitFor(`!!(document.getElementById('vSub') && !document.getElementById('vSub').hidden)`, 8000);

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
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-ps-chrome-'));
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

  /* ============================================================ B1. desktop native fullscreen */
  console.log('--- B1. desktop windowed baseline + native fullscreen (1305x900) ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(3200);
  await gotoBrowse();
  ok(await openVideo('browse/a-wide.mp4'), 'open a-wide.mp4 in custom mode');
  ok(await waitSubs(), 'a-wide.mp4 exposes subtitle button (external srt)');
  await pause(); await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=2; return true;})()`); await sleep(250);
  let st = await snap();
  ok(st.mode === 'custom' && st.hasVideo && st.controls === false, 'custom mode active, native controls off', { mode: st.mode, controls: st.controls });
  const windowedRect = st.videoRect;
  ok(!st.vfsVideo && !st.vchromeHidden && !st.pseudo, 'windowed video: no fullscreen stage/hidden classes', { cls: st.viewerCls });
  ok(st.videoRect.w < st.iw - 100 && st.videoRect.h < st.ih - 60, 'windowed video keeps card composition (not viewport-filling)', { w: st.videoRect.w, h: st.videoRect.h });
  ok(st.vidCss.borderRadius === '8px' && st.vidCss.boxShadow !== 'none' && st.vidCss.maxWidth !== 'none' && st.vidCss.maxHeight !== 'none', 'windowed video keeps radius/shadow/fixed max caps', { r: st.vidCss.borderRadius, sh: st.vidCss.boxShadow, mw: st.vidCss.maxWidth, mh: st.vidCss.maxHeight });
  ok(st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && st.navP.inert === false && st.navN.inert === false, 'windowed top bar/nav normal and not inert', { top: st.top.op, np: st.navP.inert, nn: st.navN.inert });
  /* windowed playback: bottom bar auto-hides after 3s, top bar and nav stay normal */
  ok(await play(), 'windowed: video plays');
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.dbg.visible === false && st.root.vis === 'hidden', 'windowed: bottom bar auto-hides after 3000ms', { vis: st.dbg.visible, root: st.root.vis });
  ok(!st.vchromeHidden && st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && st.navP.inert === false && st.navN.inert === false, 'windowed: top bar and nav stay normal while bottom bar hides', { hidden: st.vchromeHidden, top: st.top.op });
  ok(JSON.stringify(st.videoRect) === JSON.stringify(windowedRect), 'windowed: video rect unchanged while bottom bar hides', { a: windowedRect, b: st.videoRect });
  sp = await scrimProbe();
  ok(sp && sp.before.op === '1' && sp.before.vis === 'visible' && sp.after.op === '0' && sp.after.vis === 'hidden',
    'T-20261228-02: windowed bottom bar hidden -> bottom scrim hidden while top scrim stays visible', sp && { before: sp.before, after: sp.after });
  await pause(); await wake(); await sleep(250);
  sp = await scrimProbe();
  ok(sp && sp.after.op === '1' && sp.after.vis === 'visible', 'T-20261228-02: waking the bottom bar restores the bottom scrim', sp && sp.after);

  /* Enter native fullscreen by clicking the bottom bar fullscreen button.
     On hosts where the automated browser rejects the Fullscreen API ("not granted"), fall back to a
     native-state shim: document.fullscreenElement reports the viewer and fullscreenchange fires,
     exactly what the controller consumes. Geometry for the native :fullscreen selector is pinned
     statically in Part A and dynamically verified through the shared pseudo selector in B2. */
  await clickSel('#vCtlFs');
  await waitFor(`document.fullscreenElement && document.fullscreenElement.id === 'viewer'`, 1800);
  await sleep(400);
  st = await snap();
  let nativeMode = (st.fsEl === 'viewer' && st.pseudo === false) ? 'real' : 'shim';
  if (nativeMode === 'shim') {
    if (st.pseudo === true) { await EV(`window.__playerCtl.exitPseudoFs()`); await sleep(400); }
    await EV(`(function(){var vel=document.getElementById('viewer'); window.__fsShim=null;
      try{Object.defineProperty(document,'fullscreenElement',{configurable:true,get:function(){return window.__fsShim||null;}});}catch(_){}
      vel.requestFullscreen=function(){window.__fsShim=vel; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve();};
      document.exitFullscreen=function(){window.__fsShim=null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve();};
      return true;})()`);
    await clickSel('#vCtlFs'); await sleep(500);
    st = await snap();
  }
  console.log('  INFO native fullscreen mode: ' + nativeMode + (nativeMode === 'shim' ? ' (requestFullscreen rejected in this automated browser; native state shimmed via document.fullscreenElement + fullscreenchange; .vfs-native drives the same CSS geometry as :fullscreen)' : ''));
  ok(nativeMode === 'real' || nativeMode === 'shim', 'native fullscreen branch available (real API or native-state shim)', nativeMode);
  ok(st.fsEl === 'viewer' && st.pseudo === false, 'native fullscreen state active on #viewer (no pseudo class)', { fsEl: st.fsEl, pseudo: st.pseudo });
  ok(st.vfsVideo === true && st.vchromeHidden === false, 'native fullscreen video adds vfs-video, chrome shown while paused', { cls: st.viewerCls });
  const fsVisibleRect = st.videoRect;
  ok(st.vfsNative === true, 'native fullscreen state mirrored as .vfs-native for shared geometry', { cls: st.viewerCls });
  ok(rectEqViewport(st, st.videoRect, st.iw, st.ih) && rectEqViewport(st, st.stageRect, st.iw, st.ih) && rectEqViewport(st, st.viewerRect, st.iw, st.ih),
    '16:9 video/stage/viewer rects equal the viewport', { vp: [st.iw, st.ih], video: st.videoRect, stage: st.stageRect });
  ok(st.vidCss.objectFit === 'contain' && st.vidCss.borderRadius === '0px' && st.vidCss.boxShadow === 'none' && st.vidCss.maxWidth === 'none' && st.vidCss.maxHeight === 'none',
    'fullscreen video: 100% contain, no radius/shadow/max caps', { fit: st.vidCss.objectFit, r: st.vidCss.borderRadius, sh: st.vidCss.boxShadow, mw: st.vidCss.maxWidth });
  ok(st.viewerCss.bg === 'rgb(0, 0, 0)' && st.viewerCss.padT === '0px' && st.viewerCss.padL === '0px' && st.viewerCss.padR === '0px' && st.viewerCss.padB === '0px', 'fullscreen viewer: pure black, no safe-area padding', st.viewerCss);
  ok(st.stageCss.maxW === 'none' && st.stageCss.maxH === 'none' && st.stageCss.padL === '0px' && st.stageCss.padR === '0px', 'fullscreen stage: no fixed side/bottom margins', st.stageCss);
  ok(st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && st.root.vis === 'visible' && st.root.op === '1' && !st.navP.inert && !st.navN.inert, 'fullscreen paused: top bar, bottom bar, nav all visible and interactive', { top: st.top.op, root: st.root.op, navP: st.navP.op });
  ok(st.vidCss.cursor !== 'none', 'pointer cursor visible while chrome is shown', st.vidCss.cursor);

  /* T-20261228-02: chrome scrim geometry/styles and click-through */
  sp = await scrimProbe();
  ok(sp && near(sp.topH, 53, 0.6) && near(sp.barH, 84, 0.6), 'T-20261228-02: desktop fullscreen bar heights stay 53px top / 84px bottom', sp && { topH: sp.topH, barH: sp.barH });
  ok(sp && /linear-gradient/.test(sp.before.bg) && hasStop(sp.before.bg, 0.8) && hasStop(sp.before.bg, 0.64) && hasStop(sp.before.bg, 0.42) && hasStop(sp.before.bg, 0.18) && hasStop(sp.before.bg, 0),
    'T-20261228-02: desktop top scrim uses the softer 5-stop gradient on #viewer::before', sp && sp.before);
  ok(sp && sp.before.h === '104px' && sp.before.pos === 'absolute' && sp.before.pe === 'none' && sp.before.z === '1' && sp.before.op === '1' && sp.before.vis === 'visible',
    'T-20261228-02: top scrim is a 104px pointer-transparent z1 viewer layer visible with the top bar', sp && sp.before);
  ok(sp && sp.topBg === 'none' && sp.barBg === 'none', 'T-20261228-02: .ov-top and .vctl-bar no longer paint their own gradient', sp && { top: sp.topBg, bar: sp.barBg });
  ok(sp && sp.rootBg === 'none', 'T-20261228-02: .vctl root no longer paints the bottom gradient', sp && sp.rootBg);
  ok(sp && /linear-gradient/.test(sp.after.bg) && hasStop(sp.after.bg, 0.84) && hasStop(sp.after.bg, 0.68) && hasStop(sp.after.bg, 0.28) && hasStop(sp.after.bg, 0.1) && hasStop(sp.after.bg, 0)
    && sp.after.h === '132px' && sp.after.pos === 'absolute' && sp.after.pe === 'none' && sp.after.z === '1' && sp.after.op === '1' && sp.after.vis === 'visible',
    'T-20261228-02: bottom scrim is a 132px pointer-transparent z1 viewer layer visible with .vctl.show', sp && sp.after);
  ok(sp && sp.z.sub === '2' && sp.z.top === '3' && sp.z.nav === '4' && sp.z.vctl === '5' && sp.z.link === '6',
    'T-20261228-02: computed z-order subtitles(2) < top bar(3) < nav(4) < controls(5) < open-link(6); scrims are z1', sp && sp.z);
  ok(sp && /rgba\(255,\s*255,\s*255,\s*0\.32\)/.test(sp.trackBg) && /rgba\(0,\s*0,\s*0,\s*0\.3\)/.test(sp.trackShadow) && /1px/.test(sp.trackShadow) && /rgba\(255,\s*255,\s*255,\s*0\.46\)/.test(sp.bufBg),
    'T-20261228-02: progress track contrast raised (.32 base, 1px dark outline, .46 buffer)', sp && { trackBg: sp.trackBg, shadow: sp.trackShadow, bufBg: sp.bufBg });
  const hr0 = await J(`(function(){var vel=document.getElementById('viewer'); var v=document.querySelector('#vStage video'); var r=vel.getBoundingClientRect(); var t=document.querySelector('#viewer .ov-top').getBoundingClientRect(); var b=document.getElementById('vCtlBar').getBoundingClientRect(); var x=r.left+r.width/2; var hitT=document.elementFromPoint(x,t.bottom+20); var hitB=document.elementFromPoint(x,b.top-20); return JSON.stringify({topTail:{x:x,y:t.bottom+20,hit:hitT?(hitT.tagName+'.'+(hitT.className||'')):null,isVideo:hitT===v},bottomTail:{x:x,y:b.top-20,hit:hitB?(hitB.tagName+'.'+(hitB.className||'')):null,isVideo:hitB===v}});})()`);
  ok(hr0 && hr0.topTail.isVideo === true, 'T-20261228-02: pointer at top gradient tail (20px below bar) passes through to the video', hr0 && hr0.topTail);
  ok(hr0 && hr0.bottomTail.isVideo === true, 'T-20261228-02: pointer at bottom gradient tail (20px above bar) passes through to the video', hr0 && hr0.bottomTail);
  await clickAt(hr0.topTail.x, hr0.topTail.y);
  const playedByTail = await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused && !v.ended;})()`, 3500);
  await clickAt(hr0.topTail.x, hr0.topTail.y);
  const pausedByTail = await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.paused;})()`, 3500);
  ok(playedByTail && pausedByTail, 'T-20261228-02: clicking top scrim tail still toggles playback through to the video (no overlay hit target)', { playedByTail, pausedByTail });

  /* paused: stays visible beyond 3000ms, geometry stable */
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true && st.top.op === '1' && st.root.vis === 'visible', 'fullscreen paused: chrome stays visible after 3000ms', { hidden: st.vchromeHidden, vis: st.dbg.visible });
  ok(JSON.stringify(st.videoRect) === JSON.stringify(fsVisibleRect), 'paused: video rect unchanged', { a: fsVisibleRect, b: st.videoRect });

  /* playing + idle 3000ms: whole chrome hides together */
  ok(await play(), 'fullscreen: video plays');
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.dbg.chromeHidden === true, 'fullscreen playing idle: viewer gets vchrome-hidden', { hidden: st.vchromeHidden, dbg: st.dbg.visible });
  ok(st.top.op === '0' && st.top.vis === 'hidden' && st.top.pe === 'none' && st.top.inert === true, 'hidden: top bar opacity 0, visibility hidden, no pointer events, inert', { op: st.top.op, vis: st.top.vis, pe: st.top.pe, inert: st.top.inert });
  ok(st.navP.op === '0' && st.navP.vis === 'hidden' && st.navP.pe === 'none' && st.navP.inert === true && st.navN.op === '0' && st.navN.vis === 'hidden' && st.navN.pe === 'none' && st.navN.inert === true, 'hidden: both nav buttons opacity 0, visibility hidden, no pointer events, inert', { p: st.navP, n: st.navN });
  ok(st.root.op === '0' && st.root.vis === 'hidden' && st.root.inert === true && !/\bshow\b/.test(st.root.cls || ''), 'hidden: bottom bar hidden and inert', st.root);
  ok(st.vidCss.cursor === 'none', 'hidden: mouse pointer cursor none', st.vidCss.cursor);
  ok(JSON.stringify(st.videoRect) === JSON.stringify(fsVisibleRect), 'hidden: video rect identical to visible state (no layout jump)', { visible: fsVisibleRect, hidden: st.videoRect });
  ok(!st.focusables.some((x) => /vOpen|vDownload|vSub|vPrev|vNext|vCtl/.test(x)), 'hidden: Tab order excludes top bar, nav and bottom bar controls', st.focusables);
  sp = await scrimProbe();
  ok(sp && sp.before.op === '0' && sp.before.vis === 'hidden' && sp.after.op === '0' && sp.after.vis === 'hidden',
    'T-20261228-02: fullscreen chrome hidden -> both top and bottom scrims hidden', sp && { before: sp.before, after: sp.after });

  /* hidden: clicking old control positions triggers no button action. The raw press wakes the
     chrome through pointerdown; the release then lands on the now-visible top bar, so no menu
     opens and nothing pages. */
  const idxBefore = st.idx;
  const subHiddenRect = await centerOf('#vSub');
  await mouse('mousePressed', subHiddenRect.x, subHiddenRect.y); await sleep(40);
  await mouse('mouseReleased', subHiddenRect.x, subHiddenRect.y);
  await sleep(350);
  st = await snap();
  ok(st.idx === idxBefore && st.subOpen === false && st.dbg.menuOpen === false, 'hidden click at old subtitle button position opens no menu and does not page', { idx: st.idx, subOpen: st.subOpen, menu: st.dbg.menuOpen });
  ok(st.vchromeHidden === false && st.top.op === '1' && st.root.vis === 'visible' && st.navP.inert === false && st.navN.inert === false, 'raw press on hidden chrome wakes the whole layer', { top: st.top.op, root: st.root.vis });
  sp = await scrimProbe();
  ok(sp && sp.before.op === '1' && sp.before.vis === 'visible' && sp.after.op === '1' && sp.after.vis === 'visible',
    'T-20261228-02: waking the chrome restores both top and bottom scrims', sp && { before: sp.before, after: sp.after });
  /* let the chrome hide again, then a raw click on the video center pauses it (desktop semantics) and wakes */
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true && st.paused === false, 'precondition: chrome hidden again before desktop click-through', { hidden: st.vchromeHidden, paused: st.paused });
  const vc0 = st.videoRect;
  await mouse('mousePressed', vc0.l + vc0.w / 2, vc0.t + vc0.h / 2); await sleep(40);
  await mouse('mouseReleased', vc0.l + vc0.w / 2, vc0.t + vc0.h / 2);
  await sleep(350);
  st = await snap();
  ok(st.paused === true && st.vchromeHidden === false, 'desktop click on hidden video pauses and wakes the whole chrome', { paused: st.paused, hidden: st.vchromeHidden });
  ok(st.top.op === '1' && st.root.vis === 'visible' && st.navP.inert === false && st.navN.inert === false, 'woken by click: all layers restored', { top: st.top.op, root: st.root.vis });
  /* resume with a raw click on the video and hide again */
  await mouse('mousePressed', vc0.l + vc0.w / 2, vc0.t + vc0.h / 2); await sleep(40);
  await mouse('mouseReleased', vc0.l + vc0.w / 2, vc0.t + vc0.h / 2);
  await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused;})()`, 4000);
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'hidden again after resuming and idling', { hidden: st.vchromeHidden, paused: st.paused });

  /* Tab while hidden: wakes chrome and lands on a visible control, never on inert nodes */
  await key('Tab'); await sleep(250);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true && st.top.inert === false && st.navP.inert === false, 'Tab while hidden wakes the whole chrome', { hidden: st.vchromeHidden, active: st.active });
  ok(!!st.active && st.active !== 'BODY' && st.focusables.indexOf(st.active) >= 0, 'Tab lands on a focusable inside the visible chrome', { active: st.active, first: st.focusables.slice(0, 4) });
  await EV(`(function(){try{document.activeElement&&document.activeElement.blur();}catch(_){} return true;})()`);
  await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'blurred focus lets the chrome hide again', { hidden: st.vchromeHidden });

  /* mouse move wakes all layers together; idle hides them together again */
  const vc = st.videoRect;
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(260);
  st = await snap();
  ok(st.vchromeHidden === false && st.top.op === '1' && st.top.vis === 'visible' && st.root.vis === 'visible' && st.navP.vis === 'visible', 'one mouse move restores top bar, bottom bar and nav together', { hidden: st.vchromeHidden, top: st.top.op, root: st.root.vis, nav: st.navP.vis });
  await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true && st.top.op === '0' && st.root.vis === 'hidden' && st.navP.vis === 'hidden', 'after idle top bar, bottom bar and nav leave together', { hidden: st.vchromeHidden, top: st.top.op, root: st.root.vis, nav: st.navP.vis });

  /* keyboard/remote action wakes the chrome and restarts the timer */
  await key('x'); await sleep(200);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'any key action wakes fullscreen chrome', { hidden: st.vchromeHidden });
  await sleep(2000); await key('x'); await sleep(1800);
  st = await snap();
  ok(st.vchromeHidden === false, 'another key before 3000ms restarts the hide timer', { hidden: st.vchromeHidden });
  await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'keyboard timer still hides after final idle window', { hidden: st.vchromeHidden });

  /* hover hold: bottom bar, top-bar interactive button, nav button; top-bar blank only resets timer */
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(250);
  let barC = await centerOf('#vCtlBar');
  await moveMouse(barC.x, barC.y); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'hover bottom bar keeps whole chrome visible past 3000ms', { hidden: st.vchromeHidden, hover: st.dbg.chromeHover });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'leaving bottom bar restarts timer and hides chrome', { hidden: st.vchromeHidden });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(200);
  let subC = await centerOf('#vSub');
  await moveMouse(subC.x, subC.y); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.chromeHover === true, 'hover top-bar interactive button keeps whole chrome visible', { hidden: st.vchromeHidden, hover: st.dbg.chromeHover });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'leaving top-bar button restarts timer and hides chrome', { hidden: st.vchromeHidden });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(200);
  const topR = st.top.rect;
  await moveMouse(topR.l + 40, topR.t + Math.min(24, topR.h / 2)); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'hovering blank top-bar space only resets timer, does not hold chrome', { hidden: st.vchromeHidden, hover: st.dbg.chromeHover });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(200);
  let navC = await centerOf('#vNext');
  await moveMouse(navC.x, navC.y); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.chromeHover === true, 'hover nav button keeps whole chrome visible', { hidden: st.vchromeHidden, hover: st.dbg.chromeHover });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'leaving nav button restarts timer and hides chrome', { hidden: st.vchromeHidden });

  /* dragging progress bar holds chrome; release + move away restarts timer */
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(250);
  const pr = await centerOf('#vCtlProg .vctl-track');
  await moveMouse(pr.left + pr.w * 0.3, pr.y); await mouse('mousePressed', pr.left + pr.w * 0.3, pr.y); await sleep(80);
  await mouse('mouseMoved', pr.left + pr.w * 0.5, pr.y, { buttons: 1 }); await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true && st.dbg.dragging === true, 'dragging progress bar keeps whole chrome visible past 3000ms', { hidden: st.vchromeHidden, dragging: st.dbg.dragging });
  await mouse('mouseReleased', pr.left + pr.w * 0.5, pr.y); await sleep(300);
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.dragging === false, 'after release and pointer away chrome hides again', { hidden: st.vchromeHidden, dragging: st.dbg.dragging });
  ok(st.t >= 50 && st.t <= 70, 'drag seek committed on release', st.t);

  /* subtitle menu in fullscreen: opens while playing, holds chrome past 3000ms, cue lifts then resets */
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(250);
  await clickSel('#vSub'); await sleep(450);
  st = await snap();
  ok(st.subOpen === true && st.dbg.menuOpen === true && st.vchromeHidden === false, 'subtitle menu opens in fullscreen and notifies controller', { subOpen: st.subOpen, menu: st.dbg.menuOpen });
  await sleep(3400);
  st = await snap();
  ok(st.subOpen === true && st.vchromeHidden === false && st.top.op === '1' && st.root.vis === 'visible', 'open subtitle menu keeps whole chrome visible past 3000ms', { hidden: st.vchromeHidden, top: st.top.op });
  await EV(`(function(){var b=document.querySelector('[data-extsub="a-wide.zh-1.srt"]'); if(b) b.click(); return !!b;})()`);
  const attached = await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length === 1)`, 8000);
  await sleep(350);
  st = await snap();
  ok(attached && st.subOpen === false && st.cues === 1, 'external subtitle attaches from fullscreen menu and closes it', { attached: attached, cues: st.cues });
  ok(st.vchromeHidden === false && st.cue && st.cue.snap === true && st.cue.line === 'auto' && st.sub && st.sub.shown === true && st.sub.rect && st.sub.text.length > 0, 'fullscreen bar visible: custom subtitle overlay shown, native cue untouched', { cue: st.cue, sub: st.sub });
  const subRect0 = st.sub ? st.sub.rect : null;
  /* The pointer is still resting on #vSub after the click; move it onto the video so the hover
     hold ends and the 3000ms hide timer can run. */
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(250);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.chromeHover === false, 'pointer left subtitle button: hover hold released, chrome still visible before timer', { hover: st.dbg.chromeHover, hidden: st.vchromeHidden });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === true && st.cue && st.cue.line === 'auto' && st.cue.snap === true && st.sub && st.sub.shown === true && st.sub.rect && subRect0 && Math.abs(st.sub.rect.t - subRect0.t) < 0.01 && Math.abs(st.sub.rect.b - subRect0.b) < 0.01 && Math.abs(st.sub.rect.l - subRect0.l) < 0.01, 'chrome hidden: custom overlay stays at the same rectangle (no jump), native cue untouched', { hidden: st.vchromeHidden, cue: st.cue, before: subRect0, after: st.sub && st.sub.rect });
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(300);
  st = await snap();
  ok(st.vchromeHidden === false && st.cue && st.cue.line === 'auto' && st.sub && st.sub.rect && subRect0 && Math.abs(st.sub.rect.t - subRect0.t) < 0.01 && Math.abs(st.sub.rect.b - subRect0.b) < 0.01, 'chrome woken: custom overlay rectangle unchanged', { cue: st.cue, before: subRect0, after: st.sub && st.sub.rect });
  /* paused: menu open/close keeps chrome visible */
  await pause(); await sleep(250);
  await clickSel('#vSub'); await sleep(400);
  ok((await snap()).subOpen === true, 'subtitle menu reopens while paused');
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false && st.subOpen === true, 'paused + menu open: chrome stays visible', { hidden: st.vchromeHidden });
  await clickSel('#vSub'); await sleep(400);
  await sleep(3400);
  st = await snap();
  ok(st.subOpen === false && st.vchromeHidden === false && st.dbg.visible === true, 'paused + menu closed: chrome stays visible', { hidden: st.vchromeHidden, menu: st.subOpen });

  /* external player panel holds chrome; closing subtitle menu does not clear the panel hold */
  ok(await play(), 'resume playback for external panel test');
  await moveMouse(vc.l + vc.w / 2, vc.t + vc.h / 2); await sleep(250);
  await EV(`(function(){showOpenLink('browse/a-wide.mp4', true); return true;})()`);
  await sleep(350);
  st = await snap();
  ok(st.vLinkHidden === false && st.dbg.menuOpen === true && st.vchromeHidden === false, 'external player panel open notifies controller hold', { linkHidden: st.vLinkHidden, menu: st.dbg.menuOpen });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false && st.vLinkHidden === false, 'external player panel keeps whole chrome visible past 3000ms', { hidden: st.vchromeHidden });
  await clickSel('#vSub'); await sleep(400);
  await clickSel('#vSub'); await sleep(400);
  st = await snap();
  ok(st.subOpen === false && st.vLinkHidden === false && st.dbg.menuOpen === true && st.vchromeHidden === false, 'closing subtitle menu keeps external panel hold active', { subOpen: st.subOpen, linkHidden: st.vLinkHidden, menu: st.dbg.menuOpen });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false, 'chrome still held by external panel after menu closed', { hidden: st.vchromeHidden });
  await EV(`(function(){hideOpenLink(); return true;})()`); await sleep(300);
  st = await snap();
  ok(st.vLinkHidden === true && st.dbg.menuOpen === false, 'closing external panel releases hold', { linkHidden: st.vLinkHidden, menu: st.dbg.menuOpen });
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'after panel closed and idle, chrome hides again', { hidden: st.vchromeHidden });

  /* exit native fullscreen: windowed card composition and normal top bar return */
  await pause(); await wake(); await sleep(200);
  await clickSel('#vCtlFs'); await sleep(700);
  st = await snap();
  ok(st.fsEl === null && st.pseudo === false && st.vfsVideo === false && st.vchromeHidden === false, 'exit native fullscreen clears stage/hidden classes', { fsEl: st.fsEl, cls: st.viewerCls });
  ok(st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && !st.navP.inert && !st.navN.inert && st.root.inert === false, 'exit fullscreen: top bar, nav and bottom bar restored to windowed rules', { top: st.top.op, rootInert: st.root.inert });
  ok(JSON.stringify(st.videoRect) === JSON.stringify(windowedRect), 'exit fullscreen restores windowed video card rect', { now: st.videoRect, was: windowedRect });
  ok(st.vidCss.borderRadius === '8px' && st.vidCss.boxShadow !== 'none' && st.vidCss.maxWidth !== 'none' && st.vidCss.maxHeight !== 'none' && st.vidCss.cursor !== 'none', 'exit fullscreen restores radius, shadow, max caps and cursor', { r: st.vidCss.borderRadius, mw: st.vidCss.maxWidth, cur: st.vidCss.cursor });
  ok(await play(), 'windowed: plays again after exit');
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.dbg.visible === false && st.root.vis === 'hidden' && st.top.op === '1' && !st.vchromeHidden && !st.top.inert && !st.navP.inert, 'windowed after exit: only bottom bar hides, top bar and nav stay normal', { root: st.root.vis, top: st.top.op, hidden: st.vchromeHidden });
  await pause();

  /* re-enter fullscreen: switch videos keeps fullscreen stage; aspect ratios keep contain geometry */
  await wake(); await sleep(150);
  await clickSel('#vCtlFs');
  await waitFor(`document.fullscreenElement && document.fullscreenElement.id === 'viewer'`, 2500);
  await sleep(500);
  st = await snap();
  ok(st.fsEl === 'viewer' && st.vfsVideo === true, 'native fullscreen re-entered for switching tests', { fsEl: st.fsEl });
  const order = await J(`JSON.stringify((viewer.list||[]).map(function(x){return x.rel;}))`);
  ok(Array.isArray(order) && order.length >= 6, 'viewer list contains videos and the image', order);
  const wantOrder = ['browse/a-wide.mp4', 'browse/b-wide2.mp4', 'browse/c-square.mp4', 'browse/d-ultrawide.mp4', 'browse/e-portrait.mp4', 'browse/f-image.png'];
  const orderOk = wantOrder.every((rel, i) => order[i] === rel);
  ok(orderOk, 'fixture order is alphabetical as expected', order);
  const ratios = [
    { rel: 'browse/b-wide2.mp4', w: 640, h: 360, label: '16:9 second video' },
    { rel: 'browse/c-square.mp4', w: 480, h: 360, label: '4:3 video' },
    { rel: 'browse/d-ultrawide.mp4', w: 840, h: 360, label: '21:9 video' },
    { rel: 'browse/e-portrait.mp4', w: 360, h: 640, label: 'portrait video' },
  ];
  for (const r of ratios) {
    await EV(`step(1)`);
    const rdy = await waitFor(`!!(document.querySelector('#vStage video') && window.__playerCtl && window.__playerCtl._debug().ready && window.__playerCtl.isControlsVisible() && /${r.rel.split('/')[1].replace(/\./g, '\\.')}/.test((document.querySelector('#vStage video').currentSrc||'')))`, 12000);
    await sleep(350);
    st = await snap();
    const box = containInfo(r.w, r.h, st.iw, st.ih);
    const fills = near(box.w, st.iw, 2) || near(box.h, st.ih, 2);
    ok(rdy && st.fsEl === 'viewer' && st.vfsVideo === true && st.vchromeHidden === false, 'switch to ' + r.label + ': still fullscreen, stage kept, chrome shown', { src: (st.src || '').split('/').pop(), hidden: st.vchromeHidden });
    ok(rectEqViewport(st, st.videoRect, st.iw, st.ih) && st.vidCss.objectFit === 'contain' && st.vidCss.borderRadius === '0px' && st.vidCss.boxShadow === 'none', r.label + ': video element fills viewport with contain, no radius/shadow', { vp: [st.iw, st.ih], rect: st.videoRect, fit: st.vidCss.objectFit });
    ok(fills && box.w <= st.iw + 2 && box.h <= st.ih + 2 && near(box.w / box.h, r.w / r.h, 0.02), r.label + ': contain box keeps aspect, fills one axis, no crop/stretch', { box: { w: Math.round(box.w), h: Math.round(box.h) }, vp: [st.iw, st.ih], video: [st.vw, st.vh] });
    if (r.rel === 'browse/b-wide2.mp4') {
      ok(st.subBtnHidden === true, 'no-subtitle video hides the subtitle button', { hidden: st.subBtnHidden });
      ok(await play(), 'second video plays');
      await moveMouse(4, 4); await sleep(3450);
      st = await snap();
      ok(st.vchromeHidden === true && st.fsEl === 'viewer' && st.vfsVideo === true, 'switched video inherits fullscreen unified hide', { hidden: st.vchromeHidden });
    }
  }
  /* switch from portrait video to image while native fullscreen: the video-only fullscreen stage
     is left automatically, so the image is shown in the normal windowed lightbox composition. */
  await wake(); await sleep(150);
  await EV(`step(1)`);
  const imgReady = await waitFor(`!!document.querySelector('#vStage img')`, 8000);
  await waitFor(`!document.fullscreenElement`, 3000);
  await sleep(600);
  st = await snap();
  ok(imgReady && st.hasImg && st.fsEl === null && st.pseudo === false && st.vfsNative === false, 'switch to image while native fullscreen: fullscreen is left automatically', { img: st.hasImg, fsEl: st.fsEl, cls: st.viewerCls });
  ok(st.vfsVideo === false && st.vchromeHidden === false && st.top.inert === false && st.navP.inert === false && st.navN.inert === false, 'image after video fullscreen: no video stage or hidden chrome classes, top/nav not inert', { cls: st.viewerCls, topInert: st.top.inert });
  ok(st.top.op === '1' && st.top.vis === 'visible' && st.navP.vis === 'visible', 'image after video fullscreen: top bar and nav visible', { top: st.top.op, nav: st.navP.vis });
  ok(st.imgRect && st.imgRect.w <= st.iw && st.imgRect.h <= st.ih - 80 && st.imgRect.h > 100, 'image keeps windowed composition (not forced to 100% viewport height)', { img: st.imgRect, vp: [st.iw, st.ih] });
  ok(st.dbg.visible === false && st.root.inert === true, 'image: bottom video control bar is hidden and inert', { vis: st.dbg.visible, rootInert: st.root.inert });
  ok(st.cue === null || st.cues === 0, 'image has no video track cue state');
  await sleep(3450);
  st = await snap();
  ok(st.top.op === '1' && st.vchromeHidden === false && st.fsEl === null, 'image after video fullscreen: top bar stays normal beyond 3000ms', { top: st.top.op });

  /* error in fullscreen video keeps the whole chrome visible; close cleanup */
  await EV(`(function(){closeViewer(); return true;})()`); await sleep(500);
  await gotoBrowse();
  ok(await openVideo('browse/a-wide.mp4'), 'reopen video for error and cleanup test');
  await pause(); await wake(); await sleep(150);
  await clickSel('#vCtlFs');
  await waitFor(`document.fullscreenElement && document.fullscreenElement.id === 'viewer'`, 2500);
  await sleep(450);
  ok(await play(), 'error test: playing in fullscreen');
  await moveMouse(4, 4); await sleep(3450);
  st = await snap();
  ok(st.vchromeHidden === true, 'error test precondition: chrome hidden while playing', { hidden: st.vchromeHidden });
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('error')); return true;})()`);
  await sleep(450);
  st = await snap();
  ok(st.dbg && st.dbg.error === true, 'controller records error state', { error: st.dbg && st.dbg.error });
  ok(st.vchromeHidden === false && st.dbg.visible === true && st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && st.root.vis === 'visible' && st.navP.vis === 'visible' && !st.navP.inert, 'fullscreen video error keeps top bar, bottom bar and nav visible', { hidden: st.vchromeHidden, top: st.top.op, root: st.root.vis, nav: st.navP.vis });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'error state does not auto-hide after 3000ms', { hidden: st.vchromeHidden, error: st.dbg.error });
  /* close the viewer while fullscreen: all classes, inert and pointer hiding are cleaned */
  await EV(`(function(){closeViewer(); return true;})()`);
  await waitFor(`!document.fullscreenElement && !viewer.open`, 3000);
  await sleep(400);
  st = await snap();
  ok(st.fsEl === null && !/vfs-video|vchrome-hidden|vfs-pseudo/.test(st.viewerCls) && !st.top.inert && !st.navP.inert && !st.navN.inert && st.bodyCursor !== 'none', 'closing viewer from fullscreen clears stage/hidden classes, inert and cursor', { cls: st.viewerCls, bodyCursor: st.bodyCursor });

  /* ============================================================ B2. pseudo fullscreen mobile touch */
  console.log('--- B2. pseudo fullscreen (mobile touch 794x361) ---');
  await setUA(UA_ANDROID); await setViewport(794, 361, true, 2);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(1400);
  await EV(`(function(){try{localStorage.clear();}catch(_){} return true;})()`);
  await cmd('Page.reload');
  await sleep(3200);
  await gotoBrowse();
  ok(await openVideo('browse/a-wide.mp4'), 'mobile: open a-wide.mp4');
  ok(await waitSubs(), 'mobile: subtitle button visible');
  await pause(); await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=2; return true;})()`); await sleep(250);
  st = await snap();
  const mWindowRect = st.videoRect;
  ok(st.mode === 'custom' && !st.vfsVideo && st.videoRect.h < st.ih, 'mobile windowed: video not fullscreen-sized', { h: st.videoRect.h, ih: st.ih });
  /* force pseudo fullscreen by rejecting requestFullscreen */
  await EV(`(function(){var v=document.getElementById('viewer'); v.requestFullscreen=function(){return Promise.reject(new Error('denied'));}; return true;})()`);
  await EV(`document.getElementById('vCtlFs').click()`); await sleep(500);
  st = await snap();
  ok(st.pseudo === true && st.fsEl === null && st.vfsVideo === true && st.vchromeHidden === false, 'pseudo fullscreen active with vfs-pseudo + vfs-video', { cls: st.viewerCls });
  const pseudoVisibleRect = st.videoRect;
  ok(rectEqViewport(st, st.videoRect, st.iw, st.ih) && rectEqViewport(st, st.stageRect, st.iw, st.ih) && rectEqViewport(st, st.viewerRect, st.iw, st.ih), 'pseudo fullscreen: video/stage/viewer rects equal viewport', { vp: [st.iw, st.ih], video: st.videoRect });
  ok(st.vidCss.objectFit === 'contain' && st.vidCss.borderRadius === '0px' && st.vidCss.boxShadow === 'none' && st.viewerCss.bg === 'rgb(0, 0, 0)' && st.viewerCss.padT === '0px', 'pseudo fullscreen: same geometry as native (contain, no radius/shadow/padding)', { fit: st.vidCss.objectFit, r: st.vidCss.borderRadius, pad: st.viewerCss.padT });
  const mBox = containInfo(640, 360, st.iw, st.ih);
  ok(near(mBox.h, st.ih, 2) && mBox.w <= st.iw + 2 && near(mBox.w / mBox.h, 16 / 9, 0.02), 'pseudo 16:9 on 794x361: height fills, width letterboxes, aspect kept', { box: { w: Math.round(mBox.w), h: Math.round(mBox.h) }, vp: [st.iw, st.ih] });
  ok(st.top.op === '1' && st.root.vis === 'visible' && !st.navP.inert && st.top.vis === 'visible' && st.navP.vis === 'visible', 'pseudo paused: whole chrome visible', { top: st.top.op, root: st.root.vis });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'pseudo paused: chrome stays visible after 3000ms', { hidden: st.vchromeHidden });

  /* touch tap toggles whole layer while playing */
  ok(await play(), 'pseudo: video plays');
  const mid = { x: st.videoRect.l + st.videoRect.w / 2, y: st.videoRect.t + st.videoRect.h / 2 };
  await tapAt(mid.x, mid.y);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.top.op === '0' && st.root.vis === 'hidden' && st.navP.vis === 'hidden' && st.navP.inert === true, 'mobile tap while playing hides whole chrome (top bar, bottom bar, nav)', { hidden: st.vchromeHidden, top: st.top.op, root: st.root.vis });
  ok(JSON.stringify(st.videoRect) === JSON.stringify(pseudoVisibleRect), 'pseudo: video rect unchanged while chrome hidden', { a: pseudoVisibleRect, b: st.videoRect });
  await tapAt(mid.x, mid.y);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true && st.top.op === '1' && st.root.vis === 'visible' && st.navP.vis === 'visible' && !st.navP.inert, 'mobile tap again restores whole chrome', { hidden: st.vchromeHidden, top: st.top.op });
  await tapAt(mid.x, mid.y);
  st = await snap();
  ok(st.vchromeHidden === true, 'mobile tap a third time hides whole chrome again', { hidden: st.vchromeHidden });

  /* paused: tap does not hide; pause while hidden wakes whole chrome */
  await pause(); await sleep(300);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'pausing while hidden wakes the whole chrome', { hidden: st.vchromeHidden, paused: st.paused });
  await tapAt(mid.x, mid.y);
  st = await snap();
  ok(st.vchromeHidden === false && st.dbg.visible === true, 'paused: tap on video does not hide chrome', { hidden: st.vchromeHidden });
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === false, 'paused: chrome stays visible after 3000ms', { hidden: st.vchromeHidden });

  /* resume -> timer -> hidden; swipe seek HUD works while chrome hidden */
  ok(await play(), 'pseudo: resume playback');
  await sleep(3300);
  st = await snap();
  ok(st.vchromeHidden === true, 'pseudo: resumes then auto-hides after 3000ms', { hidden: st.vchromeHidden });
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=10; return true;})()`); await sleep(180);
  const tStart = (await snap()).t;
  let midHud = null;
  await touch('touchStart', [{ x: mid.x - 40, y: mid.y, id: 1 }]); await sleep(50);
  for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: mid.x - 40 + (st.videoRect.w / 4) * i / 5, y: mid.y, id: 1 }]); await sleep(30); }
  await sleep(250);
  midHud = await snap();
  await touch('touchEnd', []); await sleep(450);
  st = await snap();
  ok(midHud && midHud.vchromeHidden === true && midHud.dbg.visible === false && midHud.dbg.gesture === 'seeking', 'swipe seek while chrome hidden: chrome stays hidden during drag', midHud ? { hidden: midHud.vchromeHidden, gesture: midHud.dbg.gesture } : null);
  ok(midHud && midHud.hudHidden === false && /^\+\d+s$/.test(midHud.hudDelta || ''), 'swipe seek while chrome hidden: HUD feedback visible', midHud ? { hud: midHud.hudDelta, hidden: midHud.hudHidden } : null);
  ok(midHud && midHud.hudTime && /^0:\d\d \/ 2:00$/.test(midHud.hudTime), 'swipe seek HUD shows target and duration', midHud ? midHud.hudTime : null);
  ok(st.t >= tStart + 13.5 && st.t <= tStart + 17.5 && st.idx === 0, 'swipe right commits ~+15s without paging', { from: tStart, t: st.t, idx: st.idx });
  ok(st.vchromeHidden === true, 'after swipe commit chrome remains hidden (HUD only)', { hidden: st.vchromeHidden });
  await sleep(1000);

  /* buffering T4: visible stays until playing resumes then restarts timer */
  await tapAt(mid.x, mid.y); await sleep(250);
  st = await snap();
  ok(st.vchromeHidden === false, 'precondition: chrome visible before buffering test', { hidden: st.vchromeHidden });
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('waiting')); return true;})()`);
  await sleep(3400);
  st = await snap();
  ok(st.dbg.buffering === true && st.vchromeHidden === false && st.dbg.visible === true && st.root.vis === 'visible' && st.top.vis === 'visible', 'T4: buffering keeps visible chrome visible past 3000ms', { buffering: st.dbg.buffering, hidden: st.vchromeHidden });
  ok(st.buf.disp === 'none', 'T4: no extra spinner while chrome already visible', st.buf);
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('playing')); return true;})()`);
  await sleep(600);
  st = await snap();
  ok(st.dbg.buffering === false && st.vchromeHidden === false, 'T4: playing clears buffering and starts fresh timer', { buffering: st.dbg.buffering, hidden: st.vchromeHidden });
  await sleep(2900);
  st = await snap();
  ok(st.vchromeHidden === true, 'T4: visible chrome hides 3000ms after playback resumes', { hidden: st.vchromeHidden });

  /* buffering T4: already hidden only shows spinner, never wakes chrome */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('waiting')); return true;})()`);
  await sleep(500);
  st = await snap();
  ok(st.dbg.buffering === true && st.vchromeHidden === true && st.dbg.visible === false, 'T4: buffering while hidden does not wake chrome', { buffering: st.dbg.buffering, hidden: st.vchromeHidden });
  ok(/\bshow\b/.test(st.buf.cls || '') && st.buf.disp === 'block', 'T4: buffering while hidden shows spinner feedback only', st.buf);
  await sleep(3200);
  st = await snap();
  ok(st.vchromeHidden === true && st.dbg.visible === false && st.buf.disp === 'block', 'T4: hidden chrome stays hidden while buffering continues', { hidden: st.vchromeHidden, spin: st.buf.disp });
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.dispatchEvent(new Event('playing')); return true;})()`);
  await sleep(350);
  st = await snap();
  ok(st.dbg.buffering === false && st.buf.disp === 'none' && st.vchromeHidden === true, 'T4: playing resumes -> spinner gone, chrome still hidden', { spin: st.buf.disp, hidden: st.vchromeHidden });

  /* ended: whole chrome visible, stays, replay starts timer */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.muted=true; v.currentTime=Math.max(0, v.duration-0.15); var p=v.play(); if(p&&p.catch)p.catch(function(){}); return true;})()`);
  await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && v.ended;})()`, 8000);
  await sleep(350);
  st = await snap();
  ok(st.ended === true && st.vchromeHidden === false && st.dbg.visible === true && st.top.op === '1' && st.root.vis === 'visible' && st.navP.vis === 'visible', 'ended: whole chrome visible and replay state active', { ended: st.ended, hidden: st.vchromeHidden });
  await sleep(3400);
  st = await snap();
  ok(st.ended === true && st.vchromeHidden === false, 'ended: chrome stays visible after 3000ms', { ended: st.ended, hidden: st.vchromeHidden });
  const replayLabel = await EV(`document.getElementById('vCtlPlay').getAttribute('aria-label')`);
  ok(replayLabel === '重播', 'ended: replay button label', replayLabel);
  await EV(`document.getElementById('vCtlPlay').click()`);
  await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused && !v.ended;})()`, 5000);
  await sleep(3400);
  st = await snap();
  ok(st.ended === false && st.vchromeHidden === true, 'replay: playing again then whole chrome hides after 3000ms', { ended: st.ended, hidden: st.vchromeHidden });

  /* subtitle menu in pseudo fullscreen: holds, switches track, cue lift/baseline */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=2; return true;})()`); await sleep(250);
  await tapAt(mid.x, mid.y); await sleep(250);
  st = await snap();
  ok(st.vchromeHidden === false, 'precondition: chrome visible for subtitle menu', { hidden: st.vchromeHidden });
  await EV(`document.getElementById('vSub').click()`); await sleep(450);
  st = await snap();
  ok(st.subOpen === true && st.dbg.menuOpen === true && st.vchromeHidden === false, 'pseudo fullscreen: subtitle menu opens and holds', { subOpen: st.subOpen, menu: st.dbg.menuOpen });
  await sleep(3400);
  st = await snap();
  ok(st.subOpen === true && st.vchromeHidden === false && st.top.op === '1', 'pseudo fullscreen: open menu holds whole chrome past 3000ms', { hidden: st.vchromeHidden });
  await EV(`(function(){var b=document.querySelector('[data-extsub="a-wide.zh-1.srt"]'); if(b) b.click(); return !!b;})()`);
  const attachedM = await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length === 1)`, 8000);
  await sleep(350);
  st = await snap();
  ok(attachedM && st.subOpen === false && st.cues === 1, 'pseudo: external subtitle attaches from fullscreen menu', { cues: st.cues });
  ok(st.vchromeHidden === false && st.cue && st.cue.snap === true && st.cue.line === 'auto' && st.sub && st.sub.shown === true && st.sub.rect && st.sub.text.length > 0, 'pseudo: bar visible -> custom overlay shown, native cue untouched', { cue: st.cue, sub: st.sub });
  const pseudoRect0 = st.sub ? st.sub.rect : null;
  await sleep(3400);
  st = await snap();
  ok(st.vchromeHidden === true && st.cue && st.cue.line === 'auto' && st.sub && st.sub.shown === true && st.sub.rect && pseudoRect0 && Math.abs(st.sub.rect.t - pseudoRect0.t) < 0.01 && Math.abs(st.sub.rect.b - pseudoRect0.b) < 0.01 && Math.abs(st.sub.rect.l - pseudoRect0.l) < 0.01, 'pseudo: chrome hidden -> custom overlay rectangle unchanged (no jump)', { hidden: st.vchromeHidden, cue: st.cue, before: pseudoRect0, after: st.sub && st.sub.rect });
  await tapAt(mid.x, mid.y); await sleep(350);
  st = await snap();
  ok(st.vchromeHidden === false && st.cue && st.cue.line === 'auto' && st.sub && st.sub.rect && pseudoRect0 && Math.abs(st.sub.rect.t - pseudoRect0.t) < 0.01 && Math.abs(st.sub.rect.b - pseudoRect0.b) < 0.01, 'pseudo: tap wake -> custom overlay rectangle unchanged', { hidden: st.vchromeHidden, cue: st.cue, after: st.sub && st.sub.rect });

  /* external panel hold in pseudo fullscreen */
  await EV(`(function(){showOpenLink('browse/a-wide.mp4', true); return true;})()`); await sleep(350);
  await sleep(3400);
  st = await snap();
  ok(st.vLinkHidden === false && st.vchromeHidden === false && st.dbg.menuOpen === true, 'pseudo: external player panel holds whole chrome past 3000ms', { hidden: st.vchromeHidden, menu: st.dbg.menuOpen });
  await EV(`(function(){hideOpenLink(); return true;})()`); await sleep(250);
  await tapAt(mid.x, mid.y); await sleep(150);
  /* after panel closed the chrome may be shown or hidden depending on timer; force known hidden via direct toggle if needed */
  st = await snap();
  if (st.vchromeHidden === false) { await EV(`window.__playerCtl.wake()`); await sleep(100); }
  /* ensure playing and hidden: move to a known state through tap toggle while playing */
  await EV(`(function(){var v=document.querySelector('#vStage video'); if(v.paused){v.muted=true; var p=v.play(); if(p&&p.catch)p.catch(function(){});} return true;})()`);
  await waitFor(`(function(){var v=document.querySelector('#vStage video'); return !!v && !v.paused;})()`, 4000);
  await sleep(3300);
  st = await snap();
  if (st.vchromeHidden === false) { await tapAt(mid.x, mid.y); await sleep(250); st = await snap(); }
  ok(st.vchromeHidden === true, 'pseudo: precondition hidden before nav settings overlay', { hidden: st.vchromeHidden });

  /* nav settings x unified hide: hidden, off, big, reversed */
  const hitAt = async (sel) => J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(); var h=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return JSON.stringify({hit:h?(h.id||h.tagName):null, cls:h?String(h.className||''):''});})()`);
  /* default hidden chrome: nav cannot intercept clicks */
  let hit = await hitAt('#vNext');
  ok(hit.hit !== 'vNext', 'default hidden chrome: elementFromPoint at nav center is not the nav button', hit);
  /* lbnv-hidden: visible chrome keeps clickable invisible nav; hidden chrome blocks it */
  await EV(`(function(){state.lbNavMode='hidden'; applyLbSettings(); return true;})()`);
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  hit = await hitAt('#vNext');
  ok(st.vchromeHidden === false && st.navN.op === '0' && st.navN.vis === 'visible' && st.navN.pe !== 'none' && st.navN.inert === false && hit.hit === 'vNext', 'lbnv-hidden + chrome shown: nav invisible but still clickable (setting semantics kept)', { op: st.navN.op, vis: st.navN.vis, pe: st.navN.pe, hit: hit.hit });
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  hit = await hitAt('#vNext');
  ok(st.vchromeHidden === true && st.navN.op === '0' && st.navN.vis === 'hidden' && st.navN.pe === 'none' && st.navN.inert === true && hit.hit !== 'vNext', 'lbnv-hidden + chrome hidden: overall hide overrides clickable invisible nav', { vis: st.navN.vis, pe: st.navN.pe, inert: st.navN.inert, hit: hit.hit });
  /* lbnv-off: disabled and not clickable in both states */
  await EV(`(function(){state.lbNavMode='off'; applyLbSettings(); return true;})()`);
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  ok(st.vchromeHidden === false && st.navN.disabled === true && st.navN.op === '0' && st.navN.pe === 'none' && st.navP.disabled === true, 'lbnv-off + chrome shown: nav disabled, hidden, no pointer events', { disabled: st.navN.disabled, pe: st.navN.pe });
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  hit = await hitAt('#vNext');
  ok(st.vchromeHidden === true && st.navN.disabled === true && st.navN.vis === 'hidden' && st.navN.pe === 'none' && st.navN.inert === true && hit.hit !== 'vNext', 'lbnv-off + chrome hidden: disabled and non-intercepting', { disabled: st.navN.disabled, inert: st.navN.inert, hit: hit.hit });
  /* lbnb big: nav height fills viewer when shown; hidden still non-intercepting */
  await EV(`(function(){state.lbNavMode='show'; state.lbNavSize='l'; applyLbSettings(); return true;})()`);
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  ok(st.vchromeHidden === false && near(st.navP.rect.h, st.viewerRect.h, 2) && near(st.navP.rect.t, st.viewerRect.t, 2), 'lbnb + chrome shown: big nav fills viewer height', { nav: st.navP.rect, viewer: st.viewerRect });
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  hit = await hitAt('#vNext');
  ok(st.vchromeHidden === true && st.navN.pe === 'none' && st.navN.vis === 'hidden' && st.navN.inert === true && hit.hit !== 'vNext', 'lbnb + chrome hidden: big nav does not intercept clicks', { pe: st.navN.pe, hit: hit.hit });
  /* lbrv reversed: prev on right, next on left when shown; hidden keeps inert/pointer-events none */
  await EV(`(function(){state.lbNavSize='s'; state.lbNavRev='on'; applyLbSettings(); return true;})()`);
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  ok(st.vchromeHidden === false && st.navP.rect.l > st.navN.rect.l && st.navP.rect.r > st.navN.rect.r, 'lbrv + chrome shown: prev on right, next on left', { prev: st.navP.rect, next: st.navN.rect });
  await tapAt(mid.x, mid.y); await sleep(300);
  st = await snap();
  hit = await hitAt('#vPrev');
  ok(st.vchromeHidden === true && st.navP.pe === 'none' && st.navP.vis === 'hidden' && st.navP.inert === true && hit.hit !== 'vPrev', 'lbrv + chrome hidden: reversed nav does not intercept clicks', { pe: st.navP.pe, hit: hit.hit });
  await EV(`(function(){state.lbNavRev='off'; state.lbNavMode='show'; state.lbNavSize='s'; applyLbSettings(); return true;})()`);

  /* exit pseudo fullscreen by Escape: windowed mobile composition and normal top bar return */
  await key('Escape'); await sleep(500);
  st = await snap();
  ok(st.pseudo === false && st.vfsVideo === false && st.vchromeHidden === false && st.fsEl === null, 'Escape exits pseudo fullscreen and clears stage/hidden classes', { cls: st.viewerCls, open: st.open });
  ok(st.open === true && st.top.op === '1' && st.top.vis === 'visible' && !st.top.inert && !st.navP.inert && !st.root.inert, 'pseudo exit: viewer stays open, top bar/nav normal and not inert', { open: st.open, top: st.top.op });
  ok(JSON.stringify(st.videoRect) === JSON.stringify(mWindowRect), 'pseudo exit restores windowed mobile video rect', { now: st.videoRect, was: mWindowRect });
  ok(st.vidCss.borderRadius === '6px' || st.vidCss.borderRadius === '8px', 'pseudo exit restores windowed radius', st.vidCss.borderRadius);
  ok(await play(), 'pseudo exit: windowed playback resumes');
  await sleep(3450);
  st = await snap();
  ok(st.dbg.visible === false && st.root.vis === 'hidden' && st.top.op === '1' && st.top.vis === 'visible' && !st.vchromeHidden && !st.top.inert, 'pseudo exit windowed: only bottom bar hides, top bar stays normal', { root: st.root.vis, top: st.top.op, hidden: st.vchromeHidden });
  /* T-20261228-02: narrow breakpoint scrim sizes and mobile progress contrast */
  await setViewport(390, 844, true, 2); await sleep(350);
  sp = await scrimProbe();
  ok(sp && near(sp.topH, 49, 0.6) && near(sp.barH, 112, 0.6), 'T-20261228-02 mobile: narrow bar heights stay 49px top / 112px bottom', sp && { topH: sp.topH, barH: sp.barH, w: sp.viewerW });
  ok(sp && sp.before.h === '92px' && /linear-gradient/.test(sp.before.bg) && hasStop(sp.before.bg, 0.8) && hasStop(sp.before.bg, 0.18) && sp.before.z === '1',
    'T-20261228-02 mobile: top scrim height 92px with the same softer curve on #viewer::before', sp && sp.before);
  ok(sp && sp.after.h === '140px' && /linear-gradient/.test(sp.after.bg) && hasStop(sp.after.bg, 0.84) && hasStop(sp.after.bg, 0.72) && hasStop(sp.after.bg, 0.56) && hasStop(sp.after.bg, 0.24) && sp.after.z === '1',
    'T-20261228-02 mobile: bottom scrim is 140px with the mobile 5-stop curve on #viewer::after', sp && sp.after);
  ok(sp && /rgba\(255,\s*255,\s*255,\s*0\.32\)/.test(sp.trackBg) && /1px/.test(sp.trackShadow),
    'T-20261228-02 mobile: progress track keeps the raised contrast and outline', sp && { trackBg: sp.trackBg, shadow: sp.trackShadow });
  await EV(`(function(){closeViewer(); return true;})()`); await sleep(500);
  st = await snap();
  ok(!st.open && !/vfs-video|vchrome-hidden|vfs-pseudo/.test(st.viewerCls) && !st.top.inert && !st.navP.inert && st.bodyCursor !== 'none', 'mobile close cleanup: no stage/hidden classes, inert or hidden pointer left', { cls: st.viewerCls });

  /* ============================================================ B3. T-20261228-02 D1 regression */
  console.log('--- B3. scrim vs subtitle layering: white full-bleed fullscreen (1920x1080) ---');
  await setUA(UA_CHROME); await setViewport(1920, 1080, false, 1);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(3200);
  await gotoBrowse();
  ok(await openVideo('browse/w-white.mp4'), 'B3: open white w-white.mp4 at 1920x1080');
  ok(await waitSubs(), 'B3: white video exposes external subtitle button');
  await pause(); await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=2; return true;})()`); await sleep(250);
  await EV(`document.getElementById('vSub').click()`); await sleep(450);
  const whiteRow = await EV(`(function(){var b=document.querySelector('[data-extsub="w-white.zh-1.srt"]'); if(b){b.click(); return true;} return false;})()`);
  ok(whiteRow, 'B3: external subtitle row w-white.zh-1.srt clicked');
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length===1)`, 8000);
  await sleep(450);
  await EV(`(function(){resetSubLine(); var v=document.getElementById('viewer'); v.requestFullscreen=function(){return Promise.reject(new Error('denied'));}; return true;})()`);
  await EV(`document.getElementById('vCtlFs').click()`); await sleep(600);
  await EV(`window.__playerCtl.wake()`); await sleep(400);
  st = await snap();
  ok(st.pseudo === true && st.vfsVideo === true && st.vchromeHidden === false && st.mode === 'custom', 'B3: full-bleed pseudo fullscreen 1920x1080 at p=0 with chrome visible', { pseudo: st.pseudo, hidden: st.vchromeHidden, vp: [st.iw, st.ih] });
  const b3geo = async () => J(`(function(){
    var vel=document.getElementById('viewer');
    var b=document.querySelector('#vSubLayer .vsub-block');
    var bar=document.getElementById('vCtlBar'), top=document.querySelector('#viewer .ov-top'), v=document.querySelector('#vStage video');
    if(!b||!bar||!top||!v) return 'null';
    var rb=b.getBoundingClientRect(), rbar=bar.getBoundingClientRect(), rt=top.getBoundingClientRect();
    var vb=getComputedStyle(vel,'::before'), va=getComputedStyle(vel,'::after'), sl=document.getElementById('vSubLayer');
    return JSON.stringify({
      block:{l:rb.left,t:rb.top,r:rb.right,b:rb.bottom,w:rb.width,h:rb.height},
      bar:{t:rbar.top,b:rbar.bottom}, top:{t:rt.top,b:rt.bottom},
      pos:subPos, text:b.textContent, layerZ:sl?getComputedStyle(sl).zIndex:null,
      before:{h:vb.height,z:vb.zIndex,op:vb.opacity,vis:vb.visibility,bg:vb.backgroundImage},
      after:{h:va.height,z:va.zIndex,op:va.opacity,vis:va.visibility,bg:va.backgroundImage},
      vw:innerWidth, vh:innerHeight, video:{w:v.videoWidth,h:v.videoHeight,fit:getComputedStyle(v).objectFit}
    });
  })()`);
  let g = await b3geo();
  ok(g && g.pos === 0 && near(g.block.b, 1080 - 6, 1.5) && near(g.block.t, 1080 - 6 - g.block.h, 1.5), 'B3: p=0 block bottom = 1080-6 on full-bleed content; top line enters the bottom scrim band', g && { pos: g.pos, block: g.block });
  ok(g && g.layerZ === '2' && g.before.z === '1' && g.after.z === '1', 'B3: subtitle layer z-index 2 paints above both z-index 1 scrims', g && { sub: g.layerZ, before: g.before, after: g.after });
  ok(g && g.before.op === '1' && g.before.vis === 'visible' && g.after.op === '1' && g.after.vis === 'visible' && g.before.h === '104px' && g.after.h === '132px', 'B3: both scrims visible at full-bleed p=0', g && { before: g.before, after: g.after });
  await sleep(250);
  const vis0 = await shot();
  const reg0 = { x0: g.block.l, x1: g.block.r, y0: g.block.b - 46, y1: g.block.b - 14 };
  const stV0 = lumaStats(vis0, reg0.x0, reg0.y0, reg0.x1, reg0.y1);
  const bgV0 = pxAt(vis0, 400, Math.round(g.block.b - 30));
  ok(await play(), 'B3: white video plays for p=0 hidden-chrome baseline');
  await waitFor(`document.getElementById('viewer').classList.contains('vchrome-hidden')`, 6000);
  await sleep(300);
  sp = await scrimProbe();
  ok(sp && sp.before.op === '0' && sp.before.vis === 'hidden' && sp.after.op === '0' && sp.after.vis === 'hidden', 'B3: hidden chrome hides both scrims on the white full-bleed stage', sp && { before: sp.before, after: sp.after });
  const hid0 = await shot();
  const stH0 = lumaStats(hid0, reg0.x0, reg0.y0, reg0.x1, reg0.y1);
  const bgH0 = pxAt(hid0, 400, Math.round(g.block.b - 30));
  ok(stV0.max >= 250 && stV0.bright >= 120, 'B3 p=0: white subtitle glyphs stay at full brightness while chrome and bottom scrim are visible (D1 regression)', { visible: stV0, hidden: stH0, region: reg0 });
  ok(bgV0[0] <= 150 && bgH0[0] >= 250, 'B3 p=0: bottom scrim still dims white video background behind subtitles only while chrome is visible', { visibleBg: bgV0, hiddenBg: bgH0 });
  await pause(); await sleep(300);
  await EV(`(function(){for(var i=0;i<20;i++) nudgeSubLine(1); return subPos;})()`); await sleep(450);
  await EV(`window.__playerCtl.wake()`); await sleep(300);
  g = await b3geo();
  ok(g && g.pos === 100 && near(g.block.t, g.top.b + 6, 1.5), 'B3: p=100 block top = top bar bottom + 6; upper line enters the top scrim band', g && { pos: g.pos, block: g.block, top: g.top });
  ok(g && g.before.op === '1' && g.before.vis === 'visible' && g.after.op === '1' && g.after.vis === 'visible', 'B3: chrome visible at p=100 -> both scrims visible', g && { before: g.before, after: g.after });
  const visT = await shot();
  const regT = { x0: g.block.l, x1: g.block.r, y0: g.top.b + 12, y1: Math.min(92, g.top.b + 38) };
  const stVT = lumaStats(visT, regT.x0, regT.y0, regT.x1, regT.y1);
  const bgVT = pxAt(visT, 400, Math.round((regT.y0 + regT.y1) / 2));
  ok(await play(), 'B3: white video plays for p=100 hidden-chrome baseline');
  await waitFor(`document.getElementById('viewer').classList.contains('vchrome-hidden')`, 6000);
  await sleep(300);
  const hidT = await shot();
  const stHT = lumaStats(hidT, regT.x0, regT.y0, regT.x1, regT.y1);
  const bgHT = pxAt(hidT, 400, Math.round((regT.y0 + regT.y1) / 2));
  ok(stVT.max >= 250 && stVT.bright >= 80, 'B3 p=100: white subtitle glyphs stay at full brightness inside the top scrim band while chrome is visible (D1 regression)', { visible: stVT, hidden: stHT, region: regT });
  ok(bgVT[0] <= 235 && bgHT[0] >= 250, 'B3 p=100: top scrim still dims white video background behind the subtitle line only while chrome is visible', { visibleBg: bgVT, hiddenBg: bgHT });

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
console.log(`\nRESULT playerstage: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
