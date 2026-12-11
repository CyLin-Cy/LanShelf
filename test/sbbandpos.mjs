/* 取证: 热区能不能直接做成 pre 的伪元素 (2026-12-11)

   问题: #spLogText 本身是 overflow:auto 的滚动容器. 若把热区写成它的 ::after
   并给 pre 加 position:relative, 该伪元素的包含块就是 pre 的 padding box --
   而滚动时 padding box 的内容层整体上移, 伪元素会不会跟着跑掉?

   若跟着跑: S0 不能"零 DOM 变化", 必须给 pre 包一层定位容器.

   做法: 同一页面里并排两个 pre:
     A. pre 自带 ::after 热区 (position:absolute; right:0; top:0; bottom:0; width:11px)
     B. pre 外包一层 div.wrap (position:relative), 热区挂 wrapper 上
   量 scrollTop=0 与 scrollTop=600 两种状态下, 热区的 getBoundingClientRect.top.

   判据: A 的 top 若随 scrollTop 变小(上移), 说明伪元素在内容层里, 会跑掉;
        B 的 top 应恒等于 pre 的 top.

   用法: node test/sbbandpos.mjs
   前置: emulator-5554 已 boot; Chrome 前台开着 http://127.0.0.1:8787/
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbandpos.mjs)');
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

const INJECT = `(function(){
  var old = document.getElementById('__pos');
  if (old) old.remove();
  var st = document.createElement('style');
  st.id = '__posstyle';
  st.textContent = [
    '#__pos{position:fixed;left:24px;top:120px;width:300px;z-index:99999;background:#101418}',
    /* A: 伪元素热区直接挂在滚动容器上 */
    '#__pa{position:relative}',
    '#__pa::after{content:"";position:absolute;right:0;top:0;bottom:0;width:11px;background:rgba(255,0,0,.5)}',
    /* B: 热区挂在 wrapper 上 */
    '#__wb{position:relative}',
    '#__wb::after{content:"";position:absolute;right:0;top:0;bottom:0;width:11px;background:rgba(0,255,0,.5)}'
  ].join('\\n');
  document.head.appendChild(st);

  var host = document.createElement('div');
  host.id = '__pos';

  function mkPre(id){
    var e = document.createElement('pre');
    e.id = id;
    e.style.cssText = 'height:200px;overflow:auto;margin:0 0 20px;padding:8px;'
      + 'white-space:pre-wrap;word-break:break-all;background:#1a1f28;color:#c9d4e2;'
      + 'font:11.5px/1.5 monospace;scrollbar-width:auto';
    e.textContent = new Array(200).join('0123456789 abcdefghij\\n');
    return e;
  }

  var a = mkPre('__pa');
  host.appendChild(a);

  var wb = document.createElement('div');
  wb.id = '__wb';
  wb.appendChild(mkPre('__pb'));
  host.appendChild(wb);

  document.body.appendChild(host);

  /* 量热区: 伪元素读不到 rect, 改用一个同位置的真实探针来比.
     更直接的办法是读 pre 与伪元素共同确定的"应然"位置 -- 这里改用
     在同样的 CSS 下放一个真实 div 作为替身, 分别放进 A 与 B 的结构里. */
  function mkBand(parent, color){
    var b = document.createElement('div');
    b.style.cssText = 'position:absolute;right:0;top:0;bottom:0;width:11px;'
      + 'background:' + color + ';pointer-events:none';
    parent.appendChild(b);
    return b;
  }
  var bandA = mkBand(a, 'rgba(255,255,0,.5)');     /* 真实 div 放进滚动容器 */
  var bandB = mkBand(wb, 'rgba(0,255,255,.5)');    /* 真实 div 放进 wrapper */

  function snap(){
    var pa = document.getElementById('__pa');
    var pb = document.getElementById('__pb');
    var ra = pa.getBoundingClientRect(), rb = pb.getBoundingClientRect();
    var ba = bandA.getBoundingClientRect(), bb = bandB.getBoundingClientRect();
    return {
      scrollA: Math.round(pa.scrollTop), scrollB: Math.round(pb.scrollTop),
      preA_top: Math.round(ra.top*10)/10, preB_top: Math.round(rb.top*10)/10,
      bandA_top: Math.round(ba.top*10)/10, bandA_h: Math.round(ba.height*10)/10,
      bandB_top: Math.round(bb.top*10)/10, bandB_h: Math.round(bb.height*10)/10
    };
  }

  var before = snap();
  document.getElementById('__pa').scrollTop = 600;
  document.getElementById('__pb').scrollTop = 600;
  var after = snap();

  document.getElementById('__pa').scrollTop = 0;
  document.getElementById('__pb').scrollTop = 0;

  return JSON.stringify({ before: before, after: after });
})()`;

const probe = async (socketName, port) => {
  sh(['forward', '--remove', `tcp:${port}`]);
  sh(['forward', `tcp:${port}`, `localabstract:${socketName}`]);
  await sleep(1200);
  let targets = null;
  for (let i = 0; i < 10 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) return { err: 'devtools 连不上' };
  const page = targets.find((t) => t.type === 'page' && /8787/.test(t.url));
  if (!page) return { err: '没有 8787 页面' };
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  const opened = await new Promise((res) => {
    ws.addEventListener('open', () => res(true));
    ws.addEventListener('error', () => res(false));
    setTimeout(() => res(false), 6000);
  });
  if (!opened) { try { ws.close(); } catch (_) {} return { err: 'WebSocket 打不开' }; }
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 8000);
  });
  const r = await cmd('Runtime.evaluate', { expression: INJECT, returnByValue: true });
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  if (r.timeout) return { err: '求值超时' };
  const v = r.result && r.result.result ? r.result.result.value : null;
  try { return JSON.parse(v); } catch (_) { return { err: '解析失败', raw: String(v).slice(0, 300) }; }
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9361 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9362 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err); process.exit(0); }
console.log('  scrollTop=0:');
console.log(`    A(热区在 pre 内) pre.top=${o.before.preA_top}  热区.top=${o.before.bandA_top}  高=${o.before.bandA_h}`);
console.log(`    B(热区在 wrapper) pre.top=${o.before.preB_top}  热区.top=${o.before.bandB_top}  高=${o.before.bandB_h}`);
console.log('  scrollTop=600:');
console.log(`    A(热区在 pre 内) pre.top=${o.after.preA_top}  热区.top=${o.after.bandA_top}  高=${o.after.bandA_h}`);
console.log(`    B(热区在 wrapper) pre.top=${o.after.preB_top}  热区.top=${o.after.bandB_top}  高=${o.after.bandB_h}`);
const aMoved = o.before.bandA_top !== o.after.bandA_top;
const bMoved = o.before.bandB_top !== o.after.bandB_top;
console.log(`\n  判读: A 热区随滚动移动 = ${aMoved}; B 热区随滚动移动 = ${bMoved}`);
console.log('        A 移动而 B 不动 -> 热区必须挂在 wrapper 上, S0 需要一层容器.');
