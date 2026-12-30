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
    taskRegistry: { getPlayWaiting: () => 0, getPlayActive: () => 0, beginPlayCommit: () => {}, endPlayCommit: () => {} },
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

/* T-20261230-06 (M-01 + M-02): convertPlayable 纯服务级夹具.
   用 fake runChild 捕获 args 与调用次数, fake hwEncoderPreflight 控制预检结果,
   fake ffmpegEncoderAvailable 控制 libx264 / 硬件编码器是否存在. */
const HW_ONE = [{ codec: 'h264_nvenc', label: 'NVIDIA NVENC', hw: 'cuda', opts: ['-preset', 'p4', '-rc', 'vbr'] }];
const AUDIO_ONE = (codec, channels) => [{ index: 0, codec, channel_layout: '', lang: 'und', title: '', def: true, bitRate: 0, channels }];
const TRACK_ENCODE = { video: 'ap4h', audio: 'ac-3', channels: 6, width: 1920, height: 1080, vprofile: '', subs: [], subCount: 0, audioCount: 1 };
const argPair = (args, k, v) => args.some((x, i) => x === k && args[i + 1] === v);
let convSeq = 0;
function convHarness(over) {
  const o = over || {};
  const calls = [];
  const deps = makeDeps({
    HW_ENCODERS: o.hwEncoders || HW_ONE,
    getThumbCfg: () => ({ transcoder: o.transcoder || 'auto', ffmpeg: '' }),
    ffmpegEncoderAvailable: (ff, codec) => (codec === 'libx264' ? o.hasX264 !== false : true),
    hwEncoderPreflight: async (ff, he) => (typeof o.preflight === 'function' ? o.preflight(he) : Boolean(o.preflight)),
    mediaTracks: () => o.tracks || TRACK_ENCODE,
    videoTrackOk: (v) => v === 'avc1',
    planTrim: async () => ({ need: 0, limit: 0, total: 0, freeable: 0 }),
    runChild: async (ff, args, label) => {
      calls.push({ ff, args, label });
      if (typeof o.runChild === 'function') return o.runChild({ ff, args, label, calls });
      const outFile = args[args.length - 1];
      fs.writeFileSync(outFile, 'converted');
      return '';
    },
    taskRegistry: { getPlayWaiting: () => 0, getPlayActive: () => 0, beginPlayCommit: () => {}, endPlayCommit: () => {} },
  });
  const svc = createPlayService(deps);
  const seq = ++convSeq;
  const shard = path.join(cacheRoot, 'play', 'conv' + seq);
  const out = path.join(shard, 'out' + seq + '.mp4');
  const abs = path.join(tmp, 'src' + seq + '.mkv');
  const st = { size: 1000 + seq, mtimeMs: 1700000000000 + seq };
  return {
    deps, calls, svc, out, abs, st,
    run: (audioIdx = 0, audios, force = false) => svc.convertPlayable('ffmpeg', abs, st, shard, out, null, { cancelled: '', abort: null }, audioIdx, audios || AUDIO_ONE('truehd', 6), force),
  };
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

  /* 8. T-20261230-06 M-01: 转码器档位与硬件预检 (fake runChild + fake hwEncoderPreflight) */
  {
    const h = convHarness({ transcoder: 'hardware', hasX264: true, preflight: async () => false });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    ok(err && /硬件编码/.test(err.message) && /只用硬件/.test(err.message), 'M-01a hardware + 预检全失败: 抛明确错误 (硬件不可用/只用硬件)', err && err.message);
    ok(h.calls.length === 0, 'M-01a 预检全失败不启动 ffmpeg (runChild 0 次)', h.calls.length);
    ok(!h.calls.some((c) => c.args.includes('libx264')), 'M-01a 无 libx264 调用');
  }
  {
    const h = convHarness({ transcoder: 'auto', hasX264: true, preflight: async () => false });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    ok(!err, 'M-01b auto + 预检全失败: 不抛错, 回退软件', err && err.message);
    ok(h.calls.length === 1 && h.calls[0].args.includes('libx264'), 'M-01b auto 回退 x264 并调用 runChild', JSON.stringify(h.calls.map((c) => c.label)));
    ok(h.svc.getLastTranscode().engine === 'software', 'M-01b auto 回退后 lastTranscode.engine=software', h.svc.getLastTranscode().engine);
  }
  {
    const h = convHarness({ transcoder: 'hardware', hasX264: true, preflight: async () => true });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    ok(!err, 'M-01c hardware + 预检成功: 正常完成', err && err.message);
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(h.calls.length === 1 && argPair(a, '-c:v', 'h264_nvenc') && !a.includes('libx264'), 'M-01c 使用硬件编码器 args (无 libx264)', JSON.stringify(a));
    ok(argPair(a, '-hwaccel', 'cuda') && a.indexOf('-hwaccel') < a.indexOf('-i'), 'M-01c -hwaccel cuda 插在 -i 之前');
    ok(h.svc.getLastTranscode().engine === 'hardware' && h.svc.getLastTranscode().hw === 'NVIDIA NVENC', 'M-01c lastTranscode 记 hardware/NVENC', JSON.stringify(h.svc.getLastTranscode()));
  }
  {
    const onlyAudio = { video: 'avc1', audio: 'truehd', channels: 6, width: 1920, height: 1080, vprofile: '', subs: [], subCount: 0, audioCount: 1 };
    const h = convHarness({ transcoder: 'hardware', hasX264: true, preflight: async () => false, tracks: onlyAudio });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(!err, 'M-01d 仅音频坏 (needEncode=false) + hardware: 不抛错', err && err.message);
    ok(h.calls.length === 1 && argPair(a, '-c:v', 'copy') && !a.includes('libx264') && a.includes('aac'), 'M-01d hardware 下仍完成音轨转码 (-c:v copy + AAC, 无 libx264)', JSON.stringify(a));
  }
  {
    const h = convHarness({ transcoder: 'hardware', hasX264: true, preflight: async () => true, runChild: async () => {
      throw new Error('Device setup failed');
    } });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    ok(err && /硬件编码/.test(err.message) && /只用硬件/.test(err.message), 'M-01e hardware 运行时硬编失败: 抛明确错误', err && err.message);
    ok(h.calls.length === 1 && !h.calls.some((c) => c.args.includes('libx264')), 'M-01e 运行时失败不回落 x264 (只调用 1 次硬编)', h.calls.length);
  }
  {
    const h = convHarness({ transcoder: 'auto', hasX264: true, preflight: async () => true, runChild: async ({ args, calls }) => {
      if (calls.length === 1) throw new Error('Device setup failed');
      fs.writeFileSync(args[args.length - 1], 'converted');
      return '';
    } });
    let err = null;
    try { await h.run(); } catch (e) { err = e; }
    ok(!err && h.calls.length === 2 && h.calls[1].args.includes('libx264'), 'M-01f auto 运行时硬编失败: 回退 x264 (第 2 次调用)', err && err.message);
  }

  /* 9. T-20261230-06 M-02: 选中音轨的声道数决定 -ac 与码率 */
  {
    const audios = [
      { index: 0, codec: 'ac-3', channel_layout: '', lang: 'eng', title: '', def: true, bitRate: 0, channels: 2 },
      { index: 1, codec: 'truehd', channel_layout: '', lang: 'jpn', title: '', def: false, bitRate: 0, channels: 6 },
    ];
    const nativeVideo = { video: 'avc1', audio: 'ac-3', channels: 2, width: 1920, height: 1080, vprofile: '', subs: [], subCount: 0, audioCount: 2 };
    const h = convHarness({ transcoder: 'software', tracks: nativeVideo, audios });
    let err = null;
    try { await h.run(1, audios); } catch (e) { err = e; }
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(!err, 'M-02a 选中第 2 条 6 声道音轨: 正常完成', err && err.message);
    ok(argPair(a, '-map', '0:a:1?'), 'M-02a 按选中音轨 -map 0:a:1?', JSON.stringify(a));
    ok(argPair(a, '-ac', '6'), 'M-02a channels=6 生成 -ac 6', JSON.stringify(a));
    ok(a.includes('640k'), 'M-02a channels=6 生成 640k');
    ok(!argPair(a, '-ac', '2'), 'M-02a channels=6 不再 -ac 2');
  }
  {
    const h = convHarness({ transcoder: 'software' });
    let err = null;
    try { await h.run(0, AUDIO_ONE('truehd', 2)); } catch (e) { err = e; }
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(!err && argPair(a, '-ac', '2') && a.includes('192k') && !a.includes('640k'), 'M-02b channels=2 -> 192k / -ac 2', JSON.stringify(a));
  }
  {
    const h = convHarness({ transcoder: 'software' });
    let err = null;
    try { await h.run(0, AUDIO_ONE('truehd', 0)); } catch (e) { err = e; }
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(!err && argPair(a, '-ac', '2') && a.includes('192k') && !a.includes('640k'), 'M-02c channels 未知(0) -> 192k / -ac 2 (现有行为)', JSON.stringify(a));
  }
  {
    const h = convHarness({ transcoder: 'software' });
    let err = null;
    try { await h.run(0, AUDIO_ONE('truehd', 8)); } catch (e) { err = e; }
    const a = (h.calls[0] && h.calls[0].args) || [];
    ok(!err && argPair(a, '-ac', '6') && a.includes('640k'), 'M-02d channels=8 -> 640k / -ac 6 (7.1 降到 5.1)', JSON.stringify(a));
  }

  /* 10. T-20261230-16 (M-08): 流不匹配失败的服务层自愈 (阻塞与状态查询共用) */
  {
    const abs8 = path.join(tmp, 'heal8.mkv');
    fs.writeFileSync(abs8, 'x');
    const st8 = { size: 1, mtimeMs: 1700000000000 };
    const mk8 = (errMsg) => {
      let subF = 0, audF = 0, argsSeen = null, runCount = 0;
      const deps = makeDeps({
        ffmpegPath: () => 'ffmpeg', ffmpegEncoderAvailable: () => true,
        getThumbCfg: () => ({ transcoder: 'software', ffmpeg: '' }),
        probeAudioInfo: async () => [{ index: 0, codec: 'truehd', channels: 6 }],
        mediaTracks: () => ({ video: 'avc1', audio: 'truehd', channels: 6, width: 1920, height: 1080, audioCount: 1, vprofile: '', subs: [], subCount: 0 }),
        runChild: async () => { runCount++; throw new Error(errMsg); },
        forgetSubInfo: (a, s) => { subF++; argsSeen = [a, s]; },
        forgetAudioInfo: (a, s) => { audF++; },
      });
      return { svc: createPlayService(deps), deps, forgot: () => [subF, audF, argsSeen, runCount] };
    };
    let h8 = mk8("Stream map '0:a:0' matches no streams");
    let e8 = null;
    try { await h8.svc.ensurePlayable(abs8, st8, { key: 'heal8-key', audioIdx: 0, force: false }); } catch (e) { e8 = e; }
    const f8 = h8.forgot();
    ok(e8 && /没有产出能播的文件/.test(e8.message), 'M-08 ensurePlayable: 全档失败仍向上抛出错误', e8 && e8.message);
    ok(f8[0] === 1 && f8[1] === 1 && f8[2] && f8[2][0] === abs8 && f8[2][1] === st8 && f8[3] >= 1, 'M-08 ensurePlayable: 档位报 matches no streams 由服务层清字幕/音轨探测缓存 (一次转换只清一次)', JSON.stringify({ subF: f8[0], audF: f8[1], runs: f8[3] }));
    h8 = mk8('does not contain any stream');
    try { await h8.svc.ensurePlayable(abs8, st8, { key: 'heal8-key2', audioIdx: 0, force: false }); } catch (_) {}
    ok(h8.forgot()[0] === 1 && h8.forgot()[1] === 1, 'M-08 ensurePlayable: does not contain any stream 同样触发两个 forget');
    h8 = mk8('boom disk full');
    try { await h8.svc.ensurePlayable(abs8, st8, { key: 'heal8-key3', audioIdx: 0, force: false }); } catch (_) {}
    ok(h8.forgot()[0] === 0 && h8.forgot()[1] === 0, 'M-08 ensurePlayable: 一般错误不清探测缓存');
    /* 状态查询命中旧失败记录 (job.error 含流不匹配) 时也触发自愈 */
    h8 = mk8('noop');
    const tk8 = h8.svc.playTarget(abs8, st8, 0, false).key;
    h8.deps.playJobs.set(tk8, { startedAt: Date.now(), lastSeen: Date.now(), error: 'Stream map matches no streams', failedAt: Date.now(), cancelled: '', rel: 'heal8.mkv', abs: abs8, audioIdx: 0, force: false, owner: '', kind: 'remux' });
    const ps8 = h8.svc.playStatus(abs8, st8, 0, { start: false });
    ok(ps8.error && /matches no streams/.test(ps8.error) && h8.forgot()[0] === 1 && h8.forgot()[1] === 1, 'M-08 playStatus: 读取失败记录时自愈 (清字幕/音轨缓存)', JSON.stringify({ err: ps8.error, f: h8.forgot().slice(0, 2) }));
    ok(h8.svc.healStaleProbes(abs8, st8, 'other') === false && h8.svc.healStaleProbes(abs8, st8, 'matches no streams') === true, 'M-08 healStaleProbes 导出: 仅流不匹配消息返回 true');
  }

  /* 11. T-20261230-25 (M-15): play-owner owns 允许双方空串 (无 cid 的默认客户端归属自己) */
  {
    const po = require(path.join(ROOT, 'src', 'play-owner.js'));
    ok(po.owns('', '') === true && po.owns(null, undefined) === true, 'M-15 owns: 双方空串/null 视为同一默认客户端 true');
    ok(po.owns('', JSON.stringify(['0123456789abcdef0123456789abcdef', ''])) === false && po.owns(JSON.stringify(['0123456789abcdef0123456789abcdef', '']), '') === false, 'M-15 owns: 一方空串另一方非空仍 false');
    ok(po.owns('a', 'a') === true && po.owns('a', 'b') === false, 'M-15 owns: 非空相等语义不变');
    ok(po.ownerKey(null, '') === '' && po.ownerKey('alice', 'bad') === '' && /^\["0123456789abcdef0123456789abcdef",""\]$/.test(po.ownerKey(null, '0123456789ABCDEF0123456789abcdef')), 'M-15 ownerKey: 无效/缺失 cid 返回空串, 合法 cid 规范化小写');
  }
}

main().catch((e) => { fail++; console.log('XX  unexpected: ' + (e && e.stack || e)); }).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nplayservice: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
});
