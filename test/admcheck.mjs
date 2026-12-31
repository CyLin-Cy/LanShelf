/* 远程管理员通道的**协议与授权**检查 (2026-10-21).
   为什么单独一支: 这条链完全靠自己实现的 SCRAM + 会话表, 任何一处拼串/比较写错,
   表面上都只是"登不进去", 看不出是哪一步错的; 而授权那一侧写错(比如远程能给自己发管理员)
   又是**静默**的 -- 页面一切正常, 只是权限漏了.

   ⚠ 全程在临时数据目录里跑(LANSHELF_DATA + LANSHELF_LOG_DIR), 会真的建账号 / 改角色 /
     打开远程开关. 绝对不能对着 8787 那个真实实例跑.

   "远程"是怎么造的: http.request({ localAddress: '127.0.0.2' }).
   Windows 的 127.0.0.0/8 整段都在回环上, 服务端看到的 remoteAddress 就是 127.0.0.2,
   而 isLocalRequest 只认 127.0.0.1 / ::1 -> 天然被判成"非本机". 单机就能测, 不用第二台设备.

   用法: node test/admcheck.mjs
*/
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'admcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
/* 2026-11-13: 与 setovroot 同一个坑, 8793 会被 Android 模拟器占住(Bound),
   一起挪到 8893. 两支串行跑, 端口相同不会互相撞, 但仍可用 APORT 覆盖. */
const PORT = Number(process.env.APORT || 8893);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- 迁移测试的两个助手
   为什么需要它们 (2026-12-10 flaky 修复):
   服务端 getAdminCfg 有两条早退:
     1) 1 秒节流:  now - adminCfgCheckedAt < 1000  -> 直接返回内存里的配置
     2) mtime 比对: stamp === adminCfgStamp        -> 直接返回内存里的配置
   测试用 writeFileSync **原地写** admin.json, 而服务端自己的写入走 rename (原子写).
   本机实测: 连续 20 次原地写, mtime 只有 11 次真的推进 -- 这台机器的 NTFS mtime
   精度约 15.6ms, 落在同一窗口内的写入不改时间戳.
   于是"等 1.4 秒再 GET"有相当概率仍读到旧配置 -> 断言随机红.

   ⚠ 只靠轮询也不够: 若 mtime 永不推进, 轮询 5 秒照样读不到新值 (admsec 就是这么红的).
     真正的解药是**让 mtime 一定变** -- writeAdminJson 写完显式 utimes 到未来 1 秒.

   awaitAdminCfg 仍然要轮询: 因为 1 秒节流还在, 写完立刻 GET 会命中节流缓存. */
function writeAdminJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
  const t = new Date(Date.now() + 1000);
  try { fs.utimesSync(file, t, t); } catch (_) { /* 极端情况下退化为旧行为 */ }
}
/* headers 由调用方显式传入, 不依赖外层 localHdr 的可见性 -- 那个常量在 try 块里,
   而这个函数定义在块外. 靠闭包"恰好能取到"是脆的, 显式传参更稳. */
async function awaitAdminCfg(match, headers) {
  const deadline = Date.now() + 5000;
  let last = null;
  while (Date.now() < deadline) {
    last = await req({ path: '/api/admin/config', headers: headers || {} });
    if (last.status === 200 && match(last.json)) return last;
    await sleep(120);
  }
  return last;
}

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

// ---------------------------------------------------------------- 发请求
/** src: 源地址(127.0.0.1 = 本机, 127.0.0.2/3 = "远程")
 *  host: Host 头(默认跟着连的地址)
 *  extra: 额外头(比如 X-Admin-Sid / Sec-Fetch-Site / Origin) */
