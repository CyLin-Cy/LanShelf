'use strict';

/* Q-06 C1 (T-20261218-12): play domain service extracted from server.js (T-20261218-12 C1).
   Holds no server state: every dependency (cache/task registry/ffmpeg helpers/log/ffprobe) is
   injected through createPlayService(deps). The function bodies are moved verbatim from
   server.js so play semantics (single flight, cancel token, commit token.committing/committed,
   refusal card fields, status codes, negative cache TTL) stay identical. server.js keeps thin
   wrappers with the original names; lastTranscode lives here and is read via getLastTranscode(). */

function createPlayService(deps) {
  const d = deps || {};
  const {
    crypto, fs, fsp, path,
    cacheDir, PLAY_CACHE_SUB, HW_ENCODERS,
    aacFastCoderAvailable, effectiveCapLimit, ffmpegEncoderAvailable, getThumbCfg, hwEncoderPreflight, hwProbeKey,
    log, notePlayDone, planTrim, playAdmissionError, probeDurationSec, resolutionBucket, rmRetry, runChild, taskRegistry, trimPlayCache,
    MP4_NATIVE_AUDIO, mediaTracks, outPlayable, videoTrackOk,
    admitPlay, ffmpegPath, probeAudioInfo,
    PLAY_CONCURRENCY, PLAY_JOB_TTL_MS, PLAY_ERR_TTL_MS, toRel,
    AUDIO_LABELS, BITMAP_SUBS, VIDEO_LABELS, badAvcProfile, isNativeVideoExt, rawPlayable,
    inFlight, playProg, playAbort, withPlaySlot, playQueueInfo, playJobs, playLoss, runningBlocking, fmtBytes,
    forgetSubInfo, forgetAudioInfo,
  } = d;

/* T-20261230-16 (M-08): ffmpeg 报 "matches no streams" / "does not contain any stream" 说明
   音轨/字幕探测清单过期. 在服务层统一清理两处探测缓存, 阻塞入口与后台任务/状态查询共用,
   play-status 路由不再需要自己处理. 依赖缺失时安全跳过 (旧测试桩兼容). */
const STALE_PROBE_ERR_RE = /matches no streams|does not contain any stream/i;
function healStaleProbes(abs, st, msg) {
  if (!msg || !STALE_PROBE_ERR_RE.test(String(msg))) return false;
  try { if (typeof forgetSubInfo === 'function') forgetSubInfo(abs, st); } catch (_) { /* ignore */ }
  try { if (typeof forgetAudioInfo === 'function') forgetAudioInfo(abs, st); } catch (_) { /* ignore */ }
  return true;
}

/** 转封装的缓存目标.
 *  键 = 源文件的**内容身份**:文件大小 + 修改时间(不含路径,源文件变了照样重新转).
 *  v2 -> v3:把绝对路径从键里拿掉了.键里带 abs 的时候,"给电影文件夹改个名 / 把整个文件夹搬到
 *    另一个盘"(内容一个字都没变)都会被当成另一个文件 -- 实测把整个电影文件夹搬到另一个盘,
 *    5.64GB 的原片又白转了一遍(3.2GB 白写).作者本来的注释写的就是"带大小 + 修改时间",路径是多余的.
 *    身份**不能**用 ino:跨盘搬家 = 复制 + 删,ino 必换;大小 + mtime(复制/移动都会原样保留)才扛得住.
 *  v2(历史):门禁加上了音轨编码 + 三档降级,转出来的东西和 v1 不一样了.
 *  不换这个键会**复用 v1 转好的坏文件**(比如 TrueHD 原样搬进 MP4 的那种"有画无声"),改了代码也没效果.
 *  v4(2026-10):键里加了**音轨维度**(a0/a1/...).不换版本的下场最隐蔽:老键是"第一条音轨"
 *    转出来的, 用户在音轨菜单里选第 2 条, 服务端直接命中老产物 -> 听半天发现没变.
 *  v5(2026-10-17):键里加了内容指纹. 旧键只有 size + mtime, 不同内容撞同一毫秒会"点 B 播 A". */
/** 转封装的产物键里的"内容指纹":文件首尾各 64KB 的 sha1(截 16 位十六进制).
 *  为什么要它:键以前只有 `size + round(mtime)`,而**路径/内容都不参与** --
 *  两个内容不同但尺寸相同,mtime 又落进同一毫秒的文件(FAT/exFAT 的时间戳粒度是 2 秒,
 *  SMB 视实现而定;脚本/批处理造出来的文件更是随手就一样)会算成同一个键,
 *  于是"点 B 播出 A"(2026-10-17 审计提出).
 *  ⚠ 不能做全文件哈希:5.6 GB 的片每个状态请求读一遍不可接受 -- 首尾各 64KB 已经足够
 *    区分不同内容(同名同尺寸同时间的真重复文件才会撞),而且改名/搬家都不变(内容没变).
 *  读不到(权限/异常)返回 'nofp':退回老行为,不因为读不了指纹就把缓存整个作废. */
const fpCache = new Map();
function playFingerprint(abs, st) {
  const k = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  const hit = fpCache.get(k);
  if (hit) return hit;
  let fp = 'nofp';
  try {
    const fd = fs.openSync(abs, 'r');
    try {
      const n = Math.min(65536, st.size);
      const head = Buffer.alloc(n);
      fs.readSync(fd, head, 0, n, 0);
      const tail = Buffer.alloc(n);
      fs.readSync(fd, tail, 0, n, Math.max(0, st.size - n));
      fp = crypto.createHash('sha1').update(head).update(tail).digest('hex').slice(0, 16);
    } finally { fs.closeSync(fd); }
  } catch (_) { /* 读不到就用 nofp */ }
  if (fpCache.size > 4000) fpCache.clear();
  fpCache.set(k, fp);
  return fp;
}

/** 转封装的缓存目标.
 *  ⚠ force(客户端驱动的"强制重编码",见 /api/play?force=1):
 *    键里加 `|f1`,而且**只认自己那一个键** -- 绝不复用普通键的产物.
 *    为什么必须分开:强制重编码的场景就是"白名单说能直出,客户端实测解不了"
 *    (典型:这台机器/这个浏览器没有 HEVC 硬解,或者只支持 8-bit).普通键里那份产物
 *    很可能就是 `-c:v copy` 出来的同一路坏编码,复用它 = 客户端继续黑屏,而服务端还以为转好了. */
function playTarget(abs, st, audioIdx = 0, force = false) {
  const ai = Math.max(0, Number(audioIdx) || 0);
  const size = st.size;
  const mtimeMs = Math.round(st.mtimeMs);
  const fp = playFingerprint(abs, st);
  const key = crypto.createHash('sha1')
    .update(`play|${size}|${mtimeMs}|a${ai}|v5|${fp}${force ? '|f1' : ''}`)
    .digest('hex');
  const shard = path.join(cacheDir(), PLAY_CACHE_SUB, key.slice(0, 2));
  return {
    key, shard, out: path.join(shard, `${key}.mp4`), audioIdx: ai, force: !!force,
    /* 只有自己这个键 (v5). v4/v3/v2 的候选键随死代码清理移除 (2026-12-14):
       项目未上线, 库里没有那三代键算出来的产物. 实测现存那个 play 缓存是按 v5 算的. */
    candidates: [path.join(shard, `${key}.mp4`)],
  };
}

/** 记一次"最近真的用过"(自动清理与 trimPlayCache 都按 mtime 判 LRU).
 *  ⚠ 只许在"确实要播 / 正在播"的路径上调.以前这件事藏在 playCacheHit 里,于是纯读元数据的
 *  `/api/fileinfo`(详情面板,"复制直链"都会打它)也把几 GB 的产物标记成"刚看过",
 *  "几个月没访问就清掉"的判据被"看一眼详情"污染(2026-10-17 审计提出).
 *  另外:长片播放中 mtime 一直是**开播那一刻**,按 mtime 挑最旧来删的 trimPlayCache
 *  会把它当成最该删的那一份;所以播放路径每次取地址都刷一次(见 /api/play). */
function touchPlayCache(p) {
  if (!p) return;
  try { const now = new Date(); fsp.utimes(p, now, now).catch(() => {}); } catch (_) { /* ignore */ }
}

/** 缓存里已经有转好的 MP4 了吗:按 t.candidates 找.
 *  返回命中的那个文件路径 (都没有就是 null).
 *  ⚠ 这里**不**刷 mtime(那是调用方按场景决定的,见 touchPlayCache):本函数也被
 *    只读的详情接口用,见上面那段. */
function playCacheHit(t) {
  for (const p of t.candidates) {
    try {
      const cs = fs.statSync(p);
      if (!cs.size) continue;
      return p;
    } catch (_) { /* 换下一个位置 */ }
  }
  return null;
}

/** `-progress pipe:2` 的解析器:攒行 -> 认 key=value -> 算百分比.
 *  ffmpeg 的 out_time_ms **名字叫 ms,其实是微秒**(历史遗留),所以两个键都按微秒算.
 *  stages 由调用方按**这次的档位表**给(硬编插进来之后下标会变,不能再按下标查写死的名字). */
function makePlayProgress(dur, tier, onTick, stages) {
  let buf = '';
  let last = 0;
  let speed = '';
  const tick = (pct, force) => {
    const now = Date.now();
    if (!force && now - last < 1000) return;      // 最多 1 秒推一次(前端 1.5 秒轮询一次,推多了没用)
    last = now;
    onTick({ tier, stage: (stages && stages[tier]) || '', pct, speed });
  };
  return {
    push(chunk) {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const i = line.indexOf('=');
        if (i <= 0) continue;                     // 正经报错行没有 =,忽略
        const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
        if (k === 'speed') { speed = v === 'N/A' ? '' : v; continue; }
        if (k === 'progress') { if (v === 'end') tick(100, true); continue; }
        if (k !== 'out_time_us' && k !== 'out_time_ms') continue;
        const us = Number(v);
        if (!dur || !Number.isFinite(us)) continue;
        tick(Math.max(0, Math.min(100, (us / 1e6 / dur) * 100)));
      }
    },
  };
}

