/* 静态资源 gzip 体检 (2026-12-14 建).

   钉住 2026-12-14 那次改动 (见 test/定案-静态资源压缩-2026-12-14.md):
   1  /, /settings, /app.css 在 Accept-Encoding: gzip 下必须回 Content-Encoding: gzip,
      且正文明显小于原文 (/, /settings 的主脚本 + CSS 占了大头);
   2  同一份内容两种表示 (压/不压) **共用一个 ETag**, 并带 Vary: Accept-Encoding --
      两个 ETag 会让浏览器存两份副本, 没有 Vary 会让中间缓存把 gzip 发给不支持 gzip 的客户端;
   3  带旧 ETag 的请求, 不管带不带 Accept-Encoding, 都必须回 304;
   4  不压的响应: favicon.svg (176B < GZIP_MIN_BYTES) 与 cue-preview.mp4 的 Range 请求
      不得带 Content-Encoding (压了会破坏 byte-range 语义);
   5  不压缩时正文逐字节等于源文件 (证明没被改坏).

   ⚠ 自起实例 + 临时数据/缓存目录, 不碰 8787, 不写 logs/.
   用法: node test/gzipcheck.mjs   (GZPORT 可覆盖)                              */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'gzipcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.GZPORT || 8802);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-gzipcheck-'));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};

function get(pathname, headers = {}) {
  if (!headers['Sec-Fetch-Site'] && !headers['sec-fetch-site']) headers['Sec-Fetch-Site'] = 'same-origin';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env,
    PORT: String(PORT),
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    BROWSE_ROOT: tmp,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });
const stop = () => { try { child.kill(); } catch {} };

try {
  let up = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try { await get('/favicon.svg'); up = true; break; } catch {}
  }
  if (!up) throw new Error('服务没起来(15s). 输出:\n' + serverOut);

  const gz = (p, extra = {}) => get(p, { 'Accept-Encoding': 'gzip', ...extra });
  const plain = (p, extra = {}) => get(p, { ...extra });

  /* ---------- 1. 三份大资源确实被压了, 且解出来与原文一致 ---------- */
  for (const [p, limit] of [['/', 600000], ['/settings', 1300000], ['/app.css', 200000]]) {
    console.log('\n' + p);
    const a = await gz(p);
    const b = await plain(p);
    ok(a.status === 200 && b.status === 200, '两者都是 200', a.status + '/' + b.status);
    ok(a.headers['content-encoding'] === 'gzip', '带 gzip 时 Content-Encoding: gzip',
      JSON.stringify(a.headers['content-encoding'] || null));
    ok(a.headers.vary === 'Accept-Encoding', 'Vary: Accept-Encoding', JSON.stringify(a.headers.vary || null));
    ok(a.raw.length < limit, '压缩后 < ' + limit + ' 字节', a.raw.length);
    ok(a.raw.length < b.raw.length, '压缩后小于原文', a.raw.length + ' < ' + b.raw.length);
    let unzipped = null;
    try { unzipped = zlib.gunzipSync(a.raw); } catch (_) {}
    ok(!!unzipped && unzipped.equals(b.raw), 'gunzip 后与不压的正文逐字节一致',
      unzipped ? unzipped.length + ' vs ' + b.raw.length : 'gunzip 失败');
    ok(a.headers.etag === b.headers.etag && !!a.headers.etag,
      '两种表示共用同一个 ETag', String(a.headers.etag));
    ok(!b.headers['content-encoding'], '不带 Accept-Encoding 时没有 Content-Encoding',
      JSON.stringify(b.headers['content-encoding'] || null));
  }

  /* ---------- 2. 304 在两种表示下都成立 ---------- */
  console.log('\n304 协商');
  const r1 = await gz('/app.css');
  const r2 = await gz('/app.css', { 'If-None-Match': r1.headers.etag });
  const r3 = await plain('/app.css', { 'If-None-Match': r1.headers.etag });
  ok(r2.status === 304 && r3.status === 304, '带 ETag + gzip / 带 ETag + 不压 都是 304',
    r2.status + '/' + r3.status);
  ok(r2.raw.length === 0 && r3.raw.length === 0, '304 正文 0 字节', r2.raw.length + '/' + r3.raw.length);
  ok(r2.headers.etag === r1.headers.etag, '304 的 ETag 与 200 相同', String(r2.headers.etag));

  /* ---------- 3. 小文件不压 ---------- */
  console.log('\n小于 GZIP_MIN_BYTES 的文件');
  const sv = await gz('/favicon.svg');
  ok(sv.status === 200 && !sv.headers['content-encoding'], 'favicon.svg (176B) 不被压缩',
    sv.raw.length + 'B enc=' + JSON.stringify(sv.headers['content-encoding'] || null));

  /* ---------- 3b. Accept-Encoding 的 q 权重 ---------- */
  console.log('\nAccept-Encoding 的 q=0 明确拒绝');
  const q0 = await get('/app.css', { 'Accept-Encoding': 'gzip;q=0' });
  ok(!q0.headers['content-encoding'], 'gzip;q=0 不压', JSON.stringify(q0.headers['content-encoding'] || null));
  const q1 = await get('/app.css', { 'Accept-Encoding': 'gzip;q=0.5' });
  ok(q1.headers['content-encoding'] === 'gzip', 'gzip;q=0.5 照压', JSON.stringify(q1.headers['content-encoding'] || null));

  /* ---------- 4. Range 响应绝不能压 ---------- */
  console.log('\nserveRaw 的 Range 响应');
  const mp4 = await gz('/cue-preview.mp4', { Range: 'bytes=0-99' });
  ok(mp4.status === 206, 'Range 请求回 206', mp4.status);
  ok(!mp4.headers['content-encoding'], 'Range 响应没有 Content-Encoding',
    JSON.stringify(mp4.headers['content-encoding'] || null));
  ok(mp4.raw.length === 100, 'Range 正文恰好 100 字节', mp4.raw.length);

  /* ---------- 5. 改动源文件后 ETag 变 ---------- */
  console.log('\n改动后 ETag 必须变');
  const cssAbs = path.join(ROOT, 'public', 'app.css');
  const cb = fs.statSync(cssAbs);
  const e0 = (await gz('/app.css')).headers.etag;
  fs.utimesSync(cssAbs, cb.atime, new Date(cb.mtimeMs + 2000));
  /* 等一秒: 小于 GZIP 的 mtime 精度之外, readStaticCached 按 mtimeMs 判命中, 但
     有的文件系统精度是 1 秒. */
  await new Promise((r) => setTimeout(r, 1100));
  const e1 = (await gz('/app.css')).headers.etag;
  fs.utimesSync(cssAbs, cb.atime, cb.mtime);
  ok(e1 !== e0, '改 app.css 的 mtime 后 /app.css 的 ETag 变了', e0 + ' -> ' + e1);
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + e.message);
} finally {
  stop();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\ngzipcheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
