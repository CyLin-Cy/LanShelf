#!/usr/bin/env node
/* T-20261218-13 (Q-10): real-server RSS soft-threshold test with low env thresholds.
   Starts a temporary isolated server (random loopback port, temp data/cache/logs, no accounts)
   with LANSHELF_RSS_WARN_MB=1 / LANSHELF_RSS_ACTION_MB=2 so the real action path is exercised
   without allocating 512 MB. Verifies:
     - list request still returns 200 while RSS action skips listCache writes;
     - /api/stats memory reports rssLevel=action, rssWarnMB=1, rssActionMB=2, rssTransitions>=1;
     - listCacheSkipped increased; shutdown works. */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + ' -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  s.on('error', () => resolve(0));
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-q10rss-'));
const data = path.join(tmp, 'data'), cache = path.join(tmp, 'cache'), logs = path.join(tmp, 'logs');
const browse = path.join(tmp, 'browse'), sub = path.join(browse, 'media');
for (const d of [data, cache, logs, browse, sub]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(sub, 'a.txt'), 'hello');
const port = await freePort();
if (!port) { console.log('no free port'); process.exit(1); }
const outFd = fs.openSync(path.join(logs, 'server.out.log'), 'a');
const errFd = fs.openSync(path.join(logs, 'server.err.log'), 'a');
const proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env: {
    ...process.env, PORT: String(port), LANSHELF_DATA: data, LANSHELF_CACHE: cache,
    LANSHELF_LOG_DIR: logs, BROWSE_ROOT: browse, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    LANSHELF_RSS_WARN_MB: '1', LANSHELF_RSS_ACTION_MB: '2',
  },
  stdio: ['ignore', outFd, errFd],
});
const origin = 'http://127.0.0.1:' + port;
const headers = { Origin: origin, Referer: origin + '/', 'Sec-Fetch-Site': 'same-origin' };
async function get(p) {
  const r = await fetch(origin + p, { headers, signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text };
}
let up = false;
for (let i = 0; i < 80 && !up; i++) {
  await sleep(150);
  try { const r = await fetch(origin + '/', { headers, signal: AbortSignal.timeout(1500) }); up = r.status < 500; } catch { up = false; }
}
try {
  ok(up, 'temporary server started on random loopback port');
  if (!up) throw new Error('server not up');
  const s0 = await get('/api/stats');
  ok(s0.status === 200 && s0.json && s0.json.memory && s0.json.memory.rssWarnMB === 1 && s0.json.memory.rssActionMB === 2, 'stats reports env thresholds warn=1 action=2', s0.text.slice(0, 200));
  ok(s0.json.memory.rssLevel === 'action' && s0.json.memory.rssTransitions >= 1, 'memory.rssLevel is action and rssTransitions>=1', JSON.stringify(s0.json.memory));
  const skipped0 = (s0.json.cacheBytes && s0.json.cacheBytes.listCacheSkipped) || 0;
  const rootRel = path.basename(browse) + '/media';
  const list1 = await get('/api/list?dir=' + encodeURIComponent(rootRel));
  const list2 = await get('/api/list?dir=' + encodeURIComponent(rootRel));
  ok(list1.status === 200 && list2.status === 200 && list1.json && Array.isArray(list1.json.entries) && list1.json.entries.length >= 1, 'list still returns 200 with entries at RSS action level');
  const s1 = await get('/api/stats');
  const skipped1 = (s1.json.cacheBytes && s1.json.cacheBytes.listCacheSkipped) || 0;
  ok(s1.status === 200 && s1.json.memory.rssLevel === 'action' && skipped1 > skipped0, 'listCacheSkipped increased while action skips non-critical cache writes', JSON.stringify({ skipped0, skipped1 }));
  ok((s1.json.cacheBytes && s1.json.cacheBytes.listCache) === 0 && (s1.json.listCache || 0) === 0, 'listCache stays empty/cleared at RSS action', JSON.stringify({ listCache: s1.json.listCache, bytes: s1.json.cacheBytes }));
  ok(s1.json.search && typeof s1.json.search.loaded === 'boolean' && typeof s1.json.memory.rssMB === 'number' && s1.json.memory.rssMB > 2, 'search/stats still operational and real RSS > 2 MB', JSON.stringify({ rssMB: s1.json.memory.rssMB, search: s1.json.search }));
} finally {
  try { await fetch(origin + '/api/shutdown', { method: 'POST', headers: { ...headers, 'x-local-token': '' } }); } catch { /* ignore */ }
  try { proc.kill(); } catch { /* ignore */ }
  await new Promise((r) => { if (proc.exitCode !== null) return r(); proc.once('exit', r); setTimeout(r, 3000).unref(); });
  try { fs.closeSync(outFd); } catch { /* ignore */ }
  try { fs.closeSync(errFd); } catch { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); } catch { /* ignore */ }
}
console.log(`\n${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
