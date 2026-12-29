/* CSS 变量必须有值 (2026-12-12)

   钉的是什么:
     每一个被 var(--x) 引用, 且**没有兜底值**的变量, 在白天与暗色两端主题下
     都必须解析出非空值. 少一个, 对应控件就退化成"透明底 + 白字"这类哑故障,
     而且不会有任何报错.

   为什么需要这一支:
     2026-12-12 那次 BOM 事故: public/app.css 开头被加了 UTF-8 BOM, 内联进
     <style> 后第一条规则的选择器变成 "\uFEFF :root", 不匹配 <html>, 于是
     :root 里 30 个变量全部失效. 白天主题靠 html[data-theme="light"] 兜住了
     大部分, 只有一个 --danger-solid 变空 -> 红底胶囊变白框. 暗色则全空.
     当时四支套件全绿, 因为它们既不读 CSS 字节, 也不比对变量值.

   为什么先剥注释再解析 (这条踩过):
     不剥注释的话, 注释里出现的 "--x:" 会被当成定义, "var(--x)" 会被当成使用,
     于是报出根本不存在的"定义了但未使用"或"使用了但没定义".
     实测: 不剥注释得到"定义了但未使用: --sp-mh", 剥掉后该项消失 -- 因为
     --sp-mh 只出现在一句"2026-11-01 晚删掉 --sp-mh"的注释里.
     一支自己造假阳性的套件, 比没有更坏.

   两段判据:
     静态侧: 解析 app.css (剥注释), 交叉核对
              - 使用了但 CSS 里没定义 -> 必须在 JS 注入白名单里, 否则 FAIL
              - 定义了但从未使用 -> WARN (不算 FAIL, 可能是预留)
     运行期侧: 起无头 Chrome, 在 light / dark 两端主题下逐个读 computed 值,
              40 个无兜底变量必须全部非空

   用法: node test/cssvar.mjs
   前置: 服务在 127.0.0.1:8787 跑着 (读 app.css 与页面都要它)
*/
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/cssvar.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_FILE = path.join(ROOT, 'public', 'app.css');
const PORT = Number(process.env.SB_PORT || 9502);
const BASE = process.env.SB_BASE || 'http://127.0.0.1:8787';
const CHROME = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
].find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

/* JS 运行时注入的变量: CSS 里没有静态定义, 但由 index.html 写入, 且都带兜底值.
   --chipH    renderBgChip 写, 用法 var(--chipH, 0px)
   --pctH     measureViewerTexts 写, 用法 var(--pctH, 20px)
   2026-12-12 清理: --err 与 --row-width 已从这份名单里去掉 --
     --err      原本是 var(--err, #e05252) 但从未被写入, 已改成写死 #e05252
     --row-width 原本只出现在一句注释里(且是 Nextcloud 的变量名), 已改写成文字描述
   两条都不再是"用了但没定义", 所以不该继续占着白名单 -- 白名单里躺着已经不需要
   豁免的名字, 会让下一个人以为它们还在用. */
/* T-20261228-06/07/08: layoutBgChipStack() 写入的四个联动变量, 全部带兜底值:
   --dock-bottom / --bgc-bottom / --topfab-lift / --toast-lift. */
const JS_INJECTED = new Set(['--chipH', '--pctH', '--dock-bottom', '--bgc-bottom', '--topfab-lift', '--toast-lift']);

/* 运行期必须非空的 12 个核心变量. 挑法是"缺了它整页就不可读"那一类. */
const CORE = ['--bg', '--bg2', '--bg3', '--line', '--fg', '--fg2', '--fg3',
  '--acc', '--danger-solid', '--scroll', '--shadow', '--head-bg'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- 静态侧 ---------------- */

/** 剥掉 CSS 注释. 不剥会把注释里的 --x: 当成定义 (见文件头). */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/* 变量定义在哪个作用域. :root / html 之外的规则块里写的变量是**局部**的,
   只在那个选择器命中的元素及其后代上解析 -- 在 <html> 上读到空值完全正常,
   不是故障. 实测踩过: 40 个无兜底变量里 7 个读到空 (--cue-* / --onoff-cell / --undo),
   全是因为它们定义在 #viewer / #spAdminBody / .sp-ovrow 这些局部作用域上.
   把局部变量当故障报, 会让这支套件一上线就红, 然后被当成噪声关掉. */
function scanScopes(raw) {
  const css = stripComments(raw);
  const global = new Set();
  const local = new Map();          // 变量名 -> 定义它的选择器列表
  /* 按规则块切: 选择器 { ... }. 嵌套 @media 时选择器仍取最内层的那个, 够用. */
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    const body = m[2];
    /* 全局 = 选择器**本身**就是 :root 或 html (可带属性选择器), 不含后代部分.
       ⚠ 不能只判"以 html 开头": `html[data-theme="dark"] .sp-ovrow` 也以 html 开头,
         但它的变量只落在 .sp-ovrow 上. 实测踩过: 这样判会把 --undo 当成全局变量,
         然后在 <html> 上读到空值报成故障 -- 又是一条自造的假阳性.
       逗号分隔的选择器列表里只要有一段是纯 html/:root 就算全局 (那条规则确实作用于根). */
    const parts = sel.split(',').map((s) => s.trim());
    const isGlobal = parts.some((p) => !/\s/.test(p) && /^(:root|html)(\[[^\]]*\])*$/.test(p));
    for (const d of body.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) {
      const name = d[1];
      if (isGlobal) global.add(name);
      else {
        if (!local.has(name)) local.set(name, []);
        const list = local.get(name);
        if (list.length < 3 && !list.includes(sel)) list.push(sel);
      }
    }
  }
  return { global, local };
}

