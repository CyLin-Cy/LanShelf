/* 取证: 覆盖层压在原生滚动条上, 能不能收到真实触摸 (2026-12-11)

   要回答的问题只有一个:
   在 .sp-log 右侧 11px(原生滚动条所在)叠一个 pointer-events:auto 的覆盖层,
   真手指按下去, 覆盖层收不收到 pointerdown?

   为什么不是"问 .sp-log 收不收得到":
   S0/S1 的落点是**覆盖层这个新元素**, 不是 .sp-log 本身. 两者命中测试路径不同:
   滚动条可能吃掉了发给 .sp-log 的指针, 但覆盖层是独立层, 结果未必一样.

   方法上的两条修正(上一版 sbbandhit2 踩的):
   1. 坐标换算: screenY = clientY*dpr + offY. 上一版反解时漏掉了初值里的 offY,
      解出 offY=0, 后续所有点整体上移 101 CSS px. 这里改成解两个未知量:
      先用初值 offY0=354 点一次, 读出 clientY, 再 offY = screenY - clientY*dpr.
   2. 单点采样不可信: 上一版 2/5/9/15 得到 有/无/无/有, 非单调, 属噪声.
      这里每个距离重复 3 次, 记命中次数.

   用法: node test/sbbandhit3.mjs
   前置: emulator-5554 已 boot; Chrome 前台开着 http://127.0.0.1:8787/
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbbandhit3.mjs)');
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

/* 注入: 一个 11px 滚动条的 pre + 压在它上面的覆盖层.
   覆盖层右贴 pre 右边缘, 宽 11px, 纵向 0..120px(只盖上半截, 下半截留作对照). */
const INJECT = `(function(){
  var old = document.getElementById('__hit3');
  if (old) old.remove();
  var host = document.createElement('div');
  host.id = '__hit3';
  host.style.cssText = 'position:fixed;left:24px;top:120px;width:300px;height:360px;'
    + 'z-index:99999;background:#101418';
  var e = document.createElement('pre');
  e.id = '__pre3';
  e.style.cssText = 'position:absolute;inset:0;border:0;border-radius:0;padding:8px;margin:0;'
    + 'overflow:auto;white-space:pre-wrap;word-break:break-all;background:transparent;'
    + 'color:#c9d4e2;font:11.5px/1.5 monospace;scrollbar-width:auto';
  e.textContent = new Array(160).join('0123456789 abcdefghij\\n');
  host.appendChild(e);

  /* 覆盖层: 右贴, 宽 11px, 高 120px (纵向只盖上半, 下半留空作对照) */
  var band = document.createElement('div');
  band.id = '__band3';
  band.style.cssText = 'position:absolute;right:0;top:0;width:11px;height:120px;'
    + 'background:rgba(255,0,0,.35);touch-action:none;z-index:2';
  host.appendChild(band);

  document.body.appendChild(host);

  window.__ev3 = [];
  band.addEventListener('pointerdown', function(ev){
    window.__ev3.push({ on:'band', cx:Math.round(ev.clientX*10)/10, cy:Math.round(ev.clientY*10)/10 });
  }, true);
  e.addEventListener('pointerdown', function(ev){
    window.__ev3.push({ on:'pre', cx:Math.round(ev.clientX*10)/10, cy:Math.round(ev.clientY*10)/10 });
  }, true);

  var r = e.getBoundingClientRect();
  return JSON.stringify({
    right:r.right, top:r.top, bottom:r.bottom,
    sbW: Math.round((r.width - e.clientWidth)*10)/10,
    dpr: window.devicePixelRatio, vw: innerWidth
  });
})()`;

