/* P0 黑盒回归: 临时数据目录 + 真实 server.js 子进程.
 * 覆盖网页上限准入与清理, 写失败回滚, 内容会话撤销, 启动清理顺序, 自动清理并发合并.
 * 用法: node test/p0fix.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/p0fix.mjs)');
  process.exit(0);
}
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createCachePolicy } = require('../src/cache-policy.js');
const { createAutoClean } = require('../src/auto-clean.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'lanshelf-p0-' + process.pid + '-' + Date.now());
const MB = 1024 * 1024;
const GB = 1024 * MB;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 400) : '')); }
};
const kids = new Set();
const cleanup = new Set();
function lanIp() {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.2';
}

function fixture(name) {
  const dir = path.join(OUT, name);
  const data = path.join(dir, 'data');
  const cache = path.join(dir, 'cache');
  const logs = path.join(dir, 'logs');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(cache, { recursive: true });
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({
    folders: [{ name: '夹具', path: data }], overrides: {},
  }), 'utf8');
  return { dir, data, cache, logs };
}

function start(f, port, extra) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: String(port), LANSHELF_DATA: f.data, LANSHELF_CACHE: f.cache,
      LANSHELF_LOG_DIR: f.logs, LOCALAPPDATA: path.join(f.dir, 'local'), SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1', ...(extra || {}),
    },
  });
  const s = { child, port, out: '', base: `http://127.0.0.1:${port}`, read: (url, opt) => req(port, url, opt) };
  child.stdout.on('data', (d) => { s.out += d; });
  child.stderr.on('data', (d) => { s.out += d; });
  kids.add(child);
  child.on('exit', () => kids.delete(child));
  return s;
}
function req(port, url, opt) {
  const o = opt || {};
  const src = o.src || '127.0.0.1';
  const method = o.method || 'GET';
  const headers = { Host: o.host || `${src}:${port}`, ...(o.headers || {}) };
  if (src === '127.0.0.1' && !headers['sec-fetch-site'] && !headers['Sec-Fetch-Site']
      && !headers.origin && !headers.Origin && !headers.referer && !headers.Referer
      && !headers['x-local-token']) headers['sec-fetch-site'] = 'same-origin';
  for (const k of Object.keys(headers)) if (headers[k] === undefined || headers[k] === null) delete headers[k];
  let payload = null;
  if (o.body !== undefined) {
    payload = Buffer.from(JSON.stringify(o.body));
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = payload.length;
  }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: url, method, localAddress: src, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* html */ }
        resolve({ status: res.statusCode, headers: res.headers, json, text });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, headers: {}, text: '' }));
    if (payload) r.write(payload);
    r.end();
  });
}
async function waitUp(s) {
  for (let i = 0; i < 120; i++) {
    const r = await s.read('/api/config');
    if (r.status === 200) return true;
    if (s.child.exitCode !== null) return false;
    await sleep(100);
  }
  return false;
}
async function stop(s) {
  if (!s || s.child.exitCode !== null) return;
  const tokenFile = path.join(s.dirLocal, 'LanShelf', 'local.token');
  let token = '';
  try { token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch { /* 没有令牌 */ }
  if (token) await s.read('/api/shutdown', { method: 'POST', headers: { 'x-local-token': token } });
  for (let i = 0; i < 40 && s.child.exitCode === null; i++) await sleep(100);
  if (s.child.exitCode === null) s.child.kill();
  await Promise.race([new Promise((r) => s.child.once('exit', r)), sleep(1500)]);
}
async function launch(f, port, extra) {
  const s = start(f, port, extra);
  s.dirLocal = path.join(f.dir, 'local');
  s.f = f;
  ok(await waitUp(s), `实例 ${port} 启动`, s.out.slice(-500));
  return s;
}
function oldCache(p) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(MB, 0x62));
  const t = new Date(Date.now() - 3600 * 1000);
  fs.utimesSync(p, t, t);
}
function cacheFile(root, name) { return path.join(root, '.thumbcache', 'jpg', 'aa', name); }

