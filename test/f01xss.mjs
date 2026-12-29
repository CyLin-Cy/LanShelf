/* F-01 (T-20261230-01): stored XSS regression for MKV CodecID labels.
   Part A: src/play-service.js playReason normalizes audioLabel/videoLabel:
           known labels stay unchanged; HTML/overlong raw CodecID falls back to a generic label.
   Part B: isolated server + headless Chrome: crafted MKV CodecID with HTML reaches
           /api/fileinfo, fillOpenLink renders #vLinkHint without injected nodes or script
           execution; normal H.264/H.265/AC-3/AAC labels still render as before.
   Usage: node test/f01xss.mjs
   Optional env: F01_PORT / F01_CDP_PORT / CHROME_PATH. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: node test/f01xss.mjs');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else {
    fail++;
    console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra).slice(0, 420)));
  }
};

/* ------------------------------------------------------------ Part A: play-service labels */
console.log('=== A. play-service playReason label normalization ===');
const { createPlayService } = require(path.join(ROOT, 'src', 'play-service.js'));
const AUDIO_LABELS = {
  mp4a: 'AAC', aac: 'AAC', 'ac-3': 'AC-3', ac3: 'AC-3', 'ec-3': 'E-AC-3',
  truehd: 'TrueHD', mlpa: 'TrueHD', flac: 'FLAC', opus: 'Opus', alac: 'ALAC', dtsh: 'DTS-HD',
  lpcm: 'PCM', 'pcm_s16le': 'PCM',
};
const VIDEO_LABELS = {
  avc1: 'H.264', avc3: 'H.264', hev1: 'H.265', hvc1: 'H.265', vp09: 'VP9', av01: 'AV1',
  ap4h: 'ProRes', mp4v: 'MPEG-4', 'vc-1': 'VC-1',
};
function reasonFor(video, audio) {
  const svc = createPlayService({
    mediaTracks: () => ({ video, audio, width: 1920, height: 1080, channels: 2, vprofile: '', subs: [], subCount: 0, audioCount: 1 }),
    isNativeVideoExt: () => false,
    rawPlayable: () => false,
    videoTrackOk: () => true,
    badAvcProfile: () => false,
    MP4_NATIVE_AUDIO: new Set(['mp4a', 'opus', '.mp3']),
    BITMAP_SUBS: new Set(),
    AUDIO_LABELS,
    VIDEO_LABELS,
  });
  return svc.playReason('/tmp/f01.mkv', { size: 1, mtimeMs: 1 });
}

