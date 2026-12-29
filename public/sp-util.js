/* LanShelf 前端纯工具函数 (T-20261216-16 第 1 片, T-20261216-17 第 2 片, T-20261216-21 第 3 片, T-20261216-22 第 4 片).
   从 public/index.html 主脚本原样迁出, 由 index.html 在主脚本前以经典 script 载入.
   本文件只含无副作用, 不触达 DOM / SP / 状态的纯变换: NAME_JUNK, prettyName,
   commonNamePrefix, extSubLabels, spCacheAgo, spFsBar, spMoreIcon (第 1 片),
   第 2 片的 30 个纯变换 (格式, 名字/权限文本, pick 选择器, 单位换算等), 第 3 片的
   SUB_CODEC_NAME / subCodecName / AUDIO_CODEC_NAME / audioCodecText / spEsc / spUsersBrief,
   第 4 片的语言/音频标签 (LANG_NAME / ZH_HANS_RE / ZH_HANT_RE 与 subLabel / unsupToastText /
   unsupTitleText / langName / subLangName / zhHintFromTitle / langHintOfLabel / audioLabelOf /
   audioTrackParts / audioBadges / pickInitialAudio). T-20261218-01 新增数值框规格表
   SP_NUM_SPECS 与纯解析/属性函数 spNumCheck / spNumAttrs.
   维护约定: 函数体与调用点契约不变; 改动须同步 public/index.html 调用方与 test/sputilcheck.mjs. */
'use strict';

/** 把"发布站式的文件名"清洗成能认的片名(2026-10-17 用户要求, 只用于**显示**):
 *    [示例影片].2023.1080p.BluRay.Remux.AVC.TrueHD.7.1.2.Audio-RELEASE.mp4  ->  示例影片 (2023)
 *  规则(宁可少删):
 *    ① 去扩展名 / 去开头的 [组名] / 去中间成对的 [..] 段;
 *    ② 按 . _ 空格切段, **遇到第一个"已知标记段"就停** -- 后面全是分辨率/来源/编码/音轨;
 *       (中文段不在标记表里, 所以 赛博朋克.边缘行者 不会被删掉)
 *    ③ 年份: 取**最后**一个 4 位数, 且它前面还得有片名(1917.2019 不能被误删成空);
 *    ④ 清洗后不足 2 个字符 -> 退回原名(宁可用原名, 也不要变成一个莫名其妙的两字标题).
 *  ⚠ 文件名/缓存键/下载名一律用原名, 这里只影响"给人看的那几处". */
const NAME_JUNK = new Set([
  '2160p', '1080p', '1080i', '720p', '480p', '4k', 'uhd', 'hdr', 'hdr10', 'sdr', 'dovi', 'dv',
  'bluray', 'blu-ray', 'bdrip', 'brrip', 'web-dl', 'webdl', 'webrip', 'hdtv', 'dvdrip', 'remux', 'repack',
  'x264', 'x265', 'h264', 'h265', 'hevc', 'avc', 'av1', '10bit', '8bit', '60fps', '24fps', '50fps',
  'truehd', 'dts', 'dts-hd', 'ma', 'atmos', 'ac3', 'eac3', 'ddp', 'dd', 'aac', 'flac', 'lpcm', 'opus',
  'nf', 'amzn', 'dsnp', 'hulu', 'atvp', 'hmax',
]);
function prettyName(input) {
  let s = String(input || '').split('/').pop() || '';
  const raw = s.replace(/\.[A-Za-z0-9]{1,5}$/, '');            // ① 去扩展名
  // ① 开头的方括号有两种意思, 必须分开处理:
  //     [示例影片].2023.1080p...  -> 括号里是**片名**(后面紧跟年份), 留着;
  //     [Group] Movie 2023    -> 括号里是组名, 丢掉.
  let prefix = '';
  let rest = raw;
  const mb = /^\[([^\]]+)\]\s*/.exec(raw);
  if (mb) {
    rest = raw.slice(mb[0].length);
    if (/^[._\s]*(19|20)\d{2}([^0-9]|$)/.test(rest)) prefix = mb[1].trim();
  }
  s = rest.replace(/\[[^\]]*\]/g, ' ')                         // ① 中间的 [1080p][HEVC]
    .replace(/\s+/g, ' ').trim();
  const parts = (prefix ? [prefix] : []).concat(s.split(/[._\s]+/).filter(Boolean));
  const kept = [];
  for (const p of parts) {
    if (NAME_JUNK.has(p.toLowerCase())) break;                  // ② 遇到第一个标记段就停
    kept.push(p);
  }
  if (!kept.length) return raw;
  // ③ 年份: 最后一个 4 位数, 且前面还有片名(所以 1917.2019 -> 1917 (2019))
  let year = '';
  for (let i = kept.length - 1; i >= 1; i--) {
    if (/^(19|20)\d{2}$/.test(kept[i])) { year = kept[i]; kept.splice(i, 1); break; }
  }
  let out = kept.join(' ').trim();
  if (year) out = (out ? out + ' ' : '') + '(' + year + ')';
  return out.length >= 2 ? out : raw;                            // ④ 兜底
}

/** 一批名字的公共前缀, 截到**最后一个分隔符**(别剪出 "片名.2023.BluRay.ch" 这种半个词).
 *  少于两个名字就返回 ''(单个名字没有"公共"可言, 交给视频名那条前缀去剪). */
function commonNamePrefix(names) {
  const list = (names || []).map((x) => String(x || '')).filter(Boolean);
  if (list.length < 2) return '';
  let p = list[0];
  for (let k = 1; k < list.length; k++) {
    const s = list[k];
    let i = 0;
    while (i < p.length && i < s.length && p[i].toLowerCase() === s[i].toLowerCase()) i++;
    p = p.slice(0, i);
    if (!p) return '';
  }
  let cut = -1;
  for (let i = 0; i < p.length; i++) if ('.-_ '.indexOf(p[i]) >= 0) cut = i;
  return cut >= 0 ? p.slice(0, cut + 1) : '';
}

/** 外挂字幕在菜单里显示成什么(2026-10-18, 用户贴图问"这正常吗"的那个):
 *  剪掉**和视频同名**的那段前缀, 只留能区分的一截(`.chs.srt` / `.cht.srt` / `eng.ass`).
 *  为什么必须剪: 一部片旁边常有十几个 `X.chs.srt` / `X.cht.srt` / `X.eng.ass`, 而菜单那一行是
 *  **尾部省略号** -- 全长名字一显示, 17 行长得一模一样, 用户根本挑不出来.
 *  剪不动(名字和视频完全没同源)就退到"这批字幕的公共前缀"再剪一次; 还剪不动就原样返回,
 *  宁可不剪也别剪出半截词. 剪出来的尾巴短于 2 个字也算"没剪出东西", 同样回原样.
 *  base = 视频名(去扩展名), names = 这一批外挂字幕的文件名. */
