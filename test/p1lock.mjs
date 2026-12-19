/* P1-1 回归: 同一解析数据目录只允许一个 server.js 实例.
 * 全部用真实 server.js 子进程, 真实临时数据/缓存/日志目录, 真实 HTTP.
 * 用法: node test/p1lock.mjs
 * 环境变量: LSP1_KEEP=1 保留临时目录供排查.
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/p1lock.mjs)');
  process.exit(0);
}
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-p1lock-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const kids = new Set();

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
function request(port, url, opt) {
  const o = opt || {};
  const headers = { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, Referer: `http://127.0.0.1:${port}/`, ...(o.headers || {}) };
  for (const k of Object.keys(headers)) if (headers[k] === undefined || headers[k] === null) delete headers[k];
  let payload = null;
  if (o.body !== undefined) {
    payload = Buffer.from(JSON.stringify(o.body));
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = payload.length;
  }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, path: url, method: o.method || 'GET', headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(body.toString('utf8')); } catch { /* binary */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes: body.length, json, text: body.toString('utf8') });
      });
    });
    r.on('error', (e) => resolve({ status: 0, headers: {}, bytes: 0, text: '', error: e.message }));
    if (payload) r.write(payload);
    r.end();
  });
}

/** 建一个独立场景目录: data(可指定拼写) + cache + logs + local + 一个共享媒体目录. */
function scenario(name, dataSub) {
  const dir = path.join(OUT, name);
  const data = path.join(dir, dataSub || 'data');
  const cache = path.join(dir, 'cache');
  const logs = path.join(dir, 'logs');
  const local = path.join(dir, 'local');
  const media = path.join(dir, 'media');
  for (const d of [data, cache, logs, local, media]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: '夹具', path: media }], overrides: {} }), 'utf8');
  fs.writeFileSync(path.join(media, 'hello.txt'), 'hello-lanshelf', 'utf8');
  return { dir, data, cache, logs, local, media };
}

function envFor(sc, port, extra) {
  return {
    ...process.env, PORT: String(port), LANSHELF_DATA: sc.data, LANSHELF_CACHE: sc.cache,
    LANSHELF_LOG_DIR: sc.logs, LOCALAPPDATA: sc.local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    ...(extra || {}),
  };
}

