/* T-20261226-02: HEVC capability preflight + silent no-video runtime fallback.
   Part A: pure helpers from the inline PlayerControls module (isHevcCodec / probeHevcDecode /
           silentVideoFailure).
   Part B: real isolated server + small HEVC Main10 fixtures + headless Chrome CDP.
     B1 preflight: browser reports no HEVC support -> first-time HEVC MKV shows the forced
        transcode picker, starts no normal HEVC remux, then plays the forced H.264 cache.
     B2 runtime watchdog: preflight is fooled into "supported" and the native HEVC source reports
        error=null / videoWidth=0 / zero decoded frames while the clock advances; the page must
        auto-switch to force=1 once and then play H.264 without re-triggering.
     B3 H.264 native control: normal playback, no forced task.
     B4 real HEVC-capable Chrome control (conditional): if this machine's headless Chrome really
        decodes HEVC, native playback still works and starts no forced H.264 task.
     B5 every play-cache output generated so far is H.264 yuv420p.
     B6 D1 cross-key regression: another client starts a normal HEVC remux first; the unsupported
        HEVC page must still show the forced picker and then start/play its own force=1 task.
   Usage: node test/playdecode.mjs
   Env: PLAYDECODE_PORT (8975), PLAYDECODE_CDP_PORT (9399), PLAYDECODE_GPU_CDP_PORT (9393),
        CHROME_PATH. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: run this suite directly with node test/playdecode.mjs (see test/README.md)');
  process.exit(0);
}
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PLAYDECODE_PORT || 8975);
const CDP_PORT = Number(process.env.PLAYDECODE_CDP_PORT || 9399);
const GPU_CDP_PORT = Number(process.env.PLAYDECODE_GPU_CDP_PORT || 9393);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const fails = [];
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra !== undefined ? '  [' + extra + ']' : '')); return true; }
  fail++; fails.push(label);
  console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : ''));
  return false;
};

/* ------------------------------------------------------------ Part A: pure helpers */
console.log('=== A. pure helpers ===');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const mStart = html.indexOf('/* T-20261226-01: self-built player control layer');
const mEnd = html.indexOf('</script>', mStart);
if (mStart < 0 || mEnd < 0) { console.log('  XX  PlayerControls module block not found'); process.exit(1); }
const sandbox = { window: {}, setTimeout, clearTimeout, console };
vm.runInNewContext(html.slice(mStart, mEnd), sandbox, { filename: 'player-module.js' });
const PC = sandbox.window.PlayerControls;
ok(!!PC && typeof PC.isHevcCodec === 'function' && typeof PC.probeHevcDecode === 'function' && typeof PC.silentVideoFailure === 'function',
  'PlayerControls exports T-20261226-02 helpers');

ok(PC.isHevcCodec('hev1') && PC.isHevcCodec('hvc1') && PC.isHevcCodec('hvc2') && PC.isHevcCodec('HEVC') && PC.isHevcCodec('hvc1.2.4.L120.90')
  && !PC.isHevcCodec('avc1') && !PC.isHevcCodec('av01') && !PC.isHevcCodec('') && !PC.isHevcCodec(null),
  'isHevcCodec: HEVC fourcc / full codec string yes, H.264/AV1/empty no');

