/* Q-09 A2 (T-20261218-08): SyncWiring real-module behavior test.
   Historically this suite sliced the SyncWiring literal from index.html and inspected
   source-shape call sites. SyncWiring is now produced by createSyncWiring(renderImpl) in
   public/sp-shell.js; this suite requires the real module and verifies key order,
   container selectors, render delegation order and missing-dependency validation. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/syncwiringcheck.mjs)');
  process.exit(0);
}

import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createSyncWiring } = require(path.join(ROOT, 'public', 'sp-shell.js'));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra))); }
};

const FN_NAMES = [
  'spRenderCache', 'spRenderThumb', 'spRenderSearch', 'spRenderPlay', 'spRenderAdmin',
  'spRenderLog', 'spBgChipRender', 'spFoldersSyncRefresh', 'spRenderUsers',
];
function makeImpl(calls) {
  const impl = {};
  for (const name of FN_NAMES) impl[name] = () => { calls.push(name); return name; };
  return impl;
}

console.log('\n1 createSyncWiring 行为');
ok(typeof createSyncWiring === 'function', 'sp-shell.js 导出 createSyncWiring');
const calls = [];
const wiring = createSyncWiring(makeImpl(calls));
ok(wiring && typeof wiring === 'object', 'createSyncWiring 返回对象');

const wantRenderKeys = ['cache', 'thumb', 'search', 'play', 'admin', 'log', 'global', 'folders', 'users'];
ok(JSON.stringify(Object.keys(wiring.render)) === JSON.stringify(wantRenderKeys), 'render 9 键同名同序 (T-20261230-17: 新增 thumb 独立渲染)', Object.keys(wiring.render).join(','));
const wantContainers = {
  cache: ['#spCacheBody'],
  thumb: ['#spThumbBody'],
  search: ['#spSearchBody'], play: ['#spPlayBody'],
  admin: ['#spAdminBody'], log: ['#spLogBody'],
  folders: ['#spFoldersBody'], users: ['#spUsersBody'],
};
ok(JSON.stringify(Object.keys(wiring.containers)) === JSON.stringify(Object.keys(wantContainers)), 'containers 8 键同名同序 (#spThumbBody 拆为独立 thumb 容器)', Object.keys(wiring.containers).join(','));
for (const k of Object.keys(wantContainers)) {
  ok(JSON.stringify(wiring.containers[k]) === JSON.stringify(wantContainers[k]), 'containers.' + k + ' 值一致', JSON.stringify(wiring.containers[k]));
}

const expectMap = {
  cache: ['spRenderCache', 'spRenderThumb'], thumb: ['spRenderThumb'], search: ['spRenderSearch'], play: ['spRenderPlay'],
  admin: ['spRenderAdmin'], log: ['spRenderLog'], global: ['spBgChipRender'],
  folders: ['spFoldersSyncRefresh'], users: ['spRenderUsers'],
};
for (const k of wantRenderKeys) {
  calls.length = 0;
  wiring.render[k]();
  ok(JSON.stringify(calls) === JSON.stringify(expectMap[k]), 'render.' + k + ' 调用序列', calls.join(' > '));
}

// Factory validates injected dependencies early (instead of failing later at call time).
let missingErr = null;
try { createSyncWiring({}); } catch (e) { missingErr = e; }
ok(missingErr instanceof TypeError && /spRenderCache/.test(missingErr.message), '缺少渲染依赖抛 TypeError 并点明缺失项', missingErr && missingErr.message);
const partial = makeImpl([]);
delete partial.spRenderUsers;
let partialErr = null;
try { createSyncWiring(partial); } catch (e) { partialErr = e; }
ok(partialErr instanceof TypeError && /spRenderUsers/.test(partialErr.message), '缺失任一渲染函数即拒绝构建', partialErr && partialErr.message);

// Two instances must stay isolated (separate render closure and container arrays).
const callsA = [], callsB = [];
const a = createSyncWiring(makeImpl(callsA));
const b = createSyncWiring(makeImpl(callsB));
a.render.log();
ok(callsA.join(',') === 'spRenderLog' && callsB.length === 0, '两个实例的渲染回调互不串用', callsA.join(',') + ' / ' + callsB.join(','));
ok(a.containers !== b.containers && a.containers.cache !== b.containers.cache, '每个实例有独立 containers 对象/数组');
a.containers.cache.push('#extra');
ok(b.containers.cache.length === 1 && b.containers.thumb.length === 1, '修改一个实例的容器表不影响另一个实例 (cache 1 / thumb 1)');

console.log(`\nsyncwiringcheck: 通过 ${pass} 条, 失败 ${fail} 条`);
process.exit(fail ? 1 : 0);
