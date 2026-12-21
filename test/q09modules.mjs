/* T-20261218-08 (Q-09 step 5): real module contract tests.
   Goal: stop testing the src modules only through regex/snippet extraction from
   server.js. Each module is required directly and its real object is exercised;
   the server is booted once on a random port to prove the real modules load and
   route without error.

   Scope (avoids racing Q-05): does NOT touch task-registry. Modules tested here are
   the pure/standalone ones: config-store, session-store, cache-policy, rate-limit,
   config-update.

   Usage: node test/q09modules.mjs
   No fixed ports, no real config/logs, no account credentials written to disk. */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');

let pass = 0;
let fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + String(extra))); }
};

/* ---------------- 1. direct require of each real module ---------------- */
const mods = {};
const modNames = ['config-store', 'session-store', 'cache-policy', 'rate-limit', 'config-update', 'play-service', 'subtitle-service', 'thumb-service', 'search-service', 'theme-resolve', 'mkv-parse', 'auto-clean', 'mp4-parse', 'encoder-probe', 'container-duration', 'root-realpath'];
for (const name of modNames) {
  try { mods[name] = require(path.join(ROOT, 'src', name + '.js')); ok(true, 'require src/' + name + '.js'); }
  catch (e) { ok(false, 'require src/' + name + '.js', e && e.message); }
}

/* ---------------- 2. config-store: atomic write + failure wrap ---------------- */
if (mods['config-store']) {
  const { createConfigStore } = mods['config-store'];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'q09-cfgstore-'));
  const file = path.join(tmp, 'a.json');
  let written = 0;
  const store = createConfigStore({ log: () => {}, onWritten: () => { written++; } });
  store.writeFileAtomic(file, '{"x":1}');
  ok(fs.readFileSync(file, 'utf8') === '{"x":1}', 'config-store: 原子写内容正确');
  ok(!fs.existsSync(file + '.tmp'), 'config-store: 原子写不留 .tmp');
  ok(written === 1, 'config-store: onWritten 恰好一次');
  const wrapped = createConfigStore({ log: () => {}, onWritten: () => { throw new Error('boom'); } });
  wrapped.writeFileAtomic(file, '{"x":2}');
  ok(fs.readFileSync(file, 'utf8') === '{"x":2}', 'config-store: onWritten 抛错不影响写盘');
  const badStore = createConfigStore({ fsImpl: { writeFileSync() { throw new Error('disk'); } } });
  try { badStore.writeFileAtomic(file, '{}'); ok(false, 'config-store: 写盘失败应抛'); }
  catch (e) { ok(e && e.message.indexOf('disk') >= 0, 'config-store: 写盘失败原样抛出'); }
  const err = createConfigStore({ fsImpl: { writeFileSync() { throw new Error('disk'); } } });
  try { err.persistCfgOrThrow('thumbs', () => { throw new Error('disk'); }, {}); ok(false, 'config-store: persistCfgOrThrow 应抛 500'); }
  catch (e) { ok(e && e.httpStatus === 500, 'config-store: persistCfgOrThrow 包装 500', e && e.message); }
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* ---------------- 3. session-store: content + admin sessions ---------------- */
if (mods['session-store']) {
  const { createSessionStore } = mods['session-store'];
  const users = { alpha: { name: 'alpha', role: 'admin' }, beta: { name: 'beta', role: 'user' } };
  const store = createSessionStore({
    timers: false,
    ipOf: () => '127.0.0.1',
    uaOf: (r) => r.ua,
    cookieOf: (r, c) => (r.cookies && r.cookies[c]) || '',
    findUser: (n) => users[n] || null,
    roleOf: (u) => u.role,
    isAdminRole: (u) => u.role === 'admin',
    keyEpochOf: () => 1,
    adminCfg: () => ({ sessTtl: true, idleMinutes: 30, maxMinutes: 600 }),
    audit: () => {},
    diag: () => {},
    log: () => {},
  });
  const req = { ua: 'ua-1', cookies: {} };
  const sid = store.createContentSession(users.alpha, req);
  ok(store.contentSessionFrom({ ua: 'ua-1', cookies: { 'fb-sid': sid } }) !== null, 'session-store: 内容会话建立并可读');
  ok(store.contentCookie(sid, 3600).indexOf('HttpOnly') >= 0, 'session-store: 内容 cookie 带 HttpOnly');
  const adm = store.createAdminSession(users.alpha, req);
  ok(store.adminSessionFrom({ ua: 'ua-1', headers: { 'x-admin-sid': adm.sid } }) !== null, 'session-store: 管理会话建立并可读');
  ok(store.ADMIN_CHALLENGE_MAX === 1000, 'session-store: 挑战表上限 1000');
  ok(store.addChallenge('k1', {}) === true && store.getChallenge('k1') !== null, 'session-store: 挑战登记可读');
  store.stopTimers();
}

/* ---------------- 4. cache-policy: mode/limit/admit ---------------- */
if (mods['cache-policy']) {
  const { createCachePolicy, GB } = mods['cache-policy'];
  let cfg = { capMode: 'manual', capFixed: 20, capRatio: 10, capCeil: 0 };
  const policy = createCachePolicy({
    getThumbCfg: () => cfg,
    cacheFreeBytes: () => 200 * GB,
    eachCacheFile: async () => {},
    log: () => {},
    invalidateCacheStat: () => {},
    fsp: { stat: async () => { throw new Error('none'); } },
  });
  ok(policy.effectiveCapMode() === 'manual', 'cache-policy: manual 模式');
  ok(policy.effectiveCapLimit() === 20 * GB, 'cache-policy: manual 上限按 capFixed');
  cfg = { capMode: 'unlimited', capRatio: 10, capCeil: 0 };
  ok(policy.effectiveCapLimit() === null, 'cache-policy: unlimited 无上限');
  const plan = await policy.planTrim('/nonexistent-root-q09', 0);
  ok(plan && plan.total === 0, 'cache-policy: 空桶 planTrim 返回合法结构');
  const gate = await policy.admitPlay('/nonexistent-root-q09', 0, plan);
  ok(gate && gate.ok === true && gate.capLimit === null, 'cache-policy: unlimited 直接放行');
  const err = policy.playAdmissionError({ reason: 'cap' }, '');
  ok(err && err.status === 507 && err.refused === 'cap', 'cache-policy: cap 拒绝错误 507');
}

