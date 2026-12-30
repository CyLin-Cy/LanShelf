/* Q-06 C2 (T-20261218-12): subtitle-service direct module boundary tests.
   Requires src/subtitle-service.js directly (no server.js boot) with injected stub ports and checks:
   module boundary, pure converters, extSubCachePaths, readSubCache validation, assToVtt,
   extractExtSubtitle single-flight (.srt JS path and .ass ffmpeg path), extractSubtitle
   single-flight / per-waiter cancel / atomic publish via real attachSubtitleWaiter, subToVtt.
   Usage: node test/subtitleservice.mjs */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const MOD_PATH = path.join(ROOT, 'src', 'subtitle-service.js');
const srcText = fs.readFileSync(MOD_PATH, 'utf8');
const { createSubtitleService } = require(MOD_PATH);
const { attachSubtitleWaiter } = require(path.join(ROOT, 'src', 'subtitle-job-waiters.js'));

let pass = 0, fail = 0;
const ok = (c, label, extra) => {
  if (c) { pass++; console.log('  OK  ' + label); }
  else { fail++; console.log('  XX  ' + label + '  -> ' + String(extra === undefined ? '' : extra).slice(0, 420)); }
};
const eq = (a, b, label) => ok(JSON.stringify(a) === JSON.stringify(b), label, 'got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanshelf-subsvc-'));
const cacheRoot = path.join(tmp, 'cache');
const subsDir = path.join(cacheRoot, 'subs');
fs.mkdirSync(subsDir, { recursive: true });