function spawnServer(sc, port, extra, envOverride) {
  const env = envOverride || envFor(sc, port, extra);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  const s = { child, port, out: '', sc, exited: false, exitCode: null };
  child.stdout.on('data', (d) => { s.out += d; });
  child.stderr.on('data', (d) => { s.out += d; });
  child.on('exit', (code) => { s.exited = true; s.exitCode = code; kids.delete(child); });
  kids.add(child);
  return s;
}
function waitExit(s, ms) {
  return new Promise((resolve) => {
    if (s.exited) return resolve(true);
    const t = setTimeout(() => resolve(false), ms);
    s.child.once('exit', () => { clearTimeout(t); resolve(true); });
  });
}
async function waitHttp(s, ms) {
  const end = Date.now() + (ms || 15000);
  while (Date.now() < end) {
    if (s.exited) return false;
    const r = await request(s.port, '/api/config');
    if (r.status === 200) return true;
    await sleep(100);
  }
  return false;
}
async function launch(sc, port, extra, envOverride) {
  const s = spawnServer(sc, port, extra, envOverride);
  const up = await waitHttp(s, 20000);
  if (!up) throw new Error('实例未启动 port=' + port + ' exited=' + s.exited + ' ' + s.out.slice(-700));
  return s;
}
async function stopGraceful(s) {
  if (!s || s.exited) return true;
  let token = '';
  try { token = fs.readFileSync(path.join(s.sc.local, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { /* */ }
  if (token) await request(s.port, '/api/shutdown', { method: 'POST', headers: { 'x-local-token': token } });
  const done = await waitExit(s, 8000);
  if (!done) { try { s.child.kill(); } catch { /* */ } await waitExit(s, 3000); }
  return done;
}
async function killHard(s) {
  if (!s || s.exited) return;
  try { s.child.kill('SIGKILL'); } catch { /* */ }
  await waitExit(s, 5000);
}
function logHas(s, re) { return re.test(s.out); }

/** 递归列出目录下全部文件(相对路径 -> 内容哈希无关, 用 mtimeMs + size 做哨兵指纹). */
function fingerprint(dir) {
  const out = {};
  const walk = (d) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      try { const st = fs.statSync(p); out[path.relative(dir, p)] = st.size + ':' + st.mtimeMs; } catch { out[path.relative(dir, p)] = 'gone'; }
    }
  };
  walk(dir);
  return out;
}

/* ---------- 1. 首实例可服务; 同目录异端口第二实例被拒; 首实例继续正常; 哨兵不被改写/清理 ---------- */
async function t1() {
  console.log('\n== T1 同目录异端口: 第二实例被拒, 首实例与数据不受影响 ==');
  const sc = scenario('t1');
  const p1 = await freePort();
  const a = await launch(sc, p1);
  try {
    ok(a.child.exitCode === null, '首实例已启动并可服务', a.out.slice(-300));
    let r = await request(p1, '/api/list?dir=');
    ok(r.status === 200 && r.json && Array.isArray(r.json.entries) && r.json.entries.some((e) => e.name === '夹具' && e.dir), '首实例 /api/list 返回真实目录内容', r.status + ' ' + r.text.slice(0, 160));

    // 哨兵: 配置文件 + 缓存半成品 + 字幕缓存 + 额外配置. 第二实例不得改写或清理它们.
    fs.writeFileSync(path.join(sc.data, 'thumbs.json'), JSON.stringify({ sentinel: 'keep-me' }), 'utf8');
    const tmpPlay = path.join(sc.cache, '.thumbcache', 'play', 'aa', 'a'.repeat(40) + '.mp4.999999.1.tmp');
    const tmpImg = path.join(sc.cache, '.thumbcache', 'jpg', 'bb', 'b'.repeat(40) + '.jpg.999999.1.tmp');
    const subOrphan = path.join(sc.cache, '.thumbcache', 'subs', 'orphan-only.json');
    for (const p of [tmpPlay, tmpImg, subOrphan]) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'sentinel', 'utf8'); }
    const before = fingerprint(sc.data);
    const beforeCache = fingerprint(sc.cache);
    const logsBefore = { ...fingerprint(sc.logs), 'server.diag.log': undefined };

    const p2 = await freePort();
    const b = spawnServer(sc, p2);
    const exited = await waitExit(b, 10000);
    ok(exited && b.exitCode !== 0, '第二实例以非零退出码结束', `exited=${exited} code=${b.exitCode} out=${b.out.slice(-400)}`);
    ok(logHas(b, /拒绝启动/) && logHas(b, /已有另一个 LanShelf 实例/), '第二实例日志明确说明拒绝启动原因', b.out.slice(-500));
    ok(!logHas(b, /已启动 - 窗口关闭即停止服务/) && !logHas(b, /本机访问/), '第二实例未进入监听启动日志', b.out.slice(-400));
    ok(!b.out.includes('127.0.0.1:' + p2), '第二实例日志不含自身监听地址', b.out.slice(-300));
    const r2 = await request(p2, '/api/config');
    ok(r2.status === 0, '第二实例端口无服务响应', `status=${r2.status}`);
    ok(JSON.stringify(fingerprint(sc.data)) === JSON.stringify(before), '第二实例未改写数据目录文件 (配置与 mtime 不变)', JSON.stringify(before));
    ok(JSON.stringify(fingerprint(sc.cache)) === JSON.stringify(beforeCache), '第二实例未清理或改写缓存半成品/孤儿哨兵', JSON.stringify(beforeCache));
    const logsAfter = fingerprint(sc.logs);
    // 诊断日志追加属预期; 业务日志 server.out.log 不应新增拒绝实例的启动/清理记录, 哨兵内容不得变化.
    const logsUnchanged = JSON.stringify(logsBefore) === JSON.stringify({ ...logsAfter, 'server.diag.log': undefined });
    ok(logsUnchanged && !logsAfter['server.out.log'] && !logsAfter['server.err.log'], '第二实例未在首实例日志目录写入业务/错误日志', JSON.stringify(logsAfter));

    r = await request(p1, '/api/list?dir=');
    ok(r.status === 200 && Array.isArray(r.json.entries) && r.json.entries.some((e) => e.name === '夹具' && e.dir), '被拒后首实例继续正常响应', r.status);
    r = await request(p1, '/api/config');
    ok(r.status === 200 && a.child.exitCode === null, '首实例进程仍存活', `status=${r.status} exited=${a.exited}`);
    ok(fs.existsSync(tmpPlay) && fs.existsSync(tmpImg) && fs.existsSync(subOrphan), '哨兵半成品仍存在');
  } finally { await stopGraceful(a); }
}

