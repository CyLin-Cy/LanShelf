#!/usr/bin/env node
/* T-20261229-04 安全边界回归: 路径权限与 429 认证响应.
   覆盖 F-01 (点段绕过), F-02 (根内 junction 指向受限子树), F-03 (429 挑战头与 API HTML).
   自起临时实例 (临时数据目录/缓存/日志/端口), 不碰真实 8787 与真实配置. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/pathperm.mjs)');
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
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

const PORT = await freePort();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-pathperm-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'logs');
const localDir = path.join(tmpRoot, 'localappdata');
const mediaDir = path.join(tmpRoot, 'media');
const privateDir = path.join(mediaDir, 'private');
const publicDir = path.join(mediaDir, 'public');
const realRootDir = path.join(tmpRoot, 'realroot');
const realSubDir = path.join(realRootDir, 'sub');
const linkRootDir = path.join(tmpRoot, 'linkroot');
const mainDir = path.join(tmpRoot, 'main');
const mainPrivateDir = path.join(mainDir, 'private2');
const mainAllowedDir = path.join(mainDir, 'allowed');
const mainDeepDir = path.join(mainAllowedDir, 'deep');
const mainPublicDir = path.join(mainDir, 'public');
const parentDir = path.join(tmpRoot, 'parent');
const parentSecretDir = path.join(parentDir, 'secretSub');
const parentPublicDir = path.join(parentDir, 'public');
for (const d of [dataDir, cacheDir, logDir, localDir, privateDir, publicDir, realSubDir,
  mainPrivateDir, mainDeepDir, mainPublicDir, parentSecretDir, parentPublicDir]) {
  fs.mkdirSync(d, { recursive: true });
}
fs.writeFileSync(path.join(privateDir, 'secret.txt'), 'TOP-SECRET-BOB-SHOULD-NOT-READ\n', 'utf8');
fs.writeFileSync(path.join(publicDir, 'open.txt'), 'OPEN-OK\n', 'utf8');
fs.writeFileSync(path.join(realSubDir, 'a.txt'), 'LINKROOT-OK\n', 'utf8');
fs.writeFileSync(path.join(mainPrivateDir, 'secret2.txt'), 'SECRET-MAIN-PRIVATE\n', 'utf8');
fs.writeFileSync(path.join(mainAllowedDir, 'allowed.txt'), 'ALLOWED-OK\n', 'utf8');
fs.writeFileSync(path.join(mainDeepDir, 'deepsecret.txt'), 'SECRET-MAIN-DEEP\n', 'utf8');
fs.writeFileSync(path.join(mainPublicDir, 'open.txt'), 'MAIN-OPEN\n', 'utf8');
fs.writeFileSync(path.join(parentSecretDir, 'secret.txt'), 'SECRET-NESTED\n', 'utf8');
fs.writeFileSync(path.join(parentPublicDir, 'open.txt'), 'PARENT-OPEN\n', 'utf8');
const linkType = process.platform === 'win32' ? 'junction' : 'dir';
fs.symlinkSync(privateDir, path.join(publicDir, 'leak'), linkType);
fs.symlinkSync(realRootDir, linkRootDir, linkType);
fs.symlinkSync(mainDir, path.join(mainPublicDir, 'rootlink'), linkType);
fs.symlinkSync(mainAllowedDir, path.join(mainPublicDir, 'anc'), linkType);
fs.symlinkSync(parentSecretDir, path.join(parentPublicDir, 'leak'), linkType);

const alice = 'alice_' + crypto.randomBytes(3).toString('hex');
const bob = 'bob_' + crypto.randomBytes(3).toString('hex');
const alicePass = crypto.randomBytes(15).toString('base64url');
const bobPass = crypto.randomBytes(15).toString('base64url');
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [
    { name: 'Media', path: mediaDir },
    { name: 'LinkRoot', path: linkRootDir },
    { name: 'MAIN', path: mainDir },
    { name: 'Parent', path: parentDir },
    { name: 'Child', path: parentSecretDir, users: [alice] },
  ],
  overrides: {
    'media/private': { users: [alice] },
    'main/private2': { users: [alice] },
    'main/allowed/deep': { users: [alice] },
  },
}, null, 2), 'utf8');

const lanIp = (() => {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.1';
})();
const LOCAL_HOST = `127.0.0.1:${PORT}`;
const LAN_HOST = `${lanIp}:${PORT}`;

function req(opt) {
  const o = Object.assign({ method: 'GET', path: '/api/config', src: '127.0.0.1', host: LOCAL_HOST, headers: {}, body: null }, opt);
  const payload = o.body === null ? null : Buffer.from(JSON.stringify(o.body), 'utf8');
  const headers = Object.assign({ Host: o.host }, o.headers);
  if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: PORT, path: o.path, method: o.method, localAddress: o.src, headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) r.write(payload);
    r.end();
  });
}

const same = { 'Sec-Fetch-Site': 'same-origin' };
const basicOf = (name, pass) => 'Basic ' + Buffer.from(name + ':' + pass).toString('base64');
const bobAuth = basicOf(bob, bobPass);
const aliceAuth = basicOf(alice, alicePass);
const asBob = (p, extra) => req(Object.assign({ path: p, src: '127.0.0.2', host: LAN_HOST, headers: { Authorization: bobAuth } }, extra || {}));
const asAlice = (p, extra) => req(Object.assign({ path: p, src: '127.0.0.4', host: LAN_HOST, headers: { Authorization: aliceAuth } }, extra || {}));
const q = (s) => encodeURIComponent(s);

let server = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      LOCALAPPDATA: localDir, BROWSE_ROOT: mediaDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(250);
    try { const r = await req({ path: '/api/config', headers: same }); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('测试服务没起来');

  let r = await req({ method: 'POST', path: '/api/users', headers: same, body: { name: alice, password: alicePass } });
  ok(r.status === 200, '创建临时账号 alice', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ method: 'POST', path: '/api/users', headers: same, body: { name: bob, password: bobPass } });
  ok(r.status === 200, '创建临时账号 bob', r.status + ' ' + r.text.slice(0, 120));

  console.log('\n== 1. F-01 点段与编码变体 ==');
  r = await asBob('/api/list?dir=' + q('Media/private'));
  ok(r.status === 404, 'bob 直接访问受限目录 404', r.status);
  for (const [label, dir] of [
    ['点段', 'Media/./private'],
    ['父段回退', 'Media/x/../private'],
    ['反斜杠点段', 'Media\\.\\private'],
  ]) {
    r = await asBob('/api/list?dir=' + q(dir));
    ok(r.status === 404 && !r.text.includes('secret.txt'), 'bob 列表 ' + label + ' 404 且不含受限文件', r.status + ' ' + r.text.slice(0, 120));
  }
  r = await asBob('/api/list?dir=Media/%2e/private');
  ok(r.status === 404 && !r.text.includes('secret.txt'), 'bob 列表 编码点段 %2e 404 且不含受限文件', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/api/list?dir=Media%2F.%2Fprivate');
  ok(r.status === 404 && !r.text.includes('secret.txt'), 'bob 列表 编码斜杠点段 404 且不含受限文件', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/file?rel=' + q('Media/private/secret.txt'));
  ok(r.status === 404, 'bob 直接读取受限文件 404', r.status);
  for (const [label, rel] of [
    ['点段', 'Media/./private/secret.txt'],
    ['父段回退', 'Media/x/../private/secret.txt'],
    ['反斜杠点段', 'Media\\.\\private\\secret.txt'],
  ]) {
    r = await asBob('/file?rel=' + q(rel));
    ok(r.status === 404 && !r.text.includes('TOP-SECRET'), 'bob 读取 ' + label + ' 404 且不泄露正文', r.status + ' ' + r.text.slice(0, 120));
  }
  r = await asBob('/file?rel=Media/%2e/private/secret.txt');
  ok(r.status === 404 && !r.text.includes('TOP-SECRET'), 'bob 读取 编码点段 %2e 404 且不泄露正文', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/file?rel=' + q('Media/./private/secret.txt'), { method: 'HEAD' });
  ok(r.status === 404, 'bob HEAD 点段受限文件 404', r.status);
  r = await asAlice('/api/list?dir=' + q('Media/private'));
  ok(r.status === 200 && r.text.includes('secret.txt'), 'alice 被授权后可直接列举受限目录', r.status);
  r = await asAlice('/file?rel=' + q('Media/private/secret.txt'));
  ok(r.status === 200 && r.text.includes('TOP-SECRET'), 'alice 被授权后可直接读取受限文件', r.status);
  r = await req({ path: '/api/list?dir=' + q('Media/private'), headers: same });
  ok(r.status === 200 && r.text.includes('secret.txt'), '本机可列举受限目录', r.status);
  r = await req({ path: '/file?rel=' + q('Media/private/secret.txt'), headers: same });
  ok(r.status === 200 && r.text.includes('TOP-SECRET'), '本机可读取受限文件', r.status);

  console.log('\n== 2. F-02 根内 junction 与根为链接 ==');
  r = await asBob('/api/list?dir=' + q('Media/public/leak'));
  ok(r.status === 404 && !r.text.includes('secret.txt'), 'bob 经根内 junction 列举受限子树 404', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/file?rel=' + q('Media/public/leak/secret.txt'));
  ok(r.status === 404 && !r.text.includes('TOP-SECRET'), 'bob 经根内 junction 读取受限文件 404 且不泄露正文', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/file?rel=' + q('Media/public/leak/secret.txt'), { method: 'HEAD' });
  ok(r.status === 404, 'bob HEAD 经 junction 受限文件 404', r.status);
  r = await asBob('/api/fileinfo?rel=' + q('Media/public/leak/secret.txt'));
  ok(r.status === 404, 'bob 经 junction 请求 fileinfo 404', r.status);
  r = await asBob('/api/list?dir=' + q('Media/public'));
  ok(r.status === 200 && r.text.includes('open.txt') && !r.text.includes('leak'), 'bob 列举父目录时隐藏指向受限子树的链接名', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('Media') + '&recursive=1');
  ok(r.status === 200 && !r.text.includes('secret.txt') && !r.text.includes('leak'), 'bob 递归列举不穿过受限链接', r.status + ' ' + r.text.slice(0, 200));
  r = await asAlice('/api/list?dir=' + q('Media/public/leak'));
  ok(r.status === 200 && r.text.includes('secret.txt'), 'alice 被授权后可经 junction 列举', r.status);
  r = await asAlice('/file?rel=' + q('Media/public/leak/secret.txt'));
  ok(r.status === 200 && r.text.includes('TOP-SECRET'), 'alice 被授权后可经 junction 读取', r.status);
  r = await req({ path: '/api/list?dir=' + q('Media/public/leak'), headers: same });
  ok(r.status === 200 && r.text.includes('secret.txt'), '本机可经 junction 列举', r.status);
  r = await asBob('/api/list?dir=' + q('LinkRoot'));
  ok(r.status === 200 && r.text.includes('sub'), '根目录本身是 junction 时 bob 仍可列举根', r.status + ' ' + r.text.slice(0, 160));
  {
    const body = r.json || {};
    const subEntry = Array.isArray(body.entries) ? body.entries.find((e) => e && e.name === 'sub') : null;
    ok(body.dir === 'LinkRoot' && body.parent === '' && subEntry && subEntry.rel === 'LinkRoot/sub',
      'junction 根列举: body.dir=LinkRoot, parent="", sub.rel=LinkRoot/sub',
      JSON.stringify({ dir: body.dir, parent: body.parent, subRel: subEntry && subEntry.rel }));
  }
  r = await asBob('/api/list?dir=' + q('LinkRoot/sub'));
  ok(r.status === 200 && r.text.includes('a.txt'), '根为 junction 时 bob 可进入子目录', r.status + ' ' + r.text.slice(0, 160));
  let linkSubFileRel = '';
  {
    const body = r.json || {};
    const fileEntry = Array.isArray(body.entries) ? body.entries.find((e) => e && e.name === 'a.txt') : null;
    linkSubFileRel = fileEntry && fileEntry.rel ? fileEntry.rel : '';
    ok(body.dir === 'LinkRoot/sub' && body.parent === 'LinkRoot' && linkSubFileRel === 'LinkRoot/sub/a.txt',
      'junction 根子目录列举: body.dir=LinkRoot/sub, parent=LinkRoot, a.txt.rel=LinkRoot/sub/a.txt',
      JSON.stringify({ dir: body.dir, parent: body.parent, fileRel: linkSubFileRel }));
  }
  r = await asBob('/file?rel=' + q(linkSubFileRel));
  ok(r.status === 200 && r.text.includes('LINKROOT-OK'), '用返回的 entry.rel 读取 junction 根内文件 200', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/api/list?dir=' + q('LinkRoot') + '&recursive=1');
  {
    const body = r.json || {};
    const recFile = Array.isArray(body.entries) ? body.entries.find((e) => e && e.name === 'a.txt') : null;
    ok(r.status === 200 && body.dir === 'LinkRoot' && body.parent === '' && recFile && recFile.rel === 'LinkRoot/sub/a.txt',
      'junction 根递归列举: 条目 rel 带根名 LinkRoot/sub/a.txt',
      JSON.stringify({ status: r.status, dir: body.dir, parent: body.parent, fileRel: recFile && recFile.rel }));
  }
  r = await asBob('/api/list?dir=' + q('linkroot') + '&recursive=1');
  {
    const body = r.json || {};
    const recFile = Array.isArray(body.entries) ? body.entries.find((e) => e && e.name === 'a.txt') : null;
    ok(r.status === 200 && body.dir === 'LinkRoot' && body.parent === '' && recFile && recFile.rel === 'LinkRoot/sub/a.txt',
      'junction 根名小写请求: dir 与条目 rel 按配置根名规范化',
      JSON.stringify({ status: r.status, dir: body.dir, parent: body.parent, fileRel: recFile && recFile.rel }));
  }
  r = await asBob('/file?rel=' + q('LinkRoot/sub/a.txt'));
  ok(r.status === 200 && r.text.includes('LINKROOT-OK'), '根为 junction 时 bob 可读取文件', r.status + ' ' + r.text.slice(0, 120));

  console.log('\n== 3. D1 经允许祖先目录的 junction 列举与递归 ==');
  r = await asBob('/api/list?dir=' + q('MAIN/public/rootlink'));
  ok(r.status === 200 && !r.text.includes('private2') && r.text.includes('public'), 'bob 经指向允许祖先的 junction 列举不暴露受限子目录名', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('MAIN'));
  ok(r.status === 200 && !r.text.includes('private2'), '别名请求后规范 MAIN 列举不暴露受限子目录 (缓存未被污染)', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('MAIN/public/rootlink') + '&recursive=1');
  ok(r.status === 200 && !r.text.includes('secret2.txt') && !r.text.includes('deepsecret.txt') && !r.text.includes('private2'), 'bob 经指向允许祖先的 junction 递归列举不暴露受限子树', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('MAIN') + '&recursive=1');
  ok(r.status === 200 && !r.text.includes('secret2.txt') && !r.text.includes('deepsecret.txt'), '别名递归请求后规范 MAIN 递归列举不暴露受限子树', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('MAIN/public/anc'));
  ok(r.status === 200 && !r.text.includes('deep') && r.text.includes('allowed.txt'), 'bob 经 junction 到允许目录不暴露其下受限子目录 deep', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('MAIN/public/anc') + '&recursive=1');
  ok(r.status === 200 && !r.text.includes('deepsecret.txt'), 'bob 经 junction 到允许目录递归不暴露受限子树', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/file?rel=' + q('MAIN/public/rootlink/private2/secret2.txt'));
  ok(r.status === 404 && !r.text.includes('SECRET-MAIN-PRIVATE'), 'bob 经 rootlink 读取受限文件 404', r.status + ' ' + r.text.slice(0, 120));
  r = await asAlice('/api/list?dir=' + q('MAIN/public/rootlink') + '&recursive=1');
  ok(r.status === 200 && r.text.includes('secret2.txt') && r.text.includes('deepsecret.txt'), 'alice 被授权后可经 rootlink 递归看到受限子树', r.status + ' ' + r.text.slice(0, 160));

  console.log('\n== 4. D2 嵌套共享根与 junction ==');
  r = await asBob('/api/list?dir=' + q('Child'));
  ok(r.status === 404, 'bob 直接访问受限子根 Child 404', r.status);
  r = await asBob('/api/list?dir=' + q('Parent/secretSub'));
  ok(r.status === 404 && !r.text.includes('secret.txt'), 'bob 经父根路径列举受限子根 404', r.status + ' ' + r.text.slice(0, 160));
  r = await asBob('/file?rel=' + q('Parent/secretSub/secret.txt'));
  ok(r.status === 404 && !r.text.includes('SECRET-NESTED'), 'bob 经父根路径读取受限子根正文 404', r.status + ' ' + r.text.slice(0, 120));
  r = await asBob('/api/list?dir=' + q('Parent'));
  ok(r.status === 200 && !r.text.includes('secretSub'), 'bob 列举 Parent 不暴露受限子根目录名', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('Parent/public'));
  ok(r.status === 200 && !r.text.includes('leak'), 'bob 列举 Parent/public 不暴露指向受限子根的链接名', r.status + ' ' + r.text.slice(0, 200));
  r = await asBob('/api/list?dir=' + q('Parent/public/leak'));
  ok(r.status === 404, 'bob 经父根内 junction 访问受限子根 404', r.status);
  r = await asBob('/file?rel=' + q('Parent/public/leak/secret.txt'));
  ok(r.status === 404 && !r.text.includes('SECRET-NESTED'), 'bob 经父根内 junction 读取受限子根正文 404', r.status + ' ' + r.text.slice(0, 120));
  r = await asAlice('/api/list?dir=' + q('Child'));
  ok(r.status === 200 && r.text.includes('secret.txt'), 'alice 直接访问 Child 200', r.status);
  r = await asAlice('/api/list?dir=' + q('Parent/secretSub'));
  ok(r.status === 200 && r.text.includes('secret.txt'), 'alice 经父根路径访问受限子根 200', r.status);
  r = await asAlice('/file?rel=' + q('Parent/public/leak/secret.txt'));
  ok(r.status === 200 && r.text.includes('SECRET-NESTED'), 'alice 经 junction 读取受限子根正文 200', r.status);
  r = await req({ path: '/api/list?dir=' + q('Parent/secretSub'), headers: same });
  ok(r.status === 200 && r.text.includes('secret.txt'), '本机经父根路径访问受限子根 200', r.status);

  console.log('\n== 5. 旧直链 k= 令牌受真实目标权限约束 ==');
  r = await req({ path: '/api/fileinfo?rel=' + q('Media/public/open.txt'), headers: same });
  ok(r.status === 200 && r.json && typeof r.json.direct === 'string', '本机 fileinfo 触发直链密钥生成', r.status);
  let tokenSecret = '';
  for (let i = 0; i < 30 && !tokenSecret; i++) {
    try { tokenSecret = fs.readFileSync(path.join(dataDir, 'file-token.key'), 'utf8').trim(); } catch {}
    if (!tokenSecret) await sleep(100);
  }
  ok(!!tokenSecret, '隔离实例生成 file-token.key', tokenSecret.length);
  const mkToken = (rel, user, abs) => {
    const st = fs.statSync(abs);
    const h = crypto.createHash('sha1').update('file|' + tokenSecret + '|' + rel + '|' + st.size + '|' + Math.round(st.mtimeMs) + '|' + (user || '')).digest('hex').slice(0, 32);
    const tag = user ? Buffer.from(String(user), 'utf8').toString('base64url') : '~';
    return tag + '.' + h;
  };
  for (const [label, rel, abs] of [
    ['点段', 'Media/./private/secret.txt', path.join(privateDir, 'secret.txt')],
    ['junction', 'Media/public/leak/secret.txt', path.join(privateDir, 'secret.txt')],
    ['rootlink', 'MAIN/public/rootlink/private2/secret2.txt', path.join(mainPrivateDir, 'secret2.txt')],
    ['anc', 'MAIN/public/anc/deep/deepsecret.txt', path.join(mainDeepDir, 'deepsecret.txt')],
    ['嵌套父根', 'Parent/public/leak/secret.txt', path.join(parentSecretDir, 'secret.txt')],
  ]) {
    const tk = mkToken(rel, bob, abs);
    r = await req({ path: '/file?rel=' + q(rel) + '&k=' + encodeURIComponent(tk), src: '127.0.0.2', host: LAN_HOST, headers: { Authorization: bobAuth } });
    ok(r.status === 404 && !r.text.includes('SECRET') && !r.text.includes('TOP-SECRET'), 'bob 旧直链令牌 ' + label + ' 被拒', r.status + ' ' + r.text.slice(0, 100));
  }
  {
    const rel = 'Media/public/leak/secret.txt';
    const tk = mkToken(rel, alice, path.join(privateDir, 'secret.txt'));
    r = await req({ path: '/file?rel=' + q(rel) + '&k=' + encodeURIComponent(tk), src: '127.0.0.4', host: LAN_HOST });
    ok(r.status === 200 && r.text.includes('TOP-SECRET'), 'alice 旧直链令牌经 junction 读取受限文件 200', r.status + ' ' + r.text.slice(0, 100));
  }

  console.log('\n== 6. F-03 429 响应 ==');
  const badAuth = basicOf(bob, 'wrong-' + crypto.randomBytes(8).toString('hex'));
  const seen = [];
  for (let i = 0; i < 8; i++) {
    const x = await req({ path: '/api/config', src: '127.0.0.3', host: LAN_HOST, headers: { Authorization: badAuth, Accept: 'application/json' } });
    seen.push(x.status);
  }
  ok(seen.includes(429), '连续错误 Basic 凭据后进入 429', JSON.stringify(seen));
  r = await req({ path: '/api/config', src: '127.0.0.3', host: LAN_HOST, headers: { Accept: 'application/json' } });
  ok(r.status === 429, 'API 请求在退避期返回 429', r.status);
  ok(r.headers && !r.headers['www-authenticate'], 'API 429 不带 WWW-Authenticate 挑战头', r.headers && r.headers['www-authenticate']);
  ok(/application\/json/i.test(String((r.headers || {})['content-type'] || '')), 'API 429 返回 JSON Content-Type', (r.headers || {})['content-type']);
  ok(r.json && typeof r.json.error === 'string' && r.json.error.length > 0, 'API 429 正文是可解析 JSON 且带 error', r.text.slice(0, 160));
  ok(r.json && r.json.retryAfterSec === 15, 'API 429 JSON 带 retryAfterSec=15', r.json && r.json.retryAfterSec);
  ok(String((r.headers || {})['retry-after'] || '') === '15', 'API 429 保留 Retry-After: 15', (r.headers || {})['retry-after']);
  r = await req({ path: '/', src: '127.0.0.3', host: LAN_HOST, headers: { Accept: 'text/html,application/xhtml+xml' } });
  ok(r.status === 429, '文档请求在退避期返回 429', r.status);
  ok(r.headers && !r.headers['www-authenticate'], '文档 429 不带 WWW-Authenticate 挑战头', r.headers && r.headers['www-authenticate']);
  ok(/text\/html/i.test(String((r.headers || {})['content-type'] || '')) && r.text.includes('尝试次数过多'), '文档 429 返回 HTML 等待页', (r.headers || {})['content-type']);
  r = await req({ path: '/api/config', src: '127.0.0.4', host: LAN_HOST, headers: { Authorization: aliceAuth, Accept: 'application/json' } });
  ok(r.status === 200, '退避只影响触发 IP, 其他 IP 正常访问', r.status);

  console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch {} }
  await sleep(400);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
process.exit(fail ? 1 : 0);
