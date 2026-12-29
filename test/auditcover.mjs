/* T-20261230-10 (A-05): audit coverage for content login/logout, play start/cancel,
   generic-hook target for users actions, and "play ack is not audited".

   Self-contained isolated instance: random loopback port, temporary data/cache/logs/
   localappdata/media dirs, runtime-random account name and passwords. Never touches the
   real 8787 instance, real config/, real logs/ or baseline accounts.

   Flow (real HTTP, no server mocking):
     create temp content user via local /api/users
     -> POST /api/login success -> POST /api/login wrong password (401)
     -> POST /api/logout -> POST /api/login again (success)
     -> GET /api/play/status (no audit row)
     -> POST /api/play/start (tiny H.264/AAC mp4, ffmpeg-generated)
     -> POST /api/play/cancel -> POST /api/play/ack (audit line count unchanged)
     -> read <logs>/admin-audit.log JSONL and assert action/target/user/ok/status/reason/ip
        plus no password and no session cookie value in the whole file.

   Usage: node test/auditcover.mjs
   Requires ffmpeg on PATH or AUDIT_FFMPEG. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/auditcover.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const FFMPEG = process.env.AUDIT_FFMPEG || 'ffmpeg';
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
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function lanIp() {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.1';
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-auditcover-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logsDir = path.join(tmpRoot, 'logs');
const lapDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'media');
for (const d of [dataDir, cacheDir, logsDir, lapDir, mediaDir]) fs.mkdirSync(d, { recursive: true });

/* One shared root whose rel is MEDIA/<file>. */
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MEDIA', path: mediaDir }], overrides: {},
}, null, 2), 'utf8');

let srv = null;
let port = 0;
let srvOut = '';

function cleanupTmp() {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); return; } catch (_) { /* retry after kill */ }
  }
}

