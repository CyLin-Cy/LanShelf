/* 移动端 vs 桌面端 滚动条本质对比 (2026-12-11)

   用户问: "移动端的滚动条和桌面端的不一样吗?"
   这个质疑指向一个我上一轮没验的前提: 我默认了两端都是"经典滚动条"(占布局空间),
   但 Chrome for Android 的原生滚动条默认是 **overlay**(不占空间, 滚动时淡入淡出).
   如果项目用 ::-webkit-scrollbar 把它强制成经典滚动条, 那"11px 占位"与
   "拖出范围就断" 这两件事**都是项目自己引入的**, 不是移动端原生行为.

   这份探针在真机(emulator-5554)与桌面 headless 上跑**同一组对照**, 只量事实:
     组1 无任何自定义滚动条规则        -> 默认是 overlay 还是 classic?
     组2 ::-webkit-scrollbar{width:11px} -> 项目现状
     组3 ::-webkit-scrollbar{width:28px} + 透明边框 -> 本次修法
     组4 scrollbar-width:thin          -> 标准属性
     组5 scrollbar-width:none          -> 标准属性

   判据: sbW = offsetWidth - clientWidth - 左右边框.
     sbW = 0 且能滚  -> overlay(不占布局)
     sbW > 0 且能滚  -> classic(占布局)

   用法:
     node test/sboverlay.mjs             # 桌面 headless
     node test/sboverlay.mjs device      # 真机(需 adb forward tcp:9229)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sboverlay.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MODE = (process.argv[2] || '').trim() || 'mobile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 测试页: 五组容器, 内容都远超容器高, 保证能滚 */
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;padding:8px;background:#111;color:#ddd;font:13px system-ui}
  .box{width:300px;height:180px;overflow-y:auto;background:#1b1f27;margin:8px 0;
       border:1px solid #444}
  .box p{margin:0;line-height:18px}
  /* 组2: 项目现状 */
  #g2::-webkit-scrollbar{width:11px;height:11px}
  #g2::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  #g2::-webkit-scrollbar-track{background:transparent}
  /* 组3: 本次修法 */
  #g3::-webkit-scrollbar{width:28px;height:28px}
  #g3::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;
       border:11.5px solid transparent;background-clip:padding-box}
  #g3::-webkit-scrollbar-track{background:transparent}
  /* 组4: 标准 thin */
  #g4{scrollbar-width:thin}
  /* 组5: 标准 none */
  #g5{scrollbar-width:none}