/** 上次转码实际走了哪条路(2026-11-13, 设置页"转码器"的[当前引擎]读数).
 *  进程内保存, 重启归零, 与 searchLast 同语义. 不能拿 cfg.transcoder 冒充实况:
 *  那是"想要什么", 真正走哪条路是每次转码按 tries 队列现算的.
 *  engine 三值: remux(前两档 -c:v copy) / software(tier >= 2 的 libx264) / hardware(硬编档). */
/* 上次成功转码走的哪条路. 只在成功时写(失败换档不覆盖), 进程内保存, 重启归零.
   hw(2026-11-14): 硬编档的编码器名, 前端 [当前引擎] 直接用它拼 "硬件 NVENC". */
let lastTranscode = { engine: '', stage: '', label: '', hw: '', at: 0 };

/** 真正干活:三档依次退让,每一档的产物都要复核过才算数 --
 *  1) 只转封装(-c copy):几秒钟,画质无损(容器放得进 MP4 且编码本来就能播时走这里)
 *  2) 视频原样搬,只把音轨换成 AAC:几十秒,**画质依然无损**.
 *     这是"有画面没声音"那一类(TrueHD / AC-3 / E-AC3 / DTS)的正解.
 *  3) 视频也得重编码(硬编优先,回落 -c:v libx264):慢(接近实时),但一定能看(ProRes / MPEG-4 Part 2 之类)
 *  第 3 档开跑前先探一次 ffmpeg 有没有 libx264(见 ffmpegEncoderAvailable):没有就跳过它,
 *  而且要说清"缺的是编码器",不给用户一句无从下手的"转封装失败".
 *
 *  token(可选,见 ensurePlayable):任务被取消/看门狗判死时用它把当前这一档的 ffmpeg 杀掉,
 *  并让循环不再往下一档退 -- 没有它,"用户已经关了页面"的任务照样会跑到最后.
 */
