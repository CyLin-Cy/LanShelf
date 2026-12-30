/* Q-06 C3 (T-20261218-12): search-service direct module boundary tests.
   Requires src/search-service.js directly (no server.js boot) with injected stub ports and real
   src/search-index.js helpers on a temp index path. Covers: module boundary, owned state shape,
   idxKey, sidecar roundtrip + staleness, applyIdxMeta, drop files, save (populated/empty),
   load single-flight + epoch abort, ensure loaded, freshness/root coverage, indexed search,
   idxNoteDir, reindex, delete, scan abort, RSS action abort, scheduleSearchRebuild.
   Usage: node test/searchservice.mjs */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const MOD_PATH = path.join(ROOT, 'src', 'search-service.js');
const srcText = fs.readFileSync(MOD_PATH, 'utf8');
const { createSearchService } = require(MOD_PATH);
const { loadIndexFile, saveIndexFile, searchIndexMap } = require(path.join(ROOT, 'src', 'search-index.js'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, 'got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await sleep(5); } return pred(); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-searchsvc-'));
const mediaRoot = path.join(tmp, 'media');
fs.mkdirSync(path.join(mediaRoot, 'movies'), { recursive: true });
fs.mkdirSync(path.join(mediaRoot, 'music'), { recursive: true });

const rootCmpKey = (p) => String(p || '').replace(/[\\/]+$/, '').toLowerCase();
const writeFileAtomic = (file, body) => { const t = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2); fs.writeFileSync(t, body, 'utf8'); fs.renameSync(t, file); };
const kindOf = (name) => { const e = path.extname(String(name)).toLowerCase(); if (['.jpg', '.png', '.webp'].includes(e)) return 'image'; if (['.mp4', '.mkv', '.avi', '.ts'].includes(e)) return 'video'; if (['.mp3', '.flac'].includes(e)) return 'audio'; return 'other'; };

function makeDeps(over) {
  const cfg = { engine: 'index', scanLimit: 0, staleHours: 24 };
  const guard = { level: 'ok' };
  const logs = [];
  const base = { cfg, guard, logs, roots: [{ name: 'Root', path: mediaRoot }] };
  const deps = {
    fs, fsp, path,
    log: (...a) => logs.push(a.map(String).join(' ')),
    loadIndexFile, saveIndexFile, searchIndexMap, writeFileAtomic,
    SEARCH_IDX_FILE: path.join(tmp, 'idx', 'search.idx'),
    SEARCH_IDX_META: path.join(tmp, 'idx', 'search.idx.meta'),
    SEARCH_IDX_PREFIX: '#fbsi2',
    SEARCH_IDX_YIELD_MS: 2,
    getRoots: () => base.roots,
    toRel: (abs) => path.relative(mediaRoot, abs).replace(/\\/g, '/'),
    rootFor: (abs) => (abs === mediaRoot || abs.startsWith(mediaRoot + path.sep) ? { name: 'Root', path: mediaRoot } : null),
    searchCfgEffective: () => ({ scanLimit: cfg.scanLimit, staleHours: cfg.staleHours }),
    getSearchCfg: () => cfg,
    searchEngineMode: () => cfg.engine,
    memoryGuard: { evaluate: () => ({ level: guard.level, rssMB: 123 }) },
    rootCmpKey, canAccess: () => true, kindOf,
    base,
  };
  const out = Object.assign(deps, over || {});
  out.logs = logs;
  return out;
}
function freshIndexDir() { fs.rmSync(path.join(tmp, 'idx'), { recursive: true, force: true }); fs.mkdirSync(path.join(tmp, 'idx'), { recursive: true }); }

