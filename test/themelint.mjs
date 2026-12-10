#!/usr/bin/env node
/* 主题判定规则的对拍检查 (themelint, 2026-12-10).

   为什么要有它: "偏好 -> 亮/暗"这条规则在项目里**有两份**实现 --
     server.js    const THEME_MODES / function themeResolve   (错误页与首屏注入用)
     index.html   <head> 里那段 <script> 的 window.__fbTheme   (首屏早于主脚本用)
   两份物理上无法合并: 服务端在渲染时算, 浏览器在解析时算, 不引入构建步骤就合不了.
   而零构建是这个项目的核心设计 (README:35 "仍可直接 node server.js").

   原来有一个对拍脚本, 已随 tools/ 精简删除 (server.js 的注释里写着"现在只能人工保证
   改一边就改另一边"). 这支把它补回来.

   做法: 两边都**执行**, 拿同一张输入表跑, 逐组比对.
     左: 从 server.js 抠 themeResolve 定义, new Function 求值
     右: 从 index.html 抠 <head> 那段 <script>, 在 vm 里跑, 取 window.__fbTheme.resolve
   右边需要 4 个桩 (localStorage / matchMedia / document.documentElement / querySelector),
   实测就是这个数 -- 没超过"桩数 > 8 就改用文本指纹"的阈值.

   用法: node test/themelint.mjs        (退出码 0 = 一致, 1 = 有分歧)
   ================================================================================ */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  ->  ' + String(extra))); }
};

/* ---------------------------------------------------------------- 左: server.js */
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const modesM = srvSrc.match(/^const THEME_MODES = \[([^\]]+)\];/m);
const fnM = srvSrc.match(/^function themeResolve\(pref, sysLight\) \{[\s\S]*?^\}/m);
if (!modesM || !fnM) {
  console.log('XX  server.js 里找不到 THEME_MODES / themeResolve');
  process.exit(1);
}
const left = new Function(modesM[0] + '\n' + fnM[0] + '\nreturn themeResolve;')();
ok(typeof left === 'function', 'server.js: 抠出 themeResolve');

/* ---------------------------------------------------------------- 右: index.html */
const htmlSrc = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const a = htmlSrc.indexOf('<script>');
const b = htmlSrc.indexOf('</script>', a);
if (a < 0 || b < 0) {
  console.log('XX  index.html 里找不到 <head> 那段 <script>');
  process.exit(1);
}
const headScript = htmlSrc.slice(a + 8, b);

/* 4 个桩. 每个都给"最中性"的值:
   - localStorage.getItem 返回 null  -> 走服务端注入 / auto 那条路
   - matchMedia.matches 可控        -> 对拍时要能切 true/false
   - documentElement.dataset 空对象  -> 没有服务端注入
   - querySelector 返回 null        -> 跳过 theme-color 改写
   ⚠ 这里**不实现**这些 API 的行为, 只让脚本跑得下去. 本文件验的是 themeResolve
     这个纯函数, 不是浏览器行为. */
function runHeadScript(sysLight, injectedPref, savedPref) {
  const dataset = {};
  if (injectedPref !== undefined) dataset.themePref = injectedPref;
  const sandbox = {
    window: {
      matchMedia: (q) => ({ matches: q === '(prefers-color-scheme: light)' ? sysLight : false }),
    },
    document: {
      documentElement: { dataset },
      querySelector: () => null,
    },
    localStorage: {
      getItem: (k) => (k === 'fb-theme' ? (savedPref === undefined ? null : savedPref) : null),
    },
  };
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);
  vm.runInContext(headScript, sandbox, { timeout: 2000 });
  const t = sandbox.window.__fbTheme;
  if (!t || typeof t.resolve !== 'function') throw new Error('window.__fbTheme.resolve 没出来');
  return { api: t, dataset };
}

let right;
try {
  right = runHeadScript(false).api.resolve;
  ok(typeof right === 'function', 'index.html: 跑出 window.__fbTheme.resolve');
} catch (e) {
  console.log('XX  index.html head 脚本跑不起来: ' + e.message);
  process.exit(1);
}

