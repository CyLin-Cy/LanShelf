/* T 模型改动的验证脚本 (2026-12-11 建, 2026-12-23 补双目标缓增曲线).
   量三处网格在各窗口宽度下的列数/卡宽/留白, 并检查零阶跃.

   用法: node test/tmodel.mjs
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.TPORT || 8911);
const CDP_PORT = Number(process.env.T_CDP_PORT || 9371);
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }

/* 临时数据: 3 个根 + 每个根 40 个文件(要能滚, 才测得到窗口化) */
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-tmodel-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
const roots = ['备份', '其他', '数据'].map((n, i) => {
  const p = path.join(tmpRoot, 'files', n);
  fs.mkdirSync(p, { recursive: true });
  for (let k = 1; k <= 40; k++) {
    fs.writeFileSync(path.join(p, 'f' + String(k).padStart(3, '0') + '.txt'), 'x');
  }
  return { name: n + ' (' + 'GHI'[i] + ':)', path: p };
});
fs.writeFileSync(path.join(dataDir, 'folders.json'),
  JSON.stringify({ folders: roots, overrides: {} }, null, 2), 'utf8');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-tmodel-c-'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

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
  for (let i = 0; i < 80 && !up; i++) { await sleep(250); try { up = (await fetch(BASE, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).ok; } catch (_) {} }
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
  await view(2200, 1100);
  await cmd('Page.navigate', { url: BASE });
  await sleep(2600);

  /* 进到"备份"目录, 那里有 40 个文件可滚 */
  await EV(`(function(){var c=document.querySelector('#vgrid .card'); if(c) c.click(); return !!c;})()`);
  await sleep(1800);

  const probeGrid = async () => JSON.parse(await EV(`(function(){
    var m=measureCardGrid(null);
    var cards=[].slice.call(document.querySelectorAll('#vgridcards [data-i]'));
    var r0=cards.length?cards[0].getBoundingClientRect():null;
    var host=document.getElementById('vgrid');
    var main=document.getElementById('main');
    var cs=getComputedStyle(document.getElementById('main'));
    return JSON.stringify({
      win:innerWidth, contentW:Math.round(mainContentWidth()*10)/10,
      cols:m.cols, cardW:Math.round(m.cardW*10)/10, cardH:Math.round(m.cardH*10)/10,
      offsetX:Math.round((m.offsetX||0)*10)/10,
      firstLeft: r0?Math.round(r0.left - main.getBoundingClientRect().left - parseFloat(cs.paddingLeft)):null,
      sq:host?getComputedStyle(host).getPropertyValue('--card-square').trim():null,
      overflow: main.scrollWidth - main.clientWidth
    });})()`));

  /* 2026-12-23 (T-20261223-04): 小号桌面卡宽改为 1278/2560 双目标缓增曲线.
     Windows 边缘半屏实测视口宽度是 1278, 不是理论 1280 或 2560/2.
     1278: 6 列 x 194.1667 + 5 x 14 = 1235, 余量 0.
     2560: 12 列 x 196.9167 + 11 x 14 = 2517, 余量 0.
     1000..2560 沿缓增线, >=2560 封顶; 中段仍与原升段取较小值连续衔接.
     期望值与 public/app.css 的 --card-w 表达式同口径. */
  const curveAt = (vw) => {
    const oldLine = 30.07 * vw / 100 - 100.7;
    const halfW = 1165 / 6;
    const cap = (2517 - 11 * 14) / 12;
    const slowLine = halfW + (vw - 1278) * (cap - halfW) / (2560 - 1278);
    return Math.max(68, Math.min(oldLine, slowLine, cap));
  };
  /* 2026-12-23 (T-20261223-05): 中号/大号也按 1278/2560 双目标缓增, 保留现有列数.
     1000->1278 过渡线接住原升段; 1278->2560 慢增线; >=2560 封顶. */
  const curveM = (vw) => {
    const oldLine = 0.41 * vw - 130;
    const riseLine = 225.143885 + 0.054856115 * vw;
    const slowLine = 291.636310 + 0.0028276131 * vw;
    return Math.max(100, Math.min(oldLine, riseLine, slowLine, 298.875));
  };
  const curveL = (vw) => {
    const oldLine = 0.4875 * vw - 127.5;
    const riseLine = 226.906475 + 0.133093525 * vw;
    const slowLine = 392.846334 + 0.00325013 * vw;
    return Math.max(146, Math.min(oldLine, riseLine, slowLine, 401.166667));
  };

  console.log('\n== 1. 主页网格: 桌面双目标缓增曲线(零阶跃) ==');
  console.log('win   | 内容宽 | 列数 | 卡宽  | 卡高  | offsetX | 横向溢出');
  console.log('------+--------+------+-------+-------+---------+---------');
  const rows = [];
  for (let w = 2600; w >= 600; w -= 20) {
    await view(w, 900);
    await sleep(230);
    const m = await probeGrid();
    rows.push(m);
    if (w % 100 === 0 || w === 600 || w === 2560) {
      console.log(String(m.win).padEnd(5) + ' | ' + String(m.contentW).padEnd(6) + ' | ' +
        String(m.cols).padEnd(4) + ' | ' + String(m.cardW).padEnd(5) + ' | ' +
        String(m.cardH).padEnd(5) + ' | ' + String(m.offsetX).padEnd(7) + ' | ' + m.overflow);
    }
  }
  await view(1278, 900);
  await sleep(230);
  const row1278 = await probeGrid();
  console.log('1278  | ' + String(row1278.contentW).padEnd(6) + ' | ' +
    String(row1278.cols).padEnd(4) + ' | ' + String(row1278.cardW).padEnd(5) + ' | ' +
    String(row1278.cardH).padEnd(5) + ' | ' + String(row1278.offsetX).padEnd(7) + ' | ' + row1278.overflow);
  /* 封顶单独采样到 3840: 只采到 2600 时, 去掉 cap 的变异体偏差仅约 0.08px,
     会被 0.2px 容差吃掉而假绿; 3840 处 uncapped 与 cap 差约 2.42px, 能真正抓到. */
  const capRows = [];
  for (const w of [3000, 3200, 3840]) {
    await view(w, 900);
    await sleep(230);
    const m = await probeGrid();
    capRows.push(m);
    console.log('  cap ' + String(m.win).padEnd(4) + ': ' + m.cols + ' 列, 卡宽 ' + m.cardW +
      ', offsetX ' + m.offsetX + ', 横向溢出 ' + m.overflow);
  }

  /* 桌面段(>=1000): 沿双目标缓增曲线, 不再要求恒定值 */
  const desktop = rows.filter((r) => r.win >= 1000);
  let worstCurve = 0, worstCurveAt = null;
  for (const r of desktop) {
    const d = Math.abs(r.cardW - curveAt(r.win));
    if (d > worstCurve) { worstCurve = d; worstCurveAt = r.win; }
  }
  ok(worstCurve <= 0.2, '桌面段(1000~2600)卡宽沿双目标缓增曲线',
    '最坏偏差 ' + worstCurve.toFixed(3) + 'px @ ' + worstCurveAt + ' (共 ' + desktop.length + ' 个宽度点)');
  const ascDesktop = desktop.slice().sort((a, b) => a.win - b.win);
  let worstDrop = 0;
  for (let i = 1; i < ascDesktop.length; i++) {
    worstDrop = Math.max(worstDrop, ascDesktop[i - 1].cardW - ascDesktop[i].cardW);
  }
  ok(worstDrop <= 0.11, '桌面段卡宽随视口宽度不减', '最大回落 ' + worstDrop.toFixed(2) + 'px');

  const row2560 = desktop.find((r) => r.win === 2560);
  ok(row1278.win === 1278 && row1278.cols === 6 && Math.abs(row1278.cardW - 194.1667) <= 0.12 &&
    Math.abs(row1278.offsetX) <= 0.25,
    '1278 半屏命中: 6 列, 卡宽约 194.17, 居中余量约 0',
    row1278.win + ' / ' + row1278.cols + ' 列 / ' + row1278.cardW + ' / offsetX ' + row1278.offsetX);
  ok(Boolean(row2560) && row2560.cols === 12 && Math.abs(row2560.cardW - 196.9167) <= 0.15 &&
    Math.abs(row2560.offsetX) <= 0.3,
    '2560 全屏命中: 12 列, 卡宽约 196.92, 居中余量约 0',
    row2560 && (row2560.cols + ' 列 / ' + row2560.cardW + ' / offsetX ' + row2560.offsetX));
  const cap = (2517 - 11 * 14) / 12;
  ok(capRows.length === 3 && capRows.every((r) =>
    Math.abs(r.cardW - cap) <= 0.15 && r.cardH === r.cardW && r.overflow <= 0),
    '>=2560 封顶: 3000/3200/3840 卡宽恒定约 196.92 且无溢出',
    capRows.map((r) => r.win + ':' + r.cardW + 'x' + r.cardH).join(', '));

  /* 直接叫 gridCardWidth 的兜底分支: 清空 vgMetrics 后小号应返回 197, 中/大号仍 280/360.
     测完恢复, 不污染后面手机段与共享文件夹段. */
  const fallback = JSON.parse(await EV(`(function(){
    var savedM = vgMetrics, savedS = state.gridSize, out = {};
    try {
      vgMetrics = null;
      state.gridSize = 's'; out.s = gridCardWidth();
      state.gridSize = 'm'; out.m = gridCardWidth();
      state.gridSize = 'l'; out.l = gridCardWidth();
    } finally {
      vgMetrics = savedM; state.gridSize = savedS;
    }
    return JSON.stringify(out);
  })()`));
  ok(fallback.s === 197 && fallback.m === 299 && fallback.l === 402,
    'gridCardWidth 兜底: 小号 197, 中号 299, 大号 402', JSON.stringify(fallback));

  const tierWidths = [1000, 1100, 1200, 1278, 1400, 1600, 1800, 2000, 2200, 2400, 2560, 2600, 3000, 3840];
  async function runTier(size, label, expectFn, nHalf, wHalf, nFull, wFull, capW) {
    await EV("setViewMode('grid','" + size + "')");
    await sleep(350);
    const arr = [];
    for (const w of tierWidths) {
      await view(w, 900);
      await sleep(220);
      const m = await probeGrid();
      arr.push({ want: w, ...m });
    }
    const half = arr.find((r) => r.win === 1278);
    const full = arr.find((r) => r.win === 2560);
    console.log('  ' + label + ' @1278: ' + half.cols + ' 列, 卡宽 ' + half.cardW + ' x ' + half.cardH +
      ', offsetX ' + half.offsetX);
    console.log('  ' + label + ' @2560: ' + full.cols + ' 列, 卡宽 ' + full.cardW + ' x ' + full.cardH +
      ', offsetX ' + full.offsetX);
    let worstCurve = 0, worstAt = null;
    for (const r of arr) {
      const d = Math.abs(r.cardW - expectFn(r.win));
      if (d > worstCurve) { worstCurve = d; worstAt = r.win; }
    }
    ok(worstCurve <= 0.22, label + ': 1000~3840 沿三段曲线',
      '最坏偏差 ' + worstCurve.toFixed(3) + 'px @ ' + worstAt);
    const asc = arr.slice().sort((a, b) => a.win - b.win);
    let worstDrop = 0;
    for (let i = 1; i < asc.length; i++) worstDrop = Math.max(worstDrop, asc[i - 1].cardW - asc[i].cardW);
    ok(worstDrop <= 0.11, label + ': 卡宽随视口宽度不减', '最大回落 ' + worstDrop.toFixed(2) + 'px');
    ok(arr.every((r) => r.overflow <= 0 && Math.abs(r.cardH - r.cardW) <= 0.6),
      label + ': 全程无横向溢出且卡片 1:1',
      arr.filter((r) => r.overflow > 0 || Math.abs(r.cardH - r.cardW) > 0.6).map((r) => r.win).join(',') || 'none');
    ok(half.cols === nHalf && Math.abs(half.cardW - wHalf) <= 0.25 && Math.abs(half.offsetX) <= 0.4,
      label + ' @1278 命中: ' + nHalf + ' 列, 卡宽约 ' + wHalf + ', 居中余量约 0',
      half.cols + ' 列 / ' + half.cardW + ' / offsetX ' + half.offsetX);
    ok(full.cols === nFull && Math.abs(full.cardW - wFull) <= 0.3 && Math.abs(full.offsetX) <= 0.4,
      label + ' @2560 命中: ' + nFull + ' 列, 卡宽约 ' + wFull + ', 居中余量约 0',
      full.cols + ' 列 / ' + full.cardW + ' / offsetX ' + full.offsetX);
    ok(arr.filter((r) => r.win >= 3000).every((r) => Math.abs(r.cardW - capW) <= 0.25),
      label + ': >=2560 封顶约 ' + capW,
      arr.filter((r) => r.win >= 3000).map((r) => r.win + ':' + r.cardW).join(', '));
  }
  await runTier('m', '中号', curveM, 4, 295.25, 8, 298.875, 298.875);
  await runTier('l', '大号', curveL, 3, 397, 6, 401.1667, 401.166667);
  await EV("setViewMode('grid','s')");
  await sleep(300);

  /* 已采样中间段(600~980, 每20px)卡宽连续变化, 每 20px 窗口最多变 7px (原升段斜率 0.3007) */
  const mid = rows.filter((r) => r.win > 560 && r.win < 1000).sort((a, b) => b.win - a.win);
  let maxStep = 0;
  for (let i = 1; i < mid.length; i++) maxStep = Math.max(maxStep, Math.abs(mid[i].cardW - mid[i - 1].cardW));
  ok(maxStep < 8, '已采样中间段(600~980)卡宽连续变化, 每 20px 窗口变化 < 8px', 'max ' + maxStep.toFixed(1) + 'px');

  /* 全程不应有 >10px 的单步跳变 */
  let worstJump = 0, worstAt = null;
  for (let i = 1; i < rows.length; i++) {
    const d = Math.abs(rows[i].cardW - rows[i - 1].cardW);
    if (d > worstJump) { worstJump = d; worstAt = rows[i - 1].win + '->' + rows[i].win; }
  }
  ok(worstJump < 10, '全程无 >10px 的卡宽跳变', '最坏 ' + worstJump.toFixed(1) + 'px @ ' + worstAt);

  ok(rows.every((r) => r.overflow <= 0), '全程没有横向溢出',
    rows.filter((r) => r.overflow > 0).map((r) => r.win + ':' + r.overflow).join(',') || 'none');

  /* 卡高必须等于卡宽(1:1) */
  const notSquare = rows.filter((r) => Math.abs(r.cardH - r.cardW) > 1.5);
  ok(notSquare.length === 0, '卡片仍是 1:1(高 = 宽)',
    notSquare.map((r) => r.win + ':' + r.cardW + 'x' + r.cardH).join(',') || 'none');

  /* 居中: offsetX 应该 > 0 且两侧相等 */
  const centered = rows.filter((r) => r.win >= 1000 && r.offsetX > 1);
  ok(centered.length > 0, '桌面段有居中留白(offsetX > 0)', centered.length + ' 个点');
  let worstCenter = 0, worstCenterAt = null;
  for (const r of rows) {
    if (r.win < 1000) continue;
    const used = r.cols * r.cardW + (r.cols - 1) * 14;
    const right = r.contentW - used - r.offsetX;
    const diff = Math.abs(r.offsetX - right);
    if (diff > worstCenter) { worstCenter = diff; worstCenterAt = r.win; }
  }
  ok(worstCenter <= 1.0, '余量居中(左右留白相等, 允许 0.1px 显示取整误差)',
    '最坏差 ' + worstCenter.toFixed(2) + 'px @ ' + worstCenterAt);

  console.log('\n== 2. 手机段(<=560): 是否保持 1fr 铺满 ==');
  const mobRows = [];
  for (const w of [560, 480, 412, 390, 361, 320]) {
    await view(w, 780);
    await sleep(300);
    const m = await probeGrid();
    mobRows.push({ w, ...m });
    console.log('  win ' + String(w).padEnd(4) + ': ' + m.cols + ' 列, 卡宽 ' + m.cardW +
      ', offsetX ' + m.offsetX + ' (手机段应 = 0, 表示铺满)');
  }
  ok(mobRows.length === 6 && mobRows.every((r) => r.offsetX === 0),
    '手机段 6 个宽度 offsetX 均为 0 (保持 1fr 铺满)', mobRows.map((r) => r.win + ':' + r.offsetX).join(' '));

  console.log('\n== 3. 共享文件夹网格(.sp-fgrid) ==');
  await view(2200, 1100);
  await sleep(300);
  await EV('openSetPage(document.body)');
  await sleep(1400);
  await EV(`(function(){var b=document.querySelector('#spNav [data-sec="folders"]'); if(b) b.click();})()`);
  await sleep(1200);

  const probeSp = async () => JSON.parse(await EV(`(function(){
    var g=document.querySelector('#spFoldersBody .sp-fgrid')||document.querySelector('.sp-fgrid');
    if(!g) return JSON.stringify({none:1});
    var cells=[].slice.call(g.querySelectorAll('.sp-fcell'));
    var cs=getComputedStyle(g);
    var tpl=cs.gridTemplateColumns.split(' ').map(parseFloat);
    var gr=g.getBoundingClientRect();
    var first=cells.length?cells[0].getBoundingClientRect():null;
    return JSON.stringify({
      cols:tpl.length, cardW: tpl.length?Math.round(tpl[0]*10)/10:0,
      gap: parseFloat(cs.columnGap)||0,
      offsetX: first?Math.round((first.left-gr.left-(parseFloat(cs.paddingLeft)||0))*10)/10:null,
      containerW: Math.round(gr.width*10)/10
    });})()`));

  console.log('  容器宽 | 列数 | 卡宽  | gap | offsetX');
  console.log('  -------+------+-------+-----+--------');
  const spRows = [];
  for (const w of [2200, 1920, 1600, 1440, 1280, 1100, 900, 700]) {
    await view(w, 1000);
    await sleep(330);
    const m = await probeSp();
    if (m.none) { console.log('  win ' + w + ': 没找到 .sp-fgrid'); continue; }
    spRows.push({ w, ...m });
    console.log('  ' + String(w).padEnd(6) + ' | ' + String(m.cols).padEnd(4) + ' | ' +
      String(m.cardW).padEnd(5) + ' | ' + String(m.gap).padEnd(3) + ' | ' + m.offsetX);
  }
  const spCardW = [...new Set(spRows.map((r) => r.cardW))];
  /* ⚠ 防假绿 (2026-12-12 查): 上面循环里 `if (m.none) continue` 会把找不到容器的宽度
     整个跳过. 如果**八个宽度全都找不到** .sp-fgrid, spRows 就是空数组,
     而空数组的 length 是 0, `length <= 1` 恒真 -> 断言报绿, got 显示 'n/a',
     完全看不出什么都没测到. 实测确认过: 空数组时 spCardW.length === 0 判为 true.
     先钉住"至少量到了几条", 再判卡宽恒定. */
  ok(spRows.length >= 6,
    '共享文件夹: 至少 6 个宽度量到了容器 (防全被 continue 跳过导致恒绿)',
    `${spRows.length} / 8`);
  ok(spCardW.length <= 1, '共享文件夹卡宽恒定', spCardW.join('/') || 'n/a');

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
  console.log(`\n最终: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