/* ---------- 2. 不同规范数据目录: 两个实例可同时启动并通过真实 HTTP 服务 ---------- */
async function t2() {
  console.log('\n== T2 不同数据目录: 两实例共存 ==');
  const s1 = scenario('t2a'); const s2 = scenario('t2b');
  const p1 = await freePort(); const p2 = await freePort();
  const a = await launch(s1, p1); const b = await launch(s2, p2);
  try {
    ok(a.child.exitCode === null && b.child.exitCode === null, '两个不同数据目录实例均已启动');
    let r1 = await request(p1, '/api/list?dir=');
    let r2 = await request(p2, '/api/list?dir=');
    ok(r1.status === 200 && Array.isArray(r1.json.entries) && r1.json.entries.some((e) => e.name === '夹具' && e.dir), '实例 A 正常响应', r1.status);
    ok(r2.status === 200 && Array.isArray(r2.json.entries) && r2.json.entries.some((e) => e.name === '夹具' && e.dir), '实例 B 正常响应', r2.status);
    const c1 = await request(p1, '/api/config'); const c2 = await request(p2, '/api/config');
    ok(c1.status === 200 && c2.status === 200, '两实例 /api/config 均 200');
  } finally { await stopGraceful(a); await stopGraceful(b); }
}

/* ---------- 3. 路径拼写归一: 相对路径 / 尾部分隔符 / 大小写变体 指向同一目录仍互斥 ---------- */
async function t3() {
  console.log('\n== T3 路径拼写与大小写变体不能绕过锁 ==');
  const sc = scenario('t3', 'Data');
  const p1 = await freePort();
  const a = await launch(sc, p1);
  try {
    ok(a.child.exitCode === null, '首实例以原始拼写启动');
    // 变体 1: 尾部分隔符 + 不同大小写 (目录名 Data -> data)
    const variant1 = path.join(sc.dir, 'data') + path.sep;
    const p2 = await freePort();
    const b = spawnServer(sc, p2, { LANSHELF_DATA: variant1 });
    ok(await waitExit(b, 10000) && b.exitCode !== 0, '尾部分隔符 + 大小写变体被拒 (非零退出)', `code=${b.exitCode} ${b.out.slice(-300)}`);
    // 变体 2: 相对路径 (相对子进程 cwd=ROOT). 临时目录与仓库不在同一盘符时, 用仓内临时数据目录做一次独立相对路径验证.
    const rel = path.relative(ROOT, sc.data);
    if (!path.isAbsolute(rel)) {
      const p3 = await freePort();
      const c = spawnServer(sc, p3, { LANSHELF_DATA: rel });
      ok(await waitExit(c, 10000) && c.exitCode !== 0, '相对路径变体被拒 (非零退出)', `rel=${rel} code=${c.exitCode} ${c.out.slice(-300)}`);
    } else {
      // 仓库内临时数据目录 + 相对拼写: 首实例绝对路径, 第二实例相对路径, 二者指向同一目录.
      const inRepo = path.join(ROOT, '.p1lock-rel-' + process.pid);
      fs.mkdirSync(inRepo, { recursive: true });
      try {
        fs.writeFileSync(path.join(inRepo, 'folders.json'), JSON.stringify({ folders: [], overrides: {} }), 'utf8');
        const relInRepo = path.relative(ROOT, inRepo);
        const rp = await freePort();
        const first = await launch(sc, rp, { LANSHELF_DATA: inRepo });
        try {
          const second = spawnServer(sc, await freePort(), { LANSHELF_DATA: relInRepo });
          ok(await waitExit(second, 10000) && second.exitCode !== 0, '仓库内同目录: 绝对路径首实例 + 相对路径第二实例被拒', `rel=${relInRepo} code=${second.exitCode} ${second.out.slice(-300)}`);
          ok((await request(rp, '/api/config')).status === 200 && first.child.exitCode === null, '仓库内相对路径验证后首实例仍正常');
        } finally { await stopGraceful(first); }
      } finally { try { fs.rmSync(inRepo, { recursive: true, force: true }); } catch { /* */ } }
    }
    // 变体 3: 反斜杠与正斜杠混合 + 大小写全大写
    const mixed = sc.data.replace(/\\/g, '/').toUpperCase();
    const p4 = await freePort();
    const d = spawnServer(sc, p4, { LANSHELF_DATA: mixed });
    ok(await waitExit(d, 10000) && d.exitCode !== 0, '正反斜杠混合 + 全大写变体被拒', `path=${mixed} code=${d.exitCode} ${d.out.slice(-300)}`);
    // 阳性对照: 指向另一个真实目录 (仅大小写不同但真实存在的兄弟目录) 可启动
    const other = path.join(sc.dir, 'Other');
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, 'folders.json'), JSON.stringify({ folders: [], overrides: {} }), 'utf8');
    const p5 = await freePort();
    const e = spawnServer(sc, p5, { LANSHELF_DATA: other });
    ok(await waitHttp(e, 15000), '指向不同真实目录的实例可正常启动 (阳性对照)', e.out.slice(-300));
    await stopGraceful(e);
    let r = await request(p1, '/api/config');
    ok(r.status === 200 && a.child.exitCode === null, '各变体被拒后首实例仍正常', r.status);
  } finally { await stopGraceful(a); }
}

