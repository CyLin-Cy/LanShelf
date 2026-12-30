#!/usr/bin/env node
/* Q-01 本机信任边界专项回归.
   覆盖: 正常本机同源, 地址栏文档导航, 错误 Host, 跨站 Origin/Referer,
   无来源头, 局域网 IP 认证, 托盘令牌, 直链能力与 /api/list /api/config /file 对照.
   全程临时数据目录与临时端口, 不碰真实 8787/config/logs. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q01trust.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.Q01PORT || 8894);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q01-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'logs');
const localDir = path.join(tmpRoot, 'localappdata');
const browseDir = path.join(tmpRoot, 'browse');
for (const d of [dataDir, cacheDir, logDir, localDir, browseDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(browseDir, 'a.txt'), 'q01-fixture\n', 'utf8');
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [{ name: 'MAIN', path: browseDir }], overrides: {},
}, null, 2), 'utf8');

const lanIp = (() => {
  for (const list of Object.values(os.networkInterfaces() || {})) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '127.0.0.1';
})();
const LOCAL_HOST = `127.0.0.1:${PORT}`;
const LAN_HOST = `${lanIp}:${PORT}`;
const EVIL = 'http://evil.example';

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
const docNav = { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
const crossSite = { 'Sec-Fetch-Site': 'cross-site' };

let server = null;
let userPass = '';
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      LOCALAPPDATA: localDir, BROWSE_ROOT: browseDir, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(250);
    try { const r = await req({ path: '/api/config', headers: same }); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('测试服务没起来');

  console.log('\n== 1. 正常本机同源与地址栏文档导航 ==');
  let r = await req({ path: '/api/config?full=1', headers: same });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === true, '本机同源 /api/config 200 且 me.viaLocal=true', r.status);
  r = await req({ path: '/api/list?dir=MAIN', headers: same });
  ok(r.status === 200 && r.text.includes('a.txt'), '本机同源 /api/list 200 且列出文件', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/', headers: docNav });
  ok(r.status === 200 && /Lan Shelf/i.test(r.text), '地址栏文档导航 GET / 200', r.status);
  r = await req({ path: '/settings', headers: docNav });
  ok(r.status === 200 && r.text.includes('sp-sec'), '地址栏文档导航 GET /settings 200', r.status);
  r = await req({ path: '/api/config', headers: docNav });
  ok(r.status === 401 || r.status === 403, '导航头不能直接免密访问 /api/config', r.status);

  console.log('\n== 2. 错误 Host / DNS rebinding ==');
  r = await req({ path: '/api/list?dir=MAIN', host: `evil.example:${PORT}`, headers: same });
  ok((r.status === 403 || r.status === 401) && !r.text.includes('a.txt'), '错误 Host 的 /api/list 被拒且不泄露目录', r.status);
  r = await req({ path: '/api/config', host: `evil.example:${PORT}`, headers: same });
  ok((r.status === 403 || r.status === 401) && !r.text.includes('viaLocal'), '错误 Host 的 /api/config 被拒且不泄露身份', r.status);
  r = await req({ path: '/file?rel=MAIN/a.txt', host: `evil.example:${PORT}`, headers: same });
  ok(r.status === 403 || r.status === 401, '错误 Host 的 /file 被拒', r.status);
  r = await req({ path: '/file?rel=MAIN/a.txt', host: `evil.example:${PORT}`, headers: docNav });
  ok(r.status === 403 || r.status === 401, '错误 Host 的 /file 文档导航也被拒', r.status);

  console.log('\n== 3. 跨站来源 ==');
  r = await req({ path: '/api/list?dir=MAIN', headers: Object.assign({}, same, { Origin: EVIL }) });
  ok(r.status === 403 && !r.text.includes('a.txt'), '回环源 + 跨站 Origin + same-origin 被拒', r.status);
  r = await req({ path: '/api/config', headers: { Origin: EVIL } });
  ok(r.status === 403 && !r.text.includes('viaLocal'), '仅跨站 Origin 被拒', r.status);
  r = await req({ path: '/api/list?dir=MAIN', headers: crossSite });
  ok(r.status === 403 && !r.text.includes('a.txt'), '仅 Sec-Fetch-Site: cross-site 被拒', r.status);
  r = await req({ path: '/api/list?dir=MAIN', headers: { Referer: EVIL + '/x' } });
  ok(r.status === 403 && !r.text.includes('a.txt'), '跨站 Referer 被拒', r.status);

  console.log('\n== 4. 无 Origin/Referer ==');
  r = await req({ path: '/api/list?dir=MAIN' });
  ok((r.status === 401 || r.status === 403) && !r.text.includes('a.txt'), '无来源头 /api/list 401/403 且不泄露目录', r.status);
  r = await req({ path: '/api/config' });
  ok(r.status === 401 || r.status === 403, '无来源头 /api/config 401/403', r.status);
  r = await req({ path: '/file?rel=MAIN/a.txt' });
  ok(r.status === 401 || r.status === 403, '无来源头 /file 401/403', r.status);
  r = await req({ path: '/api/list?dir=MAIN', headers: { Referer: 'http://127.0.0.1:' + PORT + '/' } });
  ok(r.status === 200 && r.text.includes('a.txt'), '同源 Referer 兜底可用', r.status);

  console.log('\n== 5. 局域网 IP 走正常认证 ==');
  userPass = crypto.randomBytes(18).toString('base64url');
  const uname = 'q01_' + crypto.randomBytes(4).toString('hex');
  r = await req({ method: 'POST', path: '/api/users', headers: same, body: { name: uname, password: userPass } });
  ok(r.status === 200, '本机同源创建临时测试账号', r.status);
  const basic = 'Basic ' + Buffer.from(uname + ':' + userPass).toString('base64');
  r = await req({ path: '/api/list?dir=MAIN', src: '127.0.0.2', host: LAN_HOST });
  ok(r.status === 401 && !r.text.includes('a.txt'), '局域网来源无凭据 401', r.status);
  r = await req({ path: '/api/list?dir=MAIN', src: '127.0.0.2', host: LAN_HOST, headers: { Authorization: basic } });
  ok(r.status === 200 && r.text.includes('a.txt'), '局域网来源 + Basic 认证 200', r.status);
  r = await req({ path: '/api/list?dir=MAIN', src: '127.0.0.2', host: LAN_HOST, headers: { Authorization: basic, Origin: EVIL } });
  ok(r.status === 403, '局域网来源 + 跨站 Origin 即使带 Basic 也被拒', r.status);
  r = await req({ path: '/api/config', src: '127.0.0.2', host: LOCAL_HOST });
  ok(r.status === 401 || r.status === 403, '局域网 TCP 源伪报回环 Host 不免密', r.status);

  console.log('\n== 6. 托盘令牌 ==');
  const tokenFile = path.join(localDir, 'LanShelf', 'local.token');
  let token = '';
  for (let i = 0; i < 20 && !token; i++) { try { token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch {} if (!token) await sleep(100); }
  ok(!!token, '隔离目录生成 local.token');
  r = await req({ path: '/api/config?full=1', headers: { 'x-local-token': token } });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === true, '托盘令牌无 Origin 也可用', r.status);
  r = await req({ path: '/api/config', headers: { 'x-local-token': token + 'x' } });
  ok(r.status === 401, '错误托盘令牌 401', r.status);
  /* A-13 (T-20261230-20): 裸 IPv6 Host ::1 与 [::1]:port 归一化: 不再被 /:\\d+$/ 截成 ':' */
  r = await req({ path: '/api/config?full=1', host: '::1', headers: { 'x-local-token': token } });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === true, 'A-13: 裸 IPv6 Host ::1 + 托盘令牌 200 viaLocal (不再截成冒号)', r.status + ' ' + r.text.slice(0, 120));
  r = await req({ path: '/api/config?full=1', host: '[::1]:' + PORT, headers: { 'x-local-token': token } });
  ok(r.status === 200 && r.json && r.json.me && r.json.me.viaLocal === true, 'A-13: [::1]:port 保留方括号 + 托盘令牌 200 viaLocal', r.status);
  r = await req({ path: '/api/config?full=1', host: '::2', headers: { 'x-local-token': token } });
  ok(r.status === 401 || r.status === 403, 'A-13: 非回环裸 IPv6 Host ::2 + 托盘令牌被拒', r.status);
  r = await req({ path: '/api/config', src: '127.0.0.2', host: LAN_HOST, headers: { 'x-local-token': token } });
  ok(r.status === 401 || r.status === 403, '局域网来源带托盘令牌不免密', r.status);

  console.log('\n== 7. 直链能力对照 ==');
  r = await req({ path: '/api/fileinfo?rel=MAIN/a.txt', headers: same });
  ok(r.status === 200 && r.json && typeof r.json.direct === 'string' && r.json.direct.includes('&k='), '本机同源取得直链', r.status);
  const direct = r.json && r.json.direct ? r.json.direct : '';
  r = await req({ path: direct });
  ok(r.status === 200 && r.text.includes('q01-fixture'), '有效直链无 Origin 可读单文件', r.status);
  r = await req({ path: direct, host: `evil.example:${PORT}` });
  ok(r.status === 403 || r.status === 401, '错误 Host 下有效直链被拒', r.status);
  r = await req({ path: direct, headers: { Origin: EVIL } });
  ok(r.status === 403 || r.status === 401, '跨站 Origin 下有效直链被拒', r.status);
  r = await req({ path: direct, src: '127.0.0.2', host: LAN_HOST });
  ok(r.status === 200 && r.text.includes('q01-fixture'), '局域网 Host 下有效直链可用', r.status);

  console.log('\n== 8. 管理入口统一来源校验 ==');
  r = await req({ method: 'POST', path: '/api/admin/challenge', src: '127.0.0.2', host: LAN_HOST, headers: same, body: { user: uname } });
  ok(r.status === 403 || r.status === 401, '远程管理默认关闭时挑战被拒', r.status);
  r = await req({ method: 'POST', path: '/api/admin/challenge', host: `evil.example:${PORT}`, headers: same, body: { user: uname } });
  ok(r.status === 403 || r.status === 401, '错误 Host 的管理挑战被拒', r.status);
  r = await req({ method: 'POST', path: '/api/admin/challenge', headers: Object.assign({}, same, { Origin: EVIL }), body: { user: uname } });
  ok(r.status === 403 || r.status === 401, '跨站 Origin 的管理挑战被拒', r.status);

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
