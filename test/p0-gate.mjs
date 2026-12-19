/* P0 复核回归: 直接 /api/play 准入, 清理失败不启动, 以及全部显式踢出路径.
 * 仅临时目录并自起 server.js, 用法: node test/p0-gate.mjs
 */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/p0-gate.mjs)');
  process.exit(0);
}
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-p0-gate-'));
let activeDenials = [];
function restoreDenials() { for (const p of activeDenials.splice(0)) { try { allowDelete(p); } catch { /* */ } } }
const MB = 1024 * 1024;
const GB = 1024 * MB;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const kids = new Set();
function denyDelete(p) {
  return spawnSync('icacls', [p, '/deny', `${os.userInfo().username}:(D,WD,AD)`], { encoding: 'utf8' });
}
function allowDelete(p) {
  activeDenials = activeDenials.filter((x) => path.resolve(x) !== path.resolve(p));
  return spawnSync('icacls', [p, '/remove:d', os.userInfo().username], { encoding: 'utf8' });
}
function lanIp() {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.2';
}
function fixture(name) {
  const dir = path.join(OUT, name);
  const data = path.join(dir, 'data'), cache = path.join(dir, 'cache'), logs = path.join(dir, 'logs');
  fs.mkdirSync(data, { recursive: true }); fs.mkdirSync(cache, { recursive: true }); fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify({ folders: [{ name: '夹具', path: data }], overrides: {} }));
  return { dir, data, cache, logs, local: path.join(dir, 'local') };
}
function request(port, url, opt) {
  const o = opt || {};
  const src = o.src || '127.0.0.1';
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
    const r = http.request({ host: '127.0.0.1', port, path: url, method: o.method || 'GET', localAddress: src, headers }, (res) => {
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
async function launch(f, port, extra) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), LANSHELF_DATA: f.data, LANSHELF_CACHE: f.cache,
      LANSHELF_LOG_DIR: f.logs, LOCALAPPDATA: f.local, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1', ...(extra || {}) },
  });
  const s = { child, port, out: '', cache: f.cache, data: f.data, logs: f.logs, local: f.local, read: (u, o) => request(port, u, o) };
  child.stdout.on('data', (d) => { s.out += d; }); child.stderr.on('data', (d) => { s.out += d; });
  kids.add(child); child.on('exit', () => kids.delete(child));
  for (let i = 0; i < 120; i++) {
    const r = await s.read('/api/config');
    if (r.status === 200) return s;
    if (child.exitCode !== null) break;
    await sleep(100);
  }
  throw new Error('实例未启动 ' + port + ' ' + s.out.slice(-500));
}
async function stop(s) {
  if (!s || s.child.exitCode !== null) return;
  let token = '';
  try { token = fs.readFileSync(path.join(s.local, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { /* */ }
  if (token) await s.read('/api/shutdown', { method: 'POST', headers: { 'x-local-token': token } });
  for (let i = 0; i < 40 && s.child.exitCode === null; i++) await sleep(100);
  if (s.child.exitCode === null) s.child.kill();
  await Promise.race([new Promise((r) => s.child.once('exit', r)), sleep(1500)]);
}
function makeClip(dst, seconds, codec = 'libx264') {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
    `testsrc=size=160x90:rate=10:duration=${seconds}`, '-c:v', codec, '-pix_fmt', 'yuv420p', dst], { encoding: 'utf8' });
  return r.status === 0 && fs.existsSync(dst) && fs.statSync(dst).size > 0;
}
function countMp4(d) {
  let ents;
  try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return 0; }
  return ents.reduce((s, x) => s + (x.isDirectory() ? countMp4(path.join(d, x.name)) : (/^[a-f0-9]{40}\.mp4$/i.test(x.name) ? 1 : 0)), 0);
}