function req(opt) {
  const o = Object.assign({ method: 'GET', path: '/api/config', src: '127.0.0.1', host: null, headers: {}, body: null, port: PORT }, opt);
  const hostHdr = o.host || `127.0.0.1:${PORT}`;
  const payload = o.body === null ? null : Buffer.from(JSON.stringify(o.body), 'utf8');
  const headers = Object.assign({ Host: hostHdr }, o.headers);
  if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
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
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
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

function b64url(n) { return crypto.randomBytes(n).toString('base64url'); }
function xor(a, b) { const o = Buffer.allocUnsafe(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] ^ b[i]; return o; }

/** 完整走一遍: 挑战 -> 本地算 proof -> 登录 -> 校验 serverSig.
 *  返回 { status, sid, json, serverSigOk } */
async function adminLogin(user, pass, src = '127.0.0.2', extraHeaders = {}) {
  const ch = await req({ method: 'POST', path: '/api/admin/challenge', src, headers: extraHeaders, body: { user } });
  if (ch.status !== 200 || !ch.json || !ch.json.salt) return { status: ch.status, stage: 'challenge', json: ch.json };
  const { nonce: snonce, salt: saltB64, iterations } = ch.json;
  const cnonce = b64url(18);
  const K = pbkdf2(pass, saltB64, iterations);
  const kk = keysOf(K);
  const A = authMsg(user, cnonce, snonce, saltB64, iterations, cnonce + snonce);
  const proof = xor(kk.clientKey, hm(kk.storedKey, A));
  const lg = await req({
    method: 'POST', path: '/api/admin/login', src, headers: extraHeaders,
    body: { user, cnonce, nonce: snonce, proof: proof.toString('base64') },
  });
  if (lg.status !== 200) return { status: lg.status, stage: 'login', json: lg.json };
  const expect = hm(kk.serverKey, A).toString('base64');
  return { status: 200, sid: lg.json.sid, json: lg.json, serverSigOk: lg.json.serverSig === expect };
}

// ---------------------------------------------------------------- 环境
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-a-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: path.join(ROOT, 'docs') }], overrides: {},
}, null, 2), 'utf8');

