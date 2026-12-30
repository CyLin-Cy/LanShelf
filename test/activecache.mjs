/* T-20261230-15 (M-06 + M-07): 活跃读流保护清缓存与缓存清理.
   自起隔离临时实例 (随机端口, 临时 data/cache/logs/localappdata/media), 不碰真实 8787/配置/日志.
   场景: /file 经 serveRaw 读取一个体积足够大的 play 缓存文件并暂停消费 (活跃读流),
         POST /api/thumbcache action=clear scope=play 必须跳过该文件只清掉不活跃旧文件;
         读流结束后再次 clear, 该文件被删除; HEAD 请求不进入活跃读计数.
   用法: node test/activecache.mjs */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/activecache.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + ' -> ' + String(extra === undefined ? '' : extra).slice(0, 400)); }
};

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-activecache-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheRoot = path.join(tmpRoot, 'cache');
const logsDir = path.join(tmpRoot, 'logs');
const lapDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'media');
for (const d of [dataDir, cacheRoot, logsDir, lapDir, mediaDir]) fs.mkdirSync(d, { recursive: true });

const thumbCache = path.join(cacheRoot, '.thumbcache');
const playDir = path.join(thumbCache, 'play');
const H = (c) => c.repeat(40);
const activeFile = path.join(playDir, 'ab', H('a') + '.mp4');
const inactiveFile = path.join(playDir, 'cd', H('b') + '.mp4');
const headFile = path.join(playDir, 'ef', H('c') + '.mp4');
const BIG = 8 * 1024 * 1024;
for (const p of [activeFile, inactiveFile, headFile]) fs.mkdirSync(path.dirname(p), { recursive: true });
fs.writeFileSync(activeFile, Buffer.alloc(BIG, 0x41));
fs.writeFileSync(inactiveFile, Buffer.alloc(2048, 0x42));
fs.writeFileSync(headFile, Buffer.alloc(1024, 0x43));
/* 都改成旧文件, 排除 5 分钟 mtime 保护的影响 (clearCache 本身不看 mtime). */
const oldT = new Date(Date.now() - 3600 * 1000);
for (const p of [activeFile, inactiveFile, headFile]) fs.utimesSync(p, oldT, oldT);

/* roots: MEDIA 用于普通访问; CACHE 让 /file 可以经 resolvePath 读缓存文件以触发 serveRaw 活跃读计数. */
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MEDIA', path: mediaDir }, { name: 'CACHE', path: cacheRoot }], overrides: {},
}, null, 2), 'utf8');
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({ dir: thumbCache }), 'utf8');

let srv = null, port = 0, srvOut = '';
function cleanupTmp() {
  for (let i = 0; i < 8; i++) { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); return; } catch (_) { /* retry */ } }
}

function req(opt) {
  const o = Object.assign({ method: 'GET', path: '/', headers: {}, body: null }, opt);
  const payload = o.body === null ? null : Buffer.from(JSON.stringify(o.body), 'utf8');
  const headers = Object.assign({ Host: '127.0.0.1:' + port }, o.headers);
  if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: o.path, method: o.method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) r.write(payload);
    r.end();
  });
}

async function main() {
  port = await freePort();
  const HDR = { 'Sec-Fetch-Site': 'same-origin' };
  srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheRoot, LANSHELF_LOG_DIR: logsDir,
      LOCALAPPDATA: lapDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => { srvOut += d; });
  srv.stderr.on('data', (d) => { srvOut += d; });

  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { const r = await req({ path: '/api/config', headers: HDR }); up = r.status === 200; } catch (_) {}
  }
  ok(up, '实例: 隔离临时服务已启动 (随机端口 ' + port + ')', srvOut.slice(-400));
  if (!up) return;

  const clearPlay = () => req({ method: 'POST', path: '/api/thumbcache', headers: HDR, body: { action: 'clear', scope: 'play' } });
  const relActive = encodeURIComponent('CACHE/.thumbcache/play/ab/' + H('a') + '.mp4');

  /* 1. 发起活跃读流 (放慢消费: 暂停读取, 让服务端 pipe 背压, 流保持打开) */
  const heldRes = await new Promise((resolve, reject) => {
    const rq = http.request({ host: '127.0.0.1', port, path: '/file?rel=' + relActive, method: 'GET', headers: Object.assign({ Host: '127.0.0.1:' + port }, HDR) }, (res) => {
      res.pause();
      resolve({ rq, res });
    });
    rq.on('error', reject);
    rq.end();
  });
  ok(heldRes.res.statusCode === 200 && Number(heldRes.res.headers['content-length']) === BIG, '活跃读流: GET /file 200, Content-Length 为 8MB', heldRes.res.statusCode + ' ' + heldRes.res.headers['content-length']);
  await sleep(400);

  /* 2. HEAD 请求不进入活跃读计数; 活跃读流期间第一次清缓存: 只删 HEAD 文件与不活跃文件 (2 个), 活跃文件保留 */
  let r = await req({ method: 'HEAD', path: '/file?rel=' + encodeURIComponent('CACHE/.thumbcache/play/ef/' + H('c') + '.mp4'), headers: HDR });
  ok(r.status === 200 || r.status === 206, 'HEAD /file 缓存文件可达', r.status + ' ' + r.text.slice(0, 120));
  r = await clearPlay();
  ok(r.status === 200 && r.json && r.json.removed === 2 && r.json.removedPlay === 2 && fs.existsSync(activeFile) && !fs.existsSync(inactiveFile) && !fs.existsSync(headFile), 'M-06/M-07: 活跃读流期间 clear(play) 跳过活跃文件 (removed=2: HEAD 文件与不活跃文件), 活跃文件仍在', JSON.stringify({ status: r.status, removed: r.json && r.json.removed, exists: fs.existsSync(activeFile) }));

  /* 3. 再放一个不活跃旧文件, 观察此时清缓存只删它不删活跃文件 */
  const another = path.join(playDir, 'cd', H('d') + '.mp4');
  fs.mkdirSync(path.dirname(another), { recursive: true });
  fs.writeFileSync(another, Buffer.alloc(1024, 0x44));
  r = await clearPlay();
  ok(r.status === 200 && r.json && r.json.removed === 1 && fs.existsSync(activeFile) && !fs.existsSync(another), 'M-06: 活跃读流期间再清 -> 只删不活跃旧文件 (removed=1), 活跃文件保留', JSON.stringify({ removed: r.json && r.json.removed, removedPlay: r.json && r.json.removedPlay }));

  /* 5. 读流结束 (消费完全部响应), 等待 close 释放计数 */
  let got = 0;
  await new Promise((resolve, reject) => {
    heldRes.res.on('data', (c) => { got += c.length; });
    heldRes.res.on('end', resolve);
    heldRes.res.on('error', reject);
    heldRes.res.resume();
  });
  ok(got === BIG, '活跃读流: 完整读完 8MB 响应', got);
  await sleep(500);

  /* 6. 释放后再清缓存 -> 之前活跃的文件被删除 */
  r = await clearPlay();
  ok(r.status === 200 && r.json && r.json.removed === 1 && !fs.existsSync(activeFile), 'M-07: 读流关闭后再次 clear(play) 删除此前活跃的文件', JSON.stringify({ removed: r.json && r.json.removed, exists: fs.existsSync(activeFile), text: r.text.slice(0, 200) }));
}

try {
  await main();
} catch (e) {
  fail++;
  console.log('  XX  unexpected: ' + (e && e.stack || e));
} finally {
  if (srv) { try { srv.kill(); } catch (_) {} await sleep(400); }
  cleanupTmp();
}
console.log('\nactivecache: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