{
  const r = reasonFor('avc1', 'mp4a');
  ok(r.videoLabel === 'H.264' && r.audioLabel === 'AAC', 'known labels unchanged: H.264 / AAC', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const r = reasonFor('hev1', 'ac-3');
  ok(r.videoLabel === 'H.265' && r.audioLabel === 'AC-3', 'known labels unchanged: H.265 / AC-3', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const r = reasonFor('av01', 'truehd');
  ok(r.videoLabel === 'AV1' && r.audioLabel === 'TrueHD', 'known labels unchanged: AV1 / TrueHD', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const evilVideo = '<img src=x onerror="window.__f01v=1">';
  const evilAudio = '<svg/onload="window.__f01a=1">';
  const r = reasonFor(evilVideo, evilAudio);
  ok(r.videoLabel === '未知' && r.audioLabel === '未知', 'HTML CodecID falls back to generic label', JSON.stringify([r.videoLabel, r.audioLabel]));
  ok(!/[<>"'`&]/.test(r.videoLabel + r.audioLabel), 'normalized labels contain no HTML metacharacters', r.videoLabel + r.audioLabel);
  ok(r.videoLabel.length <= 24 && r.audioLabel.length <= 24, 'normalized labels stay within length cap 24', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const r = reasonFor('A'.repeat(200), 'B'.repeat(200));
  ok(r.videoLabel === '未知' && r.audioLabel === '未知', 'overlong raw CodecID falls back to generic label', JSON.stringify([r.videoLabel.length, r.audioLabel.length]));
  ok(r.videoLabel.length <= 24 && r.audioLabel.length <= 24, 'overlong raw CodecID cannot exceed length cap', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const r = reasonFor('mycodec', 'myaudio');
  ok(r.videoLabel === 'MYCODEC' && r.audioLabel === 'MYAUDIO', 'short safe unknown codec still uppercases as before', JSON.stringify([r.videoLabel, r.audioLabel]));
}
{
  const r = reasonFor('__proto__', 'constructor');
  ok(typeof r.videoLabel === 'string' && typeof r.audioLabel === 'string'
    && !/[<>"'`&]/.test(r.videoLabel + r.audioLabel), 'prototype-key codec names stay safe strings', JSON.stringify([r.videoLabel, r.audioLabel]));
}

/* ------------------------------------------------------------ Part B: real server + browser */
console.log('=== B. real HTTP /api/fileinfo + headless Chrome fillOpenLink ===');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
if (!CHROME) { console.log('  XX  Chrome not found; set CHROME_PATH'); process.exit(1); }

function freePort(host) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, host, () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function idBytes(id) {
  const out = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v & 0xff);
  return Buffer.from(out);
}
function sizeBytes(n, forceLen) {
  let len = forceLen || (n < 0x7f ? 1 : (n < 0x3fff ? 2 : (n < 0x1fffff ? 3 : 4)));
  if (n < 0) {
    const b = Buffer.alloc(len, 0xff);
    b[0] = (0xff >> len) | (0x80 >> (len - 1));
    return b;
  }
  if (len === 1) return Buffer.from([0x80 | n]);
  const b = Buffer.alloc(len);
  b[0] = (0x80 >> (len - 1)) | Math.floor(n / Math.pow(256, len - 1));
  let rest = n;
  for (let i = len - 1; i >= 1; i--) { b[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return b;
}
function el(id, payload, forceLen) {
  return Buffer.concat([idBytes(id), sizeBytes(payload.length, forceLen), payload]);
}
function uint(v, len) {
  const b = Buffer.alloc(len || 4);
  let rest = v;
  for (let i = b.length - 1; i >= 0; i--) { b[i] = rest & 0xff; rest = Math.floor(rest / 256); }
  return b;
}
function seekEntry(targetId, pos) {
  return el(0x4dbb, Buffer.concat([el(0x53ab, idBytes(targetId)), el(0x53ac, uint(pos, 8))]));
}
function ebmlHeader() { return el(0x1a45dfa3, Buffer.alloc(20, 0x42)); }
function infoPayload() {
  return Buffer.concat([el(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), el(0x4489, uint(2000, 4))]);
}
function trackEntry(kind, codec, w, h) {
  const parts = [el(0x83, Buffer.from([kind])), el(0x86, Buffer.from(codec, 'utf8'))];
  if (kind === 1) parts.push(el(0xe0, Buffer.concat([el(0xb0, uint(w || 1920, 2)), el(0xba, uint(h || 1080, 2))])));
  if (kind === 2) parts.push(el(0xe1, Buffer.concat([el(0x9f, Buffer.from([6]))])));
  return el(0xae, Buffer.concat(parts));
}
function makeMkv(entries) {
  const ebml = ebmlHeader();
  const segId = idBytes(0x18538067);
  const segPayloadStart = ebml.length + segId.length + 8;
  const info = el(0x1549a966, infoPayload());
  const tracksEl = el(0x1654ae6b, Buffer.concat(entries));
  const mkSeek = (infoRel, tracksRel) => el(0x114d9b74, Buffer.concat([
    seekEntry(0x1549a966, infoRel), seekEntry(0x1654ae6b, tracksRel),
  ]));
  let seekHead = mkSeek(0, 0);
  const shLen = seekHead.length;
  const infoRel = shLen;
  const tracksRel = infoRel + info.length;
  seekHead = mkSeek(infoRel, tracksRel);
  const children = Buffer.concat([seekHead, info, tracksEl]);
  const file = Buffer.concat([ebml, segId, sizeBytes(children.length, 8), children]);
  return { file, segPayloadStart, infoPos: segPayloadStart + infoRel, tracksRel };
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-f01xss-'));
const media = path.join(tmpRoot, 'browse');
const data = path.join(tmpRoot, 'data');
const cache = path.join(tmpRoot, 'cache');
const logs = path.join(tmpRoot, 'logs');
const local = path.join(tmpRoot, 'localappdata');
for (const d of [media, data, cache, logs, local]) fs.mkdirSync(d, { recursive: true });

const EVIL_VIDEO = '<img src=x onerror="window.__f01v=1">';
const EVIL_AUDIO = '<svg/onload="window.__f01a=1">';
const NORMAL_AVC = makeMkv([trackEntry(1, 'V_MPEG4/ISO/AVC', 1920, 1080), trackEntry(2, 'A_AC3')]).file;
const NORMAL_HEVC = makeMkv([trackEntry(1, 'V_MPEGH/ISO/HEVC', 1920, 1080), trackEntry(2, 'A_AAC')]).file;
const EVIL_MKV = makeMkv([trackEntry(1, EVIL_VIDEO, 1920, 1080), trackEntry(2, EVIL_AUDIO)]).file;
const LONG_MKV = makeMkv([trackEntry(1, 'V_' + 'A'.repeat(200), 1920, 1080), trackEntry(2, 'A_' + 'B'.repeat(200))]).file;
fs.writeFileSync(path.join(media, 'normal-avc-ac3.mkv'), NORMAL_AVC);
fs.writeFileSync(path.join(media, 'normal-hevc-aac.mkv'), NORMAL_HEVC);
fs.writeFileSync(path.join(media, 'evil.mkv'), EVIL_MKV);
fs.writeFileSync(path.join(media, 'long-codec.mkv'), LONG_MKV);

function killTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGKILL');
  } catch (_) { /* ignore */ }
}

let PORT = 0, CDP_PORT = 0, BASE = '';
let server = null, chrome = null, ws = null, cmd = null, EV = null;

async function apiInfo(rel) {
  const r = await fetch(BASE + 'api/fileinfo?rel=' + encodeURIComponent(rel), {
    headers: { Referer: BASE, 'Sec-Fetch-Site': 'same-origin' },
  });
  let j = null;
  try { j = await r.json(); } catch (_) { /* ignore */ }
  return { status: r.status, j };
}

async function snapHint() {
  const raw = await EV(`(function(){
    var h = document.getElementById('vLinkHint');
    var l = document.getElementById('vLink');
    return JSON.stringify({
      text: h ? h.textContent : '',
      html: h ? h.innerHTML : '',
      children: h ? h.children.length : -1,
      nodes: h ? h.querySelectorAll('*').length : -1,
      tags: h ? h.querySelectorAll('img,script,svg,iframe,object,embed,video,audio').length : -1,
      linkHidden: l ? !!l.hidden : null,
      xv: Number(window.__f01v || 0),
      xa: Number(window.__f01a || 0)
    });
  })()`);
  return JSON.parse(raw);
}

try {
  PORT = Number(process.env.F01_PORT || 0) || await freePort('0.0.0.0');
  CDP_PORT = Number(process.env.F01_CDP_PORT || 0) || await freePort('127.0.0.1');
  BASE = `http://127.0.0.1:${PORT}/`;

  const outFd = fs.openSync(path.join(tmpRoot, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(tmpRoot, 'server.err.log'), 'a');
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: data, LANSHELF_CACHE: cache, LANSHELF_LOG_DIR: logs, LOCALAPPDATA: local,
      BROWSE_ROOT: media, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);

  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    try { up = (await fetch(BASE + 'api/config', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) { /* not ready */ }
  }
  if (!up) throw new Error('isolated server did not start on ' + BASE);
  ok(true, 'isolated server is up: ' + BASE);

  /* ---- B1: real /api/fileinfo label normalization ---- */
  const evil = await apiInfo('browse/evil.mkv');
  ok(evil.status === 200 && !!evil.j, 'evil MKV /api/fileinfo returns 200', evil.status);
  const CJ = evil.j || {};
  ok(CJ.videoLabel === '未知' && CJ.audioLabel === '未知', 'evil MKV labels normalized to generic text', JSON.stringify([CJ.videoLabel, CJ.audioLabel]));
  ok(typeof CJ.videoLabel === 'string' && typeof CJ.audioLabel === 'string'
    && !/[<>"'`&]/.test(CJ.videoLabel + CJ.audioLabel)
    && !/onerror|onload|script/i.test(CJ.videoLabel + CJ.audioLabel), 'evil MKV labels carry no HTML metacharacters or event syntax', JSON.stringify([CJ.videoLabel, CJ.audioLabel]));
  ok(CJ.videoLabel.length <= 24 && CJ.audioLabel.length <= 24, 'evil MKV labels respect length cap 24', JSON.stringify([CJ.videoLabel.length, CJ.audioLabel.length]));
  ok(CJ.videoBad === true && CJ.audioBad === true, 'evil MKV codecs still classified as unplayable', JSON.stringify([CJ.videoBad, CJ.audioBad]));

  const avc = await apiInfo('browse/normal-avc-ac3.mkv');
  ok(avc.status === 200 && avc.j && avc.j.videoLabel === 'H.264' && avc.j.audioLabel === 'AC-3', 'normal MKV labels unchanged: H.264 / AC-3', JSON.stringify(avc.j && [avc.j.videoLabel, avc.j.audioLabel]));
  const hevc = await apiInfo('browse/normal-hevc-aac.mkv');
  ok(hevc.status === 200 && hevc.j && hevc.j.videoLabel === 'H.265' && hevc.j.audioLabel === 'AAC', 'normal MKV labels unchanged: H.265 / AAC', JSON.stringify(hevc.j && [hevc.j.videoLabel, hevc.j.audioLabel]));

  const longCodec = await apiInfo('browse/long-codec.mkv');
  ok(longCodec.status === 200 && longCodec.j && longCodec.j.videoLabel === '未知' && longCodec.j.audioLabel === '未知', 'long raw CodecID falls back to generic label via HTTP', JSON.stringify(longCodec.j && [longCodec.j.videoLabel.length, longCodec.j.audioLabel.length]));

  /* ---- B2: headless Chrome ---- */
  const startChromeOnce = async (attempt) => {
    const profile = path.join(tmpRoot, 'chrome-profile-' + attempt);
    fs.mkdirSync(profile, { recursive: true });
    const errFd2 = fs.openSync(path.join(tmpRoot, 'chrome-' + attempt + '.err.log'), 'a');
    const p = spawn(CHROME, [
      '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu',
      '--hide-scrollbars', '--window-size=1280,900',
      '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', 'about:blank',
    ], { stdio: ['ignore', 'ignore', errFd2] });
    fs.closeSync(errFd2);
    let t = null;
    for (let i = 0; i < 100 && !t; i++) {
      await sleep(200);
      if ((p.exitCode !== null || p.signalCode !== null) && i >= 5) break;
      try {
        const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
        t = list.find((x) => x.type === 'page' && x.webSocketDebuggerUrl) || null;
      } catch (_) { /* not ready */ }
    }
    return { p, t };
  };
  let target = null;
  for (let attempt = 1; attempt <= 3 && !target; attempt++) {
    if (chrome) { killTree(chrome); chrome = null; await sleep(400); }
    if (attempt > 1) CDP_PORT = await freePort('127.0.0.1');
    const r = await startChromeOnce(attempt);
    chrome = r.p;
    target = r.t;
    if (!target) console.log('  [f01xss] Chrome debug page not ready, attempt ' + attempt + '/3, port ' + CDP_PORT);
  }
  if (!target) throw new Error('Chrome target not found');
  ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  let id = 0;
  const pend = new Map();
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  cmd = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const timer = setTimeout(() => {
      if (pend.has(i)) { pend.delete(i); rej(new Error('CDP timeout: ' + method)); }
    }, 20000);
    pend.set(i, (m) => { clearTimeout(timer); res(m); });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); }
    catch (e) { clearTimeout(timer); pend.delete(i); rej(e); }
  });
  EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP error: ' + r.error.message);
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('page exception: ' + String(t || d.exceptionDetails.text).slice(0, 400));
    }
    return d.result ? d.result.value : undefined;
  };
  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Page.navigate', { url: BASE });
  let pageReady = false;
  for (let i = 0; i < 100 && !pageReady; i++) {
    await sleep(200);
    try {
      pageReady = await EV('document.readyState === "complete" && typeof fillOpenLink === "function" && typeof esc === "function" && !!document.getElementById("vLinkHint")');
    } catch (_) { /* navigating */ }
  }
  if (!pageReady) throw new Error('page did not finish loading');
  ok(true, 'page loaded with fillOpenLink and #vLinkHint');

  /* B3: normal labels still render as before */
  await EV(`(function(){
    window.__f01v = 0; window.__f01a = 0;
    vLinkHasProduct = false;
    fillOpenLink('normal-avc-ac3.mkv', ${JSON.stringify(avc.j)});
    return true;
  })()`);
  await sleep(150);
  let s = await snapHint();
  ok(s.linkHidden === false && s.children === 1 && s.nodes === 1 && s.tags === 0, 'normal (no product): hint has one safe wrapper node', JSON.stringify({ children: s.children, nodes: s.nodes, tags: s.tags }));
  ok(s.text.indexOf('浏览器无法播放 AC-3 音轨') >= 0, 'normal (no product): AC-3 label text still shown', s.text);

  await EV(`(function(){
    window.__f01v = 0; window.__f01a = 0;
    vLinkHasProduct = true;
    fillOpenLink('normal-avc-ac3.mkv', { name: 'normal-avc-ac3.mkv', audioBad: true, videoBad: true, audioLabel: 'AC-3', videoLabel: 'H.264' });
    return true;
  })()`);
  await sleep(150);
  s = await snapHint();
  ok(s.linkHidden === false && s.children === 2 && s.nodes === 2 && s.tags === 0, 'normal (product): hint has wrapper + loss extra only', JSON.stringify({ children: s.children, nodes: s.nodes, tags: s.tags }));
  ok(s.text.indexOf('H.264') >= 0 && s.text.indexOf('AC-3') >= 0 && s.text.indexOf('已有损耗') >= 0, 'normal (product): H.264/AC-3 labels and loss copy still shown', s.text);

  /* B4: raw malicious labels passed straight to fillOpenLink (frontend defense) */
  await EV(`(function(){
    window.__f01v = 0; window.__f01a = 0;
    vLinkHasProduct = false;
    fillOpenLink('evil.mkv', { name: 'evil.mkv', audioBad: true, videoBad: true,
      audioLabel: '<img src=x onerror="window.__f01a=1">',
      videoLabel: '<script>window.__f01v=1</script>' });
    return true;
  })()`);
  await sleep(300);
  s = await snapHint();
  ok(s.tags === 0 && s.children === 1 && s.nodes === 1, 'raw malicious labels: no img/script/event nodes in #vLinkHint', JSON.stringify({ tags: s.tags, children: s.children, nodes: s.nodes }));
  ok(s.xv === 0 && s.xa === 0, 'raw malicious labels: no script or event handler executed', JSON.stringify({ xv: s.xv, xa: s.xa }));
  ok(s.html.indexOf('&lt;img') >= 0 && s.html.indexOf('&lt;script') >= 0 && !/<img|<script/i.test(s.html), 'raw malicious labels: rendered as escaped text only', s.html.slice(0, 260));
  ok(s.text.indexOf('<img') >= 0 && s.text.indexOf('<script') >= 0, 'raw malicious labels: textContent keeps literal payload visible', s.text.slice(0, 220));

  /* B5: server-normalized /api/fileinfo labels rendered through fillOpenLink (end to end) */
  await EV(`(function(){
    window.__f01v = 0; window.__f01a = 0;
    vLinkHasProduct = true;
    fillOpenLink('evil.mkv', ${JSON.stringify(CJ)});
    return true;
  })()`);
  await sleep(300);
  s = await snapHint();
  ok(s.tags === 0 && s.children === 2 && s.nodes === 2, 'server-normalized evil info: hint has two plain divs and no injected nodes', JSON.stringify({ tags: s.tags, children: s.children, nodes: s.nodes }));
  ok(s.xv === 0 && s.xa === 0, 'server-normalized evil info: no script or event handler executed', JSON.stringify({ xv: s.xv, xa: s.xa }));
  ok(s.text.indexOf('未知') >= 0 && s.text.indexOf('已有损耗') >= 0, 'server-normalized evil info: generic labels + loss copy shown', s.text.slice(0, 260));
  ok(!/<img|<svg|<script|onerror|onload/i.test(s.html), 'server-normalized evil info: raw payload never reaches #vLinkHint', s.html.slice(0, 260));

  console.log('\nf01xss: ' + pass + ' 通过 / ' + fail + ' 失败');
  if (fail) process.exitCode = 1;
} catch (e) {
  fail++;
  console.log('  XX  suite error: ' + ((e && e.stack) || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) { /* ignore */ }
  killTree(chrome);
  killTree(server);
  await sleep(300);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* ignore */ }
}