</style></head><body>
<div class="box" id="g1"><p>g1 无自定义规则 (默认)</p>${'<p>row</p>'.repeat(80)}</div>
<div class="box" id="g2"><p>g2 webkit 11px (项目现状)</p>${'<p>row</p>'.repeat(80)}</div>
<div class="box" id="g3"><p>g3 webkit 28px + 透明边框 (本次修法)</p>${'<p>row</p>'.repeat(80)}</div>
<div class="box" id="g4"><p>g4 scrollbar-width:thin</p>${'<p>row</p>'.repeat(80)}</div>
<div class="box" id="g5"><p>g5 scrollbar-width:none</p>${'<p>row</p>'.repeat(80)}</div>
</body></html>`;

const MEASURE = `(function(){
  var out = [];
  ['g1','g2','g3','g4','g5'].forEach(function(k){
    var e = document.getElementById(k);
    if (!e) { out.push({ id: k, err: 'missing' }); return; }
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0;
    var br = parseFloat(cs.borderRightWidth) || 0;
    var sbW = Math.round((e.offsetWidth - e.clientWidth - bl - br) * 10) / 10;
    out.push({
      id: k,
      sbW: sbW,
      canScroll: e.scrollHeight > e.clientHeight + 1,
      offsetW: e.offsetWidth,
      clientW: e.clientWidth,
      swProp: cs.scrollbarWidth,
      ua: navigator.userAgent.indexOf('Android') >= 0 ? 'android' : 'desktop'
    });
  });
  return JSON.stringify(out);
})()`;

let chrome = null;
let profile = null;
let wsUrl = null;

if (MODE === 'device') {
  let targets = null;
  for (let i = 0; i < 20 && !targets; i++) {
    await sleep(300);
    try { targets = await (await fetch('http://127.0.0.1:9229/json/list')).json(); } catch (_) {}
  }
  if (!targets) { console.log('连不上真机 CDP: 先 adb forward tcp:9229 localabstract:chrome_devtools_remote'); process.exit(1); }
  const page = targets.find((t) => t.type === 'page');
  if (!page) { console.log('没有可用 page target'); process.exit(1); }
  wsUrl = page.webSocketDebuggerUrl;
  console.log('目标(真机): ' + page.url);
} else {
  const CHROME = process.env.CHROME_PATH || [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].find((p) => fs.existsSync(p));
  if (!CHROME) { console.log('找不到 Chrome'); process.exit(1); }
  const PORT = Number(process.env.CDP_PORT || 9333);
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-ovl-'));
  /* ⚠ 不加 --hide-scrollbars: 那个 flag 会让 headless 不画滚动条, 量出来全是 overlay,
     分不清"默认就是 overlay"还是"被 flag 藏了". 本项目踩过这条(见计划文档 A3). */
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu',
    '--window-size=420,900', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets) { console.log('Chrome 没起来'); process.exit(1); }
  wsUrl = targets.find((t) => t.type === 'page').webSocketDebuggerUrl;
  console.log('目标(桌面 headless, mode=' + MODE + ')');
}

const ws = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
let id = 0; const pend = new Map();
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
ws.addEventListener('message', (ev) => {
  let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
});
const cmd = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
const EV = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result && r.result.result ? r.result.result.value : undefined;
};

try {
  await cmd('Page.enable');
  if (MODE === 'device') {
    /* 真机: 走 data: URL, 不碰项目页, 也不需要登录 */
    await cmd('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(PAGE) });
  } else if (MODE === 'mobile') {
    await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 700, deviceScaleFactor: 3.5, mobile: true });
    await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cmd('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 Chrome/138.0 Mobile Safari/537.36' });
    await cmd('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(PAGE) });
  } else {
    /* 纯桌面对照: 不设 deviceMetricsOverride, 不设移动 UA */
    await cmd('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(PAGE) });
  }
  await sleep(1800);

  const rows = JSON.parse((await EV(MEASURE)) || '[]');
  console.log('\n=== 五组对照 (' + MODE + ') ===');
  console.log('  组  sbW    能滚    offsetW clientW  scrollbar-width  判定');
  for (const r of rows) {
    if (r.err) { console.log(`  ${r.id}  ${r.err}`); continue; }
    const kind = r.sbW > 0 ? 'classic(占布局)' : (r.canScroll ? 'overlay(不占布局)' : '无滚动');
    console.log(`  ${r.id}  ${String(r.sbW).padStart(5)}  ${r.canScroll ? 'yes' : 'no '}   ${String(r.offsetW).padStart(6)} ${String(r.clientW).padStart(6)}   ${r.swProp.padEnd(14)}  ${kind}`);
  }
  console.log('\n  UA 判定: ' + (rows[0] && rows[0].ua));

  console.log('\n--- 读法 ---');
  console.log('  g1 = 浏览器默认行为. sbW=0 -> 移动端默认是 overlay(不占空间); sbW>0 -> 默认就占空间');
  console.log('  g2 = 项目现状(webkit 11px). 若 g1 是 overlay 而 g2 占 11px, 说明这 11px 是项目引入的');
  console.log('  g3 = 本次修法. sbW=28 且能滚 -> 轨道确实加宽了');
  console.log('  g4/g5 = 标准属性在两端是否都生效');
} finally {
  try { ws.close(); } catch (_) {}
  if (chrome) { try { chrome.kill(); } catch (_) {} }
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {} }
}