/* ---------- 4. 正常退出(/api/shutdown)后新实例立即可取得锁 ---------- */
async function t4() {
  console.log('\n== T4 正常退出后锁立即可重新取得 ==');
  const sc = scenario('t4');
  const p1 = await freePort();
  const a = await launch(sc, p1);
  let r = await request(p1, '/api/config');
  ok(r.status === 200, '首实例启动并可服务');
  const token = fs.readFileSync(path.join(sc.local, 'LanShelf', 'local.token'), 'utf8').trim();
  r = await request(p1, '/api/shutdown', { method: 'POST', headers: { 'x-local-token': token } });
  ok(r.status === 200 && r.json && r.json.ok === true, '/api/shutdown 返回 200', r.text);
  const exited = await waitExit(a, 8000);
  ok(exited && a.exitCode === 0, '首实例经关闭接口退出, 退出码 0', `exited=${exited} code=${a.exitCode}`);
  const p2 = await freePort();
  const b = await launch(sc, p2);
  try {
    ok(b.child.exitCode === null, '关闭后新实例立即取得同一数据目录的锁并启动');
    r = await request(p2, '/api/config');
    ok(r.status === 200, '新实例可服务');
  } finally { await stopGraceful(b); }
}

/* ---------- 5. 首实例被强杀后锁由操作系统释放, 不依赖手工删文件 ---------- */
async function t5() {
  console.log('\n== T5 强杀后锁自动释放 ==');
  const sc = scenario('t5');
  const p1 = await freePort();
  const a = await launch(sc, p1);
  try {
    ok(a.child.exitCode === null, '首实例启动');
    await killHard(a);
    ok(a.exited && a.exitCode === null, '首实例被强杀 (Windows 终止, exitCode=null)', `exited=${a.exited} exitCode=${a.exitCode}`);
    const p2 = await freePort();
    const b = await launch(sc, p2);
    try {
      ok(b.child.exitCode === null, '强杀后新实例无需手工清理即可取得锁并启动');
      const r = await request(p2, '/api/list?dir=');
      ok(r.status === 200 && Array.isArray(r.json.entries) && r.json.entries.some((e) => e.name === '夹具' && e.dir), '强杀后新实例正常服务', r.status);
    } finally { await stopGraceful(b); }
  } finally { if (!a.exited) await killHard(a); }
}

