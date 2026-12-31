/* ============================ 缩略图版式自检(手机档 / 桌面档) ============================
   跑法:  node test/selftest.js       (退出码 0 = 全过,1 = 有失败)

   这条自检不需要真手机:它用**无头 Chrome** 按真机那串 UA + 361×800 视口渲染真实的
   public/index.html,再去看 DOM.为什么必须是真渲染而不是读源码:手机端那一档取决于
   navigator.userAgent(见 index.html 里的 THUMB_NO_IMG),源码文本里看不出运行时是哪一档.

   要盯住的那件事(via 长按弹自己菜单):**手机端 .thumb / .mini 里不许出现 <img>/<video>/<audio>**.
   根因:via 这类国产浏览器只认媒体元素,长按媒体节点就弹它自己的"保存图片"菜单,和我们的 ⋮
   菜单一起弹;`-webkit-touch-callout:none` 和 document 层 contextmenu 的 preventDefault 都拦不住.
   同一张图改成容器的 background-image(页面里没有媒体节点)就不弹了(用户真机对照:2 弹,3 不弹).
   所以:手机档断言媒体节点为 0;桌面档反过来断言**必须 > 0**(右键"图片另存为"要能用,
   顺手把桌面也改成背景图就是功能倒退).

   ⚠ 页面由一个**本地桩服务**提供(见下面的 stub),只喂 3 条假数据,不碰 8787 真服务,
   不写 logs/,不读写缓存目录.桩服务挂在随机端口上,跑完就关.
   ========================================================================================= */
'use strict';
/* node --test 的默认 glob 会扫 test 目录下全部 .cjs/.mjs/.js, 含子目录. 任何人手敲一次
   `node --test` 就会把本文件当测试拉起 -- 而本套件会自起服务 / 起 Chrome / 连真机,
   常驻不退出, 于是整轮回归挂死. 这一行把"靠人记住"变成"代码可判".
   NODE_TEST_CONTEXT 是 node --test 注入子进程的环境变量, 直接 node 跑时为 undefined.
   exit(0) 是必须的: node --test 按退出码判定, 0 = 通过, 既不挂死也不弄红. */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'selftest.js' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

// 本文件住在 test/ 下, 项目根是它的上一级.
// ⚠ 2026-10-20 从根目录移入 test/ 时改的:原来是 `const ROOT = __dirname`, 移入后 __dirname 变成
//   test/, public/index.html 会找不到(ENOENT). 别改回 __dirname.
const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'public', 'index.html');
/* 样式表 (2026-12-10 从 index.html 抽出来). 桩服务必须原样提供它,
   否则页面无样式, 所有几何断言都会量到默认值. */
const APP_CSS = path.join(ROOT, 'public', 'app.css');
/* T-20261216-16: 纯工具函数抽到 public/sp-util.js, 页面经 <script src="/sp-util.js"> 载入.
   桩服务必须一并提供, 否则页面里 prettyName/extSubLabels/spFsBar 等调用全部 ReferenceError. */
const SP_UTIL = path.join(ROOT, 'public', 'sp-util.js');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DBG = Number(process.env.SELFTEST_CDP_PORT || 9361);
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; PJD110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
// 桩服务拿它当任何缩略图/封面.**必须是一张真能被 <img> 解码的图**:一张坏图会触发卡片上的
// onerror,把 <img> 换成图片占位 SVG 图标 -- 那时"桌面档还有没有 <img>"这条断言量到的就不是真实版式了.
// 优先用这台机器上全局装的 sharp 现生成一张(和真服务同一个引擎),失败就退回内嵌这张.
//
// ⚠ 内嵌这张是 2026-12-10 换的. 旧的那张 base64 只有 187 字节, 结尾是 `9b 00 3f f6` 而不是
//   JPEG 的标准 `FF D9` -- 也就是**这张兜底图本身就解码不了**. 后果是一条链:
//     本机没装 sharp -> 走兜底 -> 兜底图坏 -> <img> 触发 onerror -> replaceWith(iconSpan('image'))
//     -> 桌面档网格里变成 SPAN.ico, thMedia=0
//   于是"桌面档:网格缩略图仍然是真媒体节点(>0)"与"网格里没有 .ico 占位"两条同时红,
//   连第 8 趟的"文件夹封面不消失"也跟着红 (它要 coverAfter 是 img 或 bg, 拿到了 ico).
//   这张新的 633 字节由 System.Drawing 生成, 已实测 Chrome 里 onload 报 "LOADED 4x3".
//   换图之后 sharp 是否安装都不影响这两条断言的结果 -- 兜底路本身是好图.
const FALLBACK_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK/Qz48//Z',
  'base64');
async function makeThumbJpeg() {
  try {
    const sharp = require(require.resolve('sharp', { paths: [__dirname, path.join(__dirname, '..'), path.join(process.env.APPDATA || '', 'npm', 'node_modules')] }));
    return await sharp({ create: { width: 4, height: 3, channels: 3, background: { r: 90, g: 120, b: 160 } } }).jpeg().toBuffer();
  } catch (_) { return FALLBACK_JPEG; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; const fails = [];
function ck(name, cond, detail) {
  if (cond) { pass++; return; }
  fails.push(name + (detail === undefined ? '' : '  ->  ' + detail));
}

/* --------------------------------- 桩服务:真 index.html + 3 条假数据 --------------------------------- */
const ENTRIES = [
  { name: '子文件夹', rel: '子文件夹', dir: true, mtime: 1750000000000, cover: { rel: '封面.jpg', kind: 'image' } },
  { name: '竖图.jpg', rel: '竖图.jpg', dir: false, kind: 'image', size: 3400000, mtime: 1750000000000, width: 3000, height: 4000, ext: 'jpg' },
  { name: '片段.mp4', rel: '片段.mp4', dir: false, kind: 'video', size: 22783, mtime: 1750000000000, durationSec: 11, ext: 'mp4' },
];
/* 第二部视频,**只**在 dir=adv 那一趟的清单里出现(上面几档量的还是原来那三格,别动它们):
   ① "多任务排队"要两部片才量得出来"两颗角标各就各位";
   ② 名字故意写到 30 字以上 -- 状态条(截 20)/提示条(截 24)的截断要拿真名量,后缀必须留住.
      ⚠ 别改短:短于 24 字 truncMid 根本不截, 那条"超长名截断"的断言就变成空跑(实测踩过). */
const LONGVID = {
  name: '一部名字特别长的纪录片第十二集导演剪辑版最终修订版无水印.mkv',
  rel: '一部名字特别长的纪录片第十二集导演剪辑版最终修订版无水印.mkv',
  dir: false, kind: 'video', size: 3000000, mtime: 1750000000000, durationSec: 42, ext: 'mkv',
};
/* 转封装/取消那一趟(第 8 趟)专用: 只在 dir=rmx 的清单里出现.
   T-20261224-03 起列表不再带 native: 有 ffmpeg 时前端打开任何视频都先问 /api/play/plan,
   桩里只有这一部回非 native(需转封装), 别的片回 native:true(直出), 于是它们照旧直接播. */
const RMXVID = {
  name: '待转封装.mkv', rel: '待转封装.mkv',
  dir: false, kind: 'video', size: 3000000, mtime: 1750000000000, durationSec: 42, ext: 'mkv',
};

/* 第 8 趟那条片的音轨清单(2026-10-18 起是**可点选**的, 桩要按音轨号回答).
   故意做成"默认轨不是第 1 条"-- 这正是用户报的那种片(默认是原声, 第 1 条是国语):
     - 第 1 条 中文/国语 AC-3  -> 不是默认, 会被换成 AAC
     - 第 2 条 中文 AAC        -> **能原样复制**(copy:true), badge 写"无损"
     - 第 3 条 英语 AC-3, def  -> **默认轨**, 打开选择屏时应该预选它
   copy 的语义见 server.js 的 playReason: 这条轨能不能在这次转封装里原样复制. */
const RMXAUDIOS = [
  { index: 0, codec: 'ac-3', codecName: 'ac3', channels: 6, channel_layout: '5.1(side)', lang: 'zh', title: '国语', def: false, copy: false, bitRate: 640000 },
  { index: 1, codec: 'aac', codecName: 'aac', channels: 2, channel_layout: 'stereo', lang: 'zh', title: '', def: false, copy: true, bitRate: 128000 },
  { index: 2, codec: 'ac-3', codecName: 'ac3', channels: 6, channel_layout: '5.1', lang: 'en', title: '', def: true, copy: false, bitRate: 448000 },
];

function startStub(thumbJpeg) {
  return new Promise((resolve) => {
    // 字幕相关的请求记下来:外挂那条走没走,内嵌那条走没走,只有桩服务看得见
    const hits = [];
    // 任务表(转封装/转码):默认空.BG_PROBE 用它验"服务端把任务收掉之后, 页面多快把状态条收起来"--
    // 那件事必须是一个**真事件**(服务端下一轮就说没了), 在页面里假装不了.
    // ADV_PROBE 还要用它摆"多任务排队"和"排队中取消".
    const jobsBox = { jobs: [], queue: 0, active: 0, max: 1 };
    const doneBox = { events: [], now: 0 };     // 完成事件(见 /api/play/done 与 checkPlayDone)
    // 转封装状态(第 8 趟用): cancelled 一旦打开, 普通轮询就一直回 cancelled -- 这正是改后
    // 服务端的行为(取消记录只被 retry=1 清掉, 不许按时间放行, 见 server.js 的 cancelled 分支).
    const statusBox = { cancelled: false, from: 'sp', reason: '你在设置页取消了这次的转封装', ready: false, error: '', owned: true };
    // 让 /api/play/plan 也回 cancelled(真服务就是这样: plan 走 playStatus({start:false}),
    // 取消记录还在就回 cancelled -- 2026-10-18 加, 第 8 趟要验"没有选择屏快照时 [回到选择]
    // 现问一次 plan, 也不许被这条 cancelled 弹回取消卡").
    const planBox = { cancelled: false };
const waitBox = { on: false };
    const readBody = (req) => new Promise((resolve) => {
      let b = '';
      req.on('data', (c) => { b += c; if (b.length > 1048576) req.destroy(); });
      req.on('end', () => resolve(b));
      req.on('error', () => resolve(''));
    });
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const send = (code, type, body, extra) => {
        res.writeHead(code, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store' }, extra || {}));
        res.end(body);
      };
      /* 样式表在 2026-12-10 抽到了 public/app.css, 桩服务必须跟着提供它.
         !!! 漏了这一条, 页面就没有任何样式: 首屏所有几何断言量到的都是无样式的默认值
           (背景图 "auto" / .mini "345x0" / 卡片互相压在一起). 实测踩过 --
           第一版以为只要改等待时间就能修, 实际是桩服务根本没回这个文件. */
      if (u.pathname === '/app.css') {
        return send(200, 'text/css; charset=utf-8', fs.readFileSync(APP_CSS));
      }
      if (u.pathname === '/sp-util.js') {
        return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(SP_UTIL));
      }      /* Q-07: 壳与域 store 也是静态脚本, 桩服务同样要回. */
      if (u.pathname === '/sp-shell.js') {
        return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(path.join(ROOT, 'public', 'sp-shell.js')));
      }
      if (u.pathname === '/sp-stores.js') {
        return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(path.join(ROOT, 'public', 'sp-stores.js')));
      }
      if (u.pathname === '/fbc.js') {
        return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(path.join(ROOT, 'public', 'fbc.js')));
      }
      if (u.pathname === '/' || u.pathname === '/index.html') {
        return send(200, 'text/html; charset=utf-8', fs.readFileSync(INDEX));
      }
      if (u.pathname === '/api/config') {
        // videoThumbs=true 相当于"服务端装了 ffmpeg":手机端视频才该铺背景图而不是 🎬 图标.
        // 形状照抄真服务(见 server.js 的 /api/config):这些字段是**平铺**的,不是塞在 cfg 里.
        return send(200, 'application/json', JSON.stringify({
          version: '0.0.0-selftest',
          folders: [{ name: '桩根', path: 'G:\\' }],
          rootLabel: '首页',
          authRequired: false,
          configBroken: { folders: false, users: false },
          foldersBroken: false,
          dataDir: ROOT, appDirWritable: true, users: [],
          covers: [], coverAuto: false,
          videoThumbSecond: 1, videoThumbs: true, remux: true,
          imageThumbs: { engine: 'selftest' },
          thumbs: { source: 'thumb', maxSourceMB: 2, maxSourceBytes: 2097152 },
          thumbBg: '#0b0e12',
          theme: { default: 'dark', modes: [], cookie: 'fb-theme', file: '' },
          listLimit: 5000,
          search: { enabled: false, indexed: 0, dirs: 0, ready: false, scanning: false, stale: false },
        }));
      }
      if (u.pathname === '/api/list') {
        // 客户端读的是 **entries**(见 index.html 里 `state.items = data.entries`),不是 items
        const dir = u.searchParams.get('dir') || '';
        // dir=adv 那一趟多给一部超长名的视频(ADV_PROBE 用;别的趟还是原来那三格)
        const entries = dir === 'adv' ? ENTRIES.concat([LONGVID])
          : dir === 'rmx' ? ENTRIES.concat([RMXVID])      // 第 8 趟: 多一部需转封装的片
            : ENTRIES;
        return send(200, 'application/json', JSON.stringify({
          dir, entries, total: entries.length,
          // ★ 真服务的 /api/list 四条返回路径**都带一份任务表**(打开文件夹时零额外请求就有角标/状态条):
          //   形状要和 /api/play/jobs 一致, 少一个 jobs 键页面就得靠"保持原状"那条兜底(见 syncJobs)
          ...jobsBox,
        }));
      }
      if (u.pathname === '/api/thumb' || u.pathname === '/api/cover') return send(200, 'image/jpeg', thumbJpeg);
      if (u.pathname === '/api/dims') return send(200, 'application/json', JSON.stringify({ items: [] }));
      // 字幕那一摊的桩:形状照抄真服务(/api/fileinfo 的 subCount/subs/extSubs;
      // 转外挂字幕是"两步走":先 JSON 再说 text/vtt)
      if (u.pathname === '/api/fileinfo') {
        const rel = u.searchParams.get('rel') || '';
        const inner = rel.indexOf('片段') === 0;
        const ai = Number(u.searchParams.get('audio')) || 0;
        hits.push('/api/fileinfo?rel=' + rel + '&audio=' + ai);
        // 两条音轨:aac 2.0(中文) + ac-3 5.1(英语, 作者标的默认轨)
        const audios = [
          { index: 0, codec: 'aac', channels: 2, channel_layout: 'stereo', lang: 'zh', title: '', def: false },
          { index: 1, codec: 'ac-3', channels: 6, channel_layout: '5.1', lang: 'eng', title: '国语', def: true, bitRate: 640000 },
        ];
        const sel = audios[ai] || audios[0];
        // RMXVID(待转封装.mkv)要跟真服务端一样报"哪一路坏": 音轨 ac-3 浏览器不认, 视频 AVC 没问题.
        // 直链面板的措辞(第 8 趟那三条断言)全靠这两个字段; 桩里缺了它只会退化成"无法播放这个文件".
        const isRmx = rel === RMXVID.rel;
        return send(200, 'application/json', JSON.stringify({
          rel, name: rel, size: isRmx ? RMXVID.size : 22783,
          direct: '/file?rel=' + encodeURIComponent(rel) + '&k=x',
          plan: isRmx ? 'remux' : 'direct', lossy: isRmx, lossKind: isRmx ? 'audio' : '', tier: null, stage: '',
          audio: isRmx ? 'ac3' : sel.codec, video: 'avc1',
          audioBad: isRmx, videoBad: false, containerBad: isRmx,
          audioLabel: isRmx ? 'AC-3' : 'AAC', videoLabel: 'H.264',
          audioIdx: ai, audios,
          subCount: inner ? 2 : 0,
          subs: inner ? [{ index: 0, codec: 'subrip', image: false },
                         { index: 1, codec: 'hdmv_pgs_subtitle', image: true }] : [],
          extSubs: rel ? [{ name: rel.replace(/\.mp4$/, '.zh.srt'), lang: 'zh', kind: 'srt', size: 12, mtimeMs: 34 }] : [],
          // 认得出来但挂不上的那份(.sup = 蓝光位图字幕):菜单要列出来 + 说明为什么点不了
          extSubsOther: inner ? [] : [{ name: rel.replace(/\.mp4$/, '.sup'), kind: 'sup', why: 'image' }],
        }));
      }
      // 故意**不响应**:让 <video> 停在"加载中",不触发 error(否则 finalFail 会把 #vStage 换掉,
      // 挂在上面的 <track> 一起没了,字幕恢复那几条断言就变成假阴性)
      if (u.pathname === '/api/play') {
        hits.push('/api/play?audio=' + (u.searchParams.get('audio') || '0'));
        return;
      }
      if (u.pathname === '/api/subtitle/ext') {
        hits.push('/api/subtitle/ext');
        return send(200, 'application/json', JSON.stringify({ ready: true, bytes: 42, cached: false, kind: 'srt' }));
      }
      if (u.pathname === '/api/subtitle/ext/file') {
        hits.push('/api/subtitle/ext/file');
        return send(200, 'text/vtt; charset=utf-8', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n外挂\n');
      }
      if (u.pathname === '/api/subtitle') {
        hits.push('/api/subtitle?track=' + (u.searchParams.get('track') || ''));
        return send(200, 'application/json', JSON.stringify({ ready: true, bytes: 42, cached: false, codec: 'subrip', track: 1 }));
      }
      if (u.pathname === '/api/subtitle/file') {
        hits.push('/api/subtitle/file?track=' + (u.searchParams.get('track') || ''));
        return send(200, 'text/vtt; charset=utf-8', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n内嵌\n');
      }
      // 任务表(形状照抄真服务 /api/play/jobs:jobs + queue/active/max;页面只认 jobs)
      if (u.pathname === '/api/play/jobs') {
        return send(200, 'application/json', JSON.stringify({ ...jobsBox, now: Date.now() }));
      }
      // 测试专用开关(只有桩服务有):
      //   带 JSON body {"jobs":[...],"queue":n,...} -> 照单摆任务(ADV_PROBE 的多任务/排队用);
      //   不带 body, 用 ?bg=1 / ?bg=0 -> 摆/撤一个后台任务(BG_PROBE 的"服务端取消"用).
      if (u.pathname === '/api/__test/playjobs') {
        const raw = await readBody(req);
        if (raw) {
          try {
            const d = JSON.parse(raw);
            jobsBox.jobs = d.jobs || [];
            jobsBox.queue = d.queue || 0;
            jobsBox.active = (d.active === undefined ? jobsBox.jobs.length : d.active);
            jobsBox.max = d.max || 1;
          } catch (_) { /* 坏 body 就当没给 */ }
        } else {
          jobsBox.jobs = u.searchParams.get('bg') === '1'
            ? [{ rel: 'y.mp4', tier: 1, pct: 20, stage: '复制音轨', background: true, audioIdx: 0 }]
            : [];
          jobsBox.queue = 0;
          jobsBox.active = jobsBox.jobs.length;
        }
        return send(200, 'application/json', '{"ok":true}');
      }
      // 只读的"要不要转 / 转哪一档"(第 8 趟的选择框靠它). 形状照抄真服务的 /api/play/plan:
      // 这一条**绝不起任务**, 前端在用户点[使用转封装]之前只许调它.
      if (u.pathname === '/api/play/plan') {
        const rel = u.searchParams.get('rel') || '';
        const aiW = Number(u.searchParams.get('audio')) || 0;
        hits.push('/api/play/plan?audio=' + aiW);   // 记下轨号: 选择屏预选默认轨会多问一次(2026-10-18)
        // RMXVID = "需要转"的那一部(第 8 趟要的就是选择框);
        // 别的片: 第 1 条音轨回 native:true(直出), 那样前面几趟(字幕)照旧直接播;
        // 选了非默认音轨(audio>0)回非 native + ready(等价产物已在缓存) -> 前端走 /api/play?audio=N,
        // 与真实服务 rawPlayable(ai>0)=false 的口径一致(切音轨那趟断言播放地址带 audio=1).
        if (rel !== RMXVID.rel) {
          return send(200, 'application/json', JSON.stringify(aiW > 0
            ? { rel, ready: true, converting: false, queue: 0, active: 0, max: 1 }
            : { rel, ready: true, converting: false, native: true, queue: 0, active: 0, max: 1 }));
        }
        // 按**点的那条音轨**回答(形状照抄真服务: playReason 是"选中那条"的口径):
        // 第 2 条是 AAC -> audioBad=false, 于是原因行会从"无法播放 AC-3音轨"变成"无法播放 mkv视频",
        // 这正是"点完音轨要刷新原因行"那条断言要量的东西.
        const ai = Math.max(0, Math.min(RMXAUDIOS.length - 1, aiW));
        const sel = RMXAUDIOS[ai];
        const bad = sel.codec !== 'mp4a' && sel.codec !== 'aac';
        // 取消记录还在: plan 也照实回 cancelled(形状照抄真服务, 见 server.js 的 /api/play/plan
        // 结尾那句 ...playStatus(start:false))
        if (planBox.cancelled) {
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx: ai, size: RMXVID.size, tier: 1, kind: 'remux', plan: 'remux',
            lossy: bad, lossKind: bad ? 'audio' : '',
            audio: sel.codec, video: 'avc1', audioBad: bad, videoBad: false, containerBad: true,
            audioLabel: sel.codecName === 'ac3' ? 'AC-3' : (sel.codec === 'aac' ? 'AAC' : 'TrueHD'),
            videoLabel: 'H.264', audios: RMXAUDIOS,
            ready: false, converting: false, cancelled: true,
            cancelledFrom: 'page', error: '你在网页取消了这次的转封装',
            queue: 0, active: 0, max: 1,
          }));
        }
        return send(200, 'application/json', JSON.stringify({
          rel, audioIdx: ai, size: RMXVID.size, tier: 1, kind: 'remux', plan: 'remux',
          lossy: bad, lossKind: bad ? 'audio' : '',
          audio: sel.codec, video: 'avc1', audioBad: bad, videoBad: false, containerBad: true,
          audioLabel: sel.codecName === 'ac3' ? 'AC-3' : (sel.codec === 'aac' ? 'AAC' : 'TrueHD'),
          videoLabel: 'H.264',
          audios: RMXAUDIOS,
          ready: false, converting: false, queue: 0, active: 0, max: 1,
        }));
      }
      // 转封装状态(第 8 趟). 形状照抄真服务的 /api/play/status, 行为也照抄**改后**那一版:
      //   - retry=1 = 显式重开(打开该片 / [重新转封装] / 从后台切回前台) -> 清掉取消状态, 重新转;
      //   - 普通轮询在读到一个已取消的记录时**永远**回 cancelled(不许按时间放行).
      // ⚠ **只答 RMXVID 那一部**: 别的趟(字幕/切音轨那趟会切到音轨 2 -> triedRemux=true)依赖
      //   "这个接口不存在 -> 前端退回直出 /api/play?audio=N" 那条老路; 一答就等于把它们改走轮询,
      //   "播放地址带上 audio=1" 与"复制链接的提示不带出按钮行"两条会当场变红(实测踩过).
      if (u.pathname === '/api/play/status' || u.pathname === '/api/play/start') {
        const rel = u.searchParams.get('rel') || '';
        if (rel !== RMXVID.rel) return send(404, 'application/json', '{}');
        const audioIdx = Number(u.searchParams.get('audio')) || 0;
        const isRetry = u.searchParams.get('retry') === '1';
        hits.push(u.pathname + '?audio=' + audioIdx + (isRetry ? '&retry=1' : '')
          + (u.searchParams.get('force') === '1' ? '&force=1' : ''));
        if (isRetry) statusBox.cancelled = false;
        // 失败卡(2026-10-18): 真的回一条 error, 让前端走 finalFail 那条路 -- 不直接调渲染原语,
        // 否则"三颗按钮是不是 finalFail 挂上去的"就验不到了. retry 也照回 error(桩只为把卡逼出来).
        if (statusBox.error) {
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx, ready: false, converting: false, error: statusBox.error, tier: 1,
          }));
        }
        if (statusBox.ready) {
          // 第 9 段(2026-10-18): "转好了" -- 前端据此 startRemux, 于是 <video> 去要 /api/play.
          // 那一次请求的 audio= 就是"选的是哪条轨"的最终证据(remuxSrc 现拼的守卫).
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx, ready: true, converting: false, owned: statusBox.owned, tier: 1, stage: '', pct: 100,
            seconds: 0, queue: 0, active: 0, max: 1, waiting: false, size: 1024,
          }));
        }
        if (waitBox.on) {
          // 排队那条: waiting + ahead + 正在转的那一条的进度
          // (前端据此写 "前面 2 个 / 队列共 2 个 / 前面: 名字 45%" 和 "约 2 分钟")
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx, ready: false, converting: true, owned: statusBox.owned, tier: 1, stage: '排队中', pct: null, speed: '',
            seconds: 0, queue: 1, active: 1, max: 1, waiting: true, ahead: 1,
            blocking: { rel: RMXVID.rel, tier: 1, stage: '音轨转 AAC', pct: 45, speed: '18.7x', seconds: 120 },
          }));
        }
        if (statusBox.cancelled) {
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx, ready: false, converting: false, cancelled: true,
            cancelledFrom: statusBox.from, error: statusBox.reason, tier: 1,
          }));
        }
          return send(200, 'application/json', JSON.stringify({
            rel, audioIdx, ready: false, converting: true, owned: statusBox.owned, tier: 1,
          stage: '音轨转 AAC', pct: 45, speed: '18.7x', seconds: 5,
          // ★ queue:2 = "另有 2 个在排队", 但 waiting:false = **这条正在转**.
          //   这组字段就是 2026-10-17 用户报的那个 bug 的复现条件: 旧前端只看 queue>0 就会
          //   把正在转的这一条写成"排队中 - 前面还有 N 个"(片 A 9% 被说成排队).
          background: false, queue: 2, active: 1, max: 1, waiting: false, ahead: 0,
        }));
      }
      // 测试专用: 摆/撤"被取消"这个状态(第 8 趟用; 效果等于在设置页或右下角状态条点了取消)
      if (u.pathname === '/api/__test/playwait') {
        waitBox.on = u.searchParams.get('on') === '1';
        return send(200, 'application/json', JSON.stringify({ ok: true, on: waitBox.on }));
      }
      if (u.pathname === '/api/__test/playcancel') {
        statusBox.cancelled = u.searchParams.get('on') === '1';
        statusBox.from = u.searchParams.get('from') || 'sp';
        statusBox.reason = u.searchParams.get('reason') || '你在设置页取消了这次的转封装';
        return send(200, 'application/json', '{"ok":true}');
      }
      // 测试专用: 取消卡第三颗 [我知道了] -> 真服务会删掉那条取消记录; 桩里把两个开关一起熄掉
      if (u.pathname === '/api/play/ack') {
        const rel = u.searchParams.get('rel') || '';
        const audioIdx = Number(u.searchParams.get('audio')) || 0;
        hits.push('/api/play/ack?rel=' + rel + '&audio=' + audioIdx);
        statusBox.cancelled = false;
        planBox.cancelled = false;
        return send(200, 'application/json', JSON.stringify({ ok: true, rel, audioIdx, cleared: true }));
      }
      // 测试专用: 摆/撤"失败"这个状态(第 8 趟的失败卡三颗按钮靠它)
      if (u.pathname === '/api/__test/playfail') {
        statusBox.error = u.searchParams.get('on') === '1'
          ? (u.searchParams.get('why') || '转封装失败: ffmpeg 报错(测试桩)') : '';
        return send(200, 'application/json', JSON.stringify({ ok: true, error: statusBox.error }));
      }
      // 测试专用: 让 /api/play/plan 也回 cancelled(取消记录还在时的真服务行为)
      if (u.pathname === '/api/__test/plancancel') {
        planBox.cancelled = u.searchParams.get('on') === '1';
        return send(200, 'application/json', JSON.stringify({ ok: true, cancelled: planBox.cancelled }));
      }
      // 测试专用: 让 status 直接回"转好了"(第 9 段用: 验 startRemux 给 <video> 的地址带的是哪条轨)
      if (u.pathname === '/api/__test/playready') {
        statusBox.ready = u.searchParams.get('on') === '1';
        return send(200, 'application/json', JSON.stringify({ ok: true, ready: statusBox.ready }));
      }
      // 测试专用: 让 status 回 owned:false (模拟"另一个客户端发起, 本页只跟随进度")
      if (u.pathname === '/api/__test/playowned') {
        statusBox.owned = u.searchParams.get('on') !== '0';
        return send(200, 'application/json', JSON.stringify({ ok: true, owned: statusBox.owned }));
      }
      // 测试专用: 取"从第 N 条开始的请求流水" -- 页面里自己取一个游标, 就能算出"这一段新增了哪些请求",
      // 不受前面几趟(passes)留下的 hits 干扰.`from` 省略就是全量({ total, slice }).
      if (u.pathname === '/api/__test/hits') {
        const from = Math.max(0, Number(u.searchParams.get('from')) || 0);
        return send(200, 'application/json', JSON.stringify({ total: hits.length, slice: hits.slice(from) }));
      }
      // 完成事件:since = 前端上次看到的时间戳(毫秒), 只给比它新的(照抄真服务)
      if (u.pathname === '/api/play/done') {
        if (u.searchParams.get('ack') === '1') {
          var ackRel = u.searchParams.get('rel') || '';
          var ackKey = u.searchParams.get('taskKey') || '';
          var beforeN = doneBox.events.length;
          doneBox.events = doneBox.events.filter(function (e) {
            return ackKey ? ((e.taskKey || e.rel) !== ackKey) : (e.rel !== ackRel);
          });
          return send(200, 'application/json', JSON.stringify({ ok: true, removed: beforeN - doneBox.events.length, now: Date.now() }));
        }
        const since = Number(u.searchParams.get('since')) || 0;
        return send(200, 'application/json', JSON.stringify({
          events: doneBox.events.filter((e) => e.at > since),
          now: doneBox.now || Date.now(),
        }));
      }
      // 测试专用:摆一条完成事件(ADV_PROBE 的"开着/关着页面"两种情形都靠它)
      if (u.pathname === '/api/__test/playdone') {
        if (u.searchParams.get('clear') === '1') {
          doneBox.events = [];
          doneBox.now = Date.now();
          return send(200, 'application/json', '{"ok":true}');
        }
        const names = (u.searchParams.get('names') || '').split(',').filter(Boolean);
        const at = Number(u.searchParams.get('at')) || 0;
        if (names.length) {
          doneBox.events = names.map((name, i) => ({ rel: name, name, ext: '.mkv',
            tier: 1, stage: '复制音轨', size: 1024, at: at + i }));
        } else {
          const name = u.searchParams.get('name') || 'x.mkv';
          doneBox.events = [{ rel: u.searchParams.get('rel') || name, name, ext: '.mkv',
                              tier: 1, stage: '复制音轨', size: 1024, at }];
        }
        doneBox.now = Number(u.searchParams.get('now')) || Date.now();
        return send(200, 'application/json', '{"ok":true}');
      }
      // 取消:记下**完整**的请求(自检要验"音轨号/来源有没有带上"), 并把那条从桩服务的任务表里摘掉
      if (u.pathname === '/api/play/cancel') {
        const rel = u.searchParams.get('rel') || '';
        const ctk = u.searchParams.get('taskKey') || '';
        hits.push('/api/play/cancel?rel=' + rel + '&audio=' + (u.searchParams.get('audio') || '0')
          + '&from=' + (u.searchParams.get('from') || ''));
        const hitJob = jobsBox.jobs.filter((j) => (ctk ? (j.taskKey || j.rel) === ctk : j.rel === rel))[0] || null;
        jobsBox.jobs = jobsBox.jobs.filter((j) => (ctk ? (j.taskKey || j.rel) !== ctk : j.rel !== rel));
        jobsBox.active = jobsBox.jobs.length;
        jobsBox.queue = 0;
        return send(200, 'application/json', JSON.stringify({
          ok: true, rel, stopped: true, cancelled: true,
          kind: hitJob ? hitJob.kind : '', taskKey: ctk || (hitJob && hitJob.taskKey) || '', ...jobsBox,
        }));
      }
      return send(404, 'application/json', '{}');
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port, hits }));
  });
}