async function convertPlayable(ff, abs, st, shard, out, onProgress, token, audioIdx, audios, force = false) {
  const cancelled = () => Boolean(token && token.cancelled);
  if (cancelled()) throw new Error(token.cancelled || '已取消转封装');
  // 先按上限腾地方:转出来的 MP4 跟源文件差不多大,别把磁盘吃光(不限制时这步直接返回)
  const playRoot = path.join(cacheDir(), PLAY_CACHE_SUB);
  await trimPlayCache(playRoot, st.size);
  // 被占用或刚播过的缓存可能删不掉: 按清理后实际剩余量重验策略上限, 仍超出则不发 ffmpeg.
  const after = await planTrim(playRoot, st.size, effectiveCapLimit());
  if (after.need > 0) {
    const gate = { reason: 'cap', needBytes: st.size, capLimit: after.limit, total: after.total };
    const e = playAdmissionError(gate, `缓存清理后仍超出上限(${fmtBytes(after.total + (Number(st.size) || 0) - after.freeable)}, 上限 ${fmtBytes(after.limit)})`);
    log(e.message);
    throw e;
  }
  await fsp.mkdir(shard, { recursive: true });
  if (cancelled()) throw new Error(token.cancelled || '已取消转封装');
  const tmp = `${out}.${process.pid}.${Date.now()}.tmp`;
  const started = Date.now();
  // 百分比的分母.问不到(0)就整个不显示百分比,前端退回"已等 N 秒"
  const dur = onProgress ? await probeDurationSec(ff, abs, st) : 0;
  // 用 mediaTracks(不只 MP4 家族):MKV/TS 里的 TrueHD / DTS 也要能提前看出来,
  // 否则第 1 档会白跑一趟 -- ffmpeg 把 DTS 原样搬进 MP4 也算"成功",白写几个 GB 才被复核拦下.
  const tr = mediaTracks(abs, st);
  // ★ 多音轨:判据全部取**用户选中的那条**(list[ai]),不再是"第一条".
  //   只换 -map 不换判据的下场:选中 AC-3 而第一条是 AAC 时 srcAudioOk 仍是 true ->
  //   第 1 档 -c:a copy 白跑一整片(5.6 GB 级),或者把 AC-3 原样搬进 MP4 再被 outPlayable 打回.
  const list = audios || (tr.audio ? [{ index: 0, codec: tr.audio, channels: tr.channels || 0 }] : []);
  const ai = Math.max(0, Math.min(Math.max(list.length - 1, 0), Number(audioIdx) || 0));
  const selAudio = list[ai] || null;
  // ⚠ 这里**不能抛错**:无声录屏 / 无音轨 MP4 的 list 就是 [](老代码这条路是通的:
  //   srcHadAudio=false,`-map 0:a:N?` 让 ffmpeg 自己忽略).抛错会让"无音轨视频"整个转不了.
  const srcCh = (selAudio && Number(selAudio.channels) > 0) ? Number(selAudio.channels) : 0;
  // 三档共用的前半截:第一条视频轨 + **选中的那条**音频轨(? = 没有也不报错),不带字幕/附件
  // -progress pipe:2 = 把进度 key=value 吐到 stderr(runChild 的 onErr 会逐块收),-nostats 免得两套进度混在一起
  const head = ['-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:2', '-y', '-i', abs, '-map', '0:v:0?', '-map', `0:a:${ai}?`];
  const tail = ['-movflags', '+faststart', '-f', 'mp4', tmp];
  // 音轨要转成什么:声道数**跟着源走**,不要一律上混成 5.1 --
  //   源是 2.0 时上混只会白占码率,部分播放器下混还会变响度;源是 5.1/7.1 无损 remux
  //   (第 2 档的主要对象)被压成 2.0 则会让用户觉得"转完声音变平了".
  //   channels 读不出来(TS/异常容器)时才退 -ac 2:那是唯一能保证能播的选择.
  //   7.1 降到 5.1 是有意取舍(7.1 的 AAC 有电视和浏览器不认),在设置页/文档里说清.
  // ★ `-aac_coder fast` 是**性能关键**,别删(2026-10-16 实测, 同一台 Ryzen 5 3500X):
  //   ffmpeg 自带 aac 编码器默认用 twoloop 搜索, 单线程, 6 声道 640k 只有 **7.7x 实时** --
  //   而视频是 -c:v copy(400x), 于是整个转封装被这一个线程拖住:CPU 只占一个核(用户看到的
  //   "CPU/GPU 都吃不满"), 4.4 GB 的片子要 815 秒.换成 fast 量化器: 7.7x -> **43x**,
  //   同一部片 815s -> 约 145s;640k/5.1 和 192k/立体声的码率都很宽裕, 听感没有可闻差别.
  //   (aac_mf/libopus 也是 43x 上下, 不提速; -threads 对 aac 编码器无效, 实测 43x 不变.)
  //   ⚠ 但老/瘦的 ffmpeg 可能没有这个选项:探到才加(见 aacFastCoderAvailable), 否则三档全失败.
  const aacFast = aacFastCoderAvailable(ff) ? ['-aac_coder', 'fast'] : [];
  const aac = srcCh > 0
    ? ['-c:a', 'aac', '-b:a', srcCh <= 2 ? '192k' : '640k', '-ac', String(Math.min(srcCh, 6)), ...aacFast]
    // ⚠ 声道数读不出来时退**立体声**(与上面注释一致):2026-10-17 之前这里写的是 -ac 6,
    //   把 2.0 的源上混成 5.1/640k -- 听感变闷,写盘更久,而且和紧邻的注释("channels 读不出来
    //   时才退 -ac 2")正好相反.能读出声道数时照旧(源 2.0 就 2.0, 5.1 就 5.1).
    : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2', ...aacFast];
  // 选中的那条音轨本来就是浏览器认的编码(HEVC + AAC 的 MKV 这种最常见):直接 copy,别白转一道.
  // 代价只有"源 AAC 但 codec_tag 不对时 copy 进 MP4 可能播不了" -- 产物一样要过
  // outPlayable 复核,复核不过会照旧退到下一档重来,不会放一个播不了的文件出去.
  const srcAudioOk = Boolean(selAudio && selAudio.codec && MP4_NATIVE_AUDIO.has(String(selAudio.codec).toLowerCase()));
  const aArgs = srcAudioOk ? ['-c:a', 'copy'] : aac;
  // 档位表按下标构造:每一项都带上自己的名字与超时,前端也只按这个**下标**说话 --
  //   0 换容器(无损) / 1 音轨转 AAC / 2 视频重编码
  //   TIER_VIDEO 单独给个名字:下面的 needEncode 与"没有 libx264 就摘掉它"都按它判,
  //   写死 2 的话一旦哪天档位表变了就是静默错档.
  //   ⚠ tier 写进每一项:不能再用 tries.indexOf(t) 反查 -- 第 3 档被摘掉后下标会整体前移,
  //     indexOf 会把"第 2 档"算成 2,于是进度条上显示"视频重编码"而实际跑的是"只换音轨"
  //     (实测的显示错档).前端拿到的 stage 一律来自 t.stage,不要自己按下标猜.
  const TIER_VIDEO = 2;
  // HEVC 的 MP4 标签(2026-10-16 按用户要求加):ffmpeg 复制 HEVC 时默认写 `hev1`(参数集允许
  // 留在样本里),但 **Apple/QuickTime/iOS,不少电视与硬解方案只认 `hvc1`**(参数集必须只在
  // hvcC 盒里).所以"视频原样复制"的那两档统一改打 hvc1:画面**不重编码**(依然无损),
  // ffmpeg 只是把参数集搬进 hvcC,必要时从样本里去掉.
  //   ⚠ 只对 HEVC 加:H.264 的源打这个 tag 会被 ffmpeg 直接拒绝(标签与编码不匹配).
  //   ⚠ 个别源(参数集中途变过/封装异常)转不成 hvc1, ffmpeg 会报错 -- 见下面档位循环里
  //      "去掉 tag 再试同一档"的兜底:那种源用默认 hev1 照样能播, 不该因此掉到第 3 档重编码.
  const hvcTag = ['hev1', 'hvc1', 'hvc2', 'hevc'].includes(String(tr.video || '').toLowerCase())
    ? ['-tag:v', 'hvc1'] : [];
  const tries = [
    { tier: 0, stage: '换容器(无损)', label: 'ffmpeg(转封装)', hvc1: hvcTag.length > 0,
      args: [...head, '-c', 'copy', ...hvcTag, ...tail], timeoutMs: 2 * 60 * 60 * 1000, stallMs: 15 * 60 * 1000 },
    { tier: 1, stage: '音轨转 AAC', label: 'ffmpeg(只换音轨)', hvc1: hvcTag.length > 0,
      args: [...head, '-c:v', 'copy', ...aArgs, ...hvcTag, ...tail], timeoutMs: 2 * 60 * 60 * 1000, stallMs: 15 * 60 * 1000 },
    { tier: TIER_VIDEO, stage: '视频重编码', label: 'ffmpeg(转码)', x264: true,
      args: [...head, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        ...aArgs, ...tail], timeoutMs: 6 * 60 * 60 * 1000, stallMs: 10 * 60 * 1000 },
  ];
  // 从哪一档开始:能先看出病因就别白跑一趟 --
  //   - 音轨浏览器解不了(TrueHD/AC-3/DTS):直接跳过第 1 档.
  //     ffmpeg 会把 TrueHD 原样搬进 MP4 并且"成功",产物照样是没声音的,白写几个 GB.
  //   - 视频编码浏览器解不了(ProRes / MPEG-4 Part 2):前两档都不可能产出能播的文件,直接上第 3 档.
  //   - 只是容器不认识(.mkv/.ts/.avi):第 1 档最快,值得先试.
  const ext = path.extname(abs).toLowerCase();
  const videoBad = Boolean(tr.video && !videoTrackOk(tr.video));
  // 同上:audioBad / srcHadAudio 都按**选中的那条**判(不是第一条)
  const audioBad = Boolean(selAudio && selAudio.codec && !MP4_NATIVE_AUDIO.has(String(selAudio.codec).toLowerCase()));
  // 源有没有音轨:产物复核要按它判断"该有音频却没有"是不是失败(见 outPlayable)
  const srcHadAudio = Boolean(selAudio && selAudio.codec);
  // 从哪一档开始.force(客户端报了"解不了,请重编码")时**直接从第 3 档**起:
  //   客户端是在真的解不出来之后才喊 force 的, 再去做 -c:v copy / 只换音轨
  //   只会产出一份"同样的编码"再让它黑屏一次(白等一遍, 还白写一个跟源片同大的文件).
  const from = (force || videoBad) ? TIER_VIDEO : (audioBad ? 1 : 0);
  if (!selAudio) log(`${path.basename(abs)}:源里没有音轨(或选中的那条不存在),只转视频,不当作失败`);
  else if (ai > 0) log(`${path.basename(abs)}:按用户选的第 ${ai + 1} 条音轨转(${selAudio.codec || '未知编码'})`);
  if (force) log(`${path.basename(abs)}:客户端报告这个编码解不了,强制重编码(视频 -> H.264 8-bit)`);
  else if (from) log(`${path.basename(abs)}:${videoBad ? '视频' : '音轨'}编码 ${videoBad ? tr.video : tr.audio} 浏览器解不了,直接从第 ${from + 1} 档开始转`);
  // 第 3 档只认 libx264,而自编译的 ffmpeg 常带 --disable-gpl 没这个编码器.提前问一次:
  //   - 有:零影响,照旧三档退让.
  //   - 没有:先把第 3 档摘掉(留下来只会白写一遍临时文件再失败),并且**别让它变成一句哑巴失败** --
  //     前端最终只能印"转封装也失败了",用户永远查不到真实原因(报过的问题就是它).
  //     所以这里主动抛一条带原因的错,经 /api/play/status 的 error 字段一路到前端提示.
  const hasX264 = ffmpegEncoderAvailable(ff, 'libx264');
  const needEncode = videoBad || force;      // force = 明确要重编码, 所以也算"需要编码器"
  // 转码器档位(设置页"视频播放"里选,存在 thumbs.json):auto 优先试硬件,software 坚持 libx264,
  // hardware 只用硬件(失败就报错,不回落到软件 -- 用户明确说了"别用 x264 占 CPU"时不偷偷用它).
  const xcoder = getThumbCfg().transcoder;
  if (!hasX264) {
    if (needEncode && xcoder === 'software') {
      log(`${path.basename(abs)} 需要视频重编码,但当前 ffmpeg 没有 libx264(${ff});请在设置页的"视频播放"里指定一份完整版 ffmpeg`);
      throw new Error('当前 ffmpeg 未包含 libx264 编码器,无法把这种视频重编码成浏览器能播的 MP4.请在设置页的"视频播放"里指定一份完整版 ffmpeg(官方构建自带 libx264).');
    }
    if (needEncode && xcoder === 'auto') {
      log(`注意:${ff} 没有 libx264,这部片要重编码,先试硬件编码器`);
    } else {
      log(`注意:${ff} 没有 libx264 编码器,已去掉"ffmpeg(转码)"这一档`);
    }
  } else if (needEncode && xcoder === 'hardware') {
    log(`${path.basename(abs)}:转码器档位只用硬件,已去掉"ffmpeg(转码)"软编档`);
  }
  // hardware 模式且需要视频重编码时, x264 档一律不留在 tries/queue: 预检全部失败或
  // 运行时硬编失败都必须报错, 不能从队列里摸到 libx264 静默用软件编码.
  if (!hasX264 || (needEncode && xcoder === 'hardware')) {
    // 用不上的那档顺手摘掉:留着只会白写一遍临时文件再失败.
    // ⚠ 用 splice 找 x264:不能用 tries.pop() -- 后面还会往表里插硬件那档,
    //   pop 摘掉的可能就不是"第 3 档"了(表一变就是静默错档).
    const xi = tries.findIndex((t) => t.x264);
    if (xi >= 0) tries.splice(xi, 1);
  }

  // 硬件编码那一档:只在"这部片真的要重编码"时才有意义,而且**必须对这段输入预检**(见 hwEncoderPreflight):
  //   - 卡/驱动能编,不代表能吃这段输入的像素格式或分辨率,只有真跑一帧才知道.
  //   - 预检失败就静默回落软件(除非用户把档位钉死在 hardware).
  //   - 预检结论按(编码器 + 输入编码 + 像素格式 + 分辨率档)缓存,同一族文件只花一帧的代价.
  // ⚠ 只在 needEncode 时插:给"只换音轨"的片子白跑一帧探测没有任何意义.
  let hwPicked = null;
  if (needEncode && xcoder !== 'software') {
    const vfmtRaw = String(tr.video || '').toLowerCase();
    const vfmt = vfmtRaw === 'hev1' ? 'hevc' : (vfmtRaw === 'avc1' || vfmtRaw === 'avc3' ? 'h264' : (vfmtRaw || '?'));
    const vres = resolutionBucket(tr.width, tr.height);
    // -hwaccel 是**输入选项**, 必须插在 -i 之前:head 的结构是
    //   [...全局选项, '-i', abs, '-map', ...]; 这里按 -i 的下标切一刀插进去.
    //   he.hw 取不到(将来新增的编码器忘了写)就不加, 退回老行为(软解 + 硬编).
    const headHw = (hwname) => {
      const i = head.indexOf('-i');
      if (i < 0 || !hwname) return head;
      return [...head.slice(0, i), '-hwaccel', hwname, ...head.slice(i)];
    };
    for (const he of HW_ENCODERS) {
      if (xcoder === 'hardware' || ffmpegEncoderAvailable(ff, he.codec)) {
        const key = hwProbeKey(he.codec, vfmt, 'yuv420p', vres);
        // eslint-disable-next-line no-await-in-loop -- 预检本来就要一个个试,顺序固定才能稳定复现
        if (await hwEncoderPreflight(ff, he, abs, key)) {
          // ⚠ 插在"原本第 3 档"那个位置;而 x264 那一档可能已经在上面被摘掉了
          //   (--disable-gpl 的 ffmpeg:findIndex 返回 -1),那时 splice(-1, ...) 会插到倒数第二个,
          //   档位顺序就乱了.拿不到位置就追加到末尾(它本来就是最后一档).
          const xi = tries.findIndex((t) => t.x264);
          tries.splice(xi >= 0 ? xi : tries.length, 0, {
            tier: TIER_VIDEO, stage: '视频重编码',
            label: `ffmpeg(硬编 ${he.label})`,
            args: [...headHw(he.hw), '-c:v', he.codec, ...he.opts, '-pix_fmt', 'yuv420p', ...aArgs, ...tail],
            timeoutMs: 6 * 60 * 60 * 1000, stallMs: 5 * 60 * 1000,   // 硬编比软件快,卡住更容易看出来
            hardware: he.label,
          });
          hwPicked = he;
          log(`${path.basename(abs)}:硬件编码预检通过(${he.label})${he.hw ? `,解码也走 -hwaccel ${he.hw}` : ''},优先用它重编码`);
          break;
        }
      }
    }
  }
  // hardware 模式没有任何硬件档通过预检: 在起任何转码 ffmpeg 之前抛出明确原因.
  if (needEncode && xcoder === 'hardware' && !hwPicked) {
    const tried = HW_ENCODERS.map((he) => he.label).join(' / ') || '无候选编码器';
    log(`${path.basename(abs)} 需要视频重编码,但硬件预检全部失败(${tried});转码器档位只用硬件,不回落 libx264`);
    throw new Error(`这台机器上的硬件编码(${tried})预检全部失败,而转码器档位被设成了只用硬件.请在设置页的"视频播放"里改回"自动"或"软件".`);
  }
  // 档位名给进度条用(见 getter):tries 被换过/摘过之后,下标与名字可能对不上,
  // 一律以这一份为准(替换掉旧的写死 3 元素常量).
  const tierStages = tries.map((t) => t.stage);
  if (!tries.length) throw new Error('这部片没有可用的转档(ffmpeg 缺少重编码所需的编码器)');
  try {
    let ok = false;
    let staleHealed = false;   // M-08: 一次转换内最多触发一次探测缓存自愈
    let commitInfo = null;
    // 队列可变:打了 hvc1 标签的那一档万一转不成 hvc1,会把"同一档,去掉 tag"的副本插到后面
    // 再试一次(见 catch 里的 tagFallback).用下标循环而不是 for...of,就是为了能 splice 进队列.
    // ★ 从队列里"从哪一档开始"按 **tier 值**取,不按下标切.
    //   按下标切的下场(2026-10-17 实测踩到):没有 libx264 的 ffmpeg 会把第 3 档从 tries 里摘掉,
    //   而 from 还是 2 -> tries.slice(2) 得到空队列,一次都不试却报"需要重编码但没能成功"
    //   (用户和排查者都会被带去错方向);插了硬件档时 findIndex 返回 -1 还会让顺序更乱.
    const queue = tries.filter((t) => t.tier >= from);
    if (!queue.length) {
      throw new Error(videoBad
        ? `这部片的视频编码 ${tr.video} 浏览器不支持, 需要重编码, 但当前 ffmpeg 没有可用的重编码档`
          + '(没有 libx264,硬件编码也不可用).请在设置页的"视频播放"里指定一份完整版 ffmpeg.'
        : '这部片没有可用的转档(ffmpeg 缺少重编码所需的编码器)');
    }
    for (let qi = 0; qi < queue.length; qi++) {
      const t = queue[qi];
      const tier = t.tier;
      if (cancelled()) break;                       // 取消/判死发生在换档的空隙里:别再起下一个 ffmpeg
      await fsp.rm(tmp, { force: true }).catch(() => {});
      // 换档先报一次"这一档刚开始"(pct 还不知道):否则前端会停在上一档的 100% 上发呆.
      // ⚠ 要在 h 之后报:上报的 stage 可能顺手把"这一档已经被取消了"一起说出去.
      const h = { cancelled: null, abort: null, child: null };
      // 记一下这一档 ffmpeg 自报的最后倍速(speed=8.2x):成功/失败都打进日志.
      // 为什么值得专门记:慢的时候"卡在哪儿"只有这一个数字能一眼看出来 -- 视频 copy 才 8x
      // 说明瓶颈在音轨编码或磁盘, 而不是 CPU 不够(2026-10-16 就是靠它定位到 aac 默认量化器).
      let lastSpeed = '';
      const prog = onProgress
        ? makePlayProgress(dur, tier, (p) => { if (p && p.speed) lastSpeed = p.speed; onProgress(p); }, tierStages)
        : null;
      if (prog) onProgress({ tier, stage: t.stage, pct: null, speed: '' });
      try {
        await runChild(ff, t.args, t.label, t.timeoutMs, {
          stallMs: t.stallMs,
          done: h,
          onChild: (c) => { h.child = c; if (token) token.abort = c.abort; },
          ...(prog ? { onErr: (d) => prog.push(d) } : {}),
        });
      } catch (e) {
        // 带 -progress 以后 e.message(整段 stderr)里混着一堆 progress key=value,日志里剥掉只留真正的报错
        const why = String(e.message || e).replace(/^(progress|frame|fps|stream_\d+_\d+|total_size|out_time\w*|dup_frames|drop_frames|speed|bitrate)=.*$/gm, '').trim();
        // M-08: 某一档报流不匹配 (清单过期) -> 立即清理字幕/音轨探测缓存, 后续档位/下次请求重新探测.
        if (!staleHealed && healStaleProbes(abs, st, why)) staleHealed = true;
        // 取消(用户点了取消 / 关了页面 / 离开太久)不是失败,也不该继续往下一档退.
        // cancelReason 是 runChild 的 abort() 特意保留下来的(它比 cancelled 活得久,见那里的注释).
        const whyCancel = (token && token.cancelled) || h.cancelReason || h.cancelled;
        if (whyCancel) {
          if (h.child) { try { h.child.abort = null; } catch (_) { /* 已经收尾了 */ } }
          log(`${path.basename(abs)}:${t.label} 已取消(${whyCancel})`);
          throw new Error(whyCancel);
        }
        // hvc1 标签转不成(源里参数集中途变过 / 封装异常):把"同一档,不带 tag"插到队列里再试一次.
        // 只试一次(tagRetried 标记);再失败就走原来的"换下一档",别让一个标签把整片拖去重编码.
        // ⚠ 这一段必须排在下面几条"换下一档"判据**之前**:它是同一档的重试,不是降级.
        if (t.hvc1 && !t.tagRetried && /hvc1|tag|parameter set|extradata/i.test(why)) {
          queue.splice(qi + 1, 0, {
            ...t, hvc1: false, tagRetried: true,
            args: t.args.filter((x, i2, arr) => x !== '-tag:v' && arr[i2 - 1] !== '-tag:v'),
          });
          log(`${path.basename(abs)}:第 ${tier + 1} 档打 hvc1 标签失败(${why || '没报错行'}),改回默认 hev1 再试同一档`);
          continue;
        }
        // 万一探测漏了(比如 ffmpeg 是探测之后才换掉的),这里再兜一次"缺编码器"的判据:
        // 只多一句人话,不改变三档原有行为.硬编的"这个编码器不存在"同理.
        if (/Unknown encoder\s+'?libx264'?/i.test(why)) {
          log(`${t.label} 失败,换下一档:`, why);
          throw new Error('当前 ffmpeg 未包含 libx264 编码器,无法把这种视频重编码成浏览器能播的 MP4.请在设置页的"视频播放"里指定一份完整版 ffmpeg(官方构建自带 libx264).');
        }
        if (t.hardware && /Unknown encoder|Cannot load|Error initializing|not (?:supported|found)|No capable devices|hwaccel|hw_device|Device setup failed|Function not implemented|Invalid device/i.test(why)) {
          log(`${t.label} 失败(硬编不可用),换下一档:`, why || '(没有报错行)');
          if (xcoder === 'hardware') throw new Error(`这台机器上的硬件编码(${t.hardware})不可用,而且转码器档位被设成了只用硬件.请在设置页的"视频播放"里改回"自动"或"软件".`);
          continue;
        }
        log(`${t.label} 失败,换下一档:`, why || '(stderr 只有进度,没有报错行)');
        continue;
      }
      if (!outPlayable(tmp, srcHadAudio)) { log(`${t.label} 产物编码还是播不了,换下一档`); continue; }
      // "哪一档成功的 + 花了多久 + 产物多大"一起记:第 1 档以前成功时**完全不打日志**,
      // 排查"为什么这个 MKV 慢"只能去翻失败行,看不出它其实走了第 2/3 档.
      const okSize = (await fsp.stat(tmp)).size;
      const spd = parseFloat(lastSpeed) || 0;
      /* Q-05: 完成事件/档位记录/最近转码只在 rename 提交成功后写入.
         以前在这里先写, 之后取消复查才拒绝 rename, 会出现"界面已收到转好了但产物被丢弃". */
      commitInfo = { t, tier, okSize, spd, lastSpeed };
      ok = true;
      break;
    }
    if (!ok) throw new Error(videoBad
      ? `ffmpeg 没有产出能播的文件(视频编码 ${tr.video} 浏览器不支持, 需要重编码但没能成功)`
      : (force ? '当前浏览器不支持该文件的编码, 重编码也未成功. 可能需要在服务器本机管理通道中配置 FFmpeg 重编码器, 入口在设置页[视频播放]'
        : 'ffmpeg 没有产出能播的文件'));
    // ★ 最后一档成功之后,rename 之前**再复查一次取消**:取消可能正好落在
    //   "子进程已经退出(那之后 abort 返回 false,见 runChild 的 done) → rename 还没执行"的窗口里,
    //   而这个窗口里没有任何检查.不查这一下的后果:用户点了取消,界面写着"转出文件已删,不留残件",
    //   缓存 play 桶里却躺着一份完整产物,下次打开直接命中它(等于"取消没取消掉").
    if (cancelled()) {
      await rmRetry(tmp);
      throw new Error((token && token.cancelled) || '已取消');
    }
    /* Q-05 原子提交窗口: rename 前同步标 committing; 期间 cancelPlayJob 直接返回 false,
       不会再出现"取消返回 true 但产物随后落盘". rename 失败复位, 成功后标 committed. */
    taskRegistry.beginPlayCommit(token);
    try {
      await fsp.rename(tmp, out);
    } catch (e) {
      taskRegistry.endPlayCommit(token, false);
      throw e;
    }
    taskRegistry.endPlayCommit(token, true);
    if (commitInfo) {
      const { t, tier, okSize, spd, lastSpeed } = commitInfo;
      // 记一条"转好了":页面下次打开时补一条 toast(用户要求:页面关着时转好的也要说一声)
      notePlayDone(abs, tier, t.stage, okSize, token && token.owner, token && token.taskKey);
      log(`${path.basename(abs)}: 第 ${tier + 1} 档(${t.label})成功, 用时 ${((Date.now() - started) / 1000).toFixed(1)}s, 产物 ${fmtBytes(okSize)}${lastSpeed ? `, 速度 ${lastSpeed}` : ''}`);
      // 前两档是 -c:v copy:正常几十到几百倍速.掉到个位数倍速就是被音轨编码或磁盘拖住了,
      // 直接在日志里说一句, 免得下次又要从头查(用户报"转封装很慢"时这就是第一现场).
      if (tier <= 1 && spd > 0 && spd < 3) {
        log(`${path.basename(abs)}: ⚠ 第 ${tier + 1} 档只有 ${lastSpeed}(视频是原样复制, 正常应该是几十倍速):`
          + '瓶颈通常在(1)音轨编码 (2)源盘被别的程序占着(下载器/播放) (3)目标盘写满速.三条都查一下.');
      }
      if (t !== tries[0]) log(`${path.basename(abs)} 是用'${t.label}'转出来的`);
      // 记下"这一部最后是哪一档转出来的":/api/play/status 靠它说清"到底有没有损耗" --
      // 编码读不出来的时候(少见容器/异常文件)前端只有这一个判据,这就是"乙"兜底.
      // stage 一起存:转完之后 playProg 就删了,前端再问状态时只能从这里拿到档位名字.
      playLoss.set(out, { tier, stage: t.stage, lossy: tier > 0, lossKind: tier >= 2 ? 'both' : (tier === 1 ? 'audio' : '') });
      // 满了按 FIFO 淘汰:已收口到 setPlayLoss 内部 (Q-05), 调用点不再操作容器容量.
      /* 上一档真成了才记(2026-11-13):失败换下一档时不覆盖, 免得一次全失败的尝试
         把"上次成功走的哪条路"抹掉. t.hardware 是硬编档插入时打的标记,
         同属 tier 2 的软/硬两档靠它区分, 不能只看 tier. */
      lastTranscode = {
        engine: t.hardware ? 'hardware' : (tier >= 2 ? 'software' : 'remux'),
        /* hw(2026-11-14): 硬编档的编码器名(NVENC / QSV / AMF ...), 前端直接用它,
           不再回头拼 label -- label 是 "ffmpeg(硬编 NVENC)", 前端再加 "硬件 " 前缀
           会拼出 "硬件 ffmpeg(硬编 NVENC)", 同一件事说两遍还夹个 ffmpeg.
           进程内变量, 加字段不需要兼容旧记录: 改完重启即归零. */
        hw: t.hardware || '',
        stage: t.stage, label: t.label, at: Date.now(),
      };
    }
    log(`已转成可播放的 MP4:${path.basename(abs)} -> ${fmtBytes((await fsp.stat(out)).size)},用时 ${Math.round((Date.now() - started) / 1000)} 秒`);
  } catch (e) {
    await rmRetry(tmp);
    throw e;
  }
  return out;
}

