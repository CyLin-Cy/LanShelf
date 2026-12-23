/* 手机网格卡片菜单按钮样式回归 (2026-12-23, T-20261223-07).

   钉住用户选定的 C 方案:
   - 仅手机 (<=720px) 网格三档: ⋮ 移到缩略图右上角, 玻璃深胶囊 22x20, r6,
     深蓝 56% + blur 8px + 浅色三点, 透明热区仍 30x30.
   - 标题与日期不再为按钮让出右侧: .meta static, 三档 padding 6 / 8,
     name/sub padding-right 0, 文字区使用整行宽度.
   - 桌面 (>720px) 保持原右下角按钮 / 原文字让位规则不变.

   自起实例 + 临时数据 + headless Chrome; 不碰真实数据与 8787.
   用法: node test/cardmenustyle.mjs
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.MCM_PORT || 8951);
const CDP_PORT = Number(process.env.MCM_CDP_PORT || 9396);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cardmenu-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'log');
const filesDir = path.join(tmpRoot, 'files', '数据');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(filesDir, { recursive: true });
for (let k = 1; k <= 6; k++) {
  fs.writeFileSync(path.join(filesDir, 'sample' + k + '.txt'), 'x');
}
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: [{ name: '数据 (H:)', path: filesDir }], overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-cardmenu-c-'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= tol;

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
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errors.push(String((d.exception && d.exception.description) || d.text || ''));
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
  const view = (w, h) => cmd('Emulation.setDeviceMetricsOverride',
    { width: w, height: h, deviceScaleFactor: 1, mobile: false });

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await view(361, 794);
  await cmd('Page.navigate', { url: BASE });
  let cardsReady = false;
  for (let i = 0; i < 60 && !cardsReady; i++) {
    await sleep(150);
    cardsReady = await EV("!!document.querySelector('#vgridcards .card')");
  }
  if (!cardsReady) throw new Error('主页卡片没渲染出来');

  const probe = async () => JSON.parse(await EV(`(function(){
    var card=document.querySelector('#vgridcards .card');
    if(!card) return JSON.stringify({none:1});
    var thumb=card.querySelector('.thumb');
    var meta=card.querySelector('.meta');
    var name=card.querySelector('.name');
    var sub=card.querySelector('.sub');
    var b=card.querySelector('.card-more');
    var cr=card.getBoundingClientRect(), tr=thumb.getBoundingClientRect(),
        mr=meta.getBoundingClientRect(), nr=name.getBoundingClientRect(),
        sr=sub?sub.getBoundingClientRect():null, br=b?b.getBoundingClientRect():null;
    var bcs=b?getComputedStyle(b):null;
    var acs=b?getComputedStyle(b,'::after'):null;
    var mcs=getComputedStyle(meta), ncs=getComputedStyle(name), scs=sub?getComputedStyle(sub):null;
    var hit=null, overlapsName=false, overlapsSub=false;
    if(br){
      var cx=br.left+br.width/2, cy=br.top+br.height/2;
      hit={left:cx-15,top:cy-15,right:cx+15,bottom:cy+15};
      var hitName=!(hit.bottom<=nr.top+0.2||hit.top>=nr.bottom-0.2||hit.left>=nr.right-0.2||hit.right<=nr.left+0.2);
      var hasSub=sr && sr.width>0 && sr.height>0;
      var hitSub=hasSub && !(hit.bottom<=sr.top+0.2||hit.top>=sr.bottom-0.2||hit.left>=sr.right+0.2||hit.right<=sr.left-0.2);
      overlapsName=hitName; overlapsSub=!!hitSub;
    }
    function subFits(){
      if(!sub || !sr || sr.width<=0) return null;
      var spans=sub.querySelectorAll('span');
      var vis=[]; spans.forEach(function(s){var r=s.getBoundingClientRect(); if(r.width>0&&r.height>0) vis.push(s);});
      return vis.length>0 && vis.every(function(s){return s.scrollWidth<=s.clientWidth+1;});
    }
    return JSON.stringify({
      win:innerWidth, bodyCls:document.body.className,
      card:{w:cr.width,h:cr.height,left:cr.left,top:cr.top,right:cr.right,bottom:cr.bottom},
      thumb:{top:tr.top,bottom:tr.bottom,left:tr.left,right:tr.right},
      meta:{position:mcs.position,padRight:mcs.paddingRight,padLeft:mcs.paddingLeft,
        top:mr.top,bottom:mr.bottom,left:mr.left,right:mr.right},
      name:{padRight:ncs.paddingRight,left:nr.left,right:nr.right,top:nr.top,bottom:nr.bottom,
        slot:Math.round((nr.width-parseFloat(ncs.paddingLeft)-parseFloat(ncs.paddingRight))*100)/100},
      sub:sub?{visible:sr.width>0&&sr.height>0,padRight:scs.paddingRight,fits:subFits(),
        top:sr.top,bottom:sr.bottom,left:sr.left,right:sr.right}:null,
      btn:b?{
        w:br.width,h:br.height,left:br.left,top:br.top,right:br.right,bottom:br.bottom,
        radius:bcs.borderRadius,bg:bcs.backgroundColor,color:bcs.color,fontSize:bcs.fontSize,
        boxShadow:bcs.boxShadow,
        backdropFilter:(bcs.backdropFilter||bcs.webkitBackdropFilter||'none'),
        pseudoW:acs?acs.width:null,pseudoH:acs?acs.height:null,
        topFromCard:br.top-cr.top,rightFromCard:cr.right-br.right,
        bottomFromCard:cr.bottom-br.bottom,leftFromCard:br.left-cr.left
      }:null,
      hit:hit?{left:hit.left,top:hit.top,right:hit.right,bottom:hit.bottom,
        insideCard:hit.left>=cr.left-0.2&&hit.right<=cr.right+0.2&&hit.top>=cr.top-0.2&&hit.bottom<=cr.bottom+0.2,
        overlapsName:overlapsName,overlapsSub:overlapsSub}:null
    });})()`));

  const rows = {};
  console.log('== 1. 361px 手机网格三档 ==');
  for (const size of ['s', 'm', 'l']) {
    await EV(`setViewMode('grid','${size}')`);
    await sleep(650);
    const d = await probe();
    rows[size] = d;
    if (d.none) { ok(false, '手机 ' + size + ': 找不到卡片'); continue; }
    const b = d.btn, h = d.hit;
    ok(b && near(b.w, 22, 0.2) && near(b.h, 20, 0.2) &&
        b.radius === '6px' && b.bg === 'rgba(18, 28, 43, 0.56)' &&
        b.color === 'rgb(244, 248, 255)' && b.fontSize === '13px',
      '手机 ' + size + ': 玻璃深胶囊 22x20, r6, 深蓝 56%, 浅色三点 13px',
      JSON.stringify({w:b&&b.w,h:b&&b.h,r:b&&b.radius,bg:b&&b.bg,color:b&&b.color,fs:b&&b.fontSize}));
    ok(b && /inset/.test(b.boxShadow) && /rgba\(10, 16, 26, 0\.28\)/.test(b.boxShadow) &&
        /blur\(8px\)/.test(b.backdropFilter),
      '手机 ' + size + ': 保留内描边 + 外投影 + backdrop-filter blur(8px)',
      JSON.stringify({shadow:b&&b.boxShadow,blur:b&&b.backdropFilter}));
    ok(b && near(b.topFromCard, 6, 0.6) && near(b.rightFromCard, 6, 0.6),
      '手机 ' + size + ': 按钮在缩略图右上角 (距卡片外缘约 6px)',
      JSON.stringify({top:b&&b.topFromCard,right:b&&b.rightFromCard}));
    ok(b && b.left >= d.thumb.left - 0.2 && b.right <= d.thumb.right + 0.2 &&
        b.top >= d.thumb.top - 0.2 && b.bottom <= d.thumb.bottom + 0.2,
      '手机 ' + size + ': 按钮位于缩略图区域内', JSON.stringify({btnTop:b&&b.top,btnBottom:b&&b.bottom,thumbTop:d.thumb.top,thumbBottom:d.thumb.bottom}));
    ok(b && b.pseudoW === '30px' && b.pseudoH === '30px' &&
        h && h.insideCard && !h.overlapsName && !h.overlapsSub,
      '手机 ' + size + ': 30x30 热区完整在卡片内且不压标题/副信息',
      JSON.stringify({pw:b&&b.pseudoW,ph:b&&b.pseudoH,hit:h}));
    ok(d.meta.position === 'static' && d.meta.padRight === '8px' &&
        d.name.padRight === '0px' && (!d.sub || d.sub.padRight === '0px'),
      '手机 ' + size + ': .meta static, 右内边距 8px, 名称/副信息 padding-right 为 0',
      JSON.stringify({pos:d.meta.position,mr:d.meta.padRight,nr:d.name.padRight,sr:d.sub&&d.sub.padRight}));
    ok(near(d.name.slot, d.card.w - 16, 0.9),
      '手机 ' + size + ': 名称槽 = 卡宽 - 16px (仅边框与左右 6/8 内边距)',
      JSON.stringify({slot:d.name.slot,cardW:d.card.w}));
    ok(near(d.card.w, d.card.h, 0.65),
      '手机 ' + size + ': 卡片仍 1:1', JSON.stringify({w:d.card.w,h:d.card.h}));
    if (d.sub && d.sub.visible) {
      ok(d.sub.fits === true, '手机 ' + size + ': 副信息行文字完整显示 (不因右侧按钮截断)',
        JSON.stringify(d.sub));
    }
  }
  ok(rows.s && rows.m && rows.l &&
      rows.s.name.slot > 60 && rows.m.name.slot > 88 && rows.l.name.slot > 145,
    '361px 三档名称槽: 小号 >60px, 中号 >88px, 大号 >145px',
    JSON.stringify({s:rows.s&&rows.s.name.slot,m:rows.m&&rows.m.name.slot,l:rows.l&&rows.l.name.slot}));
  ok(rows.s && rows.m && rows.l &&
      near(rows.s.card.w, 80.8, 1.0) && near(rows.m.card.w, 109, 1.0) && near(rows.l.card.w, 166.5, 1.0),
    '361px 卡宽仍约 80.8 / 109 / 166.5 (4 / 3 / 2 列不变)',
    JSON.stringify({s:rows.s&&rows.s.card.w,m:rows.m&&rows.m.card.w,l:rows.l&&rows.l.card.w}));

  console.log('\n== 2. 桌面 1280px 保持原样 ==');
  await view(1280, 900);
  await sleep(500);
  for (const size of ['s', 'm', 'l']) {
    await EV(`setViewMode('grid','${size}')`);
    await sleep(650);
    const d = await probe();
    const b = d.btn;
    if (!b) { ok(false, '桌面 ' + size + ': 找不到菜单按钮'); continue; }
    const wantNamePad = size === 's' ? '22px' : '26px';
    ok(b.w === 24 && b.h === 24 && b.fontSize === '15px' && b.radius === '6px' &&
        b.bg === 'rgba(0, 0, 0, 0)' &&
        ['rgb(107, 120, 137)', 'rgb(139, 151, 166)'].includes(b.color) && b.boxShadow === 'none' &&
        near(b.bottomFromCard, 7, 0.8) && near(b.rightFromCard, 6, 0.6) &&
        b.topFromCard > 20,
      '桌面 ' + size + ': 原透明灰点 24x24 仍在文字区右下角 (非缩略图右上角)',
      JSON.stringify({w:b.w,h:b.h,fs:b.fontSize,bg:b.bg,color:b.color,shadow:b.boxShadow,
        top:b.topFromCard,bottom:b.bottomFromCard,right:b.rightFromCard}));
    ok(d.meta.position === 'relative' && d.meta.padRight === '10px' &&
        d.name.padRight === wantNamePad,
      '桌面 ' + size + ': .meta relative, 名称 padding-right ' + wantNamePad + ' 保持原样',
      JSON.stringify({pos:d.meta.position,mp:d.meta.padRight,np:d.name.padRight}));
    ok(near(d.card.w, d.card.h, 1.5),
      '桌面 ' + size + ': 卡片仍 1:1', JSON.stringify({w:d.card.w,h:d.card.h}));
  }

  console.log('\n== 3. 手机列表视图不受影响 ==');
  await view(361, 794);
  await sleep(400);
  await EV("setViewMode('list','s')");
  await sleep(700);
  const listProbe = await EV(`(function(){
    var li=document.querySelector('#vlistrows .li');
    if(!li) return JSON.stringify({none:1});
    var b=li.querySelector('.list-more');
    if(!b) return JSON.stringify({noBtn:1});
    var cs=getComputedStyle(b), r=b.getBoundingClientRect();
    return JSON.stringify({w:r.width,h:r.height,bg:cs.backgroundColor,color:cs.color,
      radius:cs.borderRadius,fontSize:cs.fontSize});
  })()`);
  const lp = JSON.parse(listProbe);
  ok(!lp.none && !lp.noBtn && lp.w === 24 && lp.h === 24 && lp.fontSize === '15px' &&
      lp.bg === 'rgba(0, 0, 0, 0)' && lp.radius === '6px' &&
      ['rgb(107, 120, 137)', 'rgb(139, 151, 166)'].includes(lp.color),
    '手机列表行 ⋮ 仍为原 24x24 透明样式 (361px <=400 规则, card-more 专用规则不外溢)',
    JSON.stringify(lp));

  ok(errors.length === 0, '全程没有 JS 异常', errors.slice(0, 2).join(' | '));
  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
} catch (e) {
  fail++;
  console.log('  XX  测试中断: ' + (e && e.message ? e.message : e));
} finally {
  try { ws && ws.close(); } catch (_) {}
  if (chrome) chrome.kill();
  if (server) server.kill();
  await sleep(400);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
  console.log(`\n最终: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
