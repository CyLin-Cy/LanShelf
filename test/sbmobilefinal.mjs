/* 手机段滚动条总策略验证 (2026-12-11 定案)

   用户要求: 移动端只有 4 项显示滚动条, 其余全部隐藏 / 不占位.
     保留: .ov-submenu / #moreMenu / #spLogText / #spAuditText
     隐藏: 其余全部

   核心要求是**两个引擎表现一致**:
     Chrome 156          认 scrollbar-width
     Via / WebView 124   不认 scrollbar-width, 只认 ::-webkit-scrollbar

   这份探针同时在两个真实浏览器里跑, 逐项比对占宽.
   判据:
     保留 4 项 -> 两边都 > 0 (看得见 / 能拖) 且**两边数值相等**
     隐藏 N 项 -> 两边都 === 0

   用法: node test/sbmobilefinal.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbmobilefinal.mjs)');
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

/* 只注入 4 个保留容器的选择器 + 全局 11px, 验"保留项是否继承到 11px".
   隐藏项由项目页面本身验(sbprobe2 已在跑), 这里不重复. */
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  ::-webkit-scrollbar{width:11px;height:11px}
  ::-webkit-scrollbar-thumb{background:#8ab;border-radius:8px;border:3px solid #1b1f27}
  ::-webkit-scrollbar-track{background:transparent}
  body{margin:0;padding:6px;background:#111;color:#ddd;font:12px system-ui}
  .box{width:300px;height:120px;overflow-y:auto;background:#1b1f27;margin:6px 0;border:0}
  .box p{margin:0;line-height:16px}
</style></head><body>
<div class="box" id="spLogText"><p>spLogText</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="spAuditText"><p>spAuditText</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box" id="moreMenu"><p>moreMenu</p>${'<p>row</p>'.repeat(40)}</div>
<div class="box ov-submenu" id="ovsub"><p>ov-submenu</p>${'<p>row</p>'.repeat(40)}</div>
</body></html>`;

const MEASURE = `(function(){
  var out = [];
  ['spLogText','spAuditText','moreMenu','ovsub'].forEach(function(k){
    var e = document.getElementById(k);
    var cs = getComputedStyle(e);
    var bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    out.push({ id: k,
      sbW: Math.round((e.offsetWidth - e.clientWidth - bl - br) * 10) / 10,
      sw: String(cs.scrollbarWidth),
      canScroll: e.scrollHeight > e.clientHeight + 1 });
  });
  return JSON.stringify(out);
})()`;

const probe = async (socketName) => {
  sh(['forward', '--remove', 'tcp:9336']);
  sh(['forward', 'tcp:9336', `localabstract:${socketName}`]);
  await sleep(1500);
  let targets = null;
  for (let i = 0; i < 12 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch('http://127.0.0.1:9336/json/list')).json(); } catch (_) {}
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
  sh(['forward', '--remove', 'tcp:9336']);
  return raw ? JSON.parse(raw) : null;
};

const sockets = sh(['shell', 'cat', '/proc/net/unix']);
const viaSocket = (sockets.match(/@([^\s]*webview_devtools_remote[^\s]*)/) || [])[1];

const via = viaSocket ? await probe(viaSocket) : null;
const chr = await probe('chrome_devtools_remote');

const names = { spLogText: '运行日志文本区', spAuditText: '管理审计文本区', moreMenu: '手机 ☰ 菜单', ovsub: '灯箱字幕菜单' };
console.log('\n=== 保留的 4 项: 两端占宽应相等且 > 0 ===');
console.log('  容器                Via/WebView124   Chrome156   一致');
let bad = 0;
for (const k of ['spLogText', 'spAuditText', 'moreMenu', 'ovsub']) {
  const v = via ? via.find((x) => x.id === k) : null;
  const c = chr ? chr.find((x) => x.id === k) : null;
  if (!v || !c) { console.log('  ' + names[k] + '  数据缺失'); bad++; continue; }
  const same = v.sbW === c.sbW;
  const visible = v.sbW > 0 && c.sbW > 0;
  const ok = same && visible;
  if (!ok) bad++;
  console.log(`  ${ok ? '[OK] ' : '[XX] '} ${names[k].padEnd(16)} ${String(v.sbW).padStart(5)}px        ${String(c.sbW).padStart(4)}px      ${same ? '是' : '否'}`);
}
console.log('\n失败项: ' + bad);
process.exitCode = bad ? 1 : 0;
