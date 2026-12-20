/* Q-09 A2 (T-20261218-08): SyncGate real-module behavior test.
   Historically this suite read index.html source text and checked call-site counts.
   SyncGate is now produced by createSyncGate(getAdmin) in public/sp-shell.js; this suite
   requires the real module and verifies dynamic admin gating behavior. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncgatecheck.mjs)');
  process.exit(0);
}

import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createSyncGate } = require(path.join(ROOT, 'public', 'sp-shell.js'));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra))); }
};

console.log('\n1 createSyncGate 行为');
ok(typeof createSyncGate === 'function', 'sp-shell.js 导出 createSyncGate');
let admin = false;
const gate = createSyncGate(() => admin);
ok(gate.isAdmin() === false, 'getAdmin false -> isAdmin false');
admin = true;
ok(gate.isAdmin() === true, 'getAdmin true -> isAdmin true (每次动态读取)');
admin = 0;
ok(gate.isAdmin() === false, 'getAdmin falsy 0 -> isAdmin false');
admin = 'yes';
ok(gate.isAdmin() === true, 'getAdmin truthy string -> isAdmin true (布尔化)');

let calls = 0;
const gate2 = createSyncGate(() => { calls++; return calls % 2 === 0; });
ok(gate2.isAdmin() === false && gate2.isAdmin() === true && calls === 2, '每次调用都重新询问 getAdmin, 不缓存旧角色');
ok(gate.isAdmin() === true, '独立实例状态互不影响');

let threw = false;
try { createSyncGate(null); } catch (e) { threw = e instanceof TypeError; }
ok(threw, '缺少 getAdmin 抛 TypeError');

let threw2 = false;
try { createSyncGate('not-a-function'); } catch (e) { threw2 = e instanceof TypeError; }
ok(threw2, '非函数 getAdmin 抛 TypeError');

console.log(`\nsyncgatecheck: 通过 ${pass} 条, 失败 ${fail} 条`);
process.exit(fail ? 1 : 0);
