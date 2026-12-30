/* 详情面板整改的纯函数自检(一次性工具,不改服务行为).
   为什么这么写:parseTkhdDims / mkvReadTracks 都是纯函数,直接把源码里的定义抠出来
   求值打分,不需要把整个 server.js 跑起来(它的顶层有托盘 / 配置 / 端口监听).
   抠取的区间按"函数定义顺序"整段截取,避免同一段被算两次.
   server.js / index.html 一律按"脚本自己所在的位置"定位(见下面的 ROOT),不写死绝对路径 --
   否则从别的目录跑会 ENOENT,或者静默去校验另一份安装目录里的旧源码(假阳性).
   跑法:node test\dpcheck.mjs   失败时会打印哪一条挂了并以 1 退出. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
// 项目根一律从脚本自己所在的位置推(__dirname 在 .mjs 里没有,用 import.meta.dirname),
// 和 cachecheck.mjs / perfcheck.mjs 同一套写法.⚠ 以前这里写死了 C:\Program Files\LanShelf:
// 换台机器/换个目录直接 ENOENT;而这台机器**恰好**就有那个安装目录,于是校验的是安装目录里的
// 旧源码,当前工作目录的改动根本没被看过 -- "通过 N 条"是假阳性(踩过).
const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { createMkvParser } = require(path.join(ROOT, 'src', 'mkv-parse.js'));
const { expiredCache: exp } = require(path.join(ROOT, 'src', 'auto-clean.js'));
const { normalizePathKey } = require(path.join(ROOT, 'src', 'cache-policy.js'));
const { createSubtitleService } = require(path.join(ROOT, 'src', 'subtitle-service.js'));
const { parseTkhdDims } = require(path.join(ROOT, 'src', 'mp4-parse.js'));
const { createEncoderProbe } = require(path.join(ROOT, 'src', 'encoder-probe.js'));
const { riffDuration, asfDuration, flvDuration } = require(path.join(ROOT, 'src', 'container-duration.js'));
const SRC = path.join(ROOT, 'server.js');
const src = readFileSync(SRC, 'utf8');
/* Q-06 C1: 播放领域实现 (convertPlayable 等) 已提取到 src/play-service.js. */
const PLAY_SRC = path.join(ROOT, 'src', 'play-service.js');
const playSrc = readFileSync(PLAY_SRC, 'utf8');
/* Q-06 C2: 字幕纯函数 (normStem/srtToVtt/vttNormalize/extSubCachePaths 等) 已提取到 src/subtitle-service.js,
   dpcheck 直接 require 工厂并用最小桩构造实例. */
const HTML = path.join(ROOT, 'public', 'index.html');

function once(name) {                       // 该函数在源码里只应出现一次
  const n = src.split(name).length - 1;
  if (n !== 1) throw new Error(`标记出现 ${n} 次(应为 1):${name}`);
}
/* Q-09 A3: MKV/MP4/AVI-ASF-FLV/字幕/过期判据均已迁入 src 真实模块, dpcheck 直接 require
   并注入最小桩; 仅详情面板 popstate 沙箱仍保留 new Function 行为对拍. */
const mod = createMkvParser({ readChunkSync: () => null, evictOldest: () => {}, path, rawPlayable: () => false });

const dims = parseTkhdDims;

let pass = 0;
const fails = [];
function ok(name, cond, extraMsg) {
  if (cond) { pass++; return; }
  fails.push(name + (extraMsg ? ` -- ${extraMsg}` : ''));
}

/** 抠出 <div ... id="detailPanel" ...> ... </div>(详情面板是 body 里的顶层块,
 *  收尾那个 </div> 顶格).⚠ 必须先剥注释:面板里就有注释提到 id,不剥会把注释当结构读. */
function readPanelMarkup() {
  const h = stripComments(readFileSync(HTML, 'utf8'));
  const start = h.indexOf('id="detailPanel"');
  if (start < 0) throw new Error('index.html 里找不到 detailPanel');
  const open = h.lastIndexOf('<div', start);
  const end = h.indexOf('\n</div>', start);
  if (open < 0 || end < 0) throw new Error('detailPanel 的起止标记对不上');
  return { html: h, panel: h.slice(open, end + '\n</div>'.length) };
}
// ⚠ CSS 注释(`/* */`)也要剥:样式块里的注释同样会提到 dp-head / dp-x 这些名字,
// 只剥 HTML 注释的话"结构-6 数出现次数"会把注释算成多出来的一套定义(踩过).
function stripComments(s) {
  return s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

// ---- parseTkhdDims:tkhd 头 + display matrix ------------------------------
const F16 = 65536;
function tkhdHeader({ version = 0, w = 0, h = 0, matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1], len = 96 }) {
  const buf = Buffer.alloc(len);
  buf[0] = version;
  const mBase = version === 1 ? 52 : 40;
  const base = version === 1 ? 88 : 76;
  if (mBase + 36 <= len) {
    for (let i = 0; i < 9; i++) buf.writeInt32BE(Math.round(matrix[i] * F16), mBase + i * 4);
  }
  if (base + 8 <= len) {
    // 定点整数直接写:宽度故意可以超过 65535(验"越界 -> null")
    writeU32(buf, base, w * F16);
    writeU32(buf, base + 4, h * F16);
  }
  return buf;
}
// 自己按 4 字节写:writeUInt32BE 在 value > 2^32-1 时会抛 ERR_OUT_OF_RANGE,而"70000 × 65536"
// 这个造越界用的值各家行为不一致.⚠ 定点 16.16 的整数部分最大就是 65535(值 2^32-1),
// 所以"越界"只能测到 65535 边界之外一点的值,不能用 70000*65536 那种 33 位数(那已经写不进 4 字节).
function writeU32(buf, off, v) {
  const n = Math.round(v);
  buf.writeUInt32BE(n >>> 0, off);
}
const ROT90 = [0, 1, 0, -1, 0, 0, 0, 0, 1];    // 90°:  a=0 d=0, det=+1
const ROT270 = [0, -1, 0, 1, 0, 0, 0, 0, 1];   // 270°: a=0 d=0, det=+1
const ROT180 = [-1, 0, 0, 0, -1, 0, 0, 0, 1];  // 180°: a,d 非 0 -> 不交换
const MIRROR_X = [1, 0, 0, 0, -1, 0, 0, 0, 1]; // 竖直镜像: a,d 非 0 -> 不交换
const TRANSPOSE = [0, 1, 0, 1, 0, 0, 0, 0, 1]; // 沿主对角镜像: det=-1 -> 不交换
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const j = (o) => JSON.stringify(o);

ok('v0 单位矩阵 = 存储尺寸',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: IDENT }))) === j({ width: 1920, height: 1080 }));
ok('v0 90° -> 交换(竖屏录像)',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: ROT90 }))) === j({ width: 1080, height: 1920 }));
ok('v0 270° -> 交换',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: ROT270 }))) === j({ width: 1080, height: 1920 }));
ok('v0 180° -> 不交换',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: ROT180 }))) === j({ width: 1920, height: 1080 }));
ok('v0 竖直镜像 -> 不交换(旧判据会错交换)',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: MIRROR_X }))) === j({ width: 1920, height: 1080 }));
ok('v0 transpose(镜像, det=-1) -> 不交换(旧判据会错交换)',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: TRANSPOSE }))) === j({ width: 1920, height: 1080 }));
ok('v1 90° -> 交换(v1 偏移 88/52)',
  j(dims(tkhdHeader({ version: 1, w: 1920, h: 1080, matrix: ROT90 }))) === j({ width: 1080, height: 1920 }));
ok('v1 单位矩阵 = 存储尺寸',
  j(dims(tkhdHeader({ version: 1, w: 3840, h: 2160, matrix: IDENT }))) === j({ width: 3840, height: 2160 }));
ok('非整数 16.16 尺寸四舍五入(1919.999 -> 1920)',
  j(dims(tkhdHeader({ w: 1920 - 1 / F16, h: 1080, matrix: IDENT }))) === j({ width: 1920, height: 1080 }));
ok('宽高为 0 -> null', dims(tkhdHeader({ w: 0, h: 1080 })) === null);
const overBuf = tkhdHeader({ w: 65535 + 1 / F16, h: 1080 });   // 定点能表示的最大整数就是 65535
ok('宽度越界(65535 之上) -> null', dims(overBuf) === null,
  `raw=${overBuf.readUInt32BE(76)} -> ${JSON.stringify(dims(overBuf))}`);
ok('头部被截断(40 字节) -> null', dims(tkhdHeader({ w: 1920, h: 1080, len: 40 })) === null);
ok('matrix 读不全但尺寸合法 -> 返回存储尺寸(不崩)',
  j(dims(tkhdHeader({ w: 1920, h: 1080, matrix: IDENT, len: 84 }))) === j({ width: 1920, height: 1080 }));
ok('null 输入 -> null', dims(null) === null);

// ---- readEbmlUint --------------------------------------------------------
ok('readEbmlUint 1 字节', mod.readEbmlUint(Buffer.from([0x07]), 0, 1) === 7);
ok('readEbmlUint 2 字节大端', mod.readEbmlUint(Buffer.from([0x04, 0xb0]), 0, 2) === 1200);
ok('readEbmlUint 4 字节', mod.readEbmlUint(Buffer.from([0x00, 0x01, 0x00, 0x00]), 0, 4) === 65536);
ok('readEbmlUint 超过 8 字节只读 8 字节',
  mod.readEbmlUint(Buffer.from([1, 0, 0, 0, 0, 0, 0, 0, 0xff]), 0, 9) === 72057594037927936);

