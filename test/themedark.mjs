/* 暗色主题体检 (2026-12-12)

   钉的是什么:
     强制切到暗色主题后, 页面必须仍然是"能看的" -- 核心颜色变量有值, body 有背景,
     几个关键区块的文字与背景不撞色. 白天主题靠 html[data-theme="light"] 覆盖块
     兜住大部分变量, 所以白天看起来正常不能证明暗色也正常.

   为什么需要这一支:
     2026-12-12 那次 BOM 事故里, 暗色是**最严重的后果**却完全没暴露 --
     所有套件都在白天主题下跑 (宿主机 Chrome 默认 prefers-color-scheme: light).
     实测那次暗色下的真实状态:
         --bg ""  --fg ""  30 个变量全空
         body 背景 rgba(0, 0, 0, 0)   整页没有背景色
     白天只有 --danger-solid 一个变空, 症状是"红底胶囊变白框", 看起来像个小毛病.
     暗色才是 :root 失效的完整体现, 而没有任何一支套件会切到暗色.

   与 cssvar.mjs 的分工:
     cssvar   只验"变量解析得出非空值", 不关心值是什么, 也不看图.
     themedark 验"暗色下看得见" -- 对比度, body 背景, 关键区块的实际渲染色.
               两支都跑: cssvar 更早失败(变量级), themedark 兜住"变量有值但配色错了".

   ⚠ 为什么设置页与主页要分开断言, 不能只测一个 (2026-12-12 实测):
     两个页面的样式表载入方式**不同**:
         设置页  serveSettings() 把 app.css 内联成 <style>  (多一次请求等于多一次首屏阻塞)
         主页    index.html 用 <link rel="stylesheet" href="/app.css">
     而 BOM 在两种载入方式下的表现完全不同. 实测 (data: URL 造的最小页面):
         内联 <style> 带 BOM  ->  --probe 解析为 ""     <- :root 整块失效
         外部 <link>  带 BOM  ->  --probe 解析为 "red"  <- 正常
     原因是外部 CSS 由解码器按 BOM 剥掉, 而内联时它变成字面 U+FEFF 字符混进选择器,
     使 ":root" 变成 "\\uFEFF:root", 不匹配 <html>.
     所以 2026-12-12 那次 BOM 事故**只影响设置页**, 主页当时是好的.
     这条差异必须写下来: 否则下次看到"注入 BOM 后主页没红"会误判成套件漏测,
     然后去"修"一条本来正确的断言.

   判据:
     1) 暗色下 12 个核心变量全部非空
     2) body 背景不是透明
     3) 正文色与背景色的对比度 >= 4.5 (WCAG AA 正文标准)
     4) 三个页面(设置页 / 主页)各截一张图存 test-manual/, 便于人眼复核

   用法: node test/themedark.mjs
   前置: 服务在 127.0.0.1:8787 跑着
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/themedark.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOT_DIR = path.join(ROOT, 'test-manual');
const PORT = Number(process.env.SB_PORT || 9504);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

if (!CHROME) { console.log('找不到 Chrome, 可用 CHROME_PATH 指定'); process.exit(1); }

const CORE = ['--bg', '--bg2', '--bg3', '--line', '--fg', '--fg2', '--fg3',
  '--acc', '--danger-solid', '--scroll', '--shadow', '--head-bg'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-themedark-'));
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
    return 'ERR ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240);
  }
  return r.result && r.result.result ? r.result.result.value : undefined;
};

/* 相对亮度 + 对比度 (WCAG 2.x 定义). 只在页面里算, 不引第三方库. */
const CONTRAST_FN = `
  function _lum(c){
    var m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    var p = m[1].split(',').map(function(x){return parseFloat(x)});
    if (p.length >= 4 && p[3] === 0) return null;   // 全透明, 算不出来
    var rgb = p.slice(0,3).map(function(v){
      v = v/255;
      return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4);
    });
    return 0.2126*rgb[0] + 0.7152*rgb[1] + 0.0722*rgb[2];
  }
  function _contrast(a, b){
    var la = _lum(a), lb = _lum(b);
    if (la === null || lb === null) return null;
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  }
`;