// 远程请求的 Host 头用真实局域网 IP(真实客户端就是这么访问的)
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
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { const r = await req({ path: '/api/config', headers: { 'Sec-Fetch-Site': 'same-origin' } }); up = r.status === 200; } catch { /* 还没起 */ }
  }
  if (!up) throw new Error('测试服务没起来');

  const localHdr = { 'Sec-Fetch-Site': 'same-origin' };
  const remoteHdr = { 'Sec-Fetch-Site': 'same-origin' };

  console.log('\n== 1. 本机仍是超级管理员 ==');
  let r = await req({ path: '/api/config?full=1', headers: localHdr });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === true, '本机 full=1 通过, me.viaLocal=true', r.status);

  console.log('\n== 2. 账号与角色 ==');
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { name: 'alice', password: 'secret123' } });
  ok(r.status === 200 && r.json.users.length === 1, '新建 alice', r.text);
  ok(r.json && r.json.users[0].role === 'viewer', '默认角色是 viewer(不是 admin)', r.json && JSON.stringify(r.json.users));
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { name: 'bob', password: 'bobpass123' } });
  ok(r.status === 200 && r.json.users.length === 2, '新建 bob', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { name: 'Alice', password: 'secret123' } });
  ok(r.status === 400, '只差大小写的重名被拒', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { name: 'alice', password: 'short' } });
  ok(r.status === 400, '密码少于 8 位被拒', r.text);

  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'alice', role: 'admin' } });
  ok(r.status === 200 && r.json.users.find((u) => u.name === 'alice').role === 'admin', '本机把 alice 升为 admin', r.text);
  // 2026-10-24 晚定案: "最后一个管理员"闸只对本机解除(远程仍被"远程只能管理普通账号"403 挡着).
  // 让 carol 当一回唯一管理员来验证, 测完 alice 升回 admin -- 后面第 6 节要用它登录管理通道.
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'alice', role: 'viewer' } });
  ok(r.status === 200, '唯一管理员也能被降级(本机闸已解除)', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { name: 'carol', password: 'carolpass1' } });
  ok(r.status === 200, '新建 carol', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'carol', role: 'admin' } });
  ok(r.status === 200, '把 carol 升为 admin(此时唯一)', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'delete', name: 'carol' } });
  ok(r.status === 200, '唯一管理员也能被删除(本机闸已解除)', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'alice', role: 'admin' } });
  ok(r.status === 200, 'alice 升回 admin(恢复后续流程的起点)', r.text);

  console.log('\n== 3. 远程画面默认关闭 ==');
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr, body: { user: 'alice' } });
  ok(r.status === 403 && r.json && r.json.code === 'remote-off', '关闭时远程 challenge 回 403 remote-off', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/config?full=1', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr });
  ok(r.status === 401 || r.status === 403, '关闭时远程拿不到 full 配置(401 未登录 / 403 无权限)', r.status);

  console.log('\n== 4. 打开远程管理(仅本机可改) ==');
  r = await req({ method: 'POST', path: '/api/admin/config', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr, body: { remoteEnabled: true } });
  ok(r.status === 401 || r.status === 403, '远程改不了远程开关', r.status);
  r = await req({ method: 'POST', path: '/api/admin/config', headers: localHdr, body: { remoteEnabled: true } });
  ok(r.status === 200 && r.json.remoteEnabled === true, '本机打开远程管理', r.text);
  r = await req({ method: 'GET', path: '/api/admin/config', headers: localHdr });
  ok(r.status === 200 && r.json.idleMinutes === 10 && r.json.maxMinutes === 120, '默认 10 分钟 / 120 分钟', r.text);

  /* 4b) 白名单必须收**全部**接口地址 (2026-11-13).
     为什么单独一条: adminHostNames() 原来从 lanUrls() 取地址, 而那是展示用的函数 --
     将来给它加私网过滤 / 排序规则 / 滤隧道地址, 白名单会跟着静默失效, 而 Tailscale
     这类 VPN 地址正好是最容易被"清理"掉的那一类.
     ⚠ 必须逐个接口地址验, 不能只验 LAN_HOST: 后者取"第一个非 internal IPv4", 以太网
       排在 Tailscale 前面时, 即使过滤掉 100.x 也照样绿 -- 覆盖就成了靠运气的. */
  console.log('\n== 4b. Host 白名单收录全部接口地址 ==');
  const allIfIps = [];
  for (const l of Object.values(os.networkInterfaces() || {})) {
    for (const a of l || []) if (a.family === 'IPv4' && !a.internal) allIfIps.push(a.address);
  }
  console.log('  接口地址: ' + (allIfIps.length ? allIfIps.join(', ') : '(无, 只有回环)'));
  if (!allIfIps.length) {
    console.log('  !! 没有非回环 IPv4: 逐地址白名单校验无从验起 (环境缺失, 不是回归), 只跑反向那条');
  }
  for (const ip of allIfIps) {
    r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2',
      host: `${ip}:${PORT}`, headers: remoteHdr, body: { user: 'alice' } });
    ok(r.status === 200, 'Host 白名单收录 ' + ip + ' (不判 denied)',
      r.status + ' ' + String(r.text || '').slice(0, 100));
  }
  /* 反向: 不在名单里的 Host 仍要被拒. 没有这一条, "白名单恒为真" 也能让上面全绿. */
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2',
    host: 'not-this-host.invalid:' + PORT, headers: remoteHdr, body: { user: 'alice' } });
  ok(r.status === 401, '白名单之外的 Host 仍被拒绝(不是全放行)', r.status + ' ' + String(r.text || '').slice(0, 100));
  /* 防回退: adminHostNames() 不许再引用 lanUrls(). 上面几条验的是**当前行为**,
     而"改回共用展示层"这种回退在今天的机器上照样全绿(所有接口 IP 都还在), 只能读源码拦. */
const SRV_SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
/* Q-06: 设置页/提示类界面串随路由迁移到 src/routes/*.js (如 config.js 顶部黄条, subtitle 文案),
   界面文案形状断言统一用 server.js + 全部路由模块的拼接文本. */
const UI_ROUTE_SRC = fs.readdirSync(path.join(ROOT, 'src', 'routes')).filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(ROOT, 'src', 'routes', f), 'utf8')).join('\n');
/* Q-06 C1-C3: 播放/字幕/缩略图/搜索领域实现迁移到 src/*-service.js 后, 其面向用户的提示串也纳入同一份界面文案文本. */
const UI_SERVICE_SRC = ['play-service.js', 'subtitle-service.js', 'thumb-service.js', 'search-service.js']
  .map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
