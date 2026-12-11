/* 六容器清单之外的三个滚动容器 (2026-12-11)

   来源: 对 public/app.css 做**运行时无关**的静态枚举(剥注释后找 overflow auto/scroll),   得到 16 处声明, 逐个解析到选择器, 与 L4507 那个 @media 块的六条清单比对,
   发现三条**不在清单里**:
     .vmenu.dp-panel   L428   详情面板浮层  overflow:auto
     .ov-link          L917   灯箱"复制链接"面板 overflow:auto
     #vChoose .vc-card L1243  音轨选择卡片 overflow:auto
   它们和六容器同类(局部滚动 / 非内容主体), 但手机段没被藏.
   这份探针只回答一件事: **它们到底占不占 11px**. 占, 就是漏网; 不占, 就不用动.

   为什么不直接加规则: 项目约定 "拿推断当结论" 不作决策依据. 先量.

   用法: node test/sbprobe3.mjs
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbprobe3.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => fs.existsSync(p));
const PORT = Number(process.env.CDP_PORT || 9333);
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/TQ3A.230805.001) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.179 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-sbp3-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--window-size=420,760', 'about:blank',
], { stdio: 'ignore' });

const LINES = 'x<br>'.repeat(120);

/* 三个待查容器. 层级按源码里的真实结构:
   .vmenu.dp-panel 是独立浮层; .ov-link 是绝对定位面板(父层给 52px 顶距);
   #vChoose .vc-card 是灯箱里居中的卡片(父层 flex 居中, 卡片 max-height:100%). */
const FIX = [
  { key: '.vmenu.dp-panel', sel: '.vmenu.dp-panel',
    html: `<div class="vmenu dp-panel">${LINES}</div>` },
  { key: '.ov-link', sel: '.ov-link',
    html: `<div style="position:relative;height:614px"><div class="ov-link">${LINES}</div></div>` },
  { key: '#vChoose .vc-card', sel: '#vChoose .vc-card',
    html: `<div id="vChoose" class="show" style="display:flex;position:fixed;inset:0;align-items:center"><div class="vc-card">${LINES}</div></div>` },
];

const RUN = `(function(fix){
  var host = document.getElementById('__sbprobe3_host');
  if (host) host.remove();
  host = document.createElement('div');
  host.id = '__sbprobe3_host';
  host.style.cssText = 'position:fixed;left:0;top:0;width:361px;height:614px;z-index:99999;pointer-events:none;';
  document.body.appendChild(host);
  var out = [];
  fix.forEach(function(f){
    var wrap = document.createElement('div');
    wrap.innerHTML = f.html;
    host.appendChild(wrap);
    var el = wrap.querySelector(f.sel);
    if (!el) { out.push({ key: f.key, err: 'selector miss' }); return; }
    var cs = getComputedStyle(el);
    var bl = parseFloat(cs.borderLeftWidth) || 0;
    var br = parseFloat(cs.borderRightWidth) || 0;
    var bt = parseFloat(cs.borderTopWidth) || 0;
    var bb = parseFloat(cs.borderBottomWidth) || 0;
    var sbW = Math.round((el.offsetWidth - el.clientWidth - bl - br) * 2) / 2;
    var sbH = Math.round((el.offsetHeight - el.clientHeight - bt - bb) * 2) / 2;
    out.push({ key: f.key, sbW: sbW, sbH: sbH, sw: cs.scrollbarWidth,
      ow: el.offsetWidth, cw: el.clientWidth, oh: el.offsetHeight, ch: el.clientHeight,
      maxH: cs.maxHeight, ovY: cs.overflowY,
      canY: el.scrollHeight > el.clientHeight + 1 });
  });
  host.remove();
  return JSON.stringify(out);
})`;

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

  await cmd('Emulation.setDeviceMetricsOverride', { width: 361, height: 614, deviceScaleFactor: 3.5, mobile: true });
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cmd('Emulation.setUserAgentOverride', { userAgent: UA });
  await cmd('Page.enable');
  await cmd('Page.navigate', { url: BASE });
  await sleep(2800);
  const st = await EV(`JSON.stringify({ ok: typeof state !== 'undefined' })`);
  if (!/"ok":true/.test(st)) throw new Error('页面没就绪: ' + st);

  for (const [w, h, dsf, mob, label] of [[361, 614, 3.5, true, '手机 361x614'], [1313, 900, 1, false, '桌面 1313x900']]) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile: mob });
    await sleep(400);
    const rows = JSON.parse((await EV(`(${RUN})(${JSON.stringify(FIX)})`)) || '[]');
    console.log('\n=== ' + label + ' ===');
    for (const r of rows) {
      if (r.err) { console.log(`  [ERR] ${r.key}  ${r.err}`); continue; }
      console.log(`  ${(r.sbW > 0 || r.sbH > 0) ? '[SB]' : '[--]'} ${r.key.padEnd(22)} sbW=${r.sbW} sbH=${r.sbH} canY=${r.canY} ow=${r.ow} cw=${r.cw} oh=${r.oh} ch=${r.ch} maxH=${r.maxH} ovY=${r.ovY} sw=${r.sw}`);
    }
  }
  console.log('\n判定: 手机段 sbW>0 = 该容器仍占滚动条宽度 = 六容器清单之外的真漏网');
} finally {
  try { chrome.kill(); } catch (_) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