/* ---------------- P0-1 网页上限 ---------------- */
async function p01() {
  console.log('\n== P0-1 网页上限进入准入和清理 ==');
  const f = fixture('p01');
  const s = await launch(f, 8961, {});
  try {
    const thumb = path.join(f.cache, '.thumbcache');
    const play = path.join(thumb, 'play', 'ab');
    const mp4 = (n) => path.join(play, n.repeat(40).slice(0, 40) + '.mp4');
    for (let i = 0; i < 6; i++) oldCache(mp4('abcdef'[i]));
    // 逻辑文件 1.2 GB; 准入拒绝时不会写入, 不产生真实视频负载.
    const src = path.join(f.data, 'need-remux.mkv');
    fs.closeSync(fs.openSync(src, 'w'));
    fs.truncateSync(src, Math.round(1.2 * GB));
    fs.utimesSync(src, new Date(Date.now() - 3600 * 1000), new Date(Date.now() - 3600 * 1000));
    const rel = encodeURIComponent('夹具/need-remux.mkv');
    let r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'manual', capFixed: 1 } });
    ok(r.status === 200 && r.json.capLimit === GB && r.json.capModeEffective === 'manual', '界面手动设为 1 GB 后上限生效', r.text);
    // disk margin may reject any request for a big file only if disk small; 6MB is safe.
    r = await s.read('/api/play/start?rel=' + rel + '&retry=1', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' } });
    ok(r.status === 200 && r.json.refused === true && r.json.refuseReason === 'cap', '界面 1GB 上限无环境变量时仍拒绝 1MB 需求 + 6MB 现存缓存', r.text.slice(0, 300));
    ok(fs.readdirSync(play).length === 6, 'cap 拒绝不删除任何缓存', fs.readdirSync(play).join(','));
    // 自动上限 8 GB 地板, 远高于当前缓存 -> 放行且 cacheLimit 来自网页配置.
    r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'auto', capCeil: 20, capRatio: 1 } });
    ok(r.status === 200 && r.json.capModeEffective === 'auto' && r.json.capLimit > 0 && r.json.capLimit !== GB, '自动上限返回计算值', r.text);
    fs.unlinkSync(src);
    // 回到网页手动 1 GB, 实际可播放短片走真实转封装路径, 由更旧的 1.15 GiB 逻辑缓存触发清理.
    r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'manual', capFixed: 1 } });
    ok(r.status === 200 && r.json.capLimit === GB, '转封装清理前手动上限回到 1 GB', r.text);
    const tiny = path.join(f.data, 'tiny.mkv');
    const gen = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi',
      '-i', 'testsrc=size=160x90:rate=10:duration=0.3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', tiny], { encoding: 'utf8' });
    ok(gen.status === 0 && fs.existsSync(tiny) && fs.statSync(tiny).size > 0, '生成小型转封装夹具', gen.stderr || gen.error);
    // capFixed 最小为 1 GB 且为整数, 造一个 1.125 GB 的旧缓存把网页上限推到边界, 以 1 MB 需求触发真实清理.
    // Windows 用稀疏逻辑文件不占物理 1.1 GB; 清理按 stat.size 记账.
    const totalOld = Math.round(1180 * MB);
    let remaining = totalOld;
    let idx = 0;
    while (remaining > 0) {
      const n = Math.min(remaining, 512 * MB);
      const part = path.join(thumb, 'play', 'ef', idx.toString(16).padStart(2, '0'), idx.toString(16).padStart(40, '0') + '.mp4');
      fs.mkdirSync(path.dirname(part), { recursive: true });
      fs.closeSync(fs.openSync(part, 'w'));
      fs.truncateSync(part, n);
      const old2 = new Date(Date.now() - 3600 * 1000);
      fs.utimesSync(part, old2, old2);
      remaining -= n; idx++;
    }
    r = await s.read('/api/play/start?rel=' + encodeURIComponent('夹具/tiny.mkv') + '&retry=1', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' } });
    ok(r.status === 200 && !r.json.refused, '网页 1GB 上限下有小片可放行且进入转换', r.text.slice(0, 240));
    let done = r.json;
    for (let i = 0; i < 100 && !(done && (done.ready || done.error || done.refused)); i++) {
      await sleep(250);
      const z = await s.read('/api/play/status?rel=' + encodeURIComponent('夹具/tiny.mkv'));
      done = z.json;
    }
    // 清理发生在 convertPlayable 的槽位内; ready 之后重新查询实际 play 占用来验证驱逐结果.
    // 真实产物的键是随机的, 其前两位分片可能与夹具目录 ef 相同 (1/256): 产物文件
    // 直接落在 play/ef/<40位十六进制>.mp4, 与夹具的 ef/<两位>/<40位>.mp4 两层结构并存.
    // 所以旧夹具残留只数 ef 下各子目录里的 mp4 (countOldParts), 不计 ef 根下的新产物;
    // 否则既可能 ENOTDIR (2026-12-20 实测), 也可能把新产物重复计入 remainingParts.
    await sleep(200);
    const countMp4 = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, it) => s + (it.isDirectory() ? countMp4(path.join(d, it.name)) : (it.name.endsWith('.mp4') ? 1 : 0)), 0);
    const countOldParts = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, it) => s + (it.isDirectory() ? countMp4(path.join(d, it.name)) : 0), 0);
    const remainingParts = fs.existsSync(path.join(thumb, 'play', 'ef')) ? countOldParts(path.join(thumb, 'play', 'ef')) : 0;
    const stat2 = await s.read('/api/thumbcache');
    ok(done && done.ready === true && remainingParts < idx && stat2.json && stat2.json.playBytes < Math.round(1.2 * GB),
      '真实转封装前按网页上限实际清理旧缓存并成功产出', JSON.stringify({ ready: done && done.ready, error: done && done.error, tier: done && done.tier, partsBefore: idx, partsAfter: remainingParts, playBytes: stat2.json && stat2.json.playBytes }));
    r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'unlimited' } });
    ok(r.status === 200 && r.json.capLimit === null && r.json.capModeEffective === 'unlimited', '不限模式返回 null', r.text);
    const expectPlay = remainingParts + 1;
    ok(countMp4(path.join(thumb, 'play')) === expectPlay, '不限模式不触发清理', JSON.stringify({ actual: countMp4(path.join(thumb, 'play')), expectPlay }));
  } finally { await stop(s); }
  // 环境变量优先于网页上限.
  const e = fixture('p01-env');
  const se = await launch(e, 8962, { PLAY_CACHE_MAX: String(1 * GB) });
  try {
    let r = await se.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'unlimited' } });
    ok(r.status === 200 && r.json.capLimit === 1 * GB && r.json.capModeEffective === 'manual' && r.json.envLocked === true, '环境变量上限仍覆盖网页模式与不限', r.text);
  } finally { await stop(se); }
}

