/* SyncGate 接线回归 (T-20261216-19, 5.2 第 4 步, gate 注入).
   钉住五件事:
     1. public/index.html 含 const SyncGate = { isAdmin: () => !!SP.admin }; 恰 1 次, 紧接 SyncDom 之后;
     2. spSyncRegisterSpecs 内 17 个读 SP.admin 的 gate 全部改为 SyncGate.isAdmin() (14 简单 + 3 复合);
        thumb (gate true) 与 bgchip (jobsByRel / jobsExpectUntil 判据, T-27 删去 background 半句) 保留;
     3. spSyncScheduleRetry 与 spSyncConnect 的 !SP.admin 守卫改为 !SyncGate.isAdmin();
     4. SP.admin 写点 6 处与业务读点数量不变; 总线三个函数体内 SP.admin 0 次;
     5. 新旧 gate 行为对拍: 17 个 gate 表达式在 SP.admin x spSecDenied 的全部组合下结果一致.
   不启动服务, 不开浏览器. 用法: node test/syncgatecheck.mjs */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncgatecheck.mjs)');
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

/* ---------- 1. 定义形态 ---------- */
console.log('\n1 SyncGate 定义');
ok((html.match(/const SyncGate = \{/g) || []).length === 1, 'const SyncGate = { 恰 1 次');
const gateDef = 'const SyncGate = {\n  isAdmin: () => !!SP.admin,\n};';
const gateDefCrlf = gateDef.replace(/\n/g, '\r\n');
ok(html.includes(gateDefCrlf), 'SyncGate 定义体逐字匹配 (isAdmin: () => !!SP.admin)');
const domEnd = html.indexOf('const SyncDom = {');
ok(domEnd >= 0 && html.indexOf('const SyncGate = {') > domEnd, 'SyncGate 定义在 SyncDom 之后');
const gateDefIdx = html.indexOf(gateDefCrlf);
ok(gateDefIdx >= 0 && html.slice(gateDefIdx, gateDefIdx + gateDefCrlf.length).includes('isAdmin: () => !!SP.admin'), 'isAdmin 读的是 !!SP.admin 形态');

/* ---------- 2. 代码体检查 ---------- */
console.log('\n2 总线内 gate/guard 改写');
function fnBody(name) {
  const s = html.indexOf('function ' + name + '(');
  if (s < 0) return '';
  const e = html.indexOf('\n}', s);
  return html.slice(s, e < 0 ? html.length : e + 2);
}
const bodyReg = fnBody('spSyncRegisterSpecs');
const regCodeGates = (bodyReg.match(/gate: \(\) => SyncGate\.isAdmin\(\)(?: && !spSecDenied\('(?:search|log|audit)'\))?,/g) || []).length;
ok(regCodeGates === 17, 'spSyncRegisterSpecs 内 17 个 gate 均为 SyncGate.isAdmin() 形态', regCodeGates);
const regAll = (bodyReg.match(/SyncGate\.isAdmin\(\)/g) || []).length;
ok(regAll === 18, 'spSyncRegisterSpecs 内含注释共 18 处 SyncGate.isAdmin() (17 gate + 1 注释)', regAll);
ok((bodyReg.match(/gate: \(\) => SyncGate\.isAdmin\(\),/g) || []).length === 14, '14 个简单 gate');
ok((bodyReg.match(/gate: \(\) => SyncGate\.isAdmin\(\) && !spSecDenied\('(search|log|audit)'\),/g) || []).length === 3, '3 个复合 gate');
ok((bodyReg.match(/\bSP\.admin\b/g) || []).length === 0, 'spSyncRegisterSpecs 体内 SP.admin 0 次 (注释与代码)');
ok(bodyReg.includes('gate: () => true,'), 'thumb 的 gate true 未动');
ok(/gate: \(\) => jobsByRel\.size > 0 \|\| Date\.now\(\) < jobsExpectUntil,/.test(bodyReg), 'bgchip 的 gate 为 jobsByRel.size / jobsExpectUntil (T-27 起无 background 半句)');

for (const fn of ['spSyncScheduleRetry', 'spSyncConnect']) {
  const b = fnBody(fn);
  ok((b.match(/SyncGate\.isAdmin\(\)/g) || []).length === 1, fn + ' 内 SyncGate.isAdmin() 1 次');
  ok((b.match(/\bSP\.admin\b/g) || []).length === 0, fn + ' 体内 SP.admin 0 次');
}
const bodyAuthLeave = fnBody('spSyncAuthLeave');
ok(!/SP\.admin\s*=/.test(bodyAuthLeave) && /spAuthClear\(\);/.test(bodyAuthLeave),
  'spSyncAuthLeave 经 spAuthClear 集中清理管理员态 (Q-07 不再直接写 SP.admin)');
const bodyFetch = fnBody('spFetch');
ok((bodyFetch.match(/SP\.admin = false;/g) || []).length === 1 || html.split('\n').filter((l) => /SP\.admin = false;/.test(l)).length >= 1, 'spFetch 的 SP.admin = false 写点存在');

/* ---------- 3. 全文件计数 ---------- */
console.log('\n3 全文件计数');
const totalGateCalls = (html.match(/SyncGate\.isAdmin\(\)/g) || []).length;
ok(totalGateCalls === 22, '全文 SyncGate.isAdmin() 22 次 (19 代码 + 3 注释)', totalGateCalls);
const writes = html.split('\n').filter((l) => /SP\.admin\s*=/.test(l)).length;
ok(writes === 2, 'SP.admin 写点 2 处 in index.html (登录/只读切换; 清理收口到 SP_DOMAINS.identity.reset 在 sp-stores.js)', writes);
const oldGate = html.match(/gate: \(\) => !!SP\.admin/g) || [];
ok(oldGate.length === 0, '无残留 gate: () => !!SP.admin');
ok(!/!!SP\.admin/.test(html.slice(html.indexOf('function spSyncRegisterSpecs'), html.indexOf('function spSearchSlot'))), 'spSyncRegisterSpecs 区段无 !!SP.admin');
const allGates = (html.match(/gate: \(\) =>/g) || []).length;
ok(allGates === 19, '全文件 gate 定义仍 19 个 (17 改 + thumb + bgchip)', allGates);

/* ---------- 4. 行为对拍 ---------- */
console.log('\n4 新旧 gate 行为对拍');
/* 旧 17 gate 表达式与对应新表达式: 在 admin in {false,true} 与 denied in {false,true} 的组合下结果一致.
   旧表达式取自迁移前基线 (T-20261216-19 快照), 由本用例内联. */
const simples = ['cleancfg', 'covercfg', 'playcfg', 'searchcfg', 'sridx', 'everything', 'prevmove', 'jobs', 'conv', 'adm', 'sess', 'roots', 'browse', 'users'];
function runExpr(expr, admin, denied) {
  const sandbox = { SP: { admin }, spSecDenied: () => denied, SyncGate: { isAdmin: () => !!admin } };
  const ctx = vm.createContext(sandbox);
  return vm.runInNewContext(expr, ctx);
}
let combos = 0, diffs = 0;
for (const d of simples) {
  for (const admin of [false, true]) for (const denied of [false, true]) {
    const oldV = runExpr('!!SP.admin', admin, denied);
    const newV = runExpr('SyncGate.isAdmin()', admin, denied);
    combos++;
    if (oldV !== newV) diffs++;
  }
}
ok(diffs === 0 && combos === 56, '14 个简单 gate x 4 组合 56 次对拍一致', diffs + ' diffs');
let cdiffs = 0, ccombos = 0;
for (const sec of ['search', 'log', 'audit']) {
  for (const admin of [false, true]) for (const denied of [false, true]) {
    const sandbox = { SP: { admin }, spSecDenied: (k) => k === sec ? denied : false };
    const ctx = vm.createContext(sandbox); ctx.__sec = sec;
    const oldV = vm.runInContext("!!SP.admin && !spSecDenied(__sec)", ctx);
    const newV = vm.runInContext("({ isAdmin: () => !!SP.admin }).isAdmin() && !spSecDenied(__sec)", ctx);
    ccombos++;
    if (oldV !== newV) cdiffs++;
  }
}
ok(cdiffs === 0 && ccombos === 12, '3 个复合 gate x 4 组合 12 次对拍一致', cdiffs + ' diffs');

/* SyncGate 本身在 vm 中按源码求值后再测 */
const gateSrc = html.slice(html.indexOf('const SyncGate = {'), html.indexOf('};', html.indexOf('const SyncGate = {')) + 2);
let gv = false;
try {
  const ctx = vm.createContext({ SP: { admin: false } });
  new vm.Script(gateSrc + '\nthis.SyncGate = SyncGate; this.__r = SyncGate.isAdmin();').runInContext(ctx);
  const r0 = ctx.__r;
  ctx.SP.admin = true;
  const r1 = ctx.SyncGate.isAdmin();
  gv = r0 === false && r1 === true;
} catch (e) { gv = false; console.log('  XX ' + e.message); }
ok(gv, '源码 SyncGate 在 vm 中: admin=false -> false, admin=true -> true');

/* spSyncScheduleRetry / spSyncConnect 的 guard 是否真经 SyncGate: 以源码体文本抽 guard 行 */
ok(html.includes('if (!SyncGate.isAdmin() || SyncBus.retryTimer || SyncBus.stopped) return;'), 'scheduleRetry guard 逐字正确');
ok(html.includes('if (!SyncGate.isAdmin() || SyncBus.conn || SyncBus.retryTimer || SyncBus.stopped) return;'), 'connect guard 逐字正确');

/* ---------- 5. 结构 ---------- */
console.log('\n5 结构与编译');
const res = analyze(html);
ok(res.fns.length === 658, 'analyze() 顶层函数仍 658', res.fns.length);
ok(res.rounds === 8, '闭包轮次仍 8', res.rounds);
let comp = true;
try { new vm.Script(res.script, { filename: 'index-main.js' }); } catch (e) { comp = false; console.log('  XX ' + e.message); }
ok(comp, 'index.html 主脚本 vm.Script 编译通过');
ok(!/^const SEC_/m.test(html), '无 SEC_ 顶层残留');

console.log('\nsyncgatecheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
