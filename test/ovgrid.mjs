/* 添加文件夹浮层与选择文件夹浮层网格三档视口缓增曲线回归 (T-20261223-09).

   覆盖: #spAddOvl 与 #spPick 的 s/m/l 三档 --sp-c 在 1278 半屏与 2560 全屏的
   列数/卡宽/居中余量, 801~3840 沿分段曲线与封顶, 可见滚动条与无滚动条两种条件,
   低视口旧固定值, <=720 回退与 <=560 手机规则, 卡片 1:1 与无横向溢出.

   用法: node test/ovgrid.mjs
   env: OV_PORT (默认 8915), OV_CDP_PORT (默认 9375), CHROME_PATH (可选)
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.OV_PORT || 8915);
const CDP_PORT = Number(process.env.OV_CDP_PORT || 9375);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }

/* 临时数据: 36 个目录让两个浮层在桌面高度 1000 下必然溢出, 从而真实出现 11px 滚动条. */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-ovgrid-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const fixture = path.join(tmpRoot, 'ovfixture');
fs.mkdirSync(fixture, { recursive: true });
for (let i = 1; i <= 36; i++) {
  fs.mkdirSync(path.join(fixture, '目录' + String(i).padStart(2, '0')), { recursive: true });
}
const fixtureUrl = fixture.replace(/\\/g, '/');
const roots = ['备份', '其他', '数据'].map((n, i) => {
  const p = path.join(tmpRoot, 'files', n);
  fs.mkdirSync(p, { recursive: true });
  return { name: n + ' (' + 'GHI'[i] + ':)', path: p };
});
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: roots, overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-ovgrid-c-'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

/* 期望曲线口径与 public/app.css 的浮层 --sp-c 表达式一致:
   .sp-adlg 宽 min(1180px,76vw), 可用网格宽 G=min(1180px,76vw)-49px (2px 边框 +
   36px 内边距 + 11px 经典滚动条). 1278 时 G=922.27px; >=1552.63 时 G=1131px.
   s g=10: 6列填满 1278 -> 145.36; 封顶 152.98, 2560 为 7列.
   m g=12: 5列填满 1278 -> 174.836; 封顶 178.48, 2560 为 6列.
   l g=14: 4列填满 1278 -> 220.05; 封顶 272.23, 2560 为 4列. */
const CAP_S = 152.98;
const CAP_M = 178.48;
const CAP_L = 272.23;
const expS = (vw) => Math.max(130, Math.min(12.6666667 * vw / 100 - 16.52, 2.7746263 * vw / 100 + 109.900276, CAP_S));
const expM = (vw) => Math.max(154, Math.min(15.2 * vw / 100 - 19.42, 1.3268685 * vw / 100 + 157.87862, CAP_M));
const expL = (vw) => Math.max(190, Math.min(19 * vw / 100 - 22.77, CAP_L));
const TIERS = [
  { sz: 's', name: '小号', gap: 10, w0: 130, w1: 145.36, w2: CAP_S, halfCols: 6, fullCols: 7, exp: expS },
  { sz: 'm', name: '中号', gap: 12, w0: 154, w1: 174.836, w2: CAP_M, halfCols: 5, fullCols: 6, exp: expM },
  { sz: 'l', name: '大号', gap: 14, w0: 190, w1: 220.05, w2: CAP_L, halfCols: 4, fullCols: 4, exp: expL },
];
const HOSTS = [
  { key: 'add', label: '添加文件夹浮层', id: 'spAddOvl', bodyId: 'spAddBody', gridSel: '#spAddBody .sp-fgrid', mobile: 'add' },
  { key: 'pick', label: '选择文件夹浮层', id: 'spPick', bodyId: 'spPickList', gridSel: '#spPickList .sp-fgrid', mobile: 'pick' },
];

