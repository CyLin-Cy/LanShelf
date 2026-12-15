#!/usr/bin/env node
'use strict';

/**
 * Lan Shelf - local media file browser for the LAN.
 * Zero npm dependencies - Node builtins only.
 *
 *   GET /                     -> the single page UI
 *   GET /api/config           -> runtime capabilities (version, queues, broken configs)
 *   GET /api/list?dir=&recursive=&kind=
 *   GET /api/thumb?rel=&w=    -> cached JPEG thumbnail (images; videos when ffmpeg exists)
 *   GET /file?rel=&download=  -> raw file with HTTP Range support (needed for video seeking)
 *   GET /api/probe?rel=       -> container/codec/duration (TS + MP4 family)
 *   GET /api/play/status?rel= -> { ready, converting }: starts the remux in the background
 *   GET /api/play?rel=        -> remuxed MP4 (blocking) with Range support
 *
 *  ---- 结构索引(只列分区名, 不写行号 -- 行号会烂, 按名字 grep) ----
 *   列目录缓存三件套 / utilities / 文件夹(根目录)配置 / 共享文件夹的用户权限 / 登录与用户
 *   小工具 / 限速 / 审计 / 会话 / 入口判据 / 登录协议 / 图片元数据 / 列表
 *   搜索索引(含 Everything 加速) / 缩略图缓存位置与自动清理 / 缩略图 / 图片缩略图引擎
 *   播放用转封装 / MPEG-TS 探测 / raw files / 路由 / 初始化
 *
 *  约定: 注释一律用 ASCII 标点. 全角标点(U+3002 U+3001 U+FF0C U+FF1A U+FF1B U+FF08 U+FF09 U+300C U+300D U+2026 U+2014 U+00B7)由 test/commentlint.mjs 拦下.
 */

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const zlib = require('zlib');
const { spawn, execFile, execFileSync } = require('child_process');

const PORT = Number(process.env.PORT || 8787);
// 监听地址:默认所有网卡(0.0.0.0) -- 保持原样,不再改成"只监听本机".
// 说明:局域网来的请求要先过账号密码登录(checkAuth:本机 127.0.0.1/::1 免密;局域网没配账号直接拒),
// 所以放开网卡 != 放开权限.真想只给本机用,别改这里,给托盘进程设 HOST=127.0.0.1 即可.
const HOST = process.env.HOST || '0.0.0.0';
const BASE_DIR = __dirname;
const PUBLIC_DIR = path.join(BASE_DIR, 'public');
const THUMB_SCRIPT = path.join(BASE_DIR, 'tools', 'thumb.ps1');

/**
 * 程序目录能不能写:装到 Program Files(默认只给 Users 读取+执行),只读共享,
 * 某些 U 盘上时,配置和缓存**一个都存不下来**.启动时实测一次(写个小文件再删).
 */
/* ==== utilities ==== */
function dirWritable(dir) {
  const probe = path.join(dir, `.write-test.${process.pid}`);
  try { fs.writeFileSync(probe, 'x'); fs.unlinkSync(probe); return true; }
  catch { try { fs.unlinkSync(probe); } catch (_) {} return false; }
}
const APP_DIR_WRITABLE = dirWritable(BASE_DIR);

/** 每用户的 LOCALAPPDATA.注意这是个**环境变量**,不是 API:服务 / 计划任务 /
 *  换个账户跑的时候它可能不存在,所以不能只认它 -- 退到用户主目录下的
 *  AppData\Local,再取不到才返回空串. */
function localAppDataDir() {
  const env = process.env.LOCALAPPDATA;
  if (env) return env;
  try {
    const home = os.homedir();
    if (home) return path.join(home, 'AppData', 'Local');
  } catch (_) { /* ignore */ }
  return '';
}
const LOCAL_APP_DATA = localAppDataDir();

/** 这个目录在不在 Program Files(PF / PF(x86) / ProgramW6432)下面.
 *  装在 Program Files 里的程序目录即使"可写"(安装时把权限放宽了),也不该往里写缓存:
 *  安装程序做一次修复/升级很可能把 ACL 收回默认,程序就突然变只读;而且多用户机器上
 *  所有账户共用同一份缓存,但缓存本身是"每用户"的东西.
 *  ⚠ 2026-11-09 核实: 当前**没有任何调用点** -- 真正生效的只有可写性检查
 *  (选缓存目录时那句 fsp.access(next, W_OK)), 也就是"ACL 放宽过的 Program Files
 *  目录"照样会被用来放缓存. 本函数是那条更严策略的现成实现, 要启用就接在选目录处,
 *  别以为它已经在跑. */
function isProgramFilesDir(dir) {
  let d;
  try { d = path.resolve(dir).toLowerCase() + path.sep; } catch (_) { return false; }
  return [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramW6432]
    .filter(Boolean)
    .some((p) => {
      try { return d.startsWith(path.resolve(p).toLowerCase() + path.sep); } catch (_) { return false; }
    });
}

/**
 * 数据目录:**只放配置** -- folders.json / users.json / covers.json / thumbs.json.
 * 默认在程序目录下的 `config/` 子目录(2026-12-11 起;以前直接平铺在程序目录根,
 * 十个 json/key 与 server.js / public / tools 混在一层, 分不清哪些是代码哪些是用户数据).
 * 程序目录不可写时自动退到 `%LOCALAPPDATA%\LanShelf\data`(否则用户改了设置也保存不了).
 * 想固定位置可以用环境变量 LANSHELF_DATA 显式指定.
 * 缓存**不在这里**,见下面的 CACHE_ROOT.
 */
const CONFIG_DIR = path.join(BASE_DIR, 'config');
const DATA_DIR = (() => {
  if (process.env.LANSHELF_DATA) {
    try { return path.resolve(process.env.LANSHELF_DATA); } catch (_) { /* 用下面的兜底 */ }
  }
  if (APP_DIR_WRITABLE) return CONFIG_DIR;
  return LOCAL_APP_DATA ? path.join(LOCAL_APP_DATA, 'LanShelf', 'data') : BASE_DIR;
})();
/** "因程序目录不可写而被迫搬走" -- 只有这一种情况才在启动日志与页面上提示.
 *  (旧定义是 `DATA_DIR !== BASE_DIR`, 在默认布局改成 config/ 子目录后会永远为真,
 *   于是每次启动都误报"程序目录不可写".) */
const DATA_DIR_RELOCATED = !process.env.LANSHELF_DATA && !APP_DIR_WRITABLE;

/**
 * 缓存根:缩略图 + 搜索索引 + 转封装.和配置**分开放**,因为两者的生命周期正好相反 --
 * 配置是几百字节,丢了要重新配;缓存是几百 MB 到几十 GB,删了会自动重建.混在同一层时,
 * 用户想"清一下缓存",看到的是 search.idx(曾经 95 MB)紧挨着 users.json,
 * 很容易一起删掉;备份配置也会被迫背上索引.
 *
 * 判定顺序(2026-10 改):
 *   1) 环境变量 LANSHELF_CACHE 显式指定;
 *   2) 程序目录下有便携标记 portable.flag(内容写 off/false 时算**显式否决**,见下);
 *      **或** 程序目录下有 Data 目录(兼容 PortableApps 那套惯例);
 *   3) 程序目录位于可移动卷(GetDriveType = DRIVE_REMOVABLE):缓存跟着 U 盘走,
 *      否则拔盘之后缓存就落在 C 盘成了孤儿;
 *   4) 其余情况一律放每用户的 `%LOCALAPPDATA%\LanShelf\cache` --
 *      这也是 Windows 上"每用户可重建缓存"的标准位置(Chrome / Edge / Firefox /
 *      npm / pip 的 cache 都在这一层);
 *   5) 极端兜底:LOCALAPPDATA 和主目录都取不到时,退回程序目录.
 *
 * **为什么不再用"程序目录可写"当便携信号**(旧规则 2,已废弃):
 *   `dirWritable()` 测的是"此刻这个账户能不能写",它答的不是"这份缓存该属于谁".
 *   三个实测过的坏结果:
 *     a) 装在自己建的目录(比如 X:\Apps\LanShelf, 非 Program Files 且可写)时,缓存落进程序目录,
 *        但 local.token 早已按用户隔离到 %LOCALAPPDATA% -- 同一份配置,令牌按用户分,
 *        缓存不分,自相矛盾;
 *     b) play 桶按 -c copy 存整部片子(5.6GB 的片 -> 6GB),search.idx 能到百 MB 级,
 *        程序目录本来是"几百 KB 的代码 + 几份 json",混进几 GB 再生数据后,
 *        备份/快照/杀软扫描都跟着遭殃,升级时也分不清哪些能删;
 *     c) 权限是可变的:安装程序做一次修复/升级就可能把 ACL 收回默认,程序突然变只读,
 *        而 CACHE_ROOT 是启动时求值的 const,运行期不会重算 -- 已写进去的缓存和应用
 *        对路径的认知就此分裂.
 *   现在的规则是"**证明便携才便携**":便携是一个需要显式声明的意图,不是可写性的副产品.
 *
 * 便携标记 portable.flag 的两种写法:
 *   - 空文件 / 任意内容  -> 便携(缓存跟程序走)
 *   - 内容为 off / false(忽略大小写与首尾空白) -> **显式否决**:
 *     即使存在 Data 目录也不当便携,仍走 %LOCALAPPDATA%.
 *     留着这一条是因为 Data 是个太常见的目录名,用户可能只是恰好有个叫 Data 的文件夹,
 *     却希望缓存按标准位置放;有一个明确的"不要"按钮,比让判定完全不可控要好.
 *   冲突时以 portable.flag 为准(见 cacheRootSource 的判定顺序).
 */
const PORTABLE_FLAG = path.join(BASE_DIR, 'portable.flag');
const PORTABLE_DATA_DIR = path.join(BASE_DIR, 'Data');

/** 读 portable.flag 的结论:'on' / 'off' / ''(没有这个文件).
 *  读不到(权限/IO 错误)当作"没有",退回后面的规则 -- 不能因为一个读不了的文件让启动路径难产. */
function portableFlagState() {
  let raw;
  try { raw = fs.readFileSync(PORTABLE_FLAG, 'utf8'); } catch { return ''; }
  // BOM 处理:记事本另存为 UTF-8 会带 BOM,不剥掉的话 '\uFEFFoff' 不等于 'off'
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  const v = raw.trim().toLowerCase();
  if (v === 'off' || v === 'false' || v === '0') return 'off';
  return 'on';
}

/** 程序目录所在卷是不是可移动盘(只认 DRIVE_REMOVABLE=2).
 *  Windows 走 GetDriveType;其他平台(Git Bash 下调起来用)一律 false --
 *  这里只需要"是不是 U 盘",不需要更细的卷类型.
 *  失败时返回 false:判不出来就按"不可移动"处理,走标准位置,不会更糟. */
function baseDirOnRemovableVolume() {
  if (process.platform !== 'win32') return false;
  try {
    // 盘符来自 BASE_DIR 的绝对路径;UNC 路径(\\server\share)没有盘符,直接按不可移动处理
    const drive = path.parse(path.resolve(BASE_DIR)).root.replace(/[\\/]+$/, '');
    if (!/^[A-Za-z]:$/.test(drive)) return false;
    const root = drive + '\\';
    const r = execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-Command',
      `Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("kernel32.dll",CharSet=CharSet.Unicode)]public static extern uint GetDriveTypeW(string p);'; [W.K]::GetDriveTypeW('${root.replace(/'/g, "''")}')`,
    ], { encoding: 'utf8', timeout: 4000, windowsHide: true });
    return Number(String(r).trim()) === 2;    // DRIVE_REMOVABLE
  } catch (_) { return false; }
}

/** 缓存根到底是怎么定下来的.取值会进日志和 /api/thumbcache 的 source 字段,
 *  所以**只在这里判一次**,别在别处再算一遍(两处迟早不一致).
 *  返回 { root, source }:
 *    env            环境变量 LANSHELF_CACHE
 *    portable-flag  便携标记(空/任意内容)
 *    portable-flag-off 便携标记显式否决 -> 走了 LOCALAPPDATA,单独列出来是为了让日志
 *                   能解释"明明有 portable.flag 却在 C 盘"这个反直觉现象
 *    portable-data  Data 目录(兼容 PortableApps)
 *    removable      程序目录在可移动卷上
 *    localappdata   每用户标准位置(绝大多数情况)
 *    basedir-fallback 极端兜底(LOCALAPPDATA 取不到)
 */
const CACHE_ROOT_INFO = (() => {
  const env = process.env.LANSHELF_CACHE;
  if (env) {
    try { return { root: path.resolve(env), source: 'env' }; } catch (_) { /* 用下面的规则 */ }
  }
  const portable = path.join(BASE_DIR, 'cache');
  const local = LOCAL_APP_DATA ? path.join(LOCAL_APP_DATA, 'LanShelf', 'cache') : '';
  const flag = PORTABLE_FLAG && fs.existsSync(PORTABLE_FLAG) ? portableFlagState() : '';
  if (flag === 'on') return { root: portable, source: 'portable-flag' };
  if (flag === 'off') {
    // 显式否决:即便有 Data 目录也不当便携
    return local ? { root: local, source: 'portable-flag-off' } : { root: portable, source: 'basedir-fallback' };
  }
  // flag 不存在(或读不到)时,才轮到 Data 目录
  let hasData = false;
  try { hasData = fs.statSync(PORTABLE_DATA_DIR).isDirectory(); } catch (_) { hasData = false; }
  if (hasData) return { root: portable, source: 'portable-data' };
  if (baseDirOnRemovableVolume()) return { root: portable, source: 'removable' };
  if (local) return { root: local, source: 'localappdata' };
  return { root: portable, source: 'basedir-fallback' };  // LOCALAPPDATA 和主目录都取不到
})();
const CACHE_ROOT = CACHE_ROOT_INFO.root;
const CACHE_ROOT_SOURCE = CACHE_ROOT_INFO.source;
const DEFAULT_CACHE_DIR = path.join(CACHE_ROOT, '.thumbcache');
const CONFIG_FILE = path.join(DATA_DIR, 'folders.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const COVERS_FILE = path.join(DATA_DIR, 'covers.json');
const THUMB_CFG_FILE = path.join(DATA_DIR, 'thumbs.json');
// 主题设置:新设备默认用哪一档(白色主题 / 黑色主题 / 自动).
// 每个浏览器自己选的那一档不存在这里,而是各自存在 localStorage + 同名 cookie 里
// (同一台机器上手机和电脑可以各要各的).
const THEME_FILE = path.join(DATA_DIR, 'theme.json');
// 本机管理令牌.放在用户自己的 LOCALAPPDATA 下(默认 ACL 只给这个用户 + 管理员),
// 而不是安装目录--安装目录在 Program Files 里时,本机任何账号都能读到那个文件.
// 老版本留在安装目录里的 local.token 会被自动搬过来(见 ensureLocalToken).
const TOKEN_DIR = LOCAL_APP_DATA ? path.join(LOCAL_APP_DATA, 'LanShelf') : BASE_DIR;
const TOKEN_FILE = path.join(TOKEN_DIR, 'local.token');
// 日志目录.
//   server.out.log / server.err.log 是**托盘**重定向 stdout/stderr 写出来的
//     (tray.ps1 Start-Server), node 自己并不知道写到了哪 -- 所以由托盘用
//     LANSHELF_LOG_DIR 告诉它(子进程继承环境变量).
//   server.diag.log 由 node 自己写 (见下面的 diag()), 不走 stdout.
// 没设(直接 node server.js 调试)就退到程序目录的 logs\.
// ⚠ 这个目录只用来拼下面这几个**固定文件名**,不接受任何外部传入的路径:
//   网页"运行日志"分区是读文件的接口,路径一旦可传就是任意文件读取.
const LOG_DIR = process.env.LANSHELF_LOG_DIR
  ? path.resolve(process.env.LANSHELF_LOG_DIR)
  : path.join(BASE_DIR, 'logs');
/* ⚠ 只有这两个进网页. server.diag.log 故意不在表里 -- 它是排障用的本地文件,
   不对外提供读取入口 (与今天的 server.out.log 同一可读面, 不新增表面). */
const LOG_FILES = { out: 'server.out.log', err: 'server.err.log' };
// 还没有 folders.json 时用什么当第一个文件夹:**只有**显式设置了环境变量
// BROWSE_ROOT 才自动配一个;否则留空,让页面提示去设置页添加.
// (以前这里写死开发机上的一个固定路径,新机器第一次启动会莫名其妙多出一个叫 "Data",
//   指向那个路径的条目--那个目录根本不存在,用户也不知道它从哪来.)
const DEFAULT_ROOT = process.env.BROWSE_ROOT ? path.resolve(process.env.BROWSE_ROOT) : null;

const POWERSHELL = process.env.POWERSHELL || 'powershell.exe';
const THUMB_SIZE = 480;          // px, longest edge of generated thumbnails
// 视频缩略图**只有一档**. 以前列表要 96/176, 网格要 480, 手机背景要 480, 同一个视频
// 在缓存里就是 3 份(96/160/480), 每份都要 ffmpeg 单独 seek 一次. 现在前端无论从哪条路
// 都只要这一档, 服务端再在 /api/thumb 里钳一次, 老页面(缓存里的 index.html, 别的设备)
// 再要 96/160 也只会落到同一份缓存上, 不会再生出新文件.
const VIDEO_THUMB_SIZE = THUMB_SIZE;
const THUMB_QUALITY = 80;
// 透明图片(PNG/GIF/WebP)转 JPEG 时铺的底色:就是页面上卡片缩略图的背景色
// (index.html 里 .thumb img{background:#0b0e12}),白底在深色主题上很扎眼.
const THUMB_BG = (process.env.THUMB_BG || '0b0e12').replace(/^#/, '');
// 保留期(2026-10-27): 权威字段是 keepUnit + keepValue, 设置页给"数字 + 月/天"两档.
// 单位换算一律按 30 天/月, 前后端必须同口径(前端切单位就是 x30 / ÷30 向上取整),
// 否则同一份配置在两边算出两个不同的截止时间.
const KEEP_UNITS = new Set(['day', 'month']);
const DEFAULT_KEEP_VALUE = 1;    // 新装默认 1 个月
const KEEP_MONTH_MAX = 120;      // 月档上界(10 年)
/* 天档上界必须与月档**严格等价**(2026-10-27 修): 原来写 3650(想"略大于 120*30, 免得
   来回切把值压小"), 结果正好相反 -- 3650 天切月 = ceil(3650/30) = 122, 被夹回 120,
   再切回天只剩 3600. 切一下单位没了 50 天, 而且换不回来. 120 * 30 = 3600 才是无损的. */
const KEEP_DAY_MAX = 3600;
/* 自动清理的四个可清理单元 (Q3, 2026-12-14).
   顺序与设置页四张卡 / 占用面板四行 / 清理范围四颗 chip 逐字一致(代价从低到高).
   四细分之前是"一个总开关 x 一套保留期 x 四个范围勾"; 现在每类一份 { on, unit, value }.
   ⚠ 这四个键名同时是配置键, 前端 data 属性, 日志里的类名, 改一个要改四处. */
const AUTO_KEYS = ['thumb', 'cover', 'sub', 'play'];
const AUTO_LABELS = { thumb: '图片封面', cover: '视频封面', sub: '字幕缓存', play: '视频缓存' };
/* 新装默认: 四类全关 (2026-12-14 用户定).
   理由: 默认值不替用户做删除决定 -- 自动清理是"删文件", 开不开该由用户自己勾.
   注: 这里覆盖了 Q3 文档 §2.4 那张表(它主张"只开视频缓存", 依据是误删代价不对称).
       用户裁定不采用那条推理, 理由是同一把尺子: 不替用户做决定.
   迁移语义也不存在: 项目未上线, 没有"老配置", 见桌面《排查-死代码清理清单》. */
const DEFAULT_AUTO_ON = { thumb: false, cover: false, sub: false, play: false };
/** 四类里有没有开着的 (Q3 2026-12-14).
 *  四细分之前这件事写成 `!!cfg.auto` 一个布尔; 现在 auto 是对象, 恒为真值,
 *  所以**所有"总开关开没开"的判断都要走这里**, 别再直接写 cfg.auto.
 *  受影响的调用点 (第 1 步已全部改过, 列在这里供核对):
 *    cleanOldThumbs 早退 / nextCleanAt 两处 / POST 返回体 / 启动日志 / 两处 GET 下发. */
function anyAutoOn(auto) {
  const a = auto || {};
  for (const k of AUTO_KEYS) if (a[k] && a[k].on === true) return true;
  return false;
}
// 自动清理的两拍(2026-10-27 从下面的 setTimeout/setInterval 提上来, 因为 /api/thumbcache
// 要拿它们算"下次检查大概什么时候"). 改这里就等于改调度, 别在别处再写一遍字面量.
const CLEAN_BOOT_DELAY_MS = 15 * 1000;
const CLEAN_INTERVAL_MS = 6 * 3600 * 1000;
// 进程启动时刻(毫秒). nextCleanAt 要拿它算"启动 15 秒那一趟", 而浏览器不知道进程何时起来的.
const STARTED_AT = Date.now() - Math.round(process.uptime() * 1000);
const DEFAULT_VIDEO_SECOND = 4;  // 视频缩略图取第几秒的画面
// 图片缩略图引擎.'auto'(默认)= 能用 sharp 就用 sharp,单张失败或 sharp 装不上
// 就退回 PowerShell + System.Drawing(tools/thumb.ps1);'sharp'/'legacy' 是给
// 排查问题用的强制开关(见 imageEngine()).环境变量优先于 thumbs.json,和 ffmpeg 一致.
const IMAGE_ENGINES = new Set(['auto', 'sharp', 'legacy']);
// 图片缩略图的**输出格式**:'jpg'(谁都认)或 'webp'(sharp 专用,同观感下小 25~35%).
// **默认值只有一处**:defaultThumbFormat() -- 有 sharp 就是 webp,没有就是 jpg(别在这儿再写一个默认).
// 注意几点:1) legacy(PowerShell/GDI+)只能出 JPEG,所以强制 webp 时那些文件仍是 jpg;
// 2) 格式进了缓存键和文件扩展名,来回切不会拿错图;3) 输出格式在响应头 X-Thumb-Format 上.
const THUMB_FORMATS = new Set(['jpg', 'webp']);
// 缩略图缓存的**内容类型分桶**:图片和视频分开存(见 cachePath).
// 为什么要分:视频缩略图取第几秒是可改的,改秒数时只要把整个 videos 桶删掉就行了 --
// 图片缩略图(占绝大多数,重生成也贵)一张都不用动.以前两种混在一个目录里,
// "只清视频的旧缓存"根本没法做,只能全清或者留着不管.
const THUMB_MEDIA = { image: 'jpg', video: 'video' };
// 浏览图源:图片卡片/列表**默认用缩略图**,不再直接拉原图.
//   thumb(默认) = 一律用 /api/thumb 的小图
//   auto        = 只对"超过下面这个阈值"的大图用缩略图,小图仍旧直接看原图
//   original    = 老行为:直接加载原图(本机浏览大图时更清晰,但大目录会拉几 MB 一张)
// 这一项只影响"浏览"用的图;点击后的灯箱/预览永远是原图.
const BROWSE_SOURCES = new Set(['thumb', 'auto', 'original']);
const DEFAULT_BROWSE_SOURCE = 'thumb';
// auto 档("大图才用缩略图")的"大图"阈值(MB).以前是模块级常量 + 环境变量,加载时求值一次,
// 设置页"封面图 -> 浏览图源"里能改它 -- 现在它存在 thumbs.json 的 maxSourceMB 里(见 thumbSourceMaxMB),
// 环境变量 THUMB_SOURCE_MAX_MB 仍然优先(项目里所有可调项都是这个惯例).
const DEFAULT_SOURCE_MAX_MB = 2;
const SOURCE_MAX_MB_MIN = 1;
const SOURCE_MAX_MB_MAX = 100;
const DIM_BUDGET_MS = Number(process.env.DIM_BUDGET_MS || 1200); // 列目录时最多花多久读图片尺寸
// 递归列目录("图片/视频"标签页会扫所有子文件夹)的上限.
// 原先写死 5000:手机上一次渲染 5000 张卡片,滚动高度到 22 万像素,DOM 和滚动都很吃力.
// 收到 2000 后布局与用法不变,状态栏照样显示"结果过多已截断";想调回可用环境变量.
const RECURSIVE_LIMIT = Number(process.env.RECURSIVE_LIMIT || 2000);
// 单目录一次最多返回多少条:盘符根可能有上万个文件夹,一次吐出去的 JSON 能到几十 MB,
// 浏览器光解析就卡住.截断后页面会显示"结果过多已截断".
const LIST_LIMIT = Number(process.env.LIST_LIMIT || 5000);
// 缩略图/转封装的并发.转封装单独一套(而且只有 1 个槽位):
// 一个几百 MB 的 MKV 重编码可能几十分钟,跟缩略图共用队列会把全站图片封面拖死.
const GEN_CONCURRENCY = 3;
const PLAY_CONCURRENCY = Number(process.env.PLAY_CONCURRENCY || 1);
// 版本号:托盘 / 前端可以据此判断接口是否齐全(/api/config 会带出去)
// 1.9.0 (2026-10-21): 托盘那 15 个设置窗口搬到网页 #setPage; 托盘只剩宿主与 OS 级菜单.
//   配套新增 /api/browse 与 /api/log, 管理接口改为"令牌 OR 本机同源页面"放行.
// 1.10.0 (2026-10-21): 角色模型(viewer/admin) + 远程管理员通道(/api/admin/*, SCRAM 登录 +
//   绑定来源 IP 的会话 + 双计数限速 + 审计). 管理接口由 requireLocalAdmin 换成 requireAdmin,
//   本机行为不变, 远程要"开关打开 + 管理员登录"两条同时满足.
//   1.10.1 (2026-10-21): 修 1.10.0 的一个静默失效 -- 文件里同时存在新旧两份同名
//   requireLocalAdmin, CJS 顶层以后者为准, 结果"换成 requireAdmin"没生效, 远程管理员碰配置
//   一律 403. 现在只留 requireAdmin 一个入口; /api/browse 这种"列服务器磁盘目录"的接口
//   单独走 requireLocalPage(远程 403).
const APP_VERSION = '1.10.1';
// 列目录时并发做 stat / realpath 的上限,避免几千个条目同时打出去触发 EMFILE
const ENTRY_CONCURRENCY = 32;

// ---- 列目录的"别再算一遍"三件套(结果缓存 / 尺寸缓存 / 压缩) ----
// 背景:实测 3525 条的大目录一次 /api/list 是 600,613 B 的未压缩 JSON,
// 服务端 1.6~7.2 秒(冷盘),而这中间"同一个目录再打开一次"完全是白算.
// JSON 响应超过这个字节数才 gzip:中文文件名 + 路径的压缩比能到 6~8 倍,
// 小响应压了反而多花 CPU(还可能压完更大).
const GZIP_MIN_BYTES = Math.max(0, Number(process.env.GZIP_MIN_BYTES || 1024));
// 列目录结果缓存:切标签页 / 浏览器后退 / 从子目录返回上一级都会重发同一个请求,
// 命中就直接把上次那份 entries 发回去,不再 readdir + stat 几千次.
// 键里带**目录自己的 mtime**,目录一变(增删/改名/新建文件)立刻作废.
// ⚠ 目录 mtime 只在"这一层变了"时才会动:**把一个同名文件原地覆盖写**
// (下载器续写,脚本重新生成)不会改目录 mtime,所以 TTL 别调大 -- 默认 60 秒是
// "这段时间里 size/mtime 可能是上一次的"这个已知代价的上限.
const LIST_CACHE_TTL_MS = Math.max(0, Number(process.env.LIST_CACHE_TTL_MS || 60000));
const LIST_CACHE_MAX = Math.max(8, Number(process.env.LIST_CACHE_MAX || 200));
// 图片尺寸缓存.以前列目录,封面,/api/dims 三条路各自把文件开头重读一遍,
// 同一张大目录复访时是一样的活再干一次.键 = 路径|size|mtime(取整),与 probeCache 同口径.
const DIM_CACHE_MAX = Math.max(64, Number(process.env.DIM_CACHE_MAX || 8000));
// 内联读尺寸的图片张数上限:超过就一张都不内联读,角标交给前端滚到哪补哪(/api/dims).
// 为什么要有:分阶段计时实测(热态,3525 张的目录)readdir=2ms **stat=58ms**
// **dim=1245ms** cover=2ms json=5ms gzip=1ms -- 打开一个大目录 94% 的时间就花在
// "把 1200ms 的尺寸预算跑满"上,而且跑满也只够读一千来张(冷盘更少).
// 这 1.2 秒换来的只是首屏那二十几张贴图上的"宽x高".现在改成:大目录先秒回,
// 角标由 /api/dims 按需补(dimCache 已经在,重复请求不再读文件头).
// 设成 0 或负数 = 关掉这个门槛,回到"所有目录都内联读到预算用光"的老行为.
const DIM_INLINE_MAX = Number(process.env.DIM_INLINE_MAX == null ? 300 : process.env.DIM_INLINE_MAX);
function dimsInlineWanted(count) {
  if (!count) return false;
  return DIM_INLINE_MAX <= 0 || count <= DIM_INLINE_MAX;
}

const IMG_EXT = new Set(['.jpg', '.jpeg', '.jfif', '.png', '.gif', '.webp', '.bmp', '.avif', '.ico', '.tif', '.tiff', '.heic', '.heif']);
const VID_EXT = new Set(['.mp4', '.webm', '.mkv', '.mov', '.avi', '.m4v', '.wmv', '.flv', '.ts', '.m2ts', '.mts', '.mpg', '.mpeg', '.3gp', '.ogv']);
/** 永远跳过的**文件名**(不是目录): 资源管理器 / 系统自己的缓存文件, 列出来只占位.
 *  和下面那两个系统目录不同 -- 它们没有"关掉开关就显示"的意思, 关掉也没有意义. */
const SKIP_FILE_NAMES = new Set(['desktop.ini', 'Thumbs.db', '.DS_Store']);
/** Windows 的系统目录. 名字大小写不固定($Recycle.Bin / $RECYCLE.BIN 都见过), 一律小写比 --
 *  以前这里用精确比, 换个大小写就漏过去了.
 *  受"隐藏系统文件"开关控制(默认隐藏, 见 getBrowseOpts): 关掉开关它们就正常显示.
 *  2026-10-22 晚: 以前是一份统一的跳过名单硬编码写死, 主界面看不到而共享文件夹的目录树却看得到
 *  (那条列目录的链路根本没应用过它). 现在两份名单分开: 文件永远跳, 目录看开关. */
const SYS_DIR_NAMES = new Set(['$recycle.bin', 'system volume information']);

/** 这个目录名算不算"系统目录"(受开关控制). 调用方自己决定开关是开是关. */
function isSysDirName(name) {
  return SYS_DIR_NAMES.has(String(name).toLowerCase());
}
// 文件夹封面文件名的初始值:**默认空名单**(只开启"自动找图"--用文件夹里第一张图片),
// 想预置别的名字就设环境变量 COVER_NAME,之后再在设置页的"封面图 -> 文件夹封面"里增删.
// (以前这里写死 '1',新机器第一次打开那个窗口会看到一个莫名其妙的名字 "1".)
const DEFAULT_COVER_NAME = process.env.COVER_NAME || '';
const DEFAULT_COVER_LIST = DEFAULT_COVER_NAME ? normalizeCovers([DEFAULT_COVER_NAME]) : [];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
  '.vtt': 'text/vtt; charset=utf-8',   // 抽出来的字幕(3.3):浏览器 <track> 就认这个类型
  '.srt': 'application/x-subrip',
  '.ts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  '.mts': 'video/mp2t',
  '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg',
  '.3gp': 'video/3gpp',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
};

// ---------------------------------------------------------------- utilities

// When stdout is a pipe (the tray redirects it into logs\server.out.log), Node
// on Windows writes asynchronously, so the log file can stay empty until the
// buffer flushes. Write straight to the fd in that case. For a real console we
// keep console.log: Windows then renders CJK through WriteConsoleW instead of
// pushing raw UTF-8 bytes at a legacy code page.
const SYNC_STDOUT = !process.stdout.isTTY;

/* 诊断通道 (2026-12-14, 见 test/定案-日志通道分文件-2026-12-14.md).
   两个文件, 写哪个由"调用哪个函数"决定:
     log()  -> server.out.log   业务事件: 启动 / 配置变更 / 清理 / 错误. 用户与运行日志面板看这个.
     diag() -> server.diag.log  诊断行: 每个请求一行 / 分阶段计时 / sync 广播. 排障时 grep 这个.

   ⚠ diag() 绝不广播 (不调 broadcastInvalidate). 这是这套改动的成败点:
      以前 log() 写完就广播, 而广播自己也要写一行, 于是靠 logNoBroadcast 计数器
      压制 log -> 广播 -> 诊断行 log -> 广播 的自激环. 分通道之后自激环在结构上
      不存在了 -- 诊断行只落 diag, 而 diag 不广播. 计数器随之删除.
   ⚠ server.diag.log 不进 LOG_FILES: 网页"运行日志"分区只认 out/err 两个固定文件名,
      diag 只留在文件系统里, 与今天的 out.log 同一可读面, 不新增网页读日志的入口. */
const DIAG_FILE = path.join(LOG_DIR, 'server.diag.log');
const DIAG_MAX = 20 * 1024 * 1024;   // 单份上限. 诊断行密度远高于业务行, 给 20MB
let diagFd = -1;
let diagSize = 0;
let diagFail = 0;

/** 把当前这份改名成 .1 (覆盖上一份), 下一行重新开头.
    只留 1 份: 诊断行是"排障时 grep 最近一段", 不需要多份历史. */
function diagRotate() {
  try { if (diagFd >= 0) fs.closeSync(diagFd); } catch { /* ignore */ }
  diagFd = -1;
  try { fs.renameSync(DIAG_FILE, DIAG_FILE + '.1'); } catch { /* 不存在就算了 */ }
  diagSize = 0;
}

function diagWrite(line) {
  try {
    if (diagFd < 0) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
      diagFd = fs.openSync(DIAG_FILE, 'a');
      try { diagSize = fs.statSync(DIAG_FILE).size; } catch { diagSize = 0; }
    }
    const buf = Buffer.from(line + '\n', 'utf8');
    fs.writeSync(diagFd, buf);
    diagSize += buf.length;
    if (diagSize > DIAG_MAX) diagRotate();
  } catch (e) {
    /* 诊断日志写不进去不影响主流程 (托盘可能把目录设成只读).
       只在 out.log 里提醒一次 -- 它本身就是"排障线索少了"这件事. */
    diagFail++;
    if (diagFail === 1) {
      try { warnOnce('diag-file', '警告:诊断日志写不进去(不影响运行,只是排障线索少了):' + e.message); } catch { /* TDZ 早期 */ }
    }
  }
}

/* 时间戳带日期: 跨天之后"最早那条日志是今天还是昨天"只能靠文件时间猜,
   而"某个文件夹列目录慢"这种事往往要隔天对比才看得出来. 零成本. */
function stampNow() {
  const d = new Date();
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} `
    + `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

const flatArgs = (a) => a.map((x) => (typeof x === 'string' ? x : String(x))).join(' ');

/* 广播就绪闸: log() 定义在下面几行, 而它广播要用的 syncClients 等 const
   在两千多行之后才初始化. 早期 log() 调用 (warnOnce / logDenied) 一旦走到
   广播就会 ReferenceError (TDZ).
   ⚠ 项目已踩过同一形状的坑: DATA_DIR 那段注释写明"不能直接调 log(), 此刻还在
     TDZ". 这里方向相反, 但机制相同 -- 所以必须显式加这道闸. */
let syncReady = false;

function log(...a) {
  const line = `[${stampNow()}] ${flatArgs(a)}`;
  /* ⚠ 这里原来在 SYNC_STDOUT 分支里写 return, 会跳过函数末尾的广播.
     两种分支的语义不变: 管道场景写 fd 1, 真控制台走 console.log. */
  if (SYNC_STDOUT) {
    try { fs.writeSync(1, line + os.EOL); } catch { /* fd closed */ }
  } else {
    try { console.log(line); } catch { /* ignore */ }
  }
  /* 写完再广播 (2026-12-13 方案 D): 让 stream 域不再靠到点轮询去发现新内容.
     syncReady 这道闸不能省, 理由见它声明处那段注释. */
  if (syncReady) broadcastInvalidate(['log']);
}

/** 诊断行. 写 server.diag.log, 不广播 (理由见 DIAG_FILE 那段注释).
    每个请求一行, 分阶段计时, sync 广播都走这里, out.log 里不再出现. */
function diag(...a) {
  diagWrite(`[${stampNow()}] ${flatArgs(a)}`);
}

function which(cmd) {
  try {
    const out = execFileSync('where', [cmd], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const first = out.toString().split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
    return first || null;
  } catch {
    return null;
  }
}

// 同一类配置损坏只提醒一次(getUsers/getRoots 每秒都会读一次文件,别刷屏)
const warned = new Set();
function warnOnce(key, msg) {
  if (warned.has(key)) return;
  warned.add(key);
  log(msg);
}

/**
 * 找 ffmpeg.优先级:环境变量 FFMPEG / FFMPEG_PATH -> thumbs.json 里手工指定的路径 ->
 * **程序目录里自带的那一份**(`ffmpeg\bin\ffmpeg.exe` 等,随项目一起走)->
 * 系统 PATH -> 用户目录里的常见位置.
 * 找不到也不影响图片和 MP4 播放,只是 .ts/.mkv/.avi/.wmv 这类容器没法转封装.
 * 惰性解析 + 缓存:在设置页里改了路径不用重启服务.
 *
 * 两个实战里踩过的坑,这里都堵上:
 *   1) 环境变量名同时认 FFMPEG 和 FFMPEG_PATH(旁边 sharp 那一套叫 SHARP_xxx,很容易顺手
 *      写成 FFMPEG_PATH,结果"看着设了其实没生效");值给**目录**也认,自动接上 ffmpeg.exe.
 *   2) 自带的那份优先于 PATH 是**故意**的(项目里带了就用项目里的,行为可预期),但这样
 *      "PATH 上明明装了 ffmpeg 却没用上"就会变成哑巴亏.所以真被顶掉时记进 ffmpegShadowed,
 *      日志和设置页都会写出来.
 */
let ffmpegResolved = null;
let ffmpegChecked = false;
// 最后是用哪个来源找到的(env / manual / bundled / path / localappdata / programfiles)
// -- 设置页"视频播放"要显示"当前生效:...(来源:项目自带)"
let ffmpegSource = '';
// 被优先级更高的来源顶掉的那一份(通常就是 PATH 上的).没有就是空串.
// 只有它**真能跑**才记:否则设置页里会冒出一条纯吓人的提示.
let ffmpegShadowed = '';

/** 环境变量给的值可能是 exe,也可能是目录,还常带引号 -- 统一成"候选 exe 路径".
 *  目录就补 ffmpeg.exe(FFMPEG=...\ffmpeg\bin 这种填法太常见了);
 *  其余原样返回,让后面的 statSync/-version 去判真假. */
/* ==== ffmpeg 探测与编码器 ==== */
function normFfmpegEnv(v) {
  if (!v) return '';
  let s = String(v).trim();
  if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) {
    s = s.slice(1, -1).trim();
  }
  if (!s) return '';
  if (/[\\/]$/.test(s)) return path.join(s, 'ffmpeg.exe');
  try { if (fs.statSync(s).isDirectory()) return path.join(s, 'ffmpeg.exe'); } catch (_) { /* 不存在就原样返回 */ }
  return s;
}

/** @param {string|null} [onPath] which('ffmpeg') 的结果;由 ffmpegPath() 传进来,避免重复查 */
function ffmpegCandidates(onPath = which('ffmpeg')) {
  const list = [];
  const add = (p, src) => { if (p) list.push({ p: String(p), src }); };
  add(normFfmpegEnv(process.env.FFMPEG), 'env');
  add(normFfmpegEnv(process.env.FFMPEG_PATH), 'env');   // 别名:两种叫法都认(见上面的坑 1)
  try { add(getThumbCfg().ffmpeg, 'manual'); } catch (_) {}
  // 自带的那一份优先于 PATH:项目里带了就用项目里的,行为可预期(被顶掉的那份会记进 ffmpegShadowed)
  add(path.join(BASE_DIR, 'ffmpeg', 'bin', 'ffmpeg.exe'), 'bundled');
  add(path.join(BASE_DIR, 'ffmpeg', 'ffmpeg.exe'), 'bundled');
  add(path.join(BASE_DIR, 'ffmpeg.exe'), 'bundled');
  add(path.join(BASE_DIR, 'bin', 'ffmpeg.exe'), 'bundled');
  add(path.join(BASE_DIR, 'tools', 'ffmpeg.exe'), 'bundled');
  add(onPath, 'path');
  if (process.env.LOCALAPPDATA) add(path.join(process.env.LOCALAPPDATA, 'ffmpeg', 'bin', 'ffmpeg.exe'), 'localappdata');
  if (process.env.ProgramFiles) add(path.join(process.env.ProgramFiles, 'ffmpeg', 'bin', 'ffmpeg.exe'), 'programfiles');
  return list;
}

/** 两个绝对路径是不是同一个文件(大小写,短名,结尾斜杠都归一) */
function samePath(a, b) {
  try { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(); } catch (_) { return false; }
}

function ffmpegPath() {
  if (ffmpegChecked) return ffmpegResolved;
  ffmpegChecked = true;
  ffmpegShadowed = '';
  const onPath = which('ffmpeg');
  for (const cand of ffmpegCandidates(onPath)) {
    try {
      if (!fs.statSync(cand.p).isFile()) continue;
      // 文件存在不代表能用(第三方程序里带的可能是残缺的包装),跑一次 -version
      execFileSync(cand.p, ['-hide_banner', '-version'], { windowsHide: true, timeout: 10000, stdio: 'ignore' });
      ffmpegResolved = cand.p;
      ffmpegSource = cand.src;
      log(`ffmpeg: ${cand.p}`);
      // PATH 上还有另一份"能跑的",却被优先级更高的来源顶掉了 -- 必须说出来.
      // 不然"我明明装过 ffmpeg,它怎么用了别人那份"永远查不明白(自带那份尤其容易发生).
      if (cand.src !== 'path' && onPath && !samePath(onPath, cand.p)) {
        try {
          execFileSync(onPath, ['-hide_banner', '-version'], { windowsHide: true, timeout: 10000, stdio: 'ignore' });
          ffmpegShadowed = onPath;
          log(`注意:PATH 上还有 ${onPath},但按优先级用了上面这份(${cand.src});要换成它就在设置页的"视频播放"里手工指定`);
        } catch (_) { /* PATH 上那份跑不起来,没什么可惜的,不用提醒 */ }
      }
      return ffmpegResolved;
    } catch (_) { /* 换下一个候选 */ }
  }
  ffmpegResolved = null;
  ffmpegSource = '';
  return null;
}

/** 这份 ffmpeg 里有没有 libx264(convertPlayable 第 3 档重编码只认它).
 *  探测的是**编码器**,不是"ffmpeg 能不能跑":-version 跑得通不代表带了 x264
 *  (自编译常带 --disable-gpl,官方构建一般都有).结果按 exe 路径缓存,一个进程只探测一次;
 *  没装/跑不动/超时一律按"没有"处理 -- 第 3 档照跑,让 ffmpeg 自己报错,不会因此改变原有行为. */
const x264Probe = new Map();       // exe 路径 -> true / false
function ffmpegEncoderAvailable(ff, enc) {
  const key = `${ff}|${enc}`;
  if (x264Probe.has(key)) return x264Probe.get(key);
  let has = false;
  try {
    const out = execFileSync(ff, ['-hide_banner', '-encoders'], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
    // 按行匹配,免得匹配到 libx264rgb / libx265 之类的别家名字
    has = String(out).split(/\r?\n/).some((l) => l.trim().split(/\s+/)[1] === enc);
  } catch (_) { has = false; }
  x264Probe.set(key, has);
  return has;
}

/** 这份 ffmpeg 的 aac 编码器支持 `-aac_coder` 吗(2026-10-16 加的一个探针).
 *  为什么要探:见 convertPlayable 里 aac 那段的实测 -- 默认量化器只有 7.7x 实时, 加
 *  `-aac_coder fast` 后 43x, 是转封装快慢的关键开关;但万一遇到一份很老/很瘦的 ffmpeg
 *  (aac_coder 是 2015 年才有的选项), 带上它就是 "Unrecognized option" -> 三档全失败,
 *  比慢一点糟糕得多.所以**探到才加**, 探不到就退回默认(慢, 但能转).同样按 exe 路径缓存. */
const aacCoderProbe = new Map();
function aacFastCoderAvailable(ff) {
  const key = String(ff || '');
  if (aacCoderProbe.has(key)) return aacCoderProbe.get(key);
  let ok = false;
  try {
    const out = execFileSync(ff, ['-hide_banner', '-h', 'encoder=aac'], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
    ok = /aac_coder/.test(String(out));
  } catch (_) { ok = false; }
  aacCoderProbe.set(key, ok);
  if (!ok) log('这份 ffmpeg 的 aac 编码器不支持 -aac_coder:音轨转 AAC 会走默认量化器(慢约 5 倍)');
  return ok;
}

/** 硬件编码器的候选表(转码器档位为 auto/hardware 时,第 3 档会优先试它们).
 *  **必须按这个顺序**:同一台机器上通常只有一个真正可用,顺序固定才能让结果稳定,
 *  也能让"预检失败"的结论按编码器各自缓存.
 *  codec 与 opts 分开存:预检那次 `-f null` 的输出参数必须紧挨着输出文件,
 *  所以"编码器名 + 选项"要能整体插进去,不能只拼一半(见 hwEncoderPreflight). */
const HW_ENCODERS = [
  // hw = 配套的**解码**加速(2026-10-16 加):以前只换编码器, 解码还在 CPU 上软解 --
  //   10-bit HEVC 这类源上, 软解本身就吃掉一两个核, GPU 只有编码那一下在动(用户看到的
  //   "GPU 吃不满").加上 -hwaccel 之后解+编都在 GPU 上, 硬编那一档能明显快一截.
  //   ⚠ 不要同时上 -hwaccel_output_format:那样帧留在显存里, 会和下面的 -pix_fmt yuv420p
  //     以及 scale 打架(要配 hwdownload/scale_cuda), 得不偿失; 默认的"解在 GPU,回内存,再送编码器"
  //     已经够快, 也不会因为滤镜链改动而引入新坑.
  { codec: 'h264_nvenc', label: 'NVIDIA NVENC', hw: 'cuda', opts: ['-preset', 'p4', '-tune', 'hq', '-rc', 'vbr', '-cq', '23', '-b:v', '0'] },
  { codec: 'h264_qsv', label: 'Intel Quick Sync', hw: 'qsv', opts: ['-preset', 'veryfast', '-global_quality', '23', '-look_ahead', '1'] },
  { codec: 'h264_amf', label: 'AMD AMF', hw: 'd3d11va', opts: ['-quality', 'balanced', '-rc', 'cqp', '-qp_i', '23', '-qp_p', '23'] },
  { codec: 'h264_videotoolbox', label: 'Apple VideoToolbox', opts: ['-q:v', '55'] },
];

/** 硬件编码"对这段输入到底能不能跑"的负结果缓存(键 = 编码器|输出像素格式|输入编码|分辨率档).
 *  和 x264Probe 分开:那个是"这份 ffmpeg 带不带这个编码器"(进程级,一条命令就能问),
 *  这个是"这张卡/这份驱动能不能吃这段输入",只有真跑一帧才知道.
 *  ⚠ 键里必须带输入特征:同是 h264_nvenc,A 文件能编不代表 B 文件能编
 *  (分辨率上限,10bit,色度取样都不一样),绝不能只按编码器名缓存. */
/** 预检缓存的键:编码器 + 输入编码 + 输出像素格式 + 分辨率档.
 *  抽成函数是因为"手动重新检测"那颗按钮也要拼同一个键(见 POST action:probe). */
function hwProbeKey(codec, vfmt, vpix, vres) {
  return `${codec}|${vfmt}|${vpix}|${vres}`;
}

/** 拿一段 lavfi 现场生成的测试源探"这个编码器现在能不能跑".
 *  ⚠ 故意**不写 hwProbe** -- 那张表是用来回答"某个真实文件族能不能编"的,
 *    塞进一条合成的 lavfi 结论只会让托盘上的预检记录变成假历史.
 *  返回 { ok, err }:err 是失败时第一行 stderr,给设置页显示"为什么不行". */
async function hwProbeEncoder(ff, enc) {
  try {
    await runChild(ff, ['-hide_banner', '-loglevel', 'error', '-nostats', '-y',
      '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15:duration=0.3', '-frames:v', '1',
      '-pix_fmt', 'yuv420p', '-c:v', enc.codec, ...enc.opts, '-an', '-f', 'null', '-'],
    `ffmpeg(预检 ${enc.codec})`, 60000);
    return { ok: true, err: '' };
  } catch (e) {
    const first = String((e && e.message) || e).split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || '';
    return { ok: false, err: first };
  }
}

const hwProbe = new Map();

/** 这台机器的编码器现状(给设置页那三选显示"哪个真能用"用).
 *  x264 走的是同一套探测(结论也被缓存在 x264Probe 里,不会每次重跑 -encoders).
 *  hardware 里的 can:true 只代表"这份 ffmpeg 带这个编码器" -- 芯片/驱动能不能真编,
 *  只有对具体文件预检才知道,所以设置页上不要把它写成"可用",写成"ffmpeg 支持"才准确. */
function ffmpegEncoderStatus() {
  const out = { x264: false, hardware: [] };
  try {
    const ff = ffmpegPath();
    if (!ff) return out;
    out.x264 = ffmpegEncoderAvailable(ff, 'libx264');
    for (const he of HW_ENCODERS) {
      out.hardware.push({
        name: he.codec, label: he.label,
        can: ffmpegEncoderAvailable(ff, he.codec),
        probed: [...hwProbe.entries()].filter(([k]) => k.startsWith(he.codec + '|')).map(([k, v]) => ({ key: k, ok: v })),
      });
    }
  } catch (_) { /* 探测失败就当没有:设置页只显示文字,不该因为探测把接口打挂 */ }
  return out;
}

/** 分辨率粗档(缓存键用):像素数落进哪一档就归哪一档,避免为每个分辨率各探一遍 */
function resolutionBucket(w, h) {
  const px = (Number(w) || 0) * (Number(h) || 0);
  if (!px) return '?';
  if (px > 1920 * 1080 * 2) return '4k+';
  if (px > 1280 * 720 * 2) return 'fhd';
  if (px > 720 * 576) return 'hd';
  return 'sd';
}

/** 为"这段输入"预检硬件编码器:真跑一帧,**输出参数与第 3 档完全一致** --
 *  预检必须验证转码真正要用的那条链路(解码 -> 缩放 -> -pix_fmt yuv420p -> 编码 -> 封装),
 *  否则等于用另一条链路给硬编判"能用".1 帧的代价等于一次 seek,不是全片扫描.
 *  结论按(hwProbe 的键)缓存:同一个文件族只探一次,换档不会每部片都白跑一帧. */
async function hwEncoderPreflight(ff, enc, input, key) {
  if (hwProbe.has(key)) return hwProbe.get(key);
  try {
    // ⚠ 参数顺序(踩过两次):
    //   1) `-f null -` 是**输出参数**,必须紧挨着输出文件 `-` 写在一起;
    //   2) 中间挤进 `-c:v X -preset Y` 这类输出选项,ffmpeg 就会把 `-` 认成 `pipe:`
    //      (报 "Unable to choose an output format for 'pipe:'")-- 看起来像机器不支持硬编,
    //      其实是命令行写错了.所以顺序固定成:输入 -> 帧数/像素格式 -> 编码器+它的选项 -> 输出格式与文件.
    await runChild(ff, ['-hide_banner', '-loglevel', 'error', '-nostats', '-y',
      '-i', input, '-frames:v', '1', '-pix_fmt', 'yuv420p',
      '-c:v', enc.codec, ...enc.opts, '-an', '-f', 'null', '-'],
    `ffmpeg(硬编预检 ${enc.codec})`, 60000);
    hwProbe.set(key, true);
    return true;
  } catch (e) {
    // 日志里只说编码器名,别把整条命令吐出来(runChild 的 e.message 是整段 stderr)
    log(`硬编预检失败(${enc.codec}),这部片回落软件编码:`, String((e && e.message) || e).split(/\r?\n/).slice(0, 2).join(' | '));
    hwProbe.set(key, false);
    return false;
  }
}

/** 手工改了 ffmpeg 路径后清掉缓存,下次请求重新找(失败记录也一起清,
 *  否则刚配好 ffmpeg 的那批文件还在"十分钟内不重试"里).
 *  ⚠ libx264 的探测结果也一起清:换了一份 ffmpeg 就得重新问一次,
 *  不然"换了完整版还是说没有 x264"这种鬼故事就会出现.
 *  ⚠ 硬件编码的预检结论同理:换机器/换驱动/换 ffmpeg 之后全都要重新探. */
function resetFfmpeg() {
  ffmpegChecked = false;
  ffmpegResolved = null;
  ffmpegSource = '';
  ffmpegShadowed = '';
  x264Probe.clear();
  hwProbe.clear();
  try { clearThumbFailures(); } catch (_) {}
  resetLegacyUsable();
}
/**
 * 配置文件一律"先写 .tmp 再改名":rename 在同一个卷上是原子替换,
 * 于是断电/被杀/磁盘满都不会留下写了一半的 JSON.
 * (截断的 folders.json 会被当成"文件损坏",截断的 users.json 更糟--
 *   读不出来就等于没配用户,登录会被静默关掉.)
 */
function writeFileAtomic(file, body) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, body, 'utf8');
  try { fs.renameSync(tmp, file); }
  catch (e) { try { fs.unlinkSync(tmp); } catch (_) {} throw e; }
  /* 配置写盘成功后按文件查表广播失效信号(16 轮定案 R6). 路径精确匹配,
     动态 meta 路径不命中. 内部整体 try/catch, 广播失败不影响写盘主流程. */
  try { syncBroadcastForFile(file); } catch (e) { log(`sync commit error: ${e && e.message ? e.message : e}`); }
}

function kindOf(name) {
  const ext = path.extname(name).toLowerCase();
  if (IMG_EXT.has(ext)) return 'image';
  if (VID_EXT.has(ext)) return 'video';
  if (['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg'].includes(ext)) return 'audio';
  return 'other';
}

// --------------------------------------------------- 文件夹(根目录)配置
// 网页可以同时展示多个文件夹.清单存在 folders.json 里,改完即时生效,
// 不用重启服务.路径的第一段就是文件夹的"显示名",例如
//   Data/Picture/1.jpg  ->  X:\Media\Picture\1.jpg

let roots = null;
let rootsStamp = -1;
let rootsCheckedAt = 0;
let rootsBroken = false;   // folders.json 损坏(和"压根没配置"是两回事)
let rootsSorted = [];      // 按路径长度降序缓存:rootFor 每条路径都要用,不能每次现排
let overrides = {};        // 权限覆盖表(与 roots 一起从 folders.json 读出来,同一份节流)

/** 相对路径 key 的规范化:反斜杠转正斜杠 + 去空段 + 去首尾斜杠 + 转小写.
 *  存储和比较都走这一份,免得 "A/B" 与 "a\b" 各算一条(权限覆盖表就是按它查的). */
function normRelKey(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '/')
    .split('/')
    .filter((x) => x !== '')
    .join('/')
    .toLowerCase();
}

/** users 字段规整.三态语义:
 *    省略 / null -> undefined(所有人可见,**不补 []**)
 *    []          -> [](仅本机可见)
 *    名单        -> 名单(去非字符串 / 空串 / 大小写不敏感的重复项)
 *  不是数组属于"配置被写坏了":按最保守的 [](仅本机可见)处理,并记一条日志 --
 *  默默吞掉非法值的话,用户之后根本查不出这条权限是怎么来的. */
/* ==== 文件夹(根目录)配置 ==== */
function normalizeUsers(raw, label) {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    warnOnce('users-invalid:' + String(label || '?'),
      'folders.json: ' + String(label || '?') + ' 的 users 字段非法,已按仅本机可见处理');
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const s = x.trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/** overrides 规整:key 规范化,空 key / 非对象 value 直接跳过,
 *  规范化后重复的**后者覆盖前者**. */
function normalizeOverrides(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of Object.keys(raw)) {
    const nk = normRelKey(k);
    if (!nk) continue;
    const v = raw[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const users = normalizeUsers(v.users, nk);
    out[nk] = (users === undefined) ? {} : { users };
  }
  return out;
}

/** 覆盖表的 key 必须落在某个已配置文件夹之下,且规整后非空.
 *  不校验的话,overrides 里会留下一条谁也用不到的键:canAccess 永远匹配不上它,
 *  而权限窗口却会把它当一条真实规则渲染出来. */
function validOverrideKey(key, rootsList) {
  const k = normRelKey(key);
  if (!k) return false;
  return (rootsList || []).some((r) => {
    const rn = normRelKey(r && r.name);
    return rn !== '' && (k === rn || k.startsWith(rn + '/'));
  });
}

function writeRootsFile(list, overridesIn) {
  const ov = (overridesIn && typeof overridesIn === 'object' && !Array.isArray(overridesIn))
    ? overridesIn : {};
  const body = JSON.stringify({
    folders: (list || []).map((r) => {
      const o = { name: r.name, path: r.path };
      // undefined = "所有人可见",按 01 的规则**不写回磁盘**:
      // 写成 null 或 [] 都会和"显式清空"混起来,下次读盘语义就变了.
      if (r.users !== undefined) o.users = r.users;
      // 空隐藏名单不写: 一个字段都没有 = 没有隐藏项, 和写 [] 等价, 但文件更干净.
      if (Array.isArray(r.hidden) && r.hidden.length) o.hidden = r.hidden;
      return o;
    }),
    overrides: ov,
  }, null, 2);
  writeFileAtomic(CONFIG_FILE, body);
}

/** 读 folders.json:返回 { folders, overrides };文件不存在或损坏返回 null.
 *  两个字段一起解析:权限覆盖表就在同一个文件里. */
function readRootsFile() {
  let raw;
  try { raw = fs.readFileSync(CONFIG_FILE, 'utf8'); } catch { return null; }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1); // 容忍 BOM
  let data;
  try { data = JSON.parse(raw); }
  catch {
    rootsBroken = true;
    warnOnce('roots', '警告:folders.json 不是合法 JSON,已停用所有文件夹(在设置页的"共享文件夹"里点一次保存就能修好)');
    return null;
  }
  let folders = null;
  let ovRaw = null;
  if (Array.isArray(data)) folders = data;
  else if (data && typeof data === 'object') {
    if (Array.isArray(data.folders)) { folders = data.folders; ovRaw = data.overrides; }
    // PowerShell 的 ConvertTo-Json 会把单元素数组序列化成对象,这里兜一下
    else if (data.folders && typeof data.folders === 'object') { folders = [data.folders]; ovRaw = data.overrides; }
    else if (typeof data.path === 'string') { folders = [data]; }
  }
  if (folders === null) {
    rootsBroken = true;
    warnOnce('roots-shape', '警告:folders.json 结构无法识别,已停用所有文件夹(在设置页的"共享文件夹"里点一次保存就能修好)');
    return null;
  }
  return { folders, overrides: normalizeOverrides(ovRaw) };
}

/** 规整:路径转绝对,显示名去重,丢掉非法项 */
function normalizeRoots(list) {
  const out = [];
  const used = new Set();
  for (const raw of list || []) {
    const rawPath = typeof raw === 'string' ? raw : (raw && raw.path);
    if (!rawPath) continue;
    let abs;
    try { abs = path.resolve(String(rawPath)); } catch { continue; }
    let name = String((raw && raw.name) || path.basename(abs) || abs);
    // 显示名允许冒号: 盘符根的默认名是资源管理器那种 "备份 (G:)", 冒号只出现在盘符后缀里.
    // name **不参与任何磁盘路径**(只做显示 + 权限覆盖表键的第一段, 键用 json 存),
    // 所以不必像文件名那样把 ":" 洗成 "_". 斜杠必须禁: 它是覆盖表键的分隔符.
    name = name.replace(/[\\/*?"<>|]/g, '_').replace(/^\.+/, '').trim() || 'folder';
    let candidate = name;
    let i = 2;
    while (used.has(candidate.toLowerCase())) candidate = `${name} (${i++})`;
    used.add(candidate.toLowerCase());
    // users 必须原样透传(省略 = 所有人可见):只留 name / path 的话,
    // 保存一轮文件夹清单就把权限名单丢光了.
    // hidden 同理: 它是这个根的"列表里不显示哪些子目录", 每次保存清单都得带着走.
    const entry = { name: candidate, path: abs, users: normalizeUsers(raw && raw.users, candidate) };
    const hidden = normalizeHidden(raw && raw.hidden);
    if (hidden.length) entry.hidden = hidden;
    out.push(entry);
  }
  return out;
}

// ------------------------------------------------- 浏览时的过滤(2026-10-22 晚)
// 两件事, 都是"列表里别显示", 都不碰磁盘:
//   1) 每个根自己的隐藏名单(hidden): 用户把用不上的子目录收起来, 随时能恢复.
//   2) 全局的"隐藏系统文件"开关: $RECYCLE.BIN / System Volume Information 这类目录,
//      默认隐藏(等于以前硬编码的效果), 关掉开关就显示出来.
// ⚠ 隐藏只决定"列表里列不列", **不改访问权限**: 直链 / 搜索仍可能碰到它们.
//   要禁止别人看, 那是"可见用户"的事, 两者不是一回事.

const BROWSE_CFG_FILE = path.join(DATA_DIR, 'browse.json');
let browseCfgCache = { stamp: -2, value: { hideSystem: true } };

/** 浏览选项. 文件不存在 / 坏了 = 默认值(隐藏系统目录), 也就是老版本的行为. */
function getBrowseOpts() {
  let stamp = -1;
  try { stamp = fs.statSync(BROWSE_CFG_FILE).mtimeMs; } catch { stamp = -1; }
  if (stamp === browseCfgCache.stamp) return browseCfgCache.value;
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(BROWSE_CFG_FILE, 'utf8')); } catch { raw = null; }
  const value = { hideSystem: (raw && typeof raw.hideSystem === 'boolean') ? raw.hideSystem : true };
  browseCfgCache = { stamp: stamp, value: value };
  return value;
}

function setBrowseOpts(patch) {
  const cur = getBrowseOpts();
  const next = {
    hideSystem: (patch && typeof patch.hideSystem === 'boolean') ? patch.hideSystem : cur.hideSystem,
  };
  writeFileAtomic(BROWSE_CFG_FILE, JSON.stringify(next, null, 2) + '\n');
  browseCfgCache = { stamp: -2, value: next };   // -2 保证下一次 stat 一定重读
  return next;
}

/** 隐藏名单的清洗: 统一成 / 分隔的相对路径, 去掉空段与 . / ..(不许跳出根), 去重(小写比). */
function normalizeHidden(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const x of raw) {
    const s = String(x == null ? '' : x).replace(/\\/g, '/').split('/')
      .filter((q) => q && q !== '.' && q !== '..').join('/');
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/** abs 在 rootPath 里面的相对路径(小写, / 分隔); 不在里面就返回 null. */
function relInRoot(rootPath, abs) {
  const win = process.platform === 'win32';
  const r = win ? String(rootPath).toLowerCase() : String(rootPath);
  const a = win ? String(abs).toLowerCase() : String(abs);
  if (a === r) return '';
  const prefix = r.endsWith(path.sep) ? r : r + path.sep;
  if (!a.startsWith(prefix)) return null;
  return a.slice(prefix.length).replace(/\\/g, '/');
}

/** 这个绝对路径是不是被这个根隐藏了.
 *  祖先被隐藏 = 整棵子树都不列(隐藏了 a, 就不用再单独隐藏 a/b). */
function isHiddenUnder(root, abs) {
  if (!root || !root.hidden || !root.hidden.length) return false;
  const rel = relInRoot(root.path, abs);
  if (!rel) return false;
  const set = new Set(root.hidden.map((x) => String(x).toLowerCase()));
  let acc = '';
  for (const seg of rel.split('/')) {
    acc = acc ? acc + '/' + seg : seg;
    if (set.has(acc)) return true;
  }
  return false;
}

// ---------------------------------------------------- 盘符的显示名

/* Windows 资源管理器显示的是 "卷标 (盘符)", 例如 "备份 (G:)"; 没有卷标时按卷类型给通称
   (本地磁盘 / 可移动磁盘 / 网络驱动器 / DVD 驱动器). 照抄这一套的理由: 用户认的是卷标而不是
   盘符 -- 加了三个盘之后没人记得住哪个字母是哪个.
   卷标只能问系统, Node 没有读卷标的 API. 用 Get-CimInstance Win32_LogicalDisk;
   **不要用 wmic**: 新系统上它已经被移除了(和盘符枚举那段同一个理由).
   结果缓存 60 秒: U 盘插拔后一分钟内就能看到新卷标, 又不会每次列目录都起一个 PowerShell.
   取不到(非 Windows / 被执行策略拦下 / 超时)就返回空表, 调用方退回纯盘符 -- 绝不因此报错. */
const DRIVE_KIND = { 2: '可移动磁盘', 3: '本地磁盘', 4: '网络驱动器', 5: 'DVD 驱动器', 6: 'RAM 磁盘' };
const DRIVE_VOL_TTL = 60000;
let driveVolCache = { at: 0, map: new Map() };

function readDriveVolumes() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(new Map());
    execFile('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-Command',
      'Get-CimInstance -ClassName Win32_LogicalDisk | ForEach-Object { "$($_.DeviceID)|$($_.DriveType)|$($_.VolumeName)" }',
    ], { encoding: 'utf8', timeout: 6000, windowsHide: true }, (err, out) => {
      const map = new Map();
      if (!err && out) {
        for (const line of String(out).split(/\r?\n/)) {
          const m = /^([A-Za-z]:)\|(\d+)\|(.*)$/.exec(line.trim());
          if (m) map.set(m[1].toUpperCase(), { label: m[3].trim(), type: Number(m[2]) });
        }
      }
      resolve(map);
    });
  });
}

async function driveVolumes() {
  if (Date.now() - driveVolCache.at < DRIVE_VOL_TTL) return driveVolCache.map;
  const map = await readDriveVolumes();
  driveVolCache = { at: Date.now(), map };
  return map;
}

/** "备份 (G:)". 卷标为空就用卷类型通称; 连类型都没有就写 "磁盘". */
function driveDisplayName(letter, info) {
  const label = String((info && info.label) || '').trim()
    || DRIVE_KIND[info && info.type] || '磁盘';
  return label + ' (' + letter + ')';
}

/** 列这台机器上真实存在的盘. name 给用户看("备份 (G:)"), path 给后端(盘符根),
 *  drive / label / dtype 一起回 -- 前端要拼提示或二次判断时不用再猜. */
async function listDrives() {
  const vols = await driveVolumes();
  const out = [];
  for (let c = 65; c <= 90; c++) {
    const letter = String.fromCharCode(c) + ':';
    const d = letter + '\\';
    try { await fsp.access(d); } catch { continue; }
    const info = vols.get(letter) || null;
    out.push({
      name: driveDisplayName(letter, info), path: d, drive: letter,
      label: info ? String(info.label || '') : '', dtype: info ? info.type : 0,
    });
  }
  return out;
}

/** 当前文件夹列表;folders.json 变了会自动重载(最多每秒 stat 一次) */
function getRoots() {
  const now = Date.now();
  if (roots && now - rootsCheckedAt < 1000) return roots;
  rootsCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(CONFIG_FILE).mtimeMs; } catch { stamp = -1; }
  if (roots && stamp === rootsStamp) return roots;
  rootsStamp = stamp;
  rootsBroken = false;
  const fromFile = readRootsFile();
  // 读坏了就**什么都不给**:退回默认根的话,万一那个目录正好存在,
  // 等于把一个用户没配置过的目录暴露出去(而且用户完全不知道为什么).
  // 文件不存在(全新安装)时:设了 BROWSE_ROOT 就用它,否则就是空列表.
  overrides = (fromFile && fromFile.overrides) ? fromFile.overrides : {};
  roots = normalizeRoots(fromFile === null
    ? (rootsBroken || !DEFAULT_ROOT ? [] : [{ name: path.basename(DEFAULT_ROOT), path: DEFAULT_ROOT }])
    : fromFile.folders);
  setRootsSorted(roots);
  realRootCache.clear();      // 清单变了,根目录的真实路径要重新解析
  return roots;
}

/** 权限覆盖表.和 getRoots 共用同一份 folders.json 与同一次 mtime 节流,
 *  不会多读一次盘. */
function getOverrides() {
  getRoots();                 // 顺手把 overrides 刷到最新(缓存命中时零成本)
  return overrides || {};
}

/** 维护 rootFor 用的那份"长的在前"缓存(嵌套根目录时先匹配长的) */
function setRootsSorted(list) {
  rootsSorted = list.slice().sort((a, b) => b.path.length - a.path.length);
}

/**
 * abs 是否在这个已配置文件夹里(含它自己).
 * 注意:盘符根目录("X:\")本身就以反斜杠结尾,不能再拼一个 path.sep,
 * 否则 "X:\子目录" 会以 "X:\\" 去比,永远匹配不上--整个盘加载进来就会报
 * "这个文件夹不在列表里,或路径越界".Windows 下按大小写不敏感比.
 */
function underRoot(abs, rootPath) {
  const win = process.platform === 'win32';
  const a = win ? abs.toLowerCase() : abs;
  const r = win ? rootPath.toLowerCase() : rootPath;
  if (a === r) return true;
  const prefix = r.endsWith(path.sep) ? r : r + path.sep;
  return a.startsWith(prefix);
}

/** 绝对路径属于哪个文件夹(嵌套时取最长的那个) */
function rootFor(abs) {
  if (!rootsSorted.length) getRoots();      // 冷启动 / 配置刚变
  return rootsSorted.find((r) => underRoot(abs, r.path)) || null;
}

/** 配置里的路径"实际指向哪"(junction / SUBST / 映射盘会被解析成真实目标).
 *  只在配置变化时算一次,realpath 是系统调用,不能放进每条路径的判定里. */
const realRootCache = new Map();
function realRoot(p) {
  if (realRootCache.has(p)) return realRootCache.get(p);
  let real = p;
  try { real = fs.realpathSync(p); } catch { /* 盘没插上/没映射,就按字面路径算 */ }
  realRootCache.set(p, real);
  return real;
}

// ------------------------------------------------- 共享文件夹的用户权限
// 三类身份:null = 本机(超级用户,永远全可见)/ 字符串 = 局域网账号 / '' 或缺失 = 匿名(一律不可见).
// 名单语义(三态):
//   省略 users 或 null -> 所有人可见     [] -> 仅本机可见     ["ain"] -> 只有 ain
// overrides 的 key 一律用 normRelKey() 规范化后再存再比.

/** 这个用户能看见的文件夹列表(不改原数组).本机拿全量 */
/* ==== 共享文件夹的用户权限 ==== */
function rootsFor(user) {
  const all = getRoots();
  if (user === null) return all.slice();
  if (typeof user !== 'string' || user === '') return [];
  return all.filter((r) => {
    const u = r.users;
    if (u === undefined || u === null) return true;            // 省略 = 所有人可见
    if (!u.length) return false;                                // [] = 仅本机可见
    return u.some((x) => String(x).toLowerCase() === user.toLowerCase());
  });
}

/** 这条路径上生效的覆盖项(从最具体的祖先往下找,找到第一个就用) */
function overrideFor(rel) {
  const ov = getOverrides();
  const parts = String(rel == null ? '' : rel).replace(/\\/g, '/').split('/').filter((s) => s !== '');
  for (let i = parts.length; i >= 1; i--) {
    const hit = ov[parts.slice(0, i).join('/').toLowerCase()];
    if (hit) return hit;
  }
  return null;
}

/** 单个前缀可不可见:先看有没有覆盖项,没有才用根自己的名单 */
function canAccessOne(rel, user) {
  const parts = String(rel == null ? '' : rel).replace(/\\/g, '/').split('/').filter((s) => s !== '');
  if (!parts.length) return true;                               // 虚拟根
  const root = getRoots().find((r) => r.name.toLowerCase() === parts[0].toLowerCase());
  if (!root) return false;                                      // 不在配置里 -> 不可见(调用方按 404 处理)
  const ov = overrideFor(parts.join('/'));
  const users = ov ? ov.users : root.users;
  if (users === undefined || users === null) return true;       // 省略 = 所有人可见
  if (!users.length) return false;                              // [] = 仅本机可见
  return users.some((x) => String(x).toLowerCase() === user.toLowerCase());
}

/** 逐层检查(含祖先可见):任何一层不可见,整条路径就不可见.
 *  注意 user 的判据是 **=== null** 才算本机:undefined / '' 一律拒绝,
 *  否则"省略了用户参数"会变成超级用户,局域网匿名请求直接拿到全量. */
function canAccess(rel, user) {
  if (user === null) return true;                               // 本机
  if (typeof user !== 'string' || user === '') return false;    // 匿名 / 参数漏传
  const clean = String(rel == null ? '' : rel).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (clean === '') return true;                                // 虚拟根
  const parts = clean.split('/').filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    if (!canAccessOne(parts.slice(0, i).join('/'), user)) return false;
  }
  return true;
}

// 越权 404 的日志按"用户 + 路径 60 秒一次"节流.
// 不节流的话,局域网里一个扫目录的脚本能把日志刷到几十 MB,真正有用的事件全被冲掉.
const denyLogAt = new Map();
const DENY_LOG_GAP_MS = 60 * 1000;
function logDenied(user, rel) {
  const key = String(user == null ? '(本机)' : user) + '\u0000' + String(rel || '');
  const now = Date.now();
  const last = denyLogAt.get(key) || 0;
  if (now - last < DENY_LOG_GAP_MS) return;
  denyLogAt.set(key, now);
  if (denyLogAt.size > 4096) {
    for (const [k, t] of denyLogAt) if (now - t > DENY_LOG_GAP_MS) denyLogAt.delete(k);
  }
  log('权限过滤:用户 ' + (user == null ? '本机' : user) + ' 访问 ' + rel + ' 被拒');
}

/** "显示名/子路径" -> 磁盘绝对路径;不在任何已配置文件夹内则返回 null.
 *  **不做权限过滤**:给"内部数据 / 已经判过权限的链路"用.
 *  请求路径上一律走下面的 resolvePath(rel, user). */
function resolvePathUnfiltered(rel) {
  const clean = String(rel == null ? '' : rel).replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean === '' || clean === '.') return null; // 虚拟根没有对应磁盘路径
  const slash = clean.indexOf('/');
  const head = slash === -1 ? clean : clean.slice(0, slash);
  const rest = slash === -1 ? '' : clean.slice(slash + 1);
  const r = getRoots().find((x) => x.name.toLowerCase() === head.toLowerCase());
  if (!r) return null;
  let abs;
  try { abs = rest ? path.resolve(r.path, rest) : r.path; } catch { return null; }
  if (!underRoot(abs, r.path)) return null;
  // 跟随软链接 / junction 后再次确认没跑出去.
  // 注意:root 本身可能就是 junction / SUBST / 映射网络盘(realpath 会解析成真实目标),
  // 所以两边都要比一次,否则这类根目录会 100% 报"路径越界".
  try {
    const real = fs.realpathSync(abs);
    if (!underRoot(real, r.path) && !underRoot(real, realRoot(r.path))) return null;
    return real;
  } catch {
    return abs; // 不存在,交给调用方返回 404
  }
}

/** 请求路径上的解析:第二参数**必填**(null = 本机,字符串 = 局域网账号).
 *  不可见时返回 null,调用方一律按 404 处理 --
 *  不区分"路径越界"和"没权限"两种 null 来源,否则响应差异会暴露"路径存在但被拦".
 *  少了第二参数就是 undefined:那既不是本机也不匹配任何账号,连本机访问私有文件夹都会 404,
 *  所以内部调用请显式写 resolvePathUnfiltered(rel) 或 resolvePath(rel, null). */
function resolvePath(rel, user) {
  if (!canAccess(rel, user)) { logDenied(user, rel); return null; }
  return resolvePathUnfiltered(rel);
}

/** 磁盘绝对路径 -> "显示名/子路径" */
function toRel(abs) {
  const r = rootFor(abs);
  if (!r) return path.basename(abs);
  if (abs === r.path) return r.name;
  return r.name + '/' + path.relative(r.path, abs).split(path.sep).join('/');
}

// ------------------------------------------------------------ 登录 / 用户
// users.json 里只存 SCRAM 的派生物, 不存明文密码, 也**不存 PBKDF2 的输出**.
//   旧版(<=1.9.x)存 hash = PBKDF2(pass) = K.  K 是口令的等价物: 拿到它就能离线爆破,
//   迟早得到原口令, 所以换成:
//     ClientKey = HMAC(K, "Client Key")   storedKey = SHA256(ClientKey)
//     ServerKey = HMAC(K, "Server Key")
//   远程管理员登录走 SCRAM(RFC 5802), 服务端只拿 storedKey 验证, 全程不需要 K;
//   浏览用的 Basic 那条路仍然要现算 K(PBKDF2), 算完立刻折成 storedKey 比对, K 不缓存不落盘.
// 用户列表为空时 = 不启用登录,和以前一样谁都能看.

const PBKDF2_ITER = 150000;
const AUTH_TTL = 15 * 60 * 1000;   // 校验通过后的内存缓存时长

// 角色只有两档. 缺省 viewer: 旧 users.json 里没有 role 的记录升级后**不会**意外变成管理员.
// 本机(127.0.0.1)不在此列 -- 它永远是超级管理员, 没有 role, 也不能被降级.
const ROLE_VIEWER = 'viewer';
const ROLE_ADMIN = 'admin';
/* ==== 登录与用户 ==== */
function normRole(v) { return v === ROLE_ADMIN ? ROLE_ADMIN : ROLE_VIEWER; }

let users = null;
let usersStamp = -1;
let usersCheckedAt = 0;
// users.json 存在但读不出来(JSON 坏了 / 结构不认 / 全是坏记录).
// 这种情况**绝不能**当成"没配用户"--那等于静默关掉登录,任何设备都能访问.
let usersBroken = false;
let localToken = '';
const authCache = new Map();       // "用户名\0sha256(密码)" -> 过期时间戳

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** K = PBKDF2(pass, salt, iter). 只在内存里活一小会儿,绝不出这个进程,也不落盘. */
function hashPassword(password, saltHex, iterations) {
  const iter = Number(iterations) || PBKDF2_ITER;
  return crypto.pbkdf2Sync(String(password), Buffer.from(String(saltHex), 'hex'), iter, 32, 'sha256').toString('hex');
}

/** 从 K 折出 SCRAM 的两个派生物.storedKey 用来验证,serverKey 用来给客户端签 serverSig(双向认证). */
function scramFromK(kHex) {
  const K = Buffer.from(String(kHex), 'hex');
  return {
    storedKey: sha256Hex(crypto.createHmac('sha256', K).update('Client Key').digest()),
    serverKey: crypto.createHmac('sha256', K).update('Server Key').digest('hex'),
  };
}

function makeUserRecord(name, password, role) {
  const salt = crypto.randomBytes(16).toString('hex');
  const keys = scramFromK(hashPassword(password, salt, PBKDF2_ITER));
  return {
    name: String(name),
    salt,
    iterations: PBKDF2_ITER,
    storedKey: keys.storedKey,
    serverKey: keys.serverKey,
    role: normRole(role),
  };
}

function writeUsersFile(list) {
  const body = JSON.stringify({
    users: list.map((u) => ({
      name: u.name,
      salt: u.salt,
      iterations: u.iterations,
      storedKey: u.storedKey,
      serverKey: u.serverKey,
      // 角色必须跟着写:漏掉就等于"存一次密码就把管理员降成 viewer"
      role: normRole(u.role),
    })),
  }, null, 2);
  writeFileAtomic(USERS_FILE, body);
}

/**
 * 读 users.json.返回 { list }; **文件存在但读不出来时返回 null**
 * (调用方沿用上一次成功的清单,绝不静默变成"没配用户"= 免密).
 */
function readUsersFile() {
  let raw;
  try { raw = fs.readFileSync(USERS_FILE, 'utf8'); } catch { return { list: [] }; } // 文件不存在 = 明确没配用户
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  let data;
  try { data = JSON.parse(raw); }
  catch {
    warnOnce('users-json', '警告:users.json 不是合法 JSON,本次沿用上次成功读取的用户清单(请检查该文件)');
    return null;
  }
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object') {
    if (Array.isArray(data.users)) list = data.users;
    else if (data.users && typeof data.users === 'object') list = [data.users];
    else if (typeof data.name === 'string') list = [data];
  }
  if (!Array.isArray(list)) {
    warnOnce('users-shape', '警告:users.json 结构无法识别,本次沿用上次成功读取的用户清单');
    return null;
  }
  const out = [];
  for (const u of list) {
    if (!u || typeof u.name !== 'string' || !u.name || !u.salt) {
      warnOnce('users-bad-item', '警告:users.json 里有缺少 name/salt 的记录,已跳过(这条用户暂时登不进来)');
      continue;
    }
    const storedKey = typeof u.storedKey === 'string' ? u.storedKey : '';
    const serverKey = typeof u.serverKey === 'string' ? u.serverKey : '';
    if (!storedKey || !serverKey) {
      warnOnce('users-bad-verifier', '警告:users.json 里有记录缺少 storedKey/serverKey,已跳过(这条用户暂时登不进来)');
      continue;
    }
    // iterations 被手改坏会永久登不进来(对不上存储的 storedKey),
    // 改成天文数字还会让每个请求阻塞事件循环几分钟--这里直接钳到合理范围.
    out.push({
      name: u.name,
      salt: String(u.salt),
      storedKey,
      serverKey,
      iterations: clampInt(u.iterations, 10000, 1000000, PBKDF2_ITER),
      role: normRole(u.role),
    });
  }
  return { list: out };
}

function getUsers() {
  const now = Date.now();
  if (users && now - usersCheckedAt < 1000) return users;
  usersCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(USERS_FILE).mtimeMs; } catch { stamp = -1; }
  if (users && stamp === usersStamp) return users;
  usersStamp = stamp;
  const next = readUsersFile();
  if (next !== null) {
    users = next.list;
    usersBroken = false;
  }
  else {
    // 第一次就读不出来:清单留空,但把"坏掉了"这件事记下来--
    // checkAuth 看到它会一律拒绝(本地托盘令牌除外),不会静默变成免登录.
    usersBroken = true;
    if (!users) users = [];
    else authCache.clear();       // 配置坏了 -> 别让旧密码继续凭缓存生效
  }
  return users;
}

function reloadUsers() {
  users = null;
  usersStamp = -1;
  usersCheckedAt = 0;
  usersBroken = false;            // 重新读一遍,之前那次损坏不再算数
  return getUsers();
}

/** 对外暴露的用户清单.带 role 只在"管理员视角"下用(设置页要渲染角色下拉),
 *  普通浏览者拿到的永远只有名字 -- 别把"谁是管理员"泄给局域网. */
function publicUsers(withRole) {
  return getUsers().map((u) => (withRole
    ? { name: u.name, role: normRole(u.role) }
    : { name: u.name }));
}

/** 按名字找一条记录(不区分大小写 -- 权限名单本来就不区分大小写,
 *  登录名却精确比, 会出现"Alice 能看但 alice 登不进"这种自相矛盾). */
function findUser(name) {
  const n = String(name || '').toLowerCase();
  return getUsers().find((u) => String(u.name).toLowerCase() === n) || null;
}

/** 生成 / 复用本机令牌:托盘拿它免密调用管理接口. */
function ensureLocalToken() {
  try {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (t) { localToken = t; return; }
  } catch { /* 新位置还没有 */ }
  localToken = crypto.randomBytes(24).toString('hex');
  writeTokenFile();
}

/** 写令牌文件,并尽量把权限收紧到"只有当前用户 + 管理员" */
function writeTokenFile() {
  try {
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
    fs.writeFileSync(TOKEN_FILE, localToken, { encoding: 'utf8', mode: 0o600 });
  } catch (e) {
    log('写 local.token 失败:', e.message);
    return;
  }
  if (process.platform !== 'win32') return;
  // 关掉继承,只留当前用户和管理员(失败也不影响功能,只是权限弱一点)
  try {
    const user = process.env.USERNAME;
    if (!user) return;
    const grants = [`${user}:(R,W)`, '*S-1-5-32-544:(R,W)', '*S-1-5-18:(F)'];
    execFileSync('icacls', [TOKEN_FILE, '/inheritance:r', '/grant:r', ...grants],
      { windowsHide: true, stdio: 'ignore' });
  } catch { /* icacls 不可用就算了:文件本身已经在用户私有目录里 */ }
}

/** 建缓存根目录(mkdir, 幂等). 原来的 migrateLegacyCache 兼带"把老版本留在 DATA_DIR 的
 *  .thumbcache / search.idx 搬过来", 2026-10-28 随 legacy 一并移除: 项目未发布,
 *  "老版本遗留"这个场景不存在, mkdir 是这里唯一还必要的工作. */
/* ==== 缩略图缓存位置与自动清理 ==== */
function ensureCacheRoot() {
  try { fs.mkdirSync(CACHE_ROOT, { recursive: true }); }
  catch (e) { log('创建缓存目录失败:', e.message); }
}

/* 目标盘可用空间(2026-10-27): 搬运确认框要报"目标盘当前可用 X", prevMove 起跑前
   也拿它做前检 -- 盘满搬到一半才失败, 比一开始就拒掉难看得多. statfsSync 是
   Node 18.15 才有的, 老版本或取不到时返回 null: 前端对 null 整行不画, 前检跳过. */
function cacheFreeBytes() {
  if (typeof fs.statfsSync !== 'function') return null;
  try {
    const st = fs.statfsSync(cacheDir());
    return st.bsize > 0 ? st.bavail * st.bsize : null;
  } catch (_) { return null; }
}

/* ================= 上一个缓存位置(prevDir)的搬运(2026-10-28) =================
   语法与 2026-10-27 那版旧位置搬运(已随 legacy 移除)同构, 差异在:
     源     -- prevSafe()(用户切缓存目录时登记的任意旧位置, 整个缓存根);
               下钻规则与 walkCacheFiles 同一套.
     白名单 -- 与 prevClear(clearCache 'all')完全同口径: 图片/视频封面缩略图 + .meta +
               图片 tmp(anywhere)/ play 桶的 mp4 与 tmp / subs 顶层的 .vtt + .json.
               搬运范围 = 删除范围, [搬运]和[删除]说的是同一批文件.
     终态   -- 没有 conflict 态: 同名同大 = 同一份缓存(同一套命名算法), 跳过并删源;
               同名不同大 = 来路不明(可能一边是坏文件), 不覆盖也不删(保守处理),
               留在原处计入 remain -> 面板停在 partial, 用户用[删除]自己裁决. */
let prevJob = null;

/* 收集 prevDir 里搬运/删除口径内的全部文件. 相对路径保留, 搬运目标 = cacheDir()/rel,
   桶结构原样对应(源 play/ab/cd.mp4 -> 目标 play/ab/cd.mp4).
   下钻规则与 walkCacheFiles 一致(两位十六进制分片 + 根下自己建的桶, subs 也算桶 --
   CACHE_MEDIA_RE 认它); stat 失败记 size = -1, 搬运循环里原样跳过
   (不报错不计数, 文件留在原处). */
async function collectPrevFiles(root) {
  const playBucket = path.join(root, PLAY_CACHE_SUB) + path.sep;
  const subRoot = path.join(root, 'subs');
  const out = [];
  const collect = async (dir, depth) => {
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    const d = depth || 0;
    const jobs = [];
    for (const it of items) {
      const full = path.join(dir, it.name);
      if (it.isFile()) {
        const inPlay = full.startsWith(playBucket);
        const inSub = path.join(dir) === path.join(subRoot);
        /* 与 clearCache('all') 的三段白名单合一(见 clearCache 内注释):
           thumbMatch 是"anywhere", play 只认 play 桶(别处的 .mp4 是用户的片子),
           subs 只认顶层一层(与 clearCache 的扁平 readdir 同口径). */
        const hit = CACHE_NAME_RE.test(it.name) || CACHE_TMP_RE.test(it.name)
          || CACHE_META_RE.test(it.name)
          || (inPlay && (CACHE_PLAY_RE.test(it.name) || CACHE_PLAY_TMP_RE.test(it.name)))
          || (inSub && (/\.vtt$/i.test(it.name) || /\.json$/i.test(it.name)));
        if (!hit) continue;
        let size = 0;
        try { size = (await fsp.stat(full)).size; } catch { size = -1; }
        out.push({ p: full, name: it.name, rel: path.relative(root, full), size });
        continue;
      }
      if (!it.isDirectory()) continue;
      const isShard = d >= 3 || CACHE_SHARD_RE.test(it.name);
      if (isShard || (d === 0 && isCacheMediaDir(it.name))) jobs.push(collect(full, d + 1));
    }
    if (jobs.length) await Promise.all(jobs);
  };
  await collect(root, 0);
  const dstRoot = cacheDir();
  for (const f of out) f.dst = path.join(dstRoot, f.rel);
  return out;
}

/* 只统计"真要复制"的字节(分母口径): 目标已有的(跳过/保留)与
   tmp(直接删)都不算, 不然搬完了进度条停在六成. 判据必须与 runPrevMove 一致;
   不一致的后果只是分母不准, 数据路径不受影响. */
async function prevCopyBytes(list) {
  let total = 0;
  for (const f of list) {
    if (f.size < 0) continue;
    if (CACHE_PLAY_TMP_RE.test(f.name) || CACHE_TMP_RE.test(f.name)) continue;
    let ex = null;
    try { ex = await fsp.stat(f.dst); } catch { ex = null; }
    if (ex) continue;
    total += f.size;
  }
  return total;
}

/* 真正的搬运循环. job 由 startPrevMove 先挂到 prevJob 上再进第一个 await --
   路由"不 await 先回 {job}"的不变式(先挂 job 再 await)在这里必须同样成立. */
async function runPrevMove(list, job) {
  const movedSrc = [];
  const keptSrc = [];
  for (const f of list) {
    let st;
    try { st = await fsp.lstat(f.p); } catch { job.done++; continue; }
    if (!st.isFile()) { job.done++; continue; }
    /* 两类 tmp(转封装半成品 / 图片 tmp)在任何位置都是垃圾: 不可寻址不可续传, 直接删. */
    if (CACHE_PLAY_TMP_RE.test(f.name) || CACHE_TMP_RE.test(f.name)) {
      try { await fsp.rm(f.p, { force: true }); job.removedTmp++; } catch { /* ignore */ }
      job.done++;
      continue;
    }
    let ex = null;
    try { ex = await fsp.stat(f.dst); } catch { ex = null; }
    if (ex) {
      if (ex.size === st.size) { job.same++; movedSrc.push(f); }
      else { job.kept++; job.keptBytes += st.size; keptSrc.push(f); }
      job.done++;
      continue;
    }
    try {
      await fsp.mkdir(path.dirname(f.dst), { recursive: true });
      /* 临时名带 .tmp 后缀: 命中现成的清理正则(CACHE_PLAY_TMP_RE / CACHE_TMP_RE),
         中断的残骸由启动全清 / 每 6h 清超 24h / cleanOldThumbs 收走. */
      const tmp = f.dst + '.' + process.pid + '.' + Date.now() + '.tmp';
      await fsp.copyFile(f.p, tmp);
      await fsp.rename(tmp, f.dst);
      /* mtime 必须抄回去: cleanOldThumbs 按 mtime 判"多久没用", 不抄的话一份很久没人看
         的缓存会被判成"刚到过", 白留几个月还把该淘汰的挤后面. */
      try { await fsp.utimes(f.dst, st.atime, st.mtime); } catch { /* ignore */ }
      job.moved++;
      job.movedBytes += st.size;
      movedSrc.push(f);
    } catch (e) {
      job.error = job.error || e.message;
    }
    job.done++;
  }
  /* 搬成功(与同大跳过)的源删掉; 保留与删不掉的留在原处 -> prevDir 里还有东西,
     登记不清. 快照的 prevFiles/prevBytes 是现算的(invalidatePrevStat 已把这趟的
     30 秒记忆作废), 面板自己就停在 partial, 不用把数目写进 thumbs.json. */
  const undeletedSrc = [];
  for (const f of movedSrc) {
    try { await fsp.rm(f.p, { force: true }); } catch { undeletedSrc.push(f); }
  }
  job.undeleted = undeletedSrc.length;
  for (const f of undeletedSrc) job.undeletedBytes += (f.size > 0 ? f.size : 0);
  job.remainFiles = keptSrc.length + undeletedSrc.length;
  job.remainBytes = job.keptBytes + job.undeletedBytes;
  if (job.remainFiles) {
    log('上一个缓存位置还有 ' + job.remainFiles + ' 个没搬走(同名不同大或删不掉), 登记保留');
  } else {
    setThumbCfg({ ...getThumbCfg(), prevDir: '' });
  }
  invalidateCacheStat();
  invalidatePrevStat();
  job.state = job.remainFiles > 0 ? 'partial' : 'done';
  job.finishedAt = Date.now();
  log('上一个缓存位置搬运完成:搬 ' + job.moved + ' / 跳过 ' + job.same + '(目标已有)'
    + (job.kept ? ' / 同名不同大保留 ' + job.kept : '')
    + (job.undeleted ? ' / 源删不掉 ' + job.undeleted : '')
    + (job.removedTmp ? ' / 删临时文件 ' + job.removedTmp : '')
    + (job.error ? ' / 有失败: ' + job.error : '')
    + (job.remainFiles ? ' / 旧位置还剩 ' + job.remainFiles : ''));
}

async function startPrevMove(list) {
  if (prevJob && prevJob.state === 'running') throw new Error('已经在搬了');
  const job = {
    id: Date.now().toString(36), state: 'running', total: list.length, done: 0,
    totalBytes: 0, movedBytes: 0, moved: 0, same: 0, kept: 0, keptBytes: 0,
    removedTmp: 0, error: '', undeleted: 0, undeletedBytes: 0,
    remainFiles: 0, remainBytes: 0, startedAt: Date.now(),
  };
  prevJob = job;
  /* job 挂上之后的第一个 await: 路由"不 await 先回 {job}"的不变式要求这样排序. */
  job.totalBytes = await prevCopyBytes(list);
  await runPrevMove(list, job);
  return job;
}

/** PBKDF2 异步版:15 万轮同步跑会占住事件循环约 50-100ms,
 *  登录请求一多(或有人拿错密码刷)图片和视频就跟着卡. */
function pbkdf2Async(password, saltHex, iterations) {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(String(password), Buffer.from(String(saltHex), 'hex'), iterations, 32, 'sha256',
      (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}

/* 登录失败的退避:局域网里谁都能用错密码刷,每次都要跑 15 万轮.
   同一个来源连续失败越多,被要求等待的时间越长(上限 30 秒). */
const authFails = new Map();      // ip -> { n, until }
const AUTH_FAIL_FREE = 5;         // 前 5 次不惩罚(正常手滑)
const AUTH_BACKOFF_MAX = 30000;

/* ==== 限速 ==== */
function authBackoffMs(ip) {
  const rec = authFails.get(ip);
  if (!rec) return 0;
  const wait = rec.until - Date.now();
  return wait > 0 ? wait : 0;
}

function noteAuthFail(ip) {
  const rec = authFails.get(ip) || { n: 0, until: 0 };
  rec.n++;
  if (rec.n > AUTH_FAIL_FREE) {
    const ms = Math.min(AUTH_BACKOFF_MAX, 500 * Math.pow(2, rec.n - AUTH_FAIL_FREE));
    rec.until = Date.now() + ms;
  }
  if (authFails.size > 1000) authFails.clear();
  authFails.set(ip, rec);
}

function clearAuthFail(ip) { authFails.delete(ip); }

/** Basic 这条路的校验. 注意这里**不再**拿 K 直接比 -- 存的已经不是 K 了:
 *  现算 K, 折一次 SHA256, 再和 storedKey 比. K 用完即弃, 不缓存也不落盘. */
async function verifyUser(list, name, password) {
  // 名字不区分大小写: 权限名单(folders[].users)本来就用 toLowerCase 比,
  // 登录名如果精确比, 会出现"权限里有 Alice, 输 alice 却登不进"的自相矛盾.
  // 建账号时禁止只差大小写的重名(见 /api/users), 所以这里不会撞到两条记录.
  const n = String(name || '').toLowerCase();
  const u = list.find((x) => String(x.name).toLowerCase() === n);
  if (!u) return false;
  const now = Date.now();
  // 命中缓存就不必再算 PBKDF2.Basic Auth 每个请求都会带凭据,
  // 若每张图片,每段视频都跑 15 万轮会被拖垮.只缓存校验成功的组合.
  // 键里带上存储的 storedKey:手工改了 users.json(换密码/删用户)后旧密码立刻失效,
  // 不用等这 15 分钟缓存过期.
  const key = n + '\u0000' + u.storedKey + '\u0000' + crypto.createHash('sha256').update(String(password)).digest('hex');
  const hit = authCache.get(key);
  if (hit && hit > now) return true;
  let calc, expect;
  try {
    // 存的不是 K 本身, 也不是 SHA256(K), 而是 SHA256(ClientKey) -- 所以要先折一次 HMAC.
    // (别图省事写成 sha256(K): 那和 storedKey 永远对不上, 表现为"密码明明对却登不进".)
    calc = Buffer.from(scramFromK(await pbkdf2Async(password, u.salt, u.iterations)).storedKey, 'hex');
    expect = Buffer.from(String(u.storedKey), 'hex');
  } catch { return false; }
  if (calc.length !== expect.length || !crypto.timingSafeEqual(calc, expect)) return false;
  if (authCache.size > 500) authCache.clear();
  authCache.set(key, now + AUTH_TTL);
  return true;
}

/**
 * 校验一个请求.返回对象:
 *   { ok: true, user: null }     本机,超级用户
 *   { ok: true, user: 'ain' }    局域网用户,Basic Auth 通过
 *   { ok: false, reason: 'denied' | 'broken' | 'noaccount' | 'wait' }
 * 是 async 的:PBKDF2 不能同步跑在请求路径上.
 *
 * 规则(按需求定死):
 *   - **本机**(127.0.0.1 / ::1)永远免密:托盘,以及本机浏览器打开都不用登录;
 *   - **局域网 / 其它设备**必须用账号密码登录,一个账号都没配就一律拒绝
 *     (以前"没配用户 = 谁都能看"的行为已经取消).
 */
async function checkAuth(req) {
  if (isLocalRequest(req)) return { ok: true, user: null };        // 本机免密
  if (usersBroken) return { ok: false, reason: 'broken' };         // 配置坏了:拒绝(fail closed)
  const list = getUsers();
  if (!list.length) return { ok: false, reason: 'noaccount' };     // 局域网 + 没配账号:明确拒绝
  // 网页登录发的那张 cookie: 命中就不必再走 Basic.
  // 排在退避检查之前 -- 已登录的人不该被别人的失败尝试连累.
  const cs = contentSessionFrom(req);
  if (cs) return { ok: true, user: cs.user };
  const ip = clientIp(req);
  // 已经在退避里就直接打回,连 PBKDF2 都不跑(否则刷错密码仍然能耗光 CPU)
  if (authBackoffMs(ip) > 0) return { ok: false, reason: 'wait' };
  const hdr = String(req.headers.authorization || '');
  /* 2026-11-12: 完全没带凭据的请求**不计失败**.
     原来这里也 noteAuthFail, 于是浏览器打开登录页会先打几个 401(GET / 与 /favicon.ico),
     每个都记一次; 几个陈旧标签页自己刷新就能把同一个 IP 顶进退避, 连正确密码也进不来
     (实测: 连续失败 6 次进 429, 见 test/p1check.mjs).
     无凭据请求不存在"猜密码"这回事 -- 真正的暴力破解必须带 Basic 头或走 /api/login,
     所以下面两条(带 Basic 但解不开 / 校验不对)照旧计数, 防护不受影响. */
  if (!hdr.startsWith('Basic ')) return { ok: false, reason: 'denied' };
  let decoded;
  try { decoded = Buffer.from(hdr.slice(6).trim(), 'base64').toString('utf8'); }
  catch { noteAuthFail(ip); return { ok: false, reason: 'denied' }; }
  const i = decoded.indexOf(':');
  if (i < 0) { noteAuthFail(ip); return { ok: false, reason: 'denied' }; }
  const who = decoded.slice(0, i);
  if (await verifyUser(list, who, decoded.slice(i + 1))) {
    clearAuthFail(ip);
    // 返回**记录里的规范写法**: 登录名不区分大小写, 用户输 "alice" 而记录是 "Alice" 时,
    // 必须把 Alice 往下传 -- 权限名单(folders[].users)里存的是规范写法,
    // 传小写进去会让"已登录却看不到自己的文件夹".
    const rec = findUser(who);
    return { ok: true, user: rec ? rec.name : who };
  }
  noteAuthFail(ip);
  return { ok: false, reason: 'denied' };
}

/* ============================================================ 远程管理员通道
   2026-10-21 新增. 与"浏览"完全分开的第二条认证链, 只服务 /api/admin/*.

   为什么不复用 Basic(这条最容易被质疑,先写清楚):
     1) Basic 的凭据是**浏览器自动附带**的. 只要管理接口认它, 任何恶意页面发一个
        <form method=POST enctype=text/plain> 过来就会被带上凭据 -> 结构性 CSRF.
     2) 现有 isLocalPageRequest 的第一道判据是"Host 必须是回环别名", 局域网来源
        (Host = 192.168.x.x:8787) 第一行就返回 false -> 远程场景那套 CSRF 防线等于不存在.
     3) Basic 没有会话,没有注销,没有过期, 密码每次请求都在链路上.
   所以管理通道的硬约束是: **凭据不能由浏览器自动附带**. 不用 cookie,不用 Basic,
   改为 sessionStorage 里的 sid + 自定义头 X-Admin-Sid. 不是 cookie 之后,
   CSRF 这一类问题整体消失, 连 CSRF token 都不需要造.

   口令为什么不上链路:
     明文 HTTP 下局域网嗅探是真实风险, 而密码会被复用到别的系统.
     所以登录走 SCRAM 的密码学(ClientKey/StoredKey/ServerKey + proof XOR), 链路上只有
     proof, 换一个 nonce 就作废. 服务端**不跑 PBKDF2**(用 storedKey 就能验), 所以
     登录接口不耗 CPU, 防爆破完全靠下面的限速.

   为什么不用 RFC 5802 那套字符串语法:
     我们把 authMessage 换成了固定的竖线拼接(见 adminAuthMessage). 密码学部分一模一样,
     但省掉了 gs2 header / base64 的 "biws" / 用户名里的逗号和等号要转义这一整类坑.
     只有自己的两端在对话, 没有互操作需求, 不值得为了"像 SCRAM"去背那份文法.

   为什么没有"每请求签名":
     评估过 SigV4 式签名, 放弃了. 对被动嗅探, sid 绑定来源 IP 已经够了(换台机器直接 401);
     对能中转 TCP 的主动 MITM, 应用层签名一点用都没有(他照转不误).
     代价却是实打实的: 多存一个长期密钥,body 要在鉴权阶段缓冲一次,时间窗和 nonce 缓存
     要维护. 这是本项目里少见的一处"减去功能反而更安全".
   ============================================================================ */

const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const ADMIN_SECRET_FILE = path.join(DATA_DIR, 'admin-secret.key');
const ADMIN_AUDIT_FILE = path.join(LOG_DIR, 'admin-audit.log');
const ADMIN_AUDIT_MAX = 1024 * 1024;   // 单份审计日志上限, 超过就轮转
const ADMIN_AUDIT_KEEP = 3;

// 远程管理**默认关闭**. 想开必须本机在设置页打开并勾一句确认(见 /api/admin/config).
// 理由: 这个功能一旦开着, 局域网里任何能访问端口的人都会看到登录入口;
// 而绝大多数使用场景里, 改配置本来就在那台电脑上.
const ADMIN_DEFAULTS = { remoteEnabled: false, sessTtl: true, idleMinutes: 10, maxMinutes: 120 };
/* maxMinutes 上界 10080 = 7 天 (原 maxHours 上界 168 小时, 同一上限换算成分钟).
   2026-11-16: 时限统一存分钟, maxHours 退役 -- 两个数字同单位, UI 的 [分钟|小时] 换算才能对称. */
const ADMIN_LIMITS = { idleMinutes: [1, 720], maxMinutes: [1, 10080] };

/* 远程管理员权限项(2026-10-31 落码; 2026-11-16 扩充三项 + 加回 browseopts;
   2026-11-17 从 cache 拆出 play).
   项数: 基础 11 + 提权 8.
   10-31 那次是"look 拆出 cache(+1) / browseopts 移出面板(-1)", 一进一出抵消, 当时仍是 14;
   11-16 这次: browseopts 回来 + sessTtlCtl / kickBatch / perms 三个新项.
   def = 当前线上行为(升级迁移按这个, 不能按"全关"或"全开"):
     log/audit          = 远程管理员本来就**能**读(日志是脱敏版, 审计本来就对远程可读);
     look/cache/search  = 主题/封面/缓存/搜索这些"纯显示与运维"配置, 远程管理员本来就能改
                          (look 与 cache 原是一项, 拆开之后两项都开才等于升级前的行为);
     logRaw/sessionsView = 本来就不行(日志脱敏 / 会话只见自己);
     roots/browse/browseopts = 本来就 403(2026-10-24 C 档一刀切; browseopts 当时连面板一起移出);
     grantRole/adminAcct/chanCtl/auditDel/kickOthers = 本来就 403(第 4 组"权限与通道");
     sessTtlCtl/kickBatch/perms = 2026-11-16 新增, 没有"升级前行为", 一律默认关.
   ⚠ browseopts(隐藏系统文件夹)是 v2 M1 移出,11-16 重新加入的. 它管的是"这台电脑对所有访客
     展示什么", 不是"远程能不能做" -- 现在回到面板(共享范围组).
     ⚠ 重新加入必须配 STRICT_NEW_KEYS: 老配置若残留 browseopts:true, 不能继承,
     否则升级等于悄悄把一项权限打开. 本机自己的开关(主界面[隐藏系统文件夹])与本清单无关. */
const ADMIN_PERM_DEFAULTS = {
  log: true, logRaw: false, audit: true, sessionsView: false,
  /* 2026-11-17 新增 play: 从 cache 里拆出来的"视频播放"能力(转码器 / 硬件预检 / FFmpeg 位置).
     默认 true 且**不进 STRICT_NEW_KEYS** -- 它不是新能力, 升级前这活就由 cache 管着. */
  look: true, cache: true, search: true, roots: false, browse: false, browseopts: false,
  play: true,
  grantRole: false, adminAcct: false, chanCtl: false, auditDel: false, kickOthers: false,
  sessTtlCtl: false, kickBatch: false, perms: false,
};
/* 新增项的迁移口径: 只认显式 true, 缺省 / 老配置残留一律 false.
   与老项分开写, 因为新项没有"升级前行为"可继承.
   ⚠ 但"老配置"与"用户刚存过的配置"必须能分辨, 否则新项永远存不进去(读回来又被清掉).
     判据是 permVer 这个落盘版本号: 文件里没有它 = 升级前的老文件, 新项一律 false;
     有它 = 这份配置由本版本写过, 新项按用户的选择读. */
const PERM_SCHEMA = 2;
const STRICT_NEW_KEYS = new Set(['browseopts', 'sessTtlCtl', 'kickBatch', 'perms']);
const ADMIN_PERM_KEYS = Object.keys(ADMIN_PERM_DEFAULTS);
/* migrate = true: 按"老配置"处理, 新项一律 false.
   migrate = false: 按用户选择处理, 新项认显式 true.
   (2026-11-16 踩过: 只写一个模式时, 迁移会把残留 browseopts:true 继承进来, admcheck 第 15 节当场抓到.) */
/* ==== 远程管理员通道: 配置与权限 ==== */
function normAdminPerms(src, migrate) {
  const o = (src && typeof src === 'object') ? src : {};
  /* X1 迁移: 老 admin.json 没有 cache 字段时, 取旧 look 的值给它, 而不是吃缺省 true.
     否则"把 look 关过的机器"升级之后, 缓存权限会自己打开 -- 等于升级悄悄放权. */
  const inheritCache = (o.cache === undefined && o.look !== undefined) ? (o.look === true) : undefined;
  /* 同一套判据的第二例(2026-11-17): play 从 cache 拆出来, 老配置没有 play 字段时取 cache 的值.
     不这么做就有两个方向都错:
       - cache 关着 + play 取默认 true -> 升级悄悄放权(转码能力凭空多出来);
       - cache 开着 + play 取默认 false -> 升级悄悄收权(远程突然改不了转码器).
     两处口径必须一致, 所以这段紧挨着 inheritCache 写. */
  const inheritPlay = (o.play === undefined && o.cache !== undefined) ? (o.cache === true) : undefined;
  const out = {};
  for (const k of ADMIN_PERM_KEYS) {
    if (k === 'cache' && inheritCache !== undefined) { out[k] = inheritCache; continue; }
    if (k === 'play' && inheritPlay !== undefined) { out[k] = inheritPlay; continue; }
    if (STRICT_NEW_KEYS.has(k)) { out[k] = migrate ? false : (o[k] === true); continue; }
    out[k] = o[k] === undefined ? ADMIN_PERM_DEFAULTS[k] : o[k] === true;
  }
  return out;
}

/* "最后修改"那行的数据(v2 A2). 只是一句展示用的摘要, 不参与任何鉴权判断 --
   读坏了(缺字段 / 时间不是数 / note 不是串)就当没有, 面板于是不画那一行, 不报错.
   note 限 60 字: 它来自前端的 permNote, 不截断就等于把任意长度的输入写进配置文件.
   2026-11-16: 加 by(谁改的) 与 target(改的是哪一份, 空 = 全局).
   ⚠ 这里是白名单式返回: 不在这里列出的字段一律被丢掉, 写了也读不回来. */
function normPermLog(src) {
  const o = (src && typeof src === 'object') ? src : null;
  if (!o) return null;
  const at = Number(o.at);
  if (!Number.isFinite(at) || at <= 0) return null;
  const note = typeof o.note === 'string' ? o.note.slice(0, 60) : '';
  const by = typeof o.by === 'string' ? o.by.slice(0, 60) : '';
  const target = typeof o.target === 'string' ? o.target.slice(0, 20) : '';
  return { at, note, by, target };
}

let adminCfg = null;
let adminCfgStamp = -1;
let adminCfgCheckedAt = 0;

function clampAdminNum(v, key) {
  const [lo, hi] = ADMIN_LIMITS[key];
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return ADMIN_DEFAULTS[key];
  return Math.min(hi, Math.max(lo, n));
}

/* 管理员页时长输入框的单位是跨管理员画面状态, 落 admin.json.
   白名单只有 idle 与 max 两颗, 值只有 minute 与 hour. 老配置缺字段一律 minute. */
function normUiUnits(src) {
  const o = (src && typeof src === 'object') ? src : {};
  return { idle: o.idle === 'hour' ? 'hour' : 'minute', max: o.max === 'hour' ? 'hour' : 'minute' };
}

function readAdminCfg() {
  const fallback = () => Object.assign({}, ADMIN_DEFAULTS, { remotePerms: normAdminPerms(null), permLog: null, userPerms: {}, uiUnits: normUiUnits(null) });
  let raw;
  try { raw = fs.readFileSync(ADMIN_FILE, 'utf8'); } catch { return fallback(); }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  let d;
  try { d = JSON.parse(raw); } catch {
    warnOnce('admin-json', '警告:admin.json 不是合法 JSON,本次按"远程管理关闭"处理');
    return fallback();
  }
  const o = (d && typeof d === 'object') ? d : {};
  /* 2026-11-16: 时限改存分钟(maxHours 退役). 老配置只有 maxHours(小时), 这里按 x60 迁一次;
     下次 writeAdminCfg 落盘后老字段自然消失.
     ⚠ clamp 的 key 必须传 maxMinutes: ADMIN_LIMITS 里已经没有 maxHours,
       传旧 key 会在解构处抛 TypeError, 而本函数被 getAdminCfg 无 try/catch 调用 -> 每个请求都 500. */
  const rawMax = o.maxMinutes !== undefined
    ? o.maxMinutes
    : (Number(o.maxHours) || 2) * 60;
  return {
    // 读坏了一律当 false: 这是 fail closed 的一侧, 宁可让用户重开一次
    remoteEnabled: o.remoteEnabled === true,
    /* 会话时限: 缺省**开**(保持现状). 只有显式 false 才算关 --
       读坏了不许把自己放开成"远程永不过期", 那是一条安全边界. */
    sessTtl: o.sessTtl !== false,
    idleMinutes: clampAdminNum(o.idleMinutes, 'idleMinutes'),
    maxMinutes: clampAdminNum(rawMax, 'maxMinutes'),
    // 权限缺项按缺省补(升级迁移: 老 admin.json 没有 remotePerms 字段, 补出来 = 现行为)
    // 新项是否继承看 permVer: 老文件(无版本号)一律不继承, 本版本写过的按用户选择读
    remotePerms: normAdminPerms(o.remotePerms, o.permVer !== PERM_SCHEMA),
    // 面板顶部"最后修改"那一行(A2): 上一次改权限清单的时间与摘要
    permLog: normPermLog(o.permLog),
    // 按账号的单独清单(2026-11-16): 缺省 {} = 全部账号继承全局, 与升级前完全一致.
    // 逐条过 normAdminPerms: 手工改坏的条目按"全关"处理(fail closed), 不会变成半开的怪清单.
    userPerms: normUserPerms(o.userPerms, o.permVer !== PERM_SCHEMA),
    uiUnits: normUiUnits(o.uiUnits),
  };
}

/** 逐账号的权限清单: 只留"账号名 -> 完整权限项".
 *  非法条目(值不是对象 / 键名空)一律丢掉 -- 一份坏清单比没有清单更危险,
 *  因为它会顶替全局那份, 让该账号掉到"几乎全关"或者"某项意外开着". */
function normUserPerms(src, migrate) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const k of Object.keys(src)) {
    const name = String(k).trim();
    if (!name) continue;
    const v = src[k];
    if (!v || typeof v !== 'object') continue;
    out[name] = normAdminPerms(v, migrate);
  }
  return out;
}

/** admin.config 的审计摘要: 只写"变了什么".
    形如 `perms:+kickBatch,-logRaw chan:sessTtl=off,idleMinutes=720`; 什么都没变写 "无变化".
    为什么要它: 原来 target 是整份配置的 JSON.stringify, 被 auditFmt 截到 200 字符 --
    14 项时就已经是半截, 项数增加之后完全看不出改了哪一项. */
/** 两份清单的差异 -> `+a,-b`. 空串 = 没变. 全局与按账号都用它, 免得两套算法漂移. */
function permListDelta(base, after) {
  const bp = base || {};
  const np = after || {};
  const keys = Object.keys(Object.assign({}, bp, np));
  const on = keys.filter((k) => bp[k] !== true && np[k] === true).map((k) => '+' + k);
  const off = keys.filter((k) => bp[k] === true && np[k] !== true).map((k) => '-' + k);
  return on.concat(off).join(',');
}

/** admin.config 的审计摘要: 只写"变了什么".
    形如 `perm:Beta_A:+logRaw,-perms chan:sessTtl=off` / `perms:+kickBatch` / `perm:Beta_A:reset`;
    什么都没变写 "无变化".
    为什么要它: 原来 target 是整份配置的 JSON.stringify, 被 auditFmt 截到 200 字符 --
    14 项时就已经是半截, 项数增加之后完全看不出改了哪一项.
    scope(2026-11-16 按账号): 空 = 全局(前缀 `perms:`); 有值 = 那一份(前缀 `perm:<账号>:`),
    所以没用按账号的人看到的老审计行格式不变. */
function adminCfgDiff(before, next, scope, permDelta, reset) {
  const seg = [];
  const d = permDelta === undefined ? permListDelta(before && before.remotePerms, next && next.remotePerms) : permDelta;
  if (reset) seg.push('perm:' + scope + ':reset');
  else if (d) seg.push((scope ? 'perm:' + scope + ':' : 'perms:') + d);
  const ch = [];
  if (before.remoteEnabled !== next.remoteEnabled) ch.push('remoteEnabled=' + (next.remoteEnabled ? 'on' : 'off'));
  if (before.sessTtl !== next.sessTtl) ch.push('sessTtl=' + (next.sessTtl ? 'on' : 'off'));
  if (before.idleMinutes !== next.idleMinutes) ch.push('idleMinutes=' + next.idleMinutes);
  if (before.maxMinutes !== next.maxMinutes) ch.push('maxMinutes=' + next.maxMinutes);
  const bu = before.uiUnits || normUiUnits(null);
  const nu = next.uiUnits || normUiUnits(null);
  if (bu.idle !== nu.idle) ch.push('idleUnit=' + nu.idle);
  if (bu.max !== nu.max) ch.push('maxUnit=' + nu.max);
  if (ch.length) seg.push('chan:' + ch.join(','));
  return seg.length ? seg.join(' ') : '无变化';
}

function getAdminCfg() {
  const now = Date.now();
  if (adminCfg && now - adminCfgCheckedAt < 1000) return adminCfg;
  adminCfgCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(ADMIN_FILE).mtimeMs; } catch { stamp = -1; }
  if (adminCfg && stamp === adminCfgStamp) return adminCfg;
  adminCfgStamp = stamp;
  adminCfg = readAdminCfg();
  return adminCfg;
}

function writeAdminCfg(next) {
  /* permLog 只在本次真的改了 perms 时被替换(调用方显式传了才给); 没传就沿用上一次的 --
     否则只改一个空闲超时, 也会把"最后修改: 开放 [日志原文]查看权限"抹掉. */
  const prevLog = normPermLog((adminCfg || {}).permLog);
  const cfg = {
    /* 落盘版本号: 从这里起, 这个文件里的新项才算"用户的选择".
       没有它的文件一律按升级前的老配置处理(见 PERM_SCHEMA). */
    permVer: PERM_SCHEMA,
    remoteEnabled: next.remoteEnabled === true,
    // 会话时限: 与读侧同口径, 只有显式 false 才写 false
    sessTtl: next.sessTtl !== false,
    idleMinutes: clampAdminNum(next.idleMinutes, 'idleMinutes'),
    maxMinutes: clampAdminNum(next.maxMinutes, 'maxMinutes'),
    remotePerms: normAdminPerms(next.remotePerms, false),
    userPerms: normUserPerms(next.userPerms, false),
    uiUnits: normUiUnits(next.uiUnits),
    permLog: Object.prototype.hasOwnProperty.call(next, 'permLog') ? normPermLog(next.permLog) : prevLog,
  };
  writeFileAtomic(ADMIN_FILE, JSON.stringify(cfg, null, 2));
  adminCfg = cfg;
  adminCfgCheckedAt = Date.now();
  try { adminCfgStamp = fs.statSync(ADMIN_FILE).mtimeMs; } catch { adminCfgStamp = -1; }
  return cfg;
}

/** 服务端专用密钥: 只用来给"不存在的用户"造诱饵 salt, 让它和真账号不可区分.
 *  换掉它只会让在途的挑战失效(60 秒), 没有任何持久影响. */
let adminSecret = '';
function adminSecretKey() {
  if (adminSecret) return adminSecret;
  try {
    const s = fs.readFileSync(ADMIN_SECRET_FILE, 'utf8').trim();
    if (s.length >= 32) { adminSecret = s; return adminSecret; }
  } catch { /* 第一次运行 */ }
  adminSecret = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(path.dirname(ADMIN_SECRET_FILE), { recursive: true });
    fs.writeFileSync(ADMIN_SECRET_FILE, adminSecret, { encoding: 'utf8', mode: 0o600 });
  } catch (e) {
    log('写 admin-secret.key 失败(本次运行仍可用,重启后诱饵会换一批):', e.message);
  }
  return adminSecret;
}

// ---------------------------------------------------------------- 小工具

function b64(buf) { return Buffer.from(buf).toString('base64'); }
function unb64(s) { return Buffer.from(String(s || ''), 'base64'); }
function hmacHex(keyBuf, msg) { return crypto.createHmac('sha256', keyBuf).update(msg).digest('hex'); }
// serverSig 用 base64 回(和客户端送来的 proof 同一种表示), 不是 hex --
// 这两处编码不一致过一次, 表现是"能登录成功, 但客户端认为对面是假的".
function hmacB64(keyBuf, msg) { return crypto.createHmac('sha256', keyBuf).update(msg).digest('base64'); }
function xorBuf(a, b) {
  const out = Buffer.allocUnsafe(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
  return out;
}

/** 挑战和登录两边的"被签名的串". 两端必须逐字一致, 所以只在这一处定义 --
 *  以前踩过"两处各拼一遍, 中间改了一处没改另一处"的当. */
/* ==== 远程管理员通道: 登录协议 ==== */
function adminAuthMessage(user, cnonce, snonce, saltB64, iterations, combined) {
  return [String(user), String(cnonce), String(snonce), String(saltB64),
    String(iterations), String(combined)].join('|');
}

/** 未知用户的**确定性诱饵**: 同一个名字每次都得到同一份 salt/iter/storedKey,
 *  所以"账号不存在"和"密码错了"在响应上完全不可区分. */
function adminDecoy(name) {
  const key = adminSecretKey();
  const n = String(name).toLowerCase();
  return {
    salt: crypto.createHmac('sha256', key).update('decoy-salt|' + n).digest().subarray(0, 16).toString('hex'),
    iterations: PBKDF2_ITER,
    storedKey: crypto.createHmac('sha256', key).update('decoy-stored|' + n).digest('hex'),
    serverKey: crypto.createHmac('sha256', key).update('decoy-server|' + n).digest('hex'),
    exists: false,
  };
}

// ---------------------------------------------------------------- 限速

const adminIpFails = new Map();     // ip -> { n, until }
const adminUserFails = new Map();   // 用户名(小写) -> { n, until }
const ADMIN_FAIL_FREE = 5;
const ADMIN_BACKOFF_MAX = 5 * 60 * 1000;
const ADMIN_USER_FREE = 10;
const ADMIN_USER_LOCK = 15 * 60 * 1000;

function adminWaitMs(req, user) {
  const now = Date.now();
  const a = adminIpFails.get(clientIp(req));
  const b = adminUserFails.get(String(user || '').toLowerCase());
  return Math.max(a ? Math.max(0, a.until - now) : 0, b ? Math.max(0, b.until - now) : 0);
}

function noteAdminFail(req, user) {
  const now = Date.now();
  const ip = clientIp(req);
  const rec = adminIpFails.get(ip) || { n: 0, until: 0 };
  rec.n++;
  if (rec.n > ADMIN_FAIL_FREE) {
    rec.until = now + Math.min(ADMIN_BACKOFF_MAX, 500 * Math.pow(2, rec.n - ADMIN_FAIL_FREE));
  }
  if (adminIpFails.size > 1000) adminIpFails.clear();
  adminIpFails.set(ip, rec);

  // 用户名这一份是跨 IP 的: 分布式撞库时每个 IP 都只错几次, 只看 IP 拦不住.
  const un = String(user || '').toLowerCase();
  if (!un) return;
  const ur = adminUserFails.get(un) || { n: 0, until: 0 };
  ur.n++;
  if (ur.n > ADMIN_USER_FREE) ur.until = now + ADMIN_USER_LOCK;
  if (adminUserFails.size > 1000) adminUserFails.clear();
  adminUserFails.set(un, ur);
}

function clearAdminFail(req, user) {
  adminIpFails.delete(clientIp(req));
  adminUserFails.delete(String(user || '').toLowerCase());
}

// ---------------------------------------------------------------- 审计

/* ==== 审计 ==== */
function adminAudit(rec) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    try {
      if (fs.statSync(ADMIN_AUDIT_FILE).size > ADMIN_AUDIT_MAX) {
        // .2 -> .3, .1 -> .2, 当前 -> .1; 最老的那份直接丢
        for (let i = ADMIN_AUDIT_KEEP - 1; i >= 1; i--) {
          const from = `${ADMIN_AUDIT_FILE}.${i}`;
          const to = `${ADMIN_AUDIT_FILE}.${i + 1}`;
          try { fs.renameSync(from, to); } catch { /* 不存在就算了 */ }
        }
        try { fs.renameSync(ADMIN_AUDIT_FILE, ADMIN_AUDIT_FILE + '.1'); } catch { }
      }
    } catch { /* 文件还不存在 */ }
    const line = JSON.stringify(Object.assign({ ts: new Date().toISOString() }, rec));
    fs.appendFileSync(ADMIN_AUDIT_FILE, line + '\n');
    /* 写完才广播 (2026-12-13 方案 D): 让审计页不再靠 5 秒轮询去发现新记录.
       ⚠ 必须放在 appendFileSync **之后**且仍在 try 内部:
          写盘失败时广播"有新内容"会误导前端去拉一份没变的东西.
       ⚠ syncReady 闸不能说省: adminAudit 可能在启动早期被调用
          (例如 session.ip-mismatch), 那时 syncClients 还在 TDZ. */
    if (syncReady) broadcastInvalidate(['audit']);
  } catch (e) {
    // 审计写不进去也**不能**让管理操作失败(否则一块只读磁盘就能把设置页锁死),
    // 但必须在服务日志里留痕.
    warnOnce('admin-audit', '警告:管理审计日志写不进去(管理操作仍然生效):' + e.message);
  }
}

/* 审计动作的中文名. 键就是 adminAudit 写进记录里的 action: 手写的几个(admin.* / session.*)
   加上通用钩子按路径生成的(p.slice(5), 如 config / users / play-ack).
   新接口忘了登记不影响记录本身 -- 找不到就原样显示 action, 只是不好读; 加写接口时顺手补一行. */
const AUDIT_ACT = {
  'admin.challenge': '管理员登录挑战',
  'admin.login': '管理员登录',
  'admin.logout': '管理员退出',
  'admin.session.kick': '下线',
  'session.drop': '会话作废',
  'session.ip-mismatch': '来源 IP 不符',
  'admin.config': '改远程访问设置',
  config: '改配置',
  users: '改账号',
  roots: '改共享文件夹',
  covers: '改封面图',
  theme: '改主题',
  searchcfg: '改搜索设置',
  thumbcache: '清缓存',
  login: '内容登录',
  logout: '内容退出',
  'play/ack': '播放确认',
  'play/background': '换播放背景',
  'play/cancel': '取消播放',
};

/* 记录里的 ts 是 ISO(UTC). 页面上要跟运行日志同一把尺: 本地时间, 形如 2026-10-30 18:20:03 --
   否则同一件事在两页差 8 小时(2026-10-30 用户报的). */
function auditTs(d) {
  if (!(d instanceof Date) || isNaN(d.getTime())) return '(无时间)';
  const p = (n) => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} `
    + `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 一条审计记录 -> 一行人读文本(与运行日志的 "[时间] 正文" 同一观感).
 *  读不懂的行原样返回: 审计是只追加的账, 不能因为格式变了就让它看不见. */
function auditFmt(rec) {
  if (!rec || typeof rec !== 'object') return String(rec);
  const who = rec.via === 'local'
    ? '本机'
    : (rec.user ? String(rec.user) : '远程') + (rec.ip ? ' ' + rec.ip : '');
  const act = AUDIT_ACT[rec.action] || String(rec.action || '?');
  const res = rec.ok === false ? '失败' + (rec.reason ? '(' + rec.reason + ')' : '') : 'OK';
  let line = `[${auditTs(new Date(rec.ts))}] ${who} · ${act} · ${res}`;
  if (rec.target) {
    const t = String(rec.target);
    line += ' · ' + (t.length > 200 ? t.slice(0, 200) + '...' : t);
  }
  return line;
}

// ---------------------------------------------------------------- 会话

const adminSessions = new Map();   // sha256(sid) -> session
const ADMIN_SESSION_MAX = 200;     // 上限(单人自用, 200 已经是天文数字)
/* 每人同时在线的会话数上限(2026-10-31 加). 为什么需要它: sid 存在 sessionStorage,
   而 sessionStorage 是**按标签页**隔离的 -- 每开一个标签页登录一次就多一条会话, 全堆在
   [当前会话]列表里, 同一个 IP 同一个用户排成 4 行, 谁也分不清哪条是正在用的那条.
   同设备(同用户 + 同 IP + 同 UA)的重复登录在下面 createAdminSession 里直接覆盖,
   这个上限是第二道: 换了 UA(手机 / 另一个浏览器)之后的累积不至于无限长. */
const ADMIN_SESSION_PER_USER = 5;
const adminChallenges = new Map(); // snonce -> { name, saltB64, iterations, expires }
const ADMIN_CHALLENGE_TTL = 60 * 1000;
const ADMIN_CHALLENGE_MAX = 1000;

// ---------------------------------------------------------------- 内容会话 (cookie)
// 为什么内容通道用 cookie, 而管理通道坚持自定义头 X-Admin-Sid:
//   <img src> / <video src> 没法带自定义头, 只能用浏览器自动附带的凭据 (cookie / Basic).
//   既然"自动附带"躲不掉, 就把它限制在只读用途: 这块 cookie 只参与 checkAuth
//   (页面 / 图片 / 视频 / 下载), 凡是能改东西的接口仍然走 requireAdmin / requireLocalPage.
//
// 为什么不再发 WWW-Authenticate: 发了挑战, 浏览器会先拿系统账户试一轮 Negotiate,
//   密码对不上就写一条 Windows 4625, 攒到锁定阈值会把整台电脑的操作系统账户锁死.
//   Basic 校验本身保留(显式带 Authorization 的客户端照旧可用), 只是服务端不再主动索要.
const contentSessions = new Map();   // sha256(sid) -> { user, ip, ua, created, last }
const CONTENT_SESSION_MAX = 500;
const CONTENT_IDLE_MS = 12 * 3600 * 1000;    // 12 小时不动就失效
const CONTENT_MAX_MS = 7 * 24 * 3600 * 1000; // 最长 7 天
const CONTENT_COOKIE = 'fb-sid';

/* ==== 会话 (内容通道) ==== */
function contentCookie(sid, maxAgeSec) {
  const parts = [
    CONTENT_COOKIE + '=' + encodeURIComponent(sid),
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + String(maxAgeSec),
  ];
  return parts.join('; ');
}

function contentSweep() {
  const now = Date.now();
  for (const [k, s] of contentSessions) {
    if (now - s.last > CONTENT_IDLE_MS || now - s.created > CONTENT_MAX_MS) contentSessions.delete(k);
  }
}
const contentSweepTimer = setInterval(contentSweep, 60000);
if (contentSweepTimer.unref) contentSweepTimer.unref();

function createContentSession(rec, req) {
  const now = Date.now();
  const sid = crypto.randomBytes(32).toString('base64url');
  if (contentSessions.size >= CONTENT_SESSION_MAX) {
    contentSweep();
    if (contentSessions.size >= CONTENT_SESSION_MAX) {
      let oldest = null;
      for (const [k, v] of contentSessions) if (!oldest || v.last < oldest[1].last) oldest = [k, v];
      if (oldest) contentSessions.delete(oldest[0]);
    }
  }
  contentSessions.set(sha256Hex(sid), {
    user: rec.name,
    ip: clientIp(req),
    ua: String(req.headers['user-agent'] || '').slice(0, 120),
    created: now,
    last: now,
  });
  return sid;
}

/**
 * 从 cookie 取有效的内容会话. 角色 / 存在性**实时**校验: 删号或降级后已发出的 sid 立刻失效.
 * 刻意**不绑定来源 IP**: 手机的 IPv6 临时地址会自己轮换, 严绑 IP 只会让人莫名其妙掉线;
 * 防冒用的强度由 256 位随机 sid + HttpOnly + SameSite=Lax 承担.
 */
function contentSessionFrom(req) {
  const raw = cookieValue(req, CONTENT_COOKIE);
  if (!raw) return null;
  const s = contentSessions.get(sha256Hex(raw));
  if (!s) return null;
  const now = Date.now();
  if (now - s.last > CONTENT_IDLE_MS || now - s.created > CONTENT_MAX_MS) {
    contentSessions.delete(sha256Hex(raw));
    return null;
  }
  const rec = findUser(s.user);
  if (!rec) {
    contentSessions.delete(sha256Hex(raw));
    return null;
  }
  s.last = now;
  return { user: rec.name, session: s };
}

function dropContentSession(req) {
  const raw = cookieValue(req, CONTENT_COOKIE);
  if (raw) contentSessions.delete(sha256Hex(raw));
}

/* ==== 远程管理员通道: 会话与失效信号 ==== */
function adminSweep() {
  const now = Date.now();
  for (const [k, c] of adminChallenges) if (c.expires < now) adminChallenges.delete(k);
  for (const [k, s] of adminSessions) {
    if (now - s.last > s.idleMs || now - s.created > s.maxMs) adminSessions.delete(k);
  }
}
const adminSweepTimer = setInterval(adminSweep, 60000);
if (adminSweepTimer.unref) adminSweepTimer.unref();

function dropUserSessions(name, why) {
  const n = String(name || '').toLowerCase();
  for (const [k, s] of adminSessions) {
    if (String(s.user).toLowerCase() === n) {
      adminSessions.delete(k);
      adminAudit({ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: why, ok: true });
    }
  }
}

/** 会话的**对外标识**: sidHash 的前 12 位十六进制(48 bit).
 *  为什么不直接给 sid: sid 就是凭据, 页面拿到它就能冒用; 而 sidHash 是单向的,
 *  12 位只够"在一张几十行的列表里认出这一条", 反推 256 bit 随机 sid 不可行.
 *  为什么要它: 同名会话可能同时在线上好几条, 只按用户名下线要么一条都删不准
 *  (远程分支里 target===自己就只删自己), 要么把别人的全部清光(本机分支 dropUserSessions). */
const ADMIN_SID_PUB = 12;
const sessPub = (s) => s.sidHash.slice(0, ADMIN_SID_PUB);
const SID_PUB_RE = /^[0-9a-f]{12}$/;

/** 按对外标识找会话. 撞车概率: 同级最多 200 条, 48 bit 空间, 可以忽略. */
function findSessionByPub(id) {
  for (const [k, s] of adminSessions) if (sessPub(s) === id) return [k, s];
  return null;
}

function createAdminSession(rec, req) {
  const cfg = getAdminCfg();
  const now = Date.now();
  const sid = crypto.randomBytes(32).toString('base64url');
  const s = {
    sidHash: sha256Hex(sid),
    user: rec.name,
    role: normRole(rec.role),
    ip: clientIp(req),
    ua: String(req.headers['user-agent'] || '').slice(0, 120),
    created: now,
    last: now,
    /* 会话时限(2026-11-16, 设置页[会话时限]): 关掉时给 Infinity, 与"本机无空闲/绝对时限"对齐.
       三处校验(2246 / 2341 / 2640)都是 now - x > s.idleMs, 与 Infinity 比较恒 false --
       所以一行都不用改, 只在这里决定给不给上限.
       ⚠ 只对新登录生效: 已在线会话的值是登录时的快照, 不追溯(沿用 20452 的既有口径). */
    idleMs: cfg.sessTtl === false ? Infinity : cfg.idleMinutes * 60000,
    maxMs: cfg.sessTtl === false ? Infinity : cfg.maxMinutes * 60000,
  };
  /* 同一台设备(同用户 + 同 IP + 同 UA)再登录 = 覆盖旧的那条, 不新增.
     这一步只解决"同一浏览器开多个标签页"这种纯粹的噪音, 不同设备/不同浏览器之间
     互不影响(那是真正的多端在线, 该保留). 旧的那条直接删, 不写审计:
     它不是"被谁下线", 而是"这一设备重新登录了", 记在审计里只会把真正的踢人淹掉. */
  const uname = String(rec.name).toLowerCase();
  for (const [k, old] of adminSessions) {
    if (String(old.user).toLowerCase() === uname && old.ip === s.ip && old.ua === s.ua) {
      adminSessions.delete(k);
    }
  }
  /* 第二道: 每人同时在线上限, 超了就丢最久没动的那条. */
  const mine = [];
  for (const [k, old] of adminSessions) {
    if (String(old.user).toLowerCase() === uname) mine.push([k, old]);
  }
  if (mine.length >= ADMIN_SESSION_PER_USER) {
    mine.sort((a, b) => a[1].last - b[1].last);
    while (mine.length >= ADMIN_SESSION_PER_USER) {
      const [k, old] = mine.shift();
      adminSessions.delete(k);
      adminAudit({ ip: old.ip, user: old.user, via: 'remote', action: 'session.drop', target: 'per-user-limit', ok: true });
    }
  }
  if (adminSessions.size >= ADMIN_SESSION_MAX) {
    // 先清过期的, 还满就丢最久没动的
    adminSweep();
    if (adminSessions.size >= ADMIN_SESSION_MAX) {
      let oldest = null;
      for (const [k, v] of adminSessions) if (!oldest || v.last < oldest[1].last) oldest = [k, v];
      if (oldest) adminSessions.delete(oldest[0]);
    }
  }
  adminSessions.set(s.sidHash, s);
  return { sid, s };
}

/** 从请求里取出有效会话. 任何一条不满足都返回 null, 且**不区分失败原因**
 *  (对方不该从响应里读出"是过期了还是 IP 不对"). 失败原因只进审计. */
function adminSessionFrom(req) {
  const raw = String(req.headers['x-admin-sid'] || '');
  if (!raw) return null;
  const s = adminSessions.get(sha256Hex(raw));
  if (!s) return null;
  const now = Date.now();
  const ip = clientIp(req);
  if (s.ip !== ip) {
    adminAudit({ ip, user: s.user, via: 'remote', action: 'session.ip-mismatch', target: s.ip, ok: false });
    return null;
  }
  if (now - s.last > s.idleMs || now - s.created > s.maxMs) {
    adminSessions.delete(s.sidHash);
    return null;
  }
  // 角色**实时**校验: 被降级 / 被删号之后, 已发出去的 sid 立刻失效, 不等 TTL.
  const rec = findUser(s.user);
  if (!rec || normRole(rec.role) !== ROLE_ADMIN) {
    adminSessions.delete(s.sidHash);
    return null;
  }
  s.last = now;            // 滑动续期(日志轮询也算活动, 由绝对时限兜底)
  s.role = normRole(rec.role);
  return s;
}

// ---------------------------------------------------------------- 入口判据

/** 这台机器上**所有**非回环 IPv4: 远程管理白名单的唯一数据源.
 *  为什么不复用 lanUrls(): 那个是**展示**用的(页面顶栏和设置页里"手机该输哪个地址"),
 *  展示层迟早会按需要挑私网段 / 定排序 / 滤掉隧道地址; 而白名单要的是"用户真可能拿来
 *  访问的全部地址". 两个语义共用一个函数的话, 一次看起来正常的展示层清理就会**静默**
 *  把 Tailscale 这类 VPN 地址踢出白名单 -- 2026-11-13 实测 100.93.34.126 正是靠这个
 *  副作用才能登录, 而当时没有任何一处代码或测试写明"这是被依赖的".
 *  ⚠ 这里**不要**加私网过滤: CGNAT(100.64/10) / link-local 都可能是真实访问入口. */
/* ==== 入口判据 (Host / Origin / 本机) ==== */
function hostAllowAddresses() {
  const out = [];
  try {
    for (const addrs of Object.values(os.networkInterfaces() || {})) {
      for (const a of addrs || []) {
        if (a.family !== 'IPv4' || a.internal) continue;
        out.push(a.address);
      }
    }
  } catch { /* 取不到就当没有 */ }
  return out;
}

/** Host 白名单: 回环别名 + 本机各接口 IP + 主机名.
 *  这一条挡的是 DNS rebinding -- 只比"Origin 与 Host 相同"是不够的,
 *  evil.com 解析到本机之后两者是自洽的.
 *  地址来源见 hostAllowAddresses(): 与展示用的 lanUrls() 分开, 不共用. */
let adminHostCache = { at: 0, names: new Set() };
function adminHostNames() {
  const now = Date.now();
  if (now - adminHostCache.at < 10000) return adminHostCache.names;
  const names = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
  try { for (const ip of hostAllowAddresses()) names.add(ip.toLowerCase()); } catch { }
  try {
    const h = os.hostname().toLowerCase();
    names.add(h); names.add(h + '.local'); names.add(h + '.lan');
  } catch { }
  adminHostCache = { at: now, names };
  return names;
}

function isAdminHostAllowed(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const hostName = host.replace(/:\d+$/, '');
  return adminHostNames().has(hostName);
}

/** 跨站判据(与本机页面那套同源思路一致, 只是这里 Host 允许 LAN IP).
 *  自定义头这一条其实已经挡住了跨站(表单发不出自定义头), 这里是第二道. */
function isAdminOriginOk(req) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin') return false;
  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin) {
    const proto = req.socket && req.socket.encrypted ? 'https' : 'http';
    if (origin !== proto + '://' + host) return false;
  }
  return true;
}

/**
 * 管理权限. 与 1.9 那个"只认本机"的版本相比只有一处变化:
 *   本机(127.0.0.1) 的行为**完全不变**(令牌 或 同源页面);
 *   非本机则要求 admin.json 里打开了远程管理, 且带一个有效,绑定 IP 的会话.
 * 返回 { ok, viaLocal, user, role, session } 或 { ok:false, reason }.
 */
function requireAdmin(req) {
  const out = requireAdminInner(req);
  // 记在请求上: 审计用. 一个 POST 里可能被调多次(比如 config 先判权限再取字段),
  // 后写覆盖先写, 值本来也一样.
  req.__adm = out;
  return out;
}

function requireAdminInner(req) {
  if (isLocalRequest(req)) {
    if (localToken && req.headers['x-local-token'] === localToken) {
      return { ok: true, viaLocal: true, user: null, role: ROLE_ADMIN };
    }
    if (isLocalPageRequest(req)) return { ok: true, viaLocal: true, user: null, role: ROLE_ADMIN };
    return { ok: false, reason: 'denied' };
  }
  if (!getAdminCfg().remoteEnabled) return { ok: false, reason: 'remote-off' };
  if (!isAdminHostAllowed(req) || !isAdminOriginOk(req)) return { ok: false, reason: 'denied' };
  const s = adminSessionFrom(req);
  if (!s) return { ok: false, reason: 'denied' };
  return { ok: true, viaLocal: false, user: s.user, role: s.role, session: s };
}

/** 1.10.0 起管理接口一律走 requireAdmin(本机页面 / 托盘令牌 / 已登录的远程管理员).
 *  调用方只要"过没过"就写 `requireAdmin(req).ok`.
 *
 *  ⚠ 2026-10-21 删掉了一个同名兼容壳(`function requireLocalAdmin(req) { return requireAdmin(req).ok; }`):
 *    本文件下面还留着一份**1.9 的严格版**同名定义, CJS 顶层同名函数以后者为准, 于是那次
 *    "管理接口由 requireLocalAdmin 换成 requireAdmin"被静默抵消了整整一版 -- 6 个配置接口的
 *    403 文案写着"已登录的远程管理员"可以, 实测远程一律 403, 设置页那句"你可以在这里改别的设置"
 *    也成了空话. 现在全文件只有 requireAdmin 一个入口; 真的要"只认本机"的接口(目前只有
 *    /api/browse, /api/users, /api/roots 这三条)走 requireLocalPage, 名字写明白, 不再靠同名覆盖来赌. */

/** 管理接口的失败响应. 文案统一, 不透露"是没登录还是过期了还是 IP 不对". */
function sendAdminDenied(res, out) {
  if (out.reason === 'remote-off') {
    return sendJson(res, 403, {
      error: '服务器本机管理通道尚未开启远程管理. 通过服务器本机管理通道, 在[管理员与远程访问]中开启远程管理.',
      code: 'remote-off',
    });
  }
  return sendJson(res, 401, { error: '需要管理员登录(或会话已过期)', code: 'admin-required' });
}

// ---------------------------------------------------------------- sync events
/* 跨管理员失效信号通道. 只广播域 key, 绝不广播配置数据. 前端收到 key 后自己走原有 GET,
   仍按本机权限过滤并走 SP.sync 五段契约. 长连接只复用既有 requireAdmin, 不新增凭据通道. */
const SYNC_CLIENT_MAX = 32;
const SYNC_BEAT_MS = 25000;
const SYNC_MERGE_MS = 50;
const syncClients = new Set();
let syncPendingKeys = new Set();
let syncMergeTimer = 0;

/* 广播就绪闸放下闸 (2026-12-13 方案 D).
   从这里起 log() 与 adminAudit() 可以安全广播 -- 上面的 syncClients 等
   const 已经初始化完成, 不会再撞 TDZ.
   ⚠ 位置不能上移: 必须在那几个 const 之后, 否则闸门本身失去意义.
   ⚠ broadcastInvalidate 是函数声明会提升, 但它读的 syncClients / syncPendingKeys
     是 const/let, 这里之前一律是死区. */
syncReady = true;

/** 心跳复核, 只读, 不写 s.last. 建连时 requireAdmin 续期一次, 心跳不续期. */
function syncAdminStillValid(client) {
  const req = client.req;
  if (client.viaLocal) {
    if (client.localTokenAuth) return Boolean(localToken && req.headers['x-local-token'] === localToken);
    return isLocalPageRequest(req);
  }
  if (!getAdminCfg().remoteEnabled) return false;
  const raw = String(req.headers['x-admin-sid'] || '');
  if (!raw) return false;
  const s = adminSessions.get(sha256Hex(raw));
  if (!s) return false;
  const now = Date.now();
  const ip = clientIp(req);
  if (s.ip !== ip) {
    adminAudit({ ip, user: s.user, via: 'remote', action: 'session.ip-mismatch', target: s.ip, ok: false });
    return false;
  }
  if (now - s.last > s.idleMs || now - s.created > s.maxMs) {
    adminSessions.delete(s.sidHash);
    adminAudit({ ip, user: s.user, via: 'remote', action: 'session.expired', ok: false });
    return false;
  }
  const rec = findUser(s.user);
  if (!rec || normRole(rec.role) !== ROLE_ADMIN) {
    adminSessions.delete(s.sidHash);
    adminAudit({ ip, user: s.user, via: 'remote', action: 'session.role-revoked', ok: false });
    return false;
  }
  return true;
}

/** 统一移除连接. endRes=false 用于 res 自己 close 的回调, 避免重复 end. */
function syncCloseClient(client, reason, endRes) {
  if (!syncClients.delete(client)) return;
  if (client.timer) { clearInterval(client.timer); client.timer = 0; }
  /* 2026-12-15 第 5 步: 服务关闭时先写最后一帧 {reason:'shutdown'} 再 end.
     必须在 res.end() 之前写, 否则 socket 已关写不进去; 客户端 (spSyncConnect) 认这一帧,
     显示"服务已停止"并不再重连. auth / beat-fail 不走这里 (它们已有各自的原因帧或无需). */
  if (endRes !== false) {
    if (reason === 'shutdown') {
      try { client.res.write(`data: ${JSON.stringify({ reason: 'shutdown' })}\n\n`); } catch { /* ignore */ }
    }
    try { client.res.end(); } catch { /* ignore */ }
  }
  diag(`sync events close reason=${reason} clients=${syncClients.size}`);
}

/** 广播域 key. 50ms 同轮合并, 写失败或背压满的连接直接移除, 广播异常不影响写接口. */
function broadcastInvalidate(keys) {
  try {
    const list = Array.isArray(keys) ? keys : [keys];
    let added = false;
    for (const k of list) {
      if (typeof k === 'string' && k && !syncPendingKeys.has(k)) {
        syncPendingKeys.add(k);
        added = true;
      }
    }
    if (!added || syncMergeTimer) return;
    syncMergeTimer = setTimeout(() => {
      syncMergeTimer = 0;
      const next = [...syncPendingKeys];
      syncPendingKeys = new Set();
      if (!next.length || !syncClients.size) return;
      const payload = `data: ${JSON.stringify({ keys: next })}\n\n`;
      for (const client of [...syncClients]) {
        try {
          const ok = client.res.write(payload);
          if (ok === false) syncCloseClient(client, 'backpressure', true);
        } catch (e) {
          syncCloseClient(client, 'write-fail', true);
          diag(`sync events write fail: ${e && e.message ? e.message : e}`);
        }
      }
      /* ⚠ 这一行走 diag(), 不写 out.log, 也不广播.
         以前它是 log() + logNoBroadcast 计数器: 广播自己写日志会再触发广播,
         50ms 合并窗口下每秒 20 轮. 分通道之后这个自激环在结构上不存在了 --
         诊断行只落 diag, 而 diag 不广播, 所以计数器已经删掉, 不需要再包 try/finally.
         这行仍是排障的主要线索 (查谁在刷广播 / 推送发没发出去), 只是位置换成 diag.log. */
      diag(`sync broadcast keys=${next.join(',')} clients=${syncClients.size}`);
    }, SYNC_MERGE_MS);
    if (syncMergeTimer && syncMergeTimer.unref) syncMergeTimer.unref();
  } catch (e) {
    diag(`sync broadcast error: ${e && e.message ? e.message : e}`);
  }
}

/** GET /api/sync/events. EventSource 带不了 X-Admin-Sid, 所以由 fetch + ReadableStream 读. */
function handleSyncEvents(req, res) {
  const adm = requireAdmin(req);
  if (!adm.ok) return sendAdminDenied(res, adm);
  if (syncClients.size >= SYNC_CLIENT_MAX) {
    diag(`sync events reject 429 clients=${syncClients.size}`);
    return sendJson(res, 429, { error: 'sync events client limit', code: 'sync-client-limit' });
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const client = {
    res,
    req,
    keys: new Set(),
    viaLocal: Boolean(adm.viaLocal),
    localTokenAuth: Boolean(localToken && req.headers['x-local-token'] === localToken),
    user: adm.user || null,
    ip: clientIp(req),
    created: Date.now(),
    lastBeat: Date.now(),
    timer: 0,
  };
  syncClients.add(client);
  try { res.write(':connected\n\n'); } catch { /* close handler will remove */ }
  diag(`sync events open user=${client.user || 'local'} clients=${syncClients.size}`);
  res.on('close', () => syncCloseClient(client, 'close', false));
  client.timer = setInterval(() => {
    if (!syncClients.has(client)) return;
    if (!syncAdminStillValid(client)) {
      try { res.write(`data: ${JSON.stringify({ keys: [], reason: 'auth' })}\n\n`); } catch { /* ignore */ }
      syncCloseClient(client, 'auth', true);
      return;
    }
    client.lastBeat = Date.now();
    try { res.write(':beat\n\n'); } catch { syncCloseClient(client, 'beat-fail', true); }
  }, SYNC_BEAT_MS);
  if (client.timer.unref) client.timer.unref();
}

/** 14 项远程权限的统一闸(2026-10-31, 样板 mockup-remote-perms.html 定稿).
 *  本机(viaLocal: 同源页面 / 托盘令牌)永远放行; 远程管理员按 admin.json 的
 *  remotePerms[key] 放行. 调用前提: requireAdmin(req) 已经在本次请求里跑过 --
 *  它把结果记在 req.__adm 上, 这里只读, 不重复鉴权. */
function admPerm(req, key) {
  const adm = req.__adm;
  if (!adm || adm.ok !== true) return false;
  if (adm.viaLocal) return true;
  const cfg = getAdminCfg();
  /* 2026-11-16 按账号分配: 该账号有单独清单就用它, 没有就继承全局.
     少一个 permScope 分支就少一个写错的机会 -- "按账号"不是一种模式, 而是 userPerms 有没有条目.
     ⚠ 这一行影响全部权限闸, 写错会让所有人回落全局(等于分权失效), 改这里必须跑 admsec. */
  const own = adm.user ? lookupUserPerms(cfg.userPerms, adm.user) : null;
  return (own || cfg.remotePerms)[key] === true;
}

/** 账号名做 key 的清单里查一份. 先精确, 不中再按小写兜一次 --
 *  账号名本身大小写不敏感(users.json 用 ci() 比对), 两份规则不一致会留下匹配不上的孤儿条目. */
function lookupUserPerms(map, name) {
  if (!map || !name) return null;
  if (Object.prototype.hasOwnProperty.call(map, name)) return map[name];
  const low = String(name).toLowerCase();
  for (const k of Object.keys(map)) if (String(k).toLowerCase() === low) return map[k];
  return null;
}

/** 日志脱敏: 远程管理员读运行日志时把绝对路径抹成 ...\ , 并丢掉账号相关行.
 *  这不是防"有权限的人"(他本来就能从配置里看到根路径), 是防路径里带的用户名这类推断. */
function adminRedactLog(text) {
  return String(text)
    .replace(/[A-Za-z]:\\[^\s"']+/g, (m) => '...\\' + m.split(/[\\/]/).pop())
    .split('\n')
    .filter((l) => l.indexOf('users.json') < 0 && l.indexOf('登录密码') < 0)
    .join('\n');
}

// ---------------------------------------------------------------- 登录协议

/** 第一步: 给 salt/iter/nonce. 未知用户给**确定性诱饵**. */
function adminChallenge(user, req) {
  const uname = String(user || '').trim();
  if (!uname) return { status: 400, body: { error: '用户名不能为空' } };
  const rec = findUser(uname);
  const src = rec
    ? { salt: rec.salt, iterations: rec.iterations }
    : adminDecoy(uname);
  const snonce = crypto.randomBytes(18).toString('base64url');
  if (adminChallenges.size >= ADMIN_CHALLENGE_MAX) adminSweep();
  adminChallenges.set(snonce, {
    name: uname,
    saltB64: b64(Buffer.from(src.salt, 'hex')),
    iterations: src.iterations,
    expires: Date.now() + ADMIN_CHALLENGE_TTL,
    ip: clientIp(req),
  });
  return { status: 200, body: { nonce: snonce, salt: b64(Buffer.from(src.salt, 'hex')), iterations: src.iterations } };
}

/** 第二步: 验 proof. 成功返回 serverSig(客户端用它确认"对面真的知道 serverKey"). */
function adminLoginVerify(body, req) {
  const user = String((body && body.user) || '').trim();
  const cnonce = String((body && body.cnonce) || '');
  const snonce = String((body && body.nonce) || '');
  const proofB64 = String((body && body.proof) || '');
  if (!user || !cnonce || !snonce || !proofB64) return { ok: false, code: 'bad-request' };

  const ch = adminChallenges.get(snonce);
  if (!ch || ch.expires < Date.now()) {
    adminChallenges.delete(snonce);
    return { ok: false, code: 'stale-challenge' };
  }
  adminChallenges.delete(snonce);   // 一次性: 同一个 snonce 不能拿来试第二次
  if (ch.ip !== clientIp(req)) return { ok: false, code: 'stale-challenge' };

  const rec = findUser(user);
  const keys = rec
    ? { storedKey: rec.storedKey, serverKey: rec.serverKey }
    : adminDecoy(user);
  const combined = cnonce + snonce;
  const A = adminAuthMessage(user, cnonce, snonce, ch.saltB64, ch.iterations, combined);

  const clientSig = Buffer.from(hmacHex(Buffer.from(keys.storedKey, 'hex'), A), 'hex');
  const proof = unb64(proofB64);
  if (proof.length !== clientSig.length) return { ok: false, code: 'bad-proof' };
  const clientKey = xorBuf(proof, clientSig);
  const calc = sha256Hex(clientKey);
  if (!crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(keys.storedKey, 'hex'))) {
    return { ok: false, code: 'bad-proof' };
  }
  // 走到这里说明 proof 对得上. 但如果 rec 不存在(诱饵), storedKey 是我们编的,
  // 理论上算不出匹配的 proof -- 双保险再判一次.
  if (!rec) return { ok: false, code: 'bad-proof' };
  if (normRole(rec.role) !== ROLE_ADMIN) return { ok: false, code: 'not-admin' };
  return {
    ok: true,
    rec,
    serverSig: hmacB64(Buffer.from(keys.serverKey, 'hex'), A),
  };
}

/** /api/admin/* 的总入口. 返回 true 表示这个请求已经被处理. */
async function handleAdminApi(req, res, p, u) {
  const method = req.method === 'HEAD' ? 'GET' : req.method;

  // ---- 公开的两步(必须在 checkAuth 之前: 用户配置损坏/没配账号时也要能登进来) ----
  if (p === '/api/admin/challenge' && method === 'POST') {
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const user = String((body && body.user) || '');
    if (!isAdminHostAllowed(req) || !isAdminOriginOk(req)) {
      return sendAdminDenied(res, { reason: 'denied' });
    }
    const wait = adminWaitMs(req, user);
    if (wait > 0) return sendJson(res, 429, { error: `尝试过于频繁,请等 ${Math.ceil(wait / 1000)} 秒`, code: 'wait' });
    if (!getAdminCfg().remoteEnabled && !isLocalRequest(req)) {
      return sendAdminDenied(res, { reason: 'remote-off' });
    }
    const r = adminChallenge(user, req);
    adminAudit({ ip: clientIp(req), user, via: isLocalRequest(req) ? 'local' : 'remote', action: 'admin.challenge', ok: r.status === 200 });
    return sendJson(res, r.status, r.body);
  }

  if (p === '/api/admin/login' && method === 'POST') {
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const user = String((body && body.user) || '');
    if (!isAdminHostAllowed(req) || !isAdminOriginOk(req)) {
      return sendAdminDenied(res, { reason: 'denied' });
    }
    const wait = adminWaitMs(req, user);
    if (wait > 0) return sendJson(res, 429, { error: `尝试过于频繁,请等 ${Math.ceil(wait / 1000)} 秒`, code: 'wait' });
    if (!getAdminCfg().remoteEnabled && !isLocalRequest(req)) {
      return sendAdminDenied(res, { reason: 'remote-off' });
    }
    const r = adminLoginVerify(body, req);
    if (!r.ok) {
      // 失败文案一律相同: 不告诉对方"用户不存在"还是"密码错"还是"不是管理员"
      noteAdminFail(req, user);
      adminAudit({ ip: clientIp(req), user, via: isLocalRequest(req) ? 'local' : 'remote', action: 'admin.login', ok: false, reason: r.code });
      return sendJson(res, 401, { error: '用户名或密码不正确,或这个账号不是管理员', code: 'login-failed' });
    }
    clearAdminFail(req, user);
    const { sid, s } = createAdminSession(r.rec, req);
    adminAudit({ ip: s.ip, user: s.user, via: 'remote', action: 'admin.login', ok: true, target: s.ua });
    /* 时限可能是不限(Infinity): 日志里写字面 "不限", 不能写成 Infinity 或 NaN */
    const idleTxt = Number.isFinite(s.idleMs) ? Math.round(s.idleMs / 60000) + ' 分钟' : '不限';
    const maxTxt = Number.isFinite(s.maxMs) ? Math.round(s.maxMs / 60000) + ' 分钟' : '不限';
    log(`远程管理员已登录:${s.user}(来源 ${s.ip}, 空闲 ${idleTxt} / 绝对 ${maxTxt})`);
    return sendJson(res, 200, {
      sid,
      serverSig: r.serverSig,
      user: s.user,
      role: s.role,
      /* 非有限值给 null 而不是 Infinity: Infinity 序列化后虽然也是 null, 但显式写出来,
         前端与测试都不用猜"这是不限还是坏了". */
      idleMinutes: Number.isFinite(s.idleMs) ? Math.round(s.idleMs / 60000) : null,
      maxMinutes: Number.isFinite(s.maxMs) ? Math.round(s.maxMs / 60000) : null,
      expiresAt: Number.isFinite(s.maxMs) ? s.created + s.maxMs : null,
    });
  }

  // ---- 下面都要有效会话(本机同源页面 / 托盘令牌也算) ----
  const who = requireAdmin(req);
  if (!who.ok) return sendAdminDenied(res, who);

  if (p === '/api/admin/logout' && method === 'POST') {
    if (who.session) {
      adminSessions.delete(who.session.sidHash);
      adminAudit({ ip: who.session.ip, user: who.session.user, via: 'remote', action: 'admin.logout', ok: true });
    }
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/admin/sessions') {
    // 14 项权限(2026-10-31): 关着时远程只看自己(现行为); 开着[当前会话]查看权限给全量只读名单.
    // "只看" -- 能不能动别人的会话是另一项(kickOthers), 在下面的 DELETE 里单独闸.
    const seeAll = who.viaLocal || getAdminCfg().remotePerms.sessionsView === true;
    const now = Date.now();
    const all = [];
    for (const [k, s] of adminSessions) {
      /* 已过期但还没被 adminSweep(60 秒一轮)清掉的不进列表: 列表是给人看的,
         不留"已经不能用了还占一行"的残影 -- 顺手在这里就删掉, 比等下一轮清扫更快. */
      if (now - s.last > s.idleMs || now - s.created > s.maxMs) { adminSessions.delete(k); continue; }
      if (!seeAll && s.sidHash !== (who.session && who.session.sidHash)) continue;  // 远程只看自己
      all.push({
        sid: sessPub(s),          // 对外标识: 前端按它精确下线一条(见 findSessionByPub)
        user: s.user, role: s.role, ip: s.ip,
        ua: s.ua,                 // 设备/浏览器摘要由前端渲染(这里的原文最长 120 字符)
        created: s.created, last: s.last,
        idleUntil: Number.isFinite(s.idleMs) ? s.last + s.idleMs : null,
        expiresAt: Number.isFinite(s.maxMs) ? s.created + s.maxMs : null,
        self: Boolean(who.session && s.sidHash === who.session.sidHash),
      });
    }
    all.sort((a, b) => b.last - a.last);
    return sendJson(res, 200, { sessions: all });
  }

  if (p === '/api/admin/session' && method === 'DELETE') {
    /* 2026-10-31 重做: 三种下线粒度, 参数互斥且按此顺序判.
         ?sid=<12位>   精确一条(列表每行都带这个标识) -- 同名多会话时唯一能删准的口径;
         ?others=1     除自己这条以外的全部(远程=自己名下其余; 本机没有"自己", 即全部);
         ?user=<名字>   该用户全部(老口径, 保留给"整个账号踢出去")
       为什么不再只按用户名: 远程分支里 target 等于自己名字时只删 who.session,
       于是点"别人那一行"的[下线]删掉的是**自己**(列表里同名 4 条时尤其荒唐);
       本机分支又反过来, 一点就把该用户名下全清光. 按标识下线之后两种错都不存在. */
    const wantSid = String(u.searchParams.get('sid') || '').toLowerCase();
    const target = String(u.searchParams.get('user') || '');
    const others = u.searchParams.get('others') === '1';
    const selfHash = who.session ? who.session.sidHash : null;
    const isSelfName = (n) => String(n || '').toLowerCase() === String(who.user || '').toLowerCase();
    const via = who.viaLocal ? 'local' : 'remote';

    if (wantSid) {
      if (!SID_PUB_RE.test(wantSid)) return sendError(res, 400, '会话标识不对');
      const hit = findSessionByPub(wantSid);
      if (!hit) return sendJson(res, 200, { ok: true, missing: true });   // 已经没了: 幂等, 不报错
      const [key, s] = hit;
      // 远程: 别人的账号要开[当前会话]项目,操作权限; 自己名下(含自己这条)随便踢
      if (!who.viaLocal && key !== selfHash && !isSelfName(s.user) && !admPerm(req, 'kickOthers')) {
        return sendError(res, 403, '当前账号没有[当前会话]操作权限, 请联系管理员开放');
      }
      adminSessions.delete(key);
      adminAudit({ ip: clientIp(req), user: who.user, via, action: 'admin.session.kick', target: 'sid:' + wantSid, ok: true });
      log(`已下线一个远程会话: ${s.user}(来源 ${s.ip})`);
      return sendJson(res, 200, { ok: true });
    }

    if (others) {
      let n = 0;
      for (const [k, s] of adminSessions) {
        /* 2026-11-16 真全部下线: 不再跳过 selfHash, 远程连发起者自己那条一起清 ->
           自踢后 sid 作废, 下次请求 401 退回登录条(预期行为). 本地管理员没有自己那条
           (requireAdminInner: viaLocal 分支无 session), 所以本地视角天然不受影响. */
        /* 远程默认只清自己名下的(2026-10 的老行为, 也是一道没写进权限表的隐性保护);
           开了 kickBatch 就能一键清场. 与 kickOthers **相互独立**: 不做联动, 也不要求先开它 --
           联动的两种写法(自动带开 / 开了不生效)都是替用户决定或让他的选择失效. */
        if (!who.viaLocal && !isSelfName(s.user) && !admPerm(req, 'kickBatch')) continue;
        adminSessions.delete(k);
        n++;
      }
      /* target 保留 'others+N' 字段格式(不牵动日志解析/既有断言): N = 本次下线会话总数,
         远程含发起者自己, 本地全是别人的远程会话. */
      adminAudit({ ip: clientIp(req), user: who.user, via, action: 'admin.session.kick', target: 'others+' + n, ok: true });
      log(`已下线 ${n} 个远程会话`);
      return sendJson(res, 200, { ok: true, count: n });
    }

    if (!who.viaLocal) {
      // 远程默认只能踢自己(现行为); 开着[[当前会话]项目,操作权限]才许点别人的名
      if (target && target.toLowerCase() !== String(who.user || '').toLowerCase()
        && !admPerm(req, 'kickOthers')) {
        return sendError(res, 403, '当前账号没有[当前会话]操作权限, 请联系管理员开放');
      }
      if (target && target.toLowerCase() !== String(who.user || '').toLowerCase()) {
        dropUserSessions(target, 'kicked-by-remote-admin');
        log(`远程管理员已踢掉 ${target} 的会话`);
      } else if (who.session) {
        adminSessions.delete(who.session.sidHash);
      }
      adminAudit({ ip: clientIp(req), user: who.user, via: 'remote', action: 'admin.session.kick', target: target || 'self', ok: true });
      return sendJson(res, 200, { ok: true });
    }
    if (!target) return sendError(res, 400, '需要 ?user=<名字>');
    dropUserSessions(target, 'kicked-by-local');
    log(`已踢掉 ${target} 的远程管理员会话`);
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/admin/audit' && method === 'DELETE') {
    /* [管理审计]删除权限(14 项之一, 2026-10-31): 审计只追加, "删" = 截断(轮转副本保留 --
       磁盘上的 .1/.2 副本不动, 那是文件系统层面的事). 本机永远可; 远程按 [管理审计]删除权限. (UI 的[清空]按钮 2026-10-31 补上)
       删完立刻补一条"谁删了审计"的留痕: 受害方至少能看到"发生过删除"这件事本身. */
    if (!admPerm(req, 'auditDel')) {
      return sendError(res, 403, who.viaLocal
        ? '删除审计失败' : '删除审计未开放(需要[管理审计]删除权限)');
    }
    try { await fsp.truncate(ADMIN_AUDIT_FILE, 0); } catch { /* 不存在 = 本来就没得删 */ }
    adminAudit({ ip: clientIp(req), user: who.user, via: who.viaLocal ? 'local' : 'remote', action: 'admin.audit.clear', ok: true });
    log('管理审计已清空(留一条删除记录)');
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/admin/audit') {
    /* 2026-10-30 重做(用户点单: 设计与内容对齐运行日志): 从"最近 500 条 JSON"改成与 /api/log
       同一套**字节偏移增量**. 页面进分区自动拉一次, 之后 5 秒问一次增量; 服务端在这里就把
       JSONL 渲染成人读行, 前端零解析 -- 这份记录是给人在网页上看的, 不是给程序读的 JSON.
       为什么不复用 /api/log 的脱敏: adminRedactLog 会把含 users.json / 登录密码 的**整行删掉**,
       审计里"改了账号"这类行会被静默吞掉. 审计本身已经要求管理员, 不套那套.
       ⚠ off/next 是**字节**偏移(同 /api/log); 末尾半个 JSON 不消费, 等下一轮写全再读. */
    let size = 0;
    try {
      const st = await fsp.stat(ADMIN_AUDIT_FILE);
      size = st.size;
    } catch {
      // 一次管理操作都还没发生过: 文件不存在是正常的
      return sendJson(res, 200, { size: 0, off: 0, next: 0, text: '', rotated: false, missing: true });
    }
    // 14 项权限(2026-10-31): [管理审计]查看权限关着时远程不给读(默认开着 = 现行为)
    if (!admPerm(req, 'audit')) return sendError(res, 403, '未开放[管理审计]查看权限');
    const max = clampInt(u.searchParams.get('maxKB'), 8, 2048, 256) * 1024;
    let off = u.searchParams.has('off')
      ? clampInt(u.searchParams.get('off'), 0, Number.MAX_SAFE_INTEGER, 0)
      : Math.max(0, size - max);
    let rotated = false;
    // off 比文件还大 = 中途轮转(admin-audit.log -> .1), 从头给一段, 免得页面卡在"读不到"
    if (off > size) { off = Math.max(0, size - max); rotated = true; }

    const len = Math.min(max, size - off);
    if (len <= 0) return sendJson(res, 200, { size, off, next: off, text: '', rotated });

    /* 多读 off 前面那 1 个字节, 用来判断 off 是否正好落在行首 (见下面那段注释).
       off === 0 时没有前一个字节, 当作行首. */
    const back = off > 0 ? 1 : 0;
    const buf = Buffer.alloc(len + back);
    let fh = null;
    try {
      fh = await fsp.open(ADMIN_AUDIT_FILE, 'r');
      await fh.read(buf, 0, len + back, off - back);
    } catch (e) {
      return sendError(res, 500, '读审计失败:' + e.message);
    } finally {
      if (fh) { try { await fh.close(); } catch { /* ignore */ } }
    }
    const prevIsNl = back === 0 || buf[0] === 0x0a;
    const body = back ? buf.subarray(back) : buf;

    let raw = body.toString('utf8');
    /* off 落在行中间时, 开头是半行; 更糟的是可能把一个汉字的三个字节劈开,
       那片会变成 U+FFFD. 丢掉这半行, next 从下一个换行之后算起.

       ⚠⚠ 2026-12-12 修: 这里原来**无条件**丢第一行, 于是 off 正好落在行首时
       (增量场景几乎总是这样: 上一轮的 next 就是上一行的行尾) 会把一条**完整记录**
       当半行丢掉, 而且 next 已经推进到文件末尾, 那条记录**永久读不回来**.
       实测复现: 文件 109929 字节, off=109799 正好是最后一条记录的起始,
       读到 130 字节 {"ts":...}\n, 第一个换行在 129 (= 记录结尾),
       结果 text="" 而 next=109929, 整条审计记录消失.
       用户报"管理审计的实时性"就是这个: 页面上有时多一条, 有时少一条.

       正确判据: 只有 off **确实落在行中间**时才丢 -- 也就是 off 前一个字节不是换行. */
    if (off > 0 && !prevIsNl) {
      const nl = raw.indexOf('\n');
      if (nl >= 0) { off += Buffer.byteLength(raw.slice(0, nl + 1), 'utf8'); raw = raw.slice(nl + 1); }
    }
    let keep = raw;
    if (!keep.endsWith('\n')) {
      // 末尾半行(正在写 / 切片正好切在中间): 不消费. 半个 JSON 会解析失败被原样吐出来,
      // 剩下的半截下一轮又单独成一行 -- 看起来就像一条记录被劈成两行乱码.
      const i = keep.lastIndexOf('\n');
      keep = i >= 0 ? keep.slice(0, i + 1) : '';
      // 理论上不会(一条记录几百字节): 单行就超过一次能读的量时兜底消费, 否则永远不前进
      if (!keep && len >= max) keep = raw;
    }
    const next = off + Buffer.byteLength(keep, 'utf8');
    const text = keep.split('\n').filter((l) => l.trim()).map((l) => {
      try { return auditFmt(JSON.parse(l)); } catch { return l; }
    }).join('\n');
    return sendJson(res, 200, {
      size, off, next, text: text ? text + '\n' : '', rotated, more: next < size,
    });
  }

  // ---- 远程开关这类"根上的开关"只认本机改; 读(GET) 2026-10-24 晚对远程管理员放开 --
  // 前端"已知 403 的控件置灰"需要真实值才画得出灰按钮, 读配置不含敏感信息(开关布尔 + 两个分钟数).
  if (p === '/api/admin/config') {
    if (method === 'GET') {
      return sendJson(res, 200, Object.assign({ tls: Boolean(process.env.LANSHELF_TLS_PFX || process.env.LANSHELF_TLS_CERT) }, getAdminCfg()));
    }
    if (method !== 'POST') return sendError(res, 405, '只支持 GET / POST');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const before = getAdminCfg();
    /* 权限清单(2026-11-16): 三类字段三道闸, 不能合并 --
       perms(整份清单)      -> 非本机必须有 perms: 远程能改这张表, 就等于能给自己加权限, 全部权限项全成装饰;
       remoteEnabled        -> chanCtl: 救援闸, 关一次连带清空所有远程会话;
       sessTtl / idle / max -> sessTtlCtl: 会话能活多久是另一条边界, 2026-11-16 从 chanCtl 拆出来.
       ⚠ "取消单独设置"(permReset) 也在这道闸里: 它同样改清单, 漏掉就是一个没有 perms
         也能删别人清单的后门(2026-11-16 复核抓到).
       ⚠ 拆闸之后"只有 chanCtl"不再能改时长 -- 这是有意收窄, 不是漏配. */
    const permTarget = typeof body.permTarget === 'string' ? body.permTarget.trim().slice(0, 20) : '';
    const permReset = body.permReset === true && Boolean(permTarget);
    const hasPerms = body.perms !== undefined || permReset;
    const hasRemote = body.remoteEnabled !== undefined;
    const hasTtl = body.sessTtl !== undefined || body.idleMinutes !== undefined || body.maxMinutes !== undefined;
    const hasUnits = body.uiUnits !== undefined;
    if (hasPerms && !who.viaLocal && !admPerm(req, 'perms')) {
      return sendError(res, 403, '当前账号没有[远程管理员权限]操作权限, 请联系管理员开放');
    }
    if (hasRemote && !who.viaLocal && !admPerm(req, 'chanCtl')) {
      return sendError(res, 403, '开启或关闭远程管理需要[远程管理]操作权限, 请联系管理员开放');
    }
    if (hasTtl && !who.viaLocal && !admPerm(req, 'sessTtlCtl')) {
      return sendError(res, 403, '当前账号没有[会话时限]操作权限, 请联系管理员开放');
    }
    /* 目标作用域: 空 = 全局清单; 否则是某个管理员账号自己那份.
       ⚠ 不能用 'global' 当全局标识: 账号名校验只查"不能为空"(2444), 所以 global 是合法账号名,
         用它做保留字会撞车. 空值才是不可能被占用的那个值. */
    let nextPerms = before.remotePerms;
    let nextUserPerms = before.userPerms || {};
    let permDelta = '';
    if (hasPerms && permTarget) {
      const uf = readUsersFile();
      const ulist = (uf && uf.list) || [];
      const hit = ulist.find((u) => String(u.name).toLowerCase() === permTarget.toLowerCase());
      if (!hit) return sendError(res, 400, '没有这个账号');
      if (hit.role !== ROLE_ADMIN) return sendError(res, 400, '这个账号不是管理员, 没有独立权限可设');
      /* key 用文件里那个写法, 这样大小写不会被同一个人拆成两条. */
      const key = hit.name;
      /* 基底 = 这个账号当前生效的那份(有自己的用自己, 没有就全局):
         前端只发一个 key, 只发 patch 才不会把别的项静默清成 false. */
      const cur = lookupUserPerms(nextUserPerms, key) || before.remotePerms;
      nextUserPerms = Object.assign({}, nextUserPerms);
      if (permReset) {
        delete nextUserPerms[key];
        // 大小写不一致的重复条目一起清, 否则会留下永远匹配不上的孤儿
        for (const k of Object.keys(nextUserPerms)) {
          if (String(k).toLowerCase() === key.toLowerCase()) delete nextUserPerms[k];
        }
      } else {
        nextUserPerms[key] = normAdminPerms(Object.assign({}, cur, body.perms), false);
        permDelta = permListDelta(cur, nextUserPerms[key]);
      }
      // 联动规则同样作用于这一份: 与全局清单同一套语义, 不能只在一个地方拦
      if (!permReset && nextUserPerms[key]) {
        const asked = (body.perms && typeof body.perms === 'object') ? body.perms : {};
        if (asked.log === false) nextUserPerms[key].logRaw = false;
        else if (nextUserPerms[key].logRaw && !nextUserPerms[key].log) nextUserPerms[key].log = true;
        permDelta = permListDelta(cur, nextUserPerms[key]);
      }
    } else if (hasPerms) {
      nextPerms = normAdminPerms(Object.assign({}, before.remotePerms, body.perms), false);
      /* X2: 前端联动(log / logRaw 的 implies / drops)可以被绕过 -- curl 直接发一个矛盾组合,
         前端那道约束等于没有, 服务端必须自己拦一次, 两向分开处理, 否则修好一边坏掉另一边:
           - 这次明确关的是 log -> 连带关 logRaw(与前端 drops 同向; 不这样写就永远关不掉日志)
           - 其它情形下 logRaw 开着而 log 关着 -> 把 log 补上(开原文必带脱敏版) */
      const asked = (body.perms && typeof body.perms === 'object') ? body.perms : {};
      if (asked.log === false) nextPerms.logRaw = false;
      else if (nextPerms.logRaw && !nextPerms.log) nextPerms.log = true;
      permDelta = permListDelta(before.remotePerms, nextPerms);
    }
    const next = {
      remoteEnabled: typeof body.remoteEnabled === 'boolean' ? body.remoteEnabled : before.remoteEnabled,
      sessTtl: typeof body.sessTtl === 'boolean' ? body.sessTtl : before.sessTtl,
      idleMinutes: body.idleMinutes === undefined ? before.idleMinutes : clampAdminNum(body.idleMinutes, 'idleMinutes'),
      maxMinutes: body.maxMinutes === undefined ? before.maxMinutes : clampAdminNum(body.maxMinutes, 'maxMinutes'),
      uiUnits: hasUnits
        ? normUiUnits(Object.assign({}, before.uiUnits || normUiUnits(null), body.uiUnits || {}))
        : (before.uiUnits || normUiUnits(null)),
      remotePerms: nextPerms,
      userPerms: nextUserPerms,
      /* A2 "最后修改": 只在本次真的改了权限清单时记. note 由前端给(它知道是"开放了哪一项"
         还是"档位切到 X"), 服务端只做长度截断 -- 这是展示文案, 不参与任何鉴权.
         不含 permLog 的请求(只改通道字段)由 writeAdminCfg 沿用上一次的值, 不会把它抹掉.
         by / target 是 2026-11-16 加的: 谁改的, 改的是哪一份(空 = 全局). */
      ...(hasPerms
        ? { permLog: {
          at: Date.now(),
          note: typeof body.permNote === 'string' ? body.permNote.slice(0, 60) : '',
          by: who.viaLocal ? '' : (String(who.user || '') + '@' + clientIp(req)).slice(0, 60),
          target: permTarget,
        } }
        : {}),
    };
    if (next.remoteEnabled !== before.remoteEnabled) {
      // 关掉远程管理时把已有会话一起清掉: 否则"关掉了但还在用"会让人以为开关没生效
      if (!next.remoteEnabled) {
        for (const s of [...adminSessions.values()]) {
          adminSessions.delete(s.sidHash);
          adminAudit({ ip: s.ip, user: s.user, via: 'remote', action: 'session.drop', target: 'remote-disabled', ok: true });
        }
      }
      log(next.remoteEnabled ? '已开启远程管理(局域网管理员可登录)' : '已关闭远程管理');
    }
    const saved = writeAdminCfg(next);
    /* P0(2026-11-16): 这里是全站唯一一处把主体写死成 user:null / via:'local' 的地方 --
       远程改配置会记成本机操作, 新增的 perms 与 sessTtlCtl 就等于无痕.
       target 也从"整份配置的 JSON"(被 auditFmt 截到 200 字符, 权限项增加之后只剩半截)
       改成差异摘要: 看得清改了哪一项, 而且不随项数膨胀. */
    adminAudit({
      ip: clientIp(req),
      user: who.user || null,
      via: who.viaLocal ? 'local' : 'remote',
      action: 'admin.config',
      target: adminCfgDiff(before, saved, permTarget, permDelta, permReset),
      ok: true,
    });
    /* adm/sess 广播已由 writeAdminCfg -> writeFileAtomic -> FILE_SYNC_KEYS 收口,
       不再在这里按 hasPerms/hasRemote/hasTtl 条件发 (16 轮定案). */
    return sendJson(res, 200, saved);
  }

  return sendError(res, 404, '没有这个管理接口');
}

/* ====================================================================== 主题
   三档:auto(跟随系统) / light(白色主题) / dark(黑色主题).
   菜单上显示的名字是"白色主题 / 黑色主题",内部的档位值仍是 light/dark.
   服务端为什么也要管主题:两个地方**页面脚本还没跑**就要知道用哪个配色 --
     1) 首屏注入:偏好直接写进 <html>,localStorage 被禁/被清也照样记得住;
     2) 四个错误页(要登录 / 用户配置坏了 / 没配账号 / 试太多次)根本没有 SPA 可用.
   偏好从哪来:先看 cookie `fb-theme`(每个浏览器在页面里自己选的),没有才用 theme.json
   里的**默认主题**(给"还没选过的新设备"准备的; 默认主题只能手改 theme.json -- 原来那个
   写接口 POST /api/theme 全仓无 UI 调用方, 2026-11-17 已删, 不留一个"有门无路"的闸).
   下面这个函数是**服务端这一份规则**,与 public/index.html 里那份(同名)逐字一致 --
   原来靠一个对拍脚本抽取两份跑同一张输入表, 那个脚本已随 tools/ 精简删除 -- 现在只能人工保证"改一边就改另一边".
   ====================================================================== */
const THEME_MODES = ['auto', 'light', 'dark'];

/** 偏好 + 系统亮暗 -> { pref, light }.认不出来的偏好一律当 auto. */
/* ==== utilities: 主题 ==== */
function themeResolve(pref, sysLight) {
  const p = THEME_MODES.indexOf(pref) >= 0 ? pref : 'auto';
  if (p === 'light') return { pref: p, light: true };
  if (p === 'dark') return { pref: p, light: false };
  return { pref: p, light: !!sysLight };
}

const THEME_CFG_DEFAULT = { default: 'auto' };

/** 认不出来的值一律当 auto(= 跟随系统):宁可"和浏览器默认一致",也不要在配置里
 *  写错一个词就把页面钉死在某个配色上. */
function normalizeThemeCfg(o) {
  const src = (o && typeof o === 'object') ? o : {};
  return { default: THEME_MODES.indexOf(src.default) >= 0 ? src.default : 'auto' };
}

function writeThemeCfgFile(cfg) {
  writeFileAtomic(THEME_FILE, JSON.stringify(cfg, null, 2));
}

function readThemeCfgFile() {
  let raw;
  try { raw = fs.readFileSync(THEME_FILE, 'utf8'); } catch { return null; }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  try { return normalizeThemeCfg(JSON.parse(raw)); } catch { return null; }
}

let themeCfg = null, themeCfgStamp = -1, themeCfgCheckedAt = 0;

/** 主题设置.每个页面请求都要读一次,所以和搜索设置一样带 1 秒节流 + mtime 戳缓存. */
function getThemeCfg() {
  const now = Date.now();
  if (themeCfg && now - themeCfgCheckedAt < 1000) return themeCfg;
  themeCfgCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(THEME_FILE).mtimeMs; } catch { stamp = -1; }
  if (themeCfg && stamp === themeCfgStamp) return themeCfg;
  themeCfgStamp = stamp;
  themeCfg = readThemeCfgFile() || normalizeThemeCfg({});
  return themeCfg;
}

function setThemeCfg(next) {
  themeCfg = normalizeThemeCfg(next);
  themeCfgStamp = -1;
  themeCfgCheckedAt = 0;
  try { writeThemeCfgFile(themeCfg); } catch (e) { log('写入 theme.json 失败:', e.message); }
  return themeCfg;
}

/** 从 Cookie 头里取一个值(最小解析:名字大小写敏感,值里不含 ';') */
function cookieValue(req, name) {
  const raw = String((req && req.headers && req.headers.cookie) || '');
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== name) continue;
    const v = part.slice(i + 1).trim();
    try { return decodeURIComponent(v); } catch { return v; }
  }
  return '';
}

/** 这个浏览器该用哪一档:cookie 优先,没有就用 theme.json 里的默认主题 */
function themePrefFor(req) {
  const fromCookie = cookieValue(req, 'fb-theme');
  if (THEME_MODES.indexOf(fromCookie) >= 0) return { pref: fromCookie, src: 'cookie' };
  return { pref: getThemeCfg().default, src: 'default' };
}

/** 要写到 <html> 上的那几个属性 + 算出来的亮暗(算不出来时 light = null).
 *
 *  data-theme 只在**能确定**时才写:
 *    - light / dark -- 服务端知道(用户选的固定白色 / 固定黑色);
 *    - auto         -- 服务端**不知道**客户端的系统主题,所以故意不写 data-theme:
 *                      猜错反而先画错一屏.这一档首屏交给 head 那段脚本(它在本机层面就能读到
 *                      prefers-color-scheme),脚本被禁时由 CSS 里的 @media 兜底.
 *  data-theme-src 只是给排查用的(theme.json 里的默认 / 来自 cookie),页面不读它显示东西. */
function themeInfoFor(req) {
  const { pref, src } = themePrefFor(req);
  let light = null;
  if (pref === 'light') light = true;
  else if (pref === 'dark') light = false;
  let attrs = ' data-theme-pref="' + pref + '" data-theme-src="' + src + '"';
  if (light !== null) attrs += ' data-theme="' + (light ? 'light' : 'dark') + '"';
  return { attrs, light, pref, src };
}

/** 页面里那个占位符:serveIndex() 把它替换成上面那串属性(见 public/index.html 顶部注释) */
const THEME_ATTRS_SLOT = '__FB_THEME_ATTRS__';

/** 四个错误页共用的主题样式.页面里那份配色是**内联**写在 body 的 style 上的,内联优先级
 *  高于普通样式表规则,所以媒体查询里必须 !important 才盖得住.
 *  auto 那一档服务端不知道系统亮暗(不写 data-theme),靠 @media 那条兜底;
 *  :not([data-theme="dark"]) 保证"用户明明选了黑色主题,系统是白的"时不会被兜底翻成白的. */
const ERR_PAGE_THEME =
  '<style>' +
  'html{color-scheme:dark}' +
  'html[data-theme="light"]{color-scheme:light}' +
  'html[data-theme="light"] body{background:#f4f6fa!important;color:#1b2430!important}' +
  'html[data-theme="light"] p{color:#5a6675!important}' +
  '@media (prefers-color-scheme: light){' +
  'html:not([data-theme="dark"]){color-scheme:light}' +
  'html:not([data-theme="dark"]) body{background:#f4f6fa!important;color:#1b2430!important}' +
  'html:not([data-theme="dark"]) p{color:#5a6675!important}' +
  '}' +
  '</style>';

/** 错误页的头部:doctype + <html>(带上服务端算好的主题属性)+ 视口 + theme-color.
 *  页面里**不再有**第二个"怎么算主题"的脚本 -- 那份逻辑只在 themeResolve() 一处,
 *  和 SPA 共用同一张规则表(两份必须人工对齐). */
/* ==== utilities: 错误页与登录页 ==== */
function errPageHead(req) {
  const t = themeInfoFor(req);
  return '<!doctype html><html' + t.attrs + '>' +
    '<meta charset="utf-8">' +
    // 手机端必须自己声明视口:没有这一行,手机浏览器会按默认的 ~980px 排版再整体缩小,
    // 这页的字就变得又小又要左右移.页面别处(index.html)有这一行,错误页也得有.
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="theme-color" content="' + (t.light === true ? '#f4f6fa' : '#0e1116') + '">';
}

/** 页面请求还是接口请求? 决定"需要登录"时回 HTML 还是 JSON. */
function wantsHtml(req) {
  const a = String(req.headers.accept || '').toLowerCase();
  if (a.indexOf('text/html') >= 0) return true;
  return String(req.headers['sec-fetch-mode'] || '').toLowerCase() === 'navigate';
}

/** 网页登录页. 表单 + fetch 走 /api/login, 取代浏览器的原生凭据对话框. */
function loginPageHtml(req) {
  const inputStyle = 'width:100%;box-sizing:border-box;padding:9px 10px;border-radius:8px;'
    + 'border:1px solid #2a3341;background:#0e1116;color:#e6ebf2;font:inherit';
  return errPageHead(req)
    + '<title>需要登录 - Lan Shelf</title>' + ERR_PAGE_THEME
    + '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;'
    + 'background:#0e1116;color:#e6ebf2;font:15px/1.7 system-ui,\'Microsoft YaHei UI\',sans-serif">'
    + '<form id="lf" style="width:320px;padding:24px 22px;border-radius:14px;background:#161b23;'
    + 'box-shadow:0 8px 28px rgba(0,0,0,.35)">'
    + '<div style="font-size:28px;opacity:.6">🔒</div>'
    + '<h2 style="margin:0 0 4px;font-size:17px">需要登录</h2>'
    + '<p style="color:#9aa7b8;margin:0 0 16px;font-size:13px">这台服务只对已配置的账号开放.</p>'
    + '<label style="display:block;font-size:12px;color:#9aa7b8;margin-bottom:4px" for="u">用户名</label>'
    + '<input id="u" name="u" autocomplete="username" required style="' + inputStyle + ';margin-bottom:12px">'
    + '<label style="display:block;font-size:12px;color:#9aa7b8;margin-bottom:4px" for="p">密码</label>'
    + '<input id="p" name="p" type="password" autocomplete="current-password" required style="' + inputStyle + '">'
    + '<div id="e" style="color:#ff8a8a;font-size:12px;min-height:18px;margin:6px 0 8px"></div>'
    + '<button id="b" type="submit" style="width:100%;padding:10px;border:0;border-radius:8px;'
    + 'background:#3b82f6;color:#fff;font:inherit;font-weight:600;cursor:pointer">登录</button>'
    + '</form>'
    + '<script>(function(){'
    + 'var f=document.getElementById("lf"),U=document.getElementById("u"),P=document.getElementById("p"),'
    + 'E=document.getElementById("e"),B=document.getElementById("b");'
    + 'f.addEventListener("submit",function(ev){ev.preventDefault();E.textContent="";B.disabled=true;'
    + 'fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},'
    + 'body:JSON.stringify({name:U.value,password:P.value})})'
    + '.then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j||{}};});})'
    + '.then(function(x){if(x.ok){location.reload();return;}'
    + 'E.textContent=x.j.error||"登录失败";B.disabled=false;})'
    + '.catch(function(){E.textContent="网络错误, 请重试";B.disabled=false;});});'
    + '})();</script>'
    + '</body>';
}

/**
 * 需要登录.
 *
 * **绝不发 WWW-Authenticate**. 这是 2026-10-23 那次"账户当前已锁定"的直接原因:
 * 一旦发出 Basic 挑战, 浏览器会先拿**系统账户**跑一轮 Negotiate, 密码对不上就写一条
 * Windows 4625; 页面每 60 到 90 秒重载一次就重试一次, 攒到 10 次便触发本地账户锁定策略.
 * 现在改成: 页面请求给登录表单, 接口请求给 401 JSON, 两者都不带挑战头.
 *
 * Basic 校验本身保留在 checkAuth 里 (显式带 Authorization 的客户端照旧可用),
 * 只是服务端不再主动索要 -- 不索要, 浏览器就不会拿系统凭据去试.
 */
function sendAuthRequired(req, res) {
  if (!wantsHtml(req)) {
    return sendJson(res, 401, { error: '需要登录', code: 'login-required' });
  }
  const body = Buffer.from(loginPageHtml(req), 'utf8');
  res.writeHead(401, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** users.json 坏了:不静默放行,也不假装要密码(用户输什么都不会对).
 *  能读到这个页面的一定是**局域网/其它设备**(本机走 isLocalRequest 免密,根本到不了这里),
 *  所以措辞要让远程用户知道该去哪儿修,而不是让人对着登录框试半天. */
function sendConfigBroken(req, res) {
  const body = Buffer.from(
    errPageHead(req) +
    '<title>用户配置损坏</title>' + ERR_PAGE_THEME +
    '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
    'background:#0e1116;color:#e6ebf2;font:15px/1.7 system-ui,\'Microsoft YaHei UI\',sans-serif">' +
    '<div style="text-align:center;max-width:34em;padding:0 18px">' +
    '<div style="font-size:40px;opacity:.5">🛠</div>' +
    '<h2 style="margin:8px 0">用户配置(users.json)损坏</h2>' +
    '<p style="color:#9aa7b8;margin:0">' +
    '为防止 "配置坏了 = 免密放行", 这台服务已经拒绝其它设备的访问.' +
    '请在<b>运行这个服务的那台电脑</b>上修复: 用浏览器打开本机地址, 进设置页的"用户与账号", ' +
    '重新保存一次用户; 或直接修好 users.json 后刷新本页.<br>' +
    '那台电脑本机不受影响, 仍然可以免密打开.' +
    '</p></div></body>', 'utf8');
  res.writeHead(503, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** 局域网访问但服务器还没配任何账号:不给登录框(输什么都没用),直接说清楚去哪配 */
function sendNoAccount(req, res) {
  const body = Buffer.from(
    errPageHead(req) +
    '<title>尚未配置账号</title>' + ERR_PAGE_THEME +
    '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
    'background:#0e1116;color:#e6ebf2;font:15px/1.7 system-ui,\'Microsoft YaHei UI\',sans-serif">' +
    '<div style="text-align:center;max-width:34em;padding:0 18px">' +
    '<div style="font-size:40px;opacity:.5">🔒</div>' +
    '<h2 style="margin:8px 0">服务器本机管理通道尚未配置管理员账号.</h2>' +
    '<p style="color:#9aa7b8;margin:0">' +
    '远程访问需要先添加管理员账号. 请通过服务器本机管理通道打开管理页面, 进入[用户与账号]添加账号.<br>' +
    '服务器本机管理通道可以免密访问. 局域网设备需要使用管理员账号登录.' +
    '</p></div></body>', 'utf8');
  res.writeHead(403, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/** 密码错了太多次:先别试了(返回 429,浏览器会显示登录框重试) */
function sendTooManyAuth(req, res) {
  const body = Buffer.from(
    errPageHead(req) +
    '<title>尝试过于频繁</title>' + ERR_PAGE_THEME +
    '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
    'background:#0e1116;color:#e6ebf2;font:15px/1.7 system-ui,\'Microsoft YaHei UI\',sans-serif">' +
    '<div style="text-align:center;max-width:34em;padding:0 18px">' +
    '<div style="font-size:40px;opacity:.5">⏳</div>' +
    '<h2 style="margin:8px 0">尝试次数过多</h2>' +
    '<p style="color:#9aa7b8;margin:0">密码错误太多次,请等十几秒后再试.</p>' +
    '</div></body>', 'utf8');
  res.writeHead(429, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Retry-After': '15',
    'WWW-Authenticate': 'Basic realm="Lan Shelf", charset="UTF-8"',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function mimeOf(abs) {
  return MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
}

const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

// ------------------------------------------------- image metadata (no deps)

/* ==== utilities: 图片元数据 ==== */
function exifOrientation(seg) {
  if (seg.length < 14) return 1;
  if (seg.toString('latin1', 0, 6) !== 'Exif\0\0') return 1;
  const t = 6;
  const bo = seg.toString('latin1', t, t + 2);
  const le = bo === 'II';
  if (!le && bo !== 'MM') return 1;
  const u16 = (p) => (le ? seg.readUInt16LE(p) : seg.readUInt16BE(p));
  const u32 = (p) => (le ? seg.readUInt32LE(p) : seg.readUInt32BE(p));
  try {
    if (u16(t + 2) !== 0x2a) return 1;
    let off = t + u32(t + 4);
    if (off + 2 > seg.length) return 1;
    const n = u16(off);
    off += 2;
    for (let i = 0; i < n; i++) {
      const e = off + i * 12;
      if (e + 12 > seg.length) return 1;
      if (u16(e) === 0x0112) {
        const v = u16(e + 8);
        return v >= 1 && v <= 8 ? v : 1;
      }
    }
  } catch { /* truncated */ }
  return 1;
}

function parseImageSize(buf) {
  if (buf.length < 24) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2, w = 0, h = 0, ori = 1;
    while (o + 4 < buf.length) {
      if (buf[o] !== 0xff) { o++; continue; }
      const m = buf[o + 1];
      if (m === 0xff) { o++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
      if (m === 0xd9 || m === 0xda) break;
      const len = buf.readUInt16BE(o + 2);
      if (len < 2) break;
      if (m === 0xe1) ori = exifOrientation(buf.subarray(o + 4, o + 2 + len));
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        h = buf.readUInt16BE(o + 5);
        w = buf.readUInt16BE(o + 7);
        break;
      }
      o += 2 + len;
    }
    if (!w || !h) return null;
    if (ori >= 5 && ori <= 8) return { width: h, height: w };
    return { width: w, height: h };
  }
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // BMP
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22)) };
  }
  // WEBP
  if (buf.length > 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const t = buf.toString('latin1', 12, 16);
    try {
      if (t === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      if (t === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (t === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
    } catch { return null; }
  }
  return null;
}

async function readImageSize(abs) {
  let fh = null;
  try {
    fh = await fsp.open(abs, 'r');
    const buf = Buffer.alloc(65536);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    return parseImageSize(buf.subarray(0, bytesRead));
  } catch {
    return null;
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

/* 带缓存的尺寸读取.键 = 路径(小写) | size | mtime(取整) -- 三者任何一个变了就是另一张图,
 * 所以改名/替换/重新生成之后不会拿到旧尺寸.负结果(null)也缓存:损坏的/不支持的图
 * 每次列目录都重试一遍纯属浪费.
 * size/mtime 已知时(列目录那条路已经 stat 过了)直接传进来,别再 stat 一次;
 * 传 null 就自己 stat 一次(封面路径 / /api/dims). */
const dimCache = new Map();
async function readImageSizeCached(abs, size, mtimeMs) {
  let sz = size, mt = mtimeMs;
  if (sz == null || mt == null) {
    try {
      const st = await fsp.stat(abs);
      sz = st.size;
      mt = st.mtimeMs;
    } catch { return null; }
  }
  const key = `${normalizePathKey(abs)}|${sz}|${Math.round(mt)}`;
  if (dimCache.has(key)) return dimCache.get(key);
  const dim = await readImageSize(abs);
  dimCache.set(key, dim);
  // 满了按 FIFO 淘汰最老的(别整表清:那会把并发请求正在用的那条也丢掉,下一句就得重读一次)
  if (dimCache.size > DIM_CACHE_MAX) evictOldest(dimCache, DIM_CACHE_MAX);
  return dim;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = new Array(Math.min(limit, items.length || 1)).fill(0).map(async () => {
    while (true) {
      const idx = i++;
      if (idx >= items.length) return;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

// ------------------------------------------------------------------ listing

/** 浏览器能直接播的容器(<video src> 就行).其余的要靠 ffmpeg 转封装成 MP4. */
const NATIVE_VIDEO_EXT = new Set(['.mp4', '.m4v', '.webm', '.ogv', '.mov']);

function isNativeVideoExt(name) {
  return NATIVE_VIDEO_EXT.has(path.extname(name).toLowerCase());
}

/* ==== 列表 ==== */
async function makeEntry(abs, name, isDir) {
  let st = null;
  try { st = await fsp.stat(abs); } catch { /* ignore */ }
  const kind = isDir ? 'dir' : kindOf(name);
  const entry = {
    name,
    rel: toRel(abs),
    dir: isDir,
    kind,
    ext: path.extname(name).slice(1).toLowerCase(),
    size: st ? st.size : 0,
    // mtime 取整:st.mtimeMs 是浮点数(实测形如 1789519592943.4436),3525 条就是白送
    // 十几 KB 的 JSON,而且 probeCache / coverFromCache / 缩略图缓存键都用 Math.round,
    // 留着小数会让"同一个文件"在两套缓存里算出两个键.
    mtime: st ? Math.round(st.mtimeMs) : 0,
  };
  // 视频标一下容器能不能被浏览器直接播:不能播的前端会走 /api/play(服务端转封装)
  if (kind === 'video') {
    // 容器 + 编码一起看能不能 <video src> 直出(音轨也要看 -- TrueHD 那种是"有画无声").
    // 不能播的前端走 /api/play(服务端转封装).读不出来就按老行为当它能播,不至于更差.
    entry.native = rawPlayable(abs, st, 0);     // 列表只按"默认音轨"报:用户选过哪条只有前端知道
  }
  return entry;
}

// ------------------------------------------- 搜索索引(文件名)+ Everything 可选加速
// 目标:搜索不再只局限于"当前这一页".
//   | 自建索引(默认):把所有已配置根下的文件名/路径/大小/时间收进一份 search.idx(放缓存目录),
//     查询在内存里做子串匹配.实测 79.8 万条约 10~60 ms,零外部依赖.
//   | Everything 可选加速(tools\everything\):装了官方 SDK 的 Everything64.dll 且 Everything 在跑时,
//     可以改走它.**默认不启用** -- 见下面的实测数据,它在当前形态下反而更慢:
//       Everything 助手(常驻进程 + SDK IPC):中位 141 ms(带大小/时间 171 ms)
//       自建索引(进程内):10~60 ms
//     慢的原因:1) Everything 1.4 同步 IPC 有约 20 ms 固定开销(查一个不存在的词也要 33 ms)
//              2) 每条结果的 P/Invoke 取值要跨进程 marshalling
//     它的价值在"新鲜度":Everything 的索引是实时的,而自建索引最旧可能 12 小时.
//     想用就把环境变量 SEARCH_ENGINE 设成 everything;失败/超时会自动退回索引.
// 索引的新鲜度靠两条腿:1) 启动后台全量扫描(首次慢,之后读盘即可)2) 每次列目录时顺手更新那一层.
// 索引住在**缓存目录**里(不是配置目录):它可能上百 MB,而且和缩略图一样"删了会自动重建".
const SEARCH_IDX_FILE = path.join(CACHE_ROOT, 'search.idx');
const SEARCH_IDX_PREFIX = '#fbsi2';            // 格式版本头,格式变了直接重建
// fbsi2 起索引里**也有文件夹**(大小记成 -1 当标记),所以搜索能搜"文件夹"了;
// 旧格式(fbsi1)没有目录,前缀对不上会直接后台重建一次.
// 索引旁边的一个小文件,只记"这份索引有多少条,上次是按什么上限扫的":
// 启动时读它就能把状态显示对,不必把整个索引读进内存(惰性载入,见 readIdxMeta).
const SEARCH_IDX_META = path.join(CACHE_ROOT, 'search.idx.meta');

/* ---------------- 搜索的可调项:search.json ----------------
 * 以前这些要么是进程启动时读一次的**环境变量**,要么干脆写死在代码里(偏旧阈值,
 * 每天一次的重建间隔),想改只能改环境变量再重启服务,普通用户根本够不到.
 * 现在统一搬进 DATA_DIR\search.json,设置页"搜索与索引"改的就是它.
 * **环境变量仍然优先** -- 老部署脚本/快捷方式里设过的值不会被文件盖掉.
 * 读法照抄 thumbs.json / covers.json 那一套:读文件 + mtime 戳 + 1 秒节流缓存.
 * 不放进 UI 的:格式版本头,EV_CANDIDATE_FACTOR / EV_RESTART_*(都是实测调优出来的,
 * 改了只会更糟,而且没有可解释的语义). */
const SEARCH_CFG_FILE = path.join(DATA_DIR, 'search.json');

/* 配置写盘 -> 失效 key 映射 (16 轮定案 R6 单一事实源).
   键为文件常量本身, 精确匹配 (cp.meta / p.meta 等动态路径不命中, 不广播).
   写盘点只发信号; 各 setter 自身已清戳 + GET 走磁盘重读 + broadcastInvalidate 50ms 合并,
   前端收到信号时写盘已完成, GET 必读新值. */
const FILE_SYNC_KEYS = new Map([
  [CONFIG_FILE, ['roots', 'sridx']],
  [USERS_FILE, ['users']],
  [ADMIN_FILE, ['adm', 'sess']],
  [THUMB_CFG_FILE, ['thumb', 'cleancfg', 'playcfg']],
  [SEARCH_CFG_FILE, ['searchcfg', 'sridx', 'everything']],
  [COVERS_FILE, ['covercfg']],
  [BROWSE_CFG_FILE, ['browse']],
]);
/* 提升函数: writeFileAtomic(715) 在文件常量之前定义, 用函数声明规避定义顺序.
   调用发生在 main() 之后, 此时所有 const 已初始化, 无 TDZ. */
function syncBroadcastForFile(file) {
  const keys = FILE_SYNC_KEYS.get(file);
  if (keys && keys.length) broadcastInvalidate(keys);
}

const SEARCH_CFG_DEFAULT = {
  // auto(组合索引)=装了 Everything 就用它,失败自动退回内置索引 | everything(只用 Everything,不兜底)
  // | index(只用内置索引).默认 auto:它是"永远搜得到"的那一档.
  engine: 'auto',
  scanLimit: 0,          // 全量扫描最多收多少个**文件**(0 = 不限);文件夹另算,见 startSearchScan
  staleHours: 12,        // 索引超过这么久算"偏旧",启动时后台重建(0 = 不按时间判断)
  rebuildHours: 24,      // 运行中每隔多久自动重建一次(0 = 关)
  resultMax: 500,        // 单次搜索最多返回多少条
  evTimeoutMs: 4000,     // 问 Everything 的超时(毫秒)
  evCooldownMs: 0,       // Everything 查询失败后的冷却(毫秒),期间直接走自建索引(0 = 不冷却,下次仍重试)
};
let searchCfg = null;
let searchCfgStamp = -1;
let searchCfgCheckedAt = 0;
// search.json 里能改的键(normalizeSearchCfg 的输出就是这几个):保存接口用它算"改了哪几项"
const SEARCH_CFG_KEYS = Object.keys(SEARCH_CFG_DEFAULT);
/** **只能启动时读**的键:改了必须重启服务才生效,窗口据此弹"现在重启/稍后重启".
 *  目前是**空的** -- engine 以前是唯一的那个,现在保存时会热切换(见 resyncSearchEngine),
 *  其余几项本来就是每次用的时候现读.留着这张表是为了以后:新加一项启动时才能读的设置,
 *  把它写进来就行,不用再改服务端那边的判断. */
const SEARCH_STARTUP_ONLY_KEYS = [];

/* ==== 搜索索引 (含 Everything 加速) ==== */
function normalizeSearchCfg(raw) {
  const o = (raw && typeof raw === 'object') ? raw : {};
  const intIn = (v, min, max, dflt) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return dflt;
    return Math.min(Math.max(Math.round(n), min), max);
  };
  return {
    // 认不出来的值一律当 auto:那是"永远搜得到"的那一档,不会因为配置里写错一个词就把搜索卡死.
    engine: (o.engine === 'index' || o.engine === 'everything') ? o.engine : 'auto',
    scanLimit: intIn(o.scanLimit, 0, 5000000, SEARCH_CFG_DEFAULT.scanLimit),
    staleHours: intIn(o.staleHours, 0, 720, SEARCH_CFG_DEFAULT.staleHours),
    rebuildHours: intIn(o.rebuildHours, 0, 720, SEARCH_CFG_DEFAULT.rebuildHours),
    resultMax: intIn(o.resultMax, 10, 2000, SEARCH_CFG_DEFAULT.resultMax),
    // 200 ms 这个下限没人用得上(Everything 一次查询本身就要 30~80 ms,200 ms 只会误杀),
    // 而设置页那边按"秒"填(1~60 秒).两边对齐成 1000~60000,免得"界面 1 秒 / 实际 0.2 秒"
    // 这种配置存进去又看不出来.
    evTimeoutMs: intIn(o.evTimeoutMs, 1000, 60000, SEARCH_CFG_DEFAULT.evTimeoutMs),
    evCooldownMs: intIn(o.evCooldownMs, 0, 600000, SEARCH_CFG_DEFAULT.evCooldownMs),
  };
}

function writeSearchCfgFile(cfg) {
  writeFileAtomic(SEARCH_CFG_FILE, JSON.stringify(cfg, null, 2));
}

function readSearchCfgFile() {
  let raw;
  try { raw = fs.readFileSync(SEARCH_CFG_FILE, 'utf8'); } catch { return null; }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  try { return normalizeSearchCfg(JSON.parse(raw)); } catch { return null; }
}

/** 文件里的搜索设置.热路径上会被反复读(扫描循环,每次搜索,每次查询 Everything),
 *  所以带 1 秒节流 + mtime 戳缓存,别做成每次 readFileSync. */
function getSearchCfg() {
  const now = Date.now();
  if (searchCfg && now - searchCfgCheckedAt < 1000) return searchCfg;
  searchCfgCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(SEARCH_CFG_FILE).mtimeMs; } catch { stamp = -1; }
  if (searchCfg && stamp === searchCfgStamp) return searchCfg;
  searchCfgStamp = stamp;
  searchCfg = readSearchCfgFile() || normalizeSearchCfg({});
  return searchCfg;
}

function setSearchCfg(next) {
  searchCfg = normalizeSearchCfg(next);
  searchCfgStamp = -1;
  searchCfgCheckedAt = 0;
  try { writeSearchCfgFile(searchCfg); } catch (e) { log('写入 search.json 失败:', e.message); }
  return searchCfg;
}

/** 设置存盘之后要做的收尾(保存 / 恢复默认两条路都走它),并把"这次改了什么,需不需要重启"
 *  一起算好回给设置页 -- 设置页据此弹"已应用"或"现在重启/稍后重启".
 *  放在服务端算是因为**只有服务端知道**哪一项是启动时读的:以后加一项启动时读的设置,
 *  只需把它写进 SEARCH_STARTUP_ONLY_KEYS,托盘那边不用改. */
function applySearchCfgChange(before, next) {
  const changed = SEARCH_CFG_KEYS.filter((k) => before[k] !== next[k]);
  if (before.engine !== next.engine) {
    // 切到"只用 Everything":内存里那份索引不参与搜索了,直接放掉(80 万条时是 100+ MB).
    // **正在扫的那一次也一起中止** -- 这个模式不维护内置索引,扫完既没人读,收尾还会白写一份
    // 几十 MB 的文件.实测(用户那次操作):23:37:18 切到"只用 Everything",后台照样把 35.3 万个
    // 文件扫完,91.8 秒写出 43.9 MB,而那份索引在 everything 模式下**永远不会被读到**.
    // (这里以前写的是"正在扫描就等它扫完再算",理由是"那份索引本来也要写盘" -- 既然这个模式
    //  不维护索引,这笔账就不用算了.)
    if (next.engine === 'everything') {
      if (searchScan.running) abortSearchScan('引擎已切到"只用 Everything"');
      searchIdx = new Map(); searchIdxLoaded = false;
    }
    // 从"只用 Everything"切回需要索引的引擎:启动时整段跳过了索引检查,这里补一次.
    // 不补的话,"使用内置索引"下连搜索键都是灰的(index 模式的 ready 只看索引),
    // 设置页上也一直写"已索引 0 个文件".
    // 门闩**不能**拿 scan.done 取反: done 的语义只是"元数据已知", 不是"偏旧已判",
    // 而启动检查 / 按需载入 / 扫描完成都会把它置真. 踩过的两个坑:
    //   1) 切到 everything 时正在扫描 -> abortSearchScan 顺手 applyIdxMeta 置 done=true,
    //      切回来就被当成"已经处理过", 那份索引(正因为旧才在重建)再没人管, 只能等
    //      定时重建那一轮(默认 24 小时)或重启服务;
    //   2) 当时没在扫描也一样: 服务跑几小时后再切回来, 索引早过了 staleHours, 照样跳过.
    // 所以每次都读一次 sidecar(143 字节)按盘上真实状态重判, 成本可忽略. 正在扫描时不插手:
    // 那条链会自己收尾写盘, 这时 applyIdxMeta 会把扫描中的计数覆盖成盘上的旧数字.
    if (next.engine !== 'everything' && !searchScan.running) {
      const meta = readIdxMeta();
      if (meta && meta.files !== null) {
        applyIdxMeta(meta);
        if (!searchIdxFresh()) {
          log('搜索索引:切回需要索引的引擎,盘上那份偏旧,后台重建');
          startSearchScan();
        }
      } else {
        log('搜索索引:切回需要索引的引擎,但没有可用索引,开始后台建立');
        startSearchScan();
      }
    }
    log(`搜索引擎已改为 ${next.engine}(${next.engine === 'everything' ? '只用 Everything,不兜底,也不维护内置索引' : next.engine === 'index' ? '只用内置索引' : '组合索引:Everything 优先,失败退回内置索引'})`);
  }
  /* 2026-11-13: 进程级状态**无条件**对齐一次 -- 上面那段只在"引擎变了"时补,
     而 applied 与配置分叉(手工改 search.json / 文件被删坏回默认 / 老版本托盘直接写文件)
     时没人来熄灯: 设置页的 seg 显示的就是文件里的新值, 点[应用]时 before.engine===next.engine,
     永远进不了上面那个 if, 于是 enginePendingRestart 亮了就灭不掉, 只能把档切走再切回来.
     幂等性: index 档没在跑就什么都不做; 非 index 档靠 !evProc 守卫挡住重复 spawn
     (startEverything 自己**没有** evProc 守卫, 那句别去掉).
     与下面 armSearchRebuildTimer 同一个位置 -- 两件事都该在条件之外无条件做. */
  resyncSearchEngine();
  // 自动重建定时器统一在这里重挂一次:它自己会先 clearTimeout 旧的,多调一次没有副作用.
  // 以前只在"引擎没变,只有 rebuildHours 变了"时重挂,引擎一变则指望 resyncSearchEngine()
  // 内部捎带调一次 -- 同一个动作分成两处,条件还互相错开,顺序一动就会漏挂(见 E).
  armSearchRebuildTimer();
  const restartReasons = changed.filter((k) => SEARCH_STARTUP_ONLY_KEYS.indexOf(k) >= 0);
  return {
    changed,
    restartRequired: restartReasons.length > 0,
    restartReasons,
    engineApplied: searchEngineApplied,
    enginePendingRestart: !!searchEngineApplied && searchEngineMode() !== searchEngineApplied,
  };
}

/** 环境变量覆盖(优先于文件).只在**真的设了**的时候才算 -- 空串不算. */
const SEARCH_ENV = (() => {
  const env = process.env, out = {};
  // SEARCH_ENGINE 的三个值和文件里一致:auto / everything / index(认不出来当 auto).
  // 注意 everything 现在**真的**是"只用 Everything"(以前这个值等同于 auto,会兜底).
  if (env.SEARCH_ENGINE) {
    const v = String(env.SEARCH_ENGINE).toLowerCase();
    out.engine = (v === 'index' || v === 'everything') ? v : 'auto';
  }
  const num = (k) => {
    if (env[k] === undefined || env[k] === '') return null;
    const v = Number(env[k]);
    return Number.isFinite(v) ? v : null;
  };
  const put = (k, key) => { const v = num(k); if (v !== null) out[key] = v; };
  put('SEARCH_SCAN_LIMIT', 'scanLimit');
  // 2026-10 修:这里原来写的是 'searchCfgEffective().resultMax'(一个表达式字符串),
  // 拿去查 process.env 永远是 undefined -> SEARCH_RESULT_MAX 形同虚设,而且 envLocked
  // 里也不会出现 resultMax,设置页那一项连"被环境变量接管"的灰显提示都不会有.
  put('SEARCH_RESULT_MAX', 'resultMax');
  put('SEARCH_EVERYTHING_TIMEOUT_MS', 'evTimeoutMs');
  put('SEARCH_EVERYTHING_COOLDOWN_MS', 'evCooldownMs');
  return out;
})();

/** 真正生效的设置 = 文件设置 ← 环境变量覆盖 */
function searchCfgEffective() {
  const c = getSearchCfg();
  return Object.keys(SEARCH_ENV).length ? normalizeSearchCfg({ ...c, ...SEARCH_ENV }) : c;
}
/** 用哪个搜索引擎:'auto'(组合) | 'everything'(只用 Everything,不兜底) | 'index'(只用内置索引).
 *  auto 永远不会"搜不了":没装 dll / Everything 没开 / 助手崩了 / 超时,全都自动退回内置索引.
 *  everything 是**故意**不兜底的:要么 Everything 给结果,要么明确报"搜不了",不会偷偷去翻
 *  可能偏旧的内置索引(用户选它就是为了"只信 Everything 这份实时结果"). */
function searchEngineMode() { return searchCfgEffective().engine; }

/** 现在这一刻搜索能不能用(--> 前端决定 📁/📄 能不能点,设置页决定报什么状态).
 *  三种模式能依赖的东西不一样:index 靠索引文件,everything 靠 Everything 助手就绪,
 *  auto 谁都行(Everything 就绪时连索引都还没建也能搜). */
function searchReady() {
  const m = searchEngineMode();
  const idxOk = searchScan.done && !searchScan.running;
  if (m === 'index') return idxOk;
  if (m === 'everything') return evReady;
  return evReady || idxOk;
}

/** 本进程**实际**按哪个引擎在跑(启动时或保存后热切换时更新).
 *  和 search.json 里那个值可能不一致:比如文件是手工改的,或者老版本托盘写进去的.
 *  设置页据此提醒"有设置待重启才生效". */
let searchEngineApplied = '';

/** 保存设置后,把"以前只有启动时才做"的那几件事按新引擎补上 -- 这样换引擎**不用重启服务**.
 *  以前 engine 是唯一必须重启的项:Everything 助手只在启动时拉起,也只有启动时会跳过
 *  内置索引的维护.现在保存时就地做掉:
 *    切到 index            -> 停掉助手(它占 80+ MB),且不会再自动拉起来;
 *    切到 auto/everything  -> 助手没在跑就拉起来(缺 dll 时 startEverything 自己会记日志);
 *  内置索引的维护节奏由 applySearchCfgChange() 末尾统一交给 armSearchRebuildTimer()
 *  (它在 everything 模式下会关掉定时重建).
 *  注意"按哪个引擎**路由**"本来就每次请求现读配置,所以这里只补进程级的东西. */
function resyncSearchEngine() {
  const m = searchEngineMode();
  try {
    if (m === 'index') {
      // evInterrupt 里会问"要不要重拉",而 index 模式下 evScheduleRestart 直接返回 -- 不会复活
      // 第二参传空串: 这是**我们自己**让它停的, 那句"改为使用内置索引"是操作叙述, 只进日志.
      // 界面原因留空 -- 不然再切回只用 Everything 时, 新助手起来前的一秒会拿着这句旧话,
      // 和用户刚选的引擎正好相反.
      if (evProc || evReady) evInterrupt('搜索引擎改为"使用内置索引",停掉 Everything 助手', '');
    } else if (!evProc) {
      startEverything();
    }
  } catch (e) {
    log('Everything 助手切换失败(不影响内置索引):', e && e.message || e);
  }
  // 定时重建**不在这里**挂:applySearchCfgChange() 末尾无条件挂一次(见那里的注释) --
  // 这个函数只是"进程级的东西就地补上",别把定时器的责任也塞进来.
  searchEngineApplied = m;
  evBroadcastIfChanged();
}

const EV_DIR = path.join(__dirname, 'tools', 'everything');
const EV_DLL = path.join(EV_DIR, 'Everything64.dll');
const EV_HELPER = path.join(EV_DIR, 'ev-helper.ps1');
// 问 Everything 时要几条候选(相对前端要的条数).指数越大排序越准,但每多一条就多一次
// P/Invoke 编组,实测 max=2000 时一次查询要 ~650 ms,所以别调太高(**故意不做成可配**).
const EV_CANDIDATE_FACTOR = Number(process.env.SEARCH_EVERYTHING_FACTOR || 4);

let searchIdx = new Map();     // rel(原名大小写,/ 分隔)-> [size, mtime];size 为 -1 表示这是文件夹
/** 内存里的 searchIdx 是否已经和盘上的 search.idx 对上(惰性载入,见 ensureSearchIdxLoaded).
 *  启动时**不读盘**,所以这里是 false 表示"搜索时才会去读",不代表"没有索引". */
let searchIdxLoaded = false;
let searchScan = {
  // ⚠ 这里曾经有个 scanned 字段(扫过多少条), 恒等于 files + dirs, 两处赋值一次都没人读 --
  //   2026-10-21 删掉. 设置页要的两个数就是 files / dirs, 别再拿第三个"总数"去凑.
  running: false, done: false, files: 0, dirs: 0,
  startedAt: 0, finishedAt: 0, savedAt: 0, error: '',
  // 上一次扫描有没有**撞到文件数上限**.撞了就说明索引内容不完整,而 searchIdxFresh()
  // 只看时间,看不出来 -- 所以单独记一个标记,给"设置搜索索引"窗口报黄用.
  hitLimit: false, limitUsed: 0,
  // 进度:扫描是按目录走的,文件数会卡在上限上不动,目录数才看得出来"还在推进".
  // 以前只有日志里有,设置页只能干等("正在重建...").现在一起回给窗口.
  dirsDone: 0, pendingDirs: 0,
  // 这份索引**是按哪些根建的**,扫了多久.记下来是为了解释"数字怎么突然变小了":
  // 用户改了共享目录之后索引还是按旧范围建的,以前只能靠人去比,容易以为索引坏了.
  scanRoots: [], scanMs: 0,
  scanRootPaths: [],
};
let searchScanTimer = null;
let searchRebuildTimer = null;
// 扫描期间文件夹清单又变了:正在扫的这份**覆盖不到**新加的根,而 startSearchScan 遇到
// "正在扫"会直接返回 -- 不记这个标记的话,新根就永远进不了索引(扫完就没人再问了).
let searchScanDirty = false;
// 每条扫描链诞生时领一个号:号对不上 = 这条链已经被接管或作废,它在下一片开头自己退出.
// 为什么需要:reindexSearch() 会先把 running 归零再 startSearchScan()(否则"正在扫"会把它挡住,
// 那就再也重建不了了),于是出现"旧链还在跑,新链又起来"--两条链共用同一份 searchScan 和内存表,
// 收尾时互相覆盖;而且 searchScanTimer 只有一个变量,旧链的定时器句柄被覆盖之后
// abortSearchScan() 也清不掉它:那条孤儿链会一直扫到收尾(切到"只用 Everything"之后还在白扫).
let searchScanGen = 0;
/** 最近一次搜索走的哪条路(接口回给前端 + 窗口显示"上次搜索:Everything 35 ms").
 *  静默回退到自建索引这件事用户否则永远看不见. */
let searchLast = { engine: '', ms: 0, at: 0, q: '' };
/** Everything 连续没答上的次数(2026-10-29). 单次失败可能只是它自己在重建库或超时, 一次就报警
 *  等于把健康的引擎说成坏的; 连续 2 次才当"持续性"报给页面(状态卡行2 红字带次数). 问成功归零,
 *  本轮压根不问它(只用内置索引 / 单目录范围)也归零 -- 那两种情况的失败没有解释意义. */
let evFailStreak = 0;

/** 索引内部用的相对路径:/ 分隔,无首尾斜杠,**统一小写**.
 *  小写是为了"查询时不用对 80 万条路径做 toLowerCase()"--
 *  实测保留原始大小写后,一次搜索要从 15 ms 涨到 130 ms.
 *  真正的显示名用 path.basename(rel)(Windows 文件系统大小写不敏感,改名不影响). */
function idxKey(rel) {
  return String(rel == null ? '' : rel).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
}

/** 索引旁边那个小文件(search.idx.meta)里记的条目数.
 *  **必须用 size+mtime 校验**:索引刚重建过 / 被换掉时,旁边这个旧数字就不能再信了
 *  (信了会把"796 个文件"报成"100492 个文件",比不报还糟). */
function readIdxSidecar(st) {
  try {
    const j = JSON.parse(fs.readFileSync(SEARCH_IDX_META, 'utf8'));
    if (Number(j.bytes) !== st.size || Math.round(Number(j.mtime)) !== Math.round(st.mtimeMs)) return null;
    return {
      files: Number(j.files) || 0,
      dirs: Number(j.dirs) || 0,
      limit: Number(j.limit) || 0,
      hit: !!j.hit,
      // 根清单和扫描用时是后加的字段:老的小文件里没有 → 空数组/0,窗口那边就当"不知道"
      roots: Array.isArray(j.roots) ? j.roots.map((x) => String(x)) : [],
      scanMs: Number(j.scanMs) || 0,
    };
  } catch { return null; }
}

/** 把当前索引的条目数/上限写到旁边那个小文件里(索引写入后调一次).
 *  为什么不用"把条目数写进索引头":那要给已经存在的索引(可能 80+ MB)整体重写一遍才生效,
 *  而旧版本写的索引头里没有条目数 -- 用户选了"不再自动重建"就永远升不上去,
 *  于是每次启动都得把整个索引读进内存,惰性载入等于没做. */
function writeIdxSidecar(files, dirs, limit, hit, roots, rootPaths) {
  try {
    const st = fs.statSync(SEARCH_IDX_FILE);
    writeFileAtomic(SEARCH_IDX_META, JSON.stringify({
      bytes: st.size, mtime: Math.round(st.mtimeMs),
      // 不传参数就用 searchScan 当前的值(扫描完成时这么用)
      files: files === undefined ? searchScan.files : files,
      dirs: dirs === undefined ? searchScan.dirs : dirs,
      limit: limit === undefined ? (searchScan.limitUsed || 0) : limit,
      hit: hit === undefined ? !!searchScan.hitLimit : hit,
      // 根清单:只有"刚扫完"才知道;从盘上读回来的那份**不能**拿当前配置冒充
      // (索引可能是按别的根建的,冒充了就等于给了个假身份),所以那时候传 null.
      roots: roots === undefined ? (searchScan.scanRoots || []) : (roots || []),
      // 根**路径**(和 roots 的显示名一一对应):用来判断"这份索引覆盖的范围还是不是现在的配置".
      // 名字会重名(两个文件夹都叫 Picture),路径不会 -- 所以比对一律用这份.
      rootPaths: rootPaths === undefined ? (searchScan.scanRootPaths || []) : (rootPaths || []),
      scanMs: searchScan.scanMs || 0,
    }) + '\n');
  } catch (_) { /* 只是给启动时省一次读盘,失败不影响任何功能 */ }
}

/** 不读整个索引,只拿"这份索引还在不在,有多少条".
 *  为什么要这样:80 万条的索引有 80+ MB,整个读进来要 1~2 秒,之后常驻 100+ MB;
 *  而 engine=auto 时绝大多数搜索走 Everything,这份内存平时是白占的(见 ensureSearchIdxLoaded).
 *  返回 null = 没有索引或格式不对;files 为 null = 旁边没有那个小文件(旧版本建的索引),
 *  这时调用方只能整个读一次 -- 读完会补写小文件,下次启动就是惰性载入了. */
function readIdxMeta() {
  let fd = null;
  try {
    const st = fs.statSync(SEARCH_IDX_FILE);
    fd = fs.openSync(SEARCH_IDX_FILE, 'r');
    const buf = Buffer.alloc(64);
    const n = fs.readSync(fd, buf, 0, 64, 0);
    if (!buf.slice(0, n).toString('utf8').startsWith(SEARCH_IDX_PREFIX)) return null;
    const side = readIdxSidecar(st);
    return {
      files: side ? side.files : null,
      dirs: side ? side.dirs : 0,
      limit: side ? side.limit : 0,
      hit: side ? side.hit : false,
      roots: side ? side.roots : [],
      rootPaths: side ? (side.rootPaths || []) : [],
      scanMs: side ? side.scanMs : 0,
      savedAt: Math.round(st.mtimeMs),
    };
  } catch { return null;
  } finally { if (fd !== null) { try { fs.closeSync(fd); } catch (_) {} } }
}

/** 把 readIdxMeta() 读到的状态填进 searchScan(不整读索引).
 *  启动时用;运行中从"只用 Everything"切回需要索引的引擎时也用它 -- 那个模式启动时
 *  整段跳过了索引检查,不补一次的话设置页会一直显示"已索引 0 个文件",而索引明明就在盘上. */
function applyIdxMeta(meta) {
  searchScan.files = meta.files;
  searchScan.dirs = meta.dirs;
  searchScan.savedAt = meta.savedAt;
  searchScan.done = true;
  searchScan.hitLimit = meta.hit;
  searchScan.limitUsed = meta.limit;
  searchScan.scanRoots = meta.roots || [];
  searchScan.scanRootPaths = meta.rootPaths || [];
  searchScan.scanMs = meta.scanMs || 0;
  searchScan.dirsDone = 0;
  searchScan.pendingDirs = 0;
}

function loadSearchIdx() {
  let raw;
  try { raw = fs.readFileSync(SEARCH_IDX_FILE, 'utf8'); } catch { return false; }
  if (!raw.startsWith(SEARCH_IDX_PREFIX)) return false;
  const map = new Map();
  let nFiles = 0, nDirs = 0;
  for (const line of raw.split('\n')) {
    if (!line || line.charCodeAt(0) === 35) continue;      // '#' 开头是注释/头
    const p = line.split('\t');
    if (p.length < 3) continue;
    const size = Number(p[1]);
    const mt = Number(p[2]);
    if (isFinite(size) && size < 0) nDirs++; else nFiles++;
    map.set(p[0], [isFinite(size) ? size : 0, isFinite(mt) ? mt : 0]);
  }
  if (!map.size) return false;
  searchIdx = map;
  searchIdxLoaded = true;
  try { searchScan.savedAt = fs.statSync(SEARCH_IDX_FILE).mtimeMs; } catch { searchScan.savedAt = 0; }
  searchScan.done = true;
  searchScan.files = nFiles;
  searchScan.dirs = nDirs;
  // 补写旁边那个小文件:旧版本建的索引旁边没有它,不补的话下次启动又得整个读一遍
  // (偏旧判断靠文件 mtime,不受影响).上限/撞顶标记读盘看不出来,记成"不限/未知",
  // 不能拿当前设置里那个数字冒充"这份索引当时是按它扫的".
  // **已经有一个有效的小文件时不要动它**:里面还记着"按哪些根扫的",覆盖掉反而丢信息.
  try {
    if (!readIdxSidecar(fs.statSync(SEARCH_IDX_FILE))) writeIdxSidecar(nFiles, nDirs, 0, false, null);
  } catch (_) { writeIdxSidecar(nFiles, nDirs, 0, false, null); }
  log(`搜索索引:已载入 ${nFiles} 个文件 + ${nDirs} 个文件夹(${(Buffer.byteLength(raw) / 1048576).toFixed(1)} MB)`);
  return true;
}

/** 删掉盘上那两份索引文件(search.idx + 旁边那个记条目数的小文件),返回腾出的字节数.
 *  三处都用它:'重建索引'(先删了再扫),'删除索引'(只删),以及扫出 0 条时不留空壳. */
function dropSearchIdxFiles() {
  let freed = 0, had = 0;
  try { freed = fs.statSync(SEARCH_IDX_FILE).size; had = 1; } catch { /* 还没有 */ }
  if (had) { try { fs.rmSync(SEARCH_IDX_FILE, { force: true }); } catch (e) { log('删 search.idx 失败:', e.message); } }
  // 旁边那个小文件一起删:它记的是刚删掉那份索引的条目数
  try { fs.rmSync(SEARCH_IDX_META, { force: true }); } catch (_) {}
  return { had, freed };
}

function saveSearchIdx() {
  // 0 条 = 这份索引是空的(根没配,或根下什么都没有):**别写一个只有头行的空壳文件**.
  // 写下去的后果:状态显示成"已索引 0 个文件,占用 X KB",文件还在,还占着一份磁盘,
  // 下次启动又会把它读进来 -- 不如把文件和旁边那个小文件一起清掉,状态就是"没有索引".
  if (!searchIdx.size) {
    const r = dropSearchIdxFiles();
    searchScan.savedAt = 0;
    if (r.had) log(`搜索索引:这次扫出来是 0 条,盘上那份旧的已删掉(腾出 ${(r.freed / 1048576).toFixed(1)} MB),不留空壳`);
    return;
  }
  const parts = [SEARCH_IDX_PREFIX + '\n'];
  for (const [rel, v] of searchIdx) {
    parts.push(rel + '\t' + v[0] + '\t' + Math.round(v[1]) + '\n');
  }
  writeFileAtomic(SEARCH_IDX_FILE, parts.join(''));
  try { searchScan.savedAt = fs.statSync(SEARCH_IDX_FILE).mtimeMs; } catch { searchScan.savedAt = 0; }
  writeIdxSidecar();
}

/** 按需把 search.idx 整个读进内存(惰性载入).
 *  为什么要惰性:engine=auto 时绝大多数搜索走 Everything,自建索引只是"Everything 不可用"
 *  时的兜底,而 80 万条的索引读进来要 1~2 秒,之后常驻 100+ MB.所以启动时只看它旁边那个
 *  小文件(readIdxMeta),真正要用索引搜索的那一刻才读盘;读过一次就常驻,之后和以前完全一样.
 *  读不到也把标志立起来:没索引时每个请求都去 openSync 一次没有意义(重建完成后会重新置位). */
function ensureSearchIdxLoaded() {
  if (searchIdxLoaded) return searchIdx;
  const t0 = Date.now();
  const ok = loadSearchIdx();
  if (!ok) searchIdxLoaded = true;
  log(ok
    ? `搜索索引:按需载入 ${searchScan.files} 个文件 + ${searchScan.dirs} 个文件夹(用时 ${Date.now() - t0} ms)`
    : `搜索索引:没有可用的 search.idx,按需载入跳过(用时 ${Date.now() - t0} ms)`);
  return searchIdx;
}

/** 把"某一层刚列出来的条目"并进索引(顺手更新,日常浏览就能养热它) */
function idxNoteDir(dirAbs, entries) {
  // "只用 Everything"模式下索引不参与搜索,不必花 IO 去养它.
  if (searchEngineMode() === 'everything') return;
  // 索引还没载入内存时**故意什么都不做**:这时候 searchIdx 是空的,往里塞几条会攒出一份
  // "只有用户浏览过的目录"的残索引,而兜底搜索会把它当全量用 -- 静默地只搜到一部分,
  // 比搜得慢糟得多.宁可这次不更新(盘上那份仍然是完整快照).
  if (!searchIdxLoaded) return;
  try {
    const owner = rootFor(dirAbs);
    if (!owner) return;
    const base = idxKey(toRel(dirAbs));
    for (const e of entries) {
      if (!e || !e.name) continue;
      const rel = base ? base + '/' + e.name : e.name;
      // 文件夹也要进索引(大小记 -1 当标记):搜索框上的 📁 就是靠这些条目工作的
      if (e.dir) { searchIdx.set(rel, [-1, Number(e.mtime) || 0]); continue; }
      searchIdx.set(rel, [Number(e.size) || 0, Number(e.mtime) || 0]);
    }
  } catch (_) { /* 索引更新失败不影响列目录 */ }
}

/** 启动后台全量扫描(分片让出事件循环,避免长时间阻塞 HTTP).
 *  注意:调用它 = "现在从头扫一份" -- 以前签名上有个 `force` 参数,但函数体里一次都没用过,
 *  9 个调用点全传 true(等于没有这个参数),只会让人以为"不传 force 会走得轻一点".
 *  所以删掉它:要"只在偏旧时才重建"请用 searchIdxFresh() 自己判断.
 *  (引擎是"只用 Everything"时调它没意义:第一片就会被 step() 里的中止检查拦下,见 abortSearchScan) */
function startSearchScan() {
  if (searchScan.running) return;
  const myGen = ++searchScanGen;   // 本链的号:别人再起一条链/中止时,这个号就作废了
  // 一次扫描用一个**固定**上限:扫到一半改设置,不该让"已达上限"那句话和实际用的值对不上.
  // 0 = 不限,换成 Infinity 让下面那个比较照常工作.
  const cfgLimit = searchCfgEffective().scanLimit;
  const scanLimit = cfgLimit > 0 ? cfgLimit : Infinity;
  searchScan = {
    running: true, done: false, files: 0, dirs: 0,
    startedAt: Date.now(), finishedAt: 0, savedAt: searchScan.savedAt, error: '',
    hitLimit: false, limitUsed: cfgLimit,
    // 从哪个根开始扫的也记下来:扫完写进旁边的小文件,窗口据此说明"这份索引是按哪些根建的"
    dirsDone: 0, pendingDirs: 0,
    scanRoots: getRoots().map((r) => r.name), scanMs: 0,
    // 根**路径**(比对用;显示名可能重名,路径不会)
    scanRootPaths: getRoots().map((r) => r.path).filter(Boolean),
  };
  const next = new Map();
  const stack = getRoots().map((r) => r.path).filter(Boolean);
  const skip = new Set(['$recycle.bin', 'system volume information']);
  let dirsDone = 0;
  let nFiles = 0, nDirs = 0;
  let lastLog = Date.now();
  const step = () => {
    // 号对不上 = 这条链已经不是"当前这条"了(被中止,或被 reindex 新起的一条接管):
    // 立刻退出,别再用旧的范围往下扫,更别在收尾时把旧数据写盘.
    if (myGen !== searchScanGen) return;
    const sliceStart = Date.now();
    // A:分片之间引擎可能已经被切到"只用 Everything"(一片最多 60ms,所以切走之后最多再跑一片).
    // 这时再扫下去是纯无用功:索引不参与搜索,而收尾还会写一份几十 MB 的文件,把几十万条常驻内存.
    if (searchScan.running && searchEngineMode() === 'everything') {
      abortSearchScan('引擎已切到"只用 Everything"');
      return;
    }
    try {
      // 上限只管**文件**条数:文件夹是顺带收的(数量少得多,实测 12k/536),
      // 要是也一起算进去,用户那种"刚好 79.8 万文件"的树会被目录顶过上限,扫描提前收尾.
      while (stack.length && nFiles < scanLimit && (Date.now() - sliceStart) < 60) {
        const dir = stack.pop();
        let items;
        try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        for (const it of items) {
          const name = it.name;
          if (!name || name.startsWith('.') || name.startsWith('$')) continue;
          const full = path.join(dir, name);
          if (it.isDirectory()) {
            if (skip.has(name.toLowerCase())) continue;
            // 文件夹也收进索引(-1 当标记),搜索框的 📁 就是查这些
            const dkey = idxKey(toRel(full));
            if (dkey) { next.set(dkey, [-1, 0]); nDirs++; }
            stack.push(full);
          } else if (it.isFile()) {
            const key = idxKey(toRel(full));
            if (!key) continue;
            // readdirSync(withFileTypes) 已经给了类型,这里只取大小/时间.
            // 注意:大小/时间只是为了排序和显示,拿不到就用 0(不能因为单个 stat 失败丢掉整条索引).
            let s = 0, t = 0;
            try { const st = fs.statSync(full); s = st.size; t = st.mtimeMs; } catch (_) {}
            // 有个别坏文件的 size 会是负数(-1 是"目录"标记),夹到 0 免得混进目录里
            next.set(key, [s > 0 ? s : 0, t]);
            nFiles++;
          }
        }
        dirsDone++;
      }
    } catch (e) { searchScan.error = String(e && e.message || e); log('搜索索引:扫描出错 ' + searchScan.error); }
    searchScan.files = nFiles;
    searchScan.dirs = nDirs;
    // 进度也给接口一份(设置页据此显示"已走/待走",不用只写在日志里)
    searchScan.dirsDone = dirsDone;
    searchScan.pendingDirs = stack.length;
    // 每 5 秒报一次进度,方便判断它是在正常推进还是卡住了
    if (Date.now() - lastLog > 5000) {
      lastLog = Date.now();
      log(`搜索索引:扫描中... 已收录 ${nFiles} 个文件 + ${nDirs} 个文件夹 / 已走 ${dirsDone} 个目录 / 待走 ${stack.length} 个`);
    }
    if (stack.length && nFiles < scanLimit) { searchScanTimer = setTimeout(step, 0); return; }
    // 收尾
    // B:兜底.上面 A 那道检查正常会挡住它(同一片里引擎不可能被改:JS 单线程,改设置只能在片与
    // 片之间跑),这里防的是"以后有人把扫描改成能跨 tick 的写法".真到这一步也一律不写盘,不留内存.
    if (searchEngineMode() === 'everything') { abortSearchScan('扫描收尾时引擎已是"只用 Everything"'); return; }
    searchIdx = next;
    searchIdxLoaded = true;      // 刚扫出来的这份就是内存里的那份,不用再去读盘
    searchScan.finishedAt = Date.now();
    searchScan.scanMs = searchScan.finishedAt - searchScan.startedAt;
    // 撞到上限 = 这份索引**不完整**.这个标记一路报到"设置搜索索引"窗口去染黄提醒 --
    // searchIdxFresh() 只看时间,是看不出"被截断"的.
    // (必须在 saveSearchIdx 之前算出来:它要写进旁边那个小文件,重启后还能报这个数)
    searchScan.hitLimit = Number.isFinite(scanLimit) && nFiles >= scanLimit;
    try { saveSearchIdx(); } catch (e) { searchScan.error = '写入 search.idx 失败: ' + (e && e.message || e); }
    searchScan.running = false;
    searchScan.done = true;
    const ms = searchScan.scanMs;
    log(`搜索索引:扫描完成 ${nFiles} 个文件 + ${nDirs} 个文件夹(走了 ${dirsDone} 个目录),用时 ${ms} ms${
      searchScan.hitLimit ? `(已达文件上限 ${cfgLimit},结果可能不全 -- 在设置页的"搜索与索引"里可以调高)` : ''}${
      searchScan.error ? ';' + searchScan.error : ''}`);
    // 扫的过程中文件夹清单又变了(新根没被这次覆盖到):立刻再扫一遍,直到稳定为止
    if (searchScanDirty) {
      searchScanDirty = false;
      log('搜索索引:扫描期间文件夹清单变过,再扫一遍');
      startSearchScan();
    }
  };
  log(`搜索索引:开始后台扫描...(文件上限 ${cfgLimit > 0 ? cfgLimit : '不限'})`);
  searchScanTimer = setTimeout(step, 0);
}

/** 中止"正在跑的那次全量扫描",并把它作废(引擎切到"只用 Everything"时用).
 *  为什么需要它:一次全量在用户那台机上要 90+ 秒,写 40+ MB -- 引擎一旦切到"只用 Everything",
 *  这份索引就不参与搜索了,再扫完就是纯无用功(收尾还会写盘,把几十万条常驻内存).
 *  做三件事:停掉下一片(clearTimeout -- 这个文件以前**没有任何一处取消过这个定时器**),
 *  把状态标成"没扫完",放掉内存里那份;**不动盘上已有的那份**(切回需要索引的引擎时还要用它).
 *  盘上那份还活着的话,顺手按旁边那个小文件把条目数填回来 --
 *  否则设置页会显示"已索引 0 个文件",让人以为索引丢了. */
function abortSearchScan(reason) {
  if (searchScanTimer) { clearTimeout(searchScanTimer); searchScanTimer = null; }
  searchScanGen++;              // 顺带作废**所有**还在跑的旧链,不只 searchScanTimer 认得的那条
  searchScan = {
    ...searchScan,
    running: false, done: false, files: 0, dirs: 0,
    dirsDone: 0, pendingDirs: 0, hitLimit: false, savedAt: 0, error: '',
  };
  searchScanDirty = false;      // "扫完再来一遍"那件事也一起作废:这个模式下不该再扫
  searchIdx = new Map();
  searchIdxLoaded = false;
  const meta = readIdxMeta();
  if (meta && meta.files !== null) applyIdxMeta(meta);
  log(`搜索索引:${reason} -- 本次扫描结果丢弃(不写盘,不留内存)${
    searchScan.done ? `;盘上原有的那份索引保持原样(${searchScan.files} 个文件)` : ';盘上没有可用的索引'}`);
}

/** 比较根集合时用的规整键:忽略大小写与结尾的斜杠/反斜杠(X:\ 和 x: 视为同一个). */
function rootCmpKey(p) {
  return String(p || '').replace(/[\\/]+$/, '').toLowerCase();
}

/** 盘上/内存里这份索引覆盖的根,和**现在配置的根**是不是同一批.
 *  为什么要它:加/删文件夹以前不会触发重建,而"偏旧"判断又只看时间 --
 *  刚加完文件夹重启服务,索引才建了 1 小时,照样判"够用",于是新根永远进不了索引.
 *  按**路径**比(显示名会重名);老索引的 meta 里没有 rootPaths 时退回按名字比. */
function rootsCoveredByIndex() {
  const nowPaths = getRoots().map((r) => r.path).filter(Boolean).map(rootCmpKey).sort();
  const hadPaths = (searchScan.scanRootPaths || []).map(rootCmpKey).sort();
  if (hadPaths.length) return hadPaths.join('\u0000') === nowPaths.join('\u0000');
  const hadNames = (searchScan.scanRoots || []).slice().sort();
  if (!hadNames.length) return true;         // 不知道这份索引是照哪个范围建的,就别硬说它不新鲜
  const nowNames = getRoots().map((r) => r.name).slice().sort();
  return hadNames.join('\u0000') === nowNames.join('\u0000');
}

/** 文件夹清单变了要重扫时统一走这里:正在扫就记个"扫完再来一遍",否则立刻后台开始.
 *  返回 true = 这次真的开始扫了.引擎是"只用 Everything"时索引不参与搜索,不必花这个时间. */
function scheduleSearchRebuild(reason) {
  if (searchEngineMode() === 'everything') return false;
  if (searchScan.running) {
    searchScanDirty = true;
    log('搜索索引:' + reason + ' -- 正在扫描,扫完会自动再来一遍');
    return false;
  }
  log('搜索索引:' + reason + ',开始后台重建');
  startSearchScan();
  return true;
}

/** 运行中的"自动重建"定时器.以前是写死的 setInterval(24 小时一次),既看不到也改不了;
 *  现在间隔来自 search.json,保存设置后立刻重挂一次(见 /api/searchcfg 的 set 动作).
 *  rebuildHours = 0 表示关掉定时重建 -- 启动时那次"偏旧检查"仍然有效. */
function armSearchRebuildTimer() {
  if (searchRebuildTimer) { clearInterval(searchRebuildTimer); searchRebuildTimer = null; }
  // "只用 Everything"模式下内置索引根本不参与搜索:一份用不到,还可能上百 MB 的索引,
  // 不该继续花时间去扫和重建(设置页里选了这个模式就是这个意思).
  if (searchEngineMode() === 'everything') {
    log('搜索索引:引擎是"只用 Everything",不做内置索引维护(不扫描也不重建)');
    return;
  }
  const h = getSearchCfg().rebuildHours;
  if (!(h > 0)) { log('搜索索引:定时重建已关闭(rebuildHours=0)'); return; }
  log(`搜索索引:定时重建已改为每 ${h} 小时一次`);
  searchRebuildTimer = setInterval(() => {
    if (searchScan.running) return;
    log(`搜索索引:定时重建(每 ${h} 小时一次)`);
    startSearchScan();
  }, h * 3600 * 1000);
}

/* ---------------- Everything 客户端(可选引擎) ----------------
 * 常驻一个 PowerShell 助手进程(启动+编译 P/Invoke 约 0.5 s,只做一次),
 * 之后每行 JSON 一问一答.一次只发一条(助手是单线程循环),失败/超时丢弃并退回索引.
 */
let evProc = null;
let evReady = false;
let evInfo = null;
let evSigLast = null;
const evQueue = [];
// 助手崩了要不要自己再拉起来:拉,但有限次(不然坏掉时会变成每 30 秒反复起进程).
let evRestarts = 0;
let evRestartTimer = null;
let evReadyAt = 0;
let evDownUntil = 0;      // 冷却截止时间:这段时间里直接走自建索引,不再去问 Everything
/* 助手进程"已经拉起来, 但还没回就绪行"的起点(0 = 不在启动中).
   这一维以前不存在, 于是页面只能把"还没就绪"画成"没连上": 切完引擎的那一秒里状态卡写
   "没连上 / 搜索不可用", 而它只是还在起 -- 用户看到的是一次假故障(2026-10-29 报上来的那条).
   服务端只报"从几点开始起"(startingMs), 多久算太久交给页面判. */
let evStartingAt = 0;
/* 助手崩了之后, 下一次自动重试的时刻(0 = 没有排队的重试).
   有它界面才能写"正在重启, 约 N 秒后再试", 而不是笼统一句"没连上". */
let evNextRetryAt = 0;
// "上一次真的从 Everything 那边拿到状态"是几点(毫秒时间戳).
// 为什么要它:evInfo 以前只在助手启动那一行赋值,Everything 被关掉之后助手还活着,
// 状态就永远停在"启动时可用",窗口里写着"数据库已连接"-- 假话.现在每次真实查询/探活
// 都会更新它,时间戳一起回给设置页,界面能写"(3 分钟前检查)".
let evCheckedAt = 0;
// 随项目自带的 Everything64.dll 的 SHA256(README 里记的就是这个值);对不上只提醒不拦.
const EV_DLL_SHA_EXPECT = '81b5be18126acd2c2b913f8f4a821e476b18393cdd3debd03387c50afd8db88f';
let evDllSha = '';
let evDllOk = null;       // null = 不知道(dll 不在/读不了), true/false = 校验结果
const EV_RESTART_MAX = 3;
const EV_RESTART_DELAY_MS = 30000;

/** 启动时对一遍 dll 的 SHA256:只记日志 + 回给窗口,永远不影响能不能搜. */
function evCheckDll() {
  try {
    if (!fs.existsSync(EV_DLL)) { evDllSha = ''; evDllOk = null; evBroadcastIfChanged(); return; }
    evDllSha = crypto.createHash('sha256').update(fs.readFileSync(EV_DLL)).digest('hex');
    evDllOk = (evDllSha === EV_DLL_SHA_EXPECT);
    log(evDllOk
      ? 'Everything:Everything64.dll 校验通过(SHA256 与 README 里记的那一份一致)'
      : 'Everything:Everything64.dll 不是随项目自带的那一份(SHA256 ' + evDllSha.slice(0, 16) +
        '...,README 里记的是 ' + EV_DLL_SHA_EXPECT.slice(0, 16) + '...) -- 只要还查得动就没事,这里只是提醒');
    evBroadcastIfChanged();
  } catch (e) {
    evDllSha = ''; evDllOk = null;
    log('Everything:读 Everything64.dll 算校验值时出错(忽略):' + (e && e.message || e));
    evBroadcastIfChanged();
  }
}

/** 一次真实查询/探活**成功**了:刷新 db,清掉 error,并记下检查时间.
 *
 *  ver:助手这次回包里带的版本号(可选).**必须允许刷新**,否则会出现这样一条死路:
 *  服务启动时 Everything 还没跑起来 -> SDK 三个 Get*Version 全返回 0 -> 首行就写死
 *  成 "0.0.0" -> 而这里的旧实现永远只保留首次的值 -> 装好 Everything 之后界面一直
 *  显示"版本 0.0.0"(2026-10 用户实测).现在谁带了非空的新版本就用谁,没带才沿用旧的.
 */
function evNoteOk(dbLoaded, ver) {
  evInfo = {
    ready: true,
    version: (typeof ver === 'string' && ver) ? ver : ((evInfo && evInfo.version) || ''),
    db: dbLoaded !== false,
    error: '',
  };
  evCheckedAt = Date.now();
  evBroadcastIfChanged();
}

/** 一次真实查询/探活**失败**了(助手还活着,是 Everything 那边问不到):
 *  把原因记进 evInfo.error,窗口据此显示"未运行/查询失败" -- 以前这里什么都不记,
 *  所以界面永远停在"可用". */
function evNoteFail(reason) {
  evInfo = {
    ready: true,
    version: (evInfo && evInfo.version) || '',
    db: false,
    error: String(reason || 'Everything 查询失败'),
  };
  evCheckedAt = Date.now();
  evBroadcastIfChanged();
}

/** "没问到 Everything"之后会怎样,在日志里的说法取决于模式:组合索引会退回内置索引,
 *  "只用 Everything"则没得退.超时和失败两处日志共用,免得改了一处忘另一处. */
function evFallbackNote() {
  return searchEngineMode() === 'everything' ? ',不兜底,本次搜不到东西' : ',本次退回内置索引';
}

function evScheduleRestart() {
  // 只用内置索引时不碰 Everything;另外两种模式(auto / 只用 Everything)都要把它拉起来
  if (searchEngineMode() === 'index') return;
  if (evRestartTimer) return;
  if (evRestarts >= EV_RESTART_MAX) {
    log(`Everything:助手连续 ${EV_RESTART_MAX} 次没起来,这次运行不再尝试(继续用自建索引)`);
    return;
  }
  evRestarts++;
  evBroadcastIfChanged();
  evNextRetryAt = Date.now() + EV_RESTART_DELAY_MS;
  evRestartTimer = setTimeout(() => {
    evRestartTimer = null;
    evNextRetryAt = 0;
    log(`Everything:${EV_RESTART_DELAY_MS / 1000} 秒后重试启动助手(第 ${evRestarts} 次)`);
    startEverything();
  }, EV_RESTART_DELAY_MS);
  if (evRestartTimer.unref) evRestartTimer.unref();
}

/** 助手中断. reason 同时进日志和界面; 但"为什么停"有两种, 必须分开:
 *    真故障(进程退出 / 超时 / 缺 dll)  -> 两句是同一句, 界面照抄;
 *    我们自己让它停(比如把引擎改成"只用内置索引") -> 那句是**操作叙述**, 只该进日志.
 *  以前不分, 于是切到内置索引时把"搜索引擎改为使用内置索引, 停掉 Everything 助手"写进了
 *  界面的原因里; 再切回"只用 Everything"时新助手要起一秒, 这一秒里状态卡拿着这句旧话,
 *  和用户刚选的引擎正好相反(2026-10-29 实测, 卡上写着"改为使用内置索引"而引擎是只用 Everything).
 *  所以配置性停止传 uiReason='' -- 界面没有原因可报, 那本来就是正常操作. */
function evInterrupt(reason, uiReason) {
  evReady = false;
  evStartingAt = 0;
  // 版本号一并留着:重连过程中界面只是"助手已退出",没必要顺带把版本抹成"未知";
  // 新助手起来后首行/探活会把真实版本重新报上来(见 evNoteOk 的注释).
  evInfo = { ready: false, version: (evInfo && evInfo.version) || '',
    error: uiReason === undefined ? reason : uiReason };
  evCheckedAt = Date.now();
  const q = evQueue.splice(0, evQueue.length);
  for (const item of q) item.resolve(null);
  if (evProc) { try { evProc.kill(); } catch (_) {} evProc = null; }
  log('Everything 助手已停用:' + reason);
  evScheduleRestart();
  evBroadcastIfChanged();
}

function startEverything() {
  if (searchEngineMode() === 'index') return;
  evCheckDll();
  if (!fs.existsSync(EV_DLL) || !fs.existsSync(EV_HELPER)) {
    const miss = !fs.existsSync(EV_DLL) ? 'Everything64.dll' : 'ev-helper.ps1';
    const noFb = searchEngineMode() === 'everything';
    log(`Everything:tools\\everything\\ 里没有 ${miss},` + (noFb
      ? '而搜索引擎是"只用 Everything"(没有兜底),搜索会搜不到东西 -- 放好文件再重启服务,或把引擎改成"组合索引"'
      : '搜索继续用自建索引')
      + (miss === 'Everything64.dll' && !noFb ? '(想要更快/实时的结果就按 README 放一份官方 SDK 的 dll)' : ''));
    evBroadcastIfChanged();
    return;
  }
  let ps = 'powershell.exe';
  try {
    const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (fs.existsSync(sys)) ps = sys;
  } catch (_) {}
  try {
    evProc = spawn(ps, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', EV_HELPER], {
      cwd: EV_DIR, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (e) {
    evInterrupt('启动失败: ' + (e && e.message || e));
    return;
  }
  /* 进程起来了: 从现在起算"启动中", 并把上一次留下的 error 清掉.
     不清的表现(2026-10-29 实测): 从"只用内置索引"切回"只用 Everything"时, 新助手要起
     一秒, 这一秒里状态卡仍拿着上一次 evInterrupt 的旧话(那时写的是"搜索引擎改为使用内置
     索引"), 和用户刚选的引擎正好相反. 启动中没有故障原因可报, 空着才是对的. */
  evStartingAt = Date.now();
  evNextRetryAt = 0;
  evInfo = { ready: false, version: (evInfo && evInfo.version) || '', error: '' };
  evBroadcastIfChanged();
  log('Everything:已启动助手进程(PID ' + (evProc.pid || '?') + '),等待就绪...');
  let buf = '';
  evProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const item = evQueue.shift();
      if (item) item.resolve(line);
    }
  });
  evProc.stderr.on('data', (d) => { const s = d.toString().trim(); if (s) log('Everything 助手 stderr: ' + s.slice(0, 300)); });
  evProc.on('exit', (code) => { if (evProc) evInterrupt('助手进程退出(code ' + code + ')'); });
  evProc.on('error', (e) => evInterrupt('助手进程错误: ' + (e && e.message || e)));
  // 就绪行
  evQueue.push({ resolve: (line) => {
    try {
      const j = JSON.parse(line);
      if (j && j.ready) {
        evReady = true; evInfo = j; evCheckedAt = Date.now();
        evStartingAt = 0;      // 已经就绪: "启动中"到此为止(evStatus 据此画"已连上")
        evNextRetryAt = 0;
        // 上一轮活够久(60 s)才把"重启次数"清零;否则短命进程反复重启会变成死循环
        if (!evReadyAt || Date.now() - evReadyAt >= 60000) evRestarts = 0;
        evReadyAt = Date.now();
        log(j.db
          ? 'Everything:就绪(SDK ' + j.version + ',DB 已加载),搜索优先走它'
          : 'Everything:助手就绪(SDK ' + j.version + ')但 Everything 没在运行(DB 未加载),搜索先用自建索引');
        evBroadcastIfChanged();
      }
      else {
        // j.error 可能是空的(助手只回了 ready:false),以前会写成"助手未就绪: null",
        // 设置页那一行"Everything:用不了 -- 助手未就绪: null"完全没法看.给一句能懂的.
        const why = (j && j.error) ? String(j.error)
          : (line && line !== 'null' ? ('助手回了 ready:false(' + String(line).slice(0, 120) + ')')
            : '助手回了 ready:false 但没给原因(Everything 没在运行?)');
        evInterrupt('助手未就绪: ' + why);
      }
    } catch (e) { evInterrupt('就绪行不是 JSON: ' + line.slice(0, 120)); }
  }, timer: null });
}

/** 问一次 Everything;不可用/超时返回 null(调用方退回索引)
 *  opt.timeoutMs:这次用多长超时(探活用短的,别让用户点一下刷新等 4 秒)
 *  opt.quiet:    这次超时**不写日志,不掐助手,不重启**(探活专用:
 *                用户点几下刷新不该把助手掐掉,也不该刷日志) */
function evAsk(req, opt) {
  const o = opt || {};
  if (!evReady || !evProc || !evProc.stdin.writable) return Promise.resolve(null);
  return new Promise((resolve) => {
    const item = { resolve, timer: null };
    const timeoutMs = o.timeoutMs || searchCfgEffective().evTimeoutMs;
    item.timer = setTimeout(() => {
      const i = evQueue.indexOf(item);
      if (i >= 0) evQueue.splice(i, 1);
      if (o.quiet) { resolve(null); return; }
      log('Everything 查询超时(' + timeoutMs + ' ms)' + evFallbackNote());
      evInterrupt('查询超时');       // 卡住的进程直接掐掉,等会儿重拉一个
      resolve(null);
    }, timeoutMs);
    const wrapped = (line) => { clearTimeout(item.timer); resolve(line); };
    item.resolve = wrapped;
    evQueue.push(item);
    try { evProc.stdin.write(JSON.stringify(req) + '\n'); }
    catch (e) {
      clearTimeout(item.timer);
      if (o.quiet) { resolve(null); return; }
      evInterrupt('写入失败: ' + (e && e.message || e));
      resolve(null);
    }
  });
}

/**
 * 主动探活:只为了回答"Everything 现在到底行不行",不做真实搜索.
 *
 * 为什么要它:`/api/searchcfg` 以前是纯读缓存,设置页点"刷新"看到的永远是上次查询留下的
 * 那份快照 -- 中途关掉 Everything 也照样显示"数据库已连接".现在窗口的"刷新"和每次打开
 * 窗口都会走这里问一次(不可能命中的词 + 1 条 + 2 秒超时,几乎不花钱),拿到的结果直接
 * 更新 evInfo,所以**所见即所得**.
 *
 * 注意两点:① 探活失败**不设冷却**,免得用户点几下刷新反而把搜索罚 60 秒;
 *          ② 引擎是"内置索引"时助手本来就没起,直接如实说"这个模式不用 Everything".
 */
async function evProbe() {
  if (searchEngineMode() === 'index') {
    return { ok: false, skipped: true, reason: '引擎是"内置索引",本来就不启动 Everything 助手' };
  }
  if (!fs.existsSync(EV_DLL)) return { ok: false, reason: 'tools\\everything\\ 里没有 Everything64.dll' };
  if (!fs.existsSync(EV_HELPER)) return { ok: false, reason: 'tools\\everything\\ 里没有 ev-helper.ps1' };
  if (!evReady || !evProc || !evProc.stdin.writable) {
    // **别当成"Everything 不可用"**:这多半只是"助手刚起,还没回就绪行"(一开窗口就探活时常见),
    // 那样会把一个正常的启动过程说成故障.真正的助手故障由 status.ready=false 如实报出来,
    // 这里只回一个 transient 标记,让调用方别动状态.
    return { ok: false, transient: true, reason: (evInfo && evInfo.error) || 'Everything 助手还没就绪' };
  }
  const line = await evAsk({ probe: true }, { timeoutMs: 2000, quiet: true });
  if (!line) return { ok: false, reason: '探活超时(Everything 没响应)' };
  let j = null;
  try { j = JSON.parse(line); } catch (_) {}
  if (!j) return { ok: false, reason: '助手回的探活结果不是 JSON' };
  if (!j.ok) return { ok: false, reason: String(j.error || 'Everything 查询失败') };
  // 版本号跟着探活一起回:助手在探活时会**重读**一次(而不是只在启动时读),
  // 所以"启动时 Everything 还没起来 -> 永远 0.0.0"这条死路在这里被解开.
  return { ok: true, db: j.db !== false, version: (typeof j.version === 'string' ? j.version : '') };
}

/** 把探活结果并进状态(顺带把冷却清掉:探活成功就说明真能用). */
function evApplyProbe(r) {
  if (!r) return;
  if (r.ok) {
    evNoteOk(r.db, r.version);
    evDownUntil = 0;
    return;
  }
  // transient = "问早了(助手还没就绪)":不动 evInfo,只把检查时间往前挪,
  // 免得窗口刚打开时显示一个假的"未运行".
  if (r.transient) { evCheckedAt = Date.now(); return; }
  if (!r.skipped) evNoteFail(r.reason);
  else evCheckedAt = Date.now();     // "这个模式不用 Everything"不算故障
}

/**
 * 界面上要显示的 Everything 版本号.
 *
 * "0.0.0" 不是版本,是 SDK 在**连不上 Everything** 时三个 Get*Version 的返回值拼出来的.
 * 把它原样显示成"版本 0.0.0",比说"版本未知"更误导(用户会以为自己装的真是 0.0.0).
 * 真正的刷新在上游:助手每次探活都会重读版本(见 ev-helper.ps1 的主循环),所以这里
 * 变空只发生在"确实读不到"的时候,下一次探活/搜索就会自己长回来.
 */
function evVersionText() {
  const v = (evInfo && evInfo.version) || '';
  return /^0(?:\.0){2}$/.test(v) ? '' : v;
}

/** 回给窗口/页面的 Everything 现状(两处接口共用,别写两遍). */
function evStatus() {
  const startingMs = evStartingAt ? Date.now() - evStartingAt : 0;
  return {
    wanted: searchEngineMode() !== 'index',
    dll: fs.existsSync(EV_DLL),
    helper: fs.existsSync(EV_HELPER),
    ready: evReady,
    version: evVersionText(),
    db: Boolean(evInfo && evInfo.db),
    error: (evInfo && evInfo.error) || '',
    timeoutMs: searchCfgEffective().evTimeoutMs,
    cooldownMs: Math.max(0, evDownUntil - Date.now()),
    /* 启动中(2026-10-29): 进程已拉起, 就绪行还没回. 没有这一维时, 页面只能把"还没就绪"
       画成"没连上", 切完引擎的那一秒就成了一次假故障. startingMs 一起给, 多久算太久由
       页面判(这里只报事实, 不替界面定阈值). */
    starting: !evReady && startingMs > 0,
    startingMs,
    /* 崩了之后排队重试的倒计时(毫秒): 30 秒窗口里说"正在重启"比说"没连上"有用. */
    retryInMs: Math.max(0, evNextRetryAt - Date.now()),
    // 下面是这一版新加的:给窗口判断"这条状态是几点的""助手重启过几次""dll 是不是自带那份"
    checkedAt: evCheckedAt || 0,
    restarts: evRestarts,
    gaveUp: evRestarts >= EV_RESTART_MAX,
    dllSha: evDllSha,
    dllOk: evDllOk,
  };
}

/* Everything 运行时状态不写文件, 但会使观看方的当前引擎与警示折叠页变化.
   这里只推失效 key, 不推数据. 签名排除 checkedAt/cooldownMs/startingMs/retryInMs/timeoutMs,
   避免每次探活都广播. wanted 由 search.json 的 FILE_SYNC_KEYS 广播负责. */
function evStateSignature() {
  const st = evStatus();
  return [st.dll, st.helper, st.ready, st.version, st.db, st.error,
    st.gaveUp, st.restarts, st.dllOk, st.starting].map((v) => String(v)).join('|');
}
function evBroadcastIfChanged() {
  try {
    const sig = evStateSignature();
    if (sig === evSigLast) return;
    evSigLast = sig;
    broadcastInvalidate(['everything']);
  } catch (e) { log('Everything 状态广播失败:' + (e && e.message || e)); }
}

/**
 * 走 Everything 搜一次,转换成 Entry.
 *
 * 两条实测结论决定了这里的写法:
 *  1. 让 SDK 连大小/时间一起回(fields:"pst")比"只回路径,Node 再逐个 stat"更快
 *     (max=400 时 152 ms vs 185 ms,max=2000 时 648 ms vs 738 ms),所以取字段.
 *  2. 排序只靠名字,不需要 stat;只有最后真正要返回的那几十/几百条才 statSync 一次
 *     -- 既是"文件还在不在"的复核,也顺手拿到最新的大小/时间.
 */
async function searchViaEverything(q, kind, limit, what, user) {
  // 交给 Everything 去搜的根**要按用户过滤**(这一处不是索引器,是"这次请求要搜哪些根"):
  // 不换的话,用户完全看不见的根也会被整个搜一遍 -- 后面的 canAccess 只挡得住"结果",
  // 挡不住"搜这些根要花的 IO 和磁盘唤醒".
  const roots = rootsFor(user).map((r) => r.path).filter(Boolean);
  // 一个根都没配的时候不能问 Everything:不带范围就是"整盘搜",
  // 结果会被下面的 rootFor 全过滤掉,白跑一趟还多一次 IPC.
  if (!roots.length) return null;
  const wantDir = what === 'dir';
  // 多要几倍候选:Everything 自己那套排序跟我们的(图片优先 + 关键字靠前 + 名字短)不一样,
  // 只拿 limit 条的话真正的"好结果"可能根本没进候选.倍数越大排序越准,也越慢.
  const line = await evAsk({
    q, roots, type: wantDir ? 'dir' : 'file', kind: wantDir ? '' : (kind || ''), fields: 'pst',
    max: Math.min(5000, Math.max(100, limit * EV_CANDIDATE_FACTOR)),
  });
  if (!line) return null;
  let j;
  try { j = JSON.parse(line); } catch { return null; }
  if (!j || !j.ok) {
    if (j && j.error) {
      // 记一次就够了:冷却期内不再问,所以不会每敲一个字刷一行日志.
      // 冷却时长单独取出来:0 是"不启用冷却"(下次搜索还会重试),不是"0 秒内"这种读不通的话.
      // 以前不管填几都写"N 秒内改用自建索引",填 0 就变成"0 秒内改用自建索引" -- 语义反了
      // (0 = 每次都重试,冷却根本没生效),而且这条日志每次失败都打一行,写错会被反复放大.
      const cd = searchCfgEffective().evCooldownMs;
      log(`Everything 查询失败(` +
          (cd > 0
            ? `${cd / 1000} 秒内` + (searchEngineMode() === 'everything' ? '不再查询' : '改用自建索引')
            : '未启用冷却,下次仍会重试') +
          '):' + j.error);
      evDownUntil = Date.now() + cd;
      // **状态也要跟着改**:以前这里只记冷却,不动 evInfo,于是"刚失败过"这件事在窗口里
      // 完全看不见,那行还写着"可用(...,数据库已连接)".现在把原因记进去.
      evNoteFail(j.error);
    }
    return null;
  }
  // 查成功了:顺手把 db 状态刷成最新的(助手每次回包都带 db 和 version)并清掉上次的错误
  evNoteOk(j.db !== false, j.version);
  const needle = String(q).toLowerCase();
  const KIND_RANK = { image: 0, video: 1, audio: 2, file: 3 };
  const rows = [];
  for (const e of j.entries || []) {
    const abs = e.p;
    if (!abs) continue;
    if (!rootFor(abs)) continue;                 // 双保险:结果必须落在配置的根里
    if (!canAccess(toRel(abs), user)) continue;  // 权限过滤:看得见才算是命中
    const name = path.basename(abs);
    const k = wantDir ? 'dir' : kindOf(name);
    if (!wantDir && kind && k !== kind) continue;
    // 名字里不是"连着"包含关键字的(Everything 那边开了"全字匹配"之类的设置时会这样)
    // 不算坏结果,但排到后面去,别把正常的子串命中挤下去.
    const at = name.toLowerCase().indexOf(needle);
    rows.push({ abs, name, k, rank: wantDir ? 0 : (KIND_RANK[k] === undefined ? 3 : KIND_RANK[k]), at: at < 0 ? 9999 : at, len: name.length });
  }
  rows.sort((a, b) => (a.rank - b.rank) || (a.at - b.at) || (a.len - b.len) || (a.abs < b.abs ? -1 : 1));
  const entries = [];
  for (const r of rows) {
    if (entries.length >= limit) break;
    let st;
    try { st = fs.statSync(r.abs); } catch { continue; }   // 库里可能还留着已删的东西
    if (wantDir) {
      if (!st.isDirectory()) continue;
      entries.push({
        name: r.name, rel: toRel(r.abs), dir: true, kind: 'dir', ext: '',
        size: 0, mtime: st.mtimeMs, absPath: (user === null) ? r.abs : undefined,
      });
      continue;
    }
    if (!st.isFile()) continue;
    entries.push({
      name: r.name, rel: toRel(r.abs), dir: false, kind: r.k,
      ext: path.extname(r.name).slice(1).toLowerCase(),
      size: st.size, mtime: st.mtimeMs, absPath: (user === null) ? r.abs : undefined,
    });
  }
  return { entries, scanned: rows.length, ms: j.ms };
}

/** 索引是否够用(有内容,且不是太旧).
 *  注意它**只看时间**,看不出"上次扫描撞到文件上限,内容其实不完整" --
 *  那个由 searchScan.hitLimit 单独表达,并一路报到设置页去提醒. */
function searchIdxFresh() {
  // 注意"有没有内容"要看 searchScan.files(启动时来自索引头,或来自载入/扫描),
  // **不能**看 searchIdx.size -- 惰性载入下没搜过之前内存里就是空的,那样会被误判成"没有索引",
  // 于是每次启动都白重建一遍.
  if (searchScan.running) return searchScan.savedAt > 0;    // 正在重建:盘上那份还在用,先算够用
  if (!searchScan.files) return false;
  if (!searchScan.savedAt) return true;
  // **根变了也算不新鲜**:以前这里只看时间,于是"加完文件夹重启服务"不会重建
  // (索引才建了 1 小时,时间上完全够新),新加的文件夹就一直搜不到.
  if (!rootsCoveredByIndex()) return false;
  const h = searchCfgEffective().staleHours;
  if (h <= 0) return true;                                  // 0 = 不按时间判断,永远算"够用"
  return (Date.now() - searchScan.savedAt) < h * 3600 * 1000;
}

/** 从索引里搜:子串匹配**文件名**.
 *  排序(越靠前越优先):
 *    1) 媒体优先:图片 -> 视频 -> 音频 -> 其它文件
 *       (这是个媒体浏览器;不这么做的话搜"997"会被游戏资源里的
 *        .json/.bundle/.atlas 之类的文件淹掉,实测截图里就是这样)
 *    2) 关键词在文件名里出现的位置
 *    3) 文件名更短的优先
 */
/**
 * 在索引里找命中.what='dir' 只要文件夹,否则只要文件.
 * 索引 key 是**小写**的相对路径,值是 [size, mtime],size<0 = 文件夹.
 */
function searchIndexed(q, relDir, kind, limit, what, user) {
  const needle = String(q || '').toLowerCase().trim();
  if (!needle) return [];
  ensureSearchIdxLoaded();                                  // 惰性载入:真正要用索引了才读盘
  const wantDir = what === 'dir';
  // 索引 key 已经是小写,所以这里不用再转换(不然 80 万条一次搜索要多花 100 ms)
  const prefix = idxKey(relDir) ? idxKey(relDir) + '/' : '';
  const KIND_RANK = { image: 0, video: 1, audio: 2, file: 3 };
  const out = [];
  for (const [rel, v] of searchIdx) {
    if (prefix && !rel.startsWith(prefix)) continue;
    const isDir = v[0] < 0;
    if (isDir !== wantDir) continue;
    // 只比"文件名"那一段:路径里命中不算,否则搜"漫画"会把目录里几百个文件全当命中
    const slash = rel.lastIndexOf('/');
    const at = rel.indexOf(needle, slash + 1);
    if (at < 0) continue;
    let rank = 0;
    if (!isDir) {
      const k = kindOf(rel);
      if (kind && k !== kind) continue;
      rank = KIND_RANK[k] === undefined ? 3 : KIND_RANK[k];
    }
    // 索引是**全量**的,按用户过滤只发生在结果层
    if (!canAccess(rel, user)) continue;
    out.push({ rel, v, at, len: rel.length - slash, rank });
    if (out.length >= limit * 8) break;                     // 避免极端查询把内存撑爆
  }
  out.sort((a, b) => (a.rank - b.rank) || (a.at - b.at) || (a.len - b.len) || (a.rel < b.rel ? -1 : 1));
  return out.slice(0, limit);
}

/** 把索引命中转成 /api/list 那样的 Entry(前端复用同一套卡片渲染/缩略图/播放) */
function searchEntryFromIndex(rel, what, user) {
  const v = searchIdx.get(rel);
  if (!v) return null;
  // rel 来自索引 / 请求路径,必须带 user 过权限:不能走 unfiltered 版,
  // 否则用户能拿一个私有 rel 当搜索范围,靠搜索结果反推里面有没有东西
  const abs = resolvePath(rel, user);    // 相对"配置的根"解析,并做越界校验(别自己拼路径)
  if (!abs) return null;
  let st = null;
  try { st = fs.statSync(abs); } catch { return null; }   // 索引可能过期:文件没了就跳过
  const name = path.basename(abs);       // 真正的显示名(索引里存的是小写路径)
  if (what === 'dir') {
    if (!st.isDirectory()) return null;
    return {
      name, rel: toRel(abs), dir: true, kind: 'dir', ext: '',
      size: 0, mtime: st.mtimeMs, absPath: (user === null) ? abs : undefined,
    };
  }
  if (!st.isFile()) return null;
  return {
    name, rel: toRel(abs), dir: false, kind: kindOf(name),
    ext: path.extname(name).slice(1).toLowerCase(),
    size: st.size, mtime: st.mtimeMs,
    absPath: (user === null) ? abs : undefined,
  };
}


// 名单存在 covers.json,按顺序即优先级:先找第一个名字,找到就用,找不到再看下一个.
// 每个名字先按"全名/主名完全相等"找,都没相等时再按"前缀命中"找(名单里写 01 就能
// 命中 01.jpg / 01-1.jpg / 01_封面.png;只对带数字的名字做前缀).
// 名单都没命中时:auto 打开(默认)就用文件夹里第一张图片当缩略图;
// auto 关掉且名单为空 = 文件夹不显示缩略图,只显示文件夹图标.
// 只看子文件夹本层,不往下一层翻.

let covers = null;                    // { list: string[], auto: boolean }
let coversStamp = -1;
let coversCheckedAt = 0;
const DEFAULT_COVER_AUTO = true;

/* ==== 缩略图: 封面 ==== */
function normalizeCovers(list) {
  const out = [];
  const seen = new Set();
  for (const raw of list || []) {
    let n = String(raw == null ? '' : raw).trim();
    n = n.replace(/[\\/:*?"<>|]/g, '');   // 文件名里不可能出现的字符
    if (!n) continue;
    const key = n.toLowerCase();
    if (seen.has(key)) continue;          // 大小写不敏感去重(Windows 语义)
    seen.add(key);
    out.push(n);
  }
  return out;
}

function writeCoversFile(list, auto) {
  writeFileAtomic(COVERS_FILE, JSON.stringify({ covers: list, auto: auto !== false }, null, 2));
}

// 返回 { list, auto };老版本 covers.json 只有 covers 字段,auto 用默认值补上
function readCoversFile() {
  let raw;
  try { raw = fs.readFileSync(COVERS_FILE, 'utf8'); } catch { return null; }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (Array.isArray(data)) return { list: data, auto: DEFAULT_COVER_AUTO };
  if (data && typeof data === 'object') {
    const list = Array.isArray(data.covers) ? data.covers
      : (typeof data.covers === 'string' ? [data.covers] : []);
    const auto = typeof data.auto === 'boolean' ? data.auto : DEFAULT_COVER_AUTO;
    return { list, auto };
  }
  return null;
}

function getCovers() {
  const now = Date.now();
  if (covers && now - coversCheckedAt < 1000) return covers;
  coversCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(COVERS_FILE).mtimeMs; } catch { stamp = -1; }
  if (covers && stamp === coversStamp) return covers;
  coversStamp = stamp;
  const fromFile = readCoversFile();
  covers = fromFile
    ? { list: normalizeCovers(fromFile.list), auto: fromFile.auto }
    : { list: DEFAULT_COVER_LIST.slice(), auto: DEFAULT_COVER_AUTO };
  return covers;
}

// ------------------------------------------------- 缩略图缓存的位置与自动清理
// 设置存在 thumbs.json:
//   dir     自定义缓存目录(空 = 用 CACHE_ROOT 下的 .thumbcache,见上方 CACHE_ROOT 判定链;
//           **不是**"项目目录下的 .thumbcache" -- 默认在 %LOCALAPPDATA%,只有便携标记才跟程序走)
//   auto    是否自动清理很久没被访问过的缩略图(默认关)
//   keepValue 多久算"很久"(数字), keepUnit 单位:month / day
//   videoSecond 视频缩略图取第几秒的画面(默认 4)
//   imageEngine 图片缩略图引擎:auto(默认)/ sharp / legacy(见 imageEngine())
//   thumbFormat 输出格式:jpg / webp(只有用户显式选过的才会存),认不出来(或文件里没这个键)= 空串
//               = "跟默认走",由 effectiveThumbFormat() 在请求时解析(有 sharp 就是 webp,没有就是 jpg)
//     -- 有 sharp 就 webp,没有就 jpg,别的地方不要再写第二个默认值(踩过两边不一致)
//   lastClean 上一次自动清理的时间

let thumbCfg = null;
let thumbCfgStamp = -1;
let thumbCfgCheckedAt = 0;

/** 转码器档位(存在 thumbs.json 里,设置页写,转封装时读) */
const TRANSCODERS = new Set(['auto', 'software', 'hardware']);

/* 视频缓存上限的三种模式(Q1 第 15 版定轨). 存在 thumbs.json 里, 与 auto / keepValue 同层.
   三个可调值分开存, **capCeil 与 capFixed 不能合并**: 用户手动填 2 GB 试一下再切回自动,
   如果共用一个字段, 自动模式的最大值会被悄悄改成 2 GB, 而他以为回到了 20 GB.
     不限   capLimit 为 null, trimPlayCache 第一行就返回, 不挂告警也不做准入
     自动   min(capCeil, max(CAP_FLOOR_GB, 可用空间 x capRatio%))
     手动   就是 capFixed */
const CAP_MODES = new Set(['unlimited', 'auto', 'manual']);
const DEFAULT_CAP_MODE = 'auto';
const DEFAULT_CAP_CEIL_GB = 20;      // 最大值, 自动模式的公式上界
const DEFAULT_CAP_RATIO = 10;        // 可用空间比例, %
const DEFAULT_CAP_FIXED_GB = 20;     // 手动值
/* 公式下限(硬编码, 不给用户调): 可用空间极小时别让上限收缩到一部片都留不住.
   8 GB 的来由见 Q1 2.5.1 -- 12 GB 在 20 GB 磁盘上等于 60%, 是过度占用;
   8 GB 能装下真机最大的单部产物(2.85 GB). */
const CAP_FLOOR_GB = 8;
const CAP_CEIL_MIN_GB = 1;
const CAP_CEIL_MAX_GB = 5000;
const CAP_RATIO_MIN = 1;
const CAP_RATIO_MAX = 50;
const GB = 1024 * 1024 * 1024;

/* 转封装缓存上限的环境变量覆盖: **0 = 不限制**(默认). 想让缓存封顶就给
   PLAY_CACHE_MAX(字节), 例如 40GB -> 42949672960.
   [WARN] 这一行**必须**排在 effectiveCapMode / effectiveCapLimit 之前.
     那两个函数在 5100 行附近定义, 会读这个 const; const 有 TDZ, 声明前调用会抛
     ReferenceError. 原来它写在 trimPlayCache 上面(7100+ 行), 挪到这里是为了让
     "读配置"那几个函数(5100 附近)能安全引用它. */
const PLAY_CACHE_MAX = Number(process.env.PLAY_CACHE_MAX || 0);

function clampInt(v, min, max, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(Math.max(Math.round(n), min), max);
}

function normalizeThumbCfg(raw) {
  const o = (raw && typeof raw === 'object') ? raw : {};
  /* 保留期(2026-12-14 四细分): 每类一份 { on, unit, value }, 不再是全局一套.
     形状见本文件 AUTO_KEYS / DEFAULT_AUTO_ON 那两段的注释.
     单位按各自的上界夹: 月 1~120 / 天 1~3600, 两个上界严格等价(120 x 30 = 3600),
     所以"切单位"是无损的 -- 见 KEEP_DAY_MAX 那段.
     ⚠ 认不出来的值一律回默认, 与 imageEngine / transcoder 同一口径:
       写错了不能让整个自动清理功能消失. */
  const autoIn = (o.auto && typeof o.auto === 'object' && !Array.isArray(o.auto)) ? o.auto : {};
  const auto = {};
  for (const k of AUTO_KEYS) {
    const it = (autoIn[k] && typeof autoIn[k] === 'object') ? autoIn[k] : {};
    const unit = KEEP_UNITS.has(it.unit) ? it.unit : 'month';
    const max = unit === 'day' ? KEEP_DAY_MAX : KEEP_MONTH_MAX;
    auto[k] = {
      /* 判据写成 `=== true`: 手写配置里出现 null / 0 / "false" 时都算"没开".
         缓存清理的安全默认是"不删", 与以前 scope 的 `=== false` 正好相反 --
         那时是"没写就按老行为全清", 现在是"没写就不清". */
      on: it.on === true,
      unit,
      value: it.value !== undefined
        ? clampInt(it.value, 1, max, DEFAULT_KEEP_VALUE)
        : DEFAULT_KEEP_VALUE,
    };
  }
  let dir = typeof o.dir === 'string' ? o.dir.trim() : '';
  if (dir) { try { dir = path.resolve(dir); } catch { dir = ''; } }
  /* 上一个缓存位置(2026-10-27): 改目录只改配置, 一个文件都不搬, 于是旧目录里的缓存
     原地留下. 以前这件事**在界面上完全没有出口**(用户以为"改到 D 盘了", C 盘还压着
     几个 GB), 现在由 setDir 记账, 前端在"缓存位置"面板里提示"旧位置没搬走".
     只记路径不记数字: 数字由 cacheStat 现算, 存下来只会变成过期读数.
     只有一条合法取值, 见 prevSafe(). */
  let prevDir = typeof o.prevDir === 'string' ? o.prevDir.trim() : '';
  if (prevDir) { try { prevDir = path.resolve(prevDir); } catch { prevDir = ''; } }
  let ffmpeg = typeof o.ffmpeg === 'string' ? o.ffmpeg.trim() : '';
  if (ffmpeg) { try { ffmpeg = path.resolve(ffmpeg); } catch { ffmpeg = ''; } }
  // 手工指定的 sharp 位置(设置页"封面图"的 Sharp 位置写的):可以是 node_modules(或它的父目录),
  // sharp 包目录,或 sharp 的入口文件 -- 三种写法 loadSharpFrom() 都认,所以这里只做解析不校验.
  // 注意:这个字段**必须**在这里显式留下,否则 normalize 会把它丢掉 -- 表现就是"设了当时能用,
  // 重启后变回自动检测",查起来很费劲(踩过).
  let sharpPath = typeof o.sharpPath === 'string' ? o.sharpPath.trim() : '';
  if (sharpPath) { try { sharpPath = path.resolve(sharpPath); } catch { sharpPath = ''; } }
  return {
    dir,
    prevDir,
    ffmpeg,
    sharpPath,
    auto,
    videoSecond: clampInt(o.videoSecond, 0, 3600, DEFAULT_VIDEO_SECOND),
    // 认不出来的值一律当 auto:写错了也不能把缩略图整个关掉
    imageEngine: IMAGE_ENGINES.has(o.imageEngine) ? o.imageEngine : 'auto',
    // 输出格式:只有用户**显式选过** jpg / webp 才会存进来;认不出来/没这个键 = 空串 = "跟默认走",
    // 由 effectiveThumbFormat() 在**请求时**解析成 defaultThumbFormat()(有 sharp 就 webp,没有就 jpg).
    // 为什么不在这里就把默认值算好存下来:默认值看的是 sharpMod,而 sharp 探测(detectSharp)自己
    // 就要先读这份配置(候选表里那几档),于是**第一次** normalize 一定发生在 sharpMod 还是空的时候 --
    // 存下来就把新装的机器永久钉在 jpg 上,和"装了 sharp 就是 webp"对不上(踩过).
    thumbFormat: THUMB_FORMATS.has(o.thumbFormat) ? o.thumbFormat : '',
    // 浏览图源:缩略图(默认)/ 大图才用缩略图 / 原图.同样认不出来就当默认值
    browseSource: BROWSE_SOURCES.has(o.browseSource) ? o.browseSource : DEFAULT_BROWSE_SOURCE,
    // "大图才用缩略图"档的阈值(MB).认不出来就回到默认 2(老行为),范围 1~100 整数,
    // 免得 "2.0000001" 这种值被写进 json(见 SOURCE_MAX_MB_*).
    maxSourceMB: clampInt(o.maxSourceMB, SOURCE_MAX_MB_MIN, SOURCE_MAX_MB_MAX, DEFAULT_SOURCE_MAX_MB),
    // 转码器:auto(默认,需要重编码时优先试硬件) / software(坚持 libx264) / hardware(只用硬件).
    // 认不出来的值一律回 auto:写错了也不能把转码功能整个关掉.
    transcoder: TRANSCODERS.has(o.transcoder) ? o.transcoder : 'auto',
    lastClean: Number(o.lastClean) || 0,
    /* "上次清理删了多少"(2026-10-27): cleanOldThumbs 本来就算出了 removed/freed/kept 并写进
       日志, 只是没存下来, 于是设置页那行只能显示时间. 三个都是只读回显, 没有兼容负担. */
    lastCleanRemoved: clampInt(o.lastCleanRemoved, 0, 1e9, 0),
    lastCleanFreed: clampInt(o.lastCleanFreed, 0, Number.MAX_SAFE_INTEGER, 0),
    lastCleanKept: clampInt(o.lastCleanKept, 0, 1e9, 0),
    /* 视频缓存上限(Q1 第 15 版): 四个键, 全部是用户可调的配置值.
       环境变量 PLAY_CACHE_MAX 存在时, 读取时锁定为 manual 且值取环境变量 --
       但**不覆盖这里存的值**, 这样用户去掉环境变量后原设置还在(见 effectiveCapMode). */
    capMode: CAP_MODES.has(o.capMode) ? o.capMode : DEFAULT_CAP_MODE,
    capCeil: clampInt(o.capCeil, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, DEFAULT_CAP_CEIL_GB),
    capRatio: clampInt(o.capRatio, CAP_RATIO_MIN, CAP_RATIO_MAX, DEFAULT_CAP_RATIO),
    capFixed: clampInt(o.capFixed, CAP_CEIL_MIN_GB, CAP_CEIL_MAX_GB, DEFAULT_CAP_FIXED_GB),
  };
}

function writeThumbCfgFile(cfg) {
  writeFileAtomic(THUMB_CFG_FILE, JSON.stringify(cfg, null, 2));
}

function readThumbCfgFile() {
  let raw;
  try { raw = fs.readFileSync(THUMB_CFG_FILE, 'utf8'); } catch { return null; }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  try { return normalizeThumbCfg(JSON.parse(raw)); } catch { return null; }
}

function getThumbCfg() {
  const now = Date.now();
  if (thumbCfg && now - thumbCfgCheckedAt < 1000) return thumbCfg;
  thumbCfgCheckedAt = now;
  let stamp = -1;
  try { stamp = fs.statSync(THUMB_CFG_FILE).mtimeMs; } catch { stamp = -1; }
  if (thumbCfg && stamp === thumbCfgStamp) return thumbCfg;
  thumbCfgStamp = stamp;
  thumbCfg = readThumbCfgFile() || normalizeThumbCfg({});
  return thumbCfg;
}

function setThumbCfg(next) {
  thumbCfg = normalizeThumbCfg(next);
  thumbCfgStamp = -1;
  thumbCfgCheckedAt = 0;
  try { writeThumbCfgFile(thumbCfg); } catch (e) { log('写入 thumbs.json 失败:', e.message); }
  return thumbCfg;
}

/** 此刻生效的缓存上限模式(Q1 第 15 版).
 *  环境变量 PLAY_CACHE_MAX 存在时**锁定为 manual** -- 它给的是固定字节数, 不再跟随磁盘.
 *  注意这里只覆盖"读到的模式", **不改写 thumbs.json 里存的 capMode**:
 *  用户去掉环境变量后, 他原来选的模式还在. */
function effectiveCapMode() {
  if (PLAY_CACHE_MAX > 0) return 'manual';
  return getThumbCfg().capMode || DEFAULT_CAP_MODE;
}

/** 此刻生效的缓存上限(字节). null = 不限模式(没有上限, 不挂告警也不做准入).
 *  三个分支与设置页 #3 那颗 ? 的说明一一对应(Q1 6.6.3.1):
 *    最大值生效  可用空间 x 比例 > 最大值     -> 受最大值限制
 *    比例生效    下限 < 比例算出的值 < 最大值  -> 就是比例算出的值
 *    下限生效    比例算出的值 < 下限          -> 受下限限制 */
function effectiveCapLimit() {
  const mode = effectiveCapMode();
  if (mode === 'unlimited') return null;
  if (PLAY_CACHE_MAX > 0) return PLAY_CACHE_MAX;
  const cfg = getThumbCfg();
  if (mode === 'manual') return (cfg.capFixed || DEFAULT_CAP_FIXED_GB) * GB;
  // auto
  const free = cacheFreeBytes();
  /* statfs 取不到(老 Node / 权限): 退回最大值. 不能当 0 算 -- 那会让上限变 0,
     于是每次都判"放不下", 转封装全部被拒(比"不设上限"危险得多). */
  if (free === null) return (cfg.capCeil || DEFAULT_CAP_CEIL_GB) * GB;
  const byRatio = free * ((cfg.capRatio || DEFAULT_CAP_RATIO) / 100);
  const floor = CAP_FLOOR_GB * GB;
  const ceil = (cfg.capCeil || DEFAULT_CAP_CEIL_GB) * GB;
  return Math.min(ceil, Math.max(floor, byRatio));
}

/** 某个缓存根下有没有我们认得的缓存文件. 目前只有一个用途: 判断 setDir 之后
 *  "旧位置提示"该不该出现.
 *  判据与 clearCache 的删除白名单**同一套**(CACHE_NAME_RE / CACHE_PLAY_RE / 两个 .tmp /
 *  subs 下的 .vtt): 这样"提示里有东西可清"和"点了真能清掉"永远一致,
 *  不会出现提示写着 12 个, 点完 0 个那种自相矛盾. */
async function dirHasCache(root) {
  if (!root) return false;
  let any = false;
  try {
    await eachCacheFile(root, (n) => CACHE_NAME_RE.test(n) || CACHE_PLAY_RE.test(n)
      || CACHE_TMP_RE.test(n) || CACHE_PLAY_TMP_RE.test(n), async () => { any = true; });
    if (any) return true;
    const names = await fsp.readdir(path.join(root, 'subs'));
    return names.some((n) => /\.vtt$/i.test(n));
  } catch { return any; }
}

/** 旧位置(prevDir)的**唯一**合法取值. 每个动作都拿它比一遍, 不接受任何路径参数 --
 *  删除动作的目标只能由配置算出来, 前端说什么不算数.
 *  拒绝五种: 空 / 盘符根 / 就是当前缓存目录 / 与当前缓存目录互相包含 /
 *  是程序目录或配置目录的祖先.
 *  最后一条是防手改配置把 prevDir 填成上两级: clearCache 按文件名白名单删, 上层目录里
 *  恰好有同名文件的概率不高, 但"上两级"这种值一旦生效, 影响面比误删一层大得多.
 *  ⚠ DEFAULT_CACHE_DIR 本身**允许**(用户从默认位置搬走是最常见的情形), 所以它不在下面
 *  那张拒绝表里; 拒绝表管的是它的**祖先**. */
function prevSafe() {
  const raw = getThumbCfg().prevDir;
  if (!raw) return '';
  let abs;
  try { abs = path.resolve(raw); } catch { return ''; }
  if (!path.isAbsolute(abs)) return '';
  if (abs === path.dirname(abs)) return '';                 // 盘符根
  const key = normalizePathKey(abs);
  const cur = normalizePathKey(cacheDir());
  if (key === cur) return '';                               // 又改回当前这个了
  if (key.startsWith(cur + '\\') || cur.startsWith(key + '\\')) return '';
  for (const g of [BASE_DIR, DATA_DIR, CACHE_ROOT]) {
    const gk = normalizePathKey(g);
    if (key === gk || gk.startsWith(key + '\\')) return '';
  }
  return abs;
}

/** 旧位置的占用. 单独一份记忆(30 秒), 不挤进 cacheStatCached 那个单槽:
 *  那一份按 root 命中, 两个目录交替问会互相顶掉, 于是每次 /api/thumbcache 都要多扫
 *  一整棵树(旧位置可能有几千个文件), 设置页打开就变慢. */
let prevStatMemo = null;
const PREV_STAT_TTL_MS = 30000;
function invalidatePrevStat() { prevStatMemo = null; }
async function prevStatCached(dir) {
  const now = Date.now();
  if (prevStatMemo && prevStatMemo.root === dir && now - prevStatMemo.at < PREV_STAT_TTL_MS) {
    return prevStatMemo.value;
  }
  const value = await cacheStat(dir);
  prevStatMemo = { at: now, root: dir, value };
  return value;
}

/** 当前实际使用的缓存目录:没设置 `dir` 就用 DEFAULT_CACHE_DIR,
 *  而 DEFAULT_CACHE_DIR = <CACHE_ROOT>\.thumbcache -- CACHE_ROOT 的落点见上面的判定链
 *  (默认是 %LOCALAPPDATA%\LanShelf\cache,**不是**程序目录;便携标记才跟程序走).
 *  想固定位置:环境变量 LANSHELF_CACHE,或 thumbs.json 的 dir. */
function cacheDir() {
  const d = getThumbCfg().dir;
  return d || DEFAULT_CACHE_DIR;
}

/**
 * 名单里的一个名字能不能当这个文件名的"前缀命中".
 * 只对**编号式**名单生效(名字里带数字,比如 01 / 001 / A1 / 09),这样"自动找图"
 * 才认得出 01/ 文件夹里的 01.jpg,01-1.jpg,01_封面.png;
 *   名字"01"-> 命中 01.jpg / 01-1.jpg / 01_封面.png / 010.jpg
 *              -> **不**命中 011a.jpg(数字后面接着字母,是另一个编号而不是 01 的衍生)
 * 纯文字的名字(cover / 封面)不参与前缀,避免把 coverage.jpg 这类误当封面;
 * 名单里写"1.jpg"(连扩展名一起写)也不参与前缀,只认全名相等.
 */
function coverPrefixHit(fileName, want) {
  const name = want.toLowerCase();
  if (name.includes('.')) return false;
  if (!/\d/.test(name)) return false;
  const leaf = fileName.toLowerCase();
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 前缀后面必须跟分隔符,或者是一串"数字 + 分隔符/结尾"
  return new RegExp('^' + esc + '(?:[\\s._\\-()\\[\\]]|\\d+(?:[\\s._\\-()\\[\\]]|$))').test(leaf);
}

/**
 * 找子文件夹的缩略图(只看子文件夹本层,不往下一层翻):
 *   1) 按名单顺序,先找**全名/主名完全相等**的图片或视频(1.jpg / 01.mp4 / cover.png);
 *      同一个名字下图片和视频都有时优先图片;
 *   2) 名单里都没"完全相等"时,再按名单顺序找**前缀命中**(名字"01"命中 01.jpg /
 *      01-1.jpg / 01_封面.png / 010.jpg),这样按编号给文件夹配图(01/,001/,A1/ 这种)
 *      不用逐个写全名.前缀只对**带数字**的名字生效,纯文字名字不做前缀(见 coverPrefixHit);
 *   3) 都没有且 auto 打开时,拿本层自然排序里的第一张图片兜底.
 * 同一优先级里若有多个候选,取自然排序最靠前的那个(结果与磁盘返回顺序无关).
 */
async function findCover(dirAbs) {
  const { list: names, auto } = getCovers();
  if (!names.length && !auto) return null;
  let items;
  try { items = await fsp.readdir(dirAbs, { withFileTypes: true }); } catch { return null; }
  const files = items
    .filter((it) => it.isFile() && !SKIP_FILE_NAMES.has(it.name) && !it.name.startsWith('.'))
    .map((it) => it.name)
    .sort((a, b) => collator.compare(a, b));

  const hit = (pick, auto) => ({
    rel: toRel(path.join(dirAbs, pick)),
    kind: kindOf(pick),
    name: pick,
    // 扩展名要给前端:它靠这个判断".ts 且没有 ffmpeg"时要不要走轻量 MSE 封面
    ext: path.extname(pick).slice(1).toLowerCase(),
    ...(auto ? { auto: true } : {}),
  });

  // 1) 完全相等:名单里写"1"或手滑写成"1.jpg"都认(前者比主名,后者比全名)
  for (const want of names) {
    const key = want.toLowerCase();
    let image = null, video = null;
    for (const name of files) {
      const base = path.parse(name).name.toLowerCase();
      if (base !== key && name.toLowerCase() !== key) continue;
      const k = kindOf(name);
      if (k === 'image' && !image) image = name;
      else if (k === 'video' && !video) video = name;
    }
    const pick = image || video;
    if (pick) return hit(pick, false);
  }

  // 2) 前缀命中(files 已按自然排序,所以这里取到的就是排序最靠前的那个)
  for (const want of names) {
    for (const name of files) {
      if (!coverPrefixHit(name, want)) continue;
      const k = kindOf(name);
      if (k === 'image' || k === 'video') return hit(name, false);
    }
  }

  // 3) 自动兜底:本层第一张图片
  if (!auto) return null;
  const first = files.find((name) => kindOf(name) === 'image');
  if (!first) return null;
  return hit(first, true);
}

/* ------------------------------------------------ 封面缓存 + 按需接口(/api/cover)
   以前是**列目录时**给每个子文件夹同步找封面,受两个上限管着:
     COVER_LOOKUP_MAX = 300(子文件夹超过 300 个就一个都不找),
     以及 1200ms 的预算(接近 300 个时后面的文件夹会被跳过).
   结果是"大目录里大量子文件夹没有封面,而用户不知道为什么".
   现在改成:列目录**只查缓存**(零成本),前端滚到哪个文件夹才问哪个(/api/cover),
   服务端把结果记下来,下次列目录就能直接命中.
   代价是"第一次滚到某个文件夹"要多一个请求,收益是列目录不再有那两个上限,
   慢盘上也不会再为了封面把列目录拖住. */
const coverCache = new Map();       // 目录绝对路径(小写) -> { at, dirMtimeMs, cover }
const coverInFlight = new Map();    // 同一目录并发请求合流,别同时 readdir 十次
const COVER_NONE_TTL_MS = 30 * 1000;   // "这个文件夹没有封面"记 30 秒:不反复扫,加张图又能很快发现
const COVER_CACHE_MAX = 5000;

/** 记一条封面缓存(超出上限时丢最旧的几条,Map 的插入顺序天然是 LRU 近似) */
function putCoverCache(key, val) {
  coverCache.set(key, val);
  while (coverCache.size > COVER_CACHE_MAX) coverCache.delete(coverCache.keys().next().value);
}

/** 这个目录现在有没有封面:先看缓存,再看"这个文件夹是不是刚变过".
 *  目录 mtime 变了(加了/删了文件)就重新找一次 -- 用户往文件夹里丢一张 1.jpg,
 *  刷新页面就该看到封面,不用去清缓存. */
async function coverCached(dirAbs, force) {
  const key = normalizePathKey(dirAbs);
  let mtimeMs = 0;
  try { mtimeMs = Math.round((await fsp.stat(dirAbs)).mtimeMs); } catch { return null; }
  const hit = coverCache.get(key);
  if (hit && !force) {
    const fresh = hit.dirMtimeMs === mtimeMs;
    // 30 秒的节流只给"没有封面"这种**负结果**用.以前写成 hit.at 就兜住,
    // 连"有封面但目录已经变过"的正结果也一起兜 30 秒 -- 用户删掉/换掉封面文件后,
    // 这 30 秒里还会一直把那个已经不存在的文件当封面发出去(页面就是坏图/占位图).
    const hold = fresh || (!hit.cover && Date.now() - hit.at < COVER_NONE_TTL_MS);
    if (hold) return hit.cover ? withCoverDims(hit.cover) : null;
  }
  const running = coverInFlight.get(key);
  if (running) return withCoverDims(await running);
  const task = (async () => {
    const cover = await findCover(dirAbs);
    putCoverCache(key, { at: Date.now(), dirMtimeMs: mtimeMs, cover });
    return cover;
  })().finally(() => coverInFlight.delete(key));
  coverInFlight.set(key, task);
  return withCoverDims(await task);
}

/** 封面小图要给前端一个宽高比占位,免得图回来时整块跳一下.
 *  尺寸就地读出(只读文件开头),失败就算了(前端有 coverFallback 兜着). */
async function withCoverDims(cover) {
  if (!cover || cover.kind !== 'image' || cover.width) return cover;
  // cover.rel 来自 covers.json(数据目录里的配置,用户改不到)=> 内部链路,不做权限过滤
  const abs = resolvePathUnfiltered(cover.rel);
  if (!abs) return cover;
  const dim = await readImageSize(abs).catch(() => null);
  if (dim) { cover.width = dim.width; cover.height = dim.height; }
  return cover;
}

/** 列目录时用:只看缓存,命中就带上封面,没有就留个 pending 标记给前端按需拉.
 *  命中之后还要对一下"这个目录现在还是不是当初那个目录":目录项的 mtime 就是刚刚
 *  stat 出来的目录 mtime,和缓存里记的对不上(往里加过/删过文件)就当没命中 --
 *  否则封面文件被删掉/改名之后,这层内嵌的旧封面会一直发给前端,而前端只要看到
 *  条目自带 cover 就**不会**再去问 /api/cover(不会自愈),坏图能活到进程重启.
 *  对不上时返回 null → 打上 lazyCover → 前端去问 /api/cover,那边会重算并刷新缓存. */
function coverFromCache(dirAbs, mtimeMs) {
  const hit = coverCache.get(normalizePathKey(dirAbs));
  if (!hit || !hit.cover) return null;
  if (!mtimeMs) {
    // 拿不到目录 mtime(stat 失败).以前这里是"直接放行",于是一个封面文件已经
    // 被删掉/改名的目录会一直发那张旧图,直到进程重启 -- 前端只要看到条目自带
    // cover 就不会去问 /api/cover(不会自愈).现在最多放行 30 秒.
    return Date.now() - hit.at < COVER_NONE_TTL_MS ? hit.cover : null;
  }
  if (hit.dirMtimeMs !== Math.round(mtimeMs)) return null;
  return hit.cover;
}

function coverCacheStat() {
  let withCover = 0;
  for (const v of coverCache.values()) if (v.cover) withCover++;
  return { dirs: coverCache.size, withCover };
}

/**
 * 一个目录项到底是"文件夹 / 文件 / 不用管".
 * Windows 上 junction 和符号链接的 isDirectory()/isFile() 都为 false,
 * 只按它们判断会让这类条目在列表里静默消失;这里对链接再看一眼 stat,
 * 但真实目标必须还在这个根目录里--否则点进去也是 404,不如不显示.
 */
async function entryKindOf(it, abs, ownerRoot) {
  if (it.isDirectory()) return 'dir';
  if (it.isFile()) return 'file';
  if (!it.isSymbolicLink() || !ownerRoot) return null;
  let st, real;
  try { st = await fsp.stat(abs); real = await fsp.realpath(abs); } catch { return null; }
  const base = ownerRoot.path;
  if (!underRoot(real, base) && !underRoot(real, realRoot(base))) return null;
  if (st.isDirectory()) return 'dir';
  if (st.isFile()) return 'file';
  return null;
}

/* ------------------------------------------------- 列目录结果缓存 + 弱 ETag
 * 为什么要有:普通浏览里"同一个目录"会被反复请求 -- 切"全部/图片/视频",
 * 浏览器后退/前进,点进子目录再返回上一级,手机端唤回页面.每次都重新
 * readdir + stat 几千次(实测大目录 1.6 秒热态 / 7.2 秒冷态)并重新序列化 600 KB.
 * 缓存键里带**目录自己的 mtime**,目录一变立刻失效;TTL 只是"原地覆盖写同名文件
 * 不会改目录 mtime"这个已知盲区的兜底(见 LIST_CACHE_TTL_MS 的注释).
 * 弱 ETag 让浏览器那侧也能拿到 304:命中时连 JSON 都不用重发. */
const listCache = new Map();   // `${abs}|r|kind` -> { at, dirMtimeMs, body }
/* ==== 列表: 目录缓存 ==== */
function listCacheKey(absDir, recursive, kind) {
  return `${normalizePathKey(absDir)}|${recursive ? 'r' : 's'}|${kind || ''}`;
}
function listCacheGet(key, dirMtimeMs) {
  const hit = listCache.get(key);
  if (!hit) return null;
  if (hit.dirMtimeMs !== dirMtimeMs) return null;                 // 目录变过 → 作废
  if (Date.now() - hit.at > LIST_CACHE_TTL_MS) return null;       // 太久没验证过 → 重算
  return hit.body;
}
function listCachePut(key, dirMtimeMs, body) {
  listCache.set(key, { at: Date.now(), dirMtimeMs, body });
  while (listCache.size > LIST_CACHE_MAX) listCache.delete(listCache.keys().next().value);
}
/** 列目录的弱校验标记:同一个目录在"没被动过"时永远算出同一个值.
 *  故意用弱 ETag(W/):它只保证"语义上没变",不保证字节级一致(顺序/字段都不保证). */
function listEtag(dirMtimeMs, recursive, kind) {
  return `W/"list-${dirMtimeMs.toString(16)}-${recursive ? 'r' : 's'}-${kind || 'a'}"`;
}

async function listSingle(absDir, mark, user, baseRel) {
  const items = await fsp.readdir(absDir, { withFileTypes: true });
  if (mark) mark('readdir');
  const owner = rootFor(absDir);
  // 本机(user===null)全可见,不用逐条判定;局域网用户才需要过滤.
  const needFilter = user !== null;
  // 子条目的 rel 一律由"本次请求的 rel"往下拼,不回头调 toRel(abs):
  // 根要是 junction / 映射盘,abs 会被解析成真实目标,toRel 就认不出这是哪个根了.
  const head = String(baseRel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const kept = [];
  for (const it of items) {
    if (it.name.startsWith('.') || SKIP_FILE_NAMES.has(it.name)) continue;
    if (it.isDirectory() && getBrowseOpts().hideSystem && isSysDirName(it.name)) continue;
    const abs = path.join(absDir, it.name);
    // 用户自己收起来的子目录: 和系统目录一样只是"列表里不列", 缓存键里有 rootsStamp,
    // 所以改完隐藏名单下一次请求就会重算.
    if (owner && isHiddenUnder(owner, abs)) continue;
    const childRel = head ? head + '/' + it.name : it.name;
    // 看不见的子条目连名字都不能给(见 05 场景 2.3/3.1):
    // 只拦"点进去"不够 -- 名字列出来了,靠名字也能推内容.
    // 这里只过滤,不写越权日志:列目录时被挡掉是常态,写日志会刷屏.
    if (needFilter && !canAccess(childRel, user)) continue;
    const k = await entryKindOf(it, abs, owner);
    if (k) kept.push({ it, abs, dir: k === 'dir' });
  }
  // stat 走并发上限:盘符根可能有几千个条目,Promise.all 一次性全发出去会 EMFILE
  const entries = await mapLimit(kept, ENTRY_CONCURRENCY, (x) => makeEntry(x.abs, x.it.name, x.dir));
  if (mark) mark('stat');
  // 图片尺寸(卡片角标上的 宽x高)要读每个文件的开头,几千张的大目录在机械盘上
  // 能拖到 20 秒,所以给个时间预算:读不完就先返回,剩下的由页面按需调 /api/dims 补.
  const imgs = entries.filter((e) => e.kind === 'image' && e.size > 0 && e.size < 200 * 1024 * 1024);
  if (imgs.length && !dimsInlineWanted(imgs.length)) {
    // 张数超上限:一张都不内联读,直接返回(角标由前端滚到哪补哪)
    log(`图片 ${imgs.length} 张超过内联上限 ${DIM_INLINE_MAX},尺寸交给前端按需补(/api/dims):${absDir}`);
  } else if (imgs.length) {
    const deadline = Date.now() + DIM_BUDGET_MS;
    let read = 0, skipped = 0;
    await mapLimit(imgs, 8, async (e) => {
      if (Date.now() > deadline) { skipped++; return; }
      // 带缓存:同一张图第二次打开这个目录(或它做过封面)就不用再读文件头
      const dim = await readImageSizeCached(path.join(absDir, e.name), e.size, e.mtime);
      if (dim) { e.width = dim.width; e.height = dim.height; read++; } else skipped++;
    });
    if (mark) mark('dim');
    if (skipped) log(`图片 ${imgs.length} 张,只来得及读 ${read} 张尺寸(超 ${DIM_BUDGET_MS}ms 就先返回):${absDir}`);
  }
  // 子文件夹的封面:**只查缓存,不做新查找**(见上面 coverCache 那段).
  // 以前这里是"每个子文件夹一次 readdir",所以不得不设 300 个上限 + 1200ms 预算,
  // 大目录里成片的文件夹没有封面.现在没封面的那些打上 lazyCover,前端滚到哪个就
  // 用 /api/cover 问哪个(结果会进缓存,下次列目录直接命中).
  // 缓存命中还会跟目录 mtime 对一下:目录变过(封面文件被删/换)就当没命中,交给
  // /api/cover 重算,免得内嵌一个已经不存在的封面发给前端(见 coverFromCache).
  const dirs = entries.filter((e) => e.dir);
  for (const e of dirs) {
    const cover = coverFromCache(path.join(absDir, e.name), e.mtime);
    if (cover) e.cover = cover;
    else e.lazyCover = true;
  }
  sortEntries(entries);
  if (mark) mark('cover');
  return entries;
}

async function listRecursive(absDir, kind, mark, user, baseRel) {
  const out = [];
  // 栈里带一份 rel:子条目的 rel 由它往下拼(同 listSingle,别用 toRel(abs) 反推)
  const stack = [{ dir: absDir, rel: String(baseRel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') }];
  const owner = rootFor(absDir);
  const needFilter = user !== null;   // 同 listSingle:本机不用逐条判定
  const seenDirs = new Set();     // 跟随 junction 时防自指(AppData\Local\Application Data 这类)
  while (stack.length && out.length < RECURSIVE_LIMIT) {
    const top = stack.pop();
    const dir = top.dir;
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
    // 本层的文件先收集起来,最后一次性并发 stat:
    // 逐个 await(每个一次 stat + toRel)在几百个文件的目录上会慢好几倍.
    const batch = [];
    for (const it of items) {
      if (out.length + batch.length >= RECURSIVE_LIMIT) break;
      if (it.name.startsWith('.') || SKIP_FILE_NAMES.has(it.name)) continue;
      if (it.isDirectory() && getBrowseOpts().hideSystem && isSysDirName(it.name)) continue;
      const abs = path.join(dir, it.name);
      if (owner && isHiddenUnder(owner, abs)) continue;
      const childRel = top.rel ? top.rel + '/' + it.name : it.name;
      // 看不见的子目录不往下走,看不见的文件不进结果(见 05 场景 2.3/3.1,同 listSingle)
      if (needFilter && !canAccess(childRel, user)) continue;
      const k = await entryKindOf(it, abs, owner);
      if (!k) continue;
      if (k === 'dir') {
        if (it.isSymbolicLink()) {
          let real;
          try { real = await fsp.realpath(abs); } catch { continue; }
          if (seenDirs.has(real)) continue;
          seenDirs.add(real);
        }
        stack.push({ dir: abs, rel: childRel });
        continue;
      }
      const kk = kindOf(it.name);
      if (kind && kk !== kind) continue;
      batch.push({ abs, name: it.name });
    }
    if (batch.length) {
      const made = await mapLimit(batch, ENTRY_CONCURRENCY, (x) => makeEntry(x.abs, x.name, false));
      for (const e of made) out.push(e);
    }
  }
  const imgs = out.filter((e) => e.kind === 'image' && e.size > 0 && e.size < 200 * 1024 * 1024);
  // 和 listSingle 一样给个时间预算:"图片/视频"标签页会跨根扫几千张图,
  // 每张都要 realpath + 读文件头,没有 deadline 的话页面会一直转圈.
  const deadline = Date.now() + DIM_BUDGET_MS;
  if (dimsInlineWanted(imgs.length)) {
    await mapLimit(imgs, 8, async (e) => {
      if (Date.now() > deadline) return;
      // e.rel 来自刚才那次列目录的内部结果(已经过了 /api/list 的权限层)=> 不再过滤;
      // 这个 abs 只进缩略图/尺寸缓存,不会直接回给用户
      const abs = resolvePathUnfiltered(e.rel);
      if (!abs) return;
      const dim = await readImageSizeCached(abs, e.size, e.mtime);
      if (dim) { e.width = dim.width; e.height = dim.height; }
    });
  } else if (imgs.length) {
    log(`图片/视频 ${imgs.length} 张超过内联上限 ${DIM_INLINE_MAX},尺寸交给前端按需补(/api/dims):${absDir}`);
  }
  sortEntries(out);
  if (mark) mark('scan+dim');
  return out;
}

function sortEntries(entries) {
  entries.sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1;
    return collator.compare(a.name, b.name);
  });
}

// -------------------------------------------------------------- thumbnails

// 缓存文件长这样:<缓存目录>\<内容类型>\<两位十六进制>\<两位十六进制>\<40 位 sha1>.<jpg|webp>
//   <内容类型> = cacheMedia() 给的桶名(图片 -> jpg,视频 -> video)
// 两级分片(2+2 位十六进制 = 65536 个桶)是给"缓存文件极多"准备的:只分一级时一个分片
// 可能塞几千个文件,资源管理器打开就卡;两级之后平均每个分片只有几十个.
// 扩展名 = 实际内容(输出格式见 thumbFormatName()),这样 Content-Type 和"清缓存/统计"
// 都不用猜.只有严格符合这个样子的文件才会被统计/删除,所以就算把缓存目录指到别的盘,
// 也不会误删目录里原本就有的东西.
const CACHE_NAME_RE = /^[0-9a-f]{40}\.(jpg|webp)$/;
// 生成中的临时文件长这样:<40 位 sha1>.<jpg|webp>.<pid>.<时间戳>.tmp(见 ensureThumb).
// 只认这个形状,才不会把用户缓存目录里其它 *.tmp 一起删掉.
const CACHE_TMP_RE = /^[0-9a-f]{40}\.(jpg|webp)\.\d+\.\d+\.tmp$/;
// 旁路元数据:<40 位 sha1>.<jpg|webp>.meta,JSON,记这张缓存**实际是谁生成的**.
// 图片缩略图每次请求都要回一个 X-Thumb-Engine,而"sharp 单张失败退回 PowerShell"之后,
// 光看扩展名是分不出这条缓存出自哪个引擎的 -- 以前缓存命中时就按"现在会走哪条路"猜,
// 结果 sharp 可用但某张图实际是 legacy 生成的缓存,照样报 sharp.现在按这个文件反查真身.
const CACHE_META_RE = /^[0-9a-f]{40}\.(jpg|webp)\.meta$/;
// 转封装出来的可播放 MP4:<缓存目录>\play\<两位十六进制>\<40 位 sha1>.mp4
const CACHE_PLAY_RE = /^[0-9a-f]{40}\.mp4$/;
// 转封装写到一半的半成品:<40 位 sha1>.mp4.<pid>.<时间戳>.tmp(见 convertPlayable).
// ⚠ 这个形状**必须**被清理路径认出来.2026-10-17 之前只认图片那种 .tmp(CACHE_TMP_RE 写的是
//   jpg|webp),于是 play 的 .tmp:统计看不见,trimPlayCache 不删,自动清理不删,
//   "清除视频缓存"的 match 虽然写了 CACHE_TMP_RE 也匹配不上 -- 取消/强杀之后它就是一块
//   永远躺在那里的垃圾(实测:取消一部 720p 的转码后留下 524KB 的 .tmp,8 秒后体积不变,
//   即"ffmpeg 早死了,纯粹没人删").
const CACHE_PLAY_TMP_RE = /^[0-9a-f]{40}\.mp4\.\d+\.\d+\.tmp$/;
// 一级/二级分片目录名(都是两位十六进制)
const CACHE_SHARD_RE = /^[0-9a-f]{2}$/;
// 缓存目录的层级结构:media 桶 -> 两级分片 -> 缓存文件 + 同名 .meta
const CACHE_MEDIA_RE = /^[0-9a-z]{2,12}$/;    // 自己建的桶名(小写字母,不会和十六进制分片撞)
const CACHE_DEPTH = 2;                        // 分片级数(见 cachePath)

/** 这个缓存根下自己建的桶名(空值 = 老版本的一级布局,那里文件直接躺在分片目录里) */
/* ==== 缩略图: 缓存路径与并发闸 ==== */
function isCacheMediaDir(name) {
  return CACHE_MEDIA_RE.test(name) && !CACHE_SHARD_RE.test(name);
}

/** 内容类型 -> 缓存桶名:图片按输出格式分(jpg/webp),视频单独一个桶 */
function cacheMedia(media) {
  return media === 'video' ? THUMB_MEDIA.video : THUMB_MEDIA.image;
}

/** 一级分片(两位十六进制).老版本就是这一层直接放文件,所以它也是"旧缓存"的所在 */
function shardOf(key) { return key.slice(0, 2); }
/** 二级分片(key 的第三,四位) */
function shard2Of(key) { return key.slice(2, 4); }

/** 一条缓存的正式路径:<缓存根>\<桶>\<一级分片>\<二级分片>\<key>.<fmt> */
function cacheFilePath(root, media, key, fmt) {
  return path.join(root, cacheMedia(media), shardOf(key), shard2Of(key), `${key}.${fmt}`);
}

/** 缓存键里用的路径:Windows 上大小写不敏感,同一个文件不能因为盘符/名字大小写不同
 *  就生成两条缓存.统一小写 + 正斜杠(两种写法指的是同一个文件,规范化之后才是同一个键). */
function normalizePathKey(abs) {
  return String(abs).replace(/\//g, '\\').toLowerCase();
}

/**
 * 找一个已经存在的缓存.
 * 命中 **不是** 只 stat 一次:先看本轮引擎那个桶,再退一步看另一个引擎,以及 jpg 那一份.
 *   1) 换过引擎(--> 缓存键不同):旧引擎那份还能用,不必重新生成;
 *   2) sharp 单张失败退了 PowerShell:那条缓存的键是按**预测**引擎(sharp)算的,
 *      所以本轮键也能直接命中,报出来的引擎由 .meta 决定(见 readCacheEngine);
 *   3) 格式:认 webp 的浏览器要 webp,不认的要 jpg -- 同一张图只该存一份可用的,
 *      缺哪个格式就退到另一份,而不是又生成一份.
 *  返回 null 表示没有任何一份可用的缓存.
 */
async function findCachedThumb(root, kind, slot) {
  const p = cacheFilePath(root, kind, slot.key, slot.fmt);
  try {
    const st = await fsp.stat(p);
    if (st.isFile() && st.size > 0) return { out: p, st };
  } catch (_) { /* 这一份就没有 */ }
  return null;
}

/** 递归往下收(不管分片有几级):自己建的桶 -> 两位十六进制分片 ... -> 缓存文件.
 *  同一层里的文件是并发处理的(逐个 await 在几万条的缓存上会慢得离谱,而
 *  cacheStat / 自动清理本来就在等这个结果). */
async function walkCacheFiles(dir, match, fn, depth, skip) {
  let items;
  try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  const d = depth || 0;
  const jobs = [];
  for (const it of items) {
    if (it.isFile() && match(it.name)) {
      jobs.push(Promise.resolve(fn(path.join(dir, it.name), it.name)).catch(() => {}));
      continue;
    }
    if (!it.isDirectory()) continue;
    // 往下走的两种目录:两位十六进制分片(老版本就是这一层直接放文件),以及根下自己建的桶
    const isShard = depth >= 3 || CACHE_SHARD_RE.test(it.name);
    if (isShard || (d === 0 && isCacheMediaDir(it.name))) {
      // skip:数/清某一类缓存时,根下**不属于这一类**的桶整个不进(见 clearCache 的 scope / cacheStat)
      if (d === 0 && skip && skip.has(it.name)) continue;
      jobs.push(walkCacheFiles(path.join(dir, it.name), match, fn, d + 1, skip));
    }
  }
  if (jobs.length) await Promise.all(jobs);
}

/** 遍历缓存目录里符合 match 的文件(逐层往下,每个目录内部并发)
 *  skip = 根下要整个跳过的桶名集合(可选,见 walkCacheFiles) */
async function eachCacheFile(root, match, fn, skip) {
  return walkCacheFiles(root, match, fn, 0, skip);
}

/** 缓存现状:缩略图 + 转封装出来的可播放 MP4(只看真正的缓存文件).
 *  .meta 旁路文件单独数一个 metaFiles:它只有几十字节,算进 files/bytes 会让
 *  设置页上"N 个缩略图 / 多少 MB"对不上,但它又是真实占用,所以两样都给出来.
 *  imgFiles/imgBytes 与 vidFiles/vidBytes 是给设置页那两颗'清除缩略图缓存''清除视频缓存'
 *  用的(各自只动自己那一类,确认框里要报各自的数量).**imgFiles + vidFiles = files**
 *  (视频封面在 files 里,play 的不算;老布局里两类混在根下分片里,一律算图片).
 *
 *  ⚠ 2026-10-16 重写, 两个原因(都是实测):
 *    ① 性能: 旧实现是 **5 趟** eachCacheFile, 每趟都把整棵缓存树 readdir 一遍并对命中
 *       文件 stat 一次.11194 个文件的机器上 /api/thumbcache 要 1.0~1.3 s(设置页
 *       每次打开都等它, 历史日志里还有 10.9 s), 而且它会把 libuv 的文件线程池占满,
 *       连带别的接口一起卡(/api/config?full=1 出现过 172 s,/api/roots 3.7 s).
 *    ② 正确性: 旧实现把 stat 失败**静默吞掉**(catch {}), 累积值因此随每次调用乱变 --
 *       实测同一个进程连着两次调用, imgBytes 报 42714 又报 9670, 磁盘上真实是 90.4 MB;
 *       playBytes 报 30.7 MB, 真实是 3.44 GB.设置页上"已用空间"一直是错的.
 *  现在: 一趟 readdir 只收集"文件 + 它属于哪一类"(不 stat), 再用 mapLimit 有界并发取
 *  size, **等全部回来**才求和; 读不到大小的单独计数并记日志, 不再让"悄悄少算"发生. */
async function cacheStat(root) {
  const paths = [];                     // { p, kind }: img / vid / meta / play
  const videoBucket = path.join(root, THUMB_MEDIA.video) + path.sep;
  const playBucket = path.join(root, PLAY_CACHE_SUB) + path.sep;
  const collect = async (dir, depth) => {
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    const d = depth || 0;
    const jobs = [];
    for (const it of items) {
      const full = path.join(dir, it.name);
      if (it.isFile()) {
        if (CACHE_NAME_RE.test(it.name)) paths.push({ p: full, kind: full.startsWith(videoBucket) ? 'vid' : 'img' });
        else if (CACHE_META_RE.test(it.name)) paths.push({ p: full, kind: 'meta' });
        else if (CACHE_PLAY_RE.test(it.name) && full.startsWith(playBucket)) paths.push({ p: full, kind: 'play' });
        // 半成品带上文件名(2026-10-27): 靠它里面的 pid 分"正在写"与"上次留下的"两种状态.
        else if (CACHE_PLAY_TMP_RE.test(it.name) && full.startsWith(playBucket)) paths.push({ p: full, kind: 'playTmp', n: it.name });
        continue;
      }
      if (!it.isDirectory()) continue;
      // 和老 walkCacheFiles 同一套下钻规则:两位十六进制分片 + 根下自己建的桶(深度兜底)
      const isShard = d >= 3 || CACHE_SHARD_RE.test(it.name);
      if (isShard || (d === 0 && isCacheMediaDir(it.name))) jobs.push(collect(full, d + 1));
    }
    if (jobs.length) await Promise.all(jobs);
  };
  await collect(root, 0);
  let statFailed = 0;
  // 有界并发(24):旧实现是每个目录一整批并发, 全树瞬时几千个 stat -> 线程池被打满,
  // 相当一部分 stat 直接失败(被 catch 吞掉, 这就是上面②那个数字乱变的来源).
  const sizes = await mapLimit(paths, 24, async (f) => {
    try { return (await fsp.stat(f.p)).size; } catch (_) { statFailed++; return 0; }
  });
  let files = 0, bytes = 0, metaFiles = 0, metaBytes = 0, playFiles = 0, playBytes = 0;
  let imgFiles = 0, imgBytes = 0, vidFiles = 0, vidBytes = 0;
  // 转封装的半成品(.tmp)单独一列:它**不是**缓存产物(别混进 playFiles),但必须能被看见 --
  // 2026-10-17 之前它连个数字都没有, 用户"清空了缓存却还是占了几个 GB"永远查不出来.
  let playTmpFiles = 0, playTmpBytes = 0;
  /* 半成品的两种状态(2026-10-27, 设置页"占用与清理"卡外那两行要用来分色):
       tmpStaleFiles/Bytes -- 上一个进程留下的(文件名里的 pid 不是当前进程), 或本进程里有
                              pid 但没有在途任务的(取消之后留下的). 这一种是**垃圾**.
       剩下的             -- 本进程 pid 且 playJobs 里还有活任务 = 正在写. 这一种不该被清.
     判据只看文件名里的 pid + playJobs 有没有活任务, 不用 mtime 猜年龄 --
     断点续传不存在(ffmpeg 没有), 所以"不是当前进程写的"必然是残留, 这条判据是精确的. */
  const convActive = (() => {
    let n = 0;
    for (const [, rec] of playJobs) { if (!rec.cancelled && !rec.error) n++; }
    return n;
  })();
  let tmpStaleFiles = 0, tmpStaleBytes = 0;
  for (let i = 0; i < paths.length; i++) {
    const sz = sizes[i] || 0;
    switch (paths[i].kind) {
      case 'img': imgFiles++; imgBytes += sz; files++; bytes += sz; break;
      case 'vid': vidFiles++; vidBytes += sz; files++; bytes += sz; break;
      case 'meta': metaFiles++; metaBytes += sz; break;
      case 'playTmp': {
        playTmpFiles++; playTmpBytes += sz;
        // 文件名: <sha1>.mp4.<pid>.<时间戳>.tmp
        const pid = Number(String(paths[i].n || '').split('.')[2]);
        if (pid !== process.pid || !convActive) { tmpStaleFiles++; tmpStaleBytes += sz; }
        break;
      }
      default: playFiles++; playBytes += sz; break;      // 'play'
    }
  }
  /* 字幕桶(2026-10-27): 文件在 <缓存根>\subs, 是 .vtt + 配对 .json.
     它既不在 CACHE_MEDIA_RE 认的桶里(所以上面的 collect 不会下钻), .vtt 也不匹配任何
     CACHE_*_RE, 于是这部分占用以前**完全统计不到** -- 设置页看不到, 也清不了,
     只有自动清理在按保留期默默删它.
     口径: 个数只数 .vtt(与 cleanOldThumbs 的 removed 一致, 否则界面上"清掉 N 个"
     和日志对不上); 字节含配对的 .json(那两个文件是一套的, 少算会让"占用"偏小). */
  let subFiles = 0, subBytes = 0;
  {
    const subRoot = path.join(root, 'subs');
    let names = [];
    try { names = await fsp.readdir(subRoot); } catch { names = []; }
    const vtts = names.filter((n) => /\.vtt$/i.test(n));
    const pairs = new Set(vtts.map((n) => n.replace(/\.vtt$/i, '.json')));
    const counted = names.filter((n) => /\.vtt$/i.test(n) || pairs.has(n));
    const subSizes = await mapLimit(counted.map((n) => path.join(subRoot, n)), 24, async (p) => {
      try { return (await fsp.stat(p)).size; } catch { return 0; }
    });
    for (let i = 0; i < counted.length; i++) {
      subBytes += subSizes[i] || 0;
      if (/\.vtt$/i.test(counted[i])) subFiles++;
    }
  }
  if (statFailed) log(`缓存统计:${statFailed}/${paths.length} 个文件读不到大小(按 0 计, 数字会偏小)`);
  return { files, bytes, metaFiles, metaBytes, playFiles, playBytes, playTmpFiles, playTmpBytes,
    imgFiles, imgBytes, vidFiles, vidBytes, subFiles, subBytes,
    tmpStaleFiles, tmpStaleBytes, convActive };
}

/** cacheStat 的记忆:设置页打开后连着问好几次(每次都等 1 s 就很难用),
 *  而"已用空间"这种数字晚 8 秒无所谓.TTL 短 + 任何**批量动缓存**的路径都调
 *  invalidateCacheStat()(清缓存/自动清理/清视频缩略图/裁剪转封装缓存/改缓存目录):
 *  用户刚清过缓存, 看到的数字立刻就是新的.增量写缩略图不失效, 靠 TTL 兜住. */
const CACHE_STAT_TTL_MS = 8000;
let cacheStatMemo = null;
function invalidateCacheStat() { cacheStatMemo = null; }
async function cacheStatCached(root) {
  const now = Date.now();
  if (cacheStatMemo && cacheStatMemo.root === root && now - cacheStatMemo.at < CACHE_STAT_TTL_MS) {
    return cacheStatMemo.value;
  }
  const value = await cacheStat(root);
  cacheStatMemo = { at: Date.now(), root, value };
  return value;
}

/** 收掉某个缓存根下已经空了的分片目录(先收二级,再收一级;桶和 play 目录本身保留) */
async function dropEmptyShards(root) {
  const sweep = async (dir, depth) => {
    let items;
    try { items = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      if (!it.isDirectory() || !CACHE_SHARD_RE.test(it.name)) continue;
      const sub = path.join(dir, it.name);
      if (depth < CACHE_DEPTH) await sweep(sub, depth + 1);
      try { if (!(await fsp.readdir(sub)).length) await fsp.rmdir(sub); } catch { /* ignore */ }
    }
  };
  await sweep(root, 1);
  // ⚠ 自己建的桶(jpg / webp / video / play / subs)下面的两级分片也要收:
  //   以前这里只补了 play 一个桶,于是"清除缩略图缓存"之后 jpg\<s1>\<s2> 会留下成千上万个
  //   空目录(文件都删了,资源管理器打开缓存目录依旧卡 -- 分片本来就是为了不卡).
  let items = [];
  try { items = await fsp.readdir(root, { withFileTypes: true }); } catch { return; }
  for (const it of items) {
    if (!it.isDirectory() || !CACHE_MEDIA_RE.test(it.name)) continue;      // 桶名(小写字母, 2~12 位)
    await sweep(path.join(root, it.name), 1);
  }
}

/** 清空缓存. scope:
 *    'all'   -- 全清:图片封面 + 视频封面 + 字幕缓存 + 转封装 MP4(不带 scope 的请求走这条)
 *    'image' -- 只清**图片**封面桶; 视频封面 / 字幕 / 转封装一个都不动
 *    'cover' -- 只清**视频封面**桶(<缓存根>\video)
 *    'sub'   -- 只清**字幕缓存**(<缓存根>\subs 下的 .vtt + 配对 .json)
 *    'play'  -- 只清**转封装 MP4**(<缓存根>\play, 含 .tmp 半成品)
 *    'video' -- 老语义, 'cover' + 'play' 两样一起(老客户端与"视频这一大类"还在用)
 *  为什么按桶拆:缩略图按类型分桶存(见 THUMB_MEDIA), 转封装单独一个 play 目录, 字幕单独一个
 *  subs 目录, 三者是磁盘上并列的三棵子树. 想腾 play 桶那几个 GB 时, 不该被逼着连几 MB 封面
 *  一起删; 反过来只想清封面时也不该赔进去 GB 级的 MP4.
 *  老布局(1.8.0 之前没有桶)里图片和视频封面混在同一层分不出来,'image' 那一遍就跳过
 *  video / play / subs 三个桶 -- 混着的那批一律算图片(删掉只是下次重新生成, 不会丢原文件).
 *  ⚠ 白名单之外的 scope **一律当 all**: 调用方必须先在路由里校验, 否则写错一个词就是整盘清空. */
/** clear 的 scope 白名单. 路由与 clearCache 共用同一份, 免得两处各写一遍还写岔了
 *  (这一行是"点错了会不会整盘清空"的开关, 不允许出现第二个副本). */
const CLEAR_SCOPES = new Set(['all', 'image', 'video', 'cover', 'sub', 'play']);

async function clearCache(root, scope) {
  const sc = CLEAR_SCOPES.has(scope) ? scope : 'all';
  let removed = 0, freed = 0, removedMeta = 0, removedTmp = 0, removedPlay = 0;
  const wipe = async (base, match, skip) => {
    await eachCacheFile(base, match, async (p, n) => {
      let size = 0;
      try { size = (await fsp.stat(p)).size; } catch { /* ignore */ }
      try { await fsp.rm(p, { force: true }); } catch { return; }
      freed += size;
      // removed 只数**真正的缓存文件**(缩略图 / 转封装产物):设置页"确认框里 N 个"读的是
      // cacheStat 的 files/imgFiles/vidFiles/playFiles,那套口径**不含** .meta 与 .tmp.
      // 以前这里把配对 .meta 也一起算进 removed,于是"确认时 60 个 / 清完弹 120 个"
      // (2026-10-17 审计提出).半成品与 .meta 仍然要删,字节数照算,只是**分开报**.
      if (CACHE_META_RE.test(n)) removedMeta++;
      else if (CACHE_TMP_RE.test(n) || CACHE_PLAY_TMP_RE.test(n)) removedTmp++;
      else if (CACHE_PLAY_RE.test(n)) { removed++; removedPlay++; }
      else removed++;
    }, skip);
  };
  const playRoot = path.join(root, PLAY_CACHE_SUB);
  const subRoot = path.join(root, 'subs');
  const thumbMatch = (n) => CACHE_NAME_RE.test(n) || CACHE_TMP_RE.test(n) || CACHE_META_RE.test(n);
  if (sc === 'all' || sc === 'image') {
    // image 时跳过 video / play / subs 三棵子树: 老布局里混在一起的那批留在根上, 算图片.
    await wipe(root, thumbMatch,
      sc === 'image' ? new Set([THUMB_MEDIA.video, PLAY_CACHE_SUB, 'subs']) : null);
  }
  if (sc === 'video' || sc === 'cover') await wipe(path.join(root, THUMB_MEDIA.video), thumbMatch);
  if (sc === 'all' || sc === 'video' || sc === 'play') {
    // ⚠ 半成品(.tmp)必须一起收:以前这里写的是 CACHE_TMP_RE,而那个正则只认图片的 tmp,
    //   于是"清除视频缓存"清完,play 桶里可能还躺着一份跟源片一样大的半成品(实测踩过).
    await wipe(playRoot, (n) => CACHE_PLAY_RE.test(n) || CACHE_PLAY_TMP_RE.test(n));
  }
  /* 字幕缓存(2026-10-27): **不走 wipe**. wipe 的计数规则是"非 .meta / 非 tmp / 非 play 的
     一律 removed++",而字幕的配对文件是 <stem>.json(不是 .meta), 会被当成一个缓存文件多算
     一倍 -- "清掉 96 个"报成 192, 还和 cacheStat 的 subFiles(只数 .vtt)对不上.
     这里单独一趟: 删 .vtt 与配对 .json, 只把 .vtt 计进 removed. */
  if (sc === 'all' || sc === 'sub') {
    let names = [];
    try { names = await fsp.readdir(subRoot); } catch { names = []; }
    for (const n of names) {
      const isVtt = /\.vtt$/i.test(n);
      if (!isVtt && !/\.json$/i.test(n)) continue;
      const p = path.join(subRoot, n);
      let size = 0;
      try { size = (await fsp.stat(p)).size; } catch { /* ignore */ }
      try { await fsp.rm(p, { force: true }); } catch { continue; }
      freed += size;
      if (isVtt) removed++;
    }
  }
  await dropEmptyShards(root);
  await dropEmptyShards(playRoot);
  metaCache.clear();                                   // 内存里那份"这张缓存是谁生成的"也一起作废
  if (sc === 'all' || sc === 'video' || sc === 'play') {
    try { await fsp.rmdir(playRoot); } catch { /* 还有东西就算了 */ }
  }
  if (sc === 'all' || sc === 'sub') {
    try { await fsp.rmdir(subRoot); } catch { /* 还有东西就算了 */ }
  }
  invalidateCacheStat();                               // 刚清过:设置页看到的数字必须立刻是新的
  return { removed, freed, removedMeta, removedTmp, removedPlay, scope: sc };
}

/** 搜索索引的现状.它不在缩略图缓存目录里(是 CACHE_ROOT 下的一个单文件),所以
 *  cacheStat 看不到它 -- 以前界面上完全不知道它占了多大.
 *  indexAgeMs 一起给出来:两个接口(/api/searchcfg,/api/thumbcache)都要显示"建立于 ...(多久前)",
 *  少给一个字段,窗口那边就只能显示"(未知)". */
function indexStat() {
  try {
    const st = fs.statSync(SEARCH_IDX_FILE);
    const savedAt = Math.round(st.mtimeMs);
    return { indexBytes: st.size, indexSavedAt: savedAt, indexAgeMs: Math.max(0, Date.now() - savedAt) };
  } catch { return { indexBytes: 0, indexSavedAt: 0, indexAgeMs: 0 }; }
}

/** 把搜索索引重做一份:删文件 + 丢掉内存里那份 + 立刻后台重建.
 *  为什么必须马上重建:内存里的 searchIdx 就是搜索的数据源 --
 *  只删文件不清内存是"删了还在用",只清内存不重建是"重建完之前搜不到东西".
 *  所以这个动作的用途是"索引过旧/过大,重做一份",**不是**"腾出这块磁盘". */
function reindexSearch() {
  // 删盘上那两份(和'删除索引'共用 dropSearchIdxFiles,免得同一段代码抄三份)
  const { had, freed } = dropSearchIdxFiles();
  searchIdx = new Map();
  searchIdxLoaded = false;        // 盘上那份已经删了:下次搜索/重建时再按需读(见 ensureSearchIdxLoaded)
  // running 必须先归零:startSearchScan 看到"正在扫"会直接返回,那样就再也不重建了
  searchScan = { ...searchScan, running: false, done: false, files: 0, dirs: 0, savedAt: 0, error: '' };
  startSearchScan();
  return { had, freed };
}

/** 只删索引文件,**不重建**(设置页"搜索与索引"的'重建索引'框里那颗'删除索引'用的,2026-10 用户要求).
 *  和 reindexSearch() 的唯一区别就是最后不调 startSearchScan():那条路是"重做一份",
 *  这条是"把这块缓存腾出来"(索引可能有上百 MB).
 *  删完之后内置索引就是空的:内存里那份一并丢掉,而 ensureSearchIdxLoaded() 再去读盘也读不到
 *  (读不到就置位,保持空表),所以内置索引会一直空到下一次重建 --
 *  想再用它:手动点"重建索引",或重启服务(启动时读不到索引会后台重建),或等到自动重扫时间.
 *  正在扫描时**不删**:扫完会把文件写回来,用户会以为"删了还在".
 *  注:引擎是"只用 Everything"时这颗按钮在设置页上是灰的(这个模式不维护索引,重建出来也没人读);
 *  但接口本身不拦 -- 直连 API 的人可能是"先建好,等会儿切回组合索引再用". */
function deleteSearchIdx() {
  if (searchScan.running) return { ok: false, running: true, had: 0, freed: 0 };
  const { had, freed } = dropSearchIdxFiles();
  searchIdx = new Map();
  searchIdxLoaded = false;
  searchScan = { ...searchScan, running: false, done: false, files: 0, dirs: 0, savedAt: 0, error: '' };
  return { ok: true, running: false, had, freed };
}

/** 自动清理: 按四类各自的保留期, 删掉太久没被读取过的缓存 (Q3 2026-12-14).
 *
 *  四细分之前是"一个 cutoff 四段共用"; 现在每类自己算自己的截止时间.
 *  每类三件事: 开没开 / 单位(day|month) / 数值. 见 normalizeThumbCfg 的 auto.
 *
 *  三条必须保留的语义:
 *    ① expiredCache 是纯函数, 签名不能变 (test/dpcheck.mjs 直接断言它).
 *       cutoff 的算法移到这里, 那个函数保持两参数.
 *    ② thumb 那趟要跳过 video / play / subs 三个桶 -- CACHE_NAME_RE 同时匹配
 *       图片和视频封面, 不跳过的话"只开图片封面"会把视频封面一起删掉.
 *    ③ dropEmptyShards 只在 play 那一趟调: 其他桶没有两级分片.
 *
 *  .meta 跟着对应的缓存一起删 (它自己 mtime 不更新, 留着就成了孤儿文件).
 */
/** "这个缓存文件过期了吗"(纯函数:test/dpcheck.mjs 直接断言它) */
function expiredCache(mtimeMs, cutoffMs) { return mtimeMs < cutoffMs; }

/** 一类的保留期 -> 截止时间(毫秒). 统一按 30 天/月, **不要用 setMonth**.
 *  setMonth 有月份溢出: 3 月 31 日减 1 个月得到的是 3 月 3 日(2 月没有 31 日),
 *  保留期凭空少 28 天. 前端切单位时就是按 x30 算的, 两边必须同口径,
 *  否则"设 1 月"在界面上和磁盘上是两个日子. */
function autoCutoffMs(item, now) {
  const it = item || {};
  const unit = it.unit === 'day' ? 'day' : 'month';
  const value = Number(it.value) || DEFAULT_KEEP_VALUE;
  const keepDays = unit === 'day' ? value : value * 30;
  return (now || Date.now()) - keepDays * 86400000;
}

async function cleanOldThumbs(reason) {
  const cfg = getThumbCfg();
  if (!anyAutoOn(cfg.auto)) return null;      // 四类全关: 一趟都不跑 (Q3)
  const root = cacheDir();
  const now = Date.now();
  let removed = 0, freed = 0, kept = 0;
  /* 每类的明细, 只用于日志 (lastClean* 仍是汇总, Q3 §5.3 定的 A 方案).
     关着的类不进这个表 -- 日志只说"实际跑了什么". */
  const per = {};
  // metaOf(p) = 这个缓存文件的**配对文件**怎么算;null = 没有配对.
  // skip 与 clearCache/cacheStat 的第 4 个参数同义: 这个桶不归这一趟管, 整个不进
  // (缩略图那趟要跳过 video 桶, 否则"只开图片封面"会把视频封面一起算进 removed).
  // ⚠ 以前这里是 dropMeta 布尔(固定 p + '.meta'):字幕那对的配对文件叫 <stem>.json,
  //   不是 <stem>.vtt.meta, 加字幕时配不上对(留下半对孤儿).
  const sweep = async (key, base, match, metaOf, skip) => {
    const item = cfg.auto[key];
    if (!item || !item.on) return;            // 这一类关着
    const cutoffMs = autoCutoffMs(item, now); // 每类自己算 (四细分的核心)
    let r = 0, f = 0, k = 0;
    await eachCacheFile(base, match, async (p) => {
      let st;
      try { st = await fsp.stat(p); } catch { return; }
      if (expiredCache(st.mtimeMs, cutoffMs)) {
        try { await fsp.rm(p, { force: true }); r++; f += st.size; } catch { /* ignore */ }
        if (metaOf) {
          try { await fsp.rm(metaOf(p), { force: true }); } catch { /* ignore */ }
          metaCache.delete(p);
        }
      } else k++;
    }, skip);
    per[key] = { removed: r, freed: f, kept: k, value: item.value, unit: item.unit };
    removed += r; freed += f; kept += k;
  };
  /* 四段各自看自己的开关. 顺序与设置页四张卡 / 占用面板四行一致.
     thumb 那趟要跳过 video 桶: CACHE_NAME_RE 同时匹配图片和视频封面, 不跳过的话
     "只开图片封面"会把视频封面也一起按保留期删掉, 而用户明明没开. */
  await sweep('thumb', root, (n) => CACHE_NAME_RE.test(n), (p) => `${p}.meta`,
    new Set([THUMB_MEDIA.video, PLAY_CACHE_SUB, 'subs']));
  await sweep('cover', path.join(root, THUMB_MEDIA.video),
    (n) => CACHE_NAME_RE.test(n), (p) => `${p}.meta`);
  // 转封装出来的 MP4 同样是可再生缓存, 一起按"多久没看过"清理, 免得白占磁盘.
  // dropEmptyShards 只在这一趟调: 其他桶没有两级分片.
  const playRoot = path.join(root, PLAY_CACHE_SUB);
  await sweep('play', playRoot, (n) => CACHE_PLAY_RE.test(n) || CACHE_PLAY_TMP_RE.test(n), null);
  if (cfg.auto.play && cfg.auto.play.on) await dropEmptyShards(playRoot);
  // 字幕缓存(<缓存根>\subs): 同样是可再生缓存.
  // ⚠ 只扫 .vtt: 配对的 .json 跟着删但**不计入** removed/kept/freed(否则数字翻倍).
  // ⚠ readSubCache 命中时会 touch 一次 mtime(见它上面那段), 所以"正在用"的字幕不会被误删.
  await sweep('sub', path.join(root, 'subs'), (n) => /\.vtt$/i.test(n),
    (p) => p.replace(/\.vtt$/i, '.json'));
  /* 孤儿 .json / 写坏的 .part 不受开关影响(2026-10-27): 它们不是"过期缓存", 是半成品垃圾,
     归 sweepCacheTmps 那条路管; 关掉"字幕缓存"不该让它们永远躺着. 所以这一段无条件跑.
     ⚠ 四细分时最容易在这里改错: 别把它挂到 cfg.auto.sub.on 上. */
  await sweepSubOrphans();
  invalidateCacheStat();                               // 自动清理动过磁盘:数字作废
  setThumbCfg({ ...cfg, lastClean: Date.now(), lastCleanRemoved: removed,
    lastCleanFreed: freed, lastCleanKept: kept });
  /* 日志按类拆 (Q3 2026-12-14). lastClean* 是汇总, 日志是唯一能归因的地方.
     只写实际跑了的类; 四类全关在上面就早退了, 这里不会出现空表.
     不带保留期: 它占字数, 而且设置页看得见. 日志要回答的是"删了什么". */
  const parts = AUTO_KEYS.filter((k) => per[k]).map((k) => {
    const p = per[k];
    return `${AUTO_LABELS[k]} 删 ${p.removed} 个 / ${fmtBytes(p.freed)}`;
  });
  log(`自动清理缓存(${reason}): ${parts.join(', ')}, 保留 ${kept} 个`);
  return { removed, freed, kept };
}

/** 清掉缓存目录里的半成品:转封装的 `.tmp`,缩略图的 `.tmp`,字幕的 `.vtt.part` / `.in.ass`.
 *  为什么单独一条清理, 而不挂在"几个月没访问的缓存"上:
 *    ① 它们正常只活一次生成的时间(收尾会自己删), 还在 = 上次收尾没删掉
 *       -- 取消/强杀时的句柄竞争会让那一次 rm 失败(见 rmRetry);
 *    ② 性质与"缓存"不同:缓存删了要重生成, 这些删了只是回收垃圾, 所以**不许**受
 *       cfg.auto(默认关)的影响, 否则默认配置下它们会永远躺着;
 *    ③ 而缩略图的 .tmp 以前**根本没有自动清理**(定时清理只匹配最终文件), 只有用户手动
 *       "清除缩略图缓存"才会收 -- 那个口子在这里一起堵上(2026-10-17 审计).
 *
 *  ⚠ all 这一档是给**启动那一趟**用的, 语义很强:
 *    启动那一刻不可能有任何转换 / 缩略图生成在跑(进程刚起来, 而这些文件的名字里还带着
 *    **上一个进程**的 pid), 所以这时看到的半成品**一律是垃圾**, 不限年龄一律清.
 *    不加这一档的话, 一份刚崩出来的半成品最多要躺 24 小时 + 下一次 6 小时检查才被收掉
 *    -- 那正是"清空缓存之后磁盘还对不上"的那段时间. */
const CACHE_TMP_KEEP_MS = 24 * 3600 * 1000;
async function sweepCacheTmps(opts) {
  const all = Boolean(opts && opts.all);
  const root = cacheDir();
  const cutoff = Date.now() - CACHE_TMP_KEEP_MS;
  let removed = 0, freed = 0;
  const wipe = async (base, match) => {
    await eachCacheFile(base, match, async (p) => {
      try {
        const st = await fsp.stat(p);
        if (!all && st.mtimeMs >= cutoff) return;     // 定期那一趟:可能正有一次生成在写它
        await fsp.rm(p, { force: true });
        removed++; freed += st.size;
      } catch (_) { /* 删不掉就下次再说 */ }
    });
  };
  // 缩略图半成品走**整个缓存根**:正式缓存分在 jpg/webp/video 几个桶里, 但半成品形状唯一,
  // 按正则匹配就够了(不必先知道当前用的是哪个格式桶).
  await wipe(root, (n) => CACHE_TMP_RE.test(n));
  await wipe(path.join(root, PLAY_CACHE_SUB), (n) => CACHE_PLAY_TMP_RE.test(n));
  await wipe(subCacheDir(), (n) => /\.(vtt\.part|in\.ass|part)$/i.test(n));
  if (removed) {
    log(`清掉 ${removed} 个缓存半成品(${all ? '启动清理:一律清' : '超 24 小时'} / ${fmtBytes(freed)})`);
    invalidateCacheStat();
  }
  return { removed, freed };
}

/** 字幕缓存目录里的**孤儿记录**:没有配对 .vtt 的 .json(抽取中途失败,或 .vtt 被单独清掉之后留下的).
 *  以前这类文件没有任何清理路径(2026-10-17 审计提出), 只会越攒越多.
 *  ⚠ 只按"配对缺失"删 .json, **绝不能按 mtime 删**:正在用的字幕只刷 .vtt 的 mtime,
 *    .json 永远是旧的 -- 按年龄删会连正在用的字幕记录一起删掉(字幕得重抽一遍).
 *  ⚠ 写到一半的 .vtt.part / .in.ass 归 sweepCacheTmps 管(它按 all/年龄两档收), 这里不重复.
 *  ⚠ 与 cfg.auto 无关:它们是垃圾, 不是"可再生缓存", 用户没开自动清理时也得收. */
async function sweepSubOrphans() {
  let removed = 0, freed = 0;
  await eachCacheFile(subCacheDir(), (n) => /\.json$/i.test(n), async (p) => {
    try {
      try { await fsp.stat(p.replace(/\.json$/i, '.vtt')); return; } catch (_) { /* 没有配对 -> 孤儿 */ }
      const sz = (await fsp.stat(p).catch(() => ({ size: 0 }))).size;
      await fsp.rm(p, { force: true });
      removed++; freed += sz;
    } catch (_) { /* 删不掉就下次 */ }
  });
  if (removed) log(`字幕缓存孤儿:清掉 ${removed} 个 / ${fmtBytes(freed)}(没有配对 .vtt 的 .json)`);
  return { removed, freed };
}

function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = -1, v = n;
  do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${u[i]}`;
}

const genQueue = [];
let genActive = 0;
const inFlight = new Map();
// 生成失败过的文件(键 = 绝对路径|尺寸),10 分钟内不再重试
const thumbFailed = new Map();
const THUMB_FAIL_TTL_MS = 10 * 60 * 1000;
// **最近一次真正生成**缩略图用的引擎(全局值,不是"某个文件用的").
// 单张图的准确答案在响应头 X-Thumb-Engine 上,那个是按缓存旁路的 .meta 反查出来的;这里只用于
// /api/config 的展示和"这台机器到底在跑哪条路"的快速判断.
let lastGeneratedEngine = '';
// 缓存文件的 .meta(谁生成的)内存副本:每个 /api/thumb 都要回答"这条缓存是谁生成的",
// 每次都读一次盘不值得.写生成时同步登记,清缓存时清掉;读不到就回退去读盘.
const metaCache = new Map();
const META_CACHE_MAX = 4000;
// 最近失败的原因(键 = thumbFailed 的键).值里不混进时间戳,免得两种用途互相打架
const thumbFailReason = new Map();

const GEN_QUEUE_MAX = 200;         // 排太多说明后面那堆也不会等出结果,早点失败算了
const THUMB_TIMEOUT_MS = 30000;    // PowerShell / ffmpeg 卡住时的兜底

function withGenSlot(fn) {
  return new Promise((resolve, reject) => {
    if (genQueue.length >= GEN_QUEUE_MAX) { reject(new Error('缩略图任务排队过多,请稍后再试')); return; }
    genQueue.push({ fn, resolve, reject });
    pump();
  });
}

function pump() {
  while (genActive < GEN_CONCURRENCY && genQueue.length) {
    const job = genQueue.shift();
    genActive++;
    Promise.resolve()
      .then(job.fn)
      .then(job.resolve, job.reject)
      .finally(() => { genActive--; pump(); });
  }
}

/* 转封装用的是**另一套**队列(默认只跑 1 个):把一个几百 MB 的 MKV 重编码可能几十分钟,
   跟缩略图抢那 3 个槽位会让整个页面(包括图片封面)全部卡住排队. */
const playQueue = [];
let playActive = 0;
const PLAY_QUEUE_MAX = 20;

function withPlaySlot(fn, key) {
  return new Promise((resolve, reject) => {
    if (playQueue.length >= PLAY_QUEUE_MAX) { reject(new Error('转封装任务排队过多,请稍后再试')); return; }
    playQueue.push({ fn, resolve, reject, key });   // key: 让 playQueueInfo(key) 能回答"**这条**排第几"
    pumpPlay();
  });
}

function pumpPlay() {
  while (playActive < PLAY_CONCURRENCY && playQueue.length) {
    const job = playQueue.shift();
    playActive++;
    Promise.resolve()
      .then(job.fn)
      .then(job.resolve, job.reject)
      .finally(() => { playActive--; pumpPlay(); });
  }
}

/**
 * 起一个子进程干活,**带超时**.
 * 没有超时会很致命:thumb.ps1 / ffmpeg 碰到被占用的文件,掉线的网络盘,
 * GDI+ 卡死等会永远不退出,close 不触发 -> genActive 永不回减 ->
 * 三个槽位耗尽后所有缩略图请求就永远排队(只能重启服务).
 *
 * hooks(可选):
 *   hooks.onErr(chunk)  边跑边收 stderr(转封装百分比要的就是它,见 convertPlayable)
 *   hooks.out = true    把 stdout 收成字符串,**作为 resolve 的值**给回去(ffprobe 取时长用)
 *   hooks.stallMs       连续这么久没有任何 stderr 动静就杀(停滞看门狗,见下面的 armStall)
 *   hooks.done          外部句柄对象:回调后它会被挂上 abort(reason),调用方靠它取消子进程
 *   hooks.onChild(fn)   子进程刚起来时回调一次,拿到上面那个句柄
 * 不传 hooks 时行为和以前一模一样,老调用点(thumb.ps1 / ffmpeg 抽帧)不用改.
 */
/* ==== 缩略图: 生成 ==== */
function runChild(cmd, args, label, timeoutMs, hooks) {
  const limitMs = timeoutMs || THUMB_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let err = '';
    let out = '';
    let done = false;
    // ⚠ 收尾顺序:先 clearTimeout 再杀进程.反过来的话 kill 触发 close 会走一遍 finish,
    // done 一置位,这里真正的 clearTimeout 就轮不到了,那个 setTimeout 会一直挂到超时才释放.
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (stallTimer) clearTimeout(stallTimer);
      // ⚠ 只清"常态收尾"的那个标记,不能无条件清:abort() 是**先**把取消原因写进
      //   doneObj.cancelled 再调这里的,无条件清等于把原因擦掉 -- 调用方(convertPlayable)
      //   读不到"这是被取消的",就会把它当成"这一档失败了",接着往下跑下一档.
      //   实测(240 秒素材):点取消后第 3 档照样跑了 20 秒,产出 9.7 MB,取消形同虚设.
      //   取消原因另存 cancelReason(finish 不碰它),调用方优先读这个.
      if (doneObj && !doneObj.cancelReason) doneObj.cancelled = null;
      fn(arg);
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish(reject, new Error(`${label} 超过 ${Math.round(limitMs / 1000)} 秒没有结束,已终止`));
    }, limitMs);
    // 停滞看门狗(只有传了 hooks.stallMs 的调用点才有,目前是转封装):
    // 固定的 wall-clock 超时对"两小时的片子"和"网盘上卡住的读"是一回事,只能取一个极宽的
    // 上限;而真正需要救的是**没有进展** -- 每来一块 stderr(带 -progress 时就是每 0.5 秒
    // 一批 key=value)就把看门狗往后推一次,只有连续 stallMs 一点动静都没有才判死.
    let stallTimer = null;
    const armStall = () => {
      if (!hooks || !hooks.stallMs) return;
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        try { child.kill(); } catch (_) {}
        finish(reject, new Error(`${label} 已经 ${Math.round(hooks.stallMs / 1000)} 秒没有任何进展(输出大小/时间都不动),已终止`));
      }, hooks.stallMs);
    };
    // 外部取消句柄:转封装把 child 交给调用方,任务离开队列时靠 doneObj.abort() 杀掉它
    const doneObj = (hooks && hooks.done) ? hooks.done : { cancelled: null };
    doneObj.abort = (reason) => {
      if (done) return false;
      const why = reason || '已取消';
      doneObj.cancelled = why;
      // 取消原因要活过 finish():finish 收尾时会把 cancelled 清掉(那是"常态收尾"的复位),
      // 只有 cancelReason 是"这次是被人取消的"这个事实,convertPlayable 靠它决定"不再换下一档".
      doneObj.cancelReason = why;
      try { child.kill(); } catch (_) {}
      finish(reject, new Error(why));
      return true;
    };
    if (hooks && hooks.onChild) { try { hooks.onChild(doneObj); } catch (_) { /* 回调里的错不影响子进程 */ } }
    armStall();
    if (hooks && hooks.out) {
      child.stdout.on('data', (d) => { out += d.toString(); if (out.length > 65536) out = out.slice(-65536); });
    } else {
      child.stdout.resume();          // 排水:管道写满后子进程会卡在写 stdout 上
    }
    child.stderr.on('data', (d) => {
      armStall();                     // 有动静就续命(首次也在这里起步,子进程刚起来不会立刻判死)
      if (hooks && hooks.onErr) { try { hooks.onErr(d); } catch (_) { /* 回调里的错别影响子进程收尾 */ } }
      err += d.toString();
      // 带 `-progress pipe:2` 时 stderr 每 0.5 秒就是十几行 key=value,只留尾部够报错用即可
      if (err.length > 8192) err = err.slice(-4096);
    });
    child.on('error', (e) => finish(reject, e));
    child.on('close', (code) => (code === 0
      ? finish(resolve, out)
      : finish(reject, new Error(`${label} exit ${code}: ${err.trim().slice(0, 300)}`))));
  });
}

function runPsThumb(absIn, absOut, size) {
  return runChild(POWERSHELL, [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', THUMB_SCRIPT,
    '-In', absIn, '-Out', absOut, '-Size', String(size), '-Quality', String(THUMB_QUALITY),
    '-Bg', THUMB_BG,
  ], 'thumb.ps1');
}

// ------------------------------------------------------ 图片缩略图引擎(sharp / legacy)
// 首选 sharp(npm 可选依赖,进程内跑,一张图几毫秒);它装不上,或者碰到它解不开的
// 格式,就退回 PowerShell + System.Drawing(tools/thumb.ps1,**一条都不能删**).
//
// 为什么兜底不是"以防万一"而是**必需**:sharp 的预编译二进制只带
// JPEG/PNG/WebP/AVIF/TIFF/GIF/SVG(输入),**不含 HEIC/HEIF,BMP,ICO**
// (HEIC 是专利原因,只支持 .avif 那一支).而 IMG_EXT 里有 .heic/.heif/.bmp/.ico,
// System.Drawing 恰好靠 Windows 自带的编解码器能吃下它们.
//
// 三条硬约束(改动这段前先读):
//   1) require('sharp') 必须放 try 里.装在 Program Files,npm 没跑,Node 版本太老
//      (< 20.9)时它会抛,--module 抛在顶层就是整个服务起不来,那是不能接受的.
//   2) sharp 的输出必须写成 Buffer 再自己落盘,不能用 toFile() 直接写缓存目录:
//      安装目录/自定义缓存目录都可能是只读的,凭据和 PowerShell 子进程不一样.
//   3) 失败负缓存(thumbFailed)只能记在**两个引擎都失败之后**,否则 sharp 一失败
//      就把文件拉黑十分钟,兜底等于白写.
let sharpMod = null;             // require 成功的模块;失败一直是 null
let sharpError = '';             // 失败原因(给 /api/config 显示,别让用户翻日志)
let sharpVersions = null;        // { sharp, vips, ... }
let sharpSource = '';            // 这份 sharp 是从哪儿加载的(候选档 + 目录),日志/自检都靠它
let sharpShadowed = '';          // 生效的那份之外,本来也能用的那一份(最常见:全局装的那份被顶掉)
let sharpShadowedSrc = '';       // 上面那份的来源代号(npm-global / pnpm-global / yarn-global):设置页据此写"全局 npm / pnpm 里那份"
let sharpLoadedFrom = '';        // 实际加载的那个文件(...\sharp\dist\index.cjs):设置页"打开所在文件夹"靠它
// "全局包管理器装的那份"这一族的来源代号:sharpShadowed 只报这一族的
// (项目里自带的那份被顶掉不报 -- 那不是"我明明装了却没用上"这种困惑)
const GLOBAL_PKG_SRC = new Set(['npm-global', 'pnpm-global', 'yarn-global']);

const SHARP_EXT = new Set();     // sharp 预编译能解的扩展名(启动时按 sharp.format 实测)

/** 环境变量给的值可能是目录,也可能是某个 .cjs/.node 文件,还常带引号 -- 统一成"路径".
 *  (ffmpeg 那边(见 normFfmpegEnv)是同一个活儿,但那份会顺手补 ffmpeg.exe,不能直接复用) */
function normDir(v) {
  if (!v) return '';
  let s = String(v).trim();
  if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'"))) {
    s = s.slice(1, -1).trim();
  }
  if (s.length > 3) s = s.replace(/[\\/]+$/, '');   // 去尾斜杠('X:\' 这种根目录留着)
  return s;
}

/**
 * sharp 的候选表 -- 和 ffmpegCandidates() 一个路数:sharp 本体**放哪都行**,代码去找它.
 * 不用复制进项目,不要管理员,也不改项目结构(就是那个"方案 C").
 *
 * 每一项都是 require.resolve 的查找起点(Node 依次试 <起点>\node_modules\sharp 和 <起点>\sharp,
 * 所以传"node_modules 的父目录"或者"node_modules 本身"都行 -- 两种都实测过):
 *   ① 手工指定 -- thumbs.json 的 sharpPath(设置页"封面图"的 Sharp 位置写的);填了就用它,
 *      它跑不起来才往下走(填错了不至于把图片缩略图弄死,只是白填);
 *   ② SHARP_PATH 环境变量 -- 想指哪指哪(项目里,U 盘,别的 npm prefix 都行);
 *      NODE_PATH 里那几段也一并当候选,老办法(启动前设 NODE_PATH)照样生效.
 *   ③ 项目自带 -- 便携分发时跟着项目走(裸 require('sharp') 的默认位置也是它).
 *   ④ 全局包管理器装的那份 -- npm 默认 %APPDATA%\npm\node_modules;pnpm 在 <PNPM_HOME>\global\5\node_modules;
 *      yarn(classic)在 %LOCALAPPDATA%\Yarn\Data\global\node_modules.
 *   ⑤ node 自己目录旁边的 node_modules -- nvm-windows / 便携版 node,以及 %ProgramFiles%\nodejs\node_modules.
 *
 * 这里**只列目录,不做真加载**:存在性检查交给 detectSharp() 的 statSync,不存在的一档直接跳过,
 * 免得为"压根没有的候选"白跑几次 require.resolve(sharp 的探测比 ffmpeg 的 -version 重得多).
 */
/* ==== 缩略图: 图片引擎 (sharp / 兜底) ==== */
function sharpCandidates() {
  const list = [];
  const add = (raw, src) => {
    const dir = normDir(raw);
    if (!dir) return;
    if (list.some((c) => samePath(c.dir, dir))) return;   // 同一个目录只留优先级更高的那一档
    list.push({ dir, src });
  };
  add(getThumbCfg().sharpPath, 'manual');
  add(process.env.SHARP_PATH, 'env');
  for (const p of String(process.env.NODE_PATH || '').split(path.delimiter)) add(p, 'env');
  add(BASE_DIR, 'bundled');
  if (process.env.APPDATA) add(path.join(process.env.APPDATA, 'npm', 'node_modules'), 'npm-global');
  add(path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'node_modules'), 'npm-global');
  if (process.env.npm_config_prefix) add(path.join(process.env.npm_config_prefix, 'node_modules'), 'npm-global');
  // 其它包管理器装的也算"全局装的那份":
  //   pnpm 的全局包在 <pnpm 主目录>\global\<大版本>\node_modules(常见是 5,其次 4/3);
  //   yarn(classic)在 %LOCALAPPDATA%\Yarn\Data\global\node_modules.
  // 只列这几个常见位置,不为了探测去 spawn 一次 `pnpm root -g` -- 那要几百毫秒,还得处理它没装的情况.
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pnpmHome = process.env.PNPM_HOME || path.join(localAppData, 'pnpm');
  for (const v of ['5', '4', '3']) add(path.join(pnpmHome, 'global', v, 'node_modules'), 'pnpm-global');
  add(path.join(localAppData, 'Yarn', 'Data', 'global', 'node_modules'), 'yarn-global');
  // node 装在 nvm-windows / 便携目录时 execPath 旁边没有 node_modules,但机器上那份系统级 node 可能有一份
  add(path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node_modules'), 'node-dir');
  add(path.join(path.dirname(process.execPath), 'node_modules'), 'node-dir');   // nvm-windows/便携 node
  return list;
}

/** 从一个候选路径加载 sharp:文件直接 require,目录按 Node 的两种写法都试一遍.
 *  返回 { mod, from }(from = 真正加载的那个入口文件,给日志和设置页的"打开所在文件夹"用);失败就抛. */
function loadSharpFrom(p) {
  const st = fs.statSync(p);            // 不存在会抛 ENOENT,由调用方翻成人话
  if (st.isFile()) return { mod: require(p), from: p };
  // 目录可能是三种:node_modules 的父目录(...\npm),node_modules 本身,sharp 包目录本身.
  // 后两种目录里有 package.json -> 直接 require 目录;其余按模块名去找
  // (Node 依次试 <起点>\node_modules\sharp 和 <起点>\sharp,两种起点都实测过).
  const base = path.basename(p).toLowerCase();
  const entry = (base === 'sharp' || fs.existsSync(path.join(p, 'package.json')))
    ? require.resolve(p)
    : require.resolve('sharp', { paths: [p] });
  return { mod: require(entry), from: entry };
}

/** 这个模块看着像 sharp 吗 -- 挡住"指到一个随便什么包/文件"的情况(服务端不该被这种输入带跑) */
function isSharpLike(m) {
  return Boolean(m && typeof m === 'function' && m.versions && m.versions.vips);
}

/** 这个候选目录里到底有没有一份能用的 sharp -- 只做路径解析(不加载),给 sharpShadowed 用.
 *  返回**解析到的入口文件**(没有就返回空串),这样调用方能拿它跟当前生效的那份比是不是同一个. */
function canLoadSharpFrom(dir) {
  try {
    if (!fs.statSync(dir).isDirectory()) return path.resolve(dir);
    const base = path.basename(dir).toLowerCase();
    const entry = (base === 'sharp' || fs.existsSync(path.join(dir, 'package.json')))
      ? require.resolve(dir)
      : require.resolve('sharp', { paths: [dir] });
    return path.resolve(entry);
  } catch (_) {
    return '';
  }
}

/** 当前生效的那份 sharp 在磁盘上的位置 -- 设置页"封面图"的复制路径按钮用它.
 *  优先给到 **sharp 包目录**(...\node_modules\sharp):用户填的可能是 node_modules 或它的父目录,
 *  甚至入口文件,一律从真正加载的那个入口文件反推,框里显示的才是"到底用的是哪一份";
 *  反推不出来(路径里没有 \sharp\)才退回用户填的原样. */
function sharpActivePath() {
  if (!sharpMod) return '';
  const manual = getThumbCfg().sharpPath;
  const f = sharpLoadedFrom;
  const i = f ? f.toLowerCase().lastIndexOf(path.sep + 'sharp' + path.sep) : -1;
  if (i > 0) return f.slice(0, i + path.sep.length + 5);
  if (manual && sharpSource.indexOf('manual:') === 0) return manual;
  return f;
}

/** 探测 sharp(启动时跑一次;改完设置由 resetSharp 再跑一次).
 *  顺序:手工指定 -> SHARP_PATH / NODE_PATH -> 项目自带 -> 全局 npm 根 -> node 目录.
 *  没手工指定时**先走老路子** require('sharp')(项目自带,或启动前设过 NODE_PATH 的机器一次就中,
 *  行为不变);手工指定失败也还有它兜底 -- 全局装配不在 Module.globalPaths 里,单靠裸 require
 *  永远找不到它(这就是最早那个问题),所以才有下面这张候选表. */
function detectSharp() {
  // 显式"当作没装":自检脚本用它模拟"没跑过 npm install / 装在只读目录 / Node 版本太老"的那种机器
  if (process.env.SHARP_DISABLE) {
    sharpError = 'SHARP_DISABLE 已设置(当作没装)';
    log('sharp 被 SHARP_DISABLE 关掉,图片缩略图走 PowerShell + System.Drawing');
    return;
  }
  const tried = [];
  const attempt = (label, fn) => {
    try {
      const m = fn();
      if (m) { sharpMod = m; sharpSource = label; }
    } catch (e) {
      tried.push(label + '(' + ((e && e.code) || (e && e.name) || 'error') + ')');
    }
    return Boolean(sharpMod);
  };
  // 裸 require:项目自带那份(node_modules\sharp),或启动前设过 NODE_PATH 的机器
  const tryDefault = () => attempt('default', () => {
    const entry = require.resolve('sharp');
    const m = require(entry);
    sharpLoadedFrom = entry;
    return m;
  });
  const cands = sharpCandidates();
  const hasManual = Boolean(cands.length && cands[0].src === 'manual');
  if (!hasManual) tryDefault();
  if (!sharpMod) {
    for (const c of cands) {
      try {
        fs.statSync(c.dir);
      } catch (_) {
        // 手工指错路,或环境变量写错,要能在报错里看出来(自动档不存在是正常情况,不啰嗦)
        if (c.src === 'manual' || c.src === 'env') tried.push(c.src + ':' + c.dir + '(不存在)');
        continue;
      }
      const label = c.src + ':' + c.dir;
      const hit = attempt(label, () => {
        const r = loadSharpFrom(c.dir);
        if (!isSharpLike(r.mod)) throw new Error('这里不是 sharp');
        sharpLoadedFrom = r.from;
        return r.mod;
      });
      if (hit) break;
    }
  }
  if (!sharpMod && hasManual) tryDefault();     // 手工那份没成,老路子兜底
  if (!sharpMod) {
    sharpError = '找不到 sharp(已试:' + tried.join(' ') + ')';
    log('sharp 不可用,图片缩略图走 PowerShell + System.Drawing:', sharpError);
    return;
  }
  try {
    // 托盘是**常驻进程**,访问的是几万个不同文件:默认的文件缓存(20 个句柄)只有负收益.
    // concurrency 是"每张图用几个线程",默认 = CPU 核数;GEN_CONCURRENCY(3) × 核数
    // 会瞬间把内存顶上去(一张 4000×3000 解码后几十 MB),所以固定成 2.
    sharpMod.cache({ memory: 50, files: 0, items: 100 });
    sharpMod.concurrency(2);
    sharpMod.simd(true);
    sharpVersions = sharpMod.versions;
    const f = sharpMod.format || {};
    const canIn = (id) => Boolean(f[id] && f[id].input && f[id].input.file);
    if (canIn('jpeg')) for (const e of ['jpg', 'jpeg', 'jpe', 'jfif']) SHARP_EXT.add(e);
    if (canIn('png')) SHARP_EXT.add('png');
    if (canIn('webp')) SHARP_EXT.add('webp');
    if (canIn('tiff')) { SHARP_EXT.add('tif'); SHARP_EXT.add('tiff'); }
    if (canIn('gif')) SHARP_EXT.add('gif');
    // 只认 .avif:.heif 的输入列表里没有 heic/heif(libvips 没编 HEVC 解码器)
    if (canIn('heif')) SHARP_EXT.add('avif');
    if (canIn('svg')) SHARP_EXT.add('svg');
    // 被顶掉的那一份:生效来源**不是**全局包管理器装的那份时,如果全局那份其实也能用就记下来
    // (镜像 ffmpegShadowed 的做法 -- "我明明全局装了 sharp,怎么没用上/是谁顶了它").
    // 全局的几张候选表都算(npm / pnpm / yarn),取优先级最高,且不是当前这一份的那个.
    // 最常见的两种:项目里自带了 node_modules\sharp,或刚在设置页里手工指了别的目录.
    sharpShadowed = '';
    sharpShadowedSrc = '';
    if (!GLOBAL_PKG_SRC.has(String(sharpSource).split(':')[0])) {
      for (const c of sharpCandidates()) {
        if (!GLOBAL_PKG_SRC.has(c.src)) continue;
        const entry = canLoadSharpFrom(c.dir);
        if (!entry) continue;
        // 解析出来就是现在这一份(手工档填的可能正是这个目录)就别报了 -- 报"已忽略它"纯属绕人
        if (sharpLoadedFrom && samePath(entry, sharpLoadedFrom)) continue;
        sharpShadowed = c.dir;
        sharpShadowedSrc = c.src;
        break;
      }
    }
    log(`sharp ${sharpVersions.sharp} (libvips ${sharpVersions.vips}) 可用,支持:`
      + [...SHARP_EXT].join('/') + ` [来源 ${sharpSource || 'default'}]`);
    if (sharpShadowed) {
      log(`注意:全局装的 sharp 里也有一份(${sharpShadowedSrc}:${sharpShadowed}),但按优先级用了上面那份(来源 ${sharpSource});`
        + '想换成它就在设置页的"封面图"里指定');
    }
  } catch (e) {
    // 自检失败也别把服务拖下水:退回 legacy(下面 SHARP_EXT 为空 = 全部走 PowerShell)
    sharpMod = null;
    sharpSource = '';
    sharpShadowed = '';
    sharpShadowedSrc = '';
    sharpError = (e && e.message) || String(e);
    log('sharp 初始化失败,退回 PowerShell + System.Drawing:', sharpError);
  }
}

/** 重新探测一次:设置页的"指定 / 恢复自动检测"改完路径立即生效,不用重启服务端.
 *  失败时**不保留**上一次那份 -- 用户手填的路径坏了,界面就该如实变成"没找到",
 *  而不是继续拿旧引擎假装成功(不然"为什么改了没反应"根本查不出来). */
function resetSharp() {
  sharpMod = null;
  sharpSource = '';
  sharpShadowed = '';
  sharpShadowedSrc = '';
  sharpLoadedFrom = '';
  sharpVersions = null;
  sharpError = '';
  SHARP_EXT.clear();
  detectSharp();
  return imageThumbsInfo();
}

detectSharp();   // 启动时探测一次(原来是 IIFE,现在得能被 resetSharp 复用)

/** 当前生效的图片缩略图引擎:'sharp' 或 'legacy'(auto 已解析成实际能用的那个) */
function imageEngine() {
  const want = process.env.LANSHELF_THUMB_ENGINE || getThumbCfg().imageEngine || 'auto';
  if (want === 'legacy' || !IMAGE_ENGINES.has(want)) return 'legacy';
  if (want === 'sharp' && !sharpMod) return 'legacy';   // 强制的引擎不在,照样得能出图
  return sharpMod ? 'sharp' : 'legacy';
}

/** 这个扩展名该走 sharp 还是 legacy(不确定的一律 legacy,反正 legacy 兜得住) */
function imageEngineFor(ext) {
  return (imageEngine() === 'sharp' && SHARP_EXT.has(ext)) ? 'sharp' : 'legacy';
}

/** 一次生成实际会用哪种输出格式.四道闸门,任何一道不过就是 jpg:
 *   1) 视频封面(ffmpeg)永远 jpg;
 *   2) 配置关掉了(thumbFormat=jpg)-> jpg;
 *   3) 这张图只能走 legacy(HEIC/BMP/ICO,或 sharp 没装)-> 那条路只有 JPEG;
 *   4) **这个请求不要 webp**(`?f=jpg`,或没写 ?f= 而 thumbs.json 设成了 jpg).
 *      这一条是为了老浏览器/老手机能正常看图 -- webp 全球覆盖约 97%
 *      (Safari/iOS 14+ 才算),剩下的给 jpg 就永远不会白图.
 *      ⚠ 从 2026-10-20 起它**不再看 Accept 头**(以前看,导致同一个 URL 因为请求头
 *      不同而多存一份 jpg,见 clientWantsWebp 里那段).
 * 缓存文件扩展名和响应头都按**这里算出来的实际格式**走,不按配置猜.
 */
function thumbFormatName(srcExt, kind, webpOk) {
  if (kind !== 'image') return 'jpg';
  const want = effectiveThumbFormat();
  if (want !== 'webp' || !webpOk) return 'jpg';
  return imageEngineFor(srcExt) === 'sharp' ? 'webp' : 'jpg';
}

/** 这次给的缩略图用不用 webp.**只看 URL 里的 ?f=,不看 Accept 头**.
 *  为什么不再看 Accept(2026-10-20):同一个 URL 只因为请求头不同就吐出两种字节,
 *  而响应里**没有** Vary: Accept -- 浏览器完全可能把 fetch 拿到的 jpg 当成这张图的
 *  唯一版本,之后 <img> 直接吃缓存,连 webp 都不去要.实测代价是每张图都在缓存里
 *  多存一份 jpg(当时图片桶 1142 份 jpg / 34.5MB,全是不带 webp 的 fetch 造出来的).
 *  现在格式由"配置决定(见 effectiveThumbFormat)+ URL 显式声明"两边说定:
 *    ?f=jpg   -> 必须给 JPEG(不认 webp 的老浏览器,前端 WEBP_OK 探测过就会带上)
 *    ?f=webp  -> 试 webp(出不来仍是 jpg,见 thumbFormatName)
 *    空       -> 按配置
 *  代价:自己拼 URL 访问且浏览器不认 webp 时,拿到的是看不懂的字节 -- 页面自己
 *  永远会带 ?f=,所以只有手输 URL / 第三方工具会碰到. */
function clientWantsWebp(req, u) {
  const q = String(u.searchParams.get('f') || '').toLowerCase();
  if (q === 'jpg' || q === 'jpeg') return false;
  if (q === 'webp') return true;
  return effectiveThumbFormat() === 'webp';
}

const MIME_BY_THUMB_FMT = { jpg: 'image/jpeg', webp: 'image/webp' };

/** 输出格式的**默认值(唯一一处)**:有 sharp 就是 webp(实测同观感下比 JPEG 小约 37%),
 *  没有 sharp 就是 jpg(legacy 只会 JPEG).显式设成 'jpg' 永远成立 --
 *  thumbFormatName() 那四道闸门会让老浏览器/legacy 自动退回 jpg. */
function defaultThumbFormat() {
  return sharpMod ? 'webp' : 'jpg';
}

/** 这次到底按哪种格式输出:用户显式选过(配置里非空)就用他的,没选过(空串)就现算默认值.
 *  **必须**用这个函数,不要直接读 getThumbCfg().thumbFormat -- 那个可能是空串(见 normalizeThumbCfg 的注释:
 *  默认值依赖 sharp 探没探到,而探测本身要先读配置,所以默认值不落盘,只在请求时算). */
function effectiveThumbFormat() {
  const v = getThumbCfg().thumbFormat;
  return THUMB_FORMATS.has(v) ? v : defaultThumbFormat();
}

/**
 * sharp 侧的缩略图,和 tools/thumb.ps1 的输出要求一一对应:
 *   autoOrient            = ps1 里读 EXIF 0x0112 的 switch(2..8);
 *                           顺序必须在 resize **之前**,否则竖拍照片会按未旋转的
 *                           原始宽高算缩放,出来的尺寸就是错的
 *   fit:'inside'          = Math.Min(Size/w, Size/h)
 *   withoutEnlargement    = ps1 里 `if ($scale -gt 1) { $scale = 1 }`(绝不放大)
 *   flatten('#THUMB_BG')  = ps1 里 Graphics.Clear($bgColor),透明图铺卡片底色;
 *                           sharp 的默认真的是**黑色**,不传就成了黑块
 *   jpeg(mozjpeg)         = 同质量下比 GDI+ 高质量双三次小 10~20%
 *   webp(quality)         = 同观感下再小 25~35%(只在 thumbs.json 里选 webp 时用)
 */
async function runSharpThumb(absIn, absOut, size, fmt) {
  let pipe = sharpMod(absIn)
    .autoOrient()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true, fastShrinkOnLoad: true })
    .flatten({ background: '#' + THUMB_BG });
  pipe = (fmt === 'webp')
    // smartSubsample 是 webp 侧的"4:2:0 优化";默认(不传)就是开着的,这里写清楚
    ? pipe.webp({ quality: THUMB_QUALITY, effort: 4 })
    : pipe.jpeg({ quality: THUMB_QUALITY, mozjpeg: true, chromaSubsampling: '4:2:0' });
  // 临时文件名是 `<sha1>.<fmt>.<pid>.<时间戳>.tmp`,sharp 认不出扩展名,所以走 Buffer
  // (顺带绕开"缓存目录只读就不能 toFile"的权限问题)
  const buf = await pipe.toBuffer();
  await fsp.writeFile(absOut, buf);
}

/**
 * 统一入口:按扩展名选引擎,sharp 单张失败就**立刻**退 PowerShell,不让这次请求失败.
 * 返回实际用的引擎名(日志 / 失败负缓存 / 排查都要用).
 *
 * sharp 这一侧套了一层超时护栏:它跑在**进程内**,不像 PowerShell/ffmpeg 那样有
 * runChild 的超时兜底.真卡住(坏图,libvips 内部死锁)会让这个 promise 永不 settle,
 * 三个 genActive 槽位被占满之后整个缩略图队列就再也不动了 -- 那是最难查的一类故障.
 */
const SHARP_TIMEOUT_MS = Number(process.env.SHARP_TIMEOUT_MS || 15000);
function withSharpTimeout(promise, label) {
  let timer = null;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`sharp 超过 ${Math.round(SHARP_TIMEOUT_MS / 1000)} 秒没结束(${label})`)), SHARP_TIMEOUT_MS);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, guard]).finally(() => { if (timer) clearTimeout(timer); });
}

async function runImageThumb(absIn, absOut, size, fmt, rel) {
  const ext = path.extname(absIn).slice(1).toLowerCase();
  if (sharpCapableExt(ext)) {
    sharpFailed = false;
    try {
      await withSharpTimeout(runSharpThumb(absIn, absOut, size, fmt), rel || absIn);
      return 'sharp';
    } catch (e) {
      // 这里**不往 thumbFailed 里记**:记了就是"D 盘这张怪 JPEG 十分钟没图".
      // 兜底失败了由 ensureThumb 统一记.
      sharpFailed = true;
      await fsp.rm(absOut, { force: true }).catch(() => {});
      log(`sharp 解不开,退 PowerShell:${rel || toRel(absIn)}(${e && e.message})`);
    }
  }
  if (!legacyThumbUsable()) {
    // 既没有 sharp 也没有 PowerShell:给一个能看懂的错,别让前端只看到"缩略图生成失败"
    throw Object.assign(new Error(
      `图片缩略图不可用:sharp ${sharpMod ? '可用但解不开这张' : '没装'},`
      + `且找不到 ${POWERSHELL} 或 ${THUMB_SCRIPT}`), { status: 500 });
  }
  await runPsThumb(absIn, absOut, size);
  return 'legacy';
}

/** 这个扩展名在当前配置下会不会先试 sharp(只做"要不要试"的预判,真失败照样退兜底) */
function sharpCapableExt(ext) {
  return imageEngine() === 'sharp' && SHARP_EXT.has(ext);
}

// 上一次生成里 sharp 是不是"试过但解不开"(只给失败日志用:好让日志说清是两条路都失败,
// 而不是"当前引擎失败"这种会把排查带偏的话).
let sharpFailed = false;

/** PowerShell 兜底还能不能用:可执行文件 + thumb.ps1 都得在(装到只读目录/被 GPO 禁掉时会没有) */
let legacyUsable = null;
function legacyThumbUsable() {
  if (legacyUsable !== null) return legacyUsable;
  let ok = false;
  try { ok = fs.statSync(THUMB_SCRIPT).isFile(); } catch (_) { ok = false; }
  if (ok) { try { execFileSync(POWERSHELL, ['-NoProfile', '-Command', 'exit 0'], { windowsHide: true, timeout: 10000, stdio: 'ignore' }); } catch (_) { ok = false; } }
  legacyUsable = ok;
  if (!ok) log(`PowerShell 兜底不可用:${POWERSHELL} / ${THUMB_SCRIPT}`);
  return ok;
}

/** 环境变了(手工改 ffmpeg / 换引擎设置)重新探一次 PowerShell 兜底 */
function resetLegacyUsable() { legacyUsable = null; }

/** 清掉"这个文件失败过"的记录.注意是**两张表一起清**:只清时间戳会留下对不上的原因 */
function clearThumbFailures() {
  thumbFailed.clear();
  thumbFailReason.clear();
}

/** 写一条缓存的旁路元数据(谁生成的).这是异步的,失败的,幂等的小文件:
 *  丢了只是"缓存命中时报的引擎不够准",绝不能让请求失败. */
function writeCacheMeta(out, info) {
  const rec = { ...info, at: Date.now() };
  metaCache.set(out, rec);
  // 已经有一处 FIFO 上限了(这里按插入顺序删最老).保持用 delete(最老) 而不是 evictOldest:
  // 这两个是同一个意思,但这行在热路径上,少一次函数调用.
  if (metaCache.size > META_CACHE_MAX) metaCache.delete(metaCache.keys().next().value);
  fsp.writeFile(`${out}.meta`, JSON.stringify(rec)).catch(() => {});
}

/** 这条缓存实际是谁生成的:
 *  内存 -> .meta 文件 -> (老缓存,没这个文件)按扩展名反推的兜底.
 *  以前只有第三步,所以"sharp 可用,但这张是 sharp 失败后由 PowerShell 生成的"会被报成 sharp. */
async function readCacheEngine(out, fallback) {
  const hit = metaCache.get(out);
  if (hit) return hit.engine || hit.attempted || fallback;
  try {
    const rec = JSON.parse(await fsp.readFile(`${out}.meta`, 'utf8'));
    // ⚠ 2026-10-17 修:以前这里 `fsp.stat(`${out}.meta`)` 之后拿 **源图片的 mtime**
    //   (rec.mtimeMs,writeCacheMeta 写进去的是源的)去比 **.meta 文件自己的 mtime** --
    //   两个量永不相等,于是磁盘上每条 .meta 都被判"作废":白读一次盘,而且报出来的永远是
    //   "预测"的引擎(与"engine = 这条缓存实际是谁生成的"的契约正好相反).
    //   校验落在**缓存文件本身**才说得通:它还在,非空,这条记录就还能用(缓存键里已经带了
    //   源 size/mtime/期望引擎,键相同就意味着身份相同,不需要再比时间戳).
    const cs = await fsp.stat(out);
    if (!rec || !cs.size) return fallback;
    metaCache.set(out, rec);
    return rec.engine || rec.attempted || fallback;     // **实际** 优先于 预测
  } catch (_) { /* 还没有这个文件 */ }
  return fallback;
}

/** 生成中的临时文件名:必须带**真实扩展名**(sharp/ffmpeg 靠它认格式,后面再 rename 成正式名) */
function cacheTmpName(key, fmt) {
  return `${key}.${fmt}.${process.pid}.${Date.now()}.tmp`;
}

/* ---------------- 关闭时精确清理本次进程留下的半成品 (2026-12-15 第 5 步) ----------------
   半成品命名规则 (现有代码): 
     缩略图  <40位hex>.<jpg|webp>.<pid>.<ts>.tmp            与 CACHE_TMP_RE 一致
     转封装  <40位hex>.mp4.<pid>.<ts>.tmp                   与 CACHE_PLAY_TMP_RE 一致 (out 是 40 位键)
     字幕    <stem>.<track>.<16位hex>.vtt.part / .in.ass / .part
   识别按**文件名里的 pid**: 只有 pid === process.pid 的才算本次进程; 别的 pid 是上一次
   进程 (或并发清理没跑完) 留下的, 不在这里动 -- 它们仍由启动全清 / 定时清理收走.
   这一条区别就是"精确"二字的全部: 下次启动 sweepCacheTmps({all:true}) 会一律清, 但关闭
   这一刻只清自己写过的.
   扫描范围: cacheDir() 整棵 (jpg/webp/video 分片 + play 分片 + subs), 深度不限但
   只匹配上面三种形状, 用户放在缓存目录里的其它文件不碰.
   在 beginShutdown 里, process.exit 之前调用; 用同步 fs (进程要退出了, async 来不及等).
   返回 { removed, freed, paths } (paths 供测试断言, 不进日志). */
const CLOSE_TMP_THUMB_RE = /^[0-9a-f]{40}\.(jpg|webp)\.(\d+)\.\d+\.tmp$/;
const CLOSE_TMP_PLAY_RE = /^[0-9a-f]{40}\.mp4\.(\d+)\.\d+\.tmp$/;
/* assToVtt 运行中的两个半成品 (in.ass / .part); 名字不带 pid, 用这个集合登记自己写的. */
const assTmpPaths = new Set();
function sweepOwnCacheTmps() {
  const me = String(process.pid);
  const root = cacheDir();
  let removed = 0, freed = 0;
  const paths = [];
  /* 字幕半成品名里不带 pid (<stem>.<track>.<hash>.vtt.part / .in.ass / .part), 靠 subJobs
     登记识别: subJobs 的 key 是 `${abs}|${track}`, 每个 value 补一个 tmp 路径, 写半成品前
     登记, finally 清掉. 关闭时只看 subJobs 里还在的那些路径, 别的进程写的不动. */
  const ownSubTmps = new Set();
  for (const rec of subJobs.values()) if (rec && rec.tmp) ownSubTmps.add(path.resolve(rec.tmp));
  for (const p of assTmpPaths) ownSubTmps.add(path.resolve(p));
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let items;
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      const full = path.join(dir, it.name);
      if (it.isDirectory()) { walk(full, depth + 1); continue; }
      if (!it.isFile()) continue;
      let mine = false;
      const m1 = CLOSE_TMP_THUMB_RE.exec(it.name);
      const m2 = CLOSE_TMP_PLAY_RE.exec(it.name);
      if (m1) mine = m1[2] === me;
      else if (m2) mine = m2[1] === me;
      else if (path.basename(dir) === 'subs') mine = ownSubTmps.has(full);
      if (!mine) continue;
      try {
        const sz = fs.statSync(full).size;
        fs.unlinkSync(full);
        removed++; freed += sz; paths.push(full);
      } catch { /* 删不掉就留给下次启动 */ }
    }
  };
  walk(root, 0);
  return { removed, freed, paths };
}

/** 缓存目录里的合法文件:内容键 -> 文件名.用来判断某个桶里有没有"落单"的旧视频缩略图
 *  ⚠ 2026-11-09 核实: 当前**没有调用点**. cleanOldThumbs 只按 mtime 过期清理,
 *  不识别"没有对应源文件"的落单缓存 -- 所以那种文件会一直留到过期为止.
 *  要启用就接进 cleanOldThumbs 的扫描循环里, 别以为它已经在跑. */
async function collectCacheKeys(root, media) {
  const keys = new Set();
  await eachCacheFile(path.join(root, cacheMedia(media)), (n) => CACHE_NAME_RE.test(n), (p, n) => {
    keys.add(n.replace(/\.(jpg|webp)$/, ''));
  });
  return keys;
}

/** 把某个桶里不在 keep 名单中的缓存 + 它们的 .meta 一起删掉(外层调用者负责清理空分片目录) */
async function purgeCacheBucket(root, media, keep) {
  const bucket = path.join(root, cacheMedia(media));
  let removed = 0, freed = 0;
  const gone = [];
  await eachCacheFile(bucket, (n) => CACHE_NAME_RE.test(n), async (p, n) => {
    const key = n.replace(/\.(jpg|webp)$/, '');
    if (keep.has(key)) return;
    let size = 0;
    try { size = (await fsp.stat(p)).size; } catch (_) { /* ignore */ }
    try { await fsp.rm(p, { force: true }); removed++; freed += size; } catch (_) { return; }
    gone.push(p);
  });
  for (const p of gone) {
    metaCache.delete(p);
    await fsp.rm(`${p}.meta`, { force: true }).catch(() => {});
  }
  // 反过来:没有缓存文件的孤儿 .meta 也一并收掉,免得它们越攒越多
  await eachCacheFile(bucket, (n) => CACHE_META_RE.test(n), async (p, n) => {
    const key = n.replace(/\.(jpg|webp)\.meta$/, '');
    if (keep.has(key)) return;
    try { await fsp.rm(p, { force: true }); } catch (_) { /* ignore */ }
  });
  await dropEmptyShards(root);
  return { removed, freed };
}

/** 视频缩略图取第几秒改了:只清**视频**缩略图,图片缩略图一张都不动.
 *  以前改秒数只是让缓存键多一个 s<秒>,旧的一整批留在磁盘上永远没人管 --
 *  它们既不会被命中(键不同),也不会被自动清理(刚生成的,mtime 很新).
 *  按类型分桶(见 THUMB_MEDIA)之后这件事才是可做的:目标桶整个重来,成本只有那几张视频封面. */
async function purgeVideoThumbs(reason) {
  const root = cacheDir();
  const r = await purgeCacheBucket(root, 'video', new Set());
  if (r.removed) { log(`视频缩略图缓存已清(${reason}):${r.removed} 个 / ${fmtBytes(r.freed)}`); invalidateCacheStat(); }
  return r;
}

/**
 * 图片缩略图引擎的现状:/api/config 和 /api/thumbcache 都要给出来,
 * 设置页"视频播放"和出问题时的第一眼排查全靠它.
 * 这里**不 require('sharp')**,只报已经加载好的那份,不会因为探测把服务拖慢.
 */
function imageThumbsInfo() {
  // thisBuild = 当前这份 sharp 构建实际能解的格式(按 sharp.format 实测出来的,不是猜的)
  const thisBuild = [...SHARP_EXT];
  const notThisBuild = [...IMG_EXT].map((e) => e.slice(1)).filter((e) => !SHARP_EXT.has(e)).sort();
  const lastFail = [...thumbFailReason.values()].sort((a, b) => b.at - a.at)[0] || null;
  return {
    engine: imageEngine(),                  // 实际生效:sharp / legacy
    configured: getThumbCfg().imageEngine,  // 配置里写的:auto / sharp / legacy
    env: process.env.LANSHELF_THUMB_ENGINE || '',
    sharpLoaded: Boolean(sharpMod),
    sharpVersion: sharpVersions ? sharpVersions.sharp : '',
    vipsVersion: sharpVersions ? sharpVersions.vips : '',
    sharpSource: sharpMod ? (sharpSource || 'default') : '',   // 从哪一档加载的(排查"到底是哪份 sharp"用)
    // 手工指定的那一档(thumbs.json 的 sharpPath;空 = 没指定)+ 现在生效的那份在磁盘上的位置
    sharpPath: getThumbCfg().sharpPath || '',
    sharpActive: sharpActivePath(),
    // 被当前来源顶掉的那一份(通常是全局装的那份);非空 = 设置页据此提醒
    sharpShadowed: sharpMod ? sharpShadowed : '',
    // 上面那份是"全局谁装的"(npm-global / pnpm-global / yarn-global):设置页据此写"全局 npm / pnpm 里那份"
    sharpShadowSrc: sharpMod ? sharpShadowedSrc : '',
    sharpError: sharpError || '',
    legacyUsable: legacyThumbUsable(),
    powerShell: POWERSHELL,
    script: THUMB_SCRIPT,
    thisBuild,
    // 这些扩展名 sharp 这边解不开,一定会落到 PowerShell 上(HEIC/HEIF/BMP/ICO 是常客)
    fallbackExt: notThisBuild,
    // 输出格式:配置 vs 实际可能(jpg 永远可能,webp 只有 sharp 那条路能出)
    format: effectiveThumbFormat(),
    webpPossible: Boolean(sharpMod),
    bg: '#' + THUMB_BG,
    // **最近一次真正生成**用的引擎(全局值,不是"这张图用的");单张的准确答案看响应头
    lastGenerated: lastGeneratedEngine,
    lastFail,
  };
}

/** 这次生效的"大图"阈值(MB).规则(和项目里所有可调项一致):
 *   1) 环境变量 THUMB_SOURCE_MAX_MB 设了就用它(>= 1 才算数);
 *   2) 否则用 thumbs.json 里的 maxSourceMB;
 *   3) 都没有就是默认 2MB.
 *  **每次现算,不缓存**:设置页里改完要立刻生效,缓存住就得重启服务了(这和
 *  imageEngine() 那种"探测结果缓存"是两回事 -- 这里读的只是一份小 json,有 mtime 检查). */
function thumbSourceMaxMB() {
  const env = Number(process.env.THUMB_SOURCE_MAX_MB);
  if (Number.isFinite(env) && env >= SOURCE_MAX_MB_MIN) {
    return Math.min(Math.round(env), SOURCE_MAX_MB_MAX);
  }
  return getThumbCfg().maxSourceMB;
}

/** 浏览图源的现状:/api/config(页面用它决定卡片取哪张图)和 /api/thumbcache(设置页下拉)
 *  都要给出来.默认 thumb = 一律用缩略图;auto = 只有超过 maxSourceMB 的大图才用. */
function thumbBrowseInfo() {
  const mb = thumbSourceMaxMB();
  return {
    source: getThumbCfg().browseSource,
    maxSourceMB: mb,
    maxSourceBytes: Math.round(mb * 1024 * 1024),
    // 阈值被环境变量接管时给出来:设置页那个数字框改了也只是"存进文件",生效值仍是环境变量的
    envLocked: Number.isFinite(Number(process.env.THUMB_SOURCE_MAX_MB)),
    // 列表格子小,一律用小图(不跟随上面的 original,否则"列表拉原图"这个浪费就回来了)
    listAlwaysThumb: true,
  };
}

function runFfmpegOnce(absIn, absOut, size, second) {
  // -f image2 必须写:输出文件名是 xxx.jpg.<pid>.<时间戳>.tmp,新版 ffmpeg 不肯
  // 从 .tmp 猜封装格式(会报 Unable to choose an output format).
  return runChild(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(second), '-i', absIn,
    '-frames:v', '1', '-vf', `scale=${size}:-2:force_original_aspect_ratio=decrease,format=yuvj420p`,
    '-q:v', '4', '-f', 'image2', absOut], 'ffmpeg');
}

async function thumbWritten(p) {
  try { return (await fsp.stat(p)).size > 0; } catch { return false; }
}

/**
 * 取第 second 秒的画面;视频比这个秒数还短时,退回到第一帧.
 * 注意:ffmpeg 对超出时长的 -ss 可能"正常退出但什么都不写",
 * 所以"退出码 0 但没产出文件"也要当成失败去重试.
 */
async function runFfmpegThumb(absIn, absOut, size, second) {
  const sec = clampInt(second, 0, 3600, DEFAULT_VIDEO_SECOND);
  if (sec > 0) {
    let failed = false;
    try { await runFfmpegOnce(absIn, absOut, size, sec); } catch { failed = true; }
    if (!failed && await thumbWritten(absOut)) return;
    await fsp.rm(absOut, { force: true }).catch(() => {});
  }
  await runFfmpegOnce(absIn, absOut, size, 0);
  if (!await thumbWritten(absOut)) throw new Error('ffmpeg 没有写出画面');
}

/**
 * 返回 { out, engine, format, fresh }:
 *   out     缓存文件路径
 *   engine  这条缓存**实际是谁生成的**.单张图的引擎在生成时就记进缓存旁边的 .meta 了
 *           (见 ensureThumb 里 kind === 'image' 那段),命中缓存时按它反查 --
 *           所以"sharp 可用,某张图 sharp 失败退了 PowerShell"的情况下,命中这条缓存
 *           报出来的仍然是 legacy,不是想当然的 sharp.
 *   format  **实际**的输出格式(sharp 回退时 webp 会变成 jpg)
 *   fresh   true = 这次真的做了活(用来只在生成时打日志)
 */
async function ensureThumb(rel, abs, kind, size, webpOk) {
  let st;
  try { st = await fsp.stat(abs); } catch { throw Object.assign(new Error('not found'), { status: 404 }); }
  if (!st.isFile()) throw Object.assign(new Error('not a file'), { status: 404 });

  const vsec = getThumbCfg().videoSecond;
  const srcExt = path.extname(abs).slice(1).toLowerCase();
  // **预测**的格式:用来定缓存键和文件名(视频/legacy/不认 webp 的浏览器都是 jpg).
  // 真身份以生成后的实际扩展名为准(见下面的 fmtActual 和 .meta 里的 engine).
  const fmtWant = thumbFormatName(srcExt, kind, webpOk);
  // 这张图**现在**会先试哪个引擎(sharp 没装 / 扩展名它解不了 -> legacy).
  // 它进缓存键:同一个文件在 sharp 和 legacy 下各存一份,换引擎不会拿旧图凑合.
  // 注意它只是"预测":sharp 单张失败会退 PowerShell,那时实际引擎是 legacy(记在 .meta 里).
  const engineWant = kind === 'image' ? imageEngineFor(srcExt) : (kind === 'video' ? 'ffmpeg' : '');
  const root = cacheDir();
  const mtimeMs = Math.round(st.mtimeMs);
  // 键 = 这个文件的**内容身份**:文件大小 + 修改时间(+ 这次要的缩略图参数),不含路径.
  // v6 -> v7:键里不再放绝对路径.老键放的是"规范化后的绝对路径",看着稳,实际上把
  //   "同一张图换个文件夹名 / 搬个盘"当成了另一个文件 -- 用户整理一次目录,整个文件夹的缩略图
  //   全部重做一遍(实测:把"图片"和"影视"两个共享文件夹改名之后,两边的缩略图都白做了一次).
  //   跨盘搬家(复制 + 删)会换 ino,所以身份**不能**用 ino;大小 + mtime(复制/移动都原样保留)才扛得住.
  //   代价:大小和 mtime 完全相同,内容却不同的两个文件会共用一条缓存 -- 对个人媒体库可以忽略.
  const keyOf = (f, eng) => crypto.createHash('sha1')
    .update(`c|${st.size}|${mtimeMs}|${size}|${THUMB_QUALITY}|b${THUMB_BG}|e${eng}|f${f}|v7${kind === 'video' ? `|s${vsec}` : ''}`)
    .digest('hex');
  // 一个"槽位" = 键 + 想要的格式 + 引擎
  const mkSlot = (f, eng) => ({ key: keyOf(f, eng), fmt: f, eng });

  // 按优先级找已经存在的缓存.顺序的用意:
  //   1) 本轮引擎 + 想要的格式:完全命中,什么都不用做;
  //   2) 另一个引擎 + 想要的格式:换过引擎也照样复用(--> 缓存键里的引擎不同);
  //   3) jpg,只是**最后的兜底**(而且只在别的桶都空的时候才轮到它).
  // 第 3 条为什么必须排最后:同一张图在 jpg 和 webp 两种配置下**缓存键是一样的**
  //  (键里有格式,而"这张图能出 webp 吗"是全局配置决定的).所以 jpg 那份随时可能已经存在,
  //  要是让它排在"另一个引擎的 webp"前面,用户把输出格式切回 webp 之后拿到的还是旧的 jpg --
  //  配置像没生效一样.宁可重新生成一次 webp.
  // jpg 兜底真正要解决的场景只有一个:显式要 JPEG(?f=jpg,不认 webp 的老浏览器),而手上只有 webp 那份.
  // 另注:sharp 单张失败退了 PowerShell 时,写出来的缓存键仍是**预测引擎**(sharp)那个,
  // 所以第 1 步就能命中,报出来的引擎由 .meta 决定(见 readCacheEngine).
  let slot = mkSlot(fmtWant, engineWant);
  const slots = [slot];
  if (kind === 'video') {
    slots.push(slot);                                   // 视频只有一种(也许刚被清了)
  } else {
    const other = engineWant === 'sharp' ? 'legacy' : 'sharp';
    slots.push(mkSlot(fmtWant, other));
    if (fmtWant === 'jpg') slots.push(mkSlot('jpg', other));
    else slots.push(mkSlot('jpg', engineWant));
  }
  let found = null;
  for (const s of slots) {
    found = await findCachedThumb(root, kind, s);
    if (found) { slot = s; break; }
  }

  if (found) {
    // 记下"最近被访问"供自动清理判断:一小时内重复命中不重复写盘
    if (Date.now() - found.st.mtimeMs > 3600 * 1000) {
      const now = new Date();
      fsp.utimes(found.out, now, now).catch(() => {});
    }
    // 这条缓存到底是谁生成的:优先问 .meta(生成时写下的真身),没有(老缓存)才按扩展名推.
    // requested 是"这张图本来会走哪条路".命中另一个引擎/另一种格式的缓存时,
    // engine/format 是那份缓存的事实,requested 是本次的意图 -- 两者都给出去,
    // 排查"这张图到底走的哪条路"才不会又被带偏(见 findCachedThumb 的说明).
    const engine = await readCacheEngine(found.out, slot.eng || engineWant);
    lastGeneratedEngine = engine;
    return {
      out: found.out, engine, requested: engineWant,
      format: path.extname(found.out).slice(1), fresh: false,
    };
  }

  // 生成/读取用的键都用**预测**的那一对(引擎 + 格式),它由全局配置和这个文件的扩展名决定,
  // 同一个文件在同一套配置下永远算出同一个键 -- 不会因为某个浏览器不认 webp 就多发一份活.
  const genKey = keyOf(fmtWant, engineWant);
  const inKey = kind === 'video' ? `${genKey}|s${vsec}` : genKey;
  const existing = inFlight.get(inKey);
  if (existing) return existing;

  const task = withGenSlot(async () => {
    const out = cacheFilePath(root, kind, genKey, fmtWant);
    const shard = path.dirname(out);
    await fsp.mkdir(shard, { recursive: true });
    const tmp = path.join(shard, cacheTmpName(genKey, fmtWant));
    let engine = engineWant;
    try {
      if (kind === 'image') {
        const t0 = Date.now();
        // 引擎在 runImageThumb 内部挑(sharp 不行就退 PowerShell),这里只负责记下来
        engine = await runImageThumb(abs, tmp, size, fmtWant, rel);
        const ts0 = await fsp.stat(tmp);
        lastGeneratedEngine = engine;
        // 一行一条:换引擎之后"这张图为什么变慢了"要能直接查出来.
        // 方括号里写的是**实际**引擎和**实际**格式(sharp 退回兜底时这里会是 legacy/jpg).
        log(`thumb[${engine}/${fmtWant}] ${size}px ${Date.now() - t0}ms ${ts0.size}B ${rel}`);
      } else if (kind === 'video') {
        if (!ffmpegPath()) throw Object.assign(new Error('video thumbnails need ffmpeg'), { status: 501 });
        await runFfmpegThumb(abs, tmp, size, vsec);
        engine = 'ffmpeg';
        lastGeneratedEngine = engine;
      } else {
        throw Object.assign(new Error('unsupported kind'), { status: 415 });
      }
      const ts = await fsp.stat(tmp);
      if (!ts.size) throw new Error('empty thumbnail');
      // **实际**格式:Pipeline 回退到 PowerShell 时,哪怕预测的是 webp,写出来的也是 JPEG
      const fmtActual = (kind === 'image' && engine !== 'sharp') ? 'jpg' : fmtWant;
      let final = path.join(shard, `${genKey}.${fmtActual}`);
      if (fmtActual !== fmtWant) {
        // 格式变了 = 落进另一个桶(webp -> jpg),那个分片目录还不一定存在
        final = cacheFilePath(root, kind, genKey, fmtActual);
        await fsp.mkdir(path.dirname(final), { recursive: true });
      }
      await fsp.rename(tmp, final);
      // 把**实际**引擎写进旁路元数据:这是"缓存命中时 X-Thumb-Engine 报得准"的唯一依据
      writeCacheMeta(final, {
        v: 1, engine, attempted: engineWant, format: fmtActual,
        size, mtimeMs, at: Date.now(),
      });
      return { out: final, engine, requested: engineWant, format: fmtActual, fresh: true };
    } catch (e) {
      await fsp.rm(tmp, { force: true }).catch(() => {});
      throw e;
    }
  }).finally(() => inFlight.delete(inKey));

  inFlight.set(inKey, task);
  return task;
}

// ------------------------------------------------ 播放用转封装(.ts/.mkv/...)
// 浏览器只认 MP4/WebM 这类容器:.ts(MPEG-TS),.mkv,.avi,.wmv 直接喂给
// <video> 会报 DEMUXER_ERROR_COULD_NOT_OPEN.这里的办法是让 ffmpeg 把音视频
// **原样搬**(-c copy)进 MP4,几秒钟就完事,不重编码,转好的文件放在缓存里,
// 之后就能像普通 MP4 一样拖动进度(Range 请求).
// 源文件本身是浏览器能播的容器时,前端根本不会走到这里.

const PLAY_CACHE_SUB = 'play';
/* 转封装缓存上限的环境变量已在文件上方声明(见 CAP_MODES 那段, 那里写了为什么提前).
   这里只留 trimPlayCache 的实现. */

/** 转封装缓存的清理**计划**: 只算, 不删一个文件 (2026-12-13).
 *
 *  为什么要拆成"算"与"删"两段: 准入拒绝(作用 B)要在**提交任务之前**回答
 *  "这部片装得下吗". 那时绝不能删任何东西 -- 先删了才发现还是不够, 用户既没看成
 *  片又丢了缓存. 原来 trimPlayCache 把两件事写在一个函数里, 只有"先删后判"一种用法.
 *
 *  返回:
 *    need      还差多少字节(0 = 已经放得下)
 *    freeable  候选里**能删出来**的字节数(去掉 5 分钟保护内的)
 *    victims   按 mtime 从旧到新排好的删除顺序, 每项 { p, size, mtime }
 *    over      need > freeable 时为 true: 删光候选也腾不出这么多
 *    blocked   因为"刚被碰过 5 分钟以内"被排除的文件数(调用方据此解释为什么腾不出来)
 *
 *  ⚠ 上限只有一个来源: PLAY_CACHE_MAX. effectiveCapLimit() 在它 > 0 时直接返回它,
 *    所以两者不冲突 -- 不要在这里再算一遍 capCeil/capRatio, 那会造出第二个上限.
 *  ⚠ PLAY_CACHE_MAX 为 0 = 不限制: need 恒 0, victims 恒空, 调用方什么都不做. */
async function planTrim(root, needBytes) {
  const empty = { need: 0, freeable: 0, victims: [], over: false, blocked: 0, total: 0, limit: null };
  if (!PLAY_CACHE_MAX || PLAY_CACHE_MAX <= 0) return empty;      // 不限制
  const files = [];
  await eachCacheFile(root, (n) => CACHE_PLAY_RE.test(n), async (p) => {
    try { const st = await fsp.stat(p); files.push({ p, size: st.size, mtime: st.mtimeMs }); } catch { /* ignore */ }
  });
  const total = files.reduce((s, f) => s + f.size, 0);
  const need = Math.max(0, total + (needBytes || 0) - PLAY_CACHE_MAX);
  if (!need) return { ...empty, total, limit: PLAY_CACHE_MAX };
  files.sort((a, b) => a.mtime - b.mtime);                       // 最旧的先删
  const now = Date.now();
  const victims = [];
  let freeable = 0, blocked = 0;
  for (const f of files) {
    /* 刚被碰过 5 分钟以内的不当候选: 大概率是"正在播/刚播过"的那一份
       (播放路径每次取地址都会刷 mtime, 见 touchPlayCache 那段). */
    if (now - f.mtime < 5 * 60 * 1000) { blocked++; continue; }
    victims.push(f);
    freeable += f.size;
  }
  return { need, freeable, victims, over: need > freeable, blocked, total, limit: PLAY_CACHE_MAX };
}

/** 执行一份清理计划. 返回真正删掉的个数与字节数.
 *  与 planTrim 分开的原因见它上面那段: 准入拒绝要"只算不删".
 *  ⚠ 删不掉的文件(被占着/权限)跳过并计数, 不当作失败 -- 一个删不掉不该让整趟停住. */
async function applyTrim(plan) {
  if (!plan || !plan.victims || !plan.victims.length) {
    return { removed: 0, freed: 0, skipped: plan ? plan.blocked : 0 };
  }
  let removed = 0, freed = 0, skipped = 0;
  let left = plan.need;
  for (const f of plan.victims) {
    if (left <= 0) break;                                        // 够了就停, 不多删
    try {
      await fsp.rm(f.p, { force: true });
      left -= f.size; removed++; freed += f.size;
    } catch (_) { skipped++; }                                   // 删不掉(被占着/权限):说清楚, 别静默
  }
  return { removed, freed, skipped: skipped + plan.blocked };
}

/** 准入判据: 这个任务现在能起吗(作用 B, 2026-12-13).
 *
 *  与作用 A 的分工(两条机制, 不要混):
 *    作用 A 超限提示   playBytes > capLimit -> 面板挂橙三角 + 一行 .sp-warn.
 *                      不删任何文件, 不拦任何任务. 是**事后陈述**.
 *    作用 B 准入拒绝   needBytes 装不下 -> 拒绝起任务. 是**事前算术**.
 *  所以本函数**只算不删**: 调 planTrim, 一个文件都不碰.
 *
 *  两个约束, 性质不同, 不能合成一个 min:
 *    策略约束   playBytes + needBytes <= capLimit      (capLimit 由 effectiveCapLimit 给)
 *    物理约束   needBytes <= freeBytes - margin        (freeBytes 是 statfs 现读的)
 *  取严.
 *
 *  为什么策略约束单独不够: capLimit 有个 8 GB 地板(CAP_FLOOR_GB). 盘只剩 5 GB 时
 *  max(8 GB, 3 GB) = 8 GB, 按策略判会放行 6 GB 的任务, 写到一半 ENOSPC.
 *  那时的结果比干净拒绝差得多: 任务起了, 缓存已被 trimPlayCache 删过一部分,
 *  产物是半截文件, 用户看到的是"转码失败"而不是"装不下".
 *
 *  为什么物理约束单独不够: 只看剩余空间, capLimit 就形同虚设. 任务成功, 缓存涨到
 *  超过上限, 作用 A 的橙三角立刻亮起来 -- 系统先说"可以"再说"你超限了", 用户没法
 *  理解这两个信号为什么矛盾.
 *
 *  返回 { ok, needBytes, capLimit, freeBytes, margin, reason }:
 *    ok        true = 放行
 *    reason    拒绝原因, 三值之一:
 *                'cap'     策略约束不够(即使清空缓存也不够, 或清了才够但没清)
 *                'disk'    物理约束不够
 *                'trim'    策略上清了缓存就够 -- 调用方决定要不要清
 *              放行时为空串.
 *
 *  ⚠ capLimit 为 null(不限模式)时策略约束整条跳过, 只剩物理约束.
 *  ⚠ freeBytes 取不到(statfs 不可用)时物理约束整条跳过: 不能当 0 算,
 *    那会让每次提交都被拒(比"不设上限"危险得多, 与 effectiveCapLimit 里
 *    那段"statfs 取不到退回最大值"是同一条理由). */
async function admitPlay(root, needBytes, plan) {
  const need = Math.max(0, Number(needBytes) || 0);
  const capLimit = effectiveCapLimit();
  const freeBytes = cacheFreeBytes();
  /* 边距: 转封装要写临时文件, 同盘还有别的进程. 不能留 0 --
     留 0 时"刚好装下"会在写到最后一个字节时 ENOSPC. */
  const margin = Math.max(512 * 1024 * 1024, Math.round(need * 0.1));
  const out = { ok: true, needBytes: need, capLimit, freeBytes, margin, reason: '', total: 0 };

  // 物理约束先判: 它不需要读缓存桶, 拒得最快
  if (freeBytes !== null && need + margin > freeBytes) {
    /* ★ disk 这一条也要给 total(2026-12-14): 拒绝卡第三行是"当前占用",
       两个 reason 都要有数. 这里本来为了快不读桶, 但拒绝路径本来就慢一次
       (它要读缓存目录才能算 need), 多这一次读与 cap 那条同价.
       ⚠ 读失败就当 0, 不让它把拒绝变成错误: 用户要知道的是"装不下",
         不是"统计缓存时出了点问题". */
    let total = 0;
    try { total = (await planTrim(root, 0)).total; } catch { /* 读不到就当 0 */ }
    return { ...out, ok: false, reason: 'disk', total };
  }
  if (capLimit === null) return out;              // 不限模式: 策略约束不存在

  const p = plan || await planTrim(root, need);
  // 策略约束: 当前占用 + 这次要写的, 是否超过上限
  if (p.total + need <= capLimit) return { ...out, total: p.total };     // 直接放行, 不用清
  /* 超了. 分两种情况:
       清得出来 -> 'trim', 调用方可以清了再起(这是 convertPlayable 现在做的事)
       清不出来 -> 'cap',  拒绝, 而且要说清"删光缓存也不够" */
  if (p.need <= p.freeable) return { ...out, ok: false, reason: 'trim', total: p.total };
  return { ...out, ok: false, reason: 'cap', total: p.total };
}

/** 转封装缓存超过上限就把最久没用过的删掉(都是可再生文件,删了下次播放再转).
 *  PLAY_CACHE_MAX 为 0 时直接返回 -- 不限制就什么都不删.
 *  这个组合形态留给"转封装起跑前腾地方"那一处调用点(convertPlayable);
 *  需要"只算不删"的地方(准入拒绝)用 planTrim. */
/* ==== 播放用转封装 ==== */
async function trimPlayCache(root, needBytes) {
  const plan = await planTrim(root, needBytes);
  if (!plan.need) return 0;
  const r = await applyTrim(plan);
  if (r.removed || r.skipped) {
    log(`转封装缓存超上限(${fmtBytes(plan.limit)}):删了 ${r.removed} 个`
      + `${r.skipped ? `, ${r.skipped} 个删不掉(正被占用或刚播过)` : ''}`);
    invalidateCacheStat();
  }
  // 说不出来就会变成"我明明设了上限, 磁盘却一直涨":单片比上限还大时这是必然的
  if (plan.over) {
    log(`⚠ 转封装缓存仍有 ${fmtBytes(plan.total + needBytes - r.freed)}(上限 ${fmtBytes(plan.limit)}):`
      + '多半是单片体积就超过上限(这种片删光别的也腾不出来),可以调大 PLAY_CACHE_MAX');
  }
  return r.removed;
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

/* ------------------------------------------------ 转封装进度(前端那句百分比)
   为什么要这套:转一部 5.63 GB 的 TrueHD 片子要好几分钟,前端以前只有一个转圈 + "已等 N 秒".
   ffmpeg 自带 `-progress pipe:2`,按 key=value 吐 out_time_us / speed / progress,
   但**百分比得有总时长才除得出来** -- MP4 家族和 TS 服务端探针本来就给 durationSec,
   MKV/AVI/WMV 只有编码没有时长(见 mkvTracks),所以这里补一个 ffprobe 探针.
   时长问不到就 pct = null:前端退回"已等 N 秒",宁可不说,也不给一个假的百分比. */

/* ffprobe.exe 的解析缓存.为什么要它:/api/probe 每次都要问一次 ffprobe,而
   ffprobePath() 内部对候选路径逐个 statSync,退到 which('ffprobe') 时更会
   spawn 一次 `where` 并**同步等它退出** -- 这是每次请求都要付的固定开销,
   比下面那次 statSync 贵得多.按时间窗缓存(而不是像 ffmpegChecked 那样一次定死):
   ffprobe 是进程外的东西,以后装/卸了不该逼人重启服务(和 ffmpegPath 的"惰性
   解析"同一个理由).命中的是"解析结果",包括"没有" -- 没装时同样别反复 spawn. */
const FFPROBE_RECHECK_MS = 15000;
let ffprobeResolved = null;
let ffprobeCheckedAt = 0;

/** ffprobe.exe 一般和 ffmpeg.exe 同目录(WinGet / 项目自带都是这样),没有就退到 PATH */
function ffprobePath(ff) {
  const now = Date.now();
  if (ffprobeCheckedAt && now - ffprobeCheckedAt < FFPROBE_RECHECK_MS) return ffprobeResolved;
  ffprobeCheckedAt = now;
  ffprobeResolved = null;
  if (ff) {
    const dir = path.dirname(ff);
    for (const n of ['ffprobe.exe', 'ffprobe']) {
      const p = path.join(dir, n);
      try { if (fs.statSync(p).isFile()) { ffprobeResolved = p; return p; } } catch (_) { /* 试下一个 */ }
    }
  }
  ffprobeResolved = which('ffprobe');
  return ffprobeResolved;
}

/* 三档里"没找到 ffprobe"的短期记忆:/api/probe 只负责问,**没问到时怎么处置
   交给调用方**(响应里如实回 width/height = 0 和 durationSec = null,前端那两行
   该 N/A 就 N/A) -- 探针本身不伪造值.这里只挡住"同一个文件在一次没结果之后的
   几十秒里不停重问":probeDurationSec 每问一次都要重新 probeFile() + 解析
   ffprobe 路径,压缩包/别的容器(probeTs 给不出时长的那种)在没装 ffprobe 的
   机器上正好全落在这一支.60 秒后重试:装了 ffprobe 的人最多等一分钟就自动好,
   而这期间不再白 spawn. */
const PROBE_RETRY_MS = 60000;
const probeMiss = new Map();
function probeMissRecently(key) {
  const t = Date.now();
  if (probeMiss.size > 500) {
    // 先按时间窗口淘汰(过期的本来就不该再拦人),这一步通常就够了
    for (const [k, v] of probeMiss) if (t - v >= PROBE_RETRY_MS) probeMiss.delete(k);
    // 兜底:全都在冷却窗口内(一批文件同时失败)时按**时间戳**删最老的,
    // ⚠ 不能 clear():整表清空等于所有键立刻可重试,下一波请求会再 spawn 一大批 ffprobe;
    //   也不能用 evictOldest 那种纯 FIFO -- 它的"最老"是按插入顺序,而冷却窗口看的是时间戳.
    if (probeMiss.size > 2000) {
      const byAge = [...probeMiss.entries()].sort((a, b) => a[1] - b[1]);
      for (let i = 0; i < byAge.length - 500; i++) probeMiss.delete(byAge[i][0]);
    }
  }
  const at = probeMiss.get(key);
  return at !== undefined && t - at < PROBE_RETRY_MS;
}
function noteProbeMiss(key) {
  probeMiss.set(key, Date.now());
}

/** Map 满了淘汰最老的一条(FIFO),不整表清空.
 *  这些表的键都带"绝对路径|size|mtime":整表 clear() 会把**并发请求正在用**的那条
 *  也一起丢掉 -- 下一句就要读它的调用方只能再解析一遍(实测就是 outPlayable 跟着
 *  mp4Tracks 一起被清,得重读一遍 moov).按插入顺序淘汰只丢最老的,代价可控.
 *  ⚠ 只给"纯缓存"用:probeMiss(按时间窗口的冷却)和 authFails(按 IP 的退避状态)
 *  都不能换成 FIFO -- 那会把还在生效窗口内的条目删掉. */
function evictOldest(map, n) {
  while (map.size > n) map.delete(map.keys().next().value);
}

const durCache = new Map();    // 路径+大小+mtime -> 秒(0 = 没问出来,不再重问)
async function probeDurationSec(ff, abs, st) {
  const ext = path.extname(abs).toLowerCase();
  // ⚠ Matroska / AVI / WMV(ASF) / FLV 也走这条"容器里就有时长"的近路(见上面那几个读头的函数):
  //   以前它们只能落到 ffprobe 兜底 -- 没装 ffprobe 的机器上这些片子就永远没有时长
  //   (时长角标与进度百分比一起没).
  if (MP4_FAMILY.has(ext) || ext === '.ts' || ext === '.m2ts' || ext === '.mts'
      || ext === '.mkv' || ext === '.webm' || ext === '.mka'
      || ext === '.avi' || ext === '.wmv' || ext === '.asf' || ext === '.flv') {
    try { const d = probeFile(abs, st).durationSec; if (d > 0) return d; } catch (_) { /* 探针没结果就走 ffprobe */ }
  }
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  if (durCache.has(key)) return durCache.get(key);
  // 刚试过,而且是因为"这台机器上根本没有 ffprobe"才没结果:这段时间里别再试一遍
  // (试一次 = 重新 probeFile() + 解析 ffprobe 路径,都是白干).装了 ffprobe 的人
  // 最多等 PROBE_RETRY_MS 就自动恢复,不必重启服务.
  if (probeMissRecently(key)) return 0;
  let sec = 0;
  let probed = false;              // "这次 ffprobe 到底跑成了没有" -- 决定 0 要不要长期缓存
  let terminal = false;            // 跑成了但解析不出时长:这类文件永远不会变好,永久缓存 0
  const fp = ffprobePath(ff);
  if (fp) {
    try {
      const out = await runChild(fp,
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', abs],
        'ffprobe', 20000, { out: true });
      probed = true;
      const v = Number(String(out).trim().split(/\s+/)[0]);
      if (Number.isFinite(v) && v > 0 && v < 7 * 24 * 3600) sec = v;
      else terminal = true;
    } catch (e) { log('ffprobe 取时长失败(这次转封装就不显示百分比):', e.message); }
  } else {
    noteProbeMiss(key);
  }
  // 只有"探针真的跑成了"才把结果记进长期缓存(durCache):
  //   - sec > 0:正常值,长期缓存.
  //   - sec === 0(probed && terminal):ffprobe 说得出话,但这份容器里就是没有可解析的
  //     duration.这类文件不会因为等一分钟就变好,长期缓存 0 免得每分钟重问一次.
  //   - 探针**没跑成**(fp 为 null / 超时 / spawn 失败):**不写 durCache**,让它走
  //     probeMiss 的 60 秒冷却.以前这里无条件写 0,而 durCache.has() 又排在
  //     probeMissRecently() 之前 -- 于是"一次超时就等于这部片永远没有百分比",
  //     同时那套 60 秒冷却在时长这条路上从来没被走到过(死代码).
  if (probed) {
    if (durCache.size > 500) evictOldest(durCache, 500);
    durCache.set(key, sec);
  }
  return sec;
}

/* 视频宽高的 ffprobe 探测(带缓存,和 probeDurationSec 一个路数).
   只在"容器里读不出来"时才走(TS / AVI / WMV,或 MKV 的像素尺寸落在文件头 8MB 之外).
   缓存键一致:路径 + 大小 + mtime,任何一个变了就是另一个文件.

   缓存策略:
     - ffprobe 在(找到 exe):缓存结果(包括 null = 读不出来,别每次 200ms 重试)
     - ffprobe 不在:**不写缓存** -- 装了 ffprobe 后应该尽快生效,不需要重启服务
       (probeDurationSec 那个 durCache 是"无条件缓存 0",这里不照抄) */
const videoDimsCache = new Map();
async function probeVideoDims(ff, abs, st) {
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  if (videoDimsCache.has(key)) return videoDimsCache.get(key);
  if (probeMissRecently(key)) return null;
  const fp = ffprobePath(ff);
  let result = null;
  let probed = false;              // 同 probeDurationSec:"探针跑成了没有"决定要不要写缓存
  if (fp) {
    try {
      // -of json 比 csv=p=0 稳:某些 n4.x 构建在没有视频轨时会吐空行,
      // 靠 Number('') === 0 不炸属于巧合,不是约定.
      const out = await runChild(fp, [
        '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'json', abs,
      ], 'ffprobe(尺寸)', 20000, { out: true });
      probed = true;
      const j = JSON.parse(String(out).trim() || '{}');
      const s = j && j.streams && j.streams[0];
      if (s && Number.isFinite(s.width) && Number.isFinite(s.height)
          && s.width > 0 && s.height > 0) {
        result = { width: Math.round(s.width), height: Math.round(s.height) };
      }
    } catch (e) { log('ffprobe 取分辨率失败(不影响浏览):', e.message); }
  } else {
    noteProbeMiss(key);
  }
  // 和 durationSec 同一条规矩:探针**跑成了**才缓存(包括 null = 这份文件没有可解析的
  // 视频轨,别每次 200ms 重试一次);没跑成(没装 ffprobe / 超时)留给 60 秒冷却.
  if (probed) {
    if (videoDimsCache.size > 500) evictOldest(videoDimsCache, 500);
    videoDimsCache.set(key, result);
  }
  return result;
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

/** 删一个**可能还被 ffmpeg 占着**的文件(收尾/换档时用).
 *  Windows 上"进程刚被 kill"与"文件句柄真的释放"之间有一个窗口,此时 unlink 会 EBUSY/EPERM.
 *  以前这里是一次 `fsp.rm(...).catch(() => {})`:删失败就永远没人再删 --
 *  实测取消一部 720p 转码后, play 桶里留下一份 524KB 的 .tmp, 8 秒后体积都不变
 *  (ffmpeg 早死了), 而它既不算统计也不在任何清理路径里.所以改成重试几次. */
async function rmRetry(p, tries = 6, delayMs = 200) {
  for (let i = 0; i < tries; i++) {
    try { await fsp.rm(p, { force: true }); return true; } catch (_) { /* 句柄还没放 */ }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  try { await fsp.rm(p, { force: true }); return true; } catch (_) { return false; }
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
  await fsp.mkdir(shard, { recursive: true });
  // 先按上限腾地方:转出来的 MP4 跟源文件差不多大,别把磁盘吃光(不限制时这步直接返回)
  try { await trimPlayCache(path.join(cacheDir(), PLAY_CACHE_SUB), st.size); } catch { /* ignore */ }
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
    // 用不上的那档顺手摘掉:留着只会白写一遍临时文件再失败.
    // ⚠ 用 splice 找 x264:不能用 tries.pop() -- 后面还会往表里插硬件那档,
    //   pop 摘掉的可能就不是"第 3 档"了(表一变就是静默错档).
    const xi = tries.findIndex((t) => t.x264);
    if (xi >= 0) tries.splice(xi, 1);
    if (needEncode && xcoder === 'auto') {
      log(`注意:${ff} 没有 libx264,这部片要重编码,先试硬件编码器`);
    } else {
      log(`注意:${ff} 没有 libx264 编码器,已去掉"ffmpeg(转码)"这一档`);
    }
  }

  // 硬件编码那一档:只在"这部片真的要重编码"时才有意义,而且**必须对这段输入预检**(见 hwEncoderPreflight):
  //   - 卡/驱动能编,不代表能吃这段输入的像素格式或分辨率,只有真跑一帧才知道.
  //   - 预检失败就静默回落软件(除非用户把档位钉死在 hardware).
  //   - 预检结论按(编码器 + 输入编码 + 像素格式 + 分辨率档)缓存,同一族文件只花一帧的代价.
  // ⚠ 只在 needEncode 时插:给"只换音轨"的片子白跑一帧探测没有任何意义.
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
          log(`${path.basename(abs)}:硬件编码预检通过(${he.label})${he.hw ? `,解码也走 -hwaccel ${he.hw}` : ''},优先用它重编码`);
          break;
        }
      }
    }
  }
  // 档位名给进度条用(见 getter):tries 被换过/摘过之后,下标与名字可能对不上,
  // 一律以这一份为准(替换掉旧的写死 3 元素常量).
  const tierStages = tries.map((t) => t.stage);
  if (!tries.length) throw new Error('这部片没有可用的转档(ffmpeg 缺少重编码所需的编码器)');
  try {
    let ok = false;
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
      // 记一条"转好了":页面下次打开时补一条 toast(用户要求:页面关着时转好的也要说一声)
      notePlayDone(abs, tier, t.stage, okSize);
      const spd = parseFloat(lastSpeed) || 0;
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
      // 满了按 FIFO 淘汰(以前整表清):清空期间 playStatus 会对已经转好的片回不出 lossy,
      // 前端那颗"用播放器打开"按钮就少一条判据.
      if (playLoss.size > 200) evictOldest(playLoss, 200);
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
    await fsp.rename(tmp, out);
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

  // 音轨清单(权威口径见 probeAudioInfo):起跑前算一次, 交给 convertPlayable 决定 -map 与档位
  const audios = await probeAudioInfo(abs, st);
  // 每个任务一个"当前子进程"的槽:换档时旧的会被覆盖,取消时杀的一定是**正在跑的那个**
  const token = { cancelled: '', abort: null };
  playAbort.set(key, token);
  const task = withPlaySlot(() => convertPlayable(ff, abs, st, t.shard, t.out, (p) => playProg.set(t.key, p), token, audioIdx, audios, force), t.key)
    .finally(() => {
      inFlight.delete(t.key);
      playProg.delete(t.key);
      if (playAbort.get(key) === token) playAbort.delete(key);
    });
  inFlight.set(t.key, task);
  return task;
}

/**
 * 转封装进度:给前端轮询用,**立刻返回**,需要的话顺手在后台开始转.
 * 为什么要这个:以前前端直接把 video.src 指到 /api/play,请求会一直挂着等
 * ffmpeg 转完(大 MKV 重编码几十分钟),用户只看到一个不动的转圈.
 * 现在前端先问这个接口,拿到 ready 才去要 URL,中间可以显示"正在转封装...".
 */
const playJobs = new Map();     // key -> { startedAt, lastSeen, error, cancelled }
// 转封装的实时进度:key -> { tier, stage, pct, speed }(由 ensurePlayable 传进去的回调写,转完就删).
// 单独放一个表,不塞进 playJobs:playJobs 记的是"这个任务在不在",这个是"跑到哪了".
const playProg = new Map();
// 转出来的产物路径 -> { tier, stage, lossy, lossKind }:第 1 档 -c copy 是无损,第 2 档只有音频有损,
// 第 3 档视频也重编码了.前端"用播放器打开"按钮靠它(from /api/play/status)判断要不要露出来.
// 只在进程内存里:重启后这个映射就空了,那时前端还有 /api/fileinfo 那条判据(编码读得出就够).
const playLoss = new Map();

/* ------------------------------------------------ 任务不随页面消失(2026-10-17 改)
   以前: 前端每 1.5 秒轮询 /api/play/status 给任务"续命", 页面一关就没人问, 180 秒后被
   sweepPlayJobs 当僵尸杀掉; 用户按过[后台转封装]才豁免.
   现在: 任务由用户在对话框里**显式点[使用转封装/转码]**才开始(见 /api/play/plan 那条注释),
   之后就不再依赖"有人在看": 页面后退 / 切页 / 关闭都不取消(前端也不再发 from=nav 的 cancel),
   服务端也没有宽限期清扫.`background` 这个字段降级成历史残留: 仍然出现在任务快照里,
   但**没有代码再据它豁免或取消**. */
const playDone = [];             // 最近的完成事件:页面下次打开时补一条 toast(见 /api/play/done)
const PLAY_DONE_MAX = 20;        // 只留最近 20 条, 免得常驻服务里越攒越多

/** 记一条"转好了"事件.带 rel(页面据此知道是哪部片)与后缀(源文件的, 按用户要求). */
function notePlayDone(abs, tier, stage, size) {
  playDone.push({
    rel: toRel(abs), name: path.basename(abs), ext: path.extname(abs).toLowerCase(),
    tier, stage: stage || '', size: Number(size) || 0, at: Date.now(),
  });
  while (playDone.length > PLAY_DONE_MAX) playDone.shift();
}

/** 当前还在转的任务清单(列表角标 / 页面状态条 / 后端轮询都吃这一份).
 *  ⚠ 只报"还活着的":转完/取消/失败的记录会在 playJobs 里留到 TTL, 但界面不该再看它们. */
function playJobsSnapshot() {
  const q = playQueueInfo();
  const out = [];
  for (const [key, rec] of playJobs) {
    if (rec.cancelled || rec.error) continue;
    const pr = playProg.get(key) || {};
    out.push({
      rel: rec.rel || '', background: !!rec.background, forced: !!rec.force,
      // audioIdx 一起给出去:状态条那颗"取消"要按 (rel, audio) 找到同一个任务(键里含音轨, 见 playTarget)
      audioIdx: Number(rec.audioIdx) || 0,
      tier: (typeof pr.tier === 'number' ? pr.tier : null),
      stage: pr.stage || '',
      pct: (typeof pr.pct === 'number' ? pr.pct : null),
      speed: pr.speed || '',
      seconds: Math.round((Date.now() - (rec.startedAt || Date.now())) / 1000),
      // ★ "有没有人正在等它" -- 状态条那颗[取消任务]要按这个挑:
      //   多任务同时存在时, 用户想停的几乎总是**他正在灯箱里看的那条**.
      //   ⚠ /api/play/jobs 自己**不碰** lastSeen, 所以这个信号是干净的(否则状态条每 2 秒一问,
      //     每条都会被刷成"正在看"). 只有 /api/play/status 的轮询与阻塞式 /api/play 的心跳会刷它.
      idleSec: Math.round((Date.now() - (rec.lastSeen || rec.startedAt || Date.now())) / 1000),
      watching: (Date.now() - (rec.lastSeen || 0)) < 5000,
    });
  }
  return { jobs: out, queue: q.queue, active: q.active, max: q.max };
}

const PLAY_JOB_TTL_MS = 5 * 60 * 1000;
/** 取消记录能活多久: 没人来重开就一直留着, 最长 PLAY_JOB_TTL_MS(5 分钟).
 *  为什么**不再**有"取消 10 秒之后放行"这一说(2026-10-17 改): 放行是按**时间**判的, 而查询
 *  不分来源 -- 浏览器标签在后台被节流时, 那一次迟到的轮询会把用户刚取消的任务重新拉起来
 *  并转完落缓存(实测: 取消 11 秒后一次普通查询 -> converting:true + 日志多一行"开始后台转封装").
 *  现在清掉这条记录的只有两件事: ① 显式重试(前端带 retry=1 的"打开该片 / 重新转封装 / 切回前台");
 *  ② 下面那个 TTL 兜底(见 playStatus 里 task 的 rejection 处理), 免得一条记录永远钉着这部片. */
/** 失败记录当"负缓存"用多久(见 playStatus 的 error 分支).
 *  为什么单独给一个短值,而不是用 PLAY_JOB_TTL_MS(5 分钟):那个值是给"记录本身什么时候回收"用的,
 *  拿它当"失败后多久才能重试"就太长 -- 一次瞬时失败之后用户点"重新转封装"没反应,像这部片废了.
 *  轮询间隔是 1.5 秒,20 秒足够挡住"轮询把 ffmpeg 反复拉起来",又不至于让人等.
 *  ⚠ 显式重试(前端带 retry=1)不受这个值限制,立刻生效. */
const PLAY_ERR_TTL_MS = 20 * 1000;

/** 这个文件正在转吗(前端"取消"按钮据此显示) */
/** 队列/并发快照.传 key 时额外回答"**这条**任务是不是还在排队"(2026-10-17 用户报的 bug):
 *  以前前端只看 `queue > 0` 就写"排队中", 于是"正在转的那条(前面另有别人在等)"也被说成在排队 --
 *  片 A 在转(9%),片 B 在等, 切回片 A 却显示"排队中 - 前面还有 1 个任务". */
function playQueueInfo(key) {
  const pos = key ? playQueue.findIndex((x) => x && x.key === key) : -1;
  const info = {
    queue: playQueue.length,        // 还在排队等槽位的
    active: playActive,             // 正在跑的(PLAY_CONCURRENCY)
    max: PLAY_QUEUE_MAX,            // 满了是**直接拒绝**(不是继续排),前端要把这句话说准
    ...(key ? { waiting: pos >= 0, ahead: pos >= 0 ? pos : 0 } : {}),
  };
  // ★ 排队时"前面挡着谁"(2026-10-17): 并发=1, 所以正在跑的那一条就是唯一的阻塞者 --
  //   它不在 playQueue 里, 但有进度(playProg).把它告诉前端, 排队的那一屏才能说
  //   "前面: 片 A 45%"(比"前面还有 1 个任务"有用得多, 而且不用猜时间).
  if (pos >= 0) info.blocking = runningBlocking();
  return info;
}

/** 现在"正在跑"的那一条(并发 1 = 唯一).
 *  排队那一屏要写"前面: 片名 45%", 靠的就是它; 而且**第一条 status 的回包**也要能给出来 --
 *  实测(2026-10-17): 记录刚建,任务还没进 playQueue 时 waiting 会是 false, 第一屏就空了一下. */
function runningBlocking() {
  const queued = new Set(playQueue.map((x) => x && x.key));
  for (const [k, p] of playProg) {
    if (queued.has(k)) continue;                      // 还在排队的没有进度
    const rec = playJobs.get(k);
    return {
      rel: rec ? rec.rel : "",
      tier: (typeof p.tier === "number" ? p.tier : null),
      stage: p.stage || "",
      pct: (typeof p.pct === "number" ? p.pct : null),
      speed: p.speed || "",
      seconds: rec ? Math.round((Date.now() - (rec.startedAt || Date.now())) / 1000) : 0,
    };
  }
  return null;
}

/** 一个视频现在的转封装状态(前端轮询/取消/托盘都吃这一份).
 *  ⚠ 默认带副作用:没有缓存命中,也没有在跑的任务时, 它会**顺手开一个后台转封装**.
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
      return {
        ready: false, converting: false, cancelled: true,
        cancelledFrom: job.cancelFrom || '', error: job.cancelled,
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
      return { ready: false, converting: false, error: job.error };
    }
    playJobs.delete(t.key);
    job = null;                       // ★ 同上:显式重试必须**这一次**就把新任务起起来
  }
  // ★ 另一个键上正在跑的任务也要如实回报.
  //   为什么:force 与普通用的是**两把独立键**(见 playTarget), 而前端/外部脚本不一定两边都带
  //   force 参数.不回报的下场是"它以为没在转" -> 又起一个任务 -> 同一部片白转两遍
  //   (第 3 档就是几十分钟 + 白写一份同大的产物).这里只回报进度, **什么都不启**.
  if (!job) {
    const otherKey = playTarget(abs, st, audioIdx, !force).key;
    const oj = playJobs.get(otherKey);
    if (oj && !oj.cancelled && !oj.error) {
      oj.lastSeen = Date.now();                   // 有人在问 -> 状态条据此知道"这条正在被看"(idleSec)
      const pr2 = playProg.get(otherKey) || {};
      return {
        ready: false, converting: true,
        forced: !!oj.force,                       // 前端据此知道那一次是重编码(文案说"转码")
        seconds: Math.round((Date.now() - (oj.startedAt || Date.now())) / 1000),
        tier: (typeof pr2.tier === 'number' ? pr2.tier : null),
        stage: pr2.stage || '',
        pct: (typeof pr2.pct === 'number' ? pr2.pct : null),
        speed: pr2.speed || '',
        background: !!oj.background,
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
      seconds: Math.round((Date.now() - job.startedAt) / 1000),
      tier: (typeof pr.tier === 'number' ? pr.tier : null),
      stage: pr.stage || '',
      pct: (typeof pr.pct === 'number' ? pr.pct : null),
      speed: pr.speed || '',
      background: !!job.background,          // 前端据此知道"这个任务已经转后台了(别取消)"
      ...playQueueInfo(t.key),
    };
  }
  // 产物已经在缓存里(别的进程/上一轮转好的)就不再起任务:playCacheHit 上面已经判过,
  // 走到这里说明确实没有,可以开始转.
  // ★ 只读档到这儿必须**掉头**:下面那三行就是"起一个新任务"(登记 + 打日志 + 排队转).
  //   取消/状态条那两条路只是来问状态, 问状态不该产生工作.
  if (!mayStart) return { ready: false, converting: false };
  const rec = { startedAt: Date.now(), lastSeen: Date.now(), error: '', cancelled: '', rel: toRel(abs), abs, audioIdx, force };
  playJobs.set(t.key, rec);
  log(`开始后台转封装:${path.basename(abs)}(${fmtBytes(st.size)})`
    + `${force ? '(客户端报解不了,强制重编码)' : ''}${playQueue.length ? `,前面还有 ${playQueue.length} 个排队` : ''}`);
  const task = ensurePlayable(abs, st, { key: t.key, job: rec, audioIdx, force });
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
  if (qi.waiting !== true && !playProg.has(t.key) && playActive >= PLAY_CONCURRENCY) {
    qi.waiting = true;
    qi.ahead = 0;
    const bk = runningBlocking();
    if (bk) qi.blocking = bk;
  }
  return { ready: false, converting: true, seconds: 0, tier: null, stage: "", pct: null, speed: "", ...qi };
}

/** 找这个文件在 playJobs 里的记录:**强制键与普通键都试**.
 *  为什么需要它:force 的那一份产物有**独立键**(见 playTarget),而取消/转后台这两条请求
 *  不一定带着 force 参数(前端只在"这一次是强制重编码"时才带).只查一个键的下场是
 *  "用户点了取消,服务端说没在转,ffmpeg 继续跑到天亮" -- 正是 BUG-2 那一类事故. */
function findPlayJob(abs, st, audioIdx, force) {
  const a = playTarget(abs, st, audioIdx, force);
  if (playJobs.has(a.key)) return { t: a, rec: playJobs.get(a.key) };
  const b = playTarget(abs, st, audioIdx, !force);
  if (playJobs.has(b.key)) return { t: b, rec: playJobs.get(b.key) };
  return { t: a, rec: null };
}

/** 停掉一个正在转的任务(前端[取消转封装] / 状态条[取消任务] / 阻塞式播放的客户端断开 / 切音轨时换掉的旧任务).
 *  返回 true 表示确实停了一个;false 表示它本来就不在转(已经转完/已经失败/没这个任务).
 *  at 是给用户看的原因,前端会把它显示出来.
 *  ⚠ 参数顺序:(abs, st, audioIdx, at, force, from) -- audioIdx 在第 3 位,at 挪到第 4 位.
 *  ⚠ force 可以不传:强制任务用的是独立键,所以这里两个键都找一遍(见 findPlayJob).
 *  ⚠ from = 谁取消的(page / nav / chip / tray / gone / grace / auto). 它会被记进记录,
 *    再由 /api/play/status 的 cancelled 回包以 cancelledFrom 给出去 -- 界面据此把
 *    "用户明确不要了"与"只是离开播放页"与"没人看自动停"分开说(2026-10-17). */
function cancelPlayJob(abs, st, audioIdx, at, force = false, from = 'auto') {
  const { t, rec } = findPlayJob(abs, st, audioIdx, force);
  if (!rec) return false;
  // ★ 已经失败过的记录不许被"取消"改写.playStatus 的判序是"cancelled 先于 error",
  //   一旦在这里写上 cancelled,用户看到的就从"ffmpeg 没有产出能播的文件"变成
  //   "用户在灯箱里点了取消" -- 真实原因彻底消失,而且 cancelledAt 还会把记录多锁一段.
  //   ("取消一个已经失败的任务"本来也没有意义:照实回 stopped:false.)
  if (rec.error) return false;
  rec.cancelled = at || '已取消转封装';
  rec.cancelFrom = from;              // 谁取消的: 回包会给出去(见 playStatus 的 cancelled 分支)
  rec.cancelledAt = Date.now();
  rec.lastSeen = Date.now();
  // 正在跑的那一档:句柄挂在 inFlight 的任务上(见 ensurePlayable),这里把它杀掉
  const tok = playAbort.get(t.key);
  if (tok) {
    // ⚠ 光 abort 不够:convertPlayable 判断"这次是不是被取消了"读的是 **token.cancelled**,
    //   以前这里只写 rec.cancelled(=只给 /api/play/status 看),token 永远是空 ->
    //   取消被当成"这一档失败了",它接着换下一档继续(实测:点取消后第 3 档照样跑完 20 秒).
    tok.cancelled = rec.cancelled;
    if (tok.abort) { try { tok.abort(rec.cancelled); } catch (_) { /* 已经收尾 */ } }
  }
  log(`取消转封装:${path.basename(abs)}(${rec.cancelled})`);
  return true;
}

/** ⚠ 这里原来有一个 sweepPlayJobs:"180 秒没人来问就把那个任务停掉"(PLAY_GRACE_MS).
 *  2026-10-17 整块删掉, 因为规则变了: **任务一旦由用户在对话框里点[使用转封装/转码]开始,
 *  就只有显式取消 / 技术兜底 / 托盘停止服务能停它** -- "没人来问"不再等于"没人要了"
 *  (手机后退,切到别的 App,锁屏,关标签页都会让轮询消失, 那是日常动作, 不是放弃).
 *  仍然保留的兜底都在 convertPlayable 的每一档里(防的是 ffmpeg 卡死/跑飞, 不是取消):
 *    timeoutMs(copy 2 小时 / 重编码 6 小时) + stallMs(15 / 10 / 5 分钟没有进度输出就判死).
 *  playAbort 必须留: 显式取消时靠它 abort 掉正在跑的那一次 ffmpeg. */
const playAbort = new Map();    // key -> runChild 给的句柄(见 ensurePlayable)

/* ------------------------------------ 字幕抽取(3.3)
   为什么是"按需抽取"而不是"打开文件就抽":一条文本字幕通常只有几十 KB,但**读它要把整片
   过一遍**(MKV/TS 里的字幕包散布在整个文件里,只有 MP4 的 mov_text 能只读 stbl).所以:
     - 打开视频那一刻只告诉用户"有几条字幕,是不是图片字幕"(由 mp4Tracks/mkvTracks 顺手读出,
       见 mediaTracks 的 subs/subCount),不碰文件内容;
     - 用户真要看字幕了才走 /api/subtitle,抽出来的 .vtt 落在**缓存目录**里(不是视频旁边:
       用户的媒体库不该被我们塞进去小文件),下次同一个文件同一轨直接复用它.
   缓存键 = rel + 大小 + mtime + 轨号 + 编码:文件被替换/改名/换轨就自动失效,不需要清理逻辑. */

/** 字幕缓存目录:跟着用户设置的缓存目录走(cacheDir() 下的 subs 子目录).
 *  ⚠ 别按"兄弟目录"去缓存根上找: cacheDir() 返回的**就是** .thumbcache 这一层,
 *    所以 subs 在它里面 -- cacheStat 与 clearCache 都是按 root/subs 拼的路径.
 *    (2026-10-27 改注释: 原文写"兄弟目录", 与实现差一层.) */
/* ==== 字幕 ==== */
function subCacheDir() {
  return path.join(cacheDir(), 'subs');
}

function subCachePaths(abs, st, track, codec) {
  const h = crypto.createHash('sha1')
    .update(`${abs}|${st.size}|${Math.round(st.mtimeMs)}|${track}|${codec || ''}`).digest('hex').slice(0, 16);
  // 文件名里带原名(方便用户自己翻缓存目录认出来),但只留安全字符,再带上上面那个哈希防重名
  const stem = path.basename(abs, path.extname(abs)).replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').slice(0, 40);
  const base = path.join(subCacheDir(), `${stem || 'sub'}.${track}.${h}`);
  return { vtt: base + '.vtt', meta: base + '.json' };
}

/* ---------------------------------------------- 外挂字幕(.srt / .vtt)
   和内嵌字幕是两条**独立**的路:内嵌要 ffmpeg 把整片读一遍(见 extractSubtitle),
   外挂只是读一个几十 KB 的小文件 -- 所以这里全在 JS 里做, 不 spawn ffmpeg.
   探测放在 /api/fileinfo(打开灯箱才调), 不在 /api/list(热路径).
   支持四种: .srt / .vtt 在 JS 里转(见 srtToVtt / vttNormalize),
   .ass / .ssa 交给 ffmpeg(-c:s webvtt, 见 assToVtt).
   ⚠ 别把 .ass 塞进 srtToVtt:它的正文是 "Dialogue: 0,0:00:01.00,..." 没有 '-->',
     解不出来会静默产出一个只有 WEBVTT 头的空字幕(表现为"挂上了但没内容").
   图片字幕(.sup / VobSub)挂不上 -- 但仍然列给用户看并说明原因(见 EXT_SUB_OTHER). */

// .srt/.vtt 在 JS 里转;.ass/.ssa 交给 ffmpeg(ASS 有 Dialogue 行 + 大量 {\pos}{\an} 覆盖标签,
// 自己解析必踩坑, ffmpeg 是这个格式的权威)
const EXT_SUB_EXT = new Set(['.srt', '.vtt', '.ass', '.ssa']);
// 认得出来但**挂不上**的外挂字幕:照旧列进菜单, 但标注原因,不给点.
// 为什么要列:蓝光原盘旁边常见 .sup, 菜单里"干脆没有"会让用户以为功能坏了(实际是位图).
//   image       = 位图(PGS/VobSub), 只能整片重编码烧进去
//   maybe-image = .sub/.idx:有同名 .idx 就是 VobSub(位图);单独一个 .sub 可能是 MicroDVD(文本, 我们也不认)
//   other       = SAMI/MPL2 这类我们不认的文本格式 -> 提示用 Subtitle Edit 转 .srt
const EXT_SUB_OTHER = new Set(['.sup', '.sub', '.idx', '.smi', '.sami', '.ttxt']);
const EXT_SUB_OTHER_WHY = {
  '.sup': 'image', '.sub': 'maybe-image', '.idx': 'maybe-image',
  '.smi': 'other', '.sami': 'other', '.ttxt': 'other',
};
const EXT_SUB_LANG = /\.(zh|chs|cht|chi|eng|en|jpn|jp|kor|kr|zh-cn|zh-tw|zh-hans|zh-hant)([-_].+)?$/i;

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

/** 外挂字幕扫描结果的缓存: 键 = 目录, 值只缓存 readdir 出来的文件清单.
 *  ⚠ 缓存里**不能**存 size/mtime: Windows 上原地改 .srt 的内容不改目录 mtime,
 *    缓存住的属性会一直是旧的 -> 前端(subCache 键)与 extSubCachePaths(hash)都失效不了.
 *    所以匹配完对最终命中的那 1~2 条**当场 stat**(见下面). */
const extSubCache = new Map();

/** 找视频旁边的外挂字幕.
 *  want='ok'(默认) -> 能挂上的四种(.srt/.vtt/.ass/.ssa), 带 size/mtime(缓存键要用)
 *  want='other'    -> 认得出来但挂不上的(.sup / VobSub / SAMI...), 只给名字和原因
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
  // 排序: rank 优先, 再按语言码.
  // ⚠ lang 一定要容错: "挂不上"那一类没有 lang(见上面的 push), 直接 a.lang.localeCompare
  //   会在 .sup/.idx 这种目录里抛 TypeError(整个 /api/fileinfo 500).
  out.sort((a, b) => (a.rank - b.rank) || String(a.lang || '').localeCompare(String(b.lang || '')));
  return out;
}

/** 校验一条"外挂字幕"请求(两个接口共用同一条链):
 *  ① basename: 挡 name 里的 '..\' 与绝对路径; ② 成员校验: 必须在**刚扫出来的清单**里
 *  (不是只查扩展名); ③ realpath: 符号链接不能指到视频目录之外.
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
  fs.writeFileSync(tmpIn, text, 'utf8');
  try {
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
async function extractExtSubtitle(videoAbs, videoSt, subAbs, subSt, name) {
  const cp = extSubCachePaths(videoAbs, videoSt, subAbs, subSt);
  const kind = path.extname(name).slice(1).toLowerCase();
  const hit = readSubCache(cp.meta);
  if (hit) return { ready: true, bytes: hit.bytes, cached: true, kind };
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
  fs.writeFileSync(cp.vtt, vttText, 'utf8');
  const bytes = Buffer.byteLength(vttText, 'utf8');
  writeFileAtomic(cp.meta, JSON.stringify({
    vtt: cp.vtt, bytes, source: name, kind, external: true, at: Date.now(),
  }) + '\n');
  log(`外挂字幕已抽出:${path.basename(videoAbs)} <- ${name},${fmtBytes(bytes)}`);
  return { ready: true, bytes, cached: false, kind };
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

/** 正在跑的字幕抽取:key -> { abort, at }.用户中途关页面(请求断开)时要能停下 ffmpeg --
 *  没有这一手,"点一下又要提取两小时的字幕"就再也没人管了(和转封装同一个问题). */
const subJobs = new Map();
const SUB_GRACE_MS = 3 * 60 * 1000;      // 超过这么久没有请求来问,就当成"人走了"

setInterval(() => {
  const now = Date.now();
  for (const [key, rec] of subJobs) {
    if (now - rec.at < SUB_GRACE_MS) continue;
    try { rec.abort('已经很久没有人查看提取进度,已自动停止'); } catch (_) {}
    subJobs.delete(key);
    log(`字幕提取超过 ${Math.round(SUB_GRACE_MS / 1000)} 秒没人管,已自动停止:${key.split('|')[0]}`);
  }
}, 30 * 1000).unref();

/** 把第 track 条字幕抽成 WebVTT.返回 { ready, file, bytes, cancelled } 或抛错.
 *  用 runChild 而不是 spawn:超时/停滞/取消这三件事那儿已经写好了一遍(见 runChild 的 hooks),
 *  这里只要把 stalled 交出去就行. */
async function extractSubtitle(ff, abs, st, track, codec, onJob) {
  const p = subCachePaths(abs, st, track, codec);
  const hit = readSubCache(p.meta);
  if (hit) return { ready: true, file: hit.file, bytes: hit.bytes, cached: true };
  fs.mkdirSync(subCacheDir(), { recursive: true });
  const tmp = p.vtt + '.part';
  const handle = { cancelled: null, abort: null };
  const key = `${abs}|${track}`;
  subJobs.set(key, { at: Date.now(), tmp, abort: (why) => { try { if (handle.abort) handle.abort(why); } catch (_) {} } });
  if (onJob) onJob(() => { try { if (handle.abort) handle.abort('已取消字幕提取'); } catch (_) {} });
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
    subJobs.delete(key);
  }
}

/** 为什么这个文件要转 -- 前端提示得说准(浏览器读不到音轨编码,只能服务端告诉它).
 *  audio/video 是 MP4 的四字符编码(读不出来就是 null),audioLabel/videoLabel 是给人看的名字,
 *  audioBad/videoBad 是"服务端也认为浏览器的白名单里没有它".
 *  ⚠ 这两张表要跟着**所有能产出的编码**走(MP4 的 sample entry + MKV 的 CodecID 映射 +
 *    ffprobe 的原始名):漏一条, 界面就会把原始码直接写给用户看
 *    ("无法播放 VP08视频" 这种, 2026-10-17 审计提出). */
const AUDIO_LABELS = {
  mlpa: 'TrueHD', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3', dtsc: 'DTS', dtsh: 'DTS-HD',
  dtsl: 'DTS-HD MA', dtsx: 'DTS:X', mp4a: 'AAC', opus: 'Opus', alac: 'ALAC', flac: 'FLAC', twos: 'PCM',
  // PCM 的几种 + 容器里可能出现的 ffprobe 原始名(TS/AVI/WMV 那条路会原样透出来)
  sowt: 'PCM', fl32: 'PCM (float)', lpcm: 'PCM', '.mp3': 'MP3', vorb: 'Vorbis',
  aac: 'AAC', ac3: 'AC-3', eac3: 'E-AC-3', dts: 'DTS', truehd: 'TrueHD', mp3: 'MP3',
  wmav2: 'WMA', wmapro: 'WMA Pro', cook: 'RealAudio', speex: 'Speex', pcm_s16le: 'PCM',
};
const VIDEO_LABELS = {
  avc1: 'H.264', avc3: 'H.264', hev1: 'H.265', hvc1: 'H.265', vp09: 'VP9', av01: 'AV1',
  ap4h: 'ProRes', mp4v: 'MPEG-4', 'vc-1': 'VC-1',
  // 上面 MKV 的 CodecID 映射能产出的那些(以前只覆盖了常见几种, 其余会把原始码写给用户)
  vp08: 'VP8', mp1v: 'MPEG-1', mp2v: 'MPEG-2', theo: 'Theora', rv40: 'RealVideo', mjpg: 'Motion JPEG',
  h264: 'H.264', hevc: 'H.265', mpeg4: 'MPEG-4', mpeg2video: 'MPEG-2', mpeg1video: 'MPEG-1',
  vp8: 'VP8', prores: 'ProRes', theora: 'Theora', flv1: 'Sorenson H.263', h263: 'H.263',
};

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
    // 位深提示(不参与"能不能直出"):High 10 / 4:2:2 / 4:4:4 的 H.264 在**老/弱**浏览器上
    // 可能解不了(本机 Chrome 能放, 见 videoTrackOk 那段实测).面板可以据此写一句提醒.
    videoProfileBad: badAvcProfile(t.vprofile),
    audioLabel: audio ? (AUDIO_LABELS[aLow] || String(audio).toUpperCase()) : '',
    videoLabel: video ? (VIDEO_LABELS[vLow] || String(video).toUpperCase()) : '',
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

// ------------------------------------------------ MPEG-TS 探测(.ts/.m2ts)
// 目的:告诉前端"这个 .ts 里到底是什么编码,多长".浏览器直接播不了 TS 容器,
// 但只要里面是 H.264 + AAC,用 MSE(video/mp2t)就能播;不是的话就只能靠 ffmpeg 重编码.
// 顺便把时长算出来(第一段和最后一段的 PTS/PCR 差值),MSE 播放器有了它才能显示进度.

const TS_STREAM_NAMES = {
  0x01: 'MPEG-1 video', 0x02: 'MPEG-2 video', 0x03: 'MPEG-1 audio', 0x04: 'MPEG-2 audio',
  0x0f: 'AAC', 0x11: 'LATM AAC', 0x10: 'MPEG-4 video', 0x1b: 'H.264', 0x24: 'HEVC',
  0x81: 'AC-3', 0x87: 'E-AC-3', 0x82: 'DTS',
};
// PMT 的 stream_type 分两类(和上面这张表的键一一对应):
// 视频 0x01/0x02/0x10/0x1b/0x24,音频 0x03/0x04/0x0f/0x11/0x81/0x87/0x82
const TS_VIDEO_TYPES = new Set(['0x01', '0x02', '0x10', '0x1b', '0x24']);
const TS_AUDIO_TYPES = new Set(['0x03', '0x04', '0x0f', '0x11', '0x81', '0x87', '0x82']);

/** 读文件的一段(默认 4MB),失败就返回 null */
/* ==== MPEG-TS 探测 ==== */
function readChunkSync(file, start, len) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.allocUnsafe(len);
    const n = fs.readSync(fd, buf, 0, len, start);
    return buf.subarray(0, n);
  } catch { return null; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (_) {} } }
}

/** 解析 TS:同步偏移,PAT/PMT 里的流类型,以及这段数据里的最大/最小 PTS */
function parseTsChunk(buf) {
  const out = { sync: -1, streams: [], pcrPid: -1, ptsMin: null, ptsMax: null, pcrMin: null, pcrMax: null,
    pcrAnyMin: null, pcrAnyMax: null };
  if (!buf || buf.length < 188 * 3) return out;
  for (let off = 0; off < 188; off++) {
    if (buf[off] === 0x47 && buf[off + 188] === 0x47 && buf[off + 376] === 0x47) { out.sync = off; break; }
  }
  if (out.sync < 0) return out;
  const pmtPids = new Set();
  const seenSections = new Set();
  // PTS 和 PCR 分开记:媒体时间轴用的是 PTS,PCR 只在没有 PTS 时兜底,
  // 两者混在一起算会让起止时间偏掉.
  const note = (which, v) => {
    if (v == null) return;
    if (out[which + 'Min'] === null || v < out[which + 'Min']) out[which + 'Min'] = v;
    if (out[which + 'Max'] === null || v > out[which + 'Max']) out[which + 'Max'] = v;
  };  for (let p = out.sync; p + 188 <= buf.length; p += 188) {
    if (buf[p] !== 0x47) continue;
    const pid = ((buf[p + 1] & 0x1f) << 8) | buf[p + 2];
    const pusi = (buf[p + 1] & 0x40) !== 0;
    const afc = (buf[p + 3] >> 4) & 0x3;
    let q = p + 4;
    if (afc === 2 || afc === 3) {
      const afLen = buf[q];
      // 自适应字段里可能有 PCR(33 位以 90kHz 为单位)
      if (afc === 3 && afLen >= 7 && (buf[q + 1] & 0x10)) {
        const base = (buf[q + 2] * 0x2000000) + (buf[q + 3] << 17) + (buf[q + 4] << 9) + (buf[q + 5] << 1) + (buf[q + 6] >> 7);
        // PMT 还没解析出来时不知道哪个 PID 是 PCR 载体,先记在 pcrAny 里兜底;
        // 一旦知道 pcrPid 就只用它,免得把别的节目的 PCR 混进来把时长算歪.
        if (out.pcrPid >= 0) { if (pid === out.pcrPid) note('pcr', base); }
        else note('pcrAny', base);
      }
      if (afc === 3) q += 1 + afLen;
    }
    if (!pusi || q >= p + 188) continue;
    const s = q + 1 + buf[q];                       // 跳过 pointer_field
    if (s + 12 > p + 188) continue;
    const tableId = buf[s];
    const secLen = ((buf[s + 1] & 0x0f) << 8) | buf[s + 2];
    const key = pid + ':' + s;
    if (pid === 0 && tableId === 0x00 && !seenSections.has(key)) {
      seenSections.add(key);
      for (let k = s + 8; k + 4 <= s + 3 + secLen - 4; k += 4) {
        const prog = (buf[k] << 8) | buf[k + 1];
        const pmtPid = ((buf[k + 2] & 0x1f) << 8) | buf[k + 3];
        if (prog !== 0) pmtPids.add(pmtPid);
      }
    }
    if (pmtPids.has(pid) && tableId === 0x02 && out.pcrPid < 0) {
      out.pcrPid = ((buf[s + 8] & 0x1f) << 8) | buf[s + 9];
      const end = s + 3 + secLen - 4;
      let k = s + 12;
      while (k + 5 <= end) {
        const st = buf[k];
        const epid = ((buf[k + 1] & 0x1f) << 8) | buf[k + 2];
        const esLen = ((buf[k + 3] & 0x0f) << 8) | buf[k + 4];
        // stream_type 补成两位十六进制(0x1 -> 0x01):TS_VIDEO_TYPES / TS_AUDIO_TYPES
        // 是按惯例写两位的,不补齐 0x01/0x0f 这类就永远匹配不上.
        const stType = '0x' + st.toString(16).padStart(2, '0');
        // PMT 在文件里会重复出现,同一条流只记一次
        if (!out.streams.some((x) => x.pid === epid && x.type === stType)) {
          out.streams.push({ pid: epid, type: stType, codec: TS_STREAM_NAMES[st] || '?' });
        }
        k += 5 + esLen;
      }
    }
    // PES 头里的 PTS(33 位,90kHz).
    // 这里判断的是"这条 PID 是 PMT 里登记过的基本流",不只是视频轨:
    // 纯音频的 TS(电台录音之类)没有视频轨,只统计视频 PTS 的话时长就永远算不出来.
    // 同一路节目的音视频 PTS 基本同步,混着取 min/max 的误差在零点几秒以内.
    const isKnownStream = out.streams.some((x) => x.pid === pid);
    if (isKnownStream && pusi && buf[q] === 0x00 && buf[q + 1] === 0x00 && buf[q + 2] === 0x01) {
      const flags = buf[q + 7];
      if (flags !== undefined && (flags & 0x80)) {
        const b = q + 9;
        if (b + 4 < p + 188) {
          const pts = (((buf[b] >> 1) & 0x07) * 0x40000000) + (buf[b + 1] << 22) + (((buf[b + 2] >> 1) & 0x7f) << 15) + (buf[b + 3] << 7) + (buf[b + 4] >> 1);
          note('pts', pts);
        }
      }
    }
  }
  return out;
}

const probeCache = new Map();

/** 在 buf(它对应文件里的 bufOffset 处)里按 box 走,返回 type 的负载绝对偏移 */
/* ==== MP4 box 解析 ==== */
function findBox(buf, start, limit, type, bufOffset) {
  const base = bufOffset || 0;
  let p = start;
  while (p + 8 <= limit && p + 8 <= buf.length) {
    let size = buf.readUInt32BE(p);
    const t = buf.toString('latin1', p + 4, p + 8);
    let header = 8;
    if (size === 1) {                                  // 64 位长度
      if (p + 16 > buf.length) return null;
      size = Number(buf.readBigUInt64BE(p + 8));
      header = 16;
    } else if (size === 0) {
      size = limit - p;
    }
    if (size < header) return null;
    if (t === type) return { abs: base + p + header, end: base + p + size, size: size - header };
    p += size;
  }
  return null;
}

/**
 * 顶层 box 里找 type,返回 { abs, size }(abs 是负载的绝对偏移).
 * 先在开头 2MB 里找(快,faststart 的文件 moov 就在头部),找不到再按 box 头逐个跳
 * -- 这样 moov 在文件末尾(没做 faststart)的文件也认.
 */
function mp4TopBox(abs, st, type) {
  const head = readChunkSync(abs, 0, Math.min(st.size, 2 * 1024 * 1024));
  if (head) {
    const hit = findBox(head, 0, head.length, type, 0);
    if (hit) return { abs: hit.abs, size: hit.size };
  }
  let off = 0, guard = 0;
  while (off + 8 <= st.size && guard++ < 64) {
    const hdr = readChunkSync(abs, off, 16);
    if (!hdr || hdr.length < 8) break;
    let size = hdr.readUInt32BE(0);
    const t = hdr.toString('latin1', 4, 8);
    let header = 8;
    if (size === 1) { if (hdr.length < 16) break; size = Number(hdr.readBigUInt64BE(8)); header = 16; }
    else if (size === 0) size = st.size - off;
    if (size < header) break;
    if (t === type) return { abs: off + header, size: size - header };
    off += size;
  }
  return null;
}

/**
 * MP4/MOV/M4V 的时长:moov -> mvhd(timescale + duration).
 * 卡片角标上的时长在浏览器里要等 <video> 的 loadedmetadata 才有;而装了 ffmpeg 时
 * 卡片封面是 <img>(根本没有 <video> 元素),角标就会一直是"-".所以服务端直接读文件头算.
 * 顺手把两条轨的编码也填上(前端和列目录的 native 判断都要用),见 mp4Tracks.
 */
function probeMp4(abs, st) {
  // native: 容器 + **编码**都交给 <video> 就行才是 true;音轨必须一起看 --
  // TrueHD / AC-3 / DTS 这类浏览器解不了,表现是"有画无声"而且不报错.
  // 以前这里恒为 true,和 /api/list 的 entry.native 会互相矛盾,现在两边同一个判据.
  // (MSE 那条路只对 MPEG-TS 有意义,字段在 probeTs 里叫 msePlayable,别混.)
  const tr = mp4Tracks(abs, st);
  const info = { container: 'mp4', streams: [], video: tr.video, audio: tr.audio,
    width: tr.width || 0, height: tr.height || 0,
    durationSec: null, native: mp4CodecsOk(abs, st) };
  let mvhd = null;
  const moov = mp4TopBox(abs, st, 'moov');
  if (moov) {
    const seg = readChunkSync(abs, moov.abs, Math.min(moov.size, 2 * 1024 * 1024));
    if (seg) mvhd = findBox(seg, 0, seg.length, 'mvhd', moov.abs);
  }
  if (mvhd) {
    const m = readChunkSync(abs, mvhd.abs, 40);
    if (m && m.length >= 20) {
      let ts, dur;
      if (m[0] === 1 && m.length >= 32) { ts = m.readUInt32BE(20); dur = Number(m.readBigUInt64BE(24)); }
      else { ts = m.readUInt32BE(12); dur = m.readUInt32BE(16); }
      if (ts > 0 && dur > 0) {
        const sec = Math.round(dur / ts);
        if (sec > 0 && sec < 7 * 24 * 3600) info.durationSec = sec;
      }
    }
  }
  return info;
}

/** 浏览器(Chrome/Edge)能直接解的 MP4 视频编码.别的(ProRes / MPEG-4 Part 2 / MPEG-1...)
 *  得先让 ffmpeg 转一道,不然 <video> 必定报错.
 *  hev1/hvc1(H.265)是**有条件能播**:Windows 上装了系统 HEVC Video Extensions 就有硬解
 *  (实测能放 -- 一个 TrueHD 的 remux 就是 hev1,用户看到的是画面正常,只有声音没了),
 *  没装就直接失败.这里还是把它算"能播",理由是:
 *    - 判死会害这类 5.6GB 的片白跑一次全片 libx264 重编码(接近实时,一两个小时);
 *    - 真放不了的时候前端还有一道兜底(index.html 的 v.addEventListener('error') 回退链);
 *    - 老代码(只看扩展名)本来也放它过去,这里不新增风险. */
const MP4_NATIVE_CODECS = new Set(['avc1', 'avc3', 'vp09', 'av01', 'hev1', 'hvc1']);

/** 浏览器能直接解的 MP4 音轨编码(stsd 里 sample entry 的四字符码,比较前统一转小写).
 *  这里是**白名单**:TrueHD(mlpa)/ AC-3(ac-3)/ E-AC3(ec-3)/ DTS 之类都不在里面.
 *  这类音轨浏览器的行为是"静默丢掉整条音轨"--画面照播,就是没声音,而且 <video> 不报错,
 *  用户只会以为文件坏了(报过的问题就是它).所以必须让它们走 ffmpeg 换成 AAC.
 *  用白名单而不是拉黑名单:以后撞上没见过的编码,默认当成"不能直出",不会再漏一遍. */
const MP4_NATIVE_AUDIO = new Set(['mp4a', 'opus', '.mp3']);   // .mp3 = MP4 里的 MPEG 音频(Chrome/Firefox/Safari 都认)

/** 按 box 头往下跳:只读 8~16 字节的头,返回 { type, abs, size, next }(abs/size 指**负载**).
 *  为什么不能把 moov 整个读进内存:实测本机那个 6GB 的 TrueHD remux,moov 有 **39MB**,
 *  其中音轨那一个 trak 就占 **38MB**(TrueHD 的访问单元特别多,stsz/stco 采样表能顶到几十 MB).
 *  老写法只读 moov 的前 8MB,走到第二个 trak 就"越界"把整趟扫描掐断了 --
 *  于是视频编码读得到,音轨编码永远读不到,刚好漏掉"有画无声"这一类故障. */
function boxAt(abs, off, end) {
  if (off + 8 > end) return null;
  const hdr = readChunkSync(abs, off, Math.min(16, end - off));
  if (!hdr || hdr.length < 8) return null;
  let size = hdr.readUInt32BE(0);
  const type = hdr.toString('latin1', 4, 8);
  let header = 8;
  if (size === 1) { if (hdr.length < 16) return null; size = Number(hdr.readBigUInt64BE(8)); header = 16; }
  else if (size === 0) size = end - off;
  if (size < header || off + size > end) return null;    // 长度非法 -> 停止这一层的扫描
  return { type, abs: off + header, size: size - header, next: off + size };
}

/** 在 [start, end) 这一层里找第一个 want 型 box(逐个跳过,不整段读) */
function seekBox(abs, start, end, want) {
  let off = start;
  while (off + 8 <= end) {
    const b = boxAt(abs, off, end);
    if (!b) return null;
    if (b.type === want) return b;
    off = b.next;
  }
  return null;
}

/** MP4/MOV 里第一条视频轨 + 第一条音频轨的编码(stsd 里 sample entry 的四字符码).
 *  用途:.mov/.mp4 里装 ProRes / MPEG-4 Part 2 / TrueHD 时浏览器直接播会失败
 *  (音轨那几种更是"有画无声"且不报错),列目录时就把 native 标对,点了直接走转封装.
 *  读不出来返回 { video: null, audio: null },调用方按"当它能播"兜底,不至于比以前更差.
 *  结果按 路径+大小+mtime 缓存:列目录是热路径,不能每次翻页都重读. */
const trackCache = new Map();

/** tkhd 的 width / height(16.16 定点:整数部分在高 16 位,所以除 65536)+ **旋转校正**.
 *
 *  布局(FullBox 的 version/flags 之后):
 *    v0:creation(4) + modification(4) + track_id(4) + reserved(4) + duration(4) = 20
 *       + reserved[2](8) + layer/alt_group/volume/reserved(8) + matrix(36) = 72
 *       → width 在负载偏移 76,height 在 80;matrix 从 40 开始
 *    v1:creation(8) + modification(8) + track_id(4) + reserved(4) + duration(8) = 32
 *       → width 在偏移 88,height 在 92;matrix 从 52 开始
 *
 *  旋转:matrix 是 9 个 16.16 定点数,按规范排成 [a b u; c d v; x y w].
 *  **只有 a≈0 且 d≈0 才是 90°/270° 旋转**,这时存储尺寸和视觉尺寸差 90°,要交换宽高
 *  (iPhone 竖屏录像常见:存储 1920×1080 + matrix 90°,视觉上是 1080×1920).
 *  ⚠ 不要用"b 或 c 非 0"当判据:transpose(a=0,d=0,b=1,c=1),reflect_x(a=1,d=-1),
 *  以及任意"镜像 + 轻微旋转"都满足它,那样会把镜像过的视频宽高也交换一次(正好反了).
 *  再叠一道 det = a*d - b*c(单位是 2^32,规范化成 +=1):真旋转 det≈+1,
 *  镜像 det≈-1 → 不动;投影仪之类畸变矩阵更不像旋转 → 也交给 ffprobe 兜底.
 *
 *  读不到 / 值荒谬(<=0 或 >65535,或旋转后越界)就返回 null,让上层走 ffprobe. */
function parseTkhdDims(hdr) {
  if (!hdr || hdr.length < 84) return null;
  const version = hdr[0];
  const base = version === 1 ? 88 : 76;
  if (hdr.length < base + 8) return null;
  const w = hdr.readUInt32BE(base) / 65536;
  const h = hdr.readUInt32BE(base + 4) / 65536;
  if (!(w > 0 && h > 0) || w > 65535 || h > 65535) return null;
  const mBase = version === 1 ? 52 : 40;
  // matrix 读不全(极短的假 tkhd)就当它没旋转:存储尺寸已经是合法值,保守返回它.
  if (hdr.length >= mBase + 36) {
    const a = hdr.readInt32BE(mBase);
    const b = hdr.readInt32BE(mBase + 4);
    const c = hdr.readInt32BE(mBase + 12);
    const d = hdr.readInt32BE(mBase + 16);
    const near0 = (v) => Math.abs(v) < 0.001 * 65536;
    if (near0(a) && near0(d) && !(near0(b) && near0(c))) {
      const det = (a * d - b * c) / 4294967296;      // 2^16 * 2^16 = 2^32
      if (Math.abs(det - 1) < 0.01) {
        const sw = Math.round(h);                     // 90°/270°:交换宽高
        const sh = Math.round(w);
        if (sw > 0 && sh > 0 && sw <= 65535 && sh <= 65535) return { width: sw, height: sh };
      }
    }
  }
  return { width: Math.round(w), height: Math.round(h) };
}

function readTkhdDimensions(abs, tkhd) {
  return parseTkhdDims(readChunkSync(abs, tkhd.abs, 96));
}

/** H.264 的 profile(avcC 的第二个字节 = AVCProfileIndication).
 *  **为什么必须读它**:High 10 / High 4:2:2 / High 4:4:4 的 sample entry 也写作 `avc1`,
 *  只比四字符码**根本看不出位深** -- Chrome/Edge 解不了 10-bit H.264,而服务端会把它判成
 *  "能直出"(实测 2026-10-17:`high10.mp4` -> native=true / plan=direct / lossy=false,
 *  走转封装时 `-c:v copy` 出来的产物仍是 yuv420p10le,却被 outPlayable 复核放行).
 *  读不出来返回 0 = 不做判断(与老行为一致). */
function mp4AvcProfile(abs, stsd, entrySize) {
  // 视频 sample entry(VisualSampleEntry)固定头 78 字节, 之后才是子 box(avcC 在这层)
  const start = stsd.abs + 16 + 78;
  const end = stsd.abs + 8 + entrySize;
  if (!(entrySize > 86) || start >= end) return 0;
  let off = start;
  while (off + 8 <= end) {
    const b = boxAt(abs, off, end);
    if (!b) break;
    if (b.type === 'avcC' && b.size >= 2) {
      const p = readChunkSync(abs, b.abs, 2);
      return (p && p.length >= 2) ? p[1] : 0;           // [0]=configurationVersion, [1]=profile_idc
    }
    off = b.next;
  }
  return 0;
}

/** MP4 音轨的真实声道数(2026-12-13).
 *
 *  两条来源, 按编码分路:
 *    AAC 系(mp4a)  esds -> DecoderSpecificInfo -> AudioSpecificConfig 的
 *                   channelConfiguration. 这是**权威**值.
 *   其余编码       AudioSampleEntry 的 channelcount(entry 负载 + 16).
 *                   TrueHD / DTS / AC-3 / ALAC 没有 esds, 只有这一个来源.
 *
 *  为什么不能一律用 channelcount: 2026-12-13 实测 7 部单声道 AAC, channelcount
 *  全是 2(编码器按"声道对"写), 而 ffprobe 说 1. 一律用会把 498 部单声道片标成 2.0,
 *  转封装时上混成 192k 立体声 -- 白占码率, 部分播放器下混还会变响度.
 *
 *  esds 解析失败一律退回 channelcount: 给个近似值也比给 0 好, 0 会让上层走
 *  "声道数读不出来"的降级分支(convertPlayable 里 srcCh = 0 -> -ac 2).
 *
 *  读不出来返回 0, 上层按"读不出"处理. */
function mp4AudioChannels(abs, stsd, entrySize, codec) {
  // AudioSampleEntry 固定头 28 字节(v0), QuickTime v1 多 16, v2 多 36.
  // 这段头在 entry 负载偏移 8 之后(前面是 6 字节 reserved + 2 字节 data_reference_index).
  const entryPayload = stsd.abs + 16;
  const readField = () => {
    const a = readChunkSync(abs, entryPayload + 16, 2);
    return (a && a.length >= 2) ? a.readUInt16BE(0) : 0;
  };
  const cc = String(codec || '').toLowerCase();
  const isAac = cc === 'mp4a';
  if (!isAac) return readField();
  const fromEsds = mp4AacChannels(abs, stsd, entrySize);
  return fromEsds > 0 ? fromEsds : readField();
}

/** 在 sample entry 里找 esds, 解出 AudioSpecificConfig 的 channelConfiguration.
 *  channelConfiguration 的取值 -> 声道数: 0 = 由 PCE 决定(读不出), 1..6 = 1..6,
 *  7 = 8 声道(7.1). 读不出来返回 0. */
function mp4AacChannels(abs, stsd, entrySize) {
  if (!(entrySize > 36)) return 0;
  const entryPayload = stsd.abs + 16;
  const end = stsd.abs + 8 + entrySize;
  // 固定头的长度按 AudioSampleEntry 的 version 决定(在负载 + 8 处, 2 字节)
  const vb = readChunkSync(abs, entryPayload + 8, 2);
  const ver = (vb && vb.length >= 2) ? vb.readUInt16BE(0) : 0;
  const fixed = ver === 1 ? 44 : (ver === 2 ? 64 : 28);
  let off = entryPayload + fixed;
  let guard = 0;
  while (off + 8 <= end && guard++ < 16) {
    const b = boxAt(abs, off, end);
    if (!b) break;
    if (b.type === 'esds' && b.size > 4) {
      const buf = readChunkSync(abs, b.abs, Math.min(b.size, 1024));
      return buf ? parseAscChannels(buf) : 0;
    }
    off = b.next;
  }
  return 0;
}

/** esds 负载 -> channelConfiguration. buf 从 esds 负载起点开始(含 version/flags 4 字节). */
function parseAscChannels(buf) {
  /* MPEG-4 描述符: tag(1 字节) + 变长长度(每字节 7 位, 最高位 1 表示还有后续) */
  const readDesc = (off, end) => {
    if (off + 2 > end) return null;
    const tag = buf[off];
    let p = off + 1, len = 0, n = 0;
    while (p < end && n < 4) {
      const b = buf[p++]; n++;
      len = (len << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    if (p + len > end) return null;
    return { tag, start: p, end: p + len };
  };
  let p = 4;                                     // 跳过 FullBox 的 version/flags
  const es = readDesc(p, buf.length);            // ES_Descriptor
  if (!es || es.tag !== 0x03) return 0;
  let q = es.start + 2;                          // ES_ID(2)
  if (q >= es.end) return 0;
  const flags = buf[q]; q++;
  if (flags & 0x80) q += 2;                      // dependsOn_ES_ID
  if (flags & 0x40) { if (q >= es.end) return 0; q += 1 + buf[q]; }   // URL 串
  if (flags & 0x20) q += 2;                      // OCR_ES_Id
  const dcd = readDesc(q, es.end);               // DecoderConfigDescriptor
  if (!dcd || dcd.tag !== 0x04) return 0;
  // objectTypeIndication(1) + streamType/upStream/reserved(1) + bufferSizeDB(3)
  //   + maxBitrate(4) + avgBitrate(4) = 13
  const dsi = readDesc(dcd.start + 13, dcd.end); // DecoderSpecificInfo
  if (!dsi || dsi.tag !== 0x05) return 0;
  /* AudioSpecificConfig 的位流: audioObjectType(5) [+6 if 31]
     + samplingFrequencyIndex(4) [+24 if 15] + channelConfiguration(4) */
  let bitPos = 0;
  const readBits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const idx = dsi.start + (bitPos >> 3);
      if (idx >= dsi.end) return -1;
      v = (v << 1) | ((buf[idx] >> (7 - (bitPos & 7))) & 1);
      bitPos++;
    }
    return v;
  };
  const aot = readBits(5);
  if (aot < 0) return 0;
  if (aot === 31) readBits(6);
  const sfi = readBits(4);
  if (sfi < 0) return 0;
  if (sfi === 15) readBits(24);
  const cfg = readBits(4);
  if (cfg <= 0) return 0;
  return cfg === 7 ? 8 : cfg;                    // 7 = 8 声道; 其余取值等于声道数
}

function mp4Tracks(abs, st) {
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  const hitCache = trackCache.get(key);
  if (hitCache) return hitCache;
  const out = { video: null, audio: null, vprofile: 0, width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
  const moov = mp4TopBox(abs, st, 'moov');
  if (moov) {
    const end = moov.abs + moov.size;
    let off = moov.abs;
    while (off + 8 <= end) {
      const trak = boxAt(abs, off, end);
      if (!trak) break;
      off = trak.next;                                   // 先推进,后面 continue 才安全
      if (trak.type !== 'trak') continue;
      const mdia = seekBox(abs, trak.abs, trak.abs + trak.size, 'mdia');
      if (!mdia) continue;
      const mdiaEnd = mdia.abs + mdia.size;
      const hdlr = seekBox(abs, mdia.abs, mdiaEnd, 'hdlr');
      if (!hdlr) continue;
      // hdlr: version/flags(4) + pre_defined(4) + handler_type(4)
      const h = readChunkSync(abs, hdlr.abs + 8, 4);
      if (!h || h.length < 4) continue;
      const handler = h.toString('latin1', 0, 4);
      const slot = handler === 'vide' ? 'video' : (handler === 'soun' ? 'audio' : null);
      // 逐层往下钻:minf -> stbl -> stsd(每一层都在**上一层范围内**找)
      const minf = seekBox(abs, mdia.abs, mdiaEnd, 'minf');
      if (!minf) continue;
      const stbl = seekBox(abs, minf.abs, minf.abs + minf.size, 'stbl');
      if (!stbl) continue;
      const stsd = seekBox(abs, stbl.abs, stbl.abs + stbl.size, 'stsd');
      if (!stsd) continue;
      // stsd 负载:version/flags(4) + entry_count(4) + [size(4) + 四字符码(4)]
      const e = readChunkSync(abs, stsd.abs + 8, 8);
      const codec = (e && e.length >= 8 && e.readUInt32BE(0) >= 8) ? e.toString('latin1', 4, 8) : null;
      if (!slot) {                                       // 字幕轨:只要个数和编码(给 3.3 的提示用)
        if (handler === 'text' || handler === 'sbtl' || handler === 'subt') {
          out.subCount++;
          if (codec && out.subs.length < 4) out.subs.push(codec.toLowerCase());
        }
        continue;
      }
      // 音轨条数(4.x 多音轨选择用):只数个数, 编码/声道仍然只取第一条.
      // probeAudioInfo 拿它决定"要不要问 ffprobe"(==1 就不问)
      if (slot === 'audio') out.audioCount = (out.audioCount || 0) + 1;
      if (out[slot]) continue;                           // 这类轨已经拿到一条了
      // 视频轨顺手读一次 tkhd 的宽高(像素尺寸只有 tkhd 里最省事;<video> 自己解析得到,
      // 但服务端要提前告诉面板).
      if (slot === 'video' && (!out.width || !out.height)) {
        const tkhd = seekBox(abs, trak.abs, trak.abs + trak.size, 'tkhd');
        if (tkhd) {
          const dim = readTkhdDimensions(abs, tkhd);
          if (dim) { out.width = dim.width; out.height = dim.height; }
        }
      }
      out[slot] = codec;
      // 视频轨顺手读一次 avcC 的 profile:High 10 这类"四字符码看不出,浏览器却解不了"的规格
      // 全靠它才能判出来(见 mp4AvcProfile 上面那段).
      if (slot === 'video' && !out.vprofile) {
        const entrySize = (e && e.length >= 8) ? e.readUInt32BE(0) : 0;
        const prof = mp4AvcProfile(abs, stsd, entrySize);
        if (prof) out.vprofile = prof;
      }
      // 音轨顺手读一次声道数(2026-12-13 修:原来读的是 stsd.abs + 16, 恒为 0).
      //
      // ⚠ 坐标系要说清, 这一段历史上就错在这里:
      //   stsd.abs        = stsd **负载**起点(seekBox 返回的 abs 已经是负载, 不是 box 头)
      //   stsd.abs + 8    = 第一条 sample entry 的 size 字段
      //   stsd.abs + 16   = sample entry **负载**起点  <- 原代码把它当成了 channelcount 的位置
      //   stsd.abs + 32   = AudioSampleEntry 的 channelcount(负载 + 16)
      //   原代码读的 +16 是 entry 负载 + 0, 那是 6 字节 reserved, 恒为 0.
      //   后果: 单音轨 MP4 的 channels 恒 0 -> convertPlayable 的 srcCh = 0 ->
      //   走 -ac 2 分支, 5.1/7.1 源被静音下混成立体声, 而那段注释明确说不许这样做.
      //
      // ⚠ 但 +32 也不是权威: AAC 的 AudioSampleEntry.channelcount 常被写成 2
      //   (2026-12-13 实测 7 部单声道 AAC, channelcount 全是 2, ffprobe 说 1).
      //   真实声道数在 esds -> DecoderSpecificInfo -> AudioSpecificConfig.
      //   所以分两条路: AAC 系读 esds, 其余编码(TrueHD/DTS/AC-3/ALAC)读 channelcount.
      //   esds 读不出来时退回 channelcount(宁可给个近似值, 也不要给 0 --
      //   0 会让上层走"声道数读不出来"的降级分支).
      if (slot === 'audio' && !out.channels) {
        const entrySize = (e && e.length >= 8) ? e.readUInt32BE(0) : 0;
        out.channels = mp4AudioChannels(abs, stsd, entrySize, codec);
      }
      // ⚠ 这里**不能**提前收工.曾经写的是"video+audio 都齐了(且还没见过字幕轨)就 break",
      // 理由看着很顺(别再看后面的轨),实测却是错的:字幕轨在文件里几乎总是排在最后
      // (ffmpeg/mkvmerge 写出来的都是 video, audio, subtitle 这个顺序),拿到 audio 那一刻
      // subCount 还是 0,于是这一 break 正好把字幕轨整个跳过去 -- 抽字幕的功能就此永远报"没有字幕轨".
      // moov 里的 trak 一共也就几条,把它们走完的成本可以忽略,所以干脆不设提前退出.
    }
  }
  if (trackCache.size > 500) evictOldest(trackCache, 500);
  trackCache.set(key, out);
  return out;
}

const MP4_FAMILY = new Set(['.mp4', '.m4v', '.mov', '.m4a', '.3gp']);

/** H.264 里浏览器解不了的 profile(avcC 的 AVCProfileIndication 值):
 *  110 = High 10,122 = High 4:2:2,144 = High 4:4:4,244 = High 4:4:4 Predictive.
 *  它们的 sample entry 同样是 `avc1`,所以**只能**靠 profile 判;10-bit H.264 在
 *  Chrome/Edge 上是黑屏(不是"画质差一点"),必须让它走第 3 档重编码成 8-bit. */
const AVC_BAD_PROFILE = new Set([110, 122, 144, 244]);

/** 视频轨能不能让浏览器直出:只看**编码白名单**.
 *  ⚠ 这里**故意不看 H.264 的 profile/位深**(2026-10-17 实测后回滚过一次,别再改回去):
 *    `avc1.6E001E`(High 10)在本机 Chrome 上 canPlayType 回 "probably",WebCodecs 回
 *    SUPPORTED,真放一段 320x240 的 High 10 MP4 也能出画面(readyState=4)--
 *    也就是说现代 Chrome 的**软件** H.264 解码器是能吃 10-bit 的.
 *    一度按"10-bit 一定播不了"把它判成要重编码, 结果是给用户白转一遍(又慢又有损).
 *    真正的判据只能来自**客户端自己**(它解不出来会 video.error, 见前端那条 force 兜底).
 *  位深/规格的判断留着给"提示"用(见 mp4Tracks 的 vprofile 与 fileinfo 的 videoProfileBad),
 *  别再拿它当"能不能直出"的判据. */
function videoTrackOk(video) {
  const c = String(video || '').toLowerCase();
  if (!c) return true;                                  // 读不出来:按老行为当它能播
  return MP4_NATIVE_CODECS.has(c);
}

/** 这个 H.264 的 profile 是不是"老/弱浏览器可能解不了"的那几种(High 10 / 4:2:2 / 4:4:4).
 *  只用于**提示**(fileinfo 的 videoProfileBad),不参与"能不能直出"的判断(见 videoTrackOk). */
function badAvcProfile(profileIdc) { return Boolean(profileIdc) && AVC_BAD_PROFILE.has(Number(profileIdc)); }

/** 这个 MP4/MOV 里的编码是不是浏览器都认(只管编码,不管扩展名/容器).
 *  读不出来(异常文件,分片 MP4,加密)就当它能播 -- 与老行为一致,不至于比以前更差. */
function mp4CodecsOk(abs, st) {
  const t = mp4Tracks(abs, st);
  if (t.video && !videoTrackOk(t.video)) return false;
  if (t.audio && !MP4_NATIVE_AUDIO.has(t.audio.toLowerCase())) return false;
  return true;
}

/* ------------------------------------ Matroska(MKV/WebM)与 MPEG-TS 的轨道编码
   为什么需要这一套:上面那套只认 MP4 的 box,可"有画无声"这一类(TrueHD / DTS)在 MKV 里
   更常见,而"网页播它到底会不会有损"是要**在打开视频那一刻**就回答的 --
   灯箱那颗"用播放器打开"按钮只在有损时才出现(A2),面板里的警告也要说准是哪一路有损(B4/B5).
   所以这里补一条**轻量嗅探**:不解析整个 EBML 树,只在文件头里找到 Tracks 元素,读每条
   TrackEntry 的 TrackType + CodecID.读不出来就返回 { video: null, audio: null },调用方按
   "未知"处理(先不显示按钮,等真转完再按实际档位回填,见 playStatus 的 lossy). */

/** EBML 的 ID(保留 marker 位,按原样比较;ID 最长 4 字节) */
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
    const end = sz.value < 0 ? buf.length : start + sz.value;
    if (end > buf.length) return null;            // 头 8MB 没读完这个元素,Tracks 可能还在后面
    if (id.value === MKV_SEGMENT) {
      let q = start;
      while (q < end) {
        const cid = ebmlId(buf, q);
        if (!cid) break;
        const csz = ebmlSize(buf, q + cid.len);
        if (!csz) break;
        const cstart = q + cid.len + csz.len;
        const csize = csz.value < 0 ? end - cstart : csz.value;
        if (csize < 0) break;
        if (cid.value === MKV_TRACKS) return { start: cstart, size: Math.min(csize, end - cstart) };
        q = cstart + csize;
      }
      return null;                                // Segment 里没有(或在 8MB 之外)
    }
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
  const out = { video: null, audio: null, width: 0, height: 0, subs: [], subCount: 0, audioCount: 0 };
  /* 把一份 mkvReadTracks 的结果累积进 out. 快速路径与旧的 8MB 路径共用这一份合并规则,
     保证两条路输出的字段集合与取值完全一致 (旧路径从来不输出 channels 字段, 字幕编码去重). */
  const merge = (got) => {
    if (!out.video && got.video) out.video = got.video;
    if (!out.audio && got.audio) out.audio = got.audio;
    if (got.audioCount > out.audioCount) out.audioCount = got.audioCount;   // 同上的"取最大值"
    if (!out.width && got.width) { out.width = got.width; out.height = got.height; }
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

/** MPEG-TS 的编码名(probeTs 用的是人话:'H.264' / 'AAC' / 'AC-3'...) -> MP4 四字符码 */
const TS_CODECS = {
  'h.264': 'avc1', 'hevc': 'hev1', 'aac': 'mp4a', 'latm aac': 'mp4a',
  'mpeg-1 audio': '.mp3', 'mpeg-2 audio': '.mp3',
  'ac-3': 'ac-3', 'e-ac-3': 'ec-3', 'dts': 'dtsc',
  'mpeg-4 video': 'mp4v', 'mpeg-2 video': 'mp2v', 'mpeg-1 video': 'mp1v',
};
function tsToMp4(name) {
  if (!name) return null;
  return TS_CODECS[String(name).toLowerCase()] || String(name);
}

/** 这个文件里第一条视频轨 + 第一条音频轨的编码 -- MP4 家族走 box 树,Matroska 走 EBML 嗅探,
 *  MPEG-TS 用 PMT(probeTs 已经解出来了).拿到的是**归一化后的 MP4 四字符码**,读不出来是 null. */
function mediaTracks(abs, st) {
  if (!st) return { video: null, audio: null, width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
  const ext = path.extname(abs).toLowerCase();
  if (MP4_FAMILY.has(ext)) return mp4Tracks(abs, st);
  if (ext === '.mkv' || ext === '.webm' || ext === '.mka') return mkvTracks(abs, st);
  if (ext === '.ts' || ext === '.m2ts' || ext === '.mts') {
    const p = probeFile(abs, st);
    // TS 的宽高在 H.264 / HEVC 的 SPS 里,probeTs 不解析它,只能靠 ffprobe 兜底
    // channels 同理给不出来(PMT 里没有):保持 0,调用方按"读不出"处理(音轨退回 -ac 2)
    // subCount 也是 0:TS 的字幕是 DSM-CC 私有流,PMT 里认不出,一律按"没字幕"处理.
    // audioCount 给 0(:读不出来):probeAudioInfo 看到 !=1 就会去问 ffprobe(PMT 里只有一条,
    // 但实际可能有多条, 只信 PMT 会把音轨菜单漏掉).
    return { video: tsToMp4(p.video), audio: tsToMp4(p.audio), width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
  }
  return { video: null, audio: null, width: 0, height: 0, channels: 0, subs: [], subCount: 0, audioCount: 0 };
}

/* ------------------------------------ 字幕(3.3)
   本项目**没有任何字幕播放功能**:convertPlayable 的 -map 明确不带字幕(见它上面那段注释),
   前端也没有字幕菜单.所以这里只做两件事:
   ① 把"这个文件里有几条字幕轨,是不是图片字幕"告诉前端(挂在 /api/fileinfo 上),
      让那种"浏览器里没字幕可看"的情况有个说法,而不是让用户以为文件坏了;
   ② 提供一条**按需**的抽取接口(/api/subtitle),把文本字幕落成旁路 .vtt 小文件缓存.
   ffmpeg 的 WebVTT 封装器只吃文本字幕:mov_text / S_TEXT/* / ASS 能转,
   S_HDMV/PGS,S_VOBSUB,dvd_subtitle 是位图,转出来是坏文件,必须提前拒掉(见 TEXT_SUBS). */

/** 这些是"能转成 WebVTT 的文本字幕"(归一化后的小写名字 + Matroska 的原始 CodecID) */
const TEXT_SUBS = new Set([
  'text', 's_text/utf8', 's_text/ascii', 's_text/ssa', 's_text/ass', 's_text/usf', 's_text/webvtt',
  'subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'tx3g', 'sami',
]);

/** 图片字幕:能认出来就明确拒绝(转不成文本,只能烧录,而烧录要重编码整片 -- 本项目不做) */
const BITMAP_SUBS = new Set(['s_hdmv/pgs', 's_vobsub', 's_dvd_subtitle', 'dvd_subtitle', 'hdmv_pgs_subtitle', 'pgssub']);

/** 这个字幕编码能不能抽成 .vtt(读不出来的一律当能试 -- 真失败时 ffmpeg 会报错,不留坏文件) */
function subToVtt(codec) {
  const c = String(codec || '').toLowerCase();
  if (!c) return { ok: true, why: '' };
  if (BITMAP_SUBS.has(c)) return { ok: false, why: 'image' };
  if (TEXT_SUBS.has(c)) return { ok: true, why: '' };
  return { ok: true, why: '' };
}

/** 字幕轨清单的缓存:文件身份 -> { subCount, subs }(见 probeSubInfo) */
const subInfoCache = new Map();

/** 字幕轨清单的**权威**口径:问 ffprobe,box 解析只当兜底.
 *
 *  为什么不能只信 box 解析(实测踩过):MP4 里 stsd 四字符码叫 'text',hdlr 也叫 'text' 的轨
 *  **未必**是 ffmpeg 认的字幕轨.某部电影.2023...-RELEASE.mp4
 *  的第 3 条 trak 就是这么一条**空壳**(stsd=text,stsz 里 12 个 24 字节样本,没有内容):
 *  box 解析数出"1 条字幕",界面于是给了字幕按钮,可 ffmpeg 把它当 data 轨(ffprobe 里
 *  codec_type=data/codec_name=bin_data),`-map 0:s:0` 当场报
 *  "Stream map '' matches no streams" -- 用户点了必然失败.
 *  `ffprobe -select_streams s` 就是 ffmpeg 自己的口径,所以以它为准.
 *
 *  只有 box 解析说"有字幕"时才 spawn(绝大多数文件一次都不问);结论按文件身份缓存;
 *  问不出来(没装 ffprobe / 超时 / 旧版本)就退回 box 解析的结果,而且**不缓存**下次再问. */
async function probeSubInfo(abs, st) {
  const box = mediaTracks(abs, st);
  const quick = {
    subCount: box.subCount || 0,
    // title: '' 是与下面 ffprobe 口径对齐用的占位(前端只拿它认简繁, 没有就当没有)
    subs: (box.subs || []).map((c, i) => ({ index: i, codec: c, image: BITMAP_SUBS.has(String(c).toLowerCase()), lang: 'und', title: '' })),
  };
  if (!quick.subCount) return quick;
  const key = subInfoKey(abs, st);
  const hit = subInfoCache.get(key);
  if (hit) return hit;
  const fp = ffprobePath(ffmpegPath());
  if (!fp) { subInfoCache.set(key, quick); return quick; }
  let txt = '';
  try {
    // json 版而不是 csv:字幕轨还要 language(前端 <track srclang> 用它, 见 attachSubTrack 的 opts).
    // MKV 的 Language(BCP-47)/MP4 的 mdhd(每字母 5 位打包)ffprobe 都归一化到 stream.tags.language
    // title 是 2026-10-19 加的: 容器 language 只到语种(chi/zho), **分不出简繁**,
    //   而流标题里常写"简体中文 / 繁中 / CHS&ENG" -- 前端只拿它判简繁, 不整句显示.
    //   ⚠ 别顺手把 disposition 也加进来: 那属于"默认/强制 badge"那条可选需求, 本轮不取就不用.
    txt = await runChild(fp, [
      '-v', 'error', '-select_streams', 's',
      '-show_entries', 'stream=index,codec_name:stream_tags=language,title',
      '-of', 'json', abs,
    ], 'ffprobe(字幕轨)', 30000, { out: true });
  } catch (e) {
    log('ffprobe 查字幕轨失败(先按 box 解析继续):', path.basename(abs), (e && e.message) || e);
    return quick;
  }
  let items = [];
  try {
    const j = JSON.parse(String(txt || '').trim() || '{}');
    const streams = Array.isArray(j.streams) ? j.streams : [];
    items = streams.map((s, i) => {
      const codec = String(s.codec_name || '').toLowerCase();
      return { index: i, codec, image: BITMAP_SUBS.has(codec), lang: langTag(s.tags && s.tags.language),
               title: String((s.tags && s.tags.title) || '') };
    });
  } catch (e) {
    log('ffprobe 字幕轨输出解析失败(先按 box 解析继续):', path.basename(abs), (e && e.message) || e);
    return quick;
  }
  const res = { subCount: items.length, subs: items };
  subInfoCache.set(key, res);
  if (subInfoCache.size > 500) evictOldest(subInfoCache, 500);
  return res;
}

function subInfoKey(abs, st) { return `${abs}|${st.size}|${Math.round(st.mtimeMs)}`; }

/** 忘掉某个文件的字幕结论:抽取时发现"ffmpeg 根本不认这条轨"就调它,
 *  下次 /api/fileinfo 会重新问一遍 ffprobe -- 界面上那颗按钮就自己消失了. */
function forgetSubInfo(abs, st) { subInfoCache.delete(subInfoKey(abs, st)); }

/** 浏览器能不能原样播这个视频文件(<video src> 直出,不走 ffmpeg).
 *  **必须连音轨一起看**:TrueHD / AC-3 / E-AC3 / DTS 这类音轨浏览器解不了,
 *  它的表现是"静默丢掉整条音轨"--画面照播,没声音,<video> 还不报错,
 *  用户只会以为文件坏了(本项目实测被报过的就是它).
 *  返回 false 时前端走 /api/play,服务端用 ffmpeg 换成"视频原样 + AAC 音轨"的 MP4
 *  (见 convertPlayable 的第 2 档).
 *  ⚠ audioIdx > 0 = 用户主动选了**非第一条**音轨:这时必须转封装(原文件直出的话
 *    <video> 只会播它自己挑的那一条, 用户点了等于没点).只有 ai=0 才允许直出. */
function rawPlayable(abs, st, audioIdx = 0) {
  if (audioIdx > 0) return false;
  if (!isNativeVideoExt(abs)) return false;
  // .webm/.ogv 没有 box 解析器,按扩展名信它(里面本来就是 VP8/VP9/AV1 + Opus/Vorbis)
  if (!st || !MP4_FAMILY.has(path.extname(abs).toLowerCase())) return true;
  return mp4CodecsOk(abs, st);
}

/** 这个文件的音轨清单(权威口径) + 记忆.
 *  为什么不让 mp4Tracks/mkvReadTracks 自己给出全部音轨:
 *    - box 解析只读第一条(见它们的 `if (out[slot]) continue`), 要数全得把每个 trak 都走一遍;
 *    - .ts/.avi/.wmv 连编码都给不出(PMT 里只有一条, AVI/WMV 压根没解析器).
 *  这和字幕那条路的结论一样:**ffprobe 才是权威**(它也是 `-map 0:a:N` 的口径).
 *  成本控制:只有"box 解析说不止一条音轨 / 一条都没读出来 / 这个容器读不了"时才 spawn,
 *  单音轨的常见文件一次都不问.结论按文件身份缓存(terminate = ffprobe 跑成了才缓存). */
const audioInfoCache = new Map();

/** ffprobe 的 codec_name -> MP4 四字符码(和 mediaTracks / MP4_NATIVE_AUDIO / outPlayable
 *  同一套口径).**必须归一化**:ffprobe 说的是 'aac'/'ac3',而白名单里是 'mp4a'/'ac-3',
 *  不换算的话"本来就是 AAC 的音轨"会被判成 audioBad -> 白跑一趟第 2 档(整片重写一遍).
 *  原始名字一起留着(codecName), 给前端菜单显示用. */
const FFPROBE_AUDIO_CC = {
  aac: 'mp4a', mp3: '.mp3', mp2: '.mp3', ac3: 'ac-3', eac3: 'ec-3',
  dts: 'dtsc', truehd: 'mlpa', mlp: 'mlpa', flac: 'flac', opus: 'opus',
  vorbis: 'vorb', alac: 'alac', pcm_s16le: 'lpcm', pcm_s24le: 'lpcm', pcm_s32le: 'lpcm',
};

async function probeAudioInfo(abs, st) {
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  const hit = audioInfoCache.get(key);
  if (hit) return hit;

  const box = mediaTracks(abs, st);
  const ext = path.extname(abs).toLowerCase();
  const needProbe = (ext === '.ts' || ext === '.m2ts' || ext === '.mts'
                  || ext === '.avi' || ext === '.wmv'
                  || box.audioCount !== 1);          // 0 条 / 多条 / 读不出来 -> 问 ffprobe
  let out = box.audio
    ? [{ index: 0, codec: box.audio, channels: box.channels || 0,
         channel_layout: '', lang: 'und', title: '', def: true, bitRate: 0 }]
    : [];
  let terminal = !needProbe;                          // 结论是不是"终局"(能不能缓存)

  if (needProbe) {
    const fp = ffprobePath(ffmpegPath());
    if (fp) {
      try {
        // ⚠ disposition 必须用 section 形式 `stream_disposition=default`;
        //   写成普通字段(stream=...,disposition)会被 ffprobe **静默忽略**(实测过).
        const txt = await runChild(fp, [
          '-v', 'error', '-select_streams', 'a',
          '-show_entries',
          'stream=index,codec_name,channels,channel_layout,bit_rate:stream_tags=language,title:stream_disposition=default',
          '-of', 'json', abs,
        ], 'ffprobe(音轨)', 30000, { out: true });
        const j = JSON.parse(String(txt || '').trim() || '{}');
        const streams = Array.isArray(j.streams) ? j.streams : [];
        out = streams.map((s, i) => {
          const raw = String(s.codec_name || '').toLowerCase();
          return {
            index: i,                                   // -map 0:a:N 里的 N(相对序号, 0 基)
            codec: FFPROBE_AUDIO_CC[raw] || raw,        // 归一化成 MP4 四字符码(判档位用)
            codecName: raw,                             // ffprobe 原始名(菜单显示用)
            channels: Number(s.channels) || 0,
            channel_layout: String(s.channel_layout || ''),
            lang: langTag(s.tags && s.tags.language),
            title: String((s.tags && s.tags.title) || ''),
            def: Number((s.disposition && s.disposition.default) || 0) === 1,
            // 码率(bps, ffprobe 原样; 前端自己换算成 kbps/Mbps). ⚠ 不是每条流都给:
            //   TrueHD/PCM 有时给, VBR 的 AAC 给的是标称值, 个别容器干脆没有 -> 一律 0, 别让界面写出 NaN.
            bitRate: Number(s.bit_rate) || 0,
            _streamIndex: Number(s.index),              // 全局流序号:只给排查用, 别传给 -map
          };
        });
        terminal = true;                                // ffprobe 跑成了:空结果(真没音轨)也算终局
      } catch (e) {
        log('ffprobe 查音轨失败(退回 box 解析, 不缓存):', path.basename(abs), (e && e.message) || e);
      }
    }
  }
  // 只给视频缓存:图片/音频也会走 /api/fileinfo, 别让它们把表冲掉
  if (terminal && kindOf(abs) === 'video') {
    if (audioInfoCache.size > 500) evictOldest(audioInfoCache, 500);
    audioInfoCache.set(key, out);
  }
  return out;
}

/** 忘掉某个文件的音轨结论.
 *  唯一的触发点: /api/play 转封装失败时错误里出现 `matches no streams` /
 *  `does not contain any stream` -- 那说明"清单是错的", 和 forgetSubInfo 一起清, 下次自己好. */
function forgetAudioInfo(abs, st) {
  audioInfoCache.delete(`${abs}|${st.size}|${Math.round(st.mtimeMs)}`);
}

/** 把请求里的 audio 参数夹到 [0, audios.length-1].
 *  audios 为空 -> 0(无声视频也允许播放, 只是没有音轨可选).
 *  ⚠ 越界**不返回 400**:400 会让前端走 loadOpenInfoFailed 兜底, 整片详情面板 N/A,
 *    字幕按钮一起消失(音频参数是前端自己传的, 换一部只有 1 条音轨的片就会越界). */
function clampAudioIdx(raw, audios) {
  const n = Math.max(1, (audios && audios.length) || 1);
  const want = Number(raw);
  if (!Number.isFinite(want)) return 0;
  const i = Math.max(0, Math.min(n - 1, Math.floor(want)));
  if (i !== want && want !== 0) log(`audio 参数越界: 请求 ${want}, 实际 ${i} (共 ${n} 条音轨)`);
  return i;
}

/** ffmpeg 转出来的这个文件,浏览器是不是真能播.
 *  **这一道复核不能省**:ffmpeg 很配合 -- 它能把 TrueHD 原样搬进 MP4 的 mlpa 盒,
 *  也能把 ProRes 塞进 MP4.两种情况都"转成功"了,但浏览器照样播不了(前者有画无声,
 *  后者直接报 DEMUXER_ERROR).所以每一档的产物都要按编码白名单复核,
 *  不通过的当成失败,继续往下一档退. */
function outPlayable(p, srcHadAudio) {
  try {
    const s = fs.statSync(p);
    if (!s.size) return false;
    const t = mp4Tracks(p, s);
    // 源有音轨,产物却没有:这是"有画无声"的另一种版本,必须当失败 --
    // "-map 0:a:0?" 里的 ? 让"源没有音轨"不报错,可源**有**音轨时它也照样不报错:
    // ffmpeg 会安静地不产出音频流,而 mp4CodecsOk 只看编码白名单,查不出"缺了一条流".
    // 必须排在 mp4CodecsOk 之前,因为它在轨读不出来时是当"能播"(见上面 mp4CodecsOk 的注释).
    if (srcHadAudio && !t.audio) return false;
    return mp4CodecsOk(p, s);
  } catch { return false; }
}

/** 探测一个文件(按扩展名分派),结果按 路径+大小+mtime 缓存 */
/** AVI(RIFF)的总时长:RIFF > LIST hdrl > avih 里的 dwMicroSecPerFrame * dwTotalFrames.
 *  时长本来就在文件开头那几百字节里, 以前 .avi 却只能靠 ffprobe(没装就没有时长角标). */
/* ==== raw files: 时长探测 ==== */
function riffDuration(buf) {
  if (buf.length < 12) return 0;
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'AVI ') return 0;
  let us = 0, frames = 0;
  const walk = (start, end) => {
    let p = start;
    while (p + 8 <= end) {
      const id = buf.toString('latin1', p, p + 4);
      const size = buf.readUInt32LE(p + 4);
      const body = p + 8;
      if (body + size > end) return;
      if (id === 'LIST' && buf.toString('latin1', body, body + 4) === 'hdrl') {
        walk(body + 4, Math.min(body + size, end));            // hdrl 里才有 avih
      } else if (id === 'avih' && size >= 24) {
        us = buf.readUInt32LE(body);
        frames = buf.readUInt32LE(body + 16);
      }
      if (us > 0 && frames > 0) return;
      p = body + size + (size & 1);                            // RIFF 的块按偶数字节对齐
    }
  };
  walk(12, buf.length);
  if (!(us > 0) || !(frames > 0)) return 0;
  const sec = (us * frames) / 1e6;
  return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
}

const ASF_HEADER_GUID = Buffer.from('3026b2758e66cf11a6d900aa0062ce6c', 'hex');
const ASF_FILEPROP_GUID = Buffer.from('a1dcab8c47a9cf118ee400c00c205365', 'hex');
/** WMV/ASF 的总时长:File Properties Object 的 Play Duration(100ns 单位) 减掉 Preroll(ms).
 *  不减 Preroll 的话每部片都会多报几秒(典型 3 秒), 进度条末端对不上. */
function asfDuration(buf) {
  if (buf.length < 80 || !buf.subarray(0, 16).equals(ASF_HEADER_GUID)) return 0;
  let p = 30;                                   // 头对象: 16(GUID) + 8(大小) + 4(个数) + 1 + 1
  while (p + 24 <= buf.length) {
    const size = Number(buf.readBigUInt64LE(p + 16));
    if (!(size >= 24) || p + size > buf.length) break;
    if (buf.subarray(p, p + 16).equals(ASF_FILEPROP_GUID) && size >= 24 + 64) {
      const body = p + 24;
      const play = Number(buf.readBigUInt64LE(body + 40));       // Play Duration, 100ns
      const preroll = Number(buf.readBigUInt64LE(body + 56));    // Preroll, ms
      if (!(play > 0)) return 0;
      const sec = play / 1e7 - preroll / 1000;
      return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
    }
    p += size;
  }
  return 0;
}

/** FLV 的总时长:头部之后第一个 script tag 的 onMetaData 里那个 duration(AMF0 double).
 *  这条是**启发式**(在头 1MB 里找 "duration" 再读它后面的 AMF0 number 标记 + 8 字节):
 *  找不到就返回 0, 上层照旧走 ffprobe -- 它只是"省一次 spawn", 不是唯一依据. */
function flvDuration(buf) {
  if (buf.length < 16 || buf.toString('latin1', 0, 3) !== 'FLV') return 0;
  const idx = buf.indexOf(Buffer.from('duration', 'latin1'));
  if (idx < 0 || idx + 9 > buf.length || buf[idx + 8] !== 0x00) return 0;
  const sec = buf.readDoubleBE(idx + 9);
  return (sec > 0 && sec < 7 * 24 * 3600) ? Math.round(sec * 1000) / 1000 : 0;
}

/** 只读文件头 + 一个"从头部算时长"的函数:AVI / ASF / FLV 共用(见上面三个).
 *  与 probeMkv 同一个形状, 好让 /api/probe 那条路不必为它写第二套分支. */
function probeHeaderOnly(abs, st, calc) {
  const head = readChunkSync(abs, 0, Math.min(st.size, 1024 * 1024));
  const sec = head ? calc(head) : 0;
  return {
    container: path.extname(abs).slice(1).toLowerCase(),
    streams: [],
    durationSec: sec > 0 ? sec : null,
    native: rawPlayable(abs, st, 0),
  };
}

/** 探测 Matroska/WebM:只读文件头(8MB,和 mkvTracks 同一个口径).
 *  时长直接从 Info/Duration 读出来(见 mkvHeaderDuration 那段)-- 这条**不需要 ffprobe**,
 *  所以没装 ffprobe 的机器上 .mkv 也能有时长角标与进度百分比.
 *  宽高/编码不在这里给:mediaTracks() 会读,而 /api/probe 只在该给的时候才调它(见那里的注释). */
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

function probeFile(abs, st) {
  const key = `${abs}|${st.size}|${Math.round(st.mtimeMs)}`;
  const hit = probeCache.get(key);
  if (hit) return hit;
  const ext = path.extname(abs).toLowerCase();
  // ⚠ Matroska 以前被分派给 probeTs(MPEG-TS 解析器):同步字节当然找不到,于是
  //   "容器认不出来 + 时长永远是 null",只能靠 ffprobe 兜底(见 2026-10-17 那次修复).
  //   AVI / WMV(ASF) / FLV 同理:时长都在文件头里, 各自一条只读头的路(见上面那三个函数).
  const isMkv = (ext === '.mkv' || ext === '.webm' || ext === '.mka');
  const isAsf = (ext === '.wmv' || ext === '.asf');
  const info = MP4_FAMILY.has(ext) ? probeMp4(abs, st)
    : (isMkv ? probeMkv(abs, st)
      : (ext === '.avi' ? probeHeaderOnly(abs, st, riffDuration)
        : (isAsf ? probeHeaderOnly(abs, st, asfDuration)
          : (ext === '.flv' ? probeHeaderOnly(abs, st, flvDuration) : probeTs(abs, st)))));
  if (probeCache.size > 500) evictOldest(probeCache, 500);
  probeCache.set(key, info);
  return info;
}

/** 探测 MPEG-TS:同步偏移,PAT/PMT 里的编码,时长,第一帧时间戳 */
function probeTs(abs, st) {
  const head = parseTsChunk(readChunkSync(abs, 0, Math.min(st.size, 4 * 1024 * 1024)));
  const info = {
    container: head.sync >= 0 ? 'mpegts' : path.extname(abs).slice(1).toLowerCase(),
    streams: head.streams,
    durationSec: null,
  };
  if (head.sync >= 0) {
    const tailStart = Math.max(0, st.size - 4 * 1024 * 1024);
    const tail = tailStart > 0 ? parseTsChunk(readChunkSync(abs, tailStart, 4 * 1024 * 1024)) : head;
    // 优先用 PTS(媒体时间轴就是它),没有 PTS 才退到 PCR:
    // 已知 PCR 载体就只用它(pcr),PMT 没解析出来时用兜底的 pcrAny(可能混入别的节目,
    // 但总比完全没有时长好).
    const usePts = head.ptsMin !== null;
    const first = usePts ? head.ptsMin : (head.pcrMin !== null ? head.pcrMin : head.pcrAnyMin);
    const last = usePts ? tail.ptsMax : (tail.pcrMax !== null ? tail.pcrMax : tail.pcrAnyMax);
    // 第一帧的时间戳(秒,保留 4 位小数):TS 的时间戳常常不是从 0 开始,
    // 浏览器用 MSE 播时把它当成"当前进度",于是 currentTime=0 会落在缓冲区间**之前**,
    // 画面永远停在 HAVE_METADATA(实测就是这个原因).前端拿这个值设
    // SourceBuffer.timestampOffset 把时间轴挪到 0,进度条和拖动才正常.
    if (first !== null) info.startSec = Number((first / 90000).toFixed(4));
    if (first !== null && last !== null) {
      let d = last - first;
      if (d < 0) d += 0x200000000;                  // 33 位回绕(约 26.5 小时)
      const sec = Math.round(d / 90000);
      if (sec > 0 && sec < 24 * 3600) info.durationSec = sec;
    }
  }
  // 按 PMT 里登记的 stream_type 分流,别拿 codec 名字做正则匹配:
  // /MPEG/ 这种写法会把 'MPEG-1 audio' 也当成视频轨(audio 排在 video 前面时,
  // info.video 会变成 'MPEG-1 audio',于是本来能走 MSE 的 TS 被误判成"浏览器解不了").
  const v = info.streams.find((s) => TS_VIDEO_TYPES.has(s.type));
  const a = info.streams.find((s) => TS_AUDIO_TYPES.has(s.type));
  info.video = v ? v.codec : null;
  info.audio = a ? a.codec : null;
  // MSE(video/mp2t)只能吃 H.264 + AAC 那套
  info.msePlayable = info.container === 'mpegts' && info.video === 'H.264'
    && (!info.audio || ['AAC', 'LATM AAC', 'MPEG-1 audio', 'MPEG-2 audio'].includes(info.audio));
  return info;
}

// --------------------------------------------------------------- raw files

/** 同一个文件的 ETag:大小 + 修改时间足够判断"变没变" */
/* ==== utilities: Range / HTTP 响应 ==== */
function etagOf(st) {
  return `W/"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
}

/** 解析 Range 头.返回 { ranges: [[s,e],...] },'invalid' 或 null(没写/看不懂) */
function parseRanges(header, size) {
  const spec = String(header).trim();
  if (!/^bytes=/i.test(spec)) return null;                 // 别的单位:按 RFC 忽略
  const parts = spec.slice(6).split(',');
  if (parts.length !== 1) return { ranges: [], multi: true }; // 多段:本服务只回整份(合法)
  const m = /^(\d*)-(\d*)$/.exec(parts[0].trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  let start, end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';   // bytes=-0 也是不合法的
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return 'invalid';
  return { ranges: [[start, end]] };
}

function serveRaw(req, res, abs, download) {
  let st;
  try { st = fs.statSync(abs); } catch { return sendError(res, 404, '文件不存在'); }
  if (st.isDirectory()) return sendError(res, 400, '这是一个文件夹');

  const type = mimeOf(abs);
  const etag = etagOf(st);
  const lastMod = new Date(st.mtimeMs).toUTCString();
  const headers = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=300',
    'Last-Modified': lastMod,
    'ETag': etag,
  };
  if (download) {
    const name = path.basename(abs);
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
  }

  // 没变就直接 304,省掉整段传输(图片/视频刷新时最明显)
  const inm = String(req.headers['if-none-match'] || '');
  if (inm && inm.split(',').some((t) => t.trim() === etag)) {
    res.writeHead(304, { 'ETag': etag, 'Last-Modified': lastMod, 'Cache-Control': headers['Cache-Control'] });
    return res.end();
  }

  const range = req.headers.range;
  let start = 0, end = st.size - 1, status = 200;
  if (range) {
    // If-Range 不匹配 = 客户端手上的那份已经过期,按整份重发
    const ifRange = String(req.headers['if-range'] || '').trim();
    const rangeOk = !ifRange || ifRange === etag || ifRange === lastMod;
    if (rangeOk) {
      const parsed = parseRanges(range, st.size);
      if (parsed === 'invalid') {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}`, 'ETag': etag });
        return res.end();
      }
      if (parsed && parsed.ranges.length === 1) {
        [start, end] = parsed.ranges[0];
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
      }
    }
  }
  headers['Content-Length'] = end - start + 1;

  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  // 0 字节文件:end 会算成 -1,createReadStream 直接抛 ERR_OUT_OF_RANGE,
  // 而响应头已经发出去了 -> 客户端看到的是断流.这里正常收尾.
  if (!st.size) return res.end();

  const stream = fs.createReadStream(abs, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

/** 请求内的分阶段计时.以前日志里只有一个总 ms,于是"到底是 stat 慢还是读尺寸慢"
 *  只能靠猜(冷盘 7.2 秒那次就没人能说清两段各占多少).现在每个阶段各记一段,
 *  跟着总耗时一起打在那一行日志后面:readdir=2ms stat=6100ms dim=1200ms gzip(600613->85321)=14ms
 *  marks 只挂在"主动开始记"的请求上(见 /api/list),普通请求还是干干净净一行. */
function markPhase(res, name) {
  const now = Date.now();
  const from = res.__phaseAt || res.__t0 || now;
  res.__phaseAt = now;
  if (!res.__marks) res.__marks = [];
  res.__marks.push(`${name}=${now - from}ms`);
}

function sendJson(res, status, obj, opts) {
  const o = opts || {};
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': o.cache || 'no-store',
  };
  if (o.etag) headers['ETag'] = o.etag;
  // 没变就 304.这一步故意放在 JSON.stringify **之前**:大目录那份 600 KB 的对象图
  // 序列化一遍要几毫秒,既然什么都不发,就没必要先把它变成字符串再扔掉.
  if (o.etag && o.req) {
    const inm = String(o.req.headers['if-none-match'] || '');
    if (inm && inm.split(',').some((t) => t.trim() === o.etag)) {
      // 同一个 URL 有"压/不压"两种表示,304 也照样要带上 Vary
      headers['Vary'] = 'Accept-Encoding';
      if (res.__marks && res.__marks.length) markPhase(res, '304');
      res.writeHead(304, headers);
      return res.end();
    }
  }
  const raw = Buffer.from(JSON.stringify(obj));
  if (res.__marks && res.__marks.length) markPhase(res, 'json');
  // gzip:JSON 全是大片重复的字段名 + 中文路径,压缩比很高
  // (实测那个 3525 条的大目录:606,310 B -> 53,133 B,压掉 91%)
  // 只有客户端明确说支持 gzip 才压;压完没变小就发原文(小响应有时会这样).
  if (o.req && raw.length >= GZIP_MIN_BYTES) {
    // 只要"这一份可能会被压",Vary 就得在:同一个 URL 会有两种表示(压/不压),
    // 缓存和中间代理必须按它分开存,否则可能把 gzip 的那份发给不支持 gzip 的客户端.
    headers['Vary'] = 'Accept-Encoding';
    const accept = String(o.req.headers['accept-encoding'] || '');
    if (/\bgzip\b/i.test(accept)) {
      let gz = null;
      try { gz = zlib.gzipSync(raw, { level: zlib.constants.Z_BEST_SPEED }); } catch { gz = null; }
      if (gz && gz.length < raw.length) {
        if (res.__marks && res.__marks.length) markPhase(res, `gzip(${raw.length}->${gz.length})`);
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = gz.length;
        res.writeHead(status, headers);
        return res.end(gz);
      }
    }
  }
  headers['Content-Length'] = raw.length;
  res.writeHead(status, headers);
  res.end(raw);
}

function sendError(res, status, msg) {
  sendJson(res, status, { error: msg });
}

/* ---------------- 请求计数 (/api/stats 的 reqTotal 与 requestsPerMin) ----------------
   纯内存, 不写盘, 不改变任何路由行为. 按 60 个一秒槽位记, 每个槽位只留当秒的计数:
     写   noteReqStat(pathname)     handle() 入口调一次
     读   reqStatsSnapshot()        最近 60 秒(含当前秒)各 key 之和
   有界: 路径先按白名单归并 (未知 /api 路径, 任意 404 探测都并进 (其他)),
   每个槽位里的 key 数再封顶 REQ_STAT_SLOT_MAX. 换着 query / 换着乱路径打都不会让计数涨内存.
   槽位按 sec % 60 复用, 新的一秒直接把旧槽换成空 Map. */
const REQ_STAT_WINDOW_SEC = 60;
const REQ_STAT_SLOT_MAX = 128;
const REQ_STAT_NAMED = new Set([
  '/', '/settings', '/app.css', '/favicon.svg', '/favicon.ico', '/file',
  '/cue-preview.mp4', '/cue-preview.vtt',
]);
const reqStatSlots = new Array(REQ_STAT_WINDOW_SEC).fill(null);
let reqStatTotal = 0;

/** 记一次请求. 只认 pathname, query (?sec= 等) 不进 key. 不抛错. */
function noteReqStat(pathname) {
  try {
    reqStatTotal++;
    const nowSec = Math.floor(Date.now() / 1000);
    const idx = nowSec % REQ_STAT_WINDOW_SEC;
    let slot = reqStatSlots[idx];
    if (!slot || slot.sec !== nowSec) {
      slot = { sec: nowSec, counts: new Map() };
      reqStatSlots[idx] = slot;
    }
    let key = String(pathname || '');
    if (!REQ_STAT_NAMED.has(key) && !/^\/api\/[a-z]+(?:\/[a-z]+)?$/.test(key)) key = '(其他)';
    if (!slot.counts.has(key) && slot.counts.size >= REQ_STAT_SLOT_MAX) key = '(其他)';
    slot.counts.set(key, (slot.counts.get(key) || 0) + 1);
  } catch { /* 计数失败不影响请求 */ }
}

/** 最近 60 秒的请求数: { '/api/list': 3, ... }. 只有非零项. */
function reqStatsSnapshot() {
  const out = {};
  const nowSec = Math.floor(Date.now() / 1000);
  for (const slot of reqStatSlots) {
    if (!slot || slot.sec > nowSec || slot.sec <= nowSec - REQ_STAT_WINDOW_SEC) continue;
    for (const [k, n] of slot.counts) out[k] = (out[k] || 0) + n;
  }
  return out;
}

// ------------------------------------------------------------------ routing

/** 请求来自哪个地址(只用于日志/限速,不当权限判断) */
function clientIp(req) {
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/** 改文件夹清单的接口只对本机开放,免得局域网里谁都能改 */
function isLocalRequest(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

/**
 * **只认本机**: 来源地址是本机, 且满足下面之一:
 *   ① 带上托盘从 local.token 里读到的令牌(X-Local-Token);
 *   ② 请求由**本机页面自己**发出(见 isLocalPageRequest).
 *
 * 只给"远程管理员也不该碰"的接口用, 目前**只有一个**: /api/browse. 理由是它跟"能不能改配置"
 * 不是一类事 -- 它会把服务器整块磁盘的目录名列出来, 那是这台电脑的隐私; 而改配置(共享文件夹/
 * 用户/主题/缓存)本来就是管理员该能做的事, 远程登录后照做即可, 那些接口走 requireAdmin.
 *
 * 为什么还要 ② 这一层: 只看 remoteAddress 是不够的 -- 受害者的浏览器发出的请求, 对端地址同样
 * 是 127.0.0.1, 随便一个网页就能 POST 过来(CSRF). 所以除了"来自本机", 还要"这请求是本机页面发的".
 *
 * ⚠ 2026-10-21 之前这个函数叫 requireLocalAdmin, 与上面那条注释里删掉的同名壳子撞了名字 --
 *   同名函数后者覆盖前者, 于是它当年"顺手"把 6 个配置接口也一起锁成了只认本机. 现在改名,
 *   谁想用严格的就得写 requireLocalPage, 看名字就知道自己在收紧. */
function requireLocalPage(req) {
  if (!isLocalRequest(req)) return false;
  if (localToken && req.headers['x-local-token'] === localToken) return true;
  return isLocalPageRequest(req);
}

/**
 * "这个请求是本机页面自己发的" -- 网页设置页走这条,拿不到令牌也不影响.
 *
 * 为什么不让托盘把令牌交给页面:令牌一旦进了浏览器就长期驻留(sessionStorage /
 * 历史记录 / 扩展都能读到),而它等价于本机全部管理权限;而页面其实**不需要**它,
 * 需要的只是"证明这次请求来自我自己发的那个页面".
 *
 * 三个判据必须一起看,少一个都是洞:
 *  * Host 必须是回环别名.只比"Origin 与 Host 相同"会中 DNS rebinding:
 *    evil.com 解析到 127.0.0.1 之后,Origin 和 Host 都成了 http://evil.com:8787,
 *    自洽但非法.所以先钉死 Host 是 127.0.0.1 / localhost / [::1].
 *  * Sec-Fetch-Site 优先:它是浏览器给的**页面 JS 改不了**的信号.
 *    有它就只认它(same-origin 放行,其余一律否),不再看 Origin/Referer.
 *  * Origin / Referer 兜底:老浏览器(Safari < 16.4)没有 Sec-Fetch-*.
 *    POST 一定带 Origin;GET 至少带 Referer(GET 跨站不会带 Origin,所以必须有 Referer 这条路).
 * 三个头都没有(比如 curl)就不放行 -- 那种场景本来就该用令牌.
 *
 * 注意这条路**不会**让手机能改配置:isLocalRequest 先把它挡掉了(手机的来源是局域网 IP).
 */
function isLocalPageRequest(req) {
  if (!isLocalRequest(req)) return false;
  const host = String(req.headers.host || '').toLowerCase();
  const hostName = host.replace(/:\d+$/, '');
  if (hostName !== '127.0.0.1' && hostName !== 'localhost' && hostName !== '[::1]' && hostName !== '::1') {
    return false;
  }
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site) return site === 'same-origin';
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin) return origin === `http://${host}` || origin === `https://${host}`;
  const ref = String(req.headers.referer || '').toLowerCase();
  if (!ref) return false;
  return ref.startsWith(`http://${host}/`) || ref === `http://${host}`
    || ref.startsWith(`https://${host}/`) || ref === `https://${host}`;
}

/**
 * 直链令牌:(相对路径, 文件大小, mtime) 派生出来的短哈希,只对这一个文件有效.
 * 手机上的 VLC / 本机上的播放器没有浏览器那份会话,拿不了 Basic 认证,
 * 又不能让 /file 对所有人敞开(那等于把整个库送出去),所以每条直链签一把
 * 只能开这一个文件的钥匙;文件一改(改名/替换/重新压制)旧钥匙自动失效.
 * 密钥存在数据目录里,重启服务不会让刚给出去的直链失效.
 */
const FILE_TOKEN_KEY_FILE = path.join(DATA_DIR, 'file-token.key');
let fileTokenKey = '';
/* ==== raw files: 直链签名 ==== */
function fileTokenSecret() {
  if (fileTokenKey) return fileTokenKey;
  try {
    const s = fs.readFileSync(FILE_TOKEN_KEY_FILE, 'utf8').trim();
    if (s.length >= 32) { fileTokenKey = s; return fileTokenKey; }
  } catch { /* 第一次运行,下面生成 */ }
  fileTokenKey = crypto.randomBytes(24).toString('hex');
  try {
    fs.mkdirSync(path.dirname(FILE_TOKEN_KEY_FILE), { recursive: true });
    fs.writeFileSync(FILE_TOKEN_KEY_FILE, fileTokenKey, { encoding: 'utf8', mode: 0o600 });
    log('已生成直链密钥 file-token.key');
  } catch (e) {
    log('写 file-token.key 失败(服务一重启,之前给出过的直链就失效):', e.message);
  }
  return fileTokenKey;
}

/** 钥匙里的"签发者标记":本机(null)用 '~',否则是用户名做 base64url.
 *  为什么必须在钥匙里带上它:校验方要用**同一个用户**重算哈希,而哈希本身取不出用户名.
 *  改标记或改 rel 都会让哈希对不上,伪造不出别人的直链;Guest 原样使用 ain 分享的直链时,
 *  校验用的正是 ain,依旧放行 -- 直链就是"分享链接",谁拿到谁能看. */
function fileTokenTag(user) {
  if (user === null || user === undefined || user === '') return '~';
  return Buffer.from(String(user), 'utf8').toString('base64url');
}

function fileToken(rel, st, user) {
  const h = crypto.createHash('sha1')
    .update('file|' + fileTokenSecret() + '|' + rel + '|' + st.size + '|' + Math.round(st.mtimeMs)
            + '|' + (user || ''))
    .digest('hex').slice(0, 32);
  return fileTokenTag(user) + '.' + h;
}

/** 校验直链令牌.通过返回 { user }(user = 签发时的那个人),否则 null.
 *  顺手再 stat 一次:文件被换掉(改名 / 重新压制)旧钥匙当场作废.
 *  注意这一处的 abs 走 unfiltered:权限判定由后面的 canAccess(rel, user) 单独做,
 *  混在一起的话"用户看不该看"和"路径不存在"会变成同一个 null,日志里分不出来. */
async function fileTokenOk(rel, k) {
  if (!rel || !k) return null;
  const s = String(k);
  const dot = s.lastIndexOf('.');
  if (dot <= 0 || dot === s.length - 1) return null;   // 旧格式(纯哈希,没有 '.')一律作废
  const tag = s.slice(0, dot);
  let user = null;
  if (tag !== '~') {
    try { user = Buffer.from(tag, 'base64url').toString('utf8'); } catch { return null; }
    if (!user) return null;
  }
  const abs = resolvePathUnfiltered(rel);
  if (!abs) return null;
  let st;
  try { st = await fsp.stat(abs); } catch { return null; }
  if (!st.isFile()) return null;
  if (!canAccess(rel, user)) { logDenied(user, rel); return null; }
  const want = Buffer.from(fileToken(rel, st, user), 'utf8');
  const got = Buffer.from(s, 'utf8');
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  return { user };
}

function readJsonBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    // 客户端中途断开时 end 永远不会触发,Promise 不 settle 就会一直挂着(占用闭包和 socket)
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const done = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const onData = (c) => {
      if (settled) return;
      size += c.length;
      if (size > limit) {
        // 注意:这里**不能 req.destroy()**.直接拆 socket 的话,调用方紧接着写的
        // sendError(res, 400, '请求体过大') 到不了客户端,客户端只会看到连接被重置
        // (托盘拿到的是"基础连接已经关闭"而不是这句人话).
        // 正确做法:立刻失败 + 释放已缓冲的数据,然后把剩下的字节读掉,让 'end' 正常触发.
        fail(new Error('请求体过大'));
        chunks.length = 0;
        req.off('data', onData);
        req.on('data', () => {});       // 排空剩余数据,别让 socket 卡住
        return;
      }
      chunks.push(c);
    };
    req.on('data', onData);
    req.on('end', () => {
      try { done(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { fail(new Error('不是合法的 JSON')); }
    });
    req.on('error', (e) => fail(e));
    req.on('aborted', () => fail(new Error('客户端中断了请求')));
    req.on('close', () => { if (!req.readableEnded) fail(new Error('客户端中断了请求')); });
  });
}

/** 本机的局域网访问地址(给页面显示"手机用这个打开").
 *  以前只有托盘菜单里的"复制局域网地址"能拿到,网页设置页要显示同一个东西,
 *  所以在服务端算一次.只挑非回环 IPv4,私网段(192.168/10/172.16-31)排前面 --
 *  一台机器上常常同时有 WSL / Docker / Hyper-V 的虚拟网卡,那些地址手机连不上,
 *  排在前面只会让用户复制到一个打不开的地址. */
function lanUrls() {
  const list = [];
  try {
    for (const [iface, addrs] of Object.entries(os.networkInterfaces() || {})) {
      for (const a of addrs || []) {
        if (a.family !== 'IPv4' || a.internal) continue;
        list.push({ iface, address: a.address });
      }
    }
  } catch { /* 取不到就当没有 */ }
  const priv = (ip) => /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
  // 排序稳定:私网段优先,其次按接口名,免得同一台机器每次刷新顺序都不一样
  list.sort((x, y) => (priv(y.address) ? 1 : 0) - (priv(x.address) ? 1 : 0) || x.iface.localeCompare(y.iface));
  return list.map((x) => `http://${x.address}:${PORT}/`);
}

/** 虚拟根:把所有已配置的文件夹当作"文件夹"列出来.
 *  list 传"这个用户看得见的那些"(见 rootsFor);withAbs=false 时不回磁盘绝对路径. */
async function listRoots(list, withAbs = true) {
  // 也走并发上限:根目录通常只有一两个,但要是有人配了 30 个,
  // 30 个 stat + 30 个 findCover(每个一次 readdir)同时打出去没必要.
  return mapLimit(list || getRoots(), 8, async (r) => {
    let st = null;
    try { st = await fsp.stat(r.path); } catch { /* 可能离线 */ }
    const isDir = Boolean(st && st.isDirectory());
    const entry = {
      name: r.name,
      rel: r.name,
      dir: true,
      kind: 'dir',
      ext: '',
      size: 0,
      mtime: st ? st.mtimeMs : 0,
      isRoot: true,
      missing: !isDir,
      absPath: withAbs ? r.path : undefined,
    };
    // 首页上这些根文件夹也用同一套规则找缩略图
    if (isDir) {
      const cover = await findCover(r.path);
      if (cover) entry.cover = cover;
    }
    return entry;
  });
}

/**
 * 网页登录: 校验账号密码, 通过就发一张 HttpOnly cookie.
 * 失败同样计入 authBackoff, 免得登录表单变成不限速的猜密码入口.
 */
/* ==== 路由 ==== */
async function handleContentLogin(req, res) {
  getUsers();
  if (usersBroken) return sendJson(res, 503, { error: '用户配置损坏, 请到运行服务的那台电脑修复 users.json' });
  const list = getUsers();
  if (!list.length) return sendJson(res, 403, { error: '尚未配置任何账号, 请先在设置页添加' });

  const ip = clientIp(req);
  if (authBackoffMs(ip) > 0) return sendJson(res, 429, { error: '尝试过于频繁, 请稍后再试' });

  let body;
  try { body = await readJsonBody(req); }
  catch (e) { return sendJson(res, 400, { error: '请求格式不正确' }); }

  const name = String((body && body.name) || '').trim();
  const password = String((body && body.password) || '');
  if (!name || !password) return sendJson(res, 400, { error: '用户名和密码都要填' });

  const rec = findUser(name);
  if (!rec || !(await verifyUser(list, name, password))) {
    noteAuthFail(ip);
    return sendJson(res, 401, { error: '用户名或密码不正确' });
  }
  clearAuthFail(ip);
  const sid = createContentSession(rec, req);
  res.setHeader('Set-Cookie', contentCookie(sid, Math.floor(CONTENT_IDLE_MS / 1000)));
  return sendJson(res, 200, { ok: true, user: rec.name, role: normRole(rec.role) });
}

async function handle(req, res) {
  /* 优雅关闭期间 (draining): 新请求立刻 503 + Connection: close.
     放在 handle() 最前面, 排在 decodeURIComponent 与 checkAuth 之前 -- 否则新请求会先走
     登录校验/读盘, 拖慢关闭. 正在关闭的这一个进程已经不再处理任何业务, 不设例外. */
  if (draining) {
    res.setHeader('Connection', 'close');
    return sendJson(res, 503, { error: '服务正在关闭', code: 'draining' });
  }
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  // 路径里的非法百分号转义(/%zz)会让 decodeURIComponent 抛错,
  // 那是客户端的错,不该变成 500
  let p;
  try { p = decodeURIComponent(u.pathname); } catch { return sendError(res, 400, '请求路径不合法'); }
  noteReqStat(p);
  const isHead = req.method === 'HEAD';

  // 管理审计: 所有改配置的请求在**响应结束时**记一条, 由 requireAdmin 顺手留在这里的身份决定.
  // 挂在 res 的 finish 上而不是每个接口里各写一行 -- 9 个管理接口 × 各自的分支,
  // 迟早漏一个, 而且新加接口的人根本不会想起来要加.
  // /api/admin/* 自己已经记了更详细的(含登录失败原因), 这里跳过.
  if ((req.method === 'POST' || req.method === 'DELETE') && p.startsWith('/api/')
      && !p.startsWith('/api/admin/')) {
    res.on('finish', () => {
      const a = req.__adm;
      if (!a || !a.ok) return;
      adminAudit({
        ip: clientIp(req),
        user: a.user,
        via: a.viaLocal ? 'local' : 'remote',
        action: p.slice(5),
        status: res.statusCode,
        ok: res.statusCode < 400,
      });
    });
  }

  // 先刷新"配置是不是坏的",再做登录校验:checkAuth 靠 usersBroken 决定返回
  // 'broken'(503"用户配置损坏")还是 'noaccount'(403"还没配置账号").
  // 要是等请求处理到一半才读,配置**刚坏掉的那第一次**请求会先按旧状态(users 为空)
  // 回 403"还没有配置账号"--让人以为只是没建账号,而不知道 users.json 已经坏了.
  // 这两个函数内部都有按 mtime 的缓存,正常请求不会多读盘.
  getRoots();
  getUsers();

  // 远程管理员通道整段独立: 必须在 checkAuth 之前.
  // 登录/挑战两步在没有账号,users.json 损坏时也得能返回 JSON(而不是 403/503 的 HTML 错误页),
  // 否则远程管理员遇到"配置坏了"只会看到一张"去那台电脑修"的静态页, 什么都做不了.
  if (p.startsWith('/api/admin/')) {
    await handleAdminApi(req, res, p, u);
    return;
  }

  // 跨管理员失效信号通道. 在内容登录校验之前自己跑 requireAdmin, 与内容会话无关.
  if (p === '/api/sync/events' && req.method === 'GET') {
    return handleSyncEvents(req, res);
  }

  // 网页登录 / 登出. 必须排在认证检查之前, 否则登录请求自己会先被 401 挡掉.
  // 登出走 POST: GET 登出会被浏览器预取 / 图片标签误触发, 让人莫名其妙掉线.
  if (p === '/api/login' && req.method === 'POST') {
    await handleContentLogin(req, res);
    return;
  }
  if (p === '/api/logout' && req.method === 'POST') {
    dropContentSession(req);
    res.setHeader('Set-Cookie', CONTENT_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    sendJson(res, 200, { ok: true });
    return;
  }

  /* 优雅关闭 (2026-12-15 第 4 步). 只认托盘令牌 x-local-token; 不认 cookie, 不认管理会话,
     也不认本机同源页面 (本机浏览器开着页面不该能一键关服务). 三种失败方式同一个回包,
     防枚举. 只接受 POST (GET 会被浏览器预取 / 图片标签误触发).
     排在内容登录校验之前: 令牌本身就是完整凭据, 不依赖 fb-sid.
     finish 之后才 beginShutdown: 200 必须真的发出去再停服务. */
  if (p === '/api/shutdown') {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendError(res, 405, '只支持 POST');
    }
    const given = String(req.headers['x-local-token'] || '');
    const okToken = Boolean(localToken) && given.length > 0 && given.length === localToken.length
      && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(localToken));
    if (!okToken) return sendJson(res, 403, { error: '需要本机托盘令牌', code: 'local-token-required' });
    res.setHeader('Connection', 'close');
    res.on('finish', () => setImmediate(() => beginShutdown('api/shutdown', 0)));
    return sendJson(res, 200, { ok: true });
  }

  // 登录校验放在最前面:页面,接口,图片,视频一视同仁.
  // 没有配置任何用户时 checkAuth 直接放行,维持原来的免登录行为.
  //
  // 唯一的例外:/file 认一把**只对单个文件有效**的直链钥匙(?rel=...&k=...).
  // 手机上的 VLC / nPlayer,本机上的 PotPlayer 拿不到浏览器那份会话,让它们去做
  // Basic 认证是不现实的;钥匙由服务端密钥 + 路径 + 大小 + mtime + 签发用户派生(见 fileToken),
  // 猜不出来,也换不到别的文件,文件一改就作废.
  // user = null 表示本机(超级用户),字符串表示局域网账号;后面所有接口都用它做权限过滤.
  let user = null;
  let viaToken = false;
  if (p === '/file') {
    const tk = await fileTokenOk(u.searchParams.get('rel') || '', u.searchParams.get('k') || '');
    if (tk) { user = tk.user; viaToken = true; }   // 直链钥匙有效,当已登录处理
  }
  if (!viaToken) {
    // 已登录的远程管理员: 会话本身就是"这个请求是谁发的", 不用再走 Basic.
    // 这条必须排在 checkAuth 之前 -- checkAuth 只认 Authorization: Basic, 而管理会话在
    // 自定义头里, 浏览器弹框里根本没有它. 不这么排, 远程管理员会陷入
    // "能在设置页登录, 却连 /api/config?full=1 都拿不到(先被 401 挡了)".
    // 本机不走这条(本机本来就免密), 也就不会让"本机页面 + 远端 sid"这种组合产生歧义.
    const adm0 = isLocalRequest(req) ? null : adminSessionFrom(req);
    if (adm0) {
      user = adm0.user;
    } else {
      const auth = await checkAuth(req);
      if (auth.reason === 'wait') return sendTooManyAuth(req, res);
      if (auth.reason === 'broken') return sendConfigBroken(req, res);
      if (auth.reason === 'noaccount') return sendNoAccount(req, res);
      if (!auth.ok) return sendAuthRequired(req, res);
      user = auth.user;
    }
  }

  // 维护用户: 管理员即可(本机或已登录的远程管理员), 但**能管谁**不一样 --
  // 见样板 remote-admin-design.md 的授权矩阵(D1 已定): 远程只能管 viewer, 碰不到 admin 账号,
  // 授权与降级仍然只有本机能做. 这几条不是"顺手加的", 缺一条就等于一条远程会话能给自己留后门.
  if (p === '/api/users') {
    const adm = requireAdmin(req);
    if (!adm.ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') return sendJson(res, 200, { users: publicUsers(true) });
    if (req.method !== 'POST') return sendError(res, 405, '只支持 GET / POST');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const action = String((body && body.action) || 'set');
    const name = String((body && body.name) || '').trim();
    if (!name) return sendError(res, 400, '用户名不能为空');
    const list = getUsers().slice();
    const ci = (s) => String(s).toLowerCase();
    // 两个下标各有各的用处:
    //   idxExact -- 建号/改密码只认**精确**名字. 大小写不同就当"已经有这个号了"打回,
    //               否则"想新建 Alice"会静默把 alice 改名 + 重置密码, 是很恶心的意外.
    //   idxCi    -- 改管理员资格/删号用不区分大小写的, 和登录,权限名单的口径保持一致.
    const idxExact = list.findIndex((u) => u.name === name);
    const idxCi = list.findIndex((u) => ci(u.name) === ci(name));
    if (action !== 'role' && action !== 'delete' && idxExact < 0 && idxCi >= 0) {
      return sendError(res, 400, `已经有同名账号(${list[idxCi].name}), 名字不区分大小写`);
    }

    /* 远程管理员默认只能管 viewer(矩阵 D1): 目标是 admin 账号的一律打回 -- 包括他自己.
       连"改自己的密码"也挡: 改密码会把自己的会话立刻作废(见下面的 dropUserSessions),
       远程做这件事纯属自锁, 真要改回那台电脑上改. 2026-10-31 起[修改 / 删除管理员账号]
       开着时放开这道(仍拿不到 role 动作, 那是另一项, 见下); 授/撤管理员在 action==='role'
       里还有一道更严的(grantRole). */
    if (action !== 'role' && !adm.viaLocal && !admPerm(req, 'adminAcct')) {
      const tgt = action === 'delete' ? list[idxCi] : list[idxExact];
      if (tgt && tgt.role === ROLE_ADMIN) {
        return sendError(res, 403, '当前账号没有[删除账号]操作权限, 请联系管理员开放');
      }
    }

    // 只改角色(授予 / 撤销管理员). 拆成独立 action 是因为它不需要重输密码,
    // 也不该把密码验证掺进权限变更里.
    if (action === 'role') {
      // 默认只有本机能授予管理员: 远程管理员一旦能自己发"管理员", 账号被攻破就等于永久驻留.
      // 2026-10-31 起[授予 / 撤销管理员]开着时放开(14 项之一, 用户明知的"致命"项).
      if (!admPerm(req, 'grantRole')) return sendError(res, 403, '当前账号没有[设置管理员资格]操作权限, 请联系管理员开放');
      const role = String((body && body.role) || '');
      if (role !== ROLE_ADMIN && role !== ROLE_VIEWER) return sendError(res, 400, 'role 只能是 admin 或 viewer');
      if (idxCi < 0) return sendError(res, 404, '没有这个用户');
      if (list[idxCi].role === role) return sendJson(res, 200, { users: publicUsers(true) });
      /* "最后一个管理员不能降级"的闸 2026-10-24 晚解除(用户定案): 本机页面永远有完整管理员
         权限(requireAdmin), 身份级恢复(重建/改密/再授)本来就必须回现场, 这道闸拦不住任何
         合理操作, 只是把"先交接再降"焊死成唯一路径. 远程不受影响 -- role 分支上面那行
         isLocalRequest 已经把远程全挡了, 与这道闸无关. */
      list[idxCi] = Object.assign({}, list[idxCi], { role });
      try { writeUsersFile(list); } catch (e) { return sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
      reloadUsers();
      // 降级之后, 已经发出去的远程会话必须立刻作废(adminSessionFrom 每次也会复核, 这里是双保险)
      if (role !== ROLE_ADMIN) dropUserSessions(list[idxCi].name, 'role-changed');
      log(`已把 ${list[idxCi].name} 的角色改为 ${role}`);
      return sendJson(res, 200, { users: publicUsers(true) });
    }

    if (action === 'delete') {
      /* "不能删最后一个管理员"的闸 2026-10-24 晚解除(用户定案, 理由见 role 分支同款注释).
         注意"不能删自己"从来不是规则 -- >=2 管理员时删自己这个账号是允许的
         (旧注释写的"不能删自己"与实现不符, 2026-10-24 修). 删自己不禁,
         后果由确认框文案说(登录立刻失效).
         远程仍然删不了任何管理员账号 -- 上面"远程只能管理普通账号"那道 403 在前面挡着,
         这里拆闸只放开本机. */
      const next = list.filter((u) => ci(u.name) !== ci(name));
      if (next.length === list.length) return sendError(res, 404, '没有这个用户');
      try { writeUsersFile(next); } catch (e) { return sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
      /* 2026-11-16: 账号没了, 它那份单独权限也跟着走 -- 留着就是一条永远匹配不上的孤儿,
         以后同名账号再建出来会"继承"到一份谁都没设过的清单, 比没有更糟.
         大小写一起清(users.json 用 ci() 比对, 两套规则不一致会漏删). */
      try {
        const ac = getAdminCfg();
        const keys = Object.keys(ac.userPerms || {}).filter((k) => k.toLowerCase() === ci(name));
        if (keys.length) {
          const up = Object.assign({}, ac.userPerms);
          for (const k of keys) delete up[k];
          writeAdminCfg(Object.assign({}, ac, { userPerms: up }));
          log(`已清理账号的单独权限:${keys.join(', ')}`);
        }
      } catch (e) { log('清理账号权限失败:' + e.message); }
      reloadUsers();
      authCache.clear();
      dropUserSessions(name, 'user-deleted');
      log(`已删除用户:${name}`);
      return sendJson(res, 200, { users: publicUsers(true) });
    }
    const password = String((body && body.password) || '');
    if (!password) return sendError(res, 400, '密码不能为空');
    if (password.length < 8) return sendError(res, 400, '密码至少 8 位');
    // 改密码时**保留原角色**: 漏这一步等于"存一次密码就把管理员降成 viewer"
    const rec = makeUserRecord(name, password, idxExact >= 0 ? list[idxExact].role : ROLE_VIEWER);
    // 第一个账号:托盘据此提醒"你现在有 N 个文件夹是所有人可见,新账号登录后都能看到"
    const wasEmpty = list.length === 0;
    if (idxExact >= 0) list[idxExact] = rec; else list.push(rec);
    try { writeUsersFile(list); } catch (e) { return sendError(res, 500, `写入 users.json 失败: ${e.message}`); }
    reloadUsers();
    authCache.clear();
    dropUserSessions(name, 'password-changed');
    log(`${idxExact >= 0 ? '已更新' : '已添加'}用户:${name}(当前共 ${list.length} 个)`);
    const firstAccount = wasEmpty && list.length > 0;
    if (firstAccount) log(`已添加第一个账号:${name}`);
    return sendJson(res, 200, {
      users: publicUsers(true),
      ...(firstAccount ? {
        firstAccount: true,
        // users 省略 = 所有人可见([] = 仅本机可见,不算在内)
        foldersAllVisible: getRoots().filter((r) => r.users === undefined).length,
      } : {}),
    });
  }

  // 维护文件夹缩略图名单 + 自动兜底开关(14 项[封面图]操作权限闸, 2026-10-31:
  // 默认开着 = 现行为; 关着时远程 403, 本机不受影响)
  if (p === '/api/covers') {
    if (!requireAdmin(req).ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') {
      const c = getCovers();
      return sendJson(res, 200, { covers: c.list, auto: c.auto });
    }
    if (req.method !== 'POST') return sendError(res, 405, '只支持 GET / POST');
    if (!admPerm(req, 'look')) return sendError(res, 403, '未开放[封面图]操作权限');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const incoming = Array.isArray(body) ? body : (body && body.covers);
    if (!Array.isArray(incoming)) return sendError(res, 400, '需要 { covers: ["1","01"], auto: true }');
    const next = normalizeCovers(incoming);
    const auto = (body && typeof body.auto === 'boolean') ? body.auto : getCovers().auto;
    try { writeCoversFile(next, auto); } catch (e) { return sendError(res, 500, `写入 covers.json 失败: ${e.message}`); }
    covers = { list: next, auto };
    coversCheckedAt = Date.now();
    try { coversStamp = fs.statSync(COVERS_FILE).mtimeMs; } catch { coversStamp = -1; }
    log(`文件夹缩略图名单已更新:${next.length ? next.join(',') : '(空)'}`
      + (auto ? ' | 名单没命中时自动用文件夹里第一张图片' : ' | 不自动找图'));
    return sendJson(res, 200, { covers: next, auto });
  }

  // 缩略图缓存:清空 / 换目录 / 自动清理设置(O1 拆项后走独立的[缓存与清理]操作权限闸, 2026-10-31)
  if (p === '/api/thumbcache' && req.method === 'POST') {
    if (!requireAdmin(req).ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (!admPerm(req, 'cache')) return sendError(res, 403, '未开放[缓存与清理]操作权限');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const action = String((body && body.action) || '');
    const cfg = getThumbCfg();

    if (action === 'clear') {
      /* 删除动作一律零路径参数(2026-10-27 收口). 这里原来无条件接受 body.dir:
         实测传一个临时目录 + scope=image, 里面那个 40 位十六进制命名的 .jpg 被删掉了
         (白名单只挡文件名, 不挡目录), 与"源从配置算, 前端不传路径"的模型不一致.
         前端从来不发 dir: 当前缓存用 cacheDir(), 旧位置走 prevClear.
         没有直接删掉这个分支, 是为了让老客户端发 dir 时得到 400 而不是**静默去清当前缓存**.
         白名单只放两个"本程序自己算得出的目录", 仍然是零信任: 谁都可以发, 但只能选这两个. */
      let target = cacheDir();
      if (body && body.dir) {
        let want = '';
        try { want = path.resolve(String(body.dir)); } catch { return sendError(res, 400, '路径不合法'); }
        const legal = [cacheDir(), prevSafe()].filter(Boolean);
        if (!legal.includes(want)) return sendError(res, 400, '这个目录不是缓存目录, 不能从这里清');
        target = want;
      }
      // scope:不传 = 全清(老行为/老客户端);'image' = 只图片缩略图;'video' = 视频封面 + 转封装 MP4.
      // 设置页那两颗按钮各自只发自己那一类:以前只有"全清"一颗,想腾视频那块磁盘就得连图片缩略图一起赔进去.
      const scope = String((body && body.scope) || 'all').trim();
      // 白名单必须与 clearCache 里那个 Set 一致. 少写一个 = 那个 scope 静默变成 all =
      // 点"清字幕"把整盘清了, 而且不报错 -- 这也是为什么前端不能先于这一步上线.
      if (!CLEAR_SCOPES.has(scope)) {
        return sendError(res, 400, 'scope 只能是 ' + [...CLEAR_SCOPES].join(' / '));
      }
      const r = await clearCache(target, scope);
      const st = await cacheStatCached(cacheDir());
      const what = scope === 'image' ? '图片封面缓存'
        : (scope === 'cover' ? '视频封面缓存'
          : (scope === 'sub' ? '字幕缓存'
            : (scope === 'play' ? '转封装视频缓存'
              : (scope === 'video' ? '视频缓存(封面 + 转封装)'
                : '全部缓存'))));
      log(`已清空${what}:${target}(${r.removed} 个 / ${fmtBytes(r.freed)}`
        + `${r.removedMeta || r.removedTmp ? `;另删配对 .meta ${r.removedMeta || 0} 个 / 半成品 ${r.removedTmp || 0} 个` : ''})`);
      // removed 只数真缓存文件(与确认框里的 imgFiles/playFiles 同口径);配对 .meta 与半成品
      // 分开报,免得"确认时 60 个 / 清完说 120 个"(2026-10-17 修).
      broadcastInvalidate(['thumb']);
      return sendJson(res, 200, {
        removed: r.removed, freed: r.freed, scope, clearedDir: target,
        removedMeta: r.removedMeta || 0, removedTmp: r.removedTmp || 0, removedPlay: r.removedPlay || 0,
        ...st, ...indexStat(),
      });
    }

    /* 重建索引统一走 /api/searchcfg 的 reindex(吃 [搜索与索引] 闸).
       这里原来有一份逐字相同的分支, 但吃的是 [缓存与清理] 闸 -- 等于"能清缓存的人能重建索引",
       与 [搜索与索引] 权限定义矛盾. 2026-11-17 删掉, 一个动作只留一个入口. */

    if (action === 'setDir') {
      const raw = String((body && body.dir) || '').trim();
      let next = '';
      if (raw) {
        try { next = path.resolve(raw); } catch { return sendError(res, 400, '路径不合法'); }
        try {
          await fsp.mkdir(next, { recursive: true });
          await fsp.access(next, fs.constants.W_OK);
        } catch (e) { return sendError(res, 400, `这个文件夹不能用:${e.message}`); }
      }
      /* 旧位置记账(2026-10-27): setDir 只改配置, 一个文件都不搬, 旧目录里的缓存原地留下.
         以前没有任何地方看得见它, 现在记进 prevDir, 前端据此画面板并提供[搬运]/[删除].
         比的是**改之前与改之后的生效目录**(不是 next): next 是空串时生效值回落到默认目录,
         拿 next 比会把"恢复默认"当成本地不动.
         只记真有缓存的目录: 记一个空目录等于给用户一条点了没反应的提示.
         原地不动时不碰 prevDir -- 用户可能刚跳过一条提示, 再点一次保存不该把它顶掉. */
      const before = cacheDir();
      const after = next || DEFAULT_CACHE_DIR;
      let prevDir = typeof cfg.prevDir === 'string' ? cfg.prevDir : '';
      if (normalizePathKey(before) !== normalizePathKey(after) && await dirHasCache(before)) {
        prevDir = before;
      }
      setThumbCfg({ ...cfg, dir: next, prevDir });
      invalidateCacheStat();
      invalidatePrevStat();
      const st = await cacheStatCached(cacheDir());
      log(`缩略图缓存目录已改为:${cacheDir()}`
        + (prevDir ? `(旧位置 ${prevDir} 的缓存还在, 已提示用户)` : ''));
      return sendJson(res, 200, { dir: next, effectiveDir: cacheDir(), prevDir, ...st });
    }

    /* 旧位置的缓存(2026-10-27; prevForget 已删 2026-10-28, 用户定案[知道了]移除,
       面板出口只剩搬运/删除): 一个动作, 不接受任何路径参数.
         prevClear -- 把 prevDir 里的缓存删掉. 走 clearCache(dir,'all'), 也就是
                      **同一套文件名白名单**: 那个目录里只要有不认识的文件就一个都不动
                      (用户可能把缓存目录指到过一个塞满别的东西的文件夹).
       删完就清登记: 面板的存在意义只是"这里还有东西", 删空之后它没有内容可说了. */
    if (action === 'prevClear') {
      /* 搬运中不许清(边搬边删 = 数据直接丢, 2026-10-27 在旧位置上实测过). */
      if (prevJob && prevJob.state === 'running') {
        return sendError(res, 409, '正在搬运, 等这一趟结束再操作');
      }
      const pdir = prevSafe();
      if (!pdir) {
        setThumbCfg({ ...cfg, prevDir: '' });
        return sendJson(res, 200, { removed: 0, freed: 0, prevDir: '', skipped: true });
      }
      const r = await clearCache(pdir, 'all');
      setThumbCfg({ ...cfg, prevDir: '' });
      invalidatePrevStat();
      log(`已删除旧位置的缓存:${pdir}(${r.removed} 个 / ${fmtBytes(r.freed)})`);
      return sendJson(res, 200, { removed: r.removed, freed: r.freed, prevDir: '' });
    }

    if (action === 'prevOpen') {
      /* 只在本机弹窗: 远程管理员看不到那个屏幕, 弹了也是无人理会的外壳窗口. */
      if (!isLocalPageRequest(req)) return sendError(res, 403, '打开文件夹只能通过服务器本机管理通道操作');
      const dir = prevSafe();
      if (!dir) return sendError(res, 400, '旧位置已经没有了');
      if (!fs.existsSync(dir)) return sendError(res, 400, '这个文件夹已经不存在了');
      try {
        /* 不带 windowsHide: explorer 是单实例代理(新进程把开窗请求转交给常驻
           shell), windowsHide 携带的 SW_HIDE 会被一并传播, 窗口以隐藏态创建 --
           表现为"toast 报已打开, 屏幕上永远看不见"(2026-10-28 实测抓到).
           explorer 本身是 GUI 程序没有控制台, 这个参数在这里无益只有害. */
        spawn('explorer', [dir], { detached: true, stdio: 'ignore' }).unref();
      } catch (e) { return sendError(res, 500, '打不开: ' + e.message); }
      return sendJson(res, 200, { dir });
    }

    if (action === 'prevMove') {
      const pdir = prevSafe();
      if (!pdir) return sendError(res, 400, '旧位置已经没有了');
      if (prevJob && prevJob.state === 'running') {
        return sendError(res, 409, '已经在搬了, 等这一趟结束');
      }
      /* 空间前检(2026-10-28): 分母与 startPrevMove 各算一遍 -- 这里提前 await
         一遍 collectPrevFiles/prevCopyBytes 会拖慢起跑几百毫秒, 但路由"不 await 先回
         {job}"的不变式不动, 搬运那条数据路径一行没碰. 前检与真搬之间没有锁: 这几秒里
         别的程序写盘仍可能把空间吃掉, 真搬那条路的错误处理依然要兜底. */
      const list = await collectPrevFiles(pdir);
      const free = cacheFreeBytes();
      if (free !== null) {
        const need = await prevCopyBytes(list);
        if (need > free) {
          return sendError(res, 400, '目标盘可用空间不够(需要 '
            + fmtBytes(need) + ', 只有 ' + fmtBytes(free) + '), 先清理或换更大的盘');
        }
      }
      // 不 await: 搬运可能几分钟, 前端靠 GET 里的快照看进度
      startPrevMove(list).catch((e) => {
        if (prevJob) { prevJob.state = 'error'; prevJob.error = e.message; }
        log('上一个缓存位置搬运失败:', e.message);
      });
      return sendJson(res, 200, { job: prevJob });
    }

    if (action === 'auto') {
      /* 按类单项 patch (Q3 2026-12-14). 请求形状:
           { action:'auto', auto: { play: { on:true, unit:'month', value:1 } } }
         只并本次携带的类与字段, 未携带的从当前 cfg 继承 --
         与 spAutoFlush 的"逐字段并"同一口径 (两笔并发改不同类时不能互相冲掉).
         ⚠ 必须**逐类逐字段**并, 不能整份替换 patch.auto:
           前端只发改动的那一类, 整份替换会把其余三类冲回默认.
         字段夹取全交给 normalizeThumbCfg (含单位上界). */
      const patch = { ...cfg, auto: {} };
      for (const k of AUTO_KEYS) {
        patch.auto[k] = { ...cfg.auto[k] };
        const it = (body && body.auto && typeof body.auto === 'object') ? body.auto[k] : null;
        if (it && typeof it === 'object') {
          if (it.on !== undefined) patch.auto[k].on = it.on === true;
          if (it.unit !== undefined) patch.auto[k].unit = it.unit;
          if (it.value !== undefined) patch.auto[k].value = it.value;
        }
      }
      const next = normalizeThumbCfg(patch);
      setThumbCfg(next);
      /* 日志与"刚开启就跑一趟"都要看**四类有没有开着的**, 不能再写 next.auto (对象恒真). */
      const onTxt = AUTO_KEYS.filter((k) => next.auto[k].on)
        .map((k) => `${AUTO_LABELS[k]} ${next.auto[k].value} `
          + (next.auto[k].unit === 'day' ? '天' : '个月')).join(', ');
      log(`自动清理缓存:${anyAutoOn(next.auto) ? `开(${onTxt})` : '关(四类全关)'}`);
      if (anyAutoOn(next.auto)) cleanOldThumbs('刚开启').catch(() => {});
      // 返回整份配置: 前端提交后要按服务端的实际值回填(用户可能填了超上界的数).
      return sendJson(res, 200, { auto: next.auto, lastClean: next.lastClean });
    }

    /* 视频缓存上限(Q1 第 15 版): 四个字段可选, 未携带的从当前 cfg 继承.
       与 action='auto' 同一套写法 -- 单项 patch, 不整体重画. */
    if (action === 'cap') {
      const patch = { ...cfg };
      if (body && body.capMode !== undefined) {
        if (!CAP_MODES.has(body.capMode)) return sendError(res, 400, 'capMode 只能是 unlimited / auto / manual');
        patch.capMode = body.capMode;
      }
      if (body && body.capCeil !== undefined) patch.capCeil = body.capCeil;
      if (body && body.capRatio !== undefined) patch.capRatio = body.capRatio;
      if (body && body.capFixed !== undefined) patch.capFixed = body.capFixed;
      const next = normalizeThumbCfg(patch);
      setThumbCfg(next);
      const effMode = effectiveCapMode();
      const effLimit = effectiveCapLimit();
      log(`视频缓存上限:模式 ${effMode}, 生效值 ${effLimit === null ? '不限' : fmtBytes(effLimit)}`
        + `(最大值 ${next.capCeil} GB / 比例 ${next.capRatio}% / 手动 ${next.capFixed} GB)`);
      /* 返回整份配置 + 算出来的结果: 前端提交后按服务端的实际值回填
         (用户可能填了超上界的数, 也可能被环境变量接管). */
      return sendJson(res, 200, {
        capMode: next.capMode, capCeil: next.capCeil, capRatio: next.capRatio, capFixed: next.capFixed,
        capLimit: effLimit, capModeEffective: effMode,
        envLocked: PLAY_CACHE_MAX > 0,
      });
    }

    if (action === 'video') {
      const seconds = clampInt(body && body.seconds, 0, 3600, cfg.videoSecond);      const changed = seconds !== cfg.videoSecond;
      setThumbCfg({ ...cfg, videoSecond: seconds });
      clearThumbFailures();         // 换了秒数,旧的失败记录不该再挡住新图
      // 旧秒数那批视频缩略图**没有用了**(缓存键里的 s<秒> 不同,永远命中不了,也不会被
      // 自动清理看上眼 -- 它们刚生成,mtime 很新).这里按类型分桶把它整桶清掉:
      // 图片缩略图一张都不动.这就是"只清视频缩略图"能成立的原因(见 THUMB_MEDIA).
      let purged = { removed: 0, freed: 0 };
      if (changed) purged = await purgeVideoThumbs(`秒数 ${cfg.videoSecond} -> ${seconds}`);
      log(`视频缩略图改为取第 ${seconds} 秒的画面${changed ? '' : '(没变化)'}`);
      return sendJson(res, 200, { videoSecond: seconds, changed, purged: purged.removed, purgedBytes: purged.freed });
    }

    // 浏览图源:缩略图(默认)/ 大图才用缩略图 / 原图.
    // 只影响页面里"卡片和列表那张图"用哪个;点开后的灯箱和预览永远是原图.
    if (action === 'browse') {
      // 两个字段都可选,哪个给了改哪个:老请求(只发 source)照样能用,
      // 设置页里那个"超过 N MB"的数字框只发 maxSourceMB.
      const next = { ...cfg };
      let changed = false;

      // 1) 来源(可选)
      if (body && typeof body.source === 'string' && body.source.trim()) {
        const want = body.source.trim();
        if (!BROWSE_SOURCES.has(want)) return sendError(res, 400, 'source 只能是 thumb / auto / original');
        if (want !== cfg.browseSource) { next.browseSource = want; changed = true; }
      }

      // 2) "大图"阈值(可选;只在 auto 档下有意义,但数值本身就存下来,切回 auto 时还是它)
      if (body && body.maxSourceMB !== undefined) {
        const n = Number(body.maxSourceMB);
        if (!Number.isFinite(n)) return sendError(res, 400, 'maxSourceMB 必须是数字');
        const v = clampInt(n, SOURCE_MAX_MB_MIN, SOURCE_MAX_MB_MAX, cfg.maxSourceMB);
        if (v !== cfg.maxSourceMB) { next.maxSourceMB = v; changed = true; }
      }

      if (changed) setThumbCfg(next);
      const mb = thumbSourceMaxMB();
      log(`浏览图源:${next.browseSource}`
        + (next.browseSource === 'auto' ? `(超过 ${mb}MB 的图片才用缩略图)` : '')
        + (changed ? '' : '(没变化)'));
      return sendJson(res, 200, {
        source: next.browseSource,
        maxSourceMB: mb,                                   // 生效值(可能来自环境变量)
        maxSourceMBFromCfg: next.maxSourceMB,              // 文件里存的值
        envLocked: Number.isFinite(Number(process.env.THUMB_SOURCE_MAX_MB)),   // 被环境变量接管时,设置页要说出来
        changed,
      });
    }

      // 图片缩略图引擎:auto(默认)/ sharp / legacy.缓存键里带引擎,所以换了之后
    // 不会拿旧引擎的图糊弄;失败记录也一起清,否则刚在 auto 下失败的 HEIC 还在黑名单里
    if (action === 'engine') {
      const want = String((body && body.engine) || '').trim();
      if (!IMAGE_ENGINES.has(want)) return sendError(res, 400, 'engine 只能是 auto / sharp / legacy');
      if (want !== cfg.imageEngine) {
        setThumbCfg({ ...cfg, imageEngine: want });
        clearThumbFailures();
        resetLegacyUsable();
      }
      const info = imageThumbsInfo();
      log(`图片缩略图引擎:${want}(实际生效:${info.engine})`);
      return sendJson(res, 200, { configured: want, applied: info.engine, changed: want !== cfg.imageEngine });
    }

    // 图片缩略图输出格式:jpg(默认)/ webp(sharp 专用,更小).webp 只有 sharp 那条路能出,
    // 所以 HEIC/BMP/ICO 这些走 PowerShell 的文件**仍然是 jpg** -- 这不是 bug,是兜底的能力边界.
    if (action === 'format') {
      const want = String((body && body.format) || '').trim();
      if (!THUMB_FORMATS.has(want)) return sendError(res, 400, 'format 只能是 jpg / webp');
      if (want === 'webp' && !sharpMod) {
        return sendError(res, 400, 'webp 需要 sharp;当前 sharp 不可用, 缩略图只能生成 jpg');
      }
      const changed = want !== cfg.thumbFormat;
      if (changed) {
        setThumbCfg({ ...cfg, thumbFormat: want });
        clearThumbFailures();   // 换了格式,之前"生成失败"的记录不该再挡住新格式
      }
      log(`图片缩略图输出格式:${want}${changed ? '' : '(没变化)'}`);
      return sendJson(res, 200, { format: want, changed });
    }

    // 手工指定 ffmpeg 的位置(不填就按 环境变量 -> PATH -> 程序目录 自动找)
    // 手工指定 sharp 的位置(不填就按 环境变量 -> 项目目录 -> 全局 npm -> node 目录 自动找).
    // 和 ffmpeg 那一档唯一的区别:sharp 没有 `-version` 这种轻量探针,验证就是**真加载一次**
    // (libvips 一进内存就是几十 MB,好在只跑这一次,之后 resetSharp 命中的是 require 缓存).
    if (action === 'sharp') {
      const raw = String((body && body.path) || '').trim();
      if (!raw) {
        setThumbCfg({ ...cfg, sharpPath: '' });
        const cleared = resetSharp();
        log(`sharp 路径已清空,自动探测结果:`
          + (cleared.engine === 'sharp' ? (cleared.sharpVersion + ' 来自 ' + cleared.sharpSource) : '没找到(' + cleared.sharpError + ')'));
        return sendJson(res, 200, { sharpPath: '', active: cleared.sharpActive, engine: cleared.engine, auto: true });
      }
      let p;
      try { p = path.resolve(raw); } catch { return sendError(res, 400, '路径不合法'); }
      // 填的还是当前这份,而且已经加载好了,就别再来一遍 -- 下面那套 loadSharpFrom + resetSharp
      // 会把 libvips 的全局缓存重置掉(sharp.cache(memory:50,files:0,items:100)),重扫一遍候选表,
      // 再把 thumbs.json 原子写一次;保存同一个值本来就该是 no-op.
      // 另外:同一个文件在进程内 require 只会拿回缓存里那个实例,"重新验证同一份"根本没有意义;
      // 换**物理不同的副本**才是真加载(native 模块卸载不掉,那份内存只涨不退).
      const keepPath = getThumbCfg().sharpPath || '';
      if (sharpMod && samePath(p, keepPath)) {
        const keepEntry = canLoadSharpFrom(p);
        if (keepEntry && samePath(keepEntry, sharpLoadedFrom)) {
          // 来源标成"手工指定"(跟真加载一次的结果一致),但不重新加载
          if (!/^manual:/.test(sharpSource)) sharpSource = 'manual:' + p;
          log(`sharp 路径没变,跳过重新加载:${p}`);
          return sendJson(res, 200, {
            sharpPath: p,
            active: sharpActivePath() || sharpLoadedFrom,
            engine: 'sharp',
            auto: false,
            unchanged: true,
          });
        }
      }
      let loaded;
      try {
        loaded = loadSharpFrom(p);
      } catch (e) {
        return sendError(res, 400, `这个路径用不了:${(e && e.message) || e}`);
      }
      if (!isSharpLike(loaded.mod)) {
        return sendError(res, 400, '这个路径能加载,但看着不是 sharp(读不到 libvips 版本)');
      }
      setThumbCfg({ ...cfg, sharpPath: p });
      const now = resetSharp();     // 立即生效:不用重启服务端(设置页关掉就能看到变化)
      log(`sharp 路径已设为:${p}`);
      return sendJson(res, 200, {
        sharpPath: p,
        active: now.sharpActive || loaded.from,
        engine: now.engine,
        auto: false,
      });
    }

    /* 2026-11-17: transcoder / probe / ffmpeg 搬到 /api/playcfg, reindex 收归 /api/searchcfg,
       这里只剩 11 个. 文案与实际分支逐项对齐, 别再出现"列了但没分支/有分支但没列". */
    return sendError(res, 400, 'action 只能是 clear / setDir / prevClear / prevOpen / prevMove'
      + ' / auto / video / browse / engine / format / sharp');
  }

  /* 视频播放:转码器档位 / 硬件预检 / FFmpeg 位置(2026-11-17 从 /api/thumbcache 拆出).
     拆的理由: 这三件事原来和"清缓存"共用 [缓存与清理] 操作权限 -- 想让人改转码器, 就得同时
     给他删缓存的权力. 现在独立成 [视频播放] 操作权限, 一个端点只对应一个键,
     "拒绝时连 body 都不读"的姿势原样保留(requireAdmin 与 admPerm 都在 readJsonBody 之前). */
  if (p === '/api/playcfg' && req.method === 'POST') {
    if (!requireAdmin(req).ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (!admPerm(req, 'play')) return sendError(res, 403, '当前账号没有[视频播放]操作权限, 请联系管理员开放');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const action = String((body && body.action) || '');
    const cfg = getThumbCfg();

    // 转码器档位:auto(优先硬件) / software(坚持 libx264) / hardware(只用硬件).
    // 换了档位就把硬件预检的结论清掉:那些结论是"按上一档探出来的",留着会让新档位用错判断
    // (比如刚从 software 切回 auto,却还沿用"硬编不可用"的旧结论).
    if (action === 'transcoder') {
      const want = String((body && body.transcoder) || '').trim();
      if (!TRANSCODERS.has(want)) return sendError(res, 400, 'transcoder 只能是 auto / software / hardware');
      const changed = want !== cfg.transcoder;
      if (changed) {
        setThumbCfg({ ...cfg, transcoder: want });
        hwProbe.clear();
        log(`转码器档位已改为:${want === 'software' ? '软件编码(libx264)' : (want === 'hardware' ? '只用硬件编码' : '自动(优先硬件)')}`);
      }
      return sendJson(res, 200, { transcoder: want, changed, hardware: ffmpegEncoderStatus() });
    }

    // 转码器档位那块"重新检测":对每个硬编现场跑一帧 lavfi 彩条,把结论报给设置页.
    // 为什么要留这个按钮:硬件能不能编只有**真跑一帧**才知道(见 hwEncoderPreflight),
    // 而那份结论是按文件族缓存的;用户换了显卡驱动,插/拔了独显之后,
    // 唯一能自救的就是把缓存清掉重探(所以这里先 hwProbe.clear()).
    // ⚠ 探针用 lavfi 现场生成,**不需要任何真实视频文件**,也不会把结论写进预检缓存.
    if (action === 'probe') {
      const ff = ffmpegPath();
      if (!ff) return sendJson(res, 200, { probed: 0, ok: 0, items: [], hardware: ffmpegEncoderStatus() });
      hwProbe.clear();
      const items = [];
      for (const he of HW_ENCODERS) {
        // eslint-disable-next-line no-await-in-loop -- 一个个试,顺序固定才能稳定复现
        const r = await hwProbeEncoder(ff, he);
        items.push({ name: he.codec, label: he.label, ok: r.ok, err: r.err });
      }
      const okLabels = items.filter((i) => i.ok).map((i) => i.label);
      log(`转码器预检完成:硬件编码可用 ${okLabels.length}/${items.length}(${okLabels.join(',') || '无'})`);
      return sendJson(res, 200, { probed: items.length, ok: okLabels.length, items, hardware: ffmpegEncoderStatus() });
    }

    if (action === 'ffmpeg') {
      const raw = String((body && body.path) || '').trim();
      if (!raw) {
        setThumbCfg({ ...cfg, ffmpeg: '' });
        resetFfmpeg();
        const auto = ffmpegPath();
        log(`ffmpeg 路径已清空,自动探测结果:${auto || '没找到'}`);
        return sendJson(res, 200, { ffmpeg: '', active: auto || '', auto: true });
      }
      let p;
      try { p = path.resolve(raw); } catch { return sendError(res, 400, '路径不合法'); }
      try {
        if (!fs.statSync(p).isFile()) return sendError(res, 400, '这个路径不是文件');
        execFileSync(p, ['-hide_banner', '-version'], { windowsHide: true, timeout: 15000, stdio: 'ignore' });
      } catch (e) {
        return sendError(res, 400, `这个 ffmpeg 跑不起来:${e.message}`);
      }
      setThumbCfg({ ...cfg, ffmpeg: p });
      resetFfmpeg();
      log(`ffmpeg 路径已设为:${p}`);
      return sendJson(res, 200, { ffmpeg: p, active: p, auto: false });
    }

    return sendError(res, 400, 'action 只能是 transcoder / probe / ffmpeg');
  }

  // 搜索与索引维护:保存 / 恢复默认 / 重建索引(O2 改名并升到 level 1, 14 项[搜索与索引]操作权限闸, 2026-10-31)
  if (p === '/api/searchcfg' && req.method === 'POST') {
    if (!requireAdmin(req).ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (!admPerm(req, 'search')) return sendError(res, 403, '未开放[搜索与索引]操作权限');
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    const action = String((body && body.action) || 'set');

    // 重建索引:删文件 + 丢内存 + 立刻后台重扫.以前在托盘菜单里, 现在在设置页"搜索与索引".
    if (action === 'reindex') {
      const r = reindexSearch();
      log(`搜索索引已重建:${r.had ? `丢掉旧的 ${fmtBytes(r.freed)}` : '之前还没有索引'}`);
      broadcastInvalidate(['sridx']);
      return sendJson(res, 200, { removed: r.had, freed: r.freed, ...indexStat() });
    }

    // 删除索引:只删那份缓存文件,不重建(设置页"搜索与索引"的'重建索引'框里那颗'删除索引',2026-10 用户要求).
    if (action === 'deleteidx') {
      const r = deleteSearchIdx();
      if (!r.ok) return sendError(res, 409, '正在扫描/重建索引,等它结束再删(不然扫完又会把文件写回来)');
      log(`搜索索引已删除:${r.had ? `腾出 ${fmtBytes(r.freed)}` : '之前还没有索引'}`);
      broadcastInvalidate(['sridx']);
      return sendJson(res, 200, { removed: r.had, freed: r.freed, ...indexStat() });
    }

    if (action === 'defaults') {
      const before = getSearchCfg();
      // 上限与节奏面板的[恢复默认]只恢复本面板的六项数值(2026-10-30 用户定案):
      // 引擎档不在这个面板, 不跟着动 -- 原来整张 SEARCH_CFG_DEFAULT 写回,
      // 默认表里的 engine:'auto' 把用户选的档连带抹掉, 越级了.
      const lim = { ...SEARCH_CFG_DEFAULT };
      delete lim.engine;
      const next = setSearchCfg({ ...before, ...lim });
      const info = applySearchCfgChange(before, next);
      log('搜索设置已恢复默认:' + JSON.stringify(next));
      return sendJson(res, 200, {
        cfg: next, defaults: SEARCH_CFG_DEFAULT, effective: searchCfgEffective(),
        envLocked: Object.keys(SEARCH_ENV), ...info,
      });
    }

    if (action === 'set') {
      const before = getSearchCfg();
      const next = setSearchCfg({ ...before, ...((body && body.cfg) || {}) });
      const info = applySearchCfgChange(before, next);
      log('搜索设置已更新:' + JSON.stringify(next));
      return sendJson(res, 200, {
        cfg: next, defaults: SEARCH_CFG_DEFAULT, effective: searchCfgEffective(),
        envLocked: Object.keys(SEARCH_ENV), ...info,
      });
    }

    return sendError(res, 400, 'action 只能是 set / defaults / reindex / deleteidx');
  }

  // 浏览选项(目前只有"隐藏系统文件"一个开关). GET 谁都能读(管理员); POST(改)按权限走 --
  // 本机恒可, 远程要 [隐藏系统文件夹]操作权限. 2026-10-24 C 档曾把它收成"只认本机",
  // 2026-11-16 用户要求把这一项也交给远程授权, 于是恢复成正常权限判据(见下面那条注释).
  if (p === '/api/browseopts') {
    const adm = requireAdmin(req);
    if (!adm.ok) return sendError(res, 403, '需要管理员');
    if (req.method === 'POST') {
      /* v2 M1 (2026-10-31) 曾把它从远程权限面板移出(理由: 它管的是"这台电脑对所有访客展示什么",
         不是"远程能不能做"), 那天把 key 也从 ADMIN_PERM_DEFAULTS 删了, 所以这行闸写过"永久 403".
         2026-11-16 重新加入: key 回来了, 这行闸改成正常的权限判据 -- 远程开了
         [隐藏系统文件夹]操作权限 就能改, 没开就是 403. 本机(viaLocal)恒放行, 与其它项同口径. */
      if (!admPerm(req, 'browseopts')) {
        return sendError(res, 403, '当前账号没有[隐藏系统文件夹]操作权限, 请联系管理员开放');
      }
      let body;
      try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
      return sendJson(res, 200, setBrowseOpts(body || {}));
    }
    return sendJson(res, 200, getBrowseOpts());
  }

  if (p === '/api/roots') {
    const adm = requireAdmin(req);
    if (!adm.ok) return sendError(res, 403, '需要管理员(本机页面 / 托盘令牌 / 已登录的远程管理员)');
    if (req.method === 'GET') {
      return sendJson(res, 200, { folders: getRoots(), overrides: getOverrides() });
    }
    if (req.method !== 'POST') return sendError(res, 405, '只支持 GET / POST');
    // 2026-10-24 C 档(用户定案): 远程对 roots **整个只读** -- 一律 403, 不再有
    // "能改已有条目"的细粒度放行(原判定: 只比 path 集合, 挡新增/换路径). 那套放行随
    // "远程藏共享文件夹分区"一起废除: UI 上这分区对远程整体隐藏(spLoadConfig/spApplySec),
    // 留着服务端半扇门等于一个没有按钮的开关, 徒增"前后端口径不一致"的心智负担.
    // 规则(overrides)/隐藏名单/改名/排序/可见用户/移除 全走这一个写入口(writeRootsFile
    // 唯一的请求侧调用点就是这里), 一刀切干净. 想改共享内容只能回那台电脑.
    let body;
    try { body = await readJsonBody(req); } catch (e) { return sendError(res, 400, e.message); }
    // 一刀在所有解析之前: 远程连读 body 的必要都没有(拒绝时磁盘上什么都没发生).
    // 14 项[共享文件夹]操作权限(2026-10-31): 开着时远程也能改(2026-10-24 C 档的一律 403 到此放宽;
    // 风险由样板确认文案说明: 加一条指向盘符根的条目 + 文件直链 = 整块磁盘可读).
    if (!admPerm(req, 'roots')) {
      return sendError(res, 403, '当前账号没有[共享文件夹]操作权限, 请联系管理员开放');
    }
    const incoming = Array.isArray(body) ? body : (body && body.folders);
    if (!Array.isArray(incoming)) return sendError(res, 400, '需要 { folders: [{name,path}] }');
    // 路径归一: 反斜杠统一成 /, 压掉重复与尾斜杠, 小写. 只用于回答"这条是不是磁盘上那个根",
    // 不用于显示. 注意它**不**折叠 `..` / `.`, 也不裁前后空格 -- 所以它只配用来把 incoming
    // 对上 diskRoots(下面 find 那句), 不能拿去当"路径白名单"用. 远程那道判定走另一套, 见后.
    const normPath = (x) => String(x || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '').toLowerCase();
    // 缺字段 = **保留磁盘原值**:旧版那条保存路径只发
    // name / path,要是"缺字段就补个默认值",用户每保存一次文件夹清单,权限名单和覆盖就被清空一次.
    // 只有显式写 null / [] / {} 才算是"要清空".
    const diskRoots = getRoots();
    const next = normalizeRoots(incoming.map((it) => {
      const srcPath = (typeof it === 'string') ? it : (it && it.path);
      const prev = diskRoots.find((r) => normPath(r.path) === normPath(srcPath));
      const hasUsers = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'users');
      const hasHidden = it && typeof it === 'object' && Object.prototype.hasOwnProperty.call(it, 'hidden');
      return {
        name: (typeof it === 'string') ? undefined : (it && it.name),
        path: srcPath,
        users: hasUsers ? it.users : (prev ? prev.users : undefined),
        hidden: hasHidden ? it.hidden : (prev ? prev.hidden : undefined),
      };
    }));
    // (2026-10-24 前的远程细粒度判定已删: 那时"能改已有条目, 只挡新增/换路径",
    //  判定放 normalizeRoots 之后, 拿 resolve 口径比 path 集合. C 档后远程在更早处
    //  一律 403, 这里不再有远程分支 -- 本机路径的所有解析照旧.)
    // 顶层没有 overrides 这个键 -> 整个保留磁盘原值;显式 {} / null 才算清空
    const hasOv = Boolean(body) && !Array.isArray(body)
      && Object.prototype.hasOwnProperty.call(body, 'overrides');
    let nextOv = hasOv ? normalizeOverrides(body.overrides) : getOverrides();
    // 设置页那边"改名 / 删除文件夹"也是走这条保存,而它**只发 name / path**,
    // overrides 是从磁盘原样保留下来的.保留的键必须跟着这次的改名/删除走:
    //   * 改了显示名(路径没变) -> 键的第一段(根名)换成新名,不然老键指向一个不存在的根,
    //     紧接着那道校验就会 400 -- 用户只是改个名,却连保存都点不动;
    //   * 根被删掉 -> 它的覆盖项一起丢掉,同理(留着就是下一个 400,文件夹反而删不掉).
    // 显式传进来的 overrides 不在这里处理:那是用户在权限窗口里填的,由下面那道校验负责报 400.
    if (!hasOv) {
      const nameByPath = new Map();
      for (const r of diskRoots) nameByPath.set(normPath(r.path), normRelKey(r.name));
      const liveNames = new Set();
      const renamed = new Map();          // 老根名 -> 新根名(同一个路径,只换了名字)
      for (const r of next) {
        const rn = normRelKey(r.name);
        if (!rn) continue;
        liveNames.add(rn);
        const oldName = nameByPath.get(normPath(r.path));
        if (oldName && oldName !== rn) renamed.set(oldName, rn);
      }
      const kept = {};
      for (const [k, v] of Object.entries(nextOv)) {
        const seg = k.split('/')[0];
        if (renamed.has(seg)) {
          const moved = renamed.get(seg) + k.slice(seg.length);
          log(`文件夹"${seg}"改名了,覆盖项跟着改:${k} -> ${moved}`);
          kept[moved] = v;
        } else if (liveNames.has(seg)) {
          kept[k] = v;
        } else {
          log(`文件夹"${seg}"已不在清单里,丢掉它的覆盖项:${k}`);
        }
      }
      nextOv = kept;
    }
    // key 必须在某个已配置文件夹之下,且规整后非空;不合法直接 400 并且**一个字节都不写**
    // (否则会留下一条谁也用不到的孤儿键,权限窗口还会把它当真规则渲染出来)
    for (const k of Object.keys(nextOv)) {
      if (!validOverrideKey(k, next)) {
        return sendError(res, 400, '覆盖路径不合法(必须在某个已配置的文件夹之下,且不能为空)');
      }
    }
    // 覆盖范围变没变(按**路径**比:只有改显示名或调顺序不算变,不必白扫一遍)
    const beforeCover = roots.map((r) => rootCmpKey(r.path)).filter(Boolean).sort().join('\u0000');
    const afterCover = next.map((r) => rootCmpKey(r.path)).filter(Boolean).sort().join('\u0000');
    try { writeRootsFile(next, nextOv); } catch (e) { return sendError(res, 500, `写入 folders.json 失败: ${e.message}`); }
    roots = next;
    overrides = nextOv;
    rootsBroken = false;
    setRootsSorted(next);
    rootsCheckedAt = Date.now();
    try { rootsStamp = fs.statSync(CONFIG_FILE).mtimeMs; } catch { rootsStamp = -1; }
    log(`文件夹清单已更新:${next.length} 个(权限覆盖 ${Object.keys(nextOv).length} 条)`);
    // 加了/删了文件夹 -> 内置索引立刻过时.以前这里什么都不做,而"偏旧"判断又只看时间,
    // 于是"加完文件夹重启服务"也不会重建 -- 新加的东西一直搜不到(组合索引下 Everything
    // 正常时看不出来,一旦退回内置索引就露馅;内置索引模式则直接搜不到).
    // 引擎是"只用 Everything"时索引不参与搜索,不必花这个时间.
    const reindexing = (beforeCover !== afterCover) ? scheduleSearchRebuild('文件夹清单变了') : false;
    return sendJson(res, 200, {
      folders: next,
      // 覆盖表一并回给设置页:保存后可以直接核对"写进去的和窗口里的是不是一份"
      overrides: nextOv,
      // 设置页据此告诉用户"正在后台重建"还是"索引没变,不用重建"
      reindexing,
      indexCoversRoots: rootsCoveredByIndex(),
      indexBuilding: !!searchScan.running,
    });
  }

  // 取消正在跑的转封装(前端"取消"按钮).**只停这一部片**的任务,不碰队列里别人的.
  // 为什么需要一个显式接口:用户点了"算了,不看了"之后,那个几十分钟的重编码不该继续占 CPU/磁盘.
  // ⚠ 2026-10-17 起没有"宽限期自动停"了(见 sweepPlayJobs 那段注释): 服务端**不会**再因为
  //   "没人来问"而杀任务, 所以这条接口就是唯一能主动停掉它的地方(另外托盘停止服务是硬件级).
  if (p === '/api/play/cancel' && req.method === 'POST') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    // 音轨维度:前端切到第 2 条之后再点取消, 取消要打在**那一条**的任务上(键里含音轨, 见 playTarget)
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), await probeAudioInfo(abs, st));
    // 记下这次取消是**谁**发起的, 排查"任务怎么突然没了"全靠这一行. 只有四种来源:
    //   page = 灯箱那颗 [取消转封装] / chip = 网页右下角状态条 /
    //   nav  = 关灯箱 / 换片时收尾 / sp = 设置页 -> 任务 -> [取消].
    // 不带 from 的请求一律按 sp 算(默认值只有这一个, 见下面那行).
    // ★ 2026-10-17: page 与 chip **合并成同一句**(用户要求: 都是"在网页里取消", 不必区分),
    //   并把"转封装/转码"说准(拿得到档位就说准, 拿不到就按还没开档算转封装).
    // ★ 2026-10-21: 托盘那颗 [取消任务] 随 15 个设置窗口一起搬进网页设置页, 所以这里原来的
    //   'tray' 口径作废, 改叫 sp. 老客户端若还发 from=tray 会落进 sp 那一支(文案相同).
    const from = u.searchParams.get('from') || 'sp';
    const fForce = u.searchParams.get('force') === '1';
    const prog = playProg.get(playTarget(abs, st, audioIdx, fForce).key) || {};
    const word = ((typeof prog.tier === 'number' && prog.tier >= 2) || fForce) ? '转码' : '转封装';
    const why = (from === 'page' || from === 'chip') ? ('你在网页取消了这次的' + word)
      : from === 'nav' ? '离开播放页时自动取消(这次没按过后台)'
        : ('你在设置页取消了这次的' + word);
    const stopped = cancelPlayJob(abs, st, audioIdx, why, u.searchParams.get('force') === '1', from);
    // 没在转也回 200 + stopped:false:前端据此把按钮收起来,不必把它当错误
    // ⚠ playStatus 这里**必须走只读档(start:false)**:它的默认行为是"没有任务就顺手开一个",
    //   而前端每次关灯箱/切下一张都会发一条 from=nav 的 cancel -- 带上那个副作用就成了
    //   "每部看过的片都给它在缓存里留一整份副本",连浏览器本来就能直播的 mp4 也不放过
    //   (2026-10-16 用户报的:play 桶里三个文件反查源文件全是 native=true).
    // ⚠ force 也要跟着传:强制任务用的是独立键,回状态时查错键就会报"没在转"(见 findPlayJob).
    return sendJson(res, 200, { rel, audioIdx, stopped, cancelled: stopped,
      ...playStatus(abs, st, audioIdx, { start: false, force: u.searchParams.get('force') === '1' }) });
  }

  // 清掉一条"已取消"记录(2026-10-18): 取消卡上的 [我知道了] 调它 --
  // "这张卡我读完了, 以后别再拿它拦我". 删掉之后, 下次打开这部片走正常分派(→ 选择屏),
  // 而不是又弹一次取消卡.
  // 为什么需要一个**独立**接口: 取消记录只被 `retry=1` 清掉, 而带 retry=1 的三处(打开该片 /
  // [重新转封装] / 从后台切回前台)都会**直接起任务** -- "读完了但先不转"这件事以前没有出口.
  // ⚠ 只删**已取消**的那条: 正在跑的任务删了会让它脱离账本(取消按钮就找不到它了), 失败的删了
  //   会把原因擦掉(那是负缓存). 两种情况都照实回 cleared:false, 不报错.
  // ⚠ 这里**不用** probeAudioInfo(那是 ffprobe, 几百毫秒): 前端传的是它自己那条轨, 键对不上
  //   就什么都不做, 代价只是 cleared:false.
  if (p === '/api/play/ack' && req.method === 'POST') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const audioIdx = Math.max(0, Math.floor(Number(u.searchParams.get('audio')) || 0));
    const force = u.searchParams.get('force') === '1';
    const { t, rec } = findPlayJob(abs, st, audioIdx, force);
    let cleared = false;
    if (rec && rec.cancelled) {
      playJobs.delete(t.key);
      cleared = true;
      log(`已确认取消:${path.basename(abs)}(${rec.cancelled})`);
    }
    return sendJson(res, 200, { rel, audioIdx, cleared });
  }

  // 把这次转封装标成"后台"(历史接口, 2026-10-17 起降级为**无实际作用**):
  // 以前它给任务打一个豁免标志, 让宽限期清扫别把"页面已关"的任务杀掉; 现在宽限期清扫已经删了,
  // 所有任务都不再依赖"有人在看", 所以这里只剩记录一个字段 + 回包, 给旧页面/旧脚本兼容用.
  // ⚠ 只对"正在转的任务"有效;没有任务(或已经失败/取消)时回 { ok:false }.
  if (p === '/api/play/background' && req.method === 'POST') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), await probeAudioInfo(abs, st));
    // force=1:客户端报"这个编码我解不了" -> 两个键都找一遍(见 findPlayJob),
    // 找不到再退回普通键的判断(前端不一定带 force 参数).
    const force = u.searchParams.get('force') === '1';
    const { rec } = findPlayJob(abs, st, audioIdx, force);
    if (!rec || rec.cancelled || rec.error) {
      return sendJson(res, 200, { ok: false, rel, audioIdx, reason: 'nojob', ...playJobsSnapshot() });
    }
    rec.background = true;
    rec.lastSeen = Date.now();
    log(`转封装转后台:${path.basename(abs)}${audioIdx ? `(第 ${audioIdx + 1} 条音轨)` : ''}${rec.force ? '(强制重编码)' : ''} -- 页面关掉也会转完`);
    return sendJson(res, 200, { ok: true, rel, audioIdx, background: true, ...playJobsSnapshot() });
  }

  if (req.method !== 'GET' && !isHead) return sendError(res, 405, '只支持 GET');

  if (p === '/' || p === '/index.html') return serveIndex(req, res);
  // 独立设置页文档(2026-11-03 抽离): 组装自 index.html, 见 serveSettings 的注释
  if (p === '/settings' || p === '/settings.html') return serveSettings(req, res);
  if (p === '/favicon.ico' || p === '/favicon.svg') return serveStatic(res, path.join(PUBLIC_DIR, 'favicon.svg'), 'image/svg+xml', 'private, max-age=3600', req);
  /* 样式表 (2026-12-10 从 index.html 内联抽出来). 与 favicon 同类: 随包静态资源,
     没有任何权限或路径校验需求, 所以不进 /api.
     !!! 缓存用 no-cache 不是 no-store: 它已带内容 ETag (serveStatic 按 size + mtime 算),
       要的是"可以落盘, 但每次先来问一句" -- 没改就是 304, 改了必然是新的.
       写成 no-store 会让每次刷新都全量重下 367 KB. */
  if (p === '/app.css') return serveStatic(res, path.join(PUBLIC_DIR, 'app.css'), 'text/css; charset=utf-8', 'no-cache', req);
  // 设置页"字幕样式"预览窗的两个素材(2026-10-21): 9 秒三段纯色静音 mp4(约 5KB) + 一条密笔画中文 vtt.
  // 为什么走 serveRaw 而不是 serveStatic: 预览要按场景 seek(0.15 / 3.15 / 6.15 秒),
  // 没有 Range 支持的话浏览器只能整份重下, seek 会卡住; serveRaw 本来就带 Range / ETag / 304.
  // 它们没有任何权限或路径校验需求(就是两个随包文件, 和 favicon.svg 同类), 所以不进 /api.
  if (p === '/cue-preview.mp4') return serveRaw(req, res, path.join(PUBLIC_DIR, 'cue-preview.mp4'), false);
  if (p === '/cue-preview.vtt') return serveRaw(req, res, path.join(PUBLIC_DIR, 'cue-preview.vtt'), false);

  /* 运行统计 (/api/stats): 给托盘探活与排障用. 纯读内存, 不写盘; 唯一的系统调用是
     cacheFreeBytes 的一次 statfs (取不到就 null). 不需要管理员权限也能回答的几个数字
     也在这里, 但入口仍挂在 requireAdmin 后面 -- 口径见归档文档 4.4, 不新增匿名可读面.
     caches 只挑有名字的 Map/Set, 值都是 size, 不含任何路径或账号. */
  if (p === '/api/stats') {
    const adm = requireAdmin(req);
    if (!adm.ok) return sendAdminDenied(res, adm);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, 405, '只支持 GET');
    return sendJson(res, 200, {
      uptime: Math.round(process.uptime()),
      rss: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      reqTotal: reqStatTotal,
      requestsPerMin: reqStatsSnapshot(),
      caches: {
        listCache: listCache.size,
        coverCache: coverCache.size,
        coverInFlight: coverInFlight.size,
        staticCache: staticCache.size,
        derivedDoc: derivedDocs.size,
        realRootCache: realRootCache.size,
        dimCache: dimCache.size,
        metaCache: metaCache.size,
        fpCache: fpCache.size,
        durCache: durCache.size,
        videoDimsCache: videoDimsCache.size,
        extSubCache: extSubCache.size,
        probeCache: probeCache.size,
        trackCache: trackCache.size,
        mkvCache: mkvCache.size,
        subInfoCache: subInfoCache.size,
        audioInfoCache: audioInfoCache.size,
        playJobs: playJobs.size,
        playProg: playProg.size,
        inFlight: inFlight.size,
        thumbFailed: thumbFailed.size,
      },
      syncClients: syncClients.size,
      playQueue: { queued: playQueue.length, active: playActive },
      diskFree: cacheFreeBytes(),
    });
  }

  if (p === '/api/config') {
    // 设置页要全量清单(用来编辑权限):?full=1,判定走 requireAdmin -- 本机页面 / 托盘令牌 /
    // 已登录的远程管理员三条都认. ★ 这里以前写的是"只认本机 + 托盘令牌", 那是 1.10.0 之前的
    // 旧话: 当时注释和 403 文案一起改了, 唯独这两行没跟上, 于是注释比代码严了一整版.
    // 未授权**直接 403**,不许静默降级成过滤后的清单:权限窗口照着残缺清单显示,
    // 用户会以为自己配过的权限整片没了,回头一保存就真没了.
    const wantFull = u.searchParams.get('full') === '1';
    // 管理身份只算一次: 本机页面/令牌, 或已登录的远程管理员(2026-10-21 起)
    const adm = requireAdmin(req);
    if (wantFull && !adm.ok) {
      return sendError(res, 403, '需要管理员: 本机页面,托盘令牌,或已登录的远程管理员');
    }
    const cs = getCovers();
    const folderList = getRoots();          // 读一次,顺带刷新 rootsBroken(handle 开头也读过一次,这里是缓存命中)
    // 这个用户看得见的那些文件夹(本机 / full = 全量)
    const visibleRoots = wantFull ? folderList : rootsFor(user);
    // 需要在页面上提示的问题(顶部的黄条):可写性 / 配置损坏
    const warnings = [];
    if (DATA_DIR_RELOCATED) {
      warnings.push(`程序目录不可写, 配置已改放在 ${DATA_DIR}. `
        + '如需固定位置, 请设置环境变量 LANSHELF_DATA');
    }
    if (rootsBroken) warnings.push('folders.json 损坏, 文件夹列表已停用. 请在设置页的"共享文件夹"中保存一次以修复');
    if (usersBroken) warnings.push('users.json 损坏, 已拒绝所有访问. 请在设置页的"用户与账号"中重新保存');
    // 没装 sharp:功能不受影响,但缩略图慢得多(实测约 15 倍),体积大一倍.
    // 这种情况以前只在日志里有一行,用户永远不知道 -- 页面上必须说一句,并给出怎么修.
    if (!sharpMod && !process.env.SHARP_DISABLE) {
      warnings.push('未安装 sharp, 图片缩略图正由 Windows 自带引擎生成(速度约慢 15 倍, 文件体积约大一倍). '
        + '如需提升性能, 可安装 sharp: 执行 npm i -g sharp(全局安装, 安装到 Program Files 无需管理员权限), '
        + '或放入项目的 node_modules. 也可通过 SHARP_PATH 指定 sharp 路径, 程序会自动查找');
    } else if (!sharpMod && process.env.SHARP_DISABLE) {
      warnings.push('SHARP_DISABLE 已设置, 图片缩略图强制使用 Windows 自带引擎');
    }
    return sendJson(res, 200, {
      version: APP_VERSION,
      // full 时把 users 一起给出(权限窗口要按名单渲染);过滤后的清单不带名单,免得把
      // "还有哪些账号"泄露给局域网用户
      folders: visibleRoots.map((r) => (wantFull
        ? { name: r.name, path: r.path, hidden: r.hidden || [], ...(r.users === undefined ? {} : { users: r.users }) }
        : { name: r.name, path: r.path })),
      // 覆盖表只在 ?full=1(即 requireAdmin 通过)时给出
      overrides: wantFull ? getOverrides() : undefined,
      rootLabel: '首页',
      authRequired: usersBroken || getUsers().length > 0,
      // 哪些配置文件是坏的(老字段,前端仍兼容)
      configBroken: { folders: rootsBroken, users: usersBroken },
      // 数据目录 / 可写性:装到 Program Files 这类只读位置时,托盘和页面都要提醒
      dataDir: DATA_DIR,
      appDirWritable: APP_DIR_WRITABLE,
      // 局域网地址(托盘菜单"复制局域网地址"的网页等价物).页面顶栏/设置页显示它,
      // 手机用户不用回电脑前看托盘才知道该输哪个地址.
      lanUrls: lanUrls(),
      port: PORT,
      warnings,
      // 账号名单只在 wantFull 时给(那是管理视角). 过滤后的清单只给个数 --
      // 托盘气泡需要"有没有账号"这一个数, 而"这台机器上还有哪些账号"不该泄给局域网浏览者.
      // (2026-10-21 之前是无条件 publicUsers(), 等于把账号名表发给任何能通过 Basic 的人.)
      users: wantFull ? publicUsers(true) : undefined,
      userCount: getUsers().length,
      // 我是谁: 页面靠它决定"能不能改配置 / 要不要显示登录卡片".
      // viaLocal=true 时 user 为 null(本机免密, 没有登录人这回事).
      me: {
        // 必须永远是确定的布尔值 -- 未通过管理鉴权时 adm 是 {ok:false,reason:'denied'},
        // 没有 viaLocal 字段, 直接透传会让前端读到 undefined, "是不是本机"的三态判断就废了.
        // 而"是不是本机"和"有没有管理权"是两件独立的事: 本机打开但没登录, 照样 viaLocal=true.
        viaLocal: adm.ok ? adm.viaLocal : isLocalRequest(req),
        // 非管理员时用 Basic 认证出来的那个人(好让页面能说"你是 alice, 但没有管理权限")
        user: adm.ok ? adm.user : (user || null),
        role: adm.ok ? adm.role : null,
        admin: adm.ok,
      },
      admin: {
        remoteEnabled: getAdminCfg().remoteEnabled,
        remotePerms: getAdminCfg().remotePerms,
        /* 调用人自己那份清单(2026-11-17): 首屏 spPerm 需要它, 否则账号自己那份收权后首屏仍按全局判灰.
           只给登录管理员本人, 不泄他人; 本机 / 未登录 / 普通账号一律 null = 继承全局. */
        myPerms: (adm.ok && !adm.viaLocal && adm.user)
          ? lookupUserPerms(getAdminCfg().userPerms, adm.user) : null,
      },
      covers: cs.list,
      coverAuto: cs.auto,
      videoThumbSecond: getThumbCfg().videoSecond,
      videoThumbs: Boolean(ffmpegPath()),
      remux: Boolean(ffmpegPath()),
      // 转码器档位 + 这台机器上各编码器的现状(设置页"视频播放"那三选靠它显示文字).
      // 注意 hardware[].can 只是"这份 ffmpeg 带这个编码器",能不能真编要按文件预检.
      transcoder: getThumbCfg().transcoder || 'auto',
      encoders: ffmpegEncoderStatus(),
      // 图片缩略图引擎:页面据此显示"当前用 sharp 还是 PowerShell 兜底"
      imageThumbs: imageThumbsInfo(),
      // 浏览图源:页面据此决定卡片/列表那张图用缩略图还是原图(见 BROWSE_SOURCES)
      thumbs: thumbBrowseInfo(),
      // 透明图转 JPEG 时铺的底色:页面卡片的背景**要跟这个一致**,否则会看到一块补丁
      thumbBg: '#' + THUMB_BG,
      // 主题:新设备默认用哪一档(白色主题 / 黑色主题 / 自动).
      // 每个浏览器自己选的那一档不存在服务端(各自在 localStorage + cookie 里),
      // 所以这里只是把设置带给页面;"默认"本身已经注入在 <html data-theme-pref> 上了.
      theme: {
        default: getThemeCfg().default,
        modes: THEME_MODES,
        cookie: 'fb-theme',
        file: THEME_FILE,
      },
      listLimit: LIST_LIMIT,
      // 搜索能力:前端据此决定两个搜索键能不能点
      search: {
        enabled: true,
        indexed: searchScan.files,          // 只数文件(📄 的提示里写的就是"N 个文件")
        dirs: searchScan.dirs,
        ready: searchReady(),               // 三种模式下"能靠什么"不一样,见 searchReady()
        scanning: searchScan.running,
        stale: !searchIdxFresh(),
        max: searchCfgEffective().resultMax,
        // 'auto'(组合索引)| 'everything'(只用 Everything,不兜底) | 'index'(只用内置索引)
        engine: searchEngineMode(),
        // 本进程实际按哪个引擎在跑 + "有设置待重启才生效"(设置页据此提醒)
        engineApplied: searchEngineApplied,
        enginePendingRestart: !!searchEngineApplied && searchEngineMode() !== searchEngineApplied,
        // 下面这几个是"设置搜索索引"窗口要的:扫描上限,撞顶标记,索引文件本身,上次搜索走的哪条路
        indexFile: SEARCH_IDX_FILE,
        scanLimit: searchCfgEffective().scanLimit,
        hitLimit: searchScan.hitLimit,
        limitUsed: searchScan.limitUsed,
        scanError: searchScan.error || '',
        // 索引是不是已经在内存里(惰性载入):没载入不代表不可用,只代表"还没被搜到过"
        indexLoaded: searchIdxLoaded,
        // 扫描进度(文件数会卡在上限上不动,目录数才看得出还在推进)
        dirsDone: searchScan.dirsDone || 0,
        pendingDirs: searchScan.pendingDirs || 0,
        staleHours: searchCfgEffective().staleHours,
        rebuildHours: searchCfgEffective().rebuildHours,
        indexMaintained: searchEngineMode() !== 'everything',
        // 这份索引**是按哪些根建的**:和当前配置不一样时,窗口要主动说明"数字变小是正常的"
        indexRoots: searchScan.scanRoots || [],
        // 这份索引覆盖的范围还是不是现在配置的范围(按路径比;false = 建议重建).
        // 加/删文件夹后服务端会自己重建,这个字段给页面判断"要不要提示".
        indexCoversRoots: rootsCoveredByIndex(),
        indexScanMs: searchScan.scanMs || 0,
        lastQuery: { engine: searchLast.engine, ms: searchLast.ms, at: searchLast.at, q: searchLast.q, err: searchLast.err || '', fellBack: !!searchLast.fellBack, fails: searchLast.fails || 0 },
        ...indexStat(),
        everything: evStatus(),
      },
      // 队列现状(诊断用):缩略图和转封装是两套队列,这里能看出谁在忙,排了多少
      queues: { thumbActive: genActive, thumbWaiting: genQueue.length, playActive, playWaiting: playQueue.length },
    });
  }

  if (p === '/api/thumbcache') {
    const cfg = getThumbCfg();
    /* 轻量只读配置分支 (2026-11-19 统一架构 cleancfg 域): ?cfg=1 只回自动清理配置的
       10 个字段, 复用上面已规范化的 cfg (勿再调 normalizeThumbCfg, 否则丢启动戳),
       在 cacheStatCached 之前命中返回, 不遍历目录 / 不算旧位置 / 不做空登记清写盘.
       这是画面欺骗第二层 (切页面时效新鲜) 的取数口, 15s 一轮. 只读, 不设 requireAdmin
       (与整份 GET 同源同等级, 本机免登录可读), 返回字段是整份 GET 的子集, 不新增泄露面. */
    if (u.searchParams.get('cfg') === '1') {
      return sendJson(res, 200, {
        auto: cfg.auto,
        videoSecond: cfg.videoSecond,
        lastClean: cfg.lastClean,
        lastCleanRemoved: cfg.lastCleanRemoved || 0,
        lastCleanFreed: cfg.lastCleanFreed || 0,
        lastCleanKept: cfg.lastCleanKept || 0,
        /* nextCleanAt 不在 cfg 对象里, 照整份 GET 同式现算 (四类全关给 0).
           ⚠ 判据必须走 anyAutoOn, 不能写 cfg.auto -- 四细分之后它是对象, 恒为真值,
             那样四类全关时仍会下发一个时间点, 前端就画"下次检查 约 6 小时后",
             与结果行"四类全部关闭, 未执行自动清理"直接打架. */
        nextCleanAt: anyAutoOn(cfg.auto)
          ? Math.max(STARTED_AT + CLEAN_BOOT_DELAY_MS, (cfg.lastClean || 0) + CLEAN_INTERVAL_MS)
          : 0,
      });
    }
    /* 轻量播放配置分支 (本轮 playcfg 域): 供视频播放页配置回显与运行时读数共用.
       故意不算缓存占用, 不读 prevDir, 不写任何文件, 避免 playcfg 轮询触发整份 GET 的目录遍历. */
    if (u.searchParams.get('cfg') === 'play') {
      const ff = ffmpegPath();
      return sendJson(res, 200, {
        ffmpeg: cfg.ffmpeg || '',
        ffmpegActive: ff || '',
        ffmpegSource: ff ? ffmpegSource : '',
        ffmpegShadowed: ff ? ffmpegShadowed : '',
        transcoder: cfg.transcoder || 'auto',
        encoders: ffmpegEncoderStatus(),
        lastTranscode: { ...lastTranscode },
      });
    }
    const dir = cacheDir();
    const st = await cacheStatCached(dir);
    /* 旧位置(2026-10-27): 改目录后原来那份缓存不会自己走 -- 以前界面上连它占了多少都
       看不到. prevSafe() 是唯一合法值(拒绝盘符根 / 当前目录 / 两者的父子关系),
       数字用 prevStatCached 现算(30 秒记忆, 那个目录可能有几千个文件). */
    let pv = prevSafe();
    let prevFiles = 0, prevBytes = 0, prevBuckets = null;
    if (pv) {
      const ps = await prevStatCached(pv);
      prevFiles = (ps.imgFiles || 0) + (ps.vidFiles || 0) + (ps.subFiles || 0) + (ps.playFiles || 0);
      prevBytes = (ps.imgBytes || 0) + (ps.vidBytes || 0) + (ps.subBytes || 0) + (ps.playBytes || 0);
      /* 四桶明细(2026-10-28, 样板 v2b): 面板的 2x2 分格统计用. 合计(prevFiles/prevBytes)
         继续单算(搬运/删除确认框都读它们). key 用前端 NAME 表的键(cover 而不是 vid). */
      prevBuckets = [
        { key: 'img', files: ps.imgFiles || 0, bytes: ps.imgBytes || 0 },
        { key: 'cover', files: ps.vidFiles || 0, bytes: ps.vidBytes || 0 },
        { key: 'sub', files: ps.subFiles || 0, bytes: ps.subBytes || 0 },
        { key: 'play', files: ps.playFiles || 0, bytes: ps.playBytes || 0 },
      ];
    }
    /* 空登记自动清(2026-10-29): files 归 0 之后这条登记再没有可做的事 -- 面板判据本来就是
       files > 0, 而 [打开旧位置] 只靠登记去弹资源管理器, 于是"改过一次缓存目录"会永远留一个
       指向空目录的按钮. 搬运中不碰: 中途 files 归 0 是过程不是结论, prevMove 收尾自己会清.
       写盘放在 GET 里是有意的: 只有这里会现算 files, 判完当场清比另开一条动作少一次状态
       (30 秒记忆保证最多写一次 -- 清完 prevSafe() 就返回空, 后面不再进这段). */
    if (pv && prevFiles === 0 && !(prevJob && prevJob.state === 'running')) {
      setThumbCfg({ ...cfg, prevDir: '' });
      invalidatePrevStat();
      log(`旧位置已空, 清掉登记:${pv}`);
      pv = '';
    }
    return sendJson(res, 200, {
      dir: cfg.dir,
      defaultDir: DEFAULT_CACHE_DIR,
      effectiveDir: dir,
      /* 旧位置: 上一次用的缓存目录里还剩什么(2026-10-27). 空串 = 没有需要提示的.
         前端只在 prevDir 非空且 files > 0 时画那个面板. */
      prevDir: pv,
      prevFiles,
      prevBytes,
      prevBuckets,
      // 缓存根为什么落在这儿(env / portable-flag / portable-flag-off / portable-data /
      // removable / localappdata / basedir-fallback).设置页据此显示"来源",排障时也和日志对得上.
      source: cfg.dir ? 'custom' : CACHE_ROOT_SOURCE,
      cacheRoot: CACHE_ROOT,
      /* 上一个缓存位置的搬运快照(2026-10-28): 内存态, 重启即失 --
        那次搬运本来也断了, 刷新页面能接着看进度靠的就是每次读这份快照).
        kept = 同名不同大保留的(不覆盖也不删), 与"删不掉"并进 partial -- 不拆新状态
        (2026-10-28 用户裁决: 两成因的按钮/说明行为同构, 数据本就分开, 只欠精确文案);
        前端告警行按 kept/undeleted 分开组句. */
      prevMove: prevJob ? {
        id: prevJob.id, state: prevJob.state, total: prevJob.total, done: prevJob.done,
        moved: prevJob.moved, same: prevJob.same, kept: prevJob.kept,
        keptBytes: prevJob.keptBytes, removedTmp: prevJob.removedTmp,
        totalBytes: prevJob.totalBytes || 0, movedBytes: prevJob.movedBytes || 0,
        undeleted: prevJob.undeleted || 0, undeletedBytes: prevJob.undeletedBytes || 0,
        remainFiles: prevJob.remainFiles || 0, remainBytes: prevJob.remainBytes || 0,
        error: prevJob.error || '',
      } : null,
      /* 目标盘可用空间(2026-10-27): 搬运确认框的"目标盘当前可用 X"读这里.
         null = statfs 取不到(老 Node), 前端对 null 整行不画. */
      freeBytes: cacheFreeBytes(),
      auto: cfg.auto,
      videoSecond: cfg.videoSecond,
      lastClean: cfg.lastClean,
      lastCleanRemoved: cfg.lastCleanRemoved || 0,
      lastCleanFreed: cfg.lastCleanFreed || 0,
      lastCleanKept: cfg.lastCleanKept || 0,
      /* 下一次自动清理大概什么时候(2026-10-27). 由服务端算, 不让前端算:
         浏览器不知道进程什么时候启动, 也就分不出"启动 15 秒那一趟"和"上次清理 +6 小时".
         两个时钟只在一个地方读, 才不会出现"页面说 6 小时, 实际 15 秒后就跑"这种对不上.
         四类全关时给 0 = 不会跑(前端据此隐藏"下次检查"那一行).
         ⚠ 判据走 anyAutoOn, 不写 cfg.auto -- 见 ?cfg=1 那处的说明. */
      nextCleanAt: anyAutoOn(cfg.auto)
        ? Math.max(STARTED_AT + CLEAN_BOOT_DELAY_MS, (cfg.lastClean || 0) + CLEAN_INTERVAL_MS)
        : 0,
      files: st.files,
      bytes: st.bytes,
      playFiles: st.playFiles,
      playBytes: st.playBytes,
      /* 视频缓存上限(Q1 第 15 版): 只给**算出来的结果**, 不给原始配置.
         capLimit 为 null = 不限模式. 前端拿它做两件事:
           作用 A  比较 playBytes > capLimit, 超了就挂面板告警
           作用 B  准入拒绝时说明"上限是多少"(那一档的数字另由 507 响应体给)
         [WARN] 不要在这里下发 capCeil / capRatio / capFixed --
           那三个是原始配置, 属于 ?full=1 的范围(与本对象里 overrides / users 同档).
           capLimit 不敏感: 它就是一个数字, 局域网用户本来就看得到 playBytes. */
      capLimit: effectiveCapLimit(),
      capMode: effectiveCapMode(),
      /* 自动模式公式里的两个输入, 供设置页"实际上限"那颗 ? 的说明行做算术展示
         (Q1 6.6.3.1). 不下发的话前端只能拿硬编码兜底值算, 于是说明行报的
         "可用空间 263.9 GB / 结果为 10 GB" 与框里服务端算出的数对不上 --
         2026-12-13 实测就是这个现象.
         与 capCeil / capRatio / capFixed 分开: 那两个是**可写配置**, 这两个是**当下读数**,
         读数不敏感(局域网用户本来就看得见 freeBytes), 不必等管理员. */
      capFreeGB: (() => {
        const fb = cacheFreeBytes();
        return fb === null ? null : Math.round(fb / GB * 10) / 10;
      })(),
      /* 环境变量是否接管了上限. 与 search 那边的 envLocked 同一语义(11505 行那段注释):
         被接管时设置页要把控件置灰并说明原因.
         [WARN] 叫 capEnvLocked 不叫 envLocked -- thumbs 对象里已经有别的 envLocked
           (thumbBrowseInfo 那个, 管的是 THUMB_SOURCE_MAX_MB), 同名会互相盖掉. */
      capEnvLocked: PLAY_CACHE_MAX > 0,
      /* 三个原始配置值. **只在管理员视角下给** -- 它们是可写的配置参数.
         [WARN] 这里有两个坑, 都实测过:
           1  不能用 wantFull: 那是 /api/config 分支里的局部变量, handle() 走到本分支时
              不在它的作用域里 -> ReferenceError, 整个 GET 500.
           2  不能只用 admPerm(req,'cache'): 本路由的 GET **不做 requireAdmin**
              (本机免登录可读, 见上面那段注释), 所以 req.__adm 是空的, admPerm 恒 false.
              结果就是管理员也永远拿不到这三个值.
           正确判据: requireAdmin(req).ok -- 与 POST 分支同口径. 本机请求它返回 viaLocal=true. */
      ...(requireAdmin(req).ok ? {
        capCeil: cfg.capCeil,
        capRatio: cfg.capRatio,
        capFixed: cfg.capFixed,
      } : {}),
      // 转封装的半成品(.tmp).**不并进 playFiles**(它不是能用缓存, 只是垃圾),但要报出来:
      // 2026-10-17 之前它连数字都没有,"清空缓存后还占着几个 GB"根本查不到.
      playTmpFiles: st.playTmpFiles,
      playTmpBytes: st.playTmpBytes,
      /* 半成品的两种状态分开报(2026-10-27): 前两个是残留(值得看见, 橙), convActive 是
         "此刻真在转的"(系统在干活, 灰) -- 颜色只编码这一件事: 灰=在忙, 橙=有额外占用.
         两个都不进任何合计(cacheStat 的 files/bytes 本来就不含 playTmp). */
      tmpStaleFiles: st.tmpStaleFiles || 0,
      tmpStaleBytes: st.tmpStaleBytes || 0,
      convActive: st.convActive || 0,
      // 图片 / 视频两半分开的数(2026-10 起):设置页那两颗清理按钮各自只报自己那一半
      // (原来只有合起来的 files/bytes,'清除缩略图缓存'就没法说清"这次到底会删多少").
      // imgFiles + vidFiles = files(视频封面在 files 里,play 的不算).
      imgFiles: st.imgFiles,
      imgBytes: st.imgBytes,
      vidFiles: st.vidFiles,
      vidBytes: st.vidBytes,
      // 字幕缓存(2026-10-27): 设置页"占用与清理"第四行用它. 个数只数 .vtt, 字节含配对 .json
      // (口径见 cacheStat 里那段注释). files/bytes 这两个**合计字段不含它** -- 合计口径这次
      // 由前端重新定义(img+vid+sub+play), 服务端的老字段保持原义, 免得托盘/别处跟着变.
      subFiles: st.subFiles,
      subBytes: st.subBytes,
      ffmpeg: cfg.ffmpeg || '',
      ffmpegActive: ffmpegPath() || '',
      ffmpegSource: ffmpegPath() ? ffmpegSource : '',
      // 转码器档位 + 各编码器现状:设置页"视频播放"里那三选和"重新检测"要用
      // (GET /api/thumbcache 是设置页读配置的主入口,放这儿它就不用再打第二个接口).
      transcoder: cfg.transcoder || 'auto',
      encoders: ffmpegEncoderStatus(),
      // 上次转码实际走的那条路(实况, 不是配置回显). 进程内保存, 重启后 at=0 -> 页面写"还没转过".
      lastTranscode: { ...lastTranscode },
      // 被当前来源顶掉的那一份(通常是 PATH 上的);非空 = "你 PATH 上那份没用上",设置页据此提醒
      ffmpegShadowed: ffmpegPath() ? ffmpegShadowed : '',
      // 图片缩略图引擎(sharp / PowerShell 兜底)现状 + 输出格式
      imageThumbs: imageThumbsInfo(),
      // 浏览图源 + 封面缓存现状(设置页那个下拉要显示真值;缓存条数是排查"封面为什么不出现"用的)
      thumbs: thumbBrowseInfo(),
      coverCache: coverCacheStat(),
      // 输出格式:配置的(它就是默认值,不用再 || jpg)
      thumbFormat: effectiveThumbFormat(),
      // 缓存根和搜索索引的现状:让设置页能把"缓存和配置已经分开,索引占了多大"显示出来
      cacheRoot: CACHE_ROOT,
      indexFile: SEARCH_IDX_FILE,
      ...indexStat(),
    });
  }

  // 搜索设置 + 现状:设置页"搜索与索引"一次拿齐.
  // 分两块:cfg = 文件里存的值(窗口要编辑的就是它),status = 实际状态;
  // envLocked 列出被环境变量接管的项 -- 窗口据此把那些控件置灰并说明原因.
  if (p === '/api/searchcfg') {
    // 带 ?probe=1(设置页的"刷新"和每次打开都带)就先把 Everything 探活一遍,
    // 让返回的 status.everything 是**此刻**的真实状态,而不是上次查询留下的快照.
    let probeDone = false;
    let probeResult = null;
    if (u.searchParams.get('probe') === '1') {
      probeDone = true;
      try { probeResult = await evProbe(); } catch (e) { probeResult = { ok: false, reason: '探活失败:' + (e && e.message || e) }; }
      evApplyProbe(probeResult);
    }
    return sendJson(res, 200, {
      cfg: getSearchCfg(),
      defaults: SEARCH_CFG_DEFAULT,
      effective: searchCfgEffective(),
      envLocked: Object.keys(SEARCH_ENV),
      envValues: SEARCH_ENV,
      file: SEARCH_CFG_FILE,
      // 设置页"刷新"/打开时会带 ?probe=1:那就**真的去问一次** Everything 再回状态,
      // 否则这里只是读缓存 -- 中途关掉 Everything 也照样显示"数据库已连接"(这一版的修复点).
      probed: probeDone,
      status: {
        indexFile: SEARCH_IDX_FILE,
        ...indexStat(),
        // 索引**覆盖哪些文件夹**必须给出来:不然用户改了共享目录之后,只看到
        // "已索引"的数字变小了,会以为索引坏了(实际是统计口径变了).
        rootCount: getRoots().length,
        rootNames: getRoots().map((r) => r.name),
        indexed: searchScan.files,
        dirs: searchScan.dirs,
        ready: searchReady(),
        scanning: searchScan.running,
        stale: !searchIdxFresh(),
        hitLimit: searchScan.hitLimit,
        limitUsed: searchScan.limitUsed,
        // 扫描出错(比如写入 search.idx 失败)以前只在日志里,窗口永远看不到
        scanError: searchScan.error || '',
        indexLoaded: searchIdxLoaded,
        // 扫描进度(文件数会卡在上限上不动,目录数才看得出还在推进)+ 索引身份
        dirsDone: searchScan.dirsDone || 0,
        pendingDirs: searchScan.pendingDirs || 0,
        indexRoots: searchScan.scanRoots || [],
        indexScanMs: searchScan.scanMs || 0,
        engine: searchEngineMode(),
        // 索引在这个模式下**参不参与搜索**:窗口据此把"已索引/偏旧"那几行改成"不维护"
        indexMaintained: searchEngineMode() !== 'everything',
        // 索引覆盖的范围还是不是现在配置的范围(false = 待重建,窗口那一行 ⚠ 用它判断)
        indexCoversRoots: rootsCoveredByIndex(),
        engineApplied: searchEngineApplied,
        enginePendingRestart: !!searchEngineApplied && searchEngineMode() !== searchEngineApplied,
        lastQuery: { engine: searchLast.engine, ms: searchLast.ms, at: searchLast.at, q: searchLast.q, err: searchLast.err || '', fellBack: !!searchLast.fellBack, fails: searchLast.fails || 0 },
        everything: evStatus(),
      },
    });
  }

  // ---------------------------------------------------- 网页设置页专用(本机管理)

  // 目录浏览.网页设置页里"添加共享文件夹 / 选子文件夹 / 选缓存目录 / 选 Sharp 目录 /
  // 指定 ffmpeg.exe"这几处浏览器**没有**等价物(托盘那套系统原生 IFileOpenDialog 已随设置窗口一起删除):
  // 页面拿不到服务器磁盘的目录树,只能由服务端列出来给它渲染.
  // ⚠ 安全边界(2026-10-21 收紧):这里走 requireLocalPage, **远程管理员也是 403** --
  //   它暴露的是"这台电脑整块磁盘的目录名", 不是配置, 与 /api/users 和 /api/roots 归为一类
  //   (那两条分别决定"谁能进门""能看到哪些文件", 也只认本机). 远程管理员能改的是纯显示 /
  //   运维那一摊: 文件夹封面, 缩略图缓存, 主题, 搜索. 这里只回名字/路径/大小, 不回任何文件内容.
  if (p === '/api/browse') {
    // 14 项[显示服务器磁盘]查看权限(2026-10-31): 本机页面照旧(requireLocalPage);
    // 远程管理员开着这项时也能列目录树(现为一律 403). 只回目录名/路径/大小, 不回文件内容.
    requireAdmin(req); // 只为把鉴权结果挂上 req.__adm, 供 admPerm 读
    if (!(requireLocalPage(req) || admPerm(req, 'browse'))) {
      return sendError(res, 403, '当前账号没有[显示服务器磁盘]查看权限, 请联系管理员开放');
    }
    const raw = String(u.searchParams.get('path') || '').trim();
    const wantFiles = u.searchParams.get('files') === '1';
    // hidden=1(2026-10-23): 设置页目录树的 [显示隐藏] 开关开着时, 这次请求放开两类过滤,
    //   并给条目注记 hidden:true(用户隐藏)/sys:true(系统目录)让前端做弱化渲染.
    //   接口本身只认本机(requireLocalPage), 局域网用户碰不到, 泄露面为零;
    //   /api/list(主界面)没有这个参数, 那边一个字都不动.
    const showHidden = u.searchParams.get('hidden') === '1';
    // 扩展名过滤(选 ffmpeg.exe 时用).空 = 不过滤.
    const exts = String(u.searchParams.get('ext') || '').toLowerCase()
      .split(',').map((x) => x.trim()).filter(Boolean);

    // 不传 path = 列盘符. 显示名走 listDrives(): "备份 (G:)" 这种卷标 + 盘符的写法,
    // 与 Windows 资源管理器一致. 探 A-Z 不用 wmic(新系统上已经被移除了).
    if (!raw) {
      const drives = await listDrives();
      return sendJson(res, 200, { path: '', parent: '', dirs: drives, files: [], truncated: false });
    }

    let abs;
    try { abs = path.resolve(raw); } catch { return sendError(res, 400, '路径不合法'); }
    if (!path.isAbsolute(abs)) return sendError(res, 400, '需要绝对路径');

    let ents;
    try {
      ents = await fsp.readdir(abs, { withFileTypes: true });
    } catch (e) {
      // 这三个错各有各的说法,直接抛 e.message 会是 "ENOENT: no such file or directory, scandir..."
      const why = e.code === 'ENOENT' ? '这个文件夹不存在'
        : e.code === 'EACCES' || e.code === 'EPERM' ? '没有权限打开这个文件夹'
        : e.code === 'ENOTDIR' ? '这不是文件夹' : (e.message || String(e));
      return sendError(res, 400, `打不开:${why}`);
    }

    const dirs = [];
    const files = [];
    let truncated = false;
    for (const d of ents) {
      if (dirs.length + files.length >= 2000) { truncated = true; break; }
      let isDir = d.isDirectory();
      // 符号链接/junction 的 Dirent 只说明"它是个链接",目标是不是目录得 stat 一次
      // (Windows 上共享文件夹经常是 junction).
      if (d.isSymbolicLink()) {
        try { isDir = (await fsp.stat(path.join(abs, d.name))).isDirectory(); } catch { continue; }
      }
      const full = path.join(abs, d.name);
      if (isDir) {
        // 这一格要出现在目录树里, 得先过两道"不看":
        //   1) 系统目录($RECYCLE.BIN 这类), 受全局开关控制, 默认不看;
        //   2) 所属根的隐藏名单 -- 用户自己收起来的子目录.
        // 以前这条链路完全没做过滤, 于是主界面看不到的系统目录在共享文件夹里照样列出来.
        // hidden=1 时两道都不拦, 改成注记(2026-10-23, 配合树内 [显示隐藏] 开关):
        //   注记 hidden 的语义是"它或它的祖先在隐藏名单里", 前端 [取消隐藏] 按名单里的
        //   rel 减, 祖先藏了的情况树里进不来, 实际到不了.
        /* 2026-11-22: 身份与查看偏好拆开. isSys 是目录名的客观属性, 与开关无关;
           hideSys 只是"这次要不要过滤掉它". 关掉开关时仍要发 sys:true, 前端才能标系统. */
        const isSys = isSysDirName(d.name);
        const hideSys = getBrowseOpts().hideSystem && isSys;
        const hid = isHiddenUnder(rootFor(full) || rootFor(abs), full);
        if (hideSys && !showHidden) continue;
        if (hid && !showHidden) continue;
        const cell = { name: d.name, path: full };
        if (hid) cell.hidden = true;
        if (isSys) cell.sys = true;
        dirs.push(cell);
        continue;
      }
      if (!wantFiles) continue;
      const ext = path.extname(d.name).toLowerCase();
      if (exts.length && !exts.includes(ext)) continue;
      let size = 0;
      try { size = (await fsp.stat(full)).size; } catch { /* 读不到就算了,只是显示用 */ }
      files.push({ name: d.name, path: full, size });
    }
    // 按名字排:资源管理器也是这么排的,用户找一个文件夹靠的是名字不是 inode 顺序.
    const cmp = (a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
    dirs.sort(cmp);
    files.sort(cmp);
    const parent = path.dirname(abs);
    const isRoot = parent === abs;
    // 盘符只在**根**上给:放在每个子目录的响应里等于每次多 26 次 access,没必要.
    // 卷标有 60 秒缓存, 所以这里再列一次盘也不会多起 PowerShell.
    const drives = isRoot ? await listDrives() : undefined;
    return sendJson(res, 200, {
      path: abs,
      parent: isRoot ? '' : parent,
      dirs, files, drives, truncated,
    });
  }

  // 运行日志.日志文件是托盘重定向 stdout/stderr 写的(见 LOG_DIR 那段),这里只读.
  // **增量**读:不带 off 就是"给我最后一段",带了就从 off 往下读.
  // 不能每次整份返回 -- 单份可以到 5MB(托盘轮转阈值),手机/页面上解析几 MB 文本会卡死.
  if (p === '/api/log') {
    const adm = requireAdmin(req);
    if (!adm.ok) return sendError(res, 403, '需要管理员才能查看运行日志');
    // 14 项权限(2026-10-31): [运行日志]查看权限关着时远程不给读(默认开着 = 现行为);
    // [日志原文]查看权限关着时远程仍看脱敏版(现行为), 开着时给原文.
    if (!adm.viaLocal && !admPerm(req, 'log')) return sendError(res, 403, '未开放[运行日志]查看权限');
    const seeRaw = adm.viaLocal || admPerm(req, 'logRaw');
    // 远程管理员看的是**脱敏后**的文本: 绝对路径抹成 ...\ , 账号相关行去掉.
    // 偏移量(off/next)一律按**原文**算 -- 脱敏会改变长度, 拿它算偏移会读重或者跳字节.
    const red = (t) => (seeRaw ? t : adminRedactLog(t));
    const src = String(u.searchParams.get('src') || 'out');
    const name = LOG_FILES[src];
    if (!name) return sendError(res, 400, 'src 只能是 out / err');
    const file = path.join(LOG_DIR, name);

    let size = 0;
    let mtime = 0;
    try {
      const st = await fsp.stat(file);
      size = st.size;
      mtime = st.mtimeMs;
    } catch {
      // 还没产生日志(err 桶很常见:一切正常时它就是空的)
      return sendJson(res, 200, { src, file: adm.viaLocal ? file : undefined, size: 0, off: 0, next: 0, text: '', rotated: false, missing: true });
    }

    const max = clampInt(u.searchParams.get('maxKB'), 8, 2048, 256) * 1024;
    let off = u.searchParams.has('off')
      ? clampInt(u.searchParams.get('off'), 0, Number.MAX_SAFE_INTEGER, 0)
      : Math.max(0, size - max);
    let rotated = false;
    // off 比文件还大 = 中途轮转了(server.out.log -> server.out.1.log).
    // 不能就这么返回空:页面会永远停在一个"读不到东西"的位置,所以从头重新给一段.
    if (off > size) { off = Math.max(0, size - max); rotated = true; }

    const len = Math.min(max, size - off);
    if (len <= 0) {
      return sendJson(res, 200, { src, file, size, off, next: off, text: '', rotated, mtime });
    }
    /* 多读 off 前面那 1 个字节, 用来判断 off 是否正好落在行首 (见下面那段注释).
       off === 0 时没有前一个字节, 当作行首. */
    const back = off > 0 ? 1 : 0;
    const buf = Buffer.alloc(len + back);
    let fh = null;
    try {
      fh = await fsp.open(file, 'r');
      await fh.read(buf, 0, len + back, off - back);
    } catch (e) {
      return sendError(res, 500, `读日志失败:${e.message}`);
    } finally {
      if (fh) { try { await fh.close(); } catch { /* ignore */ } }
    }
    const prevIsNl = back === 0 || buf[0] === 0x0a;
    const body = back ? buf.subarray(back) : buf;

    let text = body.toString('utf8');
    /* off 落在某一行中间时, 开头是半行; 更糟的是可能把一个汉字的三个字节劈开,
       那片会变成 U+FFFD. 丢掉这半行, 让 next 从下一个换行之后算起.

       ⚠⚠ 2026-12-12 修: 与 /api/admin/audit 同一处缺陷, 一起修.
       原来这里**无条件**丢第一行, 而增量场景 off 几乎总是正好落在行首
       (上一轮的 next 就是上一行的行尾), 于是第一条**完整记录**被当半行丢掉,
       而 next 已推进 => 永久读不回来.
       实测构造: 文件 14539 字节, off=14480 正好是最后一条记录的起始,
       读到 59 字节完整一行, 第一个换行在 58 (= 记录结尾),
       结果 text="" 而 next=14539, 整条记录消失.

       为什么运行日志一直没人报: 它一次通常拉几十几百行, 丢掉第一行只占总量的
       很小一部分, 肉眼看不出来. 审计一次往往只拉一条, 丢一条就是 100% --
       所以同一个缺陷在审计那边立刻显形, 在这边被"概率"掩盖了.
       这正是"两个地方同一形状, 只有一个报障"的典型.

       正确判据: 只有 off **确实落在行中间**时才丢 -- 也就是 off 前一个字节不是换行. */
    if (off > 0 && !prevIsNl) {
      const nl = text.indexOf('\n');
      if (nl >= 0) {
        off += Buffer.byteLength(text.slice(0, nl + 1), 'utf8');
        text = text.slice(nl + 1);
      }
    }
    const next = off + Buffer.byteLength(text, 'utf8');
    return sendJson(res, 200, {
      src, file: adm.viaLocal ? file : undefined, size, off, next,
      text: red(text), rotated, mtime, more: next < size, redacted: !adm.viaLocal,
    });
  }

  if (p === '/api/search') {
    const q = u.searchParams.get('q') || '';
    const scope = u.searchParams.get('scope') || 'all';      // all | dir | list(前端自己做)
    const relDir = u.searchParams.get('dir') || '';
    // 搜索范围是**请求路径**(用户能自己填),所以它本身也要过一遍权限:
    // 看得见的目录才允许当范围,否则一律 404 -- 不能只靠结果层的 canAccess 兜,
    // 那样用户能拿一个私有 rel 当范围,再从"有没有结果"反推里面有没有东西
    if (scope === 'dir' && relDir && !canAccess(relDir, user)) {
      logDenied(user, relDir);
      return sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    }
    // what=dir 只搜文件夹,否则只搜文件(搜索框里 📁 / 📄 两个键就是这两个)
    const what = u.searchParams.get('what') === 'dir' ? 'dir' : 'file';
    const kind = (what !== 'dir' && (u.searchParams.get('kind') === 'image' || u.searchParams.get('kind') === 'video'))
      ? u.searchParams.get('kind') : null;
    const limit = Math.min(2000, Math.max(1, Number(u.searchParams.get('limit')) || searchCfgEffective().resultMax));
    const t0 = Date.now();
    if (!q.trim()) {
      return sendJson(res, 200, {
        q: '', what, entries: [], total: 0, truncated: false, engine: 'none',
        indexed: searchScan.files, indexReady: searchScan.done && !searchScan.running,
        elapsedMs: 0,
      });
    }
    // 引擎选择(三种模式,窗口里就是那三个单选):
    //   auto(组合索引)      -- 先问 Everything,失败/超时/没就绪就静默退回内置索引(最稳)
    //   everything(只用 E.)  -- 只信 Everything;没问到就**明确报搜不了**,不偷偷退回内置索引
    //   index(只用内置索引)  -- 从不碰 Everything,连助手进程都不起
    // 另外 Everything 只认"所有文件夹"范围(它按配置的根整体搜,不认单层目录),所以 scope=dir 时
    // 组合索引走内置索引;"只用 Everything"则直接说清搜不了.
    const mode = searchEngineMode();
    let entries = [];
    let engine = 'none';
    let evMs = 0;
    let evTruncated = false;
    let evErr = '';
    let fellBack = false;
    const evWanted = mode !== 'index' && scope !== 'dir';
    // "本来打算用 Everything 却没问成"才值得说.压根没放 dll = 用户就没打算用它(组合索引下
    // 这时跟"只用内置索引"完全一样),每次搜索都弹一句黄字提醒纯属噪音.
    const evConfigured = fs.existsSync(EV_DLL) && fs.existsSync(EV_HELPER);
    if (evWanted && !evReady) {
      evErr = (evInfo && evInfo.error) ? String(evInfo.error) : 'Everything 助手还没就绪';
    } else if (evWanted && Date.now() < evDownUntil) {
      evErr = `Everything 暂时不可用(冷却中,还剩 ${Math.max(1, Math.ceil((evDownUntil - Date.now()) / 1000))} 秒)`;
    } else if (evWanted) {
      const got = await searchViaEverything(q, kind, limit, what, user);
      if (got) {
        entries = got.entries;
        engine = 'everything';
        evMs = got.ms;
        evTruncated = got.scanned >= limit;
      } else {
        evErr = 'Everything 查询失败或超时';
      }
    } else if (mode === 'everything') {
      evErr = 'Everything 不支持只搜某一个目录(它按配置的根整体搜)';
    }
    // "只用 Everything"必须解释(用户明确要求只信它);组合索引只在真的配了 Everything 时才解释
    if (mode !== 'everything' && !evConfigured) evErr = '';
    let dropped = 0;
    let hitCount = entries.length;
    if (engine !== 'everything') {
      if (mode === 'everything') {
        // 没有兜底:就这么空着回去,并在响应里带上原因,让页面说清"为什么搜不到"
        engine = 'none';
      } else {
        engine = 'index';
        fellBack = evWanted && evConfigured;    // 组合索引:本来是问 Everything 的,这回落到了索引
        const hits = searchIndexed(q, scope === 'dir' ? relDir : '', kind, limit, what, user);
        hitCount = hits.length;
        for (const h of hits) {
          const e = searchEntryFromIndex(h.rel, what, user);
          if (e) entries.push(e); else { dropped++; searchIdx.delete(h.rel); }   // 顺手清掉失效条目
        }
      }
    }
    // 记一下这次走的哪条路.静默回退到自建索引 / 只用 Everything 却搜不到,这两件事用户否则
    // 永远看不见 -- 设置页"搜索与索引"底部会显示"上次搜索:..."
    evFailStreak = (!evWanted || engine === 'everything') ? 0 : evFailStreak + 1;
    searchLast = { engine, ms: evMs, at: Date.now(), q: q.slice(0, 60), err: evErr, fellBack, fails: evFailStreak };
    return sendJson(res, 200, {
      q,
      what,
      entries,
      total: entries.length,
      truncated: engine === 'everything' ? evTruncated : (engine === 'index' && hitCount >= limit),
      engine,
      mode,
      engineMs: evMs,
      // 这次为什么没问到 Everything / 组合索引是不是退回了内置索引:页面据此给出人话解释
      evErr,
      fellBack,
      noFallback: mode === 'everything',
      indexed: searchScan.files,
      dirs: searchScan.dirs,
      ready: searchReady(),
      indexReady: searchScan.done && !searchScan.running,
      scanning: searchScan.running,
      indexAgeMs: searchScan.savedAt ? (Date.now() - searchScan.savedAt) : 0,
      stale: !searchIdxFresh(),
      hitLimit: searchScan.hitLimit,
      dropped,
      elapsedMs: Date.now() - t0,
    });
  }

  if (p === '/api/list') {
    const rel = u.searchParams.get('dir') || '';
    const kind = u.searchParams.get('kind') || '';
    const recursive = u.searchParams.get('recursive') === '1';
    const mediaKind = (kind === 'image' || kind === 'video') ? kind : null;

    // --- 虚拟根 ---
    if (String(rel).replace(/\\/g, '/').replace(/^\/+/, '') === '') {
      if (recursive) {
        // "图片 / 视频"标签页在虚拟根上要跨所有文件夹(只跨这个用户看得见的那些)
        const all = [];
        for (const r of rootsFor(user)) {
          if (all.length >= RECURSIVE_LIMIT) break;
          try { all.push(...await listRecursive(r.path, mediaKind, undefined, user, r.name)); } catch { /* 跳过离线的 */ }
        }
        sortEntries(all);
        return sendJson(res, 200, {
          dir: '', absPath: null, parent: null, virtual: true, recursive: true, kind,
          truncated: all.length >= RECURSIVE_LIMIT,
          entries: all.slice(0, RECURSIVE_LIMIT),
          // ⚠ 这条早退分支也要带 jobs:以前只有普通目录那两条带, 于是"图片/视频"标签页一点
          //   就把前端的任务表清空 -> 页面右下角状态条和列表角标凭空消失(2026-10-16 实测 bug).
          ...playJobsSnapshot(),
        });
      }
      return sendJson(res, 200, {
        dir: '', absPath: null, parent: null, virtual: true, recursive: false, kind: '',
        truncated: false,
        entries: await listRoots(rootsFor(user), user === null),
        // 同上:首页(虚拟根)也要带 jobs, 否则一"返回首页"状态条就没了
        ...playJobsSnapshot(),
      });
    }

    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件夹不存在'); }
    if (!st.isDirectory()) return sendError(res, 400, '不是文件夹');
    // 目录自己的 mtime:结果缓存与弱 ETag 都以它为准(目录一变就自动不算命中)
    const dirMtimeMs = Math.round(st.mtimeMs);
    // 缓存桶按用户分开:本机那份 body 里带 absPath,而且现在条目本身也按权限过滤过了
    // (局域网两个账号看见的子文件夹可能不一样,共用一份 body 就会把别人的子目录名发出去).
    // 再挂上配置的 mtime:权限改过之后,同一目录的旧缓存(按旧权限过滤的)必须立刻作废,
    // 不然改完权限还要等 TTL 过期才生效.
    const ckey = listCacheKey(abs, recursive, mediaKind)
      + (user === null ? '|L' : '|R:' + user) + '|c' + rootsStamp
      // 开关一变, 同一目录的 body 就不同了(系统目录列不列), 必须进缓存键 --
      // 否则关掉开关后还要等 TTL 过期才看得见
      + '|hs' + (getBrowseOpts().hideSystem ? '1' : '0');
    const etag = listEtag(dirMtimeMs, recursive, mediaKind);
    markPhase(res, 'dirstat');
    const cachedBody = listCacheGet(ckey, dirMtimeMs);
    if (cachedBody) {
      markPhase(res, 'cache-hit');
      // ⚠ jobs 必须在**发出去的时候**追加, 不能进缓存体:它每秒都在变,
      //   进了缓存就会给出一份"卡住的转封装进度"(而列表本身可以缓存几分钟).
      return sendJson(res, 200, { ...cachedBody, ...playJobsSnapshot() }, { etag, req, cache: 'private, no-cache' });
    }
    // 分阶段计时:每段各记一次,最后跟总耗时一起打进日志(见 markPhase / finish 钩子)
    const mark = (name) => markPhase(res, name);
    const entries = recursive
      ? await listRecursive(abs, mediaKind, mark, user, rel)
      : await listSingle(abs, mark, user, rel);
    // 顺手把这一层并进搜索索引(日常浏览就能把索引养热,不必等下一次全量扫描)
    if (!recursive) idxNoteDir(abs, entries);
    const owner = rootFor(abs);
    const parentRel = (owner && abs === owner.path) ? '' : toRel(path.dirname(abs));
    // 单个普通目录也设上限:盘符根上万个文件夹时,几十 MB 的 JSON 会让页面直接卡死.
    // 超出就截断,页面照旧显示"结果过多已截断".
    const limit = recursive ? RECURSIVE_LIMIT : LIST_LIMIT;
    const shown = entries.length > limit ? entries.slice(0, limit) : entries;
    const body = {
      dir: toRel(abs),
      // 本机保留真实盘符路径(本机页面要用),局域网用户不给
      absPath: (user === null) ? abs : undefined,
      parent: parentRel,
      recursive,
      kind,
      total: entries.length,
      limit,
      // 递归那条路是"凑够 5000 就停",正好等于上限也算截断;
      // 普通目录是真的列全了再截,只有真的超出才算
      truncated: recursive ? entries.length >= limit : entries.length > limit,
      entries: shown,
    };
    // 缓存这份结果:同一目录在 TTL 内再被打开就整段跳过(见 listCache 那段注释)
    listCachePut(ckey, dirMtimeMs, body);
    // 同上:缓存的是"目录内容", jobs 每次现取(见上面 cachedBody 那一段的注释)
    return sendJson(res, 200, { ...body, ...playJobsSnapshot() }, { etag, req, cache: 'private, no-cache' });
  }

  // 按需封面:前端滚到某个子文件夹才问这一个接口.
  // 没有它的时候封面是列目录时同步找的(见 coverCache 那段),大目录会成片缺封面.
  // 返回 200 + cover:null 也是正常结果(= 这个文件夹确实没有合适的封面文件),
  // 前端据此换成图标并**记住**,不会反复问.
  if (p === '/api/cover') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件夹不存在'); }
    if (!st.isDirectory()) return sendError(res, 400, '这不是文件夹');
    const cover = await coverCached(abs, u.searchParams.get('fresh') === '1');
    return sendJson(res, 200, { rel, cover: cover || null });
  }

  if (p === '/api/thumb') {
    const rel = u.searchParams.get('rel') || '';
    let size = Math.min(Math.max(Number(u.searchParams.get('w')) || THUMB_SIZE, 64), 1600);
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件夹不在列表里,或路径越界');
    const kind = kindOf(abs);
    // 视频只有一档(见 VIDEO_THUMB_SIZE): 宽度进了缓存键, 不钳的话同一个视频会被
    // 96/160/480 各存一份, 每次换视图都要再抽一次帧. 钳在路由层而不是生成层,
    // 缓存键 / 失败负缓存 / 响应头就全都自动跟着同一个宽度走了.
    if (kind === 'video') size = VIDEO_THUMB_SIZE;
    // 失败负缓存:一个目录里几十张解不开的图(HEIC 之类)如果每次都重开
    // PowerShell 去试,刷新一次就是几十个进程,永远不会收敛.
    // **只有 sharp 和 PowerShell 两个引擎都失败之后才会记到这里**(见 runImageThumb):
    // 要是 sharp 一报错就拉黑,兜底那条路就没机会走了.
    // 键要带上"第几秒":在设置页把视频缩略图改成另一秒之后,旧的失败记录不能继续挡住新设置.
    const failKey = `${abs}|${size}|${kind}`
      + (kind === 'video' ? `|${getThumbCfg().videoSecond}` : '');
    const failedUntil = thumbFailed.get(failKey);
    if (failedUntil && failedUntil > Date.now()) {
      return sendJson(res, 415, { error: '这个文件生成缩略图失败过,稍后再试', fallback: 'client' });
    }
    let got;
    try {
      // webp 能不能给:只看 URL 的 ?f=(不看 Accept,见 clientWantsWebp 里那段解释)
      got = await ensureThumb(rel, abs, kind, size, clientWantsWebp(req, u));
    } catch (e) {
      // 记一下是哪条路失败的:以前只有"thumb failed: 文件 原因",分不清是 sharp 还是 PowerShell.
      // 现在按"这张图本来会走哪条路"来说:sharp 试过且解不开 -> 说"两条路都失败",
      // 否则就是当前引擎失败(sharp 只能解这个扩展名之外的那些).
      const reason = String((e && e.message) || e).replace(/[\r\n]/g, ' ').slice(0, 200);
      const engineTried = (!sharpFailed && imageEngineFor(path.extname(abs).slice(1).toLowerCase()) === 'legacy')
        ? 'legacy' : (sharpFailed ? 'sharp+legacy' : imageEngine());
      if (e && e.status === 501) return sendJson(res, 501, { error: e.message, fallback: 'client' });
      if (e && e.status === 415) return sendJson(res, 415, { error: e.message, fallback: 'icon' });
      log(`thumb failed [${engineTried}]:`, rel, reason);
      if (e && e.status !== 404) {
        if (thumbFailed.size > 2000) evictOldest(thumbFailed, 2000);
        thumbFailed.set(failKey, Date.now() + THUMB_FAIL_TTL_MS);
        // 值里不能塞附加字段(读取处直接拿它当时间戳比大小),原因单独放一张小表
        if (thumbFailReason.size > 200) evictOldest(thumbFailReason, 200);
        thumbFailReason.set(failKey, { engine: engineTried, reason, rel, at: Date.now() });
      }
      return sendError(res, e && e.status === 404 ? 404 : 500, '缩略图生成失败');
    }
    // 缓存文件的内容跟着源文件(size/mtime 已在缓存键里),但浏览器看不到这一层,
    // 所以不能给 immutable:换了封面/重编码视频后要能很快看到新图.
    //   X-Thumb-Engine    = 这条缓存**实际**是哪个引擎生成的(缓存命中时按 .meta 反查,见 ensureThumb)
    //   X-Thumb-Requested = 这张图按当前配置**本来会走**哪条路.两者不同说明这次是复用了
    //                       另一个引擎已经生成好的缓存(换过引擎,或 sharp 单张失败退了兜底)
    if (got.engine) res.setHeader('X-Thumb-Engine', got.engine);
    if (got.requested) res.setHeader('X-Thumb-Requested', got.requested);
    const fmt = got.format === 'webp' ? 'webp' : 'jpg';
    res.setHeader('X-Thumb-Format', fmt);
    return serveStatic(res, got.out, MIME_BY_THUMB_FMT[fmt], 'private, max-age=300', req);
  }

  if (p === '/api/dims') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    if (kindOf(abs) !== 'image') return sendError(res, 415, '不是图片');
    // 带缓存版:和列目录/封面共用一个尺寸缓存,页面滚到同一张图不会再读一次文件头
    const dim = await readImageSizeCached(abs);
    if (!dim) return sendError(res, 415, '读不出尺寸');
    return sendJson(res, 200, { width: dim.width, height: dim.height });
  }

  // 探测容器/编码/时长:给前端的 .ts 兜底播放器用(也让"为什么播不了"有据可查)
  if (p === '/api/probe') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');

    const base = probeFile(abs, st);
    const ff = ffmpegPath();
    const kind = kindOf(abs);

    // 容器里有没有现成的宽高:
    //   - MP4 / MOV:probeMp4 已经从 tkhd 读出来了(含 90°/270° 旋转校正)
    //   - MKV / WebM:probeFile 走的是 probeTs,拿不到;下面单独嗅探 Tracks
    //   - TS / AVI / WMV:容器里根本没有(像素尺寸在 SPS 里),只能 ffprobe
    let dims = { width: Number(base.width) || 0, height: Number(base.height) || 0 };

    // mediaTracks() 只在"确实是视频,而且容器里还没读出尺寸"时才调:否则每发一次
    // /api/probe(前端卡片角标那边每个视频一条)都会给音频 / 图片 / 其它文件白读一遍盘;
    // 对 .mkv 更是一次 readChunkSync(abs, 0, 8MB).
    if (kind === 'video' && (!dims.width || !dims.height)) {
      try {
        const tr = mediaTracks(abs, st);
        if (tr && tr.width && tr.height) dims = { width: tr.width, height: tr.height };
      } catch (_) { /* 嗅探失败不挡主流程 */ }
    }

    // 时长:MP4 家族 / TS 一般从 box / PMT 里拿到了
    let durationSec = Number(base.durationSec) || 0;
    const needDimsProbe = (kind === 'video' && (!dims.width || !dims.height));
    // 只有视频 / 音频才问时长:别的类型(压缩包 / 文本 / 文件夹里的杂项)不该为了一个
    // 永远不显示的字段去 spawn ffprobe.
    const needDurProbe = !durationSec && (kind === 'video' || kind === 'audio');

    // ffprobePath() 只在确实要问 ffprobe 时才碰:它内部对候选路径逐个 statSync,
    // 退到 PATH 时还会 spawn where.常见路径(MP4 已有尺寸和时长)本来不用问.
    // 判据只看 ffprobe,不看 ffmpeg -- 两个 exe 可以只装一个.
    if (needDimsProbe || needDurProbe) {
      const fp = ffprobePath(ff);
      if (fp) {
        if (needDimsProbe) {
          const p = await probeVideoDims(ff, abs, st);
          if (p) dims = p;
        }
        if (needDurProbe) {
          try { durationSec = await probeDurationSec(ff, abs, st); } catch (_) {}
        }
      }
    }

    return sendJson(res, 200, {
      rel,
      size: st.size,
      ffmpeg: ff || '',
      remux: Boolean(ff),
      ...base,
      // 显式覆盖:probeTs 的返回里没有 width / height(TS 的像素尺寸只在 SPS 里),
      // probeMp4 的宽高才是真读出来的
      width: dims.width || 0,
      height: dims.height || 0,
      durationSec: durationSec || null,
      // 非视频文件(主要就是音频)也报一下里面的编码:前端音频分支靠它把
      // "浏览器解不了这条音轨"说准 -- 以前对音频一个字段都不给,用户只看到一条不动的时间轴
      // (2026-10-17 审计提出).判据与视频那条白名单同源(MP4_NATIVE_AUDIO).
      audioCodec: kind === 'audio' ? (mediaTracks(abs, st).audio || null) : null,
      // 人话名字也一起给(ALAC / AC-3 / WMA...):前端文案里要写得出用户能看懂的名字,
      // 别让它自己去维护第二张表(见 AUDIO_LABELS 那段).
      audioLabel: kind === 'audio'
        ? (() => { const c = mediaTracks(abs, st).audio; return c ? (AUDIO_LABELS[String(c).toLowerCase()] || String(c).toUpperCase()) : ''; })()
        : '',
      audioBad: kind === 'audio'
        ? (() => { const c = mediaTracks(abs, st).audio; return Boolean(c && !MP4_NATIVE_AUDIO.has(String(c).toLowerCase())); })()
        : false,
      // 视频位深提示(High 10 / 4:2:2 / 4:4:4 的 H.264):**不是**"不能播"的判据,
      // 只是给老浏览器留一句提醒(本机 Chrome 实测能放 10-bit H.264,见 videoTrackOk).
      videoProfileBad: kind === 'video' ? badAvcProfile(mediaTracks(abs, st).vprofile) : false,
    });
  }

  // 灯箱"用播放器打开"面板要用的东西(前端那段说明在 public/index.html 里):
  //   direct = 带直链钥匙的地址.手机上的 VLC / nPlayer 没有浏览器那份会话,没钥匙会被 401 挡在
  //            门外;钥匙只对这一个文件有效.面板只给这一样 -- 不再给绝对路径:
  //            "在本机弹系统选择器"那套已经整条拆掉了(理由见 index.html 的 openLinkUrl 上方).
  if (p === '/api/fileinfo') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    const isVideo = kindOf(abs) === 'video';
    // 音轨清单(权威口径)+ 这次请求要的是第几条.
    // ⚠ 越界**夹住**而不是回 400:前端会把"上次选的那条音轨"带过来, 换一部只有 1 条音轨的片
    //   就会越界, 而 400 会让整片详情面板 N/A,字幕按钮一起消失(见 clampAudioIdx 的注释).
    const audios = isVideo ? await probeAudioInfo(abs, st) : [];
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), audios);
    const plan = playPlan(abs, st, audios, audioIdx);
    // 5.2 一致性:产物已经转好躺在缓存里时,playPlan 的"预测"要以**真正那份产物**为准.
    // 两个接口说不出同一句话的后果很实在:playStatus 说 lossy=true(前端因此亮"用播放器打开"),
    // 而 /api/fileinfo 仍按 playPlan 的预测说 lossy=false,重开灯箱时那颗按钮又不见了(实测症状).
    // ⚠ 只在"确实命中了缓存产物"时才覆盖:没转好的时候预测就是最准的答案.
    const pt = playTarget(abs, st, audioIdx);
    const cached = playCacheHit(pt);
    const actual = cached ? (playLoss.get(cached) || playLoss.get(pt.out)) : null;
    // 字幕轨以 ffprobe 口径为准(见 probeSubInfo):box 解析会把 MP4 里那种"空壳 text 轨"
    // 也数成字幕,界面因此给出一颗点下去必然失败的按钮.没有字幕轨时这里一次 ffprobe 都不跑.
    // ⚠ 音轨清单必须由调用方传进来(见 playReason 的注释):让它自己拿, .ts/.avi 只会给第一条.
    const pr = playReason(abs, st, audios, audioIdx);
    // 内嵌字幕(ffprobe 口径)与外挂字幕(.srt/.vtt)并行探:两者互不依赖, 都没有就是空.
    // ⚠ 外挂那条只对视频做:图片/音频也会走这个接口, 给它们扫一遍目录纯属白干
    //   (还会把相册目录塞进 extSubCache).
    const [sub, exts] = await Promise.all([
      probeSubInfo(abs, st),
      isVideo ? probeExtSubs(abs) : Promise.resolve([]),
    ]);
    // 认得出来但挂不上的(.sup / VobSub / SAMI...):只给名字和原因, 前端列出来并说明为什么点不了
    const extsOther = isVideo
      ? (await probeExtSubs(abs, 'other')).map((x) => ({ name: x.name, kind: x.kind, why: x.why }))
      : [];
    return sendJson(res, 200, {
      rel,
      // name 给面板写警告文案用(B4 那句要带文件名;前端自己也知道名字,但接口给一份更稳)
      name: path.basename(abs),
      size: st.size,
      direct: '/file?rel=' + encodeURIComponent(rel) + '&k=' + fileToken(rel, st, user),
      // plan / lossy / lossKind + 两路编码:灯箱那颗按钮"只在有损时才出现"(A2),
      // 面板里的两行 ⚠️ 警告(B4/B5)全靠这几个字段,浏览器自己读不到编码.
      plan: actual ? (plan.lossy || actual.lossy ? plan.code : 'remux') : plan.code,
      lossy: actual ? actual.lossy : plan.lossy,
      lossKind: actual ? actual.lossKind : plan.lossKind,
      // 转完之后是哪一档转出来的:前端文案可以据此说"音频有损(音轨已转成 AAC)"这一类
      tier: actual ? actual.tier : null,
      stage: actual ? (actual.stage || '') : '',
      ...pr,
      // ★ 覆盖项必须写在 {...pr} **之后**("...pr" 里的 audio/audioIdx 也是选中音轨的口径,
      //   这里再显式写一遍防手滑;写在前面会被 pr 覆盖掉 -> 面板显示的还是第 0 条)
      audioIdx,
      audio: (audios[audioIdx] || {}).codec || pr.audio,
      subCount: sub.subCount,
      subs: sub.subs,
      // 外挂字幕清单(name/lang/kind/size/mtimeMs):前端挂在字幕菜单的"外挂字幕"一节里,
      // size+mtime 是它的缓存键(改了 .srt -> 键变 -> 不用刷新页面就是新的)
      extSubs: exts,
      // 认得出来但挂不上的(name/kind/why):前端列成"不支持"一节并说明原因
      extSubsOther: extsOther,
    });
  }

  if (p === '/file') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    return serveRaw(req, res, abs, u.searchParams.get('download') === '1');
  }

  // 转封装进度(前端轮询用):需要时顺手在后台开始转,立刻返回
  // 当前还在转的任务(列表角标 / 页面右下角状态条 / 后台续命轮询**共用这一个请求**):
  // 一次拿到全部任务的 rel/档位/百分比/倍速/有没有转后台, 不必给每个文件各发一次状态请求.
  if (p === '/api/play/jobs') {
    return sendJson(res, 200, { ...playJobsSnapshot(), now: Date.now() });
  }

  // "转好了"事件:页面重新打开时补一条 toast(用户选的是"服务端记一条完成事件"这个方案).
  // since = 前端上次看到的时间戳(毫秒);没带就返回缓冲里全部(最多 20 条).
  if (p === '/api/play/done') {
    const since = Number(u.searchParams.get('since')) || 0;
    const events = playDone.filter((e) => e.at > since).map((e) => ({ ...e }));
    return sendJson(res, 200, { events, now: Date.now() });
  }

  if (p === '/api/play/status') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const audios = await probeAudioInfo(abs, st);
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), audios);
    // ⚠ 非第一条音轨时 rawPlayable 必然为 false(见它上面那段):选了音轨 2 就必须转封装,
    //   否则原文件直出, <video> 只播它自己挑的那一条, 用户点了等于没点(这是最隐蔽的一种"没效果")
    // ★ force=1 = **前端真的放不出来之后**喊的重编码(见 playTarget 那段).它必须排在
    //   rawPlayable 前面:这类文件的特征恰恰是"白名单说能直出,而客户端解不了",
    //   再回一句 native:true 就等于让前端原地打转(以前的表现正是"转封装也失败了"的假话).
    const force = u.searchParams.get('force') === '1';
    if (!force && rawPlayable(abs, st, audioIdx)) {
      return sendJson(res, 200, { ready: true, converting: false, native: true });
    }
    // 顺手把"为什么要转"给前端:它据此把提示写准(浏览器读不到音轨编码,只有服务端能说)
    // force 时把"有损"说准:那一次是**真的要重编码视频**,不是无损换壳(前端靠 lossy 亮
    // "用播放器打开"那颗按钮,并写"转码"而不是"转封装").
    const reason = force
      ? { ...playReason(abs, st, audios, audioIdx), plan: 'video', lossy: true, lossKind: 'video', forced: true }
      : playReason(abs, st, audios, audioIdx);
    /* 作用 B 准入拒绝(2026-12-13). 放在这里而不是 playStatus 里面, 有三个原因:
         1) playStatus 是**同步**函数, 而准入要读缓存桶(异步). 把它改成 async 会
            破坏另外两处 `...playStatus(...)` 的 spread 展开.
         2) playStatus 同时承担"只读快照"(start:false)与"起任务"两种用法.
            准入只对后者有意义 -- 只读快照被拒是没道理的, 用户还没决定要转.
         3) ⚠ 最关键: playStatus 在 mayStart 为真时**会真的起任务**. 所以不能
            "先调它,再判准入" -- 那时任务已经起来了. 必须先用 start:false 读一次,
            判完再决定要不要真起.
       ⚠ 只算不删: admitPlay 内部调 planTrim, 一个文件都不碰.
         先删了才发现还是不够, 用户既没看成片又丢了缓存.
       ⚠ reason === 'trim' 表示"清了缓存就够", 这条**放行**:
         腾地方由 convertPlayable 里那一处 trimPlayCache 负责(它本来就做这件事).
         只有 'cap' / 'disk' 才是真拒绝. */
    const ro = playStatus(abs, st, audioIdx, { start: false, retry: u.searchParams.get('retry') === '1', force });
    /* 已有结论(转好了 / 正在转 / 已取消 / 上次失败)就照原样回, 不做准入:
       这四种情况下这次请求都不会起新任务, 判准入没有意义. */
    const settled = ro.ready || ro.converting || ro.cancelled || ro.error;
    if (!settled) {
      const adm = await admitPlay(path.join(cacheDir(), PLAY_CACHE_SUB), st.size);
      if (!adm.ok && adm.reason !== 'trim') {
        const capTxt = adm.capLimit === null ? '不限' : fmtBytes(adm.capLimit);
        const why = adm.reason === 'disk'
          ? `磁盘可用 ${fmtBytes(adm.freeBytes || 0)}`
          : `上限 ${capTxt}`;
        log(`拒绝转封装:${path.basename(abs)} 需要 ${fmtBytes(adm.needBytes)}, `
          + `${why}, 另需边距 ${fmtBytes(adm.margin)} (${adm.reason})`);
        /* 回包形状与 playStatus 的"没在转"一致, 外加四个数字.
           前端据 refused 画失败卡; 那四个数字就是卡片上要写的两行:
             "需要 X"     -> needBytes
             "最多可用 Y" -> capLimit(策略) 或 freeBytes - margin(物理), 取小的那个.
           ⚠ 不下发 trim 这个中间态: 那是服务端自己的决定, 不是用户要看的信息.
           ⚠ 不写 playJobs: 拒绝不是失败, 不该进负缓存表 -- 进去了前端那条
             "重新转封装"会点不动(负缓存 20 秒).
           ★ kind(2026-12-14): 拒绝卡的副标题是"无法提交<转封装|转码>任务",
             那两个字必须跟着这次实际要做的动作走. 判据与 /api/play/plan 里那句
             **同一个**(videoBad || force -> transcode), 不另写一套:
             前端拿到 kind 后直接 convertWord(kind), 不自己推断.
             ⚠ 前端推不出来: 它手上只有 plan 那一次回包的 kind, 而用户可能在那之后
               换过音轨(选了浏览器不认的那条 -> 从 remux 变 transcode). 服务端此刻
               手里的 reason 才是对的. */
        const kind = (reason.videoBad || force) ? 'transcode' : 'remux';
        return sendJson(res, 200, {
          rel, audioIdx, audios, kind,
          ...reason,
          ready: false, converting: false,
          refused: true, refuseReason: adm.reason,
          needBytes: adm.needBytes, capLimit: adm.capLimit,
          freeBytes: adm.freeBytes, margin: adm.margin,
          /* playBytes(2026-12-14): 拒绝卡第三行"当前占用"的数.
             admitPlay 内部算过(plan.total), 就是 play 桶的当前总字节.
             与 /api/thumbcache 下发的那个 playBytes 同义, 但那份要另发一次请求,
             灯箱里不该为这一个数去调设置页的接口. */
          playBytes: adm.total,
        });
      }
    }
    return sendJson(res, 200, {
      rel, audioIdx, audios,
      ...reason,
      ...playStatus(abs, st, audioIdx, { retry: u.searchParams.get('retry') === '1', force }),
    });
  }

  // 只读快照: "这部片要不要转 / 转哪一档 / 为什么 / 现在有几个任务在排队"
  // (2026-10-17 新增, 给"进入电影"那个选择对话框用)
  // ★ 与 /api/play/status 的唯一区别: playStatus 走 start:false -- **绝不起任务**.
  //   前端的顺序因此变成: 打开该片 -> 只问这一条 -> (已转好 / 已经在转 ? 直接接上 : 弹对话框)
  //   -> 用户点了 [使用转封装/转码] 才第一次发 status(带 retry=1, 见 playStatus 的 cancelled 分支).
  //   这就是"别自动开启任务"的实现点: 只有用户点下去, 才会有任务.
  if (p === '/api/play/plan') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const audios = await probeAudioInfo(abs, st);
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), audios);
    const force = u.searchParams.get('force') === '1';
    // 能直出的片: 跟 status 一样直接回 native(对话框不会弹, 前端照旧直出)
    if (!force && rawPlayable(abs, st, audioIdx)) {
      return sendJson(res, 200, {
        rel, audioIdx, audios, size: st.size,
        ready: true, converting: false, native: true, ...playQueueInfo(),
      });
    }
    const reason = force
      ? { ...playReason(abs, st, audios, audioIdx), plan: 'video', lossy: true, lossKind: 'video', forced: true }
      : playReason(abs, st, audios, audioIdx);
    // ★ "这次算转封装还是转码"必须**事前**就说得准(选择框上那颗按钮的文案就靠它):
    //   视频编码坏 = 要重编码视频 = 转码; 只是容器/音轨坏 = 转封装.
    //   (开始之后前端也能从进度里的 tier 知道, 但那已经是"点完按钮"之后了.)
    const kind = (reason.videoBad || force) ? 'transcode' : 'remux';
    return sendJson(res, 200, {
      rel, audioIdx, audios, size: st.size, kind,
      ...reason,
      ...playStatus(abs, st, audioIdx, { start: false, force }),
      ...playQueueInfo(),
    });
  }

  // 字幕:按需把某一条字幕轨抽成 WebVTT(落在缓存目录,抽一次以后直接用).
  // 打开视频那一刻**不会**碰这个接口(字幕包散布在全片,抽 == 把整片读一遍),
  // 只有用户在字幕菜单里真点了哪一条才走这里.
  if (p === '/api/subtitle') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const track = Math.max(0, Math.floor(Number(u.searchParams.get('track')) || 0));
    // ⚠ 这里的字幕清单必须和 /api/fileinfo 用同一个口径(ffprobe,见 probeSubInfo):
    // 界面上的第 N 条 = 这里 -map 的 0:s:N.只按 box 解析的话,MP4 里那种空壳 'text' 轨
    // 会被算成一条字幕,按它去 -map 就是 "Stream map '' matches no streams"(实测踩过).
    const tr = await probeSubInfo(abs, st);
    if (!tr.subCount) return sendJson(res, 200, { ready: false, noSub: true, message: '这个文件里没有能抽出来的字幕轨' });
    if (track >= tr.subCount) return sendError(res, 400, `这个文件只有 ${tr.subCount} 条字幕轨`);
    const codec = (tr.subs[track] && tr.subs[track].codec) || '';
    if (!subToVtt(codec).ok) {
      return sendJson(res, 200, {
        ready: false, image: true, codec, tracks: tr.subCount,
        message: '图片字幕(PGS/VobSub)无法直接挂到网页播放器, 只能整片重编码烧进去. 本项目不做',
      });
    }
    // 已经有抽好的就直接回,不碰 ffmpeg
    const cachedSub = readSubCache(subCachePaths(abs, st, track, codec).meta);
    if (cachedSub) return sendJson(res, 200, { ready: true, bytes: cachedSub.bytes, cached: true, codec });
    const ff = ffmpegPath();
    if (!ff) return sendJson(res, 200, { ready: false, message: '未找到 ffmpeg, 无法提取字幕' });
    // 客户端断开(用户关页面/切走)就把 ffmpeg 停掉:字幕抽取要把整片读一遍,几十分钟起步,
    // 不该因为一个已经没有人看的请求一直占着 CPU 和磁盘读.
    let onAbort = null;
    const abortMe = () => { if (onAbort) onAbort(); };
    req.on('close', abortMe);
    if (res.writableEnded) return;                       // 已经断开(极短请求)就不折腾了
    try {
      const r = await extractSubtitle(ff, abs, st, track, codec, (ab) => { onAbort = ab; });
      if (r.ready) return sendJson(res, 200, { ready: true, bytes: r.bytes, cached: r.cached, codec, track: track + 1 });
      return sendJson(res, 200, { ready: false, cancelled: r.cancelled || '已取消' });
    } catch (e) {
      const msg = (e && e.message) || '未知错误';
      log('抽字幕失败:', rel, msg);
      // "这条字幕轨 ffmpeg 根本读不出来"(空壳轨就是这句):清掉字幕清单缓存,让下次
      // /api/fileinfo 重新问一遍 ffprobe -- 界面上那颗按钮就会自己消失,而不是一直留着让人点.
      if (/matches no streams|does not support any stream/i.test(msg)) {
        forgetSubInfo(abs, st);
        return sendJson(res, 200, {
          ready: false, nostream: true,
          message: '这条字幕轨 ffmpeg 读不出内容(多半是空轨), 已从字幕菜单移除; 刷新页面后不再显示这个按钮',
        });
      }
      return sendJson(res, 200, { ready: false, message: `抽字幕失败:${msg}` });
    } finally {
      req.removeListener('close', abortMe);
    }
  }

  // 外挂字幕:视频旁边的 .srt/.vtt(见 probeExtSubs / extractExtSubtitle).
  // 和内嵌那条一样是两步走(先问"转好没有", 再取文件), 只是这里不 spawn ffmpeg --
  // 读一个小文件 + 正则转换, 秒回; 校验链在 checkExtSub 里(两个接口同一条).
  if (p === '/api/subtitle/ext' || p === '/api/subtitle/ext/file') {
    const rel = u.searchParams.get('rel') || '';
    const name = u.searchParams.get('name') || '';
    const c = await checkExtSub(rel, name, user);
    if (c.err) return sendError(res, c.err[0], c.err[1]);
    if (p === '/api/subtitle/ext') {
      try {
        return sendJson(res, 200, await extractExtSubtitle(c.abs, c.st, c.subAbs, c.subSt, name));
      } catch (e) {
        log('转外挂字幕失败:', rel, name, (e && e.message) || e);
        return sendJson(res, 200, { ready: false, message: '转外挂字幕失败: ' + ((e && e.message) || '未知错误') });
      }
    }
    // 只发**已经转好**的:没转好就 404, 让前端照旧走 /api/subtitle/ext 去等.
    // 统一从 subs/ 发(不直发原文件):这样只要过 readSubCache 的路径校验, 不做双套校验.
    const hit = readSubCache(extSubCachePaths(c.abs, c.st, c.subAbs, c.subSt).meta);
    if (!hit) return sendError(res, 404, '这条外挂字幕还没转好');
    return serveRaw(req, res, hit.file, u.searchParams.get('download') === '1');
  }

  // 抽好的字幕文件本体(3.3).前端先问 /api/subtitle(能不能抽/抽好没有),再到这里取真文件 --
  // 这样那条接口回的一直是 JSON(好带人话),而这条回的一直是 text/vtt(能直接喂 <track>).
  // 只发**已经抽好**的:没抽好就 404,让前端照旧走 /api/subtitle 去等,不在这里隐式开一个几十分钟的活.
  if (p === '/api/subtitle/file') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile() || kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const track = Math.max(0, Math.floor(Number(u.searchParams.get('track')) || 0));
    // ⚠ 这里必须和 /api/subtitle(抽取)用**同一个口径**算缓存路径:文件名里带了 codec,
    // 而 ffprobe 的 codec 名和 box 解析的 CodecID 不是一回事(MKV 的 's_text/utf8' vs 'subrip'),
    // 用 mediaTracks 算出来就是另一个 sha1 -> 明明抽好了也 404(实测踩过).
    const tr = await probeSubInfo(abs, st);
    if (track >= tr.subCount) return sendError(res, 404, '没有这条字幕轨');
    const codec = (tr.subs[track] && tr.subs[track].codec) || '';
    const hit = readSubCache(subCachePaths(abs, st, track, codec).meta);
    if (!hit) return sendError(res, 404, '这条字幕还没抽好');
    return serveRaw(req, res, hit.file, u.searchParams.get('download') === '1');
  }

  // 播放:浏览器能播的容器直接给原文件;.ts/.mkv/.avi/.wmv 之类先用 ffmpeg
  if (p === '/api/play') {
    const rel = u.searchParams.get('rel') || '';
    const abs = resolvePath(rel, user);
    if (!abs) return sendError(res, 404, '这个文件不在列表里,或路径越界');
    let st;
    try { st = await fsp.stat(abs); } catch { return sendError(res, 404, '文件不存在'); }
    if (!st.isFile()) return sendError(res, 400, '这不是文件');
    if (kindOf(abs) !== 'video') return sendError(res, 400, '这不是视频');
    const audioIdx = clampAudioIdx(u.searchParams.get('audio'), await probeAudioInfo(abs, st));
    // force=1 = 客户端说"这个编码我解不了,给我重编码":跳过"能直出"这一判,
    // 直接走强制重编码的那条独立键(见 playTarget 那段).
    const force = u.searchParams.get('force') === '1';
    if (!force && rawPlayable(abs, st, audioIdx)) return serveRaw(req, res, abs, u.searchParams.get('download') === '1');
    // 阻塞式等待:**全程没有任何状态轮询**,所以这一路必须自己把"还有人要"说清楚 --
    // 2026-10-17 之前这里只"顺手刷一下已存在的记录",而这条路上**从来不会有人先建记录**
    // (只有 playStatus 会建),于是三件事同时失效:
    //   ① /api/play/cancel 找不到记录 -> 回 stopped:false 且连 abort 都不做, ffmpeg 继续转;
    //   ② 客户端断开(前端 abort / 关页面)后照样转完并落缓存 -- 没人要的活儿白烧 CPU/磁盘.
    // 现在的做法:自己登记一条记录(标 blocking,转完自己收掉)+ 心跳刷 lastSeen(状态条据此看出"有人在看")
    // + 客户端一走就按"取消"处理.
    const jt = playTarget(abs, st, audioIdx, force);
    // ★ 取消记录还在 + 这次不是显式重试 = 不许"顺手"把这次转封装再跑一遍.
    //   这一路原来只判"表里有没有记录", 从不看那条记录是不是 cancelled; 而它交给 ensurePlayable
    //   的 token 是新建的(cancelled 恒为空, 见 ensurePlayable), 所以取消过的片照样能被一次
    //   /api/play 转完并落进缓存(2026-10-17 审计发现的旁路: 留着旧地址的标签页 / 手工敲这个 URL
    //   / 浏览器重试那次连接都能走到). retry=1 = 客户端明确"我要重开".
    //   ⚠ 只看**这次请求自己的键**(与 playStatus 的 cancelled 分支同口径): 用 findPlayJob 把另一个键
    //     也扫进来是错的 -- 例如强制重编码那一份被取消过, 之后对普通键的一次正常播放会被误判成 410
    //     (2026-10-17 transcodecheck 第 16 节抓到的: 产物明明已经转好却回 410).
    const prevRec = playJobs.get(jt.key);
    if (prevRec && prevRec.cancelled && u.searchParams.get('retry') !== '1') {
      return sendError(res, 410, prevRec.cancelled);
    }
    const ownJob = !playJobs.has(jt.key);
    const jrec = playJobs.get(jt.key)
      || { startedAt: Date.now(), lastSeen: Date.now(), error: '', cancelled: '', rel, abs, audioIdx, force, blocking: true };
    jrec.lastSeen = Date.now();
    if (ownJob) playJobs.set(jt.key, jrec);
    const heartbeat = setInterval(() => { jrec.lastSeen = Date.now(); }, 30 * 1000);
    if (heartbeat.unref) heartbeat.unref();
    // 客户端走了(res 还没写完 = 连接断了 / 用户 abort 了).
    // ★ 2026-10-17 用户规则: **任务不随"没人看"而取消** -- 只有显式取消(灯箱/状态条)能停它.
    //   所以这里只留一条日志便于排查, 不再调 cancelPlayJob(以前会取消, 也就是那条 from=gone 的死路).
    //   ⚠ 用 res 的 close + writableFinished 判,别用 req 的 close:后者在"响应正常结束"时也会触发.
    const onGone = () => {
      if (res.writableFinished) return;
      log(`play 转封装:客户端断开,这次 ${path.basename(abs)} 会继续转完(按用户规则不自动取消)`);
    };
    res.on('close', onGone);
    let out;
    try {
      out = await ensurePlayable(abs, st, { key: jt.key, job: jrec, audioIdx, force });
    } catch (e) {
      const msg = (e && e.message) || '';
      log('play 转封装失败:', rel, msg);
      // "这件事说明清单是错的"(ffmpeg 说没有这条流):两个探针的结论一起作废,
      // 下次 /api/fileinfo 会重新问 ffprobe -- 界面上的音轨/字幕菜单自己就修正了(见 forgetAudioInfo)
      if (/matches no streams|does not contain any stream/i.test(msg)) {
        forgetSubInfo(abs, st);
        forgetAudioInfo(abs, st);
      }
      return sendJson(res, e && e.status === 501 ? 501 : 500, {
        error: msg || '转封装失败',
        ffmpeg: Boolean(ffmpegPath()),
      });
    } finally {
      clearInterval(heartbeat);
      res.removeListener('close', onGone);
      // 这一路自己建的记录自己收掉:留着会让右下角状态条永远显示一个不存在的任务.
      if (ownJob && playJobs.get(jt.key) === jrec) playJobs.delete(jt.key);
    }
    // 真的要发这份产物了:刷一次 mtime -- 长片播放期间它就是"最近用过"的证据,
    // trimPlayCache / 自动清理按 mtime 挑最旧的那一份,不刷就会把正在看的片删掉(2026-10-17 审计提出).
    touchPlayCache(out);
    return serveRaw(req, res, out, u.searchParams.get('download') === '1');
  }

  return sendError(res, 404, '未找到');
}

// 静态文件(页面/图标)几乎每次刷新都要读一遍,磁盘读换成内存缓存;
// 缩略图是随时会重新生成的,不进这个缓存.
const staticCache = new Map();
const STATIC_CACHE_MAX = 32;

/* 静态资源的压缩白名单: 按内容类型 (这里用扩展名等价) 决定压不压, **不按大小** (大小只决定
   压不压够本, 走 GZIP_MIN_BYTES). 缩略图 (webp/jpg) 与 cue-preview.mp4 已经压过, 再压只烧 CPU;
   serveRaw 的 Range 响应更不能碰 -- 压缩会破坏 byte-range 语义. 那两类都不走这个函数. */
const STATIC_GZ_EXT = new Set(['.css', '.js', '.mjs', '.json', '.svg', '.txt', '.vtt', '.html']);

function acceptGzip(req) {
  /* 逐段看 q: "gzip;q=0" 明确表示**不接受** gzip (RFC 9110 的权重语义).
     只做 /\bgzip\b/ 匹配会把 q=0 当成接受. 没有 q 参数 = 权重 1. */
  const raw = String((req && req.headers['accept-encoding']) || '');
  let ok = false;
  for (const part of raw.split(',')) {
    const seg = part.trim().split(';');
    const name = seg[0].trim().toLowerCase();
    if (name !== 'gzip' && name !== 'x-gzip') continue;
    let q = 1;
    for (const p of seg.slice(1)) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p);
      if (m) q = Number(m[1]);
    }
    ok = q > 0;
  }
  return ok;
}

/* 一份静态文件的 gzip 表示. 懒算并挂在缓存记录上: 同一个文件只压一次, 直到 mtime/size 变.
   压完没变小 (小文件常见) 就记 null, 以后不再重试. 失败时退回原文, 不抛.
   级别用默认 6: 这里是"压一次然后一直用", 不是 sendJson 那种每个请求都压 (那边用 Z_BEST_SPEED). */
function staticGz(rec, abs) {
  if (rec.__gz !== undefined) return rec.__gz;
  rec.__gz = null;
  if (!STATIC_GZ_EXT.has(path.extname(abs).toLowerCase()) || rec.buf.length < GZIP_MIN_BYTES) return null;
  try {
    const gz = zlib.gzipSync(rec.buf, { level: 6 });
    if (gz.length < rec.buf.length) rec.__gz = gz;
  } catch { /* 退回原文 */ }
  return rec.__gz;
}

/* 派生文档 (serveIndex / serveSettings 组装出来的整页) 正文缓存 (2026-12-15, A-1b).
   键是文档前缀 (i| / s|) + data-theme-src + ETag. ETag 已含模板 size+mtime, 设置页另含
   app.css 的指纹, 也含主题变体; 内容一变 ETag 就变, 旧条目永远不会被命中. t.src 必须
   进键: 它只影响排查属性 data-theme-src (不进 ETag), 但字节不同, 不能共用条目.
   命中路径只查表, 不再做 toString / 正则替换 / Buffer.from, 也不重新压 gzip:
   2026-12-15 实测每次 / 省约 2.5ms, /settings 省约 4.2ms (都是同步阻塞 event loop 的时间);
   首次组装仍会吃一次组装 + gzipSync 的成本 (约 35 到 50ms), 之后一直复用.
   条目同时存正文 buf 与压缩表示 gz (可压时; 压完没变小就存 null), 两种表示共用
   同一个 ETag + Vary: Accept-Encoding (规则同 serveStatic).
   变体: pref=auto/light/dark x src=cookie/default, 每文档最多 6 条, 两个文档最多 12 条.
   上限 12 正好容纳全变体; 按插入顺序 FIFO 淘汰, 不整表 clear (并发正在用的条目不会被连带丢掉).
   内存上界: 单条 settings 约 2.36MB (正文 1.72MB + gz 0.64MB), index 约 1.85MB;
   12 条全满 (6 settings + 6 index) 约 25MB. */
const derivedDocs = new Map();
const DERIVED_DOC_MAX = 12;
function derivedDocGet(etag) {
  return derivedDocs.get(etag) || null;
}
function derivedDocPut(etag, buf) {
  let gz = null;
  if (buf.length >= GZIP_MIN_BYTES) {
    try { gz = zlib.gzipSync(buf, { level: 6 }); } catch { gz = null; }
    if (gz && !(gz.length < buf.length)) gz = null;
  }
  if (derivedDocs.size >= DERIVED_DOC_MAX) evictOldest(derivedDocs, DERIVED_DOC_MAX - 1);
  const rec = { buf, gz };
  derivedDocs.set(etag, rec);
  return rec;
}

/* ==== raw files: 静态文件 ==== */
function readStaticCached(abs) {
  let st;
  try { st = fs.statSync(abs); } catch { return null; }
  const hit = staticCache.get(abs);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;
  let buf;
  try { buf = fs.readFileSync(abs); } catch { return null; }
  const rec = {
    buf,
    mtimeMs: st.mtimeMs,
    size: st.size,
    etag: `"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`,
  };
  /* 淘汰策略: 原来到顶就整表 clear(), 一次让 32 条全部重读 + 重新压缩.
     改成按插入顺序丢最老的那条 (evictOldest 是现成的, 另有十几个 Map 都在用).
     注意 Map.set 对已存在的 key 不改变插入位置, 所以"改了 mtime 的旧文件"不会因重读而变新;
     静态文件只有个位数, 远不到 32 条上限, 这个近似足够. */
  if (staticCache.size >= STATIC_CACHE_MAX) evictOldest(staticCache, STATIC_CACHE_MAX - 1);
  staticCache.set(abs, rec);
  return rec;
}

/** 发 index.html.
 *  和别的静态文件不一样:这里要把**这个浏览器的主题偏好**注入到 <html> 上(替掉
 *  index.html 里的 __FB_THEME_ATTRS__ 占位),所以同一个文件对不同浏览器要产出不同的字节 --
 *  不能再走 serveStatic 那个"按文件内容算 ETag"的路子(会把两份串成一份).
 *  这里用"模板 ETag + 偏好"拼出 ETag,304 照样能用.
 *  ⚠ 缓存头必须是 no-cache 而不是 no-store(serveStatic 同理):
 *  这里已经有内容 ETag(etagOf = size + mtime),要的是"可以落盘,但每次先来问一句"
 *  -- 没改就是 304(不重传),改了必然是新的.写成 no-store 反而把 304 这条路一起废掉:
 *  浏览器要么不带 If-None-Match 老实地每次全量重拿,要么在某些情况干脆继续用已经落盘的旧副本,
 *  表现就是"改了 index.html,F5 甚至 Ctrl+F5 都没反应,得去清站点数据才生效"(实际踩过).
 *  注入失败(有人把占位符删了)也要把页面发出去:页面自己那段 head 脚本仍然能选出正确主题. */
function serveIndex(req, res) {
  const abs = path.join(PUBLIC_DIR, 'index.html');
  const rec = readStaticCached(abs);
  if (!rec) return sendError(res, 404, '未找到');
  const t = themeInfoFor(req);
  const etag = rec.etag.replace(/"$/, '-' + t.pref + '-'
    + (t.light === null ? 'x' : (t.light ? 'l' : 'd')) + '"');
  /* 2026-12-15 A-1b: ETag 只依赖模板指纹与主题, 先算出来查正文缓存, 命中就不再组装.
     t.src 也要进键: data-theme-src 只是排查属性, 不进 ETag, 但字节不同, 必须分开存. */
  const key = 'i|' + t.src + '|' + etag;
  let doc = derivedDocGet(key);
  if (!doc) {
    const tpl = rec.buf.toString('utf8');
    // 只替换 **<html> 标签里** 的那个占位符:文件顶部的注释里也提到过它(说明它是干什么的),
    // 对全文做 replace 会把属性替换进注释里,标签上反而没动(实测踩过一次).
    const tagRe = /<html\b[^>]*__FB_THEME_ATTRS__[^>]*>/i;
    let body;
    if (tagRe.test(tpl)) {
      body = tpl.replace(tagRe, (tag) => tag.replace(THEME_ATTRS_SLOT, t.attrs.trim()));
    } else if (/<html\b[^>]*>/i.test(tpl)) {
      // 占位符没了(有人改过 index.html):退回"往 <html> 标签里塞属性".
      body = tpl.replace(/<html\b([^>]*)>/i, (m, g) => '<html' + g + t.attrs + '>');
      log('警告:public/index.html 的 <html> 标签里没有 ' + THEME_ATTRS_SLOT + ' 占位,已按标签注入主题');
    } else {
      body = tpl;
      log('警告:public/index.html 里找不到 <html> 标签,首屏主题只能靠页面脚本');
    }
    // 手机地址栏颜色:能确定亮暗时顺手把模板里那份也改对(确定不了就留暗色,和页面默认一致)
    if (t.light !== null) {
      body = body.replace(/(<meta name="theme-color"[^>]*content=")[^"]*(")/i,
        '$1' + (t.light ? '#f4f6fa' : '#0e1116') + '$2');
    }
    const buf = Buffer.from(body, 'utf8');
    doc = derivedDocPut(key, buf);
  }
  const { buf, gz } = doc;
  const vary = gz ? { 'Vary': 'Accept-Encoding' } : {};
  if (String(req.headers['if-none-match'] || '').split(',').some((v) => v.trim() === etag)) {
    res.writeHead(304, { 'ETag': etag, 'Cache-Control': 'no-cache', ...vary });
    return res.end();
  }
  const useGz = gz && acceptGzip(req);
  const out = useGz ? gz : buf;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': out.length,
    'Cache-Control': 'no-cache',
    'ETag': etag, ...vary,
  };
  if (useGz) headers['Content-Encoding'] = 'gzip';
  res.writeHead(200, headers);
  res.end(out);
}

/** 独立设置页文档(2026-11-03 设置页抽离, /settings): 用 public/index.html 当**唯一事实来源**,
 *  现场组装一份"只带 #setPage 子树"的完整文档. 抽的四样全部来自 index.html 原文:
 *    1) head 主题引导脚本(全文第一个 <script> 块, 和主页逐字相同, 早于首屏定主题);
 *    2) <style>...</style>(全站唯一一份样式表, 111 行起到 </style>);
 *    3) SP:SETDOM 标记之间的 #setPage 子树(见 index.html 里那对标记注释);
 *    4) body 末尾的主 <script>(全文最后一个 <script> 块).
 *  主脚本靠 SET_DOC(<body data-page="settings">)分辨文档: 设置页文档只跑设置页 boot,
 *  主页文档行为零变化. 为什么组装而不是另立文件: 四样内容任意一样都可能单独漂移 --
 *  组装保证"改 index.html 一处, 两个文档同时生效", 不存在第二份拷贝. */
function serveSettings(req, res) {
  const abs = path.join(PUBLIC_DIR, 'index.html');
  const rec = readStaticCached(abs);
  if (!rec) return sendError(res, 404, '未找到');
  const t = themeInfoFor(req);
  /* 2026-12-15 A-1b: 同 serveIndex, 先算 ETag 查派生文档正文缓存, 命中就不再组装.
     ETag 必须同时含 app.css 的指纹(2026-12-10 修: T7 把样式表抽出去之后漏了这一步).
     cssRec 为空(读不到 app.css)时退回原口径, 不额外制造一个会变的 ETag; 这种请求
     下面组装阶段会回 500, 不会写进缓存. t.src 也要进键 (data-theme-src 不进 ETag). */
  let cssRec = null;
  try { cssRec = readStaticCached(path.join(PUBLIC_DIR, 'app.css')); } catch (_) { cssRec = null; }
  const cssTag = cssRec ? '-' + cssRec.etag.replace(/^"|"$/g, '') : '';
  const etag = rec.etag.replace(/"$/, cssTag + '-set-' + t.pref + '-'
    + (t.light === null ? 'x' : (t.light ? 'l' : 'd')) + '"');
  const key = 's|' + t.src + '|' + etag;
  let drec = derivedDocGet(key);
  if (!drec) {
    const tpl = rec.buf.toString('utf8');
    const themeJs = tpl.slice(tpl.indexOf('<script>'), tpl.indexOf('</script>') + 9);
    /* 2026-12-10: 样式表抽到 public/app.css 之后, 这里不再从 index.html 里切 <style>,
       改成读那个文件再包一层 <style>. 设置页要的是**内联**样式 (它是独立文档,
       多一次 /app.css 请求等于多一次首屏阻塞), 所以这里必须内联, 不能改成 <link>.
       !!! 读不到 app.css 就走下面那条 500: 设置页没有样式等于不可用, 不能静默降级. */
    let styleCss = '';
    try {
      if (cssRec && cssRec.buf) styleCss = '<style>\n' + cssRec.buf.toString('utf8') + '\n</style>';
    } catch (_) { styleCss = ''; }
    // 从 SP:SETDOM 标记注释**之后**开始切(2026-11-03 用户报"设置页 [🔳 查看] 失效"的修法):
    // 标记契约是"标记到结束标记之间的内容原样搬走", 不能从 <div id="setPage" 切 --
    // 否则将来任何放在标记内, setPage 子树外的元素(现在: #spViewMenu)都会被静默丢掉.
    const markA = tpl.indexOf('<!-- SP:SETDOM');
    const domA = markA >= 0 ? tpl.indexOf('-->', markA) + 3 : tpl.indexOf('<div id="setPage"');
    const domB = tpl.indexOf('<!-- /SP:SETDOM');
    if (!themeJs || !styleCss || domA < 3 || domB < 0 || domB <= domA) {
      log('警告:public/index.html 组装设置页失败(标记/样式块缺失), 请检查 SP:SETDOM 标记');
      return sendError(res, 500, '设置页模板损坏');
    }
    const setDom = tpl.slice(domA, domB);
    const mainJs = tpl.slice(tpl.lastIndexOf('<script>'), tpl.lastIndexOf('</script>') + 9);
    const pick = (re) => { const m = tpl.match(re); return m ? m[0] : ''; };
    const doc = '<!doctype html>\n'
      // <html> 标签同样带占位符, 与 serveIndex 同一替换逻辑(见上面那条"只换标签里"的注释)
      + '<html lang="zh-CN" ' + THEME_ATTRS_SLOT + '>\n<head>\n'
      + pick(/<meta[^>]+charset[^>]*>/i) + '\n'
      + pick(/<meta[^>]+viewport[^>]*>/i) + '\n'
      + pick(/<meta[^>]+theme-color[^>]*>/i) + '\n'
      + '<title>设置 - Lan Shelf</title>\n'
      + pick(/<link rel="icon"[^>]*>/i) + '\n'
      + themeJs + '\n'
      + styleCss + '\n'
      + '</head>\n<body data-page="settings">\n'
      + setDom + '\n'
      // 双击返回守卫第一击要给"再按一次返回"的提示: toast() 找的是 #toast, 而它不在
      // SP:SETDOM 标记内(属于主页外壳). 独立文档少了这个容器时, 提示会静默不显示,
      // 用户只看到"按了没反应". 这里把模板里那个容器原样搬一份, 样式 styleCss 已含 .toast.
      + pick(/<div id="toast"[^>]*><\/div>/i) + '\n'
      + mainJs + '\n</body>\n</html>\n';
    // 主题注入: 与 serveIndex 相同的占位符替换 + 亮暗可确定时改 theme-color
    const tagRe = /<html\b[^>]*__FB_THEME_ATTRS__[^>]*>/i;
    let body = doc.replace(tagRe, (tag) => tag.replace(THEME_ATTRS_SLOT, t.attrs.trim()));
    if (t.light !== null) {
      body = body.replace(/(<meta name="theme-color"[^>]*content=")[^"]*(")/i,
        '$1' + (t.light ? '#f4f6fa' : '#0e1116') + '$2');
    }
    const buf = Buffer.from(body, 'utf8');
    /* ETag 在上面的缓存查询前已算好: 含模板指纹 + app.css 指纹 + 主题变体.
       2026-12-15 A-1b: 组装结果连同 gz 一次写入正文缓存, 后续命中只查表. */
    drec = derivedDocPut(key, buf);
  }
  const { buf, gz } = drec;
  const vary = gz ? { 'Vary': 'Accept-Encoding' } : {};
  if (String(req.headers['if-none-match'] || '').split(',').some((v) => v.trim() === etag)) {
    res.writeHead(304, { 'ETag': etag, 'Cache-Control': 'no-cache', ...vary });
    return res.end();
  }
  const useGz = gz && acceptGzip(req);
  const out = useGz ? gz : buf;
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': out.length,
    'Cache-Control': 'no-cache',
    'ETag': etag, ...vary,
  };
  if (useGz) headers['Content-Encoding'] = 'gzip';
  res.writeHead(200, headers);
  res.end(out);
}

function serveStatic(res, abs, type, cache, req) {
  // ⚠ 兜底缓存头用 no-cache(带 ETag 的"先问再给"),不要改回 no-store --
  // 原因见上面 serveIndex 的注释:no-store 会把 304 一起废掉,改前端后强刷都可能不见效.
  // 调用方显式传了 cache 就用调用方的(那些是生成物/缩略图,各有各的策略).
  const cc = cache || 'no-cache';
  const cacheable = abs.startsWith(PUBLIC_DIR);
  if (!cacheable) {
    // 缩略图之类的生成物:每次都重新读,但带上 ETag,浏览器可以 304
    fs.stat(abs, (err, st) => {
      if (err) return sendError(res, 404, '未找到');
      const etag = etagOf(st);
      if (req && String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === etag)) {
        res.writeHead(304, { 'ETag': etag, 'Cache-Control': cc });
        return res.end();
      }
      fs.readFile(abs, (e2, buf) => {
        if (e2) return sendError(res, 404, '未找到');
        res.writeHead(200, {
          'Content-Type': type, 'Content-Length': buf.length,
          'Cache-Control': cc, 'ETag': etag,
        });
        res.end(buf);
      });
    });
    return;
  }
  const rec = readStaticCached(abs);
  if (!rec) return sendError(res, 404, '未找到');
  /* 2026-12-14 静态资源 gzip: 同一份内容两种表示 (压/不压), **共用同一个 ETag**, 靠 Vary 分开.
     只要存在 gz 表示就写 Vary -- 连 304 与"这次不带 Accept-Encoding 所以发原文"的 200 也写:
     没有它, 中间缓存可能把 gzip 那份发给不支持 gzip 的客户端.
     ETag 不随编码变: 两个 ETag 会让浏览器为同一份内容存两份副本. */
  const gz = staticGz(rec, abs);
  const vary = gz ? { 'Vary': 'Accept-Encoding' } : {};
  if (req && String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === rec.etag)) {
    res.writeHead(304, { 'ETag': rec.etag, 'Cache-Control': cc, ...vary });
    return res.end();
  }
  const useGz = gz && acceptGzip(req);
  const body = useGz ? gz : rec.buf;
  const headers = {
    'Content-Type': type, 'Content-Length': body.length,
    'Cache-Control': cc, 'ETag': rec.etag, ...vary,
  };
  if (useGz) headers['Content-Encoding'] = 'gzip';
  res.writeHead(200, headers);
  res.end(body);
}

// --------------------------------------------------------------------- init

/* ---------------- 异常计数与主动退出 (2026-12-15 第 2 步) ----------------
   现状: uncaughtException / unhandledRejection 记一条日志然后继续跑 -- 对文件服务器是对的
   (一张缩略图失败不该让服务死). 代价是服务没有机制说"我不健康, 重启我".
   这里加的是保守的自我了断:
     5 分钟内 (滚动) 异常次数 >= EXC_LIMIT (默认 10) -> 退出码 EXC_EXIT_CODE (默认 3),
     托盘的退出码判断会把它当作异常退出, 走自己的重启流程.
   三条必须守住的:
   1) 不是第一次异常就退 (草案 6 节), 积到 10 次才退.
   2) 随成功请求衰减: 每 100 个 2xx/3xx 请求减 1, 下界 0. 否则跑三天的服务会被分散在
      三天的 10 次异常重启.
   3) 异常处理本身不许抛: 计数或写日志失败时只保留原行为 (记日志, 继续跑).
   窗口用"滚动 5 分钟": 每次异常 push 时间戳, 先丢掉 5 分钟以前的; 计数只看窗口内条数.
   环境变量可调是为了验收 (EXC_LIMIT / EXC_WINDOW_MS / EXC_DECAY_EVERY), 默认值见 CONST. */
const EXC_WINDOW_MS = Math.max(1000, Number(process.env.EXC_WINDOW_MS || 5 * 60 * 1000));
const EXC_LIMIT = Math.max(1, Number(process.env.EXC_LIMIT || 10));
const EXC_DECAY_EVERY = Math.max(1, Number(process.env.EXC_DECAY_EVERY || 100));
const EXC_EXIT_CODE = Math.max(1, Number(process.env.EXC_EXIT_CODE || 3));
const excTimes = [];          // 窗口内的异常时间戳 (毫秒), 升序
let excDecayCredit = 0;       // 自上次衰减以来累计的成功请求数
let excExiting = false;       // 已决定退出: 后续异常只记日志, 不重复走退出

/** 窗口内的异常次数. 顺带丢掉窗口外的旧时间戳. 不抛错. */
function excCountInWindow(now) {
  const t = now || Date.now();
  while (excTimes.length && excTimes[0] <= t - EXC_WINDOW_MS) excTimes.shift();
  return excTimes.length;
}

/** 记一次异常. opts.die=true 表示走主动退出路径 (第 4 步接 drain 后由它调;
   现在先直接 process.exit(EXC_EXIT_CODE)). 不抛错. */
function noteServerError(kind, e, opts) {
  try {
    if (excExiting) return;
    const now = Date.now();
    excTimes.push(now);
    excCountInWindow(now);
    // 先写日志再判退出: 退出原因必须留痕 (托盘日志/诊断日志能查到)
    try {
      diag(`exc ${kind} inWindow=${excTimes.length}/${EXC_LIMIT} windowMs=${EXC_WINDOW_MS}`);
    } catch { /* diag 失败不拦退出判定 */ }
    if (excTimes.length >= EXC_LIMIT) {
      excExiting = true;
      try { log(`异常过多 (${EXC_LIMIT} 次 / ${Math.round(EXC_WINDOW_MS / 1000)}s): 主动退出, 退出码 ${EXC_EXIT_CODE}`); } catch { /* ignore */ }
      if (opts && opts.die === false) return;
      beginShutdown('too-many-errors', EXC_EXIT_CODE);
    }
  } catch { /* 异常计数失败不影响原本的"记日志, 继续跑" */ }
}

/** 一个 2xx/3xx 请求完成: 每 EXC_DECAY_EVERY 个成功请求把窗口内最早的一次异常减掉.
    只减不增; 窗口内没有异常时不动. 不抛错. */
function noteReqOk() {
  try {
    excDecayCredit++;
    if (excDecayCredit < EXC_DECAY_EVERY) return;
    excDecayCredit = 0;
    if (excTimes.length) excTimes.shift();
  } catch { /* ignore */ }
}

/* ---------------- 优雅关闭 (2026-12-15 第 4 步) ----------------
   /api/shutdown 只认 x-local-token (托盘持的 local.token), 不认 cookie 也不认管理会话.
   判据: 令牌对不上 -> 403 同一个回包 (无令牌 / 错令牌 / 本机同源页面 / 管理 sid 全部一样,
   不区分原因, 防枚举). 只接受 POST, 其他方法 405.

   beginShutdown(reason, exitCode) 的顺序:
     1  draining = true            新请求 (含已有 keep-alive 连接上的) 立刻 503 + Connection: close
     2  关掉 SSE 客户端             syncCloseClient(client, 'shutdown', true)
                                     (第 5 步在这里改为先写最后一帧 {reason:'shutdown'} 再 end)
     3  server.close()             停止接受新连接
     4  server.closeIdleConnections()  立刻放掉空闲 keep-alive 连接
     5  等活跃连接自然结束, 上限 DRAIN_MAX_MS (默认 3000ms); 到点 server.closeAllConnections()
     6  停掉正在跑的 ffmpeg (playAbort 里登记的句柄: 置 cancelled 再 abort)
     7  (第 5 步: 删除本次进程写的 .tmp)
     8  process.exit(exitCode)     /api/shutdown 走 0; 异常过多走 EXC_EXIT_CODE
   第 2 步在 server.close() 之前做, 因为之后 socket 可能已关. 第 5 步是硬上限.
   环境变量 DRAIN_MAX_MS 可覆盖 (验收用, 下限 100). */
const DRAIN_MAX_MS = Math.max(100, Number(process.env.DRAIN_MAX_MS || 3000));
let draining = false;
let shutdownStarted = false;

function beginShutdown(reason, exitCode) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  draining = true;
  const code = Number.isFinite(Number(exitCode)) ? Number(exitCode) : 0;
  let timer = null;
  let exited = false;
  const finish = (how) => {
    if (exited) return;
    exited = true;
    if (timer) { clearTimeout(timer); timer = null; }
    /* 2026-12-15 第 5 步: 退出前精确清掉本次进程写的缓存半成品 (带本进程 pid 的缩略图/转封装
       .tmp + 本进程登记在 subJobs/assTmpPaths 的字幕半成品). 被占用删不掉的留给下次启动. */
    try {
      const gp = sweepOwnCacheTmps();
      if (gp.removed) log(`关闭时清掉本次进程写的半成品 ${gp.removed} 个 (${fmtBytes(gp.freed)})`);
      diag(`shutdown tmp sweep removed=${gp.removed} freed=${gp.freed}`);
    } catch (e) { try { log('关闭时清理半成品出错:', e && e.message ? e.message : e); } catch { /* ignore */ } }
    try { log(`优雅关闭结束 (${reason}/${how}), 退出码 ${code}`); } catch { /* ignore */ }
    process.exit(code);
  };
  try { log(`开始优雅关闭 (${reason}), 退出码 ${code}, 最长等待 ${DRAIN_MAX_MS}ms`); } catch { /* ignore */ }
  try { diag(`shutdown begin reason=${reason} exitCode=${code} drainMaxMs=${DRAIN_MAX_MS}`); } catch { /* ignore */ }
  try {
    // 2. SSE 客户端: 先收掉 (清心跳定时器 + 关闭连接)
    for (const client of [...syncClients]) {
      try { syncCloseClient(client, 'shutdown', true); } catch { /* ignore */ }
    }
    // 6. 正在跑的 ffmpeg
    for (const tok of [...playAbort.values()]) {
      try {
        tok.cancelled = '服务正在关闭';
        if (tok.abort) tok.abort('服务正在关闭');
      } catch { /* ignore */ }
    }
    // 3. 停止接受新连接
    server.close(() => finish('drained'));
    // 4. 放掉空闲的 keep-alive 连接
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    // 5. 硬上限
    timer = setTimeout(() => {
      try {
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      } catch { /* ignore */ }
      finish('timeout');
    }, DRAIN_MAX_MS);
  } catch (e) {
    try { log('优雅关闭过程出错, 直接退出:', e && e.message ? e.message : e); } catch { /* ignore */ }
    finish('error');
  }
}

const server = http.createServer((req, res) => {
  const started = Date.now();
  res.__t0 = started;      // 分阶段计时的起点(见 markPhase)
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 400) noteReqOk();
    if (req.url && req.url.startsWith('/api/thumb')) return; // too chatty
    /* 2026-11-12 运行日志自激整改 (见 test/定案-运行日志侦查-2026-11-12.md):
       日志/审计面板每拉一次增量, 请求行本身被写进 server.out.log 后, 面板下一轮又把自己
       刚写的那行读回来, 永远'有新内容'. 实测 12s 内服务端新增行 100% 是 /api/log 自己.
       2026-12-14 分通道: 理由不变, **落点改了**. 那时为了不自激, 连痕迹一起消掉 --
       于是"非日志分区仍在拉 /api/log"那个 bug 只能靠 CDP 抓包发现, 日志里 100% 看不见.
       现在这两类请求行写 diag.log, 不写 out.log:
         面板 tail 的是 out.log, 所以自激照旧不发生;
         而"谁在什么时候拉了日志"在 diag.log 里留下来了.
       ?sec= 由前端带上 (它在发请求时就知道当前分区), 服务端只把它抄进这一行,
       不参与任何判据. 纯粹的记录字段, 不影响缓存/去重/行为.
       非 2xx 仍写 out.log, 保留越权/会话失效探测的可见性. */
    let toDiag = false;
    if (res.statusCode < 400 && (req.method === 'GET' || req.method === 'HEAD')) {
      const q = (req.url || '').split('?')[0];
      if (q === '/api/log' || q === '/api/admin/audit') toDiag = true;
    }
    // 别在日志里 decodeURIComponent:非法转义(/%zz)会抛异常,
    // %0A/%0D 还能伪造日志行
    let shown = req.url || '';
    try { shown = decodeURIComponent(shown); } catch (_) { /* 保持原样 */ }
    // 分阶段计时(只有主动 mark 过的请求才有):看这一行就知道慢在 readdir / stat / 读尺寸 / 压缩
    const phases = (res.__marks && res.__marks.length) ? ' ' + res.__marks.join(' ') : '';
    const reqLine = `${req.method} ${res.statusCode} ${shown.replace(/[\r\n]/g, '')} ${Date.now() - started}ms${phases}`;
    if (toDiag) diag(reqLine); else log(reqLine);
  });
  handle(req, res).catch((e) => {
    log('ERROR', req.url, e && e.stack ? e.stack : e);
    if (!res.headersSent) sendError(res, 500, '服务器内部错误');
    else res.destroy();
  });
});

process.on('uncaughtException', (e) => {
  log('uncaughtException', e && e.stack ? e.stack : e);
  noteServerError('uncaughtException', e);
});
process.on('unhandledRejection', (e) => {
  log('unhandledRejection', e && e.stack ? e.stack : e);
  noteServerError('unhandledRejection', e);
});

/**
 * A Windows console created with code page 936 renders UTF-8 CJK as mojibake.
 * Node writes to a real console through WriteConsoleW (code-page independent),
 * so this only matters for legacy/redirected consoles - nudge it and report.
 */
/* ==== 初始化 ==== */
function consoleSupportsUtf8() {
  if (process.platform !== 'win32') return true;
  if (!process.stdout.isTTY) return true; // captured output is UTF-8 already
  try {
    const out = execFileSync('chcp', { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString('latin1');
    const m = /(\d{3,5})/.exec(out);
    if (!m || m[1] === '65001') return true;
    execFileSync('chcp', ['65001'], { windowsHide: true, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  // 数据目录(只放配置:folders/users/covers/thumbs.json)可能不在程序目录里(程序目录不可写时)
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    log('创建数据目录失败:', e.message);
  }
  if (DATA_DIR_RELOCATED) {
    log(`注意:程序目录不可写,配置改放在 ${DATA_DIR}`
      + '(可用环境变量 LANSHELF_DATA 固定位置)');
  }
  // 缓存(缩略图 + 搜索索引)单独一层
  ensureCacheRoot();
  // 还没有 folders.json 就先写一份,方便手工改:
  // 设了 BROWSE_ROOT 就写那一个文件夹,否则写空表(页面上会提示怎么添加).
  if (!fs.existsSync(CONFIG_FILE)) {
    try {
      // 首次写入必须显式带上 overrides:{} -- 少了这个键,这个文件就变成"旧格式",
      // 下次读到它就得靠兼容分支兜;空对象写下来,格式从第一天起就是新的
      writeRootsFile(DEFAULT_ROOT
        ? normalizeRoots([{ name: path.basename(DEFAULT_ROOT), path: DEFAULT_ROOT }])
        : [], {});
      log(`已创建文件夹配置: ${CONFIG_FILE}`
        + (DEFAULT_ROOT ? `(来自环境变量 BROWSE_ROOT:${DEFAULT_ROOT})` : '(空:请在设置页的"共享文件夹"里添加)'));
    } catch (e) { log('创建 folders.json 失败:', e.message); }
  }
  // 还没有 covers.json 就先写一份:默认**空名单 + 自动找图**(用文件夹里第一张图片),
  // 设了 COVER_NAME 才预置那一个名字
  if (!fs.existsSync(COVERS_FILE)) {
    try {
      writeCoversFile(DEFAULT_COVER_LIST.slice(), DEFAULT_COVER_AUTO);
      log(`已创建缩略图名单: ${COVERS_FILE}`
        + (DEFAULT_COVER_NAME ? `(名单:${DEFAULT_COVER_NAME})` : '(名单为空,自动用文件夹里第一张图片)'));
    } catch (e) { log('创建 covers.json 失败:', e.message); }
  }
  // 还没有 thumbs.json 也写一份(缓存目录/自动清理/取第几秒的内置默认值),
  // 这样四个配置文件的表现一致,用户也能直接看到它长什么样
  if (!fs.existsSync(THUMB_CFG_FILE)) {
    try {
      setThumbCfg(getThumbCfg());
      log(`已创建缩略图设置: ${THUMB_CFG_FILE}`);
    } catch (e) { log('创建 thumbs.json 失败:', e.message); }
  }
  // search.json 同理:把搜索的那些可调项落成一份看得见,能直接改的配置文件.
  // 主题设置:第一次启动写一份出来,用户才知道有 theme.json 这么个东西
  if (!fs.existsSync(THEME_FILE)) {
    try {
      setThemeCfg(THEME_CFG_DEFAULT);
      log(`已创建主题设置: ${THEME_FILE}`);
    } catch (e) { log('创建 theme.json 失败:', e.message); }
  }
  // 设置页"搜索与索引"改的就是它;环境变量仍然优先(见 SEARCH_ENV).
  if (!fs.existsSync(SEARCH_CFG_FILE)) {
    try {
      setSearchCfg(getSearchCfg());
      log(`已创建搜索设置: ${SEARCH_CFG_FILE}`);
    } catch (e) { log('创建 search.json 失败:', e.message); }
  }
  ensureLocalToken();
  // 缓存根已经在 ensureCacheRoot 里建好了;缩略图那一层(.thumbcache)仍然按需创建
  // (ensureThumb 里的 mkdir recursive),用户自己指定了缓存目录时也不用管它.
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  const utf8 = consoleSupportsUtf8();
  const L = (cn, en) => (utf8 ? cn : en);
  const list = getRoots();
  try {
    process.title = `Lan Shelf - ${list.map((r) => r.name).join(', ') || L('未配置文件夹', 'no folders')}`;
  } catch { /* ignore */ }

  server.listen(PORT, HOST, () => {
    const lan = Object.values(os.networkInterfaces()).flat()
      .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);

    log('--------------------------------------------------------');
    log(L('Lan Shelf 已启动 - 窗口关闭即停止服务', 'Lan Shelf started - close the window to stop'));
    for (const r of list) {
      let mark = '  ✅ ';
      let note = '';
      try {
        if (!fs.statSync(r.path).isDirectory()) { mark = '  ❌ '; note = L('(不是文件夹)', ' (not a folder)'); }
      } catch {
        mark = '  ❌ '; note = L('(不存在或未连接)', ' (missing)');
      }
      log(mark + `${r.name}  ->  ${r.path}${note}`);
    }
    if (!list.length) log(L('  (还没有添加任何文件夹)', '  (no folders configured)'));
    log(L('本机访问  ', 'local     ') + `: http://127.0.0.1:${PORT}/`);
    for (const ip of lan) log(L('局域网访问', 'LAN       ') + `: http://${ip}:${PORT}/`);
    const tcfg = getThumbCfg();
    log(L('图片显示  ', 'images    ') + `: ${L('网格直接加载原图;只有文件夹缩略图会生成小图缓存', 'grid loads originals; only folder covers are cached')}`);
    log(L('视频缩略图', 'video thum') + ': ' + L(`取第 ${tcfg.videoSecond} 秒的画面`, `frame at ${tcfg.videoSecond}s`) + ' | '
      + (ffmpegPath() || L('未装 ffmpeg,由浏览器渲染这一帧', 'no ffmpeg - browser renders that frame')));
      // 图片缩略图引擎:一行说清楚"现在谁在干活,哪些格式要退回 PowerShell"
    {
      const it = imageThumbsInfo();
      log(L('图片缩略图', 'image thum') + ': ' + (it.engine === 'sharp'
        ? L(`sharp ${it.sharpVersion}(libvips ${it.vipsVersion})`, `sharp ${it.sharpVersion} (libvips ${it.vipsVersion})`)
        : L(`PowerShell + System.Drawing(sharp 没用上${it.sharpError ? ':' + it.sharpError : ''})`,
            `PowerShell + System.Drawing (sharp unusable${it.sharpError ? ': ' + it.sharpError : ''})`))
        + (it.fallbackExt.length ? L(`;退回兜底:${it.fallbackExt.join('/')}`, `; fallback: ${it.fallbackExt.join('/')}`) : '')
        + L(`;输出 ${it.format}`, `; output ${it.format}`)
        + (it.format === 'webp' ? L('(走兜底的格式仍是 jpg)', ' (fallback files stay jpg)') : '')
        + (it.env ? L(`(环境变量 LANSHELF_THUMB_ENGINE=${it.env})`, ` (env LANSHELF_THUMB_ENGINE=${it.env})`) : ''));
    }
    log(L('文件夹配置', 'config    ') + `: ${CONFIG_FILE}`);
    // 主题:新设备默认用哪一档(每个浏览器自己选的那一档在它自己的 localStorage + cookie 里)
    log(L('主题设置  ', 'theme     ') + ': ' + getThemeCfg().default + `  [${THEME_FILE}]`);
    const cs = getCovers();
    log(L('文件夹缩略图', 'covers    ') + ': ' + (cs.list.length
      ? cs.list.join(',') + L('(按此顺序优先)', ' (in priority order)')
      : L('(名单为空)', '(name list empty)')));
    log(L('没命中时  ', 'fallback  ') + ': ' + (cs.auto
      ? L('用文件夹里第一张图片当缩略图', 'first image in the folder')
      : L('不找图,只显示文件夹图标', 'none - folder icon only')));
    log(L('缓存目录  ', 'cache dir ') + `: ${CACHE_ROOT}`
      + (CACHE_ROOT === DATA_DIR ? '' : L('(缓存和配置分开放)', ' (separate from config)')));
    // 把"怎么定下来的"也写出来:排障时第一句话就知道走的是哪条分支,
    // 不用回去读 CACHE_ROOT 那段判定(尤其是"有 portable.flag 却在 C 盘"这种反直觉情况)
    log(L('位置来源  ', 'cache src ') + ': ' + CACHE_ROOT_SOURCE
      + L(`  [标记文件 ${path.basename(PORTABLE_FLAG)} / 数据目录 ${path.basename(PORTABLE_DATA_DIR)}]`,
          `  [flag ${path.basename(PORTABLE_FLAG)} / data dir ${path.basename(PORTABLE_DATA_DIR)}]`));
    log(L('缩略图缓存', 'thumbcache') + ': ' + cacheDir());
    /* 启动日志按类列 (Q3 2026-12-14). 四细分之后四类各自一份保留期,
       一句"开(1 个月没访问就删)"已经说不清了.
       只列开着的类; 四类全关时写"关(四类全关)". */
    {
      const onList = AUTO_KEYS.filter((k) => tcfg.auto[k].on);
      const onTxt = onList.map((k) => L(
        `${AUTO_LABELS[k]} ${tcfg.auto[k].value} ${tcfg.auto[k].unit === 'day' ? '天' : '个月'}`,
        `${k} ${tcfg.auto[k].value} ${tcfg.auto[k].unit === 'day' ? 'days' : 'months'}`)).join(', ');
      log(L('自动清理  ', 'autoclean ') + ': ' + (onList.length
        ? L(`开(${onTxt})`, `on (${onTxt})`)
        : L('关(四类全关)', 'off (all four)')));
    }
    const uCount = getUsers().length;
    log(L('登录密码  ', 'auth      ') + ': ' + (uCount
      ? L(`已启用(${uCount} 个用户:${getUsers().map((x) => x.name).join(',')});本机免密`,
          `enabled (${uCount} user(s)); local machine bypasses`)
      : L('还没设置--本机免密,局域网设备现在都进不来(在设置页的"用户与账号"里添加)',
          'not set - local only; LAN devices are locked out until an account is added')));
    log('--------------------------------------------------------');

    // 自动清理:启动 15 秒后跑一次,之后每 6 小时一次(关着就什么也不做)
    setTimeout(() => { cleanOldThumbs('启动检查').catch(() => {}); }, CLEAN_BOOT_DELAY_MS);
    setInterval(() => { cleanOldThumbs('定时检查').catch(() => {}); }, CLEAN_INTERVAL_MS);
    // 半成品(.tmp)清理:**不受"自动清理"开关影响** -- 它是垃圾不是缓存,
    // 用户没开自动清理(默认就是关的)时它也得被收掉,否则取消/强杀留下的半成品永远躺着.
    // 半成品清理:**不受"自动清理"开关影响** -- 它们是垃圾不是缓存,
    // 用户没开自动清理(默认就是关的)时也得被收掉.
    // 启动那一趟**不限年龄一律清**(启动那刻不可能有生成在跑, 见 sweepCacheTmps);
    // 每 6 小时那趟只清超过 24 小时的(那时可能正有一次生成在写它).
    setTimeout(() => { sweepCacheTmps({ all: true }).catch(() => {}); }, 15000);
    setInterval(() => { sweepCacheTmps({}).catch(() => {}); }, 6 * 3600 * 1000);
    setTimeout(() => { sweepSubOrphans().catch(() => {}); }, 20000);
    setInterval(() => { sweepSubOrphans().catch(() => {}); }, 6 * 3600 * 1000);

    // 搜索索引:启动时**不整读索引**,只看它旁边那个记条目数的小文件(惰性载入)--
    // 80 万条的索引整个读进内存要 1~2 秒,之后常驻 100+ MB,而 engine=auto 时它大多只是
    // "Everything 不可用"的兜底.所以这里只拿条目数把状态填对,真正要用时再整份读
    // (见 ensureSearchIdxLoaded).读不到 / 偏旧才后台重建.
    // **"只用 Everything"模式整段跳过**:那个模式下索引不参与搜索,没必要为它花时间和磁盘.
    // 放在 listen 之后,保证"能用"优先于"能搜";扫描本身是分片让出的,不会挡住请求.
    try {
      if (searchEngineMode() === 'everything') {
        /* 这一档不读索引也不重建, 但**盘上那份 search.idx 还在** -- 切引擎只清内存里那份 Map,
           文件一个字节都没动. 设置页现在会把它照实报出来(2026-10-29 用户点单: 读数不该被
           "不维护"顶替), 所以这里只读旁边那个 143 字节的 sidecar 把条目数填上, 成本可忽略.
           只填三行读数, 不用 applyIdxMeta(): 这一档不整读也不重建, 只为了让设置页把"已索引"
           报对; 切回需要索引的引擎时 applySearchCfgChange 会按盘上真实状态重判(见那里的注释,
           门闩已经不是 done 了), 所以这里填多填少都不影响后续判定. */
        const sidecar = readIdxMeta();
        if (sidecar && sidecar.files !== null) {
          searchScan.files = sidecar.files;
          searchScan.dirs = sidecar.dirs;
          searchScan.savedAt = sidecar.savedAt;
        }
        log('搜索索引:引擎是"只用 Everything",跳过启动检查(不读索引也不重建);'
          + (sidecar && sidecar.files !== null
            ? `盘上那份索引原样留着(${searchScan.files} 个文件, 只填读数), `
            : '盘上没有可用索引, ')
          + '改成"组合索引"或"使用内置索引"并重启服务后会重新维护它');
      } else {
        const meta = readIdxMeta();
        if (!meta) {
          log('搜索索引:没有可用的 search.idx,开始后台建立(首次较慢,之后读盘即可)');
          startSearchScan();
        } else if (meta.files === null) {
          // 旧版本建的索引(旁边没有那个记条目数的小文件):这次只能整个读进来.
          // 读进来之后会补写小文件,所以**只有这一次**要整读,以后启动都是惰性载入 --
          // 这一点很关键:用户如果把自动重建关掉了,旧索引否则会永远整读一次.
          log('搜索索引:旁边还没有 search.idx.meta(旧版本建的索引),本次先整个读进来;之后即可惰性载入');
          searchIdxLoaded = true;
          if (!loadSearchIdx()) {
            log('搜索索引:旧索引读不出内容,开始后台重建');
            startSearchScan();
          } else if (!searchIdxFresh()) {
            log('搜索索引:search.idx 偏旧,后台重建');
            startSearchScan();
          }
        } else {
          // 数字和上次的扫描上限来自旁边那个小文件:没载入内存也能把设置页上的状态显示对
          applyIdxMeta(meta);
          if (!searchIdxFresh()) {
            log('搜索索引:search.idx 偏旧,后台重建');
            startSearchScan();
          } else {
            log(L('搜索索引', 'search idx') + `: ${searchScan.files} 个文件 + ${searchScan.dirs} 个文件夹可用`
              + '(未载入内存,搜索时按需读取)');
          }
        }
      }
    } catch (e) {
      log('搜索索引初始化失败(不影响浏览):', e && e.message || e);
    }

    // 可选引擎 Everything:auto(组合)和 everything(只用它)都要把它拉起来,index 模式不碰.
    // 起不来 / 没装 dll / Everything 没开:组合索引下继续用内置索引;"只用 Everything"下会搜不到
    // (那是这个模式的语义,窗口上会明确警告).
    searchEngineApplied = searchEngineMode();      // 记下"本进程是按哪个引擎起来的"
    if (searchEngineMode() !== 'index') startEverything();
    // 定期重建:索引只在"启动时读盘 / 启动后重建"时刷新,长时间开着会越来越旧.
    // 间隔来自 search.json(默认 24 小时,分片扫描,不挡请求);正在扫就跳过.
    armSearchRebuildTimer();
  });
  server.on('error', (e) => {
    log('FATAL server error:', e.message);
    process.exit(1);
  });
}

main().catch((e) => {
  log('启动失败:', e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
