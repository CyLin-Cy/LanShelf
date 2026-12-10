/* Probe: on /settings, what element sits at candidate points, and does a CDP
   Input.dispatchMouseEvent click grant userActivation? */
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含 lib 这类子目录.
   本文件是辅助模块 (手动跑的调试/探针工具), 被 --test 拉起会起 Chrome 或连 CDP,
   常驻不退出, 整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本文件需手动跑 (node test/lib/probe-prime.mjs), 见 test/README.md');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PS1 = path.join(ROOT, 'wininput.ps1');
const PORT = Number(process.env.CDP_PORT || 9451);
const TARGET_PID = Number(process.env.TARGET_PID || 0);
const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ps(action, args) {
  const a = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-Action', action];
  if (TARGET_PID > 0) a.push('-TargetPid', String(TARGET_PID));
  for (const [k, v] of Object.entries(args || {})) a.push('-' + k, String(v));
  return JSON.parse(execFileSync('powershell.exe', a, { encoding: 'utf8', timeout: 30000 }).trim().split(/\r?\n/).filter(Boolean).pop());
}
let ws = null, id = 0; const pend = new Map();
async function cmd(method, params) { return new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); }); }
async function EV(expr) { const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); const d = r.result || {}; if (d.exceptionDetails) return 'ERR:' + ((d.exceptionDetails.exception && d.exceptionDetails.exception.description) || d.exceptionDetails.text); return d.result ? d.result.value : undefined; }
async function connect() {
  let t = null; for (let i = 0; i < 50 && !t; i++) { await sleep(200); try { t = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json(); } catch {} }
  const page = t.find((x) => x.type === 'page' && x.url.indexOf('8787') >= 0) || t.find((x) => x.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(String(ev.data)); } catch { return; } if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); } });
}
async function nav(url) { await cmd('Page.navigate', { url }); await sleep(600); }
(async () => {
  await connect();
  ps('activate');
  await nav(BASE);
  await nav(BASE + 'settings');
  await sleep(800);
  console.log('title=' + await EV('document.title') + ' path=' + await EV('location.pathname'));
  const pts = [[1200, 400], [1280, 600], [700, 120], [40, 400], [700, 900]];
  for (const [x, y] of pts) {
    const info = await EV(`(function(){var e=document.elementFromPoint(${x},${y});if(!e)return 'null';return e.tagName+'.'+(e.className&&String(e.className).slice(0,40))+' text='+JSON.stringify((e.textContent||'').slice(0,30));})()`);
    console.log(`(${x},${y}) -> ${info}`);
  }
  console.log('ua before=' + await EV('navigator.userActivation.hasBeenActive'));
  // CDP trusted click at (1280,600)
  await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1280, y: 600, button: 'left', clickCount: 1 });
  await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1280, y: 600, button: 'left', clickCount: 1 });
  await sleep(200);
  console.log('ua after CDP click=' + await EV('navigator.userActivation.hasBeenActive'));
  ps('shot', { Out: path.join(ROOT, 'shot-probe-prime.png') });
  ws.close();
})().catch((e) => { console.log('ERR ' + e.stack); process.exit(1); });
