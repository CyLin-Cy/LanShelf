/* T-20261224-03: list no longer computes native; play/plan decides on demand (2026-12-24).
   Runs a temporary server instance on a temp root and checks:
     1) /api/list entries for videos carry NO native field (no per-video moov parse while listing);
     2) /api/play/plan returns the correct native verdict for real ffmpeg-generated MP4/MOV
        fixtures: H.264+AAC, H.264+AC3, MPEG-4 Part 2+AAC, faststart vs moov-at-end, and a tiny
        broken MP4;
     3) /api/probe metadata still parses via the sync mp4Tracks path.
   Usage: node test/mp4async.mjs
   Requires ffmpeg; exits 0 with SKIP when ffmpeg is unavailable. */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: manual suite (node test/mp4async.mjs)');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.MP4ASYNC_PORT || 8951);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-mp4async-'));
const MEDIA = path.join(tmp, 'media');
fs.mkdirSync(MEDIA, { recursive: true });
const ROOTNAME = path.basename(MEDIA);

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ff(args) {
  return spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
}
function gen(name, args) {
  const r = ff(args);
  if (r.error) return 'ffmpeg not found: ' + r.error.message;
  if (r.status !== 0) return 'ffmpeg failed for ' + name + ': ' + String(r.stderr || '').slice(0, 300);
  return '';
}

const src = ['-f', 'lavfi', '-i', 'testsrc=duration=0.6:size=64x64:rate=5'];
const aud = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.6'];
const genErr = [
  gen('native.mp4', [...src, ...aud, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(MEDIA, 'native.mp4')]),
  gen('fast.mp4', [...src, ...aud, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', path.join(MEDIA, 'fast.mp4')]),
  gen('native.mov', [...src, ...aud, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(MEDIA, 'native.mov')]),
  gen('ac3.mp4', [...src, ...aud, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'ac3', '-shortest', path.join(MEDIA, 'ac3.mp4')]),
  gen('mpeg4.mp4', [...src, ...aud, '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', path.join(MEDIA, 'mpeg4.mp4')]),
].filter(Boolean);
if (genErr.length) {
  console.log('  SKIP: ffmpeg fixture generation unavailable: ' + genErr[0]);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  process.exit(0);
}
fs.writeFileSync(path.join(MEDIA, 'tiny.mp4'), 'x');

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

  const list = await get('/api/list?dir=' + q(ROOTNAME));
  ok(list.status === 200 && list.json && Array.isArray(list.json.entries), '/api/list returns entries', 'status=' + list.status);
  const byName = new Map((list.json && list.json.entries || []).map((e) => [e.name, e]));
  ok(byName.size === 6, 'all 6 fixture files listed', 'count=' + byName.size);
  for (const [name, e] of byName) {
    ok(e.kind === 'video' && !Object.prototype.hasOwnProperty.call(e, 'native'),
      'list entry has no native field ' + name, JSON.stringify(e));
  }
  const want = {
    'native.mp4': true,
    'fast.mp4': true,
    'native.mov': true,
    'ac3.mp4': false,
    'mpeg4.mp4': false,
    'tiny.mp4': true,
  };
  for (const [name, expected] of Object.entries(want)) {
    const plan = await get('/api/play/plan?rel=' + q(ROOTNAME + '/' + name) + '&audio=0');
    const j = plan.json || {};
    ok(plan.status === 200 && (j.native === true) === expected
      && (expected ? j.ready === true && j.converting === false : j.native !== true),
      'plan native ' + name + ' === ' + expected, 'plan=' + plan.body.slice(0, 220));
  }
  const probeWant = {
    'native.mp4': { video: 'avc1', audio: 'mp4a' },
    'fast.mp4': { video: 'avc1', audio: 'mp4a' },
    'native.mov': { video: 'avc1', audio: 'mp4a' },
    'ac3.mp4': { video: 'avc1', audio: 'ac-3' },
    'mpeg4.mp4': { video: 'mp4v', audio: 'mp4a' },
  };
  for (const [name, w] of Object.entries(probeWant)) {
    const pr = await get('/api/probe?rel=' + q(ROOTNAME + '/' + name));
    const j = pr.json || {};
    ok(pr.status === 200 && j.width === 64 && j.height === 64 && j.video === w.video && j.audio === w.audio,
      'probe mp4Tracks metadata ' + name + ' (64x64 ' + w.video + '/' + w.audio + ')',
      JSON.stringify({ status: pr.status, width: j.width, height: j.height, video: j.video, audio: j.audio }));
  }
} catch (e) {
  fail++;
  console.log('  XX  unexpected: ' + (e && e.stack || e));
} finally {
  try { child.kill(); } catch (_) {}
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nmp4async: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}