function extSubLabels(names, base) {
  const list = (names || []).map((x) => String(x || ''));
  const cpre = commonNamePrefix(list);
  /* 两条前缀: ① 视频名(任意长度都行 -- 它就是这个文件的真名, 剪掉不会有歧义);
     ② 这批字幕的公共前缀(**至少 4 个字**才用: 公共前缀常常只有一两个字符, 拿它剪会剪出残渣). */
  const bases = [String(base || '')];
  if (cpre && cpre.length >= 4) bases.push(cpre);
  return list.map((n) => {
    for (const b of bases) {
      if (!b || n.length <= b.length) continue;
      if (n.slice(0, b.length).toLowerCase() !== b.toLowerCase()) continue;
      const tail = n.slice(b.length).replace(/^[\s._-]+/, '');
      /* 剪出来的这一截得**还能区分**: 带扩展名(chs.srt / eng.ass)或者够长(十几个字符)才用;
         只剩一个 "sup" / "srt" 这种纯扩展名时不剪 -- 那行会变成"看不出是哪个文件", 还不如写全名. */
      if (tail.indexOf('.') >= 0 || tail.length >= 8) return tail;
    }
    return n;
  });
}

/** 相对时间(缓存页那两行读数专用): 30 天内说"n 天前/后", 更久就说日期.
 *  不引第三方库, 也不用 toLocaleString -- 那个在不同浏览器上时区/格式都不一样. */
function spCacheAgo(ms) {
  const diff = Number(ms) - Date.now();
  const fut = diff > 0;
  const a = Math.abs(diff);
  const min = Math.round(a / 60000);
  if (min < 1) return '刚刚';
  /* 30 天以上报日期(2026-10-27 补): 这段的注释一直写着"更久显示日期", 实现却只有
     "N 天前" -- 一年前那趟清理会显示"365 天前", 读的人还得自己换算.
     只处理过去那一侧: 下次检查永远在 6 小时以内, 未来不会有 30 天的读数. */
  if (!fut && min >= 43200) {
    const d = new Date(Number(ms));
    const p2 = (v) => (v < 10 ? '0' + v : String(v));
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }
  let s;
  if (min < 60) s = min + ' 分钟';
  else if (min < 1440) s = Math.round(min / 60) + ' 小时';
  else s = Math.round(min / 1440) + ' 天';
  return fut ? s + '后' : s + '前';
}

/** 全屏工具条 + 窄档 .. 菜单 (2026-11-12 抽公共, 两个分区共用).
 *  抽取前两处各拼一遍(日志 / 审计), 差异只有下面这几个参数, 其余逐字相同.
 *  ⚠ 输出必须与抽取前**逐字一致**: setcheck 有 439 条按 rect 量的断言, 多一个文本节点
 *    就可能挪 1px. 改完用 `.snap-fsbar.mjs` 抓 bar/menu 的 outerHTML 做 diff.
 *  顺序固定: h2 / src? / segBar? / grow / copy / dl / reload / clear? / follow / more / exit.
 *  日志没有 clear, 审计没有 src 与 segBar -- 缺省即不渲染, 不留占位节点.
 *  ⚠ 这里只许产出**中性按钮**. data-a 是运行时拼的(k + '-copy'), tierlint 的正则只认
 *    字面量, 所以本函数产出的按钮进不了"档位 == 弹窗档"的对账表. 要加红键必须像 clearBtn
 *    那样由调用方以字面量传进来. tierlint 有一条元检查专门盯这条约束. */
function spFsBar(o) {
  const k = o.k;
  return '<div class="lg-bar">'
    + '<h2>' + o.title + '</h2>'
    + (o.src ? '<span class="lg-src">' + o.src + '</span>' : '')
    + (o.segBar || '')
    + '<span class="lg-grow"></span>'
    + '<button type="button" class="sp-btn" data-a="' + k + '-copy">复制全部</button>'
    + '<button type="button" class="sp-btn" data-a="' + k + '-dl">下载</button>'
    + (o.followBar || '')
    + '<button type="button" class="sp-btn" data-a="' + k + '-reload">重新载入</button>'
    + (o.clear || '')
    + '<button type="button" class="sp-btn lg-more" data-a="' + k + '-more"'
    + ' aria-label="更多操作" aria-haspopup="true" aria-expanded="false"'
    + ' aria-controls="' + o.menuId + '">' + spMoreIcon() + '</button>'
    + '<button type="button" class="sp-btn lg-exit" data-a="' + k + '-big"'
    + ' aria-pressed="true">退出全屏</button>'
    + '</div>'
    /* 菜单只放"工具条上没有的": 复制 / 下载 / 清空(+ 日志的来源分段).
       ⚠ 别把 [重新载入] 或 [跟随] 再加回来: 2026-11-12 用户报的就是这个 --
         [重新载入] 常驻工具条后, 菜单里还留着一颗, 同屏两处境同名按钮;
         [自动滚动] 与工具条的 [跟随] 更是同一个开关的两种叫法, 看着像两个功能.
         判据: 这一项在工具条上还看得见, 就不进菜单. */
    + '<div class="lg-menu" id="' + o.menuId + '">'
    + '<div class="lg-mgrp">' + o.menuGrp + '</div>'
    + (o.segMenu || '')
    + '<button type="button" class="sp-btn" data-a="' + k + '-copy">复制全部</button>'
    + '<button type="button" class="sp-btn" data-a="' + k + '-dl">下载</button>'
    + (o.clear || '')
    + '</div>';
}

/** 工具条的 [⋮] 图标(2026-11-12 定案, 替掉原来的两个半角句点 "..").
 *  两个句点在 40px 工具条里既不像图标也不像省略号, 还会被不同字体的 baseline 带偏.
 *  这里用 SVG: 宽高完全可控, 走 flex 就能居中, 不依赖字体斜度. */
function spMoreIcon() {
  return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">'
    + '<circle cx="12" cy="5" r="1.7" fill="currentColor"/>'
    + '<circle cx="12" cy="12" r="1.7" fill="currentColor"/>'
    + '<circle cx="12" cy="19" r="1.7" fill="currentColor"/></svg>';
}

/* ---- 第 2 片 (T-20261216-17): 以下函数自 public/index.html 原样迁出, 行为不变 ---- */

