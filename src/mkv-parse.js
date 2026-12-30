'use strict';

/* Q-09 A3 (P6 续做 round 12): Matroska/WebM parser extracted from server.js into a real
   dependency-injected module. The EBML helpers, SeekHead fast path, mkvTracks cache/merge,
   mkvInfoDuration/mkvHeaderDuration and probeMkv keep the former inline behaviour exactly.
   Deps:
     readChunkSync(file, start, len) -> Buffer|null
     evictOldest(map, max)
     path: node:path
     rawPlayable(abs, st, audioIdx) -> boolean  (probeMkv .native flag)
   mkvCache is owned per parser instance: server.js creates one instance with the real IO
   functions; tests create instances with their own stubs. */

function createMkvParser(deps) {
  const d = deps || {};
  const readChunkSync = d.readChunkSync;
  const evictOldest = d.evictOldest;
  const path = d.path;
  const rawPlayable = d.rawPlayable;

  /* ==== Matroska / WebM ==== */
function ebmlId(buf, off) {
  if (off >= buf.length) return null;
  const first = buf[off];
  if (!first) return null;
  let len = 1;
  while (len <= 4 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 4 || off + len > buf.length) return null;
  let value = 0;
  for (let i = 0; i < len; i++) value = value * 256 + buf[off + i];
  return { value, len };
}

/** EBML 的长度(去掉 marker 位;长度位全 1 = "未知长度",返回 -1) */
function ebmlSize(buf, off) {
  if (off >= buf.length) return null;
  const first = buf[off];
  if (!first) return null;
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8 || off + len > buf.length) return null;
  const mask = 0xff >> len;                    // len === 8 时是 0 -> 正好整段都算"未知"
  let value = first & mask;
  let all = value === mask;
  for (let i = 1; i < len; i++) {
    value = value * 256 + buf[off + i];
    if (buf[off + i] !== 0xff) all = false;
  }
  return { value: all ? -1 : value, len };
}

/** 逐个走 [start, end) 里同一层的 EBML 元素(cb 返回 false 提前收工).
 *  长度非法(越出本层)就停下 -- 读到多少算多少,绝不抛异常. */
function eachEbml(buf, start, end, cb) {
  let p = start;
  while (p < end) {
    const id = ebmlId(buf, p);
    if (!id) return;
    const sz = ebmlSize(buf, p + id.len);
    if (!sz) return;
    const payload = p + id.len + sz.len;
    const size = sz.value < 0 ? end - payload : sz.value;
    if (size < 0 || payload + size > end) return;
    if (cb(id.value, payload, size) === false) return;
    p = payload + size;
  }
}

const MKV_SEGMENT = 0x18538067, MKV_TRACKS = 0x1654ae6b, MKV_TRACKENTRY = 0xae, MKV_TRACKTYPE = 0x83, MKV_CODECID = 0x86;
// 视频轨的像素尺寸:Tracks > TrackEntry > Video > PixelWidth / PixelHeight(EBML 无符号整数)
const MKV_VIDEO = 0xe0, MKV_PIXEL_W = 0xb0, MKV_PIXEL_H = 0xba;
// 音轨声道数:Tracks > TrackEntry > Audio > Channels(EBML 无符号整数,一般 1 字节)
const MKV_AUDIO = 0xe1, MKV_CHANNELS = 0x9f;

/* ---- 2026-12-15 两段式读取 (方案 A): 用 SeekHead 直接定位 Tracks / Info, 不再每次读 8MB ----
   SeekHead 是 Segment 的子元素, 里面每个 SeekEntry 给出一个子元素的 ID 与"相对 Segment 负载起点"
   的偏移. 先读头 64KB 拿 SeekHead, 校验目标偏移处的元素 ID 真的是要找的那个, 再按元素头声明的
   长度读完整负载. 任何一步不成立 (没有 SeekHead / 在窗口外 / ID 不对 / 越界) 都返回 null,
   由调用方退回旧的 8MB 顺序扫描路径. */
const MKV_SEEKHEAD = 0x114d9b74, MKV_SEEK = 0x4dbb, MKV_SEEKID = 0x53ab, MKV_SEEKPOS = 0x53ac;
const MKV_HEAD_WINDOW = 64 * 1024;          // 第一段读多少
const MKV_FAST_ELEMENT_MAX = 1024 * 1024;   // Tracks / Info 元素总长上限, 超过就走旧路径

