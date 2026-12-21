/* P2 regression: native realpath root mapping (src/root-realpath.js).
   Pure unit cases run everywhere with injected fs/underRoot/realRoot; on Windows an optional
   subst-drive integration boots a temp server and verifies /api/search rel/absPath on a
   mapped drive. Usage: node test/rootrealpath.mjs */

if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: manual suite (node test/rootrealpath.mjs)');
  process.exit(0);
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createRootRealpath } = require(path.join(ROOT, 'src', 'root-realpath.js'));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + (extra ? '  -> ' + extra : '')); }
};
const eq = (a, b, label) => ok(a === b, label, 'got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b));

const underRoot = (abs, root) => {
  const a = String(abs || '').toLowerCase();
  const r = String(root || '').toLowerCase();
  if (a === r) return true;
  const prefix = r.endsWith('\\') ? r : r + '\\';
  return a.startsWith(prefix);
};
const realRoots = {
  'Z:\\media': 'Z:\\media', 'Z:\\media\\': 'Z:\\media', 'Z:\\': 'Z:\\', 'Z:\\sub': 'Z:\\sub',
  'C:\\local': 'C:\\local', 'C:\\junc': 'D:\\real', 'C:\\junc\\': 'D:\\real', 'D:\\real\\': 'D:\\real',
  '\\\\srv\\share\\unc': '\\\\srv\\share\\unc',
};
const nativeRoots = {
  'Z:\\media': '\\\\srv\\share\\media', 'Z:\\media\\': '\\\\srv\\share\\media', 'Z:\\': '\\\\srv\\share',
  'Z:\\sub': '\\\\srv\\share\\sub', 'C:\\local': 'C:\\local', 'C:\\junc': 'D:\\real', 'C:\\junc\\': 'D:\\real',
  '\\\\srv\\share\\unc': '\\\\srv\\share\\unc',
};
const realRoot = (p) => (Object.prototype.hasOwnProperty.call(realRoots, p) ? realRoots[p] : p);
let nativeCalls = 0;
const fakeFs = { realpathSync: (p) => realRoot(p) };
fakeFs.realpathSync.native = (p) => {
  nativeCalls++;
  if (Object.prototype.hasOwnProperty.call(nativeRoots, p)) return nativeRoots[p];
  throw new Error('no native root for ' + p);
};
const rr = createRootRealpath({ fs: fakeFs, underRoot, realRoot });

eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\a.mp4', { path: 'Z:\\media' }), 'Z:\\media\\a.mp4', 'mapped root file -> drive path');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\media', { path: 'Z:\\media' }), 'Z:\\media', 'mapped root itself -> configured root');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\a.mp4', { path: 'Z:\\media\\' }), 'Z:\\media\\a.mp4', 'mapped root trailing slash -> no double slash');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\a.mp4', { path: 'Z:\\' }), 'Z:\\a.mp4', 'mapped drive root Z:\\ -> Z:\\a');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share', { path: 'Z:\\' }), 'Z:\\', 'mapped drive root itself -> Z:\\');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\sub\\a.mp4', { path: 'Z:\\sub' }), 'Z:\\sub\\a.mp4', 'mapped subroot -> configured subroot');
eq(rr.mapNativeRealToConfigured('\\\\SRV\\SHARE\\MEDIA\\A.MP4', { path: 'Z:\\media' }), 'Z:\\media\\A.MP4', 'case-insensitive native root, suffix case preserved');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\unc\\a.mp4', { path: '\\\\srv\\share\\unc' }), '\\\\srv\\share\\unc\\a.mp4', 'UNC configured root returns real UNC');
eq(rr.mapNativeRealToConfigured('C:\\local\\a.mp4', { path: 'C:\\local' }), 'C:\\local\\a.mp4', 'local root returns real');
eq(rr.mapNativeRealToConfigured('D:\\real\\a.mp4', { path: 'C:\\junc' }), 'D:\\real\\a.mp4', 'junction root returns non-native real target');
eq(rr.mapNativeRealToConfigured('D:\\real\\a.mp4', { path: 'C:\\junc\\' }), 'D:\\real\\a.mp4', 'junction root trailing slash');
eq(rr.mapNativeRealToConfigured('Z:\\media\\a.mp4', { path: 'Z:\\media' }), 'Z:\\media\\a.mp4', 'already-configured real path returns as-is');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\other\\a.mp4', { path: 'Z:\\media' }), null, 'outside mapped root -> null');
eq(rr.mapNativeRealToConfigured('\\\\srv2\\share\\media\\a.mp4', { path: 'Z:\\media' }), null, 'sibling share -> null');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\media2\\a.mp4', { path: 'Z:\\media' }), null, 'prefix trick (media2 vs media) -> null');
eq(rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\..\\other\\a.mp4', { path: 'Z:\\media' }), 'Z:\\media\\..\\other\\a.mp4', 'mapping does not normalize suffix (caller passes realpath result)');
eq(rr.mapNativeRealToConfigured('', { path: 'Z:\\media' }), null, 'empty real path -> null');

const before = nativeCalls;
rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\b.mp4', { path: 'Z:\\media' });
rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\c.mp4', { path: 'Z:\\media' });
eq(nativeCalls, before, 'realRootNative cache: repeated mapping does not re-query fs');
rr.clear();
rr.mapNativeRealToConfigured('\\\\srv\\share\\media\\d.mp4', { path: 'Z:\\media' });
eq(nativeCalls, before + 1, 'clear() drops cached native roots');

let noNativeCalls = 0;
const fsNoNative = { realpathSync: (p) => { noNativeCalls++; return p === 'Z:\\media' ? 'Z:\\fallback-media' : realRoot(p); } };
const rrNoNative = createRootRealpath({ fs: fsNoNative, underRoot, realRoot });
eq(rrNoNative.realRootNative('Z:\\media'), 'Z:\\fallback-media', 'no fs.realpathSync.native: falls back to fs.realpathSync (distinct value proves fallback called)');
eq(noNativeCalls, 1, 'no fs.realpathSync.native: fallback fs.realpathSync called once');
eq(rrNoNative.mapNativeRealToConfigured('\\\\srv\\share\\media\\a.mp4', { path: 'Z:\\media' }), null, 'no native fallback on mapped UNC: conservative null');
const fsThrow = { realpathSync: (p) => realRoot(p) };
fsThrow.realpathSync.native = () => { throw new Error('not mapped'); };
const rrThrow = createRootRealpath({ fs: fsThrow, underRoot, realRoot });
eq(rrThrow.realRootNative('Z:\\media'), 'Z:\\media', 'native realpath throw: returns literal root');
eq(rrThrow.mapNativeRealToConfigured('\\\\srv\\share\\media\\a.mp4', { path: 'Z:\\media' }), null, 'native realpath throw: conservative null for UNC real');
let typeErr = null;
try { createRootRealpath({ fs: fakeFs }); } catch (e) { typeErr = e; }
ok(typeErr instanceof TypeError, 'createRootRealpath: missing underRoot/realRoot throws TypeError');

/* Optional Windows subst integration. Skipped when subst unavailable. */
async function substIntegration() {
  if (process.platform !== 'win32') {
    console.log('  SKIP  subst integration: not Windows');
    return;
  }
  const letter = ['T', 'U', 'V', 'W', 'X', 'Y', 'R'].find((c) => !fs.existsSync(c + ':\\'));
  if (!letter) {
    console.log('  SKIP  subst integration: no free drive letter');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-rootrp-'));
  const media = path.join(tmp, 'media');
  fs.mkdirSync(media, { recursive: true });
  for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(media, 'video_' + i + '.mp4'), 'x');
  const sub = spawnSync('subst', [letter + ':', tmp], { encoding: 'utf8' });
  if (sub.status !== 0) {
    console.log('  SKIP  subst integration: subst failed: ' + String(sub.stderr || sub.error || '').slice(0, 120));
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    return;
  }
  const PORT = Number(process.env.ROOTREALPATH_PORT || 8953);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: {
      ...process.env, PORT: String(PORT),
      LANSHELF_DATA: path.join(tmp, 'data'), LANSHELF_CACHE: path.join(tmp, 'cache'),
      LANSHELF_LOG_DIR: path.join(tmp, 'logs'),
      BROWSE_ROOT: letter + ':\\media', SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOut = '';
  child.stdout.on('data', (d) => { serverOut += d; });
  child.stderr.on('data', (d) => { serverOut += d; });
  const get = (p) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, headers: { 'Sec-Fetch-Site': 'same-origin' } }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: s }));
    });
    r.on('error', reject);
    r.end();
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let up = false;
    for (let i = 0; i < 60; i++) { await sleep(250); try { await get('/api/list?dir='); up = true; break; } catch (_) {} }
    ok(up, 'subst integration: temp server starts on mapped drive root', serverOut.slice(-200));
    if (!up) return;
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try {
        const st = JSON.parse((await get('/api/stats')).body);
        if (st.search && st.search.entries >= 4) { ready = true; break; }
      } catch (_) {}
      await sleep(250);
    }
    ok(ready, 'subst integration: search index ready on mapped drive');
    const sr = await get('/api/search?q=video&scope=dir&dir=media&limit=10');
    let j = null;
    try { j = JSON.parse(sr.body); } catch (_) {}
    ok(sr.status === 200 && j && j.entries && j.entries.length === 4 && j.dropped === 0,
      'subst integration: /api/search returns 4 entries, dropped 0', sr.body.slice(0, 240));
    ok(j && j.entries && j.entries[0] && j.entries[0].rel === 'media/video_0.mp4',
      'subst integration: rel uses configured root name', j && j.entries && j.entries[0] && j.entries[0].rel);
    ok(j && j.entries && j.entries[0] && String(j.entries[0].absPath || '').startsWith(letter + ':\\media\\'),
      'subst integration: absPath stays in mapped-drive form', j && j.entries && j.entries[0] && j.entries[0].absPath);
  } catch (e) {
    fail++;
    console.log('  XX  subst integration unexpected: ' + (e && e.message || e));
  } finally {
    try { child.kill(); } catch (_) {}
    await Promise.race([new Promise((r) => child.once('exit', r)), sleep(2000)]);
    try { spawnSync('subst', [letter + ':', '/D'], { encoding: 'utf8' }); } catch (_) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  }
}

await substIntegration();
console.log('\nrootrealpath: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