{
  const calls = [];
  const env = { canPlayType: (t) => { calls.push(t); return ''; } };
  const r = await PC.probeHevcDecode(env);
  ok(r === false && calls.length === 2 && calls[0].includes('hvc1.1.6') && calls[1].includes('hvc1.2.4'),
    'probeHevcDecode: any empty canPlayType probe -> unsupported (checks Main + Main10)', JSON.stringify({ r, calls }));
}
{
  const env = { canPlayType: (t) => /hvc1\.2\.4/.test(t) ? 'probably' : '' };
  const r = await PC.probeHevcDecode(env);
  ok(r === false, 'probeHevcDecode: Main10 empty alone -> unsupported');
}
{
  const env = { canPlayType: (t) => /hvc1/.test(t) ? 'probably' : '' };
  const r = await PC.probeHevcDecode(env);
  ok(r === true, 'probeHevcDecode: both probes accepted without MediaCapabilities -> supported');
}
{
  const env = {
    canPlayType: () => 'probably',
    mediaCapabilities: { decodingInfo: async (cfg) => ({ supported: !/hvc1\.2\.4/.test(cfg.video.contentType) }) },
  };
  const r = await PC.probeHevcDecode(env, { videoWidth: 320, videoHeight: 180 });
  ok(r === false, 'probeHevcDecode: MediaCapabilities supported=false for Main10 -> unsupported');
}
{
  const seen = [];
  const env = {
    canPlayType: () => 'maybe',
    mediaCapabilities: { decodingInfo: async (cfg) => { seen.push(cfg); return { supported: true, smooth: true }; } },
  };
  const r = await PC.probeHevcDecode(env, { videoWidth: 1920, videoHeight: 832 });
  ok(r === true && seen.length === 2 && seen[0].video.width === 1920 && seen[0].video.height === 832,
    'probeHevcDecode: all supported -> true with real dimensions passed to MediaCapabilities', JSON.stringify(seen[0]));
}
{
  const env = {
    canPlayType: () => 'probably',
    mediaCapabilities: { decodingInfo: async () => { throw new Error('decodingInfo failed'); } },
  };
  const r = await PC.probeHevcDecode(env);
  ok(r === true, 'probeHevcDecode: MediaCapabilities rejection fails open -> true (watchdog still guards)');
}
{
  const env = { canPlayType: () => { throw new Error('boom'); } };
  const r = await PC.probeHevcDecode(env);
  ok(r === false, 'probeHevcDecode: canPlayType exception -> unsupported');
}
{
  const env = {
    canPlayType: () => 'probably',
    mediaCapabilities: { decodingInfo: () => new Promise(() => {}) },
    timeoutMs: 40,
  };
  const t0 = Date.now();
  const r = await PC.probeHevcDecode(env);
  const ms = Date.now() - t0;
  ok(r === true && ms >= 25 && ms < 1500, 'probeHevcDecode: hanging MediaCapabilities times out fail-open', ms + 'ms');
}

const baseSilent = { hasSource: true, error: null, paused: false, ended: false, readyState: 4, videoWidth: 0, videoHeight: 0, advancedSec: 1, frames: 0 };
ok(PC.silentVideoFailure(baseSilent) === true, 'silentVideoFailure: no error + time advanced + 0 size + 0 frames -> true');
ok(PC.silentVideoFailure({ ...baseSilent, error: { code: 4 } }) === false
  && PC.silentVideoFailure({ ...baseSilent, paused: true }) === false
  && PC.silentVideoFailure({ ...baseSilent, ended: true }) === false
  && PC.silentVideoFailure({ ...baseSilent, hasSource: false }) === false
  && PC.silentVideoFailure({ ...baseSilent, readyState: 1 }) === false,
  'silentVideoFailure: error/paused/ended/no source/readyState<2 -> false');
ok(PC.silentVideoFailure({ ...baseSilent, videoWidth: 320 }) === false
  && PC.silentVideoFailure({ ...baseSilent, videoHeight: 180 }) === false
  && PC.silentVideoFailure({ ...baseSilent, advancedSec: 0.25 }) === false
  && PC.silentVideoFailure({ ...baseSilent, frames: 3 }) === false,
  'silentVideoFailure: real dimensions / clock not advanced / decoded frames >0 -> false');
ok(PC.silentVideoFailure({ ...baseSilent, advancedSec: 0.26 }) === true
  && PC.silentVideoFailure({ ...baseSilent, frames: undefined }) === true
  && PC.silentVideoFailure({ ...baseSilent, frames: null }) === true,
  'silentVideoFailure: just over 0.25s and unknown/null frame counts still qualify');

/* ------------------------------------------------------------ Part B: browser integration */
console.log('=== B. browser (real isolated server + headless Chrome) ===');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-playdecode-'));
const MEDIA = path.join(tmp, 'playdecode-media');
const DATA = path.join(tmp, 'data');
const CACHE = path.join(tmp, 'cache');
const LOGS = path.join(tmp, 'logs');
const LOCAL = path.join(tmp, 'localappdata');
for (const d of [MEDIA, DATA, CACHE, LOGS, LOCAL]) fs.mkdirSync(d, { recursive: true });
const ROOTNAME = path.basename(MEDIA);
const relOf = (name) => ROOTNAME + '/' + name;
const OUT_FILE = path.join(tmp, 'server.out.log');
const ERR_FILE = path.join(tmp, 'server.err.log');