/** 保证转好了再返回(阻塞式,直接 GET /api/play 时用这个).
 *  tkey 可选:给了就把"当前那一档的取消句柄"登记进 playAbort,
 *  这样 /api/play/cancel(显式取消)能一句话杀掉正在跑的 ffmpeg.
 *  ⚠ 同一个 key 已经有任务在飞时**共享同一个任务**(inFlight),不再占第二个队列位 --
 *    前端的状态轮询和后来真的 GET /api/play 走的是同一个转换. */
async function ensurePlayable(abs, st, tkey) {
  const ff = ffmpegPath();
  if (!ff) throw Object.assign(new Error('需要 ffmpeg 才能把这种容器转成可播放的 MP4'), { status: 501 });
  const audioIdx = (tkey && tkey.audioIdx) || 0;
  const force = Boolean(tkey && tkey.force);          // 客户端驱动的强制重编码(见 playTarget 那段)

  const t = playTarget(abs, st, audioIdx, force);
  const hit = playCacheHit(t);
  if (hit) { touchPlayCache(hit); return hit; }

  const key = (tkey && tkey.key) || t.key;
  const existing = inFlight.get(t.key);
  if (existing) return existing;
  /* Q-05: 在第一个 await 之前同步预占 inFlight 与取消 token.
     否则并发请求都能看到 inFlight 为空, 各自通过准入/探测后起多个写同一 out 的任务. */
  const token = { cancelled: '', abort: null, owner: (tkey && tkey.owner) || '', taskKey: t.key };
  playAbort.set(key, token);
  const cancelledError = () => new Error(token.cancelled || '已取消转封装');
  let task;
  task = (async () => {
    try {
      // 只有确实需要起新任务时才做准入. 命中缓存或已有任务直接放行,
      // 避免降低上限后原有产物无法播放, 也避免 /api/play 绕过 /api/play/status 的策略.
      const gate = await admitPlay(path.join(cacheDir(), PLAY_CACHE_SUB), st.size);
      if (!gate.ok && gate.reason !== 'trim') throw playAdmissionError(gate);
      if (token.cancelled) throw cancelledError();
      // 音轨清单(权威口径见 probeAudioInfo):起跑前算一次, 交给 convertPlayable 决定 -map 与档位
      const audios = await probeAudioInfo(abs, st);
      if (token.cancelled) throw cancelledError();
      return withPlaySlot(() => convertPlayable(ff, abs, st, t.shard, t.out, (p) => playProg.set(t.key, p), token, audioIdx, audios, force), t.key);
    } catch (e) {
      // M-08: 流不匹配类失败在服务层清探测缓存, 阻塞与后台两条入口一致自愈.
      healStaleProbes(abs, st, (e && e.message) || '');
      throw e;
    }
  })().finally(() => {
    if (inFlight.get(t.key) === task) inFlight.delete(t.key);
    playProg.delete(t.key);
    if (playAbort.get(key) === token) playAbort.delete(key);
  });
  inFlight.set(t.key, task);
  return task;
}