/* ------------------------------------------- CDP ------------------------------------------- */
async function withChrome(fn, opts) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-chrome-selftest-'));
  const logFd = fs.openSync(path.join(os.tmpdir(), 'fb-selftest-chrome.err'), 'w');
  /* T-20261225-01: 默认 --hide-scrollbars 保持既有档位不变; sizeRun 传 realScrollbars
     使用经典占位滚动条, 否则横向滚动条(11px)会被隐藏而漏检. */
  const chrArgs = ['--headless=new', '--remote-debugging-port=' + DBG, '--user-data-dir=' + ud,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu'];
  if (!(opts && opts.realScrollbars)) chrArgs.push('--hide-scrollbars');
  chrArgs.push('--window-size=400,900', 'about:blank');
  const chr = spawn(CHROME, chrArgs, { stdio: ['ignore', logFd, logFd] });
  try {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      await sleep(400);
      try { target = (await (await fetch('http://127.0.0.1:' + DBG + '/json/list')).json()).find((t) => t.type === 'page'); } catch (_) { /* 还没起来 */ }
    }
    if (!target) throw new Error('无头 Chrome 没起来(检查 CHROME_PATH / 调试端口 ' + DBG + ')');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
    let id = 0; const waiters = new Map();
    ws.addEventListener('message', (ev) => {
      const d = JSON.parse(ev.data);
      if (d.id && waiters.has(d.id)) { waiters.get(d.id)(d); waiters.delete(d.id); }
    });
    const S = (m, p) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); return new Promise((r) => waiters.set(i, r)); };
    const EV = async (expr) => {
      const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error('页面里抛异常: ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await S('Page.enable'); await S('Runtime.enable');
    /* ---- 等页面与样式都就绪 (2026-12-10) ----
       样式表抽出到 public/app.css 之后, 首屏多一次网络请求. 原来固定的 sleep(3000)
       不再可靠: 有些断言量到的是"CSS 还没生效"的中间态 (实测背景图取到 "auto",
       .mini 尺寸取到 "345x0" -- 那些都是无样式时的默认值).
       这里不猜时间, 直接问到"样式真的生效了"为止. 判据用两个都必须为真的信号:
         1) document.readyState === 'complete'
         2) 有一条只有 app.css 才提供的规则真的算出来了
            (取 .thumb 的 background-size: 抽出去的样式里它被设成 contain;
             样式没生效时 computed 是 "auto")
       超时就抛, 不静默放行 -- 那样断言又会量到中间态. */
    const waitStyled = async (label) => {
      const deadline = Date.now() + 15000;
      let last = null;
      while (Date.now() < deadline) {
        try {
          /* 判据用浏览器自己的状态, 不猜具体规则:
               1) readyState === 'complete'
               2) document.styleSheets 里有一条外链样式表的 cssRules 已可读
                  (同源才读得到; 读得到说明 CSS 已解析完成, 不只是"下载完")
             !!! 不能用"某条规则算出来的值"当判据: 第一版拿 .thumb 的 background-size,
               结果桌面档那元素本来就不存在 (桌面用 <img>), 取到 "auto" 永远不满足. */
          const probe = await EV(`(function(){
            var sheets = document.styleSheets, ext = 0, rules = 0;
            for (var i = 0; i < sheets.length; i++) {
              var ss = sheets[i];
              if (!ss.href) continue;
              try {
                if (ss.cssRules && ss.cssRules.length) { ext++; rules += ss.cssRules.length; }
              } catch (e) { /* 跨源读不到, 不算 */ }
            }
            return JSON.stringify({
              rs: document.readyState,
              main: !!document.getElementById('main'),
              ext: ext,
              rules: rules
            });
          })()`);
          const o = JSON.parse(probe || '{}');
          last = o;
          if (o.rs === 'complete' && o.main && o.ext >= 1 && o.rules > 100) return o;
        } catch (_) { /* 还没加载好 */ }
        await sleep(200);
      }
      throw new Error('页面样式未就绪(' + label + '): ' + JSON.stringify(last));
    };
    return await fn({ S, EV, waitStyled });
  } finally {
    try { chr.kill(); } catch (_) { /* 已经退了 */ }
    await sleep(300);
    fs.rmSync(ud, { recursive: true, force: true });
    fs.closeSync(logFd);
  }
}

/* ----------------------------- 页面里跑的探针(手机档 / 桌面档共用) -----------------------------
   只有一个 snap(), 量的是"当前版式(网格 or 列表)的 DOM 结构快照": 卡片与行数量 / 缩略图节点数 /
   每个缩略图里挂了几个 img/video/audio / 子节点结构 / 背景图; 另有 totalMedia 是跨版式总账.
   调两次得到两份: gridSnap = 网格版式那一份, listSnap = 切到列表版式再量一份.
   ★ 以前这里写着"分成两个函数, 另一个叫 treeSnap" -- 那个函数从来没写出来过, 照名字搜会搜不到. */
const PROBE = `(function(){
  var main = document.getElementById('main');
  var kids = function (el) { return [].slice.call(el.children).map(function (c) { return (c.tagName + '.' + (c.className || '')).replace(/\\.$/, ''); }); };
  var bg = function (el) { var s = getComputedStyle(el); return { size: s.backgroundSize, url: s.backgroundImage }; };
  var mediaOf = function (root) { return root.querySelectorAll('img,video,audio').length; };
  var snap = function () {
    var th = [].slice.call(main.querySelectorAll('.thumb'));
    var mi = [].slice.call(main.querySelectorAll('.mini'));
    return {
      cards: main.querySelectorAll('.card').length,
      rows: main.querySelectorAll('.li').length,
      thCount: th.length, miCount: mi.length,
      thMedia: th.reduce(function (n, el) { return n + mediaOf(el); }, 0),
      miMedia: mi.reduce(function (n, el) { return n + mediaOf(el); }, 0),
      thKids: th.map(kids), miKids: mi.map(kids),
      thBg: th.map(bg), miBg: mi.map(bg),
      /* 列表封面 1:1(2026-11-01 晚定案): 宽度是 --li-mini, 高度由 aspect-ratio 推,
         所以这里量的是"渲染出来的方块"而不是某个变量 -- 变量对不上时这一条会先红. */
      miWH: mi.map(function (el) { var r = el.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }),
      // 视频那一档:手机端渲染时只该有 data-vthumb 占位 + 背景样式,绝不能有 <video class="vthumb">
      vthumb: main.querySelectorAll('.vthumb').length,
      vplaceholder: main.querySelectorAll('[data-vthumb]').length,
      vplay: main.querySelectorAll('video.vthumb').length,
      vbgFilled: [].slice.call(main.querySelectorAll('[data-vthumb]')).filter(function (el) { return /url\\(/.test(getComputedStyle(el).backgroundImage); }).length,
      vbgPending: [].slice.call(main.querySelectorAll('[data-vthumb]')).map(function (el) { return getComputedStyle(el).backgroundImage.slice(0, 60); }).join(' | '),
    };
  };
  var gridSnap = snap();
  // 切到列表版式再抓一份(手机上列表小图同样不许有媒体节点,这是用户报过的另一个入口)
  var listSnap = null;
  try { setViewMode('list', 'm'); listSnap = snap(); } catch (err) { listSnap = { err: String(err) }; }
  return {
    ua: navigator.userAgent,
    noImg: typeof THUMB_NO_IMG === 'undefined' ? 'MISSING' : THUMB_NO_IMG,
    grid: gridSnap,
    list: listSnap,
    // 整个 #main 里的媒体节点总数(跨版式总账;桌面档必须 >0,手机档必须 =0)
    totalMedia: mediaOf(main),
    totalCards: main.querySelectorAll('.card').length,
    totalRows: main.querySelectorAll('.li').length,
  };
})()`;

/* ------------------- 字幕菜单探针:外挂/内嵌分节 + 两类点击真的接上了 -------------------
   ⚠ 这里**不**打开灯箱去播视频:桩服务给不出能解码的媒体, <video> 一报错 finalFail 就把
     #vStage 整个换掉, 里面没有 <video> 可挂 track 了(量到的会是"功能不存在", 假阴性).
     所以直接把状态摆好(viewer.list / viewer.open / applySubsInfo), 再走真实的那两个入口. */
const SUB_PROBE = `(function(){
  var out = {};
  var stage = document.getElementById('vStage');
  stage.innerHTML = '<video></video>';
  viewer.list = [
    { rel: '外挂片.mp4', name: '外挂片.mp4', kind: 'video', dir: false },
    { rel: '片段.mp4', name: '片段.mp4', kind: 'video', dir: false },
  ];
  viewer.open = true;
  // ① 纯外挂字幕的视频(subCount = 0):字幕按钮必须露出来
  viewer.i = 0;
  applySubsInfo({ subCount: 0, subs: [],
                  extSubs: [{ name: '外挂片.zh.srt', lang: 'zh', kind: 'srt', size: 12, mtimeMs: 34 }],
                  extSubsOther: [
                    { name: '外挂片.sup', kind: 'sup', why: 'image' },
                    // 剪不动前缀的长名: 尾巴(.sup)必须一直看得见(见 subNameSpans)
                    { name: '外挂片.2023.BluRay.1080p.x265.10bit.CHT.sup', kind: 'sup', why: 'image' },
                  ] });
  out.extOnlyBtnHidden = document.getElementById('vSub').hidden;
  // 纯外挂字幕(没有音轨清单): 按钮正面必须还是"字幕" -- 2026-10-18 起正面按"有什么写什么"
  // 算(见 applySubsInfo), 这条守住"只有字幕时别被写成音轨/字幕-音轨".
  out.faceExtOnly = (function () {
    var f = document.querySelector('#vSub .ov-open-full');
    return f ? String(f.textContent || '') : '';
  })();
  out.btnTitle = document.getElementById('vSub').title;
  renderSubMenu();
  var menu = document.getElementById('vSubMenu');
  out.heads = [].slice.call(menu.querySelectorAll('.vhead')).map(function (h) { return h.textContent; });
  // 菜单的子元素顺序(分节线记成 '|'): 钉"只有外挂时不许在顶上挂一条孤立的线"
  out.seq = [].slice.call(menu.children).map(function (el) {
    if (el.classList.contains('vsep')) return '|';
    if (el.classList.contains('vhead')) return '#' + el.textContent;
    return (el.querySelector('.vtxt') || {}).textContent || '';
  });
  out.exts = [].slice.call(menu.querySelectorAll('[data-extsub]')).map(function (b) { return b.dataset.extsub; });
  out.subs = [].slice.call(menu.querySelectorAll('[data-sub]')).map(function (b) { return b.dataset.sub; });
  // ①b 挂不上的那些(.sup):2026-10-19 起并进"外挂字幕"同一节, 带"不支持"badge,
  //    **不是** disabled(点得动才有地方说原因),也不带任何"能选"的 data-*
  var un = [].slice.call(menu.querySelectorAll('[data-unsup]'));
  out.unsupNames = un.map(function (b) { return (b.querySelector('.vtxt') || {}).textContent || ''; });
  out.unsupBadge = un.length > 0 && un.every(function (b) {
    return /不支持/.test((b.querySelector('.vbadge') || {}).textContent || '');
  });
  out.unsupDisabled = un.some(function (b) { return b.disabled === true; });
  out.unsupInert = un.every(function (b) {
    return !b.hasAttribute('data-sub') && !b.hasAttribute('data-extsub') && !b.hasAttribute('data-audio');
  });
  // 长名那一行必须拆成两段: 头那段自己省略, 扩展名(.sup)永远可见
  var lng = un[1];
  out.longHead = lng ? (lng.querySelector('.vh') || {}).textContent || '' : '';
  out.longTail = lng ? (lng.querySelector('.vt') || {}).textContent || '' : '';
  out.longFull = lng ? (lng.querySelector('.vtxt') || {}).textContent || '' : '';
  // 流标题只用来判简繁(2026-10-19 B3): 纯函数 6 个用例
  out.zhHint = {
    hans: zhHintFromTitle('简体中文'), hant: zhHintFromTitle('繁體中文'),
    both: zhHintFromTitle('繁简双语'), chs: zhHintFromTitle('CHS&ENG'),
    none: zhHintFromTitle(''), other: zhHintFromTitle('国语'),
  };
  // 那两段长说明必须**已经删掉**(Subtitle Edit / 图片字幕 / "不支持的字幕"这一节都不该再有)
  out.explainHeads = out.heads.filter(function (h) {
    return /Subtitle Edit|位图|图片字幕|不支持的字幕/.test(h);
  });
  // ①c 点它: 弹一句原因(4 秒), 菜单**不关**(要能连着点几条看).
  //    ⚠ 先把菜单摆成"打开"的样子: 探针里是直接调 renderSubMenu, 没走点按钮那条路,
  //    默认 hidden=true -- 不打开的话"点完还开着吗"量的永远是"本来就是关的".
  menu.hidden = false;
  if (un[0]) un[0].click();
  var toast = document.getElementById('vToast');
  out.unsupToast = toast ? toast.textContent : '';
  out.unsupToastShown = !!(toast && toast.classList.contains('show'));
  out.menuAfterUnsup = menu.hidden;
  // ② 点外挂那一条 -> loadExtSubtitle(/api/subtitle/ext -> /ext/file -> 挂 <track>)
  var b = menu.querySelector('[data-extsub]');
  out.clicked = !!b;
  if (b) b.click();   // 菜单项 2026-10-18 起是 click 激活(pointerdown 会在手指按下就选中, 手机上滚不动)
  out.menuClosed = menu.hidden;
  return out;
})()`;

const SUB_PROBE2 = `(function(){
  var out = {};
  out.tracks = document.querySelectorAll('#vStage video track').length;
  var t = document.querySelector('#vStage video track');
  out.trackSrc = t ? String(t.src).slice(0, 5) : '';
  out.current = (subInfo && subInfo.current !== undefined) ? subInfo.current : null;
  out.subActive = subActive;
  // ③ 内嵌 + 外挂同时在的视频:两节都要有
  viewer.i = 1;
  applySubsInfo({ subCount: 2, subs: [{ index: 0, codec: 'subrip', image: false, lang: 'zh' },
                                      { index: 1, codec: 'hdmv_pgs_subtitle', image: true, lang: 'zh', title: '繁體中文' }],
                  extSubs: [{ name: '片段.zh.srt', lang: 'zh', kind: 'srt', size: 99, mtimeMs: 100 }],
                  audios: [{ index: 0, codec: 'aac', channels: 2, channel_layout: 'stereo', lang: 'zh', def: false },
                           { index: 1, codec: 'ac-3', channels: 6, channel_layout: '5.1', lang: 'eng', title: '国语', def: true, bitRate: 640000 }] });
  renderSubMenu();
  var menu = document.getElementById('vSubMenu');
  out.heads2 = [].slice.call(menu.querySelectorAll('.vhead')).map(function (h) { return h.textContent; });
  // 三块结构(2026-10-19): 内置音轨+内置字幕 | 外挂字幕 | 关闭字幕+延迟, 分节线正好在两个边界上
  out.seq2 = [].slice.call(menu.children).map(function (el) {
    if (el.classList.contains('vsep')) return '|';
    if (el.classList.contains('vhead')) return '#' + el.textContent;
    return (el.querySelector('.vtxt') || {}).textContent || '';
  });
  out.subs2 = [].slice.call(menu.querySelectorAll('[data-sub]')).map(function (b) { return b.dataset.sub; });
  out.exts2 = [].slice.call(menu.querySelectorAll('[data-extsub]')).map(function (b) { return b.dataset.extsub; });
  out.img = menu.querySelectorAll('[data-img]').length;
  // 2026-10-19: 内嵌行写 [N] 语言 - 编码; 位图轨带"不支持"badge, 但仍然是 data-sub(点了弹原因)
  out.subRows = [].slice.call(menu.querySelectorAll('[data-sub]:not([data-img])')).filter(function (b) {
    return Number(b.dataset.sub) >= 0;            // "关闭字幕"是 data-sub="-1", 不算一条轨
  }).map(function (b) {
    return (b.querySelector('.vtxt') || {}).textContent || '';
  });
  (function () {
    var ib = menu.querySelector('[data-img]');
    out.imgRow = ib ? {
      t: (ib.querySelector('.vtxt') || {}).textContent || '',
      badge: /不支持/.test((ib.querySelector('.vbadge') || {}).textContent || ''),
      title: ib.getAttribute('title') || '',
    } : null;
  })();
  // 末尾那段 PGS 说明已经删掉: .vhead 里不该再出现 PGS/位图 这类解释
  out.explainHeads2 = out.heads2.filter(function (h) { return /PGS|位图|Subtitle Edit/.test(h); });
  // ④ 点内嵌第 1 条 -> loadSubtitle(/api/subtitle -> /api/subtitle/file)
  var b = menu.querySelector('[data-sub="0"]');
  out.clickedInner = !!b;
  if (b) b.click();   // 菜单项 2026-10-18 起是 click 激活(pointerdown 会在手指按下就选中, 手机上滚不动)
  return out;
})()`;