async function directPlay() {
  console.log('\n== D2 直接 /api/play 与状态入口共用准入 ==');
  const f = fixture('direct');
  const s = await launch(f, 8971, {});
  const local = { 'sec-fetch-site': 'same-origin' };
  const playRoot = path.join(f.cache, '.thumbcache', 'play');
  try {
    const tiny = path.join(f.data, 'tiny.mkv');
    ok(makeClip(tiny, 0.3), '生成可放行短片');
    let r = await s.read('/api/thumbcache', { method: 'POST', headers: local, body: { action: 'cap', capMode: 'manual', capFixed: 1 } });
    ok(r.status === 200 && r.json.capLimit === GB, '手动 1GB 生效', r.text);
    // 短小源却远小于 1GB, 单独用大逻辑源验证同策略拒绝: 一个逻辑 1.2GB 的 MKV 不得落产物.
    const big = path.join(f.data, 'too-big.mkv');
    fs.closeSync(fs.openSync(big, 'w')); fs.truncateSync(big, Math.round(1.2 * GB));
    r = await s.read('/api/play?rel=' + encodeURIComponent('夹具/too-big.mkv'), { headers: local });
    ok(r.status === 507 && r.json && r.json.refused === true && r.json.refuseReason === 'cap' && r.json.capLimit === GB, '直接 /api/play 超手动上限返回 507 cap, 不起任务', `${r.status} ${r.text.slice(0, 220)}`);
    ok(!s.out.includes('开始后台转封装:too-big.mkv') && !s.out.includes('已转成可播放的 MP4:too-big.mkv') && countMp4(playRoot) === 0, '拒绝发生在 ffmpeg 与产物写入之前', s.out.slice(-200));
    // 放行场景: 不限模式和小短片必须直通, 防止准入门无条件拒绝假绿.
    r = await s.read('/api/thumbcache', { method: 'POST', headers: local, body: { action: 'cap', capMode: 'unlimited' } });
    ok(r.status === 200 && r.json.capLimit === null, '不限模式设置成功', r.text);
    r = await s.read('/api/play?rel=' + encodeURIComponent('夹具/tiny.mkv'), { headers: local });
    ok(r.status === 200 && r.bytes > 0 && countMp4(playRoot) === 1, '不限模式直接 /api/play 可转封装并产出', `${r.status} bytes=${r.bytes}`);
    ok(s.out.includes('已转成可播放的 MP4:tiny.mkv'), '实证实际执行了 ffmpeg 转封装 (阳性对照)', s.out.slice(-200));
    // D4: 网页手动上限低于现存缓存总量, 但同一源已有有效产物. 保护期内的大缓存不可删,
    // 状态入口和直接入口都必须命中已有产物, 不能把已有可播放缓存当作新任务拒绝或重转.
    r = await s.read('/api/thumbcache', { method: 'POST', headers: local, body: { action: 'cap', capMode: 'manual', capFixed: 1 } });
    ok(r.status === 200 && r.json.capMode === 'manual' && r.json.capLimit === GB, '命中缓存对照: 网页手动上限回到 1 GB', r.text);
    const protectedBig = path.join(playRoot, 'f1', 'f'.repeat(40) + '.mp4');
    fs.mkdirSync(path.dirname(protectedBig), { recursive: true });
    fs.closeSync(fs.openSync(protectedBig, 'w'));
    fs.truncateSync(protectedBig, Math.round(1.1 * GB));
    // 不调整 mtime, 默认当前时间, 位于 5 分钟保护期内, 清理不可把它当作候选.
    r = await s.read('/api/thumbcache');
    ok(r.status === 200 && r.json && r.json.playBytes > GB, '现存缓存总量已超过网页上限 (阳性前置)', JSON.stringify(r.json && { playBytes: r.json.playBytes, capLimit: r.json.capLimit }));
    const beforeSt = await s.read('/api/play/status?rel=' + encodeURIComponent('夹具/tiny.mkv'));
    ok(beforeSt.status === 200 && beforeSt.json && beforeSt.json.ready === true && beforeSt.json.converting === false, '状态入口在超占时仍命中已有产物', beforeSt.text.slice(0, 180));
    const convertedBefore = s.out.split('已转成可播放的 MP4:tiny.mkv').length - 1;
    const startedBefore = s.out.split('开始后台转封装:tiny.mkv').length - 1;
    r = await s.read('/api/play?rel=' + encodeURIComponent('夹具/tiny.mkv'), { headers: local });
    ok(r.status === 200 && r.bytes > 0, '超占时直接 /api/play 命中有效缓存返回 200 媒体 (不再误报 507)', `${r.status} bytes=${r.bytes} ${r.text.slice(0, 120)}`);
    ok(s.out.includes('已转成可播放的 MP4:tiny.mkv') && s.out.split('已转成可播放的 MP4:tiny.mkv').length - 1 === convertedBefore && s.out.split('开始后台转封装:tiny.mkv').length - 1 === startedBefore,
      '命中缓存不新起转封装或后台任务', JSON.stringify({ before: convertedBefore, after: s.out.split('已转成可播放的 MP4:tiny.mkv').length - 1, started: s.out.split('开始后台转封装:tiny.mkv').length - 1 }));
    ok(fs.existsSync(protectedBig) && fs.statSync(protectedBig).size === Math.round(1.1 * GB), '命中请求不会删除受保护的大缓存', fs.existsSync(protectedBig) ? fs.statSync(protectedBig).size : 'missing');
  } finally { await stop(s); }
  // 环境变量覆盖网页不限: 同一逻辑大源仍被拒.
  const e = fixture('direct-env');
  const se = await launch(e, 8972, { PLAY_CACHE_MAX: String(1 * GB) });
  try {
    await se.read('/api/thumbcache', { method: 'POST', headers: local, body: { action: 'cap', capMode: 'unlimited' } });
    const big = path.join(e.data, 'too-big.mkv'); fs.closeSync(fs.openSync(big, 'w')); fs.truncateSync(big, Math.round(1.2 * GB));
    let r = await se.read('/api/play?rel=' + encodeURIComponent('夹具/too-big.mkv'), { headers: local });
    ok(r.status === 507 && r.json && r.json.refuseReason === 'cap' && r.json.capLimit === GB, '环境变量 1GB 覆盖网页不限并阻止直接 /api/play', `${r.status} ${r.text.slice(0, 200)}`);
    ok(countMp4(path.join(e.cache, '.thumbcache', 'play')) === 0 && !se.out.includes('已转成可播放的 MP4:too-big.mkv'), '环境变量拒绝无产物', se.out.slice(-160));
  } finally { await stop(se); }
  // 清理失败: 大量不可删的旧产物(Windows 只读打开句柄) + 现存超出策略 -> 不允许出片.
  const f3 = fixture('locked');
  const s3 = await launch(f3, 8973, {});
  try {
    const tiny = path.join(f3.data, 'tiny.mkv'); ok(makeClip(tiny, 0.3), '生成清理失败夹具短片');
    const root = path.join(f3.cache, '.thumbcache', 'play');
    // 两个 600 MB 旧缓存拒绝删除, 一个 100 MB 可删; 可删的删除后仍剩 1200 MB > 1 GB.
    // Windows ACL 的拒绝删除只用于该临时夹具, 结束时恢复.
    const sizes = [600, 600, 100];
    for (let i = 0; i < sizes.length; i++) {
      const p = path.join(root, 'aa', i.toString(16).padStart(2, '0'), String(i).padStart(40, '0') + '.mp4');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.closeSync(fs.openSync(p, 'w'));
      fs.truncateSync(p, sizes[i] * MB);
      const old = new Date(Date.now() - 3600 * 1000); fs.utimesSync(p, old, old);
    }
    const lockedPaths = [
      path.join(root, 'aa', '00', '0'.repeat(40) + '.mp4'),
      path.join(root, 'aa', '01', '0'.repeat(39) + '1.mp4'),
    ];
    // 两份 600 MB 候选拒绝删除, 可删的仅 100 MB -> 清理后仍超过 1GB.
    const denied = lockedPaths.map(denyDelete);
    ok(denied.every((r) => r.status === 0), '临时夹具设置删除拒绝 ACL (两份 600MB 候选不可删除)', denied.map((r) => r.stderr || r.stdout).join(' '));
    // 以 1GB 网页上限触发 convert 前清理, 旧文件占位但删不掉 => 507 且新产物不存在.
    await s3.read('/api/thumbcache', { method: 'POST', headers: local, body: { action: 'cap', capMode: 'manual', capFixed: 1 } });
    let r = await s3.read('/api/play?rel=' + encodeURIComponent('夹具/tiny.mkv'), { headers: local });
    const beforeRestore = countMp4(root);
    ok(r.status === 507 && r.json && r.json.refused === true && r.json.refuseReason === 'cap', '清理后仍超上限时直接 /api/play 回 507 (不启动 ffmpeg)', `${r.status} ${r.text.slice(0, 180)}`);
    ok(!s3.out.includes('已转成可播放的 MP4:tiny.mkv') && beforeRestore === 2, '清理不充分后新片未写入, 仅保留两份拒绝删除的旧缓存', JSON.stringify({ count: beforeRestore, files: fs.readdirSync(root, { recursive: true }), out: s3.out.slice(-260) }));
    ok(s3.out.includes('缓存清理后仍超出上限'), '服务端确认是清理后复核拒绝, 而非清理前 cap 短路', s3.out.slice(-280));
    for (const p of lockedPaths) allowDelete(p);
  } finally {
    await stop(s3);
    for (const d of ['00', '01']) {
      try { for (const p of fs.readdirSync(path.join(f3.cache, '.thumbcache', 'play', 'aa', d), { withFileTypes: true }).filter((x) => x.isFile())) allowDelete(path.join(f3.cache, '.thumbcache', 'play', 'aa', d, p.name)); } catch { /* 夹具目录已清理 */ }
    }
  }
}