const UI_SRC = SRV_SRC + '\n' + UI_ROUTE_SRC + '\n' + UI_SERVICE_SRC;
  const fnHostSrc = (() => {
    const i = SRV_SRC.indexOf('function adminHostNames(');
    if (i < 0) return '';
    const j = SRV_SRC.indexOf('\n}', i);
    return j < 0 ? SRV_SRC.slice(i) : SRV_SRC.slice(i, j);
  })();
  ok(Boolean(fnHostSrc) && !/lanUrls\s*\(/.test(fnHostSrc),
    'adminHostNames 不依赖 lanUrls(展示层), 白名单来源独立',
    fnHostSrc ? 'len=' + fnHostSrc.length : 'function not found');
  /* E 项(2026-11-13 用户定案): resyncSearchEngine() 必须摆在"引擎变了"那个 if **外面**,
     无条件调. 旧版它困在 if 里, 后果是: 手工改过 search.json 之后, 设置页 seg 显示的就是
     文件里的新值, 点[应用]时 before.engine===next.engine, 永远进不去那个 if ->
     enginePendingRestart 亮了就灭不掉, 只能把档切走再切回来.
     ⚠ 为什么不在这里做端到端: 那要起一个**不设 SEARCH_ENGINE** 的实例, 而本仓 12 支测试
       实例都设了 index(否则会拉起 Everything 助手). 而 env 覆盖下 searchEngineMode() 恒等于
       applied, 根本不会分叉 -- 设了 env 的实例反而测不出来. 端到端四步实测见计划 §24. */
  const aCfgAt = SRV_SRC.indexOf('function applySearchCfgChange');
  const aCfgSrc = aCfgAt >= 0 ? SRV_SRC.slice(aCfgAt, aCfgAt + 3200) : '';
  const ifAt = aCfgSrc.indexOf('if (before.engine !== next.engine)');
  const rsAt = aCfgSrc.lastIndexOf('resyncSearchEngine();');
  const armAt = aCfgSrc.indexOf('armSearchRebuildTimer();');
  ok(Boolean(aCfgSrc) && ifAt >= 0 && rsAt > ifAt && armAt > rsAt && (armAt - rsAt) < 400,
    '服务端: resyncSearchEngine() 在引擎变更的 if 之外无条件调(手工改配置也能熄灯)',
    JSON.stringify([ifAt, rsAt, armAt, aCfgSrc.length]));
  ok(/\} else if \(!evProc\) \{[\s\S]{0,80}?startEverything\(\);/.test(SRV_SRC),
    '服务端: resyncSearchEngine 的 !evProc 守卫仍在(startEverything 自己无守卫, 丢了会重复起助手)',
    '');
  /* 2026-11-14: 扩展名清单跨表一致性(第 4 条防回归). 这次漏 .mts 的根因是
     VID_EXT / MIME / TS_EXTS / NATIVE_VIDEO_EXT 四张表各写一份, 没有单一来源.
     从源码把四张表解析出来, 断言 TS_EXTS 的每一项: 在 VID_EXT 里(kindOf 认它是视频),
     在 MIME 里且映射 video/mp2t, 且不在 NATIVE 里(TS 容器不该直出).
     以后往 TS_EXTS 加东西却忘了 VID_EXT 或 MIME, 这里立刻红. */
  const IDX_SRC = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const pickExt = (src, re) => {
    const m = src.match(re);
    return m ? (m[1].match(/'\.[a-z0-9]+'/g) || []).map((x) => x.slice(1, -1)) : [];
  };
  const tsM = IDX_SRC.match(/const TS_EXTS = \[([^\]]+)\]/);
  const tsList = tsM ? (tsM[1].match(/'[a-z0-9]+'/g) || []).map((x) => '.' + x.slice(1, -1)) : [];
  const vidList = pickExt(SRV_SRC, /const VID_EXT = new Set\(\[([^\]]+)\]\)/);
  const nativeList = pickExt(SRV_SRC, /const NATIVE_VIDEO_EXT = new Set\(\[([^\]]+)\]\)/);
  const mp2tList = [...SRV_SRC.matchAll(/'\.([a-z0-9]+)': 'video\/mp2t'/g)].map((m) => '.' + m[1]);
  const badTs = tsList.filter((e) => vidList.indexOf(e) < 0
    || mp2tList.indexOf(e) < 0 || nativeList.indexOf(e) >= 0);
  ok(tsList.length === 3 && tsList.indexOf('.mts') >= 0 && badTs.length === 0,
    '扩展名清单: TS_EXTS 三种都在 VID_EXT / MIME(video/mp2t), 且不在 NATIVE_VIDEO_EXT',
    JSON.stringify({ tsList, badTs, mp2tList }));
  ok(!/无法播放这个 \.ts\(/.test(IDX_SRC) && /无法播放这个 TS 视频/.test(IDX_SRC),
    'TS 失败提示不写死 .ts(三种 TS 扩展共用)', '');

  /* 2026-12-31 (T-20261231-02): /api/config 不再下发 warnings; folders/users 损坏告警条迁入
     设置页分区, 服务端不再下发长文案. 旧的 5 条顶部黄条文案 (含 sharp 两条) 与旧损坏两条兜底
     文案不得再出现在服务端路由或 public/index.html; 新的两条告警条文案只要求在 public/index.html
     存在. 只核对界面串原文, 注释里的同形描述不在本断言范围. */
  const warnOld = [
    '程序目录不可写, 配置已改放在 ${DATA_DIR}. ',
    '如需固定位置, 请设置环境变量 LANSHELF_DATA',
    'folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中保存一次以修复',
    'users.json 损坏, 已拒绝所有访问. 请在设置页的"用户与账号"中重新保存',
    '未安装 sharp, 图片缩略图正由 Windows 自带引擎生成(速度约慢 15 倍, 文件体积约大一倍). ',
    'SHARP_DISABLE 已设置, 图片缩略图强制使用 Windows 自带引擎',
    '没装 sharp,图片缩略图正用', '想要更快:装上 sharp 就行 -- ',
    '程序目录不可写,配置和缩略图缓存', '配置和缩略图缓存已改放在', '点一次保存即可修好',
    '强制走 Windows 自带引擎(排查用)',
  ];
  ok(warnOld.every((x) => UI_SRC.indexOf(x) < 0 && IDX_SRC.indexOf(x) < 0),
    '计划B 顺位1 (2026-12-31 更新): 旧 5 条黄条文案与旧损坏两条兜底文案在服务端与前端均已清除',
    JSON.stringify({ left: warnOld.filter((x) => UI_SRC.includes(x) || IDX_SRC.includes(x)) }));
  const warnBars = [
    'folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中重新添加文件夹以修复',
    'users.json 损坏, 局域网访问已拒绝. 请在设置页的"用户与账号"中新增或修改一个账号以重建该文件',
  ];
  ok(warnBars.every((x) => IDX_SRC.indexOf(x) >= 0),
    '2026-12-31: 新 folders/users 告警条文案在 public/index.html 存在 (config.js 不再下发长文案)',
    JSON.stringify({ missing: warnBars.filter((x) => !IDX_SRC.includes(x)) }));
  /* 计划B 顺位3 (B3): server.js 下发的界面串同样清掉开发者词.
     只钉界面串原文; 日志 (log / evFallbackNote) 与注释里的同形串按 §3 保留.
     2026-11-18 无锚点文案收口: 本机未开启远程管理 -> 服务器本机管理通道尚未开启远程管理. */
  const b3New = ['服务器本机管理通道尚未开启远程管理', '未找到 ffmpeg, 无法提取字幕',
    '只能整片重编码烧进去. 本项目不做', '多半是空轨', '缩略图只能生成 jpg',
    '浏览器不支持, 需要重编码'];
  const b3Old = ['这台电脑没有开启远程管理', '没找到 ffmpeg,抽不了字幕',
    '烧进去 -- 本项目不做', '多半是个空壳轨', '缩略图只能出 jpg',
    '浏览器解不了,需要重编码', '本机未开启远程管理'];
  ok(b3New.every((x) => UI_SRC.indexOf(x) >= 0) && b3Old.every((x) => UI_SRC.indexOf(x) < 0),
    '计划B 顺位3: server.js 与 src/routes/*.js 界面串已去开发者词(日志同形串不动)',
    JSON.stringify({ missing: b3New.filter((x) => !UI_SRC.includes(x)),
      left: b3Old.filter((x) => UI_SRC.includes(x)) }));
  /* 计划B 顺位4 (B2): 服务端空态同口径 (暂无 + 名词 / 尚未 + 动词)
     2026-11-18: 标题句同批收口为"服务器本机管理通道尚未配置管理员账号.". */
  ok(SRV_SRC.indexOf('<title>尚未配置账号</title>') >= 0
    && SRV_SRC.indexOf('服务器本机管理通道尚未配置管理员账号.') >= 0
    && SRV_SRC.indexOf('尚未配置任何账号, 请先在设置页添加') >= 0
    && SRV_SRC.indexOf('<title>还没有配置账号</title>') < 0
    && SRV_SRC.indexOf('这台电脑尚未配置登录账号') < 0
    && SRV_SRC.indexOf('这台电脑还没有配置登录账号') < 0
    && SRV_SRC.indexOf('还没有配置任何账号') < 0,
    '计划B 顺位4: server.js 账号空态改 尚未 + 无锚点收口', '');

  console.log('\n== 5. 挑战: 诱饵不可区分 ==');
  const c1 = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr, body: { user: 'alice' } });
  const c2 = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr, body: { user: 'nobody' } });
  ok(c1.status === 200 && c2.status === 200, '真账号与不存在的账号都回 200', c1.status + '/' + c2.status);
  ok(Boolean(c1.json.salt) && Boolean(c2.json.salt) && c1.json.iterations === c2.json.iterations,
    '两者的 salt/iterations 形状完全一样', JSON.stringify(c2.json).slice(0, 120));
  const c3 = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr, body: { user: 'nobody' } });
  ok(c3.json.salt === c2.json.salt, '不存在的账号每次给同一份诱饵盐(确定性)', c2.json.salt + ' vs ' + c3.json.salt);

  console.log('\n== 6. 登录 ==');
  let lg = await adminLogin('alice', 'secret123');
  ok(lg.status === 200 && Boolean(lg.sid), 'alice 登录成功', JSON.stringify(lg.json).slice(0, 160));
  ok(lg.serverSigOk === true, 'serverSig 校验通过(双向认证)');
  const SID = lg.sid;
  const authHdr = Object.assign({ 'X-Admin-Sid': SID }, remoteHdr);

  lg = await adminLogin('alice', 'wrongpass');
  ok(lg.status === 401 && lg.json.code === 'login-failed', '错密码 401 login-failed', JSON.stringify(lg.json));
  lg = await adminLogin('nobody', 'whatever');
  ok(lg.status === 401 && lg.json.code === 'login-failed', '不存在的账号也是同一句话与同一个 code',
    JSON.stringify(lg.json));
  lg = await adminLogin('bob', 'bobpass123');
  ok(lg.status === 401 && lg.json.code === 'login-failed', '非管理员账号登不进管理通道', JSON.stringify(lg.json));

  console.log('\n== 7. 会话 ==');
  /* 2026-11-17: /api/admin/whoami 无前端调用方, 已按议题 F 删除. 身份改由 /api/config 的 me 读,
     会话有效性统一用 /api/admin/sessions(同样是纯管理端点, 非法凭据 401/403). */
  r = await req({ path: '/api/config?full=1', src: '127.0.0.2', host: LAN_HOST, headers: authHdr });
  ok(r.status === 200 && r.json.me.user === 'alice' && r.json.me.role === 'admin', '会话认得出 alice/admin(me 字段)', r.text.slice(0, 160));
  r = await req({ path: '/api/config?full=1', src: '127.0.0.2', host: LAN_HOST, headers: authHdr });
  ok(r.status === 200 && r.json.me.user === 'alice' && r.json.me.admin === true, '远程管理员能读 full 配置', r.status);
  r = await req({ path: '/api/config?full=1', src: '127.0.0.2', host: LAN_HOST, headers: remoteHdr });
  ok(r.status === 401 || r.status === 403, '不带会话拿不到 full 配置', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': 'x'.repeat(43) }, remoteHdr) });
  ok(r.status === 401, '伪造的 sid 401', r.status);

  console.log('\n== 8. 跨越来源 IP 的 sid 无效 ==');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.3', host: LAN_HOST, headers: authHdr });
  ok(r.status === 401, '同一个 sid 换个源地址 401', r.status);

  console.log('\n== 9. 跨站 / 错误 Host ==');
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': SID, 'Sec-Fetch-Site': 'cross-site' }) });
  ok(r.status === 401, 'Sec-Fetch-Site: cross-site 被拒', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: 'evil.example.com', headers: Object.assign({ 'X-Admin-Sid': SID, 'Sec-Fetch-Site': 'same-origin' }) });
  ok(r.status === 401, 'Host 不在白名单(rebinding)被拒', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': SID, 'Origin': 'http://evil.example.com' }) });
  ok(r.status === 401, 'Origin 与 Host 不一致被拒', r.status);

  console.log('\n== 10. 会话表 / 踢人 ==');
  r = await req({ path: '/api/admin/sessions', headers: localHdr });
  ok(r.status === 200 && r.json.sessions.some((s) => s.user === 'alice'), '本机能看到 alice 的会话', r.text.slice(0, 200));
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: authHdr });
  ok(r.status === 200 && r.json.sessions.length === 1 && r.json.sessions[0].self === true, '远程只看得到自己那一条', r.text.slice(0, 200));

  console.log('\n== 11. 管理员身份被撤销后, 已发出的 sid 立刻失效 ==');
  // 先把 bob 也升成管理员: 闸已解除, 唯一管理员也能降(第 2 节单测过), 这里让降级发生在多管理员状态下
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'bob', role: 'admin' } });
  ok(r.status === 200, '先把 bob 也升为 admin', r.text);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'alice', role: 'viewer' } });
  ok(r.status === 200, '此时 alice 可以降回 viewer', r.text);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: authHdr });
  ok(r.status === 401, '降级后旧 sid 立即 401(不等过期)', r.status);
  r = await req({ method: 'POST', path: '/api/users', headers: localHdr, body: { action: 'role', name: 'alice', role: 'admin' } });
  ok(r.status === 200, '再升回 admin', r.text);

  console.log('\n== 12. 退出登录 ==');
  lg = await adminLogin('alice', 'secret123');
  const SID2 = lg.sid;
  r = await req({ method: 'POST', path: '/api/admin/logout', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': SID2 }, remoteHdr) });
  ok(r.status === 200, 'logout 200', r.status);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': SID2 }, remoteHdr) });
  ok(r.status === 401, 'logout 之后 401', r.status);

  console.log('\n== 13. 审计 ==');
  const auditFile = path.join(dataDir, 'admin-audit.log');
  const audit = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(audit.includes('admin.login'), '审计记了登录');
  ok(audit.includes('"ok":false'), '审计记了失败');
  ok(audit.includes('ip-mismatch') || audit.includes('session.drop') || audit.includes('users'),
    '审计记了改配置或会话事件');
  r = await req({ path: '/api/admin/audit', headers: localHdr });
  /* 2026-10-30 重做: 接口从"最近 500 条 JSON"改成与 /api/log 同一套增量流,
     返回的 text 是服务端渲染好的人读行(本地时间 + 中文动作). */
  ok(r.status === 200 && typeof r.json.text === 'string' && r.json.text.indexOf('管理员登录') >= 0,
    '审计接口可读(人读行)', r.text.slice(0, 160));
  ok(/\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\]/.test(String(r.json.text || '')),
    '审计行带本地时间前缀(不是 UTC 的 ISO 串)', String(r.json.text || '').split('\n')[0]);
  r = await req({ path: '/api/admin/audit?off=' + r.json.next, headers: localHdr });
  ok(r.status === 200 && r.json.text === '' && r.json.next === r.json.off,
    '审计增量: 带 off 问到文件尾时返回空且不前进', r.text.slice(0, 120));

  console.log('\n== 14. 关闭远程后旧会话一起作废 ==');
  lg = await adminLogin('alice', 'secret123');
  const SID3 = lg.sid;
  r = await req({ method: 'POST', path: '/api/admin/config', headers: localHdr, body: { remoteEnabled: false } });
  ok(r.status === 200 && r.json.remoteEnabled === false, '本机关闭远程管理', r.text);
  r = await req({ path: '/api/admin/sessions', src: '127.0.0.2', host: LAN_HOST, headers: Object.assign({ 'X-Admin-Sid': SID3 }, remoteHdr) });
  ok(r.status === 401 || r.status === 403, '关闭后旧会话立即失效(401/403 都算拒)', r.status);

  /* == 15. 老 admin.json 的迁移(2026-11-16) ==
     这一段放在最后: 它直接改写配置文件, 前面任何一条都不该受它影响.
     要钉的三件事:
       ① maxHours(小时) -> maxMinutes(分钟): 2 小时必须读成 120 分钟.
          写错方向(2 -> 2 分钟)会让所有会话立刻过期, 是最坏的一种静默故障.
       ② 新增项在**老配置残留 true** 时也不能继承: browseopts 曾从面板移除,
          老文件里可能留着 browseopts:true, "看不见但开着"是最糟的形态.
       ③ 老文件没有 sessTtl -> 缺省 true(保持升级前的"有时限"). */
  console.log('\n== 15. 老 admin.json 迁移 ==');
  const admPath = path.join(dataDir, 'admin.json');
  writeAdminJson(admPath, {
    remoteEnabled: true, idleMinutes: 45, maxHours: 2,
    remotePerms: { log: true, logRaw: true, browseopts: true, roots: true, sharpPath: true, ffmpegPath: true },
  });
  r = await awaitAdminCfg((j) => j && j.maxMinutes === 120 && j.idleMinutes === 45, localHdr);
  ok(r.status === 200 && r.json.maxMinutes === 120 && r.json.maxHours === undefined,
    '迁移: maxHours(2 小时) -> maxMinutes(120), 不是 2 分钟', r.text.slice(0, 200));
  ok(r.json.idleMinutes === 45, '迁移: idleMinutes 原样保留(不被 max 的换算牵连)', r.text.slice(0, 200));
  ok(r.json.sessTtl === true, '迁移: 老文件没有 sessTtl -> 缺省 true(升级前后都有时限)', r.text.slice(0, 160));
  ok(r.json.remotePerms.browseopts === false && r.json.remotePerms.sessTtlCtl === false
    && r.json.remotePerms.kickBatch === false && r.json.remotePerms.perms === false
    && r.json.remotePerms.sharpPath === false && r.json.remotePerms.ffmpegPath === false,
    '迁移: 新增项不继承老配置里的残留 true(不留"看不见但开着")', JSON.stringify(r.json.remotePerms));
  ok(r.json.remotePerms.log === true && r.json.remotePerms.roots === true,
    '迁移: 老项照旧继承(只对新项严格)', JSON.stringify(r.json.remotePerms));
  writeAdminJson(admPath, {
    remoteEnabled: true, permVer: 2, idleMinutes: 45,
    remotePerms: { log: true, audit: true, look: true, cache: true, search: true, play: true },
  });
  r = await awaitAdminCfg((j) => j && j.remotePerms && j.remotePerms.play === true && j.remotePerms.sharpPath === false, localHdr);
  ok(r.status === 200 && r.json.remotePerms.sharpPath === false && r.json.remotePerms.ffmpegPath === false,
    '迁移: permVer=2 旧配置缺 sharpPath/ffmpegPath 时默认关闭', JSON.stringify(r.json && r.json.remotePerms));
} catch (e) {
  fail++;
  console.log('  XX  异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch { } }
  console.log(`\n== 结果: ${pass} 通过 / ${fail} 失败 ==`);
  process.exit(fail ? 1 : 0);
}
