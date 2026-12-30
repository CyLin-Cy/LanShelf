/* Q-06 C3 (T-20261218-12): thumb-service direct module boundary tests.
   Requires src/thumb-service.js directly (no server.js boot) with injected stub ports and checks:
   module boundary, cacheStat accounting (img/vid/meta/play/playTmp/sub + stale tmp rule),
   cacheStatCached memo + invalidateCacheStat, ensureThumb generation/cache-hit/fallback/
   error paths, inFlight dedupe, lastGeneratedEngine.
   Usage: node test/thumbservice.mjs */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const MOD_PATH = path.join(ROOT, 'src', 'thumb-service.js');
const srcText = fs.readFileSync(MOD_PATH, 'utf8');
const { createThumbService } = require(MOD_PATH);

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, 'got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFile = async (p) => { for (let i = 0; i < 400; i++) { if (fs.existsSync(p)) return true; await sleep(5); } return false; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-thumbsvc-'));
const THUMB_MEDIA = { image: 'jpg', video: 'video' };
const PLAY_CACHE_SUB = 'play';
const CACHE_NAME_RE = /^[0-9a-f]{40}\.(jpg|webp)$/;
const CACHE_META_RE = /^[0-9a-f]{40}\.(jpg|webp)\.meta$/;
const CACHE_PLAY_RE = /^[0-9a-f]{40}\.mp4$/;
const CACHE_PLAY_TMP_RE = /^[0-9a-f]{40}\.mp4\.\d+\.\d+\.tmp$/;
const CACHE_TMP_RE = /^[0-9a-f]{40}\.(jpg|webp)\.\d+\.\d+\.tmp$/;
const CACHE_SHARD_RE = /^[0-9a-f]{2}$/;
const CACHE_MEDIA_RE = /^[0-9a-z]{2,12}$/;
const isCacheMediaDir = (name) => CACHE_MEDIA_RE.test(name) && !CACHE_SHARD_RE.test(name);
const mapLimit = async (items, limit, fn) => {
  const out = new Array(items.length);
  let i = 0;
  const worker = async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
};
function makeDeps(over) {
  const logs = [];
  const slotCalls = [];
  const deps = {
    crypto, fsp, path,
    getThumbCfg: () => ({ videoSecond: 5 }),
    thumbFormatName: (ext, kind, webpOk) => (kind === 'video' ? 'jpg' : (webpOk && ['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext) ? 'webp' : 'jpg')),
    imageEngineFor: (ext) => (['png', 'jpg', 'jpeg'].includes(ext) ? 'sharp' : 'legacy'),
    cacheDir: () => path.join(tmp, 'no-such-cache'),
    THUMB_QUALITY: 80, THUMB_BG: '0b0e12', THUMB_MEDIA, PLAY_CACHE_SUB,
    CACHE_MEDIA_RE, CACHE_META_RE, CACHE_NAME_RE, CACHE_PLAY_RE, CACHE_PLAY_TMP_RE, CACHE_SHARD_RE, CACHE_TMP_RE,
    isCacheMediaDir, mapLimit,
    metaCache: new Map(), META_CACHE_MAX: 4000,
    runImageThumb: async (absIn, tmpOut, size, fmt, rel) => { fs.writeFileSync(tmpOut, 'IMG-' + fmt + '-' + size); return 'sharp'; },
    runFfmpegThumb: async (absIn, tmpOut, size, second) => { fs.writeFileSync(tmpOut, 'FF-' + second + '-' + size); },
    ffmpegPath: () => 'ffmpeg',
    log: (...a) => logs.push(a.map(String).join(' ')),
    inFlight: new Map(),
    withGenSlot: (fn, key, token) => { slotCalls.push({ key, token }); return fn(); },
    taskRegistry: { countActiveConversions: () => 0 },
    logs, slotCalls,
  };
  return Object.assign(deps, over || {});
}

async function main() {
  /* 1. module boundary */
  ok(!/require\s*\(/.test(srcText), 'thumb-service.js 不 require 任何模块 (包括 server.js)');
  ok(!/process\.env/.test(srcText), 'thumb-service.js 不读取 process.env');
  eq(Object.keys(require(MOD_PATH)).sort(), ['createThumbService'], 'module 只导出 createThumbService');
  const d0 = makeDeps();
  const s0 = createThumbService(d0);
  ok(s0.getLastGeneratedEngine() === '', 'lastGeneratedEngine 初始为空');

  /* 2. cacheStat accounting on a synthetic cache root */
  const root = path.join(tmp, 'cache');
  const hex = (n) => n.toString(16).padStart(40, '0');
  const put = (rel, size) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(size, 7)); return p; };
  put(path.join('jpg', 'aa', 'bb', hex(1) + '.jpg'), 100);
  put(path.join('jpg', 'aa', 'bb', hex(1) + '.jpg.meta'), 10);
  put(path.join('video', 'cc', 'dd', hex(2) + '.jpg'), 200);
  put(path.join('play', '11', '22', hex(3) + '.mp4'), 300);
  put(path.join('play', '11', '22', `${hex(4)}.mp4.999999.1700000000000.tmp`), 50);
  /* M-05: 缩略图半成品 (.jpg/.webp .tmp): 异 pid / 本进程旧 / 本进程新 三种 */
  put(path.join('jpg', 'aa', 'bb', `${hex(7)}.jpg.999999.1700000000000.tmp`), 30);
  const ttFresh = put(path.join('video', 'cc', 'dd', `${hex(8)}.webp.${process.pid}.1700000000001.tmp`), 40);
  const ttOld = put(path.join('jpg', 'ee', 'ff', `${hex(9)}.jpg.${process.pid}.1700000000002.tmp`), 25);
  const oldT = new Date(Date.now() - 20 * 60 * 1000);
  fs.utimesSync(ttOld, oldT, oldT);
  void ttFresh;
  put(path.join('subs', 'abc.vtt'), 40);
  put(path.join('subs', 'abc.json'), 5);
  let convActive = 0;
  const dC = makeDeps({ taskRegistry: { countActiveConversions: () => convActive } });
  const sC = createThumbService(dC);
  const r = await sC.cacheStat(root);
  eq([r.files, r.bytes, r.metaFiles, r.metaBytes], [2, 300, 1, 10], 'cacheStat: files/bytes 只算缩略图 (img+vid), meta 单列');
  eq([r.imgFiles, r.imgBytes, r.vidFiles, r.vidBytes, r.playFiles, r.playBytes], [1, 100, 1, 200, 1, 300], 'cacheStat: img/vid/play 分桶');
  eq([r.playTmpFiles, r.playTmpBytes, r.tmpStaleFiles, r.tmpStaleBytes], [1, 50, 1, 50], 'cacheStat: 半成品单列; 非本进程 pid 的 .tmp 计为 stale');
  eq([r.thumbTmpFiles, r.thumbTmpBytes, r.thumbTmpStaleFiles, r.thumbTmpStaleBytes], [3, 95, 2, 55], 'M-05 cacheStat: 缩略图半成品单列 (3 个 95B), 异 pid 与本进程旧文件计 stale (2 个 55B)');
  ok(r.files === 2 && r.bytes === 300 && r.imgFiles === 1 && r.vidFiles === 1, 'M-05 cacheStat: 缩略图半成品不混入 img/vid 正式计数');
  eq([r.subFiles, r.subBytes], [1, 45], 'cacheStat: 字幕桶只数 .vtt 个数, 字节含配对 .json');
  eq([dC.logs.length], [0], 'cacheStat: 全部 stat 成功不写失败日志');

  /* 3. cacheStatCached memo + invalidateCacheStat */
  const v1 = await sC.cacheStatCached(root);
  convActive = 1;
  const v2 = await sC.cacheStatCached(root);
  ok(v2 === v1 && v2.tmpStaleFiles === 1, 'cacheStatCached: 同 root TTL 内命中记忆 (不重算)');
  sC.invalidateCacheStat();
  const v3 = await sC.cacheStatCached(root);
  ok(v3 !== v1 && v3.convActive === 1 && v3.tmpStaleFiles === 1, 'invalidateCacheStat 后重算: convActive=1 但别的 pid 仍 stale');
  const curTmp = put(path.join('play', '33', '44', `${hex(5)}.mp4.${process.pid}.1700000000001.tmp`), 70);
  sC.invalidateCacheStat();
  const v4 = await sC.cacheStat(root);
  eq([v4.playTmpFiles, v4.playTmpBytes, v4.tmpStaleFiles, v4.tmpStaleBytes], [2, 120, 1, 50], 'cacheStat: 本进程 pid 且 convActive>0 的半成品不计 stale, 别的 pid 仍计 stale');
  fs.rmSync(curTmp, { force: true });
  sC.invalidateCacheStat();
  const v5 = await sC.cacheStat(root);
  eq([v5.playTmpFiles, v5.tmpStaleFiles], [1, 1], 'cacheStat: 另一实例仍按各自 root 计数');

  /* 4. ensureThumb: image generation -> cache hit */
  const cRoot = path.join(tmp, 'thumbcache');
  fs.mkdirSync(cRoot, { recursive: true });
  const dT = makeDeps({ cacheDir: () => cRoot });
  const sT = createThumbService(dT);
  const img = path.join(tmp, 'pic.png');
  fs.writeFileSync(img, Buffer.alloc(1234, 1));
  const t1 = await sT.ensureThumb('a/pic.png', img, 'image', 320, true, null);
  ok(t1.fresh === true && t1.engine === 'sharp' && t1.format === 'webp' && t1.requested === 'sharp', 'ensureThumb(image): 首次生成 fresh=true sharp/webp', JSON.stringify(t1));
  ok(t1.out.endsWith('.webp') && fs.existsSync(t1.out) && fs.readFileSync(t1.out, 'utf8') === 'IMG-webp-320', 'ensureThumb(image): 产物落盘为 webp 且是 runImageThumb 的输出');
  const key1 = t1.out.replace(/\.webp$/, '').split(path.sep).pop();
  ok(/^[0-9a-f]{40}$/.test(key1) && path.dirname(t1.out).endsWith(path.join('jpg', key1.slice(0, 2), key1.slice(2, 4))), 'ensureThumb: 缓存路径由内部 cacheFilePath 按 桶/一级分片/二级分片 生成', t1.out);
  ok(await waitFile(t1.out + '.meta'), 'ensureThumb: 内部 writeCacheMeta 异步写出 .meta');
  const meta1 = JSON.parse(fs.readFileSync(t1.out + '.meta', 'utf8'));
  eq([meta1.engine, meta1.attempted, meta1.format, meta1.size], ['sharp', 'sharp', 'webp', 320], 'ensureThumb: .meta 记实际引擎/预测引擎/格式/尺寸');
  ok(sT.getLastGeneratedEngine() === 'sharp', 'ensureThumb: 成功生成后 lastGeneratedEngine=sharp');
  ok(dT.logs.some((l) => /^thumb\[sharp\/webp\] 320px \d+ms 12B a\/pic\.png$/.test(l)), 'ensureThumb(image): 日志 thumb[实际引擎/格式] 尺寸 用时 产物字节 相对路径', JSON.stringify(dT.logs));
  eq([dT.slotCalls.length, dT.inFlight.size], [1, 0], 'ensureThumb: 走一次 withGenSlot 且完成后 inFlight 清理');
  ok(dT.slotCalls[0].key === t1.out.replace(/\.webp$/, '').split(path.sep).pop() && dT.slotCalls[0].token === null, 'ensureThumb: withGenSlot 的键是生成键, cancelToken 原样透传');
  const t2 = await sT.ensureThumb('a/pic.png', img, 'image', 320, true, null);
  ok(t2.fresh === false && t2.engine === 'sharp' && t2.format === 'webp' && t2.out === t1.out, 'ensureThumb(image): 二次调用命中缓存 fresh=false 同路径', JSON.stringify(t2));
  eq([dT.slotCalls.length], [1], 'ensureThumb: 缓存命中不再走 withGenSlot');

  /* 4b. internal cacheTmpName + findCachedThumb */
  let seenTmp = '';
  const dG = makeDeps({ cacheDir: () => cRoot, runImageThumb: async (absIn, tmpOut) => { seenTmp = tmpOut; fs.writeFileSync(tmpOut, 'TMP-OK'); return 'sharp'; } });
  const sG = createThumbService(dG);
  const img5 = path.join(tmp, 'pic5.png');
  fs.writeFileSync(img5, Buffer.alloc(10, 8));
  const t6 = await sG.ensureThumb('a/pic5.png', img5, 'image', 111, true, null);
  const key6 = t6.out.replace(/\.webp$/, '').split(path.sep).pop();
  ok(t6.fresh === true && t6.out.endsWith('.webp') && new RegExp('^' + key6 + '\\.webp\\.' + process.pid + '\\.\\d+\\.tmp$').test(path.basename(seenTmp)), 'ensureThumb: 内部 cacheTmpName 生成 <key>.<fmt>.<pid>.<ts>.tmp', seenTmp);
  fs.writeFileSync(t6.out, '');
  const t7 = await sG.ensureThumb('a/pic5.png', img5, 'image', 111, true, null);
  ok(t7.fresh === true && t7.out === t6.out && fs.readFileSync(t7.out, 'utf8') === 'TMP-OK', 'ensureThumb: 内部 findCachedThumb 把空缓存文件视为未命中并重新生成', JSON.stringify({ fresh: t7.fresh, same: t7.out === t6.out }));

  /* 5. ensureThumb: sharp falls back to legacy -> actual format jpg in .meta; next lookup finds it */
  const img2 = path.join(tmp, 'pic2.png');
  fs.writeFileSync(img2, Buffer.alloc(777, 2));
  let runCount = 0;
  const dF = makeDeps({ cacheDir: () => cRoot, runImageThumb: async (absIn, tmpOut, size, fmt) => { runCount++; fs.writeFileSync(tmpOut, 'LEGACY-' + fmt); return 'legacy'; } });
  const sF = createThumbService(dF);
  const t3 = await sF.ensureThumb('a/pic2.png', img2, 'image', 320, true, null);
  ok(t3.fresh === true && t3.engine === 'legacy' && t3.format === 'jpg' && t3.requested === 'sharp' && t3.out.endsWith('.jpg'), 'ensureThumb(image): sharp 回退 legacy 时实际格式 jpg, requested 仍为 sharp', JSON.stringify(t3));
  ok(sF.getLastGeneratedEngine() === 'legacy', 'ensureThumb: 回退后 lastGeneratedEngine=legacy');
  ok(await waitFile(t3.out + '.meta'), 'ensureThumb: 回退产物 .meta 异步写出');
  const meta3 = JSON.parse(fs.readFileSync(t3.out + '.meta', 'utf8'));
  eq([meta3.engine, meta3.attempted, meta3.format], ['legacy', 'sharp', 'jpg'], 'ensureThumb: 回退 .meta 记 engine=legacy/attempted=sharp/format=jpg');
  ok(dF.logs.some((l) => l.startsWith('thumb[legacy/webp] 320px ')), 'ensureThumb(image): 日志方括号内是预测格式 webp + 实际引擎 legacy');
  const t4 = await sF.ensureThumb('a/pic2.png', img2, 'image', 320, true, null);
  ok(t4.fresh === false && t4.engine === 'legacy' && t4.format === 'jpg' && t4.out === t3.out && runCount === 1, 'ensureThumb(image): 回退产物之后命中缓存 (readCacheEngine 报 legacy), 不重复生成', JSON.stringify(t4));

  /* 6. ensureThumb: video path and missing ffmpeg / unsupported kind / bad inputs */
  const vid = path.join(tmp, 'clip.mkv');
  fs.writeFileSync(vid, Buffer.alloc(555, 3));
  const t5 = await sT.ensureThumb('v/clip.mkv', vid, 'video', 640, true, null);
  ok(t5.fresh === true && t5.engine === 'ffmpeg' && t5.format === 'jpg' && t5.out.endsWith('.jpg') && fs.readFileSync(t5.out, 'utf8') === 'FF-5-640', 'ensureThumb(video): runFfmpegThumb + engine ffmpeg format jpg', JSON.stringify(t5));
  ok(sT.getLastGeneratedEngine() === 'ffmpeg', 'ensureThumb(video): lastGeneratedEngine=ffmpeg');
  const dNoFf = makeDeps({ cacheDir: () => cRoot, ffmpegPath: () => '' });
  const sNoFf = createThumbService(dNoFf);
  const vid2 = path.join(tmp, 'clip2.mkv');
  fs.writeFileSync(vid2, Buffer.alloc(11, 4));
  let e501 = null;
  try { await sNoFf.ensureThumb('v/clip2.mkv', vid2, 'video', 640, true, null); } catch (e) { e501 = e; }
  ok(e501 && e501.status === 501 && /need ffmpeg/.test(e501.message), 'ensureThumb(video): 无 ffmpeg 抛 501', e501 && e501.message);
  ok(dNoFf.inFlight.size === 0, 'ensureThumb: 501 后 inFlight 清理');
  let e415 = null;
  try { await sNoFf.ensureThumb('a.bin', vid2, 'audio', 320, true, null); } catch (e) { e415 = e; }
  ok(e415 && e415.status === 415 && /unsupported kind/.test(e415.message), 'ensureThumb: 不支持的 kind 抛 415', e415 && e415.message);
  let e404 = null;
  try { await sNoFf.ensureThumb('missing.png', path.join(tmp, 'missing.png'), 'image', 320, true, null); } catch (e) { e404 = e; }
  ok(e404 && e404.status === 404 && e404.message === 'not found', 'ensureThumb: 源文件不存在抛 404 not found', e404 && e404.message);
  let e404b = null;
  try { await sNoFf.ensureThumb('dir', tmp, 'image', 320, true, null); } catch (e) { e404b = e; }
  ok(e404b && e404b.status === 404 && e404b.message === 'not a file', 'ensureThumb: 源不是文件抛 404 not a file', e404b && e404b.message);
  ok(fs.readdirSync(path.dirname(t5.out)).every((n) => !/\.tmp$/.test(n)), 'ensureThumb(video): 成功后不留 .tmp');

  /* 7. ensureThumb: inFlight dedupe + cancelToken pass-through */
  let release = null;
  const dD = makeDeps({ cacheDir: () => cRoot });
  let runs = 0;
  dD.runImageThumb = (absIn, tmpOut, size, fmt) => new Promise((resolve) => { runs++; release = () => { fs.writeFileSync(tmpOut, 'DEDUP'); resolve('sharp'); }; });
  const sD = createThumbService(dD);
  const img3 = path.join(tmp, 'pic3.png');
  fs.writeFileSync(img3, Buffer.alloc(42, 5));
  const token = { cancelled: '' };
  const p1 = sD.ensureThumb('a/pic3.png', img3, 'image', 200, false, token);
  await sleep(30);
  const p2 = sD.ensureThumb('a/pic3.png', img3, 'image', 200, false, 'another-token');
  await sleep(30);
  ok(dD.inFlight.size === 1 && runs === 1, 'ensureThumb: 同键在途共享任务 (inFlight 1 条, 只生成一次)', 'inFlight=' + dD.inFlight.size + ' runs=' + runs);
  ok(dD.slotCalls[dD.slotCalls.length - 1].token === token, 'ensureThumb: 首个调用把 cancelToken 透传给 withGenSlot');
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  ok(r1.fresh === true && r2 === r1 && r1.engine === 'sharp' && r1.format === 'jpg', 'ensureThumb: 在途第二个调用共享同一结果 (webpOk=false -> jpg)', JSON.stringify([r1.fresh, r2 === r1, r1.format]));
  await sleep(10);
  eq([dD.inFlight.size, runs], [0, 1], 'ensureThumb: 共享任务完成后 inFlight 清理');

  /* 8. ensureThumb: generation failure cleans tmp and releases inFlight */
  const dE = makeDeps({ cacheDir: () => cRoot, runImageThumb: async () => { throw new Error('boom'); } });
  const sE = createThumbService(dE);
  const img4 = path.join(tmp, 'pic4.png');
  fs.writeFileSync(img4, Buffer.alloc(99, 6));
  let boom = null;
  try { await sE.ensureThumb('a/pic4.png', img4, 'image', 300, false, null); } catch (e) { boom = e; }
  ok(boom && boom.message === 'boom', 'ensureThumb: 生成异常原样抛出', boom && boom.message);
  eq(dE.inFlight.size, 0, 'ensureThumb: 失败后 inFlight 清理 (可重试)');
  const bucketDirs = [];
  const walk = (d, depth) => { for (const it of fs.readdirSync(d, { withFileTypes: true })) { if (it.isDirectory()) walk(path.join(d, it.name), depth + 1); else bucketDirs.push(it.name); } };
  walk(cRoot, 0);
  ok(!bucketDirs.some((n) => /\.tmp$/.test(n)), 'ensureThumb: 失败后 .tmp 被清理 (不残留半成品)', bucketDirs.join(','));

  /* 8b. T-20261230-14 (M-04): metaCache 回填与写入共用有界淘汰, 不超过 META_CACHE_MAX */
  {
    const mRoot = path.join(tmp, 'metacache-root');
    fs.mkdirSync(mRoot, { recursive: true });
    const sharedMeta = new Map();       // 模拟 server.js 注入的同一个 Map
    const dM = makeDeps({ cacheDir: () => mRoot, metaCache: sharedMeta, META_CACHE_MAX: 2 });
    const sM = createThumbService(dM);
    const mkImg = (name, bytes) => { const p = path.join(tmp, name); fs.writeFileSync(p, Buffer.alloc(bytes, 3)); return p; };
    const imgs = [mkImg('mc1.png', 21), mkImg('mc2.png', 22), mkImg('mc3.png', 23)];
    /* 首次生成 3 张: writeCacheMeta 写 metaCache, 上限 2, 应淘汰最旧 */
    const outs = [];
    for (let i = 0; i < imgs.length; i++) {
      const r = await sM.ensureThumb('mc/' + i, imgs[i], 'image', 300, true, null);
      outs.push(r.out);
      /* writeCacheMeta is intentionally fire-and-forget; wait for the async .meta write before asserting. */
      ok(r.fresh === true && (await waitFile(r.out + '.meta')), 'M-04 生成 ' + (i + 1) + ': .meta 写出', r.out);
    }
    await sleep(30);
    ok(sharedMeta.size === 2, 'M-04 writeCacheMeta 后 metaCache 受 META_CACHE_MAX=2 约束', 'size=' + sharedMeta.size);
    ok(!sharedMeta.has(outs[0]) && sharedMeta.has(outs[2]), 'M-04 超出上限时淘汰最旧条目 (第一张被淘汰, 最后一张保留)', JSON.stringify([...sharedMeta.keys()].map((k) => path.basename(k))));
    /* 模拟重启: 清空内存 Map 但保留盘上缓存与 .meta; 重新命中 3 张缓存, readCacheEngine 回填也应受上限约束 */
    sharedMeta.clear();
    const dM2 = makeDeps({ cacheDir: () => mRoot, metaCache: sharedMeta, META_CACHE_MAX: 2 });
    const sM2 = createThumbService(dM2);
    for (let i = 0; i < imgs.length; i++) {
      const r = await sM2.ensureThumb('mc/' + i, imgs[i], 'image', 300, true, null);
      ok(r.fresh === false && r.engine === 'sharp', 'M-04 重启后命中缓存 ' + (i + 1) + ' 并回填 metaCache', JSON.stringify([r.fresh, r.engine]));
    }
    ok(sharedMeta.size === 2, 'M-04 readCacheEngine 回填后 metaCache 不超过 META_CACHE_MAX=2', 'size=' + sharedMeta.size);
    /* 无效 META_CACHE_MAX 时回落默认 4000, 不抛错且仍可写 */
    const badMeta = new Map();
    const dB = makeDeps({ cacheDir: () => mRoot, metaCache: badMeta, META_CACHE_MAX: 0 });
    const sB = createThumbService(dB);
    const rB = await sB.ensureThumb('mc/0', imgs[0], 'image', 300, true, null);
    ok(rB.fresh === false && badMeta.size === 1, 'M-04 META_CACHE_MAX 无效时回落默认上限并正常回填', 'size=' + badMeta.size);
  }
}

main().catch((e) => { fail++; console.log('XX  unexpected: ' + (e && e.stack || e)); }).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nthumbservice: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
});