/** 解析 buf 里 off 处的 EBML 元素头.
 *  返回 { id, payload, size, end, unknown, inBuf }. size 取声明值 (未知长度时取窗口剩余);
 *  inBuf 表示该元素的完整负载是否落在 buf 内. 元素头本身读不出来 (截断 / 非法) 返回 null. */
function mkvElement(buf, off) {
  if (!buf || !(off >= 0) || off >= buf.length) return null;
  const id = ebmlId(buf, off);
  if (!id) return null;
  const sz = ebmlSize(buf, off + id.len);
  if (!sz) return null;
  const payload = off + id.len + sz.len;
  if (payload > buf.length) return null;
  const unknown = sz.value < 0;
  const size = unknown ? buf.length - payload : sz.value;
  if (size < 0) return null;
  const end = payload + size;
  return { id: id.value, payload, size, end, unknown, inBuf: end <= buf.length };
}

/** 从文件头窗口里解析 EBML 头 -> Segment -> 第一个 SeekHead, 返回
 *  { seg: { payload, size, unknown }, seeks: Map<元素 ID, 相对 Segment 负载起点的偏移> }.
 *  seeks 为 null 表示窗口里没有可完整解析的 SeekHead (调用方退回旧路径).
 *  找不到 Segment 或结构非法返回 null. 只读 buf, 不碰文件. */
function mkvSeekIndex(buf) {
  if (!buf || buf.length < 16) return null;
  let p = 0, seg = null;
  while (p + 2 <= buf.length) {
    const el = mkvElement(buf, p);
    if (!el) return null;
    if (el.id === MKV_SEGMENT) { seg = el; break; }
    if (el.unknown || !el.inBuf) return null;   // 跳过不了的元素, 后面不会再有 Segment
    p = el.end;
  }
  if (!seg) return null;
  const segInfo = { payload: seg.payload, size: seg.size, unknown: seg.unknown };
  const segEnd = seg.unknown ? buf.length : Math.min(buf.length, seg.end);
  let sh = null;
  let q = seg.payload;
  while (q < segEnd) {
    const c = mkvElement(buf, q);
    if (!c) break;
    if (c.id === MKV_SEEKHEAD) { sh = c; break; }
    if (c.unknown || !c.inBuf) break;           // 中间有个跨出窗口的元素, 顺序走不到 SeekHead
    q = c.end;
  }
  if (!sh || !sh.inBuf) return { seg: segInfo, seeks: null };
  const seeks = new Map();
  eachEbml(buf, sh.payload, sh.end, (id, p2, size) => {
    if (id !== MKV_SEEK) return true;
    let sid = null, pos = null;
    eachEbml(buf, p2, p2 + size, (cid, cp, csize) => {
      if (cid === MKV_SEEKID && csize >= 1 && csize <= 4) {
        let v = 0;
        for (let i = 0; i < csize; i++) v = v * 256 + buf[cp + i];
        sid = v;
      } else if (cid === MKV_SEEKPOS && csize >= 1 && csize <= 8) {
        pos = readEbmlUint(buf, cp, csize);
      }
      return true;
    });
    if (sid !== null && pos !== null && !seeks.has(sid)) seeks.set(sid, pos);
    return true;
  });
  return { seg: segInfo, seeks };
}

/** 按 SeekHead 的条目定位一个 Segment 子元素. 只信"SeekID 命中 + 偏移处元素 ID 相同 +
 *  长度非 0 且不超出文件 / 不超出已知 Segment 长度"的条目. 返回文件绝对偏移
 *  { abs: 元素头起点, payload: 负载起点, size: 负载长度, end: 元素末尾 } 或 null. */
function mkvSeekTarget(buf, index, id, fileSize) {
  if (!buf || !index || !index.seeks || !index.seg) return null;
  if (!(fileSize > 0)) return null;
  const rel = index.seeks.get(id);
  if (typeof rel !== 'number' || !(rel >= 0)) return null;
  const abs = index.seg.payload + rel;
  if (abs < 0 || abs >= buf.length) return null;
  const el = mkvElement(buf, abs);
  if (!el || el.id !== id || el.unknown || el.size <= 0) return null;
  if (el.end > fileSize) return null;
  if (!index.seg.unknown && el.end > index.seg.payload + index.seg.size) return null;
  return { abs, payload: el.payload, size: el.size, end: el.end };
}