/** 任务计划类型: transcode = 视频重编码, remux = 只换容器或音轨.
 *  由播放计划与拒绝路径共用的判据决定, 在任务登记时就固定下来;
 *  排队与准备阶段没有 playProg.tier, 不能从进度反推类型.
 *  拿不到计划时返回空串, 由界面显示中性文案, 不默认成转封装. */
function plannedJobKind(abs, st, audioIdx, force, supplied) {
  if (supplied === 'transcode' || supplied === 'remux') return supplied;
  if (force) return 'transcode';
  try {
    const why = playReason(abs, st, [], audioIdx);
    return why && why.videoBad ? 'transcode' : 'remux';
  } catch (_) {
    return '';
  }
}

/** 一个视频现在的转封装状态(前端轮询/取消/托盘都吃这一份).
 *  ⚠ 默认带副作用:没有缓存命中,也没有在跑的任务时, 它会**顺手开一个后台转封装**.
 *     HTTP 层只有 POST /api/play/start 传 start:true; GET /api/play/status 固定 start:false 只读.
 *  ⚠ opts.start === false = **只读档**:只看缓存/在跑的任务, 绝不在这里开新任务.
 *    要它是因为"取消转封装"(/api/play/cancel)也拿这个函数回状态 -- 而它的默认行为是
 *    "没有缓存命中,也没有任务, 就顺手开一个", 于是**取消请求自己把转封装开起来了**:
 *    打开一部浏览器本来就能直播的 mp4,关掉灯箱(前端会发一条 from=nav 的 cancel),
 *    缓存桶里就多出一整份该片的副本(2026-10-16 用户报的, 三个缓存文件反查源文件全是 native=true).
 *    "取消"是减法, 不该产生任何新工作 -- 只读档下没有任务就照实回"没在转".
 */