/* ---------------- P0-1 planTrim 的参数化与 P0-5 单元锁 ---------------- */
async function pUnit() {
  console.log('\n== P0-1 planTrim 使用传入上限 / P0-5 清理互斥合并 ==');
  /* Q-09 D2: planTrim / applyTrim / trimPlayCache 使用真实 createCachePolicy 模块;
     cleanOldThumbs / runAutoClean 使用真实 src/auto-clean.js 模块 (不再切片/new Function). */
  const dir = path.join(OUT, 'unit-play');
  const logs = [];
  let cfg = { auto: { thumb: { on: false, unit: 'month', value: 1 }, cover: { on: false, unit: 'month', value: 1 }, sub: { on: false, unit: 'month', value: 1 }, play: { on: true, unit: 'month', value: 1 } }, capMode: 'manual', capFixed: 1, lastClean: 0, lastCleanRemoved: 0, lastCleanFreed: 0, lastCleanKept: 0, userValue: 42 };
  let release = 0;
  const futureNow = Date.now() + 10 * 60 * 1000;
  const ctx = {
    PLAY_CACHE_MAX: 0, CACHE_PLAY_RE: /^[a-f0-9]{40}\.mp4$/i, fsp: fs.promises,
    fmtBytes: (n) => String(n), log: (...a) => logs.push(a.join(' ')), invalidateCacheStat: () => {},
    eachCacheFile: async (root, match, fn) => { let items; try { items = fs.readdirSync(root, { withFileTypes: true }); } catch { return; } for (const it of items) if (it.isFile() && match(it.name)) await fn(path.join(root, it.name)); },
    getThumbCfg: () => cfg, setThumbCfg: (next) => { cfg = JSON.parse(JSON.stringify(next)); return cfg; },
    updateThumbCfg: async (mutator) => {
      const before = JSON.parse(JSON.stringify(cfg));
      const d = JSON.parse(JSON.stringify(before));
      const mr = mutator(d);
      if (mr && mr.skip) return { before, next: before, skipped: true };
      cfg = JSON.parse(JSON.stringify(d));
      return { before, next: cfg };
    },
    anyAutoOn: (a) => Object.values(a || {}).some((x) => x && x.on === true), cacheDir: () => dir,
    AUTO_KEYS: ['thumb', 'cover', 'sub', 'play'], AUTO_LABELS: { thumb: '图片封面', cover: '视频封面', sub: '字幕缓存', play: '视频缓存' },
    autoCutoffMs: (it) => Date.now() - it.value * 30 * 86400000, expiredCache: (m, c) => m < c,
    CACHE_NAME_RE: /^[0-9a-f]{40}\.(jpg|webp)$/, THUMB_MEDIA: { video: 'video' }, PLAY_CACHE_SUB: 'play', CACHE_PLAY_TMP_RE: /^[0-9a-f]{40}\.mp4\.\d+\.\d+\.tmp$/,
    path, metaCache: new Map(), dropEmptyShards: async () => {}, sweepSubOrphans: async () => { await new Promise((r) => { release++; setTimeout(r, 40); }); },
    effectiveCapLimit: () => cfg.capMode === 'unlimited' ? null : cfg.capMode === 'manual' ? cfg.capFixed * GB : null,
    Date: { now: () => futureNow },
  };
  const policy = createCachePolicy({
    getThumbCfg: ctx.getThumbCfg, cacheFreeBytes: () => null, eachCacheFile: ctx.eachCacheFile,
    log: ctx.log, invalidateCacheStat: ctx.invalidateCacheStat, fmtBytes: ctx.fmtBytes,
    playCacheMax: 0, fsp: ctx.fsp, playRe: ctx.CACHE_PLAY_RE,
  });
  ok(typeof policy.planTrim === 'function' && typeof policy.applyTrim === 'function' && typeof policy.trimPlayCache === 'function', 'p0fix 使用真实 createCachePolicy 模块导出策略函数');
  const cleanApi = createAutoClean(ctx);
  ok(typeof cleanApi.cleanOldThumbs === 'function' && typeof cleanApi.runAutoClean === 'function', 'p0fix 使用真实 createAutoClean 模块 (cleanOldThumbs/runAutoClean)');
  const api = { planTrim: policy.planTrim, applyTrim: policy.applyTrim, trimPlayCache: policy.trimPlayCache, cleanOldThumbs: cleanApi.cleanOldThumbs };
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'play'), { recursive: true });
  const playDir = path.join(dir, 'play');
  for (const n of ['a', 'b', 'c']) {
    const p = path.join(playDir, n.repeat(40) + '.mp4');
    fs.writeFileSync(p, Buffer.alloc(2 * MB, 0x45));
    /* 真实 createCachePolicy 使用真实 Date.now(); 候选需在 5 分钟保护期外. */
    const t = new Date(Date.now() - 10 * 60 * 1000); fs.utimesSync(p, t, t);
  }
  let p = await api.planTrim(playDir, MB, 1 * GB);
  ok(p.limit === 1 * GB && p.total === 6 * MB && p.need === 0, '网页上限 1GB 经统一入口传入 planTrim, 6MB+1MB 不超限', JSON.stringify({ limit: p.limit, total: p.total, need: p.need, victims: p.victims.length }));
  cfg.capMode = 'manual'; cfg.capFixed = 1 / 1024; // 1 MB 仅用于验证执行路径算术
  p = await api.planTrim(playDir, 2 * MB, 1 * MB);
  ok(p.limit === 1 * MB && p.need === 7 * MB && p.over === true, '网页手动上限改变 need/over, 不依赖环境变量', JSON.stringify({ limit: p.limit, total: p.total, need: p.need, over: p.over }));
  const plan0 = await api.planTrim(playDir, 0, 1 * MB);
  ok(plan0.total === 6 * MB && fs.readdirSync(playDir).length === 3, '计算计划不删文件', fs.readdirSync(playDir).length);
  ok(plan0.victims.length === 3 && plan0.freeable === 6 * MB, 'planTrim 列出旧文件候选', JSON.stringify({ victims: plan0.victims.length, freeable: plan0.freeable }));
  cfg.capMode = 'unlimited'; p = await api.planTrim(playDir, MB, null);
  ok(p.need === 0 && p.limit === null && p.victims.length === 0 && fs.readdirSync(playDir).length === 3, '不限模式不产生清理且不删文件', JSON.stringify({ need: p.need, limit: p.limit, victims: p.victims.length }));
  cfg.capMode = 'manual'; cfg.capFixed = 1 / 1024;
  const removed = await api.trimPlayCache(playDir, MB);
  ok(removed === 3 && fs.readdirSync(playDir).length === 0, 'trimPlayCache 使用同一网页上限实际清理', `removed=${removed} left=${fs.readdirSync(playDir).length}`);
  // 双并发调用: sweepSubOrphans 释放前第二趟必须等同一 Promise, 完成后只合并统计.
  cfg.capMode = 'manual'; cfg.capFixed = 20; cfg.lastClean = 0;
  const z = await api.planTrim(playDir, 0, 1 * MB); ok(z.need === 0 && z.total === 0 && z.freeable === 0, '空桶 planTrim 正常', JSON.stringify(z));
  release = 0;
  const t0 = api.cleanOldThumbs('test');
  const t1 = api.cleanOldThumbs('test');
  cfg = { ...cfg, userValue: 99, capFixed: 7 };
  await t0;
  await t1;
  ok(release === 1, '并发触发只进入一趟清理体', String(release));
  ok(logs.filter((x) => x.includes('自动清理缓存(test)')).length === 1, '只写一条自动清理完成日志', logs.join(' | '));
  ok(cfg.userValue === 99 && cfg.capFixed === 7, '清理收尾不覆盖期间用户的其它配置修改', JSON.stringify({ userValue: cfg.userValue, capFixed: cfg.capFixed }));
  ok(cfg.lastClean > 0 && cfg.lastCleanRemoved === 0 && logs.some((x) => x.includes('自动清理缓存(test)')), '清理统计已合并', JSON.stringify({ lastClean: cfg.lastClean, removed: cfg.lastCleanRemoved }));
}