/* 第三趟:字幕延迟 / 位置 / 字号 -- 直接驱动真实的 cue(它们由桩服务的 VTT 加载出来),
   所以下面每一条都是"用户点一下到底有没有效果",而不是读源码猜. */
const SUB_PROBE3 = `(function(){
  var out = {};
  var el = document.querySelector('#vStage video track');
  out.hasTrack = !!el;
  var cues = (el && el.track) ? el.track.cues : null;
  out.cueCount = cues ? cues.length : -1;
  if (!cues || !cues.length) return out;
  var cue = cues[0];
  /* ① 位置 (T-20261227-01): selftest 跑在 ?player=native 原生回退模式; 按 S7 位置行隐藏, 位置控制器不生效,
     p 不被改写. 位置步进单测在 test/playercontrols.mjs, 浏览器行为在 test/subtitlepos.mjs (自建模式). */
  out.nativeHidden = document.querySelectorAll('#vSubMenu [data-subnudge]').length === 0;
  var beforeP = subPos;
  nudgeSubLine(1);
  out.nativeNudgeNoop = subPos === beforeP;
  out.base = { p: subPos, line: cue.line };
  // ② 延迟:按基线绝对重算 -> 连着改不会叠加
  out.baseStart = cue.startTime;
  setSubOffset(2.5);
  out.afterPlus = cue.startTime;
  setSubOffset(-1);
  out.afterMinus = cue.startTime;
  setSubOffset(0);
  out.afterReset = cue.startTime;
  // ③ 字幕大小 (T-20261227-01): 50%-300% 整数百分比, 每档 10%, 默认 100; --cue-font-size 写 x%
  resetSubFont();
  out.fontBase = { x: subFontSize, css: getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim() };
  stepSubFont(1); stepSubFont(1); stepSubFont(1);
  out.fontPlus3 = subFontSize;
  stepSubFont(-1);
  out.fontMinus1 = subFontSize;
  resetSubFont();
  out.fontReset = subFontSize;
  setSubFont(300);
  out.fontMax = { x: subFontSize, css: getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim() };
  setSubFont(50);
  out.fontMin = { x: subFontSize, css: getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim() };
  setSubFont('bogus');
  out.fontBogus = subFontSize;
  setSubFont(150);
  out.font150 = { x: subFontSize, css: getComputedStyle(document.getElementById('viewer')).getPropertyValue('--cue-font-size').trim() };
  resetSubFont();
  /* ④ 灯箱字幕菜单(原生回退: 位置行隐藏, 大小行显示 [- ↺ +]);
        列表页那两份菜单里**一条都不许剩** -- 整节搬走了, 剩一条就是两处走两套状态. */
  renderSubMenu();
  syncSetMenu();
  var menus = [document.getElementById('setMenu'), document.getElementById('moreMenu')].filter(Boolean);
  out.menuCount = menus.length;
  out.staleInListMenus = menus.map(function (m) {
    return m.querySelectorAll('[data-subl],[data-subf],[data-subnudge]').length;
  });
  var sm = document.getElementById('vSubMenu');
  out.nudgeItems = sm.querySelectorAll('[data-subnudge]').length;
  out.subfItems = sm.querySelectorAll('[data-subf]').length;
  out.nudgeLabels = [].slice.call(sm.querySelectorAll('[data-subnudge]'))
    .map(function (b) { return b.textContent.trim(); });
  out.fontLabels = [].slice.call(sm.querySelectorAll('[data-subf]'))
    .map(function (b) { return b.textContent.trim(); });
  out.nativePosRows = sm.querySelectorAll('[data-subnudge]').length;
  out.nativePosHeads = [].slice.call(sm.querySelectorAll('.vhead')).filter(function (x) { return /字幕位置/.test(x.textContent); }).length;
  out.fontResetPressed = sm.querySelector('[data-subf="reset"]').getAttribute('aria-pressed');
  out.fontHead = (function () {
    var h = [].slice.call(sm.querySelectorAll('.vhead')).filter(function (x) { return /字幕大小/.test(x.textContent); })[0];
    return h ? h.textContent.replace(/\s+/g, ' ').trim() : null;
  })();
  // ⑤ 原生回退无位置按钮可点(S7); 位置行应完全不存在
  out.clickedUp = sm.querySelector('[data-subnudge="1"]') !== null;
  out.afterClickUp = subPos;
  // ⑥ 点菜单里的 + / - / ↺:真的走 stepSubFont / resetSubFont
  var plusBtn = sm.querySelector('[data-subf="inc"]');
  out.clickedPlus = !!plusBtn;
  if (plusBtn) plusBtn.click();
  out.afterClickPlus = subFontSize;
  out.fontHeadPlus = (function () { var e = sm.querySelector('[data-fonttxt]'); return e ? e.textContent : null; })();
  var minusBtn = sm.querySelector('[data-subf="dec"]');
  if (minusBtn) minusBtn.click();
  out.afterClickMinus = subFontSize;
  var fResetBtn = sm.querySelector('[data-subf="reset"]');
  if (fResetBtn) fResetBtn.click();
  out.afterClickFontReset = subFontSize;
  // 收尾:位置不动 / 延迟 0 / 字幕大小 100%
  setSubOffset(0);
  resetSubFont();
  return out;
})()`;

/* 第四/五趟:音轨菜单 + 切音轨(重建 -> 带上 audio=1 重问 -> 字幕跟着重挂).
   ⚠ 桩服务的 /api/play 故意不响应,<video> 会一直停在"加载中",所以 #vStage 不会被 finalFail 换掉. */
const SUB_PROBE4 = `(function(){
  var out = {};
  if (!subInfo) { out.noInfo = true; return out; }
  renderSubMenu();
  var menu = document.getElementById('vSubMenu');
  out.heads = [].slice.call(menu.querySelectorAll('.vhead')).map(function (h) { return h.textContent; });
  out.items = [].slice.call(menu.querySelectorAll('[data-audio]')).map(function (b) {
    return { i: b.dataset.audio, checked: b.getAttribute('aria-checked'), txt: b.textContent.trim(), aria: b.getAttribute('aria-label') };
  });
  var face = document.querySelector('#vSub .ov-open-full');
  out.btnFace = face ? face.textContent : '';
  // 窄屏那份(.ov-open-short, ≤560px 才显示)也要一起验: 只改其中一份 = 手机上还是旧词
  var faceS = document.querySelector('#vSub .ov-open-short');
  out.btnFaceShort = faceS ? faceS.textContent : '';
  // 外挂字幕那一行(2026-10-18): 显示的是**剪掉和视频同名前缀**的尾巴, 完整名在 title 上
  var ex = menu.querySelector('[data-extsub]');
  out.extRow = ex ? {
    t: (ex.querySelector('.vtxt') || {}).textContent || '',
    title: ex.getAttribute('title') || '',
  } : null;
  out.btnTitle = document.getElementById('vSub').title;
  out.beforeIdx = vAudioIdx;
  out.subBefore = subActive;
  var b = menu.querySelector('[data-audio="1"]');
  out.clicked = !!b;
  if (b) b.click();   // 菜单项 2026-10-18 起是 click 激活(pointerdown 会在手指按下就选中, 手机上滚不动)
  out.menuClosed = menu.hidden;
  return out;
})()`;

const SUB_PROBE5 = `JSON.stringify({
  idx: vAudioIdx,
  subActive: subActive,
  tracks: document.querySelectorAll('#vStage video track').length,
  current: (subInfo && subInfo.current !== undefined) ? subInfo.current : null,
  resume: vResume ? { time: vResume.time, sub: vResume.sub } : null,
})`;

/* 第五趟半(2026-10-18, 用户报的): 翻页之后字幕菜单**越来越扁**.
   做法: 长内容摆一次 -> 换成矮内容摆一次 -> 再换回长内容摆第三次.
   第三次必须回到第一次的高度 -- 修复前 placeMenu 拿"上一次 max-height 夹过"的
   offsetHeight 再夹一次, 于是上限只降不升(棘轮), 第三页开始内容溢出面板. */
const MENU_PROBE = `(function(){
  var el = document.getElementById('vSubMenu');
  var btn = document.getElementById('vSub');
  if (!el || !btn) return { missing: true };
  var out = {};
  // 这一趟的灯箱是**没真打开**的(viewer.open = true 但 #viewer 没有 .show), 所以先给它布局,
  // 否则 offsetHeight 全是 0, 量出来的高度没有意义(#vSubMenu 挂在灯箱里面).
  var vw = document.getElementById('viewer');
  var wasShown = !!(vw && vw.classList.contains('show'));
  if (vw && !wasShown) vw.classList.add('show');
  renderSubMenu();
  el.hidden = false; placeMenu(el, btn);
  out.h1 = el.style.maxHeight;
  out.contentH1 = el.scrollHeight;
  out.dbg = { btnH: btn.offsetHeight, menuH: el.offsetHeight, kids: el.children.length };
  var keep = el.innerHTML;
  el.innerHTML = '<div class="vhead">短</div>';
  placeMenu(el, btn);
  out.h2 = el.style.maxHeight;
  el.innerHTML = keep;
  placeMenu(el, btn);
  out.h3 = el.style.maxHeight;
  out.contentH3 = el.scrollHeight;
  out.overflow = el.scrollHeight > el.clientHeight + 2;
  el.hidden = true;
  if (vw && !wasShown) vw.classList.remove('show');
  return out;
})()`;

/* 第五趟半之二(2026-10-18): 菜单比视口高时必须能滚, 而且要滚得对.
   四件事: ① 封顶(180px)之后 overflow:auto + 真能滚; ② 重建菜单(点一次字幕延迟就是这个效果)
   不许把滚动位置打回顶部; ③ 滚轮落在菜单里不许翻页; ④ 方向键能翻项,Esc 只关菜单不关灯箱.
   ⚠ 灯箱这一趟只是 viewer.open = true, 没有 .show -> 先临时给布局(否则全量到 0, 假绿). */
const MENU_PROBE2 = `(function(){
  var out = {};
  var el = document.getElementById('vSubMenu');
  var btn = document.getElementById('vSub');
  var vw = document.getElementById('viewer');
  if (!el || !btn || !vw) return { missing: true };
  var SEL = '[data-sub],[data-extsub],[data-audio],[data-subdelay]';
  var wasShown = vw.classList.contains('show');
  if (!wasShown) vw.classList.add('show');
  renderSubMenu();
  el.hidden = false;
  /* ①a 行高不许被"压扁"顶替滚动: .vmenu 是 flex 列, 默认 flex-shrink:1 -- 一旦有 max-height,
     子项会先自己缩到文字高度(32/38 -> ~25), 于是**没有滚动条, 只是每行变矮**(真机截图就是这样,
     2026-10-18 用户报的"行全缩在一起"). 做法: 不封顶量一次行高, 再用"只矮 30px"的极限情况再量一次. */
  el.style.maxHeight = '';
  var rowEl = el.querySelector('[data-sub]') || el.querySelector(SEL);
  out.rowH0 = rowEl ? Math.round(rowEl.getBoundingClientRect().height) : 0;
  // 分段控件(2026-10-19): 三格并一行, 总高必须**和一个普通行一样**(不然菜单节奏就乱了)
  var seg = el.querySelector('.vseg');
  out.segN = seg ? seg.querySelectorAll('[data-subdelay]').length : 0;
  out.segH = seg ? Math.round(seg.getBoundingClientRect().height) : 0;
  out.segW = seg ? Math.round(seg.getBoundingClientRect().width) : 0;
  (function () {
    if (!seg) return;
    /* 2026-11-18: 180 档双文案降级已移除, 三格恒为全称单文本节点, 不再有 .seg-full/.seg-short.
       标签直接读按钮文本; 全称显示/图标显示两个字段随之删除(对应断言同步改). */
    out.segLabels = [].slice.call(seg.querySelectorAll('[data-subdelay]')).map(function (b) { return b.textContent.trim(); });
    out.segAria = [].slice.call(seg.querySelectorAll('[data-subdelay]')).map(function (b) { return b.getAttribute('aria-label') || ''; });
    out.segTitle = [].slice.call(seg.querySelectorAll('[data-subdelay]')).map(function (b) { return b.getAttribute('title') || ''; });
  })();
  /* 2026-10-20 新增的两行(位置步进 / 字号三选一). 量的是截图之外看不出来的事.
     ⚠ 2026-10-21 定案把"选中格要有面"整条**反过来**了: 格子里不再有任何视觉, 当前值由
       标题读数报("字幕字号 中号"). 所以这里量的东西也跟着换:
         ① 字号格里那条 2px 强调色竖条**必须**被压掉(left:0 会压在格间分隔线上);
         ② 选中格**不许**有底色面(bg 透明);
         ③ 选中格的字色 / 字重必须**回到和邻居一样**(全局那条
            .vmenu button[aria-checked="true"] 的 color:--fg / font-weight:600 若没被中和,
            当前档那一格会比邻居更亮更粗 -- 那就是"格内有视觉"的残留);
         ④ 这两行和延迟那行**同宽同高** -- 分段控件在面板里必须是一条视觉尺寸.
     所以要多采一份**邻居格**的 color/weight 来对比, 不然"没变粗"这件事无法判定.
     ⚠ 这段整体在模板字符串里(见 MENU_PROBE2), 注释里**不许出现反引号**, 否则会提前结束模板. */
  var fseg = el.querySelector('[aria-label="字幕大小"]');
  var fchk = fseg ? fseg.querySelector('[data-subf="inc"]') : null;
  var fpeer = fseg ? fseg.querySelector('[data-subf="dec"]') : null;
  out.fontSeg = (fseg && fchk) ? {
    n: fseg.querySelectorAll('[data-subf]').length,
    w: Math.round(fseg.getBoundingClientRect().width),
    h: Math.round(fseg.getBoundingClientRect().height),
    cell: Math.round(fchk.getBoundingClientRect().width),
    bar: getComputedStyle(fchk, '::before').display,
    barContent: getComputedStyle(fchk, '::before').content,
    barW: getComputedStyle(fchk, '::before').width,
    bg: getComputedStyle(fchk).backgroundColor,
    fg: getComputedStyle(fchk).color,
    fw: getComputedStyle(fchk).fontWeight,
    peerFg: fpeer ? getComputedStyle(fpeer).color : '',
    peerFw: fpeer ? getComputedStyle(fpeer).fontWeight : '',
  } : null;
  var lseg = el.querySelector('[aria-label="字幕位置"]');
  out.lineSeg = lseg ? {
    n: lseg.querySelectorAll('[data-subnudge]').length,
    w: Math.round(lseg.getBoundingClientRect().width),
    h: Math.round(lseg.getBoundingClientRect().height),
    pressedBg: getComputedStyle(lseg.querySelector('[data-subnudge="reset"]')).backgroundColor,
  } : null;
  el.style.maxHeight = Math.max(120, el.scrollHeight - 30) + 'px';
  out.rowH1 = rowEl ? Math.round(rowEl.getBoundingClientRect().height) : 0;
  out.canScrollMild = el.scrollHeight > el.clientHeight + 2;
  el.style.maxHeight = '180px';          // 故意压矮: 模拟"手机 614 高度 / 十几条音轨"
  el.scrollTop = 0;
  out.canScroll = el.scrollHeight > el.clientHeight + 2;
  out.scrollStyle = getComputedStyle(el).overflowY;
  el.scrollTop = 40;
  out.scrolledTo = el.scrollTop;
  // ② 重建一次菜单(延迟按钮走的就是这条路), 滚动位置必须保住
  renderSubMenu();
  out.afterRender = el.scrollTop;
  // ③ 滚轮落在菜单里: 不许翻页
  var before = viewer.i;
  var item = el.querySelector('[data-subdelay]') || el.querySelector(SEL);
  if (item) item.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
  out.idxBefore = before;
  out.idxAfter = viewer.i;
  // ④ 渐隐: 滚在中间时上下沿都该挂
  el.scrollTop = 40;
  el.dispatchEvent(new Event('scroll'));
  out.fadeT = el.classList.contains('ov-t');
  out.fadeB = el.classList.contains('ov-b');
  // ⑤ 键盘: 聚焦第一项 -> ArrowDown 应该走到第二项; Esc 只关菜单
  var items = [].slice.call(el.querySelectorAll(SEL)).filter(function (b) { return !b.disabled; });
  out.itemCount = items.length;
  if (items[0]) items[0].focus();
  out.focus0 = document.activeElement === items[0];
  if (items[0]) items[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  out.focus1 = document.activeElement === items[1];
  var cur = document.activeElement;
  if (cur) cur.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  out.menuClosed = el.hidden;
  out.viewerStillOpen = !!viewer.open;
  /* ⑥ 宽度: 贴内容, 260 封顶(2026-10-18 用户报"面板这么宽的吗, 右边空一半").
     以前写死 260 -- 一行是完整文件名的年代需要, 现在外挂字幕只剩 01.srt 这种尾巴.
     量两把: 一行短字 -> 应该明显窄于 260; 一行 200 个字 -> 应该被 max-width 截在 260 附近. */
  el.style.maxHeight = '';
  el.hidden = false;                     // ⚠ 上一步 Esc 把菜单关了, 隐藏元素 offsetWidth 是 0
  var keepHtml = el.innerHTML;
  el.innerHTML = '<button type="button"><span class="vtxt">短</span></button>';
  out.wShort = el.offsetWidth;
  el.innerHTML = '<button type="button"><span class="vtxt">' + ('x'.repeat(200)) + '</span></button>';
  out.wLong = el.offsetWidth;
  el.innerHTML = keepHtml;
  renderSubMenu();
  // 收尾: 还原(别把 max-height / hidden 留给后面的探针)
  el.style.maxHeight = '';
  el.hidden = true;
  el.classList.remove('ov-t', 'ov-b');
  el.scrollTop = 0;
  if (vw && !wasShown) vw.classList.remove('show');
  return out;
})()`;

/* 第五趟半之三(2026-10-18 移动端报的): 菜单项**按下就选中** -> 手机上"按住往下拖想滚"变成了选中.
   改法是 activation 从 pointerdown 换成 click(和另外五份菜单一致). 这里钉三件事:
   ① 派发 pointerdown **什么都不该发生**(菜单还开着, 字幕延迟没变);
   ② 再派发 click 才生效;
   ③ 点面板外面关菜单(灯箱不关), 以及点那颗按钮时"按下不许先关"(否则 click 会把它又打开). */
const MENU_PROBE3 = `(function(){
  var out = {};
  var el = document.getElementById('vSubMenu');
  var btn = document.getElementById('vSub');
  var vw = document.getElementById('viewer');
  if (!el || !btn || !vw) return { missing: true };
  var wasShown = vw.classList.contains('show');
  if (!wasShown) vw.classList.add('show');
  renderSubMenu();
  el.hidden = false;
  // 用"字幕延迟"那一项来试: 它**不关菜单**, 于是"按下了没生效"和"点了才生效"一眼能分开
  var d = el.querySelector('[data-subdelay="-0.5"]') || el.querySelector('[data-subdelay]');
  out.delta = d ? Number(d.dataset.subdelay) : 0;
  out.before = subOffset;
  if (d) d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  out.afterDown = { offset: subOffset, open: !el.hidden };
  if (d) d.click();
  out.afterClick = { offset: subOffset, open: !el.hidden };
  if (d) {                                   // 还原延迟, 别把状态留给后面的探针
    var back = el.querySelector('[data-subdelay="' + (out.delta > 0 ? '-' : '') + Math.abs(out.delta) + '"]');
    if (back && back !== d) back.click();
  }
  // ② 点面板外面: 菜单关, 灯箱还在
  el.hidden = false;
  vw.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  out.closedByOutside = el.hidden;
  out.viewerStillOpen = !!viewer.open;
  // ③ 点那颗按钮: 按下**不该**关(否则随后的 click 会把它重新打开, 看着像点了没反应), 抬手才关
  el.hidden = false;
  btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  out.keptOnBtnDown = !el.hidden;
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  out.closedByBtn = el.hidden;
  el.hidden = true;
  if (vw && !wasShown) vw.classList.remove('show');
  return out;
})()`;

/* 灯箱字幕菜单三项控件尺寸 (T-20261225-01): 仅字幕最小宽度, 手机 44px, 标题底部 4px.
   一次量两种状态: 仅字幕(53 条短外挂名, 无音轨) 与 字幕/音轨(长音轨行撑宽).
   探针自己临时给 #viewer 加 show, 菜单去 hidden, 量完恢复; 不改页面持久状态. */
const SUB_SIZE_PROBE = `(function(){
  var out = {};
  var el = document.getElementById('vSubMenu');
  var btn = document.getElementById('vSub');
  var vw = document.getElementById('viewer');
  if (!el || !btn || !vw) return { missing: true };
  var wasShown = vw.classList.contains('show');
  if (!wasShown) vw.classList.add('show');
  var ext = [];
  for (var i = 22; i <= 53; i++) ext.push({ name: i + '.srt', lang: 'zh', kind: 'srt', size: 12, mtimeMs: 34 });
  function w(x) { return Math.round(x.getBoundingClientRect().width * 10) / 10; }
  function h(x) { return Math.round(x.getBoundingClientRect().height * 10) / 10; }
  function measure() {
    el.hidden = false;
    el.style.maxHeight = '';
    placeMenu(el, btn);
    var segs = [].slice.call(el.querySelectorAll('.vseg'));
    var row = el.querySelector('[data-extsub]') || el.querySelector('[data-audio]') || el.querySelector('[data-sub]');
    var heads = [].slice.call(el.querySelectorAll('.vhead'));
    var head = heads.filter(function (x) { return /字幕延迟/.test(x.textContent || ''); })[0] || heads[0];
    var vv = head ? head.querySelector('.vv') : null;
    var ecs = getComputedStyle(el);
    var borderV = (parseFloat(ecs.borderTopWidth) || 0) + (parseFloat(ecs.borderBottomWidth) || 0);
    return {
      vw: innerWidth,
      menuW: w(el),
      menuH: h(el),
      clientW: el.clientWidth,
      scrollW: el.scrollWidth,
      overflowX: el.scrollWidth > el.clientWidth + 1,
      hScroll: Math.round((el.offsetHeight - el.clientHeight - borderV) * 10) / 10,
      overflowXStyle: ecs.overflowX,
      scrollH: el.scrollHeight,
      clientH: el.clientHeight,
      canScroll: el.scrollHeight > el.clientHeight + 2,
      rowH: row ? h(row) : 0,
      segN: segs.length,
      segs: segs.map(function (s) {
        return {
          w: w(s), h: h(s),
          cells: [].slice.call(s.children).map(function (b) {
            var cs = getComputedStyle(b);
            return {
              w: w(b), h: h(b), text: (b.textContent || '').trim(),
              padL: cs.paddingLeft, padR: cs.paddingRight, font: cs.fontSize,
              clipped: b.scrollWidth > b.clientWidth + 1,
              clientW: b.clientWidth, scrollW: b.scrollWidth,
            };
          }),
        };
      }),
      headPadTop: head ? getComputedStyle(head).paddingTop : '',
      headPadBottom: head ? getComputedStyle(head).paddingBottom : '',
      headPadLeft: head ? getComputedStyle(head).paddingLeft : '',
      headFont: head ? getComputedStyle(head).fontSize : '',
      vvMarginLeft: vv ? getComputedStyle(vv).marginLeft : '',
    };
  }
  // A: 仅字幕(53 条短外挂名), 无音轨
  applySubsInfo({ subCount: 0, subs: [], extSubs: ext, extSubsOther: [] });
  renderSubMenu();
  out.only = measure();
  // B: 字幕/音轨(长音轨行撑宽), 与 SUB_PROBE2 同一组数据
  applySubsInfo({ subCount: 2, subs: [{ index: 0, codec: 'subrip', image: false, lang: 'zh' },
                                      { index: 1, codec: 'hdmv_pgs_subtitle', image: true, lang: 'zh', title: '繁體中文' }],
                  extSubs: [{ name: '片段.zh.srt', lang: 'zh', kind: 'srt', size: 99, mtimeMs: 100 }],
                  audios: [{ index: 0, codec: 'aac', channels: 2, channel_layout: 'stereo', lang: 'zh', def: false },
                           { index: 1, codec: 'ac-3', channels: 6, channel_layout: '5.1', lang: 'eng', title: '国语', def: true, bitRate: 640000 }] });
  renderSubMenu();
  out.mixed = measure();
  // C: 其它菜单对照(手机段 #moreMenu 仍应为 38px)
  var more = document.getElementById('moreMenu');
  if (more) {
    var wasHidden = more.hidden;
    more.hidden = false;
    var mb = more.querySelector('button');
    out.more = { rowH: mb ? h(mb) : 0 };
    more.hidden = wasHidden;
  }
  // 收尾: 还原可见性与高度, 不把临时布局留给后面的探针
  el.style.maxHeight = '';
  el.hidden = true;
  el.scrollTop = 0;
  if (vw && !wasShown) vw.classList.remove('show');
  return out;
})()`;

