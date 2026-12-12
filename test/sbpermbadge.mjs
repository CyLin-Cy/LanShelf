/* 取证: 权限清单里"全部"档位胶囊为什么渲染成白框 (2026-12-12)

   用户报: 管理员与远程访问 -> 远程管理员权限 -> 全局那一行的"全部"标志坏了,
   截图里是个白底空框, 看不到文字, 和以前不一样.

   代码侧看是:
     spPermTier() 给"全部"档返回 { name:'全部', cls:' deep' }
     模板拼出 <span class="pt deep">全部</span>
     .pcard .pt.deep{background:var(--danger-solid);color:#fff;...}
   变量 --danger-solid 定义为 #c0392b, 一切看起来正常.

   所以要查的是**运行期实际值**: 命中哪些规则, computed 出来是什么,
   元素盒尺寸多大. 猜测无法定位, 必须量.

   用法: node test/sbpermbadge.mjs
   前置: 服务在 127.0.0.1:8787 跑着(本机免密, 不需要登录)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/sbpermbadge.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SB_PORT || 9496);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-permbadge-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--window-size=1313,900', 'about:blank',
], { stdio: 'ignore' });

let ws = null;
let id = 0;
const pend = new Map();
const cmd = (method, params) => new Promise((res) => {
  const i = ++id; pend.set(i, res);
  try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); } catch (_) { res({}); }
  setTimeout(() => { if (pend.has(i)) { pend.delete(i); res({ timeout: true }); } }, 20000);
});
const EV = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.timeout) return 'TIMEOUT';
  if (r.result && r.result.exceptionDetails) {
    return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300);
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
};

try {
  let targets = null;
  for (let i = 0; i < 25 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 16 * 1024 * 1024 });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); }
  });

  await cmd('Emulation.setDeviceMetricsOverride', { width: 1313, height: 900, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.navigate', { url: BASE + '/settings' });
  await sleep(3000);

  /* 切到"管理员与远程访问"分区, 并确保权限面板是展开的 */
  const prep = await EV(`(async function(){
    if (typeof spApplySec !== 'function') return 'no-fn';
    spApplySec('admin'); spShowSec('admin');
    await new Promise(function(r){ setTimeout(r, 2500); });
    return 'ok';
  })()`);
  console.log('  准备: ' + prep);

  const dump = await EV(`(function(){
    /* 找到全局那一行里的档位胶囊 */
    var row = document.querySelector('.pcard .prow-g');
    if (!row) return JSON.stringify({ err: 'no-prow-g' });
    var badge = row.querySelector('.pt');
    if (!badge) return JSON.stringify({ err: 'no-pt', rowHtml: row.innerHTML.slice(0, 300) });

    var cs = getComputedStyle(badge);
    var r = badge.getBoundingClientRect();

    /* 命中该元素的所有规则(含媒体查询里的), 用来判断哪条在起作用 */
    var hits = [];
    for (var i = 0; i < document.styleSheets.length; i++) {
      var ss = document.styleSheets[i];
      var rules;
      try { rules = ss.cssRules; } catch (e) { continue; }
      (function walk(list, media) {
        for (var j = 0; j < list.length; j++) {
          var rr = list[j];
          if (rr.cssRules && rr.media) { walk(rr.cssRules, rr.media.mediaText); continue; }
          if (!rr.selectorText) continue;
          try {
            if (badge.matches(rr.selectorText)) {
              hits.push((media ? '@' + media + ' ' : '') + rr.selectorText
                + ' {' + (rr.style ? rr.style.cssText : '') + '}');
            }
          } catch (_) {}
        }
      })(rules, null);
    }

    /* --danger-solid 的实际值: 从根上读, 不是从 badge 上读 */
    var rootCs = getComputedStyle(document.documentElement);

    return JSON.stringify({
      text: badge.textContent,
      cls: badge.className,
      rect: { w: Math.round(r.width*10)/10, h: Math.round(r.height*10)/10 },
      computed: {
        display: cs.display, background: cs.backgroundColor, color: cs.color,
        border: cs.borderColor, fontSize: cs.fontSize, padding: cs.padding,
        width: cs.width, overflow: cs.overflow, visibility: cs.visibility,
        opacity: cs.opacity, whiteSpace: cs.whiteSpace
      },
      dangerSolid: rootCs.getPropertyValue('--danger-solid').trim(),
      dangerSolidLine: rootCs.getPropertyValue('--danger-solid-line').trim(),
      bg3: rootCs.getPropertyValue('--bg3').trim(),
      theme: document.documentElement.getAttribute('data-theme'),
      hits: hits,
      rowHtml: row.innerHTML.slice(0, 400)
    }, null, 1);
  })()`);

  console.log('\n  ' + dump);

  /* 顺带量一下其他档位的胶囊, 做对照: 常规档应该是中性色, 内容档应该是淡红 */
  const others = await EV(`(function(){
    var out = [];
    document.querySelectorAll('.pcard .arow').forEach(function(row){
      var b = row.querySelector('.pt, .inh');
      if (!b) return;
      var cs = getComputedStyle(b);
      out.push({ txt: b.textContent.trim().slice(0,8), cls: b.className,
        bg: cs.backgroundColor, color: cs.color });
    });
    return JSON.stringify(out);
  })()`);
  console.log('\n  其他账号行的档位胶囊: ' + others);

  try { ws.close(); } catch (_) {}
} catch (e) {
  console.log('  出错: ' + (e && e.message || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { chrome.kill(); } catch (_) {}
  for (let i = 0; i < 30; i++) {
    if (chrome.exitCode !== null || chrome.signalCode !== null) break;
    await sleep(100);
  }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
