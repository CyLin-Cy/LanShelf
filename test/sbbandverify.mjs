/* 真机验证: 文本区滚动条热区 (2026-12-11)

   验三件事, 缺一条都不能收工:
   1. 热区位置对: 距右 1~11px 能命中 .sp-prewrap::after, 14px 起命中正文
   2. 真手指按住右侧竖拖 -> scrollTop 跟手 (这是本次改动的全部目的)
   3. 全屏态高度没坏: pre 在外壳里仍然吃满剩余高度 (外壳不补 flex:1 就会塌)

   为什么必须走真机: 合成事件(dispatchTouchEvent / dispatchMouseEvent)会绕过
   平台输入栈, 本会话已多次证明它给出的数据不可信. 这里用 adb shell input,
   并先用一个已知点标定 CSS->屏幕坐标.

   用法: node test/sbbandverify.mjs chrome|via
   前置: emulator-5554 已 boot; 该引擎在前台; 已登录(局域网 IP)且已过管理胶囊
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbandverify.mjs)');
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
const tap = (x, y) => sh(['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
const swipe = (x1, y1, x2, y2, ms) =>
  sh(['shell', 'input', 'swipe', String(Math.round(x1)), Math.round(y1),
    String(Math.round(x2)), Math.round(y2), String(ms)]);

/* 切到设置页的运行日志分区. 设置页是独立文档(/settings), 里面有 spApplySec/spShowSec,
   没有主页那套 spOpenSet/spGo. 这里走它自己的两个函数, 不点 UI 也不靠坐标.
   ⚠ 走局域网 IP 时还要过墙 2: 没登录管理员时 spShowSec 画的是"只读"说明, 没有 pre.
     凭据从 LS_USER / LS_PASS 读, 本文件不含字面量; 没给就跳过墙 2 的登录尝试. */
const OPEN_LOG = `(async function(){
  if (typeof spApplySec !== 'function' || typeof spShowSec !== 'function') {
    return 'no-fn:' + (typeof spApplySec) + '/' + (typeof spShowSec);
  }
  var U = ${JSON.stringify(process.env.LS_USER || '')};
  var P = ${JSON.stringify(process.env.LS_PASS || '')};
  if (U && P && typeof spLogin === 'function' && (!SP.admin)) {
    try { await spLogin(U, P); } catch (e) { return 'login-err:' + e.message; }
    /* spLogin 只建会话; SP.admin 是 spLoadConfig 置的(它去取 ?full=1, 成功才置 true).
       漏了这一步会停在"已登录但仍只读", 实测踩过. */
    if (typeof spLoadConfig === 'function') await spLoadConfig();
    await new Promise(function(r){ setTimeout(r, 800); });
  }
  spApplySec('log');
  spShowSec('log');
  await new Promise(function(r){ setTimeout(r, 2500); });
  var pre = document.getElementById('spLogText');
  if (pre) return 'ok';
  /* 分区域被权限挡住时 spShowSec 画的是锁定说明, 没有 pre. 把现场带回去. */
  var body = document.getElementById('spLogBody');
  return 'no-pre|' + (body ? (body.innerText || '').replace(/\\s+/g,' ').slice(0,120) : 'no-body')
    + '|admin=' + (typeof SP !== 'undefined' && SP.admin)
    + '|sec=' + (typeof SP !== 'undefined' && SP.sec);
})()`;