/* ---------- 6. 同一数据目录并发争抢: 最多一个进入监听 ---------- */
async function t6() {
  console.log('\n== T6 并发争抢最多一个成功 ==');
  const sc = scenario('t6');
  const N = 4;
  const ports = await Promise.all(Array.from({ length: N }, () => freePort()));
  const all = ports.map((p) => spawnServer(sc, p));
  try {
    // 等待每个子进程退出或可服务
    const end = Date.now() + 20000;
    while (Date.now() < end && all.some((s) => !s.exited)) await sleep(100);
    await sleep(300);
    const alive = all.filter((s) => !s.exited);
    const dead = all.filter((s) => s.exited);
    ok(alive.length === 1, '并发 4 个实例中恰好 1 个存活', `alive=${alive.length} dead=${dead.length} exits=${dead.map((s) => s.exitCode).join(',')}`);
    ok(dead.every((s) => s.exitCode !== 0), '其余实例均以非零退出码结束', dead.map((s) => s.exitCode).join(','));
    const winner = alive[0];
    if (winner) {
      const r = await request(winner.port, '/api/config');
      ok(r.status === 200, '存活实例正常服务');
      ok(dead.every((s) => logHas(s, /拒绝启动/)), '失败实例日志均写明拒绝启动', dead.map((s) => s.out.slice(-160)).join(' | '));
    }
  } finally { for (const s of all) { if (!s.exited) await stopGraceful(s); } }
}

