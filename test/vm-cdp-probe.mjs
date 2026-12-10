/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'vm-cdp-probe.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import http from 'node:http';

const BASE = process.argv[2] || 'http://192.168.0.151:9223';
const killer = setTimeout(() => { console.log('GLOBAL TIMEOUT'); process.exit(2); }, 25000);

function get(path) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, BASE);
    http.get(u, res => {
      let s = '';
      res.on('data', c => s += c);
      res.on('end', () => resolve({ status: res.statusCode, body: s }));
    }).on('error', reject);
  });
}

const ver = await get('/json/version');
console.log('VERSION', ver.status, ver.body.slice(0, 400));
if (ver.status !== 200) process.exit(1);

const list = await get('/json/list');
const pages = JSON.parse(list.body).filter(x => x.type === 'page');
console.log('PAGES', JSON.stringify(pages.map(p => ({ title: p.title, url: p.url })), null, 2));
const target = pages.find(p => /8787/.test(p.url)) || pages[0];
if (!target) { console.log('NO PAGE'); process.exit(1); }

const wsPath = new URL(target.webSocketDebuggerUrl).pathname;
const wsUrl = BASE.replace(/^http/, 'ws') + wsPath;
console.log('WS', wsUrl);

const ws = new WebSocket(wsUrl);
let seq = 0;
const pending = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { pending.delete(id); reject(new Error('timeout ' + method)); }, 20000);
    pending.set(id, m => { clearTimeout(t); resolve(m); });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

if (process.argv[3] === 'reload') {
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.enable');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(function(r){ setTimeout(r, 3000); });
  const d = await send('Runtime.evaluate', { expression: "JSON.stringify({title:document.title,href:location.href,hash:location.hash})", returnByValue: true });
  console.log('RELOADED', d.result && d.result.result ? d.result.result.value : JSON.stringify(d));
  ws.close();
  clearTimeout(killer);
  process.exit(0);
}

if (process.argv[3] === 'eval') {
  const ex = process.argv[4] || 'document.title';
  const vp = process.argv[5];
  if (vp) {
    const parts = vp.split('x').map(Number);
    await send('Emulation.setDeviceMetricsOverride', { width: parts[0], height: parts[1] || 794, deviceScaleFactor: 1, mobile: false });
    await new Promise(function(r){ setTimeout(r, 350); });
  }
  const d = await send('Runtime.evaluate', { expression: ex, returnByValue: true, awaitPromise: true });
  const v = d.result && d.result.result ? d.result.result.value : undefined;
  console.log('EVAL', v !== undefined ? (typeof v === 'string' ? v : JSON.stringify(v)) : JSON.stringify(d));
  if (vp) await send('Emulation.clearDeviceMetricsOverride');
  ws.close();
  clearTimeout(killer);
  process.exit(0);
}

if (process.argv[3] === 'dump') {
  const d = await send('Runtime.evaluate', { expression: "(async()=>{const r=await fetch('/',{cache:'no-store'});return await r.text()})()", returnByValue: true, awaitPromise: true });
  const txt = d.result && d.result.result ? d.result.result.value : '';
  const fsx = await import('node:fs');
  fsx.writeFileSync('E:/LanShelf/test/_vm-index.html', txt);
  console.log('DUMPED', txt.length);
  ws.close();
  clearTimeout(killer);
  process.exit(0);
}

const expr = `(async () => {
  const marks = ['当前无法使用搜索功能','暂未找到 FFmpeg','尚未转码','sp-emptycard','sp-scenes','data-sk','被环境变量接管','FFmpeg 并放进 PATH'];
  const sha = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join('').slice(0,16); };
  let src = null;
  try { const r = await fetch('/', {cache:'no-store'}); const t = await r.text(); src = {status:r.status, len:t.length, sha16: await sha(t), marks: Object.fromEntries(marks.map(m => [m, t.includes(m)]))}; } catch(e) { src = {error:String(e)}; }
  const pv = document.querySelector('.sp-prev video');
  const cs = e => e ? getComputedStyle(e) : null;
  return JSON.stringify({
    page: {title:document.title, href:location.href, dpr:devicePixelRatio, w:innerWidth, h:innerHeight, theme:document.documentElement.dataset.theme},
    src: src,
    domMarks: Object.fromEntries(marks.map(m => [m, document.documentElement.outerHTML.includes(m)])),
    prev: pv ? {border:cs(pv).border, rect:[pv.getBoundingClientRect().width, pv.getBoundingClientRect().height]} : null,
    scenes: [...document.querySelectorAll('.sp-scenes')].map(e => ({bg:cs(e).backgroundColor, border:cs(e).borderColor, rect:[e.getBoundingClientRect().width, e.getBoundingClientRect().height]}))
  });
})()`;
const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
console.log('VM_FACTS', r.result && r.result.result ? r.result.result.value : JSON.stringify(r));
ws.close();
clearTimeout(killer);

try {
  const fs = await import('node:fs');
  const cr = await import('node:crypto');
  const h = fs.readFileSync('E:/LanShelf/public/index.html', 'utf8');
  const marks = ['当前无法使用搜索功能','暂未找到 FFmpeg','尚未转码','sp-emptycard','sp-scenes','data-sk','被环境变量接管','FFmpeg 并放进 PATH'];
  console.log('HOST_SRC', JSON.stringify({len:h.length, sha16:cr.createHash('sha256').update(h).digest('hex').slice(0,16), marks:Object.fromEntries(marks.map(m => [m, h.includes(m)]))}));
} catch(e) { console.log('HOST_SRC_ERR', String(e)); }