async function main() {
  /* 1. boundary + initial state */
  ok(!/require\s*\(/.test(srcText), 'search-service.js 不 require 任何模块 (包括 server.js)');
  ok(!/process\.env/.test(srcText), 'search-service.js 不读取 process.env');
  eq(Object.keys(require(MOD_PATH)).sort(), ['createSearchService'], 'module 只导出 createSearchService');
  freshIndexDir();
  const d = makeDeps();
  const svc = createSearchService(d);
  const st = svc.state;
  ok(st.idx instanceof Map && st.idx.size === 0 && st.loaded === false && st.tried === false && st.triedEpoch === -1 && st.epoch === 0, '初始状态: idx 空 Map / loaded false / tried false / triedEpoch -1 / epoch 0');
  eq([st.loadPromise, st.loadEpoch, st.scan.running, st.scan.done, st.scan.files, st.scan.dirs, st.scan.savedAt, st.scan.hitLimit, st.scanGen, st.scanDirty, st.scanTimer], [null, -1, false, false, 0, 0, 0, false, 0, false, null], '初始状态: scan/单飞/世代字段');
  ok(typeof svc.loadSearchIdx === 'function' && typeof svc.startSearchScan === 'function' && typeof svc.ensureSearchIdxLoaded === 'function' && typeof svc.saveSearchIdx === 'function' && typeof svc.searchIndexed === 'function', 'service 导出索引生命周期函数');

  /* 2. idxKey */
  eq(svc.idxKey('\\Movies\\Sub\\A.MP4/'), 'movies/sub/a.mp4', 'idxKey: 反斜杠转 /, 去首尾 /, 统一小写');
  eq(svc.idxKey(null), '', 'idxKey: null -> 空串');

  /* 3. sidecar roundtrip + readIdxMeta + staleness */
  const IDX = d.SEARCH_IDX_FILE, META = d.SEARCH_IDX_META;
  fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\nmovies/\t-1\t0\nmusic/b.mp3\t500\t1700000000001\n', 'utf8');
  svc.writeIdxSidecar(3, 1, 9000, true, ['Root'], ['X:\\Media']);
  const meta = svc.readIdxMeta();
  ok(meta && meta.files === 3 && meta.dirs === 1 && meta.limit === 9000 && meta.hit === true && meta.roots[0] === 'Root' && meta.rootPaths.length === 1 && meta.rootPaths[0] === 'X:\\Media' && meta.savedAt > 0 && meta.scanMs === 0, 'readIdxMeta: 读头 + sidecar 字段 (files/dirs/limit/hit/roots/rootPaths/savedAt)', JSON.stringify(meta));
  const stFile = fs.statSync(IDX);
  const sideNow = svc.readIdxSidecar(stFile);
  ok(sideNow.files === 3 && sideNow.rootPaths.length === 1 && sideNow.rootPaths[0] === 'X:\\Media', 'readIdxSidecar: size+mtime 匹配时返回 sidecar 含 rootPaths');
  /* D-02: 旧版 sidecar 没有 rootPaths 字段 -> 回退空数组, 其余字段照读 */
  fs.writeFileSync(META, JSON.stringify({ bytes: stFile.size, mtime: Math.round(stFile.mtimeMs), files: 4, dirs: 2, limit: 100, hit: false, roots: ['Legacy'], scanMs: 7 }) + '\n', 'utf8');
  const sideLegacy = svc.readIdxSidecar(stFile);
  const metaLegacy = svc.readIdxMeta();
  ok(sideLegacy && sideLegacy.files === 4 && sideLegacy.roots[0] === 'Legacy' && Array.isArray(sideLegacy.rootPaths) && sideLegacy.rootPaths.length === 0 && metaLegacy && metaLegacy.files === 4 && metaLegacy.scanMs === 7 && Array.isArray(metaLegacy.rootPaths) && metaLegacy.rootPaths.length === 0, '旧 sidecar 缺 rootPaths -> 回退 [] 且其余字段照读', JSON.stringify({ sideLegacy, metaLegacy }));
  ok(svc.readIdxSidecar({ size: stFile.size + 1, mtimeMs: stFile.mtimeMs }) === null, 'readIdxSidecar: size 不符 -> null');
  fs.writeFileSync(IDX, '#wrong\n', 'utf8');
  ok(svc.readIdxMeta() === null, 'readIdxMeta: 文件头不是 #fbsi2 -> null');
  fs.rmSync(IDX, { force: true });
  ok(svc.readIdxMeta() === null, 'readIdxMeta: 索引文件不存在 -> null');

  /* 4. writeIdxSidecar() without args uses scan fields; applyIdxMeta fills scan */
  fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\n', 'utf8');
  Object.assign(st.scan, { files: 7, dirs: 2, limitUsed: 5, hitLimit: true, scanRoots: ['R1'], scanRootPaths: ['P1'], scanMs: 42 });
  svc.writeIdxSidecar();
  const m2 = svc.readIdxMeta();
  ok(m2.files === 7 && m2.dirs === 2 && m2.limit === 5 && m2.hit === true && m2.scanMs === 42 && m2.rootPaths[0] === 'P1', 'writeIdxSidecar(): 无参时取 scan 当前字段 (含 rootPaths)', JSON.stringify(m2));
  st.scan.files = 0; st.scan.done = false;
  svc.applyIdxMeta(m2);
  ok(st.scan.done === true && st.scan.files === 7 && st.scan.dirs === 2 && st.scan.hitLimit === true && st.scan.limitUsed === 5 && st.scan.scanRoots[0] === 'R1' && st.scan.scanRootPaths[0] === 'P1' && st.scan.dirsDone === 0 && st.scan.pendingDirs === 0, 'applyIdxMeta: 填 scan (done/files/dirs/hitLimit/limitUsed/roots/scanRootPaths/dirsDone/pendingDirs)');

  /* 5. dropSearchIdxFiles */
  const dropped = svc.dropSearchIdxFiles();
  ok(dropped.had === 1 && dropped.freed > 0 && !fs.existsSync(IDX) && !fs.existsSync(META), 'dropSearchIdxFiles: 删索引+sidecar 返回 {had:1,freed}', JSON.stringify(dropped));
  eq(svc.dropSearchIdxFiles(), { had: 0, freed: 0 }, 'dropSearchIdxFiles: 已不存在 -> {had:0,freed:0}');

  /* 6. saveSearchIdx: populated + empty */
  freshIndexDir();
  const d2 = makeDeps(); const s2 = createSearchService(d2); const st2 = s2.state;
  st2.idx.set('movies/a.mkv', [1000, 1700000000000]); st2.idx.set('movies', [-1, 0]);
  Object.assign(st2.scan, { files: 2, dirs: 1, limitUsed: 0, hitLimit: false, scanRoots: ['Root'], scanRootPaths: [rootCmpKey(mediaRoot)], scanMs: 3 });
  const sr = await s2.saveSearchIdx();
  ok(sr.ok === true && sr.entries === 2 && fs.existsSync(IDX) && !fs.existsSync(IDX + '.tmp') && fs.existsSync(META), 'saveSearchIdx: 写 search.idx + sidecar, 无 .tmp 残留', JSON.stringify(sr));
  ok(st2.scan.savedAt > 0, 'saveSearchIdx: 成功后 scan.savedAt 取自索引文件 mtime');
  const savedText = fs.readFileSync(IDX, 'utf8');
  ok(savedText.startsWith('#fbsi2\n') && savedText.includes('movies\ta-1'.replace('a', '')) || savedText.includes('movies\t-1\t0'), 'saveSearchIdx: 文件头 #fbsi2, 目录行 size=-1', savedText.split('\n').slice(0, 3).join(' | '));
  const smeta = s2.readIdxMeta();
  ok(smeta.files === 2 && smeta.dirs === 1 && smeta.limit === 0 && smeta.hit === false, 'saveSearchIdx: sidecar 记 files=2/dirs=1 (无扫描上限时 limit=0)', JSON.stringify(smeta));
  st2.idx.clear();
  const srEmpty = await s2.saveSearchIdx();
  ok(srEmpty.ok === true && srEmpty.removedEmpty === true && !fs.existsSync(IDX) && !fs.existsSync(META) && st2.scan.savedAt === 0, 'saveSearchIdx: 0 条时删除旧索引不留空壳, savedAt 归零', JSON.stringify(srEmpty));
  ok(d2.logs.some((l) => l.includes('这次扫出来是 0 条')), 'saveSearchIdx: 0 条删除时写日志');
  const aborted = await s2.saveSearchIdx(() => true);
  st2.idx.set('music/b.mp3', [5, 6]);
  const ab = await s2.saveSearchIdx(() => true);
  ok(ab.ok === false && ab.aborted === true && !fs.existsSync(IDX), 'saveSearchIdx: shouldAbort 恒真 -> aborted, 不落盘', JSON.stringify(ab));

  /* 7. loadSearchIdx: success, single-flight, epoch abort, corrupted */
  freshIndexDir();
  fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\nmovies/\t-1\t0\nmusic/b.mp3\t500\t1700000000001\n', 'utf8');
  let loadCalls = 0;
  const d3 = makeDeps({ loadIndexFile: (...a) => { loadCalls++; return loadIndexFile(...a); } }); const s3 = createSearchService(d3); const st3 = s3.state;
  const p1 = s3.loadSearchIdx(); const p2 = s3.loadSearchIdx();
  ok(st3.loadPromise !== null && st3.loadEpoch === 0, 'loadSearchIdx: 在途登记单飞 Promise 与所属世代 (loadEpoch=0)');
  const [lr, lr2] = await Promise.all([p1, p2]);
  ok(lr === true && lr2 === true && loadCalls === 1 && st3.loaded === true && st3.idx.size === 3 && st3.scan.files === 2 && st3.scan.dirs === 1 && st3.scan.done === true && st3.scan.savedAt > 0, 'loadSearchIdx: 同世代并发只读一次盘 (单飞), 成功载入 idx/files/dirs/done/savedAt', JSON.stringify({ lr, lr2, loadCalls, files: st3.scan.files, dirs: st3.scan.dirs, size: st3.idx.size }));
  ok(d3.logs.some((l) => l.includes('搜索索引:已载入 2 个文件 + 1 个文件夹')), 'loadSearchIdx: 载入日志含文件/文件夹数与 MB');
  ok(st3.loadPromise === null && st3.loadEpoch === -1, 'loadSearchIdx: 完成后单飞记录复位');
  /* epoch abort: big file, flip epoch right after start */
  const bigLines = ['#fbsi2']; for (let i = 0; i < 60000; i++) bigLines.push(`dir/f${i}.txt\t${i}\t${1700000000000 + i}`);
  fs.writeFileSync(IDX, bigLines.join('\n') + '\n', 'utf8');
  const d4 = makeDeps(); const s4 = createSearchService(d4); const st4 = s4.state;
  const pa = s4.loadSearchIdx();
  st4.epoch++;
  const ar = await pa;
  ok(ar === false && st4.idx.size === 0 && st4.loaded === false, 'loadSearchIdx: 在途世代号变了 -> 返回 false 且不覆盖状态 (abort)');
  /* corrupted */
  freshIndexDir(); fs.writeFileSync(IDX, 'garbage\n', 'utf8');
  const d5 = makeDeps(); const s5 = createSearchService(d5); const st5 = s5.state;
  ok((await s5.loadSearchIdx()) === false && st5.loaded === false && st5.idx.size === 0, 'loadSearchIdx: 文件头损坏 -> false, 状态不变');

  /* 8. ensureSearchIdxLoaded */
  freshIndexDir(); fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\n', 'utf8');
  const d6 = makeDeps(); const s6 = createSearchService(d6); const st6 = s6.state;
  const e1 = await s6.ensureSearchIdxLoaded();
  ok(e1 === st6.idx && st6.loaded === true && st6.idx.size === 1 && d6.logs.some((l) => l.includes('按需载入 1 个文件')), 'ensureSearchIdxLoaded: 首次按需载入并记日志 (用时)');
  const before = d6.logs.length;
  await s6.ensureSearchIdxLoaded();
  eq([d6.logs.length, st6.idx.size], [before, 1], 'ensureSearchIdxLoaded: 已 loaded 直接返回不再读盘/打日志');
  freshIndexDir();
  let loadCalls7 = 0;
  const d7 = makeDeps({ loadIndexFile: (...a) => { loadCalls7++; return loadIndexFile(...a); } }); const s7 = createSearchService(d7); const st7 = s7.state;
  await s7.ensureSearchIdxLoaded();
  ok(st7.loaded === false && st7.tried === true && st7.triedEpoch === st7.epoch && st7.idx.size === 0 && loadCalls7 === 1 && d7.logs.some((l) => l.includes('没有可用的 search.idx')), 'ensureSearchIdxLoaded: 没有索引 -> loaded 保持 false, tried=true 并记日志', JSON.stringify({ loaded: st7.loaded, tried: st7.tried, triedEpoch: st7.triedEpoch, calls: loadCalls7 }));
  const logsBefore7 = d7.logs.length;
  await s7.ensureSearchIdxLoaded();
  ok(loadCalls7 === 1 && d7.logs.length === logsBefore7 && st7.loaded === false && st7.idx.size === 0, 'ensureSearchIdxLoaded: 失败后再次 ensure 不重复读盘/打日志 (tried 生效)', JSON.stringify({ calls: loadCalls7, logs: d7.logs.length - logsBefore7 }));
  await s7.idxNoteDir(mediaRoot, [{ name: 'residual_probe.txt', size: 5, mtime: 1 }]);
  ok(st7.idx.size === 0 && st7.loaded === false, 'ensure 失败后 idxNoteDir 不写任何条目 (无残索引)', JSON.stringify([...st7.idx.keys()]));
  const emptyHits = await s7.searchIndexed('residual_probe', '', null, 10, '', null);
  ok(emptyHits.length === 0 && st7.idx.size === 0 && st7.tried === true, 'ensure 失败后搜索返回空且不产生残索引', JSON.stringify(emptyHits));
  fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\n', 'utf8');
  const directLoaded = await s7.loadSearchIdx();
  ok(directLoaded === true && st7.loaded === true && st7.tried === false && st7.triedEpoch === -1 && st7.idx.size === 1, 'loadSearchIdx 成功: loaded=true 且 tried 复位', JSON.stringify({ loaded: st7.loaded, tried: st7.tried, size: st7.idx.size }));

  /* 8a. server.js 切引擎时只做 idx=空/loaded=false/epoch++ (不碰 tried): 世代变化后仍可重试 */
  freshIndexDir();
  const dE = makeDeps(); const sE = createSearchService(dE); const stE = sE.state;
  await sE.ensureSearchIdxLoaded();
  ok(stE.tried === true && stE.triedEpoch === 0 && stE.epoch === 0 && stE.loaded === false, '8a 前置: 无索引 ensure 失败 -> tried 绑定 epoch 0');
  fs.writeFileSync(IDX, '#fbsi2\nmovies/a.mkv\t1000\t1700000000000\n', 'utf8');
  stE.idx = new Map(); stE.loaded = false; stE.epoch++;
  const okE = await sE.ensureSearchIdxLoaded();
  ok(okE === stE.idx && stE.loaded === true && stE.tried === false && stE.triedEpoch === -1 && stE.idx.size === 1, '8a epoch 变化后旧 tried 不再阻止重试 (server.js 切引擎路径)', JSON.stringify({ loaded: stE.loaded, tried: stE.tried, size: stE.idx.size }));

  /* 8b. D-03: tried 在 delete/reindex/abort/扫描完成时复位, 后续可恢复 */
  freshIndexDir();
  const dR = makeDeps(); const sR = createSearchService(dR); const stR = sR.state;
  await sR.ensureSearchIdxLoaded();
  ok(stR.tried === true && stR.loaded === false && stR.idx.size === 0, '8b 前置: 无索引 ensure 失败 -> tried=true/loaded=false');
  sR.startSearchScan();
  const scanDoneR = await waitFor(() => stR.scan.done === true && stR.scan.running === false, 6000);
  ok(scanDoneR && stR.tried === false && stR.triedEpoch === -1 && stR.loaded === true && stR.idx.size > 0, 'startSearchScan 收尾成功: loaded=true 且 tried 复位', JSON.stringify({ done: stR.scan.done, loaded: stR.loaded, tried: stR.tried, size: stR.idx.size }));
  const delR = sR.deleteSearchIdx();
  ok(delR.ok === true && stR.loaded === false && stR.tried === false && stR.triedEpoch === -1 && stR.idx.size === 0, 'deleteSearchIdx: loaded=false 且 tried 复位', JSON.stringify(delR));
  await sR.ensureSearchIdxLoaded();
  ok(stR.tried === true && stR.loaded === false, 'delete 后 ensure 会重试一次并重新进入失败态');
  const rrR = sR.reindexSearch();
  ok(rrR.had === 0 && stR.loaded === false && stR.tried === false && stR.triedEpoch === -1, 'reindexSearch: 立即复位 loaded/tried', JSON.stringify(rrR));
  const reDoneR = await waitFor(() => stR.scan.done === true && stR.scan.running === false, 6000);
  ok(reDoneR && stR.loaded === true && stR.tried === false && stR.idx.size > 0, 'reindexSearch 重建完成: loaded=true 且 tried 复位', JSON.stringify({ done: stR.scan.done, loaded: stR.loaded, tried: stR.tried, size: stR.idx.size }));
  sR.startSearchScan();
  await sleep(2);
  sR.abortSearchScan('tried 复位测试');
  ok(stR.loaded === false && stR.tried === false && stR.triedEpoch === -1 && stR.idx.size === 0, 'abortSearchScan: loaded=false 且 tried 复位', JSON.stringify({ loaded: stR.loaded, tried: stR.tried, size: stR.idx.size }));
  const afterAbortHits = await sR.searchIndexed('movies', '', null, 10, 'dir', null);
  ok(stR.loaded === true && stR.tried === false && stR.idx.size > 0 && afterAbortHits.length > 0, 'abort 后 ensure 能按盘上索引恢复 (tried 不卡死重试)', JSON.stringify({ loaded: stR.loaded, tried: stR.tried, size: stR.idx.size, hits: afterAbortHits.length }));

  /* 9. searchIdxFresh + rootsCoveredByIndex */
  const d8 = makeDeps(); const s8 = createSearchService(d8); const st8 = s8.state;
  Object.assign(st8.scan, { running: false, files: 0, savedAt: 0, scanRootPaths: [], scanRoots: [] });
  ok(s8.searchIdxFresh() === false, 'searchIdxFresh: files=0 -> false');
  st8.scan.files = 10; st8.scan.savedAt = 0;
  ok(s8.searchIdxFresh() === false, 'searchIdxFresh: 有内容但 savedAt=0 -> false (年龄未知不算新鲜)');
  st8.scan.savedAt = Date.now() - 1000; st8.scan.scanRootPaths = [rootCmpKey(mediaRoot)];
  ok(s8.rootsCoveredByIndex() === true && s8.searchIdxFresh() === true, 'searchIdxFresh: 新近 + 根覆盖 -> true');
  /* D-02: sidecar rootPaths 往返 -> readIdxMeta -> applyIdxMeta 恢复 scanRootPaths -> 路径级覆盖判定 */
  s8.writeIdxSidecar(10, 3, 0, false, ['Root'], [mediaRoot]);
  const metaPath = s8.readIdxMeta();
  ok(metaPath && metaPath.rootPaths.length === 1 && metaPath.rootPaths[0] === mediaRoot, 'D-02: rootPaths 经 sidecar 往返后 readIdxMeta 读回真实路径', JSON.stringify(metaPath && metaPath.rootPaths));
  st8.scan.scanRootPaths = [];
  s8.applyIdxMeta(metaPath);
  ok(st8.scan.scanRootPaths.length === 1 && st8.scan.scanRootPaths[0] === mediaRoot && s8.rootsCoveredByIndex() === true, 'D-02: applyIdxMeta 恢复 scanRootPaths 后按真实路径判覆盖', JSON.stringify(st8.scan.scanRootPaths));
  d8.base.roots = [{ name: 'Root', path: path.join(tmp, 'other-root') }];
  ok(s8.rootsCoveredByIndex() === false, 'D-02: 同名根不同路径 -> rootsCoveredByIndex false');
  d8.base.roots = [{ name: 'Renamed', path: mediaRoot }];
  ok(s8.rootsCoveredByIndex() === false, 'D-04: 不同显示名同路径 -> rootsCoveredByIndex false (索引 rel 含根名, 改名后旧索引失效)');
  d8.base.roots = [{ name: 'Root', path: mediaRoot }];
  st8.scan.scanRootPaths = ['x:\\other'];
  ok(s8.rootsCoveredByIndex() === false && s8.searchIdxFresh() === false, 'searchIdxFresh: 根不覆盖 -> false, rootsCoveredByIndex false');
  st8.scan.scanRootPaths = []; st8.scan.scanRoots = ['Root'];
  ok(s8.rootsCoveredByIndex() === true, 'rootsCoveredByIndex: 无 rootPaths 回退按名字比');
  st8.scan.scanRoots = ['OldName'];
  ok(s8.rootsCoveredByIndex() === false, 'rootsCoveredByIndex: 名字不同 -> false');
  st8.scan.scanRoots = []; st8.scan.scanRootPaths = [rootCmpKey(mediaRoot)];
  st8.scan.savedAt = Date.now() - 48 * 3600 * 1000;
  ok(s8.searchIdxFresh() === false, 'searchIdxFresh: 超过 staleHours(24) -> false');
  d8.base.cfg.staleHours = 0;
  ok(s8.searchIdxFresh() === true, 'searchIdxFresh: staleHours=0 不按时间判断 -> true');
  st8.scan.running = true; st8.scan.savedAt = 0;
  ok(s8.searchIdxFresh() === false, 'searchIdxFresh: 扫描中且盘上无索引(savedAt=0) -> false');
  st8.scan.savedAt = 123;
  ok(s8.searchIdxFresh() === true, 'searchIdxFresh: 扫描中盘上有索引 -> true (重建期间旧索引仍算够用)');

  /* 10. searchIndexed */
  const d9 = makeDeps(); const s9 = createSearchService(d9); const st9 = s9.state;
  st9.loaded = true;
  st9.idx.set('movies/alpha_video.mkv', [100, 1]); st9.idx.set('movies/alpha_dir', [-1, 0]);
  st9.idx.set('music/alpha_song.mp3', [50, 2]); st9.idx.set('movies/beta.mkv', [10, 3]); st9.idx.set('movies/alpha_pic.jpg', [20, 4]);
  const hits = await s9.searchIndexed('alpha', '', null, 10, '', null);
  ok(hits.length === 3 && hits.every((h) => h.rel.includes('alpha')), 'searchIndexed: 文件名子串命中 (文件, 不含目录)', JSON.stringify(hits.map((h) => h.rel)));
  const dirs = await s9.searchIndexed('alpha', '', null, 10, 'dir', null);
  eq(dirs.map((h) => h.rel), ['movies/alpha_dir'], 'searchIndexed: what=dir 只回文件夹');
  const vids = await s9.searchIndexed('alpha', '', 'video', 10, '', null);
  eq(vids.map((h) => h.rel).sort(), ['movies/alpha_video.mkv'], 'searchIndexed: kind=video 过滤');
  const scoped = await s9.searchIndexed('alpha', 'movies', null, 10, '', null);
  ok(scoped.length === 2 && scoped.every((h) => h.rel.startsWith('movies/')), 'searchIndexed: relDir 前缀范围 (idxKey 目录)');
  const lim = await s9.searchIndexed('alpha', '', null, 1, '', null);
  ok(lim.length === 1, 'searchIndexed: limit 截断');
  eq(await s9.searchIndexed('', '', null, 10, '', null), [], 'searchIndexed: 空查询返回空');
  eq(await s9.searchIndexed('   ', '', null, 10, '', null), [], 'searchIndexed: 空白查询返回空');

  /* 11. idxNoteDir */
  st9.idx.clear(); st9.loaded = true;
  await s9.idxNoteDir(path.join(mediaRoot, 'movies'), [{ name: 'new_film.mkv', size: 300, mtime: 11 }, { name: 'sub', dir: true, mtime: 12 }, { name: '', size: 1 }]);
  ok(st9.idx.get('movies/new_film.mkv') && st9.idx.get('movies/new_film.mkv')[0] === 300 && st9.idx.get('movies/sub')[0] === -1, 'idxNoteDir: 新列目录并入索引 (文件 size, 目录 -1)');
  const snap = new Map(st9.idx);
  await s9.idxNoteDir(path.join(mediaRoot, 'movies'), [{ name: 'other.mkv', size: 5, mtime: 1 }]);
  ok(st9.idx.has('movies/other.mkv'), 'idxNoteDir: loaded 时继续并入');
  st9.loaded = false;
  await s9.idxNoteDir(path.join(mediaRoot, 'movies'), [{ name: 'should_not.mkv', size: 5, mtime: 1 }]);
  ok(!st9.idx.has('movies/should_not.mkv'), 'idxNoteDir: 未载入内存时不做任何事 (不攒残索引)');
  st9.loaded = true; d9.base.cfg.engine = 'everything';
  await s9.idxNoteDir(path.join(mediaRoot, 'movies'), [{ name: 'engine_not.mkv', size: 5, mtime: 1 }]);
  ok(!st9.idx.has('movies/engine_not.mkv'), 'idxNoteDir: 引擎 everything 时不做任何事');
  d9.base.cfg.engine = 'index';
  ok(snap.size >= 2, 'idxNoteDir: 前置快照存在');

  /* 11b. idxNoteDir: F-07 mixed-case keys, rename/delete cleanup, counts, filtered listing */
  {
    const caseDir = path.join(mediaRoot, 'case');
    fs.mkdirSync(path.join(caseDir, 'SubDir'), { recursive: true });
    fs.writeFileSync(path.join(caseDir, 'Movie.MP4'), 'movie');
    fs.writeFileSync(path.join(caseDir, 'SubDir', 'Inner.TXT'), 'inner');
    freshIndexDir();
    const dF = makeDeps(); const sF = createSearchService(dF); const stF = sF.state;
    sF.startSearchScan();
    await waitFor(() => stF.scan.done === true && stF.scan.running === false, 6000);
    const allLower = (m) => [...m.keys()].every((k) => k === sF.idxKey(k));
    ok(stF.idx.has('case/movie.mp4') && stF.idx.has('case/subdir/inner.txt') && allLower(stF.idx), 'full scan: keys are lowercase (idxKey rule)', JSON.stringify([...stF.idx.keys()]));
    ok(stF.scan.files === 2 && stF.scan.dirs === 4, 'full scan: counts files=2 dirs=4', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs }));

    /* incremental add with mixed-case names */
    fs.writeFileSync(path.join(caseDir, 'NewMovie.MP4'), 'new');
    await sF.idxNoteDir(caseDir, [{ name: 'Movie.MP4', size: 5, mtime: 1 }, { name: 'NewMovie.MP4', size: 3, mtime: 2 }, { name: 'SubDir', dir: true, mtime: 3 }]);
    ok(stF.idx.has('case/newmovie.mp4') && !stF.idx.has('case/NewMovie.MP4') && allLower(stF.idx), 'idxNoteDir: mixed-case entry stored under lowercase key', JSON.stringify([...stF.idx.keys()]));
    ok(stF.idx.get('case/newmovie.mp4')[0] === 3 && stF.scan.files === 3 && stF.scan.dirs === 4, 'idxNoteDir: add updates files count only', JSON.stringify({ v: stF.idx.get('case/newmovie.mp4'), files: stF.scan.files, dirs: stF.scan.dirs }));
    let hitsF = await sF.searchIndexed('movie', '', null, 20, '', null);
    ok(hitsF.some((h) => h.rel === 'case/newmovie.mp4') && hitsF.some((h) => h.rel === 'case/movie.mp4'), 'searchIndexed: lowercase query movie hits mixed-case new file', JSON.stringify(hitsF.map((h) => h.rel)));
    hitsF = await sF.searchIndexed('Movie', '', null, 20, '', null);
    ok(hitsF.some((h) => h.rel === 'case/newmovie.mp4'), 'searchIndexed: query Movie hits mixed-case new file', JSON.stringify(hitsF.map((h) => h.rel)));
    hitsF = await sF.searchIndexed('NEWMOVIE', '', null, 20, '', null);
    ok(hitsF.some((h) => h.rel === 'case/newmovie.mp4'), 'searchIndexed: query NEWMOVIE hits mixed-case new file', JSON.stringify(hitsF.map((h) => h.rel)));

    /* case-only rename on a case-insensitive filesystem */
    fs.renameSync(path.join(caseDir, 'Movie.MP4'), path.join(caseDir, 'movie.mp4'));
    await sF.idxNoteDir(caseDir, [{ name: 'movie.mp4', size: 5, mtime: 1 }, { name: 'NewMovie.MP4', size: 3, mtime: 2 }, { name: 'SubDir', dir: true, mtime: 3 }]);
    ok(stF.idx.has('case/movie.mp4') && stF.scan.files === 3 && stF.scan.dirs === 4, 'idxNoteDir: case-only rename keeps key and counts', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs, has: stF.idx.has('case/movie.mp4') }));

    /* rename to a different name */
    fs.renameSync(path.join(caseDir, 'movie.mp4'), path.join(caseDir, 'Renamed.MP4'));
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'NewMovie.MP4', size: 3, mtime: 2 }, { name: 'SubDir', dir: true, mtime: 3 }]);
    ok(!stF.idx.has('case/movie.mp4') && stF.idx.has('case/renamed.mp4') && stF.scan.files === 3, 'idxNoteDir: rename removes old key, adds new key, count stable', JSON.stringify({ keys: [...stF.idx.keys()], files: stF.scan.files }));
    hitsF = await sF.searchIndexed('movie', '', null, 20, '', null);
    ok(!hitsF.some((h) => h.rel === 'case/movie.mp4') && hitsF.some((h) => h.rel === 'case/newmovie.mp4'), 'searchIndexed: old name of renamed file no longer hits', JSON.stringify(hitsF.map((h) => h.rel)));
    hitsF = await sF.searchIndexed('renamed', '', null, 20, '', null);
    ok(hitsF.some((h) => h.rel === 'case/renamed.mp4'), 'searchIndexed: renamed file hits under new name', JSON.stringify(hitsF.map((h) => h.rel)));

    /* delete a file */
    fs.rmSync(path.join(caseDir, 'NewMovie.MP4'));
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }]);
    ok(!stF.idx.has('case/newmovie.mp4') && stF.scan.files === 2 && stF.scan.dirs === 4, 'idxNoteDir: delete removes key and decrements file count', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs, keys: [...stF.idx.keys()] }));
    hitsF = await sF.searchIndexed('newmovie', '', null, 20, '', null);
    ok(!hitsF.some((h) => h.rel === 'case/newmovie.mp4'), 'searchIndexed: deleted file no longer hits', JSON.stringify(hitsF.map((h) => h.rel)));

    /* directory subtree cleanup + prefix boundary (Sub vs SubTwo vs SubDir) */
    fs.mkdirSync(path.join(caseDir, 'Sub'), { recursive: true });
    fs.mkdirSync(path.join(caseDir, 'SubTwo'), { recursive: true });
    fs.writeFileSync(path.join(caseDir, 'Sub', 'Child.txt'), 'child');
    fs.writeFileSync(path.join(caseDir, 'SubTwo', 'Keep.txt'), 'keep');
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'Sub', dir: true, mtime: 5 }, { name: 'SubTwo', dir: true, mtime: 6 }]);
    await sF.idxNoteDir(path.join(caseDir, 'Sub'), [{ name: 'Child.txt', size: 4, mtime: 5 }]);
    await sF.idxNoteDir(path.join(caseDir, 'SubTwo'), [{ name: 'Keep.txt', size: 4, mtime: 6 }]);
    ok(stF.idx.has('case/sub/child.txt') && stF.idx.has('case/subtwo/keep.txt') && stF.idx.has('case/subdir/inner.txt') && stF.scan.files === 4 && stF.scan.dirs === 6, 'idxNoteDir: nested dirs noted, counts files=4 dirs=6', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs }));
    fs.rmSync(path.join(caseDir, 'Sub'), { recursive: true, force: true });
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'SubTwo', dir: true, mtime: 6 }]);
    ok(!stF.idx.has('case/sub') && !stF.idx.has('case/sub/child.txt') && stF.idx.has('case/subtwo') && stF.idx.has('case/subtwo/keep.txt') && stF.idx.has('case/subdir') && stF.idx.has('case/subdir/inner.txt'), 'idxNoteDir: removed dir prunes its subtree only (Sub vs SubTwo/SubDir prefix boundary)', JSON.stringify([...stF.idx.keys()]));
    ok(stF.scan.files === 3 && stF.scan.dirs === 5, 'idxNoteDir: dir subtree cleanup decrements file and dir counts', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs }));

    /* filtered listing must not prune entries that still exist on disk */
    fs.writeFileSync(path.join(caseDir, 'Secret.MP4'), 'secret');
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'SubTwo', dir: true, mtime: 6 }, { name: 'Secret.MP4', size: 6, mtime: 7 }]);
    ok(stF.idx.has('case/secret.mp4') && stF.scan.files === 4, 'idxNoteDir: Secret.MP4 added (files=4)', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs }));
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'SubTwo', dir: true, mtime: 6 }]);
    ok(stF.idx.has('case/secret.mp4') && stF.scan.files === 4, 'idxNoteDir: entry missing from a filtered listing but still on disk is kept', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs, has: stF.idx.has('case/secret.mp4') }));
    fs.rmSync(path.join(caseDir, 'Secret.MP4'));
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'SubTwo', dir: true, mtime: 6 }]);
    ok(!stF.idx.has('case/secret.mp4') && stF.scan.files === 3, 'idxNoteDir: entry deleted from disk is pruned and counted', JSON.stringify({ files: stF.scan.files, dirs: stF.scan.dirs }));

    /* directory replaced by a file with the same name: old subtree is pruned */
    fs.rmSync(path.join(caseDir, 'SubTwo'), { recursive: true, force: true });
    fs.writeFileSync(path.join(caseDir, 'SubTwo'), 'now a file');
    await sF.idxNoteDir(caseDir, [{ name: 'Renamed.MP4', size: 5, mtime: 4 }, { name: 'SubDir', dir: true, mtime: 3 }, { name: 'SubTwo', size: 11, mtime: 8 }]);
    ok(!stF.idx.has('case/subtwo/keep.txt') && stF.idx.get('case/subtwo') && stF.idx.get('case/subtwo')[0] >= 0 && stF.scan.files === 3 && stF.scan.dirs === 4, 'idxNoteDir: dir replaced by file prunes stale subtree and adjusts counts', JSON.stringify({ v: stF.idx.get('case/subtwo'), files: stF.scan.files, dirs: stF.scan.dirs, keys: [...stF.idx.keys()] }));

    fs.rmSync(caseDir, { recursive: true, force: true });
  }

  /* 12. startSearchScan + abort + RSS action + scheduleSearchRebuild + reindex/delete (real temp tree) */
  for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(mediaRoot, 'movies', `clip${i}.mkv`), 'x');
  fs.writeFileSync(path.join(mediaRoot, 'music', 'song.mp3'), 'y');
  freshIndexDir();
  const dA = makeDeps(); const sA = createSearchService(dA); const stA = sA.state;
  sA.startSearchScan();
  ok(stA.scan.running === true && stA.scanGen === 1, 'startSearchScan: running=true, scanGen=1');
  sA.startSearchScan();
  ok(stA.scanGen === 1, 'startSearchScan: 已在扫描时重复调用直接返回 (不另起链)');
  const doneScan = await waitFor(() => stA.scan.done === true && stA.scan.running === false, 6000);
  ok(doneScan && stA.loaded === true && stA.tried === false && stA.idx.size >= 32 && stA.scan.files >= 31 && stA.scan.dirs >= 2, 'startSearchScan: 扫描完成 done/running/loaded/tried 复位, idx 含文件与目录', JSON.stringify({ done: stA.scan.done, running: stA.scan.running, files: stA.scan.files, dirs: stA.scan.dirs, size: stA.idx.size, tried: stA.tried }));
  ok(fs.existsSync(IDX) && fs.existsSync(META), 'startSearchScan: 完成后写出 search.idx + sidecar');
  ok(dA.logs.some((l) => l.includes('开始后台扫描')) && dA.logs.some((l) => l.includes('扫描完成')), 'startSearchScan: 开始/完成日志');
  /* reindex */
  stA.epoch = 5;
  const rr = sA.reindexSearch();
  ok(rr.had === 1 && stA.epoch === 6 && stA.scanGen === 2, 'reindexSearch: 删盘上文件, epoch+1, 重新起链 scanGen=2', JSON.stringify(rr));
  const reDone = await waitFor(() => stA.scan.done === true && stA.scan.running === false, 6000);
  ok(reDone && stA.idx.size >= 32 && stA.loaded === true && stA.tried === false, 'reindexSearch: 重建完成, idx 恢复且 tried 复位');
  /* delete idle */
  const epochBeforeDel = stA.epoch;
  const dr = sA.deleteSearchIdx();
  ok(dr.ok === true && dr.had === 1 && dr.freed > 0 && !fs.existsSync(IDX) && !fs.existsSync(META) && stA.idx.size === 0 && stA.loaded === false && stA.tried === false && stA.triedEpoch === -1 && stA.epoch === epochBeforeDel + 1 && stA.scan.done === false, 'deleteSearchIdx: 删文件清内存, epoch+1, tried 复位, scan.done=false', JSON.stringify(dr));
  /* delete while running is refused */
  stA.scan.running = true;
  const dr2 = sA.deleteSearchIdx();
  ok(dr2.ok === false && dr2.running === true && dr2.had === 0 && dr2.freed === 0, 'deleteSearchIdx: 正在扫描时拒绝 {ok:false,running:true}');
  stA.scan.running = false;
  /* abort */
  stA.scanDirty = true;
  sA.startSearchScan();
  await sleep(2);
  sA.abortSearchScan('测试中止');
  ok(stA.scan.running === false && stA.scan.done === false && stA.scan.files === 0 && stA.idx.size === 0 && stA.loaded === false && stA.tried === false && stA.triedEpoch === -1 && stA.scanDirty === false && stA.scanTimer === null, 'abortSearchScan: 清 timer/状态/内存表/dirty, epoch+1, tried 复位');
  ok(dA.logs.some((l) => l.includes('测试中止') && l.includes('本次扫描结果丢弃')), 'abortSearchScan: 日志含原因与丢弃说明');
  const genAfterAbort = stA.scanGen;
  await sleep(30);
  ok(stA.scanGen === genAfterAbort && stA.scan.running === false && stA.idx.size === 0, 'abortSearchScan: 旧链表不再继续推进');
  /* RSS action abort */
  const dB = makeDeps(); const sB = createSearchService(dB); const stB = sB.state;
  dB.base.guard.level = 'action';
  sB.startSearchScan();
  const abDone = await waitFor(() => stB.scan.running === false && (stB.scan.rssActionAborts || 0) >= 1, 3000);
  ok(abDone && stB.scan.rssActionAborts === 1 && dB.logs.some((l) => l.includes('内存超过 action 阈值')), 'startSearchScan: RSS action 级别中止本次扫描并记 rssActionAborts/日志', JSON.stringify({ running: stB.scan.running, aborts: stB.scan.rssActionAborts, logs: dB.logs.slice(-2) }));
  /* scheduleSearchRebuild */
  const dC = makeDeps(); const sC = createSearchService(dC); const stC = sC.state;
  dC.base.cfg.engine = 'everything';
  ok(sC.scheduleSearchRebuild('测试') === false && stC.scan.running === false, 'scheduleSearchRebuild: everything 模式不扫返回 false');
  dC.base.cfg.engine = 'index';
  stC.scan.running = true;
  ok(sC.scheduleSearchRebuild('文件夹清单变了') === false && stC.scanDirty === true, 'scheduleSearchRebuild: 正在扫描 -> 记 dirty, 返回 false');
  stC.scan.running = false;
  ok(sC.scheduleSearchRebuild('文件夹清单变了') === true && stC.scan.running === true, 'scheduleSearchRebuild: 空闲 -> 立刻起扫返回 true');
  sC.abortSearchScan('收尾');

  /* armSearchRebuildTimer (C-30 续做迁入服务) */
  const timerCalls = { set: [], cleared: [] };
  let timerHours = 2;
  const dT = makeDeps({
    getSearchCfg: () => ({ rebuildHours: timerHours }),
    setIntervalImpl: (fn, ms) => { const id = { id: timerCalls.set.length + 1 }; timerCalls.set.push({ id, fn, ms }); return id; },
    clearIntervalImpl: (id) => timerCalls.cleared.push(id),
  });
  const sT = createSearchService(dT); const stT = sT.state;
  dT.base.cfg.engine = 'everything';
  sT.armSearchRebuildTimer();
  ok(timerCalls.set.length === 0 && dT.logs.some((l) => l.includes('不做内置索引维护')), 'armSearchRebuildTimer: everything 模式不挂定时器并记日志');
  dT.base.cfg.engine = 'index';
  timerHours = 0;
  sT.armSearchRebuildTimer();
  ok(timerCalls.set.length === 0 && dT.logs.some((l) => l.includes('定时重建已关闭')), 'armSearchRebuildTimer: rebuildHours=0 不挂定时器并记日志');
  timerHours = 2;
  sT.armSearchRebuildTimer();
  ok(timerCalls.set.length === 1 && timerCalls.set[0].ms === 7200000 && dT.logs.some((l) => l.includes('每 2 小时一次')), 'armSearchRebuildTimer: 挂 setInterval 间隔 h*3600*1000 并记日志');
  const firstTimer = timerCalls.set[0].id;
  timerHours = 3;
  sT.armSearchRebuildTimer();
  ok(timerCalls.cleared.length === 1 && timerCalls.cleared[0] === firstTimer && timerCalls.set.length === 2 && timerCalls.set[1].ms === 10800000, 'armSearchRebuildTimer: 再次挂载先 clearInterval 旧定时器');
  const beforeLogs = dT.logs.length;
  stT.scan.running = true;
  timerCalls.set[1].fn();
  ok(dT.logs.length === beforeLogs, 'armSearchRebuildTimer: 回调发现扫描中直接返回, 不记日志不重复起扫');
  stT.scan.running = false;
  timerCalls.set[1].fn();
  ok(dT.logs.some((l) => l.includes('定时重建(每 3 小时一次)')), 'armSearchRebuildTimer: 空闲回调记日志并调用 startSearchScan');
  await waitFor(() => stT.scan.running === true || stT.scan.done === true, 2000);
  sT.abortSearchScan('收尾');

  /* 13. T-20261230-12 (D-04 + D-05 + D-06): 根覆盖成对比较, 扫描去重计数, 失败根保留与全根失败不删盘 */
  {
    const t12 = path.join(tmp, 't12');
    const rA = path.join(t12, 'A'), rB = path.join(t12, 'B');
    fs.mkdirSync(path.join(rA, 'sub'), { recursive: true });
    fs.mkdirSync(path.join(rB, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(rA, 'a1.txt'), 'a1');
    fs.writeFileSync(path.join(rA, 'sub', 'a2.txt'), 'a2');
    fs.writeFileSync(path.join(rB, 'b1.txt'), 'b1');
    fs.writeFileSync(path.join(rB, 'sub', 'b2.txt'), 'b2');
    const IDX12 = path.join(t12, 'idx', 'search.idx');
    const META12 = path.join(t12, 'idx', 'search.idx.meta');
    fs.mkdirSync(path.dirname(IDX12), { recursive: true });
    fs.mkdirSync(path.join(t12, 'idx2'), { recursive: true });
    const roots12 = [{ name: 'RA', path: rA }, { name: 'RB', path: rB }];
    const base12 = { roots: roots12.slice() };
    const cfg12 = { engine: 'index', scanLimit: 0, staleHours: 24 };
    const toRel12 = (abs) => {
      if (abs === rA || abs.startsWith(rA + path.sep)) { const s = path.relative(rA, abs).replace(/\\/g, '/'); return s ? 'RA/' + s : 'RA'; }
      if (abs === rB || abs.startsWith(rB + path.sep)) { const s = path.relative(rB, abs).replace(/\\/g, '/'); return s ? 'RB/' + s : 'RB'; }
      return path.basename(abs);
    };
    const rootFor12 = (abs) => base12.roots.find((r) => abs === r.path || abs.startsWith(r.path + path.sep)) || null;
    const d12 = makeDeps({
      SEARCH_IDX_FILE: IDX12, SEARCH_IDX_META: META12,
      getRoots: () => base12.roots,
      toRel: toRel12, rootFor: rootFor12,
      searchCfgEffective: () => ({ scanLimit: cfg12.scanLimit, staleHours: cfg12.staleHours }),
      getSearchCfg: () => cfg12,
    });
    const s12 = createSearchService(d12), st12 = s12.state;
    const waitScan12 = () => waitFor(() => st12.scan.running === false && (st12.scan.done === true || !!st12.scan.error), 8000);
    s12.startSearchScan();
    await waitScan12();
    ok(st12.scan.done === true && st12.scan.hitLimit === false && st12.scan.files === 4 && st12.scan.dirs === 2 && st12.idx.size === 6, 'T12 基线扫描: 2 根 4 文件 2 子目录 (根目录不进索引), 6 条', JSON.stringify({ files: st12.scan.files, dirs: st12.scan.dirs, size: st12.idx.size, err: st12.scan.error }));
    ok(st12.scan.scanRoots.join(',') === 'RA,RB' && st12.scan.scanRootPaths.length === 2 && s12.rootsCoveredByIndex() === true, 'T12 D-04: 扫描后覆盖元数据含 (RA,RB), rootsCoveredByIndex true');

    /* D-04: 同路径改名 -> 不覆盖; 仅旧 sidecar 有路径无名字时回退按路径比 */
    base12.roots = [{ name: 'RA_X', path: rA }, { name: 'RB', path: rB }];
    ok(s12.rootsCoveredByIndex() === false, 'T12 D-04: 同路径根改名 -> rootsCoveredByIndex false (索引 rel 含根名)');
    const keepRoots = st12.scan.scanRoots.slice(); st12.scan.scanRoots = [];
    ok(s12.rootsCoveredByIndex() === true, 'T12 D-04: 旧 sidecar 只有路径 (scanRoots 空) 时回退按路径比较 true');
    base12.roots = roots12.slice();
    ok(s12.rootsCoveredByIndex() === true, 'T12 D-04: 旧 sidecar 回退路径比较, 原路径原名 true');
    st12.scan.scanRoots = keepRoots;

    /* D-05: 重复根 -> 同一文件/目录按 key 去重计数, scanLimit 按去重后文件数判断 (不提前触顶) */
    base12.roots = [roots12[0], roots12[0], roots12[1], roots12[1]];
    cfg12.scanLimit = 8;
    ok(st12.scan.running === false, 'T12 D-05 前提: 上一轮扫描已结束');
    s12.startSearchScan();
    await waitScan12();
    ok(st12.scan.done === true && st12.scan.hitLimit === false && st12.scan.files === 4 && st12.scan.dirs === 2 && st12.idx.size === 6, 'T12 D-05: 根重复两遍后仍按唯一 key 计数 (files 4, dirs 2, 不触顶)', JSON.stringify({ files: st12.scan.files, dirs: st12.scan.dirs, size: st12.idx.size, hit: st12.scan.hitLimit, err: st12.scan.error }));
    ok(st12.idx.get('ra/a1.txt') && st12.idx.get('ra/a1.txt')[0] === 2 && st12.idx.get('ra/sub') && st12.idx.get('ra/sub')[0] === -1, 'T12 D-05: 去重后条目值正确 (文件 size, 目录 -1)');
    /* 根内目录/文件同名冲突: 计数按最终类型迁移, files + dirs === idx.size */
    const cA = path.join(t12, 'C_A'), cB = path.join(t12, 'C_B');
    fs.mkdirSync(path.join(cA, 'node'), { recursive: true });
    fs.mkdirSync(cB, { recursive: true });
    fs.writeFileSync(path.join(cB, 'node'), 'file-node');
    fs.mkdirSync(path.join(cA, 'slot'), { recursive: true });
    fs.writeFileSync(path.join(cB, 'slot'), 'slot-file');
    fs.writeFileSync(path.join(cA, 'onlyfile'), 'x');
    fs.mkdirSync(path.join(cB, 'onlydir'), { recursive: true });
    const cRoots = [{ name: 'C', path: cA }, { name: 'C', path: cB }];
    const cBase = { roots: cRoots };
    const d13 = makeDeps({
      SEARCH_IDX_FILE: path.join(t12, 'idx2', 'search.idx'), SEARCH_IDX_META: path.join(t12, 'idx2', 'search.idx.meta'),
      getRoots: () => cBase.roots,
      toRel: (abs) => {
        if (abs === cA || abs.startsWith(cA + path.sep)) { const s = path.relative(cA, abs).replace(/\\/g, '/'); return s ? 'C/' + s : 'C'; }
        if (abs === cB || abs.startsWith(cB + path.sep)) { const s = path.relative(cB, abs).replace(/\\/g, '/'); return s ? 'C/' + s : 'C'; }
        return path.basename(abs);
      },
      rootFor: (abs) => cBase.roots.find((r) => abs === r.path || abs.startsWith(r.path + path.sep)) || null,
      searchCfgEffective: () => ({ scanLimit: 0, staleHours: 24 }),
      getSearchCfg: () => ({ engine: 'index', scanLimit: 0, staleHours: 24 }),
    });
    const s13 = createSearchService(d13), st13 = s13.state;
    s13.startSearchScan();
    await waitFor(() => st13.scan.running === false && st13.scan.done === true, 8000);
    let nf13 = 0, nd13 = 0;
    for (const v of st13.idx.values()) { if (v[0] < 0) nd13++; else nf13++; }
    ok(st13.scan.files === nf13 && st13.scan.dirs === nd13 && st13.scan.files + st13.scan.dirs === st13.idx.size && st13.idx.has('c/node') && st13.idx.has('c/slot') && st13.idx.has('c/onlyfile') && st13.idx.has('c/onlydir'), 'T12 D-05: 同名目录/文件冲突 -> 计数按最终类型一致 (files+dirs=idx.size)', JSON.stringify({ files: st13.scan.files, dirs: st13.scan.dirs, size: st13.idx.size, node: st13.idx.get('c/node') }));

    /* D-06 部分失败: 恢复到 [RA,RB] 先做一次完整扫描, 再删除 rA/a1.txt 且让 rB 读不到 */
    base12.roots = roots12.slice();
    cfg12.scanLimit = 0;
    s12.startSearchScan();
    await waitScan12();
    ok(st12.scan.files === 4 && st12.idx.has('ra/a1.txt') && st12.idx.has('rb/b1.txt'), 'T12 D-06 前提: 2 根完整扫描 4 文件');
    const rBgone = rB + '_gone';
    fs.renameSync(rB, rBgone);
    fs.rmSync(path.join(rA, 'a1.txt'), { force: true });
    s12.startSearchScan();
    await waitScan12();
    ok(st12.scan.running === false && st12.scan.error.includes('部分文件夹读取失败'), 'T12 D-06: 混合成败 -> scan.error 记录失败根', st12.scan.error);
    ok(!st12.idx.has('ra/a1.txt') && st12.idx.has('ra/sub/a2.txt'), 'T12 D-06: 成功根 RA 已更新 (删除的 a1 不再索引, a2 在)');
    ok(st12.idx.has('rb/b1.txt') && st12.idx.has('rb/sub/b2.txt') && st12.idx.has('rb/sub'), 'T12 D-06: 失败根 RB 的旧条目从旧索引保留进新索引', JSON.stringify([...st12.idx.keys()]));
    ok(st12.scan.scanRoots.join(',') === 'RA' && st12.scan.scanRootPaths.length === 1 && s12.rootsCoveredByIndex() === false, 'T12 D-06: 覆盖元数据只含成功根 RA, rootsCoveredByIndex false', JSON.stringify([st12.scan.scanRoots, st12.scan.scanRootPaths]));
    ok(st12.scan.files === 3 && st12.scan.dirs === 2 && st12.idx.size === 5, 'T12 D-06: 混合后计数含保留旧条目 (files 3, dirs 2, size 5)', JSON.stringify({ files: st12.scan.files, dirs: st12.scan.dirs, size: st12.idx.size }));

    /* D-06 全根失败: rA 也读不到 -> 不删盘上索引, 内存旧索引保留 */
    const rAgone = rA + '_gone';
    fs.renameSync(rA, rAgone);
    const diskBefore = fs.readFileSync(IDX12);
    const statBefore = fs.statSync(IDX12);
    const keysBefore = [...st12.idx.keys()].sort().join(',');
    await sleep(20);
    s12.startSearchScan();
    await waitScan12();
    const diskAfter = fs.readFileSync(IDX12);
    const statAfter = fs.statSync(IDX12);
    ok(st12.scan.running === false && st12.scan.error.includes('全部 2 个文件夹读取失败'), 'T12 D-06: 全根失败 -> scan.error 记录全部失败', st12.scan.error);
    ok(diskAfter.equals(diskBefore) && statAfter.mtimeMs === statBefore.mtimeMs && fs.existsSync(META12), 'T12 D-06: 全根失败 -> 盘上 search.idx 字节与 mtime 不变, sidecar 保留 (不走 0 条删盘)');
    ok([...st12.idx.keys()].sort().join(',') === keysBefore && st12.scan.files === 3 && st12.scan.dirs === 2 && st12.loaded === true, 'T12 D-06: 全根失败 -> 内存旧索引与计数保留, loaded 不变', JSON.stringify({ files: st12.scan.files, dirs: st12.scan.dirs, size: st12.idx.size }));
    /* 恢复目录后再次扫描应正常更新 */
    fs.renameSync(rBgone, rB);
    fs.renameSync(rAgone, rA);
    s12.startSearchScan();
    await waitScan12();
    ok(st12.scan.done === true && st12.scan.error === '' && st12.scan.files === 3 && st12.scan.dirs === 2 && st12.idx.size === 5 && !st12.idx.has('ra/a1.txt') && st12.idx.has('ra/sub/a2.txt') && st12.idx.has('rb/b1.txt') && st12.idx.has('rb/sub/b2.txt') && s12.rootsCoveredByIndex() === true, 'T12 D-06: 根恢复后重新扫描成功, 覆盖恢复 true (已删的 a1 不复活)', JSON.stringify({ files: st12.scan.files, dirs: st12.scan.dirs, size: st12.idx.size, err: st12.scan.error }));
  }

  /* 14. T-20261230-21 (D-19): saveSearchIdx 用 Map 快照写盘, 并发活表修改不混入本次盘上索引/sidecar */
  {
    const t21 = path.join(tmp, 't21');
    fs.mkdirSync(path.join(t21, 'idx'), { recursive: true });
    const IDX21 = path.join(t21, 'idx', 'search.idx');
    const META21 = path.join(t21, 'idx', 'search.idx.meta');
    let enterResolve = null; const entered = new Promise((r) => { enterResolve = r; });
    let release = null; const gate = new Promise((r) => { release = r; });
    let passedMap = null;
    const d21 = makeDeps({
      SEARCH_IDX_FILE: IDX21, SEARCH_IDX_META: META21,
      saveIndexFile: async (file, map, opts) => {
        passedMap = map;
        enterResolve();
        await gate;
        return saveIndexFile(file, map, opts);
      },
    });
    const s21 = createSearchService(d21); const st21 = s21.state;
    st21.idx.set('movies/a.mkv', [10, 123]);
    st21.idx.set('movies', [-1, 0]);
    Object.assign(st21.scan, { files: 1, dirs: 1, limitUsed: 0, hitLimit: false, scanRoots: ['Root'], scanRootPaths: [rootCmpKey(mediaRoot)], scanMs: 1 });
    const pSave = s21.saveSearchIdx();
    await entered;
    st21.idx.set('movies/extra.mkv', [77, 456]);
    st21.scan.files = 2;
    release();
    const sr21 = await pSave;
    const disk21 = fs.readFileSync(IDX21, 'utf8');
    const meta21 = s21.readIdxMeta();
    ok(sr21.ok === true && sr21.entries === 2 && passedMap && passedMap !== st21.idx, 'D-19: saveSearchIdx 传入写盘的是 Map 快照 (非活 S.idx), 只含快照时刻 2 条', JSON.stringify({ ok: sr21.ok, entries: sr21.entries, same: passedMap === st21.idx }));
    ok(!disk21.includes('movies/extra.mkv') && disk21.includes('movies/a.mkv') && st21.idx.has('movies/extra.mkv'), 'D-19: 写盘让出期间活表新增条目未混入本次盘上索引, 内存仍保留该条目');
    ok(meta21 && meta21.files === 1 && meta21.dirs === 1 && st21.scan.files === 2, 'D-19: sidecar 计数取写盘开始时的快照值 (files=1/dirs=1), 不随并发修改漂移', JSON.stringify({ meta: meta21 && { files: meta21.files, dirs: meta21.dirs }, liveFiles: st21.scan.files }));
  }

  /* 14b. T-20261230-21 (D-10): reindexSearch 清 scanDirty, 重建完成后不连扫第二遍 */
  {
    freshIndexDir();
    const d10 = makeDeps(); const s10 = createSearchService(d10); const st10 = s10.state;
    s10.startSearchScan();
    const dirtyR = s10.scheduleSearchRebuild('测试 dirty');
    ok(dirtyR === false && st10.scanDirty === true && st10.scan.running === true, 'D-10 前提: 扫描中再点重建 -> scanDirty=true, running=true');
    const rr10 = s10.reindexSearch();
    ok(st10.scanDirty === false && st10.scanGen === 2 && st10.scan.running === true, 'D-10: reindexSearch 清 scanDirty 并立即起新扫描链 (scanGen=2)', JSON.stringify({ dirty: st10.scanDirty, gen: st10.scanGen, running: st10.scan.running, rr: rr10.had }));
    const done10 = await waitFor(() => st10.scan.done === true && st10.scan.running === false, 6000);
    const genAfter10 = st10.scanGen;
    await sleep(80);
    ok(done10 && st10.scanGen === genAfter10 && st10.scanDirty === false && !d10.logs.some((l) => l.includes('扫描期间文件夹清单变过')), 'D-10: 重建完成后不再自动补扫第二遍 (scanGen 不变, 无再扫日志)', JSON.stringify({ gen: st10.scanGen, after: genAfter10, dirty: st10.scanDirty }));
  }

  /* 14c. T-20261230-21 (D-18): 旧扫描链异常 (世代已变) 不写新扫描的 S.scan.error/日志 */
  {
    freshIndexDir();
    let armed = true;
    let s18 = null;
    const trapFsp = Object.create(fsp);
    trapFsp.readdir = async (dir, opts) => {
      if (armed) {
        armed = false;
        return [{
          name: 'trap-entry',
          isDirectory() {
            s18.abortSearchScan('旧链作废');
            s18.startSearchScan();
            throw new Error('old-chain-boom');
          },
          isFile() { return false; },
        }];
      }
      return fsp.readdir(dir, opts);
    };
    const d18 = makeDeps({ fsp: trapFsp });
    s18 = createSearchService(d18); const st18 = s18.state;
    s18.startSearchScan();
    const done18 = await waitFor(() => st18.scan.done === true && st18.scan.running === false, 6000);
    ok(done18 && st18.scanGen === 3 && st18.scan.error === '' && st18.idx.size > 0, 'D-18: 旧链在世代变更后抛错 -> 不污染新扫描的 S.scan.error, 新扫描正常完成', JSON.stringify({ done: st18.scan.done, gen: st18.scanGen, err: st18.scan.error, size: st18.idx.size }));
    ok(!d18.logs.some((l) => l.includes('扫描出错 old-chain-boom')), 'D-18: 旧链异常不写 扫描出错 日志', JSON.stringify(d18.logs.filter((l) => l.includes('扫描出错'))));
  }

  /* 15. T-20261230-23 (D-20): 扫描跟随 junction/符号链接目录 + realpath 环检测, 规则与列表对齐 */
  {
    const t23 = path.join(tmp, 't23scan');
    const r23 = path.join(t23, 'root');
    fs.mkdirSync(path.join(r23, 'sub'), { recursive: true });
    fs.mkdirSync(path.join(r23, '$Recycle.Bin'), { recursive: true });
    fs.mkdirSync(path.join(r23, '$mydir'), { recursive: true });
    fs.writeFileSync(path.join(r23, 'sub', 'real.mkv'), 'r');
    fs.writeFileSync(path.join(r23, '$keep.txt'), 'k');
    fs.writeFileSync(path.join(r23, '$Recycle.Bin', 'hidden.txt'), 'h');
    fs.writeFileSync(path.join(r23, '$mydir', 'nested.txt'), 'n');
    try { fs.symlinkSync(path.join(r23, 'sub'), path.join(r23, 'linkdir'), 'junction'); } catch (_) {}
    try { fs.symlinkSync(r23, path.join(r23, 'sub', 'loop'), 'junction'); } catch (_) {}
    try { fs.symlinkSync(path.join(r23, 'sub'), path.join(r23, 'sub', 'selfloop'), 'junction'); } catch (_) {}
    const IDX23 = path.join(t23, 'idx', 'search.idx');
    const META23 = path.join(t23, 'idx', 'search.idx.meta');
    fs.mkdirSync(path.dirname(IDX23), { recursive: true });
    const toRel23 = (abs) => {
      const rel = path.relative(r23, abs).replace(/\\/g, '/');
      return rel ? 'T/' + rel : 'T';
    };
    const rootFor23 = (abs) => (abs === r23 || abs.startsWith(r23 + path.sep) ? { name: 'T', path: r23 } : null);
    const d23 = makeDeps({
      SEARCH_IDX_FILE: IDX23, SEARCH_IDX_META: META23,
      getRoots: () => [{ name: 'T', path: r23 }],
      toRel: toRel23, rootFor: rootFor23,
      searchCfgEffective: () => ({ scanLimit: 0, staleHours: 24 }),
      getSearchCfg: () => ({ engine: 'index', scanLimit: 0, staleHours: 24 }),
    });
    const s23 = createSearchService(d23); const st23 = s23.state;
    s23.startSearchScan();
    const done23 = await waitFor(() => st23.scan.done === true && st23.scan.running === false, 8000);
    const keys23 = [...st23.idx.keys()];
    ok(done23 && st23.scan.error === '', 'D-20: 含 junction 环与系统目录的根扫描正常完成, 无 error', JSON.stringify({ done: done23, err: st23.scan.error, keys: keys23 }));
    ok(st23.idx.has('t/$keep.txt'), 'D-20: $ 开头的普通文件保留进索引 (不再无条件跳过)', JSON.stringify(keys23));
    ok(st23.idx.has('t/$mydir/nested.txt'), 'D-20: $ 开头的普通目录及子文件保留进索引', JSON.stringify(keys23));
    ok(!keys23.some((k) => k.includes('$recycle.bin')), 'D-20: 系统目录 $Recycle.Bin 仍跳过 (子文件不索引)', JSON.stringify(keys23));
    ok(st23.idx.has('t/linkdir/real.mkv'), 'D-20: junction 目录被跟随并收录其内文件 (list 可达与索引一致)', JSON.stringify(keys23));
    ok(st23.idx.has('t/sub/real.mkv') && !keys23.some((k) => k.includes('/loop')), 'D-20: 指回初始根目录的 junction 被环检测跳过 (无 loop 前缀条目)', JSON.stringify(keys23));
    ok(keys23.length <= 20 && st23.scan.files <= 8, 'D-20: 环检测生效, 索引条目数有界', JSON.stringify({ n: keys23.length, files: st23.scan.files, keys: keys23 }));
  }
}

main().catch((e) => { fail++; console.log('XX  unexpected: ' + (e && e.stack || e)); }).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nsearchservice: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
});