/* ------------------------------------------------------------ formatting */
function fmtSize(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return (n >= 100 ? n.toFixed(0) : n.toFixed(n >= 10 ? 1 : 2)) + ' ' + u[i];
}
function fmtTime(ms) {
  if (!ms) return '';
  const d = new Date(ms), p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtDur(s) {
  if (!isFinite(s) || s <= 0) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const p = (v) => String(v).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${m}:${p(x)}`;
}

/** "所在子文件夹":搜索是跨目录的,列表里光看名字不知道这条结果来自哪.
 *  rel 是相对根目录的路径,去掉最后一段就是它所在的子文件夹(根目录下的直接给空). */
function parentOf(rel) {
  const r = String(rel || '');
  const i = r.lastIndexOf('/');
  return i > 0 ? r.slice(0, i) : '';
}

/** 名字太长就中间省略(**保住后缀**):[很长的名字...xxx.mkv] */
function truncMid(s, max) {
  const t = String(s || '');
  if (t.length <= max) return t;
  const tail = 9;                                  // 后缀 + 一两个字符:后缀一定看得见
  return t.slice(0, Math.max(1, max - tail - 1)) + '...' + t.slice(-tail);
}

/** 取后缀(Beta.ts -> ts).给 remuxReason 报"哪种容器不认"用,取不到返回空串. */
function fileExt(name) {
  const base = String(name || '').split('/').pop() || '';
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(base);
  return m ? m[1] : '';
}

/** 挂不上的那一条到底是什么格式(给 badge 后面那句 toast / title 用).
 *  服务端只给 name/kind/why(见 probeExtSubs), 所以按后缀认:
 *    .sup = PGS(蓝光位图字幕的封装);  .idx/.sub = VobSub(DVD 位图) -- 但**单独一个 .sub
 *    也可能是 MicroDVD 文本**, 服务端自己都只敢标 maybe-image, 所以文案里要写"可能是";
 *    其余(.smi/.sami/.ttxt)不认识就是大写后缀. */
function unsupWhat(s, why) {
  const e = (String((s && s.name) || '').toLowerCase().match(/\.([^.]+)$/) || [])[1]
    || String((s && s.kind) || '').toLowerCase();
  if (why === 'image' || why === 'maybe-image') {
    if (/^(sup|pgs)$/.test(e)) return 'PGS';
    if (/^(idx|sub)$/.test(e)) return 'VobSub';
    if (/^dvb$/.test(e)) return 'DVB';
    return '位图';
  }
  return e ? e.toUpperCase() : '这种';
}

/** 音轨码率人话:640kbps / 1.5Mbps.拿不到(或 0)就是空串 -- 老服务端没有这个字段
 *  (bot 解析的单轨分支也永远给 0), 界面必须**什么都不写**, 不许出现 "undefinedkbps".
 *  服务端给的是 bps(ffprobe 原样), 这里换算:>= 1000kbps 就写 Mbps, 一位小数. */
function audioBitrateText(t) {
  const bps = Number(t && t.bitRate) || 0;
  if (!(bps > 0)) return '';
  const kbps = bps / 1000;
  if (kbps >= 1000) return (Math.round(kbps / 100) / 10) + 'Mbps';
  return Math.round(kbps) + 'kbps';
}

function spBgChipPick(d) {
  if (!d || !('jobs' in d)) return null;
  const jobs = Array.isArray(d.jobs) ? d.jobs : [];
  const map = new Map();
  /* T-20261229-05: 以完整任务键为 Map 键; 旧回包没有 taskKey 时退回 rel, 同文件多任务不再互相覆盖. */
  for (const j of jobs) {
    if (!j) continue;
    const k = j.taskKey ? String(j.taskKey) : (j.rel ? String(j.rel) : '');
    if (k) map.set(k, j);
  }
  return {
    map,
    totals: { queue: d.queue || 0, active: d.active || 0, max: d.max || 0 },
  };
}

function spSearchCfgPick(d) {
  const p = {};
  for (const k of ['cfg', 'defaults', 'effective', 'envLocked', 'envValues', 'file', 'probed']) {
    if (k in d) p[k] = d[k];
  }
  return p;
}

function spSridxPick(d) {
  const st = (d && d.status) || {};
  const p = {};
  for (const k of ['scanning', 'dirsDone', 'pendingDirs', 'indexed', 'dirs', 'indexBytes',
    'indexSavedAt', 'scanError', 'indexMaintained', 'indexCoversRoots', 'rootNames',
    'indexFile', 'stale', 'engineApplied', 'enginePendingRestart', 'lastQuery', 'engine']) {
    if (k in st) p[k] = st[k];
  }
  return p;
}

function spEverythingPick(d) {
  const ev = (d && d.status && d.status.everything) || {};
  const p = {};
  for (const k of Object.keys(ev)) p[k] = ev[k];
  return p;
}

function spAdmPick(d) {
  const p = {};
  for (const k of Object.keys(d || {})) p[k] = d[k];
  return p;
}

function spThumbPick(d) {
  const p = {};
  /* Q3 四细分 (2026-12-14): auto 从布尔变成四类对象, scope / keepUnit / keepValue
     三个顶层字段已从接口消失 -- 它们不再需要进 skip 集合.
     ⚠ 这里列的是"接口会下发但不属于本域"的键, 不是"历史上曾经有过的键".
       留着已消失的键会让人以为接口还在发它们. */
  const skip = new Set(['auto', 'videoSecond',
    'lastClean', 'lastCleanRemoved', 'lastCleanFreed', 'lastCleanKept',
    'nextCleanAt', 'convActive']);
  for (const k of Object.keys(d || {})) if (!skip.has(k)) p[k] = d[k];
  return p;
}

/* ---------------------------------------------------------------- 用户名单(权限)
   三种状态, 和 server.js canAccessOne 一一对应:
     users 字段不存在 -> 所有人可见
     users: []        -> 仅本机
     users: [a, b]    -> 只有这些账号
   ⚠ 旧窗口那边是"勾选框 + 全不勾时问一句'将仅本机可见'", 也就是**丢掉了"所有人可见"这一档**
     (一保存就把名单写成了具体账号, 以后新加的账号进不来). 这里改成三选一, 把三档显式摆出来. */
function spUsersText(users) {
  if (users === undefined || users === null) return '所有人可见';
  if (!Array.isArray(users) || !users.length) return '仅本机';
  // 分隔符 2026-10-24 定案: 逗号去掉, 名单读起来是一个短序列而不是一句话("alice bob").
  // 已知边界: 用户名本身带空格时理论上会混("mary ann" + "john"), 实际账号都是
  // "alice / 客厅平板"这类无空格风格, 用户知情后拍板照改.
  return users.join(' ');
}

function spSize(b) {
  const n = Number(b) || 0;
  if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

/** 目录层骨架(2026-11-01 用户点单): /api/browse 回来之前先铺同尺寸灰块, 而不是一行"读取中...".
 *  为什么: 进目录层要发一次请求(本地实测约 300ms, 大盘 / 局域网更久), 原来这段时间内容区
 *  是空的 -- 卡片全部消失再出现, 观感是"闪一下". 灰块结构照抄真卡, 替换时零位移.
 *  数量写死 8(网格) / 6(列表): 目的只是"铺满一屏"; 精确跟随列数 / 屏高要多读一次布局,
 *  等于为占位符强制回流一次, 不划算.
 *  ⚠ 不许加 data-a / tabindex / role, 也不许挂 .sel / .ushid 这类状态类: 骨架不是可操作
 *    对象, 混进动作表会让 setcheck 的"动作覆盖率对账"把它们当成漏接的按钮.
 *  ⚠ 列表骨架的 .sp-sk 挂在 .sp-frow 自己身上(网格骨架挂在 .sp-fcell 上), 对应的 CSS
 *    只能用 `.sp-sk .txt` / `.sp-sk > .sk-line`, 见上方骨架那一大段. */
function spSkeletonHtml(view) {
  if (view === 'list') {
    const row = '<div class="sp-frow sp-sk"><div class="nm"><span class="mini"></span>'
      + '<span class="txt"><span class="sk-line w62"></span><span class="sk-line w40"></span></span></div>'
      + '<span class="sk-line"></span><span class="sk-line last"></span></div>';
    return '<div class="sp-flist" aria-hidden="true">'
      + '<div class="sp-fhead"><div>名称</div><div class="r">可见用户</div><div class="r">操作</div></div>'
      + row.repeat(6) + '</div>';
  }
  const cell = '<div class="sp-fcell sp-sk"><div class="sp-fcard">'
    + '<span class="sp-fthumb"></span>'
    + '<span class="sp-fmeta"><span class="sk-line w62"></span><span class="sk-line w40"></span></span>'
    + '</div></div>';
  return '<div class="sp-fgrid">' + cell.repeat(8) + '</div>';
}

/** 卡片角标的名单概览(纯文本): 前 2 个名字 + "等 N 人". 与 spUsersBrief(弹窗行, HTML)分开 --
 *  角标是 10px 的黑底小签, 字重强调在它上面会糊, 纯文本就够; 而且角标比 30px 的弹窗行更窄,
 *  前 3 个名字都嫌多. 状态词(所有人可见/仅本机)原样过, 调用方的 warn 判断不受影响.
 *  为什么不全量: absolute 定位的角标会被缩略图宽度约束, 99 人的名单会竖着换行糊满封面
 *  (2026-10-24 定案): 卡片只报概览, 全量名单进对话框看. */
function spUsersShort(users) {
  if (users === undefined || users === null) return '所有人可见';
  if (!Array.isArray(users) || !users.length) return '仅本机';
  const a = users.map(String);
  return a.length > 2 ? a.slice(0, 2).join(' ') + ' 等 ' + a.length + ' 人' : a.join(' ');
}

/** 角标该挂哪个色: ''(所有人可见) / ' warn'(仅本机) / ' named'(指定名单).
 *  2026-11-01 晚用户点单: 三款文案原本共用同一个形状, [所有人可见] 与 [张三 李四 等 3 人]
 *  连颜色都一模一样, 只有 [系统] 差一档灰 -- 网格上读不出"这是默认开放的还是你配过名单".
 *  现在的分工: 形状统一(同一套字号/内距/圆角), 只让**底色与边框**说话 --
 *   - 所有人可见 = 实底 + 实线灰边(默认值, 最安静)
 *   - 指定名单   = 淡主色底 + 主色边 + 主色字(这一格不是全开放)
 *   - 仅本机     = 橙(警告, 见 .tag.warn)
 *   - 系统       = 虚线边 + 透明底(见 .tag.sys)
 *  为什么不塞进 tagCls 各写一份: 两个渲染点(spFolderCards 清单层 / spBrowseCards 目录层)
 *  各写一份就是改一次漏一处的老路.
 *  ⚠ 判断看的是**实际生效的名单**(继承来的也算), 不是"这一格自己配过没有" --
 *    角标上写的字就是实际生效的名单, 颜色跟着字走才不打架.
 *  ⚠ users 的三态: null/undefined=所有人, []=仅本机, 有值=名单. 空数组不能当"没配". */
function spTagKind(users) {
  if (users === undefined || users === null) return '';
  if (!Array.isArray(users) || !users.length) return ' warn';
  return ' named';
}

/** 小号档操作列那颗"例外"角标(2026-11-01 晚, 用户点单): 小号把"可见用户"整列移出布局,
 *  这一列的信息改由操作列里这颗签补 -- 排在 "N 条规则" 左边, 读法是"谁能看 -> 几条规则 -> 竖点".
 *  ⚠ **只标非默认**: 所有人可见返回空串(不画签), 只有 仅本机 / 名单 / 系统 三种才出现.
 *    一屏扫下来, 有签的那几行就是"这格不一样", 默认行一个像素都不多占.
 *    "没有签 = 所有人可见"没有界面标注 -- 2026-11-01 晚用户拍板把表头那半句口径
 *    (.hhint)整个移除, 这层意思只存在于这里的注释与产品说明里.
 *  ⚠ 名单只报人数不列名字: 小号操作列边上没地方写"张三 李四 王五".
 *  ⚠ 返回空串时调用方直接别拼 -- 空 span 是个 14px 宽的空心框.
 *  ⚠ 尺寸不在这里单独缩: 与旁边 "N 条规则" 那颗共用同一条形状规则, 两颗并排一高一矮最难看. */
function spWhoExc(users, sys, hidden) {
  if (hidden) return '<span class="tag sp-exc only-desk warn">已隐藏</span>';
  if (sys) return '<span class="tag sp-exc only-desk sys">系统</span>';
  if (users === undefined || users === null) return '';
  if (!Array.isArray(users) || !users.length) {
    return '<span class="tag sp-exc only-desk warn">仅本机</span>';
  }
  return '<span class="tag sp-exc only-desk named">' + users.length + ' 人</span>';
}

/** 四类里有没有开着的, 与 server.js 的 anyAutoOn 同口径.
 *  四细分之后 SP.thumb.auto 是对象, `!!t.auto` 恒为真 -- 直接取真值会让开关永远显示
 *  "开启", 结果行永远走"开着"那一档, 与真实状态相反.
 *  兼容两种形状: 对象 -> 看四类有没有 on; 布尔(旧服务端) -> 原样.
 *  ⚠ 判据与 server.js 的 anyAutoOn 必须同口径, 否则"界面说开着, 实际不跑". */
function spAutoOn(t) {
  const a = (t || {}).auto;
  if (a && typeof a === 'object') {
    return ['thumb', 'cover', 'sub', 'play'].some((k) => a[k] && a[k].on === true);
  }
  return !!a;
}

function spCacheSource(s) {
  const M = {
    env: '环境变量 LANSHELF_CACHE', custom: '手动指定(thumbs.json)',
    'portable-flag': '便携标记 portable.flag', 'portable-flag-off': '便携标记(已关闭)',
    'portable-data': 'Data 目录', removable: '可移动磁盘', localappdata: '用户目录 %LOCALAPPDATA%',
    'basedir-fallback': '程序目录(回退)',
  };
  return M[s] || s || '默认';
}

function spFfmpegSource(s) {
  const M = {
    env: '环境变量 FFMPEG_PATH', manual: '手动指定', config: 'thumbs.json',
    path: 'PATH', local: '程序目录', bundled: '随包 tools/ffmpeg',
  };
  return M[s] || s || '自动找到';
}

function spJobLine(jobs) {
  const j = jobs[0];
  if (!j) return '空闲';
  const name = String(j.rel || '').split('/').pop();
  const pct = (j.pct === null || j.pct === undefined) ? '刚起步' : (Math.round(Number(j.pct)) + '%');
  return '正在' + ((Number(j.tier) >= 2) ? '转码' : '转封装') + (j.stage ? '(' + j.stage + ')' : '')
    + ': ' + name + '  ' + pct + (j.speed ? ' ' + j.speed : '')
    + (jobs.length > 1 ? ' · 共 ' + jobs.length + ' 个' : '');
}

/** 跟随开关按钮(2026-11-12): 两分区共用, 全屏工具条与常规档动作行都用它.
 *  why 不是勾选框: 工具条上一排全是按钮, 单放一个方框既不合群, 触屏也难点(16px).
 *  why 图标 + 文字: 光有图标会被读成"下载/到底", 光有文字又看不出方向; 两个一起才自解释.
 *  role=switch 必须自己写: 换成 button 之后浏览器不再自带"开/关"语义, 读屏只会念"跟随 按钮".
 *  ⚠ aria-checked 同时是样式的唯一开关(CSS 靠它选 [aria-checked="true"]), 别只改类名.
 *  ⚠ 文案有两个 span(大屏[自动滚动] / 移动[跟随] / 迷你只有图标), 由 CSS 媒体查询切,
 *    不在这里按宽度分支 -- 否则拉窗口时文案不会跟着变, 还得整条工具条重画. */
function spFollowBtn(k, on) {
  return '<button type="button" class="sp-sw" data-a="' + k + '-follow" role="switch"'
    + ' aria-checked="' + (on ? 'true' : 'false') + '" aria-label="自动滚动">'
    + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
    + ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M12 4v11"/><path d="M7.5 10.5l4.5 4.5 4.5-4.5"/><path d="M5 20h14"/></svg>'
    + '<span class="sp-sw-w">自动滚动</span><span class="sp-sw-n">跟随</span></button>';
}

/** 在"账号名 -> 清单"的表里找一份. 先精确, 不中再按小写兜一次. */
function spPermsOf(map, name) {
  if (!map || !name) return null;
  if (Object.prototype.hasOwnProperty.call(map, name)) return map[name];
  const low = String(name).toLowerCase();
  for (const k of Object.keys(map)) if (String(k).toLowerCase() === low) return map[k];
  return null;
}

/** UA 摘要(2026-10-31, [当前会话]列表用): 同 IP 同用户时会话行长得一模一样,
 *  只有设备/浏览器这一项能把"哪条是我"分出来. 只求认得, 不求准确:
 *  认不出来就写"未知设备", 瞎猜机型比不写更误导. 顺序有讲究 -- Edge 的 UA 里也带
 *  Chrome/ 与 Safari/, iOS 上的 Chrome 是 CriOS/ 加 Safari/, 所以先判特种再判通用的. */
function spUaLabel(ua) {
  const s = String(ua || '');
  if (!s) return '未知设备';
  let os = '';
  if (/Windows/.test(s)) os = 'Windows';
  else if (/iPhone|iPod/.test(s)) os = 'iPhone';
  else if (/iPad/.test(s)) os = 'iPad';
  else if (/Android/.test(s)) os = 'Android';
  else if (/Macintosh|Mac OS X/.test(s)) os = 'macOS';
  else if (/Linux/.test(s)) os = 'Linux';
  let br = '';
  if (/Edg[A-Z]?\//.test(s)) br = 'Edge';
  else if (/OPR\/|Opera/.test(s)) br = 'Opera';
  else if (/FxiOS\/|Firefox\//.test(s)) br = 'Firefox';
  else if (/CriOS\/|Chrome\//.test(s)) br = 'Chrome';
  else if (/Safari\//.test(s)) br = 'Safari';
  return [br, os].filter(Boolean).join(' · ') || '未知设备';
}

/* A2 "最后修改": 数据来自 admin.json 的 permLog(服务端写盘的同一处记下).
   时间按"刚刚 / 今天 HH:MM / 昨天 HH:MM / MM-DD HH:MM"给, 不写秒级精度 --
   这一行只用来确认"我上次动的是这个", 不需要更细.
   ⚠ 不带任何括号说明: 不得写"远程改不了这一页". 权限清单只认本机(server.js 的 perms 闸),
     但开着[[远程管理]项目,操作权限]时远程能改通道字段(开关 / 空闲 / 最长), 那句会把
     "改不了权限清单"说成"改不了整页", 比不写更误导. */
function spWhen(ts) {
  const t = Number(ts);
  if (!t) return '';
  const now = new Date();
  const d = new Date(t);
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (now - t < 60000) return '刚刚';
  if (d.toDateString() === now.toDateString()) return '今天 ' + hm;
  if (d.toDateString() === new Date(now.getTime() - 86400000).toDateString()) return '昨天 ' + hm;
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
}

/** 分钟 <-> 输入单位的换算(2026-11-16).
 *  显示: 小时模式保留两位小数去尾零(120 -> 2, 10 -> 0.17); 落盘永远整数分钟.
 *  ⚠ 为什么不用取整: 10 分钟切到小时, round(0.17)=0 -> clamp 到 1 小时 = 60 分钟,
 *    超时被静默放宽且用户无感. 缓存"保留期"那边用 ceil 是因为保留期变长只浪费磁盘,
 *    这里"超时变长"是放开访问, 两种后果不能套同一条规则. */
function spUnitShow(min, unit) {
  const n = Number(min);
  if (!Number.isFinite(n)) return '';
  if (unit !== 'hour') return String(Math.round(n));
  return String(Math.round((n / 60) * 100) / 100);
}
/** 输入值 -> 分钟. 非数 / <=0 返回 null(调用方原样还原, 不静默改成下限). */
function spUnitMinutes(v, unit) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(1, Math.round(n * (unit === 'hour' ? 60 : 1)));
}

/* ===== 第 3 片 (T-20261216-21): 编解码显示名与 HTML 转义 ===== */

/** 一条字幕轨的**编码**人话:ffprobe 的 codec_name -> 用户认得的格式名.
 *  2026-10-19(用户提的): 以前 PGS / VobSub 一律压成"图片字幕", 那是**格式大类**,
 *  看菜单根本分不出这条到底是哪种; 现在写真名, 只有真认不出来时才退回"位图"/"字幕"
 *  (编一个不存在的名字比说"位图"更糟). */
const SUB_CODEC_NAME = {
  hdmv_pgs_subtitle: 'PGS', pgssub: 'PGS', pgs: 'PGS',
  dvd_subtitle: 'VobSub', dvdsub: 'VobSub', vobsub: 'VobSub',
  dvb_subtitle: 'DVB', dvbsub: 'DVB',
  subrip: 'SRT', srt: 'SRT', 's_text/utf8': 'SRT', 's_text/ascii': 'SRT',
  ass: 'ASS', 's_text/ass': 'ASS', ssa: 'SSA', 's_text/ssa': 'SSA',
  webvtt: 'WebVTT', 's_text/webvtt': 'WebVTT',
  mov_text: 'TX3G', tx3g: 'TX3G',
};
/** 编码名(带兜底). image = 服务端判过的"位图轨", 只用来决定认不出来时叫"位图"还是"字幕".
 *  ⚠ 别用"先看有没有 text 字样"的顺序判断:'s_text/webvtt' 里也含 text, 所以这里**先查精确表**,
 *    剩下的才按几条正则兜底(WebVTT / SSA 必须排在 ASS / SRT 前面). */
function subCodecName(codec, image) {
  const c = String(codec || '').toLowerCase();
  if (SUB_CODEC_NAME[c]) return SUB_CODEC_NAME[c];
  if (/pgs/.test(c)) return 'PGS';
  if (/vobsub|dvd_?sub/.test(c)) return 'VobSub';
  if (/dvb_?sub/.test(c)) return 'DVB';
  if (/webvtt/.test(c)) return 'WebVTT';
  if (/ssa/.test(c)) return 'SSA';
  if (/ass/.test(c)) return 'ASS';
  if (/subrip|s_?text|subtitle|srt/.test(c)) return 'SRT';
  return image ? '位图' : '字幕';
}

/** 音轨编码的四字符码 -> 人话(和 server.js 的 AUDIO_LABELS 同口径).
 *  audios[].codec 是归一化过的四字符码, codecName 是 ffprobe 的原始名(优先用它显示). */
const AUDIO_CODEC_NAME = {
  mp4a: 'AAC', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', mlpa: 'TrueHD', dtsc: 'DTS',
  flac: 'FLAC', opus: 'Opus', '.mp3': 'MP3', lpcm: 'PCM', vorb: 'Vorbis', alac: 'ALAC',
};

/** 音轨的"编码 + 声道"人话:AC-3 5.1 / TrueHD 7.1.
 *  读不出编码时用 fallback(轨道菜单写"音轨", 选择屏那边留空 -- 那儿前面已经写了"音轨 N"). */
function audioCodecText(t, fallback) {
  const rawName = String((t && t.codecName) || '').toLowerCase();
  const cc = String((t && t.codec) || '').toLowerCase();
  const codec = AUDIO_CODEC_NAME[cc] || AUDIO_CODEC_NAME[rawName]
    || (rawName || cc ? (rawName || cc).toUpperCase() : (fallback || ''));
  let ch = '';
  const cl = String((t && t.channel_layout) || '').toLowerCase();
  if (cl === 'stereo') ch = ' 2.0';
  else if (cl === 'mono') ch = ' 1.0';
  else if (/^5\.1/.test(cl)) ch = ' 5.1';
  else if (/^7\.1/.test(cl)) ch = ' 7.1';
  else if (t && t.channels === 1) ch = ' 1.0';
  else if (t && t.channels === 2) ch = ' 2.0';
  else if (t && t.channels === 6) ch = ' 5.1';
  else if (t && t.channels === 8) ch = ' 7.1';
  else if (t && t.channels) ch = ' ' + t.channels + '声道';
  return (codec + ch).trim();
}

const spEsc = (s) => String(s === undefined || s === null ? '' : s)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 弹窗规则行的名单概览: 前 3 个名字 + "等 N 人". 与 spUsersText 分开 -- 那边喂对话框
 *  读数行, 要全量; 这里喂 30px 的行, 全量只会换来一串省略号. 返回的是 HTML(带强调 span),
 *  调用方负责拼在 esc 过的名字后面, 不能直接塞进 spEsc.
 *  行内强调(2026-10-24 晚定案): 名单段 .us 加重(--fg + 600), 规则名与"等 N 人"摘要
 *  (.cnt)保持常规 -- 30px 的行里只留一个重点; 状态词(所有人可见/仅本机)不是名单, 不加强调. */
function spUsersBrief(users) {
  if (users === undefined || users === null) return spEsc('所有人可见');
  if (!Array.isArray(users) || !users.length) return spEsc('仅本机');
  const a = users.map(String);
  const tail = a.length > 3 ? '<span class="cnt"> 等 ' + a.length + ' 人</span>' : '';
  return '<span class="us">' + spEsc(a.slice(0, 3).join(' ')) + tail + '</span>';
}

/* ===== 第 4 片 (T-20261216-22): 字幕/音轨标签与语言/简繁识别 ===== */

/** 一条字幕轨在菜单里怎么显示: `[1] 中文 - PGS`.
 *  - 编号和**音轨**对齐(`[N]`, 都是"这一节里的第几条", 2026-10-19 用户要的观感);
 *  - 语言走和音轨同一张表(见 subLangName), 不出现两套说法;
 *  - 编码写真名(见 subCodecName), 不再是"图片字幕"这种大类.
 *  没有语言就写 `[1] PGS` -- 不留一个孤零零的 "- ". */
function subLabel(s) {
  const n = ((s && s.index) | 0) + 1;
  // hint 优先用流标题里认出来的简繁(见 zhHintFromTitle); 没有就走纯语种
  const lang = subLangName(s && s.lang, zhHintFromTitle(s && s.title));
  const codec = subCodecName(s && s.codec, !!(s && s.image));
  return '[' + n + ']' + (lang ? ' ' + lang + ' · ' : ' ') + codec;
}
/** 挂不上的那一条点了之后的那句话(toast). 4 秒只够读这一行, 所以**只讲原因**;
 *  "怎么办"(另找一份外挂字幕)放在 title 上, 见 unsupTitleText. */
function unsupToastText(name, why, what) {
  if (why === 'maybe-image') return name + ': 可能是 ' + what + ' 位图, 无法使用';
  if (why === 'other') return name + ': ' + what + ' 格式, 无法使用';
  return name + ': ' + what + ' 位图字幕, 无法使用';
}
/** 挂不上的那一条的 title(悬停/长按看): 原因 + 唯一可照做的下一步.
 *  ⚠ 别再写"OCR 成 .srt"或"整片重编码" -- 前者是把用户当字幕组, 后者本项目不做. */
function unsupTitleText(name, why, what) {
  const head = why === 'maybe-image' ? ('可能是 ' + what + ' 位图, 网页播放器无法使用')
    : why === 'other' ? (what + ' 格式网页播放器无法使用')
      : (what + ' 位图字幕, 网页播放器无法使用');
  return name + ' - ' + head + '. 可另找一份 .srt / .ass 外挂字幕放在视频旁边';
}

/** 一条音轨在菜单里怎么写:[1] 中文 国语 AAC 5.1 默认 -- 缺什么就省什么.
 *  字段都来自 /api/fileinfo 的 audios[](服务端 probeAudioInfo 给的:codec/channels/channel_layout/lang/title/def)
 *  ⚠ 这张表**音轨和字幕共用**(2026-10-19 用户定的"一张表 + 一个出口"): 同一个语种在同一个
 *    下拉里不许有两个写法(曾经音轨写"英语",字幕写"英文"). 只统一"词", 不统一"粒度" --
 *    字幕能分简繁是因为文件名/标题里真有证据, 见 subLangName; 音轨到不了就不写. */
const LANG_NAME = {
  zh: '中文', en: '英语', ja: '日语', ko: '韩语', fr: '法语',
  de: '德语', es: '西语', pt: '葡语', ru: '俄语', it: '意语',
  // ISO-639-2 的老写法也认(服务端已经用 langTag 归一化过, 这里只是兜底:
  // 手写的测试数据,或者哪天服务端少归一化一次, 菜单上不该出现 "ENG" 这种半成品)
  chi: '中文', zho: '中文', eng: '英语', jpn: '日语', kor: '韩语', fre: '法语',
  fra: '法语', ger: '德语', deu: '德语', spa: '西语', por: '葡语', rus: '俄语', ita: '意语',
  // 文件名里那几种简繁写法: 归到"中文"这一族(subLangName 会在有证据时再细分简繁)
  chs: '中文', cht: '中文', zhs: '中文', zht: '中文',
};
/** 语言人话(空 / 'und' 就没有).**唯一出口**: 音轨菜单 / 选择屏 / 字幕菜单都走它.
 *  认不出来的 tag 原样大写(总比什么都不写强, 而且不会把未知语种写成中文). */
function langName(tag) {
  const k = String(tag || '').toLowerCase();
  return (k && k !== 'und') ? (LANG_NAME[k] || k.toUpperCase()) : '';
}
/** 字幕的语言:比音轨多一样本事 -- **能分简繁就分**.
 *  hint = 文件名里那一段(chs / cht / zh-hans ...). 只有它是真证据:
 *  容器里的 language tag 只到语种(zh), 分不出简繁, **没有 hint 时绝不写"简/繁"**
 *  (一条繁中 PGS 挂着 chi 的 tag, 写成"中文(简)"就是硬错).
 *  写"中文(简)"而不是"简中/简体": 前缀保住"中文", 没有证据时退回"中文"也不突兀. */
function subLangName(tag, hint) {
  const h = String(hint || '').toLowerCase();
  if (/^(chs|sc|zhs|zh-hans|zh-cn|zh_cn)/.test(h)) return '中文(简)';
  if (/^(cht|tc|zht|zh-hant|zh-tw|zh_tw)/.test(h)) return '中文(繁)';
  return langName(tag);
}
/** 从**流标题**里认简繁(只认这一件事, 标题里的其它内容一律不显示 -- 防叠词).
 *  为什么需要: 容器里的 language 只到语种(chi/zho), **分不出简繁**; MKV 的 track title 里
 *  常写"简体中文 / 繁中 / CHS&ENG", 那才是唯一证据(2026-10-19 B3).
 *  ⚠ 命中一边才返回 'chs'/'cht'; 两边都命中(比如"繁简双语")或都没有就返回空:
 *    宁可不分, 也别猜错 -- 一条繁中 PGS 被标成"简"比只写"中文"糟得多. */
const ZH_HANS_RE = /简|chs|(^|[^a-z])sc([^a-z]|$)|gbk|gb2312|gb18030/i;
const ZH_HANT_RE = /繁|cht|(^|[^a-z])tc([^a-z]|$)|big5/i;
function zhHintFromTitle(title) {
  const t = String(title || '');
  if (!t) return '';
  const hans = ZH_HANS_RE.test(t), hant = ZH_HANT_RE.test(t);
  if (hans && !hant) return 'chs';
  if (hant && !hans) return 'cht';
  return '';
}
/** 外挂字幕那一行(剪过前缀之后)里能当语言用的那一截: 'cht.sup' -> 'cht'; 认不出就是空.
 *  为什么需要: 服务端给的 extSubsOther[] **没有 lang**(见 probeExtSubs 的 push), 而外挂那节
 *  现在把挂不上的也排进去了, 那一行的语言只能从显示名里反推.
 *  ⚠ 只认表里有的词/简繁那几种写法: 文件名里的乱七八糟 token(HDR/DDP/10bit)不许被当成语言. */
function langHintOfLabel(label) {
  const stem = String(label || '').replace(/\.[^.]+$/, '');
  const tok = (stem.split(/[.\s_-]+/).filter(Boolean).pop() || '').toLowerCase();
  if (/^(chs|cht|sc|tc|zh-cn|zh-tw|zh-hans|zh-hant)$/.test(tok)) return tok;
  return LANG_NAME[tok] ? tok : '';
}
function audioLabelOf(t, i) {
  // "默认"是**作者标的**默认轨(ffprobe 的 disposition.default).
  // 选择屏会**预选**它(见 pickInitialAudio; 那时还没有任何任务在跑, 改选中态没有竞态);
  // 播放器里的轨道菜单仍从第 1 条起, 由用户自己点.
  // 菜单是纵向列表, 空间富裕 -> 码率放在这里(选择屏那一行塞不下, 见 audioBadges 的注释)
  return [`[${i + 1}]`, langName(t && t.lang), (t && t.title) || '', audioCodecText(t, '音轨'),
          audioBitrateText(t), (t && t.def) ? '默认' : '']
    .filter(Boolean).join(' ');
}
/** 一条音轨在**选择屏**里怎么拆(2026-10-18, fixlist 10.3 第二步: 可点选).
 *  返回的是**纯文本分片**: [ '音轨 N', 语言, 标题, '编码 声道' ], 缺什么就省什么.
 *  "默认"与"音轨无损/会转成 AAC"不在这里 -- 它们是右对齐的 badge, 见 audioBadges. */
function audioTrackParts(t, i) {
  return ['音轨 ' + (i + 1), langName(t && t.lang), (t && t.title) || '',
          audioCodecText(t, '')].filter(Boolean);
}
/** 一条音轨的 badge(最多两枚: 作者标的默认 + 这次会不会被重编码).
 *  copy 是服务端算好的"这条轨能不能原样复制"(见 server.js 的 playReason):
 *    - kind === 'transcode' -> 整片视频重编码, 音轨跟着一起被换 -> 所有行统一"转 AAC";
 *    - copy === true  -> "无损"; copy === false -> "转 AAC";
 *    - copy 缺失(老服务端) -> 不写这一枚, 宁可不承诺.
 *  ⚠ "默认"和 copy 是两回事: 默认轨完全可能是 TrueHD(选了必然要换 AAC), 两枚 badge 会同时出现.
 *  ⚠ 文案故意写短("无损" / "转 AAC"): 手机 361px 上卡片内宽只有 293px, 一行里要塞
 *    行号 + 语言 + 标题 + 编码声道 + 两枚 badge -- 写"音轨无损 / 会转成 AAC"会把正文挤成省略号.
 *    完整说法放在行的 title 上(long), 鼠标悬停/长按能看到. */
function audioBadges(t, kind) {
  const out = [];
  if (t && t.def) out.push({ cls: 'au-def', label: '默认', long: '作者标的默认轨' });
  if (kind === 'transcode') out.push({ cls: 'au-warn', label: '转 AAC', long: '整片重编码,音轨会转成 AAC(有损)' });
  else if (t && t.copy === true) out.push({ cls: 'au-ok', label: '无损', long: '音轨原样复制(无损)' });
  else if (t && t.copy === false) out.push({ cls: 'au-warn', label: '转 AAC', long: '音轨会转成 AAC(有损)' });
  return out;
}
/** 选择屏一打开时该预选哪一条(2026-10-18 用户要求): 作者标的默认轨, 取不到就第 1 条.
 *  为什么不能"当然是 0": 有些片子的默认轨不是第一条(第 1 条常是导评/国语, 默认是原声),
 *  不预选的话用户点了[使用]听到的是第 1 条, 跟他以为的"默认"不是一回事.
 *  **多条轨都标了默认**(mkvmerge 允许)取最前那条; **一条都没标**(MKV remux 很常见)回第 1 条;
 *  **编码读不出来的轨**不当预选(那样原因行会写出"无法播放 音轨"这种半成品话术). */
function pickInitialAudio(list) {
  const arr = Array.isArray(list) ? list : [];
  const hit = arr.findIndex((t) => !!(t && t.def === true));
  if (hit >= 0 && arr[hit] && arr[hit].codec) return hit;
  return 0;
}

/* ===== T-20261218-01: 高级设置数值框规格与纯校验 ===== */

/** 17 个可编辑数值框的规格单一来源 (按控件与单位变体共 19 项).
 *  min / max 是存储口径闭区间; inputMin / inputMax 是可输入显示口径, 缺省同 min / max.
 *  factor 把输入值换算为存储整数 (上限与手动值 TB 档 x1024 后四舍五入为 GB).
 *  integer 表示输入是否要求整数, 模板的"整数/数字"与校验共用此字段.
 *  step 只用于原生步进提示, 小数档不按 step 拒绝 (与既有输入连续, 见 D-20261218-01).
 *  sayMin 仅用于把 1024 分之一 GB 的精确下限显示成既有人读口径 0.001. */
const SP_NUM_SPECS = {
  browseMB: { min: 1, max: 100, integer: true, unit: 'MB', step: '1' },
  videoSec: { min: 0, max: 3600, integer: true, unit: '秒', step: '1' },
  capRatio: { min: 1, max: 99, integer: true, unit: '%', step: '1' },
  capCeilGB: { min: 0, max: 1048576, integer: true, unit: 'GB', step: '1' },
  capFixedGB: { min: 1, max: 1048576, integer: true, unit: 'GB', step: '1' },
  capCeilTB: {
    min: 0, max: 1048576, inputMin: 0, inputMax: 1024, factor: 1024,
    integer: false, unit: 'TB', step: 'any',
  },
  capFixedTB: {
    min: 1, max: 1048576, inputMin: 0.0009765625, inputMax: 1024, factor: 1024,
    integer: false, unit: 'TB', step: 'any', sayMin: 0.001,
  },
  keepMonth: { min: 1, max: 120, integer: true, unit: '月', step: '1' },
  keepDay: { min: 1, max: 3600, integer: true, unit: '日', step: '1' },
  scanLimit: { min: 0, max: 5000000, integer: true, unit: '个', step: '1' },
  resultMax: { min: 10, max: 2000, integer: true, unit: '条', step: '1' },
  staleHours: { min: 0, max: 720, integer: true, unit: '小时', step: '1' },
  rebuildHours: { min: 0, max: 720, integer: true, unit: '小时', step: '1' },
  evTimeoutMs: { min: 1, max: 60, integer: false, unit: '秒', step: '0.5' },
  evCooldownMs: { min: 0, max: 600, integer: false, unit: '秒', step: '0.5' },
  admIdleMinute: { min: 1, max: 720, integer: true, unit: '分钟', step: '1' },
  admIdleHour: { min: 0.02, max: 12, integer: false, unit: '小时', step: '0.01' },
  admMaxMinute: { min: 1, max: 10080, integer: true, unit: '分钟', step: '1' },
  admMaxHour: { min: 0.02, max: 168, integer: false, unit: '小时', step: '0.01' },
};

/** 校验原始输入并生成统一提示. 顺序固定: trim 判空 -> Number -> finite -> integer -> 闭区间.
 *  不接受先 Math.round 再判, 小数档不按 step 拒绝. 成功返回 { ok: true, value };
 *  失败返回 { ok: false, msg }. 空串必须在 Number 之前拒绝, 避免 Number('') 被当作合法 0. */
function spNumCheck(raw, spec) {
  const text = String(raw === undefined || raw === null ? '' : raw);
  const s = text.trim();
  const low = spec.sayMin !== undefined ? spec.sayMin
    : (spec.inputMin !== undefined ? spec.inputMin : spec.min);
  const high = spec.inputMax !== undefined ? spec.inputMax : spec.max;
  const msg = '请填 ' + low + '~' + high + ' 的' + (spec.integer ? '整数' : '数字')
    + '(' + spec.unit + '), 已恢复原值';
  if (s === '') return { ok: false, msg };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false, msg };
  if (spec.integer && !Number.isInteger(n)) return { ok: false, msg };
  const inMin = spec.inputMin !== undefined ? spec.inputMin : spec.min;
  const inMax = spec.inputMax !== undefined ? spec.inputMax : spec.max;
  if (n < inMin || n > inMax) return { ok: false, msg };
  let value = n;
  if (spec.factor !== undefined) {
    value = Math.round(n * spec.factor);
    if (!Number.isFinite(value)) return { ok: false, msg };
  }
  if (value < spec.min || value > spec.max) return { ok: false, msg };
  if (value === 0) value = 0;
  return { ok: true, value };
}

/** 从同一规格输出 input 类型 number 所需的 min / max / step 属性. */
function spNumAttrs(spec) {
  const min = spec.inputMin !== undefined ? spec.inputMin : spec.min;
  const max = spec.inputMax !== undefined ? spec.inputMax : spec.max;
  return ' min="' + min + '" max="' + max + '" step="' + spec.step + '"';
}