/* ---------------------------------------------------------------- 对拍 */
/* 输入表: pref 8 种 x sysLight 2 种 = 16 组.
   要覆盖"认不出来的一律当 auto"这条: '', 'AUTO', null, undefined, 'weird'. */
const PREFS = ['auto', 'light', 'dark', 'AUTO', '', null, undefined, 'weird'];
const SYS = [true, false];

console.log('');
console.log('对拍 ' + (PREFS.length * SYS.length) + ' 组:');
let mismatches = 0;
for (const p of PREFS) {
  for (const s of SYS) {
    const L = left(p, s);
    const R = right(p, s);
    const same = L.pref === R.pref && L.light === R.light;
    if (!same) {
      mismatches++;
      console.log('  XX  pref=' + JSON.stringify(p) + ' sysLight=' + s
        + '  server=' + JSON.stringify(L) + '  index=' + JSON.stringify(R));
    }
  }
}
ok(mismatches === 0, '16 组输入两边结论完全一致',
  mismatches ? mismatches + ' 组不一致' : undefined);

/* ---------------------------------------------------------------- 首屏注入那条路 */
/* 上面只验了 resolve 这个纯函数. 还有一层: 偏好从哪来 (localStorage > 服务端注入 > auto).
   那一段只在 head 脚本里, server.js 没有对应实现, 所以只能验它自己的行为是否符合注释. */
console.log('');
console.log('首屏偏好的来源优先级:');
{
  const r1 = runHeadScript(false, undefined, 'dark');
  ok(r1.api.pref === 'dark' && r1.api.from === 'local',
    'localStorage 有值 -> 用它 (from=local)', JSON.stringify({ pref: r1.api.pref, from: r1.api.from }));
}
{
  const r2 = runHeadScript(false, 'light', null);
  ok(r2.api.pref === 'light' && r2.api.from === 'default',
    'localStorage 空 -> 用服务端注入 (from=default)', JSON.stringify({ pref: r2.api.pref, from: r2.api.from }));
}
{
  const r3 = runHeadScript(false, undefined, null);
  ok(r3.api.pref === 'auto' && r3.api.from === 'default',
    '两处都没有 -> auto', JSON.stringify({ pref: r3.api.pref, from: r3.api.from }));
}
{
  const r4 = runHeadScript(false, 'DARK', null);
  ok(r4.api.pref === 'auto',
    '服务端注入的值认不出来 -> 退回 auto', JSON.stringify({ pref: r4.api.pref }));
}
{
  /* localStorage 优先于服务端注入: 两边都给值时, 用 localStorage 那个 */
  const r5 = runHeadScript(true, 'light', 'dark');
  ok(r5.api.pref === 'dark' && r5.api.from === 'local',
    'localStorage 优先于服务端注入', JSON.stringify({ pref: r5.api.pref, from: r5.api.from }));
}

/* ---------------------------------------------------------------- dataset 写回 */
console.log('');
console.log('写回 <html> 的 data-*:');
{
  const r6 = runHeadScript(true, undefined, 'auto');
  ok(r6.dataset.theme === 'light' && r6.dataset.themePref === 'auto',
    'auto + 系统亮 -> data-theme=light, data-theme-pref=auto',
    JSON.stringify(r6.dataset));
}
{
  const r7 = runHeadScript(true, undefined, 'dark');
  ok(r7.dataset.theme === 'dark' && r7.dataset.themePref === 'dark',
    'dark 偏好 + 系统亮 -> data-theme=dark (偏好压过系统)',
    JSON.stringify(r7.dataset));
}

/* ---------------------------------------------------------------- 汇总 */
console.log('');
if (fail) {
  console.log('[XX] themelint  ' + fail + ' 处不一致');
  process.exit(1);
}
console.log('[ok] themelint  ' + pass + ' 项一致 (server.js 与 index.html 的规则对齐)');