/* 第六趟:取消/后台按钮行 + 角标 + 状态条 + 提示条(2026-10-16 那一批).
   全是"直接在真浏览器里调真函数再看 DOM",不依赖桩服务的新接口. */
const BG_PROBE = `(async function(){
  var out = {};
  // ① A 的回归:灯箱里的"复制链接"成功提示不该带出取消按钮,也不该收走原生控制条
  var v = document.querySelector('#vStage video');
  if (v) v.controls = true;
  showViewerHint('链接已复制,粘到 VLC / PotPlayer 的"打开 URL"里');   // vOpenToast 走的就是这一句
  await new Promise(function(r){ setTimeout(r, 120); });
  var bar = document.getElementById('vConvert');
  out.barShown = !!(bar && bar.classList.contains('show'));
  out.controls = v ? v.controls : null;
  out.hintTx = (document.getElementById('vHint')||{}).textContent || '';
  out.toastTx = [].slice.call(document.querySelectorAll('#toast:not([hidden])')).map(function(t){ return t.textContent; });
  // ② 四态文案 + flex-wrap(⚠ bar 要在 setConvertBar 之后拿:它是那时候才被创建的)
  setConvertBar({ kind: 'transcode' });
  bar = document.getElementById('vConvert');
  out.tc = { cancel: (document.getElementById('vCancel')||{}).textContent, back: (document.getElementById('vBack')||{}).textContent };
  out.wrap = bar ? getComputedStyle(bar).flexWrap : '';
  setConvertBar({ kind: 'remux', background: true });
  out.rm = { cancel: (document.getElementById('vCancel')||{}).textContent, back: (document.getElementById('vBack')||{}).textContent,
             backHidden: !!(document.getElementById('vBack')||{}).hidden };
  setConvertBar(null);
  out.hiddenAfterOff = !(bar && bar.classList.contains('show'));
  // ③ 角标:有任务 -> 显示角标且 .tag 让位;任务没了 -> .tag 回来
  jobsByRel.set('x.mp4', { rel: 'x.mp4', tier: 1, pct: 45, stage: '音轨转 AAC' });
  var e1 = { rel: 'x.mp4', name: 'x.mp4', kind: 'video', size: 1024, mtime: 0, ext: 'mp4' };
  out.cardJob = cardHtml(e1, 0);
  jobsByRel.clear();
  out.cardIdle = cardHtml(e1, 0);
  // ③b ★ 回归(2026-10-16):转封装进行中, 文件夹封面**不许消失**.
  //     根因:syncJobs 以前整块重画卡片 -> 卡片 DOM 被重建, 而文件夹封面是异步问来的
  //     (coverAsked 只在换目录时清) -> 重建后不会再问第二次 -> 封面永久消失.
  //     修法:patchJobBadges() 就地补/撤角标.这里量两件事, 缺一不可:
  //       a) syncJobs 前后, 卡片/行还是**同一批 DOM 节点**(没重画);
  //       b) 文件夹那一格的封面(桌面端是 <img>, 手机端是背景图)前后一样,且不是空的.
  //     版式无关:上一趟 PROBE 把页面切成了列表视图, 所以 #vgridcards / #vlistrows 里哪个有节点就用哪个.
  var hostId = document.querySelector('#vgridcards [data-i]') ? 'vgridcards' : 'vlistrows';
  var list = state.list || [];
  var dIdx = -1;
  for (var k = 0; k < list.length; k++) { if (list[k] && list[k].dir) { dIdx = k; break; } }
  out.hasDirCard = dIdx >= 0;
  var sig = function (thumb) {
    if (!thumb) return 'noThumb';
    if (thumb.querySelector('img')) return 'img';
    if (thumb.style.backgroundImage) return 'bg';
    if (thumb.querySelector('.ico')) return 'ico';
    return 'none';
  };
  if (dIdx >= 0) {
    var nodesBefore = [].slice.call(document.querySelectorAll('#' + hostId + ' [data-i]'));
    var fThumb = document.querySelector('#' + hostId + ' [data-i="' + dIdx + '"] .thumb, #' + hostId + ' [data-i="' + dIdx + '"] .mini');
    out.coverBefore = sig(fThumb);
    out.badgesBefore = document.querySelectorAll('#' + hostId + ' .jbadge, #' + hostId + ' .jbadge-inline').length;
    var vidRel = '';
    for (var m = 0; m < list.length; m++) { if (list[m] && list[m].kind === 'video') { vidRel = list[m].rel; break; } }
    syncJobs({ jobs: vidRel ? [{ rel: vidRel, tier: 1, pct: 40, stage: '复制音轨' }] : [], queue: 0, active: 1, max: 1 });
    var nodesAfter = [].slice.call(document.querySelectorAll('#' + hostId + ' [data-i]'));
    out.cardNodesSame = nodesBefore.length > 0 && nodesBefore.length === nodesAfter.length
      && nodesBefore.every(function (n, q) { return n === nodesAfter[q]; });
    var fThumb2 = document.querySelector('#' + hostId + ' [data-i="' + dIdx + '"] .thumb, #' + hostId + ' [data-i="' + dIdx + '"] .mini');
    out.coverSameNode = fThumb === fThumb2;
    out.coverAfter = sig(fThumb2);
    out.badgesAfter = document.querySelectorAll('#' + hostId + ' .jbadge, #' + hostId + ' .jbadge-inline').length;
    out.vidRel = vidRel;
  }
  // ④ 右下角任务面板(#bgChip): 有任务才出现. T-20261228-07/08 起它由一条扁平状态条改成
  //    收起圆点 + 展开面板, 标题就是 后台任务; 任务数/进行中/排队数/类型/进度全写在面板里.
  //    这里摆一条在跑(带进度)和一条排队, 两种状态都得出现在面板文案里.
  syncJobs({ jobs: [
    { rel: 'y.mp4', tier: 2, pct: 12, stage: '视频重编码', speed: '3x', background: true },
    { rel: 'w.mp4', tier: 1, queued: true, audioIdx: 0 },
  ], queue: 1, active: 1, max: 1 });
  var chip = document.getElementById('bgChip');
  out.chipShown = !!(chip && chip.classList.contains('show'));
  out.chipTx = chip ? chip.textContent.replace(/\\s+/g, ' ').trim() : '';
  out.chipCount = (function () { var c = document.querySelector('#bgChip #bgpCount'); return c ? String(c.textContent || '') : ''; })();
  out.chipRows = document.querySelectorAll('#bgChip .bgp-row').length;
  out.chipQueued = document.querySelectorAll('#bgChip .bgp-row.queued').length;
  syncJobs({ jobs: [] });
  out.chipAfter = !!(chip && chip.classList.contains('show'));
  // ④b ★ 状态条收起(2026-10-16):服务端那边取消了, 页面最晚 2 秒内要收掉
  //     (bgchip spec 有后台任务时 1500ms 一轮, 以前是 2000/4000 才出现"取消了还挂 4 秒").
  //     先让**桩服务**说"有任务", 免得中途某一轮迟到的空响应把状态条先收掉(那样量出来的是假象);
  //     再让桩服务说"没了", 然后掐表看到底多久收起来.
  await fetch('/api/__test/playjobs?bg=1', { method: 'POST' });
  syncJobs({ jobs: [{ rel: 'y.mp4', tier: 1, pct: 20, stage: '复制音轨', background: true }], queue: 0, active: 1, max: 1 });
  var chipS = document.getElementById('bgChip');
  out.chipOnBeforeSrvCancel = !!(chipS && chipS.classList.contains('show'));
  await fetch('/api/__test/playjobs?bg=0', { method: 'POST' });
  var t0 = performance.now();
  out.chipGoneMs = -1;
  while (performance.now() - t0 < 3200) {
    await new Promise(function (r) { setTimeout(r, 100); });
    var cS = document.getElementById('bgChip');
    if (!cS || !cS.classList.contains('show')) { out.chipGoneMs = Math.round(performance.now() - t0); break; }
  }
  // ⑤ 提示条 div.toast:出现 -> 按时自己消失
  toast('测试片.mkv 已转好', 300);
  await new Promise(function(r){ setTimeout(r, 120); });
  out.toastNow = [].slice.call(document.querySelectorAll('#toast:not([hidden])')).map(function(t){ return t.textContent; });
  await new Promise(function(r){ setTimeout(r, 900); });
  out.toastLater = document.querySelectorAll('#toast:not([hidden])').length;
  // ④c ★ 自己点状态条上的"取消":**本地立刻**摘掉, 不等下一轮轮询(2026-10-16 修)
  //     -- 处理函数是 async, 但 jobsByRel.delete + renderBgChip 都在第一个 await 之前,
  //        所以 click() 返回时状态条就该没了.
  //     (放在提示条那条断言**之后**:这里会多出一条"已取消..."提示, 别把 ⑤ 的计数搅了.)
  syncJobs({ jobs: [{ rel: 'z.mp4', tier: 1, pct: 5, stage: '复制音轨', background: true }], queue: 0, active: 1, max: 1 });
  var chipC = document.getElementById('bgChip');
  out.chipBeforeSelf = !!(chipC && chipC.classList.contains('show'));
  var cbtn = document.querySelector('#bgChip .bgp-row[data-rel="z.mp4"] button[data-act="cancel"]');
  out.selfBtnFound = !!cbtn;
  if (cbtn) cbtn.click();
  /* T-20261229-05: 取消改为等待服务端确认 (stopped:true) 后再摘行, 所以这里多等一拍. */
  await new Promise(function (r) { setTimeout(r, 250); });
  out.chipAfterSelf = !!(chipC && chipC.classList.contains('show'));
  // "已取消..."那条提示在 await fetch 之后才弹(见 renderBgChip 里那个 onclick), 所以要等一拍再查;
  // 但状态条本身必须是**同一个 tick** 就没了的 -- 那一句在上面, 不等.
  await new Promise(function (r) { setTimeout(r, 250); });
  out.cancelToast = [].slice.call(document.querySelectorAll('#toast:not([hidden])')).map(function (t) { return t.textContent; })
    .some(function (s) { return /已取消/.test(s); });
  await fetch('/api/__test/playjobs?bg=0', { method: 'POST' });      // 收尾:桩服务那边不留任务
  return out;
})()`;

/* 第七趟:敌意用例(2026-10-16 那一批的加宽那一轮).
   单开一趟(新页面)的原因:这一趟要往任务表里摆"排队/多任务/已完成"这些**别的趟不该有**的状态,
   混在 BG_PROBE 里跑就会把前面那些断言的前提搅掉.
   量的事:① 多任务排队 -> 状态条报数 + 两颗角标各就各位;
          ② 排队中那条被取消 -> ≤2 秒收敛, 正在跑的那条不受牵连;
          ③ 切音轨 × 后台任务 -> 旧任务取消 + 后台标志清掉 + 本地任务表不闪断 + 有一句说明;
          ④ 取消请求打在**哪条音轨**上,来源写没写;
          ⑤ 完成提示:页面开着不补旧账 / 关着再打开补一条(长名截断保后缀)/ 不重复弹;
          ⑥ 空目录与搜索结果的回包(**不带 jobs**)不许把状态条/角标清掉. */
const ADV_PROBE = `(async function(){
  var out = {};
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var VID1 = '片段.mp4';
  var VID2 = '';
  var host = function () { return document.querySelector('#vgridcards [data-i]') ? 'vgridcards' : 'vlistrows'; };
  var chipEl = function () { return document.getElementById('bgChip'); };
  var chipTx = function () { var c = chipEl(); return c ? c.textContent.replace(/\\s+/g, ' ').trim() : ''; };
  var chipShown = function () { var c = chipEl(); return !!(c && c.classList.contains('show')); };
  var toasts = function () {
    var t = document.getElementById('toast');
    return (t && !t.hidden) ? [String(t.textContent || '')] : [];
  };
  var clearToasts = function () {
    var t = document.getElementById('toast');
    if (t) { t.hidden = true; t.textContent = ''; }
  };
  // 哪几格现在挂着"正在转"角标(按 rel 报):光数个数看不出"撤对了没有"
  var badgedRels = function () {
    var h = host(); var list = state.list || []; var res = [];
    var nodes = document.querySelectorAll('#' + h + ' [data-i]');
    for (var i = 0; i < nodes.length; i++) {
      var e = list[Number(nodes[i].dataset.i)];
      if (e && nodes[i].querySelector('.jbadge, .jbadge-inline')) res.push(e.rel);
    }
    return res;
  };
  // 桩服务那边摆好任务表, 再把这**同一份**快照喂给页面(和真服务"回包自带 jobs"一个路子)
  var setJobs = function (o) {
    return fetch('/api/__test/playjobs', { method: 'POST', body: JSON.stringify(o) })
      .then(function () { syncJobs(o); });
  };

  // 进 dir=adv:桩服务只在这一档多给一部超长名的视频(其余几趟的清单没变)
  try { await load('adv', { fromHistory: false }); } catch (e) { out.loadErr = String(e); }
  await sleep(500);
  out.listRels = (state.list || []).map(function (e) { return e.rel; });
  // 超长名那一部**从清单里认**出来(名字只写在桩服务的 LONGVID 一处, 这里别再抄一遍)
  var longE = (state.list || []).filter(function (e) { return /纪录片/.test(e.rel); })[0];
  VID2 = longE ? longE.rel : '';

  /* ① 多任务:一条在跑 + 一条排队. T-20261228-07/08 起面板按每条任务自己的 queued 计数,
        不再读快照顶层的 queue/active; 这里让 B 带 queued:true, 与真服务 playJobsSnapshot 同口径. */
  var A = { rel: VID1, tier: 1, pct: 45, stage: '复制音轨', speed: '3.1x', background: true, audioIdx: 0 };
  var B = { rel: VID2, tier: 2, queued: true, background: true, audioIdx: 0 };
  await setJobs({ jobs: [A, B], queue: 1, active: 1, max: 1 });
  out.q1shown = chipShown();
  out.q1chip = chipTx();
  out.q1count = (function () { var c = document.querySelector('#bgChip #bgpCount'); return c ? String(c.textContent || '') : ''; })();
  out.q1badges = badgedRels();

  /* ② 排队中取消:排队那个(第二个)被取消 -> 状态条/角标自己收敛 */
  await fetch('/api/__test/playjobs', { method: 'POST', body: JSON.stringify({ jobs: [A], queue: 0, active: 1, max: 1 }) });
  var t0 = performance.now();
  out.q2ms = -1;
  while (performance.now() - t0 < 3200) {
    await sleep(100);
    if (/1 进行中/.test(chipTx()) && !/排队/.test(chipTx())) { out.q2ms = Math.round(performance.now() - t0); break; }
  }
  out.q2chip = chipTx();
  out.q2badges = badgedRels();
  out.q2activeBadge = badgedRels().indexOf(VID1) >= 0;

  /* ③ 切音轨 × 后台任务:本页这张片已经转后台, 这时切第 2 条音轨 */
  viewer.list = [{ rel: VID1, name: VID1, kind: 'video', dir: false }];
  viewer.open = true; viewer.i = 0;
  vAudioIdx = 0;
  applySubsInfo({ subCount: 0, subs: [], extSubs: [], extSubsOther: [],
                  audios: [{ index: 0, codec: 'aac', channels: 2, channel_layout: 'stereo' },
                           { index: 1, codec: 'ac-3', channels: 6, channel_layout: '5.1' }] });
  remuxBackground = true; convertKind = 'remux';
  clearToasts();
  var cancelled = 0;
  cancelRemux = function () { cancelled++; };
  out.q3jobsBefore = jobsByRel.size;
  out.q3chipBefore = chipShown();
  switchAudio(1);
  out.q3cancelCalled = cancelled;                 // 旧任务真的被取消了吗
  out.q3bgReset = (remuxBackground === false);    // 后台标志要清掉(否则关灯箱会以为还能留着)
  out.q3audio = vAudioIdx;
  out.q3toasts = toasts();
  out.q3jobsAfter = jobsByRel.size;               // 本地任务表不许被清空(状态条不闪断)
  out.q3chipAfter = chipShown();

  /* ③b 从状态条点"取消":请求必须打在**那条音轨**上并带上来源(音轨号在 server 侧是键的一部分) */
  clearToasts();
  await setJobs({ jobs: [{ rel: VID1, tier: 2, pct: 66, stage: '视频重编码', background: true, audioIdx: 1 }], queue: 0, active: 1, max: 1 });
  var cb = document.querySelector('#bgChip .bgp-row[data-rel="' + VID1 + '"] button[data-act="cancel"]');
  out.q3bBtn = !!cb;
  if (cb) cb.click();
  await sleep(200);      // T-20261229-05: 取消等待服务端确认后再摘行
  out.q3bChipGone = !chipShown();

  /* ④ 完成提示: T-20261228-06 起走底部常驻通知栏 (#doneDock), 不再是一次性 toast.
     服务端未 ack 的事件一拉回来就进栏 (单条 = 一行标题 + 打开/已读; 多条 = 折叠面板);
     同一个 rel 再问一次只占一行, 不重复加行. */
  await sleep(300);      // 上一段点[取消]的 toast 在 fetch 回来后才弹, 先等它落地再清
  clearToasts();
  try { await fetch('/api/__test/playdone?clear=1'); } catch (e) {}
  doneAcked.clear(); doneEvs = []; doneMulti = false; doneOpen = false;
  try { renderDoneDock(); } catch (e) {}
  await fetch('/api/__test/playdone?name=' + encodeURIComponent(VID2) + '&at=3000&now=4000');
  await checkPlayDone();
  out.d1dock = (function () { var d = document.getElementById('doneDock'); return !!(d && d.classList.contains('show')); })();
  out.d1title = (function () { var e = document.querySelector('#doneDock .done-title'); return e ? String(e.textContent || '') : ''; })();
  out.d1toast = document.querySelectorAll('#toast:not([hidden])').length;   // 不许再弹一次性 toast
  await checkPlayDone();                          // 再问一次:同一个 rel 只占一行
  out.d2rows = document.querySelectorAll('#doneDock .done-row, #doneDock .done-bar').length;
  out.d2evs = doneEvs.length;
  /* 已读: 收进 doneAcked, 之后同一 rel 再拉回来也不许重新入栏 (事件按 at 比较, 不是按"看过没"). */
  var ackBtn = document.querySelector('#doneDock button[data-done-act="ack"]');
  out.d3btn = !!ackBtn;
  if (ackBtn) ackBtn.click();
  await sleep(260);      // T-20261229-05: ack 等待服务端确认后再收栏
  out.d3dock = (function () { var d = document.getElementById('doneDock'); return !!(d && d.classList.contains('show')); })();
  await checkPlayDone();
  out.d3back = (function () { var d = document.getElementById('doneDock'); return !!(d && d.classList.contains('show')); })();
  clearToasts();
  await fetch('/api/__test/playdone?names=' + encodeURIComponent('无间道.mkv') + ',' + encodeURIComponent('金手指.mkv') + ',' + encodeURIComponent('无间道2.mkv') + ',' + encodeURIComponent('金手指2.mkv') + '&at=5000&now=6000');
  await checkPlayDone();
  out.d4title = (function () { var e = document.querySelector('#doneDock #doneHdTitle'); return e ? String(e.textContent || '') : ''; })();
  out.d4multi = (function () { var d = document.getElementById('doneDock'); return !!(d && d.querySelector('.done-acc') && !d.querySelector('.bd:not([hidden])')); })();
  out.d4evs = doneEvs.length;
  out.d4toasts = document.querySelectorAll('#toast:not([hidden])').length;
  out.d4box = !!document.getElementById('toastBox');

  /* ⑤ 空目录 / 搜索结果:回包里**没有** jobs 键时不许把状态条和角标清掉 */
  await setJobs({ jobs: [{ rel: VID1, tier: 1, pct: 30, stage: '复制音轨', background: true, audioIdx: 0 }], queue: 0, active: 1, max: 1 });
  out.e1chip = chipShown(); out.e1badges = badgedRels().length; out.e1tx = chipTx();
  syncJobs({ dir: '', entries: [], total: 0 });                 // 空目录那一趟
  out.e2chip = chipShown(); out.e2badges = badgedRels().length;
  syncJobs({ dir: '', entries: [], q: 'mkv', total: 0 });       // 搜索页那种回包
  out.e3chip = chipShown(); out.e3badges = badgedRels().length; out.e3tx = chipTx();

  await fetch('/api/__test/playjobs', { method: 'POST', body: JSON.stringify({ jobs: [], queue: 0, active: 0, max: 1 }) });
  return out;
})()`;

/* 第八趟(2026-10-17): 打开需要转封装的片 -> **选择框**(不自动起任务) -> 点[使用转封装] -> 进度
   -> 被取消(设置页式) -> 取消屏 -> 点[重新转封装]. 要钉住的:
     ⓪ 打开后先弹选择框, 而且**此时一个 /api/play/status 都不许发**(那是"别自动开启任务"的判据);
     ① 选择框文案: 片名 / 大小+两路编码 / 服务端给的不能播原因 / 按钮 [使用转封装] [使用外部播放器打开];
     ② 点[使用转封装] -> 带 retry=1 -> 进进度行, 选择框收起;
     ③ 取消屏上**不许**再出现"正在重新开始"那句; 取消屏在场时按钮行必须已经收掉;
     ④ 取消屏文案动态 + 带原因 + 按钮"重新转封装"; 点它 -> retry=1 -> 回到进度;
     ⑤ 转封装中/取消屏上都没有原生控制条, 真有第一帧(合成 loadeddata)才回来. */
