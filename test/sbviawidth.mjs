/* Via(WebView 124) 是否支持 scrollbar-width (2026-12-11)

   上一份 sbviadiff 测出一个关键差异:
     Chrome 156: getComputedStyle(el).scrollbarWidth = 'auto' / 'thin'
     Via/WebView 124: 同一个属性 = **undefined**

   这不是小事. 方案 A 用的是 `scrollbar-width:thin` 让移动端退回 overlay.
   如果 WebView 124 根本不认这个属性, 那在 Via 上方案 A **完全无效** --
   滚动条会维持 ::-webkit-scrollbar 造出来的 classic, 仍然占位 / 仍然可拖.

   但上一份的布局宽度测出来两边都是 0, 与"不支持"矛盾. 可能原因:
     (a) WebView 124 里默认本来就是 overlay, 不需要 thin
     (b) undefined 只是 CSSOM 不暴露, 属性其实生效
   必须分清: 这决定了 Via 上到底有没有问题.

   做法: 用 CSS.supports() 直接问引擎, 并做一次"强制 classic 再用 thin 退回"
   的对照 -- 只有在"先写 webkit 11px 造成 classic, 再写 thin" 这个组合下,
   thin 到底能不能救回来, 才能回答方案 A 在 Via 上是否成立.

   用法: node test/sbviawidth.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviawidth.mjs)');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';

const ADB = 'adb';
const DEV = 'emulator-5554';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (args) => {
  try { return execFileSync(ADB, ['-s', DEV, ...args], { encoding: 'utf8', timeout: 30000 }).trim(); }
  catch (e) { return ''; }
};

/* 关键组: k5 = 先写全局 webkit 11px(造 classic), 再用 thin 尝试退回.
   这正是项目的真实处境: app.css:143 有全局 webkit, 方案 A 用 thin 去覆盖. */
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  /* 模拟项目现状: 全局 webkit 11px */
  ::-webkit-scrollbar{width:11px;height:11px}
  ::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  body{margin:0;padding:6px;background:#111;color:#ddd;font:12px system-ui}
  .box{width:300px;height:140px;overflow-y:scroll;background:#1b1f27;margin:6px 0;border:0}
  .box p{margin:0;line-height:16px}
  /* k5: 全局 classic 之后, 用 thin 退回 */
  #k5{scrollbar-width:thin}
  /* k6: 全局 classic 之后, 用 none 藏掉 */
  #k6{scrollbar-width:none}
  /* k7: 全局 classic 之后, 用标准 auto (对照) */
  #k7{scrollbar-width:auto}
</style></head><body>
<div class="box" id="k5"><p>k5 全局11px + thin</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="k6"><p>k6 全局11px + none</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="k7"><p>k7 全局11px + auto</p>${'<p>row</p>'.repeat(40)}</div>
</body></html>`;

const MEASURE = `(function(){
  var supports = {
    thin: (window.CSS && CSS.supports) ? CSS.supports('scrollbar-width', 'thin') : 'no-CSS.supports',
    none: (window.CSS && CSS.supports) ? CSS.supports('scrollbar-width', 'none') : 'no-CSS.supports',
    webkitW: (window.CSS && CSS.supports) ? CSS.supports('::-webkit-scrollbar', 'width:11px') : 'n/a'
  };
  var out = [];
  ['k5','k6','k7'].forEach(function(k){
    var e = document.getElementById(k);
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    out.push({ id: k,
      sbW: Math.round((e.offsetWidth - e.clientWidth - bl - br) * 10) / 10,
      eq: e.offsetWidth === e.clientWidth,
      sw: String(cs.scrollbarWidth),
      canScroll: e.scrollHeight > e.clientHeight + 1 });
  });
  return JSON.stringify({ supports: supports, rows: out, ua: navigator.userAgent });
})()`;

const probe = async (socketName) => {
  sh(['forward', '--remove', 'tcp:9334']);
  sh(['forward', 'tcp:9334', `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch('http://127.0.0.1:9334/json/list')).json(); } catch (_) {}
  }
  if (!targets || !targets.length) return null;
  const page = targets.find((t) => t.type === 'page');
  if (!page) return null;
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
  sh(['forward', '--remove', 'tcp:9334']);
  return raw ? JSON.parse(raw) : null;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];

const show = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return; }
  console.log('  CSS.supports scrollbar-width:thin = ' + r.supports.thin);
  console.log('  CSS.supports scrollbar-width:none = ' + r.supports.none);
  console.log('  组  sbW  精确相等  computed sw   能滚');
  for (const x of r.rows) {
    console.log(`  ${x.id}  ${String(x.sbW).padStart(3)}  ${String(x.eq).padStart(8)}  ${x.sw.padEnd(12)} ${x.canScroll}`);
  }
};

const via = viaSocket ? await probe(viaSocket) : null;
show(via, 'Via (WebView 124) -- 全局 11px 之后用 thin 能不能退回');
const chr = await probe('chrome_devtools_remote');
show(chr, 'Chrome 156 -- 同一份对照');

console.log('\n=== 结论 ===');
if (via && chr) {
  const v = via.rows.find((x) => x.id === 'k5');
  const c = chr.rows.find((x) => x.id === 'k5');
  console.log(`  k5 (全局11px + thin):  Via=${v.sbW}px  Chrome=${c.sbW}px`);
  if (v.sbW === 0 && c.sbW === 0) console.log('  两边都能退回 overlay -> 方案 A 在 Via 上同样成立.');
  else if (v.sbW > 0 && c.sbW === 0) console.log('  Via 退不回去 -> 方案 A 在 Via 上无效, 这是用户看到差异的根因.');
  else console.log('  需要进一步查.');
}