/** 切到暗色并读一组核心读数. 用真实属性切换, 不走任何测试桩. */
const PROBE_DARK = `(function(){
  ${CONTRAST_FN}
  document.documentElement.setAttribute('data-theme', 'dark');
  var cs = getComputedStyle(document.documentElement);
  var out = { vars: {}, themeAttr: document.documentElement.getAttribute('data-theme') };
  ${JSON.stringify(CORE)}.forEach(function(n){
    out.vars[n] = String(cs.getPropertyValue(n) || '').trim();
  });
  var bcs = getComputedStyle(document.body);
  out.bodyBg = bcs.backgroundColor;
  out.bodyColor = bcs.color;
  out.bodyContrast = _contrast(bcs.color, bcs.backgroundColor);
  /* 关键区块: 设置页容器与侧栏. 缺了任何一个说明页面结构塌了 */
  var sp = document.getElementById('setPage');
  var nav = document.getElementById('spNav');
  out.hasSetPage = !!sp;
  out.hasNav = !!nav;
  if (sp) {
    var scs = getComputedStyle(sp);
    out.setPageBg = scs.backgroundColor;
    out.setPageColor = scs.color;
    out.setPageContrast = _contrast(scs.color, scs.backgroundColor);
    var r = sp.getBoundingClientRect();
    out.setPageH = Math.round(r.height);
  }
  out.bodyH = document.body.getBoundingClientRect().height;
  out.docScrollH = document.documentElement.scrollHeight;
  return JSON.stringify(out);
})()`;

/* 截图. 用 CDP 的 Page.captureScreenshot, 存 test-manual/ 便于人眼复核. */
const shoot = async (name) => {
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  if (!r.result || !r.result.data) return null;
  const file = path.join(SHOT_DIR, name);
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return file;
};

let pass = 0;
const fails = [];
const ok = (cond, name, got) => {
  if (cond) { pass++; console.log('  [OK] ' + name + (got === undefined ? '' : '  [' + got + ']')); }
  else { fails.push(name + ' | got=' + JSON.stringify(got)); console.log('  [FAIL] ' + name + '  got=' + JSON.stringify(got)); }
};