/* ---------------- P0-2 写失败回滚 ---------------- */
async function p02() {
  console.log('\n== P0-2 写盘失败: 500, 内存与磁盘保持旧值 ==');
  const f = fixture('p02');
  const mode = process.argv.includes('--p02-child') ? process.argv[process.argv.indexOf('--p02-child') + 1] : 'live';
  const s = await launch(f, 8963, {});
  try {
    // thumbs 先经真实接口设置. 使 thumbs.json 的原子临时路径变成目录, 模拟 rename 失败;
    // 这样已有 JSON 完整可读, 内存缓存预热后发出写请求.
    let r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'video', seconds: 4 } });
    ok(r.status === 200, '初始 videoSecond 保存成功', r.text);
    r = await s.read('/api/searchcfg', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'set', cfg: { resultMax: 500 } } });
    ok(r.status === 200, '初始 resultMax 保存成功', r.text);
    r = await s.read('/api/playcfg', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'transcoder', transcoder: 'software' } });
    ok(r.status === 200, '初始 transcoder 保存正常', r.text);
    const files = { thumbs: path.join(f.data, 'thumbs.json'), search: path.join(f.data, 'search.json'), theme: path.join(f.data, 'theme.json') };
    const before = Object.fromEntries(Object.keys(files).map((k) => [k, fs.readFileSync(files[k], 'utf8')]));
    // theme 写接口在 2026-11-17 已删, 验收范围是实际存在的写路径:
    // thumbs: cap-mode + video; search: resultMax; theme 无 HTTP 入口, 走启动初始化写失败语义?
    // 至少不能因 setThumbCfg 抛错而留下内存新值与旧磁盘.
    for (const [k, p] of Object.entries(files)) {
      if (k === 'theme') continue;
      fs.writeFileSync(p + '.tmp', 'block'); fs.unlinkSync(p + '.tmp'); fs.mkdirSync(p + '.tmp');
    }
    for (const [label, url, body, check] of [
      ['video', '/api/thumbcache', { action: 'video', seconds: 9 }, async () => (await s.read('/api/thumbcache')).json],
      ['cap', '/api/thumbcache', { action: 'cap', capMode: 'manual', capFixed: 3 }, async () => (await s.read('/api/thumbcache')).json],
      ['search', '/api/searchcfg', { action: 'set', cfg: { resultMax: 777 } }, async () => (await s.read('/api/searchcfg')).json],
      ['transcoder', '/api/playcfg', { action: 'transcoder', transcoder: 'hardware' }, async () => (await s.read('/api/thumbcache?cfg=play')).json],
    ]) {
      const res = await s.read(url, { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body });
      ok(res.status === 500 && res.json && /写入 /.test(res.json.error || ''), `${label} 写失败回 500`, `${res.status} ${res.text.slice(0, 200)}`);
      const after = await check();
      if (label === 'video') ok(after.videoSecond === 4, 'videoSecond 没有内存乐观提交', JSON.stringify({ videoSecond: after.videoSecond }));
      if (label === 'cap') ok(after.capMode === 'unlimited' && after.capLimit === null, 'cap 内存保持旧值 (默认不限)', JSON.stringify({ mode: after.capMode, limit: after.capLimit }));
      if (label === 'search') ok(after.cfg && after.cfg.resultMax === 500, 'resultMax 内存保持 500', JSON.stringify(after.cfg || {}));
      if (label === 'transcoder') ok(after.transcoder === 'software', 'transcoder 内存保持 software', after.transcoder);
      ok(Object.keys(files).every((k) => k === 'theme' || fs.readFileSync(files[k], 'utf8') === before[k]), `${label} 失败后磁盘原 JSON 未改变`, '');
    }
    // 恢复写路径, 再确认新值已落盘并能被重启保留 (先关闭本轮避免读缓存夹住).
    for (const p of Object.values(files)) { try { fs.rmdirSync(p + '.tmp'); } catch { /* */ } }
    r = await s.read('/api/searchcfg', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'set', cfg: { resultMax: 654 } } });
    ok(r.status === 200 && r.json.cfg.resultMax === 654, '恢复可写后搜索设置更新成功', r.text.slice(0, 200));
    r = await s.read('/api/thumbcache', { method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { action: 'cap', capMode: 'manual', capFixed: 3 } });
    ok(r.status === 200 && r.json.capLimit === 3 * GB, '恢复可写后缓存上限更新成功', r.text);
    ok(JSON.parse(fs.readFileSync(files.thumbs, 'utf8')).capFixed === 3 && JSON.parse(fs.readFileSync(files.search, 'utf8')).resultMax === 654, '成功响应后新值确实落盘', '');
  } finally { await stop(s); }
  const s2 = await launch(f, 8964, {});
  try {
    const a = await s2.read('/api/searchcfg');
    const b = await s2.read('/api/thumbcache');
    ok(a.json && a.json.cfg.resultMax === 654 && b.json && b.json.capMode === 'manual' && b.json.capLimit === 3 * GB, '重启后成功保存的值仍存在', JSON.stringify({ max: a.json && a.json.cfg && a.json.cfg.resultMax, cap: b.json && b.json.capLimit }));
  } finally { await stop(s2); }
}

