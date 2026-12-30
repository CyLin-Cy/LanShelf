/* 远程管理员通道的**安全性质**检查 (2026-10-21).
   与 admcheck.mjs 的分工:
     admcheck  = 功能对不对 (能不能登录, 角色生不生效, 会话能不能踢)
     admsec    = 攻击面收没收 (CSRF / rebinding / 枚举 / 爆破 / sid 泄漏 / 权限提升)
   为什么要单独一支: 上面每一条都是**静默**缺陷 -- 功能全绿, 只是门没关.
   改认证相关代码之后必须两支都跑.

   ⚠ 全程临时数据目录, 会建账号 / 开远程开关 / 故意把某个名字锁 15 分钟.
     绝对不能对着 8787 真实实例跑.

   "远程"怎么造: http.request({ localAddress: '127.0.0.2' }).
   Windows 整个 127.0.0.0/8 都在回环上, 服务端看到 remoteAddress=127.0.0.2,
   而 isLocalRequest 只认 127.0.0.1 -> 天然是"非本机". 想换源 IP 就换 127.0.0.x.

   ⚠ 顺序是有讲究的: 限速那两节会真的把某个名字锁 15 分钟, 所以排在最后,
     而且各自用**专门的一次性账号**. 前半段用来登录的账号(boss)一次都不许试错密码,
     否则第 11 节要做"重新登录读日志"时会撞上自己上半场留下的锁.

   用法: node test/admsec.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一段把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/admsec.mjs), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.SPORT || 8795);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

// ---------------------------------------------------------------- 发请求
function req(opt) {
  const o = Object.assign({ method: 'GET', path: '/api/config', src: '127.0.0.1', host: null, headers: {}, body: null, raw: null, port: PORT }, opt);
  const hostHdr = o.host || `127.0.0.1:${PORT}`;
  const payload = o.raw !== null ? Buffer.from(o.raw, 'utf8')
    : (o.body === null ? null : Buffer.from(JSON.stringify(o.body), 'utf8'));
  const headers = Object.assign({ Host: hostHdr }, o.headers);
  // 值可能是 undefined(比如登录失败时没有 sid): 直接塞进头表会抛 ERR_HTTP_INVALID_HEADER_VALUE,
  // 让"断言失败"变成"测试脚本崩了", 看不出到底哪一条不满足.
  for (const k of Object.keys(headers)) if (headers[k] === undefined || headers[k] === null) delete headers[k];
  if (payload) {
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = payload.length;
  }
  const t0 = Date.now();
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: o.port, path: o.path, method: o.method,
      localAddress: o.src, headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* HTML 错误页 */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json, ms: Date.now() - t0 });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null, ms: Date.now() - t0 }));
    if (payload) r.write(payload);
    r.end();
  });
}

// ---------------------------------------------------------------- SCRAM 客户端
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const hm = (k, m) => crypto.createHmac('sha256', k).update(m).digest();
const pbkdf2 = (pass, saltB64, iter) => crypto.pbkdf2Sync(String(pass), Buffer.from(saltB64, 'base64'), iter, 32, 'sha256');
const keysOf = (K) => {
  const clientKey = hm(K, 'Client Key');
  return { clientKey, storedKey: sha(clientKey), serverKey: hm(K, 'Server Key') };
};
const authMsg = (user, cnonce, snonce, saltB64, iter, combined) =>
  [user, cnonce, snonce, saltB64, String(iter), combined].join('|');
const b64url = (n) => crypto.randomBytes(n).toString('base64url');
function xor(a, b) { const o = Buffer.allocUnsafe(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i]; return o; }

function challenge(user, src, extra = {}) {
  return req({ method: 'POST', path: '/api/admin/challenge', src, headers: extra, body: { user } });
}

/** 完整登录. opt.tamper 可以篡改 proof(测畸形输入). 失败时也带 ms(给时序断言用). */
async function login(user, pass, src = '127.0.0.2', opt = {}) {
  const ch = await challenge(user, src, opt.headers || {});
  if (ch.status !== 200 || !ch.json || !ch.json.salt) return { status: ch.status, stage: 'challenge', json: ch.json, ms: ch.ms };
  const { nonce: snonce, salt: saltB64, iterations } = ch.json;
  const cnonce = opt.cnonce || b64url(18);
  const K = pbkdf2(pass, saltB64, iterations);
  const kk = keysOf(K);
  const A = authMsg(user, cnonce, snonce, saltB64, iterations, cnonce + snonce);
  const proof = xor(kk.clientKey, hm(kk.storedKey, A));
  const body = {
    user, cnonce, nonce: opt.nonce || snonce,
    proof: opt.tamper === 'junk' ? 'not-base64-@@@' : proof.toString('base64'),
  };
  if (opt.tamper === 'empty') body.proof = '';
  if (opt.tamper === 'short') body.proof = proof.subarray(0, 8).toString('base64');
  const lg = await req({ method: 'POST', path: '/api/admin/login', src, headers: opt.headers || {}, body });
  if (lg.status !== 200) return { status: lg.status, stage: 'login', json: lg.json, ms: lg.ms };
  const expect = hm(kk.serverKey, A).toString('base64');
  return { status: 200, sid: lg.json.sid, json: lg.json, serverSigOk: lg.json.serverSig === expect, ms: lg.ms };
}

// ---------------------------------------------------------------- 环境
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-sec-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }], overrides: {},
}, null, 2), 'utf8');

const lanIp = (() => {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.1';
})();
const LAN_HOST = `${lanIp}:${PORT}`;