async function main() {
  /* ---------------- fixtures ---------------- */
  const clipName = 'clip.mp4';
  const rel = 'MEDIA/' + clipName;
  const clipPath = path.join(mediaDir, clipName);
  const gen = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc=duration=1:size=64x64:rate=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clipPath],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  if (gen.error || gen.status !== 0) {
    ok(false, 'fixture: ffmpeg 生成极小 mp4 失败 (需 ffmpeg 或 AUDIT_FFMPEG)', gen.error ? gen.error.message : String(gen.stderr || '').slice(0, 300));
    return;
  }
  ok(fs.existsSync(clipPath) && fs.statSync(clipPath).size > 100, 'fixture: 临时媒体目录生成极小 H.264/AAC mp4');

  const userName = 'audit_' + crypto.randomBytes(4).toString('hex');
  const userPass = 'Pw-' + crypto.randomBytes(12).toString('hex');
  const wrongPass = 'Wr-' + crypto.randomBytes(12).toString('hex');

  /* ---------------- isolated server ---------------- */
  port = await freePort();
  const LHOST = '127.0.0.1:' + port;
  const LAN_HOST = lanIp() + ':' + port;
  srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port),
      LANSHELF_DATA: dataDir,
      LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: logsDir,
      LOCALAPPDATA: lapDir,
      BROWSE_ROOT: '',
      SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => { srvOut += d; });
  srv.stderr.on('data', (d) => { srvOut += d; });

  function req(opt) {
    const o = Object.assign({ method: 'GET', path: '/', src: '127.0.0.1', host: LHOST, headers: {}, body: null }, opt);
    const payload = o.body === null ? null : Buffer.from(JSON.stringify(o.body), 'utf8');
    const headers = Object.assign({ Host: o.host }, o.headers);
    if (payload) {
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = payload.length;
    }
    return new Promise((resolve) => {
      const r = http.request({
        host: '127.0.0.1', port, path: o.path, method: o.method,
        localAddress: o.src, headers,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch (_) { /* non-JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      });
      r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
      if (payload) r.write(payload);
      r.end();
    });
  }

  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try {
      const r = await req({ path: '/api/config', headers: { 'Sec-Fetch-Site': 'same-origin' } });
      up = r.status === 200;
    } catch (_) { /* not ready */ }
  }
  ok(up, '实例: 隔离临时服务已启动 (随机端口 ' + port + ')', srvOut.slice(-400));
  if (!up) return;

  const H = { 'Sec-Fetch-Site': 'same-origin' };
  const auditFile = path.join(logsDir, 'admin-audit.log');
  const auditRawLines = () => (fs.existsSync(auditFile)
    ? fs.readFileSync(auditFile, 'utf8').split(/\r?\n/).filter((l) => l.length > 0)
    : []);

  /* ---------------- 1. create temp content user (local admin API) ---------------- */
  let r = await req({ method: 'POST', path: '/api/users', host: LHOST, headers: H, body: { name: userName, password: userPass } });
  ok(r.status === 200 && r.json && Array.isArray(r.json.users) && r.json.users.some((u) => u.name === userName),
    '设置: 本机 POST /api/users 创建临时内容账号 (运行时随机名与口令)', r.status + ' ' + r.text.slice(0, 160));

  /* ---------------- 2. content login success / failure / logout / re-login ---------------- */
  r = await req({ method: 'POST', path: '/api/login', src: '127.0.0.2', host: LAN_HOST, headers: H, body: { name: userName, password: userPass } });
  const setCk = r.headers && r.headers['set-cookie'];
  const ck = (Array.isArray(setCk) ? String(setCk[0] || '') : String(setCk || '')).split(';')[0];
  ok(r.status === 200 && r.json && r.json.ok === true && r.json.user === userName && /^fb-sid=/.test(ck),
    '内容登录: 正确口令 -> 200 ok:true + fb-sid', r.status + ' ' + r.text.slice(0, 160));
  const sid1 = ck.slice('fb-sid='.length);

  r = await req({ method: 'POST', path: '/api/login', src: '127.0.0.2', host: LAN_HOST, headers: H, body: { name: userName, password: wrongPass } });
  ok(r.status === 401 && r.json && /用户名或密码不正确/.test(String(r.json.error || '')),
    '内容登录: 错误口令 -> 401', r.status + ' ' + r.text.slice(0, 160));

  r = await req({ method: 'POST', path: '/api/logout', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({}, H, { Cookie: ck }) });
  ok(r.status === 200 && r.json && r.json.ok === true, '内容登出: 带会话 Cookie -> 200 ok:true', r.status + ' ' + r.text.slice(0, 160));

  r = await req({ path: '/api/config', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({}, H, { Cookie: ck }) });
  ok(r.status === 401, '内容登出: 旧会话 Cookie 立即失效 (401)', r.status);

  r = await req({ method: 'POST', path: '/api/login', src: '127.0.0.2', host: LAN_HOST, headers: H, body: { name: userName, password: userPass } });
  const setCk2 = r.headers && r.headers['set-cookie'];
  const ck2 = (Array.isArray(setCk2) ? String(setCk2[0] || '') : String(setCk2 || '')).split(';')[0];
  ok(r.status === 200 && r.json && r.json.ok === true && /^fb-sid=/.test(ck2),
    '内容登录: 登出后重新登录 -> 200 新 fb-sid', r.status + ' ' + r.text.slice(0, 160));
  const sid2 = ck2.slice('fb-sid='.length);
  const VH = Object.assign({}, H, { Cookie: ck2 });
  const qrel = encodeURIComponent(rel);

  /* ---------------- 3. GET play status writes no audit ---------------- */
  const statusBefore = auditRawLines();
  r = await req({ path: '/api/play/status?rel=' + qrel + '&audio=0', src: '127.0.0.2', host: LAN_HOST, headers: VH });
  ok(r.status === 200 && r.json, '只读 GET /api/play/status -> 200', r.status + ' ' + r.text.slice(0, 160));
  ok(auditRawLines().length === statusBefore.length, '只读 GET /api/play/status 前后审计行数不变');

  /* ---------------- 4. play start / cancel / ack ---------------- */
  r = await req({ method: 'POST', path: '/api/play/start?rel=' + qrel + '&audio=0&retry=1', src: '127.0.0.2', host: LAN_HOST, headers: VH });
  ok(r.status === 200 && r.json, 'play/start: POST /api/play/start -> 200', r.status + ' ' + r.text.slice(0, 200));

  r = await req({ method: 'POST', path: '/api/play/cancel?rel=' + qrel + '&audio=0&from=page', src: '127.0.0.2', host: LAN_HOST, headers: VH });
  ok(r.status === 200 && r.json && typeof r.json.stopped === 'boolean' && typeof r.json.cancelled === 'boolean',
    'play/cancel: POST /api/play/cancel -> 200 stopped/cancelled', r.status + ' ' + r.text.slice(0, 200));

  const beforeAckRaw = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  r = await req({ method: 'POST', path: '/api/play/ack?rel=' + qrel + '&audio=0', src: '127.0.0.2', host: LAN_HOST, headers: VH });
  ok(r.status === 200 && r.json && typeof r.json.cleared === 'boolean', 'play/ack: POST /api/play/ack -> 200 cleared', r.status + ' ' + r.text.slice(0, 200));
  const afterAckRaw = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(afterAckRaw === beforeAckRaw, 'play/ack: ack 前后审计文件内容与行数完全不变');

  /* ---------------- 5. audit file assertions ---------------- */
  const raw = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(raw.length > 0, '审计: 隔离实例 admin-audit.log 已生成', auditFile);
  const rows = [];
  let badJson = 0;
  for (const line of raw.split(/\r?\n/)) {
    if (!line) continue;
    try { rows.push(JSON.parse(line)); } catch (_) { badJson++; }
  }
  ok(badJson === 0 && rows.length > 0, '审计: 全部行为合法 JSONL (' + rows.length + ' 行)');
  ok(!rows.some((x) => x.action === 'play/ack'), '审计: 无 action=play/ack 行');

  const loginOk = rows.find((x) => x.action === 'login' && x.ok === true && x.target === userName);
  ok(loginOk && loginOk.user === userName && loginOk.status === 200 && loginOk.ip === '127.0.0.2' && loginOk.via === 'content',
    '审计 login 成功: user/target=账号, ok:true, status:200, ip, via=content', JSON.stringify(loginOk));
  const loginFail = rows.find((x) => x.action === 'login' && x.ok === false && x.target === userName);
  ok(loginFail && loginFail.user === userName && loginFail.status === 401 && loginFail.reason === 'bad-credentials' && loginFail.ip === '127.0.0.2',
    '审计 login 失败: user/target=登录名, ok:false, status:401, reason=bad-credentials', JSON.stringify(loginFail));

  const logoutRow = rows.find((x) => x.action === 'logout');
  ok(logoutRow && logoutRow.target === userName && logoutRow.user === userName && logoutRow.ok === true && logoutRow.status === 200 && logoutRow.ip === '127.0.0.2' && logoutRow.via === 'content',
    '审计 logout: target/user=当前内容会话账号, ok:true, status:200', JSON.stringify(logoutRow));

  const userSet = rows.find((x) => x.action === 'users.set' && x.target === userName);
  ok(userSet && userSet.ok === true && userSet.status === 200,
    '审计 users.set (通用钩子): action=users.set, target=目标账号', JSON.stringify(userSet));

  const startRow = rows.find((x) => x.action === 'play/start' && x.target === rel);
  ok(startRow && startRow.user === userName && startRow.via === 'content' && startRow.ok === true && startRow.status === 200 && startRow.ip === '127.0.0.2' && typeof startRow.reason === 'string' && startRow.reason.length > 0,
    '审计 play/start: target=rel, user=账号, ok:true, status:200, via=content, reason=' + (startRow && startRow.reason), JSON.stringify(startRow));

  const cancelRow = rows.find((x) => x.action === 'play/cancel' && x.target === rel);
  ok(cancelRow && cancelRow.user === userName && cancelRow.via === 'content' && cancelRow.ok === true && cancelRow.status === 200 && cancelRow.ip === '127.0.0.2' && typeof cancelRow.reason === 'string' && cancelRow.reason.length > 0,
    '审计 play/cancel: target=rel, user=账号, ok:true, status:200, via=content, reason=' + (cancelRow && cancelRow.reason), JSON.stringify(cancelRow));

  ok(!raw.includes(userPass) && !raw.includes(wrongPass), '审计全文不含登录口令 (成功口令与错误口令均不出现)');
  ok(!raw.includes(sid1) && !raw.includes(sid2) && !raw.includes('fb-sid='), '审计全文不含 fb-sid 会话令牌');

  /* Print redacted evidence lines (no password/cookie). */
  console.log('\n  --- redacted audit rows (JSONL, secrets already absent) ---');
  for (const x of [loginFail, loginOk, logoutRow, userSet, startRow, cancelRow]) {
    if (x) console.log('  ' + JSON.stringify(x));
  }
}

try {
  await main();
} catch (e) {
  fail++;
  console.log('  XX  套件异常: ' + (e && e.stack ? e.stack : e));
} finally {
  if (srv && srv.exitCode === null) {
    await new Promise((resolve) => {
      const t = setTimeout(() => { try { srv.kill('SIGKILL'); } catch (_) {} resolve(); }, 3000);
      srv.once('exit', () => { clearTimeout(t); resolve(); });
      try { srv.kill(); } catch (_) { clearTimeout(t); resolve(); }
    });
  }
  cleanupTmp();
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