/* ---------- 7. 锁机制异常: 拒绝启动, 不静默跳过 ---------- */
async function t7() {
  console.log('\n== T7 锁机制异常与占用但不可询问 ==');
  // 7a 用另一个真实 LanShelf 实例占住同一数据目录, 验证 "锁被占用" 分支的拒绝行为.
  // (非本程序占同名管道的场景由独立验收者探针覆盖: 同样表现为 EADDRINUSE 并拒绝启动.)
  const sc = scenario('t7');
  const p = await freePort();
  // 用另一个真实实例占住该目录, 验证 "锁被占用" 分支. 再验证: 拒绝发生在任何写盘/清理/监听之前.
  const holder = await launch(sc, await freePort());
  try {
    const b = spawnServer(sc, p);
    ok(await waitExit(b, 10000) && b.exitCode !== 0, '锁被占用时新实例非零退出', `code=${b.exitCode} ${b.out.slice(-400)}`);
    ok(logHas(b, /拒绝启动/) && logHas(b, /已有另一个 LanShelf 实例/), '占用日志写明数据目录与拒绝原因', b.out.slice(-400));
    ok(!fs.existsSync(path.join(sc.data, 'browse.json')), '被拒实例未进行任何配置初始化写盘');
    ok(!logHas(b, /已创建文件夹配置|已创建缩略图设置|已创建主题设置/) , '被拒实例未执行默认配置创建', b.out.slice(-400));
    const r = await request(p, '/api/config');
    ok(r.status === 0, '被拒实例端口无服务');
    ok(holder.child.exitCode === null, '持锁实例不受影响');
  } finally { await stopGraceful(holder); }

  // 7b 真实故障注入: 用预加载钩子让 net.Server.listen 在管道上抛出非 EADDRINUSE 错误 (模拟锁机制自身故障).
  const sc2 = scenario('t7b');
  const preload = path.join(sc2.dir, 'inject.cjs');
  fs.writeFileSync(preload, [
    "const net = require('net');",
    "const orig = net.Server.prototype.listen;",
    "net.Server.prototype.listen = function (...args) {",
    "  if (typeof args[0] === 'string' && args[0].startsWith('\\\\\\\\.\\\\pipe\\\\lanshelf-data-lock-')) {",
    "    const self = this;",
    "    process.nextTick(() => { const e = new Error('injected lock failure'); e.code = 'EACCES'; self.emit('error', e); });",
    "    return this;",
    "  }",
    "  return orig.apply(this, args);",
    "};",
  ].join('\n'), 'utf8');
  const p2 = await freePort();
  const a = spawnServer(sc2, p2, {}, { ...envFor(sc2, p2), NODE_OPTIONS: '--require ' + preload.replace(/\\/g, '/') });
  ok(await waitExit(a, 10000) && a.exitCode !== 0, '锁机制异常 (真实注入 listen 失败) 时非零退出', `code=${a.exitCode} ${a.out.slice(-500)}`);
  ok(logHas(a, /拒绝启动/) && logHas(a, /实例锁创建失败/), '锁机制异常日志说明无法确认数据目录独占', a.out.slice(-500));
  ok(!fs.existsSync(path.join(sc2.data, 'browse.json')) && !fs.existsSync(path.join(sc2.data, 'thumbs.json')), '锁机制异常时未写入任何配置文件');
  ok(!fs.existsSync(path.join(sc2.logs, 'server.out.log')) || !logHas(a, /已创建/), '锁机制异常时未执行配置初始化日志');
  const r2 = await request(p2, '/api/config');
  ok(r2.status === 0, '锁机制异常时未监听端口');
  // 7c 日志不含凭据: 拒绝日志不得包含本机令牌或任何密码
  const tokenFile = path.join(sc2.local, 'LanShelf', 'local.token');
  ok(!fs.existsSync(tokenFile) && !new RegExp(['1234' + '5678', 'Beta_' + 'Root', 'Beta_' + 'NoRoot'].join('|')).test(a.out), '拒绝日志与拒绝路径不含令牌或调试凭据');
  ok(!/\\\\.\\pipe\\lanshelf-data-lock-[0-9a-f]{8,}/.test(a.out), '拒绝日志不输出锁管道名');
}

/* ---------- 8. 端口占用等失败路径不留下锁: 换端口可启动 ---------- */
async function t8() {
  console.log('\n== T8 首实例端口被占用失败后不遗留锁 ==');
  const sc = scenario('t8');
  const busyPort = await freePort();
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(busyPort, '0.0.0.0', resolve));
  try {
    const a = spawnServer(sc, busyPort);
    ok(await waitExit(a, 10000) && a.exitCode !== 0, '端口被占用时实例非零退出', `code=${a.exitCode} ${a.out.slice(-300)}`);
    const p2 = await freePort();
    const b = await launch(sc, p2);
    try {
      ok(b.child.exitCode === null, '释放后换空闲端口可正常取得锁并启动');
    } finally { await stopGraceful(b); }
  } finally { await new Promise((resolve) => blocker.close(resolve)); }
}

try {
  await t1(); await t2(); await t3(); await t4(); await t5(); await t6(); await t7(); await t8();
} finally {
  for (const child of kids) { try { child.kill('SIGKILL'); } catch { /* */ } }
  await sleep(400);
  if (!process.env.LSP1_KEEP) {
    for (let i = 0; i < 5; i++) {
      try { fs.rmSync(OUT, { recursive: true, force: true }); break; } catch { await sleep(400); }
    }
  }
}
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
