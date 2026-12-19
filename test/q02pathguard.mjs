#!/usr/bin/env node
/* Q-02 工具路径权限与可信路径策略专项回归.
   覆盖: 权限默认关闭, 相对/UNC/临时/不可信路径拒绝, 任意 JS/伪装包未加载,
   FFmpeg 合法本地路径与恢复自动, Sharp 合法包与恢复自动, 细粒度审计.
   全程临时数据目录与临时端口; 合法 Sharp 夹具建在 BASE_DIR/test-manual 下并清理. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/q02pathguard.mjs)');
  process.exit(0);
}

import { spawn, execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.Q02PORT || 8895);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 300) : '')); }
};

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q02-'));
const dataDir = path.join(tmpRoot, 'data');
const cacheDir = path.join(tmpRoot, 'cache');
const logDir = path.join(tmpRoot, 'logs');
const localDir = path.join(tmpRoot, 'localappdata');
const browseDir = path.join(tmpRoot, 'browse');
for (const d of [dataDir, cacheDir, logDir, localDir, browseDir]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({ folders: [{ name: 'MAIN', path: browseDir }], overrides: {} }, null, 2));

const fixtureRoot = path.join(ROOT, 'test-manual', 'q02-' + process.pid + '-' + crypto.randomBytes(3).toString('hex'));
fs.mkdirSync(fixtureRoot, { recursive: true });
const marker = path.join(tmpRoot, 'marker-loaded.txt');
const HOST = `127.0.0.1:${PORT}`;
const H = { Host: HOST, 'Sec-Fetch-Site': 'same-origin' };

function req(method, pathname, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const headers = Object.assign({}, H);
  if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message, text: '', json: null }));
    if (payload) r.write(payload);
    r.end();
  });
}

const post = (p, body) => req('POST', p, body);
let ffmpegReal = '';
try {
  const out = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true });
  ffmpegReal = String(out).split(/\r?\n/).map((s) => s.trim()).find((s) => /ffmpeg\.exe$/i.test(s)) || '';
} catch {}

function writeFakePackage(dir, pkgName, mainRel, markerPath) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: pkgName, version: '0.0.0', main: mainRel }, null, 2));
  const entry = path.resolve(dir, mainRel);
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.writeFileSync(entry, [
    'const fs = require("fs");',
    'try { fs.appendFileSync(' + JSON.stringify(markerPath) + ', "loaded\\n"); } catch (_) {}',
    'function sharp() {}',
    'sharp.versions = { sharp: "0.0.0-test", vips: "0.0.0-test" };',
    'sharp.format = {};',
    'sharp.cache = function () {};',
    'sharp.concurrency = function () {};',
    'sharp.simd = function () {};',
    'module.exports = sharp;',
    '',
  ].join('\n'), 'utf8');
}

let server = null;
try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      LOCALAPPDATA: localDir, BROWSE_ROOT: browseDir, SEARCH_ENGINE: 'index',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(250);
    try { const r = await req('GET', '/api/config?full=1'); up = r.status === 200; } catch {}
  }
  if (!up) throw new Error('测试服务没起来');

  console.log('\n== 1. 权限默认关闭 ==');
  let r = await req('GET', '/api/config?full=1');
  const rp = r.json && r.json.admin && r.json.admin.remotePerms;
  ok(r.status === 200 && rp && rp.sharpPath === false && rp.ffmpegPath === false, '远程默认权限 sharpPath/ffmpegPath 均为 false', JSON.stringify(rp));
  ok(rp && Object.keys(rp).length === 21, '权限清单 21 键', rp && Object.keys(rp).length);
  ok(rp && rp.cache === true && rp.play === true, 'cache/play 默认仍开启', JSON.stringify(rp));

  console.log('\n== 2. FFmpeg 路径负向 (必须未执行/未写配置) ==');
  const evilJs = path.join(fixtureRoot, 'evil.js');
  fs.writeFileSync(evilJs, 'require("fs").appendFileSync(' + JSON.stringify(marker) + ', "ffmpeg-js\\n");\n', 'utf8');
  const tempExe = path.join(tmpRoot, 'ffmpeg.exe');
  fs.writeFileSync(tempExe, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)]));
  const cases = [
    ['相对路径', '.\\evil.exe'],
    ['UNC 路径', '\\\\server\\share\\ffmpeg.exe'],
    ['临时目录 ffmpeg.exe', tempExe],
    ['任意 JS 文件', evilJs],
    ['不存在路径', path.join(ROOT, 'test-manual', 'q02-no-such-ffmpeg.exe')],
    ['系统目录非 ffmpeg', 'C:\\Windows\\System32\\cmd.exe'],
  ];
  for (const [name, p] of cases) {
    const q = await post('/api/playcfg', { action: 'ffmpeg', path: p });
    ok(q.status === 400, '拒绝 ' + name, q.status + ':' + ((q.json && q.json.error) || ''));
  }
  ok(!fs.existsSync(marker), '负向用例未加载/执行任意脚本', fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '');
  const cfgAfterNeg = await req('GET', '/api/thumbcache');
  ok(cfgAfterNeg.status === 200 && !cfgAfterNeg.json.ffmpeg, '负向用例未写入 ffmpeg 配置', cfgAfterNeg.json && cfgAfterNeg.json.ffmpeg);

  console.log('\n== 3. FFmpeg 合法本地路径与恢复默认 ==');
  if (!ffmpegReal) {
    ok(false, '找到本机 ffmpeg.exe 供正向对照');
  } else {
    r = await post('/api/playcfg', { action: 'ffmpeg', path: ffmpegReal });
    ok(r.status === 200 && r.json && r.json.auto === false && /ffmpeg\.exe$/i.test(r.json.ffmpeg || ''), '合法本地 ffmpeg 路径 200', r.status + ':' + r.text.slice(0, 160));
    ok(r.json && typeof r.json.active === 'string' && /ffmpeg\.exe$/i.test(r.json.active), '返回实际生效的 active 路径', r.json && r.json.active);
    const cfg = await req('GET', '/api/thumbcache');
    ok(cfg.status === 200 && cfg.json && /ffmpeg\.exe$/i.test(cfg.json.ffmpeg || ''), 'ffmpeg 配置已保存', cfg.json && cfg.json.ffmpeg);
    r = await post('/api/playcfg', { action: 'ffmpeg', path: '' });
    ok(r.status === 200 && r.json && r.json.auto === true, '恢复自动探测 200', r.status + ':' + r.text.slice(0, 120));
  }

  console.log('\n== 4. Sharp 路径负向 (任意 JS/伪装包未加载) ==');
  const tempSharp = path.join(tmpRoot, 'node_modules', 'sharp');
  writeFakePackage(tempSharp, 'sharp', 'index.js', marker);
  const badNamePkg = path.join(fixtureRoot, 'not-sharp');
  writeFakePackage(badNamePkg, 'evil', 'index.js', marker);
  const outsidePkg = path.join(fixtureRoot, 'sharp-outside');
  fs.mkdirSync(outsidePkg, { recursive: true });
  fs.writeFileSync(path.join(outsidePkg, 'package.json'), JSON.stringify({ name: 'sharp', main: '../evil-outside.js' }));
  fs.writeFileSync(path.join(fixtureRoot, 'evil-outside.js'), 'require("fs").appendFileSync(' + JSON.stringify(marker) + ', "outside\\n");\n', 'utf8');
  const sharpCases = [
    ['相对路径', '.\\sharp'],
    ['UNC 路径', '\\\\server\\share\\sharp'],
    ['临时目录 sharp 包', tempSharp],
    ['任意 JS 文件', evilJs],
    ['包名不是 sharp', badNamePkg],
    ['入口指向包外', outsidePkg],
  ];
  for (const [name, p] of sharpCases) {
    const q = await post('/api/thumbcache', { action: 'sharp', path: p });
    ok(q.status === 400, '拒绝 ' + name, q.status + ':' + ((q.json && q.json.error) || ''));
  }
  ok(!fs.existsSync(marker), '负向用例未 require 任意模块', fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '');
  const cfgAfterSharpNeg = await req('GET', '/api/thumbcache');
  ok(cfgAfterSharpNeg.status === 200 && !cfgAfterSharpNeg.json.sharpPath, '负向用例未写入 sharpPath 配置', cfgAfterSharpNeg.json && cfgAfterSharpNeg.json.sharpPath);

  console.log('\n== 5. Sharp 合法包与恢复默认 ==');
  const goodSharp = path.join(fixtureRoot, 'node_modules', 'sharp');
  writeFakePackage(goodSharp, 'sharp', 'index.js', marker);
  r = await post('/api/thumbcache', { action: 'sharp', path: goodSharp });
  ok(r.status === 200 && r.json && r.json.auto === false && /sharp/i.test(r.json.active || ''), '可信目录内结构完整的 sharp 包 200', r.status + ':' + r.text.slice(0, 200));
  ok(fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').includes('loaded'), '合法包确实加载 (正向对照)', fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '');
  r = await post('/api/thumbcache', { action: 'sharp', path: '' });
  ok(r.status === 200 && r.json && r.json.auto === true, '恢复自动 Sharp 探测 200', r.status + ':' + r.text.slice(0, 120));

  console.log('\n== 6. 细粒度审计 ==');
  const auditFile = path.join(logDir, 'admin-audit.log');
  const auditText = fs.existsSync(auditFile) ? fs.readFileSync(auditFile, 'utf8') : '';
  ok(auditText.includes('"action":"sharp.path"') || auditText.includes('"action": "sharp.path"'), '审计含 sharp.path');
  ok(auditText.includes('"action":"ffmpeg.path"') || auditText.includes('"action": "ffmpeg.path"'), '审计含 ffmpeg.path');
  ok(auditText.includes('perm-denied') || auditText.includes('untrusted-dir') || auditText.includes('not-sharp-package') || auditText.includes('temp-dir'), '审计记录拒绝原因码');

  console.log('\n== 结果: ' + pass + ' 通过 / ' + fail + ' 失败 ==');
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  if (server) { try { server.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  try { fs.rmSync(fixtureRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
process.exit(fail ? 1 : 0);
