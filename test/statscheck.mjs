/* /api/stats 与请求计数体检 (2026-12-15 建).

   钉住 2026-12-15 的改动 (见 test/定案-优雅关闭与健康检查-2026-12-15.md 第 1 步):
   1  GET /api/stats 通过管理员通道 (本机同源页面 / 托盘令牌) 回 200, 字段齐:
      uptime / rss / reqTotal / requestsPerMin / caches / syncClients / playQueue / diskFree;
   2  授权: 不带任何凭据 -> 401 (admin-required), 错令牌 -> 401; 本机 127.0.0.1 也一样
      -- 现状是 requireAdmin, 不是匿名可读;
   3  计数: 请求一个接口后 reqTotal 与 requestsPerMin[路径] 都上涨;
      带不同 query (?sec=1 / ?sec=2) 的同一路径归并成一个 key -- 计数 map 不随 query 涨;
   4  有界: 任意不存在的 /api/xxx 路径都并进 (其他), 不会在 requestsPerMin 里出现任意外来 key;
   5  caches: 调一次 /api/list 后 listCache >= 1 (统计的是真 Map.size, 不是写死的 0);
   6  syncClients: 连上 /api/sync/events 后为 1, 断开后回到 0;
   7  方法: POST /api/stats -> 405.

   ⚠ 自起实例 + 临时数据/缓存/令牌目录, 不碰 8787, 不写 logs/.
   用法: node test/statscheck.mjs   (STPORT 可覆盖)                              */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'statscheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.STPORT || 8803);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-statscheck-'));
const LAPPDATA = path.join(tmp, 'lapp');
const TOKEN_FILE = path.join(LAPPDATA, 'LanShelf', 'local.token');

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};

function req(method, pathname, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}
// 本机页面通道: Host 是回环且 Sec-Fetch-Site: same-origin (与真实浏览器设置页一致)
const page = { Host: `127.0.0.1:${PORT}`, 'Sec-Fetch-Site': 'same-origin' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env,
    PORT: String(PORT),
    LOCALAPPDATA: LAPPDATA,
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
    BROWSE_ROOT: tmp,
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });
const stop = () => { try { child.kill(); } catch {} };
const tok = () => { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch { return ''; } };

