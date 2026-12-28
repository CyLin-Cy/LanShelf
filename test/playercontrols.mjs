/* T-20261226-01: custom player controls + mobile swipe seek.
   Part A: pure helper unit tests (module extracted from public/index.html).
   Part B: real isolated server + headless Chrome CDP:
     - desktop custom mode: controls=false, bar visibility/auto-hide, play/pause click, mute,
       progress click/drag, keyboard slider keys, focus trap, subtitle menu keeps bar;
     - mobile emulation: touch tap toggles bar, swipe right/left seek with HUD, clamp near end,
       vertical drag ignored, edge guard, two-finger cancel, non-video area still pages;
     - subtitle lift via negative snapToLines when the bar overlaps the video bottom;
     - fullscreen container entry/exit and pseudo-fullscreen fallback on rejection;
     - platform gate: ?player=native, iPhone UA, Firefox UA stay native; ?player=custom forces.
   Usage: node test/playercontrols.mjs
   Env: PLAYERCONTROLS_PORT (8971), PLAYERCONTROLS_CDP_PORT (9391), CHROME_PATH. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PLAYERCONTROLS_PORT || 8971);
const CDP_PORT = Number(process.env.PLAYERCONTROLS_CDP_PORT || 9391);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra !== undefined ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

/* ------------------------------------------------------------ Part A: pure helpers */
console.log('=== A. pure helpers ===');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const mStart = html.indexOf('/* T-20261226-01: self-built player control layer');
const mEnd = html.indexOf('</script>', mStart);
if (mStart < 0 || mEnd < 0) { console.log('  XX  module block not found in public/index.html'); process.exit(1); }
const sandbox = { window: {} };
vm.runInNewContext(html.slice(mStart, mEnd), sandbox, { filename: 'player-module.js' });
const PC = sandbox.window.PlayerControls;
ok(!!PC && typeof PC.createController === 'function', 'module block exposes window.PlayerControls');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(PC.formatTime(0) === '0:00' && PC.formatTime(59.9) === '0:59' && PC.formatTime(60) === '1:00'
  && PC.formatTime(3599) === '59:59' && PC.formatTime(3600) === '1:00:00' && PC.formatTime(3723) === '1:02:03'
  && PC.formatTime(NaN) === '0:00' && PC.formatTime(-5) === '0:00',
  'formatTime: m:ss / h:mm:ss / invalid -> 0:00', [PC.formatTime(0), PC.formatTime(60), PC.formatTime(3723)]);
ok(PC.formatAriaTime(83) === '1 分 23 秒' && PC.formatAriaTime(3) === '3 秒' && PC.formatAriaTime(3723) === '1 小时 2 分 3 秒',
  'formatAriaTime: spoken Chinese duration', PC.formatAriaTime(83));

ok(PC.mapDragToDelta(0, 640) === 0 && PC.mapDragToDelta(320, 640) === 30 && PC.mapDragToDelta(-320, 640) === -30
  && PC.mapDragToDelta(640, 640) === 60 && PC.mapDragToDelta(-640, 640) === -60,
  'mapDragToDelta: linear, right positive, full width = 60s', [PC.mapDragToDelta(320, 640), PC.mapDragToDelta(-640, 640)]);
ok(PC.mapDragToDelta(5, 640) === 1 && PC.mapDragToDelta(-5, 640) === -1 && PC.mapDragToDelta(10, 640, 90) === 1
  && PC.mapDragToDelta(100, 0) === 0,
  'mapDragToDelta: sub-second drag keeps 1s minimum, zero width -> 0', [PC.mapDragToDelta(5, 640), PC.mapDragToDelta(10, 640, 90)]);

const TR = (arr) => ({ length: arr.length, start: (i) => arr[i][0], end: (i) => arr[i][1] });
const full = TR([[0, 120]]);
let r = PC.clampSeekTarget(5, 15, 120, full);
ok(r && r.target === 20 && r.delta === 15 && r.moved === true && r.clamped === false, 'clampSeekTarget: +15 inside range', JSON.stringify(r));
r = PC.clampSeekTarget(117, 60, 120, full);
ok(r && r.target === 120 && r.delta === 3 && r.moved === true && r.clamped === true, 'clampSeekTarget: near end reports actual +3s', JSON.stringify(r));
r = PC.clampSeekTarget(2, -15, 120, full);
ok(r && r.target === 0 && r.delta === -2 && r.moved === true, 'clampSeekTarget: near start clamps to 0', JSON.stringify(r));
ok(PC.clampSeekTarget(5, 10, NaN, full) === null && PC.clampSeekTarget(5, 10, Infinity, full) === null
  && PC.clampSeekTarget(5, 10, 120, []) === null,
  'clampSeekTarget: non-finite duration or empty seekable -> null');
r = PC.clampSeekTarget(15, 10, 120, TR([[10, 20], [30, 40]]));
ok(r && r.target === 20 && r.clamped === true, 'clampSeekTarget: gap snaps to nearest seekable edge', JSON.stringify(r));
r = PC.clampSeekTarget(5, 2, 120, TR([[10, 40]]));
ok(r && r.target === 10, 'clampSeekTarget: before first range snaps to range start', JSON.stringify(r));

const g0 = { phase: 'idle' };
let gs = PC.gestureStep(g0, { type: 'down', id: 1, x: 200, y: 300, t: 1, relX: 200, width: 400, edge: 20, startTime: 10 });
ok(gs.action === 'pressed' && gs.state.phase === 'pressing', 'gesture: down -> pressing');
gs = PC.gestureStep(gs.state, { type: 'move', id: 1, x: 204, y: 301, width: 400, startPx: 10, slope: 1.2 });
ok(gs.action === 'ignored' && gs.state.phase === 'pressing', 'gesture: tiny move below threshold stays pressing');
gs = PC.gestureStep(gs.state, { type: 'move', id: 1, x: 300, y: 301, width: 400, startPx: 10, slope: 1.2, duration: 120, seekable: full, maxSec: 60 });
ok(gs.action === 'preview' && gs.state.phase === 'seeking' && gs.preview.actualDelta === 15 && gs.preview.target === 25,
  'gesture: horizontal move locks seeking, right 100px of 400 = +15s', JSON.stringify(gs.preview));
