#!/usr/bin/env node
/* T-20261229-06 (F-05): /api/roots 并发保存回归.
   真实路由 handler + 真实 createConfigUpdater + server.js 的归一化/校验函数 (源码切片).
   覆盖: 并发改名与改用户名单, 并发改隐藏名单, 并发覆盖规则与改名, 并发删除根,
   同字段冲突 409, 保存失败不提交内存且后续请求继续. 全程临时目录. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/rootsconcurrency.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createConfigUpdater } = require('../src/config-update.js');
const { route: rootsRoute } = require('../src/routes/roots.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 400) : '')); }
};

/* ---------- 从 server.js 切出真实归一化/校验函数 ---------- */
function sliceFn(src, name) {
  const start = src.indexOf('\nfunction ' + name + '(');
  if (start < 0) throw new Error('server.js 找不到函数 ' + name);
  const open = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start + 1, i + 1); }
  }
  throw new Error('函数括号不配对 ' + name);
}
const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const FN_NAMES = ['normRelKey', 'normalizeUsers', 'normalizeOverrides', 'validOverrideKey', 'normalizeHidden', 'normalizeRoots', 'rootCmpKey'];
const fnCode = FN_NAMES.map((n) => sliceFn(serverSrc, n)).join('\n') + '\n;({' + FN_NAMES.join(',') + '});';
const fns = vm.runInNewContext(fnCode, { path, warnOnce: () => {} }, { filename: 'server-fns.js' });

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function serialize(state) {
  return JSON.stringify({
    folders: (state.folders || []).map((r) => {
      const x = { name: r.name, path: r.path };
      if (r.users !== undefined) x.users = r.users;
      if (Array.isArray(r.hidden) && r.hidden.length) x.hidden = r.hidden;
      return x;
    }),
    overrides: state.overrides || {},
  }, null, 2);
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-rootsconc-'));
let dirSeq = 0;

function makeHarness(initial, opts) {
  const o = opts || {};
  const dir = path.join(tmpRoot, 'd' + (++dirSeq));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'folders.json');
  let state = {
    folders: fns.normalizeRoots(clone(initial && initial.folders) || []),
    overrides: fns.normalizeOverrides(clone(initial && initial.overrides) || {}),
  };
  let failNext = false;
  let delayMs = o.delayMs === undefined ? 40 : o.delayMs;
  const logs = [];
  const sched = [];
  function writeState(s) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, serialize(s), 'utf8');
    fs.renameSync(tmp, file);
  }
  writeState(state);
  const updater = createConfigUpdater({
    label: 'folders.json',
    getCurrent: () => ({ folders: state.folders, overrides: state.overrides }),
    normalize: (x) => ({
      folders: fns.normalizeRoots((x && x.folders) || []),
      overrides: fns.normalizeOverrides(x && x.overrides),
    }),
    persist: async (next) => {
      if (delayMs) await sleep(delayMs);
      if (failNext) {
        failNext = false;
        const e = new Error('injected write failure');
        e.httpStatus = 500;
        e.httpMessage = '写入 folders.json 失败: injected write failure';
        throw e;
      }
      writeState(next);
    },
    commit: (next) => { state = { folders: clone(next.folders), overrides: clone(next.overrides) }; },
    log: (m) => logs.push(String(m)),
  });
  function makeCtx(body) {
    const errs = [];
    const jsons = [];
    const ctx = {
      req: { method: 'POST', headers: {} },
      res: {},
      requireAdmin: () => ({ ok: true }),
      sendError: (r, status, msg) => { errs.push([status, msg]); return 'err'; },
      sendJson: (r, status, obj) => { jsons.push([status, clone(obj)]); return 'json'; },
      getRoots: () => clone(state.folders),
      getOverrides: () => clone(state.overrides),
      readJsonBody: async () => clone(body),
      admPerm: () => true,
      normalizeRoots: (l) => fns.normalizeRoots(clone(l)),
      normalizeOverrides: (raw) => fns.normalizeOverrides(clone(raw)),
      normRelKey: fns.normRelKey,
      validOverrideKey: fns.validOverrideKey,
      rootCmpKey: fns.rootCmpKey,
      getRootsLive: () => clone(state.folders),
      updateRootsCfg: (fn) => updater.update(fn),
      sendCfgSaveError: (r, e) => {
        if (e && Number.isInteger(e.httpStatus)) {
          errs.push([e.httpStatus, e.httpMessage || '']);
          return 'cfgErr';
        }
        throw e;
      },
      log: (...a) => logs.push(a.map(String).join(' ')),
      scheduleSearchRebuild: (reason) => { sched.push(reason); return 'job'; },
      rootsCoveredByIndex: () => true,
      getSearchRuntime: () => ({ searchScan: { running: false } }),
    };
    return { ctx, errs, jsons };
  }
  async function post(body) {
    const c = makeCtx(body);
    let ret;
    try { ret = await rootsRoute.handler(c.ctx); }
    catch (e) { return { ret: 'throw', throwErr: e, status: 0, json: null, msg: '', errs: c.errs }; }
    if (c.jsons.length) {
      const last = c.jsons[c.jsons.length - 1];
      return { ret, status: last[0], json: last[1], msg: '', errs: c.errs };
    }
    if (c.errs.length) {
      const last = c.errs[c.errs.length - 1];
      return { ret, status: last[0], json: null, msg: last[1], errs: c.errs };
    }
    return { ret, status: 0, json: null, msg: '', errs: c.errs };
  }
  return {
    post,
    state: () => clone(state),
    disk: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    setFailNext: (v) => { failNext = v; },
    setDelay: (ms) => { delayMs = ms; },
    logs,
    sched,
  };
}