try {
  let targets = null;
  for (let i = 0; i < 25 && !targets; i++) {
    await sleep(400);
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch (_) {}
  }
  if (!targets || !targets.length) throw new Error('Chrome 没起来');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 32 * 1024 * 1024 });
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(String(ev.data)); } catch (_) { return; }
    if (m.id && pend.has(m.id)) { const f = pend.get(m.id); pend.delete(m.id); f(m); }
  });

  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });

  fs.mkdirSync(SHOT_DIR, { recursive: true });

  /* ---- 1. 设置页 ---- */
  console.log('\n=== 1. 设置页 / 暗色 ===');
  await cmd('Page.navigate', { url: BASE + '/settings' });
  await sleep(3200);
  const raw1 = await EV(PROBE_DARK);
  let d = null;
  try { d = JSON.parse(raw1); } catch (_) {}
  if (!d) throw new Error('读数失败: ' + String(raw1).slice(0, 200));
  console.log(`  data-theme=${d.themeAttr}  bodyH=${d.bodyH}  文档高=${d.docScrollH}`);

  const emptyVars = CORE.filter((n) => !d.vars[n]);
  ok(emptyVars.length === 0, '暗色: 12 个核心变量全部非空', emptyVars.join(', ') || '0 个空');
  if (emptyVars.length) {
    for (const n of emptyVars) console.log(`    ${n} = ${JSON.stringify(d.vars[n])}`);
  }

  const bgTransparent = !d.bodyBg || d.bodyBg === 'rgba(0, 0, 0, 0)' || d.bodyBg === 'transparent';
  ok(!bgTransparent, '暗色: body 背景不是透明', d.bodyBg);

  ok(d.bodyContrast !== null && d.bodyContrast >= 4.5,
    '暗色: 正文对比度 >= 4.5 (WCAG AA)', d.bodyContrast);

  ok(d.hasSetPage && d.hasNav, '暗色: 设置页容器与侧栏都在', `setPage=${d.hasSetPage} nav=${d.hasNav}`);
  /* ⚠ 这里原来写的是 `if (d.setPageContrast !== null) { ok(...) }` --
     对比度算不出来时整条断言**静默消失**, 套件照样报绿. 实测踩过同类的假绿:
     e2e 里一条 `if (d.n === 0) SKIP` 让五条断言全部消失, 输出仍是"26 通过 / 0 失败".
     算不出对比度本身就是故障 (元素不可见 / 颜色解析失败 / 节点不存在),
     必须判红而不是跳过. */
  ok(d.setPageContrast !== null,
    '暗色: 设置页容器内文字对比度算得出来', d.setPageContrast === null ? '算不出(元素不可见或颜色解析失败)' : d.setPageContrast);
  if (d.setPageContrast !== null) {
    ok(d.setPageContrast >= 4.5, '暗色: 设置页容器内文字对比度 >= 4.5', d.setPageContrast);
  }
  ok(d.setPageH > 200, '暗色: 设置页容器没有塌陷 (高 > 200)', d.setPageH);

  const shot1 = await shoot('暗色-设置页-2026-12-12.png');
  console.log(`  截图: ${shot1 ? path.relative(ROOT, shot1) : '失败'}`);

  /* ---- 2. 主页 ---- */
  console.log('\n=== 2. 主页 / 暗色 ===');
  await cmd('Page.navigate', { url: BASE + '/' });
  await sleep(3000);
  /* 主页走 <link> 而非内联 <style>, 所以它有自己的失败模式: 样式表 404 / 被墙挡 /
     ETag 不刷新. 这几种在设置页上都看不到 (那边是服务端读文件内联的).
     先确认样式表真的挂上了, 再谈颜色 -- 否则"变量有值"可能来自上一次导航的残留. */
  const sheets = await EV(`JSON.stringify({
    n: document.styleSheets.length,
    links: [...document.querySelectorAll('link[rel=stylesheet]')].map(function(l){return l.href}),
    probe: String(getComputedStyle(document.documentElement).getPropertyValue('--bg') || '').trim()
  })`);
  let sh = null;
  try { sh = JSON.parse(sheets); } catch (_) {}
  if (sh) {
    console.log(`  样式表 ${sh.n} 个, link: ${(sh.links || []).join(', ') || '(无)'}`);
    ok((sh.links || []).some((h) => /app\.css/.test(h)),
      '主页用 <link> 引入 app.css (与设置页的内联不同, 两条路都要验)', (sh.links || []).length);
  }
  const raw2 = await EV(PROBE_DARK);
  let h = null;
  try { h = JSON.parse(raw2); } catch (_) {}
  if (!h) {
    fails.push('主页读数失败');
    console.log('  [FAIL] 主页读数失败: ' + String(raw2).slice(0, 200));
  } else {
    const empty2 = CORE.filter((n) => !h.vars[n]);
    ok(empty2.length === 0, '主页暗色: 12 个核心变量全部非空', empty2.join(', ') || '0 个空');
    const bg2 = !h.bodyBg || h.bodyBg === 'rgba(0, 0, 0, 0)' || h.bodyBg === 'transparent';
    ok(!bg2, '主页暗色: body 背景不是透明', h.bodyBg);
    ok(h.bodyContrast !== null && h.bodyContrast >= 4.5,
      '主页暗色: 正文对比度 >= 4.5', h.bodyContrast);
    ok(h.docScrollH > 100, '主页暗色: 文档没有塌陷', h.docScrollH);
    const shot2 = await shoot('暗色-主页-2026-12-12.png');
    console.log(`  截图: ${shot2 ? path.relative(ROOT, shot2) : '失败'}`);
  }

  /* ---- 3. 两端主题切换后仍正确 (防"切回来没恢复") ---- */
  console.log('\n=== 3. 主题来回切 ===');
  const roundTrip = await EV(`(function(){
    ${CONTRAST_FN}
    var res = {};
    ['dark','light','dark'].forEach(function(t, i){
      document.documentElement.setAttribute('data-theme', t);
      var bcs = getComputedStyle(document.body);
      res['step' + i] = { theme: t, bg: bcs.backgroundColor,
        contrast: _contrast(bcs.color, bcs.backgroundColor) };
    });
    return JSON.stringify(res);
  })()`);
  let rt = null;
  try { rt = JSON.parse(roundTrip); } catch (_) {}
  if (!rt) {
    fails.push('主题来回切读数失败');
    console.log('  [FAIL] 读数失败: ' + String(roundTrip).slice(0, 160));
  } else {
    for (const k of ['step0', 'step1', 'step2']) {
      const s = rt[k];
      const transparent = !s.bg || s.bg === 'rgba(0, 0, 0, 0)';
      ok(!transparent && s.contrast !== null && s.contrast >= 4.5,
        `切到 ${s.theme} 后背景不透明且对比度 >= 4.5`,
        `${s.bg} / ${s.contrast}`);
    }
    /* 暗色与白天必须真的是两种颜色, 否则说明主题切换根本没生效 */
    ok(rt.step0.bg !== rt.step1.bg, '暗色与白天的 body 背景确实不同',
      `${rt.step0.bg} vs ${rt.step1.bg}`);
  }

  console.log(`\n  合计: ${pass} 通过 / ${fails.length} 失败`);
  if (fails.length) fails.forEach((f) => console.log('    [FAIL] ' + f));
  process.exitCode = fails.length ? 1 : 0;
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
