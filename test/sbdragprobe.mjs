/* 滚动条命中区域: 透明边框能不能扩大"滑块"的可拖范围 (2026-12-11)

   目的: 验证一个具体修法 -- 把轨道加宽, 但用透明 border + background-clip
   把**视觉**宽度收回去, 于是命中区域变大而外观不变:
     ::-webkit-scrollbar{width:28px}
     ::-webkit-scrollbar-thumb{border:11.5px solid transparent;background-clip:padding-box}

   ⚠ 这份探针回答的核心问题是: Chrome 判定"按在滑块上"用的是**边框盒(28px)**
     还是**着色区(5px)**? 如果是后者, 这个修法就无效, 不能写进 CSS.

   ⚠ 两个已踩的坑, 这里都避开了:
   1. 触摸事件到不了原生滚动条. CDP 的 Input.dispatchTouchEvent 全部返回 scrollTop=0,
      即使横向偏移为 0 -- 说明合成触摸根本没命中滚动条, 不是"被中断".
      所以这里改用鼠标事件(鼠标至少能命中, 见下一条).
   2. 只看"scrollTop 变了"会把**点轨道翻页**误判成拖动. 判据改成**位移量**:
      先把 scrollTop 置 2000(滑块落在轨道中部), 再按下并纵向拖 100px.
        真拖动  -> 位移约 1000px (10px 内容 / 1px 轨道, 由 3600/360 得出)
        点翻页  -> 位移约 400px  (一屏)
        没命中  -> 位移 0
      三个区间差得很开, 不会混淆.

   用法: node test/sbdragprobe.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdragprobe.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9333);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-dragp-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=900,1500', 'about:blank',
], { stdio: 'ignore' });

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;background:#111;color:#ddd;font:14px system-ui}
  .box{width:300px;height:400px;overflow-y:auto;background:#1b1f27;margin:10px;border:1px solid #333}
  .box p{margin:0;line-height:20px}
  /* A: 现状 -- 11px 轨道, thumb 3px 边框收窄视觉(着色区 5px) */
  #a::-webkit-scrollbar{width:11px}
  #a::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  /* B: 28px 轨道, 着色区仍 5px (11.5px 透明边框) */
  #b::-webkit-scrollbar{width:28px}
  #b::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;
       border:11.5px solid transparent;background-clip:padding-box}
  /* C: 28px 轨道, 着色区铺满整个边框盒(对照组: 命中区与着色区一致) */
  #c::-webkit-scrollbar{width:28px}
  #c::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px}
</style></head><body>
<div class="box" id="a">${'<p>row A</p>'.repeat(200)}</div>
<div class="box" id="b">${'<p>row B</p>'.repeat(200)}</div>
<div class="box" id="c">${'<p>row C</p>'.repeat(200)}</div>
</body></html>`;

try {
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await cmd('Emulation.setDeviceMetricsOverride', { width: 900, height: 1500, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(PAGE) });
  await sleep(1000);

  const info = JSON.parse((await EV(`JSON.stringify(['a','b','c'].map(function(k){
    var e = document.getElementById(k);
    var r = e.getBoundingClientRect();
    return { id: k, sbW: Math.round((e.offsetWidth - e.clientWidth - 2) * 2) / 2,
             right: r.right, top: r.top, h: r.height,
             scrollH: e.scrollHeight, clientH: e.clientHeight };
  }))`)) || '[]');
  console.log('=== 三块实测 ===');
  for (const i of info) {
    const thumbH = Math.round(i.clientH * i.clientH / i.scrollH);
    const travel = i.clientH - thumbH;
    console.log(`  #${i.id} sbW=${i.sbW} right=${i.right} top=${i.top} h=${i.h} scrollH=${i.scrollH} 滑块高=${thumbH} 行程=${travel}`);
  }

  /* 在 scrollTop=2000 处按下, 纵向拖 100px, 看位移量落在哪个区间 */
  const dragAt = async (boxId, dx, label) => {
    const i = info.find((x) => x.id === boxId);
    const thumbH = i.clientH * i.clientH / i.scrollH;
    const travel = i.clientH - thumbH;
    const maxScroll = i.scrollH - i.clientH;
    const SET = 2000;
    await EV(`(function(){ document.getElementById('${boxId}').scrollTop = ${SET}; return 1; })()`);
    await sleep(150);
    /* 滑块纵向中心: 轨道顶 + (scrollTop/maxScroll)*travel + thumbH/2 */
    const thumbCenterY = i.top + (SET / maxScroll) * travel + thumbH / 2;
    const x = i.right - dx;
    const y = thumbCenterY;
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(60);
    for (let s = 1; s <= 5; s++) {
      await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y + 20 * s, button: 'left', buttons: 1 });
      await sleep(40);
    }
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y + 100, button: 'left' });
    await sleep(180);
    const after = await EV(`document.getElementById('${boxId}').scrollTop`);
    const delta = after - SET;
    let kind;
    if (delta > 800) kind = 'DRAG';        /* ~1000: 跟手拖动 */
    else if (delta > 200) kind = 'JUMP';   /* ~400:  点轨道翻页 */
    else if (delta > 20) kind = 'small';
    else kind = 'NONE';
    console.log(`  [${kind.padEnd(5)}] #${boxId} dx=${dx} (${label})  delta=${delta}`);
    return { kind, delta };
  };

  console.log('\n=== 按下点离右缘 dx, 纵向拖 100px ===');
  console.log('  dx=5  落在着色区中心 (三块都在滑块上)');
  console.log('  dx=14 28px 轨的边框盒中心附近, 但 B 的着色区只有 5px -> 关键判据');
  console.log('');
  for (const [k, dx, lb] of [
    ['a', 5, '11px 轨 / 着色区中心'],
    ['a', 9, '11px 轨 / 着色区边缘外'],
    ['b', 5, '28px 轨 / 着色区中心'],
    ['b', 14, '28px 轨 / 边框盒中心, 着色区外'],
    ['b', 24, '28px 轨 / 边框盒右缘, 着色区外'],
    ['c', 5, '28px 轨满着色 / 中心'],
    ['c', 14, '28px 轨满着色 / 边框盒中心'],
    ['c', 24, '28px 轨满着色 / 边框盒右缘'],
  ]) {
    await dragAt(k, dx, lb);
  }

  console.log('\n--- 结论 ---');
  console.log('  若 B 的 dx=14/24 为 JUMP/NONE 而 C 的同位置为 DRAG,');
  console.log('  说明命中区跟着**着色区**走, 透明边框不扩大命中 -> 该修法无效.');
  console.log('  若 B 的 dx=14/24 也是 DRAG, 说明命中区是**边框盒** -> 修法有效.');
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