// ---- mkvReadTracks:Tracks > TrackEntry > Video > PixelW/H ---------------
// 元素 = "1 字节 ID + EBML 长度"(0x80|n 表示后面 n 个字节的长度;负载 < 127 时是 1 字节).
// ⚠ 别图省事写死单字节长度:负载 >= 127 时首字节会落到 0x00~0x7F,被 ebmlSize 当成长度前缀,
//   整个元素就错位了(踩过:V_MPEG4/ISO/AVC 那条 TrackEntry 正好 30 字节没事,大了就散).
function el(id, payload) {
  const n = payload.length;
  if (n < 0x7f) return Buffer.concat([Buffer.from([id, 0x80 | n]), payload]);
  if (n < 0x3fff) return Buffer.concat([Buffer.from([id, 0x40 | (n >> 8), n & 0xff]), payload]);
  throw new Error('测试用 EBML 元素太大:' + n);
}
function sd(s) { return Buffer.from(s, 'utf8'); }
const trackVideo = el(0xae, Buffer.concat([
  el(0x83, Buffer.from([1])),                    // TrackType = video
  el(0x86, sd('V_MPEG4/ISO/AVC')),               // CodecID
  el(0xe0, Buffer.concat([                       // Video
    el(0xb0, Buffer.from([0x07, 0x80])),         // PixelWidth  = 1920
    el(0xba, Buffer.from([0x04, 0x38])),         // PixelHeight = 1080
  ])),
]));
const trackAudio = el(0xae, Buffer.concat([
  el(0x83, Buffer.from([2])),
  el(0x86, sd('A_AC3')),
]));
const trackBoth = Buffer.concat([trackVideo, trackAudio]);
const got = mod.mkvReadTracks(trackBoth, { start: 0, size: trackBoth.length });
ok('mkv 视频编码归一化 avc1', got.video === 'avc1', j(got));
ok('mkv 音频编码归一化 ac-3', got.audio === 'ac-3', j(got));
ok('mkv 像素尺寸 1920x1080', got.width === 1920 && got.height === 1080, j(got));
ok('mkv 只有音频时不报尺寸',
  (() => { const g = mod.mkvReadTracks(trackAudio, { start: 0, size: trackAudio.length }); return g.width === 0 && g.height === 0 && g.audio === 'ac-3'; })());
ok('mkv 空输入不抛异常并回空结构',
  (() => { const g = mod.mkvReadTracks(Buffer.alloc(0), { start: 0, size: 0 }); return g.video === null && g.audio === null && g.width === 0 && g.height === 0; })());
ok('mkv spot 越界(长度撒谎)不抛异常',
  (() => { const g = mod.mkvReadTracks(trackBoth, { start: 0, size: trackBoth.length + 999 }); return !!g && g.video === 'avc1'; })());

/* ======================================================================
   详情面板的"浏览器后退 = 关面板"行为自检
   把 index.html 里真实的那三段代码(openDetailPanel / closeDetailPanel / popstate 注册)
   抠出来,配一套最小 DOM + 假 history 跑一遍.要钉住的行为:
     1) 打开面板 -> 历史里多一条;
     2) 浏览器后退 -> 关面板,并且**不能再 back()**(否则会把用户带出这一层目录);
     3) ✕ / Esc 手动关 -> 把那条历史弹掉(下次后退不空按),且只弹一条;
     4) 面板没关又点开另一份 -> 关掉时两条都收干净,不留残留.
   ====================================================================== */
{
  const html = readFileSync(HTML, 'utf8');   // 复用上面的 HTML,别再写死一份路径
  const bare = stripComments(html);
  function sliceFrom(startMark, endMark, what) {
    const i = html.indexOf(startMark);
    const j = html.indexOf(endMark, i + 1);
    if (i < 0 || j < 0 || j <= i) throw new Error(`index.html 里找不到区间(${what})`);
    return html.slice(i, j);
  }
  const stateSrc = sliceFrom('const dpEl = $(\'detailPanel\')', 'function openDetailPanel', 'dp 状态');
  const openSrc = sliceFrom('function openDetailPanel', '/** 关面板.', 'openDetailPanel');
  const closeSrc = sliceFrom('function closeDetailPanel', '/* 详情面板里"拿不到', 'closeDetailPanel');
  const popSrc = sliceFrom("window.addEventListener('popstate'", '// 面包屑的点击', 'popstate');
  if (!popSrc.includes('dpOpen()')) throw new Error('popstate 里没有详情面板那一支,抠错段了');

  const node = () => ({ hidden: true, textContent: '', focus() {}, isConnected: true, contains() { return false; } });
  const dpClose = node();
  const dpEl = Object.assign(node(), { querySelector: (sel) => (sel === '#dpClose' ? dpClose : null) });
  const V = { dpOpen: false };
  const stack = [];
  const backListeners = [];
  let histIdx = -1;
  // history.back() 是**异步**派发 popstate 的,这里要建模出来:back() 只移动下标并记账,
  // 由测试用例显式 firePop() 模拟"浏览器稍后把 popstate 递过来".同步触发会让面板在
  // back() 里被关掉,后面的断言就分不清"是后退关的"还是"手动关的"了(踩过).
  const pendingPops = [];
  const history = {
    get state() { return histIdx >= 0 ? stack[histIdx] : null; },
    // 真浏览器的 pushState:当前不在栈顶时,前面那些"前进"记录会被截掉
    pushState(s) { stack.length = histIdx + 1; stack.push(s); histIdx = stack.length - 1; },
    back() { if (histIdx >= 0) histIdx--; pendingPops.push(history.state); },
  };
  // 沙箱里漏了桩时**别让它裸奔成 ReferenceError**:那句报错会指向抠出来的片段里的行号,
  // 看上去像是"index.html 坏了",其实只是这份测试该补桩了(踩过: popstate 段加入设置页那一支之后
  // 整整一段时间这里都是红的).翻译成人能看懂的话, 并点名缺哪个名字.
  const firePop = (st) => {
    for (const f of backListeners) {
      try { f({ state: st }); }
      catch (e) {
        if (e instanceof ReferenceError) {
          throw new Error('popstate 段引用了沙箱里没有的名字(' + e.message + ');'
            + 'index.html 那边新增的依赖要在这里补桩, 否则这条测试红得没有意义');
        }
        throw e;
      }
    }
  };
  const flushPops = () => { while (pendingPops.length) firePop(pendingPops.shift()); };
  /* 设置页那一支的桩: popstate 按记录标签路由, 第一级用到的东西全在片段外面.
     这里一律做成"设置页没开"(spOpen 返回 false), 本文件验的是详情面板与灯箱那两级,
     设置页自己有 sethash / setcheck 在管. */
  const sandbox = {
    history, location: { href: 'http://x/', hash: '', pathname: '/', search: '' }, document: { activeElement: null }, window: { addEventListener(t, f) { if (t === 'popstate') backListeners.push(f); } },
    console, setTimeout: () => 0, clearTimeout: () => {},
    state: { list: [] },
    $: (sel) => (sel === 'detailPanel' ? dpEl : dpClose),
    placeMenu() {}, renderDetailPanel() {}, loadDetailAsync() {}, closeAllMenus() {}, viewer: { open: false }, closeViewer() {},
    // ---- 历史栈模块(本文件只当"什么都没开"): 落点永远不带我们的标签, 走不到这些桩 ----
    spClosing: null, spCurId: 0, spFloorPress() {},
    /* popstate 段的**全部**外部依赖(2026-11-09 一次性补全). 之前只补了 5 个,
       2026-11-07 守卫改造往这段最前面插了 `const _idx = spCurIdx()`, 于是这条测试
       从那天起就红在这里(firePop 里那句翻译过的 ReferenceError 就是它).
       约定: 这里一律给"中性值" -- 判据返回 false / 名字返回空串 / 动作空实现.
       本文件验的是详情面板与灯箱两级, 设置页与守卫那一套由 setcheck / guardback 管.
       ⚠ index.html 那边再往 popstate 里加新依赖时, 别偷懒在用例里 try/catch --
         补到这里, 让"缺桩"继续是显式失败. */
    spCurIdx: () => null, spSyncIdx: () => null, spLastIdx: null,
    spExitOn: false, spExitSteps: 0,
    spDlgFrameId: 0, spTrailing: null,
    spCurrentTop: () => '', spNormDir: (d) => d, spIsFloor: () => false, spGuardHit: () => false,
    spAddClose() {}, spBrowseExit() {}, spBrowseLeave() {}, spCloseTo() {}, spCloseTopLayer() {},
    spDialogClose() {}, spDirClose() {}, spExitTop() {}, spFloorGoto() {}, spGoto() {},
    spGuardClear() {}, spGuardHeal() {}, spGuardPush() {}, spJumpUp() {},
    // 路由辅助: popstate 末尾会按 hash 判"是不是 #set 那条深链", 再决定要不要 load 目录
    isSetHash: () => false, dirFromHash: () => '', load() {}, toast() {},
    // dlg 给空对象而不是 null: popstate 段直接读 SP.dlg.resolve, null 会炸成 TypeError
    SP: { sec: '', browse: null, dlg: {} },
    spOpen: () => false, closeSetPage() {},
    /* 2026-12-10 补桩. 真实现见 index.html 的 spShadowSelfBack: 读 spShadow.selfBack,
       1200ms 内算"刚按过返回"并清零. 这里给中性值 false -- 本文件验的是详情面板与灯箱
       两级, 与"返回键自愈"无关; 给 false 等于"没按过", 不改变任何判据走向.
       ⚠ 不要图省事在用例里 try/catch: 缺桩就该显式失败, 否则下次 index.html 加依赖
         又会被静默吞掉. */
    spShadowSelfBack: () => false, spShadow: { selfBack: 0, ids: {} },
  };
  // ⚠ dpEl / dpIdx / dpItem / dpInfo / dpProbeDone / dpTimer / dpBtn / dpHistPushed 由 stateSrc
  //   自己 const/let 声明(它开头的 $('detailPanel') 也要用 $),所以这几个不能当参数传 --
  //   同一个词传两遍就是 "Identifier has already been declared".用 $ 桩喂 dpEl 即可.
  const api = new Function(...Object.keys(sandbox),
    stateSrc + openSrc + closeSrc + popSrc +
    'return { openDetailPanel, closeDetailPanel, dpOpen, isHistPushed: () => dpHistPushed };')(...Object.values(sandbox));

  const fileA = { name: 'a.mp4', rel: 'a.mp4', kind: 'video', size: 1, mtime: 0 };
  const fileB = { name: 'b.jpg', rel: 'b.jpg', kind: 'image', size: 1, mtime: 0 };
  sandbox.state.list = [fileA, fileB];
  // 断言只看**当前下标 + 1**(真浏览器的历史长度就是它):栈数组里当前下标之后那些是
  // "前进"记录,被 pushState 截断后不可达,拿 stack.length 断言会把陈旧条目算进来.
  const depth = () => histIdx + 1;

  const t1 = depth();
  api.openDetailPanel(fileA, null);
  ok('后退-1 打开面板会压一条历史', depth() === t1 + 1 && stack[histIdx].detail === 1, `depth=${depth()}`);
  ok('后退-2 打开后 dpOpen 为真', api.dpOpen() === true);
  history.back(); flushPops();                // 浏览器后退:back() 移动下标,popstate 随后到
  ok('后退-3 后退键把面板关掉', api.dpOpen() === false);
  ok('后退-4 后退关面板时没有再 back()(历史没被多弹)', depth() === t1 && pendingPops.length === 0, `depth=${depth()} pending=${pendingPops.length}`);
  ok('后退-5 关完之后标记已清', api.isHistPushed() === false);

  api.openDetailPanel(fileA, null);
  ok('后退-6 重新打开再压一条', depth() === t1 + 1, `depth=${depth()}`);
  api.closeDetailPanel(true);                 // ✕ / Esc 这条手动关的路径
  ok('后退-7 手动关会发出一次 back()', depth() === t1 && pendingPops.length === 1, `depth=${depth()} pending=${pendingPops.length}`);
  ok('后退-8 手动关完标记已清', api.isHistPushed() === false);
  flushPops();                                // 那条 back() 的 popstate 到了,但面板已经关了
  ok('后退-9 面板关着时收到 popstate 不会乱动历史', depth() === t1 && pendingPops.length === 0, `depth=${depth()}`);

  api.openDetailPanel(fileA, null);
  api.openDetailPanel(fileB, null);           // 面板没关就换了另一份:只能替换,不能再压一条
  ok('后退-10 面板开着换另一份时历史不增长', depth() === t1 + 1 && pendingPops.length === 0, `depth=${depth()} pending=${pendingPops.length}`);
  api.closeDetailPanel(true);
  ok('后退-11 连开两次后关掉,只补一次 back() 就收干净',
    depth() === t1 && pendingPops.length === 1, `depth=${depth()} pending=${pendingPops.length}`);
  flushPops();
  ok('后退-12 popstate 到齐后下标归位,面板已关', depth() === t1 && api.dpOpen() === false, `depth=${depth()}`);
}