/* 并发发起: A 先进入, 在其持久化等待窗口内 B 进入 (两份入口快照都指向旧状态). */
async function postConcurrent(h, bodyA, bodyB, gapMs) {
  const pA = h.post(bodyA);
  await sleep(gapMs === undefined ? 8 : gapMs);
  const pB = h.post(bodyB);
  return Promise.all([pA, pB]);
}

const S = 'C:\\share';
const M = 'D:\\media';
const ROOTS = [
  { name: 'Share', path: S },
  { name: 'Media', path: M },
];

console.log('\n== 1. 并发改名与改用户名单 (F-05 核心) ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: { 'share/secret': { users: ['u1'] } } });
  const bodyA = { folders: [{ name: 'Renamed', path: S }, { name: 'Media', path: M }] };
  const bodyB = { folders: [{ name: 'Share', path: S, users: ['u2'] }, { name: 'Media', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '两个请求都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.folders[0].name === 'Renamed', '最终根名保留 A 的改名 Renamed', JSON.stringify(st.folders));
  ok(same(st.folders[0].users, ['u2']), '最终用户名单保留 B 的修改 [u2]', JSON.stringify(st.folders[0].users));
  ok(st.folders.length === 2 && st.folders[1].name === 'Media' && same(st.folders[1].users, undefined), '未涉及的 Media 根未被冲掉', JSON.stringify(st.folders[1]));
  ok(st.overrides['renamed/secret'] && same(st.overrides['renamed/secret'].users, ['u1']) && !st.overrides['share/secret'],
    '覆盖项键跟随改名迁移到 renamed/secret', JSON.stringify(st.overrides));
  ok(same(h.disk(), st), '磁盘 folders.json 与内存一致', JSON.stringify(h.disk()));
  ok(rB.json && rB.json.folders[0].name === 'Renamed' && same(rB.json.folders[0].users, ['u2']), 'B 的 200 响应回显合并后的状态', JSON.stringify(rB.json && rB.json.folders));
}

console.log('\n== 2. 并发改隐藏名单与用户名单 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Share', path: S, hidden: ['secret', 'tmp'] }, { name: 'Media', path: M }] };
  const bodyB = { folders: [{ name: 'Share', path: S, users: ['u3'] }, { name: 'Media', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '两个请求都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(same(st.folders[0].hidden, ['secret', 'tmp']), '隐藏名单保留 A 的修改', JSON.stringify(st.folders[0].hidden));
  ok(same(st.folders[0].users, ['u3']), '用户名单保留 B 的修改', JSON.stringify(st.folders[0].users));
}

console.log('\n== 3. 并发改覆盖规则与改名 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Renamed', path: S }, { name: 'Media', path: M }] };
  const bodyB = { folders: [{ name: 'Share', path: S }, { name: 'Media', path: M }], overrides: { 'share/a': { users: ['u2'] } } };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '改名与显式覆盖规则并发都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.folders[0].name === 'Renamed', '改名保留', JSON.stringify(st.folders[0]));
  ok(st.overrides['renamed/a'] && same(st.overrides['renamed/a'].users, ['u2']), '显式覆盖键随并发改名映射到 renamed/a', JSON.stringify(st.overrides));
}