const TEXT_SUBS = new Set(['text', 's_text/utf8', 's_text/ascii', 's_text/ssa', 's_text/ass', 's_text/usf', 's_text/webvtt', 'subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'tx3g', 'sami']);
const BITMAP_SUBS = new Set(['s_hdmv/pgs', 's_vobsub', 's_dvd_subtitle', 'dvd_subtitle', 'hdmv_pgs_subtitle', 'pgssub']);
const normalizePathKey = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const subCacheDir = () => subsDir;
const subCachePaths = (abs, st, track, codec) => {
  const h = crypto.createHash('sha1').update(`${abs}|${st.size}|${Math.round(st.mtimeMs)}|${track}|${codec || ''}`).digest('hex').slice(0, 16);
  const stem = path.basename(abs, path.extname(abs)).replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').slice(0, 40);
  const base = path.join(subsDir, `${stem || 'sub'}.${track}.${h}`);
  return { vtt: base + '.vtt', meta: base + '.json' };
};
const writeFileAtomic = (file, body) => {
  const t = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2);
  fs.writeFileSync(t, body, 'utf8');
  fs.renameSync(t, file);
};

function makeDeps(over) {
  const logs = [];
  const deps = {
    crypto, fs, fsp, path, normalizePathKey, subCacheDir, subCachePaths,
    ffmpegPath: () => 'ffmpeg',
    runChild: async () => '',
    log: (...a) => logs.push(a.map(String).join(' ')),
    fmtBytes: (n) => n + 'B',
    writeFileAtomic,
    assTmpPaths: new Set(),
    subJobs: new Map(),
    attachSubtitleWaiter,
    TEXT_SUBS, BITMAP_SUBS,
    evictOldest: (map, n) => { while (map.size > n) map.delete(map.keys().next().value); },
    resolvePath: () => null,
    kindOf: (abs) => ['.mp4', '.mkv'].includes(path.extname(abs).toLowerCase()) ? 'video' : 'file',
    logs,
  };
  return Object.assign(deps, over || {});
}

async function main() {
  /* 1. module boundary */
  ok(!/require\s*\(/.test(srcText), 'subtitle-service.js 不 require 任何模块 (包括 server.js)');
  ok(!/process\.env/.test(srcText), 'subtitle-service.js 不读取 process.env');
  ok(!/require\(['"]\.\.\/server/.test(srcText), 'subtitle-service.js 不依赖 server.js');
  eq(Object.keys(require(MOD_PATH)).sort(), ['createSubtitleService'], 'module 只导出 createSubtitleService');

  const d0 = makeDeps();
  const svc = createSubtitleService(d0);
  eq(svc.extSubJobsSize(), 0, 'extSubJobsSize 初始为 0');

  /* 2. pure converters through the service */
  ok(svc.srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\n甲\r\n') === 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n甲\n', 'srtToVtt: BOM/CRLF/序号 -> 标准 VTT');
  ok(/00:01:23\.400 --> 00:01:24\.000/.test(svc.srtToVtt('00:01:23,4 --> 00:01:24,0\n甲\n')), 'srtToVtt: 毫秒补 3 位');
  ok(svc.srtToVtt('不是字幕\n') === 'WEBVTT\n', 'srtToVtt: 无时间轴只回 WEBVTT 头');
  ok(svc.vttNormalize('\ufeffWEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.000\r\n甲\r\n') === 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n甲\n', 'vttNormalize: 剥掉旧头重拼');
  ok(svc.isStrictUtf8(Buffer.from('中文')) === true && svc.isStrictUtf8(Buffer.from([0xc4, 0xe3, 0xba, 0xc3])) === false, 'isStrictUtf8: UTF-8 true / GBK false');
  ok(svc.langTag('chi') === 'zh' && svc.langTag('eng') === 'en' && svc.langTag('und') === 'und', 'langTag: chi->zh eng->en und->und');
  ok(svc.safeStem('电 影/第:1*集?"<>|', 40) === '电_影_第_1_集_' || !/[<>:"|?*/\\]/.test(svc.safeStem('电 影/第:1*集?"<>|', 40)), 'safeStem: 非法字符替换', svc.safeStem('电 影/第:1*集?"<>|', 40));

  /* 3. extSubCachePaths */
  const VS = { size: 1, mtimeMs: 100 }, SS = { size: 2, mtimeMs: 200 };
  const sp1 = svc.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.srt', SS, 'C:\\subs');
  const sp2 = svc.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.vtt', SS, 'C:\\subs');
  ok(sp1.vtt !== sp2.vtt, 'extSubCachePaths: 扩展名进 hash');
  ok(/^C:\\subs\\v\.v\.zh\.ext-[0-9a-f]{8}\.vtt$/.test(sp1.vtt) && sp1.meta === sp1.vtt.replace(/\.vtt$/, '.json'), 'extSubCachePaths: 命名与 meta 成对', sp1.vtt);
  ok(svc.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.srt', { size: 3, mtimeMs: 300 }, 'C:\\subs').vtt !== sp1.vtt, 'extSubCachePaths: 字幕变化 -> 新路径');

  /* 4. subToVtt */
  eq(svc.subToVtt('hdmv_pgs_subtitle'), { ok: false, why: 'image' }, 'subToVtt: 图片字幕拒绝 why=image');
  eq(svc.subToVtt('subrip'), { ok: true, why: '' }, 'subToVtt: 文本字幕 ok');
  eq([svc.subToVtt('').ok, svc.subToVtt(null).ok, svc.subToVtt('weird').ok], [true, true, true], 'subToVtt: 未知/空按可试');

  /* 5. readTextSmart encodings */
  const utf8File = path.join(tmp, 'u8.srt');
  fs.writeFileSync(utf8File, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n你好\n', 'utf8')]));
  const t8 = await svc.readTextSmart(utf8File);
  ok(!t8.startsWith('\ufeff') && t8.includes('你好'), 'readTextSmart: UTF-8 BOM 剥掉并解码中文');
  const u16File = path.join(tmp, 'u16.srt');
  fs.writeFileSync(u16File, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n字幕\n', 'utf16le')]));
  ok((await svc.readTextSmart(u16File)).includes('字幕'), 'readTextSmart: UTF-16LE BOM');
  const gbkFile = path.join(tmp, 'gbk.srt');
  fs.writeFileSync(gbkFile, Buffer.from([0xc4, 0xe3, 0xba, 0xc3]));
  ok((await svc.readTextSmart(gbkFile)) === '你好', 'readTextSmart: GBK/GB18030 回退', await svc.readTextSmart(gbkFile));

  /* 6. extractExtSubtitle: .srt in JS (single-flight) */
  const vAbs = path.join(tmp, 'movie.mkv');
  const srt = path.join(tmp, 'movie.zh.srt');
  fs.writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,000\n你好\n', 'utf8');
  const vSt = { size: 1000, mtimeMs: 5000 }, sSt = fs.statSync(srt);
  const dE = makeDeps();
  const sE = createSubtitleService(dE);
  const cpS = sE.extSubCachePaths(vAbs, vSt, srt, sSt);
  const [er1, er2] = await Promise.all([
    sE.extractExtSubtitle(vAbs, vSt, srt, sSt, 'movie.zh.srt'),
    sE.extractExtSubtitle(vAbs, vSt, srt, sSt, 'movie.zh.srt'),
  ]);
  eq([er1.ready, er1.cached, er1.kind, er2.ready, er2.cached], [true, false, 'srt', true, false], 'extractExtSubtitle(.srt): 并发两次共享一个 job, 都 ready/cached=false');
  ok(fs.existsSync(cpS.vtt) && fs.readFileSync(cpS.vtt, 'utf8') === 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n你好\n', 'extractExtSubtitle(.srt): 产出标准 VTT 落盘');
  const metaS = JSON.parse(fs.readFileSync(cpS.meta, 'utf8'));
  eq([metaS.vtt, metaS.bytes, metaS.source, metaS.kind, metaS.external], [cpS.vtt, Buffer.byteLength(fs.readFileSync(cpS.vtt)), 'movie.zh.srt', 'srt', true], 'extractExtSubtitle(.srt): meta 字段正确');
  ok(dE.logs.filter((l) => l.includes('外挂字幕已抽出')).length === 1, 'extractExtSubtitle(.srt): 只转一次 (日志 1 条)', JSON.stringify(dE.logs));
  ok(sE.extSubJobsSize() === 0, 'extractExtSubtitle: 完成后 extSubJobs 清理');
  const er3 = await sE.extractExtSubtitle(vAbs, vSt, srt, sSt, 'movie.zh.srt');
  eq([er3.ready, er3.cached, er3.bytes === metaS.bytes], [true, true, true], 'extractExtSubtitle(.srt): 第二次命中缓存 cached=true');
  const vttOut = svc.readSubCache(cpS.meta);
  eq([vttOut.file, vttOut.bytes, vttOut.external, vttOut.codec], [cpS.vtt, metaS.bytes, true, ''], 'readSubCache: 命中返回 file/bytes/external/codec');

  /* 7. extractExtSubtitle: .vtt normalize and missing timeline */
  const vttSrc = path.join(tmp, 'movie.zh.vtt');
  fs.writeFileSync(vttSrc, '\ufeffWEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.000\r\n字幕VTT\r\n', 'utf8');
  const rv = await sE.extractExtSubtitle(vAbs, vSt, vttSrc, fs.statSync(vttSrc), 'movie.zh.vtt');
  ok(rv.ready && rv.kind === 'vtt' && fs.readFileSync(sE.extSubCachePaths(vAbs, vSt, vttSrc, fs.statSync(vttSrc)).vtt, 'utf8').startsWith('WEBVTT\n\n00:00:01.000 --> 00:00:02.000'), 'extractExtSubtitle(.vtt): 走 vttNormalize');
  const badSrt = path.join(tmp, 'bad.srt');
  fs.writeFileSync(badSrt, '这不是字幕\n没有任何时间轴\n', 'utf8');
  const rb = await sE.extractExtSubtitle(vAbs, vSt, badSrt, fs.statSync(badSrt), 'bad.srt');
  eq([rb.ready, rb.message], [false, '这个字幕文件里没有找到任何时间轴'], 'extractExtSubtitle: 无时间轴 -> ready:false + 文案');
  ok(!fs.existsSync(sE.extSubCachePaths(vAbs, vSt, badSrt, fs.statSync(badSrt)).vtt), 'extractExtSubtitle: 失败不落正式 .vtt');

  /* 8. extractExtSubtitle: .ass through ffmpeg (runChild stub) */
  const assFile = path.join(tmp, 'movie.zh.ass');
  fs.writeFileSync(assFile, '[Script Info]\nScriptType: v4.00+\n', 'utf8');
  const ffCalls = [];
  const dA = makeDeps({
    runChild: async (cmd, args, label, timeoutMs, hooks) => {
      ffCalls.push({ cmd, args: args.slice(), label, timeoutMs });
      const tmpOut = args[args.length - 1];
      fs.writeFileSync(tmpOut, 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nASS字幕\n', 'utf8');
      return '';
    },
  });
  const sA = createSubtitleService(dA);
  const aSt = fs.statSync(assFile);
  const [a1, a2] = await Promise.all([
    sA.extractExtSubtitle(vAbs, vSt, assFile, aSt, 'movie.zh.ass'),
    sA.extractExtSubtitle(vAbs, vSt, assFile, aSt, 'movie.zh.ass'),
  ]);
  ok(a1.ready && a2.ready && ffCalls.length === 1, 'extractExtSubtitle(.ass): 并发两次只起一次 ffmpeg', 'calls=' + ffCalls.length);
  const args = ffCalls[0].args;
  ok(args.includes('-sub_charenc') && args[args.indexOf('-sub_charenc') + 1] === 'UTF-8' && args.indexOf('-sub_charenc') < args.indexOf('-i') && args.includes('-c:s') && ffCalls[0].timeoutMs === 60000, 'assToVtt: -sub_charenc UTF-8 在 -i 之前, -c:s webvtt, 超时 60000');
  ok(dA.logs.filter((l) => l.includes('外挂字幕已抽出')).length === 1, 'extractExtSubtitle(.ass): 日志 1 条');
  ok(dA.assTmpPaths.size === 0, 'assToVtt: finally 摘掉 assTmpPaths 登记 (无残留)');
  const cpA = sA.extSubCachePaths(vAbs, vSt, assFile, aSt);
  ok(fs.existsSync(cpA.vtt) && fs.readFileSync(cpA.vtt, 'utf8').includes('ASS字幕'), 'extractExtSubtitle(.ass): 产出落正式 .vtt');
  const dNoFf = makeDeps({ ffmpegPath: () => '' });
  const sNoFf = createSubtitleService(dNoFf);
  let noFfErr = null;
  try { await sNoFf.assToVtt(assFile, path.join(tmp, 'nof')); } catch (e) { noFfErr = e; }
  ok(noFfErr && /没有 ffmpeg/.test(noFfErr.message), 'assToVtt: 无 ffmpeg 抛出明确错误', noFfErr && noFfErr.message);
  ok(!fs.existsSync(path.join(tmp, 'nof.vtt')), 'assToVtt: 无 ffmpeg 不产生输出');
  /* T-20261230-16 (M-09): 写临时 .ass 失败时也走 finally 清理 (登记摘除, 不留半截 tmp) */
  {
    let runCalledA = 0;
    const fsThrowAss = Object.assign({}, fs, {
      writeFileSync: (p, ...rest) => {
        if (String(p).endsWith('.in.ass')) throw new Error('disk full ass');
        return fs.writeFileSync(p, ...rest);
      },
    });
    const dW = makeDeps({ fs: fsThrowAss, runChild: async () => { runCalledA++; return ''; } });
    const sW = createSubtitleService(dW);
    const wBase = path.join(tmp, 'assfail');
    let wErr = null;
    try { await sW.assToVtt(assFile, wBase); } catch (e) { wErr = e; }
    ok(wErr && /disk full ass/.test(wErr.message), 'M-09 assToVtt: 写 tmpIn 失败错误向上抛出', wErr && wErr.message);
    ok(runCalledA === 0, 'M-09 assToVtt: 写 tmpIn 失败不调用 ffmpeg');
    ok(dW.assTmpPaths.size === 0, 'M-09 assToVtt: 写 tmpIn 失败后 assTmpPaths 登记清空 (无泄漏)', 'size=' + dW.assTmpPaths.size);
    ok(!fs.existsSync(wBase + '.in.ass') && !fs.existsSync(wBase + '.part'), 'M-09 assToVtt: 写失败后不残留 .in.ass / .part 临时文件');
  }

  /* 9. extractSubtitle: single-flight via real attachSubtitleWaiter */
  const abs = path.join(tmp, 'withsub.mkv');
  fs.writeFileSync(abs, 'not-a-real-video-but-stat-only');
  const st = fs.statSync(abs);
  let release = null;
  let abortSeen = null;
  const runCalls = [];
  const dI = makeDeps({
    runChild: (cmd, a, label, timeoutMs, hooks) => {
      runCalls.push({ cmd, a: a.slice(), label, timeoutMs, stallMs: hooks && hooks.stallMs });
      return new Promise((resolve, reject) => {
        release = () => {
          const tmpOut = a[a.length - 1];
          fs.writeFileSync(tmpOut, 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n内嵌\n', 'utf8');
          resolve('');
        };
        hooks.done.abort = (why) => { abortSeen = why; hooks.done.cancelled = why; reject(new Error(why)); };
      });
    },
  });
  const sI = createSubtitleService(dI);
  const cancels = [];
  const p1 = sI.extractSubtitle('ffmpeg', abs, st, 0, 'subrip', (c) => cancels.push(c));
  const p2 = sI.extractSubtitle('ffmpeg', abs, st, 0, 'subrip', (c) => cancels.push(c));
  await sleep(20);
  ok(runCalls.length === 1, 'extractSubtitle: 并发两次只起一个 ffmpeg (单飞)', 'calls=' + runCalls.length);
  eq([cancels.length, typeof cancels[0], typeof cancels[1], dI.subJobs.size], [2, 'function', 'function', 1], 'extractSubtitle: 每个等待者各拿一个 cancel, subJobs 登记 1 条');
  ok(runCalls[0].a.includes('-map') && runCalls[0].a[runCalls[0].a.indexOf('-map') + 1] === '0:s:0' && runCalls[0].a.includes('-c:s') && runCalls[0].timeoutMs === 2 * 60 * 60 * 1000 && runCalls[0].stallMs === 10 * 60 * 1000, 'extractSubtitle: -map 0:s:N -c:s webvtt, 2h 超时 / 10min 停滞');
  cancels[0]('客户端断开');
  const r1 = await p1;
  eq([r1.ready, r1.cancelled, abortSeen, dI.subJobs.size], [false, '客户端断开', null, 1], 'extractSubtitle: 单个等待者取消只让它自己拿到 cancelled, 不中止共享任务');
  cancels[1]('最后一个也走了');
  const r2 = await p2;
  await sleep(20);
  eq([r2.ready, r2.cancelled, abortSeen], [false, '最后一个也走了', '已取消字幕提取'], 'extractSubtitle: 最后一个等待者离开才 abort 共享任务');
  eq(dI.subJobs.size, 0, 'extractSubtitle: 取消收尾后 subJobs 清理');

  /* 10. extractSubtitle: success path -> rename + meta + cache hit */
  let release2 = null;
  const runCalls2 = [];
  const dI2 = makeDeps({
    runChild: (cmd, a, label, timeoutMs, hooks) => {
      runCalls2.push(a.slice());
      return new Promise((resolve) => { release2 = () => { fs.writeFileSync(a[a.length - 1], 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n成功\n', 'utf8'); resolve(''); }; });
    },
  });
  const sI2 = createSubtitleService(dI2);
  const p3 = sI2.extractSubtitle('ffmpeg', abs, st, 1, 'ass', () => {});
  await sleep(20);
  ok(runCalls2.length === 1 && runCalls2[0][runCalls2[0].indexOf('-map') + 1] === '0:s:1', 'extractSubtitle: 第 2 条字幕轨映射 0:s:1');
  release2();
  const r3 = await p3;
  const cpI = subCachePaths(abs, st, 1, 'ass');
  ok(r3.ready === true && r3.file === cpI.vtt && r3.bytes > 0 && r3.cached === false, 'extractSubtitle: 成功返回 ready/file/bytes/cached:false', JSON.stringify(r3));
  ok(fs.existsSync(cpI.vtt) && !fs.existsSync(cpI.vtt + '.part'), 'extractSubtitle: rename 到正式 .vtt, 不留 .part');
  const metaI = JSON.parse(fs.readFileSync(cpI.meta, 'utf8'));
  eq([metaI.vtt, metaI.bytes, metaI.track, metaI.codec, metaI.src, metaI.srcBytes], [cpI.vtt, r3.bytes, 1, 'ass', 'withsub.mkv', st.size], 'extractSubtitle: meta 字段 (track/codec/src/srcBytes)');
  ok(dI2.logs.some((l) => l.includes('字幕已抽出:withsub.mkv 第 2 条(ass)')), 'extractSubtitle: 成功日志含片名/轨号/编码', JSON.stringify(dI2.logs));
  eq([dI2.subJobs.size, sI2.extSubJobsSize()], [0, 0], 'extractSubtitle: 完成后 subJobs 清理');
  const r4 = await sI2.extractSubtitle('ffmpeg', abs, st, 1, 'ass', () => {});
  eq([r4.ready, r4.cached, r4.file === cpI.vtt, runCalls2.length], [true, true, true, 1], 'extractSubtitle: 第二次命中缓存 (不再起 ffmpeg)');

  /* 11. extractSubtitle: empty track fails clearly and does not cache */
  const dEmpty = makeDeps({
    runChild: async (cmd, a) => { fs.writeFileSync(a[a.length - 1], '', 'utf8'); return ''; },
  });
  const sEmpty = createSubtitleService(dEmpty);
  const pe = sEmpty.extractSubtitle('ffmpeg', abs, st, 2, 'subrip', () => {});
  let emptyErr = null;
  try { await pe; } catch (e) { emptyErr = e; }
  ok(emptyErr && /这条字幕轨是空的/.test(emptyErr.message), 'extractSubtitle: 空字幕轨抛明确错误', emptyErr && emptyErr.message);
  const cpE = subCachePaths(abs, st, 2, 'subrip');
  ok(!fs.existsSync(cpE.vtt) && !fs.existsSync(cpE.meta) && !fs.existsSync(cpE.vtt + '.part'), 'extractSubtitle: 空结果不落缓存不留 .part');
  eq(dEmpty.subJobs.size, 0, 'extractSubtitle: 失败后 subJobs 清理');

  /* 12. readSubCache validation: outside root / size mismatch / broken json */
  const outside = path.join(tmp, 'outside.vtt');
  fs.writeFileSync(outside, 'WEBVTT\n\n');
  const badMeta = path.join(subsDir, 'bad1.json');
  fs.writeFileSync(badMeta, JSON.stringify({ vtt: outside, bytes: Buffer.byteLength('WEBVTT\n\n') }));
  ok(svc.readSubCache(badMeta) === null, 'readSubCache: 指向 subs 目录之外 -> null');
  const badMeta2 = path.join(subsDir, 'bad2.json');
  fs.writeFileSync(badMeta2, JSON.stringify({ vtt: cpS.vtt, bytes: 1 }));
  ok(svc.readSubCache(badMeta2) === null, 'readSubCache: bytes 与文件大小不符 -> null');
  fs.writeFileSync(path.join(subsDir, 'bad3.json'), '{oops');
  ok(svc.readSubCache(path.join(subsDir, 'bad3.json')) === null, 'readSubCache: 损坏 json -> null');
  ok(svc.readSubCache(path.join(subsDir, 'missing.json')) === null, 'readSubCache: 不存在 -> null');

  /* 13. C-30 probeExtSubs / checkExtSub moved into subtitle-service */
  const media = path.join(tmp, 'media');
  fs.mkdirSync(media, { recursive: true });
  const videoAbs = path.join(media, 'Movie.mp4');
  fs.writeFileSync(videoAbs, 'video');
  fs.writeFileSync(path.join(media, 'Movie.srt'), '1\n00:00:01,000 --> 00:00:02,000\nA\n');
  fs.writeFileSync(path.join(media, 'Movie.zh.srt'), '1\n00:00:01,000 --> 00:00:02,000\nB\n');
  fs.writeFileSync(path.join(media, 'Movie.eng.vtt'), 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nC\n');
  fs.writeFileSync(path.join(media, 'Movie.sup'), 'sup');
  fs.writeFileSync(path.join(media, 'Movie.idx'), 'idx');
  fs.writeFileSync(path.join(media, 'Movie.sub'), 'sub');
  fs.writeFileSync(path.join(media, 'Other.srt'), 'other');
  fs.writeFileSync(path.join(media, 'notes.txt'), 'not a subtitle');
  fs.mkdirSync(path.join(media, 'folder'));

  const resolveMap = {
    'media/Movie.mp4': videoAbs,
    'media/notes.txt': path.join(media, 'notes.txt'),
    'media/folder': path.join(media, 'folder'),
    'media/missing.mp4': path.join(media, 'missing.mp4'),
  };
  const resolveCalls = [];
  const kindOfStub = (abs) => path.extname(abs).toLowerCase() === '.mp4' ? 'video' : 'file';
  const svcC = createSubtitleService(makeDeps({
    resolvePath: (rel, user) => { resolveCalls.push([rel, user]); return resolveMap[rel] || null; },
    kindOf: kindOfStub,
  }));

  const ext1 = await svcC.probeExtSubs(videoAbs);
  ok(ext1.length === 3 && ext1[0].name === 'Movie.srt' && ext1[0].rank === 0 && ext1[0].lang === '' && ext1[0].kind === 'srt' && ext1[0].size === fs.statSync(path.join(media, 'Movie.srt')).size && ext1[0].mtimeMs === Math.round(fs.statSync(path.join(media, 'Movie.srt')).mtimeMs), 'probeExtSubs: 精确同名 rank 0 优先, 带 size/mtime/kind');
  const byName = new Map(ext1.map((x) => [x.name, x]));
  ok(byName.has('Movie.zh.srt') && byName.get('Movie.zh.srt').rank === 1 && byName.get('Movie.zh.srt').lang === 'zh' && byName.has('Movie.eng.vtt') && byName.get('Movie.eng.vtt').rank === 1 && byName.get('Movie.eng.vtt').lang === 'eng', 'probeExtSubs: 视频名+语言标签 rank 1 且 lang 正确');
  ok(!byName.has('Other.srt') && !byName.has('Movie.sup') && !byName.has('Movie.idx') && !byName.has('Movie.sub'), 'probeExtSubs: 不匹配的文本字幕与挂不上的位图字幕不进默认清单');

  const oldSize = byName.get('Movie.zh.srt').size;
  fs.writeFileSync(path.join(media, 'Movie.zh.srt'), '1\n00:00:01,000 --> 00:00:02,000\nB plus more bytes\n');
  const ext2 = await svcC.probeExtSubs(videoAbs);
  const zh2 = ext2.find((x) => x.name === 'Movie.zh.srt');
  ok(zh2 && zh2.size > oldSize && zh2.size === fs.statSync(path.join(media, 'Movie.zh.srt')).size, 'probeExtSubs: 清单缓存不缓存 size/mtime, 原地改字幕内容后 size 当场更新');
  ok(svcC.getExtSubCache().size === 1 && svcC.getExtSubCache().get(normalizePathKey(media)).files.length === 7, 'probeExtSubs: extSubCache 只缓存目录清单, 当前目录 1 条记录 7 个候选文件');

  const others = await svcC.probeExtSubs(videoAbs, 'other');
  const otherMap = new Map(others.map((x) => [x.name, x]));
  ok(others.length === 3 && otherMap.get('Movie.sup').why === 'image' && otherMap.get('Movie.idx').why === 'maybe-image' && otherMap.get('Movie.sub').why === 'maybe-image' && otherMap.get('Movie.sup').lang === '', 'probeExtSubs(other): 位图字幕带 why 且 lang 为空, 排序不抛错');
  eq(await svcC.probeExtSubs(path.join(tmp, 'no-such-dir', 'x.mp4')), [], 'probeExtSubs: 目录不存在 -> 空清单');

  const okChk = await svcC.checkExtSub('media/Movie.mp4', 'Movie.zh.srt', 'alice');
  ok(okChk.abs === videoAbs && okChk.subAbs === path.join(media, 'Movie.zh.srt') && okChk.st.isFile() && okChk.subSt.isFile() && okChk.subSt.size === fs.statSync(okChk.subAbs).size && resolveCalls[resolveCalls.length - 1].join('|') === 'media/Movie.mp4|alice', 'checkExtSub: 合法成员返回 abs/st/subAbs/subSt 并经 resolvePath 带 user');
  const errOf = (r) => r && r.err ? r.err.join('|') : '';
  eq(errOf(await svcC.checkExtSub('media/private.mp4', 'Movie.srt', 'u')), '404|这个文件不在列表里,或路径越界', 'checkExtSub: resolvePath 失败 -> 404 路径越界文案');
  eq(errOf(await svcC.checkExtSub('media/missing.mp4', 'Movie.srt', 'u')), '404|文件不存在', 'checkExtSub: 视频 stat 失败 -> 404 文件不存在');
  eq(errOf(await svcC.checkExtSub('media/folder', 'Movie.srt', 'u')), '400|这不是文件', 'checkExtSub: 非文件 -> 400 这不是文件');
  eq(errOf(await svcC.checkExtSub('media/notes.txt', 'Movie.srt', 'u')), '400|这不是视频', 'checkExtSub: 非视频 -> 400 这不是视频');
  eq(errOf(await svcC.checkExtSub('media/Movie.mp4', '../Movie.srt', 'u')), '400|字幕文件名不合法', 'checkExtSub: basename 校验挡住 ..\\ 路径');
  eq(errOf(await svcC.checkExtSub('media/Movie.mp4', 'Other.srt', 'u')), '404|这个外挂字幕不在视频旁边', 'checkExtSub: 不在刚扫出清单里的字幕 -> 404');
  eq(errOf(await svcC.checkExtSub('media/Movie.mp4', 'Movie.txt', 'u')), '404|这个外挂字幕不在视频旁边', 'checkExtSub: 非字幕扩展名不在清单 -> 404');

  const fakeFs = Object.assign(Object.create(fs), {
    realpathSync: (p) => p === path.join(media, 'Movie.srt') ? path.join(tmp, 'outside.srt') : media,
  });
  const svcOut = createSubtitleService(makeDeps({ fs: fakeFs, resolvePath: (rel) => resolveMap[rel] || null, kindOf: kindOfStub }));
  eq(errOf(await svcOut.checkExtSub('media/Movie.mp4', 'Movie.srt', 'u')), '404|字幕路径不合法', 'checkExtSub: realpath 指到视频目录之外 -> 404 字幕路径不合法');
}

main().catch((e) => { fail++; console.log('XX  unexpected: ' + (e && e.stack || e)); }).finally(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  console.log('\nsubtitleservice: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
});
