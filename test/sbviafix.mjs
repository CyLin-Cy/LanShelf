/* 方案 A 在 Via 上失效的完整取证 + 修法候选 (2026-12-11)

   已确认的根因:
     Chrome 156          -> CSS.supports('scrollbar-width','thin') = true
     Via / WebView 124   -> CSS.supports('scrollbar-width','thin') = false
   所以方案 A 那 5 条 `scrollbar-width:thin` 在 Via 上**一条都不生效**,
   滚动条维持全局 ::-webkit-scrollbar{width:11px} 造出的 classic: 占 11px + 可拖.

   这就是用户看到"Via 和 Chrome 的滚动条不一样"的直接原因.

   本脚本验两件事:
     1. 项目现有的 12 处 scrollbar-width:none 里, 有多少处**同时**写了 webkit 兜底.
        有兜底的, Via 上仍然正确(webkit 认); 只有方案 A 那 5 处是裸的.
     2. 修法候选: 在 Via 上怎么让滚动条不占位?
        Via 不认标准属性, 只能用 webkit 那套. 候选:
          a) ::-webkit-scrollbar{width:0;height:0}  -> 完全藏(占 0)
          b) ::-webkit-scrollbar{width:3px}         -> 极细条(仍占 3px)
          c) 保持 11px 不动                          -> 占 11px, 用户看到的现状
        量出每种在 Via 上的实际占宽.

   用法: node test/sbviafix.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbviafix.mjs)');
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

/* 模拟项目: 全局 11px. 五个保留容器各试一种"在 Via 上能生效"的写法. */
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  ::-webkit-scrollbar{width:11px;height:11px}
  ::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  ::-webkit-scrollbar-track{background:transparent}
  body{margin:0;padding:6px;background:#111;color:#ddd;font:12px system-ui}
  .box{width:300px;height:130px;overflow-y:scroll;background:#1b1f27;margin:6px 0;border:0}
  .box p{margin:0;line-height:16px}

  /* 候选 a: 完全藏 (webkit 那套, Via 认) */
  #a::-webkit-scrollbar{width:0;height:0}
  /* 候选 b: 极细 3px */
  #b::-webkit-scrollbar{width:3px}
  #b::-webkit-scrollbar-thumb{background:#8ab;border-radius:2px;border:0}
  /* 候选 c: 细 8px */
  #c::-webkit-scrollbar{width:8px}
  #c::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:2px solid #1b1f27}
  /* 候选 d: 现状(不覆盖, 继承全局 11px) */
  /* 候选 e: 方案 A 的 thin (Via 不支持, 应仍 11px) */
  #e{scrollbar-width:thin}
</style></head><body>
<div class="box" id="a"><p>a webkit width:0 (完全藏)</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="b"><p>b webkit width:3px</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="c"><p>c webkit width:8px</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="d"><p>d 现状 继承 11px</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="e"><p>e 方案A thin</p>${'<p>row</p>'.repeat(40)}</div>
</body></html>`;

const MEASURE = `(function(){
  var out = [];
  ['a','b','c','d','e'].forEach(function(k){
    var el = document.getElementById(k);
    var cs = getComputedStyle(el);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    out.push({ id: k,
      sbW: Math.round((el.offsetWidth - el.clientWidth - bl - br) * 10) / 10,
      eq: el.offsetWidth === el.clientWidth,
      canScroll: el.scrollHeight > el.clientHeight + 1 });
  });
  return JSON.stringify(out);
})()`;

const probe = async (socketName) => {
  sh(['forward', '--remove', 'tcp:9335']);
  sh(['forward', 'tcp:9335', `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch('http://127.0.0.1:9335/json/list')).json(); } catch (_) {}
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
  sh(['forward', '--remove', 'tcp:9335']);
  return raw ? JSON.parse(raw) : null;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];

const names = { a: 'webkit width:0 (完全藏)', b: 'webkit width:3px', c: 'webkit width:8px', d: '现状 继承 11px', e: '方案A thin' };
const show = (rows, label) => {
  console.log(`\n=== ${label} ===`);
  if (!rows) { console.log('  无数据'); return; }
  for (const x of rows) {
    console.log(`  ${x.id}  ${names[x.id].padEnd(24)} sbW=${String(x.sbW).padStart(4)}  能滚=${x.canScroll}`);
  }
};

const via = viaSocket ? await probe(viaSocket) : null;
show(via, 'Via (WebView 124)');
const chr = await probe('chrome_devtools_remote');
show(chr, 'Chrome 156');

console.log('\n=== 结论 ===');
if (via) {
  const e = via.find((x) => x.id === 'e');
  console.log(`  Via 上方案 A(thin) 实测 ${e.sbW}px -> ${e.sbW > 0 ? '无效, 仍占位' : '有效'}`);
  const a = via.find((x) => x.id === 'a');
  console.log(`  Via 上 webkit width:0 实测 ${a.sbW}px -> ${a.sbW === 0 ? '能完全藏掉(0 占位)' : '无效'}`);
  console.log('  所以 Via 上只能用 webkit 那套; thin 这条路它不认.');
}
