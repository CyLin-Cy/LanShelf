/* Q-06 C1 (T-20261218-12): play-service direct module boundary tests.
   Requires src/play-service.js directly (no server.js boot), injects stub ports, and checks:
   module boundary (no require/process.env/server import), playFingerprint/playTarget key parity,
   playCacheHit/touchPlayCache, playReason/playPlan classification, makePlayProgress parsing,
   playStatus read-only paths (cache hit, no ffmpeg, cancelled job), ensurePlayable 501.
   Usage: node test/playservice.mjs */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const MOD_PATH = path.join(ROOT, 'src', 'play-service.js');
const srcText = fs.readFileSync(MOD_PATH, 'utf8');
const mod = require(MOD_PATH);
const { createPlayService } = mod;

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, 'got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-playsvc-'));
const cacheRoot = path.join(tmp, 'cache');

function makeDeps(over) {
  const logs = [];
  const deps = {
    crypto, fs, fsp, path,
    cacheDir: () => cacheRoot,
    PLAY_CACHE_SUB: 'play',
    HW_ENCODERS: [],
    aacFastCoderAvailable: () => false,
    effectiveCapLimit: () => 0,
    ffmpegEncoderAvailable: () => false,
    getThumbCfg: () => ({ transcoder: 'auto', ffmpeg: '' }),
    hwEncoderPreflight: async () => ({ ok: false }),
    hwProbeKey: () => 'k',
    log: (...a) => logs.push(a.map(String).join(' ')),
    notePlayDone: () => {},
    planTrim: () => ({ ok: true }),
    playAdmissionError: (g) => Object.assign(new Error('admit'), { gate: g }),
    probeDurationSec: async () => 0,
    resolutionBucket: () => '1080p',
    rmRetry: async () => true,
    runChild: async () => '',
    taskRegistry: { getPlayWaiting: () => 0, getPlayActive: () => 0 },
    trimPlayCache: () => ({ ok: true }),
    MP4_NATIVE_AUDIO: new Set(['mp4a', 'ac-3', 'ec-3', 'opus', 'flac']),
    mediaTracks: () => ({}),
    outPlayable: () => true,
    videoTrackOk: () => true,
    admitPlay: async () => ({ ok: true }),
    ffmpegPath: () => '',
    probeAudioInfo: async () => [],
    PLAY_CONCURRENCY: 1,
    PLAY_JOB_TTL_MS: 1000,
    PLAY_ERR_TTL_MS: 1000,
    toRel: (p) => p,
    AUDIO_LABELS: { mp4a: 'AAC', truehd: 'TrueHD' },
    BITMAP_SUBS: new Set(['hdmv_pgs_subtitle']),
    VIDEO_LABELS: { avc1: 'H.264' },
    badAvcProfile: () => false,
    isNativeVideoExt: (n) => /\.(mp4|m4v|webm)$/i.test(n),
    rawPlayable: () => false,
    inFlight: new Map(), playProg: new Map(), playAbort: new Map(),
    withPlaySlot: (fn) => fn(),
    playQueueInfo: () => ({ waiting: false }),
    playJobs: new Map(), playLoss: new Map(), runningBlocking: () => null,
    findPlayJob: () => null, cancelPlayJob: () => false,
    fmtBytes: (n) => String(n) + 'B',
    logs,
  };
  return Object.assign(deps, over || {});
}