/* 量几何 + 挂标定监听 */
const GEO = `(function(){
  var pre = document.getElementById('spLogText');
  if (!pre) return JSON.stringify({ err: 'no-pre' });
  var wrap = pre.parentNode;
  var r = pre.getBoundingClientRect();
  var wr = wrap ? wrap.getBoundingClientRect() : null;
  window.__vb = [];
  function rec(tag){
    return function(ev){
      window.__vb.push({ on: tag, cx: Math.round(ev.clientX*10)/10, cy: Math.round(ev.clientY*10)/10 });
    };
  }
  if (wrap && !wrap.__vbb) {
    wrap.__vbb = 1;
    wrap.addEventListener('pointerdown', rec('wrap'), true);
  }
  if (!pre.__vbp) {
    pre.__vbp = 1;
    pre.addEventListener('pointerdown', rec('pre'), true);
  }
  return JSON.stringify({
    right: r.right, left: r.left, top: r.top, bottom: r.bottom,
    w: Math.round(r.width*10)/10, h: Math.round(r.height*10)/10,
    sbW: Math.round((r.width - pre.clientWidth)*10)/10,
    scrollH: pre.scrollHeight, clientH: pre.clientHeight,
    wrapW: wr ? Math.round(wr.width*10)/10 : null,
    wrapH: wr ? Math.round(wr.height*10)/10 : null,
    dpr: window.devicePixelRatio,
    isBig: document.getElementById('setPage').classList.contains('logbig'),
    cls: wrap ? wrap.className : null
  });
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
  if (!page) return { err: '没有 8787 页面', urls: targets.map((t) => t.url) };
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
    setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 10000);
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.timeout) return undefined;
    if (r.result && r.result.exceptionDetails) {
      return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 200);
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  const opened2 = await EV(OPEN_LOG);
  if (opened2 !== 'ok') {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { err: '打不开运行日志分区: ' + opened2 };
  }

  let geoRaw = await EV(GEO);
  let geo = null;
  try { geo = JSON.parse(geoRaw); } catch (_) {}
  if (!geo || geo.err) {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { err: '量不到几何: ' + String(geoRaw).slice(0, 200) };
  }
  const dpr = geo.dpr;

  /* ---- 标定: 点正文一个已知 CSS 点, 解 offX / offY ---- */
  let offY0 = 354;
  const calX = geo.left + 60;
  const calY = geo.top + Math.min(80, geo.h / 2);
  await EV('window.__vb = []');
  tap(calX * dpr, calY * dpr + offY0);
  await sleep(500);
  let evs = []; try { evs = JSON.parse(await EV('JSON.stringify(window.__vb)')); } catch (_) {}
  if (!evs.length) {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { err: '标定失败: 正文点没收到 pointerdown', geo };
  }
  const offY = Math.round(calY * dpr + offY0 - evs[0].cy * dpr);
  const offX = Math.round(calX * dpr - evs[0].cx * dpr);

  /* ---- 1. 命中区: 距右各距离点一下, 看落在 wrap 还是 pre ---- */
  const hits = [];
  for (const d of [2, 5, 9, 11, 14]) {
    let wrapHit = 0, preHit = 0;
    for (let k = 0; k < 3; k++) {
      await EV('window.__vb = []');
      tap((geo.right - d) * dpr + offX, (geo.top + Math.min(60, geo.h / 2)) * dpr + offY);
      await sleep(320);
      let e2 = []; try { e2 = JSON.parse(await EV('JSON.stringify(window.__vb)')); } catch (_) {}
      if (e2.some((x) => x.on === 'wrap')) wrapHit++;
      if (e2.some((x) => x.on === 'pre')) preHit++;
    }
    hits.push({ d, wrapHit, preHit });
  }

  /* ---- 2. 拖动: 距右 5px 起手, 上移 150 CSS px ---- */
  await EV('(function(){var p=document.getElementById("spLogText"); p.scrollTop=300;})()');
  await sleep(200);
  const before = await EV('document.getElementById("spLogText").scrollTop');
  const dy = 150;
  swipe((geo.right - 5) * dpr + offX, (geo.top + 150) * dpr + offY,
    (geo.right - 5) * dpr + offX, (geo.top + 150 - dy) * dpr + offY, 450);
  await sleep(450);
  const after = await EV('document.getElementById("spLogText").scrollTop');

  /* ---- 3. 全屏态高度 ---- */
  await EV('(function(){ if(typeof spLogBig==="function") spLogBig(true); else { var b=document.querySelector("[data-a=lg-big]"); if(b) b.click(); } })()');
  await sleep(1200);
  let bigRaw = await EV(GEO);
  let big = null;
  try { big = JSON.parse(bigRaw); } catch (_) {}
  /* 退出全屏, 别把页面留在那个状态 */
  await EV('(function(){ if(typeof spLogBig==="function") spLogBig(false); })()');
  await sleep(600);

  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { geo, offX, offY, hits, drag: { before, after, dy }, big };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const only = (process.argv[2] || '').toLowerCase();
const which = only === 'via'
  ? { name: 'Via (WebView 124)', sock: viaSocket, port: 9371 }
  : { name: 'Chrome 156', sock: 'chrome_devtools_remote', port: 9372 };

console.log(`\n=== ${which.name} ===`);
if (!which.sock) { console.log('  socket 不存在'); process.exit(0); }
const o = await probe(which.sock, which.port);
if (o.err) { console.log('  ' + o.err); process.exit(0); }

const g = o.geo;
console.log(`  常规态: pre ${g.w}x${g.h}  right=${g.right}  sbW=${g.sbW}  外壳 ${g.wrapW}x${g.wrapH}`);
console.log(`          scrollH=${g.scrollH} clientH=${g.clientH}  能滚=${g.scrollH > g.clientH + 1}`);
console.log(`  标定: offX=${o.offX} offY=${o.offY}  (每次 3 次重复)`);
console.log('  命中区:');
for (const x of o.hits) {
  const v = x.wrapHit === 3 ? '热区' : (x.preHit === 3 ? '正文' : '混合/丢失');
  console.log(`    距右 ${String(x.d).padStart(2)}px  外壳 ${x.wrapHit}/3  正文 ${x.preHit}/3  -> ${v}`);
}
const moved = o.drag.after - o.drag.before;
console.log(`  拖动: 起手距右 5px, 上移 ${o.drag.dy}px  scrollTop ${o.drag.before} -> ${o.drag.after}  (位移 ${moved})`);
/* ⚠ 自绘条走的是**按比例**换算(拇指走完全程 = 内容滚完全程), 不是 1:1.
   所以"位移 ≈ 手指位移"这个判据已经不适用了: 内容 40 屏时拖 150px 会滚几千像素,
   早就触底. 这里改成验三件事, 任一不成立才算失败:
     1. 方向对: 手指上移 -> scrollTop 变小 (看到更早的内容)
     2. 真的动了: 位移绝对值 > 20
     3. 没越界: 落在 [0, max] 之内
   精确的比例验证在 test/sbmousedrag.mjs 里做(那里用中间位置 + 短距离,
   算出理论值并与实测比对, 实测偏差为 0). */
const dirOk = typeof moved === 'number' && moved < 0;
const bigEnough = Math.abs(moved) > 20;
const inRange = o.drag.after >= 0 && (typeof o.geo.scrollH !== 'number'
  || o.drag.after <= o.geo.scrollH - o.geo.clientH + 1);
const followOk = dirOk && bigEnough && inRange;
console.log(`        判定: ${followOk ? '[OK] 方向正确且已跟手' : '[FAIL]'}`
  + ` (方向=${dirOk ? '对' : '错'} 幅度=${bigEnough ? '够' : '太小'} 范围=${inRange ? '正常' : '越界'})`);
console.log('        注: 自绘条按比例换算, 位移不等于手指位移是预期行为');
if (o.big && !o.big.err) {
  const bh = o.big.h;
  const fill = g.clientH > 0 ? (bh / (g.clientH + (o.big.isBig ? 0 : 0))) : 0;
  console.log(`  全屏态: pre ${o.big.w}x${bh}  外壳 ${o.big.wrapW}x${o.big.wrapH}  isBig=${o.big.isBig}`);
  console.log(`          外壳高度 >= pre 高度: ${o.big.wrapH >= bh - 1 ? '[OK]' : '[FAIL] 外壳塌了'}`);
} else {
  console.log('  全屏态: 未取到');
}
