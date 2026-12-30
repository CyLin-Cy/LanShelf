'use strict';

/* Q-06 C2 (T-20261218-12): subtitle domain service extracted from server.js.
   Holds no HTTP knowledge: filesystem/ffmpeg/log helpers and the shared Q-05 containers
   (subJobs map, assTmpPaths set, attachSubtitleWaiter) are injected through
   createSubtitleService(deps), so single-flight, per-waiter cancel, grace sweeper
   bookkeeping, atomic publish and cache-meta validation behave exactly as before.
   Moved: normStem / tokenPrefixMatch / safeStem / langTag / isStrictUtf8 / readTextSmart /
   srtToVtt / vttNormalize / extSubCachePaths / assToVtt / extractExtSubtitle / readSubCache /
   extractSubtitle / subToVtt. extSubJobs lives here (extSubJobsSize() exposes its size). */

function createSubtitleService(deps) {
  const d = deps || {};
  const {
    crypto, fs, fsp, path,
    normalizePathKey, subCacheDir, subCachePaths, ffmpegPath, runChild,
    log, fmtBytes, writeFileAtomic, assTmpPaths, subJobs, attachSubtitleWaiter, TEXT_SUBS, BITMAP_SUBS,
    evictOldest, resolvePath, kindOf,
  } = d;

// .srt/.vtt 在 JS 里转; .ass/.ssa 交给 ffmpeg.
const EXT_SUB_EXT = new Set(['.srt', '.vtt', '.ass', '.ssa']);
// 认得出来但挂不上的外挂字幕: 照旧列进菜单并标注原因.
const EXT_SUB_OTHER = new Set(['.sup', '.sub', '.idx', '.smi', '.sami', '.ttxt']);
const EXT_SUB_OTHER_WHY = {
  '.sup': 'image', '.sub': 'maybe-image', '.idx': 'maybe-image',
  '.smi': 'other', '.sami': 'other', '.ttxt': 'other',
};
const EXT_SUB_LANG = /\.(zh|chs|cht|chi|eng|en|jpn|jp|kor|kr|zh-cn|zh-tw|zh-hans|zh-hant)([-_].+)?$/i;
/* 外挂字幕扫描结果缓存: 键 = 目录, 值只缓存 readdir 文件清单, 不缓存 size/mtime. */
const extSubCache = new Map();

/** 文件名归一化: . _ 空格 - 统一成 '.', 转小写, 去首尾 '.' */
function normStem(s) {
  return String(s).toLowerCase()
    .replace(/[\s_\-]+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

/** 双向 token 前缀匹配: 短的那一串必须**整段**被包含, 且至少 2 个 token.
 *  为什么是 2 不是 3: 电影.2023.srt 配 电影.2023.1080p.BluRay.mkv 是真实场景.
 *  为什么不照 v3 的 i >= Math.min(minTokens, n): n === 1 时它退化成"首个 token 相同
 *  就算命中", 于是 电影.mkv 会把 电影.2024.srt(另一部片的外挂)也挂上. */
function tokenPrefixMatch(a, b) {
  const ta = normStem(a).split('.').filter(Boolean);
  const tb = normStem(b).split('.').filter(Boolean);
  const n = Math.min(ta.length, tb.length);
  if (n < 2) return false;
  for (let i = 0; i < n; i++) if (ta[i] !== tb[i]) return false;
  return true;
}

/** 文件名里能用的安全片段(缓存文件名要用它) */
function safeStem(s, maxLen) {
  const t = String(s).replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').replace(/^[.\-]+|[.\-]+$/g, '');
  return t.slice(0, maxLen) || '';
}

/** 语言码统一成 BCP-47(srclang 认这个): ffprobe / MKV 给的 chi,zho -> zh */
const LANG_TAG = {
  chi: 'zh', zho: 'zh', chs: 'zh', cht: 'zh', cmn: 'zh',
  eng: 'en', en: 'en', jpn: 'ja', jp: 'ja', ja: 'ja',
  kor: 'ko', kr: 'ko', ko: 'ko', fra: 'fr', fre: 'fr',
  deu: 'de', ger: 'de', spa: 'es', por: 'pt', rus: 'ru', ita: 'it',
};
function langTag(v) {
  const k = String(v || '').toLowerCase();
  if (!k || k === 'und') return 'und';
  return LANG_TAG[k] || k;
}

/** 严格 UTF-8 回环: 判"这份字节是不是合法 UTF-8"(比 includes('\ufffd') 严) */
function isStrictUtf8(buf) {
  return Buffer.compare(Buffer.from(buf.toString('utf8'), 'utf8'), buf) === 0;
}

/** 读外挂字幕文件: UTF-8/UTF-16 BOM -> 严格 UTF-8 -> GB18030 -> utf8 兜底 */
async function readTextSmart(abs) {
  const buf = await fsp.readFile(abs);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const s = Buffer.from(buf.slice(2)); s.swap16(); return s.toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  if (isStrictUtf8(buf)) return buf.toString('utf8');
  // 中文 SRT 有大量 GBK/GB18030 存量(国内字幕工具的产物).Node 带 full ICU 时能解,
  // 实测本机 v24.21.0: C4E3 BAC3 -> "你好".
  try { return new TextDecoder('gb18030').decode(buf); } catch (_) { return buf.toString('utf8'); }
}

/** SRT -> WebVTT. 容忍 BOM / CRLF / 缺小时的短时间戳 / 有无 cue 序号.
 *  ⚠ 毫秒必须补成 3 位: SRT 里 "00:01:23,4" 是合法的, 直接拼进 VTT 就是非法时间戳,
 *    浏览器会**静默忽略整条 cue**(不报错, 最难查). */
function srtToVtt(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.replace(/\r\n?/g, '\n');
  const out = ['WEBVTT', ''];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.length);
    if (!lines.length) continue;
    let i = 0;
    if (/^\d+$/.test(lines[0].trim())) i = 1;
    if (i >= lines.length) continue;
    const m = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(lines[i]);
    if (!m) continue;
    const fmt = (h, mm, ss, ms) => `${h.padStart(2, '0')}:${mm}:${ss}.${ms.padEnd(3, '0')}`;
    out.push(`${fmt(m[1], m[2], m[3], m[4])} --> ${fmt(m[5], m[6], m[7], m[8])}`);
    out.push(...lines.slice(i + 1));
    out.push('');
  }
  return out.join('\n');
}

/** 本来就是 VTT 的: 剥掉原来的 WEBVTT 头再重新拼一份标准的.
 *  比"尊重原头"稳:原文件若写成 WEBVTT 紧跟正文(中间没有空行), 浏览器会判整份非法. */
function vttNormalize(text) {
  const body = text.replace(/^\s*WEBVTT[^\n]*\n?/i, '').replace(/\r\n?/g, '\n').replace(/^\n+/, '');
  return 'WEBVTT\n\n' + body;
}

/** 外挂字幕的缓存路径. 键含 视频身份 + 字幕路径 + **字幕自己的 size+mtime** ->
 *  改了/换了 .srt 就是新键, 天然失效, 不需要任何清理逻辑.
 *  dir 显式传(默认 subCacheDir()):test/dpcheck.mjs 抠出来单独求值时不依赖 cacheDir(). */
function extSubCachePaths(videoAbs, videoSt, subAbs, subSt, dir) {
  const root = dir || subCacheDir();
  const h = crypto.createHash('sha1')
    .update(`${normalizePathKey(videoAbs)}|${videoSt.size}|${Math.round(videoSt.mtimeMs)}`
          + `|${normalizePathKey(subAbs)}|${subSt.size}|${Math.round(subSt.mtimeMs)}`)
    .digest('hex').slice(0, 8);
  // 文件名 = 视频名.字幕名.ext-<8hex>.vtt -> 用户翻缓存目录能认出是哪部片的哪条字幕
  const vStem = safeStem(path.basename(videoAbs, path.extname(videoAbs)), 32) || 'v';
  const sStem = safeStem(path.basename(subAbs, path.extname(subAbs)), 16) || 's';
  const base = path.join(root, `${vStem}.${sStem}.ext-${h}`);
  return { vtt: base + '.vtt', meta: base + '.json' };
}

/** 找视频旁边的外挂字幕.
 *  want='ok'(默认) -> 能挂上的四种(.srt/.vtt/.ass/.ssa), 带 size/mtime.
 *  want='other'    -> 认得出来但挂不上的(.sup / VobSub / SAMI...), 只给名字和原因.
 *  rank 越小越优先: 0=完全同名, 1=视频名+语言标签, 2=双向 token 前缀. */
async function probeExtSubs(abs, want) {
  const wantOther = want === 'other';
  const dir = path.dirname(abs);
  const vBase = path.basename(abs, path.extname(abs));
  const vLow = vBase.toLowerCase();
  let dirMtime = 0;
  try { dirMtime = Math.round((await fsp.stat(dir)).mtimeMs); } catch { return []; }
  const dirKey = normalizePathKey(dir);
  let rec = extSubCache.get(dirKey);
  if (!rec || rec.dirMtime !== dirMtime) {
    let items = [];
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { /* 读不了就当没有 */ }
    const files = [];
    for (const it of items) {
      if (!it.isFile()) continue;
      const ext = path.extname(it.name).toLowerCase();
      const ok = EXT_SUB_EXT.has(ext);
      if (!ok && !EXT_SUB_OTHER.has(ext)) continue;
      const stem = path.basename(it.name, ext);
      files.push({ name: it.name, ext, stem, low: stem.toLowerCase(), norm: normStem(stem), ok });
    }
    rec = { dirMtime, files };
    if (extSubCache.size > 200) evictOldest(extSubCache, 200);
    extSubCache.set(dirKey, rec);
  }
  const out = [];
  for (const f of rec.files) {
    let rank = 99, lang = '';
    if (f.low === vLow) rank = 0;
    else if (f.low.startsWith(vLow + '.') || f.low.startsWith(vLow + '_') || f.low.startsWith(vLow + '-')) {
      const tail = f.stem.slice(vBase.length + 1);
      if (EXT_SUB_LANG.test('.' + tail)) { rank = 1; lang = tail; }
    }
    if (rank === 99 && tokenPrefixMatch(f.norm, vBase)) rank = 2;
    if (rank === 99) continue;
    if (f.ok === wantOther) continue;             // 两张单子分别取(ok / other)
    if (wantOther) {
      out.push({ name: f.name, kind: f.ext.slice(1), rank, lang: '', why: EXT_SUB_OTHER_WHY[f.ext] || 'other' });
      continue;
    }
    let stt = null;
    try { stt = await fsp.stat(path.join(dir, f.name)); } catch { continue; }
    out.push({ name: f.name, lang, kind: f.ext.slice(1), rank,
               size: stt.size, mtimeMs: Math.round(stt.mtimeMs) });
  }
  // 排序: rank 优先, 再按语言码. "挂不上"那一类没有 lang, 必须容错.
  out.sort((a, b) => (a.rank - b.rank) || String(a.lang || '').localeCompare(String(b.lang || '')));
  return out;
}

/** 校验一条外挂字幕请求(两个接口共用同一条链):
 *  1) basename: 挡 name 里的 '..\\' 与绝对路径; 2) 成员校验: 必须在刚扫出来的清单里;
 *  3) realpath: 符号链接不能指到视频目录之外.
 *  返回 { abs, st, subAbs, subSt } 或 { err: [状态码, 文案] }. */
async function checkExtSub(rel, name, user) {
  const abs = resolvePath(rel, user);
  if (!abs) return { err: [404, '这个文件不在列表里,或路径越界'] };
  let st;
  try { st = await fsp.stat(abs); } catch { return { err: [404, '文件不存在'] }; }
  if (!st.isFile()) return { err: [400, '这不是文件'] };
  if (kindOf(abs) !== 'video') return { err: [400, '这不是视频'] };
  if (!name || path.basename(name) !== name) return { err: [400, '字幕文件名不合法'] };
  const list = await probeExtSubs(abs);
  if (!list.some((x) => x.name === name)) return { err: [404, '这个外挂字幕不在视频旁边'] };
  const subAbs = path.join(path.dirname(abs), name);
  let subSt;
  try { subSt = await fsp.stat(subAbs); } catch { return { err: [404, '字幕文件不存在'] }; }
  if (!subSt.isFile()) return { err: [400, '字幕不是一个文件'] };
  try {
    const real = fs.realpathSync(subAbs);
    const parent = fs.realpathSync(path.dirname(abs));
    if (!real.startsWith(parent + path.sep)) return { err: [404, '字幕路径不合法'] };
  } catch { return { err: [404, '字幕路径不合法'] }; }
  return { abs, st, subAbs, subSt };
}

/** ASS/SSA -> WebVTT: 交给 ffmpeg(-c:s webvtt). 见 extractExtSubtitle.
 *  为什么先把文本嗅探一遍再写临时文件: ASS 也有 GBK 的存量, 而 ffmpeg 默认按 UTF-8
 *  读字幕 -- 不先统一编码, GBK 的 .ass 会整份变乱码(比"转不了"更难查).
 *  ⚠ -sub_charenc 是**输入**选项, 必须写在 -i 前面. */
async function assToVtt(subAbs, outBase) {
  const ff = ffmpegPath();
  if (!ff) throw new Error('这台机器上没有 ffmpeg(或在设置页的"视频播放"里指定它的位置)');
  const text = await readTextSmart(subAbs);
  const tmpIn = `${outBase}.in.ass`;
  const tmpOut = `${outBase}.part`;
  /* 2026-12-15 第 5 步: 名字不带 pid, 登记进 assTmpPaths 让关闭时的精确清理认得 (finally 摘掉). */
  assTmpPaths.add(tmpIn); assTmpPaths.add(tmpOut);
  try {
    /* T-20261230-16 (M-09): 写临时输入也放进 try, 写盘失败同样会在 finally 里清掉登记与可能留下的半截文件. */
    fs.writeFileSync(tmpIn, text, 'utf8');
    await runChild(ff, [
      '-hide_banner', '-loglevel', 'error', '-nostats', '-y',
      '-sub_charenc', 'UTF-8',
      '-i', tmpIn, '-c:s', 'webvtt', '-f', 'webvtt', tmpOut,
    ], 'ffmpeg(转 ASS 字幕)', 60000, { stallMs: 20000 });
    const out = fs.readFileSync(tmpOut, 'utf8');
    if (!out.trim()) throw new Error('ffmpeg 没产出内容(这个字幕文件可能是空的)');
    return vttNormalize(out);
  } finally {
    try { fs.unlinkSync(tmpIn); } catch (_) { /* 已经没了 */ }
    try { fs.unlinkSync(tmpOut); } catch (_) { /* 已经没了 */ }
    assTmpPaths.delete(tmpIn); assTmpPaths.delete(tmpOut);
  }
}

/** 把一条外挂字幕转成 WebVTT 并落缓存. .srt/.vtt 在 JS 里转, .ass/.ssa 走 ffmpeg(见 assToVtt).
 *  返回 { ready, bytes, cached, kind } 或 { ready:false, message }. */
const extSubJobs = new Map();
async function extractExtSubtitle(videoAbs, videoSt, subAbs, subSt, name) {
  const cp = extSubCachePaths(videoAbs, videoSt, subAbs, subSt);
  const kind = path.extname(name).slice(1).toLowerCase();
  const hit = readSubCache(cp.meta);
  if (hit) return { ready: true, bytes: hit.bytes, cached: true, kind };
  /* Q-05: 同一缓存目标单飞, 避免并发转换共用 assToVtt 的固定临时名或互相覆盖正式 .vtt. */
  let job = extSubJobs.get(cp.vtt);
  if (!job) {
    job = (async () => {
      fs.mkdirSync(subCacheDir(), { recursive: true });
      let vttText;
      try {
        if (/\.(ass|ssa)$/i.test(name)) {
          vttText = await assToVtt(subAbs, cp.vtt);
        } else {
          const raw = await readTextSmart(subAbs);
          vttText = /\.vtt$/i.test(name) ? vttNormalize(raw) : srtToVtt(raw);
        }
      } catch (e) {
        return { ready: false, message: /ass|ssa/i.test(name) ? ('ASS/SSA 字幕转换失败: ' + ((e && e.message) || e)) : ('读字幕失败: ' + ((e && e.message) || e)) };
      }
      if (!/\d{2}:\d{2}/.test(vttText)) return { ready: false, message: '这个字幕文件里没有找到任何时间轴' };
      // 临时文件 + rename: 进程中断不会留下截断的正式 .vtt.
      writeFileAtomic(cp.vtt, vttText);
      const bytes = Buffer.byteLength(vttText, 'utf8');
      writeFileAtomic(cp.meta, JSON.stringify({
        vtt: cp.vtt, bytes, source: name, kind, external: true, at: Date.now(),
      }) + '\n');
      log(`外挂字幕已抽出:${path.basename(videoAbs)} <- ${name},${fmtBytes(bytes)}`);
      return { ready: true, bytes, cached: false, kind };
    })().finally(() => {
      if (extSubJobs.get(cp.vtt) === job) extSubJobs.delete(cp.vtt);
    });
    extSubJobs.set(cp.vtt, job);
  }
  try {
    return await job;
  } catch (e) {
    return { ready: false, message: '读字幕失败: ' + ((e && e.message) || e) };
  }
}

const SUB_TOUCH_MS = 60 * 60 * 1000;      // 命中后最多一小时写一次 mtime,别每次请求都 touch

/** 抽好的 .vtt 还在不在(和 readIdxSidecar 同一个套路:旁边放个小 json 校验,不读大文件) */
function readSubCache(meta, rootDir) {
  try {
    const j = JSON.parse(fs.readFileSync(meta, 'utf8'));
    if (!j || !j.vtt) return null;
    // ★ 只服务 subs/ 下的文件:用 resolve + sep 判"真子目录", 不能用
    //   startsWith(subCacheDir()) -- 前缀挡不住 ...\subs_evil\x.vtt 这种兄弟目录.
    //   ⚠ Windows 的文件系统不区分大小写, 这里也按不区分比较:老版本(或换个盘符大小写)
    //     写下的 meta 不能被误判成"越界", 否则缓存白抽一遍.
    const root = (path.resolve(rootDir || subCacheDir()) + path.sep).toLowerCase();
    const file = path.resolve(j.vtt);
    if (!file.toLowerCase().startsWith(root)) return null;
    const s = fs.statSync(file);
    if (!s.size || j.bytes !== s.size) return null;
    // ★ 命中就记一次"最近用过"(和 playCacheHit 一个套路):没有这一手,
    //   cleanOldThumbs 会按 mtime 把**正在用**的字幕当孤儿删掉, 代价是重新把整片读一遍.
    if (Date.now() - s.mtimeMs > SUB_TOUCH_MS) {
      const now = new Date();
      fsp.utimes(file, now, now).catch(() => {});
      fsp.utimes(meta, now, now).catch(() => {});
    }
    return { file: j.vtt, bytes: s.size, track: j.track, codec: String(j.codec || ''), external: !!j.external };
  } catch { return null; }
}

/** 把第 track 条字幕抽成 WebVTT.返回 { ready, file, bytes, cancelled } 或抛错.
 *  用 runChild 而不是 spawn:超时/停滞/取消这三件事那儿已经写好了一遍(见 runChild 的 hooks),
 *  这里只要把 stalled 交出去就行. */
async function extractSubtitle(ff, abs, st, track, codec, onJob) {
  const p = subCachePaths(abs, st, track, codec);
  const hit = readSubCache(p.meta);
  if (hit) return { ready: true, file: hit.file, bytes: hit.bytes, cached: true };
  fs.mkdirSync(subCacheDir(), { recursive: true });
  const key = `${abs}|${track}`;
  /* Q-05: 同一 (abs,track) 单飞. 并发请求共享一个 ffmpeg 与同一个临时文件,
     避免多个任务写同一个 .part 或互相 rename 覆盖. waiters 计数决定清扫器能否终止. */
  let job = subJobs.get(key);
  if (!job) {
    const tmp = p.vtt + '.part';
    const handle = { cancelled: null, abort: null };
    const rec = {
      at: Date.now(), tmp, waiters: 0,
      abort: (why) => { try { if (handle.abort) handle.abort(why); } catch (_) {} },
    };
    rec.promise = (async () => {
      try {
        // -map 0:s:N 只挑那一条字幕轨;-c:s webvtt 让 ffmpeg 自己转文本(mov_text/SRT/ASS 都能转;
        // PGS/VobSub 这类图片字幕在调用方就被 TEXT_SUBS 挡掉了,不会走到这儿)
        await runChild(ff, [
          '-hide_banner', '-loglevel', 'error', '-nostats', '-y',
          '-i', abs, '-map', `0:s:${track}`, '-c:s', 'webvtt', '-f', 'webvtt', tmp,
        ], `ffmpeg(抽字幕 第 ${track + 1} 条)`, 2 * 60 * 60 * 1000, {
          stallMs: 10 * 60 * 1000, done: handle,
        });
        // ffmpeg 有时 exit 0 但产物是空文件(字幕轨是空的/时间戳全废) -- 空文件不能当成功缓存下来,
        // 否则用户以后每次点都看到"提取成功但没字幕",而且永远不再重试.
        const sz = fs.statSync(tmp).size;
        if (!sz) throw new Error('这条字幕轨是空的,抽不出内容');
        if (handle.cancelled) throw new Error(handle.cancelled);
        fs.renameSync(tmp, p.vtt);
        writeFileAtomic(p.meta, JSON.stringify({
          vtt: p.vtt, bytes: sz, track, codec: codec || '',
          src: path.basename(abs), srcBytes: st.size, at: Date.now(),
        }) + '\n');
        log(`字幕已抽出:${path.basename(abs)} 第 ${track + 1} 条(${codec || '未知编码'}),${fmtBytes(sz)}`);
        return { ready: true, file: p.vtt, bytes: sz, cached: false };
      } catch (e) {
        try { fs.unlinkSync(tmp); } catch (_) {}
        if (handle.cancelled) return { ready: false, cancelled: handle.cancelled };
        throw e;
      } finally {
        if (subJobs.get(key) === rec) subJobs.delete(key);
      }
    })();
    subJobs.set(key, rec);
    job = rec;
  }
  job.at = Date.now();
  /* Q-05: 每个等待者有自己的取消结果; 单个等待者断开只让它自己立即得到
     {ready:false, cancelled}, 仍有人等的共享任务继续跑; 最后一个等待者离开才 abort. */
  return await attachSubtitleWaiter(job, onJob);
}

/** 这个字幕编码能不能抽成 .vtt(读不出来的一律当能试 -- 真失败时 ffmpeg 会报错,不留坏文件) */
function subToVtt(codec) {
  const c = String(codec || '').toLowerCase();
  if (!c) return { ok: true, why: '' };
  if (BITMAP_SUBS.has(c)) return { ok: false, why: 'image' };
  if (TEXT_SUBS.has(c)) return { ok: true, why: '' };
  return { ok: true, why: '' };
}

  return {
    normStem, tokenPrefixMatch, safeStem, langTag, isStrictUtf8, readTextSmart, srtToVtt, vttNormalize, extSubCachePaths,
    probeExtSubs, checkExtSub, getExtSubCache: () => extSubCache,
    assToVtt, extractExtSubtitle, readSubCache, extractSubtitle, subToVtt,
    extSubJobsSize: () => extSubJobs.size,
  };
}

module.exports = { createSubtitleService };
