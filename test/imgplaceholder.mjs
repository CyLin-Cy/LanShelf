/* 图片占位彩色内联 SVG 回归 (2026-12-24, T-20261224-01).

   钉住定轨方案 "彩色内联 SVG 照片相框":
   - public/index.html 只有一份 IMG_PLACEHOLDER_SVG, iconHtml 与 iconSpan('image') 共用;
     其他字符保持原行为, 全文件无图片占位 Emoji U+1F5BC.
   - 五处运行时路径: 列表图片 onerror, 手机 thumbBox 无背景图, 网格图片原图分支 onerror,
     网格图片缩略图分支 onerror, 文件夹封面失败链路.
   - 正常图片不出现占位; 文件夹 / 视频 / 音频 / 其他文件图标不变.
   - 1278 / 2560 桌面三档网格与列表, 390 手机网格与列表的布局与居中;
     浅色 / 深色截图落到 docs/work/T-20261224-01/shots/.

   自起临时服务 + 临时数据 + headless Chrome; 不碰真实 8787, config/ 与 logs/.
   用法: node test/imgplaceholder.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/imgplaceholder.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.IPORT || 8957);
const CDP_PORT = Number(process.env.IMG_CDP_PORT || 9397);
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = path.join(ROOT, 'docs', 'work', 'T-20261224-01', 'shots');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EMOJI = String.fromCodePoint(0x1F5BC);
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; PJD110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= tol;

/* ---------------- 夹具图片: 纯 Node 生成一张有效 PNG, 不依赖 sharp ---------------- */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * stride + 1 + x * 3;
      raw[o] = Math.round(30 + 190 * x / w);
      raw[o + 1] = Math.round(90 + 110 * y / h);
      raw[o + 2] = Math.round(210 - 130 * x / w);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------- 静态定轨断言 ---------------- */
const HTML_PATH = path.join(ROOT, 'public', 'index.html');
const CSS_PATH = path.join(ROOT, 'public', 'app.css');
const htmlSrc = fs.readFileSync(HTML_PATH, 'utf8');
const cssSrc = fs.readFileSync(CSS_PATH, 'utf8');

const SVG_PARTS = [
  '<rect x="2" y="5" width="44" height="38" rx="5.5" fill="#fff7e6" stroke="#d8c59d" stroke-width="1.4"/>',
  '<rect x="5.5" y="8.5" width="37" height="25.5" rx="3" fill="#69c9ff"/>',
  '<circle cx="34" cy="15.5" r="4.2" fill="#ffd34f"/>',
  '<circle cx="33.2" cy="14.7" r="2.6" fill="#ffe58c" opacity=".85"/>',
  '<path d="M7 31 L16 18 L24.5 25.5 L30.5 21 L41 31 L41 33.5 L7 33.5 Z" fill="#5b7fe3"/>',
  '<path d="M7 33.5 C11 28.5 16 29 21.5 33.5 L7 33.5 Z" fill="#49bd72"/>',
  '<path d="M21 33.5 C27 28 34 27.5 41 31 L41 33.5 L21 33.5 Z" fill="#3eaa6a"/>',
  '<rect x="18.5" y="38" width="11" height="1.8" rx=".9" fill="#d8c59d" opacity=".75"/>',
];
const EXPECTED_SVG = '<svg class="ico-img" viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
  + SVG_PARTS.join('') + '</svg>';