gs = PC.gestureStep(gs.state, { type: 'up', id: 1, x: 300, y: 301, width: 400, startPx: 10, slope: 1.2, duration: 120, seekable: full, maxSec: 60 });
ok(gs.action === 'seek' && gs.state.phase === 'idle' && gs.commit.target === 25, 'gesture: up commits once', JSON.stringify(gs.commit));
gs = PC.gestureStep(g0, { type: 'down', id: 2, x: 200, y: 300, t: 1, relX: 200, width: 400, edge: 20, startTime: 10 });
gs = PC.gestureStep(gs.state, { type: 'move', id: 2, x: 202, y: 340, width: 400, startPx: 10, slope: 1.2, duration: 120, seekable: full });
ok(gs.action === 'cancel' && gs.state.phase === 'cancelled', 'gesture: vertical drag cancels (no seek, no paging)');
gs = PC.gestureStep(gs.state, { type: 'up', id: 2, x: 202, y: 340, width: 400, duration: 120, seekable: full });
ok(gs.action === 'suppress' && gs.state.phase === 'idle', 'gesture: up after cancel suppresses click');
gs = PC.gestureStep(g0, { type: 'down', id: 3, x: 100, y: 100, relX: 100, width: 400, edge: 20, startTime: 0 });
gs = PC.gestureStep(gs.state, { type: 'down', id: 4, x: 150, y: 100, relX: 150, width: 400, edge: 20, startTime: 0 });
ok(gs.action === 'cancel' && gs.state.phase === 'cancelled', 'gesture: second finger cancels');
gs = PC.gestureStep({ phase: 'seeking', id: 5, x0: 100, y0: 100, startTime: 10 }, { type: 'cancel', id: 5 });
ok(gs.action === 'cancel-seek' && gs.state.phase === 'idle', 'gesture: pointercancel while seeking -> cancel-seek');
gs = PC.gestureStep(g0, { type: 'down', id: 6, x: 50, y: 100, t: 1, relX: 50, width: 400, edge: 20, startTime: 10 });
gs = PC.gestureStep(gs.state, { type: 'up', id: 6, x: 52, y: 101, width: 400, duration: 120, seekable: full });
ok(gs.action === 'tap', 'gesture: down+up without move -> tap');
gs = PC.gestureStep(g0, { type: 'down', id: 7, x: 5, y: 100, t: 1, relX: 5, width: 400, edge: 20, startTime: 10 });
ok(gs.action === 'ignored' && gs.state.phase === 'idle', 'gesture: left edge dead zone ignored');
gs = PC.gestureStep(g0, { type: 'down', id: 8, x: 398, y: 100, t: 1, relX: 398, width: 400, edge: 20, startTime: 10 });
ok(gs.action === 'ignored', 'gesture: right edge dead zone ignored');

const UA_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 15; sdk_gphone64_x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.219 Mobile Safari/537.36';
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const UA_CRIOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1';
const UA_IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const UA_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const UA_FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const caps = { hasPointerEvent: true, hasFullscreenApi: true, hasWebkitFullscreen: false, hasPseudoFullscreen: true };
ok(PC.detectPlayerMode({ userAgent: UA_CHROME, platform: 'Win32', search: '', ...caps }) === 'custom', 'gate: desktop Chrome -> custom');
ok(PC.detectPlayerMode({ userAgent: UA_ANDROID, platform: 'Linux armv8l', search: '', ...caps }) === 'custom', 'gate: Android Chrome/Via -> custom');
ok(PC.detectPlayerMode({ userAgent: UA_IPHONE, platform: 'iPhone', search: '', ...caps }) === 'native', 'gate: iPhone Safari -> native');
ok(PC.detectPlayerMode({ userAgent: UA_CRIOS, platform: 'iPhone', search: '', ...caps }) === 'native', 'gate: iOS Chrome (CriOS) -> native');
ok(PC.detectPlayerMode({ userAgent: UA_IPAD, platform: 'MacIntel', maxTouchPoints: 5, search: '', ...caps }) === 'native', 'gate: iPadOS desktop UA + touch -> native');
ok(PC.detectPlayerMode({ userAgent: UA_SAFARI, platform: 'MacIntel', search: '', ...caps }) === 'native', 'gate: desktop Safari -> native');
ok(PC.detectPlayerMode({ userAgent: UA_FIREFOX, platform: 'Win32', search: '', ...caps }) === 'native', 'gate: desktop Firefox -> native');
ok(PC.detectPlayerMode({ userAgent: UA_CHROME, platform: 'Win32', search: '?player=native', ...caps }) === 'native', 'gate: ?player=native forces native');
ok(PC.detectPlayerMode({ userAgent: UA_IPHONE, platform: 'iPhone', search: '?player=custom', ...caps }) === 'custom', 'gate: ?player=custom forces custom (debug)');
ok(PC.detectPlayerMode({ userAgent: UA_ANDROID, platform: 'Linux', search: '?player=native', ...caps }) === 'native', 'gate: Android ?player=native forces native');
ok(PC.detectPlayerMode({ userAgent: UA_CHROME, platform: 'Win32', search: '', ...caps, hasPointerEvent: false }) === 'native', 'gate: no PointerEvent -> native');