/** Matroska 的 CodecID -> MP4 的四字符码(归一化之后白名单和 label 表一套就够用).
 *  没有对应关系的就把原样 CodecID 当编码名返回:它一定不在白名单里 -> 当作"浏览器解不了",
 *  于是按钮会出现 -- 宁可多给用户一条出路,也别让人点了没声音又不知道为什么. */
const MKV_CODECS = {
  'v_mpeg4/iso/avc': 'avc1', 'v_mpegh/iso/hevc': 'hev1', 'v_av1': 'av01',
  'v_vp9': 'vp09', 'v_vp8': 'vp08', 'v_mpeg1': 'mp1v', 'v_mpeg2': 'mp2v',
  'v_theora': 'theo', 'v_prores': 'ap4h', 'v_real/rv40': 'rv40', 'v_mjpeg': 'mjpg',
  'a_aac': 'mp4a', 'a_ac3': 'ac-3', 'a_eac3': 'ec-3', 'a_truehd': 'mlpa',
  'a_dts': 'dtsc', 'a_flac': 'flac', 'a_opus': 'opus', 'a_vorbis': 'vorb',
  'a_alac': 'alac', 'a_mpeg/l1': '.mp3', 'a_mpeg/l2': '.mp3', 'a_mpeg/l3': '.mp3',
  'a_pcm/int/lit': 'sowt', 'a_pcm/int/big': 'twos', 'a_pcm/float/ieee': 'fl32',
};

/** MKV 的 CodecID 归一化:先查精确表, 再按**前缀**兜一层.
 *  为什么必须按前缀(2026-10-17 审计提出):mkvmerge 写出来的 AAC 是 `A_AAC/MPEG4/LC`
 *  这类**带参数的长写法**, 精确表里只有 `A_AAC` -> 一条本来能播的 AAC 音轨会被判成
 *  "浏览器解不了", 于是白转一遍音轨(整片重写)而且文案还说错.
 *  DTS 家族(A_DTS/MA/LOSSLESS...),MPEG 音频的层级写法同理.
 *  认不出来仍然原样返回 = 与老行为一致(宁可多给一条出路, 也别漏判成"能直出"). */
const MKV_CODEC_PREFIX = [
  ['a_aac', 'mp4a'], ['a_ac3', 'ac-3'], ['a_eac3', 'ec-3'], ['a_truehd', 'mlpa'],
  ['a_dts', 'dtsc'], ['a_flac', 'flac'], ['a_opus', 'opus'], ['a_vorbis', 'vorb'],
  ['a_alac', 'alac'], ['a_mpeg/l1', '.mp3'], ['a_mpeg/l2', '.mp3'], ['a_mpeg/l3', '.mp3'],
  ['a_pcm/int/lit', 'sowt'], ['a_pcm/int/big', 'twos'], ['a_pcm/float', 'fl32'],
  ['v_mpeg4/iso/avc', 'avc1'], ['v_mpegh/iso/hevc', 'hev1'], ['v_av1', 'av01'],
  ['v_vp9', 'vp09'], ['v_vp8', 'vp08'], ['v_mpeg1', 'mp1v'], ['v_mpeg2', 'mp2v'],
  ['v_theora', 'theo'], ['v_prores', 'ap4h'], ['v_real', 'rv40'], ['v_mjpeg', 'mjpg'],
];
function mkvCodecId(id) {
  const k = String(id || '').toLowerCase();
  if (!k) return id;
  if (MKV_CODECS[k]) return MKV_CODECS[k];
  for (const [pre, val] of MKV_CODEC_PREFIX) if (k.startsWith(pre)) return val;
  return id;
}

const mkvCache = new Map();      // 与 trackCache 同理:8MB 读一次就够了,别每轮轮询都读

/** 在文件头里定位**真正的** Tracks 元素(返回负载起点与长度;找不到返回 null).
 *  踩过的坑:SeekHead 的 SeekID 里就**原样存着** 0x1654AE6B 这四个字节,所以"扫描找第一个
 *  0x1654AE6B"会先撞上那个引用,再拿 Seek 的字段当 Tracks 的子元素解析 -> 一条轨道都读不出来
 *  (表现是 MKV 全部判成"未知",实测踩到过).所以这里正经走一遍 EBML:EBML 头 -> Segment ->
 *  Segment 的子元素里找 Tracks.Segment 长度写成"未知"是常态,一律按"到父节点末尾"处理. */
