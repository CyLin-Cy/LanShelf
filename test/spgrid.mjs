/* 共享文件夹分区网格三档视口缓增曲线回归 (T-20261223-08).

   覆盖: #spFolders[data-sz=s|m|l] 的 --sp-c 在 1278 半屏与 2560 全屏的列数/卡宽/
   居中余量, 1000~3840 沿分段曲线与封顶, 低视口保持旧固定值, 手机两列铺满,
   卡片 1:1 与无横向溢出; #spAddOvl/#spPick 仍用 130/154/190 固定值.

   用法: node test/spgrid.mjs
   env: SP_PORT (默认 8914), SP_CDP_PORT (默认 9374), CHROME_PATH (可选)
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.SP_PORT || 8914);
const CDP_PORT = Number(process.env.SP_CDP_PORT || 9374);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }

/* 临时数据: 24 个共享根, 足够铺满 3840 的 25 列之外的常见宽度并验证多行. */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-spgrid-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const roots = [];
for (let i = 1; i <= 24; i++) {
  const n = '共享目录' + String(i).padStart(2, '0');
  const p = path.join(tmpRoot, 'files', n);
  fs.mkdirSync(p, { recursive: true });
  roots.push({ name: n + ' (G:)', path: p });
}
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: roots, overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-spgrid-c-'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

/* 期望曲线口径与 public/app.css 的 #spFolders[data-sz] 三段表达式一致:
   W = innerWidth - 307; 1278 -> W=971; 2560 -> W=2253.
   s g=10: w1=911/7, w2=2103/16, 缓增线自约1137越过130.
   m g=12: w1=923/5, w2=2133/11, 1125->1278 过渡线 154+0.2*(vw-1125).
   l g=14: w1=929/4, w2=2141/9, 1109->1278 过渡线 190+0.25*(vw-1109). */
const CAP_S = 2103 / 16;
const CAP_M = 2133 / 11;
const CAP_L = 2141 / 9;
const slow = (w1, w2, vw) => w1 + (vw - 1278) * (w2 - w1) / (2560 - 1278);
const expS = (vw) => Math.max(130, Math.min(slow(911 / 7, CAP_S, vw), CAP_S));
const expM = (vw) => {
  const rise = 154 + 0.2 * (vw - 1125);
  return Math.max(154, Math.min(rise, slow(923 / 5, CAP_M, vw), CAP_M));
};
const expL = (vw) => {
  const rise = 190 + 0.25 * (vw - 1109);
  return Math.max(190, Math.min(rise, slow(929 / 4, CAP_L, vw), CAP_L));
};
const TIERS = [
  { sz: 's', name: '小号', gap: 10, w0: 130, w1: 911 / 7, w2: CAP_S, halfCols: 7, fullCols: 16, exp: expS },
  { sz: 'm', name: '中号', gap: 12, w0: 154, w1: 923 / 5, w2: CAP_M, halfCols: 5, fullCols: 11, exp: expM },
  { sz: 'l', name: '大号', gap: 14, w0: 190, w1: 929 / 4, w2: CAP_L, halfCols: 4, fullCols: 9, exp: expL },
];

/* 1000~1300 密采样卡过渡与 1278 接点; 其后稀疏采样到 3840 看缓增与封顶. */
const WIDE = [801, 850, 900, 950, 997, 1000, 1050, 1080, 1100, 1108, 1109, 1110, 1120, 1124, 1125, 1126,
  1137, 1138, 1150, 1175, 1200, 1225, 1250, 1270, 1277, 1278, 1279, 1280, 1300, 1350, 1400, 1450,
  1500, 1550, 1600, 1650, 1700, 1750, 1800, 1850, 1900, 1950, 2000, 2050, 2100, 2150, 2200, 2250,
  2300, 2350, 2400, 2450, 2500, 2537, 2559, 2560, 2561, 2600, 2700, 2800, 2900, 3000, 3200, 3600, 3840];

