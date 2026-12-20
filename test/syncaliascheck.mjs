/* Q-09 A2 (T-20261218-08): SyncBus initial-state behavior test.
   Historically this suite sliced the SyncBus/SP literals from index.html and scanned
   source files for old names. SyncBus defaults are now produced by createSyncBus() in
   public/sp-stores.js; this suite requires the real module. The real page assertion that
   SP no longer carries a sync alias lives in test/q07behavior.mjs (real Chrome). */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncaliascheck.mjs)');
  process.exit(0);
}

import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const stores = require(path.join(ROOT, 'public', 'sp-stores.js'));
const { createSyncBus } = stores;

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra))); }
};

const wantKeys = ['specs', 'gen', 'timer', 'tickMs', 'dedup', 'testFreeze', 'conn', 'connState', 'stopped', 'connSeq', 'retryMs', 'retryTimer', 'renderQ', 'dirtyAt'];
const wantJson = '{"specs":{},"gen":0,"timer":0,"tickMs":250,"dedup":{},"testFreeze":false,"conn":null,"connState":"closed","stopped":false,"connSeq":0,"retryMs":1000,"retryTimer":0,"renderQ":{},"dirtyAt":{}}';

console.log('\n1 createSyncBus 初值基线');
ok(typeof createSyncBus === 'function', 'sp-stores.js 导出 createSyncBus');
const bus = createSyncBus();
ok(bus && typeof bus === 'object', 'createSyncBus 返回对象');
ok(JSON.stringify(Object.keys(bus)) === JSON.stringify(wantKeys), 'SyncBus 14 键同名同序', Object.keys(bus).join(','));
ok(JSON.stringify(bus) === wantJson, 'SyncBus 初值 JSON 与 T-19 基线逐字一致', JSON.stringify(bus));
ok(Object.getPrototypeOf(bus) === Object.prototype && Object.isExtensible(bus), 'SyncBus 是普通可扩展对象');
ok(bus.specs && typeof bus.specs === 'object' && Object.keys(bus.specs).length === 0, 'specs 初值为空对象');
ok(bus.dedup && Object.keys(bus.dedup).length === 0 && bus.renderQ && Object.keys(bus.renderQ).length === 0 && bus.dirtyAt && Object.keys(bus.dirtyAt).length === 0, 'dedup/renderQ/dirtyAt 初值为独立空对象');
ok(bus.conn === null && bus.connState === 'closed' && bus.stopped === false, 'SSE 连接初值正确');

console.log('\n2 实例隔离');
const bus2 = createSyncBus();
ok(bus !== bus2, '两次调用返回不同对象');
ok(bus.specs !== bus2.specs && bus.dedup !== bus2.dedup && bus.renderQ !== bus2.renderQ && bus.dirtyAt !== bus2.dirtyAt, '嵌套对象不共享引用');
bus.specs.demo = { active: true };
bus.gen = 7;
bus.connState = 'open';
ok(Object.keys(bus2.specs).length === 0 && bus2.gen === 0 && bus2.connState === 'closed', '修改一个实例不影响另一个实例', JSON.stringify(bus2));

console.log(`\nsyncaliascheck: 通过 ${pass} 条, 失败 ${fail} 条`);
process.exit(fail ? 1 : 0);