async function main() {
  /* 1. module boundary */
  ok(!/require\s*\(/.test(srcText), 'play-service.js 不 require 任何模块 (包括 server.js)');
  ok(!/process\.env/.test(srcText), 'play-service.js 不读取 process.env');
  ok(!/require\(['"]\.\.\/server/.test(srcText), 'play-service.js 不依赖 server.js');
  eq(Object.keys(mod).sort(), ['createPlayService'], 'module 只导出 createPlayService');
  const svc0 = createPlayService(makeDeps());
  eq(svc0.getLastTranscode(), { engine: '', stage: '', label: '', hw: '', at: 0 }, 'lastTranscode 初始值形状');

  /* 2. playFingerprint: head+tail sha1 slice 16, cache by abs|size|mtime, nofp on missing */
  const big = path.join(tmp, 'big.bin');
  const head = crypto.randomBytes(65536);
  const mid = crypto.randomBytes(70000);
  const tail = crypto.randomBytes(65536);
  fs.writeFileSync(big, Buffer.concat([head, mid, tail]));
  const st = fs.statSync(big);
  const wantFp = crypto.createHash('sha1').update(head).update(tail).digest('hex').slice(0, 16);
  const svc = createPlayService(makeDeps());
  ok(svc.playFingerprint(big, st) === wantFp, 'playFingerprint = sha1(头64KB+尾64KB) 前 16 位', svc.playFingerprint(big, st));
  const before = svc.playFingerprint(big, st);
  fs.writeFileSync(big, Buffer.concat([tail, mid, head]));
  ok(svc.playFingerprint(big, st) === before, '同一 abs|size|mtime 命中 fpCache (不再读盘)');
  ok(svc.playFingerprint(path.join(tmp, 'missing.bin'), { size: 10, mtimeMs: 1 }) === 'nofp', '读不到的文件返回 nofp');

  /* 3. playTarget key parity */
  const kf = path.join(tmp, 'keyfile.bin');
  fs.writeFileSync(kf, Buffer.concat([head, mid, tail]));
  const ks = fs.statSync(kf);
  const stT = { size: ks.size, mtimeMs: ks.mtimeMs };
  const fpT = svc.playFingerprint(kf, stT);
  const wantKey = crypto.createHash('sha1').update('play|' + stT.size + '|' + Math.round(stT.mtimeMs) + '|a1|v5|' + fpT).digest('hex');
  const t = svc.playTarget(kf, stT, 1, false);
  ok(t.key === wantKey, 'playTarget 普通键 = sha1(play|size|mtime|aN|v5|fp)', t.key);
  ok(t.shard === path.join(cacheRoot, 'play', wantKey.slice(0, 2)) && t.out === path.join(t.shard, wantKey + '.mp4'), 'playTarget 产物路径 = cacheDir/play/前两位/key.mp4');
  eq([t.audioIdx, t.force, t.candidates.length], [1, false, 1], 'playTarget audioIdx/force/candidates 形状');
  const tf = svc.playTarget(kf, stT, 1, true);
  const wantF = crypto.createHash('sha1').update('play|' + stT.size + '|' + Math.round(stT.mtimeMs) + '|a1|v5|' + fpT + '|f1').digest('hex');
  ok(tf.key === wantF && tf.key !== t.key && tf.force === true, 'force 走独立键 (|f1), 不复用普通键');
  ok(svc.playTarget(kf, stT, -3, false).audioIdx === 0, 'audioIdx 负数归 0');

  /* 4. playCacheHit / touchPlayCache */
  fs.mkdirSync(t.shard, { recursive: true });
  fs.writeFileSync(t.out, 'converted');
  ok(svc.playCacheHit(t) === t.out, 'playCacheHit 命中非空产物');
  const emptyFile = path.join(tmp, 'empty.mp4');
  fs.writeFileSync(emptyFile, '');
  ok(svc.playCacheHit({ candidates: [emptyFile, t.out] }) === t.out, 'playCacheHit 跳过 0 字节候选');
  ok(svc.playCacheHit({ candidates: [emptyFile, path.join(tmp, 'nope.mp4')] }) === null, 'playCacheHit 全未命中返回 null');
  const utimesCalls = [];
  const svcU = createPlayService(makeDeps({ fsp: { utimes: async (p) => { utimesCalls.push(p); } } }));
  svcU.touchPlayCache(t.out);
  svcU.touchPlayCache(null);
  eq(utimesCalls, [t.out], 'touchPlayCache 只对非空路径调 utimes (null 忽略)');

  /* 5. playReason / playPlan classification */
  const mkTracks = (video, audio, vprofile, subs) => () => ({ video, audio, channels: 2, vprofile: vprofile || '', subCount: (subs || []).length, subs: subs || [] });
  const svcR = createPlayService(makeDeps({ mediaTracks: mkTracks('avc1', 'truehd', 'High', ['hdmv_pgs_subtitle', 'subrip']) }));
  const r1 = svcR.playReason('/m/a.mkv', { size: 1, mtimeMs: 1 });
  eq([r1.containerBad, r1.audioBad, r1.videoBad, r1.audioLabel, r1.videoLabel], [true, true, false, 'TrueHD', 'H.264'], 'playReason MKV+TrueHD: containerBad/audioBad/标签');
  eq(r1.audios.map((x) => x.copy), [false], 'playReason audios.copy=false (TrueHD 不在浏览器白名单)');
  eq(r1.subs.map((x) => x.image), [true, false], 'playReason 字幕 image: PGS 图片字幕为 true, subrip 为 false');
  const svcR2 = createPlayService(makeDeps({ mediaTracks: mkTracks('avc1', 'mp4a', '', []) }));
  const r2 = svcR2.playReason('/m/a.mp4', { size: 1, mtimeMs: 1 });
  eq([r2.containerBad, r2.audioBad, r2.videoBad, r2.audios[0].copy], [false, false, false, true], 'playReason 原生 MP4+AAC: 全部可直出, copy=true');
  const svcR3 = createPlayService(makeDeps({ mediaTracks: mkTracks('', '', '', []) }));
  const r3 = svcR3.playReason('/m/a.mkv', { size: 1, mtimeMs: 1 });
  eq([r3.audio, r3.video, r3.audioLabel, r3.videoLabel, r3.audios.length], [null, null, '', '', 0], 'playReason 读不出编码: 不伪造标签');

  const plan = (video, audio, native) => {
    const s = createPlayService(makeDeps({
      mediaTracks: mkTracks(video, audio, '', []),
      rawPlayable: () => native,
      videoTrackOk: (v) => v === 'avc1',
    }));
    return s.playPlan('/m/a.mkv', { size: 1, mtimeMs: 1 });
  };
  eq(plan('avc1', 'mp4a', true), { code: 'direct', lossy: false, lossKind: '' }, 'playPlan 直出: direct 无损');
  eq(plan('avc1', 'mp4a', false), { code: 'remux', lossy: false, lossKind: '' }, 'playPlan 只换容器: remux 无损');
  eq(plan('avc1', 'truehd', false), { code: 'audio', lossy: true, lossKind: 'audio' }, 'playPlan 只换音轨: audio 音频有损');
  eq(plan('ap4h', 'mp4a', false), { code: 'video', lossy: true, lossKind: 'video' }, 'playPlan 视频重编码: video 视频有损');
  eq(plan('ap4h', 'truehd', false), { code: 'av', lossy: true, lossKind: 'both' }, 'playPlan 两路都要换: av 两路有损');
  eq(plan('', '', false), { code: 'unknown', lossy: false, lossKind: '' }, 'playPlan 读不出编码: unknown 先按无损');

  /* 6. makePlayProgress */
  const ticks = [];
  const prog = svc.makePlayProgress(10, 1, (p) => ticks.push(p), ['', 'audio', 'video']);
  prog.push(Buffer.from('speed=2.5x\nout_time_us=5000000\nprogress=continue\n'));
  prog.push(Buffer.from('progress=end\n'));
  ok(ticks.length === 2, 'makePlayProgress 两次 tick (中间 + end)', JSON.stringify(ticks));
  eq([ticks[0].tier, ticks[0].stage, ticks[0].pct, ticks[0].speed], [1, 'audio', 50, '2.5x'], 'makePlayProgress 百分比=out_time_us/时长, stage 取档位表');
  eq([ticks[1].pct, ticks[1].speed], [100, '2.5x'], 'makePlayProgress progress=end 强制 100');

  /* 7. playStatus read-only paths + ensurePlayable 501 */
  const sA = path.join(tmp, 'statusA.mkv');
  const stA = { size: 1000, mtimeMs: 777 };
  const svcS = createPlayService(makeDeps());
  const tA = svcS.playTarget(sA, stA, 0, false);
  fs.mkdirSync(tA.shard, { recursive: true });
  fs.writeFileSync(tA.out, 'x');
  const deps2 = makeDeps();
  const svcS2 = createPlayService(deps2);
  const tA2 = svcS2.playTarget(sA, stA, 0, false);
  deps2.playLoss.set(tA2.out, { tier: 1, stage: 'audio', lossy: true, lossKind: 'audio' });
  const pA = svcS2.playStatus(sA, stA, 0, { start: false });
  eq([pA.ready, pA.converting, pA.tier, pA.lossKind, pA.lossy], [true, false, 1, 'audio', true], 'playStatus 缓存命中: ready=true + playLoss 档位回填');
  const svcS3 = createPlayService(makeDeps());
  const pA3 = svcS3.playStatus(sA, stA, 0, { start: false });
  eq(Object.keys(pA3).sort(), ['converting', 'ready'], 'playStatus 缓存命中且无 playLoss: 只回 ready/converting');
  const pNo = svcS3.playStatus(path.join(tmp, 'statusB.mkv'), { size: 9, mtimeMs: 9 }, 0, { start: false });
  eq(pNo, { ready: false, converting: false, error: '需要 ffmpeg 才能把这种容器转成可播放的 MP4' }, 'playStatus 无 ffmpeg: 如实回 error, 不起任务');
  let thrown = null;
  try { await svcS3.ensurePlayable(path.join(tmp, 'statusB.mkv'), { size: 9, mtimeMs: 9 }); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 501 && /需要 ffmpeg/.test(thrown.message), 'ensurePlayable 无 ffmpeg: 抛 status 501', thrown && thrown.message);

  const sC = path.join(tmp, 'statusC.mkv');
  const stC = { size: 2000, mtimeMs: 888 };
  const depsJ = makeDeps({ ffmpegPath: () => 'ffmpeg' });
  const svcJ = createPlayService(depsJ);
  const tC = svcJ.playTarget(sC, stC, 0, false);
  depsJ.playJobs.set(tC.key, { cancelled: '你在网页取消了这次的转码', cancelFrom: 'page' });
  const pC = svcJ.playStatus(sC, stC, 0, { start: false });
  eq([pC.ready, pC.converting, pC.cancelled, pC.cancelledFrom, pC.error], [false, false, true, 'page', '你在网页取消了这次的转码'], 'playStatus 取消记录: 普通轮询回 cancelled (不重开)');
  ok(depsJ.playJobs.has(tC.key), 'playStatus 取消记录在普通轮询后保留 (不删表)');
  const pC2 = svcJ.playStatus(sC, stC, 0, { start: false, retry: true });
  eq(pC2, { ready: false, converting: false }, 'playStatus 显式 retry + 只读档: 删取消记录但不启动任务');
  ok(!depsJ.playJobs.has(tC.key), 'playStatus retry 后取消记录已删除');
  const pC3 = svcJ.playStatus(sC, stC, 0, { start: false });
  eq(pC3, { ready: false, converting: false }, 'playStatus 只读档无任务: 照实回没在转, 不产生新任务');
  eq(depsJ.playJobs.size, 0, 'playStatus 只读档不登记新任务');
}

main().catch((e) => { fail++; console.log('XX  unexpected: ' + (e && e.stack || e)); }).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nplayservice: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
});
