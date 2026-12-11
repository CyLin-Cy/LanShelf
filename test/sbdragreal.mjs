/* 真机触摸: 审计全屏态滚动条拖拽阈值 (2026-12-11)

   用户报: 按住滚动条拖动, 手指轻微左移脱离滚动条范围就拖不动.
   视频取证(报告第十章): 横向偏移约 -8px 时滑块停住.

   报告原文结论是"把 .sp-main 在手机上也藏掉滚动条, 这个拖拽问题会自动消失".
   这条**是错的**: 实测(sbdragwho.mjs + 本脚本)那根滚动条属于 #spAuditText,
   而它在用户明确要求**保留**的名单里(要看得到日志还有多少).
   所以问题一直没被解决.

   本脚本在真实安卓(emulator-5554)上用 Input.dispatchTouchEvent 量出:
     现状(11px 轨道)横向移出多少就断.

   ⚠ 三个已踩的坑:
   1. spShowSec('admin') 会**清掉** #setPage 上的 auditbig 类, 打完必须重新 add.
      不加回类, #spAuditBox 是 static, pre 的 top 跑到 3966, 触摸坐标全落空,
      测出来"lateral=0 就断"是假象.
   2. 触摸坐标是 CSS px, 不是设备像素. emulator 1264x2780 @560dpi -> 361x645 CSS px.
   3. 判据不能只看 scrollTop 变了: 点轨道空白会翻页(一次跳一屏).
      这里看 delta 量级 -- 拖 90px 应得约 90*(scrollH-clientH)/(clientH-thumbH) 的位移,
      翻页则是一次整屏, 两者差得开.

   用法: node test/sbdragreal.mjs
   前置: emulator-5554 已 boot, adb reverse tcp:8787, adb forward tcp:9229
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbdragreal.mjs)');
  process.exit(0);
}

const PORT = Number(process.env.CDP_PORT || 9229);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets = null;
for (let i = 0; i < 20 && !targets; i++) {
  await sleep(300);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
}
if (!targets) { console.log('连不上 CDP: 先 adb forward tcp:9229 localabstract:chrome_devtools_remote'); process.exit(1); }
const page = targets.find((t) => t.type === 'page' && /settings/.test(t.url));
if (!page) { console.log('没找到设置页. 现有: ' + targets.map((t) => t.url).join(' | ')); process.exit(1); }
console.log('目标: ' + page.url);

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
  if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result && r.result.result ? r.result.result.value : undefined;
};

/* 进审计全屏态. 注意 spShowSec 会清 auditbig, 必须后加. */
await EV(`(function(){ try{ spShowSec('admin'); }catch(e){} return 1; })()`);
await sleep(1500);
await EV(`(function(){ document.getElementById('setPage').classList.add('auditbig'); return 1; })()`);
await sleep(900);
const cls = await EV(`document.getElementById('setPage').className`);
console.log('#setPage class = ' + cls);
if (!/auditbig/.test(cls)) { console.log('auditbig 没加上, 退出'); process.exit(1); }

const geo = JSON.parse((await EV(`(function(){
  var e = document.getElementById('spAuditText');
  var r = e.getBoundingClientRect();
  var cs = getComputedStyle(e);
  var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
  return JSON.stringify({
    right: r.right, top: r.top, h: r.height,
    sbW: Math.round((e.offsetWidth - e.clientWidth - bl - br) * 10) / 10,
    scrollH: e.scrollHeight, clientH: e.clientHeight,
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio
  });
})()`)) || '{}');

console.log('\n=== 现状 ===');
console.log(`  视口 ${geo.vw}x${geo.vh} @${geo.dpr}  #spAuditText right=${geo.right} top=${geo.top} h=${geo.h}`);
console.log(`  滚动条 sbW=${geo.sbW}px  scrollH=${geo.scrollH} clientH=${geo.clientH}`);

const thumbH = geo.clientH * geo.clientH / geo.scrollH;
const travel = geo.clientH - thumbH;
const maxScroll = geo.scrollH - geo.clientH;
console.log(`  滑块高约 ${thumbH.toFixed(1)}px, 行程 ${travel.toFixed(1)}px`);

/* 按住滑块, 横向移出 lateral, 再纵向拖 90px. 返回实际 scrollTop 位移. */
const trial = async (lateral, dy) => {
  const SET = Math.round(maxScroll * 0.4);
  await EV(`(function(){ document.getElementById('spAuditText').scrollTop = ${SET}; return 1; })()`);
  await sleep(200);
  const startX = geo.right - geo.sbW / 2;
  const startY = geo.top + (SET / maxScroll) * travel + thumbH / 2;

  await cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY, id: 1 }] });
  await sleep(80);
  if (lateral > 0) {
    for (let s = 1; s <= 4; s++) {
      await cmd('Input.dispatchTouchEvent', { type: 'touchMove',
        touchPoints: [{ x: startX - (lateral * s / 4), y: startY, id: 1 }] });
      await sleep(45);
    }
  }
  const tx = startX - lateral;
  const steps = 6;
  for (let s = 1; s <= steps; s++) {
    await cmd('Input.dispatchTouchEvent', { type: 'touchMove',
      touchPoints: [{ x: tx, y: startY + (dy * s / steps), id: 1 }] });
    await sleep(45);
  }
  await cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(250);
  const after = await EV(`document.getElementById('spAuditText').scrollTop`);
  return { delta: after - SET, set: SET, after };
};

/* 预期: 拖 dy px 的滑块, scrollTop 应位移 dy * maxScroll / travel */
const expect = (dy) => dy * maxScroll / travel;
console.log(`\n  参考: 拖 90px 滑块, 跟手时 scrollTop 应位移约 ${expect(90).toFixed(0)}px`);

console.log('\n=== 触摸: 横向移出 N px 后纵向拖 90px ===');
const rows = [];
for (const lat of [0, 3, 6, 9, 12, 16, 24]) {
  const r = await trial(lat, 90);
  /* 跟手判据: 位移 >= 预期的一半 (留余量, 触摸有插值) */
  const ok = Math.abs(r.delta) >= expect(90) * 0.5;
  rows.push({ lat, ok, delta: r.delta });
  console.log(`  ${ok ? '[DRAG]' : '[STOP]'} lateral=${lat}px  delta=${r.delta}  (${r.set} -> ${r.after})`);
}

const firstStop = rows.find((r) => !r.ok);
console.log('\n--- 结论 ---');
if (!firstStop) {
  console.log('  横向移出 24px 仍能拖: 这台设备上阈值 >= 24px.');
} else {
  console.log(`  横向移出 ${firstStop.lat}px 时中断.`);
  console.log(`  11px 轨道半径 5.5px, 与视频取证的约 -8px 同一量级.`);
  console.log('  -> 加宽轨道到 28px 可把阈值推到约 14px, 足以吸收手指抖动.');
}

/* 复原: 撤掉 auditbig, 回到常规态 */
await EV(`(function(){ document.getElementById('setPage').classList.remove('auditbig'); return 1; })()`);
ws.close();
