#!/usr/bin/env node
/* Q-08 方法与纯读专项:
   1) 有界退避表溢出不清空, 满表拒绝新 key, 过期后可接纳;
   2) 挑战表硬上限 addChallenge 满表返回 false;
   3) HTTP 方法矩阵 405 + Allow; GET /api/thumbcache 纯读不自动清旧位置;
   4) GET /api/admin/config 不再声明 tls. 全程临时目录. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q08methods.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createBackoffMap, createDenyLogGate } = require(path.join(ROOT, 'src/rate-limit.js'));
const { createSessionStore } = require(path.join(ROOT, 'src/session-store.js'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q08m-'));

console.log('\n== 1. 有界退避表 ==');
{
  let now = 1000000;
  const m = createBackoffMap({ maxEntries: 1000, free: 5, idleMs: 10 * 60 * 1000, backoff: (n) => (n > 5 ? Math.min(30000, 500 * Math.pow(2, n - 5)) : 0), now: () => now });
  for (let i = 0; i < 1000; i++) for (let k = 0; k < 6; k++) m.note('ip-' + i);
  ok(m.size() === 1000, '填满 1000 条', m.size());
  const victimBefore = m.waitMs('ip-0');
  ok(victimBefore === 1000, '受害 key 第 6 次失败后退避 1000ms', victimBefore);
  const r = m.note('ip-overflow');
  ok(r === false, '满表新 key note 返回 false');
  ok(m.size() === 1000, '表大小保持 1000', m.size());
  ok(m.waitMs('ip-0') === victimBefore, '已有退避未被清空/缩短', m.waitMs('ip-0'));
  ok(m.note('ip-0') === true, '已有 key 满表仍可更新');
  ok(m.waitMs('ip-0') === 2000, '已有 key 退避按次数增长到 2000ms', m.waitMs('ip-0'));
  now += 2000;
  ok(m.waitMs('ip-0') === 0, '退避到期后等待归零');
  now += 10 * 60 * 1000;
  ok(m.note('ip-new') === true, '空闲过期后可接纳新 key');
  ok(m.size() <= 1000, '清理后仍不超过上限', m.size());
  m.clear('ip-new');
  ok(m.waitMs('ip-new') === 0, 'clear 只删指定 key');
}

console.log('\n== 1b. 越权日志节流门 ==');
{
  let now = 5000000;
  const gate = createDenyLogGate({ maxEntries: 3, gapMs: 60000, now: () => now });
  ok(gate.maxEntries === 3 && gate.size() === 0, '门初始为空且容量为传入值');
  ok(gate.shouldLog('alice', 'root/a') === true, '同 key 窗口内首次允许');
  ok(gate.shouldLog('alice', 'root/a') === false, '同 key 窗口内再次调用被抑制');
  ok(gate.size() === 1, '被抑制的重复 key 不新增条目');
  now += 60001;
  ok(gate.shouldLog('alice', 'root/a') === true, '超过 gap 后同 key 再次允许');
  ok(gate.shouldLog('bob', 'root/b') === true && gate.shouldLog('carol', 'root/c') === true, '填满 maxEntries');
  ok(gate.size() === 3, '填满后大小等于 maxEntries', gate.size());
  ok(gate.shouldLog('alice', 'root/a') === false, '窗口内命中未过期 key 被抑制');
  ok(gate.shouldLog('dave', 'root/d') === true, '满容量插入新 key 仍允许记录');
  ok(gate.size() === 3, '满容量插入后大小保持 maxEntries', gate.size());
  ok(gate.shouldLog('bob', 'root/b') === true, '最旧 key 被淘汰后可再次记录');
  ok(gate.size() === 3, '淘汰插入后大小仍保持 maxEntries', gate.size());
  ok(gate.shouldLog('alice', 'root/a') === false, '最近触达的 key 按 LRU 保留在表中');
  ok(gate.shouldLog('carol', 'root/c') === true, '再次被淘汰的旧 key 可重新记录');
  ok(gate.size() === 3, '多次淘汰后大小仍保持 maxEntries', gate.size());
}
{
  let t = 11000000;
  const gate = createDenyLogGate({ maxEntries: 4, now: () => t });
  ok(gate.shouldLog('a', 'b') === true, '默认 gap 首次记录');
  t += 59999;
  ok(gate.shouldLog('a', 'b') === false, '默认 gap 内不重复');
  t += 1;
  ok(gate.shouldLog('a', 'b') === true, '满 60000ms 后再次允许');
}
{
  let t = 7000000;
  const gate = createDenyLogGate({ gapMs: 60000, now: () => t });
  ok(gate.maxEntries === 4096, '默认容量为 4096');
  for (let i = 0; i < 5000; i++) gate.shouldLog('u' + i, 'root/f' + i);
  ok(gate.size() === 4096, '连续 5000 个新 key 后大小保持 4096', gate.size());
  ok(gate.size() <= gate.maxEntries, '大量新 key 后大小不超过上限');
  ok(gate.shouldLog('u4999', 'root/f4999') === false, '最新插入的 key 仍在窗口内');
  ok(gate.shouldLog('u0', 'root/f0') === true, '最旧的 key 已被淘汰');
  ok(gate.size() === 4096, '淘汰重插后大小保持 4096', gate.size());
}
{
  let t = 9000000;
  const gate = createDenyLogGate({ maxEntries: 16, gapMs: 60000, now: () => t });
  const longU = 'u'.repeat(100000);
  const longR = 'r'.repeat(100000);
  const k = gate.keyOf(longU, longR);
  ok(k.length === 64 + 1 + 240, '超长 user/rel 的 key 长度固定为 64+1+240', k.length);
  ok(k === longU.slice(0, 64) + '\u0000' + longR.slice(0, 240), 'key 由 user 前 64 字符与 rel 前 240 字符拼接');
  ok(gate.shouldLog(longU, longR) === true, '超长 key 首次允许');
  ok(gate.shouldLog(longU + 'suffix', longR + 'suffix') === false, '同前缀超长值共享节流');
  ok(gate.size() === 1, '截断后同前缀只占一条', gate.size());
  ok(gate.shouldLog('v'.repeat(100000), longR) === true, '不同前缀超长 user 不共享节流');
  ok(gate.size() === 2, '不同前缀各占一条', gate.size());
  ok(gate.keyOf(null, 'x') === gate.keyOf(undefined, 'x'), 'null 与 undefined user 归一为本机');
  ok(gate.keyOf(null, '').length === '(本机)'.length + 1, 'rel 为空时 key 仍由 user 段与分隔符组成');
}

console.log('\n== 2. 挑战表硬上限 ==');
{
  const store = createSessionStore({
    now: () => Date.now(), timers: false,
    ipOf: () => '127.0.0.1', uaOf: () => 'ua', cookieOf: () => '', findUser: () => null,
    roleOf: () => null, isAdminRole: () => false, keyEpochOf: () => 'k',
    adminCfg: () => ({ remoteEnabled: true, idleMinutes: 10, maxMinutes: 120, sessTtl: true }),
    audit: () => {}, log: () => {}, diag: () => {},
  });
  const exp = Date.now() + 60000;
  let accepted = 0;
  for (let i = 0; i < 1000; i++) if (store.addChallenge('n' + i, { expires: exp })) accepted++;
  ok(accepted === 1000, '前 1000 条全部写入', accepted);
  ok(store.addChallenge('n-over', { expires: exp }) === false, '第 1001 条返回 false');
  ok(store.getChallenge('n-over') === undefined, '被拒绝的挑战不存在');
  ok(!!store.getChallenge('n0') && !!store.getChallenge('n999'), '已有挑战仍可取用');
  ok(store.addChallenge('n0', { expires: exp }) === true, '覆盖已有 snonce 不算新增');
  store.deleteChallenge('n1');
  ok(store.addChallenge('n-ok', { expires: exp }) === true, '删除一条后可再写入');
}

console.log('\n== 3. HTTP 方法矩阵 / 纯读 / 能力声明 ==');
const dir = path.join(tmp, 'inst');
const dataDir = path.join(dir, 'data');
const cacheDir = path.join(dir, 'cache');
const oldDir = path.join(dir, 'oldcache');
const rootDir = path.join(dir, 'root');
for (const d of [dataDir, cacheDir, oldDir, path.join(dir, 'localappdata'), rootDir]) fs.mkdirSync(d, { recursive: true });
for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(rootDir, 'long-file-name-for-list-cache-budget-' + i + '.txt'), 'x');
for (let i = 0; i < 20; i++) {
  const sd = path.join(rootDir, 'd' + i);
  fs.mkdirSync(sd, { recursive: true });
  fs.writeFileSync(path.join(sd, 'a.txt'), 'a');
  fs.writeFileSync(path.join(sd, 'b.txt'), 'b');
}
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [{ name: 'root', path: rootDir }], overrides: {} }));
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({ prevDir: oldDir }));
const port = 8902;
const outFile = path.join(dir, 'server.out.log');
const outFd = fs.openSync(outFile, 'a');
const errFd = fs.openSync(path.join(dir, 'server.err.log'), 'a');
const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env: Object.assign({}, process.env, {
    PORT: String(port), HOST: '127.0.0.1', LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
    LANSHELF_LOG_DIR: dir, LOCALAPPDATA: path.join(dir, 'localappdata'), BROWSE_ROOT: path.join(dir, 'root'),
    SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', LIST_CACHE_MAX_BYTES: '2048', LIST_CACHE_ENTRY_MAX_BYTES: '1536',
    LIST_CACHE_TTL_MS: 'not-a-number', LIST_CACHE_MAX: 'NaN',
    LANSHELF_TLS_PFX: 'C:\\not-a-real-cert.pfx', LANSHELF_TLS_CERT: 'C:\\not-a-real-cert.pem',
  }),
  stdio: ['ignore', outFd, errFd],
});
fs.closeSync(outFd); fs.closeSync(errFd);
let exited = false;
child.on('exit', () => { exited = true; });
function req(method, pathname, body, extraHeaders) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const hs = Object.assign({ Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' }, extraHeaders || {});
  if (payload) { hs['Content-Type'] = 'application/json'; hs['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers: hs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null, headers: {} }));
    if (payload) r.write(payload);
    r.end();
  });
}
async function waitUp(ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !exited) {
    const r = await req('GET', '/api/stats');
    if (r.status === 200) return true;
    await sleep(150);
  }
  return false;
}
const outText = () => { try { return fs.readFileSync(outFile, 'utf8'); } catch { return ''; } };

try {
  ok(await waitUp(), '实例启动');
  const matrix = [
    ['/api/thumbcache', ['GET', 'HEAD', 'POST'], ['PUT', 'PATCH', 'DELETE', 'OPTIONS']],
    ['/api/play/status?rel=x', ['GET', 'HEAD'], ['POST', 'PUT', 'DELETE']],
    ['/api/play/start?rel=x', ['POST'], ['GET', 'PUT', 'DELETE']],
    ['/api/play/plan?rel=x', ['GET', 'HEAD'], ['POST', 'PUT', 'DELETE']],
    ['/api/admin/config', ['GET', 'HEAD'], ['PUT', 'PATCH', 'DELETE']],
    ['/api/admin/audit', ['GET', 'HEAD'], ['POST', 'PUT', 'PATCH', 'OPTIONS']],
    ['/api/admin/sessions', ['GET', 'HEAD'], ['POST', 'PUT', 'PATCH', 'DELETE']],
  ];
  for (const [url, allowed, denied] of matrix) {
    for (const m of allowed) {
      const r = await req(m, url);
      ok(r.status !== 405, `${m} ${url} 允许 (status ${r.status})`, r.text.slice(0, 120));
    }
    for (const m of denied) {
      const r = await req(m, url);
      const allow = String(r.headers.allow || '');
      const need = (url.startsWith('/api/thumbcache') || url.startsWith('/api/admin/config')) ? 'GET, HEAD, POST'
        : (url.startsWith('/api/play/start') ? 'POST'
          : (url.startsWith('/api/admin/audit') ? 'GET, HEAD, DELETE' : 'GET, HEAD'));
      ok(r.status === 405 && allow === need && r.json && r.json.error, `${m} ${url} -> 405 Allow: ${need}`, `${r.status} allow=${allow} body=${r.text.slice(0, 80)}`);
    }
  }

  const cfgFile = path.join(dataDir, 'thumbs.json');
  const before = fs.readFileSync(cfgFile);
  const stBefore = fs.statSync(cfgFile).mtimeMs;
  const g1 = await req('GET', '/api/thumbcache');
  const g2 = await req('HEAD', '/api/thumbcache');
  ok(g1.status === 200 && g1.json && g1.json.prevFiles === 0 && g1.json.prevEmpty === true, 'GET 返回空旧位置 prevEmpty=true', g1.text.slice(0, 200));
  ok(g2.status === 200, 'HEAD /api/thumbcache 200', g2.status);
  ok(fs.readFileSync(cfgFile).equals(before) && fs.statSync(cfgFile).mtimeMs === stBefore, 'GET/HEAD 后 thumbs.json 字节与 mtime 不变');
  ok(!/旧位置已空/.test(outText()), 'GET/HEAD 不写"旧位置已空"日志');
  const pc = await req('POST', '/api/thumbcache', { action: 'prevClear' });
  ok(pc.status === 200, 'POST prevClear 显式清理成功', pc.text.slice(0, 160));
  const after = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  ok(!after.prevDir, 'POST prevClear 后 prevDir 已清');

  const ac = await req('GET', '/api/admin/config');
  ok(ac.status === 200 && ac.json && !Object.prototype.hasOwnProperty.call(ac.json, 'tls'), 'GET /api/admin/config 无 tls 键 (环境变量设置时)', ac.text.slice(0, 160));
  ok(ac.json && typeof ac.json.remoteEnabled === 'boolean', '配置响应仍含原有字段');
  /* Q-08: 管理员配置并发保存必须基于锁内最新值合并, 不同字段不能互相覆盖. */
  const [sv1, sv2] = await Promise.all([
    req('POST', '/api/admin/config', { idleMinutes: 31 }),
    req('POST', '/api/admin/config', { maxMinutes: 45 }),
  ]);
  ok(sv1.status === 200 && sv2.status === 200, '两个并发管理员配置保存均 200', `${sv1.status}/${sv2.status} ${sv1.text.slice(0, 80)} ${sv2.text.slice(0, 80)}`);
  const ac2 = await req('GET', '/api/admin/config');
  ok(ac2.status === 200 && ac2.json && ac2.json.idleMinutes === 31 && ac2.json.maxMinutes === 45,
    '并发保存不同字段均保留 (idleMinutes=31 且 maxMinutes=45)', JSON.stringify(ac2.json && { idle: ac2.json.idleMinutes, max: ac2.json.maxMinutes }));
  const badSave = await req('POST', '/api/admin/config', { permTarget: 'no-such-admin', perms: { log: true } });
  ok(badSave.status === 400 && badSave.json && badSave.json.error === '没有这个账号', '锁内校验失败返回 400 原错误', badSave.text.slice(0, 120));
  const sv3 = await req('POST', '/api/admin/config', { idleMinutes: 32 });
  ok(sv3.status === 200 && sv3.json && sv3.json.idleMinutes === 32 && sv3.json.maxMinutes === 45,
    '校验失败不阻塞后续保存且保留其他字段', sv3.text.slice(0, 120));
  /* Q-10: 可观测性字段必须是真实数值/对象, 不是占位常量. */
  const stt = await req('GET', '/api/stats');
  ok(stt.status === 200 && stt.json && stt.json.memory && stt.json.memory.heapUsedMB > 0 && stt.json.memory.rssMB > 0,
    '/api/stats 暴露真实 memory 指标 (heapUsedMB/rssMB)', JSON.stringify(stt.json && stt.json.memory));
  ok(stt.json && stt.json.eventLoop && (stt.json.eventLoop.p50Ms === null || typeof stt.json.eventLoop.p50Ms === 'number')
    && (stt.json.eventLoop.maxMs === null || typeof stt.json.eventLoop.maxMs === 'number'),
    '/api/stats 暴露 eventLoop 延迟指标', JSON.stringify(stt.json && stt.json.eventLoop));
  ok(stt.json && stt.json.cacheBytes && typeof stt.json.cacheBytes.listCache === 'number' && stt.json.cacheBytes.listCache >= 0,
    '/api/stats 暴露列表缓存字节记账', JSON.stringify(stt.json && stt.json.cacheBytes));
  ok(stt.json && stt.json.search && typeof stt.json.search.entries === 'number' && typeof stt.json.search.loaded === 'boolean',
    '/api/stats 暴露搜索索引条目与载入状态', JSON.stringify(stt.json && stt.json.search));
  ok(stt.json && stt.json.limits && stt.json.limits.listCacheEntries === 200, 'D-12: 非法 LIST_CACHE_MAX 环境值回退默认上限 200 (不产生 NaN)', JSON.stringify(stt.json && stt.json.limits));
  ok(stt.json && stt.json.cacheBytes && stt.json.cacheBytes.listCacheMax === 2048 && stt.json.cacheBytes.listCacheEntryMax === 1536
    && stt.json.limits && stt.json.limits.listCacheBytes === 2048 && stt.json.limits.listCacheEntryBytes === 1536,
    '/api/stats 暴露列表缓存字节预算与单条上限 (环境覆盖)', JSON.stringify({ bytes: stt.json && stt.json.cacheBytes, limits: stt.json && stt.json.limits }));
  /* Q-10: 超过单条上限的大目录响应不写缓存; 小目录写入后按总字节预算淘汰最老条目. */
  const bigList = await req('GET', '/api/list?dir=root');
  const stBig = (await req('GET', '/api/stats')).json;
  ok(bigList.status === 200 && stBig && stBig.cacheBytes.listCacheSkipped >= 1 && stBig.cacheBytes.listCache === 0,
    '超过单条字节上限的列表响应正常返回但不进缓存 (skipped+1)', JSON.stringify(stBig && stBig.cacheBytes));
  const bigEtag = String(bigList.headers.etag || '');
  const etagRe = /^W\/"list2-[0-9a-f]{32}"$/;
  ok(etagRe.test(bigEtag), '超过单条字节上限而未写缓存的列表响应仍带内容哈希 ETag', bigEtag);
  const bigAgain = await req('GET', '/api/list?dir=root', undefined, { 'If-None-Match': bigEtag });
  ok(bigAgain.status === 304 && bigAgain.text === '' && bigAgain.headers.etag === bigEtag,
    '未写缓存的列表凭同一内容 ETag 条件请求返回 304', `${bigAgain.status} etag=${bigAgain.headers.etag}`);
  for (let i = 0; i < 20; i++) await req('GET', '/api/list?dir=' + encodeURIComponent('root/d' + i));
  const stSmall = (await req('GET', '/api/stats')).json;
  ok(stSmall && stSmall.cacheBytes.listCache > 0 && stSmall.cacheBytes.listCache <= 2048,
    '小目录列表缓存总字节受 LIST_CACHE_MAX_BYTES 约束', JSON.stringify(stSmall && stSmall.cacheBytes));
  ok(stSmall && stSmall.caches.listCache > 0 && stSmall.caches.listCache < 20,
    '总字节预算触发淘汰 (20 个不同目录未全部常驻)', JSON.stringify(stSmall && { entries: stSmall.caches.listCache, bytes: stSmall.cacheBytes.listCache }));
  const again = await req('GET', '/api/list?dir=' + encodeURIComponent('root/d19'));
  const stHit = (await req('GET', '/api/stats')).json;
  ok(again.status === 200 && stHit && stHit.cacheBytes.listCacheHits >= 1 && stHit.cacheBytes.listCacheMisses >= 1,
    '列表缓存命中/未命中计数真实累加', JSON.stringify({ hit: again.status, h: stHit && stHit.cacheBytes.listCacheHits, m: stHit && stHit.cacheBytes.listCacheMisses }));

  const roLog = outText();
  const gs = await req('GET', '/api/play/status?rel=missing.mkv&retry=1');
  ok(gs.status === 404, 'GET /api/play/status 路由可达(不存在文件 404)', gs.status);
  const ps = await req('POST', '/api/play/start', {});
  ok(ps.status === 404 || ps.status === 400, 'POST /api/play/start 路由可达(缺文件 400/404)', ps.status);
  ok(!/开始后台转封装/.test(outText().slice(roLog.length)), '只读/缺文件请求未启动转封装任务');
} finally {
  if (!exited) { try { await req('POST', '/api/shutdown', {}); } catch {} await sleep(1200); }
  if (!exited) { try { child.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
console.log(`\nq08methods: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
