/* T-20261230-23 (D-21 + D-22): 递归列目录真实实例集成回归.
   覆盖: 递归起点 junction 环检测 (seenDirs 预置 baseReal), 嵌套根按自身 hidden 名单过滤,
   系统目录受"隐藏系统文件夹"开关控制, 普通子目录正常下钻.
   自起临时实例 (临时数据目录/缓存/日志/端口), 不碰真实 8787 与真实配置. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/listrecursive.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra !== undefined ? '  -> ' + String(extra).slice(0, 320) : '')); }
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-listrec-'));
const dataDir = path.join(tmp, 'data');
const cacheDir = path.join(tmp, 'cache');
const logDir = path.join(tmp, 'logs');
const media = path.join(tmp, 'media');
const child = path.join(media, 'child');
const secret = path.join(child, 'secret');
const plain = path.join(child, 'plain');
const nested = path.join(child, 'nested');
fs.mkdirSync(secret, { recursive: true });
fs.mkdirSync(plain, { recursive: true });
fs.mkdirSync(nested, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(path.join(media, '$Recycle.Bin'), { recursive: true });
fs.writeFileSync(path.join(media, 'top.mkv'), 'x');
fs.writeFileSync(path.join(media, '$Recycle.Bin', 'sys.mkv'), 'x');
fs.writeFileSync(path.join(plain, 'ok.mkv'), 'x');
fs.writeFileSync(path.join(secret, 'hidden.mkv'), 'x');
fs.writeFileSync(path.join(nested, 'nested.mkv'), 'x');
let junctionOk = true;
let loopOk = true;
try { fs.symlinkSync(media, path.join(child, 'loop'), 'junction'); } catch { loopOk = false; }
try { fs.symlinkSync(plain, path.join(media, 'linkdir'), 'junction'); } catch { junctionOk = false; }

const MEDIA_NAME = path.basename(media);
const CHILD_NAME = path.basename(child);
fs.writeFileSync(path.join(dataDir, 'folders.json'), JSON.stringify({
  folders: [
    { name: MEDIA_NAME, path: media },
    { name: CHILD_NAME, path: child, hidden: ['secret'] },
  ],
  overrides: {},
}, null, 2));

let server = null;
function req(method, pathname, body) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  const headers = { 'Sec-Fetch-Site': 'same-origin', Host: `127.0.0.1:${PORT}` };
  if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = payload.length; }
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: PORT, path: pathname, method, headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 非 JSON */ }
        resolve({ status: res.statusCode, json, text });
      });
    });
    r.on('error', (e) => resolve({ status: 0, json: null, text: e.message }));
    if (payload) r.write(payload);
    r.end();
  });
}
const q = (rel) => encodeURIComponent(rel);

try {
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), HOST: '127.0.0.1',
      LANSHELF_DATA: dataDir, LANSHELF_CACHE: cacheDir, LANSHELF_LOG_DIR: logDir,
      BROWSE_ROOT: media, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
      LIST_CACHE_TTL_MS: '0',
    }),
    stdio: 'ignore',
  });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    await sleep(200);
    const r = await req('GET', '/api/stats');
    up = r.status === 200;
  }
  ok(up, '临时实例启动');
  if (!up) throw new Error('server did not start');

  const base = await req('GET', '/api/list?dir=' + q(CHILD_NAME) + '&recursive=1');
  ok(base.status === 200 && base.json && Array.isArray(base.json.entries), 'D-21 前提: 递归请求成功', base.status + ' ' + base.text.slice(0, 120));
  const rels = (base.json && base.json.entries || []).map((e) => String(e.rel || '').toLowerCase());
  ok(rels.some((r) => r.endsWith('/ok.mkv')) || (base.json && base.json.entries || []).some((e) => e.name === 'ok.mkv'), 'D-21: 普通子目录仍正常下钻 (plain/ok.mkv)', JSON.stringify(rels.slice(0, 12)));
  ok(!rels.some((r) => r.includes('secret')), 'D-21: 嵌套根自己的 hidden 名单生效 (secret/ 整棵不列)', JSON.stringify(rels.slice(0, 12)));
  ok(rels.some((r) => r.includes('nested')), 'D-21: 同级未隐藏目录仍在结果里 (nested/nested.mkv)', JSON.stringify(rels.slice(0, 12)));
  if (loopOk) {
    ok(base.json && base.json.total <= 12, 'D-21: 指回递归起点的 junction 被环检测拦住, 结果数量有界 (无无限下钻)', JSON.stringify({ total: base.json && base.json.total, rels }));
  } else {
    console.log('  --  junction 不可用, 跳过环检测断言');
  }

  const mediaRec = await req('GET', '/api/list?dir=' + q(MEDIA_NAME) + '&recursive=1');
  const mrels = (mediaRec.json && mediaRec.json.entries || []).map((e) => String(e.rel || '').toLowerCase());
  ok(!mrels.some((r) => r.includes('$recycle.bin')), 'D-22: 系统目录按名字过滤 (hideSystem 默认开, $Recycle.Bin 不列)', JSON.stringify(mrels.slice(0, 12)));
  if (junctionOk) {
    ok(mrels.some((r) => r.includes('linkdir') && r.endsWith('ok.mkv')), 'D-20 联动: 递归列表跟随 junction 子目录 (linkdir/ok.mkv)', JSON.stringify(mrels.slice(0, 12)));
  } else {
    console.log('  --  junction 不可用, 跳过跟随断言');
  }

  const showSys = await req('POST', '/api/browseopts', { hideSystem: false });
  ok(showSys.status === 200, 'D-22 前提: 关闭隐藏系统文件夹成功', showSys.status + ' ' + showSys.text.slice(0, 120));
  const mediaRec2 = await req('GET', '/api/list?dir=' + q(MEDIA_NAME) + '&recursive=1');
  const mrels2 = (mediaRec2.json && mediaRec2.json.entries || []).map((e) => String(e.rel || '').toLowerCase());
  ok(mrels2.some((r) => r.includes('$recycle.bin')), 'D-22: 关掉开关后系统目录重新出现 ($Recycle.Bin/sys.mkv)', JSON.stringify(mrels2.slice(0, 12)));
} catch (e) {
  fail++;
  console.log('  XX  unexpected: ' + (e && e.stack || e));
} finally {
  if (server && server.exitCode === null) {
    try { await req('POST', '/api/shutdown'); } catch { /* ignore */ }
    await sleep(600);
    try { server.kill(); } catch { /* ignore */ }
  }
  await sleep(200);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log('\nlistrecursive: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
