/* Focused debug: click the back button at an exact hotspot, capture before/after
   screenshots + navigation history, to confirm the real-toolbar click lands. */
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含 lib 这类子目录.
   本文件是辅助模块 (手动跑的调试/探针工具), 被 --test 拉起会起 Chrome 或连 CDP,
   常驻不退出, 整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本文件需手动跑 (node test/lib/debug-click.mjs), 见 test/README.md');
  process.exit(0);
}

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PS1 = path.join(ROOT, 'wininput.ps1');
const CDP_PORT = Number(process.env.CDP_PORT || 9451);
const TARGET_PID = Number(process.env.TARGET_PID || 0);
const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const CX = Number(process.env.CX || 22);   // image-relative x
const CY = Number(process.env.CY || 53);    // image-relative y
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ps(action, args) {
  const a = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-Action', action];
  if (TARGET_PID > 0) a.push('-TargetPid', String(TARGET_PID));
  for (const [k, v] of Object.entries(args || {})) a.push('-' + k, String(v));
  const out = execFileSync('powershell.exe', a, { encoding: 'utf8', timeout: 30000 });
  return JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop());
}
let ws = null, id = 0; const pend = new Map();
async function cmd(m, p) { return new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); }); }
async function EV(x) { const r = await cmd('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); const d = r.result || {}; if (d.exceptionDetails) return 'ERR ' + JSON.stringify(d.exceptionDetails).slice(0, 160); return d.result ? d.result.value : undefined; }
async function connect() {
  let t = null; for (let i = 0; i < 60 && !t; i++) { await sleep(200); try { t = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json(); } catch {} }
  if (!t) throw new Error('no cdp');
  const page = t.find((x) => x.type === 'page' && x.url.indexOf('8787') >= 0) || t.find((x) => x.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(String(ev.data)); } catch { return; } if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m); } });
}
const histUrl = async () => { const h = await cmd('Page.getNavigationHistory'); return 'idx=' + h.result.currentIndex + '/' + (h.result.entries.length - 1) + ' url=' + await EV('location.pathname+location.hash'); };

await connect();
await cmd('Page.navigate', { url: BASE }); await sleep(800);
await cmd('Page.navigate', { url: BASE + 'settings' }); await sleep(1200);
console.log('BEFORE click: ' + await histUrl());

// get window rect, compute absolute screen coords
const r = ps('rect'); const win = r.win;
const sx = win[0] + CX, sy = win[1] + CY;
console.log('win=' + JSON.stringify(win) + ' clickScreen=(' + sx + ',' + sy + ')');
ps('shot', { Out: 'E:/LanShelf/test/shot-before.png' });
ps('click', { X: sx, Y: sy });
await sleep(1200);
ps('shot', { Out: 'E:/LanShelf/test/shot-after.png' });
console.log('AFTER click:  ' + await histUrl());
console.log('setOpen=' + await EV('JSON.stringify((document.getElementById("setPage")?document.getElementById("setPage").classList.contains("show"):location.pathname==="/settings"))'));
ws.close();
