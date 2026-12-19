#!/usr/bin/env node
/* Q-03 配置原子更新专项回归.
   覆盖: 更新器串行化与失败不提交, 真实 HTTP 并发 setDir+cap / prevClear+video 字段保留,
   thumbs.json 写盘故障注入 (500 且内存/磁盘一致), 恢复后可继续保存. 全程临时目录. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q03atomiccfg.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.Q03PORT || 8897);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

console.log('\n== 1. 更新器模块: 串行合并与失败不提交 ==');
try {
  const { createConfigUpdater } = require('../src/config-update.js');
  let state = { a: 1, b: 1 };
  let active = 0, maxActive = 0, failNext = false;
  const norm = (x) => JSON.parse(JSON.stringify(x || {}));
  const up = createConfigUpdater({
    label: 'unit',
    getCurrent: () => state,
    normalize: norm,
    persist: async (next) => { await sleep(30); if (failNext) throw new Error('injected'); },
    commit: (next) => { state = next; },
    log: () => {},
  });
  const wrapped = (fn) => up.update((d) => { active++; maxActive = Math.max(maxActive, active); try { fn(d); } finally { active--; } });
  await Promise.all([wrapped((d) => { d.a = 2; }), wrapped((d) => { d.b = 3; })]);
  ok(state.a === 2 && state.b === 3, '并发两个字段更新最终都保留', JSON.stringify(state));
  ok(maxActive === 1, '同一配置文件更新器同时最多一个执行者', maxActive);
  failNext = true;
  let failed = false;
  try { await up.update((d) => { d.a = 9; }); } catch { failed = true; }
  ok(failed && state.a === 2 && state.b === 3, '持久化失败不提交内存', JSON.stringify(state));
  failNext = false;
  await up.update((d) => { d.b = 4; });
  ok(state.a === 2 && state.b === 4, '失败后下一次更新仍可继续', JSON.stringify(state));
} catch (e) { ok(false, '更新器模块测试', e && e.message); }

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q03-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache', 'newcache');
const oldCacheDir = path.join(tmpRoot, 'oldcache');
const newDir = path.join(tmpRoot, 'q03newdir');
const logDir = path.join(tmpRoot, 'logs');
const localDir = path.join(tmpRoot, 'localappdata');
for (const d of [dataDir, cacheDir, path.join(oldCacheDir, 'ab'), logDir, localDir]) fs.mkdirSync(d, { recursive: true });
const cacheFile = path.join(oldCacheDir, 'ab', 'a'.repeat(40) + '.jpg');
fs.writeFileSync(cacheFile, Buffer.alloc(4096, 7));
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [], overrides: {} }));
fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({
  dir: cacheDir, prevDir: oldCacheDir, videoSecond: 4, capMode: 'unlimited', capFixed: 20,
}, null, 2));
const failFile = path.join(tmpRoot, 'fail-thumbs');
const preload = path.join(tmpRoot, 'preload-q03.cjs');
fs.writeFileSync(preload, [
  "const fs = require('fs');",
  "const fsp = require('fs/promises');",
  "const delay = (ms) => new Promise((r) => setTimeout(r, ms));",
  "const om = fsp.mkdir;",
  "fsp.mkdir = async function (p, ...rest) { const r = await om.call(fsp, p, ...rest); if (String(p).includes('q03newdir')) await delay(700); return r; };",
  "const orm = fsp.rm;",
  "fsp.rm = async function (p, ...rest) { if (String(p).includes('oldcache')) await delay(700); return orm.call(fsp, p, ...rest); };",
  "const oren = fs.renameSync;",
  "fs.renameSync = function (from, to) { if (String(to).endsWith('thumbs.json') && process.env.Q03_FAIL_FILE && fs.existsSync(process.env.Q03_FAIL_FILE)) { const e = new Error('injected write failure'); e.code = 'EIO'; throw e; } return oren.call(fs, from, to); };",
  "",
].join('\n'), 'utf8');
const HOST = `127.0.0.1:${PORT}`;
const H = { Host: HOST, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };
function post(pathname, body) {
  const data = Buffer.from(JSON.stringify(body), 'utf8');
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method: 'POST', headers: Object.assign({}, H, { 'Content-Length': data.length }) }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json, text }); });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    r.write(data); r.end();
  });
}
function get(pathname) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method: 'GET', headers: H }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json, text }); });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    r.end();
  });
}

let server = null;
try {
  const outFd = fs.openSync(path.join(logDir, 'server.out.log'), 'a');
  const errFd = fs.openSync(path.join(logDir, 'server.err.log'), 'a');
  server = spawn(process.execPath, ['--require', preload, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1', LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: logDir, LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      Q03_FAIL_FILE: failFile,
    }),
    stdio: ['ignore', outFd, errFd],
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(250);
    try { const r = await get('/api/thumbcache'); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('测试服务没起来');

  console.log('\n== 2. 真实 HTTP 并发: setDir 与 cap ==');
  const pSet = post('/api/thumbcache', { action: 'setDir', dir: newDir });
  await sleep(120);
  const pCap = post('/api/thumbcache', { action: 'cap', capMode: 'manual', capFixed: 7, capCeil: 33, capRatio: 17 });
  const [rSet, rCap] = await Promise.all([pSet, pCap]);
  ok(rSet.status === 200 && rSet.json && rSet.json.dir === newDir, 'setDir 返回 200', rSet.status + ':' + rSet.text.slice(0, 120));
  ok(rCap.status === 200 && rCap.json && rCap.json.capMode === 'manual' && rCap.json.capFixed === 7, 'cap 返回 200 且生效', rCap.status + ':' + rCap.text.slice(0, 160));
  let cfg = await get('/api/thumbcache');
  ok(cfg.status === 200 && cfg.json.dir === newDir, '最终 dir 保留 setDir 的值', cfg.json && cfg.json.dir);
  ok(cfg.json.capMode === 'manual' && cfg.json.capFixed === 7 && cfg.json.capCeil === 33 && cfg.json.capRatio === 17,
    '最终 cap 四个字段保留并发写入的值 (未被 setDir 旧快照覆盖)', JSON.stringify({ m: cfg.json.capMode, f: cfg.json.capFixed, c: cfg.json.capCeil, r: cfg.json.capRatio }));
  const disk1 = JSON.parse(fs.readFileSync(path.join(dataDir, 'thumbs.json'), 'utf8'));
  ok(disk1.dir === newDir && disk1.capMode === 'manual' && disk1.capFixed === 7, '磁盘 thumbs.json 与内存一致', JSON.stringify({ dir: disk1.dir, cap: disk1.capMode, fixed: disk1.capFixed }));

  console.log('\n== 3. 真实 HTTP 并发: prevClear 与 video ==');
  // 此时 prevDir 由 setDir 记录为原 cacheDir, 把它改为指向 oldCacheDir 以便清理延迟夹具.
  // 直接通过一次 setDir 回切产生合法 prevDir 更贴近真实路径:
  // 先把当前缓存目录设为 oldCacheDir 的兄弟? 为简化, 直接写盘并在下一次读取前重置服务.
  if (server) { try { server.kill(); } catch {} }
  await sleep(300);
  fs.writeFileSync(path.join(dataDir, 'thumbs.json'), JSON.stringify({
    dir: cacheDir, prevDir: oldCacheDir, videoSecond: 4, capMode: 'unlimited', capFixed: 20,
  }, null, 2));
  server = spawn(process.execPath, ['--require', preload, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1', LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: logDir, LOCALAPPDATA: localDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      Q03_FAIL_FILE: failFile,
    }),
    stdio: 'ignore',
  });
  up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(250);
    try { const r = await get('/api/thumbcache'); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('第二实例没起来');
  const pClear = post('/api/thumbcache', { action: 'prevClear' });
  await sleep(120);
  const pVideo = post('/api/thumbcache', { action: 'video', seconds: 9 });
  const [rClear, rVideo] = await Promise.all([pClear, pVideo]);
  ok(rClear.status === 200 && rClear.json && rClear.json.removed >= 1, 'prevClear 返回 200 且删除了旧缓存文件', rClear.status + ':' + rClear.text.slice(0, 140));
  ok(rVideo.status === 200 && rVideo.json && rVideo.json.videoSecond === 9, 'video 返回 200 且保存 9 秒', rVideo.status + ':' + rVideo.text.slice(0, 140));
  cfg = await get('/api/thumbcache');
  ok(cfg.status === 200 && cfg.json.videoSecond === 9, '最终 videoSecond 保留 9 (未被 prevClear 旧快照覆盖)', cfg.json && cfg.json.videoSecond);
  ok(cfg.json.prevDir === '' || cfg.json.prevDir === undefined, '最终 prevDir 已清空', cfg.json && cfg.json.prevDir);

  console.log('\n== 4. 写盘故障注入: 500 且内存/磁盘保持旧值 ==');
  const beforeFail = await get('/api/thumbcache');
  const beforeCap = beforeFail.json.capFixed;
  fs.writeFileSync(failFile, '1');
  const rFail = await post('/api/thumbcache', { action: 'cap', capMode: 'manual', capFixed: 55 });
  ok(rFail.status === 500, '写盘失败返回 500', rFail.status + ':' + rFail.text.slice(0, 160));
  const afterFail = await get('/api/thumbcache');
  ok(afterFail.status === 200 && afterFail.json.capFixed === beforeCap, '写失败后内存保持旧值', afterFail.json && afterFail.json.capFixed + ' vs ' + beforeCap);
  const diskFail = JSON.parse(fs.readFileSync(path.join(dataDir, 'thumbs.json'), 'utf8'));
  ok(diskFail.capFixed === beforeCap, '写失败后磁盘保持旧值', diskFail.capFixed);
  fs.rmSync(failFile, { force: true });
  const rRetry = await post('/api/thumbcache', { action: 'cap', capMode: 'manual', capFixed: 55 });
  ok(rRetry.status === 200 && rRetry.json.capFixed === 55, '故障解除后可继续保存', rRetry.status + ':' + rRetry.text.slice(0, 120));
  const afterRetry = await get('/api/thumbcache');
  ok(afterRetry.json.capFixed === 55 && afterRetry.json.videoSecond === 9, '重试后内存同时保留 cap 与 videoSecond', JSON.stringify({ cap: afterRetry.json.capFixed, v: afterRetry.json.videoSecond }));
  const diskRetry = JSON.parse(fs.readFileSync(path.join(dataDir, 'thumbs.json'), 'utf8'));
  ok(diskRetry.capFixed === 55 && diskRetry.videoSecond === 9, '重试后磁盘与内存一致', JSON.stringify({ cap: diskRetry.capFixed, v: diskRetry.videoSecond }));

  console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
process.exit(fail ? 1 : 0);