ok(PC.cueLiftLine === undefined, 'cueLiftLine removed: no native cue lift model');
ok(typeof PC.videoContentRect === 'function' && typeof PC.subtitleGeometry === 'function'
  && typeof PC.normalizeSubPos === 'function' && typeof PC.stepSubPos === 'function'
  && typeof PC.normalizeSubFont === 'function' && typeof PC.stepSubFont === 'function'
  && typeof PC.subtitleFontPx === 'function',
  'T-20261227-01 subtitle pure helpers exported');
{
  const r1 = PC.videoContentRect({ left: 0, top: 0, width: 1280, height: 720 }, 1280, 720);
  ok(r1.left === 0 && r1.top === 0 && r1.width === 1280 && r1.height === 720, 'videoContentRect: 16:9 in 16:9 stage -> identical', JSON.stringify(r1));
  const r2 = PC.videoContentRect({ left: 0, top: 0, width: 1280, height: 720 }, 640, 480);
  ok(Math.abs(r2.width - 960) < 0.01 && Math.abs(r2.height - 720) < 0.01 && Math.abs(r2.left - 160) < 0.01 && r2.top === 0, 'videoContentRect: 4:3 in 16:9 stage -> centered pillarbox removed', JSON.stringify(r2));
  const r3 = PC.videoContentRect({ left: 10, top: 20, width: 1000, height: 1000 }, 360, 640);
  ok(Math.abs(r3.width - 562.5) < 0.01 && Math.abs(r3.height - 1000) < 0.01 && Math.abs(r3.left - (10 + (1000 - 562.5) / 2)) < 0.01 && r3.top === 20, 'videoContentRect: portrait in square stage -> centered content rect', JSON.stringify(r3));
  const r4 = PC.videoContentRect({ left: 5, top: 6, width: 300, height: 200 }, 0, 0);
  ok(r4.left === 5 && r4.top === 6 && r4.width === 300 && r4.height === 200, 'videoContentRect: unknown natural size falls back to stage', JSON.stringify(r4));
  const r5 = PC.videoContentRect({ left: 0, top: 0, width: 1200, height: 500 }, 2100, 900);
  ok(Math.abs(r5.width - 1166.6667) < 0.01 && Math.abs(r5.height - 500) < 0.01 && r5.top === 0 && r5.left > 16, 'videoContentRect: 21:9 in wide-short stage keeps full height', JSON.stringify(r5));
}
{
  const g0 = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 1280, height: 720 }, barRect: { top: 630, height: 90 }, topBarRect: { top: 0, bottom: 60, height: 60 }, blockH: 36, p: 0 });
  ok(g0.B === 6 && g0.T === 66 && g0.N === 648 && g0.travel === 612 && g0.bottomPx === 6, 'subtitleGeometry: T-20261228-01 p=0 bottom = GAP only (bottom bar overlap ignored)', JSON.stringify(g0));
  const gNoBottomBar = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 1280, height: 720 }, topBarRect: { top: 0, bottom: 60, height: 60 }, blockH: 36, p: 0 });
  ok(gNoBottomBar.B === g0.B && gNoBottomBar.bottomPx === g0.bottomPx && gNoBottomBar.travel === g0.travel, 'subtitleGeometry: bottom bar rect has no effect on B or bottomPx', JSON.stringify({ withBar: g0, withoutBar: gNoBottomBar }));
  const g100 = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 1280, height: 720 }, barRect: { top: 630, height: 90 }, topBarRect: { top: 0, bottom: 60, height: 60 }, blockH: 36, p: 100 });
  ok(Math.abs(g100.bottomPx - (720 - 66 - 36)) < 0.01, 'subtitleGeometry: p=100 top = T below content top', JSON.stringify(g100));
  const g50 = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 1280, height: 720 }, barRect: { top: 700, height: 90 }, topBarRect: { top: 0, bottom: 20, height: 20 }, blockH: 60, p: 50 });
  ok(Math.abs(g50.bottomPx - (g50.B + g50.travel * 0.5)) < 0.01 && g50.maxWidth === 1280 * 0.9, 'subtitleGeometry: p=50 halfway of travel; maxWidth 90% of content', JSON.stringify(g50));
  const gTiny = PC.subtitleGeometry({ contentRect: { left: 0, top: 0, width: 400, height: 120 }, barRect: { top: 60, height: 60 }, topBarRect: null, blockH: 200, p: 80 });
  ok(gTiny.travel === 0 && gTiny.bottomPx === gTiny.B, 'subtitleGeometry: block taller than safe area -> travel 0, bottom = B', JSON.stringify(gTiny));
  ok(PC.normalizeSubPos(null) === 0 && PC.normalizeSubPos(undefined) === 0 && PC.normalizeSubPos('abc') === 0 && PC.normalizeSubPos(-5) === 0 && PC.normalizeSubPos(999) === 100 && PC.normalizeSubPos(47) === 45 && PC.normalizeSubPos(48) === 50 && PC.normalizeSubPos('25') === 25, 'normalizeSubPos: invalid/clamp/round to multiple of 5');
  ok(PC.stepSubPos(0, 1) === 5 && PC.stepSubPos(100, 1) === 100 && PC.stepSubPos(0, -1) === 0 && PC.stepSubPos(5, -1) === 0, 'stepSubPos: +-5 with bounds');
  ok(PC.normalizeSubFont(null) === 100 && PC.normalizeSubFont('abc') === 100 && PC.normalizeSubFont(-1) === 50 && PC.normalizeSubFont(999) === 300 && PC.normalizeSubFont(113) === 110 && PC.normalizeSubFont(115) === 120 && PC.normalizeSubFont('150') === 150, 'normalizeSubFont: invalid -> 100, clamp 50..300, round to multiple of 10');
  ok(PC.stepSubFont(100, 1) === 110 && PC.stepSubFont(300, 1) === 300 && PC.stepSubFont(50, -1) === 50 && PC.stepSubFont(100, -1) === 90, 'stepSubFont: +-10 with bounds');
  ok(PC.subtitleFontPx(1280, 720, 100) === 36 && PC.subtitleFontPx(1280, 720, 200) === 72 && PC.subtitleFontPx(1280, 720, 300) === 108
    && Math.abs(PC.subtitleFontPx(361, 794, 100) - 18.05) < 0.01 && PC.subtitleFontPx(0, 720, 100) === 0, 'subtitleFontPx: shorter side * 5% * x/100');
}

const baseSt = { enabled: true, visible: true, playing: true, paused: false, ended: false, error: false, buffering: false, menuOpen: false, dragging: false, focusWithin: false, pointerOver: false };
ok(PC.shouldAutoHide(baseSt) === true, 'auto-hide: playing idle allows hide');
ok(PC.shouldAutoHide({ ...baseSt, paused: true }) === false && PC.shouldAutoHide({ ...baseSt, ended: true }) === false
  && PC.shouldAutoHide({ ...baseSt, error: true }) === false && PC.shouldAutoHide({ ...baseSt, buffering: true }) === false,
  'auto-hide: paused/ended/error/buffering never hide');
ok(PC.shouldAutoHide({ ...baseSt, gesture: 'seeking' }) === false && PC.shouldAutoHide({ ...baseSt, gesture: 'pressing' }) === false, 'auto-hide: active swipe gesture never hides');
ok(PC.shouldAutoHide({ ...baseSt, menuOpen: true }) === false && PC.shouldAutoHide({ ...baseSt, dragging: true }) === false
  && PC.shouldAutoHide({ ...baseSt, focusWithin: true }) === false && PC.shouldAutoHide({ ...baseSt, pointerOver: true }) === false,
  'auto-hide: menu open / dragging / focus / pointer over never hide');
ok(PC.shouldAutoHide({ ...baseSt, visible: false }) === false && PC.shouldAutoHide({ ...baseSt, playing: false }) === false, 'auto-hide: hidden or not playing -> false');
ok(PC.resolveVisible({ enabled: true, ready: true, paused: true, userVisible: false }) === true, 'visible: paused keeps bar visible');
ok(PC.resolveVisible({ enabled: true, ready: true, playing: true, userVisible: false }) === false, 'visible: playing + userHidden -> hidden');
ok(PC.resolveVisible({ enabled: true, ready: true, playing: true, userVisible: true, menuOpen: true }) === true, 'visible: menu open forces visible');
ok(PC.resolveVisible({ enabled: false, ready: true }) === false && PC.resolveVisible({ enabled: true, ready: false }) === false
  && PC.resolveVisible({ enabled: true, ready: true, error: true }) === false,
  'visible: disabled / not ready / error -> hidden');

/* ------------------------------------------------------------ Part B: browser */
console.log('=== B. browser (real isolated server + headless Chrome) ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-playercontrols-'));
const media = path.join(tmp, 'browse');
fs.mkdirSync(media, { recursive: true });
const mp4 = path.join(media, 'black.mp4');
const ff = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:size=640x360:rate=5',
  '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', mp4], { encoding: 'utf8' });