const probe = async (socketName, port) => {
  sh(['forward', '--remove', `tcp:${port}`]);
  sh(['forward', `tcp:${port}`, `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) return null;
  const page = targets.find((t) => t.type === 'page' && /127\.0\.0\.1:8787/.test(t.url))
    || targets.find((t) => t.type === 'page' && /192\.168\./.test(t.url));
  if (!page) return null;

  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  let id = 0; const pend = new Map();
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  }).catch(() => {});
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); }
  });
  const cmd = (method, params) => new Promise((res) => {
    const i = ++id; pend.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const EV = async (expr) => {
    const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  let geo = null;
  try { geo = JSON.parse(await EV(INJECT)); } catch (_) {}
  if (!geo) { try { ws.close(); } catch (_) {} sh(['forward', '--remove', `tcp:${port}`]); return null; }
  const dpr = geo.dpr;

  /* ---- 标定 y ----
     未知量 offY: screenY = clientY*dpr + offY.
     先用 offY0=354 点一个正文点, 读回 clientY, 再解 offY.
     横向 offX 已知为 0(上一轮实测), 这里也顺手复核一次. */
  let offY0 = 354;
  const calCssX = geo.right - 60;
  const calCssY = geo.top + 300;
  await EV('window.__ev3 = []');
  tap(calCssX * dpr, calCssY * dpr + offY0);
  await sleep(500);
  let evs = []; try { evs = JSON.parse(await EV('JSON.stringify(window.__ev3)')); } catch (_) {}
  if (!evs.length) {
    try { ws.close(); } catch (_) {}
    sh(['forward', '--remove', `tcp:${port}`]);
    return { geo, calFailed: true };
  }
  const offY = Math.round(calCssY * dpr + offY0 - evs[0].cy * dpr);
  const offX = Math.round(calCssX * dpr - evs[0].cx * dpr);

  /* ---- 主测: 覆盖层纵向只盖 top..top+120, 所以
     y = top+60 落在覆盖层上, y = top+240 落在覆盖层外(只有 pre) -- 后者是自检点. */
  const rows = [];
  for (const d of [1, 3, 5, 7, 9, 11, 14]) {
    const cx = geo.right - d;
    let bandHit = 0, preHit = 0;
    for (let k = 0; k < 3; k++) {
      await EV('window.__ev3 = []');
      tap(cx * dpr + offX, (geo.top + 60) * dpr + offY);
      await sleep(350);
      let e2 = []; try { e2 = JSON.parse(await EV('JSON.stringify(window.__ev3)')); } catch (_) {}
      if (e2.some((x) => x.on === 'band')) bandHit++;
      if (e2.some((x) => x.on === 'pre')) preHit++;
    }
    rows.push({ d, bandHit, preHit });
  }

  /* 自检: 覆盖层之外的位置(下半截), 应该只命中 pre */
  let selfCheck = { bandHit: 0, preHit: 0 };
  for (let k = 0; k < 3; k++) {
    await EV('window.__ev3 = []');
    tap((geo.right - 5) * dpr + offX, (geo.top + 240) * dpr + offY);
    await sleep(350);
    let e3 = []; try { e3 = JSON.parse(await EV('JSON.stringify(window.__ev3)')); } catch (_) {}
    if (e3.some((x) => x.on === 'band')) selfCheck.bandHit++;
    if (e3.some((x) => x.on === 'pre')) selfCheck.preHit++;
  }

  await EV('(function(){var e=document.getElementById("__hit3");if(e)e.remove();})()');
  try { ws.close(); } catch (_) {}
  sh(['forward', '--remove', `tcp:${port}`]);
  return { geo, offX, offY, rows, selfCheck };
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];
const chr = await probe('chrome_devtools_remote', 9345);
const via = viaSocket ? await probe(viaSocket, 9346) : null;

const report = (r, label) => {
  console.log(`\n=== ${label} ===`);
  if (!r) { console.log('  无数据'); return; }
  if (r.calFailed) { console.log('  标定失败: 正文点没收到 pointerdown'); return; }
  console.log(`  几何: right=${r.geo.right} sbW=${r.geo.sbW} dpr=${r.geo.dpr}`);
  console.log(`  标定: offX=${r.offX} offY=${r.offY} 设备像素 (每次 3 次重复)`);
  console.log('  距右 | 覆盖层命中 | pre 命中 | 判读');
  for (const x of r.rows) {
    const verdict = x.bandHit === 3 ? '覆盖层全收到'
      : x.bandHit > 0 ? '部分收到(不稳)' : '覆盖层收不到';
    console.log(`   ${String(x.d).padStart(2)}px | ${String(x.bandHit).padStart(2)}/3      | ${String(x.preHit).padStart(2)}/3    | ${verdict}`);
  }
  console.log(`  自检(覆盖层之外, 距右 5px, 下半截): 覆盖层 ${r.selfCheck.bandHit}/3, pre ${r.selfCheck.preHit}/3`);
};

report(chr, 'Chrome 156 (真实触摸)');
report(via, 'Via (WebView 124) (真实触摸)');
console.log('\n判读: 距右 1~9px 覆盖层 3/3 -> S0/S1 成立;');
console.log('      0/3 且 pre 也 0/3 -> 滚动条在平台层吃掉指针, 只能改原生轨道宽度;');
console.log('      自检点应 覆盖层 0/3, pre 3/3 -- 不满足说明坐标换算还是错的.');