function scanCss(raw) {
  const css = stripComments(raw);
  const defs = new Set();
  for (const m of css.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) defs.add(m[1]);
  const uses = [];
  /* 第三个捕获组是紧跟在变量名后面的字符: ',' = 有兜底, ')' = 无兜底.
     不能只看 var( 里面有没有逗号 -- 兜底值本身可能是 var(--a, var(--b, x)) 这种嵌套. */
  for (const m of css.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*([,)])/g)) {
    uses.push({ name: m[1], hasFallback: m[2] === ',' });
  }
  const uniqUse = [...new Set(uses.map((u) => u.name))];
  const noFallback = [...new Set(uses.filter((u) => !u.hasFallback).map((u) => u.name))];
  return { defs, uses, uniqUse, noFallback };
}

/* ---------------- 运行期侧 ---------------- */

let chrome = null;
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

/** 在指定主题下读一批变量的 computed 值. theme 传 null = 不动当前主题. */
const readVars = (names, theme) => `(function(){
  ${theme ? `document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)});` : ''}
  var cs = getComputedStyle(document.documentElement);
  var out = {};
  ${JSON.stringify(names)}.forEach(function(n){
    out[n] = String(cs.getPropertyValue(n) || '').trim();
  });
  var bcs = getComputedStyle(document.body);
  out.__bodyBg = bcs.backgroundColor;
  out.__bodyColor = bcs.color;
  out.__themeAttr = document.documentElement.getAttribute('data-theme');
  return JSON.stringify(out);
})()`;