/* ======================================================================
   libx264 探测(ffmpegEncoderAvailable)
   为什么单独钉:自编译的 ffmpeg 常带 --disable-gpl,没有 libx264;convertPlayable 第 3 档
   是**唯一**会重编码的一档,缺了它就必须跳过并说清"缺的是编码器",不能再给一句
   "转封装也失败了"让用户无从下手.抠真源码配两版假 ffmpeg 输出跑一遍.
   ====================================================================== */
{
  const runProbe = (encodersOut, opts) => {
    let calls = 0, lastArgs = null;
    const o = opts || {};
    const clock = { t: typeof o.startAt === 'number' ? o.startAt : 1700000000000 };
    const execFileSync = (ff, args) => {
      calls++; lastArgs = args;
      if (typeof o.impl === 'function') return o.impl(ff, args, calls);
      return encodersOut;
    };
    const probe = createEncoderProbe({ execFileSync, now: () => clock.t, negTtlMs: o.negTtlMs });
    return { fn: probe.ffmpegEncoderAvailable, reset: probe.reset, calls: () => calls, args: () => lastArgs, clock };
  };
  const withX264 = ' V..... libx264              libx264 H.264 / AVC (codec h264)\n'
    + ' V..... libx264rgb           libx264 H.264 RGB\n';
  const without = ' V..... mpeg4                MPEG-4 part 2\n'
    + ' V..... libx265              libx265 H.265 / HEVC (codec hevc)\n';
  const p1 = runProbe(withX264);
  ok('编码器-1 输出里有 libx264 -> true', p1.fn('X:\\ffmpeg.exe', 'libx264') === true);
  ok('编码器-2 探测用的是 -encoders(不是 -version)',
    (p1.args() || []).includes('-encoders') && (p1.args() || []).includes('-hide_banner'),
    JSON.stringify(p1.args()));
  const p2 = runProbe(without);
  ok('编码器-3 没有 libx264(只有 libx264rgb / libx265)-> false',
    p2.fn('X:\\ffmpeg.exe', 'libx264') === false);
  // 探测是"一个进程一次"的:同一 exe 反复问不该反复起进程(上层每部片子都会调到它)
  p2.fn('X:\\ffmpeg.exe', 'libx264'); p2.fn('X:\\ffmpeg.exe', 'libx264'); p2.fn('X:\\ffmpeg.exe', 'libx264'); p2.fn('X:\\ffmpeg.exe', 'libx264');
  ok('编码器-4 结果按 exe 缓存,探过一次就不再起进程', p2.calls() === 1, `calls=${p2.calls()}`);
  p2.reset();
  p2.fn('X:\\ffmpeg.exe', 'libx264');
  ok('编码器-4b reset() 清空实例缓存后可重新探测 (换 ffmpeg 路径时 resetFfmpeg 用)', p2.calls() === 2, `calls=${p2.calls()}`);

  // T-20261230-14 (M-03): 负结果(命令成功但没有该编码器)短 TTL, 过期后可恢复; 成功结果长期缓存.
  let out5 = without;
  const p3 = runProbe(null, { negTtlMs: 1000, impl: () => out5 });
  ok('编码器-5 命令成功但没有 libx264 -> false', p3.fn('X:\\ffmpeg.exe', 'libx264') === false);
  ok('编码器-6 负结果 TTL 内命中缓存不再起进程',
    p3.fn('X:\\ffmpeg.exe', 'libx264') === false && p3.calls() === 1, `calls=${p3.calls()}`);
  p3.clock.t += 999;
  ok('编码器-7 负结果 TTL 边界内仍命中缓存',
    p3.fn('X:\\ffmpeg.exe', 'libx264') === false && p3.calls() === 1, `calls=${p3.calls()}`);
  out5 = withX264;
  p3.clock.t += 2;
  ok('编码器-8 负结果 TTL 过期后重探, fake 改成功即恢复 true',
    p3.fn('X:\\ffmpeg.exe', 'libx264') === true && p3.calls() === 2, `calls=${p3.calls()}`);
  p3.clock.t += 365 * 24 * 3600 * 1000;
  ok('编码器-9 成功结果长期缓存 (一年后仍不重探)',
    p3.fn('X:\\ffmpeg.exe', 'libx264') === true && p3.calls() === 2, `calls=${p3.calls()}`);

  // execFileSync 抛错/超时: 返回 false 且短 TTL 负缓存, 过期后能重探恢复.
  let mode4 = 'timeout';
  const p4 = runProbe(null, { negTtlMs: 500, impl: () => {
    if (mode4 === 'timeout') {
      const err = new Error('spawnSync ffmpeg.exe ETIMEDOUT');
      err.code = 'ETIMEDOUT';
      throw err;
    }
    return mode4 === 'ok' ? withX264 : without;
  } });
  ok('编码器-10 execFileSync 超时抛错 -> 返回 false 不向外抛',
    p4.fn('X:\\ffmpeg.exe', 'libx264') === false);
  ok('编码器-11 异常负缓存 TTL 内不重复起进程',
    p4.fn('X:\\ffmpeg.exe', 'libx264') === false && p4.calls() === 1, `calls=${p4.calls()}`);
  mode4 = 'ok';
  p4.clock.t += 501;
  ok('编码器-12 异常负缓存过期后重探恢复 true',
    p4.fn('X:\\ffmpeg.exe', 'libx264') === true && p4.calls() === 2, `calls=${p4.calls()}`);
  p4.reset();
  ok('编码器-13 reset() 后重新探测 (成功缓存也清)',
    p4.fn('X:\\ffmpeg.exe', 'libx264') === true && p4.calls() === 3, `calls=${p4.calls()}`);

  // reset() 在负缓存期间也能立即清掉, 无需等 TTL; 键仍按 exe|编码器 隔离.
  let out6 = without;
  const p5 = runProbe(null, { negTtlMs: 60000, impl: (ff) => (ff === 'X:\\ffmpeg.exe' ? out6 : withX264) });
  p5.fn('X:\\ffmpeg.exe', 'libx264');
  ok('编码器-14 不同 exe 的键互不影响负缓存',
    p5.fn('Y:\\ffmpeg.exe', 'libx264') === true && p5.calls() === 2, `calls=${p5.calls()}`);
  out6 = withX264;
  p5.reset();
  ok('编码器-15 reset() 清空负缓存后立即重探恢复 true',
    p5.fn('X:\\ffmpeg.exe', 'libx264') === true && p5.calls() === 3, `calls=${p5.calls()}`);

  // 默认 negTtlMs 为短 TTL (不注入时 1 秒内仍命中, 5 分钟后过期可恢复).
  let out7 = without;
  const p6 = runProbe(null, { impl: () => out7 });
  p6.fn('X:\\ffmpeg.exe', 'libx264');
  p6.clock.t += 1000;
  ok('编码器-16 默认负 TTL 为短 TTL: 1 秒内命中负缓存',
    p6.fn('X:\\ffmpeg.exe', 'libx264') === false && p6.calls() === 1, `calls=${p6.calls()}`);
  out7 = withX264;
  p6.clock.t += 5 * 60 * 1000;
  ok('编码器-17 默认负 TTL 过期后可恢复',
    p6.fn('X:\\ffmpeg.exe', 'libx264') === true && p6.calls() === 2, `calls=${p6.calls()}`);
}