const DUR = 6;
const SRC = ['-f', 'lavfi', '-i', `testsrc2=duration=${DUR}:size=320x180:rate=15`];
const TONE = ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${DUR}`];
const X265 = ['-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le', '-x265-params', 'log-level=error:pools=1:frame-threads=1'];
function gen(name, args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, path.join(MEDIA, name)], { encoding: 'utf8' });
  if (r.error || r.status !== 0 || !fs.existsSync(path.join(MEDIA, name))) {
    throw new Error('ffmpeg fixture failed: ' + name + ' ' + String(r.error || r.stderr || r.status).slice(0, 400));
  }
}
try {
  gen('hevc.mp4', [...SRC, ...TONE, '-map', '0:v:0', '-map', '1:a:0', ...X265, '-tag:v', 'hvc1',
    '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart']);
  gen('hevc.mkv', [...SRC, ...TONE, '-map', '0:v:0', '-map', '1:a:0', ...X265,
    '-c:a', 'aac', '-b:a', '64k', '-shortest']);
  // Long AC-3 5.1 so the normal HEVC remux (tier 1 audio AAC) stays in-flight for several seconds.
  gen('hevc-busy.mkv', ['-f', 'lavfi', '-i', 'testsrc2=duration=240:size=320x180:rate=10',
    '-f', 'lavfi', '-i', 'sine=frequency=330:duration=240', '-map', '0:v:0', '-map', '1:a:0', ...X265,
    '-c:a', 'ac3', '-ac', '6', '-b:a', '640k', '-shortest']);
  gen('h264.mp4', [...SRC, ...TONE, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart']);
} catch (e) {
  console.log('  XX  fixture generation failed: ' + (e && e.message || e));
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}
fs.writeFileSync(path.join(DATA, 'thumbs.json'), JSON.stringify({ transcoder: 'software' }), 'utf8');

let server = null;
function startServer() {
  const outFd = fs.openSync(OUT_FILE, 'a');
  const errFd = fs.openSync(ERR_FILE, 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', outFd, errFd],
    env: { ...process.env, PORT: String(PORT), LANSHELF_DATA: DATA, LANSHELF_CACHE: CACHE, LANSHELF_LOG_DIR: LOGS, LOCALAPPDATA: LOCAL, BROWSE_ROOT: MEDIA, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1' },
  });
}
async function waitServer() {
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { const r = await fetch(BASE, { method: 'HEAD', signal: AbortSignal.timeout(1000) }); if (r.status < 500) return true; } catch (_) {}
  }
  return false;
}
const outLog = () => { try { return fs.readFileSync(OUT_FILE, 'utf8'); } catch (_) { return ''; } };
const countLog = (re) => (outLog().match(re) || []).length;
async function api(method, urlPath) {
  const origin = `http://127.0.0.1:${PORT}`;
  const r = await fetch(origin + urlPath, { method, headers: {
    Origin: origin, Referer: origin + '/', 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty',
    ...(method === 'POST' ? { 'Content-Length': '0' } : {}),
  } });
  let json = null;
  try { json = await r.json(); } catch (_) {}
  return { status: r.status, json };
}
async function waitLog(pred, timeout = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (pred(outLog())) return true; await sleep(100); }
  return false;
}

function launchChrome(cdpPort, label, extraArgs) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-pd-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1280,900', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
    ...(extraArgs || []), 'about:blank'], { stdio: 'ignore' });
  return (async () => {
    let target = null;
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(250);
      try { const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json(); target = list.find((t) => t.type === 'page'); } catch (_) {}
    }
    if (!target) throw new Error('Chrome target not found for ' + label);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let seq = 0;
    const pend = new Map();
    const pageErrors = [];
    const scripts = [];
    ws.addEventListener('message', (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(JSON.stringify(d.error))) : p.res(d.result); }
      else if (d.method === 'Runtime.exceptionThrown') pageErrors.push(String((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text));
    });
    const cmd = (method, params) => new Promise((res, rej) => {
      const id = ++seq; pend.set(id, { res, rej });
      try { ws.send(JSON.stringify({ id, method, params: params || {} })); } catch (e) { pend.delete(id); rej(e); }
    });
    const EV = async (expression) => {
      const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(String((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
      return r.result ? r.result.value : undefined;
    };
    await cmd('Runtime.enable'); await cmd('Page.enable');
    const waitFor = async (expr, timeout = 15000, interval = 100) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        try { if ((await EV(expr)) === true) return true; } catch (_) {}
        await sleep(interval);
      }
      return false;
    };
    const reset = async (script) => {
      for (const id of scripts.splice(0)) { try { await cmd('Page.removeScriptToEvaluateOnNewDocument', { identifier: id }); } catch (_) {} }
      await cmd('Page.navigate', { url: 'about:blank' });
      await sleep(150);
      if (script) { const r = await cmd('Page.addScriptToEvaluateOnNewDocument', { source: script }); scripts.push(r.identifier); }
      await cmd('Page.navigate', { url: BASE });
      await waitFor(`document.body && document.body.innerText.length > 0`, 12000);
      await sleep(2200);
    };
    const close = async () => {
      try { ws.close(); } catch (_) {}
      try { proc.kill(); } catch (_) {}
      await sleep(350);
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
    };
    return { label, cmd, EV, waitFor, reset, close, pageErrors };
  })();
}

