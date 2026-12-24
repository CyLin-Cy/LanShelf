/* 主页卡片显示开关回归 (2026-12-24, T-20261224-02).

   钉住计划 10.1 的核心行为:
   - 本地偏好 fb-home-grid-cards: 15 个布尔状态默认全开, 归一化只认明确 false, 不存 all;
     单开关只改目标档位/项, 批量写三档, 恢复默认只改本组; 写失败保留内存并提示一次; 无服务端保存请求.
   - 高级设置 "主页卡片" 分区: 位于常用组字幕样式之后; 上方预览框 + 下方当前档位 5 个开关;
     无 "仅当前浏览器" 胶囊 / 档位状态文案 / 保存说明; 5 项名称分段 8.5em 限定词列 + 尾词同列;
     副称逐字与内联 SVG 三点; 纯 .sp-seg 104x32 控件 (与自动寻找封面同宽, 每格约 50.5x30); 预览框固定高度居中/顶距/极窄档等比缩放/浅色工具条; 档位计数与批量合计; 批量混合态; 初始预览跟随主页档位;
     预览三张代表卡片与批量固定三槽映射; 预览即时反映显隐与优先级; 恢复默认 lv1 提醒框与焦点.
   - 主页网格 #vgrid .card: 五类元素显隐, 进度/类型四种组合, 图片分辨率与视频时长互不误伤,
     更多按钮隐藏后右键/长按仍以卡片为锚点打开菜单, 隐藏按钮不进入 Tab, 桌面文字宽度回收,
     卡片宽高/列数/居中余量/窗口化不变; 搜索/筛选结果同样生效; 列表/浮层/共享文件夹不误伤.
   - 窄屏: <=720 预览更多按钮位于缩略图右上角玻璃胶囊, >720 回桌面; 390 批量计数 5/5/5/15 不溢出;
     两宿主(主页浮层与独立 /settings)一致.
   - 多标签页 storage 事件同步(本键与 key===null), 不回写, 不改当前预览档位.

   自起临时服务 + 临时数据 + headless Chrome; 不碰真实 8787 / config / logs.
   截图落 docs/work/T-20261224-02/shots/.
   用法: node test/homecardprefs.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/homecardprefs.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.HGC_PORT || 8963);
const CDP_PORT = Number(process.env.HGC_CDP_PORT || 9398);
const BASE = `http://127.0.0.1:${PORT}/`;
const SHOTS = path.join(ROOT, 'docs', 'work', 'T-20261224-02', 'shots');
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; PJD110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
};
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= tol;

/* ---------------- 夹具图片: 纯 Node 生成有效 PNG ---------------- */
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
const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8');
console.log('== 1. 静态源码与分区位置 ==');
ok((htmlSrc.match(/const SP_SECS = \['cue', 'homegrid', 'folders'/g) || []).length === 1,
  'SP_SECS 在 cue 后加入 homegrid');
ok(/homegrid: 'spHomeGrid'/.test(htmlSrc), 'SP_EL.homegrid 映射到 spHomeGrid');
ok(/if \(sec === 'cue' \|\| sec === 'homegrid'\) return false;/.test(htmlSrc),
  'spSecReadonly 对 homegrid 直接返回 false');
ok(/if \(sec === 'homegrid'\) \{[\s\S]{0,220}renderHomeGridCardSection\(\);[\s\S]{0,40}return;[\s\S]{0,80}\}[\s\S]{0,80}if \(!SP\.cfg\) await spLoadConfig\(\);/.test(htmlSrc),
  'spLoadSec 在请求配置前渲染 homegrid 并返回');
ok((htmlSrc.match(/<svg class="ico-img"/g) || []).length === 1
  && (htmlSrc.match(/iconHtml\('image'\)/g) || []).length === 1,
  'T-20261224-01 唯一 SVG 常量与出口未被复制(预览直接复用 IMG_PLACEHOLDER_SVG)');
ok(/const tagHtml = tag \? `<div class="tag">\$\{esc\(tag\)\}<\/div>` : '';/.test(htmlSrc),
  'cardHtml 的 .tag 只按类型条件输出, 不再因任务省略');
ok(!/tag\.style\.display/.test(htmlSrc), 'patchJobBadges 不再写 tag.style.display');
ok(/const menuAnchor = \(\) => \(\(mb && mb\.getClientRects\(\)\.length\) \? mb : el\);/.test(htmlSrc),
  'wireCardMenu 在事件触发时实时判断按钮可见性并回退到卡片');
ok(cssSrc.includes('body.hgc-off-tag #vgrid .card .thumb > .tag{display:none}')
  && cssSrc.includes('body:not(.hgc-off-prog) #vgrid .card .thumb > .jbadge ~ .tag{display:none}')
  && cssSrc.includes('body.hgc-off-more #vgrid .card .meta .name,'),
  'app.css 含主页网格五类关闭类, 进度让位与文字宽度回收规则');
ok((htmlSrc.match(/id="spHomeGrid"/g) || []).length === 1
  && htmlSrc.indexOf('id="spHomeGrid"') > htmlSrc.indexOf('id="spCue"')
  && htmlSrc.indexOf('id="spHomeGrid"') < htmlSrc.indexOf('id="spFolders"'),
  'spHomeGrid 静态骨架唯一且位于 spCue 与 spFolders 之间');

/* ---------------- 临时数据与服务 ---------------- */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-hgcp-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const filesDir = path.join(tmpRoot, 'files', '数据');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(logDir, { recursive: true });
fs.mkdirSync(path.join(filesDir, 'sub'), { recursive: true });
fs.writeFileSync(path.join(filesDir, 'sub', 'inside.txt'), 'inside folder\n', 'utf8');
fs.writeFileSync(path.join(filesDir, 'photo.png'), makePng(160, 120));
fs.writeFileSync(path.join(filesDir, 'movie.mp4'), 'not a real video');
fs.writeFileSync(path.join(filesDir, 'song.mp3'), 'not real audio');
fs.writeFileSync(path.join(filesDir, 'note.txt'), 'hello world\n', 'utf8');
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: [{ name: '数据', path: filesDir }], overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-hgcp-c-'));

let server = null, chrome = null, ws = null, ws2 = null;
const errors = [];
const netReq = [];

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
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errors.push(String((d.exception && d.exception.description) || d.text || ''));
    }
    if (m.method === 'Network.requestWillBeSent') {
      const r = m.params.request || {};
      netReq.push({ url: r.url || '', method: r.method || 'GET', postData: r.postData || '' });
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
      throw new Error('页面异常: ' + String(t || d.exceptionDetails.text).slice(0, 400));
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
  const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });
  const snap = async (name, w, h, dpr) => {
    await sleep(300);
    const buf = await shot(name);
    const sz = pngSize(buf);
    ok(sz.w === w * (dpr || 1) && sz.h === h * (dpr || 1) && buf.length > 2000,
      '截图 ' + name + ' (' + sz.w + 'x' + sz.h + ', ' + buf.length + ' bytes)');
    return buf;
  };

  /* 页面内通用助手: 按名称找主页卡片, 探测元素可见性与几何. */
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
    '  window.__vis = function(el) {',
    '    if (!el) return { none: 1 };',
    '    var cs = getComputedStyle(el);',
    '    var r = el.getBoundingClientRect();',
    '    return { display: cs.display, visibility: cs.visibility, opacity: cs.opacity,',
    '      w: r.width, h: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom,',
    '      shown: cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0 };',
    '  };',
    '})();',
  ].join('\n');

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Network.enable');
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });

  /* 进入主页根目录: 点根卡片 "数据", 等内容渲染. */
  const enterRoot = async () => {
    const rootSeen = await waitFor('!!(window.__cardByName && (window.__cardByName("数据") || window.__rowByName("数据")))', 12000, 150);
    if (!rootSeen) throw new Error('根文件夹卡片没出现');
    await EV('(window.__cardByName("数据") || window.__rowByName("数据")).click(); true');
    const entered = await waitFor('!!(window.__cardByName && (window.__cardByName("photo.png") || window.__rowByName("photo.png")))', 12000, 150);
    if (!entered) throw new Error('根目录内容没渲染出来');
    await waitFor('(function(){var c=window.__cardByName("photo.png"); if(!c) return true; var b=c.querySelector(".badge"); return !!(b && b.textContent.trim());})()', 10000, 150);
  };
  const homeReady = () => waitFor('!!(window.__cardByName && (window.__cardByName("photo.png") || window.__rowByName("photo.png")))', 10000, 150);
  const openSettings = async () => {
    await cmd('Page.navigate', { url: BASE + 'settings' });
    const ready = await waitFor('document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && !!document.getElementById("setPage") && document.getElementById("setPage").classList.contains("show")', 12000, 150);
    if (!ready) throw new Error('settings 页未就绪');
    await waitFor('typeof SP !== "undefined" && !!SP && !!SP.cfg', 8000, 150);
  };
  const openHomeGrid = async () => {
    await EV('document.querySelector(\'#spNav [data-sec="homegrid"]\').click(); true');
    const okOpen = await waitFor('!document.getElementById("spHomeGrid").hidden && document.querySelectorAll("#spHgcControls .hgc-ctl-row").length === 5', 6000, 100);
    if (!okOpen) throw new Error('主页卡片分区没打开');
    await sleep(180);
  };
  const setPref = (size, item, on) => EV(`setHomeGridCardPref(${JSON.stringify(size)}, ${JSON.stringify(item)}, ${on ? 'true' : 'false'})`);
  const clearPrefs = () => EV('try { localStorage.removeItem("fb-home-grid-cards"); } catch (_) {}; homeGridCardPrefs = homeGridCardDefaults(); applyHomeGridCardPrefs(); if (homeGridCardRendered) renderHomeGridCardSection(); true');
  const cardProbe = (name) => EV(`(function(){
    var card = window.__cardByName(${JSON.stringify(name)});
    if (!card) return JSON.stringify({ none: 1 });
    var th = card.querySelector('.thumb');
    var tag = th ? th.querySelector('.tag') : null;
    var jb = th ? th.querySelector('.jbadge') : null;
    var badges = th ? [].slice.call(th.querySelectorAll('.badge')) : [];
    var res = null, dur = null;
    badges.forEach(function(b){ if (b.hasAttribute('data-dur')) dur = b; else res = b; });
    var more = card.querySelector('.card-more');
    var nm = card.querySelector('.name');
    var sub = card.querySelector('.sub');
    var meta = card.querySelector('.meta');
    var cr = card.getBoundingClientRect();
    var ncs = getComputedStyle(nm), scs = sub ? getComputedStyle(sub) : null;
    return JSON.stringify({
      cls: card.className, bodyCls: document.body.className,
      card: { w: cr.width, h: cr.height, left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom },
      tag: tag ? Object.assign(window.__vis(tag), { text: tag.textContent.trim(), inline: tag.getAttribute('style') || '' }) : null,
      jb: jb ? Object.assign(window.__vis(jb), { text: jb.textContent.trim(), inline: jb.getAttribute('style') || '' }) : null,
      res: res ? Object.assign(window.__vis(res), { text: res.textContent.trim() }) : null,
      dur: dur ? Object.assign(window.__vis(dur), { text: dur.textContent.trim() }) : null,
      more: more ? window.__vis(more) : null,
      moreStyle: more ? { bg: getComputedStyle(more).backgroundColor, color: getComputedStyle(more).color, radius: getComputedStyle(more).borderRadius } : null,
      namePad: ncs.paddingRight, subPad: scs ? scs.paddingRight : null,
      nameSlot: Math.round((nm.getBoundingClientRect().width - parseFloat(ncs.paddingLeft) - parseFloat(ncs.paddingRight)) * 100) / 100,
      subSlot: sub ? Math.round((sub.getBoundingClientRect().width - parseFloat(scs.paddingLeft) - parseFloat(scs.paddingRight)) * 100) / 100 : null,
      metaPos: getComputedStyle(meta).position,
      ico: th && th.querySelector('.ico') ? th.querySelector('.ico').textContent : '',
      bg: th ? th.style.backgroundImage || '' : ''
    });
  })()`).then((s) => JSON.parse(s));

  const homeLayout = () => EV(`(function(){
    var main = document.getElementById('main');
    var host = document.getElementById('vgrid');
    var cards = [].slice.call(document.querySelectorAll('#vgridcards .card'));
    var m = measureCardGrid(null);
    var hr = host.getBoundingClientRect();
    var first = cards[0] ? cards[0].getBoundingClientRect() : null;
    var last = cards.length ? cards[cards.length - 1].getBoundingClientRect() : null;
    return JSON.stringify({
      cols: m.cols, cardW: m.cardW, cardH: m.cardH,
      overflow: main.scrollWidth - main.clientWidth,
      firstLeft: first ? Math.round((first.left - hr.left) * 100) / 100 : null,
      lastRight: last ? Math.round((hr.right - last.right) * 100) / 100 : null,
      n: cards.length
    });
  })()`).then((s) => JSON.parse(s));

  const pvProbe = () => EV(`(function(){
    var prev = document.getElementById('spHgcPrev');
    var grid = document.getElementById('spHgcGrid');
    var pr = prev.getBoundingClientRect();
    var pcs = getComputedStyle(prev);
    var gr = grid.getBoundingClientRect();
    var tb = prev.querySelector('.sp-scenes');
    var tbr = tb ? tb.getBoundingClientRect() : null;
    var tbs = tb ? getComputedStyle(tb) : null;
    var tbBtns = tb ? [].slice.call(tb.querySelectorAll('button[data-hgc-size]')) : [];
    var tbOn = tbBtns.filter(function(b){ return b.getAttribute('aria-pressed') === 'true'; })[0] || null;
    var tbOff = tbBtns.filter(function(b){ return b.getAttribute('aria-pressed') === 'false'; })[0] || null;
    var sep = prev.querySelector('.hgc-sep');
    var cards = [].slice.call(grid.querySelectorAll('.hgc-card')).map(function(c){
      var nm = c.querySelector('.name'), sub = c.querySelector('.sub'), th = c.querySelector('.thumb');
      var tag = th.querySelector('.tag'), jb = th.querySelector('.jbadge');
      var badges = [].slice.call(th.querySelectorAll('.badge'));
      var res = null, dur = null;
      badges.forEach(function(b){ if (b.hasAttribute('data-dur')) dur = b; else res = b; });
      var more = c.querySelector('.card-more');
      var ico = th.querySelector('.ico');
      var cr = c.getBoundingClientRect();
      var mcs = more ? getComputedStyle(more) : null;
      return {
        name: nm.textContent.trim(), kind: c.dataset.kind, cls: c.className,
        card: { w: cr.width, h: cr.height, left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom },
        tag: tag ? Object.assign(window.__vis(tag), { text: tag.textContent.trim(), fs: parseFloat(getComputedStyle(tag).fontSize) }) : null,
        jb: jb ? Object.assign(window.__vis(jb), { text: jb.textContent.trim(), fs: parseFloat(getComputedStyle(jb).fontSize) }) : null,
        res: res ? Object.assign(window.__vis(res), { text: res.textContent.trim(), fs: parseFloat(getComputedStyle(res).fontSize) }) : null,
        dur: dur ? Object.assign(window.__vis(dur), { text: dur.textContent.trim(), fs: parseFloat(getComputedStyle(dur).fontSize) }) : null,
        more: more ? Object.assign(window.__vis(more), {
          radius: mcs.borderRadius, bg: mcs.backgroundColor, color: mcs.color,
          shadow: mcs.boxShadow, blur: mcs.backdropFilter || mcs.webkitBackdropFilter || 'none',
          fontSize: mcs.fontSize, topFromCard: more.getBoundingClientRect().top - cr.top,
          rightFromCard: cr.right - more.getBoundingClientRect().right,
          bottomFromCard: cr.bottom - more.getBoundingClientRect().bottom
        }) : null,
        namePad: getComputedStyle(nm).paddingRight,
        subPad: sub ? getComputedStyle(sub).paddingRight : null,
        subSpans: sub ? [].slice.call(sub.querySelectorAll('span')).map(function(s){ return getComputedStyle(s).display; }) : [],
        metaPos: getComputedStyle(c.querySelector('.meta')).position,
        ico: ico ? { text: ico.textContent, fs: parseFloat(getComputedStyle(ico).fontSize), svg: !!ico.querySelector('svg.ico-img') } : null,
        svgOuter: ico && ico.querySelector('svg.ico-img') ? ico.querySelector('svg.ico-img').outerHTML : ''
      };
    });
    var slots = [].slice.call(grid.querySelectorAll('.hgc-pv-slot')).map(function(s){
      return { size: s.dataset.size, kind: s.dataset.kind, lab: s.querySelector('.hgc-pv-lab').textContent.trim() };
    });
    var btns = [].slice.call(document.querySelectorAll('#spHgcSizes button[data-hgc-size]')).map(function(b){
      var cnt = b.querySelector('.hgc-count');
      var br = b.getBoundingClientRect();
      return { size: b.dataset.hgcSize, pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim(),
        countHidden: cnt.hidden, count: cnt.textContent, countRect: window.__vis(cnt), btnRect: window.__vis(b),
        scrollW: b.scrollWidth, clientW: b.clientWidth };
    });
    return JSON.stringify({
      prev: { w: pr.width, h: pr.height, left: pr.left, top: pr.top, right: pr.right, bottom: pr.bottom, cls: prev.className,
        bg: pcs.backgroundColor, border: pcs.borderColor, overflow: prev.scrollWidth - prev.clientWidth,
        padTop: parseFloat(pcs.paddingTop), padBottom: parseFloat(pcs.paddingBottom),
        borderTop: parseFloat(pcs.borderTopWidth), borderBottom: parseFloat(pcs.borderBottomWidth) },
      gridRect: { top: gr.top, bottom: gr.bottom, h: gr.height, left: gr.left, right: gr.right },
      toolbar: tbr ? { left: tbr.left, right: tbr.right, top: tbr.top, bottom: tbr.bottom,
        bg: tbs.backgroundColor, border: tbs.borderTopColor,
        offColor: tbOff ? getComputedStyle(tbOff).color : '',
        onBg: tbOn ? getComputedStyle(tbOn).backgroundColor : '',
        onColor: tbOn ? getComputedStyle(tbOn).color : '',
        sepBg: sep ? getComputedStyle(sep).backgroundColor : '' } : null,
      gridCls: grid.className, cards: cards, slots: slots, btns: btns,
      ctrl: { titleTop: document.getElementById('spHgcCtlTitle').getBoundingClientRect().top,
        resetTop: document.getElementById('spHgcReset').getBoundingClientRect().top },
      title: (document.getElementById('spHgcCtlTitle') || {}).textContent || '',
      resetDisabled: !!(document.getElementById('spHgcReset') || {}).disabled
    });
  })()`).then((s) => JSON.parse(s));

  const ctlProbe = () => EV(`(function(){
    var rows = [].slice.call(document.querySelectorAll('#spHgcControls .hgc-ctl-row')).map(function(r){
      var b = r.querySelector('.hgc-ctl-label b');
      var term = r.querySelector('.hgc-ctl-term'), noun = r.querySelector('.hgc-ctl-noun');
      var small = r.querySelector('small');
      var smallClone = small.cloneNode(true);
      smallClone.querySelectorAll('.hgc-glyph').forEach(function(g){ g.replaceWith('⋮'); });
      var seg = r.querySelector('.sp-seg');
      var btns = [].slice.call(seg.querySelectorAll('button'));
      var mix = r.querySelector('.hgc-mix');
      var br = b.getBoundingClientRect(), tr = term.getBoundingClientRect(), nr = noun.getBoundingClientRect();
      var sr = seg.getBoundingClientRect();
      var glyph = small.querySelector('.hgc-glyph');
      var gr = glyph ? glyph.getBoundingClientRect() : null;
      var smr = small.getBoundingClientRect();
      return {
        key: r.dataset.hgcRow, term: term.textContent, noun: noun.textContent, hint: smallClone.textContent.trim(),
        hintHasSvg: !!glyph, glyphCircles: glyph ? glyph.querySelectorAll('svg circle').length : 0,
        glyphBox: gr ? { w: gr.width, h: gr.height, cy: gr.top + gr.height / 2 } : null,
        smallCy: smr.top + smr.height / 2,
        bFont: parseFloat(getComputedStyle(b).fontSize), termW: tr.width, termLeft: tr.left, nounLeft: nr.left, nounRight: nr.right,
        segW: sr.width, segH: sr.height, segRight: sr.right, segClass: seg.className, groupLabel: seg.getAttribute('aria-label'),
        btns: btns.map(function(x){ var xr = x.getBoundingClientRect(); return { val: x.dataset.hgcVal, text: x.textContent.trim(),
          pressed: x.getAttribute('aria-pressed'), label: x.getAttribute('aria-label'),
          w: xr.width, h: xr.height, bg: getComputedStyle(x).backgroundColor, color: getComputedStyle(x).color }; }),
        mixHidden: mix.hidden, mixText: mix.textContent, mixShown: window.__vis(mix).shown
      };
    });
    var sec = document.getElementById('spHomeGrid');
    return JSON.stringify({
      rows: rows, secText: sec.innerText,
      hasRo: !!sec.querySelector('.ro-tag'), hasNote: !!sec.querySelector('.sp-note'),
      ctlHeadText: (sec.querySelector('.hgc-ctl-head') || {}).innerText || ''
    });
  })()`).then((s) => JSON.parse(s));

  /* ================================================================
     2. 纯逻辑 / 归一化 / 存储 (在 /settings 页面内执行)
     ================================================================ */
  console.log('\n== 2. 本地偏好纯逻辑, 归一化与存储 ==');
  await view(1280, 900, false, 1);
  await setUA(DESKTOP_UA, 'Win32');
  await openSettings();
  await EV('try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}; true');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  await waitFor('document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof homeGridCardDefaults === "function"', 10000, 150);

  const pure = JSON.parse(await EV(`(function(){
    var out = {};
    var D = homeGridCardDefaults();
    out.defCount = 0;
    ['s','m','l'].forEach(function(sz){ ['tag','prog','res','dur','more'].forEach(function(k){ if (D[sz][k] === true) out.defCount++; }); });
    out.defKeys = Object.keys(D).sort().join(',');
    out.defItemKeys = Object.keys(D.s).join(',');
    out.nNull = JSON.stringify(normalizeHomeGridCardPrefs(null));
    out.nUndef = JSON.stringify(normalizeHomeGridCardPrefs(undefined));
    out.nStr = JSON.stringify(normalizeHomeGridCardPrefs('x'));
    out.nNum = JSON.stringify(normalizeHomeGridCardPrefs(7));
    out.nArr = JSON.stringify(normalizeHomeGridCardPrefs([{ tag: false }]));
    out.nPartial = normalizeHomeGridCardPrefs({ s: { tag: false }, m: { dur: false, more: 'no', res: 0, prog: null, tag: 1 }, l: 'bad', all: { tag: false }, x: { tag: false } });
    out.nUnknown = normalizeHomeGridCardPrefs({ s: { tag: false, badge: false, zzz: false, x: true }, m: { res: false }, l: { more: false } });
    out.nBad = normalizeHomeGridCardPrefs({ s: { tag: 'false', prog: 0, res: false, dur: 1, more: true } });
    return JSON.stringify(out);
  })()`));
  ok(pure.defCount === 15 && pure.defKeys === 'l,m,s' && pure.defItemKeys === 'tag,prog,res,dur,more',
    '默认值: l/m/s 三档各 5 个布尔字段全部开启 (15 个)', pure);
  ok(pure.nNull === pure.nUndef && pure.nNull === pure.nStr && pure.nNull === pure.nNum && pure.nNull === pure.nArr,
    'null/undefined/字符串/数字/数组 -> 整组回退全部开启');
  ok(pure.nPartial.s.tag === false && pure.nPartial.s.prog === true && pure.nPartial.s.res === true
    && pure.nPartial.m.dur === false && pure.nPartial.m.more === true && pure.nPartial.m.res === true
    && pure.nPartial.m.prog === true && pure.nPartial.m.tag === true
    && pure.nPartial.l.tag === true && pure.nPartial.l.more === true && pure.nPartial.all === undefined,
    '部分对象/非法字段类型: 只有明确 false 关闭, 其他按开启, 非法档位与 all 被忽略', pure.nPartial);
  ok(pure.nUnknown.s.tag === false && pure.nUnknown.s.badge === undefined && pure.nUnknown.s.zzz === undefined
    && pure.nUnknown.m.res === false && pure.nUnknown.l.more === false
    && Object.keys(pure.nUnknown.s).join(',') === 'tag,prog,res,dur,more',
    '未知字段忽略, 归一化结果只保留已知档位和字段', pure.nUnknown.s);
  ok(pure.nBad.s.tag === true && pure.nBad.s.prog === true && pure.nBad.s.res === false
    && pure.nBad.s.dur === true && pure.nBad.s.more === true,
    '非布尔值(字符串/数字/null)按开启, 只有布尔 false 关闭', pure.nBad.s);

  const store = JSON.parse(await EV(`(function(){
    localStorage.removeItem('fb-home-grid-cards');
    var out = {};
    out.loadNoKey = JSON.stringify(loadHomeGridCardPrefs());
    localStorage.setItem('fb-home-grid-cards', '{bad json');
    out.loadBad = JSON.stringify(loadHomeGridCardPrefs());
    localStorage.setItem('fb-home-grid-cards', JSON.stringify({ s: { tag: false }, m: { res: false }, all: { tag: false }, junk: 1 }));
    out.loadPartial = loadHomeGridCardPrefs();
    localStorage.removeItem('fb-home-grid-cards');
    homeGridCardPrefs = homeGridCardDefaults();
    out.changed1 = setHomeGridCardPref('m', 'tag', false);
    out.after1 = JSON.parse(JSON.stringify(homeGridCardPrefs));
    out.raw1 = JSON.parse(localStorage.getItem('fb-home-grid-cards'));
    out.changedAll = setHomeGridCardPref('all', 'dur', false);
    out.afterAll = JSON.parse(JSON.stringify(homeGridCardPrefs));
    out.rawAll = JSON.parse(localStorage.getItem('fb-home-grid-cards'));
    out.allKeys = Object.keys(out.rawAll).sort().join(',');
    out.itemKeys = Object.keys(out.rawAll.s).join(',');
    /* 恢复默认只改本组 15 项, 其他 localStorage 键保留 */
    localStorage.setItem('fb-theme', 'dark');
    localStorage.setItem('fb-grid-size', 'm');
    localStorage.setItem('fb-list-size', 'l');
    homeGridCardPreviewSize = 'all';
    resetHomeGridCardPrefs();
    out.afterReset = JSON.parse(JSON.stringify(homeGridCardPrefs));
    out.rawReset = JSON.parse(localStorage.getItem('fb-home-grid-cards'));
    out.otherKeys = [localStorage.getItem('fb-theme'), localStorage.getItem('fb-grid-size'), localStorage.getItem('fb-list-size')].join(',');
    out.previewAfterReset = homeGridCardPreviewSize;
    /* 写失败: 内存仍生效, 不回滚, 出现一次简短提示; 恢复写入后继续可用 */
    var origSet = Storage.prototype.setItem;
    var throwCount = 0;
    Storage.prototype.setItem = function(k, v) { if (k === 'fb-home-grid-cards') { throwCount++; throw new Error('QuotaExceeded'); } return origSet.call(this, k, v); };
    out.beforeFail = localStorage.getItem('fb-home-grid-cards');
    out.failSet = setHomeGridCardPref('s', 'res', false);
    Storage.prototype.setItem = origSet;
    out.afterFailMem = homeGridCardPref('s', 'res');
    out.afterFailRaw = localStorage.getItem('fb-home-grid-cards');
    out.throwCount = throwCount;
    var t = document.getElementById('toast');
    out.toastShown = !!(t && !t.hidden);
    out.toastText = t ? t.textContent : '';
    out.saveWarned = homeGridCardSaveWarned;
    /* 静默失败: setItem 不抛也不存 -> 读回校验判失败. */
    homeGridCardPrefs = homeGridCardDefaults();
    homeGridCardSaveWarned = false;
    if (t) { t.hidden = true; t.textContent = ''; }
    Storage.prototype.setItem = function(k, v) { if (k === 'fb-home-grid-cards') return; return origSet.call(this, k, v); };
    out.silentSet = setHomeGridCardPref('m', 'dur', false);
    Storage.prototype.setItem = origSet;
    out.silentMem = homeGridCardPref('m', 'dur');
    out.silentStored = JSON.parse(localStorage.getItem('fb-home-grid-cards') || 'null');
    var t2 = document.getElementById('toast');
    out.silentToast = !!(t2 && !t2.hidden) && /刷新后可能恢复默认/.test(t2.textContent || '');
    return JSON.stringify(out);
  })()`));
  const allTrue = (p) => ['l', 'm', 's'].every((sz) => ['tag', 'prog', 'res', 'dur', 'more'].every((k) => p[sz][k] === true));
  ok(allTrue(JSON.parse(store.loadNoKey)) && allTrue(JSON.parse(store.loadBad)),
    '无存储键与非法 JSON -> loadHomeGridCardPrefs 返回 15 项全开');
  ok(store.loadPartial.s.tag === false && store.loadPartial.m.res === false && allTrue({ s: { tag: true, prog: true, res: true, dur: true, more: true }, m: { tag: true, prog: true, res: true, dur: true, more: true }, l: store.loadPartial.l })
    && store.loadPartial.all === undefined,
    '部分对象读取: 只认 s.tag 与 m.res 为关闭, 忽略 all/junk', store.loadPartial);
  ok(store.changed1 === true && store.after1.m.tag === false && store.after1.s.tag === true && store.after1.l.tag === true
    && store.after1.m.prog === true && store.after1.m.res === true && store.after1.m.dur === true && store.after1.m.more === true
    && store.raw1.m.tag === false,
    '单开关只改目标档位与目标项, 并立即写入 localStorage', store.after1.m);
  ok(store.changedAll === true && store.afterAll.l.dur === false && store.afterAll.m.dur === false && store.afterAll.s.dur === false
    && store.afterAll.m.tag === false && store.afterAll.l.tag === true,
    '批量写入把三档同一项同时设为关闭, 不影响其他项', store.afterAll);
  ok(store.allKeys === 'l,m,s' && store.itemKeys === 'tag,prog,res,dur,more' && store.rawAll.all === undefined,
    '存储结构只含 l/m/s 三档与五个字段, 不保存 all/批量设置', store.allKeys + ' / ' + store.itemKeys);
  ok(allTrue(store.afterReset) && allTrue(store.rawReset), '恢复默认把 15 项全部写回开启');
  ok(store.otherKeys === 'dark,m,l' && store.previewAfterReset === 'all',
    '恢复默认只改本组 15 项: fb-theme/fb-grid-size/fb-list-size 与当前预览档位(批量设置)保留', store.otherKeys + ' / ' + store.previewAfterReset);
  ok(store.failSet === true && store.afterFailMem === false && store.afterFailRaw === store.beforeFail && store.throwCount === 1,
    '写入失败: 本次页面内内存状态仍生效, 不回滚, 存储保持旧值', JSON.stringify({ mem: store.afterFailMem, raw: store.afterFailRaw }));
  ok(store.toastShown === true && /刷新后可能恢复默认/.test(store.toastText || '') && store.saveWarned === true,
    '写入失败给一次简短错误提示, 说明刷新后可能恢复默认', store.toastText);
  ok(store.silentSet === true && store.silentMem === false && store.silentStored && store.silentStored.m.dur === true && store.silentToast === true,
    '写入静默失败(setItem 不抛也不存): 读回校验判失败, 本次内存仍生效并给提示', { mem: store.silentMem, stored: store.silentStored && store.silentStored.m.dur, toast: store.silentToast });
  await EV('(function(){var t=document.getElementById("toast"); if(t){ t.hidden=true; t.textContent=""; } homeGridCardPrefs=homeGridCardDefaults(); saveHomeGridCardPrefs(); applyHomeGridCardPrefs(); if(homeGridCardRendered) renderHomeGridCardSection(); return true;})()');
  await EV('try { localStorage.removeItem("fb-grid-size"); localStorage.removeItem("fb-list-size"); localStorage.removeItem("fb-theme"); } catch (_) {}; homeGridCardPrefs = homeGridCardDefaults(); saveHomeGridCardPrefs(); true');

  /* ================================================================
     3. 设置分区结构, 控件, 预览框 (桌面 /settings)
     ================================================================ */
  console.log('\n== 3. 设置分区结构, 5 个控件与预览框 ==');
  await openHomeGrid();
  const sec0 = JSON.parse(await EV(`(function(){
    var nav = document.getElementById('spNav');
    var btn = nav.querySelector('[data-sec="homegrid"]');
    var prev = btn ? btn.previousElementSibling : null;
    var next = btn ? btn.nextElementSibling : null;
    var sec = document.getElementById('spHomeGrid');
    var head = sec.querySelector('.sp-sechd');
    var prevBox = document.getElementById('spHgcPrev');
    var ctlHead = sec.querySelector('.hgc-ctl-head');
    var ctlList = document.getElementById('spHgcControls');
    var foot = sec.querySelector('.sp-foot');
    return JSON.stringify({
      btn: !!btn, btnTitle: btn ? btn.querySelector('.nvl').textContent : '',
      btnSub: btn ? btn.querySelector('.nvd').textContent : '',
      prevIsCue: !!(prev && prev.dataset && prev.dataset.sec === 'cue'),
      nextIsGroup: !!(next && next.classList && next.classList.contains('navgrp') && next.textContent.trim() === '管理'),
      h2: sec.querySelector('h2').textContent,
      icSvg: !!sec.querySelector('.sp-sechd-ic svg'),
      prevTop: prevBox.getBoundingClientRect().top, ctlTop: ctlHead.getBoundingClientRect().top,
      listTop: ctlList.getBoundingClientRect().top, footTop: foot.getBoundingClientRect().top,
      metaText: (head.querySelector('.sp-sechd-meta') || {}).textContent || '',
      actText: (head.querySelector('.sp-sechd-act') || {}).textContent || ''
    });
  })()`));
  ok(sec0.btn && sec0.btnTitle === '主页卡片' && sec0.btnSub === '预览 / 角标 / 更多操作按钮',
    '导航: 常用组存在 "主页卡片" 标题与副标题', sec0);
  ok(sec0.prevIsCue && sec0.nextIsGroup, '导航顺序: 排在 "字幕样式" 之后, "管理" 分组之前', sec0);
  ok(sec0.h2 === '主页卡片' && sec0.icSvg, '分区标题由导航同步, 图标已挂载');
  ok(sec0.prevTop < sec0.ctlTop && sec0.ctlTop <= sec0.listTop && sec0.listTop < sec0.footTop,
    '结构: 上方预览框 -> 控制项标题 -> 5 个开关 -> 底部恢复默认', [sec0.prevTop, sec0.ctlTop, sec0.listTop, sec0.footTop]);
  ok(!/仅当前浏览器/.test(sec0.metaText + sec0.actText), '标题行无 "仅当前浏览器" 胶囊', sec0.metaText);

  const ctl0 = await ctlProbe();
  ok(ctl0.rows.length === 5 && ctl0.rows.map((r) => r.key).join(',') === 'tag,prog,res,dur,more',
    '同时可见 5 个开关, 顺序: 类型角标, 转封装/转码进度角标, 图片分辨率角标, 视频时长角标, 更多操作按钮', ctl0.rows.map((r) => r.key));
  ok(ctl0.rows.map((r) => r.term + '/' + r.noun).join(',') === '类型/角标,转封装/转码进度/角标,图片分辨率/角标,视频时长/角标,更多操作/按钮',
    '主名称分段: 类型/角标, 转封装/转码进度/角标, 图片分辨率/角标, 视频时长/角标, 更多操作/按钮', ctl0.rows.map((r) => r.term + '/' + r.noun));
  ok(ctl0.rows.map((r) => r.hint).join('|') === '文件夹图标, 文件扩展名, 播放标识|任务进行中显示进度|右下角显示分辨率|右下角显示时长|卡片右侧的 ⋮ 按钮',
    '五项副称逐字正确', ctl0.rows.map((r) => r.hint));
  ok(ctl0.rows.every((r) => !/[\uFF0C\u3002\uFF1B\uFF1A\u3001\uFF01\uFF1F\uFF08\uFF09]/.test(r.hint)),
    '副称不含中文标点');
  ok(ctl0.rows.every((r) => near(r.termW, 8.5 * r.bFont, 0.6)),
    '限定词列宽 = 8.5em (约 106px)', ctl0.rows.map((r) => r.termW + '/' + (8.5 * r.bFont)));
  ok(ctl0.rows.every((r) => near(r.termLeft, ctl0.rows[0].termLeft, 0.5) && near(r.nounLeft, ctl0.rows[0].nounLeft, 0.5)),
    '限定词左对齐, 五项尾词 "角标/按钮" 在同一列上下对齐', ctl0.rows.map((r) => [r.termLeft, r.nounLeft]));
  ok(ctl0.rows.every((r) => r.segClass === 'sp-seg' && near(r.segW, 104, 0.6) && near(r.segH, 32, 0.6) && r.btns.length === 2
    && r.btns.every((b) => near(b.w, 50.5, 0.6) && near(b.h, 30, 0.6)) && near(r.btns[0].w, r.btns[1].w, 0.6)),
    '控件为纯 .sp-seg: 外框 104x32, 每格约 50.5x30, 两格等宽, 对齐自动寻找封面', ctl0.rows.map((r) => [r.segW, r.segH, r.btns.map((b) => [b.w, b.h])]));
  ok(ctl0.rows.every((r) => r.btns[0].pressed === 'false' && r.btns[1].pressed === 'true'
    && r.btns[1].bg !== 'rgba(0, 0, 0, 0)' && r.btns[1].color === 'rgb(255, 255, 255)'),
    '默认 15 项全开: 开启格 aria-pressed=true 且为强调色实底白字, 关闭格未选中', ctl0.rows.map((r) => r.btns.map((b) => [b.pressed, b.bg, b.color])));
  ok(ctl0.rows.every((r) => /^(大号|中号|小号|批量设置) .+ (开启|关闭)$/.test(r.btns[0].label) && r.btns[0].label !== r.btns[1].label),
    '每格 aria-label 含档位, 控制项与当前选项', ctl0.rows.map((r) => r.btns.map((b) => b.label)));
  const moreRow = ctl0.rows[4];
  ok(moreRow.hintHasSvg && moreRow.glyphCircles === 3 && near(moreRow.glyphBox.w, 17, 1.2) && near(moreRow.glyphBox.h, 17, 1.2)
    && near(moreRow.glyphBox.cy, moreRow.smallCy, 1.5),
    '更多操作副称的 ⋮ 为内联 SVG 三圆点 (viewBox 0 0 4 16, r=1.15), 17px 小底框与文字垂直居中',
    { box: moreRow.glyphBox, smallCy: moreRow.smallCy, circles: moreRow.glyphCircles });
  ok(!ctl0.hasRo && !ctl0.hasNote && ctl0.ctlHeadText.trim() === '小号设置',
    '无只读标, 无保存说明, 控制项标题只显示档位 "小号设置" (无状态文案)', ctl0.ctlHeadText);

  const pv0 = await pvProbe();
  ok(pv0.title === '小号设置' && pv0.cards.length === 3 && pv0.slots.length === 0,
    '默认(无 fb-grid-size) 初始预览档位为小号: 单档展示 3 张代表卡片', pv0.title);
  ok(pv0.cards.map((c) => c.name).join(',') === 'Folder,Picture.jpg,video.mp4',
    '代表卡片: Folder, Picture.jpg, video.mp4', pv0.cards.map((c) => c.name));
  ok(pv0.cards.every((c) => near(c.card.w, 114, 1) && near(c.card.w, c.card.h, 1.2)),
    '小号单档预览卡片 114px 且 1:1', pv0.cards.map((c) => [c.card.w, c.card.h]));
  ok(near(pv0.cards[1].card.left - pv0.cards[0].card.right, 10, 1.2) && near(pv0.cards[2].card.left - pv0.cards[1].card.right, 10, 1.2),
    '小号单档预览 gap = 10px', [pv0.cards[1].card.left - pv0.cards[0].card.right, pv0.cards[2].card.left - pv0.cards[1].card.right]);
  const gap0 = pv0.toolbar ? pv0.cards[0].card.top - pv0.toolbar.bottom : -1;
  ok(pv0.toolbar && near(gap0, 43.5, 1),
    '桌面小号在固定预览框内容区居中: 工具栏底到卡片顶约 43.5px, 不再贴边', { gap: gap0, toolbar: pv0.toolbar, cardTop: pv0.cards[0].card.top });
  const cF = pv0.cards[0], cP = pv0.cards[1], cV = pv0.cards[2];
  const svgConst = await EV('IMG_PLACEHOLDER_SVG');
  const svgNorm = await EV('(function(){var d=document.createElement("div"); d.innerHTML=IMG_PLACEHOLDER_SVG; return d.querySelector("svg.ico-img").outerHTML;})()');
  ok(cF.ico && cF.ico.text === '📁' && cF.tag && cF.tag.text === '📁' && cF.tag.shown && cF.res === null && cF.dur === null,
    'Folder: 中心 📁, 类型角标 📁, 无右下角标', cF);
  ok(cP.ico && cP.ico.svg && cP.svgOuter === svgNorm && (cP.svgOuter.match(/<(rect|circle|path)\b/g) || []).length === 8
    && /class="ico-img"/.test(cP.svgOuter) && /viewBox="0 0 48 48"/.test(cP.svgOuter) && !/currentColor|--fg2/.test(cP.svgOuter),
    'Picture.jpg: 复用唯一彩色 SVG 照片相框(与 IMG_PLACEHOLDER_SVG 序列化一致, 8 个图元)',
    { actual: cP.svgOuter, expected: svgNorm, sameConst: svgConst.length });
  ok(cP.tag && cP.tag.text === 'JPG' && cP.tag.shown && cP.res && cP.res.text === '1920x1080' && cP.res.shown && cP.dur === null,
    'Picture.jpg: JPG 类型角标 + 1920x1080 图片分辨率角标', { tag: cP.tag, res: cP.res });
  ok(cV.ico && cV.ico.text === '🎬' && cV.jb && cV.jb.shown && /转封装/.test(cV.jb.text)
    && cV.dur && cV.dur.text === '02:18' && cV.dur.shown && cV.tag && !cV.tag.shown,
    'video.mp4: 🎬 + 进度角标 + 时长 02:18; 进度显示时 ▶ 类型角标让位', { jb: cV.jb, dur: cV.dur, tag: cV.tag });
  ok(cF.more && cF.more.shown && cP.more && cP.more.shown && cV.more && cV.more.shown
    && cF.more.bottomFromCard > 0 && cF.more.rightFromCard > 0,
    '三张预览卡片均带更多操作按钮, 桌面端位于文字区右下角', [cF.more, cV.more]);
  ok(pv0.btns.length === 4 && pv0.btns.map((b) => b.size).join(',') === 'l,m,s,all'
    && pv0.btns.map((b) => b.text).join(',') === '大号,中号,小号,批量设置'
    && pv0.btns.every((b) => b.countHidden === true),
    '预览右上角: 大号/中号/小号 + 批量设置, 全部开启时计数标记隐藏', pv0.btns.map((b) => b.text));
  ok(pv0.btns.filter((b) => b.pressed === 'true').map((b) => b.size).join(',') === 's',
    '初始 aria-pressed 落在小号', pv0.btns.map((b) => [b.size, b.pressed]));
  await EV('setThemeMode("dark"); true'); await sleep(250);
  await snap('01-section-default-dark.png', 1280, 900, 1);

  /* 三档切换: 宽度 164/138/114, gap 10/9/10; 手动切换不改主页档位或 fb-grid-size */
  await EV('localStorage.setItem("fb-grid-size","m"); localStorage.setItem("fb-list-size","l"); true');
  const beforeSwitch = await EV('JSON.stringify({gs: state.gridSize, ls: state.listSize, key: localStorage.getItem("fb-grid-size")})');
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="l"]\').click(); true');
  await sleep(150);
  const pvL = await pvProbe();
  ok(pvL.title === '大号设置' && pvL.cards.every((c) => near(c.card.w, 164, 1)) && near(pvL.cards[1].card.left - pvL.cards[0].card.right, 10, 1.2),
    '切到大号: 卡片 164px, gap 10, 标题 "大号设置"', pvL.cards.map((c) => c.card.w));
  await snap('06-preview-size-l.png', 1280, 900, 1);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="m"]\').click(); true');
  await sleep(150);
  const pvM = await pvProbe();
  ok(pvM.title === '中号设置' && pvM.cards.every((c) => near(c.card.w, 138, 1)) && near(pvM.cards[1].card.left - pvM.cards[0].card.right, 9, 1.2),
    '切到中号: 卡片 138px, gap 9, 标题 "中号设置"', pvM.cards.map((c) => c.card.w));
  await snap('07-preview-size-m.png', 1280, 900, 1);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true');
  await sleep(150);
  const afterSwitch = JSON.parse(await EV('JSON.stringify({gs: state.gridSize, ls: state.listSize, key: localStorage.getItem("fb-grid-size")})'));
  ok(afterSwitch.gs === JSON.parse(beforeSwitch).gs && afterSwitch.ls === JSON.parse(beforeSwitch).ls
    && afterSwitch.key === 'm',
    '手动切换预览档位不写回 state.gridSize / fb-grid-size / fb-list-size', { before: JSON.parse(beforeSwitch), after: afterSwitch });
  await snap('08-preview-size-s.png', 1280, 900, 1);

  /* 初始预览档位跟随 fb-grid-size: m/l 重新加载 */
  for (const gs of ['m', 'l']) {
    await EV(`localStorage.setItem('fb-grid-size', '${gs}'); true`);
    await openSettings();
    await openHomeGrid();
    const p = await pvProbe();
    const wantTitle = gs === 'm' ? '中号设置' : '大号设置';
    ok(p.title === wantTitle && p.btns.filter((b) => b.pressed === 'true')[0].size === gs,
      'fb-grid-size=' + gs + ' 时重新打开设置, 初始预览档位跟随为 ' + wantTitle, p.title);
    await snap(gs === 'm' ? '04-initial-m.png' : '05-initial-l.png', 1280, 900, 1);
  }
  await EV('localStorage.setItem("fb-grid-size","s"); true');
  await openSettings();
  await openHomeGrid();
  const pInitS = await pvProbe();
  ok(pInitS.title === '小号设置' && pInitS.btns.filter((b) => b.pressed === 'true')[0].size === 's',
    'fb-grid-size=s 时初始预览档位为小号', pInitS.title);
  await snap('03-initial-s.png', 1280, 900, 1);

  /* ================================================================
     4. 开关/计数/批量/混合态/预览即时更新
     ================================================================ */
  console.log('\n== 4. 开关, 计数, 批量设置与混合态 ==');
  const netMark1 = netReq.length;
  /* 点击真实 UI: 小号 类型角标 -> 关闭 */
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const ctl1 = await ctlProbe();
  const pv1 = await pvProbe();
  const raw1 = JSON.parse(await EV('localStorage.getItem("fb-home-grid-cards")'));
  ok(raw1.s.tag === false && raw1.m.tag === true && raw1.l.tag === true, '点击小号 类型角标 关闭: 只写 s.tag=false', raw1);
  ok(ctl1.rows[0].btns[0].pressed === 'true' && ctl1.rows[0].btns[1].pressed === 'false', '控件即时切到关闭选中');
  ok(pv1.btns.find((b) => b.size === 's').count === '1' && pv1.btns.find((b) => b.size === 's').countHidden === false
    && pv1.btns.find((b) => b.size === 'm').countHidden === true && pv1.btns.find((b) => b.size === 'l').countHidden === true
    && pv1.btns.find((b) => b.size === 'all').count === '1',
    '档位计数: 小号显示 1, 中/大号隐藏, 批量设置显示合计 1', pv1.btns.map((b) => [b.size, b.count, b.countHidden]));
  ok(pv1.cards.every((c) => c.tag === null || !c.tag.shown), '预览即时隐藏三张卡片的类型角标', pv1.cards.map((c) => c.tag && c.tag.shown));
  ok(pv1.cards[2].jb && pv1.cards[2].jb.shown, '类型角标关闭不影响进度角标', pv1.cards[2].jb);
  await snap('11-count-off.png', 1280, 900, 1);
  /* 进度角标关闭 -> video 显示 ▶ 类型角标; 再开类型角标? 先测四组合 */
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="1"]\').click(); true');
  await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="prog"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const pv2 = await pvProbe();
  ok(pv2.cards[2].jb && !pv2.cards[2].jb.shown && pv2.cards[2].tag && pv2.cards[2].tag.shown && pv2.cards[2].tag.text === '▶',
    '小号关闭进度角标且类型角标开启: 预览 video 显示 ▶ 类型角标', { jb: pv2.cards[2].jb, tag: pv2.cards[2].tag });
  await snap('13-progress-off-tag-shown.png', 1280, 900, 1);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="prog"][data-hgc-val="1"]\').click(); true');
  await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="res"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const pv3 = await pvProbe();
  ok(pv3.cards[1].res && !pv3.cards[1].res.shown && pv3.cards[2].dur && pv3.cards[2].dur.shown,
    '小号关闭图片分辨率: 只隐藏 Picture.jpg 分辨率, video 时长仍显示', { pic: pv3.cards[1].res, vid: pv3.cards[2].dur });
  await snap('14-res-off.png', 1280, 900, 1);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="res"][data-hgc-val="1"]\').click(); true');
  await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="dur"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const pv4 = await pvProbe();
  ok(pv4.cards[2].dur && !pv4.cards[2].dur.shown && pv4.cards[1].res && pv4.cards[1].res.shown,
    '小号关闭视频时长: 只隐藏 video 时长, Picture.jpg 分辨率仍显示', { pic: pv4.cards[1].res, vid: pv4.cards[2].dur });
  await snap('15-dur-off.png', 1280, 900, 1);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="dur"][data-hgc-val="1"]\').click(); true');
  await sleep(100);
  /* 更多操作按钮关闭: 预览按钮隐藏, 文字右内边距归零 */
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="more"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const pv5 = await pvProbe();
  ok(pv5.cards.every((c) => !c.more || !c.more.shown) && pv5.cards.every((c) => c.namePad === '0px' && (c.subPad === null || c.subPad === '0px')),
    '小号关闭更多操作按钮: 预览按钮隐藏, 名称/副信息右内边距归零', pv5.cards.map((c) => [c.more && c.more.shown, c.namePad, c.subPad]));
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="more"][data-hgc-val="1"]\').click(); true');
  await sleep(100);
  const newReqs1 = netReq.slice(netMark1).filter((r) => !/^GET|^HEAD|^OPTIONS$/.test(r.method));
  ok(newReqs1.length === 0, '开关切换不产生任何服务端保存请求 (无 POST/PUT/PATCH/DELETE)', newReqs1.map((r) => r.method + ' ' + r.url));
  ok(!/(^|;\s*)fb-home-grid-cards=/.test(await EV('document.cookie')), '不写 Cookie');

  /* 批量设置: 固定三槽映射, 混合态, 写入三档 */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true');
  await sleep(180);
  const pvB0 = await pvProbe();
  const ctlB0 = await ctlProbe();
  ok(pvB0.title === '批量设置' && pvB0.slots.length === 3
    && pvB0.slots.map((s) => s.size + ':' + s.kind + ':' + s.lab).join(',') === 'l:folder:大号,m:image:中号,s:video:小号'
    && pvB0.cards.map((c) => c.name).join(',') === 'Folder,Picture.jpg,video.mp4',
    '批量预览固定三槽: 左大号 Folder, 中中号 Picture.jpg, 右小号 video.mp4, 各带档位标签',
    { slots: pvB0.slots, names: pvB0.cards.map((c) => c.name) });
  ok(near(pvB0.cards[0].card.w, 164, 1) && near(pvB0.cards[1].card.w, 138, 1) && near(pvB0.cards[2].card.w, 114, 1)
    && near(pvB0.cards[1].card.left - pvB0.cards[0].card.right, 14, 1.5) && near(pvB0.cards[2].card.left - pvB0.cards[1].card.right, 14, 1.5),
    '批量槽宽 164/138/114, gap 14, 底部对齐', pvB0.cards.map((c) => c.card.w));
  ok(pvB0.cards[2].ico && near(pvB0.cards[2].ico.fs, 32, 0.5) && near(pvB0.cards[0].ico.fs, 38, 0.5)
    && pvB0.cards[2].tag && near(pvB0.cards[2].tag.fs, 7.5, 0.3) && pvB0.cards[2].jb && near(pvB0.cards[2].jb.fs, 7.5, 0.3)
    && pvB0.cards[2].dur && near(pvB0.cards[2].dur.fs, 7.5, 0.3) && near(pvB0.cards[0].tag.fs, 8.5, 0.3)
    && pvB0.cards[2].subSpans[1] === 'none',
    '小号槽沿用单档小号图标字号(32), 角标字号 7.5 与副信息规则(末段隐藏)', { ico: pvB0.cards.map((c) => c.ico && c.ico.fs), fs: pvB0.cards.map((c) => c.tag && c.tag.fs), spans: pvB0.cards[2].subSpans });
  ok(pvB0.cards[0].tag.shown && pvB0.cards[1].tag.shown && !pvB0.cards[2].tag.shown && pvB0.cards[2].jb.shown
    && pvB0.cards[1].res.shown && pvB0.cards[2].dur.shown && pvB0.cards.every((c) => c.more && c.more.shown),
    '批量默认: 三张卡片按各自档位全开显示(进度占位时 video 的 ▶ 让位)', pvB0.cards.map((c) => c.cls));
  ok(ctlB0.rows.every((r) => r.btns[1].pressed === 'true' && r.btns[0].pressed === 'false' && r.mixHidden === true)
    && ctlB0.ctlHeadText.trim() === '批量设置',
    '批量默认: 三档全开 -> 开启选中, 无混合提示, 标题只显示 "批量设置"', ctlB0.ctlHeadText);
  await snap('09-batch-default.png', 1280, 900, 1);

  /* 单档修改造成批量混合态: 大号关 tag, 中号关 res, 小号关 dur */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="l"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="0"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="m"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="res"][data-hgc-val="0"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="dur"][data-hgc-val="0"]\').click(); true'); await sleep(100);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true'); await sleep(180);
  const pvB1 = await pvProbe();
  const ctlB1 = await ctlProbe();
  const bRows = ctlB1.rows;
  ok(bRows[0].btns[0].pressed === 'false' && bRows[0].btns[1].pressed === 'false' && bRows[0].mixShown === true && bRows[0].mixText === '三档不一致',
    '批量混合态(tag): 三档不一致时两格都不选中并显示 "三档不一致"', bRows[0]);
  ok(bRows[2].btns[0].pressed === 'false' && bRows[2].btns[1].pressed === 'false' && bRows[2].mixShown === true
    && bRows[3].btns[0].pressed === 'false' && bRows[3].btns[1].pressed === 'false' && bRows[3].mixShown === true
    && bRows[1].btns[1].pressed === 'true' && bRows[1].mixShown === false,
    '批量混合态(res/dur): 不一致项两格都不选中; 三档全开的 prog 仍选中开启', bRows.map((r) => [r.key, r.mixShown, r.btns.map((b) => b.pressed)]));
  ok(pvB1.cards[0].tag && !pvB1.cards[0].tag.shown && pvB1.cards[1].res && !pvB1.cards[1].res.shown
    && pvB1.cards[2].dur && !pvB1.cards[2].dur.shown && pvB1.cards[2].jb.shown
    && pvB1.cards[1].tag && pvB1.cards[1].tag.shown,
    '批量预览按槽位各自状态: 大号 Folder 无 tag, 中号 Picture 无 res 但有 JPG, 小号 video 无 dur 但有进度', pvB1.cards.map((c) => c.cls));
  ok(pvB1.btns.find((b) => b.size === 'l').count === '1' && pvB1.btns.find((b) => b.size === 'm').count === '1'
    && pvB1.btns.find((b) => b.size === 's').count === '1' && pvB1.btns.find((b) => b.size === 'all').count === '3',
    '计数: 大/中/小各 1, 批量合计 3', pvB1.btns.map((b) => [b.size, b.count, b.countHidden]));
  await snap('10-batch-mixed.png', 1280, 900, 1);

  /* 批量点击只影响对应项的三档 */
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="0"]\').click(); true');
  await sleep(120);
  const afterBatchOff = JSON.parse(await EV('JSON.stringify(homeGridCardPrefs)'));
  const ctlB2 = await ctlProbe();
  ok(afterBatchOff.l.tag === false && afterBatchOff.m.tag === false && afterBatchOff.s.tag === false
    && afterBatchOff.l.res === true && afterBatchOff.m.res === false && afterBatchOff.l.dur === true,
    '批量点击 tag 关闭: 三档 tag 同时为 false, 其他项不变', afterBatchOff);
  ok(ctlB2.rows[0].btns[0].pressed === 'true' && ctlB2.rows[0].btns[1].pressed === 'false' && ctlB2.rows[0].mixShown === false,
    '批量 tag 全关后: 关闭选中, 混合提示消失', ctlB2.rows[0]);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="1"]\').click(); true');
  await sleep(120);
  const afterBatchOn = JSON.parse(await EV('JSON.stringify(homeGridCardPrefs)'));
  ok(afterBatchOn.l.tag === true && afterBatchOn.m.tag === true && afterBatchOn.s.tag === true, '批量点击 tag 开启: 三档同时为 true');
  /* 批量预览槽位隔离: 大号关闭更多按钮只影响 Folder 槽 */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="l"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="more"][data-hgc-val="0"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true'); await sleep(150);
  const pvB2 = await pvProbe();
  ok(pvB2.cards[0].more && !pvB2.cards[0].more.shown && pvB2.cards[1].more.shown && pvB2.cards[2].more.shown,
    '批量预览槽位隔离: 大号关闭更多按钮只隐藏 Folder 槽, Picture/video 槽保持自身状态', pvB2.cards.map((c) => c.more && c.more.shown));
  /* 中号关分辨率只影响 Picture 槽, 小号关时长只影响 video 槽 */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="m"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="res"][data-hgc-val="0"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="dur"][data-hgc-val="0"]\').click(); true'); await sleep(90);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true'); await sleep(150);
  const pvB3 = await pvProbe();
  ok(pvB3.cards[1].res && !pvB3.cards[1].res.shown && pvB3.cards[2].dur && !pvB3.cards[2].dur.shown && pvB3.cards[2].jb.shown,
    '批量预览: 中号关闭分辨率只隐藏 Picture.jpg 分辨率, 小号关闭时长只隐藏 video 时长', { picRes: pvB3.cards[1].res, vidDur: pvB3.cards[2].dur });
  /* 批量模式下继续把全部 15 项关掉 (逐项点击关闭) */
  for (const key of ['tag', 'prog', 'res', 'dur', 'more']) {
    const st = await EV(`homeGridCardPrefs.s[${JSON.stringify(key)}] || homeGridCardPrefs.m[${JSON.stringify(key)}] || homeGridCardPrefs.l[${JSON.stringify(key)}]`);
    if (st) { await EV(`document.querySelector('#spHgcControls button[data-hgc-item="${key}"][data-hgc-val="0"]').click(); true`); await sleep(70); }
  }
  const pvAllOff = await pvProbe();
  const allOff = JSON.parse(await EV('JSON.stringify(homeGridCardPrefs)'));
  ok(allOff.s.tag === false && allOff.m.tag === false && allOff.l.tag === false && allOff.s.prog === false && allOff.m.prog === false && allOff.l.prog === false
    && allOff.s.res === false && allOff.m.res === false && allOff.l.res === false && allOff.s.dur === false && allOff.m.dur === false && allOff.l.dur === false
    && allOff.s.more === false && allOff.m.more === false && allOff.l.more === false,
    '批量模式逐项关闭后 15 个状态全部为 false', allOff);
  ok(pvAllOff.btns.map((b) => b.count).join(',') === '5,5,5,15'
    && pvAllOff.btns.every((b) => b.countHidden === false),
    '全部关闭时计数: 大号 5 / 中号 5 / 小号 5 / 批量设置 15', pvAllOff.btns.map((b) => [b.size, b.count, b.countHidden]));
  await snap('12-batch-all-off.png', 1280, 900, 1);

  /* ================================================================
     5. 恢复默认 lv1 提醒框: 文案, 焦点, 取消/Esc/遮罩/确认, 批量模式保留
     ================================================================ */
  console.log('\n== 5. 恢复默认提醒框 ==');
  const dlgProbe = () => EV(`(function(){
    var m = document.getElementById('spAsk');
    var dlg = m.querySelector('.sp-dlg');
    var tier = document.getElementById('spAskTier');
    var form = document.getElementById('spAskForm');
    var okb = document.getElementById('spAskOk'), cancel = document.getElementById('spAskCancel');
    return JSON.stringify({
      hidden: m.hidden, cls: dlg.className, role: dlg.getAttribute('role'),
      title: document.getElementById('spAskTitleTxt').textContent,
      tierHidden: tier.hidden, tier: tier.textContent,
      msg: (form.querySelector('.alert-msg') || {}).textContent || '',
      note: (form.querySelector('.occ-conv') || {}).textContent || '',
      okText: okb.textContent, cancelText: cancel.textContent,
      focus: document.activeElement ? document.activeElement.id : '',
      okBg: getComputedStyle(okb).backgroundColor
    });
  })()`).then((s) => JSON.parse(s));
  const resetBtnReady = await EV('!document.getElementById("spHgcReset").disabled');
  ok(resetBtnReady === true, '15 项全关时恢复默认按钮可用');
  await snap('25-reset-before.png', 1280, 900, 1);
  await EV('document.getElementById("spHgcReset").click(); true');
  await sleep(180);
  const dlg1 = await dlgProbe();
  ok(dlg1.hidden === false && /alert/.test(dlg1.cls) && /lv1/.test(dlg1.cls) && dlg1.role === 'alertdialog',
    '点击恢复默认先弹 lv1 提醒框 (alertdialog)', dlg1);
  ok(dlg1.title === '恢复默认' && dlg1.tierHidden === false && dlg1.tier === '提醒'
    && dlg1.msg === '把主页卡片恢复成默认值?' && dlg1.note === '五项设置在三档下全部回到开启. 这些值只存在这台电脑的浏览器里, 随时可以再调.'
    && dlg1.cancelText === '取消' && dlg1.okText === '恢复',
    '提醒框文案逐字: 标题/提醒胶囊/主问句/说明/取消/恢复', dlg1);
  ok(dlg1.focus === 'spAskCancel', '默认焦点在 [取消]', dlg1.focus);
  await snap('23-reset-dialog-dark.png', 1280, 900, 1);
  /* 点遮罩不关闭不重置 */
  await EV('document.getElementById("spAsk").click(); true');
  await sleep(120);
  const dlgMask = await dlgProbe();
  ok(dlgMask.hidden === false && (await EV('homeGridCardTotalOff()')) === 15,
    '点击遮罩不关闭提醒框, 不重置任何状态', dlgMask.hidden);
  /* Esc 取消不重置, 焦点回恢复默认按钮 */
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(220);
  const afterEsc = JSON.parse(await EV('JSON.stringify({hidden: document.getElementById("spAsk").hidden, off: homeGridCardTotalOff(), focus: document.activeElement.id})'));
  ok(afterEsc.hidden === true && afterEsc.off === 15 && afterEsc.focus === 'spHgcReset',
    'Esc 关闭提醒框且不重置, 焦点返回恢复默认按钮', afterEsc);
  /* 取消按钮不重置 */
  await EV('document.getElementById("spHgcReset").click(); true'); await sleep(150);
  await EV('document.getElementById("spAskCancel").click(); true'); await sleep(180);
  const afterCancel = JSON.parse(await EV('JSON.stringify({hidden: document.getElementById("spAsk").hidden, off: homeGridCardTotalOff(), focus: document.activeElement.id})'));
  ok(afterCancel.hidden === true && afterCancel.off === 15 && afterCancel.focus === 'spHgcReset',
    '取消关闭提醒框且不重置, 焦点返回恢复默认按钮', afterCancel);
  /* 确认恢复: 保留批量模式, 焦点回当前预览档位按钮(批量设置), 15 项全开, 计数清空, 按钮置灰 */
  await EV('document.getElementById("spHgcReset").click(); true'); await sleep(150);
  await EV('document.getElementById("spAskOk").click(); true');
  await sleep(300);
  const afterOk = JSON.parse(await EV(`JSON.stringify({
    hidden: document.getElementById('spAsk').hidden,
    prefs: homeGridCardPrefs, raw: JSON.parse(localStorage.getItem('fb-home-grid-cards')),
    off: homeGridCardTotalOff(), disabled: document.getElementById('spHgcReset').disabled,
    focus: document.activeElement ? (document.activeElement.dataset ? document.activeElement.dataset.hgcSize || document.activeElement.id : '') : '',
    title: document.getElementById('spHgcCtlTitle').textContent,
    prevCls: document.getElementById('spHgcPrev').className,
    slots: document.querySelectorAll('#spHgcGrid .hgc-pv-slot').length,
    counts: [].slice.call(document.querySelectorAll('#spHgcSizes .hgc-count')).map(function(c){ return c.hidden ? 'h' : c.textContent; })
  })`));
  ok(afterOk.hidden === true && afterOk.off === 0 && allTrue(afterOk.prefs) && allTrue(afterOk.raw) && afterOk.disabled === true,
    '确认恢复: 15 项全部写回开启, 存储同步, 恢复默认按钮置灰', { off: afterOk.off, disabled: afterOk.disabled });
  ok(afterOk.title === '批量设置' && afterOk.slots === 3 && /batch/.test(afterOk.prevCls) && afterOk.focus === 'all',
    '确认恢复后仍停留在批量设置模式, 预览为三槽, 焦点返回当前预览档位按钮(批量设置)', { title: afterOk.title, focus: afterOk.focus, cls: afterOk.prevCls });
  ok(afterOk.counts.join(',') === 'h,h,h,h', '恢复默认后所有档位计数标记清空', afterOk.counts);
  const pvAfterReset = await pvProbe();
  ok(pvAfterReset.cards[0].tag.shown && pvAfterReset.cards[1].tag.shown && !pvAfterReset.cards[2].tag.shown
    && pvAfterReset.cards[2].jb.shown && pvAfterReset.cards[1].res.shown && pvAfterReset.cards[2].dur.shown
    && pvAfterReset.cards.every((c) => c.more && c.more.shown),
    '恢复默认后预览三张卡片全部元素重新显示(进度占位时 video 的 ▶ 让位)', pvAfterReset.cards.map((c) => c.cls));
  await snap('26-reset-after.png', 1280, 900, 1);
  const noToast = await EV('(function(){var t=document.getElementById("toast"); return !t || t.hidden;})()');
  ok(noToast === true, '正常开关/批量/恢复默认均不显示视觉 toast');

  /* 浅色主题 + 恢复默认提醒框浅色截图, 以及主题可辨识 */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(150);
  await EV('setThemeMode("light"); true'); await sleep(300);
  const themeProbe = async () => JSON.parse(await EV('JSON.stringify({theme: document.documentElement.dataset.theme, prevBg: getComputedStyle(document.getElementById("spHgcPrev")).backgroundColor, cardBg: getComputedStyle(document.querySelector("#spHgcGrid .hgc-card")).backgroundColor, nameColor: getComputedStyle(document.querySelector("#spHgcGrid .hgc-card .name")).color, toolbarBg: getComputedStyle(document.querySelector("#spHgcPrev .sp-scenes")).backgroundColor, toolbarBorder: getComputedStyle(document.querySelector("#spHgcPrev .sp-scenes")).borderTopColor, toolbarOff: getComputedStyle(document.querySelector("#spHgcPrev .sp-scenes button[aria-pressed=\\"false\\"]")).color, toolbarOnBg: getComputedStyle(document.querySelector("#spHgcPrev .sp-scenes button[aria-pressed=\\"true\\"]")).backgroundColor, toolbarOnColor: getComputedStyle(document.querySelector("#spHgcPrev .sp-scenes button[aria-pressed=\\"true\\"]")).color, sepBg: getComputedStyle(document.querySelector("#spHgcPrev .hgc-sep")).backgroundColor})'));
  const themeLight = await themeProbe();
  await snap('02-section-default-light.png', 1280, 900, 1);
  await setPref('all', 'tag', false); await sleep(120);
  await EV('document.getElementById("spHgcReset").click(); true'); await sleep(180);
  await snap('24-reset-dialog-light.png', 1280, 900, 1);
  await EV('document.getElementById("spAskCancel").click(); true'); await sleep(150);
  await EV('resetHomeGridCardPrefs(); true'); await sleep(100);
  await EV('setThemeMode("dark"); true'); await sleep(300);
  const themeDark = await themeProbe();
  ok(themeLight.theme === 'light' && themeDark.theme === 'dark' && themeLight.prevBg !== themeDark.prevBg && themeLight.cardBg !== themeDark.cardBg && themeLight.nameColor !== themeDark.nameColor,
    '浅色/深色主题下预览框, 卡片底与文字色均可辨识且随主题变化', { light: themeLight, dark: themeDark });
  ok(themeLight.toolbarBg === 'rgba(255, 255, 255, 0.9)' && themeLight.toolbarOnBg !== themeDark.toolbarOnBg
    && themeLight.toolbarOnColor === 'rgb(255, 255, 255)' && themeLight.toolbarOff !== themeDark.toolbarOff
    && themeLight.sepBg === 'rgba(22, 32, 44, 0.18)' && themeDark.toolbarBg === 'rgba(10, 13, 18, 0.78)',
    '浅色预览工具条为浅底深字, 选中项改为强调蓝白字, 分隔线随主题; 深色主题保持原深色浮层',
    { light: themeLight, dark: themeDark });
  await snap('17-preview-dark-theme.png', 1280, 900, 1);
  await EV('setThemeMode("light"); true'); await sleep(250);
  await snap('18-preview-light-theme.png', 1280, 900, 1);
  await EV('setThemeMode("dark"); true'); await sleep(250);

  /* ================================================================
     6. 真实主页网格: 五类元素, 四组合, 文字回收, 搜索/筛选, 范围排除
     ================================================================ */
  console.log('\n== 6. 主页网格五类元素, 进度/类型四组合, 文字回收 ==');
  await view(1278, 900, false, 1);
  await setUA(DESKTOP_UA, 'Win32');
  await cmd('Page.navigate', { url: BASE });
  await waitFor('document.readyState === "complete" && typeof setViewMode === "function" && !!document.getElementById("vgridcards")', 10000, 150);
  await EV('try { localStorage.removeItem("fb-home-grid-cards"); } catch (_) {}; homeGridCardPrefs = homeGridCardDefaults(); true');
  await EV('setViewMode("grid","s"); true');
  await sleep(600);
  await enterRoot();
  await homeReady();

  const cDef = {
    photo: await cardProbe('photo.png'), video: await cardProbe('movie.mp4'), note: await cardProbe('note.txt'), folder: await cardProbe('sub'),
  };
  ok(cDef.photo.tag && cDef.photo.tag.shown && cDef.photo.tag.text === 'PNG' && cDef.photo.res && cDef.photo.res.shown
    && cDef.photo.dur === null && cDef.photo.more && cDef.photo.more.shown,
    '主页默认全开: photo.png 有 PNG 类型角标, 分辨率角标, 更多按钮', cDef.photo);
  ok(cDef.video.tag && cDef.video.tag.shown && cDef.video.tag.text === '▶' && cDef.video.dur && cDef.video.dur.shown
    && cDef.video.res === null && cDef.video.more && cDef.video.more.shown,
    '主页默认全开: movie.mp4 有 ▶ 类型角标, 时长角标, 更多按钮', cDef.video);
  ok(cDef.folder.tag === null && cDef.folder.more && cDef.folder.more.shown, '无封面文件夹本来没有 .tag, 有更多按钮', cDef.folder);
  ok(!/hgc-off-/.test(cDef.photo.bodyCls), '默认 body 上没有任何 hgc-off-* 类', cDef.photo.bodyCls);

  const EXPECT_COLS = { 1278: { s: 6, m: 4, l: 3 }, 2560: { s: 12, m: 8, l: 6 } };
  for (const W of [1278, 2560]) {
    await view(W, W === 2560 ? 1100 : 900, false, 1);
    await sleep(400);
    for (const sz of ['s', 'm', 'l']) {
      await EV(`setViewMode('grid','${sz}')`); await sleep(650);
      const base = await homeLayout();
      ok(base.cols === EXPECT_COLS[W][sz] && base.overflow <= 1,
        `桌面 ${W} 网格 ${sz}: 列数 ${EXPECT_COLS[W][sz]} 且无横向溢出`, base);
      for (const item of ['tag', 'prog', 'res', 'dur', 'more']) {
        await setPref(sz, item, false); await sleep(140);
        const lay = await homeLayout();
        const p = await cardProbe('photo.png'), v = await cardProbe('movie.mp4'), f = await cardProbe('sub');
        const clsOk = new RegExp('hgc-off-' + item + '\\b').test(p.bodyCls);
        let visOk = true, scopeOk = true, extra = '';
        if (item === 'tag') {
          visOk = (!p.tag || !p.tag.shown) && (!v.tag || !v.tag.shown) && (!f.tag || !f.tag.shown);
          scopeOk = v.dur && v.dur.shown && p.res && p.res.shown && p.more.shown;
        } else if (item === 'res') {
          visOk = p.res && !p.res.shown && v.dur && v.dur.shown;
          scopeOk = p.tag.shown && v.tag.shown;
        } else if (item === 'dur') {
          visOk = v.dur && !v.dur.shown && p.res && p.res.shown;
          scopeOk = p.tag.shown && v.tag.shown;
        } else if (item === 'more') {
          visOk = p.more && !p.more.shown && v.more && !v.more.shown && f.more && !f.more.shown;
          scopeOk = p.namePad === '0px' && p.subPad === '0px' && v.namePad === '0px';
        } else if (item === 'prog') {
          /* 无任务时没有 .jbadge 节点; 有任务时的四种组合在进度专项里验. */
          visOk = !p.jb && !v.jb;
          scopeOk = p.tag.shown && v.tag.shown && p.res.shown && v.dur.shown && p.more.shown;
        }
        ok(clsOk && visOk && scopeOk && lay.cols === base.cols && near(lay.cardW, base.cardW, 0.6) && near(lay.cardH, base.cardH, 0.6)
          && lay.overflow <= 1 && near(lay.firstLeft, base.firstLeft, 0.8) && near(lay.lastRight, base.lastRight, 0.8),
          `桌面 ${W} ${sz} 关闭 ${item}: 目标元素隐藏且不误伤, 卡片尺寸/列数/居中余量/溢出不变`,
          { clsOk, visOk, scopeOk, lay, base });
        await setPref(sz, item, true); await sleep(120);
      }
      /* res/dur 交叉组合 */
      await setPref(sz, 'res', false); await setPref(sz, 'dur', false); await sleep(140);
      const both = await cardProbe('photo.png'); const bothV = await cardProbe('movie.mp4');
      ok((!both.res || !both.res.shown) && (!bothV.dur || !bothV.dur.shown) && both.tag.shown && bothV.tag.shown,
        `桌面 ${W} ${sz}: res 与 dur 同时关闭只隐藏各自右下角标, 左上角类型角标不受影响`, { p: both.res, v: bothV.dur });
      await setPref(sz, 'res', true); await setPref(sz, 'dur', true); await sleep(140);
      /* 文字宽度回收前后对照 (more on vs off) */
      await EV(`setViewMode('grid','${sz}')`); await sleep(500);
      const onP = await cardProbe('photo.png');
      await setPref(sz, 'more', false); await sleep(140);
      const offP = await cardProbe('photo.png');
      const wantDelta = sz === 's' ? 22 : 26;
      ok(onP.namePad === wantDelta + 'px' && offP.namePad === '0px' && near(offP.nameSlot - onP.nameSlot, wantDelta, 0.8)
        && (sz === 'l' ? onP.subPad === '0px' : (onP.subPad === '26px' && offP.subPad === '0px')),
        `桌面 ${W} ${sz}: 更多按钮关闭前后 name 内容槽增加 ${wantDelta}px, 卡片尺寸不变`,
        { onPad: onP.namePad, offPad: offP.namePad, onSlot: onP.nameSlot, offSlot: offP.nameSlot, onSub: onP.subPad, offSub: offP.subPad });
      await setPref(sz, 'more', true); await sleep(140);
    }
  }

  /* 三档独立: s 关 tag 不影响 m/l, 切换主页档位立即按新档位应用 */
  await view(1278, 900, false, 1); await sleep(300);
  await setPref('s', 'tag', false); await sleep(120);
  await EV('setViewMode("grid","s")'); await sleep(550);
  const sOff = await cardProbe('photo.png');
  await EV('setViewMode("grid","m")'); await sleep(550);
  const mOn = await cardProbe('photo.png');
  await EV('setViewMode("grid","l")'); await sleep(550);
  const lOn = await cardProbe('photo.png');
  await EV('setViewMode("grid","s")'); await sleep(550);
  const sOff2 = await cardProbe('photo.png');
  ok(!sOff.tag.shown && mOn.tag.shown && lOn.tag.shown && !sOff2.tag.shown
    && /hgc-off-tag/.test(sOff.bodyCls) && !/hgc-off-tag/.test(mOn.bodyCls) && !/hgc-off-tag/.test(lOn.bodyCls),
    '三档独立: 小号关类型角标后切中/大号仍显示, 切回小号隐藏; body 关闭类跟随主页档位', { s: sOff.bodyCls, m: mOn.bodyCls });
  await setPref('s', 'tag', true); await sleep(100);

  /* 搜索/筛选状态: 同一主页网格宿主 */
  await setPref('s', 'tag', false); await setPref('s', 'more', false); await sleep(140);
  await EV('runSearch("photo"); true'); await sleep(450);
  const searchCard = await cardProbe('photo.png');
  ok(!!searchCard && searchCard.tag && !searchCard.tag.shown && searchCard.more && !searchCard.more.shown,
    '搜索(本地筛选)状态下主页网格卡片同样受控: tag/more 隐藏', searchCard);
  await EV('runSearch(""); true'); await sleep(400);
  await EV('document.querySelector(\'#tabs button[data-f="image"]\').click(); true');
  await waitFor('!!window.__cardByName("photo.png") && !window.__cardByName("movie.mp4")', 6000, 150);
  const filterCard = await cardProbe('photo.png');
  ok(filterCard.tag && !filterCard.tag.shown && filterCard.more && !filterCard.more.shown && filterCard.res && filterCard.res.shown,
    '筛选(图片)状态下主页网格卡片同样受控: tag/more 隐藏, res 仍按自身开关显示', filterCard);
  await EV('document.querySelector(\'#tabs button[data-f="all"]\').click(); true');
  await waitFor('!!window.__cardByName("movie.mp4")', 6000, 150);
  await sleep(350);
  await setPref('s', 'tag', true); await setPref('s', 'more', true); await sleep(120);

  /* 列表视图不受控 */
  await setPref('s', 'tag', false); await setPref('s', 'prog', false); await setPref('s', 'res', false); await setPref('s', 'dur', false); await setPref('s', 'more', false); await sleep(140);
  await EV('setViewMode("list","s")'); await sleep(650);
  const listP = JSON.parse(await EV(`(function(){
    var row = window.__rowByName('photo.png');
    var more = row ? row.querySelector('.list-more') : null;
    var mini = row ? row.querySelector('.mini') : null;
    var tag = row ? row.querySelector('.tag') : null;
    return JSON.stringify({ row: !!row, more: more ? window.__vis(more) : null, mini: mini ? window.__vis(mini) : null, tag: tag ? window.__vis(tag) : null,
      bodyCls: document.body.className });
  })()`));
  ok(listP.row && listP.more && listP.more.shown && listP.mini && listP.mini.shown,
    '列表视图不受主页卡片偏好影响: 行内 .list-more 与缩略块仍显示', listP);
  await EV('setViewMode("grid","s")'); await sleep(650);
  await clearPrefs(); await sleep(200);

  /* 进度角标 / 类型角标四种组合 + 任务不取消 + 重开显示当前进度 */
  const rel = await EV('(function(){ var e = state.list.filter(function(x){ return x.name === "movie.mp4"; })[0]; return e ? e.rel : ""; })()');
  ok(!!rel, '找到 movie.mp4 的 rel 用于任务角标测试', rel);
  const combos = [];
  for (const tagOn of [true, false]) {
    for (const progOn of [true, false]) {
      await setPref('s', 'tag', tagOn); await setPref('s', 'prog', progOn); await sleep(90);
      const r = JSON.parse(await EV(`(function(){
        jobsByRel.set(${JSON.stringify(rel)}, { rel: ${JSON.stringify(rel)}, tier: 1, pct: 45, stage: '复制音轨' });
        patchJobBadges();
        var c = window.__cardByName('movie.mp4');
        var th = c.querySelector('.thumb');
        var tag = th.querySelector('.tag'), jb = th.querySelector('.jbadge');
        return JSON.stringify({ tag: tag ? Object.assign(window.__vis(tag), { text: tag.textContent.trim(), inline: tag.getAttribute('style') || '' }) : null,
          jb: jb ? Object.assign(window.__vis(jb), { text: jb.textContent.trim(), inline: jb.getAttribute('style') || '' }) : null, hasJob: jobsByRel.has(${JSON.stringify(rel)}) });
      })()`));
      combos.push({ tagOn, progOn, r });
    }
  }
  ok(combos[0].r.jb.shown && combos[0].r.tag && !combos[0].r.tag.shown,
    '组合 类型开/进度开: 只显示进度角标, 类型角标让位', combos[0].r);
  ok(combos[1].r.jb && !combos[1].r.jb.shown && combos[1].r.tag && combos[1].r.tag.shown,
    '组合 类型开/进度关: 显示类型角标, 进度角标隐藏', combos[1].r);
  ok(combos[2].r.jb.shown && combos[2].r.tag && !combos[2].r.tag.shown,
    '组合 类型关/进度开: 只显示进度角标', combos[2].r);
  ok(combos[3].r.jb && !combos[3].r.jb.shown && combos[3].r.tag && !combos[3].r.tag.shown,
    '组合 类型关/进度关: 左上角不显示任何角标', combos[3].r);
  ok(combos.every((c) => c.r.hasJob === true), '关闭进度角标只隐藏显示, 任务仍在 jobsByRel 中继续');
  ok(combos[0].r.tag && combos[0].r.tag.inline === '' && combos[0].r.jb && combos[0].r.jb.inline === '',
    'patchJobBadges 不写 .tag/.jbadge 的 inline display', combos[0].r.tag);
  /* 关闭进度时任务更新进度, 重开显示当前进度; 任务结束后类型角标回来 */
  await setPref('s', 'tag', true); await setPref('s', 'prog', false); await sleep(90);
  const progOffRun = JSON.parse(await EV(`(function(){
    jobsByRel.set(${JSON.stringify(rel)}, { rel: ${JSON.stringify(rel)}, tier: 2, pct: 72, stage: '视频重编码' });
    patchJobBadges();
    var c = window.__cardByName('movie.mp4'); var th = c.querySelector('.thumb');
    var tag = th.querySelector('.tag'), jb = th.querySelector('.jbadge');
    return JSON.stringify({ tag: window.__vis(tag), jb: window.__vis(jb), jbText: jb ? jb.textContent : '', hasJob: jobsByRel.has(${JSON.stringify(rel)}) });
  })()`));
  ok(progOffRun.tag.shown && !progOffRun.jb.shown && progOffRun.hasJob === true,
    '进度关闭期间任务继续推进(72%), 类型角标显示', progOffRun);
  await setPref('s', 'prog', true); await sleep(120);
  const progReOn = await cardProbe('movie.mp4');
  ok(progReOn.jb && progReOn.jb.shown && /72%/.test(progReOn.jb.text) && !progReOn.tag.shown,
    '重新开启进度角标且任务仍在: 显示当前进度 72%, 类型角标让位', progReOn.jb);
  await EV(`jobsByRel.delete(${JSON.stringify(rel)}); patchJobBadges(); true`); await sleep(150);
  const afterJob = await cardProbe('movie.mp4');
  ok(!afterJob.jb && afterJob.tag && afterJob.tag.shown && afterJob.tag.text === '▶',
    '任务结束后进度角标移除, 类型角标恢复显示', afterJob);
  /* cardHtml 在任务存在时也同时输出 .jbadge 与 .tag */
  const htmlJob = await EV(`(function(){
    var e = state.list.filter(function(x){ return x.name === 'movie.mp4'; })[0];
    jobsByRel.set(e.rel, { rel: e.rel, tier: 1, pct: 10, stage: '复制音轨' });
    var h = cardHtml(e, 0);
    jobsByRel.delete(e.rel);
    return h;
  })()`);
  ok(/class="jbadge/.test(htmlJob) && /class="tag"/.test(htmlJob) && /▶/.test(htmlJob),
    'cardHtml 在任务进行中同时输出 .jbadge 与 .tag 节点(由 CSS 让位)', htmlJob.slice(0, 180));

  /* ================================================================
     7. 更多操作按钮: 位置/外观不变, 隐藏后右键与长按仍打开菜单且锚点为卡片, Tab 不含隐藏按钮, 点击仍打开
     ================================================================ */
  console.log('\n== 7. 更多操作按钮与菜单锚点 ==');
  await view(1278, 900, false, 1); await sleep(350);
  await EV('setViewMode("grid","m")'); await sleep(600);
  const moreOnProbe = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('sub'); var b = c.querySelector('.card-more');
    var r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(), cs = getComputedStyle(b);
    return JSON.stringify({ w: r.width, h: r.height, radius: cs.borderRadius, bg: cs.backgroundColor, color: cs.color, fontSize: cs.fontSize,
      rightFromCard: cr.right - r.right, bottomFromCard: cr.bottom - r.bottom, topFromCard: r.top - cr.top,
      left: r.left + r.width / 2, top: r.top + r.height / 2, card: { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom } });
  })()`));
  ok(moreOnProbe.w === 24 && moreOnProbe.h === 24 && moreOnProbe.radius === '6px' && moreOnProbe.bg === 'rgba(0, 0, 0, 0)'
    && moreOnProbe.bottomFromCard > 5 && moreOnProbe.rightFromCard < 8 && moreOnProbe.topFromCard > 20,
    '更多按钮开启时: 原 24x24 透明样式仍在桌面文字区右下角', moreOnProbe);
  /* 点击按钮打开菜单 */
  await EV('window.__cardByName("sub").querySelector(".card-more").click(); true'); await sleep(180);
  const menuBtn = JSON.parse(await EV(`(function(){
    var m = document.getElementById('entryMenu'); var c = window.__cardByName('sub');
    return JSON.stringify({ hidden: m.hidden, items: [].slice.call(m.querySelectorAll('[data-t]')).map(function(b){ return b.dataset.t; }),
      anchorIsBtn: entryBtn === c.querySelector('.card-more'), idx: entryIdx });
  })()`));
  ok(menuBtn.hidden === false && menuBtn.anchorIsBtn === true && menuBtn.items.indexOf('menu-detail') >= 0 && menuBtn.items.indexOf('menu-copypath') >= 0,
    '更多按钮开启: 点击按钮打开操作菜单, 锚点为按钮, 菜单项不变', menuBtn);
  await EV('closeAllMenus(false); true'); await sleep(100);
  /* 右键(按钮可见) */
  await EV('window.scrollTo(0,0); true'); await sleep(150);
  const rcPos = JSON.parse(await EV(`(function(){ var c = window.__cardByName('sub'); c.scrollIntoView({block:'center'}); var r = c.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()`));
  await sleep(150);
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: rcPos.x, y: rcPos.y, button: 'right', buttons: 2, clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rcPos.x, y: rcPos.y, button: 'right', buttons: 0, clickCount: 1 });
  await sleep(220);
  const menuRcOn = JSON.parse(await EV(`(function(){
    var m = document.getElementById('entryMenu'); var c = window.__cardByName('sub');
    return JSON.stringify({ hidden: m.hidden, anchorIsBtn: entryBtn === c.querySelector('.card-more') });
  })()`));
  ok(menuRcOn.hidden === false && menuRcOn.anchorIsBtn === true, '更多按钮开启: 右键卡片打开菜单, 锚点为按钮', menuRcOn);
  await EV('closeAllMenus(false); true'); await sleep(100);

  /* 关闭更多按钮 */
  await setPref('m', 'more', false); await sleep(180);
  const moreOffProbe = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('sub'); var b = c.querySelector('.card-more');
    var v = window.__vis(b); var nm = c.querySelector('.name'), sub = c.querySelector('.sub');
    return JSON.stringify({ vis: v, namePad: getComputedStyle(nm).paddingRight, subPad: getComputedStyle(sub).paddingRight,
      focusAfterBtnFocus: (function(){ try { b.focus(); } catch(_){} return document.activeElement === b; })() });
  })()`));
  ok(moreOffProbe.vis.shown === false && moreOffProbe.vis.display === 'none' && moreOffProbe.namePad === '0px' && moreOffProbe.subPad === '0px',
    '更多按钮关闭: display none, 名称与副信息 padding-right 归零', moreOffProbe);
  ok(moreOffProbe.focusAfterBtnFocus === false, '隐藏的更多按钮不可聚焦 (不进入 Tab 顺序)');
  /* 右键(按钮隐藏): 锚点为卡片, 菜单位于卡片附近而非视口左上角 */
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: rcPos.x, y: rcPos.y, button: 'right', buttons: 2, clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rcPos.x, y: rcPos.y, button: 'right', buttons: 0, clickCount: 1 });
  await sleep(220);
  const menuRcOff = JSON.parse(await EV(`(function(){
    var m = document.getElementById('entryMenu'); var c = window.__cardByName('sub');
    var mr = m.getBoundingClientRect(), cr = c.getBoundingClientRect();
    var dx = Math.max(0, Math.max(cr.left - mr.right, mr.left - cr.right));
    var dy = Math.max(0, Math.max(cr.top - mr.bottom, mr.top - cr.bottom));
    return JSON.stringify({ hidden: m.hidden, anchorIsCard: entryBtn === c, anchorIsBtn: entryBtn === c.querySelector('.card-more'),
      menu: { left: mr.left, top: mr.top, right: mr.right, bottom: mr.bottom }, card: { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom },
      dist: Math.max(dx, dy), inViewport: mr.left >= 0 && mr.top >= 0 && mr.right <= innerWidth && mr.bottom <= innerHeight });
  })()`));
  ok(menuRcOff.hidden === false && menuRcOff.anchorIsCard === true && menuRcOff.anchorIsBtn === false
    && menuRcOff.inViewport && menuRcOff.dist < 120,
    '更多按钮关闭: 右键仍打开菜单, 锚点回退到卡片, 菜单位于卡片附近且在视口内', menuRcOff);
  await snap('16-more-off-context-menu.png', 1278, 900, 1);
  await EV('closeAllMenus(false); true'); await sleep(100);
  /* Tab 顺序: 从卡片出发按 Tab 不落在隐藏按钮上 */
  const tabProbe = await EV(`(function(){
    var c = window.__cardByName('sub'); c.focus();
    return JSON.stringify({ start: document.activeElement === c });
  })()`);
  await cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  await sleep(150);
  const tabAfter = JSON.parse(await EV(`(function(){
    var a = document.activeElement; var c = window.__cardByName('sub');
    return JSON.stringify({ isHiddenBtn: !!(a && a.classList && a.classList.contains('card-more') && a.closest('.card') === c), tag: a ? a.tagName : '', cls: a ? a.className : '' });
  })()`));
  ok(JSON.parse(tabProbe).start === true && tabAfter.isHiddenBtn === false, 'Tab 顺序不含隐藏的更多按钮', tabAfter);
  /* 点击卡片仍进入文件夹 */
  await EV('window.scrollTo(0,0); true'); await sleep(100);
  const fPos = JSON.parse(await EV(`(function(){ var c = window.__cardByName('sub'); c.scrollIntoView({block:'center'}); var r = c.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()`));
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: fPos.x, y: fPos.y, button: 'left', buttons: 1, clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: fPos.x, y: fPos.y, button: 'left', buttons: 0, clickCount: 1 });
  const enteredSub = await waitFor('!!(window.__cardByName("inside.txt") || window.__rowByName("inside.txt"))', 6000, 150);
  ok(enteredSub === true, '更多按钮关闭时点击卡片仍执行原有打开动作(进入子文件夹)');
  await EV('load("", { fromHistory: true }); true'); await sleep(500); await enterRoot(); await homeReady();
  /* 重新开启更多按钮: 位置外观与关闭前一致 */
  await setPref('m', 'more', true); await sleep(200);
  const moreReOn = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('sub'); var b = c.querySelector('.card-more');
    var r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(), cs = getComputedStyle(b);
    return JSON.stringify({ w: r.width, h: r.height, radius: cs.borderRadius, bg: cs.backgroundColor, color: cs.color, fontSize: cs.fontSize,
      rightFromCard: cr.right - r.right, bottomFromCard: cr.bottom - r.bottom, topFromCard: r.top - cr.top, shown: window.__vis(b).shown });
  })()`));
  ok(moreReOn.shown === true && moreReOn.w === 24 && moreReOn.h === 24 && moreReOn.radius === '6px' && moreReOn.bg === 'rgba(0, 0, 0, 0)'
    && near(moreReOn.rightFromCard, moreOnProbe.rightFromCard, 0.5) && near(moreReOn.bottomFromCard, moreOnProbe.bottomFromCard, 0.5),
    '重新开启更多按钮: 位置与外观与关闭前一致', { before: moreOnProbe, after: moreReOn });

  /* ================================================================
     8. 设置页与预览窄屏: 390 / 720 / 721; 计数不溢出; 两宿主一致
     ================================================================ */
  console.log('\n== 8. 窄屏预览按钮位置, 玻璃胶囊, 计数不溢出 ==');
  await setUA(DESKTOP_UA, 'Win32');
  await view(390, 844, false, 1);
  await EV('localStorage.setItem("fb-grid-size","s"); true');
  await openSettings(); await openHomeGrid();
  await EV('resetHomeGridCardPrefs(); true'); await sleep(150);
  const pv390 = await pvProbe();
  const m390 = pv390.cards[0].more;
  ok(m390 && near(m390.w, 18, 0.4) && near(m390.h, 17, 0.4) && m390.radius === '5px'
    && m390.bg === 'rgba(18, 28, 43, 0.56)' && m390.color === 'rgb(244, 248, 255)'
    && /blur\(8px\)/.test(m390.blur) && /inset/.test(m390.shadow) && /rgba\(10, 16, 26, 0\.28\)/.test(m390.shadow),
    '390px 预览更多按钮: 18x17 r5 深蓝 56% + blur 8px + 浅色三点 + 内描边/外投影', m390);
  ok(near(m390.topFromCard, 6, 0.9) && near(m390.rightFromCard, 6, 0.9) && m390.top < pv390.cards[0].card.top + pv390.cards[0].card.h * 0.5,
    '390px 预览更多按钮位于缩略图右上角', { top: m390.topFromCard, right: m390.rightFromCard });
  ok(pv390.cards.every((c) => c.namePad === '0px' && (c.subPad === null || c.subPad === '0px')) && pv390.cards[0].metaPos === 'static',
    '390px 预览文字区不为按钮预留右内边距 (.meta static, padding-right 0)', pv390.cards.map((c) => [c.namePad, c.subPad, c.metaPos]));
  ok(near(pv390.cards[0].card.w, 82, 1) && near(pv390.cards[1].card.w, 82, 1) && near(pv390.cards[2].card.w, 82, 1)
    && near(pv390.cards[1].card.left - pv390.cards[0].card.right, 6, 1.2),
    '<=560 单档小号预览: 卡片 82px, gap 6', pv390.cards.map((c) => c.card.w));
  const gap390 = pv390.toolbar ? pv390.cards[0].card.top - pv390.toolbar.bottom : -1;
  ok(pv390.toolbar && near(gap390, 27.5, 1),
    '390px 小号在固定预览框内容区居中: 工具栏底到卡片顶约 27.5px, 不再贴边', { gap: gap390, toolbar: pv390.toolbar, cardTop: pv390.cards[0].card.top });
  const noHOver390 = JSON.parse(await EV('JSON.stringify({doc: document.documentElement.scrollWidth - innerWidth, main: document.querySelector(".sp-main").scrollWidth - document.querySelector(".sp-main").clientWidth, secRight: document.getElementById("spHomeGrid").getBoundingClientRect().right, vw: innerWidth})'));
  ok(noHOver390.doc <= 1 && noHOver390.main <= 1 && noHOver390.secRight <= noHOver390.vw + 1,
    '390px 设置分区无横向溢出', noHOver390);
  await snap('19-narrow-390-preview.png', 390, 844, 1);

  /* 390 批量全关: 计数 5/5/5/15 不挤压/不溢出预览框, 页面无横向滚动, 卡片都在预览框内 */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true'); await sleep(150);
  for (const key of ['tag', 'prog', 'res', 'dur', 'more']) {
    const st = await EV(`homeGridCardPrefs.s[${JSON.stringify(key)}] || homeGridCardPrefs.m[${JSON.stringify(key)}] || homeGridCardPrefs.l[${JSON.stringify(key)}]`);
    if (st) { await EV(`document.querySelector('#spHgcControls button[data-hgc-item="${key}"][data-hgc-val="0"]').click(); true`); await sleep(60); }
  }
  await sleep(200);
  const pv390b = await pvProbe();
  const countCheck = await EV(`(function(){
    var prev = document.getElementById('spHgcPrev'); var pr = prev.getBoundingClientRect();
    var out = [];
    [].slice.call(document.querySelectorAll('#spHgcSizes button[data-hgc-size]')).forEach(function(b){
      var cnt = b.querySelector('.hgc-count'); var br = b.getBoundingClientRect(), cr = cnt.getBoundingClientRect();
      var range = document.createRange(); var tn = null;
      for (var i = 0; i < b.childNodes.length; i++) if (b.childNodes[i].nodeType === 3) tn = b.childNodes[i];
      if (tn) range.selectNodeContents(tn);
      var tr = tn ? range.getBoundingClientRect() : null;
      out.push({ size: b.dataset.hgcSize, text: cnt.textContent, cntHidden: cnt.hidden,
        btn: { l: br.left, r: br.right, t: br.top, b: br.bottom, w: br.width, sw: b.scrollWidth, cw: b.clientWidth },
        cntRect: { l: cr.left, r: cr.right, t: cr.top, b: cr.bottom },
        txtRect: tr ? { l: tr.left, r: tr.right, t: tr.top, b: tr.bottom } : null,
        overlapText: !!(tr && !(cr.right <= tr.left + 0.3 || cr.left >= tr.right - 0.3)),
        insidePrev: br.left >= pr.left - 0.5 && br.right <= pr.right + 0.5 && br.top >= pr.top - 0.5 && br.bottom <= pr.bottom + 0.5 });
    });
    var cardsIn = [].slice.call(document.querySelectorAll('#spHgcGrid .hgc-card')).every(function(c){
      var r = c.getBoundingClientRect(); return r.left >= pr.left - 0.5 && r.right <= pr.right + 0.5 && r.top >= pr.top - 0.5 && r.bottom <= pr.bottom + 0.5;
    });
    return JSON.stringify({ btns: out, cardsIn: cardsIn, prevOverflow: prev.scrollWidth - prev.clientWidth,
      docOverflow: document.documentElement.scrollWidth - innerWidth, mainOverflow: document.querySelector('.sp-main').scrollWidth - document.querySelector('.sp-main').clientWidth });
  })()`).then((s) => JSON.parse(s));
  ok(pv390b.btns.map((b) => b.count).join(',') === '5,5,5,15' && pv390b.btns.every((b) => b.countHidden === false),
    '390px 批量全关: 计数 5/5/5/15 全部显示', pv390b.btns.map((b) => [b.size, b.count]));
  ok(countCheck.btns.every((b) => b.insidePrev && !b.overlapText && b.btn.sw <= b.btn.cw + 1),
    '390px 两位数计数不挤压按钮文字, 不超出预览框', countCheck.btns);
  ok(countCheck.cardsIn && countCheck.prevOverflow <= 1 && countCheck.docOverflow <= 1 && countCheck.mainOverflow <= 1,
    '390px 批量预览三张卡片都在预览框内, 页面与分区无横向溢出', countCheck);
  await snap('22-batch-counts-390.png', 390, 844, 1);
  await EV('resetHomeGridCardPrefs(); true'); await sleep(120);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(150);

  /* 320px 极窄档: 三档单档按 104:94:82 等比缩放, 批量三槽同比例缩小; 全部卡片留在预览内容盒内, 不出血不裁切. */
  await view(320, 844, false, 1); await sleep(350);
  const narrow320 = {};
  for (const mode of ['s', 'm', 'l', 'all']) {
    await EV(`document.querySelector('#spHgcSizes button[data-hgc-size="${mode}"]').click(); true`); await sleep(180);
    const pv = await pvProbe();
    const box = JSON.parse(await EV(`(function(){
      var p = document.getElementById('spHgcPrev'); var r = p.getBoundingClientRect(); var cs = getComputedStyle(p);
      return JSON.stringify({ left: r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft),
        right: r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight),
        top: r.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop),
        bottom: r.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom),
        docOverflow: document.documentElement.scrollWidth - innerWidth,
        mainOverflow: document.querySelector('.sp-main').scrollWidth - document.querySelector('.sp-main').clientWidth });
    })()`));
    const inside = pv.cards.every((c) => c.card.left >= box.left - 0.8 && c.card.right <= box.right + 0.8
      && c.card.top >= box.top - 0.8 && c.card.bottom <= box.bottom + 0.8);
    narrow320[mode] = { pv, box, inside };
  }
  ok(narrow320.s.inside && narrow320.m.inside && narrow320.l.inside && narrow320.all.inside,
    '320px 极窄档: 单档 s/m/l 与批量三槽全部位于预览内容盒内, 不裁切不出血',
    Object.fromEntries(Object.entries(narrow320).map(([k, v]) => [k, { inside: v.inside, box: v.box, cards: v.pv.cards.map((c) => [c.card.left, c.card.right, c.card.top, c.card.bottom]) }])));
  const w320s = narrow320.s.pv.cards[0].card.w, w320m = narrow320.m.pv.cards[0].card.w, w320l = narrow320.l.pv.cards[0].card.w;
  ok(near(w320s, 68.33, 0.8) && near(w320m, 78.33, 0.8) && near(w320l, 86.67, 0.8) && w320l > w320m && w320m > w320s,
    '320px 单档等比缩放: 大号约 86.67 > 中号约 78.33 > 小号约 68.33, 保留档位大小关系', [w320s, w320m, w320l]);
  const bw320 = narrow320.all.pv.cards.map((c) => c.card.w);
  ok(near(bw320[0], 95.83, 0.8) && near(bw320[1], 86.61, 0.8) && near(bw320[2], 75.51, 0.8),
    '320px 批量三槽等比缩放: 约 95.83 / 86.61 / 75.51, 保留 大>中>小', bw320);
  ok(['s', 'm', 'l', 'all'].every((k) => narrow320[k].box.docOverflow <= 1 && narrow320[k].box.mainOverflow <= 1 && narrow320[k].pv.prev.overflow <= 1),
    '320px 四种预览模式均无页面或分区横向溢出', Object.fromEntries(Object.entries(narrow320).map(([k, v]) => [k, [v.box.docOverflow, v.box.mainOverflow, v.pv.prev.overflow]])));
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(150);

  /* R4 预览框固定高度: 桌面 256px / <=560 190px; s/m/l/all 切换时外框底边与控制项标题/恢复默认位置不动, 单档卡片在内容区居中. */
  const fixedFrame = {};
  for (const W of [1280, 720, 390, 320]) {
    await view(W, 900, false, 1); await sleep(300);
    const got = {};
    for (const mode of ['s', 'm', 'l', 'all']) {
      await EV(`document.querySelector('#spHgcSizes button[data-hgc-size="${mode}"]').click(); true`); await sleep(180);
      got[mode] = await pvProbe();
    }
    const expectH = W > 560 ? 256 : 190;
    const base = got.s;
    const same = (arr, val, tol) => arr.every((x) => near(x, val, tol));
    const contentTop = base.prev.top + base.prev.borderTop + base.prev.padTop;
    const contentBottom = base.prev.bottom - base.prev.borderBottom - base.prev.padBottom;
    const centerY = (contentTop + contentBottom) / 2;
    const modes = ['s', 'm', 'l', 'all'];
    const stable = modes.every((k) => {
      const p = got[k].prev;
      return near(p.h, expectH, 0.8) && near(p.top, base.prev.top, 0.5) && near(p.bottom, base.prev.bottom, 0.5)
        && near(got[k].ctrl.titleTop, base.ctrl.titleTop, 0.5) && near(got[k].ctrl.resetTop, base.ctrl.resetTop, 0.5);
    });
    const singlesCentered = ['s', 'm', 'l'].every((k) => got[k].cards.every((c) => near(c.card.top + c.card.h / 2, centerY, 0.9)));
    const batchCentered = near((got.all.gridRect.top + got.all.gridRect.bottom) / 2, centerY, 0.9);
    fixedFrame[W] = { expectH, centerY, stable, singlesCentered, batchCentered,
      heights: modes.map((k) => got[k].prev.h), prevTop: base.prev.top, prevBottom: base.prev.bottom,
      titleTops: modes.map((k) => got[k].ctrl.titleTop), resetTops: modes.map((k) => got[k].ctrl.resetTop),
      singleCenters: ['s', 'm', 'l'].map((k) => got[k].cards[0].card.top + got[k].cards[0].card.h / 2),
      gridCenter: (got.all.gridRect.top + got.all.gridRect.bottom) / 2 };
    ok(stable, `${W}px 固定预览框 R4: 四种模式外框高 ${expectH}px, 外框底边/控制项标题/恢复默认位置完全不动`, fixedFrame[W]);
    ok(singlesCentered && batchCentered, `${W}px 固定预览框 R4: 单档 s/m/l 卡片与批量网格都在工具栏下方内容区垂直居中`, fixedFrame[W]);
  }
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(150);

  /* 720 / 721 断点: 预览按钮位置 */
  await view(720, 900, false, 1); await sleep(350);
  const pv720 = await pvProbe(); const m720 = pv720.cards[0].more;
  ok(m720 && near(m720.w, 18, 0.4) && near(m720.h, 17, 0.4) && m720.bg === 'rgba(18, 28, 43, 0.56)'
    && /blur\(8px\)/.test(m720.blur) && near(m720.topFromCard, 6, 0.9) && near(m720.rightFromCard, 6, 0.9)
    && pv720.cards.every((c) => c.namePad === '0px'),
    '720px 预览更多按钮仍在缩略图右上角玻璃胶囊, 文字右内边距 0', m720);
  await snap('20-narrow-720-preview.png', 720, 900, 1);
  await view(721, 900, false, 1); await sleep(350);
  const pv721 = await pvProbe(); const m721 = pv721.cards[0].more;
  ok(m721 && near(m721.w, 20, 0.4) && near(m721.h, 20, 0.4) && m721.bg === 'rgba(0, 0, 0, 0)'
    && m721.blur === 'none' && m721.topFromCard > pv721.cards[0].card.h * 0.5 && m721.bottomFromCard > 0
    && pv721.cards.every((c) => c.namePad === '20px'),
    '721px 预览更多按钮回到桌面端文字区右下角透明样式, 文字恢复 20px 右内边距', m721);
  await snap('21-narrow-721-preview.png', 721, 900, 1);

  /* 两宿主一致性: 主页浮层在 body.grid-l 下预览仍用自身尺寸/文字规则; 手动切预览不改主页档位 */
  await view(1278, 900, false, 1);
  await cmd('Page.navigate', { url: BASE }); await sleep(500);
  await waitFor('document.readyState === "complete" && typeof setViewMode === "function" && !!document.getElementById("vgridcards")', 10000, 150);
  await enterRoot();
  await EV('setViewMode("grid","l"); localStorage.setItem("fb-grid-size","l"); true'); await sleep(650);
  await EV('openSetPage(document.body); true'); await sleep(500);
  await EV('document.querySelector(\'#spNav [data-sec="homegrid"]\').click(); true'); await sleep(300);
  const overlayL = await pvProbe();
  const overlayState = JSON.parse(await EV('JSON.stringify({body: document.body.className, gs: state.gridSize, key: localStorage.getItem("fb-grid-size"), h2: document.querySelector("#spHomeGrid h2").textContent, title: document.getElementById("spHgcCtlTitle").textContent})'));
  ok(overlayL.title === '大号设置' && overlayL.cards.every((c) => near(c.card.w, 164, 1) && near(c.card.w, c.card.h, 1.2))
    && overlayL.cards.every((c) => c.namePad === '20px' && c.metaPos === 'relative'),
    '主页浮层(body.grid-l)初始预览跟随主页大号, 预览卡片仍为 164px 1:1 且文字规则不被 body.grid-l 改写',
    { title: overlayL.title, cards: overlayL.cards.map((c) => [c.card.w, c.card.h, c.namePad, c.metaPos]) });
  ok(/grid-l/.test(overlayState.body) && overlayState.gs === 'l' && overlayState.key === 'l',
    '主页浮层打开时主页档位仍为大号', overlayState);
  /* 在主页浮层里手动切预览到小号: 不改主页档位; 切回大号关 more: 主页卡片立即隐藏 more */
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(150);
  const afterPreviewSwitch = JSON.parse(await EV('JSON.stringify({gs: state.gridSize, key: localStorage.getItem("fb-grid-size"), title: document.getElementById("spHgcCtlTitle").textContent})'));
  ok(afterPreviewSwitch.gs === 'l' && afterPreviewSwitch.key === 'l' && afterPreviewSwitch.title === '小号设置',
    '主页浮层内手动切换预览档位不改 state.gridSize 与 fb-grid-size', afterPreviewSwitch);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="l"]\').click(); true'); await sleep(120);
  await EV('document.querySelector(\'#spHgcControls button[data-hgc-item="more"][data-hgc-val="0"]\').click(); true'); await sleep(200);
  const behind = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('sub'); var b = c.querySelector('.card-more');
    return JSON.stringify({ body: document.body.className, moreShown: window.__vis(b).shown, namePad: getComputedStyle(c.querySelector('.name')).paddingRight, off: homeGridCardOffCount('l') });
  })()`));
  ok(/hgc-off-more/.test(behind.body) && behind.moreShown === false && behind.namePad === '0px' && behind.off === 1,
    '主页浮层内切换偏好立即作用于背后的主页大号卡片', behind);
  await EV('closeSetPage(false); true'); await sleep(250);
  const afterClose = JSON.parse(await EV('JSON.stringify({gs: state.gridSize, body: document.body.className, moreShown: window.__vis(window.__cardByName("sub").querySelector(".card-more")).shown})'));
  ok(afterClose.gs === 'l' && /grid-l/.test(afterClose.body) && afterClose.moreShown === false,
    '关闭设置后主页保持大号档位, 偏好继续生效', afterClose);
  /* Lead 回归: 上次预览切到批量/其它档 -> 关闭 -> 主页改档位 -> 重新打开, 初始预览必须回到主页当前档位 */
  await EV('openSetPage(document.body); true'); await sleep(500);
  await waitFor('document.getElementById("setPage").classList.contains("show") && !document.getElementById("spHomeGrid").hidden', 5000, 100);
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="all"]\').click(); true'); await sleep(150);
  const batchBeforeClose = await pvProbe();
  await EV('closeSetPage(false); true'); await sleep(250);
  await EV('setViewMode("grid","m"); true'); await sleep(600);
  await EV('openSetPage(document.body); true'); await sleep(500);
  await waitFor('document.getElementById("setPage").classList.contains("show") && !document.getElementById("spHomeGrid").hidden', 5000, 100);
  const reopenedM = await pvProbe();
  ok(batchBeforeClose.title === '批量设置' && reopenedM.title === '中号设置' && reopenedM.slots.length === 0
    && reopenedM.btns.filter((b) => b.pressed === 'true').map((b) => b.size).join(',') === 'm'
    && reopenedM.cards.every((c) => near(c.card.w, 138, 1)),
    '主页浮层再次打开: 上次停在批量设置, 主页改中号后初始预览回到中号', { before: batchBeforeClose.title, after: reopenedM.title });
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(120);
  await EV('closeSetPage(false); true'); await sleep(250);
  await EV('setViewMode("grid","l"); true'); await sleep(600);
  await EV('openSetPage(document.body); true'); await sleep(500);
  await waitFor('document.getElementById("setPage").classList.contains("show") && !document.getElementById("spHomeGrid").hidden', 5000, 100);
  const reopenedL = await pvProbe();
  ok(reopenedL.title === '大号设置' && reopenedL.cards.every((c) => near(c.card.w, 164, 1)),
    '主页浮层再次打开: 上次预览停在小号, 主页改回大号后初始预览回到大号', reopenedL.title);
  await EV('closeSetPage(false); true'); await sleep(250);
  await clearPrefs(); await sleep(150);

  /* 共享文件夹分区 / 添加浮层 / 选择浮层不误伤: 把所有档位关闭类挂上, 它们的卡片控件仍可见 */
  await EV('document.body.classList.add("hgc-off-tag","hgc-off-prog","hgc-off-res","hgc-off-dur","hgc-off-more"); openSetPage(document.body); true'); await sleep(400);
  await EV('document.querySelector(\'#spNav [data-sec="folders"]\').click(); true'); await sleep(900);
  const otherHosts = JSON.parse(await EV(`(function(){
    var fg = document.querySelector('#spFoldersBody .sp-fcard');
    var more = fg ? (fg.querySelector('.list-more') || fg.querySelector('.card-more') || fg.querySelector('[data-a="more"]') || fg.querySelector('button')) : null;
    return JSON.stringify({ hasCard: !!fg, more: more ? window.__vis(more) : null, body: document.body.className,
      moreCls: more ? more.className : '', fcardCls: fg ? fg.className : '' });
  })()`));
  ok(otherHosts.hasCard && otherHosts.more && otherHosts.more.shown,
    '共享文件夹分区卡片不受主页卡片关闭类影响 (控件仍显示)', otherHosts);
  /* 添加文件夹浮层 */
  await EV('spAddOpen(); true');
  const addShown = await waitFor('!document.getElementById("spAddOvl").hidden && !!document.querySelector("#spAddBody .sp-fcard, #spAddBody .sp-frow")', 6000, 150);
  const addProbe = addShown ? JSON.parse(await EV(`(function(){
    var root = document.getElementById('spAddOvl');
    var card = root.querySelector('.sp-fcard, .sp-frow');
    var more = card ? (card.querySelector('.sp-fmore') || card.querySelector('.list-more') || card.querySelector('button')) : null;
    return JSON.stringify({ shown: !root.hidden, hasCard: !!card, more: more ? window.__vis(more) : null, moreCls: more ? more.className : '' });
  })()`)) : { shown: false };
  ok(addShown && addProbe.more && addProbe.more.shown, '添加文件夹浮层卡片不受主页卡片关闭类影响', addProbe);
  await EV('spAddClose(); true'); await sleep(250);
  /* 选择文件夹浮层 */
  await EV('spPickDir({ title: "测试" }); true');
  const pickShown = await waitFor('!document.getElementById("spPick").hidden && !!document.querySelector("#spPickList .sp-fcard, #spPickList .sp-frow")', 6000, 150);
  const pickProbe = pickShown ? JSON.parse(await EV(`(function(){
    var root = document.getElementById('spPick');
    var card = root.querySelector('.sp-fcard, .sp-frow');
    var nm = card ? card.querySelector('.name') : null;
    return JSON.stringify({ shown: !root.hidden, hasCard: !!card, cardVis: card ? window.__vis(card) : null, nameVis: nm ? window.__vis(nm) : null });
  })()`)) : { shown: false };
  ok(pickShown && pickProbe.cardVis && pickProbe.cardVis.shown && pickProbe.nameVis && pickProbe.nameVis.shown,
    '选择文件夹浮层卡片不受主页卡片关闭类影响', pickProbe);
  await EV('spDirClose(null); true'); await sleep(250);
  await EV('document.querySelector(\'#spNav [data-sec="homegrid"]\').click(); true'); await sleep(200);
  await EV('closeSetPage(false); true'); await sleep(250);
  await EV('document.body.classList.remove("hgc-off-tag","hgc-off-prog","hgc-off-res","hgc-off-dur","hgc-off-more"); true');
  /* /settings 首次 boot 直接落在 homegrid(会话驻留): 初始预览按 fb-grid-size, 不回退 */
  await EV('sessionStorage.setItem("fb-sp-sec","homegrid"); localStorage.setItem("fb-grid-size","m"); true');
  await cmd('Page.navigate', { url: BASE + 'settings' });
  const booted = await waitFor('document.body && document.body.dataset.page === "settings" && document.getElementById("setPage").classList.contains("show") && !document.getElementById("spHomeGrid").hidden && document.getElementById("spHgcControls").children.length === 5', 10000, 150);
  const bootPv = booted ? await pvProbe() : { title: '(not ready)' };
  ok(booted && bootPv.title === '中号设置' && bootPv.btns.filter((b) => b.pressed === 'true').map((b) => b.size).join(',') === 'm',
    '/settings 首次 boot 直接停在 homegrid 时初始预览按 fb-grid-size=m, 不回退', bootPv.title);
  await EV('try { sessionStorage.removeItem("fb-sp-sec"); } catch (_) {}; true');

  /* ================================================================
     9. 手机主页 390px: 偏好按当前档位生效, 隐藏更多后长按仍开菜单
     ================================================================ */
  console.log('\n== 9. 手机主页 390px 与长按菜单 ==');
  await setUA(MOBILE_UA, 'Android');
  await view(390, 844, true, 2);
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Page.navigate', { url: BASE }); await sleep(400);
  await waitFor('document.readyState === "complete" && typeof setViewMode === "function" && !!document.getElementById("vgridcards")', 10000, 150);
  await EV('try { localStorage.removeItem("fb-home-grid-cards"); } catch (_) {}; homeGridCardPrefs = homeGridCardDefaults(); true');
  await EV('setViewMode("grid","s"); true'); await sleep(650);
  await enterRoot(); await homeReady();
  ok((await EV('THUMB_NO_IMG === true')) === true, '手机 UA 下 THUMB_NO_IMG 打开');
  const touch = (type, x, y) => cmd('Input.dispatchTouchEvent', { type, touchPoints: (type === 'touchEnd' || type === 'touchCancel') ? [] : [{ x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
  /* 取卡片下半部中心(避开手机端缩略图右上角按钮及其 30x30 热区). */
  const hitOf = async (name) => JSON.parse(await EV(`(function(){ var c = window.__cardByName(${JSON.stringify(name)}); c.scrollIntoView({block:'center'}); var r = c.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.72) }); })()`));
  const menuProbeFor = async (name) => JSON.parse(await EV(`(function(){
    var m = document.getElementById('entryMenu'); var c = window.__cardByName(${JSON.stringify(name)});
    var mr = m.getBoundingClientRect(), cr = c.getBoundingClientRect();
    var dx = Math.max(0, Math.max(cr.left - mr.right, mr.left - cr.right));
    var dy = Math.max(0, Math.max(cr.top - mr.bottom, mr.top - cr.bottom));
    return JSON.stringify({ hidden: m.hidden, anchorIsCard: entryBtn === c, anchorIsBtn: entryBtn === c.querySelector('.card-more'),
      dist: Math.max(dx, dy), inViewport: mr.left >= -1 && mr.top >= -1 && mr.right <= innerWidth + 1 && mr.bottom <= innerHeight + 1,
      menu: { l: mr.left, t: mr.top, r: mr.right, b: mr.bottom } });
  })()`));
  /* 更多按钮开启时: 长按卡片同样打开菜单, 锚点为按钮. */
  const lpOnHit = await hitOf('sub'); await sleep(150);
  await touch('touchStart', lpOnHit.x, lpOnHit.y);
  await waitFor('!document.getElementById("entryMenu").hidden', 2500, 100);
  const lpOn = await menuProbeFor('sub');
  ok(lpOn.hidden === false && lpOn.anchorIsBtn === true && lpOn.anchorIsCard === false && lpOn.inViewport,
    '更多按钮开启时: 长按卡片打开菜单, 锚点为可见按钮', lpOn);
  await touch('touchCancel', lpOnHit.x, lpOnHit.y); await sleep(200);
  await EV('closeAllMenus(false); true'); await sleep(120);
  const mobileBase = await homeLayout();
  await setPref('s', 'more', false); await setPref('s', 'tag', false); await setPref('s', 'prog', false); await setPref('s', 'res', false); await setPref('s', 'dur', false); await sleep(250);
  const mOff = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('photo.png'); var th = c.querySelector('.thumb');
    var b = c.querySelector('.card-more'); var nm = c.querySelector('.name');
    var cr = c.getBoundingClientRect();
    return JSON.stringify({ more: window.__vis(b), tag: th.querySelector('.tag') ? window.__vis(th.querySelector('.tag')) : null,
      res: th.querySelector('.badge') ? window.__vis(th.querySelector('.badge')) : null, card: { w: cr.width, h: cr.height },
      bg: th.style.backgroundImage || '', nameShown: window.__vis(nm).shown, namePad: getComputedStyle(nm).paddingRight });
  })()`));
  const mobileAfter = await homeLayout();
  ok(mOff.more.shown === false && mOff.tag && mOff.tag.shown === false && mOff.res && mOff.res.shown === false
    && mOff.bg.indexOf('url(') === 0 && mOff.nameShown === true && mOff.namePad === '0px'
    && near(mobileAfter.cardW, mobileBase.cardW, 0.6) && near(mobileAfter.cardH, mobileBase.cardH, 0.6) && mobileAfter.cols === mobileBase.cols,
    '手机 390 主页: 五类元素隐藏后卡片尺寸/列数不变, 缩略图背景与文字区保留', { mOff, base: mobileBase, after: mobileAfter });
  await snap('29-mobile-home-more-off.png', 390, 844, 2);
  /* 长按卡片打开菜单: 锚点为卡片, 菜单位于卡片附近 */
  const lpHit = await hitOf('sub'); await sleep(150);
  await touch('touchStart', lpHit.x, lpHit.y);
  await waitFor('!document.getElementById("entryMenu").hidden', 2500, 100);
  const lpMenu = await menuProbeFor('sub');
  ok(lpMenu.hidden === false && lpMenu.anchorIsCard === true && lpMenu.anchorIsBtn === false && lpMenu.inViewport && lpMenu.dist < 120,
    '手机更多按钮隐藏后长按仍打开菜单, 锚点为卡片且位于卡片附近', lpMenu);
  await touch('touchCancel', lpHit.x, lpHit.y); await sleep(200);
  await snap('30-mobile-home-context-menu.png', 390, 844, 2);
  await EV('closeAllMenus(false); true'); await sleep(120);
  /* 手机主页设置浮层: 预览按钮位置/样式与独立 /settings 一致, 分区可用不裁切 */
  await EV('openSetPage(document.body); true'); await sleep(500);
  await EV('document.querySelector(\'#spNav [data-sec="homegrid"]\').click(); true'); await sleep(300);
  await EV('resetHomeGridCardPrefs(); true'); await sleep(180);
  const overlayMobile = await pvProbe();
  const overlayMobileMore = overlayMobile.cards[0].more;
  const realMobileMore = JSON.parse(await EV(`(function(){
    var c = window.__cardByName('sub'); var b = c.querySelector('.card-more'); var cs = getComputedStyle(b); var r = b.getBoundingClientRect(), cr = c.getBoundingClientRect();
    return JSON.stringify({ w: r.width, h: r.height, radius: cs.borderRadius, bg: cs.backgroundColor, color: cs.color,
      blur: cs.backdropFilter || cs.webkitBackdropFilter || 'none', shadow: cs.boxShadow,
      topFromCard: r.top - cr.top, rightFromCard: cr.right - r.right });
  })()`));
  ok(near(realMobileMore.w, 22, 0.6) && near(realMobileMore.h, 20, 0.6) && realMobileMore.radius === '6px' && realMobileMore.bg === 'rgba(18, 28, 43, 0.56)'
    && realMobileMore.color === 'rgb(244, 248, 255)' && /blur\(8px\)/.test(realMobileMore.blur),
    '真实手机主页更多按钮仍为 22x20 r6 深蓝 56% + blur 8px', realMobileMore);
  ok(overlayMobileMore && overlayMobileMore.bg === realMobileMore.bg && overlayMobileMore.color === realMobileMore.color
    && /blur\(8px\)/.test(overlayMobileMore.blur) && near(overlayMobileMore.topFromCard, realMobileMore.topFromCard, 0.8)
    && near(overlayMobileMore.rightFromCard, realMobileMore.rightFromCard, 0.8) && overlayMobileMore.w === 18 && overlayMobileMore.h === 17,
    '主页浮层窄屏预览更多按钮: 与真实手机卡片同色/同模糊/同右上角偏移, 尺寸按预览缩放到 18x17', { preview: overlayMobileMore, real: realMobileMore });
  const mobileSecFit = JSON.parse(await EV(`(function(){
    var sec = document.getElementById('spHomeGrid'); var sr = sec.getBoundingClientRect();
    var rows = [].slice.call(document.querySelectorAll('#spHgcControls .hgc-ctl-row'));
    return JSON.stringify({ docOverflow: document.documentElement.scrollWidth - innerWidth,
      mainOverflow: document.querySelector('.sp-main').scrollWidth - document.querySelector('.sp-main').clientWidth,
      secRight: sr.right, vw: innerWidth,
      rowsIn: rows.length === 5 && rows.every(function(r){ var x = r.getBoundingClientRect(); return x.left >= sr.left - 1 && x.right <= innerWidth + 1 && x.width > 0; }),
      segs: [].slice.call(document.querySelectorAll('#spHgcControls .sp-seg')).map(function(s){ return s.getBoundingClientRect().width; }) });
  })()`));
  ok(mobileSecFit.docOverflow <= 1 && mobileSecFit.mainOverflow <= 1 && mobileSecFit.rowsIn && mobileSecFit.segs.every((w) => near(w, 104, 0.6)),
    '手机 390 主页浮层设置分区可用: 5 个开关不被裁切, 104px 控件完整, 无横向溢出', mobileSecFit);
  await snap('31-mobile-overlay-preview.png', 390, 844, 2);
  await EV('closeSetPage(false); true'); await sleep(250);

  /* 独立 /settings 在 390px 下预览按钮与浮层一致 */
  await openSettings(); await openHomeGrid();
  await EV('resetHomeGridCardPrefs(); true'); await sleep(180);
  const standaloneMobile = await pvProbe();
  const sm = standaloneMobile.cards[0].more;
  ok(sm && near(sm.w, overlayMobileMore.w, 0.3) && near(sm.h, overlayMobileMore.h, 0.3) && sm.bg === overlayMobileMore.bg
    && sm.color === overlayMobileMore.color && near(sm.topFromCard, overlayMobileMore.topFromCard, 0.5)
    && near(sm.rightFromCard, overlayMobileMore.rightFromCard, 0.5) && sm.blur === overlayMobileMore.blur,
    '独立 /settings 与主页浮层 390px 预览更多按钮位置与玻璃胶囊样式一致', { standalone: sm, overlay: overlayMobileMore });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: false });

  /* ================================================================
     10. 多标签页 storage 同步 (本键与 key === null), 不回写, 不改预览档位
     ================================================================ */
  console.log('\n== 10. 多标签页 storage 同步 ==');
  await view(1280, 900, false, 1); await setUA(DESKTOP_UA, 'Win32');
  await openSettings(); await openHomeGrid();
  await EV('resetHomeGridCardPrefs(); true');
  await EV('document.querySelector(\'#spHgcSizes button[data-hgc-size="m"]\').click(); true'); await sleep(150);
  /* 第二个标签页: 独立 /settings */
  const created = await cmd('Target.createTarget', { url: BASE + 'settings' });
  const tid = created.result && created.result.targetId;
  if (!tid) throw new Error('第二个标签页没创建');
  let t2 = null;
  for (let i = 0; i < 40 && !t2; i++) {
    await sleep(200);
    try { const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); t2 = list.find((t) => t.id === tid); } catch (_) {}
  }
  if (!t2) throw new Error('第二个标签页没连上');
  ws2 = new WebSocket(t2.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
  let id2 = 0; const pend2 = new Map();
  await new Promise((res, rej) => { ws2.addEventListener('open', res); ws2.addEventListener('error', rej); });
  ws2.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend2.has(m.id)) { const p = pend2.get(m.id); pend2.delete(m.id); p(m); }
  });
  const cmd2 = (method, params) => new Promise((res) => { const i = ++id2; pend2.set(i, res); ws2.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV2 = async (expr) => {
    const r = await cmd2('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    const d = r.result || {};
    if (d.exceptionDetails) throw new Error('tab2 页面异常: ' + String((d.exceptionDetails.exception || {}).description || d.exceptionDetails.text).slice(0, 300));
    return d.result ? d.result.value : undefined;
  };
  await cmd2('Runtime.enable');
  let t2Ready = false;
  for (let i = 0; i < 60 && !t2Ready; i++) {
    await sleep(150);
    t2Ready = await EV2('document.readyState === "complete" && document.body && document.body.dataset.page === "settings" && typeof spShowSec === "function" && typeof homeGridCardPrefs !== "undefined"');
  }
  if (!t2Ready) throw new Error('tab2 未就绪');
  await EV2('document.querySelector(\'#spNav [data-sec="homegrid"]\').click(); true'); await sleep(300);
  /* tab2 切小号并关闭 tag; tab1 应同步内存/预览/控件/计数, 且不改变 tab1 当前预览档位 m */
  await EV2('document.querySelector(\'#spHgcSizes button[data-hgc-size="s"]\').click(); true'); await sleep(120);
  await EV2('document.querySelector(\'#spHgcControls button[data-hgc-item="tag"][data-hgc-val="0"]\').click(); true'); await sleep(400);
  const tab1Sync = JSON.parse(await EV(`JSON.stringify({
    sTag: homeGridCardPrefs.s.tag, mTag: homeGridCardPrefs.m.tag, lTag: homeGridCardPrefs.l.tag,
    preview: homeGridCardPreviewSize, title: document.getElementById('spHgcCtlTitle').textContent,
    raw: JSON.parse(localStorage.getItem('fb-home-grid-cards')),
    counts: [].slice.call(document.querySelectorAll('#spHgcSizes .hgc-count')).map(function(c){ return c.hidden ? 'h' : c.textContent; }),
    pressed: [].slice.call(document.querySelectorAll('#spHgcControls button[data-hgc-item="tag"]')).map(function(b){ return b.getAttribute('aria-pressed'); })
  })`));
  ok(tab1Sync.sTag === false && tab1Sync.mTag === true && tab1Sync.lTag === true && tab1Sync.preview === 'm' && tab1Sync.title === '中号设置'
    && tab1Sync.counts.join(',') === 'h,h,1,1' && tab1Sync.pressed.join(',') === 'false,true',
    '另一标签页关闭 s.tag: 本页内存/控件/计数同步, 当前预览档位 m 不被改变, 不写回', tab1Sync);
  const tab1Pv = await pvProbe();
  ok(tab1Pv.cards[0].tag.shown && tab1Pv.cards[1].tag.shown && !tab1Pv.cards[2].tag.shown && tab1Pv.cards[2].jb.shown,
    '本页预览(当前中号)随 storage 同步: 中号 Folder/Picture tag 仍显示, video 由进度占位', tab1Pv.cards.map((c) => c.tag && c.tag.shown));
  /* key === null: tab2 清空 localStorage -> tab1 回到默认, 预览档位保持 m */
  await EV2('localStorage.clear(); true'); await sleep(450);
  const tab1Cleared = JSON.parse(await EV(`JSON.stringify({
    prefs: homeGridCardPrefs, preview: homeGridCardPreviewSize, title: document.getElementById('spHgcCtlTitle').textContent,
    raw: localStorage.getItem('fb-home-grid-cards'), resetDisabled: document.getElementById('spHgcReset').disabled,
    counts: [].slice.call(document.querySelectorAll('#spHgcSizes .hgc-count')).map(function(c){ return c.hidden ? 'h' : c.textContent; })
  })`));
  ok(allTrue(tab1Cleared.prefs) && tab1Cleared.preview === 'm' && tab1Cleared.title === '中号设置'
    && tab1Cleared.raw === null && tab1Cleared.resetDisabled === true && tab1Cleared.counts.join(',') === 'h,h,h,h',
    '另一标签页清空 localStorage(key===null): 本页回到 15 项全开默认, 不写回存储, 预览档位仍为 m', { preview: tab1Cleared.preview, raw: tab1Cleared.raw, counts: tab1Cleared.counts });
  try { ws2 && ws2.close(); } catch (_) {}

  /* ================================================================
     11. 全程异常与外部请求
     ================================================================ */
  console.log('\n== 11. 全程异常与外部请求 ==');
  ok(errors.length === 0, '全程没有未捕获 JS 异常', errors.slice(0, 3).join(' | '));
  const badHosts = netReq.filter((r) => /^https?:\/\//.test(r.url) && !r.url.startsWith(BASE) && !r.url.startsWith('http://127.0.0.1:' + CDP_PORT) && !r.url.startsWith('ws://'));
  ok(badHosts.length === 0, '所有网络请求均指向本机隔离实例, 无外部请求', badHosts.slice(0, 3).map((r) => r.url).join(' | '));

  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
} catch (e) {
  fail++;
  console.log('  XX  测试中断: ' + (e && e.stack ? e.stack : e));
} finally {
  try { ws2 && ws2.close(); } catch (_) {}
  try { ws && ws.close(); } catch (_) {}
  if (chrome) chrome.kill();
  if (server) server.kill();
  await sleep(600);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) {}
  console.log(`\n最终: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