function mkvFindTracks(buf) {
  let p = 0;
  while (p + 12 <= buf.length) {
    const id = ebmlId(buf, p);
    if (!id) return null;
    const sz = ebmlSize(buf, p + id.len);
    if (!sz) return null;
    const start = p + id.len + sz.len;
    const declaredEnd = sz.value < 0 ? buf.length : start + sz.value;
    /* T-20261230-24 (M-17): 声明长度越过窗口时按窗口结尾截断遍历, 不再一律返回 null.
       此前大 MKV 的 Segment 声明长度超出 8MB 窗口会直接放弃结构化解析而回退字节扫描;
       截断后子元素仍可能越界, 由 cstart > end 的提前 break 与 Math.min 共同兜住. */
    const end = Math.min(declaredEnd, buf.length);
    if (end <= start) return null;
    if (id.value === MKV_SEGMENT) {
      let q = start;
      while (q < end) {
        const cid = ebmlId(buf, q);
        if (!cid) break;
        const csz = ebmlSize(buf, q + cid.len);
        if (!csz) break;
        const cstart = q + cid.len + csz.len;
        if (cstart >= end) break;              // 子元素头已经越过窗口: 不再有可读的负载
        const csize = csz.value < 0 ? end - cstart : Math.min(csz.value, end - cstart);
        if (csize <= 0) break;
        if (cid.value === MKV_TRACKS) return { start: cstart, size: csize };
        q = cstart + csize;
      }
      return null;                             // Segment 里没有(或在窗口之外)
    }
    if (declaredEnd > buf.length) return null; // 非 Segment 顶层元素跨出窗口: 后面已无边界可循
    p = end;
  }
  return null;
}

/** 兜底:字节扫描出所有可能的位置(个别工具写出来的文件不走寻常路),交给调用方**逐个试解析** --
 *  光看"有没有那 4 个字节"不够,SeekID 里就有一份同样的字节. */
function mkvTrackSpots(buf) {
  const out = [];
  for (let i = 0; i + 4 <= buf.length && out.length < 8; i++) {
    if (buf[i] !== 0x16 || buf[i + 1] !== 0x54 || buf[i + 2] !== 0xae || buf[i + 3] !== 0x6b) continue;
    const sz = ebmlSize(buf, i + 4);
    if (!sz) continue;
    const start = i + 4 + sz.len;
    const size = sz.value < 0 ? buf.length - start : sz.value;
    if (size > 0 && start + size <= buf.length) out.push({ start, size });
  }
  return out;
}

/** EBML 无符号整数(1~8 字节,大端).PixelWidth / PixelHeight 就是它. */
function readEbmlUint(buf, off, size) {
  let v = 0;
  const n = Math.min(size, 8);
  for (let i = 0; i < n; i++) v = v * 256 + buf[off + i];
  return v;
}

// Matroska 的总时长就在文件头的 Info 里:
//   Segment(0x18538067) > Info(0x1549A966) > Duration(0x4489, **浮点**, 单位是 TimestampScale)
//                                        + TimestampScale(0x2AD7B1, 无符号整数, 默认 1000000 ns = 1ms)
// 秒数 = Duration * TimestampScale / 1e9.
// 为什么要单独读它(2026-10-17):MKV 既没有 moov 也没有 PTS 可算,以前只有 ffprobe 兜底 --
//   于是"没装 ffprobe 的机器上 .mkv 永远没有时长",而且每张卡片都要 spawn 一次进程(实测 33ms).
//   这几个字节本来就在文件头里(和 mkvFindTracks 读的是同一个 8MB 缓冲区),白读一次不划算.
// ⚠ 必须走正经 EBML:SeekHead 的 SeekID 里**原样存着** Info 的 ID,按字节扫描会先撞上那个引用
//   (和 mkvFindTracks 上面那段踩过的坑是同一个). */
const MKV_INFO = 0x1549a966, MKV_DURATION = 0x4489, MKV_TIMESTAMP_SCALE = 0x2ad7b1;

