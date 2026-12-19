/* T-20261218-11 (Q-09 A4 closing): real-module behavior test for src/auto-clean.js.
   p0fix only covers the single-flight/merge path with no expired files, so a broken
   expired-delete predicate (fault M4) went unnoticed. This test builds a real temp
   cache tree with expired and fresh files and requires the real createAutoClean.
   Usage: node test/autocleanunit.mjs  (isolated runall suite) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const { createAutoClean } = require(path.join(ROOT, 'src', 'auto-clean.js'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 300)); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-autoclean-'));
const DAY = 86400000;
const old = new Date(Date.now() - 90 * DAY);
const fresh = new Date(Date.now() - 1000);
const touch = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'.repeat(1024)); fs.utimesSync(p, t, t); };

const hex40 = (n) => n.toString(16).padStart(40, '0');
const vtt = path.join(tmp, 'thumb', hex40(1) + '.jpg');
const vttMeta = vtt + '.meta';
const imgFresh = path.join(tmp, 'img', hex40(2) + '.webp');
const cover = path.join(tmp, 'video', hex40(3) + '.jpg');
const play = path.join(tmp, 'play', hex40(4) + '.mp4');
const playFresh = path.join(tmp, 'play', hex40(5) + '.mp4');
const sub = path.join(tmp, 'subs', 'old.vtt');
const subMeta = path.join(tmp, 'subs', 'old.json');
for (const p of [vtt, vttMeta, cover, play, sub, subMeta]) touch(p, old);
for (const p of [imgFresh, playFresh]) touch(p, fresh);

const logs = [];
const cfg = {
  auto: { thumb: { on: true, unit: 'day', value: 1 }, cover: { on: true, unit: 'day', value: 1 }, sub: { on: true, unit: 'day', value: 1 }, play: { on: true, unit: 'day', value: 1 } },
  lastClean: 0, lastCleanRemoved: 0, lastCleanFreed: 0, lastCleanKept: 0,
};
const listed = (root, cb) => {
  const all = [];
  const walk = (d) => { let items; try { items = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const it of items) { const p = path.join(d, it.name); if (it.isDirectory()) walk(p); else all.push(p); } };
  walk(root);
  cb(all);
};
const ctx = {
  fsp: fs.promises,
  path,
  THUMB_MEDIA: { video: 'video' },
  PLAY_CACHE_SUB: 'play',
  CACHE_NAME_RE: /^[0-9a-f]{40}\.(jpg|webp)$/,
  CACHE_PLAY_RE: /^[0-9a-f]{40}\.mp4$/,
  CACHE_PLAY_TMP_RE: /^[0-9a-f]{40}\.mp4\.\d+\.\d+\.tmp$/,
  AUTO_KEYS: ['thumb', 'cover', 'play', 'sub'],
  AUTO_LABELS: { thumb: '图片封面', cover: '视频封面', play: '视频缓存', sub: '字幕缓存' },
  metaCache: new Map(),
  getThumbCfg: () => cfg,
  anyAutoOn: (a) => Object.values(a || {}).some((x) => x && x.on === true),
  cacheDir: () => tmp,
  autoCutoffMs: (it) => Date.now() - it.value * DAY,
  expiredCache: (m, c) => m < c,
  eachCacheFile: async (root, match, fn) => {
    listed(root, (all) => { for (const p of all) if (match(path.basename(p))) fn(p); });
  },
  dropEmptyShards: async () => {},
  sweepSubOrphans: async () => {},
  invalidateCacheStat: () => {},
  updateThumbCfg: async (mut) => { mut(cfg); return { next: cfg }; },
  fmtBytes: (n) => String(n),
  log: (...a) => logs.push(a.join(' ')),
};
/* NOTE: eachCacheFile in production is async and awaits fn; here we make it await each fn. */
ctx.eachCacheFile = async (root, match, fn) => {
  const files = [];
  listed(root, (all) => { for (const p of all) if (match(path.basename(p))) files.push(p); });
  for (const p of files) await fn(p);
};

try {
  const api = createAutoClean(ctx);
  ok(typeof api.runAutoClean === 'function' && typeof api.cleanOldThumbs === 'function', 'real createAutoClean exported');
  // A thumbnail in the root but inside the 'play' bucket must not be counted as thumb; place root jpg directly in root thumb shard layout.
  const rootThumb = path.join(tmp, hex40(9) + '.jpg');
  touch(rootThumb, old);
  const r = await api.runAutoClean('unit');
  ok(r && r.removed >= 5, 'expired files removed (thumb+cover+play+sub + .meta pairs)', JSON.stringify(r));
  ok(!fs.existsSync(vtt) && !fs.existsSync(vttMeta), 'expired thumb jpg and its .meta removed');
  ok(!fs.existsSync(cover), 'expired cover jpg removed');
  ok(!fs.existsSync(play), 'expired play mp4 removed');
  ok(!fs.existsSync(sub) && !fs.existsSync(subMeta), 'expired sub vtt and paired json removed');
  ok(!fs.existsSync(rootThumb), 'expired root-level thumb jpg removed');
  ok(fs.existsSync(imgFresh) && fs.existsSync(playFresh), 'fresh files kept');
  ok(r.kept >= 2, 'fresh files counted as kept', JSON.stringify(r));
  ok(cfg.lastClean > 0 && cfg.lastCleanRemoved === r.removed, 'stats merged into cfg', JSON.stringify({ lastClean: cfg.lastClean, removed: cfg.lastCleanRemoved }));
  ok(logs.some((l) => l.includes('自动清理缓存(unit)') && l.includes('保留')), 'one summary log line', logs.join(' | '));
  // all-off: no work, returns null
  cfg.auto.thumb.on = false; cfg.auto.cover.on = false; cfg.auto.sub.on = false; cfg.auto.play.on = false;
  ok((await api.runAutoClean('off')) === null, 'all auto off -> null, no work');
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log(`\nautocleanunit: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