const VSTATE = `(() => {
  const v = document.querySelector('#vStage video');
  const ch = document.getElementById('vChoose');
  const h = document.getElementById('vHint');
  const q = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
  return {
    open: !!viewer.open,
    choose: !!(ch && ch.classList.contains('show')),
    chooseWhy: ch && document.getElementById('vcWhy') ? document.getElementById('vcWhy').textContent : '',
    chooseUse: ch && document.getElementById('vcUse') ? document.getElementById('vcUse').textContent : '',
    hint: !!(h && h.classList.contains('show')) ? h.textContent : '',
    hasVideo: !!v,
    src: v ? (v.currentSrc || v.src || '') : '',
    t: v ? +(Number(v.currentTime) || 0).toFixed(3) : 0,
    dur: v ? +(Number(v.duration) || 0).toFixed(3) : 0,
    paused: v ? !!v.paused : null,
    ended: v ? !!v.ended : null,
    ready: v ? v.readyState : 0,
    vw: v ? v.videoWidth : 0,
    vh: v ? v.videoHeight : 0,
    err: v && v.error ? { code: v.error.code, message: v.error.message } : null,
    frames: q ? q.totalVideoFrames : null,
  };
})()`;
const state = (page) => page.EV(VSTATE);
async function openFixture(page, name) {
  const clicked = await page.EV(`(() => { const c = [...document.querySelectorAll('#vgridcards .card')].find((x) => (x.textContent || '').includes(${JSON.stringify(ROOTNAME)})); if (c) c.click(); return !!c; })()`);
  if (!clicked) throw new Error('root folder card not found for ' + ROOTNAME);
  const listed = await page.waitFor(`[...document.querySelectorAll('#vgridcards .card .name')].some((n) => n.textContent === ${JSON.stringify(name)})`, 12000);
  if (!listed) throw new Error('fixture card not listed: ' + name);
  await page.EV(`openRel(${JSON.stringify(relOf(name))})`);
}
async function collectPlayMp4(dir) {
  const out = [];
  (function walk(d) {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const it of list) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) walk(p);
      else if (/\.mp4$/.test(it.name)) out.push(p);
    }
  })(dir);
  return out;
}

const STUB_UNSUPPORTED = `(() => {
  const orig = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (type) {
    if (/hvc1|hev1|hvc2|hevc/i.test(String(type))) return '';
    return orig.apply(this, arguments);
  };
})();`;

const STUB_CAPABLE_SILENT = `(() => {
  const orig = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (type) {
    if (/hvc1|hev1|hvc2|hevc/i.test(String(type))) return 'probably';
    return orig.apply(this, arguments);
  };
  const mc = navigator.mediaCapabilities;
  if (mc && typeof mc.decodingInfo === 'function') {
    const origInfo = mc.decodingInfo.bind(mc);
    try {
      mc.decodingInfo = function (cfg) {
        if (cfg && cfg.video && /hvc1|hev1|hvc2|hevc/i.test(String(cfg.video.contentType))) {
          return Promise.resolve({ supported: true, smooth: true, powerEfficient: false });
        }
        return origInfo(cfg);
      };
    } catch (_) {}
  }
  const dw = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'videoWidth');
  const dh = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'videoHeight');
  const forcedOut = function (el) { return /[?&]force=1(?:&|$)/.test(String(el.currentSrc || el.src || '')); };
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: function () {
    try { return forcedOut(this) && dw && dw.get ? dw.get.call(this) : 0; } catch (_) { return 0; }
  } });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: function () {
    try { return forcedOut(this) && dh && dh.get ? dh.get.call(this) : 0; } catch (_) { return 0; }
  } });
  const origQ = HTMLVideoElement.prototype.getVideoPlaybackQuality;
  HTMLVideoElement.prototype.getVideoPlaybackQuality = function () {
    if (!forcedOut(this)) return { totalVideoFrames: 0, droppedVideoFrames: 0, corruptedVideoFrames: 0, creationTime: 0, droppedFrameCount: 0, totalFrameDelay: 0 };
    return origQ ? origQ.call(this) : { totalVideoFrames: 0, droppedVideoFrames: 0, corruptedVideoFrames: 0 };
  };
})();`;