try {
  let up = false;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try { await req('GET', '/favicon.svg', page); up = true; break; } catch {}
  }
  if (!up) throw new Error('服务没起来(15s). 输出:\n' + serverOut);

  /* ---------- 1. 形状与字段 ---------- */
  console.log('\n形状');
  const r1 = await req('GET', '/api/stats', page);
  ok(r1.status === 200, '本机同源页面通道 GET /api/stats -> 200', r1.status);
  const j = r1.json || {};
  ok(typeof j.uptime === 'number' && j.uptime >= 0, 'uptime 是非负整数秒', j.uptime);
  ok(typeof j.rss === 'number' && j.rss > 0, 'rss 是正数 (MB)', j.rss);
  ok(typeof j.reqTotal === 'number' && j.reqTotal >= 1, 'reqTotal >= 1', j.reqTotal);
  ok(j.requestsPerMin && typeof j.requestsPerMin === 'object', 'requestsPerMin 是对象');
  ok(j.caches && typeof j.caches === 'object', 'caches 是对象');
  ok(j.caches && typeof j.caches.listCache === 'number' && typeof j.caches.staticCache === 'number'
    && typeof j.caches.derivedDoc === 'number', 'caches 含 listCache / staticCache / derivedDoc 数值');
  ok(j.syncClients === 0, '未连 SSE 时 syncClients 为 0', j.syncClients);
  ok(j.playQueue && typeof j.playQueue.queued === 'number' && typeof j.playQueue.active === 'number'
    && Object.keys(j.playQueue).join(',') === 'queued,active', 'playQueue 是 { queued, active }', JSON.stringify(j.playQueue));
  ok(Object.prototype.hasOwnProperty.call(j, 'diskFree'), 'diskFree 字段存在 (可为 null)');
  ok(!JSON.stringify(j).includes('\\\\') && !JSON.stringify(j).includes(tmp), '不含服务器路径或临时目录名');

  /* ---------- 2. 授权 ---------- */
  console.log('\n授权');
  const no = await req('GET', '/api/stats');
  ok((no.status === 401 || no.status === 403) && (!no.json || !('rss' in no.json)), '无来源头无凭据 -> 401/403 且不返回统计',
    no.status + ' ' + (no.json && no.json.code));
  const bad = await req('GET', '/api/stats', { 'x-local-token': 'not-the-token' });
  ok((bad.status === 401 || bad.status === 403) && (!bad.json || !('rss' in bad.json)), '错令牌无来源 -> 401/403 且不返回统计',
    bad.status + ' ' + (bad.json && bad.json.code));
  ok(tok().length >= 32, '临时本地令牌已生成');
  const good = await req('GET', '/api/stats', { 'x-local-token': tok() });
  ok(good.status === 200, '正确托盘令牌 -> 200', good.status);

  /* ---------- 3. 计数与归并 ---------- */
  console.log('\n计数');
  const before = (await req('GET', '/api/stats', page)).json;
  await req('GET', '/favicon.svg', page);
  await req('GET', '/api/log?src=out&sec=stream', page);
  await req('GET', '/api/log?src=err&sec=stream', page);
  await req('GET', '/api/log?sec=other', page);
  const mid = (await req('GET', '/api/stats', page)).json;
  ok(mid.reqTotal >= before.reqTotal + 4, 'reqTotal 随请求上涨', before.reqTotal + ' -> ' + mid.reqTotal);
  const kLog = '/api/log';
  ok((mid.requestsPerMin[kLog] || 0) >= (before.requestsPerMin[kLog] || 0) + 3, '/api/log 的计数 +3', mid.requestsPerMin[kLog]);
  ok(!Object.keys(mid.requestsPerMin).some((k) => k.includes('?')), 'requestsPerMin 的 key 不含 query');
  ok((mid.requestsPerMin['/favicon.svg'] || 0) >= (before.requestsPerMin['/favicon.svg'] || 0) + 1, '静态资源 /favicon.svg 也计数',
    mid.requestsPerMin['/favicon.svg']);
  ok((mid.requestsPerMin['/api/stats'] || 0) >= 1, '/api/stats 自身也计数', mid.requestsPerMin['/api/stats']);

  /* ---------- 4. 有界: 任意路径归并 ---------- */
  console.log('\n有界');
  /* 随机段必须以数字结尾: 服务端白名单正则 ^/api/[a-z]+(?:/[a-z]+)?$ 只匹配纯字母段,
     纯字母随机串会偶发命中而单独成 key; 结尾固定加 9 让未知路径必然落入 (其他). */
  const odd = ['/api/zz' + Math.random().toString(36).slice(2) + '9/etc', '/api/x' + Math.random().toString(36).slice(2) + '9',
    '/nope-' + Math.random().toString(36).slice(2)];
  for (const o of odd) await req('GET', o);
  const aft = (await req('GET', '/api/stats', page)).json;
  const keys = Object.keys(aft.requestsPerMin);
  ok(odd.every((o) => !keys.includes(o)), '不存在的随机路径不进 requestsPerMin 的 key');
  ok((aft.requestsPerMin['(其他)'] || 0) >= 3, '随机路径并进 (其他)', aft.requestsPerMin['(其他)']);
  ok(keys.length <= 40, 'key 数量有界', keys.length);

  /* ---------- 5. caches 是真数字 ---------- */
  console.log('\ncaches');
  const b5 = (await req('GET', '/api/stats', page)).json;
  // 虚拟根 (?dir= 空) 不进 listCache (见 handle /api/list 的虚拟根早退分支);
  // 列一个真实目录 (BROWSE_ROOT 的根名就是临时目录的 basename) 才会写缓存.
  await req('GET', '/api/list?dir=' + encodeURIComponent(path.basename(tmp)) + '&kind=image', page);
  const a5 = (await req('GET', '/api/stats', page)).json;
  ok(a5.caches.listCache >= 1, '列一个真实目录后 listCache >= 1', a5.caches.listCache);
  await req('GET', '/app.css', { ...page, 'Accept-Encoding': 'gzip' });
  const a6 = (await req('GET', '/api/stats', page)).json;
  ok(a6.caches.staticCache >= 1, '取过 /app.css 后 staticCache >= 1', a6.caches.staticCache);
  ok(typeof b5.caches.coverCache === 'number' && a6.caches.coverCache >= 0, 'coverCache 是数值');

  /* ---------- 6. syncClients ---------- */
  console.log('\nsyncClients');
  const sse = await new Promise((resolve, reject) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, path: '/api/sync/events', headers: { 'x-local-token': tok() } }, (res) => {
      resolve({ res, q });
    });
    q.on('error', reject);
    q.end();
  });
  ok(sse.res.statusCode === 200, 'SSE 带令牌连上', sse.res.statusCode);
  await sleep(200);
  const s1 = (await req('GET', '/api/stats', { 'x-local-token': tok() })).json;
  ok(s1.syncClients === 1, '连上 SSE 后 syncClients 为 1', s1.syncClients);
  sse.q.destroy();
  let s2 = null;
  for (let i = 0; i < 20; i++) {
    await sleep(100);
    s2 = (await req('GET', '/api/stats', { 'x-local-token': tok() })).json;
    if (s2.syncClients === 0) break;
  }
  ok(s2 && s2.syncClients === 0, '断开 SSE 后 syncClients 回到 0', s2 && s2.syncClients);

  /* ---------- 7. 方法 ---------- */
  console.log('\n方法');
  const post = await req('POST', '/api/stats', { ...page, Origin: `http://127.0.0.1:${PORT}` }, '{}');
  ok(post.status === 405, 'POST /api/stats -> 405', post.status);
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + e.message);
} finally {
  stop();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\nstatscheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