/* ======================================================================
   T-20261230-14 (M-03): hwEncoderPreflight 负缓存 TTL
   从 server.js 切出真实函数, 注入 runChild/log 桩与假时钟, 验证:
   失败 TTL 内不重跑, 过期后重跑可恢复, 成功长期缓存, hwProbe.clear() 立即重探.
   ====================================================================== */
{
  const hwStart = src.indexOf('async function hwEncoderPreflight(');
  const hwEnd = src.indexOf('\nfunction resetFfmpeg(', hwStart);
  if (hwStart < 0 || hwEnd < 0 || hwEnd <= hwStart) throw new Error('server.js 里找不到 hwEncoderPreflight 区间');
  const hwFnSrc = src.slice(hwStart, hwEnd);
  const ttlMatch = src.match(/const HW_PROBE_NEG_TTL_MS = (\d+);/);
  ok('硬预检-0 负 TTL 常量为短 TTL (60s-5min)',
    !!ttlMatch && Number(ttlMatch[1]) >= 60000 && Number(ttlMatch[1]) <= 300000, ttlMatch && ttlMatch[1]);

  const makeHw = (ttlMs) => {
    let nowMs = 1700000000000;
    let calls = 0;
    let fail = true;
    const logs = [];
    const hwProbe = new Map();
    const hwProbeNegUntil = new Map();
    const runChild = async () => {
      calls++;
      if (fail) throw new Error('Device setup failed\nsecond line');
      return '';
    };
    const log = (...a) => logs.push(a.map(String).join(' '));
    const factory = new Function('runChild', 'log', 'hwProbe', 'hwProbeNegUntil', 'HW_PROBE_NEG_TTL_MS', 'Date',
      hwFnSrc + '\nreturn hwEncoderPreflight;');
    const fn = factory(runChild, log, hwProbe, hwProbeNegUntil, ttlMs, { now: () => nowMs });
    return {
      fn, hwProbe, hwProbeNegUntil, logs,
      calls: () => calls,
      setFail: (v) => { fail = v; },
      advance: (ms) => { nowMs += ms; },
    };
  };
  const enc = { codec: 'h264_nvenc', opts: ['-preset', 'p4'] };
  const key = 'h264_nvenc|h264|yuv420p|hd';
  const h1 = makeHw(1000);
  ok('硬预检-1 首次失败返回 false 并写入带过期时间的负缓存',
    (await h1.fn('ff', enc, 'in1.mp4', key)) === false && h1.hwProbe.get(key) === false && h1.hwProbeNegUntil.has(key),
    JSON.stringify([h1.hwProbe.get(key), h1.hwProbeNegUntil.get(key)]));
  ok('硬预检-2 TTL 内命中负缓存不重跑 runChild',
    (await h1.fn('ff', enc, 'in2.mp4', key)) === false && h1.calls() === 1, `calls=${h1.calls()}`);
  h1.setFail(false);
  h1.advance(1001);
  ok('硬预检-3 TTL 过期后重新探测并恢复 true',
    (await h1.fn('ff', enc, 'in3.mp4', key)) === true && h1.calls() === 2
    && h1.hwProbe.get(key) === true && !h1.hwProbeNegUntil.has(key), `calls=${h1.calls()}`);
  h1.advance(30 * 24 * 3600 * 1000);
  ok('硬预检-4 成功结果长期缓存 (30 天后仍不重跑)',
    (await h1.fn('ff', enc, 'in4.mp4', key)) === true && h1.calls() === 2, `calls=${h1.calls()}`);
  h1.hwProbe.clear();
  ok('硬预检-5 hwProbe.clear() 立即清空, 下次重新探测',
    (await h1.fn('ff', enc, 'in5.mp4', key)) === true && h1.calls() === 3, `calls=${h1.calls()}`);

  const h2 = makeHw(60000);
  await h2.fn('ff', enc, 'in6.mp4', key);
  await h2.fn('ff', enc, 'in7.mp4', key);
  const beforeClear = h2.calls();
  h2.setFail(false);
  h2.hwProbe.clear();
  ok('硬预检-6 负缓存期间 hwProbe.clear() 后立即重探成功',
    (await h2.fn('ff', enc, 'in8.mp4', key)) === true && h2.calls() === beforeClear + 1, `calls=${h2.calls()}`);
}