/* 1100~1300 密采样过渡与 1278/1552/1553 接点, 其后采样到 3840 看缓增与封顶. */
const WIDE = [801, 850, 900, 950, 997, 1000, 1050, 1080, 1100, 1110, 1119, 1120, 1125, 1130,
  1140, 1141, 1150, 1156, 1157, 1160, 1175, 1200, 1225, 1250, 1270, 1277, 1278, 1279, 1280,
  1300, 1350, 1400, 1450, 1500, 1520, 1540, 1550, 1551, 1552, 1553, 1560, 1600, 1700, 1800,
  1900, 2000, 2200, 2400, 2560, 2800, 3200, 3840];
const NARROW = [721, 720, 650, 600, 561];
const PHONE = [560, 480, 390, 361, 320];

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

  /* 不加 --hide-scrollbars: 桌面段 .sp-adlg .bd 的 11px 经典滚动条必须真实出现. */
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1',
    '--window-size=2200,1100', 'about:blank',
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
  await view(2200, 1000);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2600);
  await EV('openSetPage(document.body)');
  await sleep(1200);

  const probe = async (h) => JSON.parse(await EV(`(function(){
    var host=document.getElementById('${h.id}');
    var body=document.getElementById('${h.bodyId}');
    var dlg=host.querySelector('.sp-adlg');
    var bd=host.querySelector('.sp-adlg .bd');
    var g=document.querySelector('${h.gridSel}');
    if(!g || !body || !bd || !dlg) return JSON.stringify({none:1, hidden:host.hidden});
    var cells=[].slice.call(g.querySelectorAll(':scope > .sp-fcell'));
    var cs=getComputedStyle(g);
    var tracks=cs.gridTemplateColumns.split(' ').map(parseFloat).filter(function(x){return isFinite(x)&&x>0;});
    var gr=g.getBoundingClientRect();
    var first=cells.length?cells[0].getBoundingClientRect():null;
    var card=g.querySelector('.sp-fcard');
    var cr=card?card.getBoundingClientRect():null;
    var r2=function(x){return Math.round(x*100)/100;};
    return JSON.stringify({
      win:innerWidth, sz:host.dataset.sz, hidden:host.hidden,
      gridW:r2(gr.width), cols:tracks.length, trackW:tracks.length?r2(tracks[0]):0,
      gap:parseFloat(cs.columnGap)||0, rowGap:parseFloat(cs.rowGap)||0,
      cardW:cr?r2(cr.width):null, cardH:cr?r2(cr.height):null,
      cells:cells.length, offsetX:first?r2(first.left-gr.left):null,
      bdScrollW:bd.offsetWidth-bd.clientWidth,
      gridOverflow:g.scrollWidth-g.clientWidth,
      bodyOverflow:bd.scrollWidth-bd.clientWidth,
      docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      cssC:cs.getPropertyValue('--sp-c').trim(), justify:cs.justifyContent
    });})()`));

  const setTier = async (h, sz) => {
    await EV(`(function(){SP.viewHost='${h.key}';spViewApply('grid','${sz}');return 1;})()`);
    await sleep(230);
  };

  const runHost = async (h) => {
    console.log('\n================ ' + h.label + ' (' + h.id + ') ================');

    console.log('\n== 1. ' + h.label + ' 网格三档: 1278/2560 双目标 + 视口缓增 (真实滚动条) ==');
    for (const t of TIERS) {
      await setTier(h, t.sz);
      const rows = [];
      for (const w of WIDE) {
        await view(w, 1000);
        await sleep(190);
        const m = await probe(h);
        if (m.none) throw new Error(h.label + ' 网格未渲染: ' + w + ' ' + t.sz);
        rows.push(m);
      }
      const half = rows.find((r) => r.win === 1278);
      const full = rows.find((r) => r.win === 2560);
      const caps = rows.filter((r) => r.win >= 1553);
      console.log('  ' + t.name + ' @1278: ' + half.cols + ' 列 x ' + half.cardW + ', gap ' + half.gap +
        ', offsetX ' + half.offsetX + ', 滚动条 ' + half.bdScrollW);
      console.log('  ' + t.name + ' @2560: ' + full.cols + ' 列 x ' + full.cardW + ', gap ' + full.gap +
        ', offsetX ' + full.offsetX + ', 滚动条 ' + full.bdScrollW);
      ok(rows.length === WIDE.length && rows.every((r) => r.sz === t.sz && r.cells === 36),
        t.name + ': 全采样点都起作用, data-sz 正确, 36 个目录网格已渲染', rows.length + '/' + WIDE.length);
      ok(half.bdScrollW >= 10 && full.bdScrollW >= 10,
        t.name + ': 1278/2560 在 11px 垂直滚动条真实可见下测量',
        'scrollW=' + half.bdScrollW + '/' + full.bdScrollW);
      ok(half.cols === t.halfCols && Math.abs(half.cardW - t.w1) <= 0.1 &&
        Math.abs(half.trackW - t.w1) <= 0.1 && Math.abs(half.gap - t.gap) <= 0.05 &&
        Math.abs(half.offsetX) <= 0.35 && Math.abs(half.cardH - half.cardW) <= 0.6,
        t.name + ' @1278 命中: ' + t.halfCols + ' 列 x ' + t.w1.toFixed(3) + ', 居中余量约 0',
        JSON.stringify({ cols: half.cols, cardW: half.cardW, trackW: half.trackW, gap: half.gap, offsetX: half.offsetX, cardH: half.cardH }));
      ok(full.cols === t.fullCols && Math.abs(full.cardW - t.w2) <= 0.1 &&
        Math.abs(full.trackW - t.w2) <= 0.1 && Math.abs(full.gap - t.gap) <= 0.05 &&
        Math.abs(full.offsetX) <= 0.35 && Math.abs(full.cardH - full.cardW) <= 0.6,
        t.name + ' @2560 命中: ' + t.fullCols + ' 列 x ' + t.w2.toFixed(2) + ', 居中余量约 0',
        JSON.stringify({ cols: full.cols, cardW: full.cardW, trackW: full.trackW, gap: full.gap, offsetX: full.offsetX, cardH: full.cardH }));

      let worst = 0, worstAt = null;
      for (const r of rows) {
        const d = Math.abs(r.cardW - t.exp(r.win));
        if (d > worst) { worst = d; worstAt = r.win; }
      }
      ok(worst <= 0.08, t.name + ': 801~3840 卡宽沿分段曲线',
        '最坏偏差 ' + worst.toFixed(3) + 'px @ ' + worstAt + ', ' + rows.length + ' 个宽度点');

      const asc = rows.slice().sort((a, b) => a.win - b.win);
      let worstDrop = 0, dropAt = null;
      for (let i = 1; i < asc.length; i++) {
        const d = asc[i - 1].cardW - asc[i].cardW;
        if (d > worstDrop) { worstDrop = d; dropAt = asc[i - 1].win + '->' + asc[i].win; }
      }
      ok(worstDrop <= 0.11, t.name + ': 卡宽随视口宽度不减', '最大回落 ' + worstDrop.toFixed(3) + 'px @ ' + dropAt);

      const low = asc.filter((r) => r.win <= 1100);
      ok(low.length > 0 && low.every((r) => Math.abs(r.cardW - t.w0) <= 0.08),
        t.name + ': <=1100 保持旧固定宽 ' + t.w0 + 'px', low.map((r) => r.win + ':' + r.cardW).join(', '));

      let worstStep = 0, stepAt = null;
      const dense = asc.filter((r) => r.win >= 1100 && r.win <= 1300);
      for (let i = 1; i < dense.length; i++) {
        const d = Math.abs(dense[i].cardW - dense[i - 1].cardW);
        if (d > worstStep) { worstStep = d; stepAt = dense[i - 1].win + '->' + dense[i].win; }
      }
      ok(worstStep <= 5.0, t.name + ': 1100~1300 过渡段相邻采样卡宽变化 <=5px (无宽度台阶)',
        '最大 ' + worstStep.toFixed(2) + 'px @ ' + stepAt);

      ok(caps.length >= 4 && caps.every((r) => Math.abs(r.cardW - t.w2) <= 0.08 && r.cols === t.fullCols),
        t.name + ': >=1553 浮层宽度封顶后卡宽 ' + t.w2.toFixed(2) + 'px, 列数 ' + t.fullCols + ' 不变',
        caps.map((r) => r.win + ':' + r.cols + 'x' + r.cardW).join(', '));

      ok(rows.every((r) => Math.abs(r.gap - t.gap) <= 0.01 && Math.abs(r.rowGap - t.gap) <= 0.01 && r.justify === 'center'),
        t.name + ': gap 仍为 ' + t.gap + ' 且余量仍居中',
        'gap=' + rows.map((r) => r.gap).filter((v, i, a) => a.indexOf(v) === i).join(',') +
        ' rowGap=' + rows.map((r) => r.rowGap).filter((v, i, a) => a.indexOf(v) === i).join(',') +
        ' justify=' + rows.map((r) => r.justify).filter((v, i, a) => a.indexOf(v) === i).join(','));

      const badSquare = rows.filter((r) => Math.abs(r.cardH - r.cardW) > 0.6);
      ok(badSquare.length === 0, t.name + ': 卡片 1:1 (高 = 宽)',
        badSquare.map((r) => r.win + ':' + r.cardW + 'x' + r.cardH).join(', ') || 'none');

      let worstCenter = 0, centerAt = null;
      for (const r of rows) {
        const used = r.cols * r.cardW + (r.cols - 1) * t.gap;
        const slack = Math.max(0, r.gridW - used);
        const d = Math.abs(r.offsetX - slack / 2);
        if (d > worstCenter) { worstCenter = d; centerAt = r.win; }
      }
      ok(worstCenter <= 1.0, t.name + ': 余量左右对称居中 (允许取整误差 1px)',
        '最坏差 ' + worstCenter.toFixed(3) + 'px @ ' + centerAt);

      ok(rows.every((r) => r.gridOverflow <= 0 && r.bodyOverflow <= 0 && r.docOverflow <= 0),
        t.name + ': 全采样点无横向溢出',
        rows.filter((r) => r.gridOverflow > 0 || r.bodyOverflow > 0 || r.docOverflow > 0)
          .map((r) => r.win + ':grid' + r.gridOverflow + ',body' + r.bodyOverflow + ',doc' + r.docOverflow).join(' | ') || 'none');
    }

    console.log('\n== 2. ' + h.label + ': 少量条目无滚动条时, 多出 11px 居中平分 ==');
    for (const t of TIERS) {
      await setTier(h, t.sz);
      await view(1278, 1000);
      await sleep(220);
      const before = await probe(h);
      const left = await EV(`(function(){
        var g=document.querySelector('${h.gridSel}');
        var cells=[].slice.call(g.querySelectorAll(':scope > .sp-fcell'));
        for(var i=cells.length-1;i>=3;i--) cells[i].remove();
        return g.querySelectorAll(':scope > .sp-fcell').length;})()`);
      await sleep(180);
      const after = await probe(h);
      const used = after.cols * after.cardW + (after.cols - 1) * t.gap;
      const slack = Math.max(0, after.gridW - used);
      ok(left === 3 && before.bdScrollW >= 10 && after.bdScrollW === 0 &&
        after.cols === before.cols && Math.abs(after.cardW - before.cardW) <= 0.08 &&
        Math.abs(after.offsetX - slack / 2) <= 1.0 &&
        after.gridOverflow <= 0 && after.bodyOverflow <= 0 && after.docOverflow <= 0,
        t.name + ': 3 条目录无滚动条时卡宽仍 ' + t.w1.toFixed(3) + 'px, 列数不变, 多出的窄余量居中, 无溢出',
        JSON.stringify({ left: left, beforeW: before.cardW, afterW: after.cardW, cols: after.cols,
          beforeScroll: before.bdScrollW, afterScroll: after.bdScrollW, gridW: after.gridW,
          offsetX: after.offsetX, halfSlack: +(slack / 2).toFixed(2) }));
    }

    console.log('\n== 3. ' + h.label + ': 721~561 保持旧固定值, <=560 保持手机规则 ==');
    for (const t of TIERS) {
      await setTier(h, t.sz);
      const narrow = [];
      for (const w of NARROW) {
        await view(w, 1000);
        await sleep(200);
        narrow.push(await probe(h));
      }
      ok(narrow.every((r) => Math.abs(r.cardW - t.w0) <= 0.08 && Math.abs(r.cardW - r.cardH) <= 0.05 &&
        Math.abs(r.gap - t.gap) <= 0.01 && r.gridOverflow <= 0 && r.bodyOverflow <= 0 && r.docOverflow <= 0),
        t.name + ': 721~561 卡宽仍 ' + t.w0 + 'px, gap ' + t.gap + ', 1:1 且无横向溢出',
        narrow.map((r) => r.win + ':' + r.cardW + '/' + r.cardH + ' off' + r.offsetX).join(', '));

      const phone = [];
      for (const w of PHONE) {
        await view(w, 780);
        await sleep(210);
        phone.push(await probe(h));
      }
      if (h.mobile === 'add') {
        ok(phone.every((r) => r.cols === 2 && Math.abs(r.gap - 10) <= 0.01 &&
          Math.abs(r.offsetX) <= 0.3 && Math.abs(r.cardW - (r.gridW - 10) / 2) <= 0.3 &&
          Math.abs(r.cardH - r.cardW) <= 0.6 &&
          r.gridOverflow <= 0 && r.bodyOverflow <= 0 && r.docOverflow <= 0),
          t.name + ': <=560 五档宽度均 2 列 1fr, gap10, offsetX 0, 1:1 且无溢出',
          phone.map((r) => r.win + ':' + r.cols + 'x' + r.cardW + '/off' + r.offsetX).join(', '));
      } else {
        const mobileOk = phone.every((r) => {
          const expectCols = Math.floor((r.gridW + 8 + 0.01) / 100);
          const used = r.cols * r.cardW + (r.cols - 1) * 8;
          return r.cols === expectCols && Math.abs(r.cardW - 92) <= 0.08 &&
            Math.abs(r.gap - 8) <= 0.01 && Math.abs(r.offsetX - (r.gridW - used) / 2) <= 1.0 &&
            Math.abs(r.cardH - r.cardW) <= 0.6 &&
            r.gridOverflow <= 0 && r.bodyOverflow <= 0 && r.docOverflow <= 0;
        });
        ok(mobileOk, t.name + ': <=560 五档宽度均 92px 固定列宽, gap8, 居中对齐, 1:1 且无溢出',
          phone.map((r) => r.win + ':' + r.cols + 'x' + r.cardW + '/off' + r.offsetX).join(', '));
      }
    }
  };

  await EV('spAddOpen()');
  await sleep(1000);
  await EV(`spAddLoad(${JSON.stringify(fixtureUrl)}, true)`);
  await sleep(1000);
  ok(await EV(`!document.getElementById('spAddOvl').hidden && !!document.querySelector('#spAddBody .sp-fgrid')`),
    '添加文件夹浮层已打开并渲染 36 个目录');
  await runHost(HOSTS[0]);
  await EV('spAddClose()');
  await sleep(400);

  await EV(`(function(){spPickDir({title:'选择文件夹',path:${JSON.stringify(fixtureUrl)},root:${JSON.stringify(fixtureUrl)}});return 1;})()`);
  await sleep(1200);
  ok(await EV(`!document.getElementById('spPick').hidden && !!document.querySelector('#spPickList .sp-fgrid')`),
    '选择文件夹浮层已打开并渲染 36 个目录');
  await runHost(HOSTS[1]);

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