/** 从一段 Info 元素的负载里读总时长 (秒); 读不出来返回 0.
 *  buf 里 [start, start+size) 是 Info 的负载. 与 mkvHeaderDuration 共用同一套解析,
 *  区别只是调用方已经把 Info 元素单独取出来了. */
function mkvInfoDuration(buf, start, size) {
  if (!buf || !(size > 0)) return 0;
  let scale = 1000000, dur = 0;
  eachEbml(buf, start, start + size, (cid, cstart, csize) => {
    if (cid === MKV_TIMESTAMP_SCALE && csize >= 1 && csize <= 8) scale = readEbmlUint(buf, cstart, csize);
    else if (cid === MKV_DURATION && (csize === 4 || csize === 8)) {
      dur = csize === 4 ? buf.readFloatBE(cstart) : buf.readDoubleBE(cstart);
    }
    return true;
  });
  if (!(dur > 0) || !(scale > 0)) return 0;
  const sec = (dur * scale) / 1e9;
  // 上限挡一下(损坏的头会给出天文数字):7 天.留 3 位小数,和 ffprobe 的口径一致.
  return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
}

/** 从文件头缓冲区里读出 Matroska/WebM 的总时长(秒);读不出来返回 0.
 *  2026-12-15: 已知长度的 Segment 声明长度超过读窗口时, 不再直接放弃 -- 窗口内能走到的
 *  子元素照常解析 (Info 通常在头部), 只有真正需要的数据在窗口外时才会读不到.
 *  Segment 长度未知时仍按"到缓冲区末尾"处理. */
function mkvHeaderDuration(buf) {
  if (!buf) return 0;
  let p = 0;
  while (p + 12 <= buf.length) {
    const id = ebmlId(buf, p);
    if (!id) return 0;
    const sz = ebmlSize(buf, p + id.len);
    if (!sz) return 0;
    const start = p + id.len + sz.len;
    if (start > buf.length) return 0;
    const declaredEnd = sz.value < 0 ? buf.length : start + sz.value;   // Segment 常写"未知长度"
    // 窗口截断: 声明的长度可能比读到的头长 (8MB 头没读完整个 Segment), 只按窗口内的范围遍历.
    const end = Math.min(declaredEnd, buf.length);
    if (id.value === MKV_SEGMENT) {
      let info = null;
      eachEbml(buf, start, end, (cid, cstart, csize) => {
        if (cid === MKV_INFO && csize > 0) { info = { start: cstart, size: csize }; return false; }
        return true;
      });
      if (!info) return 0;
      return mkvInfoDuration(buf, info.start, info.size);
    }
    if (declaredEnd > buf.length) return 0;   // 非 Segment 的顶层元素跨出窗口, 后面没法再走
    p = declaredEnd;
  }
  return 0;
}