async function scram(s, user, pass, src) {
  const host = `${lanIp()}:${s.port}`;
  const send = (url, body, headers) => s.read(url, { src, host, method: 'POST', headers: { 'sec-fetch-site': 'same-origin', ...(headers || {}) }, body });
  const ch = await send('/api/admin/challenge', { user });
  if (ch.status !== 200) return { status: ch.status, text: ch.text };
  const { nonce, salt, iterations } = ch.json;
  const cnonce = crypto.randomBytes(18).toString('base64url');
  const K = crypto.pbkdf2Sync(pass, Buffer.from(salt, 'base64'), iterations, 32, 'sha256');
  const ck = crypto.createHmac('sha256', K).update('Client Key').digest();
  const sk = crypto.createHash('sha256').update(ck).digest();
  const sv = crypto.createHmac('sha256', K).update('Server Key').digest();
  const msg = [user, cnonce, nonce, salt, String(iterations), cnonce + nonce].join('|');
  const ph = crypto.createHmac('sha256', sk).update(msg).digest();
  const proof = Buffer.alloc(32); for (let i = 0; i < 32; i++) proof[i] = ck[i] ^ ph[i];
  const lg = await send('/api/admin/login', { user, cnonce, nonce, proof: proof.toString('base64') });
  return { status: lg.status, sid: lg.json && lg.json.sid, text: lg.text, src, expectSig: crypto.createHmac('sha256', sv).update(msg).digest('base64') };
}
function cookieOf(res) { return (res.headers['set-cookie'] || [''])[0].split(';')[0]; }
async function account(s, name, pass) {
  const c = await s.read('/api/login', { method: 'POST', body: { name, password: pass } });
  if (c.status !== 200) throw new Error('登录失败 ' + name + ' ' + c.text);
  const cookie = cookieOf(c);
  const call = (url, opt) => s.read(url, { src: '127.0.0.5', host: `${lanIp()}:${s.port}`, ...(opt || {}), headers: { cookie, ...((opt && opt.headers) || {}) } });
  return { c, get: () => call('/api/list?dir=') };
}
async function kickTests() {
  console.log('\n== D1 显式踢出各入口同时撤销对应账号内容会话 ==');
  const f = fixture('kick');
  fs.writeFileSync(path.join(f.data, 'folders.json'), JSON.stringify({ folders: [{ name: '夹具', path: f.data, users: ['alice', 'bruno', 'carol'] }], overrides: {} }));
  const s = await launch(f, 8974, {});
  const local = { 'sec-fetch-site': 'same-origin' };
  const D = (sid, q, src) => s.read('/api/admin/session' + q, { src, host: `${lanIp()}:${s.port}`, method: 'DELETE', headers: { 'sec-fetch-site': 'same-origin', ...(sid ? { 'x-admin-sid': sid } : {}) } });
  const status = async (a) => { const r = await a.get(); return r.status; };
  try {
    for (const [u, p] of [['alice', 'AlicePass1'], ['bruno', 'BrunoPass1'], ['carol', 'CarolPass1']]) {
      let r = await s.read('/api/users', { method: 'POST', headers: local, body: { name: u, password: p } });
      ok(r.status === 200, '创建 ' + u, r.text);
      r = await s.read('/api/users', { method: 'POST', headers: local, body: { action: 'role', name: u, role: 'admin' } });
      ok(r.status === 200, u + ' 升为远程管理员', r.text);
    }
    await s.read('/api/admin/config', { method: 'POST', headers: local, body: { remoteEnabled: true } });
    let r = await s.read('/api/admin/config', { method: 'POST', headers: local, body: { perms: { kickOthers: true, kickBatch: false, sessionsView: true } } });
    ok(r.status === 200, '开启测试所需踢出权限', r.text.slice(0, 180));

    // 1. ?sid 精确目标 alice: alice 的所有管理会话和内容会话失效, 其他管理会话和内容会话仍在.
    const a1 = await scram(s, 'alice', 'AlicePass1', '127.0.0.7'); ok(a1.status === 200 && a1.sid && a1.expectSig, 'alice 管理会话 A1', a1.text);
    const a2 = await scram(s, 'alice', 'AlicePass1', '127.0.0.8'); ok(a2.status === 200 && a2.sid, 'alice 管理会话 A2 (不同源 IP)', a2.text);
    const b = await scram(s, 'bruno', 'BrunoPass1', '127.0.0.9'); ok(b.status === 200 && b.sid, '旁路账号 bruno 管理会话');
    const ca = await account(s, 'alice', 'AlicePass1'); const cb = await account(s, 'bruno', 'BrunoPass1');
    ok(await status(ca) === 200 && await status(cb) === 200, '踢出前双方内容会话可读 (阳性对照)');
    r = await s.read('/api/admin/sessions', { src: '127.0.0.9', host: `${lanIp()}:${s.port}`, headers: { 'x-admin-sid': b.sid, 'sec-fetch-site': 'same-origin' } });
    const targetSid = r.json && r.json.sessions.find((x) => x.user === 'alice' && x.ip === '127.0.0.7');
    ok(r.status === 200 && Boolean(targetSid && targetSid.sid), '远程管理员从会话列表读取 alice A1 的 12 位标识', r.text.slice(0, 220));
    if (targetSid && targetSid.sid) {
      r = await D(b.sid, '?sid=' + targetSid.sid, b.src); ok(r.status === 200, '远程管理员按 sid 踢 alice A1', r.text);
      ok(await status(ca) === 401, '按 sid 踢出后 alice 旧 fb-sid 401', await status(ca));
      const gone = await s.read('/api/admin/sessions', { src: '127.0.0.7', host: `${lanIp()}:${s.port}`, headers: { 'x-admin-sid': a1.sid, 'sec-fetch-site': 'same-origin' } });
      ok(gone.status === 401, '按 sid 踢出后被踢管理会话 401', gone.status);
      let still = await s.read('/api/admin/sessions', { src: '127.0.0.8', host: `${lanIp()}:${s.port}`, headers: { 'x-admin-sid': a2.sid, 'sec-fetch-site': 'same-origin' } });
      ok(still.status === 200, '同账号其它管理会话不被按 sid 误删', still.status);
      ok(await status(cb) === 200, '其他账号 bruno 内容会话正常', await status(cb));
    }

    // 2. ?others=1 远程自踢 bruno (没有其他人被删除, 但 bruno 内容会话也应失效).
    const cbNew = await account(s, 'alice', 'AlicePass1');
    ok(await status(cbNew) === 200, 'alice 重新登录内容成功 (阳性对照)');
    r = await D(b.sid, '?others=1', b.src); ok(r.status === 200 && r.json.count === 1, '远程自己 others=1 只清 bruno 当前会话', r.text);
    ok(await status(cb) === 401, '远程 others=1 自踢后 bruno 旧 fb-sid 401', await status(cb));
    ok(await status(cbNew) === 200, '远程 others=1 不误伤其他账号 alice 内容会话', await status(cbNew));
    const goneB = await s.read('/api/admin/sessions', { src: '127.0.0.9', host: `${lanIp()}:${s.port}`, headers: { 'x-admin-sid': b.sid, 'sec-fetch-site': 'same-origin' } });
    ok(goneB.status === 401, '远程 others=1 后 bruno 旧管理 sid 401', goneB.status);

    // 3. 本机 others=1: 清所有管理会话及其对应账号内容; 新登录 alice 和 bruno 作阳性对照.
    const a3 = await scram(s, 'alice', 'AlicePass1', '127.0.0.7'); ok(a3.status === 200, 'alice 重新建立管理会话');
    const b3 = await scram(s, 'bruno', 'BrunoPass1', '127.0.0.9'); ok(b3.status === 200, 'bruno 重新建立管理会话');
    const clA = await account(s, 'alice', 'AlicePass1'); const clB = await account(s, 'bruno', 'BrunoPass1');
    ok(await status(clA) === 200 && await status(clB) === 200, '本机批量下线的阳性对照: 两账号内容可读');
    r = await s.read('/api/admin/session?others=1', { method: 'DELETE', headers: local });
    ok(r.status === 200 && r.json.count >= 2, '本机 others=1 清掉包含 alice/bruno 在内的所有管理会话', r.text);
    ok(await status(clA) === 401 && await status(clB) === 401, '本机 others=1 同时撤销两账号旧内容会话', JSON.stringify([await status(clA), await status(clB)]));

    // 4. 远程用 ?user=自己 自踢: 即便账号有其它管理会话, 当前操作仍撤销该账号内容.
    const a4 = await scram(s, 'alice', 'AlicePass1', '127.0.0.7'); ok(a4.status === 200, 'alice 自踢前管理登录');
    const b4 = await scram(s, 'bruno', 'BrunoPass1', '127.0.0.9'); ok(b4.status === 200, 'bruno 再登录作为其他账号对照');
    const ca4 = await account(s, 'alice', 'AlicePass1'); const cb4 = await account(s, 'bruno', 'BrunoPass1');
    ok(await status(ca4) === 200 && await status(cb4) === 200, '远程自踢阳性对照: 两账号内容有效');
    r = await D(a4.sid, '?user=ALICE', a4.src); ok(r.status === 200, '远程以大小写变体指定自己 ?user=ALICE', r.text);
    ok(await status(ca4) === 401, '远程带 ?user=自己 后该账号旧 fb-sid 401', await status(ca4));
    ok(await status(cb4) === 200, '远程带 ?user=自己 不撤销 bruno 内容', await status(cb4));
    const otherAdmin = await s.read('/api/admin/sessions', { src: '127.0.0.9', host: `${lanIp()}:${s.port}`, headers: { 'x-admin-sid': b4.sid, 'sec-fetch-site': 'same-origin' } });
    ok(otherAdmin.status === 200 && Array.isArray(otherAdmin.json.sessions) && !otherAdmin.json.sessions.some((x) => x.user === 'alice'), '远程 ?user=自己 撤回该账号管理会话', `${otherAdmin.status} ${otherAdmin.text.slice(0, 200)}`);
  } finally { await stop(s); }
}

try {
  await directPlay();
  await kickTests();
} finally {
  for (const child of kids) { try { child.kill(); } catch { /* */ } }
  await sleep(200);
  restoreDenials();
  if (!process.env.LSP0_KEEP) try { fs.rmSync(OUT, { recursive: true, force: true }); } catch { /* */ }
}
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
