/* Via vs Chrome 滚动条差异 (2026-12-11)

   用户报: 同样在"运行日志"的文本区域, Via 和 Chrome 的滚动条不一样.

   已查到的环境差异(真机 emulator-5554):
     Via 7.3.3       -> 系统 WebView 124.0.6367.219
     Chrome 156.0.8078.81 -> 自带内核 156
   相差 32 个大版本. 而滚动条的行为(overlay 判定 / scrollbar-width 支持 /
   ::-webkit-scrollbar 覆盖规则)在这些版本之间改过.

   这份探针在**两个真实浏览器**里跑同一份页面, 只量事实:
     - 默认(不写规则)滚动条占多宽 -> overlay 还是 classic
     - scrollbar-width:thin 是否被支持
     - ::-webkit-scrollbar{width:11px} 是否生效
     - 本次方案 A 的写法(thin)在两边的结果是否一致

   用法:
     1. 先确认模拟器在跑, 且服务可达
     2. node test/sbviadiff.mjs
   产物: 两个浏览器各一张截图到 %TEMP%
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviadiff.mjs)');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ADB = 'adb';
const DEV = 'emulator-5554';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sh = (args) => {
  try {
    return execFileSync(ADB, ['-s', DEV, ...args], { encoding: 'utf8', timeout: 30000 }).trim();
  } catch (e) { return ''; }
};

/* 测试页: 四组, 覆盖"默认 / thin / webkit 11px / webkit 28px"
   直接 data: URL, 不依赖服务与登录 */
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;padding:6px;background:#111;color:#ddd;font:12px system-ui}
  .box{width:300px;height:150px;overflow-y:scroll;background:#1b1f27;margin:6px 0;border:0}
  .box p{margin:0;line-height:16px}
  #k2{scrollbar-width:thin}
  #k3::-webkit-scrollbar{width:11px;height:11px}
  #k3::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  #k4::-webkit-scrollbar{width:28px;height:28px}
  #k4::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;
       border:11.5px solid transparent;background-clip:padding-box}
</style></head><body>
<div class="box" id="k1"><p>k1 默认(不写规则)</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="k2"><p>k2 scrollbar-width:thin</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="k3"><p>k3 webkit 11px</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="k4"><p>k4 webkit 28px 透明边框</p>${'<p>row</p>'.repeat(40)}</div>
</body></html>`;

const MEASURE = `(function(){
  var out = [];
  ['k1','k2','k3','k4'].forEach(function(k){
    var e = document.getElementById(k);
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    out.push({
      id: k,
      sbW: Math.round((e.offsetWidth - e.clientWidth - bl - br) * 10) / 10,
      eq: e.offsetWidth === e.clientWidth,
      canScroll: e.scrollHeight > e.clientHeight + 1,
      sw: cs.scrollbarWidth
    });
  });
  return JSON.stringify({
    rows: out,
    ua: navigator.userAgent,
    dpr: window.devicePixelRatio,
    vw: innerWidth, vh: innerHeight
  });
})()`;

/* 用 CDP over adb 连指定浏览器的 devtools socket */
const probe = async (socketName, label) => {
  sh(['forward', '--remove', 'tcp:9333']);
  const fwd = sh(['forward', 'tcp:9333', `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch('http://127.0.0.1:9333/json/list')).json(); } catch (_) {}
  }
  if (!targets || !targets.length) {
    console.log(`\n=== ${label} ===`);
    console.log('  连不上 devtools socket (' + socketName + ')');
    return null;
  }
  const page = targets.find((t) => t.type === 'page');
  if (!page) { console.log(`  没有 page target`); return null; }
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
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await cmd('Page.enable');
  await cmd('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(PAGE) });
  await sleep(2500);
  const raw = await EV(MEASURE);
  ws.close();
  sh(['forward', '--remove', 'tcp:9333']);
  if (!raw) { console.log(`  页面没就绪`); return null; }
  return JSON.parse(raw);
};

const show = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return; }
  console.log('  UA: ' + r.ua.slice(0, 110));
  console.log('  视口: ' + r.vw + 'x' + r.vh + ' @' + r.dpr);
  console.log('  组  写法                      sbW   精确相等  能滚  scrollbar-width');
  const names = { k1: '默认(不写规则)', k2: 'scrollbar-width:thin', k3: 'webkit 11px', k4: 'webkit 28px 透明边框' };
  for (const x of r.rows) {
    console.log(`  ${x.id}  ${names[x.id].padEnd(24)}  ${String(x.sbW).padStart(4)}  ${String(x.eq).padStart(8)}  ${x.canScroll ? 'yes' : 'no '}   ${x.sw}`);
  }
};

/* 列出可用 devtools socket */
const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const chromeSocket = 'chrome_devtools_remote';
console.log('=== 可用 socket ===');
console.log('  Via(WebView): ' + (viaSocket || '未找到 (Via 要先打开一个页面)'));
console.log('  Chrome:       ' + chromeSocket);

const viaRes = viaSocket ? await probe(viaSocket, 'Via') : null;
show(viaRes, 'Via (系统 WebView 124)');

const chromeRes = await probe(chromeSocket, 'Chrome');
show(chromeRes, 'Chrome 156');

if (viaRes && chromeRes) {
  console.log('\n=== 逐项差异 ===');
  const names = { k1: '默认', k2: 'thin', k3: 'webkit 11px', k4: 'webkit 28px' };
  for (const id of ['k1', 'k2', 'k3', 'k4']) {
    const a = viaRes.rows.find((x) => x.id === id);
    const b = chromeRes.rows.find((x) => x.id === id);
    const diff = a.sbW !== b.sbW;
    console.log(`  ${diff ? '[差异]' : '[一致]'} ${names[id].padEnd(14)} Via=${a.sbW}px  Chrome=${b.sbW}px`);
  }
}