if (ff.status !== 0 || !fs.existsSync(mp4)) { console.log('  XX  ffmpeg fixture failed: ' + (ff.error || ff.stderr || ff.status)); process.exit(1); }
fs.copyFileSync(mp4, path.join(media, 'black2.mp4'));
const srt = (lines) => '1\n00:00:00,000 --> 00:01:59,500\n' + lines.join('\n') + '\n';
fs.writeFileSync(path.join(media, 'black.zh-1.srt'), srt(['ONE LINE SUBTITLE']), 'utf8');
fs.writeFileSync(path.join(media, 'black.zh-2.srt'), srt(['LINE ONE', 'LINE TWO']), 'utf8');
fs.writeFileSync(path.join(media, 'black.zh-3.srt'), srt(['LINE ONE', 'LINE TWO', 'LINE THREE']), 'utf8');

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
const mouse = async (type, x, y, extra) => cmd('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, extra || {}));
const moveMouse = async (x, y) => cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
const clickAt = async (x, y) => { await moveMouse(x, y); await mouse('mousePressed', x, y); await sleep(40); await mouse('mouseReleased', x, y); };
const centerOf = async (sel) => J(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; var r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,top:r.top,left:r.left,bottom:r.bottom});})()`);
const clickSel = async (sel) => { const c = await centerOf(sel); if (!c || c.x === undefined) { ok(false, 'click target missing: ' + sel, JSON.stringify(c)); return false; } await clickAt(c.x, c.y); return true; };
const touch = async (type, points) => cmd('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p.x, y: p.y, id: p.id || 1, radiusX: 2, radiusY: 2, force: 1 })) });
const KEYS = {
  ArrowRight: ['ArrowRight', 'ArrowRight', 39], ArrowLeft: ['ArrowLeft', 'ArrowLeft', 37], ArrowUp: ['ArrowUp', 'ArrowUp', 38], ArrowDown: ['ArrowDown', 'ArrowDown', 40],
  Home: ['Home', 'Home', 36], End: ['End', 'End', 35], PageUp: ['PageUp', 'PageUp', 33], PageDown: ['PageDown', 'PageDown', 34],
  Escape: ['Escape', 'Escape', 27], Tab: ['Tab', 'Tab', 9], ' ': [' ', 'Space', 32],
};
const key = async (name) => { const k = KEYS[name]; await cmd('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k[0], code: k[1], windowsVirtualKeyCode: k[2], nativeVirtualKeyCode: k[2] }); await sleep(30); await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: k[0], code: k[1], windowsVirtualKeyCode: k[2], nativeVirtualKeyCode: k[2] }); };
const setViewport = async (w, h, mobile, dsf) => { await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf || 1, mobile: !!mobile }); await cmd('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: 5 }); };
const setUA = async (ua) => cmd('Emulation.setUserAgentOverride', { userAgent: ua });
const VSTATE = `JSON.stringify((function(){var v=document.querySelector('#vStage video'); var c=window.__playerCtl; var root=document.getElementById('vCtl'); var hudEl=document.getElementById('vCtlHud'); var hudCs=hudEl?getComputedStyle(hudEl):null; var rootCs=root?getComputedStyle(root):null; return {mode:playerMode, open:viewer.open, idx:viewer.i, hasVideo:!!v, controls:v?v.controls:null, ready:v?v.readyState:0, paused:v?v.paused:null, ended:v?v.ended:null, muted:v?v.muted:null, t:v?v.currentTime:null, dur:v?v.duration:null, ctl:!!c, dbg:c?c._debug():null, root:root?root.className:null, time:root?root.querySelector('#vCtlTime').textContent:null, playLabel:root?root.querySelector('#vCtlPlay').getAttribute('aria-label'):null, muteLabel:root?root.querySelector('#vCtlMute').getAttribute('aria-label'):null, mutePressed:root?root.querySelector('#vCtlMute').getAttribute('aria-pressed'):null, fsLabel:root?root.querySelector('#vCtlFs').getAttribute('aria-label'):null, ariaNow:root?root.querySelector('#vCtlProg').getAttribute('aria-valuenow'):null, ariaText:root?root.querySelector('#vCtlProg').getAttribute('aria-valuetext'):null, hudCls:hudEl?hudEl.className:null, hudHidden:hudEl?hudEl.hidden:null, hudDelta:document.getElementById('vCtlHudDelta')?document.getElementById('vCtlHudDelta').textContent:null, hudTime:document.getElementById('vCtlHudTime')?document.getElementById('vCtlHudTime').textContent:null, hudVis:hudCs?hudCs.visibility:null, hudOpacity:hudCs?hudCs.opacity:null, rootVis:rootCs?rootCs.visibility:null, rootOpacity:rootCs?rootCs.opacity:null, bubbleHidden:root?root.querySelector('#vCtlBubble').hidden:null, bubbleText:root?root.querySelector('#vCtlBubble').textContent:null, barTop:root?Math.round(root.querySelector('#vCtlBar').getBoundingClientRect().top):0, videoBottom:v?Math.round(v.getBoundingClientRect().bottom):0, videoRect:v?v.getBoundingClientRect().toJSON():null};})())`;
const state = () => J(VSTATE);
const openVideo = async (rel) => {
  await EV(`(function(){var c=[].slice.call(document.querySelectorAll('#main .card')).filter(function(x){return /browse/.test(x.textContent||'');})[0]; if(c) c.click(); return !!c;})()`);
  await sleep(1600);
  await EV(`openRel(${JSON.stringify(rel)})`);
  const okReady = await waitFor(`!!(window.__playerCtl && window.__playerCtl._debug().ready && document.querySelector('#vStage video')) || !!(document.querySelector('#vStage video') && document.querySelector('#vStage video').readyState >= 2)`, 15000);
  await sleep(350);
  return okReady;
};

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
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-pc-chrome-'));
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

  /* ---- B1. desktop custom mode ---- */
  console.log('--- desktop custom mode ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(3200);
  ok(await openVideo('browse/black.mp4'), 'open black.mp4 in custom mode');
  let st = await state();
  ok(st.mode === 'custom' && st.ctl === true && st.hasVideo && st.controls === false, 'custom mode: playerMode=custom, video.controls=false', JSON.stringify({ mode: st.mode, controls: st.controls }));
  ok(st.dbg && st.dbg.visible === true && /\bshow\b/.test(st.root || ''), 'bar visible once ready', st.root);
  ok(st.playLabel === '暂停' || st.playLabel === '播放', 'play button has aria-label', st.playLabel);
  ok(st.muteLabel === '静音' && st.mutePressed === 'false' && st.fsLabel === '全屏', 'mute/fullscreen aria labels', [st.muteLabel, st.mutePressed, st.fsLabel]);
  ok(st.ariaText && /当前 .* 总长 .*/.test(st.ariaText), 'slider aria-valuetext present', st.ariaText);
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  st = await state();
  ok(st.paused === true && st.playLabel === '播放', 'paused: label becomes 播放', JSON.stringify({ paused: st.paused, label: st.playLabel }));

  /* play via button, auto-hide */
  await clickSel('#vCtlPlay');
  await sleep(500);
  st = await state();
  ok(st.paused === false && st.playLabel === '暂停', 'click play button starts playback', JSON.stringify({ paused: st.paused, label: st.playLabel }));
  await moveMouse(4, 4);
  await sleep(3500);
  st = await state();
  ok(st.dbg && st.dbg.visible === false && !/\bshow\b/.test(st.root || ''), 'auto-hide after ~3s while playing', JSON.stringify({ visible: st.dbg && st.dbg.visible, root: st.root }));
  /* mousemove over viewer shows again; click on video toggles play/pause on desktop */
  const vr = st.videoRect;
  await moveMouse(vr.left + vr.width / 2, vr.top + vr.height / 2);
  await sleep(200);
  st = await state();
  ok(st.dbg && st.dbg.visible === true, 'mousemove over viewer shows controls again');
  await clickAt(vr.left + vr.width / 2, vr.top + vr.height / 2);
  await sleep(400);
  st = await state();
  ok(st.paused === true && st.dbg.visible === true, 'desktop click on video pauses and keeps bar', JSON.stringify({ paused: st.paused, vis: st.dbg && st.dbg.visible }));
  await moveMouse(4, 4); await sleep(3300);
  st = await state();
  ok(st.dbg.visible === true, 'paused: bar stays visible beyond 3s');

  /* subtitle menu open keeps bar visible; close restores timer */
  await clickSel('#vCtlPlay'); await sleep(400);
  await moveMouse(4, 4); await sleep(200);
  await clickSel('#vSub'); await sleep(500);
  st = await state();
  ok(await EV(`subOpen()`) === true && st.dbg.menuOpen === true, 'subtitle menu open notifies controller');
  await moveMouse(4, 4); await sleep(3400);
  st = await state();
  ok(st.dbg.visible === true, 'menu open: bar not auto-hidden after 3s', JSON.stringify({ vis: st.dbg.visible, menu: st.dbg.menuOpen }));
  await clickSel('#vSub'); await sleep(400);
  st = await state();
  ok(st.dbg.menuOpen === false, 'menu closed notifies controller');

  /* mute toggle */
  await clickSel('#vCtlMute'); await sleep(250);
  st = await state();
  ok(st.muted === true && st.mutePressed === 'true' && st.muteLabel === '取消静音', 'mute button toggles muted state', JSON.stringify({ muted: st.muted, pressed: st.mutePressed, label: st.muteLabel }));
  await clickSel('#vCtlMute'); await sleep(250);
  st = await state();
  ok(st.muted === false && st.mutePressed === 'false' && st.muteLabel === '静音', 'mute button toggles back');

  /* progress click + drag */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  const pr = await centerOf('#vCtlProg .vctl-track');
  await clickAt(pr.left + pr.w * 0.5, pr.y);
  await sleep(400);
  st = await state();
  ok(Math.abs(st.t - 60) <= 3, 'progress click at 50% seeks to ~60s', st.t);
  await moveMouse(pr.left + pr.w * 0.25, pr.y);
  await mouse('mousePressed', pr.left + pr.w * 0.25, pr.y);
  await sleep(80);
  await mouse('mouseMoved', pr.left + pr.w * 0.75, pr.y, { buttons: 1 });
  await sleep(200);
  let mid = await state();
  ok(mid.bubbleHidden === false && /^\d+:\d\d$/.test(mid.bubbleText || ''), 'drag shows target-time bubble', JSON.stringify({ bubble: mid.bubbleText, hidden: mid.bubbleHidden }));
  ok(Math.abs(mid.t - 60) <= 3, 'dragging does not commit currentTime until release', mid.t);
  await mouse('mouseReleased', pr.left + pr.w * 0.75, pr.y);
  await sleep(400);
  st = await state();
  ok(Math.abs(st.t - 90) <= 3, 'progress drag release seeks to ~90s', st.t);
  ok(st.bubbleHidden === true, 'bubble hidden after release');

  /* keyboard on slider */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=30; document.getElementById('vCtlProg').focus(); return document.activeElement.id;})()`);
  await sleep(250);
  const idx0 = (await state()).idx;
  await key('ArrowRight'); await sleep(250);
  st = await state();
  ok(Math.abs(st.t - 35) <= 1.2 && st.idx === idx0, 'slider ArrowRight: +5s and does not page', JSON.stringify({ t: st.t, idx: st.idx }));
  await key('ArrowLeft'); await sleep(250);
  st = await state();
  ok(Math.abs(st.t - 30) <= 1.2, 'slider ArrowLeft: -5s', st.t);
  await key('PageUp'); await sleep(250);
  st = await state();
  ok(Math.abs(st.t - 60) <= 1.2, 'slider PageUp: +30s', st.t);
  await key('PageDown'); await sleep(250);
  st = await state();
  ok(Math.abs(st.t - 30) <= 1.2, 'slider PageDown: -30s', st.t);
  await key('End'); await sleep(300);
  st = await state();
  ok(st.t >= 119 && st.t <= 120.01, 'slider End: jumps to duration', st.t);
  await key('Home'); await sleep(300);
  st = await state();
  ok(st.t <= 0.5, 'slider Home: jumps to start', st.t);
  /* focus on a button: arrows must not page, space activates button not global double toggle */
  await EV(`document.getElementById('vCtlPlay').focus()`);
  await sleep(150);
  const before = await state();
  await key('ArrowLeft'); await sleep(200);
  st = await state();
  ok(st.idx === before.idx && Math.abs(st.t - before.t) < 0.2, 'focus inside controls: ArrowLeft does not page or seek', JSON.stringify({ idx: st.idx, t: st.t }));
  await key(' '); await sleep(400);
  st = await state();
  ok(st.paused !== before.paused, 'Space on focused play button toggles playback exactly once', JSON.stringify({ before: before.paused, after: st.paused }));
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); return true;})()`); await sleep(200);

  /* focus trap + hidden controls excluded */
  await EV(`(function(){var f=focusablesIn(document.getElementById('viewer')); window.__ft={list:f.map(function(e){return e.id||e.className||e.tagName;})}; f[f.length-1].focus(); return true;})()`);
  await sleep(100);
  await key('Tab'); await sleep(150);
  const trap = await J(`(function(){var f=focusablesIn(document.getElementById('viewer')); return JSON.stringify({first:f[0]&&(f[0].id||f[0].className), active:document.activeElement&&(document.activeElement.id||document.activeElement.className), hasCtl:f.some(function(e){return e.closest&&e.closest('#vCtl');})});})()`);
  ok(trap.hasCtl === true && trap.active === trap.first, 'Tab from last viewer focusable wraps to first; custom controls in order', JSON.stringify(trap));

  /* subtitle menu click keeps existing behavior; desktop 1305x900 has no overlap -> cue stays auto */
  await clickSel('#vSub'); await sleep(500);
  ok(await EV(`subOpen()`) === true, 'subtitle menu opens for attach test');
  const extSel = '[data-extsub="black.zh-2.srt"]';
  await clickSel(extSel);
  const attached = await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length === 1)`, 8000);
  await sleep(300);
  st = await state();
  const cueD = await J(`(function(){var c=trackEl.track.cues[0]; return JSON.stringify({line:c.line,snap:c.snapToLines,n:trackEl.track.cues.length,overlap:${st.videoBottom}-${st.barTop}});})()`);
  ok(attached && cueD.n === 1, 'external subtitle attaches (2-line cue)', JSON.stringify(cueD));
  ok(cueD.overlap <= 0 && cueD.line === 'auto' && cueD.snap === true, 'no overlap at 1305x900: native cue stays line=auto', JSON.stringify(cueD));

  /* fullscreen: real click enters container fullscreen; exit returns */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); return true;})()`); await sleep(200);
  await clickSel('#vCtlFs'); await sleep(800);
  let fs1 = await J(`(function(){var v=document.getElementById('viewer'); return JSON.stringify({fs:document.fullscreenElement?document.fullscreenElement.id:null, pseudo:v.classList.contains('vfs-pseudo'), label:document.getElementById('vCtlFs').getAttribute('aria-label'), open:viewer.open});})()`);
  ok((fs1.fs === 'viewer' || fs1.pseudo === true) && fs1.label === '退出全屏' && fs1.open === true, 'fullscreen button enters container fullscreen (or pseudo fallback)', JSON.stringify(fs1));
  await clickSel('#vCtlFs'); await sleep(600);
  let fs2 = await J(`(function(){var v=document.getElementById('viewer'); return JSON.stringify({fs:document.fullscreenElement?document.fullscreenElement.id:null, pseudo:v.classList.contains('vfs-pseudo'), label:document.getElementById('vCtlFs').getAttribute('aria-label'), open:viewer.open});})()`);
  ok(fs2.fs === null && fs2.pseudo === false && fs2.label === '全屏' && fs2.open === true, 'fullscreen button exits and restores label', JSON.stringify(fs2));
  /* pseudo fallback when requestFullscreen rejects */
  await EV(`(function(){var v=document.getElementById('viewer'); v.requestFullscreen=function(){return Promise.reject(new Error('denied'));}; return true;})()`);
  await clickSel('#vCtlFs'); await sleep(500);
  let fs3 = await J(`(function(){var v=document.getElementById('viewer'); return JSON.stringify({pseudo:v.classList.contains('vfs-pseudo'), label:document.getElementById('vCtlFs').getAttribute('aria-label'), open:viewer.open});})()`);
  ok(fs3.pseudo === true && fs3.label === '退出全屏', 'requestFullscreen rejection falls back to pseudo fullscreen', JSON.stringify(fs3));
  await key('Escape'); await sleep(400);
  let fs4 = await J(`(function(){var v=document.getElementById('viewer'); return JSON.stringify({pseudo:v.classList.contains('vfs-pseudo'), label:document.getElementById('vCtlFs').getAttribute('aria-label'), open:viewer.open});})()`);
  ok(fs4.pseudo === false && fs4.label === '全屏' && fs4.open === true, 'Escape exits pseudo fullscreen without closing viewer', JSON.stringify(fs4));

  /* ---- B2. mobile gestures ---- */
  console.log('--- mobile gestures (361x794 touch) ---');
  await setUA(UA_ANDROID); await setViewport(361, 794, true, 2);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(3200);
  ok(await openVideo('browse/black.mp4'), 'open black.mp4 on mobile emulation');
  st = await state();
  ok(st.mode === 'custom' && st.controls === false && st.dbg.visible === true, 'mobile: custom controls, native controls off, bar visible');
  /* tap toggle: play first */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.muted=true; var p=v.play(); return true;})()`);
  await sleep(500);
  st = await state();
  ok(st.paused === false && st.dbg.visible === true, 'mobile: playing with bar visible');
  let vr2 = st.videoRect;
  const tapAt = async (x, y) => { await touch('touchStart', [{ x, y, id: 1 }]); await sleep(50); await touch('touchEnd', []); await sleep(300); };
  await tapAt(vr2.left + vr2.width / 2, vr2.top + vr2.height / 2);
  st = await state();
  ok(st.dbg.visible === false, 'mobile tap on video hides controls while playing', JSON.stringify({ vis: st.dbg.visible, root: st.root }));
  const hidFocus = await J(`(function(){var f=focusablesIn(document.getElementById('viewer')); return JSON.stringify({ctl:f.filter(function(e){return e.closest&&e.closest('#vCtl');}).length});})()`);
  ok(hidFocus.ctl === 0, 'hidden custom controls excluded from focus order', JSON.stringify(hidFocus));
  await tapAt(vr2.left + vr2.width / 2, vr2.top + vr2.height / 2);
  st = await state();
  ok(st.dbg.visible === true, 'mobile tap again shows controls');

  /* D1: touch drag on the progress bar must seek and must NOT page through old vEl touch handlers */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  const prM = await centerOf('#vCtlProg .vctl-track');
  const dragProg = async (from, to) => {
    await touch('touchStart', [{ x: prM.left + prM.w * from, y: prM.y, id: 1 }]);
    await sleep(50);
    for (let i = 1; i <= 4; i++) { await touch('touchMove', [{ x: prM.left + prM.w * (from + (to - from) * i / 4), y: prM.y, id: 1 }]); await sleep(25); }
    await touch('touchEnd', []);
    await sleep(450);
  };
  let idxP = (await state()).idx;
  await dragProg(0.75, 0.25);
  st = await state();
  ok(st.idx === idxP && Math.abs(st.t - 30) <= 2, 'touch drag progress bar 75%->25% seeks ~30s and does not page', JSON.stringify({ idx: st.idx, t: st.t }));
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(250);
  await dragProg(0.25, 0.75);
  st = await state();
  ok(st.idx === idxP && Math.abs(st.t - 90) <= 2, 'touch drag progress bar 25%->75% seeks ~90s and does not page', JSON.stringify({ idx: st.idx, t: st.t }));

  /* gesture helpers */
  const swipe = async (x0, y0, dx, dy, steps, opt) => {
    const o = opt || {};
    const n = steps || 5;
    await touch('touchStart', [{ x: x0, y: y0, id: 1 }]);
    await sleep(40);
    for (let i = 1; i <= n; i++) { await touch('touchMove', [{ x: x0 + dx * i / n, y: y0 + dy * i / n, id: 1 }]); await sleep(25); }
    if (o.mid) await o.mid();
    await touch('touchEnd', []);
    await sleep(o.wait === undefined ? 350 : o.wait);
  };
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  vr2 = (await state()).videoRect;
  const cx = vr2.left + vr2.width / 2, cy = vr2.top + vr2.height / 2;
  /* D2: controls auto-hidden while playing, a swipe must still show the HUD */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.muted=true; v.currentTime=10; var p=v.play(); return true;})()`);
  await sleep(500);
  st = await state();
  if (st.dbg.visible) { await tapAt(vr2.left + vr2.width / 2, vr2.top + vr2.height / 2); await sleep(300); }
  await waitFor(`!window.__playerCtl.isControlsVisible()`, 4500);
  st = await state();
  ok(st.dbg.visible === false && st.rootOpacity === '0', 'auto-hide precondition: controls hidden while playing', JSON.stringify({ vis: st.dbg.visible, root: st.root, opacity: st.rootOpacity }));
  let midHidden = null;
  await swipe(cx - 40, cy, vr2.width / 4, 0, 5, { mid: async () => { await sleep(300); midHidden = await state(); } });
  st = await state();
  ok(midHidden && midHidden.dbg.visible === false && midHidden.hudHidden === false && midHidden.hudDelta === '+15s' && midHidden.hudVis !== 'hidden' && Number(midHidden.hudOpacity) > 0.5,
    'auto-hidden controls: swipe HUD is visible and shows +15s', JSON.stringify({ ctl: midHidden && midHidden.dbg.visible, hidden: midHidden && midHidden.hudHidden, delta: midHidden && midHidden.hudDelta, vis: midHidden && midHidden.hudVis, op: midHidden && midHidden.hudOpacity }));
  ok(st.t >= 24.5 && st.t <= 27.8 && st.idx === 0, 'auto-hidden swipe commits target ~25s without paging', JSON.stringify({ t: st.t, idx: st.idx }));
  await sleep(700);

  /* D3: HUD stays visible briefly after release (fade window) instead of vanishing on lostpointercapture */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  await swipe(cx - 40, cy, vr2.width / 4, 0, 5, { wait: 0 });
  await sleep(160);
  st = await state();
  ok(st.hudHidden === false && /\bshow\b/.test(st.hudCls || '') && st.hudVis !== 'hidden' && Number(st.hudOpacity) > 0,
    'HUD remains visible shortly after release (fade window)', JSON.stringify({ hidden: st.hudHidden, cls: st.hudCls, vis: st.hudVis, op: st.hudOpacity }));
  await sleep(900);
  st = await state();
  ok(st.hudHidden === true || !/\bshow\b/.test(st.hudCls || '') || Number(st.hudOpacity) < 0.1,
    'HUD fades out after the fade window', JSON.stringify({ hidden: st.hudHidden, cls: st.hudCls, op: st.hudOpacity }));

  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=10; return true;})()`);
  await sleep(300);
  let midHud = null;
  await swipe(cx - 40, cy, vr2.width / 4, 0, 5, { mid: async () => { midHud = await state(); } });
  st = await state();
  ok(midHud && midHud.hudHidden === false && midHud.hudDelta === '+15s' && /^0:25 \/ 2:00$/.test(midHud.hudTime || ''), 'swipe right: HUD shows +15s and target 0:25 / 2:00 during drag', JSON.stringify({ d: midHud && midHud.hudDelta, t: midHud && midHud.hudTime }));
  ok(Math.abs(midHud.t - 10) < 0.3, 'swipe right: currentTime unchanged during drag', midHud.t);
  ok(Math.abs(st.t - 25) <= 1.2 && st.idx === 0, 'swipe right release commits target ~25s, no page flip', JSON.stringify({ t: st.t, idx: st.idx }));
  await sleep(1100);
  st = await state();
  ok(st.hudHidden === true || !/\bshow\b/.test(st.hudCls || ''), 'HUD fades out after release', JSON.stringify({ hidden: st.hudHidden, cls: st.hudCls }));

  midHud = null;
  await swipe(cx + 40, cy, -vr2.width / 4, 0, 5, { mid: async () => { midHud = await state(); } });
  st = await state();
  ok(midHud && midHud.hudDelta === '-15s' && /^0:10 \/ 2:00$/.test(midHud.hudTime || ''), 'swipe left: HUD shows -15s and target 0:10 / 2:00', JSON.stringify({ d: midHud && midHud.hudDelta, t: midHud && midHud.hudTime }));
  ok(Math.abs(st.t - 10) <= 1.2, 'swipe left release commits ~10s', st.t);

  /* near end: HUD shows actual executable seconds */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=117; return true;})()`); await sleep(250);
  midHud = null;
  await swipe(cx - 40, cy, vr2.width / 4, 0, 5, { mid: async () => { midHud = await state(); } });
  st = await state();
  ok(midHud && midHud.hudDelta === '+3s' && /^2:00 \/ 2:00$/.test(midHud.hudTime || ''), 'near end: right swipe shows actual +3s and target 2:00', JSON.stringify({ d: midHud && midHud.hudDelta, t: midHud && midHud.hudTime }));
  ok(st.t >= 119 && st.t <= 120.01, 'near end: commit clamps at duration', st.t);
  /* near start */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=2; return true;})()`); await sleep(250);
  midHud = null;
  await swipe(cx + 40, cy, -vr2.width / 4, 0, 5, { mid: async () => { midHud = await state(); } });
  st = await state();
  ok(midHud && midHud.hudDelta === '-2s' && /^0:00 \/ 2:00$/.test(midHud.hudTime || ''), 'near start: left swipe shows actual -2s and target 0:00', JSON.stringify({ d: midHud && midHud.hudDelta, t: midHud && midHud.hudTime }));
  ok(st.t <= 0.5, 'near start: commit clamps at 0', st.t);

  /* vertical drag ignored */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.currentTime=30; return true;})()`); await sleep(250);
  await swipe(cx, cy - 20, 0, 60, 4);
  st = await state();
  ok(Math.abs(st.t - 30) < 0.5 && st.idx === 0 && (st.hudHidden === true || !/\bshow\b/.test(st.hudCls || '')), 'vertical drag: no seek, no page flip, no HUD', JSON.stringify({ t: st.t, idx: st.idx, hud: st.hudCls }));

  /* edge dead zone */
  await swipe(vr2.left + 6, cy, 90, 0, 4);
  st = await state();
  ok(Math.abs(st.t - 30) < 0.5 && st.idx === 0, 'left edge dead zone: drag does not seek or page', JSON.stringify({ t: st.t, idx: st.idx }));

  /* two-finger cancel */
  await touch('touchStart', [{ x: cx, y: cy, id: 1 }]); await sleep(30);
  await touch('touchStart', [{ x: cx + 30, y: cy, id: 1 }, { x: cx + 30, y: cy + 30, id: 2 }]); await sleep(30);
  await touch('touchMove', [{ x: cx + 80, y: cy, id: 1 }, { x: cx + 80, y: cy + 30, id: 2 }]); await sleep(30);
  await touch('touchEnd', []); await sleep(400);
  st = await state();
  ok(Math.abs(st.t - 30) < 0.5 && st.idx === 0, 'two-finger contact cancels seek without commit', JSON.stringify({ t: st.t, idx: st.idx }));

  /* non-video area swipe still pages */
  const beforeIdx = (await state()).idx;
  const topBarY = Math.max(8, vr2.top - 18);
  await touch('touchStart', [{ x: cx + 60, y: topBarY, id: 1 }]); await sleep(40);
  for (let i = 1; i <= 4; i++) { await touch('touchMove', [{ x: cx + 60 - 90 * i / 4, y: topBarY, id: 1 }]); await sleep(25); }
  await touch('touchEnd', []); await sleep(600);
  st = await state();
  ok(st.idx === beforeIdx + 1, 'non-video area left swipe still pages to next item', JSON.stringify({ before: beforeIdx, after: st.idx }));

  /* ---- B3. T-20261227-01: custom subtitle overlay in landscape (bar overlaps video bottom) ---- */
  console.log('--- subtitle overlay: custom DOM layer, position independent of bar visibility ---');
  await EV('(function(){step(-1); return true;})()');
  await sleep(1800);
  st = await state();
  ok(st.idx === beforeIdx, 'step back to black.mp4 for subtitle lift test', JSON.stringify({ idx: st.idx }));
  await setViewport(794, 361, true, 2);
  await sleep(500);
  st = await state();
  ok(st.videoBottom > st.barTop, 'landscape: control bar overlaps video bottom (lift needed)', JSON.stringify({ videoBottom: st.videoBottom, barTop: st.barTop }));
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.pause(); v.currentTime=2; return true;})()`);
  await sleep(300);
  /* attach the 2-line external subtitle if per-video memory did not restore it already */
  const preTrack = await J(`(function(){return JSON.stringify({attached:!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length)});})()`);
  if (!preTrack.attached) {
    await EV(`(function(){var b=document.getElementById('vSub'); if(b) b.click(); return true;})()`);
    await sleep(500);
    await EV(`(function(){var b=document.querySelector('[data-extsub="black.zh-2.srt"]'); if(b) b.click(); return !!b;})()`);
  }
  await waitFor(`!!(trackEl && trackEl.track && trackEl.track.cues && trackEl.track.cues.length === 1)`, 8000);
  await sleep(500);
  const overlayState = () => J(`(function(){var l=document.getElementById('vSubLayer'); var b=l?l.querySelector('.vsub-block'):null; var r=b?b.getBoundingClientRect():null; var lr=l?l.getBoundingClientRect():null; var c=trackEl&&trackEl.track&&trackEl.track.cues&&trackEl.track.cues[0]; var ctl=window.__playerCtl; return JSON.stringify({shown:!!(l&&l.classList.contains('show')), font:subFontSize, pos:subPos, text:b?b.textContent:'', rect:r?{l:r.left,t:r.top,w:r.width,h:r.height,b:r.bottom}:null, layer:lr?{l:lr.left,t:lr.top,w:lr.width,h:lr.height}:null, vis:ctl?ctl.isControlsVisible():null, cueSnap:c?c.snapToLines:null, cueLine:c?c.line:null});})()`);
  let ov = await overlayState();
  ok(ov.shown === true && ov.vis === true && ov.text.length > 0, 'landscape: custom overlay visible with bar visible', JSON.stringify({ shown: ov.shown, vis: ov.vis, text: ov.text }));
  ok(ov.cueSnap === true && ov.cueLine === 'auto', 'native cue left untouched (line auto, snapToLines true) in custom mode', JSON.stringify({ snap: ov.cueSnap, line: ov.cueLine }));
  const beforeHide = ov;
  /* hide bar by tapping while playing -> overlay must NOT move */
  await EV(`(function(){var v=document.querySelector('#vStage video'); v.muted=true; v.play(); return true;})()`); await sleep(400);
  const vr3 = (await state()).videoRect;
  await tapAt(vr3.left + vr3.width / 2, vr3.top + vr3.height / 2);
  await sleep(400);
  ov = await overlayState();
  ok(ov.vis === false && ov.shown === true && ov.rect && beforeHide.rect && Math.abs(ov.rect.t - beforeHide.rect.t) < 0.01 && Math.abs(ov.rect.b - beforeHide.rect.b) < 0.01 && Math.abs(ov.rect.l - beforeHide.rect.l) < 0.01, 'bar hidden: overlay rectangle unchanged (0px jump)', JSON.stringify({ before: beforeHide.rect, after: ov.rect, vis: ov.vis }));
  /* show again -> still same; size steps change font px immediately */
  await tapAt(vr3.left + vr3.width / 2, vr3.top + vr3.height / 2);
  await sleep(300);
  ov = await overlayState();
  ok(ov.vis === true && Math.abs(ov.rect.t - beforeHide.rect.t) < 0.01, 'bar woken: overlay rectangle still unchanged', JSON.stringify({ rect: ov.rect }));
  await EV(`stepSubFont(1); stepSubFont(1); stepSubFont(1)`); await sleep(300);
  const fontBig = await overlayState();
  ok(fontBig.font === 130 && Math.abs(fontBig.rect.h - beforeHide.rect.h) > 0.5 && fontBig.rect.b <= beforeHide.rect.b + 0.01, 'size +30% (100->130): overlay font grows and block grows upward from same bottom', JSON.stringify({ from: beforeHide.rect, to: fontBig.rect, font: fontBig.font }));
  await EV(`resetSubFont()`); await sleep(200);
  /* position: manual nudge moves overlay up, reset returns */
  await EV(`nudgeSubLine(1)`); await sleep(300);
  const ovN = await overlayState();
  ok(ovN.pos === 5 && ovN.rect.b < beforeHide.rect.b - 5, 'position +1 step (5%): overlay bottom moves up', JSON.stringify({ pos: ovN.pos, before: beforeHide.rect.b, after: ovN.rect.b }));
  await EV(`resetSubLine()`); await sleep(300);
  ov = await overlayState();
  ok(ov.pos === 0 && Math.abs(ov.rect.b - beforeHide.rect.b) < 0.01, 'position reset 0%: overlay back to original bottom', JSON.stringify({ pos: ov.pos, rect: ov.rect }));

  /* ---- B4. platform gate: native fallback ---- */
  console.log('--- platform gate / native fallback ---');
  await setUA(UA_CHROME); await setViewport(1305, 900, false, 1);
  await cmd('Page.navigate', { url: BASE + '?player=native' });
  await sleep(3200);
  ok(await openVideo('browse/black.mp4'), 'open video in ?player=native');
  await sleep(800);
  let nat = await J(`(function(){var v=document.querySelector('#vStage video'); return JSON.stringify({mode:playerMode, ctl:!!window.__playerCtl, root:!!document.getElementById('vCtl'), controls:v?v.controls:null, paused:v?v.paused:null, ready:v?v.readyState:0});})()`);
  ok(nat.mode === 'native' && nat.ctl === false && nat.root === false && nat.controls === true, '?player=native: native controls kept, no custom layer', JSON.stringify(nat));
  ok(nat.ready >= 2, '?player=native: video still loads/plays', JSON.stringify(nat));
  /* iPhone UA -> native */
  await setUA(UA_IPHONE);
  await cmd('Page.navigate', { url: BASE });
  await sleep(3000);
  let iph = await J(`JSON.stringify({mode:playerMode, ctl:!!window.__playerCtl, root:!!document.getElementById('vCtl')})`);
  ok(iph.mode === 'native' && iph.ctl === false, 'iPhone UA: native path, no custom layer', JSON.stringify(iph));
  ok(await openVideo('browse/black.mp4'), 'iPhone UA: video opens');
  let iphV = await J(`(function(){var v=document.querySelector('#vStage video'); return JSON.stringify({controls:v?v.controls:null, ready:v?v.readyState:0});})()`);
  ok(iphV.controls === true, 'iPhone UA: video.controls=true', JSON.stringify(iphV));
  /* Firefox UA -> native */
  await setUA(UA_FIREFOX);
  await cmd('Page.navigate', { url: BASE });
  await sleep(3000);
  let ffm = await J(`JSON.stringify({mode:playerMode, ctl:!!window.__playerCtl})`);
  ok(ffm.mode === 'native' && ffm.ctl === false, 'desktop Firefox UA: native fallback', JSON.stringify(ffm));
  /* iPhone UA + ?player=custom -> custom (debug) */
  await setUA(UA_IPHONE);
  await cmd('Page.navigate', { url: BASE + '?player=custom' });
  await sleep(3000);
  let iphc = await J(`JSON.stringify({mode:playerMode, ctl:!!window.__playerCtl})`);
  ok(iphc.mode === 'custom' && iphc.ctl === true, 'iPhone UA + ?player=custom: forced custom (debug)', JSON.stringify(iphc));
  /* Android UA + ?player=native -> native */
  await setUA(UA_ANDROID); await setViewport(361, 794, true, 2);
  await cmd('Page.navigate', { url: BASE + '?player=native' });
  await sleep(3000);
  let an = await J(`JSON.stringify({mode:playerMode, ctl:!!window.__playerCtl})`);
  ok(an.mode === 'native' && an.ctl === false, 'Android UA + ?player=native: native fallback', JSON.stringify(an));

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
console.log(`\nRESULT playercontrols: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