function mkvReadTracks(buf, spot) {
  const out = { video: null, audio: null, width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
  eachEbml(buf, spot.start, spot.start + spot.size, (id, p, size) => {
    if (id !== MKV_TRACKENTRY) return;
    let type = 0, codec = '', pw = 0, ph = 0, ch = 0;
    eachEbml(buf, p, p + size, (cid, cp, csize) => {
      if (cid === MKV_TRACKTYPE && csize >= 1) type = buf[cp];
      else if (cid === MKV_CODECID) codec = buf.toString('utf8', cp, cp + csize).replace(/\0+$/, '').trim();
      else if (cid === MKV_VIDEO) {
        // Video 是容器元素(PixelWidth/Height 在它里面),再往里钻一层
        eachEbml(buf, cp, cp + csize, (vid, vp, vsz) => {
          if (vid === MKV_PIXEL_W) pw = readEbmlUint(buf, vp, vsz);
          else if (vid === MKV_PIXEL_H) ph = readEbmlUint(buf, vp, vsz);
        });
      } else if (cid === MKV_AUDIO) {
        // Audio 也是容器元素(Channels 在它里面),同样再钻一层
        eachEbml(buf, cp, cp + csize, (aid, ap, asz) => {
          if (aid === MKV_CHANNELS) ch = readEbmlUint(buf, ap, asz);
        });
      }
    });
    const slot = type === 1 ? 'video' : (type === 2 ? 'audio' : null);
    if (type === 2) out.audioCount++;                    // 音轨条数(给 probeAudioInfo 当"要不要问 ffprobe"的闸)
    if (slot && codec && !out[slot]) out[slot] = mkvCodecId(codec);
    if (slot === 'audio' && ch && !out.channels) out.channels = ch;
    // 字幕轨(TrackType 17):只记个数和 CodecID,给 3.3 的提示用(S_TEXT/UTF8 这类能直接抽,
    // S_HDMV/PGS,S_VOBSUB 是图片,抽不出文本).原始 CodecID 不做 MKV_CODECS 映射 -- 前端
    // 要按它判断"是不是图片字幕",人话名字反而会丢掉这个信息.
    if (type === 17) {
      out.subCount++;
      const c = String(codec || '').toLowerCase();
      if (c && out.subs.length < 4) out.subs.push(c);
    }
    // 只取第一条拿到尺寸的视频轨;PixelWidth/Height 是**存储**尺寸,不含旋转
    // (Matroska 的旋转在 Projection 里,那是另一码事,这里不碰)
    if (slot === 'video' && pw && ph && !out.width) { out.width = Math.round(pw); out.height = Math.round(ph); }
    // ⚠ 同样不能提前收工:字幕轨(TrackType 17)排在音视频轨后面,拿到 audio 时 subCount 还是 0,
    // 一 break 就永远读不到字幕轨(实测踩过:with_srt.mkv 报 subCount=0).一个 Tracks 里的
    // TrackEntry 只有几条,走完的开销可以忽略.
  });
  return out;
}

/** 读一段完整的 Matroska 顶层子元素, 先头 64KB 再按声明长度补读. 返回 { buf, payload } 或 null.
 *  返回的 buf 从元素头起点开始 (与旧 mkvFindTracks 返回的 spot 坐标同一口径: spot.start 是
 *  相对 buf 起点的负载偏移). 任何一步不成立都返回 null, 调用方退回旧的 8MB 路径.
 *  head 是已经读到的文件头窗口 (可能短于 64KB). readFn 是 readChunkSync 的可注入版本 (单测用). */
function mkvFastElement(abs, st, head, id, readFn) {
  const read = readFn || readChunkSync;
  const index = mkvSeekIndex(head);
  const target = mkvSeekTarget(head, index, id, st.size);
  if (!target) return null;
  const total = target.end - target.abs;
  if (!(total > 0) || total > MKV_FAST_ELEMENT_MAX) return null;
  if (target.end <= head.length) {
    // 完整落在头窗口里: 直接从 head 切一份, 不再读盘
    return { buf: head.subarray(target.abs, target.end), payload: target.payload - target.abs };
  }
  const buf = read(abs, target.abs, total);
  if (!buf || buf.length !== total) return null;
  // 补读回来的字节里再校验一次 ID 与声明长度: 文件在读的过程中被截断/改写时不能盲信
  const el = mkvElement(buf, 0);
  if (!el || el.id !== id || el.unknown || el.size !== target.size || el.end !== total) return null;
  return { buf, payload: el.payload };
}

function mkvTracks(abs, st) {
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  const hit = mkvCache.get(key);
  if (hit) return hit;
  const out = { video: null, audio: null, width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
  /* 把一份 mkvReadTracks 的结果累积进 out. 快速路径与旧的 8MB 路径共用这一份合并规则,
     保证两条路输出的字段集合与取值完全一致 (channels 取第一个非 0, 字幕编码去重). */
  const merge = (got) => {
    if (!out.video && got.video) out.video = got.video;
    if (!out.audio && got.audio) out.audio = got.audio;
    if (got.audioCount > out.audioCount) out.audioCount = got.audioCount;   // 同上的"取最大值"
    if (!out.width && got.width) { out.width = got.width; out.height = got.height; }
    if (!out.channels && got.channels) out.channels = got.channels;
    // 字幕:个数取最大值(同一个 Tracks 被两个 spot 各扫一遍的话别记成两倍),编码去重后合并
    if (got.subCount > out.subCount) out.subCount = got.subCount;
    for (const c of got.subs || []) if (!out.subs.includes(c) && out.subs.length < 4) out.subs.push(c);
  };
  /* 2026-12-15 两段式读取 (方案 A): 先读 64KB 头 -> SeekHead 直接定位 Tracks -> 只读这个元素.
     Tracks 在真实样本里只有几 KB; 旧实现无论文件多大都读满 min(大小, 8MB).
     任何一步不成立 (没有 SeekHead / ID 不符 / 越界 / 超过 1MB) 都退回下面原来的 8MB 路径,
     输出与旧实现一致. */
  let fast = null;
  try {
    const head = readChunkSync(abs, 0, Math.min(st.size, MKV_HEAD_WINDOW));
    if (head) fast = mkvFastElement(abs, st, head, MKV_TRACKS);
  } catch (_) { fast = null; }
  if (fast) {
    // 快速路径只认 SeekHead 指向的那一个 Tracks; 不再做字节扫描 (扫描是为没有索引的文件准备的)
    const got = mkvReadTracks(fast.buf, { start: fast.payload, size: fast.buf.length - fast.payload });
    if (got.video || got.audio || got.subCount > 0 || got.width) {
      merge(got);
      if (mkvCache.size > 500) evictOldest(mkvCache, 500);
      mkvCache.set(key, out);
      return out;
    }
  }
  // 只看文件头:Tracks 在 ffmpeg / mkvmerge 写出来的文件里都紧跟 Segment 头部
  // (几百 KB 之内,实测如此).读 8MB 足够;读不到就当"未知"交给调用方.
  const buf = readChunkSync(abs, 0, Math.min(st.size, 8 * 1024 * 1024));
  if (buf) {
    const found = mkvFindTracks(buf);
    const spots = found ? [found] : mkvTrackSpots(buf);   // 正规走法失败才去试字节扫描的位置
    for (const spot of spots) {
      // 累积式合并:别用"找到第一个非空 spot 就整份赋值" -- 第一个 spot 可能只读到了
      // 编码,像素尺寸在别处(Tracks 跨在两个 spot 里 / 第一个 spot 只截到一半).
      merge(mkvReadTracks(buf, spot));
      // ⚠ 这里也不 break:第一个 spot 里通常只有音视频轨(字幕轨在最后),一 break 就漏掉后面的 spot.
      // spot 一般只有 1~2 个,多扫一遍的成本可以忽略.
    }
  }
  if (mkvCache.size > 500) evictOldest(mkvCache, 500);
  mkvCache.set(key, out);
  return out;
}

function probeMkv(abs, st) {
  /* 2026-12-15 两段式读取 (方案 A): 时长在 Info 里, 用 SeekHead 直接定位并只读这个元素.
     旧实现读满 min(大小, 8MB); 任何一步不成立就退回旧路径, 由 mkvHeaderDuration 解析. */
  let sec = 0;
  let fast = false;
  try {
    const head = readChunkSync(abs, 0, Math.min(st.size, MKV_HEAD_WINDOW));
    const got = head ? mkvFastElement(abs, st, head, MKV_INFO) : null;
    if (got) {
      sec = mkvInfoDuration(got.buf, got.payload, got.buf.length - got.payload);
      fast = true;
    }
  } catch (_) { sec = 0; fast = false; }
  if (!fast) {
    const head = readChunkSync(abs, 0, Math.min(st.size, 8 * 1024 * 1024));
    sec = head ? mkvHeaderDuration(head) : 0;
  }
  return {
    container: path.extname(abs).slice(1).toLowerCase() || 'matroska',
    streams: [],
    durationSec: sec > 0 ? sec : null,
    // .webm 本来就是浏览器能直出的容器(.mkv 不是):这里按同一套判据给,别再各写一份.
    native: rawPlayable(abs, st, 0),
  };
}

  return {
    ebmlId, ebmlSize, eachEbml, mkvElement, mkvSeekIndex, mkvSeekTarget, mkvCodecId, mkvFindTracks,
    mkvTrackSpots, readEbmlUint, mkvInfoDuration, mkvHeaderDuration, mkvReadTracks, mkvFastElement,
    mkvTracks, mkvCache, probeMkv,
    MKV_SEGMENT, MKV_TRACKS, MKV_SEEKHEAD, MKV_SEEK, MKV_SEEKID, MKV_SEEKPOS,
    MKV_HEAD_WINDOW, MKV_FAST_ELEMENT_MAX, MKV_INFO, MKV_DURATION, MKV_TIMESTAMP_SCALE,
  };
}

module.exports = { createMkvParser };