/* ======================================================================
   convertPlayable 里"缺 libx264"的分支
   两件事必须同时成立,否则用户还是只看到一句"转封装也失败了":
     1) "这部片需要第 3 档"的判据(复用上面的 EBML 小工具拼一个 MKV 视频轨);
     2) 报错文案里点明 libx264,不再退回那句笼统的"ffmpeg 没有产出能播的文件".
   ⚠ 这里只能对**抠出来的源码文本**做断言(convertPlayable 依赖 fsp / runChild / mediaTracks,
   整套跑不起来).所以判据写成"把原句原样匹配一遍",源码一改这里就会红,不会静默失效.
   ====================================================================== */
{
  // ⚠ 右边界是注释行, 不能走 sliceBetween(它只认 `^function 名字` 这种锚点).
  const convPos = playSrc.search(/(?:^|\n)(?:async\s+)?function convertPlayable\b/);
  if (convPos < 0) throw new Error('src/play-service.js 里找不到 convertPlayable');
  const convSrc = playSrc.slice(convPos);
  const conv = convSrc.slice(0, convSrc.indexOf('/** 保证转好了再返回'));
  if (!conv) throw new Error('convertPlayable 那段没抠到');
  const has = (re) => new RegExp(re).test(conv);

  // MKV 里 CodecID = V_MPEG4/ISO/AVC -> tr.video = 'avc1'(浏览器能解);V_PRORES -> 'ap4h'(ProRes,解不了)
  const avc = el(0xae, Buffer.concat([el(0x83, Buffer.from([1])), el(0x86, sd('V_MPEG4/ISO/AVC'))]));
  const prores = el(0xae, Buffer.concat([el(0x83, Buffer.from([1])), el(0x86, sd('V_PRORES'))]));
  ok('缺x264-0 MKV 里的 avc1 认得出来(后面那条判据才有意义)',
    mod.mkvReadTracks(avc, { start: 0, size: avc.length }).video === 'avc1');
  ok('缺x264-1 MKV 里的 ProRes 归一化成 ap4h(浏览器白名单里没有它 -> 需要第 3 档)',
    mod.mkvReadTracks(prores, { start: 0, size: prores.length }).video === 'ap4h',
    JSON.stringify(mod.mkvReadTracks(prores, { start: 0, size: prores.length })));
  // 白名单本身也钉一下:上面"需要重编码"的结论全建立在"ap4h 不在这个集合里"
  ok('缺x264-1b MP4_NATIVE_CODECS 仍是那六个(含 hvc1/av01,不含 ap4h)',
    /const MP4_NATIVE_CODECS = new Set\(\['avc1', 'avc3', 'vp09', 'av01', 'hev1', 'hvc1'\]\);/.test(src));

  ok('缺x264-2 第 3 档开跑前先探测 ffmpeg 有没有 libx264',
    has('const hasX264 = ffmpegEncoderAvailable\\(ff, \'libx264\'\\)'));
  // ⚠ 2026-10-17:加上了"客户端驱动的强制重编码"(/api/play?force=1, 见 playTarget).
  //   force 的含义也是"这段视频必须重编码",所以起始档位要和 videoBad 一起落到最后一档 --
  //   只判 videoBad 的话,"白名单说能直出,客户端实测解不了"(典型 HEVC 没硬解)那条路
  //   会先去白跑一遍 -c copy / 只换音轨,产出一份同样解不了的拷贝再让客户端黑屏一次.
  ok('缺x264-3 "需要重编码"= 视频编码浏览器解不了 **或** 客户端喊了 force(起始档位跟着它落到最后一档)',
    has('const needEncode = videoBad') && has('const from = \\(force \\|\\| videoBad\\) \\? TIER_VIDEO : \\(audioBad \\? 1 : 0\\)'));
  // ⚠ 这条以前写的是 if (needEncode) { ... throw ... }:加了"转码器档位"(thumbs.json 的
  //   transcoder)之后, 只有**用户把档位钉死在 software** 时才必须抛错;auto/hardware
  //   下会摘掉软件那一档改试硬件档(见下一条), 所以判据要跟着新代码走.
  ok('缺x264-4 需要重编码又没 x264,且档位钉在 software 时,直接抛一条点明 libx264 的错',
    /if \(needEncode && xcoder === 'software'\) \{[\s\S]*?throw new Error\('当前 ffmpeg 未包含 libx264 编码器/.test(conv));
  ok('缺x264-5 用不上那一档时摘掉它,不留下来白跑一遍',
    has('tries\\.pop\\(\\)'));
  ok('缺x264-6 万一探测漏了(stderr 里出现 Unknown encoder)也照样报明原因',
    /Unknown encoder\\s\+'\?libx264'\?/i.test(conv) &&
    /Unknown encoder\\s\+'\?libx264'\?[\s\S]{0,400}?throw new Error\('当前 ffmpeg 未包含 libx264 编码器/.test(conv));
  ok('缺x264-7 兜底的失败文案也带上视频编码(不再是光秃秃一句"没有产出能播的文件")',
    has('ffmpeg 没有产出能播的文件\\(视频编码 \\$\\{tr\\.video\\} 浏览器不支持, 需要重编码但没能成功\\)'),
    (conv.match(/ffmpeg 没有产出能播的文件[^']*/) || [''])[0]);
}

/* ======================================================================
   2026-10-17 追加:时长角标那条链上的纯函数
     - MKV 的 CodecID 归一化(mkvCodecId):mkvmerge 写的是 A_AAC/MPEG4/LC 这种**长写法**,
       以前精确表里只有 A_AAC -> 一条本来能播的 AAC 音轨被判成"浏览器解不了"(白转 + 文案说错).
     - MKV / AVI / WMV(ASF) / FLV 的"只读文件头拿时长"(不 spawn ffprobe).
   这几条全是纯函数:抠出来求值, 用现成的 EBML 小工具拼缓冲区, 不需要真文件.
   ====================================================================== */
{
  // ⚠ 不能用上面的 el():它只编**单字节** ID(TrackEntry 那几个), 而 Segment / Info /
  //   TimestampScale / Duration 都是 2~4 字节 ID.这里按 EBML 的规矩编最小字节宽.
  const elx = (id, payload) => {
    const idb = [];
    for (let v = id; v > 0; v = Math.floor(v / 256)) idb.unshift(v & 0xff);
    const n = payload.length;
    const sz = n < 0x7f ? Buffer.from([0x80 | n])
      : (n < 0x3fff ? Buffer.from([0x40 | (n >> 8), n & 0xff])
        : Buffer.from([0x20 | (n >> 16), (n >> 8) & 0xff, n & 0xff]));
    return Buffer.concat([Buffer.from(idb), sz, payload]);
  };
  const at = (id, payload) => elx(id, payload);
  const f32 = (v) => { const b = Buffer.alloc(4); b.writeFloatBE(v); return b; };

  ok('时长-0 CodecID 精确表照旧(V_MPEG4/ISO/AVC -> avc1)',
    mod.mkvCodecId('V_MPEG4/ISO/AVC') === 'avc1');
  ok('时长-1 MKV 的 AAC 长写法归一化成 mp4a(A_AAC/MPEG4/LC)',
    mod.mkvCodecId('A_AAC/MPEG4/LC') === 'mp4a', mod.mkvCodecId('A_AAC/MPEG4/LC'));
  ok('时长-2 DTS 家族的长写法(A_DTS/LOSSLESS -> dtsc)',
    mod.mkvCodecId('A_DTS/LOSSLESS') === 'dtsc', mod.mkvCodecId('A_DTS/LOSSLESS'));
  ok('时长-3 认不出来的一律原样返回(别把未知编码偷偷当成能播)',
    mod.mkvCodecId('V_HAVE/NOIDEA') === 'V_HAVE/NOIDEA');
  // 走一遍 mkvReadTracks:长写法的 AAC 音轨必须判成 mp4a(而不是原样字符串)
  const aacLong = at(0xae, Buffer.concat([at(0x83, Buffer.from([2])), at(0x86, sd('A_AAC/MPEG4/LC'))]));
  ok('时长-4 mkvReadTracks 读长写法 AAC 得到 mp4a(整条路一致)',
    mod.mkvReadTracks(aacLong, { start: 0, size: aacLong.length }).audio === 'mp4a',
    JSON.stringify(mod.mkvReadTracks(aacLong, { start: 0, size: aacLong.length })));

  // Info > TimestampScale(1ms) + Duration(2000) -> 2 秒
  const info = at(0x1549a966, Buffer.concat([at(0x2ad7b1, Buffer.from([0x0f, 0x42, 0x40])), at(0x4489, f32(2000))]));
  const seg = at(0x18538067, info);
  ok('时长-5 MKV 头里的 Duration 读得出来(Duration * TimestampScale / 1e9)',
    mod.mkvHeaderDuration(seg) === 2, String(mod.mkvHeaderDuration(seg)));
  ok('时长-6 头里没有 Info 时返回 0(上层会退到 ffprobe, 不许编一个时长出来)',
    mod.mkvHeaderDuration(Buffer.alloc(64, 7)) === 0);
}

{
  // AVI / ASF / FLV 三个读头函数:直接 require src/container-duration.js 真实模块.
  const dm = { riffDuration, asfDuration, flvDuration };
  const le = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const chunk = (id, body) => Buffer.concat([Buffer.from(id, 'latin1'), le(body.length), body, Buffer.alloc(body.length & 1)]);

  // avih: dwMicroSecPerFrame(0) ... dwTotalFrames(16) -> 40000us * 50 帧 = 2 秒
  const avih = Buffer.alloc(56);
  le(40000).copy(avih, 0);
  le(50).copy(avih, 16);
  const avi = Buffer.concat([Buffer.from('RIFF', 'latin1'), le(4), Buffer.from('AVI ', 'latin1'),
    chunk('LIST', Buffer.concat([Buffer.from('hdrl', 'latin1'), chunk('avih', avih)]))]);
  ok('时长-7 AVI:avih 的 dwMicroSecPerFrame * dwTotalFrames 算得出 ~2 秒',
    dm.riffDuration(avi) === 2, String(dm.riffDuration(avi)));
  ok('时长-8 AVI:不是 RIFF/AVI 的缓冲区返回 0(别把随便什么文件都当时长源)',
    dm.riffDuration(Buffer.alloc(64, 3)) === 0);

  // ASF:File Properties 的 Play Duration(100ns) 减 Preroll(ms) = 5.3s - 3s = 2.3s
  const fp = Buffer.alloc(80);
  fp.writeBigUInt64LE(BigInt(53000000), 40);      // Play Duration = 5.3s
  fp.writeBigUInt64LE(BigInt(3000), 56);          // Preroll = 3000ms
  const obj = (guidHex, body) => {
    const g = Buffer.from(guidHex, 'hex');
    const sz = Buffer.alloc(8); sz.writeBigUInt64LE(BigInt(24 + body.length));
    return Buffer.concat([g, sz, body]);
  };
  const asf = Buffer.concat([
    Buffer.from('3026b2758e66cf11a6d900aa0062ce6c', 'hex'),
    (() => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(30 + 24 + fp.length)); return b; })(),
    le(1), Buffer.from([1, 2]),
    obj('a1dcab8c47a9cf118ee400c00c205365', fp),
  ]);
  ok('时长-9 WMV/ASF:Play Duration 减掉 Preroll(不减速每部片会多报几秒)',
    Math.abs(dm.asfDuration(asf) - 2.3) < 0.02, String(dm.asfDuration(asf)));

  // FLV:script tag 的 onMetaData 里 duration = 2.0(AMF0 number)
  const meta = Buffer.concat([Buffer.from('onMetaData', 'latin1'), Buffer.from('duration', 'latin1'),
    Buffer.from([0x00]), (() => { const b = Buffer.alloc(8); b.writeDoubleBE(2); return b; })()]);
  const flv = Buffer.concat([Buffer.from('FLV\x01\x05', 'latin1'), le(9), Buffer.alloc(4), meta]);
  ok('时长-10 FLV:onMetaData 里的 duration 读得出', dm.flvDuration(flv) === 2, String(dm.flvDuration(flv)));
  ok('时长-11 FLV:没有 duration 字段就返回 0(启发式不许瞎猜)',
    dm.flvDuration(Buffer.concat([Buffer.from('FLV\x01\x05', 'latin1'), le(9), Buffer.alloc(4), Buffer.from('nothing here', 'latin1')])) === 0);
}

{
  // 编码名兜底表:界面上写的是这两张表的名字, 漏一条就会把原始码直接写给用户看
  const needVideo = { vp08: 'VP8', mp1v: 'MPEG-1', mp2v: 'MPEG-2', theo: 'Theora', rv40: 'RealVideo', mjpg: 'Motion JPEG' };
  const needAudio = { sowt: 'PCM', fl32: 'PCM (float)', lpcm: 'PCM', '.mp3': 'MP3', vorb: 'Vorbis', wmav2: 'WMA' };
  const missV = Object.keys(needVideo).filter((k) => !new RegExp(`\\b${k.replace('.', '\\.')}:`).test(src));
  const missA = Object.keys(needAudio).filter((k) => !new RegExp(`'?${k.replace('.', '\\.')}'?:`).test(src));
  ok('时长-12 VIDEO_LABELS 覆盖 MKV 映射能产出的视频编码', missV.length === 0, '缺: ' + missV.join(', '));
  ok('时长-13 AUDIO_LABELS 覆盖 PCM / MP3 / Vorbis / WMA 这些', missA.length === 0, '缺: ' + missA.join(', '));
}

// ---- 静态结构:详情面板的头部 + 主体两段(底部整块已删) ---------------------
{
  const { html, panel } = readPanelMarkup();
  /* 这一段要同时看**标记**(class="dp-head")与**定义**(.dp-head{) 两半:        标记在 index.html 的 HTML 骨架里        定义在 app.css 里 (2026-12-10 从 index.html 抽出)      所以这里**必须拼接** -- 与上面那批只查 HTML 结构的断言不同, 它们的判据是      "定义恰好一套 + 标记恰好一处", 两者缺一半这条就永远假红.      仍然要 stripComments: CSS 注释里也提到 dp-head / dp-x, 不剥会多数一遍. */   const bare = stripComments(html) + '\n' + stripComments(readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8'));

  ok('结构-0 面板顶层是 role="dialog" + aria-labelledby', /id="detailPanel"[^>]*role="dialog"/.test(panel));
  ok('结构-0b 面板自己不带 aria-modal(它没有焦点圈禁;写了等于零信息)',
    !/aria-modal/.test(panel));
  ok('结构-1 头部在:dp-head + 文件名 + ✕', /<div class="dp-head">/.test(panel) &&
    /id="dpName"/.test(panel) && /id="dpClose"[^>]*aria-label="关闭详情"/.test(panel));
  ok('结构-1b dpName 有非空初始值(aria-labelledby 指向它,留空会报空名)',
    /<div class="dp-name" id="dpName"[^>]*>([^<]*)<\/div>/.test(panel) &&
    /<div class="dp-name" id="dpName"[^>]*>([^<]*)<\/div>/.exec(panel)[1].trim().length > 0);
  ok('结构-2 主体在:dp-body', /<div class="dp-body">/.test(panel));
  for (const id of ['dpSize', 'dpMtime', 'dpDims', 'dpDur', 'dpPath']) {
    ok(`结构-3 主体有 #${id} 且初始值是 N/A`,
      new RegExp(`id="${id}"[^>]*>N/A<`).test(panel));
  }
  ok('结构-3b 五个初始值都带 aria-label="不适用"(和 setDpText 的占位符语义同步)',
    (panel.match(/class="dp-v" id="dp\w+" aria-label="不适用">N\/A</g) || []).length === 5,
    `命中 ${(panel.match(/class="dp-v" id="dp\w+" aria-label="不适用">N\/A</g) || []).length} 个`);
  ok('结构-4 两行的整行 id 还在(dpRowDims / dpRowDur)',
    /id="dpRowDims"/.test(panel) && /id="dpRowDur"/.test(panel));
  ok('结构-5 底部整块不存在(元素 + 两颗按钮 id + CSS 规则一起)',
    !/dp-foot/.test(html) && !/dpCopyLink/.test(html) && !/dpDownload/.test(html));
  // 数的时候要先剥注释(CSS 注释也算, 见 stripComments)-- 注释里出现一次 dp-head
  // 就会被算成"多了一套定义"(踩过).
  // 判据是"定义恰好一套 + 标记恰好一处":后代选择器(.dp-head .dp-x)属于同一套, 不另算.
  const countOf = (s, re) => (s.match(re) || []).length;
  const headDef = countOf(bare, /(^|[};])\s*\.dp-head\s*\{/g);
  const headMark = countOf(bare, /class="dp-head"/g);
  const bodyDef = countOf(bare, /(^|[};])\s*\.dp-body\s*\{/g);
  const bodyMark = countOf(bare, /class="dp-body"/g);
  ok('结构-6 头部 / 主体各自只有一套样式定义和一处标记',
    headDef === 1 && headMark === 1 && bodyDef === 1 && bodyMark === 1,
    `dp-head 定义 ${headDef} / 标记 ${headMark};dp-body 定义 ${bodyDef} / 标记 ${bodyMark}`);
  // 面板尺寸: 宽度定档 300px; 高度**完全不写死**(连 min-height 都没有了), 由内容撑,
  // 只留 100vh-24px 的视口上限. 这几条是"别被人手改回去"的钉子; 真实观感请在浏览器里目视.
  const ruleOf = (sel) => {
    const re = new RegExp('(?:^|[};])\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
    const m = bare.match(re);
    return m ? m[1] : '';
  };
  const cssHas = (sel, prop, want) => new RegExp(prop + '\\s*:\\s*' + want).test(ruleOf(sel));
  ok('结构-9 面板宽度定档 300px(窄屏仍走 calc 自适应)',
    cssHas('.vmenu.dp-panel', 'width', 'min\\(300px,calc\\(100vw - 24px\\)\\)'), ruleOf('.vmenu.dp-panel').slice(0, 90));
  const panelRule = ruleOf('.vmenu.dp-panel');
  ok('结构-9b 面板高度完全由内容决定(height / min-height 都不许出现, 只留 100vh 上限)',
    /max-height\s*:\s*calc\(100vh - 24px\)/.test(panelRule) &&
    !/(^|;)\s*height\s*:/.test(panelRule) && !/(^|;)\s*min-height\s*:/.test(panelRule),
    panelRule.replace(/\s+/g, ' ').slice(0, 150));
  ok('结构-9c 数据行沿用紧凑行距 4px / 1.45, 主体内距 6px 12px 8px, 头部内距 10px',
    cssHas('.dp-row', 'padding', '4px 0') && cssHas('.dp-row', 'line-height', '1\\.45') &&
    cssHas('.dp-body', 'padding', '6px 12px 8px') && cssHas('.dp-head', 'padding', '10px 8px 10px 12px'),
    ruleOf('.dp-head') + ' | ' + ruleOf('.dp-row'));
  // ✕ 用内联 SVG 画的叉: 文字字形在方框里是"行盒居中"不是几何居中(实测上下各差 2px),
  // 别再被改回 ✕ 字样; 按钮本身用 flex 居中 + 16×16 视框, 四条线对称.
  ok('结构-9d 关闭键图标是 flex 居中的内联 SVG(不再用 ✕ 字样)',
    /class="dp-x" id="dpClose"[^>]*><svg/.test(panel) && /<path d="M4 4l8 8M12 4l-8 8"\/>/.test(panel) &&
    cssHas('.dp-head .dp-x', 'display', 'flex') && cssHas('.dp-head .dp-x', 'justify-content', 'center') &&
    cssHas('.dp-head .dp-x svg', 'width', '16px'));
  // 详情面板挂在 .vmenu 外壳里, 菜单项规则 `.vmenu button`(0,1,1)会命中头部的 ✕,
  // 只写 .dp-x(0,1,0)盖不住 -- 宽度会被撑满,把文件名挤成 0 宽(真实浏览器实测过:
  // ✕ 318px / #dpName 0px, 文件名一个字都看不见). 这里钉住"选择器必须多一层".
  /* 2026-11-09 修取值: 原来用 .pop() 拿"最后一条 flex:0 0 auto;width:26px;height:26px",
     但后来 .sp-ovrow .undo(共享文件夹覆盖行那颗撤销键)也是同样四个声明, 于是抢走了选择器.
     现在改成"在所有匹配里找 .dp-head .dp-x 那条" -- 一条都找不到才是真的没这条规则. */
  const xRules = bare.match(/^([^{}]*)\{[^{}]*flex:0 0 auto;width:26px;height:26px/gm) || [];
  const xRule = xRules.filter((r) => /\.dp-head\s+\.dp-x/.test(r)).pop() || '';
  const sel = xRule.split('{')[0].trim();
  // 只看"类 + 属性 + 伪类"这一位(b 位), 够用了
  const bOf = (s) => (s.match(/\.(?![\d])[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  ok('结构-6b ✕ 按钮的规则比 `.vmenu button` 更具体(否则宽度被撑满,文件名 0 宽)',
    bOf(sel) >= 2 && /\.dp-head\s+\.dp-x/.test(sel),
    `命中选择器"${sel}"(b 位 ${bOf(sel)}, .vmenu button 是 1)`);
  /* 2026-11-09: spUserAdd 是**同一个函数里的互斥三元分支**(有账号 / 空态各渲染一颗),
     运行时只会在 DOM 上挂一次 -- 静态扫源码看到两处属假阳性, 不是真重复.
     白名单只收这一类"同一处 innerHTML 的互斥分支", 别往里加别的:
     真重复 id 会让 $() 永远只取到第一个, 第二颗点了没反应, 是必须修的产品 bug. */
  /* 白名单: 只收"同一处渲染的互斥分支", 别往里加别的.
     2026-12-10 补三个 (都是 if/else 或三元的互斥分支, 运行时只挂一次):
       spBrowseMB   19556/19558  mbDeny ? 锁定态 : 可编辑态
       spLogText    20798/20811  常规档 : 全屏档
       spAuditText  20962/20974  同上
     判据: 两处出现在同一个函数的 if/else 两侧, 不是两次独立渲染.
     真重复 id 会让 $() 永远只取到第一个, 第二颗点了没反应, 是必须修的产品 bug. */
  const DUP_ID_OK = new Set(['spUserAdd', 'spBrowseMB', 'spLogText', 'spAuditText']);
  /* ⚠ 动态拼接的 id 要跳过: id="' + id + '" 里的字面量 ' + id + ' 会被正则当成一个 id,
     于是同一段代码里三处拼接被报成"重复 id" (2026-12-10 实测). 判据: 含单引号或加号的
     一律是拼接出来的, 静态扫源码判不了它运行时的值, 只能跳过. */
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    .filter((v) => !/['+]/.test(v));
  const dup = [...new Set(ids.filter((v, i) => ids.indexOf(v) !== i))].filter((v) => !DUP_ID_OK.has(v));
  ok('结构-7 整份文档没有重复 id(白名单: spUserAdd 为互斥分支)',
    dup.length === 0, dup.slice(0, 5).join(','));
  ok('结构-8 面板里不再有"详情面板"这条已失效的注释参照',
    !/和 ⋮ 菜单,详情面板走的是同一套/.test(html));
  // placeMenu 不许再给详情面板写 inline max-height: 那个值是"打开那一刻"量到的高度,
  // 之后内容长高(路径换行 / "查询中..."换成真值)就会被它钉住, 面板原地不动并冒出滚动条.
  const placeFn = (bare.match(/function placeMenu\b[\s\S]*?\n\}/) || [''])[0];
  ok('结构-9e placeMenu 不再给详情面板写 inline 上限(面板高度必须由内容决定)',
    /if\s*\(!dp\)\s*menu\.style\.maxHeight/.test(placeFn) &&
    /menu\.classList\.contains\('dp-panel'\)/.test(placeFn),
    placeFn.replace(/\s+/g, ' ').slice(-120));

  /* finalFail 必须把服务端的真实原因说出来(libx264 缺失 / 需要重编码但没成功).
     以前只印"转封装也失败了",用户永远查不到原因 -- 所以这里钉住"原样透传"这条链路. */
  const failFn = (bare.match(/const finalFail = \([\s\S]*?\n    \};/) || [''])[0];
  // 转义这一环已经搬进 showViewerCard(那里对 #vCanWhy 用 textContent), 所以这里只钉
  // "服务端的原文有没有被丢掉"这一件事 -- 换过承载函数不该让这条断言跟着假红.
  ok('结构-10 finalFail 收下服务端的 error 文本(不再只印"转封装也失败了")',
    /const finalFail = \(whyTxt\)/.test(failFn) && /why: whyTxt \|\|/.test(failFn),
    failFn.replace(/\s+/g, ' ').slice(0, 140) || '(没抠到 finalFail)');
  ok('结构-10b 服务端 error 一路传到 finalFail(d.error)',
    /if \(d\.error\) \{ finalFail\(d\.error\); return; \}/.test(bare));
}

/* ==================== 外挂字幕(v4.1 §1)的纯函数 ====================
   区间1: normalizePathKey(缓存键里要用它);区间2: normStem..extSubCache 那一段
   (normStem / tokenPrefixMatch / safeStem / LANG_TAG / langTag / isStrictUtf8 /
    srtToVtt / vttNormalize / extSubCachePaths + extSubCache 那个空表声明).
   ⚠ extSubCachePaths 的 dir 必须显式传:默认值里是 subCacheDir() -> cacheDir(),
     测试环境里没有那个配置(也不该有). 传了 dir 就完全不碰它. */
const sub = createSubtitleService({
  crypto: { createHash }, path, normalizePathKey,
  subCacheDir: () => '', subCachePaths: () => ({ vtt: '', meta: '' }),
  ffmpegPath: () => '', runChild: async () => '', log: () => {}, fmtBytes: (n) => String(n),
  writeFileAtomic: () => {}, assTmpPaths: new Set(), subJobs: new Map(),
  attachSubtitleWaiter: async () => ({ ready: false, message: '' }),
  TEXT_SUBS: new Set(), BITMAP_SUBS: new Set(),
});

ok('字幕-1 srtToVtt: BOM/CRLF/序号有无都能转, 输出是标准 VTT',
  sub.srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\n甲\r\n\r\n00:00:03,000 --> 00:00:04,000\r\n乙\r\n')
  === 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n甲\n\n00:00:03.000 --> 00:00:04.000\n乙\n');
ok('字幕-2 srtToVtt: 毫秒只写 1 位要补零(00:01:23,4 -> .400; 不补浏览器静默丢掉整条 cue)',
  /00:01:23\.400 --> 00:01:24\.000/.test(sub.srtToVtt('00:01:23,4 --> 00:01:24,0\n甲\n')));
ok('字幕-3 srtToVtt: 没有时间轴的文件只回一个 WEBVTT 头(调用方据此报"没有时间轴")',
  sub.srtToVtt('这不是字幕\n随便一段文字\n') === 'WEBVTT\n', JSON.stringify(sub.srtToVtt('这不是字幕\n随便一段文字\n')));
ok('字幕-4 vttNormalize: 原有 WEBVTT 头被剥掉重拼(不会出现两个头)',
  sub.vttNormalize('\ufeffWEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.000\r\n甲\r\n')
    === 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n甲\n'
  && (sub.vttNormalize('WEBVTT\n00:00:01.000 --> 00:00:02.000\n甲\n').match(/WEBVTT/g) || []).length === 1);
ok('字幕-5 isStrictUtf8: 合法 UTF-8 -> true, GBK 字节 -> false',
  sub.isStrictUtf8(Buffer.from('中文')) === true && sub.isStrictUtf8(Buffer.from([0xc4, 0xe3, 0xba, 0xc3])) === false);
ok('字幕-6 tokenPrefixMatch: 短 vs 长命中; 单 token 不命中; 第 2 个 token 不同不命中',
  sub.tokenPrefixMatch('电影.2023', '电影.2023.1080p.BluRay.x264') === true
  && sub.tokenPrefixMatch('电影', '电影.2024') === false
  && sub.tokenPrefixMatch('电影.2023', '电影.2024.1080p') === false);
ok('字幕-7 langTag: chi/zho -> zh, eng -> en, 空/und -> und',
  sub.langTag('chi') === 'zh' && sub.langTag('zho') === 'zh' && sub.langTag('eng') === 'en'
  && sub.langTag('und') === 'und' && sub.langTag('') === 'und');
ok('字幕-8 safeStem: 非法字符被替换, 长度受限',
  !/[<>:"|?*/\\]/.test(sub.safeStem('电 影/第:1*集?"<>|', 40)) && sub.safeStem('x'.repeat(80), 10).length === 10,
  sub.safeStem('电 影/第:1*集?"<>|', 40));

const VS = { size: 1, mtimeMs: 100 }, SS = { size: 2, mtimeMs: 200 };
const sp1 = sub.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.srt', SS, 'C:\\subs');
const sp2 = sub.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.vtt', SS, 'C:\\subs');
ok('字幕-9 extSubCachePaths: size/mtime 相同时 .srt 与 .vtt 也是两条(扩展名真进了 hash)',
  sp1.vtt !== sp2.vtt, sp1.vtt + ' vs ' + sp2.vtt);
ok('字幕-10 extSubCachePaths: 文件名能看出"哪部片的哪条字幕", 且不含 Windows 非法字符',
  /^C:\\subs\\v\.v\.zh\.ext-[0-9a-f]{8}\.vtt$/.test(sp1.vtt) && !/[<>:"|?*]/.test(path.basename(sp1.vtt)),
  sp1.vtt);
ok('字幕-11 extSubCachePaths: 字幕被改(size/mtime 变)-> 路径变 -> 缓存天然失效',
  sub.extSubCachePaths('C:\\v.mp4', VS, 'C:\\v.zh.srt', { size: 3, mtimeMs: 300 }, 'C:\\subs').vtt !== sp1.vtt);
ok('字幕-12 expiredCache: mtime 严格小于 cutoff 才算过期',
  exp(100, 200) === true && exp(200, 100) === false && exp(200, 200) === false);

/* 结构-11: 已转好的产物必须**直接当 <video src>** 用.
   以前是 fetch('/api/play') -> blob -> src, 那等于把整份产物先下载进内存才开播:
   实测 3.2 GB 的片本机 6.2~7.1 秒(日志 `GET 200 /api/play ... 7065ms`), 局域网 20 秒起步.
   serveRaw 支持 Range, 直接给 src 才是"边下边播 + 拖进度只取需要的段".
   ⚠ 这条是"别被人改回 blob"的钉子. */
{
  const H = stripComments(readFileSync(HTML, 'utf8'));    // html/bare 只在上一个块里, 这里自己读一份
  const m = H.match(/const startRemux = \(\) => \{[\s\S]*?\n    \};/);
  const body = m ? m[0] : '';
  // 地址在 2026-10-18 从常量 remuxUrl 改成了函数 remuxSrc(): 选择屏能换音轨之后,
  // ai 参数要**用的时候现拼**(见那边注释). 判据仍是"直接当 src", 只是名字变了.
  ok('结构-11 startRemux 直接把 /api/play 当 src(不再 fetch 成 blob 整份下载)',
    /\bv\.src = remuxSrc\(\)/.test(body) && !/fetch\(remux(Src|Url)/.test(body) && !/\.blob\(\)/.test(body),
    body ? body.replace(/\s+/g, ' ').slice(0, 170) : '(没抠到 startRemux)');
  // 外挂字幕那一摊:菜单必须认那几类属性(内嵌/外挂/音轨/延迟/不支持/微调/字体),
  // 否则新加的一类点了没反应. 七类属性收在 SUB_MENU_SEL 里, 判据跟着它走 --
  // 以前是逐字写死一个 closest('[data-sub],[data-extsub],...'), 后来加了 data-unsup /
  // data-subnudge / data-subf 就假红了. 事件也从 pointerdown 换成了 click(键盘 Enter 也走它).
  const subMenuSel = (H.match(/const SUB_MENU_SEL = '([^']+)'/) || ['', ''])[1];
  const subMenuHandler = (H.match(/vSubMenu\.addEventListener\('click'[\s\S]*?\n  \}\);/) || [''])[0];
  ok('结构-12 字幕菜单按 SUB_MENU_SEL 分派(内嵌/外挂/音轨/延迟都在)',
    ['data-sub', 'data-extsub', 'data-audio', 'data-subdelay'].every((a) => subMenuSel.includes('[' + a + ']'))
    && /closest\(SUB_MENU_SEL\)/.test(subMenuHandler) && /pickSubItem\(b\)/.test(subMenuHandler),
    '选择器=' + (subMenuSel || '(没抠到)') + ' 处理函数=' + (subMenuHandler ? '有' : '(没抠到)'));

  /* 结构-13: cacheStat 不许改回"5 趟遍历 + 把 stat 失败静默吞掉".
     2026-10-16 实测(11194 个文件的真实缓存): 旧写法 /api/thumbcache 要 1.0~1.3 s,
     而且**同一进程连着两次调用** imgBytes 报 42714 又报 9670(磁盘上真实 90.4 MB),
     playBytes 报 30.7 MB(真实 3.44 GB) -- 托盘上"已用空间"一直是错的.
     现在: 一趟收集(readdir 不 stat) + mapLimit 有界并发取 size + 失败计数并记日志. */
  const csSrc = readFileSync(SRC, 'utf8');
  /* Q-06 C3: cacheStat 已提取到 src/thumb-service.js. */
  const thumbSrc = readFileSync(path.join(ROOT, 'src', 'thumb-service.js'), 'utf8');
  const csFrom = thumbSrc.indexOf('async function cacheStat(root) {');
  const csTo = thumbSrc.indexOf('const CACHE_STAT_TTL_MS');
  const csBody = (csFrom >= 0 && csTo > csFrom) ? thumbSrc.slice(csFrom, csTo) : '';
  const csLegacy = (csBody.match(/eachCacheFile\(/g) || []).length;
  ok('结构-13 cacheStat 是单趟 + 有界并发 + 记账失败(不许回到 5 趟 + 静默 catch)',
    csLegacy === 0 && /await collect\(root, 0\)/.test(csBody) && /mapLimit\(paths, \d+,/.test(csBody) && /statFailed/.test(csBody),
    'eachCacheFile ' + csLegacy + ' 次, 单趟=' + /await collect\(root, 0\)/.test(csBody)
    + ', mapLimit=' + /mapLimit\(paths, \d+,/.test(csBody) + ', statFailed=' + /statFailed/.test(csBody));

  /* 结构-14: 音轨转 AAC 必须带 `-aac_coder fast`.
     2026-10-16 实测(Ryzen 5 3500X, 4.4 GB MKV 只换音轨):aac 编码器默认的 twoloop 量化器
     单线程只有 7.7x 实时, 而视频是 -c:v copy(400x) -> 整个转封装被这一个线程拖成 815 秒,
     CPU 只占一个核(用户报的"CPU/GPU 都吃不满").换成 fast: 43x, 同一部片约 145 秒. */
  /* Q-06 C1: 转封装三档/编码器参数在 src/play-service.js; 结构-14/15/16 读装配层+领域模块全文. */
  const convAll = csSrc + '\n' + playSrc;
  const aacLine = (convAll.match(/const aac = srcCh > 0[\s\S]{0,600}?;\r?\n/) || [''])[0];
  ok('结构-14 音轨转 AAC 带 -aac_coder fast(默认 twoloop 只有 7.7x, 会把转封装拖慢 5 倍)',
    (aacLine.match(/\.\.\.aacFast/g) || []).length === 2 && /aacFastCoderAvailable\(ff\)/.test(convAll),
    aacLine.replace(/\s+/g, ' ').slice(0, 160) || '(没抠到 aac 参数)');

  /* 结构-15: 硬编那一档要连**解码**一起交给 GPU(-hwaccel), 而且 -hwaccel 是输入选项,
     必须插在 -i 之前.实测(10-bit HEVC 1080p 60 秒 -> h264_nvenc):
       软解      墙钟 4.38s, GPU 解码 0% / 总 11%
       -hwaccel cuda  3.29s, GPU 解码 26% / 总 38%   -> 快 25%, GPU 才真的在干活. */
  const hwTable = /codec: 'h264_nvenc'[^}]*hw: 'cuda'/.test(convAll)
    && /codec: 'h264_qsv'[^}]*hw: 'qsv'/.test(convAll)
    && /codec: 'h264_amf'[^}]*hw: 'd3d11va'/.test(convAll);
  ok('结构-15 硬编档带 -hwaccel(解码也走 GPU), 且 -hwaccel 插在 -i 之前',
    hwTable && /const headHw = \(hwname\) => \{/.test(convAll)
    && /head\.indexOf\('-i'\)/.test(convAll) && /\.\.\.headHw\(he\.hw\)/.test(convAll)
    && /hwaccel\|hw_device/.test(convAll),   // 失效时要能退回下一档(软解), 不能整片失败
    '表=' + hwTable + ' 插在 -i 前=' + /head\.indexOf\('-i'\)/.test(convAll)
    + ' 回退判据=' + /hwaccel\|hw_device/.test(convAll));

  /* 结构-16: HEVC 的复制档要打 `-tag:v hvc1`(Apple/QuickTime/iOS 与不少电视只认它),
     并且必须带"转不成就去掉 tag 再试同一档"的兜底.⚠ 只对 HEVC 加:
     H.264 的源打这个标签 ffmpeg 会直接拒绝. */
  ok('结构-16 HEVC 复制档打 -tag:v hvc1 + 去掉 tag 重试同一档的兜底',
    /\['hev1', 'hvc1', 'hvc2', 'hevc'\]\.includes/.test(convAll)
    && (convAll.match(/\.\.\.hvcTag/g) || []).length === 2
    && /hvc1: hvcTag\.length > 0/.test(convAll)
    && /改回默认 hev1 再试同一档/.test(convAll)
    && /queue\.splice\(qi \+ 1, 0, \{/.test(convAll),
    '条件=' + /\['hev1', 'hvc1', 'hvc2', 'hevc'\]\.includes/.test(convAll)
    + ' 两档都带=' + (convAll.match(/\.\.\.hvcTag/g) || []).length
    + ' 兜底=' + /queue\.splice\(qi \+ 1, 0, \{/.test(convAll));

  /* 结构-17(前端):"取消/后台"那条按钮行只由 setConvertBar 驱动.
     2026-10-16 的 bug:showViewerHint() 里顺手调 showViewerCancel(),于是点"复制链接"的成功提示
     (vOpenToast 也走 showViewerHint)会凭空弹出一颗取消按钮,还把原生控制条收走.
     根治 = 把"显示按钮行"从通用提示里摘掉:提示函数一次都不许碰它. */
  const html = stripComments(readFileSync(HTML, 'utf8'));
  /* 样式表在 2026-12-10 从 index.html 抽到 public/app.css.
     本文件后半段有一批"结构-N"断言直接查 CSS 规则片段 (dp-head / dp-body 的 width /
     height / padding / 选择器特异性). 那些规则现在在 app.css 里, 所以这里另读一份.
     !!! 仍然要 stripComments: 那批断言里有按"选择器 + 声明"匹配的正则,
       注释里的示例文本会误命中.
     !!! 不要用 html 拼 app.css: 前半段那些断言查的是 HTML 结构与 JS 函数,
       拼接会让它们在 CSS 里误命中, 判据变松. */
  const cssSrc = stripComments(readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8'));
  // ⚠ sliceBetween/findFn 是给 server.js 的 src 用的,这里要按 index.html 自己切一段
  const cutHtml = (a, b) => {
    const i = html.indexOf('\nfunction ' + a + '(');
    const j = html.indexOf('\nfunction ' + b + '(');
    return (i < 0 || j <= i) ? '' : html.slice(i, j);
  };
  const hintFn = cutHtml('showViewerHint', 'hideViewerHint');
  // 收尾的锚点跟着改了: 纯文字版 showViewerPct(text) 已删, 现在进度行唯一的入口是
  // showViewerPctParts. 锚点换成它 -- 留在旧名字上这里会抠出空串, 于是"函数里没碰按钮行"永远假红.
  const hideFn = cutHtml('hideViewerHint', 'showViewerPctParts');
  ok('结构-17 通用提示不再碰"取消/后台"按钮行(showViewerHint/hideViewerHint 里都没有)',
    hintFn.length > 200 && hideFn.length > 80
    && !/showViewerCancel|setConvertBar|hideViewerCancel/.test(hintFn)
    && !/hideViewerCancel|setConvertBar/.test(hideFn)
    && /opts && opts\.dim/.test(hintFn),
    'hint 长度=' + hintFn.length + ', hide 长度=' + hideFn.length
    + ', showViewerHint 命中=' + /showViewerCancel|setConvertBar/.test(hintFn)
    + ', hideViewerHint 命中=' + /hideViewerCancel|setConvertBar/.test(hideFn));
  /* 结构-17b 按钮行的文案与兜底.
     ⚠ [后台]这颗按钮已经按用户要求删掉了(任务不再随页面消失, 没有"转后台"这回事, 服务端那边
       background 只剩历史字段), 所以这里只钉"取消"那一半 -- 还去找 '后台' + w 会永远红.
       另外"转码/转封装"那组词搬进了 convertWord(), 不再是就地的三元表达式. */
  ok('结构-17b 按钮行的文案(取消 + 转码/转封装)与 flex-wrap 兜底都在',
    /'取消' \+ w/.test(html) && /function convertWord\(kind\)/.test(html)
    && /kind === 'transcode' \? '转码' : '转封装'/.test(html)
    && /#vConvert\{[^}]*flex-wrap:wrap/.test(cssSrc)
    && /--convertW/.test(html),
    '取消=' + /'取消' \+ w/.test(html) + ' convertWord=' + /function convertWord\(kind\)/.test(html)
    + ' flex-wrap=' + /#vConvert\{[^}]*flex-wrap:wrap/.test(cssSrc));

  /* 结构-18: "任务不随页面消失"这条约定的当前形态 (T-20261216-27 起).
     2026-10-17 起任务不再按"没人查看"清扫 -- 任务由用户点 [使用转封装/转码] 显式开始,
     之后页面关掉也不取消; background 字段与 /api/play/background 路由在 T-20261216-27
     整链删除. 钉住: jobs/done 接口仍在 + 无 background 路由/字段读写. */
  /* Q-06: /api/play/jobs 与 /api/play/done 已迁入声明式路由模块, 改为核对路由声明与 server 接线. */
  const pjSrc = readFileSync(path.join(ROOT, 'src', 'routes', 'play-jobs.js'), 'utf8');
  const pdSrc = readFileSync(path.join(ROOT, 'src', 'routes', 'play-done.js'), 'utf8');
  const jobsDeclared = pjSrc.includes("path: '/api/play/jobs'") && csSrc.includes("require('./src/routes/play-jobs')");
  const doneDeclared = pdSrc.includes("path: '/api/play/done'") && csSrc.includes("require('./src/routes/play-done')");
  ok('结构-18 后台任务: jobs/done 接口仍在, background 路由与字段已删 (T-20261216-27)',
    csSrc.indexOf('play/background') < 0
    && csSrc.indexOf('.background') < 0
    && jobsDeclared
    && doneDeclared
    && /function playJobsSnapshot\(\)/.test(csSrc)
    && /function notePlayDone\(/.test(csSrc),
    'background 残留=' + (csSrc.indexOf('play/background') >= 0 || csSrc.indexOf('.background') >= 0)
    + ' jobs=' + jobsDeclared
    + ' done=' + doneDeclared);
  /* Q-06: /api/list 已迁入 src/routes/list.js, 结构断言改为检查路由模块. */
  const listSrc = readFileSync(path.join(ROOT, 'src', 'routes', 'list.js'), 'utf8');
  ok('结构-18b /api/list 的 jobs 是**发出去时**追加的(缓存体里不许有, 否则进度会卡住)',
    (listSrc.match(/\.\.\.visiblePlayJobs\(c, user\)/g) || []).length === 4
    && listSrc.includes('function visiblePlayJobs(c, user)')
    && !/c\.listCachePut\(ckey, dirMtimeMs, \{ \.\.\.body/.test(listSrc),
    '追加点=' + (listSrc.match(/\.\.\.visiblePlayJobs\(c, user\)/g) || []).length);
}

console.log(`dpcheck:通过 ${pass} 条,失败 ${fails.length} 条`);
for (const f of fails) console.log('  ✗ ' + f);
process.exit(fails.length ? 1 : 0);