/* ---------------- 5. rate-limit: bounded backoff table ---------------- */
if (mods['rate-limit']) {
  const { createBackoffMap } = mods['rate-limit'];
  let t = 1000;
  const now = () => t;
  const m = createBackoffMap({ maxEntries: 2, baseMs: 100, maxMs: 400, idleMs: 0, now, backoff: () => 100 });
  ok(m.note('a') === true && m.waitMs('a') === 100, 'rate-limit: 首次 note 后按退避等待');
  m.note('a');
  ok(m.waitMs('a') === 100, 'rate-limit: 同键再次 note 退避稳定');
  ok(m.size() === 1, 'rate-limit: 同键复用记录不增长');
  m.note('b');
  ok(m.size() === 2, 'rate-limit: 第二个键登记');
  ok(m.note('c') === false, 'rate-limit: 满表新增返回 false');
  ok(m.note('a') === true, 'rate-limit: 满表时已有键仍可更新');
  m.clear('a');
  ok(m.note('d') === true, 'rate-limit: 清空后新增恢复');
}

/* ---------------- 6. config-update: serial queue, no commit on failure ---------------- */
if (mods['config-update']) {
  const { createConfigUpdater } = mods['config-update'];
  let mem = { n: 0 };
  let persisted = null;
  let commits = 0;
  const upd = createConfigUpdater({
    label: 't',
    getCurrent: () => mem,
    normalize: (c) => c,
    persist: async (v) => { persisted = v; },
    commit: (v) => { mem = v; commits++; },
    log: () => {},
  });
  const a = upd.update((d) => { d.n = 1; });
  const b = upd.update((d) => { d.n = 2; });
  await Promise.all([a, b]);
  ok(mem.n === 2, 'config-update: 串行队列按序提交');
  ok(persisted.n === 2, 'config-update: 持久化收到最终值');
  ok(commits === 2, 'config-update: 每次成功提交一次');
  const bad = createConfigUpdater({
    getCurrent: () => mem,
    normalize: (c) => ({ ...c }),
    persist: async () => { throw new Error('disk'); },
    commit: (v) => { mem = v; commits++; },
    log: () => {},
  });
  const before = mem.n;
  let threw = false;
  try { await bad.update((d) => { d.n = 999; }); ok(false, 'config-update: 持久化失败应抛'); }
  catch (e) { threw = true; ok(e && e.message === 'disk', 'config-update: 持久化失败抛出'); }
  ok(threw && mem.n === before && commits === 2, 'config-update: 持久化失败不提交内存也不提交', 'mem=' + mem.n);
  ok(bad.pending() === 0 && bad.active() === 0, 'config-update: 失败后队列计数归零');
}

/* ---------------- 7. real server boot on random port (module loading) ---------------- */
function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
    srv.on('error', () => resolve(0));
  });
}

const port = await freePort();
if (port > 0) {
  const isoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'q09-mod-iso-'));
  const logs = path.join(isoDir, 'logs');
  const data = path.join(isoDir, 'data');
  const cache = path.join(isoDir, 'cache');
  for (const d of [logs, data, cache]) fs.mkdirSync(d, { recursive: true });
  const outFd = fs.openSync(path.join(logs, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(logs, 'server.err.log'), 'a');
  const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), LANSHELF_DATA: data, LANSHELF_CACHE: cache, LANSHELF_LOG_DIR: logs, SHARP_DISABLE: '1' },
    stdio: ['ignore', outFd, errFd],
  });
  const base = 'http://127.0.0.1:' + port + '/';
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try { const r = await fetch(base, { method: 'HEAD', signal: AbortSignal.timeout(1000) }); up = r.status < 500; } catch (_) { up = false; }
  }
  ok(up, '真实 server.js 启动并响应 (证明 src 模块真实加载成功)');
  if (up) {
    let st = -1;
    try { const r = await fetch(base + 'api/stats', { method: 'GET', signal: AbortSignal.timeout(3000) }); st = r.status; } catch (_) { st = -1; }
    ok([200, 401, 403].includes(st), '真实 HTTP: /api/stats 路由可达 (已按来源判定)', 'status=' + st);
    let home = -1;
    try { const r = await fetch(base, { method: 'GET', signal: AbortSignal.timeout(3000) }); home = r.status; } catch (_) { home = -1; }
    ok([200, 401, 403].includes(home), '真实 HTTP: 首页文档路由可达 (已按来源判定)', 'status=' + home);
  }
  try { proc.kill(); } catch (_) {}
  await new Promise((r) => {
    if (proc.exitCode !== null) return r();
    proc.once('exit', r);
    setTimeout(r, 4000).unref();
  });
  fs.rmSync(isoDir, { recursive: true, force: true, maxRetries: 5 });
} else {
  ok(false, '获取空闲端口');
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
console.log('##LS_RESULT## ' + JSON.stringify({ status: fail ? 'failed' : 'passed', assertions: pass + fail, bad: fail }));
process.exit(fail ? 1 : 0);
