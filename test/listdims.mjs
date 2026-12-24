/* T-20261224-05: list no longer reads image headers inline; image dims come on demand via /api/dims.
   Runs a temporary server instance on a temp root with pure-Node generated PNG fixtures:
     1) /api/list entries for images carry NO width/height (inline dim read removed from listSingle);
     2) /api/dims?rel=<image> still returns the correct { width, height };
     3) server log for /api/list has no dim= stage; recursive scan logs scan= (not scan+dim=);
     4) recursive=1&kind=image also returns entries without width/height.
   No ffmpeg / sharp / Chrome needed.
   Usage: node test/listdims.mjs */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: manual suite (node test/listdims.mjs)');
  process.exit(0);
}

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.LISTDIMS_PORT || 8954);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-listdims-'));
const MEDIA = path.join(tmp, 'media');
const SUB = path.join(MEDIA, 'sub');
fs.mkdirSync(SUB, { recursive: true });
const ROOTNAME = path.basename(MEDIA);

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* pure-Node PNG fixture (same approach as homecardprefs.mjs) */
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * stride + 1 + x * 3;
      raw[o] = Math.round(30 + 190 * x / w);
      raw[o + 1] = Math.round(90 + 110 * y / h);
      raw[o + 2] = Math.round(210 - 130 * x / w);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const fixtures = [
  { name: 'small.png', w: 8, h: 6, dir: MEDIA },
  { name: 'wide.png', w: 48, h: 12, dir: SUB },
  { name: 'tall.png', w: 12, h: 48, dir: SUB },
];
for (const f of fixtures) fs.writeFileSync(path.join(f.dir, f.name), makePng(f.w, f.h));

function req(method, pathname) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers: { 'Sec-Fetch-Site': 'same-origin' } }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(s); } catch (_) {}
        resolve({ status: res.statusCode, json, body: s });
      });
    });
    r.on('error', reject);
    r.end();
  });
}
const get = (p) => req('GET', p);
const q = (rel) => encodeURIComponent(rel);

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  env: {
    ...process.env,
    PORT: String(PORT),
    LANSHELF_DATA: path.join(tmp, 'data'),
    LANSHELF_CACHE: path.join(tmp, 'cache'),
    LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
    BROWSE_ROOT: MEDIA,
    SEARCH_ENGINE: 'index',
    SHARP_DISABLE: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOut = '';
child.stdout.on('data', (d) => { serverOut += d; });
child.stderr.on('data', (d) => { serverOut += d; });
try {
  let up = false;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try { await get('/api/list?dir='); up = true; break; } catch (_) {}
  }
  if (!up) throw new Error('server did not start: ' + serverOut.slice(-400));

  /* 1. listSingle: entries for images carry no width/height */
  const list = await get('/api/list?dir=' + q(ROOTNAME));
  ok(list.status === 200 && list.json && Array.isArray(list.json.entries), '/api/list returns entries', 'status=' + list.status);
  const byName = new Map((list.json && list.json.entries || []).map((e) => [e.name, e]));
  ok(byName.size === 2, 'root list has 2 items (small.png + sub)', 'count=' + byName.size);
  const e0 = byName.get('small.png');
  ok(Boolean(e0) && e0.kind === 'image', 'small.png classified as image', JSON.stringify(e0));
  ok(Boolean(e0) && !Object.prototype.hasOwnProperty.call(e0, 'width') && !Object.prototype.hasOwnProperty.call(e0, 'height'),
    'list image entry carries NO width/height', JSON.stringify(e0));

  /* 2. /api/dims still returns the real dimensions */
  const dim = await get('/api/dims?rel=' + q(ROOTNAME + '/small.png'));
  ok(dim.status === 200 && dim.json && dim.json.width === 8 && dim.json.height === 6,
    '/api/dims returns 8x6 for small.png', JSON.stringify(dim.json));

  /* 3. server log: list has no dim= stage; recursive scan logs scan= not scan+dim= */
  const listLine = (serverOut.match(/GET 200 \/api\/list\?dir=[^\r\n]*/g) || []).filter((l) => /stat=/.test(l)).join('\n');
  ok(!/(^|\s)dim=/.test(listLine), 'list request log has no dim= stage', listLine.slice(0, 200));
  ok(/(^|\s)scan\+dim=/.test(serverOut) === false, 'no scan+dim= stage anywhere in server log');

  /* 4. recursive=1&kind=image: entries also carry no width/height, log uses scan= */
  const before = serverOut.length;
  const rec = await get('/api/list?dir=' + q(ROOTNAME) + '&recursive=1&kind=image');
  ok(rec.status === 200 && rec.json && Array.isArray(rec.json.entries), 'recursive list returns entries', 'status=' + rec.status);
  const recImgs = (rec.json && rec.json.entries || []).filter((e) => e.kind === 'image');
  ok(recImgs.length === 3, 'recursive scan finds all 3 images', 'count=' + recImgs.length);
  ok(recImgs.every((e) => !Object.prototype.hasOwnProperty.call(e, 'width') && !Object.prototype.hasOwnProperty.call(e, 'height')),
    'recursive image entries carry NO width/height', JSON.stringify(recImgs.slice(0, 2)));
  await sleep(300);
  const recOut = serverOut.slice(before);
  ok(/(^|\s)scan=\d+ms/.test(recOut), 'recursive request log has scan= stage', recOut.slice(-200).replace(/\r?\n/g, ' | '));
  ok(/(^|\s)scan\+dim=/.test(recOut) === false, 'recursive request log has no scan+dim= stage');

  /* 5. dims for the other fixtures correct after lazy fetch */
  const dim2 = await get('/api/dims?rel=' + q(ROOTNAME + '/sub/wide.png'));
  const dim3 = await get('/api/dims?rel=' + q(ROOTNAME + '/sub/tall.png'));
  ok(dim2.status === 200 && dim2.json && dim2.json.width === 48 && dim2.json.height === 12, '/api/dims returns 48x12 for wide.png', JSON.stringify(dim2.json));
  ok(dim3.status === 200 && dim3.json && dim3.json.width === 12 && dim3.json.height === 48, '/api/dims returns 12x48 for tall.png', JSON.stringify(dim3.json));
} catch (e) {
  fail++;
  console.log('  XX  unexpected: ' + (e && e.stack || e));
} finally {
  try { child.kill(); } catch (_) {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nlistdims: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