let server = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      LANSHELF_DATA: dataDir,
      LANSHELF_CACHE: cacheDir,
      LANSHELF_LOG_DIR: dataDir,
      SEARCH_ENGINE: 'index',
      SHARP_DISABLE: '1',
      LIST_CACHE_TTL_MS: '150',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { const r = await req({ path: '/api/config', headers: { 'Sec-Fetch-Site': 'same-origin' } }); up = r.status === 200; } catch { /* 还没起 */ }
  }
  if (!up) throw new Error('测试服务没起来');

  const H = { 'Sec-Fetch-Site': 'same-origin' };   // 正常的同源页面请求头
  const admFile = path.join(dataDir, 'admin.json');
  const usersFile = path.join(dataDir, 'users.json');
  const secretFile = path.join(dataDir, 'admin-secret.key');
  const auditFile = path.join(dataDir, 'admin-audit.log');

  /* 迁移测试的等待助手 (2026-11-21 flaky 修复).
     旧写法: 写老配置后固定 sleep(1200) 再 GET. 服务端 getAdminCfg 是 1 秒节流 + mtime 戳缓存,
     而测试用 writeFileSync 原地写 (服务端写入走 rename), 本机实测约 46% 概率 mtime 戳不推进,
     于是 1.2 秒后仍命中 stamp === adminCfgStamp 早退, 读到上一次 POST 的内存配置 -> flaky.
     新写法: 轮询 GET 直到读到期望值或超时, 不依赖固定等待; 判据仍由调用方的 ok() 出结果.
     timeout 5000ms 远大于 1 秒节流, 即使碰到慢盘也有余量. */
  /* ⚠ 2026-12-10 二次修: 轮询本身不够.
     服务端 getAdminCfg 有两条早退 -- 1 秒节流 与 mtime 比对. 若 mtime 没推进, 轮询 5 秒
     也永远读到旧值 (这就是之前 5 次里 2 次红的真因; 轮询只是把"固定等 1.2 秒"换成
     "有界等 5 秒", 没解决根因). 本机实测连续 20 次原地写只有 11 次真的推进 mtime.
     真正的解药是写完显式 utimes: 让 mtime 一定变, 两条早退都失效.
     轮询仍然保留 -- 1 秒节流还在, 写完立刻 GET 会命中节流缓存. */
  function writeAdminJson(file, obj) {
    fs.writeFileSync(file, JSON.stringify(obj, null, 2));
    const t = new Date(Date.now() + 1000);
    try { fs.utimesSync(file, t, t); } catch (_) { /* 退化为旧行为 */ }
  }
  async function awaitAdminPerms(match) {
    const deadline = Date.now() + 5000;
    let last = null;
    while (Date.now() < deadline) {
      last = await req({ path: '/api/admin/config', headers: H });
      if (last.status === 200 && match(last.json && last.json.remotePerms)) return last;
      await sleep(120);
    }
    return last;
  }

  // ============================================================ 1
  console.log('\n== 1. 出厂状态: 默认关闭 + 不发明文 ==');
  let r = await req({ path: '/api/config', headers: H });
  ok(r.status === 200 && r.json.admin && r.json.admin.remoteEnabled === false,
    '没配过 admin.json 时远程管理是关的(fail closed)', r.text.slice(0, 160));
  ok(!fs.existsSync(admFile), '不预先生成 admin.json(写配置时才落盘)');

  // 建号接口固定给 viewer(见 server.js 建号分支), 角色要单走一次 action:'role'
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'alice', password: 'secret123' } });
  ok(r.status === 200 && r.json.users.length === 1, '建 alice', r.text.slice(0, 160));
  ok(r.json.users[0].role === 'viewer', '新账号默认 viewer(建号时给不了管理员)', r.json.users[0].role);
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'boss', password: 'bosspass123' } });
  ok(r.status === 200 && r.json.users.length === 2, '建 boss(下半场都用它登录)', r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'role', name: 'alice', role: 'admin' } });
  ok(r.status === 200, 'alice 升 admin', r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'role', name: 'boss', role: 'admin' } });
  ok(r.status === 200, 'boss 升 admin', r.text.slice(0, 120));

  const usersRaw = fs.readFileSync(usersFile, 'utf8');
  ok(!usersRaw.includes('secret123') && !usersRaw.includes('bosspass123'), 'users.json 里没有明文口令');
  ok(/storedKey/.test(usersRaw) && /serverKey/.test(usersRaw) && !/"hash"\s*:/.test(usersRaw),
    'users.json 存的是 storedKey/serverKey(旧 hash 字段已迁走)');
  // PBKDF2 出来的 K 绝不能再落盘一次: 拿到 K 就等于拿到长期密钥(能离线伪造 proof)
  const u0 = JSON.parse(usersRaw).users.find((u) => u.name === 'alice');
  const K = crypto.pbkdf2Sync('secret123', Buffer.from(u0.salt, 'hex'), u0.iterations, 32, 'sha256');
  ok(!usersRaw.includes(K.toString('hex')), 'users.json 里没有存 PBKDF2 的 K');

  // ============================================================ 2
  console.log('\n== 2. CSRF: 凭据不能被浏览器自动附带 ==');
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { remoteEnabled: true } });
  ok(r.status === 200, '本机打开远程管理', r.text);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: H });
  ok(r.status === 401, '远程不带任何凭据 401', r.status);

  const L = await login('boss', 'bosspass123');
  ok(L.status === 200 && Boolean(L.sid), '远程登录拿到 sid', JSON.stringify(L.json).slice(0, 160));
  const SID = L.sid;
  const AUTH = Object.assign({ 'X-Admin-Sid': SID }, H);

  // ① 换成 Cookie: 服务端只认自定义头, 浏览器自动附带的 cookie 一点用没有
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ Cookie: 'X-Admin-Sid=' + SID }, H) });
  ok(r.status === 401, 'sid 放在 Cookie 里无效(浏览器自动附带的那条路被堵死)', r.status);

  // ② Basic 也不能顶替管理会话: 否则一个 <form> 就能带着凭据打到管理接口
  const basic = 'Basic ' + Buffer.from('boss:bosspass123').toString('base64');
  r = await req({ method: 'POST', path: '/api/admin/config', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ Authorization: basic }, H), body: { remoteEnabled: false } });
  ok(r.status === 401 || r.status === 403, '远程用 Basic 顶替管理会话被拒', r.status);

  // ③ 表单能发出来的形态: 没有自定义头 / Content-Type 是 urlencoded
  r = await req({ method: 'POST', path: '/api/admin/config', src: '127.0.0.2', host: LAN_HOST, headers: H, raw: 'remoteEnabled=false' });
  ok(r.status !== 200, '没有 X-Admin-Sid 的裸表单 POST 改不了配置', r.status);
  r = await req({
    method: 'POST', path: '/api/admin/login', src: '127.0.0.2', host: LAN_HOST,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, raw: 'user=boss&proof=x',
  });
  ok(r.status !== 200, 'urlencoded 表单打登录接口拿不到会话', r.status);

  // ④ 跨站标记
  for (const site of ['cross-site', 'same-site', 'none']) {
    r = await req({
      path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST,
      headers: { 'X-Admin-Sid': SID, 'Sec-Fetch-Site': site, Origin: 'http://evil.example.com' },
    });
    ok(r.status === 401, `Sec-Fetch-Site: ${site} + 外站 Origin 被拒`, r.status);
  }

  // ============================================================ 3
  console.log('\n== 3. DNS rebinding: Host 白名单 ==');
  for (const h of ['evil.example.com', `evil.example.com:${PORT}`, 'rebind.127.0.0.1.nip.io', 'localhost.evil.com']) {
    r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: h, headers: AUTH });
    ok(r.status === 401, `Host=${h} 被拒`, r.status);
  }
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: 'evil.example.com', headers: H, body: { user: 'boss' } });
  ok(r.status === 401, '诱骗页面连挑战都拿不到(不该先给 salt)', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: { 'X-Admin-Sid': SID, Origin: 'http://evil.example.com', 'Sec-Fetch-Site': 'same-origin' } });
  ok(r.status === 401, 'Host 对但 Origin 是外站 -> 拒', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: { 'X-Admin-Sid': SID, Origin: `http://${LAN_HOST}`, 'Sec-Fetch-Site': 'same-origin' } });
  ok(r.status === 200, 'Host 与 Origin 自洽(真页面)放行', r.status + ' ' + r.text.slice(0, 120));

  // ============================================================ 4
  console.log('\n== 4. 账号枚举: 存在与不存在不可区分 ==');
  const ca = await challenge('alice', '127.0.0.2', H);
  const cb = await challenge('no-such-user', '127.0.0.2', H);
  ok(ca.status === 200 && cb.status === 200, '两者都 200', ca.status + '/' + cb.status);
  ok(JSON.stringify(Object.keys(ca.json).sort()) === JSON.stringify(Object.keys(cb.json).sort()),
    '响应字段集合完全一致', Object.keys(cb.json).join(','));
  ok(ca.json.iterations === cb.json.iterations, 'iterations 一致(都是 150000)', cb.json.iterations);
  ok(String(ca.json.salt).length === String(cb.json.salt).length,
    'salt 长度一致(都是 16 字节 salt 的 base64)', ca.json.salt.length + ' vs ' + cb.json.salt.length);
  ok(typeof ca.json.nonce === 'string' && ca.json.nonce.length === cb.json.nonce.length, 'nonce 长度一致');
  const cb2 = await challenge('no-such-user', '127.0.0.2', H);
  ok(cb2.json.salt === cb.json.salt, '不存在的账号每次同一份诱饵盐(确定性, 反复问也长不出信息)');
  const cc = await challenge('alice', '127.0.0.2', H);
  ok(cc.json.salt === ca.json.salt, '(对照)真账号的盐也是确定的');

  const e1 = await login('alice', 'wrongpass', '127.0.0.2');
  const e2 = await login('no-such-user', 'wrongpass', '127.0.0.2');
  ok(e1.status === 401 && e2.status === 401, '错误口令 / 不存在的账号 都是 401', e1.status + '/' + e2.status);
  ok(e1.json.error === e2.json.error && e1.json.code === e2.json.code, '错误文案与 code 逐字相同', e2.json.error);
  // 时序: 服务端不跑 PBKDF2(用 storedKey 验), 所以"账号存在"不该更慢.
  // 阈值放宽到 4 倍 + 40ms -- 这条只抓"有人在服务端加了 hashPassword"这种大改动.
  ok(e1.ms < Math.max(150, e2.ms * 4 + 40), `错口令耗时 ${e1.ms}ms 与不存在账号 ${e2.ms}ms 同量级`);

  // ============================================================ 5
  console.log('\n== 5. 挑战一次性 + 绑定来源 ==');
  const ch1 = await challenge('alice', '127.0.0.2', H);
  const cnonce = b64url(18);
  const saltB64 = ch1.json.salt;
  const kk = keysOf(pbkdf2('secret123', saltB64, ch1.json.iterations));
  const Am = authMsg('alice', cnonce, ch1.json.nonce, saltB64, ch1.json.iterations, cnonce + ch1.json.nonce);
  const proof = xor(kk.clientKey, hm(kk.storedKey, Am)).toString('base64');
  r = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.2', headers: H, body: { user: 'alice', cnonce, nonce: ch1.json.nonce, proof } });
  ok(r.status === 200, '第一次用这个 nonce 成功', r.status);
  r = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.2', headers: H, body: { user: 'alice', cnonce, nonce: ch1.json.nonce, proof } });
  ok(r.status === 401, '同一个 nonce 再来一次被拒(重放保护)', r.status);
  // 换源 IP 提交别人拿到的挑战
  const ch2 = await challenge('alice', '127.0.0.2', H);
  const cn2 = b64url(18);
  const A2 = authMsg('alice', cn2, ch2.json.nonce, ch2.json.salt, ch2.json.iterations, cn2 + ch2.json.nonce);
  const p2 = xor(kk.clientKey, hm(kk.storedKey, A2)).toString('base64');
  r = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.4', host: LAN_HOST, headers: H, body: { user: 'alice', cnonce: cn2, nonce: ch2.json.nonce, proof: p2 } });
  ok(r.status === 401, '别人(换源 IP)拿到的挑战用不了', r.status);

  // ============================================================ 6
  console.log('\n== 6. 畸形 / 篡改的 proof 不会打崩服务 ==');
  ok((await login('alice', 'secret123', '127.0.0.2', { tamper: 'junk' })).status === 401, 'proof 不是合法 base64 -> 401');
  ok((await login('alice', 'secret123', '127.0.0.2', { tamper: 'empty' })).status === 401, 'proof 为空 -> 401');
  ok((await login('alice', 'secret123', '127.0.0.2', { tamper: 'short' })).status === 401, 'proof 长度不对 -> 401(不是抛异常)');
  ok((await login('alice', 'secret123', '127.0.0.2', { nonce: 'x'.repeat(200) })).status === 401, '乱编 nonce -> 401');
  r = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.2', headers: H, body: { user: 'alice' } });
  ok(r.status === 401, '字段全缺 -> 401', r.status);
  r = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.2', headers: H, raw: '{坏JSON' });
  ok(r.status === 400 || r.status === 401, '坏 JSON -> 4xx, 服务仍活着', r.status);
  r = await req({ path: '/api/config', headers: H });
  ok(r.status === 200, '上面这一串之后服务仍然正常响应');

  // ============================================================ 7
  console.log('\n== 7. 权限提升: 远程管理员不能自己发管理员 ==');
  /* 2026-11-17: whoami 无前端调用方已删(议题 F); 会话有效性改用 /api/admin/sessions 探. */
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: AUTH });
  ok(r.status === 200, '(前置)boss 的远程会话仍然有效', r.status);
  r = await req({ method: 'POST', path: '/api/users', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { action: 'role', name: 'alice', role: 'admin' } });
  ok(r.status === 403, '远程会话改角色一律 403(只有本机能授予)', r.status + ' ' + r.text.slice(0, 120));
  // 矩阵 D1: 远程只能管 viewer, 碰不到 admin 账号(删 / 改密码 / 降级都不行)
  r = await req({ method: 'POST', path: '/api/users', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { action: 'delete', name: 'alice' } });
  ok(r.status === 403, '远程删不了管理员账号', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/users', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { name: 'alice', password: 'hijacked123' } });
  ok(r.status === 403, '远程改不了管理员账号的密码(否则等于账号接管)', r.status);
  // 但"只能管 viewer"不等于焊死: 远程建一个 viewer 再删掉, 这条要通
  r = await req({ method: 'POST', path: '/api/users', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { name: 'tempviewer', password: 'tempviewer1' } });
  ok(r.status === 200, '远程能新建普通账号(矩阵 D1: 能管 viewer)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/users', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { action: 'delete', name: 'tempviewer' } });
  ok(r.status === 200, '远程能删普通账号', r.status);
  // 远程也改不了"远程开关"本身: 否则攻破一次就等于永久打开入口
  r = await req({ method: 'POST', path: '/api/admin/config', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { remoteEnabled: false } });
  ok(r.status === 403, '远程改不了远程开关', r.status);

  /* 7b (2026-10-21 建, 2026-10-24 C 档反转): 修完那个"同名函数互相覆盖"的静默失效之后, 两边都要钉住.
     ① 纯显示/运维配置 -> 远程管理员能改(否则远程管理等于没用, 设置页那句"你可以在这里改别的设置"
        也是空话);
     ② 共享内容**整个**不给远程(2026-10-24 C 档用户定案): 磁盘枚举 403 之外, /api/roots POST
        对远程一律 403 -- 原来"能改已有条目"的细粒度放行随"远程藏共享文件夹分区"一起废除,
        前端已把分区整个藏掉, 服务端留半扇门就是口径不一致;
     ③ /api/browseopts 的改(POST)也只认本机(它作用于主界面文件列表, 与远程开关同性质);
        读(GET)仍放行. */
  console.log('\n== 7b. 管理接口的边界: 配置能远程改, 共享内容整个不能 ==');
  /* 2026-11-17: 原来这里探的是 POST /api/theme(默认主题写接口). 那个接口全仓无 UI 调用方,
     已按议题 E 删除; look 闸现在只剩 /api/covers, 探针换过去, "纯显示配置能远程改"的语义不变. */
  r = await req({ method: 'POST', path: '/api/covers', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { covers: ['1'] } });
  ok(r.status === 200, '远程管理员能改封面名单(纯显示配置, look 闸)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/browse', src: '127.0.0.2', host: LAN_HOST, headers: AUTH });
  ok(r.status === 403, '远程枚举不了磁盘目录(/api/browse 只认本机)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/roots', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }, { name: 'EVIL', path: 'Z:\\' }] } });
  ok(r.status === 403, '远程加不了新的共享文件夹(加个指向盘符根的根 = 整块磁盘可浏览)', r.status + ' ' + r.text.slice(0, 120));
  /* C 档后这两条连"等价写法/改已有条目"一起 403: 一刀在 readJsonBody 之后, 所有解析之前,
     远程不再有"合法保存"这回事. 原来那条"尾接 \. 不误拦"的回归钉子随之失效 -- 拦的根本
     不是写法, 是远程这个身份. */
  r = await req({ method: 'POST', path: '/api/roots', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') + '\\..' }] } });
  ok(r.status === 403, '远程换已有条目的路径也是 403(整个只读)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/roots', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') + '\\.' }] } });
  ok(r.status === 403, '尾接 \\. 指同一个目录也 403(C 档不看写法, 只看身份)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/roots', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }] } });
  ok(r.status === 403, '远程连改名/改权限也不行了(2026-10-24 C 档: 共享内容整个回本机)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/browseopts', src: '127.0.0.2', host: LAN_HOST, headers: AUTH, body: { hideSystem: true } });
  ok(r.status === 403, '远程改不了"隐藏系统文件夹"(作用于主界面, 只认本机)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/browseopts', src: '127.0.0.2', host: LAN_HOST, headers: AUTH });
  ok(r.status === 200, '远程仍能读浏览选项(GET 不收)', r.status + ' ' + r.text.slice(0, 120));
  // 反向对照: 本机这两条必须还能用, 否则就是把功能焊死了
  r = await req({ path: '/api/browse', headers: H });
  ok(r.status === 200 && Array.isArray(r.json && r.json.dirs), '本机浏览目录照旧可用', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/roots', headers: H, body: { folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }] } });
  ok(r.status === 200, '本机改共享文件夹照旧可用', r.status + ' ' + r.text.slice(0, 120));

  /* 2026-11-22 批C: 系统目录身份与隐藏偏好分离. 临时根下造 $RECYCLE.BIN 与普通目录,
     两态各请求一次 /api/browse, 只查接口字段; 跑完还原 roots 与 browseopts. */
  {
    const sysRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-sysroot-'));
    fs.mkdirSync(path.join(sysRoot, 'normal'));
    fs.mkdirSync(path.join(sysRoot, '.sys-target'));
    fs.writeFileSync(path.join(sysRoot, '.sys-target', 'sysjunction.txt'), 'x');
    fs.mkdirSync(path.join(sysRoot, '.link-target'));
    fs.writeFileSync(path.join(sysRoot, '.link-target', 'link.txt'), 'x');
    const sysDirs = ['$RECYCLE.BIN', 'System Volume Information', 'rEcOvErY', 'Boot', '$WinREAgent', '$Windows.~BT', '$Windows.~WS', '$SysReset', 'Config.Msi'];
    for (const n of sysDirs) {
      fs.mkdirSync(path.join(sysRoot, n));
      fs.writeFileSync(path.join(sysRoot, n, 'marker.txt'), 'x');
    }
    const sysNames = sysDirs.concat(['Documents and Settings']);
    // 系统盘根目录的 Documents and Settings 是 Hidden+System junction, Dirent.isDirectory() 为 false.
    fs.symlinkSync(path.join(sysRoot, '.sys-target'), path.join(sysRoot, 'Documents and Settings'), 'junction');
    fs.symlinkSync(path.join(sysRoot, '.link-target'), path.join(sysRoot, 'normalLink'), 'junction');
    const cfgBefore = await req({ path: '/api/config', headers: H });
    const optsBefore = await req({ path: '/api/browseopts', headers: H });
    const foldersBefore = cfgBefore.json && cfgBefore.json.folders;
    r = await req({ method: 'POST', path: '/api/roots', headers: H,
      body: { folders: [{ name: 'SYSROOT', path: sysRoot }] } });
    ok(r.status === 200, '批C 夹具: 本机挂上临时系统目录根', r.status + ' ' + r.text.slice(0, 120));
    const browse = async (hideSystem, hidden) => {
      await req({ method: 'POST', path: '/api/browseopts', headers: H, body: { hideSystem } });
      const q = '/api/browse?path=' + encodeURIComponent(sysRoot) + (hidden ? '&hidden=1' : '');
      return req({ path: q, headers: H });
    };
    const sysOf = (res) => ((res.json && res.json.dirs) || []).filter((x) => sysNames.includes(String(x.name)));
    const normalOf = (res) => ((res.json && res.json.dirs) || []).filter((x) => String(x.name) === 'normal');
    const normalLinkOf = (res) => ((res.json && res.json.dirs) || []).filter((x) => String(x.name) === 'normalLink');
    const onHidden = await browse(true, true);
    const offHidden = await browse(false, true);
    const offDefault = await browse(false, false);
    const onDefault = await browse(true, false);
    ok(onHidden.status === 200 && offHidden.status === 200
      && sysOf(onHidden).length === sysNames.length && sysOf(onHidden).every((x) => x.sys === true)
      && sysOf(offHidden).length === sysNames.length && sysOf(offHidden).every((x) => x.sys === true),
      '批C 身份与偏好分离: 隐藏系统开关开与关, /api/browse 都给全部系统目录发 sys:true',
      JSON.stringify({ on: sysOf(onHidden), off: sysOf(offHidden) }));
    ok(offDefault.status === 200 && sysOf(offDefault).length === sysNames.length
      && sysOf(offDefault).every((x) => x.sys === true)
      && onDefault.status === 200 && sysOf(onDefault).length === 0,
      '批C 过滤集合: 关开关默认可见, 开开关默认全部过滤',
      JSON.stringify({ off: sysOf(offDefault).length, on: sysOf(onDefault).length }));
    ok(normalOf(onHidden).length === 1 && normalOf(offHidden).length === 1
      && normalOf(onHidden)[0].sys === undefined && normalOf(offHidden)[0].sys === undefined,
      '批C 字段不扩散: 普通目录在两态下都不带 sys',
      JSON.stringify({ on: normalOf(onHidden), off: normalOf(offHidden) }));
    ok(normalLinkOf(onHidden).length === 1 && normalLinkOf(offHidden).length === 1
      && normalLinkOf(onHidden)[0].sys === undefined && normalLinkOf(offHidden)[0].sys === undefined,
      '批C 非系统 junction 对照: normalLink 在两态下都保留且不标 sys',
      JSON.stringify({ on: normalLinkOf(onHidden), off: normalLinkOf(offHidden) }));
    const etagRe = /^W\/"list2-[0-9a-f]{32}"$/;
    const listDefault = await req({ path: '/api/list?dir=SYSROOT', headers: H });
    const listDefaultNames = ((listDefault.json && listDefault.json.entries) || []).map((x) => String(x.name));
    ok(listDefault.status === 200 && listDefaultNames.includes('normal') && listDefaultNames.includes('normalLink')
      && !sysNames.some((n) => listDefaultNames.includes(n)),
      '主界面 /api/list: hideSystem=true 时过滤全部 10 个系统目录 (含 junction 形式 Documents and Settings), 普通 junction 保留',
      JSON.stringify(listDefaultNames));
    const etagOn = String(listDefault.headers.etag || '');
    ok(etagRe.test(etagOn), '主界面 /api/list: 返回内容哈希弱 ETag W/"list2-<32位哈希>"', etagOn);
    const listDefault304 = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': etagOn }) });
    ok(listDefault304.status === 304 && listDefault304.text === '' && listDefault304.headers.etag === etagOn,
      '主界面 /api/list: 相同内容 ETag 的 If-None-Match 返回 304 且正文为空',
      `${listDefault304.status} len=${listDefault304.text.length} etag=${listDefault304.headers.etag}`);
    const listOldFormat = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': 'W/"list-1234-s-a"' }) });
    ok(listOldFormat.status === 200 && listOldFormat.headers.etag === etagOn && etagRe.test(String(listOldFormat.headers.etag || '')),
      '主界面 /api/list: 旧格式 list-* ETag 不命中, 返回 200 和新格式 ETag',
      `${listOldFormat.status} etag=${listOldFormat.headers.etag}`);
    await req({ method: 'POST', path: '/api/browseopts', headers: H, body: { hideSystem: false } });
    const listOff = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': etagOn }) });
    const listOffNames = ((listOff.json && listOff.json.entries) || []).map((x) => String(x.name));
    const etagOff = String(listOff.headers.etag || '');
    ok(listOff.status === 200 && listOffNames.includes('normal') && listOffNames.includes('normalLink')
      && sysNames.every((n) => listOffNames.includes(n)),
      '主界面 /api/list: hideSystem=false 时 10 个系统目录 (含 junction) 全部列出, 普通 junction 保留',
      JSON.stringify(listOffNames));
    ok(etagRe.test(etagOff) && etagOff !== etagOn,
      '主界面 /api/list: hideSystem 切换后携带旧 ETag 返回 200, 新内容 ETag 不同',
      `on=${etagOn} off=${etagOff}`);
    const listOff304 = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': etagOff }) });
    ok(listOff304.status === 304 && listOff304.text === '' && listOff304.headers.etag === etagOff,
      '主界面 /api/list: hideSystem=false 列表相同 ETag 返回 304',
      `${listOff304.status} etag=${listOff304.headers.etag}`);
    await req({ method: 'POST', path: '/api/browseopts', headers: H, body: { hideSystem: true } });
    const listBack = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': etagOff }) });
    ok(listBack.status === 200 && listBack.headers.etag === etagOn,
      '主界面 /api/list: 切回 hideSystem=true 后旧 off ETag 返回 200, 内容哈希恢复为初始 ETag',
      `${listBack.status} etag=${listBack.headers.etag} want=${etagOn}`);
    const listRecOn = await req({ path: '/api/list?dir=SYSROOT&recursive=1&kind=', headers: H });
    const listRecOnNames = ((listRecOn.json && listRecOn.json.entries) || []).map((x) => String(x.name));
    ok(listRecOn.status === 200 && listRecOnNames.includes('link.txt')
      && !listRecOnNames.includes('marker.txt') && !listRecOnNames.includes('sysjunction.txt'),
      '主界面 /api/list 递归: hideSystem=true 时不进入系统目录与系统 junction, 非系统 junction 正常遍历',
      JSON.stringify(listRecOnNames));
    const etagRecOn = String(listRecOn.headers.etag || '');
    ok(etagRe.test(etagRecOn) && etagRecOn !== etagOn,
      '主界面 /api/list 递归: 返回独立内容哈希 ETag', etagRecOn);
    await req({ method: 'POST', path: '/api/browseopts', headers: H, body: { hideSystem: false } });
    const listRecOff = await req({ path: '/api/list?dir=SYSROOT&recursive=1&kind=', headers: Object.assign({}, H, { 'If-None-Match': etagRecOn }) });
    const listRecOffNames = ((listRecOff.json && listRecOff.json.entries) || []).map((x) => String(x.name));
    ok(listRecOff.status === 200 && listRecOffNames.includes('link.txt')
      && listRecOffNames.includes('marker.txt') && listRecOffNames.includes('sysjunction.txt'),
      '主界面 /api/list 递归: hideSystem=false 时进入系统目录与系统 junction, 非系统 junction 仍正常遍历',
      JSON.stringify(listRecOffNames));
    ok(listRecOff.headers.etag !== etagRecOn && etagRe.test(String(listRecOff.headers.etag || '')),
      '主界面 /api/list 递归: hideSystem 切换后旧递归 ETag 返回 200 和新 ETag',
      `${listRecOff.status} on=${etagRecOn} off=${listRecOff.headers.etag}`);

    await req({ method: 'POST', path: '/api/browseopts', headers: H, body: { hideSystem: true } });
    const childBase = await req({ path: '/api/list?dir=SYSROOT', headers: H });
    const etagChildBase = String(childBase.headers.etag || '');
    const normalDir = path.join(sysRoot, 'normal');
    const oldNormalMtime = ((childBase.json && childBase.json.entries) || []).find((x) => x.name === 'normal')?.mtime;
    const sysRootMtimeBefore = fs.statSync(sysRoot).mtimeMs;
    fs.writeFileSync(path.join(normalDir, 'child-change.txt'), 'x');
    const bumped = new Date(Number(oldNormalMtime) + 1500);
    try { fs.utimesSync(normalDir, bumped, bumped); } catch { /* writeFileSync 已改目录 mtime */ }
    const sysRootMtimeAfter = fs.statSync(sysRoot).mtimeMs;
    await sleep(220);
    const childChanged = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': etagChildBase }) });
    const newNormalMtime = ((childChanged.json && childChanged.json.entries) || []).find((x) => x.name === 'normal')?.mtime;
    ok(sysRootMtimeAfter === sysRootMtimeBefore,
      '主界面 /api/list ETag 夹具: 修改 normal 子目录后父目录 SYSROOT 的 mtime 不变',
      `${sysRootMtimeBefore} -> ${sysRootMtimeAfter}`);
    ok(childChanged.status === 200 && etagRe.test(String(childChanged.headers.etag || ''))
      && childChanged.headers.etag !== etagChildBase && newNormalMtime !== oldNormalMtime,
      '主界面 /api/list ETag: 父目录 mtime 不变但子项元数据变化, 服务端重算后旧 ETag 返回 200 和新 ETag',
      `${childChanged.status} base=${etagChildBase} new=${childChanged.headers.etag} normalMtime=${oldNormalMtime}->${newNormalMtime}`);
    const childChanged304 = await req({ path: '/api/list?dir=SYSROOT', headers: Object.assign({}, H, { 'If-None-Match': childChanged.headers.etag }) });
    ok(childChanged304.status === 304 && childChanged304.text === '' && childChanged304.headers.etag === childChanged.headers.etag,
      '主界面 /api/list ETag: 子项变化后的新 ETag 再次条件请求返回 304',
      `${childChanged304.status} etag=${childChanged304.headers.etag}`);
    if (foldersBefore) await req({ method: 'POST', path: '/api/roots', headers: H, body: { folders: foldersBefore } });
    if (optsBefore.json) await req({ method: 'POST', path: '/api/browseopts', headers: H, body: optsBefore.json });
    fs.rmSync(sysRoot, { recursive: true, force: true });
  }

  // ============================================================ 8
  console.log('\n== 8. sid 本身 ==');
  ok(typeof SID === 'string' && SID.length === 43 && /^[A-Za-z0-9_-]+$/.test(SID),
    'sid 是 32 字节 base64url(43 字符)', SID && SID.length);
  let leaked = [];
  for (const f of fs.readdirSync(dataDir)) {
    const p = path.join(dataDir, f);
    try {
      if (!fs.statSync(p).isFile()) continue;
      if (fs.readFileSync(p, 'utf8').includes(SID)) leaked.push(f);
    } catch { /* 二进制 / 读不了就算了 */ }
  }
  ok(leaked.length === 0, '数据目录里找不到明文 sid(内存只存 sha256)', leaked.join(','));
  ok(fs.existsSync(secretFile) && fs.readFileSync(secretFile, 'utf8').trim().length >= 32,
    'admin-secret.key 已生成且够长(只用于给未知账号造诱饵)');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.3', host: LAN_HOST, headers: AUTH });
  ok(r.status === 401, '同一个 sid 换源 IP 立即失效', r.status);
  const auditText = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(auditText.includes('session.ip-mismatch'), '换 IP 这件事进了审计(给用户留线索)', auditText.slice(-200));
  ok(auditText.includes('admin.login') && auditText.includes('"ok":false'), '成功/失败登录都进了审计');
  ok(!auditText.includes('secret123') && !auditText.includes('bosspass123'), '审计里没有口令');
  ok(!auditText.includes(SID), '审计里没有明文 sid');

  // ============================================================ 9
  console.log('\n== 9. 远程读日志要脱敏 ==');
  // 测试服务不重定向 stdout(那是托盘干的), 所以这份日志文件得自己造一份:
  // 内容里刻意放盘符绝对路径 + 一行 users.json, 正好对上两条脱敏规则.
  const logFile = path.join(dataDir, 'server.out.log');
  fs.writeFileSync(logFile, [
    '2026-10-21 10:00:00 服务已启动, 数据目录 C:\\Users\\someone\\AppData\\Local\\LanShelf\\data',
    '2026-10-21 10:00:01 扫描根目录 E:\\Media\\Movies',
    '2026-10-21 10:00:02 已读取 users.json: 2 个账号',
    '2026-10-21 10:00:03 就绪 http://127.0.0.1:' + PORT,
  ].join('\n') + '\n', 'utf8');

  r = await req({ path: '/api/log?src=out', headers: H });
  const localLog = (r.status === 200) ? String((r.json && r.json.text) || '') : '';
  ok(r.status === 200 && localLog.includes('C:\\Users\\someone'), '本机读到的是原文(含盘符绝对路径)', r.status + ' len=' + localLog.length);

  // 这里刻意**不重新登录**: 127.0.0.2 在上面几节里为了测畸形 proof 已经错了 8 次,
  // 正处在指数退避窗口里(再登会先吃 429), 而且那本来也不是这一节要测的东西.
  const AUTH2 = AUTH;
  r = await req({ path: '/api/log?src=out', src: '127.0.0.2', host: LAN_HOST, headers: AUTH2 });
  const remoteLog = (r.status === 200) ? String((r.json && r.json.text) || '') : '';
  ok(r.status === 200, '远程管理员也能读(但给的是脱敏版)', r.status);
  ok(Boolean(r.json && r.json.redacted === true), '响应里明确标了 redacted=true');
  ok(!/[A-Za-z]:\\/.test(remoteLog), '远程那份里没有盘符绝对路径',
    (remoteLog.match(/[A-Za-z]:\\[^\s"']*/) || [''])[0].slice(0, 80));
  ok(remoteLog.includes('...\\'), '路径被换成了 ...\\文件名 的形式(不是整行删掉)', remoteLog.slice(0, 160));
  ok(remoteLog.indexOf('users.json') < 0, '账号相关那行被整行丢掉');
  ok(!r.json || r.json.file === undefined, '远程不给日志文件的绝对路径');

  // ============================================================ 10
  console.log('\n== 10. 爆破: IP 退避 ==');
  // 专门的一次性名字, 不和上半场任何账号共用 -- 否则分不清 429 是 IP 挡的还是名字锁的
  const ipVictim = 'ip-victim-no-such';
  let got429 = false, tries = 0;
  for (let i = 0; i < 12 && !got429; i++) {
    const x = await login(ipVictim, 'wrong-' + i, '127.0.0.9', { headers: H });
    tries++;
    if (x.status === 429) got429 = true;
  }
  ok(got429, `同一个 IP 连续错 ${tries} 次后开始 429(前 5 次免费, 之后指数退避)`, tries);
  ok(tries >= 6, '不是第一次错就挡(正常手滑不该被立刻锁)', tries);
  r = await challenge(ipVictim, '127.0.0.9', H);
  ok(r.status === 429, '被退避的 IP 连挑战接口一起挡(不然还能拿 salt 离线撞)', r.status);
  ok(/秒/.test((r.json && r.json.error) || ''), '429 文案带剩余秒数', (r.json && r.json.error));
  // 换个 IP + 换个名字: 立刻可用, 说明退避确实是按来源算的
  r = await challenge('ip-other-no-such', '127.0.0.10', H);
  ok(r.status === 200, '换 IP 换名字立刻可用(不误伤别人)', r.status);

  // ============================================================ 11
  console.log('\n== 11. 爆破: 用户名跨 IP 锁定 ==');
  // 每个 IP 只错 1 次(远低于免费的 5 次), 只有"用户名"这一层能拦住这种分布式撞库
  const userVictim = 'user-victim-no-such';
  let locked = false, n11 = 0;
  for (let i = 0; i < 14 && !locked; i++) {
    const src = '127.0.0.' + (11 + i);      // 每个 IP 只用一次, 互不重叠
    const x = await login(userVictim, 'x' + i, src, { headers: H });
    n11++;
    if (x.status === 429) locked = true;
  }
  ok(locked, `${n11} 次分散在不同 IP 的尝试后被锁(用户名这一份是跨 IP 的)`, n11);
  r = await challenge(userVictim, '127.0.0.40', H);
  ok(r.status === 429, '换一个全新 IP 也依然被锁(分布式撞库拦得住)', r.status);
  r = await challenge('zed-no-such', '127.0.0.40', H);
  ok(r.status === 200, '锁定只针对那个名字, 不波及其他账号', r.status);

  // ============================================================ 12
  console.log('\n== 12. 关掉远程 = 立刻关门 ==');
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { remoteEnabled: false } });
  ok(r.status === 200 && r.json.remoteEnabled === false, '本机关闭远程管理', r.text);
  ok(JSON.parse(fs.readFileSync(admFile, 'utf8')).remoteEnabled === false, 'admin.json 落盘就是 false');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: AUTH2 });
  ok(r.status === 401 || r.status === 403, '已有会话立即失效', r.status);
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: H, body: { user: 'boss' } });
  ok([401, 403, 429].includes(r.status), '已有会话的 IP 回挑战也进不去(401 会话 / 403 remote-off / 429 退避都算关门)', r.status);
  // 用干净 IP + 干净名字单独验一次 remote-off 的 code: 上一条可能被退避 429 抢在前面,
  // 那也算关了门, 但看不出"关的是哪道门".
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.50', host: LAN_HOST, headers: H, body: { user: 'fresh-no-such' } });
  ok(r.status === 403 && r.json && r.json.code === 'remote-off', '连挑战都回到 remote-off', r.status + ' ' + (r.json && r.json.code));
  r = await req({ path: '/api/config?full=1', headers: H });
  ok(r.status === 200 && r.json.me.viaLocal === true, '本机不受影响', r.status);

  // ============================================================ 13
  // 远程管理员权限项(2026-10-31 落码, 样板 mockup-remote-perms.html 定稿).
  // 第 12 节把远程关了, 这里重新打开, 用干净 IP 127.0.0.11 登录(9/10 节的退避不波及它).
  console.log('\n== 13. 远程管理员权限项 ==');
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { remoteEnabled: true } });
  ok(r.status === 200 && r.json.remotePerms && r.json.remotePerms.log === true
    && r.json.remotePerms.roots === false && r.json.remotePerms.grantRole === false,
    '远程权限: admin.json 缺省迁移=现行为(GET 回读全部权限项, def=改闸前的线上行为)', r.text.slice(0, 200));
  ok(JSON.parse(fs.readFileSync(admFile, 'utf8')).remotePerms
    && JSON.parse(fs.readFileSync(admFile, 'utf8')).remotePerms.logRaw === false,
    '远程权限: admin.json 缺省迁移=现行为(落盘即含 remotePerms)', '');
  /* X1 迁移(v2 落码): 老 admin.json 没有 cache 字段时, cache 要取**旧 look 的值**, 而不是吃
     缺省 true -- 否则"把 look 关过的机器"升级之后缓存权限会自己打开, 等于升级悄悄放权.
     做法: 直接往 admin.json 写一个"无 cache 且 look:false"的老形状, 等 getAdminCfg 的
     1 秒节流 + mtime 戳过去再 GET 回读(不必重启进程). */
  {
    const old = JSON.parse(fs.readFileSync(admFile, 'utf8'));
    old.remotePerms = Object.assign({}, old.remotePerms, { look: false });
    delete old.remotePerms.cache;
    delete old.permLog;
    writeAdminJson(admFile, old);
    r = await awaitAdminPerms((p) => p && p.cache === false && p.look === false);
    ok(r.status === 200 && r.json.remotePerms.cache === false && r.json.remotePerms.look === false,
      '远程权限: 老配置无 cache 字段 → 继承旧 look 的值(不让升级悄悄放权)',
      JSON.stringify(r.json && r.json.remotePerms));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
      body: { perms: { look: true, cache: true } } });
  }
  /* X1b (2026-11-17): play 从 cache 拆出后的迁移. 老文件没有 play 时不能吃缺省 true,
     要继承 cache 的值: cache 关 -> play 关, cache 开 -> play 开. 两方向都测, 否则只测一边
     会让"升级悄悄放权"或"升级悄悄收权"漏过去. */
  {
    const old = JSON.parse(fs.readFileSync(admFile, 'utf8'));
    old.permVer = 1;
    old.remotePerms = Object.assign({}, old.remotePerms, { look: true, cache: false });
    delete old.remotePerms.play;
    delete old.permLog;
    writeAdminJson(admFile, old);
    r = await awaitAdminPerms((p) => p && p.cache === false && p.play === false);
    ok(r.status === 200 && r.json.remotePerms.cache === false && r.json.remotePerms.play === false,
      '远程权限: 老配置无 play 字段 -> 继承 cache=false(不让升级悄悄放权)',
      JSON.stringify(r.json && r.json.remotePerms));

    const old2 = JSON.parse(fs.readFileSync(admFile, 'utf8'));
    old2.permVer = 1;
    old2.remotePerms = Object.assign({}, old2.remotePerms, { look: true, cache: true });
    delete old2.remotePerms.play;
    delete old2.permLog;
    writeAdminJson(admFile, old2);
    r = await awaitAdminPerms((p) => p && p.cache === true && p.play === true);
    ok(r.status === 200 && r.json.remotePerms.cache === true && r.json.remotePerms.play === true,
      '远程权限: 老配置无 play 字段 -> 继承 cache=true(不让升级悄悄收权)',
      JSON.stringify(r.json && r.json.remotePerms));

    r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
      body: { perms: { look: true, cache: true, search: true, play: true } } });
    ok(r.status === 200 && r.json.remotePerms.play === true,
      '远程权限: 迁移测试收尾把 play 恢复为开', r.text.slice(0, 160));
  }
  let L13 = await login('boss', 'bosspass123', '127.0.0.11');
  ok(L13.status === 200 && Boolean(L13.sid), 'boss 重新登录(干净 IP)', L13.status);
  /* R13 用 let + sid 可变(2026-11-16 真全部下线): others=1 现在连发起者自己那条一起清,
     自踢后旧 sid 作废, 必须重新登录刷新 L13.sid 才能继续后续断言. */
  let sid13 = L13.sid;
  const R13 = (o) => req(Object.assign({ src: '127.0.0.11', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': sid13 }, H) }, o));

  /* T-20261230-19 (A-12): 回环 TCP + 局域网 Host + 有效 X-Admin-Sid 的管理会话应被 requireAdmin 放行. */
  const L12 = await login('boss', 'bosspass123', '127.0.0.1', { headers: Object.assign({ Host: LAN_HOST }, H) });
  ok(L12.status === 200 && Boolean(L12.sid), 'A-12: 回环 TCP 来源 + Host 局域网地址 + 有效凭据的管理登录 200', L12.status);
  const H12 = Object.assign({ 'X-Admin-Sid': L12.sid }, H);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.1', host: LAN_HOST, headers: H12 });
  ok(r.status === 200 && r.json && Array.isArray(r.json.sessions), 'A-12: 回环来源携带有效 X-Admin-Sid 访问管理 API 200 (此前 loopback 短路 401)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/config?full=1', src: '127.0.0.1', host: LAN_HOST, headers: H12 });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === false && r.json.me.user === 'boss', 'A-12: 该会话按远程管理员身份计 (viaLocal=false, user=boss), 不升级为本机免密', JSON.stringify(r.json && r.json.me));
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.1', host: 'evil.example:' + PORT, headers: H12 });
  ok(r.status === 401 || r.status === 403, 'A-12: 同会话配错误 Host 仍被拒 (hostAllowed 闸保留)', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.1', host: LAN_HOST, headers: Object.assign({}, H12, { Origin: 'http://evil.example' }) });
  ok(r.status === 401 || r.status === 403, 'A-12: 同会话配跨站 Origin 仍被拒 (explicitCrossSite 闸保留)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/logout', src: '127.0.0.1', host: LAN_HOST, headers: H12 });
  ok(r.status === 200 && r.json && r.json.ok === true, 'A-12: 回环来源管理会话可正常 logout 200', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.1', host: LAN_HOST, headers: H12 });
  ok(r.status === 401 || r.status === 403, 'A-12: logout 后旧 sid 失效', r.status);

  // --- 闸的两腿: 远程改 perms 必须 403(不能给自己加权限), 本机随时可以 ---
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { perms: { roots: true } } });
  ok(r.status === 403 && /当前账号没有\[远程管理员权限\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 通道字段与权限字段的闸分开(perms 补丁远程一律 403)', r.status + ' ' + (r.json && r.json.error));
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { remoteEnabled: false } });
  ok(r.status === 403 && /开启或关闭远程管理需要\[远程管理\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 通道字段与权限字段的闸分开(chan 默认也只认本机)', r.status + ' ' + (r.json && r.json.error));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { look: false, cache: false, search: false } } });
  ok(r.status === 200 && r.json.remotePerms.look === false,
    '远程权限: admPerm 闸的本机/远程两腿(本机改 perms 永远放行)', r.text.slice(0, 160));
  r = await R13({ method: 'POST', path: '/api/covers', body: { covers: ['1'] } });
  ok(r.status === 403 && /未开放\[(主题与封面|封面图)\]/.test((r.json && r.json.error) || ''),
    '远程权限: 外观与索引闸(look/cache/search)(look 关 → covers 403)', r.status);
  /* O1 拆项之后 cache 是独立一闸: 关着 look 时 thumbcache 早该 403, 这里单独验它 */
  r = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: 'clear' } });
  ok(r.status === 403 && /未开放\[缓存与清理\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 外观与索引闸(look/cache/search)(cache 关 → thumbcache 403)', r.status);
  r = await R13({ method: 'POST', path: '/api/searchcfg', body: { action: 'reindex' } });
  ok(r.status === 403 && /未开放\[搜索与索引\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 外观与索引闸(look/cache/search)(search 关 → searchcfg 403)', r.status);
  /* 只开 look 不开 cache: 封面名单能改, 缓存仍然挡住 -- 这是拆项的意义 */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { look: true } } });
  r = await R13({ method: 'POST', path: '/api/covers', body: { covers: ['1'] } });
  ok(r.status === 200, '远程权限: 外观与索引闸(look 开 → 远程可改封面名单)', r.status);
  r = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: 'clear' } });
  ok(r.status === 403, '远程权限: 外观与索引闸(只开 look 不开 cache → 缓存仍 403)', r.status);
  r = await req({ method: 'POST', path: '/api/covers', headers: H, body: { covers: ['1'] } });
  ok(r.status === 200, '远程权限: admPerm 闸的本机/远程两腿(look 关着本机 covers 照常 200)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { look: true, cache: true, search: true } } });

  /* 2026-11-17 拆项: /api/playcfg 只认 play, /api/thumbcache 只认 cache.
     三个 action 走同一道端点闸, 所以一组请求逐 action 打, 防止有人只搬其中一个分支;
     反向组合(cache 关 + play 开)是拆项的意义, 必须证明两边互不连带. */
  {
    const PLAY_BODIES = [
      { action: 'transcoder', transcoder: 'auto' },
      { action: 'probe' },
    ];
    const FFMPEG_BODY = { action: 'ffmpeg', path: '' };
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { play: false } } });
    ok(r.status === 200 && r.json.remotePerms.play === false,
      '远程权限: play 关 → 全局清单落盘 false', r.text.slice(0, 160));
    let bad = [];
    for (const b of PLAY_BODIES) {
      const q = await R13({ method: 'POST', path: '/api/playcfg', body: b });
      if (q.status !== 403 || !/当前账号没有\[视频播放\]操作权限/.test((q.json && q.json.error) || '')) {
        bad.push(b.action + ':' + q.status + ':' + ((q.json && q.json.error) || ''));
      }
    }
    ok(bad.length === 0, '远程权限: playcfg 非路径 action 在 play=false 时全部 403', bad.join(' | '));
    let q = await R13({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
    ok(q.status === 403, '远程权限: play=false 且 ffmpegPath 默认关时 ffmpeg 路径 403', q.status + ':' + ((q.json && q.json.error) || ''));

    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { play: true } } });
    ok(r.status === 200 && r.json.remotePerms.play === true,
      '远程权限: play 开 → 全局清单落盘 true', r.text.slice(0, 160));
    bad = [];
    for (const b of PLAY_BODIES) {
      const q = await R13({ method: 'POST', path: '/api/playcfg', body: b });
      if (q.status !== 200) bad.push(b.action + ':' + q.status + ':' + q.text.slice(0, 80));
    }
    ok(bad.length === 0, '远程权限: playcfg 非路径 action 在 play=true 时全部 200', bad.join(' | '));
    q = await R13({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
    ok(q.status === 403 && /\[FFmpeg 路径\]/.test((q.json && q.json.error) || ''), '远程权限: play=true 但 ffmpegPath 默认关时路径动作 403', q.status + ':' + ((q.json && q.json.error) || ''));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { ffmpegPath: true } } });
    ok(r.status === 200 && r.json.remotePerms.ffmpegPath === true, '远程权限: ffmpegPath 显式开启落盘 true', r.text.slice(0, 160));
    q = await R13({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
    ok(q.status === 200, '远程权限: ffmpegPath=true 时路径动作 200', q.status + ':' + q.text.slice(0, 80));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { ffmpegPath: false } } });
    ok(r.status === 200 && r.json.remotePerms.ffmpegPath === false, '远程权限: ffmpegPath 关闭落盘 false', r.text.slice(0, 160));

    r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
      body: { perms: { cache: false, play: true } } });
    ok(r.status === 200 && r.json.remotePerms.cache === false && r.json.remotePerms.play === true,
      '远程权限: 反向组合已设置(cache=false, play=true)', r.text.slice(0, 160));
    bad = [];
    /* 2026-11-17: reindex 已从 thumbcache 收归 /api/searchcfg(吃 [搜索与索引] 闸),
       不再属于这组"必须吃 cache 闸"的 action. */
    for (const a of ['clear', 'setDir', 'prevClear', 'prevOpen', 'prevMove',
      'auto', 'video', 'browse', 'engine', 'format']) {
      const q = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: a } });
      if (q.status !== 403 || !/未开放\[缓存与清理\]操作权限/.test((q.json && q.json.error) || '')) {
        bad.push(a + ':' + q.status);
      }
    }
    ok(bad.length === 0, '远程权限: thumbcache 非路径 action 在 cache=false 时仍全部 403', bad.join(' | '));
    q = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: 'sharp', path: '' } });
    ok(q.status === 403, '远程权限: cache=false 且 sharpPath 默认关时 sharp 路径 403', q.status + ':' + ((q.json && q.json.error) || ''));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { sharpPath: true } } });
    ok(r.status === 200 && r.json.remotePerms.sharpPath === true, '远程权限: sharpPath 显式开启落盘 true', r.text.slice(0, 160));
    q = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: 'sharp', path: '' } });
    ok(q.status === 200, '远程权限: cache=false 但 sharpPath=true 时 sharp 路径动作 200', q.status + ':' + q.text.slice(0, 80));
    q = await R13({ method: 'POST', path: '/api/thumbcache', body: { action: 'clear' } });
    ok(q.status === 403, '远程权限: sharpPath=true 不连带开放 cache 动作', q.status);
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { sharpPath: false } } });
    ok(r.status === 200 && r.json.remotePerms.sharpPath === false, '远程权限: sharpPath 关闭落盘 false', r.text.slice(0, 160));
    bad = [];
    for (const b of PLAY_BODIES) {
      const q = await R13({ method: 'POST', path: '/api/playcfg', body: b });
      if (q.status !== 200) bad.push(b.action + ':' + q.status);
    }
    ok(bad.length === 0, '远程权限: cache=false 但 play=true 时 playcfg 非路径 action 仍 200', bad.join(' | '));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
      body: { perms: { cache: true, play: true } } });
  }

  // --- 日志: log 关 → 403; logRaw 开 → 原文; 关 → 脱敏 ---
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { log: false } } });
  r = await R13({ path: '/api/log?src=out' });
  ok(r.status === 403 && /未开放\[运行日志\]查看权限/.test((r.json && r.json.error) || ''),
    '远程权限: 日志脱敏与原文开关(log 关 → 远程 403)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { log: true } } });
  r = await R13({ path: '/api/log?src=out' });
  ok(r.status === 200, '远程权限: 日志脱敏与原文开关(log 开 → 恢复 200)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { logRaw: true } } });
  r = await R13({ path: '/api/log?src=out' });
  const rawLog = (r.json && r.json.text) || '';
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { logRaw: false } } });
  r = await R13({ path: '/api/log?src=out' });
  const redLog = (r.json && r.json.text) || '';
  ok(redLog.includes('...\\') && !redLog.includes('users.json'),
    '远程权限: 日志脱敏与原文开关(logRaw 关 → 脱敏版照旧)', redLog.slice(0, 120));
  ok(rawLog.length >= redLog.length,
    '远程权限: 日志脱敏与原文开关(logRaw 开 → 原文不短于脱敏版)', rawLog.length + '/' + redLog.length);
  /* X2 服务端拒矛盾组合: 前端联动可以被绕过(curl 直接发这个组合), 服务端必须自己拦一次.
     两个方向的意图分开处理, 否则修好一边坏掉另一边:
       - 这次明确关 log -> 连带关 logRaw(与前端 drops 同向; 不这样写就永远关不掉日志)
       - 只发 logRaw 而 log 关着 -> 把 log 补上(开原文必带脱敏版) */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { log: false, logRaw: true } } });
  ok(r.status === 200 && !(r.json.remotePerms.logRaw && !r.json.remotePerms.log),
    '远程权限: 服务端拒矛盾组合(关 log 时 logRaw 被连带关掉, 不落盘)',
    JSON.stringify(r.json && r.json.remotePerms));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { logRaw: true } } });
  ok(r.status === 200 && r.json.remotePerms.log === true && r.json.remotePerms.logRaw === true,
    '远程权限: 服务端补一致组合(单发 logRaw 时 log 被补上)',
    JSON.stringify(r.json && r.json.remotePerms));
  /* A2 "最后修改": 改过 perms 才记, 只改通道字段不许把它抹掉 */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { log: true }, permNote: '开放 查看运行日志' } });
  ok(r.status === 200 && r.json.permLog && r.json.permLog.at > 0
    && r.json.permLog.note === '开放 查看运行日志',
    '远程权限: "最后修改"记下时间与那句摘要(前端 permNote)',
    JSON.stringify(r.json && r.json.permLog));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { idleMinutes: 10 } });
  ok(r.status === 200 && r.json.permLog && r.json.permLog.note === '开放 查看运行日志',
    '远程权限: 只改通道字段不覆盖"最后修改"', JSON.stringify(r.json && r.json.permLog));

  // --- 会话名单与踢人: 两项分开闸 ---
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'carol', password: 'carolpass1' } });
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'role', name: 'carol', role: 'admin' } });
  const LC = await login('carol', 'carolpass1', '127.0.0.12');
  ok(LC.status === 200 && Boolean(LC.sid), 'carol 第二个远程会话(造"别人")', LC.status);
  r = await R13({ path: '/api/admin/sessions' });
  ok(r.status === 200 && r.json.sessions.length === 1 && r.json.sessions[0].self,
    '远程权限: 会话名单与踢人分开闸(sessionsView 关 → 只看自己)', r.text.slice(0, 160));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { sessionsView: true } } });
  r = await R13({ path: '/api/admin/sessions' });
  ok(r.status === 200 && r.json.sessions.length === 2,
    '远程权限: 会话名单与踢人分开闸(sessionsView 开 → 全量名单)', r.text.slice(0, 160));
  r = await R13({ method: 'DELETE', path: '/api/admin/session?user=carol' });
  ok(r.status === 403 && /当前账号没有\[当前会话\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 会话名单与踢人分开闸(kickOthers 关 → 踢别人 403)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { kickOthers: true } } });
  r = await R13({ method: 'DELETE', path: '/api/admin/session?user=carol' });
  ok(r.status === 200, '远程权限: 会话名单与踢人分开闸(kickOthers 开 → 踢别人 200)', r.status + ' ' + r.text.slice(0, 120));

  /* --- 会话的三种下线粒度 + 同设备重登覆盖(2026-10-31) ---
     起因: 一个 IP 上攒了 4 条同名会话, 列表分不清哪条是谁; 而 DELETE 只能按用户名,
     远程分支里点"别人那行"删到的是自己, 本机分支又会把整个账号清光.
     这里钉住四件事: 列表带对外标识 / 同设备重登覆盖旧会话 / 按标识精确删一条 / others=1 真全部下线(2026-11-16 改, 含自己). */
  const LC2 = await login('carol', 'carolpass1', '127.0.0.12');
  const LC2b = await login('carol', 'carolpass1', '127.0.0.12');
  ok(LC2b.status === 200 && Boolean(LC2b.sid) && LC2b.sid !== LC2.sid,
    '会话粒度: 同设备(同 IP 同 UA)再登录发的是新 sid', LC2b.status);
  r = await req({ method: 'GET', path: '/api/admin/sessions', src: '127.0.0.12', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LC2.sid }, H) });
  ok(r.status === 401, '会话粒度: 同设备重登覆盖旧会话, 旧 sid 立刻失效', r.status);
  r = await req({ method: 'GET', path: '/api/admin/sessions', src: '127.0.0.12', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LC2b.sid }, H) });
  ok(r.status === 200, '会话粒度: 覆盖之后新 sid 正常可用', r.status);
  const LC3 = await login('carol', 'carolpass1', '127.0.0.14');
  ok(LC3.status === 200 && Boolean(LC3.sid), '会话粒度: carol 换设备(另一源 IP)登录 200', LC3.status);
  r = await R13({ path: '/api/admin/sessions' });
  const rows = (r.json && r.json.sessions) || [];
  const carolRows = rows.filter((s) => s.user === 'carol');
  ok(r.status === 200 && carolRows.length === 2,
    '会话粒度: 换设备的两条并存(覆盖只对同 IP 同 UA)', JSON.stringify(rows.map((s) => s.user + '@' + s.ip)));
  ok(rows.every((s) => /^[0-9a-f]{12}$/.test(String(s.sid || ''))) && rows.every((s) => 'ua' in s),
    '会话粒度: 列表每行都带对外标识 sid(12 位)与 ua 摘要字段', JSON.stringify(rows[0]));
  ok(rows.filter((s) => s.self).length === 1 && rows.filter((s) => s.self)[0].user === 'boss',
    '会话粒度: self 只在当前这条上', JSON.stringify(rows.map((s) => s.self)));
  r = await R13({ method: 'DELETE', path: '/api/admin/session?sid=not-a-sid' });
  ok(r.status === 400, '会话粒度: 畸形标识 400(不误删)', r.status);
  const kill = carolRows.find((s) => s.ip === '127.0.0.14');
  r = await R13({ method: 'DELETE', path: '/api/admin/session?sid=' + encodeURIComponent(kill.sid) });
  ok(r.status === 200, '会话粒度: 按标识删一条 200', r.status + ' ' + r.text.slice(0, 120));
  r = await R13({ path: '/api/admin/sessions' });
  const left = (r.json && r.json.sessions) || [];
  ok(left.filter((s) => s.user === 'carol').length === 1
    && left.filter((s) => s.user === 'carol')[0].ip === '127.0.0.12',
    '会话粒度: 精确删掉指定那一条, 同名的另一条不受影响',
    JSON.stringify(left.map((s) => s.user + '@' + s.ip)));
  r = await R13({ method: 'DELETE', path: '/api/admin/session?sid=' + encodeURIComponent(kill.sid) });
  ok(r.status === 200, '会话粒度: 重复删同一条 = 幂等 200(不是 4xx)', r.status);
  /* 真全部下线(2026-11-16): others=1 连发起者 boss 自己那条一起清. kickBatch 此时关着,
     按闸只清 boss 名下(含自己), carol 别人的会话保留. 自踢后旧 sid 作废 -> 重登刷新. */
  const bossBefore = (await R13({ path: '/api/admin/sessions' })).json.sessions.filter((s) => s.user === 'boss').length;
  r = await R13({ method: 'DELETE', path: '/api/admin/session?others=1' });
  ok(r.status === 200 && r.json && r.json.count === bossBefore,
    '会话粒度: others=1 清掉自己名下全部(含当前这条, count 含自己)',
    JSON.stringify({ bossBefore, count: r.json && r.json.count }));
  // 自踢证明: 旧 sid 立刻失效
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.11', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': sid13 }, H) });
  ok(r.status === 401, '会话粒度: 真全部下线后发起者旧 sid 立即 401(自己也下线了)', r.status);
  // 重登刷新 sid, 后续断言继续
  L13 = await login('boss', 'bosspass123', '127.0.0.11');
  sid13 = L13.sid;
  ok(Boolean(sid13), '会话粒度: 自踢后重新登录拿到新 sid', L13.status);
  r = await R13({ path: '/api/admin/sessions' });
  const last = (r.json && r.json.sessions) || [];
  const bossLeft = last.filter((s) => s.user === 'boss');
  ok(bossLeft.length === 1 && bossLeft[0].self,
    '会话粒度: 重登后自己名下只剩当前这条(旧的全被清)', JSON.stringify(last.map((s) => s.user + ':' + s.ip + ':' + s.self)));
  ok(last.some((s) => s.user === 'carol'),
    '会话粒度: 没开 kickBatch 时只扫自己名下(别人的 carol 归 kickOthers, 不顺手清)',
    JSON.stringify(last.map((s) => s.user)));

  // --- 审计: 读与删分开闸; 删完留痕 ---
  r = await R13({ path: '/api/admin/audit' });
  ok(r.status === 200, '远程权限: 审计读与删分开闸(audit 默认开 → 远程可读)', r.status);
  r = await R13({ method: 'DELETE', path: '/api/admin/audit' });
  ok(r.status === 403 && /删除审计未开放/.test((r.json && r.json.error) || ''),
    '远程权限: 审计读与删分开闸(auditDel 关 → DELETE 403)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { auditDel: true } } });
  r = await R13({ method: 'DELETE', path: '/api/admin/audit' });
  ok(r.status === 200, '远程权限: 审计读与删分开闸(auditDel 开 → DELETE 200)', r.status);
  r = await R13({ path: '/api/admin/audit' });
  ok(r.status === 200 && /admin\.audit\.clear/.test(r.json.text || ''),
    '远程权限: 审计读与删分开闸(删完留一条删除记录)', (r.json && r.json.text || '').slice(0, 160));

  // --- 内容组三闸: roots / browse / browseopts(2026-11-16 加回权限清单) ---
  r = await R13({ method: 'POST', path: '/api/roots', body: { folders: [] } });
  ok(r.status === 403 && /当前账号没有\[共享文件夹\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 内容组三闸(roots/browse/browseopts)(roots 关 → 403)', r.status);
  r = await R13({ path: '/api/browse' });
  ok(r.status === 403 && /当前账号没有\[显示服务器磁盘\]查看权限/.test((r.json && r.json.error) || ''),
    '远程权限: 内容组三闸(roots/browse/browseopts)(browse 关 → 403)', r.status);
  r = await R13({ method: 'POST', path: '/api/browseopts', body: { hideSystem: true } });
  ok(r.status === 403 && /当前账号没有\[隐藏系统文件夹\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 内容组三闸(roots/browse/browseopts)(browseopts 关 → 403)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { roots: true, browse: true, browseopts: true } } });
  /* 2026-11-16 反转: key 已回到 ADMIN_PERM_DEFAULTS, 本机硬发 browseopts:true 必须落盘.
     但它在 STRICT_NEW_KEYS 里 -- 老配置残留的 browseopts:true 不继承(见下一条断言). */
  ok(r.status === 200 && r.json.remotePerms.browseopts === true,
    '远程权限: browseopts 回到权限清单(本机开 → 落进 remotePerms)', r.text.slice(0, 160));
  r = await R13({ method: 'POST', path: '/api/roots', body: { folders: [] } });
  ok(r.status === 200, '远程权限: 内容组三闸(roots 开 → 远程可写)', r.status);
  r = await R13({ path: '/api/browse' });
  ok(r.status === 200, '远程权限: 内容组三闸(browse 开 → 远程列盘)', r.status);
  r = await R13({ method: 'POST', path: '/api/browseopts', body: { hideSystem: true } });
  ok(r.status === 200, '远程权限: 内容组三闸(browseopts 开 → 远程可改隐藏系统文件夹)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { roots: false, browse: false } } });

  // --- kickBatch 与 kickOthers 相互独立(2026-11-16 新增项) ---
  /* 设计意图: 两项各自授权, 不做联动也不要求先开对方. 所以"只开 kickBatch"时,
     others=1 必须能清掉别人的会话 -- 那条 if 的判据是 `!kickOthers && !kickBatch`.
     这条同时是"没有偷偷做成 AND"的锁: 若谁把条件写成 &&, 这里立刻红. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { kickOthers: false, kickBatch: true } } });
  ok(r.status === 200 && r.json.remotePerms.kickBatch === true && r.json.remotePerms.kickOthers === false,
    '远程权限: kickBatch 与 kickOthers 各自独立落盘', r.text.slice(0, 160));
  const batchR = await R13({ path: '/api/admin/sessions' });
  const batchRows = (batchR.json && batchR.json.sessions) || [];
  const beforeBatch = batchRows.filter((s) => s.user === 'carol').length;
  const bossNow = batchRows.filter((s) => s.user === 'boss').length;
  r = await R13({ method: 'DELETE', path: '/api/admin/session?others=1' });
  ok(r.status === 200 && r.json && r.json.count === beforeBatch + bossNow && beforeBatch > 0,
    '远程权限: 只开 kickBatch 一键清场含自己(count = 别人 + 自己, 不与 kickOthers 取 AND)',
    JSON.stringify({ beforeBatch, bossNow, count: r.json && r.json.count }));
  // 自踢后旧 sid 作废, 重登再验证清场结果
  L13 = await login('boss', 'bosspass123', '127.0.0.11');
  sid13 = L13.sid;
  r = await R13({ path: '/api/admin/sessions' });
  ok(((r.json && r.json.sessions) || []).filter((s) => s.user === 'carol').length === 0,
    '远程权限: kickBatch 清场后别人的会话真的没了(自己也被清后重登)',
    JSON.stringify(((r.json && r.json.sessions) || []).map((s) => s.user)));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { kickBatch: false, kickOthers: true } } });

  // --- 会话时限关掉之后: 新会话不过期(2026-11-16) ---
  /* T-20261230-19 (A-08): 时限字段变化后对全部在线会话应用新时限 (计时起点重置为变更时刻).
     关掉时已在线会话同样变为 Infinity; 重新开启时此前 Infinity 会话也变为有限值. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { sessTtl: false } });
  ok(r.status === 200 && r.json.sessTtl === false, '会话时限: 本机关掉 200', r.text.slice(0, 120));
  r = await R13({ path: '/api/admin/sessions' });
  const offSelf = (((r.json && r.json.sessions) || []).filter((s) => s.self)[0]) || {};
  ok(r.status === 200 && offSelf.idleUntil === null && offSelf.expiresAt === null, 'A-08: 关闭时限后此前已在线会话也应用 Infinity (idleUntil/expiresAt null)', JSON.stringify(offSelf));
  const LT = await login('carol', 'carolpass1', '127.0.0.15');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.15', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LT.sid }, H) });
  const ttlSelf = (((r.json && r.json.sessions) || []).filter((s) => s.self)[0]) || {};
  ok(r.status === 200 && ttlSelf.idleUntil === null && ttlSelf.expiresAt === null,
    '会话时限: 关掉后新会话不受空闲与绝对时限约束(idleUntil/expiresAt 为 null)',
    JSON.stringify({ idleUntil: ttlSelf.idleUntil, expiresAt: ttlSelf.expiresAt }));
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.15', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LT.sid }, H) });
  const ttlRows = ((r.json && r.json.sessions) || []).filter((s) => s.ip === '127.0.0.15');
  ok(ttlRows.length > 0 && ttlRows.every((s) => s.idleUntil === null && s.expiresAt === null),
    '会话时限: 新会话在名单里也如实给成 null, 不是 Infinity / 0; 关之前建的会话保持原时限',
    JSON.stringify(ttlRows.map((s) => s.idleUntil)));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { sessTtl: true } });
  const LT2 = await login('carol', 'carolpass1', '127.0.0.16');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.16', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LT2.sid }, H) });
  const ttlSelf2 = (((r.json && r.json.sessions) || []).filter((s) => s.self)[0]) || {};
  ok(r.status === 200 && Number.isFinite(ttlSelf2.idleUntil) && Number.isFinite(ttlSelf2.expiresAt),
    '会话时限: 开回来之后新会话重新有时限(不是关掉就永久失效)',
    JSON.stringify({ idleUntil: ttlSelf2.idleUntil, expiresAt: ttlSelf2.expiresAt }));
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.15', host: LAN_HOST,
    headers: Object.assign({ 'X-Admin-Sid': LT.sid }, H) });
  const backOld = (((r.json && r.json.sessions) || []).filter((s) => s.self)[0]) || {};
  ok(r.status === 200 && Number.isFinite(backOld.idleUntil) && Number.isFinite(backOld.expiresAt),
    'A-08: 重新开启时限后关时限期间登录的旧会话也变为有限 (不再保留 Infinity)',
    JSON.stringify(backOld));

  // --- perms 这道元权限: 开了之后远程才能改清单(2026-11-16) ---
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { perms: { kickBatch: true } } });
  ok(r.status === 403 && /当前账号没有\[远程管理员权限\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: perms 关时远程改不了清单(403 文案点名缺少哪一项)', r.status + ' ' + (r.json && r.json.error));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { perms: true } } });
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { perms: { kickBatch: true } } });
  ok(r.status === 200 && r.json.remotePerms.kickBatch === true,
    '远程权限: perms 开时远程能改清单(元权限生效)', r.status);
  /* 知情与留痕: 开了 perms 的远程也能把自己关掉(自我锁死), 这是选择权的一部分, 不是 bug.
     但它必须在审计里留下"谁改的", 否则事后查不出是谁动的清单. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { perms: false } } });
  const auditTxt = fs.readFileSync(auditFile, 'utf8');
  ok(/admin\.config/.test(auditTxt) && /perms:/.test(auditTxt),
    '远程权限: 改清单在审计里留了差异摘要(perms:...)', auditTxt.slice(-200));

  // --- 按账号分配(2026-11-16): 权限从一份变多份 ---
  /* 造两只管理员: Beta_A / Beta_B. A 单独给全开, B 不动(继承全局).
     要证明的是"同一时刻两个人拿到不同的能力", 而不只是"配置里存了两个对象". */
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'Beta_A', password: 'betaa12345' } });
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'role', name: 'Beta_A', role: 'admin' } });
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'Beta_B', password: 'betab12345' } });
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'role', name: 'Beta_B', role: 'admin' } });
  ok(r.status === 200, '按账号: 造出两只管理员(Beta_A / Beta_B)', r.status);
  /* 全局保持"常规"(5 项, logRaw 关) -- 这样"看得到原文"只能是 A 自己那份给的. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { log: true, audit: true, look: true, cache: true, search: true, logRaw: false, sessionsView: false, roots: false, browse: false } } });
  const LA = await login('Beta_A', 'betaa12345', '127.0.0.21');
  const LB = await login('Beta_B', 'betab12345', '127.0.0.22');
  const HA = { 'Sec-Fetch-Site': 'same-origin', 'X-Admin-Sid': LA.sid };
  const HB = { 'Sec-Fetch-Site': 'same-origin', 'X-Admin-Sid': LB.sid };
  const RA = (o) => req(Object.assign({ src: '127.0.0.21', host: LAN_HOST, headers: HA }, o));
  const RB = (o) => req(Object.assign({ src: '127.0.0.22', host: LAN_HOST, headers: HB }, o));
  ok(Boolean(LA.sid) && Boolean(LB.sid), '按账号: 两只账号都能登录', JSON.stringify([LA.status, LB.status]));
  /* 用 roots 当探针: 它在全局是关的, 只有"自己那份"能把它打开, 一眼看得出用的是哪份清单. */
  r = await RA({ method: 'POST', path: '/api/roots', body: { folders: [] } });
  ok(r.status === 403 && /当前账号没有\[共享文件夹\]操作权限/.test((r.json && r.json.error) || ''),
    '按账号: 未单独设置时继承全局(A 还没有自己那份 -> 403)', r.status + ' ' + (r.json && r.json.error));
  /* 给 A 单独一份: 从全局快照 + logRaw 打开. 请求体只发一个 key --
     服务端要拿"当前生效的那份"做基底, 只发 patch 才不会把别的项静默清成 false. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'Beta_A', perms: { roots: true } } });
  ok(r.status === 200 && r.json.userPerms && r.json.userPerms.Beta_A
    && r.json.userPerms.Beta_A.roots === true && r.json.remotePerms.roots === false,
    '按账号: 只给 Beta_A 开 roots, 全局那份不受影响',
    JSON.stringify({ u: r.json && r.json.userPerms, g: r.json && r.json.remotePerms && r.json.remotePerms.roots }));
  ok(r.json.userPerms.Beta_A.log === true && r.json.userPerms.Beta_A.audit === true,
    '按账号: 单独清单以"当前生效的那份"为基底(只发一个 key, 其余项不丢)',
    JSON.stringify(r.json.userPerms.Beta_A));
  r = await RA({ method: 'POST', path: '/api/roots', body: { folders: [] } });
  ok(r.status === 200, '按账号: Beta_A 有了自己那份就能改共享根', r.status);
  r = await RB({ method: 'POST', path: '/api/roots', body: { folders: [] } });
  ok(r.status === 403, '按账号: Beta_B 仍按全局走, 拿不到同样的能力', r.status);
  /* 首屏清单(2026-11-17): /api/config 必须带"调用人自己那份".
     少了它, 远程账号在自己那份收权后, 首屏渲染仍按全局清单判灰, 要进过 admin 分区才恢复. */
  r = await RA({ path: '/api/config' });
  ok(r.status === 200 && r.json.admin && r.json.admin.myPerms
    && r.json.admin.myPerms.roots === true && r.json.admin.myPerms.play === true
    && Object.keys(r.json.admin.myPerms).length === 21,
    '首屏清单: Beta_A 的 /api/config 带自己那份(21 键, roots=true, play=true)',
    JSON.stringify(r.json && r.json.admin && r.json.admin.myPerms));
  r = await RB({ path: '/api/config' });
  ok(r.status === 200 && r.json.admin && r.json.admin.myPerms === null,
    '首屏清单: 没单独设置的账号 myPerms=null(继承全局)', JSON.stringify(r.json && r.json.admin));
  r = await req({ path: '/api/config', headers: H });
  ok(r.status === 200 && r.json.admin && r.json.admin.myPerms === null,
    '首屏清单: 本机 myPerms=null(没有登录人)', JSON.stringify(r.json && r.json.admin));
  r = await req({ path: '/api/config', src: '127.0.0.23', host: LAN_HOST, headers: H });
  ok(r.status !== 200 ? !/myPerms/.test(r.text || '') : (r.json.admin && r.json.admin.myPerms === null),
    '首屏清单: 未登录远程拿不到权限表(401 且响应体无 myPerms)', r.status + ' ' + String(r.text).slice(0, 120));
  /* 名单本身: 远程有 perms 时能编辑别人(选 C 的知情), 但没 perms 时连改都改不了.
     这里验的是"别人的清单不会被顺手改掉". */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'Beta_B', perms: { sessionsView: true } } });
  ok(r.status === 200 && r.json.userPerms.Beta_B.sessionsView === true
    && r.json.userPerms.Beta_A.sessionsView !== true,
    '按账号: 改 Beta_B 不会连带动到 Beta_A', JSON.stringify(Object.keys(r.json.userPerms || {})));
  /* sessionsView 必须走 admPerm 的"自己那份优先"口径: 全局关时, 单独给 A 开 -> A 看全量,
     B 单独关 -> B 只看自己. 旧实现直接读全局 remotePerms, 按账号开关完全无效. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'Beta_A', perms: { sessionsView: true } } });
  ok(r.status === 200 && r.json.userPerms.Beta_A.sessionsView === true, '按账号: 单独给 Beta_A 开 sessionsView', r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'Beta_B', perms: { sessionsView: false } } });
  ok(r.status === 200 && r.json.userPerms.Beta_B.sessionsView === false, '按账号: 单独关 Beta_B 的 sessionsView', r.text.slice(0, 120));
  const sessA = await RA({ path: '/api/admin/sessions' });
  const sessB = await RB({ path: '/api/admin/sessions' });
  ok(sessA.status === 200 && sessB.status === 200
    && Array.isArray(sessA.json.sessions) && Array.isArray(sessB.json.sessions)
    && sessA.json.sessions.length > sessB.json.sessions.length && sessB.json.sessions.length >= 1,
    '按账号: sessionsView 自己那份生效(A 看全量, B 只看自己), 不读全局旁路',
    JSON.stringify({ a: sessA.json && sessA.json.sessions && sessA.json.sessions.length, b: sessB.json && sessB.json.sessions && sessB.json.sessions.length }));
  /* 目标必须真是一只管理员: 否则会凭空造出一条永远匹配不上任何人的清单. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'nobody_here', perms: { log: true } } });
  ok(r.status === 400, '按账号: 目标账号不存在 -> 400(不凭空建条目)', r.status + ' ' + (r.json && r.json.error));
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { name: 'plainviewer', password: 'viewer12345' } });
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'plainviewer', perms: { log: true } } });
  ok(r.status === 400, '按账号: 目标不是管理员 -> 400', r.status + ' ' + (r.json && r.json.error));
  /* 大小写: 用 beta_a 发, 应该落在 Beta_A 同一条上, 不能拆成第二条. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { permTarget: 'beta_a', perms: { cache: false } } });
  ok(r.status === 200 && Object.keys(r.json.userPerms).filter((k) => k.toLowerCase() === 'beta_a').length === 1
    && r.json.userPerms.Beta_A.cache === false,
    '按账号: 账号名大小写不敏感, 不会把同一个人拆成两条', JSON.stringify(Object.keys(r.json.userPerms || {})));
  /* false 值不能被当成"没有这一项"而在下发时丢掉: 全关的账号若被当成 null, 前端就回落全局(全开). */
  r = await RA({ path: '/api/config' });
  ok(r.status === 200 && r.json.admin && r.json.admin.myPerms
    && r.json.admin.myPerms.cache === false && r.json.admin.myPerms.roots === true,
    '首屏清单: 自己那份里的 false 值如实下发(不被并成 null)',
    JSON.stringify(r.json && r.json.admin && r.json.admin.myPerms));

  /* play 拆项后按账号再跑一遍: 同一端点既读全局也读自己那份, 两账户各自开关互不串门.
     三处 action 仍逐个打, 与上面的全局闸同口径. */
  {
    const PLAY_BODIES = [
      { action: 'transcoder', transcoder: 'auto' },
      { action: 'probe' },
    ];
    const FFMPEG_BODY = { action: 'ffmpeg', path: '' };
    for (const [who, R, tag] of [['Beta_A', RA, 'A'], ['Beta_B', RB, 'B']]) {
      r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
        body: { permTarget: who, perms: { play: false } } });
      ok(r.status === 200 && r.json.userPerms[who].play === false,
        '按账号: ' + tag + ' 单独关 play 后落盘 false', r.text.slice(0, 160));
      let bad = [];
      for (const b of PLAY_BODIES) {
        const q = await R({ method: 'POST', path: '/api/playcfg', body: b });
        if (q.status !== 403 || !/当前账号没有\[视频播放\]操作权限/.test((q.json && q.json.error) || '')) {
          bad.push(b.action + ':' + q.status);
        }
      }
      ok(bad.length === 0, '按账号: ' + tag + ' play=false 时 playcfg 非路径 action 全部 403', bad.join(' | '));
      let q = await R({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
      ok(q.status === 403, '按账号: ' + tag + ' play=false 且 ffmpegPath 未开时路径动作 403', q.status);

      r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
        body: { permTarget: who, perms: { play: true } } });
      ok(r.status === 200 && r.json.userPerms[who].play === true,
        '按账号: ' + tag + ' 单独开 play 后落盘 true', r.text.slice(0, 160));
      bad = [];
      for (const b of PLAY_BODIES) {
        const q = await R({ method: 'POST', path: '/api/playcfg', body: b });
        if (q.status !== 200) bad.push(b.action + ':' + q.status);
      }
      ok(bad.length === 0, '按账号: ' + tag + ' play=true 时 playcfg 非路径 action 全部 200', bad.join(' | '));
      q = await R({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
      ok(q.status === 403, '按账号: ' + tag + ' play=true 但 ffmpegPath 未开时路径动作 403', q.status);
      r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
        body: { permTarget: who, perms: { ffmpegPath: true } } });
      ok(r.status === 200 && r.json.userPerms[who].ffmpegPath === true,
        '按账号: ' + tag + ' 单独开 ffmpegPath 后落盘 true', r.text.slice(0, 160));
      q = await R({ method: 'POST', path: '/api/playcfg', body: FFMPEG_BODY });
      ok(q.status === 200, '按账号: ' + tag + ' ffmpegPath=true 时路径动作 200', q.status);
      r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
        body: { permTarget: who, perms: { ffmpegPath: false, play: true } } });
    }
  }

  /* permReset 必须也在 perms 这道闸里(R27): 否则远程没有 perms 也能删别人的清单. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { perms: false, kickBatch: false } } });
  r = await RA({ method: 'POST', path: '/api/admin/config', body: { permTarget: 'Beta_B', permReset: true } });
  ok(r.status === 403, '按账号: 没有 perms 时"取消单独设置"也是 403(闸必须含 permReset)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { perms: true } } });
  /* 用 boss(R13) 而不是 Beta_A: Beta_A 自己那份里 perms 是关的 --
     这正是"按账号"该有的样子(自己那份说了算), 但也说明"开了全局 perms 不等于每个人都开了". */
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { permTarget: 'Beta_B', permReset: true } });
  ok(r.status === 200 && !r.json.userPerms.Beta_B,
    '按账号: 有 perms 时取消单独设置 -> 条目被删, 回落继承全局', JSON.stringify(Object.keys(r.json.userPerms || {})));
  ok(r.json.permLog && r.json.permLog.target === 'Beta_B',
    '按账号: permLog 记下改的是哪一份(target=Beta_B)', JSON.stringify(r.json.permLog));
  r = await RB({ path: '/api/admin/sessions' });
  ok(r.status === 200, '按账号: 取消单独设置后 Beta_B 仍能正常访问(继承全局)', r.status);
  /* 删账号清理: 账号没了, 它那份单独清单也跟着走. */
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'delete', name: 'Beta_A' } });
  ok(r.status === 200, '按账号: 删掉 Beta_A', r.status);
  r = await req({ path: '/api/admin/config', headers: H });
  ok(r.status === 200 && !r.json.userPerms.Beta_A
    && Object.keys(r.json.userPerms).filter((k) => k.toLowerCase() === 'beta_a').length === 0,
    '按账号: 删账号时连带清掉它的单独清单(不留孤儿条目)',
    JSON.stringify(Object.keys(r.json.userPerms || {})));
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'delete', name: 'Beta_B' } });
  r = await req({ method: 'POST', path: '/api/users', headers: H, body: { action: 'delete', name: 'plainviewer' } });
  /* 把 perms 这道元权限收回去: 下面的"chanCtl 开着也改不了 perms"要靠它仍然是关的. */
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { perms: false } } });
  ok(r.status === 200 && r.json.remotePerms.perms === false, '按账号: 收尾把元权限关回去', r.text.slice(0, 120));

  // --- 提权两闸: grantRole / adminAcct ---
  r = await R13({ method: 'POST', path: '/api/users', body: { action: 'role', name: 'carol', role: 'viewer' } });
  ok(r.status === 403 && /当前账号没有\[设置管理员资格\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 提权两闸(grantRole/adminAcct)(grantRole 关 → role 403)', r.status + ' ' + (r.json && r.json.error));
  r = await R13({ method: 'POST', path: '/api/users', body: { name: 'boss', password: 'hijack-pass1' } });
  ok(r.status === 403 && /当前账号没有\[删除账号\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 提权两闸(grantRole/adminAcct)(adminAcct 关 → 改管理员密码 403)', r.status + ' ' + (r.json && r.json.error));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { grantRole: true, adminAcct: true } } });
  r = await R13({ method: 'POST', path: '/api/users', body: { action: 'role', name: 'carol', role: 'viewer' } });
  ok(r.status === 200, '远程权限: 提权两闸(grantRole/adminAcct)(grantRole 开 → 远程可授撤)', r.status);
  // adminAcct 的靶子必须是**别的**管理员: 改自己(boss)的密码会当场作废自己的会话,
  // 后面的断言全得 401. 造一个 dave 升 admin, 拿它当"改密码/不校验旧密码"的靶子.
  r = await R13({ method: 'POST', path: '/api/users', body: { name: 'dave', password: 'davepass123' } });
  r = await R13({ method: 'POST', path: '/api/users', body: { action: 'role', name: 'dave', role: 'admin' } });
  ok(r.status === 200, '远程权限: 提权两闸(grantRole/adminAcct)(造靶子 dave 升 admin)', r.status);
  r = await R13({ method: 'POST', path: '/api/users', body: { name: 'dave', password: 'hijack-pass1' } });
  ok(r.status === 200, '远程权限: 提权两闸(grantRole/adminAcct)(adminAcct 开 → 远程可改管理员密码)', r.status);
  r = await R13({ method: 'POST', path: '/api/users', body: { name: 'eve', password: 'evepass123' } });
  ok(r.status === 200 && r.json.users.find((u) => u.name === 'eve').role === 'viewer',
    '远程权限: 提权两闸(grantRole/adminAcct)(adminAcct 开也造不出新管理员: 建号仍 viewer)', r.text.slice(0, 160));
  r = await R13({ method: 'POST', path: '/api/users', body: { action: 'role', name: 'eve', role: 'admin' } });
  ok(r.status === 200 && r.json.users.find((u) => u.name === 'eve').role === 'admin',
    '远程权限: 提权两闸(grantRole/adminAcct)(grantRole 开 → 升 admin 200)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { perms: { grantRole: false, adminAcct: false } } });

  // --- chanCtl / sessTtlCtl: 两道闸分开(2026-11-16 从 chanCtl 拆出会话时限) ---
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { chanCtl: true } } });
  /* 拆闸带来的收窄: 只有 chanCtl 不再能改时长. 这条专盯"拆闸拆错, 把改数字的权限留宽了" --
     少了它, 把 hasTtl 误写成 hasRemote 也照样全绿. */
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { maxMinutes: 180 } });
  ok(r.status === 403 && /当前账号没有\[会话时限\]操作权限/.test((r.json && r.json.error) || ''),
    '远程权限: 拆闸后只有 chanCtl 改不了时长(当前账号没有[会话时限]操作权限)',
    r.status + ' ' + (r.json && r.json.error));
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { sessTtlCtl: true } } });
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { maxMinutes: 180 } });
  ok(r.status === 200 && r.json.maxMinutes === 180,
    '远程权限: 会话时限自己一道闸(sessTtlCtl 开 → 远程可改时长)', r.status);
  r = await R13({ method: 'POST', path: '/api/admin/config', body: { perms: { chanCtl: false } } });
  ok(r.status === 403,
    '远程权限: 通道字段与权限字段的闸分开(chanCtl 开着也改不了 perms)', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: H,
    body: { maxMinutes: 120, perms: { chanCtl: false, sessTtlCtl: false } } });
  ok(r.status === 200 && r.json.remotePerms.chanCtl === false && r.json.maxMinutes === 120,
    '远程权限: 通道字段与权限字段的闸分开(本机一次收回)', r.text.slice(0, 160));

  // ============================================================ 14
  // T-20261230-07 (A-01): GET /api/searchcfg content-user filtering + probe gate.
  console.log('\n== 14. GET /api/searchcfg 信息过滤与探活闸 ==');
  {
    const foldersNow = await req({ path: '/api/roots', headers: H });
    ok(foldersNow.status === 200 && Array.isArray(foldersNow.json.folders), 'searchcfg 过滤: 读取当前根清单', foldersNow.status);
    const mainRoot = (foldersNow.json.folders || []).find((f) => f.name === 'MAIN')
      || { name: 'MAIN', path: path.join(ROOT, 'docs') };
    const secretRoot = { name: 'SECRET_ROOT_X', path: path.join(ROOT, 'test'), users: ['boss'] };
    r = await req({ method: 'POST', path: '/api/roots', headers: H, body: { folders: [mainRoot, secretRoot] } });
    ok(r.status === 200 && (r.json.folders || []).some((f) => f.name === 'SECRET_ROOT_X'),
      'searchcfg 过滤: 添加仅 boss 可见的受限根 SECRET_ROOT_X', r.status + ' ' + r.text.slice(0, 120));

    const qTok = 'SECRET_QUERY_TOKEN_XYZ';
    r = await req({ path: '/api/search?q=' + qTok + '&scope=all', headers: H });
    ok(r.status === 200, 'searchcfg 过滤: 本机搜索写入 lastQuery (index 引擎)', r.status + ' ' + r.text.slice(0, 120));

    const adminQ = await req({ path: '/api/searchcfg', headers: H });
    const adminSc = adminQ.json || {};
    const adminSt = adminSc.status || {};
    ok(adminQ.status === 200 && typeof adminSc.file === 'string' && adminSc.file.length > 0
      && typeof adminSt.indexFile === 'string' && adminSt.indexFile.length > 0
      && (adminSt.rootNames || []).indexOf('MAIN') >= 0
      && (adminSt.rootNames || []).indexOf('SECRET_ROOT_X') >= 0
      && adminSt.lastQuery && adminSt.lastQuery.q === qTok,
      'searchcfg 过滤: 本机管理员 GET 返回完整 file/indexFile/rootNames(含受限根)/lastQuery.q',
      JSON.stringify({ file: adminSc.file, indexFile: adminSt.indexFile, roots: adminSt.rootNames, q: adminSt.lastQuery && adminSt.lastQuery.q }));

    const locProbe = await req({ path: '/api/searchcfg?probe=1', headers: H });
    const locEv = (locProbe.json && locProbe.json.status && locProbe.json.status.everything) || {};
    ok(locProbe.status === 200 && locProbe.json && locProbe.json.probed === true
      && typeof locEv.checkedAt === 'number' && locEv.checkedAt > 0,
      'searchcfg 过滤: 本机管理员 ?probe=1 -> probed true 并触发探活 (evCheckedAt 更新)',
      JSON.stringify({ probed: locProbe.json && locProbe.json.probed, checkedAt: locEv.checkedAt }));

    const vLogin = await req({ method: 'POST', path: '/api/login', src: '127.0.0.21', host: LAN_HOST, headers: H,
      body: { name: 'carol', password: 'carolpass1' } });
    const setCk = vLogin.headers && vLogin.headers['set-cookie'];
    const ck = Array.isArray(setCk) ? String(setCk[0] || '').split(';')[0] : String(setCk || '').split(';')[0];
    ok(vLogin.status === 200 && vLogin.json && vLogin.json.ok === true && /^fb-sid=/.test(ck),
      'searchcfg 过滤: 远程 viewer 内容登录拿到 fb-sid', vLogin.status + ' ' + vLogin.text.slice(0, 120));
    const VH = Object.assign({}, H, { Cookie: ck });
    const viewerQ = await req({ path: '/api/searchcfg', src: '127.0.0.21', host: LAN_HOST, headers: VH });
    const vSc = viewerQ.json || {};
    const vSt = vSc.status || {};
    ok(viewerQ.status === 200 && vSc.file === '' && vSt.indexFile === '' && vSt.scanError === '' && vSt.lastQuery === null,
      'searchcfg 过滤: viewer GET file/indexFile/scanError 为空, lastQuery null',
      JSON.stringify({ file: vSc.file, indexFile: vSt.indexFile, scanError: vSt.scanError, lastQuery: vSt.lastQuery }));
    const vNames = vSt.rootNames || [];
    const vRoots = vSt.indexRoots || [];
    ok(vNames.indexOf('SECRET_ROOT_X') < 0 && vNames.indexOf('MAIN') >= 0 && vSt.rootCount === vNames.length
      && vRoots.indexOf('SECRET_ROOT_X') < 0 && vRoots.every((n) => vNames.indexOf(n) >= 0),
      'searchcfg 过滤: viewer rootCount/rootNames/indexRoots 只含可见根 (不含受限根)',
      JSON.stringify({ count: vSt.rootCount, names: vNames, indexRoots: vRoots }));
    ok(viewerQ.text.indexOf('SECRET_ROOT_X') < 0 && viewerQ.text.indexOf(qTok) < 0
      && viewerQ.text.indexOf(dataDir) < 0 && viewerQ.text.indexOf(path.join(ROOT, 'test')) < 0,
      'searchcfg 过滤: viewer 响应全文不含受限根名/查询词/数据目录绝对路径/受限根路径',
      viewerQ.text.slice(0, 200));

    const viewerProbe = await req({ path: '/api/searchcfg?probe=1', src: '127.0.0.21', host: LAN_HOST, headers: VH });
    const vpSc = viewerProbe.json || {};
    const vpSt = vpSc.status || {};
    const vpEv = vpSt.everything || {};
    ok(viewerProbe.status === 200 && vpSc.probed === false && vpEv.checkedAt === locEv.checkedAt
      && vpSc.file === '' && vpSt.indexFile === '' && vpSt.lastQuery === null,
      'searchcfg 过滤: viewer ?probe=1 -> 200 probed false, evCheckedAt 未变 (未触发 evProbe), 字段仍隐藏',
      JSON.stringify({ probed: vpSc.probed, before: locEv.checkedAt, after: vpEv.checkedAt }));

    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { search: false } } });
    ok(r.status === 200 && r.json.remotePerms.search === false, 'searchcfg 过滤: 本机暂关全局 search 权限', r.status);
    const noPermProbe = await R13({ path: '/api/searchcfg?probe=1' });
    const npSc = noPermProbe.json || {};
    const npSt = npSc.status || {};
    const npEv = npSt.everything || {};
    ok(noPermProbe.status === 200 && npSc.probed === false && npEv.checkedAt === locEv.checkedAt
      && typeof npSc.file === 'string' && npSc.file.length > 0
      && typeof npSt.indexFile === 'string' && npSt.indexFile.length > 0
      && npSt.lastQuery && npSt.lastQuery.q === qTok,
      'searchcfg 过滤: 远程管理员 search=false 时字段完整, probed false 且 evCheckedAt 未变',
      JSON.stringify({ probed: npSc.probed, before: locEv.checkedAt, after: npEv.checkedAt, file: npSc.file }));
    r = await req({ method: 'POST', path: '/api/admin/config', headers: H, body: { perms: { search: true } } });
    ok(r.status === 200 && r.json.remotePerms.search === true, 'searchcfg 过滤: 收尾恢复全局 search 权限', r.status);
  }

  // ============================================================ 15
  // T-20261230-08 (A-02 + A-04): 管理登录用户名归一化, 长度上限与每 IP 挑战上限.
  console.log('\n== 15. 管理登录用户名归一化与挑战限流 ==');
  {
    // 15a. 空白/大小写变体共享同一用户名退避键 (用户名层前 10 次免费, 第 11 次失败后锁 15 分钟).
    const spaceVictim = 'space-victim-no-such';
    let spaceLocked = false, spaceTries = 0;
    for (let i = 0; i < 14 && !spaceLocked; i++) {
      const variant = i % 2 === 0 ? ('  ' + spaceVictim + '  ') : spaceVictim.toUpperCase();
      const x = await login(variant, 'wrong-' + i, '127.0.0.' + (60 + i), { headers: H });
      spaceTries++;
      if (x.status === 429) spaceLocked = true;
    }
    ok(spaceLocked, '带空白/大小写变体的失败累计到同一用户名退避键 (第 ' + spaceTries + ' 次起 429)', spaceTries);
    r = await challenge('  ' + spaceVictim.toUpperCase() + '  ', '127.0.0.80', H);
    ok(r.status === 429, '用户名锁定后带空白的变体仍 429 (共享退避键)', r.status + ' ' + (r.json && r.json.code));
    r = await challenge(' ' + spaceVictim + ' ', '127.0.0.81', H);
    ok(r.status === 429, '用户名锁定后无空白变体同样 429', r.status);
    r = await challenge('space-other-no-such', '127.0.0.82', H);
    ok(r.status === 200, '该用户名锁定不波及其他用户名', r.status);

    // 15b. 合法用户名查找仍大小写不敏感: 大写变体与原名得到同一份真账号盐.
    const bossA = await challenge(' BOSS ', '127.0.0.83', H);
    const bossB = await challenge('boss', '127.0.0.84', H);
    ok(bossA.status === 200 && bossB.status === 200 && bossA.json && bossB.json && bossA.json.salt === bossB.json.salt,
      '合法用户名 trim 后大小写不敏感查找 (大写变体与原名盐一致)', bossA.status + '/' + bossB.status);

    // 15c. 超长用户名 challenge -> 400, 不写挑战表 (同 IP 仍可取满 20 枚), 审计 user 截断到 64.
    const longName = '  ' + 'x'.repeat(5000) + '  ';
    r = await challenge(longName, '127.0.0.86', H);
    ok(r.status === 400 && r.json && r.json.error === '用户名过长' && !r.json.nonce,
      '超长 user 挑战 -> 400 用户名过长且不回挑战字段', r.status + ' ' + r.text.slice(0, 120));
    const perIpStatuses = [];
    for (let i = 0; i < 20; i++) {
      const x = await challenge('fill-' + i + '-no-such', '127.0.0.86', H);
      perIpStatuses.push(x.status);
    }
    ok(perIpStatuses.length === 20 && perIpStatuses.every((st) => st === 200),
      '超长挑战不占每 IP 额度: 同 IP 随后仍能取满 20 枚挑战', perIpStatuses.join(','));
    r = await challenge('fill-over-no-such', '127.0.0.86', H);
    ok(r.status === 429 && r.json && r.json.error === '登录挑战过多, 请稍后再试' && r.json.retryAfterSec === 60,
      '同 IP 达到 20 枚活跃上限后 -> 429 登录挑战过多', r.status + ' ' + r.text.slice(0, 160));
    ok(r.headers && String(r.headers['retry-after'] || '') === '60', '挑战上限 429 带 Retry-After: 60', r.headers && r.headers['retry-after']);
    r = await challenge('free-ip-no-such', '127.0.0.87', H);
    ok(r.status === 200, '另一 IP 不受该 IP 上限影响, 仍可挑战', r.status + ' ' + r.text.slice(0, 120));
    r = await challenge('z'.repeat(64), '127.0.0.90', H);
    ok(r.status === 200, 'trim 后恰为 64 字符的用户名允许挑战', r.status);
    r = await challenge('z'.repeat(65), '127.0.0.91', H);
    ok(r.status === 400 && r.json && r.json.error === '用户名过长', 'trim 后 65 字符的用户名拒绝挑战', r.status + ' ' + r.text.slice(0, 120));

    // 15d. 超长用户名 login -> 401 通用失败, 不写退避表 (同 IP 连续 8 次仍 401), 不落大记录.
    const longLoginStatuses = [];
    for (let i = 0; i < 8; i++) {
      const lg = await req({ method: 'POST', path: '/api/admin/login', src: '127.0.0.88', host: LAN_HOST, headers: H,
        body: { user: '  ' + 'y'.repeat(5000 + i) + '  ', cnonce: 'c', nonce: 'n', proof: 'p' } });
      longLoginStatuses.push(lg.status);
      if (i === 0) {
        ok(lg.status === 401 && lg.json && lg.json.code === 'login-failed'
          && lg.json.error === '用户名或密码不正确,或这个账号不是管理员',
          '超长 user 登录 -> 401 通用失败文案', lg.status + ' ' + lg.text.slice(0, 160));
      }
    }
    ok(longLoginStatuses.length === 8 && longLoginStatuses.every((st) => st === 401),
      '超长 user 登录连续 8 次均 401 (不写 IP/用户名退避键, 不被自身锁定)', longLoginStatuses.join(','));

    const auditAfter15 = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
    ok(!auditAfter15.includes('x'.repeat(5000)) && !auditAfter15.includes('y'.repeat(5000)),
      '审计不含 5000 字符级的用户名原串 (不产生大记录)');
    ok(auditAfter15.includes('"user":"' + 'x'.repeat(64) + '"') && auditAfter15.includes('"user":"' + 'y'.repeat(64) + '"'),
      '超长用户名的审计 user 截断到 64 字符归一化值');
  }

} catch (e) {
  fail++;
  console.log('  XX  异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch { } }
  console.log(`\n== 结果: ${pass} 通过 / ${fail} 失败 ==`);
  process.exit(fail ? 1 : 0);
}