let server = null, chrome = null, ws = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: path.join(tmpRoot, 'log'), SHARP_DISABLE: '1',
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
    '--hide-scrollbars', '--window-size=2200,1100', 'about:blank',
  ], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map(); const errors = [];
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
  await view(2200, 1100);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2600);
  await EV('openSetPage(document.body)');
  await sleep(1400);
  const clicked = await EV(`(function(){var b=document.querySelector('#spNav [data-sec="folders"]'); if(b) b.click(); return !!b;})()`);
  if (!clicked) throw new Error('没找到共享文件夹分区入口');
  await sleep(1400);

  const probe = async () => JSON.parse(await EV(`(function(){
    var spm=document.querySelector('.sp-main');
    var sec=document.getElementById('spFolders');
    var g=document.querySelector('#spFoldersBody .sp-fgrid');
    if(!g) return JSON.stringify({none:1});
    var cells=[].slice.call(g.querySelectorAll('.sp-fcell'));
    var cards=[].slice.call(g.querySelectorAll('.sp-fcard'));
    var cs=getComputedStyle(g);
    var tracks=cs.gridTemplateColumns.trim().split(/\\s+/).map(parseFloat).filter(function(x){return isFinite(x)&&x>0;});
    var gr=g.getBoundingClientRect();
    var first=cells.length?cells[0].getBoundingClientRect():null;
    var card=cards.length?cards[0].getBoundingClientRect():null;
    var r2=function(x){return Math.round(x*100)/100;};
    return JSON.stringify({
      win:innerWidth, docClient:document.documentElement.clientWidth,
      gridW:r2(gr.width), cols:tracks.length, trackW:tracks.length?r2(tracks[0]):0,
      gap:parseFloat(cs.columnGap)||0, rowGap:parseFloat(cs.rowGap)||0,
      cardW:card?r2(card.width):null, cardH:card?r2(card.height):null,
      offsetX:first?r2(first.left-gr.left):null,
      cells:cells.length, cards:cards.length,
      mainOverflow:spm?spm.scrollWidth-spm.clientWidth:null,
      gridOverflow:g.scrollWidth-g.clientWidth,
      docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      sz:sec.dataset.sz, cssC:cs.getPropertyValue('--sp-c').trim(), justify:cs.justifyContent
    });})()`));

  const setTier = async (sz) => {
    await EV(`(function(){spFolderSizeSet('${sz}');spFolderViewSet('grid');SP.view='grid';spRenderFolders();})()`);
    await sleep(320);
  };

  console.log('\n== 1. 共享文件夹网格三档: 1278/2560 双目标 + 视口缓增 ==');
  for (const t of TIERS) {
    await setTier(t.sz);
    const rows = [];
    for (const w of WIDE) {
      await view(w, 1000);
      await sleep(180);
      const m = await probe();
      if (m.none) throw new Error('共享文件夹网格未渲染: ' + w + ' ' + t.sz);
      rows.push(m);
    }
    const half = rows.find((r) => r.win === 1278);
    const full = rows.find((r) => r.win === 2560);
    const caps = rows.filter((r) => r.win >= 2560);
    console.log('  ' + t.name + ' @1278: ' + half.cols + ' 列 x ' + half.cardW + ', gap ' + half.gap + ', offsetX ' + half.offsetX);
    console.log('  ' + t.name + ' @2560: ' + full.cols + ' 列 x ' + full.cardW + ', gap ' + full.gap + ', offsetX ' + full.offsetX);
    ok(rows.length === WIDE.length && rows.every((r) => r.sz === t.sz),
      t.name + ': 全采样点都起作用且 data-sz 正确', rows.length + '/' + WIDE.length);
    ok(half.cols === t.halfCols && Math.abs(half.cardW - t.w1) <= 0.3 &&
      Math.abs(half.trackW - t.w1) <= 0.3 && Math.abs(half.gap - t.gap) <= 0.05 &&
      Math.abs(half.offsetX) <= 0.35,
      t.name + ' @1278 命中: ' + t.halfCols + ' 列 x ' + t.w1.toFixed(4) + ', 居中余量约 0',
      JSON.stringify({ cols: half.cols, cardW: half.cardW, trackW: half.trackW, gap: half.gap, offsetX: half.offsetX }));
    ok(full.cols === t.fullCols && Math.abs(full.cardW - t.w2) <= 0.3 &&
      Math.abs(full.trackW - t.w2) <= 0.3 && Math.abs(full.gap - t.gap) <= 0.05 &&
      Math.abs(full.offsetX) <= 0.35,
      t.name + ' @2560 命中: ' + t.fullCols + ' 列 x ' + t.w2.toFixed(4) + ', 居中余量约 0',
      JSON.stringify({ cols: full.cols, cardW: full.cardW, trackW: full.trackW, gap: full.gap, offsetX: full.offsetX }));

    let worst = 0, worstAt = null;
    for (const r of rows) {
      const d = Math.abs(r.cardW - t.exp(r.win));
      if (d > worst) { worst = d; worstAt = r.win; }
    }
    ok(worst <= 0.22, t.name + ': 801~3840 卡宽沿分段曲线(含 1125/1109 过渡与 1278 接点)',
      '最坏偏差 ' + worst.toFixed(3) + 'px @ ' + worstAt + ', ' + rows.length + ' 个宽度点');

    const asc = rows.slice().sort((a, b) => a.win - b.win);
    let worstDrop = 0, dropAt = null;
    for (let i = 1; i < asc.length; i++) {
      const d = asc[i - 1].cardW - asc[i].cardW;
      if (d > worstDrop) { worstDrop = d; dropAt = asc[i - 1].win + '->' + asc[i].win; }
    }
    ok(worstDrop <= 0.11, t.name + ': 卡宽随视口宽度不减', '最大回落 ' + worstDrop.toFixed(3) + 'px @ ' + dropAt);

    const low = asc.filter((r) => r.win <= 1100);
    ok(low.length > 0 && low.every((r) => Math.abs(r.cardW - t.w0) <= 0.22),
      t.name + ': <=1100 保持旧固定宽 ' + t.w0 + 'px', low.map((r) => r.win + ':' + r.cardW).join(', '));

    let worstStep = 0, stepAt = null;
    const dense = asc.filter((r) => r.win >= 1000 && r.win <= 1300);
    for (let i = 1; i < dense.length; i++) {
      const d = Math.abs(dense[i].cardW - dense[i - 1].cardW);
      if (d > worstStep) { worstStep = d; stepAt = dense[i - 1].win + '->' + dense[i].win; }
    }
    ok(worstStep <= 7.0, t.name + ': 1000~1300 过渡段相邻采样卡宽变化 <=7px(无宽度台阶)',
      '最大 ' + worstStep.toFixed(2) + 'px @ ' + stepAt);

    ok(caps.length >= 5 && caps.every((r) => Math.abs(r.cardW - t.w2) <= 0.25),
      t.name + ': >=2560 封顶 ' + t.w2.toFixed(4) + 'px, 到 3840 不再增大',
      caps.map((r) => r.win + ':' + r.cardW).join(', '));

    ok(rows.every((r) => r.gap === t.gap && r.rowGap === t.gap && r.justify === 'center'),
      t.name + ': gap 仍为 ' + t.gap + ' 且余量仍居中', 'gap=' + rows.map((r) => r.gap).filter((v, i, a) => a.indexOf(v) === i).join(',') +
      ' rowGap=' + rows.map((r) => r.rowGap).filter((v, i, a) => a.indexOf(v) === i).join(',') +
      ' justify=' + rows.map((r) => r.justify).filter((v, i, a) => a.indexOf(v) === i).join(','));

    const badSquare = rows.filter((r) => Math.abs(r.cardH - r.cardW) > 0.6);
    ok(badSquare.length === 0, t.name + ': 卡片 1:1(高 = 宽)',
      badSquare.map((r) => r.win + ':' + r.cardW + 'x' + r.cardH).join(', ') || 'none');

    let worstCenter = 0, centerAt = null;
    for (const r of rows) {
      const used = r.cols * r.cardW + (r.cols - 1) * t.gap;
      const slack = Math.max(0, r.gridW - used);
      const d = Math.abs(r.offsetX - slack / 2);
      if (d > worstCenter) { worstCenter = d; centerAt = r.win; }
    }
    ok(worstCenter <= 1.0, t.name + ': 余量左右对称居中(允许取整误差 1px)',
      '最坏差 ' + worstCenter.toFixed(3) + 'px @ ' + centerAt);

    ok(rows.every((r) => r.mainOverflow <= 0 && r.gridOverflow <= 0 && r.docOverflow <= 0),
      t.name + ': 全采样点无横向溢出',
      rows.filter((r) => r.mainOverflow > 0 || r.gridOverflow > 0 || r.docOverflow > 0)
        .map((r) => r.win + ':main' + r.mainOverflow + ',grid' + r.gridOverflow + ',doc' + r.docOverflow).join(' | ') || 'none');
  }

  console.log('\n== 2. 窄档 561~800: 保持旧固定值与原有响应 ==');
  for (const t of TIERS) {
    await setTier(t.sz);
    const rows = [];
    for (const w of [720, 700, 650, 600, 561]) {
      await view(w, 1000);
      await sleep(220);
      rows.push(await probe());
    }
    ok(rows.every((r) => Math.abs(r.cardW - t.w0) <= 0.22 && r.gap === t.gap &&
      r.cardH === r.cardW && r.gridOverflow <= 0 && r.docOverflow <= 0 && r.mainOverflow <= 0),
      t.name + ': 561~720 卡宽仍 ' + t.w0 + 'px, gap ' + t.gap + ', 1:1 且无横向溢出',
      rows.map((r) => r.win + ':' + r.cardW + '/' + r.cardH).join(', '));
  }
  {
    await setTier('m');
    await view(800, 1000);
    await sleep(240);
    const m = await probe();
    ok(Math.abs(m.cardW - 154) <= 0.22 && m.gap === 12 && m.mainOverflow <= 0 && m.docOverflow <= 0,
      '800(单栏断点): 中号仍 154px, 无横向溢出', 'cardW=' + m.cardW + ' gridW=' + m.gridW);
  }

  console.log('\n== 3. 手机 <=560: 三档都保持两列铺满 ==');
  for (const t of TIERS) {
    await setTier(t.sz);
    const rows = [];
    for (const w of [560, 480, 390, 361, 320]) {
      await view(w, 780);
      await sleep(240);
      rows.push(await probe());
    }
    const details = rows.map((r) => r.win + ':' + r.cols + 'x' + r.cardW + '/off' + r.offsetX).join(', ');
    ok(rows.every((r) => r.cols === 2 && r.gap === 10 && Math.abs(r.offsetX) <= 0.3 &&
      Math.abs(r.cardW - (r.gridW - 10) / 2) <= 0.3 &&
      Math.abs(r.cardH - r.cardW) <= 0.6 &&
      r.mainOverflow <= 0 && r.gridOverflow <= 0 && r.docOverflow <= 0),
      t.name + ': <=560 五个宽度均 2 列 1fr, gap10, offsetX 0, 1:1 且无溢出', details);
  }

  console.log('\n== 4. 未改范围: 添加浮层与目录选择器仍固定值 ==');
  {
    const css = fs.readFileSync(path.join(ROOT, 'public/app.css'), 'utf8');
    const pinned = [];
    for (const host of ['spAddOvl', 'spPick']) {
      for (const [sz, w] of [['s', 130], ['m', 154], ['l', 190]]) {
        pinned.push(css.includes('#' + host + '[data-sz="' + sz + '"]{--sp-c:' + w + 'px;'));
      }
    }
    ok(pinned.every(Boolean), '#spAddOvl/#spPick 的 s/m/l --sp-c 仍为 130/154/190px 固定值',
      pinned.join(','));
  }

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