function playStatus(abs, st, audioIdx = 0, opts) {
  const mayStart = !(opts && opts.start === false);
  const force = Boolean(opts && opts.force);        // 客户端说"这个编码我解不了,请重编码"
  const owner = (opts && typeof opts.owner === 'string') ? opts.owner : '';
  const isOwned = (rec) => !!(owner && rec && rec.owner === owner);
  const t = playTarget(abs, st, audioIdx, force);
  const hit = playCacheHit(t);
  if (hit) {
    touchPlayCache(hit);          // 有人要看这部片了 -> 记一次"最近用过"(见 touchPlayCache)
    const lost = playLoss.get(hit) || playLoss.get(t.out);
    return lost ? { ready: true, converting: false, ...lost } : { ready: true, converting: false };
  }
  const ff = ffmpegPath();
  if (!ff) return { ready: false, converting: false, error: '需要 ffmpeg 才能把这种容器转成可播放的 MP4' };

  let job = playJobs.get(t.key);
  if (job && job.cancelled) {
    // 取消记录**只认显式重试**: 前端带 retry=1 的那三种"人明确要看"的调用
    // (打开该片 / 点[重新转封装] / 从后台切回前台). 不再按时间放行, 原因见下面.
    // ★ 旧行为(2026-10-17 实测): 当时有个"取消宽限期"常量(10 秒), 满 10 秒之后**任何一次**
    //   查询都会放行 -- 那个常量已随这条旧行为一起删掉, 现在不存在"等一会儿就自动重开"这回事.
    //   而"查询"是不分来源的: 浏览器标签在后台被节流时, 那一次迟到的轮询就把用户刚取消的任务
    //   重新拉起来, 一路转完并落进缓存(实测: 取消 11 秒后一次普通查询 -> converting:true,
    //   日志多一行"开始后台转封装", 最后 ready:true tier=2). "还在问"不等于"要重开".
    // 最后一个条件:上一次任务还在收尾(inFlight 里还有)时先别起第二个,免得两个任务抢同一个产物.
    if (!(opts && opts.retry) || inFlight.has(t.key)) {
      /* T-20261230-16 (M-11): 阻塞路径按 TTL 保留取消记录后, 只读查询遇到旧键的取消记录时,
         若另一键 (force/普通) 上仍有活跃任务在跑, 应如实回报该任务 (converting), 不被旧记录遮蔽. */
      if (!mayStart) {
        const otherCancelledKey = playTarget(abs, st, audioIdx, !force).key;
        const ojC = playJobs.get(otherCancelledKey);
        if (ojC && !ojC.cancelled && !ojC.error) {
          ojC.lastSeen = Date.now();
          const prC = playProg.get(otherCancelledKey) || {};
          return {
            ready: false, converting: true,
            forced: !!ojC.force,
            owned: isOwned(ojC),
            kind: (ojC.kind === 'transcode' || ojC.kind === 'remux') ? ojC.kind : '',
            taskKey: otherCancelledKey,
            seconds: Math.round((Date.now() - (ojC.startedAt || Date.now())) / 1000),
            tier: (typeof prC.tier === 'number' ? prC.tier : null),
            stage: prC.stage || '',
            pct: (typeof prC.pct === 'number' ? prC.pct : null),
            speed: prC.speed || '',
            ...playQueueInfo(t.key),
          };
        }
      }
      return {
        ready: false, converting: false, cancelled: true,
        cancelledFrom: job.cancelFrom || '', error: job.cancelled,
        owned: isOwned(job),
        kind: (job.kind === 'transcode' || job.kind === 'remux') ? job.kind : '',
        taskKey: t.key,
      };
    }
    playJobs.delete(t.key);
    // ★ 记录已经作废, 下面那段"任务还在跑"的分支不许再拿它返回 converting:true --
    //   以前 job 一直留着, 于是"取消之后"的第一次查询会回一句假的"正在转"
    //   (而且 seconds 还在涨,任务表里却什么都没有), 要靠下一次轮询才真的好起来.
    job = null;
  } else if (job && job.error) {
    // 失败记录:默认当"负缓存"用(前端 1.5 秒轮一次,不能每次轮询都重开一遍 ffmpeg),
    // 但**必须**留两个出口,否则表现就是"这部片废了":
    //   ① 过了 PLAY_ERR_TTL_MS 就能再试;
    //   ② 显式重试(opts.retry,前端那颗"重新转封装"按钮)立刻忽略负缓存.
    // 以前这里什么都不判,记录只靠 5 分钟的 PLAY_JOB_TTL_MS 才删 -- 一次瞬时失败(盘临时满,
    // 源文件被占,看门狗判死)之后,用户点"重新转封装"完全没反应,只能重启服务.
    const age = Date.now() - (job.failedAt || job.startedAt);
    if (!(opts && opts.retry) && age < PLAY_ERR_TTL_MS) {
      // M-08: 状态查询读到失败记录时同样触发一次自愈 (幂等), 旧记录也能清掉过期探测缓存.
      healStaleProbes(abs, st, job.error);
      return { ready: false, converting: false, error: job.error, owned: isOwned(job) };
    }
    playJobs.delete(t.key);
    job = null;                       // ★ 同上:显式重试必须**这一次**就把新任务起起来
  }
  // ★ 另一个键上正在跑的任务只对"普通只读查询"如实回报 (T-20261226-02 D1).
  //   force 与普通用两把独立键. 普通只读轮询遇到别人的强制任务时照实回报, 避免误以为空闲
  //   又起一个普通任务. 但 force=1 的客户端需要自己的 H.264 产物, 不能被普通键任务盖住:
  //   否则显式 POST start?force=1 会被吞成 converting:true, 普通任务结束后 force 键既无
  //   缓存也无任务, 前端就永久空转. 普通客户端显式 start 时也应启动自己的键. 因此只在
  //   !force && !mayStart 时看 otherKey.
  if (!job && !force && !mayStart) {
    const otherKey = playTarget(abs, st, audioIdx, !force).key;
    const oj = playJobs.get(otherKey);
    if (oj && !oj.cancelled && !oj.error) {
      oj.lastSeen = Date.now();                   // 有人在问 -> 状态条据此知道"这条正在被看"(idleSec)
      const pr2 = playProg.get(otherKey) || {};
      return {
        ready: false, converting: true,
        forced: !!oj.force,                       // 前端据此知道那一次是重编码(文案说"转码")
        owned: isOwned(oj),
        kind: (oj.kind === 'transcode' || oj.kind === 'remux') ? oj.kind : '',
        taskKey: otherKey,
        seconds: Math.round((Date.now() - (oj.startedAt || Date.now())) / 1000),
        tier: (typeof pr2.tier === 'number' ? pr2.tier : null),
        stage: pr2.stage || '',
        pct: (typeof pr2.pct === 'number' ? pr2.pct : null),
        speed: pr2.speed || '',
        ...playQueueInfo(t.key),
      };
    }
  }
  if (job) {
    job.lastSeen = Date.now();      // 有人在问 -> 状态条据此知道"这条正在被看"(idleSec, 见 playJobsSnapshot)
    // pct 用 null 表示"还不知道"(没拿到时长 / 刚开始):前端看到 null 就退回"已等 N 秒"
    const pr = playProg.get(t.key) || {};
    return {
      ready: false, converting: true,
      owned: isOwned(job),
      kind: (job.kind === 'transcode' || job.kind === 'remux') ? job.kind : '',
      taskKey: t.key,
      seconds: Math.round((Date.now() - job.startedAt) / 1000),
      tier: (typeof pr.tier === 'number' ? pr.tier : null),
      stage: pr.stage || '',
      pct: (typeof pr.pct === 'number' ? pr.pct : null),
      speed: pr.speed || '',
      ...playQueueInfo(t.key),
    };
  }
  // 产物已经在缓存里(别的进程/上一轮转好的)就不再起任务:playCacheHit 上面已经判过,
  // 走到这里说明确实没有,可以开始转.
  // ★ 只读档到这儿必须**掉头**:下面那三行就是"起一个新任务"(登记 + 打日志 + 排队转).
  //   取消/状态条那两条路只是来问状态, 问状态不该产生工作.
  if (!mayStart) return { ready: false, converting: false };
  const rec = {
    startedAt: Date.now(), lastSeen: Date.now(), error: '', cancelled: '',
    rel: toRel(abs), abs, audioIdx, force, owner,
    kind: plannedJobKind(abs, st, audioIdx, force, opts && opts.kind),
  };
  playJobs.set(t.key, rec);
  log(`开始后台转封装:${path.basename(abs)}(${fmtBytes(st.size)})`
    + `${force ? '(客户端报解不了,强制重编码)' : ''}${taskRegistry.getPlayWaiting() ? `,前面还有 ${taskRegistry.getPlayWaiting()} 个排队` : ''}`);
  const task = ensurePlayable(abs, st, { key: t.key, job: rec, audioIdx, force, owner });
  // 取消/判死时 task 会 reject:这里必须挂一个接收者,否则就是一条 unhandledRejection(会打日志吓人)
  task.then(
    () => { playJobs.delete(t.key); },
    (e) => {
      const msg = (e && e.message) || '转封装失败';
      if (rec.cancelled) {
        log('后台转封装已取消:', path.basename(abs), rec.cancelled);
      } else {
        rec.error = msg;
        rec.failedAt = Date.now();     // playStatus 的负缓存按它算时效(见 PLAY_ERR_TTL_MS)
        healStaleProbes(abs, st, msg);
        log('后台转封装失败:', path.basename(abs), msg);
      }
      // cancelled 残留也要有 TTL,不能一直挂在表里让状态永远返回"已取消"
      setTimeout(() => { if (playJobs.get(t.key) === rec) playJobs.delete(t.key); }, PLAY_JOB_TTL_MS);
    },
  );
  // ★ 这一发回包要**当场就说清"在排队"**(2026-10-17 实测): 记录刚建,任务还没进 playQueue
  //   (ensurePlayable 里是异步才 push 的), 所以 playQueueInfo 这时算出来 waiting=false --
  //   前端第一屏就会空一下, 1.5 秒后才变成"排队中".这里按"槽位已满 + 自己还没进度"补上.
  const qi = playQueueInfo(t.key);
  if (qi.waiting !== true && !playProg.has(t.key) && taskRegistry.getPlayActive() >= PLAY_CONCURRENCY) {
    qi.waiting = true;
    qi.ahead = 0;
    const bk = runningBlocking();
    if (bk) qi.blocking = bk;
  }
  return { ready: false, converting: true, owned: isOwned(rec), seconds: 0, tier: null, stage: "", pct: null, speed: "", ...qi };
}

  /** F-01 (T-20261230-01): 编码名 -> 纯文本界面标签.
   *  已知映射表命中的标签保持原样 (H.264 / H.265 / AAC / AC-3 等);
   *  未知编码只在大写后仍是安全短串时返回, 含 HTML 元字符或超长时回退通用标签.
   *  标签会进入提示区文案, 不能把任意 CodecID 原样当作 HTML 片段下发. */
  const LABEL_MAX = 24;
  const LABEL_TEXT_RE = /^[A-Za-z0-9 ._+\-():]+$/;
  const CODEC_TEXT_RE = /^[A-Za-z0-9._+\-]+$/;
  function codecLabel(raw, labels, fallback) {
    const codec = String(raw == null ? '' : raw).trim();
    if (!codec) return '';
    const low = codec.toLowerCase();
    const mapped = labels && Object.prototype.hasOwnProperty.call(labels, low) ? labels[low] : null;
    if (typeof mapped === 'string' && mapped.length <= LABEL_MAX && LABEL_TEXT_RE.test(mapped)) return mapped;
    const upper = codec.toUpperCase();
    if (upper.length <= LABEL_MAX && CODEC_TEXT_RE.test(upper)) return upper;
    return fallback;
  }