async function startChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-cssvar-'));
  chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--window-size=1313,900', 'about:blank',
  ], { stdio: 'ignore' });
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
  await cmd('Emulation.setDeviceMetricsOverride', {
    width: 1313, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await cmd('Page.navigate', { url: BASE + '/settings' });
  await sleep(3200);
  return profile;
}

/* ---------------- 主流程 ---------------- */

let pass = 0;
const fails = [];
const warns = [];
const ok = (cond, name, got) => {
  if (cond) { pass++; console.log('  [OK] ' + name + (got === undefined ? '' : '  [' + got + ']')); }
  else { fails.push(name + ' | got=' + JSON.stringify(got)); console.log('  [FAIL] ' + name + '  got=' + JSON.stringify(got)); }
};

let profile = null;
try {
  /* ---- 1. 静态侧 ---- */
  console.log('\n=== 1. 静态解析 app.css (已剥注释) ===');
  const raw = fs.readFileSync(CSS_FILE, 'utf8');
  const { defs, uniqUse, noFallback } = scanCss(raw);
  console.log(`  定义 ${defs.size} 个 / 使用 ${uniqUse.length} 个 / 无兜底 ${noFallback.length} 个`);

  const usedNotDefined = uniqUse.filter((n) => !defs.has(n));
  const reallyMissing = usedNotDefined.filter((n) => !JS_INJECTED.has(n));
  ok(reallyMissing.length === 0,
    '使用了但 CSS 没定义, 且不在 JS 注入白名单里 = 0', reallyMissing.join(', ') || '0');
  if (usedNotDefined.length) {
    console.log(`    (白名单内的 JS 注入变量: ${usedNotDefined.filter((n) => JS_INJECTED.has(n)).join(', ')})`);
  }

  const definedNotUsed = [...defs].filter((d) => !uniqUse.includes(d));
  if (definedNotUsed.length) {
    warns.push('定义了但从未使用: ' + definedNotUsed.join(', '));
    console.log(`  [WARN] 定义了但从未使用: ${definedNotUsed.join(', ')}`);
  } else {
    console.log('  [OK] 没有"定义了但从未使用"的变量');
  }

  /* 无兜底清单必须和计划里的数字对得上 -- 差太多说明解析口径变了 */
  console.log(`  无兜底清单(${noFallback.length}): ${noFallback.sort().join(' ')}`);

  /* ---- 2. 运行期侧 ---- */
  console.log('\n=== 2. 运行期: 两端主题下逐个读值 ===');
  const { global, local } = scanScopes(raw);
  /* 只有"定义在全局作用域"或"根本没定义(JS 注入)"的变量才该在 <html> 上读到值.
     定义在局部作用域的那些 (#viewer / #spAdminBody / .sp-ovrow ...) 在 <html> 上
     读到空值是正常的, 单独列出来不参与判红 -- 见 scanScopes 上方的注释. */
  const localOnly = noFallback.filter((n) => !global.has(n) && local.has(n));
  const globalNoFb = noFallback.filter((n) => global.has(n));
  const injectedNoFb = noFallback.filter((n) => !global.has(n) && !local.has(n));
  console.log(`  无兜底 ${noFallback.length} 个 = 全局定义 ${globalNoFb.length}`
    + ` + 局部定义 ${localOnly.length} + JS 注入 ${injectedNoFb.length}`);
  if (localOnly.length) {
    console.log('  局部作用域定义 (不在 <html> 上解析, 不参与判红):');
    for (const n of localOnly) console.log(`    ${n}  <- ${(local.get(n) || []).join(' / ')}`);
  }
  if (injectedNoFb.length) console.log(`  JS 注入: ${injectedNoFb.join(', ')}`);

  profile = await startChrome();

  /* 在 <html> 上必须非空的那批: 全局定义的无兜底变量 + 12 个核心 */
  const allToCheck = [...new Set([...globalNoFb, ...CORE])].sort();
  console.log(`\n  在 <html> 上检查 ${allToCheck.length} 个变量`
    + ` (全局无兜底 ${globalNoFb.length} + 核心 ${CORE.length}, 去重后)`);

  /* ⚠ 防假绿: 检查清单为空时, 下面那句 `empty.length === 0` 会**恒真** --
     解析器一旦坏掉(比如正则写错, 一个变量都提不出来), 套件照样报绿.
     所以先钉住清单本身的规模. 数字取自 2026-12-12 实测, 以后变量增减要同步改这里,
     那正是我们想要的效果: 变量数量变了, 这条会提醒你去确认是不是预期内的. */
  ok(allToCheck.length >= 30,
    '待检查的变量清单不是空的 (防解析器坏掉导致恒绿)', allToCheck.length);

  for (const theme of ['light', 'dark']) {
    const rawOut = await EV(readVars(allToCheck, theme));
    let d = null;
    try { d = JSON.parse(rawOut); } catch (_) {
      fails.push(`${theme} 读数失败: ${String(rawOut).slice(0, 120)}`);
      console.log(`\n  --- ${theme} ---`);
      console.log(`  [FAIL] 读数失败: ${String(rawOut).slice(0, 200)}`);
      continue;
    }
    console.log(`\n  --- ${theme} (data-theme=${d.__themeAttr}) ---`);
    const empty = [];
    for (const n of allToCheck) {
      if (!d[n]) empty.push(n);
    }
    ok(empty.length === 0, `${theme}: ${allToCheck.length} 个变量全部非空`, empty.length ? empty.join(', ') : '0 个空');

    /* body 背景必须不透明. BOM 那次暗色下是 rgba(0,0,0,0) -- 整页没背景 */
    const bodyBg = String(d.__bodyBg || '');
    const transparent = bodyBg === 'rgba(0, 0, 0, 0)' || bodyBg === 'transparent' || bodyBg === '';
    ok(!transparent, `${theme}: body 背景不透明`, bodyBg);

    /* 12 个核心单独报一遍, 便于一眼看出哪类控件会坏 */
    const coreEmpty = CORE.filter((n) => !d[n]);
    ok(coreEmpty.length === 0, `${theme}: 12 个核心变量全部非空`, coreEmpty.join(', ') || '0 个空');
  }

  console.log(`\n  合计: ${pass} 通过 / ${fails.length} 失败 / ${warns.length} 警告`);
  if (fails.length) { fails.forEach((f) => console.log('    [FAIL] ' + f)); }
  if (warns.length) { warns.forEach((w) => console.log('    [WARN] ' + w)); }

  /* ---- 已清理项 (2026-12-12) ---- */
  console.log('\n=== 3. 2026-12-12 清理的两个废弃变量 ===');
  console.log('  --err       已改成写死 #e05252. 它原本写 var(--err, #e05252) 但从未被写入,');
  console.log('              兜底值一直在生效 -- 变量这层是纯误导.');
  console.log('  --row-width 已改写成文字描述. 它只出现在一句注释里, 而且是 Nextcloud 的');
  console.log('              变量名, 不是本项目的 -- 照抄写法容易让人以为有个同名变量.');
  console.log('  两者都已从 JS_INJECTED 白名单移除: 白名单里躺着不需要豁免的名字,');
  console.log('  会让下一个人以为它们还在用.');

  process.exitCode = fails.length ? 1 : 0;
} catch (e) {
  console.log('  出错: ' + (e && e.message || e));
  process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (_) {}
  try { if (chrome) chrome.kill(); } catch (_) {}
  for (let i = 0; i < 30; i++) {
    if (!chrome || chrome.exitCode !== null || chrome.signalCode !== null) break;
    await sleep(100);
  }
  try { if (profile) fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
}