console.log('== 1. 静态源码与定轨 SVG ==');
ok(!htmlSrc.includes(EMOJI), 'public/index.html 不含图片占位 Emoji U+1F5BC');
ok((htmlSrc.match(/const IMG_PLACEHOLDER_SVG = /g) || []).length === 1, 'IMG_PLACEHOLDER_SVG 常量只定义一次');
ok((htmlSrc.match(/<svg class="ico-img"/g) || []).length === 1, 'public/index.html 只有一份内联 SVG 图形定义');
const mSvg = htmlSrc.match(/const IMG_PLACEHOLDER_SVG = '([^']*)';/);
const svgConst = mSvg ? mSvg[1] : '';
ok(svgConst === EXPECTED_SVG, 'IMG_PLACEHOLDER_SVG 与定轨最终 SVG 逐字一致');
ok(SVG_PARTS.every((p) => svgConst.includes(p)), '外框/内画面/太阳/高光/远山/近景/底部短线 8 个图元全部存在');
ok(!/currentColor|--fg2|var\(|url\(|https?:|xlink|href=|<image|<foreignObject/i.test(svgConst),
  'SVG 固定彩色填充, 无 currentColor/--fg2/外部引用');
ok((htmlSrc.match(/iconSpan\('image'\)/g) || []).length === 4,
  '四处 DOM 出口均使用 iconSpan(image): 列表 onerror, 原图 onerror, 缩略图 onerror, coverFallback');
ok((htmlSrc.match(/iconHtml\('image'\)/g) || []).length === 1, 'thumbBox 模板路径使用 iconHtml(image)');
ok(!/createTextNode\('[^']*'\)/.test(htmlSrc.slice(htmlSrc.indexOf('function listImageThumb'), htmlSrc.indexOf('function cardImageThumb'))),
  '列表图片 onerror 不再替换为文本节点');
ok(cssSrc.includes('.ico-img{display:block;width:1em;height:1em;flex:0 0 auto}'),
  'app.css 新增 .ico-img: display block, 1em x 1em, flex 0 0 auto');
ok((cssSrc.match(/\.ico-img\{/g) || []).length === 1, '.ico-img 规则只有一条');
const cssRule = (cssSrc.match(/\.ico-img\{[^}]*\}/) || [''])[0];
ok(!/currentColor|--fg2|background|border/.test(cssRule), '.ico-img 不叠加 currentColor/--fg2/背景/边框');
ok(htmlSrc.includes("s.innerHTML = iconHtml(ch)") && htmlSrc.includes("s.textContent = ch"),
  'iconSpan: image 走 SVG, 其他字符保持 textContent 原行为');
ok(htmlSrc.includes('const iconHtml = (ch) => (ch === \'image\' ? IMG_PLACEHOLDER_SVG : esc(ch));'),
  'iconHtml: image 返回统一 SVG, 其他字符原样转义返回');

if (!CHROME) process.exit(1);
fs.mkdirSync(SHOTS, { recursive: true });

/* ---------------- 临时数据与服务 ---------------- */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-imgph-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const filesDir = path.join(tmpRoot, 'files', '数据');
for (const d of [dataDir, cacheDir, logDir, filesDir,
  path.join(filesDir, 'sub_empty'), path.join(filesDir, 'sub_badcover')]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(filesDir, 'sub_badcover', 'cover.jpg'), 'this is not a jpeg');
fs.writeFileSync(path.join(filesDir, '坏图.jpg'), 'this is not a jpeg either');
fs.writeFileSync(path.join(filesDir, '好图.png'), makePng(160, 120));
fs.writeFileSync(path.join(filesDir, '片子.mp4'), 'not a video');
fs.writeFileSync(path.join(filesDir, '歌曲.mp3'), 'not audio');
fs.writeFileSync(path.join(filesDir, '说明.txt'), 'hello');
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: [{ name: '数据', path: filesDir }], overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-imgph-c-'));

let server = null, chrome = null, ws = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: logDir, LOCALAPPDATA: path.join(tmpRoot, 'localappdata'),
      SHARP_DISABLE: '1',
    }),
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { up = (await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) {}
  }
  if (!up) throw new Error('服务没起来');

  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1',
    '--hide-scrollbars', '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  const errors = [];
  const netReq = [];
  const netRes = [];
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errors.push(String((d.exception && d.exception.description) || d.text || ''));
    }
    if (m.method === 'Network.requestWillBeSent') {
      netReq.push({ url: m.params.request.url, type: m.params.type || '' });
    }
    if (m.method === 'Network.responseReceived') {
      netRes.push({ url: m.params.response.url, status: m.params.response.status });
    }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) {
      const t = d.exceptionDetails.exception && d.exceptionDetails.exception.description;
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 300));
    }
    return d.result ? d.result.value : undefined;
  };
  const view = (w, h, mobile, dpr) => cmd('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: dpr || 1, mobile: !!mobile });
  const setUA = (ua, platform) => cmd('Emulation.setUserAgentOverride', { userAgent: ua, platform: platform || '' });
  const waitFor = async (expr, timeout, step) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (timeout || 10000)) {
      try { if (await EV(expr)) return true; } catch (_) {}
      await sleep(step || 120);
    }
    return false;
  };
  const shot = async (name) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    const b64 = (r.result || {}).data || '';
    if (!b64) throw new Error('截图无数据: ' + name);
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(path.join(SHOTS, name), buf);
    return buf;
  };

  /* 页面内通用助手: 按名称找卡片/列表行, 以及封面回退链的 DOM 变化记录. */
  const INJECT = [
    '(() => {',
    '  window.__cardByName = function(name) {',
    '    var all = document.querySelectorAll("#vgridcards .card");',
    '    for (var i = 0; i < all.length; i++) {',
    '      var n = all[i].querySelector(".name");',
    '      if (n && n.textContent.trim() === name) return all[i];',
    '    }',
    '    return null;',
    '  };',
    '  window.__rowByName = function(name) {',
    '    var all = document.querySelectorAll("#vlistrows .li");',
    '    for (var i = 0; i < all.length; i++) {',
    '      var n = all[i].querySelector(".nmtxt");',
    '      var t = n ? n.textContent.replace(/^\\uD83D\\uDCC1\\s+/, "").trim() : "";',
    '      if (t === name) return all[i];',
    '    }',
    '    return null;',
    '  };',
    '  window.__mutSeq = [];',
    '  window.__mutLast = "";',
    '  window.__mutObs = null;',
    '  window.__mutStart = function(name) {',
    '    window.__mutStop();',
    '    window.__mutSeq = []; window.__mutLast = "";',
    '    var snap = function() {',
    '      var all = document.querySelectorAll("#vgridcards .card, #vlistrows .li");',
    '      var card = null;',
    '      for (var i = 0; i < all.length; i++) {',
    '        var n = all[i].querySelector(".name, .nmtxt");',
    '        var t = n ? n.textContent.replace(/^\\uD83D\\uDCC1\\s+/, "").trim() : "";',
    '        if (t === name) { card = all[i]; break; }',
    '      }',
    '      if (!card) return;',
    '      var th = card.querySelector(".thumb, .mini");',
    '      if (!th) return;',
    '      var kids = [];',
    '      for (var j = 0; j < th.children.length; j++) {',
    '        var k = th.children[j];',
    '        if (k.classList.contains("tag") || k.classList.contains("badge")) continue;',
    '        var d = k.tagName;',
    '        if (k.classList.contains("ico")) d += ".ico" + (k.querySelector("svg.ico-img") ? ":svg" : ":" + k.textContent);',
    '        if (k.tagName === "IMG") {',
    '          var src = k.getAttribute("src") || "";',
    '          d += ":" + (src.indexOf("/api/thumb") === 0 ? "thumb" : (src.indexOf("/file") === 0 ? "file" : "other"));',
    '        }',
    '        kids.push(d);',
    '      }',
    '      var sig = kids.join("|");',
    '      if (sig && sig !== window.__mutLast) { window.__mutLast = sig; window.__mutSeq.push(sig); }',
    '    };',
    '    window.__mutObs = new MutationObserver(snap);',
    '    window.__mutObs.observe(document.documentElement, { childList: true, subtree: true });',
    '    snap();',
    '  };',
    '  window.__mutStop = function() { if (window.__mutObs) { window.__mutObs.disconnect(); window.__mutObs = null; } };',
    '})();',
  ].join('\n');

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });

  const enterRoot = async () => {
    const clicked = await waitFor('!!(window.__cardByName && (window.__cardByName("数据") || window.__rowByName("数据")))', 10000, 150);
    if (!clicked) throw new Error('根文件夹卡片没出现');
    await EV('(window.__cardByName("数据") || window.__rowByName("数据")).click(); true');
    const entered = await waitFor('!!(window.__cardByName && (window.__cardByName("坏图.jpg") || window.__rowByName("坏图.jpg")))', 10000, 150);
    if (!entered) throw new Error('根目录内容没渲染出来');
  };

  const gridProbe = (name) => `(function(){
    var card = window.__cardByName(${JSON.stringify(name)});
    if (!card) return { none: 1 };
    var th = card.querySelector('.thumb');
    var ico = th.querySelector('.ico');
    var svg = th.querySelector('svg.ico-img');
    var img = th.querySelector('img');
    var cr = card.getBoundingClientRect(), tr = th.getBoundingClientRect();
    var ir = ico ? ico.getBoundingClientRect() : null;
    var sr = svg ? svg.getBoundingClientRect() : null;
    var ics = ico ? getComputedStyle(ico) : null;
    var scs = svg ? getComputedStyle(svg) : null;
    var shapes = [];
    if (svg) {
      for (var i = 0; i < svg.children.length; i++) {
        var c = svg.children[i], cs = getComputedStyle(c);
        shapes.push({
          tag: c.tagName, fill: cs.fill, stroke: cs.stroke, sw: cs.strokeWidth, opacity: cs.opacity,
          x: c.getAttribute('x'), y: c.getAttribute('y'), w: c.getAttribute('width'), h: c.getAttribute('height'),
          rx: c.getAttribute('rx'), cx: c.getAttribute('cx'), cy: c.getAttribute('cy'), r: c.getAttribute('r'),
          d: c.getAttribute('d'), swAttr: c.getAttribute('stroke-width'), opAttr: c.getAttribute('opacity')
        });
      }
    }
    var media = th.querySelectorAll('img, video, audio').length;
    return {
      card: { w: cr.width, h: cr.height, left: cr.left, top: cr.top },
      thumb: { w: tr.width, h: tr.height, left: tr.left, top: tr.top, cx: tr.left + tr.width / 2, cy: tr.top + tr.height / 2 },
      ico: ico ? { tag: ico.tagName, cls: ico.className, text: ico.textContent, fs: ics.fontSize, opacity: ics.opacity, w: ir.width, h: ir.height, cx: ir.left + ir.width / 2, cy: ir.top + ir.height / 2 } : null,
      svg: svg ? { viewBox: svg.getAttribute('viewBox'), ariaHidden: svg.getAttribute('aria-hidden'), focusable: svg.getAttribute('focusable'), display: scs.display, w: sr.width, h: sr.height, cx: sr.left + sr.width / 2, cy: sr.top + sr.height / 2, childCount: svg.children.length, outer: svg.outerHTML } : null,
      shapes: shapes,
      img: img ? { complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, src: img.getAttribute('src'), dataThumb: img.hasAttribute('data-thumb'), dataCard: img.hasAttribute('data-card') } : null,
      bg: th.style.backgroundImage || '',
      media: media,
      hasEmoji: card.innerHTML.indexOf(String.fromCodePoint(0x1F5BC)) >= 0,
      kids: Array.prototype.map.call(th.children, function(k) { return k.tagName + '.' + k.className; }),
      thOverflow: th.scrollWidth - th.clientWidth
    };
  })()`;

  const listProbe = (name) => `(function(){
    var row = window.__rowByName(${JSON.stringify(name)});
    if (!row) return { none: 1 };
    var mini = row.querySelector('.mini');
    var ico = mini ? mini.querySelector('.ico') : null;
    var svg = mini ? mini.querySelector('svg.ico-img') : null;
    var img = mini ? mini.querySelector('img') : null;
    var rr = row.getBoundingClientRect(), mr = mini.getBoundingClientRect();
    var ir = ico ? ico.getBoundingClientRect() : null;
    var sr = svg ? svg.getBoundingClientRect() : null;
    var ics = ico ? getComputedStyle(ico) : null;
    var scs = svg ? getComputedStyle(svg) : null;
    return {
      row: { w: rr.width, h: rr.height, top: rr.top, bottom: rr.bottom },
      mini: { w: mr.width, h: mr.height, left: mr.left, top: mr.top, cx: mr.left + mr.width / 2, cy: mr.top + mr.height / 2 },
      ico: ico ? { tag: ico.tagName, cls: ico.className, text: ico.textContent, fs: ics.fontSize, w: ir.width, h: ir.height, cx: ir.left + ir.width / 2, cy: ir.top + ir.height / 2 } : null,
      svg: svg ? { w: sr.width, h: sr.height, cx: sr.left + sr.width / 2, cy: sr.top + sr.height / 2, display: scs.display, viewBox: svg.getAttribute('viewBox') } : null,
      img: img ? { complete: img.complete, naturalWidth: img.naturalWidth, src: img.getAttribute('src') } : null,
      media: mini ? mini.querySelectorAll('img, video, audio').length : 0,
      bg: mini.style.backgroundImage || '',
      hasEmoji: row.innerHTML.indexOf(String.fromCodePoint(0x1F5BC)) >= 0,
      miniKids: mini ? Array.prototype.map.call(mini.children, function(k) { return k.tagName + '.' + k.className; }) : []
    };
  })()`;

  const checkSvgShape = (svg, shapes, label) => {
    ok(svg && svg.viewBox === '0 0 48 48' && svg.ariaHidden === 'true' && svg.focusable === 'false',
      label + ': svg.ico-img viewBox 0 0 48 48, aria-hidden=true, focusable=false',
      svg && JSON.stringify({ vb: svg.viewBox, ah: svg.ariaHidden, fo: svg.focusable }));
    ok(svg && svg.childCount === 8 && shapes.length === 8, label + ': SVG 含 8 个图元', shapes.length);
    if (!svg || shapes.length !== 8) return;
    ok(svg.display === 'block', label + ': .ico-img computed display block', svg.display);
    ok(!/currentColor|--fg2|var\(|url\(|xlink|href=|<image/i.test(svg.outer), label + ': 运行时 SVG 无 currentColor/--fg2/外部引用');
    const [r1, r2, c1, c2, p1, p2, p3, r3] = shapes;
    ok(r1.tag === 'rect' && r1.x === '2' && r1.y === '5' && r1.w === '44' && r1.h === '38' && r1.rx === '5.5'
      && r1.fill === 'rgb(255, 247, 230)' && r1.stroke === 'rgb(216, 197, 157)' && r1.sw === '1.4px',
      label + ': 外框 2/5/44/38 r5.5 奶油底 #fff7e6 描边 #d8c59d 1.4',
      JSON.stringify(r1));
    ok(r2.tag === 'rect' && r2.x === '5.5' && r2.y === '8.5' && r2.w === '37' && r2.h === '25.5' && r2.rx === '3' && r2.fill === 'rgb(105, 201, 255)',
      label + ': 内画面 5.5/8.5/37/25.5 r3 蓝天 #69c9ff', JSON.stringify(r2));
    ok(c1.tag === 'circle' && c1.cx === '34' && c1.cy === '15.5' && c1.r === '4.2' && c1.fill === 'rgb(255, 211, 79)',
      label + ': 太阳 cx34 cy15.5 r4.2 #ffd34f', JSON.stringify(c1));
    ok(c2.tag === 'circle' && c2.cx === '33.2' && c2.cy === '14.7' && c2.r === '2.6' && c2.fill === 'rgb(255, 229, 140)' && c2.opacity === '0.85',
      label + ': 高光 cx33.2 cy14.7 r2.6 #ffe58c opacity .85', JSON.stringify(c2));
    ok(p1.tag === 'path' && p1.d === 'M7 31 L16 18 L24.5 25.5 L30.5 21 L41 31 L41 33.5 L7 33.5 Z' && p1.fill === 'rgb(91, 127, 227)',
      label + ': 远山路径与 #5b7fe3', JSON.stringify(p1));
    ok(p2.tag === 'path' && p2.d === 'M7 33.5 C11 28.5 16 29 21.5 33.5 L7 33.5 Z' && p2.fill === 'rgb(73, 189, 114)',
      label + ': 近景绿山左半 #49bd72', JSON.stringify(p2));
    ok(p3.tag === 'path' && p3.d === 'M21 33.5 C27 28 34 27.5 41 31 L41 33.5 L21 33.5 Z' && p3.fill === 'rgb(62, 170, 106)',
      label + ': 近景绿山右半 #3eaa6a', JSON.stringify(p3));
    ok(r3.tag === 'rect' && r3.x === '18.5' && r3.y === '38' && r3.w === '11' && r3.h === '1.8' && r3.rx === '.9' && r3.fill === 'rgb(216, 197, 157)' && r3.opacity === '0.75',
      label + ': 相框底部短线 18.5/38/11/1.8 r.9 #d8c59d opacity .75', JSON.stringify(r3));
  };

  /* ---------------- 首次进入: 桌面网格, 缩略图分支 ---------------- */
  await view(1278, 900, false, 1);
  await setUA(DESKTOP_UA, 'Win32');
  await cmd('Page.navigate', { url: BASE });
  ok(await waitFor('!!document.querySelector("#vgridcards .card")', 10000, 150), '首页根卡片渲染完成');

  console.log('\n== 2. 运行时统一出口 iconHtml / iconSpan / thumbBox ==');
  const unit = await EV(`(function(){
    var a = iconSpan('image'), b = iconSpan('image'), c = iconSpan('🎬');
    var svgA = a.querySelector('svg.ico-img');
    return {
      tag: a.tagName, cls: a.className, text: a.textContent,
      svgCount: a.querySelectorAll('svg.ico-img').length, htmlEq: !!svgA && svgA.outerHTML === a.innerHTML,
      independent: a !== b && svgA !== b.querySelector('svg.ico-img'),
      otherTag: c.tagName, otherCls: c.className, otherText: c.textContent, otherSvg: c.querySelectorAll('svg').length,
      htmlImage: iconHtml('image') === IMG_PLACEHOLDER_SVG,
      htmlVideo: iconHtml('🎬') === '🎬', htmlDir: iconHtml('📁') === '📁',
      htmlAudio: iconHtml('🎵') === '🎵', htmlDoc: iconHtml('📄') === '📄',
      htmlOther: iconHtml('<b>') === '&lt;b&gt;',
      constEq: IMG_PLACEHOLDER_SVG === ${JSON.stringify(EXPECTED_SVG)},
      desktopNoImg: THUMB_NO_IMG === false
    };
  })()`);
  ok(unit.tag === 'SPAN' && unit.cls === 'ico' && unit.svgCount === 1 && unit.htmlEq, 'iconSpan(image) 生成 span.ico 且内部为统一 SVG', JSON.stringify(unit));
  ok(unit.text === '' && unit.otherText === '🎬' && unit.otherTag === 'SPAN' && unit.otherCls === 'ico' && unit.otherSvg === 0,
    'iconSpan: 图片无文本, 其他字符仍为原文本节点', JSON.stringify(unit));
  ok(unit.independent, 'iconSpan(image) 每次返回独立 DOM 与独立 SVG 节点');
  ok(unit.htmlImage && unit.htmlVideo && unit.htmlDir && unit.htmlAudio && unit.htmlDoc && unit.htmlOther && unit.constEq,
    'iconHtml: image 返回统一 SVG, 其他字符保持原样并转义', JSON.stringify(unit));

  const tb = await EV(`(function(){
    var orig = window.thumbBgUrl;
    var out = {};
    try {
      window.thumbBgUrl = function() { return ''; };
      var a = thumbBox({ dir: false, kind: 'image', rel: 'x.jpg' }, 480);
      var b = thumbBox({ dir: false, kind: 'video', rel: 'x.mp4' }, 480);
      var c = thumbBox({ dir: true, rel: 'sub' }, 480);
      var d = thumbBox({ dir: false, kind: 'other', rel: 'x.bin' }, 480);
      out.imgAttrs = a.attrs; out.imgHtml = a.html;
      out.videoHtml = b.html; out.dirHtml = c.html; out.otherHtml = d.html;
      var box = document.createElement('div'); box.innerHTML = a.html;
      var ico = box.firstElementChild, svg = ico ? ico.querySelector('svg.ico-img') : null;
      out.parsed = ico ? { tag: ico.tagName, cls: ico.className, svg: !!svg, svgHtmlEq: svg ? svg.outerHTML === ico.innerHTML : false, text: ico.textContent } : null;
    } finally { window.thumbBgUrl = orig; }
    var real = thumbBox({ dir: false, kind: 'image', rel: 'x.jpg' }, 480);
    out.realAttrs = real.attrs; out.realHtml = real.html;
    return out;
  })()`);
  ok(tb.imgAttrs === '' && tb.imgHtml.includes('class="ico-img"') && !tb.imgHtml.includes(EMOJI),
    'thumbBox 无背景图图片分支输出内联 SVG 占位', tb.imgHtml.slice(0, 120));
  ok(tb.parsed && tb.parsed.tag === 'SPAN' && tb.parsed.cls === 'ico' && tb.parsed.svg && tb.parsed.svgHtmlEq && tb.parsed.text === '',
    'thumbBox 输出可解析为 span.ico > svg.ico-img, 无文本占位', JSON.stringify(tb.parsed));
  ok(tb.videoHtml === '<span class="ico">🎬</span>', 'thumbBox 视频无背景图仍为 🎬', tb.videoHtml);
  ok(tb.dirHtml === '<span class="ico" data-lazycover="1">📁</span>', 'thumbBox 文件夹仍为 📁 + data-lazycover', tb.dirHtml);
  ok(tb.otherHtml === '<span class="ico">📄</span>', 'thumbBox 其他类型仍为 📄', tb.otherHtml);
  ok(tb.realAttrs.includes('data-thumbbg="1"') && tb.realHtml === '', 'thumbBox 有背景图时仍只给属性不给子元素', tb.realAttrs);

  const tpl = await EV(`(function(){
    var e = { rel: '坏图.jpg', kind: 'image', size: 10 };
    var orig = state.cfg.thumbs.source;
    var out = {};
    try {
      state.cfg.thumbs.source = 'thumb';
      out.thumb = cardImageThumb(e, 300);
      state.cfg.thumbs.source = 'original';
      out.orig = cardImageThumb(e, 300);
    } finally { state.cfg.thumbs.source = orig; }
    out.list = listImageThumb('坏图.jpg', 96);
    out.cover = coverFallback.toString();
    return out;
  })()`);
  ok(tpl.thumb.includes('data-thumb="1"') && tpl.thumb.includes('onerror="this.replaceWith(iconSpan(\'image\'))"'),
    'cardImageThumb 缩略图分支 onerror 走 iconSpan(image)', tpl.thumb);
  ok(tpl.orig.includes('src="/file?rel=') && tpl.orig.includes('onerror="this.replaceWith(iconSpan(\'image\'))"'),
    'cardImageThumb 原图分支 onerror 走 iconSpan(image)', tpl.orig);
  ok(tpl.list.includes('onerror="this.replaceWith(iconSpan(\'image\'))"') && !tpl.list.includes('createTextNode'),
    'listImageThumb onerror 走 iconSpan(image)', tpl.list);
  ok(!tpl.cover.includes(EMOJI) && tpl.cover.includes("iconSpan('image')") && tpl.cover.includes("fetch('/api/dims?rel='"),
    'coverFallback 源码使用 iconSpan(image), 仍先问 /api/dims', tpl.cover.slice(0, 120));

  console.log('\n== 3. 桌面网格: 缩略图分支 onerror / 封面回退链 / 正常图片 / 非图片图标 ==');
  await EV('window.__mutStart("sub_badcover"); true');
  const reqMark1 = netReq.length;
  await enterRoot();
  ok(await waitFor('(function(){var c=window.__cardByName("坏图.jpg"); return !!(c && c.querySelector(".thumb svg.ico-img"));})()', 12000, 150),
    '坏图.jpg 缩略图失败后替换为 .ico > .ico-img');
  ok(await waitFor('(function(){var c=window.__cardByName("片子.mp4"); var i=c&&c.querySelector(".thumb .ico"); return !!(i && i.textContent==="🎬");})()', 12000, 150),
    '片子.mp4 视频缩略失败后仍为 🎬');
  ok(await waitFor('(function(){var c=window.__cardByName("好图.png"); var i=c&&c.querySelector(".thumb img"); return !!(i && i.complete && i.naturalWidth>0);})()', 15000, 200),
    '好图.png 正常缩略图加载成功');
  ok(await waitFor('(function(){var c=window.__cardByName("sub_badcover"); return !!(c && c.querySelector(".thumb svg.ico-img") && !c.querySelector(".thumb img"));})()', 15000, 200),
    'sub_badcover 封面失败链路最终落到 .ico-img');
  ok(await waitFor('(window.__mutSeq || []).join(">").indexOf("IMG:thumb>SPAN.ico:svg>IMG:file>SPAN.ico:svg") >= 0', 5000, 150),
    'coverFallback 顺序: 缩略图失败 -> dims 占位 SVG -> 试原图 -> 原图失败最终 SVG');
  const mutSeq = await EV('window.__mutSeq.slice()');
  await EV('window.__mutStop(); true');
  const reqs1 = netReq.slice(reqMark1);
  const ress1 = netRes.slice(reqMark1);
  const encBad = encodeURIComponent('数据/坏图.jpg');
  const encCover = encodeURIComponent('数据/sub_badcover/cover.jpg');
  ok(reqs1.some((r) => r.url.includes('/api/thumb') && r.url.includes(encBad)), '坏图.jpg 确实请求了 /api/thumb');
  ok(ress1.some((r) => r.url.includes('/api/thumb') && r.url.includes(encBad) && r.status >= 400),
    '坏图.jpg /api/thumb 返回失败状态, onerror 由真实失败触发', JSON.stringify(ress1.filter((r) => r.url.includes(encBad)).slice(0, 3)));
  ok(reqs1.some((r) => r.url.includes('/api/dims') && r.url.includes(encCover)), '封面回退先请求 /api/dims');
  ok(reqs1.some((r) => r.url.includes('/file') && r.url.includes(encCover)), 'dims 占位后尝试原图 /file');
  ok(ress1.some((r) => r.url.includes('/file') && r.url.includes(encCover) && r.status === 200),
    '原图请求返回 200 但浏览器解码失败触发最终回退', JSON.stringify(ress1.filter((r) => r.url.includes(encCover)).slice(0, 6)));

  const gBad = await EV(gridProbe('坏图.jpg'));
  const gTxt = await EV(gridProbe('说明.txt'));
  const gGood = await EV(gridProbe('好图.png'));
  const gDir = await EV(gridProbe('sub_empty'));
  const gVid = await EV(gridProbe('片子.mp4'));
  const gAud = await EV(gridProbe('歌曲.mp3'));
  const gDoc = await EV(gridProbe('说明.txt'));
  const gCov = await EV(gridProbe('sub_badcover'));
  ok(gBad.ico && gBad.ico.tag === 'SPAN' && gBad.ico.cls === 'ico' && gBad.ico.text === '' && gBad.svg, '网格坏图: span.ico 内为 svg.ico-img 且无文本占位');
  checkSvgShape(gBad.svg, gBad.shapes, '网格坏图');
  ok(gBad.hasEmoji === false, '网格坏图卡片 DOM 无 U+1F5BC');
  ok(near(parseFloat(gBad.ico.fs), 46, 0.6) && near(gBad.svg.w, 46, 0.6) && near(gBad.svg.h, 46, 0.6),
    '网格小号: SVG 宽高 = .ico 字号 = 46px', JSON.stringify({ fs: gBad.ico.fs, w: gBad.svg.w, h: gBad.svg.h }));
  ok(near(gBad.ico.cx, gBad.thumb.cx, 1) && near(gBad.ico.cy, gBad.thumb.cy, 1),
    '网格坏图: .ico 在 .thumb 内水平垂直居中', JSON.stringify({ ico: [gBad.ico.cx, gBad.ico.cy], th: [gBad.thumb.cx, gBad.thumb.cy] }));
  ok(near(gBad.card.w, gTxt.card.w, 0.6) && near(gBad.card.h, gTxt.card.h, 0.6) && near(gBad.thumb.w, gTxt.thumb.w, 0.6) && near(gBad.thumb.h, gTxt.thumb.h, 0.6),
    '网格坏图卡片/缩略图尺寸与同格其他卡片一致', JSON.stringify({ bad: gBad.card, txt: gTxt.card }));
  ok(gGood.img && gGood.img.complete && gGood.img.naturalWidth > 0 && !gGood.svg && !gGood.ico,
    '正常图片 好图.png: 真 <img> 加载成功, 不出现占位', JSON.stringify(gGood.img));
  ok(gDir.ico && gDir.ico.text === '📁' && !gDir.svg, '文件夹占位仍为 📁, 无 SVG 占位', gDir.ico && gDir.ico.text);
  ok(gVid.ico && gVid.ico.text === '🎬' && !gVid.svg, '视频占位仍为 🎬, 无 SVG 占位', gVid.ico && gVid.ico.text);
  ok(gAud.ico && gAud.ico.text === '🎵' && !gAud.svg, '音频占位仍为 🎵, 无 SVG 占位', gAud.ico && gAud.ico.text);
  ok(gDoc.ico && gDoc.ico.text === '📄' && !gDoc.svg, '其他文件占位仍为 📄, 无 SVG 占位', gDoc.ico && gDoc.ico.text);
  ok(gCov.ico && gCov.ico.text === '' && gCov.svg && !gCov.img, '文件夹坏封面最终为 span.ico > svg.ico-img, 无残留 img');
  checkSvgShape(gCov.svg, gCov.shapes, '文件夹坏封面');

  console.log('\n== 4. 桌面网格: 原图分支 onerror / 正常原图 ==');
  const swRes = await EV(`fetch('/api/thumbcache', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'browse', source: 'original' }) }).then(function(r){ return r.json(); })`);
  ok(swRes && swRes.source === 'original', '浏览图源切换为 original 成功', JSON.stringify(swRes).slice(0, 120));
  const reqMark2 = netReq.length;
  await cmd('Page.navigate', { url: BASE });
  await enterRoot();
  ok(await waitFor('(function(){var c=window.__cardByName("坏图.jpg"); return !!(c && c.querySelector(".thumb svg.ico-img") && !c.querySelector(".thumb img"));})()', 12000, 150),
    '原图分支: 坏图.jpg 解码失败后替换为 .ico > .ico-img');
  ok(await waitFor('(function(){var c=window.__cardByName("好图.png"); var i=c&&c.querySelector(".thumb img"); return !!(i && i.complete && i.naturalWidth>0 && (i.getAttribute("src")||"").indexOf("/file?")===0);})()', 12000, 150),
    '原图分支: 好图.png 通过 /file 直接加载成功');
  const gBadOrig = await EV(gridProbe('坏图.jpg'));
  const gGoodOrig = await EV(gridProbe('好图.png'));
  const reqs2 = netReq.slice(reqMark2);
  const ress2 = netRes.slice(reqMark2);
  ok(reqs2.some((r) => r.url.includes('/file?rel=') && r.url.includes(encBad)), '原图分支确实请求 /file?rel=坏图.jpg');
  ok(ress2.some((r) => r.url.includes('/file?rel=') && r.url.includes(encBad) && r.status === 200),
    '原图分支 /file 返回 200, 由浏览器解码失败触发 onerror');
  ok(gBadOrig.svg && gBadOrig.ico.text === '' && gBadOrig.hasEmoji === false, '原图分支占位为 svg.ico-img 且无 Emoji');
  checkSvgShape(gBadOrig.svg, gBadOrig.shapes, '原图分支坏图');
  ok(gGoodOrig.img && gGoodOrig.img.naturalWidth > 0 && !gGoodOrig.svg && !gGoodOrig.ico, '原图分支正常图片不出现占位');

  console.log('\n== 5. 桌面 1278 / 2560 网格与列表三档布局 ==');
  const EXPECT_COLS = { 1278: { s: 6, m: 4, l: 3 }, 2560: { s: 12, m: 8, l: 6 } };
  const EXPECT_ICO = { s: 46, m: 54, l: 68 };
  const EXPECT_LI = { s: 18, m: 20, l: 30 };
  for (const W of [1278, 2560]) {
    await view(W, W === 2560 ? 1100 : 900, false, 1);
    await sleep(500);
    for (const sz of ['s', 'm', 'l']) {
      await EV(`setViewMode('grid','${sz}')`);
      await sleep(750);
      const g = await EV(gridProbe('坏图.jpg'));
      const gRef = await EV(gridProbe('说明.txt'));
      const lay = await EV(`(function(){ var m = measureCardGrid(null); var main = document.getElementById('main'); return { cols: m.cols, cardW: m.cardW, cardH: m.cardH, overflow: main.scrollWidth - main.clientWidth, win: innerWidth }; })()`);
      ok(g.svg && g.ico && g.ico.text === '', `桌面 ${W} 网格 ${sz}: 坏图保持 svg.ico-img 占位`);
      ok(lay.cols === EXPECT_COLS[W][sz], `桌面 ${W} 网格 ${sz}: 列数 ${EXPECT_COLS[W][sz]} 不变`, JSON.stringify(lay));
      ok(near(g.card.w, g.card.h, 1.5) && near(g.card.w, gRef.card.w, 0.6) && near(g.card.h, gRef.card.h, 0.6),
        `桌面 ${W} 网格 ${sz}: 卡片 1:1 且与同格参考卡片等尺寸`, JSON.stringify({ bad: g.card, ref: gRef.card }));
      ok(near(parseFloat(g.ico.fs), EXPECT_ICO[sz], 0.6) && near(g.svg.w, EXPECT_ICO[sz], 0.6) && near(g.svg.h, EXPECT_ICO[sz], 0.6),
        `桌面 ${W} 网格 ${sz}: SVG 宽高 = .ico 字号 ${EXPECT_ICO[sz]}px`, JSON.stringify({ fs: g.ico.fs, w: g.svg.w, h: g.svg.h }));
      ok(near(g.ico.cx, g.thumb.cx, 1) && near(g.ico.cy, g.thumb.cy, 1),
        `桌面 ${W} 网格 ${sz}: .ico-img 在缩略图区居中`, JSON.stringify({ ico: [g.ico.cx, g.ico.cy], th: [g.thumb.cx, g.thumb.cy] }));
      ok(lay.overflow <= 1, `桌面 ${W} 网格 ${sz}: 无横向溢出`, lay.overflow);
    }
    for (const sz of ['s', 'm', 'l']) {
      await EV(`setViewMode('list','${sz}')`);
      await sleep(650);
      const r = await EV(listProbe('坏图.jpg'));
      const ref = await EV(listProbe('说明.txt'));
      ok(r.svg && r.ico && r.ico.text === '' && !r.hasEmoji, `桌面 ${W} 列表 ${sz}: 坏图行 .mini 内为 svg.ico-img 占位`);
      ok(r.ico && near(parseFloat(r.ico.fs), EXPECT_LI[sz], 0.6) && near(r.svg.w, EXPECT_LI[sz], 0.6) && near(r.svg.h, EXPECT_LI[sz], 0.6),
        `桌面 ${W} 列表 ${sz}: SVG 宽高 = .mini 字号 ${EXPECT_LI[sz]}px`, JSON.stringify({ fs: r.ico && r.ico.fs, w: r.svg && r.svg.w, h: r.svg && r.svg.h }));
      ok(r.ico && near(r.ico.cx, r.mini.cx, 1) && near(r.ico.cy, r.mini.cy, 1),
        `桌面 ${W} 列表 ${sz}: .ico-img 在 .mini 内居中`, JSON.stringify({ ico: r.ico && [r.ico.cx, r.ico.cy], mini: [r.mini.cx, r.mini.cy] }));
      ok(near(r.row.h, ref.row.h, 0.6), `桌面 ${W} 列表 ${sz}: 行高与参考行一致 (${ref.row.h}px)`, JSON.stringify({ bad: r.row.h, ref: ref.row.h }));
      ok(r.svg && r.svg.display === 'block', `桌面 ${W} 列表 ${sz}: SVG display block`);
    }
  }

  console.log('\n== 6. 截图: 1278 / 2560 浅色与深色 ==');
  const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
  const snap = async (name, w, h, dpr) => {
    await EV('window.scrollTo(0, 0); true');
    await sleep(350);
    const buf = await shot(name);
    const sz = pngSize(buf);
    ok(sz.w === w * (dpr || 1) && sz.h === h * (dpr || 1) && buf.length > 2000, '截图 ' + name + ' (' + sz.w + 'x' + sz.h + ', ' + buf.length + ' bytes)');
  };
  for (const theme of ['light', 'dark']) {
    await view(1278, 900, false, 1);
    await sleep(400);
    await EV(`setThemeMode('${theme}')`);
    ok((await EV('document.documentElement.dataset.theme')) === theme, '主题切换到 ' + theme);
    await EV("setViewMode('grid','s')"); await sleep(750);
    await snap(`desktop-1278-grid-s-${theme}.png`, 1278, 900, 1);
    await EV("setViewMode('list','m')"); await sleep(650);
    await snap(`desktop-1278-list-m-${theme}.png`, 1278, 900, 1);
    await view(2560, 1100, false, 1);
    await sleep(500);
    await EV("setViewMode('grid','m')"); await sleep(750);
    await snap(`desktop-2560-grid-m-${theme}.png`, 2560, 1100, 1);
    await EV("setViewMode('list','l')"); await sleep(650);
    await snap(`desktop-2560-list-l-${theme}.png`, 2560, 1100, 1);
  }

  console.log('\n== 7. 手机 390px: 无媒体节点 / thumbBox 无背景图回退 / 三档布局 ==');
  await setUA(MOBILE_UA, 'Android');
  await view(390, 844, true, 2);
  await cmd('Page.navigate', { url: BASE });
  await enterRoot();
  ok((await EV('THUMB_NO_IMG === true')) === true, '手机 UA 下 THUMB_NO_IMG 打开');
  const mUnit = await EV(`(function(){
    var orig = window.thumbBgUrl;
    var out = {};
    try {
      window.thumbBgUrl = function() { return ''; };
      var a = thumbBox({ dir: false, kind: 'image', rel: 'x.jpg' }, 480);
      out.img = a.html; out.attrs = a.attrs;
      var b = thumbBox({ dir: false, kind: 'video', rel: 'x.mp4' }, 480);
      out.video = b.html;
    } finally { window.thumbBgUrl = orig; }
    return out;
  })()`);
  ok(mUnit.attrs === '' && mUnit.img.includes('<span class="ico"><svg class="ico-img"') && mUnit.img.includes('viewBox="0 0 48 48"') && !mUnit.img.includes(EMOJI),
    '手机 thumbBox 无背景图图片分支返回彩色 SVG 占位', mUnit.img.slice(0, 140));
  ok(mUnit.video === '<span class="ico">🎬</span>', '手机 thumbBox 视频无背景图仍为 🎬', mUnit.video);

  const EXPECT_MCOLS = { s: 5, m: 3, l: 2 };
  const EXPECT_MICO = { s: 24, m: 28, l: 34 };
  for (const sz of ['s', 'm', 'l']) {
    await EV(`setViewMode('grid','${sz}')`);
    await sleep(700);
    const g = await EV(gridProbe('坏图.jpg'));
    const gDir = await EV(gridProbe('sub_empty'));
    const gAud = await EV(gridProbe('歌曲.mp3'));
    const gDoc = await EV(gridProbe('说明.txt'));
    const lay = await EV(`(function(){ var m = measureCardGrid(null); var main = document.getElementById('main'); return { cols: m.cols, cardW: m.cardW, cardH: m.cardH, overflow: main.scrollWidth - main.clientWidth }; })()`);
    ok(lay.cols === EXPECT_MCOLS[sz], `手机 390 网格 ${sz}: 列数 ${EXPECT_MCOLS[sz]} 不变`, JSON.stringify(lay));
    ok(g.media === 0 && g.bg.startsWith('url(') && !g.svg, `手机 390 网格 ${sz}: 坏图卡片仅背景图, 无 img/video/audio 与 SVG 占位`, JSON.stringify({ media: g.media, bg: g.bg.slice(0, 40) }));
    ok(near(g.card.w, g.card.h, 0.8) && lay.overflow <= 1, `手机 390 网格 ${sz}: 卡片 1:1 且无横向溢出`, JSON.stringify({ w: g.card.w, h: g.card.h, ov: lay.overflow }));
    ok(gDir.ico && gDir.ico.text === '📁' && near(parseFloat(gDir.ico.fs), EXPECT_MICO[sz], 0.6) && !gDir.svg, `手机 390 网格 ${sz}: 文件夹仍为 📁 且字号 ${EXPECT_MICO[sz]}`, JSON.stringify(gDir.ico));
    ok(gAud.ico && gAud.ico.text === '🎵' && !gAud.svg, `手机 390 网格 ${sz}: 音频仍为 🎵`);
    ok(gDoc.ico && gDoc.ico.text === '📄' && !gDoc.svg, `手机 390 网格 ${sz}: 其他文件仍为 📄`);
  }
  for (const sz of ['s', 'm', 'l']) {
    await EV(`setViewMode('list','${sz}')`);
    await sleep(600);
    const r = await EV(listProbe('坏图.jpg'));
    const ref = await EV(listProbe('说明.txt'));
    ok(r.media === 0 && r.bg.startsWith('url(') && !r.svg, `手机 390 列表 ${sz}: 坏图行仅背景图, 无媒体节点与 SVG`, JSON.stringify({ media: r.media, bg: r.bg.slice(0, 40) }));
    ok(near(r.row.h, ref.row.h, 0.6), `手机 390 列表 ${sz}: 行高与参考行一致 (${ref.row.h}px)`, JSON.stringify({ bad: r.row.h, ref: ref.row.h }));
    const ov = await EV('(function(){var m=document.getElementById("main"); return m.scrollWidth - m.clientWidth;})()');
    ok(ov <= 1, `手机 390 列表 ${sz}: 无横向溢出`, ov);
  }
  for (const theme of ['light', 'dark']) {
    await EV(`setThemeMode('${theme}')`);
    ok((await EV('document.documentElement.dataset.theme')) === theme, '手机主题切换到 ' + theme);
    await EV("setViewMode('grid','m')"); await sleep(750);
    await snap(`mobile-390-grid-m-${theme}.png`, 390, 844, 2);
    await EV("setViewMode('list','m')"); await sleep(650);
    await snap(`mobile-390-list-m-${theme}.png`, 390, 844, 2);
  }

  console.log('\n== 8. 全程异常与外部请求 ==');
  ok(errors.length === 0, '全程没有 JS 异常', errors.slice(0, 3).join(' | '));
  const badHosts = netReq.filter((r) => /^https?:\/\//.test(r.url) && !r.url.startsWith(BASE) && !r.url.startsWith('http://127.0.0.1:' + CDP_PORT));
  ok(badHosts.length === 0, '所有网络请求均指向本机隔离实例, 无外部图标请求', badHosts.slice(0, 3).map((r) => r.url).join(' | '));

  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
} catch (e) {
  fail++;
  console.log('  XX  测试中断: ' + (e && e.stack ? e.stack : e));
} finally {
  try { ws && ws.close(); } catch (_) {}
  if (chrome) chrome.kill();
  if (server) server.kill();
  await sleep(500);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  console.log(`\n最终: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