/* ---------------- P0-3 内容会话 ---------------- */
const b64u = (n) => crypto.randomBytes(n).toString('base64url');
const sha256 = (v) => crypto.createHash('sha256').update(v).digest();
const hmac = (k, m) => crypto.createHmac('sha256', k).update(m).digest();
async function scram(s, user, pass) {
  const src = '127.0.0.3';
  const host = `${lanIp()}:${s.port}`;
  const ch = await s.read('/api/admin/challenge', { src, host, method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { user } });
  if (ch.status !== 200) return { status: ch.status, text: ch.text };
  const { nonce, salt, iterations } = ch.json;
  const cnonce = b64u(18);
  // 回环 IPv4 地址不能被当成本机; 127.0.0.3 源 + Host 自身主机名. 若服务器仅把 127.0.0.2 判远程也可.
  const K = crypto.pbkdf2Sync(pass, Buffer.from(salt, 'base64'), iterations, 32, 'sha256');
  const ck = hmac(K, 'Client Key'), sk = sha256(ck), svk = hmac(K, 'Server Key');
  const A = [user, cnonce, nonce, salt, String(iterations), cnonce + nonce].join('|');
  const proof = Buffer.alloc(32);
  const ph = hmac(sk, A);
  for (let i = 0; i < 32; i++) proof[i] = ck[i] ^ ph[i];
  const lg = await s.read('/api/admin/login', { src, host, method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: { user, cnonce, nonce, proof: proof.toString('base64') } });
  return { status: lg.status, sid: lg.json && lg.json.sid, text: lg.text, host, src };
}
async function login(s, name, pass) {
  return s.read('/api/login', { method: 'POST', body: { name, password: pass } });
}
function cookieOf(res) {
  const raw = (res.headers['set-cookie'] || [''])[0];
  return raw.split(';')[0];
}
async function p03() {
  console.log('\n== P0-3 内容会话和管理会话随账号变更撤销 ==');
  const f = fixture('p03');
  fs.writeFileSync(path.join(f.data, 'folders.json'), JSON.stringify({ folders: [{ name: '夹具', path: f.data, users: ['alice', 'bruno'] }], overrides: {} }));
  const s = await launch(f, 8965, {});
  try {
    const local = { 'sec-fetch-site': 'same-origin' };
    for (const [name, p] of [['alice', 'AlicePass1'], ['bruno', 'BrunoPass1']]) {
      let r = await s.read('/api/users', { method: 'POST', headers: local, body: { name, password: p } });
      ok(r.status === 200, '创建 ' + name, r.text.slice(0, 160));
    }
    let r = await s.read('/api/users', { method: 'POST', headers: local, body: { action: 'role', name: 'alice', role: 'admin' } });
    ok(r.status === 200, 'alice 升为 admin', r.text);
    r = await s.read('/api/admin/config', { method: 'POST', headers: local, body: { remoteEnabled: true } });
    ok(r.status === 200 && r.json.remoteEnabled === true, '打开远程管理', r.text.slice(0, 160));
    const X = '127.0.0.4';
    const a = await scram(s, 'alice', 'AlicePass1'); ok(a.status === 200 && Boolean(a.sid), 'alice SCRAM 管理登录', a.text);
    const cl = await login(s, 'alice', 'AlicePass1'); ok(cl.status === 200 && Boolean(cookieOf(cl)), 'alice 内容登录', cl.text);
    const cL = await login(s, 'bruno', 'BrunoPass1'); ok(cL.status === 200 && Boolean(cookieOf(cL)), 'bruno 内容登录', cL.text);
    const aliceCookie = cookieOf(cl), brunoCookie = cookieOf(cL);
    const get = (c, extra) => s.read('/api/list?dir=', { src: X, host: `${lanIp()}:${s.port}`, headers: { cookie: c, ...(extra || {}) } });
    let g = await get(aliceCookie); ok(g.status === 200 && g.json && Array.isArray(g.json.entries), 'alice 内容 cookie 可列目录', g.status + ' ' + g.text.slice(0, 120));
    g = await get(aliceCookie, { 'x-admin-sid': a.sid }); ok(g.status === 200, '管理会话仍可作内容访问 (既有通道)', g.status);
    // 改密码后旧内容 cookie 和旧管理 sid 同时失效; 另一账号 cookie 不受影响.
    r = await s.read('/api/users', { method: 'POST', headers: local, body: { name: 'alice', password: 'AlicePass2' } });
    ok(r.status === 200, 'alice 改密码成功', r.text.slice(0, 200));
    g = await get(aliceCookie); ok(g.status === 401, '改密码后旧 fb-sid 立即 401', g.status);
    g = await get(aliceCookie, { 'x-admin-sid': a.sid }); ok(g.status === 401, '改密码后旧 x-admin-sid 立即 401', g.status);
    g = await get(brunoCookie); ok(g.status === 200, '改密码不影响其他账号内容会话', g.status);
    const cl2 = await login(s, 'alice', 'AlicePass2'); ok(cl2.status === 200, '改密码后新密码可登录', cl2.text);
    const a2 = await scram(s, 'alice', 'AlicePass2'); ok(a2.status === 200 && Boolean(a2.sid), '改密码后新管理会话可建立', a2.text);
    const c2 = cookieOf(cl2);
    // 降级后旧内容 cookie 必须失效; 重新登录 alice(viewer) 的内容会话只按当前角色读取公开夹具.
    r = await s.read('/api/users', { method: 'POST', headers: local, body: { action: 'role', name: 'alice', role: 'viewer' } });
    ok(r.status === 200, 'alice 降为 viewer', r.text);
    g = await get(c2); ok(g.status === 401, '降级后旧 fb-sid 立即 401', g.status);
    g = await get(c2, { 'x-admin-sid': a2.sid }); ok(g.status === 401, '降级后旧管理 sid 不再授予内容访问', g.status);
    const cl3 = await login(s, 'alice', 'AlicePass2'); ok(cl3.status === 200, '降级后新内容登录正常', cl3.text);
    const c3 = cookieOf(cl3);
    g = await get(c3);
    let hiddenCheck = await s.read('/api/log', { src: X, host: `${lanIp()}:${s.port}`, headers: { cookie: c3 } });
    ok(g.status === 200 && hiddenCheck.status === 403, '降级后的新内容会话不能访问管理接口', JSON.stringify({ list: g.status, admin: hiddenCheck.status }));
    g = await get(brunoCookie); ok(g.status === 200, '降级不影响其他账号', g.status);
    // 删号: 旧内容 cookie 立即失效.
    r = await s.read('/api/users', { method: 'POST', headers: local, body: { action: 'delete', name: 'bruno' } });
    ok(r.status === 200, '删除 bruno', r.text);
    g = await get(brunoCookie); ok(g.status === 401, '删号后旧 fb-sid 立即 401', g.status);
    // 显式踢出用户应同时撤销内容会话; 管理会话一定已被踢.
    const cl4 = await login(s, 'alice', 'AlicePass2'); ok(cl4.status === 200, '踢出前内容登录', cl4.text);
    const c4 = cookieOf(cl4);
    r = await s.read('/api/admin/session?user=alice', { method: 'DELETE', headers: local });
    ok(r.status === 200, '本机踢 alice 的会话请求成功', r.status + ' ' + r.text.slice(0, 120));
    g = await get(c4); ok(g.status === 401, '显式踢出用户同时撤销 fb-sid', g.status);
  } finally { await stop(s); }
}