const RMX_PROBE = `(async function(){
  var out = { err: '' };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var vis = function (id) { var el = document.getElementById(id); return !!(el && el.classList.contains('show')); };
  var txt = function (id) { var el = document.getElementById(id); return el ? String(el.textContent || '') : ''; };
  var snap = function () {
    var vv = document.querySelector('#vStage video');
    // 音轨行(2026-10-18 起是 **button**): 一条一行, 记下"第几条 / 选中没 / 行号文案 / 正文 / badge 组"
    var rows = Array.prototype.map.call(document.querySelectorAll('#vcAudios [data-audio]'), function (b) {
      var nn = b.querySelector('.au-n'), tb = b.querySelector('.au-t');
      return { i: Number(b.getAttribute('data-audio')),
               on: b.getAttribute('aria-pressed') === 'true',
               n: nn ? String(nn.textContent || '') : '',
               t: tb ? String(tb.textContent || '').trim() : '',
               // title = 完整说法(码率 + 无损/有损), 手机上长按也能看到
               tt: String(b.getAttribute('title') || ''),
               b: Array.prototype.map.call(b.querySelectorAll('.au-b'), function (x) {
                 return String(x.textContent || '').trim(); }).join('/') };
    });
    return { pct: vis('vPct') ? txt('vPct') : '', hint: vis('vHint') ? txt('vHint') : '',
             convert: vis('vConvert'), cancelBtn: txt('vCancel'),
             cancelled: vis('vCancelled'), cancelledTxt: txt('vCancelled'),
             // 取消卡/失败卡第二行那两颗(2026-10-18): 文案 + 那一行在不在 + 是不是失败卡
             canAlt: txt('vCanAlt'), canDone: txt('vCanDone'),
             canFoot: (function () {
               var f = document.getElementById('vCanFoot');
               return !!(f && f.style.display !== 'none');
             })(),
             canFail: (function () {
               var e = document.getElementById('vCancelled');
               return !!(e && e.classList.contains('is-fail'));
             })(),
             controls: vv ? vv.controls : null,
             choose: vis('vChoose'), chooseName: txt('vcName'), chooseMeta: txt('vcMeta'),
             chooseWhy: txt('vcWhy'), chooseUse: txt('vcUse'), chooseOpen: txt('vcOpen'),
             chooseQueue: txt('vcQueue'),
             chooseRows: rows,
             chooseSel: (function () { var h = rows.filter(function (r) { return r.on; })[0]; return h ? h.i : -1; })(),
             chooseHasAudio: (function () {
               var w = document.getElementById('vcAudioWrap');
               return !!(w && w.style.display !== 'none' && rows.length);
             })(),
             // 列表能不能滚(多轨片: scrollHeight > clientHeight = 这一节自己在滚, 卡片没被撑高)
             chooseScroll: (function () {
               var b = document.getElementById('vcAudios');
               return b ? { sh: b.scrollHeight, ch: b.clientHeight } : null;
             })() };
  };
  try {
    // 这一趟自己的请求游标: hits 是**全自检共用的**一条流水, 前面几趟(切音轨)也会打
    // /api/play/plan?audio=1 -- 不取游标的话"前两次 plan 是不是 audio=0 -> audio=2"会被它们带偏.
    var passMark = await (await fetch('/api/__test/hits')).json();
    try { await load('rmx', { fromHistory: false }); } catch (e) { out.loadErr = String(e); }
    var items = state.items || [];
    out.rels = items.map(function (e) { return e.rel; });
    var idx = items.findIndex(function (e) { return e.kind === 'video' && e.rel === '待转封装.mkv'; });
    out.idx = idx;
    if (idx < 0) return out;
    openViewer(state.items, idx);
    await sleep(1400);
    out.a = snap();                                  // ⓪① 选择框(此时还没起任务; 应已预选默认轨=第 3 条)
    var aHits = await (await fetch('/api/__test/hits?from=' + passMark.total)).json();
    out.planHits = (aHits.slice || []).filter(function (h) { return h.indexOf('/api/play/plan') === 0; });
    out.statusHitsSoFar = (aHits.slice || []).filter(function (h) { return h.indexOf('/api/play/status') === 0 || h.indexOf('/api/play/start') === 0; });
    // ①b 点第 2 条(中文 AAC): 只该换选中态 + 重取 plan, **一次 status 都不许发**
    var stMark = await (await fetch('/api/__test/hits')).json();
    var rows0 = document.querySelectorAll('#vcAudios [data-audio]');
    out.rowCount = rows0.length;
    if (rows0.length >= 2) rows0[1].click();
    await sleep(1100);
    out.a2 = snap();
    var stAfter = await (await fetch('/api/__test/hits?from=' + stMark.total)).json();
    out.pickHits = (stAfter.slice || []).filter(function (h) {
      return h.indexOf('/api/play/status') === 0 || h.indexOf('/api/play/start') === 0 || h.indexOf('/api/play?') === 0;
    });
    out.pickPlanHits = (stAfter.slice || []).filter(function (h) { return h.indexOf('/api/play/plan') === 0; });
    var use = document.getElementById('vcUse');
    out.useFound = !!use;
    if (use) use.click();                            // ② 用户明确点下去(此刻 vAudioIdx 已经是 1)
    await sleep(1500);
    out.b = snap();                                  // ② 进进度, 选择框收起
    // ②b 排队态(2026-10-17): 服务端说"这条在排队 + 前面是谁到哪了" -> 进度行要写成
    //     "排队中 - 前面 2 个 - 队列共 2 个 - 前面: 待转封装.mkv 45%", 说明行给"约 2 分钟".
    await fetch('/api/__test/playwait?on=1', { method: 'POST' });
    await sleep(1900);
    out.w = snap();
    await fetch('/api/__test/playwait?on=0', { method: 'POST' });
    await fetch('/api/__test/playcancel?on=1&from=sp&reason=' + encodeURIComponent('你在设置页取消了这次的转封装'), { method: 'POST' });
    out.hints = [];
    for (var i = 0; i < 26; i++) {
      await sleep(100);
      var h = vis('vHint') ? txt('vHint') : '';
      if (h && out.hints.indexOf(h) < 0) out.hints.push(h);
    }
    out.c = snap();                                  // ③④ 取消屏
    out.retryBtn = txt('vRetryRemux');
    var rb = document.getElementById('vRetryRemux');
    out.retryFound = !!rb;
    if (rb) rb.click();
    await sleep(1200);
    out.d = snap();                                  // ④ 重新转起来
    var vv = document.querySelector('#vStage video');
    out.controlsBeforeLoaded = vv ? vv.controls : null;
    if (vv) { try { vv.dispatchEvent(new Event('loadeddata')); } catch (e) { out.dispatchErr = String(e); } }
    await sleep(200);
    out.controlsAfterLoaded = vv ? vv.controls : null;
    /* ⑩ 取消卡三颗按钮(2026-10-18 用户定): [重新转封装] [回到选择] [我知道了].
       要钉住的: ① 三颗都在, 第二行两颗那一条行是显示的;
                 ② [回到选择] -> 选择屏回来, 而且**一个请求都不发**(不重问 plan, 见 reopenChoose
                    的注释: 重问会撞上 cancelled 记录, 又把人弹回取消卡);
                 ③ 回选之后再点 [使用] -> 带 retry=1 回到进度(这一下才起任务, 决策 6 的唯一入口). */
    await fetch('/api/__test/playcancel?on=1&from=sp&reason=' + encodeURIComponent('你在设置页取消了这次的转封装'), { method: 'POST' });
    await sleep(1900);
    out.e1 = snap();
    out.e1btn = { retry: txt('vRetryRemux'), alt: txt('vCanAlt'), done: txt('vCanDone') };
    var mkA = await (await fetch('/api/__test/hits')).json();
    var altBtn = document.getElementById('vCanAlt');
    if (altBtn) altBtn.click();
    await sleep(800);
    out.e2 = snap();
    var mkA2 = await (await fetch('/api/__test/hits?from=' + mkA.total)).json();
    out.e2Hits = mkA2.slice || [];
    var u3 = document.getElementById('vcUse');
    if (u3) u3.click();
    await sleep(1500);
    out.e3 = snap();
    var mkA3 = await (await fetch('/api/__test/hits?from=' + mkA2.total)).json();
    out.e3Hits = (mkA3.slice || []).filter(function (h) { return h.indexOf('/api/play/status') === 0 || h.indexOf('/api/play/start') === 0; });
    /* ⑪ 失败卡三颗按钮: 让 status 真回一条 error -> 前端走 finalFail(不是直接调渲染原语),
       所以"三颗按钮确实是 finalFail 挂上去的"这条才有意义. 再点 [返回列表] -> 退灯箱, 不发请求. */
    await fetch('/api/__test/playfail?on=1', { method: 'POST' });
    await sleep(2200);
    out.f1 = snap();
    out.f1btn = { retry: txt('vRetryRemux'), alt: txt('vCanAlt'), done: txt('vCanDone') };
    var mkB = await (await fetch('/api/__test/hits')).json();
    var doneBtn = document.getElementById('vCanDone');
    if (doneBtn) doneBtn.click();
    await sleep(700);
    out.f2 = { viewerOpen: !!(viewer && viewer.open), cancelledShown: vis('vCancelled') };
    var mkB2 = await (await fetch('/api/__test/hits?from=' + mkB.total)).json();
    out.f2Hits = mkB2.slice || [];
    await fetch('/api/__test/playfail?on=0', { method: 'POST' });
    /* ⑫ 取消记录还在 + **没有选择屏快照**: 重新打开这部片(C1: 该落取消卡, 不是选择屏);
       再从取消卡点 [回到选择] -- 没快照, 它只能现问一次 plan, 而那份 plan 也回 cancelled,
       仍然要弹出选择屏(不许被那条 cancelled 弹回来). 这是"托盘起的任务"那种真实情形. */
    await fetch('/api/__test/playcancel?on=1&from=page&reason=' + encodeURIComponent('你在网页取消了这次的转封装'), { method: 'POST' });
    await fetch('/api/__test/plancancel?on=1', { method: 'POST' });
    openViewer(state.items, out.idx);
    await sleep(1600);
    out.g1 = snap();
    var alt2 = document.getElementById('vCanAlt');
    if (alt2) alt2.click();
    await sleep(1400);
    out.g2 = snap();
    /* ⑬ [我知道了] 要**真的清掉**服务端那条取消记录: 发一条 /api/play/ack + 关灯箱;
       清掉之后再打开这部片, 就该是选择屏(C1 的另一半: 点过 = 读过了). */
    await fetch('/api/__test/plancancel?on=1', { method: 'POST' });
    await fetch('/api/__test/playcancel?on=1&from=page&reason=' + encodeURIComponent('你在网页取消了这次的转封装'), { method: 'POST' });
    openViewer(state.items, out.idx);
    await sleep(1500);
    out.g3 = snap();
    var mkC = await (await fetch('/api/__test/hits')).json();
    var ackBtn = document.getElementById('vCanDone');
    if (ackBtn) ackBtn.click();
    await sleep(800);
    out.g4 = { viewerOpen: !!(viewer && viewer.open), cancelledShown: vis('vCancelled') };
    var mkC2 = await (await fetch('/api/__test/hits?from=' + mkC.total)).json();
    out.g4Hits = mkC2.slice || [];
    openViewer(state.items, out.idx);          // 记录已被 ack 清掉 -> 该回到选择屏
    await sleep(1500);
    out.g5 = snap();
    await fetch('/api/__test/plancancel?on=0', { method: 'POST' });
    await fetch('/api/__test/playcancel?on=0', { method: 'POST' });
    /* ⑥ 直链面板(2026-10-17 用户报的三件事):
        · "没有产物"时只许一行 ⚠️, 不许出现"已转成 AAC(有损)/已有损耗"那种还没发生的事;
        · 那行 "名字 - 钥匙 ... - 右键可复制" 已经删掉(页面上不该再有 #vLinkUrl);
        · [关闭] 之后: 这里没有任何可看的东西 -> 灯箱要**退出去**, 不许留一个黑灯箱. */
    openViewer(state.items, out.idx);
    await sleep(1200);
    out.reopened = (function () { var d = document.getElementById('vChoose'); return !!(d && d.classList.contains('show')); })();
    showOpenLink(state.items[out.idx].rel, false);
    await sleep(500);
    var lh = document.getElementById('vLinkHint');
    out.panel = {
      shown: (function () { var l = document.getElementById('vLink'); return !!(l && !l.hidden); })(),
      title: (function () { var t = document.querySelector('#vLink .ov-link-t'); return t ? t.textContent : ''; })(),
      hint: lh ? String(lh.innerText || '') : '',
      anchor: !!document.getElementById('vLinkUrl'),
      buttons: (function () { var b = document.querySelectorAll('#vLink button'); return Array.prototype.map.call(b, function (x) { return x.textContent; }); })(),
    };
    var cl = document.getElementById('vLinkClose'); if (cl) cl.click();
    await sleep(700);
    out.afterClose = {
      panelHidden: (function () { var l = document.getElementById('vLink'); return !!(l && l.hidden); })(),
      viewerOpen: !!(viewer && viewer.open),
    };
    // ⑦ 片名清洗(纯函数): 发布站式文件名 -> "片名 (年份)"
    out.names = [
      prettyName('[示例影片].2023.1080p.BluRay.Remux.AVC.TrueHD.7.1.2.Audio-RELEASE.mp4'),
      prettyName('示例影片.2002.1080p.BluRay.x264.DTS-HD.MA.5.1-CHD.mkv'),
      prettyName('示例影片2.2023.2160p.HDR.WEB-DL.HEVC.DDP5.1-ADWeb.mkv'),
      prettyName('[Group] Anime S01E03 [1080p][HEVC].mkv'),
      prettyName('1917.2019.1080p.BluRay.x264.mkv'),
      prettyName('测试.mp4'),
      prettyName('Some.Movie.2020.1080p.WEB-DL.mkv'),
    ];
    // ⑧ 预选默认轨的纯函数(不碰 DOM, 单独测 6 个用例):
    //    索引 / 无 def / 多条 def / 空数组 / def 在第 1 条 / def 那条读不出编码
    out.pick = [
      pickInitialAudio([{ codec: 'a' }, { codec: 'a' }, { codec: 'a', def: true }]),
      pickInitialAudio([{ codec: 'a' }, { codec: 'a' }]),
      pickInitialAudio([{ codec: 'a' }, { codec: 'a', def: true }, { codec: 'a', def: true }]),
      pickInitialAudio([]),
      pickInitialAudio([{ codec: 'a', def: true }, { codec: 'a' }]),
      pickInitialAudio([{ codec: 'a' }, { codec: '', def: true }]),
    ];
    /* ⑨ 就绪相位(2026-10-18): "选的是哪条轨"必须一路带到 <video> 的地址上.
       这是 remuxUrl 那个 bug 的守卫 -- 它以前是卡片创建时拼的常量, 症状是
       "轮询按 ai=2 转, 播的时候地址还是 ai=0"(选了第 3 条播出第 1 条, 还多起一个任务).
       做法: 让 status 直接回 ready -> startRemux -> <video> 去要 /api/play, 从服务端流水里看 audio=. */
    await fetch('/api/__test/playready?on=1', { method: 'POST' });
    var h0 = await (await fetch('/api/__test/hits')).json();
    openViewer(state.items, out.idx);                 // 重新打开: 预选应回到默认轨(第 3 条)
    await sleep(1500);
    out.r0 = snap();
    var rr = document.querySelectorAll('#vcAudios [data-audio]');
    if (rr.length >= 2) rr[1].click();                 // 点第 2 条(AAC -> audio=1)
    await sleep(900);
    out.r1 = snap();
    var u2 = document.getElementById('vcUse');
    if (u2) u2.click();
    await sleep(2400);
    var h1 = await (await fetch('/api/__test/hits?from=' + h0.total)).json();
    out.playDelta = (h1.slice || []).filter(function (h) { return h.indexOf('/api/play?') === 0; });
    await fetch('/api/__test/playready?on=0', { method: 'POST' });
    return out;
  } catch (e) { out.err = String((e && e.stack) || e); return out; }
})()`;