let page = null, gpuPage = null;
try {
  startServer();
  if (!await waitServer()) throw new Error('temp server did not start; ' + outLog().slice(-500));
  page = await launchChrome(CDP_PORT, 'no-gpu', ['--disable-gpu', '--disable-accelerated-video-decode', '--disable-gpu-compositing']);

  /* ---- B1. preflight: first-time HEVC MKV on a browser without HEVC support ---- */
  console.log('--- B1. preflight: unsupported HEVC MKV -> forced picker -> H.264 ---');
  await page.reset(STUB_UNSUPPORTED);
  await openFixture(page, 'hevc.mkv');
  const picker = await page.waitFor(`(() => { const c = document.getElementById('vChoose'); return !!(c && c.classList.contains('show')); })()`, 8000);
  let st = await state(page);
  ok(picker && st.choose && /不支持这个文件的编码/.test(st.chooseWhy) && st.chooseUse === '使用转码',
    'preflight shows forced-transcode picker with codec reason', JSON.stringify({ picker, choose: st.choose, why: st.chooseWhy, use: st.chooseUse }));
  ok(st.hasVideo && !st.src && st.t === 0, 'preflight assigns no HEVC source before confirmation', JSON.stringify({ has: st.hasVideo, src: st.src, t: st.t }));
  await sleep(300);
  ok(countLog(/开始后台转封装:hevc\.mkv/g) === 0, 'preflight starts no normal HEVC remux task', outLog().slice(-200));
  await page.EV(`document.getElementById('vcUse').click()`);
  const forcedStarted = await waitLog((s) => /开始后台转封装:hevc\.mkv/.test(s), 8000);
  const forcedPlayed = await page.waitFor(`(() => { const v = document.querySelector('#vStage video'); return !!(v && /[?&]force=1(?:&|$)/.test(v.currentSrc || v.src || '') && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.4); })()`, 30000);
  await sleep(350);
  st = await state(page);
  ok(forcedStarted && forcedPlayed && st.vw > 0 && st.vh > 0 && !st.err && st.paused === false && st.frames > 0,
    'forced H.264 cache plays with real dimensions and decoded frames', JSON.stringify({ vw: st.vw, vh: st.vh, t: st.t, frames: st.frames, err: st.err }));
  ok(/[?&]force=1(?:&|$)/.test(st.src) && st.choose === false, 'final source carries force=1 and picker is closed', st.src);
  const logA = outLog();
  ok(countLog(/开始后台转封装:hevc\.mkv/g) === 1
    && /客户端报告这个编码解不了,强制重编码/.test(logA)
    && !/hevc\.mkv:\s*第 1 档/.test(logA) && !/hevc\.mkv:\s*第 2 档/.test(logA),
    'only one forced task started (no tier 0/1 HEVC remux for this MKV)', logA.split(/\r?\n/).filter((l) => l.includes('hevc.mkv')).slice(-5).join(' | '));

  /* ---- B2. runtime watchdog: preflight fooled, silent native HEVC playback ---- */
  console.log('--- B2. runtime watchdog: silent native HEVC -> single forced H.264 ---');
  await page.reset(STUB_CAPABLE_SILENT);
  await openFixture(page, 'hevc.mp4');
  let sawNative = null;
  for (let i = 0; i < 70; i++) {
    const cur = await state(page);
    if (cur.hasVideo && cur.src && !/[?&]force=1(?:&|$)/.test(cur.src) && !cur.choose) { sawNative = cur; if (cur.t > 0.2) break; }
    await sleep(70);
  }
  ok(!!sawNative && sawNative.vw === 0 && !sawNative.err,
    'preflight passes when capability is reported and native HEVC starts as silent audio-only', JSON.stringify(sawNative && { src: sawNative.src.slice(0, 60), t: sawNative.t, vw: sawNative.vw, err: sawNative.err }));
  const fallbackPlayed = await page.waitFor(`(() => { const v = document.querySelector('#vStage video'); return !!(v && /[?&]force=1(?:&|$)/.test(v.currentSrc || v.src || '') && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.5 && !v.paused); })()`, 30000);
  await sleep(350);
  st = await state(page);
  const logB1 = outLog();
  ok(fallbackPlayed && st.vw > 0 && st.vh > 0 && st.frames > 0 && !st.err,
    'silent native HEVC automatically switches to playable H.264', JSON.stringify({ vw: st.vw, vh: st.vh, t: st.t, frames: st.frames, src: st.src.slice(-40) }));
  ok(countLog(/开始后台转封装:hevc\.mp4/g) === 1 && /开始后台转封装:hevc\.mp4[^\r\n]*强制重编码/.test(logB1),
    'watchdog auto-started exactly one forced transcode task (no user click)', logB1.split(/\r?\n/).filter((l) => l.includes('hevc.mp4')).slice(-4).join(' | '));
  const tBefore = st.t;
  await sleep(1800);
  st = await state(page);
  ok(/[?&]force=1(?:&|$)/.test(st.src) && st.t > tBefore + 0.5 && countLog(/开始后台转封装:hevc\.mp4/g) === 1,
    'forced H.264 keeps playing and watchdog does not re-trigger', JSON.stringify({ before: tBefore, after: st.t, starts: countLog(/开始后台转封装:hevc\.mp4/g) }));

  /* ---- B3. H.264 native control: no false positive ---- */
  console.log('--- B3. H.264 native control ---');
  await page.reset(null);
  await openFixture(page, 'h264.mp4');
  const h264Played = await page.waitFor(`(() => { const v = document.querySelector('#vStage video'); return !!(v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.5 && v.getVideoPlaybackQuality().totalVideoFrames > 0); })()`, 12000);
  await sleep(2200);
  st = await state(page);
  ok(h264Played && st.vw > 0 && st.vh > 0 && st.frames > 0 && !st.err && !/[?&]force=1(?:&|$)/.test(st.src),
    'H.264 native playback keeps running normally after watchdog window', JSON.stringify({ vw: st.vw, t: st.t, frames: st.frames, src: st.src.slice(0, 50) }));
  ok(countLog(/开始后台转封装:h264\.mp4/g) === 0, 'H.264 control never triggers forced transcode', outLog().slice(-160));

  const errors1 = page.pageErrors.filter((e) => !/SecurityError|NotAllowedError/.test(e));
  ok(errors1.length === 0, 'no uncaught page exceptions in no-gpu scenarios', errors1.slice(0, 2).join(' | '));

  /* ---- B4. real HEVC-capable Chrome control (conditional on this machine) ---- */
  console.log('--- B4. real HEVC-capable Chrome control (conditional) ---');
  gpuPage = await launchChrome(GPU_CDP_PORT, 'default-gpu', []);
  const cap = await gpuPage.EV(`(() => { const v = document.createElement('video'); return v.canPlayType('video/mp4; codecs="hvc1.2.4.L120.90"'); })()`);
  if (!cap) {
    console.log('  SKIP: this headless Chrome does not decode HEVC even with default GPU flags');
  } else {
    await gpuPage.reset(null);
    const beforeStarts = countLog(/开始后台转封装:hevc\.mp4/g);
    await openFixture(gpuPage, 'hevc.mp4');
    const gpuPlayed = await gpuPage.waitFor(`(() => { const v = document.querySelector('#vStage video'); return !!(v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.4); })()`, 15000);
    await sleep(1600);
    let gs = await state(gpuPage);
    ok(gpuPlayed && gs.vw > 0 && gs.vh > 0 && gs.frames > 0 && !gs.err && !/[?&]force=1(?:&|$)/.test(gs.src),
      'HEVC-capable Chrome still plays native HEVC directly (probe true)', JSON.stringify({ vw: gs.vw, frames: gs.frames, src: gs.src.slice(0, 52), cap }));
    ok(countLog(/开始后台转封装:hevc\.mp4/g) === beforeStarts,
      'HEVC-capable browser starts no forced H.264 task', 'starts=' + countLog(/开始后台转封装:hevc\.mp4/g) + ' before=' + beforeStarts);
    const errors2 = gpuPage.pageErrors.filter((e) => !/SecurityError|NotAllowedError/.test(e));
    ok(errors2.length === 0, 'no uncaught page exceptions in GPU-capable control', errors2.slice(0, 2).join(' | '));
  }
  await gpuPage.close(); gpuPage = null;

  /* ---- B5. generated play cache outputs are all H.264 8-bit MP4 ---- */
  const mp4s = await collectPlayMp4(path.join(CACHE, '.thumbcache', 'play'));
  let allH264 = mp4s.length > 0;
  const codecs = [];
  for (const f of mp4s) {
    const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt', '-of', 'csv=p=0', f], { encoding: 'utf8' });
    const line = String(r.stdout || '').trim();
    codecs.push(line);
    if (!/^h264,yuv420p$/.test(line)) allH264 = false;
  }
  ok(allH264, 'B1/B2 forced outputs generated up to B5 are H.264 yuv420p (B6 later adds a normal HEVC remux cache)', JSON.stringify(codecs));

  /* ---- B6. D1: other client's normal HEVC job in flight + unsupported HEVC page ---- */
  console.log('--- B6. D1 cross-key: normal HEVC job running in another client + unsupported page ---');
  await page.reset(STUB_UNSUPPORTED);
  const busyRel = relOf('hevc-busy.mkv');
  const startedNormal = await api('POST', '/api/play/start?rel=' + encodeURIComponent(busyRel) + '&audio=0&retry=1');
  ok(startedNormal.status === 200 && startedNormal.json && startedNormal.json.converting === true,
    'other client started a normal (non-force) HEVC remux job', JSON.stringify({ status: startedNormal.status, json: startedNormal.json }).slice(0, 240));
  await openFixture(page, 'hevc-busy.mkv');
  const pickerBusy = await page.waitFor(`(() => { const c = document.getElementById('vChoose'); return !!(c && c.classList.contains('show')); })()`, 6000);
  st = await state(page);
  const normalStill = await api('GET', '/api/play/status?rel=' + encodeURIComponent(busyRel) + '&audio=0');
  ok(pickerBusy && st.choose && /不支持这个文件的编码/.test(st.chooseWhy) && st.chooseUse === '使用转码'
    && normalStill.json && normalStill.json.converting === true,
    'unsupported page still gets forced picker immediately while the other normal job is still converting', JSON.stringify({ picker: pickerBusy, use: st.chooseUse, normalConverting: normalStill.json && normalStill.json.converting }));
  await page.EV(`document.getElementById('vcUse').click()`);
  const bothStarted = await waitLog((s) => {
    const lines = s.split(/\r?\n/).filter((l) => /开始后台转封装:hevc-busy\.mkv/.test(l));
    return lines.length >= 2 && lines.some((l) => /强制重编码/.test(l));
  }, 12000);
  const busyPlayed = await page.waitFor(`(() => { const v = document.querySelector('#vStage video'); return !!(v && /[?&]force=1(?:&|$)/.test(v.currentSrc || v.src || '') && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.4 && !v.paused); })()`, 45000);
  await sleep(300);
  st = await state(page);
  ok(bothStarted && busyPlayed && /[?&]force=1(?:&|$)/.test(st.src) && st.vw > 0 && st.frames > 0 && !st.err,
    'force=1 start is not swallowed by the running normal job; forced H.264 plays after queue', JSON.stringify({ bothStarted, vw: st.vw, t: st.t, frames: st.frames, src: st.src.slice(-42) }));
  const busyLines = outLog().split(/\r?\n/).filter((l) => /开始后台转封装:hevc-busy\.mkv/.test(l));
  ok(busyLines.length === 2 && busyLines.filter((l) => /强制重编码/.test(l)).length === 1,
    'exactly one normal + one forced task were started for the busy fixture', busyLines.join(' | '));
} catch (e) {
  fail++;
  console.log('  XX  fatal: ' + ((e && e.stack) || e));
  console.log('--- server.out tail ---\n' + outLog().slice(-1800));
  console.log('--- server.err tail ---\n' + (() => { try { return fs.readFileSync(ERR_FILE, 'utf8').slice(-800); } catch (_) { return ''; } })());
} finally {
  try { if (page) await page.close(); } catch (_) {}
  try { if (gpuPage) await gpuPage.close(); } catch (_) {}
  try { if (server) server.kill(); } catch (_) {}
  await sleep(500);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
}
console.log(`\nRESULT playdecode: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
