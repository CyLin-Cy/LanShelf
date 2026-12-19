/* T 模型改动的验证脚本 (2026-12-11).
   量三处网格在各窗口宽度下的列数/卡宽/留白, 并检查零阶跃.

   用法: node test-manual/verify-T-model.mjs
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

  console.log('\n== 1. 主页网格: 卡宽是否恒定(零阶跃) ==');
  console.log('win   | 内容宽 | 列数 | 卡宽  | 卡高  | offsetX | 横向溢出');
  console.log('------+--------+------+-------+-------+---------+---------');
  const rows = [];
  for (let w = 2200; w >= 600; w -= 20) {
    await view(w, 900);
    await sleep(230);
    const m = await probeGrid();
    rows.push(m);
    if (w % 100 === 0 || w === 600) {
      console.log(String(m.win).padEnd(5) + ' | ' + String(m.contentW).padEnd(6) + ' | ' +
        String(m.cols).padEnd(4) + ' | ' + String(m.cardW).padEnd(5) + ' | ' +
        String(m.cardH).padEnd(5) + ' | ' + String(m.offsetX).padEnd(7) + ' | ' + m.overflow);
    }
  }

  /* 桌面段(>=1000)卡宽必须恒定 */
  const desktop = rows.filter((r) => r.win >= 1000);
  const uniqW = [...new Set(desktop.map((r) => r.cardW))];
  ok(uniqW.length === 1, '桌面段(>=1000px)卡宽恒定, 只有一个值', uniqW.join('/') + ' (共 ' + desktop.length + ' 个宽度点)');

  /* 中间段(561~999)卡宽应连续变化, 每 20px 窗口最多变 7px (clamp 斜率 0.3007) */
  const mid = rows.filter((r) => r.win > 560 && r.win < 1000).sort((a, b) => b.win - a.win);
  let maxStep = 0;
  for (let i = 1; i < mid.length; i++) maxStep = Math.max(maxStep, Math.abs(mid[i].cardW - mid[i - 1].cardW));
  ok(maxStep < 8, '中间段(561~999)卡宽连续变化, 每 20px 窗口变化 < 8px', 'max ' + maxStep.toFixed(1) + 'px');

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

  console.log('\n== 2. 手机段(<=560): 是否保持 1fr 铺满 ==');
  for (const w of [560, 480, 412, 390, 361, 320]) {
    await view(w, 780);
    await sleep(300);
    const m = await probeGrid();
    console.log('  win ' + String(w).padEnd(4) + ': ' + m.cols + ' 列, 卡宽 ' + m.cardW +
      ', offsetX ' + m.offsetX + ' (手机段应 = 0, 表示铺满)');
  }
  const mob = await probeGrid();
  ok(mob.offsetX === 0, '手机段 offsetX = 0 (保持 1fr 铺满)', mob.offsetX);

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