console.log('\n== 4. 并发改覆盖规则与用户名单 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Share', path: S }, { name: 'Media', path: M }], overrides: { 'share/a': { users: ['u2'] } } };
  const bodyB = { folders: [{ name: 'Share', path: S, users: ['u3'] }, { name: 'Media', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '覆盖规则与用户名单并发都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.overrides['share/a'] && same(st.overrides['share/a'].users, ['u2']), '覆盖规则保留 A 的修改', JSON.stringify(st.overrides));
  ok(same(st.folders[0].users, ['u3']), '用户名单保留 B 的修改', JSON.stringify(st.folders[0].users));
}

console.log('\n== 5. 并发显式改覆盖规则 (不同键) ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Share', path: S }, { name: 'Media', path: M }], overrides: { 'share/a': { users: ['u1'] } } };
  const bodyB = { folders: [{ name: 'Share', path: S }, { name: 'Media', path: M }], overrides: { 'share/b': { users: ['u2'] } } };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '两个显式覆盖表编辑都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.overrides['share/a'] && st.overrides['share/b'], '两个不同键的覆盖规则都保留', JSON.stringify(st.overrides));
}

console.log('\n== 6. 并发同字段改名冲突 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'One', path: S }, { name: 'Media', path: M }] };
  const bodyB = { folders: [{ name: 'Two', path: S }, { name: 'Media', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 409, '先写者 200, 后写者同字段冲突 409', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(rB.msg === '共享文件夹清单正在被并发修改, 请重试', '409 文案为并发修改提示', rB.msg);
  ok(st.folders[0].name === 'One', '最终保留先写者的改名 One, 未被后写者静默覆盖', JSON.stringify(st.folders[0]));
  const rRetry = await h.post(bodyB);
  ok(rRetry.status === 200 && h.state().folders[0].name === 'Two', '后写者重试后改名成功 (Two)', rRetry.status + ' ' + JSON.stringify(h.state().folders[0]));
}

console.log('\n== 7. 并发删除根与编辑该根 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Share', path: S }] };
  const bodyB = { folders: [{ name: 'Share', path: S }, { name: 'Media', path: M, users: ['u9'] }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 409, '删除根 200, 并发编辑被删根 409', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.folders.length === 1 && st.folders[0].name === 'Share', '最终只保留 Share, 删除生效', JSON.stringify(st.folders));
  ok(rB.msg === '共享文件夹清单正在被并发修改, 请重试', '编辑被删根返回并发修改文案', rB.msg);
}

console.log('\n== 8. 并发删除不同根 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: { 'share/x': { users: ['u1'] }, 'media/y': { users: ['u2'] } } });
  const bodyA = { folders: [{ name: 'Share', path: S }] };
  const bodyB = { folders: [{ name: 'Media', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 200, '删除不同根都返回 200', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(st.folders.length === 0, '两个根都被删除', JSON.stringify(st.folders));
  ok(Object.keys(st.overrides).length === 0, '被删根的覆盖项全部清理', JSON.stringify(st.overrides));
}

console.log('\n== 9. 保存失败不提交内存, 后续请求继续 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: { 'share/secret': { users: ['u1'] } } });
  h.setFailNext(true);
  const rFail = await h.post({ folders: [{ name: 'Renamed', path: S }, { name: 'Media', path: M }] });
  const stFail = h.state();
  ok(rFail.status === 500, '写盘失败返回 500', rFail.status + ' ' + rFail.msg);
  ok(stFail.folders[0].name === 'Share' && stFail.overrides['share/secret'], '失败后内存保持旧值', JSON.stringify(stFail));
  ok(same(h.disk(), stFail), '失败后磁盘保持旧值', JSON.stringify(h.disk()));
  const rNext = await h.post({ folders: [{ name: 'Share', path: S, users: ['u2'] }, { name: 'Media', path: M }] });
  ok(rNext.status === 200 && same(h.state().folders[0].users, ['u2']), '失败后下一次请求仍可保存', rNext.status + ' ' + JSON.stringify(h.state().folders[0]));
  const rRetry = await h.post({ folders: [{ name: 'Renamed', path: S }, { name: 'Media', path: M }] });
  const stEnd = h.state();
  ok(rRetry.status === 200 && stEnd.folders[0].name === 'Renamed' && same(stEnd.folders[0].users, ['u2']),
    '重试改名成功且保留失败后那次请求的用户名单', JSON.stringify(stEnd.folders[0]));
  ok(stEnd.overrides['renamed/secret'] && !stEnd.overrides['share/secret'], '失败与重试后覆盖项键仍正确', JSON.stringify(stEnd.overrides));
}

console.log('\n== 10. 单请求行为与响应字段 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: { 'share/secret': { users: ['u1'] }, 'media/x': { users: ['u2'] } } });
  const r = await h.post({ folders: [{ name: 'Renamed', path: S }, { name: 'Media', path: M }] });
  const j = r.json || {};
  ok(r.status === 200 && Object.keys(j).sort().join(',') === 'folders,indexBuilding,indexCoversRoots,overrides,reindexing',
    '200 响应字段保持 folders/overrides/reindexing/indexCoversRoots/indexBuilding', Object.keys(j).join(','));
  ok(j.folders && j.folders[0].name === 'Renamed' && j.overrides && j.overrides['renamed/secret'] && j.overrides['media/x'],
    '单请求改名后覆盖键迁移且其他键保留', JSON.stringify(j.overrides));
  const h2 = makeHarness({ folders: ROOTS, overrides: {} });
  const rBad = await h2.post({ folders: [{ name: 'Share', path: S }], overrides: { 'media/x': { users: ['u1'] } } });
  ok(rBad.status === 400 && rBad.msg === '覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)', '显式非法覆盖键 400 原文案', rBad.status + ' ' + rBad.msg);
  ok(h2.state().folders.length === 2 && Object.keys(h2.state().overrides).length === 0, '400 不写盘不改内存', JSON.stringify(h2.state()));
  const rDel = await h2.post({ folders: [{ name: 'Share', path: S }] });
  ok(rDel.status === 200 && h2.state().folders.length === 1 && rDel.json && rDel.json.folders.length === 1, '单请求删除根 200 且响应 folders 为剩余根', rDel.status + ' ' + JSON.stringify(rDel.json && rDel.json.folders));
}

console.log('\n== 11. T-20261230-22 (D-16) 并发把不同根改成同名 ==');
{
  const h = makeHarness({ folders: ROOTS, overrides: {} });
  const bodyA = { folders: [{ name: 'Same', path: S }, { name: 'Media', path: M }] };
  const bodyB = { folders: [{ name: 'Share', path: S }, { name: 'same', path: M }] };
  const [rA, rB] = await postConcurrent(h, bodyA, bodyB);
  const st = h.state();
  ok(rA.status === 200 && rB.status === 409, 'D-16: 两个不同根并发改成同一名字 -> 先写 200, 后写 409', rA.status + '/' + rB.status + ' ' + rA.msg + ' ' + rB.msg);
  ok(rB.msg === '共享文件夹清单正在被并发修改, 请重试', 'D-16: 重名冲突使用并发修改 409 文案', rB.msg);
  ok(st.folders.length === 2 && st.folders[0].name === 'Same' && st.folders[1].name === 'Media' && same(h.disk(), st), 'D-16: 锁内重名校验阻止第二根改名, 内存与磁盘均无重名', JSON.stringify(st));
}

console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
process.exit(fail ? 1 : 0);