/** 这个文件在网页里播,**选中的那条音轨**会损失什么 / 有什么编码.
 *  ⚠ 音轨清单必须由调用方传进来(来自 probeAudioInfo):让这里自己去 mediaTracks 拿,
 *    .ts/.avi/.wmv 会只有第一条, 于是"面板说无损,实际转出来是音频有损"(v4.1 复A 里点过). */
function playReason(abs, st, audios, audioIdx = 0) {
  const t = mediaTracks(abs, st);
  const list = audios || (t.audio ? [{ index: 0, codec: t.audio, channels: t.channels || 0 }] : []);
  const sel = list[audioIdx] || null;
  const audio = sel ? sel.codec : null;
  const video = t.video || null;
  const aLow = audio ? String(audio).toLowerCase() : '';
  const vLow = video ? String(video).toLowerCase() : '';
  return {
    // containerBad = 容器本身浏览器就不认(和里面的编码无关):.mkv/.ts/.avi/.wmv 这一类
    containerBad: !isNativeVideoExt(abs),
    audio, video,
    audioBad: !!audio && !MP4_NATIVE_AUDIO.has(aLow),
    videoBad: !!video && !videoTrackOk(video),
    // T-20261226-02: capability preflight needs the real video dimensions (MediaCapabilities).
    videoWidth: Number(t.width) || 0,
    videoHeight: Number(t.height) || 0,
    // 位深提示(不参与"能不能直出"):High 10 / 4:2:2 / 4:4:4 的 H.264 在**老/弱**浏览器上
    // 可能解不了(本机 Chrome 能放, 见 videoTrackOk 那段实测).面板可以据此写一句提醒.
    videoProfileBad: badAvcProfile(t.vprofile),
    audioLabel: audio ? codecLabel(audio, AUDIO_LABELS, '未知') : '',
    videoLabel: video ? codecLabel(video, VIDEO_LABELS, '未知') : '',
    // 音轨清单(前端音轨菜单直接用它;字段与 probeAudioInfo 一致, 前端不用再映射一次)
    audios: list.map((x, i) => {
      const cc = String((x && x.codec) || '').toLowerCase();
      // ★ copy = 这一条音轨在**本次**转封装里能不能被原样复制(2026-10-18, 选择屏的 badge 用).
      //   两层判据, 缺一层就会说假话:
      //     ① 视频这一档不重编码 -- 视频要重编码时音轨会被一起换掉(见 playPlan 的 video 档),
      //        那时"这条轨无损"没有意义;
      //     ② 这条轨的编码在浏览器白名单里(MP4_NATIVE_AUDIO).
      //   读不出 codec 一律 false: 宁可不说, 也不要承诺一个没验过的"无损".
      //   ⚠ 只给"选择屏 badge"用; 这个文件能不能**直出**仍然只看 rawPlayable/playPlan,
      //     别拿这个字段当播放判据.
      //   ⚠ force=1(整片重编码)那条路这里算不出"强制", 所以前端在 kind==='transcode' 时
      //     会把所有行统一写成"会转成 AAC"(那时 force 也一定是 true).
      const vOk = !t.video || videoTrackOk(t.video);
      return {
        index: i, codec: x.codec || '', codecName: x.codecName || '', channels: x.channels || 0,
        channel_layout: x.channel_layout || '', lang: x.lang || '',
        title: x.title || '', def: !!x.def,
        // 码率(bps): box 解析那条单轨分支给不出(0), 只有走过 ffprobe 的才有
        bitRate: Number(x.bitRate) || 0,
        copy: !!(cc && vOk && MP4_NATIVE_AUDIO.has(cc)),
      };
    }),
    audioIdx,
    // 字幕轨(3.3):只报"有几条,各是什么编码,能不能抽成 vtt",内容一个字都不读.
    // 前端据此决定字幕菜单里列几行,哪一行写成"只能提取成 .vtt"(图片字幕).
    // 目前只解析到前 4 条编码(见 mp4Tracks/mkvReadTracks 里的 subs),所以超出部分的
    // codec 是空字符串 -- 前端对空 codec 一律按"能试"处理.
    subCount: t.subCount || 0,
    subs: (t.subs || []).map((c, i) => ({
      index: i, codec: c, image: BITMAP_SUBS.has(String(c).toLowerCase()),
    })),
  };
}