/* ------------------------------------------- 主流程 ------------------------------------------- */(async () => {
  if (!fs.existsSync(INDEX)) throw new Error('找不到 ' + INDEX);
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome: ' + CHROME + '(可用 CHROME_PATH 指定)');
  const { srv, port, hits } = await startStub(await makeThumbJpeg());
  /* T-20261226-01: selftest asserts native <video controls> behavior, so it runs the forced native fallback path.
     The custom player path is covered by test/playercontrols.mjs. */
  const url = 'http://127.0.0.1:' + port + '/?player=native';
  if (process.env.SELFTEST_DUMP) {
    const d = await withChrome(async ({ S, EV, waitStyled }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: process.env.SELFTEST_UA === 'desk' ? DESKTOP_UA : MOBILE_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 361, height: 800, deviceScaleFactor: process.env.SELFTEST_UA === 'desk' ? 1 : 3, mobile: process.env.SELFTEST_UA !== 'desk' });
      await S('Page.navigate', { url });
      await waitStyled('navigate');
      return EV(`JSON.stringify({ probe: ${PROBE}, html: document.getElementById('main').innerHTML.slice(0, 1400) })`);
    });
    console.log(d);
    srv.close();
    process.exit(0);
  }
  try {
    /* ---------------- 手机档 ---------------- */
    const mobile = await withChrome(async ({ S, EV, waitStyled }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: MOBILE_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 361, height: 800, deviceScaleFactor: 3, mobile: true });
      await S('Page.navigate', { url });
      await waitStyled('navigate');
      return EV(PROBE);
    });
    /* ---- 手机档:网格 ---- */
    const mg = mobile.grid;
    ck('手机档:THUMB_NO_IMG 打开', mobile.noImg === true, JSON.stringify(mobile.noImg));
    ck('手机档:卡片渲染出来了', mg.cards >= 3, 'cards=' + mg.cards);
    ck('手机档:网格 .thumb 里没有 img/video/audio', mg.thMedia === 0, 'thMedia=' + mg.thMedia);
    ck('手机档:没有 <video class="vthumb">', mg.vplay === 0, 'vplay=' + mg.vplay);
    ck('手机档:视频卡带 data-vthumb 占位', mg.vplaceholder >= 1, 'vplaceholder=' + mg.vplaceholder);
    // 占位只是"渲染时不建媒体节点";这里再确认 observeVideoThumbs 真去要了帧并铺上了背景
    // (桩服务对 /api/thumb 一律给一张能解码的 JPEG,服务端有 ffmpeg 时就该是这个效果).
    ck('手机档:视频封面滚到可见后铺上了背景图', mg.vbgFilled >= 1, 'vbg=' + mg.vbgPending);
    ck('手机档:.thumb 的背景图是 contain(整张可见)',
      mg.thBg.length > 0 && mg.thBg.every((b) => b.size === 'contain'),
      JSON.stringify(mg.thBg.map((b) => b.size)));
    // 这条是"每一格都真画上了图"的兜底:背景是 none 说明那一格是空的(没有封面/抽帧失败),
    // 那和"手机端缩略图正常工作"是两回事,不能算过.
    ck('手机档:每个 .thumb 都有背景图(不是 none)',
      mg.thBg.length > 0 && mg.thBg.every((b) => /url\(/.test(b.url)),
      JSON.stringify(mg.thBg.map((b) => b.url.slice(0, 24))));
    ck('手机档:.thumb 子元素只允许 [tag, badge, ico]',
      mg.thKids.every((k) => k.every((c) => /^DIV\.(tag|badge)$/.test(c) || /^SPAN\.ico$/.test(c))),
      JSON.stringify(mg.thKids));
    ck('手机档:图片卡有 .tag 角标', mg.thKids.some((k) => k.some((c) => /tag/.test(c))), JSON.stringify(mg.thKids));

    /* ---- 手机档:列表(同一个页面里 setViewMode('list') 之后量的那一份) ---- */
    const ml = mobile.list;
    ck('手机档:切到列表版式后行渲染出来了', !ml.err && ml.rows >= 3, JSON.stringify(ml).slice(0, 200));
    ck('手机档:列表 .mini 里没有 img/video/audio', !ml.err && ml.miMedia === 0, 'miMedia=' + (ml && ml.miMedia));
    ck('手机档:列表 .mini 子元素只允许 [ico]',
      !ml.err && ml.miKids.every((k) => k.every((c) => /^SPAN\.ico$/.test(c))),
      JSON.stringify(ml.miKids));
    ck('手机档:列表 .mini 的背景图是 contain',
      !ml.err && ml.miBg.length > 0 && ml.miBg.every((b) => b.size === 'contain'),
      JSON.stringify((ml.miBg || []).map((b) => b.size)));
    ck('手机档:列表 .mini 是正方形(1:1)',
      !ml.err && ml.miWH.length > 0 && ml.miWH.every((s) => {
        const [w, h] = String(s).split('x').map(Number);
        return Math.abs(w - h) <= 1;
      }),
      JSON.stringify(ml.miWH));
    ck('手机档:#main 里媒体节点总数为 0(跨网格/列表)',
      mobile.totalMedia === 0 && mobile.totalRows >= 3, 'totalMedia=' + mobile.totalMedia + ' totalRows=' + mobile.totalRows);

    /* ---------------- 桌面档(同一个桩,只换 UA + 换成桌面窗口尺寸) ---------------- */
    const desk = await withChrome(async ({ S, EV, waitStyled }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      // 桌面档故意换大窗口(1280×900):"缩略图里有媒体节点"这条在桌面端本来就是**要看到**的,
      // 用手机那个 361 宽会把卡片压到 80px,断言的就不是桌面真实版式了.
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await waitStyled('navigate');
      return EV(PROBE);
    });
    const dg = desk.grid;
    ck('桌面档:THUMB_NO_IMG 关闭', desk.noImg === false, JSON.stringify(desk.noImg));
    ck('桌面档:网格缩略图仍然是真媒体节点(>0)', dg.thMedia > 0, 'thMedia=' + dg.thMedia);
    ck('桌面档:网格里没有 .ico 占位(图/视频都在)',
      dg.thKids.every((k) => !k.some((c) => /^SPAN\.ico/.test(c))),
      JSON.stringify(dg.thKids));
    // 桌面端视频封面走哪条路取决于"这个 .ts 有没有解出帧 / 有没有 ffmpeg":
    // 这里只断言它**是媒体节点**(<img> 或 <video>),不是 🎬 文本 -- 具体哪一条是服务端能力问题,
    // 跟"手机端不许有媒体节点"是两件事,别把这条写死成某一种标签.
    ck('桌面档:视频封面是 <img>/<video>(不是 🎬 文本)',
      dg.vthumb >= 1 || desk.totalMedia >= 3, 'vthumb=' + dg.vthumb + ' totalMedia=' + desk.totalMedia);
    ck('桌面档:列表 .mini 里也还是真媒体节点',
      !desk.list.err && desk.list.miMedia > 0, 'miMedia=' + (desk.list && desk.list.miMedia));
    ck('桌面档:列表 .mini 也是正方形(1:1)',
      !desk.list.err && desk.list.miWH.length > 0 && desk.list.miWH.every((s) => {
        const [w, h] = String(s).split('x').map(Number);
        return Math.abs(w - h) <= 1;
      }),
      JSON.stringify(desk.list && desk.list.miWH));
    ck('桌面档:#main 里媒体节点总数 > 0(没有被一起改成背景图)',
      desk.totalMedia > 0, 'totalMedia=' + desk.totalMedia);

    /* ---------------- 字幕菜单(第 3 趟:同一个桩, 只跑字幕这一摊) ---------------- */
    const subRun = await withChrome(async ({ S, EV }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await sleep(2500);
      const a = await EV(SUB_PROBE);
      await sleep(1500);                      // 等外挂那两步 fetch + blob 化
      const b = await EV(SUB_PROBE2);
      await sleep(1500);                      // 等内嵌那条的两步 fetch
      const c = JSON.parse(await EV(`JSON.stringify({
        tracks: document.querySelectorAll('#vStage video track').length,
        current: (subInfo && subInfo.current !== undefined) ? subInfo.current : null,
        subActive: subActive,
        cacheKeys: Array.from(subCache.keys()),
      })`));
      const d = await EV(SUB_PROBE3);
      await sleep(200);
      const mr = await EV(MENU_PROBE);       // 菜单高度的棘轮守卫(必须在 SUB_PROBE4 之前: 那个会切音轨重建)
      const mr2 = await EV(MENU_PROBE2);     // 封顶可滚 / 滚动位置 / 滚轮 / 键盘
      /* 极窄视口(2026-11-18 改口径): 180 档双文案降级已移除, 三格恒为全称 −0.5s / ↺ / +0.5s;
         这一趟只钉"极窄下文案不降级 + 菜单不被撑爆". 真机 361 宽永远触发不到该档. */
      await S('Emulation.setDeviceMetricsOverride', { width: 176, height: 700, deviceScaleFactor: 1, mobile: false });
      await sleep(260);
      const nar = await EV(`JSON.stringify((function(){
        var el = document.getElementById('vSubMenu');
        var vw = document.getElementById('viewer');
        if (!el) return { missing: true };
        if (vw && !vw.classList.contains('show')) vw.classList.add('show');
        el.hidden = false; placeMenu(el, document.getElementById('vSub'));
        var seg = el.querySelector('.vseg');
        if (!seg) return { missing: true };
        return {
          vw: innerWidth,
          clientW: document.documentElement.clientWidth,
          segLabels: [].slice.call(seg.querySelectorAll('[data-subdelay]')).map(function (b) { return b.textContent.trim(); }),
          segW: Math.round(seg.getBoundingClientRect().width),
          menuW: Math.round(el.getBoundingClientRect().width),
          segH: Math.round(seg.getBoundingClientRect().height),
        };
      })())`);
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(260);
      const mr3 = await EV(MENU_PROBE3);     // 按下不选中 / 点外面关 / 点按钮关
      // 外挂字幕标签的纯函数(5 个用例): 剪视频名前缀 / 退到公共前缀 / 只剩扩展名 / 剪不动就原样 / 单个文件不剪
      const extLab = await EV(`JSON.stringify({
        base: extSubLabels(['示例影片.2023.chs.srt','示例影片.2023.cht.srt'], '示例影片.2023'),
        common: extSubLabels(['同一部片.A.chs.srt','同一部片.B.cht.srt'], '完全不同的名字'),
        same: extSubLabels(['movie.srt'], 'movie'),
        none: extSubLabels(['a.srt','b.srt'], 'zzz'),
        single: extSubLabels(['X.only.srt'], ''),
      })`);
      const e4 = await EV(SUB_PROBE4);
      await sleep(2000);                     // 等 showCurrent 重建 + fileinfo(audio=1) + 字幕重挂
      const f5 = await EV(SUB_PROBE5);
      const g6 = await EV(BG_PROBE);
      return { a, b, c, d, e: e4, f: f5, g: g6, r: mr, r2: mr2, r3: mr3, n: nar, x: JSON.parse(extLab || '{}') };
    });
    const sa = subRun.a; const sb = subRun.b; const sc = subRun.c; const sd = subRun.d;
    const s4 = subRun.e; const s5 = JSON.parse(subRun.f || '{}');
    const sr = subRun.r || {};
    const sr2 = subRun.r2 || {};
    const sr3 = subRun.r3 || {};
    const sn = JSON.parse(subRun.n || '{}');
    const sx = subRun.x || {};
    const g = subRun.g || {};
    ck('字幕:纯外挂视频(subCount=0)也露出字幕按钮', sa.extOnlyBtnHidden === false, JSON.stringify(sa));
    ck('字幕:只有字幕(没有音轨清单)时, 按钮正面写"字幕"(不要捎上音轨)',
      sa.faceExtOnly === '字幕', JSON.stringify(sa.faceExtOnly));
    ck('字幕:只有外挂字幕时, 菜单最顶上不许出现一条孤立的分节线(线数 = 1)',
      (sa.seq || [])[0] !== '|' && (sa.seq || []).filter((s) => s === '|').length === 1,
      JSON.stringify(sa.seq));
    ck('字幕:按钮标题按"外挂那一节几行"报数, 括号里补一句有几条用不了',
      /内置 0 条 \/ 外挂 3 条\(2 条不支持\)/.test(sa.btnTitle || ''), String(sa.btnTitle));
    ck('字幕:外挂只开一节(能挂的和挂不上的排在同一节, 不再有"不支持的字幕"那一节)',
      JSON.stringify((sa.heads || []).filter((h) => /外挂字幕/.test(h))) === JSON.stringify(['外挂字幕(3 条)']),
      JSON.stringify(sa.heads));
    ck('字幕:挂不上的(.sup)带"不支持"badge, 但**不是** disabled(点得动才有地方说原因)',
      (sa.unsupNames || []).length === 2 && sa.unsupNames[0] === '外挂片.sup'
      && /^2023\.BluRay\.1080p\.x265\.10bit\.CHT\.sup/.test(sa.unsupNames[1] || '')
      && sa.unsupBadge === true && sa.unsupDisabled === false && sa.unsupInert === true,
      JSON.stringify({ names: sa.unsupNames, badge: sa.unsupBadge, disabled: sa.unsupDisabled, inert: sa.unsupInert }));
    ck('字幕:剪不动前缀的长名, 扩展名单独一段永远可见(不许被尾部省略号吃掉)',
      sa.longTail === '.sup' && /x265\.10bit\.CHT$/.test(sa.longHead || '')
      && String(sa.longFull || '').indexOf(sa.longHead + sa.longTail) === 0,
      JSON.stringify({ head: sa.longHead, tail: sa.longTail, full: sa.longFull }));
    ck('字幕:流标题只用来判简繁(简/繁/两边都有/CHS/空/无关标题 6 个用例)',
      JSON.stringify(sa.zhHint) === JSON.stringify({
        hans: 'chs', hant: 'cht', both: '', chs: 'chs', none: '', other: '',
      }), JSON.stringify(sa.zhHint));
    ck('字幕:面板里不再有那两段解释文字(Subtitle Edit / 图片字幕 / 位图 全没了)',
      (sa.explainHeads || []).length === 0, JSON.stringify(sa.explainHeads));
    ck('字幕:点不支持那一行 -> 弹一句原因(4 秒)而且**不关菜单**',
      /外挂片\.sup: PGS 位图字幕, 无法使用/.test(sa.unsupToast || '')
      && sa.unsupToastShown === true && sa.menuAfterUnsup === false,
      JSON.stringify({ toast: sa.unsupToast, shown: sa.unsupToastShown, 菜单开着: sa.menuAfterUnsup === false }));
    ck('字幕:外挂那条用独立命名空间 data-extsub(值 = 文件名)',
      sa.exts.length === 1 && sa.exts[0] === '外挂片.zh.srt', JSON.stringify(sa.exts));
    ck('字幕:外挂那条**点得动**(事件委托认 data-extsub)',
      sa.clicked === true && sa.menuClosed === true, JSON.stringify(sa));
    ck('字幕:外挂字幕真的挂上了 <track>(两步接口都走通)',
      sb.tracks === 1 && sb.trackSrc === 'blob:' && sb.current === 'ext:外挂片.zh.srt',
      JSON.stringify(sb));
    ck('字幕:内嵌+外挂同时在时是两节(音轨 -> 内置 2 条 -> 外挂 1 条), 末尾那段 PGS 说明已删',
      sb.heads2.indexOf(sb.heads2.find((h) => /内置音轨\(2 条\)/.test(h))) === 0
      && sb.heads2.some((h) => /内置字幕\(2 条\)/.test(h)) && sb.heads2.some((h) => /外挂字幕\(1 条\)/.test(h))
      && sb.heads2.findIndex((h) => /内置字幕/.test(h)) < sb.heads2.findIndex((h) => /外挂字幕/.test(h))
      && (sb.explainHeads2 || []).length === 0,
      JSON.stringify(sb.heads2));
    /* 三块结构(2026-10-19 用户定的): 内置音轨+内置字幕 = 内部, 外挂字幕 = 外部, 关闭字幕+延迟 = 全局.
       两条分节线必须正好落在这两个边界上, 而且 关闭字幕 要排在延迟前面(状态在前, 动作在后). */
    ck('字幕菜单: 三块结构(内部 | 外挂 | 关闭+延迟), 两条线正好在边界上, 关闭字幕排在延迟之前',
      (function () {
        const seq = sb.seq2 || [];
        const seps = seq.map((s, i) => (s === '|' ? i : -1)).filter((i) => i >= 0);
        const at = (re) => seq.findIndex((s) => re.test(s));
        const inner = at(/内置字幕/), ext = at(/外挂字幕/), off = at(/关闭字幕/), dl = at(/字幕延迟/);
        return seps.length === 2 && inner >= 0 && ext >= 0 && off >= 0 && dl >= 0
          && seps[0] > inner && seps[0] < ext
          && seps[1] > ext && seps[1] < off && off < dl;
      })(),
      JSON.stringify(sb.seq2));
    ck('字幕:内嵌行写 "[N] 语言 · 编码"(不再是"第 N 条 · 图片字幕"), 位图轨带 badge 仍是 data-sub',
      JSON.stringify(sb.subRows) === JSON.stringify(['[1] 中文 · SRT'])
      && !!sb.imgRow && sb.imgRow.t === '[2] 中文(繁) · PGS' && sb.imgRow.badge === true,
      JSON.stringify({ 文本轨: sb.subRows, 位图轨: sb.imgRow }));
    ck('字幕:内嵌那节 = 2 条 + 关闭(-1), 位图轨带 data-img(点它只弹原因)',
      JSON.stringify(sb.subs2) === JSON.stringify(['0', '1', '-1']) && sb.img === 1,
      JSON.stringify(sb.subs2) + ' img=' + sb.img);
    ck('字幕:内嵌那条也**点得动**(原先那条分支没被改坏)', sb.clickedInner === true, JSON.stringify(sb));
    ck('字幕:内嵌也能挂上(第二次点击后 <track> 只剩 1 条:旧的被 clearSubTrack 收走)',
      sc.tracks === 1 && sc.current === 0 && sc.subActive === true, JSON.stringify(sc));
    ck('字幕:两条路都真打到了服务端(外挂 /ext, 内嵌 /api/subtitle)',
      hits.indexOf('/api/subtitle/ext') >= 0 && hits.indexOf('/api/subtitle/ext/file') >= 0
      && hits.indexOf('/api/subtitle?track=0') >= 0 && hits.indexOf('/api/subtitle/file?track=0') >= 0,
      JSON.stringify(hits));
    ck('字幕:subCache 键分别是 rel#轨号 与 rel#ext:名字#size:mtime(改字幕能自动失效)',
      sc.cacheKeys.some((k) => k === '外挂片.mp4#ext:外挂片.zh.srt#12:34')
      && sc.cacheKeys.some((k) => k === '片段.mp4#0'),
      JSON.stringify(sc.cacheKeys));

    /* ---- 字幕延迟 / 位置 / 字号(直接驱动真实 cue) ---- */
    ck('字幕:轨道挂上后 cue 真的可读(基线建得起来)',
      sd.hasTrack === true && sd.cueCount >= 1, JSON.stringify(sd));
    ck('字幕位置(S7 原生回退): selftest 跑在 ?player=native, 位置控制器不生效且 p 不被改写, cue.line 保持 auto',
      sd.base && sd.base.line === 'auto' && sd.nativeNudgeNoop === true && sd.base.p === 0,
      JSON.stringify(sd.base));
    ck('字幕:延迟按基线绝对重算(1.0 -> +2.5=3.5 -> -1=0 -> 复位=1.0, 连点不叠加)',
      sd.baseStart === 1 && Math.abs(sd.afterPlus - 3.5) < 0.001
      && Math.abs(sd.afterMinus - 0) < 0.001 && Math.abs(sd.afterReset - 1) < 0.001,
      JSON.stringify([sd.baseStart, sd.afterPlus, sd.afterMinus, sd.afterReset]));
    ck('字幕大小(T-20261227-01): --cue-font-size 写 x% (默认100/150/300/50/非法->100), 不重挂 track',
      sd.fontBase && sd.fontBase.x === 100 && sd.fontBase.css === '100%'
      && sd.fontPlus3 === 130 && sd.fontMinus1 === 120 && sd.fontReset === 100
      && sd.fontMax && sd.fontMax.x === 300 && sd.fontMax.css === '300%'
      && sd.fontMin && sd.fontMin.x === 50 && sd.fontMin.css === '50%'
      && sd.fontBogus === 100 && sd.font150 && sd.font150.x === 150 && sd.font150.css === '150%',
      JSON.stringify([sd.fontBase, sd.fontPlus3, sd.fontMax, sd.fontMin, sd.fontBogus, sd.font150]));
    ck('字幕:原生回退下大小行 [- ↺ +] 画在灯箱字幕菜单里, 位置行不输出(S7)',
      sd.subfItems === 3 && sd.nudgeItems === 0
      && JSON.stringify(sd.fontLabels) === JSON.stringify(['-', '↺', '+']),
      JSON.stringify({ nudge: sd.nudgeLabels, font: sd.fontLabels }));
    ck('字幕:列表页两份菜单里一条字幕设置都不许剩(整节搬走, 不许两处各留一份)',
      sd.staleInListMenus.length === sd.menuCount
      && sd.staleInListMenus.every((n) => n === 0),
      JSON.stringify({ menus: sd.menuCount, stale: sd.staleInListMenus }));
    ck('字幕:标题读数"字幕大小 100%", 大小 ↺ 默认 aria-pressed=true; 原生回退下位置行无按钮/无标题',
      sd.fontHead && /字幕大小\s*100%/.test(sd.fontHead) && sd.fontResetPressed === 'true'
      && sd.nativePosRows === 0 && sd.nativePosHeads === 0 && sd.nudgeItems === 0 && sd.clickedUp === false,
      JSON.stringify({ head: sd.fontHead, reset: sd.fontResetPressed, posRows: sd.nativePosRows, posHeads: sd.nativePosHeads, nudgeItems: sd.nudgeItems }));
    ck('字幕:原生回退下点大小 + / - / ↺ 走 stepSubFont/resetSubFont, 读数跟着变',
      sd.clickedPlus === true && sd.afterClickPlus === 110 && sd.fontHeadPlus === '110%'
      && sd.afterClickMinus === 100 && sd.afterClickFontReset === 100,
      JSON.stringify([sd.clickedPlus, sd.afterClickPlus, sd.fontHeadPlus, sd.afterClickMinus, sd.afterClickFontReset]));
    /* 这两条钉的是"截图之外看不出来"的东西: 伪元素有没有被压掉 / 选中格有没有面 / 三行是不是同宽.
       ⚠ 2026-10-21 定案改了方向, 两条的期望值整体反过来:
         - 选中格**不再有底色面**(以前断言"必须有色", 正好是用户否掉的那套"暗板");
         - 字色/字重要和邻居**一致**(不再靠更亮更粗来标记当前档);
         - 唯一的"当前值"信号是行级 2px 竖条 + 标题读数, 竖条在格内仍必须被压掉;
         - 延迟那行中间格字形从 `复位` 改成 `↺`(和位置行同一个字形, 两行的"中指归零"才是同一个动作). */
    ck('字幕大小:三格均分组宽, 无底色面与选中差异, 字色/字重与邻居一致(格内不许有任何视觉)',
      sr2.fontSeg && sr2.fontSeg.n === 3 && (sr2.fontSeg.bar === 'none' || sr2.fontSeg.barContent === 'none' || sr2.fontSeg.barW === '0px')
      && Math.abs(sr2.fontSeg.cell * 3 - sr2.fontSeg.w) <= 3
      && sr2.fontSeg.bg === 'rgba(0, 0, 0, 0)'
      && sr2.fontSeg.fg === sr2.fontSeg.peerFg && sr2.fontSeg.fw === sr2.fontSeg.peerFw,
      JSON.stringify(sr2.fontSeg));
    ck('字幕大小:三格与延迟行同宽同高, ↺ 在默认态**无面**(状态交给标题读数); 原生回退不输出位置行',
      sr2.fontSeg && sr2.lineSeg === null && sr2.fontSeg.h === sr2.rowH0,
      JSON.stringify({ line: sr2.lineSeg, fontH: sr2.fontSeg && sr2.fontSeg.h, rowH: sr2.rowH0 }));

    /* ---- 音轨菜单 + 切音轨(阶段 4) ---- */
    ck('音轨:≥2 条时菜单第一节就是"内置音轨(2 条)"(排在字幕之前)',
      s4.heads && /内置音轨\(2 条\)/.test(s4.heads[0] || ''), JSON.stringify(s4.heads));
    ck('音轨:两条都有 data-audio 编号(0/1), 当前那条 aria-checked=true',
      s4.items && s4.items.length === 2 && s4.items[0].i === '0'
      && s4.items[0].checked === 'true' && s4.items[1].checked === 'false',
      JSON.stringify(s4.items));
    ck('音轨:标签带语言/编码/声道, 作者标的默认轨带"默认"',
      /英语/.test(s4.items[1].txt) && /AC-3/.test(s4.items[1].txt)
      && /5\.1/.test(s4.items[1].txt) && /默认/.test(s4.items[1].txt),
      JSON.stringify(s4.items[1]));
    // 码率(2026-10-18): 服务端给 bps, 菜单里写 kbps; 没有这个字段的那条**什么都不写**(不许 NaNkbps)
    ck('音轨:有码率的那条在菜单里写成 640kbps, 没码率的那条不写(不许 NaN/undefined)',
      /640kbps/.test(s4.items[1].txt || '') && !/NaN|undefined|\d+kbps/.test(s4.items[0].txt || ''),
      JSON.stringify({ 有码率: s4.items[1].txt, 没码率: s4.items[0].txt }));
    ck('音轨:双轨 + 有字幕 -> 正面写"字幕/音轨"(宽屏/窄屏两份都写, 不再二选一)',
      s4.btnFace === '字幕/音轨' && s4.btnFaceShort === '字幕/音轨',
      JSON.stringify([s4.btnFace, s4.btnFaceShort]));
    if (process.env.SELFTEST_SHOW_SUB) console.log('MENU=' + JSON.stringify(sr) + '\nMENU2=' + JSON.stringify(sr2) + '\nMENU3=' + JSON.stringify(sr3));
    /* 用户 2026-10-18 报的: 灯箱里开字幕菜单 -> 下一页 -> 再开, 面板越来越扁, 第三页开始溢出.
       根因是 placeMenu 的 max-height **棘轮**(拿被夹过的 offsetHeight 再夹一次, 只降不升). */
    ck('字幕菜单: 长短内容来回摆三次, 高度必须回到原来(不许只降不升的棘轮)',
      !sr.missing && sr.h1 === sr.h3 && sr.contentH1 === sr.contentH3
      && sr.overflow === false && sr.contentH1 > 200,
      JSON.stringify(sr));
    /* 菜单比视口高时的那一套(2026-10-18): 能滚 / 滚动位置不丢 / 滚轮不翻页 / 渐隐 / 键盘. */
    ck('字幕菜单: 封顶时**行高不许被压扁**(要滚, 不是把每行挤矮)',
      !sr2.missing && sr2.rowH0 >= 30 && sr2.rowH1 === sr2.rowH0 && sr2.canScrollMild === true,
      JSON.stringify({ 不封顶行高: sr2.rowH0, 轻封顶行高: sr2.rowH1, 能滚: sr2.canScrollMild }));
    ck('字幕延迟: 三格并成一行(分段控件), 总高和一个普通菜单项一样(不许比邻居高/矮)',
      sr2.segN === 3 && sr2.segH === sr2.rowH0 && sr2.segW > 60,
      JSON.stringify({ 段数: sr2.segN, 段高: sr2.segH, 行高: sr2.rowH0, 段宽: sr2.segW }));
    ck('字幕延迟: 段内写 -0.5s/↺/+0.5s(中间格字形与位置行同一个), title+aria 带"秒"说清语义',
      JSON.stringify(sr2.segLabels) === JSON.stringify(['-0.5s', '↺', '+0.5s'])
      && (sr2.segAria || []).length === 3 && sr2.segAria.every((s) => /秒/.test(s))
      && (sr2.segTitle || []).length === 3 && sr2.segTitle.every((s) => /秒/.test(s)),
      JSON.stringify({ labels: sr2.segLabels, aria: sr2.segAria }));
    ck('字幕延迟: 极窄视口下文案不降级(仍 -0.5s/↺/+0.5s), 菜单不被撑爆',
      sn.clientW > 0 && sn.clientW <= 180
      && JSON.stringify(sn.segLabels) === JSON.stringify(['-0.5s', '↺', '+0.5s'])
      && sn.menuW > 0 && sn.menuW <= 176 && sn.segW > 40,
      JSON.stringify(sn));
    ck('字幕菜单: 封顶之后自己滚(overflow-y:auto, 内容高于面板)',
      !sr2.missing && sr2.scrollStyle === 'auto' && sr2.canScroll === true && sr2.scrolledTo > 0,
      JSON.stringify(sr2));
    ck('字幕菜单: 重建(点一次字幕延迟)不许把滚动位置打回顶部',
      sr2.afterRender === sr2.scrolledTo && sr2.scrolledTo > 0,
      JSON.stringify({ 重建前: sr2.scrolledTo, 重建后: sr2.afterRender }));
    ck('字幕菜单: 滚轮落在菜单里不翻页(菜单能滚就让菜单滚)',
      sr2.idxBefore === sr2.idxAfter, JSON.stringify({ 之前: sr2.idxBefore, 之后: sr2.idxAfter }));
    ck('字幕菜单: 滚在中间时上下沿渐隐都挂(提示还有内容)',
      sr2.fadeT === true && sr2.fadeB === true, JSON.stringify({ 上沿: sr2.fadeT, 下沿: sr2.fadeB }));
    ck('字幕菜单: 方向键能翻项 + Esc 只关菜单不关灯箱',
      sr2.itemCount >= 2 && sr2.focus0 === true && sr2.focus1 === true
      && sr2.menuClosed === true && sr2.viewerStillOpen === true,
      JSON.stringify(sr2));
    ck('字幕菜单: 宽度贴着内容(短的不再写死 260), 超长内容才吃到 260 的封顶',
      sr2.wShort > 30 && sr2.wShort <= 150 && sr2.wLong >= 240 && sr2.wLong <= 280
      && sr2.wShort < sr2.wLong,
      JSON.stringify({ 短内容: sr2.wShort, 长内容: sr2.wLong }));
    /* 外挂字幕那一行长得一模一样的问题(2026-10-18 用户贴图): 17 个 x.chs.srt / x.cht.srt 全长名字,
       一律尾部省略号 -> 每行都是同一个前缀. 现在只显示"能区分的那一截", 完整名放 title. */
    ck('外挂字幕: 菜单里只显示能区分的那一截(剪掉和视频同名的前缀), 完整名在 title',
      s4.extRow && /^zh\.srt/.test(s4.extRow.t) && s4.extRow.title === '片段.zh.srt',
      JSON.stringify(s4.extRow));
    ck('外挂字幕标签(纯函数 5 个用例): 视频名前缀 / 退到公共前缀 / 只余扩展名时不剪 / 剪不动原样 / 单个不剪',
      JSON.stringify(sx) === JSON.stringify({
        base: ['chs.srt', 'cht.srt'],
        common: ['A.chs.srt', 'B.cht.srt'],
        same: ['movie.srt'],
        none: ['a.srt', 'b.srt'],
        single: ['X.only.srt'],
      }),
      JSON.stringify(sx));
    /* 移动端那个"按住想滚, 结果一碰就选中"(2026-10-18 用户报的): activation 从 pointerdown 换成 click. */
    ck('字幕菜单: **按下不选中**(pointerdown 什么都不该发生), 抬手(click)才生效',
      !sr3.missing && sr3.afterDown.open === true && sr3.afterDown.offset === sr3.before
      && Math.abs(sr3.afterClick.offset - (sr3.before + sr3.delta)) < 0.001,
      JSON.stringify(sr3));
    ck('字幕菜单: 点面板外面就关掉(灯箱不关那层)',
      sr3.closedByOutside === true && sr3.viewerStillOpen === true,
      JSON.stringify({ 关菜单: sr3.closedByOutside, 灯箱还开着: sr3.viewerStillOpen }));
    ck('字幕菜单: 点那颗按钮时"按下不先关, 抬手才关"(否则 click 会把它又打开, 像点了没反应)',
      sr3.keptOnBtnDown === true && sr3.closedByBtn === true,
      JSON.stringify({ 按下后还开着: sr3.keptOnBtnDown, 抬手后关了: sr3.closedByBtn }));
    ck('音轨:点第 2 条真的走 switchAudio(重建后 vAudioIdx=1)',
      s4.clicked === true && s4.menuClosed === true && s5.idx === 1, JSON.stringify([s4.clicked, s5]));
    ck('音轨:切换后带 audio=1 重问 fileinfo(否则面板/按钮还是轨 0 的口径)',
      hits.some((h) => /^\/api\/fileinfo\?rel=.*&audio=1$/.test(h)), JSON.stringify(hits.slice(-8)));
    ck('音轨:播放地址也带上了 audio=1(选音轨 2 必须走转封装)',
      hits.some((h) => h === '/api/play?audio=1'), JSON.stringify(hits.slice(-8)));
    ck('音轨:切换后字幕自动重挂(切音轨不该把正在看的字幕弄丢);vResume 已消费干净',
      s5.subActive === true && s5.tracks >= 1 && s5.resume === null, JSON.stringify(s5));

    /* ---------------- 灯箱字幕菜单三项控件尺寸 (T-20261225-01) ----------------
       单开一趟: 1280 桌面, 721/720 断点两侧, 361x794 手机, 176x700 极窄;
       每个视口都量"仅字幕"与"字幕/音轨"两种状态.
       本趟传 realScrollbars: true(不加 --hide-scrollbars), 否则经典横向滚动条会被隐藏,
       hScroll <= 0.5 的断言就测不到 11px 横向滚动条回归; 桌面 menuW 184-188 同时锁定纵向滚动条确实占位. */
    const sizeRun = await withChrome(async ({ S, EV }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await sleep(2500);
      const out = {};
      out.d1280 = await EV(SUB_SIZE_PROBE);
      for (const v of [['d721', 721, 900], ['d720', 720, 900], ['m361', 361, 794], ['n176', 176, 700]]) {
        await S('Emulation.setDeviceMetricsOverride', { width: v[1], height: v[2], deviceScaleFactor: 1, mobile: false });
        await sleep(260);
        out[v[0]] = await EV(SUB_SIZE_PROBE);
      }
      return out;
    }, { realScrollbars: true });
    const sz = sizeRun || {};
    const s1280 = sz.d1280 || {};
    const s721 = sz.d721 || {};
    const s720 = sz.d720 || {};
    const s361 = sz.m361 || {};
    const s176 = sz.n176 || {};
    const onlyOf = (x) => x.only || {};
    const mixedOf = (x) => x.mixed || {};
    /* selftest 以 ?player=native 运行: 按 T-20261227-01 S7, 原生回退隐藏位置行, 菜单只剩 2 行 .vseg:
       [0]=字幕延迟, [1]=字幕大小 [- ↺ +]. 自建模式的三行由 test/subtitlepos.mjs 覆盖. */
    const segsOf = (x) => onlyOf(x).segs || [];
    const segWidths = (x) => segsOf(x).map((s) => s.w);
    const allSegH = (x, hv) => segsOf(x).length === 2 && segsOf(x).every((s) => s.h === hv
      && (s.cells || []).length === 3 && s.cells.every((c) => c.h === hv));
    if (process.env.SELFTEST_SHOW_SIZE) console.log('SIZE=' + JSON.stringify(sz));
    ck('字幕菜单尺寸: 仅字幕时桌面 .vseg 宽度 >= 160px, 两行同宽(原生回退, 桌面 1280)',
      !s1280.missing && segsOf(s1280).length === 2
      && segsOf(s1280).every((s) => s.w >= 160 && s.w <= 176)
      && Math.abs(segsOf(s1280)[0].w - segsOf(s1280)[1].w) <= 0.2
      && onlyOf(s1280).overflowX === false
      && onlyOf(s1280).hScroll <= 0.5 && onlyOf(s1280).overflowXStyle === 'hidden'
      && onlyOf(s1280).menuW >= 184 && onlyOf(s1280).menuW <= 188,
      JSON.stringify({ widths: segWidths(s1280), menuW: onlyOf(s1280).menuW, overflowX: onlyOf(s1280).overflowX,
        hScroll: onlyOf(s1280).hScroll, overflowXStyle: onlyOf(s1280).overflowXStyle }));
    ck('字幕菜单尺寸: 仅字幕桌面两行三格等分(约 56px), 文案完整无省略, 面板不超 260px 上限',
      segsOf(s1280).length === 2
      && segsOf(s1280).every((s) => (s.cells || []).length === 3
        && s.cells.every((c) => c.w >= 52 && c.w <= 60 && c.clipped === false && c.text.length > 0))
      && segsOf(s1280)[0].cells.map((c) => c.text).join('|') === '-0.5s|↺|+0.5s'
      && segsOf(s1280)[1].cells.map((c) => c.text).join('|') === '-|↺|+'
      && onlyOf(s1280).menuW <= 260,
      JSON.stringify(segsOf(s1280).map((s) => s.cells)));
    ck('字幕菜单尺寸: 仅字幕桌面行高 32px(普通行与分段按钮一致), 标题 padding-bottom 4px, 字号 11px, 左右 12px, 读数间距 5px',
      onlyOf(s1280).rowH === 32 && allSegH(s1280, 32)
      && onlyOf(s1280).headPadBottom === '4px' && onlyOf(s1280).headFont === '11px'
      && onlyOf(s1280).headPadLeft === '12px' && onlyOf(s1280).headPadTop === '6px'
      && onlyOf(s1280).vvMarginLeft === '5px',
      JSON.stringify({ rowH: onlyOf(s1280).rowH, segH: segsOf(s1280).map((s) => s.h),
        headPadBottom: onlyOf(s1280).headPadBottom, headPadTop: onlyOf(s1280).headPadTop,
        headFont: onlyOf(s1280).headFont, headPadLeft: onlyOf(s1280).headPadLeft, vv: onlyOf(s1280).vvMarginLeft }));
    /* 桩里的长音轨标签比方案合成夹具(174.7px)更长, 会把面板撑到 241.7px; 这里钉的是
       "长音轨行仍能撑宽, 168px 下限不封顶, 三行同宽, 不超 260px", 而不是某个固定宽度. */
    ck('字幕菜单尺寸: 字幕/音轨场景无回归(长音轨行仍撑宽面板, 分段控件不被 168px 下限限制, 两行同宽且不超 260px)',
      mixedOf(s1280).segN === 2
      && (mixedOf(s1280).segs || []).every((s) => s.w > 176 && s.w <= 252 && s.h === 32)
      && Math.abs((mixedOf(s1280).segs[0] || {}).w - (mixedOf(s1280).segs[1] || {}).w) <= 0.2
      && mixedOf(s1280).menuW > onlyOf(s1280).menuW && mixedOf(s1280).menuW <= 260
      && mixedOf(s1280).rowH === 32 && mixedOf(s1280).overflowX === false && mixedOf(s1280).hScroll <= 0.5,
      JSON.stringify({ widths: (mixedOf(s1280).segs || []).map((s) => s.w), menuW: mixedOf(s1280).menuW,
        onlyMenuW: onlyOf(s1280).menuW, rowH: mixedOf(s1280).rowH, overflowX: mixedOf(s1280).overflowX,
        hScroll: mixedOf(s1280).hScroll }));
    ck('字幕菜单尺寸: 721px 仍走桌面档(32px), 720px 起整菜单按钮 44px(普通行与分段按钮一致)',
      onlyOf(s721).rowH === 32 && allSegH(s721, 32)
      && onlyOf(s720).rowH === 44 && allSegH(s720, 44)
      && mixedOf(s720).rowH === 44 && mixedOf(s720).segN === 2
      && (mixedOf(s720).segs || []).every((s) => s.h === 44 && s.cells.every((c) => c.h === 44)),
      JSON.stringify({ d721: { rowH: onlyOf(s721).rowH, segH: segsOf(s721).map((s) => s.h) },
        d720: { rowH: onlyOf(s720).rowH, segH: segsOf(s720).map((s) => s.h) },
        mixed720: { rowH: mixedOf(s720).rowH, segH: (mixedOf(s720).segs || []).map((s) => s.h) } }));
    ck('字幕菜单尺寸: 手机 361x794 仅字幕 .vseg >= 160px 且两行同宽, 整菜单 44px, 无横向溢出',
      !s361.missing && onlyOf(s361).vw === 361
      && segsOf(s361).length === 2
      && segsOf(s361).every((s) => s.w >= 160 && s.w <= 176 && s.h === 44
        && s.cells.length === 3 && s.cells.every((c) => c.h === 44 && c.clipped === false))
      && onlyOf(s361).rowH === 44 && onlyOf(s361).overflowX === false
      && onlyOf(s361).hScroll <= 0.5 && onlyOf(s361).headPadBottom === '4px',
      JSON.stringify({ vw: onlyOf(s361).vw, widths: segWidths(s361), menuW: onlyOf(s361).menuW,
        rowH: onlyOf(s361).rowH, segH: segsOf(s361).map((s) => s.h), hScroll: onlyOf(s361).hScroll,
        cells: segsOf(s361).map((s) => s.cells) }));
    ck('字幕菜单尺寸: 手机段其它菜单(#moreMenu)行高仍为 38px, 未被 .ov-submenu 规则误伤',
      (s361.more || {}).rowH === 38 && (s720.more || {}).rowH === 38,
      JSON.stringify({ m361: s361.more, d720: s720.more }));
    ck('字幕菜单尺寸: 176px 极窄仅字幕面板 <= 176px, .vseg <= 132px, 无横向溢出, 三格文案仍是全称',
      !s176.missing && onlyOf(s176).vw === 176
      && segsOf(s176).length === 2
      && segsOf(s176).every((s) => s.w >= 120 && s.w <= 132 && s.h === 44
        && s.cells.length === 3 && s.cells.every((c) => c.clipped === false))
      && onlyOf(s176).menuW <= 176 && onlyOf(s176).overflowX === false
      && onlyOf(s176).hScroll <= 0.5
      && segsOf(s176)[0].cells.map((c) => c.text).join('|') === '-0.5s|↺|+0.5s'
      && onlyOf(s176).rowH === 44,
      JSON.stringify({ vw: onlyOf(s176).vw, widths: segWidths(s176), menuW: onlyOf(s176).menuW,
        overflowX: onlyOf(s176).overflowX, hScroll: onlyOf(s176).hScroll, cells: segsOf(s176).map((s) => s.cells) }));

    /* ---- 取消/后台按钮行 + 角标 + 状态条 + 提示条(2026-10-16) ---- */
    ck('取消按钮:通用提示(复制链接)不再带出按钮行,也不收走控制条 -- A 的回归',
      g.barShown === false && g.controls === true && /链接已复制/.test(g.hintTx || ''),
      JSON.stringify({ barShown: g.barShown, controls: g.controls, hint: g.hintTx }));
    ck('按钮行只剩一颗:文案跟着档位切(取消转码 / 取消转封装), 收尾后不再显示',
      g.tc && g.tc.cancel === '取消转码' && g.rm && g.rm.cancel === '取消转封装'
      && g.hiddenAfterOff === true,
      JSON.stringify(g.tc) + ' / ' + JSON.stringify(g.rm));
    ck('按钮行窄屏兜底:flex-wrap:wrap(窄屏放不下就自动上下叠)',
      g.wrap === 'wrap', String(g.wrap));
    /* T-20261224-02: 任务卡片同时输出 .jbadge 与 .tag(类型角标节点按类型保留), 让位由 CSS 控制;
       这样进度角标关闭而类型角标开启时 .tag 仍可显示. 任务结束后只剩 .tag. */
    ck('卡片角标:转封装期间同时输出 .jbadge 与 .tag(CSS 让位);任务结束后只剩 .tag',
      /jbadge/.test(g.cardJob || '') && /转封装中/.test(g.cardJob || '') && /class="tag"/.test(g.cardJob || '')
      && /class="tag"/.test(g.cardIdle || '') && !/jbadge/.test(g.cardIdle || ''),
      (String(g.cardJob).match(/class="(jbadge[^"]*|tag)"/g) || []).join(',') + ' | '
      + (String(g.cardIdle).match(/class="(jbadge[^"]*|tag)"/g) || []).join(','));
    // ★ 两条 2026-10-16 的回归(修复已进代码, 这里把"以后别再犯"钉住)
    ck('转封装中:文件夹封面不消失(卡片/行还是同一批 DOM 节点, 不整块重画)',
      g.hasDirCard === true && g.cardNodesSame === true && g.coverSameNode === true
      // 必须是**真封面**(桌面端 <img> / 手机端背景图), 不能是"没封面时那个 📁 占位"
      // -- 占位前后一样也可以过上面那几条, 那样这条断言就等于没测
      && (g.coverAfter === 'img' || g.coverAfter === 'bg') && g.coverAfter === g.coverBefore,
      JSON.stringify({ 有文件夹: g.hasDirCard, 同一批节点: g.cardNodesSame, 同一个缩略图格: g.coverSameNode,
                       封面前: g.coverBefore, 封面后: g.coverAfter }));
    ck('转封装中:角标确实就地补上去了(patchJobBadges 真跑了)',
      (g.badgesAfter || 0) > (g.badgesBefore || 0),
      (g.badgesBefore || 0) + ' -> ' + (g.badgesAfter || 0) + ' rel=' + (g.vidRel || ''));
    ck('状态条:服务端取消后 ≤2 秒自己收起(有后台任务时 1.5 秒一轮)',
      g.chipOnBeforeSrvCancel === true && typeof g.chipGoneMs === 'number' && g.chipGoneMs >= 0 && g.chipGoneMs <= 2000,
      '取消前显示=' + g.chipOnBeforeSrvCancel + ' 实测收起=' + g.chipGoneMs + 'ms');
    ck('状态条:自己点"取消"这一下本地立刻摘掉(不等下一轮轮询)',
      g.chipBeforeSelf === true && g.selfBtnFound === true && g.chipAfterSelf === false && g.cancelToast === true,
      JSON.stringify({ 点前: g.chipBeforeSelf, 按钮在: g.selfBtnFound, 点后: g.chipAfterSelf, 提示: g.cancelToast }));
    ck('任务面板:有任务时出现, 计数 2 与摘要(1 进行中 + 1 排队)都对, 清空后自己收起',
      g.chipShown === true && g.chipCount === '2' && g.chipRows === 2 && g.chipQueued === 1
      && /后台任务/.test(g.chipTx || '') && /转码/.test(g.chipTx || '')
      && /1 进行中/.test(g.chipTx || '') && /1 排队/.test(g.chipTx || '')
      && g.chipAfter === false,
      JSON.stringify({ 显示: g.chipShown, 计数: g.chipCount, 行: g.chipRows, 排队: g.chipQueued,
                       收起: g.chipAfter, 文案: g.chipTx }));
    ck('提示条 div.toast:出现后按时自己消失(名字截断由 truncMid 负责)',
      (g.toastNow || []).some((t) => /已转好/.test(t)) && g.toastLater === 0,
      JSON.stringify([g.toastNow, g.toastLater]));

    /* ---------------- 敌意用例那一趟(第 7 趟:多任务 / 排队取消 / 切音轨×后台 / 完成提示 / 空目录) ----------------
       单开一趟新页面:这一趟要往任务表里摆"两个任务 + 排队"这些别的趟不该有的状态,
       混进 BG_PROBE 会把前面那些断言的前提搅掉. */
    const advRun = await withChrome(async ({ S, EV }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await sleep(2500);
      return EV(ADV_PROBE);
    });
    const av = advRun || {};
    // 想看这一趟量到的**原始数字**(毫秒数 / 状态条文案 / 角标清单)就带上 SELFTEST_SHOW_ADV=1:
    // 这几条断言里有两条是掐表的, 只报"过/不过"看不出余量够不够.
    if (process.env.SELFTEST_SHOW_ADV) console.log('ADV=' + JSON.stringify(av));
    ck('敌意:这一趟拿到的目录里确实有两部视频(否则下面的角标断言是空的)',
      /片段\.mp4/.test(JSON.stringify(av.listRels || [])) && /纪录片/.test(JSON.stringify(av.listRels || [])),
      JSON.stringify(av.listRels));
    ck('任务面板:两条任务 -> 计数 2, 摘要写 "1 进行中 · 1 排队", 在跑那条带 45% 进度',
      av.q1shown === true && av.q1count === '2' && /1 进行中/.test(av.q1chip || '')
      && /1 排队/.test(av.q1chip || '') && /45%/.test(av.q1chip || ''),
      JSON.stringify({ 显示: av.q1shown, 计数: av.q1count, 文案: av.q1chip }));
    ck('排队:两颗角标各就各位(两个视频都在转, 不是只标了一个)',
      (av.q1badges || []).length === 2 && (av.q1badges || []).indexOf('片段.mp4') >= 0
      && (av.q1badges || []).some((r) => /纪录片/.test(r)),
      JSON.stringify(av.q1badges));
    ck('排队中取消:≤2 秒收敛成"1 进行中",排队数消失,被取消那颗角标撤掉,正在跑那颗还在',
      av.q2ms >= 0 && av.q2ms <= 2000 && /1 进行中/.test(av.q2chip || '') && !/排队/.test(av.q2chip || '')
      && (av.q2badges || []).length === 1 && av.q2activeBadge === true,
      '收敛=' + av.q2ms + 'ms | ' + av.q2chip + ' | ' + JSON.stringify(av.q2badges));
    ck('切音轨:旧任务被取消 + 切到第 2 条音轨(不再有"后台标志"这一说)',
      av.q3cancelCalled === 1 && av.q3audio === 1,
      JSON.stringify({ 取消调用: av.q3cancelCalled, 当前音轨: av.q3audio }));
    ck('切音轨:有一句说明(不是静默把用户的任务干掉)',
      (av.q3toasts || []).some((t) => /转封装任务已取消/.test(t) && /第 2 条音轨/.test(t)),
      JSON.stringify(av.q3toasts));
    ck('切音轨 × 后台任务:本地任务表不闪断(状态条在服务端确认之前不该先没了)',
      av.q3jobsBefore === 1 && av.q3jobsAfter === 1 && av.q3chipBefore === true && av.q3chipAfter === true,
      JSON.stringify({ 前: av.q3jobsBefore, 后: av.q3jobsAfter, 条前: av.q3chipBefore, 条后: av.q3chipAfter }));
    ck('取消请求打在**那条音轨**上并带上来源(from=chip)',
      hits.map((h) => decodeURIComponent(h)).some((h) => h === '/api/play/cancel?rel=片段.mp4&audio=1&from=chip'),
      JSON.stringify(hits.filter((h) => h.indexOf('/api/play/cancel') === 0).map((h) => decodeURIComponent(h)).slice(-3)));
    ck('完成提示:走底部常驻通知栏(单条 = 一行标题 + 打开/已读), 不再弹一次性 toast',
      av.d1dock === true && /已转好/.test(av.d1title || '') && /\.\.\./.test(av.d1title || '')
      && av.d1toast === 0,
      JSON.stringify({ 栏: av.d1dock, 标题: av.d1title, 一次性toast: av.d1toast }));
    ck('完成提示:同一个文件再拉一次仍只占一行, 不重复入栏',
      av.d2rows === 1 && av.d2evs === 1,
      JSON.stringify({ 行: av.d2rows, 事件: av.d2evs }));
    ck('完成提示:点[已读]后收栏, 同一个 rel 再拉回来也不重新入栏',
      av.d3btn === true && av.d3dock === false && av.d3back === false,
      JSON.stringify({ 按钮: av.d3btn, 点后: av.d3dock, 再拉: av.d3back }));
    ck('多条完成:折叠面板标题写"4 个视频已转好", 4 条全部入栏, 明细默认收起, 仍无 #toastBox',
      av.d4evs === 4 && /4 个视频已转好/.test(av.d4title || '') && av.d4multi === true
      && av.d4toasts === 0 && av.d4box === false,
      JSON.stringify({ 事件: av.d4evs, 标题: av.d4title, 折叠: av.d4multi, toast: av.d4toasts, box: av.d4box }));
    ck('空目录 / 搜索结果的回包(**不带 jobs**)不许把状态条和角标清掉',
      av.e1chip === true && av.e2chip === true && av.e3chip === true
      && av.e1badges === 1 && av.e2badges === 1 && av.e3badges === 1 && av.e3tx === av.e1tx,
      JSON.stringify({ 空目录前: av.e1chip, 空目录后: av.e2chip, 搜索后: av.e3chip,
                       角标: [av.e1badges, av.e2badges, av.e3badges], 文案没变: av.e3tx === av.e1tx }));
    /* ---------------- 第八趟: 转封装被取消那一屏 + 重新转封装(2026-10-17) ----------------
单开一个页面 + dir=rmx 那份清单(多一部需转封装的片, 见桩服务的 RMXVID):
       前面几趟的断言都建立在"片段.mp4 能直出"上, 不能把它们改成走轮询. */
    const rmxRun = await withChrome(async ({ S, EV }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await sleep(2500);
      const probe = await EV(RMX_PROBE);
      await sleep(300);
      return { probe, hits: hits.slice() };
    });
    const rp = rmxRun.probe || {};
    if (process.env.SELFTEST_SHOW_RMX) console.log('RMX=' + JSON.stringify(rp));
    const stHits = (rmxRun.hits || []).filter((h) => h.indexOf('/api/play/status') === 0 || h.indexOf('/api/play/start') === 0);
    const planHits = (rmxRun.hits || []).filter((h) => h.indexOf('/api/play/plan') === 0);
    // 桩里第 2 条是 AAC(= audio=1, 能原样复制), 第 3 条是默认轨(= audio=2)
    const PICK = '/api/play/start?audio=1&retry=1';
    ck('转封装:那一趟的清单里确实有待转封装.mkv(否则下面几条是空跑)',
      rp.idx >= 0 && (rp.rels || []).some((r) => /待转封装\.mkv$/.test(r)),
      JSON.stringify(rp.rels));
    ck('不自动开始:打开该片后先弹选择框, 且第一个 status 请求是"点了按钮"那次(带 retry=1)',
      (rp.a || {}).choose === true
      && (rp.a || {}).pct === '' && (rp.a || {}).convert === false && (rp.a || {}).cancelled === false
      && planHits.length >= 1
      && stHits.length >= 1 && stHits[0] === PICK,
      JSON.stringify({ 选择框: (rp.a || {}).choose, plan: planHits, status: stHits.slice(0, 3) }));
    ck('选择框文案:片名 + 大小与两路编码 + 服务端给的不能播原因 + 两颗按钮',
      /待转封装/.test((rp.a || {}).chooseName || '')
      && /2\.9 MB|3\.0 MB|2\.86 MB/.test((rp.a || {}).chooseMeta || '')
      && /H\.264/.test((rp.a || {}).chooseMeta || '') && /AC-3/.test((rp.a || {}).chooseMeta || '')
      && /AC-3/.test((rp.a || {}).chooseWhy || '')
      && (rp.a || {}).chooseUse === '使用转封装'
      && (rp.a || {}).chooseOpen === '外部播放器',
      JSON.stringify({ name: (rp.a || {}).chooseName, meta: (rp.a || {}).chooseMeta,
                       why: (rp.a || {}).chooseWhy, use: (rp.a || {}).chooseUse }));
    /* ---------------- 音轨按钮(2026-10-18, fixlist 10.3 第二步 / 10.7) ----------------
       三条轨: 1 中文国语 AC-3(非默认) / 2 中文 AAC(copy=true) / 3 英语 AC-3(**默认**) */
    ck('选择框把音轨画成按钮: 三条轨各一行, 行号/正文/badge 各就各位',
      (rp.a || {}).chooseHasAudio === true && (rp.a || {}).chooseRows.length === 3
      && JSON.stringify((rp.a || {}).chooseRows.map((r) => [r.n, r.t, r.b])) === JSON.stringify([
        ['音轨 1', '· 中文 · 国语 · AC-3 5.1', '转 AAC'],
        ['音轨 2', '· 中文 · AAC 2.0', '无损'],
        ['音轨 3', '· 英语 · AC-3 5.1', '默认/转 AAC'],
      ])
      && !/undefined|NaN|\[object/.test(JSON.stringify((rp.a || {}).chooseRows)),
      JSON.stringify((rp.a || {}).chooseRows));
    ck('音轨行 title 带完整说法(编码 + 码率 + 无损/有损), 手机上长按能看到',
      (rp.a || {}).chooseRows.length === 3
      && (rp.a || {}).chooseRows.every((r) => /^音轨 \d+ · /.test(r.tt) && /(kbps|Mbps)/.test(r.tt))
      && /640kbps/.test((rp.a || {}).chooseRows[0].tt || '')
      && /无损/.test((rp.a || {}).chooseRows[1].tt || ''),
      JSON.stringify((rp.a || {}).chooseRows.map((r) => r.tt)));
    ck('预选默认轨: 打开就选中第 3 条(作者标的默认), 而且是为它多取了一次 plan(audio=0 -> audio=2)',
      (rp.a || {}).chooseSel === 2
      && (rp.a || {}).chooseRows.filter((r) => r.on).length === 1
      && (rp.planHits || []).slice(0, 2).join(' ') === '/api/play/plan?audio=0 /api/play/plan?audio=2'
      && (rp.statusHitsSoFar || []).length === 0,
      JSON.stringify({ 选中: (rp.a || {}).chooseSel, plan: (rp.planHits || []).slice(0, 3),
                       status: (rp.statusHitsSoFar || []).length }));
    ck('点第 2 条音轨: 高亮换过去 + 原因行跟着刷新(AC-3 -> mkv), 而且**一个 status 都不发**',
      (rp.a2 || {}).chooseSel === 1 && (rp.a2 || {}).choose === true
      && /mkv/i.test((rp.a2 || {}).chooseWhy || '')
      && !/AC-3/.test((rp.a2 || {}).chooseWhy || '')
      && (rp.pickHits || []).length === 0
      && (rp.pickPlanHits || []).join(' ') === '/api/play/plan?audio=1',
      JSON.stringify({ 选中: (rp.a2 || {}).chooseSel, why: (rp.a2 || {}).chooseWhy,
                       那一刻的请求: rp.pickHits, plan: rp.pickPlanHits }));
    ck('预选默认轨的兜底规则(纯函数 6 个用例): 默认轨 -> 无 def 回第 1 条 -> 多条 def 取最前 -> 空数组 -> 第 1 条本来就是默认 -> 默认那条编码读不出来也回第 1 条',
      JSON.stringify(rp.pick) === JSON.stringify([2, 0, 1, 0, 0, 0]),
      JSON.stringify(rp.pick));
    ck('点[使用转封装] -> 请求带 retry=1 + 进进度行 + 选择框收起',
      stHits.some((h) => h === PICK)
      && (rp.b || {}).choose === false && (rp.b || {}).convert === true
      && /%/.test((rp.b || {}).pct || ''),
      JSON.stringify({ status: stHits.slice(0, 3), b: rp.b }));
    ck('转封装:被取消时**不许**出现"正在重新开始"那句(自动重开已删)',
      (rp.hints || []).length >= 0 && (rp.hints || []).every((h) => !/正在重新开始/.test(h)),
      JSON.stringify(rp.hints));
    ck('转封装:取消屏出现, 且按钮行**同时**收掉(不许留一颗点了没反应的按钮)',
      (rp.c || {}).cancelled === true && (rp.c || {}).convert === false && (rp.c || {}).hint === '',
      JSON.stringify(rp.c));
    ck('转封装:取消屏文案动态(本次=转封装)+ 带服务端给的原因 + 按钮"重新转封装"',
      /转封装任务已取消/.test((rp.c || {}).cancelledTxt || '')
      && /你在设置页取消了这次的转封装/.test((rp.c || {}).cancelledTxt || '')
      && /转出的文件已删除,\s*不留残件/.test((rp.c || {}).cancelledTxt || '')
      && rp.retryBtn === '重新转封装',
      JSON.stringify({ txt: (rp.c || {}).cancelledTxt, btn: rp.retryBtn }));
    ck('转封装:点[重新转封装] -> 请求带 retry=1(服务端只认它) + 界面回到进度行',
      stHits.filter((h) => h === PICK).length >= 2
      && (rp.d || {}).cancelled === false && (rp.d || {}).convert === true,
      JSON.stringify({ status: stHits.slice(-4), d: rp.d }));
    /* ---------------- 三颗按钮(2026-10-18 用户定: 布局 B, 一主两小) ----------------
       取消卡: [重新转封装] + [回到选择] [我知道了]
       失败卡: [再试一次]   + [回到选择] [返回列表]
       "我知道了"和"按返回键走掉"是两件事: 前者会 POST /api/play/ack 清记录, 后者什么都不改变. */
    const e1 = rp.e1 || {};
    const e1b = rp.e1btn || {};
    ck('取消卡三颗按钮: [重新转封装] + 第二行 [回到选择] [我知道了], 那一行是显示的',
      e1.cancelled === true && e1b.retry === '重新转封装' && e1b.alt === '回到选择'
      && e1b.done === '我知道了' && e1.canFoot === true,
      JSON.stringify(e1b) + ' foot=' + e1.canFoot);
    ck('取消卡 [回到选择] -> 选择屏回来, 而且**一个请求都不发**(不重问 plan: 重问会被 cancelled 弹回取消卡)',
      (rp.e2 || {}).choose === true && (rp.e2 || {}).cancelled === false
      && (rp.e2Hits || []).length === 0,
      JSON.stringify({ 选择屏: (rp.e2 || {}).choose, 取消卡: (rp.e2 || {}).cancelled, 那一刻的请求: rp.e2Hits }));
    ck('回选后再点 [使用] -> 带 retry=1 回到进度行(起任务的唯一入口仍然在选择屏)',
      (rp.e3 || {}).convert === true && (rp.e3 || {}).choose === false
      && (rp.e3Hits || []).some((h) => h === PICK),
      JSON.stringify({ 进度: (rp.e3 || {}).convert, status: rp.e3Hits }));
    const f1 = rp.f1 || {};
    const f1b = rp.f1btn || {};
    ck('失败卡三颗按钮: [再试一次] + [回到选择] + [返回列表](三颗由 finalFail 挂上, 不是直接调渲染原语)',
      f1.cancelled === true && f1.canFail === true && f1b.retry === '再试一次'
      && f1b.alt === '回到选择' && f1b.done === '返回列表' && f1.canFoot === true,
      JSON.stringify(f1b) + ' fail=' + f1.canFail);
    ck('失败卡 [返回列表] -> 灯箱退出去, 而且不发任何 status 请求',
      (rp.f2 || {}).viewerOpen === false && (rp.f2 || {}).cancelledShown === false
      && (rp.f2Hits || []).filter((h) => h.indexOf('/api/play/status') === 0 || h.indexOf('/api/play/start') === 0).length === 0,
      JSON.stringify({ f2: rp.f2, 那一刻的请求: rp.f2Hits }));
    ck('C1: 取消记录还在时重新打开这部片 -> 落取消卡(不是选择屏)',
      (rp.g1 || {}).cancelled === true && (rp.g1 || {}).choose === false,
      JSON.stringify({ 取消卡: (rp.g1 || {}).cancelled, 选择屏: (rp.g1 || {}).choose }));
    ck('没有选择屏快照时 [回到选择]: 现问一次 plan(它也回 cancelled)仍然弹选择屏, 不许被弹回取消卡',
      (rp.g2 || {}).choose === true && (rp.g2 || {}).cancelled === false,
      JSON.stringify({ 选择屏: (rp.g2 || {}).choose, 取消卡: (rp.g2 || {}).cancelled }));
    ck('[我知道了] -> 发一条 /api/play/ack + 关灯箱(和"按返回键走掉"不是一回事)',
      (rp.g3 || {}).cancelled === true && ((rp.g3 || {}).canDone === '我知道了')
      && (rp.g4 || {}).viewerOpen === false && (rp.g4 || {}).cancelledShown === false
      && (rp.g4Hits || []).some((h) => h.indexOf('/api/play/ack') === 0),
      JSON.stringify({ 第三颗: (rp.g3 || {}).canDone, g4: rp.g4, 那一刻的请求: rp.g4Hits }));
    ck('[我知道了] 之后重新打开这部片 -> 选择屏(取消记录真的被清掉, 这是 C1 的另一半)',
      (rp.g5 || {}).choose === true && (rp.g5 || {}).cancelled === false,
      JSON.stringify({ 选择屏: (rp.g5 || {}).choose, 取消卡: (rp.g5 || {}).cancelled }));
    // 就绪相位(2026-10-18): 这一条专门守 `remuxUrl` 那个坑 -- 它以前是卡片创建时拼的常量,
    // 于是"轮询按 ai=2 转, 播的时候地址还是 ai=0"(选了第 3 条播出第 1 条, 还多起一个任务).
    ck('就绪相位: 重新打开仍预选默认轨(第 3 条), 点第 2 条后 <video> 要的地址是 audio=1(不许 0/2)',
      (rp.r0 || {}).chooseSel === 2 && (rp.r1 || {}).chooseSel === 1
      && (rp.playDelta || []).length >= 1
      && (rp.playDelta || []).every((h) => /audio=1$/.test(h)),
      JSON.stringify({ r0: (rp.r0 || {}).chooseSel, r1: (rp.r1 || {}).chooseSel, play: rp.playDelta }));
    ck('转封装:转封装中 / 取消屏上都不许有原生控制条(用户报的:取消后冒出一条播放控件)',
      (rp.b || {}).controls === false && (rp.c || {}).controls === false,
      JSON.stringify({ 转封装中: (rp.b || {}).controls, 取消屏: (rp.c || {}).controls }));
    ck('转封装:真有第一帧时控制条要回来(合成一次 loadeddata 量的)',
      rp.controlsBeforeLoaded === false && rp.controlsAfterLoaded === true,
      JSON.stringify({ 第一帧前: rp.controlsBeforeLoaded, 第一帧后: rp.controlsAfterLoaded }));
    ck('排队态卡: 位次 / 等谁转完 + 它的百分比 / 时间, 而且说明行已移除',
      /排队中/.test((rp.w || {}).pct || '')
      && /第 3 位\(前面 2 个\)/.test((rp.w || {}).pct || '')
      && /待转封装/.test((rp.w || {}).pct || '')
      && /45%/.test((rp.w || {}).pct || '')
      && /至少 2 分钟/.test((rp.w || {}).pct || '')
      && /^$/.test((rp.w || {}).hint || ''),
      JSON.stringify({ 进度行: (rp.w || {}).pct, 说明行: (rp.w || {}).hint }));
    ck('片名清洗: 发布站式文件名 -> "片名 (年份)"(7 个用例)',
      JSON.stringify(rp.names) === JSON.stringify([
        '示例影片 (2023)', '示例影片 (2002)', '示例影片2 (2023)', 'Anime S01E03',
        '1917 (2019)', '测试', 'Some Movie (2020)',
      ]),
      JSON.stringify(rp.names));
    ck('直链面板:没有产物时只有一行 ⚠️(不许说"已转成 AAC(有损)/已有损耗")',
      (rp.panel || {}).shown === true
      && /浏览器无法播放 AC-3 音轨/.test((rp.panel || {}).hint || '')
      && !/已转成|已有损耗|已重编码/.test((rp.panel || {}).hint || '')
      && (rp.panel || {}).hint.split('\n').filter(Boolean).length === 1,
      JSON.stringify((rp.panel || {}).hint));
    ck('直链面板:标题改成"使用外部播放器打开" + 那行"名字/钥匙/右键可复制"已经删掉 + 两颗按钮',
      (rp.panel || {}).title === '使用外部播放器打开'
      && (rp.panel || {}).anchor === false
      && JSON.stringify((rp.panel || {}).buttons) === JSON.stringify(['复制链接', '关闭']),
      JSON.stringify({ 标题: (rp.panel || {}).title, 旧链接: (rp.panel || {}).anchor, 按钮: (rp.panel || {}).buttons }));
    ck('直链面板:[关闭] 之后(没有可看的东西)灯箱要退出去, 不许留一个黑灯箱',
      (rp.afterClose || {}).panelHidden === true && (rp.afterClose || {}).viewerOpen === false,
      JSON.stringify(rp.afterClose));
    /* ---------------- T-20261228-05: 任务归属与完成通知栏的真实页面回归 ----------------
       R1: 全新页面 (无本地任务) 首次加载必须拉一次 /api/play/jobs, 才能看到别人任务的只读文件角标;
           A 在任务进行中重载后, 任务消失时要补查完成事件并进底部通知栏 (#doneDock).
       N2: 非发起客户端跟随进度时没有取消按钮, 切音轨只停本地轮询, 不发 cancel, 不弹"已取消", 不落取消屏. */
    const stubBase = 'http://127.0.0.1:' + port;
    const setStubJobs = (jobs) => fetch(stubBase + '/api/__test/playjobs', {
      method: 'POST', body: JSON.stringify({ jobs, queue: 0, active: jobs.length, max: 1 }),
    });
    const OWNED_SNAP = `JSON.stringify({
      jobs: jobsByRel.size, mine: myJobsByRel.size,
      chip: !!(document.getElementById('bgChip') && document.getElementById('bgChip').classList.contains('show')),
      badges: (function(){ var h = document.querySelector('#vgridcards [data-i]') ? 'vgridcards' : 'vlistrows';
        var list = state.list || []; var res = [];
        var nodes = document.querySelectorAll('#' + h + ' [data-i]');
        for (var i = 0; i < nodes.length; i++) { var e = list[Number(nodes[i].dataset.i)];
          if (e && nodes[i].querySelector('.jbadge, .jbadge-inline')) res.push(e.rel); }
        return res; })(),
      toast: (function(){ var t = document.getElementById('toast'); return (t && !t.hidden) ? String(t.textContent || '') : ''; })(),
      dock: (function(){ var d = document.getElementById('doneDock');
        if (!d || !d.classList.contains('show')) return '';
        var t = d.querySelector('.done-title') || d.querySelector('#doneHdTitle');
        return t ? String(t.textContent || '') : ''; })(),
      toastNodes: document.querySelectorAll('#toast').length,
      cid: playClientId()
    })`;
    const ownedRun = await withChrome(async ({ S, EV, waitStyled }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      const out = {};
      // 先清掉前几趟留在桩服务里的完成事件, 否则页面一打开就把旧账全拉进通知栏
      await fetch(stubBase + '/api/__test/playdone?clear=1');
      // (a) 全新页面 (localStorage 为空), 服务端只有别人发起的任务 (mine:false)
      await setStubJobs([{ rel: '片段.mp4', tier: 1, pct: 45, stage: '复制音轨', audioIdx: 0, mine: false }]);
      await S('Page.navigate', { url });
      await waitStyled('owned-a');
      let a = null;
      for (let i = 0; i < 24; i++) { await sleep(150); a = JSON.parse(await EV(OWNED_SNAP)); if (a.jobs === 1) break; }
      out.a = a;
      // (b) 同一浏览器 (同一 clientId) 重新打开, 服务端任务归我 (mine:true) -> 状态条出现
      await setStubJobs([{ rel: '片段.mp4', tier: 1, pct: 45, stage: '复制音轨', audioIdx: 0, mine: true }]);
      await S('Page.navigate', { url });
      await waitStyled('owned-b');
      let b = null;
      for (let i = 0; i < 24; i++) { await sleep(150); b = JSON.parse(await EV(OWNED_SNAP)); if (b.mine === 1 && b.chip) break; }
      out.b = b;
      // (c) 任务完成: 从 jobs 消失 + 完成事件可查 -> 轮询发现自己的任务消失, 补查并进底部通知栏
      await fetch(stubBase + '/api/__test/playdone?name=' + encodeURIComponent('片段.mp4') + '&at=5000&now=6000');
      await setStubJobs([]);
      let c = null;
      for (let i = 0; i < 40; i++) {
        await sleep(150);
        c = JSON.parse(await EV(OWNED_SNAP));
        if (/已转好/.test(c.dock)) break;
      }
      out.c = c;
      return out;
    });
    const ov = ownedRun || {};
    ck('任务归属 R1: 全新页面无本地任务时首次加载仍拉取全局任务, 显示别人的只读文件角标, 但不显示自己的状态条',
      (ov.a || {}).jobs === 1 && (ov.a || {}).mine === 0 && (ov.a || {}).chip === false
      && ((ov.a || {}).badges || []).indexOf('片段.mp4') >= 0 && /^[a-f0-9]{16,64}$/i.test((ov.a || {}).cid || ''),
      JSON.stringify(ov.a));
    ck('任务归属 R1: A 在任务进行中重新打开页面后仍认领自己的任务 (状态条可见, 同一 clientId)',
      (ov.b || {}).jobs === 1 && (ov.b || {}).mine === 1 && (ov.b || {}).chip === true
      && (ov.b || {}).cid === (ov.a || {}).cid,
      JSON.stringify({ a: { cid: (ov.a || {}).cid, mine: (ov.a || {}).mine }, b: ov.b }));
    ck('任务归属 R1: A 重载后任务完成 -> 轮询发现自己的任务消失, 补查完成事件并入通知栏',
      (ov.c || {}).jobs === 0 && (ov.c || {}).mine === 0 && /已转好/.test((ov.c || {}).dock || '')
      && /片段/.test((ov.c || {}).dock || '') && (ov.c || {}).toastNodes === 1,
      JSON.stringify(ov.c));
    await setStubJobs([]);
    await fetch(stubBase + '/api/__test/playdone?clear=1');

    /* N2: 非发起客户端 (owned:false) 跟随进度 -> 无取消按钮; 切音轨只停本地轮询, 不发 cancel, 不弹"已取消", 不落取消屏. */
    const RMX_OWNED_PROBE = `(async function(){
      var out = {};
      var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      try { await load('rmx', { fromHistory: false }); } catch (e) { out.loadErr = String(e); }
      var items = state.items || [];
      var idx = items.findIndex(function (e) { return e.kind === 'video' && e.rel === '待转封装.mkv'; });
      out.idx = idx;
      if (idx < 0) return out;
      openViewer(items, idx);
      await sleep(1400);
      var rows = document.querySelectorAll('#vcAudios [data-audio]');
      if (rows.length >= 2) rows[1].click();
      await sleep(1000);
      var use = document.getElementById('vcUse');
      if (use) use.click();
      await sleep(1800);
      var bar = document.getElementById('vConvert');
      out.pct = (function(){ var p = document.getElementById('vPct'); return !!(p && p.classList.contains('show')); })();
      out.kind = convertKind;
      out.barShown = !!(bar && bar.classList.contains('show'));
      out.cancelText = (bar && bar.querySelector('#vCancel')) ? String(bar.querySelector('#vCancel').textContent || '') : '';
      out.chip = !!(document.getElementById('bgChip') && document.getElementById('bgChip').classList.contains('show'));
      out.audioBefore = vAudioIdx;
      var mk = await (await fetch('/api/__test/hits')).json();
      var t = document.getElementById('toast'); if (t) { t.hidden = true; t.textContent = ''; }
      switchAudio(0);
      await sleep(1300);
      var after = await (await fetch('/api/__test/hits?from=' + mk.total)).json();
      out.cancelHits = (after.slice || []).filter(function (h) { return h.indexOf('/api/play/cancel') === 0; });
      var t2 = document.getElementById('toast');
      out.toast = (t2 && !t2.hidden) ? String(t2.textContent || '') : '';
      out.audio = vAudioIdx;
      out.cancelledScreen = (function(){ var c = document.getElementById('vCancelled'); return !!(c && c.classList.contains('show')); })();
      var bar2 = document.getElementById('vConvert');
      out.kindAfter = convertKind;
      out.barShownAfter = !!(bar2 && bar2.classList.contains('show'));
      out.pctAfter = (function(){ var p = document.getElementById('vPct'); return !!(p && p.classList.contains('show')); })();
      return out;
    })()`;
    await fetch(stubBase + '/api/__test/playowned?on=0');
    const nonOwnerRun = await withChrome(async ({ S, EV, waitStyled }) => {
      await S('Emulation.setUserAgentOverride', { userAgent: DESKTOP_UA });
      await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await S('Page.navigate', { url });
      await waitStyled('nonowner');
      const non = await EV(RMX_OWNED_PROBE);
      await fetch(stubBase + '/api/__test/playowned?on=1');
      await S('Page.navigate', { url });
      await waitStyled('ownerctl');
      await sleep(300);
      const own = await EV(RMX_OWNED_PROBE);
      return { non, own };
    });
    await fetch(stubBase + '/api/__test/playowned?on=1');
    await fetch(stubBase + '/api/__test/playcancel?on=0');
    const no = (nonOwnerRun || {}).non || {};
    const oc = (nonOwnerRun || {}).own || {};
    ck('任务归属 N2: 非发起客户端跟随进度 -> 不显示取消按钮, convertKind 为空, 进度仍可见',
      no.idx >= 0 && no.pct === true && no.kind === '' && no.barShown === false && no.cancelText === '',
      JSON.stringify({ idx: no.idx, pct: no.pct, kind: no.kind, barShown: no.barShown, cancelText: no.cancelText, err: no.loadErr }));
    ck('任务归属 N2: 非发起客户端切音轨 -> 不发 cancel 请求, 不弹"已取消", 不落取消屏, 切音轨流程照常走',
      (no.cancelHits || []).length === 0 && !/已取消/.test(no.toast || '') && no.audioBefore === 1 && no.audio !== no.audioBefore && no.cancelledScreen === false
      && no.kindAfter === '' && no.barShownAfter === false,
      JSON.stringify({ cancelHits: no.cancelHits, toast: no.toast, audioBefore: no.audioBefore, audio: no.audio, cancelled: no.cancelledScreen, kindAfter: no.kindAfter }));
    ck('任务归属 N2 对照: 发起客户端 (owned:true) 仍有取消按钮 "取消转封装", 切音轨会发 cancel',
      oc.idx >= 0 && oc.pct === true && oc.kind === 'remux' && oc.barShown === true && oc.cancelText === '取消转封装'
      && (oc.cancelHits || []).length === 1,
      JSON.stringify({ idx: oc.idx, pct: oc.pct, kind: oc.kind, barShown: oc.barShown, cancelText: oc.cancelText, cancelHits: oc.cancelHits }));
    /* ---------------- 移动端"模拟真机"排版检查(2026-10-17) ----------------
       直接复用本趟的桩服务(端口随机), 用 Chrome 设备模拟跑 test/mobilecheck.mjs:
       它自己会在页面里拦 plan/status, 所以**不真起任务**. 两条都跑, 失败一条就算自检失败.
       ⚠ 用 __dirname 定位, 不用 cwd: 自检可以从仓库外的任意目录启动, 那时相对路径会指空,
         子进程起不来, 这一段就只剩一句"没结果"(不报错, 只是静默少跑). */
    for (const mode of ['progress', 'queue', 'cancel', 'fail']) {
      // ⚠ 必须用异步 spawn: 本进程里还跑着桩服务, spawnSync 会**阻塞事件循环** -> 子进程请求没人应 -> ETIMEDOUT
      const out = await new Promise((resolve) => {
        const ch = spawn(process.execPath, [path.join(__dirname, 'mobilecheck.mjs'), mode], {
          env: { ...process.env, BASE: url, DIR: 'rmx' }, stdio: ['ignore', 'pipe', 'pipe'],
        });
        let buf = '';
        ch.stdout.on('data', (d) => { buf += d; });
        ch.stderr.on('data', (d) => { buf += d; });
        const t = setTimeout(() => { try { ch.kill(); } catch (_) {} }, 90000);
        ch.on('close', () => { clearTimeout(t); resolve(buf); });
      });
      const m = /通过 (\d+) 条, 失败 (\d+) 条/.exec(out);
      if (m) {
        pass += Number(m[1]);
        if (Number(m[2]) > 0) fails.push('移动端排版(' + mode + '): 失败 ' + m[2] + ' 条');
        ck('移动端排版(' + mode + '): 模拟真机 361x614 的卡片几何', Number(m[2]) === 0, out.split('\n').slice(-6).join(' | '));
      } else {
        fails.push('移动端排版(' + mode + '): 没结果 out=' + out.slice(0, 200).replace(/\s+/g, ' '));
      }
    }
  } finally {
    srv.close();
  }

  console.log('缩略图版式自检:' + pass + ' PASS / ' + fails.length + ' FAIL');
  if (fails.length) { fails.forEach((f) => console.log('  FAIL ' + f)); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.error('自检跑不起来: ' + (e && e.stack || e)); process.exit(1); });
