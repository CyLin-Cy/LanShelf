/* SyncWiring 接线回归 (T-20261216-18, 5.2 第 3 步).
   钉住四件事:
     1. public/index.html 中旧标识符 SEC_RENDER / SEC_CONTAINERS 已完全退出, 仅剩 const SyncWiring = {...} 单一定义;
     2. SyncWiring.render 8 键 (同名同序) 与 SyncWiring.containers 7 键 (同值) 与迁移前逐项一致;
     3. 渲染委托行为不变: render.cache 先 spRenderCache 再 spRenderThumb, 其余各键调用对应渲染函数;
     4. 总线函数体内对两张表的访问都经 SyncWiring, 模块级不再暴露旧表.
   不启动服务, 不开浏览器. 用法: node test/syncwiringcheck.mjs */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncwiringcheck.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import vm from 'node:vm';
import { analyze, tokenize } from '../tools/dev/parts.mjs';

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + extra : '')); }
};

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* ---------- 1. 旧标识符零残留, 新对象单一定义 ---------- */
console.log('\n1 旧表退出, SyncWiring 单一定义');
for (const old of ['SEC_RENDER', 'SEC_CONTAINERS']) {
  const n = (html.match(new RegExp(old, 'g')) || []).length;
  ok(n === 0, 'index.html 不含旧标识符 ' + old, '出现 ' + n + ' 次');
}
ok((html.match(/const SyncWiring = \{/g) || []).length === 1, 'const SyncWiring 定义恰 1 次');
ok(/^  render: \{$/m.test(html) && /^  containers: \{$/m.test(html), 'SyncWiring 含 render 与 containers 两个子表');

/* ---------- 2. 提取 SyncWiring 字面量并在 vm 求值 ---------- */
function extractBlock(src, marker) {
  const at = src.indexOf(marker);
  if (at < 0) throw new Error('marker not found: ' + marker);
  let i = src.indexOf('{', at), depth = 0, inStr = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) { if (ch === '\\') { i++; continue; } if (ch === inStr) inStr = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(at, i + 2);
}
const blockSrc = extractBlock(html, 'const SyncWiring = {');
ok(blockSrc.startsWith('const SyncWiring = {') && blockSrc.endsWith('};'), 'SyncWiring 块提取完整', blockSrc.length + ' chars');

const calls = [];
const names = ['spRenderCache', 'spRenderThumb', 'spRenderSearch', 'spRenderPlay', 'spRenderAdmin', 'spRenderLog', 'spBgChipRender', 'spFoldersSyncRefresh', 'spRenderUsers'];
const sandbox = { console };
for (const n of ['spRenderCache', 'spRenderThumb', 'spRenderSearch', 'spRenderPlay', 'spRenderAdmin', 'spRenderLog', 'spBgChipRender', 'spFoldersSyncRefresh', 'spRenderUsers']) {
  sandbox[n] = () => { calls.push(n); return n; };
}
const ctx = vm.createContext(sandbox);
new vm.Script(blockSrc + '\nthis.SyncWiring = SyncWiring;', { filename: 'SyncWiring.js' }).runInContext(ctx);
ok(ctx.SyncWiring && typeof ctx.SyncWiring === 'object', 'SyncWiring 在沙箱中求值成功');

/* ---------- 3. 键序与键值对拍 ---------- */
console.log('\n2 render / containers 键与基线一致');
const wantRenderKeys = ['cache', 'search', 'play', 'admin', 'log', 'global', 'folders', 'users'];
const gotRenderKeys = Object.keys(ctx.SyncWiring.render);
ok(JSON.stringify(gotRenderKeys) === JSON.stringify(wantRenderKeys), 'render 8 键同名同序', gotRenderKeys.join(','));
const wantContainers = {
  cache: ['#spCacheBody', '#spThumbBody'],
  search: ['#spSearchBody'], play: ['#spPlayBody'],
  admin: ['#spAdminBody'], log: ['#spLogBody'],
  folders: ['#spFoldersBody'], users: ['#spUsersBody'],
};
const gotContainers = ctx.SyncWiring.containers;
ok(JSON.stringify(Object.keys(gotContainers)) === JSON.stringify(Object.keys(wantContainers)), 'containers 7 键同名同序', Object.keys(gotContainers).join(','));
for (const k of Object.keys(wantContainers)) {
  ok(JSON.stringify(gotContainers[k]) === JSON.stringify(wantContainers[k]), 'containers.' + k + ' 值一致', JSON.stringify(gotContainers[k]));
}

/* ---------- 4. 渲染委托行为 ---------- */
console.log('\n3 渲染委托行为不变');
const expectMap = {
  cache: ['spRenderCache', 'spRenderThumb'], search: ['spRenderSearch'], play: ['spRenderPlay'],
  admin: ['spRenderAdmin'], log: ['spRenderLog'], global: ['spBgChipRender'],
  folders: ['spFoldersSyncRefresh'], users: ['spRenderUsers'],
};
for (const k of wantRenderKeys) {
  calls.length = 0;
  ctx.SyncWiring.render[k]();
  ok(JSON.stringify(calls) === JSON.stringify(expectMap[k]), 'render.' + k + ' 调用序列', calls.join(' > '));
}

/* ---------- 5. 总线函数体内的引用形态 ---------- */
console.log('\n4 总线函数体经 SyncWiring 读取');
const res = analyze(html);
function fnBody(name) {
  const f = res.fns.find((x) => x.name === name);
  if (!f) return '';
  const toks = tokenize(res.script);
  // 用 tokenize 找源码位置不可行; 改用行切片: 顶层函数的 '}' 收在列 0
  const s = html.indexOf('function ' + name + '(');
  const e = html.indexOf('\n}', s);
  return html.slice(s, e < 0 ? html.length : e + 2);
}
const fmtExpect = {
  spSyncRenderHeld: ['SyncWiring.containers', 1],
  spSyncRenderFlush: ['SyncWiring.render', 2],
  spSyncRenderFocusTimeout: ['SyncWiring.containers', 1],
  spSyncClearAllDirty: ['SyncWiring.containers', 1],
  spSyncWatchDirty: ['SyncWiring.containers', 1],
  spSyncReg: ['SyncWiring.render', 1],
};
for (const [fn, [token, n]] of Object.entries(fmtExpect)) {
  const body = fnBody(fn);
  const c = (body.match(new RegExp(token.replace('.', '\\.') + '\\b', 'g')) || []).length;
  ok(body.length > 0 && c === n, fn + ' 体内 ' + token + ' 出现 ' + n + ' 次', '实测 ' + c);
  ok(!/SEC_RENDER|SEC_CONTAINERS/.test(body), fn + ' 体内无旧表标识符');
}
/* 其它总线函数 (SyncDom 适配器 + 19 个 spec + spSyncRun 等) 不依赖两张表 */
const allOtherRefs = (html.match(/SyncWiring\./g) || []).length;
ok(allOtherRefs === 8, '全文件 SyncWiring. 访问共 8 处 (7 处代码引用 + 1 处注释说明)', allOtherRefs);

/* ---------- 6. 结构与编译 ---------- */
console.log('\n5 结构与编译');
ok(res.fns.length === 658, 'analyze() 顶层函数仍 658', res.fns.length);
ok(res.rounds === 8, '闭包轮次仍 8', res.rounds);
let comp = true;
try { new vm.Script(res.script, { filename: 'index-main.js' }); } catch (e) { comp = false; console.log('  XX ' + e.message); }
ok(comp, 'index.html 主脚本 vm.Script 编译通过');
ok(!/^const SEC_/m.test(html), '顶层不再定义 SEC_ 前缀常量');

console.log('\nsyncwiringcheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