/** 这个文件在**网页里播**会损失什么 -- 灯箱那颗"用播放器打开"按钮据此决定显不显示(只在有损时出现),
 *  面板里的警告文案(B4/B5)也用它.判据和 convertPlayable 的三档一一对应:
 *    direct  浏览器直出,原样播                 -> 无损
 *    remux   只换个壳(-c copy),码流一个字节没动 -> 无损
 *    audio   视频复制,音轨换成 AAC             -> **音频有损**
 *    video   视频重编码(音轨一起被换)          -> **视频有损**
 *    av      视频和音轨都得换                    -> 两路都有损
 *    unknown 读不出编码(少见容器/异常文件)      -> 先按"无损"处理(按钮不出现),
 *            真转完时按实际档位回填(见 playStatus 的 lossy)-- 这就是"乙"兜底. */
function playPlan(abs, st, audios, audioIdx = 0) {
  if (rawPlayable(abs, st, audioIdx)) return { code: 'direct', lossy: false, lossKind: '' };
  const t = mediaTracks(abs, st);
  const list = audios || (t.audio ? [{ index: 0, codec: t.audio }] : []);
  // ⚠ 不兜底到第 0 条:越界由 clampAudioIdx 在接口层保证不会发生.兜底会把
  //   "面板说无损" 和 "实际按别的音轨转封装" 这两件事对不上(正是要防的那种静默不一致).
  const sel = list[audioIdx] || null;
  if (!t.video && !sel) return { code: 'unknown', lossy: false, lossKind: '' };
  const vBad = t.video ? !videoTrackOk(t.video) : false;
  const aBad = (sel && sel.codec) ? !MP4_NATIVE_AUDIO.has(String(sel.codec).toLowerCase()) : false;
  if (vBad && aBad) return { code: 'av', lossy: true, lossKind: 'both' };
  if (vBad) return { code: 'video', lossy: true, lossKind: 'video' };
  if (aBad) return { code: 'audio', lossy: true, lossKind: 'audio' };
  // 容器不认但编码都还好(MKV/TS 里放 H.264 + AAC 很常见):第 1 档就能搞定,画质音质一模一样
  return { code: 'remux', lossy: false, lossKind: '' };
}

  return {
    playFingerprint, playTarget, touchPlayCache, playCacheHit, makePlayProgress,
    convertPlayable, ensurePlayable, playStatus, playReason, playPlan,
    healStaleProbes,
    getLastTranscode: () => lastTranscode,
    getFpCache: () => fpCache,
  };
}

module.exports = { createPlayService };