/* ---------------- P0-4 启动清理顺序 ---------------- */
async function p04() {
  console.log('\n== P0-4 启动全量清理先于接收请求, 不误删启动后半成品 ==');
  const f = fixture('p04');
  const root = path.join(f.cache, '.thumbcache');
  const seed = path.join(root, 'play', 'ab', 'a'.repeat(40) + '.mp4.111.222.tmp');
  fs.mkdirSync(path.dirname(seed), { recursive: true });
  fs.writeFileSync(seed, Buffer.alloc(4096, 7));
  const seedImg = path.join(root, 'jpg', 'aa', 'b'.repeat(40) + '.jpg.111.222.tmp');
  fs.mkdirSync(path.dirname(seedImg), { recursive: true });
  fs.writeFileSync(seedImg, Buffer.alloc(2048, 7));
  const s = await launch(f, 8966, {});
  try {
    ok(!fs.existsSync(seed) && !fs.existsSync(seedImg), '接收到第一次 HTTP 成功时, 上次进程的刚生成/旧半成品均已清理', JSON.stringify({ play: fs.existsSync(seed), thumb: fs.existsSync(seedImg) }));
    // 启动后新任务写的半成品(带本进程 pid), 经过旧的 15 秒延迟窗口仍应存在.
    const pid = s.child.pid;
    const freshPlay = path.join(root, 'play', 'cd', 'c'.repeat(40) + `.mp4.${pid}.${Date.now()}.tmp`);
    const freshImg = path.join(root, 'jpg', 'bb', 'd'.repeat(40) + `.jpg.${pid}.${Date.now()}.tmp`);
    const freshSub = path.join(root, 'subs', 'newjob.vtt.part');
    for (const p of [freshPlay, freshImg, freshSub]) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(3072, 9)); }
    await sleep(17000);
    ok(s.child.exitCode === null && fs.existsSync(freshPlay) && fs.existsSync(freshImg) && fs.existsSync(freshSub), '旧 15 秒延迟点之后启动后的新半成品仍完整保留', JSON.stringify({ exit: s.child.exitCode, play: fs.existsSync(freshPlay), img: fs.existsSync(freshImg), sub: fs.existsSync(freshSub) }));
  } finally { await stop(s); }
}

try {
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  if (!only.length || only.includes('unit')) await pUnit();
  if (!only.length || only.includes('p01')) await p01();
  if (!only.length || only.includes('p02')) await p02();
  if (!only.length || only.includes('p03')) await p03();
  if (!only.length || only.includes('p04')) await p04();
} finally {
  for (const child of kids) { try { child.kill(); } catch { /* */ } }
  await sleep(300);
  try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* Windows 句柄释放延迟 */ }
}
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
